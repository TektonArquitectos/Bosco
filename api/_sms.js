/* Club Bosco — códigos por mensaje de texto (SMS).
   Sirven para dos cosas: confirmar que el celular con el que alguien se registra es de verdad suyo, y para
   volver a entrar a la tarjeta sin ir a caja («¿quieres reingresar? introduce este código»).

   Proveedor principal: AWS SNS (US$0.10 por SMS a México, sin renta de número). Variables en Vercel:
     SNS_ACCESS_KEY_ID, SNS_SECRET_ACCESS_KEY  las llaves de un usuario de AWS con permiso sns:Publish
     SNS_REGION                                p. ej. us-east-1 (por omisión) o mx-central-1
     SNS_SENDER_ID                             opcional: el nombre que ve el cliente, p. ej. BOSCO
   (No se llaman AWS_*: Vercel reserva esos nombres para su propia infraestructura.)
   Alternativa: Twilio, con TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_FROM (o TWILIO_MESSAGING_SERVICE_SID).
   Sin ninguno: en tu computadora el código aparece en pantalla; en línea el registro sigue sin confirmar.

   Seguridad: el código nunca se guarda en claro (solo su HMAC), vence a los 10 minutos y admite 5 intentos.
   Antes de mandar cualquier SMS pasa por los topes por número y por conexión (aquí) y por la defensa contra
   SMS pumping (_smsguard.js), que cuida el gasto total. */
import crypto from 'node:crypto';
import { getJSON, putJSON, clubStorage, phoneHash, isConflict, logEvent } from './_club.js';
import { reserve, confirmed, guardReport, countryOf } from './_smsguard.js';

const AK = process.env.SNS_ACCESS_KEY_ID || '', SK = process.env.SNS_SECRET_ACCESS_KEY || '';
const REGION = process.env.SNS_REGION || 'us-east-1';
const SENDER = String(process.env.SNS_SENDER_ID || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 11);
const SNS_URL = process.env.SNS_ENDPOINT || ('https://sns.' + REGION + '.amazonaws.com/');   /* SNS_ENDPOINT: solo para pruebas */
const SID = process.env.TWILIO_ACCOUNT_SID || '', AUTH = process.env.TWILIO_AUTH_TOKEN || '';
const FROM = process.env.TWILIO_FROM || '', MSID = process.env.TWILIO_MESSAGING_SERVICE_SID || '';
const TW_URL = process.env.TWILIO_API_BASE || 'https://api.twilio.com';                          /* solo para pruebas */
/* SMS_OFF=1 apaga los SMS de inmediato (emergencia): se vuelve a entrar con código de socio + celular */
export const smsMode = process.env.SMS_OFF === '1' ? 'off' : (AK && SK) ? 'sns' : (SID && AUTH && (FROM || MSID)) ? 'twilio' : (clubStorage === 'local' ? 'dev' : 'off');
const live = smsMode === 'sns' || smsMode === 'twilio';

const KEY = process.env.CLUB_SECRET || ('otp:' + (process.env.CLUB_BLOB_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || 'local'));
const TTL_MIN = 10, MAX_TRIES = 5, GAP_S = 45, PER_DAY = 5, PER_IP_HOUR = 40, PER_IP_DAY = 120;   /* 40/h: en la cafetería todos salen por el mismo Wi-Fi */
const hash = (phone, purpose, code) => crypto.createHmac('sha256', KEY).update(purpose + ':' + phone + ':' + code).digest('hex');
const otpKey = phone => 'club/otp/' + phoneHash(phone) + '.json';
const ipKey = ip => 'club/otp/ip/' + crypto.createHash('sha256').update('ip:' + ip).digest('hex').slice(0, 24) + '.json';
const fail = (code, extra) => Object.assign(new Error(code), { code }, extra || {});

/* Textos en GSM-7 (sin á, í, ó, ú) y de un solo segmento: con un acento el SMS pasa a otra codificación,
   cabe en 70 caracteres en lugar de 160 y se cobra como 2 o 3 mensajes. ¿ ¡ ñ é sí caben en GSM-7. */
function textFor(purpose, code, host) {
  const body = purpose === 'login'
    ? 'Bosco: ¿quieres reingresar a tu tarjeta del Club? Introduce este codigo: ' + code + '. Si no fuiste tu, ignoralo.'
    : purpose === 'phone'
      ? 'Bosco: tu codigo para confirmar tu nuevo celular en el Club es ' + code + '.'
      : 'Bosco: tu codigo para crear tu tarjeta del Club es ' + code + '. Vence en ' + TTL_MIN + ' min.';
  /* la última línea deja que Android/Chrome llene el código solo (WebOTP), si todavía cabe en un SMS */
  const otp = host ? '\n\n@' + host + ' #' + code : '';
  return (body + otp).length <= 160 ? body + otp : body;
}

/* ───────────────────────── AWS SNS (firma SigV4, sin SDK) ───────────────────────── */
const sha256 = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const hmacRaw = (k, s) => crypto.createHmac('sha256', k).update(s, 'utf8').digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export function signSns(body, now, url, ak, sk, region) {
  const u = new URL(url);
  const amz = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amz.slice(0, 8), scope = date + '/' + region + '/sns/aws4_request';
  const ctype = 'application/x-www-form-urlencoded; charset=utf-8';
  const canon = ['POST', u.pathname || '/', '', 'content-type:' + ctype, 'host:' + u.host, 'x-amz-date:' + amz, '', 'content-type;host;x-amz-date', sha256(body)].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha256(canon)].join('\n');
  const kSign = hmacRaw(hmacRaw(hmacRaw(hmacRaw('AWS4' + sk, date), region), 'sns'), 'aws4_request');
  const sig = crypto.createHmac('sha256', kSign).update(toSign, 'utf8').digest('hex');
  return { 'Content-Type': ctype, 'X-Amz-Date': amz, Authorization: 'AWS4-HMAC-SHA256 Credential=' + ak + '/' + scope + ', SignedHeaders=content-type;host;x-amz-date, Signature=' + sig };
}
async function sns(phone, text) {
  const p = [['Action', 'Publish'], ['Version', '2010-03-31'], ['PhoneNumber', phone], ['Message', text],
    ['MessageAttributes.entry.1.Name', 'AWS.SNS.SMS.SMSType'], ['MessageAttributes.entry.1.Value.DataType', 'String'], ['MessageAttributes.entry.1.Value.StringValue', 'Transactional']];
  if (SENDER) p.push(['MessageAttributes.entry.2.Name', 'AWS.SNS.SMS.SenderID'], ['MessageAttributes.entry.2.Value.DataType', 'String'], ['MessageAttributes.entry.2.Value.StringValue', SENDER]);
  /* precio máximo por mensaje: si un destino cuesta más (los rangos caros del pumping), AWS no lo manda */
  p.push(['MessageAttributes.entry.' + (SENDER ? 3 : 2) + '.Name', 'AWS.SNS.SMS.MaxPrice'], ['MessageAttributes.entry.' + (SENDER ? 3 : 2) + '.Value.DataType', 'Number'],
    ['MessageAttributes.entry.' + (SENDER ? 3 : 2) + '.Value.StringValue', String(process.env.SNS_MAX_PRICE || '0.12')]);
  const body = p.map(([k, v]) => enc(k) + '=' + enc(v)).join('&');
  const r = await fetch(SNS_URL, { method: 'POST', headers: signSns(body, Date.now(), SNS_URL, AK, SK, REGION), body, signal: AbortSignal.timeout(9000) });
  const xml = await r.text();
  if (r.ok) return;
  const code = (/<Code>([^<]+)<\/Code>/.exec(xml) || [])[1] || String(r.status);
  const msg = (/<Message>([^<]+)<\/Message>/.exec(xml) || [])[1] || '';
  const sandbox = /sandbox|not verified|verified destination/i.test(msg);
  const numberProblem = code === 'InvalidParameter' && /phone/i.test(msg) && !sandbox;
  throw fail('sms-fallo', { provider: 'sns', tw: code, scope: numberProblem ? 'numero' : 'cuenta', why: explainSns(code, msg, sandbox), raw: msg });
}
function explainSns(code, msg, sandbox) {
  if (sandbox) return 'Tu cuenta de AWS sigue en el «sandbox» de SMS: solo manda a números verificados. Pide salir del sandbox en SNS → Text messaging (SMS).';
  const T = {
    InvalidClientTokenId: 'La llave SNS_ACCESS_KEY_ID no existe o está desactivada. Revisa el usuario en AWS IAM.',
    SignatureDoesNotMatch: 'La llave SNS_SECRET_ACCESS_KEY no es correcta. Cópiala otra vez (solo se ve al crearla).',
    AuthorizationError: 'El usuario de AWS no tiene permiso para mandar SMS: agrégale el permiso sns:Publish.',
    AccessDenied: 'El usuario de AWS no tiene permiso para mandar SMS: agrégale el permiso sns:Publish.',
    Throttling: 'AWS está frenando los envíos por exceso. Intenta en un momento.',
    InvalidParameter: 'AWS rechazó el mensaje: ' + msg
  };
  return T[code] || ('AWS respondió ' + code + (msg ? ': ' + msg : '') + '.');
}

/* ───────────────────────── Twilio (alternativa) ───────────────────────── */
async function twilio(phone, text) {
  const form = new URLSearchParams({ To: phone, Body: text });
  if (MSID) form.set('MessagingServiceSid', MSID); else form.set('From', FROM);
  const r = await fetch(TW_URL + '/2010-04-01/Accounts/' + encodeURIComponent(SID) + '/Messages.json', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(SID + ':' + AUTH).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form, signal: AbortSignal.timeout(9000)
  });
  if (r.ok) return;
  let j = {}; try { j = await r.json(); } catch { /* nada */ }
  const tw = Number(j.code) || 0;
  throw fail(tw === 21408 ? 'pais' : 'sms-fallo', { provider: 'twilio', tw, scope: [21211, 21214, 21217, 21408, 21610, 21612, 21614].indexOf(tw) > -1 ? 'numero' : 'cuenta', why: explainTwilio(tw, j.message) });
}
function explainTwilio(tw, msg) {
  const T = {
    20003: 'El Account SID o el Auth Token no son correctos. Cópialos otra vez de la consola de Twilio.',
    20005: 'La cuenta de Twilio está suspendida o sin saldo. Revisa Billing en Twilio.',
    20429: 'Twilio está frenando los envíos por exceso. Intenta en un momento.',
    21211: 'Ese número no es válido.', 21214: 'Ese número no existe o no puede recibir mensajes.', 21217: 'Ese número no es válido.',
    21408: 'Twilio tiene bloqueado ese país. Actívalo en Messaging → Settings → Geo permissions.',
    21606: 'El número que envía (TWILIO_FROM) no puede mandar SMS.',
    21608: 'La cuenta de Twilio es de prueba: solo manda a números verificados.',
    21610: 'Ese número pidió no recibir mensajes (respondió STOP).',
    21612: 'Twilio no puede mandar de tu número a ese destino.', 21614: 'Ese número no es un celular.',
    21659: 'El número que envía (TWILIO_FROM) no es de tu cuenta de Twilio.', 21212: 'El número que envía (TWILIO_FROM) no es válido.'
  };
  return T[tw] || ('Twilio respondió: ' + (msg || 'error ' + tw));
}

async function deliver(phone, text) {
  if (smsMode === 'sns') return sns(phone, text);
  if (smsMode === 'twilio') return twilio(phone, text);
}
/* el último resultado real, para que el panel diga si los SMS están saliendo */
async function note(ok, e) {
  try {
    const cur = (await getJSON('club/sms-status.json'))?.data || {};
    await putJSON('club/sms-status.json', ok ? { ...cur, lastOk: new Date().toISOString() } : { ...cur, lastError: { at: new Date().toISOString(), code: e.tw || '', why: e.why || e.message } });
  } catch { /* no es importante */ }
}
export async function smsStatus() {
  const st = await getJSON('club/sms-status.json').then(r => (r && r.data) || {}, () => ({}));
  const guard = await guardReport().catch(() => null);
  return { ...st, guard };
}
/* «Enviar SMS de prueba» del panel (sin pasar por la defensa: lo pide el dueño con su contraseña) */
export async function sendTest(phone) {
  if (!live) return { ok: false, why: smsMode === 'dev' ? 'Estás en modo de prueba local: no se manda nada real.' : 'Faltan las variables de AWS (o de Twilio) en Vercel.' };
  try {
    await deliver(phone, 'Bosco: prueba de SMS del Club. Si te llego este mensaje, ya quedo conectado.');
    await note(true);
    return { ok: true };
  } catch (e) {
    await note(false, e);
    return { ok: false, code: e.tw || '', why: e.why || 'No se pudo conectar con el proveedor de SMS.' };
  }
}

/* Manda un código. Devuelve { ok, wait?, devCode? } o lanza { code: 'espera' | 'limite' | 'pais' | 'sms-fallo' } */
export async function startOtp(phone, purpose, { ip = '', host = '' } = {}) {
  if (smsMode === 'off') return { ok: true, skipped: true };
  const now = Date.now();
  /* 1. por número: uno cada 45 s y 5 al día */
  const cur = (await getJSON(otpKey(phone)))?.data || {};
  const sends = (cur.sends || []).filter(t => now - t < 864e5);
  const last = sends[sends.length - 1] || 0;
  const tail = '…' + String(phone).slice(-4);
  /* todo lo que frena un código queda en la bitácora del panel: antes no se veía y parecía que «no llegó» */
  const blocked = (why, extra) => logEvent('sms-frenado', { tail, purpose, why, ...extra });
  if (now - last < GAP_S * 1000) throw fail('espera', { wait: Math.ceil((GAP_S * 1000 - (now - last)) / 1000) });
  if (sends.length >= PER_DAY) { await blocked('Ese celular ya pidió ' + PER_DAY + ' códigos hoy'); throw fail('limite'); }
  /* 2. por conexión: 40 por hora y 120 al día */
  if (ip) {
    const ir = (await getJSON(ipKey(ip)))?.data || {};
    const hits = (ir.t || []).filter(t => now - t < 864e5);
    if (hits.filter(t => now - t < 36e5).length >= PER_IP_HOUR || hits.length >= PER_IP_DAY) {
      await blocked('Tope de códigos por conexión (' + PER_IP_HOUR + ' por hora / ' + PER_IP_DAY + ' al día desde la misma red, p. ej. el Wi-Fi de la cafetería)');
      throw fail('limite');
    }
    await putJSON(ipKey(ip), { t: hits.concat([now]).slice(-PER_IP_DAY) });
  }
  /* 3. la defensa contra SMS pumping decide si este SMS se paga */
  if (live) {
    const g = await reserve(phone);
    if (!g.ok) {
      console.warn('sms frenado', countryOf(phone), g.why);
      await blocked('Defensa contra fraude: ' + g.why);
      /* siempre con código: si la defensa frena el SMS, nadie entra sin confirmar (el cliente pide ayuda en caja) */
      throw fail(g.reason === 'pais' ? 'pais' : 'limite');
    }
  }
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  if (live) {
    try {
      await deliver(phone, textFor(purpose, code, host));
      note(true);
      logEvent('sms', { tail, purpose });   /* AWS lo aceptó: si el cliente dice que no llegó, el problema es del operador */
    } catch (e) {
      await note(false, e);
      console.error('sms', e.provider, e.tw, e.raw || e.message);
      await blocked('AWS no aceptó el mensaje: ' + (e.why || e.message));
      throw e;
    }
  } else console.log('[SMS de prueba] ' + phone + ' → ' + textFor(purpose, code, host).replace(/\n/g, ' '));
  await putJSON(otpKey(phone), { purpose, h: hash(phone, purpose, code), exp: now + TTL_MIN * 60000, tries: 0, sends: sends.concat([now]) });
  return { ok: true, wait: GAP_S, ...(smsMode === 'dev' ? { devCode: code } : {}) };
}

/* Revisa un código. true si es correcto (y lo consume); si no, lanza { code: 'codigo' | 'vencido' | 'intentos' } */
export async function checkOtp(phone, purpose, code) {
  if (smsMode === 'off') return true;
  const r = await getJSON(otpKey(phone));
  const cur = r && r.data;
  if (!cur || !cur.h || cur.purpose !== purpose || cur.exp < Date.now()) throw fail('vencido');
  if ((cur.tries || 0) >= MAX_TRIES) throw fail('intentos');
  const given = hash(phone, purpose, String(code || '').replace(/\D/g, ''));
  const ok = given.length === cur.h.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(cur.h));
  if (!ok) {
    await putJSON(otpKey(phone), { ...cur, tries: (cur.tries || 0) + 1 }, r.etag || undefined).catch(e => { if (!isConflict(e)) throw e; });
    throw fail('codigo', { left: MAX_TRIES - (cur.tries || 0) - 1 });
  }
  /* se consume UNA vez, pero se conservan los envíos para que el tope diario siga contando. Con ifMatch: si el
     mismo código llega dos veces a la vez (doble toque, o el celular lo llenó solo y además tocaron Confirmar),
     solo una gana; antes las dos pasaban y se creaban dos tarjetas con el mismo número. */
  try { await putJSON(otpKey(phone), { sends: cur.sends || [] }, r.etag || undefined); }
  catch (e) { if (isConflict(e)) throw fail('vencido'); throw e; }
  if (live) await confirmed(phone);   /* un código confirmado: señal de tráfico legítimo para su país */
  return true;
}
export function clientIp(req) {
  return String(req.headers['x-real-ip'] || '').trim() || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '';
}
export function smsReport() {
  const from = smsMode === 'sns' ? 'AWS SNS · ' + REGION + (SENDER ? ' · remitente ' + SENDER : '')
    : smsMode === 'twilio' ? 'Twilio · ' + (MSID ? 'Messaging Service ' + MSID.slice(0, 4) + '…' : FROM.slice(0, 4) + '…' + FROM.slice(-3)) : '';
  return { mode: smsMode, from, missing: live ? [] : ['SNS_ACCESS_KEY_ID', 'SNS_SECRET_ACCESS_KEY'].filter(k => !process.env[k]) };
}
