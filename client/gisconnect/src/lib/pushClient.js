
// client/gisconnect/src/lib/pushClient.js
import { API } from './api';
import { getDevice, saveDevice, clearDevice, keyBytes, sameKey } from './pushStore';

/** Error with a machine-readable `code` so the UI can tell the user what to do. */
export class PushError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code; // UNSUPPORTED | DENIED | PERMISSION | SESSION | FORBIDDEN | GESTURE | NETWORK | SERVER
    this.status = status;
  }
}

const MESSAGES = {
  401: 'Tu sesión expiró. Cierra sesión e inicia nuevamente.',
  403: 'Tu cuenta no está autorizada para recibir notificaciones push. Contacta al administrador.',
  404: 'Recurso no encontrado. Verifica la conexión o la versión del servidor.',
  429: 'Demasiadas solicitudes. Intenta en un minuto.',
  503: 'Servidor no disponible o JWT_SECRET no configurado.',
};
const CODES = { 401: 'SESSION', 403: 'FORBIDDEN' };

// How often an automatic (background) sync really talks to the server.
const AUTO_SYNC_EVERY_MS = 30 * 60 * 1000;

function session() {
  try {
    const token = JSON.parse(localStorage.getItem('gis-user') || 'null')?.token;
    if (!token) return null;
    let exp = 0;
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      exp = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).exp || 0;
    } catch { /* opaque token */ }
    return { token, expired: !!exp && exp * 1000 < Date.now() + 60000, tag: token.slice(-16) };
  } catch { return null; }
}

async function call(path, { body, token, timeout = 12000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const r = await fetch(`${API}/admin/notifications${path}`, {
      signal: controller.signal,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    if (!r.ok) {
      let extra = null;
      try { extra = await r.json(); } catch { /* no body */ }
      const err = new PushError(`Error ${r.status} · ${MESSAGES[r.status] || 'No se pudo completar la solicitud.'}`, CODES[r.status] || 'SERVER', r.status);
      err.body = extra;
      throw err;
    }
    return r.status === 204 ? null : await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new PushError('El servidor no respondió a tiempo. Intenta nuevamente.', 'NETWORK');
    if (e instanceof TypeError) throw new PushError('No se pudo conectar al servidor. Verifica internet, API y CORS.', 'NETWORK');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Authenticated request (used by NotificationCenter for inbox / test / read). */
export async function request(path, body) {
  const s = session();
  if (!s) throw new PushError('Inicia sesión nuevamente.', 'SESSION', 401);
  return call(path, { body, token: s.token });
}

function bounded(p, ms, message, code = 'NETWORK') {
  let t;
  return Promise.race([p, new Promise((_, reject) => { t = setTimeout(() => reject(new PushError(message, code)), ms); })])
    .finally(() => clearTimeout(t));
}

export function pushSupported() {
  return window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
}

export function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function subscribe(reg, key) {
  try {
    return await bounded(
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
      20000,
      'El servicio push no respondió. Revisa la conexión e intenta nuevamente.'
    );
  } catch (e) {
    if (e instanceof PushError) throw e;
    // iOS only allows subscribe() from a tap; also thrown if permission was revoked.
    if (e?.name === 'NotAllowedError') {
      throw new PushError('Toca "Activar notificaciones" para reconectar este dispositivo.', 'GESTURE');
    }
    throw new PushError(`No se pudo crear la suscripción push (${e?.name || 'error'}).`, 'SERVER');
  }
}

let pending;

/**
 * Make sure this device has a valid push subscription registered on the server.
 * - interactive: called from a button tap (may ask permission / subscribe on iOS)
 * - repair: throw away the current subscription and create a fresh one
 * Resolves with { id, lastSeenAt }.
 */
export async function syncPush(interactive = false, repair = false) {
  if (!window.isSecureContext) throw new PushError('Las notificaciones requieren HTTPS o localhost.', 'UNSUPPORTED');
  if (!pushSupported()) {
    throw new PushError(
      isIOS()
        ? 'En iPhone/iPad abre GISConnect desde el ícono en tu pantalla de inicio (Compartir → Agregar a inicio). Requiere iOS 16.4 o superior.'
        : 'Este navegador no admite notificaciones push. Usa Chrome o abre la app instalada.',
      'UNSUPPORTED'
    );
  }
  if (pending) {
    if (!repair && !interactive) return pending;
    try { await pending; } catch { /* run again below */ }
  }

  pending = (async () => {
    if (interactive && Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission === 'denied') {
      throw new PushError('Permiso bloqueado. Habilita las notificaciones de GISConnect en los ajustes del navegador o del dispositivo y vuelve a verificar.', 'DENIED');
    }
    if (Notification.permission !== 'granted') {
      throw new PushError('Pulsa "Activar notificaciones" y acepta el permiso.', 'PERMISSION');
    }

    const s = session();
    const loggedIn = s && !s.expired;
    let dev = (await getDevice()) || {};

    // Server VAPID key (fall back to the cached one if the login expired).
    let publicKey = dev.publicKey;
    if (loggedIn) {
      try { ({ publicKey } = await call('/key', { token: s.token })); } catch (e) { if (!publicKey) throw e; }
    }
    if (!publicKey) throw new PushError('Tu sesión expiró. Inicia sesión nuevamente para activar notificaciones.', 'SESSION', 401);

    const reg = await bounded(navigator.serviceWorker.ready, 15000, 'Service worker no activo. Recarga la aplicación.');
    let sub = await reg.pushManager.getSubscription();

    // Recreate only when necessary. (Before, a missing applicationServerKey made it
    // unsubscribe/resubscribe on EVERY check, killing in-flight notifications.)
    const currentKey = sub?.options?.applicationServerKey;
    const keyChanged = currentKey ? !sameKey(currentKey, publicKey) : (dev.publicKey && dev.publicKey !== publicKey);
    if (sub && (repair || keyChanged)) { try { await sub.unsubscribe(); } catch { /* ignore */ } sub = null; }

    // Background path: nothing changed and we synced recently → no network.
    if (!interactive && !repair && sub && dev.deviceId && dev.endpoint === sub.endpoint &&
        Date.now() - (dev.syncedAt || 0) < AUTO_SYNC_EVERY_MS && (!loggedIn || dev.tokenTag === s.tag)) {
      return { id: dev.deviceId, lastSeenAt: new Date(dev.syncedAt).toISOString(), cached: true };
    }

    if (!sub) sub = await subscribe(reg, keyBytes(publicKey));

    const installationId = dev.installationId || localStorage.getItem('gis-push-installation') || crypto.randomUUID();
    localStorage.setItem('gis-push-installation', installationId);

    const send = async (subscription) => {
      if (loggedIn) {
        try {
          return await call('/register', { token: s.token, body: { subscription: subscription.toJSON(), installationId } });
        } catch (e) {
          if (e.status !== 401 || !dev.deviceSecret) throw e; // token rejected → try device secret
        }
      }
      if (!dev.deviceSecret) throw new PushError('Tu sesión expiró. Inicia sesión nuevamente para activar notificaciones.', 'SESSION', 401);
      try {
        return await call('/refresh', { body: { installationId, deviceSecret: dev.deviceSecret, subscription: subscription.toJSON() } });
      } catch (e) {
        if (e.status === 401) { await clearDevice(); dev = {}; throw new PushError('Tu sesión expiró. Inicia sesión nuevamente para activar notificaciones.', 'SESSION', 401); }
        throw e;
      }
    };

    let result;
    try {
      result = await send(sub);
    } catch (e) {
      if (e.status !== 409) throw e;
      // Server says this endpoint is dead (410 from the push service): make a new one.
      try { await sub.unsubscribe(); } catch { /* ignore */ }
      sub = await subscribe(reg, keyBytes(publicKey));
      result = await send(sub);
    }

    await saveDevice({
      installationId,
      deviceId: String(result.id),
      deviceSecret: result.deviceSecret || dev.deviceSecret,
      publicKey,
      api: API,
      email: result.email || dev.email,
      endpoint: sub.endpoint,
      syncedAt: Date.now(),
      tokenTag: loggedIn ? s.tag : dev.tokenTag,
    });
    localStorage.setItem('gis-push-device', String(result.id));
    return { id: String(result.id), lastSeenAt: result.lastSeenAt };
  })();

  try { return await pending; } finally { pending = null; }
}

export async function disconnectPush() {
  const id = localStorage.getItem('gis-push-device');
  if (id) try { await request('/disconnect', { id }); } catch { /* ignore */ }
  try {
    const reg = await navigator.serviceWorker?.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch { /* ignore */ }
  await clearDevice();
  localStorage.removeItem('gis-push-device');
}




// ----> LAST FUNCTIONAL DEC03/26 @ 18:30 <----




// import {API} from './api';
// export async function request(path,body){
//  const token=JSON.parse(localStorage.getItem('gis-user')||'null')?.token;
//  if(!token)throw Error('Inicia sesión nuevamente.');
//  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
//  try{const r=await fetch(`${API}/admin/notifications${path}`,{signal:controller.signal,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
//  if(!r.ok){const messages={401:'Inicia sesión nuevamente.',403:'Tu cuenta no está autorizada para notificaciones.',404:'Recurso no encontrado. Verifica la conexión o la versión del servidor.',429:'Demasiadas solicitudes. Intenta en un minuto.',503:'Servidor no disponible o JWT_SECRET no configurado.'};throw Error(`Error ${r.status} · ${messages[r.status]||'No se pudo completar la solicitud.'}`);}
//  return r.status===204?null:await r.json();
//  }catch(e){if(e.name==='AbortError')throw Error('El servidor no respondió en 12 segundos. Intenta nuevamente.');if(e instanceof TypeError)throw Error('No se pudo conectar al servidor. Verifica internet, API y CORS.');throw e;}finally{clearTimeout(timer);}
// }
// let pending;
// function bounded(p,ms,message){let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(t));}
// export async function syncPush(interactive=false,repair=false){
//  if(!window.isSecureContext)throw Error('Las notificaciones requieren HTTPS o localhost.');
//  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))throw Error('Abre GISConnect desde el ícono instalado en un dispositivo compatible. En iPhone requiere iOS 16.4 o superior.');
//  if(pending){if(!repair)return pending;try{await pending;}catch{}return syncPush(interactive,true);}
//  pending=(async()=>{
//  if(interactive&&Notification.permission==='default')await Notification.requestPermission();
//  if(Notification.permission==='denied')throw Error('Permiso bloqueado. Habilita las notificaciones de GISConnect en los ajustes del navegador o del dispositivo y vuelve a verificar.');
//  if(Notification.permission!=='granted')throw Error('Pulsa Activar / verificar y acepta el permiso de notificaciones.');
//  const {publicKey}=await request('/key');if(!publicKey)throw Error('VAPID no configurado en el servidor.');
//  const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(publicKey.length/4)*4,'=')),c=>c.charCodeAt(0));
//  const reg=await bounded(navigator.serviceWorker.ready,15000,'Service worker no activo. Recarga la aplicación.');
//  let sub=await reg.pushManager.getSubscription();const oldKey=sub?.options?.applicationServerKey;
//  if(sub&&(repair||!oldKey||String(new Uint8Array(oldKey))!==String(key))){await sub.unsubscribe();sub=null;}
//  if(!sub)sub=await bounded(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}),20000,'El servicio push no respondió. Revisa la conexión e intenta nuevamente.');
//  let installationId=localStorage.getItem('gis-push-installation');if(!installationId){installationId=crypto.randomUUID();localStorage.setItem('gis-push-installation',installationId);}
//  const result=await request('/register',{subscription:sub.toJSON(),installationId});localStorage.setItem('gis-push-device',result.id);return result;
//  })();try{return await pending;}finally{pending=null;}
// }

// export async function disconnectPush(){
//  const id=localStorage.getItem('gis-push-device');
//  if(id)try{await request('/disconnect',{id});}catch{}
//  const reg=await navigator.serviceWorker?.getRegistration('/');
//  const sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();
//  localStorage.removeItem('gis-push-device');
// }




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

