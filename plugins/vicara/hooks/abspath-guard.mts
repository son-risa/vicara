// abspath-guard — **do not let a path that works only on this machine be written into what we hand out.**
// abspath-guard —— **配布物に、この機械でしか通らないパスを書かせない。**
//
//   Why. check_skill's ABS_PATH fails **after** writing; nothing stopped it before. Counting this session's record (36,484 lines in all),
//   we stepped on it **13 times** (2026-08-13 three times, 08-14 once, 08-15 once, 08-18 once, 08-19 twice, **08-20 five times**). **It grew
//   day by day**, and each time we settled for "be careful". The most frequent recorded lapse, far past P18's bar (made a mechanism at 3).
//   なぜ要るか: check_skill の ABS_PATH は**書いたあと**に落ちる。書く前には止まらない。このセッションの記録（全36,484行）を数えると
//   **13回**踏んでいる（08-13 に3回／08-14 に1回／08-15 に1回／08-18 に1回／08-19 に2回／**08-20 に5回**）。**日を追うごとに増えている。**
//   しかも毎回「気をつける」で済ませていた。記録された失念の中で**最多**であり、P18（3回で機構化）の基準を大きく超える。
//
//   What it does. On **PreToolUse** of Write / Edit / NotebookEdit it reads what is about to be written, with **the same patterns as
//   check_skill** (one copy of the rules): a home directory's absolute path (/Users/<someone>/, /home/<someone>/; **`~/<x>` was dropped on
//   2026-09-02**: it names no user, and in measurement it stopped a legitimate use 0 times; the reason is in check_skill.py's comment)
//   and a path to another skill (.claude/skills/<name>). `allow ABS_PATH` passes, as in the checker.
//   何をするか: Write / Edit / NotebookEdit の **PreToolUse** で、書こうとしている中身を見る。**check_skill と同じ形**を使う（規則を二重に
//   持たない）: ホームディレクトリの絶対パス（/Users/<誰か>/・/home/<誰か>/。**`~/<何か>` は 2026-09-02 に外した** —— 利用者を名指ししない。
//   実測で正当な用途を止めた実績 0 件。理由は check_skill.py の註）と、他スキルへのパス参照（.claude/skills/<名前>）。`allow ABS_PATH` は
//   検査器と同じく通す。
//
//   The same scope as the checker: check_skill walks **only folders under one that holds SKILL.md**; anything else (under plugins/ …) is
//   out of its scope, so **it is not refused here either**. Otherwise this gate would refuse what the checker passes.
//   範囲を検査器と揃える: check_skill が走査するのは **SKILL.md を持つディレクトリの配下**だけ。それ以外（plugins/ の下など）は対象外
//   なので、**ここでも弾かない。**揃えないと、検査器が通すものをこちらが弾く。
//
//   A foreign script (2026-08-22). Not from a file but **from the writer's generation**: all 5 measured cases were a Japanese word about
//   to be written that **turned into a synonym in another language** (измерить = 測る / файл = ファイル / читать = 読む / транс = トランス /
//   방향 = 方向). **There is no source, so nothing to delete at the source**; the only place to stop it is **before writing**. `транс` stayed
//   5 days in a live regex of recall-guard.py, a dead branch that matched neither Japanese nor English; `방향` was there from the first
//   version (2026-08-12). **Both passed silently; only a human reading found them.** `allow ALLOW_SCRIPT` passes (a separate decision).
//   意図しない文字体系の混入（2026-08-22）: 出所はファイルではない。**書く側の生成である。**実測 5 件は、すべて「その場で書こうとした
//   日本語の語」が**別の言語の同義語に置き換わった**もの（измерить = 測る ／ файл = ファイル ／ читать = 読む ／ транс = トランス ／
//   방향 = 方向）。**参照元が無いので、消す元も無い。**止めるなら**書く手前**しかない。`транс` は recall-guard.py の**生きた正規表現**に
//   5 日間残っていた（日本語にも英語にも当たらない死んだ枝）。`방향` は初版（2026-08-12）から残っていた。**どちらも黙って通る。人が
//   読まないと見つからない。** `allow ALLOW_SCRIPT` で通す（パスの話とは別の判断）。
//
//   The end point (2026-08-21). PreToolUse sees Write / Edit / NotebookEdit only; **a Bash heredoc (`cat >> doc.md <<EOF`) and `sed -i`
//   slip through** — on the day the mechanism came in we stepped on that **3 times**. Closing tools one by one never ends, so **the end
//   point closes it**: on Stop, the skill documents changed in the working tree are read. The repo above cwd is read, and **this gate's own
//   home too, but only in a turn that named a path inside it** (2026-08-24: cwd was <home>/Desktop, not a repo, and the ledger said
//   `ok_at_stop {files: 0}` — readable only because the denominator was there; and reading the home unconditionally made an evaluation
//   body's Stop see this repo's uncommitted state, a structural false positive). PostToolUse keeps the mark of "named the home this turn".
//   終了点（2026-08-21）: PreToolUse は Write / Edit / NotebookEdit しか見ない。**Bash のヒアドキュメント（`cat >> doc.md <<EOF`）も
//   `sed -i` も通り抜ける。**機構を入れた当日に**3回**それで踏んだ。道具を 1 つずつ塞ぐと足し算が終わらないので、**終了点で塞ぐ**:
//   Stop で、作業ツリーで変わったスキルの文書を読む。cwd の上の repo を見て、**この機構自身の家も、そのターンで家の中の道を名指した
//   ときだけ**見る（2026-08-24: cwd が <ホーム>/Desktop で repo でなく、台帳には `ok_at_stop {files: 0}` —— 分母を足しておいたので読めた。
//   家を無条件に見ると、評価の体の Stop が、こちらの repo の未コミット状態を見る —— 構造上の偽陽性）。「このターンで家を名指した」の印は
//   PostToolUse が溜める。
//
//   Fail-closed: when what the judgment needs cannot be read, the scope check counts the path as inside (deny side); a crash closes
//   (lib/gate.mts run). 判定に必要なものが読めないときは、範囲の判定は「対象」とみなす（deny の側）。落ちたら閉じる（lib/gate.mts の run）。
//
//   Moved from abspath-guard.py to TS on 2026-11-02 (the twenty-first gate of the move). The behavior did not change. Python was matched:
//   os.path.abspath / dirname / join / normpath (two leading slashes kept), os.path.exists and isfile, the gate's own path as the program
//   was started (not the real path: os.path.abspath(__file__) does not resolve a link), `git status --porcelain` with a 5-second limit
//   and its output read as Python's text mode reads it (strict UTF-8, \r\n and \r as \n, then str.splitlines), slices and len() in code
//   points, str.strip's whitespace, `\s` as Python's whitespace (PY_WS) and `\b` as a boundary between Unicode letters, digits and "_",
//   documents read with errors="replace" and \r\n / \r read as \n, the turn mark's key (session_id and agent_id, a value that is not a
//   string failing quietly as Python's "+" did inside try), str() of a value that is not a string in content / new_string / new_source,
//   the crash text for a tool_input that is not an object and a cwd that is not a string on Stop.
//   Differences left on purpose, none reachable from what Claude Code sends: an input that is not a JSON object or not JSON at all, NaN
//   among them (shared by every gate on lib/gate.mts), an empty MAYNAE_GUARD_LOG (Python wrote no row; lib/gate.mts writes to the state
//   folder), stdout written as compact JSON (the same value), the crash wording for other errors, a lone surrogate in the input, a
//   file_path or notebook_path of true or of a number that names an open file descriptor such as 1 (Python's os.path.exists read it as one;
//   with 1 it opened stdout and died with rc 120), a float in the written
//   text (Python's str() wrote 1.0 and 1e+16; JSON.parse has lost which), and a character Python counts as a letter or digit for `\w`
//   that Unicode's L and N do not cover.
//   2026-11-02 に abspath-guard.py から TS に移した（門の移し替えの 21 本目）。ふるまいは変えていない。Python に合わせた: os.path.abspath・
//   dirname・join・normpath（頭の // は残す）、os.path.exists と isfile、門自身の道は起動したときの道（実の道ではない。os.path.abspath(__file__)
//   は link を解かない）、`git status --porcelain` は 5 秒で打ち切り、出力は Python の文字の読み方で読む（厳密な UTF-8、\r\n と \r は \n、
//   そのうえで str.splitlines）、切り取りと len() は符号位置で数える、str.strip の空白、`\s` は Python の空白（PY_WS）、`\b` は Unicode の
//   字・数字・"_" の境、文書は errors="replace" で読み \r\n と \r は \n、ターンの印の鍵（session_id と agent_id。文字列でない値は、Python の
//   + が try の中で落ちたのと同じく黙って外れる）、content・new_string・new_source の文字列でない値の str()、object でない tool_input と、
//   Stop で文字列でない cwd で落ちたときの文。
//   わざと残した違い（どれも Claude Code が送る入力からは届かない）: JSON の object でない入力・JSON でない入力（NaN を含む。lib/gate.mts を
//   使う門すべてに共通）、空の MAYNAE_GUARD_LOG（Python は行を書かなかった。lib/gate.mts は状態の置き場に書く）、標準出力は詰めた JSON
//   （値は同じ）、ほかの落ち方の文、入力の対になっていないサロゲート、true か開いている file 記述子の番号（1 など）の
//   file_path・notebook_path（Python の os.path.exists は記述子として読んだ。1 なら標準出力を開いて rc 120 で落ちた）、書く中身の中の小数（Python の str() は 1.0 や 1e+16 と書いた。JSON.parse の後ではどちらだったか
//   分からない）、Python が `\w` の字・数字と数えるが Unicode の L・N に入らない字。
//
// Found by: us / the owner — the absolute paths by us (stepped on in docs/16); **the foreign scripts by the owner** (2026-08-22, "where does the
// Cyrillic come from?") / 発見者: こちら／利用者 —— 絶対パスはこちら（docs/16 で自分が踏んだ）。**異言語の混入は利用者**（2026-08-22
// 「キリル文字はどこから混入するのですかね？」）
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, falsy, isEntry, PY_WS, recorder, run, startedAs, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";

const HOOK = "abspath-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;

//   The branches of this gate (the `rule` field) / この門の枝（`rule` 欄）
export const RULES = [
  "abs_path",
  "abs_path_at_stop",
  "decision_undeclared",
  "foreign_script",
  "hook_crashed",
  "no_text",
  "not_write",
  "ok",
  "ok_at_stop",
  "outside",
  "undeclared",   // a spelling outside the declaration / 宣言に無い綴りが来たとき
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

//   Python's `\w` boundary after a word character / Python の `\w` の境（語の字の後ろ）
const NA = "(?![\\p{L}\\p{N}_])";

//   **The same as check_skill** (one copy of the rules). **`~/` was dropped** (2026-09-02, aligned with check_skill): it names no user,
//   stopped a legitimate use 0 times in measurement, and how often it worked cannot be answered (the ledger does not tell the 3 kinds apart)
//   **check_skill と同じ。**規則を二重に持たない。**`~/` は外した**（2026-09-02。check_skill と揃える）: 利用者を名指ししない。実測で
//   正当な用途を止めた実績が 0 件。そして何回効いたかを答えられない（台帳が 3 種の区別を残していない）
const PATTERNS: [string, RegExp][] = [
  ["ホームディレクトリの絶対パス", new RegExp(`/(?:Users|home)/(?!<|\\$|USER${NA}|%)[A-Za-z0-9._-]+/`, "gu")],
  ["他スキルへのパス参照", /\.claude\/skills\/[A-Za-z0-9_-]+/gu],
];
const ALLOW_PRAGMA = new RegExp(`allow[${PY_WS}]+([A-Z_]+)`, "gu");

//   The name shown is taken from the table (2026-10-02, English alongside, 2c-5c). The name (key) is written to the ledger, so it stays
//   Japanese / 画面に出す名前は表から引く（2026-10-02、英語の併用 その 2c-5c）。名前（鍵）は台帳に書くので日本語のまま
const LABEL: Record<string, string> = {
  "キリル文字": "abspath-guard.script_cyrillic",
  "ハングル": "abspath-guard.script_hangul",
  "タイ文字": "abspath-guard.script_thai",
  "デーヴァナーガリー": "abspath-guard.script_devanagari",
  "ホームディレクトリの絶対パス": "abspath-guard.home_path",
  "他スキルへのパス参照": "abspath-guard.skill_path",
};
const label = (x: string): string => x in LABEL ? text(LABEL[x]) : x;

//   A foreign script (2026-08-22, see the head) / 意図しない文字体系の混入（2026-08-22。頭の註）
const SCRIPTS: [string, RegExp][] = [
  ["キリル文字", /[Ѐ-ӿ]+/gu],
  ["ハングル", /[가-힣]+/gu],
  ["タイ文字", /[฀-๿]+/gu],
  ["デーヴァナーガリー", /[ऀ-ॿ]+/gu],
];

/** Python's type name of a JSON value, for the crash text / JSON の値の Python の型の名（落ちたときの文に） */
const pyType = (v: unknown): string => Array.isArray(v) ? "list" : typeof v === "string" ? "str" : typeof v === "boolean" ? "bool"
  : typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null || v === undefined ? "NoneType" : "dict";
/** An error that reads as Python's in the crash text ("<name>: <message>") / 落ちたときの文で Python と同じに読める例外 */
function pyError(name: string, message: string): Error {
  const e = new TypeError(message);
  e.name = name;
  return e;
}

/** Python's repr() of a str / Python の str の repr() */
function reprStr(s: string): string {
  const q = s.includes("'") && !s.includes("\"") ? "\"" : "'";
  let out = q;
  for (const c of s) {
    if (c === "\\" || c === q) out += "\\" + c;
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c === "\t") out += "\\t";
    else if (c !== " " && /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u.test(c)) {
      const n = c.codePointAt(0)!;
      out += n < 0x100 ? "\\x" + n.toString(16).padStart(2, "0") : n < 0x10000 ? "\\u" + n.toString(16).padStart(4, "0")
        : "\\U" + n.toString(16).padStart(8, "0");
    } else out += c;
  }
  return out + q;
}
/** Python's repr() of a JSON value / JSON の値の Python の repr() */
function pyRepr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return reprStr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.entries(v as Payload).map(([k, x]) => reprStr(k) + ": " + pyRepr(x)).join(", ") + "}";
}
/** Python's str() of a JSON value / JSON の値の Python の str() */
const pyStr = (v: unknown): string => typeof v === "string" ? v : pyRepr(v);

const ofPath = (p: unknown): string => {
  if (typeof p !== "string") throw pyError("TypeError", `expected str, bytes or os.PathLike object, not ${pyType(p)}`);
  return p;
};
/** os.path.join for one b / 1 つの b の os.path.join */
const pyJoin = (a: string, b: string): string => b.startsWith("/") ? b : !a || a.endsWith("/") ? a + b : a + "/" + b;
/** os.path.normpath (posixpath): two leading slashes are kept, three or more become one / os.path.normpath（頭の // は残す） */
function pyNormpath(p: string): string {
  if (p === "") return ".";
  let initial = p.startsWith("/") ? 1 : 0;
  if (initial && p.startsWith("//") && !p.startsWith("///")) initial = 2;
  const out: string[] = [];
  for (const c of p.split("/")) {
    if (c === "" || c === ".") continue;
    if (c !== ".." || (!initial && !out.length) || (out.length && out[out.length - 1] === "..")) out.push(c);
    else if (out.length) out.pop();
  }
  const s = "/".repeat(initial) + out.join("/");
  return s || ".";
}
/** os.path.abspath: a value that is not a string fails as in Python / os.path.abspath（文字列でない値は Python と同じく落ちる） */
const pyAbspath = (p: unknown): string => {
  const s = ofPath(p);
  return pyNormpath(s.startsWith("/") ? s : pyJoin(process.cwd(), s));
};
/** os.path.dirname (posixpath) / os.path.dirname */
function pyDirname(p: string): string {
  let head = p.slice(0, p.lastIndexOf("/") + 1);
  if (head && head !== "/".repeat(head.length)) head = head.replace(/\/+$/u, "");
  return head;
}
const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };
/** str.strip() and str.splitlines() / str.strip() と str.splitlines() */
const pyStrip = (s: string): string => s.replace(new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "gu"), "");
function pySplitlines(s: string): string[] {
  const out = s.split(/\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/u);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}
/** A text file read as Python's open(..., errors="replace") reads it (\r\n and \r as \n) / Python の errors="replace" の読み方 */
const readText = (p: string): string => new TextDecoder("utf-8", { ignoreBOM: true }).decode(readFileSync(p)).replace(/\r\n?/gu, "\n");

/** The gate's own path: as the program was started (os.path.abspath(__file__) does not resolve a link), else the module's /
 *  門自身の道。起動したときの道（os.path.abspath(__file__) は link を解かない）。入口でなければ module の道 */
//   In a worker argv[1] is not the gate (2026-11-07, review), so the path comes from startedAs() / worker では argv[1] が門でないので、道は startedAs() から取る
const self = (): string => isEntry(import.meta.url) ? resolve(startedAs()) : fileURLToPath(import.meta.url);

/** **Whether the path is in the checker's scope**: a folder above it holds SKILL.md. When it cannot tell: **true** (fail closed) /
 *  **その先が、検査器の走査対象か。**SKILL.md を持つディレクトリの配下かを上へ辿って調べる。辿れないときは **true**（fail closed） */
export function inSkill(path: unknown): boolean {
  try {
    let p = pyDirname(pyAbspath(path));
    const root = pyAbspath("/");
    for (;;) {
      if (existsSync(pyJoin(p, "SKILL.md"))) return true;
      if (p === root || !p) return false;
      const nxt = pyDirname(p);
      if (nxt === p) return false;
      p = nxt;
    }
  } catch {
    return true;
  }
}

/** What is about to be written: **Write and Edit use different fields** / 書こうとしている中身。**Write と Edit で欄が違う** */
function writtenText(ti: Payload): string {
  return ["content", "new_string", "new_source"].map((k) => pyStr(falsy(ti[k]) ? "" : ti[k])).join("\n");
}

/** The repo root found by walking up from start (at most 12 levels), or null. `.git` is a **file** in a worktree, so existence is
 *  what is checked (the same hole was stepped on in hearsay-guard) / start から上へ辿った repo の根（12 段まで）。無ければ null。
 *  `.git` は worktree では**ファイル**なので有無で見る（hearsay-guard で同じ穴を踏んだ） */
export function repoAbove(start: unknown): string | null {
  let root = pyAbspath(falsy(start) ? "." : start);
  for (let i = 0; i < 12; i++) {
    if (existsSync(pyJoin(root, ".git"))) return root;
    const up = pyDirname(root);
    if (up === root) return null;
    root = up;
  }
  return null;
}

/** **The repo this gate lives in** (2026-08-24, see the head): what is handed out lives there, so wherever cwd is, the home is seen /
 *  **この機構自身が住む repo**（2026-08-24。頭の註）。配布物はそこに在るので、cwd がどこであろうと自分の家は見る */
export function ownRepo(): string | null {
  return repoAbove(pyDirname(pyAbspath(self())));
}

/** The turn mark's path. A session_id or agent_id that is not a string throws (Python's "+") /
 *  ターンの印の道。文字列でない session_id・agent_id は落ちる（Python の +） */
function turnFile(d: Payload): string {
  const part = (v: unknown): string => {
    if (falsy(v)) return "";
    if (typeof v !== "string") throw pyError("TypeError", `can only concatenate str (not "${pyType(v)}") to str`);
    return v;
  };
  const key = part(d.session_id) + "|" + part(d.agent_id);
  return join(stateDir(), "abspath", key.replace(/[^A-Za-z0-9_-]/gu, "_") + ".touch");
}

/** Whether a call in this turn **named a path inside the home** (2026-08-24, see the head) / このターンで**家の中の道を名指した**か */
function turnTouchedOwn(d: Payload): boolean {
  if (!ownRepo()) return false;
  try {
    return existsSync(turnFile(d));
  } catch {
    return false;
  }
}

/** **The skill documents** changed in the working tree: the repo above start, and **this gate's home** when includeOwn. Neither: empty
 *  (work outside a repo is not stopped every time) / 作業ツリーで変わった**スキルの中の文書**。start の上の repo と、includeOwn なら
 *  **この機構自身の家**。どちらも無ければ空（repo の外の作業で毎回止めない） */
export function changedSkillFiles(start: unknown, includeOwn = true): string[] {
  const roots: string[] = [];
  for (const r of [repoAbove(start), includeOwn ? ownRepo() : null]) {
    if (r && !roots.includes(r)) roots.push(r);
  }
  const out: string[] = [];
  for (const root of roots) {
    let stdout: string;
    try {
      const r = spawnSync("git", ["-C", root, "status", "--porcelain"], { timeout: 5000 });
      if (r.error) continue;
      stdout = UTF8.decode(r.stdout).replace(/\r\n?/gu, "\n");
    } catch {
      continue;
    }
    for (const line of pySplitlines(stdout)) {
      const cps = [...line];
      if (cps.length < 4) continue;
      const rel = pyStrip(cps.slice(3).join("").split(" -> ").at(-1)!).replace(/^"+|"+$/gu, "");
      const f = pyJoin(root, rel);
      if (!(f.endsWith(".md") || f.endsWith(".txt")) || !isFile(f)) continue;
      if (inSkill(f) && !out.includes(f)) out.push(f);
    }
  }
  return out;
}

function main(d: Payload): void {
  const event = d.hook_event_name;

  // ---- The keeping wire — **did this turn name the home** (2026-08-24). A path shows in the words in a heredoc, `sed -i` or
  //      `python3 -c` alike, so only whether the tool's input holds the home's path is read
  // ---- 溜める配線 — **このターンで自分の家を触ったか**（2026-08-24）。道は Bash のヒアドキュメントでも `sed -i` でも `python3 -c` でも
  //      **字面に出る。**道具の入力に家の道が含まれるかだけを見る
  if (event === "PostToolUse") {
    const own = ownRepo();
    const blob = JSON.stringify(falsy(d.tool_input) ? {} : d.tool_input) ?? "";
    if (own && blob.includes(own)) {
      try {
        const tf = turnFile(d);
        mkdirSync(dirname(tf), { recursive: true });
        writeFileSync(tf, "1");
      } catch { /* the mark is best-effort / 印は書ければ書く */ }
    }
    return;
  }

  // ---- The end point — **what this turn changed, however it was written** (see the head) / 終了点 — **書き方によらず、そのターンで
  //      変えたものを見る**（頭の註）
  if (event === "Stop") {
    if (!falsy(d.stop_hook_active)) return;
    const touched = turnTouchedOwn(d);
    const changed = changedSkillFiles(falsy(d.cwd) ? process.cwd() : d.cwd, touched);
    const bad: [string, string, string][] = [];
    for (const f of changed) {
      let body: string;
      try {
        body = readText(f);
      } catch {
        continue;
      }
      if ([...body.matchAll(ALLOW_PRAGMA)].some((m) => m[1] === "ABS_PATH")) continue;
      for (const [lb, rx] of PATTERNS) {
        const m = body.match(new RegExp(rx.source, "u"));
        if (m) {
          bad.push([f, lb, m[0]]);
          break;
        }
      }
    }
    if (bad.length) {
      record(d, "deny", "abs_path_at_stop", { files: bad.map((b) => b[0]) });
      const listed = bad.map(([f, lb, hit]) => `  ${f.slice(f.lastIndexOf("/") + 1)}  ${label(lb)}: ${hit}`).join("\n");
      process.stdout.write(JSON.stringify({ decision: "block", reason: text("abspath-guard.abs_path_at_stop", { listed }) }) + "\n");
    } else {
      //   **Passing is recorded too**, with how many were read: 0 "none" and 0 "not looked" differ only by the denominator (qm, 2026-08-21)
      //   **通したことも残す。**見た本数を添える —— 0 が「無い」か「見ていない」かは、分母でしか分からない（qm の指摘 2026-08-21）
      record(d, "pass", "ok_at_stop", { files: changed.length, own: touched });
    }
    try {                                      // **drop the turn mark** / **ターンの印を落とす**
      const tf = turnFile(d);
      if (existsSync(tf)) rmSync(tf);
    } catch { /* best-effort / 落とせれば落とす */ }
    return;
  }

  if (event !== "PreToolUse") return;
  if (!["Write", "Edit", "NotebookEdit"].includes(falsy(d.tool_name) ? "" : d.tool_name as string)) {
    record(d, "skip", "not_write");
    return;
  }

  const ti = falsy(d.tool_input) ? {} : d.tool_input;
  if (typeof ti !== "object" || Array.isArray(ti) || ti === null) {
    throw pyError("AttributeError", `'${pyType(ti)}' object has no attribute 'get'`);
  }
  const t = ti as Payload;
  const path: unknown = !falsy(t.file_path) ? t.file_path : !falsy(t.notebook_path) ? t.notebook_path : "";
  const written = writtenText(t);
  if (!written) {
    //   **The passing stage is recorded too** (2026-08-23): the denominator of 0 cases goes into the ledger
    //   **通した段も残す。**（2026-08-23）0件の分母を台帳に作る
    record(d, "skip", "no_text");
    return;
  }
  if (!path || !inSkill(path)) {
    record(d, "skip", "outside", { path: [...(path as string)].slice(0, 120).join("") });
    return;
  }

  //   The checker's way out: **what is already there and what is about to be written**, both
  //   検査器と同じ逃げ道。**既に書いてある中身と、これから書く中身の両方**を見る
  let existing = "";
  try {
    if (typeof path === "string" && existsSync(path)) existing = readText(path);
  } catch {
    existing = "";
  }
  const pragmas = new Set([...(written + existing).matchAll(ALLOW_PRAGMA)].map((m) => m[1]));
  if (pragmas.has("ABS_PATH")) return;

  //   **A foreign script passes by another way out**: a separate decision from the path
  //   **文字の混入は、別の逃げ道で通す。**パスの話とは別の判断である
  if (!pragmas.has("ALLOW_SCRIPT")) {
    const bad: [string, string][] = [];
    for (const [lb, pat] of SCRIPTS) {
      for (const m of [...new Set(written.match(pat) ?? [])].sort()) bad.push([lb, m]);
    }
    if (bad.length) {
      record(d, "deny", "foreign_script", { path, hits: bad.slice(0, 5).map(([a, b]) => `${a}:${b}`) });
      const listed = bad.slice(0, 5).map(([a, b]) => `  ${label(a)}: ${b}`).join("\n");
      const more = bad.length > 5 ? "\n  " + text("abspath-guard.more", { n: bad.length - 5 }) : "";
      deny(text("abspath-guard.foreign_script", { listed, more, path: pyStr(path) }));
      return;
    }
  }

  const hits: [string, string][] = [];
  for (const [lb, pat] of PATTERNS) {
    for (const m of [...new Set(written.match(pat) ?? [])].sort()) hits.push([lb, m]);
  }
  if (!hits.length) {
    //   **Passing is recorded too**, with how much was read (qm, 2026-08-21) / **通したことも残す。**見た量を添える（qm の指摘 2026-08-21）
    record(d, "pass", "ok", { path, len: [...written].length });
    return;
  }

  const listed = hits.slice(0, 5).map(([a, b]) => `  ${label(a)}: ${b}`).join("\n");
  const more = hits.length > 5 ? "\n  " + text("abspath-guard.more", { n: hits.length - 5 }) : "";
  record(d, "deny", "abs_path", { path, hits: hits.slice(0, 5).map(([, b]) => b) });
  deny(text("abspath-guard.abs_path", { listed, more, path: pyStr(path) }));
}
export { main };

//   Run only as the entry (lib/gate.mts compares the real paths). A crash closes (lib/gate.mts run)
//   入口のときだけ走る（実の道で比べるのは lib/gate.mts）。落ちたら閉じる（lib/gate.mts の run）
if (isEntry(import.meta.url)) await run(HOOK, main);
