-- Música escolhida pelo membro para o perfil público.
-- A prévia temporária não é armazenada: o endereço é renovado pela API do Deezer.
CREATE TABLE IF NOT EXISTS account_profile_music (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  artwork_url TEXT,
  track_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
