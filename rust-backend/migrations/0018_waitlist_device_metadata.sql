-- Store device, IP, and client metadata for iOS launch waitlist audit and telemetry
ALTER TABLE ios_waitlist
    ADD COLUMN IF NOT EXISTS ip_address text,
    ADD COLUMN IF NOT EXISTS ip_version text,
    ADD COLUMN IF NOT EXISTS user_agent text,
    ADD COLUMN IF NOT EXISTS device_info jsonb;
