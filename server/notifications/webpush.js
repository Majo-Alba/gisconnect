
// server/notifications/webpush.js
// Thin wrapper around `web-push` (VAPID). Every platform we support uses this path:
//   - Android / desktop Chrome & Edge  -> fcm.googleapis.com
//   - iOS / iPadOS 16.4+ installed PWA  -> web.push.apple.com
//   - Firefox                           -> push.services.mozilla.com
const webpush = require("web-push");

const PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || "").trim();
const PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || "").trim();
// Apple rejects pushes (403 BadJwtToken) when the VAPID "sub" claim is not a valid
// mailto: or https: URL. Use an address the company actually owns.
const SUBJECT = (process.env.VAPID_SUBJECT || "mailto:ventas@greenimportsol.com").trim();

let configured = false;
try {
  if (!PUBLIC_KEY || !PRIVATE_KEY) throw new Error("VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are missing");
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
  configured = true;
  console.log("[webpush] VAPID configured. Public key prefix:", PUBLIC_KEY.slice(0, 12));
} catch (e) {
  console.error("[webpush] ❌ NOT CONFIGURED — push notifications will not be sent:", e.message);
}

/**
 * Send one encrypted Web Push message.
 * Resolves with the push service response; rejects with a WebPushError that has
 * `statusCode`, `body` and `headers` when the push service refuses it.
 */
async function sendWebPush(subscription, payload, options = {}) {
  if (!configured) {
    const err = new Error("VAPID not configured on server");
    err.statusCode = 0;
    throw err;
  }
  return webpush.sendNotification(subscription, JSON.stringify(payload), {
    TTL: options.TTL ?? 24 * 60 * 60,
    // "high" asks FCM/APNs to wake the device immediately instead of waiting for the
    // next Doze/low-power maintenance window (the cause of "nothing, then all at once").
    urgency: options.urgency || "high",
    // Topic = collapse key: if the phone is offline, the push service keeps only the
    // newest message for the same topic instead of dumping a backlog when it reconnects.
    topic: options.topic,
    timeout: options.timeout ?? 10000,
  });
}

module.exports = { sendWebPush, isConfigured: () => configured, VAPID_PUBLIC_KEY: PUBLIC_KEY };




// ---> LAST FUNCTIONAL DEC03/26 @ 18:23 <----





// const webpush=require('web-push');
// async function sendWebPush(subscription,payload,options={}) {
//  return webpush.sendNotification(subscription,JSON.stringify(payload),{
//   vapidDetails:{subject:process.env.VAPID_SUBJECT || 'mailto:notifications@gisconnect.com',publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY},
//   TTL:options.TTL ?? 3600, urgency:'high', topic:options.topic, timeout:10000
//  });
// }
// module.exports={sendWebPush};




// ---> LAST FUNCTIONAL NOV28/26 @ 07:27 <----




// const webpush = require("web-push");

// webpush.setVapidDetails(
//   "mailto:notifications@gisconnect.com",
//   process.env.VAPID_PUBLIC_KEY,
//   process.env.VAPID_PRIVATE_KEY
// );

// async function sendWebPush(subscription, payloadObj, options = {}) {
//   if (!subscription?.endpoint) {
//     throw new Error("Web Push subscription has no endpoint");
//   }

//   const payload = JSON.stringify(payloadObj);

//   const pushOptions = {
//     // Keep the notification available if the phone temporarily loses signal.
//     TTL: options.TTL ?? 60 * 60 * 24,

//     // Important for notifications that must wake sleeping mobile devices.
//     urgency: options.urgency || "high",

//     // Prevent an old notification from replacing a different order event.
//     topic: options.topic || undefined,
//   };

//   return webpush.sendNotification(
//     subscription,
//     payload,
//     pushOptions
//   );
// }

// module.exports = { sendWebPush };
