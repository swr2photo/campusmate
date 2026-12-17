-- Promotions (admin QR Plus campaigns) and peer referral system.

CREATE TABLE IF NOT EXISTS promo_campaigns (
    id text PRIMARY KEY,
    code text NOT NULL UNIQUE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    plus_days integer NOT NULL CHECK (plus_days BETWEEN 1 AND 3650),
    max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions >= 1),
    max_per_user integer NOT NULL DEFAULT 1 CHECK (max_per_user BETWEEN 1 AND 100),
    used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    new_users_only boolean NOT NULL DEFAULT false,
    require_face_verified boolean NOT NULL DEFAULT false,
    allowed_domains text[] NOT NULL DEFAULT ARRAY[]::text[],
    stack_mode text NOT NULL DEFAULT 'extend' CHECK (stack_mode IN ('extend', 'max')),
    starts_at timestamptz,
    expires_at timestamptz,
    active boolean NOT NULL DEFAULT true,
    created_by text REFERENCES accounts(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_campaigns_active_created
    ON promo_campaigns (active, created_at DESC);

CREATE TABLE IF NOT EXISTS promo_redemptions (
    id text PRIMARY KEY,
    campaign_id text NOT NULL REFERENCES promo_campaigns(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    granted_days integer NOT NULL CHECK (granted_days BETWEEN 1 AND 3650),
    previous_until_ms bigint,
    new_until_ms bigint NOT NULL,
    source_platform text NOT NULL DEFAULT 'web'
        CHECK (source_platform IN ('web', 'ios', 'android', 'unknown')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_campaign_user
    ON promo_redemptions (campaign_id, user_id);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_campaign_created
    ON promo_redemptions (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user_created
    ON promo_redemptions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_referral_codes (
    user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    code text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_referrals (
    referred_user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    referrer_user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    referral_code text NOT NULL,
    granted_days integer NOT NULL DEFAULT 1 CHECK (granted_days = 1),
    new_until_ms bigint NOT NULL,
    source_platform text NOT NULL DEFAULT 'web'
        CHECK (source_platform IN ('web', 'ios', 'android', 'unknown')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT user_referrals_no_self CHECK (referrer_user_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_referrals_referrer_created
    ON user_referrals (referrer_user_id, created_at DESC);
