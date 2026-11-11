-- Multi-method 2FA: multi-device passkeys with labels/transports,
-- RFC 6238 Authenticator TOTP (ChaCha20-Poly1305 sealed at rest),
-- and mobile CampusMate in-app / push login approval requests.

ALTER TABLE mfa_credentials
    ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS transports jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS last_used_at timestamptz;

ALTER TABLE mfa_challenges
    ADD COLUMN IF NOT EXISTS new_label text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS new_transports jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
DECLARE
    constraint_name text;
BEGIN
    SELECT c.conname INTO constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'mfa_challenges'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%kind%';
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE mfa_challenges DROP CONSTRAINT %I', constraint_name);
    END IF;
    ALTER TABLE mfa_challenges
        ADD CONSTRAINT mfa_challenges_kind_check
        CHECK (kind IN ('login', 'enroll', 'add_passkey', 'disable'));
END $$;

CREATE TABLE mfa_totp (
    user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    secret_sealed bytea,
    pending_secret_sealed bytea,
    pending_expires_at timestamptz,
    enabled boolean NOT NULL DEFAULT false,
    last_used_step bigint,
    failures integer NOT NULL DEFAULT 0,
    locked_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mfa_login_approvals (
    id uuid PRIMARY KEY,
    challenge_id uuid NOT NULL UNIQUE REFERENCES mfa_challenges(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
    client_label text NOT NULL DEFAULT '',
    kind text NOT NULL DEFAULT 'login',
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    decided_at timestamptz
);

CREATE INDEX mfa_login_approvals_pending
    ON mfa_login_approvals(user_id, status, expires_at DESC);
