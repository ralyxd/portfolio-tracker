/* Barra de navegación común (Inicio · Inversiones · Gastos). Sin dependencias ni globales. */
(function () {
  window.PF_VERSION = '1.2.0';
  var pages = [
    { href: 'index.html', label: 'Inicio', key: 'index',
      icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10"/>' },
    { href: 'inversiones.html', label: 'Inversiones', key: 'inversiones',
      icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 17l6-6 4 4 8-8M15 7h6v6"/>' },
    { href: 'gastos.html', label: 'Gastos', key: 'gastos',
      icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7h18v12H3zM3 11h18M7 15h3"/>' }
  ];
  var file = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
  var css = '' +
    'body{padding-top:52px!important}' +
    '#pf-nav{position:fixed;top:0;left:0;right:0;height:52px;z-index:150;background:var(--surface,#16181c);border-bottom:1px solid var(--border,#2a2d35);display:flex;align-items:center;gap:.25rem;padding:0 1rem;font-family:var(--sans,"Syne",sans-serif)}' +
    '#pf-nav .pf-brand{font-weight:700;letter-spacing:-.02em;color:var(--text,#e8eaf0);margin-right:1rem;font-size:1rem;white-space:nowrap}' +
    '#pf-nav a{display:flex;align-items:center;gap:7px;padding:0 .9rem;height:100%;color:var(--text2,#8b8f9e);text-decoration:none;font-size:.85rem;font-weight:600;border-bottom:2px solid transparent;transition:color .15s}' +
    '#pf-nav a:hover{color:var(--text,#e8eaf0)}' +
    '#pf-nav a.active{color:var(--accent,#c8f060);border-bottom-color:var(--accent,#c8f060)}' +
    '#pf-nav svg{width:17px;height:17px;flex-shrink:0}' +
    '@media(max-width:768px){#pf-nav{padding:0 150px 0 .25rem}#pf-nav .pf-brand{display:none}#pf-nav a{flex:1;justify-content:center;padding:0 .4rem;font-size:.78rem}#pf-nav a svg{display:none}}' +
    '';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var nav = document.createElement('nav'); nav.id = 'pf-nav';
  nav.innerHTML = '<span class="pf-brand">MyInvest <span style="font-weight:500;font-size:.68rem;color:var(--text3,#6b6f7e);font-family:var(--mono,monospace)">v' + window.PF_VERSION + '</span></span>' + pages.map(function (p) {
    return '<a href="' + p.href + '" class="' + (p.key === file ? 'active' : '') + '"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24">' + p.icon + '</svg>' + p.label + '</a>';
  }).join('');
  function mount() { document.body.insertBefore(nav, document.body.firstChild); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
