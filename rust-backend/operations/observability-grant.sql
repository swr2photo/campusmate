-- Apply as schema owner after migration 0025, before deploying the dashboard API.
BEGIN;
GRANT SELECT (user_id, action, success, error_code, duration_ms, created_at)
    ON public.app_action_audit TO campusmate_api;
COMMIT;
