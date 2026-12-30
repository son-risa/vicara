// **The idle check**: run the whole mutation test a little at a time while the machine is idle (moved from scripts/mutation_idle.py,
// P4, 2026-11-11; the Python file was removed the same day).
// **空いている時の点検** —— 変異試験の全件を、機械が空いている時に少しずつ当てる（scripts/mutation_idle.py から移した。P4、2026-11-11。Python の file は同じ日に消した）。
//
//   **Both stay for a while.** launchd (~/Library/LaunchAgents/com.ratchet.mutation-idle.plist) still starts the Python file. The
//   switch of the plist and the removal of the .py come together in a later PR, with the user's approval.
//   **しばらく 2 つが並ぶ。** launchd はまだ Python の file を起こす。plist の切り替えと .py の削除は、利用者の承認を得て後の PR で一度にやる。
//
//   Why (from the Python file): heavy work must not run while Claude Code or AMATE is in use, but the full mutation run is the check
//   that the machinery has not rotted. → **Only while neither a person nor Claude is using the machine, at low priority, oldest
//   targets first.** Stop when use starts.
//   なぜ: 作業中に重い処理を走らせてはいけない。一方で全件の変異試験は腐っていないかの点検として必須。
//   → **人も Claude も使っていない時だけ、低い優先度で、古い的から順に当てる。** 使われ始めたら止める。
//
//   Idle means all of (start only then; stop when one breaks) / 空いている、の定義:
//     power    on AC (`pmset -g batt`) / 電源が AC
//     person   input older than IDLE_HUMAN seconds (`ioreg` HIDIdleTime) / 人の入力が IDLE_HUMAN 秒より前
//     Claude   no conversation log (`~/.claude/projects/**/*.jsonl`) written for IDLE_CLAUDE seconds (not looked at by night,
//              MAYNAE_IDLE_NIGHT) / 会話の記録が IDLE_CLAUDE 秒書かれていない（夜は見ない）
//     load     1-minute load under LOAD_MAX at the start (plus our own JOBS between batches) / 負荷（束の間は自分の並列を足す）
//     overlap  no other mutation run (`mutation-run-*.txt`), and no CI reservation (`ci-reserve.txt`) at the start
//              / 他の変異試験が走っていない・CI の予約が無い（始めだけ）
//
//   **Replaceable for tests** (the Python tests assigned module globals; ESM exports cannot be assigned): every setting is a field
//   of `C`, and every function main and idle_reasons call is a field of `M`. A test assigns `M.on_ac = () => true` and puts it back.
//   **on_ac, human_idle_sec and other_runs start macOS tools (pmset, ioreg)**: a test must replace them, or it fails on Linux.
//   **試験のための差し替え口**（Python の試験は module の名前を書き換えていた。ESM の export は書き換えられない）: 設定は全部 `C` の欄、
//   main と idle_reasons が呼ぶ関数は全部 `M` の欄。試験は `M.on_ac = () => true` と書き、後で戻す。
//   **on_ac・human_idle_sec・other_runs は macOS の道具（pmset・ioreg）を起こす**: 試験は差し替えないと Linux で落ちる。
//
//   Usage / 使い方:
//     node plugins/vicara/scripts/mutation_idle.mts --status     only shows whether idle and the next targets / 見るだけ
//     node plugins/vicara/scripts/mutation_idle.mts              runs when idle (does nothing otherwise) / 空いていれば走る
//     node plugins/vicara/scripts/mutation_idle.mts --force      runs one batch without looking at idleness / 1 束だけ走る
//     node plugins/vicara/scripts/mutation_idle.mts --no-targets the other checks only, no target is broken (GitHub does) / 的は当てない
//
//   **Other repos (maynae) go one group at a time** (2026-12-15): vicara and each other repo take batches in turn; an other repo's
//   batches walk its targets group by group in the order of `GROUPS` (守りの門 → 合流 → 確かめ → 伝え方 → 体 → 知らせ → 土台), and a
//   group whose targets were all hit closes its round in that repo's check ledger (`rounds`: red, not red = rot candidates, undecided).
//   Every batch, vicara's own too (2026-12-25), holds a slot ticket (maynae's slot tool); with no room the batch is skipped. --force is not turned away.
//   **ほかの repo（maynae）は組を 1 つずつ回す**（2026-12-15）。vicara とほかの repo が束を順に取り、ほかの repo は `GROUPS` の順に組ごとに
//   的を当て、組の的を全部当てたら、その repo の点検の台帳に一巡を閉じる（`rounds`: 赤・赤にならない＝腐った的の候補・判定できない）。
//   どの束も（2026-12-25 から vicara 自身の束も）枠の札（maynae の slot の道具）を持って走り、枠が空いていなければ見送る。--force は見送らない。
//   The same batch by hand (what the 12-14 run did, with MAYNAE_MUT_JOBS=8 and every key) / 同じ束を手で当てる（12-14 は並列 8・全部の鍵）:
//     cd <maynae clone> && MAYNAE_LANG=ja MAYNAE_MUT_JOBS=<n> node <vicara>/plugins/vicara/vendor/maynae/slot/slot.ts run --name maynae-mut -- \
//       node "$(node <vicara>/plugins/vicara/scripts/req_tools.mts)/mutation/bin/run-mutation.ts" --repo . --ledger .vicara/ledger --production \
//       --only-keys keys.txt --result-json res.json --base-cache bc.json
//     (the short script is the one maynae's runners.json declares, one test file per target / 短い台本は maynae の runners.json の宣言)
//
//   **Where it differs from Python** (each is in the report of the move; none changes a decision on well-formed input):
//   **Python との違い**（移した報告の便に全部書いた。形の正しい入力では判断を変えない）:
//     - The lock between checks: on macOS `open(O_EXLOCK|O_NONBLOCK)` on the same `<STATE>/lock`, so it excludes the Python checker
//       too (both are flock locks). Elsewhere (no flock in node) `<STATE>/lock.pid` made with O_EXCL; a holder that died is taken over
//       / 点検どうしの錠: macOS は同じ `<STATE>/lock` を O_EXLOCK で開く（Python の flock とも排他）。ほかの OS は `lock.pid` を O_EXCL で作る。
//     - A missing pmset / ioreg / git / ps: Python raises; here the read fails closed (not on AC, input unknown, cannot tell).
//       / 道具が無い: Python は例外、ここは読めない側に倒す。
//     - Group numbers <= 0 in a groups file are not killed (Python's killpg(0) would kill its own group). / 組の番号 0 以下は止めない。
//     - Alert names must match `^[a-z][a-z0-9-]*$` with no trailing newline (Python's `$` also took "name\n").
//       / 知らせ先の名前に末尾の改行を許さない。
//     - A conversation-log line that is JSON but not an object, or whose message/content has the wrong type, is skipped
//       (Python raised AttributeError / TypeError and the run stopped). / 形の違う記録の行は読み飛ばす（Python は例外で止まった）。
//     - A ledger that is JSON but not an object reads as empty (Python crashed later). / 台帳が object でなければ空と読む。
//     - The batch child gets no NODE_TEST_CONTEXT (only set under node --test). / 束の子に NODE_TEST_CONTEXT を渡さない。
//     - Argument errors print the same kind of usage line, with this file's name. / 引数の誤りの文の prog 名がこの file の名前。
import { spawn, spawnSync, type ChildProcess, type SpawnOptions } from "node:child_process";
import {
  closeSync, constants as FS, existsSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync,
  statSync, unlinkSync, writeFileSync, writeSync,
} from "node:fs";
import { constants as OSC, hostname, loadavg } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RUNNER, toolsDir } from "./req_tools.mts";
import * as D from "./mutation_defer.mts";
import * as A from "./mutation_auto.mts";
import * as SL from "../vendor/maynae/slot/slot.ts";
import { review as modelReview } from "./model_review.mts";
import { pyExpanduser, pyFixed1, pyJsonParse } from "../vendor/maynae/hooks/push-guard.mts";
import { procAgeSec } from "../hooks/run-guard.mts";

type Dict = Record<string, any>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const get = D.get;
const truthy = D.truthy;
const pySorted = D.pySorted;
const STRICT = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const LOOSE = new TextDecoder("utf-8");

// ---------------------------------------------------------------- the Python pieces / Python の部品
//   Python's whitespace (str.isspace): JS \s also takes U+FEFF and misses \x1c-\x1f and \x85 / Python の空白
const PYWS = "[\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const TRIM = new RegExp(`^${PYWS}+|${PYWS}+$`, "gu");
/** int(str) / int(str) */
export function pyInt(s: string): number {
  const t = s.replace(TRIM, "");
  if (!/^[+-]?\d(?:_?\d)*$/u.test(t)) throw new Error(`invalid literal for int() with base 10: '${s}'`);
  return Number(t.replace(/_/gu, ""));
}
/** float(str) / float(str) */
export function pyFloat(s: string): number {
  const t = s.replace(TRIM, "");
  const m = /^([+-]?)(inf|infinity|nan)$/iu.exec(t);
  if (m) return /nan/iu.test(m[2]) ? NaN : m[1] === "-" ? -Infinity : Infinity;
  if (!/^[+-]?(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?$/u.test(t)) {
    throw new Error(`could not convert string to float: '${s}'`);
  }
  return Number(t.replace(/_/gu, ""));
}
/** repr(float) / repr(float) */
export function pyFloatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, e] = Math.abs(x).toExponential().split("e");
  const exp = Number(e), digits = mant.replace(".", ""), sign = x < 0 ? "-" : "";
  if (exp >= -4 && exp < 16) {
    if (exp >= 0) {
      const ip = digits.slice(0, exp + 1).padEnd(exp + 1, "0"), fp = digits.slice(exp + 1);
      return sign + ip + "." + (fp || "0");
    }
    return sign + "0." + "0".repeat(-exp - 1) + digits;
  }
  return sign + (digits.length > 1 ? digits[0] + "." + digits.slice(1) : digits) + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
}
/** str() of a JSON value inside an f-string / f 文字列の中の str() */
export function pyStr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : pyFloatRepr(v);
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
/** str.splitlines() / str.splitlines() */
function pySplitlines(s: string): string[] {
  const out = s.split(/\r\n|[\n\r\x0b\x0c\x1c-\x1e\x85\u2028\u2029]/u);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}
/** str.split() with no separator / 区切り無しの str.split() */
const pySplitWs = (s: string): string[] => s.split(new RegExp(`${PYWS}+`, "u")).filter((x) => x !== "");
/** str.strip() / str.strip() */
const pyStrip = (s: string): string => s.replace(TRIM, "");
/** s[:n] / s[-n:] by code points / 符号点で切る */
const head = (s: string, n: number): string => [...s].slice(0, n).join("");
const tail = (s: string, n: number): string => [...s].slice(-n).join("");
/** calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%S")); null where Python raises ValueError / 読めなければ null */
export function utcStamp(s: string): number | null {
  const m = /^(\d\d\d\d)-(1[0-2]|0[1-9]|[1-9])-(3[01]|[12]\d|0[1-9]|[1-9]| [1-9])[Tt](2[0-3]|[0-1]\d|\d):([0-5]\d|\d):(6[0-1]|[0-5]\d|\d)$/u.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1).map((x) => Number(x.trim()));
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  if (y < 1 || d > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]) return null;
  const t = Date.UTC(2000, mo - 1, d, h, mi, se) / 1000;    // Date.UTC maps years 0-99 to 19xx: set the year apart / 年は別に足す
  const dt = new Date(t * 1000);
  dt.setUTCFullYear(y);
  return dt.getTime() / 1000;
}
const pad = (n: number): string => String(n).padStart(2, "0");
/** time.strftime with %Y %m %d %H %M on local time / 現地時刻の strftime */
export function strftime(fmt: string, t: number = Date.now() / 1000): string {
  const d = new Date(t * 1000);
  return fmt.replace(/%([YmdHM])/gu, (_m, c: string) => (c === "Y" ? String(d.getFullYear()).padStart(4, "0")
    : c === "m" ? pad(d.getMonth() + 1) : c === "d" ? pad(d.getDate()) : c === "H" ? pad(d.getHours()) : pad(d.getMinutes())));
}
const env = (k: string, d: string): string => (k in process.env ? process.env[k]! : d);
const now = (): number => Date.now() / 1000;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** A sleep that ends early when `end` settles (no timer is left behind) / `end` で早く終わる sleep（時計を残さない） */
const sleepOr = (ms: number, end: Promise<void>): Promise<void> => new Promise((r) => {
  const t = setTimeout(r, ms);
  void end.then(() => { clearTimeout(t); r(); });
});
/** isdir that follows links / リンクをたどる isdir */
const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
const mtime = (p: string): number => statSync(p).mtimeMs / 1000;

/** glob.glob(join(root, "**", <name pattern>), recursive=True): hidden names are not matched, links to folders are followed /
 *  glob の `**`: 隠れた名前は合わない。folder へのリンクはたどる */
function globDeep(root: string, name: RegExp): string[] {
  const out: string[] = [], seen = new Set<string>();
  const walk = (dir: string): void => {
    let real: string;
    try { real = realpathSync(dir); } catch { return; }
    if (seen.has(real)) return;
    seen.add(real);
    let names: string[];
    try { names = readdirSync(dir); } catch { return; }
    for (const n of names.sort()) {
      if (n.startsWith(".")) continue;
      const p = join(dir, n);
      if (name.test(n)) out.push(p);
      if (isDir(p)) walk(p);
    }
  };
  walk(root);
  return out;
}
/** glob.glob(join(dir, <name pattern>)) / 1 段の glob */
function globFlat(dir: string, name: RegExp): string[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  return names.filter((n) => !n.startsWith(".") && name.test(n)).sort().map((n) => join(dir, n));
}

// ---------------------------------------------------------------- settings / 設定
//   The same names and defaults as the Python file; a value Python's int()/float() would refuse throws at load, as Python did
//   Python の file と同じ名前と既定。Python の int()・float() が読めない値は、Python と同じく読み込みで落ちる
const STATE0 = D.idle_state_dir();
export const C = {
  IDLE_HUMAN: pyInt(env("MAYNAE_IDLE_HUMAN", "300")),      // seconds / 秒
  IDLE_CLAUDE: pyInt(env("MAYNAE_IDLE_CLAUDE", "600")),    // seconds / 秒
  LOAD_MAX: pyFloat(env("MAYNAE_IDLE_LOAD", "4")),
  BATCH: pyInt(env("MAYNAE_IDLE_BATCH", "12")),            // targets per batch / 1 束の的の数
  JOBS: pyInt(env("MAYNAE_IDLE_JOBS", "3")),               // avoids swap on 8GB / 8GB でスワップを避ける
  WATCH_EVERY: 20,                                          // seconds / 秒
  GRACE: 20,                                                // seconds from SIGTERM to KILL / SIGTERM から KILL までの秒
  //   **How many versions in a row a target may stay undecided before an alert** (2026-10-06): died / unjudged targets are not hit
  //   again within one version (the blocked list); each new version hits them once, and this many in a row writes a letter
  //   **同じ的が何版続けて判定できなければ知らせるか**（2026-10-06）
  BLOCKED_STREAK: pyInt(env("MAYNAE_IDLE_BLOCKED_STREAK", "3")),
  //   **Whole-run grading** (2026-11-16, owner-san): after each ordinary batch, while no deferred target is due, this many targets are hit
  //   with neither the short script nor stopping early, every check run to the end, so the other promises' checks are graded too and the
  //   collateral is counted in full. Oldest whole-run grading first. 0 turns it off
  //   **全員で採点**（2026-11-16、オーナーさんの決め）: ふつうの束の後、持ち越しが無い間、この本数の的を短い台本も早止めも使わずに当て、
  //   全部の検査を最後まで走らせる（ほかの約束の検査も採点し、巻き添えを全部数える）。全員で採点した時刻が古い的から。0 で止める
  FULL_BATCH: pyInt(env("MAYNAE_IDLE_FULL_BATCH", "3")),
  //   **Targets made by fixed breakage patterns** (2026-11-18, Exit Zero 4, mutation_auto.mts): after whole-run grading, once per start,
  //   this many, oldest first. Their own ledger (auto.json); a target that stays green is listed, nothing is stopped. 0 turns it off
  //   **決まった壊し方で作る的**（2026-11-18、Exit Zero 4）: 全員で採点の後、1 回の起動で 1 度だけ、この本数を古い順に当てる。
  //   台帳は別（auto.json）。緑のまま残った的は一覧に出すだけで、何も止めない。0 で止める
  AUTO_BATCH: pyInt(env("MAYNAE_IDLE_AUTO_BATCH", "6")),
  AUTO_TIMEOUT: pyInt(env("MAYNAE_IDLE_AUTO_TIMEOUT", "120")),     // seconds per target; a gate test file takes 0–9 s / 的 1 本の秒の上限
  STATE: STATE0,
  TREE: join(STATE0, "tree"),                               // the check's own clone, not the working tree / 点検専用の複製
  LEDGER: join(STATE0, "ledger.json"),
  //   The morning collect's log (vicara/send/collect.mts, launchd at 5:30); a log unwritten this long means the collect stopped /
  //   毎朝の記録集めの記録。これだけ書かれなければ、集めが止まっている
  COLLECT_LOG: pyExpanduser(env("VICARA_COLLECT_LOG", "~/vicara-data/collect.log")),
  REMOTE: env("MAYNAE_IDLE_REMOTE", "https://github.com/son-risa/vicara.git"),
  //   **Other repos' ledgers, hit in the same check** (2026-12-12, policy P29): "name=remote" separated by spaces; empty turns it off.
  //   maynae holds the canonical ledger of its gates (.vicara/ledger/), and nothing else hits it automatically
  //   **ほかの repo の台帳も同じ点検で当てる**（2026-12-12、方針 P29）。「名前=remote」を空白で区切る。空なら当てない。
  //   maynae は自分の門の正本の台帳（.vicara/ledger/）を持ち、ほかに自動で当てるものが無い
  OTHERS: env("MAYNAE_IDLE_OTHERS", "maynae=https://github.com/son-risa/maynae.git"),
  PROJECTS: pyExpanduser(env("MAYNAE_IDLE_PROJECTS", "~/.claude/projects")),
  //   **Only on a machine without Claude**, this flag stops looking at the conversation logs (default: look; unreadable = busy)
  //   **Claude を使わない機械だけ**、この旗で「会話の記録を見ない」にする
  NO_CLAUDE: process.env.MAYNAE_IDLE_NO_CLAUDE === "1",
  //   **By night the Claude conversations are not looked at** (2026-10-21, owner-san: "run the night check even when the PC is not
  //   fully idle"). Person, power, load and overlap are still looked at. "h-h", may cross 0 o'clock; empty means no night
  //   **夜は Claude の会話を見ない**（2026-10-21、オーナーさんの決め）。人の入力・電源・負荷・重なりは夜も見る。「時-時」、0 時をまたいでよい
  NIGHT: env("MAYNAE_IDLE_NIGHT", "0-7"),
  //   **The letters' folder and roster use the same formula as the letter tool (`scripts/handoff.mts`)**
  //   **便の置き場と名簿は、便の器と同じ式**
  HANDOFF_DIR: process.env.HANDOFF_DIR || pyExpanduser("~/handoff"),
  ROSTER: "",
  SENDER: "idle",                                           // the sender's name on letters / 便の差出の名前
};
C.ROSTER = process.env.HANDOFF_ROSTER || join(C.HANDOFF_DIR, "parties.json");
const NAME_OK = /^[a-z][a-z0-9-]*$/u;

/** The newest log file when last judged busy (shown in the reason) / 空いていないと判じたときの、いちばん新しい記録の file */
export const LAST_BUSY: { file: string | null } = { file: null };

/** One line of the record. **The time first** (month-day hour:minute) / 記録の 1 行。**先頭に時刻** */
export function say(msg: string): void {
  M.write(strftime("%m-%d %H:%M ") + msg.trimStart() + "\n");
}

/** Where the marks of mutation runs live. **The same formula as `lib/gate.mts` stateDir and the mutation harness** (launchd does not
 *  inherit the shell, so a split formula misses running tests) /
 *  変異試験の印の置き場。**`lib/gate.mts` の stateDir・変異の器と同じ式** */
export function state_dir(): string {
  return process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || pyExpanduser("~/.local/state"), "ratchet");
}

function sh(cmd: string[], cwd?: string) {
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd, encoding: "utf8", stdio: ["inherit", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
  return { returncode: r.error ? null : r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

// ---------------------------------------------------------------- idle or not / 空いているか
/** On AC power. **False when it cannot be read** (never assume idle) / AC につながっているか。**読めなければ False** */
export function on_ac(): boolean {
  const r = sh(["pmset", "-g", "batt"]);
  return r.returncode === 0 && r.stdout.includes("AC Power");
}

/** Seconds since the person's input. **null when it cannot be read** / 人の入力からの秒。**読めなければ null** */
export function human_idle_sec(): number | null {
  const r = sh(["ioreg", "-c", "IOHIDSystem"]);
  for (const line of pySplitlines(r.stdout)) {
    if (line.includes("HIDIdleTime")) {
      const i = line.lastIndexOf("=");
      if (i < 0) return null;
      try { return pyInt(line.slice(i + 1)) / 1e9; } catch { return null; }
    }
  }
  return null;
}

/** The time of the last line of a log (`timestamp`, UTC ISO 8601). **fallback (the file's mtime) when it cannot be read**.
 *  **The mtime alone cannot tell a conversation** (2026-09-30: the last line was 23:45 but the mtime 04:50) /
 *  記録の末尾の行の時刻。**読めなければ fallback**。**file の更新時刻だけでは会話の有無を判じられない** */
export function last_line_time(p: string, fallback: number): number {
  let text: string;
  try {
    const fd = openSync(p, "r");
    try {
      const size = statSync(p).size, start = Math.max(0, size - 65536);
      const buf = Buffer.alloc(size - start);
      const n = readSync(fd, buf, 0, buf.length, start);
      text = LOOSE.decode(buf.subarray(0, n));
    } finally { closeSync(fd); }
  } catch { return fallback; }
  const lines = pySplitlines(text);
  for (let i = lines.length - 1; i >= 0; i--) {
    let o: unknown;
    try { o = pyJsonParse(lines[i]); } catch { continue; }
    const ts = get(o, "timestamp");
    if (!isDict(o) || typeof ts !== "string") continue;
    const t = utcStamp(head(ts, 19));
    if (t !== null) return t;
  }
  return fallback;
}

/** Seconds since a conversation log was last written. **null when there is no log at all** (the caller reads that as busy). Only files
 *  with a recent mtime have their last line read (the mtime is never earlier than the line) /
 *  会話の記録が最後に書かれてからの秒。**記録が 1 本も無ければ null**。更新時刻が近い file だけ末尾の行の時刻を読む */
export function claude_idle_sec(at: number | null = null): number | null {
  const n = truthy(at) ? at as number : now();
  let newest: number | null = null, who: string | null = null;
  for (const p of globDeep(C.PROJECTS, /\.jsonl$/u)) {
    let t: number;
    try { t = mtime(p); } catch { continue; }
    if (n - t < C.IDLE_CLAUDE) t = last_line_time(p, t);
    if (newest === null || t > newest) { newest = t; who = p; }
  }
  LAST_BUSY.file = who;
  return newest === null ? null : n - newest;
}

/** Marks of other mutation runs (running). Counts **marks whose process is alive** and **marks that cannot be read** (read as
 *  running). The mark is "tree path \n PID" (written by the harness's mark_start) /
 *  他の変異試験の印（走行中）。**過程が生きているもの**と、**読めない印**を数える。印の中身は「木の道 ＼n PID」 */
export function other_runs(): string[] {
  const alive: string[] = [];
  for (const p of globFlat(M.state_dir(), /^mutation-run[\s\S]*\.txt$/u)) {
    let pid: number;
    try {
      const lines = STRICT.decode(readFileSync(p)).split("\n");
      if (lines.length < 2) throw new Error("IndexError");
      pid = pyInt(lines[1]);
    } catch {
      if (existsSync(p)) alive.push(p);
      continue;
    }
    try {
      process.kill(pid, 0);
    } catch (e) {
      //   Another user's process (EPERM) is alive, but its number can be a reused one too: its age is looked at below (2026-12-25; a
      //   system process with the number of a finished run stopped the check from 08:25 to noon) /
      //   ほかの利用者の過程（EPERM）は生きているが、番号の使い回しもありうるので、下で年齢を見る（2026-12-25 に朝から昼まで止まった）
      if ((e as { code?: string }).code === "ESRCH") continue;
    }
    //   **A process younger than its mark is a reused number, not the run** (2026-12-05; on 12-01 a left mark stopped the check for
    //   about 9 hours). Same rule as run-guard's mutationPick; a start that cannot be read counts as running /
    //   **印より若い過程は、番号の使い回しで走行ではない**（2026-12-05。12-01 に残った印で点検が約 9 時間止まった）。run-guard と同じ見分け方。
    //   開始時刻が読めなければ走行中と読む
    let age: number;
    try { age = now() - mtime(p); } catch { continue; }   // the mark went away / 印が消えた
    const born = procAgeSec(pid);
    if (born !== null && born + 5 < age) continue;
    alive.push(p);
  }
  return alive;
}

/** Stopped by other runs' marks this long, a letter goes out (once per stretch) / 他の走行の印でこれだけ止まり続けたら便を書く（続く間 1 回） */
export const STALL_SEC = 4 * 3600;

/** **A check stopped by other runs' marks does not stop silently** (2026-12-05, from "open loop" in Black Box Thinking): the first
 *  stopped start is kept in the ledger (`stall`); after STALL_SEC, one letter per alert address names the marks. A start with no marks
 *  clears it. Returns whether the ledger changed /
 *  **他の走行の印で止まった点検は、黙って止まらない**（2026-12-05、『失敗の科学』の「開いた輪」から）。止まった最初の起動を台帳（`stall`）に
 *  残し、STALL_SEC を過ぎたら知らせ先ごとに便を 1 通書いて印を名指す。印の無い起動で消す。台帳を変えたかを返す */
export function stall_check(led: Dict, runs: string[], t: number = now()): boolean {
  if (!runs.length) {
    if (!Object.hasOwn(led, "stall")) return false;
    delete led.stall;
    return true;
  }
  if (!isDict(led.stall)) { led.stall = { since: t, sent: [] }; return true; }
  const st = led.stall as Dict;
  if (t - (st.since as number) < STALL_SEC || (Array.isArray(st.sent) && st.sent.length)) return false;
  const marks = runs.map((p) => {
    let raw = "";
    try { raw = STRICT.decode(readFileSync(p)).split("\n").slice(0, 2).join(" ／ PID "); } catch { raw = "（読めない）"; }
    return `- \`${p}\` —— ${raw}`;
  }).join("\n");
  const since = st.since as number;
  const sent: string[] = [];
  for (const to of alerts_to()) {
    const name = `${strftime("%Y-%m-%d", t)}-${C.SENDER}-to-${to}-点検が他の走行の印で止まっている-${strftime("%H%M", t)}.md`;
    const body = `# ${C.SENDER} → ${to}: 点検が他の走行の印で止まっている（${strftime("%Y-%m-%d %H:%M", since)} から）\n\n`
      + "**依頼: 下の印が本当に走っている変異試験のものか確かめ、走っていなければ印を消してください。**"
      + "この便は空いている時の点検（`scripts/mutation_idle.mts`）が書きました。印が残っている間、点検は始まりません。\n\n"
      + `## 印\n\n${marks}\n`;
    try {
      mkdirSync(C.HANDOFF_DIR, { recursive: true });
      writeFileSync(join(C.HANDOFF_DIR, `${name}`), body, { flag: "wx" });
    } catch { continue; }
    sent.push(name);
  }
  st.sent = sent.length ? sent : [`（知らせ先が無い ${strftime("%Y-%m-%d %H:%M", t)}）`];
  say(`他の走行の印で ${Math.round((t - since) / 3600)} 時間止まっている。便 ${sent.length} 通`);
  return true;
}

/** The morning collect unwritten this long is reported / 毎朝の記録集めがこれだけ書かれなければ知らせる */
export const COLLECT_QUIET_SEC = 30 * 3600;

/** **The morning collect does not stop silently** (2026-12-05): the collect reports its own failures and a quiet idle check; this
 *  is the other way round. When its log has not been written for COLLECT_QUIET_SEC (and this machine has been awake that long), one
 *  letter per alert address, once per stretch (`collect_quiet` in the ledger). No log at all is a machine without the collect, not a
 *  stop. Returns whether the ledger changed /
 *  **毎朝の記録集めを黙って止まらせない**（2026-12-05）。集めは自分の失敗と黙った点検を知らせる。こちらはその逆向き。記録が
 *  COLLECT_QUIET_SEC 書かれず（その間この機械が起きていれば）、知らせ先ごとに便を 1 通、続く間 1 回（台帳の `collect_quiet`）。
 *  記録が無いのは集めの無い機械で、止まりではない。台帳を変えたかを返す */
export function collect_quiet(led: Dict, t: number = now(), awake: number | null = awake_sec(t)): boolean {
  let m: number | null = null;
  try { m = mtime(C.COLLECT_LOG); } catch { m = null; }
  const quiet = m !== null && t - m > COLLECT_QUIET_SEC && (awake === null || awake > COLLECT_QUIET_SEC);
  if (!quiet) {
    if (!Object.hasOwn(led, "collect_quiet")) return false;
    delete led.collect_quiet;
    return true;
  }
  if (isDict(led.collect_quiet)) return false;
  const hours = Math.round((t - (m as number)) / 3600);
  const sent: string[] = [];
  for (const to of alerts_to()) {
    const name = `${strftime("%Y-%m-%d", t)}-${C.SENDER}-to-${to}-毎朝の記録集めが止まっている-${strftime("%H%M", t)}.md`;
    const body = `# ${C.SENDER} → ${to}: 毎朝の記録集めが ${hours} 時間止まっている\n\n`
      + "**依頼: launchd の `com.vicara.collect` が動いているか確かめてください。**"
      + "この便は空いている時の点検（`scripts/mutation_idle.mts`）が書きました。\n\n"
      + `- 記録: \`${C.COLLECT_LOG}\`（最後に書かれたのは ${strftime("%Y-%m-%d %H:%M", m as number)}）\n`;
    try {
      mkdirSync(C.HANDOFF_DIR, { recursive: true });
      writeFileSync(join(C.HANDOFF_DIR, name), body, { flag: "wx", encoding: "utf8" });   // never overwrite / 上書きしない
    } catch { continue; }
    sent.push(name);
  }
  led.collect_quiet = { since: t, sent: sent.length ? sent : [`（知らせ先が無い ${strftime("%Y-%m-%d %H:%M", t)}）`] };
  say(`毎朝の記録集めが ${hours} 時間止まっている。便 ${sent.length} 通`);
  return true;
}

/** Seconds since this machine last woke, or null when it never slept or cannot say (Linux) /
 *  この機械が最後に起きてからの秒。眠っていない・読めない（Linux）なら null */
export function awake_sec(t: number = now()): number | null {
  const r = spawnSync("sysctl", ["-n", "kern.waketime"], { encoding: "utf-8", timeout: 5000 });
  const m = /sec = (\d+)/u.exec(r.stdout ?? "");
  const w = m ? Number(m[1]) : 0;
  return w > 0 ? t - w : null;
}

/** The load limit. **Between batches our own parallel share (own) is added** (2026-10-02: the 1-minute load keeps our 3 jobs for a
 *  while, so 4.0 stopped after every batch) / 負荷の上限。**束と束の間は、直前まで走っていた自分の並列の分（own）を足す** */
export function load_limit(own = 0): number {
  return C.LOAD_MAX + own;
}

/** The CI reservation (2026-11-11, owner-san): when the mark `ci-reserve.txt` (the end as UNIX seconds) is ahead, that time HH:MM.
 *  A mark that cannot be read means no reservation /
 *  CI の予約: 印 `ci-reserve.txt`（中身は終わりの UNIX 秒）が先なら、その時刻 HH:MM。読めない印は予約なし */
export function ci_reserved(at: number | null = null): string | null {
  let t: number;
  try {
    const w = pySplitWs(STRICT.decode(readFileSync(join(M.state_dir(), "ci-reserve.txt"))));
    if (!w.length) return null;
    t = pyFloat(w[0]);
  } catch { return null; }
  const n = at === null ? now() : at;
  //   More than 24 hours ahead, inf and nan are a slip (a value in milliseconds, …): no reservation (p4-disp review)
  //   24 時間より先・inf・nan は書き違い（ミリ秒の値など）と読み、予約なし（p4-disp の査読）
  return n < t && t <= n + 86400 ? strftime("%H:%M", t) : null;
}

/** Whether it is night now (between the hours of `NIGHT`). The start hour is in, the end hour out. An unreadable value means no night /
 *  いまが夜か。始めの時は含み、終わりの時は含まない。読めない書き方なら夜は無い */
export function is_night(hour: number | null = null): boolean {
  const h = hour === null ? new Date().getHours() : hour;
  let a: number, b: number;
  try {
    const p = C.NIGHT.split("-");
    if (p.length !== 2) throw new Error("ValueError");
    [a, b] = p.map(pyInt);
  } catch { return false; }
  if (a === b) return false;
  return a < b ? a <= h && h < b : h >= a || h < b;
}

/** The reasons it is not idle. **Empty means idle.** `start: false` is the watch while running (load and overlap are not looked at).
 *  `own` is added to the load limit between batches. `load` and `hour` are the doors tests use (default: the 1-minute load, the hour
 *  now; by night the conversation logs are not looked at) /
 *  空いていない理由の一覧。**空なら空いている。**`start: false` は走行中の見張り。`own` は束の間に負荷の上限に足す数。`load`・`hour` は試験の口 */
export function idle_reasons(o: { start?: boolean; own?: number; load?: number | null; hour?: number | null } = {}): string[] {
  const start = o.start ?? true, own = o.own ?? 0, load = o.load ?? null, hour = o.hour ?? null;
  const why: string[] = [];
  if (!M.on_ac()) why.push("電源が AC でない（または読めない）");
  const h = M.human_idle_sec();
  if (h === null || h < C.IDLE_HUMAN) why.push(`人の入力が ${C.IDLE_HUMAN} 秒以内（${h === null ? "None" : String(Math.trunc(h) || 0)} 秒前）`);
  if (!C.NO_CLAUDE && !is_night(hour)) {
    const c = M.claude_idle_sec();
    if (c === null) {
      //   **No log readable at all is a misread folder** (a machine with Claude Code never has 0). Reading it as idle silently
      //   defeats the purpose / **記録が 1 本も読めないのは、置き場の読み違い**
      why.push(`Claude の会話の記録が読めない（${C.PROJECTS}。Claude を使わない機械なら MAYNAE_IDLE_NO_CLAUDE=1）`);
    } else if (c < C.IDLE_CLAUDE) {
      const w = LAST_BUSY.file ? relative(C.PROJECTS, LAST_BUSY.file) : "?";
      why.push(`Claude の会話の記録が ${C.IDLE_CLAUDE} 秒以内に書かれた（${Math.trunc(c) || 0} 秒前、${w}）`);
    }
  }
  //   **While running the load is not looked at** (our own JOBS are on it); only at the start
  //   **走行中は負荷を見ない。**自分の負荷が乗るので、始めだけ見る
  if (start) {
    const la = load === null ? M.loadavg() : load;
    if (la >= load_limit(own)) {
      why.push(`負荷 ${pyFixed1(la)} が ${pyFloatRepr(load_limit(own))} 以上` + (own ? `（自分の並列 ${own} を足した上限）` : ""));
    }
    if (M.other_runs().length) why.push("他の変異試験が走っている");
    //   Not between batches (own>0): a running check is not stopped by a reservation (p4-disp review)
    //   束と束の間（own>0）は見ない: 走っている点検を予約で止めない（p4-disp の査読）
    if (!own && M.ci_reserved()) why.push(`CI の予約が ${M.ci_reserved()} まで（走っている点検は止めず、始めないだけ）`);
  }
  return why;
}

// ---------------------------------------------------------------- the ledger and the targets / 台帳と的
export function load_ledger(path: string = C.LEDGER): Dict {
  let d: unknown;
  try { d = D.readJson(path); } catch { return { targets: {} }; }
  return isDict(d) ? d : { targets: {} };
}

export function save_ledger(led: Dict, path: string = C.LEDGER): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + ".tmp";
  writeFileSync(tmp, D.dumpJson(led));
  renameSync(tmp, path);
}

let importSeq = 0;
/** The tree's key formula (`packages/core/src/ledger.ts` mutKey), loaded fresh from the tree each time (the Python file reloaded the
 *  tree's contract_tools) / 木の鍵の式。毎回その木から読み直す */
async function treeKeys(tree: string): Promise<{ mutKey: (m: unknown) => string; muts: Dict[] }> {
  const url = pathToFileURL(join(tree, "packages", "core", "src", "ledger.ts")).href + `?idle=${++importSeq}`;
  const tm = await import(url);
  const muts = D.readJson(join(tree, "plugins", "vicara", "tests", "mutations.json")) as Dict[];
  return { mutKey: tm.mutKey, muts };
}

/** Keys of targets declared equivalent (G3-3, 2026-10-11): only targets whose equivalent holds a reason /
 *  意味の同じ変異と宣言した的の鍵。equivalent に理由の文がある的だけ */
export async function equivalent_keys(tree: string): Promise<Set<string>> {
  const { mutKey, muts } = await treeKeys(tree);
  const eq = muts.filter((m) => typeof get(m, "equivalent") === "string" && pyStrip(m.equivalent) !== "");
  return new Set(eq.map((m) => mutKey(m)));   // two lines, so the choosing and the key making are separate targets / 選ぶ条件と鍵の作り方の的を分ける
}

/** Targets to alert: not red. A target declared equivalent should be not_red, so it alerts when it is not not_red (red = the
 *  declaration is wrong). died / unjudged are handled apart (could not decide) /
 *  知らせる的: 赤でない的。意味の同じ的は not_red でない的を知らせる。died・unjudged は別に扱う */
export function misses(res: Dict, eq: Set<string>): Dict {
  const out: Dict = {};
  for (const [k, v] of Object.entries(res)) {
    if (v !== "died" && v !== "unjudged" && v !== (eq.has(k) ? "not_red" : "red")) out[k] = v;
  }
  return out;
}

/** The keys of the ledger of the tree to check (made like the harness's mutKey) / 点検する木の台帳にある的の鍵 */
export async function all_keys(tree: string): Promise<string[]> {
  const { mutKey, muts } = await treeKeys(tree);
  return muts.map((m) => mutKey(m));
}

/** **Deferred keys first**, then **oldest first**, n of them. **Among the deferred, the keys of rows that name keys (shared-base rows),
 *  `first`, come first** (2026-11-03, owner-san). Never-hit targets (time 0) lead; equal times go in key order.
 *  **With `head`, targets undecided on that version (the blocked list) are left out** (2026-10-06) /
 *  **持ち越しの鍵が先**、残りは**古い順**に n 本。**持ち越しの中では、鍵を名指しした行の鍵 `first` が先**。
 *  **`head` を渡すと、その版で判定できなかった的を外す** */
export function pick(keys: string[], led: Dict, n: number, due: Iterable<string> = [], hd: string | null = null,
  first: Iterable<string> = []): string[] {
  const t = get(led, "targets", {}) as Dict;
  const bl = get(led, "blocked", {}) as Dict;
  const dueSet = new Set(due);
  const ks = keys.filter((k) => !(truthy(hd) && get(get(bl, k, {}), "head") === hd));
  const firstSet = new Set(first);
  const grp = (k: string): number => (firstSet.has(k) ? 0 : dueSet.has(k) ? 1 : 2);
  const at = (k: string): number => get(get(t, k, {}), "at", 0) as number;
  const order = new Map(pySorted(new Set(ks)).map((k, i) => [k, i]));
  return [...ks].sort((a, b) => grp(a) - grp(b) || (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0) || order.get(a)! - order.get(b)!)
    .slice(0, n);
}

/** Write a batch's results into the ledger (the caller saves).
 *  **Undecided targets (the child died, stopped at the base) do not move their time** — moving it would send an unmeasured target a
 *  whole round back. They go to the **blocked list** (`blocked`) with the version, the reason key (`reasons`) and the count of
 *  versions in a row; decided targets leave the list. **No `reason` for decided targets** (the result word is the reason) /
 *  束の結果を台帳に書く（保存は呼ぶ側）。**判定できなかった的は時刻を進めない**。代わりに**止めている一覧**に書く */
export function record(led: Dict, batch: string[], res: Dict, hd: string, at: number, reasons: Dict | null = null): Dict {
  const rs = reasons || {};
  if (!Object.hasOwn(led, "blocked")) led.blocked = {};
  const bl = led.blocked as Dict;
  for (const k of batch) {
    if (!Object.hasOwn(res, k)) continue;
    if (res[k] !== "died" && res[k] !== "unjudged") {
      if (!Object.hasOwn(led, "targets")) led.targets = {};
      led.targets[k] = { at, head: hd, result: res[k] };
      delete bl[k];
      continue;
    }
    const prev = get(bl, k, {}) as Dict;
    const n = truthy(prev) ? (get(prev, "n", 0) as number) + (get(prev, "head") !== hd ? 1 : 0) : 1;
    bl[k] = { head: hd, result: res[k], reason: truthy(get(rs, k)) ? rs[k] : res[k], n, first: get(prev, "first", at), last: at };
  }
  return led;
}

/** In the batch, targets **undecided for `BLOCKED_STREAK` versions in a row** (key → "result (reason)・n versions"). Once per target
 *  (writes `alerted`; a decided target leaves the list, so a new streak counts again) /
 *  束の中で、**`BLOCKED_STREAK` 版続けて判定できなかった的**。知らせは 1 つの的につき 1 回 */
export function streak_alerts(led: Dict, batch: string[]): Dict {
  const out: Dict = {};
  for (const k of batch) {
    const b = get(get(led, "blocked", {}), k);
    if (truthy(b) && (get(b, "n", 0) as number) >= C.BLOCKED_STREAK && !truthy(get(b, "alerted"))) {
      out[k] = `${pyStr((b as Dict).result)}（${pyStr((b as Dict).reason)}）・${pyStr((b as Dict).n)} 版続けて判定できない`;
      (b as Dict).alerted = true;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the tree / 木の用意と片づけ
export class SystemExit extends Error {}

/** Bring the check's own clone to `origin/main`. **Only the check uses this tree** / 点検専用の複製を `origin/main` に合わせる */
export function prepare_tree(tree: string = C.TREE, remote: string = C.REMOTE): string {
  mkdirSync(dirname(tree), { recursive: true });
  if (!isDir(join(tree, ".git"))) {
    const r = sh(["git", "clone", "-q", remote, tree]);
    if (r.returncode !== 0) throw new SystemExit(`複製が作れない: ${tail(pyStrip(r.stderr), 200)}`);
  }
  for (const cmd of [["git", "fetch", "-q", "origin"], ["git", "checkout", "-q", "--detach", "origin/main"],
    ["git", "reset", "-q", "--hard", "origin/main"], ["git", "clean", "-qfdx"]]) {
    const r = sh(cmd, tree);
    if (r.returncode !== 0) throw new SystemExit(`木を合わせられない（${cmd.join(" ")}）: ${tail(pyStrip(r.stderr), 200)}`);
  }
  return pyStrip(sh(["git", "rev-parse", "HEAD"], tree).stdout);
}

/** **What a stopped run left**: the check's temporary folder and our dead marks / **前に止めた回の残り**を片づける */
export function sweep(): number {
  let n = M.kill_listed_groups();            // groups of runners left when the entry died by KILL (2026-10-06) / 入口が KILL で死んで残った組
  const base = join(C.STATE, "tmp");
  if (isDir(base)) {
    try { rmSync(base, { recursive: true, force: true }); } catch { /* ignore_errors */ }
    n += 1;
  }
  return n;
}

// ---------------------------------------------------------------- one batch / 1 束を当てる
/** New targets the local CI turned red with the short script (`sliced_new` in the records) and that were not yet hit whole (2026-10-15).
 *  Only keys in today's main ledger; once decided whole they go to `confirmed_new` and are not picked again /
 *  手元 CI が短い台本で赤にした新しい的のうち、まだ丸ごとで当てていない鍵 */
export function sliced_new_due(keys: string[], led: Dict): string[] {
  const ks = new Set(keys), seen = get(led, "confirmed_new", {}) as Dict, out = new Set<string>();
  const walk = (dir: string): void => {             // os.walk: links to folders are not followed / folder へのリンクはたどらない
    let ents;
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (e.isSymbolicLink() && isDir(p)) continue;
      if (!e.name.endsWith(".json")) continue;
      let rec: unknown;
      try { rec = D.readJson(p); } catch { continue; }
      const ts = get(rec, "targets");
      for (const t of (truthy(ts) && Array.isArray(ts) ? ts : [])) {
        const k = get(t, "key");
        if (isDict(t) && truthy(get(t, "sliced_new")) && get(t, "result") === "red" && typeof k === "string" && ks.has(k)
          && !Object.hasOwn(seen, k)) out.add(k);
      }
    }
  };
  walk(join(M.state_dir(), "runs", "generic"));
  return pySorted(out);
}

/** How a batch hits: true = short script allowed, false = whole, "wide" = only the file-wide script, "full" = whole-run grading
 *  (whole and no stopping early) / 束の当て方: true は短い台本あり・false は丸ごと・"wide" は file 丸ごとの台本だけ・"full" は全員で採点 */
export type Slice = boolean | "wide" | "full";

/** Whole-run grading picks (2026-11-16): the n targets whose last whole-run grading is oldest (never graded first), leaving out
 *  targets undecided on this version (the blocked list), like `pick` /
 *  全員で採点する的: 最後に全員で採点した時刻が古い n 本（したことの無い的が先）。この版で判定できなかった的は外す（pick と同じ） */
export function pick_full(keys: string[], led: Dict, n: number, hd: string): string[] {
  if (n <= 0) return [];
  return M.pick(keys, { targets: get(led, "full", {}), blocked: get(led, "blocked", {}) }, n, [], hd);
}

/** Write whole-run grading into `full` (key → time, version, result, the count and ids of collateral). Undecided targets (died,
 *  unjudged) are written too, so they go to the back of the round instead of being picked again every start. Keys no longer in the
 *  ledger are dropped / 全員で採点した結果を `full` に書く。判定できなかった的（died・unjudged）も書き、毎回選び直さず順の後ろへ回す。
 *  台帳から消えた鍵は外す */
export function record_full(led: Dict, keys: string[], batch: string[], res: Dict, coll: Dict, hd: string, at: number): Dict {
  const full = isDict(get(led, "full")) ? (led.full as Dict) : {};
  for (const k of batch) {
    const v = res[k];
    if (v === undefined) continue;
    const ids = Array.isArray(coll[k]) ? (coll[k] as string[]) : [];
    full[k] = { at, head: hd, result: v, collateral_n: ids.length, ...(ids.length ? { collateral: ids } : {}) };
  }
  const ks = new Set(keys);
  led.full = Object.fromEntries(Object.entries(full).filter(([k]) => ks.has(k)));
  return led;
}

// ---------------------------------------------------------------- other repos' ledgers / ほかの repo の台帳
/** One other repo: its name, remote, and its own clone, check ledger and base cache under the state folder /
 *  ほかの repo 1 つ: 名前・remote と、置き場の下の自分の複製・点検の台帳・土台の控え */
export interface Other { name: string; remote: string; tree: string; ledger: string; baseCache: string }

/** The other repos from C.OTHERS ("name=remote" by spaces). A word without "=" or with a bad name is skipped and said /
 *  C.OTHERS（「名前=remote」を空白で区切る）からほかの repo を読む。「=」の無い語・名前の形が違う語は飛ばして言う */
export function others(spec: string = C.OTHERS): Other[] {
  const out: Other[] = [];
  for (const w of spec.split(/\s+/u).filter(Boolean)) {
    const i = w.indexOf("=");
    const name = i > 0 ? w.slice(0, i) : "", remote = i > 0 ? w.slice(i + 1) : "";
    if (!NAME_OK.test(name) || !remote) { say(`ほかの repo の指定を読めない（飛ばす）: ${w}`); continue; }
    const dir = join(C.STATE, "other", name);
    out.push({ name, remote, tree: join(dir, "tree"), ledger: join(dir, "ledger.json"), baseCache: join(dir, "base-cache.json") });
  }
  return out;
}

/** The keys of another repo's ledger: the `key` of each target in its .vicara/ledger/mutations.json (written there by ratchet-target) /
 *  ほかの repo の台帳の鍵: .vicara/ledger/mutations.json の的ごとの `key`（ratchet-target が書く） */
export function other_keys(tree: string): string[] {
  const rows = D.readJson(join(tree, ".vicara", "ledger", "mutations.json"));
  return (Array.isArray(rows) ? rows : []).map((r) => get(r, "key")).filter((k): k is string => typeof k === "string" && k !== "");
}

/** When the given key was last hit in the ledger (0 = never) / 台帳で、その鍵を最後に当てた時刻（0 は当てたことが無い） */
export function hit_at(led: Dict, key: string | undefined): number {
  return key === undefined ? Infinity : (get(get(get(led, "targets", {}), key, {}), "at", 0) as number);
}

/** The command and environment of one batch (exported so a test can read them) / 1 束の命令と環境（試験が読めるように出す） */
export function batch_command(kf: string, rf: string, slice: Slice, other?: Other): { cmd: string[]; env: NodeJS.ProcessEnv } {
  const e: NodeJS.ProcessEnv = { ...process.env, TMPDIR: join(C.STATE, "tmp"), MAYNAE_MUT_JOBS: String(C.JOBS), PYTHONDONTWRITEBYTECODE: "1" };
  delete e.NODE_TEST_CONTEXT;       // never report to a parent node --test / 親の node --test へ報告しない
  //   **The contract test runs with the Japanese gate words** (2026-10-02): launchd has no language setting and the default is English
  //   **契約試験は日本語の門の文で走らせる**（2026-10-02）
  if (!("MAYNAE_LANG" in e)) e.MAYNAE_LANG = "ja";
  if (!slice) e.MAYNAE_MUT_SLICE = "0";
  //   "wide": only the file-wide script (the second try), 2026-11-13 / "wide": file 丸ごとの台本（2 段め）だけ
  if (slice === "wide") e.MAYNAE_MUT_SLICE = "wide";
  //   "full": whole-run grading (2026-11-16). No short script and no stopping early, so every check runs to the end
  //   "full": 全員で採点（2026-11-16）。短い台本も早止めも使わず、全部の検査を最後まで走らせる
  if (slice === "full") {
    e.MAYNAE_MUT_SLICE = "0";
    e.MAYNAE_MUT_FULL = "1";
  }
  //   **The TS entry is called directly** (2026-10-08, P3). **Lowered with nice 19 only; no `taskpolicy -b`** (2026-11-08, owner-san):
  //   under -b one whole contract test passed the 1,800 s limit and 3-8 targets per batch became died
  //   **TS の入口を直に呼ぶ**（2026-10-08、P3）。**nice 19 だけで下げる。`taskpolicy -b` は使わない**（2026-11-08、オーナーさんの決め）
  //   **Another repo**: this check's own harness on that repo's clone and its .vicara/ledger. The short script is the one that repo's runner
  //   declares in its runners.json (`slice`); a runner without one is hit whole (2026-12-12: maynae's node runner declares one, a target
  //   runs one test file instead of 34)
  //   **ほかの repo**: この点検の器を、その repo の複製と .vicara/ledger に当てる。短い台本は、その repo の走らせ役が runners.json で宣言した
  //   もの（`slice`）。宣言の無い走らせ役は丸ごとで当てる（2026-12-12: maynae の node の走らせ役が宣言し、的 1 本で試験の file 34 本が 1 本に）
  const cmd = ["nice", "-n", "19", "node",
    join(M.tools(C.TREE), RUNNER), "--repo", other ? other.tree : C.TREE,
    ...(other ? ["--ledger", ".vicara/ledger"] : []), "--production",
    "--only-keys", kf, "--result-json", rf,
    "--base-cache", other ? other.baseCache : join(C.STATE, "base-cache.json")];
  return { cmd, env: e };
}

const exited = (p: ChildProcess): boolean => p.exitCode !== null || p.signalCode !== null;

/** Hit one batch. **[results, reasons] when done, null when stopped**. `slice: false` hits whole, without the short script;
 *  `slice: "wide"` uses only the file-wide script (whole when it does not turn red) /
 *  1 束を当てる。**当て終えたら [判定, 理由]、止めたら null**。`slice: false` は短い台本を使わず丸ごとで当てる。
 *  `slice: "wide"` は file 丸ごとの台本だけを使う（赤くならなければ丸ごと） */
export async function run_batch(keys: string[], hd: string, force = false, slice: Slice = true, other?: Other): Promise<[Dict, Dict, Dict?] | null> {
  const work = join(C.STATE, "tmp");
  mkdirSync(work, { recursive: true });
  const kf = join(work, "keys.txt"), rf = join(work, "result.json");
  writeFileSync(kf, keys.join("\n") + "\n");
  const { cmd, env: e } = batch_command(kf, rf, slice, other);
  const log = openSync(join(C.STATE, "last-batch.log"), "w");
  const p = M.spawn(cmd[0], cmd.slice(1), { cwd: other ? other.tree : C.TREE, env: e, stdio: ["inherit", log, log], detached: true });
  let done = false;
  const end = new Promise<void>((res) => { p.once("exit", () => { done = true; res(); }); p.once("error", () => { done = true; res(); }); });
  let stopped: string[] | null = null;
  const watch = (async () => {
    while (!done) {
      await sleepOr(C.WATCH_EVERY * 1000, end);
      if (force || done) continue;
      const why = M.idle_reasons({ start: false });
      if (why.length) {
        stopped = why;
        await M.stop_group(p);
        return;
      }
    }
  })();
  await end;
  await watch;
  closeSync(log);
  if (stopped) {
    say(`止めた: ${(stopped as string[]).join("／")}。この束（${keys.length} 本）は台帳に書かない`);
    return null;
  }
  let r: unknown;
  try { r = D.readJson(rf); } catch {
    const rc = p.exitCode !== null ? p.exitCode : p.signalCode ? -FS_SIGNALS(p.signalCode) : null;
    say(`束の結果が読めない（rc=${pyStr(rc)}）。台帳に書かない。記録: ${C.STATE}/last-batch.log`);
    return null;
  }
  if (get(r, "head") !== hd) {
    say(`束を当てた版が違う（${pyStr(get(r, "head"))} ≠ ${hd}）。台帳に書かない`);
    return null;
  }
  //   **The reason keys come too** (`reasons` in the TS entry's result file, 2026-10-06) / **理由の鍵も受け取る**
  //   **And the collateral** (key → ids of the other checks that went red; 2026-11-16, for whole-run grading) / **巻き添えも受け取る**
  return [get(r, "results", {}) as Dict, get(r, "reasons", {}) as Dict, get(r, "collateral", {}) as Dict];
}
const FS_SIGNALS = (sig: string): number => (OSC.signals as Record<string, number>)[sig] ?? 0;

/** Seconds since process `pid` started. **null when it cannot be read** (never guessed). Read like run-guard (`ps -o etime=`) /
 *  過程 `pid` が始まってからの秒数。**読めなければ null** */
export function proc_age_sec(pid: number): number | null {
  const r = spawnSync("ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8", timeout: 5000, stdio: ["inherit", "pipe", "pipe"] });
  if (r.error) return null;
  const t = pyStrip(r.stdout || "");
  if (r.status !== 0 || !t) return null;
  const i = t.indexOf("-");
  const [days, rest] = i >= 0 ? [t.slice(0, i), t.slice(i + 1)] : ["0", t];
  try {
    let sec = 0;
    for (const x of rest.split(":")) sec = sec * 60 + pyInt(x);
    return pyInt(days) * 86400 + sec;
  } catch { return null; }
}

/** **Live runner groups written by the TS entry** (`mutation-groups-*.txt`: line 1 the entry's PID, line 2 the groups): SIGKILL them and
 *  remove the file. Returns how many groups were stopped (2026-10-06). The runners are detached (their own group), so a KILL to the
 *  entry's group does not reach them. With `owner` only that entry's groups; without, only files **whose entry is dead** /
 *  **TS の入口が書いた、生きている走らせ役の組**を SIGKILL で止め、file を消す。止めた組の数を返す */
export function kill_listed_groups(owner: number | null = null): number {
  let n = 0;
  for (const f of globFlat(M.state_dir(), /^mutation-groups-[\s\S]*\.txt$/u)) {
    let who: number, groups: number[];
    try {
      const lines = STRICT.decode(readFileSync(f)).split("\n");
      who = pyInt(lines[0]);
      groups = pySplitWs(lines.length > 1 ? lines[1] : "").map(pyInt);
    } catch { continue; }
    if (owner !== null && who !== owner) continue;
    if (owner === null) {
      try {
        process.kill(who, 0);
        continue;                       // the entry is alive: it tidies its own / 入口が生きている: その入口が自分で片づける
      } catch (e) {
        if ((e as { code?: string }).code !== "ESRCH") continue;
      }
    }
    //   **Check the group number was not given to another process first** (2026-10-06): a group whose leader started after the file's
    //   last write is another one. When the age cannot be read, do not stop
    //   **組の番号が振り直されていないかを確かめてから止める**（2026-10-06）。年齢が読めなければ止めない
    let written: number;
    try { written = now() - mtime(f); } catch { continue; }
    for (const g of groups) {
      if (g <= 0) continue;             // killpg(0) is our own group; killpg(<0) fails in Python / 0 は自分の組、負は Python でも失敗
      const age = proc_age_sec(g);
      if (age === null || age + 2 < written) continue;
      try {
        process.kill(-g, "SIGKILL");
        n += 1;
      } catch { /* OSError */ }
    }
    try { unlinkSync(f); } catch { /* OSError */ }
  }
  return n;
}

/** Stop **the whole child group**, leaving no grandchildren. SIGTERM → grace → KILL. **Before KILL, the runner groups the entry wrote
 *  are stopped too** (they are other groups, so the group KILL does not reach them. 2026-10-06) /
 *  **子の群れごと**止める。SIGTERM → 猶予 → KILL。**KILL の前に、入口が書いた走らせ役の組も止める** */
export async function stop_group(p: ChildProcess): Promise<void> {
  if (p.pid === undefined) return;
  try { process.kill(-p.pid, "SIGTERM"); } catch { return; }
  for (let i = 0; i < C.GRACE; i++) {
    if (exited(p)) return;
    await sleep(1000);
  }
  M.kill_listed_groups(p.pid);
  try { process.kill(-p.pid, "SIGKILL"); } catch { /* OSError */ }
}

// ---------------------------------------------------------------- alerts / 知らせ
/** The roster (dict). **Empty when it cannot be read** / 名簿。**読めなければ空** */
export function roster(): Dict {
  let d: unknown;
  try { d = D.readJson(C.ROSTER); } catch { return {}; }
  return isDict(d) ? d : {};
}

/** Where alerts go (the roster's `alerts_to`). **Names of the wrong shape are left out** (never mixed into a letter's name) /
 *  知らせ先（名簿の `alerts_to`）。**名前の形に合わないものは外す** */
export function alerts_to(d: Dict | null = null): string[] {
  const t = get(d === null ? roster() : d, "alerts_to");
  return (Array.isArray(t) ? t : []).filter((x): x is string => typeof x === "string" && NAME_OK.test(x));
}

/** One letter per alert address for a batch's alert. Returns **the letters written** (`{to, name, read_at}`). **Never overwrites**
 *  (an address whose name already exists gets no letter) /
 *  束の知らせを、知らせ先ごとに便にする。**書いた便の一覧**を返す。**上書きしない** */
export function notify(alert: Dict): Dict[] {
  const out: Dict[] = [];
  const at = alert.at as number;
  const targets = alert.targets as Dict;
  const n = Object.keys(targets).length;
  const rows = pySorted(Object.keys(targets)).map((k) => `- \`${k}\` —— ${pyStr(targets[k])}`).join("\n");
  for (const to of alerts_to()) {
    const name = `${strftime("%Y-%m-%d", at)}-${C.SENDER}-to-${to}-点検で赤くならない的-${n}本-${strftime("%H%M", at)}.md`;
    const body = `# ${C.SENDER} → ${to}: 点検で赤くならない的 ${n} 本（${strftime("%Y-%m-%d %H:%M", at)}）\n\n`
      + "**依頼: 下の的を確かめてください。**この便は空いている時の点検（`scripts/mutation_idle.mts`）が書きました。\n\n"
      + (alert.repo ? `- repo: **${pyStr(alert.repo)}**（ほかの repo の台帳。複製は \`${join(C.STATE, "other", pyStr(alert.repo), "tree")}\`）\n` : "")
      + `- 当てた版: \`${head(String(alert.head), 12)}\`（\`origin/main\`）\n`
      + "- 結果の意味: `not_red` は狙った検査が赤くならなかった、`not_exact` は 1 対 1 を求める的でほかの検査も赤くなった、`died`・`unjudged` は判定できなかった\n"
      + `- 束の記録: \`${join(C.STATE, "last-batch.log")}\`（次の束で上書きされます）\n\n`
      + `## 的\n\n${rows}\n`;
    try {
      mkdirSync(C.HANDOFF_DIR, { recursive: true });
      writeFileSync(join(C.HANDOFF_DIR, name), body, { flag: "wx" });
    } catch { continue; }
    out.push({ to, name, read_at: null });
  }
  return out;
}

/** The first time (UNIX seconds) a conversation log in folder `folder` touched `name` with a tool. **null when never**.
 *  Only logs updated after `since` are read. **Reads only past `pos` (file name → offset read) and moves it** (the caller saves): an
 *  unread letter must not make every check read the same 500MB again. A half-written last line is left for the next time; a file that
 *  shrank is read from the top /
 *  置き場 `folder` の会話の記録が、道具で `name` に触れた最初の時刻。**無ければ null**。**`pos` から先だけを読み、位置を進める** */
export function touched_by(folder: string, name: string, since: number, pos: Dict | null = null): number | null {
  const ps = pos === null ? {} : pos;
  let hit: number | null = null;
  for (const p of globFlat(join(C.PROJECTS, folder), /\.jsonl$/u)) {
    const b = basename(p);
    let size: number, fd: number;
    try {
      if (mtime(p) < since) continue;
      size = statSync(p).size;
      fd = openSync(p, "r");
    } catch { continue; }
    let off = (get(ps, b, 0) as number) <= size ? get(ps, b, 0) as number : 0;
    try {
      let at = off, rest = Buffer.alloc(0);
      const chunk = Buffer.alloc(1 << 20);
      for (;;) {
        const got = readSync(fd, chunk, 0, chunk.length, at);
        if (got === 0) break;
        at += got;
        let buf = rest.length ? Buffer.concat([rest, chunk.subarray(0, got)]) : chunk.subarray(0, got);
        let i: number;
        while ((i = buf.indexOf(0x0a)) >= 0) {
          const raw = buf.subarray(0, i + 1);
          buf = buf.subarray(i + 1);
          off += raw.length;
          const line = LOOSE.decode(raw);
          if (!line.includes(name) || !line.includes("tool_use")) continue;
          let d: unknown;
          try { d = pyJsonParse(line); } catch { continue; }
          const msg = get(d, "message");
          const content = get(truthy(msg) ? msg : {}, "content");
          for (const c of (Array.isArray(content) ? content : [])) {
            if (isDict(c) && c.type === "tool_use" && JSON.stringify(truthy(c.input) ? c.input : {}).includes(name)) {
              const ts = get(d, "timestamp");
              let t = typeof ts === "string" ? utcStamp(head(ts, 19)) : null;
              if (t === null) { try { t = mtime(p); } catch { t = 0; } }
              hit = hit === null ? t : Math.min(hit, t);
            }
          }
        }
        rest = Buffer.from(buf);
      }
    } finally { closeSync(fd); }
    ps[b] = off;
  }
  return hit;
}

/** Check unread alert letters against the addressee's conversation logs. Returns **the names of letters read** (the caller saves) /
 *  まだ読まれていない知らせの便を、宛先の会話の記録で確かめる。**読まれた便の名前の一覧**を返す */
export function mark_read(led: Dict): string[] {
  let who = get(roster(), "who");
  who = isDict(who) ? who : {};
  const out: string[] = [];
  for (const al of (get(led, "alerts", []) as Dict[])) {
    for (const l of (get(al, "letters", []) as Dict[])) {
      const to = get(l, "to");
      if (truthy(get(l, "read_at")) || typeof to !== "string" || typeof get(who, to) !== "string") continue;
      if (!Object.hasOwn(l, "scanned")) l.scanned = {};
      const t = touched_by((who as Dict)[l.to], l.name, get(al, "at", 0) as number, l.scanned);
      if (t !== null) {
        l.read_at = t;
        out.push(l.name);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the entry / 入口
export type Lock = { close(): void };
//   O_EXLOCK (0x20 in <sys/fcntl.h>, macOS) takes a flock lock in open(2): the same lock as Python's fcntl.flock on the same file.
//   The flags stand outside take_lock so that a test on Linux can see them too (GitHub's CI, 2026-12-23) /
//   O_EXLOCK（macOS）は open(2) の中で flock の錠を取る。同じ file への Python の fcntl.flock と同じ錠。
//   旗を take_lock の外に出すのは、Linux の試験からも見えるようにするため（GitHub の CI。2026-12-23）
const O_EXLOCK = 0x20;
export const MAC_LOCK_FLAGS = FS.O_WRONLY | FS.O_CREAT | FS.O_TRUNC | O_EXLOCK | FS.O_NONBLOCK;

/** **The lock between checks**, held for the whole run, `--force` included. Without it a second check's sweep (removes the temp folder)
 *  and prepare_tree (reset, clean) act under a running batch. **null when it cannot be taken** /
 *  **点検どうしの錠。**走行の間ずっと持つ。`--force` でも越えない。**取れなければ null** */
export function take_lock(): Lock | null {
  mkdirSync(C.STATE, { recursive: true });
  if (process.platform === "darwin") {
    let fd: number;
    try { fd = openSync(join(C.STATE, "lock"), MAC_LOCK_FLAGS); } catch { return null; }
    return { close: () => { try { closeSync(fd); } catch { /* closed */ } } };
  }
  //   No flock in node elsewhere: a PID file. It is written in full to a private file first and then linked into place (link fails
  //   with EEXIST if one is there), so no one ever reads an empty lock.pid. A dead owner's file is taken by rename to a private name
  //   (only one taker wins the rename); if what was taken is not the dead pid read before, it was a live owner's file and is put back.
  //   ほかの OS には node の flock が無い: PID の file。自分だけの file に pid を書き終えてから link で置く（在れば EEXIST）ので、
  //   空の lock.pid を読む窓が無い。死んだ持ち主の file は自分だけの名へ rename して奪い（rename に勝つのは 1 本だけ）、奪った中身が
  //   さっき読んだ死んだ pid と違えば、生きた持ち主の file だったので戻して null を返す（2026-11-11 査読: 空の file と引き取りの隙）
  const p = join(C.STATE, "lock.pid");
  const mine = String(process.pid);
  const tmp = `${p}.${mine}.new`;
  const grab = `${p}.${mine}.old`;
  const place = (): boolean | null => {
    try { writeFileSync(tmp, mine); } catch { return null; }
    try { linkSync(tmp, p); return true; }
    catch (e) { return (e as { code?: string }).code === "EEXIST" ? false : null; }
    finally { try { unlinkSync(tmp); } catch { /* gone */ } }
  };
  for (let i = 0; i < 2; i++) {
    const r = place();
    if (r === null) return null;
    if (r) return { close: () => { try { if (readFileSync(p, "utf8") === mine) unlinkSync(p); } catch { /* gone */ } } };
    let text: string;
    try { text = readFileSync(p, "utf8"); } catch { continue; }   // gone since: try again / 消えていた: もう一度
    let pid: number | null = null;
    try { pid = pyInt(text); } catch { pid = null; }
    if (pid === null) return null;                                // unreadable: not taken over (fail-closed) / 読めない: 引き取らない
    try { process.kill(pid, 0); return null; } catch (e) { if ((e as { code?: string }).code !== "ESRCH") return null; }
    try { renameSync(p, grab); } catch { continue; }             // another taker won / 別の引き取り手が勝った
    let got = "";
    try { got = readFileSync(grab, "utf8"); } catch { /* gone */ }
    if (got !== text) {                                           // a live owner's file: put it back / 生きた持ち主の file: 戻す
      try { linkSync(grab, p); } catch { /* someone placed one: leave theirs */ }
      try { unlinkSync(grab); } catch { /* gone */ }
      return null;
    }
    try { unlinkSync(grab); } catch { /* gone */ }
  }
  return null;
}

type Args = { status: boolean; force: boolean; max_batches: number; deferred: boolean; no_targets: boolean };
const USAGE = "usage: mutation_idle.mts [-h] [--status] [--force] [--max-batches MAX_BATCHES] [--deferred] [--no-targets]";
const HELP = `${USAGE}\n\noptions:\n  -h, --help            show this help message and exit\n  --status              空いているか・次に当てる的を見るだけ\n`
  + "  --force               空いているかを見ずに 1 束だけ走る\n  --max-batches MAX_BATCHES\n                        束の数の上限（0 は空いている限り）\n"
  + "  --deferred            main に入った持ち越しの的だけを、当て終えるまで当てる（`--force` と組で使う）\n"
  + "  --no-targets          的は 1 本も当てない（当てるのは GitHub）。便と記録集めの確かめと、モデルの測り直しだけをする\n";
class ArgExit extends Error { code: number; constructor(code: number) { super(String(code)); this.code = code; } }

/** argparse with the five options (prefixes allowed, as argparse does) / argparse と同じ 5 つの選択肢（頭だけの指定も読む） */
export function parse_args(argv: string[]): Args {
  const a: Args = { status: false, force: false, max_batches: 0, deferred: false, no_targets: false };
  const names = ["--status", "--force", "--max-batches", "--deferred", "--no-targets", "--help"];
  const fail = (m: string): never => { M.err(`${USAGE}\nmutation_idle.mts: error: ${m}\n`); throw new ArgExit(2); };
  const bad: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "-h") { M.write(HELP); throw new ArgExit(0); }
    if (!tok.startsWith("--") || tok === "--") { bad.push(tok); continue; }
    const eq = tok.indexOf("=");
    const key = eq >= 0 ? tok.slice(0, eq) : tok, val = eq >= 0 ? tok.slice(eq + 1) : null;
    const hits = names.includes(key) ? [key] : names.filter((n) => n.startsWith(key));
    if (!hits.length) { bad.push(tok); continue; }
    if (hits.length > 1) fail(`ambiguous option: ${key} could match ${hits.join(", ")}`);
    const opt = hits[0];
    if (opt === "--help") { M.write(HELP); throw new ArgExit(0); }
    if (opt === "--max-batches") {
      let v = val;
      if (v === null) {
        const nx = argv[i + 1];
        if (nx === undefined || (nx.startsWith("-") && !/^-\d+$|^-\d*\.\d+$/u.test(nx))) fail("argument --max-batches: expected one argument");
        v = nx; i++;
      }
      try { a.max_batches = pyInt(v!); } catch { fail(`argument --max-batches: invalid int value: '${v}'`); }
      continue;
    }
    if (val !== null) fail(`argument ${opt}: ignored explicit argument '${val}'`);
    if (opt === "--status") a.status = true;
    else if (opt === "--force") a.force = true;
    else if (opt === "--no-targets") a.no_targets = true;
    else a.deferred = true;
  }
  if (bad.length) fail(`unrecognized arguments: ${bad.join(" ")}`);
  if (a.no_targets && (a.force || a.deferred)) fail("argument --no-targets: not allowed with argument --force or --deferred");
  return a;
}

/** The scanned offsets of every letter, as one string to compare / 便ごとの読み終えた位置を、比べる 1 つの文字列に */
function scannedKey(led: Dict): string {
  const sortKeys = (v: unknown): unknown => (Array.isArray(v) ? v.map(sortKeys) : isDict(v)
    ? Object.fromEntries(pySorted(Object.keys(v)).map((k) => [k, sortKeys(v[k])])) : v);
  return JSON.stringify((get(led, "alerts", []) as Dict[]).flatMap((x) => (get(x, "letters", []) as Dict[]).map((l) => sortKeys(get(l, "scanned") ?? null))));
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let a: Args;
  try { a = parse_args(argv); } catch (e) { if (e instanceof ArgExit) return e.code; throw e; }

  let why = M.idle_reasons();
  const led = M.load_ledger();
  if (a.status) {
    const out = (s: string) => M.write(s + "\n");
    out(!why.length ? "  空いている" : "  空いていない: " + why.join("／"));
    const alerts = get(led, "alerts", []) as Dict[];
    const un = alerts.flatMap((x) => (get(x, "letters", []) as Dict[]).filter((l) => !truthy(get(l, "read_at"))));
    const to = alerts_to();
    out(`  知らせの便: 出した ${alerts.reduce((s, x) => s + (get(x, "letters", []) as Dict[]).length, 0)} ／ まだ読まれていない ${un.length}`
      + `（知らせ先 ${to.length ? "[" + to.map((x) => `'${x}'`).join(", ") + "]" : "名簿に無い"}）`);
    const t = get(led, "targets", {}) as Dict;
    const rows = M.defer.load().rows;
    out(`  台帳の的 ${Object.keys(t).length} 本（当てたことのある的）。持ち越しの行 ${rows.length}。置き場 ${C.STATE}`);
    //   Whole-run grading (2026-11-16) / 全員で採点
    const fu = get(led, "full", {}) as Dict;
    const fd = Object.values(fu).filter((v) => !["died", "unjudged"].includes(get(v, "result") as string));
    const fc = fd.filter((v) => (get(v, "collateral_n", 0) as number) > 0).length;
    for (const l of M.auto.statusLines(M.auto.generate(C.TREE), M.auto.loadLedger(join(C.STATE, "auto.json")))) out(l);
    out(`  全員で採点した的 ${fd.length} 本（ほかの約束の検査も赤くした ${fc} 本・判定できなかった ${Object.keys(fu).length - fd.length} 本）。1 回の起動で ${C.FULL_BATCH} 本まで`);
    for (const o of M.others()) {
      const ol = M.load_ledger(o.ledger);
      out(`  ${o.name} の台帳: 当てたことのある的 ${Object.keys(get(ol, "targets", {}) as Dict).length} 本（置き場 ${dirname(o.tree)}）`);
      //   The group round (2026-12-15): the group now, and the last closed round of each group / 組の一巡: いまの組と、組ごとの最後の一巡
      const r = get(ol, "round", null) as Dict | null;
      if (r) out(`    いまの組: ${pyStr(get(r, "group"))}（${strftime("%m-%d %H:%M", get(r, "started", 0) as number)} から）`);
      const last = new Map<string, Dict>();
      for (const x of (Array.isArray(get(ol, "rounds")) ? ol.rounds as Dict[] : [])) last.set(pyStr(get(x, "group")), x);
      for (const [g, x] of last) {
        const nr = Object.keys(get(x, "not_red", {}) as Dict);
        out(`    組「${g}」: 的 ${pyStr(get(x, "n"))} 本・赤 ${pyStr(get(x, "red"))} 本・赤にならない ${nr.length} 本・`
          + `判定できない ${Object.keys(get(x, "undecided", {}) as Dict).length} 本（閉じた ${strftime("%m-%d %H:%M", get(x, "ended", 0) as number)}）`
          + (nr.length ? `。腐った的の候補: ${nr.join(", ")}` : ""));
      }
    }
    const bl = get(led, "blocked", {}) as Dict;
    if (truthy(bl)) {
      const rs = new Map<string, number>();
      for (const b of Object.values(bl)) { const r = pyStr(get(b, "reason")); rs.set(r, (rs.get(r) ?? 0) + 1); }
      out(`  止めている的 ${Object.keys(bl).length} 本（判定できず、版が変わるまで当て直さない）: `
        + [...rs.entries()].sort((x, y) => y[1] - x[1]).map(([r, n]) => `${r} ${n}`).join(" ／ "));
    }
    return 0;
  }
  const lock = M.take_lock();
  if (lock === null) {
    say("別の点検が走っているので走らない（錠が取れない）");
    return 0;
  }
  try {
    //   **Whether letters were read is checked even when busy** (they are read while people work). **The offsets are kept too**
    //   **読んだかの確かめは、空いていなくてもやる**。**読み終えた位置も残す**（読まれた便が無くても）
    const sn0 = scannedKey(led);
    const nr = M.mark_read(led);
    const sn1 = scannedKey(led);
    if (nr.length || sn1 !== sn0) M.save_ledger(led);
    if (nr.length) say(`知らせの便が読まれた: ${nr.join(", ")}`);
    //   **Stopped by other runs' marks: told, not silent** (2026-12-05) / **他の走行の印で止まったら、黙らずに知らせる**
    if (M.stall_check(led, M.other_runs())) M.save_ledger(led);
    //   **The morning collect stopped: told, not silent** (2026-12-05) / **毎朝の記録集めが止まったら、黙らずに知らせる**
    if (M.collect_quiet(led)) M.save_ledger(led);
    if (why.length && !a.force) {
      say("空いていないので走らない: " + why.join("／"));
      return 0;
    }
    //   **Measure the gates again for a model in use for 14 days** (PR 3-2 of the per-model review, 2026-11-26): once per model, before
    //   the batches, only on an idle start (not --force / --deferred). A failure is told and the batches still run
    //   **14 日使われたモデルの門を測り直す**（モデルごとの測り直しの PR 3-2、2026-11-26）。モデルごとに 1 回、束の前に、空いている時の起動だけ
    //   （--force・--deferred では走らない）。失敗しても知らせて束は走らせる
    if (!a.force && !a.deferred) {
      try { M.model_review(); } catch (e) { say(`モデルの測り直しが失敗した: ${String(e).slice(0, 300)}`); }
    }
    M.sweep();
    //   **GitHub breaks the targets now** (mutation.yml, 2026-12-28): a machine that leaves them to GitHub stops here, and the checks
    //   above still run / **的を壊すのは GitHub の仕事になった**（mutation.yml、2026-12-28）。任せる機械はここで終わる。上の確かめは走る
    //   One line even with nothing to do: the morning collect reads a quiet log as a stopped check (2026-12-29) /
    //   することが無くても 1 行書く。書かないと、毎朝の記録集めが「止まった」と読む（2026-12-29）
    if (a.no_targets) say("確かめだけをして終わる（的は GitHub が当てる）");
    if (a.no_targets) return 0;
    const hd = M.prepare_tree();
    const keys = await M.all_keys(C.TREE);
    //   **New targets the short script turned red are hit once more first** (2026-10-15); a different answer writes a letter.
    //   Since 2026-11-13 with the targeted test's whole file (`wide_cmd`), not the whole run: 196 targets hit whole from 11-11 changed
    //   no answer, at about 12 min each. Not red there → the whole run still judges (runOne's safety)
    //   **短い台本で赤にした新しい的を、先にもう 1 回当てる**（2026-10-15）。答えが違えば知らせる。2026-11-13 から、全部の試験でなく
    //   狙う試験の file 丸ごと（`wide_cmd`）で当てる（11-11 以降に丸ごとで当てた 196 本で答えが変わったのは 0 本、1 本約 12 分）。
    //   そこで赤くなければ、今までどおり丸ごとで判じる（runOne の安全装置）
    const fresh = a.deferred ? [] : M.sliced_new_due(keys, led).slice(0, C.BATCH);
    if (fresh.length) {
      say(`新しい的を file 丸ごとの台本で確かめる: ${fresh.length} 本（手元 CI は短い台本で赤にした）`);
      const got = await in_slot("新しい的の確かめ", "mutation_idle vicara", () => M.run_batch(fresh, hd, a.force, "wide"), a.force);
      if (!got?.got) return 0;
      const [res, reasons] = got.got;
      const t = now();
      M.record(led, fresh, res, hd, t, reasons);
      if (!Object.hasOwn(led, "confirmed_new")) led.confirmed_new = {};
      const cn = led.confirmed_new as Dict;
      for (const [k, v] of Object.entries(res)) if (v !== "died" && v !== "unjudged") cn[k] = { at: t, head: hd, result: v, by: "wide" };
      const ks = new Set(keys);
      led.confirmed_new = Object.fromEntries(Object.entries(cn).filter(([k]) => ks.has(k)));
      const diff: Dict = {};
      for (const [k, v] of Object.entries(res)) if (v !== "red" && v !== "died" && v !== "unjudged") diff[k] = `短い台本では赤、file 丸ごとの台本と丸ごとでは ${pyStr(v)}`;
      if (Object.keys(diff).length) {
        const al: Dict = { at: t, head: hd, targets: diff };
        al.letters = M.notify(al);
        if (!Object.hasOwn(led, "alerts")) led.alerts = [];
        led.alerts.push(al);
      }
      M.save_ledger(led);
    }
    let doneBatches = 0;
    const oth: OtherState[] = a.force || a.deferred ? [] : M.others().map((o) => ({ o }));
    //   Whole-run grading runs at most one batch per start (2026-11-16, review): its batch takes tens of minutes while the lock is held
    //   全員で採点は 1 回の起動で 1 束まで（2026-11-16、査読）。1 束が十数分以上かかり、その間は錠を持つため
    let fullDone = false;
    let autoDone = false;
    for (;;) {
      //   **Before a batch, look again whether idle** (2026-10-30: after the whole-run check it went into batch 1 without looking and
      //   overlapped a local CI that started the same minute). The first batch of `--force` is not looked at, as before
      //   **束を始める前に、空いているかを見直す**（2026-10-30）。`--force` の最初の束は今までどおり見ない
      if (doneBatches || (fresh.length && !a.force)) {
        why = M.idle_reasons({ own: C.JOBS });
        //   **The load between batches is kept even when not stopping** (to measure JOBS later) / **束の間の負荷を、止めなかった回も残す**
        say(`束の間の負荷: ${pyFixed1(M.loadavg())}（上限 ${pyFloatRepr(load_limit(C.JOBS))}）`);
        if (why.length) {
          say("空いていなくなったので止める: " + why.join("／"));
          break;
        }
      }
      //   **Rows merged into main first** (a pre-merge version cannot clear them) / **main に入った行だけを先に当てる**
      let d = M.defer.load();
      d = { ...d, rows: M.defer.merged_rows(C.TREE, d, "HEAD") };
      const targets = get(led, "targets", {}) as Dict;
      const due = new Set(M.defer.due_keys(d, keys, targets, C.TREE));
      if (a.deferred && !due.size) {
        say("main に入った持ち越しは、当て終えている");
        break;
      }
      const named = M.defer.due_keys({ ...d, rows: d.rows.filter((r: Dict) => get(r, "keys") !== "all") }, keys, targets, C.TREE);
      let batch = M.pick(keys, led, C.BATCH, due, hd, named);
      if (a.deferred) batch = batch.filter((k) => due.has(k));
      //   **Another repo's batch instead, when it is that repo's turn** (`turn_order`, 2026-12-15; it goes one group at a time). Not under
      //   --force / --deferred, and not while a deferred target is due (the push gate waits on those). A repo that cannot be fetched is
      //   said and left out for this start
      //   **ほかの repo の番なら、こちらの束の代わりにその束を当てる**（順番は turn_order、2026-12-15。組を 1 つずつ回す）。--force・
      //   --deferred・持ち越しのある間はしない（push の門が待つ）。取り出せない repo は言って、この起動では外す
      const turn0 = get(led, "next_turn");
      if (!a.force && !a.deferred && !due.size) {
        const ran = await M.other_batch(batch, led, oth);
        if (ran === "stopped") break;
        if (ran === "ran") {
          doneBatches += 1;
          if (a.max_batches && doneBatches >= a.max_batches) break;
          continue;
        }
      }
      if (!batch.length) break;
      say(`束 ${doneBatches + 1}: 的 ${batch.length} 本（版 ${head(hd, 12)}）`);
      const got = await in_slot("vicara の束", "mutation_idle vicara", () => M.run_batch(batch, hd, a.force), a.force);
      //   No room: the turn is not used up / 枠が無かった: 番は使っていない
      if (!got && turn0 !== undefined) { led.next_turn = turn0; M.save_ledger(led); }
      if (!got?.got) break;
      const [res, reasons] = got.got;
      const t = now();
      M.record(led, batch, res, hd, t, reasons);
      M.save_ledger(led);
      //   **Tidy the deferrals**: drop keys hit and keys not in main's ledger; rows not merged for 30 days go
      //   **持ち越しを片づける**: 当て終えた鍵・main の台帳に無い鍵を外し、30 日マージされない行を捨てる
      const [d2, dn, ab] = M.defer.settle(C.TREE, M.defer.load(), keys, get(led, "targets", {}) as Dict, "HEAD");
      M.defer.save(d2);
      if (dn || ab) say(`持ち越しの行: 当て終えて消した ${dn} ／ 捨てられた枝として外した ${ab} ／ 残り ${d2.rows.length}`);
      //   **Alerts: decided targets that were not red, and targets undecided for several versions** (2026-10-06)
      //   **知らせるのは、判定して赤でなかった的と、続けて判定できなかった的**
      const miss = M.misses(res, await M.equivalent_keys(C.TREE));
      const stuck = Object.entries(res).filter(([, v]) => v === "died" || v === "unjudged");
      const bad = { ...miss, ...M.streak_alerts(led, batch) };
      say(`当て終えた: ${Object.keys(res).length} 本（赤くならなかった ${Object.keys(miss).length} 本・判定できない ${stuck.length} 本）`
        + (stuck.length ? `。判定できない理由: ${pySorted(new Set(stuck.map(([k, v]) => pyStr(truthy(get(reasons, k)) ? reasons[k] : v)))).join(", ")}` : ""));
      if (Object.keys(bad).length) {
        const al: Dict = { at: t, head: hd, targets: bad };
        al.letters = M.notify(al);
        if (!Object.hasOwn(led, "alerts")) led.alerts = [];
        led.alerts.push(al);
        M.save_ledger(led);
        say(`知らせの便: ${(al.letters as Dict[]).map((l) => l.name).join(", ") || "書かなかった（名簿に alerts_to が無い）"}`);
      }
      //   **Whole-run grading** (2026-11-16): after an ordinary batch, while no deferred target is due (the push gate waits on those),
      //   a few targets with every check run to the end. Not under --force (one batch) or --deferred. Idleness is looked at first
      //   **全員で採点**（2026-11-16）: ふつうの束の後、持ち越しが無い間だけ、少しの的を全部の検査を最後まで走らせて当てる。
      //   --force（1 束だけ）・--deferred では走らない。先に空いているかを見直す
      //   Deferred rows are counted again after settling (a row that arrived during the batch comes first) / 持ち越しは片づけの後に数え直す
      const dueNow = M.defer.due_keys({ ...d2, rows: M.defer.merged_rows(C.TREE, d2, "HEAD") }, keys, get(led, "targets", {}) as Dict, C.TREE);
      if (!a.force && !a.deferred && !fullDone && !due.size && !new Set(dueNow).size && C.FULL_BATCH > 0) {
        fullDone = true;
        const fwhy = M.idle_reasons({ own: C.JOBS });
        if (fwhy.length) {
          say("全員で採点の前に、空いていなくなったので止める: " + fwhy.join("／"));
          break;
        }
        const fb = M.pick_full(keys, led, C.FULL_BATCH, hd);
        if (fb.length) {
          say(`全員で採点: 的 ${fb.length} 本（短い台本も早止めも使わず、ほかの約束の検査も最後まで走らせて巻き添えを数える）`);
          const fg = await in_slot("全員で採点", "mutation_idle vicara", () => M.run_batch(fb, hd, false, "full"));
          if (!fg?.got) break;
          const [fres, freasons, fcoll] = fg.got;
          const ft = now();
          //   Only decided results reach `targets`: a whole run that died (e.g. the time limit) must not put the target on the blocked list,
          //   since the ordinary way may still decide it. record_full writes undecided ones too, so they go to the back of the round
          //   `targets` には判定できた結果だけを書く。全部を走らせて died になった的を止めている一覧に入れない（ふつうの当て方なら判定できる）。
          //   record_full は判定できなかった的も書き、全員で採点の順の後ろへ回す
          const decided = fb.filter((k) => fres[k] !== undefined && fres[k] !== "died" && fres[k] !== "unjudged");
          M.record(led, decided, fres, hd, ft, freasons);
          M.record_full(led, keys, fb, fres, fcoll ?? {}, hd, ft);
          M.save_ledger(led);
          const fmiss = M.misses(fres, await M.equivalent_keys(C.TREE));
          const withColl = fb.filter((k) => Array.isArray((fcoll ?? {})[k]) && (fcoll as Dict)[k].length);
          say(`全員で採点を終えた: ${Object.keys(fres).length} 本（赤くならなかった ${Object.keys(fmiss).length} 本・ほかの約束の検査も赤くした ${withColl.length} 本）`);
          if (Object.keys(fmiss).length) {
            const al: Dict = { at: ft, head: hd, targets: Object.fromEntries(Object.entries(fmiss).map(([k, v]) => [k, `全員で採点すると ${pyStr(v)}`])) };
            al.letters = M.notify(al);
            if (!Object.hasOwn(led, "alerts")) led.alerts = [];
            led.alerts.push(al);
            M.save_ledger(led);
          }
        }
      }
      //   **Targets made by fixed patterns** (Exit Zero 4): once per start, under the same conditions as whole-run grading
      //   **決まった壊し方の的**（Exit Zero 4）: 1 回の起動で 1 度だけ、全員で採点と同じ条件で
      if (!a.force && !a.deferred && !autoDone && !due.size && !new Set(dueNow).size && C.AUTO_BATCH > 0) {
        autoDone = true;
        const aall = M.auto.generate(C.TREE);
        const apath = join(C.STATE, "auto.json");
        const aled = M.auto.loadLedger(apath);
        const ab = M.auto.pickAuto(aall, aled, C.AUTO_BATCH);
        const awhy = ab.length ? M.idle_reasons({ own: C.JOBS }) : [];
        if (awhy.length) {
          say("決まった壊し方の的の前に、空いていなくなったので止める: " + awhy.join("／"));
          break;
        }
        if (ab.length) {
          say(`決まった壊し方の的: ${ab.length} 本（全 ${aall.length} 本、古い順）`);
          //   Idleness is looked at before every target (review: a target that loops held the CPU while people were back)
          //   的ごとに空いているかを見る（査読: 止まらない的が、人が戻っても CPU を使い続けた）
          const ag = await in_slot("決まった壊し方の的", "mutation_idle vicara",
            () => M.auto.runAuto(C.TREE, ab, C.AUTO_TIMEOUT, undefined, () => !M.idle_reasons({ own: C.JOBS }).length));
          if (!ag) break;
          const ares = ag.got;
          M.auto.saveLedger(apath, M.auto.recordAuto(aled, aall, ab, ares, hd, now()));
          const an = Object.values(ares).filter((v) => v === "not_red").length;
          say(`決まった壊し方の的を当て終えた: ${ab.length} 本（赤くならなかった ${an} 本。止めずに一覧に残す）`);
        }
      }
      doneBatches += 1;
      if ((a.force && !a.deferred) || (a.max_batches && doneBatches >= a.max_batches)) break;
    }
    return 0;
  } finally {
    lock.close();
  }
}

/** One other repo during a start: its head and groups once fetched, or skipped / 1 回の起動の間の、ほかの repo 1 つ: 取り出した版と組、または外した印 */
export interface OtherState { o: Other; hd?: string; groups?: Group[]; skip?: boolean }

/** One group of another repo's targets, in the order the round goes / ほかの repo の的の組 1 つ（回す順に並ぶ） */
export interface Group { group: string; keys: string[] }

/** **The groups of maynae's targets, in the order they are hit** (2026-12-15, TODO "12-14 の決めで直す作業" 4). The members are the
 *  gate and note names of plugins/vicara/docs/gate-placement.md "Groups" (a test reads that table and compares); a target whose file
 *  is none of them (lib/, data/, manners/bin/) is "土台". A file matches a member by its stem: the name, or the name + "-guard" / "-gate"
 *  (lib/npm-age-gate.mts is npm-age) /
 *  **maynae の的の組と、当てる順**（2026-12-15）。名前は gate-placement.md の「Groups」の表の門と知らせ（試験がその表を読んで比べる）。
 *  どれにも当たらない file（lib/・data/・manners/bin/）は「土台」。file の名前の幹が、名前そのもの・名前＋"-guard"・名前＋"-gate" なら当たる */
export const GROUPS: Record<string, [string, string[]][]> = {
  maynae: [
    ["守りの門", ["secret", "discard", "transcript", "npm-age", "heavy"]],
    ["合流の門", ["pr", "push", "branch"]],
    ["確かめの門", ["hearsay", "intent", "rc"]],
    ["伝え方の門", ["lang", "progress", "bell", "list"]],
    ["体の門", ["body", "payload", "peer"]],
    ["知らせ", ["compact-note", "cut-note", "plain-note", "progress-note", "token-advice", "stall-watch", "review-recorder"]],
  ],
};
export const BASE_GROUP = "土台";

/** The group of one target file in repo `name`. A repo without a table has one group, "all" / repo `name` の的の file 1 つの組 */
export function group_of(name: string, file: string): string {
  const table = GROUPS[name];
  if (!table) return "all";
  const stem = basename(file).replace(/\.[^.]*$/u, "");
  for (const [g, members] of table) {
    if (members.some((m) => stem === m || stem === `${m}-guard` || stem === `${m}-gate`)) return g;
  }
  return BASE_GROUP;
}

/** Another repo's targets in groups, in the table's order (土台 last; empty groups left out). Read from its
 *  .vicara/ledger/mutations.json (`key` and `file` of each target) / ほかの repo の的を組に分ける（表の順、土台は最後、空の組は外す） */
export function other_groups(tree: string, name: string): Group[] {
  const rows = D.readJson(join(tree, ".vicara", "ledger", "mutations.json"));
  const by = new Map<string, string[]>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = get(r, "key"), f = get(r, "file");
    if (typeof k !== "string" || k === "" || typeof f !== "string") continue;
    const g = group_of(name, f);
    if (!by.has(g)) by.set(g, []);
    by.get(g)!.push(k);
  }
  const order = [...(GROUPS[name] ?? []).map(([g]) => g), BASE_GROUP, "all"];
  return order.filter((g) => by.has(g)).map((g) => ({ group: g, keys: by.get(g)! }));
}

/** **Take a slot ticket without waiting** (maynae's slot tool, the same folder local CI and other sessions use): the ticket when
 *  the room is free, null when it is not (the ticket is taken back). The idle check never waits for room: it holds its lock, and
 *  a run that waits is not idle / **枠の札を待たずに取る**（maynae の slot の道具。手元 CI・ほかのセッションと同じ置き場）。
 *  空いていれば札、空いていなければ null（札は戻す）。点検は枠を待たない（錠を持ったまま待つことになり、待つ走行は空いていない）
 *  Under a live ticket of an ancestor (`slot.ts run -- ...`) no second one is taken / 先祖が生きた札を持つとき（`slot.ts run -- …`）は 2 枚目を取らない
 *  `beside`: when every other ticket's name begins with it, those runs alone do not take the room (memory is still looked at) /
 *  `beside`: ほかの札の名がどれもこれで始まるなら、その走行だけでは枠を塞がない（記憶の空きは見る） */
export function try_slot(name: string, beside?: string): { release: () => void; file: string } | null {
  const held = process.env[SL.HELD];
  if (held && SL.tickets(dirname(held)).some((t) => t.file === held)) return { release: () => { /* the ancestor's / 先祖の札 */ }, file: held };
  const dir = SL.slotDir();
  mkdirSync(dir, { recursive: true });
  const made = Date.now();
  const file = join(dir, `${made}-${process.pid}.json`);
  const mine = { pid: process.pid, host: hostname(), name, weight: 1, made, cwd: process.cwd() };
  try { writeFileSync(file, JSON.stringify(mine), { flag: "wx" }); } catch { return null; }
  const release = (): void => { try { rmSync(file, { force: true }); } catch { /* gone / 無い */ } };
  const all = SL.tickets(dir), lim = SL.limits(dir), rest = all.filter((t) => t.file !== file);
  if (beside && rest.every((t) => t.name.startsWith(beside))) lim.max = Math.max(lim.max, rest.reduce((s, t) => s + t.weight, 1));
  if (!SL.mayStart(all, { ...mine, file }, lim, SL.freeGb())) { release(); return null; }
  return { release, file };
}

/** The names of the other runs that have put a ticket and still wait for room. This process's own ticket, its ancestor's and the names
 *  that begin with `beside` are not counted (they never wait) /
 *  札を置いて、まだ枠を待っているほかの走行の名。この過程の札・先祖の札・`beside` で始まる名は数えない（待つことが無い）。
 *  A ticket has no "started" mark: a run already at work is also named when memory falls short /
 *  札に「始まった」の印は無いので、記憶の空きが足りなくなると、もう走っている走行の名も出る */
export function slot_waiting(beside: string): string[] {
  const dir = SL.slotDir(), all = SL.tickets(dir), lim = SL.limits(dir), free = SL.freeGb();
  return all.filter((t) => t.pid !== process.pid && t.file !== process.env[SL.HELD] && !t.name.startsWith(beside)
    && !SL.mayStart(all, t, lim, free)).map((t) => t.name);
}

/** **Run `fn` under a slot ticket**, which is given back when it ends. No room: say that `what` is skipped and return null. `force` runs
 *  all the same, without a ticket. One ticket per batch, so a run that waits for room gets it between batches /
 *  **`fn` を枠の札の下で走らせ**、終われば札を返す。空いていなければ `what` を見送ると言って null。`force` は札が無くても走る。
 *  札は束ごとに取るので、待っている走行は束の間に始められる */
export async function in_slot<T>(what: string, name: string, fn: () => T | Promise<T>, force = false): Promise<{ got: T } | null> {
  const slot = M.try_slot(name);
  if (!slot && !force) { say(`${what}を見送る: 重い走行の枠が空いていない`); return null; }
  const held = process.env[SL.HELD];
  if (slot) process.env[SL.HELD] = slot.file;     // the child under this ticket takes no second one / 子は 2 枚目の札を取らない
  try { return { got: await fn() }; } finally {
    slot?.release();
    if (held === undefined) delete process.env[SL.HELD]; else process.env[SL.HELD] = held;
  }
}

/** **Whose turn it is** (2026-12-15): vicara and the other repos take batches in turn, [...others, "vicara"] round and round, kept in
 *  vicara's ledger (`next_turn`). Until 12-15 the other repo ran only when its oldest target was older than vicara's next one; vicara
 *  always had undecided targets never hit (time 0), so maynae's never-hit targets (also 0) never won and maynae ran 0 times /
 *  **順番**（2026-12-15）: vicara とほかの repo が束を順に取る。12-15 までは「ほかの repo のいちばん古い的が vicara の次の的より古いとき」
 *  だけだったが、vicara には一度も判定できない的（時刻 0）がいつも在り、maynae の当てたことの無い的（同じ 0）は勝てず、0 回だった */
export function turn_order(oth: OtherState[]): string[] {
  return [...oth.filter((s) => !s.skip).map((s) => s.o.name), "vicara"];
}

/** **The next batch of a group round** for one other repo: the current group's targets not hit since the round started, oldest first.
 *  A group with none left closes its round (summary in `rounds`, the targets not red as rot candidates) and the next group starts.
 *  null when every group was closed in this call without a batch / ほかの repo 1 つの**組の一巡の次の束**: いまの組の的のうち、一巡を
 *  始めてから当てていない的を古い順に。残りが無い組は一巡を閉じ（要約を `rounds` に、赤にならない的を腐った的の候補として）、次の組へ */
export function next_group_batch(s: OtherState, oled: Dict, n: number): { group: string; batch: string[] } | null {
  const gs = s.groups ?? [];
  if (!gs.length) return null;
  const t = get(oled, "targets", {}) as Dict;
  const at = (k: string): number => get(get(t, k, {}), "at", 0) as number;
  let r = get(oled, "round", null) as Dict | null;
  let i = r ? gs.findIndex((g) => g.group === get(r, "group")) : -1;
  if (i < 0) { i = 0; r = { group: gs[0].group, started: now(), head: s.hd }; }
  for (let tries = 0; tries < gs.length; tries++) {
    const g = gs[i];
    const left = g.keys.filter((k) => at(k) < (get(r, "started", 0) as number));
    const b = M.pick(left, oled, n, [], s.hd ?? null);
    if (b.length) { oled.round = r; return { group: g.group, batch: b }; }
    //   A group that hit nothing since it started (every target left is blocked at this version) is passed over, not closed: closing it
    //   on every call stacked empty rounds and pushed the real ones out of the last 100 (review, 2026-12-15) / 始めてから 1 本も当てて
    //   いない組（残りが全部この版で止めている的）は閉じずに次へ。呼ぶたびに閉じると空の一巡が積もり、本当の一巡が 100 件から流れた
    if (g.keys.some((k) => at(k) >= (get(r, "started", 0) as number))) close_round(s, oled, g, r as Dict);
    i = (i + 1) % gs.length;
    r = { group: gs[i].group, started: now(), head: s.hd };
  }
  oled.round = r;
  return null;
}

/** Close one group's round: count red, not red (rot candidates: the code was broken and no named test noticed) and undecided among
 *  the targets hit since it started; keep the last 100 rounds; say it / 組の一巡を閉じる: 始めてから当てた的の赤・赤にならない
 *  （腐った的の候補: 壊したのに名指しの試験が気づかない）・判定できないを数え、最後の 100 件を残し、記録に言う */
export function close_round(s: OtherState, oled: Dict, g: Group, r: Dict): Dict {
  const t = get(oled, "targets", {}) as Dict, bl = get(oled, "blocked", {}) as Dict;
  const st = get(r, "started", 0) as number;
  const hit = g.keys.filter((k) => (get(get(t, k, {}), "at", 0) as number) >= st);
  const notRed: Dict = {}, undecided: Dict = {};
  for (const k of hit) if (get(t[k], "result") !== "red") notRed[k] = get(t[k], "result");
  for (const k of g.keys) if (truthy(get(bl, k)) && (get(bl[k], "last", 0) as number) >= st) undecided[k] = get(bl[k], "reason");
  const red = hit.length - Object.keys(notRed).length;
  const row: Dict = { group: g.group, started: st, ended: now(), head: get(r, "head", s.hd), n: g.keys.length, hit: hit.length, red,
    not_red: notRed, undecided };
  const rounds = Array.isArray(get(oled, "rounds")) ? (oled.rounds as Dict[]) : [];
  rounds.push(row);
  oled.rounds = rounds.slice(-100);
  say(`${s.o.name} の組「${g.group}」の一巡を閉じた: 的 ${g.keys.length} 本（赤 ${red} 本・赤にならない ${Object.keys(notRed).length} 本・`
    + `判定できない ${Object.keys(undecided).length} 本）`
    + (Object.keys(notRed).length ? `。腐った的の候補: ${Object.keys(notRed).join(", ")}` : ""));
  return row;
}

/** Hit one batch of another repo when it is that repo's turn (`turn_order`); "none" when it is vicara's turn (and vicara has a batch)
 *  or no other repo has one. Each other repo goes **one group at a time, in the table's order** (`next_group_batch`). The batch holds a
 *  slot ticket (`try_slot`); no room means no batch this time. The other repo's results go to its own check ledger; alerts (decided
 *  and not red, or undecided for several versions) go to vicara's ledger with the repo's name, so the letters and the read check stay
 *  in one place / ほかの repo の番なら、その束を 1 つ当てる。vicara の番（で vicara に束がある）か、どの repo にも束が無ければ "none"。
 *  ほかの repo は**組を 1 つずつ、表の順に**回す。束は枠の札を持って走る（空いていなければこの回は当てない）。結果はその repo の
 *  点検の台帳に書く。知らせは repo の名前を付けて vicara の台帳に書き、便と読んだかの確かめを 1 か所に保つ */
export async function other_batch(batch: string[], led: Dict, oth: OtherState[]): Promise<"none" | "ran" | "stopped"> {
  for (const s of oth) {
    if (s.skip || s.hd !== undefined) continue;
    try {
      s.hd = M.prepare_tree(s.o.tree, s.o.remote);
      s.groups = M.other_groups(s.o.tree, s.o.name);
    } catch (e) {
      s.skip = true;
      say(`${s.o.name} の台帳を当てない（取り出せない・読めない）: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    }
  }
  const order = turn_order(oth);
  if (order.length < 2) return "none";
  let turn = get(led, "next_turn") as string;
  if (!order.includes(turn)) turn = order[0];
  const next = (x: string): string => order[(order.indexOf(x) + 1) % order.length];
  //   vicara's turn with a batch of its own: pass the turn on and let vicara run / vicara の番で vicara に束があれば、番を回して vicara へ
  if (turn === "vicara" && batch.length) { led.next_turn = next(turn); M.save_ledger(led); return "none"; }
  //   Otherwise the other repos from `turn` on, the first that has a batch / それ以外は `turn` から順に、束のある最初の repo
  for (let j = 0; j < order.length; j++, turn = next(turn)) {
    if (turn === "vicara") continue;
    const s = oth.find((x) => x.o.name === turn)!;
    const oled = M.load_ledger(s.o.ledger);
    const nb = M.next_group_batch(s, oled, C.BATCH);
    M.save_ledger(oled, s.o.ledger);
    if (!nb) continue;
    const { group, batch: b } = nb;
    const got = await in_slot(`${s.o.name} の束`, `mutation_idle ${s.o.name} ${group}`, () => {
      led.next_turn = next(turn);
      M.save_ledger(led);
      say(`${s.o.name} の束（組「${group}」）: 的 ${b.length} 本（版 ${head(s.hd!, 12)}）`);
      return M.run_batch(b, s.hd!, false, true, s.o);
    });
    if (!got) return "none";
    if (!got.got) return "stopped";
    const [res, reasons] = got.got;
    const t = now();
    M.record(oled, b, res, s.hd!, t, reasons);
    M.save_ledger(oled, s.o.ledger);
    const miss = M.misses(res, new Set<string>());
    const stuck = Object.values(res).filter((v) => v === "died" || v === "unjudged").length;
    const bad = { ...miss, ...M.streak_alerts(oled, b) };
    say(`${s.o.name} を当て終えた: ${Object.keys(res).length} 本（赤くならなかった ${Object.keys(miss).length} 本・判定できない ${stuck} 本）`);
    if (Object.keys(bad).length) {
      M.save_ledger(oled, s.o.ledger);
      const al: Dict = { at: t, head: s.hd, repo: s.o.name, group, targets: bad };
      al.letters = M.notify(al);
      if (!Object.hasOwn(led, "alerts")) led.alerts = [];
      led.alerts.push(al);
      M.save_ledger(led);
    }
    return "ran";
  }
  return "none";
}

/** **The doors a test replaces** (assign a field, put it back after). main and idle_reasons call these, never the names directly /
 *  **試験が差し替える口**（欄を書き換え、後で戻す）。main と idle_reasons はここを通して呼ぶ */
export const M = {
  on_ac, human_idle_sec, other_runs, state_dir, claude_idle_sec, ci_reserved, idle_reasons,
  take_lock, load_ledger, save_ledger, mark_read, sweep, prepare_tree, all_keys, equivalent_keys, sliced_new_due, run_batch, record,
  pick_full, record_full, stall_check, others, other_keys, other_groups, other_batch, next_group_batch, try_slot, slot_waiting,
  //   Under node --test the real one never runs (it would read the real collect log and write a real letter); tests call collect_quiet
  //   node --test の下では本物を走らせない（本物の集めの記録を読み、本物の便を書く）。試験は collect_quiet を直に呼ぶ
  collect_quiet: (led: Dict): boolean => process.env.NODE_TEST_CONTEXT ? false : collect_quiet(led),
  //   Under node --test (NODE_TEST_CONTEXT) the real one never runs: a test that forgets to replace it would read the real conversation
  //   records and ssh to amate (review of 11-26). Idleness is asked again between its steps
  //   node --test の下（NODE_TEST_CONTEXT）では本物を走らせない: 差し替え忘れの試験が本物の会話の記録を読み amate へ ssh する（11-26 の査読）。
  //   段の間で空いているかを聞き直す
  model_review: (): string[] => process.env.NODE_TEST_CONTEXT ? []
    : modelReview({ state: C.STATE, say, busy: () => M.idle_reasons({ start: false }) }),
  auto: A as { generate: typeof A.generate; pickAuto: typeof A.pickAuto; runAuto: typeof A.runAuto; recordAuto: typeof A.recordAuto;
    loadLedger: typeof A.loadLedger; saveLedger: typeof A.saveLedger; statusLines: typeof A.statusLines },
  pick, misses, streak_alerts, notify, kill_listed_groups, stop_group,
  defer: D as { load: () => D.Deferred; save: (d: D.Deferred) => void; merged_rows: typeof D.merged_rows; due_keys: typeof D.due_keys;
    settle: typeof D.settle },
  tools: (tree: string): string => toolsDir(tree),
  spawn: (c: string, args: string[], o: SpawnOptions): ChildProcess => spawn(c, args, o),
  loadavg: (): number => loadavg()[0],
  write: (s: string): void => { process.stdout.write(s); },
  err: (s: string): void => { process.stderr.write(s); },
};

//   Run main only when node was started with this file (not under `node -e`, where argv[1] is a plain argument)
//   node がこの file で起こされたときだけ main を走らせる（`node -e` では argv[1] はただの引数）
function isEntry(): boolean {
  const m = (import.meta as { main?: unknown }).main;
  if (typeof m === "boolean") return m;
  if (process.execArgv.some((x) => /^(-e|-p|--eval|--print)(=|$)/u.test(x))) return false;
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  main().then((rc) => process.exit(rc), (e) => {
    if (e instanceof SystemExit) { process.stderr.write(e.message + "\n"); process.exit(1); }
    process.stderr.write((e instanceof Error ? e.stack ?? e.message : String(e)) + "\n");
    process.exit(1);
  });
}
