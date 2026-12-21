// Testes do recrutamento: node --test functions/_recrutamento/recrutamento.test.mjs
// D1 simulado com SQLite real (node:sqlite) e API do jogo simulada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { submit, list, updateEntry, deleteEntry, normalizeTag, suggestClub } from './recrutamento.mjs';

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  return {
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

const CLUBS = {
  CQYU8RQP: { name: 'BBR | Elite', requiredTrophies: 100000, members: Array(27) },
  '882GLYJ8C': { name: 'BBR¹', requiredTrophies: 20000, members: Array(30) },
  '2GLJJJQU9': { name: 'BBR²', requiredTrophies: 20000, members: Array(29) },
  '2GP2RLLVL': { name: 'BBR³', requiredTrophies: 20000, members: Array(30) },
  '2UCVYQGGP': { name: 'BBR⁴', requiredTrophies: 20000, members: Array(30) },
  '2GLJJVJ9V': { name: 'BBR⁵', requiredTrophies: 10000, members: Array(30) },
  '882UJP9GR': { name: 'BBR | ESPORTS', requiredTrophies: 10000, members: Array(30) },
};
const PLAYERS = {
  '2PP0VGR8Q': { tag: '#2PP0VGR8Q', name: 'Jogador Teste', trophies: 45000, club: { tag: '#980P9V', name: 'Brawlers Brasil' } },
  '8QGRJCUV2': { tag: '#8QGRJCUV2', name: 'Sem Clube', trophies: 3000, club: null },
  '9PYLQGRJC': { tag: '#9PYLQGRJC', name: 'Apagar Depois', trophies: 120000, club: null },
};
function fakeFetch(url) {
  const u = new URL(url);
  const player = u.pathname.match(/\/players\/(.+)$/);
  if (player) {
    const data = PLAYERS[decodeURIComponent(player[1])];
    return Promise.resolve(data
      ? new Response(JSON.stringify(data), { status: 200 })
      : new Response(JSON.stringify({ error: 'not found' }), { status: 404 }));
  }
  const club = u.pathname.match(/\/clubs\/(.+)$/);
  if (club && CLUBS[club[1]]) {
    return Promise.resolve(new Response(JSON.stringify(CLUBS[club[1]]), { status: 200 }));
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

test('suggestClub: maior nível alcançado com vaga; cheio vira espera', () => {
  const clubs = Object.fromEntries(Object.entries(CLUBS).map(([tag, c]) => [tag, {
    name: c.name, members: c.members.length, requiredTrophies: c.requiredTrophies,
  }]));
  // 45k: alcança BBR¹-BBR⁵; BBR¹ cheio, BBR² tem 1 vaga.
  assert.deepEqual(
    suggestClub({ trophies: 45000, club: null }, clubs),
    { alreadyMember: false, tag: '2GLJJJQU9', name: 'BBR²', vacancies: 1 });
  // 120k: alcança a Elite, que tem 3 vagas.
  assert.equal(suggestClub({ trophies: 120000, club: null }, clubs).name, 'BBR | Elite');
  // 3k: só BBR⁵ (sem requisitos no site), cheio -> espera.
  assert.deepEqual(
    suggestClub({ trophies: 3000, club: null }, clubs),
    { alreadyMember: false, tag: '2GLJJVJ9V', name: 'BBR⁵', vacancies: 0 });
  // Já é da BBR.
  assert.equal(suggestClub({ trophies: 50000, club: { tag: '#882GLYJ8C', name: 'BBR¹' } }, clubs).alreadyMember, true);
});

test('submit grava, reenvio da mesma tag atualiza sem duplicar', async () => {
  const r1 = await submit(post('/api/recrutamento/submit',
    { tag: '#2PP0VGR8Q', whatsapp: '(11) 98765-4321' }), env, fakeFetch);
  assert.equal(r1.status, 201);
  const d1 = await r1.json();
  assert.equal(d1.nick, 'Jogador Teste');
  assert.equal(d1.suggestedClub, 'BBR²');
  assert.equal(d1.vacancies, 1);
  assert.equal(d1.updated, false);

  const r2 = await submit(post('/api/recrutamento/submit',
    { tag: '2PP0VGR8Q', whatsapp: '+55 21 97654-3210' }), env, fakeFetch);
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).updated, true);

  const listed = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listed.total, 1);
  assert.equal(listed.entries[0].whatsapp, '21976543210');
  assert.equal(listed.entries[0].status, 'novo');
  assert.equal(listed.entries[0].current_club, 'Brawlers Brasil');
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
});

test('painel: chave errada rejeitada; status, observação e apagar funcionam', async () => {
  const wrong = await list(new Request(ORIGIN + '/api/recrutamento/list',
    { headers: { Authorization: 'Bearer errada' } }), env);
  assert.equal(wrong.status, 401);

  // Segundo cadastro descartável para testar o apagar sem tocar no primeiro.
  const r = await submit(post('/api/recrutamento/submit',
    { tag: '#9PYLQGRJC', whatsapp: '(31) 96543-2109' }), env, fakeFetch);
  assert.equal(r.status, 201);

  let listed = await (await list(new Request(ORIGIN + '/api/recrutamento/list', { headers: admin }), env)).json();
  assert.equal(listed.total, 2);
  const [first, second] = listed.entries; // mais recente primeiro
  assert.equal(first.tag, '9PYLQGRJC');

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
