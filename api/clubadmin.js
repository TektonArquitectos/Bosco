/* Administración del Club: configuración, empleados, métricas y exportación.
   Exige el token del panel de admin (la misma contraseña del menú). */
import { readBody, send, query, authed } from './_lib.js';
import {
  clubReady, clubEnvReport, getConfig, saveConfig, DEFAULT_CONFIG, checkPin,
  getStaff, saveStaff, hashPin, getDir, readMember, updateMember,
  removeDirEntry, delKey, listKeys, cleanCode, normPhone, validPhone
} from './_club.js';
import crypto from 'node:crypto';
import { walletReport, walletRefresh, originOf } from './_wallet.js';
import { smsReport, smsStatus, sendTest } from './_sms.js';
import { unblock } from './_smsguard.js';

const NO_STORE = { 'Cache-Control': 'no-store' };
const uid = () => crypto.randomBytes(6).toString('hex');
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function cleanConfig(raw) {
  const c = { ...DEFAULT_CONFIG };
  c.cardTitle = str(raw.cardTitle, 40) || DEFAULT_CONFIG.cardTitle;
  c.cardLine = str(raw.cardLine, 90);
  c.stampsPerVisit = num(raw.stampsPerVisit, 1, 1, 5);
  c.petBonus = num(raw.petBonus, 1, 0, 5);
  c.welcomeStamps = num(raw.welcomeStamps, 1, 0, 5);
  c.cooldownMin = num(raw.cooldownMin, 90, 0, 1440);
  c.askPhone = !!raw.askPhone;
  c.privacy = str(raw.privacy, 1200) || DEFAULT_CONFIG.privacy;
  const seen = new Set();
  c.rewards = (Array.isArray(raw.rewards) ? raw.rewards : []).slice(0, 8).map((r, i) => {
    let id = str(r.id, 20).toLowerCase().replace(/[^a-z0-9-]/g, '') || ('premio' + (i + 1));
    while (seen.has(id)) id += 'x';
    seen.add(id);
    return { id, name: str(r.name, 60) || 'Recompensa', points: num(r.points, 10, 1, 99), kind: r.kind === 'pet' ? 'pet' : 'drink', active: r.active !== false };
  }).filter(r => r.name);
  if (!c.rewards.length) c.rewards = DEFAULT_CONFIG.rewards;
  return c;
}

export default async function handler(req, res) {
  if (!authed(req)) return send(res, 401, { ok: false, error: 'sesion' }, NO_STORE);
  const q = query(req);
  let body = {};
  if (req.method === 'POST') {
    try { body = await readBody(req); } catch { return send(res, 400, { ok: false, error: 'json' }, NO_STORE); }
  }
  const a = String(body.a || q.a || 'all');

  if (!clubReady) {
    return send(res, 200, { ok: true, ready: false, env: clubEnvReport(), config: DEFAULT_CONFIG, staff: [], stats: null }, NO_STORE);
  }

  try {
    if (a === 'all') {
      const [cfg, staff, dir] = await Promise.all([getConfig(), getStaff(), getDir()]);
      return send(res, 200, {
        ok: true, ready: true, env: clubEnvReport(), config: cfg, sms: { ...smsReport(), ...(await smsStatus()) }, wallet: walletReport(),
        staff: staff.employees.map(e => ({ id: e.id, name: e.name, active: e.active !== false, createdAt: e.createdAt })),
        members: dir.list.length
      }, NO_STORE);
    }

    if (a === 'config') { const c = cleanConfig(body.config || {}); await saveConfig(c); return send(res, 200, { ok: true, config: c }, NO_STORE); }

    /* ── empleados: los PIN llegan en claro una sola vez y se guardan con scrypt ── */
    if (a === 'staff') {
      const staff = await getStaff();
      const byId = new Map(staff.employees.map(e => [e.id, e]));
      const list = (Array.isArray(body.employees) ? body.employees : []).slice(0, 30).map(e => {
        const prev = e.id ? byId.get(e.id) : null;
        const pin = String(e.pin || '').trim();
        if (pin && !/^\d{4,8}$/.test(pin)) throw Object.assign(new Error('pin-formato'), { code: 'pin-formato' });
        return {
          id: e.id || uid(),
          name: str(e.name, 40) || 'Empleado',
          active: e.active !== false,
          createdAt: (prev && prev.createdAt) || new Date().toISOString(),
          pinHash: pin ? hashPin(pin) : (prev ? prev.pinHash : ''),
          _pin: pin
        };
      }).filter(e => e.pinHash);
      /* dos empleados no pueden compartir PIN: el login identifica por PIN (antes solo lo decía este comentario) */
      for (const e of list) {
        if (!e._pin) continue;
        if (list.some(o => o !== e && (o._pin ? o._pin === e._pin : checkPin(e._pin, o.pinHash)))) throw Object.assign(new Error('pin-repetido'), { code: 'pin-repetido' });
      }
      list.forEach(e => { delete e._pin; });
      await saveStaff({ employees: list });
      return send(res, 200, { ok: true, staff: list.map(e => ({ id: e.id, name: e.name, active: e.active, createdAt: e.createdAt })) }, NO_STORE);
    }

    /* ── métricas: lee todos los socios (operación ocasional, solo del panel) ── */
    if (a === 'stats') {
      const keys = await listKeys('club/c/');
      const codes = keys.map(k => (k.key.split('/').pop() || '').replace(/\.json$/, '')).filter(c => c.length === 6);
      const members = [];
      for (let i = 0; i < codes.length; i += 12) {
        const chunk = await Promise.all(codes.slice(i, i + 12).map(c => readMember(c).catch(() => null)));
        chunk.forEach(m => { if (m) members.push(m); });
      }
      const now = Date.now(), day = 864e5;
      const since = d => now - d * day;
      let stamps30 = 0, redeem30 = 0, stampsAll = 0, redeemAll = 0;
      const risk = [], top = [];
      members.forEach(m => {
        (m.history || []).forEach(h => {
          /* el sello de bienvenida también es un sello otorgado */
          if ((h.type === 'stamp' || h.type === 'join') && h.n > 0) { stampsAll += h.n; if (Date.parse(h.t) > since(30)) stamps30 += h.n; }
          if (h.type === 'redeem') { redeemAll++; if (Date.parse(h.t) > since(30)) redeem30++; }
        });
        const last = m.lastStampAt ? Date.parse(m.lastStampAt) : Date.parse(m.createdAt);
        if (last < since(14)) risk.push({ code: m.code, name: m.name, days: Math.floor((now - last) / day), points: m.points });
        top.push({ code: m.code, name: m.name, pet: m.pet, phone: m.phone || '', phoneOk: !!m.phoneVerifiedAt, points: m.points, visits: m.totalStamps || 0, redeemed: m.totalRedeemed || 0, last: m.lastStampAt, joined: m.createdAt });
      });
      top.sort((a, b) => b.visits - a.visits);
      risk.sort((a, b) => b.days - a.days);
      return send(res, 200, {
        ok: true,
        total: members.length,
        new30: members.filter(m => Date.parse(m.createdAt) > since(30)).length,
        active30: members.filter(m => m.lastStampAt && Date.parse(m.lastStampAt) > since(30)).length,
        stamps30, redeem30, stampsAll, redeemAll,
        risk: risk.slice(0, 40), members: top.slice(0, 400)
      }, NO_STORE);
    }

    /* ── «Enviar SMS de prueba»: confirma que Twilio quedó bien conectado ── */
    if (a === 'sms-test') {
      const phone = normPhone(body.phone);
      if (!validPhone(phone)) return send(res, 400, { ok: false, why: 'Escribe un celular válido (10 dígitos, o +código del país).' }, NO_STORE);
      return send(res, 200, await sendTest(phone), NO_STORE);
    }
    /* quitar un bloqueo de la defensa contra SMS pumping (un país, o la pausa del país de casa) */
    if (a === 'sms-unblock') return send(res, 200, await unblock(body.cc), NO_STORE);

    /* ── borrar un socio (derecho de cancelación) ── */
    if (a === 'forget') {
      const code = cleanCode(body.code);
      if (code.length !== 6) return send(res, 400, { ok: false, error: 'codigo' }, NO_STORE);
      await delKey('club/c/' + code + '.json');
      await removeDirEntry(code);
      return send(res, 200, { ok: true }, NO_STORE);
    }

    /* ── ajustar puntos a mano, cuando algo salió mal en el mostrador ── */
    if (a === 'adjust') {
      const n = num(body.n, 0, -99, 99);
      if (!n) return send(res, 400, { ok: false, error: 'cantidad' }, NO_STORE);
      const r = await updateMember(body.code, m => {
        m.points = Math.max(0, m.points + n);
        if (n > 0) m.totalStamps = (m.totalStamps || 0) + n;
        m.history = (m.history || []).concat([{ t: new Date().toISOString(), type: 'adjust', n, who: 'Panel' }]).slice(-400);
      });
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      await walletRefresh(r.member, [], originOf(req));
      return send(res, 200, { ok: true, points: r.member.points }, NO_STORE);
    }

    return send(res, 400, { ok: false, error: 'accion' }, NO_STORE);
  } catch (e) {
    console.error('clubadmin', a, e && e.message);
    const code = e && /^pin-/.test(e.code || '') ? 400 : 500;
    return send(res, code, { ok: false, error: e && e.code ? e.code : 'servidor', message: e && e.message }, NO_STORE);
  }
}
