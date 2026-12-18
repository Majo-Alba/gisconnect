



const express=require('express'), jwt=require('jsonwebtoken'), axios=require('axios'), mongoose=require('mongoose'), crypto=require('crypto');
const Order=require('../models/orderModel'), User=require('../models/newUserModel');
const {notifyStage}=require('./notify'); const {recipientsForStage}=require('../notifications/roles');
const router=express.Router();
const creditURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSahPxZ8Xq6jSlgWh7F7Rm7wqDsSyBrb6CEFdsEjyXYSkcsS62yXpiGb9GqIu8c4An3l7yBUbpe23hY/pub?gid=0&single=true&output=csv';
const rewardURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSopRkmg9wOGBMR-dShnR9hHbMjAF31kna396Jw0F3RM5C8VFSfiYoU2090_4sBTgxbri9PTmNoNrJJ/pub?gid=0&single=true&output=csv';
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function csv(s,includeHeaders=false){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){rows.push(row);row=[];}}else if(c!=='\r')cell+=c;}if(cell||row.length){row.push(cell.trim());rows.push(row);}const h=rows.shift()||[];const records=rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(h.map((k,i)=>[k.replace(/^\uFEFF/,''),r[i]||''])));return includeHeaders?{headers:h,records}:records;}
async function sheet(url){return csv((await axios.get(url,{timeout:10000})).data);}
function auth(req,res,next){
  const match=/^Bearer\s+(\S+)$/i.exec(req.headers.authorization||'');
  if(!match)return res.status(401).json({error:'Inicia sesión nuevamente',code:'AUTH_MISSING'});
  try{
    req.email=norm(jwt.verify(match[1],process.env.JWT_SECRET||'kangarookey').correo);
    if(!req.email)return res.status(401).json({error:'Inicia sesión nuevamente',code:'AUTH_INVALID'});
  }catch(err){
    const code=err.name==='TokenExpiredError'?'AUTH_EXPIRED':'AUTH_INVALID';
    return res.status(401).json({error:'Inicia sesión nuevamente',code});
  }
  next();
}
function admin(req,res,next){if(!recipientsForStage('REWARD_REDEEMED').includes(req.email))return res.status(403).json({error:'Sin acceso'});next();}
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(e=>{console.error(e);res.status(503).json({error:'No se pudo completar la operación'});});
async function credit(email){const u=await User.findOne({correo:email}).lean();if(!u)return null;const names=[u.empresa,[u.nombre,u.apellido].filter(Boolean).join(' '),email].map(norm).filter(Boolean);const rows=await sheet(creditURL);return rows.find(r=>names.includes(norm(r.NOMBRE_CLIENTE))||norm(r.CORREO_EMPRESA)===email)||null;}
const isCredit=o=>norm(o.paymentOption)==='credito';
const fields='items orderDate orderStatus paymentOption creditTermDays creditDueDate creditPaidAt paymentVerifiedAt paymentCurrency amountPayed totals currencyExchange shippingInfo pickupDetails';
const orders=email=>Order.find({userEmail:email}).select(fields).sort({orderDate:-1}).lean();
const wallet=mongoose.model('gisRewardWallet',new mongoose.Schema({_id:String,version:{type:Number,default:0},redemptions:{type:[mongoose.Schema.Types.Mixed],default:[]}}));
async function earned(email){const launch=new Date(process.env.REWARDS_LAUNCH_DATE||'2026-11-30T06:00:00Z');if(!Number.isFinite(+launch))throw Error('Invalid launch');const all=await orders(email);const paid=all.filter(o=>!norm(o.orderStatus).includes('cancel')&&new Date(isCredit(o)?o.creditPaidAt||0:o.paymentVerifiedAt||0)>=launch&&new Date(o.orderDate)>=launch).sort((a,b)=>new Date(isCredit(a)?a.creditPaidAt:a.paymentVerifiedAt)-new Date(isCredit(b)?b.creditPaidAt:b.paymentVerifiedAt));let points=0;const ledger=[];paid.forEach((o,i)=>{let mxn=0;for(const it of o.items||[]){const rate=Number(o.currencyExchange?.rate||o.totals?.[0]?.dofRate);if(it.currency==='USD'&&!(rate>0))return;mxn+=Number(it.amount)*Number(it.price)*(it.currency==='USD'?rate:1);}if(!Number.isFinite(mxn)||mxn<0)return;const n=i+1,p=Math.floor(mxn/1000)+(n===1?10:0)+(n%10===0?25:0)+(n===50?50:0)+(n===100?100:0);points+=p;ledger.push({orderId:o._id,points:p});});return {points,count:paid.length,ledger};}
async function state(email){const e=await earned(email);const w=await wallet.findOneAndUpdate({_id:email},{$setOnInsert:{version:0,redemptions:[]}},{upsert:true,new:true}).lean();return {...e,w,balance:e.points-w.redemptions.filter(r=>r.status!=='Cancelado').reduce((s,r)=>s+r.points,0)};}
function rewardPoints(value){const raw=String(value??'').trim().replace(/\s/g,'').replace(/(?:puntos|pts\.?)$/i,'');if(!raw)return null;let clean=raw;if(/^\d{1,3}(,\d{3})+$/.test(raw))clean=raw.replace(/,/g,'');else if(/^\d{1,3}(\.\d{3})+$/.test(raw))clean=raw.replace(/\./g,'');else if(!/^\d+(?:[.,]0+)?$/.test(raw))return null;const n=Number(clean.replace(',','.'));return Number.isSafeInteger(n)&&n>0?n:null;}
// Google Drive share links (".../file/d/<ID>/view?usp=sharing", "open?id=<ID>", "uc?id=<ID>") point to
// an HTML viewer page, not to the image, so <img> shows a broken image. Convert them to Google's direct
// image host. Any other URL is returned unchanged. The Drive file must be shared as "Anyone with the link".
function driveImage(url){const raw=String(url||'').trim();if(!raw)return '';let u;try{u=new URL(raw);}catch{return '';}if(u.protocol!=='https:'&&u.protocol!=='http:')return '';if(!/(^|\.)(drive|docs)\.google\.com$/.test(u.hostname))return raw;const id=(u.pathname.match(/\/d\/([\w-]{10,})/)||[])[1]||u.searchParams.get('id');return id&&/^[\w-]{10,}$/.test(id)?`https://lh3.googleusercontent.com/d/${id}=w1000`:raw;}
async function catalog(){const response=await axios.get(rewardURL,{timeout:15000,responseType:'text'});const raw=String(response.data||'');if(/^\s*</.test(raw))throw Error('Rewards sheet returned HTML');const {headers,records:rows}=csv(raw,true);const header=headers.map(k=>k.trim().replace(/^\uFEFF/,'').toUpperCase());const missing=['NOMBRE_PRODUCTO','PUNTOS_PRODUCTO','DESCRIPCION'].filter(k=>!header.includes(k));if(!header.includes('IMAGEN_URL')&&!header.includes('IMAGE_URL'))missing.push('IMAGEN_URL (or IMAGE_URL)');if(missing.length)throw Error('Rewards CSV headers missing: '+missing.join(', ')+'; received: '+header.join(', '));return rows.map(row=>{const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.trim().toUpperCase(),v]));return {id:crypto.createHash('sha256').update(r.NOMBRE_PRODUCTO+'|'+r.DESCRIPCION).digest('hex'),name:r.NOMBRE_PRODUCTO,description:r.DESCRIPCION,image:driveImage(r.IMAGEN_URL||r.IMAGE_URL||''),points:rewardPoints(r.PUNTOS_PRODUCTO)};}).filter(r=>r.name);}
router.use('/programs',auth);
router.get('/programs/home',wrap(async(req,res)=>{const [c,s]=await Promise.all([credit(req.email).catch(()=>null),state(req.email)]);res.json({credit:!!c,points:s.balance});}));
router.get('/programs/credit',wrap(async(req,res)=>{if(!await credit(req.email))return res.status(403).json({error:'Sin crédito'});res.json((await orders(req.email)).filter(isCredit));}));
router.get('/programs/history',wrap(async(req,res)=>res.json((await orders(req.email)).filter(o=>o.paymentVerifiedAt&&!norm(o.orderStatus).includes('cancel')))));
router.get('/programs/rewards/catalog',wrap(async(req,res)=>res.json({catalog:await catalog()})));
router.get('/programs/rewards/balance',wrap(async(req,res)=>{const s=await state(req.email);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions});}));
router.get('/programs/rewards',wrap(async(req,res)=>{const [s,rewards]=await Promise.all([state(req.email),catalog()]);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions,catalog:rewards});}));
router.post('/programs/redeem',wrap(async(req,res)=>{const r=(await catalog()).find(x=>x.id===req.body.id);if(!r||!Number.isSafeInteger(r.points)||r.points<=0)return res.status(404).json({error:'Recompensa no disponible'});const key=String(req.body.key||'');if(!/^[a-zA-Z0-9-]{16,80}$/.test(key))return res.status(400).json({error:'Solicitud inválida'});const s=await state(req.email);if(s.w.redemptions.some(x=>x.id===key))return res.json({ok:true});if(s.balance<r.points)return res.status(409).json({error:'Puntos insuficientes'});const redemption={...r,id:key,status:'Canje solicitado',date:new Date(),shipping:String(req.body.shipping||'').slice(0,500)};if(!redemption.shipping.trim())return res.status(400).json({error:'Indica dirección de entrega'});const result=await wallet.updateOne({_id:req.email,version:s.w.version},{$push:{redemptions:redemption},$inc:{version:1}});if(!result.modifiedCount)return res.status(409).json({error:'Intenta nuevamente'});try{await notifyStage('REWARD_REDEEMED','¡Nuevo canje de recompensa!',`${req.email}: ${r.name}`,{orderId:key});}catch(e){console.error(e);}res.json({ok:true});}));
const creditAdmin=(req,res,next)=>recipientsForStage('EVIDENCIA_DE_PAGO').includes(req.email)?next():res.status(403).json({error:'Sin acceso a créditos'});
const creditQuery={paymentOption:/^cr[eé]dito$/i,orderStatus:{$not:/cancel/i}};
router.get('/programs/admin',admin,wrap(async(req,res)=>res.json({redemptions:(await wallet.find().lean()).flatMap(w=>w.redemptions.map(r=>({...r,email:w._id}))).sort((a,b)=>new Date(b.date)-new Date(a.date))})));
router.get('/programs/admin/credits',creditAdmin,wrap(async(req,res)=>res.json({credits:await Order.find(creditQuery).select(fields+' userEmail').sort({orderDate:-1}).lean()})));
router.patch('/programs/admin',admin,wrap(async(req,res)=>{const statuses=['Canje solicitado','Disponibilidad confirmada','Preparando recompensa','Enviado','Entregado','Cancelado'];const {email,id,status}=req.body;if(!statuses.includes(status))return res.sendStatus(400);const w=await wallet.findById(email).lean();const r=w?.redemptions.find(x=>x.id===id);if(!r||['Entregado','Cancelado'].includes(r.status))return res.sendStatus(409);if(status!=='Cancelado'&&statuses.indexOf(status)!==statuses.indexOf(r.status)+1)return res.sendStatus(409);const result=await wallet.updateOne({_id:email,version:w.version,'redemptions.id':id},{$set:{'redemptions.$.status':status},$inc:{version:1}});res.sendStatus(result.modifiedCount?200:409);}));
router.post('/programs/credit-paid/:id',creditAdmin,wrap(async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Pedido inválido'});const result=await Order.updateOne({...creditQuery,_id:req.params.id,creditPaidAt:null},{$set:{creditPaidAt:new Date()}});if(!result.modifiedCount)return res.status(409).json({error:'Pedido no disponible o ya pagado'});res.json({ok:true});}));
module.exports={router,credit,auth,admin};









// ---> LAST FUNCTIONAL DEC18/26 @ 07:43 <---




// const express=require('express'), jwt=require('jsonwebtoken'), axios=require('axios'), mongoose=require('mongoose'), crypto=require('crypto');
// const Order=require('../models/orderModel'), User=require('../models/newUserModel');
// const {notifyStage}=require('./notify'); const {recipientsForStage}=require('../notifications/roles');
// const router=express.Router();
// const creditURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSahPxZ8Xq6jSlgWh7F7Rm7wqDsSyBrb6CEFdsEjyXYSkcsS62yXpiGb9GqIu8c4An3l7yBUbpe23hY/pub?gid=0&single=true&output=csv';
// const rewardURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSopRkmg9wOGBMR-dShnR9hHbMjAF31kna396Jw0F3RM5C8VFSfiYoU2090_4sBTgxbri9PTmNoNrJJ/pub?gid=0&single=true&output=csv';
// const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
// function csv(s,includeHeaders=false){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){rows.push(row);row=[];}}else if(c!=='\r')cell+=c;}if(cell||row.length){row.push(cell.trim());rows.push(row);}const h=rows.shift()||[];const records=rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(h.map((k,i)=>[k.replace(/^\uFEFF/,''),r[i]||''])));return includeHeaders?{headers:h,records}:records;}
// async function sheet(url){return csv((await axios.get(url,{timeout:10000})).data);}
// function auth(req,res,next){
//   const match=/^Bearer\s+(\S+)$/i.exec(req.headers.authorization||'');
//   if(!match)return res.status(401).json({error:'Inicia sesión nuevamente',code:'AUTH_MISSING'});
//   try{
//     req.email=norm(jwt.verify(match[1],process.env.JWT_SECRET||'kangarookey').correo);
//     if(!req.email)return res.status(401).json({error:'Inicia sesión nuevamente',code:'AUTH_INVALID'});
//   }catch(err){
//     const code=err.name==='TokenExpiredError'?'AUTH_EXPIRED':'AUTH_INVALID';
//     return res.status(401).json({error:'Inicia sesión nuevamente',code});
//   }
//   next();
// }
// function admin(req,res,next){if(!recipientsForStage('REWARD_REDEEMED').includes(req.email))return res.status(403).json({error:'Sin acceso'});next();}
// const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(e=>{console.error(e);res.status(503).json({error:'No se pudo completar la operación'});});
// async function credit(email){const u=await User.findOne({correo:email}).lean();if(!u)return null;const names=[u.empresa,[u.nombre,u.apellido].filter(Boolean).join(' '),email].map(norm).filter(Boolean);const rows=await sheet(creditURL);return rows.find(r=>names.includes(norm(r.NOMBRE_CLIENTE))||norm(r.CORREO_EMPRESA)===email)||null;}
// const isCredit=o=>norm(o.paymentOption)==='credito';
// const fields='items orderDate orderStatus paymentOption creditTermDays creditDueDate creditPaidAt paymentVerifiedAt paymentCurrency amountPayed totals currencyExchange shippingInfo pickupDetails';
// const orders=email=>Order.find({userEmail:email}).select(fields).sort({orderDate:-1}).lean();
// const wallet=mongoose.model('gisRewardWallet',new mongoose.Schema({_id:String,version:{type:Number,default:0},redemptions:{type:[mongoose.Schema.Types.Mixed],default:[]}}));
// async function earned(email){const launch=new Date(process.env.REWARDS_LAUNCH_DATE||'2026-11-30T06:00:00Z');if(!Number.isFinite(+launch))throw Error('Invalid launch');const all=await orders(email);const paid=all.filter(o=>!norm(o.orderStatus).includes('cancel')&&new Date(isCredit(o)?o.creditPaidAt||0:o.paymentVerifiedAt||0)>=launch&&new Date(o.orderDate)>=launch).sort((a,b)=>new Date(isCredit(a)?a.creditPaidAt:a.paymentVerifiedAt)-new Date(isCredit(b)?b.creditPaidAt:b.paymentVerifiedAt));let points=0;const ledger=[];paid.forEach((o,i)=>{let mxn=0;for(const it of o.items||[]){const rate=Number(o.currencyExchange?.rate||o.totals?.[0]?.dofRate);if(it.currency==='USD'&&!(rate>0))return;mxn+=Number(it.amount)*Number(it.price)*(it.currency==='USD'?rate:1);}if(!Number.isFinite(mxn)||mxn<0)return;const n=i+1,p=Math.floor(mxn/1000)+(n===1?10:0)+(n%10===0?25:0)+(n===50?50:0)+(n===100?100:0);points+=p;ledger.push({orderId:o._id,points:p});});return {points,count:paid.length,ledger};}
// async function state(email){const e=await earned(email);const w=await wallet.findOneAndUpdate({_id:email},{$setOnInsert:{version:0,redemptions:[]}},{upsert:true,new:true}).lean();return {...e,w,balance:e.points-w.redemptions.filter(r=>r.status!=='Cancelado').reduce((s,r)=>s+r.points,0)};}
// function rewardPoints(value){const raw=String(value??'').trim().replace(/\s/g,'').replace(/(?:puntos|pts\.?)$/i,'');if(!raw)return null;let clean=raw;if(/^\d{1,3}(,\d{3})+$/.test(raw))clean=raw.replace(/,/g,'');else if(/^\d{1,3}(\.\d{3})+$/.test(raw))clean=raw.replace(/\./g,'');else if(!/^\d+(?:[.,]0+)?$/.test(raw))return null;const n=Number(clean.replace(',','.'));return Number.isSafeInteger(n)&&n>0?n:null;}
// async function catalog(){const response=await axios.get(rewardURL,{timeout:15000,responseType:'text'});const raw=String(response.data||'');if(/^\s*</.test(raw))throw Error('Rewards sheet returned HTML');const {headers,records:rows}=csv(raw,true);const header=headers.map(k=>k.trim().replace(/^\uFEFF/,'').toUpperCase());const missing=['NOMBRE_PRODUCTO','PUNTOS_PRODUCTO','DESCRIPCION'].filter(k=>!header.includes(k));if(!header.includes('IMAGEN_URL')&&!header.includes('IMAGE_URL'))missing.push('IMAGEN_URL (or IMAGE_URL)');if(missing.length)throw Error('Rewards CSV headers missing: '+missing.join(', ')+'; received: '+header.join(', '));return rows.map(row=>{const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.trim().toUpperCase(),v]));return {id:crypto.createHash('sha256').update(r.NOMBRE_PRODUCTO+'|'+r.DESCRIPCION).digest('hex'),name:r.NOMBRE_PRODUCTO,description:r.DESCRIPCION,image:r.IMAGEN_URL||r.IMAGE_URL||'',points:rewardPoints(r.PUNTOS_PRODUCTO)};}).filter(r=>r.name);}
// router.use('/programs',auth);
// router.get('/programs/home',wrap(async(req,res)=>{const [c,s]=await Promise.all([credit(req.email).catch(()=>null),state(req.email)]);res.json({credit:!!c,points:s.balance});}));
// router.get('/programs/credit',wrap(async(req,res)=>{if(!await credit(req.email))return res.status(403).json({error:'Sin crédito'});res.json((await orders(req.email)).filter(isCredit));}));
// router.get('/programs/history',wrap(async(req,res)=>res.json((await orders(req.email)).filter(o=>o.paymentVerifiedAt&&!norm(o.orderStatus).includes('cancel')))));
// router.get('/programs/rewards/catalog',wrap(async(req,res)=>res.json({catalog:await catalog()})));
// router.get('/programs/rewards/balance',wrap(async(req,res)=>{const s=await state(req.email);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions});}));
// router.get('/programs/rewards',wrap(async(req,res)=>{const [s,rewards]=await Promise.all([state(req.email),catalog()]);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions,catalog:rewards});}));
// router.post('/programs/redeem',wrap(async(req,res)=>{const r=(await catalog()).find(x=>x.id===req.body.id);if(!r||!Number.isSafeInteger(r.points)||r.points<=0)return res.status(404).json({error:'Recompensa no disponible'});const key=String(req.body.key||'');if(!/^[a-zA-Z0-9-]{16,80}$/.test(key))return res.status(400).json({error:'Solicitud inválida'});const s=await state(req.email);if(s.w.redemptions.some(x=>x.id===key))return res.json({ok:true});if(s.balance<r.points)return res.status(409).json({error:'Puntos insuficientes'});const redemption={...r,id:key,status:'Canje solicitado',date:new Date(),shipping:String(req.body.shipping||'').slice(0,500)};if(!redemption.shipping.trim())return res.status(400).json({error:'Indica dirección de entrega'});const result=await wallet.updateOne({_id:req.email,version:s.w.version},{$push:{redemptions:redemption},$inc:{version:1}});if(!result.modifiedCount)return res.status(409).json({error:'Intenta nuevamente'});try{await notifyStage('REWARD_REDEEMED','¡Nuevo canje de recompensa!',`${req.email}: ${r.name}`,{orderId:key});}catch(e){console.error(e);}res.json({ok:true});}));
// const creditAdmin=(req,res,next)=>recipientsForStage('EVIDENCIA_DE_PAGO').includes(req.email)?next():res.status(403).json({error:'Sin acceso a créditos'});
// const creditQuery={paymentOption:/^cr[eé]dito$/i,orderStatus:{$not:/cancel/i}};
// router.get('/programs/admin',admin,wrap(async(req,res)=>res.json({redemptions:(await wallet.find().lean()).flatMap(w=>w.redemptions.map(r=>({...r,email:w._id}))).sort((a,b)=>new Date(b.date)-new Date(a.date))})));
// router.get('/programs/admin/credits',creditAdmin,wrap(async(req,res)=>res.json({credits:await Order.find(creditQuery).select(fields+' userEmail').sort({orderDate:-1}).lean()})));
// router.patch('/programs/admin',admin,wrap(async(req,res)=>{const statuses=['Canje solicitado','Disponibilidad confirmada','Preparando recompensa','Enviado','Entregado','Cancelado'];const {email,id,status}=req.body;if(!statuses.includes(status))return res.sendStatus(400);const w=await wallet.findById(email).lean();const r=w?.redemptions.find(x=>x.id===id);if(!r||['Entregado','Cancelado'].includes(r.status))return res.sendStatus(409);if(status!=='Cancelado'&&statuses.indexOf(status)!==statuses.indexOf(r.status)+1)return res.sendStatus(409);const result=await wallet.updateOne({_id:email,version:w.version,'redemptions.id':id},{$set:{'redemptions.$.status':status},$inc:{version:1}});res.sendStatus(result.modifiedCount?200:409);}));
// router.post('/programs/credit-paid/:id',creditAdmin,wrap(async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Pedido inválido'});const result=await Order.updateOne({...creditQuery,_id:req.params.id,creditPaidAt:null},{$set:{creditPaidAt:new Date()}});if(!result.modifiedCount)return res.status(409).json({error:'Pedido no disponible o ya pagado'});res.json({ok:true});}));
// module.exports={router,credit,auth,admin};






// ----> LAST FUNCTIONAL DEC03/26 @ 17:44 <----




// const express=require('express'), jwt=require('jsonwebtoken'), axios=require('axios'), mongoose=require('mongoose'), crypto=require('crypto');
// const Order=require('../models/orderModel'), User=require('../models/newUserModel');
// const {notifyStage}=require('./notify'); const {recipientsForStage}=require('../notifications/roles');
// const router=express.Router();
// const creditURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSahPxZ8Xq6jSlgWh7F7Rm7wqDsSyBrb6CEFdsEjyXYSkcsS62yXpiGb9GqIu8c4An3l7yBUbpe23hY/pub?gid=0&single=true&output=csv';
// const rewardURL='https://docs.google.com/spreadsheets/d/e/2PACX-1vSopRkmg9wOGBMR-dShnR9hHbMjAF31kna396Jw0F3RM5C8VFSfiYoU2090_4sBTgxbri9PTmNoNrJJ/pub?gid=0&single=true&output=csv';
// const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
// function csv(s,includeHeaders=false){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){rows.push(row);row=[];}}else if(c!=='\r')cell+=c;}if(cell||row.length){row.push(cell.trim());rows.push(row);}const h=rows.shift()||[];const records=rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(h.map((k,i)=>[k.replace(/^\uFEFF/,''),r[i]||''])));return includeHeaders?{headers:h,records}:records;}
// async function sheet(url){return csv((await axios.get(url,{timeout:10000})).data);}
// function auth(req,res,next){try{req.email=norm(jwt.verify((req.headers.authorization||'').split(' ')[1],process.env.JWT_SECRET||'kangarookey').correo);if(!req.email)throw Error();next();}catch{res.status(401).json({error:'Inicia sesión nuevamente'});}}
// function admin(req,res,next){if(!recipientsForStage('REWARD_REDEEMED').includes(req.email))return res.status(403).json({error:'Sin acceso'});next();}
// const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(e=>{console.error(e);res.status(503).json({error:'No se pudo completar la operación'});});
// async function credit(email){const u=await User.findOne({correo:email}).lean();if(!u)return null;const names=[u.empresa,[u.nombre,u.apellido].filter(Boolean).join(' '),email].map(norm).filter(Boolean);const rows=await sheet(creditURL);return rows.find(r=>names.includes(norm(r.NOMBRE_CLIENTE))||norm(r.CORREO_EMPRESA)===email)||null;}
// const isCredit=o=>norm(o.paymentOption)==='credito';
// const fields='items orderDate orderStatus paymentOption creditTermDays creditDueDate creditPaidAt paymentVerifiedAt paymentCurrency amountPayed totals currencyExchange shippingInfo pickupDetails';
// const orders=email=>Order.find({userEmail:email}).select(fields).sort({orderDate:-1}).lean();
// const wallet=mongoose.model('gisRewardWallet',new mongoose.Schema({_id:String,version:{type:Number,default:0},redemptions:{type:[mongoose.Schema.Types.Mixed],default:[]}}));
// async function earned(email){const launch=new Date(process.env.REWARDS_LAUNCH_DATE||'2026-11-30T06:00:00Z');if(!Number.isFinite(+launch))throw Error('Invalid launch');const all=await orders(email);const paid=all.filter(o=>!norm(o.orderStatus).includes('cancel')&&new Date(isCredit(o)?o.creditPaidAt||0:o.paymentVerifiedAt||0)>=launch&&new Date(o.orderDate)>=launch).sort((a,b)=>new Date(isCredit(a)?a.creditPaidAt:a.paymentVerifiedAt)-new Date(isCredit(b)?b.creditPaidAt:b.paymentVerifiedAt));let points=0;const ledger=[];paid.forEach((o,i)=>{let mxn=0;for(const it of o.items||[]){const rate=Number(o.currencyExchange?.rate||o.totals?.[0]?.dofRate);if(it.currency==='USD'&&!(rate>0))return;mxn+=Number(it.amount)*Number(it.price)*(it.currency==='USD'?rate:1);}if(!Number.isFinite(mxn)||mxn<0)return;const n=i+1,p=Math.floor(mxn/1000)+(n===1?10:0)+(n%10===0?25:0)+(n===50?50:0)+(n===100?100:0);points+=p;ledger.push({orderId:o._id,points:p});});return {points,count:paid.length,ledger};}
// async function state(email){const e=await earned(email);const w=await wallet.findOneAndUpdate({_id:email},{$setOnInsert:{version:0,redemptions:[]}},{upsert:true,new:true}).lean();return {...e,w,balance:e.points-w.redemptions.filter(r=>r.status!=='Cancelado').reduce((s,r)=>s+r.points,0)};}
// function rewardPoints(value){const raw=String(value??'').trim().replace(/\s/g,'').replace(/(?:puntos|pts\.?)$/i,'');if(!raw)return null;let clean=raw;if(/^\d{1,3}(,\d{3})+$/.test(raw))clean=raw.replace(/,/g,'');else if(/^\d{1,3}(\.\d{3})+$/.test(raw))clean=raw.replace(/\./g,'');else if(!/^\d+(?:[.,]0+)?$/.test(raw))return null;const n=Number(clean.replace(',','.'));return Number.isSafeInteger(n)&&n>0?n:null;}
// async function catalog(){const response=await axios.get(rewardURL,{timeout:15000,responseType:'text'});const raw=String(response.data||'');if(/^\s*</.test(raw))throw Error('Rewards sheet returned HTML');const {headers,records:rows}=csv(raw,true);const header=headers.map(k=>k.trim().replace(/^\uFEFF/,'').toUpperCase());const missing=['NOMBRE_PRODUCTO','PUNTOS_PRODUCTO','DESCRIPCION'].filter(k=>!header.includes(k));if(!header.includes('IMAGEN_URL')&&!header.includes('IMAGE_URL'))missing.push('IMAGEN_URL (or IMAGE_URL)');if(missing.length)throw Error('Rewards CSV headers missing: '+missing.join(', ')+'; received: '+header.join(', '));return rows.map(row=>{const r=Object.fromEntries(Object.entries(row).map(([k,v])=>[k.trim().toUpperCase(),v]));return {id:crypto.createHash('sha256').update(r.NOMBRE_PRODUCTO+'|'+r.DESCRIPCION).digest('hex'),name:r.NOMBRE_PRODUCTO,description:r.DESCRIPCION,image:r.IMAGEN_URL||r.IMAGE_URL||'',points:rewardPoints(r.PUNTOS_PRODUCTO)};}).filter(r=>r.name);}
// router.use('/programs',auth);
// router.get('/programs/home',wrap(async(req,res)=>{const [c,s]=await Promise.all([credit(req.email).catch(()=>null),state(req.email)]);res.json({credit:!!c,points:s.balance});}));
// router.get('/programs/credit',wrap(async(req,res)=>{if(!await credit(req.email))return res.status(403).json({error:'Sin crédito'});res.json((await orders(req.email)).filter(isCredit));}));
// router.get('/programs/history',wrap(async(req,res)=>res.json((await orders(req.email)).filter(o=>o.paymentVerifiedAt&&!norm(o.orderStatus).includes('cancel')))));
// router.get('/programs/rewards/catalog',wrap(async(req,res)=>res.json({catalog:await catalog()})));
// router.get('/programs/rewards/balance',wrap(async(req,res)=>{const s=await state(req.email);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions});}));
// router.get('/programs/rewards',wrap(async(req,res)=>{const [s,rewards]=await Promise.all([state(req.email),catalog()]);res.json({balance:s.balance,count:s.count,ledger:s.ledger,redemptions:s.w.redemptions,catalog:rewards});}));
// router.post('/programs/redeem',wrap(async(req,res)=>{const r=(await catalog()).find(x=>x.id===req.body.id);if(!r||!Number.isSafeInteger(r.points)||r.points<=0)return res.status(404).json({error:'Recompensa no disponible'});const key=String(req.body.key||'');if(!/^[a-zA-Z0-9-]{16,80}$/.test(key))return res.status(400).json({error:'Solicitud inválida'});const s=await state(req.email);if(s.w.redemptions.some(x=>x.id===key))return res.json({ok:true});if(s.balance<r.points)return res.status(409).json({error:'Puntos insuficientes'});const redemption={...r,id:key,status:'Canje solicitado',date:new Date(),shipping:String(req.body.shipping||'').slice(0,500)};if(!redemption.shipping.trim())return res.status(400).json({error:'Indica dirección de entrega'});const result=await wallet.updateOne({_id:req.email,version:s.w.version},{$push:{redemptions:redemption},$inc:{version:1}});if(!result.modifiedCount)return res.status(409).json({error:'Intenta nuevamente'});try{await notifyStage('REWARD_REDEEMED','¡Nuevo canje de recompensa!',`${req.email}: ${r.name}`,{orderId:key});}catch(e){console.error(e);}res.json({ok:true});}));
// const creditAdmin=(req,res,next)=>recipientsForStage('EVIDENCIA_DE_PAGO').includes(req.email)?next():res.status(403).json({error:'Sin acceso a créditos'});
// const creditQuery={paymentOption:/^cr[eé]dito$/i,orderStatus:{$not:/cancel/i}};
// router.get('/programs/admin',admin,wrap(async(req,res)=>res.json({redemptions:(await wallet.find().lean()).flatMap(w=>w.redemptions.map(r=>({...r,email:w._id}))).sort((a,b)=>new Date(b.date)-new Date(a.date))})));
// router.get('/programs/admin/credits',creditAdmin,wrap(async(req,res)=>res.json({credits:await Order.find(creditQuery).select(fields+' userEmail').sort({orderDate:-1}).lean()})));
// router.patch('/programs/admin',admin,wrap(async(req,res)=>{const statuses=['Canje solicitado','Disponibilidad confirmada','Preparando recompensa','Enviado','Entregado','Cancelado'];const {email,id,status}=req.body;if(!statuses.includes(status))return res.sendStatus(400);const w=await wallet.findById(email).lean();const r=w?.redemptions.find(x=>x.id===id);if(!r||['Entregado','Cancelado'].includes(r.status))return res.sendStatus(409);if(status!=='Cancelado'&&statuses.indexOf(status)!==statuses.indexOf(r.status)+1)return res.sendStatus(409);const result=await wallet.updateOne({_id:email,version:w.version,'redemptions.id':id},{$set:{'redemptions.$.status':status},$inc:{version:1}});res.sendStatus(result.modifiedCount?200:409);}));
// router.post('/programs/credit-paid/:id',creditAdmin,wrap(async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Pedido inválido'});const result=await Order.updateOne({...creditQuery,_id:req.params.id,creditPaidAt:null},{$set:{creditPaidAt:new Date()}});if(!result.modifiedCount)return res.status(409).json({error:'Pedido no disponible o ya pagado'});res.json({ok:true});}));
// module.exports={router,credit,auth,admin};




