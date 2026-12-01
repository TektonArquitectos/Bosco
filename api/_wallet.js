/* Club Bosco — la tarjeta en Apple Wallet y en Google Wallet, con los sellos al día.

   APPLE WALLET (necesita una cuenta de Apple Developer):
     APPLE_PASS_TYPE_ID   el Pass Type ID, p. ej. pass.mx.boscocoffee.club
     APPLE_TEAM_ID        el Team ID de la cuenta
     APPLE_PASS_CERT      el certificado del Pass Type ID en PEM (texto o base64)
     APPLE_PASS_KEY       su llave privada en PEM (texto o base64)
     APPLE_PASS_KEY_PASSPHRASE  (si la llave tiene contraseña)
     APPLE_WWDR_CERT      el certificado intermedio de Apple (WWDR G4) en PEM
   El pase se firma aquí mismo y trae la URL de este sitio: cuando cambian los sellos, Apple recibe un aviso
   (APNs) y el iPhone baja el pase nuevo solo. Además el iPhone muestra «Ahora tienes 5 sellos».

   GOOGLE WALLET (necesita una cuenta de emisor en Google Pay & Wallet Console):
     GOOGLE_WALLET_ISSUER_ID  el Issuer ID
     GOOGLE_WALLET_SA         el JSON de la cuenta de servicio (texto o base64), con acceso de emisor
   La primera vez se crea la clase «Club Bosco»; cada cliente tiene su objeto, que se actualiza con cada sello.

   Sin estas variables los botones de cartera simplemente no aparecen y todo lo demás funciona igual. */
import crypto from 'node:crypto';
import http2 from 'node:http2';
import { getJSON, putJSON, delKey, listKeys, getConfig, readMember, updateMember, memberView, clubSign } from './_club.js';
import { cardStrip, artFile, SEASON_LOOK, crc32 } from './_png.js';
import { readDoc } from './_lib.js';

function pem(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (v.startsWith('-----')) return v.replace(/\\n/g, '\n');
  try { return Buffer.from(v, 'base64').toString('utf8'); } catch { return ''; }
}
const AP = {
  type: process.env.APPLE_PASS_TYPE_ID || '', team: process.env.APPLE_TEAM_ID || '',
  cert: pem(process.env.APPLE_PASS_CERT), key: pem(process.env.APPLE_PASS_KEY),
  pass: process.env.APPLE_PASS_KEY_PASSPHRASE || '', wwdr: pem(process.env.APPLE_WWDR_CERT)
};
export const appleReady = !!(AP.type && AP.team && AP.cert && AP.key && AP.wwdr);
let SA = null;
try {
  const raw = String(process.env.GOOGLE_WALLET_SA || '').trim();
  if (raw) SA = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
} catch { SA = null; }
const ISSUER = process.env.GOOGLE_WALLET_ISSUER_ID || '';
export const googleReady = !!(ISSUER && SA && SA.client_email && SA.private_key);
export function walletReport() {
  return {
    apple: appleReady, appleMissing: ['APPLE_PASS_TYPE_ID', 'APPLE_TEAM_ID', 'APPLE_PASS_CERT', 'APPLE_PASS_KEY', 'APPLE_WWDR_CERT'].filter(k => !process.env[k]),
    google: googleReady, googleMissing: ['GOOGLE_WALLET_ISSUER_ID', 'GOOGLE_WALLET_SA'].filter(k => !process.env[k])
  };
}
export const originOf = req => process.env.PUBLIC_URL || ('https://' + String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim());

/* enlaces firmados de 30 minutos: abren la descarga del pase sin poner el secreto de la tarjeta en la URL */
export function walletLinks(m) {
  if (!appleReady && !googleReady) return null;
  const exp = Date.now() + 30 * 60000;
  const q = 'c=' + m.code + '&e=' + exp + '&s=' + clubSign('wl:' + m.code + ':' + exp);
  return { apple: appleReady ? '/api/wallet?a=apple&' + q : '', google: googleReady ? '/api/wallet?a=google&' + q : '' };
}
export function readLink(q) {
  const code = String(q.c || ''), exp = Number(q.e || 0);
  if (!/^[A-Z0-9]{6}$/.test(code) || !exp || exp < Date.now()) return null;
  const want = clubSign('wl:' + code + ':' + exp), got = String(q.s || '');
  return want.length === got.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(got)) ? code : null;
}

/* lo que dicen los pases: los mismos números que la tarjeta en el celular */
function facts(m, cfg) {
  const v = memberView(m, cfg);
  const petR = (cfg.rewards || []).filter(r => r.active && r.kind === 'pet')[0];
  const status = v.available.length ? '¡Premio listo! ' + v.available.map(r => r.name).join(' · ')
    : v.next ? 'Te ' + (v.next.missing === 1 ? 'falta 1 sello' : 'faltan ' + v.next.missing + ' sellos') + ' para ' + lower(v.next.name) : 'Sigue juntando sellos';
  return { v, name: m.name || m.pet || 'Socio Bosco', goal: v.goal, petAt: petR ? petR.points : 0, petDone: !!petR && (m.claimed || []).indexOf(petR.id) > -1, status,
    rewards: (cfg.rewards || []).filter(r => r.active).sort((a, b) => a.points - b.points).map(r => r.name + ': ' + r.points + ' sellos').join('\n') };
}
function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }

/* ───────────────────────── la temporada del pase ─────────────────────────
   La tarjeta de la cartera se viste con la misma temporada que el menú y la tarjeta web. Cuando el panel
   publica otra temporada se anota aquí (con la hora) y se avisa a todos los iPhone que tienen el pase. */
const LOOK_KEY = 'club/wallet/look.json';
let lookMem = { v: null, t: 0 };
export async function getLook() {
  if (lookMem.v && Date.now() - lookMem.t < 15000) return lookMem.v;
  let v = null;
  try { const l = (await getJSON(LOOK_KEY))?.data; if (l && SEASON_LOOK[l.season]) v = { season: l.season, at: Number(l.at) || 0 }; } catch { /* abajo */ }
  if (!v) {
    let season = 'normal';
    try { const doc = await readDoc(true); if (doc && SEASON_LOOK[doc.season]) season = doc.season; } catch { /* normal */ }
    v = { season, at: 0 };
  }
  lookMem = { v, t: Date.now() };
  return v;
}
/* lo llama /api/publish: si cambió la temporada, los pases se redibujan solos en cada iPhone */
export async function walletSeasonChanged(season) {
  season = SEASON_LOOK[season] ? season : 'normal';
  let cur = null;
  try { cur = (await getJSON(LOOK_KEY))?.data; } catch { /* sin almacenamiento del club */ }
  if (cur && cur.season === season) return { changed: false };
  const at = Date.now();
  try { await putJSON(LOOK_KEY, { season, at }); } catch (e) { console.error('look', e && e.message); return { changed: false }; }
  lookMem = { v: { season, at }, t: Date.now() };
  if (!cur || !appleReady) return { changed: !!cur, pushed: 0 };   /* la primera vez solo se anota */
  const tokens = new Set();
  for (const k of await listKeys('club/wallet/dev/')) {
    try { const dv = (await getJSON(k.key))?.data; if (dv && dv.p && (dv.serials || []).length) tokens.add(dv.p); } catch { /* sigue */ }
  }
  const all = [...tokens];
  for (let i = 0; i < all.length; i += 300) await apnsPush(all.slice(i, i + 300));
  return { changed: true, pushed: all.length };
}
const hex = c => 'rgb(' + c.map(Math.round).join(',') + ')';
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* ───────────────────────── Apple Wallet ───────────────────────── */
export const appleAuth = code => clubSign('apass:' + code).slice(0, 32);

function passJSON(m, cfg, origin, season) {
  const f = facts(m, cfg), L = SEASON_LOOK[season] || SEASON_LOOK.normal;
  return {
    formatVersion: 1, passTypeIdentifier: AP.type, teamIdentifier: AP.team, serialNumber: m.code,
    organizationName: 'Bosco Coffee House', description: 'Tarjeta de sellos del Club Bosco',
    /* mismos colores que el frente de la tarjeta (el degradado está en la franja) */
    foregroundColor: 'rgb(246,243,236)', backgroundColor: hex(mixC(L.a, L.b, 0.45)), labelColor: 'rgb(232,189,85)',
    webServiceURL: origin + '/api/applepass', authenticationToken: appleAuth(m.code),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: m.code, messageEncoding: 'iso-8859-1', altText: m.code }],
    storeCard: {
      headerFields: [{ key: 'sellos', label: 'SELLOS', value: m.points + '/' + f.goal, changeMessage: 'Tu tarjeta Bosco ahora tiene %@ sellos' }],
      secondaryFields: [{ key: 'socio', label: 'SOCIO', value: f.name }].concat(m.pet && m.name ? [{ key: 'perrito', label: 'PERRITO', value: m.pet }] : []),
      auxiliaryFields: [{ key: 'estado', label: 'TU PREMIO', value: f.status, changeMessage: '%@' }],
      backFields: [
        { key: 'codigo', label: 'Tu código de socio', value: m.code },
        { key: 'premios', label: 'Premios', value: f.rewards },
        { key: 'como', label: 'Cómo funciona', value: 'Muestra el código en caja en cada visita: un sello por visita y uno extra si vienes con tu perrito.' },
        { key: 'web', label: 'Tu tarjeta', value: origin + '/club', attributedValue: '<a href="' + origin + '/club">Abrir mi tarjeta</a>' }
      ]
    }
  };
}

function zipStore(files) {
  const locals = [], centrals = [];
  let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), data = f.data, crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, name, data); centrals.push(ch, name);
    off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

async function signManifest(manifest) {
  const forge = (await import('node-forge')).default;
  const cert = forge.pki.certificateFromPem(AP.cert), wwdr = forge.pki.certificateFromPem(AP.wwdr);
  const key = AP.pass ? forge.pki.decryptRsaPrivateKey(AP.key, AP.pass) : forge.pki.privateKeyFromPem(AP.key);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString('binary'));
  p7.addCertificate(cert);
  p7.addCertificate(wwdr);
  p7.addSigner({
    key, certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() }
    ]
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

export async function buildPkpass(m, cfg, origin) {
  const f = facts(m, cfg), { season } = await getLook();
  const st = s => cardStrip({ season, points: m.points, goal: f.goal, petAt: f.petAt, petDone: f.petDone, scale: s });
  const files = [
    { name: 'pass.json', data: Buffer.from(JSON.stringify(passJSON(m, cfg, origin, season))) },
    ...['icon', 'logo'].flatMap(n => ['', '@2x', '@3x'].map(s => ({ name: n + s + '.png', data: artFile(n + s + '.png') }))),
    { name: 'strip@2x.png', data: st(2) }, { name: 'strip@3x.png', data: st(3) }
  ];
  const manifest = Buffer.from(JSON.stringify(Object.fromEntries(files.map(x => [x.name, crypto.createHash('sha1').update(x.data).digest('hex')]))));
  files.push({ name: 'manifest.json', data: manifest });
  files.push({ name: 'signature', data: await signManifest(manifest) });
  return zipStore(files);
}

/* avisarle a Apple que el pase cambió: el iPhone pide la versión nueva a /api/applepass */
async function apnsPush(tokens) {
  if (!appleReady || !tokens.length) return [];
  const dead = [];
  await new Promise(resolve => {
    let left = tokens.length, done = false;
    const finish = () => { if (!done) { done = true; try { s.close(); } catch { /* nada */ } resolve(); } };
    const s = http2.connect('https://api.push.apple.com', { key: AP.key, cert: AP.cert, passphrase: AP.pass || undefined });
    s.on('error', finish);
    setTimeout(finish, 4000);
    tokens.forEach(t => {
      const rq = s.request({ ':method': 'POST', ':path': '/3/device/' + t, 'apns-topic': AP.type, 'apns-push-type': 'background', 'apns-priority': '5' });
      rq.on('response', h => { if (h[':status'] === 410 || h[':status'] === 400) dead.push(t); });
      rq.on('close', () => { if (--left === 0) finish(); });
      rq.on('error', () => { if (--left === 0) finish(); });
      rq.end('{}');
    });
  });
  return dead;
}

/* El servicio web que llama el iPhone (https://developer.apple.com/documentation/walletpasses). */
const devKey = d => 'club/wallet/dev/' + crypto.createHash('sha256').update(String(d)).digest('hex').slice(0, 32) + '.json';
export async function appleService(req, parts, body, origin) {
  const auth = String(req.headers.authorization || '').replace(/^ApplePass\s+/i, '');
  /* v1/devices/{dev}/registrations/{type}/{serial} */
  if (parts[0] === 'devices' && parts[2] === 'registrations' && parts.length === 5) {
    const [dev, , , type, serial] = parts;
    if (type !== AP.type || auth !== appleAuth(serial)) return { status: 401 };
    const cur = (await getJSON(devKey(dev)))?.data || { serials: [] };
    if (req.method === 'POST') {
      const push = String((body && body.pushToken) || cur.p || '');
      const had = cur.serials.indexOf(serial) > -1;
      await putJSON(devKey(dev), { p: push, serials: had ? cur.serials : cur.serials.concat([serial]) });
      await updateMember(serial, m => { m.apple = (m.apple || []).filter(x => x.d !== dev).concat([{ d: dev, p: push }]).slice(-5); });
      return { status: had ? 200 : 201 };
    }
    if (req.method === 'DELETE') {
      const left = cur.serials.filter(s => s !== serial);
      if (left.length) await putJSON(devKey(dev), { p: cur.p, serials: left }); else await delKey(devKey(dev));
      await updateMember(serial, m => { m.apple = (m.apple || []).filter(x => x.d !== dev); });
      return { status: 200 };
    }
  }
  /* v1/devices/{dev}/registrations/{type}?passesUpdatedSince=… */
  if (parts[0] === 'devices' && parts[2] === 'registrations' && parts.length === 4 && req.method === 'GET') {
    const cur = (await getJSON(devKey(parts[1])))?.data;
    if (!cur || !cur.serials.length) return { status: 204 };
    const since = Number(new URL(req.url, 'http://x').searchParams.get('passesUpdatedSince') || 0);
    const ms = (await Promise.all(cur.serials.map(c => readMember(c).catch(() => null)))).filter(Boolean);
    const lookAt = (await getLook()).at;   /* cambio de temporada: todos los pases cambian */
    const when = m => Math.max(m.updatedAt || 0, lookAt);
    const changed = ms.filter(m => when(m) > since);
    if (!changed.length) return { status: 204 };
    return { status: 200, json: { serialNumbers: changed.map(m => m.code), lastUpdated: String(Math.max.apply(null, ms.map(when))) } };
  }
  /* v1/passes/{type}/{serial} */
  if (parts[0] === 'passes' && parts.length === 3 && req.method === 'GET') {
    if (parts[1] !== AP.type || auth !== appleAuth(parts[2])) return { status: 401 };
    const m = await readMember(parts[2]);
    if (!m) return { status: 404 };
    const lookAt = (await getLook()).at;
    return { status: 200, pkpass: await buildPkpass(m, await getConfig(), origin), modified: new Date(Math.max(m.updatedAt || 0, lookAt) || Date.now()).toUTCString() };
  }
  if (parts[0] === 'log') { console.log('applepass log', JSON.stringify(body || {}).slice(0, 800)); return { status: 200 }; }
  return { status: 404 };
}

/* ───────────────────────── Google Wallet ───────────────────────── */
const b64u = b => Buffer.from(b).toString('base64url');
function gJwt(claims) {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), body = b64u(JSON.stringify(claims));
  return head + '.' + body + '.' + crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), SA.private_key).toString('base64url');
}
let gTok = { v: '', exp: 0 };
async function gAccess() {
  if (gTok.v && gTok.exp > Date.now() + 60000) return gTok.v;
  const now = Math.floor(Date.now() / 1000);
  const assertion = gJwt({ iss: SA.client_email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  if (!j.access_token) throw new Error('google token: ' + (j.error_description || j.error || r.status));
  gTok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return gTok.v;
}
async function gApi(method, path, body) {
  const r = await fetch('https://walletobjects.googleapis.com/walletobjects/v1/' + path, {
    method, headers: { Authorization: 'Bearer ' + await gAccess(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(6000)
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const gClassId = () => ISSUER + '.bosco_club';
const gObjectId = code => ISSUER + '.bosco_' + code;
let classOk = false;
async function ensureClass(origin) {
  if (classOk) return;
  const cls = {
    id: gClassId(), issuerName: 'Bosco Coffee House', programName: 'Club Bosco', reviewStatus: 'UNDER_REVIEW',
    hexBackgroundColor: '#442B31', countryCode: 'MX',
    programLogo: { sourceUri: { uri: origin + '/art/club-icon-512.png' }, contentDescription: { defaultValue: { language: 'es-MX', value: 'Bosco' } } }
  };
  const g = await gApi('GET', 'loyaltyClass/' + encodeURIComponent(gClassId()));
  if (g.status === 404) {
    const ins = await gApi('POST', 'loyaltyClass', cls);
    if (ins.status >= 300 && ins.status !== 409) throw new Error('google class ' + ins.status + ' ' + JSON.stringify(ins.json).slice(0, 200));
  }
  classOk = true;
}
function gObject(m, cfg, origin, season = 'normal') {
  const f = facts(m, cfg);
  return {
    id: gObjectId(m.code), classId: gClassId(), state: 'ACTIVE',
    accountId: m.code, accountName: f.name,
    loyaltyPoints: { label: 'Sellos', balance: { string: m.points + '/' + f.goal } },
    secondaryLoyaltyPoints: { label: 'Tu premio', balance: { string: f.status.length > 30 ? f.status.slice(0, 29) + '…' : f.status } },
    barcode: { type: 'QR_CODE', value: m.code, alternateText: m.code },
    heroImage: { sourceUri: { uri: origin + '/api/wallet?a=strip&p=' + m.points + '&g=' + f.goal + '&k=' + f.petAt + (f.petDone ? '&kd=1' : '') + '&s=' + season } },
    textModulesData: [{ id: 'premios', header: 'Premios', body: f.rewards }, { id: 'estado', header: 'Tu premio', body: f.status }],
    linksModuleData: { uris: [{ uri: origin + '/club', description: 'Abrir mi tarjeta', id: 'web' }] }
  };
}
export async function googleSaveUrl(m, cfg, origin) {
  await ensureClass(origin);
  const jwt = gJwt({ iss: SA.client_email, aud: 'google', typ: 'savetowallet', origins: [origin], payload: { loyaltyObjects: [gObject(m, cfg, origin, (await getLook()).season)] } });
  return 'https://pay.google.com/gp/v/save/' + jwt;
}
async function googleUpdate(m, cfg, origin, notes) {
  const id = encodeURIComponent(gObjectId(m.code));
  const r = await gApi('PUT', 'loyaltyObject/' + id, gObject(m, cfg, origin, (await getLook()).season));
  if (r.status === 404) return;                         /* nunca la guardó en Google Wallet */
  const n = notes && notes[0];
  if (n) {
    await gApi('POST', 'loyaltyObject/' + id + '/addMessage', { message: { id: 'n' + Date.now(), header: n.title, body: n.body, messageType: 'TEXT_AND_NOTIFY' } });
  }
}

/* después de un sello, un canje o un cambio de datos: poner al día las carteras (máximo ~4 s) */
export async function walletRefresh(m, notes, origin) {
  if (!m) return;
  const jobs = [];
  if (appleReady && (m.apple || []).length) {
    jobs.push(apnsPush(m.apple.map(x => x.p).filter(Boolean)).then(dead => {
      if (dead.length) return updateMember(m.code, x => { x.apple = (x.apple || []).filter(r => dead.indexOf(r.p) < 0); });
    }));
  }
  if (googleReady && m.gw) jobs.push(getConfig().then(cfg => googleUpdate(m, cfg, origin, notes)));
  if (!jobs.length) return;
  await Promise.race([Promise.all(jobs.map(j => j.catch(e => console.error('wallet', e && e.message)))), new Promise(r => setTimeout(r, 4200))]);
}
