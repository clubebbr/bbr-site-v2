// Missões diárias na home — fase de teste só para presidente/vice.
// O bloco só aparece se /api/missoes/status confirmar a elegibilidade no
// servidor. Na prévia (*.pages.dev), onde o banco de contas é o de teste
// vazio e ninguém loga com a conta real, mostra uma demo interativa com
// dados de exemplo, claramente marcada. Em produção a demo nunca roda:
// o gate é o hostname terminar em .pages.dev.
(() => {
  'use strict';
  const card = document.getElementById('home-missoes');
  if (!card) return;
  const body = document.getElementById('home-missoes-body');
  const subtitle = document.getElementById('home-missoes-subtitle');
  const isPreview = location.hostname.endsWith('.pages.dev');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function timeLeft(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h > 0) return `termina em ${h}h${String(m).padStart(2, '0')}`;
    return `termina em ${m} min`;
  }

  function missionRow(mission, actions) {
    const row = el('div', 'home-missao-row is-' + mission.state);
    const main = el('div', 'home-missao-main');
    const head = el('div', 'home-missao-head');
    head.append(
      el('span', 'home-missao-level', mission.level),
      el('strong', 'home-missao-title', mission.title),
      el('span', 'home-missao-points', mission.points + ' pts')
    );
    main.append(head, el('p', 'home-missao-desc', mission.description));

    const bar = el('div', 'home-missao-bar');
    const fill = el('span', 'home-missao-bar-fill');
    fill.style.width = Math.min(100, (mission.progress / mission.target) * 100) + '%';
    bar.append(fill);
    const progressLine = el('div', 'home-missao-progress');
    progressLine.append(bar, el('span', 'home-missao-count', `${mission.progress}/${mission.target}`));
    main.append(progressLine);
    row.append(main);

    const action = el('div', 'home-missao-action');
    if (mission.state === 'available') {
      const btn = el('button', 'home-missao-btn', 'Ativar');
      btn.type = 'button';
      btn.addEventListener('click', () => actions.activate(mission, btn));
      action.append(btn);
    } else if (mission.state === 'active') {
      action.append(el('span', 'home-missao-state', 'Ativa'));
    } else if (mission.state === 'completed') {
      const btn = el('button', 'home-missao-btn is-claim', 'Resgatar pontos');
      btn.type = 'button';
      btn.addEventListener('click', () => actions.claim(mission, btn));
      action.append(btn);
    } else if (mission.state === 'claimed') {
      action.append(el('span', 'home-missao-state is-done', 'Resgatada'));
    } else if (mission.state === 'expired') {
      action.append(el('span', 'home-missao-state', 'Prazo encerrado'));
    }
    row.append(action);
    return row;
  }

  function rankingBlock(data) {
    const wrap = el('div', 'home-missoes-ranking');
    wrap.append(el('h3', 'home-missoes-ranking-title', 'Ranking do mês — teste'));
    if (!data.ranking.length) {
      wrap.append(el('p', 'home-missoes-note', 'Ninguém resgatou pontos ainda neste mês.'));
      return wrap;
    }
    data.ranking.forEach((item, i) => {
      const row = el('div', 'home-missoes-rank-row');
      row.append(
        el('span', 'home-top-place home-place-' + (i + 1), (i + 1) + 'º'),
        el('strong', 'home-missoes-rank-name', item.name),
        el('span', 'home-top-score', item.points + ' pts')
      );
      wrap.append(row);
    });
    if (data.myPosition && data.myPosition > data.ranking.length) {
      wrap.append(el('p', 'home-missoes-note',
        `Você está em ${data.myPosition}º com ${data.myPoints} pts.`));
    }
    return wrap;
  }

  function render(data, actions, note) {
    body.replaceChildren();
    if (data.pendingClaims && data.pendingClaims.length) {
      const pending = el('div', 'home-missoes-pending');
      pending.append(el('strong', '', 'Pontos aguardando resgate'));
      data.pendingClaims.forEach(item => {
        const line = el('div', 'home-missoes-pending-row');
        line.append(el('span', '', `${item.title} — ${item.points} pts`));
        const btn = el('button', 'home-missao-btn is-claim', 'Resgatar');
        btn.type = 'button';
        btn.addEventListener('click', () => actions.claim(item, btn));
        line.append(btn);
        pending.append(line);
      });
      body.append(pending);
    }
    data.missions.forEach(mission => body.append(missionRow(mission, actions)));
    body.append(rankingBlock(data));
    if (note) body.append(el('p', 'home-missoes-note', note));
    card.hidden = false;
  }

  async function post(path, payload) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir agora.');
    return data;
  }

  function realActions() {
    const run = async (btn, fn) => {
      btn.disabled = true;
      try {
        const data = await fn();
        if (data.eligible) renderReal(data);
        else card.hidden = true;
      } catch (error) {
        btn.disabled = false;
        btn.textContent = 'Tentar de novo';
        console.error('[BBR missões]', error);
      }
    };
    return {
      activate: (mission, btn) => run(btn, () => post('/api/missoes/activate', { missionId: mission.id })),
      claim: (mission, btn) => run(btn, () => post('/api/missoes/claim', { activationId: mission.activationId })),
    };
  }

  function renderReal(data) {
    subtitle.textContent = `${data.role} no ${data.clubName} • ${timeLeft(data.secondsRemaining)}`;
    render(data, realActions(),
      'Só contam partidas depois de ativar. O progresso atualiza em alguns minutos.' +
      (data.verificationError ? ' A conferência das partidas falhou agora; tente recarregar.' : ''));
  }

  // Demo da prévia: mesmos estados e botões, dados de exemplo locais.
  function renderDemo() {
    const state = {
      missions: [
        { id: 'facil', level: 'Fácil', title: 'Vença 2 partidas 3x3', description: 'Qualquer modo 3x3 vale.', points: 10, target: 2, progress: 0, state: 'available' },
        { id: 'media', level: 'Média', title: 'Vença 3 partidas em Combate', description: 'O modo da missão média muda todo dia.', points: 20, target: 3, progress: 0, state: 'available' },
        { id: 'dificil', level: 'Difícil', title: 'Seja o destaque 2 vezes', description: 'Destaque da partida (Star Player) em vitória.', points: 30, target: 2, progress: 0, state: 'available' },
      ],
      ranking: [
        { name: 'BBR | Emy', points: 140 },
        { name: 'sr. banana', points: 120 },
        { name: 'Você (prévia)', points: 90 },
        { name: 'BBR | Raposa', points: 60 },
      ],
      pendingClaims: [],
      myPoints: 90,
      myPosition: 3,
    };
    subtitle.textContent = 'Prévia com dados de exemplo — só presidente/vice verá isto';
    const actions = {
      activate(mission) {
        mission.state = 'active';
        draw();
      },
      claim(mission) {
        mission.state = 'claimed';
        state.myPoints += mission.points;
        const me = state.ranking.find(r => r.name === 'Você (prévia)');
        if (me) me.points = state.myPoints;
        state.ranking.sort((a, b) => b.points - a.points);
        state.myPosition = state.ranking.findIndex(r => r.name === 'Você (prévia)') + 1;
        draw();
      },
    };
    function draw() {
      render(state, actions,
        'Demo da prévia: ative uma missão e use o botão abaixo para simular partidas vencidas. ' +
        'Na versão real, o progresso vem do histórico de batalhas da API oficial.');
      const tools = el('div', 'home-missoes-demo-tools');
      const simulate = el('button', 'home-missao-btn is-demo', 'Simular partida vencida (prévia)');
      simulate.type = 'button';
      simulate.addEventListener('click', () => {
        state.missions.forEach(mission => {
          if (mission.state === 'active' && mission.progress < mission.target) {
            mission.progress += 1;
            if (mission.progress >= mission.target) mission.state = 'completed';
          }
        });
        draw();
      });
      const reset = el('button', 'home-missao-btn is-demo-ghost', 'Reiniciar demo');
      reset.type = 'button';
      reset.addEventListener('click', renderDemo);
      tools.append(simulate, reset);
      body.append(tools);
    }
    draw();
  }

  async function load() {
    try {
      const response = await fetch('/api/missoes/status', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const data = response.ok ? await response.json() : null;
      if (data && data.eligible) {
        renderReal(data);
        return;
      }
      if (isPreview) renderDemo();
    } catch {
      if (isPreview) renderDemo();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
