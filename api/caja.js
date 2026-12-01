/* API de la caja: lo que usan los empleados en /caja.
   Todo lo que mueve puntos pasa por aquí y exige sesión de empleado (PIN → token firmado de 12 h). */
import { readBody, send, query } from './_lib.js';
import {
  clubReady, getConfig, getStaff, checkPin, staffToken, staffFromReq,
  readMember, writeMember, updateMember, memberView, readCardToken, cleanCode,
  getDir, searchDir, pushHistory, recoveryToken, randomSecret, newDeviceSecret,
  stampNotes, pushNotes, readPairToken, readPair, writePair,
  cleanWho, validWho, validPhone, normPhone, phoneOwner, createMember, rewardState, seenOp, rememberOp
} from './_club.js';
import crypto from 'node:crypto';
import { sendPush } from './_push.js';
import { walletRefresh, originOf } from './_wallet.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

/* avisa al celular del socio; si alguna suscripción ya no existe, se limpia */
async function notify(m, notes) {
  if (!notes.length || !(m.subs || []).length) return 0;
  try {
    const dead = await sendPush(m.subs, notes);
    if (dead.length) await updateMember(m.code, x => { x.subs = (x.subs || []).filter(s => dead.indexOf(s.endpoint) < 0); });
    return m.subs.length - dead.length;
  } catch (e) { console.error('push', e && e.message); return 0; }
}

/* lo que la caja ve de un socio: lo necesario para atenderlo, sin su teléfono completo */
function cajaView(m, cfg) {
  const v = memberView(m, cfg);
  return {
    code: v.code, name: v.name, pet: v.pet, points: v.points,
    totalStamps: v.totalStamps, totalRedeemed: v.totalRedeemed,
    lastStampAt: v.lastStampAt, createdAt: v.createdAt,
    phoneTail: (m.phone || '').slice(-4),
    available: v.available, next: v.next, goal: v.goal,
    history: v.history.slice(0, 6)
  };
}

export default async function handler(req, res) {
  if (!clubReady) return send(res, 200, { ok: false, ready: false, error: 'sin-almacenamiento' }, NO_STORE);
  const q = query(req);
  let body = {};
  if (req.method === 'POST') {
    try { body = await readBody(req); } catch { return send(res, 400, { ok: false, error: 'json' }, NO_STORE); }
  }
  const a = String(body.a || q.a || '');

  try {
    /* ── entrar con PIN ── */
    if (a === 'login') {
      const pin = String(body.pin || '').trim();
      const staff = await getStaff();
      const actives = staff.employees.filter(e => e.active !== false);
      const who = actives.find(e => checkPin(pin, e.pinHash));
      await new Promise(r => setTimeout(r, 350));      /* freno parejo contra adivinar PINs */
      if (!who) {
        return send(res, 401, { ok: false, error: actives.length ? 'pin' : 'sin-empleados' }, NO_STORE);
      }
      return send(res, 200, { ok: true, token: staffToken(who.id), name: who.name, hours: 12 }, NO_STORE);
    }

    /* todo lo demás exige sesión */
    const me = await staffFromReq(req);
    if (!me) return send(res, 401, { ok: false, error: 'sesion' }, NO_STORE);
    const cfg = await getConfig();

    if (a === 'me') return send(res, 200, { ok: true, me, config: cfg }, NO_STORE);

    /* ── encontrar al socio: por QR o por código tecleado ── */
    if (a === 'lookup') {
      let code = '', warn = '';
      if (body.token) {
        const t = readCardToken(body.token);
        if (!t) return send(res, 400, { ok: false, error: 'qr-invalido' }, NO_STORE);
        if (t.expired) warn = 'El QR del cliente ya venció. Pídele que actualice su tarjeta.';
        code = t.code;
      } else {
        code = cleanCode(body.code);
        if (code.length !== 6) return send(res, 400, { ok: false, error: 'codigo' }, NO_STORE);
      }
      const m = await readMember(code);
      if (!m) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      const mins = m.lastStampAt ? Math.floor((Date.now() - Date.parse(m.lastStampAt)) / 60000) : null;
      return send(res, 200, {
        ok: true, member: cajaView(m, cfg), warn,
        cooldown: (mins !== null && mins < cfg.cooldownMin) ? { mins, wait: cfg.cooldownMin - mins } : null
      }, NO_STORE);
    }

    if (a === 'search') {
      const dir = await getDir();
      const hits = searchDir(dir.list, body.q || q.q);
      return send(res, 200, { ok: true, results: hits.map(h => ({ code: h.c, name: h.n, pet: h.p, tail: h.t })) }, NO_STORE);
    }

    /* ── sumar sello ──
       Todo dentro de updateMember: si otra caja (o el cliente editando sus datos) escribió al mismo tiempo,
       se relee y se vuelve a decidir, así no se pierden sellos ni se cuelan dos por un doble toque. */
    if (a === 'stamp') {
      const withPet = !!body.withPet;
      const n = Math.max(1, Number(cfg.stampsPerVisit) || 1) + (withPet ? Math.max(0, Number(cfg.petBonus) || 0) : 0);
      let before = 0, notes = [];
      const r = await updateMember(body.code, m => {
        if (seenOp(m, body.op)) return { dup: true };   /* el mismo toque llegó dos veces: ya quedó contado */
        const mins = m.lastStampAt ? Math.floor((Date.now() - Date.parse(m.lastStampAt)) / 60000) : null;
        if (mins !== null && mins < cfg.cooldownMin && !body.override) return { mins, wait: cfg.cooldownMin - mins };
        const now = new Date().toISOString();
        before = m.points;
        m.points += n;
        m.totalStamps = (m.totalStamps || 0) + n;
        m.lastStampAt = now;
        pushHistory(m, { t: now, type: 'stamp', n, by: me.id, who: me.name, pet: withPet, ov: !!body.override });
        notes = stampNotes(before, m, cfg);
        pushNotes(m, notes);
        rememberOp(m, body.op);
      });
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      if (r.stop && r.stop.dup) return send(res, 200, { ok: true, added: n, withPet, notes: [], pushed: 0, repeated: true, member: cajaView(r.member, cfg) }, NO_STORE);
      if (r.stop) return send(res, 409, { ok: false, error: 'cooldown', ...r.stop }, NO_STORE);
      const [pushed] = await Promise.all([notify(r.member, notes), walletRefresh(r.member, notes, originOf(req))]);
      return send(res, 200, { ok: true, added: n, withPet, notes, pushed, member: cajaView(r.member, cfg) }, NO_STORE);
    }

    /* ── canjear recompensa ── */
    /* Premio intermedio (el del perrito): se marca canjeado, los sellos se quedan. Premio mayor: la tarjeta
       vuelve a empezar (se restan los sellos de la meta, los que sobran se conservan) y cualquier premio
       intermedio que no se canjeó se guarda para la siguiente visita. Todo con ifMatch y sin doble canje. */
    if (a === 'redeem') {
      let item = null;
      const r = await updateMember(body.code, m => {
        if (seenOp(m, body.op)) return { dup: true };
        const st = rewardState(m, cfg);
        item = st.available.find(x => x.id === body.rewardId) || null;
        if (!item) {
          const rw = st.rewards.find(x => x.id === body.rewardId);
          return rw && m.points < rw.points ? { error: 'puntos', need: rw.points - m.points } : { error: 'ya-canjeado' };
        }
        const now = new Date().toISOString();
        let n = 0;
        if (item.saved) {
          m.bank = (m.bank || []).filter(b => b.key !== item.id);
        } else if (item.final) {
          st.available.filter(x => !x.saved && x.id !== item.id).forEach(x => {
            m.bank = (m.bank || []).concat([{ key: x.id + '@' + crypto.randomBytes(3).toString('hex'), id: x.id, name: x.name, kind: x.kind, at: now }]);
          });
          n = -st.goal;
          m.points = Math.max(0, m.points - st.goal);
          m.claimed = [];
        } else {
          m.claimed = (m.claimed || []).concat([item.id]);
        }
        m.totalRedeemed = (m.totalRedeemed || 0) + 1;
        pushHistory(m, { t: now, type: 'redeem', n, reward: item.id, label: item.name, by: me.id, who: me.name });
        rememberOp(m, body.op);
      });
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      if (r.stop && r.stop.dup) return send(res, 200, { ok: true, repeated: true, member: cajaView(r.member, cfg) }, NO_STORE);
      if (r.stop) return send(res, 409, { ok: false, ...r.stop }, NO_STORE);
      await walletRefresh(r.member, [], originOf(req));
      return send(res, 200, { ok: true, reward: { id: item.id, name: item.name, final: !!item.final }, member: cajaView(r.member, cfg) }, NO_STORE);
    }

    /* ── QR para que el cliente recupere su tarjeta en un celular nuevo (sirve una sola vez) ── */
    if (a === 'recovery') {
      const id = randomSecret(6);
      const r = await updateMember(body.code, m => { m.recId = id; });
      if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
      const rt = recoveryToken(r.member.code, id, 10);
      return send(res, 200, { ok: true, rt, minutes: 10, name: r.member.name || r.member.pet }, NO_STORE);
    }

    /* ── el cliente mostró el QR de «vincular este celular» ── */
    if (a === 'pair-look') {
      const t = readPairToken(body.pt);
      if (!t) return send(res, 400, { ok: false, error: 'qr-invalido' }, NO_STORE);
      const p = await readPair(t.id);
      if (t.expired || !p || p.status !== 'waiting' || p.exp < Date.now()) return send(res, 410, { ok: false, error: 'pase-vencido' }, NO_STORE);
      if (!p.scannedAt) { p.scannedAt = new Date().toISOString(); await writePair(p); }   /* el celular muestra «el barista ya lo escaneó» */
      return send(res, 200, { ok: true, askPhone: !!cfg.askPhone }, NO_STORE);
    }
    if (a === 'pair') {
      const t = readPairToken(body.pt);
      if (!t || t.expired) return send(res, 410, { ok: false, error: 'pase-vencido' }, NO_STORE);
      const p = await readPair(t.id);
      if (!p || p.status !== 'waiting' || p.exp < Date.now()) return send(res, 410, { ok: false, error: 'pase-vencido' }, NO_STORE);
      let m, secret, created = false;
      if (body.code) {
        /* ligar a una tarjeta que ya existe: el celular anterior deja de tenerla, como en «cambió de celular» */
        const r = await updateMember(body.code, x => { secret = newDeviceSecret(x); });
        if (!r.member) return send(res, 404, { ok: false, error: 'no-existe' }, NO_STORE);
        m = r.member;
      } else {
        const who = cleanWho(body.name, body.pet);
        if (!validWho(who)) return send(res, 400, { ok: false, error: 'nombre' }, NO_STORE);
        const phone = normPhone(body.phone);
        if ((cfg.askPhone || phone) && !validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
        const owner = phone ? await phoneOwner(phone) : null;
        if (owner) return send(res, 409, { ok: false, error: 'telefono-existe', code: owner }, NO_STORE);
        let c;
        try { c = await createMember({ name: who.name, pet: who.pet, phone }); }
        catch (e) { if (e && e.code === 'telefono-existe') return send(res, 409, { ok: false, error: 'telefono-existe', code: e.owner }, NO_STORE); throw e; }
        m = c.member; secret = c.secret; created = true;
        pushHistory(m, { t: new Date().toISOString(), type: 'note', n: 0, who: me.name, label: 'Alta en caja' });
        await writeMember(m);
      }
      await writePair({ ...p, status: 'done', code: m.code, secret, created, by: me.name, doneAt: new Date().toISOString() });
      return send(res, 200, { ok: true, created, member: cajaView(m, cfg) }, NO_STORE);
    }

    return send(res, 400, { ok: false, error: 'accion' }, NO_STORE);
  } catch (e) {
    console.error('caja', a, e && e.message);
    return send(res, 500, { ok: false, error: 'servidor', message: e && e.message }, NO_STORE);
  }
}
