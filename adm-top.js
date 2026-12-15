// TOP 3 Adm na home: pontos internos do período atual (reset mensal
// dia 1º às 07h). Dados de /api/adm/top; só aparece quem tem pontos.
(() => {
  'use strict';
  const list = document.getElementById('home-adm-top');
  if (!list) return;
  const periodEl = document.getElementById('home-adm-period');
  const medals = ['🥇', '🥈', '🥉'];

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
        const row = document.createElement('div');
        row.className = 'home-top-row home-adm-row';
        const place = document.createElement('span');
        place.className = 'home-top-place home-place-' + (i + 1);
        place.textContent = medals[i] || String(i + 1);
        const identity = document.createElement('div');
        identity.className = 'home-top-identity';
        const name = document.createElement('strong');
        name.className = 'home-adm-name';
        name.textContent = item.name;
        identity.append(name);
        const score = document.createElement('strong');
        score.className = 'home-top-score';
        score.textContent = Number(item.points).toLocaleString('pt-BR') + ' pts';
        row.append(place, identity, score);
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
