import { setTimeout as sleep } from "node:timers/promises";
import { claudeRefreshResult, claudeRefreshState, displayWindow, printLimits } from "./limits.mjs";

const threshold = Number(process.argv[2] ?? 95);
if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
  console.error("Expected a threshold between 0 and 100.");
  process.exitCode = 1;
} else {
  const window = claudeRefreshResult(claudeRefreshState()).five_hour;
  if (!window || window.resets_at === null) {
    console.log(`Claude five-hour: ${displayWindow(window)}`);
  } else if (window.used_percentage >= threshold && window.resets_at * 1000 > Date.now()) {
    await sleep((window.resets_at + 60) * 1000 - Date.now());
    await printLimits();
  }
}
