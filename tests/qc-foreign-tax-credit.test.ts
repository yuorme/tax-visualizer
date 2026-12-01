import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { blank, household, type Person } from "../src/engine/index.ts";

interface Example {
  id: string;
  donor: Partial<Person>;
  spouseOtherIncome: number;
  withholdingRate: number;
  expected: Record<
    string,
    {
      fFtc: number;
      line409: number;
      dividendCreditUsed: number;
      transfer: number;
      householdTax: number;
    }
  >;
}
const examples: Example[] = JSON.parse(
  fs.readFileSync(new URL("./golden/features/qc-foreign-tax-credit.json", import.meta.url), "utf8"),
);
const round = (v: number) => Math.round(v * 10000) / 10000;
function calculate(year: number, people: Partial<Person>[], whRate: number, spouse = true) {
  const data = loadYear(year);
  const qc = data.provinces.find(p => p.code === "QC");
  assert.ok(qc);
  return household(data, qc, {
    people: people.map(p => ({ ...blank(0), ...p })),
    spouse,
    adults: 2,
    active: 0,
    kids: 0,
    under6: 0,
    useBpa: true,
    useCredits: false,
    homeValue: 0,
    monthlySpending: 0,
    rent: 0,
    whRate,
  });
}

for (const c of examples) {
  for (const [year, expected] of Object.entries(c.expected)) {
    test(`Quebec TP-772 and TP-1: ${year} ${c.id}`, () => {
      for (const donorIndex of [0, 1]) {
        const people = [c.donor, { oth: c.spouseOtherIncome }];
        if (donorIndex === 1) people.reverse();
        const h = calculate(Number(year), people, c.withholdingRate);
        const donor = h.list[donorIndex],
          recipient = h.list[1 - donorIndex];
        assert.deepEqual(
          {
            fFtc: round(donor.fFtc),
            line409: round(donor.pFtc),
            dividendCreditUsed: round(donor.pDtc),
            transfer: round(donor.breakdown.seniorCredits.quebecUnused),
            householdTax: round(h.prov),
          },
          expected,
        );
        assert.equal(round(recipient.breakdown.seniorCredits.quebecTransferApplied), expected.transfer);
      }
    });
  }
}

const recipientCase: {
  year: number;
  recipient: Partial<Person>;
  donor: Partial<Person>;
  withholdingRate: number;
  expected: Record<string, number>;
} = JSON.parse(
  fs.readFileSync(new URL("./golden/features/qc-foreign-tax-credit-recipient.json", import.meta.url), "utf8"),
);

for (const recipientIndex of [0, 1]) {
  test(`Quebec line 431 golden: adult ${recipientIndex + 1} claims their own foreign credit before the transfer`, () => {
    const c = recipientCase;
    const people = recipientIndex === 0 ? [c.recipient, c.donor] : [c.donor, c.recipient];
    const h = calculate(c.year, people, c.withholdingRate);
    const r = h.list[recipientIndex];
    assert.ok(h.claim);
    assert.deepEqual(
      {
        foreignCredit: round(r.pFtc),
        dividendCredit: round(r.pDtc),
        availableTransfer: round(r.breakdown.seniorCredits.quebecTransfer),
        appliedTransfer: round(r.breakdown.seniorCredits.quebecTransferApplied),
        spouseSavings: round(h.claim.saved),
        householdProvincialTax: round(h.prov),
      },
      c.expected,
    );
  });
}

test("only the allowed line 409 enters the transfer, up to the spouse's remaining tax", () => {
  const donor = { oth: 4000, ed: 20000, fd: 12000 };
  const spouse = { oth: 18952 + 100 };
  // 2026 line 18 = 3,450.72, full DTC = 3,229.20. The first 221.52 of line 409 uses up donor tax.
  for (const [credit, unused, applied] of [
    [200, 0, 0],
    [221.52, 0, 0],
    [222.52, 1, 1],
    [400, 178.48, 14],
  ]) {
    const h = calculate(2026, [donor, spouse], credit / donor.fd);
    assert.equal(round(h.list[0].pFtc), credit);
    assert.equal(round(h.list[0].breakdown.seniorCredits.quebecUnused), unused);
    assert.equal(round(h.list[1].breakdown.seniorCredits.quebecTransferApplied), applied);
    assert.equal(round(h.prov), round(Math.max(0, 221.52 - credit) + 14 - applied));
  }
  const separate = calculate(2026, [donor, spouse], 400 / donor.fd, false);
  assert.equal(round(separate.prov), 14);
  assert.equal(separate.list[1].breakdown.seniorCredits.quebecTransferApplied, 0);
});

test("TP-772 line 59 caps line 409 at tax otherwise payable when foreign income exceeds net income", () => {
  const donor = { fd: 30000, ed: 10000, ded: 21800 };
  const h = calculate(2026, [donor, { oth: 40000 }], 0.15);
  // Income = 22,000. Line 18 = (22,000 - 18,952) × .14; all 1,614.60 of line 415 transfers.
  assert.equal(round(h.list[0].pFtc), 426.72);
  assert.equal(round(h.list[0].pDtc), 0);
  assert.equal(round(h.list[1].breakdown.seniorCredits.quebecTransferApplied), 1614.6);
  // At the BPA boundary no withholding qualifies for line 409. Only the full dividend credit can transfer.
  const zero = calculate(2026, [{ ...donor, ded: 24848 }, { oth: 40000 }], 0.15);
  assert.equal(zero.list[0].pFtc, 0);
  assert.equal(round(zero.list[1].breakdown.seniorCredits.quebecTransferApplied), 1614.6);
});
