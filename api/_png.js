/* La franja de sellos de la cartera (Apple Wallet y Google Wallet), dibujada al momento como PNG.
   Sin librerías de imagen: un rasterizador mínimo de círculos y elipses con antialias (4×4 muestras por
   pixel en los bordes) y un codificador PNG con zlib, que Node trae de fábrica. Mismos colores que la
   tarjeta: fondo morado de la marca, sellos dorados con huella, casillas vacías punteadas. */
import zlib from 'node:zlib';

const PLUM = [68, 43, 49], OXBLOOD = [45, 3, 3], GOLD = [232, 189, 85], GOLD_D = [185, 138, 44], GOLD_L = [244, 216, 141], CREAM = [246, 243, 236], BLUSH = [235, 214, 207];

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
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

/* ícono del pase (Apple lo muestra en avisos y en la pantalla de bloqueo): huella dorada en morado */
export function pawIcon(size = 87) {
  const cv = new Canvas(size, size);
  cv.gradient(PLUM, OXBLOOD);
  cv.ellipse(size / 2, size / 2, size * .4, size * .4, GOLD);
  paw(cv, size / 2, size / 2 + size * .02, size * .52, OXBLOOD);
  return encodePNG(size, size, cv.px);
}
