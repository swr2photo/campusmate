CREATE TABLE user_mfa (
 user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mfa_credentials (
 credential_id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 passkey jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mfa_credentials_owner ON mfa_credentials(user_id);
CREATE TABLE mfa_families (
 family_id uuid PRIMARY KEY,
 user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mfa_challenges (
 id uuid PRIMARY KEY,
 user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 family_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('login','enroll','disable')),
 token_hash bytea NOT NULL UNIQUE,
 proof_hash text,
 ceremony jsonb,
 new_passkey jsonb,
 exchange_hash bytea UNIQUE,
 verified_at timestamptz,
 used_at timestamptz,
 failures integer NOT NULL DEFAULT 0,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE INDEX mfa_challenges_expiry ON mfa_challenges(expires_at);
CREATE TABLE mfa_recovery_codes (
 user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 code_hash bytea NOT NULL,
 used_at timestamptz,
 PRIMARY KEY(user_id,code_hash)
);
