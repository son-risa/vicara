#!/usr/bin/env node
//   **Mutation targets made by fixed breakage patterns** (2026-11-18, Exit Zero 4). The hand-written targets (tests/mutations.json)
//   stay; these sit beside them and are never written to a file in the repo. The idle check (mutation_idle.mts) hits a few per start,
//   oldest first, and GitHub hits all of them once a week (mutation-auto.yml). A target that stays green is listed as "a place no test looks at" and stops nothing.
//   The weekly run first tries such a target on the other test files that name the gate, and lists the ones only they turn red apart.
//   Four patterns, one line each: drop a `deny(...)` line / `if (…) {` → `if (false) {` / negate a comparison / swap
//   `return true;` and `return false;`. Each target runs its gate's own test file whole (test_gate_<name>.ts, found as test_wiring.ts finds it).
//   **決まった壊し方で作る変異の的**（2026-11-18、Exit Zero 4）。手書きの的（tests/mutations.json）は残し、その横に足す。repo の file には書かず、
//   空いている時の点検（mutation_idle.mts）が 1 回の起動で数本ずつ古い順に当て、GitHub が週 1 回すべてを当てる（mutation-auto.yml）。緑のまま残った的は「試験が見ていない場所」として
//   一覧に出すだけで、何も止めない。週 1 の走行は、その前に門の名を書いたほかの試験でも当て直し、そこだけで赤になった的を分けて出す。壊し方は 4 つ（どれも 1 行）: `deny(...)` の行を消す／`if (…) {` を `if (false) {` に／比べる向きを逆に／
//   `return true;` と `return false;` を入れ替える。的ごとに、その門の専用の試験の file を丸ごと走らせる
//
//   node plugins/vicara/scripts/mutation_auto.mts --list      kinds and counts per gate / 門ごとの的の数
//   node plugins/vicara/scripts/mutation_auto.mts --status    what the idle check found so far / 点検がこれまでに見つけたこと
//   node plugins/vicara/scripts/mutation_auto.mts --run --repo DIR --shard I/N --out FILE   hit one part of all the targets in the clean
//        checkout DIR (mutation-auto.yml, once a week) / きれいな木 DIR で、全部の的のうち 1 つ分を当てる（週 1 回の mutation-auto.yml）
//   node plugins/vicara/scripts/mutation_auto.mts --report --repo DIR FILE...               put the parts together: exit 1 when a target has
//        no result or could not be judged; one that stayed green, or whose tests no longer ended, is listed only / 分けた結果を合わせる。
//        結果の無い的・判定できない的が在れば 1、赤くならなかった的と、壊すと試験が終わらなくなった的は一覧に出すだけ
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

export type Kind = "deny_drop" | "if_false" | "cmp_flip" | "ret_flip";
export interface AutoTarget { key: string; file: string; line: number; kind: Kind; find: string; replace: string; test: string }
//   `red in <file>`: the gate's own test stayed green, and another test file that names the gate turned red /
//   `red in <file>`: 門の専用の試験は緑のままで、門の名を書いたほかの試験の file が赤になった
//   The key `before <file>` names no target: a test file that was not green before any change, with how it ended (the weekly run only) /
//   鍵 `before <file>` は的ではない。壊す前から緑でなかった試験の file と、その終わり方（週 1 の走行だけ）
export type Result = "red" | "not_red" | "timeout" | "unjudged" | `red in ${string}` | Ran;
type Ran = "green" | "red" | "timeout" | "died";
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

/** The other test files that name the gate's file, in order of name. One of them may read the gate only as text, so what it says is kept
 *  apart from the gate's own test / 門の file の名を書いた、ほかの試験の file（名の順）。門を字として読むだけの試験も入るので、専用の試験の答えとは分けて持つ */
export function otherTests(tree: string, gate: string): string[] {
  const own = ownTest(tree, gate);
  return TEST_DIRS.filter((d) => existsSync(join(tree, d)))
    .flatMap((d) => readdirSync(join(tree, d)).filter((f) => /^test_.*\.ts$/u.test(f)).sort().map((f) => `${d}/${f}`))
    .filter((p) => p !== own && readFileSync(join(tree, p), "utf-8").includes(gate));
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

/** Run one test file in `tree`; rc 0 is green. NODE_TEST_CONTEXT is dropped (a nested run would hide failures). The time limit kills
 *  `node --test` only, so in the idle check a test that never ends can be left behind, as before. With `apart` (the weekly run) the tests get a group of
 *  their own, which is killed whole, and running past the limit is told apart from dying: a breakage can keep a gate from ending, every week /
 *  木で試験の file を 1 本走らせる。NODE_TEST_CONTEXT は外す（入れ子だと落ちても rc 0）。時間切れで止まるのは `node --test` だけなので、
 *  点検では終わらない試験の子が残りうる（前からの動き）。`apart`（週 1 の走行）なら、試験を別の組で走らせて組ごと止め、時間切れを「落ちた」と分ける。壊すと門が
 *  終わらなくなる的が在り、それは毎週同じになる */
export function runTest(tree: string, test: string, timeoutSec: number, apart = false): Ran {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  //   nice 19 like the ordinary batches. `detached` works in spawnSync though its types leave it out /
  //   ふつうの束と同じく nice 19。spawnSync でも detached は効く（型には無い）
  const opt = { cwd: tree, env, timeout: timeoutSec * 1000, stdio: "ignore", killSignal: "SIGKILL", detached: apart } as const;
  const r = spawnSync("nice", ["-n", "19", process.execPath, "--test", test], opt);
  //   pid 0 (never started) would name this process's own group / 起こせなかったときの 0 は、自分の組を指してしまう
  if (apart && r.pid > 0) try { process.kill(-r.pid, "SIGKILL"); } catch { /* the group is gone / 組はもう無い */ }
  if (apart && (r.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return "timeout";
  if (r.error || r.signal) return "died";
  return r.status === 0 ? "green" : "red";
}

/** Hit `ts` in `tree` one by one, putting each file back after. A test file red before the change makes its targets unjudged.
 *  With `again` (the weekly run), a target that stayed green is hit once more with the other test files that name its gate; a file that is
 *  not green before the change is passed over, and named in the result /
 *  木で 1 本ずつ当て、毎回 file を戻す。変える前から赤い試験の file の的は判定できない。`again`（週 1 の走行）なら、赤くならなかった的だけを、門の名を書いた
 *  ほかの試験の file でも当て直す。変える前に緑でない file は飛ばし、その名を結果に残す */
export function runAuto(tree: string, ts: AutoTarget[], timeoutSec = 120,
  run: (tree: string, test: string, sec: number) => Ran = runTest,
  stillIdle: () => boolean = () => true, again = false): Record<string, Result> {
  const base = new Map<string, boolean>(), res: Record<string, Result> = {};
  const isGreen = (test: string): boolean => {
    if (!base.has(test)) {
      const r = run(tree, test, timeoutSec);
      base.set(test, r === "green");
      if (again && r !== "green") res[`before ${test}`] = r;
    }
    return base.get(test)!;
  };
  for (const t of ts) {
    if (!stillIdle()) break;   // the rest stay unhit (not recorded) / 残りは当てずに記録もしない
    isGreen(t.test);
    if (!base.get(t.test)) { res[t.key] = "unjudged"; continue; }
    const p = join(tree, t.file);
    const orig = readFileSync(p, "utf-8");
    const lines = orig.split("\n");
    if (lines[t.line - 1] !== t.find) { res[t.key] = "unjudged"; continue; }
    lines[t.line - 1] = t.replace;
    const hit = (test: string): Ran => {
      try {
        writeFileSync(p, lines.join("\n"));
        return run(tree, test, timeoutSec);
      } finally {
        writeFileSync(p, orig);
      }
    };
    const r = hit(t.test);
    res[t.key] = r === "green" ? "not_red" : r === "died" ? "unjudged" : r;
    if (!again || r !== "green") continue;
    const other = otherTests(tree, basename(t.file)).find((f) => isGreen(f) && hit(f) === "red");
    if (other) res[t.key] = `red in ${other}`;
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

/** Part I of N of the targets, taken in turn, so that the targets of one long test file are spread over the parts /
 *  的を順に配った N 個のうちの I 番目。長い試験の file の的が、1 つに固まらない */
export function shardOf(ts: AutoTarget[], shard: string): AutoTarget[] {
  const m = /^(\d+)\/(\d+)$/u.exec(shard);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) throw new Error("--shard is I/N");
  return ts.filter((_, i) => i % Number(m[2]) === Number(m[1]) - 1);
}

/** The parts put together: the lines to print, and the exit code / 分けた結果を合わせた文と、終わりの値 */
export function report(all: AutoTarget[], parts: Record<string, Result>[]): { lines: string[]; rc: number } {
  const of = (t: AutoTarget): string => {
    const got = parts.filter((p) => Object.hasOwn(p, t.key)).map((p) => p[t.key]);
    return got.length === 1 ? got[0] : got.length ? "twice" : "missing";
  };
  const by = (r: string): AutoTarget[] => all.filter((t) => of(t) === r);
  const red = by("red"), green = by("not_red"), slow = by("timeout"), others = all.filter((t) => of(t).startsWith("red in "));
  const un = all.filter((t) => !["red", "not_red", "timeout"].includes(of(t)) && !others.includes(t));
  const how: Dict = { red: "赤", timeout: "時間切れ", died: "途中で落ちた" };
  const skipped = [...new Set(parts.flatMap((p) => Object.keys(p)))].filter((k) => k.startsWith("before ")).sort()
    .map((k) => `  - ${k.slice(7)}（${[...new Set(parts.filter((p) => Object.hasOwn(p, k)).map((p) => how[p[k]]))].join("・")}）`);
  const show = (t: AutoTarget): string => `  - ${t.file}:${t.line} ${t.kind}: ${t.find.trim()}`;
  return { rc: all.length && !un.length ? 0 : 1, lines: [
    `決まった壊し方の的 ${all.length} 本: 赤 ${red.length}・ほかの試験だけが赤 ${others.length}・赤くならなかった ${green.length}・試験が終わらなくなった ${slow.length}・結果が決まらない ${un.length}`,
    ...(green.length ? ["赤くならなかった的（試験が見ていない場所。止めない）:", ...green.map(show)] : []),
    ...(others.length ? ["専用の試験は緑のままで、ほかの試験が赤になった的（止めない。門を字として読むだけの試験かもしれない）:", ...others.map((t) => `${show(t)}（${of(t).slice(7)}）`)] : []),
    ...(slow.length ? ["壊すと試験が時間内に終わらなくなった的（止めない）:", ...slow.map(show)] : []),
    ...(un.length ? ["結果が決まらない的（判定できない・結果が無い・2 つ在る）:", ...un.map((t) => `${show(t)}（${of(t)}）`)] : []),
    ...(skipped.length ? ["壊す前から緑でなく、使えなかった試験（門の専用の試験なら、その的は「結果が決まらない的」に入る。ほかの試験なら、それが見ている場所も「赤くならなかった的」に入りうる）:", ...skipped] : []),
  ] };
}

/** `--run` and `--report`; exit code / `--run` と `--report`。返り値は終わりの値 */
export function cli(argv: string[], timeoutSec = 900): number {
  const opt = (n: string): string => { const v = argv[argv.indexOf(n) + 1]; if (!argv.includes(n) || !v) throw new Error(`${n} is needed`); return v; };
  const repo = opt("--repo");
  const all = generate(repo);
  if (argv[0] === "--report") {
    const files = argv.slice(1).filter((a, i, r) => a !== "--repo" && r[i - 1] !== "--repo");
    const r = report(all, files.map((f) => JSON.parse(readFileSync(f, "utf-8")) as Record<string, Result>));
    for (const l of r.lines) process.stdout.write(l + "\n");
    return r.rc;
  }
  //   Each target rewrites a file for a while: never in a tree with work in it / 的ごとに file を書き換えるので、書きかけの在る木では走らない
  const st = spawnSync("git", ["-C", repo, "status", "--porcelain"], { encoding: "utf-8" });
  if (st.status !== 0 || st.stdout.trim()) { process.stderr.write("the tree is not a clean checkout / きれいな木ではない\n"); return 2; }
  const mine = shardOf(all, opt("--shard")), out = opt("--out");
  const res = runAuto(repo, mine, timeoutSec, (d, t, sec) => runTest(d, t, sec, true), () => true, true);
  writeFileSync(out, JSON.stringify(res, null, 1) + "\n");
  process.stdout.write(`的 ${all.length} 本のうち、この分 ${mine.length} 本\n`);
  return 0;
}

function isEntry(): boolean {
  if (process.execArgv.some((x) => /^(-e|-p|--eval|--print)(=|$)/u.test(x))) return false;
  try { return !!process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url; } catch { return false; }
}
if (isEntry() && ["--run", "--report"].includes(process.argv[2])) {
  process.exitCode = cli(process.argv.slice(2));
} else if (isEntry()) {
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
