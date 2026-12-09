/* Club Bosco — capa de datos.
   Vive en un Blob store APARTE y PRIVADO, porque aquí hay datos personales (nombre, teléfono) y en un
   store público cualquiera con la URL puede leer un archivo. El store del menú sigue siendo el público:
   ahí están el menú y las fotos, que sí deben verse sin autenticación.

   Resolución del store (en este orden):
     1. CLUB_BLOB_STORE_ID / CLUB_BLOB_READ_WRITE_TOKEN   ← el prefijo que documentamos
     2. cualquier otro *_BLOB_STORE_ID distinto al del menú ← segundo store detectado solo
     3. nada → el Club queda apagado y el panel explica qué falta (nunca escribe datos en el público)

   Escrituras: cada socio es su propio archivo, así que dos cajas atendiendo a clientes distintos nunca
   chocan. El único archivo compartido es el directorio de búsqueda, y ése se escribe con ifMatch
   (control de concurrencia optimista) reintentando si alguien más lo tocó primero. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LOCAL = process.env.BOSCO_CLUB_LOCAL_STORE || '';   /* su propia carpeta, aparte de la del menú */
const LOCAL_DIR = LOCAL;

/* ── qué store usar ── */
function envEndingWith(suffix) {
  const hits = Object.keys(process.env).filter(k => k.endsWith(suffix) && process.env[k]);
  return hits.sort((a, b) => a.length - b.length);
}
function resolveStore() {
  if (process.env.CLUB_BLOB_STORE_ID || process.env.CLUB_BLOB_READ_WRITE_TOKEN) {
    return { how: 'CLUB_*', storeId: process.env.CLUB_BLOB_STORE_ID || '', token: process.env.CLUB_BLOB_READ_WRITE_TOKEN || '' };
  }
  /* el store del menú es el que no lleva prefijo; cualquier otro es un segundo store */
  const ids = envEndingWith('BLOB_STORE_ID').filter(k => k !== 'BLOB_STORE_ID');
  const toks = envEndingWith('BLOB_READ_WRITE_TOKEN').filter(k => k !== 'BLOB_READ_WRITE_TOKEN');
  if (ids.length || toks.length) {
    const idVar = ids[0] || '', tokVar = toks[0] || '';
    return { how: idVar || tokVar, storeId: idVar ? process.env[idVar] : '', token: tokVar ? process.env[tokVar] : '' };
  }
  /* Vercel a veces conecta el segundo store con el nombre genérico BLOB_READ_WRITE_TOKEN mientras el menú
     entra con BLOB_STORE_ID (OIDC). Si esa llave es de OTRO store, es la del Club. Aunque se equivocara, todas
     las escrituras del Club piden acceso privado y un store público las rechaza: nunca caen en el del menú. */
  const bareTok = process.env.BLOB_READ_WRITE_TOKEN || '', menuStore = normStore(process.env.BLOB_STORE_ID || '');
  if (bareTok && menuStore && normStore(tokenStore(bareTok)) !== menuStore) {
    return { how: 'BLOB_READ_WRITE_TOKEN (segundo store)', storeId: '', token: bareTok };
  }
  return null;
}
function normStore(s) { return String(s || '').replace(/^store_/, '').toLowerCase(); }
/* de qué store es una llave: vercel_blob_rw_<store>_<secreto>, o un sobre base64 con storeId */
function tokenStore(tok) {
  const p = String(tok).split('_');
  if (p.length >= 4 && p[0] === 'vercel') return p[3];
  try {
    const j = JSON.parse(Buffer.from(String(tok).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return j.storeId || j.store_id || j.s || '';
  } catch { return ''; }
}
const STORE = LOCAL ? { how: 'local', storeId: '', token: '' } : resolveStore();
export const clubStorage = LOCAL ? 'local' : (STORE ? 'blob' : 'none');
export const clubReady = clubStorage !== 'none';
export function clubEnvReport() {
  return {
    storage: clubStorage,
    resolvedFrom: STORE ? STORE.how : '',
    candidateVars: Object.keys(process.env).filter(k => /BLOB_(STORE_ID|READ_WRITE_TOKEN)$/.test(k)).sort()
  };
}
function creds() {
  const c = { access: 'private' };
  if (STORE && STORE.token) c.token = STORE.token;
  if (STORE && STORE.storeId) c.storeId = STORE.storeId;
  return c;
}

/* ── llaves y firmas ── */
/* La llave de firma no puede depender de la contraseña del admin (si la cambian, se invalidaría todo).
   Se deriva del store privado, que vive exactamente lo que viven los datos. */
const SIGN_KEY = process.env.CLUB_SECRET
  || ((STORE && (STORE.token || STORE.storeId)) ? 'club:' + (STORE.token || STORE.storeId) : 'club:local-dev');
function hmac(s) { return crypto.createHmac('sha256', SIGN_KEY).update(String(s)).digest('base64url'); }
export const clubSign = hmac;
function sha(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
export function randomSecret(n = 24) { return crypto.randomBytes(n).toString('base64url'); }

/* PIN de empleado: scrypt con sal, nunca en claro */
export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return 's1$' + salt + '$' + crypto.scryptSync(String(pin), salt, 32).toString('hex');
}
export function checkPin(pin, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 3 || p[0] !== 's1') return false;
  try { return same(crypto.scryptSync(String(pin), p[1], 32).toString('hex'), p[2]); } catch { return false; }
}

/* ── almacenamiento ── */
let sdk = null;
async function blob() { if (!sdk) sdk = await import('@vercel/blob'); return sdk; }
const localPath = key => path.join(LOCAL_DIR, key.replace(/[^\w./-]/g, '_'));   /* key ya trae 'club/' */

export async function getJSON(key) {
  if (clubStorage === 'none') return null;
  if (clubStorage === 'local') {
    try { const text = fs.readFileSync(localPath(key), 'utf8'); return { data: JSON.parse(text), etag: sha(text) }; }
    catch { return null; }
  }
  const { get } = await blob();
  try {
    /* Sin compresión: cuando un archivo pasa de ~1 KB el servidor lo manda comprimido y su ETag llega «débil»
       (W/"…"), que ya no coincide al escribir con ifMatch. Por eso el directorio dejó de actualizarse al llegar
       a 8 socios (cada alta fallaba al anotarse y el cliente se registraba otra vez). */
    const r = await get(key, { ...creds(), useCache: false, headers: { 'accept-encoding': 'identity' }, abortSignal: AbortSignal.timeout(10000) });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    const text = await new Response(r.stream).text();
    return { data: JSON.parse(text), etag: String((r.blob && r.blob.etag) || '').replace(/^W\//, '') };
  } catch (e) {
    if (/not ?found|404/i.test(e && e.message || '')) return null;
    throw e;
  }
}
export async function putJSON(key, obj, ifMatch) {
  if (clubStorage === 'none') throw new Error('club-sin-almacenamiento');
  const body = JSON.stringify(obj);
  if (clubStorage === 'local') {
    fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
    /* mismo contrato que Blob: si alguien escribió entre la lectura y esta escritura, falla y se reintenta */
    if (ifMatch) {
      let cur = '';
      try { cur = sha(fs.readFileSync(localPath(key), 'utf8')); } catch { /* no existía */ }
      if (cur !== ifMatch) throw new Error('precondition failed');
    }
    fs.writeFileSync(localPath(key), body);
    return;
  }
  const { put } = await blob();
  const opt = { ...creds(), addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60, abortSignal: AbortSignal.timeout(20000) };
  if (ifMatch) opt.ifMatch = ifMatch;
  await put(key, body, opt);
}
/* Crea un archivo SOLO si no existe (atómico en Blob y en local). true = lo creó; false = ya existía.
   Es lo que garantiza «un celular = una tarjeta» aunque lleguen dos altas al mismo tiempo. */
export async function putNew(key, obj) {
  if (clubStorage === 'none') throw new Error('club-sin-almacenamiento');
  const body = JSON.stringify(obj);
  if (clubStorage === 'local') {
    fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
    try { fs.writeFileSync(localPath(key), body, { flag: 'wx' }); return true; }
    catch (e) { if (e && e.code === 'EEXIST') return false; throw e; }
  }
  const { put } = await blob();
  try {
    await put(key, body, { ...creds(), addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', cacheControlMaxAge: 60, abortSignal: AbortSignal.timeout(20000) });
    return true;
  } catch (e) {
    if (/exist/i.test((e && e.message) || '')) return false;
    if (await getJSON(key).catch(() => null)) return false;   /* otro error, pero el archivo ya está: alguien lo ganó */
    throw e;
  }
}
export async function delKey(key) {
  if (clubStorage === 'local') { try { fs.unlinkSync(localPath(key)); } catch { /* ya no estaba */ } return; }
  if (clubStorage === 'none') return;
  const { del } = await blob();
  try { await del(key, creds()); } catch { /* ya no estaba */ }
}
export async function listKeys(prefix) {
  if (clubStorage === 'local') {
    const out = [];
    const walk = (rel) => {
      let names = [];
      try { names = fs.readdirSync(path.join(LOCAL_DIR, rel)); } catch { return; }
      names.sort().forEach(f => {
        const k = rel + f;
        if (fs.statSync(path.join(LOCAL_DIR, k)).isDirectory()) walk(k + '/'); else out.push({ key: k });
      });
    };
    walk(prefix);
    return out;
  }
  if (clubStorage === 'none') return [];
  const { list } = await blob();
  const out = [];
  let cursor;
  do {
    const r = await list({ ...creds(), prefix, limit: 1000, cursor, abortSignal: AbortSignal.timeout(20000) });
    (r.blobs || []).forEach(b => out.push({ key: b.pathname, size: b.size, at: b.uploadedAt }));
    cursor = r.hasMore ? r.cursor : null;
  } while (cursor && out.length < 5000);
  return out;
}
export function isConflict(e) { return /precondition|ifmatch|412|conflict|etag mismatch/i.test((e && (e.name + ' ' + e.message)) || ''); }

/* ── bitácora del Club: lo que pasó y quién lo hizo ──
   Cada evento es su propio archivo (club/ev/AAAA-MM-DD/...): nunca chocan dos escrituras y nunca se pierde uno.
   Los sellos, altas y canjes ya viven en el historial de cada tarjeta; aquí va lo que no tiene tarjeta donde
   guardarse: cambios del panel, tarjetas borradas o unidas, y fallas al registrarse. */
export function mxDay(t) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t || Date.now()));
}
export async function logEvent(type, data) {
  try {
    const now = Date.now();
    await putJSON('club/ev/' + mxDay(now) + '/' + now + '-' + crypto.randomBytes(3).toString('hex') + '.json', { t: new Date(now).toISOString(), type, ...data });
  } catch (e) { console.error('club log', type, e && e.message); }
}
export async function readEvents(days) {
  const from = mxDay(Date.now() - (days - 1) * 864e5);
  const keys = (await listKeys('club/ev/')).filter(k => {
    const day = (k.key.split('/')[2] || '');
    return day >= from;
  }).slice(-600);
  const out = [];
  for (let i = 0; i < keys.length; i += 16) {
    const chunk = await Promise.all(keys.slice(i, i + 16).map(k => getJSON(k.key).catch(() => null)));
    chunk.forEach(r => { if (r && r.data) out.push(r.data); });
  }
  return out;
}

/* ── configuración ── */
export const DEFAULT_CONFIG = {
  v: 1,
  cardTitle: 'Club Bosco',
  cardLine: 'Tu café de siempre, premiado.',
  stampsPerVisit: 1,
  petBonus: 1,              /* sellos extra por venir con su perrito */
  welcomeStamps: 1,         /* regalo de bienvenida al registrarse */
  cooldownMin: 90,          /* minutos mínimos entre sellos del mismo socio */
  askPhone: true,
  rewards: [
    { id: 'bebida', name: 'Bebida de especialidad gratis', points: 10, kind: 'drink', active: true },
    { id: 'perrito', name: 'Premio para tu perrito', points: 4, kind: 'pet', active: true }
  ],
  privacy: 'Bosco Coffee House usa tu nombre y, si lo das, tu teléfono únicamente para identificar tu tarjeta de puntos y recuperarla si cambias de celular. No compartimos tus datos con nadie. Puedes pedir que borremos tu tarjeta en el mostrador cuando quieras.'
};
/* La configuración casi nunca cambia y se lee en cada visita al menú: se guarda 2 min en la memoria de la
   función para no gastar una lectura de Blob por visita (el plan tiene un tope de lecturas al mes). */
let cfgMemo = null;
export async function getConfig() {
  if (cfgMemo && Date.now() - cfgMemo.at < 120000) return { ...cfgMemo.cfg };
  const r = await getJSON('club/config.json');
  const cfg = { ...DEFAULT_CONFIG, ...(r && r.data ? r.data : {}) };
  cfgMemo = { at: Date.now(), cfg };
  return { ...cfg };
}
export async function saveConfig(cfg) { await putJSON('club/config.json', cfg); cfgMemo = null; }
export function publicConfig(cfg) {
  return {
    cardTitle: cfg.cardTitle, cardLine: cfg.cardLine, askPhone: !!cfg.askPhone, privacy: cfg.privacy,
    petBonus: cfg.petBonus, welcomeStamps: cfg.welcomeStamps,
    rewards: (cfg.rewards || []).filter(r => r.active).map(r => ({ id: r.id, name: r.name, points: r.points, kind: r.kind }))
  };
}

/* ── empleados ── */
export async function getStaff() {
  const r = await getJSON('club/staff.json');
  return (r && r.data && Array.isArray(r.data.employees)) ? r.data : { employees: [] };
}
export async function saveStaff(s) { await putJSON('club/staff.json', s); }

/* ── socios ── */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   /* sin 0/O ni 1/I/L: se dicta y se teclea sin dudas */
export function newCode() {
  let s = '';
  const b = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return s;
}
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
/* Celulares de cualquier país, guardados en formato internacional (+525512345678, +14155550123…).
   Sin «+», un número de 10 dígitos se toma como de México (así se guardaban antes y así lo teclean aquí). */
export function normPhone(s) {
  const raw = String(s || '').trim();
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return '+' + d;
  if (raw.startsWith('00')) return '+' + d.slice(2);
  if (d.length === 10) return '+52' + d;
  if (d.length === 13 && d.startsWith('521')) return '+52' + d.slice(3);   /* el «1» de celular que México ya no usa */
  return '+' + d;
}
export const phoneHash = p => p ? sha('tel:' + p).slice(0, 24) : '';
export const slugName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const memberKey = code => 'club/c/' + code + '.json';
export async function readMember(code) {
  const c = cleanCode(code);
  if (c.length !== 6) return null;
  const r = await getJSON(memberKey(c));
  const m = r ? r.data : null;
  if (m && m.phone && m.phone[0] !== '+') m.phone = normPhone(m.phone);   /* las viejas, al formato internacional */
  return m;
}
export async function writeMember(m) { await putJSON(memberKey(m.code), m); }
/* Leer → cambiar → escribir, con ifMatch. Un sello en caja, un cambio de datos desde el celular y un ajuste
   del panel pueden caer al mismo tiempo sobre la misma tarjeta; sin esto el último en escribir borraba los
   cambios del otro (un sello perdido). Si fn devuelve algo distinto de undefined, no se escribe nada y ese
   valor regresa como `stop` (p. ej. el aviso de «sello muy reciente»). */
export async function updateMember(code, fn, tries = 6) {
  const c = cleanCode(code);
  if (c.length !== 6) return { member: null };
  for (let i = 0; i < tries; i++) {
    const r = await getJSON(memberKey(c));
    if (!r) return { member: null };
    const m = r.data;
    const stop = await fn(m);
    if (stop !== undefined) return { member: m, stop };
    m.updatedAt = Date.now();   /* la cartera (Apple Wallet) pregunta qué tarjetas cambiaron desde cuándo */
    try {
      await putJSON(memberKey(c), m, r.etag || undefined);
      return { member: m };
    } catch (e) {
      if (!isConflict(e) || i === tries - 1) throw e;
      await new Promise(res => setTimeout(res, 60 + Math.random() * 220));
    }
  }
  return { member: null };
}

export function memberAuth(member, secret) {
  return !!member && !!secret && same(sha(String(secret)), member.secretHash || '');
}
/* el celular guarda el secreto; el servidor solo su hash. Dar uno nuevo desconecta al celular anterior */
export function newDeviceSecret(m) {
  const secret = randomSecret();
  m.secretHash = sha(secret);
  return secret;
}
/* lo que ve el dueño de la tarjeta (nunca el hash ni el teléfono completo de otros) */
/* ── los premios de la tarjeta ──
   La tarjeta tiene casillas hasta el premio mayor (la meta). Los premios intermedios (p. ej. el del perrito
   en el sello 4) son paradas en el camino: al canjearlos NO se quitan sellos, solo se marcan como canjeados
   en esta vuelta. Al canjear el premio mayor la tarjeta vuelve a empezar: se restan los sellos de la meta
   (los que sobraban se conservan) y si quedó algún premio intermedio sin canjear, se guarda para después.
   Antes, canjear el premio del perrito restaba 4 sellos y el cliente perdía su avance hacia la bebida. */
export function rewardState(m, cfg) {
  const rewards = (cfg.rewards || []).filter(r => r.active).slice().sort((a, b) => a.points - b.points);
  const goal = rewards.length ? rewards[rewards.length - 1].points : 10;
  const claimed = Array.isArray(m.claimed) ? m.claimed : [];
  const bank = Array.isArray(m.bank) ? m.bank : [];
  const card = rewards.filter(r => m.points >= r.points && claimed.indexOf(r.id) < 0)
    .map(r => ({ id: r.id, name: r.name, points: r.points, kind: r.kind, final: r.points === goal }));
  const saved = bank.map(b => ({ id: b.key, name: b.name, points: 0, kind: b.kind, saved: true }));
  const next = rewards.find(r => r.points > m.points);
  return { rewards, goal, claimed, available: card.concat(saved), next };
}
/* para no contar dos veces la misma operación (un reintento de la red o un doble toque) */
export function seenOp(m, op) { return !!op && (m.ops || []).indexOf(op) > -1; }
export function rememberOp(m, op) { if (op) m.ops = (m.ops || []).concat([String(op).slice(0, 40)]).slice(-30); }

export function memberView(m, cfg) {
  const st = rewardState(m, cfg);
  const next = st.next;
  return {
    code: m.code, name: m.name || '', pet: m.pet || '', phone: m.phone || '',
    points: m.points, totalStamps: m.totalStamps || 0, totalRedeemed: m.totalRedeemed || 0,
    createdAt: m.createdAt, lastStampAt: m.lastStampAt || null,
    history: (m.history || []).slice(-40).reverse(),
    notes: (m.notes || []).slice(-8).reverse(),
    push: (m.subs || []).length,
    inWallet: { apple: (m.apple || []).length > 0, google: !!m.gw },
    available: st.available,
    claimed: st.claimed,
    next: next ? { id: next.id, name: next.name, points: next.points, missing: next.points - m.points } : null,
    goal: st.goal
  };
}

/* ── directorio de búsqueda (único archivo compartido; se escribe con ifMatch) ── */
const DIR_KEY = 'club/dir.json';
export async function getDir() {
  const r = await getJSON(DIR_KEY);
  return { list: (r && r.data && Array.isArray(r.data.list)) ? r.data.list : [], etag: r ? r.etag : '' };
}
export async function updateDir(fn, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const cur = await getDir();
    const next = fn(cur.list.slice());
    if (!next) return;
    try {
      /* último intento sin ifMatch: el directorio se puede rehacer desde las tarjetas, nunca debe frenar un alta */
      await putJSON(DIR_KEY, { v: 1, list: next }, i === tries - 1 ? undefined : (cur.etag || undefined));
      return;
    } catch (e) {
      if (!isConflict(e) || i === tries - 1) throw e;
      await new Promise(r => setTimeout(r, 80 + Math.random() * 250));   /* alguien más escribió: reintenta */
    }
  }
}
export function dirEntry(m) {
  /* f: el celular completo, solo para buscar desde el servidor (el directorio vive en el store privado);
     a la caja nunca le llega más que t, los últimos 4 */
  return { c: m.code, n: m.name || '', p: m.pet || '', t: (m.phone || '').slice(-4), f: m.phone || '', h: phoneHash(m.phone || ''), j: m.createdAt };
}
export async function putDirEntry(m) {
  await updateDir(list => {
    const i = list.findIndex(e => e.c === m.code);
    const e = dirEntry(m);
    if (i >= 0) list[i] = e; else list.push(e);
    return list;
  });
}
export async function removeDirEntry(code) {
  await updateDir(list => list.filter(e => e.c !== code));
}
export function searchDir(list, q) {
  const raw = String(q || '').trim();
  if (raw.length < 2) return [];
  const digits = raw.replace(/\D/g, '');
  const name = slugName(raw);
  const out = [];
  for (const e of list) {
    let score = 0;
    const code = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (digits.length >= 4 && (e.t === digits.slice(-4) || (digits.length === 10 && e.h === phoneHash(digits)))) score = 100;
    else if (digits.length >= 3 && digits === raw.replace(/[\s-]/g, '') && e.f && e.f.includes(digits)) score = 80;
    else if (code.length >= 3 && code.length < 6 && e.c.startsWith(code)) score = 75;
    else if (name) {
      const n = slugName(e.n), p = slugName(e.p);
      if (n === name) score = 90;
      else if (n.startsWith(name) || n.split(' ').some(w => w.startsWith(name))) score = 70;
      else if (p && (p === name || p.startsWith(name))) score = 50;
      else if (n.includes(name)) score = 30;
    }
    if (cleanCode(raw).length === 6 && e.c === cleanCode(raw)) score = 110;
    if (score) out.push({ ...e, score });
  }
  return out.sort((a, b) => b.score - a.score || a.n.localeCompare(b.n)).slice(0, 12);
}

/* ── tokens ── */
/* QR de la tarjeta: vale pocos minutos, así una captura compartida deja de servir enseguida */
export const CARD_TOKEN_MIN = 5;
export function cardToken(code) {
  const exp = Date.now() + CARD_TOKEN_MIN * 60000;
  return 'C1.' + code + '.' + exp + '.' + hmac('card:' + code + ':' + exp);
}
export function readCardToken(t) {
  const p = String(t || '').split('.');
  if (p.length !== 4 || p[0] !== 'C1') return null;
  const [, code, exp, sig] = p;
  if (!/^\d+$/.test(exp)) return null;
  if (!same(hmac('card:' + code + ':' + exp), sig)) return null;
  if (Number(exp) < Date.now()) return { code, expired: true };
  return { code, expired: false };
}
/* sesión del empleado */
export function staffToken(id, hours = 12) {
  const exp = Date.now() + hours * 3600000;
  return 'S1.' + id + '.' + exp + '.' + hmac('staff:' + id + ':' + exp);
}
export function readStaffToken(t) {
  const p = String(t || '').split('.');
  if (p.length !== 4 || p[0] !== 'S1') return null;
  const [, id, exp, sig] = p;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  if (!same(hmac('staff:' + id + ':' + exp), sig)) return null;
  return { id };
}
export async function staffFromReq(req) {
  const h = req.headers['authorization'] || '';
  const t = readStaffToken(h.replace(/^Bearer\s+/i, '').trim());
  if (!t) return null;
  const s = await getStaff();
  const e = s.employees.find(x => x.id === t.id && x.active !== false);
  return e ? { id: e.id, name: e.name } : null;
}
/* recuperación de tarjeta asistida en mostrador: el empleado muestra un QR, el cliente lo escanea.
   Lleva un id que se guarda en el socio y se borra al usarse: el QR sirve UNA vez (antes, una foto del QR
   permitía llevarse la tarjeta las veces que quisieran durante 10 minutos). */
export function recoveryToken(code, id, min = 10) {
  const exp = Date.now() + min * 60000;
  return 'R2.' + code + '.' + id + '.' + exp + '.' + hmac('rec:' + code + ':' + id + ':' + exp);
}
export function readRecoveryToken(t) {
  const p = String(t || '').split('.');
  if (p.length !== 5 || p[0] !== 'R2') return null;
  const [, code, id, exp, sig] = p;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  if (!same(hmac('rec:' + code + ':' + id + ':' + exp), sig)) return null;
  return { code, id };
}

/* ── vincular un celular desde la caja ──
   El celular del cliente pide un «pase» y lo muestra como QR; el barista lo escanea y elige crearle tarjeta
   o ligarlo a una que ya existe. El celular pregunta cada pocos segundos hasta que el pase trae su tarjeta.
   El pase guarda solo el hash del secreto del celular, así que verlo en el QR no basta para cobrarlo. */
export const PAIR_MIN = 15;
const pairKey = id => 'club/pair/' + id + '.json';
export function pairToken(id, exp) { return 'P1.' + id + '.' + exp + '.' + hmac('pair:' + id + ':' + exp); }
export function readPairToken(t) {
  const p = String(t || '').split('.');
  if (p.length !== 4 || p[0] !== 'P1') return null;
  const [, id, exp, sig] = p;
  if (!/^[\w-]{8,40}$/.test(id) || !/^\d+$/.test(exp)) return null;
  if (!same(hmac('pair:' + id + ':' + exp), sig)) return null;
  if (Number(exp) < Date.now()) return { id, expired: true };
  return { id, expired: false };
}
export async function createPair() {
  const id = randomSecret(12), ps = randomSecret(18);
  const exp = Date.now() + PAIR_MIN * 60000;
  await putJSON(pairKey(id), { id, psHash: sha(ps), exp, status: 'waiting' });
  return { id, ps, exp, token: pairToken(id, exp) };
}
export async function readPair(id) { const r = await getJSON(pairKey(id)); return r ? r.data : null; }
export async function writePair(p) { await putJSON(pairKey(p.id), p); }
export async function dropPair(id) { await delKey(pairKey(id)); }
export function pairAuth(p, ps) { return !!p && !!ps && same(sha(String(ps)), p.psHash || ''); }

/* ── alta de socio ── */
/* nombre de la persona, de su perrito o los dos: basta con uno */
export function cleanWho(name, pet) {
  return { name: String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40), pet: String(pet || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
}
export function validWho(w) { return w.name.length >= 2 || w.pet.length >= 2; }
/* E.164: de 8 a 15 dígitos con código de país; México y EE. UU./Canadá con su largo exacto */
export function validPhone(p) {
  const n = normPhone(p);
  if (!/^\+[1-9]\d{7,14}$/.test(n)) return false;
  if (n.startsWith('+52')) return n.length === 13;
  if (n.startsWith('+1')) return n.length === 12;
  return true;
}
/* ── un celular = una tarjeta ──
   Antes se revisaba solo en el directorio compartido (dir.json). Si una escritura del directorio fallaba o se
   perdía, la tarjeta existía pero el directorio no la conocía: el celular «no tenía tarjeta», el cliente se
   registraba otra vez y quedaban varias tarjetas con el mismo número (con los sellos repartidos).
   Ahora cada celular tiene su propio archivo (club/phone/<hash>.json → código), creado de forma atómica:
   aunque lleguen dos altas al mismo tiempo, solo una gana. El directorio queda solo para buscar en caja. */
const phoneKey = h => 'club/phone/' + h + '.json';
async function liveOwner(h, n) {
  const r = await getJSON(phoneKey(h));
  const code = r && r.data && r.data.code;
  if (!code) return null;
  const m = await readMember(code);
  return m && normPhone(m.phone) === n ? code : null;   /* borrada o cambió de número: el índice ya no vale */
}
export async function phoneOwner(phone) {
  const n = normPhone(phone), h = phoneHash(n);
  if (!h) return null;
  const own = await liveOwner(h, n);
  if (own) return own;
  /* las tarjetas viejas guardaron el hash de los 10 dígitos de México, sin +52 */
  const legacy = n.startsWith('+52') ? phoneHash(n.slice(3)) : '';
  const dir = await getDir();
  const e = dir.list.find(x => x.h === h || (legacy && x.h === legacy));
  if (!e) return null;
  const m = await readMember(e.c);
  if (!m || normPhone(m.phone) !== n) return null;
  await putJSON(phoneKey(h), { code: m.code, at: new Date().toISOString() }).catch(() => {});   /* de paso, al índice */
  return m.code;
}
/* aparta el celular para esta tarjeta. Devuelve null si quedó apartado, o el código de la tarjeta que ya lo tiene */
export async function claimPhone(phone, code) {
  const n = normPhone(phone), h = phoneHash(n);
  if (!h) return null;
  if (await putNew(phoneKey(h), { code, at: new Date().toISOString() })) return null;
  const own = await liveOwner(h, n);
  if (own && own !== code) return own;
  await putJSON(phoneKey(h), { code, at: new Date().toISOString() });   /* el que estaba ya no vale: se reemplaza */
  return null;
}
export async function setPhoneOwner(phone, code) {
  const h = phoneHash(normPhone(phone));
  if (h) await putJSON(phoneKey(h), { code, at: new Date().toISOString() });
}
export async function releasePhone(phone, code) {
  const h = phoneHash(normPhone(phone));
  if (!h) return;
  const r = await getJSON(phoneKey(h)).catch(() => null);
  if (r && r.data && r.data.code === code) await delKey(phoneKey(h));
}
export async function createMember({ name, pet, phone, verified }) {
  let code = newCode();
  for (let i = 0; i < 8 && await readMember(code); i++) code = newCode();   /* colisión: vuelve a tirar */
  if (phone) {
    const taken = await claimPhone(phone, code);
    if (taken) throw Object.assign(new Error('telefono-existe'), { code: 'telefono-existe', owner: taken });
  }
  const secret = randomSecret();
  const cfg = await getConfig();
  const now = new Date().toISOString();
  const welcome = Math.max(0, Number(cfg.welcomeStamps) || 0);
  const who = cleanWho(name, pet);
  const m = {
    code, secretHash: sha(secret),
    name: who.name, pet: who.pet,
    phone: normPhone(phone),
    points: welcome, totalStamps: welcome, totalRedeemed: 0,
    /* el sello de bienvenida no es una visita: no debe activar la espera entre sellos en su primera compra */
    createdAt: now, lastStampAt: null, updatedAt: Date.now(),
    ...(verified ? { phoneVerifiedAt: now } : {}),
    history: [{ t: now, type: 'join', n: welcome }]
  };
  await writeMember(m);
  /* el directorio es solo para buscar en caja: si falla, la tarjeta ya quedó y el panel lo repara solo */
  try { await putDirEntry(m); } catch (e) { console.error('club dir', e && e.message); await logEvent('error', { what: 'directorio', code: m.code, msg: String(e && e.message || e).slice(0, 160) }); }
  return { member: m, secret };
}

/* ── avisos: qué le contamos al socio después de un sello ──
   Solo cuando algo cambia de verdad (cruza la meta de un premio, o le quedan 1–2 sellos y antes no),
   para que nunca se sienta como spam. Se guardan en la tarjeta y además van por push si los activó. */
export function stampNotes(before, m, cfg) {
  const rewards = (cfg.rewards || []).filter(r => r.active).sort((a, b) => a.points - b.points);
  const who = m.pet || 'Tu perrito';
  const out = [];
  rewards.forEach(r => {
    if (before < r.points && m.points >= r.points) {
      out.push(r.kind === 'pet'
        ? { kind: 'pet', title: '¡' + who + ' ganó un premio! 🐾', body: r.name + ' ya está listo. Pídelo en caja en tu próxima visita.' }
        : { kind: 'win', title: '¡Ganaste ' + lower(r.name) + '! ☕', body: 'Ya tienes los sellos. Pídelo en caja cuando quieras.' });
    }
  });
  if (!out.length) {
    const next = rewards.find(r => r.points > m.points);
    if (next) {
      const miss = next.points - m.points, missBefore = next.points - before;
      if (miss <= 2 && missBefore > miss) {
        out.push({ kind: 'near', title: miss === 1 ? '¡Te falta 1 sello!' : '¡Te faltan ' + miss + ' sellos!',
          body: 'Ya casi tienes ' + lower(next.name) + (next.kind === 'pet' ? ' para ' + (m.pet || 'tu perrito') : '') + '.' });
      }
    }
  }
  return out;
}
function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }
export function pushNotes(m, notes) {
  if (!notes.length) return;
  const t = new Date().toISOString();
  m.notes = (m.notes || []).concat(notes.map(n => ({ t, ...n }))).slice(-20);
}

/* ── herramientas del panel: leer todo, reparar el índice, unir tarjetas duplicadas ── */
export async function readAllMembers() {
  const keys = await listKeys('club/c/');
  const codes = keys.map(k => (k.key.split('/').pop() || '').replace(/\.json$/, '')).filter(c => c.length === 6);
  const members = [];
  for (let i = 0; i < codes.length; i += 12) {
    const chunk = await Promise.all(codes.slice(i, i + 12).map(c => readMember(c).catch(() => null)));
    chunk.forEach(m => { if (m) members.push(m); });
  }
  return members;
}
/* la tarjeta «buena» de un grupo: la que más se ha usado; luego la de celular confirmado; luego la más vieja */
export function rankMembers(list) {
  return list.slice().sort((a, b) => (b.totalStamps || 0) - (a.totalStamps || 0) || (b.totalRedeemed || 0) - (a.totalRedeemed || 0)
    || (b.phoneVerifiedAt ? 1 : 0) - (a.phoneVerifiedAt ? 1 : 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}
export function duplicateGroups(members) {
  const by = new Map();
  members.forEach(m => { const p = normPhone(m.phone); if (p) by.set(p, (by.get(p) || []).concat([m])); });
  return [...by.entries()].filter(([, l]) => l.length > 1).map(([phone, l]) => ({ phone, members: rankMembers(l) }));
}
/* rehace el directorio y el índice de celulares a partir de las tarjetas (la fuente de verdad) */
export async function rebuildIndex(members) {
  members = members || await readAllMembers();
  await putJSON(DIR_KEY, { v: 1, list: members.map(dirEntry) });   /* se rehace completo desde las tarjetas */
  const groups = new Map();
  members.forEach(m => { const p = normPhone(m.phone); if (p) groups.set(p, (groups.get(p) || []).concat([m])); });
  for (const [phone, l] of groups) await setPhoneOwner(phone, rankMembers(l)[0].code);
  return { members: members.length, phones: groups.size, duplicates: [...groups.values()].filter(l => l.length > 1).length };
}
/* sellos que una tarjeta juntó de verdad (sin contar el regalo de bienvenida) */
function earned(m) {
  const welcome = ((m.history || []).find(h => h.type === 'join') || {}).n || 0;
  return { points: Math.max(0, (m.points || 0) - welcome), total: Math.max(0, (m.totalStamps || 0) - welcome) };
}
/* une varias tarjetas en una: se queda `keep`, recibe los sellos ganados de las otras y las otras se borran */
export async function mergeMembers(keep, others, who) {
  const olds = [];
  for (const c of others) { const m = await readMember(c); if (m && m.code !== keep) olds.push(m); }
  if (!olds.length) return { member: await readMember(keep), merged: 0 };
  const now = new Date().toISOString();
  const r = await updateMember(keep, m => {
    olds.forEach(o => {
      const e = earned(o);
      m.points = (m.points || 0) + e.points;
      m.totalStamps = (m.totalStamps || 0) + e.total;
      m.totalRedeemed = (m.totalRedeemed || 0) + (o.totalRedeemed || 0);
      if (o.lastStampAt && (!m.lastStampAt || o.lastStampAt > m.lastStampAt)) m.lastStampAt = o.lastStampAt;
      if (!m.phoneVerifiedAt && o.phoneVerifiedAt) m.phoneVerifiedAt = o.phoneVerifiedAt;
      if (!m.pet && o.pet) m.pet = o.pet;
      m.bank = (m.bank || []).concat(o.bank || []);
      m.subs = (m.subs || []).concat(o.subs || []).slice(-5);
      (o.history || []).filter(h => h.type !== 'join').forEach(h => pushHistory(m, { ...h, from: o.code }));
      pushHistory(m, { t: now, type: 'merge', n: e.points, who: who || 'Panel', label: 'Se unió la tarjeta ' + o.code });
    });
    m.history.sort((a, b) => String(a.t).localeCompare(String(b.t)));
  });
  if (!r.member) return { member: null, merged: 0 };
  for (const o of olds) {
    await delKey(memberKey(o.code));
    await removeDirEntry(o.code).catch(() => {});
  }
  if (r.member.phone) await setPhoneOwner(r.member.phone, r.member.code);
  await putDirEntry(r.member).catch(() => {});
  return { member: r.member, merged: olds.length, removed: olds.map(o => o.code) };
}

export function pushHistory(m, entry) {
  m.history = (m.history || []).concat([entry]);
  if (m.history.length > 400) m.history = m.history.slice(-400);
}
