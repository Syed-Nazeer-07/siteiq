-- SiteIQ Migration 0005: only the server may call the functions that run with owner rights.
-- These are SECURITY DEFINER, so they skip row-level security. Postgres lets everyone execute a
-- new function by default, which put them on the public REST API.

REVOKE EXECUTE ON FUNCTION
  public.check_rate_limit(TEXT, INTEGER, INTEGER),
  public.claim_next_test_run(TEXT, INTEGER),
  public.claim_next_snapshot(TEXT, INTEGER),
  public.cleanup_expired_siteiq_artifacts()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.check_rate_limit(TEXT, INTEGER, INTEGER),
  public.claim_next_test_run(TEXT, INTEGER),
  public.claim_next_snapshot(TEXT, INTEGER),
  public.cleanup_expired_siteiq_artifacts()
TO service_role;

-- Stop a caller's search_path from deciding which tables these functions touch.
-- is_workspace_member stays callable: the row-level security policies use it.
ALTER FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) SET search_path = public, pg_temp;
ALTER FUNCTION public.claim_next_test_run(TEXT, INTEGER) SET search_path = public, pg_temp;
ALTER FUNCTION public.claim_next_snapshot(TEXT, INTEGER) SET search_path = public, pg_temp;
ALTER FUNCTION public.cleanup_expired_siteiq_artifacts() SET search_path = public, pg_temp;
ALTER FUNCTION public.is_workspace_member(UUID) SET search_path = public, pg_temp;

-- Functions added later start private. The grant to PUBLIC is Postgres's own default, which can
-- only be revoked without naming a schema.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
