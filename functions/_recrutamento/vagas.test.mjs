import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Extrai o bloco puro de vagas do HTML do formulário e testa a lógica
// de texto singular/plural/cheio sem precisar de navegador.
const html = readFileSync(new URL('../../recrutamento/index.html', import.meta.url), 'utf8');
const match = html.match(/\/\/ vagas:inicio([\s\S]*?)\/\/ vagas:fim/);
assert.ok(match, 'bloco vagas:inicio/fim presente no HTML');
const ctx = {};
vm.runInNewContext(match[1] + '\nthis.BBR_CLUBS_VAGAS = BBR_CLUBS_VAGAS; this.vacancyInfo = vacancyInfo;', ctx);

test('lista os 7 clubes na ordem do site com requisitos', () => {
  assert.equal(ctx.BBR_CLUBS_VAGAS.length, 7);
  assert.deepEqual(
    Array.from(ctx.BBR_CLUBS_VAGAS, c => c.name),
    ['BBR | ESPORTS', 'BBR | Elite', 'BBR¹', 'BBR²', 'BBR³', 'BBR⁴', 'BBR⁵']
  );
  // Tags batem com as opções do select de preferência.
  for (const club of ctx.BBR_CLUBS_VAGAS) {
    assert.ok(html.includes(`<option value="${club.tag}">`), club.tag);
  }
});

test('texto de vagas: plural, singular, cheio e indisponível', () => {
  assert.deepEqual({ ...ctx.vacancyInfo(27) }, { spots: 3, label: '3 vagas disponíveis', cls: 'vac-open' });
  assert.deepEqual({ ...ctx.vacancyInfo(29) }, { spots: 1, label: '1 vaga disponível', cls: 'vac-open' });
  assert.deepEqual({ ...ctx.vacancyInfo(30) }, { spots: 0, label: 'Cheio — entre na fila', cls: 'vac-full' });
  assert.equal(ctx.vacancyInfo(undefined).label, 'vagas indisponíveis');
  assert.equal(ctx.vacancyInfo(NaN).spots, null);
});

test('lista fica abaixo da preferência e antes do Turnstile/botão', () => {
  const pref = html.indexOf('Tem preferência por algum clube?');
  const list = html.indexOf('id="club-list"');
  const turnstile = html.indexOf('id="turnstile-box"');
  const button = html.indexOf('Quero entrar na BBR');
  assert.ok(pref > -1 && list > pref && turnstile > list && button > turnstile);
  // Toque na linha marca a preferência; sem sugestão automática de volta.
  assert.ok(html.includes("select.value = club.tag"));
  assert.ok(html.includes("select.addEventListener('change', markSelected)"));
  assert.ok(!html.includes('Indicado:'));
});
