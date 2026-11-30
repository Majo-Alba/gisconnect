
const mongoose = require("mongoose");

const WebPushSubscriptionSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },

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
    installationId: String,

    lastSeenAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true, 
    minimize: false,
    versionKey: false,
  }
);

WebPushSubscriptionSchema.index(
  { email: 1, "subscription.endpoint": 1 },
  { unique: true }
);
WebPushSubscriptionSchema.index(
  { "subscription.endpoint": 1 },
  { unique: true }
);

WebPushSubscriptionSchema.pre("save", function (next) {
  this.lastSeenAt = new Date();
  next();
});

WebPushSubscriptionSchema.statics.upsertForEmail = async function ({
  email,
  subscription,
  userAgent, installationId,
}) {
  if (!email || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error("Invalid subscription payload");
  }

  const cleanEmail = String(email).toLowerCase().trim();
  const endpoint = subscription.endpoint;

  await this.deleteMany({
    "subscription.endpoint": endpoint,
    email: { $ne: cleanEmail },
  });

  const filter = { "subscription.endpoint": endpoint };

  const update = {
    $set: {
      email: cleanEmail,
      subscription: {
        endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
      },
      userAgent: userAgent || "",
      unified: true, installationId,
      lastSeenAt: new Date(),
    },
    $setOnInsert: {
      createdAt: new Date(),
    },
  };

  const opts = { upsert: true, new: true, setDefaultsOnInsert: true };
  return this.findOneAndUpdate(filter, update, opts).lean();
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
