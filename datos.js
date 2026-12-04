/* Descarga e importación de los datos de Gastos (.json). Sin dependencias:
   recibe una función f(path, options) que hable con Supabase (PF.sb en Inicio/Gastos, sbFetch en Inversiones). */
(function () {
  var G = window.GastosIO = {};

  async function fetchAll(f, table) {
    var out = [], from = 0, step = 1000;
    while (true) {
      var rows = await f(table + '?select=*', { headers: { Range: from + '-' + (from + step - 1), 'Range-Unit': 'items' } });
      out = out.concat(rows || []);
      if (!rows || rows.length < step) break;
      from += step;
    }
    return out;
  }
  function num(v) { v = parseFloat(v); return isNaN(v) ? 0 : v; }
  function rid(p) { return p + Date.now() + '_' + Math.floor(Math.random() * 1e6); }

  // Mismo formato que usa la app: { "2025-11": { ingresos:[], gastosFijos:[], gastosOtros:[] } }
  G.exportAll = async function (f) {
    var r = await Promise.all([fetchAll(f, 'gc_meses'), fetchAll(f, 'gc_ingresos'), fetchAll(f, 'gc_gastos')]);
    var out = {};
    r[0].map(function (m) { return m.mes; }).sort().forEach(function (k) { out[k] = { ingresos: [], gastosFijos: [], gastosOtros: [] }; });
    r[1].forEach(function (i) {
      if (!out[i.mes]) return;
      out[i.mes].ingresos.push({ id: i.id, desc: i.descripcion || '', nota: i.nota || '', importe: num(i.importe), fecha: i.fecha || '' });
    });
    r[2].forEach(function (g) {
      if (!out[g.mes]) return;
      (g.tipo === 'fijo' ? out[g.mes].gastosFijos : out[g.mes].gastosOtros).push({
        id: g.id, fecha: g.fecha || '', descripcion: g.descripcion || '', nota: g.nota || '', tags: g.tags || [],
        importe: num(g.importe), deudaTipo: g.deuda_tipo, deudaImporte: num(g.deuda_importe), deudaEstado: g.deuda_estado, personas: g.personas || [], personasPagadas: g.personas_pagadas || []
      });
    });
    return out;
  };

  G.download = async function (f) {
    var obj = await G.exportAll(f), n = 0;
    Object.keys(obj).forEach(function (k) { n += obj[k].ingresos.length + obj[k].gastosFijos.length + obj[k].gastosOtros.length; });
    var d = new Date(), name = 'gastos-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
    var url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    return { meses: Object.keys(obj).length, items: n, name: name };
  };

  // Añade a lo que ya hay: lo que ya exista (mismo id) se omite
  G.importObj = async function (f, obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('El archivo no tiene el formato esperado.');
    var keys = Object.keys(obj).filter(function (k) { return /^\d{4}-\d{2}$/.test(k); }).sort();
    if (!keys.length) throw new Error('No he encontrado ningún mes (claves tipo "2025-11") en el archivo.');
    var ex = await Promise.all([fetchAll(f, 'gc_meses'), fetchAll(f, 'gc_ingresos'), fetchAll(f, 'gc_gastos')]);
    var haveMes = {}, used = {};
    ex[0].forEach(function (m) { haveMes[m.mes] = 1; });
    ex[1].concat(ex[2]).forEach(function (r) { used[r.id] = 1; });
    var add = { meses: 0, ing: 0, gas: 0, dup: 0 }, rowsM = [], rowsI = [], rowsG = [];
    keys.forEach(function (mk) {
      var src = obj[mk] || {};
      rowsM.push({ mes: mk });
      if (!haveMes[mk]) add.meses++;
      (src.ingresos || []).forEach(function (i) {
        if (i.id && used[i.id]) { add.dup++; return; }
        var id = i.id || rid('ing_'); used[id] = 1; add.ing++;
        rowsI.push({ id: id, mes: mk, descripcion: i.desc || '', nota: i.nota || '', importe: num(i.importe), fecha: i.fecha || (mk + '-01'), banco_id: null });
      });
      [['fijo', src.gastosFijos], ['otro', src.gastosOtros]].forEach(function (p) {
        (p[1] || []).forEach(function (g) {
          if (g.id && used[g.id]) { add.dup++; return; }
          var id = g.id || rid('g_'); used[id] = 1; add.gas++;
          rowsG.push({ id: id, mes: mk, tipo: p[0], fecha: g.fecha || null, descripcion: g.descripcion || '', nota: g.nota || '',
            tags: Array.isArray(g.tags) ? g.tags : [], importe: num(g.importe), deuda_tipo: g.deudaTipo || 'ninguna', deuda_importe: num(g.deudaImporte),
            deuda_estado: g.deudaEstado || 'pendiente', personas: Array.isArray(g.personas) ? g.personas : [], personas_pagadas: Array.isArray(g.personasPagadas) ? g.personasPagadas : ((g.deudaEstado === 'pagado' && Array.isArray(g.personas)) ? g.personas : []), banco_id: null });
        });
      });
    });
    var hdr = function (res) { return { Prefer: 'resolution=' + res + ',return=minimal' }; };
    await f('gc_meses?on_conflict=mes', { method: 'POST', headers: hdr('merge-duplicates'), body: JSON.stringify(rowsM) });
    async function chunked(table, rows) {
      for (var i = 0; i < rows.length; i += 200)
        await f(table + '?on_conflict=id', { method: 'POST', headers: hdr('ignore-duplicates'), body: JSON.stringify(rows.slice(i, i + 200)) });
    }
    await chunked('gc_ingresos', rowsI);
    await chunked('gc_gastos', rowsG);
    return add;
  };

  // Pinta los botones en `container`. o = { f, toast(msg, isErr), onDone(), btn, btnPrimary }
  G.mountSection = function (container, o) {
    container.innerHTML =
      '<p style="font-size:.85rem;opacity:.75;margin:0 0 1rem;line-height:1.55">Descarga todos tus meses, ingresos y gastos en un .json, o importa uno con ese mismo formato. Al importar se añade a lo que ya tienes y lo que ya exista no se duplica.</p>' +
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap"><button type="button" class="' + (o.btnPrimary || o.btn || '') + '" data-a="dl">↓ Descargar datos de gastos</button>' +
      '<button type="button" class="' + (o.btn || '') + '" data-a="imp">↑ Importar datos de gastos</button>' +
      '<input type="file" accept=".json,application/json" style="display:none"></div>';
    var file = container.querySelector('input[type=file]');
    container.querySelector('[data-a=dl]').onclick = async function () {
      try { var r = await G.download(o.f); o.toast('Descargado ' + r.name + ' (' + r.items + ' movimientos)', false); }
      catch (e) { o.toast('No se pudo descargar: ' + String(e.message || e).substring(0, 120), true); }
    };
    container.querySelector('[data-a=imp]').onclick = function () { file.click(); };
    file.onchange = function (e) {
      var fl = e.target.files[0]; e.target.value = ''; if (!fl) return;
      var rd = new FileReader();
      rd.onload = async function () {
        try {
          var res = await G.importObj(o.f, JSON.parse(rd.result));
          o.toast('Importado: ' + res.meses + ' mes(es) nuevo(s), ' + res.ing + ' ingreso(s), ' + res.gas + ' gasto(s)' + (res.dup ? ' · ' + res.dup + ' ya existían y se omitieron' : ''), false);
          if (o.onDone) o.onDone(res);
        } catch (err) { o.toast('No se pudo importar: ' + (err.message || err), true); }
      };
      rd.readAsText(fl);
    };
  };
})();

/* ── Ventana de Opciones única (idéntica en todas las páginas) ───────────────
   Opciones.init({ f, toast(msg,isErr), onSync(), onLogout(), onGastos(), onInv(), onSettings() })
   Opciones.open() / Opciones.close() */
(function () {
  var O = window.Opciones = {}, cfg = null, built = false, el = null;
  var CSS = '#op-ov{display:none;position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:400;align-items:center;justify-content:center}' +
    '#op-ov.on{display:flex}' +
    '#op-ov .op-box{width:min(720px,94vw);max-height:90vh;overflow-y:auto;background:var(--surface,#16181c);border:1px solid var(--border2,#33363f);border-radius:14px;padding:1.4rem;color:var(--text,#e8eaf0);font-family:var(--sans,"Syne",sans-serif)}' +
    '#op-ov h3{font-size:1.2rem;margin:0}' +
    '#op-ov .op-sub{font-size:.8rem;color:var(--text2,#9aa0ad);margin:.1rem 0 1rem}' +
    '#op-ov .op-card{background:var(--surface2,#1e2027);border:1px solid var(--border,#2a2d35);border-radius:12px;padding:1rem 1.1rem;margin-bottom:.9rem}' +
    '#op-ov h4{font-size:.78rem;font-family:var(--mono,"DM Mono",monospace);letter-spacing:.07em;text-transform:uppercase;color:var(--text2,#9aa0ad);margin:0 0 .8rem;font-weight:500}' +
    '#op-ov .op-p{font-size:.85rem;color:var(--text2,#9aa0ad);line-height:1.55;margin:0 0 .9rem}' +
    '#op-ov label{display:block;font-size:.72rem;color:var(--text2,#9aa0ad);margin-bottom:.8rem;max-width:260px}' +
    '#op-ov input[type=number]{display:block;width:100%;margin-top:4px;background:var(--surface,#16181c);border:1px solid var(--border2,#33363f);color:var(--text,#e8eaf0);border-radius:8px;padding:.5rem .65rem;font-size:.9rem;font-family:var(--mono,monospace)}' +
    '#op-ov .op-row{display:flex;gap:.6rem;flex-wrap:wrap}' +
    '#op-ov .op-btn{background:var(--surface,#16181c);border:1px solid var(--border2,#33363f);color:var(--text,#e8eaf0);border-radius:8px;padding:.5rem .9rem;font-size:.8rem;font-weight:600;cursor:pointer;font-family:inherit}' +
    '#op-ov .op-btn:hover{border-color:var(--accent,#c8f060);color:var(--accent,#c8f060)}' +
    '#op-ov .op-btn.pri{background:var(--accent,#c8f060);color:#0e0f11;border-color:var(--accent,#c8f060)}' +
    '#op-ov .op-btn.pri:hover{color:#0e0f11;opacity:.9}' +
    '#op-ov .op-btn.dng{color:var(--red,#f87171);border-color:rgba(248,113,113,.35)}' +
    '#op-ov .op-x{background:none;border:none;color:var(--text3,#777);font-size:1.2rem;cursor:pointer;padding:0 .2rem}';
  function ls(k, d) { try { var v = parseFloat(localStorage.getItem(k)); return isNaN(v) ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ok(m) { cfg.toast(m, false); } function bad(m) { cfg.toast(m, true); }
  async function all(table) { // todas las filas
    var out = [], from = 0;
    while (true) {
      var r = await cfg.f(table + '?select=*', { headers: { Range: from + '-' + (from + 999), 'Range-Unit': 'items' } });
      out = out.concat(r || []); if (!r || r.length < 1000) break; from += 1000;
    }
    return out;
  }
  function build() {
    built = true;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'op-ov';
    el.innerHTML = '<div class="op-box">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start"><div><h3>Opciones</h3><div class="op-sub">Configuración de la cuenta y de los datos · v' + (window.PF_VERSION || '') + '</div></div><button class="op-x" data-a="close" title="Cerrar">✕</button></div>' +
      '<div class="op-card"><h4>Divisa y niveles</h4>' +
        '<label>Tipo de cambio USD → EUR<input type="number" id="op-rate" step="0.0001" min="0"></label>' +
        '<label>Umbral por nivel de inversión (€)<input type="number" id="op-thr" step="10" min="1"></label>' +
        '<p class="op-p" style="margin:0">El umbral es cuánto capital invertido equivale a «un nivel» en las alertas de Inversiones. Súbelo a medida que crezca tu patrimonio.</p></div>' +
      '<div class="op-card"><h4>Cuenta y sincronización</h4><div class="op-row"><button class="op-btn" data-a="sync">↻ Sincronizar ahora</button><button class="op-btn dng" data-a="logout">Cerrar sesión</button></div></div>' +
      '<div class="op-card"><h4>Copia de seguridad de inversiones</h4><p class="op-p">Descarga todos tus movimientos y activos (niveles, sectores, tickers) en un JSON, como red de seguridad independiente de Supabase. Restaurar reemplaza todo lo actual.</p>' +
        '<div class="op-row"><button class="op-btn pri" data-a="bk">↓ Descargar copia de seguridad</button><button class="op-btn" data-a="rs">↑ Restaurar desde archivo</button><input type="file" accept=".json,application/json" id="op-rsf" style="display:none"></div></div>' +
      '<div class="op-card"><h4>Datos de gastos</h4><div id="op-gastos"></div></div>' +
      '<div class="op-card"><h4>Resetear datos de inversiones</h4><p class="op-p">Elimina todos los movimientos guardados. Esta acción no se puede deshacer.</p><button class="op-btn dng" data-a="reset">Borrar todos los movimientos</button></div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) O.close(); });
    el.querySelector('[data-a=close]').onclick = O.close;
    el.querySelector('#op-rate').oninput = function () { var v = parseFloat(this.value); if (v > 0) { lsSet('pf_usd_eur_rate', v); if (cfg.onSettings) cfg.onSettings(); } };
    el.querySelector('#op-thr').oninput = function () { var v = parseFloat(this.value); if (v > 0) { lsSet('pf_nivel_threshold', v); if (cfg.onSettings) cfg.onSettings(); } };
    el.querySelector('[data-a=sync]').onclick = function () { O.close(); if (cfg.onSync) cfg.onSync(); else location.reload(); };
    el.querySelector('[data-a=logout]').onclick = function () { if (cfg.onLogout) { O.close(); cfg.onLogout(); } };
    el.querySelector('[data-a=bk]').onclick = async function () {
      try {
        var r = await Promise.all([all('movimientos'), all('Empresas')]);
        var moves = r[0].map(function (x) { return { tipo: x.Tipo === 'divisa' ? 'dividendo' : x.Tipo, ticker: x.Nombre, fecha: x.Fecha, cantidad: x.Cantidad, precio: x.Precio, importe: x.Importe, retencion: x.Retencion || 0, commission: x.Commission == null ? 0 : x.Commission }; });
        var emp = r[1].map(function (x) { return { ticker: x.Ticker, nombre: x.Nombre || '', sector: x.Sector || '', subsector: x.Subsector || '', divisa: x.Divisa || 'USD', tipo: x.Tipo || '', nivel1: x.Nivel1 || null, nivel2: x.Nivel2 || null, nivel3: x.Nivel3 || null, nivel4: x.Nivel4 || null, nivel_extra: x.Nivel_extra || null, venta_deseada: x.Venta_deseada || null }; });
        if (!moves.length && !emp.length) { bad('No hay datos para exportar'); return; }
        var url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), moves: moves, empresas: emp }, null, 2)], { type: 'application/json' }));
        var a = document.createElement('a'); a.href = url; a.download = 'portfolio_backup_' + new Date().toISOString().split('T')[0] + '.json'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        ok('Copia de seguridad descargada');
      } catch (e) { bad('No se pudo descargar: ' + String(e.message || e).substring(0, 120)); }
    };
    var rsf = el.querySelector('#op-rsf');
    el.querySelector('[data-a=rs]').onclick = function () { rsf.click(); };
    rsf.onchange = async function (e) {
      var fl = e.target.files[0]; e.target.value = ''; if (!fl) return;
      try {
        var d = JSON.parse(await fl.text());
        if (!Array.isArray(d.moves) || !Array.isArray(d.empresas)) { bad('El archivo no tiene el formato esperado'); return; }
        if (!confirm('Esto reemplazará TODOS tus datos de inversiones actuales con:\n\n' + d.moves.length + ' movimientos\n' + d.empresas.length + ' activos\n\n¿Continuar?')) return;
        var f = cfg.f, rep = { headers: { Prefer: 'return=minimal' } };
        await f('movimientos?Nombre=neq.____NOOP____', { method: 'DELETE' });
        var mrows = d.moves.map(function (m) { return { Nombre: m.ticker, Tipo: m.tipo, Fecha: m.fecha, Cantidad: m.cantidad, Precio: m.precio, Importe: m.importe, Retencion: m.retencion || 0, Commission: m.commission == null ? 0 : m.commission }; });
        for (var i = 0; i < mrows.length; i += 200) await f('movimientos', { method: 'POST', headers: rep.headers, body: JSON.stringify(mrows.slice(i, i + 200)) });
        var ex = await f('Empresas?select=id');
        if (ex && ex.length) await f('Empresas?id=in.(' + ex.map(function (x) { return x.id; }).join(',') + ')', { method: 'DELETE' });
        var erows = d.empresas.map(function (e2) { return { Ticker: e2.ticker, Nombre: e2.nombre, Tipo: e2.tipo, Sector: e2.sector, Subsector: e2.subsector || null, Divisa: e2.divisa || 'USD', Nivel1: e2.nivel1, Nivel2: e2.nivel2, Nivel3: e2.nivel3, Nivel4: e2.nivel4, Nivel_extra: e2.nivel_extra, Venta_deseada: e2.venta_deseada }; });
        for (var j = 0; j < erows.length; j += 200) await f('Empresas', { method: 'POST', headers: rep.headers, body: JSON.stringify(erows.slice(j, j + 200)) });
        ok('Datos restaurados correctamente'); if (cfg.onInv) cfg.onInv();
      } catch (err) { bad('No se pudo restaurar: ' + String(err.message || err).substring(0, 160)); }
    };
    el.querySelector('[data-a=reset]').onclick = async function () {
      if (!confirm('¿Borrar TODOS los movimientos de inversiones? Esta acción no se puede deshacer.')) return;
      try { await cfg.f('movimientos?Nombre=neq.____NOOP____', { method: 'DELETE' }); ok('Movimientos eliminados'); if (cfg.onInv) cfg.onInv(); }
      catch (e) { bad('Error: ' + String(e.message || e).substring(0, 120)); }
    };
    if (window.GastosIO) G().mountSection(el.querySelector('#op-gastos'), { f: cfg.f, toast: cfg.toast, onDone: function () { if (cfg.onGastos) cfg.onGastos(); }, btn: 'op-btn', btnPrimary: 'op-btn pri' });
  }
  function G() { return window.GastosIO; }
  O.init = function (c) { cfg = c; };
  O.open = function () {
    if (!cfg) return; if (!built) build();
    el.querySelector('#op-rate').value = ls('pf_usd_eur_rate', 0.92);
    el.querySelector('#op-thr').value = ls('pf_nivel_threshold', 400);
    el.classList.add('on');
  };
  O.close = function () { if (el) el.classList.remove('on'); };
})();
