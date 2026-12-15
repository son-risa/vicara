// anchor-guard — **do not let anchor files be rewritten without a word from the user.** (2026-10-07, item 2 of the outline-and-implementation plan)
// anchor-guard —— **錨の file を、利用者の一言なしに書き換えさせない。**（2026-10-07、骨子と実装の計画の 2 番）
//
//   Moved from anchor-guard.py (gate migration no. 25, 2026-11-04). The judgement stays in the TS core
//   (packages/core/src/anchor-gate.ts, entry packages/core/bin/anchor-gate.ts), started with node as before, so a core that fails still closes.
//   anchor-guard.py から移した（門の移し替えの 25 本目、2026-11-04）。判定の中身は今までどおり TS の芯で、node で起こす。
//   芯が落ちたら閉じる形を変えないため（同じ process で読むのは、移し替えと混ぜずに後で測ってから）。
//
//   Why: the anchors (targets with a fixed answer, packages/core/data/anchors.json and 5 more) check, before each mutation run, that the
//   harness judges correctly. **If the harness and the anchors break the same way at once, a wrong verdict slips through** (outline 4.4).
//   Adding anchors is free; weakening them (removing, changing an answer or the content) needs a person's approval (2026-10-05, the owner).
//   なぜ要るか: 錨は、変異を当てる前に毎回、器が正しく判定できるかを確かめる。**器と錨が同時に同じ向きに壊れると、誤った判定が
//   すり抜ける**（骨子 4.4）。錨を足すのは自由、弱める（外す・答えを変える・中身を変える）には人の承認が要る（2026-10-05、オーナー）。
//
//   Stops   a call that writes one of the guarded files (Write/Edit/NotebookEdit by path, Bash by name and write form); the gate's own
//           3 files are guarded the same way (rewriting the core to "always pass" would take the gate off in one move, 10-07).
//           Where there is no core (an installed plugin), only Write/Edit/NotebookEdit whose path hits one of the anchor files
//   Passes  when the user's own message in this turn contains `allow ANCHOR` (recorded in the ledger)
//   Skips   a call that names no guarded file (the core is not started; the ledger says skip, for the denominator)
//   止める  守る file を書く呼び出し（Write・Edit・NotebookEdit の道、Bash の名前＋書く形）。門そのものの file 3 本も同じに守る
//           （芯を「いつも通す」に書き換える 1 手で門が外れるため。10-07）。芯が無い置き場（入れた plugin）では、
//           Write・Edit・NotebookEdit の道が守る file に当たるときだけ
//   通す    そのターンの**利用者自身の発言**に `allow ANCHOR` があるとき（台帳に残る）
//   見ない  守る file の名前が呼び出しに無いとき（芯を呼ばずに抜ける。台帳には skip と書く。分母のため）
//
//   Failure policy — **close.** A core that is there but cannot answer (the core failed, an unreadable answer) stops the call.
//   node is a precondition: on a machine without node, dispatch cannot start this adapter at all and passes with spawn_failed.
//   Where there is no core at all, only Write/Edit hitting a guarded path stop; the rest pass and the ledger says core: missing
//   (stopping every touch of an anchor-less repo from an installed plugin would be a wrong stop each time; ratchetreview, 10-07).
//   失敗方針 —— **閉じる**。芯が在るのに答えられない（芯が落ちた・答えが読めない）ときは止める。
//   node は前提。node が無い機械では、dispatch がこの口そのものを起こせず、spawn_failed を台帳に残して通す。芯そのものが無い置き場では、
//   道が守る file に当たる Write・Edit だけを止め、それ以外は通して台帳に `core: missing` と書く。落ちた門は通した門と区別が付かない。
//
//   Differences kept on purpose from the Python adapter: none in output or ledger rows for object payloads (the old and the new were run on
//   the same inputs; see the PR). A payload that is not an object is read as empty, as every TS gate does (lib/gate.mts run).
//   Python の口とわざと残した違い: object の入力では出力・台帳の行とも無い（新旧に同じ入力を流した。PR に）。object でない入力は
//   空として読む（どの TS の門も同じ。lib/gate.mts の run）。
// 発見者: 利用者 —— 2026-10-05「器が『いつも赤と言う』ように壊れないように輪の外に答えの決まった錨を作る方法はありますか？またこの外の錨が壊れるというイタチごっこになりませんか？」
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, isEntry, recorder, run, text } from "./lib/gate.mts";

const HOOK = "anchor-guard";
const HERE = dirname(fileURLToPath(import.meta.url));

//   The guarded paths (a copy of the core's ANCHOR_FILES and GATE_FILES; **the core holds the original**, the contract test compares).
//   Used as a cheap sieve before starting the core, and to decide whether to stop where there is no core
//   守る道（芯の ANCHOR_FILES・GATE_FILES の写し。**正本は芯の側**。食い違いは契約試験が見る）。芯を呼ぶ前の安い篩いと、
//   芯が無い置き場で止めるかどうかに使う
export const ANCHOR_PATHS = [
  "packages/core/data/anchors.json",
  ".vicara/ledger/anchors-ledger.json",
  ".ratchet-ledger/anchors-ledger.json",
  ".maynae-ledger/anchors-ledger.json",
  "packages/core/src/anchors.ts",
  "packages/core/test/test_anchors.ts",
  "plugins/vicara/tests/test_anchors_ledger.ts",
];
export const GATE_PATHS = [
  "packages/core/src/anchor-gate.ts",
  "packages/core/bin/anchor-gate.ts",
  "plugins/vicara/hooks/anchor-guard.mts",
];
const GUARDED = [...ANCHOR_PATHS, ...GATE_PATHS];
const NAMES = GUARDED.map((p) => p.split("/").pop() as string);
const CORE_REL = join("packages", "core", "bin", "anchor-gate.ts");
const TIMEOUT_MS = 15_000;

export const DECISIONS = ["crash", "deny", "idle", "note", "pass", "skip"] as const;
export const RULES = ["allow_anchor", "anchor_edit", "not_anchor", "undeclared", "decision_undeclared", "hook_crashed"] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

/** The core's entry: **the target repo's side (CLAUDE_PROJECT_DIR) first**, then three folders up from here (run as a repo tree).
 *  An installed plugin's folder has no packages/core (the marketplace source is ./plugins/vicara; ratchetreview, 10-07) /
 *  芯の入口を探す。**対象の repo の側（CLAUDE_PROJECT_DIR）を先に**、次にここから 3 つ上（repo の木のまま走るとき） */
export function corePath(env: Record<string, string | undefined> = process.env): string | null {
  for (const base of [env.CLAUDE_PROJECT_DIR ?? "", resolve(HERE, "..", "..", "..")]) {
    if (base && existsSync(join(base, CORE_REL))) return join(base, CORE_REL);
  }
  return null;
}

/** Which guarded file the path is (normalized, lower case, matched at the end); the same view as the core's touchedAnchor for paths /
 *  道が守る file のどれかか（正規化して小文字で、末尾一致）。芯の touchedAnchor の道の側と同じ見方 */
export function guardedPath(path: string): string | null {
  let n = posix.normalize(path.replace(/\\/g, "/")).toLowerCase();
  if (n.length > 1 && n.endsWith("/")) n = n.slice(0, -1);   // os.path.normpath drops a trailing slash / normpath は末尾の「/」を落とす
  return GUARDED.find((a) => n === a.toLowerCase() || n.endsWith("/" + a.toLowerCase())) ?? null;
}

async function main(d: Record<string, unknown>): Promise<void> {
  const tool = String(d.tool_name ?? "");
  if (d.hook_event_name !== "PreToolUse" || !["Bash", "Write", "Edit", "NotebookEdit"].includes(tool)) return;
  const inp = (d.tool_input && typeof d.tool_input === "object" ? d.tool_input : {}) as Record<string, unknown>;
  //   **The sieve looks at the path and the command only.** The content of a Write (a letter or a document naming an anchor) does not start the core
  //   **篩いは道と命令だけを見る。**Write の中身（便・文書が錨の名前を書くこと）では呼ばない（ratchetreview の査読、10-07）
  const seen = tool === "Bash" ? String(inp.command || "") : String(inp.file_path || inp.notebook_path || "");
  if (!NAMES.some((n) => seen.includes(n))) {
    //   **The calls not looked at are written too** (the denominator: without them, "0 times" cannot be read). The core is not started
    //   **見ない回も台帳に書く**（分母。書かないと「0 件」が読めない）。芯は呼ばない
    record(d, "skip", "not_anchor", { tool });
    return;
  }
  let v: { decision?: unknown; file?: unknown };
  const core = corePath();
  if (core === null) {
    //   **No core here** (an installed plugin touching an anchor-less repo). Stop only when the path hits a guarded file; a Bash command cannot
    //   be told apart, so it passes (where the core is, the core looks). The ledger keeps that the core was missing
    //   **芯が無い置き場**。止めるのは道が守る file に当たるときだけ。Bash は見分けられないので通す（芯の在る木では芯が見る）
    const hit = tool !== "Bash" ? guardedPath(seen) : null;
    if (hit === null) { record(d, "skip", "not_anchor", { tool, core: "missing" }); return; }
    v = { decision: "deny", file: hit };
  } else {
    //   **Ask the core.** If it cannot answer, throw and close (lib/gate.mts run) / **芯に聞く。**答えられなければ投げて閉じる
    const r = spawnSync("node", [core], {
      input: JSON.stringify({ tool_name: tool, tool_input: inp, transcript_path: d.transcript_path || "" }),
      encoding: "utf-8", timeout: TIMEOUT_MS,
    });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`anchor-gate core failed: rc=${r.status} ${(r.stderr || "").slice(-300)}`);
    v = JSON.parse(r.stdout);
  }
  if (v.decision === "skip") { record(d, "skip", "not_anchor", { tool }); return; }
  if (v.decision === "pass") { record(d, "pass", "allow_anchor", { tool, file: v.file ?? null }); return; }
  if (v.decision !== "deny") throw new Error(`anchor-gate core: unknown decision ${JSON.stringify(v.decision)}`);
  record(d, "deny", "anchor_edit", { tool, file: v.file ?? null });
  //   text, not textOr: an unreadable table says so, the same as the Python adapter's _msg.text / 表が読めなければそう書く（Python の口と同じ）
  deny(text("anchor-guard.anchor_edit", { file: v.file ?? null }));
}

//   Run only as the entry (lib/gate.mts compares the real paths). A crash closes (lib/gate.mts run)
//   入口のときだけ走る（実の道で比べるのは lib/gate.mts）。落ちたら閉じる（lib/gate.mts の run）
if (isEntry(import.meta.url)) await run(HOOK, main);
