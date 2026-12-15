// recall-guard — **when a reply affirms a past agreement without citing a record, stop the turn.**
// recall-guard —— **過去の合意を、記録を引かずに肯定したら、ターンを止める。**
//
//   Why. (2026-08-17) The user asked "wasn't the supervisor going to follow up on what you cannot do?" and the leader answered "そうでした".
//   It was a reconstruction from the context, not a memory: the agreement, the test and the pass were already on record, and the leader
//   built something else without connecting to them. The writer cannot tell recalling from reconstructing.
//   なぜ。（2026-08-17）利用者「あなたができないことは監督者がフォローするのではなかったでしたっけ？」に、リーダーが「そうでした。」と答えた。
//   記憶ではなく、文脈からの再構成だった。記録を見たら合意も試験も合格も既にあり、リーダーはそれに接続せず別のものを作っていた。
//   書いた本人には、思い出したのか組み立てたのかの区別がつかない。
//
//   It looks at **both** the user's question and the reply; one alone cannot decide:
//     (1) the question asks to recall      「〜でしたっけ」「覚えていますか」「前に〜しましたよね」
//     (2) the reply affirms                「そうでした」「ありました」「合意しました」
//     (3) the reply cites nothing          file:line / a mention of a record, log or history / a hedge
//   It stops only when all three hold (its predecessor put out 7±1 findings whatever the input and became noise).
//   A hedge (「確かな記憶はありません」「確かめていません」「再構成です」) passes: writing it honestly is enough.
//   利用者の問いと、リーダーの答えの**両方**を見る。片方では判定できない。①問いが想起を求めている ②答えが肯定している ③答えに引用が無い、
//   の 3 つが揃ったときだけ止める（前身は入力に関わらず 7±1 件出して雑音になった）。断り書きがあれば止めない。
//
//   UserPromptSubmit
//       When the prompt asks to recall, writes the prompt (its first 400 characters) to a mark <state>/recall/<prompt_id or session_id>.
//       問いが想起を求めていれば、問い（頭の 400 字）を印 <状態の置き場>/recall/<prompt_id か session_id> に書く。
//   Stop
//       No mark: not asked. A mark: read it and remove it (once a turn), then judge the last reply. The second Stop of the same turn
//       (stop_hook_active) is not judged and not recorded.
//       印が無ければ想起の問いではない。在れば読んで消し（1 ターンにつき 1 回）、最後の返事を判定する。同じターンの 2 回目
//       （stop_hook_active）は判定も記録もしない。
//
//   Not bound: rewordings outside the table (「その通りです」「はい、決めました」) do not hit; a citation is not checked to be the right record.
//   縛れていないもの: 表に無い言い方（「その通りです」「はい、決めました」）は当たらない。引用が本当に該当の記録かは見ていない。
//
//   Moved from recall-guard.py to TS on 2026-10-28 (the seventh gate of the move). The judging did not change. Python's re on str was
//   matched: \w is a letter, a number or "_" of any script, \d is any decimal digit, and \b is the edge of such a \w (JS's \b and \d are
//   ASCII only, so they are spelled out). The mark is read the way Python's text mode reads it (universal newlines: \r\n and \r become \n).
//   Differences left on purpose, none reachable from what Claude Code sends: a payload that is not an object (Python fell with a
//   traceback before its crash hook, rc 1; here it is an empty input), a prompt_id or session_id that is a float, a list or an object
//   (Python's str() and JSON differ, so the mark's file name differs), an integer id above 2^53 (JS numbers lose digits, so the file
//   name differs), a stop_hook_active that is an empty list or object on a crash (the shared close reads it with !!), the type name in
//   the crash text ('number' / 'object' / 'boolean' where Python says 'int' / 'dict' / 'bool'), and a prompt with a lone surrogate
//   (here it becomes U+FFFD and is written; Python could not write it and left an empty mark with no "asked" row)
//   2026-10-28 に recall-guard.py から TS に移した（門の移し替えの 7 本目）。判定は変えていない。Python の str に対する re に合わせた:
//   \w はどの文字の字・数・「_」、\d はどの十進の数字、\b はその \w の境（JS の \b・\d は ASCII だけなので書き下した）。
//   印は Python の text の読み方で読む（\r\n と \r を \n にする）。わざと残した違い（どれも Claude Code が送る入力からは届かない）:
//   object でない入力（Python は落ちる仕掛けの前に traceback で落ちて rc 1、こちらは空の入力）、小数・list・object の prompt_id・session_id
//   （Python の str() と JSON が違うので印の file 名が違う）、2^53 を超える整数の id（JS の数は桁を失うので file 名が違う）、
//   落ちたときの空の list・object の stop_hook_active（共通の close が !! で読む）、落ちたときの文の型の名（Python の 'int'・'dict'・'bool' が
//   'number'・'object'・'boolean'）、対の無い代用符号を含む問い（こちらは U+FFFD にして書く。Python は書けずに空の印を残し「asked」の行を出さない）
//
// 発見者: 利用者 —— 2026-08-17 の利用者の問い（記録を引かずに肯定した）
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { falsy, isEntry, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";

const HOOK = "recall-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
export const RULES = [
  "asked",          // the question asks to recall; the mark was put / 想起を求める問い。印を置いた
  "not_affirmed",   // asked, but the reply did not affirm / 想起の問いだったが、肯定しなかった
  "not_asked",      // no mark: the question did not ask to recall / 印が無い。想起を求める問いではなかった
  "ok",             // affirmed with a citation or a hedge / 引用したか、断ってある
  "recall",         // asked, affirmed, nothing cited: stopped / 想起の問い・肯定・引用なし。止めた
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

//   Python's \w on str: a letter, a number or "_" (str.isalnum covers the L* and N* categories). \d: a decimal digit (Nd)
//   Python の str に対する \w は字・数・「_」（str.isalnum は L* と N* の分類）。\d は十進の数字（Nd）
const W = "\\p{L}\\p{N}_";
const B = `(?:(?<=[${W}])(?![${W}])|(?<![${W}])(?=[${W}]))`;   // Python's \b / Python の \b

// (1) a question that asks to recall / ① 想起を求める問い
export const ASK = new RegExp(
  "でしたっけ|ましたっけ|でしたよね|ましたよね|覚えて(い|)ますか|"
  + "記憶(は|が)あります?か|前に(話|決|合意|言)|以前(話|決|合意|言)|"
  + "って言って(た|いた)|そんな話", "u");

// (2) a reply that affirms a past agreement / ② 過去の合意を肯定する答え
export const AFFIRM = new RegExp(
  "そうでした|そのとおりでした|その通りでした|ありました(ね|)|"
  + "合意(し(て(い|)ま|ま)した|済み)|決めて(い|)ました|"
  + "話し(て(い|)ま|ま)した|やり(取り|とり)が(あ|)りました", "u");

// (3) something like a citation (**passes**) / ③ 引用・根拠らしきもの（**あれば止めない**）
export const CITE = new RegExp(
  `[${W}./~-]+\\.(md|py|js|json|jsonl|txt|csv|ya?ml)${B}|`   // a file name / ファイル名
  + `:\\p{Nd}+${B}|${B}\\p{Nd}+行|`                         // a line number / 行番号
  + "記録|ログ|履歴|トランスクリプト|transcript|コミット|commit|"
  + "議事|申し送り|前回の(報告|md)|セッションを(読|見)", "u");

// a hedge (**passes**) / 断り書き（**あれば止めない**）
export const HEDGE = new RegExp(
  "確かな記憶(は|が)ありません|記憶では(なく|ありません)|再構成|"
  + "確かめて(い|)ません|覚えて(い|)ません|自信(は|が)ありません|"
  + "記録を(見|確かめ|引い)", "u");

/** Python's str() for the values a key can take (a float, a list or an object is written as JSON: a difference noted above) /
 *  鍵に来うる値の Python の str()（小数・list・object は JSON で書く。上の註の違い） */
const pyStr = (v: unknown): string => typeof v === "boolean" ? (v ? "True" : "False") : typeof v === "string" ? v : JSON.stringify(v) ?? "";

/** The first n code points, as Python's s[:n] / Python の s[:n] と同じく、頭の n 符号位置 */
const head = (s: string, n: number): string => [...s].slice(0, n).join("");

/** Python's `x or ""` for a value a regex is then run on: a truthy value that is not a string throws, as re.search did /
 *  Python の `x or ""`。真で文字列でない値は、re.search と同じく落ちる */
function str(v: unknown, name: string): string {
  if (falsy(v)) return "";
  if (typeof v !== "string") throw new TypeError(`expected string or bytes-like object, got '${Array.isArray(v) ? "list" : typeof v}' (${name})`);
  return v;
}

/** The mark of this turn, making its folder (a failure throws; the caller decides) / このターンの印の道。置き場を作る（落ちたら投げる） */
export function flag(d: Payload): string {
  const dir = join(stateDir(), "recall");
  mkdirSync(dir, { recursive: true });
  const id = !falsy(d.prompt_id) ? d.prompt_id : !falsy(d.session_id) ? d.session_id : "unknown";
  return join(dir, pyStr(id).replace(/[^A-Za-z0-9_-]/gu, "_"));
}

function main(d: Payload): void {
  const event = d.hook_event_name;

  // (1) whether the question asks to recall / ① 問いが想起を求めているか
  if (event === "UserPromptSubmit") {
    const p = str(d.prompt, "prompt");
    if (ASK.test(p)) {
      try {
        writeFileSync(flag(d), head(p, 400), "utf-8");
      } catch { /* as Python: the mark not written is not a crash / Python と同じく、印が書けなくても落ちない */ }
      //   Record that the mark was put: otherwise "the question did not hit" and "it hit but the reply did not affirm" cannot be told apart
      //   印を置いたことを残す。残さないと「問いが当たらなかった」のか「当たったが答えが肯定しなかった」のかを、後から区別できない
      record(d, "pass", "asked", { asked: head(p, 120) });
    }
    return;
  }

  // (2)(3) whether the reply affirms and cites nothing / ②③ 答えが肯定していて、引用が無いか
  if (event !== "Stop" || !falsy(d.stop_hook_active)) return;

  const f = flag(d);   // outside a try, as Python: a folder that cannot be made is a crash, and a crash at Stop blocks / Python と同じく try の外
  if (!existsSync(f)) {
    record(d, "skip", "not_asked");   // the denominator: not a question that asks to recall / 分母: 想起を求める問いではなかった
    return;
  }
  let asked = "";
  try {
    //   Python's text mode reads with universal newlines / Python の text の読み方（\r\n と \r を \n に）
    asked = UTF8.decode(readFileSync(f)).replace(/\r\n?/gu, "\n");
  } catch { /* unreadable: an empty question, as Python / 読めなければ空の問い（Python と同じ） */ }
  try {
    rmSync(f);   // **once a turn** / **1 ターンにつき 1 回だけ**
  } catch { /* as Python's OSError / Python の OSError と同じ */ }

  const msg = str(d.last_assistant_message, "last_assistant_message");
  if (!AFFIRM.test(msg)) {
    record(d, "pass", "not_affirmed");   // **asked to recall, but did not affirm** / **想起の問いだったが、肯定しなかった**
    return;
  }
  if (CITE.test(msg) || HEDGE.test(msg)) {
    record(d, "pass", "ok");             // **cited, or hedged** / **引用したか、断ってある**
    return;
  }

  record(d, "deny", "recall", { asked: head(asked, 120) });
  process.stdout.write(JSON.stringify({ decision: "block", reason: text("recall-guard.recall", { asked: head(asked, 160) }) }) + "\n");
}

//   Exported on its own line for test_gate_recall.ts, which calls it in its own process. The contract test finds `function main(` at the
//   start of a line to break the gate on purpose, so the declaration stays as it is
//   test_gate_recall.ts が同じ process の中で呼ぶので、別の行で export する。契約試験は門をわざと落とすために行頭の `function main(` を探すので、宣言はそのまま
export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
