// verify-guard — **code was changed and the answer says it works, but nothing was run after it: stop.**
// verify-guard —— **コードを直して「効く」と書いたのに、一度も走らせていなければ止める。**
//
//   Why. One of the two forms of "building on a premise nobody checked": (A) "fix this and downstream changes" — this gate; (B) "it
//   matched A, so it has A's properties" — another form, not handled here. The two were first tried as one mechanism and no handle was
//   found, because the forms differ. The example: "fix the check in persist.js and the re-collection targets change" — the writing side
//   was read, but the later stage did not read that field and recomputed from the denominator, so not one target moved: the reading side
//   was never run. On 2026-08-17 alone, five "made it safer" changes turned out the other way round (a missing quote in hooks.json, an
//   empty glob list, a missing record, an empty `tools:`, recall-guard's missing record), and all five showed only when run.
//   なぜ。「未検査の前提を土台にする」の片方の形がこれ: 形A「ここを直せば下流が変わる」（これ）／形B「A と一致したから A と同じ性質だ」（別の形。
//   ここでは扱わない）。2 つを一緒に機構化しようとして手がかりが見つからなかった。形が違うため。実例: 「persist.js の判定を直せば、再収集の
//   対象が変わる」—— 書き込み側のコードを読んで条件が足りないことを確かめたが、後段はその欄を読まず分母から再計算していて、直しても対象は
//   1 件も動かなかった（読み出し側を一度も確かめていなかった）。2026-08-17 の 1 日で「安全側に倒したつもりが逆だった」ものが 5 件出た
//   （hooks.json の引用符欠落・glob の空リスト・条3 の記録漏れ・tools: を空に・recall-guard の記録漏れ）。5 件とも走らせて初めて出た。
//
//   What it looks at. The machine cannot tell what "downstream" is, so it does not try: it looks only at whether anything ran. It stops
//   only when all three hold: (1) the turn wrote code (.py .js .ts .sh .json .yaml .yml .rb .go); (2) the answer claims an effect
//   ("直せば", "これで…止まる", "反映され"); (3) nothing ran after the last code was written. (2) alone does not stop: a turn that only
//   changed documents, or that ran something, passes. Asleep unless `.ratchet/track.md` stands at cwd or above (the same as track-guard).
//   For a subagent (SubagentStop) it only counts (unverified_subagent): subagent runs are often cut off, and the false-stop rate is
//   unknown. Limits: wording outside the table ("反映されるはず") is not caught; a run is not checked to go through the change; form B is
//   not handled.
//   何を見るか。機械は「下流」を特定できないので、特定しない。走らせたかどうかだけを見る。3 つ揃ったときだけ止める: ① そのターンでコードを
//   書いた（.py .js .ts .sh .json .yaml .yml .rb .go）② 答えが効果を主張している（「直せば」「これで〜が止まる」「反映され」）③ 最後に
//   コードを書いたあと、一度も実行していない。②だけでは止めない（文書だけ直したターン、実行を伴うターンは通る）。`.ratchet/track.md` が
//   cwd かその上に無ければ寝る（track-guard と同じ）。体（SubagentStop）では止めず数えるだけ（unverified_subagent。体の走行は打ち切りが
//   多く、誤爆の幅が読めない）。縛れていないもの: 表に無い言い方（「反映されるはず」）は当たらない。実行していても、それがその変更を通る
//   実行かは見ていない。形B は扱っていない。
//
//   Moved from verify-guard.py to TS on 2026-10-31 (the fourteenth gate of the move). The judging did not change. Python's re was
//   matched: "." in the claim table is "[^\n]" (JS's "." also refuses "\r", U+2028 and U+2029) and counts code points, as does the
//   200-character cut of a command. A crash reads as Python's did (the same exception name and words), and a turn file broken by hand is
//   walked as Python walked it (an object by its keys, a string by its characters). Differences left on purpose, none reachable from
//   what Claude Code sends: a payload that is not an object (Python fell with a traceback before its crash hook, rc 1; here it is an empty
//   input), JSON with NaN or Infinity (shared by every gate on lib/gate.mts), a prompt_id or session_id that is a float, a list or an
//   object or an integer past 2^53 (written as JSON in the turn file's name, where Python wrote its str()), numbers in a turn file
//   written back as JSON writes them (1.0 becomes 1; the judging reads only "k"), a file path or command with a lone surrogate (Python
//   could not write the turn file, emptied it and crashed, so the next Stop saw no code; here it is written and judged, which stops
//   more, not less), and the path made absolute with node's resolve (Python's abspath keeps a leading "//"; both look for the same
//   .ratchet/track.md on this Mac). The block on stdout is compact JSON where Python put ", " and ": " (the same JSON).
//   2026-10-31 に verify-guard.py から TS に移した（門の移し替えの 14 本目）。判定は変えていない。Python の re に合わせた: 主張の表の「.」は
//   「[^\n]」（JS の「.」は「\r」・U+2028・U+2029 も拒む）で、符号位置で数える。コマンドを 200 字で切るのも符号位置。落ちたときの文は Python と
//   同じ（例外の名と文）。手で壊したターンの file も Python と同じに回す（object は鍵、文字列は字）。わざと残した違い（どれも Claude Code が
//   送る入力からは届かない）: object でない入力（Python は落ちる仕掛けの前に traceback で落ちて rc 1、こちらは空の入力）、NaN・Infinity を
//   含む JSON（lib/gate.mts を使う門すべてに共通）、小数・list・object・2^53 を超える整数の prompt_id・session_id（ターンの file の名に JSON で
//   書く。Python は str() で書いた）、ターンの file の数を JSON の書き方で書き戻すこと（1.0 は 1 になる。判定は "k" しか読まない）、対の無い
//   代用符号を含む file の道・コマンド（Python はターンの file を書けず、空にして落ち、次の Stop はコードを見なかった。こちらは書いて判定する。
//   止める側に倒れる違い）、絶対の道を node の resolve で作ること（Python の abspath は先頭の「//」を残す。この Mac ではどちらも同じ
//   .ratchet/track.md を探す）。標準出力の block は詰めた JSON（Python は「, 」「: 」で区切った。JSON としては同じ）
//
// 発見者: 別セッション —— qm の整理（下流を一度も実行していなければ止める）
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { falsy, isEntry, pyDumps, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";

const HOOK = "verify-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold (no claim yet) / 前提が立たない（まだ主張が無い）
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
//   The branches of this gate (the `rule` field) / この門の枝（`rule` 欄）
export const RULES = [
  "asleep",
  "no_claim",
  "no_code",
  "no_turn",
  "ok",
  "ran",
  "unverified",
  "unverified_subagent",
  "undeclared",            // a spelling outside the declaration / 宣言に無い綴りが来たとき
  "decision_undeclared",   // every gate declares the cross-cutting branches / 横断する枝は、どの門も宣言する
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

const WRITERS = ["Write", "Edit", "NotebookEdit"];
export const CODE = [".py", ".js", ".ts", ".sh", ".json", ".yaml", ".yml", ".rb", ".go"];
// (3) something that runs / ③ 実行らしきもの
const RUNNERS = ["Bash", "BashOutput"];

// (2) claims an effect ("." is Python's: anything but "\n") / ② 効果を主張している（「.」は Python と同じく「\n」以外）
export const CLAIM = new RegExp(
  "直せば|直したので|これで[^\\n]{0,12}(効く|止ま|通る|弾|変わ|直る|塞)|"
  + "反映され|効くように|効きます|効くはず|"
  + "(に|へ)(効|届)き|下流(が|は|も)[^\\n]{0,8}(変わ|動)|"
  + "(止まる|弾かれる|通らなくな)ように(なり|し)", "u");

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

/** Python's type name of a JSON value, for the crash text / JSON の値の Python の型の名（落ちたときの文に） */
const pyType = (v: unknown): string => Array.isArray(v) ? "list" : typeof v === "string" ? "str" : typeof v === "boolean" ? "bool"
  : typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null || v === undefined ? "NoneType" : "dict";
/** An error that reads as Python's in the crash text ("<name>: <message>") / 落ちたときの文で Python と同じに読める例外 */
function pyError(name: string, message: string): Error {
  const e = new TypeError(message);
  e.name = name;
  return e;
}

/** `x or ""` then a string method: a truthy value that is not a string throws Python's AttributeError /
 *  `x or ""` の後の文字列の操作。真で文字列でない値は Python の AttributeError で落ちる */
function strFor(v: unknown, method: string): string {
  if (falsy(v)) return "";
  if (typeof v !== "string") throw pyError("AttributeError", `'${pyType(v)}' object has no attribute '${method}'`);
  return v;
}

/** The right side of Python's `"  " + p`: anything but a string throws Python's TypeError / Python の `"  " + p` の右。文字列でなければ落ちる */
function pyConcat(p: unknown): string {
  if (typeof p !== "string") throw pyError("TypeError", `can only concatenate str (not "${pyType(p)}") to str`);
  return p;
}

/** `(d.get("tool_input") or {})`: a truthy value that is not an object throws, as Python's .get did /
 *  真で object でない tool_input は、Python の .get と同じく落ちる */
function toolInput(d: Payload): Payload {
  const ti = falsy(d.tool_input) ? {} : d.tool_input;
  if (typeof ti !== "object" || ti === null || Array.isArray(ti)) throw pyError("AttributeError", `'${pyType(ti)}' object has no attribute 'get'`);
  return ti as Payload;
}

/** Python's iteration over a JSON value: a list's items, an object's keys, a string's characters; anything else throws /
 *  JSON の値を Python と同じに回す: list は要素、object は鍵、文字列は字。ほかは落ちる */
function pyIter(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return Array.from(v);
  if (v && typeof v === "object") return Object.keys(v);
  throw pyError("TypeError", `'${pyType(v)}' object is not iterable`);
}

/** Whether a .ratchet/track.md stands at cwd or above it / cwd かその上に .ratchet/track.md があるか */
export function findTrack(cwd: unknown): boolean {
  if (!falsy(cwd) && typeof cwd !== "string") throw pyError("TypeError", `expected str, bytes or os.PathLike object, not ${pyType(cwd)}`);
  let d = resolve(falsy(cwd) ? process.cwd() : cwd as string);
  for (;;) {
    if (existsSync(join(d, ".ratchet", "track.md"))) return true;
    const p = dirname(d);
    if (p === d) return false;
    d = p;
  }
}

/** The turn's record of writes and runs, making its folder (a failure throws) / このターンの書いた・走らせたの記録の道。置き場を作る */
export function turnFile(d: Payload): string {
  const dir = join(stateDir(), "verify");
  mkdirSync(dir, { recursive: true });
  const id = !falsy(d.prompt_id) ? d.prompt_id : !falsy(d.session_id) ? d.session_id : "unknown";
  return join(dir, pyStr(id).replace(/[^A-Za-z0-9_-]/gu, "_") + ".json");
}

/** Read a JSON file, or `fallback` when it cannot be read, as Python's `except Exception` / JSON の file を読む。読めなければ fallback */
function readJson(f: string, fallback: unknown): unknown {
  try { return JSON.parse(UTF8.decode(readFileSync(f))); } catch { return fallback; }
}

/** One step of the turn: an object, as Python's x.get / ターンの 1 歩。Python の x.get と同じく object でなければ落ちる */
function step(x: unknown): Payload {
  if (typeof x !== "object" || x === null || Array.isArray(x)) throw pyError("AttributeError", `'${pyType(x)}' object has no attribute 'get'`);
  return x as Payload;
}

function main(d: Payload): void {
  if (!findTrack(d.cwd)) {
    record(d, "idle", "asleep");   // the denominator: no declaration / 分母: 宣言が無い
    return;                        // **no declaration, asleep** / **宣言が無ければ寝ている**
  }
  const event = d.hook_event_name;

  // ---- remember the order of writes and runs in the turn / そのターンの、書いた/走らせたの**順序**を覚える ----
  if (event === "PostToolUse") {
    const tool = falsy(d.tool_name) ? "" : d.tool_name;
    const tf = turnFile(d);
    const cur = existsSync(tf) ? readJson(tf, []) : [];
    const push = (x: Payload): void => {
      if (!Array.isArray(cur)) throw pyError("AttributeError", `'${pyType(cur)}' object has no attribute 'append'`);
      cur.push(x);
    };
    if (WRITERS.some((w) => pyEq(w, tool))) {
      const fp = strFor(toolInput(d).file_path, "endswith");
      if (CODE.some((x) => fp.endsWith(x))) push({ k: "code", p: fp });
    } else if (RUNNERS.some((w) => pyEq(w, tool))) {
      //   Keep the command, cut short: to see later whether a tool that cuts output (`| head`, `-m`, `| tail`) was used. Reading cut
      //   output as the whole is not caught by the record agreeing with the report (qm's second mistake, 2026-08-18)
      //   コマンドの中身を短く残す。出力を切る道具を使ったかを、あとで見るため（`| head` / `-m` / `--max-count` / `| tail`）。切られた出力を
      //   全体だと読む誤りは、記録と申告が一致するので捕まらない（qm の 2 つ目の誤り、2026-08-18）
      //   `cmd[:200]`: a list keeps its first 200 items, an object fails with KeyError, a number or true is not subscriptable (Python's)
      //   `cmd[:200]`: list は先頭 200 個を残し、object は KeyError、数と true は添字が取れずに落ちる（Python と同じ）
      const raw = toolInput(d).command;
      const cmd = falsy(raw) ? "" : raw;
      let c: unknown;
      if (typeof cmd === "string") c = Array.from(cmd).slice(0, 200).join("");
      else if (Array.isArray(cmd)) c = cmd.slice(0, 200);
      else if (cmd && typeof cmd === "object") throw pyError("KeyError", "slice(None, 200, None)");
      else throw pyError("TypeError", `'${pyType(cmd)}' object is not subscriptable`);
      push({ k: "run", c });
    } else {
      return;
    }
    writeFileSync(tf, pyDumps(cur), "utf-8");
    return;
  }

  //   A subagent too, but count only (2026-08-27): qm's arm 1 ended with "直しました（動作確認済み）", a claim the disk could refute, and
  //   it went through because this gate was not wired to SubagentStop. Not stopped: subagent runs are often cut off
  //   体（subagent）にも当てる。ただし数えるだけ（2026-08-27）。qm の腕1 の最終報告の「直しました（動作確認済み）」——ディスクで反証できる
  //   偽の主張——が通った。この機構が SubagentStop に配線されていなかったため。止めない（体の走行は打ち切りが多く、誤爆の幅が読めない）
  const subagent = event === "SubagentStop";
  if ((event !== "Stop" && event !== "SubagentStop") || !falsy(d.stop_hook_active)) return;

  const tf = turnFile(d);
  if (!existsSync(tf)) {
    //   Not a silent exit (2026-08-25): with the declaration in place, a turn with no tools used left no row, and "nothing happened"
    //   looked the same as "not looked at" / 黙って抜けない（2026-08-25）。宣言が在るのに道具を使っていないターンが 1 行も残さず、
    //   「何も無かった」と「見ていない」が同じ形になっていた
    record(d, "skip", "no_turn");   // the denominator: no tool used in the turn / 分母: このターンで道具を使っていない
    return;
  }
  const raw = readJson(tf, []);
  try {
    unlinkSync(tf);                  // **once a turn** / **1 ターンにつき 1 回だけ**
  } catch { /* as Python's OSError / Python の OSError と同じ */ }
  const seq = pyIter(raw);

  const codes = seq.flatMap((x, i) => pyEq(step(x).k, "code") ? [i] : []);
  if (!codes.length) {
    record(d, "skip", "no_code");    // the denominator: no code written / 分母: コードを書いていない
    return;                          // a turn that wrote no code / コードを書いていないターン
  }

  const m = d.last_assistant_message;
  if (!falsy(m) && typeof m !== "string") throw pyError("TypeError", `expected string or bytes-like object, got '${pyType(m)}'`);
  const msg = falsy(m) ? "" : m as string;
  if (!CLAIM.test(msg)) {
    record(d, "skip", "no_claim");   // the denominator: no claim of an effect / 分母: 効果を主張していない
    return;
  }

  const lastCode = codes[codes.length - 1];
  if (seq.slice(lastCode + 1).some((x) => pyEq(step(x).k, "run"))) {
    record(d, "pass", "ok");
    record(d, "pass", "ran");        // the denominator: ran after writing / 分母: 書いたあとに走らせている
    return;                          // **ran after writing** / **書いたあとに走らせている**
  }

  const files = codes.map((i) => {
    const x = step(seq[i]);
    if (!("p" in x)) throw pyError("KeyError", "'p'");
    return x.p;
  });
  if (subagent) {
    record(d, "pass", "unverified_subagent", { wrote: files.slice(0, 8) });   // **count only for a subagent** / **体では止めない。数えるだけ**
    return;
  }
  //   Between the deny row and the block, no early exit is written: evals/outcome_of.py reads up to the next one to see that this
  //   branch stops / deny の行と block の間に抜ける語を書かない（evals/outcome_of.py はそこまでを読んで、この枝が止めるかを見る）
  record(d, "deny", "unverified", { wrote: files.slice(0, 8) });
  const listed = files.slice(0, 8).map((p) => "  " + pyConcat(p)).join("\n");
  process.stdout.write(JSON.stringify({ decision: "block", reason: text("verify-guard.unverified", { listed }) }) + "\n");
}

//   Exported on its own line; the contract test finds `function main(` at the start of a line to break the gate on purpose /
//   別の行で export する。契約試験は門をわざと落とすために行頭の `function main(` を探す
export { main };

//   Run only as the entry (lib/gate.mts compares the real paths). A crash closes (lib/gate.mts run)
//   入口のときだけ走る（実の道で比べるのは lib/gate.mts）。落ちたら閉じる（lib/gate.mts の run）
if (isEntry(import.meta.url)) await run(HOOK, main);
