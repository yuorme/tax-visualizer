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
    "Advanced adds CPP/QPP stop and restart dates and monthly pay timing. Values set there still count at Basic, and are named here.",
  home: "Advanced adds your actual property tax bill and the property-tax relief details. Values set there still count at Basic, and are named here.",
  driving: "Advanced adds your vehicle's fuel efficiency. A value set there still counts at Basic, and is named here.",
};

/** One configured advanced field, qualified by its adult when it belongs to a person. */
export interface AdvancedValue {
  id: string;
  label: string;
  owner?: number;
}
export const valueKey = (v: Pick<AdvancedValue, "id" | "owner">) => `${v.owner ?? "household"}:${v.id}`;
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

/** Whether the field is on screen: shown at this level, for this adult, and not folded inside a closed disclosure. */
const onScreen = (el: HTMLElement) => el.checkVisibility() && !el.closest("details:not([open]), .inspected-field");

function noticeRow() {
  const item = document.createElement("li");
  const label = document.createTextNode("");
  const saved = document.createElement("span");
  saved.className = "saved-tag";
  saved.textContent = "Saved";
  const show = document.createElement("button");
  show.type = "button";
  show.className = "linkbtn";
  show.textContent = "Show";
  item.append(label, " ", show);
  return { item, label, saved, show };
}

export class TopicEditor {
  topic: Topic = "income";
  private readonly levels = new Map<Topic, boolean>(); // true: Advanced
  private unseen: AdvancedValue[] = [];
  private readonly rows = new Map<string, ReturnType<typeof noticeRow>>();
  /** Undefined until the current scenario's calculation has finished. */
  activeValues?: Set<string>;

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
    // Keep each Show button attached through blur: formatting the previous input can render between down and click.
    const list = byId("advanced-values");
    const keys = new Set(this.unseen.map(valueKey));
    for (const [key, row] of this.rows) {
      if (keys.has(key)) continue;
      row.item.remove();
      this.rows.delete(key);
    }
    this.unseen.forEach((v, i) => {
      const key = valueKey(v);
      const row = this.rows.get(key) ?? noticeRow();
      this.rows.set(key, row);
      const { label, show, saved, item } = row;
      label.textContent = v.label;
      show.dataset.show = String(i);
      show.setAttribute("aria-label", `Show ${v.label}`);
      // A blur can start another render between pointerdown and click on Show. Reserve the previous badge's
      // space until its new status arrives so the button stays under the pointer.
      saved.style.visibility = this.activeValues ? "" : "hidden";
      if (this.activeValues) {
        if (this.activeValues.has(key)) saved.remove();
        else if (!saved.parentElement) item.insertBefore(saved, show);
      }
      if (list.children[i] !== item) list.insertBefore(item, list.children[i] ?? null);
    });
  }

  /** Show the original input, including an inactive draft, without changing which inputs reach the calculation. */
  private show(value: AdvancedValue) {
    this.levels.set(this.topic, true);
    if (value.owner !== undefined && value.owner !== this.active()) this.select(value.owner);
    const field = byId(value.id);
    for (let d = field.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    this.render();
    if (!field.checkVisibility()) {
      const group = field.closest(".field");
      group?.classList.add("inspected-field");
      field.addEventListener("blur", () => group?.classList.remove("inspected-field"), { once: true });
    }
    field.focus();
  }
}
