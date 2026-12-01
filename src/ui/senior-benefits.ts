import type { YearData } from "../data/schema.ts";
import type { Person } from "../engine/types.ts";
import { type Retirement, retirementCoverage, yearList } from "./retirement.ts";

export const hasSeniorBenefits = (person: Person) => person.gis !== undefined || person.allowance !== undefined;
export const hasSpousalAllowanceControl = (people: Person[], spouse: boolean) => people.length === 2 && spouse;

/** For display and notices. The engine still uses checked drafts for some provincial rules. */
export function visibleSeniorBenefitPeople(people: Person[], spouse: boolean): Person[] {
  return hasSpousalAllowanceControl(people, spouse) ? people : people.map(({ allowance, ...person }) => person);
}

export const hiddenAllowanceNote =
  "When the Spouse’s Allowance checkbox is hidden, a saved checked value can still affect eligibility for Manitoba’s 55 PLUS junior benefit and Toronto’s property-tax increase cancellation.";

export const seniorBenefitYears = (years: YearData[]) =>
  years
    .filter(y => y.federal.gisAllowance)
    .map(y => y.year)
    .sort((a, b) => a - b);
export const seniorSupplementYears = (years: YearData[]) =>
  years
    .filter(y => y.provinces.some(p => p.seniorSupplements))
    .map(y => y.year)
    .sort((a, b) => a - b);
const missingDate = (person: Person) => person.age === undefined || person.birthMonth === undefined;

/** Historical omissions include missing schedules and assessed service programs outside scope. */
export function seniorSupplementCoverageNotice(years: YearData[]) {
  const omitted = new Map<string, number[]>();
  let peiOmitted = false;
  for (const year of years.filter(y => y.year <= 2024))
    for (const province of year.provinces)
      if (!province.seniorSupplements) {
        omitted.set(province.name, [...(omitted.get(province.name) ?? []), year.year]);
        if (province.code === "PE") peiOmitted = true;
      }
  const gaps = [...omitted].map(([name, years]) => `${name} (${yearList(years)})`);
  const notice = gaps.length
    ? `Provincial seniors' supplements are not modelled for ${gaps.join(" and ")}; results exclude them.`
    : "";
  return [
    notice,
    peiOmitted ? "PEI's assessed Seniors Independence Initiative is outside this model's scope." : "",
    years.some(y => y.year === 2024)
      ? "The 2024 results exclude provincial temporary and one-time top-ups, including New Brunswick's affordability payments."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Both persistence paths preserve omission and explicit false; age never implies an application. */
export function normalizeSeniorBenefits(value: {
  gis?: unknown;
  allowance?: unknown;
}): Pick<Person, "gis" | "allowance"> {
  return {
    ...(typeof value.gis === "boolean" ? { gis: value.gis } : {}),
    ...(typeof value.allowance === "boolean" ? { allowance: value.allowance } : {}),
  };
}

export function withSeniorBenefits(person: Person, data: YearData): Person {
  const { gis, allowance, ...other } = person;
  return {
    ...other,
    ...(data.federal.gisAllowance
      ? {
          ...(gis !== undefined && (!gis || !missingDate(person)) ? { gis } : {}),
          ...(allowance !== undefined && (!allowance || !missingDate(person)) ? { allowance } : {}),
        }
      : {}),
  };
}

export function seniorBenefitGate(
  people: Person[],
  data: YearData,
  supported: number[],
  entries: (Retirement | null)[] = [],
) {
  if (!data.federal.gisAllowance && people.some(hasSeniorBenefits))
    return `GIS and the Allowance are modelled for ${yearList(supported)} only. These ${data.year} results exclude these inputs; inputs are retained.`;
  const notices: string[] = [];
  const tooYoung = (i: number) => retirementCoverage(entries[i] ?? null, data) === "young";
  if (people.some((p, i) => (p.gis || p.allowance) && tooYoung(i)))
    notices.push(
      `The entered birth date is too young for the retirement rules modelled in ${data.year}. Results exclude that adult's GIS and Allowance opt-ins; inputs are retained.`,
    );
  if (people.some((p, i) => (p.gis || p.allowance) && missingDate(p) && !tooYoung(i)))
    notices.push(
      "Enter both birth year and month under Age and CPP/QPP to apply GIS or the Allowance. Results exclude the incomplete adult's opt-ins until then; inputs are retained.",
    );
  if (
    people.some(
      p => (p.gis || p.allowance) && (p.age ?? -1) >= (data.federal.publicPensions?.params.minimumAge ?? Infinity),
    )
  )
    notices.push(seniorSupplementCoverageNotice([data]));
  return notices.filter(Boolean).join(" ");
}

export function seniorBenefitTooltips(years: YearData[]): Record<string, string> {
  const rules = [...years].sort((a, b) => b.year - a.year).find(y => y.federal.gisAllowance)?.federal
    .gisAllowance?.params;
  const latest = [...years].sort((a, b) => b.year - a.year).find(y => y.provinces.some(p => p.seniorSupplements));
  const modelled = latest?.provinces.filter(p => p.seniorSupplements).map(p => p.name) ?? [];
  return {
    seniorSupplements: `Provincial and territorial seniors' supplements are modelled for ${yearList(seniorSupplementYears(years))} only, for ${modelled.join(", ")}. Nunavut's 2021 schedule is not modelled because the increase's start month is unknown. They add no inputs. Programs that follow federal receipts use the OAS, GIS and Allowance opt-ins already entered. Quebec's senior assistance credit, Manitoba's credit senior addition, Newfoundland and Labrador's Seniors' Benefit and Nova Scotia's tax refund (which also needs GIS) are refundable credits: they appear under Refundable credits, not in this row, so $0 here does not mean no support, and they follow the refundable-credits switch. Cash supplements are netted against tax once, even with the switch off. Current-year income stands in for the prior-year income most programs test, so actual awards will differ. Yukon and PEI are not modelled and show no supplement, not a zero entitlement. Reportable cash supplements are line 14500 income for the higher-income spouse, who reports the whole amount; on equal incomes each reports their own, and BC payments of $500 or less a year per recipient are not reported. The cash stays with the recipient.`,
    seniorSupplementLimits: `Not modelled: Yukon's Seniors Income Supplement, Prince Edward Island's assessed Seniors Independence Initiative, the Coastal Labrador supplement, survivors and people in care. Housing and care programs (property tax grants, utility grants, assessed service grants) are not included; they are tracked in #216. Manitoba's 55 PLUS also pays adults aged 55 to 64 on income alone, with no opt-in; it is not modelled for a junior household that includes an OAS, GIS or Allowance recipient or in the year an adult becomes OAS-eligible. Some historical schedules, start dates, rounding and reporting rules are estimates; the verification note lists them. Full residence, a continuing application and independent living are assumed.`,
    seniorBenefits: `GIS and the Allowance are modelled for ${yearList(seniorBenefitYears(years))} only. Opt in separately for each adult; age alone never enables a benefit. GIS requires Full resident OAS to be entered and pays only in months with OAS receipts. The spouse/common-law switch chooses married/common-law rates; without it, each adult uses the single category, including separated, divorced and widowed pensioners. A spouse receiving OAS, the Allowance or neither changes the GIS category. The Allowance requires a GIS recipient spouse; Allowance for the Survivor is not modelled. Full Canadian residence, legal eligibility, qualifying entitlement and timely application are assumed; partial residency, sponsorship bars, residence abroad, incarceration, involuntary separation and marital-status changes are not modelled. ${hiddenAllowanceNote}`,
    seniorBenefitTiming: `GIS and the Allowance: ${yearList(seniorBenefitYears(years))} only. GIS requires Full resident OAS to be entered and pays only in months with OAS receipts. Real GIS uses prior-year income: the calendar year before the July–June payment period begins. Entered selected-year income and payroll stand in for both historical income years, with receipts held constant across quarters; this income-year proxy is not a first-year retirement award forecast. The engine applies the separate GIS income test, earnings exemptions and supported deductions, excluding OAS and supplements. Through June 2020 only employment income receives an earnings exemption, with payroll deducted separately; from July 2020 combined employment and business earnings after payroll receive the full and partial earnings exemptions. The 2020 switch is selected by payment month. Pandemic receipts and their special income exclusions are not separately modelled; ordinary Other income is tested in full. Birth year and month supply age on December 31. Allowance begins the month after the ${rules?.allowanceMinimumAge}th birthday and continues through the ${rules?.allowanceEndAge}th birthday month. OAS and GIS can begin the following month if opted in. A December birthday takes effect the following year; no day-of-month exceptions are modelled. Annual benefits sum monthly receipts at each quarter's published rates.`,
    seniorBenefitTax:
      "GIS and the Allowance are gross cash benefits, netted off household tax once, even with refundable credits or personal credits disabled. They are excluded from the chart's income denominator: cash left is income less net tax, which already includes these benefits. Recurring benefits enter federal and Quebec net income for income-tested programs; the other-payments deduction removes them from taxable income after any supplement recovery. Recovery is deducted from net income and added once to federal tax; it is not a second cash subtraction or withholding estimate. The 2020 tax-free payment uses June eligibility under the same income-year proxy: GIS adds a tax-free top-up to the separate OAS payment; Allowance recipients receive their own tax-free payment. It is outside net income, taxable income and the recovery cap. No historical award or arrears is inferred. The 2022 GIS replacement grant is excluded. Do not also enter these benefits in Other income or retirement receipts. Provincial seniors' supplements are separate: reportable ones add to net income the same way and come off taxable income; see their own note.",
  };
}
