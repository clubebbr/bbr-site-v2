-- Executar uma única vez no D1 bbr-contas-preview.
ALTER TABLE accounts ADD COLUMN cover_position INTEGER NOT NULL DEFAULT 50;
