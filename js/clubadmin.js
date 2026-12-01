/* Sección "Club Bosco" del panel de administración.
   Vive dentro del panel del menú pero con sus propios datos y su propio botón de guardar: la tarjeta no
   se publica junto con el menú, se guarda al momento. La pantalla de los empleados está aparte, en /caja.
   El nodo se crea una sola vez y se vuelve a colgar en cada redibujo del editor, así conserva su estado.

   Está en pestañas para que cada cosa se encuentre sola:
     Clientes   — quién es socio, buscar, corregir datos, sumar/quitar sellos, borrar y unir tarjetas repetidas
     Historial  — qué pasó: altas, sellos (y quién los dio), premios, cambios del panel, SMS que no salieron
     Reglas     — sellos por visita, premios y textos de la tarjeta
     Empleados  — quién puede entrar a /caja
     Conexiones — SMS, Apple Wallet y Google Wallet */
(function () {
  'use strict';
  var d = document, W = window;
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var node = null, S = { loaded: false, loading: false, ready: false, env: null, cfg: null, staff: [], stats: null, members: 0, dirty: false, staffDirty: false,
    tab: 'clientes', q: '', hist: null, histDays: 7, histFilter: 'todo', histLoading: false };
  var token = function () { try { return JSON.parse(localStorage.getItem('bosco_admin_token') || 'null'); } catch (e) { return null; } };

  function api(body, q) {
    var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() };
    return fetch('/api/clubadmin' + (q || ''), { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; }); });
  }
  function toast(m, k) { if (W.BoscoAdminToast) W.BoscoAdminToast(m, k); else alert(m); }

  var ICO = '<svg viewBox="0 0 64 64" fill="currentColor"><ellipse cx="32" cy="42" rx="15" ry="12"/><ellipse cx="14" cy="27" rx="7" ry="9"/><ellipse cx="26" cy="18" rx="7" ry="9.5"/><ellipse cx="40" cy="18" rx="7" ry="9.5"/><ellipse cx="51" cy="27" rx="7" ry="9"/></svg>';

  /* estilos propios de esta sección (prefijo cx-), para no depender de cambios en admin.css */
  var CSS = ''
    + '.cx-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:2px 0 4px}'
    + '.cx-tab{border:1.5px solid var(--ink-hair);background:var(--foam);color:var(--ink);border-radius:999px;padding:8px 14px;font:600 13.5px/1 var(--f-body);cursor:pointer}'
    + '.cx-tab.on{background:var(--ink);color:var(--foam);border-color:var(--ink)}'
    + '.cx-tab b{display:inline-block;min-width:18px;margin-left:5px;padding:2px 5px;border-radius:9px;background:var(--bad);color:#fff;font-size:11px}'
    + '.cx-h{margin:6px 0 2px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)}'
    + '.cx-lead{margin:0;font-size:13.5px;line-height:1.5;color:var(--ink-soft)}'
    + '.cx-boxes{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:9px}'
    + '.cx-box{text-align:center;padding:11px 6px;border-radius:14px;background:var(--paper)}'
    + '.cx-box b{display:block;font:700 30px/1 var(--f-display);color:var(--ink)}'
    + '.cx-box span{font-size:10.5px;color:var(--ink-soft);text-transform:uppercase;letter-spacing:.03em}'
    + '.cx-warn{padding:12px 14px;border-radius:14px;background:#FBE3DF;color:#7A2320;font-size:13.5px;line-height:1.5}'
    + '.cx-ok{padding:10px 14px;border-radius:14px;background:#DCEFE2;color:#1F5A37;font-size:13.5px;line-height:1.5}'
    + '.cx-dup{margin-top:10px;padding:10px;border-radius:12px;background:#fff8f6;border:1px solid rgba(176,58,58,.25)}'
    + '.cx-dup table{width:100%;border-collapse:collapse;font-size:12.5px;margin:6px 0}'
    + '.cx-dup td,.cx-dup th{padding:5px 7px;text-align:left;border-top:1px solid rgba(176,58,58,.12);white-space:nowrap}'
    + '.cx-search{flex:1;min-width:200px;min-height:40px;padding:0 12px;border:1.5px solid var(--ink-hair);border-radius:12px;font:inherit;background:var(--foam)}'
    + '.cx-table{overflow:auto;max-height:420px;border:1px solid var(--ink-hair);border-radius:12px}'
    + '.cx-table table{width:100%;border-collapse:collapse;font-size:12.5px}'
    + '.cx-table th{position:sticky;top:0;background:var(--paper-2);text-align:left;padding:7px 9px;font-weight:600;white-space:nowrap}'
    + '.cx-table td{padding:7px 9px;white-space:nowrap;border-top:1px solid var(--ink-faint)}'
    + '.cx-table tr.cx-row{cursor:pointer}.cx-table tr.cx-row:hover td{background:var(--ink-faint)}'
    + '.cx-pill{display:inline-block;padding:2px 7px;border-radius:9px;font-size:11px;font-weight:600;background:var(--paper-2)}'
    + '.cx-pill.bad{background:#FBE3DF;color:#7A2320}.cx-pill.ok{background:#DCEFE2;color:#1F5A37}'
    + '.cx-feed{display:grid;gap:0;border:1px solid var(--ink-hair);border-radius:12px;max-height:460px;overflow:auto}'
    + '.cx-ev{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:8px;align-items:start;padding:8px 11px;border-top:1px solid var(--ink-faint);font-size:13px;line-height:1.4}'
    + '.cx-ev:first-child{border-top:0}.cx-ev i{font-style:normal;font-size:16px;text-align:center}.cx-ev small{color:var(--ink-soft);white-space:nowrap}'
    + '.cx-ev .lnk{background:none;border:0;padding:0;color:inherit;font:inherit;text-decoration:underline;cursor:pointer}'
    + '.cx-ev.bad{background:#fff6f4}'
    + '.cx-chips{display:flex;gap:6px;flex-wrap:wrap}'
    + '.cx-chip{border:1px solid var(--ink-hair);background:transparent;border-radius:999px;padding:5px 11px;font:500 12.5px/1 var(--f-body);color:var(--ink);cursor:pointer}'
    + '.cx-chip.on{background:var(--paper-2);border-color:var(--ink)}'
    + '.cx-modal{position:fixed;inset:0;z-index:60;background:rgba(30,12,16,.45);display:flex;align-items:flex-end;justify-content:center}'
    + '@media(min-width:700px){.cx-modal{align-items:center}}'
    + '.cx-sheet{background:var(--foam);width:min(620px,100%);max-height:92vh;overflow:auto;border-radius:22px 22px 0 0;padding:18px 18px 22px;box-shadow:0 -10px 40px var(--shadow-deep)}'
    + '@media(min-width:700px){.cx-sheet{border-radius:22px}}'
    + '.cx-sheet h3{margin:0;font:700 28px/1 var(--f-display);color:var(--ink)}'
    + '.cx-sheet .cx-sub{margin:4px 0 12px;font-size:12.5px;color:var(--ink-soft)}'
    + '.cx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}'
    + '.cx-step{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
    + '.cx-hist{margin-top:8px;max-height:220px;overflow:auto;font-size:12.5px;border:1px solid var(--ink-faint);border-radius:10px}'
    + '.cx-hist div{padding:6px 9px;border-top:1px solid var(--ink-faint)}.cx-hist div:first-child{border-top:0}'
    + '.cx-danger{margin-top:16px;padding-top:12px;border-top:1px dashed var(--ink-hair)}';

  /* ── el contenedor, creado una vez ── */
  function build() {
    if (!$('#cx-style')) { var st = d.createElement('style'); st.id = 'cx-style'; st.textContent = CSS; d.head.appendChild(st); }
    node = d.createElement('details');
    node.className = 'sec';
    node.setAttribute('data-sec', 'club');
    node.innerHTML = '<summary><span class="sec-ico">' + ICO + '</span><span>'
      + '<span class="sec-t">Club Bosco</span><br><span class="sec-d">Tarjeta de sellos: clientes, historial, premios, empleados y conexiones.</span></span></summary>'
      + '<div class="sec-body" id="club-body"><p class="help">Ábrelo para cargar el Club.</p></div>';
    node.addEventListener('toggle', function () { if (node.open && !S.loaded && !S.loading) load(); });
    node.addEventListener('click', onClick);
    node.addEventListener('input', onInput);
    node.addEventListener('change', onInput);
    return node;
  }

  function load() {
    S.loading = true;
    $('#club-body', node).innerHTML = '<p class="help">Cargando…</p>';
    api(null, '?a=all').then(function (r) {
      S.loading = false;
      if (r.status === 401) { $('#club-body', node).innerHTML = '<p class="help">Tu sesión terminó. Vuelve a entrar al panel.</p>'; return; }
      S.loaded = true;
      S.ready = !!r.json.ready;
      S.env = r.json.env;
      S.cfg = r.json.config;
      S.staff = r.json.staff || [];
      S.members = r.json.members || 0;
      S.sms = r.json.sms || null;
      S.wallet = r.json.wallet || null;
      paint();
      if (S.ready && S.tab === 'clientes' && !S.stats) loadStats();
    }, function () { S.loading = false; $('#club-body', node).innerHTML = '<p class="help">No se pudo cargar el Club.</p>'; });
  }
  function loadStats() {
    var box = $('#cx-clients', node);
    if (box) box.innerHTML = '<p class="help">Leyendo a todos los socios…</p>';
    return api(null, '?a=stats').then(function (r) {
      if (!r.json.ok) { if (box) box.innerHTML = '<p class="help">No se pudo leer.</p>'; return; }
      S.stats = r.json;
      S.members = r.json.total;
      if (r.json.repaired) toast('Arreglé el directorio del Club: ahora la caja encuentra a las ' + r.json.repaired.members + ' tarjetas.', 'ok');
      if (S.tab === 'clientes') paint();
      else paintTabs();
    }, function () { if (box) box.innerHTML = '<p class="help">Sin conexión.</p>'; });
  }
  function loadHistory() {
    S.histLoading = true;
    var box = $('#cx-history', node);
    if (box) box.innerHTML = '<p class="help">Leyendo el historial…</p>';
    return api({ a: 'history', days: S.histDays }).then(function (r) {
      S.histLoading = false;
      if (!r.json.ok) { if (box) box.innerHTML = '<p class="help">No se pudo leer el historial.</p>'; return; }
      S.hist = r.json;
      if (S.tab === 'historial') paint();
    }, function () { S.histLoading = false; if (box) box.innerHTML = '<p class="help">Sin conexión.</p>'; });
  }

  /* ── pintado ── */
  function paint() {
    $('#club-body', node).innerHTML = S.ready ? bodyReady() : bodySetup();
  }
  function paintTabs() { var t = $('#cx-tabs', node); if (t) t.outerHTML = tabsHTML(); }

  function bodySetup() {
    var vars = (S.env && S.env.candidateVars) || [];
    return '<div class="notice bad" style="margin:0">'
      + '<b>El Club todavía no tiene dónde guardar a los socios.</b><br>'
      + 'Los datos de tus clientes (nombre y teléfono) no pueden ir en el mismo almacén que el menú, porque ése es '
      + '<b>público</b>: cualquiera con la dirección del archivo podría leerlos. El Club necesita uno <b>privado</b>, aparte.'
      + '</div>'
      + '<div class="help" style="font-size:13.5px;line-height:1.6">'
      + '<b style="font-size:14px">Cómo encenderlo (una sola vez, 3 minutos)</b>'
      + '<ol style="padding-left:20px;margin:8px 0 0">'
      + '<li>En Vercel, abre tu proyecto y entra a <b>Storage</b> en el menú lateral.</li>'
      + '<li><b>Create Storage</b> → <b>Blob</b> → <b>Continue</b>.</li>'
      + '<li>En el acceso elige <b>Private</b>. Esta vez sí es privado, al revés que el del menú.</li>'
      + '<li>Nómbralo <b>bosco-club</b>.</li>'
      + '<li>Abre <b>Advanced Options</b> y pon el prefijo <b>CLUB</b>. Así el menú y el Club no se confunden.</li>'
      + '<li>Créalo y conéctalo al proyecto, con <b>Production</b> y <b>Preview</b> marcados.</li>'
      + '<li><b>Deployments</b> → en el de hasta arriba, <b>⋯ → Redeploy</b>.</li>'
      + '</ol>'
      + '<p style="margin:10px 0 0">Si no encuentras <i>Advanced Options</i>, créalo con el nombre que sea: el sistema detecta solo cualquier segundo almacén privado.</p>'
      + '<p style="margin:8px 0 0">Variables que veo ahora: ' + (vars.length ? '<code>' + vars.map(esc).join('</code>, <code>') + '</code>' : 'ninguna de Blob') + '.</p>'
      + '</div>'
      + '<div><button class="btn btn--sm" data-a="reload">Ya lo hice, volver a revisar</button></div>';
  }

  var TABS = [['clientes', 'Clientes'], ['historial', 'Historial'], ['reglas', 'Premios y reglas'], ['empleados', 'Empleados'], ['conexiones', 'SMS y carteras']];
  function tabsHTML() {
    var dups = S.stats && S.stats.duplicates ? S.stats.duplicates.length : 0;
    var conWarn = (S.sms && S.sms.lastError && (!S.sms.lastOk || S.sms.lastError.at > S.sms.lastOk)) ? 1 : 0;
    return '<div class="cx-tabs" id="cx-tabs" role="tablist">' + TABS.map(function (t) {
      var badge = t[0] === 'clientes' && dups ? '<b>' + dups + '</b>' : t[0] === 'conexiones' && conWarn ? '<b>!</b>' : '';
      return '<button type="button" role="tab" class="cx-tab' + (S.tab === t[0] ? ' on' : '') + '" data-a="tab" data-t="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + badge + '</button>';
    }).join('') + '</div>';
  }

  function bodyReady() {
    var head = '<div class="notice" style="margin:0;background:#DCEFE2;color:#1F5A37">'
      + '<b>El Club está encendido.</b> ' + S.members + ' tarjeta' + (S.members === 1 ? '' : 's') + ' hasta ahora. '
      + 'Los clientes abren su tarjeta en <a href="/club" target="_blank" rel="noopener"><b>/club</b></a>; los empleados sellan en '
      + '<a href="/caja" target="_blank" rel="noopener"><b>/caja</b></a>. '
      + '<a href="/qr" target="_blank" rel="noopener"><b>Imprime el QR para el mostrador</b></a>.</div>';
    var body = S.tab === 'historial' ? tabHistory() : S.tab === 'reglas' ? tabRules() : S.tab === 'empleados' ? tabStaff() : S.tab === 'conexiones' ? tabConnections() : tabClients();
    return head + tabsHTML() + body;
  }

  /* ───────────── Clientes ───────────── */
  function tabClients() {
    var s = S.stats;
    if (!s) return '<div id="cx-clients"><p class="help">Leyendo a todos los socios…</p></div>';
    var box = function (b, t) { return '<div class="cx-box"><b>' + b + '</b><span>' + t + '</span></div>'; };
    var q = S.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    var list = s.members.filter(function (m) {
      if (!q) return true;
      return (m.name || '').toLowerCase().indexOf(q) > -1 || (m.pet || '').toLowerCase().indexOf(q) > -1
        || m.code.toLowerCase().indexOf(q) > -1 || (qd.length >= 3 && String(m.phone || '').replace(/\D/g, '').indexOf(qd) > -1);
    });
    var dupPhones = {};
    (s.duplicates || []).forEach(function (g) { dupPhones[g.phone] = g.members.length; });
    return '<div id="cx-clients" style="display:grid;gap:12px">'
      + '<div class="cx-boxes">' + box(s.total, 'tarjetas') + box(s.new30, 'nuevas (30 d)') + box(s.active30, 'vinieron (30 d)')
      + box(s.stamps30, 'sellos (30 d)') + box(s.redeem30, 'premios (30 d)') + box(s.redeemAll, 'premios en total') + '</div>'
      + dupsHTML(s.duplicates || [])
      + (s.risk.length ? '<p class="cx-lead"><b>' + s.risk.length + ' socio(s) sin venir en 14 días o más:</b> '
        + s.risk.slice(0, 8).map(function (r) { return esc(r.name || r.code) + ' (' + r.days + ' d)'; }).join(' · ') + (s.risk.length > 8 ? '…' : '') + '</p>' : '')
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
      + '<input class="cx-search" id="cx-q" type="search" placeholder="Buscar por nombre, perrito, código o celular" value="' + esc(S.q) + '">'
      + '<button class="btn btn--ghost btn--sm" data-a="stats">Actualizar</button>'
      + '<button class="btn btn--ghost btn--sm" data-a="csv">Descargar (Excel/CSV)</button></div>'
      + '<p class="cx-lead">Toca a un cliente para ver su historial, corregir sus datos, darle o quitarle sellos, o borrar su tarjeta.</p>'
      + (list.length ? '<div class="cx-table"><table><thead><tr>'
        + ['Socio', 'Perrito', 'Celular', 'Sellos', 'Visitas', 'Premios', 'Última visita', 'Código'].map(function (h) { return '<th>' + h + '</th>'; }).join('')
        + '</tr></thead><tbody>'
        + list.map(function (m) {
          var dup = dupPhones[normP(m.phone)];
          return '<tr class="cx-row" data-a="open" data-code="' + esc(m.code) + '">'
            + td(m.name || '—') + td(m.pet || '') + '<td>' + esc(phoneTxt(m)) + (dup ? ' <span class="cx-pill bad" title="Este celular tiene ' + dup + ' tarjetas">×' + dup + '</span>' : '') + '</td>'
            + td(m.points) + td(m.visits) + td(m.redeemed) + td(when(m.last)) + td(m.code) + '</tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="help">' + (q ? 'Nadie coincide con «' + esc(S.q) + '».' : 'Todavía no hay socios. En cuanto alguien abra su tarjeta en /club aparecerá aquí.') + '</p>')
      + '</div>';
  }
  function normP(p) { p = String(p || ''); if (/^\d{10}$/.test(p)) p = '+52' + p; return p; }
  function dupsHTML(groups) {
    if (!groups.length) return '';
    return '<div class="cx-warn"><b>' + groups.length + ' celular' + (groups.length === 1 ? ' tiene' : 'es tienen') + ' más de una tarjeta.</b> '
      + 'Pasó porque, si el registro fallaba a medias, el sistema no «veía» la tarjeta ya creada y el cliente se registraba otra vez. '
      + 'Ya está corregido para que no vuelva a pasar. Une cada grupo en una sola tarjeta: se queda la más usada y recibe los sellos que el cliente ganó en las demás '
      + '(sin contar los sellos de bienvenida repetidos). Las otras se borran.'
      + groups.map(function (g, gi) {
        var keep = g.members[0];
        return '<div class="cx-dup"><b>' + esc(phoneTxt({ phone: g.phone })) + '</b> · ' + g.members.length + ' tarjetas'
          + '<table><thead><tr><th></th><th>Código</th><th>Nombre</th><th>Sellos</th><th>Visitas</th><th>Alta</th></tr></thead><tbody>'
          + g.members.map(function (m, i) {
            return '<tr><td>' + (i === 0 ? '<span class="cx-pill ok">se queda</span>' : '<span class="cx-pill">se une</span>') + '</td>'
              + td(m.code) + td((m.name || '') + (m.pet ? ' · ' + m.pet : '')) + td(m.points) + td(m.visits) + td(fmtDate(m.joined)) + '</tr>';
          }).join('') + '</tbody></table>'
          + '<button class="btn btn--sm" data-a="merge" data-g="' + gi + '" type="button">Unir en ' + esc(keep.code) + ' (' + esc(keep.name || keep.pet || 'socio') + ')</button></div>';
      }).join('') + '</div>';
  }

  /* la ficha de un cliente: datos, sellos, historial y borrar */
  function openMember(code) {
    var el = d.createElement('div');
    el.className = 'cx-modal';
    el.innerHTML = '<div class="cx-sheet" role="dialog" aria-modal="true"><p class="help">Cargando…</p></div>';
    d.body.appendChild(el);
    function close() { el.remove(); d.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    d.addEventListener('keydown', onKey);
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    api({ a: 'member', code: code }).then(function (r) {
      if (!r.json.ok) { $('.cx-sheet', el).innerHTML = '<p class="help">No encontré esa tarjeta.</p><button class="btn btn--sm" type="button" data-x>Cerrar</button>'; $('[data-x]', el).onclick = close; return; }
      var m = r.json.member;
      var sp = splitMx(m.phone);
      $('.cx-sheet', el).innerHTML = '<h3>' + esc(m.name || m.pet || 'Socio') + '</h3>'
        + '<p class="cx-sub">Código <b>' + esc(m.code) + '</b> · socio desde ' + esc(fmtDate(m.createdAt)) + ' · '
        + (m.phoneOk ? '<span class="cx-pill ok">celular confirmado por SMS</span>' : '<span class="cx-pill">celular sin confirmar</span>')
        + (m.apple ? ' · Apple Wallet' : '') + (m.google ? ' · Google Wallet' : '') + '</p>'
        + '<div class="cx-boxes" style="margin-bottom:12px">'
        + '<div class="cx-box"><b>' + m.points + '</b><span>sellos ahora</span></div>'
        + '<div class="cx-box"><b>' + m.totalStamps + '</b><span>sellos en total</span></div>'
        + '<div class="cx-box"><b>' + m.totalRedeemed + '</b><span>premios</span></div></div>'
        + '<div class="cx-h">Datos</div>'
        + '<div class="cx-grid" style="margin-top:6px">'
        + '<label class="field"><span>Nombre</span><input class="in" id="mx-n" maxlength="40" value="' + esc(m.name) + '"></label>'
        + '<label class="field"><span>Perrito</span><input class="in" id="mx-p" maxlength="40" value="' + esc(m.pet) + '"></label>'
        + '<label class="field"><span>Celular</span><input class="in" id="mx-t" type="tel" inputmode="tel" maxlength="20" value="' + esc(sp) + '" placeholder="771 123 4567"></label></div>'
        + '<p class="help" style="margin:6px 0 0">Si cambias el celular aquí, queda «sin confirmar» hasta que el cliente entre con un código por SMS.</p>'
        + '<div style="margin-top:8px"><button class="btn btn--fill btn--sm" type="button" id="mx-save">Guardar datos</button></div>'
        + '<div class="cx-h" style="margin-top:14px">Sellos</div>'
        + '<p class="help" style="margin:4px 0 6px">Para corregir un error del mostrador. Queda anotado en el historial.</p>'
        + '<div class="cx-step"><button class="btn btn--sm" type="button" data-n="-1">− 1</button><button class="btn btn--sm" type="button" data-n="1">+ 1</button>'
        + '<input class="in" id="mx-why" maxlength="80" placeholder="Motivo (opcional)" style="flex:1;min-width:160px"></div>'
        + '<div class="cx-h" style="margin-top:14px">Historial de la tarjeta</div>'
        + '<div class="cx-hist">' + ((m.history || []).length ? m.history.map(function (h) { return '<div>' + esc(fmtDate(h.t, true)) + ' · ' + esc(histText(h)) + '</div>'; }).join('') : '<div>Sin movimientos.</div>') + '</div>'
        + '<div class="cx-danger"><button class="btn btn--danger btn--sm" type="button" id="mx-del">Borrar esta tarjeta</button>'
        + '<span class="help" style="margin-left:8px">Se pierden sus sellos. Úsalo si el cliente lo pide o si es una tarjeta de prueba.</span></div>'
        + '<div style="margin-top:14px;text-align:right"><button class="btn btn--ghost btn--sm" type="button" data-x>Cerrar</button></div>';
      $$('[data-x]', el).forEach(function (b) { b.onclick = close; });
      $('#mx-save', el).onclick = function () {
        var b = this; b.disabled = true; b.textContent = 'Guardando…';
        api({ a: 'edit', code: m.code, name: $('#mx-n', el).value, pet: $('#mx-p', el).value, phone: $('#mx-t', el).value }).then(function (x) {
          b.disabled = false; b.textContent = 'Guardar datos';
          if (!x.json.ok) {
            toast(x.json.error === 'telefono-existe' ? 'Ese celular ya es de otra tarjeta (' + (x.json.owner || '') + '). Si es la misma persona, únelas desde «Clientes».'
              : x.json.error === 'telefono' ? 'Revisa el celular (10 dígitos, o +código del país).' : x.json.error === 'nombre' ? 'Escribe un nombre o el del perrito.' : 'No se pudo guardar.', 'bad');
            return;
          }
          toast('Datos guardados.', 'ok'); close(); refreshAfterChange();
        }, function () { b.disabled = false; b.textContent = 'Guardar datos'; toast('Sin conexión.', 'bad'); });
      };
      $$('[data-n]', el).forEach(function (b) {
        b.onclick = function () {
          var n = +b.getAttribute('data-n');
          if (n < 0 && m.points <= 0) { toast('Esta tarjeta ya está en 0 sellos.', 'bad'); return; }
          b.disabled = true;
          api({ a: 'adjust', code: m.code, n: n, why: $('#mx-why', el).value }).then(function (x) {
            b.disabled = false;
            if (!x.json.ok) { toast('No se pudo cambiar.', 'bad'); return; }
            toast((n > 0 ? 'Sumé' : 'Quité') + ' 1 sello. Ahora tiene ' + x.json.points + '.', 'ok');
            close(); refreshAfterChange(); openMember(m.code);
          }, function () { b.disabled = false; toast('Sin conexión.', 'bad'); });
        };
      });
      $('#mx-del', el).onclick = function () {
        var who = m.name || m.pet || m.code;
        var typed = prompt('Vas a borrar la tarjeta de ' + who + ' con ' + m.points + ' sellos. No se puede deshacer.\n\nEscribe BORRAR para confirmar:');
        if (!typed || typed.trim().toUpperCase() !== 'BORRAR') return;
        api({ a: 'forget', code: m.code }).then(function (x) {
          if (!x.json.ok) { toast('No se pudo borrar.', 'bad'); return; }
          toast('Tarjeta borrada.', 'ok'); close(); refreshAfterChange();
        }, function () { toast('Sin conexión.', 'bad'); });
      };
    }, function () { $('.cx-sheet', el).innerHTML = '<p class="help">Sin conexión.</p>'; });
  }
  function refreshAfterChange() { S.hist = null; loadStats(); }
  function splitMx(p) { p = String(p || ''); return /^\+52\d{10}$/.test(p) ? p.slice(3) : p; }

  /* ───────────── Historial ───────────── */
  var EV = {
    join: ['🆕', 'Nueva tarjeta'], stamp: ['☕', 'Sello'], redeem: ['🎁', 'Premio entregado'], adjust: ['✏️', 'Sellos a mano'],
    note: ['📝', 'Nota'], merge: ['🔗', 'Tarjetas unidas'], edit: ['✏️', 'Datos corregidos'], forget: ['🗑', 'Tarjeta borrada'],
    repair: ['🛠', 'Mantenimiento'], sms: ['📨', 'Código enviado'], 'sms-frenado': ['⛔', 'Código NO enviado'], error: ['⚠️', 'Error']
  };
  var FILTERS = [['todo', 'Todo'], ['altas', 'Altas'], ['sellos', 'Sellos'], ['premios', 'Premios'], ['panel', 'Cambios del panel'], ['sms', 'SMS'], ['problemas', 'Problemas']];
  function passFilter(it) {
    var f = S.histFilter, t = it.type;
    return f === 'todo' ? true : f === 'altas' ? t === 'join' : f === 'sellos' ? t === 'stamp' || t === 'adjust' : f === 'premios' ? t === 'redeem'
      : f === 'panel' ? ['adjust', 'edit', 'forget', 'merge', 'repair'].indexOf(t) > -1 || (t === 'note' && it.who === 'Panel')
        : f === 'sms' ? t === 'sms' || t === 'sms-frenado' : f === 'problemas' ? t === 'sms-frenado' || t === 'error' : true;
  }
  function tabHistory() {
    if (!S.hist) { if (!S.histLoading) setTimeout(loadHistory, 0); return '<div id="cx-history"><p class="help">Leyendo el historial…</p></div>'; }
    var h = S.hist, s = h.summary;
    var box = function (b, t) { return '<div class="cx-box"><b>' + b + '</b><span>' + t + '</span></div>'; };
    var items = h.items.filter(passFilter);
    return '<div id="cx-history" style="display:grid;gap:12px">'
      + '<p class="cx-lead">Todo lo que pasó en el Club: quién se registró, cuántos sellos se dieron y a qué tarjetas, qué premios se entregaron y quién lo hizo.</p>'
      + '<div class="cx-chips">' + [[1, 'Hoy'], [7, '7 días'], [30, '30 días'], [90, '90 días']].map(function (o) {
        return '<button type="button" class="cx-chip' + (S.histDays === o[0] ? ' on' : '') + '" data-a="hdays" data-d="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '<button type="button" class="cx-chip" data-a="hreload">Actualizar</button></div>'
      + '<div class="cx-boxes">' + box(s.joins, 'tarjetas nuevas') + box(s.stamps, 'sellos dados') + box(s.redeems, 'premios') + box(s.smsSent, 'SMS enviados')
      + box(s.smsBlocked, 'SMS frenados') + box(s.errors, 'errores') + '</div>'
      + (s.smsBlocked || s.errors ? '<p class="cx-warn" style="margin:0">Hubo ' + (s.smsBlocked ? s.smsBlocked + ' código(s) que no se enviaron' : '') + (s.smsBlocked && s.errors ? ' y ' : '') + (s.errors ? s.errors + ' error(es)' : '')
        + ' en este periodo. Toca «Problemas» abajo para ver por qué.</p>' : '')
      + (h.byWho.length ? '<div><div class="cx-h">Por empleado</div><div class="cx-table" style="max-height:none;margin-top:6px"><table><thead><tr><th>Empleado</th><th>Visitas selladas</th><th>Sellos</th><th>Premios entregados</th></tr></thead><tbody>'
        + h.byWho.map(function (w) { return '<tr>' + td(w.who) + td(w.visits) + td(w.stamps) + td(w.redeems) + '</tr>'; }).join('') + '</tbody></table></div></div>' : '')
      + (h.byDay.length > 1 ? '<div><div class="cx-h">Por día</div><div class="cx-table" style="max-height:220px;margin-top:6px"><table><thead><tr><th>Día</th><th>Tarjetas nuevas</th><th>Sellos</th><th>Premios</th></tr></thead><tbody>'
        + h.byDay.map(function (x) { return '<tr>' + td(fmtDay(x.day)) + td(x.joins) + td(x.stamps) + td(x.redeems) + '</tr>'; }).join('') + '</tbody></table></div></div>' : '')
      + '<div class="cx-h">Movimientos</div>'
      + '<div class="cx-chips">' + FILTERS.map(function (f) { return '<button type="button" class="cx-chip' + (S.histFilter === f[0] ? ' on' : '') + '" data-a="hfilter" data-f="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>'
      + (items.length ? '<div class="cx-feed">' + items.slice(0, 400).map(evHTML).join('') + '</div>' : '<p class="help">Nada en este periodo.</p>')
      + '</div>';
  }
  function evHTML(it) {
    var e = EV[it.type] || ['•', it.type];
    var who = it.name ? (it.code ? '<button type="button" class="lnk" data-a="open" data-code="' + esc(it.code) + '">' + esc(it.name) + '</button>' : esc(it.name)) : (it.code ? '<button type="button" class="lnk" data-a="open" data-code="' + esc(it.code) + '">' + esc(it.code) + '</button>' : '');
    var txt;
    if (it.type === 'stamp') txt = '<b>+' + it.n + ' sello' + (it.n === 1 ? '' : 's') + '</b> a ' + who + (it.pet ? ' (con perrito)' : '') + (it.ov ? ' · se saltó la espera' : '') + (it.who ? ' · por ' + esc(it.who) : '');
    else if (it.type === 'join') txt = '<b>Nueva tarjeta</b>: ' + who + (it.n ? ' · ' + it.n + ' sello(s) de bienvenida' : '');
    else if (it.type === 'redeem') txt = '<b>Premio</b> «' + esc(it.label || '') + '» a ' + who + (it.who ? ' · entregó ' + esc(it.who) : '');
    else if (it.type === 'adjust') txt = '<b>' + (it.n > 0 ? '+' : '') + it.n + ' sello(s) a mano</b> en ' + who + (it.msg ? ' · ' + esc(it.msg) : '') + ' · ' + esc(it.who || 'Panel');
    else if (it.type === 'sms') txt = 'Código enviado al celular ' + esc(it.tail || '') + ' (' + (it.purpose === 'login' ? 'para volver a entrar' : it.purpose === 'phone' ? 'para cambiar de celular' : 'para registrarse') + ')';
    else if (it.type === 'sms-frenado') txt = '<b>No se envió el código</b> al celular ' + esc(it.tail || '') + ': ' + esc(it.why || '');
    else if (it.type === 'error') txt = '<b>Error</b> en «' + esc(it.what || '') + '»: ' + esc(it.msg || '');
    else txt = '<b>' + esc(e[1]) + '</b>' + (who ? ': ' + who : '') + (it.label ? ' · ' + esc(it.label) : '') + (it.msg ? ' · ' + esc(it.msg) : '') + (it.who && it.type !== 'note' ? ' · ' + esc(it.who) : '');
    var bad = it.type === 'sms-frenado' || it.type === 'error';
    return '<div class="cx-ev' + (bad ? ' bad' : '') + '"><i>' + e[0] + '</i><span>' + txt + '</span><small>' + esc(fmtDate(it.t, true)) + '</small></div>';
  }
  function histText(h) {
    var n = h.n || 0;
    return h.type === 'join' ? 'Se creó la tarjeta' + (n ? ' (+' + n + ' de bienvenida)' : '')
      : h.type === 'stamp' ? '+' + n + ' sello' + (n === 1 ? '' : 's') + (h.pet ? ' con perrito' : '') + (h.who ? ' · ' + h.who : '') + (h.ov ? ' · se saltó la espera' : '')
        : h.type === 'redeem' ? 'Premio: ' + (h.label || '') + (h.who ? ' · ' + h.who : '')
          : h.type === 'adjust' ? (n > 0 ? '+' : '') + n + ' a mano · ' + (h.who || 'Panel')
            : h.type === 'merge' ? (h.label || 'Tarjeta unida') + ' (+' + n + ')'
              : (h.label || h.type) + (h.who ? ' · ' + h.who : '');
  }

  /* ───────────── Premios y reglas ───────────── */
  function tabRules() {
    var c = S.cfg;
    return '<p class="cx-lead">Cómo se ganan los sellos, qué premios hay y qué dice la tarjeta. Los cambios se ven en las tarjetas de los clientes en cuanto tocas <b>Guardar</b>.</p>'
      + '<div class="cx-h">Cómo se juntan los sellos</div>'
      + '<div class="row row--auto">'
      + num('stampsPerVisit', 'Sellos por visita', c.stampsPerVisit, 1, 5)
      + num('petBonus', 'Extra si trae perrito', c.petBonus, 0, 5)
      + num('welcomeStamps', 'Sellos de regalo al registrarse', c.welcomeStamps, 0, 5)
      + num('cooldownMin', 'Minutos mínimos entre sellos', c.cooldownMin, 0, 1440)
      + '</div>'
      + '<p class="help">Los “minutos entre sellos” evitan que una misma persona junte varios sellos en la misma compra. '
      + 'El barista puede saltárselo si de verdad es una compra nueva, y queda registrado en el historial.</p>'
      + '<div class="hint-row">' + tog('askPhone', c.askPhone, 'Pedir celular al registrarse (sirve para los avisos y para recuperar la tarjeta)') + '</div>'
      + '<div class="cx-h" style="margin-top:8px">Premios</div>'
      + '<p class="help" style="margin:0">El premio con más sellos es la meta: al canjearlo la tarjeta vuelve a empezar. Los premios intermedios (como el del perrito) se canjean sin quitar sellos.</p>'
      + '<div id="rw" style="display:grid;gap:10px">' + (c.rewards || []).map(reward).join('') + '</div>'
      + '<div><button class="btn btn--sm" data-a="addrw">+ Agregar premio</button></div>'
      + '<div class="cx-h" style="margin-top:8px">Textos de la tarjeta</div>'
      + '<div class="row row--2">' + txt('cardTitle', 'Título', c.cardTitle, 'Club Bosco') + txt('cardLine', 'Frase', c.cardLine, 'Tu café de siempre, premiado.') + '</div>'
      + '<label class="field"><span>Aviso de privacidad</span><textarea class="in" data-c="privacy" rows="4">' + esc(c.privacy) + '</textarea></label>'
      + '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:4px">'
      + '<button class="btn btn--fill" data-a="save" id="club-save"' + (S.dirty ? '' : ' disabled') + '>Guardar cambios del Club</button>'
      + '<span class="help" id="club-dirty">' + (S.dirty ? 'Hay cambios sin guardar.' : 'Todo guardado.') + '</span></div>';
  }

  /* ───────────── Empleados ───────────── */
  function tabStaff() {
    return '<p class="cx-lead">Quién puede entrar a <b>/caja</b> para dar sellos y entregar premios. Cada quien con su PIN: así el historial dice quién selló y quién entregó cada premio.</p>'
      + '<div id="st" style="display:grid;gap:8px">' + (S.staff.length ? S.staff.map(emp).join('') : '<p class="empty-cat">Todavía no hay empleados. Agrega uno para que puedan usar /caja.</p>') + '</div>'
      + '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center">'
      + '<button class="btn btn--sm" data-a="addemp">+ Agregar empleado</button>'
      + '<button class="btn btn--fill btn--sm" data-a="saveemp"' + (S.staffDirty ? '' : ' disabled') + '>Guardar empleados</button></div>'
      + '<p class="help">El PIN es de 4 a 8 dígitos y se guarda cifrado; si alguien lo olvida, escribe uno nuevo y guarda. El interruptor apaga el acceso sin borrar a la persona.</p>';
  }

  /* ───────────── SMS y carteras ───────────── */
  function tabConnections() { return integrations(); }
  function integrations() {
    var sm = S.sms || {}, w = S.wallet || {};
    function row(ok, title, okText, missText, vars) {
      return '<li style="margin:6px 0"><b>' + (ok ? '✅ ' : '⚠️ ') + title + '.</b> ' + (ok ? okText : missText
        + (vars && vars.length ? ' Faltan en Vercel: <code>' + vars.map(esc).join('</code>, <code>') + '</code>.' : '')) + '</li>';
    }
    return '<div class="notice" style="margin:0;background:#FBF1D8;color:#5B3A0C"><ul style="margin:0;padding-left:4px;list-style:none;font-size:13.5px;line-height:1.5">'
      + row(smsLive(sm), 'Mensajes SMS', 'Se confirma el celular al registrarse y los clientes pueden volver a entrar con un código.',
        sm.mode === 'dev' ? 'Modo de prueba: el código aparece en pantalla en lugar de enviarse.' : 'Sin conectar: el registro funciona pero no confirma el celular, y para volver a entrar hay que ir a caja.', sm.missing)
      + smsTools(sm)
      + row(!!w.apple, 'Apple Wallet', 'Los clientes con iPhone pueden guardar su tarjeta y ver sus sellos al día.', 'Sin conectar: el botón no aparece. Los pasos están en el README, sección «Apple Wallet paso a paso».', w.appleMissing)
      + row(!!w.google, 'Google Wallet', 'Los clientes con Android pueden guardar su tarjeta y ver sus sellos al día.', 'Sin conectar: el botón no aparece.', w.googleMissing)
      + '</ul><p style="margin:8px 0 0;font-size:12.5px">Los pasos para conectarlos están en el README, sección «Conectar SMS y carteras».</p></div>';
  }

  /* con SMS conectado: desde dónde sale, cómo le fue al último envío y un SMS de prueba */
  function smsLive(sm) { return sm.mode === 'sns' || sm.mode === 'twilio'; }
  function smsTools(sm) {
    if (!smsLive(sm)) return '';
    function when2(iso) { try { return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return iso; } }
    var last = sm.lastError && (!sm.lastOk || sm.lastError.at > sm.lastOk)
      ? '<span style="color:#9A2B27"><b>Último envío falló</b> (' + esc(when2(sm.lastError.at)) + '): ' + esc(sm.lastError.why) + '</span>'
      : sm.lastOk ? 'Último envío correcto: ' + esc(when2(sm.lastOk)) + '.' : 'Todavía no se ha enviado ningún SMS.';
    /* la defensa contra SMS pumping: cuánto se mandó hoy, por país, y lo que frenó */
    var g = sm.guard || null, guard = '';
    if (g) {
      var price = sm.mode === 'sns' ? 0.10 : 0.1819;
      var home = (g.countries || []).filter(function (c) { return c.cc === g.home; })[0] || { sent: 0 };
      guard = '<span style="display:block;margin-top:8px"><b>Hoy:</b> ' + g.total + ' de ' + g.limits.dailyMax + ' SMS permitidos'
        + ' · México ≈ US$' + (home.sent * price).toFixed(2) + '.'
        + ((g.countries || []).length ? ' Por país: ' + g.countries.map(function (c) { return '+' + esc(c.cc) + ' ' + c.sent + ' enviados / ' + c.ok + ' confirmados'; }).join(' · ') + '.' : '') + '</span>'
        + (g.homePause ? '<span style="display:block;margin-top:6px;color:#9A2B27"><b>SMS en pausa</b> hasta ' + esc(when2(new Date(g.homePause.until).toISOString())) + ': ' + esc(g.homePause.why) + ' <button class="btn btn--ghost btn--sm" data-a="smsunblock" data-cc="' + esc(g.home) + '" type="button">Reanudar</button></span>' : '')
        + (g.blocked || []).map(function (b) {
          return '<span style="display:block;margin-top:6px;color:#9A2B27"><b>+' + esc(b.cc) + ' bloqueado</b> hasta ' + esc(when2(new Date(b.until).toISOString())) + ': ' + esc(b.why)
            + ' <button class="btn btn--ghost btn--sm" data-a="smsunblock" data-cc="' + esc(b.cc) + '" type="button">Desbloquear</button></span>';
        }).join('')
        + ((g.events || []).length ? '<details style="margin-top:6px"><summary>Lo que hizo la defensa (' + g.events.length + ')</summary>'
          + g.events.map(function (e) { return '<span style="display:block">' + esc(when2(e.t)) + ' · ' + esc(e.msg) + '</span>'; }).join('') + '</details>' : '');
    }
    return '<li style="margin:2px 0 10px 22px;font-size:13px">'
      + (sm.from ? 'Sale por <b>' + esc(sm.from) + '</b>. ' : '') + last + guard
      + '<span style="display:block;margin-top:6px">Los códigos que <b>no</b> salieron, y por qué, aparecen en <b>Historial → Problemas</b>.</span>'
      + '<span style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id="sms-to" type="tel" inputmode="tel" placeholder="Tu celular (10 dígitos o +código)" '
      + 'style="flex:1;min-width:200px;min-height:40px;padding:0 12px;border:1.5px solid rgba(141,76,18,.3);border-radius:12px;font:inherit">'
      + '<button class="btn btn--sm" data-a="smstest" type="button">Enviar SMS de prueba</button></span>'
      + '<span id="sms-res" style="display:block;margin-top:6px"></span></li>';
  }

  /* ── piezas de formulario ── */
  function num(k, label, v, lo, hi) {
    return '<label class="field"><span>' + esc(label) + '</span><input class="in" type="number" inputmode="numeric" data-c="' + k + '" value="' + Number(v) + '" min="' + lo + '" max="' + hi + '"></label>';
  }
  function txt(k, label, v, ph) {
    return '<label class="field"><span>' + esc(label) + '</span><input class="in" data-c="' + k + '" value="' + esc(v) + '" placeholder="' + esc(ph) + '"></label>';
  }
  function tog(k, v, label) {
    return '<label class="toggle"><input type="checkbox" data-c="' + k + '" data-type="bool"' + (v ? ' checked' : '') + '><i></i><span>' + esc(label) + '</span></label>';
  }
  function reward(r, i) {
    return '<div class="card-ed" data-rw="' + i + '" style="padding:12px">'
      + '<div class="row row--3">'
      + '<label class="field"><span>Premio</span><input class="in" data-rk="name" data-i="' + i + '" value="' + esc(r.name) + '"></label>'
      + '<label class="field"><span>Sellos necesarios</span><input class="in" type="number" inputmode="numeric" min="1" max="99" data-rk="points" data-i="' + i + '" value="' + Number(r.points) + '"></label>'
      + '<label class="field"><span>Para quién</span><select data-rk="kind" data-i="' + i + '"><option value="drink"' + (r.kind !== 'pet' ? ' selected' : '') + '>Para el cliente</option><option value="pet"' + (r.kind === 'pet' ? ' selected' : '') + '>Para el perrito</option></select></label>'
      + '</div>'
      + '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
      + '<label class="toggle"><input type="checkbox" data-rk="active" data-i="' + i + '"' + (r.active !== false ? ' checked' : '') + '><i></i><span>Activo</span></label>'
      + '<button class="btn btn--danger btn--sm" data-a="delrw" data-i="' + i + '" style="margin-left:auto">Quitar premio</button></div></div>';
  }
  function emp(e, i) {
    return '<div class="item" data-emp="' + i + '" style="grid-template-columns:minmax(0,1fr) 150px auto auto">'
      + '<input class="in" data-ek="name" data-i="' + i + '" value="' + esc(e.name) + '" placeholder="Nombre">'
      + '<input class="in" data-ek="pin" data-i="' + i + '" inputmode="numeric" maxlength="8" placeholder="' + (e.id ? 'PIN nuevo…' : 'PIN (4 a 8 dígitos)') + '" autocomplete="off">'
      + '<label class="toggle" title="Puede entrar a la caja"><input type="checkbox" data-ek="active" data-i="' + i + '"' + (e.active !== false ? ' checked' : '') + '><i></i></label>'
      + '<button class="ibtn ibtn--sm ibtn--danger" data-a="delemp" data-i="' + i + '" aria-label="Quitar empleado">🗑</button></div>';
  }
  function phoneTxt(m) {
    var p = String(m.phone || '');
    if (!p) return '';
    if (/^\d{10}$/.test(p)) p = '+52' + p;
    var t = /^\+52\d{10}$/.test(p) ? p.slice(3, 6) + ' ' + p.slice(6, 9) + ' ' + p.slice(9) : p;
    return t + (m.phoneOk ? ' ✓' : '');
  }
  function td(v) { return '<td>' + esc(v) + '</td>'; }
  function when(iso) {
    if (!iso) return '—';
    var dd = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return dd === 0 ? 'hoy' : dd === 1 ? 'ayer' : 'hace ' + dd + ' d';
  }
  function fmtDate(iso, withTime) {
    if (!iso) return '—';
    try {
      var o = { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short' };
      if (withTime) { o.hour = 'numeric'; o.minute = '2-digit'; } else o.year = 'numeric';
      return new Intl.DateTimeFormat('es-MX', o).format(new Date(iso));
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function fmtDay(day) {
    try { return new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z')); } catch (e) { return day; }
  }

  /* ── edición ── */
  function markDirty() {
    S.dirty = true;
    var b = $('#club-save', node), t = $('#club-dirty', node);
    if (b) b.disabled = false;
    if (t) t.textContent = 'Hay cambios sin guardar.';
  }
  var qT = 0;
  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.id === 'cx-q') {
      S.q = t.value;
      clearTimeout(qT);
      qT = setTimeout(function () {
        var pos = t.selectionStart;
        paint();
        var n = $('#cx-q', node); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* nada */ } }
      }, 250);
      return;
    }
    var c = t.getAttribute('data-c'), rk = t.getAttribute('data-rk'), ek = t.getAttribute('data-ek');
    if (c) {
      S.cfg[c] = t.getAttribute('data-type') === 'bool' ? !!t.checked : (t.type === 'number' ? Number(t.value) : t.value);
      markDirty();
    } else if (rk) {
      var r = S.cfg.rewards[+t.getAttribute('data-i')];
      if (!r) return;
      if (rk === 'active') r.active = !!t.checked;
      else if (rk === 'points') r.points = Number(t.value);
      else r[rk] = t.value;
      if (rk === 'name' && !r.id) r.id = '';
      markDirty();
    } else if (ek) {
      var emp2 = S.staff[+t.getAttribute('data-i')];
      if (!emp2) return;
      emp2[ek] = ek === 'active' ? !!t.checked : t.value;
      S.staffDirty = true;
      var sb = $('[data-a="saveemp"]', node);
      if (sb) sb.disabled = false;
    }
  }
  function onClick(e) {
    var b = e.target.closest ? e.target.closest('[data-a]') : null;
    if (!b || !node.contains(b)) return;
    var a = b.getAttribute('data-a');

    if (a === 'reload') { S.loaded = false; load(); return; }
    if (a === 'tab') {
      S.tab = b.getAttribute('data-t');
      paint();
      if (S.tab === 'clientes' && !S.stats) loadStats();
      return;
    }
    if (a === 'open') { openMember(b.getAttribute('data-code')); return; }
    if (a === 'hdays') { S.histDays = +b.getAttribute('data-d'); S.hist = null; paint(); return; }
    if (a === 'hreload') { S.hist = null; paint(); return; }
    if (a === 'hfilter') { S.histFilter = b.getAttribute('data-f'); paint(); return; }

    if (a === 'merge') {
      var g = S.stats.duplicates[+b.getAttribute('data-g')];
      var keep = g.members[0], rest = g.members.slice(1);
      if (!confirm('¿Unir ' + g.members.length + ' tarjetas en ' + keep.code + ' (' + (keep.name || keep.pet || 'socio') + ')?\n\n'
        + 'Se borran: ' + rest.map(function (m) { return m.code; }).join(', ') + '.\nSus sellos ganados pasan a ' + keep.code + '. No se puede deshacer.')) return;
      b.disabled = true; b.textContent = 'Uniendo…';
      api({ a: 'merge', keep: keep.code, codes: rest.map(function (m) { return m.code; }) }).then(function (r) {
        if (!r.json.ok) { b.disabled = false; b.textContent = 'Reintentar'; toast('No se pudieron unir.', 'bad'); return; }
        toast('Listo: ' + r.json.merged + ' tarjeta(s) unidas. Ahora tiene ' + r.json.points + ' sellos.', 'ok');
        refreshAfterChange();
      }, function () { b.disabled = false; b.textContent = 'Reintentar'; toast('Sin conexión.', 'bad'); });
      return;
    }

    if (a === 'smsunblock') {
      b.disabled = true;
      api({ a: 'sms-unblock', cc: b.getAttribute('data-cc') }).then(function () { toast('Listo, desbloqueado.', 'ok'); S.loaded = false; load(); }, function () { b.disabled = false; toast('Sin conexión.', 'bad'); });
      return;
    }

    if (a === 'smstest') {
      var to = $('#sms-to', node), out = $('#sms-res', node);
      if (!to.value.trim()) { to.focus(); return; }
      b.disabled = true; b.textContent = 'Enviando…'; out.textContent = '';
      api({ a: 'sms-test', phone: to.value.trim() }).then(function (r) {
        b.disabled = false; b.textContent = 'Enviar SMS de prueba';
        out.innerHTML = r.json.ok ? '<b style="color:#1F5A37">✅ Enviado.</b> Revisa ese celular: debe llegar en unos segundos.'
          : '<b style="color:#9A2B27">No salió.</b> ' + esc(r.json.why || 'Error desconocido.');
      }, function () { b.disabled = false; b.textContent = 'Enviar SMS de prueba'; out.textContent = 'Sin conexión.'; });
      return;
    }

    if (a === 'addrw') { S.cfg.rewards.push({ id: '', name: 'Nuevo premio', points: 10, kind: 'drink', active: true }); markDirty(); paint(); return; }
    if (a === 'delrw') {
      if (S.cfg.rewards.length < 2) { toast('Deja al menos un premio.', 'bad'); return; }
      S.cfg.rewards.splice(+b.getAttribute('data-i'), 1); markDirty(); paint(); return;
    }
    if (a === 'save') {
      b.disabled = true;
      b.textContent = 'Guardando…';
      api({ a: 'config', config: S.cfg }).then(function (r) {
        b.textContent = 'Guardar cambios del Club';
        if (!r.json.ok) { b.disabled = false; toast('No se pudo guardar el Club.', 'bad'); return; }
        S.cfg = r.json.config;
        S.dirty = false;
        paint();
        toast('Club guardado. Los clientes lo ven al abrir su tarjeta.', 'ok');
      }, function () { b.disabled = false; b.textContent = 'Guardar cambios del Club'; toast('Sin conexión.', 'bad'); });
      return;
    }

    if (a === 'addemp') {
      S.staff.push({ id: '', name: '', active: true, pin: '' });
      S.staffDirty = true;
      paint();
      var ins = $$('[data-ek="name"]', node).pop();
      if (ins) ins.focus();
      return;
    }
    if (a === 'delemp') {
      var i = +b.getAttribute('data-i');
      if (!confirm('¿Quitar a ' + (S.staff[i].name || 'este empleado') + '? Ya no podrá entrar a la caja.')) return;
      S.staff.splice(i, 1);
      S.staffDirty = true;
      paint();
      saveStaff($('[data-a="saveemp"]', node));
      return;
    }
    if (a === 'saveemp') { saveStaff(b); return; }

    if (a === 'stats') { loadStats(); return; }
    if (a === 'csv') {
      var rows = [['Socio', 'Codigo', 'Perrito', 'Celular', 'Celular confirmado', 'Sellos', 'Visitas', 'Premios', 'Ultima visita', 'Alta']]
        .concat(S.stats.members.map(function (m) { return [m.name || '', m.code, m.pet || '', m.phone || '', m.phoneOk ? 'si' : 'no', m.points, m.visits, m.redeemed, m.last || '', m.joined || '']; }));
      var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
      var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      var a2 = d.createElement('a');
      a2.href = url;
      a2.download = 'socios-club-bosco-' + new Date().toISOString().slice(0, 10) + '.csv';
      d.body.appendChild(a2); a2.click(); a2.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      return;
    }
  }
  function saveStaff(btn) {
    var bad = S.staff.filter(function (e) { return e.pin && !/^\d{4,8}$/.test(String(e.pin)); });
    if (bad.length) { toast('Los PIN son de 4 a 8 dígitos.', 'bad'); return; }
    var nuevos = S.staff.filter(function (e) { return !e.id && !e.pin; });
    if (nuevos.length) { toast('Ponle un PIN a cada empleado nuevo.', 'bad'); return; }
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
    api({ a: 'staff', employees: S.staff.map(function (e) { return { id: e.id, name: e.name, active: e.active, pin: e.pin || '' }; }) })
      .then(function (r) {
        if (!r.json.ok) { if (btn) { btn.disabled = false; btn.textContent = 'Guardar empleados'; } toast(r.json.error === 'pin-repetido' ? 'Dos empleados no pueden tener el mismo PIN.' : 'No se pudo guardar.', 'bad'); return; }
        S.staff = r.json.staff;
        S.staffDirty = false;
        paint();
        toast('Empleados guardados.', 'ok');
      }, function () { if (btn) { btn.disabled = false; btn.textContent = 'Guardar empleados'; } toast('Sin conexión.', 'bad'); });
  }

  W.BoscoClubAdmin = {
    /* para el aviso de «salir sin publicar» del panel */
    isDirty: function () { return !!(S.dirty || S.staffDirty); },
    saveButton: function () {
      if (!node) return null;
      /* lleva a la pestaña donde está el cambio sin guardar */
      var want = S.dirty ? 'reglas' : S.staffDirty ? 'empleados' : S.tab;
      if (want !== S.tab && S.ready) { S.tab = want; paint(); }
      return $('#club-save', node) || $('[data-a="saveemp"]', node) || node;
    },
    revert: function () { S.dirty = false; S.staffDirty = false; if (node && S.loaded) load(); },
    attach: function (host) {
      if (!node) build();
      host.appendChild(node);        /* el mismo nodo: conserva lo cargado entre redibujos del menú */
      if (node.open && !S.loaded && !S.loading) load();
    }
  };
})();
