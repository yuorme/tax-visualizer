import { displayDistance, displayEfficiency, metricDistance, metricEfficiency } from "../../../ui/driving-units.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import type { TopicEstimate } from "./estimate.ts";
import { evidenceText } from "./evidence.ts";
import type { Topic, TopicView } from "./view.ts";

export interface TopicField {
  id: string;
  label: string;
  entered: boolean;
  // Explicit input and effective engine value can differ, e.g. a payroll reduction capped at wages.
  entry: string;
  effective: string;
  hint?: string;
  choices?: [string, string][];
  alwaysEditable?: boolean;
  set?: (text: string) => void;
}

const round = (n: number, digits: number) => Number(n.toFixed(digits)).toString();
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
type NumericKind = "money" | "percent" | "months" | "distance" | "efficiency";

function setOptional<T, K extends keyof T>(object: T, key: K, value: T[K] | undefined) {
  if (value === undefined) delete object[key];
  else object[key] = value;
}

export function fieldsFor(
  topic: Topic,
  s: UsScenario,
  view: TopicView,
  estimate?: TopicEstimate,
  defaultTenure = false,
) {
  const fields: TopicField[] = [];
  const q = estimate?.quantities;
  const home = estimate?.home.status === "available" ? estimate.home : undefined;
  const inputs = home?.inputs;
  const metric = view.units === "metric";
  function numeric(
    id: string,
    label: string,
    kind: NumericKind,
    entry: number | undefined,
    resolved: ResolvedInput | undefined,
    write: (value?: number) => void,
    help = "",
  ) {
    function display(n: number) {
      if (kind === "efficiency") return n === 0 && !metric ? "∞" : round(displayEfficiency(n, view.units), 6);
      if (kind === "distance") return round(metric ? metricDistance(n, "us") : n, 0);
      if (kind === "money") return String(Math.round(n));
      return String(n);
    }
    const evidence = resolved && "evidence" in resolved ? resolved.evidence : undefined;
    const source = evidence && evidenceText(evidence, estimate?.sources ?? {});
    const prefill = resolved?.status === "available" ? display(resolved.value) : "";
    fields.push({
      id,
      label,
      entered: entry !== undefined,
      entry: entry === undefined ? prefill : display(entry),
      effective: resolved && resolved.status !== "available" ? resolved.reason : prefill,
      hint: [help, source].filter(Boolean).join(" "),
      set(raw) {
        if (raw === "") return write(undefined);
        if (raw === "∞" && kind === "efficiency" && !metric) return write(0);
        const n = Number(raw);
        if (
          !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
          !Number.isFinite(n) ||
          (kind === "percent" && n > 100) ||
          (kind === "months" && (!Number.isInteger(n) || n > 12)) ||
          (kind === "money" && !Number.isSafeInteger(Math.round(n)))
        )
          throw new Error(
            `Enter ${label.toLowerCase()} ${kind === "percent" ? "from 0 to 100" : kind === "months" ? "as whole months from 0 to 12" : "as a nonnegative number"}, or clear the field for its default.`,
          );
        let value = n;
        if (kind === "money") value = Math.round(n);
        if (kind === "distance" && metric) value = displayDistance(n, "us");
        if (kind === "efficiency") value = metricEfficiency(n, view.units);
        if (!Number.isFinite(value)) throw new Error(`Enter a finite value for ${label.toLowerCase()}.`);
        write(value);
      },
    });
  }
  function choice(
    id: string,
    label: string,
    entry: string | undefined,
    effective: string,
    choices: [string, string][],
    set: (text: string) => void,
    hint?: string,
    alwaysEditable = false,
  ) {
    fields.push({
      id,
      label,
      entered: entry !== undefined,
      entry: entry ?? "",
      effective,
      choices,
      set,
      hint,
      alwaysEditable,
    });
  }
  function shared(key: keyof UsScenario["household"], label: string, kind: NumericKind = "money", hint = "") {
    numeric(key, label, kind, s.household[key], q?.[key], n => setOptional(s.household, key, n), hint);
  }
  function scoped(
    key:
      | "combinedSalesPercent"
      | "countyEffectivePercentOfGross"
      | "cityEffectivePercentOfGross"
      | "paCityIncomeTaxPercentOfGross"
      | "annualPropertyBill",
    label: string,
    resolved?: ResolvedInput,
    hint = "",
  ) {
    numeric(
      key,
      label,
      key === "annualPropertyBill" ? "money" : "percent",
      s.homeOverrides?.[key],
      resolved,
      n => {
        if (n !== undefined) {
          s.homeOverrides ??= { home: s.home, year: s.year };
          s.homeOverrides[key] = n;
        } else if (s.homeOverrides) {
          delete s.homeOverrides[key];
          if (key === "annualPropertyBill") delete s.homeOverrides.propertyReliefAlreadyIncluded;
        }
        // Retyping a city rate can pass through zero. An explicit zero EIT remains valid.
        if (
          key === "cityEffectivePercentOfGross" &&
          s.homeOverrides &&
          (n === undefined || (n === 0 && s.homeOverrides.paCityIncomeTaxPercentOfGross !== 0))
        ) {
          delete s.homeOverrides.paCityIncomeTaxPercentOfGross;
        }
      },
      hint,
    );
  }
  const workers = q?.workers.status === "complete" ? q.workers.value : [];
  const adults = s.filingUnit.adults;
  if (topic === "Household") {
    shared("annualTaxableSpending", "Annual taxable spending (USD)");
    scoped("combinedSalesPercent", "Home combined sales tax (%)", inputs?.combinedSalesPercent);
    if (s.home !== "US-DC") {
      const benchmark = estimate?.benchmark;
      const localHelp = [
        "Divide annual local tax by household gross wages and multiply by 100. For a levy on state tax or taxable income, first calculate its dollar amount.",
        estimate?.basicLocalRate?.status === "available" &&
          `Basic county and city rates total ${estimate.basicLocalRate.value}% of gross wages.`,
        benchmark?.status === "available" &&
          `The Basic benchmark uses a single worker earning ${usd(benchmark.value)} with no dependents, living and working in the same locality.`,
        estimate?.aboveBenchmark.length &&
          `The following levies apply only above that benchmark — ${estimate.aboveBenchmark.join(", ")}.`,
      ]
        .filter(Boolean)
        .join(" ");
      scoped(
        "countyEffectivePercentOfGross",
        "County effective % of gross wages",
        inputs?.countyEffectivePercentOfGross,
        localHelp,
      );
      scoped(
        "cityEffectivePercentOfGross",
        "City effective % of gross wages",
        inputs?.cityEffectivePercentOfGross,
        localHelp,
      );
      if (s.home === "US-PA" && s.homeOverrides?.cityEffectivePercentOfGross !== undefined) {
        scoped(
          "paCityIncomeTaxPercentOfGross",
          "City income tax only (% of gross wages)",
          inputs?.cityEffectivePercentOfGross,
          "Enter the income-tax portion if the city override includes Local Services Tax. Leave this blank if the entire override is income tax.",
        );
      }
    }
    const tier = workers[0]?.healthPremiumTier;
    fields.push({
      id: "premium-tier",
      label: "Health premium tier",
      entered: false,
      entry: "",
      hint: "One person uses single coverage. Adding a spouse or dependent selects family coverage.",
      effective: tier ? { single: "Single", family: "Family" }[tier] : "",
    });
    const earners: [string, string][] = adults.map((a, i) => [a.id, `Earner ${i + 1}`]);
    choice(
      "payer",
      "Default premium payer",
      s.filingUnit.defaultPremiumPayerId,
      earners.find(([id]) => id === q?.premiumPayer.workerId)?.[1] ?? (q ? "No covered wages" : ""),
      earners,
      value => {
        if (value) s.filingUnit.defaultPremiumPayerId = value;
        else delete s.filingUnit.defaultPremiumPayerId;
      },
      "The higher-paid earner pays the default household premium. Select a payer to assign that premium to another earner.",
    );
    for (const [i, adult] of adults.entries()) {
      const worker = workers[i];
      numeric(
        `premium-${i + 1}`,
        `Earner ${i + 1} annual health premium (USD)`,
        "money",
        adult.annualHealthPremium,
        worker?.healthPremium,
        n => setOptional(adult, "annualHealthPremium", n),
      );
      choice(
        `treatment-${i + 1}`,
        `Earner ${i + 1} premium treatment`,
        adult.healthPremiumTreatment,
        worker?.healthPremiumTreatment === "after-tax" ? "After tax" : worker ? "Pre-tax (Section 125)" : "",
        [
          ["section125", "Pre-tax (Section 125)"],
          ["after-tax", "After tax"],
        ],
        v => {
          if (v === "section125" || v === "after-tax") adult.healthPremiumTreatment = v;
          else delete adult.healthPremiumTreatment;
        },
        "Section 125 premiums reduce federal income and payroll wages. After-tax premiums are paid from take-home pay.",
      );
    }
    shared("annualCharitableGifts", "Annual charitable gifts (USD)");
    shared("annualUnreimbursedMedical", "Annual unreimbursed medical expenses (USD)");
  } else if (topic === "Home") {
    choice(
      "tenure",
      "Housing tenure",
      defaultTenure ? undefined : s.tenure,
      s.tenure === "owner" ? "Owner" : "Renter",
      [
        ["owner", "Owner"],
        ["renter", "Renter"],
      ],
      v => {
        s.tenure = v === "renter" ? "renter" : "owner";
        if (s.tenure === "renter") {
          delete s.household.annualMortgageInterest;
          delete s.homeOverrides?.annualPropertyBill;
          delete s.homeOverrides?.propertyReliefAlreadyIncluded;
          delete s.homeOverrides?.mnHomesteadRefundReceived;
        }
      },
      "Owners can enter an actual bill for their home jurisdiction. Renters can enter qualifying rent for housing credits.",
      true,
    );
    if (s.tenure === "owner") {
      shared("homeValue", "Home value (USD)");
      shared("annualMortgageInterest", "Annual deductible mortgage interest (USD)");
      scoped("annualPropertyBill", "Actual annual property tax bill (USD)", inputs?.annualOwnerTax);
      if (s.homeOverrides?.annualPropertyBill !== undefined) {
        const o = s.homeOverrides;
        choice(
          "relief",
          "Property relief included in bill",
          o.propertyReliefAlreadyIncluded?.toString(),
          (inputs?.propertyReliefAlreadyIncluded ?? o.propertyReliefAlreadyIncluded ?? true) ? "Yes" : "No",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => {
            if (v === "") delete o.propertyReliefAlreadyIncluded;
            else o.propertyReliefAlreadyIncluded = v === "true";
          },
          "An actual bill is assumed to include property relief. Choose No if eligible relief still needs to be applied.",
        );
      }
    } else {
      shared("monthlyQualifyingRent", "Monthly qualifying rent (USD)");
      shared("qualifyingRentMonths", "Qualifying rental months", "months");
      const subsidies: [NonNullable<UsScenario["housingSubsidyStatus"]>, string][] = [
        ["unknown", "Unknown"],
        ["subsidized", "Subsidized"],
        ["unsubsidized", "Unsubsidized"],
      ];
      choice(
        "subsidy",
        "Housing subsidy",
        s.housingSubsidyStatus,
        subsidies.find(([value]) => value === q?.housingSubsidyStatus)?.[1] ?? "",
        subsidies,
        v => {
          if (v === "subsidized" || v === "unsubsidized" || v === "unknown") s.housingSubsidyStatus = v;
          else delete s.housingSubsidyStatus;
        },
      );
    }
  } else if (topic === "Driving") {
    shared("annualMiles", metric ? "Annual distance (km)" : "Annual distance (miles)", "distance");
    shared(
      "litresPer100Km",
      metric ? "Fuel consumption (L/100 km)" : "Fuel economy (US mpg)",
      "efficiency",
      "Enter zero for no gasoline consumption. Zero consumption displays as infinite US mpg.",
    );
    const gallons = q?.annualGasolineUsGallons;
    fields.push({
      id: "gallons",
      label: "Annual gasoline (US gallons)",
      entry: "",
      entered: false,
      effective:
        gallons?.status === "complete" ? round(gallons.value, 2) : (gallons?.gaps.map(g => g.reason).join(" ") ?? ""),
    });
  } else {
    for (const [i, adult] of adults.entries())
      for (const key of ["traditional401kAnnual", "roth401kAnnual"] as const) {
        const traditional = key === "traditional401kAnnual";
        numeric(
          `${key}-${i + 1}`,
          `Earner ${i + 1} annual ${traditional ? "traditional" : "Roth"} 401(k) (USD)`,
          "money",
          adult[key],
          traditional ? workers[i]?.traditional401k : workers[i]?.roth401k,
          n => setOptional(adult, key, n),
        );
      }
  }
  return fields;
}
