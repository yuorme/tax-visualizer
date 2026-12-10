// Formats the P11 answer for display. Every amount here comes from the engine; this file only rounds and labels.
import type { PairCategory } from "../../engine/pair/index.ts";
import { evidenceText } from "../topics/evidence.ts";
import type { PairAnswer } from "./estimate.ts";
import { PAIR_HOME, provinceName } from "./scenario.ts";

type Currency = PairAnswer["displayCurrency"];
const prefix: Record<Currency, string> = { USD: "US$", CAD: "C$" };
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const filingNames = {
  single: "single",
  "head-of-household": "head of household",
  "married-filing-jointly": "married filing jointly",
} as const;

/** Whole currency units with an explicit country prefix, since both columns use dollars. */
export function money(amount: number, currency: Currency) {
  const rounded = Math.round(amount);
  return `${rounded < 0 ? "−" : ""}${prefix[currency]}${whole.format(Math.abs(rounded))}`;
}

export const categoryLabels: Record<PairCategory, string> = {
  income: "Income tax",
  "employee-payroll": "Employee payroll",
  sales: "Sales tax",
  property: "Property tax",
  gasoline: "Gasoline tax",
  "credits-and-benefits": "Credits and benefits",
};

export interface PairCell {
  label: string;
  us: string;
  canada: string;
}

export function pairModel(answer: PairAnswer) {
  const name = provinceName(answer.province);
  const display = answer.displayCurrency;
  const columns = [
    { code: "CA", name: "California", currency: "USD" as const },
    { code: answer.province, name, currency: "CAD" as const },
  ];
  const rows: PairCell[] = (Object.keys(categoryLabels) as PairCategory[]).map(category => ({
    label: categoryLabels[category],
    us: money(answer.us.byCategory[category], "USD"),
    canada: money(answer.canada.byCategory[category], "CAD"),
  }));
  const usComplete = answer.matched.status === "complete";
  const total: PairCell = {
    label: "Total tax",
    us: `${money(answer.us.nativeTotal, "USD")}${usComplete ? "" : " (partial)"}`,
    canada: money(answer.canada.nativeTotal, "CAD"),
  };
  const inDisplay: PairCell = {
    label: `Total in ${display}`,
    us: money(answer.us.displayTotal, display),
    canada: money(answer.canada.displayTotal, display),
  };
  const denominator = answer.grossAnnualWageDenominator;
  const share: PairCell = {
    label: "Share of gross wages",
    us: denominator > 0 ? percent.format(answer.us.displayTotal / denominator) : "–",
    canada: denominator > 0 ? percent.format(answer.canada.displayTotal / denominator) : "–",
  };

  let difference: { status: "complete"; amount: string; text: string } | { status: "incomplete"; text: string };
  if (answer.matched.status === "complete") {
    const value = Math.round(answer.matched.difference);
    const amount = `${value > 0 ? "+" : ""}${money(value, display)}`;
    const text =
      value === 0
        ? `California and ${name} come to the same tax.`
        : `California's tax is ${money(Math.abs(value), display)} ${value > 0 ? "more" : "less"} than ${name}'s.`;
    difference = { status: "complete", amount, text };
  } else {
    const gaps = answer.matched.gaps.map(gap => gap.reason).join(" ");
    difference = {
      status: "incomplete",
      text: `No difference is shown because California is missing a required tax line. ${gaps}`.trim(),
    };
  }

  const usHealth = answer.healthCost.us;
  const health =
    usHealth.status === "complete"
      ? {
          us: money(usHealth.value.native.annualEmployeePremium, "USD"),
          usDisplay: display === "USD" ? "" : money(usHealth.value.display, display),
          usOrigin: origins(usHealth.value.native.payments.map(p => p.premium)),
          canada: money(answer.healthCost.canada.annualEmployeePremium, "CAD"),
        }
      : {
          us: "Not available",
          usDisplay: "",
          usOrigin: usHealth.gaps.map(gap => gap.reason).join(" "),
          canada: money(answer.healthCost.canada.annualEmployeePremium, "CAD"),
        };

  const { shared, sources } = answer;
  const tip = (evidence?: Parameters<typeof evidenceText>[0]) => (evidence ? evidenceText(evidence, sources) : "");
  const housing = shared.housing;
  const sharedRows = [
    ...shared.grossAnnualWages.map((wage, i) => ({
      label: shared.grossAnnualWages.length > 1 ? `Earner ${i + 1} gross wages` : "Gross wages",
      value: `${money(wage.usd, "USD")} · ${money(wage.cad, "CAD")}`,
      origin: "User-entered",
      tip: "",
    })),
    {
      label: "Taxable spending",
      value: `${money(shared.annualTaxableSpending.usd, "USD")} · ${money(shared.annualTaxableSpending.cad, "CAD")} a year`,
      origin: shared.annualTaxableSpending.origin,
      tip: tip(shared.annualTaxableSpending.evidence),
    },
    {
      label: housing.kind === "home-value" ? "Home value" : "Monthly rent",
      value: `${money(housing.usd, "USD")} · ${money(housing.cad, "CAD")}`,
      origin: housing.origin,
      tip: tip(housing.evidence),
    },
    {
      label: "Driving",
      value: `${whole.format(shared.driving.distance.miles)} miles · ${whole.format(shared.driving.distance.km)} km a year`,
      origin: shared.driving.distance.origin,
      tip: tip(shared.driving.distance.evidence),
    },
    {
      label: "Fuel use",
      value: `${decimal.format(shared.driving.litresPer100Km.value)} L/100 km`,
      origin: shared.driving.litresPer100Km.origin,
      tip: tip(shared.driving.litresPer100Km.evidence),
    },
  ];

  const rate = answer.fx;
  const fx = {
    text: `US$1 = C$${rate.value} · ${rate.kind === "annual-average" ? "annual average" : `daily rate, ${rate.observedOn}`}`,
    tip: [
      rate.kind === "annual-average"
        ? `Bank of Canada ${answer.year} annual average exchange rate.`
        : `Provisional: the Bank of Canada ${answer.year} annual average is not yet published, so a dated daily rate stands in for it.`,
      "Wages and shared amounts are converted before tax; each side's totals are converted after tax.",
      tip(rate.evidence),
    ]
      .filter(Boolean)
      .join(" "),
    provisional: rate.kind !== "annual-average",
  };

  const filing = [
    `US return: ${filingNames[answer.usFilingStatus]}, with eligibility for that status entered by you.`,
    `${name}: each adult files individually, with spouse and family credits and benefits applied.`,
    "Both sides assume a full year of residence and work there, wages as the only income and no treaty, dual-residence or foreign tax credit rules.",
  ].join(" ");

  return {
    title: `California and ${name}`,
    columns,
    rows,
    total,
    inDisplay,
    share,
    difference,
    denominator: money(denominator, display),
    health,
    shared: sharedRows,
    fx,
    filing,
    home: PAIR_HOME,
  };
}
export type PairModel = ReturnType<typeof pairModel>;

function origins(inputs: readonly { status: string; origin?: string }[]) {
  const labels = new Set(inputs.map(input => (input.status === "available" ? input.origin : "Missing")));
  return [...labels].filter(Boolean).join(" and ") || "Default";
}
