// Missões diárias na home — fase de teste só para presidente/vice.
// O bloco só aparece se /api/missoes/status confirmar a elegibilidade no
// servidor. Na prévia (*.pages.dev), onde o banco de contas é o de teste
// vazio e ninguém loga com a conta real, mostra uma demo interativa com
// dados de exemplo, claramente marcada. Em produção a demo nunca roda:
// o gate é o hostname terminar em .pages.dev.
// Quantas linhas o ranking mostra recolhido: os 5 primeiros mais todo
// mundo empatado em pontos com o 5º colocado (não corta no meio do empate).
// Função pura fora do IIFE para ser testável (missions.test.mjs).
function bbrRankingCollapsedCount(ranking) {
  if (ranking.length <= 5) return ranking.length;
  const cutoffPoints = ranking[4].points;
  let count = 5;
  while (count < ranking.length && ranking[count].points === cutoffPoints) {
    count += 1;
  }
  return count;
}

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

  // Tempo restante do dia da missão (05:00–04:59 America/Sao_Paulo, igual
  // ao reset diário do Brawl Stars), atualizado ao vivo no subtítulo.
  let countdownTimer = null;
  function formatRemaining(ms) {
    if (ms <= 0) return 'Termina agora';
    const totalMin = Math.ceil(ms / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0) return `Termina em ${h}h ${String(m).padStart(2, '0')}min`;
    return `Termina em ${m} min`;
  }

  function startCountdown(prefix, endsAtMs, onExpire) {
    if (countdownTimer) clearInterval(countdownTimer);
    const update = () => {
      const remaining = endsAtMs - Date.now();
      subtitle.textContent = prefix
        ? `${prefix} • ${formatRemaining(remaining)} (até às 04:59)`
        : `${formatRemaining(remaining)} (até às 04:59)`;
      if (remaining <= 0) {
        clearInterval(countdownTimer);
        countdownTimer = null;
        if (onExpire) onExpire();
      }
    };
    update();
    countdownTimer = setInterval(update, 30000);
  }

  // Janela do dia da missão em São Paulo, para a demo mostrar as missões
  // reais do dia e o mesmo tempo restante da versão logada.
  const SP_FORMAT = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  function spParts(date) {
    const parts = {};
    for (const part of SP_FORMAT.formatToParts(date)) parts[part.type] = part.value;
    return {
      year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
      hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second),
    };
  }
  function spWallToUtc(year, month, day, hour) {
    let guess = Date.UTC(year, month - 1, day, hour, 0, 0);
    for (let i = 0; i < 2; i += 1) {
      const p = spParts(new Date(guess));
      const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      guess += Date.UTC(year, month - 1, day, hour, 0, 0) - seen;
    }
    return guess;
  }
  function currentMissionWindow(now = Date.now()) {
    const p = spParts(new Date(now));
    let { year, month, day } = p;
    if (p.hour < 5) {
      const shifted = new Date(Date.UTC(year, month - 1, day - 1));
      year = shifted.getUTCFullYear();
      month = shifted.getUTCMonth() + 1;
      day = shifted.getUTCDate();
    }
    const start = spWallToUtc(year, month, day, 5);
    return { year, month, day, start, end: start + 24 * 60 * 60 * 1000 };
  }

  // Mesmo catálogo do servidor (functions/_missoes/missions.mjs), só para a
  // demo da prévia exibir as missões reais do dia.
  const DEMO_MEDIUM_MODES = [
    { mode: 'gemGrab', label: 'Pique-Gema' },
    { mode: 'brawlBall', label: 'Fute-Brawl' },
    { mode: 'heist', label: 'Roubo' },
    { mode: 'bounty', label: 'Caça-Estrelas' },
    { mode: 'hotZone', label: 'Zona Estratégica' },
    { mode: 'knockout', label: 'Nocaute' },
  ];
  // Mesma rotação da fácil do servidor: âncora 02/01/2027 = 3x3,
  // 03/01 Combate solo/duo, 04/01 duas seguidas, ciclo de 3. Bônus da
  // difícil valendo a partir de 03/01/2027.
  const DEMO_EASY_VARIANTS = [
    { kind: 'win3v3', target: 2, title: 'Vença 2 partidas 3x3', description: '' },
    { kind: 'showdown', target: 2, title: 'Fique no top 4 do Combate solo ou top 2 no duo, 2 vezes', description: '' },
    { kind: 'streak', target: 2, title: 'Vença 2 partidas seguidas', description: 'Em qualquer modo. Perder zera a sequência.' },
  ];
  function demoMissionsForDay({ year, month, day }) {
    const n = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
    const medium = DEMO_MEDIUM_MODES[((n % 6) + 6) % 6];
    const hardIsStar = ((n % 2) + 2) % 2 === 0;
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const anchor = Math.floor(Date.UTC(2027, 0, 2) / 86400000);
    const easy = DEMO_EASY_VARIANTS[dateKey < '2027-01-02' ? 0 : (((n - anchor) % 3) + 3) % 3];
    const bonusEligible = dateKey >= '2027-01-03';
    return [
      { id: 'facil', level: 'Fácil', kind: easy.kind, title: easy.title, description: easy.description, points: 10, target: easy.target, progress: 0, state: 'available' },
      { id: 'media', level: 'Média', kind: 'winMode', mode: medium.mode, title: `Vença 3 partidas em ${medium.label}`, description: 'O modo muda todo dia.', points: 20, target: 3, progress: 0, state: 'available' },
      hardIsStar
        ? { id: 'dificil', level: 'Difícil', kind: 'star', bonusEligible, title: 'Seja o CRAQUE 2 vezes', description: 'Só conta em vitória.', points: 30, target: 2, progress: 0, state: 'available' }
        : { id: 'dificil', level: 'Difícil', kind: 'trio', bonusEligible, title: 'Vença 2 partidas em trio com a BBR', description: 'Com outro membro BBR no time.', points: 30, target: 2, progress: 0, state: 'available' },
    ];
  }

  // Ícone de cada missão, na linha do topo ao lado do nível (o título
  // continua em largura total, sem voltar a quebrar no celular).
  // Fácil: mesmo 3x3 dos perfis. Média: ícone oficial do modo no CDN do
  // Brawlify (mesma fonte dos ícones de perfil/clube do site). Trio:
  // escudo de clube já usado no perfil. CRAQUE: estrela dourada simples.
  const MODE_ICON_IDS = {
    gemGrab: 48000000, brawlBall: 48000005, heist: 48000002,
    bounty: 48000003, hotZone: 48000017, knockout: 48000020,
  };
  function missionIcon(mission) {
    if (mission.kind === 'star') {
      const span = el('span', 'home-missao-icon is-star');
      span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.9 7.5.8-5.6 5.1 1.6 7.4L12 18.2 5.4 22l1.6-7.4L1.4 9.5l7.5-.8z" fill="#ffd66b" stroke="#8a5a00" stroke-width="1.2" stroke-linejoin="round"/></svg>';
      return span;
    }
    if (mission.kind === 'streak') {
      const span = el('span', 'home-missao-icon is-streak');
      span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4.5-4.5 6.8-4.5 11a4.5 4.5 0 0 0 9 0c0-1.8-.8-3-1.7-4.3-.3 1-.9 1.7-1.8 2.1.3-3-0.3-6.3-1-8.8z" fill="#ff9f43" stroke="#9a4a00" stroke-width="1.1" stroke-linejoin="round"/></svg>';
      return span;
    }
    let src = '';
    if (mission.kind === 'win3v3') src = 'imagens/3v3.png';
    else if (mission.kind === 'showdown') src = 'imagens/soloshowdown.png';
    else if (mission.kind === 'trio') src = 'imagens/club.png';
    else if (mission.kind === 'winMode' && MODE_ICON_IDS[mission.mode]) {
      src = 'https://cdn.brawlify.com/game-modes/regular/' + MODE_ICON_IDS[mission.mode] + '.png';
    }
    if (!src) return null;
    const img = el('img', 'home-missao-icon');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    return img;
  }

  function missionRow(mission, actions) {
    const row = el('div', 'home-missao-row is-' + mission.state);
    const main = el('div', 'home-missao-main');
    // Linha do topo: nível à esquerda; pontos e estado à direita, na mesma
    // linha. O título fica sozinho embaixo, em largura total, para não
    // quebrar no celular por causa do botão/estado ao lado.
    const head = el('div', 'home-missao-head');
    const meta = el('span', 'home-missao-meta');
    meta.append(el('span', 'home-missao-points', mission.points + ' pts'));
    if (mission.state === 'active') {
      meta.append(el('span', 'home-missao-state', 'Ativa'));
    } else if (mission.state === 'claimed') {
      meta.append(el('span', 'home-missao-state is-done', 'Resgatada'));
    } else if (mission.state === 'expired') {
      meta.append(el('span', 'home-missao-state', 'Prazo encerrado'));
    }
    const levelWrap = el('span', 'home-missao-level-wrap');
    const icon = missionIcon(mission);
    if (icon) levelWrap.append(icon);
    levelWrap.append(el('span', 'home-missao-level', mission.level));
    head.append(levelWrap, meta);
    main.append(head, el('strong', 'home-missao-title', mission.title));
    if (mission.description) {
      main.append(el('p', 'home-missao-desc', mission.description));
    }
    // Bônus de eficiência da difícil (a partir de 03/01/2027): fechado,
    // mostra o bônus ganho; ativa, tentativas e maior bônus ainda possível;
    // disponível, só o aviso curto. Uma linha, no mesmo estilo da descrição.
    if (mission.bonusEligible) {
      let bonusText = '';
      if (mission.bonusPoints > 0) {
        bonusText = `+${mission.bonusPoints} de bônus (${mission.attempts} partidas)`;
      } else if (mission.state === 'active' && mission.bonusPossible > 0) {
        bonusText = `${mission.attempts} partidas • bônus possível +${mission.bonusPossible}`;
      } else if (mission.state === 'available') {
        bonusText = 'Bônus de até +15 fechando em poucas partidas.';
      }
      if (bonusText) main.append(el('p', 'home-missao-desc is-bonus', bonusText));
    }

    const bar = el('div', 'home-missao-bar');
    const fill = el('span', 'home-missao-bar-fill');
    fill.style.width = Math.min(100, (mission.progress / mission.target) * 100) + '%';
    bar.append(fill);
    const progressLine = el('div', 'home-missao-progress');
    progressLine.append(bar, el('span', 'home-missao-count', `${mission.progress}/${mission.target}`));
    main.append(progressLine);
    row.append(main);

    const action = el('div', 'home-missao-action');
    // Sem botão Ativar por card: um botão único ativa as 3 missões do dia.
    if (mission.state === 'completed') {
      const btn = el('button', 'home-missao-btn is-claim', 'Resgatar pontos');
      btn.type = 'button';
      btn.addEventListener('click', () => actions.claim(mission, btn));
      action.append(btn);
    }
    // Sem botão (ativa/resgatada/encerrada) não sobra coluna vazia: o
    // estado já está na linha do topo.
    if (action.childNodes.length) row.append(action);
    return row;
  }

  function rankingBlock(data) {
    const wrap = el('div', 'home-missoes-ranking');
    wrap.append(el('h3', 'home-missoes-ranking-title', 'Ranking do mês — teste'));
    if (!data.ranking.length) {
      wrap.append(el('p', 'home-missoes-note', 'Ninguém resgatou pontos ainda neste mês.'));
      return wrap;
    }
    // Posição individual sequencial (1º, 2º, 3º...) na ordem que veio do
    // servidor: pontos, missões difíceis e, dentro do empate, ordem de
    // resgate dos pontos.
    const list = el('div', 'home-missoes-rank-list');
    let expanded = false;

    function rankRow(item, place) {
      const row = el('div', 'home-missoes-rank-row');
      // Ícone + nome clicáveis pro perfil (/player/TAG), igual aos outros
      // rankings da home. Sem tag (demo da prévia), fica só o ícone de
      // exemplo e o nome, sem link quebrado.
      const identity = el(item.tag ? 'a' : 'span', 'home-missoes-rank-link');
      if (item.tag) {
        identity.href = '/player/' + encodeURIComponent(item.tag);
        identity.title = 'Ver perfil de ' + item.name;
        identity.setAttribute('aria-label', 'Ver perfil de ' + item.name);
      }
      const avatar = el('img', 'home-missoes-rank-avatar');
      avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' +
        (item.iconId || 28000000) + '.png';
      avatar.alt = '';
      avatar.loading = 'lazy';
      avatar.onerror = () => {
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/28000000.png';
      };
      identity.append(avatar, el('strong', 'home-missoes-rank-name', item.name));
      row.append(
        el('span', 'home-top-place home-place-' + place, place + 'º'),
        identity,
        el('span', 'home-top-score', item.points + ' pts')
      );
      return row;
    }

    const collapsedCount = bbrRankingCollapsedCount(data.ranking);

    function draw() {
      const visible = expanded ? data.ranking : data.ranking.slice(0, collapsedCount);
      // Linhas além da vista recolhida só são criadas ao expandir: os ícones
      // dos demais só carregam quando a pessoa toca em "Mostrar todos".
      list.replaceChildren(...visible.map((item, i) => rankRow(item, i + 1)));
      if (toggle) {
        toggle.textContent = expanded ? 'Mostrar menos' : 'Mostrar todos';
        toggle.setAttribute('aria-expanded', String(expanded));
      }
    }

    let toggle = null;
    if (data.ranking.length > collapsedCount) {
      toggle = el('button', 'home-missao-btn home-missoes-rank-toggle', 'Mostrar todos');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.addEventListener('click', () => {
        expanded = !expanded;
        draw();
      });
    }
    wrap.append(list);
    if (toggle) wrap.append(toggle);
    draw();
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
    const available = data.missions.filter(m => m.state === 'available');
    if (available.length) {
      const someActive = data.missions.some(m => m.state !== 'available');
      const activateAll = el('button', 'home-missao-btn is-activate home-missoes-activate-all',
        someActive ? 'Ativar missões restantes' : 'Ativar missões de hoje');
      activateAll.type = 'button';
      activateAll.addEventListener('click', () => actions.activateAll(activateAll));
      body.append(activateAll);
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
      activateAll: btn => run(btn, () => post('/api/missoes/activate', { all: true })),
      claim: (mission, btn) => run(btn, () => post('/api/missoes/claim', { activationId: mission.activationId })),
    };
  }

  function renderReal(data) {
    const endsAt = Date.parse(data.windowEndsAt) ||
      (Date.now() + (data.secondsRemaining || 0) * 1000);
    startCountdown('', endsAt, load);
    render(data, realActions(),
      'Só contam partidas depois de ativar. O progresso atualiza em alguns minutos.' +
      (data.verificationError ? ' A conferência das partidas falhou agora; tente recarregar.' : ''));
  }

  // Demo da prévia: mesmos estados e botões, dados de exemplo locais.
  function renderDemo() {
    const dayWindow = currentMissionWindow();
    const state = {
      missions: demoMissionsForDay(dayWindow),
      ranking: [
        { name: 'BBR | Emy', points: 140 },
        { name: 'sr. banana', points: 120 },
        { name: 'Você (prévia)', points: 90 },
        { name: 'BBR | Raposa', points: 60 },
        { name: 'BBR | Ligeiro', points: 60 },
        { name: 'BBR | Felps', points: 60 },
        { name: 'BBR | Chronos', points: 30 },
      ],
      pendingClaims: [],
      myPoints: 90,
      myPosition: 3,
      myRankIndex: 2,
    };
    startCountdown(
      'Prévia com dados de exemplo — só presidente/vice verá isto',
      dayWindow.end,
      renderDemo
    );
    const actions = {
      activateAll() {
        state.missions.forEach(mission => {
          if (mission.state === 'available') mission.state = 'active';
        });
        draw();
      },
      claim(mission) {
        mission.state = 'claimed';
        state.myPoints += mission.points;
        const me = state.ranking.find(r => r.name === 'Você (prévia)');
        if (me) me.points = state.myPoints;
        state.ranking.sort((a, b) => b.points - a.points);
        state.myRankIndex = state.ranking.findIndex(r => r.name === 'Você (prévia)');
        state.myPosition = state.myRankIndex + 1;
        draw();
      },
    };
    function draw() {
      render(state, actions,
        'Demo da prévia: ative as missões e use o botão abaixo para simular partidas vencidas. ' +
        'Na versão real, o progresso vem do histórico de batalhas da API oficial.');
      const tools = el('div', 'home-missoes-demo-tools');
      const simulate = el('button', 'home-missao-btn is-demo', 'Simular partida vencida (prévia)');
      simulate.type = 'button';
      simulate.addEventListener('click', () => {
        state.missions.forEach(mission => {
          if (mission.state === 'active' && mission.progress < mission.target) {
            mission.progress += 1;
            if (mission.bonusEligible) {
              mission.attempts = mission.progress;
              if (mission.progress >= mission.target) {
                mission.bonusPoints = mission.kind === 'trio'
                  ? (mission.attempts <= 2 ? 15 : mission.attempts === 3 ? 5 : 0)
                  : (mission.attempts <= 5 ? 15 : mission.attempts <= 7 ? 10 : mission.attempts <= 10 ? 5 : 0);
              } else {
                mission.bonusPossible = 15;
              }
            }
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
