const STEP_NAMES: Record<string, string> = {
  navigate: "Open page",
  goto: "Open page",
  navigate_link: "Follow link",
  click: "Click",
  fill: "Type",
  result: "Result",
  scroll: "Scroll",
  audit_links: "Check links and images",
  audit_buttons: "Check buttons",
  check_links: "Check links and images",
  not_understood: "Not tested",
  audit_accessibility: "Check accessibility",
  audit_responsive: "Check screen sizes",
  form_validation: "Check email field",
  check_email_validation: "Check email field",
  login_flow: "Sign in",
  assert_text: "Check text",
  captcha_check: "CAPTCHA check",
  safety_guard: "Blocked by safety rule",
};

export const stepName = (action: string) =>
  STEP_NAMES[action] ?? action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** What the pointer was doing, for steps that used it. */
export const pointerVerb = (action: string) =>
  action === "click" || action === "navigate_link" ? "Click" : action === "login_flow" ? "Submit" : "Type";
