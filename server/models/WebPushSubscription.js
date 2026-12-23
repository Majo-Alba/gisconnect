

// server/models/WebPushSubscription.js
// One document = one installed app on one device (identified by installationId).
// The document is NEVER deleted when the push service reports the subscription as
// gone; it is marked inactive instead, so the device can heal itself later with its
// device secret (no login needed) — see routes/notificationCenter.js `/refresh`.
const mongoose = require("mongoose");

const WebPushSubscriptionSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, index: true },

    subscription: {
      endpoint: { type: String, required: true },
      expirationTime: { type: Number, required: false },
      keys: {
        p256dh: { type: String, required: true },
        auth: { type: String, required: true },
      },
    },

    userAgent: { type: String },
    unified: { type: Boolean, default: false },
    installationId: { type: String, index: true },

    // sha256 of the per-device secret the client keeps in IndexedDB.
    deviceSecretHash: { type: String },

    // Health
    active: { type: Boolean, default: true },
    lastError: { type: String, default: null }, // GONE | AUTH | ...
    lastErrorAt: { type: Date },
    lastSuccessAt: { type: Date },
    // Silent-death detection: iOS (and sometimes others) can kill a subscription while the
    // push service keeps answering 201/200. The service worker posts a receipt for every push
    // it really receives; many accepted pushes without receipts = dead subscription.
    lastReceivedAt: { type: Date },
    subscribedAt: { type: Date }, // when the current endpoint was registered
    failCount: { type: Number, default: 0 },

    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true, minimize: false, versionKey: false }
);

WebPushSubscriptionSchema.index({ email: 1, "subscription.endpoint": 1 }, { unique: true });
WebPushSubscriptionSchema.index({ "subscription.endpoint": 1 }, { unique: true });

WebPushSubscriptionSchema.pre("save", function (next) {
  this.lastSeenAt = new Date();
  next();
});

function cleanSubscription(subscription) {
  return {
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime ?? null,
    keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
  };
}

/**
 * Register (or re-register) the subscription of one device installation.
 * The device keeps the same _id across endpoint rotations, so deliveries that were
 * already queued for it keep working.
 */
WebPushSubscriptionSchema.statics.registerDevice = async function ({
  email,
  subscription,
  installationId,
  userAgent,
  deviceSecretHash,
}) {
  if (!email || !installationId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error("Invalid subscription payload");
  }
  const cleanEmail = String(email).toLowerCase().trim();
  const endpoint = subscription.endpoint;

  // An endpoint belongs to exactly one device/account. Remove stale copies (old
  // installations, legacy docs without installationId, or a previous user of the device).
  await this.deleteMany({
    "subscription.endpoint": endpoint,
    $or: [{ email: { $ne: cleanEmail } }, { installationId: { $ne: installationId } }],
  });

  const set = {
    email: cleanEmail,
    subscription: cleanSubscription(subscription),
    userAgent: userAgent || "",
    unified: true,
    installationId,
    active: true,
    lastError: null,
    failCount: 0,
    lastSeenAt: new Date(),
  };
  if (deviceSecretHash) set.deviceSecretHash = deviceSecretHash;
  const current = await this.findOne({ email: cleanEmail, installationId }).select("subscription.endpoint").lean();
  if (!current || current.subscription?.endpoint !== endpoint) set.subscribedAt = new Date();

  const run = () =>
    this.findOneAndUpdate(
      { email: cleanEmail, installationId },
      { $set: set, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

  let doc;
  try {
    doc = await run();
  } catch (e) {
    if (e.code !== 11000) throw e;
    doc = await run(); // concurrent register from two tabs: second attempt updates
  }
  // Only one document per installation.
  await this.deleteMany({ email: cleanEmail, installationId, _id: { $ne: doc._id } });
  return doc;
};

/** Mark a device unusable until it re-registers (only if the endpoint didn't change meanwhile). */
WebPushSubscriptionSchema.statics.markInactive = function (id, endpoint, reason) {
  return this.updateOne(
    { _id: id, "subscription.endpoint": endpoint },
    { $set: { active: false, lastError: reason, lastErrorAt: new Date() }, $inc: { failCount: 1 } }
  );
};

WebPushSubscriptionSchema.statics.findByEmails = async function (emails = []) {
  const list = (emails || []).map((e) => e.toLowerCase().trim()).filter(Boolean);
  if (!list.length) return [];
  return this.find({ email: { $in: list } }).lean();
};

WebPushSubscriptionSchema.statics.removeByEndpoint = async function (endpoint) {
  if (!endpoint) return { deletedCount: 0 };
  return this.deleteMany({ "subscription.endpoint": endpoint });
};

module.exports = mongoose.model("WebPushSubscription", WebPushSubscriptionSchema);





// ---> LAST FUNCTIONAL DEC23/26 @ 07:14 <----





// // server/models/WebPushSubscription.js
// // One document = one installed app on one device (identified by installationId).
// // The document is NEVER deleted when the push service reports the subscription as
// // gone; it is marked inactive instead, so the device can heal itself later with its
// // device secret (no login needed) — see routes/notificationCenter.js `/refresh`.
// const mongoose = require("mongoose");

// const WebPushSubscriptionSchema = new mongoose.Schema(
//   {
//     email: { type: String, required: true, trim: true, lowercase: true, index: true },

//     subscription: {
//       endpoint: { type: String, required: true },
//       expirationTime: { type: Number, required: false },
//       keys: {
//         p256dh: { type: String, required: true },
//         auth: { type: String, required: true },
//       },
//     },

//     userAgent: { type: String },
//     unified: { type: Boolean, default: false },
//     installationId: { type: String, index: true },

//     // sha256 of the per-device secret the client keeps in IndexedDB.
//     deviceSecretHash: { type: String },

//     // Health
//     active: { type: Boolean, default: true },
//     lastError: { type: String, default: null }, // GONE | AUTH | ...
//     lastErrorAt: { type: Date },
//     lastSuccessAt: { type: Date },
//     failCount: { type: Number, default: 0 },

//     lastSeenAt: { type: Date, default: Date.now },
//   },
//   { timestamps: true, minimize: false, versionKey: false }
// );

// WebPushSubscriptionSchema.index({ email: 1, "subscription.endpoint": 1 }, { unique: true });
// WebPushSubscriptionSchema.index({ "subscription.endpoint": 1 }, { unique: true });

// WebPushSubscriptionSchema.pre("save", function (next) {
//   this.lastSeenAt = new Date();
//   next();
// });

// function cleanSubscription(subscription) {
//   return {
//     endpoint: subscription.endpoint,
//     expirationTime: subscription.expirationTime ?? null,
//     keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
//   };
// }

// /**
//  * Register (or re-register) the subscription of one device installation.
//  * The device keeps the same _id across endpoint rotations, so deliveries that were
//  * already queued for it keep working.
//  */
// WebPushSubscriptionSchema.statics.registerDevice = async function ({
//   email,
//   subscription,
//   installationId,
//   userAgent,
//   deviceSecretHash,
// }) {
//   if (!email || !installationId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
//     throw new Error("Invalid subscription payload");
//   }
//   const cleanEmail = String(email).toLowerCase().trim();
//   const endpoint = subscription.endpoint;

//   // An endpoint belongs to exactly one device/account. Remove stale copies (old
//   // installations, legacy docs without installationId, or a previous user of the device).
//   await this.deleteMany({
//     "subscription.endpoint": endpoint,
//     $or: [{ email: { $ne: cleanEmail } }, { installationId: { $ne: installationId } }],
//   });

//   const set = {
//     email: cleanEmail,
//     subscription: cleanSubscription(subscription),
//     userAgent: userAgent || "",
//     unified: true,
//     installationId,
//     active: true,
//     lastError: null,
//     failCount: 0,
//     lastSeenAt: new Date(),
//   };
//   if (deviceSecretHash) set.deviceSecretHash = deviceSecretHash;

//   const run = () =>
//     this.findOneAndUpdate(
//       { email: cleanEmail, installationId },
//       { $set: set, $setOnInsert: { createdAt: new Date() } },
//       { upsert: true, new: true, setDefaultsOnInsert: true }
//     ).lean();

//   let doc;
//   try {
//     doc = await run();
//   } catch (e) {
//     if (e.code !== 11000) throw e;
//     doc = await run(); // concurrent register from two tabs: second attempt updates
//   }
//   // Only one document per installation.
//   await this.deleteMany({ email: cleanEmail, installationId, _id: { $ne: doc._id } });
//   return doc;
// };

// /** Mark a device unusable until it re-registers (only if the endpoint didn't change meanwhile). */
// WebPushSubscriptionSchema.statics.markInactive = function (id, endpoint, reason) {
//   return this.updateOne(
//     { _id: id, "subscription.endpoint": endpoint },
//     { $set: { active: false, lastError: reason, lastErrorAt: new Date() }, $inc: { failCount: 1 } }
//   );
// };

// WebPushSubscriptionSchema.statics.findByEmails = async function (emails = []) {
//   const list = (emails || []).map((e) => e.toLowerCase().trim()).filter(Boolean);
//   if (!list.length) return [];
//   return this.find({ email: { $in: list } }).lean();
// };

// WebPushSubscriptionSchema.statics.removeByEndpoint = async function (endpoint) {
//   if (!endpoint) return { deletedCount: 0 };
//   return this.deleteMany({ "subscription.endpoint": endpoint });
// };

// module.exports = mongoose.model("WebPushSubscription", WebPushSubscriptionSchema);






// ---> LAST FUNCTIONAL DEC03/26 @ 18:25 <----





// const mongoose = require("mongoose");

// const WebPushSubscriptionSchema = new mongoose.Schema(
//   {
//     email: {
//       type: String,
//       required: true,
//       trim: true,
//       lowercase: true,
//       index: true,
//     },

//     subscription: {
//       endpoint: { type: String, required: true },
//       expirationTime: { type: Number, required: false }, 
//       keys: {
//         p256dh: { type: String, required: true },
//         auth: { type: String, required: true },
//       },
//     },

//     userAgent: { type: String },
//     unified: { type: Boolean, default: false },
//     installationId: String,

//     lastSeenAt: { type: Date, default: Date.now },
//   },
//   {
//     timestamps: true, 
//     minimize: false,
//     versionKey: false,
//   }
// );

// WebPushSubscriptionSchema.index(
//   { email: 1, "subscription.endpoint": 1 },
//   { unique: true }
// );
// WebPushSubscriptionSchema.index(
//   { "subscription.endpoint": 1 },
//   { unique: true }
// );

// WebPushSubscriptionSchema.pre("save", function (next) {
//   this.lastSeenAt = new Date();
//   next();
// });

// WebPushSubscriptionSchema.statics.upsertForEmail = async function ({
//   email,
//   subscription,
//   userAgent, installationId,
// }) {
//   if (!email || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
//     throw new Error("Invalid subscription payload");
//   }

//   const cleanEmail = String(email).toLowerCase().trim();
//   const endpoint = subscription.endpoint;

//   await this.deleteMany({
//     "subscription.endpoint": endpoint,
//     email: { $ne: cleanEmail },
//   });

//   const filter = { "subscription.endpoint": endpoint };

//   const update = {
//     $set: {
//       email: cleanEmail,
//       subscription: {
//         endpoint,
//         expirationTime: subscription.expirationTime ?? null,
//         keys: {
//           p256dh: subscription.keys.p256dh,
//           auth: subscription.keys.auth,
//         },
//       },
//       userAgent: userAgent || "",
//       unified: true, installationId,
//       lastSeenAt: new Date(),
//     },
//     $setOnInsert: {
//       createdAt: new Date(),
//     },
//   };

//   const opts = { upsert: true, new: true, setDefaultsOnInsert: true };
//   return this.findOneAndUpdate(filter, update, opts).lean();
// };

// WebPushSubscriptionSchema.statics.findByEmails = async function (emails = []) {
//   const list = (emails || []).map((e) => e.toLowerCase().trim()).filter(Boolean);
//   if (!list.length) return [];
//   return this.find({ email: { $in: list } }).lean();
// };

// WebPushSubscriptionSchema.statics.removeByEndpoint = async function (endpoint) {
//   if (!endpoint) return { deletedCount: 0 };
//   return this.deleteMany({ "subscription.endpoint": endpoint });
// };

// module.exports = mongoose.model("WebPushSubscription", WebPushSubscriptionSchema);






// ---> LAST FUNCTIONAL NOV28/26 @ 07:25 <----



// const mongoose = require("mongoose");

// const WebPushSubscriptionSchema = new mongoose.Schema(
//   {
//     email: {
//       type: String,
//       required: true,
//       trim: true,
//       lowercase: true,
//       index: true,
//     },

//     // The exact object returned by reg.pushManager.subscribe(...)
//     subscription: {
//       endpoint: { type: String, required: true },
//       expirationTime: { type: Number, required: false }, // may be null
//       keys: {
//         p256dh: { type: String, required: true },
//         auth: { type: String, required: true },
//       },
//     },

//     // Optional, handy for debugging/analytics
//     userAgent: { type: String },

//     // Bookkeeping
//     lastSeenAt: { type: Date, default: Date.now },
//   },
//   {
//     timestamps: true, // adds createdAt, updatedAt
//     minimize: false,
//     versionKey: false,
//   }
// );

// // Prevent duplicate rows for the same email+endpoint pair
// WebPushSubscriptionSchema.index(
//   { email: 1, "subscription.endpoint": 1 },
//   { unique: true }
// );
// // NEW JUL/09
// WebPushSubscriptionSchema.index(
//   { "subscription.endpoint": 1 },
//   { unique: true }
// );
// // END JUL/09

// // Keep lastSeenAt fresh
// WebPushSubscriptionSchema.pre("save", function (next) {
//   this.lastSeenAt = new Date();
//   next();
// });

// WebPushSubscriptionSchema.statics.upsertForEmail = async function ({
//   email,
//   subscription,
//   userAgent,
// }) {
//   if (!email || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
//     throw new Error("Invalid subscription payload");
//   }

//   const cleanEmail = String(email).toLowerCase().trim();
//   const endpoint = subscription.endpoint;

//   // ✅ CRITICAL: one device endpoint must belong to ONE email only
//   await this.deleteMany({
//     "subscription.endpoint": endpoint,
//     email: { $ne: cleanEmail },
//   });

//   const filter = {
//     email: cleanEmail,
//     "subscription.endpoint": endpoint,
//   };

//   const update = {
//     $set: {
//       email: cleanEmail,
//       subscription: {
//         endpoint,
//         expirationTime: subscription.expirationTime ?? null,
//         keys: {
//           p256dh: subscription.keys.p256dh,
//           auth: subscription.keys.auth,
//         },
//       },
//       userAgent: userAgent || "",
//       lastSeenAt: new Date(),
//     },
//     $setOnInsert: {
//       createdAt: new Date(),
//     },
//   };

//   const opts = { upsert: true, new: true, setDefaultsOnInsert: true };
//   return this.findOneAndUpdate(filter, update, opts).lean();
// };
// // END MODIF JUL/09

// /**
//  * Fetch all subscriptions for a list of emails.
//  */
// WebPushSubscriptionSchema.statics.findByEmails = async function (emails = []) {
//   const list = (emails || []).map((e) => e.toLowerCase().trim()).filter(Boolean);
//   if (!list.length) return [];
//   return this.find({ email: { $in: list } }).lean();
// };

// /**
//  * Remove a subscription by endpoint (e.g., on unsubscribe).
//  */
// WebPushSubscriptionSchema.statics.removeByEndpoint = async function (endpoint) {
//   if (!endpoint) return { deletedCount: 0 };
//   return this.deleteMany({ "subscription.endpoint": endpoint });
// };

// module.exports = mongoose.model("WebPushSubscription", WebPushSubscriptionSchema);
