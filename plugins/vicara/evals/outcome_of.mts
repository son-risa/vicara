// Measure from the code whether each decision name stops or passes (P4 stage 3-3, 2026-11-12: evals/outcome_of.py rewritten in TS).
// 決定名ごとに、止めたか通したかを実装から測る（P4 段3-3、2026-11-12: evals/outcome_of.py を TS に書き直した）。
//
//   Why (from the Python file): the outcome word written at a record() site ("deny", "pass", ...) is not taken on trust. This tool
//   checks it against what the code actually does next: a deny site must stop, every other site must not.
//   なぜ（Python の file から）: record() の地点に書いた結果の語を信じず、実装がその後に実際にすることと突き合わせる。deny の地点は止め、
//   それ以外は止めない。
//
//   **Read by spelling, not by syntax tree.** The gates are TS (the Python gates are 0 since 2026-11-09), written in the shape of
//   lib/gate.mts: one branch on one line, then out. After `record(d, "<outcome>", "<rule>"`, up to the next `return`, the end of the
//   function or the next `record(`, a `deny(`, a block reply or a local `block(` means "stops". Breaking that shape turns the test
//   "the table's deny sites are the ones the implementation stops" (tests/test_decisions.ts) red by name.
//   The next record( also ends the span (2026-11-04: run-guard.mts passes a branch without leaving, with `same = false`, and reading up
//   to the return picked up a later branch's deny().
//   **構文木でなく字面で読む。** 門は TS（Python の門は 2026-11-09 から 0 本）で、lib/gate.mts の形（1 つの枝を 1 行で書いて抜ける）で書く。
//   `record(d, "<結果>", "<枝>"` の後ろ、次の `return`・関数の終わり・次の `record(` までに `deny(`・block の返答・局所の `block(` が在れば
//   「止めた」。形を崩すと「表が deny と書く地点は、実装が実際に止める」（tests/test_decisions.ts）が名指しで落とす。
//   次の record( でも区切る（2026-11-04、run-guard.mts は通す枝で抜けずに `same = false` で先へ進むので、return までだと後ろの枝の deny( を拾った）。
//
//   Usage / 使い方: node evals/outcome_of.mts [--hooks DIR] [--json | --selftest]
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateFiles, gatePath } from "../scripts/gate_files.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const HOOKS = join(HERE, "..", "hooks");
export const WORDS = ["crash", "deny", "idle", "note", "pass", "skip"];
export type Outcome = "止めた" | "止めない" | "両方";

/** Read by hand (the tool's own check) / 手で読んだ 12 件（器の検算） */
export const SELFTEST: Record<string, Outcome> = {
  "secret-guard/secret": "止めた",
  "push-guard/held": "止めた",
  "rc-guard/after_pipe": "止めた",
  "pr-guard/not_bash": "止めない",
  "peer-guard/unknown_agent": "止めない",
  "pr-guard/allow_noreview": "止めない",
  "push-guard/fast_stamp": "止めない",
  "pr-guard/allow_in_quotes": "止めない",
  "peer-guard/vm_none": "止めない",
  "hearsay-guard/web_lookups": "止めない",
  "intent-guard/no_message": "止めない",
  "intent-guard/none": "止めない",
};

/** The branches a TS gate declares (`export const RULES = [ ... ] as const`), or null / TS の門が宣言する枝。宣言が無ければ null */
export function declared(src: string): Set<string> | null {
  if (!src.includes("export const RULES = [")) return null;
  const body = src.split("export const RULES = [")[1].split("] as const")[0];
  //   Comments out: a quoted word in a comment is not a name (2026-12-02: stall-watch's comment 'a "self" row') / 註の中の引用は名前でない
  const out = new Set([...body.replace(/(^|\s)\/\/.*$/gmu, "$1").matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  out.delete("undeclared");
  return out;
}

/** One gate's sites: "hook/rule" -> the outcomes seen, and the word written there / 1 本の門の地点: 「hook/rule」→ 見た結果と、書いてある語 */
export function scanSource(hook: string, src: string, out: Map<string, Set<Outcome>>, where: Map<string, string>, sites: Map<string, number>): void {
  const rules = declared(src);
  if (!rules) return;
  const re = /(?<!function )\brecord\((?:d, )?(?:[^,()"]+ \? "([a-z]+)" : )?"([a-z]+)", "([a-z_]+)"/g;
  //   `if (<the MAYNAE_*_STOP switch> !== "1") { record(d, "note", "<rule>", { …, tell_only: true }); return; }`: by default the branch leaves here,
  //   so the next deny of the same rule runs only with that switch on. The default is what the table writes (2026-12-31, intent-guard) /
  //   この形の行は、既定ではここで抜ける。同じ枝の次の deny は、その設定が 1 のときだけ走る。表に書くのは既定の動き（2026-12-31、intent-guard）
  const behind = new Set<number>();
  for (const t of src.matchAll(/if \(process\.env\.MAYNAE_[A-Z]+_STOP !== "1"\) \{ record\(d, "note", "([a-z_]+)", \{[^\n]*\btell_only: true \}\); return; \}\n\s*record\(d, "deny", "([a-z_]+)"/g)) {
    if (t[1] === t[2]) behind.add((t.index ?? 0) + t[0].lastIndexOf("record("));
  }
  for (const m of src.matchAll(re)) {
    const rr = m[3];
    if (!rules.has(rr) || behind.has(m.index ?? 0)) continue;
    const rest = src.slice((m.index ?? 0) + m[0].length);
    const ends = [rest.indexOf("return"), rest.indexOf("\n}\n"), rest.indexOf("record(")].filter((i) => i >= 0);
    const seg = ends.length ? rest.slice(0, Math.min(...ends)) : rest;
    //   emit({ deny: … }) / emit({ block: … }): the one verdict exit of the gates taken in from maynae (maynae 0.25.6, 2026-12-08) /
    //   maynae から取り込んだ門の、判定の出口 1 つ（maynae 0.25.6、2026-12-08）
    const stop = seg.includes("deny(") || seg.includes('decision: "block"') || seg.includes("blockJson(") || /(?<![\w.])block\(/.test(seg)
      || /\bemit\(\{ *(?:deny|block):/.test(seg);
    for (const dd of [m[1], m[2]]) {
      if (dd === undefined || !WORDS.includes(dd)) continue;
      const k = `${hook}/${rr}`;
      sites.set(k, (sites.get(k) ?? 0) + 1);
      where.set(k, dd);
      if (!out.has(k)) out.set(k, new Set());
      out.get(k)!.add(stop ? "止めた" : "止めない");
    }
  }
}

/** Every gate under hooks: ("hook/rule" -> outcome, the number of sites, the word written) / hooks の全部の門 */
export function scan(hooks: string = HOOKS): { res: Map<string, Outcome>; sites: Map<string, number>; where: Map<string, string> } {
  const out = new Map<string, Set<Outcome>>();
  const sites = new Map<string, number>();
  const where = new Map<string, string>();
  //   The gates taken in from maynae too (registry.json calls them from vendor/) / maynae から取り込んだ門も
  for (const fn of gateFiles(hooks)) {
    scanSource(fn.slice(0, -4), readFileSync(gatePath(hooks, fn), "utf-8"), out, where, sites);
  }
  const res = new Map<string, Outcome>();
  for (const k of [...out.keys()].sort()) {
    const v = out.get(k)!;
    res.set(k, v.size > 1 ? "両方" : [...v][0]);
  }
  return { res, sites, where };
}

/** The self-test: the number of the 12 hand-read sites the scan gets wrong / 検算: 手で読んだ 12 件のうち外れた数 */
export function selftest(hooks: string = HOOKS, print: (s: string) => void = () => {}): number {
  const { res } = scan(hooks);
  let ng = 0;
  for (const k of Object.keys(SELFTEST).sort()) {
    const got = res.get(k) ?? "(取れない)";
    const ok = got === SELFTEST[k];
    if (!ok) ng += 1;
    print(`  ${ok ? "✓" : "**✗**"} ${k.padEnd(32)} 期待 ${SELFTEST[k]} 実測 ${got}`);
  }
  print(`  → 外れ ${ng}件`);
  return ng;
}

function main(argv: string[]): number {
  const i = argv.indexOf("--hooks");
  const hooks = i >= 0 && argv[i + 1] ? argv[i + 1] : HOOKS;
  if (argv.includes("--selftest")) return selftest(hooks, (s) => console.log(s)) ? 1 : 0;
  const { res, sites, where } = scan(hooks);
  if (argv.includes("--json")) {
    console.log(JSON.stringify({ 結果: Object.fromEntries(res), 地点数: Object.fromEntries(sites), フック: Object.fromEntries(where) }, null, 1));
    return 0;
  }
  console.log(`  決定名 ${res.size}種`);
  const c = new Map<string, number>();
  for (const v of res.values()) c.set(v, (c.get(v) ?? 0) + 1);
  for (const [k, n] of [...c.entries()].sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(4)}  ${k}`);
  return 0;
}

/** Entry check through real paths (a symlinked path ran nothing and exited 0; lib/gate.mts isEntry does the same) /
 *  入口の判定は実の道で比べる（link を通る道で何もせず rc 0 で終わっていた。段3-3 の査読。lib/gate.mts の isEntry と同じ） */
function isEntry(): boolean {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}

if (isEntry()) process.exitCode = main(process.argv.slice(2));
