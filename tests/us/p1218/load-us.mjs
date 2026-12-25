// Run after npm run build: node tests/us/p1218/load-us.mjs [<part of a case name>]
// The page asks for the US script only when the US view opens (#1218). A local server stands in for the published site,
// so each case can hold, refuse or replace that script. The last cases open the folder from disk.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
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
    waiting: () => status.filter({ hasText: "Loading the US view…" }).waitFor(),
    /** The US form with its first totals. */
    async usReady() {
      await page.locator("#us-estimate .us-total").waitFor();
      assert.equal(await status.count(), 0);
      assert.equal(await page.locator("#us-view").getAttribute("class"), "");
      assert.ok(await page.locator("#copy-link").isEnabled());
    },
    /** What a Canadian visitor sees and shares. */
    async canadian() {
      await page.locator("#canada-view").waitFor({ state: "visible" });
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
  async "a Canadian visit never asks for the US script"({ page, canadian, canada }) {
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
    assert.ok(await canada.isVisible());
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
    const jobs = await page.evaluate(() => window.jobs);
    assert.ok(jobs.includes("US"));
    assert.ok(!jobs.includes("CA"), "Canada was calculated");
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
    release();
    await page.waitForFunction(() => window.taxcmpUs);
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
    const { page, toggle, status, again, canadian, usReady, fits } = t;
    site.html = html.replaceAll(name, "us-000000000000.js");
    site.answer = gone;
    await page.goto(address + quebec);
    const before = await canadian();
    await toggle.click();
    const reload = page.getByRole("button", { name: "Reload the page" });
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
      // Only the US script can refuse this one.
      usLink({ ...draft, household: { annualTaxableSpending: -1 } }),
    ]) {
      await page.goto("about:blank");
      await page.goto(address + hash);
      const { address: opened } = await canadian();
      assert.equal(opened, clean, hash);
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

/** The folder as someone would download it, opened by double-clicking index.html. */
const folderCases = {
  async "a folder opened from disk works offline"({ page, toggle, canadian, usReady }, folder) {
    const file = pathToFileURL(path.join(folder, "index.html")).href;
    await page.goto(file + quebec);
    const before = await canadian();
    await toggle.click();
    await usReady();
    await page.locator('#us-pair[data-state="complete"], #us-pair[data-state="incomplete"]').waitFor();
    await toggle.click();
    assert.deepEqual(await canadian(), before);
    await page.goto("about:blank");
    await page.goto(file + usLink(draft));
    await usReady();
    assert.equal(await page.inputValue("#us-home"), "US-TX");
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
    await context.addInitScript(() => {
      // Which country each calculation is for. Canada's jobs have a kind.
      window.jobs = [];
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...rest) {
        window.jobs.push(message.job?.kind ? "CA" : "US");
        return send.call(this, message, ...rest);
      };
    });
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
