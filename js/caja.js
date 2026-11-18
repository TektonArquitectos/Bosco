/* Caja · Club Bosco.
   Pantalla de mostrador: el empleado entra con su PIN, escanea el QR del cliente y en dos toques suma
   el sello o entrega el premio. Si la cámara falla, teclea el código de seis letras o busca por nombre.
   Nada se decide aquí: el servidor valida el PIN, el QR, el tiempo entre sellos y los puntos. */
(function () {
  'use strict';
  var d = document, W = window;
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  var KEY = 'bosco_caja_v1';
  var root = $('#caja');
  var S = { token: null, me: null, cfg: null, member: null, pin: '', busy: false, scan: null };
  var reduce = !d.documentElement.classList.contains('anim');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function readLS() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function writeLS(v) { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) { /* modo privado */ } }
  function api(body) {
    var h = { 'Content-Type': 'application/json' };
    if (S.token) h.Authorization = 'Bearer ' + S.token;
    return fetch('/api/caja', { method: 'POST', headers: h, body: JSON.stringify(body), cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; }); });
  }
  var tT;
  function toast(msg, kind, ms) {
    var t = $('#toast') || d.body.appendChild(Object.assign(d.createElement('div'), { id: 'toast' }));
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    clearTimeout(tT);
    tT = setTimeout(function () { t.remove(); }, ms || 3800);
  }
  function stampsFor(withPet) {
    var c = S.cfg || {};
    var per = Math.max(1, Number(c.stampsPerVisit) || 1);
    var pet = c.petBonus == null ? 1 : Math.max(0, Number(c.petBonus) || 0);
    return per + (withPet ? pet : 0);
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* sin motor */ } }
  function wordmark() {
    var wm = W.BOSCO_WM;
    return wm ? '<svg viewBox="0 0 ' + wm.w + ' ' + wm.h + '" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + wm.fill + '"/></svg>' : '<b>bosco</b>';
  }
  function ago(iso) {
    if (!iso) return 'nunca';
    var m = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return 'hace un momento';
    if (m < 60) return 'hace ' + m + ' min';
    var h = Math.floor(m / 60);
    if (h < 24) return 'hace ' + h + ' h';
    var dd = Math.floor(h / 24);
    return dd === 1 ? 'ayer' : 'hace ' + dd + ' días';
  }

  var I = {
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.2-2h6.8l1.2 2h1.8A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 13h18M12 9v12"/><path d="M12 9S10.5 4 8 4a2.4 2.4 0 0 0 0 5M12 9s1.5-5 4-5a2.4 2.4 0 0 1 0 5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5.2 5L20 6.5"/></svg>',
    paw: '<svg viewBox="0 0 64 64" fill="currentColor"><ellipse cx="32" cy="42" rx="15" ry="12"/><ellipse cx="14" cy="27" rx="7" ry="9"/><ellipse cx="26" cy="18" rx="7" ry="9.5"/><ellipse cx="40" cy="18" rx="7" ry="9.5"/><ellipse cx="51" cy="27" rx="7" ry="9"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l-7 7 7 7"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9L3 12l6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L1.8 20.5h20.4z"/><path d="M12 9.5v5M12 17.6v.1"/></svg>',
    find: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><circle cx="10.6" cy="10.6" r="6.8"/><path d="M15.6 15.6L21 21"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.6"/><path d="M10.5 18.5h3"/></svg>'
  };

  /* ───────────────────────── PIN ───────────────────────── */
  function screenPin(msg) {
    S.pin = '';
    root.innerHTML = '<section class="pin" id="pinbox">'
      + '<span class="pin-logo">' + wordmark() + '</span>'
      + '<h1 class="pin-t">Caja</h1>'
      + '<p class="pin-p">' + (msg ? esc(msg) : 'Escribe tu PIN y toca Entrar.') + '</p>'
      + '<div class="dots" id="dots"></div>'
      + '<div class="keys">'
      + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button class="key" data-k="' + n + '">' + n + '</button>'; }).join('')
      + '<button class="key key--fn" data-k="del" aria-label="Borrar un dígito">' + I.del + '</button>'
      + '<button class="key" data-k="0">0</button>'
      + '<button class="key key--fn key--ok" data-k="ok">Entrar</button>'
      + '</div></section>';
    paintDots();
    $$('.key').forEach(function (b) { b.addEventListener('click', function () { keyPress(b.getAttribute('data-k')); }); });
    d.addEventListener('keydown', pinKeyboard);
  }
  function pinKeyboard(e) {
    if (!$('#pinbox')) { d.removeEventListener('keydown', pinKeyboard); return; }
    if (/^\d$/.test(e.key)) keyPress(e.key);
    else if (e.key === 'Backspace') keyPress('del');
    else if (e.key === 'Enter') tryPin();
  }
  function paintDots() {
    var n = Math.max(4, S.pin.length);
    $('#dots').innerHTML = Array.from({ length: n }, function (_, i) { return '<i class="' + (i < S.pin.length ? 'on' : '') + '"></i>'; }).join('');
  }
  function keyPress(k) {
    if (S.busy) return;
    if (k === 'del') S.pin = S.pin.slice(0, -1);
    else if (k === 'ok') { tryPin(); return; }
    else if (S.pin.length < 8) { S.pin += k; buzz(8); }
    paintDots();
  }
  function tryPin() {
    if (S.busy || S.pin.length < 4) return;
    S.busy = true;
    var box = $('#pinbox');
    api({ a: 'login', pin: S.pin }).then(function (r) {
      S.busy = false;
      if (!r.json.ok) {
        S.pin = '';
        paintDots();
        box.classList.add('shake');
        setTimeout(function () { box.classList.remove('shake'); }, 450);
        buzz([40, 60, 40]);
        $('.pin-p').textContent = r.json.error === 'sin-empleados'
          ? 'Todavía no hay empleados dados de alta. Pídelo en el panel de administración.'
          : 'Ese PIN no es de nadie. Inténtalo otra vez.';
        return;
      }
      S.token = r.json.token;
      S.me = { name: r.json.name };
      writeLS({ token: S.token, name: r.json.name });
      d.removeEventListener('keydown', pinKeyboard);
      screenHome();
      toast('Hola, ' + r.json.name + '. Buen turno.', 'ok');
      api({ a: 'me' }).then(function (x) { if (x.json && x.json.ok) S.cfg = x.json.config; }, function () { /* opcional */ });
    }, function () { S.busy = false; toast('Sin conexión.', 'bad'); });
  }

  /* ───────────────────────── inicio ───────────────────────── */
  function bar() {
    return '<header class="bar"><span class="bar-logo">' + wordmark() + '</span><span class="bar-t">Caja</span>'
      + '<span class="bar-who"><b>' + esc(S.me ? S.me.name : '') + '</b><button class="out" id="out">Salir</button></span></header>';
  }
  function wireBar() {
    var o = $('#out');
    if (o) o.addEventListener('click', function () {
      if (!confirm('¿Cerrar tu turno en esta pantalla?')) return;
      writeLS(null); S.token = null; S.me = null; screenPin();
    });
  }
  function screenHome() {
    root.innerHTML = bar() + '<section class="home">'
      + '<button class="btn btn--go btn--big" id="scan">' + I.cam + ' Escanear tarjeta</button>'
      + '<p class="hint">Pídele al cliente que abra su tarjeta y toque <b>Mostrar mi código</b>.</p>'
      + '<div class="sep">o búscalo</div>'
      + '<form class="find" id="ff"><input id="q" placeholder="Código, nombre o teléfono" autocomplete="off" autocapitalize="characters" enterkeyhint="search">'
      + '<button class="btn btn--go" type="submit" aria-label="Buscar">' + I.find + '</button></form>'
      + '<div class="hits" id="hits"></div>'
      + '</section>';
    wireBar();
    $('#scan').addEventListener('click', openScanner);
    $('#ff').addEventListener('submit', function (e) { e.preventDefault(); doFind(); });
    liveSearch($('#q'), $('#hits'), function (code) { lookup({ code: code }); });
    $('#q').focus();
  }
  /* resultados mientras escribe: espera una pausa corta del teclado y descarta respuestas viejas,
     así lo que se ve siempre corresponde a lo que está escrito ahora */
  var searchSeq = 0;
  function liveSearch(input, box, onPick) {
    var t = 0;
    input.addEventListener('input', function () {
      clearTimeout(t);
      var q = input.value.trim();
      if (/(^|[?&=])(C1|P1)\.|\/club\?(v|p)=/.test(q)) return;   /* un lector de QR escribiendo: esperar al Enter */
      if (q.length < 2) { searchSeq++; box.innerHTML = ''; return; }
      t = setTimeout(function () { searchList(q, box, onPick); }, 220);
    });
  }
  function doFind() {
    var q = $('#q').value.trim();
    if (q.length < 2) return;
    /* un lector de QR de mostrador (USB o Bluetooth) «teclea» la URL del QR aquí: se trata como escaneo */
    if (/(^|[?&=])(C1|P1)\.|\/club\?(v|p)=/.test(q)) { $('#q').value = ''; onScanned(q); return; }
    var box = $('#hits');
    box.innerHTML = '<p class="hint">Buscando…</p>';
    var code = q.toUpperCase().replace(/[^0-9A-Z]/g, '');
    /* si parece un código de socio, va directo */
    if (code.length === 6) {
      lookup({ code: code }).then(function (found) { if (!found) searchList(q, box); });
      return;
    }
    searchList(q, box);
  }
  function searchList(q, box, onPick) {
    var my = ++searchSeq;
    if (!box.firstChild) box.innerHTML = '<p class="hint">Buscando…</p>';
    api({ a: 'search', q: q }).then(function (r) {
      if (my !== searchSeq) return;
      if (r.status === 401) { writeLS(null); S.token = null; screenPin('Tu turno expiró. Vuelve a entrar con tu PIN.'); return; }
      if (!r.json.ok) { box.innerHTML = '<p class="hint">No se pudo buscar.</p>'; return; }
      if (!r.json.results.length) { box.innerHTML = '<p class="hint">Nadie con ese nombre o teléfono. Revisa cómo se escribe o usa su código.</p>'; return; }
      box.innerHTML = r.json.results.map(function (m) {
        return '<button class="hit" data-c="' + esc(m.code) + '" data-n="' + esc(m.name || m.pet || m.code) + '"><span><b>' + esc(m.name || m.pet || 'Socio') + '</b>'
          + '<span>' + (m.pet && m.name ? '🐾 ' + esc(m.pet) + (m.tail ? ' · ' : '') : '') + (m.tail ? '···' + esc(m.tail) : '') + '</span></span>'
          + '<span class="hit-code">' + esc(m.code) + '</span></button>';
      }).join('');
      $$('.hit', box).forEach(function (b) { b.addEventListener('click', function () { (onPick || function (c) { lookup({ code: c }); })(b.getAttribute('data-c'), b.getAttribute('data-n')); }); });
    }, function () { if (my === searchSeq) box.innerHTML = '<p class="hint">Sin conexión.</p>'; });
  }

  /* ───────────────────────── cámara ───────────────────────── */
  function openScanner() {
    var el = d.createElement('div');
    el.className = 'scan';
    el.innerHTML = '<video id="v" playsinline muted autoplay></video>'
      + '<div class="scan-ui"><div class="scan-box"><div class="frame"><span class="laser"></span></div></div>'
      + '<p class="scan-t" id="st">Apunta al QR de la tarjeta del cliente</p>'
      + '<button class="btn" id="sx">Cancelar</button></div>';
    d.body.appendChild(el);
    $('#sx', el).addEventListener('click', closeScanner);
    S.scan = { el: el, stop: false, stream: null };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
      .then(function (stream) {
        if (S.scan.stop) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        S.scan.stream = stream;
        var v = $('#v', el);
        v.srcObject = stream;
        return v.play().then(function () { return startDecode(v); });
      })
      .catch(function (e) {
        var why = (e && e.name === 'NotAllowedError')
          ? 'No diste permiso para la cámara. Puedes teclear el código del cliente.'
          : 'No se pudo abrir la cámara en este aparato. Teclea el código del cliente.';
        closeScanner();
        toast(why, 'bad', 6000);
      });
  }
  function closeScanner() {
    if (!S.scan) return;
    S.scan.stop = true;
    if (S.scan.stream) S.scan.stream.getTracks().forEach(function (t) { t.stop(); });
    S.scan.el.remove();
    S.scan = null;
  }
  /* el navegador trae lector propio en Android/Chrome; en los demás cargamos jsQR solo si hace falta */
  function startDecode(video) {
    var hit = function (text) {
      if (!S.scan || S.scan.stop) return;
      buzz(60);
      closeScanner();
      onScanned(text);
    };
    if (W.BarcodeDetector) {
      return W.BarcodeDetector.getSupportedFormats().then(function (f) {
        if (f.indexOf('qr_code') < 0) return loadJsQR(video, hit);
        var det = new W.BarcodeDetector({ formats: ['qr_code'] });
        (function tick() {
          if (!S.scan || S.scan.stop) return;
          det.detect(video).then(function (codes) {
            if (codes && codes.length) return hit(codes[0].rawValue);
            setTimeout(tick, 160);
          }).catch(function () { setTimeout(tick, 350); });
        })();
      }).catch(function () { return loadJsQR(video, hit); });
    }
    return loadJsQR(video, hit);
  }
  function loadJsQR(video, hit) {
    var st = $('#st');
    if (st) st.textContent = 'Preparando el lector…';
    return new Promise(function (res) {
      if (W.jsQR) return res();
      var s = d.createElement('script');
      s.src = 'js/vendor/jsqr.min.js';
      s.onload = res;
      s.onerror = function () { closeScanner(); toast('No se pudo cargar el lector. Teclea el código.', 'bad', 6000); };
      d.head.appendChild(s);
    }).then(function () {
      if (!W.jsQR || !S.scan || S.scan.stop) return;
      if (st) st.textContent = 'Apunta al QR de la tarjeta del cliente';
      var c = d.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
      (function tick() {
        if (!S.scan || S.scan.stop) return;
        var w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          var side = Math.min(w, h) * 0.72;
          c.width = Math.round(side / 2);
          c.height = Math.round(side / 2);
          ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, c.width, c.height);
          var img = ctx.getImageData(0, 0, c.width, c.height);
          var r = W.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (r && r.data) return hit(r.data);
        }
        setTimeout(tick, 120);
      })();
    });
  }
  /* el QR lleva una URL del club con el token; aceptamos también el token pelón */
  function onScanned(text) {
    var t = String(text || '').trim();
    try { var u = new URL(t); t = u.searchParams.get('v') || u.searchParams.get('p') || t; } catch (e) { /* no era URL */ }
    if (/^P1\./.test(t)) return pairScreen(t);
    if (/^C1\./.test(t)) return lookup({ token: t });
    var code = t.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length === 6) return lookup({ code: code });
    toast('Ese QR no es de una tarjeta Bosco.', 'bad');
  }

  /* ───────────────────────── vincular el celular del cliente ─────────────────────────
     El cliente tocó «Que me registren en caja» y enseña un QR. Aquí se le crea la tarjeta (nombre y/o
     perrito y celular) o se busca la que ya tiene; en cuanto se guarda, su celular la recibe solo. */
  function pairScreen(pt) {
    api({ a: 'pair-look', pt: pt }).then(function (r) {
      if (r.status === 401) { writeLS(null); S.token = null; screenPin('Tu turno expiró. Vuelve a entrar con tu PIN.'); return; }
      if (!r.json.ok) { toast(r.json.error === 'pase-vencido' ? 'Ese código ya venció. Que el cliente genere otro.' : 'Ese QR no es válido.', 'bad', 5000); return; }
      var askPhone = r.json.askPhone;
      root.innerHTML = bar() + '<section class="who">'
        + '<button class="btn btn--soft btn--sm" id="back" style="width:auto;align-self:start">' + I.back + ' Cancelar</button>'
        + '<div class="who-card"><p class="ask-t" style="text-align:left">Vincular celular</p>'
        + '<p class="hint" style="text-align:left;margin:4px 0 0">¿Es cliente nuevo o ya tenía tarjeta? Su celular la recibe en cuanto guardes.</p></div>'
        + '<div class="row2"><button class="btn btn--go btn--sm" id="tab-new">Tarjeta nueva</button><button class="btn btn--soft btn--sm" id="tab-old">Ya tiene tarjeta</button></div>'
        + '<form class="pf" id="pf-new" novalidate>'
        + '<label class="pf-f"><span>Nombre</span><input id="pn" maxlength="40" autocomplete="off" placeholder="Nombre del cliente"></label>'
        + '<label class="pf-f"><span>Su perrito</span><input id="pp" maxlength="40" autocomplete="off" placeholder="Nombre del perrito (opcional)"></label>'
        + (askPhone ? '<label class="pf-f"><span>Celular</span><input id="pt" type="tel" inputmode="tel" maxlength="20" autocomplete="off" placeholder="10 dígitos, o +código del país"></label>' : '')
        + '<button class="btn btn--ok btn--big" type="submit" id="pgo">' + I.check + ' Crear y vincular</button></form>'
        + '<div class="pf" id="pf-old" hidden>'
        + '<form class="find" id="pff"><input id="pq" placeholder="Código, nombre o teléfono" autocomplete="off" autocapitalize="characters" enterkeyhint="search">'
        + '<button class="btn btn--go" type="submit" aria-label="Buscar">' + I.find + '</button></form>'
        + '<div class="hits" id="phits"></div></div>'
        + '</section>';
      wireBar();
      $('#back').addEventListener('click', screenHome);
      function tab(old) {
        $('#pf-new').hidden = old; $('#pf-old').hidden = !old;
        $('#tab-new').className = 'btn btn--sm ' + (old ? 'btn--soft' : 'btn--go');
        $('#tab-old').className = 'btn btn--sm ' + (old ? 'btn--go' : 'btn--soft');
        (old ? $('#pq') : $('#pn')).focus();
      }
      $('#tab-new').addEventListener('click', function () { tab(false); });
      $('#tab-old').addEventListener('click', function () { tab(true); });
      $('#pn').focus();

      $('#pf-new').addEventListener('submit', function (e) {
        e.preventDefault();
        var name = $('#pn').value.trim(), pet = $('#pp').value.trim(), phone = $('#pt') ? $('#pt').value.trim() : '';   /* el servidor lo pasa a formato internacional (+52 si son 10 dígitos) */
        if (name.length < 2 && pet.length < 2) { toast('Escribe su nombre o el de su perrito.', 'bad'); return; }
        var pd = phone.replace(/\D/g, '');
        if (askPhone && (phone[0] === '+' ? pd.length < 8 : pd.length !== 10)) { toast('El celular lleva 10 dígitos (o +código del país).', 'bad'); return; }
        sendPair({ pt: pt, name: name, pet: pet, phone: phone }, $('#pgo'));
      });
      function pick(code, name) {
        ask('¿Vincular a ' + name + '?', 'Su tarjeta <b>' + esc(code) + '</b> pasa a este celular con todos sus sellos.<br>El celular anterior deja de tenerla.',
          'Sí, vincular', 'btn--ok', function (close, back) { sendPair({ pt: pt, code: code }, null, close, back); });
      }
      $('#pff').addEventListener('submit', function (e) { e.preventDefault(); var q = $('#pq').value.trim(); if (q.length >= 2) searchList(q, $('#phits'), pick); });
      liveSearch($('#pq'), $('#phits'), pick);
    }, function () { toast('Sin conexión.', 'bad'); });
  }
  function sendPair(body, btn, close, back) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; }
    api(Object.assign({ a: 'pair' }, body)).then(function (r) {
      if (btn) btn.disabled = false;
      if (!r.json.ok) {
        if (back) back();
        var e = r.json.error;
        toast(e === 'telefono-existe' ? 'Ese celular ya tiene tarjeta (' + (r.json.code || '') + '). Usa «Ya tiene tarjeta».'
          : e === 'pase-vencido' ? 'El código del cliente venció. Que genere otro.'
            : e === 'telefono' ? 'El celular lleva 10 dígitos.' : e === 'nombre' ? 'Escribe su nombre o el de su perrito.' : 'No se pudo vincular.', 'bad', 5500);
        return;
      }
      if (close) close();
      buzz([60, 50, 90]);
      var m = r.json.member;
      done('ok', r.json.created ? 'Tarjeta creada' : 'Celular vinculado', esc(m.name || m.pet || m.code) + ' ya la tiene en su celular. Código <b>' + esc(m.code) + '</b>.');
    }, function () { if (btn) btn.disabled = false; if (back) back(); toast('Sin conexión.', 'bad'); });
  }

  /* ───────────────────────── ficha del socio ───────────────────────── */
  function lookup(q) {
    return api(Object.assign({ a: 'lookup' }, q)).then(function (r) {
      if (r.status === 401) { writeLS(null); S.token = null; screenPin('Tu turno expiró. Vuelve a entrar con tu PIN.'); return false; }
      if (!r.json.ok) {
        toast(r.json.error === 'no-existe' ? 'No encontramos esa tarjeta.'
          : r.json.error === 'qr-invalido' ? 'Ese QR no es válido.' : 'No se pudo consultar.', 'bad');
        return false;
      }
      S.member = r.json.member;
      screenMember(r.json.warn, r.json.cooldown);
      stampChoice(r.json.cooldown);
      return true;
    }, function () { toast('Sin conexión.', 'bad'); return false; });
  }

  function screenMember(warn, cool) {
    var m = S.member;
    var goal = m.goal || 10;
    var dots = '';
    for (var i = 1; i <= Math.max(goal, m.points); i++) dots += '<i class="' + (i <= m.points ? 'on' : '') + '"></i>';
    var win = m.available && m.available.length;

    root.innerHTML = bar() + '<section class="who">'
      + '<button class="btn btn--soft btn--sm" id="back" style="width:auto;align-self:start">' + I.back + ' Otro cliente</button>'
      + '<div class="who-card">'
      + '<div class="who-top"><span><span class="who-n">' + esc(m.name || m.pet || 'Socio') + '</span>'
      + '<span class="who-sub">' + (m.pet ? '🐾 ' + esc(m.pet) + ' · ' : '') + 'Última visita ' + esc(ago(m.lastStampAt)) + '</span></span>'
      + '<span class="who-code"><b>' + esc(m.code) + '</b><span>socio</span></span></div>'
      + '<p class="pts"><b>' + m.points + '</b><span>' + (m.points === 1 ? 'sello' : 'sellos') + (m.next ? (m.next.missing === 1 ? ' · falta 1 para ' : ' · faltan ' + m.next.missing + ' para ') + esc(m.next.name.toLowerCase()) : '') + '</span></p>'
      + '<div class="dotrow">' + dots + '</div></div>'

      + (warn ? '<p class="flag flag--warn">' + I.warn + '<span>' + esc(warn) + '</span></p>' : '')
      + (win ? '<p class="flag flag--win">' + I.gift + '<span><b>Tiene premio disponible.</b> Entrégalo y toca el botón de canjear.</span></p>' : '')
      + (cool ? '<p class="flag flag--warn">' + I.warn + '<span>Ya se le marcó un sello ' + esc(ago(m.lastStampAt)) + '. Puedes sumar otro de todas formas si de verdad es una compra nueva.</span></p>' : '')

      + '<button class="btn btn--go btn--big" id="add">' + I.plus + ' Agregar sellos</button>'
      + (win ? m.available.map(function (r) {
        return '<button class="btn btn--win" data-r="' + esc(r.id) + '">' + I.gift + ' Canjear ' + esc(r.name.toLowerCase()) + (r.saved ? ' (guardado)' : '') + '</button>';
      }).join('') : '')
      + '<div class="row2"><button class="btn btn--soft btn--sm" id="rec">' + I.phone + ' Cambió de celular</button>'
      + '<button class="btn btn--soft btn--sm" id="again">' + I.find + ' Buscar otro</button></div>'
      + '</section>';

    wireBar();
    $('#back').addEventListener('click', screenHome);
    $('#again').addEventListener('click', screenHome);
    $('#add').addEventListener('click', function () { stampChoice(cool); });
    $$('[data-r]').forEach(function (b) { b.addEventListener('click', function () { askRedeem(b.getAttribute('data-r')); }); });
    $('#rec').addEventListener('click', showRecovery);
  }

  /* ── confirmar (el segundo toque) ── */
  function ask(title, html, label, cls, go) {
    var el = d.createElement('div');
    el.className = 'ask';
    el.innerHTML = '<div class="ask-card"><p class="ask-t">' + esc(title) + '</p><p class="ask-p">' + html + '</p>'
      + '<button class="btn ' + cls + '" id="yes">' + esc(label) + '</button>'
      + '<button class="btn btn--soft btn--sm" id="no">Cancelar</button></div>';
    d.body.appendChild(el);
    $('#no', el).addEventListener('click', function () { el.remove(); });
    el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
    $('#yes', el).addEventListener('click', function () {
      var b = $('#yes', el);
      if (b.disabled) return;
      b.disabled = true;
      b.innerHTML = '<span class="spin"></span>';
      go(function () { el.remove(); }, function () { b.disabled = false; b.textContent = label; });
    });
  }
  /* ── sumar sellos: en cuanto se escanea la tarjeta (o se elige al cliente en el buscador) aparece esta
     pantalla con tres opciones grandes. Un toque y queda: no hay segundo «¿seguro?». ── */
  /* un id por intención: si la red falla y el barista vuelve a tocar, el servidor no lo cuenta dos veces */
  function opId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function stampChoice(cool) {
    var m = S.member, op = opId();
    var one = stampsFor(false), two = stampsFor(true);
    var old = $('.ask'); if (old) old.remove();
    var el = d.createElement('div');
    el.className = 'ask ask--stamp';
    el.innerHTML = '<div class="ask-card">'
      + '<p class="ask-t">' + esc(m.name || m.pet || m.code) + '</p>'
      + '<p class="ask-p">' + (m.pet && m.name ? '🐾 ' + esc(m.pet) + ' · ' : '') + 'Tiene <b>' + m.points + ' ' + (m.points === 1 ? 'sello' : 'sellos') + '</b>'
      + (m.next ? (m.next.missing === 1 ? ' · le falta 1 para ' : ' · le faltan ' + m.next.missing + ' para ') + esc(m.next.name.toLowerCase()) : '') + '</p>'
      + (m.available && m.available.length ? '<p class="flag flag--win">' + I.gift + '<span><b>Tiene premio disponible.</b> Toca Cancelar para canjearlo.</span></p>' : '')
      + (cool ? '<p class="flag flag--warn">' + I.warn + '<span>Ya se le marcó un sello ' + esc(ago(m.lastStampAt)) + '. Suma solo si es una compra nueva.</span></p>' : '')
      + '<button class="btn btn--ok btn--big" data-pet="0">' + I.plus + ' Agregar ' + one + ' sello' + (one === 1 ? '' : 's') + '</button>'
      + (two > one ? '<button class="btn btn--go btn--big" data-pet="1">' + I.paw + ' Agregar ' + two + ' sellos<small>viene con su perrito</small></button>' : '')
      + '<button class="btn btn--soft" id="no">Cancelar</button></div>';
    d.body.appendChild(el);
    $('#no', el).addEventListener('click', function () { el.remove(); });
    el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
    $$('[data-pet]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        if (el.classList.contains('busy')) return;
        el.classList.add('busy');
        var label = b.innerHTML, withPet = b.getAttribute('data-pet') === '1';
        b.innerHTML = '<span class="spin"></span>';
        api({ a: 'stamp', code: m.code, withPet: withPet, override: !!cool, op: op }).then(function (r) {
          el.classList.remove('busy');
          b.innerHTML = label;
          if (r.status === 401) { el.remove(); writeLS(null); S.token = null; screenPin('Tu turno expiró. Vuelve a entrar con tu PIN.'); return; }
          if (!r.json.ok) {
            /* alguien más lo selló hace un momento: se avisa aquí mismo y el siguiente toque ya cuenta */
            if (r.json.error === 'cooldown') { cool = { mins: r.json.mins, wait: r.json.wait }; S.member.lastStampAt = new Date(Date.now() - r.json.mins * 60000).toISOString(); el.remove(); stampChoice(cool); return; }
            toast('No se pudo: ' + (r.json.error || ''), 'bad');
            return;
          }
          el.remove();
          S.member = r.json.member;
          buzz(90);
          var mm = r.json.member;
          var extra = (mm.available && mm.available.length)
            ? '¡Ya tiene premio! ' + mm.available[0].name
            : (mm.next ? (mm.next.missing === 1 ? 'Le falta 1 para ' : 'Le faltan ' + mm.next.missing + ' para ') + mm.next.name.toLowerCase() : '');
          var sent = r.json.pushed ? '<br><small>📲 Le avisamos a su celular.</small>' : '';
          done('ok', r.json.added > 1 ? '+' + r.json.added + ' sellos' : 'Sello sumado', esc(mm.name || mm.pet || mm.code) + ' tiene ' + mm.points + '. ' + esc(extra) + sent);
        }, function () { el.classList.remove('busy'); b.innerHTML = label; toast('Sin conexión.', 'bad'); });
      });
    });
  }
  function askRedeem(id) {
    var m = S.member;
    var r = (m.available || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var op = opId();
    var others = (m.available || []).filter(function (x) { return x.id !== id && !x.saved; });
    var what = r.saved ? 'Es un premio que tenía guardado: los sellos no cambian.'
      : r.final ? 'La tarjeta vuelve a empezar' + (m.points > m.goal ? ' (conserva ' + (m.points - m.goal) + ' sello' + (m.points - m.goal === 1 ? '' : 's') + ' extra)' : '') + '.'
        + (others.length ? '<br>' + others.map(function (x) { return esc(x.name); }).join(', ') + ': se le guarda para después.' : '')
        : 'Sus sellos se quedan: sigue juntando para ' + esc(((m.next && m.next.name) || 'el premio mayor').toLowerCase()) + '.';
    ask('¿Entregar premio?', '<b>' + esc(r.name) + '</b> a <b>' + esc(m.name || m.pet || m.code) + '</b>.<br>' + what,
      'Sí, entregar', 'btn--win', function (close, back) {
        api({ a: 'redeem', code: m.code, rewardId: id, op: op }).then(function (res) {
          if (!res.json.ok) { back(); toast(res.json.error === 'puntos' ? 'Le faltan ' + res.json.need + ' sellos.' : res.json.error === 'ya-canjeado' ? 'Ese premio ya se canjeó en esta tarjeta.' : 'No se pudo canjear.', 'bad'); return; }
          close();
          S.member = res.json.member;
          buzz([60, 50, 90]);
          done('win', '¡Entregado!', esc(r.name) + '. Tiene ' + res.json.member.points + ' sello' + (res.json.member.points === 1 ? '' : 's') + ' en su tarjeta.');
        }, function () { back(); toast('Sin conexión.', 'bad'); });
      });
  }
  function done(kind, title, text) {
    var el = d.createElement('div');
    el.className = 'done' + (kind === 'win' ? ' done--win' : '');
    el.innerHTML = '<div class="done-in"><span class="done-i">' + (kind === 'win' ? I.gift : I.check) + '</span>'
      + '<p class="done-t">' + esc(title) + '</p><p class="done-p">' + text + '</p>'
      + '<button class="done-x" id="dx">Siguiente cliente</button></div>';
    d.body.appendChild(el);
    var go = function () { el.remove(); screenHome(); };
    $('#dx', el).addEventListener('click', go);
    setTimeout(function () { if (el.isConnected) go(); }, 4200);
  }

  /* ── el cliente cambió de celular: le damos un QR para recuperar su tarjeta ── */
  function showRecovery() {
    var m = S.member;
    api({ a: 'recovery', code: m.code }).then(function (r) {
      if (!r.json.ok) { toast('No se pudo generar.', 'bad'); return; }
      var url = location.origin + '/club?r=' + r.json.rt;
      var svg = '';
      try { var q = W.qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { /* abajo el texto */ }
      var el = d.createElement('div');
      el.className = 'ask';
      el.innerHTML = '<div class="ask-card"><div class="rec"><p class="ask-t">Que lo escanee</p>'
        + '<p class="ask-p">Con la cámara de su celular nuevo. Su tarjeta vuelve con todos sus sellos.</p>'
        + '<div class="rec-qr">' + (svg || '<p class="ask-p">' + esc(url) + '</p>') + '</div>'
        + '<p class="ask-p">Sirve una sola vez y vale ' + r.json.minutes + ' minutos. El celular viejo deja de tener la tarjeta.</p>'
        + '<button class="btn btn--soft" id="rx">Listo</button></div></div>';
      d.body.appendChild(el);
      $('#rx', el).addEventListener('click', function () { el.remove(); });
      el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
    }, function () { toast('Sin conexión.', 'bad'); });
  }

  /* ───────────────────────── arranque ───────────────────────── */
  function noStorage() {
    root.innerHTML = '<header class="bar"><span class="bar-logo">' + wordmark() + '</span><span class="bar-t">Caja</span></header>'
      + '<p class="note"><b>El Club todavía no está encendido.</b> Falta conectar su almacenamiento en Vercel. '
      + 'Revisa el panel de administración del menú.</p>';
  }
  var saved = readLS();
  if (saved && saved.token) {
    S.token = saved.token;
    S.me = { name: saved.name };
    api({ a: 'me' }).then(function (r) {
      if (r.json && r.json.ready === false) return noStorage();
      if (!r.json.ok) { writeLS(null); S.token = null; screenPin(); return; }
      S.me = r.json.me;
      S.cfg = r.json.config;
      screenHome();
    }, function () { screenHome(); });
  } else {
    fetch('/api/caja?a=me', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ready === false) return noStorage();
      screenPin();
    }, function () { screenPin(); });
  }
})();
