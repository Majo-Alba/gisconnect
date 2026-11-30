
const express=require('express');
const jwt=require('jsonwebtoken');
const crypto=require('crypto');
const rateLimit=require('express-rate-limit');
const Event=require('../models/NotificationEvent');
const Sub=require('../models/WebPushSubscription');
const {STAGES,recipientsForStage}=require('../notifications/roles');
const {enqueue}=require('./notify');
const router=express.Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const admins=new Set(Object.values(STAGES).flatMap(recipientsForStage));
router.post('/receipt',rateLimit({windowMs:60000,max:120}),wrap(async(req,res)=>{
 const {id,receipt,phase}=req.body||{};const field={received:'receivedAt',displayed:'displayedAt',opened:'openedAt'}[phase];
 if(!field||! /^[a-f0-9]{24}$/.test(id)||! /^[a-f0-9]{64}$/.test(receipt))return res.sendStatus(400);
 await Event.updateOne({_id:id,'deliveries.receipt':receipt},{$min:{['deliveries.$.'+field]:new Date()}});res.sendStatus(204);
}));
router.use((req,res,next)=>{try{
 if(!process.env.JWT_SECRET||process.env.JWT_SECRET==='kangarookey')return res.status(503).json({error:'JWT_SECRET no configurado de forma segura'});
 const token=jwt.verify((req.headers.authorization||'').replace(/^Bearer /,''),process.env.JWT_SECRET,{algorithms:['HS256']});
 req.email=String(token.correo||'').trim().toLowerCase();if(!admins.has(req.email))return res.sendStatus(403);next();
 }catch{return res.sendStatus(401);}});
router.get('/key',(req,res)=>res.json({publicKey:process.env.VAPID_PUBLIC_KEY||''}));
router.post('/register',wrap(async(req,res)=>{
 const {subscription:s,installationId}=req.body||{};
 let u;try{u=new URL(s.endpoint);}catch{return res.sendStatus(400);}
 const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com','notify.windows.com'];
 if(u.protocol!=='https:'||u.port||u.username||u.password||!allowed.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))||!s.keys?.auth||!s.keys?.p256dh||! /^[a-f0-9-]{36}$/.test(installationId))return res.sendStatus(400);
 const doc=await Sub.upsertForEmail({email:req.email,subscription:s,installationId,userAgent:req.get('user-agent')});
 await Sub.deleteMany({email:req.email,installationId,_id:{$ne:doc._id}});
 res.json({id:doc._id,lastSeenAt:doc.lastSeenAt});
}));
router.post('/disconnect',wrap(async(req,res)=>{await Sub.deleteOne({_id:req.body.id,email:req.email});res.sendStatus(204);}));
router.get('/inbox',wrap(async(req,res)=>{
 const rows=await Event.find({recipients:req.email,expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).limit(100).lean();
 res.json(rows.map(e=>({id:e._id,title:e.title,body:e.body,createdAt:e.createdAt,read:e.readBy.includes(req.email),deliveries:e.deliveries.filter(d=>d.email===req.email).map(({device,state,attempts,acceptedAt,receivedAt,displayedAt,openedAt,error})=>({device,state,attempts,acceptedAt,receivedAt,displayedAt,openedAt,error}))})));
}));
router.post('/read/:id',wrap(async(req,res)=>{await Event.updateOne({_id:req.params.id,recipients:req.email},{$addToSet:{readBy:req.email}});res.sendStatus(204);}));
router.post('/test',rateLimit({windowMs:60000,max:5}),wrap(async(req,res)=>{
 const sub=await Sub.findOne({_id:req.body.id,email:req.email,unified:true});if(!sub)return res.sendStatus(404);
 const e=await enqueue({stage:'TEST',title:'GISConnect · Prueba',body:'Notificación remota de prueba',recipients:[req.email],key:crypto.randomUUID(),test:true,device:sub._id});res.status(202).json({id:e._id});
}));
module.exports=router;