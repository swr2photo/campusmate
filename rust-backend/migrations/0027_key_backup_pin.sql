-- E2EE Key Backup System (Migration 0027)
-- Stores client-encrypted E2EE private key bundle protected by Argon2id PIN hash
-- Enforces server-side brute force lockout (max 5 failed attempts)

CREATE TABLE IF NOT EXISTS e2ee_key_backups (
    user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    pin_hash text NOT NULL,
    encrypted_key_bundle text NOT NULL,
    failed_attempts integer NOT NULL DEFAULT 0,
    locked_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_e2ee_key_backups_locked ON e2ee_key_backups(locked_until) WHERE locked_until IS NOT NULL;

DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='campusmate_api') THEN
        GRANT SELECT,INSERT,UPDATE,DELETE ON public.e2ee_key_backups TO campusmate_api;
    END IF;
END $$;

