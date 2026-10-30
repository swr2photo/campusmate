-- Last-resort 2FA recovery for someone who lost both the passkey and every
-- recovery code. A login (or disable) challenge can be finished with a
-- six-digit code mailed to the account address; finishing turns 2FA off so
-- the owner can enrol a new passkey. Only a digest of the code is stored.
ALTER TABLE account_otps DROP CONSTRAINT IF EXISTS account_otps_purpose_check;
ALTER TABLE account_otps ADD CONSTRAINT account_otps_purpose_check
    CHECK (purpose IN ('delete_account','mfa_recovery'));
-- Set when the challenge was verified by email: the exchange then turns 2FA
-- off in the same transaction that issues the session.
ALTER TABLE mfa_challenges ADD COLUMN reset_mfa boolean NOT NULL DEFAULT false;
