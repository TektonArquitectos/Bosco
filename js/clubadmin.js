/* Sección "Club Bosco" del panel de administración.
   Vive dentro del panel del menú pero con sus propios datos y su propio botón de guardar: la tarjeta no
   se publica junto con el menú, se guarda al momento. La pantalla de los empleados está aparte, en /caja.
   El nodo se crea una sola vez y se vuelve a colgar en cada redibujo del editor, así conserva su estado. */
(function () {
  'use strict';
  var d = document, W = window;
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var node = null, S = { loaded: false, loading: false, ready: false, env: null, cfg: null, staff: [], stats: null, members: 0, dirty: false, staffDirty: false };
  var token = function () { try { return JSON.parse(localStorage.getItem('bosco_admin_token') || 'null'); } catch (e) { return null; } };

  function api(body, q) {
    var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() };
    return fetch('/api/clubadmin' + (q || ''), { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; }); });
  }
  function toast(m, k) { if (W.BoscoAdminToast) W.BoscoAdminToast(m, k); }

  var ICO = '<svg viewBox="0 0 64 64" fill="currentColor"><ellipse cx="32" cy="42" rx="15" ry="12"/><ellipse cx="14" cy="27" rx="7" ry="9"/><ellipse cx="26" cy="18" rx="7" ry="9.5"/><ellipse cx="40" cy="18" rx="7" ry="9.5"/><ellipse cx="51" cy="27" rx="7" ry="9"/></svg>';

  /* ── el contenedor, creado una vez ── */
  function build() {
    node = d.createElement('details');
    node.className = 'sec';
    node.setAttribute('data-sec', 'club');
    node.innerHTML = '<summary><span class="sec-ico">' + ICO + '</span><span>'
      + '<span class="sec-t">Club Bosco</span><br><span class="sec-d">La tarjeta de sellos: premios, empleados y cómo va.</span></span></summary>'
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
    }, function () { S.loading = false; $('#club-body', node).innerHTML = '<p class="help">No se pudo cargar el Club.</p>'; });
  }

  /* ── pintado ── */
  function paint() {
    $('#club-body', node).innerHTML = S.ready ? bodyReady() : bodySetup();
  }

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

  /* lo que falta conectar: SMS (confirmar celular y reingresar) y las carteras de Apple y Google */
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
      + row(!!w.apple, 'Apple Wallet', 'Los clientes con iPhone pueden guardar su tarjeta y ver sus sellos al día.', 'Sin conectar: el botón no aparece.', w.appleMissing)
      + row(!!w.google, 'Google Wallet', 'Los clientes con Android pueden guardar su tarjeta y ver sus sellos al día.', 'Sin conectar: el botón no aparece.', w.googleMissing)
      + '</ul><p style="margin:8px 0 0;font-size:12.5px">Los pasos para conectarlos están en el README, sección «Conectar SMS y carteras».</p></div>';
  }

  /* con Twilio conectado: desde qué número sale, cómo le fue al último envío y un SMS de prueba */
  function smsLive(sm) { return sm.mode === 'sns' || sm.mode === 'twilio'; }
  function smsTools(sm) {
    if (!smsLive(sm)) return '';
    function when(iso) { try { return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return iso; } }
    var last = sm.lastError && (!sm.lastOk || sm.lastError.at > sm.lastOk)
      ? '<span style="color:#9A2B27"><b>Último envío falló</b> (' + esc(when(sm.lastError.at)) + '): ' + esc(sm.lastError.why) + '</span>'
      : sm.lastOk ? 'Último envío correcto: ' + esc(when(sm.lastOk)) + '.' : 'Todavía no se ha enviado ningún SMS.';
    /* la defensa contra SMS pumping: cuánto se mandó hoy, por país, y lo que frenó */
    var g = sm.guard || null, guard = '';
    if (g) {
      var price = sm.mode === 'sns' ? 0.10 : 0.1819;
      var home = (g.countries || []).filter(function (c) { return c.cc === g.home; })[0] || { sent: 0 };
      guard = '<span style="display:block;margin-top:8px"><b>Hoy:</b> ' + g.total + ' de ' + g.limits.dailyMax + ' SMS permitidos'
        + ' · México ≈ US$' + (home.sent * price).toFixed(2) + '.'
        + ((g.countries || []).length ? ' Por país: ' + g.countries.map(function (c) { return '+' + esc(c.cc) + ' ' + c.sent + ' enviados / ' + c.ok + ' confirmados'; }).join(' · ') + '.' : '') + '</span>'
        + (g.homePause ? '<span style="display:block;margin-top:6px;color:#9A2B27"><b>SMS en pausa</b> hasta ' + esc(when(new Date(g.homePause.until).toISOString())) + ': ' + esc(g.homePause.why) + ' <button class="btn btn--ghost btn--sm" data-a="smsunblock" data-cc="' + esc(g.home) + '" type="button">Reanudar</button></span>' : '')
        + (g.blocked || []).map(function (b) {
          return '<span style="display:block;margin-top:6px;color:#9A2B27"><b>+' + esc(b.cc) + ' bloqueado</b> hasta ' + esc(when(new Date(b.until).toISOString())) + ': ' + esc(b.why)
            + ' <button class="btn btn--ghost btn--sm" data-a="smsunblock" data-cc="' + esc(b.cc) + '" type="button">Desbloquear</button></span>';
        }).join('')
        + ((g.events || []).length ? '<details style="margin-top:6px"><summary>Lo que hizo la defensa (' + g.events.length + ')</summary>'
          + g.events.map(function (e) { return '<span style="display:block">' + esc(when(e.t)) + ' · ' + esc(e.msg) + '</span>'; }).join('') + '</details>' : '');
    }
    return '<li style="margin:2px 0 10px 22px;font-size:13px">'
      + (sm.from ? 'Sale por <b>' + esc(sm.from) + '</b>. ' : '') + last + guard
      + '<span style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id="sms-to" type="tel" inputmode="tel" placeholder="Tu celular (10 dígitos o +código)" '
      + 'style="flex:1;min-width:200px;min-height:40px;padding:0 12px;border:1.5px solid rgba(141,76,18,.3);border-radius:12px;font:inherit">'
      + '<button class="btn btn--sm" data-a="smstest" type="button">Enviar SMS de prueba</button></span>'
      + '<span id="sms-res" style="display:block;margin-top:6px"></span></li>';
  }

  function bodyReady() {
    var c = S.cfg;
    return '<div class="notice" style="margin:0;background:#DCEFE2;color:#1F5A37">'
      + '<b>El Club está encendido.</b> ' + S.members + ' socio' + (S.members === 1 ? '' : 's') + ' hasta ahora. '
      + 'La tarjeta de los clientes vive en <a href="/club" target="_blank" rel="noopener"><b>/club</b></a> y la pantalla del mostrador en '
      + '<a href="/caja" target="_blank" rel="noopener"><b>/caja</b></a>. '
      + '<a href="/qr" target="_blank" rel="noopener"><b>Imprime el QR para el mostrador</b></a>.</div>'
      + integrations()

      + '<h4 style="margin:4px 0 -6px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)">Cómo se juntan los sellos</h4>'
      + '<div class="row row--auto">'
      + num('stampsPerVisit', 'Sellos por visita', c.stampsPerVisit, 1, 5)
      + num('petBonus', 'Extra si trae perrito', c.petBonus, 0, 5)
      + num('welcomeStamps', 'Sellos de bienvenida', c.welcomeStamps, 0, 5)
      + num('cooldownMin', 'Minutos entre sellos', c.cooldownMin, 0, 1440)
      + '</div>'
      + '<p class="help">Los “minutos entre sellos” evitan que una misma persona junte varios sellos en la misma compra. '
      + 'El barista puede saltárselo si de verdad es una compra nueva, y queda registrado.</p>'
      + '<div class="hint-row">' + tog('askPhone', c.askPhone, 'Pedir celular al registrarse (obligatorio: sirve para los avisos y para recuperar la tarjeta)') + '</div>'

      + '<h4 style="margin:10px 0 -6px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)">Premios</h4>'
      + '<div id="rw" style="display:grid;gap:10px">' + (c.rewards || []).map(reward).join('') + '</div>'
      + '<div><button class="btn btn--sm" data-a="addrw">+ Agregar premio</button></div>'
      + '<p class="help">El cliente ve cuántos sellos le faltan para el premio más cercano. En la tarjeta caben hasta el premio más caro.</p>'

      + '<h4 style="margin:10px 0 -6px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)">Textos de la tarjeta</h4>'
      + '<div class="row row--2">' + txt('cardTitle', 'Título', c.cardTitle, 'Club Bosco') + txt('cardLine', 'Frase', c.cardLine, 'Tu café de siempre, premiado.') + '</div>'
      + '<label class="field"><span>Aviso de privacidad</span><textarea class="in" data-c="privacy" rows="4">' + esc(c.privacy) + '</textarea></label>'

      + '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:4px">'
      + '<button class="btn btn--fill" data-a="save" id="club-save"' + (S.dirty ? '' : ' disabled') + '>Guardar cambios del Club</button>'
      + '<span class="help" id="club-dirty">' + (S.dirty ? 'Hay cambios sin guardar.' : 'Todo guardado.') + '</span></div>'

      + '<h4 style="margin:14px 0 -6px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)">Empleados que pueden sellar</h4>'
      + '<div id="st" style="display:grid;gap:8px">' + (S.staff.length ? S.staff.map(emp).join('') : '<p class="empty-cat">Todavía no hay empleados. Agrega uno para que puedan usar /caja.</p>') + '</div>'
      + '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center">'
      + '<button class="btn btn--sm" data-a="addemp">+ Agregar empleado</button>'
      + '<button class="btn btn--fill btn--sm" data-a="saveemp"' + (S.staffDirty ? '' : ' disabled') + '>Guardar empleados</button></div>'
      + '<p class="help">Cada quien con su PIN de 4 a 8 dígitos: así sabes quién selló y quién entregó cada premio. '
      + 'El PIN se guarda cifrado; si alguien lo olvida, escribe uno nuevo y listo.</p>'

      + '<h4 style="margin:14px 0 -6px;font:700 20px/1 var(--f-display);text-transform:uppercase;letter-spacing:.03em;color:var(--ink-soft)">Cómo va el Club</h4>'
      + '<div id="stats">' + (S.stats ? statsHTML() : '<div><button class="btn btn--sm" data-a="stats">Ver números y socios</button></div>') + '</div>';
  }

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
      + '<label class="field"><span>Sellos</span><input class="in" type="number" inputmode="numeric" min="1" max="99" data-rk="points" data-i="' + i + '" value="' + Number(r.points) + '"></label>'
      + '<label class="field"><span>Tipo</span><select data-rk="kind" data-i="' + i + '"><option value="drink"' + (r.kind !== 'pet' ? ' selected' : '') + '>Para el cliente</option><option value="pet"' + (r.kind === 'pet' ? ' selected' : '') + '>Para el perrito</option></select></label>'
      + '</div>'
      + '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
      + '<label class="toggle"><input type="checkbox" data-rk="active" data-i="' + i + '"' + (r.active !== false ? ' checked' : '') + '><i></i><span>Activo</span></label>'
      + '<button class="btn btn--danger btn--sm" data-a="delrw" data-i="' + i + '" style="margin-left:auto">Quitar</button></div></div>';
  }
  function emp(e, i) {
    return '<div class="item" data-emp="' + i + '" style="grid-template-columns:minmax(0,1fr) 150px auto auto">'
      + '<input class="in" data-ek="name" data-i="' + i + '" value="' + esc(e.name) + '" placeholder="Nombre">'
      + '<input class="in" data-ek="pin" data-i="' + i + '" inputmode="numeric" maxlength="8" placeholder="' + (e.id ? 'PIN nuevo…' : 'PIN (4 a 8 dígitos)') + '" autocomplete="off">'
      + '<label class="toggle" title="Puede entrar a la caja"><input type="checkbox" data-ek="active" data-i="' + i + '"' + (e.active !== false ? ' checked' : '') + '><i></i></label>'
      + '<button class="ibtn ibtn--sm ibtn--danger" data-a="delemp" data-i="' + i + '" aria-label="Quitar empleado">🗑</button></div>';
  }
  function statsHTML() {
    var s = S.stats;
    var box = function (b, t) { return '<div class="count" style="text-align:center;padding:11px 6px;border-radius:14px;background:var(--paper)"><b style="display:block;font:700 30px/1 var(--f-display);color:var(--ink)">' + b + '</b><span style="font-size:10.5px;color:var(--ink-soft);text-transform:uppercase;letter-spacing:.03em">' + t + '</span></div>'; };
    return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:9px">'
      + box(s.total, 'socios') + box(s.new30, 'nuevos (30 d)') + box(s.active30, 'activos (30 d)')
      + box(s.stamps30, 'sellos (30 d)') + box(s.redeem30, 'premios (30 d)') + box(s.redeemAll, 'premios en total')
      + '</div>'
      + (s.risk.length ? '<p class="help" style="margin-top:12px"><b>' + s.risk.length + ' socio(s) sin venir en 14 días o más.</b> '
        + s.risk.slice(0, 8).map(function (r) { return esc(r.name || r.code) + ' (' + r.days + ' d)'; }).join(' · ') + (s.risk.length > 8 ? '…' : '') + '</p>' : '')
      + '<div style="display:flex;gap:9px;flex-wrap:wrap;margin-top:12px">'
      + '<button class="btn btn--ghost btn--sm" data-a="stats">Actualizar</button>'
      + '<button class="btn btn--ghost btn--sm" data-a="csv">Descargar socios (CSV)</button></div>'
      + (s.members.length ? '<div style="overflow:auto;margin-top:12px;max-height:340px;border:1px solid var(--ink-hair);border-radius:12px">'
      + '<table style="width:100%;border-collapse:collapse;font-size:12.5px">'
      + '<thead><tr style="position:sticky;top:0;background:var(--paper-2)">'
      + ['Socio', 'Código', 'Perrito', 'Celular', 'Sellos', 'Visitas', 'Premios', 'Última'].map(function (h) { return '<th style="text-align:left;padding:7px 9px;font-weight:600;white-space:nowrap">' + h + '</th>'; }).join('')
      + '</tr></thead><tbody>'
      + s.members.map(function (m) {
        return '<tr style="border-top:1px solid var(--ink-faint)">'
          + td(m.name || '—') + td(m.code) + td(m.pet || '') + td(phoneTxt(m)) + td(m.points) + td(m.visits) + td(m.redeemed) + td(when(m.last))
          + '</tr>';
      }).join('')
      + '</tbody></table></div>' : '<p class="help" style="margin-top:12px">Todavía no hay socios. En cuanto alguien abra su tarjeta en /club aparecerá aquí.</p>');
  }
  function phoneTxt(m) {
    var p = String(m.phone || '');
    if (!p) return '';
    if (/^\d{10}$/.test(p)) p = '+52' + p;
    var t = /^\+52\d{10}$/.test(p) ? p.slice(3, 6) + ' ' + p.slice(6, 9) + ' ' + p.slice(9) : p;
    return t + (m.phoneOk ? ' ✓' : '');
  }
  function td(v) { return '<td style="padding:6px 9px;white-space:nowrap">' + esc(v) + '</td>'; }
  function when(iso) {
    if (!iso) return '—';
    var dd = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return dd === 0 ? 'hoy' : dd === 1 ? 'ayer' : 'hace ' + dd + ' d';
  }

  /* ── edición ── */
  function markDirty() {
    S.dirty = true;
    var b = $('#club-save', node), t = $('#club-dirty', node);
    if (b) b.disabled = false;
    if (t) t.textContent = 'Hay cambios sin guardar.';
  }
  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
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

    if (a === 'stats') {
      var box = $('#stats', node);
      box.innerHTML = '<p class="help">Leyendo a todos los socios…</p>';
      api(null, '?a=stats').then(function (r) {
        if (!r.json.ok) { box.innerHTML = '<p class="help">No se pudo leer.</p>'; return; }
        S.stats = r.json;
        box.innerHTML = statsHTML();
      }, function () { box.innerHTML = '<p class="help">Sin conexión.</p>'; });
      return;
    }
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
    saveButton: function () { return node && ($('#club-save', node) || node); },
    revert: function () { S.dirty = false; S.staffDirty = false; if (node && S.loaded) load(); },
    attach: function (host) {
      if (!node) build();
      host.appendChild(node);        /* el mismo nodo: conserva lo cargado entre redibujos del menú */
      if (node.open && !S.loaded && !S.loading) load();
    }
  };
})();
