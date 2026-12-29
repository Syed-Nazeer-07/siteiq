import { describe, expect, it } from "vitest";
import { compileNaturalLanguageTest } from "@/lib/browser/nl-compiler";

const BASE = "https://x.test/";

describe("where one instruction ends", () => {
  it.each(["inspect mobile layout", "look for broken links", "scan for broken links"])(
    "splits before %s",
    (second) => {
      const { steps, notUnderstood } = compileNaturalLanguageTest(`click Continue button and ${second}`, BASE);
      expect(notUnderstood).toEqual([]);
      expect(steps.find((s) => s.type === "click")).toMatchObject({ target: "Continue" });
      expect(steps.some((s) => s.type.startsWith("audit_"))).toBe(true);
    }
  );
});

/** The steps a typed instruction turns into, without the opening visit and closing screenshot. */
const read = (prompt: string) => {
  const { steps, notUnderstood } = compileNaturalLanguageTest(prompt, BASE);
  return {
    steps: steps.slice(1, -1).map(({ description: _description, ...rest }) => rest),
    notUnderstood,
  };
};

describe("reading typed instructions", () => {
  it.each([
    ["click Get started", "Get started"],
    ["Click on the Sign up button.", "Sign up"],
    ['press "Save & continue"', "Save & continue"],
    ["verify that the signup button works", "signup"],
    ["click the Terms and Conditions link", "Terms and Conditions"],
  ])("clicks for %s", (prompt, target) => {
    expect(read(prompt)).toEqual({ steps: [{ type: "click", target }], notUnderstood: [] });
  });

  it.each([
    ["fill email with test@example.com", "email", "test@example.com"],
    ["fill the email field with jane.doe@mail.co.uk.", "email", "jane.doe@mail.co.uk"],
    ["enter hello into the search box", "search", "hello"],
    ['type "salt and pepper" into query', "query", "salt and pepper"],
  ])("fills for %s", (prompt, target, value) => {
    expect(read(prompt)).toEqual({ steps: [{ type: "fill", target, value }], notUnderstood: [] });
  });

  it("keeps a file name and a quoted phrase whole", () => {
    expect(read("open /index.html")).toEqual({
      steps: [{ type: "goto", target: "https://x.test/index.html" }],
      notUnderstood: [],
    });
    expect(read('verify "Terms and Conditions" is shown')).toEqual({
      steps: [{ type: "assert_text", expected: "Terms and Conditions" }],
      notUnderstood: [],
    });
  });

  it("splits sentences and joined actions", () => {
    expect(read("Go to pricing. Take a screenshot and then click Get started")).toEqual({
      steps: [
        { type: "navigate_link", keyword: "pricing" },
        { type: "screenshot", label: "User requested screenshot" },
        { type: "click", target: "Get started" },
      ],
      notUnderstood: [],
    });
  });

  it.each([
    "make sure the checkout total is correct",
    "add an item to the cart",
    "check that the dashboard shows my name",
    "open pricing so that I can compare the plans",
  ])("says it did not understand: %s", (prompt) => {
    expect(read(prompt)).toEqual({ steps: [], notUnderstood: [prompt] });
  });

  it("reads every part of both built-in examples", () => {
    for (const prompt of [
      "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses.",
      "Open website, navigate to pricing, verify signup button works, and check invalid email validation.",
    ]) {
      const { steps, notUnderstood } = read(prompt);
      expect(steps.map((s) => s.type)).toEqual(["navigate_link", "click", "check_email_validation"]);
      expect(notUnderstood).toEqual([]);
    }
    expect(read("Open website, run accessibility audit, test responsive layout on mobile and tablet.")).toEqual({
      steps: [{ type: "audit_accessibility" }, { type: "audit_responsive" }],
      notUnderstood: [],
    });
  });

  it("still refuses a destructive click", () => {
    expect(compileNaturalLanguageTest("click Delete account", BASE).blockedReason).toBeTruthy();
  });
});
