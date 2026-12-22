import { createClient } from "@supabase/supabase-js";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "siteiq-artifacts";

  if (!url || !serviceKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Set them before running setup-supabase."
    );
    process.exit(1);
  }

  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify database tables exist
  const tables = [
    "users",
    "workspaces",
    "workspace_members",
    "projects",
    "websites",
    "test_runs",
    "rate_limits",
    "worker_heartbeats",
  ];

  for (const tbl of tables) {
    const { error } = await client.from(tbl).select("id", { head: true, count: "exact" });
    if (error && !error.message.includes("column")) {
      console.error(
        `Table check failed for "${tbl}": ${error.message}. Apply supabase/migrations/0001_initial_schema.sql and 0002_rate_limits_and_worker_reliability.sql first.`
      );
      process.exit(1);
    }
  }
  console.log("Verified all required Supabase PostgreSQL tables.");

  // Ensure private storage bucket exists
  const { data: buckets, error: listErr } = await client.storage.listBuckets();
  if (listErr) {
    console.error("Failed to list Supabase Storage buckets:", listErr.message);
    process.exit(1);
  }

  const existing = buckets?.find((b) => b.name === bucket);
  if (!existing) {
    const { error: createErr } = await client.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: ["image/png", "image/jpeg", "application/pdf"],
    });
    if (createErr) {
      console.error("Failed to create storage bucket:", createErr.message);
      process.exit(1);
    }
    console.log(`Created private Supabase Storage bucket "${bucket}".`);
  } else {
    console.log(`Verified private Supabase Storage bucket "${bucket}" (public=${existing.public}).`);
  }

  console.log("Supabase verification and bucket setup complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
