import assert from "node:assert/strict";
import type { StateTaxBase } from "../../src/us/contracts/stages.ts";
import type { JurisdictionData, Parameter } from "../../src/us/data/schema.ts";

type Params = Record<string, Parameter>;

export function fields(parameter: Parameter | undefined): Params {
  assert.ok(parameter && typeof parameter === "object" && "fields" in parameter);
  return parameter.fields;
}

export function rows(parameter: Parameter | undefined) {
  assert.ok(Array.isArray(parameter));
  return parameter.map(fields);
}

export function amount(parameter: Parameter | undefined): number {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  return parameter.value;
}

export function rate(parameter: Parameter | undefined): number {
  assert.ok(parameter && typeof parameter === "object" && "unit" in parameter);
  return amount(parameter) / (parameter.unit === "percent" ? 100 : 1);
}

function brackets(parameter: Parameter | undefined, income: number, centsOnExcess = false, centsOnBase = false) {
  const entries = rows(parameter);
  let accumulated = 0;
  for (const [i, row] of entries.entries()) {
    const from = amount(row.from);
    const next = entries[i + 1];
    if (!next || income < amount(next.from)) {
      const publishedBase = row["base-tax"] ?? row["tax-at-floor"];
      const base = publishedBase === undefined ? accumulated : amount(publishedBase);
      const excess = (income - from) * rate(row.rate);
      return (centsOnBase ? cents(base) : base) + (centsOnExcess ? cents(excess) : excess);
    }
    accumulated += (amount(next.from) - from) * rate(row.rate);
  }
  assert.fail("Empty bracket schedule");
}

const cents = (value: number) => Math.round(value * 100) / 100;
const midpoint = (income: number, width: Parameter | undefined) =>
  (Math.floor(income / amount(width)) + 0.5) * amount(width);

function returnPrecision(value: number, parameter: Parameter | undefined) {
  const scale = 10 ** amount(parameter);
  return Math.round(value * scale) / scale;
}

function printedTable(parameter: Parameter | undefined, income: number, column: string) {
  const row = rows(parameter).find(row => {
    const exclusive = row.below ?? row["through-exclusive"];
    return amount(row.from) <= income && (exclusive ? income < amount(exclusive) : income <= amount(row.through));
  });
  assert.ok(row, `No published table row for ${income}`);
  return amount(row[column]);
}

/**
 * Price the resident schedule and applicable adjuncts for the wage-owner probes from their worksheets.
 */
export function residentScheduleTax(
  data: JurisdictionData,
  base: Pick<StateTaxBase, "taxableIncome" | "filingStatus" | "adjustedGrossIncome" | "returnLines">,
): number {
  const set = data.incomeTax.schedule;
  assert.equal(set.status, "available");
  const income = base.taxableIncome;
  const status = base.filingStatus;
  const schedules = set.programs.filter(program => program.filingStatuses.includes(status));
  const taxes = schedules.flatMap(({ program, params: p }) => {
    const ordinary = () => brackets(p.brackets, income);
    switch (program) {
      case "ca-alternative-minimum-tax":
      case "ca-behavioral-health-tax":
      case "co-alternative-minimum-tax":
      case "ct-alternative-minimum":
      case "id-permanent-building-fund-v2":
      case "id-permanent-building-fund":
      case "mn-alternative-minimum-tax":
      case "alternate-net-income-tax":
      case "ia-alternate-net-income-tax-v2":
        return [];
      case "verified-zero":
        return [amount(p.amount ?? p.rate)];
      case "az-flat-income-tax":
      case "co-flat-income-tax":
      case "pa-flat-wages":
        return [Math.round(income * rate(p.rate))];
      case "ut-resident-schedule-v1":
        return [returnPrecision(income * rate(p.rate), p["tax-decimal-places"])];
      case "id-flat-income-tax":
        return [Math.round(Math.max(0, income - amount(fields(p["zero-tax-band"])[status])) * rate(p.rate))];
      case "ar-two-schedules-and-low-income-table": {
        assert.ok(income < amount(p["high-income-table-from"]), "probe must exercise the regular Arkansas table");
        const whole = Math.round(income);
        const tableIncome = whole - Number(whole >= amount(p["annual-table-upper-inclusive-from"]));
        return [Math.round(brackets(p["regular-brackets"], midpoint(tableIncome, p["annual-table-band-width"])))];
      }
      case "la-resident-schedule-v2": // The wage-owner probe exceeds Chart A's filing threshold.
      case "us-marginal-brackets": {
        const ceiling = p["high-income-threshold"] ?? p["tax-table-ceiling"];
        const width = p["annual-table-band-width"] ?? p["table-band-width"];
        const taxable = ceiling && income < amount(ceiling) ? midpoint(income, width) : income;
        return [Math.round(brackets(p.brackets, taxable))];
      }
      case "marginal-brackets":
      case "ks-resident-schedule-v1":
        if (p["table-below"] && income < amount(p["table-below"])) {
          return [printedTable(p["tax-table-rows"], income, status)];
        }
        if (p["worksheet-subtraction"]) {
          const top = rows(p.brackets).at(-1);
          return [
            returnPrecision(income * rate(top?.rate) - amount(p["worksheet-subtraction"]), p["tax-decimal-places"]),
          ];
        }
        return [Math.round(brackets(p.brackets, income, false, true))];
      case "ca-schedule-single":
        return income > amount(p["use-only-above"]) ? [Math.round(brackets(p.brackets, income, true))] : [];
      case "ca-published-tax-table": {
        const last = rows(p.rows).at(-1);
        return income <= amount(last?.through) ? [printedTable(p.rows, income, status)] : [];
      }
      case "hi-schedule-single":
        return income >= amount(p["table-below"]) ? [Math.round(ordinary())] : [];
      case "hi-published-tax-table":
        return income < amount(p["table-below"]) ? [printedTable(p.rows, income, status)] : [];
      case "dc-resident-schedule-v1":
        return [
          income <= amount(p["table-through"])
            ? printedTable(p["tax-table-rows"], income, "tax")
            : Math.round(ordinary()),
        ];
      case "wi-form-one-schedule-v1": {
        if (income < amount(p["table-below"])) return [printedTable(p["tax-table-rows"], income, "tax")];
        const row = rows(p.brackets).findLast(row => amount(row.from) <= income);
        assert.ok(row);
        return [
          Math.round(
            (income * Math.round(rate(row.rate) * 10000) - Math.round(amount(row["worksheet-subtraction"]) * 10000)) /
              10000,
          ),
        ];
      }
      case "md-single-schedule-v1":
      case "sc-two-bracket-wage-tax-v1":
      case "wv-full-schedule-v1":
        return [
          income < amount(p["table-below"]) ? printedTable(p["tax-table-rows"], income, "tax") : Math.round(ordinary()),
        ];
      case "de-resident-schedule-v1": {
        const taxable = income < amount(p["table-below"]) ? midpoint(income, p["table-bin"]) : income;
        return [Math.round(brackets(p.brackets, taxable, true))];
      }
      case "vt-resident-schedule-v1": {
        const agi = base.returnLines.federalAdjustedGrossIncome;
        const usesMinimum = agi > amount(p["minimum-tax-agi-over"]);
        const taxable = !usesMinimum && income < amount(p["table-below"]) ? midpoint(income, p["table-bin"]) : income;
        const tableTax = Math.round(brackets(p.brackets, taxable));
        return [usesMinimum ? Math.max(tableTax, Math.round(agi * rate(p["minimum-rate"]))) : tableTax];
      }
      case "ma-wage-schedule": {
        const width = amount(p["table-band-width"]);
        const taxable =
          income <= amount(p["table-through"])
            ? income < amount(p["zero-tax-below"])
              ? 0
              : (Math.ceil(income / width) - 0.5) * width
            : income;
        return [Math.round(taxable * rate(p["wage-rate"]))];
      }
      case "ri-uniform-schedule": {
        const taxable = income < amount(p["table-below"]) ? midpoint(income, p["table-band-width"]) : income;
        return [Math.round(brackets(p.brackets, taxable))];
      }
      case "nj-resident-schedule-v1": {
        if (income >= amount(p["table-below"])) return [ordinary()];
        const taxable = midpoint(income, p["table-band-width"]);
        const bands = rows(p.brackets);
        const tax = bands.reduce((sum, band, i) => {
          const end = bands[i + 1] ? Math.min(taxable, amount(bands[i + 1].from)) : taxable;
          return sum + Math.max(0, end - amount(band.from)) * rate(band.rate);
        }, 0);
        return [Math.round(tax)];
      }
      case "mt-resident-schedule-v1":
        return [returnPrecision(ordinary(), p["tax-decimal-places"])];
      case "nm-resident-schedule-v1": {
        if (income <= amount(p["zero-tax-through"])) return [0];
        if (income > amount(p["table-through"])) {
          return [returnPrecision(brackets(p["worksheet-brackets"], income), p["tax-decimal-places"])];
        }
        // PIT-TRT includes the upper dollar. Subtract one before finding the containing hundred.
        return [Math.round(brackets(p.brackets, midpoint(income - 1, p["table-bin"])))];
      }
      case "ct-schedule-addback-recapture": {
        const agi = base.adjustedGrossIncome;
        const steps = Math.ceil(Math.max(0, agi - amount(p["addback-agi-over"])) / amount(p["addback-step"]));
        const row = rows(p["recapture-table"]).find(
          row => agi > amount(row["agi-over"]) && agi <= amount(row["agi-through"]),
        );
        assert.ok(row, "the wage-owner probe must have a printed CT recapture row");
        return [
          Math.round(ordinary()) +
            amount(row.amount) +
            Math.min(steps, amount(p["addback-steps-maximum"])) * amount(p["addback-per-step"]),
        ];
      }
      case "or-schedule-single":
      case "brackets-with-published-base-tax":
      case "ny-schedule-recapture-v2":
      case "ny-schedule-recapture":
      case "me-brackets-surcharge":
      case "va-resident-schedule-v1":
      case "ga-flat-wage-tax-v1":
      case "nc-flat-wage-tax-v1":
      case "fl-verified-zero-wage-tax-v1":
        return [Math.round(ordinary())];
      default:
        return assert.fail(`Add the published resident method for schedule program ${program}`);
    }
  });
  assert.equal(taxes.length, 1, `${data.jurisdiction}: expected one primary resident schedule`);
  const buildingFund = schedules.find(program => program.id === "id-permanent-building-fund");
  return taxes[0] + (buildingFund ? amount(buildingFund.params["annual-charge"]) : 0);
}
