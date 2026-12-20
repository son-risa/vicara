// Usage / 使い方: node <vicara>/packages/core/bin/system-drift.ts (--system NAME --repo DIR | --ledger DIR [--repo DIR] [--system NAME]) [--json]
//   Check systems/NAME/'s ledger against the checkout DIR of that system's repository. rc 0 when there is no drift, rc 1 when there
//   is drift or anything could not be read, rc 2 for a bad command line. Read-only.
//   --ledger DIR checks a ledger folder kept inside the repository itself; the repository defaults to the git tree DIR is in.
//   systems/名前/ の台帳を、そのシステムの repo の取り出し DIR と照らす。ずれ 0 で rc 0、ずれか読めないものがあれば rc 1、引数の誤りは rc 2。読むだけ
//   --ledger 道 は repo の中に置いた台帳の folder を照らす。相手の repo は既定でその folder が在る git の木
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ledgerDrift, systemDrift } from "../src/system-drift.ts";
import { msg } from "../src/messages.ts";

const a = process.argv.slice(2);
const arg = (k: string): string | undefined => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
const name = arg("--system"), repo = arg("--repo"), ledger = arg("--ledger");
const bad = (v: string | undefined, k: string): boolean => a.includes(k) && (!v || v.startsWith("--"));
if (bad(name, "--system") || bad(repo, "--repo") || bad(ledger, "--ledger") || (!ledger && (!name || !repo))) {
  process.stderr.write(msg("system_drift.usage") + "\n");
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const out = ledger ? ledgerDrift(resolve(ledger), repo ? resolve(repo) : undefined, name)
  : systemDrift(process.env.VICARA_ROOT || root, name!, resolve(repo!));
if (!out.ok) {
  process.stderr.write(out.error + "\n");
  process.exit(1);
}
const r = out.report;
if (a.includes("--json")) process.stdout.write(JSON.stringify(r) + "\n");
else {
  for (const p of r.problems) process.stdout.write(`(${p.check}) ${p.where}: ${p.detail}\n`);
  process.stdout.write(msg("system_drift.summary", { system: r.system, items: r.items, problems: r.problems.length,
    pending: r.pending ? msg("system_drift.pending") : "" }) + "\n");
}
process.exit(r.problems.length ? 1 : 0);
