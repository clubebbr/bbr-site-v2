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
