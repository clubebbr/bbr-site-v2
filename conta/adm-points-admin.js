// Abas do painel de administração ("Contas e convites" | "Pontos
// Adm") + seção Pontos Adm. Usa a mesma chave administrativa
// (sessionStorage do admin.js) e o endpoint
// /api/contas/admin/adm-points. A última aba aberta fica lembrada.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const section = $('#adm-points-section');
  if (!section) return;
  const notice = $('#admin-notice');
  const form = $('#adm-points-form');
  const memberForm = $('#adm-member-form');
  const memberSel = $('#adm-points-member');
  const periodSel = $('#adm-points-period');
  const rankingList = $('#adm-points-ranking');
  const entriesList = $('#adm-points-entries');
  const periodTitle = $('#adm-points-period-title');
  let loaded = false;
  let currentPeriod = '';
  let currentPeriodInfo = null;
  const periodInfo = $('#adm-period-info');

  // Abas: troca sem recarregar; lembra a última aberta neste aparelho.
  const tabButtons = [...document.querySelectorAll('[data-admin-tab]')];
  function selectTab(name) {
    tabButtons.forEach(btn => {
      const active = btn.dataset.adminTab === name;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      const panelEl = document.getElementById('admin-tabpanel-' + btn.dataset.adminTab);
      if (panelEl) panelEl.hidden = !active;
    });
    try { localStorage.setItem('bbrAdminTab', name); } catch { /* sem memória */ }
  }
  tabButtons.forEach(btn => btn.addEventListener('click', () => selectTab(btn.dataset.adminTab)));
  try {
    const saved = localStorage.getItem('bbrAdminTab');
    if (saved && tabButtons.some(b => b.dataset.adminTab === saved)) selectTab(saved);
  } catch { /* sem memória */ }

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
    currentPeriodInfo = data.currentPeriodInfo || null;
    if (periodTitle) periodTitle.textContent = data.periodLabel;
    if (periodInfo && currentPeriodInfo) {
      periodInfo.textContent = 'Período atual: ' + currentPeriodInfo.label +
        (currentPeriodInfo.endsLabel
          ? ' — vai até ' + currentPeriodInfo.endsLabel + '. Depois disso o TOP 3 continua na home até você encerrar aqui.'
          : ' — sem prazo automático; encerra quando você quiser, aqui no painel.');
    }
    // Participantes no formulário: valor é a chave interna, rótulo é
    // o nick do jogo (sem nome real entre parênteses). Reconstruído a
    // cada carga para refletir membro adicionado/removido.
    const selectedMember = memberSel.value;
    memberSel.replaceChildren();
    data.participants.forEach(p => {
      const o = document.createElement('option');
      o.value = p.name;
      o.textContent = p.displayName + (p.clubName ? ' — ' + p.clubName : '');
      memberSel.append(o);
    });
    if ([...memberSel.options].some(o => o.value === selectedMember)) {
      memberSel.value = selectedMember;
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

    // Ranking completo do período: foto, nick e clube, como nos
    // demais rankings (sem tag conhecida, fica só o nome da lista).
    rankingList.replaceChildren();
    data.ranking.forEach((r, i) => {
      const el = document.createElement('div');
      el.className = 'invite-item adm-points-row';
      const place = document.createElement('span');
      place.className = 'adm-points-place';
      place.textContent = (i + 1) + 'º';
      const avatar = document.createElement('img');
      avatar.className = 'adm-points-avatar';
      avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (r.iconId || 28000000) + '.png';
      avatar.alt = '';
      avatar.loading = 'lazy';
      avatar.onerror = () => { avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/28000000.png'; };
      const identity = document.createElement('div');
      identity.className = 'adm-points-identity';
      const strong = document.createElement('strong');
      strong.textContent = r.displayName || r.name;
      identity.append(strong);
      if (r.clubName) {
        const club = document.createElement('small');
        club.textContent = r.clubName;
        identity.append(club);
      }
      const pts = document.createElement('span');
      pts.className = 'adm-points-total';
      pts.textContent = Number(r.points).toLocaleString('pt-BR') + ' pts';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary small adm-points-remove';
      remove.textContent = 'Remover';
      remove.addEventListener('click', () => askRemoveMember(r));
      el.append(place, avatar, identity, pts, remove);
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
      strong.textContent = '+' + Number(e.points).toLocaleString('pt-BR') + ' pts — ' + (e.displayName || e.member_name);
      const small = document.createElement('small');
      const when = new Date(e.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      small.textContent = when + (e.reason ? ' • ' + e.reason : '');
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Excluir lançamento';
      del.addEventListener('click', async () => {
        if (!confirm('Excluir este lançamento de ' + e.points + ' pts de ' + (e.displayName || e.member_name) + '?')) return;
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

  // Adicionar/remover membro do ranking (histórico de pontos fica).
  const removeModal = $('#adm-member-remove-modal');
  const removeText = $('#adm-member-remove-text');
  const removeYes = $('#adm-member-remove-yes');
  let pendingRemove = null;
  function askRemoveMember(r) {
    pendingRemove = r;
    if (removeText) {
      removeText.textContent = (r.displayName || r.name) +
        ' sai do ranking e do seletor de lançamento. Os pontos já lançados ficam no histórico e ele pode ser readicionado depois.';
    }
    if (removeModal) removeModal.hidden = false;
  }
  function closeRemoveModal() {
    pendingRemove = null;
    if (removeModal) removeModal.hidden = true;
  }
  document.querySelectorAll('[data-close-adm-member-remove]').forEach(el =>
    el.addEventListener('click', closeRemoveModal));
  if (removeYes) removeYes.addEventListener('click', async () => {
    if (!pendingRemove) return;
    const member = pendingRemove;
    removeYes.disabled = true;
    try {
      await api('DELETE', null, '/api/contas/admin/adm-participants?name=' + encodeURIComponent(member.name));
      closeRemoveModal();
      msg((member.displayName || member.name) + ' removido do ranking. Histórico de pontos preservado.', 'success');
      await load(periodSel.value);
    } catch (err) {
      msg(err.message, 'error');
    } finally {
      removeYes.disabled = false;
    }
  });
  if (memberForm) memberForm.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(memberForm);
    const btn = memberForm.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const d = await api('POST', { name: f.get('name'), tag: f.get('tag') || '' },
        '/api/contas/admin/adm-participants');
      msg(d.reactivated ? 'Membro readicionado ao ranking.' : 'Membro adicionado ao ranking.', 'success');
      memberForm.reset();
      await load(periodSel.value);
    } catch (err) {
      msg(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Encerrar período: apaga os pontos de todos do ranking atual
  // (lançamentos ficam arquivados para consulta) e começa outro do
  // zero. Só acontece por este botão — nunca sozinho.
  const closeModal = $('#adm-period-close-modal');
  const closeText = $('#adm-period-close-text');
  const closeYes = $('#adm-period-close-yes');
  const closeBtn = $('#adm-period-close');
  function closePeriodModal() { if (closeModal) closeModal.hidden = true; }
  document.querySelectorAll('[data-close-adm-period]').forEach(el =>
    el.addEventListener('click', closePeriodModal));
  if (closeBtn) closeBtn.addEventListener('click', () => {
    if (closeText) {
      closeText.textContent = 'Isso apaga os pontos de todos os membros do período atual' +
        (currentPeriodInfo ? ' (' + currentPeriodInfo.label + ')' : '') +
        ' e o TOP 3 da home volta a ficar vazio, para começar outro período do zero. ' +
        'Os lançamentos antigos ficam guardados para consulta no seletor de período, e os participantes continuam os mesmos.';
    }
    if (closeModal) closeModal.hidden = false;
  });
  if (closeYes) closeYes.addEventListener('click', async () => {
    closeYes.disabled = true;
    try {
      const d = await api('POST', { action: 'close-period' });
      closePeriodModal();
      msg('Período encerrado. Ranking zerado — novo período: ' +
        (d.currentPeriodInfo?.label || '') + '.', 'success');
      periodSel.value = '';
      await load(d.currentPeriodInfo?.key);
    } catch (err) {
      msg(err.message, 'error');
    } finally {
      closeYes.disabled = false;
    }
  });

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
      msg('Pontos lançados para ' + String(f.get('member')).replace(/\s*\([^)]*\)\s*$/, '') + '.', 'success');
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
