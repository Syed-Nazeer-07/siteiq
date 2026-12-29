/**
 * Every string a control could be known by, most authoritative first. The safety guard
 * checks all of them, because a harmless one must not hide a destructive one.
 *
 * Runs inside the page (`locator.evaluate(controlNames)`), so it cannot use anything
 * from this module. It has no named inner functions either: the tsx worker wraps those
 * in a helper that does not exist in the page.
 */
export function controlNames(el: Element): string[] {
  const names: string[] = [];
  const root = el.getRootNode() as Document | ShadowRoot;
  const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .map((id) => (id ? root.getElementById(id) : null))
    .filter((node): node is HTMLElement => node !== null);
  const ownLabel = el.getAttribute("aria-label");
  /** What each referenced element says, so that together they can be read as one name. */
  const referenced: string[] = [];
  const sources = [
    ...labelledBy,
    el,
    ...Array.from((el as HTMLInputElement).labels ?? []),
  ];

  for (const source of sources) {
    if (source === el) names.push(ownLabel ?? "");

    // Text, picture names and CSS-generated text, in the order they are read.
    const parts: string[] = [];
    const attributes: string[] = [];
    const walker = el.ownerDocument.createTreeWalker(source, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node: Node | null = source;
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue ?? "");
      } else {
        const element = node as Element;
        const label = element === el ? null : element.getAttribute("aria-label");
        const alt = element.getAttribute("alt");
        const title = element.getAttribute("title");
        parts.push(label ?? "", alt ?? "");
        attributes.push(label ?? "", alt ?? "", title ?? "");
        for (const pseudo of ["::before", "::after"]) {
          const content = getComputedStyle(element, pseudo).content;
          if (content.startsWith('"')) parts.push(content.slice(1, -1));
        }
      }
      node = walker.nextNode();
    }
    if (labelledBy.includes(source as HTMLElement)) referenced.push(parts.join(" "));
    names.push(parts.join(" "), source.textContent ?? "", (source as HTMLElement).innerText ?? "");

    // An input button is named by its value; a <button>'s value is data, not a name.
    if (source === el && el.matches("input[type='button'], input[type='submit'], input[type='reset']")) {
      names.push((el as HTMLInputElement).value);
    }
    names.push(...attributes);
  }

  // `aria-labelledby="a b"` is read as one name: "Delete" and "account" make "Delete account".
  if (referenced.length > 1) names.unshift(referenced.join(" "));

  // Never shortened: the words that make a control destructive may come at the end.
  const tidy = names.map((name) => name.replace(/\s+/g, " ").trim()).filter(Boolean);
  return [...new Set(tidy)];
}
