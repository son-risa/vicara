// analogy-guard — **do not let the AI write an analogy that a person has not judged sound.** (2026-10-14, G8-4. A TS gate of plan A, the same as the promise gate)
// analogy-guard —— **人が妥当と判じていないたとえを、AI に書き込ませない。**（2026-10-14、G8-4。約束の門と同じ案 A の TS の門）
//
//   Why. An analogy misleads the reader when the part that does not fit bears on the point (D-23). If the AI writes into a document an analogy
//   that a person has not judged sound in the ledger of judging cards (MAYNAE_CARDS, outside the repo: waiting, not enough, cannot judge),
//   it reaches the reader before a person chooses. This gate **applies the decided cards**. The ledger is **read-only** for the AI; only a person's
//   hand changes it (10-14, owner's decision).
//   なぜ要るか。たとえは、合わない所が論点に効くと読み手を誤らせる（D-23）。判定カードの台帳（`MAYNAE_CARDS`、repo の外）で、人が
//   妥当と判じていないたとえ（答え待ち・不十分・判断できない）を、AI が文書に書き込めば、人が選ぶ前に読み手へ届く。
//   この門は**決まったカードを当てる**。台帳は AI にとって**読むだけ**で、直すのは人の手（10-14、オーナーさんの決め）。
//
//   通す     Write・Edit で、止めるたとえの回数が増えないもの（芯が前と後を数える）
//   止める   Write・Edit で、止めるたとえの回数が増えるもの（カードの id だけを名指す。たとえの文は書かない）
//            台帳を書く呼び出し（Write・Edit・NotebookEdit、台帳の名前＋書く形の Bash）。**通す語は無い**
//            門そのものの file 4 本（芯の 2 本・汎用の芯・この口）
//   許す     門の file だけ、そのターンの**利用者自身の発言**に `allow CARD` があるとき（台帳に残る）
//            Claude の文・ほかのセッションの便（cross-session）・自動の知らせ・道具の結果の中の語は数えない
//   寝る     MAYNAE_CARDS の設定が無いとき（台帳に idle と書く。分母のため）
//   使わない 使う人が MAYNAE_NOUSE の置き場で「使わない」と決めたカードとたとえも止める（止める向きにしか働かない。
//            置き場も AI にとって読むだけ。読めない・使えない行があれば、止めずに知らせる。G8-4d、10-14 のオーナーさんの決め）
//   知らせる 設定があるのに台帳が読めないとき（止めずに、結果に 1 行添える。10-13、オーナーさんの決め）
//   見ない   Bash の書き込みでたとえが増えること、NotebookEdit でたとえが増えること（最初の版の限界。約束の文に書く）
//
//   Every row carries the version of the ledger judged (`ledger`, the first 12 hex of SHA-256) and of maynae (`maynae`).
//   記録の行には、判じた台帳の版（`ledger`、SHA-256 の頭 12 桁）と maynae の版（`maynae`）を添える。どの決まったカードで、
//   どの版の門が判じたかを、後から集めて読めるように。
//
//   The judging is in the TS core (packages/core/src/analogy-gate.ts, entry packages/core/bin/analogy-gate.ts). This file is the adapter only.
//   The core is started as a child node with a time limit, the same as when the adapter was Python (the time limit and asking the base core again
//   depend on it).
//   判定の中身は TS の芯（`packages/core/src/analogy-gate.ts`、入口 `packages/core/bin/analogy-gate.ts`）。この file は口だけ。
//   芯は口が Python だったときと同じく、持ち時間つきの子の node として起こす（持ち時間と祖先の芯への聞き直しがそれに依る）。
//
//   失敗方針 —— **閉じる**
//   芯が在るのに答えられない（node が無い・芯が落ちた・答えが読めない）ときは、**本線と共通の祖先の芯**（`git merge-base HEAD origin/main`
//   の commit から `git show` で芯とその相対の import を一時の置き場に写したもの）に聞き直す。それも答えられなければ**止める**
//   （2026-10-20、オーナーさんの承認。作業木の芯を直している途中で芯が落ちると、門の file を直す Edit まで閉じて止まり、直す手が無くなっていた）。
//   **HEAD の芯には聞かない**（2026-10-21、査読の指摘・オーナーさんの決め）: HEAD は手元の commit で差し替えられる（作業木に触れない
//   `git hash-object` と `git update-index` の commit は門に見えない）。弱い芯を commit し、門の file でない部品を壊すと、弱い芯が判じていた。
//   共通の祖先が求められない（origin/main が無いなど）・持ち時間の残りが足りない（FALLBACK_BUDGET 秒を過ぎた）ときは聞き直さずに閉じる
//   （dispatch は 10 秒で門を切って通す扱いにするので、聞き直しで超えると止めるべき書き込みが通る）。
//   聞き直して答えた回は、記録の行に `core: base` と書く。
//   芯そのものが無い置き場（入れた plugin で、ほかの repo を触っている）では、門の file 4 本と台帳と置き場への Write・Edit だけを止め、
//   ほかは**通して**台帳に `core: missing` と書く。
//
//   Moved from analogy-guard.py to TS on 2026-10-26 (the second gate of the move, owner's choice). The judging did not change.
//   2026-10-26 に analogy-guard.py から TS に移した（門の移し替えの 2 本目、オーナーさんの決め）。判定は変えていない。
//
// 発見者: 利用者 —— 2026-10-09「人は判定カードだけ」、10-13「MAYNAE_CARDS・知らせるだけ」、10-14「A と B はおすすめで」「台帳は読むだけ」
// 止めない JSON を出す道具: Write Edit
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, isEntry, recorder, run, text, type Payload } from "./lib/gate.mts";

const HOOK = "analogy-guard";
const HERE = dirname(fileURLToPath(import.meta.url));
//   The gate's own files (a copy of the core's GATE_FILES. **The core holds the original**; the contract test compares them)
//   門そのものの file（芯の GATE_FILES の写し。**正本は芯の側**。食い違いは契約試験が見る）
export const GATE_PATHS = [
  "packages/core/src/analogy-gate.ts",
  "packages/core/src/choice-gate.ts",
  "packages/core/bin/analogy-gate.ts",
  "plugins/vicara/hooks/analogy-guard.mts",
];
const NAMES = GATE_PATHS.map((p) => p.split("/").pop() as string);
const REL = join("packages", "core", "bin", "analogy-gate.ts");

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold (no ledger set, or unreadable) / 前提が立たない（台帳の設定が無い・読めない）
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
export const RULES = [
  "allow_card",
  "analogy_clear",
  "analogy_held",
  "card_readonly",
  "gate_edit",
  "ledger_unreadable",
  "no_ledger",
  "not_applied",
  "not_write",
  "undeclared",   // a spelling outside the declaration / 宣言に無い綴りが来たとき
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);

/** maynae's version (plugin.json). Unreadable: null (the field is empty; the judging does not change) / maynae の版。読めなければ null */
function version(): string | null {
  try {
    const v = JSON.parse(readFileSync(join(HERE, "..", ".claude-plugin", "plugin.json"), "utf8")).version;
    return typeof v === "string" ? v : null;
  } catch { return null; }
}
const VERSION = version();

const TIMEOUT = 15;
const T0 = performance.now();
//   The time that may be spent asking again (seconds). Shorter than dispatch's 10 seconds per gate. Asking again takes about 0.4 s (10-21)
//   聞き直してよい持ち時間（秒）。dispatch の門の持ち時間 10 秒より短く。聞き直し自体は約 0.4 秒（10-21 の測り）
const FALLBACK_BUDGET = ((n) => Number.isFinite(n) ? n : 6)(Number(process.env.MAYNAE_ANALOGY_FALLBACK_BUDGET || "6"));
//   The core's relative imports (`from "./x.ts"`, `import "./x.ts"`, `import("./x.ts")`), followed when copying the base core
//   芯の相対の import。祖先の芯を写すときに辿る
const IMPORT = /(?:\bfrom\s+|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g;
//   The answers the core may give (the pairs the branches below take; any other is treated as an unreadable answer)
//   芯が返してよい答え（下の分岐が受ける組。これ以外は「答えが読めない」と同じに扱う）
const VERDICTS = new Set(["skip/not_write", "skip/not_applied", "idle/no_ledger", "idle/ledger_unreadable",
  "pass/analogy_clear", "pass/allow_card",
  "deny/analogy_held", "deny/card_readonly", "deny/gate_edit"]);

type Verdict = Record<string, unknown> & { decision?: unknown; rule?: unknown };

/** The core's entry: **the target repo's side (CLAUDE_PROJECT_DIR) first**, then three folders up from hooks (the same as the promise gate) /
 *  芯の入口を探す。**対象の repo の側（CLAUDE_PROJECT_DIR）を先に**、次に hooks から 3 つ上 */
function core(): string | null {
  for (const base of [process.env.CLAUDE_PROJECT_DIR || "", resolve(HERE, "..", "..", "..")]) {
    if (!base) continue;
    const p = join(base, REL);
    try { if (statSync(p).isFile()) return p; } catch { /* not here / 無い */ }
  }
  return null;
}

/** Whether the path is one of the gate's files (normalized, lowercase, matched at the end; the same view as the core's gatePath) /
 *  道が門の file のどれかか（正規化して小文字で、末尾一致）。芯の gatePath と同じ見方 */
export function gatePath(path: string): string | null {
  let n = posix.normalize(path.replace(/\\/g, "/")).toLowerCase();
  if (n.length > 1) n = n.replace(/\/+$/, "");
  return GATE_PATHS.find((a) => n === a || n.endsWith("/" + a)) ?? null;
}

/** The path resolved by realpath up to the parent that exists (another path through a symlink reads as the same file. G8-4c review insurance-1).
 *  The file itself need not exist (a new file). If the parent cannot be resolved, the letters as they are. Lowercased (macOS's APFS reads paths
 *  that differ only in case as the same file) /
 *  道を、在る親の folder まで realpath で解いた形にする。file そのものは無くてもよい。小文字にそろえる（芯の norm と同じ） */
export function real(path: string): string {
  let p = resolve(path === "~" || path.startsWith("~/") ? homedir() + path.slice(1) : path);
  //   Walk up to the folder that exists (the same as Python's os.path.realpath). #206 review medium-1 / 在る祖先まで遡って解く（Python の os.path.realpath と同じ）
  //   A symlink whose target is missing is read and its target put in its place (re-review). At most 40 hops, against a loop /
  //   先の無い symlink は読んで先を差し込む（再査読）。輪に備えて 40 回まで
  let head = p, rest = "";
  for (let hops = 0; ;) {
    try { return join(realpathSync(head), rest).toLowerCase(); } catch { /* not there yet / まだ無い */ }
    let link = "";
    try { if (lstatSync(head).isSymbolicLink()) link = readlinkSync(head); } catch { /* not there / 無い */ }
    if (link && hops++ < 40) {
      p = join(resolve(dirname(head), link), rest);
      head = p; rest = "";
      continue;
    }
    const up = dirname(head);
    if (up === head) return p.toLowerCase();
    rest = rest ? join(basename(head), rest) : basename(head);
    head = up;
  }
}

/** Ask the core. If it cannot answer (status not 0, not JSON, an unknown answer), throw / 芯に聞く。答えられなければ例外を投げる */
function ask(path: string, tool: string, inp: unknown, d: Payload): Verdict {
  const r = spawnSync("node", [path], {
    input: JSON.stringify({ tool_name: tool, tool_input: inp, transcript_path: d.transcript_path || "" }),
    encoding: "utf8", timeout: TIMEOUT * 1000,
  });
  if (r.status !== 0) throw new Error(`analogy-gate core failed: rc=${r.status} ${(r.stderr || "").slice(-300)}`);
  const v = JSON.parse(r.stdout) as Verdict;
  if (!v || typeof v !== "object" || Array.isArray(v) || !VERDICTS.has(`${v.decision}/${v.rule}`)) {
    throw new Error(`analogy-gate core: unknown verdict ${JSON.stringify(v)}`);
  }
  return v;
}

/** Ask **the core of the common ancestor with the main line**: the entry and the files reachable from it by relative imports, copied with
 *  `git show <ancestor>:` into a temporary folder. Reads neither the work tree nor HEAD. No ancestor or no entry: throw (the caller closes) /
 *  **本線と共通の祖先の芯**に聞く。作業木の file も HEAD も読まない。祖先が求められない・入口が無ければ例外（呼ぶ側が閉じる） */
function baseCore(corePath: string, tool: string, inp: unknown, d: Payload): Verdict {
  const root = dirname(dirname(dirname(dirname(corePath))));
  const mb = spawnSync("git", ["-C", root, "merge-base", "HEAD", "origin/main"], { encoding: "utf8", timeout: TIMEOUT * 1000 });
  const base = (mb.stdout || "").trim();
  if (mb.status !== 0 || !/^[0-9a-f]{40,64}$/.test(base)) throw new Error("analogy-gate core: merge-base HEAD origin/main unreadable");
  const rel0 = REL.split("\\").join("/");
  const tmp = mkdtempSync(join(tmpdir(), "analogy-head-"));
  try {
    const todo = [rel0, "packages/core/package.json"];
    const done = new Set<string>();
    while (todo.length) {
      const rel = todo.pop() as string;
      if (done.has(rel)) continue;
      done.add(rel);
      const g = spawnSync("git", ["-C", root, "show", base + ":" + rel], { timeout: TIMEOUT * 1000 });
      if (g.status !== 0) {
        if (rel === rel0) throw new Error(`analogy-gate core: ${base.slice(0, 12)}:${rel} unreadable`);
        continue;   // the followed name is not there (letters in a comment, …). A needed file makes the core fail and close / 辿った先が無い
      }
      const out = join(tmp, ...rel.split("/"));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, g.stdout);
      if (rel.endsWith(".ts")) {
        for (const m of g.stdout.toString("utf8").matchAll(IMPORT)) todo.push(posix.normalize(posix.join(posix.dirname(rel), m[1])));
      }
    }
    return ask(join(tmp, ...rel0.split("/")), tool, inp, d);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** When the no-use file cannot be read or has unusable lines, add one line to the result without stopping (G8-4d) /
 *  使わないと決める置き場が読めない・使えない行があるとき、止めずに結果へ 1 行添える */
function nouseNote(v: Verdict): void {
  if (v.nouse_unreadable || v.nouse_unused) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text("analogy-guard.nouse_problem") } }) + "\n");
  }
}

async function main(d: Payload): Promise<void> {
  const event = String(d.hook_event_name ?? "");
  const tool = String(d.tool_name ?? "");
  if (event !== "PreToolUse" || !["Bash", "Write", "Edit", "NotebookEdit"].includes(tool)) return;
  //   A broken tool_input falls and closes (the same as the Python gate) / 壊れた tool_input は落ちて閉じる（Python の門と同じ）
  if (d.tool_input && (typeof d.tool_input !== "object" || Array.isArray(d.tool_input))) throw new TypeError("tool_input is not an object");
  const inp = (d.tool_input || {}) as Record<string, unknown>;
  const ledger = process.env.MAYNAE_CARDS || "";
  const nouse = process.env.MAYNAE_NOUSE || "";
  //   **The sieve**: Bash and NotebookEdit call the core only when a gate file or a ledger name is there. Write and Edit only when a ledger is set or
  //   the path is a gate file
  //   **篩い**: Bash と NotebookEdit は、門の file か台帳の名前が無ければ芯を呼ばない。Write・Edit は、台帳の設定が無く門の file でもなければ呼ばない
  const seen = tool === "Bash" ? String(inp.command ?? "") : String(inp.file_path || inp.notebook_path || "");
  const names = [...NAMES, ...[ledger, nouse].filter((p) => p).map((p) => basename(p))];
  if ((tool === "Bash" || tool === "NotebookEdit") && !names.some((n) => seen.includes(n))) {
    record(d, "skip", "not_write", { tool, maynae: VERSION });
    return;
  }
  if ((tool === "Write" || tool === "Edit") && !ledger && !nouse && gatePath(seen) === null) {
    //   **Write that it slept too** (the denominator: without it, "stopped 0 times" cannot be told from "did not look")
    //   **寝たことも台帳に書く**（分母。書かないと「止めた 0 回」が「見ていない」と読み分けられない）
    record(d, "idle", "no_ledger", { tool, maynae: VERSION });
    return;
  }

  const c = core();
  let viaBase = false;
  let v: Verdict;
  if (c === null) {
    //   **No core here.** Only Write and Edit to the gate files stop. The rest cannot be judged, so it passes and the missing core is recorded
    //   **芯が無い置き場**。止めるのは門の file への Write・Edit だけ。ほかは判じられないので通し、芯が無かったことを残す
    const hit = tool !== "Bash" ? gatePath(seen) : null;
    //   **The ledger stops too** (comparing paths needs no core. G8-4c review repair-1). Bash writing the ledger is not seen without the core
    //   **台帳も止める**（道を比べるだけなので、芯が無くても口の側でできる）。Bash で台帳を書くのは、芯が無い置き場では見ない（限界として約束の文に書く）
    if (hit === null && tool !== "Bash" && ledger && real(seen) === real(ledger)) v = { decision: "deny", rule: "card_readonly", file: "ledger" };
    //   The no-use file as well (G8-4d review repair-1) / 使わないと決める置き場も同じ
    else if (hit === null && tool !== "Bash" && nouse && real(seen) === real(nouse)) v = { decision: "deny", rule: "card_readonly", file: "nouse" };
    else if (hit === null) {
      record(d, "skip", "not_write", { tool, core: "missing", maynae: VERSION });
      return;
    } else v = { decision: "deny", rule: "gate_edit", file: hit };
  } else {
    //   **Ask the core.** If it cannot answer, ask the base core again; if that cannot answer either, close with the first error (run in lib/gate.mts).
    //   When too little of the time is left, do not ask again
    //   **芯に聞く。**答えられなければ本線と共通の祖先の芯に聞き直し、それも答えられなければ最初の例外で閉じる。持ち時間の残りが足りなければ聞き直さない
    try {
      v = ask(c, tool, inp, d);
    } catch (first) {
      if ((performance.now() - T0) / 1000 > FALLBACK_BUDGET) throw first;
      try {
        v = baseCore(c, tool, inp, d);
        viaBase = true;
      } catch {
        throw first;
      }
    }
  }
  const rule = v.rule;
  //   **The record keeps ids, counts and versions only** (no analogy text: material before filing stays out of the record)
  //   **記録には id と数と版だけ**（たとえの文は書かない。出願前の材料を記録に残さない）
  const extra: Record<string, unknown> = { tool };
  if (viaBase) extra.core = "base";
  for (const k of ["file", "cards", "short", "unmatched", "faulty", "ledger", "nouse", "nouse_unused", "nouse_unreadable"]) {
    if (v[k] !== undefined && v[k] !== null) extra[k] = v[k];
  }
  extra.maynae = VERSION;   // **on every row** (which version of the gate judged) / **全行に写す**

  //   **The verdicts written to the ledger are spelled out** (the contract test matches the table's points against the record calls)
  //   **台帳に書く判定は字面で書く**（契約試験が、表の地点と実装の record の呼び出しを突き合わせる）
  if (v.decision === "skip" && rule === "not_write") { record(d, "skip", "not_write", extra); return; }
  if (v.decision === "skip" && rule === "not_applied") { record(d, "skip", "not_applied", extra); nouseNote(v); return; }
  if (v.decision === "idle" && rule === "no_ledger") { record(d, "idle", "no_ledger", extra); return; }
  if (v.decision === "idle" && rule === "ledger_unreadable") {
    record(d, "idle", "ledger_unreadable", extra);
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text("analogy-guard.ledger_unreadable") } }) + "\n");
    return;
  }
  if (v.decision === "pass" && rule === "analogy_clear") { record(d, "pass", "analogy_clear", extra); nouseNote(v); return; }
  if (v.decision === "pass" && rule === "allow_card") { record(d, "pass", "allow_card", extra); return; }
  if (v.decision !== "deny" || !["analogy_held", "card_readonly", "gate_edit"].includes(String(rule))) {
    throw new Error(`analogy-gate core: unknown verdict ${JSON.stringify(v)}`);
  }

  //   **The items are spelled out** (the contract test matches the items against the `{{name}}`s of the message table)
  //   **項目は字面で書く**（契約試験が項目と `{{名前}}` を突き合わせる）
  if (rule === "analogy_held") {
    record(d, "deny", "analogy_held", extra);
    deny(text("analogy-guard.analogy_held", { cards: (Array.isArray(v.cards) ? v.cards : []).join("、") || "-" }));
  } else if (rule === "card_readonly") {
    record(d, "deny", "card_readonly", extra);
    deny(v.file === "nouse" ? text("analogy-guard.nouse_readonly") : text("analogy-guard.card_readonly"));
  } else {
    record(d, "deny", "gate_edit", extra);
    deny(text("analogy-guard.gate_edit", { file: v.file }));
  }
}

//   Exported on its own line for test_gate_analogy.ts, which calls it in its own process. The contract test finds `function main(` at the
//   start of a line to break the gate on purpose, so the declaration stays as it is
//   test_gate_analogy.ts が同じ process の中で呼ぶので、別の行で export する。契約試験は門をわざと落とすために行頭の `function main(` を探すので、宣言はそのまま
export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
