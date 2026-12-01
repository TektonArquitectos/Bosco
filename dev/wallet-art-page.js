/* Página de dev/wallet-art.mjs: dibuja el arte del pase con los mismos valores que css/club.css
   (.face--front, .grain, .foil, .badge, .card-mark, temporadas [data-season]) y lo guarda en art/wallet/. */
(function () {
  'use strict';
  var BS = window.BoscoSeasons;
  /* colores de css/club.css («la temporada en la tarjeta») */
  var LOOK = {
    normal:    { a: '#442B31', b: '#2D0303' },
    muertos:   { a: '#4C2129', b: '#24060A' },
    navidad:   { a: '#26432F', b: '#10241A' },
    verano:    { a: '#2F5056', b: '#13282C' },
    primavera: { a: '#5C2F3D', b: '#2C141C' }
  };
  var CREAM = '#F6F3EC', GOLD = '#E8BD55', OXBLOOD = '#2D0303';
  var SCALES = [1, 2, 3];
  var STRIP = { w: 375, h: 144 };   /* tamaño máximo de la franja de un storeCard */

  function prep(svg, color, w, h) {
    svg = String(svg).replace(/currentColor/g, color || CREAM);
    if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    /* el tamaño lo ponemos nosotros: quitar width/height del <svg> raíz */
    svg = svg.replace(/<svg\b[^>]*>/, function (tag) { return tag.replace(/\s(width|height)="[^"]*"/g, ''); });
    return svg.replace('<svg', '<svg width="' + w + '" height="' + h + '"');
  }
  function img(svg, color, w, h) {
    return new Promise(function (ok, bad) {
      var i = new Image();
      i.onload = function () { ok(i); };
      i.onerror = bad;
      i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(prep(svg, color, w, h));
    });
  }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }
  function vbRatio(svg) { var m = /viewBox="\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/.exec(svg); return m ? m[2] / m[1] : 1; }
  function recolor(svg, color) { return svg.replace(/(fill|stroke)="#8D4C12"/gi, '$1="' + color + '"'); }

  /* ── franja: el frente de la tarjeta sin los sellos ── */
  var GRAIN = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .35  0 0 0 0 .2  0 0 0 .35 0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>';

  async function strip(season, s) {
    var L = LOOK[season], W = STRIP.w * s, H = STRIP.h * s;
    var c = canvas(W, H), x = c.getContext('2d');
    /* linear-gradient(150deg, a 0%, b 92%) */
    var ang = 150 * Math.PI / 180, dx = Math.sin(ang), dy = -Math.cos(ang);
    var len = Math.abs(W * dx) + Math.abs(H * dy), cx = W / 2, cy = H / 2;
    var g = x.createLinearGradient(cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2);
    g.addColorStop(0, L.a); g.addColorStop(0.92, L.b); g.addColorStop(1, L.b);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* radial-gradient(120% 90% at 0% 0%, rgba(255,255,255,.1), transparent 55%) */
    x.save(); x.scale(1.2 * W, 0.9 * H);
    var r = x.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, 'rgba(255,255,255,.1)'); r.addColorStop(0.55, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, 1, 1); x.restore();
    /* grano (overlay, .55) */
    var gr = await img(GRAIN, null, 160, 160), tile = canvas(160 * s, 160 * s);
    tile.getContext('2d').drawImage(gr, 0, 0, 160 * s, 160 * s);
    x.save(); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.55;
    x.fillStyle = x.createPattern(tile, 'repeat'); x.fillRect(0, 0, W, H); x.restore();
    /* brillo de foil, quieto en el ángulo con el que se ve de frente */
    x.save(); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.9;
    var fa = 115 * Math.PI / 180, fdx = Math.sin(fa), fdy = -Math.cos(fa), fl = (Math.abs(W * fdx) + Math.abs(H * fdy));
    var f = x.createLinearGradient(W * 0.5 - fdx * fl * 0.9, H / 2 - fdy * fl * 0.9, W * 0.5 + fdx * fl * 0.9, H / 2 + fdy * fl * 0.9);
    f.addColorStop(0.28, 'rgba(232,189,85,0)'); f.addColorStop(0.42, 'rgba(232,189,85,.28)'); f.addColorStop(0.5, 'rgba(255,252,247,.42)');
    f.addColorStop(0.57, 'rgba(235,214,207,.24)'); f.addColorStop(0.7, 'rgba(235,214,207,0)');
    x.fillStyle = f; x.fillRect(0, 0, W, H); x.restore();
    /* filete dorado arriba y abajo (el canto de la tarjeta) */
    x.fillStyle = 'rgba(232,189,85,.22)'; x.fillRect(0, 0, W, Math.max(1, s)); x.fillRect(0, H - Math.max(1, s), W, Math.max(1, s));

    var C = BS.club[season];
    if (C) {
      var I = BS.icons;
      /* cinta de la temporada sobre el borde superior (mismas alturas que .sx-cardband) */
      if (season === 'navidad') {
        var path = '<svg viewBox="0 0 480 34" preserveAspectRatio="none"><path d="M0 5C120 30 360 30 480 5" fill="none" stroke="#E8BD55" stroke-opacity=".75" stroke-width="3"/></svg>';
        x.drawImage(await img(path, GOLD, W, 16 * s), 0, 0, W, 16 * s);
        var cols = ['#E8BD55', '#EBD6CF', '#E8BD55', '#EBD6CF', '#E8BD55', '#EBD6CF', '#E8BD55'];
        for (var i = 0; i < cols.length; i++) {
          var t = 0.08 + i * 0.14, bsvg = I.bulb(cols[i]), bw = 11 * s, bh = bw * vbRatio(bsvg);
          x.drawImage(await img(bsvg, GOLD, bw, bh), t * W - bw / 2, (5 + 4 * 2 * t * (1 - t) * 11) * s, bw, bh);
        }
      } else {
        var band = I[C.band](), bh2 = { picado: 17, bunting: 19, vine: 20 }[C.band] * s;
        x.save(); if (C.band === 'vine') x.globalAlpha = 0.95;
        x.drawImage(await img(band, GOLD, W, bh2), 0, 0, W, bh2); x.restore();
      }
      /* motivo en la esquina (.sx-cardcorner: derecha 13px, 34px, .42) */
      var cs = I[C.corner](), cw = 34 * s, ch = cw * vbRatio(cs);
      x.save(); x.globalAlpha = 0.42;
      x.translate(W - 13 * s - cw / 2, H * 0.5); x.rotate(-7 * Math.PI / 180);
      x.drawImage(await img(cs, CREAM, cw, ch), -cw / 2, -ch / 2, cw, ch); x.restore();
    }
    return c;
  }

  /* ── logo: escudo + «bosco» + coffee house, en crema (como .card-head) ── */
  async function logo(s, badgeSvg, wmSvg) {
    var c = canvas(160 * s, 50 * s), x = c.getContext('2d');
    x.drawImage(await img(recolor(badgeSvg, CREAM), CREAM, 40 * s, 40 * s), 0, 5 * s, 40 * s, 40 * s);
    var ww = 60 * s, wh = ww * vbRatio(wmSvg);
    x.drawImage(await img(recolor(wmSvg, CREAM), CREAM, ww, wh), 48 * s, 6 * s, ww, wh);
    x.fillStyle = CREAM; x.globalAlpha = 0.85; x.font = '400 ' + (6.5 * s) + 'px Poppins';
    if ('letterSpacing' in x) x.letterSpacing = (6.5 * 0.38 * s) + 'px';
    x.textBaseline = 'alphabetic'; x.fillText('coffee house', 49 * s, 47 * s);
    /* recortar lo vacío de la derecha (Apple lo alinea a la izquierda, máximo 160×50) */
    var d = x.getImageData(0, 0, c.width, c.height).data, right = 0;
    for (var px = 0; px < c.width; px++) for (var py = 0; py < c.height; py++) if (d[(py * c.width + px) * 4 + 3] > 8) { right = px; break; }
    var o = canvas(Math.min(c.width, right + 2 * s), c.height);
    o.getContext('2d').drawImage(c, 0, 0);
    return o;
  }
  /* ── ícono (avisos y pantalla de bloqueo): escudo crema sobre el morado ── */
  async function icon(px, badgeSvg) {
    var c = canvas(px, px), x = c.getContext('2d'), L = LOOK.normal;
    var g = x.createLinearGradient(0, 0, px, px); g.addColorStop(0, L.a); g.addColorStop(1, L.b);
    x.fillStyle = g; x.fillRect(0, 0, px, px);
    var b = px * 0.74;
    x.drawImage(await img(recolor(badgeSvg, CREAM), CREAM, b, b), (px - b) / 2, (px - b) / 2, b, b);
    return c;
  }
  /* ── lo que pone el servidor encima: el dibujo de cada sello y los números ── */
  async function sprite(svg, color) {
    var c = canvas(192, 192), x = c.getContext('2d'), h = 192 * vbRatio(svg);
    var w = 192, hh = h;
    if (h > 192) { w = 192 * 192 / h; hh = 192; }
    x.drawImage(await img(svg, color, w, hh), (192 - w) / 2, (192 - hh) / 2, w, hh);
    return c;
  }
  function digit(n) {
    var c = canvas(96, 96), x = c.getContext('2d');
    x.fillStyle = CREAM; x.font = '600 64px Poppins'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(n), 48, 52);
    return c;
  }

  var out = document.getElementById('out'), st = document.getElementById('st'), saved = [];
  function save(name, c) {
    return new Promise(function (ok) { c.toBlob(ok, 'image/png'); }).then(function (blob) {
      var im = new Image(); im.src = URL.createObjectURL(blob); im.title = name;
      var p = document.createElement('p'); p.textContent = name + ' · ' + c.width + '×' + c.height;
      out.appendChild(p); out.appendChild(im);
      return fetch('/__save?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
    }).then(function (r) { if (!r.ok) throw new Error(name); saved.push(name); });
  }
  function at(base, s) { return base + (s === 1 ? '' : '@' + s + 'x') + '.png'; }

  (async function run() {
    try {
      await document.fonts.load('600 64px Poppins'); await document.fonts.load('400 10px Poppins');
      var badge = await (await fetch('/art/icon-badge.svg')).text();
      var wm = await (await fetch('/art/wordmark.svg')).text();
      /* franjas solo @2x y @3x: ningún iPhone actual usa la de 1x */
      for (var k in LOOK) for (var i = 1; i < SCALES.length; i++) await save(at('strip-' + k, SCALES[i]), await strip(k, SCALES[i]));
      for (var j = 0; j < SCALES.length; j++) await save(at('logo', SCALES[j]), await logo(SCALES[j], badge, wm));
      for (var q = 0; q < SCALES.length; q++) await save(at('icon', SCALES[q]), await icon(29 * SCALES[q], badge));
      await save('stamp-paw.png', await sprite(BS.paw, OXBLOOD));
      var done = {};
      for (var sn in BS.club) {
        var key = BS.club[sn].stamp;
        if (!done[key]) { done[key] = 1; await save('stamp-' + key + '.png', await sprite(BS.icons[key](), OXBLOOD)); }
      }
      for (var n = 1; n <= 12; n++) await save('num-' + n + '.png', digit(n));
      st.textContent = 'Listo: ' + saved.length + ' imágenes guardadas en art/wallet/.';
      document.title = 'LISTO ' + saved.length;
    } catch (e) {
      st.textContent = 'Error: ' + (e && e.message || e);
      document.title = 'ERROR';
    }
  })();
})();
