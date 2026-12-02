import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { inspect } from "./rules.mjs";
import { load, tip } from "./senior-income.mjs";

export const PENSION_SPLIT_RESPONSIVE_STEPS = [
  [
    "layout: automatic federal and Quebec pension splits and both tooltips fit",
    async p => {
      await load(p, {
        year: 2019,
        resultsView: "detail",
        home: "ON",
        adults: 2,
        spouse: true,
        retirement: [
          { birthYear: 1951, birthMonth: 1 },
          { birthYear: 1951, birthMonth: 1 },
        ],
        people: [
          { ord: 0, oth: 80000, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
          { ord: 0, oth: 0 },
        ],
      });
      for (const code of ["ON", "QC"]) {
        await p.selectOption("#home", code);
        await settle(p);
        const ledgers = p.locator("#detail-body .pension-split-ledger");
        assert.equal(await ledgers.count(), code === "QC" ? 2 : 1);
        assert.match(await ledgers.first().textContent(), /Chosen household transfer.*\$/);
        for (const election of code === "QC" ? ["Federal", "Quebec"] : ["Federal"]) {
          const text = await tip(p, `[data-comparison-note="${election} automatic pension split"]`);
          assert.match(text, /automatically.*minimise the household's total tax/);
          assert.match(text, /benefit, clawback, supplement and property relief/);
          assert.match(text, /2019–2026/);
          assert.match(text, /RPP lifetime pension at any age/);
          assert.match(text, /RRIF\/LIF or RRSP annuity income from age 65/);
          assert.match(text, /eligible survivor receipts before 65/);
          assert.match(text, /OAS, CPP\/QPP and ordinary RRSP withdrawals are excluded federally/);
          assert.match(text, /recipient's pension credit has its own age/);
          assert.match(text, /Quebec elects separately.*transferor must be 65/);
          assert.match(text, /includes ordinary RRSP withdrawals/);
          assert.match(text, /At most 50%/);
        }
        assert.deepEqual(
          await ledgers.evaluateAll(tables =>
            tables.filter(t => t.scrollWidth > t.parentElement.clientWidth + 1).map(t => t.textContent),
          ),
          [],
        );
        assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
      }
      await load(p);
    },
  ],
];
