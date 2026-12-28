// Run after npm run build: node tests/us/p1218/load-us.mjs [<part of a case name>]
// The page asks for the US script only when the US view opens (#1218). A local server stands in for the published site,
// so each case can hold, refuse or replace that script. The last cases open the folder from disk.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { settle } from "../../e2e/page.mjs";

const only = process.argv[2] ?? "";
const dist = fileURLToPath(new URL("../../../dist/", import.meta.url));
const html = readFileSync(path.join(dist, "index.html"), "utf8");
const [name] = readdirSync(dist).filter(file => /^us-.*\.js$/.test(file));
const script = readFileSync(path.join(dist, name), "utf8");
const { country, year, ...draft } = JSON.parse(readFileSync(new URL("../p3/scenario.json", import.meta.url), "utf8"));
const usLink = household => `#${new URLSearchParams({ s: "1", country, year, draft: JSON.stringify(household) })}`;
const quebec = "#s=1&year=2024&people=%5B%7B%22ord%22%3A28000%7D%5D&home=%22QC%22&dest=%22ON%22&metric=%22usd%22";

/** The page and script of another build, whose name follows its own code. */
const code = `/* another build */${script.slice(0, script.lastIndexOf("var taxcmpUsFile="))}`;
const otherName = `us-${createHash("sha256").update(code).digest("hex").slice(0, 12)}.js`;
const other = { html: html.replaceAll(name, otherName), script: `${code}var taxcmpUsFile="${otherName}";\n` };
/** Pages with a script that they weren't built with. */
const mixed = {
  "another build's script": { html, script: other.script },
  "another build's page": { html: other.html, script },
  "a script with no name": { html, script: script.slice(0, script.lastIndexOf("var taxcmpUsFile=")) },
};

/** What the site does with each request. Every case starts from a site that works. */
const site = {};
function restoreSite() {
  Object.assign(site, { html, asked: [], heads: 0, answer: ok, page: response => response.end(site.html) });
}
const ok = response => response.writeHead(200, { "content-type": "text/javascript" }).end(script);
// The browser itself repeats a request whose connection drops, so an error answer keeps the counts exact.
const fail = response => response.writeHead(503).end();
const gone = response => response.writeHead(404).end();
/** Holds the script until it is let go. */
function hold() {
  let release;
  const held = new Promise(resolve => {
    release = resolve;
  });
  site.answer = async response => {
    await held;
    ok(response);
  };
  return release;
}
const server = createServer((request, response) => {
  if (request.url === "/tax/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return void site.page(response);
  }
  if (!/^\/tax\/us-.*\.js$/.test(request.url)) return void gone(response);
  if (request.method === "HEAD") {
    site.heads++;
    return void response.writeHead(site.answer === gone ? 404 : 200).end();
  }
  site.asked.push(request.url);
  site.answer(response);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = `http://127.0.0.1:${server.address().port}/tax/`;

function tools(page) {
  const toggle = page.locator("#switch-country");
  const status = page.locator("#us-view > [role=status]");
  return {
    page,
    toggle,
    status,
    canada: page.locator("#canada-view"),
    panel: page.locator("#us-view"),
    copy: page.locator("#copy-link"),
    again: page.getByRole("button", { name: "Try again" }),
    reload: page.getByRole("button", { name: "Reload the page" }),
    /** The message for a script that isn't this page's. Nothing of the script may have run beyond loading. */
    async refused(play) {
      const workers = [];
      page.on("worker", worker => workers.push(worker.url()));
      await play();
      await page.getByRole("button", { name: "Reload the page" }).waitFor();
      assert.equal(
        await status.textContent(),
        "This page has been updated since you opened it. Reload the page to open the US view.",
      );
      assert.equal(await page.locator("#us-view > *").count(), 2);
      assert.equal(await page.evaluate(() => window.taxcmpUs), undefined);
      assert.deepEqual(workers, []);
    },
    /** Where the US view starts. */
    top: () => page.locator("#us-view").evaluate(panel => panel.getBoundingClientRect().top + scrollY),
    waiting: () => status.filter({ hasText: "Loading the US view…" }).waitFor(),
    /** The US form with its first totals. */
    async usReady() {
      await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
      assert.equal(await status.count(), 0);
      assert.equal(await page.locator("#us-view").getAttribute("class"), "");
      assert.ok(await page.locator("#copy-link").isEnabled());
    },
    /** What a Canadian visitor sees and shares. */
    async canadian() {
      await page.locator("#canada-view").waitFor({ state: "visible" });
      // The hidden chart uses compact labels until its ResizeObserver measures the visible pane again.
      await page.waitForFunction(() => {
        const results = document.getElementById("results");
        const height = results.offsetHeight;
        return height > 0 && results.style.getPropertyValue("--results-height") === `${height}px`;
      });
      await settle(page);
      return page.evaluate(() => ({
        // biome-ignore lint/performance/useDomNodeTextContent: hidden text must not count
        text: document.body.innerText,
        title: document.title,
        address: location.hash,
        saved: localStorage.getItem("taxcmp"),
        copy: document.getElementById("copy-link").disabled,
      }));
    },
    async fits() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    },
  };
}

const cases = {
  async "a Canadian visit never asks for the US script"({ page, canadian }) {
    await page.goto(address);
    await canadian();
    await page.fill("#income", "91000");
    await page.selectOption("#home", "BC");
    await page.selectOption("#tax-year", "2024");
    for (const view of ["#view-history", "#view-detail", "#view-provinces"]) await page.click(view);
    await canadian();
    await page.reload();
    await canadian();
    await page.evaluate(() => {
      location.hash = "#notes";
    });
    await page.goto("about:blank");
    await page.goto(address + quebec);
    await canadian();
    assert.equal(await page.inputValue("#income"), "28,000");
    assert.equal(await page.locator("#cols > li").count(), 13);
    assert.deepEqual([site.asked, site.heads], [[], 0]);
  },
  async "a US link asks for the script before the rest of the page arrives and skips Canada"({ page, usReady, fits }) {
    // The server keeps everything after the first lines until it has been asked for the script.
    const cut = html.indexOf("<style>");
    let early;
    let inTime = false;
    const asked = new Promise(resolve => {
      early = resolve;
    });
    site.answer = response => {
      early();
      ok(response);
    };
    site.page = async response => {
      response.write(html.slice(0, cut));
      await Promise.race([asked, new Promise(resolve => setTimeout(resolve, 5000))]);
      inTime = site.asked.length === 1;
      response.end(html.slice(cut));
    };
    await page.goto(address + usLink(draft));
    await usReady();
    assert.ok(inTime, "the script was asked for too late");
    assert.equal(await page.inputValue("#us-home"), "US-TX");
    assert.equal(await page.title(), "US Tax Compare 2026");
    assert.deepEqual(site.asked, [`/tax/${name}`]);
    assert.equal(await page.locator("#cols > li").count(), 0, "Canada was calculated");
    await fits();
  },
  async "the first switch shows a loading line in place, and Canada comes back unchanged"(t) {
    const { page, toggle, canadian, waiting, usReady, copy, fits, panel, canada } = t;
    await page.goto(address + quebec);
    const before = await canadian();
    const release = hold();
    await toggle.click();
    await waiting();
    assert.equal(await toggle.textContent(), "Canada view");
    assert.ok(!(await canada.isVisible()));
    assert.ok(await copy.isDisabled());
    await fits();
    // The browser ignores moves within half a second of a click.
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      window.moved = 0;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.moved += entry.value;
      }).observe({ type: "layout-shift" });
    });
    const top = (await panel.boundingBox()).y;
    release();
    await usReady();
    assert.equal((await panel.boundingBox()).y, top);
    assert.ok((await page.evaluate(() => window.moved)) < 0.01, "the page jumped");
    assert.match(page.url(), /country=US/);
    await toggle.click();
    assert.deepEqual(await canadian(), before);
    await toggle.click();
    await usReady();
    assert.equal(site.asked.length, 1);
  },
  async "going back while it loads stays in Canada, and the next switch uses what arrived"(t) {
    const { page, toggle, canadian, waiting, usReady, canada } = t;
    await page.goto(address + quebec);
    const before = await canadian();
    const release = hold();
    await toggle.click();
    await waiting();
    await toggle.click();
    assert.deepEqual(await canadian(), before);
    // Register before releasing the response so even a fast script load is observed.
    await page.evaluate(() => {
      const script = [...document.scripts].find(element => element.src.endsWith(".js"));
      script.addEventListener(
        "load",
        () => {
          window.usLoaded = true;
        },
        { once: true },
      );
    });
    release();
    await page.waitForFunction(() => window.taxcmpUs && window.usLoaded);
    // Give the cancelled visit time to overwrite Canada after the script loads.
    await page.waitForTimeout(200);
    assert.deepEqual(await canadian(), before);
    assert.ok(await canada.isVisible());
    site.answer = fail;
    await toggle.click();
    await usReady();
    assert.equal(site.asked.length, 1);
  },
  async "a US link that is left while it loads still opens its household later"(t) {
    const { page, toggle, canadian, waiting, usReady } = t;
    const release = hold();
    // The script holds back the load event.
    await page.goto(address + usLink(draft), { waitUntil: "commit" });
    await waiting();
    await toggle.click();
    assert.equal((await canadian()).address, "#s=1&year=2026");
    await toggle.click();
    await waiting();
    release();
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-TX");
    assert.equal(site.asked.length, 1);
  },
  async "a failed load says so, and Try again works"({
    page,
    toggle,
    status,
    again,
    canadian,
    waiting,
    usReady,
    fits,
  }) {
    await page.goto(address);
    await canadian();
    site.answer = fail;
    await toggle.click();
    await again.waitFor();
    assert.equal(
      await status.textContent(),
      "The US view didn't load. Check your connection and try again. If that doesn't help, reload the page.",
    );
    await fits();
    // Each try is a new request. This one fails too, and the next is held.
    await again.click();
    await again.waitFor();
    assert.equal(site.asked.length, 2);
    const release = hold();
    await again.focus();
    await page.keyboard.press("Enter");
    await waiting();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-view");
    release();
    await usReady();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-view");
    await page.locator("#us-wages-1").focus();
    assert.equal(await page.locator("#us-view").getAttribute("tabindex"), null);
    assert.equal(site.asked.length, 3);
  },
  async "a failure after going back shows nothing, and a US link that fails can be tried again"(t) {
    const { page, toggle, again, status, canadian, waiting, usReady, copy } = t;
    let answer;
    site.answer = response => {
      answer = () => fail(response);
    };
    await page.goto(address + usLink(draft), { waitUntil: "commit" });
    await waiting();
    await toggle.click();
    await canadian();
    answer();
    await page.waitForFunction(() => !document.getElementById("us-script"));
    assert.ok(!(await status.isVisible()));
    assert.ok(await copy.isEnabled());
    // Two switches can wait for the same request. Only the last one reports it.
    await toggle.click();
    await waiting();
    await toggle.click();
    await canadian();
    await toggle.click();
    await waiting();
    answer();
    await again.waitFor();
    assert.equal(await again.count(), 1);
    site.answer = ok;
    await again.click();
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-TX");
  },
  async "a page that isn't ours in the script's place can be tried again"({
    page,
    errors,
    toggle,
    again,
    usReady,
    canadian,
  }) {
    await page.goto(address);
    await canadian();
    site.answer = response => response.writeHead(200, { "content-type": "text/javascript" }).end("<!doctype html>");
    await toggle.click();
    await again.waitFor();
    assert.equal(errors.splice(0).length, 1, "the browser reports the bad script");
    site.answer = ok;
    await again.click();
    await usReady();
  },
  async "a tab left open across a new version says to reload"(t) {
    const { page, toggle, status, again, reload, canadian, usReady, fits } = t;
    site.html = html.replaceAll(name, "us-000000000000.js");
    site.answer = gone;
    await page.goto(address + quebec);
    const before = await canadian();
    await toggle.click();
    await reload.waitFor();
    assert.equal(
      await status.textContent(),
      "This page has been updated since you opened it. Reload the page to open the US view.",
    );
    assert.equal(await again.count(), 0);
    assert.deepEqual(site.asked, ["/tax/us-000000000000.js"]);
    await fits();
    site.html = html;
    site.answer = ok;
    await Promise.all([page.waitForEvent("load"), reload.click()]);
    assert.deepEqual(await canadian(), before);
    await toggle.click();
    await usReady();
    assert.equal(site.asked.at(-1), `/tax/${name}`);
  },
  async "a script from another build is refused until the page is reloaded"(t) {
    const { page, toggle, reload, canadian, usReady, refused } = t;
    for (const [what, build] of Object.entries(mixed)) {
      site.html = build.html;
      site.answer = response => response.writeHead(200, { "content-type": "text/javascript" }).end(build.script);
      await page.goto("about:blank");
      await page.goto(address + quebec);
      await canadian();
      await refused(() => toggle.click());
      // A switch back and forth asks again, and the answer is still no.
      await toggle.click();
      await canadian();
      await toggle.click();
      await reload.waitFor();
      await page.goto("about:blank");
      await refused(() => page.goto(address + usLink(draft)));
      site.html = html;
      site.answer = ok;
      await Promise.all([page.waitForEvent("load"), reload.click()]);
      await usReady();
      assert.equal(await page.inputValue("#us-home"), "US-TX", what);
    }
  },
  async "Back and Forward around a switch keep the newer Canadian household and the US one"(t) {
    const { page, toggle, canadian, waiting, usReady } = t;
    const income = amount => quebec.replace("28000", amount);
    /** Runs what opens another history entry, and waits for the reload that follows. */
    const travel = go => Promise.all([page.waitForEvent("load"), go()]);
    const saves = () =>
      page.evaluate(() => [
        JSON.parse(localStorage.getItem("taxcmp")).people[0].ord,
        JSON.parse(localStorage.getItem("taxcmp-us")).scenario.filingUnit.adults[0].grossAnnualWages,
      ]);
    const canada = async amount => {
      await canadian();
      assert.equal((await page.inputValue("#income")).replace(",", ""), amount);
      assert.deepEqual(await saves(), [Number(amount), 82346]);
    };
    const us = async () => {
      await usReady();
      assert.equal(await page.inputValue("#us-wages-1"), "82,346");
      assert.equal((await saves())[1], 82346);
    };
    await page.goto(address + usLink(draft));
    await usReady();
    await page.fill("#us-wages-1", "82346");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.hash.includes("82346"));
    for (const finished of [false, true]) {
      await page.goto("about:blank");
      await page.goto(address + income("87123"));
      await canada("87123");
      const release = finished ? undefined : hold();
      await toggle.click();
      if (finished) await us();
      else await waiting();
      await travel(() =>
        page.evaluate(hash => {
          location.hash = hash;
        }, income("76543")),
      );
      await canada("76543");
      await page.fill("#income", "69421");
      await canada("69421");
      release?.();
      site.answer = ok;
      await travel(() => page.goBack());
      if (finished) {
        // The finished switch put the US household in the address, so nothing older can replace the Canadian save.
        await us();
        await toggle.click();
        await canada("69421");
        await toggle.click();
        await us();
      } else {
        // The address still has the first Canadian link, so that link opens, as Back between two Canadian links does.
        await canada("87123");
        await toggle.click();
        await us();
        await toggle.click();
        await canada("87123");
      }
      await travel(() => page.goForward());
      await canada("69421");
      await toggle.click();
      await us();
      await toggle.click();
      await canada("69421");
    }
  },
  async "a switch puts away the link to copy, and the page doesn't jump"(t) {
    const { page, toggle, again, copy, canadian, waiting, usReady, top } = t;
    await page.addInitScript(() => {
      const writeText = () =>
        new Promise((resolve, reject) => {
          window.clipboard = { resolve, reject };
        });
      Object.defineProperty(navigator, "clipboard", { value: { writeText } });
    });
    const shared = () =>
      page.evaluate(() => [
        document.getElementById("share-fallback").hidden,
        document.getElementById("share-status").textContent,
      ]);
    const answer = how => page.evaluate(name => window.clipboard[name](), how);
    const none = [true, ""];
    await page.goto(address + quebec.replace("28000", "87123"));
    await canadian();
    await copy.click();
    await answer("reject");
    assert.deepEqual(await shared(), [false, "Select and copy the link"]);
    assert.match(await page.inputValue("#share-url"), /87123/);
    site.answer = fail;
    await toggle.click();
    assert.deepEqual(await shared(), none);
    await again.waitFor();
    const start = await top();
    const release = hold();
    await again.click();
    await waiting();
    assert.equal(await top(), start);
    release();
    await usReady();
    assert.equal(await top(), start);
    // The browser answers after the switch, in each direction and after a switch there and back.
    for (const how of ["reject", "resolve"]) {
      await copy.click();
      await toggle.click();
      await answer(how);
      assert.deepEqual(await shared(), none);
      await canadian();
      await copy.click();
      await toggle.click();
      await toggle.click();
      await answer(how);
      assert.deepEqual(await shared(), none);
      await canadian();
      await toggle.click();
      await usReady();
    }
    await copy.click();
    await answer("resolve");
    assert.deepEqual(await shared(), [true, "Link copied"]);
  },
  async "nothing the US script does to its Canadian data changes Canada"({ page, toggle, canadian, usReady }) {
    // Stands between the page and the US script to keep what the page hands over.
    await page.addInitScript(() => {
      let open;
      Object.defineProperty(window, "taxcmpUs", {
        get: () =>
          open &&
          ((panel, shell, link) => {
            window.shell = shell;
            return open(panel, shell, link);
          }),
        set: value => {
          open = value;
        },
      });
    });
    const edited = async () => {
      await page.fill("#income", "91000");
      return (await canadian()).text;
    };
    await page.goto(address + quebec);
    await canadian();
    const expected = await edited();
    await page.fill("#income", "28000");
    await canadian();
    await toggle.click();
    await usReady();
    await page.evaluate(() => {
      const year = window.shell.canadaYear(2024);
      year.federal.brackets[0][1] = 0;
      year.provinces.length = 1;
    });
    await toggle.click();
    await canadian();
    assert.equal(await edited(), expected);
  },
  async "reloading and copying in the US view keep the household"({ page, toggle, canadian, usReady }) {
    await page.goto(address);
    await canadian();
    await toggle.click();
    await usReady();
    await page.selectOption("#us-home", "US-NY");
    await page.fill("#us-wages-1", "82000");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.hash.includes("82000"));
    const link = page.url();
    await page.reload();
    await usReady();
    assert.equal(page.url(), link);
    assert.equal(await page.inputValue("#us-wages-1"), "82,000");
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    await page.click("#copy-link");
    assert.equal(await page.inputValue("#share-url"), link);
    // The device save opens the same household without a link.
    await page.goto("about:blank");
    await page.goto(address);
    await canadian();
    await toggle.click();
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-NY");
    assert.equal(await page.inputValue("#us-wages-1"), "82,000");
  },
  async "older and unreadable links open what they always did"({ page, canadian, usReady, waiting, toggle }) {
    await page.addInitScript(() => {
      if (location.protocol === "http:")
        localStorage.setItem("taxcmp", JSON.stringify({ v: 3, year: 2026, home: "AB", people: [{ ord: 99999 }] }));
    });
    await page.goto(`${address}#s=1&country=US&year=2026`);
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-CA");
    const clean = "#s=1&year=2026";
    for (const hash of [
      "#s=1&country=US&year=2025",
      "#s=9&country=US&year=2026",
      "#s=1&country=US&year=2026&draft=%7Bbad",
      "#s=1&country=US&year=2026&draft=null",
      "#s=1&country=US&year=2026&draft=%5B%5D",
      "#s=1&country=US&year=2026&draft=%7B%22year%22%3A2026%7D",
      "#s=1&country=US&year=2026&draft=%7B%7D&draft=%7B%7D",
      "#s=1&country=US&year=2026&year=2026",
      "#s=1&country=US&country=US&year=2026",
      "#s=1&s=1&country=US&year=2026",
      `#s=1&country=US&year=2026&draft=${encodeURIComponent(JSON.stringify({ a: "a".repeat(50_000) }))}`,
      // Only the US script can refuse this one.
      usLink({ ...draft, household: { annualTaxableSpending: -1 } }),
    ]) {
      await page.goto("about:blank");
      site.asked = [];
      await page.goto(address + hash);
      const { address: opened } = await canadian();
      assert.equal(opened, clean, hash);
      assert.equal(site.asked.length > 0, hash.includes("annualTaxableSpending"), hash);
      assert.equal(await page.inputValue("#home"), "ON");
      assert.equal(await page.inputValue("#income"), "75,000");
    }
    // After a visit to Canada there is nothing to replace: the device's US household opens instead.
    const release = hold();
    await page.goto("about:blank");
    await page.goto(address + usLink({ ...draft, household: { annualTaxableSpending: -1 } }), { waitUntil: "commit" });
    await waiting();
    await toggle.click();
    await canadian();
    assert.equal(await page.inputValue("#home"), "AB");
    await toggle.click();
    release();
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-CA");
  },
};

async function stateTotals(view, household) {
  await tools(view).usReady();
  assert.equal(await view.inputValue("#us-home"), household.home);
  assert.equal(
    Number((await view.inputValue("#us-wages-1")).replaceAll(",", "")),
    household.filingUnit.adults[0].grossAnnualWages,
  );
  const amounts = await view
    .locator("#us-amounts [data-state]")
    .evaluateAll(rows => Object.fromEntries(rows.map(row => [row.dataset.state, row.querySelector("b").textContent])));
  const dc = amounts["US-DC"];
  delete amounts["US-DC"];
  assert.equal(Object.keys(amounts).length, 50);
  for (const [state, amount] of Object.entries(amounts))
    assert.match(amount, /^−?\$[\d,]+$/, `Missing ${state} total over ${new URL(view.url()).protocol}`);
  assert.equal(dc, "No total");
  return amounts;
}

async function checkDamage(open, errors) {
  const [, encoded] = script.match(/["'](H4sI[A-Za-z0-9+/]+={0,2})["']/);
  const bytes = Buffer.from(encoded, "base64");
  const cut = bytes.subarray(0, -1).toString("base64");
  // Flip a CRC byte. The payload itself still expands to valid JSON.
  bytes[bytes.length - 8] ^= 1;
  for (const damaged of [cut, bytes.toString("base64")]) {
    const view = await open(script.replace(encoded, damaged));
    await view.locator("#us-chart-status").filter({ hasText: "These taxes couldn’t be worked out" }).waitFor();
    assert.equal(await view.locator("#us-results[data-busy]").count(), 0);
    assert.deepEqual(await view.locator("#us-home-total,#us-away-total").allTextContents(), ["—", "—"]);
  }

  // Cutting the script itself prevents even the worker from starting.
  assert.deepEqual(errors, []);
  const view = await open(script.slice(0, script.indexOf(encoded) + 100));
  await view.getByRole("button", { name: "Try again" }).waitFor();
  assert.match(await tools(view).status.textContent(), /The US view didn't load/);
  assert.equal(errors.splice(0).length, 1, "the browser reports the truncated script");
}

// Fulfil requests locally while Chromium applies the real origin and sandbox rules.
async function packedOrigins({ page, errors }) {
  let source = script;
  const frame = `<iframe sandbox="allow-scripts" src="/tax/${usLink(draft)}"></iframe>`;
  await page.route("**/*", route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === `/tax/${name}`) return route.fulfill({ contentType: "text/javascript", body: source });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: pathname === "/embed" ? frame : html });
  });
  await page.goto(`http://tax.test/tax/${usLink(draft)}`);
  assert.equal(await page.evaluate(() => isSecureContext), false);
  const totals = await stateTotals(page, draft);

  async function openSandbox(code) {
    source = code;
    await page.goto("https://tax.test/embed");
    const view = page.frames()[1];
    assert.equal(await view.evaluate(() => self.origin), "null");
    return view;
  }
  assert.deepEqual(await stateTotals(await openSandbox(script), draft), totals);
  await checkDamage(openSandbox, errors);
}

/** The folder as someone would download it, opened by double-clicking index.html. */
const folderCases = {
  // Set US_BASE_DIST to a separate build of main to compare all 150 displayed amounts across builds.
  async "three offline households show the same totals in all 50 states"({ page }, folder) {
    const [owner, family] = JSON.parse(readFileSync(new URL("../p8b/households.json", import.meta.url), "utf8"));
    async function totals(directory, household) {
      await page.goto("about:blank");
      await page.goto(pathToFileURL(path.join(directory, "index.html")).href + usLink(household));
      return stateTotals(page, household);
    }
    for (const { country, year, ...household } of [draft, owner.scenario, family.scenario]) {
      const actual = await totals(folder, household);
      if (process.env.US_BASE_DIST) assert.deepEqual(actual, await totals(process.env.US_BASE_DIST, household));
    }
  },
  async "a damaged US year or script shows an error offline"({ page, errors }, folder) {
    await checkDamage(async damaged => {
      writeFileSync(path.join(folder, name), damaged);
      await page.goto("about:blank");
      await page.goto(pathToFileURL(path.join(folder, "index.html")).href + usLink(draft));
      return page;
    }, errors);
  },
  async "a folder opened from disk works offline"({ page, toggle, canadian, usReady }, folder) {
    const file = pathToFileURL(path.join(folder, "index.html")).href;
    await page.goto(file + quebec);
    const before = await canadian();
    await toggle.click();
    await usReady();
    await page.click('[data-view="pair"]');
    await page.locator('#us-pair[data-state="complete"], #us-pair[data-state="incomplete"]').waitFor();
    await toggle.click();
    assert.deepEqual(await canadian(), before);
    await page.goto("about:blank");
    await page.goto(file + usLink(draft));
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-TX");
  },
  async "a script from another build is refused offline too"({ page, toggle, canadian, refused }, folder) {
    for (const build of Object.values(mixed)) {
      writeFileSync(path.join(folder, "index.html"), build.html);
      writeFileSync(path.join(folder, name), build.script);
      writeFileSync(path.join(folder, otherName), build.script);
      const file = pathToFileURL(path.join(folder, "index.html")).href;
      await page.goto("about:blank");
      await page.goto(file + quebec);
      await canadian();
      await refused(() => toggle.click());
      await page.goto("about:blank");
      await refused(() => page.goto(file + usLink(draft)));
    }
  },
  async "a page moved without its script names the missing file"(
    { page, toggle, status, again, canadian, usReady },
    folder,
  ) {
    const file = path.join(folder, name);
    renameSync(file, `${file}.moved`);
    await page.goto(pathToFileURL(path.join(folder, "index.html")).href);
    await canadian();
    await toggle.click();
    await again.waitFor();
    assert.equal(
      await status.textContent(),
      `The US view didn't load. Keep ${name} in the same folder as this page, then try again.`,
    );
    renameSync(`${file}.moved`, file);
    await again.click();
    await usReady();
  },
};

const failed = [];
let ran = 0;
const browser = await chromium.launch();
async function run(label, options, play) {
  const context = await browser.newContext({ ...options, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(20_000);
    ran++;
    await play({ ...tools(page), errors });
    assert.deepEqual(errors, []);
  } catch (error) {
    failed.push(`${label}: ${error.stack}`);
  } finally {
    await context.close();
  }
}
try {
  const origins = "offline pack over plain HTTP and inside a sandboxed HTTPS artifact";
  if (origins.includes(only)) await run(origins, { viewport: { width: 375, height: 850 } }, packedOrigins);
  for (const width of [375, 1280])
    for (const [title, play] of Object.entries(cases)) {
      if (!title.includes(only)) continue;
      restoreSite();
      await run(`${title} (${width} px)`, { viewport: { width, height: 850 } }, play);
    }
  for (const width of [375, 1280])
    for (const [title, play] of Object.entries(folderCases)) {
      if (!title.includes(only)) continue;
      const folder = mkdtempSync(path.join(tmpdir(), "tax compare "));
      try {
        cpSync(dist, folder, { recursive: true });
        await run(`${title} (${width} px)`, { viewport: { width, height: 850 }, offline: true }, t => play(t, folder));
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
if (failed.length) {
  console.error(`${failed.length} of ${ran} failed\n\n${failed.join("\n\n")}`);
  process.exitCode = 1;
} else console.log(`${ran} runs passed: the US script loads only for the US view, at 375 and 1280 px.`);
