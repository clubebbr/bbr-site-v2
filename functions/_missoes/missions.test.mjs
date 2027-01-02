// Testes das missões diárias: node --test functions/_missoes/missions.test.mjs
// D1 simulado com SQLite real (node:sqlite), batalhas simuladas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  currentMissionDay, missionWindow, missionsForDay, findEligibleRole,
  battleCounts, ensureMissionTables, activateMission, activateAllMissions, applyBattlelog,
  claimMission, monthlyRanking, missionsStatus, bonusForAttempts,
  attemptCounts, activationAttempts,
} from './missions.mjs';

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, player_name TEXT, player_tag TEXT)`);
  return {
    sqlite,
    prepare(sql) {
      // Preguiçoso como o D1: o SQL só é compilado ao executar, então um
      // batch pode criar a tabela e o índice dela na mesma chamada.
      let binds = [];
      const api = {
        bind(...args) { binds = args; return api; },
        async first() { return sqlite.prepare(sql).get(...binds) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...binds) }; },
        async run() {
          const info = sqlite.prepare(sql).run(...binds);
          return { meta: { changes: Number(info.changes) } };
        },
      };
      return api;
    },
    async batch(statements) {
      const out = [];
      for (const stmt of statements) out.push(await stmt.run());
      return out;
    },
  };
}

// 29/12/2026 10:00 em São Paulo = 13:00 UTC.
const NOW = Date.UTC(2026, 11, 29, 13, 0, 0);
const USER = { id: 'acc-1', player_tag: '2GLJJJQU9', player_name: 'BBR | Binho' };

function battle({ time, mode = 'gemGrab', type = 'ranked', result = 'victory', star = null, teams = null, rank = null }) {
  return {
    battleTime: time,
    event: { mode, map: 'Mapa' },
    battle: {
      type, result, rank,
      starPlayer: star ? { tag: star } : null,
      teams: teams || [[{ tag: '#2GLJJJQU9' }, { tag: '#AAAA' }, { tag: '#BBBB' }], [{ tag: '#CCCC' }]],
    },
  };
}

test('dia da missão vira às 05:00 de São Paulo (reset do Brawl Stars)', () => {
  // 04:59 SP ainda é o dia anterior; 05:00 SP começa o dia novo.
  assert.equal(currentMissionDay(Date.UTC(2026, 11, 29, 7, 59)).missionDate, '2026-12-28');
  assert.equal(currentMissionDay(Date.UTC(2026, 11, 29, 8, 0)).missionDate, '2026-12-29');
  // 04:30 SP pertence ao dia anterior; 05:30 SP já é o dia novo.
  assert.equal(currentMissionDay(Date.UTC(2026, 11, 29, 7, 30)).missionDate, '2026-12-28');
  assert.equal(currentMissionDay(Date.UTC(2026, 11, 29, 8, 30)).missionDate, '2026-12-29');
  const window = missionWindow('2026-12-29');
  assert.equal(new Date(window.start).toISOString(), '2026-12-29T08:00:00.000Z');
  assert.equal(new Date(window.end).toISOString(), '2026-12-30T08:00:00.000Z');
});

test('catálogo do dia: 3 missões, 10/20/30, difícil sem Ranqueado', () => {
  const missions = missionsForDay('2026-12-29');
  assert.equal(missions.length, 3);
  assert.deepEqual(missions.map(m => m.points), [10, 20, 30]);
  assert.ok(['star', 'trio'].includes(missions[2].kind));
  // 29/12: média é heist/Roubo e a difícil é o CRAQUE (Star Player).
  assert.equal(missions[1].mode, 'heist');
  assert.equal(missions[1].title, 'Vença 3 partidas em Roubo');
  assert.equal(missions[2].kind, 'star');
  assert.equal(missions[2].title, 'Seja o CRAQUE 2 vezes');
  assert.equal(missions[2].description, 'Só conta em vitória.');
});

test('nomes dos modos da média batem com o PT-BR do jogo', () => {
  const expected = {
    gemGrab: 'Pique-Gema', brawlBall: 'Fute-Brawl', heist: 'Roubo',
    bounty: 'Caça-Estrelas', hotZone: 'Zona Estratégica', knockout: 'Nocaute',
  };
  const seen = {};
  for (let d = 29; d <= 34; d += 1) {
    const date = new Date(Date.UTC(2026, 11, d)).toISOString().slice(0, 10);
    const medium = missionsForDay(date)[1];
    seen[medium.mode] = medium.title.replace('Vença 3 partidas em ', '');
  }
  assert.deepEqual(seen, expected);
});

test('cargo: só presidente e vice-presidente entram', () => {
  const clubs = [{
    name: 'BBR¹', tag: '#882GLYJ8C',
    members: [
      { tag: '#2GLJJJQU9', name: 'Binho', role: 'president' },
      { tag: '#VICE1', name: 'Vice', role: 'vicePresident' },
      { tag: '#ELDER1', name: 'Perito', role: 'elder' },
      { tag: '#MEMB1', name: 'Membro', role: 'member' },
    ],
  }];
  assert.equal(findEligibleRole(clubs, '2GLJJJQU9').role, 'Presidente');
  assert.equal(findEligibleRole(clubs, '#VICE1').role, 'Vice-presidente');
  assert.equal(findEligibleRole(clubs, 'ELDER1'), null);
  assert.equal(findEligibleRole(clubs, 'MEMB1'), null);
  assert.equal(findEligibleRole(clubs, 'FORA1'), null);
});

test('anti-farm: amistosa, derrota, antes da ativação e fora do dia não contam', () => {
  const mission = missionsForDay('2026-12-29')[0];
  const activation = { mission_date: '2026-12-29', activated_at: '2026-12-29T13:00:00.000Z' };
  const tags = new Set(['2GLJJJQU9']);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261229T140000.000Z' }), USER.player_tag, tags), true);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261229T140000.000Z', type: 'friendly' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261229T140000.000Z', result: 'defeat' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261229T125900.000Z' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261230T110000.000Z' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation, battle({ time: '20261229T140000.000Z', mode: 'soloShowdown' }), USER.player_tag, tags), false);
  // Virada das 05:00 SP (08:00 UTC): 04:30 SP é do dia anterior, 05:30 SP é do dia novo.
  const prevDay = { mission_date: '2026-12-28', activated_at: '2026-12-29T00:00:00.000Z' };
  assert.equal(battleCounts(mission, prevDay, battle({ time: '20261229T073000.000Z' }), USER.player_tag, tags), true);
  assert.equal(battleCounts(mission, prevDay, battle({ time: '20261229T083000.000Z' }), USER.player_tag, tags), false);
  const newDay = { mission_date: '2026-12-29', activated_at: '2026-12-29T08:05:00.000Z' };
  assert.equal(battleCounts(mission, newDay, battle({ time: '20261229T083000.000Z' }), USER.player_tag, tags), true);
});

test('difícil: destaque e trio com membro BBR', () => {
  const activation = { mission_date: '2026-12-29', activated_at: '2026-12-29T13:00:00.000Z' };
  const tags = new Set(['2GLJJJQU9', 'VICE1']);
  const star = { kind: 'star', target: 2 };
  const trio = { kind: 'trio', target: 2 };
  assert.equal(battleCounts(star, activation, battle({ time: '20261229T140000.000Z', star: '#2GLJJJQU9' }), USER.player_tag, tags), true);
  assert.equal(battleCounts(star, activation, battle({ time: '20261229T140000.000Z', star: '#AAAA' }), USER.player_tag, tags), false);
  const withBbr = battle({
    time: '20261229T140000.000Z',
    teams: [[{ tag: '#2GLJJJQU9' }, { tag: '#VICE1' }, { tag: '#AAAA' }], [{ tag: '#CCCC' }]],
  });
  assert.equal(battleCounts(trio, activation, withBbr, USER.player_tag, tags), true);
  assert.equal(battleCounts(trio, activation, battle({ time: '20261229T140000.000Z' }), USER.player_tag, tags), false);
});

test('fluxo completo: ativar, contar uma vez, concluir, resgatar em 24h, ranking', async () => {
  const db = makeDb();
  db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
    .run(USER.id, USER.player_name, USER.player_tag);
  await ensureMissionTables(db);

  await activateMission(db, USER, 'facil', NOW);
  // Ativar de novo não duplica nem muda o horário.
  await activateMission(db, USER, 'facil', NOW + 60000);
  const rows = db.sqlite.prepare('SELECT * FROM mission_activations').all();
  assert.equal(rows.length, 1);
  const activation = rows[0];

  const items = [
    battle({ time: '20261229T140000.000Z' }),
    battle({ time: '20261229T150000.000Z', mode: 'brawlBall' }),
    battle({ time: '20261229T160000.000Z', type: 'friendly' }),
  ];
  const tags = new Set(['2GLJJJQU9']);
  let progress = await applyBattlelog(db, activation, items, tags, NOW + 3 * 3600000);
  assert.equal(progress, 2);
  // Rodar a verificação de novo não conta a mesma partida outra vez.
  const fresh = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  progress = await applyBattlelog(db, fresh, items, tags, NOW + 4 * 3600000);
  assert.equal(progress, 2);
  assert.ok(fresh.completed_at);
  assert.equal(Date.parse(fresh.claim_deadline) - Date.parse(fresh.completed_at), 24 * 3600000);

  // Resgate dentro das 24h funciona uma vez só.
  assert.deepEqual(await claimMission(db, USER, activation.id, NOW + 5 * 3600000), { ok: true });
  assert.ok((await claimMission(db, USER, activation.id, NOW + 6 * 3600000)).error);

  const ranking = await monthlyRanking(db, '2026-12');
  assert.equal(ranking.length, 1);
  assert.equal(ranking[0].points, 10);
  assert.equal(ranking[0].name, 'BBR | Binho');
});

test('resgate depois das 24h é recusado', async () => {
  const db = makeDb();
  db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
    .run(USER.id, USER.player_name, USER.player_tag);
  await ensureMissionTables(db);
  await activateMission(db, USER, 'facil', NOW);
  const activation = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  const items = [
    battle({ time: '20261229T140000.000Z' }),
    battle({ time: '20261229T150000.000Z' }),
  ];
  await applyBattlelog(db, activation, items, new Set(), NOW + 3600000);
  const late = await claimMission(db, USER, activation.id, NOW + 3600000 + 24 * 3600000 + 1000);
  assert.ok(late.error);
});

test('status monta missões, progresso e ranking para elegível', async () => {
  const db = makeDb();
  db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
    .run(USER.id, USER.player_name, USER.player_tag);
  const clubs = [{
    name: 'BBR¹', tag: '#882GLYJ8C',
    members: [{ tag: '#2GLJJJQU9', name: 'Binho', role: 'president', icon: { id: 28000001 } }],
  }];
  const eligible = findEligibleRole(clubs, USER.player_tag);
  await activateMission(db, USER, 'facil', NOW);
  const fetchFn = async () => ({
    ok: true,
    json: async () => ({ items: [battle({ time: '20261229T140000.000Z' })] }),
  });
  const status = await missionsStatus(db, USER, eligible, clubs, {
    fetchFn, now: NOW + 2 * 3600000,
  });
  assert.equal(status.eligible, true);
  assert.equal(status.missionDate, '2026-12-29');
  assert.equal(status.missions[0].progress, 1);
  assert.equal(status.missions[0].state, 'active');
  assert.equal(status.missions[1].state, 'available');
  assert.ok(status.secondsRemaining > 0);
  assert.equal(status.windowEndsAt, '2026-12-30T08:00:00.000Z');

  // Sem pontos resgatados no mês: sem posição (front não mostra a linha
  // "Você está em Xº...").
  assert.equal(status.ranking.length, 0);
  assert.equal(status.myPosition, null);
  assert.equal(status.myPoints, 0);

  // Ranking traz tag e ícone de perfil (nome clicável pro /player/TAG),
  // só o TOP 5 na resposta e posição individual na ordem de resgate
  // dentro do empate.
  db.sqlite.prepare('UPDATE mission_activations SET claimed_at = ?')
    .run(new Date(NOW + 2 * 3600000).toISOString());
  for (let i = 2; i <= 7; i += 1) {
    db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
      .run('acc-' + i, 'Jogador ' + i, 'TAG' + i);
    const points = i <= 6 ? 60 : 30;
    db.sqlite.prepare(
      `INSERT INTO mission_activations
         (id, account_id, player_tag, mission_date, mission_id, kind, points, target, activated_at, claimed_at)
       VALUES (?, ?, ?, '2026-12-29', 'dificil', 'star', ?, 2, ?, ?)`
    ).run('act-' + i, 'acc-' + i, 'TAG' + i, points,
      new Date(NOW).toISOString(), new Date(NOW + i * 60000).toISOString());
  }
  const status2 = await missionsStatus(db, USER, eligible, clubs, {
    fetchFn, now: NOW + 3 * 3600000,
  });
  // Corte fixo em 5, mesmo com empate no 5º (cinco com 60, o 6º também
  // com 60 fica fora da lista exibida).
  assert.equal(status2.ranking.length, 5);
  assert.equal(status2.ranking[0].points, 60);
  assert.equal(status2.ranking[4].points, 60);
  assert.ok(status2.ranking.every(r => r.tag && 'iconId' in r));
  // Fora do TOP 5: posição e pontos próprios vão à parte pra linha de baixo.
  assert.equal(status2.myRankIndex, 6);
  assert.equal(status2.myPosition, 7);
  assert.equal(status2.myPoints, 10);

  // Empatado em pontos com os cinco primeiros, mas resgatando depois de
  // todos: posição individual é 6º (não divide o 1º com os empatados).
  db.sqlite.prepare(
    `INSERT INTO mission_activations
       (id, account_id, player_tag, mission_date, mission_id, kind, points, target, activated_at, claimed_at)
     VALUES ('act-me-extra', ?, ?, '2026-12-29', 'dificil', 'star', 50, 2, ?, ?)`
  ).run(USER.id, USER.player_tag,
    new Date(NOW).toISOString(), new Date(NOW + 3 * 3600000).toISOString());
  const status3 = await missionsStatus(db, USER, eligible, clubs, {
    fetchFn, now: NOW + 4 * 3600000,
  });
  assert.equal(status3.myPoints, 60);
  assert.equal(status3.myRankIndex, 5);
  assert.equal(status3.myPosition, 6);
  assert.equal(status3.ranking.length, 5);
  assert.ok(!status3.ranking.some(r => r.tag === USER.player_tag));
});

test('ranking é TOP 5 fixo + linha da própria posição, sem expandir', () => {
  // Extrai a função pura do missoes.js (front) e testa o comportamento real.
  const src = readFileSync(new URL('../../missoes.js', import.meta.url), 'utf8');
  const match = src.match(/function bbrRankingView[\s\S]*?\n\}/);
  assert.ok(match, 'helper bbrRankingView presente no missoes.js');
  const view = new Function(match[0] + '; return bbrRankingView;')();
  const rank = points => points.map(p => ({ points: p }));

  // Empate no corte não entra: 7 com 60, só 5 linhas.
  const tied = view({ ranking: rank([60, 60, 60, 60, 60, 60, 60, 30]), myPosition: 7, myPoints: 60 });
  assert.equal(tied.rows.length, 5);
  assert.equal(tied.myLine, 'Você está em 7º com 60 pts.');
  // Dentro do TOP 5: nenhuma linha extra.
  assert.equal(view({ ranking: rank([90, 80, 70, 60, 50, 45]), myPosition: 3, myPoints: 70 }).myLine, null);
  assert.equal(view({ ranking: rank([90, 80, 70, 60, 50, 45]), myPosition: 5, myPoints: 50 }).myLine, null);
  // Logo abaixo do corte: linha com a posição real.
  assert.equal(view({ ranking: rank([90, 80, 70, 60, 50, 45]), myPosition: 6, myPoints: 45 }).myLine,
    'Você está em 6º com 45 pts.');
  // Ainda não pontuou no mês: sem posição inventada, sem linha.
  const none = view({ ranking: rank([90, 80]), myPosition: null, myPoints: 0 });
  assert.equal(none.rows.length, 2);
  assert.equal(none.myLine, null);
  // Sem botão de expandir no front.
  assert.ok(!src.includes('home-missoes-rank-toggle'));
  assert.ok(!src.includes("'Mostrar menos'"));
});

test('ranking mostra nick atual do snapshot, não o do cadastro', async () => {
  const db = makeDb();
  // Conta criada com o nick antigo; jogador trocou de nick depois.
  db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
    .run('acc-nick', 'BBR |ŁØÐƵin', 'PLY9L9QPR');
  db.sqlite.exec(`CREATE TABLE player_name_snapshot (
    player_tag TEXT PRIMARY KEY, name TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  db.sqlite.prepare('INSERT INTO player_name_snapshot (player_tag, name, updated_at) VALUES (?, ?, ?)')
    .run('PLY9L9QPR', 'BBR |ŁØÐFireBoy', new Date(NOW).toISOString());
  await ensureMissionTables(db);
  db.sqlite.prepare(
    `INSERT INTO mission_activations
       (id, account_id, player_tag, mission_date, mission_id, kind, points, target, activated_at, claimed_at)
     VALUES ('act-nick', 'acc-nick', 'PLY9L9QPR', '2026-12-29', 'facil', 'win3v3', 10, 2, ?, ?)`
  ).run(new Date(NOW).toISOString(), new Date(NOW).toISOString());
  const ranking = await monthlyRanking(db, '2026-12');
  assert.equal(ranking.length, 1);
  assert.equal(ranking[0].name, 'BBR |ŁØÐFireBoy');
  assert.equal(ranking[0].points, 10);
});

// ---------------------------------------------------------------------------
// Fáceis novas em rotação + bônus da difícil (decisões do Fábio em
// 02/01/2027, valendo do dia de missão de 03/01/2027 às 05:00).
// ---------------------------------------------------------------------------

test('rotação da fácil: 02/01 atual, 03/01 Combate, 04/01 seguidas, ciclo de 3', () => {
  const easy = date => missionsForDay(date)[0];
  // Antes da rotação a fácil é sempre a atual (ativações antigas intactas).
  assert.equal(easy('2026-12-29').kind, 'win3v3');
  assert.equal(easy('2027-01-01').kind, 'win3v3');
  assert.equal(easy('2027-01-02').kind, 'win3v3');
  assert.equal(easy('2027-01-02').title, 'Vença 2 partidas 3x3');
  assert.equal(easy('2027-01-03').kind, 'showdown');
  assert.equal(easy('2027-01-03').target, 2);
  assert.equal(easy('2027-01-03').title, 'Fique no top 4 do Combate solo ou top 2 no duo, 2 vezes');
  assert.equal(easy('2027-01-04').kind, 'streak');
  assert.equal(easy('2027-01-04').target, 2);
  assert.equal(easy('2027-01-04').title, 'Vença 2 partidas seguidas');
  assert.equal(easy('2027-01-05').kind, 'win3v3');
  assert.equal(easy('2027-01-06').kind, 'showdown');
  for (const date of ['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']) {
    assert.equal(easy(date).points, 10);
    assert.equal(easy(date).id, 'facil');
  }
  // Bônus só a partir de 03/01; hoje 02/01 nada muda.
  assert.equal(missionsForDay('2027-01-02')[2].bonusEligible, false);
  assert.equal(missionsForDay('2027-01-03')[2].bonusEligible, true);
});

test('Combate: top 4 solo / top 2 duo conta, fora disso não, amistosa fora', () => {
  const mission = missionsForDay('2027-01-03')[0];
  const activation = { mission_date: '2027-01-03', activated_at: '2027-01-03T13:00:00.000Z' };
  const tags = new Set();
  const at = '20270103T140000.000Z';
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'soloShowdown', rank: 1 }), USER.player_tag, tags), true);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'duoShowdown', rank: 1 }), USER.player_tag, tags), true);
  // Limites exatos: solo rank 4 conta, 5 não; duo rank 2 conta, 3 não.
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'soloShowdown', rank: 4, result: 'victory' }), USER.player_tag, tags), true);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'soloShowdown', rank: 5, result: 'defeat' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'duoShowdown', rank: 2, result: 'victory' }), USER.player_tag, tags), true);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'duoShowdown', rank: 3, result: 'defeat' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'soloShowdown', rank: 1, type: 'friendly' }), USER.player_tag, tags), false);
  assert.equal(battleCounts(mission, activation,
    battle({ time: at, mode: 'gemGrab', rank: 1 }), USER.player_tag, tags), false);
});

async function setupUser(db) {
  db.sqlite.prepare('INSERT INTO accounts (id, player_name, player_tag) VALUES (?, ?, ?)')
    .run(USER.id, USER.player_name, USER.player_tag);
  await ensureMissionTables(db);
}

test('sequência: vitória-derrota-vitória não fecha; empate zera; amistosa não quebra', async () => {
  const db = makeDb();
  await setupUser(db);
  // 04/01/2027 10:00 SP = 13:00 UTC, fácil é a sequência.
  const day = Date.UTC(2027, 0, 4, 13, 0, 0);
  await activateMission(db, USER, 'facil', day);
  const activation = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  assert.equal(activation.kind, 'streak');
  const tags = new Set();
  const seq = [
    battle({ time: '20270104T140000.000Z' }),
    battle({ time: '20270104T141000.000Z', result: 'defeat' }),
    battle({ time: '20270104T142000.000Z', mode: 'soloShowdown', rank: 1 }),
  ];
  let progress = await applyBattlelog(db, activation, seq, tags, day + 3600000);
  assert.equal(progress, 1);
  assert.equal(db.sqlite.prepare('SELECT completed_at FROM mission_activations').get().completed_at, null);
  // Amistosa perdida no meio não quebra; a próxima vitória fecha.
  const more = [
    battle({ time: '20270104T143000.000Z', type: 'friendly', result: 'defeat' }),
    battle({ time: '20270104T144000.000Z', mode: 'brawlBall' }),
  ];
  progress = await applyBattlelog(db, activation, [...seq, ...more], tags, day + 2 * 3600000);
  assert.equal(progress, 2);
  assert.ok(db.sqlite.prepare('SELECT completed_at FROM mission_activations').get().completed_at);

  // Empate zera a sequência.
  const db2 = makeDb();
  await setupUser(db2);
  await activateMission(db2, USER, 'facil', day);
  const act2 = db2.sqlite.prepare('SELECT * FROM mission_activations').get();
  const drawSeq = [
    battle({ time: '20270104T140000.000Z' }),
    battle({ time: '20270104T141000.000Z', result: 'draw' }),
    battle({ time: '20270104T142000.000Z' }),
  ];
  assert.equal(await applyBattlelog(db2, act2, drawSeq, tags, day + 3600000), 1);
  // Combate em 2º também quebra a sequência.
  const showSeq = [
    battle({ time: '20270104T143000.000Z', mode: 'soloShowdown', rank: 2, result: 'victory' }),
    battle({ time: '20270104T144000.000Z' }),
  ];
  assert.equal(await applyBattlelog(db2, act2, [...drawSeq, ...showSeq], tags, day + 2 * 3600000), 1);
});

test('faixas do bônus nos limites exatos', () => {
  // CRAQUE: até 5 +15; 6-7 +10; 8-10 +5; 11+ nada.
  assert.equal(bonusForAttempts('star', 2), 15);
  assert.equal(bonusForAttempts('star', 5), 15);
  assert.equal(bonusForAttempts('star', 6), 10);
  assert.equal(bonusForAttempts('star', 7), 10);
  assert.equal(bonusForAttempts('star', 8), 5);
  assert.equal(bonusForAttempts('star', 10), 5);
  assert.equal(bonusForAttempts('star', 11), 0);
  // Trio: 2 (2-0) +15; 3 (2-1) +5; 4+ nada.
  assert.equal(bonusForAttempts('trio', 2), 15);
  assert.equal(bonusForAttempts('trio', 3), 5);
  assert.equal(bonusForAttempts('trio', 4), 0);
});

const BBR_TEAMS = [[{ tag: '#2GLJJJQU9' }, { tag: '#VICE1' }, { tag: '#AAAA' }], [{ tag: '#CCCC' }]];

test('bônus trio 03/01: 2-0 rende +15 no resgate e no ranking; sem BBR não queima tentativa', async () => {
  const db = makeDb();
  await setupUser(db);
  // 03/01/2027 a difícil é trio.
  const day = Date.UTC(2027, 0, 3, 13, 0, 0);
  assert.equal(missionsForDay('2027-01-03')[2].kind, 'trio');
  await activateMission(db, USER, 'dificil', day);
  const activation = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  const tags = new Set(['2GLJJJQU9', 'VICE1']);
  const items = [
    // Solo/aleatório sem BBR: não é tentativa nem vitória da missão.
    battle({ time: '20270103T140000.000Z', result: 'defeat' }),
    battle({ time: '20270103T141000.000Z', teams: BBR_TEAMS }),
    // Amistosa com BBR: fora.
    battle({ time: '20270103T142000.000Z', teams: BBR_TEAMS, type: 'friendly', result: 'defeat' }),
    battle({ time: '20270103T143000.000Z', teams: BBR_TEAMS, mode: 'brawlBall' }),
    // Tentativa depois de fechar não entra no bônus.
    battle({ time: '20270103T144000.000Z', teams: BBR_TEAMS, result: 'defeat' }),
  ];
  const progress = await applyBattlelog(db, activation, items, tags, day + 3600000);
  assert.equal(progress, 2);
  const row = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  assert.equal(row.bonus_points, 15);
  assert.equal(row.points, 45);
  assert.equal(await activationAttempts(db, activation.id), 3);
  // Resgate soma 30 + bônus no ranking do mês.
  assert.deepEqual(await claimMission(db, USER, activation.id, day + 2 * 3600000), { ok: true });
  const ranking = await monthlyRanking(db, '2027-01');
  assert.equal(ranking[0].points, 45);
});

test('bônus trio 2-1 rende +5 e 4 tentativas rende zero', async () => {
  for (const [results, expected] of [
    [['victory', 'defeat', 'victory'], 5],
    [['defeat', 'victory', 'defeat', 'victory'], 0],
  ]) {
    const db = makeDb();
    await setupUser(db);
    const day = Date.UTC(2027, 0, 3, 13, 0, 0);
    await activateMission(db, USER, 'dificil', day);
    const activation = db.sqlite.prepare('SELECT * FROM mission_activations').get();
    const tags = new Set(['2GLJJJQU9', 'VICE1']);
    const items = results.map((result, i) => battle({
      time: `20270103T14${String(i * 10).padStart(2, '0')}00.000Z`,
      teams: BBR_TEAMS, result,
    }));
    await applyBattlelog(db, activation, items, tags, day + 3600000);
    const row = db.sqlite.prepare('SELECT * FROM mission_activations').get();
    assert.equal(row.bonus_points, expected);
    assert.equal(row.points, 30 + expected);
  }
});

test('bônus CRAQUE: ranqueado conta tentativa, amistosa fora, faixas no fechamento', async () => {
  // 04/01/2027 a difícil é CRAQUE. Fecha em 6 partidas 3x3 -> +10.
  const db = makeDb();
  await setupUser(db);
  const day = Date.UTC(2027, 0, 4, 13, 0, 0);
  assert.equal(missionsForDay('2027-01-04')[2].kind, 'star');
  await activateMission(db, USER, 'dificil', day);
  const activation = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  const tags = new Set(['2GLJJJQU9']);
  const items = [
    battle({ time: '20270104T140000.000Z', result: 'defeat' }), // ranqueada: tentativa
    battle({ time: '20270104T141000.000Z', type: 'friendly', result: 'defeat' }), // fora
    battle({ time: '20270104T142000.000Z', mode: 'soloShowdown', rank: 3, result: 'defeat' }), // não é 3x3
    battle({ time: '20270104T143000.000Z', result: 'defeat' }),
    battle({ time: '20270104T144000.000Z', star: '#2GLJJJQU9' }),
    battle({ time: '20270104T145000.000Z', result: 'defeat' }),
    battle({ time: '20270104T150000.000Z', result: 'draw' }),
    battle({ time: '20270104T151000.000Z', star: '#2GLJJJQU9', mode: 'knockout' }),
  ];
  await applyBattlelog(db, activation, items, tags, day + 3600000);
  const row = db.sqlite.prepare('SELECT * FROM mission_activations').get();
  assert.equal(await activationAttempts(db, activation.id), 6);
  assert.equal(row.bonus_points, 10);
  assert.equal(row.points, 40);
});

test('tentativa: só 3x3 após ativar, dentro do dia', () => {
  const mission = { kind: 'star', target: 2 };
  const activation = { mission_date: '2027-01-04', activated_at: '2027-01-04T13:00:00.000Z' };
  const tags = new Set();
  assert.equal(attemptCounts(mission, activation,
    battle({ time: '20270104T140000.000Z', result: 'defeat' }), USER.player_tag, tags), true);
  assert.equal(attemptCounts(mission, activation,
    battle({ time: '20270104T125900.000Z', result: 'defeat' }), USER.player_tag, tags), false);
  assert.equal(attemptCounts(mission, activation,
    battle({ time: '20270105T110000.000Z', result: 'defeat' }), USER.player_tag, tags), false);
});

test('hoje 02/01 nada muda: fácil atual e difícil sem bônus', async () => {
  const db = makeDb();
  await setupUser(db);
  const day = Date.UTC(2027, 0, 2, 13, 0, 0);
  await activateMission(db, USER, 'facil', day);
  await activateMission(db, USER, 'dificil', day);
  const rows = db.sqlite.prepare('SELECT * FROM mission_activations ORDER BY mission_id').all();
  const hard = rows.find(r => r.mission_id === 'dificil');
  assert.equal(rows.find(r => r.mission_id === 'facil').kind, 'win3v3');
  const items = [
    battle({ time: '20270102T140000.000Z', star: '#2GLJJJQU9' }),
    battle({ time: '20270102T141000.000Z', star: '#2GLJJJQU9' }),
  ];
  await applyBattlelog(db, hard, items, new Set(), day + 3600000);
  const row = db.sqlite.prepare("SELECT * FROM mission_activations WHERE mission_id = 'dificil'").get();
  assert.equal(row.bonus_points, 0);
  assert.equal(row.points, 30);
  assert.equal(await activationAttempts(db, hard.id), 0);
});

test('botão único: ativa as 3 de uma vez, idempotente, parcial prévia preservada', async () => {
  const db = makeDb();
  await setupUser(db);
  const day = Date.UTC(2027, 0, 3, 13, 0, 0); // 03/01 10:00 SP
  await activateAllMissions(db, USER, day);
  let rows = db.sqlite.prepare('SELECT * FROM mission_activations ORDER BY mission_id').all();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(r => r.mission_id), ['dificil', 'facil', 'media']);
  // Mesmo horário de ativação nas 3.
  assert.equal(new Set(rows.map(r => r.activated_at)).size, 1);
  // Clicar de novo não duplica nem muda horários.
  await activateAllMissions(db, USER, day + 3600000);
  rows = db.sqlite.prepare('SELECT * FROM mission_activations').all();
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(r => r.activated_at)).size, 1);

  // Transição: quem já ativou uma individualmente mantém o horário dela;
  // ativar todas só completa as que faltam, com o horário do clique.
  const db2 = makeDb();
  await setupUser(db2);
  await activateMission(db2, USER, 'facil', day);
  await activateAllMissions(db2, USER, day + 2 * 3600000);
  const rows2 = db2.sqlite.prepare('SELECT * FROM mission_activations ORDER BY mission_id').all();
  assert.equal(rows2.length, 3);
  assert.equal(rows2.find(r => r.mission_id === 'facil').activated_at, new Date(day).toISOString());
  assert.equal(rows2.find(r => r.mission_id === 'media').activated_at, new Date(day + 2 * 3600000).toISOString());
  assert.equal(rows2.find(r => r.mission_id === 'dificil').activated_at, new Date(day + 2 * 3600000).toISOString());
  // Partida antes da ativação segue não contando na missão ativada depois.
  const media = rows2.find(r => r.mission_id === 'media');
  // Média de 03/01 é Fute-Brawl; partida das 14:00 UTC é anterior à
  // ativação da média (15:00 UTC) e não conta; a das 16:00 conta.
  const before = [battle({ time: '20270103T140000.000Z', mode: 'brawlBall' })];
  assert.equal(await applyBattlelog(db2, media, before, new Set(), day + 3 * 3600000), 0);
  const after = [...before, battle({ time: '20270103T160000.000Z', mode: 'brawlBall' })];
  assert.equal(await applyBattlelog(db2, media, after, new Set(), day + 4 * 3600000), 1);
});
