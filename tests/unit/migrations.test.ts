import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(__dirname, "../../supabase/migrations");
const sql = fs
  .readdirSync(dir)
  .sort()
  .map((file) => fs.readFileSync(path.join(dir, file), "utf8"))
  .join("\n")
  .replace(/--.*$/gm, "");

/** Row-level security policies call this one as the signed-in user. */
const CALLABLE = new Set(["is_workspace_member"]);

describe("database functions that run with owner rights", () => {
  const definers = sql
    .split(/CREATE OR REPLACE FUNCTION\s+/i)
    .slice(1)
    .filter((block) => /SECURITY DEFINER/i.test(block.split("$$")[0]!))
    .map((block) => block.match(/^public\.(\w+)/)![1]!);
  const revoked = (sql.match(/REVOKE EXECUTE ON FUNCTION[^;]+FROM PUBLIC, anon, authenticated;/gi) ?? []).join("\n");

  it("are closed to anonymous and signed-in callers", () => {
    expect(definers.length).toBeGreaterThan(0);
    const open = definers.filter((name) => !CALLABLE.has(name) && !revoked.includes(`public.${name}(`));
    expect(open).toEqual([]);
  });
});
