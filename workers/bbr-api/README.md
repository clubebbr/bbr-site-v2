# BBR API — Worker isolado

Este Worker é uma camada de leitura/cache separada da aplicação Pages atual.

## Estado

- Não está conectado ao domínio clubebbr.com.
- Não altera as Pages Functions existentes.
- Não acessa nem modifica D1, R2, contas, Awards ou punições.
- Não chama a API da Supercell diretamente.
- Não contém chave da Supercell nem segredo de ingestão.
- Os dados só aparecem depois que um coletor autorizado os envia.

## Rotas de leitura

- GET /v1/clubs/:tag — devolve o objeto de clube armazenado.
- GET /v1/players/:tag — devolve o objeto de jogador armazenado.
- GET /v1/ranked — devolve o objeto de ranking ranqueado armazenado.

As respostas preservam o formato original recebido em `data`, para facilitar a futura migração do frontend.

## Rotas privadas de ingestão

Todas exigem `Authorization: Bearer <BBR_INGEST_SECRET>`.

- POST /internal/cache/club/:tag
- POST /internal/cache/player/:tag
- POST /internal/cache/ranked/esports

Corpo esperado:

```json
{
  "data": {},
  "ttlSeconds": 900
}
```

O segredo deve ser configurado como secret do Worker, nunca em código ou no navegador.

## Configuração pendente

1. Criar namespace KV exclusivo para esta API.
2. Substituir o ID de exemplo em wrangler.toml.
3. Configurar BBR_INGEST_SECRET como secret.
4. Definir e validar o coletor externo com saída IP autorizada pela Supercell.
5. Testar as rotas com dados de teste.
6. Só depois avaliar a integração gradual com a V2.

## Coletor / IP de saída

A API oficial da Supercell restringe o uso da chave por IP autorizado. Este Worker não tenta contornar essa restrição e não consulta a Supercell. O coletor deverá rodar em infraestrutura com IP de saída estável e autorizado, mantendo a chave da Supercell fora do Worker público.

## Segurança e limites

- Tags são validadas antes de formar as chaves KV.
- Ingestão exige segredo.
- Payloads com Content-Length superior a 1 MB são rejeitados.
- TTL é limitado entre 60 e 86.400 segundos.
- Não há fallback para Render nem alteração do site atual.
