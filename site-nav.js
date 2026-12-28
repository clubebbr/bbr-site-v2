/* Navbar compartilhada: injeta o mesmo cabeçalho/menu lateral do site principal. */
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
    entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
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
    // Perfil: logado vai ao próprio perfil (/player/TAG, resolvido pela sessão abaixo);
    // deslogado cai em /conta/ (login/criar conta). O href inicial é o destino deslogado.
    ['perfil', '/conta/', 'Perfil', 'conta', null]
  ];
  var ownTag = null; // tag da sessão, quando logado
  function activeBottomKey() {
    var path = window.location.pathname.replace(/\/$/, '') || '/';
    if (path === '/') return 'home';
    if (path === '/clubes' || path.indexOf('/clube/') === 0) return 'clubes';
    if (path === '/membros') return 'membros';
    if (path === '/ranqueado') return 'ranqueado';
    if (path === '/conta') return 'perfil';
    // Perfil de outra pessoa não destaca; o próprio destaca quando a sessão confirma a tag.
    if (ownTag && path.toUpperCase() === '/PLAYER/' + ownTag) return 'perfil';
    return null;
  }
  function buildBottomNav() {
    if (document.querySelector('.bbr-bottom-nav')) return;
    var nav = document.createElement('nav');
    nav.className = 'bbr-bottom-nav';
    nav.setAttribute('aria-label', 'Navegação rápida');
    nav.innerHTML = bottomItems.map(function (item) {
      return '<a class="bbr-bottom-item" data-bottom-key="' + item[0] + '"' +
        (item[4] ? ' data-bottom-tab="' + item[4] + '"' : '') +
        ' href="' + item[1] + '">' + svg(icons[item[3]]) +
        '<span>' + item[2] + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('bbr-has-bottom-nav');
    function sync() {
      var key = activeBottomKey();
      nav.querySelectorAll('.bbr-bottom-item').forEach(function (link) {
        var active = link.getAttribute('data-bottom-key') === key;
        link.classList.toggle('active', active);
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });
    }
    // Resolve o destino do item Perfil pela sessão (só mobile, onde a barra aparece).
    var perfilLink = nav.querySelector('[data-bottom-key="perfil"]');
    var sessionPromise = null;
    if (perfilLink && window.matchMedia('(max-width: 768px)').matches) {
      sessionPromise = fetch('/api/contas/session', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          var tag = data && data.user ? String(data.user.player_tag || '').replace(/^#/, '').toUpperCase() : '';
          if (tag) {
            ownTag = tag;
            perfilLink.href = '/player/' + encodeURIComponent(tag);
            sync();
          }
          return ownTag;
        })
        .catch(function () { return null; });
    }
    nav.addEventListener('click', function (event) {
      var link = event.target.closest('.bbr-bottom-item');
      if (!link) return;
      // Toque no Perfil antes de a sessão responder: espera a resposta para não
      // mandar quem está logado para a tela de login por engano.
      if (link === perfilLink && sessionPromise && !ownTag) {
        event.preventDefault();
        sessionPromise.then(function () { window.location.href = perfilLink.href; });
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
    window.addEventListener('popstate', function () { setTimeout(sync, 0); });
    sync();
  }
  function svg(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }
  function build() {
    buildBottomNav();
    // Na página principal (SPA) o cabeçalho já existe no HTML: só a barra inferior entra.
    if (document.getElementById('site-nav-tabs')) return;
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
      svg('<path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>') +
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
