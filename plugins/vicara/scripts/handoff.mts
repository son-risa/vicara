// The tool three sessions use to pass requests in letters (md files) and stay in step (P4 bundle 7, 2026-11-16: rewritten from handoff.py).
// 3つのセッションが、**便（md）で依頼を回し、同期を取る**ための器。（P4 束 7、2026-11-16: handoff.py を書き直した）
//
// ## なぜ要るか
//
// 3セッション（skill / qm / measure）は今日、次の順で壊れた。
//
// ```
// ① 中身をメッセージ本文で送った  → **会話に残り、会話は消える**
//                                   18通・10,264字。便に残っていない
// ② 便を置く場所を決めた          → 届いたことに気づく道が**呼び鈴だけ**
//                                   呼び鈴が来ない／見落とすと、便は在るのに止まる
// ③ 台帳を手で書くことにした      → **「読了」が自己申告**になった
//                                   qm が「誰も確かめられない」と指摘
// ```
//
// **③が本質。** 読んだかどうかを本人が申告する限り、台帳は信用できない。
//
// ## この器がやること —— **申告を、記録からの導出に変える**
//
// ```
// 読了      各セッションの記録（`~/.claude/projects/*/*.jsonl`）を走査し、
//           **道具で便に触れた**痕跡が在るかを見る
//           → 本文で名前に言及しただけとは**区別する**
// 受信箱    「自分宛で、**自分がまだ読んでいない**便」を出す
//           → **呼び鈴を待たなくてよい。** いつでも自分で引ける（同期の要）
// 台帳      INDEX.md を**作り直す**。手で書かない
//           → 「追記だけ」を守らせる必要が消える（生成物だから）
// 呼び鈴    便の**尾**（末尾60字、空白を除く）を付けた文を組み立てる
//           → 条9 と同じ形。**ファイルを読まないと書けない**
// ```
//
// ## 便の名前が、差出と宛先を持つ
//
// ```
// YYYY-MM-DD-<差出>-to-<宛先>-<件名>.md
// 宛先は `all` でもよい
// ```
//
// **前書きを別に持たない。** 名前が構造を持つので、名前だけで引ける。
//
// ## 使い方
//
// ```
// node scripts/handoff.mts inbox skill      自分宛で未読のもの
// node scripts/handoff.mts read <便>        **全文を出す**（名前の一部でも引ける）
// node scripts/handoff.mts ledger           INDEX.md を作り直す
// node scripts/handoff.mts compose <便>     呼び鈴の文（尾つき）を**組み立てる**
//                                           **送らない。** 送るのは SendMessage
// node scripts/handoff.mts new skill qm 件名  便の雛形を作る
// ```
//
// 発見者: 別セッション —— qm が「誰も確かめられない」と指摘
//
//   **Differences from Python** (the same inputs were run through handoff.py and this file; only these differ):
//   **Python との違い**（同じ入力を handoff.py とこの file に流して突き合わせた。違うのは次だけ）:
//   - The usage and help name handoff.mts; the ledger says `handoff.mts ledger`; the stale-copy check looks for <letters>/handoff.mts.
//   - 使い方と help は handoff.mts と名乗る。台帳の説明は `handoff.mts ledger`。古い写しの検査は <便の置き場>/handoff.mts を見る。
//   - Where Python stops on an exception, stderr gets the last line of Python's traceback and rc is 1 (as cc_logs.mts does).
//   - Python が例外で止まる所は、traceback の最後の 1 行と同じ文を stderr に出して rc 1（cc_logs.mts と同じ）。
//   - Help and usage are never coloured (Python 3.14 colours them on a terminal or with FORCE_COLOR).
//   - help と usage に色を付けない（Python 3.14 は端末か FORCE_COLOR のとき色を付ける）。
import { spawnSync } from "node:child_process";
import { accessSync, closeSync, constants as fsConstants, openSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { constants as osConstants } from "node:os";
import { fileURLToPath } from "node:url";
import {
  JSONDecodeErr, PyError, OSErr, UnicodeDecodeErr, cmpCp, cpLen, cpSlice, crashed, dget, dumps, exists, expanduser, isDir, isFile, isLink,
  listdirRaw, loads, pr, pyBasename, pyDirname, pyFixed, pyIter, pyJoin, pyRepr, pyStrip, pyTruthy, readText, reprStr,
  sortedStr, walk, PY_WS, type PyJ,
} from "../skills/ratchet-tools/scripts/cc_logs.mts";

const SELF = fileURLToPath(import.meta.url);
const HERE = pyDirname(SELF);

const HOME = expanduser();
// **置き場を直書きしない。** 利用者の家の下を決め打ちすると、別の機械で動かない
//   （`check_skill` の ABS_PATH がそこを見ている）
//   The letters' folder and the session logs. The test points them elsewhere with setPlaces / 便の置き場と会話の記録。試験は setPlaces で差し替える
export let DIR = process.env.HANDOFF_DIR || pyJoin(HOME, "handoff");
export let LOGS = process.env.HANDOFF_LOGS || pyJoin(HOME, ".claude", "projects");
export function setPlaces(dir: string, logs: string): void { DIR = dir; LOGS = logs; }
//   **置き場はセッションを開いたディレクトリで決まる。**（2026-09-26、段2 の切り替えで見直した）
//   門の読み元を新しい repo に切り替えても、3 セッションは同じディレクトリで開き直したので**この表は変わらない**。
//   セッションを別のディレクトリ（たとえば `~/projects/maynae`）で開き直したら、ここを直すこと
// **当事者の名簿は ratchet の外に置く。**（2026-09-29、オーナーさんの決定）
//   名簿の中身（セッションの名前・会話の記録の置き場）は**使う人の環境だけの情報**で、配る物に書き込むものではない。
//   名前を変えるたびに ratchet の PR が要るのも重すぎた。→ `HANDOFF_ROSTER`（既定は便の置き場の `parties.json`）を読む。
//   **無ければ名簿を持たない** —— 名前の形だけで割り（下の `LAZY`）、「名簿に無い」印で残す。便は捨てない。
//   形: {"parties": [当事者の名前, …], "who": {当事者: 会話の記録の置き場の folder 名}}
export const ROSTER = process.env.HANDOFF_ROSTER || pyJoin(DIR, "parties.json");
//   Python's `$` also matches before a final newline / Python の `$` は末尾の改行の前でも当たる
const NAME_OK = /^[a-z][a-z0-9-]*\n?$/;

/** Python's posixpath.normpath / abspath / relpath (only what compose needs) / compose が使う範囲の posixpath */
function normpath(p: string): string {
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
const abspath = (p: string): string => normpath(p.startsWith("/") ? p : pyJoin(process.cwd(), p));
function relpath(path: string, start: string): string {
  if (!path) throw new PyError("ValueError", "no path specified");
  const s = abspath(start).split("/").filter(Boolean), q = abspath(path).split("/").filter(Boolean);
  let i = 0;
  while (i < s.length && i < q.length && s[i] === q[i]) i++;
  const rel = [...Array(s.length - i).fill(".."), ...q.slice(i)];
  return rel.length ? pyJoin(...rel) : ".";
}

export type Roster = [string[], Record<string, string>, string | null];
/** 名簿を読む。**(当事者の一覧, 名前→置き場, 読めなかった理由)** を返す。
 *  読めない・形が違うときは空の名簿（`all` だけ）。**名前の形に合わない項目は捨てて理由に書く**（正規表現に混ぜない） */
export function load_roster(path: string | null = null): Roster {
  path = path || ROSTER;
  let d: PyJ;
  try {
    d = loads(readText(path));
  } catch (e) {
    //   FileNotFoundError: no roster / 名簿が無い。OSError and ValueError (decode, JSON): the reason / ほかの OSError と ValueError は理由に
    if (e instanceof PyError && e.type === "FileNotFoundError") return [["all"], {}, null];
    if (e instanceof PyError && (e instanceof OSErr || e instanceof UnicodeDecodeErr || e instanceof JSONDecodeErr))
      return [["all"], {}, `名簿が読めない（${path}: ${e.message}）`];
    throw e;
  }
  const raw = d instanceof Map ? dget(d, "parties") : null;
  const who = d instanceof Map ? dget(d, "who") : null;
  if (!Array.isArray(raw) || (pyTruthy(who) && !(who instanceof Map))) return [["all"], {}, `名簿の形が違う（${path}）`];
  const bad = raw.filter((x) => !(typeof x === "string" && NAME_OK.test(x)));
  const parties = [...new Set([...raw.filter((x): x is string => typeof x === "string" && NAME_OK.test(x)), "all"])];
  const w: Record<string, string> = {};
  if (who instanceof Map) for (const [k, v] of who) if (parties.includes(k) && typeof v === "string") w[k] = v;
  return [parties, w, bad.length ? `名前の形に合わない項目を外した: ${pyRepr(bad)}` : null];
}

const _R = load_roster();
export const PARTIES: string[] = _R[0];
//   Mutable on purpose: the test points two names at one folder / 試験が同じ置き場を 2 つの名前に向けるので書き換えられる形
export const WHO: Record<string, string> = _R[1];
export const ROSTER_WHY: string | null = _R[2];

/** (who, log path) pairs per letter / 便ごとの (誰, 記録の道) の組 */
export type Seen = Map<string, [string, string][]>;
export type Letter = { date: string; frm: string; to: string; slug: string; roster: boolean; path: string; name: string; by_prev?: boolean };

/** 便 `x` を開いた読み手（台帳に出す名前）。**差出人の別名（同じ置き場を指す名前）も除く** ——
 *  自分の便を自分で読んだのを「他人が読んだ」に数えない */
export function readers(x: { name: string; frm: string }, seen: Seen): string[] {
  const al = aliases(x.frm);
  return sortedStr(new Set(seen.get(x.name)!.map(([w]) => w).filter((w) => !al.has(w))));
}

/** `name` と同じ置き場を指す名前の集合（`name` 自身を含む）。名簿の置き場の表に無ければ `{name}` */
export function aliases(name: string): Set<string> {
  const d = Object.hasOwn(WHO, name) ? WHO[name] : undefined;
  return new Set([name, ...(d ? Object.entries(WHO).filter(([, x]) => x === d).map(([w]) => w) : [])]);
}
// **当事者の一覧。** 名前自体がハイフンを含むので、**一覧を知らずに正しく割れない。**
//
//   実測（2026-08-30、指摘は qm）: 便の置き場（`HANDOFF_DIR`）の .md **264本中24本が読めず**、
//   うち19本はハイフンが理由だった。**レビューの便14本は一度も inbox に出ていない。**
//   qm は第8巡と第9巡で「判定が届いていません」と**2回催促し、2回とも
//   レビュアーは書き終えていた**（`docs/11` の**様式1** —— 道具が壊れているとき、
//   道具に止められる側はそれを判定できない）。
//
//   **`([a-z][a-z0-9-]*)` へ広げる直しは、別の壊れ方をする。** 貪欲なので
//   宛先が件名を食う。実測 **19本中12本**が誤る:
//     `…-rv-broker-to-qm-blank-database-url-verify.md`
//       広げると 宛先=`qm-blank-database-url` 件名=`verify`
//       正しくは 宛先=`qm`                    件名=`blank-database-url-verify`
//   **誤らない6本は、件名が日本語で始まる偶然である。**
//
//   → **一覧の中から、長いものを先に当てる。**曖昧さは「知らない」から生まれる。
//     当事者を増やすときは、**名簿（`ROSTER`）に足してから**便を作ること（`new` が拒む）。
// **`review` は、読めない便を表に出して初めて見つかった。**（2026-08-30）
//   名簿を作った時点では知らなかった当事者が8本ぶん居た。
//   **黙って捨てていたら、名簿を作っても見つからなかった。**
// **`rvchat` `reviewer` は、その数時間後に現れた。**（2026-08-30）
//   `rvchat` は名簿を書いた**3時間後**に3本、`reviewer` は**さらに数時間後**に3本。
//   **名簿を門にしている限り、この追いかけっこは終わらない。**
//   → 名簿は**割り方の優先順位**にした（`parse_name`）。
//     ここへの追加は「正しく割るため」であって、**落とさないため**ではない
// **長い名前を先に。** `measure2` が `measure` に食われないように
//   As Python's re: \d is any Unicode digit, `.` is anything but \n, `$` also matches before a final \n
//   Python の re と同じに: \d は Unicode の数字、`.` は \n 以外、`$` は末尾の改行の前でも当たる
const reEscape = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/\n/g, "\\n");
const _ALT = [...PARTIES].sort((a, b) => cpLen(b) - cpLen(a)).map(reEscape).join("|");
const DATE = "(\\p{Nd}{4}-\\p{Nd}{2}-\\p{Nd}{2})";
export const NAME = new RegExp(`^${DATE}-(${_ALT})-to-(${_ALT})-([^\\n]+)\\.md(?=\\n?$)`, "u");
// **名簿は門ではなく、割り方の優先順位である。**（2026-08-30。**指摘は独立レビュー**）
//
//   名簿を門にした最初の版は、**名簿に無い当事者の便を letters() から黙って消した。**
//   これは、この直しが塞ごうとしていた欠陥と**同じ形**である（族 I-23）。
//
//   **実測で2度確かめた:**
//     レビュー時（2026-08-30 夕）  `rvchat` の便 **3本**が新たに落ちていた。
//                                  名簿を書いた**3時間後**に現れた当事者である
//     その数時間後               `reviewer` の便 **3本**が増えた。**合計6本**
//     6本とも、**旧い正規表現なら読めていた**
//
//   → **名簿で当たれば採用。外れたら非貪欲の一般形に落とし、`unknown` の印を付けて残す。**
//     **非貪欲だけでは駄目である**（名簿が先に要る）。実測5本で宛先を誤る:
//       `…-qm-to-rv-broker-real-fix-verify.md`  → 宛先 `rv`（正しくは `rv-broker`）
//       `…-rv-broker-to-team-lead-…`            → 宛先 `team`（正しくは `team-lead`）
//     **順序は「名簿が先、非貪欲が後」でなければならない。**
export const LAZY = new RegExp(`^${DATE}-([a-z][a-z0-9-]*?)-to-([a-z][a-z0-9-]*?)-([^\\n]+)\\.md(?=\\n?$)`, "u");

export type Parsed = { date: string; frm: string; to: string; slug: string; roster: boolean };
/** 便の名前を割る。**割れたら dict、割れなければ null。**
 *
 *  戻りの `roster` が `false` なら**名簿に無い当事者**である。
 *  **黙って落とさない。** 印を付けて表に出し、`inbox` が数える。 */
export function parse_name(base: string): Parsed | null {
  let m = NAME.exec(base);
  if (m) return { date: m[1], frm: m[2], to: m[3], slug: m[4], roster: true };
  m = LAZY.exec(base);
  if (m) return { date: m[1], frm: m[2], to: m[3], slug: m[4], roster: false };
  return null;
}
// **便ではないもの。** 「読めない」に数えると、毎回2件の雑音が出る
const NOT_LETTERS = ["INDEX.md", "TODO-skill.md"];
// **呼び鈴の文の境目。**（2026-09-12）
//   組み立てた文と、器からの注意書きを**分ける綴り**。これが無いと、
//   「どこからどこまでを貼るのか」が読む人の判断になる。
//   **今日壊れた 2 件は、どちらも手で写した部分だった**（器の出した部分は 2/2 正しい）。
export const BELL_OPEN = "──── 送る文（ここから）────";
export const BELL_CLOSE = "──── 送る文（ここまで）────";
const TOOLS = ["Read", "Bash", "Grep", "Glob"];

/** glob(join(dir, "*" + ext)) in readdir order: names not starting with "." that end with ext; a folder that cannot be read gives none /
 *  readdir の順の glob。"." で始まらず ext で終わる名前。読めない folder は 0 件 */
function globIn(dir: string, ext: string): string[] {
  let names: string[];
  try { names = listdirRaw(dir || "."); } catch { return []; }
  return names.filter((n) => !n.startsWith(".") && n.endsWith(ext)).map((n) => pyJoin(dir, n));
}

/** 便を全部。**名前から 日付／差出／宛先／件名 を取る。**
 *
 *  **名簿に無い当事者の便も返す**（`roster: false` の印を付けて）。
 *  落とすと、その当事者の便は誰の目にも触れない —— 実測で6本そうなっていた。 */
export function letters(): Letter[] {
  const out: Letter[] = [];
  for (const p of sortedStr(globIn(DIR, ".md"))) {
    const base = pyBasename(p);
    if (NOT_LETTERS.includes(base)) continue;
    const d = parse_name(base);
    if (d) out.push({ ...d, path: p, name: base });
  }
  return out;
}

/** **名前が読めない .md。** 便として扱えなかったものを返す。
 *
 *  **黙って捨てない。** 捨てていたので、14本のレビューの便が
 *  一度も inbox に出なかった（族 I-23 —— 0件が「無い」と「見ていない」の
 *  2通りに読める）。`inbox` がこの数を必ず出す。 */
export function unreadable(): string[] {
  const out: string[] = [];
  for (const p of sortedStr(globIn(DIR, ".md"))) {
    const n = pyBasename(p);
    // **同じ読み手を使う。**（2026-08-30）
    //   もとは `NAME` を直に当てていたので、**名簿外の便が
    //   `letters()` からも `unreadable()` からも消えていた**時期は無いが、
    //   読み手が2つ在ると片方だけ直る形になる（**一物多形**）
    if (NOT_LETTERS.includes(n) || parse_name(n)) continue;
    out.push(n);
  }
  return out;
}

/** **名簿に無い当事者の便。**（2026-08-30）
 *
 *  `letters()` には出るが、**名簿を更新すべき合図**である。
 *  実測: 名簿を書いた3時間後に `rvchat` が3本、
 *  その数時間後に `reviewer` が3本現れた。**合計6本。** */
export function off_roster(): Letter[] {
  return letters().filter((x) => !x.roster);
}

/** **便の置き場に、この器の古い写しが在るか。**（2026-08-30。**指摘は独立レビュー**）
 *
 *  実測: `<HANDOFF_DIR>/handoff.py` が在り、**2026-08-21 の版**だった
 *  （247行。`NAME` は旧い `([a-z]+)`、`parse_name` も `cmd_new` の名簿検査も無い）。
 *  しかもその docstring は「`python3 handoff.py inbox skill`」と書いている ——
 *  **その写しを走らせろ、と読める。**
 *
 *  **走らせる限り、こちらの直しは1つも届かない。** 名簿外の便も作り放題になる。
 *  名簿を書いた3時間後に `rvchat` の便が3本現れた出所として、最も疑わしい経路である。
 *
 *  **消さない。** 便の置き場は利用者のもので、この器の持ち場ではない。
 *  **在ることを見えるようにするところで止める。**
 *
 *  The name looked for is this file's own (handoff.mts since P4) / 探す名前はこの file 自身の名前（P4 から handoff.mts） */
export function stale_copy(): { path: string; same: boolean | null; lines?: number } | null {
  const p = pyJoin(DIR, pyBasename(SELF));
  if (!exists(p)) return null;
  let here: string, there: string;
  try {
    here = readText(SELF);
    there = readText(p);
  } catch (e) {
    if (e instanceof OSErr) return { path: p, same: null };
    throw e;
  }
  return { path: p, same: here === there, lines: there.split("\n").length };
}

/** **非貪欲が名前を切った疑いのある便。**（2026-08-30）
 *
 *  **残る危険はここだけである。** 名簿に無い当事者が**ハイフンを含む**とき、
 *  非貪欲は最初のハイフンで切る。`rv-broker` が名簿に無ければ `rv` になり、
 *  件名が `broker-…` に化ける。
 *
 *  **完全には判定できない。** 「`rv` という当事者」と「`rv-broker` を切った跡」は
 *  名前だけでは区別が付かない。→ **疑いを出すところで止める。人が決める。**
 *
 *  合図は2つ。
 *    ① 割った名前が、名簿の**どれかの接頭辞**になっている（`rv` ⊂ `rv-broker`）
 *    ② 件名が、同じ当事者の他の便に現れる語で始まっている
 *       （**いまは①だけ見る。**②は誤検出の幅を測っていない） */
export function maybe_truncated(): (Letter & { side: "frm" | "to"; maybe: string[] })[] {
  const out: (Letter & { side: "frm" | "to"; maybe: string[] })[] = [];
  for (const x of letters()) {
    if (x.roster) continue;
    for (const side of ["frm", "to"] as const) {
      const hit = PARTIES.filter((p) => p.startsWith(x[side] + "-"));
      if (hit.length) out.push({ ...x, side, maybe: hit });
    }
  }
  return out;
}

/** os.path.getmtime as Python computes it (seconds + nanoseconds * 1e-9) / Python と同じ計算の getmtime */
function getmtime(p: string): number {
  let ns: bigint;
  try { ns = statSync(p, { bigint: true }).mtimeNs; } catch (e) { throw new OSErr(e, p); }
  return Number(ns / 1000000000n) + Number(ns % 1000000000n) * 1e-9;
}

/** `who` の**いま走っているセッション**の記録。
 *
 *  **いちばん新しい記録**を、いま走っているものとみなす（走っていれば
 *  追記され続けるため）。**推測なので、外れることが在る。**
 *  Ties keep the first in readdir order, as Python's max over glob does / 同じ時刻なら readdir の順で先のもの（Python の max と glob と同じ） */
export function current(who: string): string | null {
  const d = Object.hasOwn(WHO, who) ? WHO[who] : "";
  if (!d) return null;
  const fs = globIn(pyJoin(LOGS, d), ".jsonl");
  if (!fs.length) return null;
  let best = fs[0], bt = getmtime(fs[0]);
  for (const f of fs.slice(1)) { const t = getmtime(f); if (t > bt) { best = f; bt = t; } }
  return best;
}

/** The lines of a text file as Python iterates it (universal newlines, errors="replace"), read in pieces /
 *  Python が text の file を行ごとに読むのと同じ（改行は \n に揃え、読めない byte は置き換える）。少しずつ読む */
function* textLines(p: string): Generator<string> {
  let fd: number;
  try { fd = openSync(p, "r"); } catch (e) { throw new OSErr(e, p); }
  const dec = new TextDecoder("utf-8", { ignoreBOM: true });
  const buf = Buffer.alloc(1 << 20);
  let rest = "";
  try {
    for (;;) {
      let n: number;
      try { n = readSync(fd, buf, 0, buf.length, null); } catch (e) { throw new OSErr(e, p); }
      rest += n ? dec.decode(buf.subarray(0, n), { stream: true }) : dec.decode();
      //   A \r at the end may be the first half of \r\n / 末尾の \r は \r\n の前半かもしれない
      const keepCr = n > 0 && rest.endsWith("\r");
      let t = (keepCr ? rest.slice(0, -1) : rest).replace(/\r\n?/g, "\n");
      const parts = t.split("\n");
      t = parts.pop()!;
      for (const l of parts) yield l + "\n";
      rest = t + (keepCr ? "\r" : "");
      if (!n) break;
    }
  } finally { closeSync(fd); }
  if (rest) yield rest;
}

/** **誰がどの便に、道具で触れたか。** 申告ではなく記録から。
 *
 *  本文で名前に言及しただけは**数えない**。読んだことにならない。
 *
 *  **セッションごとに分けて返す。** プロジェクト単位でまとめると、
 *  **前任が読んだ便が後任の受信箱に二度と出ない**（2026-08-22、measure2 が指摘）。
 *
 *  ```
 *  後任は「前任が読んだから知っている」ことに**なっている**
 *  実際には**知らない**。読んだのは前任の文脈で、その文脈は消えた
 *  ```
 *
 *  返すのは `{便: [(誰, 記録の道), …]}`（組は重ならない）。 */
//   A quick look with JSON.parse before the Python-faithful loads (2026-11-16: inbox took about 150 s here against Python's 18 s;
//   on 151 MB of log lines that mention handoff, loads took 13.7 s and JSON.parse 0.5 s). Only a line JSON.parse reads as an object
//   whose message.content is an array with no counted tool call (or with no content) is skipped: loads would read the same structure
//   (both keep the last of duplicate keys) and the loop below would add nothing. Anything else (JSON.parse fails, e.g. NaN; the
//   line or message is not an object; content of another kind) goes to loads as before, so the answers and the crashes stay the same
//   JSON.parse で先に見る（2026-11-16: 受信箱が Python の 18 秒に対し約 150 秒かかった。handoff を含む 151MB の行で loads 13.7 秒・
//   JSON.parse 0.5 秒）。飛ばすのは、JSON.parse が object と読み、message.content が数える道具の呼び出しを持たない配列（か content が
//   無い）の行だけ。loads も同じ形に読み（重複した鍵はどちらも後勝ち）、下の輪は何も足さない。それ以外（JSON.parse が読めない NaN など・
//   行や message が object でない・content が別の形）は今までどおり loads へ回すので、答えも落ち方も変わらない
export function mayTouch(line: string): boolean {
  let v: unknown;
  try { v = JSON.parse(line); } catch { return true; }
  const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
  if (!isObj(v)) return true;
  const m = v.message;
  if (m === undefined || m === null || m === false || m === 0 || m === "") return false;
  if (!isObj(m)) return true;
  if (Object.keys(m).length === 0) return false;
  const c = m.content;
  if (c === undefined || c === null || c === false || c === 0 || c === "") return false;
  if (typeof c === "string") return false;
  if (!Array.isArray(c)) return true;
  return c.some((x) => isObj(x) && x.type === "tool_use" && typeof x.name === "string" && TOOLS.includes(x.name));
}

export function touched(): Seen {
  const names = letters().map((x) => x.name);
  const seen: Seen = new Map(names.map((n) => [n, []]));
  const keys = new Map(names.map((n) => [n, new Set<string>()]));
  const add = (n: string, who: string, f: string): void => {
    const k = who + "\0" + f;
    if (!keys.get(n)!.has(k)) { keys.get(n)!.add(k); seen.get(n)!.push([who, f]); }
  };
  //   glob(LOGS/*/*.jsonl): the middle part only matches folders (or links to them) / 間の * は folder（とその link）だけに当たる
  const files: string[] = [];
  let projs: string[];
  try { projs = listdirRaw(LOGS || "."); } catch { projs = []; }
  for (const d of projs) if (!d.startsWith(".") && isDir(pyJoin(LOGS, d))) files.push(...globIn(pyJoin(LOGS, d), ".jsonl"));
  for (const f of sortedStr(files)) {
    const proj = pyBasename(pyDirname(f));
    // **名簿は読了の門ではない。**（2026-09-01 に踏み、2026-09-14 に本線へ）
    //   `WHO` は「名前 → 置き場」の対応表。ここで落とすと、
    //   **名簿に無い当事者の読了が永久に記録されず**、
    //   宛先がその名前の便が全部「未読」になる（**9 本**が該当した）。
    //   名簿に無ければ、置き場の名前をそのまま札にする。
    //   **名簿を足す道は採らない** —— 相手の置き場は作業名で切った作業木で、
    //   次の仕事に移れば腐る。**登録しなければ数えない**という形が誤りだった。
    //   セッションの同一性は札ではなく記録の道が持っているので、
    //   `inbox` の「このセッションが開いた」判定は変わらない。
    //   **同じ置き場を指す名前は全部を札にする。**（2026-09-29、ratchetreview の査読で実物を確かめた）
    //     名前を役目で付け直すと、旧い名前と新しい名前が同じ置き場を指す（作業の folder は変えないため）。
    //     1 つだけ選ぶと先に書いた旧い名前だけに札が付き、**新しい名前の受信箱では開いても未読のまま**だった
    const _here = Object.entries(WHO).filter(([, d]) => d === proj).map(([w]) => w);
    const here = _here.length ? _here : [proj];
    for (const line of textLines(f)) {
      if (!line.includes("handoff")) continue;
      if (!mayTouch(line)) continue;
      let d: PyJ;
      try { d = loads(line); } catch (e) { if (e instanceof JSONDecodeErr) continue; throw e; }
      const msg = dget(d, "message");
      const content = dget(pyTruthy(msg) ? msg : new Map(), "content");
      for (const c of pyIter(pyTruthy(content) ? content : [])) {
        if (!(c instanceof Map) || dget(c, "type") !== "tool_use") continue;
        const nm = dget(c, "name");
        if (typeof nm !== "string" || !TOOLS.includes(nm)) continue;
        const input = dget(c, "input");
        const inp = dumps(pyTruthy(input) ? input : new Map());
        for (const n of names) if (inp.includes(n)) for (const who of here) add(n, who, f);
      }
    }
  }
  return seen;
}

const WS_RE = new RegExp(`[${PY_WS}]+`, "gu");
/** 便の**尾**。末尾 n 字、空白を除く。`peer-guard.mts` の条9 と同じ取り方。 */
export function tail(path: string, n = 60): string {
  return cpSlice(readText(path).replace(WS_RE, ""), -n);
}

/** Lines with their ends, as Python's `for line in f` gives them / Python の `for line in f` と同じ行（行末つき） */
const linesOf = (t: string): string[] => t.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/** 便の**見出し**（先頭の `# ` の行）。無ければ null。
 *
 *  **呼び鈴の1行目は、これでなければならない。**（2026-09-12）
 *    もとは呼び手が**手で写していた**。同じ日に **`` ` `` を閉じ忘れて見出しを壊した**。
 *    **器が出した部分は 2/2 正しく、手で写した部分が 2/2 壊れている**（今日の実測）。
 *    → **写す手を無くす。** 見出しは便の中に在るのだから、器が読めばよい。 */
export function heading(path: string): string | null {
  for (const line of linesOf(readText(path))) {
    if (line.startsWith("# ")) {
      return pyStrip(line.slice(2));
    }
  }
  return null;
}

/** str.splitlines() / str.splitlines() */
const splitlines = (s: string): string[] => {
  const xs = s.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (xs.length && xs[xs.length - 1] === "") xs.pop();
  return xs;
};

/** 木の**いまの中身の印**。`ci_local.mts --key` に聞く（2026-11-11 に Python の ci_local.py から TS へ移した）。
 *
 *  **自分で計算しない。** `content_key` の写しは、この木に**既に4本**在る
 *  （`ci_local` `pr-guard` `push-guard` `review-recorder`）。
 *  **5本目を作ると、5本目だけ直し忘れる**（族 `I-42`）。
 *
 *  返すのは `[鍵, 理由]`。取れなければ `[null, 理由]` —— **黙って省かない**
 *  （族 `I-23` —— 0件が「無い」と「見ていない」の2通りに読める）。 */
export function tree_key(root: string | null): [string | null, string] {
  if (!root) {
    return [null, "木が指定されていない（`--repo` が無く、cwd が git の木でもない）"];
  }
  const ci = pyJoin(pyDirname(abspath(SELF)), "ci_local.mts");
  if (!isFile(ci)) {
    return [null, `鍵を出す器が無い: ${ci}`];
  }
  const env = { ...process.env, MAYNAE_CI_ROOT: root };
  //   Python's subprocess fails to chdir before it runs anything: the error names the folder /
  //   Python の subprocess は走らせる前の chdir で落ち、誤りは folder を名指す
  try {
    if (!statSync(root).isDirectory()) throw Object.assign(new Error(), { code: "ENOTDIR" });
    accessSync(root, fsConstants.X_OK);
  } catch (e) {
    return [null, `鍵を出す器が走らなかった: ${new OSErr(e, root).message}`];
  }
  const r = spawnSync("node", [ci, "--key"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf-8", timeout: 120000, env });
  if (r.error) {
    const code = (r.error as NodeJS.ErrnoException).code;
    if (code === "ETIMEDOUT")
      return [null, `鍵を出す器が走らなかった: Command ${pyRepr(["node", ci, "--key"])} timed out after 120 seconds`];
    return [null, `鍵を出す器が走らなかった: ${new OSErr(r.error, "node").message}`];
  }
  const rc = r.status ?? -((osConstants.signals as Record<string, number>)[r.signal ?? ""] ?? 0);
  const out = splitlines(pyStrip(r.stdout || ""));
  const k = out.length ? out[out.length - 1] : "";
  if (rc !== 0 || !/^[0-9a-f]{64}$/.test(k)) {
    const last = splitlines(pyStrip(r.stderr || r.stdout || "")).slice(-1);
    return [null, `鍵を取れなかった（rc=${rc}）: ${pyRepr(last.length ? last : ["出力なし"])}`];
  }
  return [k, root];
}

/** `start`（既定は cwd）を含む git の木の頭。無ければ null。 */
export function git_root(start: string | null = null): string | null {
  try {
    const r = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: start || process.cwd(), encoding: "utf-8", timeout: 30000 });
    if (r.error) return null;
    return r.status === 0 ? pyStrip(r.stdout) || null : null;
  } catch {
    return null;
  }
}

/** open(p, errors="ignore").read(): bytes that are not UTF-8 are dropped / 読めない byte を落として読む */
function readIgnore(p: string): string {
  const b = readFileSync(p);
  const dec = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
  let out = "", i = 0;
  while (i < b.length) {
    //   Find the next bad range as Python's decoder would / Python の decoder と同じ区切りで次の悪い所を探す
    let j = i, bad: [number, number] | null = null;
    while (j < b.length) {
      const c = b[j];
      if (c < 0x80) { j++; continue; }
      let need: number, lo = 0x80, hi = 0xbf;
      if (c >= 0xc2 && c <= 0xdf) need = 1;
      else if (c >= 0xe0 && c <= 0xef) { need = 2; if (c === 0xe0) lo = 0xa0; if (c === 0xed) hi = 0x9f; }
      else if (c >= 0xf0 && c <= 0xf4) { need = 3; if (c === 0xf0) lo = 0x90; if (c === 0xf4) hi = 0x8f; }
      else { bad = [j, j + 1]; break; }
      let k = 1;
      for (; k <= need; k++) {
        if (j + k >= b.length) { bad = [j, b.length]; break; }
        const x = b[j + k];
        if (!(k === 1 ? x >= lo && x <= hi : x >= 0x80 && x <= 0xbf)) { bad = [j, j + k]; break; }
      }
      if (bad) break;
      j += need + 1;
    }
    out += dec.decode(b.subarray(i, bad ? bad[0] : b.length));
    i = bad ? bad[1] : b.length;
  }
  return out.replace(/\r\n?/g, "\n");
}

/** 便の**強調句**が、repo にそのままの字面で在る割合。
 *
 *  **代理指標である。** 書き直せば当たらない。だから割合で出し、
 *  「書き戻された」と断定しない。 */
export function landed(letter: Letter, roots: string[]): [number | null, number] {
  const text = readText(letter.path);
  const ph = sortedStr(new Set([...text.matchAll(/\*\*([^\n]{6,40}?)\*\*/gu)].map((m) => pyStrip(m[1]))));
  if (!ph.length) return [null, 0];
  const corpus: string[] = [];
  for (const root of roots) {
    //   os.walk with the excluded folders taken out before going down / 除く folder は下りる前に外す
    const visit = function* (top: string): Generator<string> {
      const it = walk(top);
      const first = it.next();
      if (first.done) return;
      const [r, dirs, fs] = first.value;
      for (const x of fs) yield pyJoin(r, x);
      for (const d of dirs) {
        if ([".git", "node_modules", "__pycache__"].includes(d)) continue;
        const p = pyJoin(r, d);
        if (!isLink(p)) yield* visit(p);
      }
    };
    for (const p of visit(root)) {
      try { corpus.push(readIgnore(p)); } catch { /* OSError: skipped as Python does / Python と同じく飛ばす */ }
    }
  }
  const body = corpus.join("\n");
  const hit = ph.filter((x) => body.includes(x)).length;
  return [hit / ph.length, ph.length];
}

/** **自分宛で、いま走っているセッションがまだ開いていない便。**
 *
 *  **差出が自分でも外さない。** 引き継ぎ便は定義上「自分から自分へ」で、
 *  外すと**その1本だけが確実に落ちる**（2026-08-22、measure2 が機械で確認）。
 *
 *  **既読はセッション単位で見る。** 前任が読んだ便は「前任が読んだ」と
 *  印を付けて出す。**外さない。**
 *
 *  `cmd_inbox` から切り出してある。**試験が実物を呼べるようにするため。** */
export function inbox(who: string, seen: Seen | null = null, me: string | null = null): Letter[] {
  seen = seen === null ? touched() : seen;
  me = me === null ? current(who) : me;
  const out: Letter[] = [];
  for (let x of letters()) {
    if (x.to !== who && x.to !== "all") continue;
    const r = seen.get(x.name)!;
    if (r.some(([w, f]) => w === who && f === me)) continue;   // **このセッションが開いた**
    x = { ...x };
    x.by_prev = r.some(([w]) => w === who);
    out.push(x);
  }
  return out;
}

export function cmd_inbox(a: { who: string }): number {
  const ls = inbox(a.who);
  pr(`  受信箱（${a.who}）—— **このセッションがまだ開いていない便**`);
  const _ur = unreadable();
  if (_ur.length) {
    // **読めなかった数は必ず出す。** 黙ると「0件」が2通りに読める
    // **切らない。**（2026-08-30。**指摘は独立レビュー**）
    //   もとは `_ur[:5]` で切っていた。**6本目から名前が伏せられる。**
    //   しかも `sorted` が日付順なので、**新しい漏れほど後ろに来て隠れる。**
    //   実測: 上位3本は「古い・便でない」もので、**探している新しい漏れが
    //   ちょうど6本目以降に落ちていた**。名簿の漏れを見つけるための表示が、
    //   名簿の漏れそのものを伏せていた
    pr(`  **名前が読めない .md が ${_ur.length}本ある**（便として扱えていない）`);
    for (const _n of _ur) pr(`     ${_n}`);
  }
  if (ROSTER_WHY) pr(`  **${ROSTER_WHY}**`);
  const _off = off_roster();
  if (_off.length) {
    // **名簿に無い当事者。** 便は落とさず、印を付けて出す
    //   実測（2026-08-30）: 名簿を書いた3時間後に `rvchat` が3本、
    //   その数時間後に `reviewer` が3本。**旧い正規表現なら読めていた6本**
    pr(`  **名簿に無い当事者の便が ${_off.length}本ある**（\`letters()\` には出る。**名簿 ${ROSTER} に足すこと**）`);
    const _who = sortedStr(new Set(_off.flatMap((x) => [x.frm, x.to]).filter((w) => !PARTIES.includes(w))));
    pr(`     名簿に無い名前: ${_who.join(", ")}`);
    for (const _x of _off) pr(`     ${_x.frm} → ${_x.to}  ${_x.name}`);
  }
  const _sc = stale_copy();
  if (_sc && _sc.same === false) {
    pr(`  **この器の古い写しが便の置き場に在る**（${_sc.lines}行）`);
    pr(`     ${_sc.path}`);
    pr("     **それを走らせると、こちらの直しは1つも届かない。**名簿外の便も作れてしまう");
  }
  const _mt = maybe_truncated();
  if (_mt.length) {
    // **非貪欲が名前を切った疑い。** ここは人が決める
    pr(`  **名前を切った疑いが ${_mt.length}本ある**（名簿に無い当事者がハイフンを含むと、最初の \`-\` で切れる）`);
    for (const _x of _mt) pr(`     ${_x.name}  ${_x.side}=${_x[_x.side]} → もしかすると ${pyRepr(_x.maybe)}`);
  }
  pr(`  便 全 ${letters().length} 本 ／ 自分宛 ${letters().filter((x) => (x.to === a.who || x.to === "all") && x.frm !== a.who).length} 本`);
  if (!ls.length) {
    pr("  **0 本。** 未読はありません");
    return 0;
  }
  for (const x of ls) {
    const mark = x.by_prev ? "  ← **前のセッションは読んだ**" : "";
    pr(`  ・${x.name}  (${x.frm} → ${x.to})${mark}`);
  }
  pr(`  **${ls.length} 本 未読**`);
  return 0;
}

/** 便の道を返す。**名前の一部でも引ける。** 曖昧なら止める。
 *
 *  `read` にだけ付けていて `bell` に無かった（2026-08-22 に気づいた）。
 *  **同じ引き方をしないと、片方で通って片方で落ちる。** */
export function resolve(name: string): [string | null, number] {
  const q = name.startsWith("/") ? name : pyJoin(DIR, name);
  if (exists(q)) return [q, 0];
  const cand = letters().filter((x) => x.name.includes(name));
  if (cand.length === 1) return [cand[0].path, 0];
  if (cand.length > 1) {
    pr(`✗ ${cand.length} 本に当たる。**どれか1つに絞ってください**`);
    for (const x of cand) pr(`  ・${x.name}`);
    return [null, 2];
  }
  pr(`✗ 便が無い: ${name}`);
  return [null, 2];
}

/** The number of lines Python's `for _ in open(p)` counts / Python の `for _ in open(p)` が数える行の数 */
const lineCount = (t: string): number => linesOf(t).length;

/** 呼び鈴の文を**組み立てる**。**送らない。**
 *
 *  **名前が `bell`（呼び鈴）だった。持っていない効果で名づけられていた。**
 *  （2026-09-12。**qm の実測と申告**）
 *    qm は便を書いて `bell` を走らせたところで止まり、**SendMessage を呼ばないまま
 *    15 分「レビュー待ち」と報告した**。本人の言葉:
 *    「**私は出力を読まず、名前だけで完了と判じました**」。
 *    → **族 `I-24`（開かずに名前で判じる）。その族には機構が無い**
 *      （`bind`「名前が合うから開かなかったは事象が無く、掛からない」）。
 *    **出力に一行足すだけでは、出力を読まない人には届かない。名前を直す。**
 *
 *  **今日だけの話ではない**（qm が `handoff.py ledger` で実測。2026-09-12）:
 *    便 **931 本中 334 本（36%）が未読**。qm 発 301 本中 166 本（**55%**）。
 *    読了は**道具で触れた痕跡**で判定していて自己申告ではない。
 *    日別は下がってきている（08-30 90% → 09-11 8%）が、**166 本は誰にも読まれていない**。
 *
 *  **非対称だった** —— **長すぎる便は `bell-guard` が止めるが、無い便は止まらない。** */
export function cmd_compose(a: { letter: string; repo: string | null }): number {
  const [p, _rc] = resolve(a.letter);
  if (p === null) return _rc;
  const n = lineCount(readText(p));
  const rel = relpath(p, pyDirname(DIR));
  const _path = DIR.startsWith(HOME) ? pyJoin("~", rel) : p;
  //   **見出しは便から読む。手で写させない。**（2026-09-12）
  const _h = heading(p);
  //   **木は、渡されなければ cwd から探す。** 探して無ければ、**そう言う**
  const _root = a.repo || git_root();
  const [_key, _why] = tree_key(_root);
  const out = [BELL_OPEN];
  if (_h) {
    out.push(_h, "");
  } else {
    out.push("**見出しが無い便です**（先頭に `# ` の行が無い）。**1行目は自分で書くこと。**", "");
  }
  out.push(`\`${_path}\`（${n}行）`, "", `尾: \`${tail(p)}\``);
  if (_key) {
    out.push(`木の鍵: \`${_key}\`（木 \`${_why}\`）`);
  } else {
    //   **黙って省かない。**（族 `I-23`）無いのか見ていないのかが読めなくなる
    out.push(`木の鍵: **出していない** —— ${_why}`);
  }
  out.push(BELL_CLOSE);
  pr(out.join("\n"));
  //   **成功の顔で終わらせない。**（2026-09-12。qm の提案 1）
  //     もとは道・行数・尾を出して 0 を返すだけで、**送信について何も言わなかった**。
  pr("\n**まだ届いていません。** この出力は組み立てただけです。\n"
    + `  次: \`SendMessage\` で相手に送る（**${BELL_OPEN} と ${BELL_CLOSE} の間を、そのまま貼る**）。\n`
    + "  送るまで、相手の受信箱には何も入りません。");
  return 0;
}

/** 便を**全文**出す。
 *
 *  **これが無かった。** `inbox` は名前を出すだけで、読む命令が無く、
 *  measure が `handoff.py read …` を試して argparse に弾かれた
 *  （2026-08-21 22:37。**記録から分かった**）。
 *  **受信箱は「在る」を教えるが、「読む」を助けていなかった。**
 *
 *  切って出さない。**`head` を使わせない**のが、この命令の値打ちである。 */
export function cmd_read(a: { letter: string }): number {
  const [q, _rc] = resolve(a.letter);
  if (q === null) return _rc;
  const body = readText(q);
  pr(`── ${pyBasename(q)}（${body.split("\n").length}行・**全文**）`);
  pr(body);
  return 0;
}

/** Today in local time, as datetime.date.today().isoformat() / 今日（地方時）の YYYY-MM-DD */
function today(): string {
  const d = new Date();
  return `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function cmd_new(a: { frm: string; to: string; slug: string }): number {
  // **一覧に無い名前で作らせない。**（2026-08-30）
  //   いままで検査していなかったので、**読めない便が作れてしまった。**
  //   「作れるが読めない」を「作れない」に変える
  //   **名簿が無いときは形だけ見る**（名簿を持たない使い方。割り方は `LAZY` に任せる）
  const bad = [a.frm, a.to].filter((x) => (PARTIES.length > 1 ? !PARTIES.includes(x) : !NAME_OK.test(x)));
  if (bad.length) {
    pr(`✗ 一覧に無い当事者: ${bad.join(", ")}`);
    pr(`  在るのは: ${sortedStr(PARTIES).join(", ")}`);
    pr(`  **足すなら名簿 ${ROSTER} の parties に先に足すこと。**\n  一覧に無い名前で作ると、**その便は inbox に一度も出ない。**`);
    return 2;
  }
  const d = process.env.HANDOFF_DATE || today();
  const name = `${d}-${a.frm}-to-${a.to}-${a.slug}.md`;
  const p = pyJoin(DIR, name);
  if (exists(p)) {
    pr(`✗ 既に在る: ${name}`);
    return 2;
  }
  try { writeFileSync(p, `# ${a.frm} → ${a.to}: ${a.slug}（${d}）\n\n**依頼はありません。**\n`, "utf-8"); } catch (e) { throw new OSErr(e, p); }
  pr(`  作った: ${name}`);
  return 0;
}

export function cmd_ledger(a: { repo: string[] | null }): number {
  const seen = touched();
  const roots = (a.repo ?? []).filter((x) => isDir(x));
  const rows: [Letter, string[], number | null, number][] = [];
  for (const x of letters()) {
    // `seen` は `(誰, 記録の道)` の組。**誰**だけにまとめる
    const rd = readers(x, seen);
    const [rate, n] = !roots.length ? [null, 0] : landed(x, roots);
    rows.push([x, rd, rate, n]);
  }
  const out = ["# 便の台帳 —— **生成物。手で書かない**", "",
    "`handoff.mts ledger` が作り直す。**追記だけを守らせる必要が無い**（毎回作り直すから）。", "",
    "```",
    "読了        各セッションの記録に、**道具で触れた痕跡**が在るか",
    "            → **自己申告ではない。** 本文で名前に触れただけは数えない",
    "書き戻し    便の**強調句**が repo に字面で在る割合。**代理指標**",
    "            → 書き直せば当たらない。**断定しない**",
    "```", "",
    "| 日付 | 差出 | 宛先 | 件名 | 読了 | 書き戻し |",
    "| --- | --- | --- | --- | --- | --- |"];
  for (const [x, rd, rate, n] of rows) {
    const r = rd.length ? rd.join(", ") : "**未読**";
    //   f"{rate:.0%}": times 100 as a float, then rounded half to even / 100 倍してから偶数へ丸める
    const b = rate === null ? "—" : `${pyFixed(rate * 100, 0)}%（${n}句）`;
    out.push(`| ${x.date} | ${x.frm} | ${x.to} | \`${x.slug}\` | ${r} | ${b} |`);
  }
  const unread = rows.filter(([, rd]) => !rd.length).length;
  // **F3: 台帳が黙っていた。**（2026-08-30。**指摘は独立レビュー**）
  //   `cmd_ledger` は `unreadable()` を呼ばず、「便 269本」とだけ書いていた。
  //   **読めなかった分に一言も触れない。** 唯一ディスクに残る成果物が、
  //   「0件が『無い』と『見ていない』の2通りに読める」形を残していた ——
  //   **この道具が塞ごうとしている当の欠陥である**（族 I-23）。
  const _ur = unreadable(), _off = off_roster(), _mt = maybe_truncated();
  out.push("", "```",
    `便 **${rows.length} 本** ／ **誰にも読まれていない ${unread} 本**`,
    `**名前が読めない .md ${_ur.length} 本**（便として扱えていない）`,
    `**名簿に無い当事者の便 ${_off.length} 本**（名簿 \`${ROSTER}\` に足すこと）`,
    `**名前を切った疑い ${_mt.length} 本**`,
    "```");
  if (_ur.length) out.push("", "**名前が読めない .md**（切らずに全部）", "", "```", ..._ur.map((n) => `  ${n}`), "```");
  if (_off.length) {
    const _who = sortedStr(new Set(_off.flatMap((x) => [x.frm, x.to]).filter((w) => !PARTIES.includes(w))));
    out.push("", `**名簿に無い当事者**: ${_who.join(", ")}`, "", "```", ..._off.map((x) => `  ${x.frm} → ${x.to}  ${x.name}`), "```");
  }
  if (_mt.length) out.push("", "**名前を切った疑い**", "", "```", ..._mt.map((x) => `  ${x.name}  ${x.side}=${x[x.side]} → もしかすると ${pyRepr(x.maybe)}`), "```");
  const txt = out.join("\n") + "\n";
  const lp = pyJoin(DIR, "INDEX.md");
  try { writeFileSync(lp, txt, "utf-8"); } catch (e) { throw new OSErr(e, lp); }
  pr(txt);
  return 0;
}

// ---- argparse (what this tool uses, as Python 3.14's _parse_known_args and HelpFormatter do it) ----
// ---- argparse（この器が使う範囲の写し。Python 3.14 の _parse_known_args と HelpFormatter と同じ手順） ----
class ArgExit { readonly code: number; constructor(code: number) { this.code = code; } }
class ArgErr { readonly msg: string; constructor(msg: string) { this.msg = msg; } }
type Act = {
  opts: string[]; dest: string; kind: "help" | "store" | "append" | "parsers"; nargs: 0 | 1 | "P";
  choices?: string[] | null; help?: string; parsers?: Map<string, ArgParser>;
};
type ArgParser = { prog: string; description?: string; acts: Act[] };
type NS = Record<string, unknown>;
const HELP_ACT: Act = { opts: ["-h", "--help"], dest: "help", kind: "help", nargs: 0, help: "show this help message and exit" };
const actName = (a: Act): string => (a.opts.length ? a.opts.join("/") : a.dest);

/** shutil.get_terminal_size().columns - 2 / 端末の幅 - 2 */
function helpWidth(): number {
  const raw = process.env.COLUMNS;
  let cols = raw !== undefined && /^\s*[+-]?\d+\s*$/.test(raw) ? Number.parseInt(raw.trim(), 10) : 0;
  if (cols <= 0) cols = (process.stdout.isTTY && process.stdout.columns) || 80;
  return cols - 2;
}
const metavar = (a: Act): string => (a.choices ? `{${a.choices.join(",")}}` : a.opts.length ? a.dest.toUpperCase() : a.dest);
function usagePart(a: Act): string {
  if (a.opts.length) return a.nargs === 0 ? `[${a.opts[0]}]` : `[${a.opts[0]} ${metavar(a)}]`;
  return a.nargs === "P" ? `${metavar(a)} ...` : metavar(a);
}
function formatUsage(p: ArgParser): string {
  const textWidth = helpWidth();
  const prefix = "usage: ";
  const opt = p.acts.filter((a) => a.opts.length).map(usagePart), pos = p.acts.filter((a) => !a.opts.length).map(usagePart);
  let usage = [p.prog, ...opt, ...pos].join(" ");
  if (cpLen(prefix) + cpLen(usage) > textWidth) {
    const getLines = (parts: string[], indent: string, pre: string | null = null): string[] => {
      const lines: string[] = [];
      let line: string[] = [];
      let len = pre !== null ? cpLen(pre) - 1 : cpLen(indent) - 1;
      for (const part of parts) {
        if (len + 1 + cpLen(part) > textWidth && line.length) { lines.push(indent + line.join(" ")); line = []; len = cpLen(indent) - 1; }
        line.push(part);
        len += cpLen(part) + 1;
      }
      if (line.length) lines.push(indent + line.join(" "));
      if (pre !== null) lines[0] = lines[0].slice(indent.length);
      return lines;
    };
    let lines: string[];
    if (cpLen(prefix) + cpLen(p.prog) <= 0.75 * textWidth) {
      const indent = " ".repeat(cpLen(prefix) + cpLen(p.prog) + 1);
      if (opt.length) lines = [...getLines([p.prog, ...opt], indent, prefix), ...getLines(pos, indent)];
      else if (pos.length) lines = getLines([p.prog, ...pos], indent, prefix);
      else lines = [p.prog];
    } else {
      const indent = " ".repeat(cpLen(prefix));
      lines = getLines([...opt, ...pos], indent);
      if (lines.length > 1) lines = [...getLines(opt, indent), ...getLines(pos, indent)];
      lines = [p.prog, ...lines];
    }
    usage = lines.join("\n");
  }
  return prefix + usage;
}
/** textwrap.wrap for the short help texts here (words split at spaces, long words broken) / ここの短い help の文の折り返し */
function wrap(text: string, width: number): string[] {
  const words = text.replace(/[ \t\n\r\f\v]+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (let w of words) {
    while (cpLen(w) > width && !cur) { lines.push(cpSlice(w, 0, width)); w = cpSlice(w, width); }
    if (!cur) cur = w;
    else if (cpLen(cur) + 1 + cpLen(w) <= width) cur += " " + w;
    else { lines.push(cur); cur = ""; while (cpLen(w) > width) { lines.push(cpSlice(w, 0, width)); w = cpSlice(w, width); } cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
function formatHelp(p: ArgParser): string {
  const width = helpWidth();
  const maxHelpPos = Math.min(24, Math.max(width - 20, 4));
  const inv = (a: Act): string => (a.opts.length ? (a.nargs === 0 ? a.opts.join(", ") : `${a.opts.join(", ")} ${metavar(a)}`) : metavar(a));
  const maxLen = Math.max(0, ...p.acts.map((a) => cpLen(inv(a)) + 2));
  const helpPos = Math.min(maxLen + 2, maxHelpPos);
  const helpWidthCols = Math.max(width - helpPos, 11);
  const actionWidth = helpPos - 2 - 2;
  const fmt = (a: Act): string => {
    const h = inv(a);
    if (!a.help) return `  ${h}\n`;
    const lines = wrap(a.help, helpWidthCols);
    let s: string, first: number;
    if (cpLen(h) <= actionWidth) { s = "  " + h + " ".repeat(actionWidth - cpLen(h)) + "  "; first = 0; }
    else { s = `  ${h}\n`; first = helpPos; }
    s += " ".repeat(first) + lines[0] + "\n";
    for (const l of lines.slice(1)) s += " ".repeat(helpPos) + l + "\n";
    return s;
  };
  const pos = p.acts.filter((a) => !a.opts.length), opt = p.acts.filter((a) => a.opts.length);
  let s = formatUsage(p) + "\n\n";
  if (p.description) s += wrap(p.description, Math.max(width, 11)).join("\n") + "\n\n";
  if (pos.length) s += "\npositional arguments:\n" + pos.map(fmt).join("") + "\n";
  if (opt.length) s += "\noptions:\n" + opt.map(fmt).join("") + "\n";
  return s.replace(/\n\n\n+/g, "\n\n").replace(/^\n+|\n+$/g, "") + "\n";
}
function fail(p: ArgParser, msg: string): never {
  process.stderr.write(`${formatUsage(p)}\n${p.prog}: error: ${msg}\n`);
  throw new ArgExit(2);
}
function parseArgs(p: ArgParser, argv: string[]): NS {
  const ns: NS = {};
  const extras = parseKnown(p, argv, ns);
  if (extras.length) fail(p, `unrecognized arguments: ${extras.join(" ")}`);
  return ns;
}
function parseKnown(p: ArgParser, args: string[], ns: NS): string[] {
  for (const a of p.acts) if (a.kind !== "help" && !(a.dest in ns)) ns[a.dest] = null;
  let extras: string[];
  try { extras = parseInner(p, args, ns); } catch (e) { if (e instanceof ArgErr) fail(p, e.msg); throw e; }
  const un = ns.__unrec as string[] | undefined;
  if (un) { extras.push(...un); delete ns.__unrec; }
  return extras;
}
type Tup = [Act | null, string, string | null, string | null];
function parseInner(p: ArgParser, args: string[], ns: NS): string[] {
  const optMap = new Map<string, Act>();
  for (const a of p.acts) for (const s of a.opts) optMap.set(s, a);
  const getTuples = (s: string): Tup[] => {
    const out: Tup[] = [];
    const eq = s.indexOf("=");
    const prefix = eq >= 0 ? s.slice(0, eq) : s;
    const sep = eq >= 0 ? "=" : null, ex = eq >= 0 ? s.slice(eq + 1) : null;
    if (s[1] === "-") {
      for (const [o, a] of optMap) if (o.startsWith(prefix)) out.push([a, o, sep, ex]);
    } else {
      const cs = [...s];
      const short = cs.slice(0, 2).join(""), shortEx = cs.slice(2).join("");
      for (const [o, a] of optMap) {
        if (o === short) out.push([a, o, "", shortEx]);
        else if (o.startsWith(prefix)) out.push([a, o, sep, ex]);
      }
    }
    return out;
  };
  const parseOptional = (s: string): Tup[] | null => {
    if (!s || s[0] !== "-") return null;
    if (optMap.has(s)) return [[optMap.get(s)!, s, null, null]];
    if (cpLen(s) === 1) return null;
    const eq = s.indexOf("=");
    if (eq >= 0 && optMap.has(s.slice(0, eq))) return [[optMap.get(s.slice(0, eq))!, s.slice(0, eq), "=", s.slice(eq + 1)]];
    const t = getTuples(s);
    if (t.length) return t;
    if (/^-\.?\p{Nd}/u.test(s)) return null;
    if (s.includes(" ")) return null;
    return [[null, s, null, null]];
  };
  const idx = new Map<number, Tup[]>();
  const pat: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--") { pat.push("-"); for (i++; i < args.length; i++) pat.push("A"); break; }
    const t = parseOptional(args[i]);
    if (t === null) pat.push("A"); else { idx.set(i, t); pat.push("O"); }
  }
  const P = pat.join("");
  const seen = new Set<Act>();
  const extras: string[] = [];
  const checkChoice = (a: Act, v: string, choices: string[]): void => {
    if (!choices.includes(v)) throw new ArgErr(`argument ${actName(a)}: invalid choice: ${reprStr(v)} (choose from ${choices.map(reprStr).join(", ")})`);
  };

  const takeAction = (a: Act, strs: string[]): void => {
    seen.add(a);
    if (a.kind === "help") { process.stdout.write(formatHelp(p)); throw new ArgExit(0); }
    if (a.kind === "store") {
      if (strs.length === 1 && a.choices) checkChoice(a, strs[0], a.choices);
      ns[a.dest] = strs[0];
      return;
    }
    if (a.kind === "append") { ns[a.dest] = [...((ns[a.dest] as string[] | null) ?? []), strs[0]]; return; }
    const name = strs[0];
    checkChoice(a, name, [...a.parsers!.keys()]);
    ns[a.dest] = name;
    const sub = a.parsers!.get(name)!;
    const subns: NS = {};
    const subEx = parseKnown(sub, strs.slice(1), subns);
    Object.assign(ns, subns);
    if (subEx.length) ((ns.__unrec ??= []) as string[]).push(...subEx);
  };
  const matchArgument = (a: Act, sel: string): number => {
    if (a.nargs === 0) return 0;
    if (sel[0] === "A") return 1;
    throw new ArgErr(`argument ${actName(a)}: expected one argument`);
  };
  const consumeOptional = (start: number): number => {
    const tups = idx.get(start)!;
    if (tups.length > 1) throw new ArgErr(`ambiguous option: ${args[start]} could match ${tups.map((t) => t[1]).join(", ")}`);
    let [a, optStr, sep, ex] = tups[0];
    const todo: [Act, string[]][] = [];
    let stop = start + 1;
    for (;;) {
      if (a === null) { extras.push(args[start]); return start + 1; }
      if (ex !== null) {
        const count = a.nargs === 0 ? 0 : 1;
        if (count === 0 && optStr[1] !== "-" && ex !== "") {
          if (sep || ex[0] === "-") throw new ArgErr(`argument ${actName(a)}: ignored explicit argument ${reprStr(ex)}`);
          todo.push([a, []]);
          const ch = [...ex][0];
          optStr = "-" + ch;
          const b = optMap.get(optStr);
          if (b) {
            a = b;
            ex = ex.slice(ch.length);
            if (!ex) { sep = null; ex = null; } else if (ex[0] === "=") { sep = "="; ex = ex.slice(1); } else sep = "";
          } else { extras.push("-" + ex); stop = start + 1; break; }
        } else if (count === 1) { stop = start + 1; todo.push([a, [ex]]); break; }
        else throw new ArgErr(`argument ${actName(a)}: ignored explicit argument ${reprStr(ex)}`);
      } else {
        const s2 = start + 1;
        stop = s2 + matchArgument(a, P.slice(s2));
        todo.push([a, args.slice(s2, stop)]);
        break;
      }
    }
    for (const [x, xs] of todo) takeAction(x, xs);
    return stop;
  };
  const positionals = p.acts.filter((a) => a.opts.length === 0);
  const matchPartial = (sel: string): number[] => {
    for (let i = positionals.length; i > 0; i--) {
      const src = positionals.slice(0, i).map((a) => (a.nargs === "P" ? "(-*A[-AO]*)" : "(-*A-*)")).join("");
      const m = new RegExp("^" + src).exec(sel);
      if (m) {
        const r = m.slice(1).map((g) => g.length);
        if (m[0].length < sel.length && sel[m[0].length] === "O") while (r.length && !r[r.length - 1]) r.pop();
        return r;
      }
    }
    return [];
  };
  const consumePositionals = (start: number): number => {
    const counts = matchPartial(P.slice(start));
    counts.forEach((c, k) => {
      const a = positionals[k];
      const xs = args.slice(start, start + c);
      if (a.nargs === "P" ? P[start] === "-" : P.slice(start, start + c).includes("-")) xs.splice(xs.indexOf("--"), 1);
      start += c;
      takeAction(a, xs);
    });
    positionals.splice(0, counts.length);
    return start;
  };

  let start = 0;
  const maxOpt = idx.size ? Math.max(...idx.keys()) : -1;
  while (start <= maxOpt) {
    let next = start;
    while (next <= maxOpt && !idx.has(next)) next++;
    if (start !== next) {
      const end = consumePositionals(start);
      if (end > start) { start = end; continue; }
      start = end;
    }
    if (!idx.has(start)) { extras.push(...args.slice(start, next)); start = next; }
    start = consumeOptional(start);
  }
  const stopIdx = consumePositionals(start);
  extras.push(...args.slice(stopIdx));
  //   Every positional and the sub-command are required / 位置の引数と副命令は全部が必須
  const req = p.acts.filter((a) => !seen.has(a) && !a.opts.length).map(actName);
  if (req.length) throw new ArgErr(`the following arguments are required: ${req.join(", ")}`);
  return extras;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const PROG = pyBasename(process.argv[1] || SELF);
  const sub = (name: string, acts: Act[]): ArgParser => ({ prog: `${PROG} ${name}`, acts: [HELP_ACT, ...acts] });
  const pos = (dest: string, choices: string[] | null = null): Act => ({ opts: [], dest, kind: "store", nargs: 1, choices });
  // **F7: 名簿が2つに割れていた。**（2026-08-30。**指摘は独立レビュー**）
  //   `WHO` は**セッションの記録の置き場**（3名）、`PARTIES` は**当事者の一覧**（10名）で、
  //   役割が違う。ところが `inbox` の選択肢を `WHO` にしていたので、
  //   **`measure2` `team-lead` `review` `rv-*` は inbox を引けなかった** ——
  //   実測: 救済した20本のうち **5本が引けないまま**だった。
  //   → **選択肢は当事者の一覧。** 記録が要る処理（`touched`）だけが `WHO` を使う
  //   **名簿が無ければ選択肢を持たない**（空の選択肢は全部を拒む）
  const who = sortedStr(new Set(PARTIES.filter((x) => x !== "all")));
  const top: ArgParser = {
    prog: PROG, description: "便で依頼を回し、同期を取る",
    acts: [HELP_ACT, {
      opts: [], dest: "cmd", kind: "parsers", nargs: "P", choices: ["inbox", "read", "compose", "new", "ledger"],
      parsers: new Map([
        ["inbox", sub("inbox", [pos("who", who.length ? who : null)])],
        ["read", sub("read", [pos("letter")])],
        //   **木を渡せるようにする。** 渡さなければ cwd から探し、無ければ「出していない」と言う
        ["compose", sub("compose", [pos("letter"), { opts: ["--repo"], dest: "repo", kind: "store", nargs: 1, help: "木の鍵を引く木（既定: cwd の git の木）" }])],
        ["new", sub("new", [pos("frm"), pos("to"), pos("slug")])],
        ["ledger", sub("ledger", [{ opts: ["--repo"], dest: "repo", kind: "append", nargs: 1 }])],
      ]),
    }],
  };
  //   usage puts the options first, as argparse does / usage は argparse と同じくオプションを先に並べる
  for (const [, sp] of top.acts[1].parsers!) sp.acts.sort((x, y) => Number(!x.opts.length) - Number(!y.opts.length));
  try {
    const a = parseArgs(top, argv);
    const fn = ({ inbox: cmd_inbox, read: cmd_read, compose: cmd_compose, new: cmd_new, ledger: cmd_ledger } as Record<string, (a: never) => number>)[a.cmd as string];
    return fn(a as never);
  } catch (e) {
    if (e instanceof ArgExit) return e.code;
    if (e instanceof PyError) return crashed(e);
    throw e;
  }
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(SELF); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
