import type {
  AuditLogRecord,
  CompetitorChangeCategory,
  CompetitorChangeRecord,
  CompetitorRecord,
  ControlSignal,
  ExecutionStepRecord,
  FindingRecord,
  FindingSeverity,
  MonitoringConfigRecord,
  MonitoringEventRecord,
  MonitoringEventStatus,
  MonitorCheckType,
  NotificationRecord,
  ProjectRecord,
  ReportRecord,
  ReportType,
  RunMode,
  ScreenshotRecord,
  SessionRecord,
  StepStatus,
  TestCaseRecord,
  TestRunRecord,
  TestSuiteRecord,
  UsageQuotaRecord,
  UserRecord,
  WebsiteRecord,
  WebsiteSnapshotRecord,
  WorkerHeartbeatRecord,
  WorkspaceMemberRecord,
  WorkspaceRecord,
  WorkspaceRole,
} from "./types";

export interface SiteIQDatabase {
  readonly mode: "sqlite" | "supabase";

  // Users & Auth
  createUser(input: {
    id?: string;
    email: string;
    name: string;
    password_hash: string | null;
    auth_provider?: string;
  }): Promise<UserRecord>;
  getUserByEmail(email: string): Promise<UserRecord | null>;
  getUserById(id: string): Promise<UserRecord | null>;
  updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, "name" | "password_hash" | "avatar_url" | "auth_provider">>
  ): Promise<UserRecord | null>;
  createSession(input: {
    user_id: string;
    token_hash: string;
    expires_at: string;
    user_agent?: string;
  }): Promise<SessionRecord>;
  getSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  createPasswordResetToken(input: {
    user_id: string;
    token_hash: string;
    expires_at: string;
  }): Promise<void>;
  consumePasswordResetToken(tokenHash: string): Promise<string | null>;

  // Workspaces & Members
  createWorkspace(input: {
    name: string;
    slug: string;
    owner_id: string;
    plan?: string;
    retention_days?: number;
  }): Promise<WorkspaceRecord>;
  getWorkspaceById(id: string): Promise<WorkspaceRecord | null>;
  listWorkspacesForUser(userId: string): Promise<Array<WorkspaceRecord & { role: WorkspaceRole }>>;
  updateWorkspace(
    id: string,
    patch: Partial<Pick<WorkspaceRecord, "name" | "retention_days">>
  ): Promise<WorkspaceRecord | null>;
  getWorkspaceMembership(workspaceId: string, userId: string): Promise<WorkspaceMemberRecord | null>;
  listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]>;
  addWorkspaceMember(input: {
    workspace_id: string;
    user_id: string;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberRecord>;

  // Projects & Websites
  createProject(input: {
    workspace_id: string;
    name: string;
    description?: string;
  }): Promise<ProjectRecord>;
  listProjects(workspaceId: string): Promise<ProjectRecord[]>;
  getProject(workspaceId: string, id: string): Promise<ProjectRecord | null>;
  updateProject(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<ProjectRecord, "name" | "description">>
  ): Promise<ProjectRecord | null>;
  deleteProject(workspaceId: string, id: string): Promise<boolean>;

  createWebsite(input: {
    workspace_id: string;
    project_id: string;
    name: string;
    url: string;
    is_authorized: boolean;
    ownership_confirmed: boolean;
    ownership_note?: string;
    encrypted_credentials?: string | null;
  }): Promise<WebsiteRecord>;
  listWebsites(workspaceId: string, projectId?: string): Promise<WebsiteRecord[]>;
  getWebsite(workspaceId: string, id: string): Promise<WebsiteRecord | null>;
  updateWebsite(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        WebsiteRecord,
        "name" | "url" | "is_authorized" | "ownership_confirmed" | "ownership_note" | "encrypted_credentials"
      >
    >
  ): Promise<WebsiteRecord | null>;
  deleteWebsite(workspaceId: string, id: string): Promise<boolean>;

  // Test Suites & Test Cases
  createTestSuite(input: {
    workspace_id: string;
    project_id: string;
    website_id: string;
    name: string;
    description?: string;
    mode: "auto" | "nl" | "custom";
    nl_prompt?: string | null;
    config_json?: Record<string, unknown>;
  }): Promise<TestSuiteRecord>;
  listTestSuites(workspaceId: string, websiteId?: string): Promise<TestSuiteRecord[]>;
  getTestSuite(workspaceId: string, id: string): Promise<TestSuiteRecord | null>;
  deleteTestSuite(workspaceId: string, id: string): Promise<boolean>;

  createTestCase(input: {
    workspace_id: string;
    suite_id: string;
    name: string;
    instruction: string;
    steps_json?: unknown[];
    order_index?: number;
    enabled?: boolean;
  }): Promise<TestCaseRecord>;
  listTestCases(workspaceId: string, suiteId: string): Promise<TestCaseRecord[]>;
  listTestCasesForSuites(
    workspaceId: string,
    suiteIds: string[]
  ): Promise<Map<string, TestCaseRecord[]>>;
  deleteTestCase(workspaceId: string, id: string): Promise<boolean>;

  // Test Runs, Steps, Findings, Screenshots
  createTestRun(input: {
    workspace_id: string;
    project_id: string;
    website_id: string;
    suite_id?: string | null;
    triggered_by?: string | null;
    mode: RunMode;
    nl_prompt?: string | null;
    target_url: string;
    provider?: string;
    regression_from_run_id?: string | null;
    max_retries?: number;
    timeout_ms?: number;
  }): Promise<TestRunRecord>;
  getTestRun(workspaceId: string, id: string): Promise<TestRunRecord | null>;
  getTestRunByIdUnsafe(id: string): Promise<TestRunRecord | null>;
  listTestRuns(
    workspaceId: string,
    opts?: { websiteId?: string; status?: string; limit?: number; offset?: number }
  ): Promise<{ items: TestRunRecord[]; total: number }>;
  getPreviousCompletedRun(
    workspaceId: string,
    websiteId: string,
    excludeRunId: string
  ): Promise<TestRunRecord | null>;
  claimNextQueuedTestRun(workerId?: string, leaseSeconds?: number): Promise<TestRunRecord | null>;
  renewRunLease(runId: string, leaseSeconds?: number): Promise<void>;
  recoverStaleRuns(): Promise<{ requeued: number; failed: number }>;
  requeueRunForRetry(runId: string, reason: string): Promise<boolean>;
  updateTestRun(
    id: string,
    patch: Partial<
      Pick<
        TestRunRecord,
        | "status"
        | "control_signal"
        | "current_action"
        | "worker_id"
        | "attempt_count"
        | "lease_expires_at"
        | "health_score"
        | "summary"
        | "ai_analysis_json"
        | "metrics_json"
        | "regression_from_run_id"
        | "regression_detected"
        | "started_at"
        | "completed_at"
      >
    >
  ): Promise<TestRunRecord | null>;
  setRunControlSignal(
    workspaceId: string,
    id: string,
    signal: ControlSignal
  ): Promise<TestRunRecord | null>;

  createExecutionStep(input: {
    workspace_id: string;
    run_id: string;
    step_number: number;
    action: string;
    target?: string;
    status: StepStatus;
    detail?: string;
    cursor_x?: number | null;
    cursor_y?: number | null;
    viewport_width?: number;
    viewport_height?: number;
    screenshot_id?: string | null;
    duration_ms?: number;
    meta_json?: ExecutionStepRecord["meta_json"];
  }): Promise<ExecutionStepRecord>;
  updateExecutionStep(
    id: string,
    patch: Partial<
      Pick<
        ExecutionStepRecord,
        "status" | "detail" | "cursor_x" | "cursor_y" | "screenshot_id" | "duration_ms"
      >
    >
  ): Promise<ExecutionStepRecord | null>;
  listExecutionSteps(workspaceId: string, runId: string): Promise<ExecutionStepRecord[]>;

  createFinding(input: {
    workspace_id: string;
    run_id: string;
    website_id: string;
    category: string;
    severity: FindingSeverity;
    title: string;
    description: string;
    evidence_json?: Record<string, unknown>;
    page_url: string;
    selector?: string | null;
    screenshot_id?: string | null;
    ai_explanation?: string | null;
    ai_fix?: string | null;
  }): Promise<FindingRecord>;
  listFindingsForRun(workspaceId: string, runId: string): Promise<FindingRecord[]>;
  listFindingsForWorkspace(
    workspaceId: string,
    opts?: { websiteId?: string; severity?: string; limit?: number }
  ): Promise<FindingRecord[]>;
  updateFinding(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<FindingRecord, "status" | "ai_explanation" | "ai_fix">>
  ): Promise<FindingRecord | null>;

  createScreenshot(input: {
    workspace_id: string;
    run_id?: string | null;
    snapshot_id?: string | null;
    storage_key: string;
    mime_type?: string;
    width: number;
    height: number;
    byte_size: number;
    label: string;
    is_failure?: boolean;
  }): Promise<ScreenshotRecord>;
  getScreenshot(workspaceId: string, id: string): Promise<ScreenshotRecord | null>;
  listScreenshotsForRun(workspaceId: string, runId: string): Promise<ScreenshotRecord[]>;
  listScreenshotsForRuns(workspaceId: string, runIds: string[]): Promise<ScreenshotRecord[]>;

  // Competitors & Snapshots
  createCompetitor(input: {
    workspace_id: string;
    project_id?: string | null;
    name: string;
    url: string;
    industry?: string;
    notes?: string;
    respect_robots_txt?: boolean;
  }): Promise<CompetitorRecord>;
  listCompetitors(workspaceId: string): Promise<CompetitorRecord[]>;
  getCompetitor(workspaceId: string, id: string): Promise<CompetitorRecord | null>;
  updateCompetitor(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        CompetitorRecord,
        "name" | "url" | "industry" | "notes" | "respect_robots_txt" | "status" | "last_snapshot_at"
      >
    >
  ): Promise<CompetitorRecord | null>;
  deleteCompetitor(workspaceId: string, id: string): Promise<boolean>;

  createWebsiteSnapshot(input: {
    workspace_id: string;
    competitor_id: string;
    url: string;
    status: "queued" | "completed" | "failed" | "blocked_by_robots";
    robots_allowed?: boolean;
    title?: string;
    meta_description?: string;
    normalized_text_hash?: string;
    raw_text?: string;
    normalized_text?: string;
    sections_json?: Array<{ heading: string; text: string }>;
    pricing_json?: Array<{ plan: string; price: string; context: string }>;
    nav_links_json?: Array<{ text: string; href: string }>;
    announcements_json?: string[];
    tech_stack_json?: string[];
    screenshot_id?: string | null;
  }): Promise<WebsiteSnapshotRecord>;
  getWebsiteSnapshot(workspaceId: string, id: string): Promise<WebsiteSnapshotRecord | null>;
  listWebsiteSnapshots(workspaceId: string, competitorId: string): Promise<WebsiteSnapshotRecord[]>;
  claimNextQueuedSnapshot(
    workerId?: string,
    leaseSeconds?: number
  ): Promise<WebsiteSnapshotRecord | null>;
  updateWebsiteSnapshot(
    id: string,
    patch: Partial<
      Pick<
        WebsiteSnapshotRecord,
        | "status"
        | "robots_allowed"
        | "title"
        | "meta_description"
        | "normalized_text_hash"
        | "raw_text"
        | "normalized_text"
        | "sections_json"
        | "pricing_json"
        | "nav_links_json"
        | "announcements_json"
        | "tech_stack_json"
        | "screenshot_id"
        | "captured_at"
      >
    >
  ): Promise<WebsiteSnapshotRecord | null>;

  createCompetitorChange(input: {
    workspace_id: string;
    competitor_id: string;
    from_snapshot_id: string;
    to_snapshot_id: string;
    category: CompetitorChangeCategory;
    severity: "critical" | "high" | "medium" | "low";
    title: string;
    summary: string;
    diff_json: Record<string, unknown>;
    ai_positioning_summary?: string | null;
    evidence_json?: Record<string, unknown>;
    noise_filtered_count?: number;
  }): Promise<CompetitorChangeRecord>;
  listCompetitorChanges(
    workspaceId: string,
    competitorId?: string,
    limit?: number
  ): Promise<CompetitorChangeRecord[]>;

  // Monitoring
  createMonitoringConfig(input: {
    workspace_id: string;
    website_id?: string | null;
    competitor_id?: string | null;
    suite_id?: string | null;
    name: string;
    check_type: MonitorCheckType;
    frequency_minutes: number;
    enabled?: boolean;
    retry_limit?: number;
    timeout_ms?: number;
    alert_on_change?: boolean;
    alert_on_failure?: boolean;
  }): Promise<MonitoringConfigRecord>;
  listMonitoringConfigs(workspaceId: string): Promise<MonitoringConfigRecord[]>;
  getMonitoringConfig(workspaceId: string, id: string): Promise<MonitoringConfigRecord | null>;
  /**
   * Takes the longest-waiting enabled monitor due by `cutoffIso` and holds it for a short while,
   * so that no other pass can take it too. Null when nothing is due.
   */
  claimDueMonitoringConfig(cutoffIso: string): Promise<MonitoringConfigRecord | null>;
  updateMonitoringConfig(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        MonitoringConfigRecord,
        | "name"
        | "frequency_minutes"
        | "enabled"
        | "retry_limit"
        | "timeout_ms"
        | "alert_on_change"
        | "alert_on_failure"
        | "last_checked_at"
        | "next_check_at"
        | "last_status"
        | "last_content_hash"
        | "last_response_ms"
        | "ssl_expires_at"
      >
    >
  ): Promise<MonitoringConfigRecord | null>;
  deleteMonitoringConfig(workspaceId: string, id: string): Promise<boolean>;

  createMonitoringEvent(input: {
    workspace_id: string;
    config_id: string;
    status: MonitoringEventStatus;
    http_status?: number | null;
    response_ms?: number | null;
    ssl_days_remaining?: number | null;
    content_hash?: string | null;
    content_changed?: boolean;
    regression_detected?: boolean;
    error_message?: string | null;
    details_json?: Record<string, unknown>;
  }): Promise<MonitoringEventRecord>;
  listMonitoringEvents(
    workspaceId: string,
    configId?: string,
    limit?: number
  ): Promise<MonitoringEventRecord[]>;

  // Reports
  createReport(input: {
    workspace_id: string;
    project_id?: string | null;
    title: string;
    report_type: ReportType;
    period_start: string;
    period_end: string;
    payload_json: Record<string, unknown>;
    ai_executive_summary: string;
    created_by?: string | null;
  }): Promise<ReportRecord>;
  listReports(workspaceId: string): Promise<ReportRecord[]>;
  getReport(workspaceId: string, id: string): Promise<ReportRecord | null>;

  // Notifications
  createNotification(input: {
    workspace_id: string;
    user_id?: string | null;
    type: string;
    severity: FindingSeverity;
    title: string;
    message: string;
    entity_type?: string | null;
    entity_id?: string | null;
    email_sent?: boolean;
    email_error?: string | null;
  }): Promise<NotificationRecord>;
  listNotifications(
    workspaceId: string,
    opts?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationRecord[]>;
  markNotificationRead(workspaceId: string, id: string, isRead: boolean): Promise<boolean>;
  markAllNotificationsRead(workspaceId: string): Promise<void>;

  // Quotas, Audit Logs, Heartbeats, Retention
  getOrCreateQuota(workspaceId: string, periodKey: string): Promise<UsageQuotaRecord>;
  incrementQuotaUsage(
    workspaceId: string,
    periodKey: string,
    field: "runs_used" | "snapshots_used" | "reports_used"
  ): Promise<UsageQuotaRecord>;
  createAuditLog(input: {
    workspace_id: string;
    user_id?: string | null;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    ip_address?: string | null;
    metadata_json?: Record<string, unknown>;
  }): Promise<AuditLogRecord>;
  listAuditLogs(workspaceId: string, limit?: number): Promise<AuditLogRecord[]>;
  upsertWorkerHeartbeat(input: {
    worker_id: string;
    provider: string;
    status: string;
    active_jobs: number;
    metadata_json?: Record<string, unknown>;
  }): Promise<void>;
  listWorkerHeartbeats(): Promise<WorkerHeartbeatRecord[]>;
  cleanupExpiredArtifacts(): Promise<number>;
  checkDbRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<{
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
    backend: "postgres" | "sqlite";
  }>;
}
