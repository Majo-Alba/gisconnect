

import {precacheAndRoute,cleanupOutdatedCaches} from 'workbox-precaching';
precacheAndRoute(self.__WB_MANIFEST);cleanupOutdatedCaches();
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const api=import.meta.env.VITE_API_BASE||'http://localhost:4000';
async function receipt(p,phase){if(!p.id||!p.receipt)return;try{await fetch(`${api}/admin/notifications/receipt`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:p.id,receipt:p.receipt,phase}),signal:AbortSignal.timeout(5000)});}catch{}}
self.addEventListener('push',e=>e.waitUntil((async()=>{
 let p={};try{p=e.data.json();}catch{}
 const tag=p.id||'gis-legacy';
 const received=receipt(p,'received');
 await self.registration.showNotification(p.title||p.notification?.title||'GISConnect',{body:p.body||p.notification?.body||'Nueva actualización',icon:'/icons/icon-192.png',tag,renotify:false,data:{id:p.id,receipt:p.receipt}});
 await Promise.all([received,receipt(p,'displayed')]);
 const clients=await self.clients.matchAll({type:'window'});clients.forEach(c=>c.postMessage({kind:'GIS_NOTIFICATION'}));
})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{
 const report=receipt(e.notification.data||{},'opened');const url=new URL('/adminNotifications',self.location.origin).href;
 const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=clients.find(c=>new URL(c.url).origin===self.location.origin);
 if(c){await c.focus();await c.navigate(url);}else await self.clients.openWindow(url);await report;
})());});





// ---> LAST FUNCTIONAL NOV28/26 @ 07:19 <----



// import { precacheAndRoute } from 'workbox-precaching';
// precacheAndRoute(self.__WB_MANIFEST || []);

// // Increment this to force update on devices
// const SW_VERSION = "v2025-10-26-01";

// // ---- Try Firebase (Android/desktop). iOS Safari will skip on error. ----
// let hasFirebase = false;
// try {
//   importScripts("https://www.gstatic.com/firebasejs/9.22.2/firebase-app-compat.js");
//   importScripts("https://www.gstatic.com/firebasejs/9.22.2/firebase-messaging-compat.js");
//   // Your config (OK for non-iOS browsers)
//   const FB_CFG = {
//     apiKey: "AIzaSyByLKSrWPn1_yCLxcPSfzSDnvufcCO7fqs",
//     authDomain: "gisconnect-3e1d3.firebaseapp.com",
//     projectId: "gisconnect-3e1d3",
//     messagingSenderId: "268598065990",
//     appId: "1:268598065990:web:f1aec8a1f47b6cdda74347",
//   };
//   // Some engines throw if messaging isn’t supported; guard carefully:
//   try {
//     // Avoid crashing on iOS: only initialize if global firebase exists
//     if (typeof firebase !== "undefined" && firebase?.initializeApp) {
//       firebase.initializeApp(FB_CFG);
//       if (firebase?.messaging) {
//         const messaging = firebase.messaging();

//         // FCM background messages (Android/desktop web that support it)
//         messaging.onBackgroundMessage((payload) => {
//           const title = payload?.notification?.title || payload?.data?.title || "GISConnect";
//           const body  = payload?.notification?.body  || payload?.data?.body  || "Tienes una notificación.";
//           const icon  = "/icons/icon-192.png";
//           const url   = payload?.data?.click_action || "https://gisconnect-web.onrender.com/adminHome";
//           self.registration.showNotification(title, { body, icon, data: { url } });
//         });

//         hasFirebase = true;
//       }
//     }
//   } catch (e) {
//     // If any Firebase path fails, continue with generic push
//     // (we purposely do not rethrow)
//     console.log("[SW] Firebase init failed, continuing with generic push:", e && e.message);
//   }
// } catch (e) {
//   // importScripts may fail on iOS Safari; that’s fine—we still handle generic push
//   console.log("[SW] Firebase scripts unavailable (expected on iOS). Using generic push only.");
// }

// // ---- Standard SW lifecycle ----
// self.addEventListener("install", (evt) => {
//   console.log("[SW] install", SW_VERSION);
//   self.skipWaiting();
// });

// self.addEventListener("activate", (evt) => {
//   console.log("[SW] activate", SW_VERSION, "scope:", self.registration.scope, "hasFirebase:", hasFirebase);
//   evt.waitUntil(self.clients.claim());
//   // tell open pages we activated
//   evt.waitUntil((async () => {
//     const clis = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
//     for (const c of clis) {
//       try { c.postMessage({ kind: "SW_ACTIVATED", version: SW_VERSION }); } catch {}
//     }
//   })());
// });

// // ---- DEBUG ping from page ----
// self.addEventListener("message", async (event) => {
//   if (event.data === "SW_NOTIFY_TEST") {
//     await self.registration.showNotification("🔔 SW test", { body: `SW ${SW_VERSION} OK` });
//     const clis = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
//     for (const c of clis) {
//       try { c.postMessage({ kind: "SW_NOTIFY_TEST_REPLY", swVersion: SW_VERSION, scope: self.registration.scope }); } catch {}
//     }
//   }
// });

// // ---- Generic Web Push handler (works on iOS Safari PWAs) ----
// self.addEventListener("push", (event) => {
//   const ts = new Date().toISOString();
//   let raw = "", data = {};
//   try { raw = event.data ? event.data.text() : ""; } catch(_) {}
//   try { data = raw ? JSON.parse(raw) : {}; } catch(_) { data = {}; }

//   const title = data?.notification?.title || data?.title || `🔔 GISConnect`;
//   const body  = data?.notification?.body  || data?.body  || (raw || "Tienes una notificación.");
//   const icon  = "/icons/icon-192.png";
//   const url   = data?.data?.click_action || data?.click_action || "https://gisconnect-web.onrender.com/adminHome";

//   event.waitUntil((async () => {
//     // Always show a banner (unique tag avoids coalescing)
//     await self.registration.showNotification(title, {
//       body, icon, tag: `dbg-${SW_VERSION}-${ts}`, renotify: true,
//       data: { url, rawSnippet: raw.slice(0, 200) }
//     });

//     // Let any open tabs know we received a push
//     const clis = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
//     for (const c of clis) {
//       try { c.postMessage({ kind: "PUSH_DBG", ts, title, body, raw }); } catch {}
//     }
//   })());
// });

// // ---- Focus the app when the user taps the notification ----
// self.addEventListener("notificationclick", (event) => {
//   event.notification.close();
//   const target = event.notification?.data?.url || "https://gisconnect-web.onrender.com/adminHome";
//   event.waitUntil((async () => {
//     const all = await clients.matchAll({ type: "window", includeUncontrolled: true });
//     const match = all.find(c => c.url.includes("gisconnect-web.onrender.com"));
//     if (match) {
//       try { await match.focus(); } catch {}
//       try { await match.navigate(target); } catch {}
//     } else {
//       try { await clients.openWindow(target); } catch {}
//     }
//   })());
// });

// console.log("[SW] loaded", SW_VERSION, "hasFirebase:", hasFirebase);

