/* Club Bosco — defensa contra «SMS pumping» (fraude de tráfico de SMS inflado).
   El ataque: un bot pide códigos a montones para números que controla alguien (rangos caros, casi siempre en
   otros países) y el dueño del sitio paga cada SMS. Nadie confirma esos códigos: solo se mandan.

   Cada SMS pasa por aquí ANTES de enviarse. Capas, de la más general a la más fina:
     1. Tope diario total (SMS_DAILY_MAX, 150 por omisión): pase lo que pase, no se gasta más que eso al día.
     2. Países: si SMS_COUNTRIES está definido, solo esos. El país de casa (México) tiene topes amplios;
        cualquier otro país, topes chicos por hora y por día, y un tope conjunto para todo lo internacional.
     3. Rangos: un mismo rango de números (todos los dígitos menos los 3 últimos) solo recibe códigos para
        unos pocos números distintos al día. El pumping usa números consecutivos de un mismo operador.
     4. Conversión: si un país recibe varios códigos y casi nadie los confirma, es la huella del ataque. Ese
        país se bloquea solo 24 h. Si le pasa a México, no se bloquea a los clientes: se pausa el SMS 6 h y la
        gente se registra sin confirmar el celular mientras tanto.
   (Los topes por número y por conexión viven en _sms.js; esto cuida el gasto total.)

   Lo que no pasa el filtro: al registrarse, la tarjeta se crea sin confirmar el celular (no se traba nada y
   no se gasta un SMS); al reingresar o cambiar el celular se pide ayuda en caja. Todo queda en el panel. */
import { getJSON, putJSON } from './_club.js';

const n = (v, d) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : d; };
export const HOME = String(process.env.SMS_HOME_CC || '52').replace(/\D/g, '') || '52';
export const ALLOW = String(process.env.SMS_COUNTRIES || '').split(',').map(x => x.replace(/\D/g, '')).filter(Boolean);
export const LIMITS = {
  dailyMax: n(process.env.SMS_DAILY_MAX, 150),     /* todos los SMS del día (≈ US$15 con AWS a México) */
  homeHour: n(process.env.SMS_HOME_HOUR, 60),      /* país de casa, por hora */
  homeDay: n(process.env.SMS_HOME_DAY, 300),       /* país de casa, por día */
  intlHour: n(process.env.SMS_INTL_HOUR, 2),       /* cada otro país, por hora */
  intlDay: n(process.env.SMS_INTL_DAY, 5),         /* cada otro país, por día */
  intlTotal: n(process.env.SMS_INTL_TOTAL, 15),    /* todos los otros países juntos, por día */
  perRange: n(process.env.SMS_PER_RANGE, 4),       /* números distintos por rango, por día */
  convMin: 8, convRate: 0.25,                      /* otro país: con 8+ envíos y menos de 25 % confirmados → bloqueo */
  homeConvMin: 20, homeConvRate: 0.2               /* casa: con 20+ envíos y menos de 20 % → pausa de 6 h */
};
const KEY = 'club/sms-guard.json';

/* código de país de un número internacional (el más largo conocido primero: +1, +52, +502…) */
const KNOWN = ['1', '7', '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47', '48', '49', '51', '52', '53', '54',
  '55', '56', '57', '58', '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86', '90', '91', '92', '93', '94', '95', '98'];
export function countryOf(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (KNOWN.indexOf(d.slice(0, 2)) > -1) return d.slice(0, 2);
  if (KNOWN.indexOf(d.slice(0, 1)) > -1) return d.slice(0, 1);
  return d.slice(0, 3);   /* los de 3 dígitos (+502, +593, +971…) */
}
/* día y hora en Pachuca: los topes se reinician a la medianoche de aquí */
function clock(t) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false })
    .formatToParts(new Date(t)).forEach(x => { p[x.type] = x.value; });
  return { day: p.year + '-' + p.month + '-' + p.day, hour: p.hour === '24' ? '00' : p.hour };
}
function fresh(doc, now) {
  const { day } = clock(now);
  const d = doc && typeof doc === 'object' ? doc : {};
  const keepBlocks = {};
  Object.keys(d.blocked || {}).forEach(cc => { if (d.blocked[cc].until > now) keepBlocks[cc] = d.blocked[cc]; });
  const base = { day, total: 0, cc: {}, ranges: {}, rangeNoted: {}, blocked: keepBlocks, homePause: d.homePause && d.homePause.until > now ? d.homePause : null, events: (d.events || []).slice(-30) };
  return d.day === day ? { ...base, total: d.total || 0, cc: d.cc || {}, ranges: d.ranges || {}, rangeNoted: d.rangeNoted || {}, capNoted: !!d.capNoted } : base;
}
/* leer → cambiar → escribir con ifMatch: dos envíos al mismo tiempo nunca se cuentan como uno */
async function update(fn) {
  for (let i = 0; i < 6; i++) {
    const r = await getJSON(KEY);
    const doc = fresh(r && r.data, Date.now());
    const out = fn(doc);
    try {
      /* el último intento va sin ifMatch: un conteo un poco impreciso es mejor que dejar a todos sin su código */
      await putJSON(KEY, doc, r && i < 5 ? r.etag : undefined);
      return out;
    } catch (e) {
      if (!/precondition|ifmatch|412|conflict|etag mismatch/i.test((e && (e.name + ' ' + e.message)) || '') || i === 5) throw e;
      await new Promise(res => setTimeout(res, 50 + Math.random() * 200));
    }
  }
  return { ok: false, reason: 'ocupado' };
}
function event(doc, msg) { doc.events.push({ t: new Date().toISOString(), msg }); doc.events = doc.events.slice(-30); }

/* ¿se puede mandar un SMS a este número? Si sí, queda contado en el mismo paso. */
export async function reserve(phone) {
  const now = Date.now();
  const cc = countryOf(phone), home = cc === HOME, { hour } = clock(now);
  const range = String(phone).slice(0, -3), tail = String(phone).slice(-3);
  return update(doc => {
    if (ALLOW.length && ALLOW.indexOf(cc) < 0) return { ok: false, reason: 'pais', why: 'País fuera de SMS_COUNTRIES (+' + cc + ')' };
    if (doc.blocked[cc]) return { ok: false, reason: 'pais', why: 'País +' + cc + ' bloqueado: ' + doc.blocked[cc].why };
    if (home && doc.homePause) return { ok: false, reason: 'pausa', why: 'SMS en pausa: ' + doc.homePause.why };
    if (doc.total >= LIMITS.dailyMax) {
      if (!doc.capNoted) { event(doc, 'Se llegó al tope diario de ' + LIMITS.dailyMax + ' SMS. Hasta mañana el registro sigue sin SMS.'); doc.capNoted = true; }
      return { ok: false, reason: 'tope', why: 'Tope diario de ' + LIMITS.dailyMax + ' SMS' };
    }
    const c = doc.cc[cc] || (doc.cc[cc] = { s: 0, v: 0, h: {} });
    const inHour = c.h[hour] || 0;
    if (home ? (inHour >= LIMITS.homeHour || c.s >= LIMITS.homeDay) : (inHour >= LIMITS.intlHour || c.s >= LIMITS.intlDay)) {
      return { ok: false, reason: 'tope', why: 'Tope de +' + cc + ' (' + (inHour >= (home ? LIMITS.homeHour : LIMITS.intlHour) ? 'por hora' : 'por día') + ')' };
    }
    if (!home) {
      const intl = Object.keys(doc.cc).filter(k => k !== HOME).reduce((a, k) => a + doc.cc[k].s, 0);
      if (intl >= LIMITS.intlTotal) return { ok: false, reason: 'tope', why: 'Tope internacional de ' + LIMITS.intlTotal + ' SMS al día' };
    }
    /* huella del pumping: muchos envíos, casi nadie confirma */
    const rate = c.s ? c.v / c.s : 1;
    if (!home && c.s >= LIMITS.convMin && rate < LIMITS.convRate) {
      doc.blocked[cc] = { until: now + 864e5, why: c.s + ' códigos y solo ' + c.v + ' confirmados (posible SMS pumping)', at: new Date(now).toISOString() };
      event(doc, 'Bloqueé +' + cc + ' por 24 h: ' + doc.blocked[cc].why + '.');
      return { ok: false, reason: 'pais', why: 'País +' + cc + ' bloqueado: ' + doc.blocked[cc].why };
    }
    if (home && c.s >= LIMITS.homeConvMin && rate < LIMITS.homeConvRate) {
      doc.homePause = { until: now + 6 * 36e5, why: c.s + ' códigos y solo ' + c.v + ' confirmados hoy (posible ataque)', at: new Date(now).toISOString() };
      event(doc, 'Pausé el SMS 6 h: ' + doc.homePause.why + '. Mientras, el registro sigue sin confirmar el celular.');
      return { ok: false, reason: 'pausa', why: 'SMS en pausa: ' + doc.homePause.why };
    }
    const seen = doc.ranges[range] || [];
    if (seen.indexOf(tail) < 0 && seen.length >= LIMITS.perRange) {
      if (!doc.rangeNoted[range]) { doc.rangeNoted[range] = 1; event(doc, 'Frené un rango de números consecutivos: ' + range.slice(0, -2) + '••… (ya iban ' + seen.length + ' números hoy).'); }
      return { ok: false, reason: 'rango', why: 'Demasiados números del mismo rango' };
    }
    if (seen.indexOf(tail) < 0) doc.ranges[range] = seen.concat([tail]);
    c.s++; c.h[hour] = inHour + 1; doc.total++;
    return { ok: true };
  });
}
/* alguien escribió bien su código: cuenta para la conversión de su país */
export async function confirmed(phone) {
  const cc = countryOf(phone);
  try { await update(doc => { const c = doc.cc[cc] || (doc.cc[cc] = { s: 0, v: 0, h: {} }); c.v++; }); } catch { /* no es importante */ }
}
/* para el panel */
export async function guardReport() {
  const r = await getJSON(KEY).catch(() => null);
  const doc = fresh(r && r.data, Date.now());
  return { day: doc.day, total: doc.total, limits: LIMITS, home: HOME, allow: ALLOW,
    countries: Object.keys(doc.cc).map(k => ({ cc: k, sent: doc.cc[k].s, ok: doc.cc[k].v })).filter(c => c.sent || c.ok).sort((a, b) => b.sent - a.sent),
    blocked: Object.keys(doc.blocked).map(k => ({ cc: k, ...doc.blocked[k] })), homePause: doc.homePause, events: doc.events.slice(-10).reverse() };
}
export async function unblock(cc) {
  cc = String(cc || '').replace(/\D/g, '');
  return update(doc => {
    if (cc === HOME || cc === '') doc.homePause = null;
    if (cc) delete doc.blocked[cc];
    if (doc.cc[cc]) doc.cc[cc].s = doc.cc[cc].v;   /* empieza de nuevo su conversión */
    event(doc, 'Desbloqueado desde el panel: ' + (cc ? '+' + cc : 'pausa del SMS') + '.');
    return { ok: true };
  });
}
