WITH days AS (
  SELECT generate_series((now() AT TIME ZONE 'Asia/Bangkok')::date-13,(now() AT TIME ZONE 'Asia/Bangkok')::date,interval '1 day')::date AS day
), registrations AS (
  SELECT (created_at AT TIME ZONE 'Asia/Bangkok')::date AS day,count(*) AS n FROM accounts
  WHERE deleted_at IS NULL AND created_at>=(((now() AT TIME ZONE 'Asia/Bangkok')::date-13)::timestamp AT TIME ZONE 'Asia/Bangkok') GROUP BY 1
), messages AS (
  SELECT (created_at AT TIME ZONE 'Asia/Bangkok')::date AS day,count(*) AS n FROM encrypted_messages
  WHERE created_at>=(((now() AT TIME ZONE 'Asia/Bangkok')::date-13)::timestamp AT TIME ZONE 'Asia/Bangkok') GROUP BY 1
), meetups AS (
  SELECT (created_at AT TIME ZONE 'Asia/Bangkok')::date AS day,count(*) AS n FROM parties
  WHERE created_at>=(((now() AT TIME ZONE 'Asia/Bangkok')::date-13)::timestamp AT TIME ZONE 'Asia/Bangkok') GROUP BY 1
)
SELECT jsonb_agg(jsonb_build_object('day',d.day,'registrations',coalesce(r.n,0),'messages',coalesce(m.n,0),'meetups',coalesce(p.n,0)) ORDER BY d.day)
FROM days d LEFT JOIN registrations r USING(day) LEFT JOIN messages m USING(day) LEFT JOIN meetups p USING(day)
