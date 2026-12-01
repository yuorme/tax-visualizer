// The scenario topics under pay and deductions (#tabbar, #panel-<topic>), each shown at a Basic or Advanced level.
//
// Exactly one topic is open. Advanced adds rare inputs and overrides to Basic (CSS hides .advanced-fields in a
// .basic panel), so switching level never changes a value. The level is a reading preference kept for this visit only:
// not in storage or the shared link. A topic opens in Advanced the first time it is shown when the scenario already
// sets one of its advanced values, which is how a shared link opens them. Whatever the level, the editor names every
// advanced value it isn't showing, for both adults, and each name has a Show action that opens it.

export const TOPICS = ["income", "retirement", "family", "home", "driving"] as const;
export type Topic = (typeof TOPICS)[number];
export const isTopic = (t: unknown): t is Topic => TOPICS.some(x => x === t);

const NAMES: Record<Topic, string> = {
  income: "Other income",
  retirement: "Retirement",
  family: "Household",
  home: "Home",
  driving: "Driving",
};
/** What Advanced adds, for the info button beside the level switch. Household has no advanced inputs. */
const ADVANCED: Partial<Record<Topic, string>> = {
  income:
    "Advanced adds portfolio entry, non-eligible and foreign dividends, and the tax withheld abroad. Values set there still count at Basic, and are named here.",
  retirement:
    "Advanced adds the CPP/QPP pension start, stop and restart dates, and monthly pay timing. Values set there still count at Basic, and are named here.",
  home: "Advanced adds the municipal rate, your actual property tax bill and the property-tax relief details. Values set there still count at Basic, and are named here.",
  driving: "Advanced adds your vehicle's fuel efficiency. A value set there still counts at Basic, and is named here.",
};

/** One advanced value the scenario sets: the field that edits it, its name, its adult (none for the household), and
 *  whether it changes the result yet (a withholding rate with no foreign dividends, say, doesn't). */
export interface AdvancedValue {
  id: string;
  label: string;
  owner?: number;
  counts: boolean;
}
export type AdvancedValues = Record<Topic, AdvancedValue[]>;
export const noAdvancedValues = (): AdvancedValues => ({
  income: [],
  retirement: [],
  family: [],
  home: [],
  driving: [],
});

const byId = <T extends HTMLElement = HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

/** Whether the field's own conditions show it, whatever the level: the attribute `hidden` means "doesn't apply". */
export function applies(el: HTMLElement) {
  for (let node: HTMLElement | null = el; node && !node.classList.contains("tab-panel"); node = node.parentElement)
    if (node.hidden) return false;
  return true;
}
/** Whether the field is on screen: shown at this level, for this adult, and not folded inside a closed disclosure. */
const onScreen = (el: HTMLElement | null) => !!el?.checkVisibility() && !el.closest("details:not([open])");

export class TopicEditor {
  topic: Topic = "income";
  private readonly levels = new Map<Topic, boolean>(); // true: Advanced
  private unseen: AdvancedValue[] = [];

  /**
   * @param values the advanced values the scenario sets, by topic
   * @param active the adult whose inputs the editor shows
   * @param select shows another adult's inputs, re-rendering the editors synchronously
   */
  constructor(
    private readonly values: () => AdvancedValues,
    private readonly active: () => number,
    private readonly select: (person: number) => void,
  ) {
    byId("level").addEventListener("click", e => {
      const button = e.target instanceof Element ? e.target.closest("button") : null;
      if (!button) return;
      this.levels.set(this.topic, button.id === "advanced-level");
      this.render();
    });
    byId("advanced-values").addEventListener("click", e => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button[data-show]") : null;
      const value = button && this.unseen[Number(button.dataset.show)];
      if (value) this.show(value);
    });
  }

  advanced(topic: Topic) {
    return this.levels.get(topic) ?? false;
  }

  /** Opens a topic; the first time, at Advanced when the scenario sets one of its advanced values. */
  open(topic: Topic) {
    this.topic = topic;
    this.render();
  }

  render() {
    const values = this.values();
    const topic = this.topic;
    const hasLevels = topic in ADVANCED;
    if (!this.levels.has(topic)) this.levels.set(topic, hasLevels && values[topic].length > 0);
    const advanced = this.advanced(topic);
    for (const t of TOPICS) {
      const selected = t === topic;
      byId(`tab-${t}`).setAttribute("aria-expanded", String(selected));
      const panel = byId(`panel-${t}`);
      panel.hidden = !selected;
      panel.classList.toggle("basic", !this.advanced(t));
    }
    // The editors must show this adult and level before anything can be measured as on screen.
    this.unseen = values[topic].filter(
      v => (v.owner !== undefined && v.owner !== this.active()) || !onScreen(byId(v.id)),
    );
    for (const t of TOPICS) {
      const marked = t === topic ? this.unseen.length > 0 : values[t].length > 0;
      const marker = byId(`tab-${t}`).querySelector<HTMLElement>(".custom-marker");
      if (marker) marker.hidden = !marked;
    }
    byId("editor-title").textContent = NAMES[topic];
    byId("level-tools").hidden = !hasLevels;
    byId("level-info").dataset.tip = ADVANCED[topic] ?? "";
    byId("basic-level").setAttribute("aria-pressed", String(!advanced));
    byId("advanced-level").setAttribute("aria-pressed", String(advanced));
    const note = byId("advanced-note");
    note.hidden = this.unseen.length === 0;
    byId("advanced-note-title").textContent = advanced ? "Also set:" : "Set in Advanced:";
    byId("advanced-values").replaceChildren(
      ...this.unseen.map((v, i) => {
        const item = document.createElement("li");
        item.append(v.label);
        if (!v.counts) {
          const saved = document.createElement("span");
          saved.className = "saved-tag";
          saved.textContent = "Saved";
          item.append(" ", saved);
        }
        // A field its own conditions hide (relief for another province, say) can't be shown until they change.
        if ((v.owner !== undefined && v.owner !== this.active()) || applies(byId(v.id))) {
          const show = document.createElement("button");
          show.type = "button";
          show.className = "linkbtn";
          show.dataset.show = String(i);
          show.textContent = "Show";
          show.setAttribute("aria-label", `Show ${v.label}`);
          item.append(" ", show);
        }
        return item;
      }),
    );
  }

  /** Opens the value's level and adult, unfolds its disclosures and focuses it (or the Advanced button, when the
   *  value's own field is hidden because it doesn't apply yet). */
  private show(value: AdvancedValue) {
    this.levels.set(this.topic, true);
    if (value.owner !== undefined && value.owner !== this.active()) this.select(value.owner);
    const field = byId(value.id);
    for (let d = field.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    this.render();
    (field.checkVisibility() ? field : byId("advanced-level")).focus();
  }
}
