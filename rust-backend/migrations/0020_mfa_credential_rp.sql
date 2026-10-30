-- The WebAuthn relying party (RP ID) each passkey was registered for. A
-- browser offers a passkey only to its own RP ID, so a passkey registered
-- before the API moved domains cannot sign in afterwards and must be replaced.
-- Every passkey that exists now was registered on the original Fly host.
ALTER TABLE mfa_credentials ADD COLUMN rp_id text;
UPDATE mfa_credentials SET rp_id = 'campusmate-backend-502731779521.fly.dev' WHERE rp_id IS NULL;
ALTER TABLE mfa_credentials ALTER COLUMN rp_id SET NOT NULL;
