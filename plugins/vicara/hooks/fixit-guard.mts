// fixit-guard — **when the reply admits its own failure and the turn touched no mechanism, stop the turn.**
// fixit-guard —— **自分の失敗を認めたのに、機構を 1 つも触っていなければ、ターンを止める。**
//
//   Why. On 2026-08-17 the user asked "wasn't the supervisor going to follow up on what you cannot do?". Just before, the leader had
//   counted its own failures and proposed to fix the reviewer's format and add a principle to the docs: "I will be careful next time".
//   **A leader with a long context broke the discipline it wrote itself 8 times** (as of 2026-08-16). After it became a mechanism, 10 of
//   24 rules fired and it stopped 108 times. Fixing in prose does not work.
//   なぜ。2026-08-17、利用者「あなたができないことは監督者がフォローするのではなかったでしたっけ？」。その直前、リーダーは自分の失敗を数え上げた
//   うえで、査読者の書式を直す・原則を docs に書き足す、という「次から自分が気をつける」形の案を出していた。**長く走った文脈のリーダーは、
//   自分で書いた規律を 8 回破った**（2026-08-16 時点）。機構にしたあとは、24 種の規則のうち 10 種が発火し、止めた回数は 108 件。散文で直しても効かない。
//
//     (1) the reply **admits its own failure**      「私の誤り」「破りました」「見落としていました」
//     (2) the turn wrote **documents only**         only .md / .txt / .rst / .adoc
//     (3) no mechanism was touched                  nothing under hooks/ or tests/, no *.py *.js *.ts *.sh *.json *.yml
//     → it stops only when all three hold
//     ① 答えが**自分の失敗を認めている**  ② そのターンで触ったのが**文書だけ**  ③ 機構を 1 つも触っていない → 3 つ揃ったときだけ止める
//
//   **Fixing only a document is sometimes right** (a record of a finding, a correction of the history), so after the stop, writing
//   "a record is enough" goes on. **The aim is not to let it go on silently.**
//   **文書だけを直すのが正しい場面もある**（発見の記録、経緯の訂正）。だから止めたあとに「記録だけでよい」と書けば進める。**黙って進ませないことが目的。**
//
//   PostToolUse: remembers the files written in the turn (Write / Edit / NotebookEdit) in <state>/fixit/<prompt_id or session_id>.json.
//   Stop: reads the list and removes it (once a turn), then judges the last reply.
//   **The declaration is the trigger**, the same as track-guard: with no .ratchet/track.md above cwd it does nothing.
//   Not bound: rewordings outside the table (「至らなかった」) do not hit; whether a touched hook is a real fix is not checked.
//   PostToolUse: そのターンで書いた file を <状態の置き場>/fixit/<prompt_id か session_id>.json に覚える。Stop: 読んで消し（1 ターンにつき 1 回）、
//   最後の返事を判定する。**宣言が引き金**（track-guard と同じ。cwd の上に .ratchet/track.md が無ければ何もしない）。
//   縛れていないもの: 表に無い言い方（「至らなかった」）は当たらない。hooks を触っていても、それが本当に効く修正かは見ていない。
//
//   Moved from fixit-guard.py to TS on 2026-10-28 (the ninth gate of the move). The judging did not change. Python's re on str was
//   matched: "." does not match only "\n" (JS's "." also skips \r, U+2028 and U+2029), and "$" also matches before a "\n" at the end. A
//   file path already in the list is found with Python's equality (1 equals true), and the list is written in Python's json.dumps form.
//   Differences left on purpose, none reachable from what Claude Code sends: a payload that is not an object (Python fell with a traceback
//   before its crash hook, rc 1; here it is an empty input), a prompt_id, session_id or file_path that is a float, a list or an object
//   (Python's str() and json differ, so the file name or the list differs), a turn file that is JSON but not a list or holds NaN (written
//   by hand), a stop_hook_active that is an empty list or object on a crash (the shared close reads it with !!), the type name in the
//   crash text, and a file path with a lone surrogate (Python could not write the list and left it empty)
//   2026-10-28 に fixit-guard.py から TS に移した（門の移し替えの 9 本目）。判定は変えていない。Python の str に対する re に合わせた:
//   「.」は「\n」だけを外す（JS の「.」は \r・U+2028・U+2029 も外す）、「$」は末尾の「\n」の前でも当たる。一覧に在る file の道は Python の等しさで
//   探し（1 と true は等しい）、一覧は Python の json.dumps の形で書く。わざと残した違い（どれも Claude Code が送る入力からは届かない）:
//   object でない入力（Python は落ちる仕掛けの前に traceback で落ちて rc 1、こちらは空の入力）、小数・list・object の prompt_id・session_id・
//   file_path（Python の str() と json が違うので、file 名か一覧が違う）、JSON だが list でない・NaN を含むターンの file（手で書いたもの）、
//   落ちたときの空の list・object の stop_hook_active（共通の close が !! で読む）、落ちたときの文の型の名、対の無い代用符号を含む file の道
//   （Python は一覧を書けずに空のまま残す）
//
// 発見者: 利用者 —— 2026-08-17「あなたができないことは監督者がフォローするのでは？」
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { falsy, isEntry, pyDumps, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";

const HOOK = "fixit-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
export const RULES = [
  "asleep",
  "fixit",
  "no_admit",
  "no_write",
  "ok",
  "other",
  "touched",
  "undeclared",   // a spelling not declared / 宣言に無い綴りが来たとき
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

const WRITERS = ["Write", "Edit", "NotebookEdit"];
export const DOCS = [".md", ".txt", ".rst", ".adoc"];

// (1) admits its own failure / ① 自分の失敗を認めている
export const ADMIT = new RegExp(
  "私の(誤り|失敗|落ち度|見落とし|抜け)|"
  + "(破|外し|間違え|取り違え|見落と)[^。]{0,6}(ました|ています|ていました)|"
  + "同じ(誤り|失敗|形)を(また|繰り返)|"
  + "[0-9０-９]+回目|自分で[^\\n]{0,8}破", "u");

// (3) something like a mechanism (Python's "$" also matches before a final "\n") / ③ 機構らしきもの（Python の「$」は末尾の「\n」の前でも当たる）
export const MECH = /(^|\/)(hooks|tests)\/|\.(py|js|ts|sh|json|ya?ml)(?=\n?$)/u;

/** Python's str() for the values a key can take (a float, a list or an object is written as JSON: a difference noted above) /
 *  鍵に来うる値の Python の str()（小数・list・object は JSON で書く。上の註の違い） */
const pyStr = (v: unknown): string => typeof v === "boolean" ? (v ? "True" : "False") : typeof v === "string" ? v : JSON.stringify(v) ?? "";

/** Python's == on JSON values: true equals 1, a list equals a list item by item / JSON の値の Python の ==（true と 1 は等しい） */
function pyEq(a: unknown, b: unknown): boolean {
  const n = (v: unknown): unknown => typeof v === "boolean" ? Number(v) : v;
  a = n(a);
  b = n(b);
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in (b as object) && pyEq((a as Payload)[k], (b as Payload)[k]));
  }
  return a === b;
}

/** A string value for string work: a truthy value that is not a string throws, as Python's str methods did /
 *  文字列の操作に渡す値。真で文字列でない値は、Python の文字列の操作と同じく落ちる */
function str(v: unknown, name: string): string {
  if (falsy(v)) return "";
  if (typeof v !== "string") throw new TypeError(`expected string or bytes-like object, got '${Array.isArray(v) ? "list" : typeof v}' (${name})`);
  return v;
}

/** A path in the list: what is not a string throws, as Python's re.search and str.endswith did /
 *  一覧の道。文字列でなければ、Python の re.search・str.endswith と同じく落ちる */
function path(p: unknown): string {
  if (typeof p !== "string") throw new TypeError(`expected string or bytes-like object, got '${Array.isArray(p) ? "list" : typeof p}' (path)`);
  return p;
}

/** Whether a .ratchet/track.md stands at cwd or above it / cwd かその上に .ratchet/track.md があるか */
export function findTrack(cwd: unknown): boolean {
  let d = resolve(str(cwd, "cwd") || process.cwd());
  for (;;) {
    if (existsSync(join(d, ".ratchet", "track.md"))) return true;
    const p = dirname(d);
    if (p === d) return false;
    d = p;
  }
}

/** The turn's list of written files, making its folder (a failure throws) / このターンに書いた file の一覧の道。置き場を作る（落ちたら投げる） */
export function turnFile(d: Payload): string {
  const dir = join(stateDir(), "fixit");
  mkdirSync(dir, { recursive: true });
  const id = !falsy(d.prompt_id) ? d.prompt_id : !falsy(d.session_id) ? d.session_id : "unknown";
  return join(dir, pyStr(id).replace(/[^A-Za-z0-9_-]/gu, "_") + ".json");
}

/** Read a JSON file, or `fallback` when it cannot be read, as Python's `except Exception` / JSON の file を読む。読めなければ fallback */
function readJson(f: string, fallback: unknown): unknown {
  try { return JSON.parse(UTF8.decode(readFileSync(f))); } catch { return fallback; }
}

function main(d: Payload): void {
  if (!findTrack(d.cwd)) {
    record(d, "idle", "asleep");   // the denominator: no declaration / 分母: 宣言が無い
    return;                        // **no declaration, asleep** / **宣言が無ければ寝ている**
  }
  const event = d.hook_event_name;

  // ---- remember what the turn wrote / そのターンで何を書いたかを覚える ----
  if (event === "PostToolUse") {
    if (!WRITERS.some((w) => pyEq(w, d.tool_name))) return;
    const ti = falsy(d.tool_input) ? {} : d.tool_input;
    if (!ti || typeof ti !== "object" || Array.isArray(ti)) throw new TypeError("'tool_input' object has no attribute 'get'");
    const fp = (ti as Payload).file_path;
    if (falsy(fp)) return;
    const tf = turnFile(d);
    const cur = existsSync(tf) ? readJson(tf, []) : [];
    if (!Array.isArray(cur)) throw new TypeError("the turn file is not a list");   // a difference noted above / 上の註の違い
    if (!cur.some((x) => pyEq(x, fp))) {
      cur.push(fp);
      writeFileSync(tf, pyDumps(cur), "utf-8");
    }
    return;
  }

  if (event !== "Stop" || !falsy(d.stop_hook_active)) return;

  const tf = turnFile(d);
  if (!existsSync(tf)) {
    record(d, "skip", "no_write");   // the denominator: nothing written / 分母: 何も書いていない
    return;                          // a turn that wrote nothing / 何も書いていないターン
  }
  const wrote = readJson(tf, []);
  try {
    unlinkSync(tf);                  // **once a turn** / **1 ターンにつき 1 回だけ**
  } catch { /* as Python's OSError / Python の OSError と同じ */ }

  const msg = str(d.last_assistant_message, "last_assistant_message");
  if (!ADMIT.test(msg)) {
    record(d, "pass", "no_admit");
    return;
  }
  if (!Array.isArray(wrote)) throw new TypeError("the turn file is not a list");   // a difference noted above / 上の註の違い

  if (wrote.some((p) => MECH.test(path(p)))) {
    record(d, "pass", "ok", { wrote: wrote.slice(0, 8) });
    record(d, "note", "touched");    // the denominator: a mechanism was touched / 分母: 機構を触っている
    return;                          // **a mechanism was touched** / **機構を触っている**
  }

  if (!wrote.some((p) => DOCS.some((x) => path(p).endsWith(x)))) {
    record(d, "skip", "other", { wrote: wrote.slice(0, 8) });
    record(d, "skip", "other");      // the denominator: neither a document nor a mechanism / 分母: 文書でも機構でもない
    return;                          // neither: not judged / 文書でも機構でもない。判断しない
  }

  record(d, "deny", "fixit", { wrote: wrote.slice(0, 8) });
  const listed = wrote.slice(0, 8).map((p) => "  " + p).join("\n");
  process.stdout.write(JSON.stringify({ decision: "block", reason: text("fixit-guard.fixit", { listed }) }) + "\n");
}

//   Exported on its own line for test_gate_fixit.ts, which calls it in its own process. The contract test finds `function main(` at the
//   start of a line to break the gate on purpose, so the declaration stays as it is
//   test_gate_fixit.ts が同じ process の中で呼ぶので、別の行で export する。契約試験は門をわざと落とすために行頭の `function main(` を探すので、宣言はそのまま
export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
