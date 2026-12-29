# BBR API — Cloudflare Worker

API independente da V1 antiga do Render. O Worker consulta a API oficial do Brawl Stars por meio do proxy público da RoyaleAPI e armazena os resultados no Cloudflare KV.

## Estado e garantias

- Código isolado na branch `feature/bbr-api-cloudflare`.
- Não está conectado ao domínio `clubebbr.com`.
- Não altera as Pages Functions existentes.
- Não acessa nem modifica D1, R2, contas, Awards, punições ou skins.
- Não consulta nem depende da V1 antiga (`bbr-brawl-stars.onrender.com`).
- Não contém a chave da Supercell no repositório.
- Nenhuma publicação em produção foi feita.

## Como a comunicação com a Supercell funciona

A API oficial exige que a chave seja usada a partir de IPs autorizados. Para evitar VPS e IP fixo próprio, esta implementação usa o proxy de Brawl Stars documentado pela RoyaleAPI:

- Proxy: `https://bsproxy.royaleapi.dev`
- IP indicado para autorizar na chave da Supercell: `45.79.218.79`
- A chave continua guardada como secret do Worker.
- O Cloudflare Worker chama o proxy; a RoyaleAPI encaminha a consulta à Supercell.

Documentação: https://docs.royaleapi.com/proxy

**Dependência externa:** a consulta passa pelo serviço de proxy da RoyaleAPI. É uma solução sem custo de hospedagem adicional, mas depende da disponibilidade e das regras desse serviço. Não é um proxy operado pela BBR nem pela Supercell.

## Atualização e cache

São dois Cron Triggers, em invocações separadas. Isso é necessário porque o plano gratuito permite 50 subrequisições por invocação, e operações do Cache API contam nesse limite: ranqueado e fama juntos passavam do limite e os membros do fim da lista ficavam de fora. Por isso a coleta de fama busca cada jogador direto, sem passar pelo Cache API temporário.

- Ranqueado (`*/15`, com fechamento diário às 01:00 UTC): reconstrói o ranking do BBR | ESPORTS consultando todos os membros do clube e grava o snapshot no KV só quando os dados mudam.
- Fama (`7,22,37,52`): percorre um clube BBR por execução, consultando **todos** os membros dele (no máximo 30 perfis + 1 consulta do clube). Os sete clubes são renovados em rodízio, um a cada 15 minutos.
- O ranking de fama combina os sete snapshots de clube guardados no KV. `updatedAt` é quando o ranking foi remontado e `oldestClubUpdatedAt` guarda a data do clube mais antigo do conjunto.
- Gravações no KV: no máximo uma do snapshot do clube (só se mudar) e uma do ranking de fama por execução, além do snapshot do ranqueado quando ele muda — bem abaixo das 1.000 gravações/dia do plano gratuito. Perfis e clubes individuais usam o Cache API temporário, não o KV.
- Se uma atualização falhar ou um jogador falhar, os dados válidos anteriores daquele clube são preservados.

O ranking mantém o formato utilizado pela V1: `updatedAt`, `totalPlayers`, `loadedPlayers`, `failedPlayers`, `complete` e `ranking`.

## Rotas públicas

- `GET /v1/clubs/:tag`
- `GET /v1/players/:tag`
- `GET /v1/players/:tag/battlelog` — histórico de batalhas, restrito a presidente/vice-presidente de clube BBR (teste das missões diárias); cache de 2 min.
- `GET /v1/ranked`
- `GET /v1/fame`
- `GET /health`

As respostas de clube e jogador preservam o JSON da API oficial. O ranking reproduz o formato que a V1 entregava para o site.

## Rotas privadas

- `POST /internal/refresh` — atualiza o ranqueado; exige `Authorization: Bearer <BBR_REFRESH_SECRET>`.
- `POST /internal/refresh/fame` — atualiza um clube do ranking de fama; mesma autenticação. É uma invocação separada de propósito, pelo limite de subrequisições.
- `POST /internal/cache/club/:tag`
- `POST /internal/cache/player/:tag`
- `POST /internal/cache/ranked/esports`

As rotas de ingestão opcional exigem `BBR_INGEST_SECRET` e recebem `{"data": {}, "ttlSeconds": 900}`.

## Configuração necessária no Cloudflare

1. Criar um namespace KV exclusivo para esta API.
2. Substituir `SUBSTITUIR_PELO_ID_DO_KV` em `wrangler.toml` pelo ID real.
3. Criar a chave da API no portal oficial da Supercell e autorizar o IP `45.79.218.79`.
4. Adicionar a chave como secret `SUPERCELL_API_KEY` no Worker. Nunca enviar a chave pelo chat ou colocá-la no GitHub.
5. Criar `BBR_REFRESH_SECRET` como secret.
6. Fazer deploy do Worker e ativar o Cron Trigger de 15 minutos.
7. Testar `/health`, executar `POST /internal/refresh` e conferir as três rotas públicas.

## Migração da V2

A integração está em validação na branch `feature/bbr-v2-worker-api` e no PR em rascunho #79.

- `script.js` consulta os sete clubes, membros, ranking ranqueado e avatar pelo Worker.
- `perfil.js` consulta jogadores, clubes e ranking pelas rotas `/v1/players`, `/v1/clubs` e `/v1/ranked`.
- O Worker permite CORS para o domínio oficial e para previews HTTPS do Cloudflare Pages.

A integração ainda não foi publicada em `main`. O Preview precisa ser testado antes de qualquer merge ou publicação.

## Recursos protegidos

Este Worker usa somente seu namespace KV. Não modifica os bancos D1 de contas, Awards ou punições; não modifica o R2 de capas; não altera Pages Functions, sistema de skins ou dados de perfil.

## Missões diárias (teste, 29/12/2026)

- Cron `11,26,41,56`: verifica em lote pequeno (máx. 7 jogadores/execução, rodízio) o progresso de quem ativou missão e ainda não concluiu, lendo/gravando as tabelas `mission_activations`/`mission_battles` no D1 das contas (mesmas tabelas das Pages Functions em `functions/_missoes/`).
- `POST /internal/refresh/missions` roda o lote manualmente (mesma autenticação das outras rotas internas).
- Publicar as missões exige deploy deste Worker junto com o merge do Pages: sem o deploy, a rota de battlelog e o cron não existem em produção.
