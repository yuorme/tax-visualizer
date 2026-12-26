import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const requestPattern = /^(\d+)\.([0-9a-f]{32})\.req$/;

export function assertPrivateDir(dir: string, label: string) {
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700) throw new Error(`${label} is not private`);
  if (process.getuid && stat.uid !== process.getuid()) throw new Error(`${label} belongs to another user`);
}

/** Serve a snapshot reference over a live parent channel in `folder`. Never exposes the digest in the environment. */
export function serveSnapshot(folder: string, reference: string, authorize?: (pid: number, argv1: string) => boolean) {
  assertPrivateDir(folder, "snapshot folder");
  const dir = fs.mkdtempSync(path.join(folder, "ch-"));
  const token = randomBytes(16).toString("hex");
  const handleRequests = () => {
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const match = requestPattern.exec(name);
      if (!match) continue;
      const [, pidText, challenge] = match;
      const reqPath = path.join(dir, name);
      const res = path.join(dir, `${pidText}.${challenge}.res`);
      const tmp = `${res}.tmp`;
      try {
        const body = fs.readFileSync(reqPath, "utf8");
        fs.rmSync(reqPath, { force: true });
        if (
          body[token.length] !== "\n" ||
          !timingSafeEqual(Buffer.from(body.slice(0, token.length)), Buffer.from(token))
        )
          continue;
        const allowed = !authorize || authorize(Number(pidText), body.slice(token.length + 1));
        const reply = allowed ? `ok ${challenge} ${reference}` : `deny ${challenge}`;
        fs.writeFileSync(tmp, reply, { flag: "wx", mode: 0o600 });
        fs.renameSync(tmp, res);
      } catch {
        fs.rmSync(tmp, { force: true });
      }
    }
  };
  const timer = setInterval(handleRequests, 10).unref();
  return { env: `${process.pid} ${token} ${dir}`, close: () => clearInterval(timer) };
}
