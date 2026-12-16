// TOP 3 Adm na home: pontos internos do período manual vigente
// (sem reset automático — só zera quando o Fábio encerra o período
// no painel). Dados de /api/adm/top; só aparece quem tem pontos.
// Linha igual aos demais rankings: posição (1º, 2º, 3º), foto, nick, clube e
// pontos; com tag conhecida, clique abre o perfil (/player/TAG).
(() => {
  'use strict';
  const list = document.getElementById('home-adm-top');
  if (!list) return;
  const periodEl = document.getElementById('home-adm-period');
  const places = ['1º', '2º', '3º'];

  function renderEmpty(text) {
    list.replaceChildren();
    const p = document.createElement('p');
    p.className = 'home-loading';
    p.textContent = text;
    list.append(p);
  }

  async function load() {
    try {
      const r = await fetch('/api/adm/top', { cache: 'no-store' });
      if (!r.ok) throw new Error('indisponível');
      const data = await r.json();
      if (periodEl && data.periodLabel) {
        periodEl.textContent = data.periodLabel + (data.demo ? ' • exemplos da prévia' : '');
      }
      const top = Array.isArray(data.top) ? data.top : [];
      if (!top.length) {
        renderEmpty('Nenhum ponto lançado neste período ainda.');
        return;
      }
      list.replaceChildren();
      top.forEach((item, i) => {
        const row = document.createElement(item.tag ? 'a' : 'div');
        row.className = 'home-top-row home-adm-row';
        if (item.tag) row.href = '/player/' + encodeURIComponent(item.tag);
        const place = document.createElement('span');
        place.className = 'home-top-place home-place-' + (i + 1);
        place.textContent = places[i] || (i + 1) + 'º';
        const avatar = document.createElement('img');
        avatar.className = 'home-top-avatar';
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (item.iconId || 28000000) + '.png';
        avatar.alt = '';
        avatar.loading = 'lazy';
        avatar.onerror = () => { avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/28000000.png'; };
        const identity = document.createElement('div');
        identity.className = 'home-top-identity';
        const name = document.createElement('strong');
        name.className = 'home-adm-name';
        name.textContent = item.displayName || item.name;
        identity.append(name);
        if (item.clubName) {
          const club = document.createElement('span');
          club.className = 'home-top-detail';
          club.textContent = item.clubName;
          identity.append(club);
        }
        const score = document.createElement('strong');
        score.className = 'home-top-score';
        score.textContent = Number(item.points).toLocaleString('pt-BR') + ' pts';
        row.append(place, avatar, identity, score);
        list.append(row);
      });
    } catch {
      renderEmpty('Não foi possível carregar o TOP 3 Adm agora.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
