SELECT coalesce(jsonb_agg(to_jsonb(feature) ORDER BY feature.requests DESC),'[]'::jsonb) FROM (
  SELECT action, count(*) AS requests, count(*) FILTER(WHERE NOT success) AS failures,
    count(*) FILTER(WHERE error_code IN ('internal','unavailable')) AS server_errors,
    round(avg(duration_ms)) AS average_ms,
    percentile_disc(0.95) WITHIN GROUP(ORDER BY duration_ms) AS p95_ms
  FROM app_action_audit WHERE created_at>=now()-interval '24 hours' AND action NOT IN ('adminConsole','presenceHeartbeat')
  GROUP BY action ORDER BY count(*) DESC LIMIT 40
) feature
