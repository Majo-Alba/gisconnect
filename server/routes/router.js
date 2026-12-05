const express = require('express');
const cors = require('cors');

const router = express.Router();
function authorizedPayment(req){try {const email=String(jwt.verify((req.headers.authorization||'').split(' ')[1],process.env.JWT_SECRET||'kangarookey').correo).toLowerCase();return require('../notifications/roles').recipientsForStage('REWARD_REDEEMED').includes(email);}catch{return false;}}

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const verifyToken = require("../verifyToken");

const multer = require("multer");
const path = require('path');
const fs = require("fs");

const crypto = require("crypto");
const nodemailer = require("nodemailer");

const axios = require("axios");
const sharp = require("sharp");

// new apr06
const JSZip = require ("jszip");
// end apr06

const newUserModel = require("../models/newUserModel");
const newOrderModel = require("../models/orderModel");
const Order = require("../models/orderEvidenceModel"); // if used elsewhere
const ShippingAddress = require("../models/ShippingAddress");
const BillingAddress = require("../models/BillingAddress");
const PdfQuote = require("../models/pdfQuoteModel");
const { notifyStage } = require("./notify");
const { STAGES } = require("../notifications/roles"); 


// NEW AUG/03
function logMemory(label) {
  const memory = process.memoryUsage();

  const toMB = (bytes) =>
    Math.round((bytes / 1024 / 1024) * 10) / 10;

  console.log(`[MEMORY] ${label}`, {
    rssMB: toMB(memory.rss),
    heapUsedMB: toMB(memory.heapUsed),
    heapTotalMB: toMB(memory.heapTotal),
    externalMB: toMB(memory.external),
    arrayBuffersMB: toMB(memory.arrayBuffers || 0),
  });
}


// --- Optional notifications wiring (safe fallback if helper doesn't exist) ---
let sendToTopic;
try {
  ({ sendToTopic } = require("../utils/fcm"));
} catch (_) {
  sendToTopic = async () => {};
}

// Role → topic map (kept from your draft)
const roleTopics = {
  FULL_ACCESS: "role-full-access",
  ADMIN_FACTURAS_Y_LOGISTICA: "role-admin-facturas-logistica",
  LOGISTICA_Y_ALMACEN: "role-logistica-almacen",
  ALMACEN_LIMITADO: "role-almacen-limitado",
};
const rolesForStage = (stage) => {
  switch (stage) {
    case "EVIDENCIA_DE_PAGO":         return ["FULL_ACCESS"];
    case "EVIDENCIA_PAGO":            return ["FULL_ACCESS"];
    case "PAGO_VERIFICADO":           return ["ADMIN_FACTURAS_Y_LOGISTICA", "LOGISTICA_Y_ALMACEN", "ALMACEN_LIMITADO"];
    case "PREPARANDO_PEDIDO":         return ["ADMIN_FACTURAS_Y_LOGISTICA"];
    case "ETIQUETA_GENERADA":         return ["LOGISTICA_Y_ALMACEN"];
    case "PEDIDO_ENTREGADO":          return ["FULL_ACCESS"];
    default:                          return [];
  }
};

// --- Multer: memory storage (consistent across file routes) ---

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 8 * 1024 * 1024,
    files: 3,
  },
});
// MODIF END AUG/03

// --- Display name resolver (Mongo first, optional Google Sheets fallback) ---
const CLIENT_DB_URL = process.env.CLIENT_DB_URL || ""; // optional published CSV

async function resolveDisplayNameByEmail(email) {
  try {
    const e = String(email || "").trim().toLowerCase();
    if (!e) return "cliente";
    // 1) MongoDB (preferred)
    const u = await newUserModel.findOne({ correo: e }).lean();
    if (u) {
      const nombre = (u.nombre || "").toString().trim();
      const apellido = (u.apellido || "").toString().trim();
      const full = [nombre, apellido].filter(Boolean).join(" ").trim();
      if (full) return full;
      if (nombre) return nombre;
    }
    // 2) Google Sheets (optional, if env configured)
    if (CLIENT_DB_URL) {
      try {
        const { data: csv } = await axios.get(CLIENT_DB_URL);
        // minimal CSV parse
        const rows = String(csv).split(/\r?\n/).filter(Boolean);
        if (rows.length > 1) {
          const headers = rows[0].split(",");
          const idxCorreo = headers.findIndex(h => /correo/i.test(h));
          const idxNombre = headers.findIndex(h => /nombre.*apellido/i.test(h));
          for (let i = 1; i < rows.length; i++) {
            const cols = rows[i].split(",");
            const correo = (cols[idxCorreo] || "").trim().toLowerCase();
            if (correo === e) {
              const name = (idxNombre >= 0 ? cols[idxNombre] : "").trim();
              if (name) return name;
            }
          }
        }
      } catch (_csvErr) {
        // ignore CSV failures; fallback to email below
      }
    }
    // 3) Fallback
    return email || "cliente";
  } catch {
    return email || "cliente";
  }
}

// feb17
// =========================== PROJECTIONS (avoid Buffers) ===========================

const ORDER_BUFFERS_OFF = {
  "evidenceFile.data": 0,
  "paymentEvidence.data": 0,
  "quotePdf.data": 0,
  "packingEvidence.data": 0,
  "deliveryEvidence.data": 0,
};

const ORDER_LIST_PROJECTION = {
  "evidenceFile.data": 0,
  "paymentEvidence.data": 0,
  "quotePdf.data": 0,
  "packingEvidence.data": 0,
  "deliveryEvidence.data": 0,
};

// REMODIF END AUG/04 @ 10:34
// ^
// MODIF END AUG/03

// For details screen (OrderTrackDetails) — still exclude buffers; use stream endpoints for actual files
const ORDER_DETAIL_PROJECTION = {
  ...ORDER_BUFFERS_OFF,
};

// =========================== LIMIT HELPERS ===========================
function parseLimit(raw, def = 50, max = 100) {
  const n = Number(raw);

  if (!Number.isFinite(n) || n <= 0) {
    return def;
  }

  return Math.min(Math.floor(n), max);
}
// MODF END AUG/04 @ 10:36
// feb17

// =========================== USER AUTH ===========================

// Register
router.post('/register', (req, res) => {
  let user = req.body;

  bcrypt.genSalt(10, (err, salt) => {
    if (err) return res.status(500).send({ message: "Error generating salt" });

    bcrypt.hash(user.contrasena, salt, (err, hpass) => {
      if (err) return res.status(500).send({ message: "Error hashing password" });

      user.contrasena = hpass;
      newUserModel.create(user)
        .then(() => res.status(201).send({ message: "¡Usuario registrado exitosamente!" }))
        .catch((e) => {
          console.log(e);
          res.status(500).send({ message: "Encountered a problem while registering user" });
        });
    });
  });
});

// POST /users/upsert
router.post('/users/upsert', async (req, res) => {
  try {
    const { nombre = "", apellido = "", empresa = "", correo = "" } = req.body || {};
    const email = String(correo).trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "correo requerido" });

    // Upsert by email; don't require contrasena
    const update = {
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      empresa: empresa.trim(),
      correo: email,
      origen: 'captura_admin',
      updatedAt: new Date()
    };

    const doc = await newUserModel.findOneAndUpdate(
      { correo: email },
      {
        $setOnInsert: { contrasena: null, createdAt: new Date() },
        $set: update
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({ ok: true, id: doc._id });
  } catch (e) {
    // If there's a rare race-condition duplicate
    if (e.code === 11000) return res.status(200).json({ ok: true, duplicate: true });
    console.error(e);
    return res.status(500).json({ error: "error upserting user" });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { correo, contrasena } = req.body || {};
    if (!correo || !contrasena) {
      return res.status(400).json({ message: "Faltan credenciales (correo y contraseña)." });
    }

    const user = await newUserModel.findOne({ correo });
    if (!user) return res.status(404).json({ message: "El usuario no se encontró" });

    const stored = user.contrasena || "";
    const looksHashed = /^\$2[aby]\$\d{2}\$.{53}$/.test(stored);

    let authOK = false;
    if (looksHashed) {
      try { authOK = await bcrypt.compare(contrasena, stored); }
      catch { authOK = false; }
    } else {
      authOK = (contrasena === stored);
    }

    if (!authOK) return res.status(403).json({ message: "Contraseña incorrecta!" });

    const jwtSecret = process.env.JWT_SECRET || "kangarookey";
    const token = jwt.sign({ correo: user.correo, id: user._id }, jwtSecret, { expiresIn: "30d" });

    return res.json({
      token,
      correo: user.correo,
      nombre: user.nombre,
      empresa: user.empresa,
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ message: "Encountered some problem!" });
  }
});

// Forgot password
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;

  try {
    const user = await newUserModel.findOne({ correo: email });
    if (!user) return res.status(404).json({ message: "Correo no registrado." });

    const token = crypto.randomBytes(32).toString("hex");
    user.resetPasswordToken = token;
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    const resetLink = `https://gisconnect-web.onrender.com/reset-password/${token}`;

    const transporter = nodemailer.createTransport({
      service: "Gmail",
      auth: { user: "kangaroo.cacti@gmail.com", pass: "bebt svht sgmq ezlz" } // move to env in prod
    });

    await transporter.sendMail({
      to: email,
      from: "no-reply@gisconnect.com",
      subject: "Restablecimiento de contraseña",
      text: `Recibimos una solicitud para restablecer tu contraseña. Haz click en el siguiente enlace: ${resetLink}`
    });

    res.status(200).json({ message: "Correo enviado. Revisa tu bandeja de entrada." });
  } catch (err) {
    console.error("Forgot password error:", err);
    res.status(500).json({ message: "Error al procesar la solicitud." });
  }
});

// Reset password
router.post("/reset-password", async (req, res) => {
  const { token, password } = req.body;

  try {
    const user = await newUserModel.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: Date.now() }
    });

    if (!user) return res.status(400).json({ message: "Token inválido o expirado." });

    const hashedPassword = await bcrypt.hash(password, 10);
    user.contrasena = hashedPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    res.json({ success: true, message: "Contraseña actualizada con éxito." });
  } catch (err) {
    console.error("Reset password error:", err);
    res.status(500).json({ message: "Error al actualizar la contraseña." });
  }
});

// Example protected route
router.get('/getdata', verifyToken, (_req, res) => {
  res.send({ message: "Bad dev with good heart" });
});

// All users (legacy)
router.get('/register', (_req, res) => {
  newUserModel.find()
    .then((docs) => res.send(docs))
    .catch((err) => {
      console.log(err);
      res.send({ message: "Couldn't fetch projects" });
    });
});

// =========================== USER + PREFS ===========================

// GET user by email
router.get('/users/by-email', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Missing email' });
    const user = await newUserModel.findOne({ correo: email }).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json(user);
  } catch (err) {
    console.error('GET /users/by-email error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT user shipping prefs (by email)
router.put('/users/shipping-prefs', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const nested = req.body?.shippingPreferences || {};
    const preferredCarrier = String(nested.preferredCarrier ?? req.body?.preferredCarrier ?? '').trim();
    const insureShipment = !!(nested.insureShipment ?? req.body?.insureShipment);

    const updated = await newUserModel.findOneAndUpdate(
      { correo: email },
      {
        $set: {
          'shippingPreferences.preferredCarrier': preferredCarrier,
          'shippingPreferences.insureShipment': insureShipment,
        },
      },
      { new: true, runValidators: true }
    );

    if (!updated) return res.status(404).json({ error: 'User not found' });
    return res.json(updated);
  } catch (err) {
    console.error('PUT /users/shipping-prefs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// SEP11
// READ shipping preferences by email (normalized)
router.get('/users/shipping-prefs', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = await newUserModel.findOne({ correo: email }).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });

    const prefs = user.shippingPreferences || {};
    // legacy fallback fields support
    const preferredCarrier =
      (prefs.preferredCarrier ?? user.preferredCarrier ?? '').toString();
    const insureShipment = !!(prefs.insureShipment ?? user.insureShipment);

    return res.json({
      email,
      shippingPreferences: { preferredCarrier, insureShipment },
    });
  } catch (err) {
    console.error('GET /users/shipping-prefs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// mar01
// PATCH /users/shipping-preferences
// Used by orderNow.jsx "Cambiar preferencias" flow
// Body: { email, preferredCarrier, insureShipment }
router.patch("/users/shipping-preferences", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "email is required" });

    // accept either flat or nested payloads (future-proof)
    const nested = req.body?.shippingPreferences || {};
    const preferredCarrier = String(
      nested.preferredCarrier ?? req.body?.preferredCarrier ?? ""
    ).trim();

    const insureShipment = !!(
      nested.insureShipment ?? req.body?.insureShipment
    );

    const updated = await newUserModel.findOneAndUpdate(
      { correo: email },
      {
        $set: {
          "shippingPreferences.preferredCarrier": preferredCarrier,
          "shippingPreferences.insureShipment": insureShipment,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return res.status(404).json({ error: "User not found" });

    // return a small normalized payload (nice for client use)
    return res.json({
      ok: true,
      email,
      shippingPreferences: {
        preferredCarrier:
          updated?.shippingPreferences?.preferredCarrier ??
          updated?.preferredCarrier ??
          "",
        insureShipment: !!(
          updated?.shippingPreferences?.insureShipment ??
          updated?.insureShipment
        ),
      },
    });
  } catch (err) {
    console.error("PATCH /users/shipping-preferences error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});
// mar01

// OPTIONAL: read by user id
router.get('/users/:id/shipping-prefs', async (req, res) => {
  try {
    const user = await newUserModel.findById(req.params.id).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });

    const prefs = user.shippingPreferences || {};
    const preferredCarrier =
      (prefs.preferredCarrier ?? user.preferredCarrier ?? '').toString();
    const insureShipment = !!(prefs.insureShipment ?? user.insureShipment);

    return res.json({
      userId: String(user._id),
      shippingPreferences: { preferredCarrier, insureShipment },
    });
  } catch (err) {
    console.error('GET /users/:id/shipping-prefs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// SEP11

// PATCH user by id (shipping prefs)
router.patch('/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const nested = req.body?.shippingPreferences || {};
    const preferredCarrier = String(nested.preferredCarrier ?? '').trim();
    const insureShipment = !!nested.insureShipment;

    const updated = await newUserModel.findByIdAndUpdate(
      id,
      {
        $set: {
          'shippingPreferences.preferredCarrier': preferredCarrier,
          'shippingPreferences.insureShipment': insureShipment,
        },
      },
      { new: true, runValidators: true }
    );

    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json(updated);
  } catch (err) {
    console.error('PATCH /users/:id error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH user by email (shipping prefs)
router.patch('/users/by-email', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'email is required' });

    const nested = req.body?.shippingPreferences || {};
    const preferredCarrier = String(nested.preferredCarrier ?? '').trim();
    const insureShipment = !!nested.insureShipment;

    const updated = await newUserModel.findOneAndUpdate(
      { correo: email },
      {
        $set: {
          'shippingPreferences.preferredCarrier': preferredCarrier,
          'shippingPreferences.insureShipment': insureShipment,
        },
      },
      { new: true, runValidators: true }
    );

    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json(updated);
  } catch (err) {
    console.error('PATCH /users/by-email error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// =========================== ORDERS ===========================

// Create order (PDF optional)
// Create order (PDF optional) + notify PEDIDO_REALIZADO
router.post('/orderDets', require('./customerPrograms').auth, upload.single('pdf'), async (req, res) => {
  try {
    const raw = req.body.order;
    if (!raw) return res.status(400).json({ error: 'Missing order JSON in "order" field' });

    const order = JSON.parse(raw);
    const programs = require('./customerPrograms');
    if (String(order.userEmail||'').trim().toLowerCase() !== req.email && !require('../notifications/roles').recipientsForStage('REWARD_REDEEMED').includes(req.email)) return res.sendStatus(403);
    delete order.paymentVerifiedAt; delete order.creditPaidAt;
    order.orderDate = new Date();
    if (String(order.paymentOption).toLowerCase() === 'crédito') {
      const row = await programs.credit(String(order.userEmail).trim().toLowerCase());
      const days = Number(row?.VIGENCIA_CREDITO);
      if (!row || !(days>0) || String(row.CONDICIONES_CREDITO).trim().toLowerCase()==='si') return res.status(403).json({error:'Crédito no autorizado'});
      order.creditTermDays=String(days); order.creditDueDate=new Date(Date.now()+days*86400000).toISOString(); order.orderStatus='Evidencia Subida';
    } else { order.orderStatus='Pedido Realizado'; }

    if (order && order.userEmail) {
      order.userEmail = String(order.userEmail).trim().toLowerCase();
    }

    if (req.file) {
      const { originalname, mimetype, buffer } = req.file;
      order.quotePdf = { filename: originalname, contentType: mimetype, data: buffer };
    }

    const created = await newOrderModel.create(order);

    // ---------- 🚀 Notify PEDIDO_REALIZADO ----------
    try {
      const shortId = String(created._id || "").slice(-5);
      const userEmail = created.userEmail || created.email || "cliente";
      const displayName = await resolveDisplayNameByEmail(userEmail);

      await notifyStage(
        STAGES.PEDIDO_REALIZADO,
        "Nuevo pedido realizado - Pendiente de pago",
        // `Pedido #${shortId} — Cliente: ${userEmail}`,
        `Pedido #${shortId} — Cliente: ${displayName}`,
        {
          orderId: String(created._id),
          stage: STAGES.PEDIDO_REALIZADO,
          email: userEmail,
          clientName: displayName,            // NEW: include name in data payload
          orderStatus: created.orderStatus || "",
          trackingNumber: created.trackingNumber || "",
          deepLink: "https://gisconnect-web.onrender.com/adminHome",
        }
      );
    } catch (notifyErr) {
      // Don't fail the request if push sending has issues
      console.error("notify PEDIDO_REALIZADO error:", notifyErr);
    }
    // ---------- End notify ----------

    res.status(201).json({ data: created, message: "Nueva orden registrada exitosamente" });
  } catch (err) {
    console.error("Error creating order:", err);
    res.status(500).json({ error: "Failed to create order" });
  }
});

// Restore temporary reservation endpoint. Quantities are derived from the saved order.
router.post('/inventory/hold', require('./customerPrograms').auth, async (req,res)=>{
  try {
    const {orderId}=req.body;
    if(!mongoose.isValidObjectId(orderId)) return res.status(400).json({error:'Pedido inválido'});
    const order=await newOrderModel.findById(orderId).select('userEmail items').lean();
    if(!order) return res.sendStatus(404);
    if(String(order.userEmail).trim().toLowerCase()!==req.email) return res.sendStatus(403);
    const lines=(order.items||[]).map(it=>{
      const m=String(it.presentation||'').trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-z]+)$/i);
      if(!m || !(Number(it.amount)>0) || !it.product) throw Error('Presentación inválida');
      return {product:it.product,format:it.format||'',peso:m[1].replace(',','.'),unidad:m[2].toUpperCase(),quantity:Number(it.amount)};
    });
    if(!lines.length) return res.status(400).json({error:'Pedido sin productos'});
    const Hold=require('../models/Hold');
    const hold=await Hold.findOneAndUpdate({orderId},{$setOnInsert:{orderId,lines,confirmed:false,expiresAt:new Date(Date.now()+120*60000)}},{upsert:true,new:true,runValidators:true});
    return res.json({ok:true,holdId:hold._id,expiresAt:hold.expiresAt});
  } catch(err){console.error('inventory hold:',err);return res.status(500).json({error:'No se pudo registrar la reserva'});}
});

// Update order status (simple)
// Update order status (simple) + 🔔 notifications
router.patch("/order/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { orderStatus } = req.body;
    if (String(orderStatus).trim().toLowerCase() === "pago verificado" && !authorizedPayment(req)) return res.sendStatus(403);
    if (!orderStatus) return res.status(400).json({ message: "orderStatus requerido" });

    // const prev = await newOrderModel.findById(id);
    const prev = await newOrderModel
      .findById(id)
      .select({ orderStatus: 1, userEmail: 1, email: 1, trackingNumber: 1, paymentVerifiedAt:1 })
      .lean();
    if (!prev) return res.status(404).json({ message: "Orden no encontrada" });

    // const updated = await newOrderModel.findByIdAndUpdate(id, { orderStatus, ...(String(orderStatus).trim().toLowerCase()==="pago verificado" && prev.orderStatus!=="Pago Verificado" ? {paymentVerifiedAt: new Date()} : {}) }, { new: true });
    const updated = await newOrderModel
      .findByIdAndUpdate(id, { orderStatus, ...(String(orderStatus).trim().toLowerCase()==="pago verificado" && !prev.paymentVerifiedAt ? {paymentVerifiedAt:new Date()} : {}) }, { new: true })
      .select({ orderStatus: 1, userEmail: 1, email: 1, trackingNumber: 1 })
      .lean();
    if (!updated) return res.status(404).json({ message: "Orden no encontrada" });

    // 🔔 stage mapping
    try {
      const s = (orderStatus || "").trim().toLowerCase();
      const shortId = String(updated._id || "").slice(-5);
      const userEmail = updated.userEmail || updated.email || "cliente";
      const displayName = await resolveDisplayNameByEmail(userEmail);

      let stageToSend = null;
      if (s === "pago verificado")   stageToSend = STAGES.PAGO_VERIFICADO;
      if (s === "preparando pedido") stageToSend = STAGES.PREPARANDO_PEDIDO;
      if (s === "pedido entregado")  stageToSend = STAGES.PEDIDO_ENTREGADO;

      if (stageToSend) {
        const titles = {
          [STAGES.PAGO_VERIFICADO]:   "Pago verificado",
          // [STAGES.PREPARANDO_PEDIDO]: "Atención Admin: Pedido listo para ser etiquetado",
          [STAGES.PREPARANDO_PEDIDO]: "Orden en: Gestionar Entrega",
          // [STAGES.PEDIDO_ENTREGADO]:  "Pedido entregado",
          [STAGES.PEDIDO_ENTREGADO]:  "Orden en: Pedidos Entregados",
        };
        const bodies = {
          // [STAGES.PAGO_VERIFICADO]:   `Pedido #${shortId} listo para logística/almacén`,
          // [STAGES.PREPARANDO_PEDIDO]: `Pedido #${shortId} en empaque`,
          // [STAGES.PEDIDO_ENTREGADO]:  `Pedido #${shortId} marcado como entregado`,
          
          [STAGES.PAGO_VERIFICADO]:   `Pedido #${shortId} listo para almacén`,
          // [STAGES.PREPARANDO_PEDIDO]: `Pedido #${shortId} empacado`,
          [STAGES.PREPARANDO_PEDIDO]: `Pedido #${shortId} - Cliente: ${displayName}`,
          // [STAGES.PEDIDO_ENTREGADO]:  `Pedido #${shortId} marcado como entregado`,
          [STAGES.PEDIDO_ENTREGADO]:  `Pedido #${shortId} - Cliente: ${displayName}`,
        };
        await notifyStage(stageToSend, titles[stageToSend], bodies[stageToSend], {
          orderId: String(updated._id),
          stage: stageToSend,
          email: userEmail,
          clientName: displayName,             // NEW
          orderStatus: updated.orderStatus || "",
          deepLink: "https://gisconnect-web.onrender.com/adminHome",
        });
      }
    } catch (notifyErr) {
      console.error("PATCH /order/:id/status notify error:", notifyErr);
    }

    res.json({ message: "Estatus actualizado", order: updated });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: "Error interno" });
  }
});

// SWITCH FEB17
router.get('/userOrders', async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'email is required' });

    // const limit = Math.min(Number(req.query.limit || 200), 500);
    const limit = parseLimit(req.query.limit);

    const orders = await newOrderModel
      .find({ userEmail: email })
      .select(ORDER_LIST_PROJECTION)
      .sort({ _id: -1 })
      // .sort({ orderDate: -1, _id: -1 })
      .limit(limit)
      .lean();

    res.json(Array.isArray(orders) ? orders : []);
  } catch (err) {
    console.error('Error fetching user orders:', err);
    res.status(500).json({ error: 'Failed to fetch user orders' });
  }
});

// nov25
// --- Helper: build a query that returns only packable orders (status=Pago Verificado
//     and not currently claimed, OR previous claim lease expired)
function buildPackableFilter() {
  const leaseMs = 30 * 60 * 1000; // keep in sync with schema default if you change it
  const cutoff = new Date(Date.now() - leaseMs);
  return {
    orderStatus: "Pago Verificado",
    $or: [
      { "packing.status": { $ne: "in_progress" } },
      { "packing.claimedAt": { $exists: false } },
      { "packing.claimedAt": { $lt: cutoff } }
    ]
  };
}

// SWITCH FEB17
router.get('/orders', async (req, res) => {
  try {
    const email = String(req.query.email || "").trim().toLowerCase();
    const packable = String(req.query.packable || "").toLowerCase() === "true";
    const packingStatus = String(req.query.packingStatus || "").trim();
    const claimedBy = String(req.query.claimedBy || "").trim();
    const status = String(req.query.status || "").trim();

    // Safety limit (prevents runaway memory)
    // const limit = Math.min(Number(req.query.limit || 200), 500);
    const limit = parseLimit(req.query.limit);

    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");

    const findQuery = {};
    if (email) findQuery.userEmail = email;
    if (status) findQuery.orderStatus = status;

    if (packable) {
      Object.assign(findQuery, buildPackableFilter());
    } else {
      if (packingStatus) findQuery["packing.status"] = packingStatus;
      if (claimedBy) findQuery["packing.claimedBy"] = claimedBy;
    }

    const orders = await newOrderModel
      .find(findQuery)
      .select(ORDER_LIST_PROJECTION)     // ✅ don’t fetch Buffers
      .sort({ _id: -1 })
      // .sort({ orderDate: -1, _id: -1 })
      .limit(limit)
      .lean();

    return res.json(Array.isArray(orders) ? orders : []);
  } catch (err) {
    console.error("Error fetching orders:", err);
    return res.status(500).json({ error: "Error fetching orders" });
  }
});

// NEW AUG/03
router.get("/orders", async (req, res) => {
  try {
    logMemory("before GET /orders");

    const email = String(req.query.email || "").trim().toLowerCase();
    const packable =
      String(req.query.packable || "").toLowerCase() === "true";
    const packingStatus =
      String(req.query.packingStatus || "").trim();
    const claimedBy =
      String(req.query.claimedBy || "").trim();
    const status =
      String(req.query.status || "").trim();

    const limit = parseLimit(req.query.limit);

    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, proxy-revalidate"
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");

    const findQuery = {};

    if (email) findQuery.userEmail = email;
    if (status) findQuery.orderStatus = status;

    if (packable) {
      Object.assign(findQuery, buildPackableFilter());
    } else {
      if (packingStatus) {
        findQuery["packing.status"] = packingStatus;
      }

      if (claimedBy) {
        findQuery["packing.claimedBy"] = claimedBy;
      }
    }

    const orders = await newOrderModel
      .find(findQuery)
      .select(ORDER_LIST_PROJECTION)
      .sort({ _id: -1 })
      .limit(limit)
      .lean();

    logMemory(`after GET /orders count=${orders.length}`);

    return res.json(orders);
  } catch (err) {
    console.error("Error fetching orders:", err);
    logMemory("GET /orders error");

    return res.status(500).json({
      error: "Error fetching orders",
    });
  }
});

router.get("/orders/packable", async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit);
    
    const orders = await newOrderModel
      .find(buildPackableFilter())
      .select(ORDER_LIST_PROJECTION)
      .sort({ _id: -1 })
      // .sort({ orderDate: -1, _id: -1 })
      .limit(limit)
      .lean();

    res.json(Array.isArray(orders) ? orders : []);
  } catch (e) {
    console.error("GET /orders/packable error:", e);
    res.status(500).json({ error: "Error fetching packable orders" });
  }
});

router.get('/orders/:orderId', async (req, res) => {
  try {
    const order = await newOrderModel
      .findById(req.params.orderId)
      .select(ORDER_DETAIL_PROJECTION)  // ✅ don’t fetch Buffers
      .lean();

    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  } catch (err) {
    console.error("Error fetching order by ID:", err);
    res.status(500).json({ message: "Error retrieving order data" });
  }
});

router.put(
  "/orders/:orderId",
  upload.fields([
    { name: "evidenceImage",   maxCount: 1 },
    { name: "paymentEvidence", maxCount: 1 },
    { name: "evidenceFile",    maxCount: 1 },
    { name: "packingImages",   maxCount: 3 },
    { name: "deliveryImages",  maxCount: 3 },
  ]),
  async (req, res) => {
    const { orderId } = req.params;

    const {
      paymentMethod,
      paymentAccount,
      orderStatus,
      packerName,
      insuredAmount,
      deliveryDate,
      trackingNumber,
      invoiceNoteType,
      shipPayMethod,
    } = req.body || {};

    // --- Helpers ---
    const norm = (s) => String(s || "").trim();
    const normLower = (s) => norm(s).toLowerCase();

    const fileToDoc = (file) => {
      if (!file) return null;
      const buffer = file.buffer || null;
      if (!buffer) return null;
      return {
        filename: file.originalname || file.filename || "evidence",
        mimetype: file.mimetype || "application/octet-stream",
        data: buffer,
        uploadedAt: new Date(),
      };
    };

    const files = req.files || {};
    const firstOf = (k) => (files?.[k]?.[0]) || null;

    const pickEvidenceFile = () =>
      firstOf("evidenceImage") || firstOf("paymentEvidence") || firstOf("evidenceFile");

    const pickDeliveryFile = () => firstOf("deliveryImages");
    const pickPackingDocs  = () => (files?.packingImages || []).map(fileToDoc).filter(Boolean);

    try {
      const prevOrder = await newOrderModel.findById(orderId);
      if (!prevOrder) return res.status(404).json({ message: "Order not found" });

      // Build docs from uploaded files
      const paymentEvidenceDoc = fileToDoc(pickEvidenceFile());
      const packingDocs        = pickPackingDocs();
      const deliveryDoc        = fileToDoc(pickDeliveryFile());

      // Parse scalars
      const numericInsured = insuredAmount !== undefined && insuredAmount !== null && norm(insuredAmount) !== ""
        ? Number(insuredAmount)
        : undefined;

      const parsedDeliveryDate = deliveryDate ? new Date(deliveryDate) : undefined;

      // ---- Sticky queue logic (IMPORTANT) ----
      const prevStatusNorm = normLower(prevOrder.orderStatus);
      const nextStatusNorm = normLower(orderStatus);

      const statusIsChanging =
        typeof orderStatus === "string" && norm(orderStatus) && nextStatusNorm !== prevStatusNorm;

      const movingToPagoVerificado = statusIsChanging && nextStatusNorm === "pago verificado";
      if (movingToPagoVerificado && !authorizedPayment(req)) return res.sendStatus(403);

      const noteTrim = typeof invoiceNoteType === "string" ? norm(invoiceNoteType) : "";
      const noteIsDecision = noteTrim === "Factura" || noteTrim === "Nota de Remisión";

      // Build $set update (trimmed)
      const $set = {
        ...(typeof paymentMethod === "string" && norm(paymentMethod) && { paymentMethod: norm(paymentMethod) }),
        ...(typeof paymentAccount === "string" && norm(paymentAccount) && { paymentAccount: norm(paymentAccount) }),
        ...(typeof orderStatus === "string" && norm(orderStatus) && { orderStatus: norm(orderStatus) }),
        ...(typeof packerName === "string" && norm(packerName) && { packerName: norm(packerName) }),

        ...(numericInsured !== undefined && Number.isFinite(numericInsured) && { insuredAmount: numericInsured }),
        ...(parsedDeliveryDate instanceof Date && !isNaN(parsedDeliveryDate) && { deliveryDate: parsedDeliveryDate }),

        ...(typeof trackingNumber === "string" && norm(trackingNumber) && { trackingNumber: norm(trackingNumber) }),

        // invoiceNoteType should persist when admin chooses it
        ...(typeof invoiceNoteType === "string" && (noteTrim === "" || noteIsDecision) && {
          invoiceNoteType: noteTrim,
        }),

        ...(typeof shipPayMethod === "string" && { shipPayMethod: shipPayMethod.trim() }),
      };

      // ✅ sticky billing queue stamp (set ONCE)
      if (movingToPagoVerificado && !prevOrder.paymentVerifiedAt) {
        $set.paymentVerifiedAt = new Date();
      }

      // ✅ optional decision timestamp (requires schema field if you want it saved)
      if (noteIsDecision && !prevOrder.invoiceNoteDecidedAt) {
        $set.invoiceNoteDecidedAt = new Date();
      }

      // files
      if (paymentEvidenceDoc) $set.evidenceFile = paymentEvidenceDoc;
      if (deliveryDoc) $set.deliveryEvidence = [deliveryDoc];

      const update = { $set };
      if (packingDocs.length > 0) {
        update.$push = { packingEvidence: { $each: packingDocs } };
      }

      const updatedOrder = await newOrderModel.findByIdAndUpdate(orderId, update, { new: true });
      if (!updatedOrder) return res.status(404).json({ message: "Order not found after update" });

      // ---------- Notifications ----------
      const triggeredStages = [];

      // A) First-time payment evidence?
      // NOTE: this is more accurate than just "!prevOrder?.evidenceFile"
      if (paymentEvidenceDoc && !(prevOrder?.evidenceFile?.data || prevOrder?.evidenceFileExt?.key)) {
        triggeredStages.push(STAGES.EVIDENCIA_DE_PAGO);
      }

      // B) Status changed?
      const prevStatus = normLower(prevOrder?.orderStatus);
      const nextStatus = normLower(updatedOrder?.orderStatus || prevStatus);

      if (typeof orderStatus === "string" && norm(orderStatus) && nextStatus !== prevStatus) {
        if (nextStatus === "pago verificado")   triggeredStages.push(STAGES.PAGO_VERIFICADO);
        if (nextStatus === "preparando pedido") triggeredStages.push(STAGES.PREPARANDO_PEDIDO);
        if (nextStatus === "pedido entregado")  triggeredStages.push(STAGES.PEDIDO_ENTREGADO);
      }

      // C) Tracking label added/changed?
      const prevTracking = norm(prevOrder?.trackingNumber);
      const nextTracking = norm(updatedOrder?.trackingNumber);
      if (nextTracking && nextTracking !== prevTracking) {
        triggeredStages.push(STAGES.ETIQUETA_GENERADA);
      }

      // D) Send notifications
      if (triggeredStages.length > 0) {
        const shortId = String(updatedOrder._id || "").slice(-5);
        const userEmail = updatedOrder.userEmail || updatedOrder.email || "cliente";
        const displayName = await resolveDisplayNameByEmail(userEmail);
        // NEW AUG/04 @ 10:45
        const uniqueStages = [...new Set(triggeredStages)];
        // END AUG/04 @ 10:45

        const messageForStage = (stage) => {
          switch (stage) {
            case STAGES.EVIDENCIA_DE_PAGO:
              return { title: "Orden en: Pedidos Nuevos", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            case STAGES.PAGO_VERIFICADO:
              return { title: "Orden en: Por Empacar", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            case STAGES.PREPARANDO_PEDIDO:
              return { title: "Orden en: Gestionar Entrega", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            case STAGES.ETIQUETA_GENERADA:
              return { title: "Orden en: Por Entregar", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            case STAGES.PEDIDO_ENTREGADO:
              return { title: "Orden en: Pedidos Entregados", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            case STAGES.PEDIDO_REALIZADO:
              return { title: "Nuevo pedido realizado - Pendiente de pago", body: `Pedido #${shortId} — Cliente: ${displayName}` };
            default:
              return { title: "Actualización de pedido", body: `Pedido #${shortId}` };
          }
        };

        // MODIF AUG/04 @ 10:45
        // for (const stage of triggeredStages) {
        for (const stage of uniqueStages) {
        // MODIF END AUG/04 @ 10:45
          const { title, body } = messageForStage(stage);
          await notifyStage(stage, title, body, {
            orderId: String(updatedOrder._id),
            stage,
            email: userEmail,
            clientName: displayName,
            orderStatus: updatedOrder.orderStatus || "",
            trackingNumber: nextTracking || "",
            deepLink: "https://gisconnect-web.onrender.com/adminHome",
          });
        }
      }
      // ---------- End notifications ----------

      res.json(updatedOrder);
    } catch (error) {
      console.error("Error updating order:", error);
      res.status(500).json({ message: "Failed to update order" });
    }
  }
);

// JSON-only partial updates
router.patch("/orders/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    const {
      paymentMethod,
      paymentAccount,
      orderStatus,
      packerName,
      insuredAmount,
      deliveryDate,
      trackingNumber,
      invoiceNoteType, 
      shipPayMethod,
    } = req.body || {};

    const prev = await newOrderModel
      .findById(orderId)
      .select({
        _id: 1,
        userEmail: 1,
        orderStatus: 1,
        trackingNumber: 1,
        paymentVerifiedAt: 1,
        invoiceNoteDecidedAt: 1,
      })
      .lean();

    if (!prev) {
      return res.status(404).json({
        error: "Order not found",
      });
    }

    const normStatus = (s) => String(s || "").trim().toLowerCase();
    const prevStatusNorm = normStatus(prev.orderStatus);
    const incomingStatusNorm = normStatus(orderStatus);
    const statusIsChanging =
      typeof orderStatus === "string" && orderStatus.trim() && incomingStatusNorm !== prevStatusNorm;

    const movingToPagoVerificado =
      statusIsChanging && incomingStatusNorm === "pago verificado";
    if (movingToPagoVerificado && !authorizedPayment(req)) return res.sendStatus(403);

    const numericInsured =
      insuredAmount !== undefined && insuredAmount !== null ? Number(insuredAmount) : undefined;
    const parsedDeliveryDate = deliveryDate ? new Date(deliveryDate) : undefined;

    const allowedNoteTypes = new Set(["Factura", "Nota de Remisión", ""]);

    const $set = {
      ...(typeof paymentMethod === "string" && paymentMethod.trim() && { paymentMethod: paymentMethod.trim() }),
      ...(typeof paymentAccount === "string" && paymentAccount.trim() && { paymentAccount: paymentAccount.trim() }),
      ...(typeof orderStatus === "string" && orderStatus.trim() && { orderStatus: orderStatus.trim() }),
      ...(typeof packerName === "string" && packerName.trim() && { packerName: packerName.trim() }),
      ...(numericInsured !== undefined && Number.isFinite(numericInsured) && { insuredAmount: numericInsured }),
      ...(parsedDeliveryDate instanceof Date && !isNaN(parsedDeliveryDate) && { deliveryDate: parsedDeliveryDate }),
      ...(typeof trackingNumber === "string" && trackingNumber.trim() && { trackingNumber: trackingNumber.trim() }),

       // ✅ NEW: invoiceNoteType
      ...(typeof invoiceNoteType === "string" &&
        allowedNoteTypes.has(invoiceNoteType.trim()) && {
          invoiceNoteType: invoiceNoteType.trim(),
        }),

      ...(typeof shipPayMethod === "string" && { shipPayMethod: shipPayMethod.trim() }),
    };

    if (movingToPagoVerificado && !prev.paymentVerifiedAt) {
      $set.paymentVerifiedAt = new Date();
    }

    const noteTrim = typeof invoiceNoteType === "string" ? invoiceNoteType.trim() : undefined;
    const noteIsDecision = noteTrim === "Factura" || noteTrim === "Nota de Remisión";
    if (noteIsDecision && !prev.invoiceNoteDecidedAt) {
      $set.invoiceNoteDecidedAt = new Date();
    }

    if (Object.keys($set).length === 0) return res.status(400).json({ error: "No fields to update" });

    const updated = await newOrderModel
      .findByIdAndUpdate(
        orderId,
        { $set },
        {
          new: true,
        }
      )
      .select({
        _id: 1,
        userEmail: 1,
        orderStatus: 1,
        trackingNumber: 1,
        paymentMethod: 1,
        paymentAccount: 1,
        packerName: 1,
        insuredAmount: 1,
        deliveryDate: 1,
        invoiceNoteType: 1,
        shipPayMethod: 1,
        paymentVerifiedAt: 1,
        updatedAt: 1,
      })
      .lean();

    if (!updated) {
      return res.status(404).json({
        error: "Order not found after update",
      });
    }

    // ---------- Notifications (JSON patch) ----------
    try {
      const triggeredStages = [];
      const shortId = String(updated._id || "").slice(-5);
      const userEmail = updated.userEmail || updated.email || "cliente";
      const displayName = await resolveDisplayNameByEmail(userEmail);


      const prevStatus = (prev.orderStatus || "").trim().toLowerCase();
      const nextStatus = (updated.orderStatus || prevStatus).trim().toLowerCase();
      if ($set.orderStatus && nextStatus !== prevStatus) {
        if (nextStatus === "pago verificado")   triggeredStages.push(STAGES.PAGO_VERIFICADO);
        if (nextStatus === "preparando pedido") triggeredStages.push(STAGES.PREPARANDO_PEDIDO);
        if (nextStatus === "pedido entregado")  triggeredStages.push(STAGES.PEDIDO_ENTREGADO);
      }

      if (triggeredStages.length) {
        const uniqueStages = [...new Set(triggeredStages)];
        const titles = {
          [STAGES.PAGO_VERIFICADO]:   "Pago verificado",
          // [STAGES.PREPARANDO_PEDIDO]: "Atención Admin: Pedido listo para ser etiquetado",
          [STAGES.PREPARANDO_PEDIDO]: "Orden en: Gestionar Entrega",
          // [STAGES.PEDIDO_ENTREGADO]:  "Pedido entregado",
          [STAGES.PEDIDO_ENTREGADO]:  "Orden en: Pedidos Entregados",
          // [STAGES.ETIQUETA_GENERADA]: "Atención Entregas: Pedido listo para ser entregado",
          [STAGES.ETIQUETA_GENERADA]: "Orden en: Por Entregar",
        };
        const bodies = {
          [STAGES.PAGO_VERIFICADO]:   `Pedido #${shortId} listo para almacén`,
          // [STAGES.PREPARANDO_PEDIDO]: `Pedido #${shortId} empacado`,
          [STAGES.PREPARANDO_PEDIDO]: `Pedido #${shortId} - Cliente ${displayName}`,
          // [STAGES.PEDIDO_ENTREGADO]:  `Pedido #${shortId} marcado como entregado`,
          [STAGES.PEDIDO_ENTREGADO]:  `Pedido #${shortId} - Cliente ${displayName}`,
          // [STAGES.ETIQUETA_GENERADA]: `Pedido #${shortId} etiquetado`,
          [STAGES.ETIQUETA_GENERADA]: `Pedido #${shortId} - Cliente ${displayName}`,

        };

        for (const stage of uniqueStages) {
          await notifyStage(stage, titles[stage], bodies[stage], {
            orderId: String(updated._id),
            stage,
            email: userEmail,
            clientName: displayName,           // NEW
            orderStatus: updated.orderStatus || "",
            trackingNumber: updated.trackingNumber || "",
            deepLink: "https://gisconnect-web.onrender.com/adminHome",
          });
        }
      }
    } catch (notifyErr) {
      console.error("PATCH /orders/:orderId notify error:", notifyErr);
    }
    // ---------- End notifications ----------

    res.json({ data: updated, message: "Order updated" });
  } catch (err) {
    console.error("PATCH /orders/:orderId error:", err);
    res.status(500).json({ error: "Failed to update order" });
  }
});

// =========================== EVIDENCE (FILES) ===========================

function sendFileFromDoc(res, fileDoc, fallbackName) {
  if (!fileDoc || !fileDoc.data) return res.status(404).send("File not found");
  res.setHeader("Content-Type", fileDoc.mimetype || "application/octet-stream");
  const filename = fileDoc.filename || fallbackName || "evidence.bin";
  res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  return res.send(fileDoc.data);
}

  router.post("/upload-evidence", upload.any(), async (req, res) => {
    const pickFile = () =>
      (req.files || []).find(f =>
        ["evidenceImage","paymentEvidence","evidenceFile"].includes(f.fieldname)
      );
  
    const file = pickFile();
  
    console.log("[ENTER] /upload-evidence", {
      orderId: req.body?.orderId,
      fields: Object.keys(req.body || {}),
      file: file?.originalname,
      fieldname: file?.fieldname,
      mimetype: file?.mimetype,
    });
  
    try {
      const { orderId } = req.body;
      if (!orderId) return res.status(400).json({ message: "Order ID not provided" });
      if (!file) return res.status(400).json({ message: "No file uploaded" });
  
      const order = await newOrderModel.findById(orderId);
      if (!order) return res.status(404).json({ message: "Order not found" });
  
      const hadEvidence = !!(order.evidenceFile && order.evidenceFile.data);
  
      order.evidenceFile = {
        filename: file.originalname,
        mimetype: file.mimetype,
        data: file.buffer,
        uploadedAt: new Date()
      };
  
      await order.save();
  
      if (!hadEvidence) {
        try {
          const shortId = String(order._id || "").slice(-5);
          const userEmail = order.userEmail || order.email || "cliente";
          const displayName = await resolveDisplayNameByEmail(userEmail);

          await notifyStage(
            STAGES.EVIDENCIA_DE_PAGO,
            // "Evidencia de pago recibida",
            "Orden en: Pedidos Nuevos",
            `Pedido #${shortId} — Cliente: ${displayName}`,
            {
              orderId: String(order._id),
              stage: STAGES.EVIDENCIA_DE_PAGO,
              email: userEmail,
              clientName: displayName,         // NEW
              orderStatus: order.orderStatus || "",
              deepLink: "https://gisconnect-web.onrender.com/adminHome",
            }
          );
        } catch (notifyErr) {
          console.error("notify EVIDENCIA_DE_PAGO error:", notifyErr);
        }
      }
  
      return res.status(200).json({ message: "Evidencia guardada en MongoDB correctamente" });
    } catch (error) {
      console.error("Upload Evidence Error:", error);
      return res.status(500).json({ message: "Internal Server Error" });
    }
  });

// Delete an order
router.delete("/orders/:orderId", async (req, res) => {
  if(!authorizedPayment(req)) return res.sendStatus(403);
  try {
    const { orderId } = req.params;

    // Si tu modelo se llama Order, usa ese. (ajusta el nombre si es OrderModel, orderModel, etc.)
    const deleted = await newOrderModel.findByIdAndDelete(orderId);

    if (!deleted) {
      return res.status(404).json({ message: "Order not found" });
    }

    return res.json({ ok: true, deletedId: deleted._id });
  } catch (error) {
    console.error("Error deleting order:", error);
    return res.status(500).json({ message: "Server error" });
  }
});

const deliveryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

router.post(
  "/orders/:orderId/evidence/delivery",
  deliveryUpload.fields([
    { name: "deliveryImages", maxCount: 3 },
    { name: "deliveryImages[]", maxCount: 3 }, // ✅ handles array-style fieldnames
    { name: "deliveryImage", maxCount: 3 },    // ✅ optional legacy
  ]),
  async (req, res) => {
    try {
      const { orderId } = req.params;

      // ✅ normalize files into a single array
      const files =
        []
          .concat(req.files?.["deliveryImages"] || [])
          .concat(req.files?.["deliveryImages[]"] || [])
          .concat(req.files?.["deliveryImage"] || []);

      console.log("[delivery upload]", {
        contentType: req.headers["content-type"],
        fields: Object.keys(req.body || {}),
        fileFields: Object.keys(req.files || {}),
        fileCount: files.length,
        fileNames: files.map(f => `${f.fieldname}:${f.originalname}`),
      });

      if (!files.length) return res.status(400).json({ error: "No images received." });

      const bad = files.find(f => !(f.mimetype || "").startsWith("image/"));
      if (bad) return res.status(400).json({ error: "Only image files are allowed." });

      const order = await newOrderModel.findById(orderId);
      if (!order) return res.status(404).json({ error: "Order not found" });

      console.log("FILES RAW:", req.files);

      const docs = [];
      for (const f of files) {
        const out = await sharp(f.buffer)
          .rotate()
          .resize({ width: 1600, withoutEnlargement: true })
          .jpeg({ quality: 75 })
          .toBuffer();

        docs.push({
          filename: (f.originalname || "delivery-evidence").replace(/\.(heic|heif)$/i, ".jpg"),
          mimetype: "image/jpeg",
          data: out,
          uploadedAt: new Date(),
        });
      }

      const totalBytes = docs.reduce((s, d) => s + (d.data?.length || 0), 0);
      if (totalBytes > 14 * 1024 * 1024) {
        return res.status(413).json({ error: "Evidencia demasiado pesada. Sube fotos más ligeras.", totalBytes });
      }

      order.deliveryEvidence = docs;
      await order.save();

      return res.json({ ok: true, count: docs.length, totalBytes });
    } catch (e) {
      console.error("POST /orders/:orderId/evidence/delivery error:", e);
      return res.status(500).json({ error: "Server error", detail: e?.message });
    }
  }
);

router.get("/orders/:orderId/evidence/delivery", async (req, res) => {
  try {
    const order = await newOrderModel
      .findById(req.params.orderId)
      .select({ deliveryEvidence: 1 })
      .lean();

    if (!order) return res.status(404).send("Order not found");
    const first = Array.isArray(order.deliveryEvidence) ? order.deliveryEvidence[0] : null;
    return sendFileFromDoc(res, first, "delivery-1");
  } catch (e) {
    console.error(e);
    res.status(500).send("Server error");
  }
});

router.get("/orders/:orderId/evidence/delivery/:index", async (req, res) => {
  try {
    const order = await newOrderModel
      .findById(req.params.orderId)
      .select({ deliveryEvidence: 1 })
      .lean();

    if (!order) return res.status(404).send("Order not found");

    const idx = Number(req.params.index);
    if (
      !Array.isArray(order.deliveryEvidence) ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx >= order.deliveryEvidence.length
    ) {
      return res.status(404).send("Delivery evidence not found");
    }

    return sendFileFromDoc(res, order.deliveryEvidence[idx], `delivery-${idx + 1}`);
  } catch (e) {
    console.error(e);
    res.status(500).send("Server error");
  }
});

router.get("/orders/:orderId/evidence/packing/:index", async (req, res) => {
  try {
    const order = await newOrderModel
      .findById(req.params.orderId)
      .select({ packingEvidence: 1 })
      .lean();

    if (!order) return res.status(404).send("Order not found");

    const idx = Number(req.params.index);
    if (!Array.isArray(order.packingEvidence) || !Number.isInteger(idx) || idx < 0 || idx >= order.packingEvidence.length) {
      return res.status(404).send("Packing evidence not found");
    }

    return sendFileFromDoc(res, order.packingEvidence[idx], `packing-${idx + 1}`);
  } catch (e) {
    console.error(e);
    res.status(500).send("Server error");
  }
});

router.post("/orders/:orderId/evidence/mark-payment", async (req, res) => {
  try {
    const { orderId } = req.params;
    const { files, s3Url, filename } = req.body || {};

    const order = await newOrderModel.findById(orderId);
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    const incomingFiles = Array.isArray(files)
      ? files
      : s3Url
        ? [{ url: s3Url, filename: filename || "" }]
        : [];

    if (incomingFiles.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "No evidence file URLs received.",
      });
    }

    const cleanFiles = incomingFiles
      .map((f) => ({
        url: String(f.url || "").trim(), // optional now
        key: String(f.key || "").trim(), // 🔥 IMPORTANT
        filename: String(f.filename || "").trim(),
        uploadedAt: new Date(),
      }))
      .filter((f) => f.key || f.url); // ✅ accept either

    if (cleanFiles.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "No valid evidence files (missing key/url).",
      });
    }



    const firstTime = !order.paymentEvidenceMeta?.markedAt;

    order.paymentEvidenceMeta = {
      files: cleanFiles,
      markedAt: order.paymentEvidenceMeta?.markedAt || new Date(),
    };

    await order.save();

    if (firstTime) {
      const shortId = String(order._id || "").slice(-5);
      const userEmail = order.userEmail || order.email || "cliente";
      const displayName = await resolveDisplayNameByEmail(userEmail);

      await notifyStage(
        STAGES.EVIDENCIA_DE_PAGO,
        "Orden en: Pedidos Nuevos",
        `Pedido #${shortId} — Cliente: ${displayName}`,
        {
          orderId: String(order._id),
          stage: STAGES.EVIDENCIA_DE_PAGO,
          email: userEmail,
          clientName: displayName,
          orderStatus: order.orderStatus || "",
          deepLink: "https://gisconnect-web.onrender.com/adminHome",
        }
      );
    }

    return res.json({
      ok: true,
      notified: firstTime,
      firstTime,
      files: cleanFiles,
    });
  } catch (e) {
    console.error("mark-payment error:", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});


// =========================== SHIPPING & BILLING ADDRESSES ===========================

router.post("/shipping-address", async (req, res) => {
  const { userEmail, ...addressData } = req.body;
  if (!userEmail) return res.status(400).json({ message: "Email is required" });
  try {
    const newAddress = new ShippingAddress({ userEmail, ...addressData });
    await newAddress.save();
    res.status(201).json({ message: "Address saved" });
  } catch (err) {
    console.error("Save address error:", err);
    res.status(500).json({ message: "Error saving address" });
  }
});

router.get('/shipping-address/:email', async (req, res) => {
  try {
    const email = String(req.params.email || "").trim().toLowerCase();
    const limit = parseLimit(req.query.limit, 50, 200);

    const addresses = await ShippingAddress
      .find({ userEmail: email })
      .sort({ _id: -1 })
      .limit(limit)
      .lean();

    res.json(Array.isArray(addresses) ? addresses : []);
  } catch (error) {
    console.error("Error fetching shipping addresses:", error);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch('/shipping-address/:id', async (req,res) => {
  const { id } = req.params;
  try {
    const updated = await ShippingAddress.findByIdAndUpdate(id, { $set: req.body }, { new: true, runValidators: true });
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json(updated);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.delete('/shipping-address/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const del = await ShippingAddress.findByIdAndDelete(id);
    if (!del) return res.status(404).json({ error: 'Address not found' });
    res.json({ message: 'Address deleted' });
  } catch (err) {
    console.error('DELETE /shipping-address/:id error:', err);
    res.status(500).json({ error: 'Failed to delete address' });
  }
});

router.post("/billing-address", async (req, res) => {
  const { userEmail, ...addressData } = req.body;
  if (!userEmail) return res.status(400).json({ message: "Email is required" });
  try {
    const newAddress = new BillingAddress({ userEmail, ...addressData });
    await newAddress.save();
    res.status(201).json({ message: "Address saved" });
  } catch (err) {
    console.error("Save address error:", err);
    res.status(500).json({ message: "Error saving address" });
  }
});

router.get('/billing-address/:email', async (req, res) => {
  try {
    const email = String(req.params.email || "").trim().toLowerCase();
    const limit = parseLimit(req.query.limit, 50, 200);

    const addresses = await BillingAddress
      .find({ userEmail: email })
      .sort({ _id: -1 })
      .limit(limit)
      .lean();

    res.json(Array.isArray(addresses) ? addresses : []);
  } catch (error) {
    console.error("Error fetching billing addresses:", error);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/by-email", async (req, res) => {
  try {
    const email = String(req.query.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ message: "email is required" });

    const doc = await BillingAddress.findOne({ userEmail: email });
    if (!doc) return res.status(404).json({ message: "No billing address found" });

    return res.json(doc);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ message: "Server error" });
  }
});

router.patch('/billing-address/:id', async (req,res) => {
  const { id } = req.params;
  try {
    const updated = await BillingAddress.findByIdAndUpdate(id, { $set: req.body }, { new: true, runValidators: true });
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json(updated);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.delete('/billing-address/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const del = await BillingAddress.findByIdAndDelete(id);
    if (!del) return res.status(404).json({ error: 'Address not found' });
    res.json({ message: 'Address deleted' });
  } catch (err) {
    console.error('DELETE /billing-address/:id error:', err);
    res.status(500).json({ error: 'Failed to delete address' });
  }
});

// =========================== PDF QUOTES ===========================

router.options("/save-pdf", cors());

router.post("/save-pdf", cors(), upload.single("pdf"), async (req, res) => {
  try {
    res.set({
      "Cache-Control": "no-store",
      "Access-Control-Expose-Headers": "Content-Type, Content-Length",
    });

    if (!req.file) return res.status(400).json({ ok: false, error: 'No file uploaded under field "pdf".' });

    const { originalname = "document.pdf", mimetype = "", buffer } = req.file;

    let metadata = {};
    if (typeof req.body?.metadata === "string" && req.body.metadata.trim()) {
      try { metadata = JSON.parse(req.body.metadata); }
      catch { return res.status(400).json({ ok: false, error: "Invalid JSON in metadata." }); }
    }

    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
      return res.status(400).json({ ok: false, error: "Empty or invalid file buffer." });
    }

    const doc = new PdfQuote({
      filename: originalname,
      contentType: mimetype || "application/pdf",
      pdfBuffer: buffer,
      metadata: metadata || {},
      createdAt: new Date(),
    });

    await doc.save();

    return res.status(200).json({
      ok: true,
      message: "PDF saved to MongoDB successfully",
      id: doc._id,
      filename: originalname,
      bytes: buffer.length,
    });
  } catch (err) {
    console.error("Error saving PDF:", err);
    return res.status(500).json({ ok: false, error: "Failed to save PDF" });
  }
});

router.get('/pdfquotes', async (req, res) => {
  try {
    const { since } = req.query;
    const limit = parseLimit(req.query.limit, 50, 200);

    const find = {};
    if (since) {
      const d = new Date(since);
      if (!isNaN(+d)) find.createdAt = { $gte: d };
    }

    const docs = await PdfQuote.find(find)
      .select('_id filename contentType createdAt metadata')
      .sort({ _id: -1 })
      .limit(limit)
      .lean();

    res.json(Array.isArray(docs) ? docs : []);
  } catch (e) {
    console.error('GET /pdfquotes error:', e);
    res.status(500).json({ error: 'Failed to list quotes' });
  }
});


router.get('/pdfquotes/:id', async (req, res) => {
  try {
    const doc = await PdfQuote.findById(req.params.id)
      .select('_id filename contentType createdAt metadata');
    if (!doc) return res.status(404).json({ error: 'Quote not found' });
    res.json(doc);
  } catch (e) {
    console.error('GET /pdfquotes/:id error:', e);
    res.status(500).json({ error: 'Failed to fetch quote' });
  }
});

router.get('/pdfquotes/:id/file', async (req, res) => {
  try {
    const doc = await PdfQuote.findById(req.params.id).select('filename contentType pdfBuffer');
    if (!doc) return res.status(404).json({ error: 'Quote not found' });
    if (!doc.pdfBuffer) return res.status(404).json({ error: 'PDF data not found' });

    res.setHeader('Content-Disposition', `inline; filename="${doc.filename || 'quote.pdf'}"`);
    res.setHeader('Content-Type', doc.contentType || 'application/pdf');
    res.send(doc.pdfBuffer);
  } catch (e) {
    console.error('GET /pdfquotes/:id/file error:', e);
    res.status(500).json({ error: 'Failed to stream PDF' });
  }
});


router.get("/fx/usd-dof", async (req, res) => {
  try {
    const token = process.env.BANXICO_TOKEN;
    if (!token) return res.status(500).json({ error: "Missing BANXICO_TOKEN" });

    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - 10);

    const url = `https://www.banxico.org.mx/SieAPIRest/service/v1/series/SF43718/datos/${fmt(start)}/${fmt(today)}?token=${token}`;

    const { data } = await axios.get(url, { headers: { Accept: "application/json" } });

    const datos = data?.bmx?.series?.[0]?.datos || [];
    if (!datos.length) return res.status(502).json({ error: "No data returned by Banxico." });

    const parsed = datos
      .map((r) => {
        const [dd, mm, yyyy] = r.fecha.split("/");
        return { date: new Date(`${yyyy}-${mm}-${dd}T00:00:00-06:00`), value: r.dato };
      })
      .filter((r) => r.value && !isNaN(Number(r.value)) && r.date < today)
      .sort((a, b) => a.date - b.date);

    if (!parsed.length) return res.status(404).json({ error: "No prior business-day FIX found." });

    const dof = parsed[parsed.length - 1];
    return res.json({
      rate: Number(dof.value),
      date: dof.date.toISOString().slice(0, 10),
      source: "DOF (FIX publicado en DOF el día hábil siguiente)",
      series: "SF43718",
    });
  } catch (err) {
    console.error("Banxico DOF error:", err?.response?.data || err.message);
    return res.status(500).json({ error: "Failed to fetch DOF rate." });
  }
});

router.use("/admin/notifications", require("./notificationCenter"));

function isExpired(doc) {
  if (!doc?.packing?.claimedAt || !doc?.packing?.leaseMs) return true;
  return (Date.now() - new Date(doc.packing.claimedAt).getTime()) > doc.packing.leaseMs;
}

router.post("/orders/:id/claim-pack", async (req, res) => {
  try {
    const { id } = req.params;
    const packer = String(req.body?.packer || "").trim();
    if (!packer) return res.status(400).json({ ok:false, error: "packer is required" });

    const order = await newOrderModel
      .findById(id)
      .select({ orderStatus: 1, packing: 1 })
      .lean();

    if (!order) return res.status(404).json({ ok:false, error: "Order not found" });
    if ((order.orderStatus || "").toLowerCase() !== "pago verificado") {
      return res.status(409).json({ ok:false, error: "Order is not in 'Pago Verificado' state" });
    }

    if (order.packing?.status === "in_progress" && !isExpired(order)) {
      return res.status(409).json({ 
        ok:false, 
        error: `Order siendo preparada por ${order.packing?.claimedBy || "another packer"}` 
      });
    }

    const expiryCutoff = new Date(Date.now() - (order.packing?.leaseMs || 30*60*1000));
    const filter = {
      _id: id,
      $or: [
        { "packing.status": { $ne: "in_progress" } },
        { "packing.claimedAt": { $exists: false } },
        { "packing.claimedAt": { $lt: expiryCutoff } }
      ]
    };

    const update = {
      $set: { 
        "packing.status": "in_progress",
        "packing.claimedBy": packer,
        "packing.claimedAt": new Date(),
      }
    };

    const claimed = await newOrderModel.findOneAndUpdate(filter, update, { new: true });
    if (!claimed) {
      return res.status(409).json({ ok:false, error: "Another packer just took this order. Refresh." });
    }

    res.json({ ok:true, order: claimed });
  } catch (e) {
    console.error("claim-pack error:", e);
    res.status(500).json({ ok:false, error: "Failed to claim order" });
  }
});

router.post("/orders/:id/release-pack", async (req, res) => {
  try {
    const { id } = req.params;
    const packer = String(req.body?.packer || "").trim();
    if (!packer) return res.status(400).json({ ok:false, error: "packer is required" });

    const filter = { 
      _id: id, 
      "packing.status": "in_progress", 
      "packing.claimedBy": packer 
    };
    const update = {
      $set: { "packing.status": "waiting" },
      $unset: { "packing.claimedBy": "", "packing.claimedAt": "" }
    };
    const released = await newOrderModel.findOneAndUpdate(filter, update, { new: true });
    if (!released) {
      return res.status(409).json({ ok:false, error: "Not holder or order not in progress" });
    }
    res.json({ ok:true, order: released });
  } catch (e) {
    console.error("release-pack error:", e);
    res.status(500).json({ ok:false, error: "Failed to release order" });
  }
});

router.post("/orders/:id/mark-ready", async (req, res) => {
  try {
    const { id } = req.params;
    const packer = String(req.body?.packer || "").trim();

    if (!packer) {
      return res.status(400).json({
        ok: false,
        error: "packer is required",
      });
    }

    const currentOrder = await newOrderModel
      .findById(id)
      .select({
        _id: 1,
        userEmail: 1,
        orderStatus: 1,
        trackingNumber: 1,
        shippingInfo: 1,
        pickupDetails: 1,
        packing: 1,
      })
      .lean();

    if (!currentOrder) {
      return res.status(404).json({
        ok: false,
        error: "Order not found",
      });
    }

    const currentStatus = String(
      currentOrder.orderStatus || ""
    )
      .trim()
      .toLowerCase();

    const allowedStatus =
      currentStatus === "pago verificado" ||
      currentStatus === "preparando pedido";

    if (!allowedStatus) {
      return res.status(409).json({
        ok: false,
        error: `El pedido no puede finalizar empaque desde el estado "${currentOrder.orderStatus || "sin estado"}".`,
      });
    }

    const shippingInfo = currentOrder.shippingInfo;

    const isPickup =
      (
        typeof shippingInfo === "string" &&
        shippingInfo.trim().toLowerCase() === "recoger en matriz"
      ) ||
      !!(
        shippingInfo &&
        typeof shippingInfo === "object" &&
        (
          shippingInfo.pickup === true ||
          shippingInfo.method === "pickup"
        )
      );

    const trackingNumber = String(
      currentOrder.trackingNumber || ""
    ).trim();

    if (!isPickup && !trackingNumber) {
      return res.status(409).json({
        ok: false,
        error:
          "No se puede finalizar el empaque porque la etiqueta todavía no ha sido generada.",
      });
    }

    const claimedBy = String(
      currentOrder?.packing?.claimedBy || ""
    ).trim();

    if (
      currentOrder?.packing?.status === "in_progress" &&
      claimedBy &&
      claimedBy !== packer
    ) {
      return res.status(409).json({
        ok: false,
        error: `El pedido está siendo preparado por ${claimedBy}.`,
      });
    }

    const updated = await newOrderModel
      .findOneAndUpdate(
        {
          _id: id,
          orderStatus: currentOrder.orderStatus,
        },
        {
          $set: {
            orderStatus: "Etiqueta Generada",
            packerName: packer,

            "packing.status": "ready",
            "packing.claimedBy": packer,
            "packing.claimedAt": new Date(),
          },
        },
        {
          new: true,
        }
      )
      .select({
        _id: 1,
        userEmail: 1,
        orderStatus: 1,
        trackingNumber: 1,
        packerName: 1,
        packing: 1,
        updatedAt: 1,
      })
      .lean();

    if (!updated) {
      return res.status(409).json({
        ok: false,
        error:
          "El pedido cambió mientras se procesaba. Actualiza la pantalla e intenta nuevamente.",
      });
    }

    try {
      const shortId = String(updated._id).slice(-5);
      const userEmail =
        updated.userEmail ||
        currentOrder.userEmail ||
        "cliente";

      const displayName = await resolveDisplayNameByEmail(
        userEmail
      );

      await notifyStage(
        STAGES.ETIQUETA_GENERADA,
        "Orden en: Por Entregar",
        `Pedido #${shortId} - Cliente ${displayName}`,
        {
          orderId: String(updated._id),
          stage: STAGES.ETIQUETA_GENERADA,
          email: userEmail,
          clientName: displayName,
          orderStatus: updated.orderStatus,
          trackingNumber: updated.trackingNumber || "",
          deepLink:
            "https://gisconnect-web.onrender.com/adminHome",
        }
      );
    } catch (notificationError) {

      console.error(
        "POST /orders/:id/mark-ready notification error:",
        notificationError
      );
    }

    return res.status(200).json({
      ok: true,
      order: updated,
      message:
        "Pedido empacado, etiquetado y enviado a Por Entregar.",
    });
  } catch (error) {
    console.error("mark-ready error:", error);

    return res.status(500).json({
      ok: false,
      error: "Failed to mark order as ready",
    });
  }
});

router.post("/orders/:id/claim-delivery", async (req, res) => {
  try {
    const { id } = req.params;
    const { deliverer } = req.body || {};
    if (!deliverer) return res.status(400).json({ error: "Missing deliverer" });

    const now = new Date();
    const updated = await newOrderModel.findOneAndUpdate(
      {
        _id: id,
        $or: [
          { "deliveryWork.status": { $ne: "in_progress" } },
          { "deliveryWork.claimedBy": deliverer }
        ],
      },
      {
        $set: {
          "deliveryWork.status": "in_progress",
          "deliveryWork.claimedBy": deliverer,
          "deliveryWork.claimedAt": now,
        },
      },
      { new: true }
    );

    if (updated) {
      return res.json({ ok: true, order: updated });
    }

    const current = await newOrderModel.findById(id).select("deliveryWork").lean();
    const holder = current?.deliveryWork?.claimedBy || "otro encargado";
    return res.status(409).json({ error: `Este pedido está siendo entregado por ${holder}.` });
  } catch (e) {
    console.error("claim-delivery error:", e);
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/orders/:id/release-delivery", async (req, res) => {
  try {
    const { id } = req.params;
    const { deliverer } = req.body || {};

    const updated = await newOrderModel.findOneAndUpdate(
      {
        _id: id,
        "deliveryWork.status": "in_progress",
        "deliveryWork.claimedBy": deliverer, // only holder can release
      },
      {
        $set: {
          "deliveryWork.status": "waiting",
          "deliveryWork.claimedBy": "",
          "deliveryWork.claimedAt": null,
        },
      },
      { new: true }
    );

    if (!updated) {
      const current = await newOrderModel.findById(id).select("deliveryWork").lean();
      if (!current) return res.status(404).json({ error: "Order not found" });
      return res.status(403).json({ error: "Solo quien tomó el pedido puede liberarlo." });
    }

    return res.json({ ok: true, order: updated });
  } catch (e) {
    console.error("release-delivery error:", e);
    return res.status(500).json({ error: "Server error" });
  }
});

// apr06
router.post("/download-product-docs", async (req, res) => {
  try {
    const { files } = req.body;

    if (!files || !files.length) {
      return res.status(400).json({ error: "No files provided" });
    }

    const zip = new JSZip();

    // apr07
    for (const file of files) {
      try {
        const driveUrl = `https://drive.google.com/uc?export=download&id=${file.fileId}`;
    
        console.log("📥 Fetching:", driveUrl);
    
        const response = await axios.get(driveUrl, {
          responseType: "arraybuffer",
        });
    
        zip.file(file.name, response.data);
    
      } catch (err) {
        console.warn("❌ Failed file:", file.fileId);
      }
    }
    // apr07
    const content = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 5 },
    });
    
    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": "attachment; filename=documentos.zip",
      "Content-Length": content.length,
    });
    
    res.end(content);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error generating ZIP" });
  }
});


router.get("/proxy-download", async (req, res) => {
  try {
    const { fileId, name } = req.query;

    if (!fileId) {
      return res.status(400).send("Missing fileId");
    }

    const driveUrl = `https://drive.google.com/uc?id=${fileId}&export=download&confirm=t`;
    console.log("📥 Fetching:", driveUrl);

    const response = await axios.get(driveUrl, {
      responseType: "stream",
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${name || "file.pdf"}"`
    );

    response.data.pipe(res);

  } catch (err) {
    console.error("❌ proxy-download error:", err.message);
    res.status(500).send("Download error");
  }
});
// apr06

router.post(
  "/orders/:orderId/evidence/payment/upload",
  (req, res, next) => {
    console.log("🔥 ROUTE HIT /evidence/payment");

    multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 5 } }).array("paymentImages", 5)(req, res, (err) => {
      if (err) {
        console.error("MULTER PAYMENT ERROR:", err);
        return res.status(400).json({
          ok: false,
          error: err.message || "Multer upload error",
          code: err.code || null,
        });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const { orderId } = req.params;

      console.log("FILES RECEIVED:", req.files);

      if (!req.files || req.files.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "No files received",
        });
      }

      const order = await newOrderModel.findById(orderId);
      if (!order) {
        return res.status(404).json({
          ok: false,
          error: "Order not found",
        });
      }

      if (req.files.some(f => !f.mimetype.startsWith("image/") && f.mimetype !== "application/pdf")) return res.status(400).json({ok:false,error:"Formato no permitido"});
      if (req.files.reduce((sum, f) => sum + f.size, 0) > 10 * 1024 * 1024) return res.status(400).json({ok:false,error:"El total de archivos no debe superar 10 MB"});
      const files = req.files.map((f) => ({
        filename: f.originalname,
        mimetype: f.mimetype,
        data: f.buffer,
        uploadedAt: new Date(),
      }));

      order.paymentEvidence = files;
      await order.save();

      return res.json({ ok: true });
    } catch (err) {
      console.error("UPLOAD ERROR:", err);
      return res.status(500).json({
        ok: false,
        error: err.message,
      });
    }
  }
);

router.get("/orders/:id/evidence/payment", async (req, res) => {
  try {
    const order = await newOrderModel.findById(req.params.id);

    if (!order) return res.status(404).send("Order not found");

    const files = order.paymentEvidence;

    if (!files || !Array.isArray(files) || files.length === 0) {
      return res.status(404).send("No evidence");
    }

    // 👉 return FIRST image (for now)
    const file = files[0];

    const buffer = Buffer.from(file.data, "base64");

    res.set("Content-Type", file.mimetype || "image/jpeg");
    res.send(buffer);

  } catch (err) {
    console.error("Error fetching payment evidence:", err);
    res.status(500).send("Server error");
  }
});

router.get("/orders/:id/evidence/payment/:idx", async (req, res) => {
  try {
    const order = await newOrderModel.findById(req.params.id);

    if (!order) return res.status(404).send("Order not found");

    const files = order.paymentEvidence;

    if (!files || !files[req.params.idx]) {
      return res.status(404).send("File not found");
    }

    const file = files[req.params.idx];
    const buffer = Buffer.from(file.data, "base64");

    res.set("Content-Type", file.mimetype || "image/jpeg");
    res.send(buffer);

  } catch (err) {
    res.status(500).send("Server error");
  }
});


router.use(require("./customerPrograms").router);
module.exports = router;