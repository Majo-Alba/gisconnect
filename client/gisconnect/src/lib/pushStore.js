
// client/gisconnect/src/lib/pushStore.js
// Tiny IndexedDB key/value store shared by the page AND the service worker.
// (localStorage is not available inside a service worker, which is why the device
// credentials live here: the SW needs them to re-register after pushsubscriptionchange.)
const DB_NAME = 'gis-push';
const STORE = 'kv';
const KEY = 'device';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** { installationId, deviceId, deviceSecret, publicKey, api, email, endpoint, syncedAt, tokenTag } */
export async function getDevice() {
  try { return (await tx('readonly', (s) => s.get(KEY))) || null; } catch { return null; }
}

export async function saveDevice(value) {
  try { await tx('readwrite', (s) => s.put(value, KEY)); } catch { /* storage unavailable */ }
}

export async function clearDevice() {
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* ignore */ }
}

/** base64url VAPID key -> Uint8Array */
export function keyBytes(b64) {
  const s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
  const padded = s.padEnd(Math.ceil(s.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

/** Compare an ArrayBuffer/Uint8Array key with a base64url key. */
export function sameKey(buffer, b64) {
  if (!buffer || !b64) return false;
  const a = new Uint8Array(buffer);
  const b = keyBytes(b64);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}