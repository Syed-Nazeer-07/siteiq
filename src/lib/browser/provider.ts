import type { TestCaseRecord, TestRunRecord, WebsiteRecord } from "@/lib/db";

export interface BrowserTestExecutionInput {
  run: TestRunRecord;
  website: WebsiteRecord;
  testCases: TestCaseRecord[];
  abortSignal?: AbortSignal;
}

export interface BrowserExecutionResult {
  status: "completed" | "failed" | "stopped" | "blocked_by_captcha";
  healthScore: number;
  summary: string;
}

export interface CompetitorCaptureResult {
  status: "completed" | "failed" | "blocked_by_robots";
  robotsAllowed: boolean;
  title: string;
  metaDescription: string;
  rawText: string;
  sections: Array<{ heading: string; text: string }>;
  pricing: Array<{ plan: string; price: string; context: string }>;
  navLinks: Array<{ text: string; href: string }>;
  announcements: string[];
  techStack: string[];
  screenshotBuffer: Buffer | null;
  screenshotWidth: number;
  screenshotHeight: number;
  errorMessage?: string;
}

export interface BrowserExecutionProvider {
  readonly name: string;
  executeTestRun(input: BrowserTestExecutionInput): Promise<BrowserExecutionResult>;
  captureCompetitorPage(url: string, respectRobotsTxt: boolean): Promise<CompetitorCaptureResult>;
}
