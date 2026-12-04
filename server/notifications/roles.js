

const FULL_ACCESS = new Set([
  "majo_test@gmail.com",
  "ventas@greenimportsol.com",
  "info@greenimportsol.com",
]);

const ADMIN_FACTURAS_Y_LOGISTICA = new Set([
  "majo_test@gmail.com",
  "administracion@greenimportsol.com",
  "administracion2@greenimportsol.com",
]);

const LOGISTICA_Y_ALMACEN = new Set([
  "majo_test@gmail.com",
  "logistica@greenimportsol.com",
  "almacen@greenimportsol.com",
  "almacen2@greenimportsol.com",
  "almacen3@greenimportsol.com",
  // Added Dec/03: listed in LOGISTICA_Y_ALMACEN in generalLogin.jsx but missing here,
  // so this account was refused (403) when registering its device for push.
  "almacen4@greenimportsol.com",
]);

const ALMACEN_LIMITADO = new Set([
  "majo_test@gmail.com",
  // "almacen3@greenimportsol.com",
]);

// Keep the enum exactly as used across the codebase
const STAGES = {
  PEDIDO_REALIZADO: "PEDIDO_REALIZADO",
  EVIDENCIA_DE_PAGO: "EVIDENCIA_DE_PAGO",
  PAGO_VERIFICADO: "PAGO_VERIFICADO",
  PREPARANDO_PEDIDO: "PREPARANDO_PEDIDO",
  ETIQUETA_GENERADA: "ETIQUETA_GENERADA",
  PEDIDO_ENTREGADO: "PEDIDO_ENTREGADO",
};

// Small helper to add a whole set into another
function addAll(targetSet, sourceSet) {
  for (const e of sourceSet) targetSet.add(String(e).trim().toLowerCase());
}

function recipientsForStage(stage) {
  const emails = new Set();
  switch (stage) {
    case "REWARD_REDEEMED":
      addAll(emails, FULL_ACCESS);
      addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
      addAll(emails, LOGISTICA_Y_ALMACEN);
      break;
    case STAGES.PEDIDO_REALIZADO:
      addAll(emails, FULL_ACCESS);
      addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
      break;

    case STAGES.EVIDENCIA_DE_PAGO:
      addAll(emails, FULL_ACCESS);
      addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
      break;

    case STAGES.PAGO_VERIFICADO:
      addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
      addAll(emails, LOGISTICA_Y_ALMACEN);
      addAll(emails, ALMACEN_LIMITADO);
      addAll(emails, FULL_ACCESS);
      break;

    case STAGES.PREPARANDO_PEDIDO:
      addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
      addAll(emails, FULL_ACCESS);
      break;

    case STAGES.ETIQUETA_GENERADA:
      addAll(emails, LOGISTICA_Y_ALMACEN);
      addAll(emails, FULL_ACCESS);
      break;

    case STAGES.PEDIDO_ENTREGADO:
      addAll(emails, FULL_ACCESS);
      break;

    default:
      console.warn(`[recipientsForStage] Unknown stage: "${stage}"`);
      // Optionally default to FULL_ACCESS so nothing is silently dropped:
      // addAll(emails, FULL_ACCESS);
      break;
  }
  return [...emails];
}

// Every account that receives at least one kind of notification. Used to authorise
// device registration in routes/notificationCenter.js.
const ALL_NOTIFICATION_EMAILS = [
  ...new Set(
    [FULL_ACCESS, ADMIN_FACTURAS_Y_LOGISTICA, LOGISTICA_Y_ALMACEN, ALMACEN_LIMITADO]
      .flatMap((s) => [...s])
      .map((e) => String(e).trim().toLowerCase())
  ),
];

const FULL_ACCESS_EMAILS = [...FULL_ACCESS].map((e) => String(e).trim().toLowerCase());

module.exports = { STAGES, recipientsForStage, ALL_NOTIFICATION_EMAILS, FULL_ACCESS_EMAILS };




// ----> LAST FUNCTIONAL DEC03/26 @ 18:24 <----




// const FULL_ACCESS = new Set([
//   "majo_test@gmail.com",
//   "ventas@greenimportsol.com",
//   "info@greenimportsol.com",
// ]);

// const ADMIN_FACTURAS_Y_LOGISTICA = new Set([
//   "majo_test@gmail.com",
//   "administracion@greenimportsol.com",
//   "administracion2@greenimportsol.com",
// ]);

// const LOGISTICA_Y_ALMACEN = new Set([
//   "majo_test@gmail.com",
//   "logistica@greenimportsol.com",
//   "almacen@greenimportsol.com",
//   "almacen2@greenimportsol.com",
//   "almacen3@greenimportsol.com",
// ]);

// const ALMACEN_LIMITADO = new Set([
//   "majo_test@gmail.com",
//   // "almacen3@greenimportsol.com",
// ]);

// // Keep the enum exactly as used across the codebase
// const STAGES = {
//   PEDIDO_REALIZADO: "PEDIDO_REALIZADO",
//   EVIDENCIA_DE_PAGO: "EVIDENCIA_DE_PAGO",
//   PAGO_VERIFICADO: "PAGO_VERIFICADO",
//   PREPARANDO_PEDIDO: "PREPARANDO_PEDIDO",
//   ETIQUETA_GENERADA: "ETIQUETA_GENERADA",
//   PEDIDO_ENTREGADO: "PEDIDO_ENTREGADO",
// };

// // Small helper to add a whole set into another
// function addAll(targetSet, sourceSet) {
//   for (const e of sourceSet) targetSet.add(String(e).trim().toLowerCase());
// }

// function recipientsForStage(stage) {
//   const emails = new Set();
//   switch (stage) {
//     case "REWARD_REDEEMED":
//       addAll(emails, FULL_ACCESS);
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       addAll(emails, LOGISTICA_Y_ALMACEN);
//       break;
//     case STAGES.PEDIDO_REALIZADO:
//       addAll(emails, FULL_ACCESS);
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       break;

//     case STAGES.EVIDENCIA_DE_PAGO:
//       addAll(emails, FULL_ACCESS);
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       break;

//     case STAGES.PAGO_VERIFICADO:
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       addAll(emails, LOGISTICA_Y_ALMACEN);
//       addAll(emails, ALMACEN_LIMITADO);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.PREPARANDO_PEDIDO:
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.ETIQUETA_GENERADA:
//       addAll(emails, LOGISTICA_Y_ALMACEN);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.PEDIDO_ENTREGADO:
//       addAll(emails, FULL_ACCESS);
//       break;

//     default:
//       console.warn(`[recipientsForStage] Unknown stage: "${stage}"`);
//       // Optionally default to FULL_ACCESS so nothing is silently dropped:
//       // addAll(emails, FULL_ACCESS);
//       break;
//   }
//   return [...emails];
// }

// module.exports = { STAGES, recipientsForStage };





// ----> LAST FUNCTIONAL NOV29/26 @ 17:43 <----





// const FULL_ACCESS = new Set([
//   "majo_test@gmail.com",
//   "ventas@greenimportsol.com",
//   "info@greenimportsol.com",
// ]);

// const ADMIN_FACTURAS_Y_LOGISTICA = new Set([
//   "majo_test@gmail.com",
//   "administracion@greenimportsol.com",
//   "administracion2@greenimportsol.com",
// ]);

// const LOGISTICA_Y_ALMACEN = new Set([
//   "majo_test@gmail.com",
//   "logistica@greenimportsol.com",
//   "almacen@greenimportsol.com",
//   "almacen2@greenimportsol.com",
//   "almacen3@greenimportsol.com",
// ]);

// const ALMACEN_LIMITADO = new Set([
//   "majo_test@gmail.com",
//   // "almacen3@greenimportsol.com",
// ]);

// // Keep the enum exactly as used across the codebase
// const STAGES = {
//   PEDIDO_REALIZADO: "PEDIDO_REALIZADO",
//   EVIDENCIA_DE_PAGO: "EVIDENCIA_DE_PAGO",
//   PAGO_VERIFICADO: "PAGO_VERIFICADO",
//   PREPARANDO_PEDIDO: "PREPARANDO_PEDIDO",
//   ETIQUETA_GENERADA: "ETIQUETA_GENERADA",
//   PEDIDO_ENTREGADO: "PEDIDO_ENTREGADO",
// };

// // Small helper to add a whole set into another
// function addAll(targetSet, sourceSet) {
//   for (const e of sourceSet) targetSet.add(String(e).trim().toLowerCase());
// }

// function recipientsForStage(stage) {
//   const emails = new Set();
//   switch (stage) {
//     case STAGES.PEDIDO_REALIZADO:
//       addAll(emails, FULL_ACCESS);
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       break;

//     case STAGES.EVIDENCIA_DE_PAGO:
//       addAll(emails, FULL_ACCESS);
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       break;

//     case STAGES.PAGO_VERIFICADO:
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       addAll(emails, LOGISTICA_Y_ALMACEN);
//       addAll(emails, ALMACEN_LIMITADO);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.PREPARANDO_PEDIDO:
//       addAll(emails, ADMIN_FACTURAS_Y_LOGISTICA);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.ETIQUETA_GENERADA:
//       addAll(emails, LOGISTICA_Y_ALMACEN);
//       addAll(emails, FULL_ACCESS);
//       break;

//     case STAGES.PEDIDO_ENTREGADO:
//       addAll(emails, FULL_ACCESS);
//       break;

//     default:
//       console.warn(`[recipientsForStage] Unknown stage: "${stage}"`);
//       // Optionally default to FULL_ACCESS so nothing is silently dropped:
//       // addAll(emails, FULL_ACCESS);
//       break;
//   }
//   return [...emails];
// }

// module.exports = { STAGES, recipientsForStage };

