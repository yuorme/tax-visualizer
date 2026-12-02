// Watch the current repository's open PRs until they change or the time limit expires.
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

const labelNames = pr => pr.labels.map(label => label.name).sort();

/** @typedef {{ number: number, isDraft: boolean, labels: { name: string }[] }} OpenPr */

/** @param {OpenPr[]} before @param {OpenPr[]} after */
export function diffSnapshots(before, after) {
  const current = new Map(after.map(pr => [pr.number, pr]));
  const left = before.filter(pr => !current.has(pr.number)).map(pr => pr.number);
  const changed =
    before.length !== after.length ||
    before.some(pr => {
      const next = current.get(pr.number);
      return (
        !next || pr.isDraft !== next.isDraft || JSON.stringify(labelNames(pr)) !== JSON.stringify(labelNames(next))
      );
    });
  return { changed, left };
}

function printChanges(departures, open) {
  for (const pr of departures) {
    console.log(`PR #${pr.number} ${pr.state} — ${pr.title} [labels: ${labelNames(pr).join(", ") || "none"}]`);
  }
  console.log("Open PRs now:");
  if (open.length === 0) console.log("  (none)");
  for (const pr of open) {
    console.log(`  #${pr.number} ${pr.isDraft ? "DRAFT" : "OPEN"} [labels: ${labelNames(pr).join(", ") || "none"}]`);
  }
}

async function main() {
  const { values } = parseArgs({
    options: { interval: { type: "string", default: "60" }, hours: { type: "string", default: "8" } },
  });
  const interval = Number(values.interval) * 1000;
  const duration = Number(values.hours) * 3_600_000;
  if (!Number.isFinite(interval) || interval <= 0 || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("--interval (seconds) and --hours must be positive numbers");
  }

  const deadline = performance.now() + duration;
  const remaining = () => deadline - performance.now();
  const gh = (...args) => {
    const timeout = Math.ceil(Math.min(remaining(), 30_000));
    if (timeout <= 0) throw new Error("PR watcher timed out");
    return JSON.parse(execFileSync("gh", args, { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"] }));
  };
  const listOpen = limit =>
    gh("pr", "list", "--state", "open", "--limit", String(limit), "--json", "number,isDraft,labels");

  let before;
  while (remaining() > 0) {
    try {
      let limit = 100;
      let open = listOpen(limit);
      while (open.length === limit) {
        limit *= 2;
        open = listOpen(limit);
      }
      if (before === undefined) before = open;
      const { changed, left } = diffSnapshots(before, open);
      if (changed) {
        const departures = left.map(number => gh("pr", "view", String(number), "--json", "number,state,title,labels"));
        printChanges(departures, open);
        return;
      }
    } catch (error) {
      if (remaining() > 0) console.error(`Skipping PR poll — ${error.message}`);
    }

    const delay = Math.min(interval, remaining(), 2 ** 31 - 1);
    if (delay > 0) await setTimeout(delay);
  }
  throw new Error(`PR watcher timed out after ${values.hours} hours`);
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
