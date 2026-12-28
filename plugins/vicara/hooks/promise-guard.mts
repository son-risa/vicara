// promise-guard — **do not let promises be weakened without a word from the user.** (2026-10-09, generalization G2-2; adapter A, as the anchor gate)
// promise-guard —— **約束を、利用者の一言なしに弱めさせない。**（2026-10-09、汎化の G2-2。錨の門と同じ案 A の TS の門）
//
//   Moved from promise-guard.py (gate migration no. 26, 2026-11-04). The judgement stays in the TS core
//   (packages/core/src/promise-gate.ts, entry packages/core/bin/promise-gate.ts), started with node as before, so a core that fails still closes.
//   promise-guard.py から移した（門の移し替えの 26 本目、2026-11-04）。判定の中身は今までどおり TS の芯で、node で起こす（錨の門と同じ）。
//
//   Why: the promise ledger (.ratchet-ledger/promises.json) is the original of what ratchet keeps. **Adding promises is free; weakening them
//   needs a person's approval** (2026-10-08, owner: kinds own・expert・dual and the word `allow PROMISE`). The rule on how the ledger may change
//   only looks at the retirement records afterwards; there was no gate that stopped a weakening edit.
//   なぜ要るか: 約束の台帳は、ratchet が守ることの正本。**約束を足すのは自由、弱めるには人の承認が要る**（2026-10-08、オーナーさんの決め）。
//   台帳の変わり方の決まりは、引退の記録の形を**後から**見るだけで、**弱める書き換えを止める門が無かった**。
//
//   Passes  a Write/Edit to the ledger that does not weaken a promise (adding, fixing a candidate's text, adding a field); the core compares before and after
//   Stops   a Write/Edit that weakens one (removing, to on-hold or retired, a lighter kind, rewriting a non-candidate's text, lowering `_schema`);
//           an edit whose result is unknown (a Bash command naming the ledger with a write form, an Edit without the old text, a result that is not JSON);
//           the gate's own 3 files (the core's 2 and this adapter)
//   Allows  when the user's own message in this turn contains `allow PROMISE` (recorded in the ledger)
//   Skips   a call that names neither the ledger nor the gate (the core is not started; the ledger says skip, for the denominator)
//   通す    台帳への Write・Edit で、約束を弱めないもの（足す・候補の文を直す・欄を足す）。前と後を芯が比べる
//   止める  台帳への Write・Edit で、約束を弱めるもの（消す・保留か引退へ・種類を軽く・候補でない約束の文の書き換え・`_schema` を下げる）
//           結果の分からない書き換え（台帳の名前＋書く形の Bash、元の文の無い Edit、JSON でない後の形）
//           門そのものの file 3 本（芯の 2 本とこの口）
//   許す    そのターンの**利用者自身の発言**に `allow PROMISE` があるとき（台帳に残る）
//   見ない  台帳と門の名前が呼び出しに無いとき（芯を呼ばずに抜ける。台帳には skip と書く。分母のため）
//
//   Failure policy — **close.** A core that is there but cannot answer stops the call. Where there is no core at all (an installed plugin
//   touching another repo), only Write/Edit to the gate's 3 files stop; ledger edits **pass** and the ledger says core: missing (adding or
//   weakening cannot be told apart there, and stopping would stop every addition of a promise).
//   失敗方針 —— **閉じる**。芯が在るのに答えられないときは止める。芯そのものが無い置き場では、門の file 3 本への Write・Edit だけを止め、
//   台帳への書き換えは**通して**台帳に `core: missing` と書く（足すのか弱めるのかを判じられず、止めると約束を足す仕事が毎回止まる）。
//
//   Differences kept on purpose from the Python adapter: none in output or ledger rows for object payloads (the old and the new were run on
//   the same inputs; see the PR). A payload that is not an object is read as empty, as every TS gate does (lib/gate.mts run).
//   Python の口とわざと残した違い: object の入力では出力・台帳の行とも無い（新旧に同じ入力を流した。PR に）。object でない入力は空として読む。
// 発見者: 利用者 —— 2026-10-08 汎化の決め「引退の承認は約束の種類で 3 通り」「2 は allow PROMISE で」
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, isEntry, recorder, run, text } from "./lib/gate.mts";

const HOOK = "promise-guard";
const HERE = dirname(fileURLToPath(import.meta.url));

//   The ledger paths (a copy of the core's LEDGER_FILES; **the core holds the original**, the contract test compares). The new and the old
//   folder name (2026-10-26 rename) / 約束の台帳の道（芯の LEDGER_FILES の写し。**正本は芯の側**）。新旧 2 つの置き場の名前
export const LEDGER_PATHS = [
  ".vicara/ledger/promises.json",
  ".ratchet-ledger/promises.json",
  ".maynae-ledger/promises.json",
  "deploy/layers/sonrisa/ratchet/promises.json",
];
//   The gate's own files (a copy of the core's GATE_FILES). Unguarded, one rewrite of the core to "always pass" takes the gate off
//   門そのものの file（芯の GATE_FILES の写し）。守らないと、芯を「いつも通す」に書き換える 1 手で門が外れる
export const GATE_PATHS = [
  "packages/core/src/promise-gate.ts",
  "packages/core/bin/promise-gate.ts",
  "plugins/vicara/hooks/promise-guard.mts",
  "packages/core/src/standing-scan.ts",
  "plugins/vicara/hooks/lib/standing-scan.mts",
];
const GUARDED = [...LEDGER_PATHS, ...GATE_PATHS];
const NAMES = GUARDED.map((p) => p.split("/").pop() as string);
//   The ledger's other files (mutations, tests, runners, target, unbound; 2026-12-10) are seen by their folder, not their names (`tests.json`
//   is everywhere): a ledger folder, or a system's ledger folder / 台帳の残りの file は名前でなく folder で見る（`tests.json` はどこにでもある）
const LEDGER_FOLDER = /\.(vicara\/+ledger|ratchet-ledger|maynae-ledger)\/|(?:systems|targets)\/[^/\s]+\/ledger\//i;
const CORE_REL = join("packages", "core", "bin", "promise-gate.ts");
const TIMEOUT_MS = 15_000;

export const DECISIONS = ["crash", "deny", "idle", "note", "pass", "skip"] as const;
export const RULES = ["allow_promise", "gate_edit", "not_promise", "promise_add", "promise_deferred", "promise_unknown", "promise_weaken",
  "ledger_add", "ledger_shrink", "ledger_unknown", "upstream_removed", "branch_only", "undeclared", "decision_undeclared", "hook_crashed"] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

/** The core's entry: the target repo's side (CLAUDE_PROJECT_DIR) first, then three folders up from here (run as a repo tree) /
 *  芯の入口を探す。対象の repo の側（CLAUDE_PROJECT_DIR）を先に、次にここから 3 つ上 */
export function corePath(env: Record<string, string | undefined> = process.env): string | null {
  for (const base of [env.CLAUDE_PROJECT_DIR ?? "", resolve(HERE, "..", "..", "..")]) {
    if (base && existsSync(join(base, CORE_REL))) return join(base, CORE_REL);
  }
  return null;
}

/** Which of `among` the path is (normalized, lower case, matched at the end); the same view as the core's guardedPath /
 *  道が守る file のどれかか（正規化して小文字で、末尾一致）。芯の guardedPath と同じ見方 */
export function guardedPath(path: string, among: readonly string[]): string | null {
  let n = posix.normalize(path.replace(/\\/g, "/")).toLowerCase();
  if (n.length > 1 && n.endsWith("/")) n = n.slice(0, -1);   // os.path.normpath drops a trailing slash / normpath は末尾の「/」を落とす
  return among.find((a) => n === a.toLowerCase() || n.endsWith("/" + a.toLowerCase())) ?? null;
}

/** Whether every repo the Bash command can touch the ledger in has the core, so ledger-watch compares after it: the cwd, each `cd` target and
 *  each path naming the ledger (resolved from the cwd). A place outside any repo, or a repo without the core, is not watched (review, 2026-11-19) /
 *  Bash が台帳に触れうる repo のどれにも芯があり、見張りの門が後で比べるか。cwd・`cd` の先・台帳の名を含む道（cwd から解く）。
 *  repo の外や芯の無い repo は見張られない（査読、2026-11-19） */
export function watchedAfter(cmd: string, cwd: string): boolean {
  const home = (p: string) => (p === "~" || p.startsWith("~/") ? join(homedir(), p.slice(1)) : p);
  const repoOf = (p0: string): string | null => {
    for (let p = p0; ; p = dirname(p)) {
      if (existsSync(join(p, ".git"))) return p;
      if (dirname(p) === p) return null;
    }
  };
  //   [place, named by a relative path] / [置き場, 相対の道で名指したか]
  const places: [string, boolean][] = [[cwd, false]];
  const relative = (s: string) => !s.startsWith("/") && !s.startsWith("~");
  for (const m of cmd.matchAll(/(?:^|[;&|(\s])cd\s+(["']?)([^\s;&|)'"]+)\1/gu)) places.push([resolve(cwd, home(m[2])), relative(m[2])]);
  for (const t of cmd.split(/[\s;&|()<>'"=`]+/u)) if (NAMES.some((n) => t.includes(n))) places.push([dirname(resolve(cwd, home(t))), relative(t)]);
  const here = repoOf(cwd);
  return places.every(([p0, rel]) => {
    const r = repoOf(p0);
    if (r === null) return false;
    //   ledger-watch finds other repos only by absolute and `~` paths: a different repo named by a relative path is not watched (review, 2026-11-22) /
    //   見張りの門が別の repo を拾うのは絶対の道と ~ だけ。相対の道で名指した別の repo は見張られない（査読、2026-11-22）
    if (rel && r !== here) return false;
    //   A repo without the core is watched when it holds a ledger (or its folder, after a removal) and the plugin has its own core:
    //   ledger-watch compares with that (2026-11-22) /
    //   芯の無い repo も、台帳（消した後ならその folder）を持ち plugin に芯が在れば見張られる。見張りの門がその芯で比べる（2026-11-22）
    return existsSync(join(r, CORE_REL))
      || (existsSync(resolve(HERE, "..", "..", "..", CORE_REL)) && LEDGER_PATHS.some((l) => existsSync(join(r, dirname(l)))));
  });
}

type Verdict = { decision?: unknown; rule?: unknown; file?: unknown; promises?: unknown; lost?: unknown; standing?: unknown; upstream?: unknown };

async function main(d: Record<string, unknown>): Promise<void> {
  const tool = String(d.tool_name ?? "");
  if (d.hook_event_name !== "PreToolUse" || !["Bash", "Write", "Edit", "NotebookEdit"].includes(tool)) return;
  const inp = (d.tool_input && typeof d.tool_input === "object" ? d.tool_input : {}) as Record<string, unknown>;
  //   **The sieve looks at the path and the command only** (the same as the anchor gate) / **篩いは道と命令だけを見る**（錨の門と同じ）
  const seen = tool === "Bash" ? String(inp.command || "") : String(inp.file_path || inp.notebook_path || "");
  if (!NAMES.some((n) => seen.includes(n)) && !LEDGER_FOLDER.test(seen)) {
    //   **The calls not looked at are written too** (the denominator). The core is not started / **見ない回も台帳に書く**（分母）。芯は呼ばない
    record(d, "skip", "not_promise", { tool });
    return;
  }
  let v: Verdict;
  const core = corePath();
  if (core === null) {
    //   **No core here.** Stop only a Write/Edit to the gate's files; ledger edits pass, and the ledger keeps that the core was missing
    //   **芯が無い置き場**。止めるのは門の file への Write・Edit だけ。台帳は足すか弱めるかを判じられないので通し、芯が無かったことを残す
    const hit = tool !== "Bash" ? guardedPath(seen, GATE_PATHS) : null;
    if (hit === null) { record(d, "skip", "not_promise", { tool, core: "missing" }); return; }
    v = { decision: "deny", rule: "gate_edit", file: hit };
  } else {
    //   **Ask the core.** If it cannot answer, throw and close (lib/gate.mts run) / **芯に聞く。**答えられなければ投げて閉じる
    const r = spawnSync("node", [core], {
      input: JSON.stringify({ tool_name: tool, tool_input: inp, transcript_path: d.transcript_path || "" }),
      encoding: "utf-8", timeout: TIMEOUT_MS,
    });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`promise-gate core failed: rc=${r.status} ${(r.stderr || "").slice(-300)}`);
    v = JSON.parse(r.stdout);
  }
  const rule = v.rule;
  const extra: Record<string, unknown> = { tool, file: v.file ?? null };
  const promises = Array.isArray(v.promises) ? v.promises : [];
  if (promises.length) extra.promises = v.promises;
  const lost = Array.isArray(v.lost) ? v.lost : [];
  if (lost.length) extra.lost = v.lost;
  if (v.decision === "skip") { record(d, "skip", "not_promise", { tool }); return; }
  //   **The rows are written as literals** (the contract test matches the table's points with the record calls) /
  //   **台帳に書く判定は字面で書く**（契約試験が、表の地点と実装の record の呼び出しを突き合わせる）
  if (v.decision === "pass" && rule === "promise_add") { record(d, "pass", "promise_add", extra); return; }
  if (v.decision === "pass" && rule === "ledger_add") { record(d, "pass", "ledger_add", extra); return; }
  //   Only what this branch added changed: main has none of it (checked with git, 2026-12-28) /
  //   変えたのはこの枝が足した物だけ。main には無い（git で確かめた、2026-12-28）
  if (v.decision === "pass" && rule === "branch_only") { record(d, "pass", "branch_only", extra); return; }
  //   A pass by the standing allow is told apart by `standing` (its last day) and told to the user (Fable's review, 2026-11-22) /
  //   期限つきの許しで通したときは `standing`（最後の日）で見分け、利用者に知らせる（Fable の査読、2026-11-22）
  if (v.decision === "pass" && rule === "allow_promise" && typeof v.standing === "string") {
    record(d, "pass", "allow_promise", { ...extra, standing: v.standing });
    process.stdout.write(JSON.stringify({ systemMessage: text("promise-guard.standing_pass",
      { until: v.standing, file: v.file ?? null, promises: [...promises, ...lost].join("、") || "-" }) }) + "\n");
    return;
  }
  if (v.decision === "pass" && rule === "allow_promise") { record(d, "pass", "allow_promise", extra); return; }
  //   Case A: narrowed because the upstream removed its tests, checked with git (2026-12-15). Recorded with the commit and the tests, and told /
  //   案 A: 上流が試験を消したので狭めた（git で確かめた、2026-12-15）。commit と試験つきで記録し、知らせる
  if (v.decision === "pass" && rule === "upstream_removed") {
    const upstream = Array.isArray(v.upstream) ? v.upstream : [];
    record(d, "pass", "upstream_removed", { ...extra, upstream });
    process.stdout.write(JSON.stringify({ systemMessage: text("promise-guard.upstream_pass",
      { file: v.file ?? null, rows: upstream.join("、") || "-" }) }) + "\n");
    return;
  }
  //   **A Bash call that names the ledger is not stopped before it runs** (Exit Zero 3, C / 1b, 2026-11-19): of 57 such stops in 30 days,
  //   about 29 of the 36 with a known command only read the ledger or wrote another file. ledger-watch keeps the ledger before the call,
  //   compares after it with the same core, and puts back a weakening. MAYNAE_PROMISE_BASH_STOP=1 restores the old stop before the call /
  //   **台帳の名前を含む Bash は走る前に止めない**（Exit Zero 3 の C、1b）。30 日の 57 回のうち、命令の分かった 36 回の約 29 回は読むだけか
  //   ほかの file だった。見張りの門が前の中身を控え、後で同じ芯で比べ、弱めていれば戻す。MAYNAE_PROMISE_BASH_STOP=1 で前のとおり止める
  //   Only where ledger-watch will compare after it (a repo without the core is stopped as before) / 見張りの門が後で比べる所だけ（芯の無い repo は前のとおり止める）
  if (tool === "Bash" && v.decision === "deny" && rule === "promise_unknown" && process.env.MAYNAE_PROMISE_BASH_STOP !== "1"
    && watchedAfter(String(inp.command || ""), String(d.cwd || process.cwd()))) {
    record(d, "note", "promise_deferred", extra);
    return;
  }
  if (v.decision !== "deny" || !["promise_weaken", "promise_unknown", "gate_edit", "ledger_shrink", "ledger_unknown"].includes(String(rule))) {
    throw new Error(`promise-gate core: unknown verdict ${JSON.stringify(v)}`);
  }
  //   **The message keys are written as literals** (the contract test matches the keys with their {{names}}) / **項目は字面で書く**
  if (rule === "promise_weaken") {
    record(d, "deny", "promise_weaken", extra);
    deny(text("promise-guard.promise_weaken", { file: v.file ?? null, promises: promises.join("、") || "-" }));
  } else if (rule === "ledger_shrink") {
    record(d, "deny", "ledger_shrink", extra);
    deny(text("promise-guard.ledger_shrink", { file: v.file ?? null, lost: lost.join("、") || "-" }));
  } else if (rule === "ledger_unknown") {
    record(d, "deny", "ledger_unknown", extra);
    deny(text("promise-guard.ledger_unknown", { file: v.file ?? null }));
  } else if (rule === "promise_unknown") {
    record(d, "deny", "promise_unknown", extra);
    deny(text("promise-guard.promise_unknown", { file: v.file ?? null }));
  } else {
    record(d, "deny", "gate_edit", extra);
    deny(text("promise-guard.gate_edit", { file: v.file ?? null }));
  }
}

//   Run only as the entry (lib/gate.mts compares the real paths). A crash closes (lib/gate.mts run)
//   入口のときだけ走る（実の道で比べるのは lib/gate.mts）。落ちたら閉じる（lib/gate.mts の run）
if (isEntry(import.meta.url)) await run(HOOK, main);
