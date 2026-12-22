import { diffLines } from "diff";
import type { CompetitorChangeCategory, WebsiteSnapshotRecord } from "@/lib/db";

export interface DetectedCompetitorDiff {
  category: CompetitorChangeCategory;
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  summary: string;
  diff_json: Record<string, unknown>;
  evidence_json: Record<string, unknown>;
}

export interface PricingDiffRow {
  plan: string;
  before: string | null;
  after: string | null;
  status: "added" | "removed" | "updated" | "unchanged";
}

export interface SnapshotComparisonReport {
  hasMeaningfulChanges: boolean;
  noiseFilteredCount: number;
  changes: DetectedCompetitorDiff[];
  pricingComparison: PricingDiffRow[];
  lineDiffs: Array<{ added?: boolean; removed?: boolean; value: string }>;
}

function stableKey(items: Array<{ plan: string; price: string }>): Map<string, string> {
  const m = new Map<string, string>();
  for (const item of items) {
    m.set(item.plan.toLowerCase(), item.price);
  }
  return m;
}

export function compareSnapshots(
  fromSnap: WebsiteSnapshotRecord,
  toSnap: WebsiteSnapshotRecord,
  noiseFilteredCount = 0
): SnapshotComparisonReport {
  const changes: DetectedCompetitorDiff[] = [];

  // 1. Pricing changes
  const oldPrices = stableKey(fromSnap.pricing_json);
  const newPrices = stableKey(toSnap.pricing_json);
  const pricingDiffs: Array<{ plan: string; from: string | null; to: string | null }> = [];
  const pricingComparison: PricingDiffRow[] = [];
  for (const [plan, newPrice] of newPrices.entries()) {
    const oldPrice = oldPrices.get(plan) ?? null;
    if (oldPrice === null) {
      pricingDiffs.push({ plan, from: null, to: newPrice });
      pricingComparison.push({ plan, before: null, after: newPrice, status: "added" });
    } else if (oldPrice !== newPrice) {
      pricingDiffs.push({ plan, from: oldPrice, to: newPrice });
      pricingComparison.push({ plan, before: oldPrice, after: newPrice, status: "updated" });
    } else {
      pricingComparison.push({ plan, before: oldPrice, after: newPrice, status: "unchanged" });
    }
  }
  for (const [plan, oldPrice] of oldPrices.entries()) {
    if (!newPrices.has(plan)) {
      pricingDiffs.push({ plan, from: oldPrice, to: null });
      pricingComparison.push({ plan, before: oldPrice, after: null, status: "removed" });
    }
  }
  if (pricingDiffs.length > 0) {
    changes.push({
      category: "pricing",
      severity: "critical",
      title: `Pricing updated across ${pricingDiffs.length} tier(s)`,
      summary: pricingDiffs
        .map((d) => `${d.plan}: ${d.from ?? "(new)"} -> ${d.to ?? "(removed)"}`)
        .join("; "),
      diff_json: { pricingDiffs },
      evidence_json: { fromPricing: fromSnap.pricing_json, toPricing: toSnap.pricing_json },
    });
  }

  // 2. Navigation / structural changes
  const oldNav = new Set(fromSnap.nav_links_json.map((n) => `${n.text}::${n.href}`));
  const newNav = new Set(toSnap.nav_links_json.map((n) => `${n.text}::${n.href}`));
  const addedNav = toSnap.nav_links_json.filter((n) => !oldNav.has(`${n.text}::${n.href}`));
  const removedNav = fromSnap.nav_links_json.filter((n) => !newNav.has(`${n.text}::${n.href}`));
  if (addedNav.length > 0 || removedNav.length > 0) {
    changes.push({
      category: "navigation",
      severity: addedNav.length + removedNav.length >= 3 ? "high" : "medium",
      title: `Navigation structure changed (+${addedNav.length} / -${removedNav.length} links)`,
      summary: `Added: ${addedNav.map((n) => n.text).join(", ") || "none"}. Removed: ${
        removedNav.map((n) => n.text).join(", ") || "none"
      }.`,
      diff_json: { addedNav, removedNav },
      evidence_json: { fromCount: fromSnap.nav_links_json.length, toCount: toSnap.nav_links_json.length },
    });
  }

  // 3. Announcements / launches
  const oldAnn = new Set(fromSnap.announcements_json);
  const newAnn = new Set(toSnap.announcements_json);
  const addedAnn = toSnap.announcements_json.filter((a) => !oldAnn.has(a));
  const removedAnn = fromSnap.announcements_json.filter((a) => !newAnn.has(a));
  if (addedAnn.length > 0) {
    changes.push({
      category: "announcements",
      severity: "high",
      title: `New announcement or banner detected`,
      summary: addedAnn.join(" | "),
      diff_json: { addedAnn, removedAnn },
      evidence_json: { announcements: toSnap.announcements_json },
    });
  }

  // 4. Positioning / Title & Meta changes
  if (fromSnap.title !== toSnap.title || fromSnap.meta_description !== toSnap.meta_description) {
    changes.push({
      category: "positioning",
      severity: "medium",
      title: "Page title or positioning metadata updated",
      summary: `Title: "${fromSnap.title}" -> "${toSnap.title}"`,
      diff_json: {
        fromTitle: fromSnap.title,
        toTitle: toSnap.title,
        fromMeta: fromSnap.meta_description,
        toMeta: toSnap.meta_description,
      },
      evidence_json: { titleChanged: fromSnap.title !== toSnap.title },
    });
  }

  // 5. Feature & Section additions / copy changes (based on normalized text!)
  const oldHeadings = new Set(fromSnap.sections_json.map((s) => s.heading));
  const newHeadings = new Set(toSnap.sections_json.map((s) => s.heading));
  const addedHeadings = toSnap.sections_json.filter((s) => !oldHeadings.has(s.heading));
  const removedHeadings = fromSnap.sections_json.filter((s) => !newHeadings.has(s.heading));

  if (addedHeadings.length > 0) {
    changes.push({
      category: addedHeadings.length >= 3 && removedHeadings.length >= 2 ? "redesign" : "features",
      severity: "high",
      title:
        addedHeadings.length >= 3 && removedHeadings.length >= 2
          ? "Significant landing page layout / section redesign"
          : `New section(s) added: ${addedHeadings.map((h) => h.heading).slice(0, 3).join(", ")}`,
      summary: `Added headings: ${addedHeadings.map((h) => h.heading).join(", ")}.`,
      diff_json: {
        addedHeadings: addedHeadings.map((h) => h.heading),
        removedHeadings: removedHeadings.map((h) => h.heading),
      },
      evidence_json: { addedSections: addedHeadings.slice(0, 5) },
    });
  }

  // 6. Technology stack changes
  const oldTech = new Set(fromSnap.tech_stack_json);
  const newTech = new Set(toSnap.tech_stack_json);
  const addedTech = toSnap.tech_stack_json.filter((t) => !oldTech.has(t));
  const removedTech = fromSnap.tech_stack_json.filter((t) => !newTech.has(t));
  if (addedTech.length > 0 || removedTech.length > 0) {
    changes.push({
      category: "tech_stack",
      severity: "low",
      title: "Detectable technology stack changed",
      summary: `Added: ${addedTech.join(", ") || "none"}. Removed: ${removedTech.join(", ") || "none"}.`,
      diff_json: { addedTech, removedTech },
      evidence_json: { techStack: toSnap.tech_stack_json },
    });
  }

  // 7. Normalized marketing copy diff (only if hash changed and not already solely explained above, or always record copy diff if text changed)
  const lineDiffs = diffLines(fromSnap.normalized_text, toSnap.normalized_text).map((part) => ({
    added: part.added,
    removed: part.removed,
    value: part.value,
  }));

  if (
    fromSnap.normalized_text_hash !== toSnap.normalized_text_hash &&
    changes.length === 0
  ) {
    const addedLines = lineDiffs.filter((d) => d.added).map((d) => d.value.trim()).filter(Boolean);
    const removedLines = lineDiffs.filter((d) => d.removed).map((d) => d.value.trim()).filter(Boolean);
    changes.push({
      category: "copy",
      severity: "medium",
      title: "Meaningful copy change detected",
      summary: `Normalized text changed (+${addedLines.length} / -${removedLines.length} segment(s) after filtering ${noiseFilteredCount} dynamic noise lines).`,
      diff_json: {
        addedSample: addedLines.slice(0, 6),
        removedSample: removedLines.slice(0, 6),
      },
      evidence_json: {
        fromHash: fromSnap.normalized_text_hash,
        toHash: toSnap.normalized_text_hash,
      },
    });
  }

  return {
    hasMeaningfulChanges: changes.length > 0,
    noiseFilteredCount,
    changes,
    pricingComparison,
    lineDiffs,
  };
}
