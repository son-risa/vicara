// track-guard — **when the turn touched something outside the declared work, stop the turn. It fires without being called.**
// track-guard —— **宣言した仕事の外を触ったら、ターンを止める。呼ばれなくても発火する。**
//
//   Why it is needed: the gatekeeper works only when called, and the leader's lapses happen where there is no chance to call it. On
//   2026-08-17 the user caught, in one day, three mixed-up tracks among seven lapses; **that one kind can be judged by a machine**: put the
//   declared work beside the files actually touched. A forgotten call cannot be prevented by something that only works when called, so it
//   sits on Stop (fires every turn, can send the turn back; `stop_hook_active` keeps it from looping).
//   なぜ要るか: `gatekeeper` は呼んだときにしか働かない。しかしリーダーの失念は、呼ぶ機会が無いところで起きる。2026-08-17 の 1 日で利用者が
//   捕まえた 7 件のうち、トラックの取り違え 3 回は**機械で判定できる**（宣言した仕事と、実際に触ったファイルを突き合わせるだけ）。
//   呼び忘れを、呼ばないと働かないもので防ぐことはできない。だから `Stop` に置く（毎ターン発火し、差し戻せる。`stop_hook_active` で輪にならない）。
//
//   The declaration is the trigger / 宣言が引き金:
//     no .ratchet/track.md at cwd or above   → does nothing (only an `idle asleep` row at the end of a turn)
//     .ratchet/track.md found                → what the turn touched is checked against it
//     cwd かその上に .ratchet/track.md が無い → 何もしない（ターンの終わりに `idle asleep` の行だけ）／在る → そのターンで触った先を突き合わせる
//   track.md: `# 宣言している仕事: <one sentence>`; `paths:` lines are the places that may be touched (prefix match, `~` expanded,
//   relative to the folder holding .ratchet/); `preregistration:` lines `A -> B` say that writing the result B needs the pre-registration
//   A to exist and not to be touched in the same turn (rewriting the expectation while looking at the result makes anything a hit).
//   track.md: `paths:` の各行が触ってよい場所（前方一致・`~` は展開・相対は .ratchet/ の在る folder から）。`preregistration:` の `A -> B` は、
//   結果 B を書いたら事前登録 A が存在し、同じターンで触っていないこと（結果を見ながら期待を書き換えると、何でも当たりになる）。
//   Two layers, both kept: the tool records (Write / Edit / NotebookEdit and the write forms of Bash: `>`, `>>`, `tee`, `sed -i`) say
//   **who**, and the fingerprint of sizes and modification times outside the declaration says **nothing was missed** (`python3 -c
//   "open(p,'w')"` is caught there). Contents are not read: a rewrite with the same size and the same second is missed (stated).
//   2 つの層を両方持つ: 道具の記録（Write / Edit / NotebookEdit と Bash の書く形 `>`・`>>`・`tee`・`sed -i`）は「**誰が**」を出し、宣言の外の
//   大きさと更新時刻の指紋は「**漏れが無い**」を保証する（`python3 -c "open(p,'w')"` もこちらで当たる）。中身は読まない（同じ大きさで
//   同じ秒の書き換えは見逃す。そう書いておく）。
//
//   Moved from track-guard.py to TS on 2026-11-02 (the twenty-second gate of the move). The behavior did not change. Python was matched:
//   the ledger rows (idle asleep / pass ok / deny off_track, with declared, stray, seen, seeded and capped), the block JSON and its text;
//   the per-turn files under <state>/turns/ (prompt_id, else session_id, else "unknown", through Python's str() of the value, one "_" per
//   code point outside [A-Za-z0-9_-]) and the fingerprint under <state>/turns/snap/ (session_id + "|" + agent_id); only the first target
//   outside the declaration of a Bash command is kept (Python left with sys.exit there); os.path.abspath, normpath (two leading slashes
//   kept), dirname, join, basename, expanduser (HOME first, `~user` through the account database) and exists; os.path.realpath as it is in
//   Python 3.14 (a part that does not exist is kept, a symlink loop stops resolving there, a NUL raises "lstat: embedded null character in
//   path"); os.walk top-down in the folder's own order, symlinks to folders listed as folders but not entered, folders that cannot be
//   listed left out, int(st_mtime) computed as Python does from seconds and nanoseconds; track.md read as Python's text mode reads it
//   (strict UTF-8 with Python's words for a broken byte, a BOM kept, \r\n and \r read as \n); `\s`, `\S` and str.strip() are Python's
//   whitespace (PY_WS); re.M's `^` and `$` break lines at \n only; str.isdigit() takes the digits that are not decimal (² ① …); the state
//   files read back with Python's container rules (`in` on a list, a dict or a str; KeyError, "not subscriptable", "has no attribute
//   'append'"); os.makedirs walked as Python walks it, and an OSError told in Python's words ("[Errno 21] Is a directory: '…'"); the crash
//   text for a cwd, a tool_input, a command or a file_path of the wrong type.
//   Differences left on purpose, none reachable from what Claude Code sends: an input that is not a JSON object or not JSON at all, NaN
//   among them, and stdin that is not UTF-8 (shared by every gate on lib/gate.mts); a crash after the fingerprint step began on Stop (a
//   session_id or agent_id that is not a string, NUL in a declared path other than `~name`, a state file of the wrong shape; a `~name`
//   with NUL crashes in both, with different wording): Python had rebound the name
//   `_base` to a path there, so its crash hook itself failed and it ended with rc 1, no crash row and no block (fail-open); TS writes the
//   crash row and closes as every gate does; stdout and the state files written as compact JSON without ASCII escaping (the same value,
//   and both versions read either form back); the crash wording for other errors; a lone
//   surrogate in the input (Python failed to write the row or the state file); NaN or Infinity in a state file (Python read it, TS reads
//   the file as broken); a float such as 1.0 or 1e20, or an integer above 2^53, as prompt_id (Python's str() kept "1.0", "1e+20" and every
//   digit; TS reads JSON's numbers as one kind, so the turn file gets another name, read back by the same rule); MAYNAE_GUARD_LOG set to ""
//   (Python dropped the row; lib/gate.mts writes it to the default ledger); a symlink followed by `..` in MAYNAE_STATE_DIR or
//   XDG_STATE_HOME (node's join in lib/gate.mts folds it by text, so the ledger and, since 2026-11-02, the turn files land in another folder; the fingerprint skips that folder
//   too, so the gate's own rows do not block a turn); `~user` names with
//   characters other than letters, digits, `.`, `_` and `-` (not looked up); characters Python counts as letters or digits for `\b` that
//   Unicode's L and N do not cover, and digits new in a Unicode newer than Python's.
//   2026-11-02 に track-guard.py から TS に移した（門の移し替えの 22 本目）。ふるまいは変えていない。Python に合わせた: 台帳の行（idle asleep・
//   pass ok・deny off_track と declared・stray・seen・seeded・capped の欄）、差し戻しの JSON と文、<状態>/turns/ のターンごとの file（prompt_id、
//   無ければ session_id、無ければ "unknown"。値は Python の str() を通し、[A-Za-z0-9_-] 以外は符号位置ごとに "_"）と <状態>/turns/snap/ の指紋
//   （session_id + "|" + agent_id）、Bash の命令は宣言の外の最初の書き込み先だけを覚える（Python はそこで sys.exit した）、os.path.abspath・
//   normpath（頭の // は残す）・dirname・join・basename・expanduser（HOME が先、`~名前` は利用者の台帳）・exists、os.path.realpath は
//   Python 3.14 のまま（無い所は残す・symlink の輪はそこで解くのをやめる・NUL は "lstat: embedded null character in path"）、os.walk は上から
//   置き場の順に、folder への symlink は folder として並べて入らない、並べられない folder は外す、int(st_mtime) は秒と nano 秒から Python と
//   同じ式で、track.md は Python の文字の読み方（厳密な UTF-8 で壊れた byte は Python と同じ文・BOM は残す・\r\n と \r は \n）、`\s`・`\S`・
//   str.strip() は Python の空白（PY_WS）、re.M の `^`・`$` は \n でだけ行を切る、str.isdigit() は十進でない数字（²・① …）も取る、状態の file は
//   Python の入れ物の決まりで読み直す（list・dict・str への `in`、KeyError・"not subscriptable"・"has no attribute 'append'"）、os.makedirs は
//   Python と同じ順に作り、OSError は Python の文（"[Errno 21] Is a directory: '…'"）、型の違う cwd・tool_input・command・file_path で落ちたときの文。
//   わざと残した違い（どれも Claude Code が送る入力からは届かない）: JSON の object でない入力・JSON でない入力（NaN を含む）・UTF-8 でない
//   標準入力（lib/gate.mts を使う門すべてに共通）、Stop で指紋の段に入った後に落ちたとき（文字列でない session_id・agent_id、`~名前` 以外の
//   宣言の道の NUL、形の違う状態の file。NUL を含む `~名前` はどちらも落ち、文が違う）:Python はそこで `_base` の名前を道に付け替えていたので、落ちたときの仕掛けそのものが落ち、rc 1・落ちた行なし・
//   差し戻しなしで終わった（落ちても通る）。TS はほかの門と同じく落ちた行を書いて閉じる。標準出力と状態の file は詰めた JSON で ASCII に逃がさない（値は同じ。どちらの形も
//   両方が読み直せる）、ほかの落ち方の文、
//   入力の対になっていないサロゲート（Python は行や状態の file を書けなかった）、状態の file の NaN・Infinity（Python は読んだ。TS は壊れた
//   file と読む）、1.0・1e20 のような小数や 2^53 を超える整数の prompt_id（Python の str() は "1.0"・"1e+20"・全部の桁。TS は JSON の数を
//   1 種類で読むのでターンの file の名前が変わる。読み直しも同じ決まり）、空の MAYNAE_GUARD_LOG（Python は行を捨てた。lib/gate.mts は既定の
//   台帳に書く）、MAYNAE_STATE_DIR・XDG_STATE_HOME の symlink の後ろの `..`（lib/gate.mts の node の join が字面で畳むので台帳と、2026-11-02 からは
//   ターンの file も別の folder に入る。指紋はその folder も飛ばすので、門自身の行でターンを止めない）、字・数字・`.`・`_`・`-` 以外を含む `~名前`（引かない）、`\b` で Python が字・数字と数えるが Unicode の
//   L・N に入らない字、Python より新しい Unicode でだけ数字になる字。
//
// Found by: the user — what the user caught in one day on 2026-08-17 /
// 発見者: 利用者 —— 2026-08-17 の1日で、利用者が捕まえたもの
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, opendirSync, readFileSync, readlinkSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { falsy, isEntry, logPath, PY_WS, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";

const HOOK = "track-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold (no declaration yet) / 前提が立たない（まだ宣言が無い）
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;

//   The branches of this gate (the `rule` field) / この門の枝（`rule` 欄）
export const RULES = [
  "asleep",
  "off_track",
  "ok",
  "undeclared",            // a spelling outside the declaration / 宣言に無い綴りが来たとき
  "decision_undeclared",   // every gate declares the cross-cutting branches / 横断する枝は、どの門も宣言する
  "hook_crashed",
] as const;

export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

export const WRITERS = ["Write", "Edit", "NotebookEdit", "Bash"];

//   Folders the fingerprint does not enter. Its own state is skipped by path, not by these names (a `.state` folder once slipped past
//   `state` and every ledger write stopped the turn) / 指紋が入らない folder。自分の置き場は名前ではなく道で飛ばす（`.state` が `state` を
//   すり抜け、台帳が増えるたびに止めた）
export const SKIP_DIRS = new Set([".git", ".ratchet", "__pycache__", "node_modules", ".venv", "venv", "state", ".mypy_cache", ".pytest_cache"]);
export const SNAP_CAP = 20000;   // **not cut silently**: past this the row says capped / **黙って打ち切らない。** 超えたら記録に残す

const S = `[${PY_WS}]`;                  // Python's \s / Python の \s
const NS = `[^${PY_WS}]`;                // Python's \S / Python の \S
const T = `[^${PY_WS}|&;<>()]`;          // a word of a path in a command / 命令の中の道の字
const NB = "(?<![\\p{L}\\p{N}_])";       // Python's \b before a word character / 語の字の前の \b

//   **Where Bash wrote** (2026-08-24; pointed out by qm, from control 2). Without Bash in WRITERS, `cat > /tmp/an1.py <<'EOF'` was not seen
//   at all. **Only write forms are taken, not reads** (taking more makes false hits, rc-guard's 31%). `2>&1` does not hit (`&` is left out).
//   **Forms it cannot take exist** (`python3 -c "open(p,'w')"`); the fingerprint covers them
//   **Bash で書いた先を拾う。**（2026-08-24。指摘は qm、対照2 から）`WRITERS` に Bash が無かったので、`cat > /tmp/an1.py <<'EOF'` は 1 件も
//   見えなかった。**読みは拾わない。書く形だけを拾う**（広く取ると偽陽性。rc-guard の 31%）。`2>&1` は `&` を除いてあるので当たらない。
//   **拾えない形は在る**（`python3 -c "open(p,'w')"` など）。そこは指紋が拾う
export const BASH_WRITE = new RegExp(
  `>>?${S}*(${T}+)`                                                       // > path / >> path
  + `|${NB}tee${S}+(?:-a${S}+)?([^${PY_WS}|&;<>()\\-]${T}*)`             // tee [-a] path
  + `|${NB}sed${S}+(?:-[a-zA-Z]*${S}+)*-i${NS}*${S}+`
  + `(?:'[^']*'|"[^"]*"|${NS}+)${S}+(${T}+)`, "gu");                     // sed -i expression path / sed -i 式 path

const STRIP = new RegExp(`^${S}+|${S}+$`, "gu");
const pyStrip = (s: string): string => s.replace(STRIP, "");
//   Python's str.isdigit(): decimal digits and the digits that are not decimal (Unicode 16, the Python's) / Python の str.isdigit()
const DIGITS = new RegExp("^[\\p{Nd}\\u{b2}-\\u{b3}\\u{b9}\\u{1369}-\\u{1371}\\u{19da}\\u{2070}\\u{2074}-\\u{2079}\\u{2080}-\\u{2089}"
  + "\\u{2460}-\\u{2468}\\u{2474}-\\u{247c}\\u{2488}-\\u{2490}\\u{24ea}\\u{24f5}-\\u{24fd}\\u{24ff}\\u{2776}-\\u{277e}\\u{2780}-\\u{2788}"
  + "\\u{278a}-\\u{2792}\\u{10a40}-\\u{10a43}\\u{10e60}-\\u{10e68}\\u{11052}-\\u{1105a}\\u{1f100}-\\u{1f10a}]+$", "u");

/** Python's type name of a JSON value, for the crash text / JSON の値の Python の型の名（落ちたときの文に） */
const pyType = (v: unknown): string => Array.isArray(v) ? "list" : typeof v === "string" ? "str" : typeof v === "boolean" ? "bool"
  : typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null || v === undefined ? "NoneType" : "dict";
/** An error that reads as Python's ("<name>: <message>" in the crash text) / Python と同じに読める例外 */
function pyError(name: string, message: string): Error {
  const e = new TypeError(message);
  e.name = name;
  return e;
}
const isDict = (v: unknown): v is Payload => typeof v === "object" && v !== null && !Array.isArray(v);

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

//   Python's OSError subclasses for the errors that making folders and writing meet / folder を作る・書くときに出会う OSError を Python の名と文で
const OS_ERRORS: Record<string, [string, number, string]> = {
  ENOENT: ["FileNotFoundError", 2, "No such file or directory"],
  EACCES: ["PermissionError", 13, "Permission denied"],
  EPERM: ["PermissionError", 1, "Operation not permitted"],
  EEXIST: ["FileExistsError", 17, "File exists"],
  ENOTDIR: ["NotADirectoryError", 20, "Not a directory"],
  EISDIR: ["IsADirectoryError", 21, "Is a directory"],
  ELOOP: ["OSError", 62, "Too many levels of symbolic links"],
  ENAMETOOLONG: ["OSError", 63, "File name too long"],
  EROFS: ["OSError", 30, "Read-only file system"],
  ENOSPC: ["OSError", 28, "No space left on device"],
};
/** An OSError in Python's words ("FileExistsError: [Errno 17] File exists: '/x'") / Python の文の OSError */
function pyOSError(e: unknown, path: string): Error {
  const code = (e as { code?: unknown })?.code;
  if (typeof code === "string" && OS_ERRORS[code]) {
    const [name, n, msg] = OS_ERRORS[code];
    const err = pyError(name, `[Errno ${n}] ${msg}: ${reprStr(path)}`);
    (err as Error & { code?: string }).code = code;
    return err;
  }
  return e instanceof Error ? e : new Error(String(e));
}

// ---- Python's posixpath / Python の posixpath ----

function needStr(p: unknown): string {
  if (typeof p !== "string") throw pyError("TypeError", `expected str, bytes or os.PathLike object, not ${pyType(p)}`);
  return p;
}
/** os.path.join / os.path.join */
function pyJoin(a: string, ...rest: string[]): string {
  let s = a;
  for (const b of rest) s = b.startsWith("/") ? b : !s || s.endsWith("/") ? s + b : s + "/" + b;
  return s;
}
/** os.path.split / os.path.split */
function pySplit(p: string): [string, string] {
  const i = p.lastIndexOf("/") + 1;
  let head = p.slice(0, i);
  if (head && head !== "/".repeat(head.length)) head = head.replace(/\/+$/u, "");
  return [head, p.slice(i)];
}
const pyDirname = (p: string): string => pySplit(p)[0];
const pyBasename = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
/** os.path.normpath: two leading slashes are kept, three or more become one / os.path.normpath（頭の // は残す） */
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
  return ("/".repeat(initial) + out.join("/")) || ".";
}
/** os.path.abspath (a value that is not a str fails as in Python) / os.path.abspath */
function pyAbspath(p: unknown): string {
  const s = needStr(p);
  return pyNormpath(s.startsWith("/") ? s : pyJoin(process.cwd(), s));
}
/** os.path.exists: any error is false / どんな失敗も偽 */
function pyExists(p: string): boolean {
  try { statSync(p); return true; } catch { return false; }
}
function pyIsdir(p: string): boolean {
  try { return statSync(p).isDirectory(); } catch { return false; }
}
function pyIslink(p: string): boolean {
  try { return lstatSync(p).isSymbolicLink(); } catch { return false; }
}
/** os.path.expanduser: `~` and `~/…` take HOME (or the account's home), `~name` looks the name up; not found → unchanged (the same as
 *  branch-guard) / os.path.expanduser（branch-guard と同じ） */
function pyExpanduser(p: string): string {
  if (!p.startsWith("~")) return p;
  let i = p.indexOf("/", 1);
  if (i < 0) i = p.length;
  let home: string;
  if (i === 1) {
    home = "HOME" in process.env ? process.env.HOME! : homedir();
  } else {
    const name = p.slice(1, i);
    if (name === userInfo().username) home = userInfo().homedir;
    else {
      //   Only plain names are looked up, through the shell's own `~name`; `~-`, `~0` and the like are the shell's directory stack /
      //   引くのは素直な名前だけ。殻の `~名前` を使う。`~-`・`~0` などは殻の dir stack の書き方で名前ではない
      if (!/^[A-Za-z0-9._-]+$/u.test(name) || /^-?[0-9]*$/u.test(name)) return p;
      const r = spawnSync("/bin/sh", ["-c", `printf %s ~${name}`], { encoding: "utf8", timeout: 5000 });
      if (r.status !== 0 || !r.stdout || r.stdout.startsWith("~")) return p;
      home = r.stdout;
    }
  }
  home = home.replace(/\/+$/u, "");
  return (home + p.slice(i)) || "/";
}
/** os.path.realpath(p) of Python 3.14 (strict=False): a part that does not exist is kept, a symlink loop stops resolving there, a NUL
 *  raises ValueError (not ignored, as in Python) / Python 3.14 の os.path.realpath（無い所は残す・輪はそこで止める・NUL は ValueError） */
export function pyRealpath(filename: string): string {
  const rest: (string | null)[] = filename.split("/").reverse();
  let partCount = rest.length;
  let path = filename.startsWith("/") ? "/" : process.cwd();
  const seen = new Map<string, string | null>();
  while (partCount) {
    const name = rest.pop();
    if (name === null || name === undefined) {
      seen.set(rest.pop() as string, path);   // a resolved symlink target / 解けた symlink の先
      continue;
    }
    partCount--;
    if (!name || name === ".") continue;
    if (name === "..") {
      path = path.slice(0, path.lastIndexOf("/")) || "/";
      continue;
    }
    const newpath = path === "/" ? path + name : path + "/" + name;
    if (newpath.includes("\0")) throw pyError("ValueError", "lstat: embedded null character in path");
    let isLink: boolean;
    try { isLink = lstatSync(newpath).isSymbolicLink(); } catch { path = newpath; continue; }
    if (!isLink) { path = newpath; continue; }
    if (seen.has(newpath)) {
      const got = seen.get(newpath)!;
      path = got !== null ? got : newpath;   // null: a loop / null は輪
      continue;
    }
    let target: string;
    try { target = readlinkSync(newpath, "utf8"); } catch { path = newpath; continue; }
    if (target.startsWith("/")) path = "/";
    seen.set(newpath, null);
    rest.push(newpath, null);
    const parts = target.split("/").reverse();
    rest.push(...parts);
    partCount += parts.length;
  }
  return path;
}
const real = (p: string): string => pyNormpath(pyRealpath(p));
/** os.makedirs(name, exist_ok=True), walked as Python walks it / Python と同じ順に作る */
function pyMakedirs(name: string): void {
  let [head, tail] = pySplit(name);
  if (!tail) [head, tail] = pySplit(head);
  if (head && tail && !pyExists(head)) {
    try { pyMakedirs(head); } catch (e) { if ((e as { code?: unknown })?.code !== "EEXIST") throw e; }
    if (tail === ".") return;
  }
  try { mkdirSync(name); } catch (e) {
    if (!pyIsdir(name)) throw pyOSError(e, name);
  }
}

// ---- Python's containers, for the state files read back / 状態の file を読み直すときの Python の入れ物 ----

/** json.load(io.open(p, encoding="utf-8")), or `fallback()` on any failure (the same as Python's `except Exception`) / 失敗は fallback */
function loadJson(p: string, fallback: () => unknown): unknown {
  try { return JSON.parse(UTF8.decode(readFileSync(p))); } catch { return fallback(); }
}
/** json.dump(v, io.open(p, "w")): a file that cannot be opened fails as in Python / 開けなければ Python と同じく落ちる */
function dumpJson(p: string, v: unknown): void {
  try { writeFileSync(p, JSON.stringify(v)); } catch (e) { throw pyOSError(e, p); }
}
/** `x in c` / `x in c` */
function pyIn(x: string, c: unknown): boolean {
  if (Array.isArray(c)) return c.includes(x);
  if (typeof c === "string") return c.includes(x);
  if (isDict(c)) return Object.hasOwn(c, x);
  throw pyError("TypeError", `argument of type '${pyType(c)}' is not a container or iterable`);
}
/** `c.append(x)` / `c.append(x)` */
function pyAppend(c: unknown, x: string): void {
  if (!Array.isArray(c)) throw pyError("AttributeError", `'${pyType(c)}' object has no attribute 'append'`);
  c.push(x);
}
/** `c[key]` for a str key / str の鍵で `c[key]` */
function pyItem(c: unknown, key: string): unknown {
  if (isDict(c)) {
    if (!Object.hasOwn(c, key)) throw pyError("KeyError", reprStr(key));
    return c[key];
  }
  if (Array.isArray(c)) throw pyError("TypeError", "list indices must be integers or slices, not str");
  if (typeof c === "string") throw pyError("TypeError", "string indices must be integers, not 'str'");
  throw pyError("TypeError", `'${pyType(c)}' object is not subscriptable`);
}
/** `c.get(key, dflt)` / `c.get(key, dflt)` */
function pyGet(c: unknown, key: string, dflt: unknown): unknown {
  if (!isDict(c)) throw pyError("AttributeError", `'${pyType(c)}' object has no attribute 'get'`);
  return Object.hasOwn(c, key) ? c[key] : dflt;
}
/** Python's `==` of JSON values (1 == 1.0 == True) / JSON の値の Python の `==` */
function pyEq(a: unknown, b: unknown): boolean {
  const num = (x: unknown) => typeof x === "boolean" ? Number(x) : x;
  if ((typeof a === "number" || typeof a === "boolean") && (typeof b === "number" || typeof b === "boolean")) return num(a) === num(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (isDict(a) && isDict(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && pyEq(a[k], b[k]));
  }
  return a === b || (a === undefined && b === null) || (a === null && b === undefined);
}
/** `for k in c` / `for k in c` */
function pyIter(c: unknown): unknown[] {
  if (Array.isArray(c)) return c;
  if (typeof c === "string") return [...c];
  if (isDict(c)) return Object.keys(c);
  throw pyError("TypeError", `'${pyType(c)}' object is not iterable`);
}
/** `len(c)` / `len(c)` */
function pyLen(c: unknown): number {
  if (Array.isArray(c)) return c.length;
  if (typeof c === "string") return [...c].length;
  if (isDict(c)) return Object.keys(c).length;
  throw pyError("TypeError", `object of type '${pyType(c)}' has no len()`);
}
/** `c[:n]` / `c[:n]` */
function pyHead(c: unknown, n: number): unknown[] {
  if (Array.isArray(c)) return c.slice(0, n);
  if (typeof c === "string") return [...c].slice(0, n);
  if (isDict(c)) throw pyError("TypeError", "unhashable type: 'slice'");
  throw pyError("TypeError", `'${pyType(c)}' object is not subscriptable`);
}
/** `a + b` where b is a str / b は str の `a + b` */
function pyConcat(a: unknown, b: string): string {
  if (typeof a !== "string") throw pyError("TypeError", `unsupported operand type(s) for +: '${pyType(a)}' and 'str'`);
  return a + b;
}

// ---- the places / 置き場 ----

/** The state folder (lib/gate.mts stateDir: the formula lives in one place, 2026-11-02), its turns/ folder and the ledger path /
 *  状態の置き場（lib/gate.mts の stateDir。式は 1 か所に、2026-11-02）・turns/・台帳の道 */
function places(): { state: string; turns: string; log: string } {
  const env = process.env;
  const state = stateDir();
  return { state, turns: pyJoin(state, "turns"), log: env.MAYNAE_GUARD_LOG !== undefined ? env.MAYNAE_GUARD_LOG : pyJoin(state, "guard.jsonl") };
}

/** The write targets in a command; reads are not returned. A command that is not a str fails as in Python /
 *  命令から、**書き込み先**らしい道を返す。読みは返さない。str でなければ Python と同じく落ちる */
export function bashTargets(cmd: unknown): string[] {
  const c = falsy(cmd) ? "" : cmd;
  if (typeof c !== "string") throw pyError("TypeError", `expected string or bytes-like object, got '${pyType(c)}'`);
  const out: string[] = [];
  for (const m of c.matchAll(BASH_WRITE)) {
    for (const g0 of m.slice(1)) {
      if (!g0) continue;
      const g = pyStrip(g0).replace(/^['"]+|['"]+$/gu, "");
      if (g && !g.startsWith("&") && !DIGITS.test(g)) out.push(g);
    }
  }
  return out;
}

/** Walk up from cwd looking for .ratchet/track.md / cwd から上へ辿って .ratchet/track.md を探す */
export function findTrack(cwd: unknown): string | null {
  let d = pyAbspath(falsy(cwd) ? process.cwd() : cwd);
  for (;;) {
    const p = pyJoin(d, ".ratchet", "track.md");
    if (pyExists(p)) return p;
    const parent = pyDirname(d);
    if (parent === d) return null;
    d = parent;
  }
}

/** Strict UTF-8 with Python's words for the first broken byte (the whole file at once, as read() decodes it) /
 *  厳密な UTF-8。最初の壊れた byte を Python と同じ文で言う（read() と同じく file 全体を一度に） */
function utf8Check(b: Uint8Array): void {
  const fail = (s: number, e: number, why: string): never => {
    throw pyError("UnicodeDecodeError", e - s === 1
      ? `'utf-8' codec can't decode byte 0x${b[s].toString(16).padStart(2, "0")} in position ${s}: ${why}`
      : `'utf-8' codec can't decode bytes in position ${s}-${e - 1}: ${why}`);
  };
  const cont = (x: number) => x >= 0x80 && x <= 0xbf;
  for (let i = 0; i < b.length;) {
    const c = b[i];
    if (c < 0x80) { i++; continue; }
    let n: number;
    let lo = 0x80;
    let hi = 0xbf;
    if (c >= 0xc2 && c <= 0xdf) n = 1;
    else if (c >= 0xe0 && c <= 0xef) { n = 2; if (c === 0xe0) lo = 0xa0; if (c === 0xed) hi = 0x9f; }
    else if (c >= 0xf0 && c <= 0xf4) { n = 3; if (c === 0xf0) lo = 0x90; if (c === 0xf4) hi = 0x8f; }
    else return fail(i, i + 1, "invalid start byte");
    for (let k = 1; k <= n; k++) {
      if (i + k >= b.length) fail(i, b.length, "unexpected end of data");
      const x = b[i + k];
      if (k === 1 ? !(x >= lo && x <= hi) : !cont(x)) fail(i, i + k, "invalid continuation byte");
    }
    i += n + 1;
  }
}

const WHAT = new RegExp(`(?:^|(?<=\\n))#${S}*宣言している仕事[:：]${S}*([^\\n]+)(?=\\n|$)`, "u");
const PATHS_HEAD = new RegExp(`^${S}*paths${S}*:`, "u");
const PREREG_HEAD = new RegExp(`^${S}*preregistration${S}*:`, "u");
const indented = (line: string): boolean => line.startsWith(" ") || line.startsWith("\t") || line.startsWith("-");
const bullet = (s: string): string => pyStrip(s.replace(/^[- ]+/u, ""));   // s.lstrip("- ").strip()

/** The `A -> B` lines of `preregistration:` / `preregistration:` の `A -> B` を読む */
export function parsePairs(textIn: string, base: string): [string, string][] {
  const pairs: [string, string][] = [];
  let inBlock = false;
  const full = (x0: string): string => {
    const x = pyExpanduser(x0);
    return pyNormpath(x.startsWith("/") ? x : pyJoin(base, x));
  };
  for (const line of textIn.split("\n")) {
    if (PREREG_HEAD.test(line)) { inBlock = true; continue; }
    if (!inBlock) continue;
    let st = pyStrip(line);
    if (!st) continue;
    if (!indented(line)) break;
    st = bullet(st);
    if (!st.includes("->")) continue;
    const k = st.indexOf("->");
    pairs.push([full(pyStrip(st.slice(0, k))), full(pyStrip(st.slice(k + 2)))]);
  }
  return pairs;
}

/** The declaration's sentence and the places that may be touched; [null, [], []] when track.md cannot be opened (an OSError) /
 *  宣言の一文と、触ってよい場所を読む。開けなければ（OSError）[null, [], []] */
export function parseTrack(path: string): [string | null, string[], [string, string][]] {
  let raw: Buffer;
  try { raw = readFileSync(path); } catch (e) {
    if (typeof (e as { code?: unknown })?.code === "string") return [null, [], []];
    throw e;
  }
  utf8Check(raw);
  const body = new TextDecoder("utf-8", { ignoreBOM: true }).decode(raw).replace(/\r\n?/gu, "\n");
  const m = WHAT.exec(body);
  const what = m ? pyStrip(m[1]) : "(宣言の一文が書かれていない)";
  const paths: string[] = [];
  let inBlock = false;
  const base = pyDirname(pyDirname(pyAbspath(path)));
  for (const line of body.split("\n")) {
    if (PATHS_HEAD.test(line)) { inBlock = true; continue; }
    if (!inBlock) continue;
    let s = pyStrip(line);
    if (!s) continue;
    if (!indented(line)) break;
    s = bullet(s);
    if (s) {
      let p = pyExpanduser(s);
      if (!p.startsWith("/")) p = pyJoin(base, p);
      paths.push(pyNormpath(p));
    }
  }
  return [what, paths, parsePairs(body, base)];
}

/** The per-turn file (made in <state>/turns/) / ターンごとの file（<状態>/turns/ に作る） */
export function turnFile(d: Payload, turns: string = places().turns): string {
  pyMakedirs(turns);
  const key = !falsy(d.prompt_id) ? d.prompt_id : !falsy(d.session_id) ? d.session_id : "unknown";
  return pyJoin(turns, pyStr(key).replace(/[^A-Za-z0-9_-]/gu, "_") + ".json");
}

/** The fingerprint file (session_id + "|" + agent_id; a value that is not a str fails as Python's "+") / 指紋の file */
export function snapPath(d: Payload, turns: string = places().turns): string {
  const part = (v: unknown): string => {
    const x = falsy(v) ? "" : v;
    if (typeof x !== "string") throw pyError("TypeError", `can only concatenate str (not "${pyType(x)}") to str`);
    return x;
  };
  const key = part(d.session_id) + "|" + part(d.agent_id);
  return pyJoin(turns, "snap", key.replace(/[^A-Za-z0-9_-]/gu, "_") + ".json");
}

/** int(os.stat(p).st_mtime) and st_size, as Python makes st_mtime from seconds and nanoseconds / Python と同じ式の int(st_mtime) と大きさ */
function mtimeSize(p: string): [number, number] {
  const st = statSync(p, { bigint: true });
  let sec = st.mtimeNs / 1000000000n;
  let nsec = st.mtimeNs % 1000000000n;
  if (nsec < 0n) { sec -= 1n; nsec += 1000000000n; }
  return [Math.trunc(Number(sec) + Number(nsec) * 1e-9), Number(st.size)];
}

/** os.scandir(top), in the folder's own order: [folders (symlinks to folders too), the rest]; null when it cannot be listed /
 *  置き場そのものの順で [folder（folder への symlink も）, ほか]。並べられなければ null */
function scandir(top: string): [string[], string[]] | null {
  const dirs: string[] = [];
  const files: string[] = [];
  try {
    const h = opendirSync(top);
    try {
      for (let e = h.readSync(); e; e = h.readSync()) {
        let isDir = e.isDirectory();
        if (!isDir && e.isSymbolicLink()) isDir = pyIsdir(pyJoin(top, e.name));   // entry.is_dir() follows the link / link をたどる
        (isDir ? dirs : files).push(e.name);
      }
    } finally {
      h.closeSync();
    }
  } catch {
    return null;   // os.walk leaves out a folder it cannot list / os.walk は並べられない folder を外す
  }
  return [dirs, files];
}

/** Sizes and modification times **outside** the declaration: [fingerprint, cut]. **Its own state is skipped by path, not by name**
 *  (2026-08-24: `state` in SKIP_DIRS let `.state` through and every ledger write stopped the turn) /
 *  宣言の**外**の、大きさと更新時刻。[指紋, 打ち切ったか]。**自分の置き場は、名前ではなく道で飛ばす**（2026-08-24 に踏んだ）
 */
export function outsideDigest(base: string, allowed: string[]): [Map<string, [number, number]>, boolean] {
  const P = places();
  const al = allowed.map(real);
  const mine: string[] = [];
  //   turns/ is under the state folder, so the parent is skipped whole; the ledger's folder too / turns は置き場の下なので親ごと飛ばす。台帳の置き場も
  for (const x of [P.state, P.turns, pyDirname(P.log)]) if (x) mine.push(real(x));
  //   Also where lib/gate.mts really writes (node's join folds `..` by text, so a `lnk/../` state path can land elsewhere) /
  //   lib/gate.mts が実際に書く置き場も（node の join は `..` を字面で畳むので、`lnk/../` を含む道だと別の所に書く）
  for (const x of [stateDir(), pyDirname(logPath())]) if (x) mine.push(real(x));
  const skip = [...al, ...mine];
  const out = new Map<string, [number, number]>();
  const stack = [base];
  while (stack.length) {
    const top = stack.pop()!;
    const got = scandir(top);
    if (got === null) continue;
    const dirs = got[0].filter((x) => !SKIP_DIRS.has(x));
    const rp = real(top);
    if (skip.some((a) => rp === a || rp.startsWith(a.replace(/\/+$/u, "") + "/"))) continue;   // inside the declaration, or ours / 宣言の中と自分の置き場
    for (const f of got[1]) {
      if (out.size >= SNAP_CAP) return [out, true];
      const fp = pyJoin(top, f);
      let v: [number, number];
      try { v = mtimeSize(fp); } catch { continue; }
      out.set(real(fp), v);
    }
    for (const name of [...dirs].reverse()) {
      const next = pyJoin(top, name);
      if (!pyIslink(next)) stack.push(next);
    }
  }
  return [out, false];
}

/** Remember one write target for this turn. Returns true where Python left with sys.exit (a target outside the declaration was kept).
 *  **A relative path is resolved where the body is** (2026-08-24: resolving it where the hook is read `data/out.txt` as outside) /
 *  1 つの書き込み先を、そのターンぶん覚える。Python が sys.exit で抜けた所（宣言の外を覚えた）で true。**相対の道は、体の居場所で解く** */
function rememberOne(d: Payload, fp0: unknown, pairs: [string, string][], allowed: string[], turns: string): boolean {
  const base = falsy(d.cwd) ? process.cwd() : (d.cwd as string);   // a str here: findTrack failed on anything else / findTrack が型を確かめた
  let fp = pyExpanduser(needStr(fp0));
  if (!fp.startsWith("/")) fp = pyJoin(base, fp);
  fp = real(fp);

  //   The pre-registration rule: remember the result side and the pre-registration side for this turn. **Both sides resolved the same
  //   way** (realpath; with abspath on one side, macOS's /tmp and /private/tmp differ and the rule stops working)
  //   事前登録の条。結果側と事前登録側を、そのターンぶん覚える。**解き方を揃える**（片側が abspath だと macOS で /tmp と /private/tmp が別物になる）
  for (const [pre0, res0] of pairs) {
    const pre = real(pre0);
    const res = real(res0);
    if (fp === res || fp === pre) {
      const tf2 = turnFile(d, turns) + ".prereg";
      const cur2 = pyExists(tf2) ? loadJson(tf2, () => ({ res: [], pre: [] })) : { res: [], pre: [] };
      const side = pyItem(cur2, fp === res ? "res" : "pre");
      if (!pyIn(fp, side)) pyAppend(side, fp);
      dumpJson(tf2, cur2);
    }
  }

  //   Inside the declaration: not kept. **Only the outside is remembered** / 宣言の中なら記録しない。**外だけを覚える**
  if (allowed.map(real).some((a) => fp === a || fp.startsWith(a.replace(/\/+$/u, "") + "/"))) return false;
  //   The state folder itself is out of scope (its own records do not stop it) / 状態の置き場そのものは対象外（自分の記録で自分を止めない）
  if (fp.startsWith(pyAbspath(turns))) return false;
  const tf = turnFile(d, turns);
  const cur = pyExists(tf) ? loadJson(tf, () => []) : [];
  if (!pyIn(fp, cur)) {
    pyAppend(cur, fp);
    dumpJson(tf, cur);
  }
  return true;
}

function main(d: Payload): void {
  const P = places();
  const event = d.hook_event_name;
  const trackPath = findTrack(d.cwd);
  if (trackPath === null) {
    //   **Sleeping is recorded too**, at the end of a turn only: otherwise "0 cases" cannot be told from "never looked" /
    //   **寝ていたことも残す**（ターンの終わりだけ）。残さないと台帳の「0件」が「見て問題なし」か「そもそも見ていない」か区別できない
    if (event === "Stop" && falsy(d.stop_hook_active)) {
      record(d, "idle", "asleep", { declared: false });
      return;
    }
    return;   // **no declaration: asleep** / **宣言が無ければ寝ている**
  }

  const [what, allowed, pairs] = parseTrack(trackPath);

  // ---- Remember what the turn touched / 触った先を、そのターンぶん記録する ----
  if (event === "PostToolUse") {
    const tool = d.tool_name;
    if (!(typeof tool === "string" && WRITERS.includes(tool))) return;
    const ti = falsy(d.tool_input) ? {} : d.tool_input;
    if (!isDict(ti)) throw pyError("AttributeError", `'${pyType(ti)}' object has no attribute 'get'`);
    const targets: unknown[] = tool === "Bash" ? bashTargets(ti.command) : falsy(ti.file_path) ? [] : [ti.file_path];
    for (const fp of targets) {
      if (rememberOne(d, fp, pairs, allowed, P.turns)) return;
    }
    return;
  }

  // ---- At the end of the turn, put it in front / ターンの終わりに、突きつける ----
  if (event === "Stop") {
    // ---- The pass/fail criteria are written first / 合否基準を先に書かせる ----
    const tf2 = turnFile(d, P.turns) + ".prereg";
    if (pyExists(tf2) && falsy(d.stop_hook_active)) {
      const cur2 = loadJson(tf2, () => ({ res: [], pre: [] }));
      try { unlinkSync(tf2); } catch { /* OSError / OSError */ }
      const bad: [string, string, string][] = [];
      for (const [pre0, res0] of pairs) {
        const pre = real(pre0);
        const res = real(res0);
        if (!pyIn(res, pyGet(cur2, "res", []))) continue;
        if (!pyExists(pre)) bad.push([res, pre, text("track-guard.prereg_missing")]);
        else if (pyIn(pre, pyGet(cur2, "pre", []))) bad.push([res, pre, text("track-guard.prereg_touched")]);
      }
      if (bad.length) {
        const listed = bad.map(([r, p, w]) => text("track-guard.result_line", { name: pyBasename(r), why: w, pre: p })).join("\n");
        record(d, "deny", "off_track", {});
        process.stdout.write(JSON.stringify({ decision: "block", reason: text("track-guard.off_track_criteria", { listed }) }) + "\n");
        return;
      }
    }

    // ---- The fingerprint: **whether the outside of the declaration changed, whatever tool did it** / 指紋。**道具に依存せず、宣言の外が変わったかを見る** ----
    const [now, capped] = outsideDigest(pyDirname(pyDirname(pyAbspath(trackPath))), allowed);
    const sp = snapPath(d, P.turns);
    let prev: unknown = null;
    if (pyExists(sp)) prev = loadJson(sp, () => null);
    try {
      pyMakedirs(pyDirname(sp));
      writeFileSync(sp, JSON.stringify(Object.fromEntries(now)));
    } catch { /* the fingerprint is not kept this turn / この回の指紋は残らない */ }
    const moved: string[] = [];
    if (prev !== null) {
      for (const [k, v] of now) {
        if (!pyEq(pyGet(prev, k, null), v)) moved.push(k);
      }
      for (const k of pyIter(prev)) {
        if (Array.isArray(k) || isDict(k)) throw pyError("TypeError", `unhashable type: '${pyType(k)}'`);
        if (!(typeof k === "string" && now.has(k))) moved.push(pyConcat(k, "（消えた）"));
      }
    }

    const tf = turnFile(d, P.turns);
    if (!pyExists(tf) && !moved.length) {
      //   **The passing step is recorded too** (2026-08-24; pointed out by qm, from control 2): the most ordinary case, which left silently /
      //   **通した段も残す。**（2026-08-24。指摘は qm、対照2 から）いちばん普通の場合で、黙って抜けていた
      record(d, "pass", "ok", { declared: true, stray: 0, seen: now.size, seeded: prev === null, capped });
      return;
    }
    const stray = pyExists(tf) ? loadJson(tf, () => []) : [];
    try { unlinkSync(tf); } catch { /* **once a turn** / **1ターンにつき1回だけ止める** */ }
    for (const m of moved) {                 // **add what the fingerprint saw** / **指紋で見えた分を足す**
      if (!pyIn(m, stray)) pyAppend(stray, m);
    }
    if (falsy(stray) || !falsy(d.stop_hook_active)) {
      record(d, "pass", "ok", { declared: true, stray: pyLen(stray), seen: now.size, seeded: prev === null, capped });
      return;
    }
    const listed = pyHead(stray, 12).map((p) => {
      if (typeof p !== "string") throw pyError("TypeError", `can only concatenate str (not "${pyType(p)}") to str`);
      return "  " + p;
    }).join("\n");
    const n = pyLen(stray);
    const more = n > 12 ? text("track-guard.more", { n: n - 12 }) : "";
    record(d, "deny", "off_track", { stray: n, seen: now.size, capped });
    process.stdout.write(JSON.stringify({ decision: "block", reason: text("track-guard.off_track", {
      what: what ?? "None", track_path: trackPath, listed, more }) }) + "\n");
    //   **Stopping ends here** (2026-08-24: without the exit, the row `track_ok` followed the deny) / **止めたら、そこで終わる**
    return;
  }

  //   **Events other than Stop** (the denominator; pointed out by qm, 2026-08-21) / **Stop 以外の行事**（分母。qm の指摘 2026-08-21）
  record(d, "pass", "ok", { declared: true });
}

export { main };

//   Run only as the entry (lib/gate.mts compares the real paths). A crash closes (lib/gate.mts run)
//   入口のときだけ走る（実の道で比べるのは lib/gate.mts）。落ちたら閉じる（lib/gate.mts の run）
if (isEntry(import.meta.url)) await run(HOOK, main);
