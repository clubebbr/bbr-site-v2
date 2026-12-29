/* Navbar compartilhada: injeta o mesmo cabeçalho/menu lateral do site principal.
   Barra inferior (mobile): Início, Clubes, Membros, Ranqueado e Menu (hambúrguer
   abrindo o menu lateral). No topo, no lugar do hambúrguer, fica o botão Entrar
   (desconectado) ou o ícone de perfil redondo (conectado). */
(function () {
  var icons = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    clubes: '<path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 12h6M12 9v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    membros: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    ranqueado: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    conta: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    awards: '<path d="M8 4h8v4a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 12v5M8 21h8M10 17h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    mega: '<path d="M12 21c0-4 0-7 .5-10M12 11c-3 1-6-.5-6.5-3C5 5 7.5 3 9.8 4c1.6.7 2.2 2.2 2.2 4 0-1.8.6-3.3 2.2-4C16.5 3 19 5 18.5 8c-.5 2.5-3.5 4-6.5 3Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    regras: '<path d="M6 3h13v18H6zM6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2M9 8h6M9 12h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
  };
  /* Menu lateral: no mobile os destinos da barra inferior somem daqui (sem duplicar),
     exceto Minha conta, que fica no menu a pedido do Fábio; entra o secundário Regras.
     Punições não entra no menu (só adms, por link direto). No desktop o menu segue completo. */
  var items = [
    ['/', 'Início', 'home', 'bbr-nav-primary'],
    ['/clubes', 'Clubes', 'clubes', 'bbr-nav-primary'],
    ['/membros', 'Membros', 'membros', 'bbr-nav-primary'],
    ['/ranqueado', 'Ranqueado', 'ranqueado', 'bbr-nav-primary'],
    ['/conta/', 'Minha conta', 'conta', ''],
    ['/awards', 'BBR AWARDS 2026', 'awards', ''],
    ['/mega-da-virada', 'Mega da Virada', 'mega', ''],
    ['/regras', 'Regras', 'regras', 'bbr-nav-secondary'],
    ['https://chat.whatsapp.com/DwEVHuudXZcKQdIjm5Skmc?s=cl&p=a&ilr=1', 'Entrar na BBR', 'entrar', '']
  ];
  var bottomItems = [
    ['home', '/', 'Início', 'home', 'home'],
    ['clubes', '/clubes', 'Clubes', 'clubes', 'clubes'],
    ['membros', '/membros', 'Membros', 'membros', 'ranking'],
    ['ranqueado', '/ranqueado', 'Ranqueado', 'ranqueado', 'ranqueada'],
    // Menu: abre o mesmo menu lateral de sempre (Minha conta, BBR AWARDS 2026,
    // Mega da Virada, Regras, Entrar na BBR). Não é link: é botão.
    ['menu', null, 'Menu', 'menu', null]
  ];
  function svg(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }
  function drawerIsOpen() {
    return document.body.classList.contains('profile-mobile-menu-open') ||
      document.body.classList.contains('bbr-nav-open');
  }
  function toggleDrawer() {
    // Página principal (SPA): o botão do topo continua no DOM (oculto no mobile)
    // e concentra a lógica de abrir/fechar; páginas internas idem com o toggle delas.
    var toggle = document.getElementById('profile-mobile-menu-toggle') ||
      document.querySelector('.bbr-nav-toggle');
    if (toggle) toggle.click();
  }
  function activeBottomKey() {
    var path = window.location.pathname.replace(/\/$/, '') || '/';
    if (path === '/') return 'home';
    if (path === '/clubes' || path.indexOf('/clube/') === 0) return 'clubes';
    if (path === '/membros') return 'membros';
    if (path === '/ranqueado') return 'ranqueado';
    return null;
  }
  function buildBottomNav() {
    if (document.querySelector('.bbr-bottom-nav')) return;
    var nav = document.createElement('nav');
    nav.className = 'bbr-bottom-nav';
    nav.setAttribute('aria-label', 'Navegação rápida');
    nav.innerHTML = bottomItems.map(function (item) {
      if (item[0] === 'menu') {
        return '<button type="button" class="bbr-bottom-item" data-bottom-key="menu"' +
          ' aria-label="Abrir menu de navegação" aria-expanded="false">' +
          svg(icons[item[3]]) + '<span>' + item[2] + '</span></button>';
      }
      return '<a class="bbr-bottom-item" data-bottom-key="' + item[0] + '"' +
        (item[4] ? ' data-bottom-tab="' + item[4] + '"' : '') +
        ' href="' + item[1] + '">' + svg(icons[item[3]]) +
        '<span>' + item[2] + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('bbr-has-bottom-nav');
    var menuBtn = nav.querySelector('[data-bottom-key="menu"]');
    function sync() {
      var key = activeBottomKey();
      var open = drawerIsOpen();
      nav.querySelectorAll('.bbr-bottom-item').forEach(function (link) {
        var itemKey = link.getAttribute('data-bottom-key');
        var active = itemKey === 'menu' ? open : itemKey === key;
        link.classList.toggle('active', active);
        if (itemKey === 'menu') {
          link.setAttribute('aria-expanded', String(open));
          link.setAttribute('aria-label', open ? 'Fechar menu de navegação' : 'Abrir menu de navegação');
        } else if (active) {
          link.setAttribute('aria-current', 'page');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    }
    nav.addEventListener('click', function (event) {
      var link = event.target.closest('.bbr-bottom-item');
      if (!link) return;
      if (link === menuBtn) {
        toggleDrawer();
        setTimeout(sync, 0);
        return;
      }
      var tab = link.getAttribute('data-bottom-tab');
      var tabBtn = tab && document.querySelector('.nav-tabs .tab-btn[data-tab="' + tab + '"]');
      if (tabBtn) {
        event.preventDefault();
        tabBtn.click();
        setTimeout(sync, 0);
      }
    });
    // Fechar pelo X, pelo fundo escuro ou por um item do menu também apaga o destaque.
    document.addEventListener('click', function () { setTimeout(sync, 0); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setTimeout(sync, 0);
    });
    window.addEventListener('popstate', function () { setTimeout(sync, 0); });
    sync();
  }
  /* Botão de conta no topo: "Entrar" desconectado; ícone de perfil redondo
     conectado, levando ao próprio perfil. Enquanto a sessão não responde,
     fica um espaço reservado discreto (sem piscar o estado errado). */
  function buildAccountButton(header) {
    if (!header || header.querySelector('.bbr-account-btn')) return;
    var btn = document.createElement('a');
    btn.className = 'bbr-account-btn is-loading';
    btn.href = '/conta/';
    btn.setAttribute('aria-label', 'Entrar na minha conta');
    btn.innerHTML = '<span class="bbr-account-btn-text" aria-hidden="true"></span>';
    header.appendChild(btn);
    function showEntrar() {
      btn.className = 'bbr-account-btn is-entrar';
      btn.href = '/conta/';
      btn.setAttribute('aria-label', 'Entrar na minha conta');
      btn.innerHTML = '<span class="bbr-account-btn-text">Entrar</span>';
    }
    function showAvatar(tag) {
      btn.className = 'bbr-account-btn is-avatar';
      btn.href = '/player/' + encodeURIComponent(tag);
      btn.setAttribute('aria-label', 'Abrir meu perfil');
      btn.innerHTML = svg(icons.conta);
      fetch('https://bbr-api.clubebrawlersbrasil.workers.dev/v1/players/' + encodeURIComponent(tag),
        { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (player) {
          var iconId = player && player.icon && player.icon.id;
          if (!iconId) return;
          var img = document.createElement('img');
          img.alt = '';
          img.loading = 'eager';
          img.onerror = function () { img.remove(); };
          img.src = 'https://cdn.brawlify.com/profile-icons/regular/' + iconId + '.png';
          btn.replaceChildren(img);
        })
        .catch(function () { /* mantém o ícone genérico */ });
    }
    // Só na prévia (*.pages.dev): ?simular-conectado=TAG mostra o estado conectado,
    // já que a sessão real não existe no domínio de prévia.
    var simTag = '';
    if (/\.pages\.dev$/.test(window.location.hostname)) {
      try {
        simTag = String(new URLSearchParams(window.location.search).get('simular-conectado') || '')
          .replace(/^#/, '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      } catch (e) { simTag = ''; }
    }
    if (simTag) { showAvatar(simTag); return; }
    fetch('/api/contas/session', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var tag = data && data.user
          ? String(data.user.player_tag || '').replace(/^#/, '').toUpperCase()
          : '';
        if (tag) showAvatar(tag);
        else showEntrar();
      })
      .catch(showEntrar);
  }
  function build() {
    buildBottomNav();
    // Na página principal (SPA) o cabeçalho já existe no HTML: só entram a barra
    // inferior e o botão de conta no topo.
    var mainHeader = document.querySelector('.header');
    if (document.getElementById('site-nav-tabs')) {
      buildAccountButton(mainHeader);
      return;
    }
    if (document.querySelector('.bbr-nav-header')) return;
    var path = window.location.pathname.replace(/\/$/, '') || '/';
    var header = document.createElement('header');
    header.className = 'bbr-nav-header';
    header.innerHTML =
      '<a class="bbr-nav-home" href="/" aria-label="Ir para a página inicial">' +
      '<img class="nav-brand-logo" src="/imagens/logobbrbranco.png" alt="BBR">' +
      svg('<path d="M12 2.8 2.7 10.4a1 1 0 0 0 1.3 1.5l.8-.7V20a1.2 1.2 0 0 0 1.2 1.2h4.3v-6.1h3.4v6.1H18a1.2 1.2 0 0 0 1.2-1.2v-8.8l.8.7a1 1 0 1 0 1.3-1.5L12 2.8Z" fill="currentColor"/>') +
      '</a>' +
      '<button class="bbr-nav-toggle" type="button" aria-label="Abrir menu de navegação" aria-controls="bbr-site-nav" aria-expanded="false">' +
      svg(icons.menu) +
      '</button>';
    var nav = document.createElement('nav');
    nav.className = 'bbr-nav-drawer';
    nav.id = 'bbr-site-nav';
    nav.setAttribute('aria-label', 'Navegação principal');
    var html = '<button class="bbr-nav-close" type="button" aria-label="Fechar menu">' +
      svg('<path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>') +
      '</button>';
    items.forEach(function (item) {
      var itemPath = item[0].replace(/\/$/, '') || '/';
      var active = path === itemPath || (itemPath !== '/' && path.indexOf(itemPath + '/') === 0);
      html += '<a class="bbr-nav-item' + (item[3] ? ' ' + item[3] : '') + (active ? ' active' : '') + '" href="' + item[0] + '"' +
        (item[0].indexOf('http') === 0 ? ' target="_blank" rel="noopener"' : '') +
        (active ? ' aria-current="page"' : '') + '>' + svg(icons[item[2]]) +
        '<span>' + item[1] + '</span></a>';
    });
    nav.innerHTML = html;
    header.appendChild(nav);
    var backdrop = document.createElement('button');
    backdrop.className = 'bbr-nav-backdrop';
    backdrop.type = 'button';
    backdrop.setAttribute('aria-label', 'Fechar menu');
    document.body.insertBefore(backdrop, document.body.firstChild);
    document.body.insertBefore(header, document.body.firstChild);
    buildAccountButton(header);

    var toggle = header.querySelector('.bbr-nav-toggle');
    function close() {
      document.body.classList.remove('bbr-nav-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Abrir menu de navegação');
    }
    toggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('bbr-nav-open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Fechar menu de navegação' : 'Abrir menu de navegação');
    });
    nav.querySelector('.bbr-nav-close').addEventListener('click', close);
    backdrop.addEventListener('click', close);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') close();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build);
  } else {
    build();
  }
})();
