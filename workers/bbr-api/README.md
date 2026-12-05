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

O Cron Trigger executa a cada 15 minutos:

- Os sete clubes BBR são atualizados e armazenados no KV por 20 minutos.
- O ranking ranqueado do BBR | ESPORTS é reconstruído consultando os membros do clube e guardado por 30 minutos.
- O TOP 5 de fama percorre um clube BBR por execução do Cron (a cada 15 minutos), consultando até 30 perfis por ciclo; assim, os sete clubes são renovados gradualmente sem disparar cerca de 200 consultas de uma só vez.
- O ranking de fama combina os sete caches de clube e informa a data do conjunto de dados mais antigo.
- Os perfis de jogadores consultados durante os rankings são guardados no KV por 5 minutos.
- Consultas individuais de jogadores são guardadas por 5 minutos.
- Se uma atualização falhar ou o ranking vier incompleto, o cache válido anterior é preservado.

O ranking mantém o formato utilizado pela V1: `updatedAt`, `totalPlayers`, `loadedPlayers`, `failedPlayers`, `complete` e `ranking`.

## Rotas públicas

- `GET /v1/clubs/:tag`
- `GET /v1/players/:tag`
- `GET /v1/ranked`
- `GET /v1/fame`
- `GET /health`

As respostas de clube e jogador preservam o JSON da API oficial. O ranking reproduz o formato que a V1 entregava para o site.

## Rotas privadas

- `POST /internal/refresh` — exige `Authorization: Bearer <BBR_REFRESH_SECRET>`.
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
