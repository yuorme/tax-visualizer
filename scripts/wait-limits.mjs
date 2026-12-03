import { setTimeout as sleep } from "node:timers/promises";
import { claudeLimits, printLimits } from "./limits.mjs";

const threshold = Number(process.argv[2] ?? 85);
if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
  console.error("Expected a threshold between 0 and 100.");
  process.exitCode = 1;
} else {
  const window = claudeLimits().five_hour;
  if (!window) {
    console.log("Claude five-hour: unknown");
  } else if (window.used_percentage >= threshold && window.resets_at * 1000 > Date.now()) {
    await sleep((window.resets_at + 60) * 1000 - Date.now());
    await printLimits();
  }
}
