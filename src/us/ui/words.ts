/** Calculator notes also serve the verification reports. Keep references and field names off the page. */
export function plain(text: string) {
  return text
    .replace(/annual wages for earner ([12])/gi, (_, n) => (n === "1" ? "your yearly pay" : "your spouse’s yearly pay"))
    .replace(/a whole-number age for earner ([12])/gi, (_, n) =>
      n === "1" ? "your age in years" : "your spouse’s age in years",
    )
    .replace(/\bdependent (\d+)\b/gi, "Child $1")
    .replace(/^Earner 1 (?=[a-zA-Z])/, "Your ")
    .replace(/^Earner 2 (?=[a-zA-Z])/, "Spouse’s ")
    .replace(/\bearner 1\b/gi, "you")
    .replace(/\bearner 2\b/gi, "your spouse")
    .replace(/\(?https:\/\/github\.com\/yuorme\/tax-visualizer\/issues\/\d+\)?/g, "")
    .replace(/\s*\(?(?:issue\s*)?#\d+\)?/gi, "")
    .replace(/(?:^|\s)[\w.-]*[a-z][A-Z][\w.-]*:\s*/g, " ")
    .replace(/\b(?:[a-z]\w*[a-z][A-Z]\w*|(?:adult|dependent)-\d+)[\w.-]*/g, word =>
      word
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[.-]/g, " ")
        .toLowerCase(),
    )
    .replace(/\b(?:p\d+[a-z]?|us)-[\da-z-]+\b/g, "")
    .replace(/Change “[^”]+” under [^.]+\./g, "")
    .replace(/(?:2026 )?senior launch (?:example|profile)s?/gi, "Retirement example")
    .replace(/\blaunch examples?/gi, "examples")
    .replace(/\b(?:Advanced|Basic) (?:view|mode)\b/gi, "form")
    .replace(/\bthe materiality threshold\b/gi, "the estimate’s margin of error")
    .replace(/\s+([.,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
  .format;

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

/** Reveal nested questions before focusing an input or restoring an unfinished edit. */
export function reveal(el: HTMLElement) {
  for (let part = el.closest("details"); part; part = part.parentElement?.closest("details") ?? null) part.open = true;
}

export function visit(el: HTMLElement) {
  reveal(el);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "center" });
  if (el instanceof HTMLInputElement && el.type === "text") el.select();
}
