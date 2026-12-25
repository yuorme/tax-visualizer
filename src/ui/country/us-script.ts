// Loads the US form and calculator, which are a second file so that Canadian visitors never download them. A plain
// script element also works when the page is opened from a folder, where fetch and modules don't.
import script from "virtual:us/script";
import type { openUs } from "../../us/ui/page.ts";

declare global {
  /** Set by the US script when it runs. */
  var taxcmpUs: typeof openUs | undefined;
}

export const usYear = script.year;
export const usFile = script.file;

/** A newer version of the page has replaced this one's script, so only a reload can open the US view. */
export class ReplacedError extends Error {}

let loading: Promise<typeof openUs> | undefined;

/** Resolves with the US view. Every call shares one download, and a call after a failure starts another. */
export function loadUs() {
  loading ??= load().catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

async function load() {
  // The top of the page has already asked for it when a US link was opened.
  const asked = document.querySelector<HTMLScriptElement>("script#us-script");
  const element = asked ?? document.createElement("script");
  if (!element.dataset.done)
    await new Promise<void>(resolve => {
      for (const event of ["load", "error"]) element.addEventListener(event, () => resolve(), { once: true });
      if (asked) return;
      element.src = usFile;
      document.head.append(element);
    });
  if (globalThis.taxcmpUs) return globalThis.taxcmpUs;
  element.remove();
  throw (await replaced()) ? new ReplacedError("The US script was replaced") : new Error("The US script didn't load");
}

/** Script elements don't say why they failed. A server that no longer has the file has a newer page. */
async function replaced() {
  if (!/^https?:$/.test(location.protocol)) return false;
  try {
    const { status } = await fetch(usFile, { method: "HEAD", cache: "no-store" });
    return status === 404 || status === 410;
  } catch {
    return false;
  }
}
