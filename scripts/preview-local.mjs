/**
 * Serves the production build against a throwaway local database, so screens can
 * be checked without touching cloud data. Run `npm run build` first.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

const port = process.env.PORT ?? "3007";

spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", port, "-H", "127.0.0.1"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    SITEIQ_FORCE_LOCAL_DB: "1",
    SITEIQ_AI_PROVIDER: "deterministic",
    SITEIQ_DB_PATH: path.resolve("data/preview.db"),
    SITEIQ_STORAGE_DIR: path.resolve("data/preview-storage"),
    SESSION_SECRET: crypto.createHash("sha256").update("siteiq-local-preview-session").digest("hex"),
    CREDENTIALS_ENCRYPTION_KEY: crypto.createHash("sha256").update("siteiq-local-preview-credentials").digest("hex"),
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
    NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${port}`,
  },
}).on("exit", (code) => process.exit(code ?? 0));
