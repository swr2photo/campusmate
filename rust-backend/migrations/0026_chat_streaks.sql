-- Chat Streak System (Neon PostgreSQL Migration 0026)
-- Tracks consecutive conversation days between verified members without storing message contents (E2EE compliant).
-- Timezone-aware based on Bangkok time (Asia/Bangkok, UTC+7).

CREATE TABLE chat_streaks (
    conversation_id text PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    member_a text NOT NULL REFERENCES accounts(id),
    member_b text NOT NULL REFERENCES accounts(id),
    streak_count integer NOT NULL DEFAULT 0,
    longest_streak integer NOT NULL DEFAULT 0,
    -- Last message dates sent by each party in Asia/Bangkok date
    member_a_last_msg_date date,
    member_b_last_msg_date date,
    -- Date when both members completed sending messages for the streak day
    last_completed_date date,
    -- Preserved streak count if broken, available for restore within 48h
    broken_streak_count integer DEFAULT 0,
    broken_at timestamptz,
    -- Restore limits: Standard = 1/month, CampusMate Plus = 5/month
    restores_used_this_month integer NOT NULL DEFAULT 0,
    restores_month_key text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM'),
    last_restored_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (member_a < member_b)
);

CREATE INDEX idx_chat_streaks_last_completed ON chat_streaks(last_completed_date);
CREATE INDEX idx_chat_streaks_expiring ON chat_streaks(last_completed_date, member_a_last_msg_date, member_b_last_msg_date);
CREATE INDEX idx_chat_streaks_broken ON chat_streaks(broken_at) WHERE broken_at IS NOT NULL;
