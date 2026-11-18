/* Servicio web de Apple Wallet para la tarjeta del Club: el iPhone registra el pase, pregunta qué cambió y
   baja la versión nueva cuando hay sellos nuevos. vercel.json manda /api/applepass/v1/... aquí con ?path=. */
import { readBody, query, send } from './_lib.js';
import { clubReady } from './_club.js';
import { appleReady, appleService, originOf } from './_wallet.js';

export default async function handler(req, res) {
  if (!clubReady || !appleReady) return send(res, 404, {});
  const path = String(query(req).path || '').replace(/^\/+/, '').replace(/^v1\//, '');
  let body = null;
  if (req.method === 'POST') { try { body = await readBody(req); } catch { body = null; } }
  try {
    const r = await appleService(req, path.split('/').filter(Boolean), body, originOf(req));
    if (r.pkpass) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
      res.setHeader('Last-Modified', r.modified);
      res.end(r.pkpass);
      return;
    }
    if (r.json) return send(res, r.status, r.json);
    res.statusCode = r.status;
    res.end();
  } catch (e) {
    console.error('applepass', path, e && e.message);
    res.statusCode = 500;
    res.end();
  }
}
