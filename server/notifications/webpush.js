
const webpush=require('web-push');
async function sendWebPush(subscription,payload,options={}) {
 return webpush.sendNotification(subscription,JSON.stringify(payload),{
  vapidDetails:{subject:process.env.VAPID_SUBJECT || 'mailto:notifications@gisconnect.com',publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY},
  TTL:options.TTL ?? 3600, urgency:'high', topic:options.topic, timeout:10000
 });
}
module.exports={sendWebPush};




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
