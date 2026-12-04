


const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
require("dotenv/config");


const router = require("./routes/router"); // main routes
let evidenceRouter; try { evidenceRouter = require("./routes/evidence"); } catch {}

const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");

const app = express();

// Trust Render proxy (for correct IPs)
app.set("trust proxy", 1);

/* ----------------------------- CORS (FIRST) ----------------------------- */
const defaultAllowed = [
  "https://gisconnect-web.onrender.com",
  "http://localhost:5173",
  "http://localhost:5174",
];

const corsOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

const allowedOrigins = corsOrigins.length ? corsOrigins : defaultAllowed;

function isAllowedOrigin(origin) {
  if (!origin || origin === "null") return true;         // allow no-origin
  return allowedOrigins.includes(origin);
}

const corsOptions = {
  origin: (origin, cb) => {
    if (isAllowedOrigin(origin)) return cb(null, origin || true); // reflect origin or allow all when none
    return cb(new Error(`CORS not allowed for origin: ${origin}`), false);
  },
  methods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
  allowedHeaders: ["Content-Type","Accept","Authorization","X-Requested-With","Content-Length"],
  credentials: true,              // ok because we never send "*" as ACAO
  maxAge: 86400,
  optionsSuccessStatus: 204,

};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
/* ----------------------------------------------------------------------- */

/* ----------------------- Security, gzip, rate limit --------------------- */
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));
app.use(compression());
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  // Push routes have their own limiters. Without this, an office where several admins
  // share one public IP could exhaust the global limit and silently block device
  // registration / delivery receipts (429).
  skip: (req) => req.path.startsWith("/admin/notifications"),
}));
/* ----------------------------------------------------------------------- */

/* --------------------------- Parsers & cookies -------------------------- */
// NOTE: multer handles multipart/form-data on specific routes;
// these body parsers won’t interfere with it.
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));
app.use(cookieParser());
/* ----------------------------------------------------------------------- */

/* ------------------------------ Healthcheck ----------------------------- */
app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

app.get("/", (_req, res) => {
  res.type("text/plain").send("GISConnect API is running ✅  See /healthz");
});
/* ----------------------------------------------------------------------- */

/* ------------------------------ Diagnostics ---------------------------- */
setTimeout(() => {
  const flatten = (s) =>
    s.filter(l => l.route || l.name === "router").flatMap(l =>
      l.route
        ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
        : (l.handle.stack || [])
            .filter(x => x.route)
            .map(x => ({
              method: Object.keys(x.route.methods)[0].toUpperCase(),
              path: x.route.path,
            }))
    );
  const stack = app._router?.stack ? flatten(app._router.stack) : [];
  console.log("Registered routes:", stack);
}, 500);

app.get("/__routes", (_req, res) => {
  const flatten = (s) =>
    s.filter(l => l.route || l.name === "router").flatMap(l =>
      l.route
        ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
        : (l.handle.stack || []).filter(x => x.route).map(x => ({
            method: Object.keys(x.route.methods)[0].toUpperCase(), path: x.route.path
          }))
    );
  res.json(app._router?.stack ? flatten(app._router.stack) : []);
});
/* ----------------------------------------------------------------------- */

/* ------------------------------ Static files --------------------------- */
app.use("/files", express.static("files"));
/* ----------------------------------------------------------------------- */

app.use((req, res, next) => {
  if (req.method === "GET" && (req.path.startsWith("/userOrders") || req.path.startsWith("/orders/user"))) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");
  }
  next();
});

/* -------------------------------- Routers ------------------------------ */
if (evidenceRouter) app.use("/orders", evidenceRouter);

app.use("/", router);


/* ------------------------------- MongoDB ------------------------------- */
const mongoUri = process.env.DB_URI || process.env.MONGO_URI;
mongoose.connect(mongoUri)
  .then(async () => { console.log("MongoDB connected"); await require("./models/NotificationEvent").init(); require("./routes/notify").startWorker(); })
  .catch(err => { console.error("Mongo error:", err); process.exit(1); });
/* ----------------------------------------------------------------------- */

/* --------------------------------- Listen ------------------------------ */
const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
  console.log("Allowed CORS origins:", allowedOrigins);
});

//  ------- 

app.use((err, req, res, next) => {
  if (err && err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "Archivo demasiado grande. Máximo 25MB por imagen.", code: err.code });
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ error: "Demasiados archivos. Máximo 3 imágenes.", code: err.code });
    }
    if (err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({
        error: `Campo de archivo inesperado: "${err.field}". Esperado: deliveryImages.`,
        code: err.code,
        field: err.field,
      });
    }
    return res.status(400).json({ error: err.message, code: err.code });
  }
  next(err);
});









// ----> LAST FUNCTIONAL DEC03/26 @ 18:22 <----




// const express = require("express");
// const cors = require("cors");
// const cookieParser = require("cookie-parser");
// const mongoose = require("mongoose");
// require("dotenv/config");


// const router = require("./routes/router"); // main routes
// let evidenceRouter; try { evidenceRouter = require("./routes/evidence"); } catch {}

// const helmet = require("helmet");
// const compression = require("compression");
// const rateLimit = require("express-rate-limit");

// const app = express();

// // Trust Render proxy (for correct IPs)
// app.set("trust proxy", 1);

// /* ----------------------------- CORS (FIRST) ----------------------------- */
// const defaultAllowed = [
//   "https://gisconnect-web.onrender.com",
//   "http://localhost:5173",
//   "http://localhost:5174",
// ];

// const corsOrigins = (process.env.CORS_ORIGINS || "")
//   .split(",")
//   .map(s => s.trim())
//   .filter(Boolean);

// const allowedOrigins = corsOrigins.length ? corsOrigins : defaultAllowed;

// function isAllowedOrigin(origin) {
//   if (!origin || origin === "null") return true;         // allow no-origin
//   return allowedOrigins.includes(origin);
// }

// const corsOptions = {
//   origin: (origin, cb) => {
//     if (isAllowedOrigin(origin)) return cb(null, origin || true); // reflect origin or allow all when none
//     return cb(new Error(`CORS not allowed for origin: ${origin}`), false);
//   },
//   methods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
//   allowedHeaders: ["Content-Type","Accept","Authorization","X-Requested-With","Content-Length"],
//   credentials: true,              // ok because we never send "*" as ACAO
//   maxAge: 86400,
//   optionsSuccessStatus: 204,

// };

// app.use(cors(corsOptions));
// app.options("*", cors(corsOptions));
// /* ----------------------------------------------------------------------- */

// /* ----------------------- Security, gzip, rate limit --------------------- */
// app.use(helmet({
//   crossOriginResourcePolicy: { policy: "cross-origin" },
// }));
// app.use(compression());
// app.use(rateLimit({
//   windowMs: 15 * 60 * 1000,
//   max: 1000,
// }));
// /* ----------------------------------------------------------------------- */

// /* --------------------------- Parsers & cookies -------------------------- */
// // NOTE: multer handles multipart/form-data on specific routes;
// // these body parsers won’t interfere with it.
// app.use(express.json({ limit: "5mb" }));
// app.use(express.urlencoded({ extended: true, limit: "5mb" }));
// app.use(cookieParser());
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Healthcheck ----------------------------- */
// app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

// app.get("/", (_req, res) => {
//   res.type("text/plain").send("GISConnect API is running ✅  See /healthz");
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Diagnostics ---------------------------- */
// setTimeout(() => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || [])
//             .filter(x => x.route)
//             .map(x => ({
//               method: Object.keys(x.route.methods)[0].toUpperCase(),
//               path: x.route.path,
//             }))
//     );
//   const stack = app._router?.stack ? flatten(app._router.stack) : [];
//   console.log("Registered routes:", stack);
// }, 500);

// app.get("/__routes", (_req, res) => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || []).filter(x => x.route).map(x => ({
//             method: Object.keys(x.route.methods)[0].toUpperCase(), path: x.route.path
//           }))
//     );
//   res.json(app._router?.stack ? flatten(app._router.stack) : []);
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Static files --------------------------- */
// app.use("/files", express.static("files"));
// /* ----------------------------------------------------------------------- */

// app.use((req, res, next) => {
//   if (req.method === "GET" && (req.path.startsWith("/userOrders") || req.path.startsWith("/orders/user"))) {
//     res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
//     res.setHeader("Pragma", "no-cache");
//     res.setHeader("Expires", "0");
//     res.setHeader("Surrogate-Control", "no-store");
//   }
//   next();
// });

// /* -------------------------------- Routers ------------------------------ */
// if (evidenceRouter) app.use("/orders", evidenceRouter);

// app.use("/", router);


// /* ------------------------------- MongoDB ------------------------------- */
// const mongoUri = process.env.DB_URI || process.env.MONGO_URI;
// mongoose.connect(mongoUri)
//   .then(async () => { console.log("MongoDB connected"); await require("./models/NotificationEvent").init(); require("./routes/notify").startWorker(); })
//   .catch(err => { console.error("Mongo error:", err); process.exit(1); });
// /* ----------------------------------------------------------------------- */

// /* --------------------------------- Listen ------------------------------ */
// const port = process.env.PORT || 4000;
// app.listen(port, () => {
//   console.log(`Server running on port ${port}`);
//   console.log("Allowed CORS origins:", allowedOrigins);
// });

// //  ------- 

// app.use((err, req, res, next) => {
//   if (err && err.name === "MulterError") {
//     if (err.code === "LIMIT_FILE_SIZE") {
//       return res.status(413).json({ error: "Archivo demasiado grande. Máximo 25MB por imagen.", code: err.code });
//     }
//     if (err.code === "LIMIT_FILE_COUNT") {
//       return res.status(400).json({ error: "Demasiados archivos. Máximo 3 imágenes.", code: err.code });
//     }
//     if (err.code === "LIMIT_UNEXPECTED_FILE") {
//       return res.status(400).json({
//         error: `Campo de archivo inesperado: "${err.field}". Esperado: deliveryImages.`,
//         code: err.code,
//         field: err.field,
//       });
//     }
//     return res.status(400).json({ error: err.message, code: err.code });
//   }
//   next(err);
// });









// ----> LAST FUNCTIONAL DEC03/26 @ 17:55 <----




// const express = require("express");
// const cors = require("cors");
// const cookieParser = require("cookie-parser");
// const mongoose = require("mongoose");
// require("dotenv/config");


// const router = require("./routes/router_NOV29"); // main routes
// let evidenceRouter; try { evidenceRouter = require("./routes/evidence"); } catch {}

// const helmet = require("helmet");
// const compression = require("compression");
// const rateLimit = require("express-rate-limit");

// const app = express();

// // Trust Render proxy (for correct IPs)
// app.set("trust proxy", 1);

// /* ----------------------------- CORS (FIRST) ----------------------------- */
// const defaultAllowed = [
//   "https://gisconnect-web.onrender.com",
//   "http://localhost:5173",
//   "http://localhost:5174",
// ];

// const corsOrigins = (process.env.CORS_ORIGINS || "")
//   .split(",")
//   .map(s => s.trim())
//   .filter(Boolean);

// const allowedOrigins = corsOrigins.length ? corsOrigins : defaultAllowed;

// function isAllowedOrigin(origin) {
//   if (!origin || origin === "null") return true;         // allow no-origin
//   return allowedOrigins.includes(origin);
// }

// const corsOptions = {
//   origin: (origin, cb) => {
//     if (isAllowedOrigin(origin)) return cb(null, origin || true); // reflect origin or allow all when none
//     return cb(new Error(`CORS not allowed for origin: ${origin}`), false);
//   },
//   methods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
//   allowedHeaders: ["Content-Type","Accept","Authorization","X-Requested-With","Content-Length"],
//   credentials: true,              // ok because we never send "*" as ACAO
//   maxAge: 86400,
//   optionsSuccessStatus: 204,

// };

// app.use(cors(corsOptions));
// app.options("*", cors(corsOptions));
// /* ----------------------------------------------------------------------- */

// /* ----------------------- Security, gzip, rate limit --------------------- */
// app.use(helmet({
//   crossOriginResourcePolicy: { policy: "cross-origin" },
// }));
// app.use(compression());
// app.use(rateLimit({
//   windowMs: 15 * 60 * 1000,
//   max: 1000,
// }));
// /* ----------------------------------------------------------------------- */

// /* --------------------------- Parsers & cookies -------------------------- */
// // NOTE: multer handles multipart/form-data on specific routes;
// // these body parsers won’t interfere with it.
// app.use(express.json({ limit: "5mb" }));
// app.use(express.urlencoded({ extended: true, limit: "5mb" }));
// app.use(cookieParser());
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Healthcheck ----------------------------- */
// app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

// app.get("/", (_req, res) => {
//   res.type("text/plain").send("GISConnect API is running ✅  See /healthz");
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Diagnostics ---------------------------- */
// setTimeout(() => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || [])
//             .filter(x => x.route)
//             .map(x => ({
//               method: Object.keys(x.route.methods)[0].toUpperCase(),
//               path: x.route.path,
//             }))
//     );
//   const stack = app._router?.stack ? flatten(app._router.stack) : [];
//   console.log("Registered routes:", stack);
// }, 500);

// app.get("/__routes", (_req, res) => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || []).filter(x => x.route).map(x => ({
//             method: Object.keys(x.route.methods)[0].toUpperCase(), path: x.route.path
//           }))
//     );
//   res.json(app._router?.stack ? flatten(app._router.stack) : []);
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Static files --------------------------- */
// app.use("/files", express.static("files"));
// /* ----------------------------------------------------------------------- */

// app.use((req, res, next) => {
//   if (req.method === "GET" && (req.path.startsWith("/userOrders") || req.path.startsWith("/orders/user"))) {
//     res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
//     res.setHeader("Pragma", "no-cache");
//     res.setHeader("Expires", "0");
//     res.setHeader("Surrogate-Control", "no-store");
//   }
//   next();
// });

// /* -------------------------------- Routers ------------------------------ */
// if (evidenceRouter) app.use("/orders", evidenceRouter);

// app.use("/", router);


// /* ------------------------------- MongoDB ------------------------------- */
// const mongoUri = process.env.DB_URI || process.env.MONGO_URI;
// mongoose.connect(mongoUri)
//   .then(async () => { console.log("MongoDB connected"); await require("./models/NotificationEvent").init(); require("./routes/notify").startWorker(); })
//   .catch(err => { console.error("Mongo error:", err); process.exit(1); });
// /* ----------------------------------------------------------------------- */

// /* --------------------------------- Listen ------------------------------ */
// const port = process.env.PORT || 4000;
// app.listen(port, () => {
//   console.log(`Server running on port ${port}`);
//   console.log("Allowed CORS origins:", allowedOrigins);
// });

// //  ------- 

// app.use((err, req, res, next) => {
//   if (err && err.name === "MulterError") {
//     if (err.code === "LIMIT_FILE_SIZE") {
//       return res.status(413).json({ error: "Archivo demasiado grande. Máximo 25MB por imagen.", code: err.code });
//     }
//     if (err.code === "LIMIT_FILE_COUNT") {
//       return res.status(400).json({ error: "Demasiados archivos. Máximo 3 imágenes.", code: err.code });
//     }
//     if (err.code === "LIMIT_UNEXPECTED_FILE") {
//       return res.status(400).json({
//         error: `Campo de archivo inesperado: "${err.field}". Esperado: deliveryImages.`,
//         code: err.code,
//         field: err.field,
//       });
//     }
//     return res.status(400).json({ error: err.message, code: err.code });
//   }
//   next(err);
// });







// ----> LAST FUNCTIONAL NOV28/26 @ 07:37 <----



// const express = require("express");
// const cors = require("cors");
// const cookieParser = require("cookie-parser");
// const mongoose = require("mongoose");
// require("dotenv/config");


// const router = require("./routes/router"); // main routes
// let evidenceRouter; try { evidenceRouter = require("./routes/evidence"); } catch {}

// const helmet = require("helmet");
// const compression = require("compression");
// const rateLimit = require("express-rate-limit");

// const app = express();

// // Trust Render proxy (for correct IPs)
// app.set("trust proxy", 1);

// /* ----------------------------- CORS (FIRST) ----------------------------- */
// // Default allowlist (used if CORS_ORIGINS is not provided)
// const defaultAllowed = [
//   "https://gisconnect-web.onrender.com",
//   "http://localhost:5173",
//   "http://localhost:5174",
// ];

// const corsOrigins = (process.env.CORS_ORIGINS || "")
//   .split(",")
//   .map(s => s.trim())
//   .filter(Boolean);

// const allowedOrigins = corsOrigins.length ? corsOrigins : defaultAllowed;

// function isAllowedOrigin(origin) {
//   // Standalone PWAs / some Android WebViews send no Origin (or "null")
//   if (!origin || origin === "null") return true;         // allow no-origin
//   return allowedOrigins.includes(origin);
// }

// // Use ONLY the cors() middleware to set headers (avoid double-setting)
// const corsOptions = {
//   origin: (origin, cb) => {
//     if (isAllowedOrigin(origin)) return cb(null, origin || true); // reflect origin or allow all when none
//     return cb(new Error(`CORS not allowed for origin: ${origin}`), false);
//   },
//   methods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
//   allowedHeaders: ["Content-Type","Accept","Authorization","X-Requested-With","Content-Length"],
//   credentials: true,              // ok because we never send "*" as ACAO
//   maxAge: 86400,
//   optionsSuccessStatus: 204,

// };

// app.use(cors(corsOptions));
// app.options("*", cors(corsOptions));
// /* ----------------------------------------------------------------------- */

// /* ----------------------- Security, gzip, rate limit --------------------- */
// app.use(helmet({
//   // We load images/files from S3 or other origins – let them be cross-origin embeddable
//   crossOriginResourcePolicy: { policy: "cross-origin" },
// }));
// app.use(compression());
// app.use(rateLimit({
//   windowMs: 15 * 60 * 1000,
//   max: 1000,
// }));
// /* ----------------------------------------------------------------------- */

// /* --------------------------- Parsers & cookies -------------------------- */
// // NOTE: multer handles multipart/form-data on specific routes;
// // these body parsers won’t interfere with it.
// app.use(express.json({ limit: "5mb" }));
// app.use(express.urlencoded({ extended: true, limit: "5mb" }));
// app.use(cookieParser());
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Healthcheck ----------------------------- */
// app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

// app.get("/", (_req, res) => {
//   res.type("text/plain").send("GISConnect API is running ✅  See /healthz");
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Diagnostics ---------------------------- */
// setTimeout(() => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || [])
//             .filter(x => x.route)
//             .map(x => ({
//               method: Object.keys(x.route.methods)[0].toUpperCase(),
//               path: x.route.path,
//             }))
//     );
//   const stack = app._router?.stack ? flatten(app._router.stack) : [];
//   console.log("Registered routes:", stack);
// }, 500);

// app.get("/__routes", (_req, res) => {
//   const flatten = (s) =>
//     s.filter(l => l.route || l.name === "router").flatMap(l =>
//       l.route
//         ? [{ method: Object.keys(l.route.methods)[0].toUpperCase(), path: l.route.path }]
//         : (l.handle.stack || []).filter(x => x.route).map(x => ({
//             method: Object.keys(x.route.methods)[0].toUpperCase(), path: x.route.path
//           }))
//     );
//   res.json(app._router?.stack ? flatten(app._router.stack) : []);
// });
// /* ----------------------------------------------------------------------- */

// /* ------------------------------ Static files --------------------------- */
// app.use("/files", express.static("files"));
// /* ----------------------------------------------------------------------- */

// /* --------- No-cache for API reads that the PWA tends to stale-cache ----- */
// // Don’t target "/myOrders" (that’s a client route). Target the API path.
// // OFF SEP02 - 1:19
// // app.use((req, res, next) => {
// //   if (req.method === "GET" && (req.path.startsWith("/userOrders") || req.path.startsWith("/orders/user"))) {
// //     res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
// //     res.setHeader("Pragma", "no-cache");
// //     res.setHeader("Expires", "0");
// //     res.setHeader("Surrogate-Control", "no-store");
// //   }
// //   next();
// // });
// // OFF SEP02 - 1:19
// /* ----------------------------------------------------------------------- */
// // SEP02 - 1:19
// app.use((req, res, next) => {
//   if (req.method === "GET" && (req.path.startsWith("/userOrders") || req.path.startsWith("/orders/user"))) {
//     res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
//     res.setHeader("Pragma", "no-cache");
//     res.setHeader("Expires", "0");
//     res.setHeader("Surrogate-Control", "no-store");
//   }
//   next();
// });
// // SEP02 - 1:19

// /* -------------------------------- Routers ------------------------------ */
// // Evidence routes live under /orders  (PUT/POST for evidence, GETs, etc.)
// if (evidenceRouter) app.use("/orders", evidenceRouter);

// // Main app router last (contains /orderDets, /userOrders, etc.)
// app.use("/", router);

// // // oct25
// // app.use(require("./routes/webpush")); // <-- add this line
// // app.use(require("./routes/debug"));

// // // oct25
// /* ----------------------------------------------------------------------- */

// // SEP08
// // const { router: notifyRouter } = require("./routes/notify");
// // app.use("/", notifyRouter);
// // SEP08

// /* ------------------------------- MongoDB ------------------------------- */
// const mongoUri = process.env.DB_URI || process.env.MONGO_URI;
// mongoose.connect(mongoUri)
//   .then(() => console.log("MongoDB connected"))
//   .catch(err => { console.error("Mongo error:", err); process.exit(1); });
// /* ----------------------------------------------------------------------- */

// /* --------------------------------- Listen ------------------------------ */
// const port = process.env.PORT || 4000;
// app.listen(port, () => {
//   console.log(`Server running on port ${port}`);
//   console.log("Allowed CORS origins:", allowedOrigins);
// });

// //  ------- 

// app.use((err, req, res, next) => {
//   if (err && err.name === "MulterError") {
//     if (err.code === "LIMIT_FILE_SIZE") {
//       return res.status(413).json({ error: "Archivo demasiado grande. Máximo 25MB por imagen.", code: err.code });
//     }
//     if (err.code === "LIMIT_FILE_COUNT") {
//       return res.status(400).json({ error: "Demasiados archivos. Máximo 3 imágenes.", code: err.code });
//     }
//     if (err.code === "LIMIT_UNEXPECTED_FILE") {
//       return res.status(400).json({
//         error: `Campo de archivo inesperado: "${err.field}". Esperado: deliveryImages.`,
//         code: err.code,
//         field: err.field,
//       });
//     }
//     return res.status(400).json({ error: err.message, code: err.code });
//   }
//   next(err);
// });





