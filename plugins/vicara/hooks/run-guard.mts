// run-guard — **while a measurement runs, stop moving the instrument.**
// run-guard —— **測定が走っている間、計器を動かすのを止める。**
//
//   Moved from run-guard.py on 2026-11-04 (the 28th gate moved to TS). The rules and the order of the checks are the same; the history
//   of each rule stays in the comments below and in git (run-guard.py up to 0.65.x). The write-target part moved with it
//   (hooks/lib/_write_targets.mts).
//   2026-11-04 に run-guard.py から移した（門の移し替えの 28 本目）。規則と検査の順は同じ。規則ごとの経緯は下の註と git
//   （0.65.x までの run-guard.py）に残る。書く先を解く部品も一緒に移した（hooks/lib/_write_targets.mts）。
//
//   Why / なぜ要るか: `docs/06_glossary.md`「計器」 — the version of the detector; while two are mixed, no judgment "concludes from
//   absence". The preregistration said "every run on one version", and it was broken twice (2026-08-21: the skill tree switched 7 times
//   during a run; 2026-08-22: a commit during a run gave one run two versions). **"Be careful" prevented neither** — a rule, not a mechanism.
//   事前登録に「同じ版で全走行」と書いておきながら 2 回破った（08-21 は走行中に skill の木が 7 回切り替わり、08-22 は走行中の commit で 1 走行の版が 2 通り）。
//   **どちらも「気をつける」で防げなかった。** 規律であって機構ではない。
//
//   One face / 1 つの面 (face ① was removed on 2026-11-20, Exit Zero 3 E part 2: mutation runs and local CI run on a start-of-run copy):
//     ② a measurement is running (`conditions.txt` without `run.json` under MAYNAE_RUNS_DIR): no git command that moves the instrument's
//        tree (the plugin trees from ~/.claude/settings.json and the tree this gate is in) /
//        測定が走っている間（測定の置き場に `conditions.txt` があり `run.json` が無い）: 計器の木の版を動かす git を止める
//        （面①「変異試験の走行中は書き込みを止める」は 2026-11-20 に外した。変異試験と手元 CI は走り始めの写しで走る）
//   An abandoned run must not stop forever: a measurement older than STALE_MIN (30 minutes; the longest run was 9.8 minutes) passes.
//   A mutation mark (read by ci_local's overlap guard through mutationPick) is judged by the PID (dead → not counted; a process younger than
//   the mark → a reused number; alive → kept past 30 minutes) and by STALE_MIN only when the PID cannot tell (2026-08-30, 2026-09-04).
//   見捨てられた走行で永久に止まらないように、30 分より古い測定は通す。変異の印は PID で判じ、PID で判じられないときだけ 30 分に任せる。
//
//   Fail closed: when it cannot judge (no runs folder) it passes as "no run", which is a judgment; **when the gate crashes it denies**
//   (a crashed gate cannot be told from one that passed; docs/11_topology.md 4.1).
//   失敗方針は閉じる: 判定できないとき（置き場が無い）は「走行が無い」と判じて通す。**落ちたら拒否する**（落ちた門は通した門と区別が付かない）。
//
//   **Python's regular expressions, kept in JS** (the same as the other TS gates): `\w`, `\b` → `[\p{L}\p{N}_]` and look-arounds; `\s`,
//   `\S` → PY_WS; `.` → `[^\n]`; positions and lengths in code points ([:120], [:40]).
//   **Python の正規表現を JS で保つ**（ほかの TS の門と同じ）。
import { readFileSync, readdirSync, globSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, falsy, isEntry, PY_WS, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";
import * as wt from "./lib/_write_targets.mts";

const HOOK = "run-guard";
const W = "\\p{L}\\p{N}_";
const NA = `(?![${W}])`;                // Python's \b after a word character / 語の字の後の \b
const S = `[${PY_WS}]`;                 // Python's \s
const NS = `[^${PY_WS}]`;               // Python's \S
const cpSlice = (s: string, a: number, b?: number): string => Array.from(s).slice(a, b).join("");
const pyStrip = (s: string): string => s.replace(new RegExp(`^${S}+|${S}+$`, "gu"), "");
const stripChars = (s: string, cs: string): string => {
  const a = Array.from(s);
  let i = 0, j = a.length;
  while (i < j && cs.includes(a[i])) i++;
  while (j > i && cs.includes(a[j - 1])) j--;
  return a.slice(i, j).join("");
};
const cpCompare = (a: string, b: string): number => {   // Python's sorted() on str: by code point / 符号位置の順
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d) return d;
  }
  return x.length - y.length;
};


/** Python's float() of the env value: spaces around, "_" between digits, inf and nan. Anything else throws (the gate closes) /
 *  Python の float()。前後の空白・数字の間の "_"・inf・nan。ほかは落ちる（門は閉じる） */
function pyFloat(s: string): number {
  const t = pyStrip(s);
  if (/^[+-]?(?:inf|infinity)$/iu.test(t)) return t.startsWith("-") ? -Infinity : Infinity;
  if (/^[+-]?nan$/iu.test(t)) return NaN;
  const d = "[0-9](?:_?[0-9])*";
  if (!new RegExp(`^[+-]?(?:${d}(?:\\.(?:${d})?)?|\\.${d})(?:[eE][+-]?${d})?$`, "u").test(t)) {
    throw new Error(`ValueError: could not convert string to float: ${JSON.stringify(s)}`);
  }
  return Number(t.replace(/_/gu, ""));
}
/** Python's f"{x:.0f}" (ties to even, as Python's correctly rounded format) / Python の f"{x:.0f}" */
function fmt0(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const r = Math.round(x);
  const v = Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
  return (Object.is(v, -0) || (v === 0 && x < 0) ? "-0" : String(v));
}

const STATE = stateDir();
//   The measurement folder; not written in directly (it would not run on another machine) / 測定の置き場。直書きしない
const RUNS = (): string => process.env.MAYNAE_RUNS_DIR || join(wt.pyHome(), "measure-runs");
//   Read in main: a value float() cannot read closes the gate (the Python gate crashed while loading, before its closing hook, and passed) /
//   main で読む: float() が読めない値は門を閉じる（Python の門は読み込みの途中で、閉じる仕掛けより前に落ちて通していた）
const staleMin = (): number => pyFloat(process.env.MAYNAE_RUN_STALE_MIN || "30");



















//   git that moves the version (**`git status` is not in it**); pull (rewrites the tree) and add (rewrites the index) too (2026-10-01) /
//   版を動かす git（`git status` は入れない）。pull・add も（2026-10-01）
export const GIT_WRITE = new Set(["apply", "checkout", "restore", "stash", "clean", "rm", "mv",
  "commit", "switch", "merge", "rebase", "reset", "cherry-pick", "pull", "add"]);
//   **git subcommands that move the instrument's version, built from GIT_WRITE** (2026-10-01; a hand list of 7 words lacked pull, add,
//   restore, stash, apply, clean, rm, mv, and read only `-C` among the head flags). `stash list` and `stash show` only read /
//   **計器の木の版を動かす git の下位命令。GIT_WRITE から組む**（2026-10-01）
const MOVES_FLAGS = `(?:-C${S}+${NS}+|-c${S}+${NS}+|--(?:git-dir|work-tree|namespace|config-env)${S}+${NS}+|-${NS}+)`;
const STASH_WRITE = `stash(?!${S}+(?:list|show)${NA})`;
export const MOVES = new RegExp(`(^|[\\n;&|]${S}*)git${S}+(?<flags>(?:${MOVES_FLAGS}${S}+)*)`
  + `(${[...[...GIT_WRITE].filter((w) => w !== "stash").sort(), STASH_WRITE].join("|")})${NA}`, "u");
//   The tree paths in the flags (`-C path`, `--git-dir[=]path`, `--work-tree[=]path`) join the candidates / 旗の中の木の道を候補に足す
export const MOVES_DIRS = new RegExp(`(?:-C${S}+|--(?:git-dir|work-tree)(?:=|${S}+))(${NS}+)`, "gu");
export const CD = new RegExp(`(?:^|[\\n;&|]${S}*)cd${S}+([^${PY_WS};&|]+)`, "gu");

/** os.path.expandvars (posix): `$name` and `${name}` (ASCII \w), unknown names stay / os.path.expandvars（知らない名前は残す） */
function pyExpandvars(path: string): string {
  if (!path.includes("$")) return path;
  const rx = /\$([A-Za-z0-9_]+|\{[^}]*\})/gu;
  let i = 0;
  for (;;) {
    rx.lastIndex = i;
    const m = rx.exec(path);
    if (!m) return path;
    const j = m.index + m[0].length;
    let name = m[1];
    if (name.startsWith("{") && name.endsWith("}")) name = name.slice(1, -1);
    if (Object.hasOwn(process.env, name)) {
      const tail = path.slice(j);
      path = path.slice(0, m.index) + process.env[name];
      i = path.length;
      path += tail;
    } else i = j;
  }
}

/** **Which trees the instrument comes from**, from the user's settings. Empty when it cannot be had. **No guessing** /
 *  計器の実体がどの木から来るかを利用者の設定から解く。取れなければ空 */
function pluginTrees(): Set<string> {
  const out = new Set<string>();
  let cfg: unknown;
  try { cfg = JSON.parse(UTF8.decode(readFileSync(join(wt.pyHome(), ".claude", "settings.json")))); } catch { return out; }
  const obj = (v: unknown, what: string): Record<string, unknown> => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new TypeError(`${what} is not a dict`);
    return v as Record<string, unknown>;
  };
  const c = obj(cfg, "settings");
  const en = falsy(c.enabledPlugins) ? {} : obj(c.enabledPlugins, "enabledPlugins");
  for (const [name, on] of Object.entries(en)) {
    if (falsy(on) || !name.includes("@")) continue;
    //   Checked only where Python calls .get on it (no enabled plugin, no crash) / Python が .get を呼ぶ所でだけ確かめる
    const mk = falsy(c.extraKnownMarketplaces) ? {} : obj(c.extraKnownMarketplaces, "extraKnownMarketplaces");
    const key = name.slice(name.indexOf("@") + 1);
    const m = Object.hasOwn(mk, key) ? mk[key] : undefined;
    const src = falsy(m) ? {} : obj(m, "marketplace").source;
    const s = falsy(src) ? {} : obj(src, "source");
    if (!falsy(s.path)) {
      if (typeof s.path !== "string") throw new TypeError("source.path is not a str");
      out.add(wt.pyRealpath(wt.pyExpanduser(s.path)));
    }
  }
  return out;
}

/** The git root of a path. **null when it cannot be had** (no guessing) / その道の git の根。取れなければ null */
export function toplevel(path: string): string | null {
  const r = spawnSync("git", ["-C", path, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (r.error) return null;
  return r.status === 0 ? wt.pyRealpath(pyStrip(r.stdout ?? "")) : null;
}

/** **The git tree this gate sits in.** plugin_trees reads ~/.claude/settings.json, which CI does not have (2026-08-22: the set came out
 *  empty and 5 contract tests passed silently). **The gate is always inside the instrument; this is a fact, not a guess** /
 *  **このフック自身が置かれている git の木**（CI には設定が無い。2026-08-22） */
function ownTree(): string | null {
  return toplevel(dirname(wt.pyRealpath(fileURLToPath(import.meta.url))));
}


// **The decision names this gate can give** (6 words, shared by every gate; 2026-08-31) and **its branches** (the `rule` field) /
// **この機構が出しうる決定名**（6 語、全フック共通）と**この機構が持つ枝**
export const DECISIONS = [
  "crash",   // the gate could not do its job / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // only counted / 数えただけ
  "pass",    // judged and passed / 判定して通した
  "skip",    // outside its post / 管轄外
] as const;
export const RULES = [
  "guard_no_trees",
  "guard_not_bash",
  "guard_not_git",
  "guard_ok",
  "guard_other_repo",
  "in_progress",
  //   mutation_running, unparsable, writes_outside and cd_outside went with the mutation face (2026-11-20); their old names are kept in
  //   evals/rules.json's 旧名 / mutation_running・unparsable・writes_outside・cd_outside は変異の面と一緒に外した（2026-11-20）。旧名は evals/rules.json の「旧名」に
  "undeclared",   // a spelling not in the declaration / 宣言に無い綴りが来たとき
  //   **Every gate gives the cross-cutting branches** (2026-08-31) / 横断する枝は全部の門が出す
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

/** The measurements running now. **Empty when it cannot judge** (no guessing) / 走行中の測定。判定できなければ空 */
function running(stale: number): [string, number][] {
  const out: [string, number][] = [];
  const runs = RUNS();
  if (!wt.pyIsdir(runs)) return out;
  const now = Date.now() / 1000;
  let names: string[];
  try { names = readdirSync(runs).sort(cpCompare); } catch { return out; }
  for (const n of names) {
    const p = wt.pyJoin(runs, n);
    const c = wt.pyJoin(p, "conditions.txt");
    if (!wt.pyIsfile(c) || wt.pyIsfile(wt.pyJoin(p, "run.json"))) continue;
    const age = (now - statSync(c).mtimeMs / 1000) / 60;
    if (age > stale) continue;   // **an abandoned run**; without the threshold it stops forever / 見捨てられた走行
    out.push([n, age]);
  }
  return out;
}

// ---- **the other face: while mutation testing runs** (2026-08-23) / もう 1 つの面: 変異試験が走っている間 ----
//   Marks may be one per repo (2026-08-30): one fixed file let a second run overwrite the first. **All `mutation-run*.txt` are read** /
//   印はリポジトリごとに在りうる（2026-08-30）。`mutation-run*.txt` を全部見る
export const MUT_GLOB = join(STATE, "mutation-run*.txt");

/** Seconds since process pid started. **null when it cannot be read** (`ps -o etime=`'s `[[dd-]hh:]mm:ss`; the same on macOS and
 *  Linux). Needed only to tell a process younger than the mark (a reused number) / 過程が始まってからの秒数。読めなければ null */
export function procAgeSec(pid: number): number | null {
  const r = spawnSync("ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8", timeout: 5000 });
  if (r.error) return null;
  const s = pyStrip(r.stdout ?? "");
  if (r.status !== 0 || !s) return null;
  const k = s.indexOf("-");
  const [days, rest] = k >= 0 ? [s.slice(0, k), s.slice(k + 1)] : ["0", s];
  const num = (x: string): number | null => (/^[0-9]+$/u.test(pyStrip(x)) ? Number(pyStrip(x)) : null);
  let sec = 0;
  for (const p of rest.split(":")) {
    const v = num(p);
    if (v === null) return null;
    sec = sec * 60 + v;
  }
  const dd = num(days);
  return dd === null ? null : dd * 86400 + sec;
}

/** Whether pid exists: true, false (dead), or null (cannot tell) / PID が在るか（在る・死んでいる・判定できない） */
function pidExists(pid: number): boolean | null {
  try {
    process.kill(pid, 0);   // **only whether it exists**; sends nothing / 在否だけを見る。何も送らない
    return true;
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    if (code === "ESRCH") return false;   // **dead**: this mark is not counted / 死んでいる
    if (code === "EPERM") return true;    // another owner: it exists / 別の持ち主。在る
    return null;                          // cannot tell: **left to mtime** / 判定できない。mtime に任せる
  }
}

export type Mark = [string, number, string];

/** The mutation mark. **An abandoned one does not stop** (the PID decides; STALE_MIN only when the PID cannot) (2026-08-30, 2026-09-04):
 *    ① the PID is dead → not counted
 *    ② the PID exists but the process is younger than the mark → not counted (**a reused number**, after a restart)
 *    ③ the PID exists and is older than the mark → **a live run; mtime is not looked at** (kept past 30 minutes)
 *    ④ the PID cannot tell → mtime (STALE_MIN)
 *  **The mark matching the cwd (or the command's text) is returned first** (skipping it left the second run unguarded).
 *  skipPid: **the mark of that PID is not counted** (2026-09-05; ci_local raises its own mark first, then looks at the others).
 *  glob: the marks to read (the contract test points it at a temporary folder) /
 *  変異試験の印。**見捨てられたら止めない**（PID で判じ、判じられないときだけ STALE_MIN）。cwd か命令の字面に合う印を先に返す。
 *  skipPid: その PID の印は数えない（ci_local の口）。glob: 読む印（契約試験が一時の置き場を指す） */
export function mutationPick(here: string | null, skipPid: number | string | null = null,
  glob = MUT_GLOB, stale = staleMin()): Mark | null {
  const alive: Mark[] = [];
  let files: string[];
  try { files = globSync(glob).map(String).sort(cpCompare); } catch { files = []; }
  for (const f of files) {
    let raw: string[];
    try { raw = UTF8.decode(readFileSync(f)).replace(/\r\n?/gu, "\n").split("\n"); } catch (e) {
      if (e instanceof TypeError) throw e;   // not UTF-8: Python's UnicodeDecodeError is not an OSError / UTF-8 でない（Python も落ちる）
      continue;
    }
    const repo = raw.length ? pyStrip(raw[0]) : "";
    const pid = raw.length > 1 ? pyStrip(raw[1]) : "";
    if (skipPid !== null && pid === String(skipPid)) continue;   // **its own mark** / 自分の印
    let age: number;
    try { age = (Date.now() / 1000 - statSync(f).mtimeMs / 1000) / 60; } catch { continue; }
    let knownAlive = false;
    if (/^[0-9]+$/u.test(pid)) {
      const exists = pidExists(Number(pid));
      if (exists === false) continue;
      if (exists) {
        const born = procAgeSec(Number(pid));
        if (born === null) { /* the start cannot be read: left to mtime / 開始時刻が読めない */ }
        else if (born + 5 < age * 60) continue;   // **younger than the mark: not a run** (a reused number) / 印より若い番号
        else knownAlive = true;
      }
    }
    //   **Carry which process holds it** (2026-09-14): the message did not name the PID, so someone who killed the parent read only "I
    //   stopped it and it still stops" / どの過程が握っているかも運ぶ（2026-09-14）
    if (age > stale && !knownAlive) continue;
    alive.push([repo, age, pid]);
  }
  if (!alive.length) return null;
  for (const a of alive) {
    if (!a[0]) continue;
    const rp = wt.pyRealpath(a[0]);
    if (here && wt.pyRealpath(here) === rp) return a;
  }
  return alive[0];
}


async function main(d: Payload): Promise<void> {
  if (d.hook_event_name !== "PreToolUse") return;
  const toolRaw = d.tool_name;
  if (toolRaw !== null && typeof toolRaw === "object" && !falsy(toolRaw)) throw new TypeError("unhashable type: tool_name");
  const tool = falsy(toolRaw) ? "" : toolRaw;
  const tiRaw = d.tool_input;
  if (!falsy(tiRaw) && (typeof tiRaw !== "object" || Array.isArray(tiRaw))) throw new TypeError("tool_input is not a dict");
  const ti = (falsy(tiRaw) ? {} : tiRaw) as Record<string, unknown>;
  //   **Writes during a mutation run are not stopped** (2026-11-20, Exit Zero 3 E part 2: the run takes one copy of the tree at its start
  //   and reads nothing else, PRM-254; on this Mac all 30 sampled stops of that face were false). PRM-99, 178, 180, 181 and 214 retired
  //   with the owner's allow PROMISE. The mark's judgment (mutationPick) stays for ci_local's overlap guard
  //   **変異試験の走行中の書き込みは止めない**（2026-11-20、Exit Zero 3 の E の 2 本目: 走行は走り始めに木の写しを 1 度だけ取り、ほかは読まない。
  //   PRM-254。この Mac でその面の止めを 30 件抜いて判じると、すべて空振り）。PRM-99・178・180・181・214 はオーナーの allow PROMISE で引退。
  //   印の判定（mutationPick）は ci_local の重なりの番人のために残す
  if (tool !== "Bash") {
    record(d, "skip", "guard_not_bash", { tool });
    return;
  }
  const c = ti.command;
  if (!falsy(c) && typeof c !== "string") throw new TypeError("expected string, not " + typeof c);
  const cmd = falsy(c) ? "" : (c as string);
  const stale = staleMin();
  const m = MOVES.exec(cmd);
  if (!m) {
    record(d, "skip", "guard_not_git");
    return;
  }
  // **Only operations on the instrument's tree are stopped** (2026-08-22: every `git commit` was stopped, ~/handoff's too) /
  // **計器の木への操作だけを止める**（2026-08-22）
  const trees = pluginTrees();
  //   **The tree this gate sits in is known without the settings** (CI has no ~/.claude/settings.json) / 自分の在る木は設定が無くても分かる
  const own = ownTree();
  if (own) trees.add(own);
  if (!trees.size) {
    record(d, "skip", "guard_no_trees");   // **which tree is the instrument is unknown**; not passed silently / 黙って通さない
    return;
  }
  //   **The destination comes from three places**: `-C`/`--git-dir`/`--work-tree`, `cd`, and the caller's cwd. `.git` is dropped from
  //   `--git-dir`, quotes are taken off and variables solved (2026-10-01) / **行き先は 3 つから拾う**（2026-10-01）
  const cands: string[] = [];
  for (const x of (m.groups!.flags).matchAll(MOVES_DIRS)) cands.push(pyExpandvars(stripChars(x[1], "'\"")).replace(/\/\.git\/?$/u, ""));
  for (const x of cmd.matchAll(CD)) cands.push(x[1]);
  if (!falsy(d.cwd)) cands.push(d.cwd as string);
  //   **Any one of them being the instrument stops** (union): a false stop costs a wait, a miss costs a run /
  //   **どれか 1 つでも計器なら止める**（偽陽性は待ち時間、偽陰性は走行 1 本）
  const tops = new Set<string>();
  for (const c of cands) {
    const t = toplevel(wt.pyExpanduser(c));
    if (t) tops.add(t);
  }
  if (![...tops].some((t) => trees.has(t))) {
    record(d, "skip", "guard_other_repo", { tops: [...tops].sort(cpCompare) });
    return;
  }
  const live = running(stale);
  if (!live.length) {
    record(d, "pass", "guard_ok", { runs: 0 });
    return;
  }
  record(d, "deny", "in_progress", { runs: live.map(([n]) => n), cmd: cpSlice(pyStrip(cmd), 0, 120) });
  const lines = live.map(([n, a]) => text("run-guard.running_line", { name: n, min: fmt0(a) })).join("\n");
  deny(text("run-guard.in_progress", { lines, stale: fmt0(stale) }));
}
export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
