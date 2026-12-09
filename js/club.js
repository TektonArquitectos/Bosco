/* Club Bosco · la tarjeta del cliente.
   Se llega desde el menú (la pestaña con la lucecita de arriba) o desde el QR del mostrador. Guarda en este
   navegador un código de socio y un secreto; con eso lee su tarjeta. Nada de lo que pasa aquí puede sumar
   puntos — eso solo lo hace la caja con su PIN. Mientras la tarjeta está abierta se consulta cada pocos
   segundos, así el cliente ve caer su sello en el momento en que el barista lo marca.

   La tarjeta es un objeto 3D: se gira con el dedo (o el mouse) para verla por completo, tiene grosor, y al
   soltarla se acomoda sola de frente o de reverso. Al reverso está el QR que escanea la caja. */
(function () {
  'use strict';
  var d = document, W = window;
  function $(s, c) { return (c || d).querySelector(s); }
  var KEY = 'bosco_club_v1';          /* { code, secret } */
  var CACHE = 'bosco_club_cache_v1';  /* lo último que vimos de la tarjeta: se pinta al instante y lo lee el menú */
  var SEEN = 'bosco_club_seen_v1';    /* hora del último aviso que ya vio */
  var root = $('#club');
  var S = { me: null, cfg: null, season: 'normal', nonce: '', pushKey: '', token: '', tokenAt: 0, poll: null, busy: false,
    lastPoints: null, needPaint: false, back: false, pair: null };
  var reduce = !d.documentElement.classList.contains('anim');
  var params = new URL(location.href).searchParams;
  var fromMenu = params.get('from') === 'menu';

  /* ── utilidades ── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function readJ(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function writeJ(k, v) { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch (e) { /* modo privado */ } }
  function readLS() { var v = readJ(KEY); return v && v.code && v.secret ? v : null; }
  function writeLS(v) { writeJ(KEY, v); if (!v) writeJ(CACHE, null); }
  function api(body) {
    return fetch('/api/club', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j || {} }; }); });
  }
  var toastT;
  function toast(msg, kind) {
    var t = $('#toast') || d.body.appendChild(Object.assign(d.createElement('div'), { id: 'toast' }));
    t.setAttribute('role', 'status');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.remove(); }, 4200);
  }
  function wordmark() {
    var wm = W.BOSCO_WM;
    return wm ? '<svg viewBox="0 0 ' + wm.w + ' ' + wm.h + '" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + wm.fill + '"/></svg>' : '<b>bosco</b>';
  }
  function fmtDate(iso, withTime) {
    if (!iso) return '';
    try {
      var o = { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short' };
      if (withTime) { o.hour = 'numeric'; o.minute = '2-digit'; }
      var t = new Intl.DateTimeFormat('es-MX', o).format(new Date(iso));
      return withTime ? t : t + ' ' + new Date(iso).getFullYear();
    } catch (e) { return ''; }
  }
  function displayName(m) { return m.name || m.pet || 'Socio Bosco'; }
  function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }
  function digits(s) { return String(s || '').replace(/\D/g, '').slice(-10); }

  /* ── celulares de cualquier país: un selector de país (México por omisión) y el número ── */
  var COUNTRIES = [['52', 'México'], ['1', 'EE. UU. / Canadá'], ['34', 'España'], ['57', 'Colombia'], ['54', 'Argentina'],
    ['56', 'Chile'], ['51', 'Perú'], ['593', 'Ecuador'], ['502', 'Guatemala'], ['503', 'El Salvador'], ['504', 'Honduras'],
    ['505', 'Nicaragua'], ['506', 'Costa Rica'], ['507', 'Panamá'], ['58', 'Venezuela'], ['598', 'Uruguay'], ['595', 'Paraguay'],
    ['591', 'Bolivia'], ['55', 'Brasil'], ['44', 'Reino Unido'], ['33', 'Francia'], ['49', 'Alemania'], ['39', 'Italia'],
    ['351', 'Portugal'], ['31', 'Países Bajos'], ['41', 'Suiza'], ['61', 'Australia'], ['81', 'Japón'], ['82', 'Corea del Sur'], ['86', 'China'], ['91', 'India']];
  /* Siempre México por omisión: muchos celulares en México están en inglés (en-US) y adivinar por el idioma
     ponía +1, así que un número de 10 dígitos quedaba como de EE. UU. y luego no coincidía al volver a entrar.
     Quien es de otro país lo elige en la lista o escribe +código. */
  function defaultCC() { return '52'; }
  /* +525512345678 → ['52', '5512345678'] (el código más largo que coincida) */
  function splitPhone(p) {
    p = String(p || '');
    if (p[0] !== '+') { var d = p.replace(/\D/g, ''); return [defaultCC(), d]; }
    var best = '';
    COUNTRIES.forEach(function (c) { if (p.indexOf('+' + c[0]) === 0 && c[0].length > best.length) best = c[0]; });
    return best ? [best, p.slice(best.length + 1)] : ['', p];
  }
  function phoneField(id, value, label) {
    var sp = value ? splitPhone(value) : [defaultCC(), ''];
    var cc = sp[0];
    return '<label class="field"><span>' + label + '</span><span class="tel">'
      + '<select id="' + id + '-cc" aria-label="País">' + COUNTRIES.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === cc ? ' selected' : '') + '>' + esc(c[1]) + ' +' + c[0] + '</option>'; }).join('')
      + '<option value=""' + (cc ? '' : ' selected') + '>Otro (escribe +código)</option></select>'
      + '<input id="' + id + '" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="' + (cc === '52' ? '771 123 4567' : 'Número') + '" value="' + esc(cc ? sp[1] : value || '') + '"></span></label>';
  }
  /* lo que escribió, en formato internacional; si escribió «+…», manda eso */
  function readPhone(id, ctx) {
    var input = $('#' + id, ctx), sel = $('#' + id + '-cc', ctx);
    if (!input) return '';
    var raw = input.value.trim(), d = raw.replace(/\D/g, '');
    if (!d) return '';
    if (raw[0] === '+') return '+' + d;
    if (raw.indexOf('00') === 0) return '+' + d.slice(2);
    var cc = sel ? sel.value : '52';
    return cc ? '+' + cc + d : '+' + d;
  }
  function telOk(p) {
    if (!/^\+[1-9]\d{7,14}$/.test(p)) return false;
    if (p.indexOf('+52') === 0) return p.length === 13;
    if (p.indexOf('+1') === 0) return p.length === 12;
    return true;
  }
  function telMsg(p) { return p.indexOf('+52') === 0 || p.indexOf('+1') === 0 ? 'Tu celular debe tener 10 dígitos.' : 'Revisa tu número de celular (con su código de país).'; }
  function fmtPhone(p) {
    p = String(p || '');
    if (p[0] !== '+') p = p.replace(/\D/g, '').length === 10 ? '+52' + p.replace(/\D/g, '') : p;
    var sp = splitPhone(p), n = sp[1];
    if (sp[0] === '52' && n.length === 10) return n.slice(0, 3) + ' ' + n.slice(3, 6) + ' ' + n.slice(6);
    return (sp[0] ? '+' + sp[0] + ' ' : '') + n.replace(/(\d{3})(?=\d{4,})/g, '$1 ');
  }

  /* ── iconos propios de la tarjeta ── */
  var I = {
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 13h18M12 9v12"/><path d="M12 9S10.5 4 8 4a2.4 2.4 0 0 0 0 5M12 9s1.5-5 4-5a2.4 2.4 0 0 1 0 5"/></svg>',
    paw: '<svg viewBox="0 0 64 64" fill="currentColor"><ellipse cx="32" cy="42" rx="15" ry="12"/><ellipse cx="14" cy="27" rx="7" ry="9"/><ellipse cx="26" cy="18" rx="7" ry="9.5"/><ellipse cx="40" cy="18" rx="7" ry="9.5"/><ellipse cx="51" cy="27" rx="7" ry="9"/></svg>',
    cup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 9.5h2.2a2.6 2.6 0 0 1 0 5.2H16"/><path d="M7 4.5c-.8-1.2.8-1.6 0-2.8M11 4.5c-.8-1.2.8-1.6 0-2.8"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5l4 4M4 20l1-4.5L16.3 4.2a1.7 1.7 0 0 1 2.4 0l1.1 1.1a1.7 1.7 0 0 1 0 2.4L8.5 19 4 20z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5.2 5L20 6.5"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5l2.3 6.4 6.4 2.3-6.4 2.3L12 18.9l-2.3-6.4L3.3 10.2l6.4-2.3z"/><circle cx="19.5" cy="19" r="2"/><circle cx="5" cy="18.5" r="1.4"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5l-7 7 7 7"/></svg>',
    rotate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12c0-2.5 4-4.5 9-4.5s9 2 9 4.5-4 4.5-9 4.5c-1.4 0-2.7-.15-3.9-.4"/><path d="M10.5 13.5L7.7 16l2.8 2.5"/></svg>'
  };
  function dogArt(file, cls) { return '<span class="' + cls + '"><img src="art/' + file + '" alt="" width="200" height="150" loading="lazy"></span>'; }

  /* ── temporada ── */
  function dressSeason() {
    try { if (W.BoscoSeasons && W.BoscoSeasons.applyClub) W.BoscoSeasons.applyClub(S.season, { root: root, reduce: reduce }); } catch (e) { /* decorado opcional */ }
  }
  function stampSVG() {
    try { if (W.BoscoSeasons && W.BoscoSeasons.stampIcon) return W.BoscoSeasons.stampIcon(S.season); } catch (e) { /* abajo el de siempre */ }
    return I.paw;
  }

  /* ── QR ── */
  function qrSVG(text) {
    try {
      var q = W.qrcode(0, 'M');
      q.addData(text);
      q.make();
      return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
    } catch (e) { return ''; }
  }
  function cardURL(token) { return location.origin + '/club?v=' + token; }

  /* ── regresar al menú ──
     Si llegó desde el menú, volver con el historial deja el menú donde lo tenía; si no, abre el menú. */
  function topBar() {
    return '<header class="top"><a class="top-back" id="to-menu" href="./">' + I.back + '<span>Menú</span></a>'
      + '<span class="top-logo">' + wordmark() + '</span><span class="top-kicker">Club</span></header>';
  }
  function wireTop() {
    var a = $('#to-menu');
    if (a) a.addEventListener('click', function (e) {
      var came = false;
      try { came = sessionStorage.getItem('bosco_from_menu') === '1'; } catch (x) { /* nada */ }
      if ((fromMenu || came) && history.length > 1) { e.preventDefault(); history.back(); }
    });
  }

  /* ───────────────────────── alta ───────────────────────── */
  function screenJoin(msg, opts) {
    opts = opts || {};
    stopPoll();
    var cfg = S.cfg || {};
    var welcome = cfg.welcomeStamps || 0;
    var askPhone = cfg.askPhone !== false;
    root.innerHTML = topBar()
      + '<section class="join">'
      + '<div class="join-hero">' + dogArt('dog-offer.svg', 'join-dog')
      + '<h1 class="join-t">' + esc(cfg.cardTitle || 'Club Bosco') + '</h1>'
      + '<p class="join-p">' + esc(cfg.cardLine || 'Junta sellos en cada visita y llévate algo rico.') + '</p></div>'
      + '<div class="perks">'
      + perk(I.cup, '<b>Un sello por visita.</b> Te lo marca el barista con tu código.')
      + (cfg.petBonus ? perk(I.paw, '<b>Sello extra</b> si vienes con tu perrito.') : '')
      + perk(I.gift, rewardsLine(cfg))
      + perk(I.bell, '<b>Te avisamos</b> cuando ganes un premio o te falten pocos sellos.')
      + '</div>'
      + '<form class="join-f" id="f" novalidate>'
      + '<label class="field"><span>¿Cómo te llamas?</span><input id="n" name="name" autocomplete="given-name" maxlength="40" placeholder="Tu nombre" value="' + esc(opts.name || '') + '"></label>'
      + '<label class="field"><span>Tu perrito <i>(o solo él, si prefieres)</i></span><input id="p" name="pet" autocomplete="off" maxlength="40" placeholder="¿Cómo se llama?" value="' + esc(opts.pet || '') + '"></label>'
      + (askPhone ? phoneField('t', opts.phone || '', 'Tu celular') : '')
      + '<input class="trampa" id="trampa" tabindex="-1" autocomplete="off" aria-hidden="true">'
      + '<p class="err" id="err" role="alert"' + (msg ? '' : ' hidden') + '>' + esc(msg || '') + '</p>'
      + '<button class="btn btn--fill btn--wide" id="go" type="submit">' + I.card + ' <span>Crear mi tarjeta' + (welcome ? ' y ganar ' + welcome + ' sello' + (welcome > 1 ? 's' : '') : '') + '</span></button>'
      + '<p class="legal">Tu tarjeta se queda guardada en este celular. Al crearla aceptas que guardemos estos datos para identificarla. <button type="button" id="priv">Ver aviso de privacidad</button></p>'
      + '</form>'
      + '<button class="btn btn--wide" id="login" type="button">' + I.card + ' Ya tengo tarjeta: entrar</button>'
      + '<div class="or"><span>o</span></div>'
      + '<button class="btn btn--wide" id="pair" type="button">' + I.qr + ' Que me registren en caja</button>'
      + '<p class="legal">Te mostramos un código; el barista lo escanea y crea tu tarjeta (o trae la que ya tienes) a este celular.</p>'
      + '</section>'
      + footer();
    $('#f').addEventListener('submit', doJoin);
    $('#priv').addEventListener('click', showPrivacy);
    $('#pair').addEventListener('click', screenPair);
    var lg = $('#login'); if (lg) lg.addEventListener('click', function () { screenLogin(); });
    wireTop();
    wireFooter();
    dressSeason();
  }
  function perk(icon, html) { return '<div class="perk"><span class="perk-i">' + icon + '</span><span>' + html + '</span></div>'; }
  function rewardsLine(cfg) {
    var r = (cfg.rewards || []).slice().sort(function (a, b) { return a.points - b.points; });
    if (!r.length) return '<b>Premios</b> al juntar tus sellos.';
    return r.map(function (x) { return '<b>' + esc(x.name) + '</b> con ' + x.points + ' sellos'; }).join('. ') + '.';
  }
  function joinError(m) { var e = $('#err'); if (!e) return toast(m, 'bad'); e.textContent = m; e.hidden = false; }

  function doJoin(e) {
    e.preventDefault();
    if (S.busy) return;
    var cfg = S.cfg || {};
    var data = { name: $('#n').value.trim(), pet: $('#p').value.trim(), phone: readPhone('t'), trampa: $('#trampa').value };
    if (data.name.length < 2 && data.pet.length < 2) { joinError('Escribe tu nombre o el de tu perrito.'); $('#n').focus(); return; }
    if ($('#t') && (cfg.askPhone !== false || data.phone) && !telOk(data.phone)) { joinError(telMsg(data.phone)); $('#t').focus(); return; }
    S.busy = true;
    var btn = $('#go'), label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = data.phone && S.sms !== 'off' ? 'Enviando tu código…' : 'Creando tu tarjeta…';
    function again() { S.busy = false; btn.disabled = false; btn.innerHTML = label; }
    /* paso 1: revisar los datos y mandar el SMS (si no hay SMS conectado, se crea directo) */
    api(Object.assign({ a: 'join-start', nonce: S.nonce }, data)).then(function (r) {
      again();
      if (!r.json.ok) return joinFail(r.json, data);
      if (r.json.skipped) return finishJoin(data, '');
      screenCode({
        purpose: 'join', phone: data.phone, devCode: r.json.devCode, wait: r.json.wait,
        title: 'Confirma tu celular', back: function () { screenJoin('', data); },
        resend: function () { return api(Object.assign({ a: 'join-start', nonce: S.nonce }, data)); },
        submit: function (otp) { return finishJoin(data, otp); }
      });
    }, function () { again(); joinError('Sin conexión con la cafetería. Revisa tu internet.'); });
  }
  /* paso 2: con el código correcto se crea la tarjeta */
  function finishJoin(data, otp) {
    return api(Object.assign({ a: 'join', nonce: S.nonce, otp: otp }, data)).then(function (r) {
      if (!r.json.ok) {
        if (['codigo', 'vencido', 'intentos'].indexOf(r.json.error) > -1) return r.json;   /* lo muestra la pantalla del código */
        if (!$('#f')) screenJoin('', data);
        joinFail(r.json, data);
        return null;
      }
      gotCard(r.json, { from: 0 });
      confetti(30);
      popup(I.spark, '¡Bienvenid@!', 'Tu tarjeta ya es tuya y se queda en este celular. <b>Gírala</b> con el dedo y muéstrala en caja en cada visita.');
      return null;
    });
  }
  function joinFail(j, data) {
    var err = j.error;
    if (err === 'nonce') { boot().then(function () { joinError('Se venció la página. Toca «Crear mi tarjeta» otra vez.'); }, function () { joinError('Sin conexión con la cafetería.'); }); }
    else if (err === 'telefono-existe') phoneTaken(data.phone);
    else joinError(smsError(j) || (err === 'nombre' ? 'Escribe tu nombre o el de tu perrito.' : err === 'telefono' ? 'Tu celular debe tener 10 dígitos.' : 'No se pudo crear la tarjeta. Intenta otra vez.'));
  }
  function smsError(j) {
    var e = j && j.error;
    return e === 'espera' ? 'Espera ' + (j.wait || 45) + ' segundos para pedir otro código.'
      : e === 'limite' ? 'Por ahora no podemos mandarte más códigos. Inténtalo más tarde o pide ayuda en caja.'
        : e === 'codigo' ? 'Ese código no es. ' + (j.left > 0 ? 'Te quedan ' + j.left + ' intento' + (j.left === 1 ? '' : 's') + '.' : 'Pide uno nuevo.')
          : e === 'vencido' ? 'El código ya venció. Pide uno nuevo.'
            : e === 'intentos' ? 'Demasiados intentos. Pide un código nuevo.'
              : e === 'sms-fallo' ? 'No pudimos mandar el mensaje. Revisa tu número, inténtalo en un momento o pide ayuda en caja.'
                : e === 'sin-tarjeta' ? 'Ese celular no tiene tarjeta todavía. Créala aquí abajo.'
                  : e === 'pais' ? 'Todavía no mandamos mensajes a ese país. Pide ayuda en caja.'
                  : e === 'sin-sms' ? 'Por ahora entra con ayuda del barista: toca «Que me registren en caja».' : '';
  }

  /* ── el código de 6 dígitos que llega por SMS ── */
  function screenCode(o) {
    stopPoll();
    root.innerHTML = topBar()
      + '<section class="pairbox codebox">'
      + '<h1 class="join-t">' + esc(o.title) + '</h1>'
      + '<p class="join-p">Te mandamos un código por mensaje de texto al <b>' + esc(fmtPhone(o.phone)) + '</b>.</p>'
      + (o.devCode ? '<p class="note" style="margin:0"><b>Modo de prueba:</b> todavía no hay SMS conectado. Tu código es <b>' + esc(o.devCode) + '</b>.</p>' : '')
      + '<form id="cf" class="join-f" style="width:100%" novalidate>'
      + '<label class="field"><span>Código de 6 dígitos</span><input id="otp" class="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" placeholder="••••••"></label>'
      + '<p class="err" id="cerr" role="alert" hidden></p>'
      + '<button class="btn btn--fill btn--wide" id="cgo" type="submit">' + I.check + ' Confirmar</button></form>'
      + '<p class="legal"><button type="button" class="linkbtn" id="cre">Reenviar código</button> · <button type="button" class="linkbtn" id="cback">Cambiar número</button></p>'
      + '</section>' + footer();
    wireTop();
    wireFooter();
    var input = $('#otp'), err = $('#cerr'), go = $('#cgo'), re = $('#cre');
    function fail(t) { err.textContent = t; err.hidden = false; input.select(); }
    var left = o.wait || 45, tick = 0;
    function countdown() {
      clearInterval(tick);
      re.disabled = true;
      tick = setInterval(function () {
        if (!re.isConnected) return clearInterval(tick);
        re.textContent = left > 0 ? 'Reenviar en ' + left + ' s' : 'Reenviar código';
        if (left-- <= 0) { re.disabled = false; clearInterval(tick); }
      }, 1000);
    }
    countdown();
    $('#cback').addEventListener('click', function () { clearInterval(tick); stopOtp(); o.back(); });
    re.addEventListener('click', function () {
      re.disabled = true;
      o.resend().then(function (r) {
        if (!r.json.ok) { re.disabled = false; return fail(smsError(r.json) || 'No se pudo reenviar.'); }
        err.hidden = true;
        left = r.json.wait || 45; countdown();
        if (r.json.devCode) toast('Modo de prueba: tu código es ' + r.json.devCode, 'ok');
        else toast('Te mandamos un código nuevo.', 'ok');
      }, function () { re.disabled = false; fail('Sin conexión.'); });
    });
    /* Un solo envío a la vez: el iPhone llena el código solo (y a veces dispara el evento dos veces), Android lo
       lee del SMS, y además el cliente toca «Confirmar». Antes cada uno mandaba su propia petición y podían
       crearse dos tarjetas con el mismo celular. */
    var sending = false, done = false;
    function submit() {
      if (sending || done) return;
      var code = digits(input.value).slice(0, 6);
      if (code.length !== 6) return fail('Escribe los 6 dígitos.');
      sending = true;
      go.disabled = true; go.textContent = 'Revisando…';
      o.submit(code).then(function (bad) {
        sending = false;
        if (!bad) { done = true; clearInterval(tick); stopOtp(); return; }
        if (!go.isConnected) return;
        go.disabled = false; go.innerHTML = I.check + ' Confirmar';
        fail(smsError(bad) || 'No se pudo confirmar. Intenta otra vez.');
      }, function () { sending = false; if (!go.isConnected) return; go.disabled = false; go.innerHTML = I.check + ' Confirmar'; fail('Sin conexión.'); });
    }
    $('#cf').addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    input.addEventListener('input', function () { if (digits(input.value).length === 6) submit(); });
    input.focus();
    /* Android/Chrome puede leer el SMS y llenar el código solo (WebOTP), si el cliente lo permite */
    if ('OTPCredential' in W) {
      stopOtp();
      S.otpAbort = new AbortController();
      navigator.credentials.get({ otp: { transport: ['sms'] }, signal: S.otpAbort.signal }).then(function (c) {
        if (c && c.code && input.isConnected) { input.value = c.code; submit(); }
      }).catch(function () { /* el cliente lo escribe */ });
    }
  }
  function stopOtp() { if (S.otpAbort) { try { S.otpAbort.abort(); } catch (e) { /* nada */ } S.otpAbort = null; } }

  /* ── volver a entrar con el celular, sin ir a caja ── */
  /* ── volver a entrar a la tarjeta, sin ir a caja ──
     Con SMS conectado: el celular → un código por SMS. Sin SMS: el código de socio + el celular con el que se
     registró (los dos tienen que coincidir). Así el cliente nunca depende del barista para recuperarla. */
  function screenLogin(phone) {
    stopPoll();
    var sms = S.sms !== 'off';
    var saved = readJ('bosco_club_last_code') || '';
    phone = phone || readJ('bosco_club_last_phone') || '';
    root.innerHTML = topBar()
      + '<section class="pairbox">'
      + dogArt('dog-offer.svg', 'join-dog')
      + '<h1 class="join-t">Entra a tu tarjeta</h1>'
      + '<p class="join-p">' + (sms
        ? 'Escribe el celular con el que te registraste y te mandamos un código para volver a entrar. Tus sellos siguen ahí.'
        : 'Escribe tu <b>código de socio</b> (el de 6 letras de tu tarjeta) y el celular con el que te registraste. Tus sellos siguen ahí.') + '</p>'
      + '<form id="lf" class="join-f" style="width:100%" novalidate>'
      + (sms ? '' : '<label class="field"><span>Código de socio</span><input id="lc" class="otp" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" value="' + esc(saved) + '"></label>')
      + phoneField('lt', phone || '', 'Tu celular')
      + '<p class="err" id="lerr" role="alert" hidden></p>'
      + '<button class="btn btn--fill btn--wide" id="lgo" type="submit">' + (sms ? I.bell + ' Mandarme el código' : I.card + ' Entrar a mi tarjeta') + '</button></form>'
      + (sms ? '' : '<p class="legal">¿No tienes tu código? Pídelo en caja con tu nombre o tu celular.</p>')
      + '<button class="btn btn--ghost btn--wide" id="lback" type="button">Mejor creo una tarjeta nueva</button>'
      + '</section>' + footer();
    wireTop();
    wireFooter();
    $('#lback').addEventListener('click', function () { screenJoin(); });
    ($('#lc') && !saved ? $('#lc') : $('#lt')).focus();
    var label = $('#lgo').innerHTML;
    $('#lf').addEventListener('submit', function (e) {
      e.preventDefault();
      var p = readPhone('lt'), err = $('#lerr'), b = $('#lgo');
      function fail(x) { err.innerHTML = x; err.hidden = false; }
      function again() { b.disabled = false; b.innerHTML = label; }
      if (!sms) {
        var code = ($('#lc').value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
        if (code.length !== 6) return fail('Tu código de socio tiene 6 letras y números.');
        if (!telOk(p)) return fail(telMsg(p));
        b.disabled = true; b.textContent = 'Entrando…';
        return api({ a: 'login-code', nonce: S.nonce, code: code, phone: p }).then(function (r) {
          again();
          if (r.json.ok) { gotCard(r.json, null); toast('¡Listo! Volviste a tu tarjeta con todos tus sellos.', 'ok'); return; }
          if (r.json.error === 'nonce') return boot().then(function () { fail('Se venció la página. Toca «Entrar» otra vez.'); });
          if (r.json.error === 'usa-sms') { S.sms = 'sns'; return screenLogin(p); }
          fail(r.json.error === 'no-coincide' ? 'El código y el celular no coinciden con ninguna tarjeta.' + (r.json.left ? ' Te quedan ' + r.json.left + ' intento' + (r.json.left === 1 ? '' : 's') + ' hoy.' : '')
            : r.json.error === 'limite' ? 'Demasiados intentos. Inténtalo mañana o pide ayuda en caja.' : 'No se pudo entrar. Intenta otra vez.');
        }, function () { again(); fail('Sin conexión.'); });
      }
      if (!telOk(p)) return fail(telMsg(p));
      b.disabled = true; b.textContent = 'Enviando…';
      api({ a: 'login-start', nonce: S.nonce, phone: p }).then(function (r) {
        again();
        if (!r.json.ok) {
          if (r.json.error === 'nonce') return boot().then(function () { fail('Se venció la página. Toca el botón otra vez.'); });
          if (r.json.error === 'sin-tarjeta') return fail('Ese celular no tiene tarjeta todavía. <button type="button" class="linkbtn" id="l-new">Crear una</button>'), $('#l-new').addEventListener('click', function () { screenJoin('', { phone: p }); });
          if (r.json.error === 'sin-sms') { S.sms = 'off'; return screenLogin(p); }
          return fail(esc(smsError(r.json) || 'No se pudo enviar el código.'));
        }
        screenCode({
          purpose: 'login', phone: p, devCode: r.json.devCode, wait: r.json.wait,
          title: '¿Quieres reingresar?', back: function () { screenLogin(p); },
          resend: function () { return api({ a: 'login-start', nonce: S.nonce, phone: p }); },
          submit: function (otp) {
            return api({ a: 'login', phone: p, otp: otp }).then(function (x) {
              if (!x.json.ok) return x.json;
              gotCard(x.json, null);
              toast('¡Listo! Volviste a tu tarjeta con todos tus sellos.', 'ok');
              return null;
            });
          }
        });
      }, function () { again(); fail('Sin conexión.'); });
    });
  }

  /* un celular = una tarjeta: no creamos otra; se entra a la que ya tiene (o la vincula la caja) */
  function phoneTaken(phone) {
    var sms = S.sms !== 'off';
    var el = sheet('<p class="sheet-t">Ese celular ya tiene tarjeta</p>'
      + '<p class="sheet-p">Para no perder tus sellos no creamos otra. ' + (sms ? 'Te mandamos un código por SMS y entras a la que ya tienes.' : 'Entra con tu código de socio y este celular.') + '</p>'
      + '<button class="btn btn--fill btn--wide" style="margin-top:16px" type="button" id="tk-in">' + (sms ? I.bell + ' Entrar con un código' : I.card + ' Entrar a mi tarjeta') + '</button>'
      + '<button class="btn btn--ghost btn--wide" style="margin-top:9px" type="button" id="tk-pair">' + I.qr + ' Vincular en caja</button>'
      + '<button class="btn btn--ghost btn--wide" style="margin-top:9px" type="button" id="tk-x">Revisar mi número</button>');
    $('#tk-in', el).addEventListener('click', function () { closeSheet(el); screenLogin(phone); });
    $('#tk-pair', el).addEventListener('click', function () { closeSheet(el); screenPair(); });
    $('#tk-x', el).addEventListener('click', function () { closeSheet(el); var t = $('#t'); if (t) t.focus(); });
  }

  /* después de crear, recuperar o vincular: guardar y mostrar */
  function gotCard(j, fresh) {
    writeLS({ code: j.code, secret: j.secret });
    writeJ('bosco_club_last_code', j.code);   /* para llenarlo solo si un día vuelve a entrar */
    if (j.member && j.member.phone) writeJ('bosco_club_last_phone', j.member.phone);
    S.me = j.member;
    S.cfg = j.config;
    S.token = j.token;
    S.wallet = j.wallet || null;
    S.tokenAt = Date.now();
    S.lastPoints = j.member.points;
    saveCache();
    markSeen(j.member);
    R.ry = 0; R.target = 0; R.v = 0;
    screenCard(fresh || null, true);
    setTimeout(autoWallet, 3500);   /* cuando termina la animación de entrada */
    startPoll(15000);
  }

  /* ───────────────────────── vincular en caja ───────────────────────── */
  function screenPair() {
    stopPoll();
    stopPair();
    root.innerHTML = topBar()
      + '<section class="pairbox">'
      + '<h1 class="join-t">Muéstralo en caja</h1>'
      + '<p class="join-p">El barista escanea este código y crea tu tarjeta, o trae a este celular la que ya tienes.</p>'
      + '<figure class="pair-qr" id="pqr"><span class="boot-dots"><i></i><i></i><i></i></span></figure>'
      + '<p class="pair-st" id="pst" role="status">Preparando tu código…</p>'
      + '<button class="btn btn--ghost btn--wide" id="pback" type="button">Mejor me registro yo</button>'
      + '</section>' + footer();
    wireTop();
    wireFooter();
    $('#pback').addEventListener('click', function () { stopPair(); screenJoin(); });
    api({ a: 'pair-start', nonce: S.nonce }).then(function (r) {
      if (!r.json.ok) {
        if (r.json.error === 'nonce') return boot().then(screenPair);
        $('#pst').textContent = 'No se pudo generar el código. Intenta otra vez.';
        return;
      }
      S.pair = { id: r.json.id, ps: r.json.ps, exp: r.json.exp, t: null };
      $('#pqr').innerHTML = qrSVG(location.origin + '/club?p=' + r.json.token) || '<p class="back-p">Sin lector de QR</p>';
      $('#pst').textContent = 'Esperando al barista… (vale ' + r.json.minutes + ' min)';
      pairTick();
    }, function () { $('#pst').textContent = 'Sin conexión con la cafetería.'; });
  }
  function stopPair() { if (S.pair && S.pair.t) clearTimeout(S.pair.t); S.pair = null; }
  function pairTick() {
    var p = S.pair;
    if (!p) return;
    if (Date.now() > p.exp) { pairExpired(); return; }
    p.t = setTimeout(function () {
      if (S.pair !== p) return;
      if (d.hidden) return pairTick();
      api({ a: 'pair-check', id: p.id, ps: p.ps }).then(function (r) {
        if (S.pair !== p) return;
        if (r.json.ok && r.json.code) {
          stopPair();
          gotCard(r.json, r.json.created ? { from: 0 } : null);
          confetti(30);
          popup(I.spark, r.json.created ? '¡Bienvenid@!' : '¡Aquí está tu tarjeta!', r.json.created
            ? 'El barista creó tu tarjeta y ya vive en este celular.'
            : 'Volvió con todos tus sellos. El celular anterior ya no la tiene.');
          return;
        }
        if (r.status === 410 || r.status === 404) { pairExpired(); return; }
        if (r.json.scanned) { var st = $('#pst'); if (st) st.textContent = 'El barista ya lo escaneó. Un momento…'; }
        pairTick();
      }, function () { pairTick(); });
    }, 2500);
  }
  function pairExpired() {
    stopPair();
    var st = $('#pst'), q = $('#pqr');
    if (q) q.classList.add('stale');
    if (st) st.innerHTML = 'Este código ya venció. <button type="button" class="linkbtn" id="pnew">Generar otro</button>';
    var b = $('#pnew'); if (b) b.addEventListener('click', screenPair);
  }

  /* ───────────────────────── la tarjeta ───────────────────────── */
  function slotsHTML(m, fresh, cfg) {
    var goal = m.goal || 10;
    var shown = Math.min(goal, 12);
    var petR = (cfg.rewards || []).filter(function (r) { return r.kind === 'pet'; })[0];
    var petAt = petR ? petR.points : 0, petDone = !!petR && (m.claimed || []).indexOf(petR.id) > -1;
    var h = '';
    for (var i = 1; i <= shown; i++) {
      var on = i <= m.points;
      var isFresh = fresh && on && i > (fresh.from || 0);
      h += '<span class="slot' + (on ? ' on' : '') + (isFresh ? ' fresh' : '') + (petAt === i ? ' pet' : '') + '" style="--i:' + i + '">'
        + (on ? stampSVG() : '<b>' + i + '</b>')
        + (petAt === i ? '<span class="slot-tag' + (petDone ? ' done' : '') + '" title="' + (petDone ? 'Premio del perrito ya canjeado' : 'Premio para tu perrito') + '">' + (petDone ? I.check : I.paw) + '</span>' : '')
        + '</span>';
    }
    return { html: h, cols: shown <= 7 ? shown : Math.ceil(shown / 2), extra: Math.max(0, m.points - shown) };
  }

  /* Las metas salen siempre de la configuración vigente (la que se edita en el panel), no de la copia
     guardada de la tarjeta: si el dueño cambia un premio de 6 a 8 sellos, la tarjeta lo muestra al abrirla. */
  function derive(m, cfg) {
    var rw = ((cfg && cfg.rewards) || []).slice().sort(function (a, b) { return a.points - b.points; });
    if (!m || !rw.length) return m;
    var next = rw.filter(function (r) { return r.points > m.points; })[0];
    var goal = Math.max.apply(null, rw.map(function (r) { return r.points; }));
    /* mismo criterio que el servidor: un premio ya canjeado en esta vuelta no vuelve a salir; los guardados sí */
    var claimed = m.claimed || [];
    var saved = (m.available || []).filter(function (x) { return x.saved; });
    return Object.assign({}, m, {
      goal: goal,
      available: rw.filter(function (r) { return m.points >= r.points && claimed.indexOf(r.id) < 0; })
        .map(function (r) { return { id: r.id, name: r.name, points: r.points, kind: r.kind, final: r.points === goal }; }).concat(saved),
      next: next ? { id: next.id, name: next.name, points: next.points, missing: next.points - m.points } : null
    });
  }

  function screenCard(fresh, entrance) {
    var cfg = S.cfg || {}, m = derive(S.me, cfg);
    var goal = m.goal || 10;
    var win = m.available && m.available.length;
    var sl = slotsHTML(m, fresh, cfg);
    var petName = m.pet && m.name ? '<span class="card-pet">' + I.paw + esc(m.pet) + '</span>' : '';

    root.innerHTML = topBar()
      + noteBanner(m)
      + '<div class="stage" id="stage"><div class="float' + (entrance && !reduce ? ' in' : '') + '">'
      + '<div class="card" id="card" role="img" aria-label="Tu tarjeta del Club Bosco: ' + esc(displayName(m)) + ', ' + m.points + ' sellos. Código ' + esc(m.code) + '">'
      + '<div class="edge" aria-hidden="true">' + [-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8].map(function (z) { return '<i style="--z:' + z + 'px"></i>'; }).join('') + '</div>'

      /* frente: el morado de la marca con el escudo del perrito y la letra de Bosco */
      + '<div class="face face--front"><span class="grain"></span><span class="foil"></span><span class="gloss"></span>'
      + '<div class="card-in">'
      + '<div class="card-head">'
      + '<span class="badge" aria-hidden="true"></span>'
      + '<span class="brandbox"><span class="card-mark">' + wordmark() + '</span><span class="card-house">coffee house</span></span>'
      + '<span class="card-club"><b>' + esc(cfg.cardTitle && cfg.cardTitle !== 'Club Bosco' ? cfg.cardTitle : 'Club') + '</b>' + petName + '</span>'
      + '</div>'
      + '<div class="stamps" style="--cols:' + sl.cols + '">' + sl.html + '</div>'
      + '<div class="card-foot"><span><span class="card-name">' + esc(displayName(m)) + '</span>'
      + '<span class="card-since">Socio desde ' + esc(fmtDate(m.createdAt)) + (sl.extra ? ' · <b>+' + sl.extra + ' extra</b>' : '') + '</span></span>'
      + '<span class="card-code">' + esc(m.code) + '</span></div>'
      + '</div></div>'

      /* reverso: papel crema, tinta caramelo y el QR para la caja */
      + '<div class="face face--back"><span class="grain"></span>'
      + '<img class="back-dog" src="art/dog-lying.svg" alt="" width="432" height="340">'
      + '<div class="back-in"><div class="back-txt">'
      + '<p class="back-t">Muéstralo en caja</p>'
      + '<p class="back-p">El barista lo escanea y te marca el sello.</p>'
      + '<p class="back-code"><span>o dicta tu código</span>' + esc(m.code) + '</p></div>'
      + '<figure class="qr" id="qr"></figure></div>'
      + '<p class="back-line">coffee, people &amp; good times ♥</p></div>'
      + '</div></div><span class="floor" aria-hidden="true"></span></div>'
      + '<p class="spin-hint">' + I.rotate + ' Desliza para girarla · tócala para ver tu código</p>'

      + '<section class="state' + (win ? ' state--win' : '') + '">' + stateInner(m, cfg) + '</section>'

      + '<nav class="acts">'
      + '<button class="btn btn--wine btn--wide" id="show" type="button">' + I.qr + ' <span id="show-t">Mostrar mi código</span></button>'
      + '<button class="btn btn--ghost" id="hist" type="button">' + I.clock + ' Mi historial</button>'
      + '<button class="btn btn--ghost" id="edit" type="button">' + I.pen + ' Mis datos</button>'
      + '</nav>'
      + '<div class="wal" id="wal"></div>'
      + pushBox(m)
      + footer();

    $('#show').addEventListener('click', function () { spinTo(R.target + 180); });
    $('#hist').addEventListener('click', showHistory);
    $('#edit').addEventListener('click', showEdit);
    var nb = $('#note-x'); if (nb) nb.addEventListener('click', function () { markSeen(S.me); nb.parentNode.remove(); });
    wirePush();
    paintWallet();
    wireTop();
    wireFooter();
    dressSeason();
    bindCard(entrance);
    setTimeout(function () { var b = $('.bar i'); if (b) b.style.width = barPct(m) + '%'; }, 60);
  }
  function barPct(m) {
    var target = m.next ? m.next.points : (m.goal || 10);
    return Math.max(4, Math.min(100, Math.round(m.points / target * 100)));
  }

  function stateInner(m, cfg) {
    var petR = (cfg.rewards || []).filter(function (r) { return r.kind === 'pet'; })[0];
    var legend = petR && m.points < petR.points ? '<p class="state-leg">' + I.paw + ' El sello ' + petR.points + ' trae ' + esc(lower(petR.name)) + (m.pet ? ' para ' + esc(m.pet) : '') + '.</p>' : '';
    if (m.available && m.available.length) {
      return '<p class="state-t">¡Tienes premio!</p>'
        + '<p class="state-p">Pídelo en caja y el barista lo canjea con tu código.</p>'
        + '<div class="prize">' + m.available.map(function (r) {
          return '<span class="prize-chip">' + (r.kind === 'pet' ? I.paw : I.cup) + esc(r.name) + (r.saved ? ' · guardado' : '') + '</span>';
        }).join('') + '</div>'
        + '<div class="bar"><i></i></div>' + legend;
    }
    if (m.next) {
      return '<p class="state-t">' + m.points + ' de ' + m.next.points + ' sellos</p>'
        + '<p class="state-p">Te ' + (m.next.missing === 1 ? 'falta 1 sello' : 'faltan ' + m.next.missing + ' sellos') + ' para <b>' + esc(lower(m.next.name)) + '</b>.</p>'
        + '<div class="bar"><i></i></div>' + legend;
    }
    return '<p class="state-t">' + m.points + ' sellos</p><p class="state-p">Sigue juntando.</p><div class="bar"><i></i></div>';
  }

  /* el aviso más reciente que todavía no vio (premio, perrito, pocos sellos) */
  function lastSeen() { return Number(readJ(SEEN)) || 0; }
  function markSeen(m) { var n = m && m.notes && m.notes[0]; if (n) writeJ(SEEN, Date.parse(n.t) || Date.now()); }
  function noteBanner(m) {
    var n = m.notes && m.notes[0];
    if (!n || (Date.parse(n.t) || 0) <= lastSeen()) return '';
    return '<div class="note-b note-b--' + esc(n.kind) + '" role="status"><span class="note-i">' + (n.kind === 'pet' ? I.paw : n.kind === 'win' ? I.gift : I.bell) + '</span>'
      + '<span><b>' + esc(n.title) + '</b><br>' + esc(n.body) + '</span><button type="button" id="note-x" aria-label="Entendido">' + I.check + '</button></div>';
  }

  function footer() {
    return '<footer class="foot">' + dogArt('dog-cup.svg', 'foot-dog')
      + '<p class="foot-line">Good days start here</p>'
      + '<p class="foot-links"><a href="./">Ver el menú</a><button type="button" id="f-priv">Privacidad</button>'
      + (S.me ? '<button type="button" id="f-out">Cerrar tarjeta en este celular</button>' : '') + '</p></footer>';
  }
  function wireFooter() {
    var p = $('#f-priv'); if (p) p.addEventListener('click', showPrivacy);
    var o = $('#f-out'); if (o) o.addEventListener('click', function () {
      var code = S.me ? S.me.code : '';
      if (!confirm('¿Cerrar tu tarjeta en este celular?\n\nTus sellos no se pierden. Para volver a entrar toca «Ya tengo tarjeta»'
        + (S.sms !== 'off' ? ' y te mandamos un código por SMS.' : ' y escribe tu código de socio y tu celular.') + '\n\nTu código de socio: ' + code)) return;
      api({ a: 'out' }).catch(function () { /* la cookie se va sola al año */ });
      writeLS(null); S.me = null; S.lastPoints = null; stopPoll(); screenJoin();
    });
  }

  /* ───────────────────────── la tarjeta en 3D ─────────────────────────
     Un solo motor para toda la vida de la página (antes cada repintado agregaba otro detector del giroscopio
     que nunca se quitaba). ry/rx son el giro actual; target es la cara en la que se va a acomodar
     (múltiplos de 180°). Al soltar, un resorte la lleva ahí conservando el impulso del dedo. */
  var R = { ry: 0, rx: 0, v: 0, vx: 0, target: 0, tx: 0, ty: 0, drag: null, raf: 0, el: null, stage: null, gyro: false, asked: false };
  function bindCard(entrance) {
    R.el = $('#card'); R.stage = $('#stage');
    if (!R.el) return;
    if (entrance && !reduce) { R.ry = R.target - 360; R.v = 0; R.soft = true; }   /* entra dando una vuelta completa, despacio */
    paint();
    kick();
    R.stage.addEventListener('pointerdown', onDown);
    R.stage.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { spinTo(R.target - 180); e.preventDefault(); }
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { spinTo(R.target + 180); e.preventDefault(); }
    });
    R.stage.tabIndex = 0;
    faceChanged(true);
  }
  function onDown(e) {
    if (e.button > 0) return;
    askGyro();
    R.soft = false;
    R.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ry: R.ry, rx: R.rx, t: performance.now(), lx: e.clientX, lt: performance.now(), moved: false, type: e.pointerType };
    R.v = 0;
    try { R.stage.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
    R.stage.addEventListener('pointermove', onMove);
    R.stage.addEventListener('pointerup', onUp);
    R.stage.addEventListener('pointercancel', onUp);
  }
  function onMove(e) {
    var g = R.drag;
    if (!g || e.pointerId !== g.id) return;
    var dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
    var now = performance.now(), dt = Math.max(1, now - g.lt);
    R.v = R.v * 0.6 + ((e.clientX - g.lx) * 0.55 / dt * 16) * 0.4;   /* grados por cuadro, suavizado */
    g.lx = e.clientX; g.lt = now;
    R.ry = g.ry + dx * 0.55;
    R.rx = Math.max(-32, Math.min(32, g.rx - dy * 0.32));
    R.stage.classList.add('is-dragging');
    paint();
  }
  function onUp(e) {
    var g = R.drag;
    if (!g || e.pointerId !== g.id) return;
    R.stage.removeEventListener('pointermove', onMove);
    R.stage.removeEventListener('pointerup', onUp);
    R.stage.removeEventListener('pointercancel', onUp);
    R.stage.classList.remove('is-dragging');
    R.drag = null;
    if (!g.moved && e.type === 'pointerup' && performance.now() - g.t < 400) { spinTo(R.target + 180); return; }
    /* hacia qué cara se acomoda: proyecta el impulso un momento hacia adelante */
    var proj = R.ry + R.v * 9;
    R.target = Math.round(proj / 180) * 180;
    faceChanged();
    kick();
  }
  function spinTo(t) {
    R.target = Math.round(t / 180) * 180;
    if (reduce) { R.ry = R.target; R.rx = 0; paint(); }
    faceChanged();
    kick();
  }
  function kick() { if (!R.raf && !reduce) { R.last = performance.now(); R.raf = requestAnimationFrame(step); } }
  function step(now) {
    R.raf = 0;
    if (!R.el || !R.el.isConnected) return;
    /* por tiempo, no por cuadro: en un celular lento (o con la pestaña atrás) acaba igual de rápido */
    var n = Math.max(1, Math.min(30, Math.round(((now || performance.now()) - R.last) / 16.7)));
    R.last = now || performance.now();
    if (!R.drag) {
      for (var k = 0; k < n; k++) {
        R.v += (R.target - R.ry) * (R.soft ? 0.012 : 0.055);   /* la vuelta de entrada dura ~2 s */
        R.v *= R.soft ? 0.9 : 0.8;
        R.ry += R.v;
        R.vx += (0 - R.rx) * 0.07;
        R.vx *= 0.75;
        R.rx += R.vx;
      }
      if (Math.abs(R.target - R.ry) < 0.04 && Math.abs(R.v) < 0.04 && Math.abs(R.rx) < 0.04) {
        R.ry = R.target; R.rx = 0; R.v = 0; R.vx = 0; R.soft = false;
        paint();
        return;
      }
    }
    paint();
    R.raf = requestAnimationFrame(step);
  }
  function paint() {
    if (!R.el) return;
    var settled = !R.drag && Math.abs(R.target - R.ry) < 2;
    var tx = settled ? R.tx : 0, ty = settled ? R.ty : 0;
    R.el.style.transform = 'rotateX(' + (R.rx + tx).toFixed(2) + 'deg) rotateY(' + (R.ry + ty).toFixed(2) + 'deg)';
    var a = ((R.ry + ty) % 360 + 360) % 360;
    R.el.style.setProperty('--ang', a.toFixed(1));
    R.el.style.setProperty('--tilt', (R.rx + tx).toFixed(1));
  }
  /* frente o reverso: al quedar de reverso se dibuja el QR y la consulta va más rápido (para el sello) */
  function faceChanged(init) {
    var back = (((Math.round(R.target / 180)) % 2) + 2) % 2 === 1;
    if (back === S.back && !init) return;
    S.back = back;
    var t = $('#show-t'); if (t) t.textContent = back ? 'Ver el frente' : 'Mostrar mi código';
    if (back) { paintQR(); if (Date.now() - S.tokenAt > 2.5 * 60000) refreshToken(); }
    if (!init) fastPoll(back);
  }
  /* el celular inclinado mueve un poco la tarjeta (iOS pide permiso dentro de un toque) */
  function onTilt(e) {
    if (R.drag) return;
    var g = e.gamma || 0, be = e.beta || 0;
    R.tx = Math.max(-9, Math.min(9, (be - 40) * 0.22));
    R.ty = Math.max(-11, Math.min(11, g * 0.3));
    if (!R.raf) paint();
  }
  function askGyro() {
    if (R.asked || reduce) return;
    R.asked = true;
    var DOE = W.DeviceOrientationEvent;
    if (!DOE) return;
    if (typeof DOE.requestPermission === 'function') {
      DOE.requestPermission().then(function (r) { if (r === 'granted') W.addEventListener('deviceorientation', onTilt); }).catch(function () { /* sin giroscopio */ });
    }
  }
  if (!reduce && W.DeviceOrientationEvent && typeof W.DeviceOrientationEvent.requestPermission !== 'function') {
    W.addEventListener('deviceorientation', onTilt);
  }

  function paintQR() {
    var box = $('#qr');
    if (!box) return;
    if (!S.token) { box.innerHTML = '<p class="back-p">Sin conexión. Dicta tu código.</p>'; return; }
    var svg = qrSVG(cardURL(S.token));
    box.innerHTML = svg || '<p class="back-p">Dicta tu código.</p>';
    box.classList.toggle('stale', Date.now() - S.tokenAt > 4.5 * 60000);
  }
  function refreshToken() {
    var s = readLS();
    if (!s) return Promise.resolve();
    return api({ a: 'token', code: s.code, secret: s.secret }).then(function (r) {
      if (r.json && r.json.ok) { S.token = r.json.token; S.tokenAt = Date.now(); if (S.back) paintQR(); }
    }, function () { /* sin red: se queda el anterior */ });
  }

  /* ───────────────────────── cartera del celular ───────────────────────── */
  /* Sin botón: al crear o abrir la tarjeta se manda sola a la cartera del celular. iPhone → Apple Wallet;
     Android → Google Wallet; en computadora no se hace nada. El sistema siempre muestra su propia hoja de
     «Agregar» (ni Apple ni Google dejan guardar un pase sin ese toque del dueño del celular). Si no la
     agregó, se reintenta una sola vez más en otra visita; si ya está en la cartera, no se vuelve a pedir. */
  function walletKind() {
    var w = S.wallet;
    if (!w) return '';
    if (isIOS()) return w.apple ? 'apple' : '';
    if (/Android/i.test(navigator.userAgent)) return w.google ? 'google' : '';
    return '';
  }
  /* botón visible debajo de la tarjeta (además del envío automático de la primera vez) */
  function paintWallet() {
    var el = $('#wal'), kind = walletKind(), m = S.me || {};
    if (!el) return;
    var key = kind + ':' + !!(m.inWallet && m.inWallet[kind]);
    if (el.getAttribute('data-k') === key) return;   /* no repintar en cada consulta */
    el.setAttribute('data-k', key);
    if (!kind) { el.innerHTML = ''; return; }
    var name = kind === 'apple' ? 'Apple Wallet' : 'Google Wallet';
    var inApp = /Instagram|FBAN|FBAV|TikTok|Line\//i.test(navigator.userAgent);
    el.innerHTML = '<button class="btn btn--wallet btn--wide" id="wal-b" type="button">' + I.card + ' <span>'
      + (m.inWallet && m.inWallet[kind] ? 'Volver a agregar a ' : 'Agregar a ') + name + '</span></button>'
      + (inApp ? '<p class="wal-tip">Si no se abre, abre esta página en ' + (kind === 'apple' ? 'Safari' : 'Chrome') + '.</p>' : '');
    $('#wal-b', el).addEventListener('click', function () {
      var b = this; b.disabled = true;
      /* pide un enlace nuevo (duran 30 minutos) y abre la hoja «Agregar» del sistema */
      var go = function () {
        b.disabled = false;
        var w = S.wallet, url = w && (kind === 'apple' ? w.apple : w.google);
        if (url) location.href = url; else toast('La cartera no está disponible en este momento.', 'bad');
      };
      Promise.resolve(load(true)).then(go, go);
    });
  }
  function autoWallet() {
    var kind = walletKind(), m = S.me;
    if (!kind || !m || S.walletAsked) return;
    if (m.inWallet && m.inWallet[kind]) return;
    var rec = readJ('bosco_wallet_v1') || {}, key = m.code + ':' + kind;
    if ((rec[key] || 0) >= 2) return;
    S.walletAsked = true;
    var waited = 0;
    (function go() {
      /* espera a que termine la bienvenida y a que el cliente esté viendo la página */
      if (d.hidden || $('.pop') || $('.sheet') || $('.codebox')) { if ((waited += 1000) < 20000) setTimeout(go, 1000); return; }
      var w = S.wallet, url = kind === 'apple' ? w && w.apple : w && w.google;
      if (!url) return;
      rec[key] = (rec[key] || 0) + 1;
      writeJ('bosco_wallet_v1', rec);
      toast(kind === 'apple' ? 'Agregando tu tarjeta a Apple Wallet…' : 'Guardando tu tarjeta en Google Wallet…', 'ok');
      setTimeout(function () { location.href = url; }, 1100);
    })();
  }

  /* ───────────────────────── avisos al celular ───────────────────────── */
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (W.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in W && 'Notification' in W && !!S.pushKey; }
  function pushOn() { try { return localStorage.getItem('bosco_push_v1') === '1' && Notification.permission === 'granted'; } catch (e) { return false; } }
  function pushBox(m) {
    var h = '<section class="push" id="push">';
    if (!pushSupported()) {
      if (isIOS() && !standalone()) {
        return h + '<span class="push-i">' + I.bell + '</span><span><b>¿Quieres avisos en tu iPhone?</b><br>Toca <b>Compartir</b> → <b>Agregar a inicio</b> y abre tu tarjeta desde ese ícono. Ahí podrás activarlos.</span></section>';
      }
      return '';
    }
    if (Notification.permission === 'denied') {
      return h + '<span class="push-i">' + I.bell + '</span><span><b>Avisos bloqueados.</b><br>Actívalos en los ajustes del navegador para este sitio.</span></section>';
    }
    if (pushOn() && m.push) {
      return h + '<span class="push-i on">' + I.check + '</span><span><b>Avisos activados.</b><br>Te escribimos cuando ganes un premio o te falten pocos sellos.</span>'
        + '<button type="button" class="linkbtn" id="push-off">Quitar</button></section>';
    }
    return h + '<span class="push-i">' + I.bell + '</span><span><b>Entérate al momento</b><br>cuando ' + (m.pet ? esc(m.pet) + ' gane un premio, ' : '') + 'ganes un café o te falten pocos sellos.</span>'
      + '<button type="button" class="btn btn--fill btn--sm" id="push-go">Activar</button></section>';
  }
  function wirePush() {
    var go = $('#push-go'), off = $('#push-off');
    if (go) go.addEventListener('click', function () {
      go.disabled = true; go.textContent = '…';
      subscribe().then(function (ok) {
        if (ok) toast('Listo: te llegará un aviso de prueba.', 'ok');
        repaintPush();
      }, function (e) {
        toast(e && e.message === 'denied' ? 'No diste permiso para los avisos.' : 'No se pudieron activar los avisos.', 'bad');
        repaintPush();
      });
    });
    if (off) off.addEventListener('click', function () {
      unsubscribe().then(repaintPush, repaintPush);
    });
  }
  function repaintPush() {
    var box = $('#push');
    var html = pushBox(S.me || {});
    if (box) { if (html) box.outerHTML = html; else box.remove(); wirePush(); }
  }
  function swReg() { return navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(function () { return navigator.serviceWorker.ready; }); }
  function b64u(s) {
    var p = '='.repeat((4 - s.length % 4) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function subscribe() {
    var s = readLS();
    if (!s) return Promise.reject(new Error('sin-tarjeta'));
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('denied');
      return swReg();
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (old) {
        /* si la llave del servidor cambió, la suscripción vieja ya no sirve */
        if (old) return old.unsubscribe().then(function () { return null; }, function () { return null; });
        return null;
      }).then(function () {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(S.pushKey) });
      });
    }).then(function (sub) {
      return api({ a: 'push-sub', code: s.code, secret: s.secret, sub: sub.toJSON() });
    }).then(function (r) {
      if (!r.json.ok) throw new Error('servidor');
      try { localStorage.setItem('bosco_push_v1', '1'); } catch (e) { /* nada */ }
      if (S.me) S.me.push = r.json.push;
      return true;
    });
  }
  function unsubscribe() {
    var s = readLS();
    try { localStorage.removeItem('bosco_push_v1'); } catch (e) { /* nada */ }
    return navigator.serviceWorker.getRegistration('/').then(function (reg) {
      return reg ? reg.pushManager.getSubscription() : null;
    }).then(function (sub) {
      var ep = sub ? sub.endpoint : '';
      if (sub) sub.unsubscribe();
      if (s && ep) return api({ a: 'push-off', code: s.code, secret: s.secret, endpoint: ep });
    }).then(function (r) { if (S.me && r && r.json) S.me.push = r.json.push; });
  }

  /* ───────────────────────── consultar mientras está abierta ───────────────────────── */
  function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = null; } }
  /* Cada consulta gasta una lectura del almacenamiento (con tope mensual), así que se consulta solo un rato:
     3 min al abrir la tarjeta y 2 min rápido mientras se muestra el QR en caja. Al volver a la pestaña se
     consulta otra vez y se reinicia la ventana. */
  function startPoll(ms, span) {
    stopPoll();
    var until = Date.now() + (span || 180000);
    S.poll = setInterval(function () {
      if (Date.now() > until) return stopPoll();
      if (!d.hidden) load(true);
    }, ms);
  }
  function fastPoll(on) { if (S.me) startPoll(on ? 4000 : 15000, on ? 120000 : 180000); }

  function saveCache() {
    var m = S.me;
    if (!m) return;
    writeJ(CACHE, { at: Date.now(), cfg: S.cfg, season: S.season, member: { code: m.code, name: m.name, pet: m.pet, phone: m.phone, points: m.points, goal: m.goal,
      totalStamps: m.totalStamps, totalRedeemed: m.totalRedeemed, createdAt: m.createdAt, lastStampAt: m.lastStampAt,
      available: m.available, claimed: m.claimed || [], next: m.next, notes: m.notes, push: m.push, history: (m.history || []).slice(0, 15) } });
  }

  var loading = null;
  function load(quiet) {
    var s = readLS();
    if (!s) return Promise.resolve();
    if (loading) return loading;   /* nunca dos consultas encimadas (la lenta pisaba a la rápida) */
    loading = api({ a: 'card', code: s.code, secret: s.secret }).then(function (r) {
      loading = null;
      if (R.drag) return;   /* no repintar bajo el dedo: la siguiente consulta lo trae */
      if (r.status === 401) { lostCard(s.code); return; }
      if (!r.json || !r.json.ok) return;
      var before = S.lastPoints;
      var prevRedeemed = S.me ? S.me.totalRedeemed || 0 : 0, hadMe = !!S.me;
      var m = r.json.member;
      S.cfg = r.json.config;
      S.token = r.json.token;
      S.wallet = r.json.wallet || null;
      S.tokenAt = Date.now();
      paintWallet();   /* el botón aparece aunque la tarjeta no cambie */
      var gained = before !== null && m.points > before;
      var wonNow = before !== null && (m.totalRedeemed || 0) > prevRedeemed;
      var changed = !S.me || JSON.stringify([S.me.name, S.me.pet, S.me.points, S.me.goal, S.me.push, (S.me.notes || [])[0]]) !== JSON.stringify([m.name, m.pet, m.points, m.goal, m.push, (m.notes || [])[0]]);
      S.me = m;
      S.lastPoints = m.points;
      saveCache();
      writeJ('bosco_club_last_code', m.code);
      if (m.phone) writeJ('bosco_club_last_phone', m.phone);
      if (quiet && !gained && !wonNow && !changed && !S.needPaint) { if (S.back) paintQR(); return; }
      S.needPaint = false;
      if (gained || wonNow) markSeen(m);   /* lo ve en la ventana de festejo: no repetirlo en el banner */
      screenCard(gained ? { from: before } : null, !hadMe);
      if (!hadMe) setTimeout(autoWallet, 3500);
      if (gained) celebrateStamp(m.points - before, m);
      else if (wonNow) celebrateRedeem();
    }, function () { loading = null; /* sin red: se queda lo que hay */ });
    return loading;
  }
  /* La tarjeta ya no abre en este celular (se pasó a otro, o la borraron en el panel). Antes se borraba todo
     sin decir el código; ahora se lo enseñamos para que la caja se la devuelva. */
  function lostCard(code) {
    writeLS(null); S.me = null; S.lastPoints = null; stopPoll();
    screenJoin();
    var el = sheet('<p class="sheet-t">Tu tarjeta se movió</p>'
      + '<p class="sheet-p">Se abrió en otro celular o se dio de baja. Tus sellos siguen guardados (tu código es <b>' + esc(code) + '</b>).</p>'
      + '<button class="btn btn--fill btn--wide" style="margin-top:16px" type="button" id="lc-sms">' + (S.sms !== 'off' ? I.bell + ' Entrar con un código por SMS' : I.card + ' Entrar a mi tarjeta') + '</button>'
      + '<button class="btn btn--ghost btn--wide" style="margin-top:9px" type="button" id="lc-pair">' + I.qr + ' Vincular en caja</button>'
      + '<button class="btn btn--ghost btn--wide" style="margin-top:9px" type="button" id="lc-x">Crear una nueva</button>');
    $('#lc-pair', el).addEventListener('click', function () { closeSheet(el); screenPair(); });
    var ls = $('#lc-sms', el); if (ls) ls.addEventListener('click', function () { closeSheet(el); screenLogin(); });
    $('#lc-x', el).addEventListener('click', function () { closeSheet(el); });
  }

  /* ── celebraciones ── */
  function confetti(n) {
    if (reduce) return;
    var cols = ['#E8BD55', '#7A2630', '#EBD6CF', '#8D4C12', '#F6F3EC'];
    var box = d.createElement('div');
    box.className = 'confetti';
    var h = '';
    for (var i = 0; i < n; i++) {
      h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + cols[i % cols.length]
        + ';--x:' + ((Math.random() - 0.5) * 160).toFixed(0) + 'px;--r:' + (Math.random() * 1080 - 540).toFixed(0)
        + 'deg;--d:' + (1.7 + Math.random() * 1.5).toFixed(2) + 's;--dl:' + (Math.random() * 0.5).toFixed(2) + 's"></i>';
    }
    box.innerHTML = h;
    d.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 4200);
  }
  function popup(icon, title, text) {
    var old = $('.pop'); if (old) old.remove();   /* nunca dos encimados */
    var el = d.createElement('div');
    el.className = 'pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="pop-card"><span class="pop-i">' + icon + '</span><p class="pop-t">' + esc(title) + '</p><p class="pop-p">' + text + '</p><button class="btn btn--fill btn--wide" type="button">Perfecto</button></div>';
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('button')) el.remove(); });
    d.body.appendChild(el);
    $('button', el).focus({ preventScroll: true });
    setTimeout(function () { if (el.isConnected) el.remove(); }, 9000);
  }
  function celebrateStamp(n, m) {
    confetti(26);
    if (S.back) spinTo(R.target + 180);   /* ya no hace falta el QR: que vea su sello */
    markSeen(m);
    var won = m.available && m.available.length;
    if (won) {
      var r = m.available[0];
      popup(r.kind === 'pet' ? I.paw : I.gift, r.kind === 'pet' ? '¡Premio para ' + (m.pet || 'tu perrito') + '!' : '¡Premio listo!', 'Ya puedes pedir <b>' + esc(lower(r.name)) + '</b> en caja.');
      return;
    }
    var falta = m.next ? (m.next.missing === 1 ? 'Te falta 1 sello para ' + lower(m.next.name) + '.' : 'Te faltan ' + m.next.missing + ' sellos para ' + lower(m.next.name) + '.') : '';
    popup(I.spark, n > 1 ? '+' + n + ' sellos' : '¡Sello nuevo!', esc(falta));
  }
  function celebrateRedeem() {
    confetti(34);
    if (S.back) spinTo(R.target + 180);
    popup(I.check, '¡Disfrútalo!', 'Tu premio quedó canjeado. Tus sellos siguen contando desde aquí.');
  }

  /* ── hojas ── */
  var lastFocus = null;
  function sheet(html) {
    var old = $('.sheet'); if (old) old.remove();
    lastFocus = d.activeElement;
    var el = d.createElement('div');
    el.className = 'sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="sheet-card"><span class="grab"></span>' + html + '</div>';
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-close]')) closeSheet(el); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(el); });
    d.body.appendChild(el);
    d.documentElement.classList.add('locked');
    var f = $('input,button', el); if (f) f.focus({ preventScroll: true });
    return el;
  }
  function closeSheet(el) {
    el.remove();
    if (!$('.sheet')) d.documentElement.classList.remove('locked');
    if (lastFocus && lastFocus.isConnected) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* nada */ }
  }
  function showPrivacy() {
    var txt = (S.cfg && S.cfg.privacy) || 'Guardamos tus datos solo para identificar tu tarjeta.';
    sheet('<p class="sheet-t">Aviso de privacidad</p><p class="sheet-p" style="text-align:left;margin-top:10px">' + esc(txt) + '</p>'
      + '<button class="btn btn--ghost btn--wide" style="margin-top:16px" type="button" data-close>Cerrar</button>');
  }
  function showHistory() {
    var m = S.me;
    var rows = (m.history || []).map(function (h) {
      var neg = h.n < 0;
      var label = h.type === 'join' ? 'Bienvenida al Club'
        : h.type === 'redeem' ? ('Canjeaste ' + lower(h.label || 'un premio'))
          : h.type === 'adjust' ? 'Ajuste de la cafetería'
            : h.type === 'note' ? (h.label || 'Nota de la cafetería')
              : (h.pet ? 'Visita con tu perrito' : 'Visita');
      return '<div class="log-row"><span class="log-i' + (neg ? ' neg' : '') + '">' + (h.type === 'redeem' ? I.gift : h.pet ? I.paw : I.cup) + '</span>'
        + '<span><span class="log-t">' + esc(label) + '</span><br><span class="log-d">' + esc(fmtDate(h.t, true)) + '</span></span>'
        + '<span class="log-n' + (neg ? ' neg' : '') + '">' + (h.n ? (neg ? '' : '+') + h.n : '') + '</span></div>';
    }).join('');
    sheet('<p class="sheet-t">Mi historial</p>'
      + '<div class="counts"><div class="count"><b>' + (m.totalStamps || 0) + '</b><span>sellos ganados</span></div>'
      + '<div class="count"><b>' + (m.totalRedeemed || 0) + '</b><span>premios</span></div>'
      + '<div class="count"><b>' + m.points + '</b><span>ahora</span></div></div>'
      + '<div class="log">' + (rows || '<p class="sheet-p" style="padding:18px 0">Todavía no hay movimientos.</p>') + '</div>'
      + '<button class="btn btn--ghost btn--wide" type="button" data-close>Cerrar</button>');
  }
  function showEdit() {
    var m = S.me, cfg = S.cfg || {};
    var askPhone = cfg.askPhone !== false;
    var el = sheet('<p class="sheet-t">Mis datos</p>'
      + '<form id="ef" style="display:grid;gap:12px;margin-top:12px" novalidate>'
      + '<label class="field"><span>Nombre</span><input id="en" maxlength="40" value="' + esc(m.name) + '" autocomplete="given-name"></label>'
      + '<label class="field"><span>Mi perrito</span><input id="ep" maxlength="40" value="' + esc(m.pet) + '" autocomplete="off"></label>'
      + (askPhone || m.phone ? phoneField('et', m.phone || '', 'Celular') : '')
      + '<p class="err" id="eerr" role="alert" hidden></p>'
      + '<p class="legal">Tu código de socio es <b>' + esc(m.code) + '</b>.' + (S.sms !== 'off' ? ' Si cambias el celular te mandamos un código para confirmarlo.' : '') + '</p>'
      + '<button class="btn btn--fill btn--wide" type="submit" id="esave">Guardar</button>'
      + '<button class="btn btn--ghost btn--wide" type="button" data-close>Cancelar</button></form>');
    function fail(t) { var e = $('#eerr', el); e.textContent = t; e.hidden = false; }
    /* si cambia el celular, primero se confirma con un código por SMS (aparece aquí mismo un campo) */
    var pending = null;
    $('#ef', el).addEventListener('submit', function (e) {
      e.preventDefault();
      var s = readLS();
      if (!s) return;
      var name = $('#en', el).value.trim(), pet = $('#ep', el).value.trim();
      var phone = $('#et', el) ? readPhone('et', el) : m.phone;
      if (name.length < 2 && pet.length < 2) return fail('Escribe tu nombre o el de tu perrito.');
      if ((askPhone || phone) && !telOk(phone)) return fail(telMsg(phone));
      var b = $('#esave', el), otpIn = $('#eotp', el);
      var needCode = phone && phone !== m.phone && S.sms !== 'off';
      if (needCode && (!otpIn || pending !== phone)) {
        b.disabled = true; b.textContent = 'Enviando código…';
        api({ a: 'phone-start', code: s.code, secret: s.secret, phone: phone }).then(function (r) {
          b.disabled = false; b.textContent = 'Confirmar y guardar';
          if (!r.json.ok) return fail(r.json.error === 'telefono-existe' ? 'Ese celular ya está en otra tarjeta.' : smsError(r.json) || 'No se pudo enviar el código.');
          pending = phone;
          $('#eerr', el).hidden = true;
          if (!otpIn) {
            $('#eerr', el).insertAdjacentHTML('beforebegin', '<label class="field"><span>Código que te llegó por SMS</span>'
              + '<input id="eotp" class="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••"></label>'
              + (r.json.devCode ? '<p class="legal"><b>Modo de prueba:</b> tu código es <b>' + esc(r.json.devCode) + '</b>.</p>' : ''));
          }
          $('#eotp', el).focus();
        }, function () { b.disabled = false; b.textContent = 'Guardar'; fail('Sin conexión.'); });
        return;
      }
      b.disabled = true; b.textContent = 'Guardando…';
      api({ a: 'profile', code: s.code, secret: s.secret, name: name, pet: pet, phone: phone, otp: otpIn ? digits(otpIn.value) : '' })
        .then(function (r) {
          b.disabled = false; b.textContent = needCode ? 'Confirmar y guardar' : 'Guardar';
          if (r.status === 401) { closeSheet(el); lostCard(s.code); return; }
          if (!r.json.ok) {
            return fail(r.json.error === 'telefono-existe' ? 'Ese celular ya está en otra tarjeta.' : r.json.error === 'telefono' ? 'Tu celular debe tener 10 dígitos.' : smsError(r.json) || 'No se pudo guardar.');
          }
          closeSheet(el);
          S.me = r.json.member;
          if (r.json.wallet !== undefined) S.wallet = r.json.wallet;
          saveCache();
          screenCard(null, false);
          toast('Listo, guardado.', 'ok');
        }, function () { b.disabled = false; b.textContent = 'Guardar'; fail('Sin conexión.'); });
    });
  }

  /* ───────────────────────── arranque ───────────────────────── */
  function noStorage() {
    root.innerHTML = topBar()
      + '<p class="note"><b>El Club todavía no está encendido.</b> Falta conectar su almacenamiento en Vercel. '
      + 'El menú funciona normal: <a href="./">míralo aquí</a>.</p>' + footer();
    wireTop();
    wireFooter();
  }
  function offline() {
    root.innerHTML = topBar()
      + '<p class="note">No pudimos conectar con la cafetería. Revisa tu internet.</p>'
      + '<button class="btn btn--fill btn--wide" style="margin-top:14px" id="retry" type="button">Reintentar</button>';
    wireTop();
    $('#retry').addEventListener('click', function () { root.innerHTML = '<div class="boot"><span class="boot-dots"><i></i><i></i><i></i></span></div>'; start(); });
  }
  function boot(restore) {
    return fetch('/api/club?a=boot' + (restore ? '&restore=1' : ''), { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ready) { noStorage(); return false; }
      S.cfg = j.config;
      S.season = j.season || 'normal';
      S.nonce = j.nonce;
      S.pushKey = j.pushKey || '';
      S.sms = j.sms || 'off';
      if (j.restore && !readLS()) writeLS(j.restore);   /* el celular la había olvidado; la cookie no */
      return true;
    });
  }
  function tryRecover(rt) {
    return api({ a: 'recover', rt: rt }).then(function (r) {
      if (!r.json.ok) { toast('Ese código de recuperación ya se usó o venció. Pídelo otra vez en caja.', 'bad'); return false; }
      gotCard(r.json, null);
      toast('¡Listo! Tu tarjeta volvió con todos tus sellos.', 'ok');
      return true;
    }, function () { return false; });
  }

  function start() {
    var rt = params.get('r'), foreign = params.get('v') || params.get('p');
    if (rt || foreign || fromMenu) history.replaceState(null, '', '/club');
    if (fromMenu) try { sessionStorage.setItem('bosco_from_menu', '1'); } catch (e) { /* nada */ }

    /* Con tarjeta guardada se pinta lo último que vimos, pero ya con los premios vigentes: se espera la
       configuración del servidor (es rápida) para que la animación de entrada muestre las casillas que el
       panel tiene hoy. Si la red tarda, a los 1.2 s se pinta con lo guardado y luego se corrige. */
    var cache = readJ(CACHE), saved = readLS(), shown = false;
    var useCache = saved && cache && cache.member && cache.member.code === saved.code && !rt;
    function showCache() {
      if (shown || !useCache || S.me) return;
      shown = true;
      S.me = cache.member; S.cfg = S.cfg || cache.cfg || {}; S.season = S.season !== 'normal' ? S.season : (cache.season || 'normal'); S.lastPoints = cache.member.points;
      screenCard(null, true);
    }
    var cacheT = useCache ? setTimeout(showCache, 1200) : 0;
    boot(!saved).then(function (ready) {
      clearTimeout(cacheT);
      if (!ready) return;
      if (shown && S.me) { S.needPaint = true; }   /* se pintó con lo viejo: repintar con lo vigente */
      showCache();
      if (foreign && !rt) toast(params.get('p') ? 'Ese código lo escanea el barista desde la caja.' : 'Ese QR es una tarjeta del Club: solo lo lee la caja.', 'bad');
      if (rt) return tryRecover(rt).then(function (done) { if (!done && !readLS()) screenJoin(); else if (!done) { S.needPaint = true; load(false); } });
      if (!readLS()) { screenJoin(); return; }
      if (!S.me) S.needPaint = true;
      return load(!!S.me).then(function () { if (S.me) startPoll(15000); else if (readLS() && !$('.join')) offline(); });
    }).catch(function () {
      clearTimeout(cacheT);
      showCache();
      if (!S.me) offline(); else toast('Sin conexión: mostramos tu última tarjeta guardada.', 'bad');
    });
  }

  d.addEventListener('visibilitychange', function () {
    if (d.hidden) return;
    if (S.me) { load(true); startPoll(15000); if (Date.now() - S.tokenAt > 3 * 60000) refreshToken(); }
  });
  setInterval(function () { if (S.me && S.poll && !d.hidden && Date.now() - S.tokenAt > 2.5 * 60000) refreshToken(); }, 30000);
  /* los avisos ya activados se mantienen al día aunque el navegador renueve la suscripción */
  if ('serviceWorker' in navigator && (function () { try { return localStorage.getItem('bosco_push_v1') === '1'; } catch (e) { return false; } })()) {
    swReg().catch(function () { /* sin service worker */ });
  }

  start();
})();
