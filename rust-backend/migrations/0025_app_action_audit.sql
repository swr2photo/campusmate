-- Privacy-safe audit trail for authenticated application actions.
-- Do not add request payloads, tokens, email addresses, chat content, image
-- URLs, face scores, or biometric data to this table.
CREATE TABLE app_action_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text,
    action text NOT NULL CHECK (length(action) BETWEEN 1 AND 64),
    success boolean NOT NULL,
    error_code text,
    duration_ms bigint NOT NULL CHECK (duration_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX app_action_audit_user_time
    ON app_action_audit(user_id, created_at DESC);

CREATE INDEX app_action_audit_action_time
    ON app_action_audit(action, created_at DESC);

CREATE INDEX app_action_audit_time
    ON app_action_audit(created_at DESC);
