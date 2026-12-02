import { cpi, years } from "../canada/browser.ts";
import type { CanadianLine } from "../canada/results.ts";
import type { YearData } from "../data/schema.ts";
import type { HistoryMode } from "../engine/history.ts";
import type { Household } from "../engine/types.ts";
import type { ChartColumn } from "./chart-model.ts";
import { $ } from "./dom.ts";
import { money, rate } from "./notes.ts";
import {
  historyRetirementNote,
  type Retirement,
  type RetirementHistory,
  retirementActive,
  retirementHistory,
  retirementYears,
  yearList,
} from "./retirement.ts";
import { selfEmploymentYears } from "./self-employment.ts";
import {
  seniorBenefitYears,
  seniorSupplementCoverageNotice,
  seniorSupplementYears,
  visibleSeniorBenefitPeople,
} from "./senior-benefits.ts";
import { publicPensionExclusionNotice, publicPensionYears, seniorYears } from "./senior-income.ts";

const installedYears = Object.values(years).sort((a, b) => a.year - b.year);
const coveragePrograms = [
  ["healthServicesFund", "Quebec's Health Services Fund contribution"],
  ["familyTaxBenefit", "Manitoba's family tax benefit"],
  ["childcareCredit", "The provincial childcare tax credit"],
  ["fuelTax", "Gasoline fuel tax (excluding carbon pricing)"],
] as const;

/** Explain partial program coverage using the installed data for the displayed province. */
function coverageNote(home: string, firstShown: number) {
  const since = (name: string, first: (typeof installedYears)[number] | undefined) =>
    first && first.year > firstShown ? [`${name} is modelled only from ${first.year}`] : [];
  const partial = coveragePrograms.flatMap(([key, name]) => {
    const first = installedYears.find(y => y.provinces.find(p => p.code === home)?.[key]);
    return since(name, first);
  });
  partial.push(
    ...since(
      "The federal childcare expense deduction",
      installedYears.find(y => y.federal.childcare),
    ),
  );
  return partial.length ? ` ${partial.join("; ")}, so year-to-year changes can also reflect model coverage.` : "";
}

/** Formats the engine's historical comparison; the UI never scales or calculates tax. */
export function renderHistory(
  inputFor: (data: YearData) => Household,
  retirement: (Retirement | null)[],
  home: string,
  mode: HistoryMode,
  selfEmployment = false,
  businessNotice = "",
  seniorIncome = false,
  seniorNotice = "",
  publicPensions = false,
  publicNotice = "",
  seniorBenefits = false,
  benefitNotice = "",
  calculated?: RetirementHistory,
) {
  const comparison =
    calculated ??
    retirementHistory(
      installedYears,
      cpi,
      retirement,
      inputFor,
      home,
      mode,
      selfEmployment,
      seniorIncome,
      publicPensions,
      seniorBenefits,
    );
  const name = installedYears.at(-1)?.provinces.find(p => p.code === home)?.name ?? home;
  const byBirthYear = retirement.some(retirementActive);
  const ageing = byBirthYear
    ? " Age credits and retirement-age CPP/QPP use each person's age in that year, from the birth year entered, and keep pension and election dates on their calendar dates."
    : "";
  const title = $("history-title");
  const body = $("history-rows");
  const basis = $("history-basis");
  const info = $("history-info");
  const publicPensionNotice = $("history-public-pension-gate");
  const unmodelledReliefYears = comparison.rows
    .filter(row => {
      const input = inputFor(years[row.year]);
      return (
        input.useCredits &&
        (input.homeValue > 0 || input.propertyTaxBills?.[home] !== undefined) &&
        years[row.year].provinces
          .find(p => p.code === home)
          ?.propertyRelief?.some(rule => rule.program === "property-relief-not-modelled")
      );
    })
    .map(row => row.year);
  publicPensionNotice.textContent = [
    publicPensionExclusionNotice(
      comparison.rows.filter(row => inputFor(years[row.year]).people.some(person => person.oas)).map(row => row.year),
    ),
    seniorSupplementCoverageNotice(
      comparison.rows
        .filter(row => {
          const { people, spouse } = inputFor(years[row.year]);
          return visibleSeniorBenefitPeople(people, spouse).some(person => person.gis || person.allowance);
        })
        .map(row => years[row.year]),
    ),
    unmodelledReliefYears.length
      ? `${name}'s property-tax relief is not modelled for ${yearList(unmodelledReliefYears)}; results exclude it.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  publicPensionNotice.hidden = !publicPensionNotice.textContent;
  title.textContent = `${name} over time`;
  const omitted = comparison.noData.length + comparison.young.length > 0;
  basis.textContent =
    (mode === "real" ? `${comparison.baseYear} dollars` : "Each year's dollars") +
    (omitted ? " · retirement-age payroll years only" : "") +
    (comparison.noSelfEmploymentData.length ? " · self-employment years only" : "") +
    (seniorIncome || byBirthYear ? ` · age/pension credits: ${yearList(seniorYears(installedYears))} only` : "") +
    (publicPensions
      ? ` · OAS and CPP/QPP retirement income: ${yearList(publicPensionYears(installedYears))} only`
      : "") +
    (seniorBenefits ? ` · GIS and Allowance: ${yearList(seniorBenefitYears(installedYears))} only` : "");
  info.dataset.tip =
    mode === "real"
      ? `Treat the amounts entered above as ${comparison.baseYear} dollars, the latest completed annual CPI year. Income, deductions, spending, rent and home value are converted together using Canada's annual all-items CPI. Each year's tax rules are applied, then income and tax are shown back in ${comparison.baseYear} dollars. Household members, ${byBirthYear ? "" : "ages, "}rates and driving stay fixed.${ageing} This compares the same household, not a household ageing over time.${comparison.omittedYears.length ? ` Annual CPI is not yet available for ${comparison.omittedYears.join(", ")}; those tax years appear in nominal mode only.` : ""}`
      : `Apply each year's rules to the same dollar amounts entered above. Household members and driving stay fixed.${ageing} Dollar amounts are not adjusted for inflation. The effective rate is net tax after benefits divided by household income.`;
  info.dataset.tip += historyRetirementNote(comparison, retirementYears(installedYears));
  if (comparison.noSelfEmploymentData.length)
    info.dataset.tip += ` Self-employment is modelled only for ${yearList(selfEmploymentYears(installedYears))}, so ${yearList(comparison.noSelfEmploymentData)} are left out.`;
  if (businessNotice) info.dataset.tip += ` ${businessNotice}`;
  if (seniorIncome || byBirthYear)
    info.dataset.tip += ` Age and pension credits are modelled for ${yearList(seniorYears(installedYears))} only; years without these rules ${seniorIncome ? "are left out" : "exclude these credits"}. Typed retirement receipts retain their category and survivor status; real mode scales their amounts with the other income.`;
  if (seniorNotice) info.dataset.tip += ` ${seniorNotice}`;
  if (publicPensions)
    info.dataset.tip += ` OAS and CPP/QPP retirement income are modelled for ${yearList(publicPensionYears(installedYears))} only. Years without coverage are left out. OAS uses each year's published monthly amounts and each adult's age in that year; real mode scales entered CPP/QPP income with other income. One-time OAS payments use their own eligibility and are not scaled. Other temporary senior payments and provincial top-ups in 2020–2023 are excluded; CRB repayment is not modelled. Recovery is current-year liability, not withholding based on the preceding return. OAS deferral and residency rules are not modelled.`;
  if (publicNotice) info.dataset.tip += ` ${publicNotice}`;
  if (seniorIncome || byBirthYear || publicPensions || seniorBenefits)
    info.dataset.tip += ` Provincial seniors' supplements (${yearList(seniorSupplementYears(installedYears))} only) are included in the figures where a program applies, with current income standing in for prior-year income. Coverage gaps are identified beside the results.`;
  if (seniorBenefits)
    info.dataset.tip += ` GIS and the Allowance are modelled for ${yearList(seniorBenefitYears(installedYears))} only; earlier years are left out, not complete senior-tax comparisons. Each year uses its published quarterly rates and the entered birth dates. Real mode scales entered income before the engine applies the same income-year proxy for both historical income years; actual prior-year income is not available.`;
  if (benefitNotice) info.dataset.tip += ` ${benefitNotice}`;
  info.dataset.tip += coverageNote(home, comparison.rows[0]?.year ?? installedYears[0].year);
  const columns: ChartColumn<CanadianLine>[] = comparison.rows.flatMap(({ year, provinces }) =>
    provinces.map(result => ({
      income: result.income,
      netTax: result.tax,
      effectiveRate: result.rate,
      amount: (key: CanadianLine) => result.breakdown[key],
      id: `col-${year}-${result.code}`,
      name: `${result.name} · ${year}`,
      label: String(year),
      // Both operands already use the selected dollar basis. Benefits are signed offsets in the breakdown.
      grossTax: result.tax - result.breakdown.benefits,
      afterTax: result.income - result.tax,
    })),
  );
  body.innerHTML = columns
    .map(result => {
      const tax = result.netTax < 0 ? `−${money(-result.netTax)}` : money(result.netTax);
      return `<tr data-year="${result.label}"><th scope="row">${result.label}</th><td>${money(result.income)}</td><td>${tax}</td><td>${rate(result.effectiveRate)}</td></tr>`;
    })
    .join("");
  const empty = $("history-empty");
  $("history-table").hidden = columns.length === 0;
  empty.hidden = columns.length > 0;
  empty.textContent = empty.hidden
    ? ""
    : `No year in this view covers these ${selfEmployment ? "self-employment and retirement-age" : "retirement-age"} inputs`;
  const source = $<HTMLAnchorElement>("history-source");
  source.href = cpi.sources[0].url;
  source.textContent = cpi.series;
  return columns;
}
