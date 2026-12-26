import { qs } from "../../../ui/dom.ts";

type List = "adults" | "dependents";
export interface Chip {
  id: string;
  list: List;
  /** The place in that list, which the form's controls are numbered by. */
  at: number;
  name: string;
  detail: string;
  /** Their boxes are still blank, so they don't count yet. */
  joining: boolean;
  /** What has to be finished together with this chip. */
  group: string | undefined;
}

/** One chip for each person, and the buttons that add one. Everything the chips show comes from `show`. */
export function peopleChips(
  root: HTMLElement,
  act: { open: (chip: Chip) => void; remove: (chip: Chip) => void; add: (list: List) => void },
) {
  const chips = new Map<string, { el: HTMLElement; chip: Chip }>();
  function adder(list: List, text: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "person add";
    button.textContent = text;
    button.onclick = () => act.add(list);
    return button;
  }
  const addSpouse = adder("adults", "+ Spouse");
  const addChild = adder("dependents", "+ Child");

  function create(chip: Chip) {
    const el = document.createElement("div");
    el.className = "us-person";
    el.innerHTML = `<button type="button" class="person"><b></b><small></small></button>`;
    const made = { el, chip };
    qs<HTMLElement>(el, ".person").onclick = () => act.open(made.chip);
    if (chip.list === "dependents" || chip.at) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "us-person-x";
      remove.textContent = "×";
      remove.onclick = () => act.remove(made.chip);
      el.append(remove);
    }
    return made;
  }

  return {
    show(people: readonly Chip[], room: Record<List, boolean>) {
      const before = new Map(chips);
      chips.clear();
      for (const chip of people) {
        const made = before.get(chip.id) ?? create(chip);
        chips.set(chip.id, made);
        made.chip = chip;
        const { el } = made;
        el.classList.toggle("is-joining", chip.joining);
        if (chip.group) el.dataset.group = chip.group;
        else delete el.dataset.group;
        qs(el, "b").textContent = chip.name;
        qs(el, "small").textContent = chip.detail;
        el.querySelector(".us-person-x")?.setAttribute("aria-label", `Remove ${chip.name.toLowerCase()}`);
      }
      const of = (list: List) => people.filter(chip => chip.list === list).map(chip => chips.get(chip.id)?.el ?? "");
      const order = [
        ...of("adults"),
        ...(room.adults ? [addSpouse] : []),
        ...of("dependents"),
        ...(room.dependents ? [addChild] : []),
      ];
      if (order.length === root.children.length && order.every((el, i) => el === root.children[i])) return;
      const focused = document.activeElement;
      root.replaceChildren(...order);
      if (focused instanceof HTMLElement && root.contains(focused)) focused.focus({ preventScroll: true });
    },
    /** Once a chip has gone, the focus goes to the button that brings one back. */
    focusAdder(list: List) {
      (list === "adults" ? addSpouse : addChild).focus({ preventScroll: true });
    },
  };
}
