// Watch for changes to previously seen open PRs until the time limit expires.
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

type OpenPr = { number: number; isDraft: boolean; labels: { name: string }[] };
type Departure = Pick<OpenPr, "number" | "labels"> & { state: "OPEN" | "CLOSED" | "MERGED"; title: string };

const labelNames = (pr: Pick<OpenPr, "labels">) => pr.labels.map(label => label.name).sort();

export function diffSnapshots(before: OpenPr[], after: OpenPr[]) {
  const current = new Map(after.map(pr => [pr.number, pr]));
  const left = before.filter(pr => !current.has(pr.number)).map(pr => pr.number);
  const changed = before.some(pr => {
    const next = current.get(pr.number);
    return !next || pr.isDraft !== next.isDraft || JSON.stringify(labelNames(pr)) !== JSON.stringify(labelNames(next));
  });
  return { changed, left };
}

export function confirmDepartures(departures: Pick<Departure, "number" | "state">[]) {
  const stillOpen = departures.find(pr => pr.state === "OPEN");
  if (stillOpen) throw new Error(`PR #${stillOpen.number} is still open`);
}

function printChanges(departures: Departure[], open: OpenPr[]) {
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
  const gh = <T>(...args: string[]): T => {
    const timeout = Math.ceil(Math.min(remaining(), 30_000));
    if (timeout <= 0) throw new Error("PR watcher timed out");
    return JSON.parse(execFileSync("gh", args, { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"] }));
  };
  const listOpen = (limit: number) =>
    gh<OpenPr[]>("pr", "list", "--state", "open", "--limit", String(limit), "--json", "number,isDraft,labels");

  let before: OpenPr[] = [];
  while (remaining() > 0) {
    try {
      let limit = 100;
      let open = listOpen(limit);
      while (open.length === limit) {
        limit *= 2;
        open = listOpen(limit);
      }
      const { changed, left } = diffSnapshots(before, open);
      if (changed) {
        const departures = left.map(number =>
          gh<Departure>("pr", "view", String(number), "--json", "number,state,title,labels"),
        );
        confirmDepartures(departures);
        printChanges(departures, open);
        return;
      }
      before = open;
    } catch (error) {
      if (remaining() > 0) console.error("Skipping PR poll —", error instanceof Error ? error.message : error);
    }

    const delay = Math.min(interval, remaining(), 2 ** 31 - 1);
    if (delay > 0) await setTimeout(delay);
  }
  throw new Error(`PR watcher timed out after ${values.hours} hours`);
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
