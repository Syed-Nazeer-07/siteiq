import tls from "node:tls";
import { executeCompetitorSnapshotJob, triggerCompetitorSnapshotNow } from "@/lib/competitors/runner";
import { normalizePageText } from "@/lib/competitors/normalizer";
import { getDb, type MonitoringConfigRecord, type MonitoringEventRecord } from "@/lib/db";
import { validateUrlWithDns } from "@/lib/security/url-validator";
import { dispatchWorkspaceAlert } from "./notifier";

function inspectSslCertificate(
  targetUrl: string,
  timeoutMs: number
): Promise<{ validTo: string; daysRemaining: number } | { error: string }> {
  return new Promise((resolve) => {
    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      resolve({ error: "Invalid URL" });
      return;
    }

    if (parsed.protocol !== "https:") {
      resolve({ error: "Target URL does not use HTTPS/TLS" });
      return;
    }

    const port = parsed.port ? Number(parsed.port) : 443;
    const socket = tls.connect(
      {
        host: parsed.hostname,
        port,
        servername: parsed.hostname,
        rejectUnauthorized: false,
        timeout: timeoutMs,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          socket.end();
          if (!cert || !cert.valid_to) {
            resolve({ error: "No peer TLS certificate returned" });
            return;
          }
          const expires = new Date(cert.valid_to);
          const daysRemaining = Math.floor((expires.getTime() - Date.now()) / 86_400_000);
          resolve({ validTo: expires.toISOString(), daysRemaining });
        } catch (err) {
          socket.destroy();
          resolve({ error: err instanceof Error ? err.message : "Certificate parse error" });
        }
      }
    );

    socket.on("timeout", () => {
      socket.destroy();
      resolve({ error: "TLS handshake timed out" });
    });

    socket.on("error", (err) => {
      socket.destroy();
      resolve({ error: err.message });
    });
  });
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

export async function runMonitoringCheck(
  config: MonitoringConfigRecord
): Promise<MonitoringEventRecord> {
  const db = getDb();
  const checkedAt = new Date().toISOString();
  const nextCheckAt = new Date(Date.now() + config.frequency_minutes * 60_000).toISOString();

  // Competitor snapshot monitor
  if (config.check_type === "competitor" && config.competitor_id) {
    const comp = await db.getCompetitor(config.workspace_id, config.competitor_id);
    if (!comp) {
      return db.createMonitoringEvent({
        workspace_id: config.workspace_id,
        config_id: config.id,
        status: "error",
        error_message: "Linked competitor not found",
      });
    }
    const snap = await triggerCompetitorSnapshotNow(comp);
    const done = await executeCompetitorSnapshotJob(snap);
    const changed = Boolean(
      done && done.normalized_text_hash && done.normalized_text_hash !== config.last_content_hash
    );
    const status = done?.status === "completed" ? (changed ? "changed" : "healthy") : "error";

    await db.updateMonitoringConfig(config.workspace_id, config.id, {
      last_checked_at: checkedAt,
      next_check_at: nextCheckAt,
      last_status: status,
      last_content_hash: done?.normalized_text_hash ?? config.last_content_hash,
    });

    return db.createMonitoringEvent({
      workspace_id: config.workspace_id,
      config_id: config.id,
      status,
      content_hash: done?.normalized_text_hash ?? null,
      content_changed: changed,
      details_json: { snapshotId: done?.id ?? snap.id, snapshotStatus: done?.status ?? "failed" },
    });
  }

  // Regression monitor triggers a queued test run if website + suite are configured
  if (config.check_type === "regression" && config.website_id) {
    const website = await db.getWebsite(config.workspace_id, config.website_id);
    if (!website) {
      return db.createMonitoringEvent({
        workspace_id: config.workspace_id,
        config_id: config.id,
        status: "error",
        error_message: "Linked website not found",
      });
    }
    const prevRun = await db.getPreviousCompletedRun(config.workspace_id, website.id, "");
    const run = await db.createTestRun({
      workspace_id: config.workspace_id,
      project_id: website.project_id,
      website_id: website.id,
      suite_id: config.suite_id,
      mode: "monitor",
      target_url: website.url,
      regression_from_run_id: prevRun?.id ?? null,
    });
    await db.updateMonitoringConfig(config.workspace_id, config.id, {
      last_checked_at: checkedAt,
      next_check_at: nextCheckAt,
      last_status: "healthy",
    });
    return db.createMonitoringEvent({
      workspace_id: config.workspace_id,
      config_id: config.id,
      status: "healthy",
      details_json: { queuedRunId: run.id },
    });
  }

  // HTTP / SSL / Content / Performance monitor against linked website or competitor
  let targetUrl: string | null = null;
  if (config.website_id) {
    const w = await db.getWebsite(config.workspace_id, config.website_id);
    targetUrl = w?.url ?? null;
  } else if (config.competitor_id) {
    const c = await db.getCompetitor(config.workspace_id, config.competitor_id);
    targetUrl = c?.url ?? null;
  }

  if (!targetUrl) {
    return db.createMonitoringEvent({
      workspace_id: config.workspace_id,
      config_id: config.id,
      status: "error",
      error_message: "No target URL linked to monitoring config",
    });
  }

  const ssrf = await validateUrlWithDns(targetUrl);
  if (!ssrf.valid) {
    await db.updateMonitoringConfig(config.workspace_id, config.id, {
      last_checked_at: checkedAt,
      next_check_at: nextCheckAt,
      last_status: "error",
    });
    return db.createMonitoringEvent({
      workspace_id: config.workspace_id,
      config_id: config.id,
      status: "error",
      error_message: ssrf.reason ?? "Blocked by SSRF policy",
    });
  }

  // Check SSL certificate when ssl check requested or HTTPS URL
  let sslDaysRemaining: number | null = null;
  let sslExpiresAt: string | null = config.ssl_expires_at;
  let sslError: string | null = null;
  if (config.check_type === "ssl" || targetUrl.startsWith("https://")) {
    const ssl = await inspectSslCertificate(targetUrl, config.timeout_ms);
    if ("daysRemaining" in ssl) {
      sslDaysRemaining = ssl.daysRemaining;
      sslExpiresAt = ssl.validTo;
    } else if (config.check_type === "ssl") {
      sslError = ssl.error;
    }
  }

  // Perform HTTP request with retries
  let httpStatus: number | null = null;
  let responseMs: number | null = null;
  let bodyText = "";
  let fetchError: string | null = null;
  const maxAttempts = Math.max(1, config.retry_limit + 1);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const start = Date.now();
    try {
      const res = await fetch(targetUrl, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": "SiteIQ-Monitor/1.0 (+https://siteiq.local)" },
        signal: AbortSignal.timeout(config.timeout_ms),
      });
      responseMs = Date.now() - start;
      httpStatus = res.status;

      // Validate redirect location if 3xx
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (loc) {
          const resolvedLoc = new URL(loc, targetUrl).toString();
          const redirCheck = await validateUrlWithDns(resolvedLoc);
          if (!redirCheck.valid) {
            fetchError = `Redirect blocked by SSRF policy: ${redirCheck.reason}`;
            break;
          }
          const followRes = await fetch(resolvedLoc, {
            method: "GET",
            headers: { "User-Agent": "SiteIQ-Monitor/1.0 (+https://siteiq.local)" },
            signal: AbortSignal.timeout(config.timeout_ms),
          });
          httpStatus = followRes.status;
          responseMs = Date.now() - start;
          bodyText = await followRes.text();
        }
      } else {
        bodyText = await res.text();
      }

      if (httpStatus < 500) {
        fetchError = null;
        break;
      }
      fetchError = `HTTP ${httpStatus}`;
    } catch (err) {
      responseMs = Date.now() - start;
      fetchError = err instanceof Error ? err.message : "Network request failed";
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }

  const norm = normalizePageText(stripHtmlToText(bodyText));
  const contentHash = norm.normalizedHash;
  const contentChanged = Boolean(
    config.last_content_hash && contentHash && config.last_content_hash !== contentHash
  );

  let status: MonitoringEventRecord["status"] = "healthy";
  let regressionDetected = false;

  if (fetchError || httpStatus === null || httpStatus >= 500 || sslError) {
    status = "down";
  } else if (httpStatus >= 400) {
    status = "degraded";
  } else if (sslDaysRemaining !== null && sslDaysRemaining <= 14) {
    status = "degraded";
  } else if (
    config.check_type === "performance" &&
    responseMs !== null &&
    (responseMs > 3000 ||
      (config.last_response_ms && config.last_response_ms > 50 && responseMs > config.last_response_ms * 2.5))
  ) {
    status = "degraded";
    regressionDetected = true;
  } else if (config.check_type === "content" && contentChanged) {
    status = "changed";
  }

  await db.updateMonitoringConfig(config.workspace_id, config.id, {
    last_checked_at: checkedAt,
    next_check_at: nextCheckAt,
    last_status: status,
    last_content_hash: httpStatus && httpStatus < 400 ? contentHash : config.last_content_hash,
    last_response_ms: responseMs,
    ssl_expires_at: sslExpiresAt,
  });

  const event = await db.createMonitoringEvent({
    workspace_id: config.workspace_id,
    config_id: config.id,
    status,
    http_status: httpStatus,
    response_ms: responseMs,
    ssl_days_remaining: sslDaysRemaining,
    content_hash: contentHash,
    content_changed: contentChanged,
    regression_detected: regressionDetected,
    error_message: fetchError ?? sslError,
    details_json: { targetUrl, noiseFiltered: norm.noiseLinesFiltered },
  });

  // Alerting logic
  if ((status === "down" || status === "degraded") && config.alert_on_failure) {
    await dispatchWorkspaceAlert({
      workspaceId: config.workspace_id,
      type: status === "down" ? "monitor_down" : "monitor_degraded",
      severity: status === "down" ? "critical" : "high",
      title: `Monitor "${config.name}" is ${status}`,
      message: `${targetUrl} returned ${
        httpStatus ? `HTTP ${httpStatus}` : fetchError ?? sslError ?? "error"
      }${responseMs ? ` in ${responseMs}ms` : ""}${
        sslDaysRemaining !== null ? ` (SSL expires in ${sslDaysRemaining} days)` : ""
      }.`,
      entityType: "monitoring_config",
      entityId: config.id,
      sendEmail: true,
    });
  } else if (status === "changed" && config.alert_on_change) {
    await dispatchWorkspaceAlert({
      workspaceId: config.workspace_id,
      type: "monitor_content_changed",
      severity: "medium",
      title: `Content change detected on "${config.name}"`,
      message: `Normalized content hash changed on ${targetUrl} (${norm.noiseLinesFiltered} dynamic noise lines ignored).`,
      entityType: "monitoring_config",
      entityId: config.id,
      sendEmail: false,
    });
  }

  return event;
}
