import { describe, expect, it } from "vitest";
import { defaultCauseAndFix } from "@/lib/ai";
import type { FindingRecord } from "@/lib/db/types";

const finding = (rule: string) =>
  ({ category: "accessibility", title: `Accessibility (${rule})`, description: "", page_url: "https://example.com/" }) as FindingRecord;

describe("fix advice", () => {
  it("answers the accessibility rule that failed", () => {
    expect(defaultCauseAndFix(finding("heading-order")).fix).toContain("heading levels");
    expect(defaultCauseAndFix(finding("heading-order")).fix).not.toContain("alt");
    expect(defaultCauseAndFix(finding("image-alt")).fix).toContain("alt text");
    expect(defaultCauseAndFix(finding("label")).fix).toContain("<label>");
  });
});
