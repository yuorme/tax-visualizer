// Independent integration oracle: reviewed supplement arithmetic plus the #310 source formulas.
// No engine or application YAML imports. --write creates a new fixture and refuses to overwrite it.
import assert from "node:assert/strict";
import fs from "node:fs";
import { credit, money, monthlyCash } from "./calculate.mjs";

const ledger = fs.readFileSync(new URL("../203-history/FED.md", import.meta.url), "utf8");
const rates = [...ledger.matchAll(/^\| (20\d\d)-(\d\d)-01 \|(.+)$/gm)].map(m => ({
  year: Number(m[1]),
  amounts: m[3].split("|").filter(s => s.trim()).map(s => Number(s.trim().replaceAll(",", ""))),
}));
const cases = [];
function add(year, code, count = 1, profile = "received", net = false, january = profile === "received") {
  const income = profile === "exhausted" ? 40000 : 0;
  const gis = profile !== "off";
  const positive = profile === "received";
  const couple = count === 2;
  const oas = money(3 * rates.filter(r => r.year === year).reduce((s, r) => s + r.amounts[4], 0));
  const federalGis = positive
    ? money(3 * count * rates.filter(r => r.year === year).reduce((s, r) => s + r.amounts[couple ? 1 : 0], 0))
    : 0;
  const cash = ["BC", "MB", "NT"].includes(code) && positive
    ? money(count * Array.from({ length: code === "MB" ? 4 : 12 }, (_, i) =>
      monthlyCash(year, code, code === "MB" ? i * 3 + 1 : i + 1, couple ? "spouse-oas" : "single", 0)[0])
      .reduce((a, b) => a + b, 0))
    : 0;
  // These three cash programs report the full award at the tested amounts. Property refunds are not income.
  const famNet = money(count * (income + oas) + federalGis + cash);
  let senior = 0;
  let property = 0;
  const facts = {};
  const bills = {};
  if (code === "NS") {
    // NS428: personal credits disabled, only OAS taxable; the family reduction is claimed once.
    // Each remaining tax is above $50, so the GIS refund equals their sum (rounded once).
    const reduction = Math.max(0, 300 * count - 0.05 * Math.max(0, famNet - 15000));
    senior = positive ? money(count * oas * 0.0879 - reduction) : 0;
    property = (year <= 2020 ? january : positive) ? 800 : 0;
    bills.NS = 1600;
    facts.NS = { nsJanuaryBenefit: january };
  } else if (code === "NT") property = 2000; // one household award: 2 × min(.5 × levy, 1000).
  else if (code === "BC") {
    property = 845; // senior standard grant; $4,000 bill and $300,000 assessment, no value taper.
    bills.BC = 4000;
  } else if (code === "NL") {
    senior = credit(year, code, [70], famNet);
    property = 300000 * 0.0083 * 0.25; // published 2022/2023 St. John's mills and discount.
  } else {
    assert.equal(code, "MB");
    senior = credit(year, code, [70], famNet);
    const eptc = money(550 - Math.min(200, 0.005 * famNet));
    const assistance = money(0.5 * Math.max(0, 175 - 0.02 * Math.max(0, famNet - 15000)));
    property = money(eptc + 1000 + 235 + assistance - (net ? 1350 : 0));
    bills.MB = net ? 2650 : 4000;
    facts.MB = { schoolTax: net ? 650 : 2000, mbEptcAdvance: 350, mbEligibleAtDueDate: true };
  }
  cases.push({
    id: `${year}-${code}-${count}-${profile}${net ? "-net" : ""}${january && !positive ? "-january-attested" : ""}`,
    year,
    code,
    people: Array.from({ length: count }, () => ({ age: 70, birthMonth: 6, oas: true, gis, oth: income })),
    input: {
      homeValue: 300000,
      propertyTaxBills: bills,
      propertyReliefFacts: facts,
      ...(net ? { propertyBillBasis: { MB: "net" }, propertyReliefApplied: {
        MB: { "mb-education-property-senior-school-tax": 350, "mb-school-tax-percentage-rebate": 1000,
          "mb-senior-school-tax-rebate-due-date": 0, "mb-homeowners-school-tax-assistance-eligible-tax": 0,
          "mb-renters-affordability-senior": 0 },
      } } : {}),
    },
    expected: { cash, senior, property, combined: money(cash + senior + property), famNet, federalGis },
  });
}
for (let year = 2019; year <= 2024; year++)
  for (const count of [1, 2]) for (const profile of ["received", "off", "exhausted"]) add(year, "NS", count, profile);
for (const count of [1, 2]) {
  add(2021, "BC", count);
  for (const profile of ["received", "off"]) add(2024, "NT", count, profile);
}
for (const year of [2022, 2023]) add(year, "NL");
for (const net of [false, true]) add(2024, "MB", 1, "received", net);
add(2019, "NS", 1, "off", false, true);
assert.equal(cases.length, 47);
const file = new URL("../../../tests/golden/features/senior-supplements-history/combined-property.json", import.meta.url);
const fixture = { source: "docs/verification/220-history/calculate-combined.mjs", cases };
if (process.argv.includes("--write")) fs.writeFileSync(file, JSON.stringify(fixture), { flag: "wx" });
else assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), fixture);
console.log(`${cases.length} combined supplement/property cases verified`);
