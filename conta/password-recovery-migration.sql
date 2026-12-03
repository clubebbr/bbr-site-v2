-- Migração para recuperação de senha por código de e-mail (Cloudflare D1 Preview).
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
