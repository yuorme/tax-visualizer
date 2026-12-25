// The US script, which index.html loads when the US view opens. Its calculator is a worker that runs this same file,
// so the schema library, the contracts and the engine are in it once.
import { openUs } from "./page.ts";
import { serveUs } from "./wages/worker.ts";

if (typeof document === "undefined") serveUs();
else globalThis.taxcmpUs = openUs;
