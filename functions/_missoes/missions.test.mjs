// Testes das missões diárias: node --test functions/_missoes/missions.test.mjs
// D1 simulado com SQLite real (node:sqlite), batalhas simuladas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  currentMissionDay, missionWindow, missionsForDay, findEligibleRole,
  battleCounts, ensureMissionTables, activateMission, applyBattlelog,
  claimMission, monthlyRanking, missionsStatus,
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

function battle({ time, mode = 'gemGrab', type = 'ranked', result = 'victory', star = null, teams = null }) {
  return {
    battleTime: time,
    event: { mode, map: 'Mapa' },
    battle: {
      type, result,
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

  // Ranking traz tag e ícone de perfil (nome clicável pro /player/TAG),
  // lista completa (front mostra 5 e expande) e posição individual na
  // ordem de resgate dentro do empate.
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
  assert.equal(status2.ranking.length, 7);
  assert.equal(status2.ranking[0].points, 60);
  assert.equal(status2.ranking[4].points, 60);
  assert.equal(status2.ranking[5].points, 30);
  const me = status2.ranking.find(r => r.tag === USER.player_tag);
  assert.equal(me.iconId, 28000001);
  // Nick exibido é o atual da lista do clube, não o do cadastro.
  assert.equal(me.name, 'Binho');
  assert.equal(me.points, 10);
  assert.equal(status2.myRankIndex, 6);
  assert.equal(status2.myPosition, 7);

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
});

test('ranking recolhido inclui empatados no corte do TOP 5', () => {
  // Extrai a função pura do missoes.js (front) e testa o comportamento real.
  const src = readFileSync(new URL('../../missoes.js', import.meta.url), 'utf8');
  const match = src.match(/function bbrRankingCollapsedCount[\s\S]*?\n\}/);
  assert.ok(match, 'helper bbrRankingCollapsedCount presente no missoes.js');
  const collapsedCount = new Function(match[0] + '; return bbrRankingCollapsedCount;')();
  const rank = points => points.map(p => ({ points: p }));

  // 7 empatados com 60: as 7 linhas aparecem recolhido.
  assert.equal(collapsedCount(rank([60, 60, 60, 60, 60, 60, 60, 30])), 7);
  // Empate abaixo do corte não entra: 5º com 50, 6º/7º com 45.
  assert.equal(collapsedCount(rank([90, 80, 70, 60, 50, 45, 45])), 5);
  // Empate parcial no corte: 5º e 6º com 60, 7º com 30.
  assert.equal(collapsedCount(rank([140, 120, 90, 60, 60, 60, 30])), 6);
  // Lista curta mostra tudo, sem botão.
  assert.equal(collapsedCount(rank([60, 30])), 2);
  assert.equal(collapsedCount(rank([60, 60, 60, 60, 60])), 5);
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
