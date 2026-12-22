export const SQLITE_SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'starter',
  retention_days INTEGER NOT NULL DEFAULT 90,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  created_at TEXT NOT NULL,
  UNIQUE (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS websites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  is_authorized INTEGER NOT NULL DEFAULT 0,
  ownership_confirmed INTEGER NOT NULL DEFAULT 0,
  ownership_note TEXT NOT NULL DEFAULT '',
  encrypted_credentials TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitors (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  respect_robots_txt INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  last_snapshot_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_suites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  website_id TEXT NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'nl', 'custom')),
  nl_prompt TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  suite_id TEXT NOT NULL REFERENCES test_suites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  instruction TEXT NOT NULL,
  steps_json TEXT NOT NULL DEFAULT '[]',
  order_index INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  website_id TEXT NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  suite_id TEXT REFERENCES test_suites(id) ON DELETE SET NULL,
  triggered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'nl', 'custom', 'monitor')),
  nl_prompt TEXT,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'paused', 'completed', 'failed', 'stopped', 'blocked_by_captcha')),
  control_signal TEXT NOT NULL DEFAULT 'none' CHECK (control_signal IN ('none', 'pause', 'resume', 'stop')),
  current_action TEXT NOT NULL DEFAULT 'Queued for worker',
  provider TEXT NOT NULL DEFAULT 'playwright',
  worker_id TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 1,
  timeout_ms INTEGER NOT NULL DEFAULT 120000,
  lease_expires_at TEXT,
  health_score INTEGER,
  summary TEXT,
  ai_analysis_json TEXT,
  metrics_json TEXT,
  regression_from_run_id TEXT REFERENCES test_runs(id) ON DELETE SET NULL,
  regression_detected INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS screenshots (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES test_runs(id) ON DELETE CASCADE,
  snapshot_id TEXT,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  width INTEGER NOT NULL DEFAULT 1440,
  height INTEGER NOT NULL DEFAULT 900,
  byte_size INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL DEFAULT '',
  is_failure INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS execution_steps (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'passed', 'failed', 'skipped')),
  detail TEXT NOT NULL DEFAULT '',
  cursor_x INTEGER,
  cursor_y INTEGER,
  viewport_width INTEGER NOT NULL DEFAULT 1440,
  viewport_height INTEGER NOT NULL DEFAULT 900,
  screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  website_id TEXT NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  page_url TEXT NOT NULL,
  selector TEXT,
  screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
  ai_explanation TEXT,
  ai_fix TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitoring_configs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  website_id TEXT REFERENCES websites(id) ON DELETE CASCADE,
  competitor_id TEXT REFERENCES competitors(id) ON DELETE CASCADE,
  suite_id TEXT REFERENCES test_suites(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  check_type TEXT NOT NULL CHECK (check_type IN ('uptime', 'ssl', 'content', 'performance', 'competitor', 'regression')),
  frequency_minutes INTEGER NOT NULL DEFAULT 60,
  enabled INTEGER NOT NULL DEFAULT 1,
  retry_limit INTEGER NOT NULL DEFAULT 2,
  timeout_ms INTEGER NOT NULL DEFAULT 15000,
  alert_on_change INTEGER NOT NULL DEFAULT 1,
  alert_on_failure INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  next_check_at TEXT,
  last_status TEXT,
  last_content_hash TEXT,
  last_response_ms INTEGER,
  ssl_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitoring_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  config_id TEXT NOT NULL REFERENCES monitoring_configs(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('healthy', 'degraded', 'down', 'changed', 'error')),
  http_status INTEGER,
  response_ms INTEGER,
  ssl_days_remaining INTEGER,
  content_hash TEXT,
  content_changed INTEGER NOT NULL DEFAULT 0,
  regression_detected INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  checked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS website_snapshots (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  competitor_id TEXT NOT NULL REFERENCES competitors(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'completed', 'failed', 'blocked_by_robots')),
  robots_allowed INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  normalized_text_hash TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL DEFAULT '',
  normalized_text TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '[]',
  pricing_json TEXT NOT NULL DEFAULT '[]',
  nav_links_json TEXT NOT NULL DEFAULT '[]',
  announcements_json TEXT NOT NULL DEFAULT '[]',
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  screenshot_id TEXT REFERENCES screenshots(id) ON DELETE SET NULL,
  worker_id TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TEXT,
  captured_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_changes (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  competitor_id TEXT NOT NULL REFERENCES competitors(id) ON DELETE CASCADE,
  from_snapshot_id TEXT NOT NULL REFERENCES website_snapshots(id) ON DELETE CASCADE,
  to_snapshot_id TEXT NOT NULL REFERENCES website_snapshots(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('pricing', 'features', 'copy', 'navigation', 'announcements', 'redesign', 'positioning', 'tech_stack', 'general')),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  diff_json TEXT NOT NULL DEFAULT '{}',
  ai_positioning_summary TEXT,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  noise_filtered_count INTEGER NOT NULL DEFAULT 0,
  detected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('health', 'competitor', 'executive', 'regression')),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  ai_executive_summary TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  email_sent INTEGER NOT NULL DEFAULT 0,
  email_error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_quotas (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  period_key TEXT NOT NULL,
  runs_used INTEGER NOT NULL DEFAULT 0,
  runs_limit INTEGER NOT NULL DEFAULT 100,
  snapshots_used INTEGER NOT NULL DEFAULT 0,
  snapshots_limit INTEGER NOT NULL DEFAULT 100,
  monitors_limit INTEGER NOT NULL DEFAULT 25,
  reports_used INTEGER NOT NULL DEFAULT 0,
  reports_limit INTEGER NOT NULL DEFAULT 50,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, period_key)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  ip_address TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'playwright',
  status TEXT NOT NULL DEFAULT 'online',
  active_jobs INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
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
CREATE INDEX IF NOT EXISTS idx_findings_workspace_status_created ON findings(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_runs_website_status_created ON test_runs(workspace_id, website_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_runs_lease ON test_runs(status, lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_screenshots_workspace_run ON screenshots(workspace_id, run_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_test_cases_suite_order ON test_cases(workspace_id, suite_id, order_index ASC);
`;
