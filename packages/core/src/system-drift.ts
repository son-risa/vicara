// The drift check of another system's promise-test ledger (2026-12-05, agreed with rust-idp). vicara keeps each system's ledger under
// systems/<name>/ (promises, tests, mutation targets, runners); the system's repository keeps the promise text and requirements. This
// checks the ledger against a checkout of that repository. **Checks move in a few at a time** from the archived earlier requirements tool's check-drift.sh; the frame
// starts with none, and each check carries its own test that it gives the same answer as check-drift.sh.
// 別のシステムの約束と試験の結びの台帳を、そのシステムの repo の取り出しと照らす（2026-12-05、rust-idp と合意）。台帳は vicara の
// systems/<名前>/、約束の文と要件は各 repo。**照合の項目は 以前の要件の道具（アーカイブ）の check-drift.sh から 2〜3 項目ずつ移す。** 枠は 0 項目から始める
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";
import { msg } from "./messages.ts";

export interface SystemInfo { name: string; repo: string; ledger?: "pending" | "present" }
/** One drift: which check, where in the ledger (a key such as TST-3, or a target), and what is wrong / ずれ 1 件: 項目・台帳の中の場所・中身 */
export interface Problem { check: string; where: string; detail: string }
export interface Ctx { system: SystemInfo; ledgerDir: string; repo: string }
export interface Check { id: string; run: (ctx: Ctx) => Problem[] }

/** A ledger file that cannot be read or parsed. systemDrift turns it into an error, never a pass / 読めない台帳の file。通さず誤りにする */
export class LedgerError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
//   Python prints a missing value as None; check-drift.sh's lines say so, and these say the same / Python は欠けた値を None と刷る。同じ答えにそろえる
const py = (v: unknown): string => (v === undefined || v === null ? "None" : String(v));

function load(ctx: Ctx, name: string): unknown {
  const file = join(ctx.ledgerDir, name);
  try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new LedgerError(msg("system_drift.bad_ledger", { file, why: (e as Error).message })); }
}
/** The ledger, read the way check-drift.sh reads it: promises are the PRM- keys, tests the TST- keys / check-drift.sh と同じ読み方 */
function ledger(ctx: Ctx): { promises: Map<string, Obj>; tests: Map<string, Obj>; mutations: Obj[] } {
  const p = load(ctx, "promises.json"), t = load(ctx, "tests.json"), m = load(ctx, "mutations.json");
  if (!isObj(p) || !isObj(t) || !Array.isArray(m)) throw new LedgerError(msg("system_drift.bad_ledger", { file: ctx.ledgerDir, why: "shape" }));
  const keyed = (o: Obj, pre: string): Map<string, Obj> =>
    new Map(Object.entries(o).filter(([k, v]) => k.startsWith(pre) && isObj(v)) as [string, Obj][]);
  return { promises: keyed(p, "PRM-"), tests: keyed(t, "TST-"), mutations: m.map((x) => (isObj(x) ? x : {})) };
}
const targetWhere = (i: number, m: Obj): string => msg("system_drift.target", { i, promise: py(m.promise ?? "?") });

/** (a) Each mutation target's find occurs exactly once in its file of the checkout / (a) 的の find が、取り出しの file にちょうど 1 回在る */
export const checkA: Check = {
  id: "a",
  run: (ctx) => {
    const out: Problem[] = [];
    ledger(ctx).mutations.forEach((m, i) => {
      const where = targetWhere(i, m), file = String(m.file ?? "");
      const path = join(ctx.repo, file);
      if (!file || !existsSync(path) || !statSync(path).isFile()) { out.push({ check: "a", where, detail: msg("system_drift.a_no_file", { file: py(m.file) }) }); return; }
      //   Python's text-mode read turns \r\n and \r into \n; read the same way so a CRLF file counts alike / Python の読み方（改行を \n に）にそろえる
      const text = readFileSync(path, "utf8").replace(/\r\n?/g, "\n");
      const find = String(m.find ?? "");
      const n = find === "" ? text.length + 1 : text.split(find).length - 1;
      if (n !== 1) out.push({ check: "a", where, detail: msg("system_drift.a_count", { n, file, first: find.split("\n")[0].trim() }) });
    });
    return out;
  },
};

/** (c) What the ledger's numbers point to exists, and nothing points to a retired promise / (c) 台帳の中の番号の指し先が在り、引退した約束を指さない */
export const checkC: Check = {
  id: "c",
  run: (ctx) => {
    const { promises, tests, mutations } = ledger(ctx);
    const retired = new Set([...promises].filter(([, v]) => v.state === "retired").map(([k]) => k));
    const names = new Set([...tests.values()].map((v) => v.name));
    const out: Problem[] = [];
    const add = (where: string, key: Parameters<typeof msg>[0], vals: Record<string, string>): void => { out.push({ check: "c", where, detail: msg(key, vals) }); };
    const pointsTo = (where: string, p: unknown): void => {
      if (typeof p !== "string" || !promises.has(p)) add(where, "system_drift.c_no_promise", { p: py(p) });
      else if (retired.has(p)) add(where, "system_drift.c_retired", { p });
    };
    for (const [k, t] of tests) for (const p of list(t.promises)) pointsTo(k, p);
    mutations.forEach((m, i) => {
      const where = targetWhere(i, m);
      pointsTo(where, m.promise);
      for (const x of list(m.expect_red)) if (typeof x !== "string" || !tests.has(x)) add(where, "system_drift.c_no_test", { t: py(x) });
    });
    for (const [k, v] of promises) {
      if (v.check && !names.has(v.check)) add(k, "system_drift.c_no_check", { c: py(v.check) });
      const r = isObj(v.retirement) ? v.retirement : {};
      for (const s of list(r.successors)) if (typeof s !== "string" || !promises.has(s)) add(k, "system_drift.c_no_successor", { s: py(s) });
    }
    return out;
  },
};

/** The checks, in check-drift.sh's lettering. (b)(1) need cargo and stay in that archived tool's weekly run (2026-12-05) / 照合の項目（check-drift.sh の記号）。
 *  (b)(1) は cargo が要るので アーカイブした道具の週 1 に残す（2026-12-05 の決め） */
export const CHECKS: Check[] = [checkA, checkC];

export interface Report { system: string; items: number; problems: Problem[]; pending: boolean }
export type Outcome = { ok: true; report: Report } | { ok: false; error: string };

/** Run every check. **Anything it cannot read is an error, not a pass** / 全部の項目を走らせる。**読めないものは通さず誤りにする** */
export function systemDrift(root: string, name: string, repo: string, checks: Check[] = CHECKS): Outcome {
  const dir = join(root, "systems", name);
  const sj = join(dir, "system.json");
  if (!existsSync(sj)) return { ok: false, error: msg("system_drift.no_system", { dir }) };
  let system: SystemInfo;
  try { system = JSON.parse(readFileSync(sj, "utf8")) as SystemInfo; } catch { return { ok: false, error: msg("system_drift.no_system", { dir }) }; }
  if (system.name !== name) return { ok: false, error: msg("system_drift.no_system", { dir }) };
  const git = spawnSync("git", ["-C", repo, "rev-parse", "--is-inside-work-tree"], { encoding: "utf8" });
  if (git.status !== 0 || git.stdout.trim() !== "true") return { ok: false, error: msg("system_drift.no_repo", { repo }) };
  const ledgerDir = join(dir, "ledger");
  const hasLedger = existsSync(ledgerDir) && statSync(ledgerDir).isDirectory();
  //   "pending" is said out loud in system.json, never assumed from a missing folder / 「まだ」は system.json に書いたときだけ。folder が無いことから推さない
  const pending = !hasLedger && system.ledger === "pending";
  if (!hasLedger && !pending) return { ok: false, error: msg("system_drift.no_ledger", { dir: ledgerDir }) };
  return run({ system, ledgerDir, repo }, checks, pending);
}

function run(ctx: Ctx, checks: Check[], pending: boolean): Outcome {
  let problems: Problem[];
  try { problems = pending ? [] : checks.flatMap((c) => c.run(ctx)); } catch (e) {
    if (e instanceof LedgerError) return { ok: false, error: e.message };
    throw e;
  }
  return { ok: true, report: { system: ctx.system.name, items: pending ? 0 : checks.length, problems, pending } };
}

/** The same checks on a ledger folder kept inside the system's own repository (2026-12-09, asked by amate: its ledger stays in its
 *  repo, not under systems/). The repository defaults to the git tree the folder is in; the name to that tree's folder name /
 *  repo の中に置いた台帳の folder を直に照らす（2026-12-09、amate の頼み: 台帳は systems/ でなく各 repo に置く）。相手の repo は既定で
 *  その folder が在る git の木、名前はその木の folder 名 */
export function ledgerDrift(ledgerDir: string, repo?: string, name?: string, checks: Check[] = CHECKS): Outcome {
  if (!existsSync(ledgerDir) || !statSync(ledgerDir).isDirectory()) return { ok: false, error: msg("system_drift.no_ledger_dir", { dir: ledgerDir }) };
  const top = spawnSync("git", ["-C", repo ?? ledgerDir, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (top.status !== 0 || !top.stdout.trim()) return { ok: false, error: msg("system_drift.no_repo", { repo: repo ?? ledgerDir }) };
  const tree = top.stdout.trim();
  const sys: SystemInfo = { name: name ?? basename(tree), repo: tree, ledger: "present" };
  return run({ system: sys, ledgerDir, repo: tree }, checks, false);
}
