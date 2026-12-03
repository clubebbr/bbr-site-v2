-- Execute uma única vez no banco D1 bbr-contas-preview (ambiente Preview).
-- Novas contas começam sem permissão de personalização.
ALTER TABLE accounts ADD COLUMN can_customize_profile INTEGER NOT NULL DEFAULT 0 CHECK (can_customize_profile IN (0,1));
