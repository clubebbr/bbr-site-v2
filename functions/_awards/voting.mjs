import { verifyTurnstile } from './turnstile.mjs';

// ===== Janela de votação (editar aqui) =====
// Abertura: 13/12/2026 às 20h (America/Sao_Paulo). Antes disso, a
// produção mostra só o cronômetro e o backend rejeita votos. Na prévia
// (*.pages.dev) o formulário fica acessível para teste, gravando no
// banco de teste separado.
export const VOTING_START_ISO = '2026-12-13T20:00:00-03:00';
export const VOTING_END_ISO = '2026-12-26T03:00:00Z'; // 25/12/2026 23:59 -03
const MAX_VOTES_PER_IP = 3;
const COOKIE_NAME = 'bbr_awards_vote_2026';

// Categorias e opções — manter em sincronia com awards/index.html.
// Perfil Mais Bonito: 17 indicados com imagem e link de perfil no front.
export const VOTING_CATEGORIES = [
 {
  "section": "bbr",
  "id": "membro_mais_legal",
  "title": "⭐ Membro Mais Legal",
  "desc": "Quem torna a convivência mais leve e acolhedora",
  "required": false,
  "type": "radio",
  "options": [
   "BBR | Adriss 🌠",
   "BBR | Del Grayy🍒",
   "BBR | Emy",
   "BBR | Felps (Felipe)",
   "BBR | Firmininhoツ (Firmino)",
   "BBR | Helo (Heloisa)",
   "BBR | Jeferbr🦎",
   "BBR | K1LL3R ☠️",
   "BBR | LandonXPz",
   "BBR | Leozin",
   "BBR | ŁØÐƵin (Robson)",
   "BBR | Raposa (Bel)",
   "BBR | RคyColdV8🐉 (Gabriel)",
   "BBR | RodBoy 🫶🏽 (Rodrigo)",
   "BBR | 𝗦𝗮𝗹fado",
   "BBR | Sr Butão",
   "0987",
   "sr. banana"
  ]
 },
 {
  "section": "bbr",
  "id": "melhor_membro",
  "title": "⭐ Melhor Membro",
  "desc": "Quem mais ajuda, participa e representa a BBR",
  "required": false,
  "type": "radio",
  "options": [
   "BBR | Del Grayy🍒",
   "BBR | Emy",
   "BBR | Felps (Felipe)",
   "BBR | Firmininhoツ (Firmino)",
   "BBR | Jeferbr🦎",
   "BBR | K1LL3R ☠️",
   "BBR | LandonXPz",
   "BBR | ŁØÐƵin (Robson)",
   "BBR | MIÓ DOS MIÓ",
   "BBR | Raposa (Bel)",
   "BBR | Renan 🐉",
   "BBR | THÏX💯 (Thiago)",
   "0987",
   "Mike Mentzer🐐 (Kaio)",
   "NoSkill",
   "sr. banana"
  ]
 },
 {
  "section": "bbr",
  "id": "melhor_jogador_ranqueado",
  "title": "⭐ Melhor Jogador Ranqueado",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "BBR | Blackout〆",
   "BBR | CHY₱3RØN",
   "BBR | Felps",
   "BBR | Jeferbr🦎",
   "BBR | Ligeiro",
   "BBR | ŁØÐƵin",
   "BBR | Renan 🐉",
   "BBR | XxRenanxX",
   "Mike Mentzer🐐",
   "murisu desu!",
   "NoSkill",
   "Rapha",
   "Rzyyy",
   "Sae Itoshi 🇯🇵",
   "sr. banana"
  ]
 },
 {
  "section": "bbr",
  "id": "adm_mais_legal",
  "title": "⭐ Adm Mais Legal",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "BBR | AMBULÂNCIA (Welliton)",
   "BBR | Berg (Bernardo)",
   "BBR | Cuscuz 🌽 (Mistha)",
   "BBR | Daniel🇧🇷",
   "BBR | Del Grayy🍒",
   "BBR | Emy",
   "BBR | Felps (Felipe)",
   "BBR | Firmininhoツ (Firmino)",
   "BBR | Helo thv (Heloisa)",
   "BBR | Jeferbr🦎",
   "BBR | JPジ💜 (João Pedro)",
   "BBR | júlia🔆",
   "BBR | LandonXPz",
   "BBR | Leozin",
   "BBR | Ligeiro",
   "BBR | ŁØÐƵin (Robson)",
   "BBR | rafixs (Fael)",
   "BBR | Raposa (Bel)",
   "BBR | Renan 🐉",
   "BBR | Rodboy🫶 (Rodrigo)",
   "BBR | SHADØW (Luan)",
   "BBR | Sírius☀️",
   "BBR | Thiago 🔥",
   "BBR | Vilani",
   "NoSkill (João)",
   "sr. banana"
  ]
 },
 {
  "section": "bbr",
  "id": "perfil_mais_bonito",
  "title": "⭐ Perfil Mais Bonito",
  "desc": "Toque no perfil para votar — ou visite o perfil antes de escolher",
  "required": false,
  "type": "perfil",
  "options": [
   "BBR | Alves",
   "BBR | Blackout〆",
   "BBR | Cuscuz 🌽",
   "BBR | Del Grayy🍒",
   "BBR | Emy",
   "BBR | Felps",
   "BBR | Helo thv",
   "BBR | Jeferbr🦎",
   "BBR | KOU☆",
   "BBR | LandonXPz",
   "BBR | Leozin",
   "BBR | ŁØÐƵin",
   "BBR | Raposa",
   "BBR | SHADØW",
   "BBR | Sr. Butão",
   "BBR | THÏX💯",
   "sr. banana"
  ]
 },
 {
  "section": "bbr",
  "id": "melhor_clube",
  "title": "⭐ Melhor Clube BBR",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "BBR | Elite",
   "BBR | ESPORTS",
   "BBR 1",
   "BBR 2",
   "BBR 3",
   "BBR 4",
   "BBR 5"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_brawler",
  "title": "⭐ Melhor Brawler 2026",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "Glowy",
   "Sirius",
   "Najia",
   "Damian",
   "Starr Nova",
   "Bolt",
   "Nori",
   "Wendy",
   "Cosmo",
   "Vince",
   "Sapos Voltaicos",
   "Rey e Ruby"
  ]
 },
 {
  "section": "bs",
  "id": "skin_mitica",
  "title": "⭐ Melhor Skin Mítica 2026",
  "desc": "Toque na skin para votar",
  "required": false,
  "type": "skin-mitica",
  "options": [
   "1. Brock Mandachuva",
   "2. Squeak Poção do Amor",
   "3. Pierce Caçador de Vampiros",
   "4. Pierce Invocado",
   "5. Pierce Tudo ou Nada",
   "6. 8-BIT Canópico",
   "7. Doug Faraônico",
   "8. Frank Feérico",
   "9. Maisie Dracônica",
   "10. YWOLG",
   "11. Nita Bruce",
   "12. Juju Patrulha Starr",
   "13. Finx Rei do Vácuo",
   "14. Wattson Marca-pontos",
   "15. Otis Quarterback",
   "16. Meeple Árbitro",
   "17. Tomura Shigaraki: Gus",
   "18. Bakugo: Edgar",
   "19. Tickoyaki",
   "20. Berry Marcial",
   "21. Tecnotara",
   "22. Kenji Veterano",
   "23. Sprout Energizado",
   "24. Moe Turbinado",
   "25. Najia Fanfarrista",
   "26. Ollie Acadêmico",
   "27. Darryl da Reciclagem",
   "28. Dra. Bellenstein",
   "29. Criatura da Bellenstein",
   "30. Chuck Chamas de Aço",
   "31. Alli Caça-ossos",
   "32. Lily Rainha Crepuscular",
   "33. Eve Luar",
   "34. Buzz Infiltrado",
   "35. Barley Caixa Dois",
   "36. Emz Dias Urbanos",
   "37. Emz Noites Urbanas",
   "38. Bolt Bola de Neve",
   "39. Pam Festas Brawl",
   "40. Jessie Elfa dos Brinquedos",
   "41. Penny Barco a Vapor"
  ]
 },
 {
  "section": "bs",
  "id": "skin_lendaria",
  "title": "⭐ Melhor Skin Lendária 2026",
  "desc": "Toque na skin para votar",
  "required": false,
  "type": "skin-lendaria",
  "options": [
   "1. Kaze Steampunk",
   "2. Shade Urso do Brawlentine",
   "3. Larry e Lawrie Gênios",
   "4. DraGrom",
   "5. Amber Patrulha Starr",
   "6. Amber Rainha do Vácuo",
   "7. Lou Superatacante",
   "8. All Might: Al Primo",
   "9. Shelly Cibernética",
   "10. Gray Vendaval",
   "11. Mandy Acadêmica",
   "12. Damian Terrornauta",
   "13. Kit Retrô",
   "14. Pierce Infiltrado",
   "15. Mortis Cartoon",
   "16. Starr Nova Biscoito de Gengibre"
  ]
 },
 {
  "section": "bs",
  "id": "skin_pro",
  "title": "⭐ Melhor Skin PRO 2026",
  "desc": "Toque na skin para votar",
  "required": false,
  "type": "skin-pro",
  "options": [
   "1. Corvo Dracônico",
   "2. Corvo Dracônico IV",
   "3. Corvo Cospe-Fogo",
   "4. Corvo Dragão Fantasma",
   "5. Corvo Forja-Cinzas",
   "6. Brock Cibernético",
   "7. Brock Cibernético IV",
   "8. Brock Cyberpunk",
   "9. Brock Corrompido",
   "10. Brock Cybercaos",
   "11. Bibi Estudante",
   "12. Bibi Patrulha Starr",
   "13. Bibi Nova",
   "14. Bibi Buraco Negro",
   "15. Bibi Luminosa"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_modo",
  "title": "⭐ Melhor Modo de Jogo",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "Combate Culinário",
   "Combate Repaginado",
   "Contraluz",
   "Derrube a Torre",
   "Esconde-Esconde",
   "Megabola",
   "Megacombate",
   "Reparo Robótico",
   "Troca-Brawler"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_atualizacao",
  "title": "⭐ Melhor Atualização 2026",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "Fevereiro: Reformulação do Sistema de troféus + Prestígio",
   "Abril: Reformulação da Loja + Colaboração com My Hero Academia",
   "Junho: Nanossorteios e Nanopoderes + Sorteios vitaminados + Derrube a Torre",
   "Setembro: Parceria Duolingo + Bala ao Brawler + Brawl-O-Ween",
   "Novembro: Reformulação do Ranqueado + Reações e Sprays Reformulados + Megacombate + Brawlidays"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_brawl_pass",
  "title": "⭐ Melhor Brawl Pass 2026",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "Janeiro - Steampunk",
   "Fevereiro - Brawlentine's",
   "Março - Areias do Tempo",
   "Abril - Fadas e Dragões",
   "Maio - Patrulha Starr",
   "Junho - Craques do Brawl",
   "Julho - NanoNoodles",
   "Agosto - Ventópole",
   "Setembro - Academia Real",
   "Outubro - Brawl-O-Ween",
   "Novembro - Brawl Vice",
   "Dezembro - Festas Brawl"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_evento",
  "title": "⭐ Melhor Evento Comunitário",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "#RandomBS — Janeiro",
   "#Brawlentines — Fevereiro",
   "#KeepBrawlAlive — Abril",
   "#FormulaBrawl — Junho",
   "Copa Starr da Adidas — Junho/Julho",
   "#PyramidQuest — Julho",
   "Brawl Stars x Duolingo — Setembro",
   "#FindGuS: Encontre o Gus — Outubro",
   "#CreatorCoffins: Caixões dos Criadores — Outubro"
  ]
 },
 {
  "section": "bs",
  "id": "melhor_super_creator",
  "title": "⭐ Melhor Super Creator",
  "desc": "",
  "required": false,
  "type": "radio",
  "options": [
   "+Igu",
   "Bruno Clash",
   "ClashDicas",
   "Gaebe",
   "KING JOE",
   "Nery",
   "Pausa Nerd",
   "PitBullFera",
   "Power Couple",
   "ProthaGame",
   "Tio Gus",
   "United Sz",
   "Vinhô",
   "VTzim"
  ]
 },
 {
  "section": "bs",
  "id": "avaliacao_brawl_stars",
  "title": "⭐ Avalie sua experiência geral com Brawl Stars em 2026",
  "desc": "1 = muito ruim | 5 = excelente",
  "required": false,
  "type": "scale",
  "options": [
   "1",
   "2",
   "3",
   "4",
   "5"
  ]
 },
 {
  "section": "bs",
  "id": "avaliacao_bbr",
  "title": "⭐ Avalie sua experiência geral com a BBR em 2026",
  "desc": "1 = muito ruim | 5 = excelente",
  "required": false,
  "type": "scale",
  "options": [
   "1",
   "2",
   "3",
   "4",
   "5"
  ]
 }
];

const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply = (status,data,extra={}) => new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,'0')).join('');
}
function cookieValue(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

export async function vote(request, env) {
  const url = new URL(request.url);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const now = Date.now();
  if (!isPreview) {
    const start = VOTING_START_ISO ? Date.parse(VOTING_START_ISO) : NaN;
    if (!Number.isFinite(start) || now < start) return reply(403, {error:'A votação ainda não começou.'});
    if (now >= Date.parse(VOTING_END_ISO)) return reply(403, {error:'A votação foi encerrada.'});
  }
  if (!env.AWARDS_DB) return reply(503, {error:'Formulário indisponível.'});
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(415, {error:'Formato inválido.'});
  const origin = request.headers.get('Origin');
  if (origin) {
    try { if (new URL(origin).host !== url.host) return reply(403, {error:'Origem inválida.'}); }
    catch { return reply(403, {error:'Origem inválida.'}); }
  }
  let body;
  try { body = await request.json(); } catch { return reply(400, {error:'Dados inválidos.'}); }
  const votes = body?.votes;
  if (!votes || typeof votes !== 'object' || Array.isArray(votes)) return reply(400, {error:'Confira seus votos.'});
  const byId = new Map(VOTING_CATEGORIES.map(c => [c.id, c]));
  const entries = Object.entries(votes);
  for (const [id, choice] of entries) {
    const cat = byId.get(id);
    if (!cat || typeof choice !== 'string' || !cat.options.includes(choice)) return reply(400, {error:'Confira seus votos.'});
  }
  if (!entries.length) return reply(400, {error:'Vote em pelo menos uma categoria para enviar.'});
  // Turnstile anti-robô. Na prévia o widget pode não carregar fora do
  // domínio oficial; lá o token é opcional (banco de teste separado).
  const secret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if (!isPreview || body.turnstileToken) {
    if (typeof secret !== 'string' || !secret.trim()) return reply(503, {error:'Verificação de segurança indisponível.'});
    const ok = await verifyTurnstile(body.turnstileToken, secret, request, {action:'awards_vote', allowPreview:isPreview});
    if (!ok && !isPreview) return reply(403, {error:'Não foi possível verificar o acesso. Atualize a página e tente novamente.'});
  }
  const db = env.AWARDS_DB;
  try {
    await db.prepare(`CREATE TABLE IF NOT EXISTS awards_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id TEXT NOT NULL,
      category TEXT NOT NULL,
      choice TEXT NOT NULL,
      ip_hash TEXT NOT NULL,
      cookie_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_awards_votes_ip ON awards_votes(ip_hash)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_awards_votes_cookie ON awards_votes(cookie_hash)').run();

    const salt = typeof env.AWARDS_ADMIN_SECRET === 'string' ? env.AWARDS_ADMIN_SECRET : 'bbr-awards';
    const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    const ipHash = await sha256(salt + ':ip:' + ip);
    let token = cookieValue(request, COOKIE_NAME);
    if (token) {
      const existing = await db.prepare('SELECT COUNT(*) AS total FROM awards_votes WHERE cookie_hash = ?')
        .bind(await sha256(salt + ':cookie:' + token)).first();
      if (existing?.total > 0) return reply(409, {error:'Você já votou. Obrigado por participar!'});
    } else {
      token = crypto.randomUUID() + crypto.randomUUID();
    }
    const ipCount = await db.prepare('SELECT COUNT(DISTINCT submission_id) AS total FROM awards_votes WHERE ip_hash = ?')
      .bind(ipHash).first();
    if ((ipCount?.total || 0) >= MAX_VOTES_PER_IP) return reply(429, {error:'Limite de votos desta rede atingido.'});

    const cookieHash = await sha256(salt + ':cookie:' + token);
    const submissionId = crypto.randomUUID();
    const statements = entries.map(([category, choice]) =>
      db.prepare('INSERT INTO awards_votes (submission_id, category, choice, ip_hash, cookie_hash) VALUES (?, ?, ?, ?, ?)')
        .bind(submissionId, category, choice, ipHash, cookieHash));
    await db.batch(statements);
    const maxAge = Math.max(3600, Math.floor((Date.parse(VOTING_END_ISO) - now) / 1000) + 86400);
    return reply(201, {ok:true}, {'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`});
  } catch {
    return reply(503, {error:'Não foi possível salvar seu voto. Tente novamente.'});
  }
}

// ===== Sorteio (inscrição separada, só após votar) =====
// A inscrição fica em tabela própria, sem nenhuma referência ao voto:
// o voto continua anônimo. Uma inscrição por tag.
const MAX_RAFFLE_PER_IP = 3;
const RAFFLE_DONE_COOKIE = 'bbr_awards_raffle_done_2026';
// Cookie separado só para lembrar, neste navegador, que o sorteio já foi
// concluído ('1') ou dispensado ('skip') — sem ligação com o voto nem com
// a inscrição. Permite reexibir o formulário do sorteio para quem votou,
// saiu da página (ex.: buscar a tag no jogo) e voltou depois.
function raffleDoneCookie(value) {
  const maxAge = Math.max(3600, Math.floor((Date.parse(VOTING_END_ISO) - Date.now()) / 1000) + 86400);
  return `${RAFFLE_DONE_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
export function raffleStatus(request) {
  const done = cookieValue(request, RAFFLE_DONE_COOKIE);
  return reply(200, {
    voted: Boolean(cookieValue(request, COOKIE_NAME)),
    raffleDone: done === '1' || done === 'skip',
    raffleState: done === '1' ? 'done' : (done === 'skip' ? 'skip' : ''),
  });
}
export function raffleDismiss(request) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin) {
    try { if (new URL(origin).host !== url.host) return reply(403, {error:'Origem inválida.'}); }
    catch { return reply(403, {error:'Origem inválida.'}); }
  }
  if (!cookieValue(request, COOKIE_NAME)) return reply(403, {error:'Envie seu voto antes de se inscrever no sorteio.'});
  return reply(200, {ok:true}, {'Set-Cookie': raffleDoneCookie('skip')});
}
export function normalizeTag(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, '').toUpperCase().replace(/O/g, '0');
}
export async function raffle(request, env) {
  const url = new URL(request.url);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const now = Date.now();
  if (!isPreview) {
    const start = VOTING_START_ISO ? Date.parse(VOTING_START_ISO) : NaN;
    if (!Number.isFinite(start) || now < start) return reply(403, {error:'A votação ainda não começou.'});
    if (now >= Date.parse(VOTING_END_ISO)) return reply(403, {error:'A votação foi encerrada.'});
  }
  if (!env.AWARDS_DB) return reply(503, {error:'Formulário indisponível.'});
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(415, {error:'Formato inválido.'});
  const origin = request.headers.get('Origin');
  if (origin) {
    try { if (new URL(origin).host !== url.host) return reply(403, {error:'Origem inválida.'}); }
    catch { return reply(403, {error:'Origem inválida.'}); }
  }
  // Só quem acabou de votar neste navegador pode se inscrever: o cookie
  // do voto precisa existir. Ele não é gravado na inscrição (sem ligação
  // com o voto), só comprova que a pessoa passou pela tela de sucesso.
  if (!cookieValue(request, COOKIE_NAME)) return reply(403, {error:'Envie seu voto antes de se inscrever no sorteio.'});
  let body;
  try { body = await request.json(); } catch { return reply(400, {error:'Dados inválidos.'}); }
  const nick = typeof body?.nick === 'string' ? body.nick.trim() : '';
  const tag = normalizeTag(body?.tag);
  if (!nick || nick.length > 40) return reply(400, {error:'Informe seu nick (até 40 caracteres).'});
  if (!/^[0289PYLQGRJCUV]{3,15}$/.test(tag)) return reply(400, {error:'Confira sua tag: use só letras e números da tag do jogo, com ou sem #.'});
  const db = env.AWARDS_DB;
  try {
    await db.prepare(`CREATE TABLE IF NOT EXISTS awards_raffle (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nick TEXT NOT NULL,
      tag TEXT NOT NULL UNIQUE,
      ip_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`).run();
    const existing = await db.prepare('SELECT id FROM awards_raffle WHERE tag = ?').bind(tag).first();
    if (existing) return reply(409, {error:'Essa tag já está inscrita no sorteio. Boa sorte! 🍀'}, {'Set-Cookie': raffleDoneCookie('1')});
    const salt = typeof env.AWARDS_ADMIN_SECRET === 'string' ? env.AWARDS_ADMIN_SECRET : 'bbr-awards';
    const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    const ipHash = await sha256(salt + ':ip:' + ip);
    const ipCount = await db.prepare('SELECT COUNT(*) AS total FROM awards_raffle WHERE ip_hash = ?').bind(ipHash).first();
    if ((ipCount?.total || 0) >= MAX_RAFFLE_PER_IP) return reply(429, {error:'Limite de inscrições desta rede atingido.'});
    await db.prepare('INSERT INTO awards_raffle (nick, tag, ip_hash) VALUES (?, ?, ?)').bind(nick, tag, ipHash).run();
    return reply(201, {ok:true}, {'Set-Cookie': raffleDoneCookie('1')});
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) return reply(409, {error:'Essa tag já está inscrita no sorteio. Boa sorte! 🍀'}, {'Set-Cookie': raffleDoneCookie('1')});
    return reply(503, {error:'Não foi possível salvar sua inscrição. Tente novamente.'});
  }
}
