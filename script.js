const BBR_API_BASE = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';

const BBR_CLUBS = [
    '#882UJP9GR',
    '#CQYU8RQP',
    '#882GLYJ8C',
    '#2GLJJJQU9',
    '#2GP2RLLVL',
    '#2UCVYQGGP',
    '#2GLJJVJ9V'
];

let clubChart = null;
let trophyRankingUpdatedAt = null;


document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initAccountNavigation();
    initSearch();
    initHomeMemberSearch();
    loadDashboardData();
    loadRankedRanking();
    window.setInterval(loadHomeFame, 5 * 60 * 1000);
    const clubModal = document.getElementById('club-modal');
    if (clubModal) {
        clubModal.addEventListener('click', (event) => {
            if (event.target === clubModal) clubModal.style.display = 'none';
        });
    }
});


async function initAccountNavigation() {
    const avatarLink = document.getElementById('nav-account-avatar');
    if (!avatarLink) return;

    // O avatar padrão permanece apontando para a tela de login quando não há sessão.
    avatarLink.href = '/conta/';
    avatarLink.classList.remove('is-connected');

    try {
        const response = await fetch('/api/contas/session', {
            credentials: 'same-origin',
            cache: 'no-store'
        });
        if (!response.ok) return;

        const data = await response.json();
        const user = data.user;
        if (!user) return;

        const tag = String(user.player_tag || '').replace(/^#/, '').toUpperCase();
        if (!tag) {
            avatarLink.href = '/conta/';
            return;
        }

        // Conta conectada: o avatar abre diretamente o perfil público do próprio jogador.
        avatarLink.href = '/player/' + encodeURIComponent(tag);
        avatarLink.classList.add('is-connected');
        avatarLink.setAttribute('aria-label', 'Abrir meu perfil');

        try {
            const playerResponse = await fetch(
                BBR_API_BASE + '/players/' + encodeURIComponent(tag),
                { cache: 'no-store' }
            );
            if (!playerResponse.ok) return;

            const player = await playerResponse.json();
            const iconId = player.icon?.id;
            if (!iconId) return;

            const image = document.createElement('img');
            image.src = 'https://cdn.brawlify.com/profile-icons/regular/' + iconId + '.png';
            image.alt = 'Ícone do meu perfil';
            image.loading = 'eager';
            image.onerror = () => image.remove();
            avatarLink.replaceChildren(image);
        } catch (_) {
            // Mantém o ícone padrão se o serviço de perfil estiver indisponível.
        }
    } catch (_) {
        // Sem sessão ou falha de rede: mantém o avatar padrão e o link para o login.
    }
}

function initTabs() {
    const buttons = document.querySelectorAll('.nav-tabs .tab-btn[data-tab]');
    const contents = document.querySelectorAll('.tab-content');
    const routeToTab = {
        '/': 'home',
        '/membros': 'ranking',
        '/ranking': 'ranking',
        '/ranqueado': 'ranqueada',
        '/clubes': 'clubes',
        '/buscar': 'perfil'
    };
    const pathForTab = {
        home: '/',
        ranking: '/membros',
        ranqueada: '/ranqueado',
        clubes: '/clubes',
        perfil: '/buscar'
    };

    const menuToggle = document.getElementById('profile-mobile-menu-toggle');
    const menuClose = document.getElementById('profile-mobile-menu-close');
    const menuBackdrop = document.getElementById('nav-drawer-backdrop');

    function closeProfileMobileMenu() {
        document.body.classList.remove('profile-mobile-menu-open');
        if (menuToggle) {
            menuToggle.setAttribute('aria-expanded', 'false');
            menuToggle.setAttribute('aria-label', 'Abrir menu de navegação');
        }
    }

    function syncProfileMobileMenu(route) {
        document.body.classList.toggle('profile-player-route', Boolean(route.playerTag));
        /* O mesmo menu lateral da página inicial é usado em todas as rotas no celular. */
        document.body.classList.add('home-mobile-route');
        closeProfileMobileMenu();
    }

    if (menuClose) menuClose.addEventListener('click', closeProfileMobileMenu);
    if (menuBackdrop) menuBackdrop.addEventListener('click', closeProfileMobileMenu);

    if (menuToggle) {
        menuToggle.addEventListener('click', () => {
            const isOpen = document.body.classList.toggle('profile-mobile-menu-open');
            menuToggle.setAttribute('aria-expanded', String(isOpen));
            menuToggle.setAttribute('aria-label', isOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação');
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeProfileMobileMenu();
    });

    document.addEventListener('click', (event) => {
        if (document.body.classList.contains('profile-mobile-menu-open') && event.target === document.body) {
            closeProfileMobileMenu();
        }
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth > 768) closeProfileMobileMenu();
    });

    function routeInfo() {
        const path = window.location.pathname.replace(/\/$/, '') || '/';
        if (path === '/perfil') { window.history.replaceState({}, '', '/buscar'); return { tab: 'perfil' }; }
        if (path === '/clube') { window.history.replaceState({}, '', '/clubes'); return { tab: 'clubes' }; }
        const playerMatch = path.match(/^\/player\/([^/]+)$/i);
        const clubMatch = path.match(/^\/clube\/([^/]+)$/i);
        if (playerMatch) return { tab: 'perfil', playerTag: decodeURIComponent(playerMatch[1]) };
        if (clubMatch) return { tab: 'clubes', clubTag: decodeURIComponent(clubMatch[1]) };
        return { tab: routeToTab[path] || 'ranking' };
    }

    function scrollPageToTop() {
        // A navegação entre abas usa pushState e não recarrega o documento.
        // Portanto, reposiciona a nova página no início explicitamente.
        window.scrollTo(0, 0);
    }

    function activateTab(targetId) {
        const navItems = document.querySelectorAll('.nav-tabs .tab-btn');
        navItems.forEach(item => item.classList.remove('active'));

        const activeButton = Array.from(buttons).find(button =>
            button.getAttribute('data-tab') === targetId
        );
        if (activeButton) activeButton.classList.add('active');

        const homeLink = document.querySelector('.profile-mobile-menu-home');
        if (homeLink && targetId === 'home') homeLink.classList.add('active');

        contents.forEach(content => {
            content.classList.toggle('active', content.id === targetId);
        });
    }

    function resetProfileSearch() {
        const input = document.getElementById('profile-input');
        const result = document.getElementById('profile-result');
        const message = document.getElementById('profile-message');
        if (input) input.value = '';
        if (result) result.hidden = true;
        if (message) {
            message.hidden = true;
            message.textContent = '';
        }
    }

    function applyCurrentRoute(fromHistory) {
        const route = routeInfo();
        syncProfileMobileMenu(route);
        activateTab(route.tab);
        if (!route.playerTag && typeof window.BBR_stopProfileMusic === 'function') window.BBR_stopProfileMusic();
        if (route.tab === 'perfil' && !route.playerTag) resetProfileSearch();
        // Voltar/avançar (ou abrir perfil pela navegação interna) para
        // /player/TAG: se o perfil exibido é de outro jogador, carrega o da
        // URL. Sem isso, o Voltar mostrava o último perfil aberto com a URL
        // do anterior. Na carga inicial quem carrega é o perfil.js.
        if (fromHistory && route.playerTag && typeof window.BBR_loadPlayerProfile === 'function') {
            const displayedTag = String(document.getElementById('profile-tag')?.textContent || '')
                .replace(/^#/, '').toUpperCase();
            if (displayedTag !== route.playerTag.replace(/^#/, '').toUpperCase()) {
                window.BBR_loadPlayerProfile(route.playerTag);
            }
        }
        if (route.clubTag && typeof window.verMembrosDoClube === 'function') {
            window.verMembrosDoClube('#' + route.clubTag.replace(/^#/, ''));
        } else if (fromHistory) {
            // Saiu da rota do clube pelo Voltar: fecha o modal de membros.
            const clubModal = document.getElementById('club-modal');
            if (clubModal) clubModal.style.display = 'none';
        }
    }

    buttons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = btn.getAttribute('data-tab');
            closeProfileMobileMenu();
            if (targetId !== 'perfil' && typeof window.BBR_stopProfileMusic === 'function') window.BBR_stopProfileMusic();
            const targetPath = pathForTab[targetId] || '/';
            if (window.location.pathname !== targetPath) {
                window.history.pushState({}, '', targetPath);
            }
            activateTab(targetId);
            scrollPageToTop();
            if (targetId === 'perfil') resetProfileSearch();
        });
    });

    applyCurrentRoute();
    window.addEventListener('popstate', () => {
        applyCurrentRoute(true);
        scrollPageToTop();
    });
}
function formatHistoryDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    }).format(date).replace(',', ' às');
}

// Bloco "Histórico" colapsado no fim da lista de membros: só busca os
// logs de entradas/saídas quando o visitante expande.
function createClubHistoryBlock(clubTag) {
    const block = document.createElement('div');
    block.className = 'club-history';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'club-history-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    const label = document.createElement('span');
    label.textContent = 'Histórico';
    const sign = document.createElement('span');
    sign.className = 'club-history-sign';
    sign.textContent = '＋';
    toggle.append(label, sign);

    const panel = document.createElement('div');
    panel.className = 'club-history-panel';
    panel.hidden = true;

    let loaded = false;
    toggle.addEventListener('click', async () => {
        const expanding = panel.hidden;
        panel.hidden = !expanding;
        toggle.setAttribute('aria-expanded', String(expanding));
        sign.textContent = expanding ? '－' : '＋';
        if (!expanding || loaded) return;
        loaded = true;
        panel.innerHTML = '<p class="club-history-empty">Carregando histórico...</p>';
        try {
            const response = await fetch(
                '/api/clubes/historico?tag=' + encodeURIComponent(clubTag),
                { cache: 'no-store' }
            );
            if (!response.ok) throw new Error('Histórico indisponível');
            const data = await response.json();
            panel.innerHTML = '';
            const items = Array.isArray(data.items) ? data.items : [];
            if (items.length === 0) {
                const empty = document.createElement('p');
                empty.className = 'club-history-empty';
                empty.textContent = data.startedAt
                    ? 'Nenhuma movimentação registrada ainda. O histórico começou em ' +
                        formatHistoryDate(data.startedAt).split(' às')[0] + '.'
                    : 'Nenhuma movimentação registrada ainda.';
                panel.appendChild(empty);
                return;
            }
            items.forEach(item => {
                const joined = item.event === 'joined';
                const row = document.createElement('div');
                row.className = 'club-history-row';
                const badge = document.createElement('span');
                badge.className = 'club-history-badge ' + (joined ? 'is-joined' : 'is-left');
                badge.textContent = joined ? 'Entrou' : 'Saiu';
                const playerTag = String(item.playerTag || '').replace(/^#/, '');
                const name = document.createElement(playerTag ? 'a' : 'span');
                name.className = 'club-history-name';
                if (playerTag) name.href = '/player/' + encodeURIComponent(playerTag);
                name.textContent = item.name || 'Jogador';
                const when = document.createElement('span');
                when.className = 'club-history-when';
                when.textContent = formatHistoryDate(item.createdAt);
                row.append(badge, name, when);
                panel.appendChild(row);
            });
        } catch (error) {
            console.error('Erro ao buscar histórico do clube:', error);
            loaded = false;
            panel.innerHTML = '<p class="club-history-empty">Não foi possível carregar o histórico. Toque para tentar de novo.</p>';
        }
    });

    block.append(toggle, panel);
    return block;
}

async function verMembrosDoClube(tag) {
    if (typeof window.BBR_stopProfileMusic === 'function') window.BBR_stopProfileMusic();
    const cleanTag = tag.replace('#', '');
    const clubPath = '/clube/' + encodeURIComponent(cleanTag.toUpperCase());
    if (window.location.pathname !== clubPath) {
        window.history.pushState({}, '', clubPath);
    }
    const modal = document.getElementById('club-modal');
    const nameEl = document.getElementById('modal-club-name');
    const tagEl = document.getElementById('modal-club-tag');
    const listEl = document.getElementById('modal-members-list');

    try {
        listEl.innerHTML = '<p>Carregando membros...</p>';
        modal.style.display = 'flex';

        const response = await fetch(`${BBR_API_BASE}/clubs/${cleanTag}`);
        if (!response.ok) throw new Error('Clube não encontrado');
        
        const clubData = await response.json();
        nameEl.innerText = clubData.name;
        tagEl.innerText = clubData.tag;
        const badgeEl = document.getElementById('modal-club-badge');
        if (badgeEl && clubData.badgeId) {
            badgeEl.src = 'https://cdn.brawlify.com/club-badges/regular/' + clubData.badgeId + '.png';
            badgeEl.style.display = 'block';
        } else if (badgeEl) {
            badgeEl.style.display = 'none';
        }
        listEl.innerHTML = '';

        if (clubData.members && clubData.members.length > 0) {
            clubData.members.forEach((member, index) => {
                const memberCard = document.createElement('div');
                memberCard.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(174,99,255,.18);';
                
                memberCard.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
                        <span style="min-width: 34px; color: #c9a4f1; font-weight: 700; font-size: 13px;">#${index + 1}</span>
                        <img src="https://cdn.brawlify.com/profile-icons/regular/${member.icon?.id || 28000000}.png" width="32" height="32" style="border-radius: 50%;">
                        <div style="min-width: 0;">
                         <strong></strong>
                        <div style="font-size: 12px; color: #aaa;">${member.tag || ''}</div>
                        </div>
                    </div>
                    <span style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; flex-shrink: 0; font-size: 14px;"><img src="imagens/icon_trophy.png" alt="Troféus" style="width: 18px; height: 18px; object-fit: contain;"> ${Number(member.trophies || 0).toLocaleString("pt-BR")}</span>
                `;
                const memberName = memberCard.querySelector('strong');
                if (memberName) memberName.replaceWith(createPlayerProfileLink(member));
                // Exibe apenas cargos de liderança, usando o role retornado pela API.
                const role = String(member.role || '').toLowerCase().replace(/[^a-z]/g, '');
                const roles = {
                    president: ['PRESIDENTE', 'president'],
                    vicepresident: ['VICE-PRESIDENTE', 'vice-president'],
                    senior: ['PERITO', 'senior']
                };
                if (roles[role]) {
                    const badge = document.createElement('span');
                    badge.className = 'club-role-badge club-role-' + roles[role][1];
                    badge.textContent = '★ ' + roles[role][0];
                    memberCard.querySelector('.player-profile-link')?.insertAdjacentElement('afterend', badge);
                }
                listEl.appendChild(memberCard);
            });
        } else {
            listEl.innerHTML = '<p>Nenhum membro encontrado.</p>';
        }
        listEl.appendChild(createClubHistoryBlock(cleanTag.toUpperCase()));

    } catch (error) {
        console.error('Erro ao buscar membros:', error);
        listEl.innerHTML = '<p style="color: #ff5555;">Erro ao carregar membros do clube.</p>';
    }
}

async function fetchClubData(tag) {
    try {
        const cleanTag = tag.replace('#', '');
        const res = await fetch(`${BBR_API_BASE}/clubs/${cleanTag}`);
        if (!res.ok) return null;

        const updatedAt = res.headers.get('X-BBR-Data-Updated');
        const updatedTime = updatedAt ? Date.parse(updatedAt) : NaN;
        const currentTime = trophyRankingUpdatedAt ? Date.parse(trophyRankingUpdatedAt) : NaN;
        if (Number.isFinite(updatedTime) && (!Number.isFinite(currentTime) || updatedTime < currentTime)) {
            trophyRankingUpdatedAt = updatedAt;
        }

        return await res.json();
    } catch (err) {
        return null;
    }
}

async function loadDashboardData() {
    trophyRankingUpdatedAt = null;
    const clubGrid = document.getElementById('club-grid');
    
    if (clubGrid) clubGrid.innerHTML = '<p class="subtext">Carregando clubes...</p>';

    const clubPromises = BBR_CLUBS.map(tag => fetchClubData(tag));
    const clubResults = await Promise.all(clubPromises);
    
    const validClubs = clubResults.filter(club => club !== null);

    if (clubGrid) {
        clubGrid.innerHTML = '';
        if (validClubs.length === 0) {
            clubGrid.innerHTML = '<p class="subtext">Aguardando chave de API ou liberação de IP para carregar os dados.</p>';
        }
    }

    const clubNames = [];
    const clubTrophies = [];
    let allMembers = [];

    validClubs.forEach(club => {
        clubNames.push(club.name);
        clubTrophies.push(club.trophies || 0);

        if (clubGrid) {
            const memberCount = club.members?.length ?? club.membersCount ?? 0;
            const availableSpots = Math.max(0, 30 - memberCount);
            const normalizedTag = String(club.tag || '').replace('#', '').toUpperCase();
            const clubInfo = normalizedTag === '882UJP9GR'
                ? { description: 'Clube focado no Ranqueado', requirement: 'Lendária 1+' }
                : normalizedTag === 'CQYU8RQP'
                    ? { description: 'Clube focado em troféus', requirement: '100 mil+ troféus' }
                    : normalizedTag === '2GLJJVJ9V'
                        ? { description: 'Clube casual, aberto a todos', requirement: 'Sem requisitos mínimos' }
                        : { description: 'Clube geral', requirement: '20 mil+ troféus' };
            const card = document.createElement('div');
            card.className = 'club-card club-card-centered';
            card.innerHTML = `
                <div class="club-card-heading">
                    <img src="https://cdn.brawlify.com/club-badges/regular/${club.badgeId || 16000000}.png"
                         alt="Badge ${club.name}"
                         style="width: 58px; height: 58px; object-fit: contain;"
                         onerror="this.src='https://cdn.brawlify.com/club-badges/regular/16000000.png'">
                    <div class="club-card-heading-text">
                        <h3 style="margin: 0;">${club.name}</h3>
                        <p class="subtext" style="margin: 5px 0 0; font-size: 0.78rem;"><span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(150, 100, 220, 0.18); color: #d9b9ff;">${clubInfo.requirement}</span></p>
                        <p class="club-card-trophies"><img src="imagens/icon_trophy.png" alt="" style="width: 16px; height: 16px; object-fit: contain;">${Number(club.trophies || 0).toLocaleString("pt-BR")} troféus</p>
                    </div>
                </div>
                <div class="club-card-stats">
                ${availableSpots > 0 ? `<p class="club-status club-status-open"><span class="club-status-dot"></span>${availableSpots} ${availableSpots === 1 ? "vaga disponível" : "vagas disponíveis"}</p>` : (memberCount >= 30 ? `<p class="club-status club-status-full"><span class="club-status-dot"></span>Clube cheio</p>` : "")}
                <button type="button" class="club-members-button" aria-label="Ver membros do clube ${club.name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><span>Ver Membros</span></button>
                </div>
            `;
            card.querySelector(".club-members-button")?.addEventListener("click", () => verMembrosDoClube(club.tag));
            clubGrid.appendChild(card);
        }

        if (club.members) {
            club.members.forEach(member => {
                clubMemberRoles.set(normalizePlayerTag(member.tag), member.role);
                
allMembers.push({
    name: member.name,
    tag: member.tag,
    role: member.role,
    trophies: member.trophies,
    clubName: club.name,
    iconId: member.icon?.id || 28000000
});

            });
        }
    });

    renderRanking(allMembers);
    const trophyUpdated = document.getElementById('ranking-updated');
    if (trophyUpdated) {
        if (trophyRankingUpdatedAt) {
            const date = new Date(trophyRankingUpdatedAt);
            trophyUpdated.textContent = 'Última atualização: ' + date.toLocaleString('pt-BR', {
                timeZone: 'America/Sao_Paulo'
            });
        } else {
            trophyUpdated.textContent = 'Horário de atualização indisponível.';
        }
    }
    renderHomeMemberSearch();
    renderHomeDashboard();
    if (rankedMembers.length) renderRankedRanking();
    if (clubNames.length > 0) {
        renderChart(clubNames, clubTrophies);
    }
}


/* ==========================================
   BBR - RANKING DE TROFÉUS
   TOP 3 + PESQUISA POR NICK
========================================== */

let rankingMembers = [];
/* ==========================================
   BUSCA DE MEMBROS NA PÁGINA INICIAL
   Usa a lista carregada dos sete clubes, sem novas chamadas por digitação.
========================================== */
let homeSearchMode = 'bbr';
function initHomeMemberSearch() {
    const input = document.getElementById('home-member-search-input');
    if (!input) return;
    input.addEventListener('input', renderHomeMemberSearch);
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && homeSearchMode === 'tag') openHomeTagSearch();
    });
    const bbrBtn = document.getElementById('home-search-mode-bbr');
    const tagBtn = document.getElementById('home-search-mode-tag');
    const submitBtn = document.getElementById('home-member-search-submit');
    function setMode(mode) {
        homeSearchMode = mode;
        if (bbrBtn) { bbrBtn.classList.toggle('is-active', mode === 'bbr'); bbrBtn.setAttribute('aria-selected', mode === 'bbr'); }
        if (tagBtn) { tagBtn.classList.toggle('is-active', mode === 'tag'); tagBtn.setAttribute('aria-selected', mode === 'tag'); }
        input.placeholder = mode === 'tag' ? 'Buscar jogador pela tag (ex.: #2JU9CUC)...' : 'Buscar membro pelo nick na BBR...';
        input.setAttribute('aria-label', mode === 'tag' ? 'Buscar jogador pela tag' : 'Buscar membro pelo nick');
        input.value = '';
        renderHomeMemberSearch();
        input.focus();
    }
    if (bbrBtn) bbrBtn.addEventListener('click', () => setMode('bbr'));
    if (tagBtn) tagBtn.addEventListener('click', () => setMode('tag'));
    if (submitBtn) submitBtn.addEventListener('click', () => {
        if (homeSearchMode === 'tag') { openHomeTagSearch(); return; }
        // Na BBR os resultados aparecem ao digitar: o botão abre o primeiro.
        const first = document.querySelector('#home-member-search-results .home-member-search-result');
        if (first) first.click();
        else input.focus();
    });
}

function cleanPlayerTag(value) {
    return String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0');
}

function openHomeTagSearch() {
    const input = document.getElementById('home-member-search-input');
    const tag = cleanPlayerTag(input ? input.value : '');
    if (tag.length >= 3 && typeof window.BBR_openPlayerProfile === 'function') {
        window.BBR_openPlayerProfile('#' + tag);
    }
}

function renderHomeMemberSearch() {
    const input = document.getElementById('home-member-search-input');
    const results = document.getElementById('home-member-search-results');
    if (!input || !results) return;

    results.replaceChildren();

    if (homeSearchMode === 'tag') {
        const tag = cleanPlayerTag(input.value);
        if (!tag) return;
        if (tag.length < 3 || !/^[0289PYLQGRJCUV]+$/.test(tag)) {
            const hint = document.createElement('p');
            hint.className = 'home-member-search-hint';
            hint.textContent = 'Digite uma tag válida de jogador.';
            results.appendChild(hint);
            return;
        }
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'home-member-search-result';
        const identity = document.createElement('span');
        identity.className = 'home-member-search-identity';
        const name = document.createElement('strong');
        name.className = 'home-member-search-player';
        name.textContent = 'Buscar jogador #' + tag;
        const club = document.createElement('span');
        club.textContent = 'Qualquer jogador, mesmo fora da BBR';
        identity.append(name, club);
        const arrow = document.createElement('span');
        arrow.className = 'home-member-search-arrow';
        arrow.textContent = '↗';
        row.append(identity, arrow);
        row.addEventListener('click', openHomeTagSearch);
        results.appendChild(row);
        return;
    }

    const term = rankingNormalize(input.value.trim());
    if (!term) return;

    const matches = rankingMembers
        .filter(player => rankingNormalize(player.name).includes(term))
        .slice(0, 8);

    if (!matches.length) {
        const empty = document.createElement('p');
        empty.className = 'home-member-search-hint';
        empty.textContent = 'Nenhum membro encontrado com esse nick.';
        results.appendChild(empty);
        return;
    }

    matches.forEach(player => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'home-member-search-result';
        row.setAttribute('role', 'option');
        const avatar = document.createElement('img');
        avatar.className = 'home-member-search-avatar';
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (player.iconId || 28000000) + '.png';
        avatar.alt = '';
        avatar.loading = 'lazy';

        const identity = document.createElement('span');
        identity.className = 'home-member-search-identity';
        const name = document.createElement('strong');
        name.className = 'home-member-search-player';
        name.textContent = player.name || 'Jogador';
        const club = document.createElement('span');
        club.textContent = player.clubName || 'Clube BBR';
        identity.append(name, club);

        const arrow = document.createElement('span');
        arrow.className = 'home-member-search-arrow';
        arrow.textContent = '↗';
        row.append(avatar, identity, arrow);
        row.addEventListener('click', () => {
            if (player.tag && typeof window.BBR_openPlayerProfile === 'function') {
                window.BBR_openPlayerProfile(player.tag);
            }
        });
        results.appendChild(row);
    });

    if (matches.length === 8) {
        const note = document.createElement('p');
        note.className = 'home-member-search-hint home-member-search-note';
        note.textContent = 'Mostrando os 8 primeiros resultados. Refine a busca para encontrar outro membro.';
        results.appendChild(note);
    }
}

const clubMemberRoles = new Map();
function createPlayerProfileLink(player, extraClass = '') {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'player-profile-link' + (extraClass ? ' ' + extraClass : '');
    link.textContent = player?.name || 'Jogador';
    link.title = 'Ver perfil de ' + (player?.name || 'jogador');
    link.setAttribute('aria-label', 'Ver perfil de ' + (player?.name || 'jogador'));
    link.addEventListener('click', () => {
        const tag = player?.tag;
        if (!tag) {
            console.warn('Tag indisponível para abrir o perfil do jogador.');
            return;
        }
        // Fecha a lista de membros antes de abrir o perfil, em qualquer dispositivo.
        const clubModal = document.getElementById('club-modal');
        if (clubModal) clubModal.style.display = 'none';
        if (typeof window.BBR_openPlayerProfile === 'function') {
            window.BBR_openPlayerProfile(tag);
        } else {
            console.error('O módulo de Perfil de Jogador ainda não está disponível.');
        }
    });
    return link;
}

function normalizePlayerTag(tag) {
    return String(tag || '').replace('#', '').toUpperCase();
}
const clubRoleLabels = {
    president: ['PRESIDENTE', 'president'],
    vicepresident: ['VICE-PRESIDENTE', 'vice-president'],
    senior: ['PERITO', 'senior']
};
function playerClubRole(player) {
    const role = String(player.role || clubMemberRoles.get(normalizePlayerTag(player.tag)) || '')
        .toLowerCase().replace(/[^a-z]/g, '');
    return clubRoleLabels[role] || null;
}
function appendPlayerBadges(container, player, options) {
    const role = options && options.hideRole ? null : playerClubRole(player);
    const badges = document.createElement('span');
    badges.className = 'ranking-badges';
    if (role) {
        badges.appendChild(rankingText('span', 'club-role-badge club-role-' + role[1], '★ ' + role[0]));
    }
    if (isRankedSponsor(player)) {
        badges.appendChild(rankingText('span', 'ranked-sponsor-badge', '★ PATROCINADOR'));
    }
    if (window.BBR_isRankedChampion && window.BBR_isRankedChampion(player.tag)) {
        badges.appendChild(rankingText('span', 'club-role-badge club-role-ranked-champion', '★ CAMPEÃO RANQUEADO'));
    }
    if (badges.childElementCount) container.appendChild(badges);
    return badges;
}


// Normaliza os nomes para facilitar a pesquisa
function rankingNormalize(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

// Cria elementos de texto com segurança
function rankingText(tag, className, value) {
    const el = document.createElement(tag);

    if (className) {
        el.className = className;
    }

    el.textContent = value;
    return el;
}

// Recebe os dados já carregados pela API
function renderRanking(members) {
    rankingMembers = [...members].sort(
        (a, b) => b.trophies - a.trophies
    );

    renderRankingView();
}

// Atualiza o pódio e a tabela
function renderRankingView() {
    const tbody = document.getElementById('ranking-tbody');
    const podium = document.getElementById('ranking-podium');
    const input = document.getElementById('ranking-search-input');

    if (!tbody) return;

    const term = rankingNormalize(input?.value.trim());

    tbody.replaceChildren();

    // Mostra o pódio apenas quando não há pesquisa
    if (podium) {
        podium.replaceChildren();
        podium.hidden = Boolean(term);
    }

    // TOP 3
    if (!term && podium) {
        rankingMembers.slice(0, 3).forEach((player, index) => {
            const card = document.createElement('div');

            card.className = 'podium-card ' + [
                'podium-gold',
                'podium-silver',
                'podium-bronze'
            ][index];

            card.append(
                rankingText('div', 'podium-place', [
                    '1º',
                    '2º',
                    '3º'
                ][index]),

Object.assign(document.createElement('img'), {
    src: `https://cdn.brawlify.com/profile-icons/regular/${player.iconId}.png`,
    alt: 'Ícone de perfil de ' + player.name,
    className: 'podium-avatar'
}),

                (() => {
                    const name = rankingText('div', 'podium-name', '');
                    name.appendChild(createPlayerProfileLink(player, 'podium-player-link'));
                    return name;
                })(),

                rankingText('div', 'podium-club', player.clubName),

               
(() => {
    const points = document.createElement('div');
    points.className = 'podium-trophies';

    const trophyIcon = document.createElement('img');
    trophyIcon.src = 'imagens/icon_trophy.png';
    trophyIcon.alt = 'Troféus';
    trophyIcon.style.cssText =
        'width:20px;height:20px;object-fit:contain;vertical-align:middle;margin-right:5px;';

    points.append(
        trophyIcon,
        document.createTextNode(
            Number(player.trophies).toLocaleString('pt-BR')
        )
    );

    return points;
})()

            );

            // Pódio compacto sem tag de cargo; Campeão/Patrocinador ficam,
            // na linha do nome, igual ao pódio do Ranqueado.
            const nameLine = card.querySelector('.podium-name');
            if (nameLine) {
                appendPlayerBadges(nameLine, player, { hideRole: true });
            }
            podium.appendChild(card);
        });
    }

    // Filtra sem perder a posição original
    const filtered = rankingMembers
        .map((player, index) => ({ player, index }))
        .filter(({ player, index }) =>
            (Boolean(term) || index >= 3) &&
            rankingNormalize(player.name).includes(term)
        );

    if (!filtered.length) {
        const tr = document.createElement('tr');
        const td = rankingText(
            'td',
            '',
            rankingMembers.length
                ? 'Nenhum jogador encontrado.'
                : 'Nenhum dado disponível no momento.'
        );

        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
    }

    // Monta a tabela completa
    filtered.forEach(({ player, index }) => {
        const tr = document.createElement('tr');

        const position = rankingText('td', 'member-position', '#' + (index + 1));

        const name = document.createElement('td');
        name.className = 'member-name-cell';

        const avatar = document.createElement('img');
        avatar.src = `https://cdn.brawlify.com/profile-icons/regular/${player.iconId}.png`;
        avatar.alt = 'Ícone de perfil de ' + player.name;
        avatar.className = 'ranking-avatar';

        const mainLine = document.createElement('div');
        mainLine.className = 'member-main-line';
        mainLine.append(avatar, createPlayerProfileLink(player, 'member-name-link'));

        // Mobile: nome do clube (só texto, como nos destaques da home) e a
        // cápsula de cargo logo depois, abaixo do nick. No desktop esta linha
        // fica oculta e valem a coluna Clube e a etiqueta de sempre.
        const clubLine = document.createElement('div');
        clubLine.className = 'member-club-line';
        clubLine.appendChild(
            rankingText('span', 'member-club-name', player.clubName || '')
        );
        const role = playerClubRole(player);
        if (role) {
            clubLine.appendChild(
                rankingText('span', 'club-role-badge member-club-role-badge club-role-' + role[1], '★ ' + role[0])
            );
        }

        name.append(mainLine, clubLine);
        const badges = appendPlayerBadges(name, player);
        if (badges && !badges.querySelector('.ranked-sponsor-badge, .club-role-ranked-champion')) {
            badges.classList.add('ranking-badges-role-only');
        }

        const club = document.createElement('td');
        club.className = 'member-club-cell';
        const clubIcon = document.createElement('img');
        clubIcon.src = 'imagens/club.png';
        clubIcon.alt = '';
        clubIcon.style.cssText =
            'width:20px;height:20px;vertical-align:middle;margin-right:6px;';
        club.append(
            clubIcon,
            document.createTextNode(player.clubName || '')
        );

        const trophies = document.createElement('td');
        trophies.className = 'member-trophies-cell';
        const trophyIcon = document.createElement('img');
        trophyIcon.src = 'imagens/icon_trophy.png';
        trophyIcon.alt = '';
        trophyIcon.style.cssText =
            'width:16px;height:16px;vertical-align:middle;margin-right:4px;';
        trophies.append(
            trophyIcon,
            document.createTextNode(
                Number(player.trophies).toLocaleString('pt-BR')
            )
        );

        tr.append(position, name, club, trophies);
        tbody.appendChild(tr);
    });
}

// Pesquisa instantânea enquanto digita
document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('ranking-search-input');

    if (input) {
        input.addEventListener('input', renderRankingView);
    }
});



// ==========================================
// BBR — RESUMO DA PÁGINA INICIAL
// ==========================================
function renderHomeTopList(containerId, players, scoreKey, scoreLabel) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.replaceChildren();
    if (!Array.isArray(players) || !players.length) {
        const empty = document.createElement('p');
        empty.className = 'home-loading';
        empty.textContent = 'Dados indisponíveis no momento.';
        container.appendChild(empty);
        return;
    }
    players.slice(0, 3).forEach((player, index) => {
        const row = document.createElement('div');
        row.className = 'home-top-row';
        const place = document.createElement('span');
        place.className = 'home-top-place home-place-' + (index + 1);
        place.textContent = ['1º', '2º', '3º'][index];
        const avatar = document.createElement('img');
        avatar.className = 'home-top-avatar';
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (player.iconId || player.icon?.id || 28000000) + '.png';
        avatar.alt = '';
        const identity = document.createElement('div');
        identity.className = 'home-top-identity';
        identity.appendChild(createPlayerProfileLink(player, 'home-player-link'));
        const detail = document.createElement('span');
        detail.className = 'home-top-detail';
        detail.textContent = player.clubName || '';
        identity.appendChild(detail);
        const score = document.createElement('strong');
        score.className = 'home-top-score' + (scoreKey === 'rankedElo' ? ' home-ranked-score' : scoreKey === 'trophies' ? ' home-trophy-score' : '');
        if (scoreKey === 'rankedElo') {
            const emblemInfo = getRankedEmblem({ rankedElo: Number(player[scoreKey] || 0) });
            if (emblemInfo) {
                const emblem = document.createElement('img');
                setRankedEmblemImage(emblem, emblemInfo);
                emblem.className = 'home-ranked-emblem';
                emblem.alt = '';
                score.appendChild(emblem);
            }
        } else if (scoreKey === 'trophies') {
            const trophy = document.createElement('img');
            trophy.src = 'imagens/icon_trophy.png';
            trophy.className = 'home-trophy-emblem';
            trophy.alt = '';
            score.appendChild(trophy);
        }
        score.appendChild(document.createTextNode(Number(player[scoreKey] || 0).toLocaleString('pt-BR')));
        score.title = scoreLabel;
        row.append(place, avatar, identity, score);
        container.appendChild(row);
    });
}

function renderHomeSkins(items, members) {
    const container = document.getElementById('home-skins-top');
    if (!container) return;
    const byTag = new Map(members.map(member => [normalizePlayerTag(member.tag), member]));
    const ranked = (Array.isArray(items) ? items : [])
        .map(item => ({ item, member: byTag.get(normalizePlayerTag(item.tag)) }))
        .filter(entry => entry.member && Number.isInteger(Number(entry.item.total)) && Number(entry.item.total) >= 0)
        .sort((a, b) => Number(b.item.total) - Number(a.item.total))
        .slice(0, 5);

    container.replaceChildren();
    if (!ranked.length) {
        const empty = document.createElement('p');
        empty.className = 'home-loading';
        empty.textContent = 'Estamos reunindo os totais de skins dos membros. O TOP 5 aparecerá conforme os dados forem atualizados.';
        container.appendChild(empty);
        return;
    }

    ranked.forEach(({ item, member }, index) => {
        const row = document.createElement('div');
        row.className = 'home-top-row home-skins-row';
        const place = document.createElement('span');
        place.className = 'home-top-place home-place-' + (index + 1);
        place.textContent = ['1º', '2º', '3º', '4º', '5º'][index];
        const avatar = document.createElement('img');
        avatar.className = 'home-top-avatar';
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (member.iconId || 28000000) + '.png';
        avatar.alt = '';
        const identity = document.createElement('div');
        identity.className = 'home-top-identity';
        identity.appendChild(createPlayerProfileLink(member, 'home-player-link'));
        const detail = document.createElement('span');
        detail.className = 'home-top-detail';
        detail.textContent = member.clubName || '';
        identity.appendChild(detail);
        const score = document.createElement('strong');
        score.className = 'home-top-score home-skins-score';
        score.textContent = Number(item.total).toLocaleString('pt-BR') + ' skins';
        row.append(place, avatar, identity, score);
        container.appendChild(row);
    });
}

let homeSkinsLoadInProgress = false;

async function loadHomeSkins(members) {
    const container = document.getElementById('home-skins-top');
    if (!container || !Array.isArray(members) || !members.length || homeSkinsLoadInProgress) return;
    homeSkinsLoadInProgress = true;
    const updatedLabel = document.getElementById('home-skins-updated');

    try {
        const response = await fetch('/api/skins/top', { cache: 'no-store' });
        if (!response.ok) throw new Error('Ranking de skins indisponível');
        const data = await response.json();
        if (!data.ok || !Array.isArray(data.items)) throw new Error('Resposta inválida');

        let latestItems = data.items;
        renderHomeSkins(latestItems, members);
        const saved = new Map(data.items.map(item => [normalizePlayerTag(item.tag), item]));
        const sevenDays = 7 * 24 * 60 * 60 * 1000;
        const candidates = members.filter(member => {
            const tag = normalizePlayerTag(member.tag);
            if (!tag) return false;
            const record = saved.get(tag);
            const timestamp = record ? Date.parse(record.updatedAt) : NaN;
            return !record || !Number.isFinite(timestamp) || Date.now() - timestamp > sevenDays;
        });

        // Atualiza somente um membro por hora, evitando uma rajada de consultas
        // ao provedor externo. A consulta é acionada pela visita à página inicial.
        if (candidates.length) {
            const hourSlot = Math.floor(Date.now() / 3600000);
            const nextMember = candidates[hourSlot % candidates.length];
            const tag = normalizePlayerTag(nextMember.tag);
            const refresh = await fetch('/api/skins?tag=' + encodeURIComponent(tag));
            if (refresh.ok) {
                const refreshed = await fetch('/api/skins/top', { cache: 'no-store' });
                if (refreshed.ok) {
                    const latest = await refreshed.json();
                    if (latest.ok && Array.isArray(latest.items)) {
                        latestItems = latest.items;
                        renderHomeSkins(latestItems, members);
                    }
                }
            }
        }

        if (updatedLabel) {
            const timestamps = latestItems
                .map(item => Date.parse(item.updatedAt))
                .filter(Number.isFinite);
            const updated = timestamps.length ? new Date(Math.max(...timestamps)) : null;
            updatedLabel.textContent = updated
                ? 'Última atualização: ' + updated.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
                : 'Última atualização indisponível.';
        }
    } catch (error) {
        console.error('Erro ao carregar TOP 5 de skins:', error);
        if (!container.children.length || container.querySelector('.home-loading, .home-skeleton')) {
            container.replaceChildren();
            const empty = document.createElement('p');
            empty.className = 'home-loading';
            empty.textContent = 'Não foi possível carregar os totais de skins agora.';
            container.appendChild(empty);
        }
        if (updatedLabel) updatedLabel.textContent = 'Os totais serão exibidos quando o banco estiver disponível.';
    } finally {
        homeSkinsLoadInProgress = false;
    }
}

let homeFameLoadInProgress = false;

function homeFameIconUrl(tier) {
    const normalized = String(tier || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const match = normalized.match(/^(GLOBAL|LUNAR|MARTIAN|SATURNIAN|SOLAR|METEORIC|ALIEN|STARR FORCE)(?:\s+FAME)?\s+(I{1,3}|[1-3])$/);
    if (!match) return null;
    const slugs = {
        GLOBAL: 'global', LUNAR: 'lunar', MARTIAN: 'martian',
        SATURNIAN: 'saturnian', SOLAR: 'solar', METEORIC: 'meteoric',
        ALIEN: 'alien', 'STARR FORCE': 'starr_force'
    };
    const levels = { I: '1', II: '2', III: '3' };
    return 'https://cdn.brawlytix.com/fame/' + slugs[match[1]] + (levels[match[2]] || match[2]) + '.webp';
}

function renderHomeFame(data, members) {
    const container = document.getElementById('home-fame-top');
    if (!container) return;
    const byTag = new Map((Array.isArray(members) ? members : []).map(member => [normalizePlayerTag(member.tag), member]));
    const ranked = (Array.isArray(data?.ranking) ? data.ranking : [])
        .map(item => ({ item, member: byTag.get(normalizePlayerTag(item.tag)) || item }))
        .filter(entry => Number.isFinite(Number(entry.item.fame)) && Number(entry.item.fame) >= 0)
        .sort((a, b) => Number(b.item.fame) - Number(a.item.fame))
        .slice(0, 5);

    container.replaceChildren();
    if (!ranked.length) {
        const empty = document.createElement('p');
        empty.className = 'home-loading';
        empty.textContent = 'O ranking de fama aparecerá assim que os dados dos clubes forem atualizados.';
        container.appendChild(empty);
        return;
    }

    ranked.forEach(({ item, member }, index) => {
        const row = document.createElement('div');
        row.className = 'home-top-row home-fame-row';
        const place = document.createElement('span');
        place.className = 'home-top-place home-place-' + (index + 1);
        place.textContent = ['1º', '2º', '3º', '4º', '5º'][index];
        const avatar = document.createElement('img');
        avatar.className = 'home-top-avatar';
        avatar.src = 'https://cdn.brawlify.com/profile-icons/regular/' + (member.iconId || item.iconId || 28000000) + '.png';
        avatar.alt = '';
        const identity = document.createElement('div');
        identity.className = 'home-top-identity';
        identity.appendChild(createPlayerProfileLink({ ...member, tag: item.tag, name: item.name || member.name }, 'home-player-link'));
        const detail = document.createElement('span');
        detail.className = 'home-top-detail';
        detail.textContent = item.clubName || member.clubName || '';
        identity.appendChild(detail);
        const scoreWrap = document.createElement('div');
        scoreWrap.className = 'home-fame-score-wrap';
        const score = document.createElement('strong');
        score.className = 'home-fame-score';
        const fameIcon = homeFameIconUrl(item.fameTier);
        if (fameIcon) {
            const emblem = document.createElement('img');
            emblem.className = 'home-fame-emblem';
            emblem.src = fameIcon;
            emblem.alt = '';
            emblem.loading = 'lazy';
            emblem.onerror = () => emblem.remove();
            score.appendChild(emblem);
        }
        const points = document.createElement('span');
        points.textContent = Number(item.fame).toLocaleString('pt-BR');
        score.appendChild(points);
        const tier = document.createElement('span');
        tier.className = 'home-fame-tier';
        tier.textContent = item.fameTier || 'Fama não identificada';
        scoreWrap.append(score, tier);
        row.append(place, avatar, identity, scoreWrap);
        container.appendChild(row);
    });
}

async function loadHomeFame() {
    const container = document.getElementById('home-fame-top');
    if (!container || homeFameLoadInProgress) return;
    homeFameLoadInProgress = true;
    const updatedLabel = document.getElementById('home-fame-updated');
    try {
        const response = await fetch(BBR_API_BASE + '/fame', { cache: 'no-store' });
        if (!response.ok) throw new Error('Ranking de fama indisponível');
        const data = await response.json();
        if (!Array.isArray(data.ranking)) throw new Error('Resposta inválida');
        renderHomeFame(data, rankingMembers);
        if (updatedLabel) {
            const updated = data.updatedAt ? new Date(data.updatedAt) : null;
            updatedLabel.textContent = updated && !Number.isNaN(updated.getTime())
                ? 'Última atualização: ' + updated.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
                : 'Última atualização indisponível.';
        }
    } catch (error) {
        console.error('Erro ao carregar TOP 5 de fama:', error);
        if (!container.children.length || container.querySelector('.home-loading, .home-skeleton')) {
            container.replaceChildren();
            const empty = document.createElement('p');
            empty.className = 'home-loading';
            empty.textContent = 'Não foi possível carregar o ranking de fama agora.';
            container.appendChild(empty);
        }
        if (updatedLabel) updatedLabel.textContent = 'O ranking será atualizado quando os dados estiverem disponíveis.';
    } finally {
        homeFameLoadInProgress = false;
    }
}

function renderHomeDashboard() {
    renderHomeTopList('home-trophy-top', rankingMembers, 'trophies', 'Troféus');
    renderHomeTopList('home-ranked-top', rankedMembers, 'rankedElo', 'Pontos ranqueados');
    loadHomeSkins(rankingMembers);
    loadHomeFame();
}

function renderChart(labels, data) {
    const canvas = document.getElementById('clubTrophiesChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (clubChart) clubChart.destroy();

    clubChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Total de Troféus',
                data: data,
                backgroundColor: 'rgba(157, 78, 221, 0.7)',
                borderColor: '#c77dff',
                borderWidth: 1,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { color: '#b8b8d1' },
                    grid: { color: 'rgba(199, 125, 255, 0.1)' }
                },
                x: {
                    ticks: { color: '#b8b8d1' },
                    grid: { color: 'rgba(199, 125, 255, 0.1)' }
                }
            },
            plugins: {
                legend: { labels: { color: '#ffffff' } }
            }
        }
    });
}

function initSearch() {
    const searchBtn = document.getElementById('search-btn');
    const input = document.getElementById('player-tag-input');

    if (!searchBtn || !input) return;

    searchBtn.addEventListener('click', async () => {
        const tag = input.value.trim().replace('#', '');
        if (!tag) return alert('Por favor, digite uma Tag válida.');

       try {
            const res = await fetch(`/api/players/${tag}`);
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || 'Erro ao buscar jogador');
            }

            renderPlayerDetails(data);
        } catch (err) {
            alert(err.message);
        }
    });
}

function renderPlayerDetails(player) {
    document.getElementById('player-details').classList.remove('hidden');
    const updateText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };
    updateText('p-name', player.name);
updateText('p-tag', player.tag);

const avatarImg = document.getElementById('player-avatar');
if (avatarImg && player.icon) {
    avatarImg.src = `https://cdn.brawlify.com/profile-icons/regular/${player.icon.id}.png`;
}

    updateText('p-club', player.club?.name || 'Sem Clube');
    updateText('p-trophies', player.trophies?.toLocaleString() || 0);
    updateText('p-highest', player.highestTrophies?.toLocaleString() || 0);
    updateText('p-3v3', player['3vs3Victories']?.toLocaleString() || 0);
    updateText('p-solo', player.soloVictories?.toLocaleString() || 0);
    updateText('p-duo', player.duoVictories?.toLocaleString() || 0);
    updateText('p-exp', player.expLevel || 0);

    updateText('p-brawlers-count', player.brawlers ? `${player.brawlers.length} / 80+` : '0');
    updateText('p-champ', player.isQualifiedFromChampionshipChallenge ? 'Sim' : 'Não');

    if (player.brawlers && player.brawlers.length > 0) {
        const sortedBrawlers = [...player.brawlers].sort((a, b) => b.trophies - a.trophies);
        
        const best = sortedBrawlers[0];
        const worst = sortedBrawlers[sortedBrawlers.length - 1];

        updateText('best-brawler-name', best.name);
        updateText('best-brawler-trophies', `${best.trophies} 🏆`);

        updateText('worst-brawler-name', worst.name);
        updateText('worst-brawler-trophies', `${worst.trophies} 🏆`);
    }
}

initSearch();

/* ==========================================
   BBR - RANKING RANQUEADO
   TOP 3 + PESQUISA POR NICK
========================================== */

let rankedMembers = [];

// Ícones de cada nível (I, II e III) do CDN público do Brawlify.
// Os IDs 58000000–58000021 cobrem Bronze I até Pro.
// Emblemas com I, II e III do repositório Brawlify/CDN.
// Calcula o ID usando os 22 patamares oficiais de pontuação ranqueada.
const RANKED_TIER_STARTS = [
    0, 250, 500, 750, 1000, 1250, 1500, 2000, 2500,
    3000, 3500, 4000, 4500, 5000, 5500,
    6000, 6750, 7500, 8250, 9250, 10250, 11250
];

function getRankedEmblem(player) {
    const elo = Number(player.rankedElo);
    let tierIndex = -1;

    // O valor da pontuação é o que diferencia os níveis dentro da mesma divisão.
    if (player.rankedElo !== null && player.rankedElo !== undefined &&
        player.rankedElo !== '' && Number.isFinite(elo) && elo >= 0) {
        for (let i = RANKED_TIER_STARTS.length - 1; i >= 0; i--) {
            if (elo >= RANKED_TIER_STARTS[i]) {
                tierIndex = i;
                break;
            }
        }
    }

    // Caso o ELO não esteja disponível, usa o ID retornado pela API.
    if (tierIndex < 0) {
        const rankId = Number(player.rankedRankId ?? player.rankedTierId);
        if (Number.isInteger(rankId) && rankId >= 58000000 && rankId <= 58000021) {
            tierIndex = rankId - 58000000;
        }
    }

    if (tierIndex < 0) return null;

    const id = 58000000 + tierIndex;
    const base = ['bronze', 'silver', 'gold', 'diamond', 'mythic',
        'legendary', 'masters', 'pro'][Math.min(7, Math.floor(tierIndex / 3))];

    return {
        // Usa o próprio repositório que contém os ícones enviados.
        src: 'https://raw.githubusercontent.com/Brawlify/CDN/master/ranked/tiered/' + id + '.png',
        cdn: 'https://cdn.brawlify.com/ranked/tiered/' + id + '.png',
        fallback: 'imagens/ranked-' + base + '.webp'
    };
}

function setRankedEmblemImage(image, emblemInfo) {
    image.src = emblemInfo.src;
    image.onerror = () => {
        image.onerror = () => {
            image.onerror = null;
            image.src = emblemInfo.fallback;
        };
        image.src = emblemInfo.cdn;
    };
}


function rankedSeasonPeak(player) {
    // Somente o maior valor da temporada atual; nunca usar recordes históricos.
    const value = player.highestSeasonRankedElo ?? player.rankedSeasonHighestElo ??
        player.seasonHighestRankedElo ?? player.highestRankedEloThisSeason;
    return value !== null && value !== undefined && value !== '' &&
        Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
}

function createRankedPoints(player, value, extraClass, label) {
    const element = document.createElement('div');
    element.className = 'ranked-score ' + extraClass;
    element.setAttribute('aria-label', label);
    if (value === null) {
        element.textContent = '—';
        element.title = 'Pontuação máxima da temporada indisponível na API';
        return element;
    }
    const emblemInfo = getRankedEmblem({rankedElo:value});
    if (emblemInfo) {
        const emblem = document.createElement('img');
        setRankedEmblemImage(emblem, emblemInfo);
        emblem.alt = '';
        emblem.className = extraClass.includes('podium') ? 'ranked-emblem-podium' : 'ranked-emblem-table';
        element.appendChild(emblem);
    }
    element.appendChild(document.createTextNode(value.toLocaleString('pt-BR')));
    return element;
}

async function loadRankedRanking() {
    const tbody = document.getElementById('ranked-tbody');
    const updated = document.getElementById('ranked-updated');

    if (!tbody) return;

    try {
        const response = await fetch(BBR_API_BASE + '/ranked');

        if (!response.ok) {
            throw new Error('Erro ao consultar a Ranqueada');
        }

        const data = await response.json();

        if (!Array.isArray(data.ranking)) {
            throw new Error('Dados inválidos');
        }

        rankedMembers = [...data.ranking].sort(
            (a, b) => b.rankedElo - a.rankedElo
        );

        renderRankedRanking();
        renderHomeDashboard();

        if (updated) {
            const date = new Date(data.updatedAt);
            const time = date.toLocaleString('pt-BR', {
                timeZone: 'America/Sao_Paulo'
            });

            updated.textContent =
                'Última atualização: ' + time +
                (data.complete ? '' : ' — Dados parciais');
        }

    } catch (error) {
        console.error('Erro no Ranking Ranqueado:', error);
        tbody.replaceChildren();

        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 3;
        td.textContent = 'Não foi possível carregar o ranking.';
        tr.appendChild(td);
        tbody.appendChild(tr);
    }
}

// Patrocinador da temporada: deixe vazio quando não houver patrocinador.
const RANKED_SPONSOR_TAG = '';

function isRankedSponsor(player) {
    return String(player.tag || '').replace('#', '').toUpperCase() ===
        RANKED_SPONSOR_TAG.replace('#', '').toUpperCase();
}


function renderRankedRanking() {
    const tbody = document.getElementById('ranked-tbody');
    const podium = document.getElementById('ranked-podium');
    const input = document.getElementById('ranked-search-input');

    if (!tbody) return;

    const term = rankingNormalize(input?.value.trim());

    tbody.replaceChildren();

    if (podium) {
        podium.replaceChildren();
        podium.hidden = Boolean(term);
    }

    // Pódio TOP 3
    if (!term && podium) {
        rankedMembers.slice(0, 3).forEach((player, index) => {
            const card = document.createElement('div');

            card.className = 'podium-card ' + [
                'podium-gold',
                'podium-silver',
                'podium-bronze'
            ][index];

            const avatar = document.createElement('img');
            avatar.src =
                `https://cdn.brawlify.com/profile-icons/regular/${player.iconId}.png`;
            avatar.alt = 'Ícone de ' + player.name;
            avatar.className = 'podium-avatar ranked-podium-avatar';


            card.append(
                rankingText('div', 'podium-place', [
                    '1º',
                    '2º',
                    '3º'
                ][index]),
                avatar,
                (() => {
                    const name = rankingText('div', 'podium-name', '');
                    name.appendChild(createPlayerProfileLink(player, 'podium-player-link'));
                    return name;
                })(),
                (() => {
                    // Pódio compacto: pontos atuais em destaque e, só quando
                    // maior, o recorde da temporada pequeno abaixo.
                    const details = document.createElement('div');
                    details.className = 'ranked-podium-compact';
                    const current = Number(player.rankedElo);
                    details.appendChild(
                        createRankedPoints(player, current, 'ranked-score-podium ranked-podium-current', 'Pontos atuais')
                    );
                    const peak = rankedSeasonPeak(player);
                    if (peak !== null && peak > current) {
                        details.appendChild(
                            rankingText('small', 'ranked-podium-record',
                                'recorde ' + peak.toLocaleString('pt-BR'))
                        );
                    }
                    return details;
                })()
            );

            if (isRankedSponsor(player)) card.classList.add('ranked-sponsor-podium');

            // Pódio compacto sem tag de cargo; Campeão/Patrocinador ficam.
            const nameLine = card.querySelector('.podium-name');
            if (nameLine) {
                appendPlayerBadges(nameLine, player, { hideRole: true });
            }
            podium.appendChild(card);
        });
    }

    // Pesquisa sem perder a posição original
    const filtered = rankedMembers
        .map((player, index) => ({ player, index }))
        .filter(({ player, index }) =>
            (Boolean(term) || index >= 3) &&
            rankingNormalize(player.name).includes(term)
        );

    if (!filtered.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');

        td.colSpan = 3;
        td.textContent = 'Nenhum jogador encontrado.';

        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
    }

    filtered.forEach(({ player, index }) => {
        const tr = document.createElement('tr');
        const sponsor = isRankedSponsor(player);
        if (sponsor) tr.classList.add('ranked-sponsor-row');

        const position = document.createElement('td');
        position.className = 'ranked-position-cell';
        position.appendChild(document.createTextNode('#' + (index + 1)));

        const name = document.createElement('td');

        const avatar = document.createElement('img');
        avatar.src =
            `https://cdn.brawlify.com/profile-icons/regular/${player.iconId}.png`;
        avatar.alt = 'Ícone de ' + player.name;
        avatar.className = 'ranking-avatar';

        name.append(
            avatar,
            createPlayerProfileLink(player)
        );

        appendPlayerBadges(name, player);


        // Coluna única de pontos, igual ao pódio compacto: atuais em
        // destaque e, só quando maior, o recorde pequeno abaixo.
        const pointsCell = document.createElement('td');
        pointsCell.className = 'ranked-points-cell';
        const pointsStack = document.createElement('div');
        pointsStack.className = 'ranked-table-compact';
        const currentPoints = Number(player.rankedElo);
        pointsStack.appendChild(
            createRankedPoints(player, currentPoints, 'ranked-score-table ranked-table-current', 'Pontos atuais')
        );
        const peakPoints = rankedSeasonPeak(player);
        if (peakPoints !== null && peakPoints > currentPoints) {
            pointsStack.appendChild(
                rankingText('small', 'ranked-table-record',
                    'recorde ' + peakPoints.toLocaleString('pt-BR'))
            );
        }
        pointsCell.appendChild(pointsStack);
        tr.append(position, name, pointsCell);
        tbody.appendChild(tr);
    });
}

// Pesquisa instantânea
document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('ranked-search-input');

    if (input) {
        input.addEventListener('input', renderRankedRanking);
    }
});


// Fim da temporada em 18/11/2026, 05:00 BRT (UTC-03:00).
const RANKED_SEASON_END = Date.parse('2026-11-18T05:00:00-03:00');
function updateRankedSeasonClock() {
    const clock = document.getElementById('ranked-season-clock');
    if (!clock) return;
    const remaining = Math.max(0, RANKED_SEASON_END - Date.now());
    const totalSeconds = Math.floor(remaining / 1000);
    const values = {
        days: Math.floor(totalSeconds / 86400),
        hours: Math.floor(totalSeconds % 86400 / 3600),
        minutes: Math.floor(totalSeconds % 3600 / 60),
        seconds: totalSeconds % 60
    };
    for (const [key, value] of Object.entries(values)) {
        const element = document.getElementById('ranked-clock-' + key);
        if (element) element.textContent = String(value).padStart(2, '0');
    }
    const status = document.getElementById('ranked-clock-status');
    if (status && remaining === 0) status.textContent = 'Temporada encerrada';
}
document.addEventListener('DOMContentLoaded', () => {
    updateRankedSeasonClock();
    setInterval(updateRankedSeasonClock, 1000);
});

/* Aniversariantes do dia na home (só aparece quando há alguém). */
(function loadHomeBirthdays(){
    const card=document.getElementById('home-birthdays');
    const list=document.getElementById('home-birthdays-list');
    if(!card||!list)return;
    fetch('/api/contas/profile?today=1',{cache:'no-store'})
        .then(r=>r.ok?r.json():null)
        .then(data=>{
            let people=(data&&data.birthdays)||[];
            // Prévia usa banco de teste vazio: mostra um exemplo só no pages.dev.
            if(!people.length&&location.hostname.endsWith('.pages.dev'))people=[{name:'BBR | Binho²',tag:'9CGPJ0C0C'}];
            if(!people.length)return;
            list.innerHTML='';
            for(const person of people){
                const tag=String(person.tag||'').replace(/^#/,'');
                const link=document.createElement('a');
                link.className='home-birthday-person';
                link.href='/player/'+encodeURIComponent(tag);
                const img=document.createElement('img');
                img.className='home-birthday-icon';
                img.alt='';
                img.src='https://cdn.brawlify.com/profile-icons/regular/28000000.png';
                fetch(BBR_API_BASE+'/players/'+encodeURIComponent(tag))
                    .then(r=>r.ok?r.json():null)
                    .then(player=>{if(player&&player.icon&&player.icon.id)img.src='https://cdn.brawlify.com/profile-icons/regular/'+player.icon.id+'.png';})
                    .catch(()=>{});
                link.appendChild(img);
                link.appendChild(document.createTextNode(person.name||'Membro BBR'));
                list.appendChild(link);
            }
            const confetti=document.createElement('div');
            confetti.className='home-birthday-confetti';
            confetti.setAttribute('aria-hidden','true');
            const colors=['#ffd166','#ff7bac','#4ade80','#60a5fa','#c084fc','#ffffff'];
            for(let i=0;i<45;i++){
                const piece=document.createElement('span');
                piece.style.left=(Math.random()*100)+'%';
                piece.style.background=colors[i%colors.length];
                piece.style.animationDuration=(2.6+Math.random()*2.4)+'s';
                piece.style.animationDelay=(-Math.random()*4)+'s';
                if(i%3===0)piece.style.borderRadius='50%';
                confetti.appendChild(piece);
            }
            card.prepend(confetti);
            card.hidden=false;
        })
        .catch(()=>{});
})();

/* Cronômetro da temporada ranqueada — automático pela regra do calendário.
   Regra: a temporada termina na 3ª quarta-feira do mês às 05:00
   (America/Sao_Paulo) e a próxima começa na 3ª quinta-feira às 05:00,
   ou seja, 24h de intervalo. Ex.: fim 16/12/2026, início 17/12/2026;
   fim 20/01/2027, início 21/01/2027. Se a Supercell mudar o calendário,
   é só ajustar esta regra (dia da semana / semana do mês / hora). */
(function () {
  var TZ = 'America/Sao_Paulo';
  var HOUR = 5; // hora da virada em America/Sao_Paulo
  var END_WEEKDAY = 3; // quarta-feira (0 = domingo)
  var WEEK_OF_MONTH = 3; // 3ª quarta-feira do mês
  var week = 7 * 24 * 60 * 60 * 1000;

  function pad(n) { return String(n).padStart(2, '0'); }

  // Partes da data/hora de um instante no fuso de São Paulo,
  // independente do fuso do aparelho do visitante.
  function partsInTZ(date) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    var out = {};
    fmt.formatToParts(date).forEach(function (p) {
      if (p.type !== 'literal') out[p.type] = Number(p.value);
    });
    return out;
  }

  // Deslocamento do fuso (ms) num dado instante.
  function tzOffsetMs(date) {
    var p = partsInTZ(date);
    var asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return asUTC - Math.floor(date.getTime() / 1000) * 1000;
  }

  // Instante UTC correspondente a uma hora de parede em São Paulo.
  function zonedToUtc(year, month, day, hour) {
    var guess = Date.UTC(year, month - 1, day, hour, 0, 0);
    var offset = tzOffsetMs(new Date(guess));
    var utc = guess - offset;
    var offset2 = tzOffsetMs(new Date(utc));
    if (offset2 !== offset) utc = guess - offset2;
    return utc;
  }

  // Dia do mês da n-ésima ocorrência de um dia da semana (ex.: 3ª quarta).
  function nthWeekdayDay(year, month, weekday, n) {
    var firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - firstDow + 7) % 7) + (n - 1) * 7;
  }

  // Fim e início (24h depois) da virada de um mês.
  function eventsForMonth(year, month) {
    var endDay = nthWeekdayDay(year, month, END_WEEKDAY, WEEK_OF_MONTH);
    var startDay = endDay + 1; // 3ª quinta-feira, sempre no mesmo mês
    return {
      end: zonedToUtc(year, month, endDay, HOUR),
      start: zonedToUtc(year, month, startDay, HOUR),
      startDay: startDay,
      startMonth: month
    };
  }

  function addMonths(year, month, delta) {
    var total = year * 12 + (month - 1) + delta;
    return { year: Math.floor(total / 12), month: (total % 12) + 1 };
  }

  // Estado do cronômetro num instante: 'season' (contando pro fim) ou
  // 'gap' (24h de intervalo, contando pra nova temporada).
  function stateAt(now) {
    var p = partsInTZ(new Date(now));
    var candidates = [-1, 0, 1, 2].map(function (delta) {
      var ym = addMonths(p.year, p.month, delta);
      return eventsForMonth(ym.year, ym.month);
    });
    for (var i = 0; i < candidates.length; i++) {
      var ev = candidates[i];
      if (now >= ev.end && now < ev.start) {
        return { phase: 'gap', end: ev.end, start: ev.start, startDay: ev.startDay, startMonth: ev.startMonth };
      }
    }
    var nextEnd = null;
    candidates.forEach(function (ev) {
      if (ev.end > now && (nextEnd === null || ev.end < nextEnd)) nextEnd = ev.end;
    });
    return { phase: 'season', end: nextEnd };
  }

  // Simulação de data só na prévia (*.pages.dev), para conferir os estados:
  // /ranqueado?simular-temporada=2027-01-20T12:00:00-03:00
  var simOffset = 0;
  try {
    if (/(^|\.)pages\.dev$/.test(location.hostname)) {
      var sim = new URLSearchParams(location.search).get('simular-temporada');
      if (sim) {
        var simTime = new Date(sim).getTime();
        if (!isNaN(simTime)) simOffset = simTime - Date.now();
      }
    }
  } catch (e) { /* sem simulação */ }

  function fmt(diff) {
    var d = Math.floor(diff / 86400000);
    var h = Math.floor(diff % 86400000 / 3600000);
    var m = Math.floor(diff % 3600000 / 60000);
    var s = Math.floor(diff % 60000 / 1000);
    return (d > 0 ? d + 'd ' : '') + pad(h) + 'h ' + pad(m) + 'm ' + pad(s) + 's';
  }

  function tick() {
    var label = document.getElementById('ranked-season-label');
    var el = document.getElementById('ranked-season-countdown');
    var caption = document.getElementById('ranked-season-caption');
    if (!label || !el || !caption) return;
    var now = Date.now() + simOffset;
    var state = stateAt(now);
    if (state.phase === 'gap') {
      label.textContent = 'Temporada encerrada!';
      el.textContent = fmt(state.start - now);
      caption.textContent = 'Uma nova temporada começa em ' + pad(state.startDay) + '/' + pad(state.startMonth) + ' às 05h';
    } else {
      label.textContent = 'Fim da temporada';
      el.textContent = fmt(state.end - now);
      caption.textContent = '';
    }
  }

  // Exposto para testes/conferência da regra no console.
  window.BBR_rankedSeason = { eventsForMonth: eventsForMonth, stateAt: stateAt };

  tick();
  setInterval(tick, 1000);
})();
