import type { TopicEdits } from "../topics/editor.ts";
import type { TopicView } from "../topics/view.ts";

/**
 * Work that isn't finished stays in this browser tab, so a reload brings it back. It belongs to the household whose
 * link was open. Opening another household drops it, and it never enters a link or the device save.
 */
export interface Unfinished {
  link: string;
  /** Finished entries of the wage form by control name, as the visitor typed or chose them. */
  entries: [string, string | boolean][];
  topics?: TopicEdits;
  view: TopicView;
  /** Controls edited since the household was accepted, latest last. */
  edits: string[];
  groups: string[];
  /** Text that was being typed and hadn't been left. */
  typed?: { id: string; text: string };
}

const key = "taxcmp-us-unfinished";

export function keepUnfinished(work: Unfinished | undefined) {
  try {
    if (work) sessionStorage.setItem(key, JSON.stringify(work));
    else sessionStorage.removeItem(key);
  } catch {}
}

export function readUnfinished(): Unfinished | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") ?? undefined;
  } catch {}
}
