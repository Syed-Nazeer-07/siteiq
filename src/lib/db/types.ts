export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";
export type RunMode = "auto" | "nl" | "custom" | "monitor";
export type RunStatus =
  | "queued"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "stopped"
  | "blocked_by_captcha";
export type ControlSignal = "none" | "pause" | "resume" | "stop";
export type StepStatus = "pending" | "running" | "passed" | "failed" | "skipped";
export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";
export type MonitorCheckType =
  | "uptime"
  | "ssl"
  | "content"
  | "performance"
  | "competitor"
  | "regression";
export type MonitorEventStatus =
  | "healthy"
  | "degraded"
  | "down"
  | "changed"
  | "error";
export type MonitoringEventStatus = MonitorEventStatus;
export type CompetitorChangeCategory =
  | "pricing"
  | "features"
  | "copy"
  | "navigation"
  | "announcements"
  | "redesign"
  | "positioning"
  | "tech_stack"
  | "general";
export type ReportType = "health" | "competitor" | "executive" | "regression";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  auth_provider: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  plan: string;
  retention_days: number;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  created_at: string;
  user_email?: string;
  user_name?: string;
}

export interface ProjectRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface WebsiteRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  name: string;
  url: string;
  is_authorized: boolean;
  ownership_confirmed: boolean;
  ownership_note: string;
  encrypted_credentials: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompetitorRecord {
  id: string;
  workspace_id: string;
  project_id: string | null;
  name: string;
  url: string;
  industry: string;
  notes: string;
  respect_robots_txt: boolean;
  status: string;
  last_snapshot_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TestSuiteRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  website_id: string;
  name: string;
  description: string;
  mode: "auto" | "nl" | "custom";
  nl_prompt: string | null;
  config_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface TestCaseRecord {
  id: string;
  workspace_id: string;
  suite_id: string;
  name: string;
  instruction: string;
  steps_json: unknown[];
  order_index: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface RunMetrics {
  ttfbMs?: number;
  domContentLoadedMs?: number;
  loadEventMs?: number;
  lcpMs?: number;
  cls?: number;
  pagesCrawled?: number;
  linksChecked?: number;
  brokenLinks?: number;
  brokenImages?: number;
  jsErrors?: number;
  failedRequests?: number;
  a11yIssues?: number;
  responsiveIssues?: number;
  redirectsDetected?: number;
  /** Linked pages left out because the run was close to its time limit. */
  pagesSkippedForTime?: number;
  /** A sign-in form the run came across, so the results can ask for a test account. */
  signInPage?: string;
  /** Unset when no sign-in was tried. */
  signedIn?: boolean;
  /** Set when a run finishes; see lib/verdict. */
  verdict?: "passed" | "failed" | "incomplete";
}

export interface TestRunRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  website_id: string;
  suite_id: string | null;
  triggered_by: string | null;
  mode: RunMode;
  nl_prompt: string | null;
  target_url: string;
  status: RunStatus;
  control_signal: ControlSignal;
  current_action: string;
  provider: string;
  worker_id: string | null;
  attempt_count: number;
  max_retries: number;
  timeout_ms: number;
  lease_expires_at: string | null;
  health_score: number | null;
  summary: string | null;
  ai_analysis_json: Record<string, unknown> | null;
  metrics_json: RunMetrics | null;
  regression_from_run_id: string | null;
  regression_detected: boolean;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

/** What the step's screenshot shows. Coordinates are CSS pixels in the recorded viewport. */
export interface StepMeta {
  url?: string;
  title?: string;
  box?: { x: number; y: number; width: number; height: number } | null;
}

export interface ExecutionStepRecord {
  meta_json?: StepMeta | null;
  id: string;
  workspace_id: string;
  run_id: string;
  step_number: number;
  action: string;
  target: string;
  status: StepStatus;
  detail: string;
  cursor_x: number | null;
  cursor_y: number | null;
  viewport_width: number;
  viewport_height: number;
  screenshot_id: string | null;
  duration_ms: number;
  created_at: string;
}

export interface FindingRecord {
  id: string;
  workspace_id: string;
  run_id: string;
  website_id: string;
  category: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  evidence_json: Record<string, unknown>;
  page_url: string;
  selector: string | null;
  screenshot_id: string | null;
  ai_explanation: string | null;
  ai_fix: string | null;
  status: "open" | "resolved" | "ignored";
  created_at: string;
}

export interface ScreenshotRecord {
  id: string;
  workspace_id: string;
  run_id: string | null;
  snapshot_id: string | null;
  storage_key: string;
  mime_type: string;
  width: number;
  height: number;
  byte_size: number;
  label: string;
  is_failure: boolean;
  created_at: string;
}

export interface MonitoringConfigRecord {
  id: string;
  workspace_id: string;
  website_id: string | null;
  competitor_id: string | null;
  suite_id: string | null;
  name: string;
  check_type: MonitorCheckType;
  frequency_minutes: number;
  enabled: boolean;
  retry_limit: number;
  timeout_ms: number;
  alert_on_change: boolean;
  alert_on_failure: boolean;
  last_checked_at: string | null;
  next_check_at: string | null;
  last_status: string | null;
  last_content_hash: string | null;
  last_response_ms: number | null;
  ssl_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonitoringEventRecord {
  id: string;
  workspace_id: string;
  config_id: string;
  status: MonitorEventStatus;
  http_status: number | null;
  response_ms: number | null;
  ssl_days_remaining: number | null;
  content_hash: string | null;
  content_changed: boolean;
  regression_detected: boolean;
  error_message: string | null;
  details_json: Record<string, unknown>;
  checked_at: string;
}

export interface WebsiteSnapshotRecord {
  id: string;
  workspace_id: string;
  competitor_id: string;
  url: string;
  status: "queued" | "completed" | "failed" | "blocked_by_robots";
  robots_allowed: boolean;
  title: string;
  meta_description: string;
  normalized_text_hash: string;
  raw_text: string;
  normalized_text: string;
  sections_json: Array<{ heading: string; text: string }>;
  pricing_json: Array<{ plan: string; price: string; context: string }>;
  nav_links_json: Array<{ text: string; href: string }>;
  announcements_json: string[];
  tech_stack_json: string[];
  screenshot_id: string | null;
  worker_id?: string | null;
  attempt_count?: number;
  lease_expires_at?: string | null;
  captured_at: string;
}

export interface CompetitorChangeRecord {
  id: string;
  workspace_id: string;
  competitor_id: string;
  from_snapshot_id: string;
  to_snapshot_id: string;
  category: CompetitorChangeCategory;
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  summary: string;
  diff_json: Record<string, unknown>;
  ai_positioning_summary: string | null;
  evidence_json: Record<string, unknown>;
  noise_filtered_count: number;
  detected_at: string;
}

export interface ReportRecord {
  id: string;
  workspace_id: string;
  project_id: string | null;
  title: string;
  report_type: ReportType;
  period_start: string;
  period_end: string;
  payload_json: Record<string, unknown>;
  ai_executive_summary: string;
  created_by: string | null;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  workspace_id: string;
  user_id: string | null;
  type: string;
  severity: FindingSeverity;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  email_sent: boolean;
  email_error: string | null;
  created_at: string;
}

export interface UsageQuotaRecord {
  id: string;
  workspace_id: string;
  period_key: string;
  runs_used: number;
  runs_limit: number;
  snapshots_used: number;
  snapshots_limit: number;
  monitors_limit: number;
  reports_used: number;
  reports_limit: number;
  updated_at: string;
}

export interface AuditLogRecord {
  id: string;
  workspace_id: string;
  user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface SessionRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
  user_agent: string;
}

export interface WorkerHeartbeatRecord {
  worker_id: string;
  provider: string;
  status: string;
  active_jobs: number;
  last_seen_at: string;
  metadata_json: Record<string, unknown>;
}
