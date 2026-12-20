#!/usr/bin/env node
//   **Mutation targets made by fixed breakage patterns** (2026-11-18, Exit Zero 4). The hand-written targets (tests/mutations.json)
//   stay; these sit beside them, are never written to a file in the repo, and are hit only by the idle check (mutation_idle.mts),
//   a few per start, oldest first. A target that stays green is listed as "a place no test looks at" and stops nothing.
//   Four patterns, one line each: drop a `deny(...)` line / `if (…) {` → `if (false) {` / negate a comparison / swap
//   `return true;` and `return false;`. Each target runs its gate's own test file whole (test_gate_<name>.ts, found as test_wiring.ts finds it).
//   **決まった壊し方で作る変異の的**（2026-11-18、Exit Zero 4）。手書きの的（tests/mutations.json）は残し、その横に足す。repo の file には書かず、
//   空いている時の点検（mutation_idle.mts）だけが 1 回の起動で数本ずつ、古い順に当てる。緑のまま残った的は「試験が見ていない場所」として
//   一覧に出すだけで、何も止めない。壊し方は 4 つ（どれも 1 行）: `deny(...)` の行を消す／`if (…) {` を `if (false) {` に／比べる向きを逆に／
//   `return true;` と `return false;` を入れ替える。的ごとに、その門の専用の試験の file を丸ごと走らせる
//
//   node plugins/vicara/scripts/mutation_auto.mts --list      kinds and counts per gate / 門ごとの的の数
//   node plugins/vicara/scripts/mutation_auto.mts --status    what the idle check found so far / 点検がこれまでに見つけたこと
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

export type Kind = "deny_drop" | "if_false" | "cmp_flip" | "ret_flip";
export interface AutoTarget { key: string; file: string; line: number; kind: Kind; find: string; replace: string; test: string }
export type Result = "red" | "not_red" | "unjudged";
type Dict = Record<string, unknown>;

const HOOKS = "plugins/vicara/hooks";
const TEST_DIRS = ["plugins/vicara/tests", "packages/core/test"];
const FLIP: Record<string, string> = { " < ": " >= ", " > ": " <= ", " <= ": " > ", " >= ": " < " };

/** The gate's own test file, named as test_wiring.ts's gate table finds it, or null / 門の専用の試験の file（無ければ null） */
export function ownTest(tree: string, gate: string): string | null {
  const short = gate.replace(/\.mts$/u, "").replace(/-guard$/u, "");
  for (const d of TEST_DIRS) {
    for (const n of [`test_gate_${short}.ts`, `test_${short.replace(/-/gu, "_")}_gate.ts`]) {
      if (existsSync(join(tree, d, n))) return `${d}/${n}`;
    }
  }
  return null;
}

/** The one-line mutations of one source text (comments skipped; a line must occur once in the file) /
 *  1 つの file の 1 行の変異（註は外す。同じ行が file に 2 回以上あれば外す） */
export function mutantsOf(src: string): { line: number; kind: Kind; find: string; replace: string }[] {
  const lines = src.split("\n");
  const count = new Map<string, number>();
  for (const l of lines) count.set(l, (count.get(l) ?? 0) + 1);
  const out: { line: number; kind: Kind; find: string; replace: string }[] = [];
  let inBlock = false;
  lines.forEach((l, i) => {
    const t = l.trim();
    if (inBlock) { if (t.includes("*/")) inBlock = false; return; }
    if (t.startsWith("/*")) { if (!t.includes("*/")) inBlock = true; return; }
    if (t.startsWith("//") || t.startsWith("*") || count.get(l) !== 1) return;
    const add = (kind: Kind, replace: string) => { if (replace !== l) out.push({ line: i + 1, kind, find: l, replace }); };
    const ind = /^\s*/u.exec(l)![0];
    if (/^deny\(.*\);$/u.test(t)) add("deny_drop", `${ind}void 0;`);
    const m = /^((?:\} else )?if )\((.*)\) \{$/u.exec(t);
    if (m) add("if_false", `${ind}${m[1]}(false) {`);
    const c = / (<|>|<=|>=) /u.exec(l);
    if (c && !t.startsWith("import ") && !l.includes("`")) add("cmp_flip", l.slice(0, c.index) + FLIP[c[0]] + l.slice(c.index + c[0].length));
    if (t === "return true;") add("ret_flip", `${ind}return false;`);
    if (t === "return false;") add("ret_flip", `${ind}return true;`);
  });
  return out;
}

/** Every target in the tree: gates with no own test file are left out (the gate table already fails them) /
 *  木の全部の的。専用の試験の file が無い門は外す（門の表がすでに落とす） */
export function generate(tree: string): AutoTarget[] {
  const out: AutoTarget[] = [];
  const dir = join(tree, HOOKS);
  if (!existsSync(dir)) return out;
  for (const g of readdirSync(dir).filter((f) => f.endsWith(".mts")).sort()) {
    const test = ownTest(tree, g);
    if (!test) continue;
    const file = `${HOOKS}/${g}`;
    for (const m of mutantsOf(readFileSync(join(dir, g), "utf-8"))) {
      const key = createHash("sha1").update(`${file}\0${m.find}\0${m.replace}`).digest("hex").slice(0, 16);
      out.push({ key, file, test, ...m });
    }
  }
  return out;
}

/** Never-hit first, then oldest; ties by key / 当てたことの無い的が先、次に古い順。同じなら鍵の順 */
export function pickAuto(ts: AutoTarget[], led: Dict, n: number): AutoTarget[] {
  const seen = (led.targets ?? {}) as Record<string, { at?: number }>;
  const at = (k: string) => seen[k]?.at ?? 0;
  return [...ts].sort((a, b) => at(a.key) - at(b.key) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).slice(0, n);
}

/** Run one test file in `tree`; rc 0 is green. NODE_TEST_CONTEXT is dropped (a nested run would hide failures) /
 *  木で試験の file を 1 本走らせる。NODE_TEST_CONTEXT は外す（入れ子だと落ちても rc 0） */
export function runTest(tree: string, test: string, timeoutSec: number): "green" | "red" | "died" {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  //   nice 19 like the ordinary batches; the whole group is killed at the time limit / ふつうの束と同じく nice 19。時間切れは組ごと止める
  const r = spawnSync("nice", ["-n", "19", process.execPath, "--test", test], { cwd: tree, env, timeout: timeoutSec * 1000, stdio: "ignore", killSignal: "SIGKILL" });
  if (r.error || r.signal) return "died";
  return r.status === 0 ? "green" : "red";
}

/** Hit `ts` in `tree` one by one, putting each file back after. A test file red before the change makes its targets unjudged /
 *  木で 1 本ずつ当て、毎回 file を戻す。変える前から赤い試験の file の的は判定できない */
export function runAuto(tree: string, ts: AutoTarget[], timeoutSec = 120,
  run: (tree: string, test: string, sec: number) => "green" | "red" | "died" = runTest,
  stillIdle: () => boolean = () => true): Record<string, Result> {
  const base = new Map<string, boolean>();
  const res: Record<string, Result> = {};
  for (const t of ts) {
    if (!stillIdle()) break;   // the rest stay unhit (not recorded) / 残りは当てずに記録もしない
    if (!base.has(t.test)) base.set(t.test, run(tree, t.test, timeoutSec) === "green");
    if (!base.get(t.test)) { res[t.key] = "unjudged"; continue; }
    const p = join(tree, t.file);
    const orig = readFileSync(p, "utf-8");
    const lines = orig.split("\n");
    if (lines[t.line - 1] !== t.find) { res[t.key] = "unjudged"; continue; }
    lines[t.line - 1] = t.replace;
    try {
      writeFileSync(p, lines.join("\n"));
      const r = run(tree, t.test, timeoutSec);
      res[t.key] = r === "red" ? "red" : r === "green" ? "not_red" : "unjudged";
    } finally {
      writeFileSync(p, orig);
    }
  }
  return res;
}

/** Write results into the auto ledger; targets no longer generated are dropped / 結果を自動の台帳に書く。もう作られない的は消す */
export function recordAuto(led: Dict, all: AutoTarget[], ts: AutoTarget[], res: Record<string, Result>, head: string, at: number): Dict {
  const live = new Set(all.map((t) => t.key));
  const old = (led.targets ?? {}) as Dict;
  const targets: Dict = Object.fromEntries(Object.entries(old).filter(([k]) => live.has(k)));
  for (const t of ts) {
    if (res[t.key] === undefined) continue;
    targets[t.key] = { at, head, result: res[t.key], file: t.file, line: t.line, kind: t.kind, find: t.find.trim(), test: t.test };
  }
  return { ...led, targets };
}

export function loadLedger(path: string): Dict {
  try { const v = JSON.parse(readFileSync(path, "utf-8")); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}
export function saveLedger(path: string, led: Dict): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + ".tmp", JSON.stringify(led, null, 1) + "\n");
  renameSync(path + ".tmp", path);
}

/** The text lines of --status: counts by result, then each green target / --status の文 */
export function statusLines(all: AutoTarget[], led: Dict): string[] {
  const t = (led.targets ?? {}) as Record<string, Dict>;
  const by = new Map<string, number>();
  for (const v of Object.values(t)) by.set(String(v.result), (by.get(String(v.result)) ?? 0) + 1);
  const out = [`  自動の的 ${all.length} 本のうち、当てた ${Object.keys(t).length} 本（赤 ${by.get("red") ?? 0} ／ 赤くならなかった ${by.get("not_red") ?? 0} ／ 判定できない ${by.get("unjudged") ?? 0}）`];
  for (const v of Object.values(t).filter((v) => v.result === "not_red")) out.push(`  - ${v.file}:${v.line} ${v.kind}: ${v.find}`);
  return out;
}

function isEntry(): boolean {
  if (process.execArgv.some((x) => /^(-e|-p|--eval|--print)(=|$)/u.test(x))) return false;
  try { return !!process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url; } catch { return false; }
}
if (isEntry()) {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const all = generate(repo);
  if (process.argv.includes("--status")) {
    const { C } = await import("./mutation_idle.mts");
    const led = loadLedger(join(C.STATE, "auto.json"));
    for (const l of statusLines(generate(C.TREE), led)) process.stdout.write(l + "\n");
  } else {
    const per = new Map<string, Map<Kind, number>>();
    for (const t of all) {
      const m = per.get(t.file) ?? new Map<Kind, number>();
      m.set(t.kind, (m.get(t.kind) ?? 0) + 1);
      per.set(t.file, m);
    }
    for (const [f, m] of per) process.stdout.write(`${f}\t${[...m].map(([k, n]) => `${k} ${n}`).join(" ")}\n`);
    process.stdout.write(`計 ${all.length} 本（門 ${per.size} 本）\n`);
  }
}
