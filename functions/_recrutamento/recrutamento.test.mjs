// Testes do recrutamento: node --test functions/_recrutamento/recrutamento.test.mjs
// D1 simulado com SQLite real (node:sqlite) e API do jogo simulada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { submit, list, updateEntry, deleteEntry, normalizeTag, normalizePreference, BBR_CLUBS } from './recrutamento.mjs';

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  return {
    sqlite,
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      let binds = [];
      const api = {
        bind(...args) { binds = args; return api; },
        async first() { return stmt.get(...binds) ?? null; },
        async all() { return { results: stmt.all(...binds) }; },
        async run() {
          const info = stmt.run(...binds);
          return { meta: { changes: Number(info.changes) } };
        },
      };
      return api;
    },
  };
}

const PLAYERS = {
  '2PP0VGR8Q': { tag: '#2PP0VGR8Q', name: 'Jogador Teste', trophies: 45000, club: { tag: '#980P9V', name: 'Brawlers Brasil' } },
  '8QGRJCUV2': { tag: '#8QGRJCUV2', name: 'Sem Clube', trophies: 3000, club: null },
  '9PYLQGRJC': { tag: '#9PYLQGRJC', name: 'Apagar Depois', trophies: 120000, club: null },
};
const fetchCalls = [];
function fakeFetch(url) {
  fetchCalls.push(String(url));
  const u = new URL(url);
  const player = u.pathname.match(/\/players\/(.+)$/);
  if (player) {
    const data = PLAYERS[decodeURIComponent(player[1])];
    return Promise.resolve(data
      ? new Response(JSON.stringify(data), { status: 200 })
      : new Response(JSON.stringify({ error: 'not found' }), { status: 404 }));
  }
  return Promise.resolve(new Response('{}', { status: 404 }));
}

const SECRET = 'chave-de-teste-com-mais-de-32-caracteres';
const env = { RECRUTAMENTO_DB: makeDb(), AWARDS_ADMIN_SECRET2: SECRET };
const ORIGIN = 'https://feat-recrutamento.clubebbr.pages.dev';

function post(path, body, extraHeaders = {}) {
  return new Request(ORIGIN + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.7', ...extraHeaders },
    body: JSON.stringify(body),
  });
}
const admin = { Authorization: 'Bearer ' + SECRET };

test('normalizeTag aceita # e O no lugar do 0, rejeita lixo', () => {
  assert.equal(normalizeTag('#2pp0vgr8q'), '2PP0VGR8Q');
  assert.equal(normalizeTag('2PPOVGR8Q'), '2PP0VGR8Q');
  assert.equal(normalizeTag('abc!'), '');
  assert.equal(normalizeTag(''), '');
});

test('normalizePreference: sem preferência vira null, clube válido passa, lixo rejeita', () => {
  assert.deepEqual(normalizePreference(''), { ok: true, club: null });
  assert.deepEqual(normalizePreference(undefined), { ok: true, club: null });
  assert.deepEqual(normalizePreference(null), { ok: true, club: null });
  assert.equal(normalizePreference('882UJP9GR').club.name, 'BBR | ESPORTS');
  assert.equal(normalizePreference('#cqyu8rqp').club.name, 'BBR | Elite');
  assert.equal(normalizePreference('2GLJJVJ9V').club.name, 'BBR⁵');
  assert.equal(normalizePreference('XXXXXX').ok, false);
  assert.equal(normalizePreference(123).ok, false);
  assert.equal(BBR_CLUBS.length, 7);
});

test('submit grava, reenvio da mesma tag atualiza sem duplicar', async () => {
  fetchCalls.length = 0;
  const r1 = await submit(post('/api/recrutamento/submit',
    { tag: '#2PP0VGR8Q', whatsapp: '(11) 98765-4321', preferredClubTag: '882GLYJ8C' }), env, fakeFetch);
  assert.equal(r1.status, 201);
  const d1 = await r1.json();
  assert.equal(d1.nick, 'Jogador Teste');
  assert.equal(d1.preferredClub, 'BBR¹');
  assert.equal(d1.preferredClubTag, '882GLYJ8C');
  assert.equal('suggestedClub' in d1, false);
  assert.equal(d1.updated, false);
  // Sem indicação automática: nenhuma consulta de clubes/vagas.
  assert.equal(fetchCalls.some(u => u.includes('/clubs/')), false);

  let listedPref = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listedPref.entries[0].preferred_club, 'BBR¹');
  assert.equal(listedPref.entries[0].preferred_club_tag, '882GLYJ8C');
  assert.equal('suggested_club' in listedPref.entries[0], false);

  // Reenvio sem preferência atualiza a mesma linha e limpa a preferência.
  const r2 = await submit(post('/api/recrutamento/submit',
    { tag: '2PP0VGR8Q', whatsapp: '+55 21 97654-3210', preferredClubTag: '' }), env, fakeFetch);
  assert.equal(r2.status, 200);
  const d2 = await r2.json();
  assert.equal(d2.updated, true);
  assert.equal(d2.preferredClub, null);

  const listed = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listed.total, 1);
  assert.equal(listed.entries[0].whatsapp, '21976543210');
  assert.equal(listed.entries[0].status, 'novo');
  assert.equal(listed.entries[0].current_club, 'Brawlers Brasil');
  assert.equal(listed.entries[0].preferred_club, null);
  assert.equal(listed.entries[0].preferred_club_tag, null);
});

test('tag inexistente e WhatsApp inválido são rejeitados', async () => {
  const badTag = await submit(post('/api/recrutamento/submit',
    { tag: '#2222222', whatsapp: '(11) 98765-4321' }), env, fakeFetch);
  assert.equal(badTag.status, 400);
  const badPhone = await submit(post('/api/recrutamento/submit',
    { tag: '#2PP0VGR8Q', whatsapp: '12345' }), env, fakeFetch);
  assert.equal(badPhone.status, 400);
  const badFormat = await submit(post('/api/recrutamento/submit',
    { tag: 'oi!', whatsapp: '(11) 98765-4321' }), env, fakeFetch);
  assert.equal(badFormat.status, 400);
  const badPref = await submit(post('/api/recrutamento/submit',
    { tag: '#2PP0VGR8Q', whatsapp: '(11) 98765-4321', preferredClubTag: 'CLUBE-QUE-NAO-EXISTE' }), env, fakeFetch);
  assert.equal(badPref.status, 400);
});

test('painel: chave errada rejeitada; status, observação e apagar funcionam', async () => {
  const wrong = await list(new Request(ORIGIN + '/api/recrutamento/list',
    { headers: { Authorization: 'Bearer errada' } }), env);
  assert.equal(wrong.status, 401);

  // Segundo cadastro descartável para testar o apagar sem tocar no primeiro.
  const r = await submit(post('/api/recrutamento/submit',
    { tag: '#9PYLQGRJC', whatsapp: '(31) 96543-2109', preferredClubTag: 'CQYU8RQP' }), env, fakeFetch);
  assert.equal(r.status, 201);

  let listed = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listed.total, 2);
  const [first, second] = listed.entries; // mais recente primeiro
  assert.equal(first.tag, '9PYLQGRJC');
  assert.equal(first.preferred_club, 'BBR | Elite');

  const upd = await updateEntry(post('/api/recrutamento/update',
    { id: second.id, status: 'contatado', adminNote: 'chamou no WhatsApp' }, admin), env);
  assert.equal(upd.status, 200);
  const badStatus = await updateEntry(post('/api/recrutamento/update',
    { id: second.id, status: 'talvez' }, admin), env);
  assert.equal(badStatus.status, 400);

  const del = await deleteEntry(new Request(ORIGIN + '/api/recrutamento/delete', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...admin },
    body: JSON.stringify({ id: first.id }),
  }), env);
  assert.equal(del.status, 200);

  listed = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listed.total, 1);
  assert.equal(listed.entries[0].tag, '2PP0VGR8Q');
  assert.equal(listed.entries[0].status, 'contatado');
  assert.equal(listed.entries[0].admin_note, 'chamou no WhatsApp');
});

test('migração: tabela antiga ganha preferência sem perder cadastros', async () => {
  const db = makeDb();
  db.sqlite.exec(`CREATE TABLE recrutamento_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tag TEXT NOT NULL UNIQUE, nick TEXT NOT NULL, whatsapp TEXT NOT NULL,
    trophies INTEGER NOT NULL DEFAULT 0, current_club TEXT, current_club_tag TEXT,
    suggested_club TEXT, suggested_club_tag TEXT, vacancies INTEGER,
    status TEXT NOT NULL DEFAULT 'novo', admin_note TEXT NOT NULL DEFAULT '',
    ip_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.sqlite.prepare(`INSERT INTO recrutamento_entries
    (tag, nick, whatsapp, trophies, current_club, suggested_club, vacancies)
    VALUES ('2PP0VGR8Q', 'Cadastro Antigo', '11987654321', 45000, 'Brawlers Brasil', 'BBR²', 1)`).run();
  // Módulo novo (tableReady zerado) para a migração rodar neste banco.
  const fresh = await import('./recrutamento.mjs?migracao=1');
  const migEnv = { RECRUTAMENTO_DB: db, AWARDS_ADMIN_SECRET2: SECRET };
  let listed = await (await fresh.list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), migEnv)).json();
  assert.equal(listed.total, 1);
  assert.equal(listed.entries[0].nick, 'Cadastro Antigo');
  assert.equal(listed.entries[0].preferred_club, null);
  // Reenvio da mesma tag grava a preferência na linha existente.
  const r = await fresh.submit(post('/api/recrutamento/submit',
    { tag: '#2PP0VGR8Q', whatsapp: '(11) 98765-4321', preferredClubTag: '2GLJJVJ9V' }), migEnv, fakeFetch);
  assert.equal(r.status, 200);
  listed = await (await fresh.list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), migEnv)).json();
  assert.equal(listed.total, 1);
  assert.equal(listed.entries[0].preferred_club, 'BBR⁵');
});
