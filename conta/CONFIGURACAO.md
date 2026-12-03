# Configuração do sistema de contas privadas BBR

O preview visual pode ser carregado sem banco, mas o cadastro/login real exige configurar o backend no Cloudflare Pages.

1. Criar um banco Cloudflare D1 exclusivo para contas (ex.: bbr-contas).
2. Em Workers & Pages > projeto BBR > Settings > Bindings, adicionar o D1 com o nome exato BBR_ACCOUNTS_DB. Configurar no ambiente Preview primeiro; não adicionar ao Production até aprovação.
3. Executar conta/schema.sql no D1 criado.
4. Em Settings > Variables and Secrets, configurar BBR_ACCOUNTS_ADMIN_KEY como Secret, com pelo menos 24 caracteres aleatórios. Configurar primeiro somente no ambiente Preview.
5. Acessar /conta/admin/ e inserir a chave para gerar convites. A chave administrativa nunca deve ser enviada no link nem colocada no código do site.

## Funcionamento e segurança
- O cadastro público não existe: só aceita convite aleatório de uso único, com validade e vinculado ao e-mail e à tag do jogador informados pelo administrador.
- O administrador deve conferir manualmente a condição VIP e a titularidade da tag antes de emitir o convite.
- Senhas são armazenadas como hash PBKDF2-SHA-256 com salt; sessões usam token aleatório em cookie HttpOnly, Secure e SameSite=Lax.
- O código do convite é exibido uma única vez ao administrador; no banco fica somente seu hash.
- Não há integração de envio de e-mail nesta primeira versão. O convite é enviado manualmente; recuperação de senha e confirmação de e-mail exigem configurar um provedor de e-mail antes de disponibilizar a produção.
- O administrador deve tratar o e-mail e a tag com cuidado e revogar convites não utilizados quando necessário.
- Esta versão cria a base de contas e login. A edição de capas não é ativada automaticamente; será conectada depois à autorização da conta e às permissões VIP.


## Capas personalizadas (Preview)
1. Criar um bucket R2 exclusivo para testes, por exemplo `bbr-profile-covers-preview`.
2. Em Cloudflare Pages > projeto BBR > Settings > Bindings, adicionar um binding do tipo R2 com o nome exato `BBR_PROFILE_COVERS`, apontando para esse bucket. Configurar somente no ambiente Preview; não adicionar ao Production.
3. No D1 `bbr-contas-preview`, executar uma única vez o arquivo `conta/migrations/002_profile_cover.sql`.
4. A rota `/api/contas/cover` permite upload somente com sessão válida e `can_customize_profile=1`. Aceita JPG, PNG e WebP de até 5 MB, valida a assinatura do arquivo e grava a imagem no R2. A capa pública é exibida no perfil do jogador pela tag.
5. Depois de configurar o binding e aplicar a migration, testar primeiro com a conta de Preview autorizada. Não configurar o binding nem executar a migration no banco/ambiente Production antes de aprovação.


## Música do perfil (Preview)
- A página da conta permite pesquisar faixas no catálogo público do Deezer e ouvir a prévia disponibilizada pelo próprio serviço.
- O membro com permissão de personalização pode salvar uma faixa por conta ou removê-la.
- O banco guarda somente o ID da faixa e seus metadados; a URL assinada da prévia é consultada novamente ao abrir o perfil, pois expira.
- A tabela `account_profile_music` é criada automaticamente pela Function na primeira consulta. Também existe a migration opcional `003_profile_music.sql` para criação manual antecipada.
- A integração está limitada à prévia de 30 segundos. Os Termos do Deezer para Desenvolvedores exigem aprovação do aplicativo antes de disponibilizar uma aplicação online; manter esta integração apenas no Preview até obter essa aprovação.
