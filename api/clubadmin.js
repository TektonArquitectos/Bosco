/* Administración del Club: configuración, empleados, métricas y exportación.
   Exige el token del panel de admin (la misma contraseña del menú). */
import { readBody, send, query, authed } from './_lib.js';
import {
  clubReady, clubEnvReport, getConfig, saveConfig, DEFAULT_CONFIG, checkPin,
  getStaff, saveStaff, hashPin, getDir, readMember, updateMember,
  removeDirEntry, delKey, listKeys, cleanCode, normPhone, validPhone,
  readAllMembers, duplicateGroups, rebuildIndex, mergeMembers, claimPhone, releasePhone, putDirEntry,
  cleanWho, validWho, memberView, logEvent, readEvents, pushHistory, mxDay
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
      /* los socios se cuentan por sus tarjetas (la fuente de verdad), no por el directorio de búsqueda */
      const [cfg, staff, keys] = await Promise.all([getConfig(), getStaff(), listKeys('club/c/')]);
      return send(res, 200, {
        ok: true, ready: true, env: clubEnvReport(), config: cfg, sms: { ...smsReport(), ...(await smsStatus()) }, wallet: walletReport(),
        staff: staff.employees.map(e => ({ id: e.id, name: e.name, active: e.active !== false, createdAt: e.createdAt })),
        members: keys.filter(k => /\/[A-Z0-9]{6}\.json$/.test(k.key)).length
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
      const members = await readAllMembers();
      /* si el directorio de búsqueda no cuadra con las tarjetas, se rehace solo (así la caja encuentra a todos) */
      const dir = await getDir();
      let repaired = null;
      if (dir.list.length !== members.length || members.some(m => !dir.list.find(e => e.c === m.code))) {
        repaired = await rebuildIndex(members).catch(e => { console.error('club repair', e && e.message); return null; });
        if (repaired) await logEvent('repair', { who: 'Panel', msg: 'Directorio rehecho: ' + repaired.members + ' tarjetas (antes ' + dir.list.length + ')' });
      }
      const dups = duplicateGroups(members).map(g => ({
        phone: g.phone,
        members: g.members.map(m => ({ code: m.code, name: m.name, pet: m.pet, points: m.points, visits: m.totalStamps || 0, redeemed: m.totalRedeemed || 0, phoneOk: !!m.phoneVerifiedAt, joined: m.createdAt, last: m.lastStampAt }))
      }));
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
        risk: risk.slice(0, 40), members: top.slice(0, 400), duplicates: dups, repaired
      }, NO_STORE);
    }

    /* ── historial: qué pasó en el Club, de las tarjetas y de la bitácora ── */
    if (a === 'history') {
      const days = num(body.days || q.days, 7, 1, 120);
      const from = Date.now() - days * 864e5;
      const [members, events] = await Promise.all([readAllMembers(), readEvents(days)]);
      const items = [];
      members.forEach(m => {
        (m.history || []).forEach(h => {
          const t = Date.parse(h.t);
          if (!(t >= from)) return;
          items.push({ t: h.t, type: h.type, n: h.n || 0, code: m.code, name: m.name || m.pet || '', who: h.who || '', label: h.label || '', pet: !!h.pet, ov: !!h.ov });
        });
      });
      events.forEach(e => { if (Date.parse(e.t) >= from) items.push({ ...e, ev: true }); });
      items.sort((x, y) => String(y.t).localeCompare(String(x.t)));
      /* resumen: por día y por empleado */
      const byDay = {}, byWho = {};
      let joins = 0, stamps = 0, redeems = 0, adjusts = 0, smsSent = 0, smsBlocked = 0, errors = 0;
      items.forEach(it => {
        const dd = mxDay(Date.parse(it.t));
        const D = byDay[dd] || (byDay[dd] = { day: dd, joins: 0, stamps: 0, redeems: 0 });
        if (it.type === 'join') { joins++; D.joins++; }
        else if (it.type === 'stamp') {
          stamps += it.n; D.stamps += it.n;
          const W = byWho[it.who || '—'] || (byWho[it.who || '—'] = { who: it.who || '—', stamps: 0, visits: 0, redeems: 0 });
          W.stamps += it.n; W.visits++;
        } else if (it.type === 'redeem') {
          redeems++; D.redeems++;
          const W = byWho[it.who || '—'] || (byWho[it.who || '—'] = { who: it.who || '—', stamps: 0, visits: 0, redeems: 0 });
          W.redeems++;
        } else if (it.type === 'adjust') adjusts++;
        else if (it.type === 'sms') smsSent++;
        else if (it.type === 'sms-frenado') smsBlocked++;
        else if (it.type === 'error') errors++;
      });
      return send(res, 200, {
        ok: true, days,
        summary: { joins, stamps, redeems, adjusts, smsSent, smsBlocked, errors },
        byDay: Object.values(byDay).sort((x, y) => y.day.localeCompare(x.day)),
        byWho: Object.values(byWho).sort((x, y) => y.stamps - x.stamps),
        items: items.slice(0, 600)
      }, NO_STORE);
    }

    /* ── un socio: todo lo que el panel necesita para verlo y cambiarlo ── */
    if (a === 'member') {
      const m = await readMember(body.code || q.code);
      if (!m) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      const cfg = await getConfig();
      const v = memberView(m, cfg);
      return send(res, 200, { ok: true, member: { ...v, history: (m.history || []).slice().reverse(), phoneOk: !!m.phoneVerifiedAt, apple: (m.apple || []).length, google: !!m.gw } }, NO_STORE);
    }

    /* ── corregir los datos de un socio desde el panel ── */
    if (a === 'edit') {
      const code = cleanCode(body.code);
      const cur = await readMember(code);
      if (!cur) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      const who = cleanWho(body.name, body.pet);
      if (!validWho(who)) return send(res, 400, { ok: false, error: 'nombre' }, NO_STORE);
      const phone = normPhone(body.phone);
      if (phone && !validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
      const newPhone = phone !== normPhone(cur.phone);
      if (newPhone && phone) {
        const taken = await claimPhone(phone, code);
        if (taken) return send(res, 409, { ok: false, error: 'telefono-existe', owner: taken }, NO_STORE);
      }
      const changes = [];
      if (who.name !== (cur.name || '')) changes.push('nombre');
      if (who.pet !== (cur.pet || '')) changes.push('perrito');
      if (newPhone) changes.push('celular');
      const r = await updateMember(code, m => {
        m.name = who.name; m.pet = who.pet;
        if (newPhone) { m.phone = phone; delete m.phoneVerifiedAt; }   /* un número puesto a mano no está confirmado */
        if (changes.length) pushHistory(m, { t: new Date().toISOString(), type: 'note', n: 0, who: 'Panel', label: 'Datos corregidos: ' + changes.join(', ') });
      });
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      if (newPhone && cur.phone) await releasePhone(cur.phone, code).catch(() => {});
      await putDirEntry(r.member).catch(() => {});
      if (changes.length) await logEvent('edit', { who: 'Panel', code, name: r.member.name || r.member.pet, msg: 'Cambió ' + changes.join(', ') });
      await walletRefresh(r.member, [], originOf(req));
      return send(res, 200, { ok: true }, NO_STORE);
    }

    /* ── unir tarjetas duplicadas (mismo celular) en una sola ── */
    if (a === 'merge') {
      const keep = cleanCode(body.keep);
      const others = (Array.isArray(body.codes) ? body.codes : []).map(cleanCode).filter(c => c.length === 6 && c !== keep);
      if (keep.length !== 6 || !others.length) return send(res, 400, { ok: false, error: 'codigo' }, NO_STORE);
      const r = await mergeMembers(keep, others, 'Panel');
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      await logEvent('merge', { who: 'Panel', code: keep, name: r.member.name || r.member.pet, msg: 'Se unieron ' + r.merged + ' tarjeta(s) en ' + keep + ': ' + (r.removed || []).join(', ') });
      return send(res, 200, { ok: true, merged: r.merged, points: r.member.points }, NO_STORE);
    }

    /* ── rehacer el directorio y el índice de celulares a partir de las tarjetas ── */
    if (a === 'repair') {
      const r = await rebuildIndex();
      await logEvent('repair', { who: 'Panel', msg: 'Directorio rehecho a mano: ' + r.members + ' tarjetas' });
      return send(res, 200, { ok: true, ...r }, NO_STORE);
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
      const m = await readMember(code);
      await delKey('club/c/' + code + '.json');
      await removeDirEntry(code);
      if (m && m.phone) await releasePhone(m.phone, code).catch(() => {});
      await logEvent('forget', { who: 'Panel', code, name: m ? (m.name || m.pet || '') : '', msg: 'Tarjeta borrada' + (m ? ' (tenía ' + m.points + ' sellos)' : '') });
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
      await logEvent('adjust', { who: 'Panel', code: r.member.code, name: r.member.name || r.member.pet, n, msg: (n > 0 ? '+' : '') + n + ' sello(s) a mano' + (body.why ? ': ' + str(body.why, 80) : '') });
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
