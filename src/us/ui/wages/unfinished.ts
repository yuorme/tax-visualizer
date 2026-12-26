import type { Roster } from "../people.ts";
import type { TopicEdits } from "../topics/editor.ts";
import type { TopicView } from "../topics/view.ts";
import type { Entry } from "./fields.ts";

/**
 * Work that isn't finished stays in this browser tab, so a reload brings it back. It belongs to the household whose
 * link was open. Opening another household drops it, and it never enters a link or the device save.
 */
export interface Unfinished {
  link: string;
  /** Entries of the wage form that the visitor has left, by control name. A number that can't be read is null. */
  entries: [string, { entry: Entry | null; text: string }][];
  /** Who the rows of the form stand for, so that nobody new gets the id of a person who has left. */
  roster: Roster;
  defaults: string[];
  topics?: TopicEdits;
  partialBenefits?: [string, string][];
  view: TopicView;
  /** Controls edited since the household was accepted, latest last. */
  edits: string[];
  /** Text that was being typed and hadn't been left. It isn't an entry yet. */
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
