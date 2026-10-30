-- Launch interest is separate from application accounts and authentication.
CREATE TABLE ios_waitlist (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 254),
    consent_version text NOT NULL CHECK (consent_version = 'ios-launch-2026-10'),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ios_waitlist_created ON ios_waitlist(created_at DESC, id);
REVOKE ALL ON ios_waitlist FROM PUBLIC;
