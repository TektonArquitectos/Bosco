/* Club Bosco · agregar la tarjeta a Apple Wallet o Google Wallet.
   Los enlaces los da /api/club (firmados, 30 minutos) y solo aparecen si la cartera está configurada. */
import { query, send } from './_lib.js';
import { clubReady, readMember, getConfig, updateMember } from './_club.js';
import { appleReady, googleReady, readLink, buildPkpass, googleSaveUrl, originOf } from './_wallet.js';
import { cardStrip } from './_png.js';

export default async function handler(req, res) {
  const q = query(req);
  const a = String(q.a || '');
  try {
    /* la franja de sellos que Google Wallet descarga como imagen (sin datos personales) */
    if (a === 'strip') {
      const n = v => Math.max(0, Math.min(99, Number(v) || 0));
      const png = cardStrip({ season: String(q.s || 'normal'), points: n(q.p), goal: Math.max(1, Math.min(12, n(q.g) || 10)), petAt: n(q.k), petDone: q.kd === '1', scale: 2 });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.end(png);
      return;
    }
    if (!clubReady) return send(res, 503, { ok: false, error: 'sin-almacenamiento' });
    const code = readLink(q);
    if (!code) return page(res, 'Este enlace ya venció', 'Vuelve a tu tarjeta y toca otra vez el botón de la cartera.');
    const m = await readMember(code);
    if (!m) return page(res, 'No encontramos tu tarjeta', 'Pídela en caja con tu código.');
    const cfg = await getConfig(), origin = originOf(req);

    if (a === 'apple' && appleReady) {
      const buf = await buildPkpass(m, cfg, origin);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
      res.setHeader('Content-Disposition', 'attachment; filename="club-bosco.pkpass"');
      res.setHeader('Cache-Control', 'no-store');
      res.end(buf);
      return;
    }
    if (a === 'google' && googleReady) {
      const url = await googleSaveUrl(m, cfg, origin);
      await updateMember(code, x => { x.gw = true; });   /* desde ahora sus sellos también se mandan a Google */
      res.statusCode = 302;
      res.setHeader('Location', url);
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }
    return page(res, 'La cartera no está disponible', 'Todavía no se configura en este sitio.');
  } catch (e) {
    console.error('wallet', a, e && e.message);
    return page(res, 'No se pudo preparar tu tarjeta', 'Intenta otra vez en un momento.');
  }
}

function page(res, title, text) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Club Bosco</title>'
    + '<body style="margin:0;min-height:100svh;display:grid;place-items:center;background:#F6F3EC;color:#8D4C12;font:16px/1.5 system-ui;text-align:center;padding:24px">'
    + '<div><p style="font-size:22px;font-weight:600;color:#2D0303;margin:0 0 6px">' + title + '</p><p style="margin:0 0 18px">' + text + '</p>'
    + '<a href="/club" style="color:#7A2630;font-weight:600">Volver a mi tarjeta</a></div></body>');
}
