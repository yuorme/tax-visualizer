import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import { personGroup } from "../people.ts";

type Dependent = FilingUnit["dependents"][number];
export type DcCare = NonNullable<Dependent["dcChildCare"]>;

export function dcCareChildren(scenario: UsScenario, ageLimit: number | undefined) {
  if (scenario.home !== "US-DC" || ageLimit === undefined) return [];
  const unit = scenario.filingUnit;
  return unit.dependents.flatMap((child, index) => {
    if (child.age > ageLimit || !(child.childTaxCreditQualifyingChild || child.otherDependentCreditEligible)) return [];
    const shared = unit.dependentCare?.persons.find(person => person.personId === child.id)?.netExpenses;
    return [{ child, number: index + 1, sharedItemization: Array.isArray(shared) }];
  });
}

type CareChild = ReturnType<typeof dcCareChildren>[number];
type Save = (id: string, care?: DcCare) => void;
type PaymentText = Record<"month" | "facility" | "paid", string>;
/** What a form holds before it is applied. */
export type DcCareText = Record<"birth" | "subsidy" | "claimant" | "mode", string> & { payments: PaymentText[] };

export function dcCareText(care?: DcCare): DcCareText {
  return {
    birth: care?.birthMonth.toString() ?? "",
    subsidy: care?.receivedDistrictSubsidy.toString() ?? "",
    claimant: care?.claimedByAnotherTaxpayer.toString() ?? "",
    mode: care?.payments?.length ? "itemize" : care?.payments ? "none" : "",
    payments: (care?.payments ?? []).map(({ serviceMonth, qualifiedDcFacility, amountPaid }) => ({
      month: String(serviceMonth),
      facility: String(qualifiedDcFacility),
      paid: String(amountPaid),
    })),
  };
}

export const dcCareTip =
  "Schedule ELC uses the child's age at the end of September and can limit pre-K service months. When missing facts together can change DC tax by at most $15, the estimate assumes a January birthday, no District subsidy or competing claim, and uses available eligible payment details. The estimate assumes no additional eligible payments from excluded employer benefits within that limit.";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long" });
const months = Array.from({ length: 12 }, (_, month): [string, string] => [
  String(month + 1),
  monthFormat.format(new Date(2000, month, 1)),
]);
const yesNo: [string, string][] = [
  ["false", "No"],
  ["true", "Yes"],
];

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(label: string, action: () => void) {
  const control = make("button", label);
  control.type = "button";
  control.className = "linkbtn";
  control.onclick = action;
  return control;
}

function caption(label: HTMLElement, help: string) {
  const row = make("div");
  row.className = "us-label";
  const info = make("button", "i");
  info.type = "button";
  info.className = "info";
  info.setAttribute("aria-label", `About ${label.textContent?.toLowerCase()}`);
  info.dataset.tip = help;
  row.append(label, info);
  return row;
}

function careField(control: HTMLInputElement | HTMLSelectElement, label: string, help: string) {
  const field = make("div");
  field.className = "us-care-field";
  const labelEl = make("label", label);
  labelEl.htmlFor = control.id;
  field.append(caption(labelEl, help), control);
  return field;
}

function select(id: string, empty: string, choices: [string, string][], selected?: string) {
  const control = make("select");
  control.id = id;
  control.add(new Option(empty, ""));
  for (const [value, label] of choices) control.add(new Option(label, value));
  control.value = selected ?? "";
  return control;
}

function paymentEditor(id: string, saved: DcCareText) {
  const mode = select(
    `${id}-payments`,
    "Use default",
    [
      ["none", "No Schedule ELC payments"],
      ["itemize", "Enter payments"],
    ],
    saved.mode,
  );
  const section = make("div");
  const list = make("div");
  const readRows = new Map<HTMLElement, () => PaymentText>();
  let next = 0;
  function addRow(payment?: PaymentText) {
    const row = make("div");
    row.className = "us-dc-payment";
    const rowId = `${id}-payment-${++next}`;
    const grid = make("div");
    grid.className = "us-care-grid";
    const month = select(`${rowId}-month`, "Choose a month", months, payment?.month);
    const facility = select(`${rowId}-facility`, "Choose yes or no", yesNo, payment?.facility);
    const paid = make("input");
    paid.id = `${rowId}-amount`;
    paid.type = "number";
    paid.min = "0";
    paid.step = "0.01";
    paid.inputMode = "decimal";
    paid.value = payment?.paid ?? "";
    month.required = facility.required = paid.required = true;
    grid.append(
      careField(month, "Service month", "Choose the month when care was provided."),
      careField(
        paid,
        "Amount paid (USD)",
        "Enter the payment for this month after state social-service reimbursements.",
      ),
      careField(
        facility,
        "Qualified DC facility",
        "Choose Yes for a DC facility licensed by OSSE or operated by the federal government or a private provider on federal property.",
      ),
    );
    const remove = button("Remove payment", () => {
      readRows.delete(row);
      row.remove();
      if (!readRows.size) {
        mode.value = "none";
        syncMode();
        mode.focus();
      } else add.focus();
    });
    row.append(grid, remove);
    readRows.set(row, () => ({ month: month.value, facility: facility.value, paid: paid.value }));
    list.append(row);
    return month;
  }
  const add = button("Add payment", () => addRow().focus());
  const itemization = make("fieldset");
  itemization.className = "us-care-person";
  itemization.append(make("legend", "Monthly payments"), list, add);
  function syncMode() {
    const itemized = mode.value === "itemize";
    itemization.hidden = itemization.disabled = !itemized;
    if (itemized && !readRows.size) addRow();
  }
  for (const payment of saved.payments) addRow(payment);
  mode.onchange = syncMode;
  syncMode();
  section.append(
    careField(
      mode,
      "Schedule ELC payments",
      "Itemize payments by service month and facility. Include all eligible DC payments, including care outside the federal work-related claim. Use No Schedule ELC payments to declare zero.",
    ),
    itemization,
  );
  return {
    section,
    read: () => ({ mode: mode.value, payments: [...readRows.values()].map(read => read()) }),
  };
}

function careForm(
  { child, number, sharedItemization }: CareChild,
  save: Save,
  typed: (id: string, form: HTMLFormElement, text?: DcCareText) => void,
  unapplied?: DcCareText,
) {
  const care = child.dcChildCare;
  const text = unapplied ?? dcCareText(care);
  const id = `us-dc-care-${number}`;
  const form = make("form");
  form.id = `${id}-form`;
  const section = make("fieldset");
  section.className = "us-care-person";
  section.append(make("legend", `Schedule ELC · Dependent ${number}`));
  const title = caption(make("span", "Child facts"), dcCareTip);
  const origin = make("small", care ? "User-entered" : "Default");
  origin.className = "us-origin";
  origin.id = `${id}-origin`;
  title.append(origin);
  const grid = make("div");
  grid.className = "us-care-grid";
  const birthMonth = select(`${id}-birth`, "Choose a month", months, text.birth);
  const subsidy = select(`${id}-subsidy`, "Choose yes or no", yesNo, text.subsidy);
  const claimant = select(`${id}-claimant`, "Choose yes or no", yesNo, text.claimant);
  for (const control of [birthMonth, subsidy, claimant]) {
    control.required = true;
    control.setAttribute("aria-describedby", origin.id);
  }
  grid.append(
    careField(
      birthMonth,
      "Birth month",
      "Use the child's actual birth month. Enter year-end age in the household above.",
    ),
    careField(
      subsidy,
      "District child care subsidy",
      "Choose Yes if the child received a DC child care subsidy during the tax year.",
    ),
    careField(
      claimant,
      "Schedule ELC claim by another taxpayer",
      "Choose Yes if another taxpayer claims Schedule ELC for this child for the same tax year.",
    ),
  );
  section.append(title, grid);
  const payments = sharedItemization ? undefined : paymentEditor(id, text);
  section.append(
    payments?.section ??
      caption(
        make("span", "Using itemized dependent care payments"),
        "Schedule ELC reads the saved service months and facility details from this child's dependent care claim.",
      ),
  );
  const actions = make("div");
  actions.className = "us-care-actions";
  const submit = make("button", "Apply Schedule ELC");
  submit.type = "submit";
  actions.append(submit);
  if (care) actions.append(button("Clear Schedule ELC", () => save(child.id)));
  section.append(actions);
  form.append(section);
  const read = (): DcCareText => ({
    birth: birthMonth.value,
    subsidy: subsidy.value,
    claimant: claimant.value,
    mode: "",
    payments: [],
    ...payments?.read(),
  });
  // Rows and the payment choice change without an event of their own, so compare after every edit and click.
  const saved = JSON.stringify(dcCareText(care));
  let last = JSON.stringify(text);
  const compare = () => {
    const now = read();
    // A press that closed this form has also replaced it.
    if (!form.isConnected || JSON.stringify(now) === last) return;
    last = JSON.stringify(now);
    typed(child.id, form, last === saved ? undefined : now);
  };
  // A list reports a change next, once it is known to be open for editing.
  form.addEventListener("input", ({ target }) => target instanceof HTMLSelectElement || compare());
  for (const type of ["change", "click"]) form.addEventListener(type, compare);
  form.onsubmit = event => {
    event.preventDefault();
    const { mode, payments: rows } = read();
    save(child.id, {
      birthMonth: Number(birthMonth.value),
      receivedDistrictSubsidy: subsidy.value === "true",
      claimedByAnotherTaxpayer: claimant.value === "true",
      ...(mode && {
        payments:
          mode === "none"
            ? []
            : rows.map(({ month, facility, paid }) => ({
                serviceMonth: Number(month),
                qualifiedDcFacility: facility === "true",
                amountPaid: Number(paid),
              })),
      }),
    });
  };
  return form;
}

/** `unapplied` is what a reload brought back for one child. */
export function renderDcCareForms(
  root: HTMLElement,
  children: readonly CareChild[],
  save: Save,
  typed: (id: string, form: HTMLFormElement, text?: DcCareText) => void,
  unapplied?: { id: string; text: DcCareText },
) {
  const existing = new Map(Array.from(root.children, row => [(row as HTMLElement).dataset.binding, row]));
  for (const [index, entry] of children.entries()) {
    const key = JSON.stringify([entry.child.id, entry.number, entry.sharedItemization, entry.child.dcChildCare]);
    const form =
      existing.get(key) ?? careForm(entry, save, typed, unapplied?.id === entry.child.id ? unapplied.text : undefined);
    Object.assign((form as HTMLElement).dataset, { binding: key, group: personGroup("dc-care", entry.child.id) });
    existing.delete(key);
    if (root.children[index] !== form) root.insertBefore(form, root.children[index] ?? null);
  }
  for (const row of existing.values()) row.remove();
}
