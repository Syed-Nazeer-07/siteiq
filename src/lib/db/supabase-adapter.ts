import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SiteIQDatabase } from "./interface";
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

function nowIso(): string {
  return new Date().toISOString();
}

export class SupabaseSiteIQDatabase implements SiteIQDatabase {
  readonly mode = "supabase" as const;
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  private unwrap<T>(res: { data: T | null; error: { message: string } | null }, context: string): T {
    if (res.error || res.data === null) {
      throw new Error(`Supabase error (${context}): ${res.error?.message ?? "No data"}`);
    }
    return res.data;
  }

  async createUser(input: {
    id?: string;
    email: string;
    name: string;
    password_hash: string | null;
    auth_provider?: string;
  }): Promise<UserRecord> {
    const res = await this.client
      .from("users")
      .insert({
        id: input.id ?? crypto.randomUUID(),
        email: input.email.toLowerCase().trim(),
        name: input.name.trim(),
        password_hash: input.password_hash,
        auth_provider: input.auth_provider ?? "email",
      })
      .select()
      .single();
    return this.unwrap<UserRecord>(res, "createUser");
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.client
      .from("users")
      .select("*")
      .ilike("email", email.trim())
      .maybeSingle();
    return res.data as UserRecord | null;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const res = await this.client.from("users").select("*").eq("id", id).maybeSingle();
    return res.data as UserRecord | null;
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, "name" | "password_hash" | "avatar_url" | "auth_provider">>
  ): Promise<UserRecord | null> {
    const res = await this.client
      .from("users")
      .update({ ...patch, updated_at: nowIso() })
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as UserRecord | null;
  }

  async createSession(): Promise<SessionRecord> {
    throw new Error("Supabase mode uses Supabase Auth sessions directly.");
  }

  async getSessionByTokenHash(): Promise<SessionRecord | null> {
    return null;
  }

  async deleteSessionByTokenHash(): Promise<void> {}

  async createPasswordResetToken(): Promise<void> {
    throw new Error("Supabase mode uses Supabase Auth password recovery.");
  }

  async consumePasswordResetToken(): Promise<string | null> {
    return null;
  }

  async createWorkspace(input: {
    name: string;
    slug: string;
    owner_id: string;
    plan?: string;
    retention_days?: number;
  }): Promise<WorkspaceRecord> {
    const res = await this.client
      .from("workspaces")
      .insert({
        name: input.name.trim(),
        slug: input.slug,
        owner_id: input.owner_id,
        plan: input.plan ?? "starter",
        retention_days: input.retention_days ?? 90,
      })
      .select()
      .single();
    const ws = this.unwrap<WorkspaceRecord>(res, "createWorkspace");
    await this.addWorkspaceMember({ workspace_id: ws.id, user_id: input.owner_id, role: "owner" });
    return ws;
  }

  async getWorkspaceById(id: string): Promise<WorkspaceRecord | null> {
    const res = await this.client.from("workspaces").select("*").eq("id", id).maybeSingle();
    return res.data as WorkspaceRecord | null;
  }

  async listWorkspacesForUser(
    userId: string
  ): Promise<Array<WorkspaceRecord & { role: WorkspaceRole }>> {
    const res = await this.client
      .from("workspace_members")
      .select("role, workspaces(*)")
      .eq("user_id", userId);
    if (res.error || !res.data) return [];
    return res.data
      .filter((row) => row.workspaces)
      .map((row) => ({
        ...(row.workspaces as unknown as WorkspaceRecord),
        role: row.role as WorkspaceRole,
      }));
  }

  async updateWorkspace(
    id: string,
    patch: Partial<Pick<WorkspaceRecord, "name" | "retention_days">>
  ): Promise<WorkspaceRecord | null> {
    const res = await this.client
      .from("workspaces")
      .update({ ...patch, updated_at: nowIso() })
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as WorkspaceRecord | null;
  }

  async getWorkspaceMembership(
    workspaceId: string,
    userId: string
  ): Promise<WorkspaceMemberRecord | null> {
    const res = await this.client
      .from("workspace_members")
      .select("*, users(email, name)")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!res.data) return null;
    const u = (res.data as { users?: { email?: string; name?: string } }).users;
    return {
      ...(res.data as WorkspaceMemberRecord),
      user_email: u?.email ?? "",
      user_name: u?.name ?? "",
    };
  }

  async listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
    const res = await this.client
      .from("workspace_members")
      .select("*, users(email, name)")
      .eq("workspace_id", workspaceId);
    if (!res.data) return [];
    return res.data.map((row) => {
      const u = (row as { users?: { email?: string; name?: string } }).users;
      return {
        ...(row as WorkspaceMemberRecord),
        user_email: u?.email ?? "",
        user_name: u?.name ?? "",
      };
    });
  }

  async addWorkspaceMember(input: {
    workspace_id: string;
    user_id: string;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberRecord> {
    const res = await this.client
      .from("workspace_members")
      .upsert(input, { onConflict: "workspace_id,user_id" })
      .select()
      .single();
    return this.unwrap<WorkspaceMemberRecord>(res, "addWorkspaceMember");
  }

  async createProject(input: {
    workspace_id: string;
    name: string;
    description?: string;
  }): Promise<ProjectRecord> {
    const res = await this.client
      .from("projects")
      .insert({
        workspace_id: input.workspace_id,
        name: input.name.trim(),
        description: input.description ?? "",
      })
      .select()
      .single();
    return this.unwrap<ProjectRecord>(res, "createProject");
  }

  async listProjects(workspaceId: string): Promise<ProjectRecord[]> {
    const res = await this.client
      .from("projects")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });
    return (res.data ?? []) as ProjectRecord[];
  }

  async getProject(workspaceId: string, id: string): Promise<ProjectRecord | null> {
    const res = await this.client
      .from("projects")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as ProjectRecord | null;
  }

  async updateProject(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<ProjectRecord, "name" | "description">>
  ): Promise<ProjectRecord | null> {
    const res = await this.client
      .from("projects")
      .update({ ...patch, updated_at: nowIso() })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as ProjectRecord | null;
  }

  async deleteProject(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("projects")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client.from("websites").insert(input).select().single();
    return this.unwrap<WebsiteRecord>(res, "createWebsite");
  }

  async listWebsites(workspaceId: string, projectId?: string): Promise<WebsiteRecord[]> {
    let q = this.client.from("websites").select("*").eq("workspace_id", workspaceId);
    if (projectId) q = q.eq("project_id", projectId);
    const res = await q.order("created_at", { ascending: false });
    return (res.data ?? []) as WebsiteRecord[];
  }

  async getWebsite(workspaceId: string, id: string): Promise<WebsiteRecord | null> {
    const res = await this.client
      .from("websites")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as WebsiteRecord | null;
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
    const res = await this.client
      .from("websites")
      .update({ ...patch, updated_at: nowIso() })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as WebsiteRecord | null;
  }

  async deleteWebsite(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("websites")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client.from("test_suites").insert(input).select().single();
    return this.unwrap<TestSuiteRecord>(res, "createTestSuite");
  }

  async listTestSuites(workspaceId: string, websiteId?: string): Promise<TestSuiteRecord[]> {
    let q = this.client.from("test_suites").select("*").eq("workspace_id", workspaceId);
    if (websiteId) q = q.eq("website_id", websiteId);
    const res = await q.order("created_at", { ascending: false });
    return (res.data ?? []) as TestSuiteRecord[];
  }

  async getTestSuite(workspaceId: string, id: string): Promise<TestSuiteRecord | null> {
    const res = await this.client
      .from("test_suites")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as TestSuiteRecord | null;
  }

  async deleteTestSuite(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("test_suites")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client.from("test_cases").insert(input).select().single();
    return this.unwrap<TestCaseRecord>(res, "createTestCase");
  }

  async listTestCases(workspaceId: string, suiteId: string): Promise<TestCaseRecord[]> {
    const res = await this.client
      .from("test_cases")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("suite_id", suiteId)
      .order("order_index", { ascending: true });
    return (res.data ?? []) as TestCaseRecord[];
  }

  async listTestCasesForSuites(
    workspaceId: string,
    suiteIds: string[]
  ): Promise<Map<string, TestCaseRecord[]>> {
    const out = new Map<string, TestCaseRecord[]>();
    if (suiteIds.length === 0) return out;
    const res = await this.client
      .from("test_cases")
      .select("*")
      .eq("workspace_id", workspaceId)
      .in("suite_id", suiteIds)
      .order("order_index", { ascending: true });
    for (const tc of (res.data ?? []) as TestCaseRecord[]) {
      const arr = out.get(tc.suite_id) ?? [];
      arr.push(tc);
      out.set(tc.suite_id, arr);
    }
    return out;
  }

  async deleteTestCase(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("test_cases")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client
      .from("test_runs")
      .insert({
        ...input,
        status: "queued",
        control_signal: "none",
        current_action: "Queued for worker",
        provider: input.provider ?? "playwright",
        max_retries: input.max_retries ?? 1,
        timeout_ms: input.timeout_ms ?? Number(process.env.SITEIQ_RUN_TIMEOUT_MS ?? 240000),
      })
      .select()
      .single();
    return this.unwrap<TestRunRecord>(res, "createTestRun");
  }

  async getTestRun(workspaceId: string, id: string): Promise<TestRunRecord | null> {
    const res = await this.client
      .from("test_runs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as TestRunRecord | null;
  }

  async getTestRunByIdUnsafe(id: string): Promise<TestRunRecord | null> {
    const res = await this.client.from("test_runs").select("*").eq("id", id).maybeSingle();
    return res.data as TestRunRecord | null;
  }

  async listTestRuns(
    workspaceId: string,
    opts?: { websiteId?: string; status?: string; limit?: number; offset?: number }
  ): Promise<{ items: TestRunRecord[]; total: number }> {
    let q = this.client
      .from("test_runs")
      .select("*", { count: "exact" })
      .eq("workspace_id", workspaceId);
    if (opts?.websiteId) q = q.eq("website_id", opts.websiteId);
    if (opts?.status) q = q.eq("status", opts.status);
    const limit = opts?.limit ?? 25;
    const offset = opts?.offset ?? 0;
    const res = await q
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    return { items: (res.data ?? []) as TestRunRecord[], total: res.count ?? 0 };
  }

  async getPreviousCompletedRun(
    workspaceId: string,
    websiteId: string,
    excludeRunId: string
  ): Promise<TestRunRecord | null> {
    const res = await this.client
      .from("test_runs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("website_id", websiteId)
      .neq("id", excludeRunId)
      .in("status", ["completed", "failed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return res.data as TestRunRecord | null;
  }

  async claimNextQueuedTestRun(
    workerId = "cloud-worker",
    leaseSeconds = 60
  ): Promise<TestRunRecord | null> {
    const rpcRes = await this.client.rpc("claim_next_test_run", {
      p_worker_id: workerId,
      p_lease_seconds: leaseSeconds,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return (rpcRes.data[0] as TestRunRecord | undefined) ?? null;
    }

    const res = await this.client
      .from("test_runs")
      .select("*")
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!res.data) return null;
    const run = res.data as TestRunRecord;
    const upd = await this.client
      .from("test_runs")
      .update({
        status: "running",
        worker_id: workerId,
        attempt_count: (run.attempt_count ?? 0) + 1,
        current_action: "Initializing isolated browser session",
        started_at: run.started_at ?? nowIso(),
        lease_expires_at: new Date(Date.now() + leaseSeconds * 1000).toISOString(),
      })
      .eq("id", run.id)
      .eq("status", "queued")
      .select()
      .maybeSingle();
    return upd.data as TestRunRecord | null;
  }

  async renewRunLease(runId: string, leaseSeconds = 60): Promise<void> {
    await this.client
      .from("test_runs")
      .update({ lease_expires_at: new Date(Date.now() + leaseSeconds * 1000).toISOString() })
      .eq("id", runId)
      .in("status", ["running", "paused"]);
  }

  async recoverStaleRuns(): Promise<{ requeued: number; failed: number }> {
    const now = nowIso();
    const res = await this.client
      .from("test_runs")
      .select("*")
      .eq("status", "running")
      .lt("lease_expires_at", now);
    let requeued = 0;
    let failed = 0;
    for (const run of (res.data ?? []) as TestRunRecord[]) {
      if ((run.attempt_count ?? 0) <= (run.max_retries ?? 1)) {
        await this.client
          .from("test_runs")
          .update({
            status: "queued",
            worker_id: null,
            lease_expires_at: null,
            current_action: "Recovered from expired worker lease — re-queued",
          })
          .eq("id", run.id)
          .eq("status", "running");
        requeued += 1;
      } else {
        await this.client
          .from("test_runs")
          .update({
            status: "failed",
            lease_expires_at: null,
            current_action: "Execution failed after worker crash recovery limit",
            summary: "Worker lease expired repeatedly and exceeded retry budget.",
            completed_at: now,
          })
          .eq("id", run.id)
          .eq("status", "running");
        failed += 1;
      }
    }
    return { requeued, failed };
  }

  async requeueRunForRetry(runId: string, reason: string): Promise<boolean> {
    const run = await this.getTestRunByIdUnsafe(runId);
    if (!run || (run.attempt_count ?? 0) > (run.max_retries ?? 1)) return false;
    const upd = await this.client
      .from("test_runs")
      .update({
        status: "queued",
        worker_id: null,
        lease_expires_at: null,
        current_action: `Retry scheduled (${run.attempt_count}/${(run.max_retries ?? 1) + 1}): ${reason.slice(0, 120)}`,
      })
      .eq("id", runId)
      .select("id");
    return (upd.data?.length ?? 0) > 0;
  }

  async updateTestRun(
    id: string,
    patch: Partial<
      Pick<
        TestRunRecord,
        | "status"
        | "control_signal"
        | "current_action"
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
    const res = await this.client
      .from("test_runs")
      .update(patch)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as TestRunRecord | null;
  }

  async setRunControlSignal(
    workspaceId: string,
    id: string,
    signal: ControlSignal
  ): Promise<TestRunRecord | null> {
    const existing = await this.getTestRun(workspaceId, id);
    if (!existing) return null;
    const patch: Partial<TestRunRecord> = { control_signal: signal };
    if (signal === "stop" && existing.status === "queued") {
      patch.status = "stopped";
      patch.completed_at = nowIso();
    }
    const res = await this.client
      .from("test_runs")
      .update(patch)
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as TestRunRecord | null;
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
    let res = await this.client.from("execution_steps").insert(input).select().single();
    // PGRST204: migration 0004 has not been applied yet. Record the step without the extra details.
    if (res.error?.code === "PGRST204") {
      const withoutMeta = { ...input };
      delete withoutMeta.meta_json;
      res = await this.client.from("execution_steps").insert(withoutMeta).select().single();
    }
    return this.unwrap<ExecutionStepRecord>(res, "createExecutionStep");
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
    const res = await this.client
      .from("execution_steps")
      .update(patch)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as ExecutionStepRecord | null;
  }

  async listExecutionSteps(workspaceId: string, runId: string): Promise<ExecutionStepRecord[]> {
    const res = await this.client
      .from("execution_steps")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("run_id", runId)
      .order("step_number", { ascending: true });
    return (res.data ?? []) as ExecutionStepRecord[];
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
    const res = await this.client.from("findings").insert(input).select().single();
    return this.unwrap<FindingRecord>(res, "createFinding");
  }

  async listFindingsForRun(workspaceId: string, runId: string): Promise<FindingRecord[]> {
    const res = await this.client
      .from("findings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("run_id", runId)
      .order("created_at", { ascending: true });
    return (res.data ?? []) as FindingRecord[];
  }

  async listFindingsForWorkspace(
    workspaceId: string,
    opts?: { websiteId?: string; severity?: string; limit?: number }
  ): Promise<FindingRecord[]> {
    let q = this.client.from("findings").select("*").eq("workspace_id", workspaceId);
    if (opts?.websiteId) q = q.eq("website_id", opts.websiteId);
    if (opts?.severity) q = q.eq("severity", opts.severity);
    const res = await q.order("created_at", { ascending: false }).limit(opts?.limit ?? 100);
    return (res.data ?? []) as FindingRecord[];
  }

  async updateFinding(
    workspaceId: string,
    id: string,
    patch: Partial<Pick<FindingRecord, "status" | "ai_explanation" | "ai_fix">>
  ): Promise<FindingRecord | null> {
    const res = await this.client
      .from("findings")
      .update(patch)
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as FindingRecord | null;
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
    const res = await this.client.from("screenshots").insert(input).select().single();
    return this.unwrap<ScreenshotRecord>(res, "createScreenshot");
  }

  async getScreenshot(workspaceId: string, id: string): Promise<ScreenshotRecord | null> {
    const res = await this.client
      .from("screenshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as ScreenshotRecord | null;
  }

  async listScreenshotsForRun(workspaceId: string, runId: string): Promise<ScreenshotRecord[]> {
    const res = await this.client
      .from("screenshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("run_id", runId)
      .order("created_at", { ascending: true });
    return (res.data ?? []) as ScreenshotRecord[];
  }

  async listScreenshotsForRuns(workspaceId: string, runIds: string[]): Promise<ScreenshotRecord[]> {
    if (runIds.length === 0) return [];
    const res = await this.client
      .from("screenshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .in("run_id", runIds)
      .order("created_at", { ascending: true });
    return (res.data ?? []) as ScreenshotRecord[];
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
    const res = await this.client.from("competitors").insert(input).select().single();
    return this.unwrap<CompetitorRecord>(res, "createCompetitor");
  }

  async listCompetitors(workspaceId: string): Promise<CompetitorRecord[]> {
    const res = await this.client
      .from("competitors")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });
    return (res.data ?? []) as CompetitorRecord[];
  }

  async getCompetitor(workspaceId: string, id: string): Promise<CompetitorRecord | null> {
    const res = await this.client
      .from("competitors")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as CompetitorRecord | null;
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
    const res = await this.client
      .from("competitors")
      .update({ ...patch, updated_at: nowIso() })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as CompetitorRecord | null;
  }

  async deleteCompetitor(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("competitors")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client.from("website_snapshots").insert(input).select().single();
    return this.unwrap<WebsiteSnapshotRecord>(res, "createWebsiteSnapshot");
  }

  async getWebsiteSnapshot(workspaceId: string, id: string): Promise<WebsiteSnapshotRecord | null> {
    const res = await this.client
      .from("website_snapshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as WebsiteSnapshotRecord | null;
  }

  async listWebsiteSnapshots(
    workspaceId: string,
    competitorId: string
  ): Promise<WebsiteSnapshotRecord[]> {
    const res = await this.client
      .from("website_snapshots")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("competitor_id", competitorId)
      .order("captured_at", { ascending: false });
    return (res.data ?? []) as WebsiteSnapshotRecord[];
  }

  async claimNextQueuedSnapshot(
    workerId = "cloud-worker",
    leaseSeconds = 60
  ): Promise<WebsiteSnapshotRecord | null> {
    const rpcRes = await this.client.rpc("claim_next_snapshot", {
      p_worker_id: workerId,
      p_lease_seconds: leaseSeconds,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return (rpcRes.data[0] as WebsiteSnapshotRecord | undefined) ?? null;
    }

    const res = await this.client
      .from("website_snapshots")
      .select("*")
      .eq("status", "queued")
      .is("worker_id", null)
      .order("captured_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!res.data) return null;
    const snap = res.data as WebsiteSnapshotRecord;
    const upd = await this.client
      .from("website_snapshots")
      .update({
        worker_id: workerId,
        attempt_count: (snap.attempt_count ?? 0) + 1,
        lease_expires_at: new Date(Date.now() + leaseSeconds * 1000).toISOString(),
        title: "Capturing snapshot...",
      })
      .eq("id", snap.id)
      .eq("status", "queued")
      .is("worker_id", null)
      .select()
      .maybeSingle();
    return upd.data as WebsiteSnapshotRecord | null;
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
    const res = await this.client
      .from("website_snapshots")
      .update(patch)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as WebsiteSnapshotRecord | null;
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
    const res = await this.client.from("competitor_changes").insert(input).select().single();
    return this.unwrap<CompetitorChangeRecord>(res, "createCompetitorChange");
  }

  async listCompetitorChanges(
    workspaceId: string,
    competitorId?: string,
    limit = 50
  ): Promise<CompetitorChangeRecord[]> {
    let q = this.client.from("competitor_changes").select("*").eq("workspace_id", workspaceId);
    if (competitorId) q = q.eq("competitor_id", competitorId);
    const res = await q.order("detected_at", { ascending: false }).limit(limit);
    return (res.data ?? []) as CompetitorChangeRecord[];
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
    const next_check_at = new Date(Date.now() + input.frequency_minutes * 60_000).toISOString();
    const res = await this.client
      .from("monitoring_configs")
      .insert({ ...input, next_check_at })
      .select()
      .single();
    return this.unwrap<MonitoringConfigRecord>(res, "createMonitoringConfig");
  }

  async listMonitoringConfigs(workspaceId: string): Promise<MonitoringConfigRecord[]> {
    const res = await this.client
      .from("monitoring_configs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });
    return (res.data ?? []) as MonitoringConfigRecord[];
  }

  async getMonitoringConfig(
    workspaceId: string,
    id: string
  ): Promise<MonitoringConfigRecord | null> {
    const res = await this.client
      .from("monitoring_configs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as MonitoringConfigRecord | null;
  }

  async claimDueMonitoringConfig(cutoff: string): Promise<MonitoringConfigRecord | null> {
    const res = await this.client
      .from("monitoring_configs")
      .select("*")
      .eq("enabled", true)
      .or(`next_check_at.is.null,next_check_at.lte.${cutoff}`)
      .order("next_check_at", { ascending: true, nullsFirst: true })
      .limit(10);
    for (const config of (res.data ?? []) as MonitoringConfigRecord[]) {
      const next = new Date(Date.now() + config.frequency_minutes * 60_000).toISOString();
      const move = this.client.from("monitoring_configs").update({ next_check_at: next }).eq("id", config.id);
      // Only succeeds if nobody moved it since it was read.
      const taken = await (config.next_check_at
        ? move.eq("next_check_at", config.next_check_at)
        : move.is("next_check_at", null)
      ).select("id");
      if (taken.data?.length) return config;
    }
    return null;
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
    const res = await this.client
      .from("monitoring_configs")
      .update({ ...patch, updated_at: nowIso() })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select()
      .maybeSingle();
    return res.data as MonitoringConfigRecord | null;
  }

  async deleteMonitoringConfig(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.client
      .from("monitoring_configs")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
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
    const res = await this.client.from("monitoring_events").insert(input).select().single();
    return this.unwrap<MonitoringEventRecord>(res, "createMonitoringEvent");
  }

  async listMonitoringEvents(
    workspaceId: string,
    configId?: string,
    limit = 50
  ): Promise<MonitoringEventRecord[]> {
    let q = this.client.from("monitoring_events").select("*").eq("workspace_id", workspaceId);
    if (configId) q = q.eq("config_id", configId);
    const res = await q.order("checked_at", { ascending: false }).limit(limit);
    return (res.data ?? []) as MonitoringEventRecord[];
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
    const res = await this.client.from("reports").insert(input).select().single();
    return this.unwrap<ReportRecord>(res, "createReport");
  }

  async listReports(workspaceId: string): Promise<ReportRecord[]> {
    const res = await this.client
      .from("reports")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });
    return (res.data ?? []) as ReportRecord[];
  }

  async getReport(workspaceId: string, id: string): Promise<ReportRecord | null> {
    const res = await this.client
      .from("reports")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .maybeSingle();
    return res.data as ReportRecord | null;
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
    const res = await this.client.from("notifications").insert(input).select().single();
    return this.unwrap<NotificationRecord>(res, "createNotification");
  }

  async listNotifications(
    workspaceId: string,
    opts?: { unreadOnly?: boolean; limit?: number }
  ): Promise<NotificationRecord[]> {
    let q = this.client.from("notifications").select("*").eq("workspace_id", workspaceId);
    if (opts?.unreadOnly) q = q.eq("is_read", false);
    const res = await q.order("created_at", { ascending: false }).limit(opts?.limit ?? 100);
    return (res.data ?? []) as NotificationRecord[];
  }

  async markNotificationRead(workspaceId: string, id: string, isRead: boolean): Promise<boolean> {
    const res = await this.client
      .from("notifications")
      .update({ is_read: isRead })
      .eq("workspace_id", workspaceId)
      .eq("id", id)
      .select("id");
    return (res.data?.length ?? 0) > 0;
  }

  async markAllNotificationsRead(workspaceId: string): Promise<void> {
    await this.client
      .from("notifications")
      .update({ is_read: true })
      .eq("workspace_id", workspaceId);
  }

  async getOrCreateQuota(workspaceId: string, periodKey: string): Promise<UsageQuotaRecord> {
    const existing = await this.client
      .from("usage_quotas")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("period_key", periodKey)
      .maybeSingle();
    if (existing.data) return existing.data as UsageQuotaRecord;
    const created = await this.client
      .from("usage_quotas")
      .insert({ workspace_id: workspaceId, period_key: periodKey })
      .select()
      .single();
    return this.unwrap<UsageQuotaRecord>(created, "getOrCreateQuota");
  }

  async incrementQuotaUsage(
    workspaceId: string,
    periodKey: string,
    field: "runs_used" | "snapshots_used" | "reports_used"
  ): Promise<UsageQuotaRecord> {
    const current = await this.getOrCreateQuota(workspaceId, periodKey);
    const upd = await this.client
      .from("usage_quotas")
      .update({ [field]: current[field] + 1, updated_at: nowIso() })
      .eq("id", current.id)
      .select()
      .single();
    return this.unwrap<UsageQuotaRecord>(upd, "incrementQuotaUsage");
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
    const res = await this.client.from("audit_logs").insert(input).select().single();
    return this.unwrap<AuditLogRecord>(res, "createAuditLog");
  }

  async listAuditLogs(workspaceId: string, limit = 100): Promise<AuditLogRecord[]> {
    const res = await this.client
      .from("audit_logs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return (res.data ?? []) as AuditLogRecord[];
  }

  async upsertWorkerHeartbeat(input: {
    worker_id: string;
    provider: string;
    status: string;
    active_jobs: number;
    metadata_json?: Record<string, unknown>;
  }): Promise<void> {
    await this.client
      .from("worker_heartbeats")
      .upsert({ ...input, last_seen_at: nowIso() }, { onConflict: "worker_id" });
  }

  async listWorkerHeartbeats(): Promise<WorkerHeartbeatRecord[]> {
    const res = await this.client
      .from("worker_heartbeats")
      .select("*")
      .order("last_seen_at", { ascending: false });
    return (res.data ?? []) as WorkerHeartbeatRecord[];
  }

  async cleanupExpiredArtifacts(): Promise<number> {
    const res = await this.client.rpc("cleanup_expired_siteiq_artifacts");
    return Number(res.data ?? 0);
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
    const res = await this.client.rpc("check_rate_limit", {
      p_key: key,
      p_max: maxRequests,
      p_window_ms: windowMs,
    });
    if (res.error || !Array.isArray(res.data) || !res.data[0]) {
      throw new Error(`Supabase check_rate_limit failed: ${res.error?.message ?? "no data"}`);
    }
    const row = res.data[0] as {
      allowed: boolean;
      remaining: number;
      retry_after_seconds: number;
    };
    return {
      allowed: Boolean(row.allowed),
      remaining: Number(row.remaining ?? 0),
      retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
      backend: "postgres",
    };
  }
}
