// Browser assertions for #227 (property-tax relief page, BC and Manitoba, 2026) at 375px light:
// the five tooltips, the gross/net bill choice, Manitoba's school-tax input, ledger statuses
// shown as text (never $0), and saved state across a reload. checkOntarioQuebecRelief adds #224's Ontario seniors, Toronto
// and Quebec rows: the seven tooltips, the inputs, the senior credit replacing the ordinary one, and saved state.
// checkAtlanticRelief adds #225's qualified awards, Survivor receipt and municipal net-bill controls.
// checkTerritorialRelief adds #226's Yukon, Yellowknife and unresolved Nunavut paths.
import assert from "node:assert/strict";
import { focusTooltip, settle, waitForResults } from "./page.mjs";
import { openTopic } from "./topics.mjs";

/** #226: territorial schedules, explicit unknowns, unresolved NU awards, net bills and persistence. */
export async function checkTerritorialRelief(p) {
  const yt = "Yukon home owners' grant";
  const nt = "Yellowknife seniors' property tax relief";
  const nu = "Nunavut senior property tax relief (Iqaluit and general area)";
  await seed(p, { home: "YT", homeValue: 300000, ...senior(65, 30000) });
  assert.equal(await amountOf(p, yt), "$500");
  await expectTip(p, "#relief-tip-years", "2019–2026", "Nunavut", "not modelled");
  await expectTip(p, "#relief-tip-yukon", "50%", "75%", "$75", "OAS receipt", "territory-wide");
  await expectTip(p, "#relief-tip-yukon-residence", "January 1", "184 days", "183 days", "Successive-home", "Unknown");
  await expectTip(p, "#relief-tip-yukon-payment", "not in default", "$2,500", "Incomplete");
  await expectTip(p, "#relief-tip-yukon-survivor", "actually received", "not remarried", "widowed", "Incomplete");
  await p.selectOption("#yukonResidence", "days");
  await settle(p);
  assert.equal(await amountOf(p, yt), "Incomplete");
  await type(p, "#yukon-residence-days", "183");
  assert.equal(await amountOf(p, yt), undefined, "183 days alone cannot qualify");
  await type(p, "#yukon-residence-days", "184");
  assert.equal(await amountOf(p, yt), "$500");
  await p.selectOption("#yukonTaxStatus", "unknown");
  await settle(p);
  assert.equal(await amountOf(p, yt), "Incomplete");
  await p.selectOption("#yukonTaxStatus", "deferred");
  await settle(p);
  assert.equal(await amountOf(p, yt), "$500", "deferral adds no forgiveness beyond the grant");
  await type(p, "#property-tax-bill", "2550");
  await p.selectOption("#property-bill-basis", "net");
  await settle(p);
  assert.equal(await amountOf(p, yt), "Incomplete");
  await expectTip(
    p,
    "#relief-tip-yukon-applied",
    "whole home owners' grant",
    "$50 extra",
    "blank leaves it Incomplete",
  );
  const ytApplied = "#relief-applied-yukon-home-owners-grant";
  await type(p, ytApplied, "450");
  assert.equal(await amountOf(p, yt), "$50", "only the senior increment remains");
  for (const storageOnly of [false, true]) {
    if (storageOnly) await p.evaluate(() => history.replaceState(null, "", location.pathname));
    await p.reload();
    await settle(p);
    await openHome(p);
    assert.equal(await p.inputValue(ytApplied), "450");
    assert.equal(await p.inputValue("#yukonResidence"), "days");
    assert.equal(await p.inputValue("#yukon-residence-days"), "184");
    assert.equal(await p.inputValue("#yukonTaxStatus"), "deferred");
    assert.equal(await p.inputValue("#property-bill-basis"), "net");
    assert.equal(await amountOf(p, yt), "$50");
  }
  await seed(p, { home: "YT", homeValue: 300000, ...senior(60, 30000) });
  assert.equal(await amountOf(p, yt), "$450");
  await p.selectOption("#yukonSurvivor", "unknown");
  await settle(p);
  assert.equal(await amountOf(p, yt), "Incomplete");
  await p.selectOption("#yukonSurvivor", "confirmed");
  await settle(p);
  assert.equal(await amountOf(p, yt), "$500");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#yukonSurvivor"), "confirmed");
  assert.equal(await amountOf(p, yt), "$500");
  await noSideScroll(p, "Yukon saved survivor");

  await seed(p, { home: "NT", homeValue: 300000, ...senior(65, 30000) });
  assert.equal(await amountOf(p, nt), "$2,000");
  await expectTip(
    p,
    "#relief-tip-yellowknife",
    "equal territorial payment",
    "$1,200",
    "default reference-city bill",
    "Other NWT",
  );
  await expectTip(
    p,
    "#relief-tip-yellowknife-owners",
    "sole owner",
    "Every co-owner",
    "no general income taper",
    "Incomplete",
  );
  await p.selectOption("#nwtOwnership", "unknown");
  await settle(p);
  assert.equal(await amountOf(p, nt), "Incomplete");
  await p.selectOption("#nwtOwnership", "eligible");
  await settle(p);
  assert.equal(await amountOf(p, nt), "$2,000");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#nwtOwnership"), "eligible");
  await type(p, "#property-tax-bill", "1000");
  await p.selectOption("#property-bill-basis", "net");
  await expectTip(
    p,
    "#relief-tip-yellowknife-applied",
    "combined municipal and territorial",
    "no automatic",
    "separate grant",
  );
  const ntApplied = "#relief-applied-nwt-yellowknife-senior-property-relief";
  await type(p, ntApplied, "2000");
  assert.equal(await amountOf(p, nt), "Default city bill only");
  await p.evaluate(() => history.replaceState(null, "", location.pathname));
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue(ntApplied), "2,000");
  assert.equal(await p.inputValue("#property-bill-basis"), "net");
  await noSideScroll(p, "Yellowknife net reload");

  await seed(p, { home: "NU", homeValue: 300000, ...senior(65, 30000) });
  await expectTip(
    p,
    "#relief-tip-nunavut",
    "excluding Iqaluit",
    "both remain not modelled",
    "No dollar award",
    "NWT's cap is not used",
  );
  assert.equal(await amountOf(p, nu), "Not modelled", "Iqaluit shows status, never an award");
  await type(p, "#property-tax-bill", "3000");
  assert.equal(await amountOf(p, nu), "Not modelled", "general-area custom bill has the same unresolved status");
  assert.equal(await p.locator("#property-bill-basis").isVisible(), false, "no invented Nunavut grant field");
  for (const home of ["YT", "NT", "NU"]) {
    await seed(p, { year: 2025, home, homeValue: 300000, ...senior(70, 30000) });
    await expectTip(p, "#relief-tip-years", "2019–2026");
    assert.equal(
      await amountOf(p, home === "NU" ? nu : home === "NT" ? nt : yt),
      home === "NU" ? "Not modelled" : home === "NT" ? "$2,000" : "$500",
    );
    await noSideScroll(p, `${home} 2025 coverage`);
  }
  await p.selectOption("#tax-year", "2026");
  await p.selectOption("#home", "ON");
  await settle(p);
}

const type = async (p, selector, value) => {
  await p.fill(selector, value);
  await p.dispatchEvent(selector, "input");
  await settle(p);
};
const noSideScroll = async (p, what) =>
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, what);
/** The credits panel as [name, amount text] rows. */
const ledger = p =>
  p.$$eval("#cred-list tr", rows => rows.map(r => [r.cells[0].textContent.trim(), r.cells[1]?.textContent.trim()]));
const amountOf = async (p, name) => (await ledger(p)).find(([n]) => n === name)?.[1];

/** Open the relief fields and verify the scenario restored the owner's tenure. */
async function openHome(p, ready = settle) {
  await openTopic(p, "home", "advanced");
  await ready(p);
  assert.equal(await p.getAttribute('[data-tenure="own"]', "aria-pressed"), "true", "homeowner scenario");
}

/** Opens one info button by keyboard focus, as the responsive checks do, and checks the text and that it fits. */
async function expectTip(p, selector, ...snippets) {
  const button = p.locator(selector);
  await focusTooltip(p, button);
  assert.equal(await p.locator("#tip").isVisible(), true, `${selector}: focus opens the tooltip`);
  const text = await p.textContent("#tip");
  for (const snippet of snippets)
    assert.ok(text.includes(snippet), `${selector}: tooltip says "${snippet}", got "${text}"`);
  const box = await p.locator("#tip").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= p.viewportSize().width, `${selector}: tooltip fits the width`);
  assert.ok(box.y >= 0 && box.y + box.height <= p.viewportSize().height, `${selector}: tooltip fits the height`);
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("#tip").isVisible(), false, `${selector}: Escape closes the tooltip`);
  await noSideScroll(p, `${selector}: no sideways scroll`);
}

export async function checkPropertyRelief(p) {
  // Tooltips (2026, B.C.).
  await p.selectOption("#tax-year", "2026");
  await p.selectOption("#home", "BC");
  await openHome(p);
  await type(p, "#hv", "800000");
  await expectTip(p, "#relief-tip-city", "default reference-city bill");
  await expectTip(p, "#relief-tip-benefit", "benefit year", "previous year's income");
  await expectTip(p, "#relief-tip-deferral", "deferral and loan programs are excluded");
  await expectTip(p, "#relief-tip-allowance", "SAFER", "not modelled");
  // Historical years expose relief and the coverage tooltip describes the complete interval.
  await p.selectOption("#tax-year", "2025");
  await settle(p);
  await expectTip(p, "#relief-tip-years", "2019–2026");
  assert.equal(await p.locator("#relief-tips").isVisible(), true, "2025: relief tooltips are available");
  await p.selectOption("#tax-year", "2024");
  await settle(p);
  await expectTip(p, "#relief-tip-years", "2019–2026", "Nunavut");
  assert.equal(await p.locator("#relief-tips").isVisible(), true);
  await p.selectOption("#tax-year", "2026");
  await settle(p);
  await expectTip(p, "#relief-tip-years", "2019–2026");

  // B.C.: gross is the default; the ordinary grant is min(570, 4,000 - 350) = 570 on a $4,000 bill.
  await type(p, "#property-tax-bill", "4000");
  assert.equal(await p.inputValue("#property-bill-basis"), "gross", "a bill is gross unless net is chosen");
  assert.equal(await amountOf(p, "B.C. home owner grant"), "$570");
  // Net: until the grant already on the bill is stated, the line says Incomplete and shows no amount.
  await p.selectOption("#property-bill-basis", "net");
  await type(p, "#property-tax-bill", "3430");
  assert.equal(await amountOf(p, "B.C. home owner grant"), "Incomplete", "missing amount is text, not $0");
  assert.equal(await amountOf(p, "B.C. low-income grant supplement"), "Incomplete");
  // $570 already on the bill leaves nothing to credit again: the line disappears with the bill at 3,430.
  await type(p, "#relief-applied-bc-home-owner-grant", "570");
  assert.equal(await amountOf(p, "B.C. home owner grant"), undefined, "an applied grant is not credited twice");
  const refundWithGrant = await p.textContent("#cred-sum");
  // An explicit 0 means the bill has no grant: the model credits it.
  await type(p, "#relief-applied-bc-home-owner-grant", "0");
  assert.equal(await amountOf(p, "B.C. home owner grant"), "$570");
  assert.notEqual(await p.textContent("#cred-sum"), refundWithGrant);
  // No home value: the assessed-value reduction is unknown, so the grant is incomplete.
  await type(p, "#hv", "0");
  assert.equal(await amountOf(p, "B.C. home owner grant"), "Incomplete", "BC grant needs the home value");
  await type(p, "#hv", "800000");
  await p.selectOption("#bc-region", "rural");
  await settle(p);
  assert.equal(await amountOf(p, "B.C. home owner grant"), "$770", "northern and rural amount");
  await p.selectOption("#bc-region", "metro");

  // Manitoba: the school tax caps the homeowners credit; a bill with none stated is incomplete, never the whole bill.
  await p.selectOption("#home", "MB");
  await openHome(p);
  await type(p, "#hv", "300000");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), "$1,600", "default-city bill estimate");
  await type(p, "#property-tax-bill", "5000");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), "Incomplete");
  await type(p, "#school-tax", "800");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), "$800", "capped by school tax");
  await type(p, "#school-tax", "1700");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), "$1,600", "capped at the maximum");
  // Net bill: the advance restores the gross school tax. 3,400 net + 1,600 advance = 5,000; 100 + 1,600 = 1,700.
  await p.selectOption("#property-bill-basis", "net");
  await type(p, "#property-tax-bill", "3400");
  await type(p, "#school-tax", "100");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), "Incomplete", "advance not yet stated");
  await type(p, "#relief-applied-mb-homeowners-school-tax-credit", "1600");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), undefined, "advance covers the credit");
  await noSideScroll(p, "Manitoba net bill");

  // Reload: the choices come back from saved state.
  const manitobaLedger = page => waitForResults(page, { creditProvince: "Manitoba", timeout: 30_000 });
  await p.reload();
  await openHome(p, manitobaLedger);
  assert.equal(await p.inputValue("#property-bill-basis"), "net");
  assert.equal(await p.inputValue("#school-tax"), "100");
  assert.equal(await p.inputValue("#relief-applied-mb-homeowners-school-tax-credit"), "1,600");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), undefined);
  // The same from device storage alone (no link fragment).
  await p.evaluate(() => history.replaceState(null, "", location.pathname + location.search));
  await p.reload();
  await openHome(p, manitobaLedger);
  assert.equal(await p.inputValue("#property-bill-basis"), "net", "saved state restores the net choice");
  assert.equal(await p.inputValue("#school-tax"), "100");
  assert.equal(await p.inputValue("#relief-applied-mb-homeowners-school-tax-credit"), "1,600");
  assert.equal(await amountOf(p, "Homeowners affordability tax credit"), undefined);
  // A bill saved before the basis existed loads as gross.
  await p.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("taxcmp") || "{}");
    for (const key of ["propertyBillBasis", "propertyReliefApplied", "schoolTax", "bcNorthernRural"]) delete saved[key];
    localStorage.setItem("taxcmp", JSON.stringify(saved));
    history.replaceState(null, "", location.pathname + location.search);
  });
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#property-bill-basis"), "gross", "old saved bills load as gross");
  assert.equal(await p.inputValue("#school-tax"), "");
  await noSideScroll(p, "after reload");
  // Leave the page as other steps expect: no bill, estimate.
  await type(p, "#property-tax-bill", "");
}

/** Replaces the saved scenario and reloads, so a step can start from a senior household (the page has no age field
 *  outside the senior editor, which other checks cover). */
async function seed(p, state) {
  await p.evaluate(state => {
    localStorage.setItem(
      "taxcmp",
      JSON.stringify({
        v: 3,
        year: 2026,
        dest: "AB",
        adults: 1,
        spend: 0,
        km: 0,
        tab: "home",
        tenure: "own",
        ...state,
      }),
    );
    history.replaceState(null, "", location.pathname);
  }, state);
  await p.reload();
  await settle(p);
  await openHome(p);
}
// One adult with `oth` of income whose age on December 31, 2026 is `age` (the app keeps the birth year in `retirement`).
const senior = (age, oth, year = 2026) => ({
  people: [{ ord: 0, oth }],
  retirement: [{ birthYear: year - age, birthMonth: 6 }],
});

/** #224: Ontario's grant and senior credit, Toronto's cancellation and Quebec's grant, with each tooltip. */
export async function checkOntarioQuebecRelief(p) {
  // Ontario: age 65 takes the grant and the senior credit schedule, as one credit line; age 64 keeps the ordinary credit.
  await seed(p, { home: "ON", homeValue: 500000, ...senior(65, 35000) });
  await type(p, "#property-tax-bill", "4000");
  await expectTip(p, "#relief-tip-ontario", "64 on December 31", "age 65", "replaces the ordinary one");
  const senior65 = await ledger(p);
  assert.equal(await amountOf(p, "Ontario senior homeowners' property tax grant"), "$500");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,307", "senior schedule, no overlap");
  assert.equal(
    senior65.filter(([n]) => n === "Ontario energy and property tax credit").length,
    1,
    "the ordinary and senior credits never both show",
  );
  // The overlap: $600 tax, low income. Credit 890 less overlap 500 = 390, plus the grant 500 (not 890 + 500).
  await type(p, "#property-tax-bill", "600");
  assert.equal(await amountOf(p, "Ontario senior homeowners' property tax grant"), "$500");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$390", "overlap with the grant");
  await seed(p, { home: "ON", homeValue: 500000, ...senior(64, 35000) });
  await type(p, "#property-tax-bill", "4000");
  assert.equal(await amountOf(p, "Ontario senior homeowners' property tax grant"), undefined, "age 64 has no grant");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$644", "age 64 keeps the ordinary credit");
  await noSideScroll(p, "Ontario");

  // Toronto: default-city bill only, first-time basis unless last year's tax and carryover are stated.
  await seed(p, { home: "ON", homeValue: 500000, ...senior(70, 30000) });
  assert.equal(await p.locator("#toronto-prior-levy").isVisible(), true, "Toronto inputs on the default bill");
  // The $500,000 assessment gives a $3,836.555 levy. The first-time increase is $82.587 before display rounding.
  assert.equal(await amountOf(p, "Toronto property tax increase cancellation"), "$83", "3,836.555 × 0.022 / 1.022");
  await expectTip(p, "#relief-tip-toronto-prior", "first-time claimant", "2.2%", "$62,000");
  await expectTip(p, "#relief-tip-toronto-carryover", "first application");
  await type(p, "#toronto-prior-levy", "3700");
  assert.equal(await amountOf(p, "Toronto property tax increase cancellation"), "$137", "3,836.555 less 3,700");
  await type(p, "#toronto-carryover", "268");
  assert.equal(await amountOf(p, "Toronto property tax increase cancellation"), "$405", "136.555 plus 268 carryover");
  await type(p, "#property-tax-bill", "3800");
  assert.equal(
    await amountOf(p, "Toronto property tax increase cancellation"),
    "Default city bill only",
    "a custom bill gets no automatic city relief",
  );
  assert.equal(await p.locator("#toronto-prior-levy").isVisible(), false, "no Toronto inputs on a custom bill");
  await type(p, "#property-tax-bill", "");
  await noSideScroll(p, "Toronto");

  // A net bill that already reflects a cancellation: the amount is added back to the levy, so the net bill reaches the
  // gross bill's result. Age 70, income 35,000: a 3,800 levy gives the senior credit 290 + 617 + 380 = 1,287; 3,700 gives
  // 290 + 617 + 370 = 1,277.
  await seed(p, { home: "ON", homeValue: 500000, ...senior(70, 35000) });
  await type(p, "#property-tax-bill", "3800");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,287", "gross bill of 3,800");
  const grossTotal = await p.textContent("#cred-sum");
  const reflected = "#relief-applied-toronto-property-tax-increase-cancellation";
  assert.equal(await p.locator(reflected).isVisible(), false, "a gross bill states nothing reflected");
  await p.selectOption("#property-bill-basis", "net");
  await type(p, "#property-tax-bill", "3700");
  assert.equal(await p.locator(reflected).isVisible(), true, "a net bill can state the cancellation it reflects");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,277", "blank means none on the bill");
  await expectTip(p, "#relief-tip-toronto-applied", "net of a cancelled tax increase", "Leave blank");
  await type(p, reflected, "100");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,287", "100 is added back to the levy");
  assert.equal(await p.textContent("#cred-sum"), grossTotal, "net bill plus the 100 it reflects equals the gross bill");
  assert.equal(
    await amountOf(p, "Toronto property tax increase cancellation"),
    "Default city bill only",
    "a custom bill is still given no automatic cancellation",
  );
  await noSideScroll(p, "Toronto net bill");
  // It is saved and restored with the bill, not dropped on reload.
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#property-bill-basis"), "net");
  assert.equal(await p.inputValue(reflected), "100", "the reflected cancellation survives a reload");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,287");
  assert.equal(await p.textContent("#cred-sum"), grossTotal);
  assert.deepEqual(
    await p.evaluate(() => JSON.parse(localStorage.getItem("taxcmp")).propertyReliefApplied),
    { "toronto-property-tax-increase-cancellation": 100 },
    "saved with the bill",
  );
  // Historical Ontario controls and awards follow the selected year.
  await p.selectOption("#tax-year", "2024");
  await settle(p);
  assert.equal(await p.locator("#relief-tip-ontario").isVisible(), true, "2024: Ontario seniors tooltip");
  assert.equal(await p.locator("#toronto-prior-levy").isVisible(), false, "2024: no Toronto inputs");
  assert.equal(
    await amountOf(p, "Toronto property tax increase cancellation"),
    "Default city bill only",
    "2024: custom bill is still gated",
  );
  await p.selectOption("#tax-year", "2026");
  await settle(p);

  // Quebec: the municipality's potential grant and the previous roll's awards; none of it is guessed.
  await seed(p, { home: "QC", homeValue: 500000, ...senior(66, 40000) });
  const name = "Grant for seniors to offset a municipal tax increase";
  assert.equal(await amountOf(p, name), "Incomplete", "ownership years not stated");
  await expectTip(p, "#relief-tip-qc-years", "15 consecutive years", "$64,200");
  await expectTip(p, "#relief-tip-qc-potential", "potential grant", "$500");
  await expectTip(p, "#relief-tip-qc-preceding", "2026 to 2028", "$500 plus $120 is $620");
  await expectTip(p, "#relief-tip-qc-others", "only claimant", "$320");
  await type(p, "#qc-ownership-years", "20");
  assert.equal(await amountOf(p, name), "Incomplete", "potential grant not stated");
  await type(p, "#qc-potential-grant", "500");
  await type(p, "#qc-preceding-grant", "120");
  assert.equal(await amountOf(p, name), "$620", "the cap is on the new roll only");
  await type(p, "#qc-other-claims", "320");
  assert.equal(await amountOf(p, name), "$300", "co-owner claims are subtracted");
  await type(p, "#qc-ownership-years", "14");
  assert.equal(await amountOf(p, name), undefined, "14 years of ownership is short");
  await type(p, "#qc-ownership-years", "20");
  await noSideScroll(p, "Quebec");

  // Reload: the inputs come back; a save from before has them blank.
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#qc-potential-grant"), "500");
  assert.equal(await p.inputValue("#qc-other-claims"), "320");
  assert.equal(await amountOf(p, name), "$300");
  await p.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("taxcmp") || "{}");
    for (const key of ["qcOwnershipYears", "qcPotentialGrant", "qcPrecedingGrant", "qcOtherClaims"]) delete saved[key];
    localStorage.setItem("taxcmp", JSON.stringify(saved));
    history.replaceState(null, "", location.pathname + location.search);
  });
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#qc-potential-grant"), "", "old saves have no Quebec grant inputs");
  assert.equal(await amountOf(p, name), "Incomplete");
  // #232: both amounts and explanatory thresholds follow the selected year.
  await seed(p, { home: "ON", homeValue: 500000, ...senior(70, 35000) });
  await p.selectOption("#tax-year", "2025");
  await type(p, "#property-tax-bill", "4000");
  assert.equal(await amountOf(p, "Ontario senior homeowners' property tax grant"), "$500");
  assert.equal(await amountOf(p, "Ontario energy and property tax credit"), "$1,291");
  await type(p, "#property-tax-bill", "");
  await expectTip(p, "#relief-tip-toronto-prior", "6.9%", "$60,000");
  await p.selectOption("#home", "QC");
  await settle(p);
  await expectTip(p, "#relief-tip-qc-years", "$62,900");
  await p.selectOption("#tax-year", "2026");
  // Leave the page as other steps expect.
  await p.selectOption("#home", "ON");
  await settle(p);
}

/** #225: Atlantic municipal scope, qualified Halifax floors, net accounting and persistence. */
export async function checkAtlanticRelief(p) {
  const ns = "Nova Scotia seniors' property tax rebate (2026)";
  const halifax = "Halifax property tax exemption (2026/27)";
  const stjohns = "St. John's seniors' property tax reduction";
  await seed(p, { home: "NS", homeValue: 300000, people: [{ ord: 35000 }] });
  // At $300,000 the levies are $3,405 in 2026 and $3,345 in 2025. Both select the $1,300 exemption band.
  assert.equal(await amountOf(p, halifax), "$1,300", "ordinary owners get Halifax's broader exemption");
  assert.equal(await amountOf(p, ns), undefined, "no federal election invents no senior eligibility");
  await expectTip(p, "#relief-tip-ns", "2025", "2025/26", "never on the tax bill");
  await expectTip(p, "#relief-tip-halifax", "all adult residents", "$425,000", "$1,130", "$1,100", "Incomplete");
  await p.selectOption("#tax-year", "2025");
  await settle(p);
  assert.equal(await p.locator("#relief-tip-ns").isVisible(), true);
  assert.equal(await amountOf(p, "Halifax property tax exemption (2025/26)"), "$1,040", "80% of $1,300 at $35,000");
  assert.equal(await amountOf(p, ns), undefined);
  await expectTip(p, "#relief-tip-halifax", "2025/26", "No assessment cap");
  await expectTip(p, "#relief-tip-ns", "2024", "2024/25", "65+ during 2024");
  await type(p, "#hv", "800000");
  assert.equal(await amountOf(p, "Halifax property tax exemption (2025/26)"), "$1,120");
  await p.selectOption("#tax-year", "2026");
  await settle(p);
  assert.equal(await amountOf(p, halifax), undefined, "2026 still caps a non-GIS owner's assessment");
  // $115,000 × 0.01135 = $1,305.25. The guide leaves $170 payable and the order leaves $200.
  await type(p, "#hv", "115000");
  assert.equal(await amountOf(p, halifax), "Incomplete");
  await expectTip(p, "#relief-tip-halifax", "Your qualified award: guide $1,135.25, AO10 $1,105.25");
  await noSideScroll(p, "Halifax qualified low bill");
  await type(p, "#hv", "300000");

  // Real positive GIS from the federal calculation; no boolean shortcut.
  await seed(p, {
    home: "NS",
    homeValue: 300000,
    ...senior(70, 0),
    people: [{ ord: 0, oas: true, gis: true }],
  });
  assert.equal(await amountOf(p, halifax), "$1,300");
  assert.equal(await amountOf(p, ns), "$800", "($3,405 − $1,300) / 2 exceeds the cap");
  await type(p, "#hv", "160000");
  assert.equal(await amountOf(p, ns), "$308", "($1,816 − $1,200 preceding exemption) / 2");
  await type(p, "#hv", "300000");
  await p.selectOption("#tax-year", "2025");
  await settle(p);
  assert.equal(await amountOf(p, "Halifax property tax exemption (2025/26)"), "$1,300");
  assert.equal(
    await amountOf(p, "Nova Scotia seniors' property tax rebate (2025)"),
    "$800",
    "($3,345 − $1,300) / 2 exceeds the cap",
  );
  await type(p, "#hv", "160000");
  assert.equal(await amountOf(p, "Nova Scotia seniors' property tax rebate (2025)"), "$342", "($1,784 − $1,100) / 2");
  await type(p, "#hv", "300000");
  await p.selectOption("#tax-year", "2026");
  await settle(p);
  await type(p, "#property-tax-bill", "1830");
  assert.equal(await amountOf(p, halifax), "Default city bill only");
  assert.equal(await amountOf(p, ns), "$800", "custom gross bill has no assumed city exemption");
  await p.selectOption("#property-bill-basis", "net");
  await type(p, "#property-tax-bill", "830");
  const nsApplied = "#relief-applied-halifax-low-income-property-exemption";
  await expectTip(p, "#relief-tip-halifax-applied", "Leave blank", "without subtracting it twice");
  await type(p, nsApplied, "1000");
  assert.equal(await amountOf(p, ns), "$415", "net tax already excludes the municipal exemption once");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#property-bill-basis"), "net");
  assert.equal(await p.inputValue(nsApplied), "1,000");
  assert.equal(await amountOf(p, ns), "$415");
  await noSideScroll(p, "NS net reload");

  await seed(p, {
    home: "NL",
    homeValue: 300000,
    ...senior(70, 0),
    people: [{ ord: 0, oas: true, gis: true }],
  });
  assert.equal(await amountOf(p, stjohns), "$683", "2,730 x 25% = 682.50, rounded only for display");
  await expectTip(
    p,
    "#relief-tip-stjohns",
    "25%",
    "Allowance for the Survivor",
    "Ordinary spousal Allowance",
    "water charge",
  );
  await expectTip(
    p,
    "#relief-tip-survivor",
    "60–64",
    "Ordinary spousal Allowance",
    "federal letter",
    "does not calculate",
    "NS's seniors' rebate",
    "St. John's city reduction",
  );
  await type(p, "#property-tax-bill", "2047.50");
  await p.selectOption("#property-bill-basis", "net");
  const nlApplied = "#relief-applied-stjohns-senior-property-reduction";
  await type(p, nlApplied, "682.50");
  await expectTip(p, "#relief-tip-stjohns-applied", "Leave blank", "without adding a second city award");
  assert.equal(await amountOf(p, stjohns), "Default city bill only");
  await p.evaluate(() => history.replaceState(null, "", location.pathname));
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue(nlApplied), "682.5", "device storage retains reflected reduction");
  assert.equal(await p.inputValue("#property-bill-basis"), "net");
  await noSideScroll(p, "St. John's net reload");
  await p.selectOption("#tax-year", "2025");
  await settle(p);
  assert.equal(await p.locator("#relief-tip-stjohns").isVisible(), true);
  assert.equal(await p.locator("#survivor-allowance").isVisible(), false);
  assert.equal(await amountOf(p, stjohns), "Default city bill only");
  await p.selectOption("#tax-year", "2026");
  await seed(p, { home: "NL", homeValue: 300000, ...senior(60, 0) });
  assert.equal(await amountOf(p, stjohns), undefined, "age 60 without confirmed Survivor Allowance has no reduction");
  await p.check("#survivor-allowance");
  await settle(p);
  assert.equal(await amountOf(p, stjohns), "$683", "confirmed Survivor Allowance enables the age 60 path");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.isChecked("#survivor-allowance"), true);
  assert.equal(await amountOf(p, stjohns), "$683");
  await p.evaluate(() => history.replaceState(null, "", location.pathname));
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.isChecked("#survivor-allowance"), true, "device storage retains Survivor receipt");
  await type(p, "#property-tax-bill", "2730");
  assert.equal(await p.locator("#survivor-allowance").isVisible(), false, "custom bills get no automatic city award");
  assert.equal(await amountOf(p, stjohns), "Default city bill only");

  // #328: the same receipt fact enables NS on custom bills and is retained across province/year changes.
  await seed(p, { home: "NS", homeValue: 300000, propertyTaxBill: 1600, ...senior(62, 0) });
  assert.equal(await p.locator("#survivor-allowance").isVisible(), true);
  assert.equal(await amountOf(p, ns), undefined, "age alone does not attest receipt");
  await p.check("#survivor-allowance");
  await settle(p);
  assert.equal(await amountOf(p, ns), "$800", "confirmed age-62 recipient: 50% of 1,600 = 800");
  await expectTip(
    p,
    "#relief-tip-ns",
    "ordinary spousal Allowance",
    "Allowance for the Survivor",
    "receipt attestation",
  );
  await expectTip(p, "#relief-tip-survivor", "60–64", "federal letter", "from 2021", "from 2019", "add it to income");
  await noSideScroll(p, "NS Survivor receipt and tooltip");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.isChecked("#survivor-allowance"), true, "new URL restores NS receipt");
  assert.equal(await amountOf(p, ns), "$800");
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("taxcmp") || "{}"));
  assert.equal(saved.survivorAllowance, true);
  assert.equal(Object.hasOwn(saved, "stjohnsSurvivorAllowance"), false);
  const hash = await p.evaluate(() => location.hash);
  assert.match(hash, /survivorAllowance=true/);
  assert.doesNotMatch(hash, /stjohnsSurvivorAllowance/);
  await p.selectOption("#tax-year", "2025");
  await settle(p);
  assert.equal(await amountOf(p, "Nova Scotia seniors' property tax rebate (2025)"), "$800");
  await p.selectOption("#home", "NL");
  await settle(p);
  assert.equal(await p.isChecked("#survivor-allowance"), true, "province switch retains the single attestation");
  assert.equal(await amountOf(p, stjohns), "$683");

  // Old local storage and old URL fragments both migrate, then write only the new key.
  await seed(p, { home: "NL", homeValue: 300000, stjohnsSurvivorAllowance: true, ...senior(62, 0) });
  assert.equal(await p.isChecked("#survivor-allowance"), true);
  assert.equal(await amountOf(p, stjohns), "$683", "legacy device save keeps its award");
  const oldLink = new URLSearchParams({
    s: "1",
    year: "2026",
    home: JSON.stringify("NL"),
    homeValue: "300000",
    people: JSON.stringify([{ ord: 0 }]),
    retirement: JSON.stringify([{ birthYear: 1964, birthMonth: 6 }]),
    stjohnsSurvivorAllowance: "true",
    tab: JSON.stringify("home"),
  });
  await p.evaluate(hash => history.replaceState(null, "", `#${hash}`), oldLink.toString());
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.isChecked("#survivor-allowance"), true);
  assert.equal(await amountOf(p, stjohns), "$683", "legacy link keeps its award");
  await p.uncheck("#survivor-allowance");
  await settle(p);
  assert.equal(await amountOf(p, stjohns), undefined);
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.isChecked("#survivor-allowance"), false, "cleared receipt is not revived by the legacy key");
  for (const home of ["NB", "PE"]) {
    await p.selectOption("#home", home);
    await settle(p);
    await expectTip(p, "#relief-tip-none", "Repayable deferrals", "already embedded", "Other municipalities");
    await noSideScroll(p, `${home} no in-scope program`);
  }
  await p.selectOption("#home", "ON");
  await settle(p);
}

/** #310: historical data, required special facts, ledger and persisted controls in every viewport/theme. */
export async function checkHistoricalRelief(p) {
  await seed(p, {
    year: 2019,
    home: "MB",
    homeValue: 300000,
    propertyTaxBill: 4000,
    schoolTax: 750,
    ...senior(60, 0, 2019),
  });
  assert.equal(await amountOf(p, "Education property tax credit"), "$700");
  assert.equal(await amountOf(p, "School tax credit for homeowners aged 55+"), "Incomplete");
  await type(p, "#history-relief-mbEptcAdvance", "700");
  assert.equal(await amountOf(p, "School tax credit for homeowners aged 55+"), "$175");
  await p.reload();
  await settle(p);
  await openHome(p);
  assert.equal(await p.inputValue("#history-relief-mbEptcAdvance"), "700");
  await type(p, "#history-relief-mbEptcAdvance", "0");
  assert.equal(await amountOf(p, "School tax credit for homeowners aged 55+"), "$50");
  await noSideScroll(p, "historical MB advance");
  await seed(p, {
    year: 2019,
    home: "QC",
    homeValue: 300000,
    qcOwnershipYears: 15,
    qcPotentialGrant: 500,
    qcPrecedingGrant: 700,
    ...senior(70, 0, 2019),
  });
  const qc = "Grant for seniors to offset a municipal tax increase";
  assert.equal(await amountOf(p, qc), "Incomplete");
  await type(p, "#history-relief-qcPrecedingRollEnd", "2016");
  assert.equal(await amountOf(p, qc), "$1,000");
  await type(p, "#history-relief-qcPrecedingRollEnd", "2018");
  assert.equal(await amountOf(p, qc), "$1,200");
  await seed(p, { year: 2019, home: "NS", homeValue: 300000, propertyTaxBill: 1600, ...senior(70, 0, 2019) });
  const ns = "Nova Scotia seniors' property tax rebate (2019)";
  assert.equal(await amountOf(p, ns), "Incomplete");
  await p.selectOption("#history-relief-nsJanuaryBenefit", "yes");
  await settle(p);
  assert.equal(await amountOf(p, ns), "$800");
  await expectTip(p, "#relief-tip-ns", "January", "preceding year");
  await seed(p, { year: 2024, home: "ON", homeValue: 300000, ...senior(70, 0, 2024) });
  await p.click('[data-tenure="rent"]');
  await type(p, "#rent", "1200");
  await p.selectOption("#history-relief-torontoCoopEligible", "yes");
  await settle(p);
  assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), "$50");
  await p.reload();
  await settle(p);
  assert.equal(await p.inputValue("#history-relief-torontoCoopEligible"), "yes");
  await noSideScroll(p, "historical Toronto co-operative grant");
  const coopField = p.locator("#history-relief-torontoCoopEligible-field");
  const coopSelector = p.locator("#history-relief-torontoCoopEligible");
  for (const year of [2023, 2019, 2020, 2021, 2022, 2025, 2026]) {
    await p.selectOption("#tax-year", String(year));
    await settle(p);
    assert.equal(await coopField.evaluate(el => el.hidden), true, `${year}: no co-operative program`);
    assert.equal(await coopSelector.isVisible(), false, `${year}: unsupported-year selector is hidden`);
    assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), undefined);
    await noSideScroll(p, `${year}: hidden co-operative field`);
  }
  await p.selectOption("#tax-year", "2024");
  await settle(p);
  assert.equal(await coopSelector.isVisible(), true, "2024: selector returns");
  assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), "$50");
  for (const code of ["BC", "AB", "SK", "MB", "QC", "NB", "NS", "PE", "NL", "YT", "NT", "NU"]) {
    await p.selectOption("#home", code);
    await settle(p);
    assert.equal(await coopField.evaluate(el => el.hidden), true, `${code}: no co-operative program`);
    assert.equal(await coopSelector.isVisible(), false, `${code}: unsupported-province selector is hidden`);
    assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), undefined);
    await noSideScroll(p, `${code}: hidden co-operative field`);
  }
  await p.selectOption("#home", "ON");
  await settle(p);
  assert.equal(await coopSelector.isVisible(), true, "Ontario 2024: selector returns");
  assert.equal(
    await p.inputValue("#history-relief-torontoCoopEligible"),
    "unknown",
    "province changes clear eligibility",
  );
  await p.selectOption("#history-relief-torontoCoopEligible", "yes");
  await settle(p);
  assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), "$50");
  await seed(p, { year: 2024, home: "ON", homeValue: 0, ...senior(62, 0, 2024) });
  await p.click('[data-tenure="rent"]');
  await type(p, "#rent", "1200");
  await p.selectOption("#history-relief-torontoCoopEligible", "yes");
  await settle(p);
  assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), undefined);
  await p.check("#survivor-allowance");
  await settle(p);
  assert.equal(await amountOf(p, "Toronto co-operative housing property tax grant"), "$50");
  await noSideScroll(p, "Toronto co-operative Survivor route");
  await p.selectOption("#tax-year", "2026");
  await settle(p);
}
