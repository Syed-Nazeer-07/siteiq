import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { SiteIQDatabase } from "./interface";
import { SQLITE_SCHEMA_SQL } from "./schema-sqlite";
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
  RunMetrics,
  RunMode,
  RunStatus,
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

interface SqliteStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

function loadSqliteConstructor(): new (path: string) => SqliteDatabaseLike {
  const getBuiltin = (
    process as unknown as {
      getBuiltinModule?: (id: string) => { DatabaseSync: new (path: string) => SqliteDatabaseLike };
    }
  ).getBuiltinModule;
  if (typeof getBuiltin === "function") {
    const mod = getBuiltin("node:sqlite");
    if (mod?.DatabaseSync) return mod.DatabaseSync;
  }
  const dynamicRequire = eval("require") as NodeRequire;
  const mod = dynamicRequire("node:sqlite") as {
    DatabaseSync: new (path: string) => SqliteDatabaseLike;
  };
  return mod.DatabaseSync;
}

function nowIso(): string {
  return new Date().toISOString();
}

function uuid(): string {
  return crypto.randomUUID();
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "object") return val as T;
  if (typeof val !== "string") return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function toBool(val: unknown): boolean {
  return val === 1 || val === true || val === "1" || val === "true";
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    password_hash: row.password_hash ? String(row.password_hash) : null,
    auth_provider: String(row.auth_provider ?? "email"),
    avatar_url: row.avatar_url ? String(row.avatar_url) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapWorkspace(row: Record<string, unknown>): WorkspaceRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    owner_id: String(row.owner_id),
    plan: String(row.plan),
    retention_days: Number(row.retention_days ?? 90),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapWebsite(row: Record<string, unknown>): WebsiteRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    project_id: String(row.project_id),
    name: String(row.name),
    url: String(row.url),
    is_authorized: toBool(row.is_authorized),
    ownership_confirmed: toBool(row.ownership_confirmed),
    ownership_note: String(row.ownership_note ?? ""),
    encrypted_credentials: row.encrypted_credentials ? String(row.encrypted_credentials) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapCompetitor(row: Record<string, unknown>): CompetitorRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    project_id: row.project_id ? String(row.project_id) : null,
    name: String(row.name),
    url: String(row.url),
    industry: String(row.industry ?? ""),
    notes: String(row.notes ?? ""),
    respect_robots_txt: toBool(row.respect_robots_txt),
    status: String(row.status ?? "active"),
    last_snapshot_at: row.last_snapshot_at ? String(row.last_snapshot_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapTestSuite(row: Record<string, unknown>): TestSuiteRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    project_id: String(row.project_id),
    website_id: String(row.website_id),
    name: String(row.name),
    description: String(row.description ?? ""),
    mode: String(row.mode) as "auto" | "nl" | "custom",
    nl_prompt: row.nl_prompt ? String(row.nl_prompt) : null,
    config_json: parseJson<Record<string, unknown>>(row.config_json, {}),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapTestCase(row: Record<string, unknown>): TestCaseRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    suite_id: String(row.suite_id),
    name: String(row.name),
    instruction: String(row.instruction),
    steps_json: parseJson<unknown[]>(row.steps_json, []),
    order_index: Number(row.order_index ?? 0),
    enabled: toBool(row.enabled),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapTestRun(row: Record<string, unknown>): TestRunRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    project_id: String(row.project_id),
    website_id: String(row.website_id),
    suite_id: row.suite_id ? String(row.suite_id) : null,
    triggered_by: row.triggered_by ? String(row.triggered_by) : null,
    mode: String(row.mode) as RunMode,
    nl_prompt: row.nl_prompt ? String(row.nl_prompt) : null,
    target_url: String(row.target_url),
    status: String(row.status) as RunStatus,
    control_signal: String(row.control_signal ?? "none") as ControlSignal,
    current_action: String(row.current_action ?? ""),
    provider: String(row.provider ?? "playwright"),
    worker_id: row.worker_id ? String(row.worker_id) : null,
    attempt_count: Number(row.attempt_count ?? 0),
    max_retries: Number(row.max_retries ?? 1),
    timeout_ms: Number(row.timeout_ms ?? 120000),
    lease_expires_at: row.lease_expires_at ? String(row.lease_expires_at) : null,
    health_score: row.health_score !== null && row.health_score !== undefined ? Number(row.health_score) : null,
    summary: row.summary ? String(row.summary) : null,
    ai_analysis_json: row.ai_analysis_json ? parseJson<Record<string, unknown>>(row.ai_analysis_json, {}) : null,
    metrics_json: row.metrics_json ? parseJson<RunMetrics>(row.metrics_json, {}) : null,
    regression_from_run_id: row.regression_from_run_id ? String(row.regression_from_run_id) : null,
    regression_detected: toBool(row.regression_detected),
    started_at: row.started_at ? String(row.started_at) : null,
    completed_at: row.completed_at ? String(row.completed_at) : null,
    created_at: String(row.created_at),
  };
}

function mapExecutionStep(row: Record<string, unknown>): ExecutionStepRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    run_id: String(row.run_id),
    step_number: Number(row.step_number),
    action: String(row.action),
    target: String(row.target ?? ""),
    status: String(row.status) as StepStatus,
    detail: String(row.detail ?? ""),
    cursor_x: row.cursor_x !== null && row.cursor_x !== undefined ? Number(row.cursor_x) : null,
    cursor_y: row.cursor_y !== null && row.cursor_y !== undefined ? Number(row.cursor_y) : null,
    viewport_width: Number(row.viewport_width ?? 1440),
    viewport_height: Number(row.viewport_height ?? 900),
    screenshot_id: row.screenshot_id ? String(row.screenshot_id) : null,
    duration_ms: Number(row.duration_ms ?? 0),
    meta_json: row.meta_json ? (JSON.parse(String(row.meta_json)) as ExecutionStepRecord["meta_json"]) : null,
    created_at: String(row.created_at),
  };
}

function mapFinding(row: Record<string, unknown>): FindingRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    run_id: String(row.run_id),
    website_id: String(row.website_id),
    category: String(row.category),
    severity: String(row.severity) as FindingSeverity,
    title: String(row.title),
    description: String(row.description),
    evidence_json: parseJson<Record<string, unknown>>(row.evidence_json, {}),
    page_url: String(row.page_url),
    selector: row.selector ? String(row.selector) : null,
    screenshot_id: row.screenshot_id ? String(row.screenshot_id) : null,
    ai_explanation: row.ai_explanation ? String(row.ai_explanation) : null,
    ai_fix: row.ai_fix ? String(row.ai_fix) : null,
    status: String(row.status ?? "open") as "open" | "resolved" | "ignored",
    created_at: String(row.created_at),
  };
}

function mapScreenshot(row: Record<string, unknown>): ScreenshotRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    run_id: row.run_id ? String(row.run_id) : null,
    snapshot_id: row.snapshot_id ? String(row.snapshot_id) : null,
    storage_key: String(row.storage_key),
    mime_type: String(row.mime_type ?? "image/png"),
    width: Number(row.width ?? 1440),
    height: Number(row.height ?? 900),
    byte_size: Number(row.byte_size ?? 0),
    label: String(row.label ?? ""),
    is_failure: toBool(row.is_failure),
    created_at: String(row.created_at),
  };
}

function mapMonitoringConfig(row: Record<string, unknown>): MonitoringConfigRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    website_id: row.website_id ? String(row.website_id) : null,
    competitor_id: row.competitor_id ? String(row.competitor_id) : null,
    suite_id: row.suite_id ? String(row.suite_id) : null,
    name: String(row.name),
    check_type: String(row.check_type) as MonitorCheckType,
    frequency_minutes: Number(row.frequency_minutes ?? 60),
    enabled: toBool(row.enabled),
    retry_limit: Number(row.retry_limit ?? 2),
    timeout_ms: Number(row.timeout_ms ?? 15000),
    alert_on_change: toBool(row.alert_on_change),
    alert_on_failure: toBool(row.alert_on_failure),
    last_checked_at: row.last_checked_at ? String(row.last_checked_at) : null,
    next_check_at: row.next_check_at ? String(row.next_check_at) : null,
    last_status: row.last_status ? String(row.last_status) : null,
    last_content_hash: row.last_content_hash ? String(row.last_content_hash) : null,
    last_response_ms:
      row.last_response_ms !== null && row.last_response_ms !== undefined
        ? Number(row.last_response_ms)
        : null,
    ssl_expires_at: row.ssl_expires_at ? String(row.ssl_expires_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapMonitoringEvent(row: Record<string, unknown>): MonitoringEventRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    config_id: String(row.config_id),
    status: String(row.status) as MonitoringEventStatus,
    http_status:
      row.http_status !== null && row.http_status !== undefined ? Number(row.http_status) : null,
    response_ms:
      row.response_ms !== null && row.response_ms !== undefined ? Number(row.response_ms) : null,
    ssl_days_remaining:
      row.ssl_days_remaining !== null && row.ssl_days_remaining !== undefined
        ? Number(row.ssl_days_remaining)
        : null,
    content_hash: row.content_hash ? String(row.content_hash) : null,
    content_changed: toBool(row.content_changed),
    regression_detected: toBool(row.regression_detected),
    error_message: row.error_message ? String(row.error_message) : null,
    details_json: parseJson<Record<string, unknown>>(row.details_json, {}),
    checked_at: String(row.checked_at),
  };
}

function mapSnapshot(row: Record<string, unknown>): WebsiteSnapshotRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    competitor_id: String(row.competitor_id),
    url: String(row.url),
    status: String(row.status) as WebsiteSnapshotRecord["status"],
    robots_allowed: toBool(row.robots_allowed),
    title: String(row.title ?? ""),
    meta_description: String(row.meta_description ?? ""),
    normalized_text_hash: String(row.normalized_text_hash ?? ""),
    raw_text: String(row.raw_text ?? ""),
    normalized_text: String(row.normalized_text ?? ""),
    sections_json: parseJson<Array<{ heading: string; text: string }>>(row.sections_json, []),
    pricing_json: parseJson<Array<{ plan: string; price: string; context: string }>>(
      row.pricing_json,
      []
    ),
    nav_links_json: parseJson<Array<{ text: string; href: string }>>(row.nav_links_json, []),
    announcements_json: parseJson<string[]>(row.announcements_json, []),
    tech_stack_json: parseJson<string[]>(row.tech_stack_json, []),
    screenshot_id: row.screenshot_id ? String(row.screenshot_id) : null,
    captured_at: String(row.captured_at),
  };
}

function mapCompetitorChange(row: Record<string, unknown>): CompetitorChangeRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    competitor_id: String(row.competitor_id),
    from_snapshot_id: String(row.from_snapshot_id),
    to_snapshot_id: String(row.to_snapshot_id),
    category: String(row.category) as CompetitorChangeCategory,
    severity: String(row.severity) as CompetitorChangeRecord["severity"],
    title: String(row.title),
    summary: String(row.summary),
    diff_json: parseJson<Record<string, unknown>>(row.diff_json, {}),
    ai_positioning_summary: row.ai_positioning_summary
      ? String(row.ai_positioning_summary)
      : null,
    evidence_json: parseJson<Record<string, unknown>>(row.evidence_json, {}),
    noise_filtered_count: Number(row.noise_filtered_count ?? 0),
    detected_at: String(row.detected_at),
  };
}

function mapReport(row: Record<string, unknown>): ReportRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    project_id: row.project_id ? String(row.project_id) : null,
    title: String(row.title),
    report_type: String(row.report_type) as ReportType,
    period_start: String(row.period_start),
    period_end: String(row.period_end),
    payload_json: parseJson<Record<string, unknown>>(row.payload_json, {}),
    ai_executive_summary: String(row.ai_executive_summary ?? ""),
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: String(row.created_at),
  };
}

function mapNotification(row: Record<string, unknown>): NotificationRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    user_id: row.user_id ? String(row.user_id) : null,
    type: String(row.type),
    severity: String(row.severity) as FindingSeverity,
    title: String(row.title),
    message: String(row.message),
    entity_type: row.entity_type ? String(row.entity_type) : null,
    entity_id: row.entity_id ? String(row.entity_id) : null,
    is_read: toBool(row.is_read),
    email_sent: toBool(row.email_sent),
    email_error: row.email_error ? String(row.email_error) : null,
    created_at: String(row.created_at),
  };
}

export class SqliteSiteIQDatabase implements SiteIQDatabase {
  readonly mode = "sqlite" as const;
  private db: SqliteDatabaseLike;

  constructor(dbPath?: string) {
    const targetPath =
      dbPath ??
      process.env.SITEIQ_DB_PATH ??
      path.resolve(process.cwd(), "data", "siteiq.db");
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const DatabaseSync = loadSqliteConstructor();
    this.db = new DatabaseSync(targetPath);
    this.db.exec(SQLITE_SCHEMA_SQL);
    this.ensureColumn("test_runs", "worker_id", "TEXT");
    this.ensureColumn("test_runs", "attempt_count", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("test_runs", "max_retries", "INTEGER NOT NULL DEFAULT 1");
    this.ensureColumn("test_runs", "timeout_ms", "INTEGER NOT NULL DEFAULT 120000");
    this.ensureColumn("test_runs", "lease_expires_at", "TEXT");
    this.ensureColumn("website_snapshots", "worker_id", "TEXT");
    this.ensureColumn("website_snapshots", "attempt_count", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("website_snapshots", "lease_expires_at", "TEXT");
    this.ensureColumn("execution_steps", "meta_json", "TEXT");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => String(c.name) === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  close(): void {
    this.db.close();
  }

  async createUser(input: {
    id?: string;
    email: string;
    name: string;
    password_hash: string | null;
    auth_provider?: string;
  }): Promise<UserRecord> {
    const id = input.id ?? uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, auth_provider, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.email.toLowerCase().trim(),
        input.name.trim(),
        input.password_hash,
        input.auth_provider ?? "email",
        ts,
        ts
      );
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create user");
    return mapUser(row);
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM users WHERE lower(email) = lower(?)")
      .get(email.trim());
    return row ? mapUser(row) : null;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    return row ? mapUser(row) : null;
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, "name" | "password_hash" | "avatar_url" | "auth_provider">>
  ): Promise<UserRecord | null> {
    const existing = await this.getUserById(id);
    if (!existing) return null;
    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE users SET name = ?, password_hash = ?, avatar_url = ?, auth_provider = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.password_hash !== undefined ? patch.password_hash : existing.password_hash,
        patch.avatar_url !== undefined ? patch.avatar_url : existing.avatar_url,
        patch.auth_provider ?? existing.auth_provider,
        ts,
        id
      );
    return this.getUserById(id);
  }

  async createSession(input: {
    user_id: string;
    token_hash: string;
    expires_at: string;
    user_agent?: string;
  }): Promise<SessionRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.user_id, input.token_hash, input.expires_at, ts, input.user_agent ?? "");
    return {
      id,
      user_id: input.user_id,
      token_hash: input.token_hash,
      expires_at: input.expires_at,
      created_at: ts,
      user_agent: input.user_agent ?? "",
    };
  }

  async getSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM sessions WHERE token_hash = ?")
      .get(tokenHash);
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      token_hash: String(row.token_hash),
      expires_at: String(row.expires_at),
      created_at: String(row.created_at),
      user_agent: String(row.user_agent ?? ""),
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  }

  async createPasswordResetToken(input: {
    user_id: string;
    token_hash: string;
    expires_at: string;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(uuid(), input.user_id, input.token_hash, input.expires_at, nowIso());
  }

  async consumePasswordResetToken(tokenHash: string): Promise<string | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL`
      )
      .get(tokenHash);
    if (!row) return null;
    if (new Date(String(row.expires_at)).getTime() < Date.now()) {
      return null;
    }
    this.db
      .prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?")
      .run(nowIso(), String(row.id));
    return String(row.user_id);
  }

  async createWorkspace(input: {
    name: string;
    slug: string;
    owner_id: string;
    plan?: string;
    retention_days?: number;
  }): Promise<WorkspaceRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO workspaces (id, name, slug, owner_id, plan, retention_days, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        input.slug,
        input.owner_id,
        input.plan ?? "starter",
        input.retention_days ?? 90,
        ts,
        ts
      );
    await this.addWorkspaceMember({
      workspace_id: id,
      user_id: input.owner_id,
      role: "owner",
    });
    const row = this.db.prepare("SELECT * FROM workspaces WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create workspace");
    return mapWorkspace(row);
  }

  async getWorkspaceById(id: string): Promise<WorkspaceRecord | null> {
    const row = this.db.prepare("SELECT * FROM workspaces WHERE id = ?").get(id);
    return row ? mapWorkspace(row) : null;
  }

  async listWorkspacesForUser(
    userId: string
  ): Promise<Array<WorkspaceRecord & { role: WorkspaceRole }>> {
    const rows = this.db
      .prepare(
        `SELECT w.*, wm.role as member_role
         FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id
         WHERE wm.user_id = ?
         ORDER BY w.created_at ASC`
      )
      .all(userId);
    return rows.map((r) => ({
      ...mapWorkspace(r),
      role: String(r.member_role) as WorkspaceRole,
    }));
  }

  async updateWorkspace(
    id: string,
    patch: Partial<Pick<WorkspaceRecord, "name" | "retention_days">>
  ): Promise<WorkspaceRecord | null> {
    const existing = await this.getWorkspaceById(id);
    if (!existing) return null;
    this.db
      .prepare("UPDATE workspaces SET name = ?, retention_days = ?, updated_at = ? WHERE id = ?")
      .run(
        patch.name ?? existing.name,
        patch.retention_days ?? existing.retention_days,
        nowIso(),
        id
      );
    return this.getWorkspaceById(id);
  }

  async getWorkspaceMembership(
    workspaceId: string,
    userId: string
  ): Promise<WorkspaceMemberRecord | null> {
    const row = this.db
      .prepare(
        `SELECT wm.*, u.email as user_email, u.name as user_name
         FROM workspace_members wm
         JOIN users u ON u.id = wm.user_id
         WHERE wm.workspace_id = ? AND wm.user_id = ?`
      )
      .get(workspaceId, userId);
    if (!row) return null;
    return {
      id: String(row.id),
      workspace_id: String(row.workspace_id),
      user_id: String(row.user_id),
      role: String(row.role) as WorkspaceRole,
      created_at: String(row.created_at),
      user_email: String(row.user_email ?? ""),
      user_name: String(row.user_name ?? ""),
    };
  }

  async listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT wm.*, u.email as user_email, u.name as user_name
         FROM workspace_members wm
         JOIN users u ON u.id = wm.user_id
         WHERE wm.workspace_id = ?
         ORDER BY wm.created_at ASC`
      )
      .all(workspaceId);
    return rows.map((row) => ({
      id: String(row.id),
      workspace_id: String(row.workspace_id),
      user_id: String(row.user_id),
      role: String(row.role) as WorkspaceRole,
      created_at: String(row.created_at),
      user_email: String(row.user_email ?? ""),
      user_name: String(row.user_name ?? ""),
    }));
  }

  async addWorkspaceMember(input: {
    workspace_id: string;
    user_id: string;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT OR REPLACE INTO workspace_members (id, workspace_id, user_id, role, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, input.workspace_id, input.user_id, input.role, ts);
    return {
      id,
      workspace_id: input.workspace_id,
      user_id: input.user_id,
      role: input.role,
      created_at: ts,
    };
  }

  async createProject(input: {
    workspace_id: string;
    name: string;
    description?: string;
  }): Promise<ProjectRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO projects (id, workspace_id, name, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.workspace_id, input.name.trim(), input.description ?? "", ts, ts);
    return {
      id,
      workspace_id: input.workspace_id,
      name: input.name.trim(),
      description: input.description ?? "",
      created_at: ts,
      updated_at: ts,
    };
  }

  async listProjects(workspaceId: string): Promise<ProjectRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM projects WHERE workspace_id = ? ORDER BY created_at DESC")
      .all(workspaceId);
    return rows.map((r) => ({
      id: String(r.id),
      workspace_id: String(r.workspace_id),
      name: String(r.name),
      description: String(r.description ?? ""),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    }));
  }

  async getProject(workspaceId: string, id: string): Promise<ProjectRecord | null> {
    const r = this.db
      .prepare("SELECT * FROM projects WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    if (!r) return null;
    return {
      id: String(r.id),
      workspace_id: String(r.workspace_id),
      name: String(r.name),
      description: String(r.description ?? ""),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  async updateProject(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<ProjectRecord, "name" | "description">>
  ): Promise<ProjectRecord | null> {
    const existing = await this.getProject(workspaceId, id);
    if (!existing) return null;
    this.db
      .prepare("UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE workspace_id = ? AND id = ?")
      .run(
        patch.name ?? existing.name,
        patch.description ?? existing.description,
        nowIso(),
        workspaceId,
        id
      );
    return this.getProject(workspaceId, id);
  }

  async deleteProject(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM projects WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createWebsite(input: {
    workspace_id: string;
    project_id: string;
    name: string;
    url: string;
    is_authorized: boolean;
    ownership_confirmed: boolean;
    ownership_note?: string;
    encrypted_credentials?: string | null;
  }): Promise<WebsiteRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO websites (id, workspace_id, project_id, name, url, is_authorized, ownership_confirmed, ownership_note, encrypted_credentials, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.project_id,
        input.name.trim(),
        input.url,
        input.is_authorized ? 1 : 0,
        input.ownership_confirmed ? 1 : 0,
        input.ownership_note ?? "",
        input.encrypted_credentials ?? null,
        ts,
        ts
      );
    const created = await this.getWebsite(input.workspace_id, id);
    if (!created) throw new Error("Failed to create website");
    return created;
  }

  async listWebsites(workspaceId: string, projectId?: string): Promise<WebsiteRecord[]> {
    const rows = projectId
      ? this.db
          .prepare(
            "SELECT * FROM websites WHERE workspace_id = ? AND project_id = ? ORDER BY created_at DESC"
          )
          .all(workspaceId, projectId)
      : this.db
          .prepare("SELECT * FROM websites WHERE workspace_id = ? ORDER BY created_at DESC")
          .all(workspaceId);
    return rows.map(mapWebsite);
  }

  async getWebsite(workspaceId: string, id: string): Promise<WebsiteRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM websites WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapWebsite(row) : null;
  }

  async updateWebsite(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        WebsiteRecord,
        | "name"
        | "url"
        | "is_authorized"
        | "ownership_confirmed"
        | "ownership_note"
        | "encrypted_credentials"
      >
    >
  ): Promise<WebsiteRecord | null> {
    const existing = await this.getWebsite(workspaceId, id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE websites
         SET name = ?, url = ?, is_authorized = ?, ownership_confirmed = ?, ownership_note = ?, encrypted_credentials = ?, updated_at = ?
         WHERE workspace_id = ? AND id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.url ?? existing.url,
        (patch.is_authorized ?? existing.is_authorized) ? 1 : 0,
        (patch.ownership_confirmed ?? existing.ownership_confirmed) ? 1 : 0,
        patch.ownership_note ?? existing.ownership_note,
        patch.encrypted_credentials !== undefined
          ? patch.encrypted_credentials
          : existing.encrypted_credentials,
        nowIso(),
        workspaceId,
        id
      );
    return this.getWebsite(workspaceId, id);
  }

  async deleteWebsite(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM websites WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createTestSuite(input: {
    workspace_id: string;
    project_id: string;
    website_id: string;
    name: string;
    description?: string;
    mode: "auto" | "nl" | "custom";
    nl_prompt?: string | null;
    config_json?: Record<string, unknown>;
  }): Promise<TestSuiteRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO test_suites (id, workspace_id, project_id, website_id, name, description, mode, nl_prompt, config_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.project_id,
        input.website_id,
        input.name.trim(),
        input.description ?? "",
        input.mode,
        input.nl_prompt ?? null,
        JSON.stringify(input.config_json ?? {}),
        ts,
        ts
      );
    const created = await this.getTestSuite(input.workspace_id, id);
    if (!created) throw new Error("Failed to create test suite");
    return created;
  }

  async listTestSuites(workspaceId: string, websiteId?: string): Promise<TestSuiteRecord[]> {
    const rows = websiteId
      ? this.db
          .prepare(
            "SELECT * FROM test_suites WHERE workspace_id = ? AND website_id = ? ORDER BY created_at DESC"
          )
          .all(workspaceId, websiteId)
      : this.db
          .prepare("SELECT * FROM test_suites WHERE workspace_id = ? ORDER BY created_at DESC")
          .all(workspaceId);
    return rows.map(mapTestSuite);
  }

  async getTestSuite(workspaceId: string, id: string): Promise<TestSuiteRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM test_suites WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapTestSuite(row) : null;
  }

  async deleteTestSuite(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM test_suites WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createTestCase(input: {
    workspace_id: string;
    suite_id: string;
    name: string;
    instruction: string;
    steps_json?: unknown[];
    order_index?: number;
    enabled?: boolean;
  }): Promise<TestCaseRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO test_cases (id, workspace_id, suite_id, name, instruction, steps_json, order_index, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.suite_id,
        input.name.trim(),
        input.instruction,
        JSON.stringify(input.steps_json ?? []),
        input.order_index ?? 0,
        input.enabled === false ? 0 : 1,
        ts,
        ts
      );
    const row = this.db.prepare("SELECT * FROM test_cases WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create test case");
    return mapTestCase(row);
  }

  async listTestCases(workspaceId: string, suiteId: string): Promise<TestCaseRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM test_cases WHERE workspace_id = ? AND suite_id = ? ORDER BY order_index ASC, created_at ASC"
      )
      .all(workspaceId, suiteId);
    return rows.map(mapTestCase);
  }

  async listTestCasesForSuites(
    workspaceId: string,
    suiteIds: string[]
  ): Promise<Map<string, TestCaseRecord[]>> {
    const out = new Map<string, TestCaseRecord[]>();
    if (suiteIds.length === 0) return out;
    const placeholders = suiteIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT * FROM test_cases WHERE workspace_id = ? AND suite_id IN (${placeholders}) ORDER BY order_index ASC, created_at ASC`
      )
      .all(workspaceId, ...suiteIds);
    for (const r of rows) {
      const tc = mapTestCase(r);
      const list = out.get(tc.suite_id) ?? [];
      list.push(tc);
      out.set(tc.suite_id, list);
    }
    return out;
  }

  async deleteTestCase(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM test_cases WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createTestRun(input: {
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
  }): Promise<TestRunRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO test_runs (id, workspace_id, project_id, website_id, suite_id, triggered_by, mode, nl_prompt, target_url, status, control_signal, current_action, provider, max_retries, timeout_ms, regression_from_run_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'none', 'Queued for worker', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.project_id,
        input.website_id,
        input.suite_id ?? null,
        input.triggered_by ?? null,
        input.mode,
        input.nl_prompt ?? null,
        input.target_url,
        input.provider ?? "playwright",
        input.max_retries ?? 1,
        input.timeout_ms ?? Number(process.env.SITEIQ_RUN_TIMEOUT_MS ?? 240000),
        input.regression_from_run_id ?? null,
        ts
      );
    const created = await this.getTestRun(input.workspace_id, id);
    if (!created) throw new Error("Failed to create test run");
    return created;
  }

  async getTestRun(workspaceId: string, id: string): Promise<TestRunRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM test_runs WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapTestRun(row) : null;
  }

  async getTestRunByIdUnsafe(id: string): Promise<TestRunRecord | null> {
    const row = this.db.prepare("SELECT * FROM test_runs WHERE id = ?").get(id);
    return row ? mapTestRun(row) : null;
  }

  async listTestRuns(
    workspaceId: string,
    opts?: { websiteId?: string; status?: string; limit?: number; offset?: number }
  ): Promise<{ items: TestRunRecord[]; total: number }> {
    const conditions = ["workspace_id = ?"];
    const params: unknown[] = [workspaceId];
    if (opts?.websiteId) {
      conditions.push("website_id = ?");
      params.push(opts.websiteId);
    }
    if (opts?.status) {
      conditions.push("status = ?");
      params.push(opts.status);
    }
    const where = conditions.join(" AND ");
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as total FROM test_runs WHERE ${where}`)
      .get(...params);
    const limit = opts?.limit ?? 25;
    const offset = opts?.offset ?? 0;
    const rows = this.db
      .prepare(`SELECT * FROM test_runs WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return {
      items: rows.map(mapTestRun),
      total: Number(countRow?.total ?? 0),
    };
  }

  async getPreviousCompletedRun(
    workspaceId: string,
    websiteId: string,
    excludeRunId: string
  ): Promise<TestRunRecord | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM test_runs
         WHERE workspace_id = ? AND website_id = ? AND id != ? AND status IN ('completed', 'failed')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(workspaceId, websiteId, excludeRunId);
    return row ? mapTestRun(row) : null;
  }

  async claimNextQueuedTestRun(
    workerId = "local-worker",
    leaseSeconds = 60
  ): Promise<TestRunRecord | null> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare("SELECT * FROM test_runs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1")
        .get();
      if (!row) {
        this.db.exec("COMMIT");
        return null;
      }
      const id = String(row.id);
      const ts = nowIso();
      const leaseExpires = new Date(Date.now() + leaseSeconds * 1000).toISOString();
      this.db
        .prepare(
          `UPDATE test_runs
           SET status = 'running',
               worker_id = ?,
               attempt_count = attempt_count + 1,
               current_action = 'Initializing isolated browser session',
               started_at = COALESCE(started_at, ?),
               lease_expires_at = ?
           WHERE id = ? AND status = 'queued'`
        )
        .run(workerId, ts, leaseExpires, id);
      const updated = this.db.prepare("SELECT * FROM test_runs WHERE id = ?").get(id);
      this.db.exec("COMMIT");
      return updated ? mapTestRun(updated) : null;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  async renewRunLease(runId: string, leaseSeconds = 60): Promise<void> {
    const leaseExpires = new Date(Date.now() + leaseSeconds * 1000).toISOString();
    this.db
      .prepare(
        `UPDATE test_runs SET lease_expires_at = ? WHERE id = ? AND status IN ('running', 'paused')`
      )
      .run(leaseExpires, runId);
  }

  async recoverStaleRuns(): Promise<{ requeued: number; failed: number }> {
    const now = nowIso();
    const stale = this.db
      .prepare(
        `SELECT * FROM test_runs
         WHERE status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < ?`
      )
      .all(now);
    let requeued = 0;
    let failed = 0;
    for (const r of stale) {
      const run = mapTestRun(r);
      if (run.attempt_count <= run.max_retries) {
        this.db
          .prepare(
            `UPDATE test_runs
             SET status = 'queued',
                 worker_id = NULL,
                 lease_expires_at = NULL,
                 current_action = 'Recovered from expired worker lease — re-queued'
             WHERE id = ? AND status = 'running'`
          )
          .run(run.id);
        requeued += 1;
      } else {
        this.db
          .prepare(
            `UPDATE test_runs
             SET status = 'failed',
                 lease_expires_at = NULL,
                 current_action = 'Execution failed after worker crash recovery limit',
                 summary = 'Worker lease expired repeatedly and exceeded retry budget.',
                 completed_at = ?
             WHERE id = ? AND status = 'running'`
          )
          .run(now, run.id);
        failed += 1;
      }
    }
    return { requeued, failed };
  }

  async requeueRunForRetry(runId: string, reason: string): Promise<boolean> {
    const run = await this.getTestRunByIdUnsafe(runId);
    if (!run || run.attempt_count > run.max_retries) return false;
    const res = this.db
      .prepare(
        `UPDATE test_runs
         SET status = 'queued',
             worker_id = NULL,
             lease_expires_at = NULL,
             current_action = ?
         WHERE id = ?`
      )
      .run(`Retry scheduled (${run.attempt_count}/${run.max_retries + 1}): ${reason.slice(0, 120)}`, runId);
    return res.changes > 0;
  }

  async updateTestRun(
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
  ): Promise<TestRunRecord | null> {
    const existing = await this.getTestRunByIdUnsafe(id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE test_runs
         SET status = ?, control_signal = ?, current_action = ?, worker_id = ?, attempt_count = ?, lease_expires_at = ?,
             health_score = ?, summary = ?,
             ai_analysis_json = ?, metrics_json = ?, regression_from_run_id = ?, regression_detected = ?,
             started_at = ?, completed_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? existing.status,
        patch.control_signal ?? existing.control_signal,
        patch.current_action ?? existing.current_action,
        patch.worker_id !== undefined ? patch.worker_id : existing.worker_id,
        patch.attempt_count ?? existing.attempt_count,
        patch.lease_expires_at !== undefined ? patch.lease_expires_at : existing.lease_expires_at,
        patch.health_score !== undefined ? patch.health_score : existing.health_score,
        patch.summary !== undefined ? patch.summary : existing.summary,
        patch.ai_analysis_json !== undefined
          ? patch.ai_analysis_json
            ? JSON.stringify(patch.ai_analysis_json)
            : null
          : existing.ai_analysis_json
            ? JSON.stringify(existing.ai_analysis_json)
            : null,
        patch.metrics_json !== undefined
          ? patch.metrics_json
            ? JSON.stringify(patch.metrics_json)
            : null
          : existing.metrics_json
            ? JSON.stringify(existing.metrics_json)
            : null,
        patch.regression_from_run_id !== undefined
          ? patch.regression_from_run_id
          : existing.regression_from_run_id,
        (patch.regression_detected ?? existing.regression_detected) ? 1 : 0,
        patch.started_at !== undefined ? patch.started_at : existing.started_at,
        patch.completed_at !== undefined ? patch.completed_at : existing.completed_at,
        id
      );
    return this.getTestRunByIdUnsafe(id);
  }

  async setRunControlSignal(
    workspaceId: string,
    id: string,
    signal: ControlSignal
  ): Promise<TestRunRecord | null> {
    const existing = await this.getTestRun(workspaceId, id);
    if (!existing) return null;
    let nextStatus = existing.status;
    if (signal === "stop" && existing.status === "queued") {
      nextStatus = "stopped";
    }
    this.db
      .prepare(
        `UPDATE test_runs SET control_signal = ?, status = ?, completed_at = ? WHERE workspace_id = ? AND id = ?`
      )
      .run(
        signal,
        nextStatus,
        nextStatus === "stopped" ? nowIso() : existing.completed_at,
        workspaceId,
        id
      );
    return this.getTestRun(workspaceId, id);
  }

  async createExecutionStep(input: {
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
  }): Promise<ExecutionStepRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO execution_steps (id, workspace_id, run_id, step_number, action, target, status, detail, cursor_x, cursor_y, viewport_width, viewport_height, screenshot_id, duration_ms, created_at, meta_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.run_id,
        input.step_number,
        input.action,
        input.target ?? "",
        input.status,
        input.detail ?? "",
        input.cursor_x ?? null,
        input.cursor_y ?? null,
        input.viewport_width ?? 1440,
        input.viewport_height ?? 900,
        input.screenshot_id ?? null,
        input.duration_ms ?? 0,
        ts,
        input.meta_json ? JSON.stringify(input.meta_json) : null
      );
    const row = this.db.prepare("SELECT * FROM execution_steps WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create execution step");
    return mapExecutionStep(row);
  }

  async updateExecutionStep(
    id: string,
    patch: Partial<
      Pick<
        ExecutionStepRecord,
        "status" | "detail" | "cursor_x" | "cursor_y" | "screenshot_id" | "duration_ms"
      >
    >
  ): Promise<ExecutionStepRecord | null> {
    const row = this.db.prepare("SELECT * FROM execution_steps WHERE id = ?").get(id);
    if (!row) return null;
    const existing = mapExecutionStep(row);
    this.db
      .prepare(
        `UPDATE execution_steps
         SET status = ?, detail = ?, cursor_x = ?, cursor_y = ?, screenshot_id = ?, duration_ms = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? existing.status,
        patch.detail ?? existing.detail,
        patch.cursor_x !== undefined ? patch.cursor_x : existing.cursor_x,
        patch.cursor_y !== undefined ? patch.cursor_y : existing.cursor_y,
        patch.screenshot_id !== undefined ? patch.screenshot_id : existing.screenshot_id,
        patch.duration_ms ?? existing.duration_ms,
        id
      );
    const updated = this.db.prepare("SELECT * FROM execution_steps WHERE id = ?").get(id);
    return updated ? mapExecutionStep(updated) : null;
  }

  async listExecutionSteps(workspaceId: string, runId: string): Promise<ExecutionStepRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM execution_steps WHERE workspace_id = ? AND run_id = ? ORDER BY step_number ASC, created_at ASC"
      )
      .all(workspaceId, runId);
    return rows.map(mapExecutionStep);
  }

  async createFinding(input: {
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
  }): Promise<FindingRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO findings (id, workspace_id, run_id, website_id, category, severity, title, description, evidence_json, page_url, selector, screenshot_id, ai_explanation, ai_fix, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.run_id,
        input.website_id,
        input.category,
        input.severity,
        input.title,
        input.description,
        JSON.stringify(input.evidence_json ?? {}),
        input.page_url,
        input.selector ?? null,
        input.screenshot_id ?? null,
        input.ai_explanation ?? null,
        input.ai_fix ?? null,
        ts
      );
    const row = this.db.prepare("SELECT * FROM findings WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create finding");
    return mapFinding(row);
  }

  async listFindingsForRun(workspaceId: string, runId: string): Promise<FindingRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM findings WHERE workspace_id = ? AND run_id = ?
         ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END, created_at ASC`
      )
      .all(workspaceId, runId);
    return rows.map(mapFinding);
  }

  async listFindingsForWorkspace(
    workspaceId: string,
    opts?: { websiteId?: string; severity?: string; limit?: number }
  ): Promise<FindingRecord[]> {
    const conds = ["workspace_id = ?"];
    const params: unknown[] = [workspaceId];
    if (opts?.websiteId) {
      conds.push("website_id = ?");
      params.push(opts.websiteId);
    }
    if (opts?.severity) {
      conds.push("severity = ?");
      params.push(opts.severity);
    }
    const rows = this.db
      .prepare(
        `SELECT * FROM findings WHERE ${conds.join(" AND ")} ORDER BY created_at DESC LIMIT ?`
      )
      .all(...params, opts?.limit ?? 100);
    return rows.map(mapFinding);
  }

  async updateFinding(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<FindingRecord, "status" | "ai_explanation" | "ai_fix">>
  ): Promise<FindingRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM findings WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    if (!row) return null;
    const existing = mapFinding(row);
    this.db
      .prepare(
        `UPDATE findings SET status = ?, ai_explanation = ?, ai_fix = ? WHERE workspace_id = ? AND id = ?`
      )
      .run(
        patch.status ?? existing.status,
        patch.ai_explanation !== undefined ? patch.ai_explanation : existing.ai_explanation,
        patch.ai_fix !== undefined ? patch.ai_fix : existing.ai_fix,
        workspaceId,
        id
      );
    const updated = this.db
      .prepare("SELECT * FROM findings WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return updated ? mapFinding(updated) : null;
  }

  async createScreenshot(input: {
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
  }): Promise<ScreenshotRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO screenshots (id, workspace_id, run_id, snapshot_id, storage_key, mime_type, width, height, byte_size, label, is_failure, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.run_id ?? null,
        input.snapshot_id ?? null,
        input.storage_key,
        input.mime_type ?? "image/png",
        input.width,
        input.height,
        input.byte_size,
        input.label,
        input.is_failure ? 1 : 0,
        ts
      );
    const row = this.db.prepare("SELECT * FROM screenshots WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create screenshot");
    return mapScreenshot(row);
  }

  async getScreenshot(workspaceId: string, id: string): Promise<ScreenshotRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM screenshots WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapScreenshot(row) : null;
  }

  async listScreenshotsForRun(workspaceId: string, runId: string): Promise<ScreenshotRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM screenshots WHERE workspace_id = ? AND run_id = ? ORDER BY created_at ASC"
      )
      .all(workspaceId, runId);
    return rows.map(mapScreenshot);
  }

  async listScreenshotsForRuns(workspaceId: string, runIds: string[]): Promise<ScreenshotRecord[]> {
    if (runIds.length === 0) return [];
    const placeholders = runIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT * FROM screenshots WHERE workspace_id = ? AND run_id IN (${placeholders}) ORDER BY created_at ASC`
      )
      .all(workspaceId, ...runIds);
    return rows.map(mapScreenshot);
  }

  async createCompetitor(input: {
    workspace_id: string;
    project_id?: string | null;
    name: string;
    url: string;
    industry?: string;
    notes?: string;
    respect_robots_txt?: boolean;
  }): Promise<CompetitorRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO competitors (id, workspace_id, project_id, name, url, industry, notes, respect_robots_txt, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.project_id ?? null,
        input.name.trim(),
        input.url,
        input.industry ?? "",
        input.notes ?? "",
        input.respect_robots_txt === false ? 0 : 1,
        ts,
        ts
      );
    const created = await this.getCompetitor(input.workspace_id, id);
    if (!created) throw new Error("Failed to create competitor");
    return created;
  }

  async listCompetitors(workspaceId: string): Promise<CompetitorRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM competitors WHERE workspace_id = ? ORDER BY created_at DESC")
      .all(workspaceId);
    return rows.map(mapCompetitor);
  }

  async getCompetitor(workspaceId: string, id: string): Promise<CompetitorRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM competitors WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapCompetitor(row) : null;
  }

  async updateCompetitor(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        CompetitorRecord,
        "name" | "url" | "industry" | "notes" | "respect_robots_txt" | "status" | "last_snapshot_at"
      >
    >
  ): Promise<CompetitorRecord | null> {
    const existing = await this.getCompetitor(workspaceId, id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE competitors
         SET name = ?, url = ?, industry = ?, notes = ?, respect_robots_txt = ?, status = ?, last_snapshot_at = ?, updated_at = ?
         WHERE workspace_id = ? AND id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.url ?? existing.url,
        patch.industry ?? existing.industry,
        patch.notes ?? existing.notes,
        (patch.respect_robots_txt ?? existing.respect_robots_txt) ? 1 : 0,
        patch.status ?? existing.status,
        patch.last_snapshot_at !== undefined ? patch.last_snapshot_at : existing.last_snapshot_at,
        nowIso(),
        workspaceId,
        id
      );
    return this.getCompetitor(workspaceId, id);
  }

  async deleteCompetitor(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM competitors WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createWebsiteSnapshot(input: {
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
  }): Promise<WebsiteSnapshotRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO website_snapshots (id, workspace_id, competitor_id, url, status, robots_allowed, title, meta_description, normalized_text_hash, raw_text, normalized_text, sections_json, pricing_json, nav_links_json, announcements_json, tech_stack_json, screenshot_id, captured_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.competitor_id,
        input.url,
        input.status,
        input.robots_allowed === false ? 0 : 1,
        input.title ?? "",
        input.meta_description ?? "",
        input.normalized_text_hash ?? "",
        input.raw_text ?? "",
        input.normalized_text ?? "",
        JSON.stringify(input.sections_json ?? []),
        JSON.stringify(input.pricing_json ?? []),
        JSON.stringify(input.nav_links_json ?? []),
        JSON.stringify(input.announcements_json ?? []),
        JSON.stringify(input.tech_stack_json ?? []),
        input.screenshot_id ?? null,
        ts
      );
    const created = await this.getWebsiteSnapshot(input.workspace_id, id);
    if (!created) throw new Error("Failed to create snapshot");
    return created;
  }

  async getWebsiteSnapshot(workspaceId: string, id: string): Promise<WebsiteSnapshotRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM website_snapshots WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapSnapshot(row) : null;
  }

  async listWebsiteSnapshots(
    workspaceId: string,
    competitorId: string
  ): Promise<WebsiteSnapshotRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM website_snapshots WHERE workspace_id = ? AND competitor_id = ? ORDER BY captured_at DESC"
      )
      .all(workspaceId, competitorId);
    return rows.map(mapSnapshot);
  }

  async claimNextQueuedSnapshot(
    workerId = "local-worker",
    leaseSeconds = 60
  ): Promise<WebsiteSnapshotRecord | null> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare(
          "SELECT * FROM website_snapshots WHERE status = 'queued' AND worker_id IS NULL ORDER BY captured_at ASC LIMIT 1"
        )
        .get();
      if (!row) {
        this.db.exec("COMMIT");
        return null;
      }
      const id = String(row.id);
      const leaseExpires = new Date(Date.now() + leaseSeconds * 1000).toISOString();
      this.db
        .prepare(
          `UPDATE website_snapshots
           SET worker_id = ?, attempt_count = attempt_count + 1, lease_expires_at = ?, title = 'Capturing snapshot...'
           WHERE id = ? AND status = 'queued'`
        )
        .run(workerId, leaseExpires, id);
      const updated = this.db.prepare("SELECT * FROM website_snapshots WHERE id = ?").get(id);
      this.db.exec("COMMIT");
      return updated ? mapSnapshot(updated) : null;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  async updateWebsiteSnapshot(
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
  ): Promise<WebsiteSnapshotRecord | null> {
    const row = this.db.prepare("SELECT * FROM website_snapshots WHERE id = ?").get(id);
    if (!row) return null;
    const existing = mapSnapshot(row);
    this.db
      .prepare(
        `UPDATE website_snapshots
         SET status = ?, robots_allowed = ?, title = ?, meta_description = ?, normalized_text_hash = ?,
             raw_text = ?, normalized_text = ?, sections_json = ?, pricing_json = ?, nav_links_json = ?,
             announcements_json = ?, tech_stack_json = ?, screenshot_id = ?, captured_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? existing.status,
        (patch.robots_allowed ?? existing.robots_allowed) ? 1 : 0,
        patch.title ?? existing.title,
        patch.meta_description ?? existing.meta_description,
        patch.normalized_text_hash ?? existing.normalized_text_hash,
        patch.raw_text ?? existing.raw_text,
        patch.normalized_text ?? existing.normalized_text,
        JSON.stringify(patch.sections_json ?? existing.sections_json),
        JSON.stringify(patch.pricing_json ?? existing.pricing_json),
        JSON.stringify(patch.nav_links_json ?? existing.nav_links_json),
        JSON.stringify(patch.announcements_json ?? existing.announcements_json),
        JSON.stringify(patch.tech_stack_json ?? existing.tech_stack_json),
        patch.screenshot_id !== undefined ? patch.screenshot_id : existing.screenshot_id,
        patch.captured_at ?? existing.captured_at,
        id
      );
    const updated = this.db.prepare("SELECT * FROM website_snapshots WHERE id = ?").get(id);
    return updated ? mapSnapshot(updated) : null;
  }

  async createCompetitorChange(input: {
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
  }): Promise<CompetitorChangeRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO competitor_changes (id, workspace_id, competitor_id, from_snapshot_id, to_snapshot_id, category, severity, title, summary, diff_json, ai_positioning_summary, evidence_json, noise_filtered_count, detected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.competitor_id,
        input.from_snapshot_id,
        input.to_snapshot_id,
        input.category,
        input.severity,
        input.title,
        input.summary,
        JSON.stringify(input.diff_json),
        input.ai_positioning_summary ?? null,
        JSON.stringify(input.evidence_json ?? {}),
        input.noise_filtered_count ?? 0,
        ts
      );
    const row = this.db.prepare("SELECT * FROM competitor_changes WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create competitor change");
    return mapCompetitorChange(row);
  }

  async listCompetitorChanges(
    workspaceId: string,
    competitorId?: string,
    limit = 50
  ): Promise<CompetitorChangeRecord[]> {
    const rows = competitorId
      ? this.db
          .prepare(
            "SELECT * FROM competitor_changes WHERE workspace_id = ? AND competitor_id = ? ORDER BY detected_at DESC LIMIT ?"
          )
          .all(workspaceId, competitorId, limit)
      : this.db
          .prepare(
            "SELECT * FROM competitor_changes WHERE workspace_id = ? ORDER BY detected_at DESC LIMIT ?"
          )
          .all(workspaceId, limit);
    return rows.map(mapCompetitorChange);
  }

  async createMonitoringConfig(input: {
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
  }): Promise<MonitoringConfigRecord> {
    const id = uuid();
    const ts = nowIso();
    const nextCheck = new Date(Date.now() + input.frequency_minutes * 60_000).toISOString();
    this.db
      .prepare(
        `INSERT INTO monitoring_configs (id, workspace_id, website_id, competitor_id, suite_id, name, check_type, frequency_minutes, enabled, retry_limit, timeout_ms, alert_on_change, alert_on_failure, next_check_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.website_id ?? null,
        input.competitor_id ?? null,
        input.suite_id ?? null,
        input.name.trim(),
        input.check_type,
        input.frequency_minutes,
        input.enabled === false ? 0 : 1,
        input.retry_limit ?? 2,
        input.timeout_ms ?? 15000,
        input.alert_on_change === false ? 0 : 1,
        input.alert_on_failure === false ? 0 : 1,
        nextCheck,
        ts,
        ts
      );
    const created = await this.getMonitoringConfig(input.workspace_id, id);
    if (!created) throw new Error("Failed to create monitoring config");
    return created;
  }

  async listMonitoringConfigs(workspaceId: string): Promise<MonitoringConfigRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM monitoring_configs WHERE workspace_id = ? ORDER BY created_at DESC")
      .all(workspaceId);
    return rows.map(mapMonitoringConfig);
  }

  async getMonitoringConfig(
    workspaceId: string,
    id: string
  ): Promise<MonitoringConfigRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM monitoring_configs WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapMonitoringConfig(row) : null;
  }

  async claimDueMonitoringConfig(cutoff: string): Promise<MonitoringConfigRecord | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM monitoring_configs
         WHERE enabled = 1 AND (next_check_at IS NULL OR next_check_at <= ?)
         ORDER BY next_check_at ASC LIMIT 1`
      )
      .get(cutoff);
    if (!row) return null;
    const config = mapMonitoringConfig(row);
    const next = new Date(Date.now() + config.frequency_minutes * 60_000).toISOString();
    const taken = this.db
      .prepare(`UPDATE monitoring_configs SET next_check_at = ? WHERE id = ? AND next_check_at IS ?`)
      .run(next, config.id, config.next_check_at ?? null);
    return Number(taken.changes) === 1 ? config : this.claimDueMonitoringConfig(cutoff);
  }

  async updateMonitoringConfig(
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
  ): Promise<MonitoringConfigRecord | null> {
    const existing = await this.getMonitoringConfig(workspaceId, id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE monitoring_configs
         SET name = ?, frequency_minutes = ?, enabled = ?, retry_limit = ?, timeout_ms = ?,
             alert_on_change = ?, alert_on_failure = ?, last_checked_at = ?, next_check_at = ?,
             last_status = ?, last_content_hash = ?, last_response_ms = ?, ssl_expires_at = ?, updated_at = ?
         WHERE workspace_id = ? AND id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.frequency_minutes ?? existing.frequency_minutes,
        (patch.enabled ?? existing.enabled) ? 1 : 0,
        patch.retry_limit ?? existing.retry_limit,
        patch.timeout_ms ?? existing.timeout_ms,
        (patch.alert_on_change ?? existing.alert_on_change) ? 1 : 0,
        (patch.alert_on_failure ?? existing.alert_on_failure) ? 1 : 0,
        patch.last_checked_at !== undefined ? patch.last_checked_at : existing.last_checked_at,
        patch.next_check_at !== undefined ? patch.next_check_at : existing.next_check_at,
        patch.last_status !== undefined ? patch.last_status : existing.last_status,
        patch.last_content_hash !== undefined ? patch.last_content_hash : existing.last_content_hash,
        patch.last_response_ms !== undefined ? patch.last_response_ms : existing.last_response_ms,
        patch.ssl_expires_at !== undefined ? patch.ssl_expires_at : existing.ssl_expires_at,
        nowIso(),
        workspaceId,
        id
      );
    return this.getMonitoringConfig(workspaceId, id);
  }

  async deleteMonitoringConfig(workspaceId: string, id: string): Promise<boolean> {
    const res = this.db
      .prepare("DELETE FROM monitoring_configs WHERE workspace_id = ? AND id = ?")
      .run(workspaceId, id);
    return res.changes > 0;
  }

  async createMonitoringEvent(input: {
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
  }): Promise<MonitoringEventRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO monitoring_events (id, workspace_id, config_id, status, http_status, response_ms, ssl_days_remaining, content_hash, content_changed, regression_detected, error_message, details_json, checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.config_id,
        input.status,
        input.http_status ?? null,
        input.response_ms ?? null,
        input.ssl_days_remaining ?? null,
        input.content_hash ?? null,
        input.content_changed ? 1 : 0,
        input.regression_detected ? 1 : 0,
        input.error_message ?? null,
        JSON.stringify(input.details_json ?? {}),
        ts
      );
    const row = this.db.prepare("SELECT * FROM monitoring_events WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create monitoring event");
    return mapMonitoringEvent(row);
  }

  async listMonitoringEvents(
    workspaceId: string,
    configId?: string,
    limit = 50
  ): Promise<MonitoringEventRecord[]> {
    const rows = configId
      ? this.db
          .prepare(
            "SELECT * FROM monitoring_events WHERE workspace_id = ? AND config_id = ? ORDER BY checked_at DESC LIMIT ?"
          )
          .all(workspaceId, configId, limit)
      : this.db
          .prepare(
            "SELECT * FROM monitoring_events WHERE workspace_id = ? ORDER BY checked_at DESC LIMIT ?"
          )
          .all(workspaceId, limit);
    return rows.map(mapMonitoringEvent);
  }

  async createReport(input: {
    workspace_id: string;
    project_id?: string | null;
    title: string;
    report_type: ReportType;
    period_start: string;
    period_end: string;
    payload_json: Record<string, unknown>;
    ai_executive_summary: string;
    created_by?: string | null;
  }): Promise<ReportRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO reports (id, workspace_id, project_id, title, report_type, period_start, period_end, payload_json, ai_executive_summary, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.project_id ?? null,
        input.title.trim(),
        input.report_type,
        input.period_start,
        input.period_end,
        JSON.stringify(input.payload_json),
        input.ai_executive_summary,
        input.created_by ?? null,
        ts
      );
    const created = await this.getReport(input.workspace_id, id);
    if (!created) throw new Error("Failed to create report");
    return created;
  }

  async listReports(workspaceId: string): Promise<ReportRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM reports WHERE workspace_id = ? ORDER BY created_at DESC")
      .all(workspaceId);
    return rows.map(mapReport);
  }

  async getReport(workspaceId: string, id: string): Promise<ReportRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM reports WHERE workspace_id = ? AND id = ?")
      .get(workspaceId, id);
    return row ? mapReport(row) : null;
  }

  async createNotification(input: {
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
  }): Promise<NotificationRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO notifications (id, workspace_id, user_id, type, severity, title, message, entity_type, entity_id, is_read, email_sent, email_error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.user_id ?? null,
        input.type,
        input.severity,
        input.title,
        input.message,
        input.entity_type ?? null,
        input.entity_id ?? null,
        input.email_sent ? 1 : 0,
        input.email_error ?? null,
        ts
      );
    const row = this.db.prepare("SELECT * FROM notifications WHERE id = ?").get(id);
    if (!row) throw new Error("Failed to create notification");
    return mapNotification(row);
  }

  async listNotifications(
    workspaceId: string,
    opts?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationRecord[]> {
    const conds = ["workspace_id = ?"];
    if (opts?.unreadOnly) conds.push("is_read = 0");
    const rows = this.db
      .prepare(
        `SELECT * FROM notifications WHERE ${conds.join(" AND ")} ORDER BY created_at DESC LIMIT ?`
      )
      .all(workspaceId, opts?.limit ?? 100);
    return rows.map(mapNotification);
  }

  async markNotificationRead(workspaceId: string, id: string, isRead: boolean): Promise<boolean> {
    const res = this.db
      .prepare("UPDATE notifications SET is_read = ? WHERE workspace_id = ? AND id = ?")
      .run(isRead ? 1 : 0, workspaceId, id);
    return res.changes > 0;
  }

  async markAllNotificationsRead(workspaceId: string): Promise<void> {
    this.db
      .prepare("UPDATE notifications SET is_read = 1 WHERE workspace_id = ?")
      .run(workspaceId);
  }

  async getOrCreateQuota(workspaceId: string, periodKey: string): Promise<UsageQuotaRecord> {
    const existing = this.db
      .prepare("SELECT * FROM usage_quotas WHERE workspace_id = ? AND period_key = ?")
      .get(workspaceId, periodKey);
    if (existing) {
      return {
        id: String(existing.id),
        workspace_id: String(existing.workspace_id),
        period_key: String(existing.period_key),
        runs_used: Number(existing.runs_used),
        runs_limit: Number(existing.runs_limit),
        snapshots_used: Number(existing.snapshots_used),
        snapshots_limit: Number(existing.snapshots_limit),
        monitors_limit: Number(existing.monitors_limit),
        reports_used: Number(existing.reports_used),
        reports_limit: Number(existing.reports_limit),
        updated_at: String(existing.updated_at),
      };
    }
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO usage_quotas (id, workspace_id, period_key, updated_at) VALUES (?, ?, ?, ?)`
      )
      .run(id, workspaceId, periodKey, ts);
    return this.getOrCreateQuota(workspaceId, periodKey);
  }

  async incrementQuotaUsage(
    workspaceId: string,
    periodKey: string,
    field: "runs_used" | "snapshots_used" | "reports_used"
  ): Promise<UsageQuotaRecord> {
    await this.getOrCreateQuota(workspaceId, periodKey);
    this.db
      .prepare(
        `UPDATE usage_quotas SET ${field} = ${field} + 1, updated_at = ? WHERE workspace_id = ? AND period_key = ?`
      )
      .run(nowIso(), workspaceId, periodKey);
    return this.getOrCreateQuota(workspaceId, periodKey);
  }

  async createAuditLog(input: {
    workspace_id: string;
    user_id?: string | null;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    ip_address?: string | null;
    metadata_json?: Record<string, unknown>;
  }): Promise<AuditLogRecord> {
    const id = uuid();
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, workspace_id, user_id, action, resource_type, resource_id, ip_address, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspace_id,
        input.user_id ?? null,
        input.action,
        input.resource_type,
        input.resource_id ?? null,
        input.ip_address ?? null,
        JSON.stringify(input.metadata_json ?? {}),
        ts
      );
    return {
      id,
      workspace_id: input.workspace_id,
      user_id: input.user_id ?? null,
      action: input.action,
      resource_type: input.resource_type,
      resource_id: input.resource_id ?? null,
      ip_address: input.ip_address ?? null,
      metadata_json: input.metadata_json ?? {},
      created_at: ts,
    };
  }

  async listAuditLogs(workspaceId: string, limit = 100): Promise<AuditLogRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(workspaceId, limit);
    return rows.map((r) => ({
      id: String(r.id),
      workspace_id: String(r.workspace_id),
      user_id: r.user_id ? String(r.user_id) : null,
      action: String(r.action),
      resource_type: String(r.resource_type),
      resource_id: r.resource_id ? String(r.resource_id) : null,
      ip_address: r.ip_address ? String(r.ip_address) : null,
      metadata_json: parseJson<Record<string, unknown>>(r.metadata_json, {}),
      created_at: String(r.created_at),
    }));
  }

  async upsertWorkerHeartbeat(input: {
    worker_id: string;
    provider: string;
    status: string;
    active_jobs: number;
    metadata_json?: Record<string, unknown>;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO worker_heartbeats (worker_id, provider, status, active_jobs, last_seen_at, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.worker_id,
        input.provider,
        input.status,
        input.active_jobs,
        nowIso(),
        JSON.stringify(input.metadata_json ?? {})
      );
  }

  async listWorkerHeartbeats(): Promise<WorkerHeartbeatRecord[]> {
    const rows = this.db
      .prepare("SELECT * FROM worker_heartbeats ORDER BY last_seen_at DESC")
      .all();
    return rows.map((r) => ({
      worker_id: String(r.worker_id),
      provider: String(r.provider),
      status: String(r.status),
      active_jobs: Number(r.active_jobs ?? 0),
      last_seen_at: String(r.last_seen_at),
      metadata_json: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    }));
  }

  async cleanupExpiredArtifacts(): Promise<number> {
    const workspaces = this.db.prepare("SELECT id, retention_days FROM workspaces").all();
    let total = 0;
    for (const w of workspaces) {
      const days = Number(w.retention_days ?? 90);
      const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
      const r1 = this.db
        .prepare("DELETE FROM test_runs WHERE workspace_id = ? AND created_at < ?")
        .run(String(w.id), cutoff);
      const r2 = this.db
        .prepare("DELETE FROM monitoring_events WHERE workspace_id = ? AND checked_at < ?")
        .run(String(w.id), cutoff);
      total += r1.changes + r2.changes;
    }
    return total;
  }

  async checkDbRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<{
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
    backend: "postgres" | "sqlite";
  }> {
    const nowMs = Date.now();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db.prepare("SELECT * FROM rate_limits WHERE key = ?").get(key);
      if (!row) {
        this.db
          .prepare("INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)")
          .run(key, new Date(nowMs).toISOString());
        this.db.exec("COMMIT");
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: 0,
          backend: "sqlite",
        };
      }

      const startMs = new Date(String(row.window_start)).getTime();
      let count = Number(row.count ?? 0);
      if (startMs + windowMs <= nowMs) {
        this.db
          .prepare("UPDATE rate_limits SET window_start = ?, count = 1 WHERE key = ?")
          .run(new Date(nowMs).toISOString(), key);
        this.db.exec("COMMIT");
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: 0,
          backend: "sqlite",
        };
      }

      count += 1;
      this.db.prepare("UPDATE rate_limits SET count = ? WHERE key = ?").run(count, key);
      this.db.exec("COMMIT");

      if (count > maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((startMs + windowMs - nowMs) / 1000));
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
          backend: "sqlite",
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds: 0,
        backend: "sqlite",
      };
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}
