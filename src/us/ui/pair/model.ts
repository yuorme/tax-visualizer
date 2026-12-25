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
  /** A short qualifier shown under the amount, such as "partial" or where the amount came from. */
  usNote?: string;
  canadaNote?: string;
}

/** A signed share with a true minus, like money(). */
const share = (value: number) => percent.format(value).replace("-", "−");

export function pairModel(answer: PairAnswer) {
  const name = provinceName(answer.province);
  const display = answer.displayCurrency;
  const columns = [
    { code: "CA", name: "California", currency: "USD" as const },
    { code: answer.province, name, currency: "CAD" as const },
  ];
  // An owner's property tax is the home side's actual bill when entered, otherwise each side's estimate.
  const propertyNote = (side: "US" | "CA") =>
    answer.tenure !== "owner" ? undefined : answer.propertyBill === side ? "User-entered bill" : "Default estimate";
  const rows: PairCell[] = (Object.keys(categoryLabels) as PairCategory[]).map(category => ({
    label: categoryLabels[category],
    us: money(answer.us.byCategory[category], "USD"),
    canada: money(answer.canada.byCategory[category], "CAD"),
    ...(category === "property" && { usNote: propertyNote("US"), canadaNote: propertyNote("CA") }),
  }));
  // A side with a gap is a known subtotal: every total derived from it says so.
  const partial = (gaps: readonly unknown[]) => (gaps.length ? "partial" : undefined);
  const notes = { usNote: partial(answer.usGaps), canadaNote: partial(answer.canadaGaps) };
  const total: PairCell = {
    label: "Total tax",
    us: money(answer.us.nativeTotal, "USD"),
    canada: money(answer.canada.nativeTotal, "CAD"),
    usNote: [notes.usNote, ...answer.us.assumedAnswers.map(a => a.note)].filter(Boolean).join(" ") || undefined,
    canadaNote: notes.canadaNote,
  };
  const inDisplay: PairCell = {
    label: `Total in ${display}`,
    us: money(answer.us.displayTotal, display),
    canada: money(answer.canada.displayTotal, display),
    ...notes,
  };
  const denominator = answer.grossAnnualWageDenominator;
  const shares: PairCell = {
    label: "Share of gross wages",
    us: denominator > 0 ? share(answer.us.displayTotal / denominator) : "–",
    canada: denominator > 0 ? share(answer.canada.displayTotal / denominator) : "–",
    ...notes,
  };

  let difference:
    | { status: "complete"; amount: string; text: string }
    | { status: "incomplete"; text: string; reasons: string[] };
  if (answer.matched.status === "complete") {
    const value = Math.round(answer.matched.difference);
    const amount = `${value > 0 ? "+" : ""}${money(value, display)}`;
    const text =
      value === 0
        ? `California and ${name} come to the same tax.`
        : `California's tax is ${money(Math.abs(value), display)} ${value > 0 ? "more" : "less"} than ${name}'s.`;
    difference = { status: "complete", amount, text };
  } else {
    // Each side's gaps, labelled by side; a birth-month gap names the earner it needs.
    const reasons = [
      ...answer.usGaps.map(gap => `California: ${gap.reason}`),
      ...answer.canadaGaps.map(gap => `${name}: ${earner(gap.path)}${gap.reason}`),
    ];
    difference = {
      status: "incomplete",
      text: "No difference is shown because a required amount is missing:",
      reasons,
    };
  }

  const usHealth = answer.healthCost.us;
  const health =
    usHealth.status === "complete"
      ? {
          us: money(usHealth.value.native.annualEmployeePremium, "USD"),
          usDisplay: display === "USD" ? "" : money(usHealth.value.display, display),
          usOrigin: origins(usHealth.value.native.payments.map(p => p.premium)),
          tip: [
            ...new Set(
              usHealth.value.native.payments.flatMap(({ premium }) =>
                premium.status === "available" && "evidence" in premium
                  ? [evidenceText(premium.evidence, answer.sources)]
                  : [],
              ),
            ),
          ].join(" "),
          canada: money(answer.healthCost.canada.annualEmployeePremium, "CAD"),
        }
      : {
          us: "Not available",
          usDisplay: "",
          usOrigin: usHealth.gaps.map(gap => gap.reason).join(" "),
          tip: "",
          canada: money(answer.healthCost.canada.annualEmployeePremium, "CAD"),
        };

  const { shared, sources } = answer;
  const tip = (evidence?: Parameters<typeof evidenceText>[0]) => (evidence ? evidenceText(evidence, sources) : "");
  const housing = shared.housing;
  const missing = (item: { origin: string; reason?: string }) =>
    item.origin === "Missing" ? `Missing: ${item.reason ?? "no default for this home"}` : "";
  const amounts = (item: { usd: number | null; cad: number | null }, suffix = "") =>
    item.usd === null || item.cad === null
      ? "Not available"
      : `${money(item.usd, "USD")} · ${money(item.cad, "CAD")}${suffix}`;
  const evidenceTip = (item: object) => ("evidence" in item ? tip(item.evidence as Parameters<typeof tip>[0]) : "");
  const { distance, litresPer100Km } = shared.driving;
  const sharedRows = [
    ...shared.grossAnnualWages.map((wage, i) => ({
      label: shared.grossAnnualWages.length > 1 ? `Earner ${i + 1} gross wages` : "Gross wages",
      value: `${money(wage.usd, "USD")} · ${money(wage.cad, "CAD")}`,
      origin: "User-entered",
      tip: "",
    })),
    {
      label: "Taxable spending",
      value: amounts(shared.annualTaxableSpending, " a year"),
      origin: missing(shared.annualTaxableSpending) || shared.annualTaxableSpending.origin,
      tip: evidenceTip(shared.annualTaxableSpending),
    },
    {
      label: housing.kind === "home-value" ? "Home value" : "Monthly rent",
      value: amounts(housing),
      origin: missing(housing) || housing.origin,
      tip: evidenceTip(housing),
    },
    {
      label: "Driving",
      value:
        distance.miles === null
          ? "Not available"
          : `${whole.format(distance.miles)} miles · ${whole.format(distance.km)} km a year`,
      origin: missing(distance) || distance.origin,
      tip: evidenceTip(distance),
    },
    {
      label: "Fuel use",
      value: litresPer100Km.value === null ? "Not available" : `${decimal.format(litresPer100Km.value)} L/100 km`,
      origin:
        litresPer100Km.value === null && distance.miles === 0
          ? "Not needed without driving"
          : missing(litresPer100Km) || litresPer100Km.origin,
      tip: evidenceTip(litresPer100Km),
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
    share: shares,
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

/** "adults.1.birthMonth" names earner 2, so the reason reads as a question for that person. */
function earner(path: string) {
  const match = /^adults\.(\d+)\.birthMonth$/.exec(path);
  return match ? `earner ${Number(match[1]) + 1}'s birth month is needed. ` : "";
}

function origins(inputs: readonly { status: string; origin?: string }[]) {
  const labels = new Set(inputs.map(input => (input.status === "available" ? input.origin : "Missing")));
  return [...labels].filter(Boolean).join(" and ") || "Default";
}
