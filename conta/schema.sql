-- Banco Cloudflare D1 exclusivo para contas privadas BBR.
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 player_name TEXT NOT NULL, player_tag TEXT NOT NULL UNIQUE,
 password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
 password_iterations INTEGER NOT NULL DEFAULT 100000,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','blocked')),
 can_customize_profile INTEGER NOT NULL DEFAULT 0 CHECK(can_customize_profile IN (0,1)),
 cover_key TEXT,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS account_invites (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL COLLATE NOCASE,
 player_name TEXT NOT NULL, player_tag TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL, used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_invites_email ON account_invites(email);
CREATE TABLE IF NOT EXISTS account_sessions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_sessions_token ON account_sessions(token_hash);

-- Códigos temporários para recuperação de senha.
CREATE TABLE IF NOT EXISTS account_password_resets (
 email_hash TEXT PRIMARY KEY,
 account_id TEXT,
 code_hash TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 last_sent_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_password_resets_expiry ON account_password_resets(expires_at);
