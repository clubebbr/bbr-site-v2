
/* Perfil de Jogador BBR — isolado dos rankings existentes. */
(() => {
  'use strict';
  const API = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';
  const CDN = 'https://cdn.brawlify.com';
  const trophyIcon = 'imagens/icon_trophy.png';
  const clubIcon = 'imagens/club.png';
  const memberIcon = 'imagens/icon_members.svg';
  const byId = id => document.getElementById(id);
  const fmt = v => Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v).toLocaleString('pt-BR') : 'Não disponível';
  const cleanTag = v => String(v || '').trim().replace(/^#/, '').toUpperCase().replace(/O/g, '0');
  const setText = (id, value) => { const el = byId(id); if (el) el.textContent = value; };
  const setImage = (id, src, fallback) => {
    const el = byId(id);
    if (!el) return;
    el.onerror = fallback ? () => { el.onerror = null; el.src = fallback; } : () => { el.hidden = true; };
    el.hidden = false;
    el.src = src;
  };
  function fameIconUrl(tier) {
    const normalized = String(tier || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const match = normalized.match(/^(GLOBAL|LUNAR|MARTIAN|SATURNIAN|SOLAR|METEORIC|ALIEN|STARR FORCE)\s+FAME\s+(I{1,3}|[1-3])$/);
    if (!match) return null;
    const slugs = {
      GLOBAL: 'global', LUNAR: 'lunar', MARTIAN: 'martian',
      SATURNIAN: 'saturnian', SOLAR: 'solar', METEORIC: 'meteoric',
      ALIEN: 'alien', 'STARR FORCE': 'starr_force'
    };
    const levels = { I: '1', II: '2', III: '3' };
    const level = levels[match[2]] || match[2];
    return 'https://cdn.brawlytix.com/fame/' + slugs[match[1]] + level + '.webp';
  }
  function rankInfo(elo) {
    if (elo === null || elo === undefined || elo === '' || !Number.isFinite(Number(elo))) return null;
    const v = Number(elo);
    const starts = [0,250,500,750,1000,1250,1500,2000,2500,3000,3500,4000,4500,5000,5500,6000,6750,7500,8250,9250,10250,11250];
    const names = ['Bronze','Prata','Ouro','Diamante','Mítica','Lendária','Mestres','Pro'];
    const bases = ['bronze','silver','gold','diamond','mythic','legendary','masters','pro'];
    let index = 0;
    for (let i = 0; i < starts.length; i++) if (v >= starts[i]) index = i;
    const division = Math.min(names.length - 1, Math.floor(index / 3));
    const tierId = 58000000 + index;
    const roman = ['I','II','III'][index % 3];
    return {
      name: names[division] + (index < 18 ? ' ' + roman : ''),
      src: 'https://raw.githubusercontent.com/Brawlify/CDN/master/ranked/tiered/' + tierId + '.png',
      fallback: 'https://cdn.brawlify.com/ranked/tiered/' + tierId + '.png'
    };
  }
  const roleName = role => ({president:'Presidente',vicepresident:'Vice-presidente',senior:'Perito',member:'Membro'})[String(role || '').toLowerCase().replace(/[^a-z]/g,'')] || 'Membro';
  async function getJson(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) throw new Error(res.status === 404 ? 'Jogador não encontrado. Confira a tag.' : 'Não foi possível consultar a API (HTTP ' + res.status + ').');
      return await res.json();
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('A API demorou mais de 20 segundos para responder. Tente novamente em instantes.');
      if (error.message && error.message.startsWith('Não foi possível consultar')) throw error;
      throw new Error('Não foi possível conectar à API do Brawl Stars. Tente novamente em instantes.');
    } finally {
      clearTimeout(timeout);
    }
  }

  const SOCIALS = [
    { key: 'instagram', label: 'Instagram', url: h => 'https://www.instagram.com/' + h,
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.15" fill="currentColor" stroke="none"/></svg>' },
    { key: 'youtube', label: 'YouTube', url: h => 'https://www.youtube.com/@' + h,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23 12s0-3.85-.5-5.7a2.9 2.9 0 0 0-2.05-2.05C18.6 3.75 12 3.75 12 3.75s-6.6 0-8.45.5A2.9 2.9 0 0 0 1.5 6.3C1 8.15 1 12 1 12s0 3.85.5 5.7a2.9 2.9 0 0 0 2.05 2.05c1.85.5 8.45.5 8.45.5s6.6 0 8.45-.5a2.9 2.9 0 0 0 2.05-2.05C23 15.85 23 12 23 12ZM9.75 15.5v-7L15.5 12l-5.75 3.5Z"/></svg>' },
    { key: 'tiktok', label: 'TikTok', url: h => 'https://www.tiktok.com/@' + h,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3-.05.6-.03.88.05V9.32a6.33 6.33 0 0 0-.88-.05 6.34 6.34 0 0 0-5.76 8.9 6.34 6.34 0 0 0 8.9 2.34 6.34 6.34 0 0 0 2.34-8.9V8.75a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.14-.18Z"/></svg>' },
    { key: 'x', label: 'X', url: h => 'https://x.com/' + h,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.77 7.74L23.2 22h-6.23l-4.88-6.38L6.5 22H3.34l7.24-8.28L2.4 2h6.39l4.41 5.83L18.9 2Zm-1.1 18.13h1.73L7.86 3.77H6.01L17.8 20.13Z"/></svg>' }
  ];
  let profileHasCustomBio = false;

  // Baixar imagem do perfil: capa + identidade + primeira seção de recordes.
  // Botões (editar + baixar) só aparecem no próprio perfil de quem está
  // conectado (na prévia, sempre, para testar).
  let downloadTag = '';
  async function setupProfileDownload(tag) {
    downloadTag = tag;
    const actions = byId('profile-own-actions');
    if (!actions) return;
    actions.hidden = true;
    if (location.hostname.endsWith('.pages.dev')) { actions.hidden = false; return; }
    try {
      const r = await fetch('/api/contas/session', { cache: 'no-store' });
      const data = await r.json();
      if (data.user && cleanTag(data.user.player_tag) === tag) actions.hidden = false;
    } catch (err) { console.error('downloadProfileImage', err);}
  }
  function loadHtmlToImage() {
    if (window.modernScreenshot) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/modern-screenshot@4.6.7/dist/index.js';
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  async function downloadProfileImage() {
    const btn = byId('profile-download-btn');
    const result = byId('profile-result');
    if (!btn || !result) return;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Gerando imagem…';
    const swapped = [];
    try {
      await loadHtmlToImage();
      // Ícones externos passam pelo proxy do site para não serem bloqueados na captura.
      result.querySelectorAll('img').forEach(img => {
        const src = img.getAttribute('src') || '';
        if (/^https:\/\//.test(src) && !src.startsWith(location.origin)) {
          swapped.push([img, src]);
          img.src = '/api/icon-proxy?url=' + encodeURIComponent(src);
        }
      });
      await Promise.all(swapped.map(([img]) => img.complete ? null : new Promise(r => { img.onload = r; img.onerror = r; })));
      result.classList.add('profile-capturing');
      // A capa é fundo de pseudo-elemento e some na captura: vira imagem real atrás do painel.
      let coverImg = null;
      if (result.classList.contains('profile-has-cover')) {
        const coverUrl = '/api/contas/cover?tag=' + encodeURIComponent(downloadTag);
        coverImg = document.createElement('img');
        coverImg.src = coverUrl;
        coverImg.alt = '';
        coverImg.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:405px;object-fit:cover;object-position:center top;z-index:0;-webkit-mask-image:linear-gradient(to bottom,#000 0%,#000 42%,rgba(0,0,0,.78) 64%,transparent 100%);mask-image:linear-gradient(to bottom,#000 0%,#000 42%,rgba(0,0,0,.78) 64%,transparent 100%)';
        result.prepend(coverImg);
        await new Promise(r => { coverImg.onload = r; coverImg.onerror = r; });
      }
      result.dataset.coverImg = coverImg ? '1' : '';
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const dataUrl = await window.modernScreenshot.domToPng(result, {
        scale: 2, backgroundColor: '#190033',
        filter: node => {
          if (!node.tagName) return true;
          if (node.tagName === 'AUDIO' || node.tagName === 'INPUT') return false;
          if (node.tagName === 'IMG' && !node.getAttribute('src')) return false;
          if (node.hidden) return false;
          return true;
        }
      });
      const a = document.createElement('a');
      a.download = 'perfil-' + downloadTag + '.png';
      a.href = dataUrl;
      a.click();
      btn.textContent = 'Imagem baixada!';
      setTimeout(() => { btn.textContent = original; }, 3000);
    } catch (err) { console.error('downloadProfileImage', err);
      btn.textContent = 'Não foi possível gerar, tente de novo';
      setTimeout(() => { btn.textContent = original; }, 3000);
      return;
    } finally {
      result.classList.remove('profile-capturing');
      result.querySelector(':scope > img')?.remove();
      swapped.forEach(([img, src]) => { img.src = src; });
      btn.disabled = false;
      if (btn.textContent === 'Gerando imagem…') btn.textContent = original;
    }
  }
  byId('profile-download-btn')?.addEventListener('click', downloadProfileImage);

  // Histórico da conta: botão no fim do perfil, busca os dados só ao expandir.
  // Mudanças de nick e trocas de clube são coletadas pelo site a cada 15 min
  // nos clubes BBR (a API oficial não fornece esse histórico).
  let accountHistoryTag = '';
  let accountHistoryLoaded = false;
  let accountHistoryData = null;
  function formatHistoryDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    }).format(date).replace(',', ' às');
  }
  function setupAccountHistory(tag, isBbrClub) {
    accountHistoryTag = tag;
    accountHistoryLoaded = false;
    accountHistoryData = null;
    const toggle = byId('profile-history-toggle');
    const content = byId('profile-history-content');
    const sign = byId('profile-history-sign');
    const panel = document.querySelector('.profile-history-panel');
    if (!toggle || !content) return;
    content.hidden = true;
    content.innerHTML = '';
    toggle.setAttribute('aria-expanded', 'false');
    if (sign) sign.textContent = '＋';
    // Quem está em clube BBR sempre vê o botão. Quem não está só vê se
    // tiver algum registro (ex.: já foi da BBR); senão o bloco fica oculto.
    if (panel) panel.hidden = !isBbrClub;
    if (!isBbrClub && panel) {
      fetch('/api/perfil/historico?tag=' + encodeURIComponent(tag), { cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(data => {
          if (!data || tag !== accountHistoryTag) return;
          accountHistoryData = data;
          const hasRecords = (Array.isArray(data.nameChanges) && data.nameChanges.length > 0) ||
            (Array.isArray(data.clubEvents) && data.clubEvents.length > 0);
          panel.hidden = !hasRecords;
        })
        .catch(() => {});
    }
  }
  function historyRow(badgeText, badgeClass, mainText, whenText) {
    const row = document.createElement('div');
    row.className = 'profile-history-row';
    const badge = document.createElement('span');
    badge.className = 'profile-history-badge ' + badgeClass;
    badge.textContent = badgeText;
    const main = document.createElement('span');
    main.className = 'profile-history-main';
    main.textContent = mainText;
    const when = document.createElement('span');
    when.className = 'profile-history-when';
    when.textContent = whenText;
    row.append(badge, main, when);
    return row;
  }
  async function toggleAccountHistory() {
    const toggle = byId('profile-history-toggle');
    const content = byId('profile-history-content');
    const sign = byId('profile-history-sign');
    if (!toggle || !content) return;
    const expanding = content.hidden;
    content.hidden = !expanding;
    toggle.setAttribute('aria-expanded', String(expanding));
    if (sign) sign.textContent = expanding ? '－' : '＋';
    if (!expanding || accountHistoryLoaded) return;
    accountHistoryLoaded = true;
    const tag = accountHistoryTag;
    content.innerHTML = '<p class="profile-history-empty">Carregando histórico...</p>';
    try {
      let data = accountHistoryData;
      if (!data) {
        const response = await fetch('/api/perfil/historico?tag=' + encodeURIComponent(tag), { cache: 'no-store' });
        if (!response.ok) throw new Error('Histórico indisponível');
        data = await response.json();
        accountHistoryData = data;
      }
      if (tag !== accountHistoryTag) return;
      content.innerHTML = '';
      const nameChanges = Array.isArray(data.nameChanges) ? data.nameChanges : [];
      const clubEvents = Array.isArray(data.clubEvents) ? data.clubEvents : [];

      const nickTitle = document.createElement('h4');
      nickTitle.className = 'profile-history-subtitle';
      nickTitle.textContent = 'Mudança de nick';
      content.appendChild(nickTitle);
      if (nameChanges.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'profile-history-empty';
        empty.textContent = 'Nenhuma mudança de nick registrada ainda.';
        content.appendChild(empty);
      } else {
        // A mais recente primeiro; o pedido é destacar a última mudança.
        nameChanges.forEach(change => {
          content.appendChild(historyRow(
            'Nick', 'is-nick',
            (change.oldName || '?') + ' → ' + (change.newName || '?'),
            formatHistoryDate(change.createdAt)
          ));
        });
      }

      const clubTitle = document.createElement('h4');
      clubTitle.className = 'profile-history-subtitle';
      clubTitle.textContent = 'Trocas de clube';
      content.appendChild(clubTitle);
      if (clubEvents.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'profile-history-empty';
        empty.textContent = 'Nenhuma entrada ou saída de clube BBR registrada ainda.';
        content.appendChild(empty);
      } else {
        clubEvents.forEach(item => {
          const joined = item.event === 'joined';
          content.appendChild(historyRow(
            joined ? 'Entrou' : 'Saiu',
            joined ? 'is-joined' : 'is-left',
            item.clubName || item.clubTag || 'Clube BBR',
            formatHistoryDate(item.createdAt)
          ));
        });
      }

      const note = document.createElement('p');
      note.className = 'profile-history-note';
      note.textContent = 'Histórico registrado pelo site a partir de 11/12/2026, enquanto o jogador está em um clube BBR.';
      content.appendChild(note);
    } catch (error) {
      console.error('Erro ao buscar histórico da conta:', error);
      accountHistoryLoaded = false;
      content.innerHTML = '<p class="profile-history-empty">Não foi possível carregar o histórico. Toque para tentar de novo.</p>';
    }
  }
  byId('profile-history-toggle')?.addEventListener('click', toggleAccountHistory);
  async function loadProfileCustomization(tag, clubName) {
    profileHasCustomBio = false;
    const bioEl = byId('profile-bio');
    const socialsEl = byId('profile-socials');
    if (bioEl) bioEl.textContent = clubName ? 'Membro no clube ' + clubName : 'Sem clube no momento';
    if (socialsEl) { socialsEl.hidden = true; socialsEl.innerHTML = ''; }
    try {
      const response = await fetch('/api/contas/profile?tag=' + encodeURIComponent(tag), { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (cleanTag(byId('profile-tag')?.textContent) !== tag) return;
      const profile = data.profile || {};
      if (bioEl && profile.bio) { profileHasCustomBio = true; bioEl.textContent = profile.bio; }
      if (socialsEl) {
        for (const social of SOCIALS) {
          const handle = String(profile[social.key] || '').trim();
          if (!handle) continue;
          const link = document.createElement('a');
          link.className = 'profile-social';
          link.href = social.url(encodeURIComponent(handle));
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.setAttribute('aria-label', social.label + ' de ' + handle);
          link.title = social.label;
          link.innerHTML = social.svg;
          socialsEl.appendChild(link);
        }
        socialsEl.hidden = socialsEl.children.length === 0;
      }
    } catch (err) { console.error('downloadProfileImage', err); /* Bio padrão já exibida; personalização é opcional. */ }
  }
  let pendingMusicGestureCleanup = null;
  // Interrompe e reinicia a prévia quando o visitante sai do perfil.
  window.BBR_stopProfileMusic = () => {
    const audio = byId('profile-binho-audio');
    if (!audio) return;
    audio.pause();
    try { audio.currentTime = 0; } catch (_) {}
    const progress = byId('profile-binho-progress');
    const currentTime = byId('profile-binho-current');
    if (progress) progress.value = '0';
    if (currentTime) currentTime.textContent = '0:00';
  };
  async function loadProfileMusic(tag) {
    const container=byId('profile-binho-music');
    const audio=byId('profile-binho-audio');
    if (pendingMusicGestureCleanup) pendingMusicGestureCleanup();
    if(container)container.hidden=true;
    if(audio){audio.pause();audio.removeAttribute('src');audio.load();}
    try{
      const response=await fetch('/api/contas/music?tag='+encodeURIComponent(tag),{cache:'no-store'});
      if(!response.ok)return;
      const data=await response.json();
      if(cleanTag(byId('profile-tag')?.textContent)!==tag)return;
      const music=data.music;
      if(!music?.previewUrl||!audio||!container)return;
      setText('profile-binho-title',music.title||'Música do perfil');
      setText('profile-binho-artist',music.artist||'');
      const art=byId('profile-binho-art');
      if(music.artworkUrl)setImage('profile-binho-art',music.artworkUrl);
      else if(art){art.hidden=true;art.removeAttribute('src');}
      audio.src=music.previewUrl;
      audio.autoplay=true;
      audio.load();
      byId('profile-binho-store-link')?.remove();
      container.hidden=false;

      const status=byId('profile-binho-status');
      const clearPendingGesture=()=>{
        document.removeEventListener('pointerdown',onFirstInteraction,true);
        document.removeEventListener('keydown',onFirstInteraction,true);
        pendingMusicGestureCleanup=null;
      };
      const onFirstInteraction=event=>{
        // O próprio botão de play já possui seu controle manual.
        if(event.target?.closest?.('#profile-binho-play'))return;
        clearPendingGesture();
        // Chamada diretamente no gesto do usuário para atender às regras do navegador.
        audio.play().then(()=>{
          if(status)status.textContent='';
        }).catch(()=>{
          if(status)status.textContent='Toque em reproduzir para ouvir a música';
        });
      };
      pendingMusicGestureCleanup=clearPendingGesture;

      // Primeira tentativa: reprodução automática ao abrir o perfil.
      try {
        await audio.play();
        clearPendingGesture();
        if(status)status.textContent='';
      } catch (err) { console.error('downloadProfileImage', err);
        // Se o navegador bloquear autoplay com som, tenta novamente no primeiro toque/clique
        // em qualquer outra área da página, sem exigir o botão de play.
        if(status)status.textContent='A música começará no primeiro toque na página';
        document.addEventListener('pointerdown',onFirstInteraction,true);
        document.addEventListener('keydown',onFirstInteraction,true);
      }
    }catch(error){console.warn('[BBR profile music]',error);}
  }
  async function lookup(event) {
    event.preventDefault();
    const tag = cleanTag(byId('profile-input').value);
    const message = byId('profile-message');
    const result = byId('profile-result');
    const button = byId('profile-button');
    if (!/^[0289PYLQGRJCUV]{3,15}$/.test(tag)) {
      message.hidden = false;
      message.textContent = 'Informe uma tag válida do Brawl Stars, como #2JU9CUC.';
      return;
    }
    const profilePath = '/player/' + encodeURIComponent(tag);
    if (location.pathname !== profilePath) history.pushState({}, '', profilePath);
    button.disabled = true;
    button.textContent = 'Pesquisando...';
    message.hidden = false;
    message.textContent = 'Consultando o perfil na API do Brawl Stars...';
    result.hidden = true;
    try {
      const player = await getJson(API + '/players/' + encodeURIComponent(tag));
      // Se a navegação já mudou para outro perfil (Voltar rápido), não
      // sobrescreve a tela com os dados deste jogador.
      const routeTag = location.pathname.match(/^\/player\/([^/]+)\/?$/i);
      if (routeTag && cleanTag(decodeURIComponent(routeTag[1])) !== tag) return;
      const isBinhoProfile = cleanTag(player.tag || tag) === '2JU9CUC';
      result.style.removeProperty('--profile-cover-image');
      result.style.removeProperty('--profile-cover-position');
      result.classList.remove('profile-has-cover');
      // A capa sobe por baixo da navbar: guarda a altura real dela para o CSS.
      const syncProfileNavOffset = () => {
        const header = document.querySelector('.header');
        if (header) result.style.setProperty('--profile-nav-offset', header.getBoundingClientRect().height + 'px');
      };
      syncProfileNavOffset();
      if (!window.__bbrProfileNavOffsetBound) {
        window.__bbrProfileNavOffsetBound = true;
        window.addEventListener('resize', () => {
          const current = byId('profile-result');
          const header = document.querySelector('.header');
          if (current && header) current.style.setProperty('--profile-nav-offset', header.getBoundingClientRect().height + 'px');
        });
      }
      // Busca uma capa pública opcional para qualquer membro que tenha conta BBR.
      fetch('/api/contas/cover?tag=' + encodeURIComponent(tag), { cache: 'no-store' })
        .then(response => {
          if (!response.ok) {
            // Prévia (pages.dev) usa banco separado e não tem as capas reais:
            // só nela, cai para a capa pública de produção para dar para testar.
            if (location.hostname.endsWith('.pages.dev')) {
              if (cleanTag(byId('profile-tag')?.textContent) !== tag) return;
              result.style.setProperty('--profile-cover-image', 'url("https://clubebbr.com/api/contas/cover?tag=' + encodeURIComponent(tag) + '")');
              result.classList.add('profile-has-cover');
            }
            return;
          }
          const coverPosition = response.headers.get('X-BBR-Cover-Position');
          if (cleanTag(byId('profile-tag')?.textContent) !== tag) return;
          if (coverPosition !== null) result.style.setProperty('--profile-cover-position', 'center ' + coverPosition + '%');
          result.style.setProperty('--profile-cover-image', 'url("/api/contas/cover?tag=' + encodeURIComponent(tag) + '&v=' + Date.now() + '")');
          result.classList.add('profile-has-cover');
        }).catch(() => {});
      setText('profile-name', player.name || 'Jogador');
      setText('profile-tag', player.tag || '#' + tag);
      const championEl = byId('profile-ranked-champion');
      if (championEl) championEl.hidden = !(window.BBR_isRankedChampion && window.BBR_isRankedChampion(player.tag || tag));
      loadProfileMusic(tag);
      setImage('profile-avatar', CDN + '/profile-icons/regular/' + (player.icon?.id || 28000000) + '.png', CDN + '/profile-icons/regular/28000000.png');
      setText('profile-trophies', fmt(player.trophies));
      setText('profile-highest', fmt(player.highestTrophies));
      setText('profile-3v3', fmt(player['3vs3Victories']));
      setText('profile-prestige', fmt(player.totalPrestigeLevel));

      // Fama: usar somente os campos efetivamente retornados pela API.
      // Mantém compatibilidade caso o formato venha como número, texto ou objeto.
      const rawFame = player.fame ?? player.famePoints ?? player.totalFame ?? null;
      const fameObject = rawFame && typeof rawFame === 'object' ? rawFame : null;
      const fameValue = fameObject
        ? (fameObject.points ?? fameObject.value ?? fameObject.total ?? fameObject.progress ?? null)
        : rawFame;
      const fameTier = player.fameTierName ?? player.fameTier ?? player.fameLevel ?? player.fameName ??
        player.fameRank ?? fameObject?.tier ?? fameObject?.level ?? fameObject?.name ?? null;
      const fameDisplay = fameValue !== null && fameValue !== undefined && fameValue !== ''
        ? fmt(fameValue)
        : (typeof rawFame === 'string' ? rawFame : 'Não disponível');
      setText('profile-fame', fameDisplay);
      const fameTierDisplay = fameTier === null || fameTier === undefined || fameTier === ''
        ? ''
        : (Number.isFinite(Number(fameTier)) && typeof fameTier !== 'string'
            ? 'Nível ' + fmt(fameTier)
            : String(fameTier));
      const fameIcon = fameIconUrl(fameTier);
      const fameIconEl = byId('profile-fame-icon');
      if (fameIcon) setImage('profile-fame-icon', fameIcon);
      else if (fameIconEl) { fameIconEl.hidden = true; fameIconEl.removeAttribute('src'); }

      setText('profile-exp', fmt(player.expLevel));
      setText('profile-solo', fmt(player.soloVictories));
      setText('profile-duo', fmt(player.duoVictories));
      const victoryCounts = [player['3vs3Victories'], player.soloVictories, player.duoVictories].map(Number);
      const totalVictories = victoryCounts.every(Number.isFinite) ? victoryCounts.reduce((sum, count) => sum + count, 0) : null;
      setText('profile-total-victories', totalVictories === null ? 'Não disponível' : fmt(totalVictories));
      setText('profile-brawlers-count', Array.isArray(player.brawlers) ? fmt(player.brawlers.length) : 'Não disponível');
      setText('profile-skins-count', 'Consultando...');
      // Consulta independente: falhas do provedor de skins nao afetam o perfil.
      getJson('/api/skins?tag=' + encodeURIComponent(tag))
        .then(data => {
          if (cleanTag(byId('profile-tag')?.textContent) !== tag) return;
          setText('profile-skins-count', data.ok && Number.isInteger(data.total) ? fmt(data.total) : 'Não disponível');
        })
        .catch(() => {
          if (cleanTag(byId('profile-tag')?.textContent) === tag) setText('profile-skins-count', 'Não disponível');
        });
      setText('profile-champ', player.isQualifiedFromChampionshipChallenge === undefined ? 'Não disponível' : player.isQualifiedFromChampionshipChallenge ? 'Sim' : 'Não');
      const club = player.club || null;
      setText('profile-club', club?.name || 'Sem clube');
      setText('profile-club-tag', club?.tag || '');
      setText('profile-role', club ? 'Consultando...' : 'Sem clube');
      setText('profile-club-members', 'Não disponível');
      setText('profile-club-trophies', 'Não disponível');
      loadProfileCustomization(tag, club?.name || '');
      setupProfileDownload(tag);
      const isBbrClub = !!club && ['#882UJP9GR','#CQYU8RQP','#882GLYJ8C','#2GLJJJQU9','#2GP2RLLVL','#2UCVYQGGP','#2GLJJVJ9V'].includes(String(club.tag || '').toUpperCase());
      setupAccountHistory(tag, isBbrClub);
      setImage('profile-club-badge', clubIcon);
      const brawlers = Array.isArray(player.brawlers) ? [...player.brawlers].sort((a,b) => Number(b.trophies || 0) - Number(a.trophies || 0)) : [];
      for (const [prefix, b] of [['profile-best', brawlers[0]],['profile-lowest', brawlers[brawlers.length - 1]]]) {
        setText(prefix + '-name', b?.name || 'Não disponível');
        setText(prefix + '-trophies', b ? fmt(b.trophies) : 'Não disponível');
        const image = byId(prefix + '-icon');
        if (b?.id) setImage(prefix + '-icon', CDN + '/brawlers/borders/' + b.id + '.png');
        else image.hidden = true;
      }
      // A API de jogador pode não disponibilizar o recorde histórico ranqueado.
      // Nunca usar o ELO atual como se fosse o recorde.
      let current = player.rankedElo ?? null;
      // Nomes de campo variam entre versões e provedores. Não confundir o ELO atual com o pico.
      // Priorizar somente campos que indiquem explicitamente um recorde/pico ranqueado.
      const peakFields = [
        'highestRankedElo', 'rankedHighestElo', 'bestRankedElo', 'rankedBestElo',
        'rankedPeakElo', 'peakRankedElo', 'rankedEloPeak', 'maxRankedElo',
        'highestRankedPoints', 'rankedHighestPoints', 'bestRankedPoints',
        'rankedAllTimeBestElo', 'allTimeHighestRankedElo', 'highestRankedScore',
        'rankedBestScore', 'bestRankedScore'
      ];
      const peakContainers = [
        player, player.ranked, player.rankedStats, player.rankedStatistics,
        player.rankedRecord, player.rankedBest, player.rankedPeak,
        player.allTimeStats
      ].filter(x => x && typeof x === 'object');
      const peakCandidates = [];
      for (const obj of peakContainers) {
        for (const key of peakFields) {
          const value = obj[key];
          if (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0) {
            peakCandidates.push(Number(value));
          }
        }
      }
      let record = player.highestAllTimeRankedElo ?? (peakCandidates.length ? Math.max(...peakCandidates) : null);
      const seasonRecord = player.highestSeasonRankedElo ?? null;
      // O ranking já existente pode complementar os dados atuais de membros BBR.
      if (current == null && isBbrClub) {
        try {
          const data = await getJson(API + '/ranked');
          const found = (data.ranking || []).find(x => cleanTag(x.tag) === tag);
          if (found) {
            current = found.rankedElo ?? null;
            record = record ?? found.highestRankedElo ?? found.bestRankedElo ?? null;
          }
        } catch (err) { console.error('downloadProfileImage', err); /* O perfil principal não depende da rota de ranking. */ }
      }
      setText('profile-current-elo', fmt(current));
      setText('profile-record-elo', fmt(record));
      setText('profile-season-elo', fmt(seasonRecord));
      setText('profile-diff-elo', current != null && record != null ? fmt(Math.max(0, Number(record) - Number(current))) : 'Não disponível');
      const progressBar = byId('profile-rank-progress-bar');
      if (progressBar) progressBar.style.width = (current != null && record ? Math.min(100, Math.max(0, Number(current) / Number(record) * 100)) : 0) + '%';
      for (const [prefix, elo] of [['profile-current',current],['profile-record',record],['profile-season',seasonRecord]]) {
        const info = rankInfo(elo);
        setText(prefix + '-rank-name', info?.name || 'Divisão não disponível');
        const img = byId(prefix + '-rank-icon');
        if (info) setImage(prefix + '-rank-icon', info.src, info.fallback);
        else img.hidden = true;
      }
      result.hidden = false;
      message.hidden = true;
      // Clube e cargo são enriquecimentos opcionais: não atrasam o perfil.
      if (club?.tag) {
        try {
          const clubData = await getJson(API + '/clubs/' + encodeURIComponent(cleanTag(club.tag)));
          setText('profile-club-members', fmt((clubData.members || []).length));
          setText('profile-club-trophies', fmt(clubData.trophies));
          const member = (clubData.members || []).find(m => cleanTag(m.tag) === tag);
          const role = roleName(member?.role);
          setText('profile-role', role);
          const bioEl = byId('profile-bio');
          if (bioEl && !profileHasCustomBio && club.name) bioEl.textContent = role + ' no clube ' + club.name;
          if (clubData.badgeId) setImage('profile-club-badge', CDN + '/club-badges/regular/' + clubData.badgeId + '.png', clubIcon);
        } catch (err) { console.error('downloadProfileImage', err);
          setText('profile-role', 'Não disponível');
        }
      }
    } catch (error) {
      message.hidden = false;
      message.textContent = error.message || 'Erro ao buscar perfil.';
    } finally {
      button.disabled = false;
      button.textContent = 'Pesquisar perfil';
    }
  }
  // Permite abrir este mesmo perfil a partir dos rankings e das listas de clubes.
  // A tag é enviada pelo formulário existente, reutilizando a busca e todos os dados atuais.
  window.BBR_openPlayerProfile = tag => {
    const input = byId('profile-input');
    const form = byId('profile-form');
    if (!input || !form) return;
    const clean = cleanTag(tag);
    if (!clean) return;
    // Fecha a lista de membros antes de trocar para o perfil, especialmente em telas pequenas.
    const clubModal = byId('club-modal');
    if (clubModal) clubModal.style.display = 'none';
    // Abrir um perfil é uma navegação nova: empilha /player/TAG no histórico,
    // sem substituir a página atual. (Antes era replaceState, que apagava a
    // home do histórico: home → perfil A → home → perfil B fazia o Voltar
    // cair no perfil A em vez de voltar para a home.)
    const profilePath = '/player/' + encodeURIComponent(clean);
    if (location.pathname !== profilePath) history.pushState({}, '', profilePath);
    input.value = '#' + clean;
    // Atualiza o estado da rota (aba Perfil, menu mobile, barra inferior) e
    // carrega o perfil se o exibido for de outro jogador (ver popstate no script.js).
    window.dispatchEvent(new PopStateEvent('popstate'));
    byId('perfil')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.BBR_loadPlayerProfile = tag => {
    const input = byId('profile-input');
    const form = byId('profile-form');
    if (!input || !form) return;
    input.value = '#' + cleanTag(tag);
    if (typeof form.requestSubmit === 'function') form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };

  document.addEventListener('DOMContentLoaded', () => {

    const audio = byId('profile-binho-audio');
    const playButton = byId('profile-binho-play');
    const progress = byId('profile-binho-progress');
    const currentTime = byId('profile-binho-current');
    const durationTime = byId('profile-binho-duration');
    const status = byId('profile-binho-status');
    const disc = document.querySelector('.profile-binho-disc');
    if (audio && playButton && progress) {
      const clock = value => {
        if (!Number.isFinite(value)) return '0:00';
        const mins = Math.floor(value / 60);
        const secs = Math.floor(value % 60).toString().padStart(2, '0');
        return mins + ':' + secs;
      };
      playButton.addEventListener('click', async () => {
        if (audio.paused) {
          try { await audio.play(); }
          catch (_) { if (status) status.textContent = 'Áudio ainda não foi adicionado'; }
        } else audio.pause();
      });
      audio.addEventListener('play', () => {
        playButton.classList.add('is-playing');
        playButton.setAttribute('aria-label', 'Pausar música');
        playButton.title = 'Pausar';
        disc?.classList.add('is-playing');
      });
      audio.addEventListener('pause', () => {
        playButton.classList.remove('is-playing');
        playButton.setAttribute('aria-label', 'Reproduzir música');
        playButton.title = 'Reproduzir';
        disc?.classList.remove('is-playing');
      });
      audio.addEventListener('loadedmetadata', () => {
        progress.max = String(audio.duration || 0);
        if (durationTime) durationTime.textContent = clock(audio.duration);
      });
      audio.addEventListener('timeupdate', () => {
        if(audio.currentTime>=30){audio.pause();audio.currentTime=0;}
        progress.value = String(audio.currentTime || 0);
        if (currentTime) currentTime.textContent = clock(audio.currentTime);
      });
      progress.addEventListener('input', () => {
        if (Number.isFinite(audio.duration)) audio.currentTime = Number(progress.value);
      });
      audio.addEventListener('ended', () => { audio.currentTime = 0; });
      audio.addEventListener('error', () => {
      });
    }
    const form = byId('profile-form');
    if (form) form.addEventListener('submit', lookup);
    const playerRoute = location.pathname.match(/^\/player\/([^/]+)\/?$/i);
    const params = new URLSearchParams(location.search);
    const tag = playerRoute ? decodeURIComponent(playerRoute[1]) : params.get('jogador');
    if (tag && form) {
      byId('profile-input').value = tag.startsWith('#') ? tag : '#' + tag;
      if (playerRoute) {
        // A rota direta abre e consulta o perfil automaticamente.
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }
  });
})();
