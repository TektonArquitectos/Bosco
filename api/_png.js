/* La franja de sellos de la cartera (Apple Wallet y Google Wallet), dibujada al momento como PNG.
   Sin librerías de imagen: un rasterizador mínimo de círculos y elipses con antialias (4×4 muestras por
   pixel en los bordes) y un codificador PNG con zlib, que Node trae de fábrica. Mismos colores que la
   tarjeta: fondo morado de la marca, sellos dorados con huella, casillas vacías punteadas. */
import zlib from 'node:zlib';
import fs from 'node:fs';

const PLUM = [68, 43, 49], OXBLOOD = [45, 3, 3], GOLD = [232, 189, 85], GOLD_D = [185, 138, 44], GOLD_L = [244, 216, 141], CREAM = [246, 243, 236], BLUSH = [235, 214, 207];

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePNG(w, h, rgba, level = 9) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0))]);
}

class Canvas {
  constructor(w, h) { this.w = w; this.h = h; this.px = Buffer.alloc(w * h * 4); }
  blend(x, y, c, a) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, p = this.px, b = 1 - a;
    p[i] = c[0] * a + p[i] * b; p[i + 1] = c[1] * a + p[i + 1] * b; p[i + 2] = c[2] * a + p[i + 2] * b; p[i + 3] = 255;
  }
  /* cobertura de una forma por pixel: dentro → 1, fuera → 0, borde → muestreo 4×4 */
  shape(x0, y0, x1, y1, inside, c, alpha = 1) {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.w - 1, Math.ceil(x1)); x++) {
        let n = 0;
        for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside(x + (sx + .5) / 4, y + (sy + .5) / 4)) n++;
        this.blend(x, y, c, (n / 16) * alpha);
      }
    }
  }
  ellipse(cx, cy, rx, ry, c, a) { this.shape(cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, c, a); }
  ring(cx, cy, r, t, c, a, dashed) {
    this.shape(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      if (d > r || d < r - t) return false;
      if (!dashed) return true;
      const ang = Math.atan2(y - cy, x - cx) + Math.PI;
      return Math.floor(ang / (Math.PI * 2) * 28) % 2 === 0;
    }, c, a);
  }
  /* fondo: degradado diagonal morado → vino oscuro, como el frente de la tarjeta */
  gradient(c0, c1) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const t = Math.min(1, Math.max(0, (x / this.w) * .6 + (y / this.h) * .4));
      const i = (y * this.w + x) * 4;
      this.px[i] = c0[0] + (c1[0] - c0[0]) * t; this.px[i + 1] = c0[1] + (c1[1] - c0[1]) * t; this.px[i + 2] = c0[2] + (c1[2] - c0[2]) * t; this.px[i + 3] = 255;
    }
  }
}

/* la huella del perrito: el mismo dibujo del sello de la tarjeta (viewBox 64) */
function paw(cv, cx, cy, s, c) {
  const k = s / 64, ox = cx - 32 * k, oy = cy - 30 * k;
  [[32, 42, 15, 12], [14, 27, 7, 9], [26, 18, 7, 9.5], [40, 18, 7, 9.5], [51, 27, 7, 9]]
    .forEach(([x, y, rx, ry]) => cv.ellipse(ox + x * k, oy + y * k, rx * k, ry * k, c));
}

/* points: sellos actuales · goal: casillas · petAt: la casilla del premio del perrito (o 0) */
export function stampStrip({ points = 0, goal = 10, petAt = 0, w = 750, h = 246 } = {}) {
  goal = Math.max(1, Math.min(12, goal | 0));
  const cv = new Canvas(w, h);
  cv.gradient(PLUM, OXBLOOD);
  const rows = goal > 6 ? 2 : 1, perRow = Math.ceil(goal / rows);
  const gap = w * 0.03, maxD = rows === 2 ? h * 0.36 : h * 0.5;
  const d = Math.min(maxD, (w * 0.86 - gap * (perRow - 1)) / perRow), r = d / 2;
  for (let i = 0; i < goal; i++) {
    const row = Math.floor(i / perRow), col = i % perRow, inRow = row === rows - 1 ? goal - perRow * (rows - 1) : perRow;
    const rowW = inRow * d + (inRow - 1) * gap;
    const cx = (w - rowW) / 2 + r + col * (d + gap);
    const cy = rows === 1 ? h / 2 : h / 2 + (row === 0 ? -1 : 1) * (r + gap * .45);
    if (i < points) {
      cv.ellipse(cx, cy + r * .08, r, r, [20, 6, 8], .35);                 /* sombra */
      cv.ellipse(cx, cy, r, r, GOLD_D);
      cv.ellipse(cx - r * .06, cy - r * .06, r * .9, r * .9, GOLD);
      cv.ellipse(cx - r * .3, cy - r * .32, r * .38, r * .3, GOLD_L, .55);  /* brillo */
      paw(cv, cx, cy + r * .04, r * 1.15, OXBLOOD);
    } else {
      cv.ring(cx, cy, r, Math.max(2, r * .07), CREAM, .5, true);
      cv.ellipse(cx, cy, r * .14, r * .14, CREAM, .25);
    }
    if (petAt === i + 1) {
      cv.ellipse(cx + r * .74, cy - r * .74, r * .3, r * .3, BLUSH);
      paw(cv, cx + r * .74, cy - r * .72, r * .36, [122, 38, 48]);
    }
  }
  return encodePNG(w, h, cv.px);
}

/* ───────── el pase con el diseño de la tarjeta ─────────
   El fondo de cada temporada (degradado, grano, foil, cinta y motivo de la esquina), el logo y los dibujos de
   los sellos salen de art/wallet/, que dibuja dev/wallet-art.mjs con los mismos SVG y colores de la tarjeta.
   Aquí solo se ponen encima los sellos de cada cliente, igual que .stamps/.slot en css/club.css. */
export const SEASON_LOOK = {   /* css/club.css · [data-season] { --card-a; --card-b } */
  normal:    { a: [68, 43, 49], b: [45, 3, 3], stamp: 'paw' },
  muertos:   { a: [76, 33, 41], b: [36, 6, 10], stamp: 'marigold' },
  navidad:   { a: [38, 67, 47], b: [16, 36, 26], stamp: 'holly' },
  verano:    { a: [47, 80, 86], b: [19, 40, 44], stamp: 'sun' },
  primavera: { a: [92, 47, 61], b: [44, 20, 28], stamp: 'daisy' }
};
const ART = new URL('../art/wallet/', import.meta.url);
const artCache = new Map();
export function artFile(name) {
  if (!artCache.has(name)) artCache.set(name, fs.readFileSync(new URL(name, ART)));
  return artCache.get(name);
}
const decoded = new Map();
function artImage(name) {
  if (!decoded.has(name)) decoded.set(name, decodePNG(artFile(name)));
  return decoded.get(name);
}

/* PNG → RGBA (8 bits, sin entrelazado: lo que guarda <canvas>) */
export function decodePNG(buf) {
  let p = 8, w = 0, h = 0, type = 0, depth = 0, inter = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), t = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; inter = d[12]; }
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || inter || (type !== 6 && type !== 2)) throw new Error('png no soportado');
  const bpp = type === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(w * h * 4), line = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, s = x * bpp;
      px[o] = line[s]; px[o + 1] = line[s + 1]; px[o + 2] = line[s + 2]; px[o + 3] = bpp === 4 ? line[s + 3] : 255;
    }
    line.copy(prev);
  }
  return { w, h, px };
}

/* pegar una imagen RGBA reducida al cuadro (x, y, size×size), promediando los pixeles que caen en cada uno */
function drawSprite(cv, img, x0, y0, size, alpha = 1) {
  const k = img.w / size, X0 = Math.floor(x0), Y0 = Math.floor(y0), S = Math.ceil(size) + 1;
  for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
    const X = X0 + dx, Y = Y0 + dy;
    if (X < 0 || Y < 0 || X >= cv.w || Y >= cv.h) continue;
    const sx0 = (X - x0) * k, sy0 = (Y - y0) * k, sx1 = sx0 + k, sy1 = sy0 + k;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let sy = Math.max(0, Math.floor(sy0)); sy < Math.min(img.h, Math.ceil(sy1)); sy++) {
      for (let sx = Math.max(0, Math.floor(sx0)); sx < Math.min(img.w, Math.ceil(sx1)); sx++) {
        const i = (sy * img.w + sx) * 4, al = img.px[i + 3];
        r += img.px[i] * al; g += img.px[i + 1] * al; b += img.px[i + 2] * al; a += al; n++;
      }
    }
    if (!n || !a) continue;
    cv.blend(X, Y, [r / a, g / a, b / a], (a / n / 255) * alpha);
  }
}
/* un sello dorado: radial-gradient(circle at 35% 30%, #F4D88D, gold 55%, #B98A2C) con su sombra */
function goldDisc(cv, cx, cy, r) {
  cv.ellipse(cx, cy + r * 0.1, r * 1.04, r * 1.04, [20, 6, 8], 0.3);
  const hx = cx - r * 0.3, hy = cy - r * 0.4, far = Math.hypot(r * 1.3, r * 1.4);
  const mix = (c0, c1, t) => [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
      let n = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (Math.hypot(x + (sx + .5) / 4 - cx, y + (sy + .5) / 4 - cy) <= r) n++;
      if (!n) continue;
      const t = Math.min(1, Math.hypot(x + .5 - hx, y + .5 - hy) / far);
      cv.blend(x, y, t < 0.55 ? mix(GOLD_L, GOLD, t / 0.55) : mix(GOLD, GOLD_D, (t - 0.55) / 0.45), n / 16);
    }
  }
}

/* la franja del pase: el frente de la tarjeta de la temporada con los sellos del cliente */
export function cardStrip({ season = 'normal', points = 0, goal = 10, petAt = 0, petDone = false, scale = 2 } = {}) {
  const look = SEASON_LOOK[season] ? season : 'normal';
  const bg = artImage('strip-' + look + (scale === 1 ? '' : '@' + scale + 'x') + '.png');
  const cv = new Canvas(bg.w, bg.h);
  bg.px.copy(cv.px);
  const u = bg.w / 375;                                   /* puntos → pixeles */
  goal = Math.max(1, Math.min(12, goal | 0));
  const cols = goal <= 7 ? goal : Math.ceil(goal / 2), rows = Math.ceil(goal / cols);
  const gapX = 7 * u, gapY = 6 * u;
  const top = (look === 'normal' ? 10 : 24) * u, bottom = 10 * u;  /* debajo de la cinta de la temporada */
  const d = Math.min(46 * u, (bg.w * 0.84 - gapX * (cols - 1)) / cols, (bg.h - top - bottom - gapY * (rows - 1)) / rows), r = d / 2;
  const gridH = rows * d + (rows - 1) * gapY, y0 = top + (bg.h - top - bottom - gridH) / 2;
  const stamp = artImage('stamp-' + SEASON_LOOK[look].stamp + '.png'), paw = artImage('stamp-paw.png');
  for (let i = 0; i < goal; i++) {
    const row = Math.floor(i / cols), col = i % cols, inRow = row === rows - 1 ? goal - cols * (rows - 1) : cols;
    const rowW = inRow * d + (inRow - 1) * gapX;
    const cx = (bg.w - rowW) / 2 + r + col * (d + gapX), cy = y0 + r + row * (d + gapY);
    if (i < points) {
      goldDisc(cv, cx, cy, r);
      drawSprite(cv, stamp, cx - d * 0.3, cy - d * 0.3, d * 0.6);
    } else {
      cv.ring(cx, cy, r, Math.max(1.5, 1.5 * u), CREAM, 0.38, true);
      const n = artImage('num-' + (i + 1) + '.png'), ns = d * 0.42;
      drawSprite(cv, n, cx - ns / 2, cy - ns / 2, ns, 0.4);
    }
    if (petAt === i + 1) {                                  /* .slot-tag: el premio del perrito */
      const tr = d * 0.19, tx = cx + r - tr * 0.55, ty = cy - r + tr * 0.55;
      cv.ellipse(tx, ty + tr * 0.12, tr, tr, [20, 6, 8], 0.25);
      cv.ellipse(tx, ty, tr, tr, petDone ? [220, 239, 226] : BLUSH);
      drawSprite(cv, paw, tx - tr * 0.6, ty - tr * 0.6, tr * 1.2, 1);
    }
  }
  return encodePNG(cv.w, cv.h, cv.px, 6);
}

/* ícono del pase (Apple lo muestra en avisos y en la pantalla de bloqueo): huella dorada en morado */
export function pawIcon(size = 87) {
  const cv = new Canvas(size, size);
  cv.gradient(PLUM, OXBLOOD);
  cv.ellipse(size / 2, size / 2, size * .4, size * .4, GOLD);
  paw(cv, size / 2, size / 2 + size * .02, size * .52, OXBLOOD);
  return encodePNG(size, size, cv.px);
}
