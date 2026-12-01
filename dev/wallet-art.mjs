/* Genera las imágenes del pase de Apple Wallet con los MISMOS dibujos de la tarjeta del Club
   (escudo, letra «bosco», degradado, grano, brillo y los adornos de cada temporada de js/seasons.js).

   Uso:   node dev/wallet-art.mjs        → abre http://localhost:3002/ en un navegador (Chrome/Edge)
   La página dibuja todo con <canvas> y guarda los PNG en art/wallet/. Vuelve a correrlo si cambia el diseño
   de la tarjeta o se agrega una temporada; luego sube art/wallet/ a GitHub.

   El servidor (api/_png.js) solo pone encima lo que cambia por cliente: los sellos dorados, los números
   de las casillas vacías y la etiqueta del premio del perrito. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'art', 'wallet');
const PORT = Number(process.argv[2] || 3002);
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.css': 'text/css', '.png': 'image/png' };

const PAGE = `<!doctype html><meta charset="utf-8"><title>Arte del pase · Bosco</title>
<style>
@font-face{font-family:"Amatic SC";font-weight:700;src:url("/fonts/amatic-sc-latin-700-normal.woff2") format("woff2")}
@font-face{font-family:"Poppins";font-weight:400;src:url("/fonts/poppins-latin-400-normal.woff2") format("woff2")}
@font-face{font-family:"Poppins";font-weight:600;src:url("/fonts/poppins-latin-600-normal.woff2") format("woff2")}
body{font:14px system-ui;background:#2B1A1E;color:#F6F3EC;padding:20px}
img{display:block;margin:6px 0 14px;max-width:100%;background:#000}
</style>
<p id="st">Dibujando…</p><div id="out"></div>
<script src="/js/seasons.js"></script>
<script src="/js/wallet-art-page.js"></script>`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/__save') {
    const name = String(u.searchParams.get('name') || '');
    if (!/^[a-z0-9@_.-]+\.png$/i.test(name)) { res.statusCode = 400; return res.end('nombre'); }
    const parts = [];
    req.on('data', c => parts.push(c));
    req.on('end', () => {
      fs.writeFileSync(path.join(OUT, name), Buffer.concat(parts));
      res.end('ok');
    });
    return;
  }
  if (u.pathname === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(PAGE); }
  if (u.pathname === '/js/wallet-art-page.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(fs.readFileSync(path.join(ROOT, 'dev', 'wallet-art-page.js')));
  }
  const file = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  res.end(fs.readFileSync(file));
}).listen(PORT, () => console.log('Arte del pase · abre http://localhost:' + PORT + '/  (guarda en ' + OUT + ')'));
