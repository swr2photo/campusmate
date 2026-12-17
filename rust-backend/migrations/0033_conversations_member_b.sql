-- Speed up reverse lookup queries on conversations(member_b) alongside UNIQUE(member_a, member_b).
CREATE INDEX IF NOT EXISTS conversations_member_b ON conversations(member_b, id);
