import type { FilingUnit, UsScenario } from "../../contracts/household.ts";

type Dependent = FilingUnit["dependents"][number];
export type DcCare = NonNullable<Dependent["dcChildCare"]>;

export function dcCareChildren(scenario: UsScenario, ageLimit: number | undefined) {
  if (scenario.home !== "US-DC" || ageLimit === undefined) return [];
  const unit = scenario.filingUnit;
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  return unit.dependents.flatMap((child, index) => {
    if (child.age > ageLimit || !(child.childTaxCreditQualifyingChild || child.otherDependentCreditEligible)) return [];
    const shared = unit.dependentCare?.persons.find(person => person.personId === child.id)?.netExpenses;
    const inCare = Array.isArray(shared) ? shared.some(payment => payment.amountPaid > 0) : (shared ?? 0) > 0;
    if (!inCare && excluded <= 0 && !child.dcChildCare?.payments?.some(payment => payment.amountPaid > 0)) return [];
    return [{ child, number: index + 1, sharedItemization: Array.isArray(shared) }];
  });
}

type CareChild = ReturnType<typeof dcCareChildren>[number];
type Save = (id: string, care?: DcCare) => void;

export const dcCareTip =
  "Schedule ELC uses the child's age at the end of September and can limit pre-K service months. When missing facts together can change DC tax by at most $15, the estimate assumes a January birthday, no District subsidy or competing claim, and uses available eligible payment details. Unitemized payments are excluded from that estimate.";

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

function paymentEditor(id: string, saved: DcCare["payments"]) {
  const mode = select(
    `${id}-payments`,
    "Use default",
    [
      ["none", "No Schedule ELC payments"],
      ["itemize", "Enter payments"],
    ],
    saved?.length ? "itemize" : saved ? "none" : "",
  );
  const section = make("div");
  const list = make("div");
  const readRows = new Map<HTMLElement, () => NonNullable<DcCare["payments"]>[number]>();
  let next = 0;
  function addRow(payment?: NonNullable<DcCare["payments"]>[number]) {
    const row = make("div");
    row.className = "us-dc-payment";
    const rowId = `${id}-payment-${++next}`;
    const grid = make("div");
    grid.className = "us-care-grid";
    const month = select(`${rowId}-month`, "Choose a month", months, payment?.serviceMonth.toString());
    const facility = select(`${rowId}-facility`, "Choose yes or no", yesNo, payment?.qualifiedDcFacility.toString());
    const paid = make("input");
    paid.id = `${rowId}-amount`;
    paid.type = "number";
    paid.min = "0";
    paid.step = "0.01";
    paid.inputMode = "decimal";
    paid.value = payment?.amountPaid.toString() ?? "";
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
    readRows.set(row, () => ({
      serviceMonth: Number(month.value),
      qualifiedDcFacility: facility.value === "true",
      amountPaid: paid.valueAsNumber,
    }));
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
  for (const payment of saved ?? []) addRow(payment);
  mode.onchange = syncMode;
  syncMode();
  section.append(
    careField(
      mode,
      "Schedule ELC payments",
      "Itemize payments by service month and facility. Include eligible DC payments even if they also appear in the annual federal total. Use No Schedule ELC payments to declare zero.",
    ),
    itemization,
  );
  return {
    section,
    read: () => {
      if (mode.value === "") return undefined;
      return mode.value === "none" ? [] : [...readRows.values()].map(read => read());
    },
  };
}

function careForm({ child, number, sharedItemization }: CareChild, save: Save) {
  const care = child.dcChildCare;
  const id = `us-dc-care-${number}`;
  const form = make("form");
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
  const birthMonth = select(`${id}-birth`, "Choose a month", months, care?.birthMonth.toString());
  const subsidy = select(`${id}-subsidy`, "Choose yes or no", yesNo, care?.receivedDistrictSubsidy.toString());
  const claimant = select(`${id}-claimant`, "Choose yes or no", yesNo, care?.claimedByAnotherTaxpayer.toString());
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
  const payments = sharedItemization ? undefined : paymentEditor(id, care?.payments);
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
  form.onsubmit = event => {
    event.preventDefault();
    const entered = payments?.read();
    save(child.id, {
      birthMonth: Number(birthMonth.value),
      receivedDistrictSubsidy: subsidy.value === "true",
      claimedByAnotherTaxpayer: claimant.value === "true",
      ...(entered !== undefined && { payments: entered }),
    });
  };
  return form;
}

export function renderDcCareForms(root: HTMLElement, children: readonly CareChild[], save: Save) {
  const existing = new Map(Array.from(root.children, row => [(row as HTMLElement).dataset.binding, row]));
  for (const [index, entry] of children.entries()) {
    const key = JSON.stringify([entry.child.id, entry.number, entry.sharedItemization, entry.child.dcChildCare]);
    const form = existing.get(key) ?? careForm(entry, save);
    (form as HTMLElement).dataset.binding = key;
    existing.delete(key);
    if (root.children[index] !== form) root.insertBefore(form, root.children[index] ?? null);
  }
  for (const row of existing.values()) row.remove();
}
