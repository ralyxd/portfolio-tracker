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
        importe: num(g.importe), deudaTipo: g.deuda_tipo, deudaImporte: num(g.deuda_importe), deudaEstado: g.deuda_estado, personas: g.personas || []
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
            deuda_estado: g.deudaEstado || 'pendiente', personas: Array.isArray(g.personas) ? g.personas : [], banco_id: null });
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
