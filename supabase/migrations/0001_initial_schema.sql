-- SiteIQ Production PostgreSQL / Supabase Migration
-- Normalized 20-table schema with indexes, foreign keys, retention helpers, and RLS policies.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Workspaces
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'starter',
  retention_days INTEGER NOT NULL DEFAULT 90,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Workspace Members
CREATE TABLE IF NOT EXISTS workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- 4. Projects
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Websites
CREATE TABLE IF NOT EXISTS websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  is_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  ownership_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ownership_note TEXT NOT NULL DEFAULT '',
  encrypted_credentials TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Competitors
CREATE TABLE IF NOT EXISTS competitors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  respect_robots_txt BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active',
  last_snapshot_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Test Suites
CREATE TABLE IF NOT EXISTS test_suites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'nl', 'custom')),
  nl_prompt TEXT,
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Test Cases
CREATE TABLE IF NOT EXISTS test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  suite_id UUID NOT NULL REFERENCES test_suites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  instruction TEXT NOT NULL,
  steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  order_index INTEGER NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Test Runs
CREATE TABLE IF NOT EXISTS test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  suite_id UUID REFERENCES test_suites(id) ON DELETE SET NULL,
  triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'nl', 'custom', 'monitor')),
  nl_prompt TEXT,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'paused', 'completed', 'failed', 'stopped', 'blocked_by_captcha')),
  control_signal TEXT NOT NULL DEFAULT 'none' CHECK (control_signal IN ('none', 'pause', 'resume', 'stop')),
  current_action TEXT NOT NULL DEFAULT 'Queued for worker',
  provider TEXT NOT NULL DEFAULT 'playwright',
  health_score INTEGER,
  summary TEXT,
  ai_analysis_json JSONB,
  metrics_json JSONB,
  regression_from_run_id UUID REFERENCES test_runs(id) ON DELETE SET NULL,
  regression_detected BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Screenshots (created before execution_steps / findings / snapshots so FK references work cleanly)
CREATE TABLE IF NOT EXISTS screenshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id UUID REFERENCES test_runs(id) ON DELETE CASCADE,
  snapshot_id UUID,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  width INTEGER NOT NULL DEFAULT 1440,
  height INTEGER NOT NULL DEFAULT 900,
  byte_size INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL DEFAULT '',
  is_failure BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Execution Steps
CREATE TABLE IF NOT EXISTS execution_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'passed', 'failed', 'skipped')),
  detail TEXT NOT NULL DEFAULT '',
  cursor_x INTEGER,
  cursor_y INTEGER,
  viewport_width INTEGER NOT NULL DEFAULT 1440,
  viewport_height INTEGER NOT NULL DEFAULT 900,
  screenshot_id UUID REFERENCES screenshots(id) ON DELETE SET NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Findings
CREATE TABLE IF NOT EXISTS findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  page_url TEXT NOT NULL,
  selector TEXT,
  screenshot_id UUID REFERENCES screenshots(id) ON DELETE SET NULL,
  ai_explanation TEXT,
  ai_fix TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Monitoring Configurations
CREATE TABLE IF NOT EXISTS monitoring_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  website_id UUID REFERENCES websites(id) ON DELETE CASCADE,
  competitor_id UUID REFERENCES competitors(id) ON DELETE CASCADE,
  suite_id UUID REFERENCES test_suites(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  check_type TEXT NOT NULL CHECK (check_type IN ('uptime', 'ssl', 'content', 'performance', 'competitor', 'regression')),
  frequency_minutes INTEGER NOT NULL DEFAULT 60 CHECK (frequency_minutes >= 5),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  retry_limit INTEGER NOT NULL DEFAULT 2,
  timeout_ms INTEGER NOT NULL DEFAULT 15000,
  alert_on_change BOOLEAN NOT NULL DEFAULT TRUE,
  alert_on_failure BOOLEAN NOT NULL DEFAULT TRUE,
  last_checked_at TIMESTAMPTZ,
  next_check_at TIMESTAMPTZ,
  last_status TEXT,
  last_content_hash TEXT,
  last_response_ms INTEGER,
  ssl_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. Monitoring Events
CREATE TABLE IF NOT EXISTS monitoring_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  config_id UUID NOT NULL REFERENCES monitoring_configs(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('healthy', 'degraded', 'down', 'changed', 'error')),
  http_status INTEGER,
  response_ms INTEGER,
  ssl_days_remaining INTEGER,
  content_hash TEXT,
  content_changed BOOLEAN NOT NULL DEFAULT FALSE,
  regression_detected BOOLEAN NOT NULL DEFAULT FALSE,
  error_message TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Website Snapshots (Competitor Intelligence)
CREATE TABLE IF NOT EXISTS website_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  competitor_id UUID NOT NULL REFERENCES competitors(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'completed', 'failed', 'blocked_by_robots')),
  robots_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  normalized_text_hash TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL DEFAULT '',
  normalized_text TEXT NOT NULL DEFAULT '',
  sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  pricing_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  nav_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  announcements_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tech_stack_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  screenshot_id UUID REFERENCES screenshots(id) ON DELETE SET NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. Competitor Changes
CREATE TABLE IF NOT EXISTS competitor_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  competitor_id UUID NOT NULL REFERENCES competitors(id) ON DELETE CASCADE,
  from_snapshot_id UUID NOT NULL REFERENCES website_snapshots(id) ON DELETE CASCADE,
  to_snapshot_id UUID NOT NULL REFERENCES website_snapshots(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('pricing', 'features', 'copy', 'navigation', 'announcements', 'redesign', 'positioning', 'tech_stack', 'general')),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  diff_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_positioning_summary TEXT,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  noise_filtered_count INTEGER NOT NULL DEFAULT 0,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 17. Reports
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('health', 'competitor', 'executive', 'regression')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_executive_summary TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  email_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 19. Usage Quotas
CREATE TABLE IF NOT EXISTS usage_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  period_key TEXT NOT NULL,
  runs_used INTEGER NOT NULL DEFAULT 0,
  runs_limit INTEGER NOT NULL DEFAULT 100,
  snapshots_used INTEGER NOT NULL DEFAULT 0,
  snapshots_limit INTEGER NOT NULL DEFAULT 100,
  monitors_limit INTEGER NOT NULL DEFAULT 25,
  reports_used INTEGER NOT NULL DEFAULT 0,
  reports_limit INTEGER NOT NULL DEFAULT 50,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, period_key)
);

-- 20. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  ip_address TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Operational Worker Heartbeats (non-tenant runtime health)
CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'playwright',
  status TEXT NOT NULL DEFAULT 'online',
  active_jobs INTEGER NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_workspace ON projects(workspace_id);
CREATE INDEX IF NOT EXISTS idx_websites_workspace ON websites(workspace_id);
CREATE INDEX IF NOT EXISTS idx_competitors_workspace ON competitors(workspace_id);
CREATE INDEX IF NOT EXISTS idx_test_runs_workspace_created ON test_runs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_runs_status ON test_runs(status);
CREATE INDEX IF NOT EXISTS idx_execution_steps_run ON execution_steps(run_id, step_number);
CREATE INDEX IF NOT EXISTS idx_findings_run ON findings(run_id, severity);
CREATE INDEX IF NOT EXISTS idx_findings_website ON findings(website_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_screenshots_run ON screenshots(run_id);
CREATE INDEX IF NOT EXISTS idx_monitoring_configs_due ON monitoring_configs(enabled, next_check_at);
CREATE INDEX IF NOT EXISTS idx_monitoring_events_config ON monitoring_events(config_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_website_snapshots_competitor ON website_snapshots(competitor_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_competitor_changes_competitor ON competitor_changes(competitor_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_workspace ON reports(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_workspace_unread ON notifications(workspace_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_workspace ON audit_logs(workspace_id, created_at DESC);

-- Helper function for RLS workspace access
CREATE OR REPLACE FUNCTION public.is_workspace_member(ws_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = ws_id AND user_id = auth.uid()
  );
$$;

-- Enable Row-Level Security on all tenant tables
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_suites ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE screenshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE website_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Workspace-scoped RLS Policies
CREATE POLICY workspaces_member_select ON workspaces FOR SELECT USING (public.is_workspace_member(id));
CREATE POLICY workspaces_owner_update ON workspaces FOR UPDATE USING (owner_id = auth.uid());
CREATE POLICY members_select ON workspace_members FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY projects_all ON projects FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY websites_all ON websites FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY competitors_all ON competitors FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY suites_all ON test_suites FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY cases_all ON test_cases FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY runs_all ON test_runs FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY steps_all ON execution_steps FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY findings_all ON findings FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY screenshots_all ON screenshots FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY monitoring_configs_all ON monitoring_configs FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY monitoring_events_all ON monitoring_events FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY snapshots_all ON website_snapshots FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY competitor_changes_all ON competitor_changes FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY reports_all ON reports FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY notifications_all ON notifications FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY usage_quotas_all ON usage_quotas FOR ALL USING (public.is_workspace_member(workspace_id));
CREATE POLICY audit_logs_select ON audit_logs FOR SELECT USING (public.is_workspace_member(workspace_id));

-- Retention policy cleanup function
CREATE OR REPLACE FUNCTION public.cleanup_expired_siteiq_artifacts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER := 0;
  part_count INTEGER := 0;
BEGIN
  DELETE FROM test_runs tr
  USING workspaces w
  WHERE tr.workspace_id = w.id
    AND tr.created_at < now() - (w.retention_days || ' days')::interval;
  GET DIAGNOSTICS part_count = ROW_COUNT;
  deleted_count := deleted_count + part_count;

  DELETE FROM monitoring_events me
  USING workspaces w
  WHERE me.workspace_id = w.id
    AND me.checked_at < now() - (w.retention_days || ' days')::interval;
  GET DIAGNOSTICS part_count = ROW_COUNT;
  deleted_count := deleted_count + part_count;

  RETURN deleted_count;
END;
$$;
