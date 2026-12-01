/* Bosco · panel de administración
   Edits one JSON document (the same one the menu renders), shows it live in a phone-sized preview and publishes
   it to /api/publish. A draft is kept in this browser until it is published or discarded. */
(function () {
  'use strict';
  var d = document, W = window;
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  var TOKEN_KEY = 'bosco_admin_token', DRAFT_KEY = 'bosco_draft_v2', OPEN_KEY = 'bosco_admin_open';
  var SEASONS = W.BoscoSeasons.list();
  var PRESETS = [
    ['calientes', 'Perrito en taza (dibujo)', 'art/dog-cup.svg'], ['frias', 'Iced latte (foto)', 'img/iced-latte.webp'], ['frappes', 'Granita (foto)', 'img/granita.webp'],
    ['matcha', 'Matcha (fotos)', 'img/matcha.webp'], ['tes', 'Taza y libro (dibujo)', 'art/icon-cupbook.svg'], ['sodas', 'Burbujas (animación)', ''],
    ['alimentos', 'Flatbread y avena (fotos)', 'img/flatbread.webp'], ['panaderia', 'Croissant (foto)', 'img/croissant.webp'], ['roles', 'Rol en plato (foto)', 'img/plate-roll.webp'],
    ['dulces', 'Platos de postre (fotos)', 'img/plate-drizzle.webp'], ['pasteles', 'Perrito pastelero (dibujo)', 'art/icon-dogplate.svg'], ['galletas', 'Bolsitas de galletas (diseño especial)', 'img/totes.webp'],
    ['dogcup', 'Perrito con café (dibujo)', 'art/icon-dogcup.svg'], ['beans', 'Granos de café (dibujo)', 'art/icon-beans.svg'], ['croissant', 'Croissant (dibujo)', 'art/icon-croissant.svg'], ['bag', 'Bolsa de café (dibujo)', 'art/icon-bag.svg']
  ];
  var BUBBLES = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60" fill="none" stroke="#8D4C12" stroke-width="2.5"><circle cx="20" cy="40" r="9"/><circle cx="38" cy="22" r="12"/><circle cx="44" cy="46" r="5"/><circle cx="14" cy="18" r="4"/></svg>');
  var DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var state = { token: null, pub: null, draft: null, undo: [], open: {}, storage: null, pvReady: false, desc: {}, busy: false };

  /* ───────────────────────── utils ───────────────────────── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(p) { return (p || 'x') + '-' + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6); }
  function getPath(o, path) { var ks = path.split('.'); for (var i = 0; i < ks.length; i++) { if (o == null) return undefined; o = o[ks[i]]; } return o; }
  function setPath(o, path, v) {
    var ks = path.split('.');
    for (var i = 0; i < ks.length - 1; i++) {
      var k = ks[i], nk = ks[i + 1];
      if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(nk) ? [] : {};
      o = o[k];
    }
    o[ks[ks.length - 1]] = v;
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  function readLS(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function writeLS(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage off */ } }
  var toastT;
  W.BoscoAdminToast = function (m, k) { toast(m, k); };
  function toast(msg, kind, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; }, ms || 3600);
  }
  function fmtDate(iso) {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)); } catch (e) { return iso; }
  }
  function sameDoc(a, b) {
    if (!a || !b) return false;
    var x = clone(a), y = clone(b);
    delete x.updatedAt; delete y.updatedAt;
    return JSON.stringify(x) === JSON.stringify(y);
  }
  function kindOf(src, declared) {
    if (declared === 'cut' || declared === 'photo') return declared;
    if (!src) return 'photo';
    if (/\.svg(\?|$)/i.test(src)) return 'cut';
    if (/^(img|art)\//.test(src)) return /dog-close|flatbread|ilustracion|interior|vitrina/.test(src) ? 'photo' : 'cut';
    return 'photo';
  }

  /* ───────────────────────── api ───────────────────────── */
  function api(path, opts) {
    opts = opts || {};
    var h = { 'Content-Type': 'application/json' };
    if (state.token) h.Authorization = 'Bearer ' + state.token;
    return fetch(path, { method: opts.method || 'GET', headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; }); });
  }

  /* ───────────────────────── login ───────────────────────── */
  function wordmarkSVG() {
    var wm = W.BOSCO_WM;
    if (!wm) return '<b>bosco</b>';
    return '<svg viewBox="0 0 ' + wm.w + ' ' + wm.h + '" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + wm.fill + '"/></svg>';
  }
  function showLogin(msg) {
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#login-brand').innerHTML = wordmarkSVG();
    var e = $('#login-err');
    e.hidden = !msg;
    if (msg) e.textContent = msg;
    setTimeout(function () { $('#pw').focus(); }, 50);
  }
  $('#pw-eye').addEventListener('click', function () { var p = $('#pw'); p.type = p.type === 'password' ? 'text' : 'password'; });
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#login-btn'), pw = $('#pw').value;
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    api('/api/login', { method: 'POST', body: { password: pw } }).then(function (r) {
      btn.disabled = false;
      btn.textContent = 'Entrar';
      if (r.status === 200 && r.json.token) {
        state.token = r.json.token;
        writeLS(TOKEN_KEY, state.token);
        $('#login-err').hidden = true;
        start();
      } else if (r.status === 401) {
        $('#login-err').textContent = 'Contraseña incorrecta. Inténtalo de nuevo.';
        $('#login-err').hidden = false;
        $('#pw').select();
      } else {
        $('#login-err').textContent = 'No se pudo entrar (' + (r.json.error || r.status) + '). ¿El sitio está desplegado en Vercel?';
        $('#login-err').hidden = false;
      }
    }, function () {
      btn.disabled = false;
      btn.textContent = 'Entrar';
      $('#login-err').textContent = 'No hay conexión con el servidor. Abre el panel desde el sitio publicado.';
      $('#login-err').hidden = false;
    });
  });
  function logout() { state.token = null; writeLS(TOKEN_KEY, null); showLogin(); }

  /* ───────────────────────── load ───────────────────────── */
  function start() {
    leave.allow = false;          /* tras «salir sin publicar» y volver a entrar, el aviso vuelve a cuidar */
    leave.warned = 0;
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#top-logo').innerHTML = wordmarkSVG();
    setStatus('Cargando…', '');
    state.open = readLS(OPEN_KEY) || { season: true, products: true };
    Promise.all([api('/api/status'), api('/api/menu?fresh=1')]).then(function (rs) {
      var st = rs[0].json || {}, mn = rs[1].json || {};
      state.storage = st.storage || 'none';
      if (!mn.data || !mn.data.categories) { toast('No se pudo leer el menú publicado.', 'bad'); return; }
      state.pub = mn.data;
      var dr = readLS(DRAFT_KEY);
      if (dr && dr.data && dr.data.categories && !sameDoc(dr.data, state.pub)) {
        state.draft = dr.data;
        notice('<b>Tienes cambios sin publicar</b> guardados en este navegador (' + fmtDate(dr.savedAt) + '). Sigue editando y publica cuando quieras, o <button class="btn btn--ghost btn--sm" data-act="discard">descártalos</button>.', '');
      } else {
        state.draft = clone(state.pub);
        writeLS(DRAFT_KEY, null);
      }
      if (state.storage === 'none') notice('<b>Falta conectar el almacenamiento.</b> En Vercel: menú lateral <b>Storage</b> → <b>Create Storage</b> → <b>Blob</b> → acceso <b>Public</b>. Luego <b>Deployments</b> → <b>⋯</b> → <b>Redeploy</b>. Hasta entonces los cambios no se pueden publicar. Para ver el detalle, abre <a href="/api/status" target="_blank" rel="noopener">/api/status</a>.', 'bad');
      renderEditor();
      updateTop();
      initPreview();
      armBack();
    }, function () { toast('No se pudo cargar el menú.', 'bad'); });
  }
  function notice(html, kind) {
    var n = $('#notice');
    n.innerHTML = html;
    n.className = 'notice' + (kind ? ' ' + kind : '');
    n.hidden = !html;
  }
  function setStatus(text, cls) {
    var s = $('#top-status');
    s.className = 'top-status' + (cls ? ' ' + cls : '');
    $('#status-t').textContent = text;
  }
  function isDirty() { return !sameDoc(state.draft, state.pub); }
  function updateTop() {
    var dirty = isDirty();
    if (dirty) setStatus('Cambios sin publicar', 'dirty');
    else setStatus('Publicado · ' + (fmtDate(state.pub.updatedAt) || 'menú original'), 'ok');
    $('#publish').disabled = !dirty || state.busy;
    $('#discard').disabled = !dirty;
    $('#undo').disabled = !state.undo.length;
    $('#foot-info').textContent = 'Última publicación: ' + (fmtDate(state.pub.updatedAt) || 'ninguna todavía') + ' · Almacenamiento: ' + ({ blob: 'Vercel Blob', local: 'carpeta local (pruebas)', none: 'no conectado' }[state.storage] || state.storage);
  }
  var saveDraft = debounce(function () {
    if (isDirty()) writeLS(DRAFT_KEY, { base: state.pub.updatedAt, data: state.draft, savedAt: new Date().toISOString() });
    else writeLS(DRAFT_KEY, null);
  }, 400);
  function changed() { updateTop(); saveDraft(); postDraft(); if (leave.warned && Date.now() - leave.warned > 15000) leave.warned = 0; }

  /* ───────────────────────── salir con cambios sin publicar ─────────────────────────
     La primera vez que se intenta salir no se sale: la página baja sola hasta lo que se cambió y avisa que
     esos cambios aún no se publican. Si se intenta otra vez, pregunta «¿Salir sin publicar los cambios?»;
     al aceptar, el borrador se descarta (el menú queda como está publicado) y entonces sí sale.
     Cerrar la pestaña o recargar solo puede mostrar el aviso propio del navegador (no deja cambiar su texto);
     si ahí se elige salir, el borrador también se descarta. */
  var leave = { warned: 0, lastEl: null, allow: false };
  var SEC_OF = { categories: 'products', featured: 'featured', hero: 'hero', brand: 'hero', season: 'season', seasonNote: 'seasonNote',
    perso: 'perso', vitrina: 'vitrina', pet: 'pet', visit: 'visit', hours: 'visit', ribbon: 'ribbon' };
  function clubDirty() { return !!(W.BoscoClubAdmin && W.BoscoClubAdmin.isDirty && W.BoscoClubAdmin.isDirty()); }
  function unsaved() { return !!(state.pub && state.draft) && (isDirty() || clubDirty()); }
  /* la primera ruta donde el borrador difiere de lo publicado (para cuando el cambio vino de otra visita) */
  function firstDiff(a, b, p) {
    if (JSON.stringify(a) === JSON.stringify(b)) return '';
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return p;
    var keys = Object.keys(a).concat(Object.keys(b).filter(function (k) { return !(k in a); }));
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === 'updatedAt') continue;
      var r = firstDiff(a[keys[i]], b[keys[i]], p ? p + '.' + keys[i] : keys[i]);
      if (r) return r;
    }
    return p;
  }
  function byPath(p) {
    for (var parts = p.split('.'); parts.length; parts.pop()) {
      var el = $('[data-path="' + parts.join('.') + '"]', editor) || $('[data-path^="' + parts.join('.') + '."]', editor);
      if (el) return el;
    }
    return null;
  }
  function changeTarget() {
    if (!isDirty() && clubDirty()) return W.BoscoClubAdmin.saveButton();
    if (leave.lastEl && leave.lastEl.isConnected && editor.contains(leave.lastEl)) return leave.lastEl;
    var p = firstDiff(state.draft, state.pub, '');
    return (p && byPath(p)) || $('.sec[data-sec="' + (SEC_OF[(p || '').split('.')[0]] || 'products') + '"]', editor);
  }
  function goToChange() {
    var el = changeTarget();
    if (!el) return;
    for (var n = el; n; n = n.parentElement) if (n.tagName === 'DETAILS' && !n.open) n.open = true;
    setTimeout(function () {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var box = el.closest('.field, .item, .card-ed, .hrow, .sec') || el;
      box.classList.add('leave-here');
      setTimeout(function () { box.classList.remove('leave-here'); }, 3200);
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) setTimeout(function () { try { el.focus({ preventScroll: true }); } catch (e) { /* nada */ } }, 600);
    }, 60);
  }
  function warnLeave() {
    leave.warned = Date.now();
    goToChange();
    toast('Si sales ahora, tus cambios todavía no se publicarán. Toca «Publicar» para que tus clientes los vean.', 'bad', 6500);
  }
  function guardLeave(go) {
    if (!unsaved()) { go(); return; }
    if (!leave.warned) { warnLeave(); return; }
    var el = d.createElement('div');
    el.className = 'leave';
    el.setAttribute('role', 'alertdialog');
    el.innerHTML = '<div class="leave-card"><p class="leave-t">¿Salir sin publicar los cambios?</p>'
      + '<p class="leave-p">Lo que cambiaste se borra y el menú se queda tal como está publicado.</p>'
      + '<button class="btn leave-go" type="button" id="lv-go">Salir sin publicar</button>'
      + '<button class="btn btn--fill" type="button" id="lv-stay">Seguir editando</button></div>';
    d.body.appendChild(el);
    $('#lv-stay', el).focus();
    $('#lv-stay', el).addEventListener('click', function () { el.remove(); goToChange(); });
    $('#lv-go', el).addEventListener('click', function () {
      el.remove();
      state.draft = clone(state.pub);
      state.desc = {};
      state.undo = [];
      writeLS(DRAFT_KEY, null);
      if (clubDirty()) W.BoscoClubAdmin.revert();
      lastFocusPath = null;
      renderEditor();
      notice('', '');
      changed();
      leave.warned = 0;
      leave.allow = true;
      go();
    });
  }
  $('#editor').addEventListener('input', function (e) { leave.lastEl = e.target; }, true);
  $('#editor').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-act],[data-path],[data-a]'); if (b) leave.lastEl = b; }, true);
  W.addEventListener('beforeunload', function (e) {
    if (leave.allow || !unsaved()) return;
    if (!leave.warned) warnLeave();
    e.preventDefault();
    e.returnValue = '';
  });
  W.addEventListener('pagehide', function () {
    if (!leave.allow && unsaved()) writeLS(DRAFT_KEY, null);   /* eligió salir en el aviso del navegador */
  });
  /* el botón «atrás» del navegador o del celular: una entrada extra en el historial lo detiene */
  function armBack() { try { if (!history.state || !history.state.boscoGuard) history.pushState({ boscoGuard: 1 }, '', location.href); } catch (e) { /* nada */ } }
  W.addEventListener('popstate', function () {
    if (leave.allow || !unsaved()) { leave.allow = true; history.back(); return; }
    armBack();
    guardLeave(function () {
      history.go(-2);
      setTimeout(function () { location.href = './'; }, 600);   /* si el panel se abrió directo, al menú */
    });
  });

  /* ───────────────────────── editor: field helpers ───────────────────────── */
  function inp(path, val, ph, extra) { return '<input class="in" data-path="' + path + '" value="' + esc(val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '>'; }
  function field(label, inner, help) { return '<label class="field"><span>' + label + '</span>' + inner + (help ? '<span class="help" style="text-transform:none;letter-spacing:0;font-weight:400">' + help + '</span>' : '') + '</label>'; }
  function price(path, val, ph) { return '<span class="price"><input class="in" inputmode="decimal" data-path="' + path + '" data-type="num" value="' + esc(val === null || val === undefined ? '' : val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' aria-label="Precio"></span>'; }
  function txt(path, val, ph, rows) { return '<textarea class="in" data-path="' + path + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (rows ? ' rows="' + rows + '"' : '') + '>' + esc(val) + '</textarea>'; }
  function sel(path, val, options) {
    return '<select data-path="' + path + '">' + options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function tog(path, val, label, inv) {
    return '<label class="toggle"><input type="checkbox" data-path="' + path + '" data-type="' + (inv ? 'boolinv' : 'bool') + '"' + ((inv ? !val : !!val) ? ' checked' : '') + '><i></i><span>' + label + '</span></label>';
  }
  function imgpick(path, kindPath, val, kind, o) {
    o = o || {};
    var k = kindOf(val, kind), has = !!val;
    var btn = '<button type="button" class="imgbtn' + (has ? ' has' : '') + (has && k === 'cut' ? ' is-cut' : '') + (o.small ? ' imgbtn--sm' : '') + (o.wide ? ' imgbtn--wide' : '') + '" data-act="img" data-path="' + path + '"' + (kindPath ? ' data-kind="' + kindPath + '"' : '') + (o.removable ? ' data-removable="1"' : '') + ' title="' + esc(o.title || 'Cambiar imagen') + '">' + (has ? '<img src="' + esc(val) + '" alt="">' : (o.small ? '+' : 'Subir<br>foto')) + '</button>';
    if (o.small) return btn;
    var acts = '<span class="acts"><button type="button" class="btn btn--ghost btn--sm" data-act="img" data-path="' + path + '"' + (kindPath ? ' data-kind="' + kindPath + '"' : '') + '>' + (has ? 'Cambiar' : 'Subir foto') + '</button>'
      + (has && o.removable ? '<button type="button" class="btn btn--ghost btn--sm" data-act="imgclear" data-path="' + path + '"' + (kindPath ? ' data-kind="' + kindPath + '"' : '') + '>Quitar</button>' : '') + '</span>';
    return '<div class="imgpick">' + btn + '<div>' + (o.label ? '<div class="lbl" style="margin-bottom:6px">' + o.label + '</div>' : '') + acts + (o.help ? '<div class="help" style="margin-top:6px">' + o.help + '</div>' : '') + '</div></div>';
  }
  function secWrap(id, title, desc, body, icon) {
    var open = state.open[id] !== false && (state.open[id] || id === 'season' || id === 'products');
    return '<details class="sec" data-sec="' + id + '"' + (open ? ' open' : '') + '><summary>' + (icon ? '<span class="sec-ico">' + icon + '</span>' : '') + '<span><span class="sec-t">' + title + '</span>' + (desc ? '<br><span class="sec-d">' + desc + '</span>' : '') + '</span></summary><div class="sec-body">' + body + '</div></details>';
  }

  /* ───────────────────────── editor: sections ───────────────────────── */
  var I = W.BoscoSeasons.icons;
  function secSeason() {
    var cur = state.draft.season || 'normal';
    return secWrap('season', 'Decoración de temporada', 'Navidad, primavera, Halloween… Un clic cambia los adornos de todo el menú.',
      '<div class="seasons">' + SEASONS.map(function (s) { return '<button type="button" class="season-opt' + (s.id === cur ? ' on' : '') + '" data-act="season" data-id="' + s.id + '"><span class="ico">' + s.icon + '</span>' + esc(s.name) + '<small>' + esc(s.desc) + '</small></button>'; }).join('') + '</div>'
      + '<p class="help">La temporada se aplica a todos los celulares cuando publiques. El texto de la cinta y el aviso de bebidas de temporada se editan abajo.</p>');
  }
  function catThumb(c) {
    var a = c.art || {};
    if (a.img) return a.img;
    var p = PRESETS.filter(function (x) { return x[0] === a.preset; })[0];
    if (p && !p[2]) return BUBBLES;
    return p ? p[2] : 'art/icon-dogplate.svg';
  }
  function itemHTML(c, ci, it, ii, two) {
    var base = 'categories.' + ci + '.items.' + ii;
    var showD = !!it.d || state.desc[it.id];
    return '<div class="item' + (two ? ' two' : '') + (it.hidden ? ' hidden-it' : '') + '" data-item="' + esc(it.id) + '" data-ci="' + ci + '" data-ii="' + ii + '">'
      + '<span class="handle" draggable="true" title="Arrastra para reordenar">⋮⋮</span>'
      + imgpick(base + '.img', base + '.imgKind', it.img, it.imgKind, { small: true, removable: true, title: it.img ? 'Cambiar o quitar la foto' : 'Agregar una foto del producto' })
      + '<div class="name">' + inp(base + '.n', it.n, 'Nombre del producto', ' aria-label="Nombre"')
      + (showD ? txt(base + '.d', it.d, 'Descripción corta (opcional)', 1) : '<button type="button" class="dlink" data-act="addDesc" data-id="' + esc(it.id) + '">+ agregar descripción</button>') + '</div>'
      + '<div class="prices">' + price(base + '.p.0', it.p && it.p[0], two ? c.sizes[0] : 'Precio') + (two ? price(base + '.p.1', it.p && it.p[1], c.sizes[1]) : '') + '</div>'
      + '<label class="toggle tog" title="' + (it.hidden ? 'Oculto en el menú' : 'Visible en el menú') + '"><input type="checkbox" data-path="' + base + '.hidden" data-type="boolinv"' + (it.hidden ? '' : ' checked') + ' aria-label="Mostrar en el menú"><i></i></label>'
      + '<button type="button" class="ibtn ibtn--sm del" data-act="itemMenu" data-ci="' + ci + '" data-ii="' + ii + '" aria-label="Más opciones">⋯</button></div>';
  }
  function catHTML(c, ci) {
    var base = 'categories.' + ci, sizes = (c.sizes || []).filter(function (s) { return String(s || '').trim(); }), two = sizes.length === 2;
    var a = c.art || {}, open = !!state.open['cat:' + c.id];
    var items = (c.items || []).map(function (it, ii) { return itemHTML(c, ci, it, ii, two); }).join('');
    return '<details class="cat" data-cat="' + esc(c.id) + '"' + (open ? ' open' : '') + '><summary>'
      + '<span class="cat-thumb"><img src="' + esc(catThumb(c)) + '" alt=""></span><span class="cat-name">' + esc(c.name || 'Sin nombre') + '</span><span class="cat-n">' + c.items.length + (c.items.length === 1 ? ' producto' : ' productos') + (c.items.some(function (x) { return x.hidden; }) ? ' · ' + c.items.filter(function (x) { return x.hidden; }).length + ' oculto(s)' : '') + '</span>'
      + '<span class="cat-tools"><button type="button" class="ibtn ibtn--sm" data-act="moveCat" data-i="' + ci + '" data-dir="-1" title="Subir" aria-label="Subir categoría">↑</button><button type="button" class="ibtn ibtn--sm" data-act="moveCat" data-i="' + ci + '" data-dir="1" title="Bajar" aria-label="Bajar categoría">↓</button></span></summary>'
      + '<div class="cat-body">'
      + '<div class="row row--3">' + field('Nombre de la categoría', inp(base + '.name', c.name, 'Ej. Bebidas calientes')) + field('Nombre corto', inp(base + '.chip', c.chip, 'Ej. Calientes'), 'El que sale en la barra de arriba del menú.') + field('¿En qué parte del menú va?', sel(base + '.group', c.group || 'bebidas', [['bebidas', 'Con las bebidas (arriba)'], ['alimentos', 'Con alimentos y postres (abajo)']])) + '</div>'
      + '<h4>Productos</h4>'
      + (two ? '<div class="cols"><span class="c1">' + esc(sizes[0]) + '</span><span class="c2">' + esc(sizes[1]) + '</span></div>' : '')
      + '<div class="items" data-ci="' + ci + '">' + (items || '<div class="empty-cat">Todavía no hay productos en esta categoría.</div>') + '</div>'
      + '<p class="help" style="margin-top:-6px">El interruptor verde muestra u oculta el producto (por ejemplo, si se acabó). Con <b>⋯</b> lo mueves de lugar, lo cambias de categoría o lo eliminas.</p>'
      + '<button type="button" class="btn btn--sm item-add" data-act="addItem" data-ci="' + ci + '">+ Agregar producto</button>'
      + '<h4>Imagen de la categoría</h4>'
      + '<div class="imgpick"><button type="button" class="imgbtn has' + (kindOf(catThumb(c), a.kind) === 'cut' ? ' is-cut' : '') + '" data-act="img" data-path="' + base + '.art.img" data-kind="' + base + '.art.kind" title="Subir una foto"><img src="' + esc(catThumb(c)) + '" alt=""></button>'
      + '<div style="display:grid;gap:8px;flex:1;min-width:0"><label class="field"><span>Dibujo o foto de la casa</span>' + sel(base + '.art.preset', a.preset || 'pasteles', PRESETS.map(function (p) { return [p[0], p[1]]; })) + '</label>'
      + '<span class="acts"><button type="button" class="btn btn--ghost btn--sm" data-act="img" data-path="' + base + '.art.img" data-kind="' + base + '.art.kind">Subir mi propia foto</button>' + (a.img ? '<button type="button" class="btn btn--ghost btn--sm" data-act="imgclear" data-path="' + base + '.art.img" data-kind="' + base + '.art.kind">Quitar mi foto y usar el dibujo</button>' : '') + '</span>'
      + '<div class="help">Una foto normal aparece en un arco; un PNG sin fondo flota como las fotos originales.</div></div></div>'
      + '<h4>Imágenes dentro de la sección</h4>'
      + '<div class="picslist">' + (c.pics || []).map(function (p) {
        return '<button type="button" class="picthumb" data-act="picEdit" data-cat="' + esc(c.id) + '" data-pic="' + esc(p.id) + '" title="Mover, agrandar o girar"><span class="pt-img"><img src="' + esc(p.src) + '" alt=""></span>'
          + '<span class="pt-t">' + (p.mode === 'free' ? 'Libre' : 'Con espacio') + ' · ' + (p.layer === 'back' ? 'atrás' : 'enfrente') + '</span><span class="pt-go">Editar</span></button>';
      }).join('')
      + ((c.pics || []).length < 12 ? '<button type="button" class="picthumb picthumb--add" data-act="picAdd" data-ci="' + ci + '"><span class="pt-img">+</span><span class="pt-t">Agregar imagen</span></button>' : '') + '</div>'
      + '<p class="help">Fotos o dibujos que acomodas como en Canva: los mueves con el dedo o el mouse, los agrandas y los giras. <b>Con espacio</b> abre un hueco entre los productos; <b>Libre</b> la deja encima o detrás del texto sin mover nada.</p>'
      + colorPick(base, c, 'Color de fondo de la sección', '', 'el papel crema del menú')
      + more('cat:' + c.id,
        '<div class="row row--3">' + field('Tamaño 1', inp(base + '.sizes.0', (c.sizes || [])[0] || '', 'Ej. 12 oz')) + field('Tamaño 2', inp(base + '.sizes.1', (c.sizes || [])[1] || '', 'Ej. 16 oz')) + '<div class="help" style="align-self:end;padding-bottom:10px">Con dos tamaños, cada producto lleva dos precios. Déjalos vacíos si no aplica.</div></div>'
        + '<div class="row row--2">' + field('Nota al final de la lista', inp(base + '.extra.n', (c.extra && c.extra.n) || '', 'Ej. Agrega foam a tu bebida')) + field('Costo de esa nota', price(base + '.extra.p', c.extra ? c.extra.p : null, '15')) + '</div>',
        'Más opciones: tamaños (12 oz / 16 oz) y nota al final' + (two || (c.extra && c.extra.n) ? ' · <b>en uso</b>' : ''))
      + '<div class="danger-zone"><button type="button" class="btn btn--danger btn--sm" data-act="delCat" data-i="' + ci + '">Eliminar la categoría «' + esc(c.name || 'sin nombre') + '» y sus productos</button></div>'
      + '</div></details>';
  }
  function secProducts() {
    var cats = state.draft.categories.map(catHTML).join('');
    return secWrap('products', 'Productos y precios', 'Toca una categoría para abrirla. Ahí cambias nombres, precios y fotos, y agregas, ocultas o quitas productos.',
      '<div class="cats">' + cats + '</div><div><button type="button" class="btn btn--sm" data-act="addCat">+ Agregar categoría</button></div>');
  }
  function linkOptions() {
    var o = [['', 'Sin botón']];
    if (state.draft.perso && state.draft.perso.show) o.push(['personaliza', 'Personaliza tu bebida']);
    state.draft.categories.forEach(function (c) { o.push(['cat-' + c.id, c.name]); });
    return o;
  }
  /* «Más opciones»: lo que casi nunca se toca queda plegado (recuerda si lo dejaste abierto) */
  function more(key, body, label) {
    return '<details class="more" data-more="' + esc(key) + '"' + (state.open['more:' + key] ? ' open' : '') + '><summary>' + (label || 'Más opciones') + '</summary><div class="more-body">' + body + '</div></details>';
  }
  /* segmentos: botones grandes en lugar de una lista desplegable (para opciones de 2 a 4) */
  function seg(path, val, options) {
    return '<span class="seg" role="radiogroup">' + options.map(function (o) {
      var on = String(o[0]) === String(val);
      return '<button type="button" class="seg-b' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-act="seg" data-path="' + path + '" data-v="' + esc(o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</span>';
  }
  /* color de fondo de un apartado: «Como siempre» + colores de la marca + cualquier otro; la letra se acomoda sola */
  var SEC_BG = [['#F6F3EC', 'Crema (papel)'], ['#EDE6D9', 'Crema oscuro'], ['#EBD6CF', 'Rosa'], ['#F1D9BF', 'Durazno'], ['#9FC6CB', 'Azul cielo'], ['#A8BF8E', 'Verde salvia'],
    ['#E9962E', 'Mostaza'], ['#8D4C12', 'Caramelo'], ['#B3343F', 'Rojo'], ['#7A2630', 'Vino (rojizo)'], ['#442B31', 'Ciruela'], ['#2E0508', 'Vino oscuro'], ['#4C7A50', 'Verde pino'], ['#2D0303', 'Casi negro']];
  function colorPick(base, o, label, defBg, defName) {
    o = o || {};
    var cur = String(o.bg || '').toLowerCase();
    var sw = '<button type="button" class="swatch swatch--auto' + (cur ? '' : ' on') + '" data-act="bgPreset" data-path="' + base + '.bg" data-v="" title="Sin cambiar: ' + esc(defName || 'el de siempre') + '">'
      + '<i style="background:' + (defBg || 'var(--paper)') + '"></i>Como siempre</button>'
      + SEC_BG.map(function (p) {
        return '<button type="button" class="swatch' + (cur === p[0].toLowerCase() ? ' on' : '') + '" data-act="bgPreset" data-path="' + base + '.bg" data-v="' + p[0] + '" style="background:' + p[0] + '" title="' + esc(p[1]) + '" aria-label="' + esc(p[1]) + '"></button>';
      }).join('')
      + '<label class="swatch swatch--pick" title="Elegir otro color"><input type="color" data-path="' + base + '.bg" value="' + esc(cur || defBg || '#f6f3ec') + '" aria-label="Elegir otro color"><span>Otro</span></label>';
    return '<div class="field colorpick"><span>' + (label || 'Color de fondo') + '</span><span class="swatches">' + sw + '</span>'
      + '<span class="fgrow">Letra: ' + seg(base + '.fg', o.fg || '', [['', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']]) + '</span></div>';
  }
  /* la tarjeta tal cual se ve en el menú, en chiquito */
  function cardPreviewDoc(c) {
    var html = W.BoscoCards ? W.BoscoCards.cardHTML(c, 0) : '';
    return '<!doctype html><html lang="es" data-season="' + esc(state.draft.season || 'normal') + '"><head><meta charset="utf-8"><link rel="stylesheet" href="css/menu.css"><link rel="stylesheet" href="css/seasons.css">'
      + '<style>html,body{margin:0;background:transparent;overflow:hidden}.cons-track{padding:' + (c.layout === 'poster' ? '0' : '52px') + ' 0 0;overflow:visible;display:block}.card{width:300px;max-width:none}.card-link{pointer-events:none}</style>'
      + '</head><body><div class="cons-track" id="t">' + html + '</div></body></html>';
  }
  var previewT = {};
  function refreshCardPreview(k) {
    clearTimeout(previewT[k]);
    previewT[k] = setTimeout(function () {
      var c = state.draft.featured && state.draft.featured.cards[k];
      var fr = $('.card-ed[data-k="' + k + '"] .card-pv iframe');
      if (!c || !fr) return;
      try {
        var t = fr.contentDocument && fr.contentDocument.getElementById('t');
        if (t && (c.layout === 'poster') === !!$('.card--poster', t)) {
          fr.contentDocument.documentElement.setAttribute('data-season', state.draft.season || 'normal');
          t.innerHTML = W.BoscoCards.cardHTML(c, 0);
          return;
        }
      } catch (e) { /* abajo se recarga entera */ }
      fr.srcdoc = cardPreviewDoc(c);
    }, 180);
  }
  function posterDefaults(c) {
    var D = (W.BoscoCards && W.BoscoCards.posterDefaults) || { bg: '#2E0508', font: 'script', size: 'm', pos: 'tl', imgPos: 'bc' };
    c.layout = 'poster';
    ['bg', 'font', 'size', 'pos', 'imgPos'].forEach(function (k) { if (!c[k]) c[k] = D[k]; });
    if (c.legal == null) c.legal = '';
    return c;
  }
  var POS_TXT = [['tl', 'Arriba a la izquierda'], ['tc', 'Arriba al centro'], ['ml', 'En medio, a la izquierda']];
  var POS_IMG = [['bc', 'Abajo al centro'], ['br', 'Abajo a la derecha'], ['r', 'A la derecha'], ['big', 'Grande (toda la parte de abajo)']];
  function cardEditor(c, k) {
    var b = 'featured.cards.' + k, poster = c.layout === 'poster';
    var head = '<div class="card-ed-h"><b>' + esc(String(c.title || 'Tarjeta ' + (k + 1)).replace(/\n/g, ' ')) + '</b>'
      + '<button type="button" class="ibtn ibtn--sm" data-act="moveCard" data-i="' + k + '" data-dir="-1" title="Mover antes" aria-label="Mover antes">←</button><button type="button" class="ibtn ibtn--sm" data-act="moveCard" data-i="' + k + '" data-dir="1" title="Mover después" aria-label="Mover después">→</button>'
      + '<button type="button" class="btn btn--danger btn--sm" data-act="delCard" data-i="' + k + '">Eliminar tarjeta</button></div>';
    var layout = field('Diseño de la tarjeta', seg(b + '.layout', poster ? 'poster' : '', [['', 'Clásica'], ['poster', 'Póster']]),
      poster ? 'Fondo de color, título en letra elegante y la foto grande, como los anuncios de temporada.' : 'Foto o dibujo flotando arriba y el título con la letra del menú.');
    var extras = '<div class="row row--3">' + field('Precio (opcional)', inp(b + '.price', c.price, 'Ej. desde $65')) + field('Botón lleva a', sel(b + '.link', c.link || '', linkOptions())) + field('Texto del botón', inp(b + '.linkText', c.linkText, 'Ej. Ver panadería')) + '</div>'
      + '<div class="row row--2">' + field('Etiqueta arriba del título', inp(b + '.tag', c.tag, 'Ej. Nuevo'), 'Un globito con una palabra. Déjalo vacío si no lo quieres.') + field('Nota pequeña', inp(b + '.note', c.note, 'Ej. Pregunta disponibilidad en barra.')) + '</div>';
    var body;
    if (poster) {
      var bg = c.bg || W.BoscoCards.posterDefaults.bg;
      var sw = (W.BoscoCards ? W.BoscoCards.posterBG : []).map(function (p) {
        return '<button type="button" class="swatch' + (String(bg).toLowerCase() === p[0].toLowerCase() ? ' on' : '') + '" data-act="bgPreset" data-path="' + b + '.bg" data-v="' + p[0] + '" style="background:' + p[0] + '" title="' + esc(p[1]) + '" aria-label="' + esc(p[1]) + '"></button>';
      }).join('');
      body = field('Título', txt(b + '.title', c.title, 'Ej. Tiramisu\nLatte', 2), 'Para partirlo en dos renglones, presiona Enter donde quieras el corte.')
        + field('Texto debajo del título', inp(b + '.text', c.text, 'Ej. Latte con crema, cacao y galleta soletilla.'), 'Sale en mayúsculas, cortito, como en los anuncios.')
        + imgpick(b + '.img', b + '.imgKind', c.img, c.imgKind, { label: 'Foto del producto', removable: true, help: 'Lo mejor es un PNG sin fondo (la bebida recortada): flota sobre el color. Una foto normal sale con esquinas redondas.' })
        + '<div class="field"><span>Color de fondo</span><span class="swatches">' + sw + '<label class="swatch swatch--pick" title="Elegir otro color"><input type="color" data-path="' + b + '.bg" value="' + esc(bg) + '" aria-label="Elegir otro color"><span>Otro</span></label></span></div>'
        + '<div class="row row--2">' + field('Letra del título', seg(b + '.font', c.font || 'script', [['script', '<span style="font:400 20px/1 \'Pinyon Script\',cursive">Elegante</span>'], ['display', '<span style="font:700 19px/1 var(--f-display);text-transform:uppercase">Como el menú</span>']]))
        + field('Tamaño del título', seg(b + '.size', c.size || 'm', [['s', 'Chico'], ['m', 'Mediano'], ['l', 'Grande']])) + '</div>'
        + '<div class="row row--2">' + field('¿Dónde va el texto?', sel(b + '.pos', c.pos || 'tl', POS_TXT)) + field('¿Dónde va la foto?', sel(b + '.imgPos', c.imgPos || 'bc', POS_IMG)) + '</div>'
        + field('Leyenda chiquita al pie (opcional)', inp(b + '.legal', c.legal, 'Ej. Imágenes con fines ilustrativos. Sujeto a disponibilidad.'))
        + more('card:' + c.id, extras, 'Más opciones: precio, botón, etiqueta');
    } else {
      body = '<div class="row row--2">' + field('Título', inp(b + '.title', c.title, 'Ej. Croissants y roles')) + field('Color de la tarjeta', sel(b + '.style', c.style || 'paper', [['paper', 'Crema'], ['plum', 'Ciruela (oscuro)'], ['blush', 'Rosa'], ['wine', 'Vino']])) + '</div>'
        + field('Texto', inp(b + '.text', c.text, 'Una línea que antoje'))
        + imgpick(b + '.img', b + '.imgKind', c.img, c.imgKind, { label: 'Imagen', removable: true })
        + more('card:' + c.id, extras + imgpick(b + '.img2', b + '.img2Kind', c.img2, c.img2Kind, { label: 'Segunda imagen (opcional)', removable: true, help: 'Con dos imágenes se muestran juntas, como el pan de muerto.' }), 'Más opciones: precio, botón, etiqueta, segunda imagen');
    }
    return '<div class="card-ed" data-card="' + esc(c.id) + '" data-k="' + k + '">' + head
      + '<div class="card-ed-grid"><div class="card-pv' + (poster ? ' is-poster' : '') + '" aria-hidden="true"><iframe tabindex="-1" title="Vista previa de la tarjeta" srcdoc="' + esc(cardPreviewDoc(c)) + '"></iframe><span>Así se verá</span></div>'
      + '<div class="card-ed-f">' + layout + body + '</div></div></div>';
  }
  function secFeatured() {
    var f = state.draft.featured || { cards: [] };
    var cards = (f.cards || []).map(cardEditor).join('');
    return secWrap('featured', 'Los consentidos', 'Las tarjetas grandes que se deslizan al inicio del menú (promociones, temporada, lo más rico).',
      '<div class="hint-row">' + tog('featured.show', f.show, 'Mostrar esta sección en el menú') + field('Título de la sección', inp('featured.title', f.title || 'Los consentidos')) + '</div>'
      + colorPick('featured', f, 'Color de fondo detrás de las tarjetas', '', 'el papel crema del menú')
      + '<div style="display:grid;gap:14px">' + (cards || '<div class="empty-cat">Todavía no hay tarjetas. Agrega una.</div>') + '</div>'
      + ((f.cards || []).length < 6 ? '<div class="hint-row"><button type="button" class="btn btn--sm" data-act="addCard">+ Agregar tarjeta clásica</button><button type="button" class="btn btn--sm btn--wine" data-act="addCard" data-layout="poster">+ Agregar tarjeta póster</button><span class="help">Caben hasta 6.</span></div>' : '<p class="help">Ya tienes 6 tarjetas, el máximo. Elimina una para agregar otra.</p>'));
  }
  function secHero() {
    var b = state.draft.brand, h = state.draft.hero;
    return secWrap('hero', 'Portada', 'Lo primero que se ve: la frase bajo el logo y las fotos que flotan.',
      field('Frase bajo el logo', inp('brand.tagline', b.tagline, 'coffee, people & good times'))
      + '<div class="row row--3">' + imgpick('hero.togo', 'hero.togoKind', h.togo, h.togoKind, { label: 'Vaso (arriba)' }) + imgpick('hero.croissant', 'hero.croissantKind', h.croissant, h.croissantKind, { label: 'Izquierda (croissant)' }) + imgpick('hero.cup', 'hero.cupKind', h.cup, h.cupKind, { label: 'Derecha (taza)' }) + '</div>'
      + '<p class="help">Las fotos sin fondo (PNG transparente) flotan como las originales; una foto normal se muestra en un círculo.</p>'
      + '<div class="row row--2">' + field('Frase del pie de página', inp('brand.footLine', b.footLine, 'Good days start here')) + field('Nota de precios', inp('brand.priceNote', b.priceNote, 'Precios en pesos mexicanos (MXN).')) + '</div>');
  }
  function secNote() {
    var s = state.draft.seasonNote || {};
    return secWrap('seasonNote', 'Aviso de bebidas de temporada', 'El recuadro rosa con el perrito, antes de las bebidas.',
      '<div class="hint-row">' + tog('seasonNote.show', s.show, 'Mostrar el aviso') + '</div>' + field('Texto', inp('seasonNote.text', s.text, 'Pregunta por nuestras bebidas de temporada'))
      + colorPick('seasonNote', s, 'Color del recuadro', '#EBD6CF', 'rosa (cambia con la temporada)'));
  }
  function secPerso() {
    var p = state.draft.perso || {};
    return secWrap('perso', 'Personaliza tu bebida', 'La banda de color de la bebida con imagen impresa.',
      '<div class="hint-row">' + tog('perso.show', p.show, 'Mostrar esta sección') + '</div>'
      + colorPick('perso', p, 'Color de fondo de la banda', '#7A2630', 'vino rojizo')
      + '<div class="row row--2">' + field('Título', inp('perso.title', p.title, 'Personaliza tu bebida')) + field('Precio extra (sello)', inp('perso.price', p.price, '+$20')) + '</div>'
      + field('Texto principal', inp('perso.lead', p.lead, 'Envía tu imagen y disfruta…'))
      + '<div class="row row--2">' + imgpick('perso.polaroid', '', p.polaroid, 'photo', { label: 'Imagen del marquito' }) + imgpick('perso.cup', 'perso.cupKind', p.cup, p.cupKind, { label: 'La taza' }) + '</div>'
      + more('perso', '<div class="row row--2">' + field('Nota en negritas', inp('perso.note', p.note, 'Costo extra +$20, en productos seleccionados.')) + field('Nota secundaria', inp('perso.note2', p.note2, 'Pregunta en barra cómo enviar tu imagen.')) + '</div>'
        + field('Texto bajo el marquito', inp('perso.polaroidCaption', p.polaroidCaption, 'tu imagen')), 'Más opciones: notas y texto del marquito'));
  }
  function secVitrina() {
    var v = state.draft.vitrina || {};
    var opts = state.draft.categories.map(function (c) { return [c.id, c.name]; });
    return secWrap('vitrina', 'Video de la vitrina', 'El video corto de la panadería.',
      '<div class="hint-row">' + tog('vitrina.show', v.show, 'Mostrar el video') + '</div>'
      + '<div class="row row--2">' + field('Pie del video', inp('vitrina.caption', v.caption, 'Nuestra vitrina')) + field('Aparece después de', sel('vitrina.after', v.after || 'panaderia', opts)) + '</div>');
  }
  function secPet() {
    var p = state.draft.pet || {};
    return secWrap('pet', 'Pet friendly', 'La franja con el perrito.',
      '<div class="hint-row">' + tog('pet.show', p.show, 'Mostrar esta sección') + '</div>'
      + '<div class="row row--2">' + field('Título', inp('pet.title', p.title, 'Pet friendly')) + field('Texto', inp('pet.text', p.text, 'Tu mejor amigo también es bienvenido.')) + '</div>'
      + imgpick('pet.img', 'pet.imgKind', p.img, p.imgKind, { label: 'Foto del perrito', help: 'Sin fondo se ve completo como ahora; con fondo aparece en un círculo.' })
      + colorPick('pet', p, 'Color de fondo de la franja', '#EDE6D9', 'crema oscuro'));
  }
  function secVisit() {
    var b = state.draft.brand, v = state.draft.visit || {}, hours = state.draft.hours || [];
    var gal = (v.gallery || []).map(function (src, k) { return '<div class="gal">' + imgpick('visit.gallery.' + k, '', src, 'photo', { small: true, title: 'Cambiar foto' }).replace('imgbtn--sm', '') + '<button type="button" class="ibtn ibtn--sm ibtn--danger rm" data-act="rmGallery" data-i="' + k + '" aria-label="Quitar foto">×</button></div>'; }).join('');
    var order = [1, 2, 3, 4, 5, 6, 0];
    var rows = order.map(function (i) {
      var h = hours[i] || {};
      var pad = function (t) { var m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? (m[1].length === 1 ? '0' + m[1] : m[1]) + ':' + m[2] : ''; };
      return '<div class="hrow' + (h.closed ? ' closed' : '') + '"><span class="d">' + DAYS[i] + '</span><input class="in" type="time" data-path="hours.' + i + '.open" value="' + pad(h.open) + '" aria-label="Abre"><input class="in" type="time" data-path="hours.' + i + '.close" value="' + pad(h.close) + '" aria-label="Cierra"><label class="toggle" title="Cerrado ese día"><input type="checkbox" data-path="hours.' + i + '.closed" data-type="bool"' + (h.closed ? ' checked' : '') + '><i></i><span class="small">Cerrado</span></label></div>';
    }).join('');
    return secWrap('visit', 'Visítanos y horario', 'Dirección, Instagram, fotos del local y horario (el menú muestra abierto/cerrado solo).',
      field('Dirección', inp('brand.address', b.address, 'Calle, número, colonia, ciudad'))
      + '<div class="row row--2">' + field('Búsqueda para Google Maps', inp('brand.mapsQuery', b.mapsQuery, 'Nombre y dirección como en Google Maps')) + field('Instagram (usuario)', inp('brand.instagram', b.instagram, 'boscosocialhub')) + '</div>'
      + '<div class="lbl">Fotos del local</div><div class="gallery">' + gal + ((v.gallery || []).length < 6 ? '<button type="button" class="imgbtn" data-act="addGallery" style="width:96px;height:96px;border-radius:22px 22px 12px 12px">+ Agregar<br>foto</button>' : '') + '</div>'
      + '<div class="lbl">Horario</div><div class="hours">' + rows + '</div><p class="help">Horario de Pachuca. El menú calcula “abierto ahora / abrimos mañana” con estos datos.</p>'
      + colorPick('visit', v, 'Color de fondo de «Visítanos»', '', 'el papel crema del menú'));
  }
  function secRibbon() {
    var r = state.draft.ribbon || [];
    return secWrap('ribbon', 'Cinta de frases', 'La cinta color vino que se mueve debajo de los consentidos. Escribe una frase por renglón.',
      txt('ribbon', r.join('\n'), 'Coffee, please\nGood days start here', 5).replace('data-path="ribbon"', 'data-path="ribbon" data-type="lines"')
      + colorPick('ribbonStyle', state.draft.ribbonStyle, 'Color de la cinta', '#7A2630', 'vino (cambia con la temporada)'));
  }
  /* cómo se usa el panel, en tres pasos; y títulos que agrupan las secciones por lo que cambian */
  function guide() {
    return '<div class="guide"><b>Cómo se usa:</b>'
      + '<span><i>1</i> Abre una sección y cambia lo que quieras.</span>'
      + '<span><i>2</i> Mira cómo queda en «Vista previa».</span>'
      + '<span><i>3</i> Toca <b>Publicar</b> para que tus clientes lo vean. Mientras no publiques, nadie ve los cambios.</span></div>';
  }
  function group(t, d2) { return '<h3 class="ed-group">' + t + (d2 ? '<small>' + d2 + '</small>' : '') + '</h3>'; }
  function renderEditor() {
    var y = W.pageYOffset;
    $('#editor').innerHTML = guide()
      + group('Lo que más cambias', 'Precios, productos y las tarjetas de inicio.') + secProducts() + secFeatured()
      + group('Cómo se ve el menú', 'Decoración, portada y avisos.') + secSeason() + secHero() + secRibbon() + secNote()
      + group('Secciones especiales', 'Se pueden mostrar u ocultar.') + secPerso() + secVitrina() + secPet()
      + group('Datos de la cafetería', 'Dirección, redes y horario.') + secVisit()
      + (W.BoscoClubAdmin ? group('Club Bosco', 'La tarjeta de sellos. Se guarda aparte, con su propio botón.') : '');
    /* el Club trae su propio nodo y sus propios datos: se vuelve a colgar sin perder lo cargado */
    if (W.BoscoClubAdmin) W.BoscoClubAdmin.attach($('#editor'));
    W.scrollTo(0, y);
  }
  function renderSec(id) {
    var el = $('.sec[data-sec="' + id + '"]');
    if (!el) return renderEditor();
    var map = { season: secSeason, products: secProducts, featured: secFeatured, hero: secHero, seasonNote: secNote, perso: secPerso, vitrina: secVitrina, pet: secPet, visit: secVisit, ribbon: secRibbon };
    var t = d.createElement('div');
    t.innerHTML = map[id]();
    el.replaceWith(t.firstChild);
  }

  /* ───────────────────────── editor: events ───────────────────────── */
  var editor = $('#editor');
  var lastFocusPath = null;
  editor.addEventListener('focusin', function (e) {
    var p = e.target.getAttribute && e.target.getAttribute('data-path');
    if (p && p !== lastFocusPath) { pushUndo(); lastFocusPath = p; }
  });
  editor.addEventListener('input', function (e) { onField(e.target); });
  editor.addEventListener('change', function (e) {
    var t = e.target;
    if (t.type === 'checkbox' || t.tagName === 'SELECT' || t.type === 'time') onField(t, true);
  });
  editor.addEventListener('toggle', function (e) {
    var t = e.target;
    if (t.classList.contains('sec')) state.open[t.getAttribute('data-sec')] = t.open;
    else if (t.classList.contains('cat')) state.open['cat:' + t.getAttribute('data-cat')] = t.open;
    else if (t.classList.contains('more')) state.open['more:' + t.getAttribute('data-more')] = t.open;
    writeLS(OPEN_KEY, state.open);
  }, true);
  function onField(t, isChange) {
    var p = t.getAttribute && t.getAttribute('data-path');
    if (!p) return;
    var type = t.getAttribute('data-type') || 'text', v;
    if (type === 'num') { var s = String(t.value).replace(/[^0-9.,]/g, '').replace(',', '.'); v = s === '' ? null : (isNaN(parseFloat(s)) ? null : Math.round(parseFloat(s) * 100) / 100); }
    else if (type === 'bool') v = !!t.checked;
    else if (type === 'boolinv') v = !t.checked;
    else if (type === 'lines') v = t.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    else v = t.value;
    if (!isChange && type !== 'text' && type !== 'num' && type !== 'lines') return;
    if (isChange && lastFocusPath !== p) { pushUndo(); lastFocusPath = p; }
    setPath(state.draft, p, v);
    afterField(p, t, v);
    changed();
  }
  function afterField(p, t, v) {
    var m;
    if (t && t.type === 'color' && /\.bg$/.test(p)) { var sws = t.closest('.swatches'); if (sws) $$('.swatch', sws).forEach(function (x) { x.classList.remove('on'); }); }
    var fm = /^featured\.cards\.(\d+)\./.exec(p);
    if (fm) refreshCardPreview(+fm[1]);
    if ((m =/^categories\.(\d+)\.(name|chip)$/.exec(p))) {
      var cat = state.draft.categories[+m[1]];
      if (m[2] === 'name') { var nm = $('.cat[data-cat="' + cat.id + '"] .cat-name'); if (nm) nm.textContent = v || 'Sin nombre'; }
    } else if ((m = /^categories\.(\d+)\.sizes\.(\d)$/.exec(p))) {
      fixPrices(state.draft.categories[+m[1]]);
      scheduleRerender('products');
    } else if ((m = /^categories\.(\d+)\.art\.preset$/.exec(p))) {
      var c2 = state.draft.categories[+m[1]];
      c2.art = { preset: v };                       /* choosing a drawing drops the uploaded photo */
      renderSec('products');
    } else if (/^categories\.\d+\.items\.\d+\.hidden$/.test(p)) {
      var row = t.closest('.item');
      if (row) row.classList.toggle('hidden-it', !!v);
      var ci = +t.closest('.item').getAttribute('data-ci');
      var sum = $('.cat[data-cat="' + state.draft.categories[ci].id + '"] .cat-n');
      if (sum) { var c3 = state.draft.categories[ci], hid = c3.items.filter(function (x) { return x.hidden; }).length; sum.textContent = c3.items.length + (c3.items.length === 1 ? ' producto' : ' productos') + (hid ? ' · ' + hid + ' oculto(s)' : ''); }
    } else if ((m = /^hours\.(\d)\.closed$/.exec(p))) {
      var hr = t.closest('.hrow'); if (hr) hr.classList.toggle('closed', !!v);
    } else if (/^featured\.cards\.\d+\.title$/.test(p)) {
      var ce = t.closest('.card-ed'); if (ce) $('.card-ed-h b', ce).textContent = String(v || 'Tarjeta').replace(/\n/g, ' ');
    } else if (p === 'perso.show' || /^categories\.\d+\.(name|id)$/.test(p)) {
      scheduleRerender('featured');
    }
  }
  var rerenderT = {};
  function scheduleRerender(id) { clearTimeout(rerenderT[id]); rerenderT[id] = setTimeout(function () { if (d.activeElement && d.activeElement.closest && d.activeElement.closest('.sec[data-sec="' + id + '"]')) { rerenderT[id] = setTimeout(function () { scheduleRerender(id); }, 1500); return; } renderSec(id); }, 900); }
  function fixPrices(c) {
    var n = (c.sizes || []).filter(function (s) { return String(s || '').trim(); }).length === 2 ? 2 : 1;
    (c.items || []).forEach(function (it) {
      if (!Array.isArray(it.p)) it.p = [it.p === undefined ? null : it.p];
      while (it.p.length < n) it.p.push(null);
      if (it.p.length > n) it.p.length = n;
    });
  }

  editor.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || !editor.contains(b)) return;
    var act = b.getAttribute('data-act');
    if (act === 'season') {
      pushUndo(); state.draft.season = b.getAttribute('data-id'); $$('.season-opt').forEach(function (x) { x.classList.toggle('on', x === b); });
      (state.draft.featured && state.draft.featured.cards || []).forEach(function (_, k) { refreshCardPreview(k); });
      changed(); return;
    }
    if (act === 'img') { pickFor(b); return; }
    if (act === 'imgclear') { pushUndo(); setPath(state.draft, b.getAttribute('data-path'), ''); if (b.getAttribute('data-kind')) setPath(state.draft, b.getAttribute('data-kind'), ''); renderSec(secOf(b)); changed(); return; }
    if (act === 'addDesc') { state.desc[b.getAttribute('data-id')] = true; renderSec('products'); var ta = $('.item[data-item="' + b.getAttribute('data-id') + '"] textarea'); if (ta) ta.focus(); return; }
    if (act === 'addItem') {
      pushUndo();
      var c = state.draft.categories[+b.getAttribute('data-ci')];
      var it = { id: uid('it'), n: '', p: [null], d: '', img: '', imgKind: '', hidden: false };
      c.items.push(it); fixPrices(c);
      renderSec('products');
      var ni = $('.item[data-item="' + it.id + '"] input'); if (ni) { ni.focus(); ni.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      changed(); return;
    }
    if (act === 'itemMenu') { itemMenu(b, +b.getAttribute('data-ci'), +b.getAttribute('data-ii')); return; }
    if (act === 'addCat') {
      pushUndo();
      var nc = { id: uid('cat'), name: 'Nueva categoría', chip: 'Nueva', group: 'alimentos', sizes: [], kw: '', art: { preset: 'pasteles' }, extra: null, items: [] };
      state.draft.categories.push(nc);
      state.open['cat:' + nc.id] = true;
      renderSec('products');
      var el = $('.cat[data-cat="' + nc.id + '"]'); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); var ii = $('input', el); if (ii) { ii.focus(); ii.select(); } }
      changed(); return;
    }
    if (act === 'delCat') {
      var i = +b.getAttribute('data-i'), cc = state.draft.categories[i];
      if (!confirm('¿Eliminar la categoría “' + cc.name + '” y sus ' + cc.items.length + ' productos? Puedes deshacerlo con el botón Deshacer.')) return;
      pushUndo(); state.draft.categories.splice(i, 1); renderSec('products'); changed(); return;
    }
    if (act === 'moveCat') {
      var ix = +b.getAttribute('data-i'), dir = +b.getAttribute('data-dir'), arr = state.draft.categories, j = ix + dir;
      if (j < 0 || j >= arr.length) return;
      pushUndo(); var tmp = arr[ix]; arr[ix] = arr[j]; arr[j] = tmp; renderSec('products');
      var mv = $('.cat[data-cat="' + tmp.id + '"]'); if (mv) mv.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      changed(); return;
    }
    if (act === 'addCard') {
      pushUndo();
      var f = state.draft.featured;
      var nc2 = { id: uid('card'), style: 'paper', tag: '', title: 'Nueva tarjeta', text: '', price: '', link: '', linkText: '', img: '', imgKind: '', img2: '', note: '' };
      if (b.getAttribute('data-layout') === 'poster') { posterDefaults(nc2); nc2.title = 'Nueva\nbebida'; nc2.text = 'Describe la bebida en una línea.'; nc2.legal = 'Imágenes con fines ilustrativos. Sujeto a disponibilidad de productos.'; }
      f.cards.push(nc2);
      state.open.featured = true;
      renderSec('featured');
      var ne = $('.card-ed[data-card="' + nc2.id + '"]'); if (ne) ne.scrollIntoView({ block: 'center', behavior: 'smooth' });
      changed(); return;
    }
    if (act === 'delCard') {
      var dc = state.draft.featured.cards[+b.getAttribute('data-i')];
      if (!confirm('¿Eliminar la tarjeta «' + String((dc && dc.title) || 'sin título').replace(/\n/g, ' ') + '»? Si te equivocas, usa el botón Deshacer.')) return;
      pushUndo(); state.draft.featured.cards.splice(+b.getAttribute('data-i'), 1); renderSec('featured'); changed(); return;
    }
    if (act === 'seg') {
      var sp = b.getAttribute('data-path'), sv = b.getAttribute('data-v');
      if (String(getPath(state.draft, sp) || '') === sv) return;
      pushUndo();
      setPath(state.draft, sp, sv);
      var lm = /^featured\.cards\.(\d+)\.layout$/.exec(sp);
      if (lm) { if (sv === 'poster') posterDefaults(state.draft.featured.cards[+lm[1]]); renderSec('featured'); }
      else {
        $$('.seg-b', b.parentNode).forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
        afterField(sp, b, sv);
      }
      changed(); return;
    }
    if (act === 'bgPreset') {
      pushUndo();
      var bp = b.getAttribute('data-path');
      setPath(state.draft, bp, b.getAttribute('data-v'));
      $$('.swatch', b.parentNode).forEach(function (x) { x.classList.toggle('on', x === b); });
      var pk = $('input[type=color]', b.parentNode); if (pk && b.getAttribute('data-v')) pk.value = b.getAttribute('data-v');
      afterField(bp, b, b.getAttribute('data-v'));
      changed(); return;
    }
    if (act === 'moveCard') {
      var k = +b.getAttribute('data-i'), dr = +b.getAttribute('data-dir'), cs = state.draft.featured.cards, kk = k + dr;
      if (kk < 0 || kk >= cs.length) return;
      pushUndo(); var t2 = cs[k]; cs[k] = cs[kk]; cs[kk] = t2; renderSec('featured'); changed(); return;
    }
    if (act === 'picAdd') { addPic(+b.getAttribute('data-ci'), '@end', b); return; }
    if (act === 'picEdit') { openPicEditor(b.getAttribute('data-cat'), b.getAttribute('data-pic')); return; }
    if (act === 'addGallery') { pickImage(function (file) { uploadFile(file, b).then(function (r) { pushUndo(); state.draft.visit.gallery = state.draft.visit.gallery || []; state.draft.visit.gallery.push(r.url); renderSec('visit'); changed(); }); }); return; }
    if (act === 'rmGallery') { pushUndo(); state.draft.visit.gallery.splice(+b.getAttribute('data-i'), 1); renderSec('visit'); changed(); return; }
    if (act === 'discard') { discard(); return; }
  });
  function secOf(el) { var s = el.closest('.sec'); return s ? s.getAttribute('data-sec') : 'products'; }

  /* a small menu for a product row: move, change category, delete */
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  d.addEventListener('click', function (e) { if (menuEl && !menuEl.contains(e.target) && !e.target.closest('[data-act="itemMenu"]')) closeMenu(); });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  function itemMenu(anchor, ci, ii) {
    closeMenu();
    var cat = state.draft.categories[ci], it = cat.items[ii];
    var m = d.createElement('div');
    m.className = 'menu';
    m.setAttribute('role', 'menu');
    var others = state.draft.categories.filter(function (c) { return c !== cat; });
    m.innerHTML = '<button type="button" data-m="up"' + (ii === 0 ? ' disabled' : '') + '>↑ Subir</button><button type="button" data-m="down"' + (ii === cat.items.length - 1 ? ' disabled' : '') + '>↓ Bajar</button>'
      + '<button type="button" data-m="dup">⧉ Duplicar</button>'
      + '<button type="button" data-m="pic">🖼 Poner una imagen debajo</button>'
      + (others.length ? '<label>Mover a<select data-m="move"><option value="">Elige categoría…</option>' + others.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' : '')
      + '<button type="button" data-m="del" class="danger">🗑 Eliminar</button>';
    d.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    m.style.top = (r.bottom + W.pageYOffset + 6) + 'px';
    m.style.left = Math.max(8, Math.min(W.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth + W.pageXOffset)) + 'px';
    menuEl = m;
    m.addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]');
      if (!b || b.tagName === 'SELECT') return;
      var a = b.getAttribute('data-m');
      if (a === 'pic') { closeMenu(); addPic(ci, it.id, anchor); return; }
      if (a === 'up' || a === 'down') { var j = ii + (a === 'up' ? -1 : 1); if (j < 0 || j >= cat.items.length) return; pushUndo(); cat.items.splice(ii, 1); cat.items.splice(j, 0, it); }
      else if (a === 'dup') { pushUndo(); var cp = clone(it); cp.id = uid('it'); cp.n = (it.n || '') + ' (copia)'; cat.items.splice(ii + 1, 0, cp); }
      else if (a === 'del') { pushUndo(); cat.items.splice(ii, 1); }
      closeMenu(); renderSec('products'); changed();
    });
    m.addEventListener('change', function (e) {
      var s = e.target;
      if (s.getAttribute('data-m') !== 'move' || !s.value) return;
      var dest = state.draft.categories.filter(function (c) { return c.id === s.value; })[0];
      if (!dest) return;
      pushUndo(); cat.items.splice(ii, 1); dest.items.push(it); fixPrices(dest);
      state.open['cat:' + dest.id] = true;
      closeMenu(); renderSec('products'); changed();
      toast('“' + (it.n || 'Producto') + '” se movió a ' + dest.name + '.', 'ok');
    });
  }

  /* drag and drop of product rows inside a category (desktop) */
  var drag = null;
  editor.addEventListener('dragstart', function (e) {
    var h = e.target.closest ? e.target.closest('.handle') : null;
    if (!h) return;
    var row = h.closest('.item');
    if (!row) { e.preventDefault(); return; }
    drag = { ci: +row.getAttribute('data-ci'), ii: +row.getAttribute('data-ii'), row: row };
    row.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', row.getAttribute('data-item')); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setDragImage(row, 20, 20); } catch (x) { /* older engines */ }
  });
  editor.addEventListener('dragover', function (e) {
    if (!drag) return;
    var row = e.target.closest ? e.target.closest('.item') : null;
    if (!row || +row.getAttribute('data-ci') !== drag.ci) return;
    e.preventDefault();
    $$('.item.over').forEach(function (x) { x.classList.remove('over'); });
    row.classList.add('over');
  });
  editor.addEventListener('drop', function (e) {
    if (!drag) return;
    var row = e.target.closest ? e.target.closest('.item') : null;
    e.preventDefault();
    if (row && +row.getAttribute('data-ci') === drag.ci) {
      var to = +row.getAttribute('data-ii'), items = state.draft.categories[drag.ci].items;
      if (to !== drag.ii) { pushUndo(); var it = items.splice(drag.ii, 1)[0]; items.splice(to, 0, it); renderSec('products'); changed(); }
    }
    drag = null;
  });
  editor.addEventListener('dragend', function () { $$('.item.dragging, .item.over').forEach(function (x) { x.classList.remove('dragging', 'over'); }); drag = null; });

  /* ───────────────────────── imágenes dentro de una sección: editor tipo Canva ─────────────────────────
     Una ventana con el menú real a tamaño celular (otra vista previa) y los controles al lado. En la vista se
     arrastra, agranda y gira la imagen; los controles cambian lo demás. Todo queda en el borrador como
     cualquier otro cambio: se ve al instante y se publica con «Publicar». */
  function findPic(catId, picId) {
    var c = state.draft.categories.filter(function (x) { return x.id === catId; })[0];
    var p = c && (c.pics || []).filter(function (x) { return x.id === picId; })[0];
    return p ? { cat: c, pic: p } : null;
  }
  function r1(v) { return Math.round(v * 10) / 10; }
  function addPic(ci, after, btn) {
    var c = state.draft.categories[ci];
    if (!c) return;
    if ((c.pics || []).length >= 12) { toast('Esta sección ya tiene 12 imágenes, el máximo.', 'bad'); return; }
    pickImage(function (file) {
      uploadFile(file, btn).then(function (r) {
        pushUndo();
        var cut = r.kind === 'cut';
        var p = { id: uid('pic'), src: r.url, kind: r.kind, mode: 'flow', layer: 'front', after: after || '@end', x: cut ? 25 : 15, y: 40, w: cut ? 50 : 70, rot: 0, op: 1, gap: 12, float: false };
        c.pics = (c.pics || []).concat([p]);
        state.open.products = true;
        state.open['cat:' + c.id] = true;
        renderSec('products');
        changed();
        openPicEditor(c.id, p.id);
      });
    });
  }
  var pe = null;
  function peWin() { try { return pe && pe.ready && !pe.el.hidden ? pe.frame.contentWindow : null; } catch (e) { return null; } }
  function postPic() { var w = peWin(); if (w) w.postMessage({ type: 'bosco:pic', key: pe.key }, '*'); }
  function openPicEditor(catId, picId) {
    if (!findPic(catId, picId)) return;
    closeMenu();
    if (!pe) {
      var el = d.createElement('div');
      el.className = 'pe';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Acomodar imagen');
      el.innerHTML = '<div class="pe-card"><div class="pe-stage"><iframe title="El menú, para acomodar la imagen"></iframe>'
        + '<span class="pe-tip">Arrastra la imagen para moverla · las esquinas cambian el tamaño · la bolita de arriba la gira</span></div><div class="pe-side"></div></div>';
      d.body.appendChild(el);
      pe = { el: el, frame: $('iframe', el), side: $('.pe-side', el), ready: false, key: '' };
      pe.frame.src = './?preview=1&pe=1&v=' + Date.now();
      wirePE();
    }
    pe.key = catId + ':' + picId;
    pe.el.hidden = false;
    d.body.style.overflow = 'hidden';
    renderPE();
    if (pe.ready) { postDraft(true); postPic(); }
  }
  function closePE() {
    if (!pe || pe.el.hidden) return;
    var w = peWin();
    if (w) w.postMessage({ type: 'bosco:pic', key: null }, '*');
    pe.el.hidden = true;
    d.body.style.overflow = '';
    renderSec('products');
  }
  function peSeg(key, val, options) {
    return '<span class="seg" role="radiogroup">' + options.map(function (o) {
      var on = String(o[0]) === String(val);
      return '<button type="button" class="seg-b' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-pe-seg="' + key + '" data-v="' + esc(o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</span>';
  }
  function peRange(key, label, val, min, max, unit, extra) {
    return '<div class="pe-range"><div class="pe-rl"><span>' + label + '</span><span><output data-pe-out="' + key + '">' + val + unit + '</output>' + (extra || '') + '</span></div>'
      + '<input type="range" min="' + min + '" max="' + max + '" step="1" value="' + val + '" data-pe-set="' + key + '" data-unit="' + unit + '" aria-label="' + esc(label) + '"></div>';
  }
  function renderPE() {
    var k = pe.key.split(':'), f = findPic(k[0], k[1]);
    if (!f) { closePE(); return; }
    var c = f.cat, p = f.pic, free = p.mode === 'free';
    var opts = [['', 'Arriba, antes del primer producto']]
      .concat((c.items || []).filter(function (it) { return String(it.n || '').trim(); }).map(function (it) { return [it.id, 'Después de «' + it.n + '»' + (it.hidden ? ' (oculto)' : '')]; }))
      .concat([['@end', 'Al final de la sección']]);
    var after = p.after == null ? '@end' : p.after;
    pe.side.innerHTML = '<div class="pe-h"><span class="pe-thumb"><img src="' + esc(p.src) + '" alt=""></span><div><b>Imagen en «' + esc(c.name || 'sin nombre') + '»</b><small>Lo que cambies se ve al instante. Publica cuando te guste.</small></div>'
      + '<button type="button" class="ibtn" data-pe="close" aria-label="Cerrar">×</button></div>'
      + '<div class="field"><span>¿Cómo se acomoda?</span>' + peSeg('mode', free ? 'free' : 'flow', [['flow', 'Con espacio'], ['free', 'Libre']])
      + '<span class="help">' + (free ? 'Flota donde la dejes y no mueve nada del menú. Arrástrala a cualquier lugar de la sección.' : 'Abre un hueco entre los productos y empuja hacia abajo lo que sigue. Arrástrala arriba o abajo para cambiarla de lugar.') + '</span></div>'
      + '<div class="field"><span>Capa</span>' + peSeg('layer', p.layer === 'back' ? 'back' : 'front', [['back', 'Atrás del texto'], ['front', 'Enfrente del texto']]) + '</div>'
      + (free ? '' : '<label class="field"><span>Va después de</span><select data-pe-set="after">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === after ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'
        + peRange('gap', 'Espacio arriba y abajo', Math.round(p.gap == null ? 12 : p.gap), 0, 160, ' px'))
      + peRange('w', 'Tamaño', Math.round(p.w == null ? 60 : p.w), 5, 150, ' %')
      + peRange('rot', 'Giro', Math.round(p.rot || 0), -180, 180, '°', ' <button type="button" class="btn btn--ghost btn--sm" data-pe="straight">Enderezar</button>')
      + peRange('op', 'Qué tan visible', Math.round((p.op == null ? 1 : p.op) * 100), 10, 100, ' %')
      + '<label class="toggle"><input type="checkbox" data-pe-set="float"' + (p.float ? ' checked' : '') + '><i></i><span>Que flote suavemente (animación)</span></label>'
      + '<div class="pe-acts"><button type="button" class="btn btn--ghost btn--sm" data-pe="change">Cambiar imagen</button><button type="button" class="btn btn--ghost btn--sm" data-pe="dup">Duplicar</button>'
      + '<button type="button" class="btn btn--danger btn--sm" data-pe="del">Eliminar</button><button type="button" class="btn btn--fill" data-pe="close">Listo</button></div>';
  }
  /* dónde está la imagen ahora mismo en la vista (para pasar de «con espacio» a «libre» sin que brinque) */
  function peGeom() {
    try {
      var doc = pe.frame.contentDocument, el = doc.querySelector('[data-pic="' + pe.key + '"]');
      if (!el) return null;
      var sec = el.closest('.cookie') || el.closest('.cat'), s = sec.getBoundingClientRect(), r = el.getBoundingClientRect();
      var w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2 - s.left, cy = r.top + r.height / 2 - s.top;
      var ul = sec.querySelector('.items'), u = ul ? ul.getBoundingClientRect() : s;
      var its = Array.prototype.slice.call(sec.querySelectorAll('.items > .it')).filter(function (x) { return !x.hidden; }), after = '';
      its.forEach(function (x) { if (x.getBoundingClientRect().bottom - s.top <= cy) after = String(x.getAttribute('data-edit') || '').split(':')[2] || ''; });
      if (its.length && cy > its[its.length - 1].getBoundingClientRect().bottom - s.top + 30) after = '@end';
      return {
        free: { x: r1((cx - w / 2) / sec.clientWidth * 100), y: Math.round(cy - h / 2), w: r1(w / sec.clientWidth * 100) },
        flow: { x: r1((cx - w / 2 - (u.left - s.left)) / Math.max(1, u.width) * 100), w: r1(w / Math.max(1, u.width) * 100), after: after }
      };
    } catch (e) { return null; }
  }
  function peSet(fn) {
    var k = pe.key.split(':'), f = findPic(k[0], k[1]);
    if (!f) return;
    fn(f.pic, f.cat);
    changed();
  }
  function wirePE() {
    pe.side.addEventListener('focusin', function (e) { if (e.target.getAttribute('data-pe-set')) pushUndo(); });
    pe.side.addEventListener('input', function (e) {
      var t = e.target, key = t.getAttribute('data-pe-set');
      if (!key || t.type !== 'range') return;
      var v = +t.value, out = $('[data-pe-out="' + key + '"]', pe.side);
      if (out) out.textContent = v + t.getAttribute('data-unit');
      peSet(function (p) { p[key] = key === 'op' ? v / 100 : v; });
    });
    pe.side.addEventListener('change', function (e) {
      var t = e.target, key = t.getAttribute('data-pe-set');
      if (!key || t.type === 'range') return;
      pushUndo();
      peSet(function (p) { p[key] = t.type === 'checkbox' ? !!t.checked : t.value; });
    });
    pe.side.addEventListener('click', function (e) {
      var sb = e.target.closest('[data-pe-seg]');
      if (sb) {
        var key = sb.getAttribute('data-pe-seg'), v = sb.getAttribute('data-v');
        pushUndo();
        var g = key === 'mode' ? peGeom() : null;
        peSet(function (p) {
          if (p[key] === v) return;
          p[key] = v;
          if (key === 'mode' && g) { if (v === 'free') { p.x = g.free.x; p.y = g.free.y; p.w = g.free.w; } else { p.x = g.flow.x; p.w = g.flow.w; p.after = g.flow.after; } }
        });
        renderPE();
        return;
      }
      var b = e.target.closest('[data-pe]');
      if (!b) return;
      var a = b.getAttribute('data-pe'), k = pe.key.split(':'), f = findPic(k[0], k[1]);
      if (a === 'close') { closePE(); return; }
      if (!f) return;
      if (a === 'straight') { pushUndo(); peSet(function (p) { p.rot = 0; }); renderPE(); }
      else if (a === 'change') {
        pickImage(function (file) { uploadFile(file, b).then(function (r) { pushUndo(); peSet(function (p) { p.src = r.url; p.kind = r.kind; }); renderPE(); }); });
      } else if (a === 'dup') {
        pushUndo();
        var cp = clone(f.pic);
        cp.id = uid('pic');
        if (cp.mode === 'free') { cp.y = (cp.y || 0) + 40; cp.x = (cp.x || 0) + 6; }
        f.cat.pics.push(cp);
        pe.key = f.cat.id + ':' + cp.id;
        changed(); renderPE(); postPic();
        toast('Imagen duplicada: ahora estás moviendo la copia.', 'ok');
      } else if (a === 'del') {
        if (!confirm('¿Quitar esta imagen del menú? Puedes deshacerlo con el botón Deshacer.')) return;
        pushUndo();
        f.cat.pics = f.cat.pics.filter(function (x) { return x.id !== f.pic.id; });
        changed(); closePE();
      }
    });
    pe.el.addEventListener('click', function (e) { if (e.target === pe.el) closePE(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pe && !pe.el.hidden && !menuEl) closePE(); });
  }

  /* ───────────────────────── images ───────────────────────── */
  function pickImage(cb) {
    var f = $('#file');
    f.value = '';
    f.onchange = function () { if (f.files && f.files[0]) cb(f.files[0]); };
    f.click();
  }
  function pickFor(btn) {
    var path = btn.getAttribute('data-path'), kindPath = btn.getAttribute('data-kind'), cur = getPath(state.draft, path);
    var go = function () {
      pickImage(function (file) {
        uploadFile(file, btn).then(function (r) {
          pushUndo();
          setPath(state.draft, path, r.url);
          if (kindPath) setPath(state.draft, kindPath, r.kind);
          renderSec(secOf(btn));
          changed();
          toast(r.kind === 'cut' ? 'Imagen sin fondo subida: flotará como las originales.' : 'Foto subida.', 'ok');
        });
      });
    };
    if (cur && btn.getAttribute('data-removable') && btn.classList.contains('imgbtn')) {
      /* a small choice on the thumbnail itself: change or remove */
      closeMenu();
      var m = d.createElement('div');
      m.className = 'menu';
      m.innerHTML = '<button type="button" data-m="change">Cambiar la foto</button><button type="button" data-m="rm" class="danger">Quitar la foto</button>';
      d.body.appendChild(m);
      var r = btn.getBoundingClientRect();
      m.style.top = (r.bottom + W.pageYOffset + 6) + 'px';
      m.style.left = Math.max(8, r.left + W.pageXOffset) + 'px';
      menuEl = m;
      m.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (!b) return;
        closeMenu();
        if (b.getAttribute('data-m') === 'rm') { pushUndo(); setPath(state.draft, path, ''); if (kindPath) setPath(state.draft, kindPath, ''); renderSec(secOf(btn)); changed(); }
        else go();
      });
      return;
    }
    go();
  }
  function prepImage(file) {
    /* shrink to ≤1400 px and re-encode as WebP (keeps transparency); says whether it has a transparent background */
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        try {
          var MAX = 1400, w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, MAX / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
          var c = d.createElement('canvas'); c.width = cw; c.height = ch;
          var ctx = c.getContext('2d');
          ctx.drawImage(im, 0, 0, cw, ch);
          var alpha = false;
          try {
            var px = ctx.getImageData(0, 0, cw, ch).data, step = Math.max(4, Math.floor(px.length / 4 / 6000)) * 4;
            for (var i = 3; i < px.length; i += step) { if (px[i] < 200) { alpha = true; break; } }
          } catch (e) { alpha = /png|webp/i.test(file.type); }
          var type = 'image/webp';
          c.toBlob(function (blob) {
            URL.revokeObjectURL(url);
            if (!blob) return reject(new Error('No se pudo procesar la imagen.'));
            if (blob.type !== 'image/webp') { type = alpha ? 'image/png' : 'image/jpeg'; c.toBlob(function (b2) { resolve({ blob: b2, type: type, kind: alpha ? 'cut' : 'photo' }); }, type, 0.86); }
            else resolve({ blob: blob, type: type, kind: alpha ? 'cut' : 'photo' });
          }, type, 0.84);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Ese archivo no es una imagen válida.')); };
      im.src = url;
    });
  }
  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1]); };
      fr.onerror = function () { reject(new Error('No se pudo leer la imagen.')); };
      fr.readAsDataURL(blob);
    });
  }
  function uploadFile(file, btn) {
    if (btn) btn.classList.add('busy');
    return prepImage(file).then(function (p) {
      return toBase64(p.blob).then(function (b64) {
        return api('/api/upload', { method: 'POST', body: { name: file.name, type: p.type, data: b64 } }).then(function (r) {
          if (r.status === 401) { showLogin('Tu sesión terminó. Vuelve a entrar.'); throw new Error('sesión'); }
          if (r.status !== 200 || !r.json.url) throw new Error(r.json.message || 'No se pudo subir la imagen.');
          return { url: r.json.url, kind: p.kind };
        });
      });
    }).then(function (r) { if (btn) btn.classList.remove('busy'); return r; }, function (e) {
      if (btn) btn.classList.remove('busy');
      if (e.message !== 'sesión') toast(e.message || 'No se pudo subir la imagen.', 'bad', 6000);
      throw e;
    });
  }

  /* ───────────────────────── undo / discard / publish ───────────────────────── */
  function pushUndo() {
    var s = JSON.stringify(state.draft);
    if (state.undo.length && state.undo[state.undo.length - 1] === s) return;
    state.undo.push(s);
    if (state.undo.length > 60) state.undo.shift();
    $('#undo').disabled = false;
  }
  function undo() {
    if (!state.undo.length) return;
    var s = state.undo.pop();
    if (s === JSON.stringify(state.draft) && state.undo.length) s = state.undo.pop();
    state.draft = JSON.parse(s);
    lastFocusPath = null;
    renderEditor();
    if (pe && !pe.el.hidden) renderPE();
    changed();
    toast('Cambio deshecho.', '');
  }
  $('#undo').addEventListener('click', undo);
  d.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      e.preventDefault(); undo();
    }
  });
  function discard() {
    if (!isDirty()) return;
    if (!confirm('¿Descartar todos los cambios sin publicar y volver al menú publicado?')) return;
    pushUndo();
    state.draft = clone(state.pub);
    state.desc = {};
    lastFocusPath = null;
    renderEditor();
    notice('', '');
    changed();
    toast('Cambios descartados.', '');
  }
  $('#discard').addEventListener('click', discard);
  $('#publish').addEventListener('click', function () {
    if (state.busy) return;
    var bad = [];
    state.draft.categories.forEach(function (c) { if (!String(c.name || '').trim()) bad.push('una categoría sin nombre'); c.items.forEach(function (it) { if (!String(it.n || '').trim()) bad.push('un producto sin nombre en ' + (c.name || 'una categoría')); }); });
    if (bad.length) { toast('Antes de publicar, completa: ' + bad.slice(0, 3).join(', ') + (bad.length > 3 ? '…' : '') + '.', 'bad', 6000); return; }
    state.busy = true;
    var btn = $('#publish');
    btn.disabled = true;
    btn.textContent = 'Publicando…';
    api('/api/publish', { method: 'POST', body: { data: state.draft } }).then(function (r) {
      state.busy = false;
      btn.textContent = 'Publicar';
      if (r.status === 401) { showLogin('Tu sesión terminó. Vuelve a entrar y publica de nuevo (tus cambios siguen guardados aquí).'); return; }
      if (r.status !== 200 || !r.json.ok) { updateTop(); toast(r.json.message || 'No se pudo publicar (' + r.status + ').', 'bad', 7000); return; }
      state.pub = r.json.data;
      state.draft = clone(state.pub);
      writeLS(DRAFT_KEY, null);
      notice('', '');
      lastFocusPath = null;
      renderEditor();
      updateTop();
      postDraft();
      toast('¡Publicado! El menú ya está actualizado para todos. Los celulares que ya lo tenían abierto lo verán en un par de minutos.', 'ok', 6000);
    }, function () { state.busy = false; btn.textContent = 'Publicar'; updateTop(); toast('No hay conexión con el servidor.', 'bad'); });
  });

  /* ───────────────────────── backup / restore / reset / logout ───────────────────────── */
  $('#backup').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state.draft, null, 1)], { type: 'application/json' });
    var a = d.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'menu-bosco-' + new Date().toISOString().slice(0, 10) + '.json';
    d.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });
  $('#restore').addEventListener('click', function () {
    var f = $('#file-json');
    f.value = '';
    f.onchange = function () {
      var file = f.files && f.files[0];
      if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var doc = JSON.parse(String(fr.result));
          if (!doc || !Array.isArray(doc.categories)) throw new Error('bad');
          if (!confirm('¿Cargar este respaldo en el editor? Podrás revisarlo en la vista previa antes de publicar.')) return;
          pushUndo(); state.draft = doc; renderEditor(); changed(); toast('Respaldo cargado. Revísalo y publica cuando quieras.', 'ok');
        } catch (e) { toast('Ese archivo no es un respaldo del menú.', 'bad'); }
      };
      fr.readAsText(file);
    };
    f.click();
  });
  $('#reset').addEventListener('click', function () {
    if (!confirm('¿Volver al menú original (el que venía con el sitio)? Se cargará en el editor; nada se publica hasta que presiones Publicar.')) return;
    fetch('data/menu.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (doc) { pushUndo(); state.draft = doc; renderEditor(); changed(); toast('Menú original cargado en el editor.', 'ok'); }, function () { toast('No se pudo leer el menú original.', 'bad'); });
  });
  $('#logout').addEventListener('click', function () { guardLeave(logout); });

  /* ───────────────────────── preview ───────────────────────── */
  var pv = $('#pv'), pane = $('#pane');
  function initPreview() {
    state.pvReady = false;
    pv.src = './?preview=1&v=' + Date.now();
  }
  W.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || typeof m !== 'object') return;
    var fromPE = !!(pe && e.source && e.source === pe.frame.contentWindow);
    if (m.type === 'bosco:ready') {
      if (fromPE) { pe.ready = true; postDraft(true); postPic(); return; }
      state.pvReady = true; postDraft(true);
    }
    else if (m.type === 'bosco:edit' && m.path) { if (!fromPE) focusEdit(m.path); }
    else if (m.type === 'bosco:picset' && fromPE && m.key === pe.key && m.patch) {
      /* la imagen se movió, agrandó o giró en la vista: se guarda en el borrador */
      pushUndo();
      peSet(function (p) {
        ['x', 'y', 'w', 'rot'].forEach(function (k) { if (typeof m.patch[k] === 'number' && isFinite(m.patch[k])) p[k] = m.patch[k]; });
        if (typeof m.patch.after === 'string') p.after = m.patch.after;
      });
      renderPE();
    }
    else if (m.type === 'bosco:picpick' && fromPE && m.key) {
      var kk = String(m.key).split(':');
      if (findPic(kk[0], kk[1])) { pe.key = String(m.key); renderPE(); postPic(); }
    }
  });
  var postDraftNow = function () {
    var msg = { type: 'bosco:data', data: state.draft };
    if (state.pvReady && pv.contentWindow) { try { pv.contentWindow.postMessage(msg, '*'); } catch (e) { /* not ready */ } }
    var w = peWin();
    if (w) { try { w.postMessage(msg, '*'); } catch (e) { /* not ready */ } }
  };
  var postDraftLater = debounce(postDraftNow, 140);
  function postDraft(now) { if (now) postDraftNow(); else postDraftLater(); }
  $('#preview-btn').addEventListener('click', function () {
    if (W.matchMedia('(max-width:1040px)').matches) { pane.classList.add('open'); d.body.style.overflow = 'hidden'; }
    else { pane.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    postDraft(true);
  });
  $('#pane-close').addEventListener('click', function () { pane.classList.remove('open'); d.body.style.overflow = ''; });
  $('#open-preview').addEventListener('click', function () { saveDraft(); writeLS(DRAFT_KEY, { base: state.pub.updatedAt, data: state.draft, savedAt: new Date().toISOString() }); });

  function focusEdit(path) {
    var parts = path.split(':'), target = null, sec = null, focusEl = null;
    closeMenu();
    if (parts[0] === 'pic') {
      if (W.matchMedia('(max-width:1040px)').matches) { pane.classList.remove('open'); d.body.style.overflow = ''; }
      openPicEditor(parts[1], parts[2]);
      return;
    }
    if (parts[0] === 'item') {
      var cat = state.draft.categories.filter(function (c) { return c.id === parts[1]; })[0];
      if (!cat) return;
      sec = 'products';
      state.open.products = true;
      state.open['cat:' + cat.id] = true;
      renderSec('products');
      target = $('.item[data-item="' + parts[2] + '"]');
      focusEl = target && $('input', target);
    } else if (parts[0] === 'cat') {
      sec = 'products';
      state.open.products = true;
      state.open['cat:' + parts[1]] = true;
      renderSec('products');
      target = $('.cat[data-cat="' + parts[1] + '"]');
      focusEl = target && $('.cat-body input', target);
    } else if (parts[0] === 'card') {
      sec = 'featured';
      state.open.featured = true;
      renderSec('featured');
      target = $('.card-ed[data-card="' + parts[1] + '"]');
      focusEl = target && $('input', target);
    } else if (parts[0] === 'sec') {
      sec = { hero: 'hero', featured: 'featured', seasonNote: 'seasonNote', perso: 'perso', pet: 'pet', visit: 'visit' }[parts[1]];
      if (!sec) return;
      state.open[sec] = true;
      renderSec(sec);
      target = $('.sec[data-sec="' + sec + '"]');
      focusEl = target && $('input', target);
    }
    if (!target) return;
    writeLS(OPEN_KEY, state.open);
    if (W.matchMedia('(max-width:1040px)').matches) { pane.classList.remove('open'); d.body.style.overflow = ''; }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('hit');
    setTimeout(function () { target.classList.remove('hit'); }, 1800);
    if (focusEl) setTimeout(function () { try { focusEl.focus({ preventScroll: true }); } catch (e) { focusEl.focus(); } }, 450);
  }

  /* ───────────────────────── boot ───────────────────────── */
  state.token = readLS(TOKEN_KEY);
  if (state.token) {
    api('/api/login').then(function (r) { if (r.status === 200) start(); else logout(); }, function () { showLogin('No hay conexión con el servidor.'); });
  } else showLogin();
})();
