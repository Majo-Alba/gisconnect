
import {API} from './api';
export async function request(path,body){
 const token=JSON.parse(localStorage.getItem('gis-user')||'null')?.token;
 if(!token)throw Error('Inicia sesión nuevamente.');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(`${API}/admin/notifications${path}`,{signal:controller.signal,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
 if(!r.ok){const messages={401:'Inicia sesión nuevamente.',403:'Tu cuenta no está autorizada para notificaciones.',404:'Recurso no encontrado. Verifica la conexión o la versión del servidor.',429:'Demasiadas solicitudes. Intenta en un minuto.',503:'Servidor no disponible o JWT_SECRET no configurado.'};throw Error(`Error ${r.status} · ${messages[r.status]||'No se pudo completar la solicitud.'}`);}
 return r.status===204?null:await r.json();
 }catch(e){if(e.name==='AbortError')throw Error('El servidor no respondió en 12 segundos. Intenta nuevamente.');if(e instanceof TypeError)throw Error('No se pudo conectar al servidor. Verifica internet, API y CORS.');throw e;}finally{clearTimeout(timer);}
}
let pending;
function bounded(p,ms,message){let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(t));}
export async function syncPush(interactive=false,repair=false){
 if(!window.isSecureContext)throw Error('Las notificaciones requieren HTTPS o localhost.');
 if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))throw Error('Abre GISConnect desde el ícono instalado en un dispositivo compatible. En iPhone requiere iOS 16.4 o superior.');
 if(pending){if(!repair)return pending;try{await pending;}catch{}return syncPush(interactive,true);}
 pending=(async()=>{
 if(interactive&&Notification.permission==='default')await Notification.requestPermission();
 if(Notification.permission==='denied')throw Error('Permiso bloqueado. Habilita las notificaciones de GISConnect en los ajustes del navegador o del dispositivo y vuelve a verificar.');
 if(Notification.permission!=='granted')throw Error('Pulsa Activar / verificar y acepta el permiso de notificaciones.');
 const {publicKey}=await request('/key');if(!publicKey)throw Error('VAPID no configurado en el servidor.');
 const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(publicKey.length/4)*4,'=')),c=>c.charCodeAt(0));
 const reg=await bounded(navigator.serviceWorker.ready,15000,'Service worker no activo. Recarga la aplicación.');
 let sub=await reg.pushManager.getSubscription();const oldKey=sub?.options?.applicationServerKey;
 if(sub&&(repair||!oldKey||String(new Uint8Array(oldKey))!==String(key))){await sub.unsubscribe();sub=null;}
 if(!sub)sub=await bounded(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}),20000,'El servicio push no respondió. Revisa la conexión e intenta nuevamente.');
 let installationId=localStorage.getItem('gis-push-installation');if(!installationId){installationId=crypto.randomUUID();localStorage.setItem('gis-push-installation',installationId);}
 const result=await request('/register',{subscription:sub.toJSON(),installationId});localStorage.setItem('gis-push-device',result.id);return result;
 })();try{return await pending;}finally{pending=null;}
}

export async function disconnectPush(){
 const id=localStorage.getItem('gis-push-device');
 if(id)try{await request('/disconnect',{id});}catch{}
 const reg=await navigator.serviceWorker?.getRegistration('/');
 const sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();
 localStorage.removeItem('gis-push-device');
}




// ----> LAST FUNCTIONAL NOV28/26 @ 07:18 <----




// import { initializeApp } from "firebase/app";
// import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";

// const cfg = {
//   apiKey: import.meta.env.VITE_FB_API_KEY,
//   authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
//   projectId: import.meta.env.VITE_FB_PROJECT_ID,
//   messagingSenderId: import.meta.env.VITE_FB_MESSAGING_SENDER_ID,
//   appId: import.meta.env.VITE_FB_APP_ID,
// };
// const VAPID = import.meta.env.VITE_FB_VAPID_KEY;

// // Helper: always return an active SW registration at root
// async function getRegistration() {
//   const reg = (await navigator.serviceWorker.getRegistration("/")) || (await navigator.serviceWorker.ready);
//   if (!reg) throw new Error("No Service Worker registration at '/'");
//   return reg;
// }

// export async function registerAdminPushToken(API_BASE, email) {
//   try {
//     // Only do FCM if the environment supports it (Android/desktop)
//     if (!("Notification" in window)) return null;
//     if (!(await isSupported())) return null; // iOS Safari => false

//     if (Notification.permission === "default") {
//       const res = await Notification.requestPermission();
//       if (res !== "granted") return null;
//     }
//     if (Notification.permission === "denied") return null;

//     // Use the SW that was registered at app startup
//     const swReg = await getRegistration();
//     console.log("[FCM] using SW scope:", swReg.scope);

//     const app = initializeApp(cfg);
//     const messaging = getMessaging(app);
//     const fcmToken = await getToken(messaging, {
//       vapidKey: VAPID,
//       serviceWorkerRegistration: swReg,
//     });
//     if (!fcmToken) {
//       console.warn("[FCM] getToken returned empty token.");
//       return null;
//     }
//     console.log("[FCM] token (prefix):", fcmToken.slice(0, 24) + "…");

//     onMessage(messaging, (payload) => {
//       console.log("[FCM onMessage]", payload);
//       const title = payload?.notification?.title || payload?.data?.title || "GISConnect";
//       const body  = payload?.notification?.body  || payload?.data?.body  || "";
//       try { new Notification(title, { body, icon: "/icons/icon-192.png" }); } catch {}
//     });

//     await fetch(`${API_BASE}/admin/push/register`, {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ email, token: fcmToken }),
//     });

//     return fcmToken;
//   } catch (err) {
//     console.error("registerAdminPushToken failed:", err);
//     return null;
//   }
// }

// export async function getCurrentFcmToken() {
//   try {
//     const swReg = await getRegistration();
//     const app = initializeApp(cfg);
//     const messaging = getMessaging(app);
//     const tok = await getToken(messaging, { vapidKey: VAPID, serviceWorkerRegistration: swReg });
//     window.__FCM_TOKEN__ = tok;
//     console.log("[FCM] getCurrentFcmToken =", tok);
//     return tok;
//   } catch (e) {
//     console.warn("getCurrentFcmToken failed:", e);
//     return null;
//   }
// }

