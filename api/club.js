/* API pública del Club Bosco: lo que usan la tarjeta del cliente (/club) y la pestaña del menú.
   Nada aquí puede sumar puntos: eso solo lo hace /api/caja con sesión de empleado. */
import { readBody, send, query, readDoc, signed } from './_lib.js';
import {
  clubReady, getConfig, publicConfig, createMember, readMember, updateMember,
  memberAuth, memberView, cardToken, CARD_TOKEN_MIN, newDeviceSecret,
  readRecoveryToken, putDirEntry, normPhone, cleanWho, validWho, validPhone, phoneOwner,
  createPair, readPair, dropPair, pairAuth, PAIR_MIN, getJSON, putJSON, claimPhone, releasePhone, logEvent
} from './_club.js';
import crypto from 'node:crypto';
import { publicKey, cleanSub, sendPush } from './_push.js';
import { smsMode, startOtp, checkOtp, clientIp } from './_sms.js';
import { walletLinks, walletRefresh, originOf } from './_wallet.js';

const hostOf = req => String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().replace(/:\d+$/, '');

const NO_STORE = { 'Cache-Control': 'no-store' };
const hashKey = s => crypto.createHash('sha256').update('ip:' + s).digest('hex').slice(0, 24);

/* Un sello de página: para registrarse hay que haber cargado /club en los últimos 30 min.
   No es seguridad fuerte, solo le quita lo trivial a un alta automatizada. */
const nonceWindow = () => Math.floor(Date.now() / 18e5);
const makeNonce = () => nonceWindow() + '.' + signed('club-nonce:' + nonceWindow());
function validNonce(n) {
  const [w, sig] = String(n || '').split('.');
  const now = nonceWindow();
  if (!(Number(w) === now || Number(w) === now - 1)) return false;
  return sig === signed('club-nonce:' + w);
}

/* Respaldo de la tarjeta en una cookie del servidor. Safari borra el localStorage de los sitios que no se
   visitan en 7 días, y con él se iba la tarjeta; una cookie HttpOnly puesta por el servidor no tiene ese
   tope. Si el celular perdió su copia, al abrir la tarjeta se recupera sola. */
const COOKIE = 'bosco_club';
function isHttps(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  const host = String(req.headers.host || '');
  return proto === 'https' || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
function cardCookie(req, code, secret) {
  const v = code ? code + '.' + secret : '';
  return COOKIE + '=' + v + '; Path=/api/club; HttpOnly; SameSite=Lax; Max-Age=' + (code ? 400 * 86400 : 0) + (isHttps(req) ? '; Secure' : '');
}
function readCookie(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)bosco_club=([A-Z0-9]{6})\.([\w-]{10,80})/);
  return m ? { code: m[1], secret: m[2] } : null;
}
function cardPayload(m, cfg, extra) {
  return { ok: true, member: memberView(m, cfg), token: cardToken(m.code), tokenMin: CARD_TOKEN_MIN, config: publicConfig(cfg), wallet: walletLinks(m), ...extra };
}

export default async function handler(req, res) {
  if (!clubReady) {
    return send(res, 200, { ok: false, ready: false, error: 'sin-almacenamiento' }, NO_STORE);
  }
  const q = query(req);
  let body = {};
  if (req.method === 'POST') {
    try { body = await readBody(req); } catch { return send(res, 400, { ok: false, error: 'json' }, NO_STORE); }
  }
  const a = String(body.a || q.a || 'boot');

  try {
    if (a === 'boot') {
      const cfg = await getConfig();
      let season = 'normal';
      try { const doc = await readDoc(false); if (doc && doc.season) season = doc.season; } catch { /* menú aparte */ }
      const out = { ok: true, ready: true, config: publicConfig(cfg), season, nonce: makeNonce(), pushKey: await publicKey(), sms: smsMode };
      /* el celular dice que no tiene tarjeta guardada: ¿la tenemos en la cookie? */
      if (q.restore === '1') {
        const c = readCookie(req);
        if (c) {
          const m = await readMember(c.code);
          if (m && memberAuth(m, c.secret)) out.restore = { code: c.code, secret: c.secret };
        }
      }
      return send(res, 200, out, NO_STORE);
    }

    /* alta en dos pasos: join-start revisa los datos y manda el SMS; join llega con el código y crea */
    if (a === 'join-start' || a === 'join') {
      if (!validNonce(body.nonce)) return send(res, 400, { ok: false, error: 'nonce' }, NO_STORE);
      if (body.trampa) return send(res, 400, { ok: false, error: 'bot' }, NO_STORE);   /* honeypot */
      const who = cleanWho(body.name, body.pet);
      if (!validWho(who)) return send(res, 400, { ok: false, error: 'nombre' }, NO_STORE);
      const cfg = await getConfig();
      const phone = normPhone(body.phone);
      if ((cfg.askPhone || phone) && !validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
      if (phone && await phoneOwner(phone)) return send(res, 409, { ok: false, error: 'telefono-existe' }, NO_STORE);
      if (a === 'join-start') {
        if (!phone) return send(res, 200, { ok: true, skipped: true }, NO_STORE);
        const r = await startOtp(phone, 'join', { ip: clientIp(req), host: hostOf(req) });
        return send(res, 200, r, NO_STORE);
      }
      const ver = phone ? await checkOtp(phone, 'join', body.otp) : false;
      let made;
      try { made = await createMember({ name: who.name, pet: who.pet, phone, verified: ver === true && smsMode !== 'off' }); }
      catch (e) {
        /* otra alta con el mismo celular ganó un instante antes (doble toque): no se crea una segunda tarjeta */
        if (e && e.code === 'telefono-existe') return send(res, 409, { ok: false, error: 'telefono-existe' }, NO_STORE);
        throw e;
      }
      const { member, secret } = made;
      return send(res, 200, cardPayload(member, cfg, { code: member.code, secret }),
        { ...NO_STORE, 'Set-Cookie': cardCookie(req, member.code, secret) });
    }

    /* volver a entrar con el celular: «¿quieres reingresar? introduce este código» */
    /* Volver a entrar SIN SMS (mientras no haya SMS conectado): el código de socio + el celular con el que se
       registró, los dos tienen que coincidir. Con SMS conectado esta puerta se cierra y se usa el código por SMS.
       Freno contra adivinar: 5 intentos fallidos por tarjeta al día y 20 por conexión por hora. */
    if (a === 'login-code') {
      if (smsMode === 'sns' || smsMode === 'twilio') return send(res, 400, { ok: false, error: 'usa-sms' }, NO_STORE);
      if (!validNonce(body.nonce)) return send(res, 400, { ok: false, error: 'nonce' }, NO_STORE);
      const code = String(body.code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      const phone = normPhone(body.phone);
      if (code.length !== 6 || !validPhone(phone)) return send(res, 400, { ok: false, error: 'datos' }, NO_STORE);
      const now = Date.now(), ipK = 'club/login/ip-' + hashKey(clientIp(req)) + '.json', cK = 'club/login/c-' + code + '.json';
      const [ipR, cR] = await Promise.all([getJSON(ipK), getJSON(cK)]);
      const ipHits = ((ipR && ipR.data && ipR.data.t) || []).filter(t => now - t < 36e5);
      const cFails = ((cR && cR.data && cR.data.t) || []).filter(t => now - t < 864e5);
      if (ipHits.length >= 20 || cFails.length >= 5) return send(res, 429, { ok: false, error: 'limite' }, NO_STORE);
      await putJSON(ipK, { t: ipHits.concat([now]) });
      const m = await readMember(code);
      if (!m || !m.phone || m.phone !== phone) {
        await putJSON(cK, { t: cFails.concat([now]) });
        return send(res, 401, { ok: false, error: 'no-coincide', left: Math.max(0, 4 - cFails.length) }, NO_STORE);
      }
      let secret = '';
      const r = await updateMember(code, x => { secret = newDeviceSecret(x); });
      const cfg = await getConfig();
      return send(res, 200, cardPayload(r.member, cfg, { code: r.member.code, secret }),
        { ...NO_STORE, 'Set-Cookie': cardCookie(req, r.member.code, secret) });
    }

    if (a === 'login-start' || a === 'login') {
      if (smsMode === 'off') return send(res, 400, { ok: false, error: 'sin-sms' }, NO_STORE);
      const phone = normPhone(body.phone);
      if (!validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
      const owner = await phoneOwner(phone);
      if (!owner) return send(res, 404, { ok: false, error: 'sin-tarjeta' }, NO_STORE);
      if (a === 'login-start') {
        if (!validNonce(body.nonce)) return send(res, 400, { ok: false, error: 'nonce' }, NO_STORE);
        return send(res, 200, await startOtp(phone, 'login', { ip: clientIp(req), host: hostOf(req) }), NO_STORE);
      }
      await checkOtp(phone, 'login', body.otp);
      let secret = '';
      const r = await updateMember(owner, m => { secret = newDeviceSecret(m); m.phoneVerifiedAt = new Date().toISOString(); });
      if (!r.member) return send(res, 404, { ok: false, error: 'sin-tarjeta' }, NO_STORE);
      const cfg = await getConfig();
      return send(res, 200, cardPayload(r.member, cfg, { code: r.member.code, secret }),
        { ...NO_STORE, 'Set-Cookie': cardCookie(req, r.member.code, secret) });
    }

    if (a === 'card' || a === 'token' || a === 'profile' || a === 'phone-start' || a === 'push-sub' || a === 'push-off') {
      const m = await readMember(body.code);
      if (!m || !memberAuth(m, body.secret)) return send(res, 401, { ok: false, error: 'tarjeta' }, NO_STORE);
      const cfg = await getConfig();

      if (a === 'token') {
        return send(res, 200, { ok: true, token: cardToken(m.code), tokenMin: CARD_TOKEN_MIN, points: m.points }, NO_STORE);
      }
      if (a === 'card') return send(res, 200, cardPayload(m, cfg), NO_STORE);

      if (a === 'profile') {
        const who = cleanWho(body.name, body.pet);
        if (!validWho(who)) return send(res, 400, { ok: false, error: 'nombre' }, NO_STORE);
        const phone = normPhone(body.phone);
        if ((cfg.askPhone || phone) && !validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
        const newPhone = phone && phone !== m.phone;
        if (newPhone) {
          const owner = await phoneOwner(phone);
          if (owner && owner !== m.code) return send(res, 409, { ok: false, error: 'telefono-existe' }, NO_STORE);
          await checkOtp(phone, 'phone', body.otp);   /* un celular nuevo también se confirma por SMS */
          const taken = await claimPhone(phone, m.code);
          if (taken) return send(res, 409, { ok: false, error: 'telefono-existe' }, NO_STORE);
        }
        const r = await updateMember(m.code, x => {
          if (!memberAuth(x, body.secret)) return 'tarjeta';
          x.name = who.name; x.pet = who.pet; x.phone = phone;
          if (newPhone && smsMode !== 'off') x.phoneVerifiedAt = new Date().toISOString();
        });
        if (!r.member || r.stop) return send(res, 401, { ok: false, error: 'tarjeta' }, NO_STORE);
        if (newPhone && m.phone) await releasePhone(m.phone, m.code).catch(() => {});   /* el número viejo queda libre */
        await putDirEntry(r.member).catch(e => console.error('club dir', e && e.message));
        await walletRefresh(r.member, [], originOf(req));
        return send(res, 200, cardPayload(r.member, cfg), NO_STORE);
      }

      if (a === 'phone-start') {
        const phone = normPhone(body.phone);
        if (!validPhone(phone)) return send(res, 400, { ok: false, error: 'telefono' }, NO_STORE);
        const owner = await phoneOwner(phone);
        if (owner && owner !== m.code) return send(res, 409, { ok: false, error: 'telefono-existe' }, NO_STORE);
        return send(res, 200, await startOtp(phone, 'phone', { ip: clientIp(req), host: hostOf(req) }), NO_STORE);
      }

      if (a === 'push-sub') {
        const sub = cleanSub(body.sub);
        if (!sub) return send(res, 400, { ok: false, error: 'suscripcion' }, NO_STORE);
        const r = await updateMember(m.code, x => {
          x.subs = (x.subs || []).filter(s => s.endpoint !== sub.endpoint).concat([{ ...sub, at: new Date().toISOString() }]).slice(-5);
        });
        /* el primer aviso llega en el momento: así el cliente sabe que quedó bien */
        const dead = await sendPush([sub], [{ kind: 'hola', title: 'Avisos activados 🐾', body: 'Te avisaremos cuando ganes un premio o te falten pocos sellos.' }]).catch(() => []);
        return send(res, 200, { ok: true, push: (r.member.subs || []).length, delivered: !dead.length }, NO_STORE);
      }
      if (a === 'push-off') {
        const ep = String(body.endpoint || '');
        const r = await updateMember(m.code, x => { x.subs = (x.subs || []).filter(s => ep && s.endpoint !== ep); });
        return send(res, 200, { ok: true, push: (r.member.subs || []).length }, NO_STORE);
      }
    }

    /* recuperar la tarjeta en otro celular, con el QR que muestra el empleado en el mostrador */
    if (a === 'recover') {
      const t = readRecoveryToken(body.rt || q.rt);
      if (!t) return send(res, 400, { ok: false, error: 'recuperacion' }, NO_STORE);
      let secret = '';
      const r = await updateMember(t.code, m => {
        if (!m.recId || m.recId !== t.id) return 'usado';   /* ese QR ya se usó o lo reemplazó otro */
        delete m.recId;
        secret = newDeviceSecret(m);                         /* el celular viejo deja de tener acceso */
      });
      if (!r.member) return send(res, 404, { ok: false, error: 'tarjeta' }, NO_STORE);
      if (r.stop) return send(res, 400, { ok: false, error: 'recuperacion' }, NO_STORE);
      const cfg = await getConfig();
      return send(res, 200, cardPayload(r.member, cfg, { code: r.member.code, secret }),
        { ...NO_STORE, 'Set-Cookie': cardCookie(req, r.member.code, secret) });
    }

    /* vincular este celular en caja: el celular muestra el QR, el barista lo escanea */
    if (a === 'pair-start') {
      if (!validNonce(body.nonce)) return send(res, 400, { ok: false, error: 'nonce' }, NO_STORE);
      const p = await createPair();
      return send(res, 200, { ok: true, id: p.id, ps: p.ps, token: p.token, exp: p.exp, minutes: PAIR_MIN }, NO_STORE);
    }
    if (a === 'pair-check') {
      const p = await readPair(String(body.id || ''));
      if (!p || !pairAuth(p, body.ps)) return send(res, 404, { ok: false, error: 'pase' }, NO_STORE);
      if (p.status !== 'done') {
        if (p.exp < Date.now()) { await dropPair(p.id); return send(res, 410, { ok: false, error: 'vencido' }, NO_STORE); }
        return send(res, 200, { ok: true, waiting: true, scanned: !!p.scannedAt }, NO_STORE);
      }
      await dropPair(p.id);                      /* el pase se cobra una sola vez */
      const m = await readMember(p.code);
      if (!m || !memberAuth(m, p.secret)) return send(res, 410, { ok: false, error: 'vencido' }, NO_STORE);
      const cfg = await getConfig();
      return send(res, 200, cardPayload(m, cfg, { code: m.code, secret: p.secret, created: !!p.created }),
        { ...NO_STORE, 'Set-Cookie': cardCookie(req, m.code, p.secret) });
    }

    /* «cerrar tarjeta en este celular»: también se olvida la copia de la cookie */
    if (a === 'out') return send(res, 200, { ok: true }, { ...NO_STORE, 'Set-Cookie': cardCookie(req, '', '') });

    return send(res, 400, { ok: false, error: 'accion' }, NO_STORE);
  } catch (e) {
    /* errores esperados de los códigos SMS: se le explican al cliente */
    if (e && ['espera', 'limite', 'codigo', 'vencido', 'intentos', 'sms-fallo', 'pais'].indexOf(e.code) > -1) {
      if (e.code === 'sms-fallo') console.error('club sms', e.message);
      return send(res, e.code === 'sms-fallo' ? 502 : 400, { ok: false, error: e.code, wait: e.wait, left: e.left }, NO_STORE);
    }
    console.error('club', a, e && e.message);
    await logEvent('error', { what: a, msg: String(e && e.message || e).slice(0, 160) });
    return send(res, 500, { ok: false, error: 'servidor' }, NO_STORE);
  }
}
