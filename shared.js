/* Código común de index.html y gastos.html: Supabase, login, modo privado y cálculo de saldos.
   Usa la misma sesión (localStorage 'pf_session') que inversiones.html: un solo login para todo. */
(function () {
  var SB_URL = 'https://lrbpkggwtdddfcoinhfh.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxyYnBrZ2d3dGRkZGZjb2luaGZoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NTE0MzAsImV4cCI6MjA5NjQyNzQzMH0.vr1F4y0p7XrxhWdUMCIanmQQQwaff99kKllu76a7WZI';
  var PF = window.PF = {};
  var session = null;
  try { session = JSON.parse(localStorage.getItem('pf_session') || 'null'); } catch (e) {}
  var onReadyCb = null, readyFired = false;

  // ── Estilos base ───────────────────────────────────────────────────
  var css = ':root{--bg:#0e0f11;--surface:#16181c;--surface2:#1e2027;--border:#2a2d35;--border2:#353840;--text:#e8eaf0;--text2:#8b8f9e;--text3:#545768;--accent:#c8f060;--accent2:#a8d040;--green:#4ade80;--red:#f87171;--blue:#60a5fa;--amber:#f2c14e;--mono:"DM Mono",monospace;--sans:"Syne",sans-serif}' +
    'body.hidden-mode .money{filter:blur(6px);user-select:none}' +
    '.pf-fabs{position:fixed;top:7px;right:1rem;z-index:200;display:flex;gap:.5rem}' +
    '.pf-fab{width:38px;height:38px;border-radius:50%;background:var(--surface2);border:1px solid var(--border2);color:var(--text2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .15s;padding:0}' +
    '.pf-fab:hover{border-color:var(--accent);color:var(--accent)}' +
    '.pf-fab.on{color:var(--accent);border-color:var(--accent);background:rgba(200,240,96,.1)}' +
    '.pf-fab svg{width:17px;height:17px}' +
    '#pf-login{display:none;position:fixed;inset:0;background:var(--bg);z-index:9999;align-items:center;justify-content:center;font-family:var(--sans);color:var(--text)}' +
    '#pf-login .box{width:min(360px,90vw);background:var(--surface);border:1px solid var(--border2);border-radius:14px;padding:2rem}' +
    '#pf-login input{width:100%;margin-bottom:.75rem;background:var(--surface2);border:1px solid var(--border2);color:var(--text);border-radius:8px;padding:.6rem .75rem;font-size:.9rem}' +
    '#pf-login label{font-size:.72rem;color:var(--text2);display:block;margin-bottom:4px}' +
    '#pf-login button{width:100%;background:var(--accent);color:#0e0f11;border:none;border-radius:8px;padding:.65rem;font-weight:700;cursor:pointer;font-size:.9rem}' +
    '#pf-toast{position:fixed;bottom:1.5rem;left:50%;transform:translateX(-50%);padding:.7rem 1.1rem;border-radius:10px;font-size:.85rem;font-family:var(--mono);z-index:9998;border:1px solid;display:none;max-width:90vw}' +
    '#pf-toast.ok{background:#0d2a18;color:var(--green);border-color:rgba(74,222,128,.25)}' +
    '#pf-toast.err{background:#2a0d0d;color:var(--red);border-color:rgba(248,113,113,.25)}';
  var st = document.createElement('style'); st.id = 'pf-base'; st.textContent = css; document.head.insertBefore(st, document.head.firstChild);

  // ── Utilidades ─────────────────────────────────────────────────────
  PF.fmt = function (n, raw) {
    var s = (Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    return raw ? s : '<span class="money">' + s + '</span>';
  };
  PF.fmtTxt = function (n) { return PF.fmt(n, true); };
  PF.today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  PF.esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  PF.toast = function (msg, type) {
    var el = document.getElementById('pf-toast'); if (!el) return;
    el.className = type === 'err' ? 'err' : 'ok'; el.textContent = msg; el.style.display = 'block';
    clearTimeout(PF._tt); PF._tt = setTimeout(function () { el.style.display = 'none'; }, type === 'err' ? 5000 : 2200);
  };

  // ── Supabase ───────────────────────────────────────────────────────
  async function authFetch(path, options) {
    var res = await fetch(SB_URL + '/auth/v1/' + path, Object.assign({ headers: { 'Content-Type': 'application/json', apikey: SB_KEY } }, options));
    var text = await res.text(); var data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error((data && (data.error_description || data.msg)) || 'Error de autenticación');
    return data;
  }
  async function refresh() {
    if (!session || !session.refresh_token) return false;
    try {
      var d = await authFetch('token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) });
      session = d; localStorage.setItem('pf_session', JSON.stringify(d)); return true;
    } catch (e) { return false; }
  }
  PF.sb = async function (path, options, _retried) {
    options = options || {};
    var headers = Object.assign({ 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + ((session && session.access_token) || SB_KEY), Prefer: 'return=minimal' }, options.headers || {});
    var o = Object.assign({}, options); delete o.headers;
    var res = await fetch(SB_URL + '/rest/v1/' + path, Object.assign({ headers: headers }, o));
    if (res.status === 401) {
      if (!_retried && await refresh()) return PF.sb(path, options, true);
      showLogin(); throw new Error('Sesión caducada, vuelve a iniciar sesión');
    }
    if (!res.ok) { throw new Error(await res.text()); }
    var text = await res.text(); return text ? JSON.parse(text) : null;
  };
  // Descarga todas las filas (Supabase limita a 1000 por petición)
  PF.sbAll = async function (table, query) {
    var out = [], from = 0, step = 1000;
    while (true) {
      var rows = await PF.sb(table + '?' + (query || 'select=*'), { headers: { Range: from + '-' + (from + step - 1), 'Range-Unit': 'items' } });
      out = out.concat(rows || []);
      if (!rows || rows.length < step) break;
      from += step;
    }
    return out;
  };

  // ── Login, modo privado, salir ─────────────────────────────────────
  function showLogin() { var l = document.getElementById('pf-login'); if (l) l.style.display = 'flex'; }
  async function doLogin(ev) {
    ev.preventDefault();
    var email = document.getElementById('pf-email').value.trim(), pw = document.getElementById('pf-pw').value;
    var err = document.getElementById('pf-login-err'); err.textContent = '';
    if (!email || !pw) { err.textContent = 'Rellena email y contraseña'; return; }
    try {
      session = await authFetch('token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email, password: pw }) });
      localStorage.setItem('pf_session', JSON.stringify(session));
      document.getElementById('pf-login').style.display = 'none';
      fireReady();
    } catch (e) { err.textContent = 'Email o contraseña incorrectos'; }
  }
  function fireReady() { if (onReadyCb) onReadyCb(); }
  var eyeOpen = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>';
  var eyeClosed = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>';
  function applyHidden(on) {
    document.body.classList.toggle('hidden-mode', on);
    var b = document.getElementById('pf-eye'); if (!b) return;
    b.classList.toggle('on', on); b.querySelector('svg').innerHTML = on ? eyeClosed : eyeOpen;
  }
  function hiddenStored() { try { return localStorage.getItem('pf_hidden') === '1'; } catch (e) { return false; } }

  // opts.onReady: se llama cuando hay sesión válida (y de nuevo tras un login)
  PF.init = function (opts) {
    onReadyCb = opts.onReady;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div id="pf-login"><div class="box"><div style="font-size:1.1rem;font-weight:700;text-align:center">MyInvest</div>' +
      '<div style="text-align:center;margin:.25rem 0 1.5rem;font-size:.8rem;color:var(--text2)">Inicia sesión para continuar</div>' +
      '<form id="pf-login-form" autocomplete="on"><label for="pf-email">Email</label><input type="email" id="pf-email" autocomplete="email" placeholder="tu@email.com">' +
      '<label for="pf-pw">Contraseña</label><input type="password" id="pf-pw" autocomplete="current-password" placeholder="••••••••"><button type="submit">Entrar</button></form>' +
      '<div id="pf-login-err" style="color:var(--red);font-size:.8rem;margin-top:.75rem;text-align:center"></div></div></div>' +
      '<div class="pf-fabs"><button class="pf-fab" id="pf-opts-btn" title="Opciones"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg></button>' +
      '<button class="pf-fab" id="pf-eye" title="Modo privado"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24">' + eyeOpen + '</svg></button>' +
      '<button class="pf-fab" id="pf-logout" title="Cerrar sesión"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg></button></div>' +
      '<div id="pf-toast"></div>';
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);
    document.getElementById('pf-login-form').addEventListener('submit', doLogin);
    document.getElementById('pf-eye').addEventListener('click', function () {
      var on = !document.body.classList.contains('hidden-mode');
      try { localStorage.setItem('pf_hidden', on ? '1' : '0'); } catch (e) {}
      applyHidden(on);
    });
    document.getElementById('pf-logout').addEventListener('click', function () {
      if (!confirm('¿Cerrar sesión?')) return;
      session = null; localStorage.removeItem('pf_session'); showLogin();
    });
    if (window.Opciones) Opciones.init({
      f: PF.sb,
      toast: function (m, err) { PF.toast(m, err ? 'err' : 'ok'); },
      onSync: function () { if (PF.syncNow) PF.syncNow(); else location.reload(); },
      onLogout: function () { if (!confirm('¿Cerrar sesión?')) return; session = null; localStorage.removeItem('pf_session'); showLogin(); },
      onGastos: function () { if (PF.afterGastosImport) PF.afterGastosImport(); },
      onInv: function () { if (PF.syncNow) PF.syncNow(); else location.reload(); }
    });
    document.getElementById('pf-opts-btn').addEventListener('click', function () { if (window.Opciones) Opciones.open(); });
    applyHidden(hiddenStored());
    if (session && session.access_token) fireReady(); else showLogin();
  };

  // ── Contabilidad ───────────────────────────────────────────────────
  // Efecto real en caja de un gasto: importe menos lo que ya me han devuelto
  PF.gastoNeto = function (g) {
    var imp = Number(g.importe || 0);
    if (g.deuda_tipo === 'me_deben') {
      var ps = g.personas || [], pp = (g.personas_pagadas && g.personas_pagadas.length) ? g.personas_pagadas : (g.deuda_estado === 'pagado' ? ps : []), paid = pp.filter(function (p) { return ps.indexOf(p) > -1; }).length, di = Number(g.deuda_importe || 0);
      imp -= ps.length ? di * paid / ps.length : (g.deuda_estado === 'pagado' ? di : 0);
    }
    return imp;
  };
  PF.fechaGasto = function (r) { return (r.fecha || (r.mes + '-01')).substring(0, 10); };

  // FIFO igual que inversiones.html. moves: filas de la tabla movimientos.
  PF.invest = function (rows, saldoFecha) {
    var moves = rows.map(function (r) {
      return { tipo: r.Tipo, ticker: r.Nombre, fecha: (r.Fecha || '').replace('Z', '+00:00'), qty: Number(r.Cantidad) || 0, price: Number(r.Precio) || 0, importe: Number(r.Importe) || 0, commission: Number(r.Commission) || 0 };
    });
    var cash = 0;
    moves.forEach(function (m) {
      if (saldoFecha && m.fecha.substring(0, 10) <= saldoFecha) return;
      if (m.tipo === 'split') return;          // un split no mueve dinero
      if (m.tipo === 'compra') cash -= m.importe + m.commission;
      else cash += m.importe - m.commission;   // venta o dividendo
    });
    var realizedByMonth = {}, realizedTotal = 0, openCost = 0, openCount = 0, openByTicker = {};
    // Los dividendos son beneficio del mes en que se cobran (neto de retención y comisión)
    moves.forEach(function (m) {
      if (m.tipo !== 'dividendo') return;
      var d = m.importe - m.commission, mk = m.fecha.substring(0, 7);
      realizedByMonth[mk] = (realizedByMonth[mk] || 0) + d; realizedTotal += d;
    });
    var by = {};
    moves.forEach(function (m) { if (m.tipo === 'compra' || m.tipo === 'venta' || m.tipo === 'split') (by[m.ticker] = by[m.ticker] || []).push(m); });
    Object.keys(by).forEach(function (t) {
      var ops = by[t].slice().sort(function (a, b) { return (new Date(a.fecha) - new Date(b.fecha)) || ((b.tipo === 'split') - (a.tipo === 'split')); });
      var queue = [];
      ops.forEach(function (op) {
        if (op.tipo === 'split') {
          // Split: cantidad = acciones nuevas, precio = acciones antiguas. Más acciones a menor precio; el coste total no cambia.
          var k = (op.qty > 0 && op.price > 0) ? op.qty / op.price : 1;
          queue.forEach(function (l) { l.qty *= k; l.price /= k; l.cpu /= k; });
          return;
        }
        if (op.tipo === 'compra') {
          queue.push({ qty: op.qty, price: op.price, cpu: op.qty > 0 ? op.commission / op.qty : 0 });
        } else {
          var rem = op.qty, scpu = op.qty > 0 ? op.commission / op.qty : 0;
          while (rem > 0 && queue.length) {
            var b = queue[0], mt = Math.min(b.qty, rem);
            var profit = (op.price - b.price) * mt - (b.cpu + scpu) * mt;
            var mk = op.fecha.substring(0, 7);
            realizedByMonth[mk] = (realizedByMonth[mk] || 0) + profit; realizedTotal += profit;
            b.qty -= mt; rem -= mt; if (b.qty <= 0) queue.shift();
          }
        }
      });
      var q = queue.reduce(function (s, b) { return s + b.qty; }, 0);
      if (q > 0.0001) { var oc = queue.reduce(function (s, b) { return s + b.qty * b.price; }, 0); openCost += oc; openCount++; openByTicker[t] = { qty: q, cost: oc }; }
    });
    return { cash: cash, openCost: openCost, openCount: openCount, openByTicker: openByTicker, realizedByMonth: realizedByMonth, realizedTotal: realizedTotal };
  };

  // Beneficio latente de las posiciones abiertas (precio de bolsa − coste). Se guarda en localStorage para que
  // lo compartan Inicio e Inversiones. Misma lógica que «Ver precios en bolsa» de Inversiones.
  var FINNHUB_KEY = 'd8qijt1r01qr03njc5j0d8qijt1r01qr03njc5jg';
  PF.latentCache = function () {
    try { return JSON.parse(localStorage.getItem('pf_latent') || 'null'); } catch (e) { return null; }
  };
  PF.latentTotal = function (cache, openByTicker) {
    var tot = 0, n = 0, c = cache && cache.byTicker || {};
    Object.keys(openByTicker || {}).forEach(function (t) {
      var l = c[t]; if (!l || !(l.priceEur > 0)) return;
      tot += l.priceEur * openByTicker[t].qty - openByTicker[t].cost; n++;
    });
    return { total: tot, n: n, of: Object.keys(openByTicker || {}).length, ts: cache && cache.ts || 0 };
  };
  // Descarga precios de las posiciones abiertas. Devuelve la caché actualizada.
  PF.fetchLatent = async function (openByTicker) {
    var emps = await PF.sb('Empresas?select=Ticker,Nombre,Tipo');
    var rate = parseFloat(localStorage.getItem('pf_usd_eur_rate')) || 0.92;
    var byTicker = {}, targets = [];
    Object.keys(openByTicker || {}).forEach(function (nombre) {
      var e = emps.filter(function (x) { return x.Nombre === nombre; })[0];
      if (e && e.Ticker && (!e.Tipo || e.Tipo === 'Empresa')) targets.push({ nombre: nombre, ticker: e.Ticker });
    });
    await Promise.all(targets.map(async function (x) {
      try {
        var res = await fetch('https://finnhub.io/api/v1/quote?symbol=' + encodeURIComponent(x.ticker) + '&token=' + FINNHUB_KEY);
        if (!res.ok) return; var d = await res.json();
        if (d && d.c > 0) byTicker[x.nombre] = { priceUsd: d.c, priceEur: d.c * rate };
      } catch (e) {}
    }));
    var cache = { ts: Date.now(), byTicker: byTicker };
    if (Object.keys(byTicker).length) { try { localStorage.setItem('pf_latent', JSON.stringify(cache)); } catch (e) {} }
    return Object.keys(byTicker).length ? cache : PF.latentCache();
  };

  // Banco que recibe todos los ingresos/gastos: el marcado como principal o, si no hay, la primera cuenta
  PF.principal = function (bancos) {
    var cs = bancos.filter(function (b) { return b.tipo === 'cuenta'; });
    return cs.filter(function (b) { return b.principal; })[0] || cs[0] || null;
  };

  // Saldo actual de cada banco. Devuelve {id: {saldo, caja, invertido}}
  PF.saldos = function (bancos, ingresos, gastos, invest, hasta, transfers, cobros) {
    var hoy = hasta || PF.today(), out = {}, pr = PF.principal(bancos);
    bancos.forEach(function (b) {
      var f = b.saldo_fecha, s = Number(b.saldo_base || 0);
      if (pr && b.id === pr.id) {
        ingresos.forEach(function (r) { var d = PF.fechaGasto(r); if (d > f && d <= hoy) s += Number(r.importe || 0); });
        gastos.forEach(function (r) { var d = PF.fechaGasto(r); if (d > f && d <= hoy) s -= PF.gastoNeto(r); });
      }
      // Transferencias entre cuentas: restan del origen y suman al destino (solo desde la fecha de saldo base)
      (transfers || []).forEach(function (x) {
        var d = (x.fecha || '').substring(0, 10), imp = Number(x.importe || 0);
        if (!(d > f && d <= hoy)) return;
        if (x.origen_id === b.id) s -= imp;
        if (x.destino_id === b.id) s += imp;
      });
      // Cobros (intereses, rentabilidad…): suman a la cuenta en la que se cobran
      (cobros || []).forEach(function (c) {
        var d = (c.fecha || '').substring(0, 10);
        if (c.banco_id === b.id && d > f && d <= hoy) s += Number(c.importe || 0);
      });
      var o = { saldo: s, caja: s, invertido: 0 };
      if (b.tipo === 'inversion' && invest) {
        var inv = PF.invest(hasta ? invest.rows.filter(function (r) { return (r.Fecha || '').substring(0, 10) <= hasta; }) : invest.rows, f);
        o.caja = s + inv.cash; o.invertido = inv.openCost; o.saldo = o.caja + o.invertido;
      }
      out[b.id] = o;
    });
    return out;
  };

  // Evolución del patrimonio. Devuelve {dates, monthly, total, cuentas, broker, bank:{id:[...]}} o null si no hay datos.
  // Hasta la fecha de saldo de cada banco se muestra su saldo base (no se conoce el histórico anterior).
  PF.history = function (bancos, ingresos, gastos, rows, transfers, cobros) {
    transfers = transfers || []; cobros = cobros || [];
    if (!bancos.length) return null;
    var hoy = PF.today();
    // Primer día con datos: el más antiguo entre saldos base, ingresos, gastos y movimientos de inversión
    var cand = bancos.map(function (b) { return b.saldo_fecha; });
    ingresos.concat(gastos).forEach(function (r) { cand.push(PF.fechaGasto(r)); });
    rows.forEach(function (r) { if (r.Fecha) cand.push(String(r.Fecha).substring(0, 10)); });
    transfers.forEach(function (x) { if (x.fecha) cand.push(String(x.fecha).substring(0, 10)); });
    cobros.forEach(function (x) { if (x.fecha) cand.push(String(x.fecha).substring(0, 10)); });
    var start = cand.filter(Boolean).sort()[0];
    if (!start || start > hoy) return null;
    function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    var span = (new Date(hoy) - new Date(start)) / 864e5, dates = [], monthly = span > 130;
    if (!monthly) { for (var d = start; d < hoy; d = addDays(d, 7)) dates.push(d); }
    else {
      var y = +start.slice(0, 4), m = +start.slice(5, 7);
      dates.push(start);
      for (;;) {
        var last = new Date(y, m, 0), ds = last.getFullYear() + '-' + String(last.getMonth() + 1).padStart(2, '0') + '-' + String(last.getDate()).padStart(2, '0');
        if (ds >= hoy) break;
        if (ds > start) dates.push(ds);
        m++; if (m > 12) { m = 1; y++; }
      }
    }
    dates.push(hoy);
    var out = { dates: dates, monthly: monthly, total: [], cuentas: [], broker: [], bank: {} };
    bancos.forEach(function (b) { out.bank[b.id] = []; });
    dates.forEach(function (dt) {
      var s = PF.saldos(bancos, ingresos, gastos, { rows: rows }, dt, transfers, cobros), c = 0, br = 0;
      bancos.forEach(function (b) { out.bank[b.id].push(s[b.id].saldo); if (b.tipo === 'inversion') br += s[b.id].saldo; else c += s[b.id].saldo; });
      out.cuentas.push(c); out.broker.push(br); out.total.push(c + br);
    });
    return out;
  };
})();
