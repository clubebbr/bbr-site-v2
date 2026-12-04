# BBR API — Worker isolado

Esta API fica isolada da aplicação Pages atual e usa um namespace KV exclusivo.

## Estado e garantias

- Código em branch separada: `feature/bbr-api-cloudflare`.
- Não está conectado ao domínio `clubebbr.com`.
- Não altera as Pages Functions existentes.
- Não acessa nem modifica D1, R2, contas, Awards, punições ou skins.
- Não chama a API da Supercell diretamente.
- Não contém chave da Supercell.
- A API antiga do Render permanece como origem de dados nesta primeira fase.

## Como a atualização funciona

O Cron Trigger executa a cada 15 minutos e consulta a API atual do Render:

- Os sete clubes BBR são guardados no KV por 20 minutos.
- O ranking ranqueado é guardado por 30 minutos.
- Jogadores são consultados no Render na primeira solicitação e guardados por 1 hora.
- Uma falha de atualização não apaga os dados válidos que já estão no KV.

Isso mantém o Render aquecido com consultas programadas, reduzindo a chance de o primeiro visitante encontrar o serviço adormecido. A API pública de leitura passa a responder pelo KV depois que o Worker estiver implantado e configurado.

## Rotas de leitura

- `GET /v1/clubs/:tag`
- `GET /v1/players/:tag`
- `GET /v1/ranked`
- `GET /health`

As rotas devolvem os mesmos objetos JSON recebidos do Render para facilitar a integração futura do frontend.

## Rota de atualização manual

- `POST /internal/refresh`

Exige `Authorization: Bearer <BBR_REFRESH_SECRET>`. A rota atualiza os sete clubes e o ranking.

## Rotas privadas de ingestão opcional

Todas exigem `Authorization: Bearer <BBR_INGEST_SECRET>`.

- `POST /internal/cache/club/:tag`
- `POST /internal/cache/player/:tag`
- `POST /internal/cache/ranked/esports`

Corpo:

```json
{
  "data": {},
  "ttlSeconds": 900
}
```

## Configuração pendente no Cloudflare

1. Criar namespace KV exclusivo para a BBR API.
2. Substituir o ID de exemplo em `wrangler.toml`.
3. Criar o Worker `bbr-api) e fazer deploy a partir desta pasta.
4. Configurar o secret `BBR_REFRESH_SECRET`.
5. Ativar o Cron Trigger de 15 minutos.
6. Testar `/health`, `/internal/refresh` e as três rotas de leitura.

O segredo de atualização deve ser aleatório, longo e guardado apenas nos secrets do Worker.

## Importante sobre a Supercell

A API oficial da Supercell restringe a chave por IP autorizado. Nesta etapa o Worker consulta o Render, que já possui a chave e faz as chamadas à Supercell. Assim não é necessário expor a chave nem criar um novo coletor com IP fixo. Uma migração futura para um coletor independente exigirá planejar a saída IP autorizada.

## Limites

- O Worker não substitui o Render ainda: ele cria cache persistente e reduz chamadas repetidas.
- A primeira carga após o KV vazio depende da API atual do Render.
- A V2 ainda não foi alterada para consumir estas rotas.
- Nenhuma configuração do domínio de produção foi alterada.
