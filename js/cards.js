/* Bosco · las tarjetas de «Los consentidos».
   Un solo dibujante para el menú y para la vista previa chiquita del panel, así lo que se ve al editar es
   exactamente lo que verán los clientes. Dos diseños:
     · Clásica (la de siempre): foto o dibujo flotando arriba sobre un círculo, título en letra del menú.
     · Póster: fondo de color a todo lo ancho, título en letra elegante, texto en mayúsculas, la foto grande
       y una leyenda chiquita al pie (como los anuncios de Instagram de temporada).
   Las tarjetas guardadas antes no traen `layout`: se dibujan exactamente como antes. */
(function () {
  'use strict';
  var W = window;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var PHOTO_SEED = { 'img/dog-close.webp': 1, 'img/flatbread.webp': 1, 'img/ilustracion.webp': 1, 'img/interior-arch.webp': 1, 'img/interior-bar.webp': 1, 'img/interior-salon.webp': 1, 'img/interior-wide.webp': 1, 'img/vitrina.webp': 1 };
  function kindOf(src, declared) {
    if (declared === 'cut' || declared === 'photo') return declared;
    if (!src) return 'photo';
    if (/\.svg(\?|$)/i.test(src)) return 'cut';
    if (/^(img|art)\//.test(src)) return PHOTO_SEED[src] ? 'photo' : 'cut';
    return 'photo';
  }
  function img(src, w, h, cls, style, attrs, alt) {
    return '<img' + (cls ? ' class="' + cls + '"' : '') + (style ? ' style="' + style + '"' : '') + ' src="' + esc(src) + '"'
      + (w ? ' width="' + w + '" height="' + h + '"' : '') + ' alt="' + esc(alt || '') + '"' + (attrs || '') + '>';
  }
  function slot(src, kind, w, h, cls, style, attrs, alt) {
    var k = kindOf(src, kind);
    return img(src, k === 'cut' ? w : 0, h, (cls || '') + (k === 'cut' ? ' cut' : ' photo'), style, attrs, alt);
  }

  /* colores del póster: los del anuncio y algunos de la casa */
  var POSTER_BG = [
    ['#2E0508', 'Vino oscuro'], ['#4A0E14', 'Vino'], ['#442B31', 'Ciruela'], ['#3A2418', 'Chocolate'],
    ['#1F3A2E', 'Verde pino'], ['#0F2A3D', 'Azul noche'], ['#EBD6CF', 'Rosa'], ['#EDE6D9', 'Crema']
  ];
  var POSTER_DEF = { bg: '#2E0508', font: 'script', size: 'm', pos: 'tl', imgPos: 'bc' };
  function hexOk(h) { return /^#[0-9a-f]{6}$/i.test(String(h || '')); }
  /* ¿fondo claro? entonces el texto va en café oscuro en lugar de blanco */
  function isLight(hex) {
    if (!hexOk(hex)) return false;
    var n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 165;
  }
  function pick(v, list, def) { return list.indexOf(v) > -1 ? v : def; }

  function foot(c) {
    var price = '';
    if (c.price) {
      var m = /^(desde|a partir de)\s+(.+)$/i.exec(String(c.price).trim());
      price = m ? '<small>' + esc(m[1]) + '</small> ' + esc(m[2]) : esc(c.price);
    }
    var link = c.link && c.linkText ? '<a class="card-link" href="#' + esc(c.link) + '" data-go="' + esc(c.link) + '">' + esc(c.linkText) + '</a>' : '';
    var f = (price || link) ? '<div class="card-foot">' + (price ? '<span class="card-price">' + price + '</span>' : '') + link + '</div>' : '';
    if (!f && c.note) f = '<div class="card-foot"><span class="card-note">' + esc(c.note) + '</span></div>';
    else if (c.note) f = '<p class="card-note">' + esc(c.note) + '</p>' + f;
    return f;
  }

  function classicHTML(c, i) {
    var style = { plum: 'card--plum', wine: 'card--wine', blush: 'card--blush' }[c.style] || '';
    var k = kindOf(c.img, c.imgKind), art;
    if (c.img2) {
      art = '<div class="duo">' + slot(c.img2, c.img2Kind || c.imgKind, 900, 868, 'duo-b fl', '--fd:7.4s;--fdl:-1s;--r:9deg', ' loading="lazy"')
        + slot(c.img, c.imgKind, 847, 900, 'duo-a fl', '--fd:6.6s;--fdl:-3s;--r:-8deg', ' loading="lazy"') + '</div>';
    } else if (c.img && k === 'cut') {
      var cup = c.img.indexOf('cup-perso') > -1;
      art = img(c.img, 0, 0, (c.spin ? 'cut spin' : 'fl cut') + (cup ? ' card-cup' : ' card-one'), cup ? '--fd:6s;--rw:2deg' : (c.spin ? '' : '--fd:7s;--fdl:-2s'), (c.spin ? ' data-k="0.07"' : '') + (i ? ' loading="lazy"' : ''), c.alt || c.title);
      if (cup) style += ' card--cup';
    } else if (c.img) {
      art = img(c.img, 0, 0, 'photo', '', ' loading="lazy"', c.alt || c.title);
    } else art = '';
    return '<article class="card ' + style + '" data-edit="card:' + esc(c.id) + '"><div class="card-art">' + art + '</div>'
      + (c.tag ? '<span class="card-tag">' + esc(c.tag) + '</span>' : '')
      + '<h3>' + esc(c.title) + '</h3>' + (c.text ? '<p>' + esc(c.text) + '</p>' : '') + foot(c) + '</article>';
  }

  function posterHTML(c, i) {
    var bg = hexOk(c.bg) ? c.bg : POSTER_DEF.bg;
    var font = pick(c.font, ['script', 'display'], POSTER_DEF.font);
    var size = pick(c.size, ['s', 'm', 'l'], POSTER_DEF.size);
    var pos = pick(c.pos, ['tl', 'tc', 'ml'], POSTER_DEF.pos);
    var ip = pick(c.imgPos, ['bc', 'br', 'r', 'big'], POSTER_DEF.imgPos);
    var cls = 'card card--poster ps-' + pos + ' pi-' + ip + ' pt-' + size + ' pf-' + font + (isLight(bg) ? ' on-light' : '');
    var art = '';
    if (c.img) {
      var k = kindOf(c.img, c.imgKind);
      art = '<div class="poster-art">' + img(c.img, 0, 0, k === 'cut' ? 'cut' : 'photo', '', i ? ' loading="lazy"' : '', c.alt || String(c.title || '').replace(/\n/g, ' ')) + '</div>';
    }
    var title = esc(c.title).replace(/\r?\n/g, '<br>');
    return '<article class="' + cls + '" style="--pbg:' + bg + '" data-edit="card:' + esc(c.id) + '">' + art
      + '<div class="poster-txt">'
      + (c.tag ? '<span class="card-tag">' + esc(c.tag) + '</span>' : '')
      + '<h3>' + title + '</h3>'
      + (c.text ? '<p class="poster-sub">' + esc(c.text) + '</p>' : '')
      + foot(c) + '</div>'
      + (c.legal ? '<p class="poster-legal">' + esc(c.legal) + '</p>' : '')
      + '</article>';
  }

  function cardHTML(c, i) { return c && c.layout === 'poster' ? posterHTML(c, i) : classicHTML(c, i); }

  W.BoscoCards = { cardHTML: cardHTML, posterBG: POSTER_BG, posterDefaults: POSTER_DEF, isLight: isLight, kindOf: kindOf };
})();
