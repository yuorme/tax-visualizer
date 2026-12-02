// Touch-opened tooltips and late scroll events (#186): a scroll event that arrives after the tap, with nothing
// moved, leaves the tip open; a real page scroll dismisses it, even when the trigger is pinned in place.
import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { openTopic } from "./topics.mjs";

const DESKTOP = 860; // below this width the chart is pinned above the editor (styles.css, app.ts)

/** Taps the centre of an element with an emulated touchscreen. */
export async function tap(session, locator) {
  const box = await locator.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const tipOpen = p => p.locator("#tip").isVisible();

export const TOOLTIP_TOUCH_STEPS = [
  [
    "tooltips: a pinned chart code's tapped tip survives a late scroll event and closes on a page scroll",
    async p => {
      if (p.viewportSize().width >= DESKTOP) return;
      await p.click("#view-provinces");
      await openTopic(p, "driving", "advanced");
      await p.evaluate(() => scrollTo(0, 360));
      await settle(p);
      assert.equal(await p.evaluate(() => scrollY), 360, "the page is long enough to scroll under the chart");
      const code = p.locator("#col-ON button.code");
      const pinned = await code.boundingBox();
      const session = await p.context().newCDPSession(p);
      try {
        await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
        await tap(session, code);
        assert.equal(await tipOpen(p), true, "tapping a chart code opens its tip");
        assert.match(await p.textContent("#tip"), /net tax · /);
        // A scroll event delivered after the tap, for a scroll that had already finished.
        await p.evaluate(() => document.dispatchEvent(new Event("scroll")));
        assert.equal(await tipOpen(p), true, "a late scroll event with nothing moved keeps the tip open");
        await p.evaluate(() => scrollBy(0, 57));
        await p.waitForFunction(() => document.getElementById("tip").hidden, undefined, { timeout: 2000 });
        assert.equal(await p.evaluate(() => scrollY), 417, "the page scrolled");
        assert.deepEqual(await code.boundingBox(), pinned, "the chart code stayed pinned while the page scrolled");
        await tap(session, code);
        assert.equal(await tipOpen(p), true, "the tip reopens after a scroll");
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 2, y: 2 }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        assert.equal(await tipOpen(p), false, "a tap elsewhere closes it");
      } finally {
        await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
        await session.detach();
      }
      await p.evaluate(() => {
        document.activeElement.blur();
        scrollTo(0, 0);
      });
      await settle(p);
    },
  ],
];
