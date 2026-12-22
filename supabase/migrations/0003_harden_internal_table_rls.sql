-- SiteIQ Migration 0003: Harden Row-Level Security on internal & user tables

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_heartbeats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_self_select ON users;
CREATE POLICY users_self_select
  ON users FOR SELECT
  USING (id = auth.uid());

DROP POLICY IF EXISTS users_self_update ON users;
CREATE POLICY users_self_update
  ON users FOR UPDATE
  USING (id = auth.uid());
