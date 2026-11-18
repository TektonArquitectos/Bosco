/* Club Bosco — avisos al celular (Web Push).
   No hace falta configurar nada: la primera vez se generan las llaves VAPID y se guardan en el almacén
   PRIVADO del Club (club/vapid.json). Si algún día quieres fijarlas, pon VAPID_PUBLIC_KEY y
   VAPID_PRIVATE_KEY en Vercel y se usan esas.

   Funciona en Android (Chrome, Edge, Firefox, Samsung) y en computadoras. En iPhone (iOS 16.4 o más) solo
   cuando el cliente agregó la tarjeta a su pantalla de inicio: así lo exige Apple. Además de push, cada
   aviso queda guardado en la tarjeta, así que quien no los activó igual lo ve al abrir el menú. */
import { getJSON, putJSON } from './_club.js';

let wp = null;
async function lib() { if (!wp) wp = (await import('web-push')).default; return wp; }

const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:club@boscocoffee.mx';
let keys = null;
export async function vapid() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return keys;
  }
  const r = await getJSON('club/vapid.json');
  if (r && r.data && r.data.publicKey && r.data.privateKey) { keys = r.data; return keys; }
  const fresh = (await lib()).generateVAPIDKeys();
  /* sin ifMatch sobre un archivo que no existe: si dos funciones las crean a la vez, gana una y la otra
     relee; las suscripciones se hacen con la llave pública que se lee después, así que no se cruzan */
  await putJSON('club/vapid.json', { ...fresh, at: new Date().toISOString() });
  const again = await getJSON('club/vapid.json');
  keys = (again && again.data && again.data.publicKey) ? again.data : fresh;
  return keys;
}
export async function publicKey() { try { return (await vapid()).publicKey; } catch { return ''; } }

/* una suscripción válida: endpoint https y las dos llaves del navegador */
export function cleanSub(s) {
  if (!s || typeof s !== 'object') return null;
  const endpoint = String(s.endpoint || '');
  const k = s.keys || {};
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !k.p256dh || !k.auth) return null;
  return { endpoint, keys: { p256dh: String(k.p256dh).slice(0, 200), auth: String(k.auth).slice(0, 100) } };
}

/* Manda los avisos a todos los celulares del socio. Devuelve los endpoints que ya no existen (el cliente
   desinstaló o bloqueó) para quitarlos. Nunca tarda más de ~4 s: la caja no puede quedarse esperando. */
export async function sendPush(subs, notes) {
  if (!subs || !subs.length || !notes || !notes.length) return [];
  const w = await lib();
  const k = await vapid();
  w.setVapidDetails(SUBJECT, k.publicKey, k.privateKey);
  const n = notes[0];   /* uno solo por sello: el más importante */
  const payload = JSON.stringify({ title: n.title, body: n.body, tag: 'club-' + n.kind, url: '/club' });
  const dead = [];
  const jobs = subs.map(s => w.sendNotification(s, payload, { TTL: 86400, urgency: 'normal', timeout: 3500 })
    .catch(e => { if (e && (e.statusCode === 404 || e.statusCode === 410)) dead.push(s.endpoint); }));
  await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 4000))]);
  return dead;
}
