/** Fails loudly when the page markup lacks something the script expects. */
export function must<T>(v: T | null | undefined, what: string): T {
  if (v == null) throw new Error(`Missing ${what}`);
  return v;
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => must(document.getElementById(id), `#${id}`) as T;
/** The first element under root that matches sel. */
export const qs = <T extends Element = HTMLElement>(root: ParentNode, sel: string) =>
  must(root.querySelector<T>(sel), sel);
/** The element at or above an event target that matches sel (none for the document, window or a text node). */
export const closest = <T extends Element = HTMLElement>(t: EventTarget | null, sel: string) =>
  t instanceof Element ? t.closest<T>(sel) : null;
