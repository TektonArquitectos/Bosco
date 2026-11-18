/* Club Bosco · la entrada desde el menú.
   Arriba del menú vive una pestaña con una lucecita caramelo que parpadea. Se toca, o se jala el menú hacia
   abajo desde el tope, y la tarjeta del Club aparece girando antes de abrir su página. Si el cliente ya tiene
   tarjeta en este celular, lo que asoma arriba es SU tarjeta (nombre y sellos), y ahí mismo ve el aviso
   más reciente («¡Coco ganó un premio!»). No se carga en la vista previa del panel. */
(function () {
  'use strict';
  var d = document, W = window;
  if (/(^|[?&#])preview(=|&|$)/.test(location.search + ' ' + location.hash) || W.parent !== W) return;
  function $(s, c) { return (c || d).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function readJ(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function writeJ(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } }
  var reduce = !d.documentElement.classList.contains('anim');
  var PAW = '<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><ellipse cx="32" cy="42" rx="15" ry="12"/><ellipse cx="14" cy="27" rx="7" ry="9"/><ellipse cx="26" cy="18" rx="7" ry="9.5"/><ellipse cx="40" cy="18" rx="7" ry="9.5"/><ellipse cx="51" cy="27" rx="7" ry="9"/></svg>';
  var CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';
  function wordmark() {
    var wm = W.BOSCO_WM;
    return wm ? '<svg viewBox="0 0 ' + wm.w + ' ' + wm.h + '" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + wm.fill + '"/></svg>' : '<b>bosco</b>';
  }

  var menu = $('#menu');
  if (!menu) return;
  var tab = d.createElement('div');
  tab.className = 'ctab';
  d.body.insertBefore(tab, menu);

  /* lo que se sabe de la tarjeta sin preguntar a nadie: lo dejó guardado la página del Club */
  function state() {
    var key = readJ('bosco_club_v1'), cache = readJ('bosco_club_cache_v1');
    var m = key && cache && cache.member && cache.member.code === key.code ? cache.member : null;
    return { has: !!key, m: m };
  }
  /* metas vigentes: las del panel (se piden al servidor al abrir el menú), no las de la copia de la tarjeta */
  function cfgNow() { var c = readJ('bosco_club_cfg_v1'); return c && c.rewards ? c : null; }
  function slotsOf(m) {
    var c = cfgNow(), rw = c ? c.rewards : [];
    var goal = rw.length ? Math.max.apply(null, rw.map(function (r) { return r.points; })) : (m && m.goal) || 10;
    var petAt = (rw.filter(function (r) { return r.kind === 'pet'; })[0] || {}).points || 0;
    var next = m ? rw.slice().sort(function (a, b) { return a.points - b.points; }).filter(function (r) { return r.points > m.points; })[0] : null;
    var claimed = (m && m.claimed) || [], hasSaved = !!(m && (m.available || []).some(function (x) { return x.saved; }));
    var won = m ? (hasSaved || rw.some(function (r) { return m.points >= r.points && claimed.indexOf(r.id) < 0; })) : false;
    return { goal: goal, petAt: petAt, aim: next ? next.points : goal, won: rw.length ? won : !!(m && m.available && m.available.length) };
  }
  function dotsHTML(m, max) {
    var sl = slotsOf(m), h = '', shown = Math.min(sl.goal, max);
    for (var i = 1; i <= shown; i++) h += '<i class="' + (m && i <= m.points ? 'on' : '') + (i === sl.petAt ? ' pet' : '') + '"></i>';
    return h;
  }
  function perRow(m) { var n = Math.min(slotsOf(m).goal, 10); return n > 7 ? Math.ceil(n / 2) : n; }
  function unread(m) {
    var n = m && m.notes && m.notes[0];
    var seen = Number(readJ('bosco_club_seen_v1')) || 0;
    return n && (Date.parse(n.t) || 0) > seen ? n : null;
  }
  function paint() {
    var st = state(), m = st.m, note = unread(m);
    var line, title;
    if (m) {
      var name = m.name || m.pet || 'Tu tarjeta';
      var sl = slotsOf(m);
      title = esc(name);
      line = note ? esc(note.title)
        : sl.won ? '¡Tienes premio! Ábrela para canjearlo'
          : m.points + ' de ' + sl.aim + ' sellos · ábrela para sellar';
      var dots = dotsHTML(m, 8);
      tab.innerHTML = '<button type="button" class="ctab-btn" id="ctab-go" aria-label="Abrir tu tarjeta del Club Bosco">'
        + '<span class="ctab-card"><span class="ctab-badge"></span><span class="ctab-wm">' + wordmark() + '</span>'
        + '<span class="ctab-dots">' + dots + '</span><span class="ctab-club">Club</span></span>'
        + '<span class="ctab-row"><span class="ctab-light" aria-hidden="true"></span>'
        + '<span class="ctab-txt"><b>' + title + '</b><span' + (note ? ' class="hot"' : '') + '>' + line + '</span></span>'
        + '<span class="ctab-chev">' + CHEV + '</span></span></button>';
    } else {
      /* sin tarjeta: solo una pestañita colgando de un listón; se arma una vez (repintar reiniciaría la física) */
      if (tab.classList.contains('is-new') && $('.ptab', tab)) return;
      /* los anillos salen 5 s una sola vez por visita: al regresar al menú ya no se repiten */
      var rings = false;
      try { rings = !sessionStorage.getItem('bosco_rings_v1'); sessionStorage.setItem('bosco_rings_v1', '1'); } catch (e) { rings = true; }
      tab.innerHTML = '<span class="ptab-wrap">'
        + (rings && !reduce ? '<span class="ctab-rings" aria-hidden="true"><i></i><i></i><i></i></span>' : '')
        + '<span class="ptab-pin" aria-hidden="true"></span>'
        + '<button type="button" class="ptab" id="ctab-go" aria-label="Club Bosco: toca o jala para crear tu tarjeta de sellos">'
        + '<span class="ptab-swing"><span class="ptab-ribbon"></span>'
        + '<span class="ptab-knob">' + PAW + '</span><span class="ptab-label">Club</span></span></button></span>';
      tab.classList.remove('has-card', 'has-note');
      tab.classList.add('is-new');
      $('#ctab-go', tab).addEventListener('click', function (e) { if (P.dragged) { e.preventDefault(); return; } open(); });
      startPendulum();
      /* a los 5 s se desvanecen y se quitan; después solo queda la pestañita */
      if (rings) setTimeout(function () { var r = $('.ctab-rings', tab); if (r) { r.classList.add('bye'); setTimeout(function () { if (r.isConnected) r.remove(); }, 700); } }, 4300);
      return;
    }
    tab.classList.toggle('has-card', !!m);
    tab.classList.remove('is-new');
    tab.classList.toggle('has-note', !!note);
    $('#ctab-go', tab).addEventListener('click', open);
  }

  /* ── la pestañita: un péndulo con gravedad ──
     theta: ángulo del listón; s: cuánto se estira. Al aparecer cae desde arriba y rebota; se mece con el
     scroll y con la inclinación del celular; se puede jalar (si se estira lo suficiente, abre la tarjeta). */
  var P = { th: 0, w: 0, s: 0, vs: 0, raf: 0, last: 0, drag: null, dragged: false, el: null, L: 52 };
  function startPendulum() {
    P.el = $('.ptab-swing', tab);
    if (!P.el) return;
    if (reduce) { paintP(); return; }
    P.th = 0.55; P.w = 0; P.s = -P.L - 30; P.vs = 0;     /* entra desde arriba, ladeada */
    kickP();
    var btn = $('#ctab-go', tab);
    btn.addEventListener('pointerdown', function (e) {
      var r = $('.ptab-pin', tab).getBoundingClientRect();
      P.drag = { id: e.pointerId, ox: r.left + r.width / 2, oy: r.top + r.height / 2, x: e.clientX, y: e.clientY, t: performance.now(), lth: P.th, lt: performance.now() };
      P.dragged = false;
      try { btn.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
    });
    btn.addEventListener('pointermove', function (e) {
      var g = P.drag;
      if (!g || e.pointerId !== g.id) return;
      if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 6) P.dragged = true;
      if (!P.dragged) return;
      var dx = e.clientX - g.ox, dy = e.clientY - g.oy, now = performance.now();
      var th = Math.max(-1.1, Math.min(1.1, Math.atan2(dx, Math.max(10, dy))));
      P.w = (th - g.lth) / Math.max(0.008, (now - g.lt) / 1000) * 0.5;
      g.lth = th; g.lt = now;
      P.th = th;
      P.s = Math.max(0, Math.min(150, (Math.hypot(dx, dy) - P.L - 20) * 0.8));
      P.vs = 0;
      tab.classList.toggle('ready', P.s > 60);
      paintP();
    });
    function up(e) {
      var g = P.drag;
      if (!g || e.pointerId !== g.id) return;
      P.drag = null;
      tab.classList.remove('ready');
      if (P.dragged && P.s > 60) { open(); }
      kickP();
      setTimeout(function () { P.dragged = false; }, 50);
    }
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    /* se mece con el scroll y, en Android, con la inclinación del celular */
    var lastY = W.pageYOffset || 0;
    W.addEventListener('scroll', function () {
      var y = W.pageYOffset || 0, dy = y - lastY;
      lastY = y;
      if (y < 400 && $('.ptab', tab)) { P.w += Math.max(-1.5, Math.min(1.5, dy * 0.03)); kickP(); }
    }, { passive: true });
    if (W.DeviceMotionEvent && typeof W.DeviceMotionEvent.requestPermission !== 'function') {
      W.addEventListener('devicemotion', function (e) {
        var a = e.accelerationIncludingGravity;
        if (!a || a.x == null || !$('.ptab', tab)) return;
        P.tilt = Math.max(-0.5, Math.min(0.5, -a.x / 9.8));
        if (Math.abs(P.tilt - (P.lastTilt || 0)) > 0.02) { P.lastTilt = P.tilt; kickP(); }
      });
    }
    /* de vez en cuando, un empujoncito para que se note */
    setInterval(function () { if (!P.drag && !d.hidden && $('.ptab', tab) && (W.pageYOffset || 0) < 300) { P.w += 1.6; kickP(); } }, 7000);
  }
  function kickP() { if (!P.raf && !reduce) { P.last = performance.now(); P.raf = requestAnimationFrame(stepP); } }
  function stepP(now) {
    P.raf = 0;
    if (!P.el || !P.el.isConnected) return;
    var dt = Math.min(0.033, Math.max(0.001, ((now || performance.now()) - P.last) / 1000));
    P.last = now || performance.now();
    if (!P.drag) {
      for (var k = 0, n = Math.ceil(dt / 0.004), h = dt / n; k < n; k++) {
        var rest = P.tilt || 0;                                  /* «abajo» según cómo está inclinado el celular */
        P.w += (-34 * Math.sin(P.th - rest) - 1.3 * P.w) * h;      /* gravedad del péndulo, con un poco de aire */
        P.th += P.w * h;
        P.vs += (-170 * P.s - 11 * P.vs) * h;                      /* el listón es elástico: rebota y se acomoda */
        P.s += P.vs * h;
      }
    }
    paintP();
    var still = Math.abs(P.th - (P.tilt || 0)) < 0.002 && Math.abs(P.w) < 0.004 && Math.abs(P.s) < 0.05 && Math.abs(P.vs) < 0.05;
    if (!still || P.drag) P.raf = requestAnimationFrame(stepP);
  }
  function paintP() {
    if (!P.el) return;
    P.el.style.transform = 'rotate(' + P.th.toFixed(4) + 'rad)';
    P.el.style.setProperty('--len', Math.max(4, P.L + P.s).toFixed(1) + 'px');
  }

  /* ── la animación de aparición ── */
  var opening = false;
  function open() {
    if (opening) return;
    opening = true;
    try { sessionStorage.setItem('bosco_from_menu', '1'); } catch (e) { /* nada */ }
    var url = '/club?from=menu';
    if (reduce) { location.href = url; return; }
    var st = state(), m = st.m;
    var dots = dotsHTML(m, 10);
    var o = d.createElement('div');
    o.className = 'cto';
    o.setAttribute('aria-hidden', 'true');
    o.innerHTML = '<div class="cto-glow"></div><div class="cto-stage"><div class="cto-card">'
      + '<div class="cto-face cto-front"><span class="cto-foil"></span>'
      + '<span class="cto-head"><span class="ctab-badge"></span><span class="cto-wm">' + wordmark() + '<small>coffee house</small></span><b>Club</b></span>'
      + '<span class="cto-dots" style="--per:' + perRow(m) + '">' + dots + '</span>'
      + '<span class="cto-name">' + esc(m ? (m.name || m.pet || 'Socio Bosco') : 'Tu tarjeta te espera') + '</span></div>'
      + '<div class="cto-face cto-back"><span class="cto-wm cto-wm--ink">' + wordmark() + '</span><span class="cto-tag">coffee, people &amp; good times ♥</span></div>'
      + '</div></div><p class="cto-t">' + (m ? 'Tu tarjeta' : 'Club Bosco') + '</p>';
    d.body.appendChild(o);
    d.documentElement.classList.add('cto-lock');
    /* la página del Club se pide mientras corre la animación, así llega sin espera */
    try { fetch('/club', { credentials: 'same-origin' }).catch(function () { /* igual navega */ }); } catch (e) { /* nada */ }
    void o.offsetWidth;          /* fija el estado inicial y arranca, sin depender de requestAnimationFrame */
    o.classList.add('go');
    setTimeout(function () { o.classList.add('out'); }, 2700);
    setTimeout(function () { location.href = url; }, 3050);
  }
  /* al volver con «atrás», el navegador puede restaurar la página tal como quedó: sin el telón encima */
  W.addEventListener('pageshow', function (e) {
    var o = $('.cto');
    if (o) o.remove();
    d.documentElement.classList.remove('cto-lock');
    menu.style.transform = '';
    opening = false;
    if (e.persisted) { paint(); refresh(); }
  });

  /* ── jalar el menú hacia abajo desde el tope ── */
  var pull = null, TH = 86;
  function atTop() { return (W.pageYOffset || d.documentElement.scrollTop || 0) <= 0; }
  d.addEventListener('touchstart', function (e) {
    if (opening || e.touches.length !== 1 || !atTop()) { pull = null; return; }
    if (e.target.closest && e.target.closest('input,textarea,select,.sheet,.pop,.ptab')) return;   /* la pestañita se jala sola */
    pull = { y: e.touches[0].clientY, x: e.touches[0].clientX, dy: 0, on: false };
  }, { passive: true });
  d.addEventListener('touchmove', function (e) {
    if (!pull) return;
    var dy = e.touches[0].clientY - pull.y, dx = e.touches[0].clientX - pull.x;
    if (!pull.on) {
      if (dy < 6 || Math.abs(dx) > dy || !atTop()) { if (dy < -4 || Math.abs(dx) > 10) pull = null; return; }
      pull.on = true;
      tab.classList.add('pulling');
    }
    e.preventDefault();          /* sin esto, Chrome recarga la página y Safari solo rebota */
    pull.dy = Math.min(170, dy * 0.55);
    var p = Math.min(1, pull.dy / TH);
    menu.style.transform = 'translate3d(0,' + pull.dy.toFixed(1) + 'px,0)';
    tab.style.setProperty('--pull', p.toFixed(3));
    tab.classList.toggle('ready', pull.dy >= TH);
    if (tab.classList.contains('is-new')) { P.s = pull.dy * 0.8; P.vs = 0; P.th *= 0.9; paintP(); }   /* el listón se estira con el menú */
  }, { passive: false });
  function endPull() {
    if (!pull) return;
    var go = pull.on && pull.dy >= TH;
    pull = null;
    tab.classList.remove('pulling', 'ready');
    tab.style.removeProperty('--pull');
    menu.style.transition = 'transform .35s cubic-bezier(.2,.9,.25,1)';
    menu.style.transform = '';
    setTimeout(function () { menu.style.transition = ''; }, 380);
    kickP();
    if (go) open();
  }
  d.addEventListener('touchend', endPull, { passive: true });
  d.addEventListener('touchcancel', endPull, { passive: true });

  /* ── poner al día la tarjeta y sus avisos sin estorbar al menú ── */
  function refresh() {
    /* los premios vigentes, para que la pestaña y la animación muestren las casillas que hay hoy */
    fetch('/api/club?a=boot', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ready && j.config) { writeJ('bosco_club_cfg_v1', { at: Date.now(), rewards: j.config.rewards || [], season: j.season }); paint(); }
    }, function () { /* sin red */ });
    var key = readJ('bosco_club_v1');
    if (!key || !key.code || !key.secret) return;
    fetch('/api/club', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', credentials: 'same-origin',
      body: JSON.stringify({ a: 'card', code: key.code, secret: key.secret }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return;
        var m = j.member;
        var old = readJ('bosco_club_cache_v1') || {};
        writeJ('bosco_club_cache_v1', { at: Date.now(), cfg: j.config, season: old.season, member: { code: m.code, name: m.name, pet: m.pet, phone: m.phone,
          points: m.points, goal: m.goal, totalStamps: m.totalStamps, totalRedeemed: m.totalRedeemed, createdAt: m.createdAt, lastStampAt: m.lastStampAt,
          available: m.available, claimed: m.claimed || [], next: m.next, notes: m.notes, push: m.push, history: (m.history || []).slice(0, 15) } });
        paint();
      }, function () { /* sin red: se queda lo guardado */ });
  }

  paint();
  var idle = W.requestIdleCallback || function (f) { return setTimeout(f, 1200); };
  idle(refresh);
  d.addEventListener('visibilitychange', function () { if (!d.hidden) refresh(); });
  /* si activó avisos, el service worker se mantiene registrado también desde el menú */
  try {
    if ('serviceWorker' in navigator && localStorage.getItem('bosco_push_v1') === '1') navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { /* nada */ });
  } catch (e) { /* nada */ }
})();
