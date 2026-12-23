

// server/routes/notificationCenter.js  (mounted at /admin/notifications)
const express = require("express");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const Event = require("../models/NotificationEvent");
const Sub = require("../models/WebPushSubscription");
const { ALL_NOTIFICATION_EMAILS, FULL_ACCESS_EMAILS } = require("../notifications/roles");
const { enqueue, workerStats } = require("./notify");

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const admins = new Set(ALL_NOTIFICATION_EMAILS);

const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
];

function validSubscription(s) {
  let u;
  try { u = new URL(s?.endpoint); } catch { return false; }
  return (
    u.protocol === "https:" && !u.port && !u.username && !u.password &&
    ALLOWED_PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h)) &&
    typeof s.keys?.auth === "string" && typeof s.keys?.p256dh === "string"
  );
}
const validInstallation = (id) => /^[a-f0-9-]{36}$/.test(String(id || ""));

/** The push service told us this endpoint is dead: the client must create a new subscription. */
function needsResubscribe(doc, endpoint) {
  return doc && doc.active === false && ["GONE", "AUTH"].includes(doc.lastError) && doc.subscription?.endpoint === endpoint;
}

// Silent death: pushes keep being ACCEPTED by Apple/FCM but the service worker never
// confirms receiving them. Only judged for devices whose receipts have worked before
// (lastReceivedAt set), so a broken receipt path can never cause endless re-subscribing.
const SILENT_MIN_MISSED = 3;
const SILENT_GRACE_MS = 15 * 60 * 1000;
async function silentlyDead(doc, endpoint) {
  if (!doc || !doc.lastReceivedAt || doc.subscription?.endpoint !== endpoint) return false;
  const since = new Date(Math.max(+doc.lastReceivedAt, +(doc.subscribedAt || 0)));
  const missed = await Event.countDocuments({
    deliveries: { $elemMatch: {
      device: String(doc._id), state: "ACCEPTED", receivedAt: null,
      acceptedAt: { $gt: since, $lt: new Date(Date.now() - SILENT_GRACE_MS) },
    } },
  });
  if (missed >= SILENT_MIN_MISSED) {
    console.warn(`[push] device ${doc._id} (${doc.email}) looks silently dead: ${missed} pushes without receipt → asking it to resubscribe`);
    await Sub.updateOne({ _id: doc._id }, { $set: { lastError: "SILENT", lastErrorAt: new Date() } });
    return true;
  }
  return false;
}

/* ------------------------- Public (no JWT) routes ------------------------ */

// Delivery receipts sent by the service worker.
router.post("/receipt", rateLimit({ windowMs: 60000, max: 300 }), wrap(async (req, res) => {
  const { id, receipt, phase } = req.body || {};
  const field = { received: "receivedAt", displayed: "displayedAt", opened: "openedAt" }[phase];
  if (!field || !/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{64}$/.test(receipt)) return res.sendStatus(400);
  const now = new Date();
  const ev = await Event.findOneAndUpdate(
    { _id: id, "deliveries.receipt": receipt },
    { $min: { ["deliveries.$." + field]: now } },
    { projection: { deliveries: { $elemMatch: { receipt } } } }
  ).lean();
  const device = ev?.deliveries?.[0]?.device;
  if (device) await Sub.updateOne({ _id: device }, { $max: { lastReceivedAt: now } });
  res.sendStatus(204);
}));

// Device self-healing: lets an already-authorised device update its own subscription
// using its device secret — works from the service worker (pushsubscriptionchange) and
// keeps working after the 30-day login token expires.
router.post("/refresh", rateLimit({ windowMs: 60000, max: 30 }), wrap(async (req, res) => {
  const { installationId, deviceSecret, subscription } = req.body || {};
  if (!validInstallation(installationId) || typeof deviceSecret !== "string" || deviceSecret.length < 32 || !validSubscription(subscription)) {
    return res.sendStatus(400);
  }
  const doc = await Sub.findOne({ installationId, deviceSecretHash: sha256(deviceSecret) }).lean();
  if (!doc) return res.sendStatus(401);
  if (!admins.has(doc.email)) return res.sendStatus(403);
  if (needsResubscribe(doc, subscription.endpoint) || await silentlyDead(doc, subscription.endpoint)) {
    return res.status(409).json({ resubscribe: true });
  }

  const updated = await Sub.registerDevice({
    email: doc.email, subscription, installationId, userAgent: req.get("user-agent"),
  });
  res.json({ id: updated._id, lastSeenAt: updated.lastSeenAt, email: updated.email });
}));

/* ----------------------------- JWT-protected ----------------------------- */

router.use((req, res, next) => {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "kangarookey") {
      return res.status(503).json({ error: "JWT_SECRET no configurado de forma segura" });
    }
    const token = jwt.verify((req.headers.authorization || "").replace(/^Bearer /, ""), process.env.JWT_SECRET, { algorithms: ["HS256"] });
    req.email = String(token.correo || "").trim().toLowerCase();
    if (!admins.has(req.email)) {
      console.warn(`[push] /admin/notifications 403 for ${req.email} — not in notifications/roles.js`);
      return res.sendStatus(403);
    }
    next();
  } catch {
    return res.sendStatus(401);
  }
});

router.get("/key", (req, res) => res.json({ publicKey: (process.env.VAPID_PUBLIC_KEY || "").trim() }));

router.post("/register", wrap(async (req, res) => {
  const { subscription, installationId } = req.body || {};
  if (!validSubscription(subscription) || !validInstallation(installationId)) return res.sendStatus(400);

  const existing = await Sub.findOne({ email: req.email, installationId }).lean();
  if (needsResubscribe(existing, subscription.endpoint) || await silentlyDead(existing, subscription.endpoint)) {
    return res.status(409).json({ resubscribe: true });
  }

  const deviceSecret = crypto.randomBytes(32).toString("base64url");
  const doc = await Sub.registerDevice({
    email: req.email, subscription, installationId,
    userAgent: req.get("user-agent"), deviceSecretHash: sha256(deviceSecret),
  });
  res.json({ id: doc._id, lastSeenAt: doc.lastSeenAt, email: doc.email, deviceSecret });
}));

router.post("/disconnect", wrap(async (req, res) => {
  await Sub.deleteOne({ _id: req.body.id, email: req.email });
  res.sendStatus(204);
}));

router.get("/inbox", wrap(async (req, res) => {
  const rows = await Event.find({ recipients: req.email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(100).lean();
  res.json(rows.map((e) => ({
    id: e._id, title: e.title, body: e.body, createdAt: e.createdAt, read: e.readBy.includes(req.email),
    deliveries: e.deliveries.filter((d) => d.email === req.email).map(
      ({ device, state, attempts, acceptedAt, receivedAt, displayedAt, openedAt, error }) =>
        ({ device, state, attempts, acceptedAt, receivedAt, displayedAt, openedAt, error })
    ),
  })));
}));

router.post("/read/:id", wrap(async (req, res) => {
  await Event.updateOne({ _id: req.params.id, recipients: req.email }, { $addToSet: { readBy: req.email } });
  res.sendStatus(204);
}));

router.post("/test", rateLimit({ windowMs: 60000, max: 5 }), wrap(async (req, res) => {
  const sub = await Sub.findOne({ _id: req.body.id, email: req.email, unified: true });
  if (!sub) return res.sendStatus(404);
  const e = await enqueue({
    stage: "TEST", title: "GISConnect · Prueba", body: "Notificación remota de prueba",
    recipients: [req.email], key: crypto.randomUUID(), test: true, device: sub._id,
  });
  res.status(202).json({ id: e._id });
}));

// Quick health overview of every registered device (FULL_ACCESS accounts only).
router.get("/devices", wrap(async (req, res) => {
  if (!FULL_ACCESS_EMAILS.includes(req.email)) return res.sendStatus(403);
  const rows = await Sub.find({ unified: true }).select("email active lastError lastErrorAt lastSuccessAt lastSeenAt userAgent subscription.endpoint").lean();
  res.json(rows.map((r) => ({
    id: r._id, email: r.email, active: r.active !== false, lastError: r.lastError, lastErrorAt: r.lastErrorAt,
    lastSuccessAt: r.lastSuccessAt, lastSeenAt: r.lastSeenAt,
    service: (() => { try { return new URL(r.subscription.endpoint).hostname; } catch { return ""; } })(),
    userAgent: r.userAgent,
  })));
}));

// One-look diagnosis (FULL_ACCESS accounts only): is the worker alive, is anything queued,
// what failed recently, and which devices are healthy.
router.get("/health", wrap(async (req, res) => {
  if (!FULL_ACCESS_EMAILS.includes(req.email)) return res.sendStatus(403);
  const now = new Date();
  const since = new Date(+now - 7 * 24 * 60 * 60 * 1000);
  const [queued, outcomes, devices] = await Promise.all([
    Event.countDocuments({ pushUntil: { $gt: now }, "deliveries.state": { $in: ["CREATED", "RETRY", "DISPATCHED"] } }),
    Event.aggregate([
      { $match: { createdAt: { $gte: since }, test: { $ne: true } } },
      { $unwind: "$deliveries" },
      { $group: { _id: { state: "$deliveries.state", error: "$deliveries.error" }, count: { $sum: 1 }, last: { $max: "$createdAt" } } },
      { $sort: { count: -1 } },
    ]),
    Sub.find({ unified: true }).select("email active lastError lastErrorAt lastSuccessAt lastReceivedAt subscribedAt lastSeenAt userAgent subscription.endpoint").lean(),
  ]);
  const w = workerStats();
  const workerAlive = !!w.lastDrainFinishedAt && +now - +w.lastDrainFinishedAt < 60 * 1000;
  res.json({
    workerAlive,
    worker: w,
    queuedEvents: queued,
    last7Days: outcomes.map((o) => ({ state: o._id.state, error: o._id.error || null, count: o.count, last: o.last })),
    devices: devices.map((r) => ({
      email: r.email,
      active: r.active !== false,
      lastError: r.lastError || null,
      lastErrorAt: r.lastErrorAt || null,
      lastSuccessAt: r.lastSuccessAt || null, // push service accepted a push
      lastReceivedAt: r.lastReceivedAt || null, // phone confirmed it really got one
      subscribedAt: r.subscribedAt || null,
      lastSeenAt: r.lastSeenAt || null,
      service: (() => { try { return new URL(r.subscription.endpoint).hostname; } catch { return ""; } })(),
      device: /iphone|ipad/i.test(r.userAgent || "") ? "iOS" : /android/i.test(r.userAgent || "") ? "Android" : "Desktop",
    })),
  });
}));

module.exports = router;






// ---> LAST FUNCTIONAL DEC23/26 @ 07:14 <----




// // server/routes/notificationCenter.js  (mounted at /admin/notifications)
// const express = require("express");
// const jwt = require("jsonwebtoken");
// const crypto = require("crypto");
// const rateLimit = require("express-rate-limit");
// const Event = require("../models/NotificationEvent");
// const Sub = require("../models/WebPushSubscription");
// const { ALL_NOTIFICATION_EMAILS, FULL_ACCESS_EMAILS } = require("../notifications/roles");
// const { enqueue } = require("./notify");

// const router = express.Router();
// const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
// const admins = new Set(ALL_NOTIFICATION_EMAILS);

// const ALLOWED_PUSH_HOSTS = [
//   "fcm.googleapis.com",
//   "updates.push.services.mozilla.com",
//   "push.services.mozilla.com",
//   "web.push.apple.com",
//   "notify.windows.com",
// ];

// function validSubscription(s) {
//   let u;
//   try { u = new URL(s?.endpoint); } catch { return false; }
//   return (
//     u.protocol === "https:" && !u.port && !u.username && !u.password &&
//     ALLOWED_PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h)) &&
//     typeof s.keys?.auth === "string" && typeof s.keys?.p256dh === "string"
//   );
// }
// const validInstallation = (id) => /^[a-f0-9-]{36}$/.test(String(id || ""));

// /** The push service told us this endpoint is dead: the client must create a new subscription. */
// function needsResubscribe(doc, endpoint) {
//   return doc && doc.active === false && ["GONE", "AUTH"].includes(doc.lastError) && doc.subscription?.endpoint === endpoint;
// }

// /* ------------------------- Public (no JWT) routes ------------------------ */

// // Delivery receipts sent by the service worker.
// router.post("/receipt", rateLimit({ windowMs: 60000, max: 300 }), wrap(async (req, res) => {
//   const { id, receipt, phase } = req.body || {};
//   const field = { received: "receivedAt", displayed: "displayedAt", opened: "openedAt" }[phase];
//   if (!field || !/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{64}$/.test(receipt)) return res.sendStatus(400);
//   await Event.updateOne({ _id: id, "deliveries.receipt": receipt }, { $min: { ["deliveries.$." + field]: new Date() } });
//   res.sendStatus(204);
// }));

// // Device self-healing: lets an already-authorised device update its own subscription
// // using its device secret — works from the service worker (pushsubscriptionchange) and
// // keeps working after the 30-day login token expires.
// router.post("/refresh", rateLimit({ windowMs: 60000, max: 30 }), wrap(async (req, res) => {
//   const { installationId, deviceSecret, subscription } = req.body || {};
//   if (!validInstallation(installationId) || typeof deviceSecret !== "string" || deviceSecret.length < 32 || !validSubscription(subscription)) {
//     return res.sendStatus(400);
//   }
//   const doc = await Sub.findOne({ installationId, deviceSecretHash: sha256(deviceSecret) }).lean();
//   if (!doc) return res.sendStatus(401);
//   if (!admins.has(doc.email)) return res.sendStatus(403);
//   if (needsResubscribe(doc, subscription.endpoint)) return res.status(409).json({ resubscribe: true });

//   const updated = await Sub.registerDevice({
//     email: doc.email, subscription, installationId, userAgent: req.get("user-agent"),
//   });
//   res.json({ id: updated._id, lastSeenAt: updated.lastSeenAt, email: updated.email });
// }));

// /* ----------------------------- JWT-protected ----------------------------- */

// router.use((req, res, next) => {
//   try {
//     if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "kangarookey") {
//       return res.status(503).json({ error: "JWT_SECRET no configurado de forma segura" });
//     }
//     const token = jwt.verify((req.headers.authorization || "").replace(/^Bearer /, ""), process.env.JWT_SECRET, { algorithms: ["HS256"] });
//     req.email = String(token.correo || "").trim().toLowerCase();
//     if (!admins.has(req.email)) {
//       console.warn(`[push] /admin/notifications 403 for ${req.email} — not in notifications/roles.js`);
//       return res.sendStatus(403);
//     }
//     next();
//   } catch {
//     return res.sendStatus(401);
//   }
// });

// router.get("/key", (req, res) => res.json({ publicKey: (process.env.VAPID_PUBLIC_KEY || "").trim() }));

// router.post("/register", wrap(async (req, res) => {
//   const { subscription, installationId } = req.body || {};
//   if (!validSubscription(subscription) || !validInstallation(installationId)) return res.sendStatus(400);

//   const existing = await Sub.findOne({ email: req.email, installationId }).lean();
//   if (needsResubscribe(existing, subscription.endpoint)) return res.status(409).json({ resubscribe: true });

//   const deviceSecret = crypto.randomBytes(32).toString("base64url");
//   const doc = await Sub.registerDevice({
//     email: req.email, subscription, installationId,
//     userAgent: req.get("user-agent"), deviceSecretHash: sha256(deviceSecret),
//   });
//   res.json({ id: doc._id, lastSeenAt: doc.lastSeenAt, email: doc.email, deviceSecret });
// }));

// router.post("/disconnect", wrap(async (req, res) => {
//   await Sub.deleteOne({ _id: req.body.id, email: req.email });
//   res.sendStatus(204);
// }));

// router.get("/inbox", wrap(async (req, res) => {
//   const rows = await Event.find({ recipients: req.email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(100).lean();
//   res.json(rows.map((e) => ({
//     id: e._id, title: e.title, body: e.body, createdAt: e.createdAt, read: e.readBy.includes(req.email),
//     deliveries: e.deliveries.filter((d) => d.email === req.email).map(
//       ({ device, state, attempts, acceptedAt, receivedAt, displayedAt, openedAt, error }) =>
//         ({ device, state, attempts, acceptedAt, receivedAt, displayedAt, openedAt, error })
//     ),
//   })));
// }));

// router.post("/read/:id", wrap(async (req, res) => {
//   await Event.updateOne({ _id: req.params.id, recipients: req.email }, { $addToSet: { readBy: req.email } });
//   res.sendStatus(204);
// }));

// router.post("/test", rateLimit({ windowMs: 60000, max: 5 }), wrap(async (req, res) => {
//   const sub = await Sub.findOne({ _id: req.body.id, email: req.email, unified: true });
//   if (!sub) return res.sendStatus(404);
//   const e = await enqueue({
//     stage: "TEST", title: "GISConnect · Prueba", body: "Notificación remota de prueba",
//     recipients: [req.email], key: crypto.randomUUID(), test: true, device: sub._id,
//   });
//   res.status(202).json({ id: e._id });
// }));

// // Quick health overview of every registered device (FULL_ACCESS accounts only).
// router.get("/devices", wrap(async (req, res) => {
//   if (!FULL_ACCESS_EMAILS.includes(req.email)) return res.sendStatus(403);
//   const rows = await Sub.find({ unified: true }).select("email active lastError lastErrorAt lastSuccessAt lastSeenAt userAgent subscription.endpoint").lean();
//   res.json(rows.map((r) => ({
//     id: r._id, email: r.email, active: r.active !== false, lastError: r.lastError, lastErrorAt: r.lastErrorAt,
//     lastSuccessAt: r.lastSuccessAt, lastSeenAt: r.lastSeenAt,
//     service: (() => { try { return new URL(r.subscription.endpoint).hostname; } catch { return ""; } })(),
//     userAgent: r.userAgent,
//   })));
// }));

// module.exports = router;





// ----> LAST FUNCTIONAL DEC03/26 @ 18:28 <----




// const express=require('express');
// const jwt=require('jsonwebtoken');
// const crypto=require('crypto');
// const rateLimit=require('express-rate-limit');
// const Event=require('../models/NotificationEvent');
// const Sub=require('../models/WebPushSubscription');
// const {STAGES,recipientsForStage}=require('../notifications/roles');
// const {enqueue}=require('./notify');
// const router=express.Router();
// const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
// const admins=new Set(Object.values(STAGES).flatMap(recipientsForStage));
// router.post('/receipt',rateLimit({windowMs:60000,max:120}),wrap(async(req,res)=>{
//  const {id,receipt,phase}=req.body||{};const field={received:'receivedAt',displayed:'displayedAt',opened:'openedAt'}[phase];
//  if(!field||! /^[a-f0-9]{24}$/.test(id)||! /^[a-f0-9]{64}$/.test(receipt))return res.sendStatus(400);
//  await Event.updateOne({_id:id,'deliveries.receipt':receipt},{$min:{['deliveries.$.'+field]:new Date()}});res.sendStatus(204);
// }));
// router.use((req,res,next)=>{try{
//  if(!process.env.JWT_SECRET||process.env.JWT_SECRET==='kangarookey')return res.status(503).json({error:'JWT_SECRET no configurado de forma segura'});
//  const token=jwt.verify((req.headers.authorization||'').replace(/^Bearer /,''),process.env.JWT_SECRET,{algorithms:['HS256']});
//  req.email=String(token.correo||'').trim().toLowerCase();if(!admins.has(req.email))return res.sendStatus(403);next();
//  }catch{return res.sendStatus(401);}});
// router.get('/key',(req,res)=>res.json({publicKey:process.env.VAPID_PUBLIC_KEY||''}));
// router.post('/register',wrap(async(req,res)=>{
//  const {subscription:s,installationId}=req.body||{};
//  let u;try{u=new URL(s.endpoint);}catch{return res.sendStatus(400);}
//  const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com','notify.windows.com'];
//  if(u.protocol!=='https:'||u.port||u.username||u.password||!allowed.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))||!s.keys?.auth||!s.keys?.p256dh||! /^[a-f0-9-]{36}$/.test(installationId))return res.sendStatus(400);
//  const doc=await Sub.upsertForEmail({email:req.email,subscription:s,installationId,userAgent:req.get('user-agent')});
//  await Sub.deleteMany({email:req.email,installationId,_id:{$ne:doc._id}});
//  res.json({id:doc._id,lastSeenAt:doc.lastSeenAt});
// }));
// router.post('/disconnect',wrap(async(req,res)=>{await Sub.deleteOne({_id:req.body.id,email:req.email});res.sendStatus(204);}));
// router.get('/inbox',wrap(async(req,res)=>{
//  const rows=await Event.find({recipients:req.email,expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).limit(100).lean();
//  res.json(rows.map(e=>({id:e._id,title:e.title,body:e.body,createdAt:e.createdAt,read:e.readBy.includes(req.email),deliveries:e.deliveries.filter(d=>d.email===req.email).map(({device,state,attempts,acceptedAt,receivedAt,displayedAt,openedAt,error})=>({device,state,attempts,acceptedAt,receivedAt,displayedAt,openedAt,error}))})));
// }));
// router.post('/read/:id',wrap(async(req,res)=>{await Event.updateOne({_id:req.params.id,recipients:req.email},{$addToSet:{readBy:req.email}});res.sendStatus(204);}));
// router.post('/test',rateLimit({windowMs:60000,max:5}),wrap(async(req,res)=>{
//  const sub=await Sub.findOne({_id:req.body.id,email:req.email,unified:true});if(!sub)return res.sendStatus(404);
//  const e=await enqueue({stage:'TEST',title:'GISConnect · Prueba',body:'Notificación remota de prueba',recipients:[req.email],key:crypto.randomUUID(),test:true,device:sub._id});res.status(202).json({id:e._id});
// }));
// module.exports=router;