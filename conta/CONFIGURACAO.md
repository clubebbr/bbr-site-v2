# Configuração do sistema de contas privadas BBR

Este documento descreve a configuração atual do sistema de contas nos ambientes Preview e Production do Cloudflare Pages.

## Recursos necessários

Configure cada ambiente com seu próprio banco D1 e bucket R2:

| Binding | Tipo | Finalidade |
|---|---|---|
| `BBR_ACCOUNTS_DB` | D1 | Contas, convites, sessões, recuperação de senha e músicas |
| `BBR_PROFILE_COVERS` | R2 | Capas personalizadas dos perfis |
| `BBR_ACCOUNTS_ADMIN_KEY` | Secret | Acesso ao painel administrativo |
| `RESEND_API_KEY` | Secret | Envio de códigos de alteração de e-mail e recuperação de senha |

O ambiente Production usa o D1 `bbr-contas-production` e o bucket R2 `bbr-profile-covers`. O Preview deve continuar usando recursos separados.

## Banco de dados

O schema inicial está em `conta/schema.sql`. Ele cria as tabelas de contas, convites, sessões e recuperação de senha, incluindo os campos `can_customize_profile` e `cover_key`.

A tabela `account_profile_music` é criada automaticamente pela Function de música na primeira consulta. Ela também está descrita em `conta/migrations/003_profile_music.sql`, caso seja necessário criá-la manualmente em um banco novo.

**Importante:** antes de executar qualquer migration, confira o schema existente. As migrations `001_profile_customization.sql` e `002_profile_cover.sql` adicionam colunas que já estão presentes no schema inicial atual. Não as execute em bancos criados com esse schema, pois as colunas já existem. A tabela de recuperação de senha também já faz parte do schema inicial.

## Contas e convites

- O cadastro é privado e só aceita convites individuais, aleatórios, de uso único e vinculados ao e-mail e à tag informados pelo administrador.
- O administrador deve confirmar a autorização do membro e a titularidade da tag antes de emitir o convite.
- Acesse `/conta/admin/` para gerar convites, consultar contas e liberar ou retirar a permissão de personalização.
- `BBR_ACCOUNTS_ADMIN_KEY` deve ser configurada como Secret no ambiente correspondente. Nunca coloque essa chave no código do site ou em links.
- Senhas são armazenadas com hash PBKDF2-SHA-256 e salt. As sessões usam token aleatório em cookie HttpOnly, Secure e SameSite=Lax.

## E-mail

Configure `RESEND_API_KEY` como Secret nos ambientes Preview e Production. O serviço envia códigos de seis dígitos para alteração de e-mail e recuperação de senha. Os códigos expiram em 10 minutos e têm limite de tentativas e intervalo entre solicitações.

## Capas personalizadas

- O binding R2 `BBR_PROFILE_COVERS` deve apontar para o bucket correspondente ao ambiente.
- O upload exige sessão válida e permissão `can_customize_profile=1`, liberada pelo painel administrativo.
- São aceitos JPG, PNG e WebP, com limite de 2 MB por imagem.
- A rota valida o conteúdo real do arquivo, não apenas a extensão ou o tipo informado pelo navegador.
- Cada conta utiliza uma chave estável no R2. Ao substituir uma capa, o arquivo anterior não é mantido como histórico.

## Música do perfil

- A pesquisa utiliza o catálogo público da iTunes e oferece prévias de até 30 segundos.
- O membro precisa estar autenticado e ter permissão de personalização para salvar ou remover uma faixa.
- É armazenada uma faixa por conta, com seus metadados, URL da prévia e link oficial da faixa.
- O player público carrega a música associada à tag do jogador e interrompe a reprodução ao atingir 30 segundos.
