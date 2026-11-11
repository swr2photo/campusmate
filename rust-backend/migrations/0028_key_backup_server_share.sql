-- E2EE key backup v3 (Migration 0028)
-- verifier_keyed: pin_hash is Argon2id of the PIN proof keyed with
--   KEY_BACKUP_SECRET, so a database copy alone cannot test PINs.
-- sealed_server_share: random share the app mixes into the bundle key,
--   sealed (ChaCha20-Poly1305) under the same secret and released only
--   after a correct PIN. NULL for v1/v2 backups, which stay readable.
ALTER TABLE e2ee_key_backups
    ADD COLUMN IF NOT EXISTS verifier_keyed boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS sealed_server_share bytea;
