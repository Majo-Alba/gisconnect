
const crypto=require('crypto');
const Event=require('../models/NotificationEvent');
const Sub=require('../models/WebPushSubscription');
const {sendWebPush}=require('../notifications/webpush');
const {recipientsForStage}=require('../notifications/roles');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function enqueue({stage,title,body,recipients,key,test=false,device}) {
 const now=new Date();
 const ttl=test?60:stage==='PEDIDO_ENTREGADO'?3600:['PEDIDO_REALIZADO','EVIDENCIA_DE_PAGO'].includes(stage)?14400:7200;
 const subs=await Sub.find({email:{$in:recipients},unified:true,...(device?{_id:device}:{})}).lean();
 const deliveries=subs.map(s=>({device:String(s._id),email:s.email,receipt:crypto.randomBytes(32).toString('hex'),state:'CREATED',attempts:0,nextAt:now}));
 try {return await Event.create({key,stage,title,body,recipients,readBy:[],createdAt:now,expiresAt:new Date(+now+30*86400000),pushUntil:new Date(+now+ttl*1000),test,deliveries});}
 catch(e){if(e.code===11000)return Event.findOne({key});throw e;}
}
async function notifyStage(stage,title,body,data={}) {
 const recipients=recipientsForStage(stage); if(!recipients.length)return;
 // Short dedup window avoids duplicate triggers without suppressing later legitimate transitions.
 const key=hash(JSON.stringify([stage,data.orderId||crypto.randomUUID(),Math.floor(Date.now()/60000)]));
 return enqueue({stage,title,body,recipients,key});
}
let running=false;
async function drain(){
 if(running)return;running=true;
 try {
 for(let i=0;i<20;i++){
 const now=new Date();
 const lease=crypto.randomUUID();
 await Event.updateMany({pushUntil:{$lte:now},'deliveries.state':{$in:['CREATED','RETRY','DISPATCHED']}},{$set:{'deliveries.$[d].state':'FAILED','deliveries.$[d].error':'EXPIRED'}},{arrayFilters:[{'d.state':{$in:['CREATED','RETRY','DISPATCHED']}}]});
 const eligible={state:{$in:['CREATED','RETRY','DISPATCHED']},nextAt:{$lte:now},attempts:{$lt:4}};
 const ev=await Event.findOneAndUpdate({pushUntil:{$gt:now},deliveries:{$elemMatch:eligible}},{$set:{'deliveries.$.state':'DISPATCHED','deliveries.$.lease':lease,'deliveries.$.nextAt':new Date(+now+60000)},$inc:{'deliveries.$.attempts':1}},{new:true}).lean();
 if(!ev)break;
 const d=ev.deliveries.find(x=>x.lease===lease); if(!d)continue;
 const filter={_id:ev._id,deliveries:{$elemMatch:{receipt:d.receipt,lease}}};
 const update=async fields=>Event.updateOne(filter,{$set:Object.fromEntries(Object.entries(fields).map(([k,v])=>['deliveries.$.'+k,v]))});
 const sub=await Sub.findOne({_id:d.device,email:d.email,unified:true});
 if(!sub){await update({state:'FAILED',error:'DEVICE_MISSING'});continue;}
 try {
 const TTL=Math.max(0,Math.floor((+ev.pushUntil-Date.now())/1000));
 if(!TTL){await update({state:'FAILED',error:'EXPIRED'});continue;}
 await sendWebPush(sub.subscription,{id:String(ev._id),title:ev.title,body:ev.body,receipt:d.receipt,url:'/adminHome'}, {TTL,topic:hash(String(ev._id)).slice(0,32)});
 await update({state:'ACCEPTED',acceptedAt:new Date()});
 }catch(e){const code=e.statusCode; if([404,410].includes(code))await Sub.deleteOne({_id:sub._id,'subscription.endpoint':sub.subscription.endpoint,lastSeenAt:sub.lastSeenAt});
 const retry=(!code||code===429||code>=500)&&d.attempts<4;
 const delay=Math.max(15000*2**(d.attempts-1),Number(e.headers?.['retry-after']||0)*1000||0);
 await update({state:retry?'RETRY':'FAILED',error:String(code||'NETWORK'),nextAt:new Date(Date.now()+delay)});
 }
 }
 }catch(e){console.error('[push worker]',e.message);}finally{running=false;}
}
function startWorker(){const timer=setInterval(drain,5000);timer.unref();void drain();}
module.exports={notifyStage,enqueue,startWorker};





// ----> LAST FUNTIONAL NOV28/26 @ 07:28 <----





// const AdminPushToken = require("../models/AdminPushToken");
// const WebPushSubscription = require("../models/WebPushSubscription"); // ✅ iOS PWA: native Web Push
// const { admin } = require("../notifications/fcm");
// const { sendWebPush } = require("../notifications/webpush");          // ✅ uses VAPID keys
// const { recipientsForStage } = require("../notifications/roles");

// /**
//  * Notify all admins tied to a given stage (order lifecycle event)
//  * - FCM (Web) → Android + desktop browsers
//  * - Native Web Push (VAPID) → iOS PWAs (and also works on other browsers)
//  */
// async function notifyStage(stage, title, body, data = {}) {

//   // jun11
//   console.log(
//     "🔥 NOTIFY FIRED!",
//     {
//       stage,
//       orderId: data?.orderId,
//       email: data?.email,
//       timestamp: new Date().toISOString()
//     }
//   );
//   // jun11
//   try {
//     const targetEmails = recipientsForStage(stage);
//     console.log(`[notifyStage] stage=${stage} -> recipients:`, targetEmails);

//     if (!Array.isArray(targetEmails) || targetEmails.length === 0) {
//       console.log(`[notifyStage] No recipients for stage ${stage}`);
//       return;
//     }

//     const safeData = Object.fromEntries(
//       Object.entries(data).map(([k, v]) => [k, String(v ?? "")])
//     );

//     // --------------------------------------------------------------------
//     // 1) FCM (Android / Desktop)
//     // --------------------------------------------------------------------
//     let fcmSuccess = 0;
//     let fcmFail = 0;

//     try {
//       const tokens = await AdminPushToken.find({
//         email: { $in: targetEmails }
//       }).select("email token -_id");

//       const tokenList = tokens.map(t => t.token).filter(Boolean);
//       console.log(`[notifyStage] found FCM tokens: ${tokenList.length}`);

//       const messaging = admin.messaging();
//       const chunkSize = 400;

//       if (tokenList.length === 0) {
//         console.log("[notifyStage] No FCM tokens for recipients (did admins open AdminHome to register?). Will still try Web Push.");
//       } else {
//         for (let i = 0; i < tokenList.length; i += chunkSize) {
//           const chunk = tokenList.slice(i, i + chunkSize);

//           const message = {
//             tokens: chunk,
//             webpush: {
//               notification: {
//                 title: title || "GISConnect",
//                 body: body || "Tienes una nueva actualización en un pedido.",
//                 // Absolute URL is safest across push services:
//                 icon: "https://gisconnect-web.onrender.com/icons/icon-192.png"
//               },
//               fcmOptions: { link: "https://gisconnect-web.onrender.com/adminHome" },
//               headers: { TTL: "2419200" } // optional (28 days)
//             },
//             data: {
//               title: title || "GISConnect",
//               body: body || "Tienes una nueva actualización en un pedido.",
//               click_action: "https://gisconnect-web.onrender.com/adminHome",
//               stage,
//               ...safeData
//             }
//           };

//           const resp = await messaging.sendEachForMulticast(message);
//           fcmSuccess += resp.successCount;
//           fcmFail += resp.failureCount;
//           console.log(`[notifyStage] FCM ${stage}: success=${resp.successCount}, fail=${resp.failureCount}`);

//           // prune invalid tokens
//           const badTokens = resp.responses
//             .map((r, idx) => (!r.success && r.error?.code === "messaging/registration-token-not-registered" ? chunk[idx] : null))
//             .filter(Boolean);

//           if (badTokens.length) {
//             await AdminPushToken.deleteMany({ token: { $in: badTokens } });
//             console.warn(`[notifyStage] pruned ${badTokens.length} invalid FCM tokens`);
//           }

//           if (resp.failureCount) {
//             resp.responses.forEach((r, idx) => {
//               if (!r.success) {
//                 console.warn("  • FCM failure:", r.error?.code, r.error?.message, "(token:", chunk[idx], ")");
//               }
//             });
//           }
//         }
//       }
//     } catch (e) {
//       console.error("[notifyStage] FCM send error:", e);
//     }

//     // --------------------------------------------------------------------
//     // 2) Native Web Push (VAPID) — works on iOS PWAs (and others)
//     // --------------------------------------------------------------------

//     // MODIF JUL/19

//     // let wpTried = 0;
//     // let wpPruned = 0;

//     // try {
//     //   const subs = await WebPushSubscription.findByEmails(targetEmails);
//     //   console.log(`[notifyStage] found WebPush subs: ${subs.length}`);

//     //   const payload = {
//     //     title: title || "GISConnect",
//     //     body: body || "Actualización de pedido.",
//     //     icon: "https://gisconnect-web.onrender.com/icons/icon-192.png",
//     //     data: { click_action: "https://gisconnect-web.onrender.com/adminHome", stage, ...safeData }
//     //   };

//     //   for (const s of subs) {
//     //     wpTried++;
//     //     try {
//     //       await sendWebPush(s.subscription, payload);
//     //     } catch (err) {
//     //       // 410/404 => subscription expired/invalid → remove it
//     //       if (err?.statusCode === 410 || err?.statusCode === 404) {
//     //         await WebPushSubscription.removeByEndpoint(s.subscription.endpoint);
//     //         wpPruned++;
//     //         console.warn("[webpush] pruned expired subscription:", s.subscription.endpoint);
//     //       } else {
//     //         console.warn("[webpush] send failed:", err?.statusCode, err?.body || err?.message);
//     //       }
//     //     }
//     //   }
//     // } catch (e) {
//     //   console.error("[notifyStage] Web Push send error:", e);
//     // }
//     let wpTried = 0;
//     let wpSuccess = 0;
//     let wpFailed = 0;
//     let wpPruned = 0;

//     try {
//       const subs = await WebPushSubscription.findByEmails(targetEmails);

//       const normalizeEmail = (value) =>
//         String(value || "").trim().toLowerCase();

//       console.log("[notifyStage] target emails:", targetEmails);

//       console.log(
//         "[notifyStage] subscriptions found:",
//         subs.map((s) => ({
//           email: normalizeEmail(s.email),
//           endpointPrefix: String(s.subscription?.endpoint || "").slice(0, 65),
//           lastSeenAt: s.lastSeenAt || null,
//           userAgent: s.userAgent || "",
//         }))
//       );

//       const emailsWithSubscriptions = new Set(
//         subs.map((s) => normalizeEmail(s.email))
//       );

//       const missingEmails = targetEmails.filter(
//         (email) => !emailsWithSubscriptions.has(normalizeEmail(email))
//       );

//       console.log(
//         "[notifyStage] recipient emails without Web Push subscription:",
//         missingEmails
//       );

//       // MODIF JUL/19
//       // const payload = {
//       //   title: title || "GISConnect",
//       //   body: body || "Actualización de pedido.",
//       //   icon: "https://gisconnect-web.onrender.com/icons/icon-192.png",
//       //   badge: "https://gisconnect-web.onrender.com/icons/icon-192.png",

//       //   data: {
//       //     click_action: "https://gisconnect-web.onrender.com/adminHome",
//       //     stage,
//       //     ...safeData,
//       //   },
//       // };
//       const payload = {
//         title: title || "GISConnect",
//         body: body || "Actualización de pedido.",
      
//         icon: "https://gisconnect-web.onrender.com/icons/icon-192.png",
//         badge: "https://gisconnect-web.onrender.com/icons/icon-192.png",
      
//         // Ask Android to vibrate.
//         vibrate: [250, 100, 250, 100, 400],
      
//         // Keep it visible until the user interacts, where supported.
//         requireInteraction: true,
      
//         // Avoid silently replacing the previous notification.
//         renotify: true,
//         tag: `${stage}-${safeData.orderId || Date.now()}`,
      
//         data: {
//           click_action: "https://gisconnect-web.onrender.com/adminHome",
//           stage,
//           ...safeData,
//         },
//       };
//       // MODIF END JUL/19

//       // MODIF AUG/04 @ 10:45
//       // for (const s of subs) {
//       //   wpTried++;

//       //   const subscriptionEmail = normalizeEmail(s.email);
//       //   const endpoint = s.subscription?.endpoint || "";

//       //   try {
//       //     const response = await sendWebPush(
//       //       s.subscription,
//       //       payload,
//       //       {
//       //         urgency: "high",
//       //         TTL: 60 * 60 * 24,

//       //         // Unique per stage/order so unrelated notifications aren't collapsed.
//       //         topic: `${stage}-${safeData.orderId || "general"}`
//       //           .replace(/[^a-zA-Z0-9_-]/g, "")
//       //           .slice(0, 32),
//       //       }
//       //     );

//       //     wpSuccess++;

//       //     console.log("[webpush] accepted by push service:", {
//       //       stage,
//       //       email: subscriptionEmail,
//       //       statusCode: response?.statusCode,
//       //       endpointPrefix: endpoint.slice(0, 65),
//       //     });
//       //   } catch (err) {
//       //     wpFailed++;

//       //     console.warn("[webpush] send failed:", {
//       //       stage,
//       //       email: subscriptionEmail,
//       //       statusCode: err?.statusCode,
//       //       message: err?.body || err?.message,
//       //       endpointPrefix: endpoint.slice(0, 65),
//       //     });

//       //     // Subscription expired or no longer exists.
//       //     if (err?.statusCode === 404 || err?.statusCode === 410) {
//       //       await WebPushSubscription.removeByEndpoint(endpoint);
//       //       wpPruned++;

//       //       console.warn("[webpush] pruned expired subscription:", {
//       //         email: subscriptionEmail,
//       //         endpointPrefix: endpoint.slice(0, 65),
//       //       });
//       //     }
//       //   }
//       // }
//       const webPushResults = await Promise.allSettled(
//         subs.map(async (s) => {
//           const subscriptionEmail = normalizeEmail(s.email);
//           const endpoint = s.subscription?.endpoint || "";
      
//           try {
//             const response = await sendWebPush(
//               s.subscription,
//               payload,
//               {
//                 urgency: "high",
//                 TTL: 60 * 60 * 24,
//                 topic: `${stage}-${safeData.orderId || "general"}`
//                   .replace(/[^a-zA-Z0-9_-]/g, "")
//                   .slice(0, 32),
//               }
//             );
      
//             return {
//               ok: true,
//               email: subscriptionEmail,
//               endpoint,
//               statusCode: response?.statusCode || null,
//             };
//           } catch (error) {
//             return {
//               ok: false,
//               email: subscriptionEmail,
//               endpoint,
//               statusCode: error?.statusCode || null,
//               message: error?.body || error?.message,
//             };
//           }
//         })
//       );
      
//       for (const result of webPushResults) {
//         wpTried++;
      
//         if (result.status === "rejected") {
//           wpFailed++;
      
//           console.warn(
//             "[webpush] unexpected rejected promise:",
//             result.reason?.message || result.reason
//           );
      
//           continue;
//         }
      
//         const value = result.value;
      
//         if (value.ok) {
//           wpSuccess++;
      
//           console.log("[webpush] accepted by push service:", {
//             stage,
//             email: value.email,
//             statusCode: value.statusCode,
//             endpointPrefix: value.endpoint.slice(0, 65),
//           });
      
//           continue;
//         }
      
//         wpFailed++;
      
//         console.warn("[webpush] send failed:", {
//           stage,
//           email: value.email,
//           statusCode: value.statusCode,
//           message: value.message,
//           endpointPrefix: value.endpoint.slice(0, 65),
//         });
      
//         if (value.statusCode === 404 || value.statusCode === 410) {
//           await WebPushSubscription.removeByEndpoint(value.endpoint);
//           wpPruned++;
      
//           console.warn("[webpush] pruned expired subscription:", {
//             email: value.email,
//             endpointPrefix: value.endpoint.slice(0, 65),
//           });
//         }
//       }
//       // MODIF END AUG/04 @ 10:45
//     } catch (e) {
//       console.error("[notifyStage] Web Push send error:", e);
//     }

//     console.log(
//       `[notifyStage] summary stage=${stage} :: ` +
//       `FCM ok=${fcmSuccess}, FCM fail=${fcmFail}, ` +
//       `WebPush tried=${wpTried}, success=${wpSuccess}, ` +
//       `failed=${wpFailed}, pruned=${wpPruned}`
//     );
//     // MODIFY END JUL/19

//     // console.log(`[notifyStage] summary stage=${stage} :: FCM ok=${fcmSuccess}, FCM fail=${fcmFail}, WebPush tried=${wpTried}, WebPush pruned=${wpPruned}`);
//   } catch (err) {
//     console.error("notifyStage error:", err);
//   }
// }

// module.exports = { notifyStage };













