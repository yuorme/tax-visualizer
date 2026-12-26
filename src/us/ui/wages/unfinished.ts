import type { Roster } from "../people.ts";
import type { Card } from "../topics/cards.ts";
import type { HalfBenefits, TopicEdits } from "../topics/editor.ts";
import type { TopicView } from "../topics/view.ts";
import { sameLink } from "./draft.ts";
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
  view: TopicView;
  card?: Card;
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

// Only a removal in this tab needs to know how the visitor filed before adding a spouse.
// Keep it out of shared links, and never apply it to a different household.
const priorKey = "taxcmp-us-before-spouse";
export function rememberHead(link: string, head: boolean) {
  try {
    if (head) sessionStorage.setItem(priorKey, link);
    else sessionStorage.removeItem(priorKey);
  } catch {}
}
export function wasHead(link: string) {
  try {
    const saved = sessionStorage.getItem(priorKey);
    return !!saved && sameLink(saved, link);
  } catch {
    return false;
  }
}

const benefitsKey = "taxcmp-us-benefits";

/** Social Security that isn't counted yet. A link can't hold half of it, so it stays on this device with the household. */
export function keepBenefits(link: string, benefits: HalfBenefits) {
  try {
    if (Object.keys(benefits).length) localStorage.setItem(benefitsKey, JSON.stringify({ link, benefits }));
    else localStorage.removeItem(benefitsKey);
  } catch {}
}

export function readBenefits(): { link: string; benefits: HalfBenefits } | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(benefitsKey) ?? "null");
    return typeof kept?.link === "string" && kept.benefits && typeof kept.benefits === "object" ? kept : undefined;
  } catch {}
}
