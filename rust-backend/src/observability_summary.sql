SELECT jsonb_build_object(
  'users', (SELECT count(*) FROM accounts WHERE deleted_at IS NULL),
  'emailVerified', (SELECT count(*) FROM accounts WHERE deleted_at IS NULL AND email_verified),
  'faceVerified', (SELECT count(*) FROM profiles p JOIN accounts a ON a.id=p.user_id WHERE a.deleted_at IS NULL AND p.face_verified),
  'dau', (SELECT count(DISTINCT e.user_id) FROM app_action_audit e JOIN accounts a ON a.id=e.user_id WHERE a.deleted_at IS NULL AND e.created_at>=now()-interval '24 hours' AND e.success AND e.action NOT IN ('adminConsole','presenceHeartbeat')),
  'mau', (SELECT count(DISTINCT e.user_id) FROM app_action_audit e JOIN accounts a ON a.id=e.user_id WHERE a.deleted_at IS NULL AND e.created_at>=now()-interval '30 days' AND e.success AND e.action NOT IN ('adminConsole','presenceHeartbeat')),
  'likes', (SELECT count(*) FROM decisions WHERE kind='like'),
  'acceptedLikes', (SELECT count(*) FROM decisions WHERE kind='like' AND status='accepted'),
  'conversations', (SELECT count(*) FROM conversations WHERE active),
  'activeChats24h', (SELECT count(DISTINCT conversation_id) FROM encrypted_messages WHERE created_at>=now()-interval '24 hours'),
  'messages24h', (SELECT count(*) FROM encrypted_messages WHERE created_at>=now()-interval '24 hours'),
  'parties', (SELECT count(*) FROM parties),
  'openParties', (SELECT count(*) FROM parties WHERE status='open' AND ends_at>now()),
  'plus', (SELECT count(*) FROM entitlements e JOIN accounts a ON a.id=e.user_id WHERE a.deleted_at IS NULL AND (
    record->'isPlus'='true'::jsonb OR record->'isAdmin'='true'::jsonb OR record->'isSuperAdmin'='true'::jsonb OR record->>'role'='admin' OR (
      record->>'source'='revenuecat' AND record->>'entitlementId'='campusmate_plus' AND
      CASE WHEN jsonb_typeof(record->'activeUntil')='number' AND jsonb_typeof(record->'verifiedAt')='number'
      THEN (record->>'activeUntil')::numeric BETWEEN floor(extract(epoch FROM now())*1000)+1 AND 9007199254740991
        AND (record->>'verifiedAt')::numeric BETWEEN 1 AND 9007199254740991
        AND trunc((record->>'activeUntil')::numeric)=(record->>'activeUntil')::numeric
        AND trunc((record->>'verifiedAt')::numeric)=(record->>'verifiedAt')::numeric
      ELSE false END))),
  'faceAttempts24h', (SELECT count(*) FROM face_verification_attempts WHERE created_at>=now()-interval '24 hours'),
  'faceFailures24h', (SELECT count(*) FROM face_verification_attempts WHERE created_at>=now()-interval '24 hours' AND state IN ('FAILED','EXPIRED')),
  'pendingReports', (SELECT count(*) FROM reports WHERE status IN ('pending','reviewing')),
  'pendingEmails', (SELECT count(*) FROM outbox WHERE delivered_at IS NULL AND finished_at IS NULL),
  'pendingPush', (SELECT count(*) FROM push_outbox WHERE finished_at IS NULL AND sent_at IS NULL)
)
