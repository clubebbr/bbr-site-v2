// Seção "Pontos Adm" do painel de administração de contas.
// Usa a mesma chave administrativa (sessionStorage do admin.js) e o
// endpoint /api/contas/admin/adm-points.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const section = $('#adm-points-section');
  if (!section) return;
  const notice = $('#admin-notice');
  const form = $('#adm-points-form');
  const memberSel = $('#adm-points-member');
  const periodSel = $('#adm-points-period');
  const rankingList = $('#adm-points-ranking');
  const entriesList = $('#adm-points-entries');
  const periodTitle = $('#adm-points-period-title');
  let loaded = false;
  let currentPeriod = '';

  function msg(t, type = '') {
    if (!notice) return;
    notice.textContent = t;
    notice.className = 'notice ' + type;
    notice.hidden = false;
  }
  function key() {
    return sessionStorage.getItem('bbrAccountsAdminKey') || '';
  }
  async function api(method = 'GET', body, url = '/api/contas/admin/adm-points') {
    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-BBR-Accounts-Admin-Key': key() },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const d = await r.json().catch(() => ({ error: 'Resposta inválida.' }));
    if (!r.ok) throw new Error(d.error || 'Falha na operação.');
    return d;
  }

  function render(data) {
    currentPeriod = data.currentPeriod;
    if (periodTitle) periodTitle.textContent = data.periodLabel;
    // Participantes no formulário (uma vez)
    if (!memberSel.options.length) {
      data.participants.forEach(name => {
        const o = document.createElement('option');
        o.value = name;
        o.textContent = name;
        memberSel.append(o);
      });
    }
    // Períodos (atual + anteriores com dados)
    const selected = periodSel.value || data.period;
    periodSel.replaceChildren();
    data.periods.forEach(p => {
      const o = document.createElement('option');
      o.value = p.key;
      o.textContent = p.label + (p.current ? ' (atual)' : '');
      periodSel.append(o);
    });
    periodSel.value = [...periodSel.options].some(o => o.value === selected) ? selected : data.period;

    // Ranking completo do período (todos os participantes)
    rankingList.replaceChildren();
    data.ranking.forEach((r, i) => {
      const el = document.createElement('div');
      el.className = 'invite-item adm-points-row';
      const strong = document.createElement('strong');
      strong.textContent = (i + 1) + 'º ' + r.name;
      const pts = document.createElement('span');
      pts.className = 'adm-points-total';
      pts.textContent = Number(r.points).toLocaleString('pt-BR') + ' pts';
      el.append(strong, pts);
      rankingList.append(el);
    });

    // Lançamentos recentes do período, com exclusão p/ correção
    entriesList.replaceChildren();
    if (!data.entries.length) {
      entriesList.innerHTML = '<p class="help">Nenhum lançamento neste período ainda.</p>';
      return;
    }
    data.entries.forEach(e => {
      const el = document.createElement('div');
      el.className = 'invite-item';
      const strong = document.createElement('strong');
      strong.textContent = '+' + Number(e.points).toLocaleString('pt-BR') + ' pts — ' + e.member_name;
      const small = document.createElement('small');
      const when = new Date(e.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      small.textContent = when + (e.reason ? ' • ' + e.reason : '');
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Excluir lançamento';
      del.addEventListener('click', async () => {
        if (!confirm('Excluir este lançamento de ' + e.points + ' pts de ' + e.member_name + '?')) return;
        del.disabled = true;
        try {
          await api('DELETE', null, '/api/contas/admin/adm-points?id=' + e.id);
          msg('Lançamento excluído.', 'success');
          await load(periodSel.value);
        } catch (err) {
          msg(err.message, 'error');
          del.disabled = false;
        }
      });
      el.append(strong, small, del);
      entriesList.append(el);
    });
  }

  async function load(period) {
    const url = '/api/contas/admin/adm-points' + (period ? '?period=' + encodeURIComponent(period) : '');
    const data = await api('GET', null, url);
    render(data);
    loaded = true;
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(form);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api('POST', {
        member: f.get('member'),
        points: Number(f.get('points')),
        reason: f.get('reason') || '',
        period: periodSel.value || currentPeriod,
      });
      msg('Pontos lançados para ' + f.get('member') + '.', 'success');
      form.reset();
      if (periodSel.value) periodSel.value = periodSel.value;
      await load(periodSel.value);
    } catch (err) {
      msg(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  periodSel.addEventListener('change', () => {
    load(periodSel.value).catch(err => msg(err.message, 'error'));
  });

  // A seção vive dentro do painel, que só abre após a chave. Carrega
  // quando o painel ficar visível (login novo ou chave já guardada).
  const panel = $('#admin-panel');
  function tryLoad() {
    if (loaded || !key() || (panel && panel.hidden)) return;
    load().catch(err => msg(err.message, 'error'));
  }
  if (panel) {
    new MutationObserver(tryLoad).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  }
  tryLoad();
  setInterval(tryLoad, 2000);
})();
