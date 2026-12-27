// Check that a skill can be distributed (P4, 2026-11-14: rewritten from check_skill.py as is).
// スキルが配布可能かを検査する（P4、2026-11-14: check_skill.py をそのまま書き直した）。
//
// なぜ器なのか:
//   「個人情報を入れない」「バイナリを置かない」を文章で書いても実行されない。
//   実際、案件名・実行者名・具体的な店名が入ったまま数か月運用されていた。
//   検査は必ず実行できる形で持つ (収集器の docs/09 原則5)。
//
// 使い方:
//   node check_skill.mts <skill_dir> [<skill_dir> ...]
//   node check_skill.mts --all <skills_root>
//   node check_skill.mts <skill_dir> --deny-file deny.txt
//   node check_skill.mts --all . --platform qm
//   node check_skill.mts --self-check
//
// 検査は2層に分かれる:
//   既定      どの実行系でも問題になるもの。常に検査する
//   --platform 特定の実行系でのみ問題になるもの。指定時だけ上乗せする
//
// 取り込み先の事情を既定の文面に混ぜない。混ぜると、この検査器と規約が
// 特定の実行系に縛られる。
//
// 意図的な違反 (規約を説明するための実例など) は、そのファイル内に
// `skills-check: allow <code>` と書くと当該コードを抑止できる。
//
// 終了コード: 0 = 全て合格 / 1 = FAIL あり / 2 = 引数の誤り（argparse と同じ形。**検査結果ではない**）/ 3 = WARN のみ
//
// 発見者: 利用者 —— 2026-08-12T07:41「スキルに含めてはならないものやチェック項目も入れておきたい…バイナリ…これもチェック対象に」→ **2分後**に初出
//
// **Python との違い**（check_skill.py と同じ入力で stdout・stderr・rc・書いた file を突き合わせた。違うのは次だけ）:
//   - 引数の使い方と help の文は check_skill.mts と名乗る（折り返しは端末の幅 80 のときの Python と同じ形で固定）。
//   - 例外で止まる所（SKILL.md が UTF-8 でない・runtime.json の最上位が dict でない 等）は、Python の traceback でなく node の stack を
//     stderr に出して rc 1。stdout は止まる所まで同じ。
//   - `--check-invocations` が呼ばれた `.py` の `--help` を起こすのは PATH の `python3`（Python は自分の処理系 sys.executable）。
//   - 自分の道は node が読んだ実体の道（symlink を解いた道）。Python は abspath（symlink を解かない）。
//   - 正規表現は Python の \w・\d・\s・\b・^・$（re.M）・.（改行だけを除く）と同じ字の範囲になるよう書き換えた。大文字小文字を問わない照合
//     （資格情報らしき代入）は JS の Unicode の case folding に従うので、İ・ı のような字だけ Python とずれうる。
//   - JSON は Python の json と同じ読み方（NaN・Infinity を受ける、整数と小数を分ける、dict の順を保つ、誤りの文面も同じ）の写しで読む。
import { existsSync, lstatSync, mkdirSync, appendFileSync, opendirSync, readFileSync, rmSync, statSync,
  unlinkSync, type Dir } from "node:fs";
import { constants as osConstants } from "node:os";
import { basename, dirname, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const HERE = dirname(SELF);

// ---- Python の文字の扱い ------------------------------------------------
//   Python の \s（str.isspace）の字 / Python's whitespace
const PY_WS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const S = `[${PY_WS}]`;
const NS = `[^${PY_WS}]`;
//   Python の \w（str.isalnum か _） / Python's \w
const WC = "\\p{L}\\p{N}_";
const W = `[${WC}]`;
const D = "\\p{Nd}";
const re = (src: string, flags = "gu"): RegExp => new RegExp(src, flags);

const STRIP = re(`^${S}+|${S}+$`);
const pyStrip = (s: string): string => s.replace(STRIP, "");
const pyRstrip = (s: string): string => s.replace(re(`${S}+$`, "u"), "");
const pyLstrip = (s: string): string => s.replace(re(`^${S}+`, "u"), "");
/** str.split(sep, 1)[0] */
const before = (s: string, sep: string): string => { const i = s.indexOf(sep); return i < 0 ? s : s.slice(0, i); };
/** str.splitlines() */
function pySplitlines(s: string): string[] {
  const out: string[] = [];
  const brk = /\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/g;
  let last = 0;
  for (const m of s.matchAll(brk)) { out.push(s.slice(last, m.index)); last = m.index + m[0].length; }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
/** Python と同じく code point で比べる（JS の < は UTF-16 の単位で比べる） */
function cmpCp(a: string, b: string): number {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i].codePointAt(0)!, q = y[i].codePointAt(0)!;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}
const sorted = (xs: Iterable<string>): string[] => [...xs].sort(cmpCp);
const cpLen = (s: string): number => [...s].length;
const ljust = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - cpLen(s)));
const rjust = (s: string, n: number): string => " ".repeat(Math.max(0, n - cpLen(s))) + s;
/** re.findall: 組が 1 つならその組、無ければ一致の全体 */
const findall = (r: RegExp, s: string): string[] => [...s.matchAll(r)].map((m) => (m.length > 1 ? m[1] ?? "" : m[0]));
/** os.path.join（正規化しない） */
function pyJoin(...ps: string[]): string {
  let out = ps[0];
  for (const b of ps.slice(1)) out = b.startsWith("/") ? b : !out || out.endsWith("/") ? out + b : out + "/" + b;
  return out;
}
/** os.path.splitext(p)[1] */
function pyExt(p: string): string {
  const b = p.slice(p.lastIndexOf("/") + 1);
  const i = b.lastIndexOf(".");
  if (i <= 0) return "";
  for (let k = 0; k < i; k++) if (b[k] !== ".") return b.slice(i);
  return "";
}
const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };
const isLink = (p: string): boolean => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

//   Python の str の repr() / Python's repr() of a str
const UNPRINTABLE = /[\p{C}\p{Z}]/u;
function reprStr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === q || ch === "\\") out += "\\" + ch;
    else if (ch === "\t") out += "\\t";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (cp < 0x20 || cp === 0x7f) out += "\\x" + cp.toString(16).padStart(2, "0");
    else if (ch !== " " && UNPRINTABLE.test(ch))
      out += cp < 0x100 ? "\\x" + cp.toString(16).padStart(2, "0")
        : cp < 0x10000 ? "\\u" + cp.toString(16).padStart(4, "0") : "\\U" + cp.toString(16).padStart(8, "0");
    else out += ch;
  }
  return out + q;
}

//   f'{x:.Nf}'（x は 0 以上）。Python はちょうど半分のとき偶数へ丸める（JS の toFixed は大きい側へ）。
//   半分かどうかは toFixed の長い桁（V8 は正確な 10 進の展開を出す）で見る
function pyFixed(x: number, d: number): string {
  const s = x.toFixed(Math.min(100, d + 60));
  const dot = s.indexOf(".");
  if (/^50*$/.test(s.slice(dot + 1 + d))) {
    const kept = d ? s.slice(0, dot + 1 + d) : s.slice(0, dot);
    if (Number(kept[kept.length - 1]) % 2 === 0) return kept;
  }
  return x.toFixed(d);
}

// ---- Python の誤りの文面 -------------------------------------------------
class PyError extends Error {}
/** OSError の str() と strerror */
const STRERROR: Record<string, string> = {
  ENOENT: "No such file or directory", EACCES: "Permission denied", EISDIR: "Is a directory", ENOTDIR: "Not a directory",
  ELOOP: "Too many levels of symbolic links", ENAMETOOLONG: "File name too long", EPERM: "Operation not permitted",
};
function osError(e: unknown, path: string): { str: string; strerror: string } {
  const code = (e as NodeJS.ErrnoException).code ?? "";
  const no = (osConstants.errno as Record<string, number>)[code] ?? Math.abs((e as NodeJS.ErrnoException).errno ?? 0);
  const strerror = STRERROR[code] ?? code;
  return { str: `[Errno ${no}] ${strerror}: ${reprStr(path)}`, strerror };
}
/** 読めない file の誤り（OSError）。str は Python の str(e) */
class OSErr extends PyError {
  strerror: string;
  constructor(e: unknown, path: string) { const o = osError(e, path); super(o.str); this.strerror = o.strerror; }
}

//   UTF-8 として読めない最初の所。Python の utf-8 の decoder と同じ区切り（start・end・理由）
type Bad = { start: number; end: number; reason: string };
function utf8Bad(b: Uint8Array): Bad | null {
  let i = 0;
  const n = b.length;
  while (i < n) {
    const c = b[i];
    if (c < 0x80) { i++; continue; }
    let need: number, lo = 0x80, hi = 0xbf;
    if (c >= 0xc2 && c <= 0xdf) need = 1;
    else if (c >= 0xe0 && c <= 0xef) { need = 2; if (c === 0xe0) lo = 0xa0; if (c === 0xed) hi = 0x9f; }
    else if (c >= 0xf0 && c <= 0xf4) { need = 3; if (c === 0xf0) lo = 0x90; if (c === 0xf4) hi = 0x8f; }
    else return { start: i, end: i + 1, reason: "invalid start byte" };
    for (let k = 1; k <= need; k++) {
      if (i + k >= n) return { start: i, end: n, reason: "unexpected end of data" };
      const x = b[i + k];
      const okRange = k === 1 ? x >= lo && x <= hi : x >= 0x80 && x <= 0xbf;
      if (!okRange) return { start: i, end: i + k, reason: "invalid continuation byte" };
    }
    i += need + 1;
  }
  return null;
}
class UnicodeDecodeErr extends PyError {
  start: number;
  constructor(b: Uint8Array, bad: Bad) {
    super(bad.end - bad.start === 1
      ? `'utf-8' codec can't decode byte 0x${b[bad.start].toString(16).padStart(2, "0")} in position ${bad.start}: ${bad.reason}`
      : `'utf-8' codec can't decode bytes in position ${bad.start}-${bad.end - 1}: ${bad.reason}`);
    this.start = bad.start;
  }
}
const KEEP_BOM = new TextDecoder("utf-8", { ignoreBOM: true });
/** open(p, encoding='utf-8').read()。改行は Python の text mode と同じく \n に揃える。strict でなければ errors='replace' */
function readText(p: string, strict = true): string {
  let b: Buffer;
  try { b = readFileSync(p); } catch (e) { throw new OSErr(e, p); }
  if (strict) { const bad = utf8Bad(b); if (bad) throw new UnicodeDecodeErr(b, bad); }
  return KEEP_BOM.decode(b).replace(/\r\n?/g, "\n");
}

// ---- Python の json と同じ読み方 ---------------------------------------
//   整数は bigint、小数は PyFloat、dict は Map（順を保つ。JS の object は整数のような鍵を先に並べ替える）
export class PyFloat { readonly v: number; constructor(v: number) { this.v = v; } }
type PyJ = null | boolean | bigint | PyFloat | string | PyJ[] | Map<string, PyJ>;
class JSONDecodeErr extends PyError {}
function jde(msg: string, cs: string[], pos: number): JSONDecodeErr {
  let line = 1, lastNl = -1;
  for (let i = 0; i < pos && i < cs.length; i++) if (cs[i] === "\n") { line++; lastNl = i; }
  return new JSONDecodeErr(`${msg}: line ${line} column ${pos - lastNl} (char ${pos})`);
}
const JWS = " \t\n\r";
function pyJsonLoads(text: string): PyJ {
  const cs = [...text];
  if (cs[0] === "\ufeff") throw jde("Unexpected UTF-8 BOM (decode using utf-8-sig)", cs, 0);
  const ws = (i: number): number => { while (i < cs.length && JWS.includes(cs[i])) i++; return i; };
  const at = (i: number): string => (i < cs.length ? cs[i] : "");
  const sub = (i: number, n: number): string => cs.slice(i, i + n).join("");
  class Stop { readonly idx: number; constructor(idx: number) { this.idx = idx; } }
  const ESC: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
  const hex4 = (pos: number): number => {
    const h = sub(pos + 1, 4);
    if (/^[0-9A-Fa-f]{4}$/.test(h)) return parseInt(h, 16);
    throw jde("Invalid \\uXXXX escape", cs, pos);
  };
  function scanString(end: number): [string, number] {
    const begin = end - 1;
    let out = "";
    for (;;) {
      let j = end;
      while (j < cs.length && cs[j] !== '"' && cs[j] !== "\\" && cs[j].codePointAt(0)! >= 0x20) j++;
      if (j >= cs.length) throw jde("Unterminated string starting at", cs, begin);
      out += cs.slice(end, j).join("");
      const term = cs[j];
      end = j + 1;
      if (term === '"') break;
      // 文面と位置は C の _json（json.loads が実際に使う scanstring_unicode）に合わせる。json/decoder.py の py_scanstring とは違う
      if (term !== "\\") throw jde("Invalid control character at", cs, end - 1);
      if (end >= cs.length) throw jde("Unterminated string starting at", cs, begin);
      const esc = cs[end];
      if (esc !== "u") {
        if (!Object.hasOwn(ESC, esc)) throw jde("Invalid \\escape", cs, end - 1);
        out += ESC[esc];
        end += 1;
      } else {
        let uni = hex4(end);
        end += 5;
        if (uni >= 0xd800 && uni <= 0xdbff && end + 6 < cs.length && sub(end, 2) === "\\u") {
          const uni2 = hex4(end + 1);
          if (uni2 >= 0xdc00 && uni2 <= 0xdfff) { uni = 0x10000 + (((uni - 0xd800) << 10) | (uni2 - 0xdc00)); end += 6; }
        }
        out += String.fromCodePoint(uni);
      }
    }
    return [out, end];
  }
  function scanOnce(idx: number): [PyJ, number] {
    if (idx >= cs.length) throw new Stop(idx);
    const c = cs[idx];
    if (c === '"') return scanString(idx + 1);
    if (c === "{") return parseObject(idx + 1);
    if (c === "[") return parseArray(idx + 1);
    if (c === "n" && sub(idx, 4) === "null") return [null, idx + 4];
    if (c === "t" && sub(idx, 4) === "true") return [true, idx + 4];
    if (c === "f" && sub(idx, 5) === "false") return [false, idx + 5];
    const m = /^(-?(?:0|[1-9][0-9]*))(\.[0-9]+)?([eE][-+]?[0-9]+)?/.exec(cs.slice(idx, idx + 4096).join(""));
    if (m) {
      return m[2] || m[3] ? [new PyFloat(Number(m[0])), idx + m[0].length] : [BigInt(m[1]), idx + m[0].length];
    }
    if (c === "N" && sub(idx, 3) === "NaN") return [new PyFloat(NaN), idx + 3];
    if (c === "I" && sub(idx, 8) === "Infinity") return [new PyFloat(Infinity), idx + 8];
    if (c === "-" && sub(idx, 9) === "-Infinity") return [new PyFloat(-Infinity), idx + 9];
    throw new Stop(idx);
  }
  const value = (i: number): [PyJ, number] => {
    try { return scanOnce(i); } catch (e) { if (e instanceof Stop) throw jde("Expecting value", cs, e.idx); throw e; }
  };
  function parseObject(end: number): [PyJ, number] {
    const pairs = new Map<string, PyJ>();
    let nc = at(end);
    if (nc !== '"') {
      if (JWS.includes(nc)) { end = ws(end); nc = at(end); }
      if (nc === "}") return [pairs, end + 1];
      if (nc !== '"') throw jde("Expecting property name enclosed in double quotes", cs, end);
    }
    end += 1;
    for (;;) {
      let key: string;
      [key, end] = scanString(end);
      if (at(end) !== ":") { end = ws(end); if (at(end) !== ":") throw jde("Expecting ':' delimiter", cs, end); }
      end += 1;
      if (end < cs.length && JWS.includes(cs[end])) { end += 1; if (end < cs.length && JWS.includes(cs[end])) end = ws(end + 1); }
      let v: PyJ;
      [v, end] = value(end);
      pairs.set(key, v);
      nc = at(end);
      if (nc && JWS.includes(nc)) { end = ws(end + 1); nc = at(end); }
      end += 1;
      if (nc === "}") break;
      if (nc !== ",") throw jde("Expecting ',' delimiter", cs, end - 1);
      const comma = end - 1;
      end = ws(end);
      nc = at(end);
      end += 1;
      if (nc !== '"') {
        if (nc === "}") throw jde("Illegal trailing comma before end of object", cs, comma);
        throw jde("Expecting property name enclosed in double quotes", cs, end - 1);
      }
    }
    return [pairs, end];
  }
  function parseArray(end: number): [PyJ, number] {
    const vals: PyJ[] = [];
    let nc = at(end);
    if (nc && JWS.includes(nc)) { end = ws(end + 1); nc = at(end); }
    if (nc === "]") return [vals, end + 1];
    for (;;) {
      let v: PyJ;
      [v, end] = value(end);
      vals.push(v);
      nc = at(end);
      if (nc && JWS.includes(nc)) { end = ws(end + 1); nc = at(end); }
      end += 1;
      if (nc === "]") break;
      if (nc !== ",") throw jde("Expecting ',' delimiter", cs, end - 1);
      const comma = end - 1;
      if (end < cs.length && JWS.includes(cs[end])) { end += 1; if (end < cs.length && JWS.includes(cs[end])) end = ws(end + 1); }
      nc = at(end);
      if (nc === "]") throw jde("Illegal trailing comma before end of array", cs, comma);
    }
    return [vals, end];
  }
  const [obj, end0] = value(ws(0));
  const end = ws(end0);
  if (end !== cs.length) throw jde("Extra data", cs, end);
  return obj;
}
/** json.load(open(p, encoding='utf-8')) */
const loadJson = (p: string): PyJ => pyJsonLoads(readText(p));

//   Python の真偽・str()・repr()（JSON から読んだ値だけ）
function pyTruthy(v: PyJ | undefined): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === "bigint") return v !== 0n;
  if (v instanceof PyFloat) return v.v !== 0;
  if (typeof v === "string" || Array.isArray(v)) return v.length > 0;
  if (v instanceof Map) return v.size > 0;
  return true;
}
function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, ex] = x.toExponential().split("e");
  const exp = Number(ex);
  const neg = mant.startsWith("-");
  const digits = mant.replace("-", "").replace(".", "");
  let body: string;
  if (exp >= -4 && exp < 16) {
    if (exp >= 0) {
      const ip = digits.slice(0, exp + 1).padEnd(exp + 1, "0");
      const fp = digits.slice(exp + 1);
      body = `${ip}.${fp || "0"}`;
    } else body = `0.${"0".repeat(-exp - 1)}${digits}`;
  } else {
    body = (digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits) + `e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return (neg ? "-" : "") + body;
}
function pyRepr(v: PyJ | undefined): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof PyFloat) return floatRepr(v.v);
  if (typeof v === "string") return reprStr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + [...v].map(([k, x]) => `${reprStr(k)}: ${pyRepr(x)}`).join(", ") + "}";
}
const pyStr = (v: PyJ | undefined): string => (typeof v === "string" ? v : pyRepr(v));
const typeName = (v: PyJ | undefined): string =>
  v === null || v === undefined ? "NoneType" : typeof v === "boolean" ? "bool" : typeof v === "bigint" ? "int"
    : v instanceof PyFloat ? "float" : typeof v === "string" ? "str" : Array.isArray(v) ? "list" : "dict";
/** d.get(k)。d が dict でなければ Python と同じく止まる（AttributeError） */
function dget(d: PyJ | undefined, k: string): PyJ | undefined {
  if (!(d instanceof Map)) throw new PyError(`AttributeError: '${typeName(d)}' object has no attribute 'get'`);
  return d.get(k);
}
/** set(v)・for x in v。文字列は字ごと、dict は鍵 */
function pyIter(v: PyJ | undefined): PyJ[] {
  if (typeof v === "string") return [...v];
  if (Array.isArray(v)) return v;
  if (v instanceof Map) return [...v.keys()];
  throw new PyError(`TypeError: '${typeName(v)}' object is not iterable`);
}
/** (x or {}).items() */
function pyItems(v: PyJ | undefined): [string, PyJ][] {
  if (!pyTruthy(v)) return [];
  if (!(v instanceof Map)) throw new PyError(`AttributeError: '${typeName(v)}' object has no attribute 'items'`);
  return [...v];
}

// ---- 出力 ----------------------------------------------------------------
const out = (s = ""): void => { process.stdout.write(s + "\n"); };
const err = (s: string): void => { process.stderr.write(s + "\n"); };

// ---- 実行系固有の上乗せ ----------------------------------------------
// 実行系の性質はコードに持たず、platform/*.json から読む。
//   コードに定数で持つと、実行系が増えるたびに検査器を直すことになる。
//   実行系名で分岐してもいけない。値で分岐する (docs/00)。
const PLATFORM_DIR = pyJoin(HERE, "..", "platform");
const ACTIVE_PLATFORM: PyJ[] = [];          // 読み込んだプロファイル

/** platform/<name>.json を読む。名前でもパスでも受ける */
export function loadPlatform(name: string): PyJ {
  const cand = isFile(name) ? name : pyJoin(PLATFORM_DIR, name + ".json");
  return loadJson(cand);
}

/** そのコードが、指定実行系でどう効くかを指摘の末尾に足す */
function targetNote(code: string): string {
  const o: string[] = [];
  for (const h of ACTIVE_PLATFORM) {
    const ingest = dget(h, "ingest");
    const forbids = dget(pyTruthy(ingest) ? ingest : new Map(), "forbids");
    const note = dget(pyTruthy(forbids) ? forbids : new Map(), code);
    if (pyTruthy(note)) {
      const p = dget(h, "platform");
      o.push(` → [${p === undefined ? "?" : pyStr(p)}] ${pyStr(note)}`);
    }
  }
  return o.join("");
}

const ALLOW_PRAGMA = re(`skills-check:${S}*allow${S}+([A-Z_]+)`);

// 名前は英小文字・数字・ハイフン。実行系をまたいで安全な最小公倍数。
const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/u;

// ---- 判定 A: バイナリ ---------------------------------------------------
// ① NUL バイト (0x00) を含む  ② UTF-8 として往復できない
// PNG/JPEG/GIF/MP4/PDF/.pyc/zip はほぼ①で即該当する。
// 人もモデルもレビューできないものは配布しないので FAIL 扱い。
export function binaryReason(path: string): string | null {
  let b: Buffer;
  try { b = readFileSync(path); } catch (e) { return `読めない (${osError(e, path).strerror})`; }
  if (b.includes(0)) return "NUL バイト (0x00) を含む";
  //   Python は decode して encode し直して比べる。UTF-8 は読めれば必ず往復するので、読めるかだけを見る
  const bad = utf8Bad(b);
  if (bad) return `UTF-8 として不正 (offset ${bad.start})`;
  return null;
}

// ---- 判定 B: 個人・特定情報 --------------------------------------------
// 汎用に検出できるものだけを既定に置く。案件名や企業名は
// 一般的な語と区別できないので --deny-file で与える。
const PII_PATTERNS: [string, RegExp][] = [
  // TLD は英字2文字以上を要求する。そうしないと npm の
  // バージョン指定 (playwright@1.56.1) をメールと誤認する
  ["メールアドレス",
    re(`[${WC}.+\\-]+@[A-Za-z][${WC}\\-]*(?:\\.[${WC}\\-]+)*\\.[A-Za-z]{2,}(?!${W})`)],
  ["API キーらしき文字列", re(`(?<!${W})(?:sk|pk|ghp|gho|xox[baprs])[-_][A-Za-z0-9_\\-]{16,}`)],
  ["AWS アクセスキー", re(`(?<!${W})AKIA[0-9A-Z]{16}(?!${W})`)],
  // 既知の鍵形式でなくても、資格情報らしき名前への代入は拾う
  ["資格情報らしき代入",
    // Python の (?i:…) を全体の i で写す（残りの部分に英字は無いので同じ）。node 25 の V8 は (?i:secret|x) が "SECRET" に当たらない
    // （選択肢のある (?i:) の最初の枝が大文字だけの語に効かない）ので、(?i:) は使わない。
    re(`(?:api[_\\-]?key|secret|password|passwd|token)${S}*[:=]${S}*['"][^'"\\n]{8,}['"]`, "giu")],
  ["秘密鍵ヘッダ", re(`-----BEGIN [A-Z ]*PRIVATE KEY-----`)],
  ["日本の電話番号らしき数字", re(`(?<!${W})0${D}{1,4}-${D}{1,4}-${D}{4}(?!${W})`)],
  // 直前が / や英字ならバージョン文字列 (Chrome/140.0.0.0) なので除外する
  ["IPv4 アドレス (プライベート以外)",
    re(`(?<![${WC}/.])(?!0\\.|10\\.|127\\.|169\\.254\\.|172\\.(?:1[6-9]|2${D}|3[01])\\.`
      + `|192\\.168\\.|255\\.)(?:${D}{1,3}\\.){3}${D}{1,3}(?![${WC}.])`)],
];

//   Letters of a writing system nobody meant to use (2026-08-22, pointed out by the owner; looked for by the gate abspath-guard until
//   2026-12-25). The file may say `skills-check: allow ALLOW_SCRIPT` / 使うつもりの無い文字体系の字。2026-12-25 までは門 abspath-guard が書く前に見ていた
const SCRIPTS: [string, RegExp][] = [
  ["キリル文字", /[\u0400-\u04ff]+/gu],
  ["ハングル", /[\uac00-\ud7a3]+/gu],
  ["タイ文字", /[\u0e00-\u0e7f]+/gu],
  ["デーヴァナーガリー", /[\u0900-\u097f]+/gu],
];

// 可搬性の欠陥。**個人情報ではないので PII と混ぜない。**
//   混ぜると、パスの問題を PII として報告することになり、
//   読む側が「何を直せばよいか」を取り違える。
//   規約 docs/00「絶対パスを書かない」に対応する。
const ABS_PATH_PATTERNS: [string, RegExp][] = [
  ["ホームディレクトリの絶対パス",
    re(`/(?:Users|home)/(?!<|\\$|USER(?!${W})|%)[A-Za-z0-9._\\-]+/`)],
  // **`~/` は外した。**（2026-09-02。利用者の指摘）
  //   `~/` は**利用者を名指ししない** —— どの機械でも「その利用者のホーム」に
  //   解決されるので、`/Users/<名前>/` とは性質が違う。
  //   **この行に本物の綴りを書いて、この検査器自身が落ちた**（2026-09-02。手元 CI の1段目）。規則を説明する文が規則を破る形で、族 I-24 の隣にいる。
  //   **実行系が配置ルールを決めているなら、チルダで吸収できる。**
  //   この規則自身が `~/.claude` を「実行系の標準位置」として除外しており、
  //   **その原理は既に受け入れられていた。**線の引き方の問題だった。
  //
  //   **実測（2026-09-02。走査範囲＝`SKILL.md` を持つ4ディレクトリを全数）**
  //     当たっていたのは **2件だけ**。どちらも**規約の説明のために
  //     違反例を載せた箇所**で、`allow ABS_PATH` で通していた。
  //     **正当な用途を止めた実績は 0件。**
  //   **そして「何回効いたか」を答えられない** ——
  //     台帳（195,400行）は3種のどれで止めたかを記録していない。
  //     `abspath-guard` の「13回踏んだ」も内訳が無い。
  //     **数えていないものは、要るかどうかも判定できない。**
  //
  //   **残す2つで足りる** —— `/Users/<誰か>/` と `/home/<誰か>/` は
  //   **特定の人を名指しする**ので、配布先で必ず壊れる。
  //   `~/<何か>` が壊れるのは「その置き場が在るか」であって、
  //   それは**実行時の要求の宣言**（`NO_ENV_CONTRACT` / `runtime.json`）の話である。
  // 他スキルのディレクトリを直接指す記述。単独配布された環境では解決できない
  ["他スキルへのパス参照", re(`\\.claude/skills/[A-Za-z0-9_\\-]+`)],
];

// ---- 判定 C: 衛生 -------------------------------------------------------
const JUNK_NAMES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
const JUNK_DIRS = new Set(["__pycache__", ".git", ".svn", "node_modules", ".venv", ".mypy_cache",
  ".pytest_cache", ".ruff_cache"]);
const JUNK_SUFFIX = new Set([".pyc", ".pyo", ".so", ".dylib", ".class", ".o", ".a", ".zip", ".tar",
  ".gz", ".png", ".jpg", ".jpeg", ".gif", ".pdf", ".mp4", ".sqlite", ".db"]);
const MAX_FILE_KB = 512;          // テキストでも巨大なら分割を促す
const MAX_TOTAL_MB = 5;

export class Finding {
  readonly level: "FAIL" | "WARN"; readonly code: string; readonly path: string; readonly msg: string;
  constructor(level: "FAIL" | "WARN", code: string, path: string, msg: string) {
    this.level = level; this.code = code; this.path = path; this.msg = msg;
  }
  toString(): string {
    const tag = { FAIL: "❌", WARN: "⚠️ " }[this.level];
    const loc = this.path ? ` ${this.path}` : "";
    return `  ${tag} [${this.code}]${loc}\n      ${this.msg}`;
  }
}

export function loadDeny(path: string | null): string[] {
  if (!path) return [];
  const o: string[] = [];
  const text = readText(path);
  //   file を行ごとに回す（行は \n で切れる。splitlines より狭い）
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (let line of lines) {
    line = pyStrip(before(line, "#"));
    if (line) o.push(line);
  }
  return o;
}

//   os.walk（topdown・symlink の dir には降りない・読めない dir は黙って飛ばす）。
//   並びは readdir のまま（Python の scandir と同じ。readdirSync は名前順に並べ替えるので使わない）
type WalkEntry = [string, string[], string[]];
function* pyWalk(top: string): Generator<WalkEntry> {
  const stack: string[] = [top];
  while (stack.length) {
    const cur = stack.pop()!;
    let dir: Dir;
    try { dir = opendirSync(cur); } catch { continue; }
    const dirs: string[] = [], nondirs: string[] = [];
    let ok = true;
    try {
      for (let e = dir.readSync(); e !== null; e = dir.readSync()) {
        let isDir = e.isDirectory();
        if (e.isSymbolicLink()) { try { isDir = statSync(pyJoin(cur, e.name)).isDirectory(); } catch { isDir = false; } }
        (isDir ? dirs : nondirs).push(e.name);
      }
    } catch { ok = false; } finally { try { dir.closeSync(); } catch { /* 閉じられなくても続ける */ } }
    if (!ok) continue;
    yield [cur, dirs, nondirs];
    for (let i = dirs.length - 1; i >= 0; i--) {
      const p = pyJoin(cur, dirs[i]);
      if (!isLink(p)) stack.push(p);
    }
  }
}
const removeFrom = (xs: string[], x: string): void => { const i = xs.indexOf(x); if (i >= 0) xs.splice(i, 1); };
const relpath = (p: string, root: string): string => relative(resolve(root), resolve(p));
const tryRead = (p: string): string | null => {
  try { return readText(p); } catch (e) { if (e instanceof PyError) return null; throw e; }
};

export function checkSkill(rootIn: string, denyWords: string[], siblings: string[] = []): [string, Finding[], string[]] {
  const root = rootIn.replace(/\/+$/, "");
  const name = basename(root);
  let fs: Finding[] = [];
  const files: string[] = [];
  let total = 0;

  for (const [dirpath, dirnames, filenames] of pyWalk(root)) {
    for (const d of [...dirnames]) {
      if (JUNK_DIRS.has(d)) {
        fs.push(new Finding("FAIL", "JUNK_DIR", relpath(pyJoin(dirpath, d), root),
          `${d}/ が含まれている。生成物や履歴はスキルに入れない`));
        removeFrom(dirnames, d);
      }
    }
    for (const fn of filenames) {
      const p = pyJoin(dirpath, fn);
      const rel = relpath(p, root);
      files.push(rel);
      if (fn === "SKILL.md" && dirpath.replace(/\/+$/, "") !== root) {
        fs.push(new Finding("WARN", "NESTED_SKILL", rel,
          "スキルディレクトリの内側に別のスキルがある。所属が曖昧になる"));
      }
      let sz: number;
      try { sz = statSync(p).size; } catch { continue; }
      total += sz;

      if (JUNK_NAMES.has(fn)) {
        fs.push(new Finding("FAIL", "JUNK_FILE", rel, "OS が作る不要ファイル"));
        continue;
      }
      if (JUNK_SUFFIX.has(pyExt(fn).toLowerCase())) {
        fs.push(new Finding("FAIL", "BINARY_EXT", rel,
          "拡張子からバイナリ。人もモデルもレビューできないものは配布しない"
          + targetNote("BINARY")));
        continue;
      }

      // A. バイナリ
      const r = binaryReason(p);
      if (r) {
        fs.push(new Finding("FAIL", "BINARY", rel,
          `${r}。人もモデルもレビューできないものは配布しない`
          + targetNote("BINARY")));
        continue;
      }

      if (sz > MAX_FILE_KB * 1024) {
        fs.push(new Finding("WARN", "LARGE_FILE", rel,
          `${pyFixed(sz / 1024, 0)} KB。${MAX_FILE_KB} KB を超える。分割を検討`));
      }

      // B/C. 中身
      const text = tryRead(p);
      if (text === null) continue;
      const allowed = new Set(findall(ALLOW_PRAGMA, text));
      if (!allowed.has("ABS_PATH")) {
        for (const [label, pat] of ABS_PATH_PATTERNS) {
          const hits = sorted(new Set(findall(pat, text)));
          for (const h of hits.slice(0, 3)) fs.push(new Finding("FAIL", "ABS_PATH", rel, `${label}: ${h}`));
          if (hits.length > 3) {
            fs.push(new Finding("FAIL", "ABS_PATH", rel,
              `${label}: 他 ${hits.length - 3} 件`));
          }
        }
      }
      if (!allowed.has("ALLOW_SCRIPT")) {
        const odd = SCRIPTS.flatMap(([label, pat]) => [...new Set(text.match(pat) ?? [])].map((h) => `${label}: ${h}`));
        for (const h of odd.slice(0, 5)) fs.push(new Finding("FAIL", "FOREIGN_SCRIPT", rel, h));
        if (odd.length > 5) fs.push(new Finding("FAIL", "FOREIGN_SCRIPT", rel, `他 ${odd.length - 5} 件`));
      }
      if (allowed.has("PII")) continue;
      for (const [label, pat] of PII_PATTERNS) {
        const hits = sorted(new Set(findall(pat, text)));
        for (const h of hits.slice(0, 3)) fs.push(new Finding("FAIL", "PII", `${rel}`, `${label}: ${h}`));
        if (hits.length > 3) fs.push(new Finding("FAIL", "PII", rel, `${label}: 他 ${hits.length - 3} 件`));
      }
      const low = text.toLowerCase();
      for (const w of denyWords) {
        const wl = w.toLowerCase();
        if (low.includes(wl)) {
          const n = low.split(wl).length - 1;
          fs.push(new Finding("FAIL", "DENY_WORD", rel, `禁止語「${w}」が ${n} 箇所`));
        }
      }
    }
  }

  // F. 環境依存の記述に適用範囲があるか (WARN のみ)
  //   完全な判定はできない。「複数環境の話が混在しているのに、
  //   環境を区切る見出しが無い」場合だけを拾う。
  const ENV_WORDS: [string, string[]][] = [
    ["macOS系", ["macOS", "iCloud", "Spotlight", "Time Machine", "launchd", "brew"]],
    ["コンテナ系", ["コンテナ", "Docker", "/dev/shm", "--no-sandbox", "Colima"]],
    ["Windows系", ["Windows", "PowerShell", "WSL"]],
  ];
  const SCOPE_HINT = re(`(?<![^\\n])#{2,4}[^\\n]*(?:環境|macOS|Linux|Windows|コンテナ|ローカル|ホスト)`, "u");
  for (const rel of files.filter((f) => f.endsWith(".md"))) {
    const t = tryRead(pyJoin(root, rel));
    if (t === null) continue;
    const fams = ENV_WORDS.filter(([, ws]) => ws.some((w) => t.includes(w))).map(([k]) => k);
    if (fams.length >= 2 && !SCOPE_HINT.test(t)) {
      fs.push(new Finding("WARN", "ENV_SCOPE", rel,
        `${fams.join(" と ")} の記述が混在しているが、`
        + "環境を区切る見出しが無い。適用範囲を明示すること"));
    }
  }

  // G. 実行コードを持つスキルの契約 (docs/05)
  //   外部モジュールに依存しているのに要求を宣言していないと、
  //   配布先で「動かない」としか分からず、自作に走られる。
  const BUILTIN = new Set([
    "fs", "path", "os", "util", "child_process", "crypto", "http", "https", "url", "zlib",
    "events", "stream", "readline", "assert", "buffer", "net", "tls", "dns", "querystring",
    "string_decoder", "timers", "tty", "v8", "vm", "worker_threads", "perf_hooks", "process",
  ]);
  const extMods = new Set<string>();
  const codeFiles: string[] = [];
  for (const rel of files.filter((f) => f.endsWith(".js"))) {
    codeFiles.push(rel);
    const t = tryRead(pyJoin(root, rel));
    if (t === null) continue;
    for (const m of findall(re(`require\\(${S}*['"]([^'"]+)['"]${S}*\\)`), t)) {
      if (m.startsWith(".") || m.startsWith("/")) continue;
      const base = m.split("/")[0];
      if (base.startsWith("node:") || BUILTIN.has(base)) continue;
      extMods.add(base);
    }
  }

  // 環境変数に依存するのに宣言が無い場合も同じ問題になる。
  //   Node の外部モジュールだけを見ていたため、Python で
  //   os.environ を読むスキルが素通りしていた (skill-ops 自身がそうだった)。
  //   未設定で落ちるか、黙って別の場所を見るかは、読む側には分からない
  const envNames = new Set<string>();
  for (const rel of files.filter((f) => f.endsWith(".py") || f.endsWith(".js"))) {
    const t = tryRead(pyJoin(root, rel));
    if (t === null) continue;
    for (const x of findall(re(`environ(?:\\.get)?\\(?${S}*['"]([A-Z][A-Z0-9_]{2,})['"]`), t)) envNames.add(x);
    for (const x of findall(re(`process\\.env\\.([A-Z][A-Z0-9_]{2,})`), t)) envNames.add(x);
    for (const x of findall(re(`process\\.env\\[['"]([A-Z][A-Z0-9_]{2,})['"]\\]`), t)) envNames.add(x);
  }

  const rtPath = pyJoin(root, "runtime.json");
  const hasRuntime = existsSync(rtPath);
  // 言語を決め打ちしない。Python のスキルが永久に警告され続けていた
  const hasPreflight = files.some((f) => basename(f).startsWith("preflight."));
  if (envNames.size) {
    let declared = new Set<PyJ>();
    if (hasRuntime) {
      try {
        const env = dget(loadJson(rtPath), "env");
        declared = new Set(pyIter(pyTruthy(env) ? env : new Map()));
      } catch (e) {
        if (!(e instanceof OSErr || e instanceof JSONDecodeErr || e instanceof UnicodeDecodeErr)) throw e;
        declared = new Set();
      }
    }
    const undeclared = sorted([...envNames].filter((x) => !declared.has(x)));
    if (undeclared.length) {
      fs.push(new Finding("WARN", "NO_ENV_CONTRACT", "runtime.json",
        "環境変数に依存しているが宣言が無い: " + undeclared.join(", ")));
    }
  }
  if (extMods.size && !hasRuntime) {
    fs.push(new Finding("WARN", "NO_RUNTIME_CONTRACT", "",
      `外部モジュール ${sorted(extMods).join(", ")} に依存しているが `
      + "runtime.json が無い。配布先で解決できるとは限らない (docs/05)"));
  }
  //   **「要求が無い」と「宣言していない」は別。**（2026-09-16。②2b-2）
  //     `runtime.json` が**在ること**だけで preflight を求めていた。
  //     ②2b-2 で `skill-ops` が**文書だけ**になり（器 0 本・要求 0 件）、
  //     「何も要求しない」と明示した宣言に対して **preflight を求めた**。
  //     **何も検めない preflight は、検査の形をした空箱である。**
  //     → **中身が空でない宣言**にだけ求める。
  //     **消す道は採らない** —— 無いと `NO_RUNTIME_CONTRACT` 側の意味が
  //     「宣言していない」に化け、**「要求が無い」と言えなくなる。**
  let rtDeclares = false;
  if (hasRuntime) {
    try {
      const rt = loadJson(rtPath);
      //   **欄を名簿で持たない。**（2026-09-16。独立レビューの所見1）
      //     最初 `env` / `modules` / `python` の**3 欄だけ**を見ていた。
      //     **実測: この木の `runtime.json` は既に 7 種の欄を使っている**
      //     （`chromium` / `node` / `node_path` / `revision_file` を見ていなかった）。
      //     **`node` と `chromium` だけを要求するスキルが、黙って preflight を
      //     求められなくなる。** —— **宣言と実装のずれを捕まえる器が、
      //     宣言の欄を名簿で持つ**のは、この器が禁じている当の形である。
      //     → **`_` 始まりの註以外で、値が空でない欄が 1 つでも在るか**を見る。
      //     **判定は今日とまったく同じ**（`runtime.json` 4 本で全数照合。読み手も実測）。
      if (!(rt instanceof Map)) throw new PyError(`AttributeError: '${typeName(rt)}' object has no attribute 'items'`);
      rtDeclares = [...rt].some(([k, v]) => !k.startsWith("_") && pyTruthy(v));
    } catch (e) {
      if (!(e instanceof OSErr || e instanceof JSONDecodeErr || e instanceof UnicodeDecodeErr)) throw e;
      rtDeclares = true;          // 読めないものは「在る」側に倒す
    }
  }
  if (rtDeclares && !hasPreflight) {
    fs.push(new Finding("WARN", "NO_PREFLIGHT", "runtime.json",
      "要求を宣言しているが、検証する preflight が無い。"
      + "宣言だけでは実行されない (docs/05 ⑥)"));
  }
  if (hasRuntime) {
    try {
      const rj = loadJson(rtPath);
      for (const [k, v] of pyItems(dget(rj, "modules"))) {
        if (!pyStr(v).startsWith(">=")) {
          fs.push(new Finding("WARN", "PINNED_VERSION", "runtime.json",
            `${k}: "${pyStr(v)}" が下限指定でない。上を固定すると`
            + "環境更新のたびに動かなくなる (docs/05 ②)"));
        }
      }
    } catch (e) {
      if (!(e instanceof OSErr || e instanceof JSONDecodeErr || e instanceof UnicodeDecodeErr)) throw e;
      fs.push(new Finding("FAIL", "BAD_RUNTIME_JSON", "runtime.json", `読めない: ${e.message}`));
    }
  }

  if (total > MAX_TOTAL_MB * 1024 * 1024) {
    fs.push(new Finding("WARN", "LARGE_SKILL", "",
      `合計 ${pyFixed(total / 1024 / 1024, 1)} MB。${MAX_TOTAL_MB} MB を超える`));
  }

  // D. SKILL.md の整合
  const sp = pyJoin(root, "SKILL.md");
  if (!existsSync(sp)) {
    fs.push(new Finding("FAIL", "NO_SKILL_MD", "", "SKILL.md が無い"));
    return [name, fs, files];
  }
  const sm = readText(sp);
  if (!sm.startsWith("---")) {
    fs.push(new Finding("FAIL", "NO_FRONTMATTER", "SKILL.md", "frontmatter が無い"));
  } else {
    const head = frontHead(sm);
    for (const key of ["name:", "description:"]) {
      if (!re(`(?<![^\\n])${key}`, "u").test(head)) {
        fs.push(new Finding("FAIL", "FRONTMATTER", "SKILL.md", `${key} が無い (必須)`));
      }
    }
    const m = re(`(?<![^\\n])name:${S}*(${NS}+)`, "u").exec(head);
    if (m && m[1] !== name) {
      fs.push(new Finding("FAIL", "NAME_MISMATCH", "SKILL.md",
        `name: ${m[1]} がディレクトリ名 ${name} と一致しない`));
    }
    if (m && !SAFE_NAME.test(m[1])) {
      fs.push(new Finding("FAIL", "NAME_CHARSET", "SKILL.md",
        `name: ${m[1]} は英小文字・数字・ハイフンのみにする`));
    }
  }

  // D2. egress の宣言と実装の突き合わせ
  //   **宣言の不在を「外に出ない」と読まない。** 測っていないことを
  //   0 と読まないのと同じ (docs/00)。書いていなければ FAIL にする。
  fs = fs.concat(checkEgress(root, sm, files));
  // D3. 目標台帳。**宣言と実装の対応が切れたら落とす**
  fs = fs.concat(checkLedger(root, sm, files));

  // SKILL.md が挙げるファイルの実在。逆に実在するのに挙げていないもの。
  // 実際に「存在しないスクリプトを案内」「経路B の中核スクリプトが未記載」が起きた。
  // 拡張子まで書かれているものだけを「ファイル参照」とみなす。
  //   「docs/00 §7」のような章番号での言及は参照ではないので拾わない。
  //   直前が / の場合は他スキルの絶対パスなので除外する。
  //   入れ子のディレクトリも参照として認める。1階層しか見ないと
  //   scripts/adapters/foo.py のような配置が永久に UNLISTED になる
  const referenced = new Set(findall(re(
    `(?<![${WC}/])((?:docs|scripts|templates|platform|schema)`
    + `/(?:[A-Za-z0-9_.\\-]+/)*[A-Za-z0-9_.\\-]+\\.[A-Za-z0-9]+)`), sm));
  //   **兄弟は道つきで受ける。**（2026-09-09。独立レビュー）名前だけだと在り処が分からず、
  //     `dirname(root)/<名前>` と決め打ちして親の違うスキル（`ops/skill-ops` と `plugins/vicara`）で
  //     誤爆した —— 実在する道を指す行が `--all` で DANGLING_REF（FAIL）になる。**名前は突き合わせ用、道は実在確認用。**
  const sibPath = new Map<string, string>();
  for (const x of siblings) { const q = String(x).replace(/\/+$/, ""); sibPath.set(basename(q), q); }
  const others = [...sibPath.keys()].filter((x) => x !== name);

  /** 兄弟 `o` の在り処。道が渡っていなければ、同じ親に在るものとして解く（後方互換）。 */
  const sibRoot = (o: string): string => {
    const q = sibPath.get(o) ?? o;
    return q.includes("/") ? q : pyJoin(dirname(root), o);
  };

  const crossSkillLine = (ref: string): string | null => {
    //   **他スキルの中に実在するか**まで見る。行に兄弟の名前が同居しているだけでは足りない ——
    //   自分のスキルの存在しない道を兄弟の名前と同じ行に置くと、`--all` は WARN（rc=3）に落ちて
    //   通り、単体で当てたときだけ FAIL になっていた（2026-09-08、独立レビューが陽性対照つきで実見）。
    //   CI の 1 段目は `--all` で `ok:[0,3]` なので、**宣言された段はこの型を原理的に赤くできない**
    for (const line of pySplitlines(sm)) {
      if (!line.includes(ref)) continue;
      for (const o of others) {
        if (line.includes(o) && existsSync(pyJoin(sibRoot(o), ref))) return pyStrip(line);
      }
    }
    return null;
  };

  for (const r of sorted(referenced)) {
    if (existsSync(pyJoin(root, r))) continue;
    const line = crossSkillLine(r);
    if (line) {
      // 他スキルのファイルを指している。スキルは1つずつ独立に配られるので、
      // 参照先が存在しない環境で動くことになる
      fs.push(new Finding("WARN", "CROSS_SKILL_REF", "SKILL.md",
        `他スキルの ${r} に依存している。単独配布時に解決できない`));
    } else {
      fs.push(new Finding("FAIL", "DANGLING_REF", "SKILL.md", `${r} を参照しているが存在しない`));
    }
  }

  // E. 実行可能な他スキル依存 / 個人パス —— 必ず壊れるので FAIL
  //   MUST DO FIRST に「他スキルのスクリプトを実行せよ」と書いてあると、
  //   単独配布された環境では毎回失敗する。落ちはしないが
  //   「必須手順を実行できないまま本編に進む」状態になる。
  const must = re(`(?<![^\\n])##${S}*MUST DO FIRST[\\s\\S]*?(?=(?<![^\\n])##${S}|(?![\\s\\S]))`, "u").exec(sm);
  const mustText = must ? must[0] : "";
  for (const o of others) {
    //   `data/` も見る（2026-09-08。正本と生成物が ratchet の data へ移り、SKILL.md から指せてしまっていた）
    //   Python は `re.escape(o)` を組んだ正規表現。字そのものの並びを探すのと同じなので includes で探す
    if (["scripts", "docs", "templates", "data"].some((x) => sm.includes(`${o}/${x}/`))) {
      fs.push(new Finding("FAIL", "CROSS_SKILL_PATH", "SKILL.md",
        `他スキル ${o} の配下を直接パス指定している。`
        + "スキルは独立に配られるため解決できない"));
    } else if (mustText.includes(o)) {
      fs.push(new Finding("FAIL", "CROSS_SKILL_IN_MUST", "SKILL.md",
        `MUST DO FIRST が他スキル ${o} に依存している。`
        + "必須手順は単独で完結させる"));
    }
  }
  // ディレクトリ単位の参照も認める。
  //   依存閉包のモジュール群 (例: scripts/collector/ の20ファイル) を
  //   1つずつ列挙させると、追加・削除のたびに SKILL.md がずれる。
  //   「この配下がまとまりである」と書いてあれば、中身は個別列挙しなくてよい。
  const refDirs = new Set(findall(re(
    `(?<![${WC}/])((?:docs|scripts|templates)/[A-Za-z0-9_.\\-/]*?/)(?=[\`${PY_WS})、。])`), sm));
  const onDisk = new Set(files.filter((f) => ["docs", "scripts", "templates"].includes(f.split("/")[0])));
  for (const f of sorted(onDisk)) {
    const rel = f;
    if (referenced.has(rel)) continue;
    if ([...refDirs].some((d) => rel.startsWith(d))) continue;
    fs.push(new Finding("WARN", "UNLISTED", f, "SKILL.md から参照されていない"));
  }

  return [name, fs, files];
}

/** sm.split('---', 2)[1] */
function frontHead(sm: string): string {
  const a = sm.indexOf("---");
  const b = sm.indexOf("---", a + 3);
  return b < 0 ? sm.slice(a + 3) : sm.slice(a + 3, b);
}

/**
 * SKILL.md を持つディレクトリを深さを問わず探す。
 *
 * 見つけたらその配下へは降りない。入れ子のスキルは checkSkill 側が
 * NESTED_SKILL として報告する。
 */
export function discoverSkills(root: string): string[] {
  const found: string[] = [], linked: string[] = [];
  for (const [dirpath, dirnames, filenames] of pyWalk(root)) {
    const keep: string[] = [];
    for (const d of sorted(dirnames)) {
      if (JUNK_DIRS.has(d)) continue;
      // os.walk はリンクを辿らない。辿るとリンクの循環で止まらなくなる。
      // 黙って対象から外すのではなく、外したことを報告する。
      if (isLink(pyJoin(dirpath, d))) {
        linked.push(pyJoin(dirpath, d));
        continue;
      }
      keep.push(d);
    }
    dirnames.splice(0, dirnames.length, ...keep);
    if (filenames.includes("SKILL.md")) {
      found.push(dirpath);
      dirnames.splice(0, dirnames.length);
    }
  }
  for (const l of linked) out(`（検査対象外）${l} はシンボリックリンク。リンク先の実体を直接検査すること`);
  return found;
}

// ---- egress: 外に出る先の宣言 ------------------------------------------
// 効果がサンドボックスに留まるかどうかが境界 (actions-design §0)。
//   宣言の不在は「外に出ない」ではない。**書かせて、実装と突き合わせる。**
// **`userinfo` を飛ばす。**（2026-09-15。独立レビューが実測）
//   `https?://([A-Za-z0-9._-]+)` は `@` で止まるので、
//   **`https://<予約名>@<本物の宛先>/x` の宛先を、`@` の手前（予約名）と読んでいた。**
//   **`HOST_RE` は前から `userinfo` を見ていない。**新しいのは、
//   **予約名の免除が入ったことで、egress の腕が「黙る」ようになった**こと ——
//   前は予約名が `actual` に入り、**騒がしくても見えて**いた。
//   → **直す場所は免除の側ではなく、取り出しの側。**
//
//   **どの腕にも当たらない形が 1 つ在った**（独立レビューの実測）:
//     `https://<予約名>@<private の IP>/collect` → **rc=3 ／ ❌ 0 件**
//       egress  宛先を予約名と読む → 免除で消える
//       PII     IP が**プライベート**なので「プライベート以外」の条が鳴らない
//     → **予約名を userinfo に置き、宛先を private の IP にすると、器は何も言わない。**
//   **この器の建前は「宣言の不在は『外に出ない』ではない」。内側の宛先でも、宣言していないなら出るべき。**
const HOST_RE = re(`https?://(?:[^/${PY_WS}"'@]*@)?([A-Za-z0-9._\\-]+)`);
const HOST_TEST = new RegExp(HOST_RE.source, "u");

// ★ **RFC 2606 / 6761 の予約名は、宛先として数えない。**（2026-09-15）
//   **本物の宛先には絶対にならない**と標準が決めている名前で、
//   **文書の例や、検査の陰性対照に使うためのもの**である。
//
//   **なぜ窓を直すのか。** 2026-09-15、収集器の陰性対照に書いた予約名が
//   `EGRESS_UNDECLARED_HOST` で ❌ になり、**綴りを組み立てて逃げた**。
//   それは **`宣言は事実であるべき。検査を通すために宣言を曲げない`** と
//   同じ理由で誤りだった —— **曲げる先が宣言から source に移っただけ。**
//   そして**組み立てる形は、実装に使うとこの検査の 2 つの腕をどちらも通り抜ける**
//   （実測。独立レビュー）。**手が木に残ると、次の人が実装でそれをやる。**
//
//   **綴りの名簿とは違う。**「その字が何であるか」を標準が決めているので、**腐らない。**
//   **部分ドメインも予約**（2026-09-15。独立レビューが実物で当てた）——
//     RFC 2606 §3 は `example.com/net/org` を「文書用」として予約しており、
//     **部分ドメインも同じ用途**。`cdn.example.com` を本物と読んでいたため、
//     **対照の側が「検査を避けるために」組み立てを残していた。**
//   **裸の予約名も**（RFC 6761）—— `https://test/x` の形。**倒れる向きは閉じる側**だが、ついでに。
//   **錨（`^…$`）は外さない** —— 外すと `example.com.evil.net` や `evilexample.com` が素通りする
//   （独立レビューが 4 通りで確認。**いまの形はそこを閉じている**）。
const RESERVED_HOSTS = re(
  "^(?:(?:.*\\.)?example\\.(?:com|net|org)"
  + "|(?:.*\\.)?(?:example|invalid|test|localhost))$",
  "iu");

/** literal の宛先のうち、**予約名でないもの**。 */
const realHosts = (body: string): string[] => findall(HOST_RE, body).filter((h) => !RESERVED_HOSTS.test(h));
// 宛先がリテラルでない通信。**宛先が読めないので、宣言の網羅を証明できない。**
//   黙って通すと「検査した」と読まれる
//   **呼び出しの形を要求する。** 名前だけで拾うと、この正規表現そのものが
//   検出されて自分を報告した (2026-08-14)
const OPAQUE_RE = re(
  `requests\\.(?:get|post|put|delete)${S}*\\(`
  + `|urlopen${S}*\\(|(?<!${W})fetch${S}*\\(|(?<!${W})curl${S}+${NS}|(?<!${W})wget${S}+${NS}`
  + `|page\\.goto${S}*\\(|axios${S}*[.(]`, "u");
//   .mts を足した（2026-11-14、P4）。この器そのものが .mts になり、Python 版の一覧のままでは .mts の通信を見逃す
const NET_SUFFIX = new Set([".py", ".js", ".mjs", ".mts", ".sh", ".ts"]);
// 例に出てくる URL は通信ではない。実行されるファイルだけを見る
const DOC_SUFFIX = new Set([".md", ".txt", ".json"]);

/** frontmatter の egress を読む。**未宣言と none を区別する** */
export function declaredEgress(skillMd: string): Set<string> | null {
  if (!skillMd.startsWith("---")) return null;
  const head = frontHead(skillMd);
  const m = re(`(?<![^\\n])egress:[ \\t]*([^\\n]*)`, "u").exec(head);
  if (!m) return null;
  const inline = pyStrip(before(m[1], "#"));
  if (inline) return inline === "none" ? new Set() : new Set([inline]);
  const hosts = new Set<string>();
  // **行番号で辿る。** 一致位置から splitlines すると、先頭が改行直後の
  //   空文字になり、そこで打ち切ってリストを全部読み落とす (2026-08-14)
  const lines = pySplitlines(head);
  const start = lines.findIndex((l) => l.startsWith("egress:")) + 1;
  for (const line of lines.slice(start)) {
    if (!(line.startsWith(" ") || line.startsWith("\t"))) break;
    const h = re(`^${S}*-${S}*([A-Za-z0-9._*\\-]+)`, "u").exec(before(line, "#"));
    if (h) hosts.add(h[1]);
  }
  return hosts;
}

export function checkEgress(root: string, skillMd: string, files: string[]): Finding[] {
  const fs: Finding[] = [];
  const declared = declaredEgress(skillMd);
  const actual = new Set<string>();
  const opaque: string[] = [];
  for (const rel of files) {
    const ext = pyExt(rel);
    if (DOC_SUFFIX.has(ext) || !NET_SUFFIX.has(ext)) continue;
    let txt: string;
    try { txt = readText(pyJoin(root, rel), false); } catch (e) { if (e instanceof OSErr) continue; throw e; }
    for (const line of pySplitlines(txt)) {
      const body = before(line, "#");
      for (const h of realHosts(body)) actual.add(h);
      if (OPAQUE_RE.test(body) && !HOST_TEST.test(body)) opaque.push(rel);
    }
  }
  if (declared === null) {
    fs.push(new Finding("FAIL", "EGRESS_UNDECLARED", "SKILL.md",
      "egress を宣言していない。**書いていないことは"
      + "「外に出ない」ではない。** 出ないなら egress: none"
      + " と書く (実装に現れる宛先: "
      + `${sorted(actual).join(", ") || "無し"})`));
    return fs;
  }
  const undeclared = sorted([...actual].filter((x) => !declared.has(x)));
  if (undeclared.length) {
    fs.push(new Finding("FAIL", "EGRESS_UNDECLARED_HOST", "SKILL.md",
      `宣言に無い宛先が実装にある: ${undeclared.join(", ")}`));
  }
  const unused = sorted([...declared].filter((x) => !actual.has(x)));
  if (unused.length) {
    // 宣言が実態より広い。許可が余分に開く
    fs.push(new Finding("WARN", "EGRESS_STALE", "SKILL.md",
      `宣言にあるが実装に現れない: ${unused.join(", ")}。`
      + "古い宣言は許可を余分に開く"));
  }
  if (opaque.length) {
    const seen = sorted(new Set(opaque));
    fs.push(new Finding("WARN", "EGRESS_UNPROVABLE", seen[0],
      `宛先がリテラルでない通信が ${opaque.length} 箇所 `
      + `(${seen.length} ファイル)。**宣言が網羅しているかを`
      + "機械では確かめられない。** 実行系側で既定 deny に"
      + "しない限り、この宣言は書類にとどまる"));
  }
  return fs;
}

// ---- 目標台帳 ----------------------------------------------------------
// **目標は最初から在る。** 「公開レビューのサイトから対象を見つけ、基本情報と
//   評判を収集する」— これが無ければ逸脱も定義できない。
//   最初は空なのは目標ではなく **達成条件** の方で、事故のたびに増える。
//   だから空でも `goals: []` と宣言させる。省略と「まだ無い」は違う。
type Item = Map<string, string>;
type Ledger = { purpose: string | null; goals: Item[] | null; constraints: Item[] | null };
/** frontmatter の purpose / goals / constraints を読む。
 *  **YAML の読み手に依存しない** (標準だけで動かす — runtime.json) */
export function parseLedger(skillMd: string): Ledger | null {
  if (!skillMd.startsWith("---")) return null;
  const head = frontHead(skillMd);
  const o: Ledger = { purpose: null, goals: null, constraints: null };
  const pm = re(`(?<![^\\n])purpose:[ \\t]*([^\\n]+)`, "u").exec(head);
  if (pm) o.purpose = pyStrip(before(pm[1], "#"));
  for (const key of ["goals", "constraints"] as const) {
    const m = re(`(?<![^\\n])${key}:[ \\t]*([^\\n]*)`, "u").exec(head);
    if (!m) continue;
    const inline = pyStrip(before(m[1], "#"));
    if (inline === "[]") { o[key] = []; continue; }
    const items: Item[] = [];
    let cur: Item | null = null;
    const lines = pySplitlines(head);
    const start = lines.findIndex((l) => l.startsWith(`${key}:`)) + 1;
    for (const line of lines.slice(start)) {
      if (line && !(line.startsWith(" ") || line.startsWith("\t"))) break;
      const body = pyRstrip(before(line, "#"));
      if (!pyStrip(body)) continue;
      const it = re(`^${S}*-${S}*(${W}+):${S}*([^\\n]*)$`, "u").exec(body);
      if (it) {
        cur = new Map([[it[1], pyStrip(it[2])]]);
        items.push(cur);
        continue;
      }
      const kv = re(`^${S}+(${W}+):${S}*([^\\n]*)$`, "u").exec(body);
      if (kv && cur !== null) cur.set(kv[1], pyStrip(kv[2]));
    }
    o[key] = items;
  }
  return o;
}

export function checkLedger(root: string, skillMd: string, files: string[]): Finding[] {
  const fs: Finding[] = [];
  const led = parseLedger(skillMd);
  if (led === null) return fs;
  if (!led.purpose) {
    fs.push(new Finding("FAIL", "NO_PURPOSE", "SKILL.md",
      "purpose が無い。**目標が無ければ逸脱も定義できない。**"
      + "1行で、何のために在るかを書く"));
  }
  if (led.goals === null) {
    fs.push(new Finding("FAIL", "NO_TARGET", "SKILL.md",
      "goals が無い。**空なら goals: [] と明示する。** "
      + "省略と「まだ無い」は区別できない"));
    return fs;
  }
  // **constraints も宣言を強制する。** goals は [] を書かせるのに
  //   constraints は省略できる、では非対称。「省略」と「まだ無い」を
  //   区別できないという自分の規約が、一段下で破れていた（レビュー指摘）
  if (led.constraints === null) {
    fs.push(new Finding("FAIL", "NO_CONSTRAINT", "SKILL.md",
      "constraints が無い。**外から課された制約が無いなら "
      + "constraints: [] と明示する。** 目標由来のものと "
      + "混ぜず、無いことも書く"));
  } else {
    for (const c of led.constraints) {
      const miss = ["what", "source"].filter((k) => !c.get(k));
      if (miss.length) {
        fs.push(new Finding("FAIL", "CONSTRAINT_INCOMPLETE", "SKILL.md",
          `制約 "${c.get("what") || (c.get("source") ?? "None")}" に `
          + `${miss.join(", ")} が無い。**出典の無い制約は、`
          + "あとで誰も緩めてよいか判断できない**"));
      }
    }
  }
  // 検出の名前が実装のどこかに在るか。**宣言と実装の対応が切れたら落とす**
  let src = "";
  for (const rel of files) {
    //   .mts を足した（2026-11-14、P4）。実装が .mts に移ると、宣言した名前が「実装に見つからない」になる
    if ([".py", ".js", ".mjs", ".mts", ".sh", ".ts"].includes(pyExt(rel))) {
      try { src += readText(pyJoin(root, rel), false); } catch (e) { if (!(e instanceof OSErr)) throw e; }
    }
  }
  const purpose = led.purpose || "";
  for (const g of led.goals) {
    const name = g.get("detect");
    if (!name) {
      fs.push(new Finding("FAIL", "TARGET_UNMEASURED", "SKILL.md",
        `目標 "${g.get("clause") ?? "None"}" に detect が無い。`
        + "測る手段の無い目標は達成の主張しか生まない"));
      continue;
    }
    if (!src.includes(name)) {
      fs.push(new Finding("FAIL", "TARGET_UNMEASURED", "SKILL.md",
        `detect: ${name} が実装に見つからない。`
        + "**宣言が実態から外れている**"));
    }
    // **根拠となった観測。** 事実と検査が紐づいていないと、事実だけが
    //   独立に腐る。2026-08-14 に docs/13 が2日間、実測と逆のまま
    //   残った — 検査は正常に動き続けたので誰も気づかなかった
    if (!g.get("basis")) {
      fs.push(new Finding("WARN", "TARGET_NO_BASIS", "SKILL.md",
        `${name} に basis が無い。**どの観測から`
        + "この検査が生まれたかを書く。** 紐づいていないと、"
        + "事実が覆っても検査側から辿れない"));
    }
    if (!g.get("denom")) {
      fs.push(new Finding("FAIL", "TARGET_NO_DENOM", "SKILL.md",
        `${name} に denom が無い。**発火回数だけでは `
        + "0 が読めない** (問題が無いのか検出器が"
        + "動いていないのか)"));
    }
    if ((g.get("records_pass") ?? "None").toLowerCase() !== "true") {
      fs.push(new Finding("WARN", "TARGET_SILENT", "SKILL.md",
        `${name} は通過を記録しない。`
        + "**動いたのか通ったのかを後から区別できない**"));
    }
    const clause = g.get("clause") || "";
    // **purpose が無いときは判定しない。** 空文字に対しては
    //   `!purpose.includes(clause)` が常に真になり、goals の数だけ空振りする。
    //   NO_PURPOSE が別に出るので、ここで重ねる意味も無い（レビュー指摘）
    if (purpose && clause && !purpose.includes(clause)) {
      fs.push(new Finding("WARN", "TARGET_UNTRACED", "SKILL.md",
        `"${clause}" は purpose のどの句でもない。`
        + "**肥大化の兆候** — 分離の候補。判断は人が行う"));
    }
  }
  return fs;
}

// ---- 発火の記録 --------------------------------------------------------
// **検査が働いたことを残す。** print は消える。
//   収集器は収集ログが残っていたので後から数えられたが、こちらは何も
//   残しておらず、台帳の分母を作れなかった（2026-08-15）。
//   「0」が読めるのは分母があるからで、分母は記録が無いと作れない。
//
//   1行1回の検査。**発火しなかったことも書く** — それが分母になる。
let recordSkipped = 0;
/**
 * **置き場は呼び出し側が決める。既定値を持たない。**
 *
 * 収集器に揃えた形（2026-08-15）。あちらは収集器の中に出力先が1つも
 * 書かれておらず、呼び出し側が引数とリダイレクトで決めている。
 * だから cc でも qm でも同じように記録が残る。
 *
 * こちらは環境変数に依存していたため、**cc では黙って何も残らなかった**。
 * 「測っていない」のに ✓ PASS と出るのが、いちばん気づけない形。
 * 既定値を置く案もあったが、それだと知らない場所に書かれる。
 * **置き場が無いなら記録しない。ただし、しなかったことを黙らない。**
 */
export function recordRun(_root: string, name: string, findings: Finding[], dest: string | null = null): string | null {
  dest = dest || process.env.SKILL_OPS_DATA || null;
  if (!dest) {
    recordSkipped += 1;
    return null;
  }
  try {
    mkdirSync(dest, { recursive: true });
    const path = pyJoin(dest, "checks.jsonl");
    const fired = new Map<string, number>();
    for (const f of findings) fired.set(f.code, (fired.get(f.code) ?? 0) + 1);
    //   Python は `'files': len(findings) and None` —— 指摘が 0 件のときだけ 0 が残り、ほかは落ちる。その形のまま
    const parts: string[] = [
      `"ts": ${JSON.stringify(nowIso())}`,
      `"skill": ${JSON.stringify(name)}`,
    ];
    if (findings.length === 0) parts.push(`"files": 0`);
    parts.push(`"fired": {${[...fired].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(", ")}}`);
    // **検査器が持つ code の全体。** これが分母の母集合になる
    parts.push(`"codes": [${sorted(emittedCodes()).map((c) => JSON.stringify(c)).join(", ")}]`);
    appendFileSync(path, `{${parts.join(", ")}}\n`, "utf-8");
    return path;
  } catch (e) {
    if (e instanceof OSErr || (e as NodeJS.ErrnoException).code) return null;            // 記録に失敗しても検査は続ける
    throw e;
  }
}

/** datetime.now(timezone.utc).isoformat() */
function nowIso(): string {
  const d = new Date();
  const s = d.toISOString();
  return d.getUTCMilliseconds() ? `${s.slice(0, 23)}000+00:00` : `${s.slice(0, 19)}+00:00`;
}

/**
 * 記録した検査から、code ごとの発火/分母を出す。
 *
 * **分母は「その検査が走った回数」**であって、会話やスキル起動の
 * 回数ではない。走っていない code の 0 と、走ったが出なかった 0 は違う。
 */
export function showCounts(dest: string | null = null): number {
  dest = dest || process.env.SKILL_OPS_DATA || null;
  if (!dest) {
    err("SKILL_OPS_DATA が無い。記録の置き場が分からない");
    return 1;
  }
  const path = pyJoin(dest, "checks.jsonl");
  if (!isFile(path)) {
    err(`${path} が無い。**検査を一度も記録していない。**\n`
      + "  「発火0」ではなく「測っていない」");
    return 1;
  }
  const runs: PyJ[] = [];
  const text = readText(path);
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (let line of lines) {
    line = pyStrip(line);
    if (line) {
      try { runs.push(pyJsonLoads(line)); } catch (e) { if (!(e instanceof JSONDecodeErr)) throw e; }
    }
  }
  if (!runs.length) {
    err(`${path} が空。**測っていない**`);
    return 1;
  }
  const per = new Map<string, [number, number]>();
  const num = (v: PyJ | undefined): number => {
    if (typeof v === "bigint") return Number(v);
    if (v instanceof PyFloat) return v.v;
    if (typeof v === "boolean") return v ? 1 : 0;
    throw new PyError(`TypeError: unsupported operand type(s) for +=: 'int' and '${typeName(v)}'`);
  };
  for (const r of runs) {
    if (!(r instanceof Map)) throw new PyError(`AttributeError: '${typeName(r)}' object has no attribute 'get'`);
    for (const c of pyIter(r.has("codes") ? r.get("codes") : [])) {
      const k = pyStr(c);
      if (!per.has(k)) per.set(k, [0, 0]);
      per.get(k)![1] += 1;                        // 分母: 走った回数
    }
    for (const [c, n] of pyItems(r.get("fired"))) {
      if (!per.has(c)) per.set(c, [0, 0]);
      per.get(c)![0] += num(n);                   // 発火
    }
  }
  const ts = (r: PyJ): string => {
    if (!(r instanceof Map) || !r.has("ts")) throw new PyError("KeyError: 'ts'");
    const v = r.get("ts")!;
    if (typeof v === "string") return [...v].slice(0, 16).join("");
    if (Array.isArray(v)) return pyRepr(v.slice(0, 16));
    throw new PyError(`TypeError: '${typeName(v)}' object is not subscriptable`);
  };
  out(`  検査の記録 ${runs.length} 回 `
    + `(${ts(runs[0])} 〜 ${ts(runs[runs.length - 1])})`);
  const fired = [...per].filter(([, v]) => v[0]);
  out(`  **発火した code ${fired.length} / 全 ${per.size}**`);
  for (const [c, [f, d]] of fired.sort((a, b) => b[1][0] - a[1][0])) {
    if (d === 0) throw new PyError("ZeroDivisionError: division by zero");
    out(`    ${ljust(c, 24)} ${rjust(Number.isInteger(f) ? String(f) : floatRepr(f), 5)} / ${rjust(String(d), 5)} 回  ${rjust(pyFixed(f / d * 100, 1), 5)}%`);
  }
  const quiet = sorted([...per].filter(([, v]) => !v[0]).map(([c]) => c));
  out(`  一度も発火していない: ${quiet.length} code`);
  out(`    ${quiet.slice(0, 8).join(", ")}` + (quiet.length > 8 ? " …" : ""));
  out("  **発火0は「問題が無い」とは限らない。** 検査が働く場面が"
    + "無かっただけのこともある");
  return 0;
}

// ---- 呼び出しの検査 ----------------------------------------------------
// **CI が渡している引数を、スクリプトが受け付けるか確かめる。**
//   規約と検査器の対応 (--self-check) と同じ発想。宣言と実装がずれる場所を
//   機械で見つける。実際に起きた (2026-08-14): --harness を --platform に
//   改名したとき CI を直し忘れ、argparse の引数エラー (終了コード 2) が
//   「WARN のみ」として通り、**検査器が起動しないまま PR 4件がマージされた**。
//
//   引数の場所をここから探しに行かない。**呼び出し側の場所は引数で受ける。**
//   スキルは単独で配られるので、リポジトリの構造を前提にできない。
//   **道の前置きも拾う。**（2026-09-14）**`scripts/*.py` を全部この skill のものと決め打っていた。**
//     本線の workflow が `plugins/vicara/scripts/check_js_syntax.py` を呼んだ日に、
//     **実在するのに `INVOKE_MISSING`** と言った（呼び出し 4 件のうち 1 件）。
//     **前置きが在れば、それを呼び出し側の木から解く。**無ければ従来どおり `scripts_dir`。
//     （**包みの境界の工事で、この器自身が `plugins/vicara/scripts/` へ移る**。
//      移った後も同じ形で効く —— **前置きで解くので、器の置き場に依らない**）
//   **`node <道>.mts`・`.ts` の呼び出しも数える。**（2026-12-28）数えるのが `.py` だけのままだったので、道具を TypeScript に移した後は
//     当たる呼び出しが 0 件で、何も見ていないのに緑だった。**1 件も見ていなければ `INVOKE_NONE` で赤にする**
const INVOKE_RE = re(`((?:[${WC}.\\-]+/)*)scripts/([a-z_]+)\\.py((?:${S}+[^\\n|;&]+)?)`);
const LONG_OPT = /(--[a-z][a-z0-9-]*)/gu;

/** スクリプトが受け付ける長い形式の引数を --help から拾う */
export function acceptedOptions(scriptPath: string): Set<string> | null {
  const r = spawnSync("python3", [scriptPath, "--help"], { encoding: "utf-8", timeout: 30_000 });
  if (r.error) return null;
  return new Set(findall(LONG_OPT, r.stdout ?? ""));
}

//   `node` の呼び出し 1 つ: 道（引用符は外す）と、その後ろの引数。node 自身の旗（`--test` など）は道の前に在るので入らない
const NODE_CALL = /(?:^|[\s;&|(])node(?:\s+-\S+)*\s+(["']?)([^\s"'|;&]+\.(?:mts|ts|mjs))\1([^\n|;&]*)/gu;
const PASSED_OPT = /(?:^|[\s"'])(--[a-z][a-z0-9-]*)/gu;

/** TypeScript の道具が知っている長い引数: コードに引用符つきで書かれた `--名`（註の行は除く）。
 *  **道具は起こさない** —— `--help` を持たない道具は、起こすと本物の仕事を始める。
 *  ほかの命令へ渡す旗も同じ形で書かれるので、受け付けると読みすぎることは在る */
export function writtenOptions(src: string): Set<string> {
  const code = src.split("\n").filter((l) => !/^\s*(?:\/\/|\/?\*)/u.test(l)).join("\n");
  return new Set([...code.matchAll(/["'`](--[a-z][a-z0-9-]*)(?=["'`=])/gu)].map((m) => m[1]));
}

/** callersDir 配下のファイルが呼んでいるスクリプトの引数を検査する。返すのは 指摘・見た呼び出しの数・道が木の外で見ていない数 */
export function checkInvocations(callersDir: string, scriptsDir: string): [Finding[], number, number] {
  const fs: Finding[] = [];
  let checked = 0, outside = 0;
  const top = dirname(dirname(resolve(callersDir)));
  for (const [cur, , files] of pyWalk(callersDir)) {
    for (const fn of files) {
      const path = pyJoin(cur, fn);
      let txt: string;
      try { txt = readText(path, false); } catch (e) { if (e instanceof OSErr) continue; throw e; }
      for (const m of txt.matchAll(INVOKE_RE)) {
        const [pre, name, argstr] = [m[1] ?? "", m[2], m[3] ?? ""];
        let sp: string;
        if (pre) {
          //   **呼び出し側の木から解く。**`callersDir` は `.github/workflows` の形
          const root = dirname(dirname(resolve(callersDir)));
          sp = pyJoin(root, pre, "scripts", `${name}.py`);
        } else {
          sp = pyJoin(scriptsDir, `${name}.py`);
        }
        if (!isFile(sp)) {
          fs.push(new Finding("FAIL", "INVOKE_MISSING", path,
            `${name}.py を呼んでいるが実在しない`));
          continue;
        }
        const ok = acceptedOptions(sp);
        if (ok === null) continue;
        checked += 1;
        const used = new Set(findall(LONG_OPT, argstr));
        const bad = sorted([...used].filter((x) => !ok.has(x)));
        if (bad.length) {
          fs.push(new Finding("FAIL", "INVOKE_BAD_FLAG", path,
            `${name}.py は ${bad.join(", ")} を`
            + "受け付けない。**引数の誤りは終了コード 2 "
            + "で返るので、2 を通す設定だと検査器が"
            + "起動しないまま合格になる**"));
        }
      }
      //   註の行を除き、`\` で折った行をつないでから読む
      const cmds = txt.split("\n").filter((l) => !/^\s*#/u.test(l)).join("\n").replace(/\\\n\s*/gu, " ");
      //   checkout が `path: <名>` に置いた写しの道は、その名を外して自分の木で読む
      const copies = [...cmds.matchAll(/^\s*path:\s*([\w.-]+)\s*$/gmu)].map((m) => `${m[1]}/`);
      for (const m of cmds.matchAll(NODE_CALL)) {
        const [called, argstr] = [m[2], m[3]];
        if (/^[$/~]/u.test(called)) { outside += 1; continue; }
        const copy = copies.find((c) => called.startsWith(c));
        const sp = [called, ...(copy ? [called.slice(copy.length)] : [])].map((p) => pyJoin(top, p)).find(isFile);
        if (!sp) {
          fs.push(new Finding("FAIL", "INVOKE_MISSING", path, `${called} を呼んでいるが実在しない`));
          continue;
        }
        checked += 1;
        const ok = writtenOptions(readText(sp, false));
        const bad = sorted([...new Set([...argstr.matchAll(PASSED_OPT)].map((x) => x[1]))].filter((x) => !ok.has(x)));
        if (bad.length) {
          fs.push(new Finding("FAIL", "INVOKE_BAD_FLAG", path, `${called} のコードに ${bad.join(", ")} が無い`));
        }
      }
    }
  }
  if (!checked && !fs.length) {
    fs.push(new Finding("FAIL", "INVOKE_NONE", callersDir,
      "見た呼び出しが 0 件。**何も確かめていないので、合格にしない**"));
  }
  return [fs, checked, outside];
}

// ---- 規約と検査器の対応 -------------------------------------------------
// 規約 (docs/00) と、検査器が実際に出す finding code を突き合わせる。
//   対応は保証できない。**検出できるようにする。**
//   スキルとイメージの対応を内容ハッシュで検出するのと同じ考え方 (docs/05)。
//
//   規約にあって code が無い   書いてあるだけで、守られたか誰も見ていない
//   code にあって規約が無い    検査しているのに、なぜ駄目なのかが書かれていない
//   **規約の道は、登録簿から引く。**（2026-09-15。②2b でこの器が ratchet へ移った）
//     もとは `<HERE>/../docs/00_authoring.md` —— **器の隣に規約が在る**前提だった。
//     移った先には `docs/00_authoring.md` が無いので、**そのまま落ちた**（実測 rc=1）。
//     **道を直書きし直さない** —— 2026-09-15 の段6 で
//     「**どの器にも文書のファイル名を書かない**」を閉じたばかりである。
//     → `topology_data` の `docPath('D-AUTH', 根)` で引く。**採番やタイトルを変えるときは
//       `data/claims.json` を 1 行直すだけ。**
async function rulesDoc(): Promise<string | null> {
  //   **`topology_data.mts` を、上へ歩いて探す。**（2026-09-15。②2b で置き場が 2 度動いた）
  //     `<HERE>/topology_data` と決め打ちしていたが、この器は
  //     `ops/skill-ops/scripts` → `plugins/vicara/scripts` → `plugins/vicara/skills/ratchet-tools/scripts`
  //     と**同じ日に 2 度**動いた。**深さを数えるたびに外す**（今日 2 度外した）。
  //     → **決め打たずに探す。**見つからなければ `null`（族 `I-23`: 黙って既定に落ちない）
  let td: string | null = null;
  let d = HERE;
  for (let i = 0; i < 6; i++) {
    const c = pyJoin(d, "scripts", "topology_data.mts");
    if (existsSync(c)) {
      td = c;
      break;
    }
    d = dirname(d);
  }
  if (td === null) return null;
  //   **根は 3 つ上。**（2026-09-15。一度 2 つ上と書いて `plugins/ops/...` になった）
  //     `<repo>/plugins/vicara/scripts` → scripts → ratchet → plugins → **repo**
  //     `topology_data` の註が、まさに同じ誤りを記録している ——
  //     「2026-08-31 に2つ上と書いて `ops/ops/skill-ops/…` になった」。**同じ形で 2 度目。**
  //   **根は数えずに、目印で決める。**（2026-09-15。深さを数えて 2 度外した）
  //     この木の作法: **`ratchet.json` の有無で自分の repo を決める**
  //     （契約試験が、フックにこの形を要求していた）
  let root: string | null = null;
  d = dirname(td);
  for (let i = 0; i < 8; i++) {
    if (["maynae.json", "ratchet.json"].some((n) => existsSync(pyJoin(d, n)))) {
      root = d;
      break;
    }
    const p = dirname(d);
    if (p === d) break;
    d = p;
  }
  if (root === null) return null;
  try {
    const m = await import(pathToFileURL(td).href);
    return m.docPath("D-AUTH", root);
  } catch {
    //   **黙って既定に落とさない。**（族 `I-23`）読めなければ `null` を返し、
    //   呼ぶ側が「規約が読めない」と言う
    return null;
  }
}

// 規約に載せなくてよいもの。運用上の通知であって、書き手が守る規約ではない
const NOT_A_RULE = new Set(["NO_SKILL_MD"]);

/** 検査器が出しうる finding code を、自分のソースから拾う */
export function emittedCodes(path: string | null = null): Set<string> {
  const src = readText(path || SELF);
  return new Set(findall(/new Finding\("(?:FAIL|WARN)",\s*"([A-Z_]+)"/g, src));
}

/** 規約が言及している finding code を拾う。見出し行のバッククォート内 */
export function documentedCodes(path: string | null, rules: string | null): Set<string> | null {
  let txt: string;
  try {
    if (!(path || rules)) {
      //   **`1` を返していた。**（2026-09-15。②2b-1 の直し）
      //     呼ぶ側は `None` しか見ないので、`set - int` で **TypeError**。
      //     **配った先（`ratchet-tools/` だけを取り出した形）で必ず落ちる。**
      //     出口の綴りは `except OSError` と揃える —— **判定は呼ぶ側が1箇所で言う**。
      return null;
    }
    txt = readText((path || rules)!);
  } catch (e) {
    if (e instanceof OSErr) return null;
    throw e;
  }
  const codes = new Set<string>();
  for (const line of pySplitlines(txt)) {
    if (line.startsWith("#") || pyLstrip(line).startsWith("-")) {
      for (const c of findall(/`([A-Z][A-Z_]{2,})`/gu, line)) codes.add(c);
    }
  }
  return codes;
}

export async function selfCheck(): Promise<number> {
  const RULES_DOC = await rulesDoc();
  const emitted = emittedCodes();
  const documented = documentedCodes(null, RULES_DOC);
  if (documented === null) {
    //   **「道が引けない」と「道は在るが読めない」を分ける。**（2026-09-15）
    //     配った先では前者になる。`RULES_DOC` が `null` なので、
    //     そのまま刷ると **`規約が読めない: None`** と出て、原因が読めない。
    if (!RULES_DOC) out("FAIL  規約の道が引けない（`data/claims.json` の `D-AUTH`）");
    else out(`FAIL  規約が読めない: ${RULES_DOC}`);
    return 1;
  }
  const missing = sorted([...emitted].filter((c) => !documented.has(c) && !NOT_A_RULE.has(c)));   // 検査しているが規約に無い
  const orphan = sorted([...documented].filter((c) => !emitted.has(c)));                            // 規約にあるが検査していない
  out(`規約 ${RULES_DOC}`);
  out(`  検査器が出す code ${emitted.size} / 規約が挙げる code ${documented.size}`);
  for (const c of orphan) out(`  FAIL  ${ljust(c, 22)} 規約にあるが、検査器は出さない — 守られたか誰も見ていない`);
  for (const c of missing) out(`  FAIL  ${ljust(c, 22)} 検査しているが、規約に理由が書かれていない`);
  if (!orphan.length && !missing.length) {
    out("  ✓ 規約と検査器は一致している");
    return 0;
  }
  return 1;
}

/**
 * 重さを畳む。**`Math.max` は使えない。**（2026-08-22 に踏んだ）
 *
 * 重さは `1=FAIL / 2=WARN / 0=合格` で、**数の大小と重さの向きが逆**である。
 * `max(worst, …)` だと WARN を先に見た時点で `worst=2` になり、そのあと
 * FAIL が来ても `max(2, 1) = 2`。**rc=3（WARN のみ）で CI を素通りする。**
 *
 * 実際に `収集器（WARN）→ skill-ops（FAIL）` の並びで起きた。
 * **FAIL を1件抱えたまま rc=3 を返していた。**
 *
 * **関数に切り出してあるのは、試験が実物を呼べるようにするため**である。
 * 見本のスキルで WARN を作るのが難しく、**試験が噛まなかった**（同日）。
 */
export function fold(worst: number, hasFail: boolean, hasWarn: boolean): number {
  if (worst === 1 || hasFail) return 1;
  if (worst === 2 || hasWarn) return 2;
  return 0;
}

// ---- 引数（Python の argparse と同じ読み方） ----------------------------
//   頭だけの指定（--plat）・`--opt=値`・`--` の後は全部位置引数・位置引数は最初のひと続きだけを取り、後のものは「unrecognized」。
//   誤りは使い方を stderr に出して rc 2。-h は help を出して rc 0
const USAGE = `usage: check_skill.mts [-h] [--all] [--platform NAME] [--record DIR]
                       [--counts] [--check-invocations DIR] [--self-check]
                       [--deny-file DENY_FILE] [--clean]
                       [paths ...]`;
const HELP = `${USAGE}

positional arguments:
  paths

options:
  -h, --help            show this help message and exit
  --all                 パスを skills root として、SKILL.md を持つディレクトリを深さを問わず全て検査
  --platform NAME       platform/<NAME>.json を読み、その取り込み先固有の影響を上乗せする
  --record DIR          検査の記録を残す先。**既定値は無い** (収集器と同じく、置き場は呼び出し側が決める)
  --counts              記録した検査から、finding code ごとの発火/分母を出す
  --check-invocations DIR
                        そのディレクトリ配下が呼んでいる道具（node の .mts・.ts・.mjs と scripts/*.py）の長い引数を検査する (CI のワークフローなど)
  --self-check          規約 (docs/00) と検査器の finding code の対応を検査する
  --deny-file DENY_FILE
                        禁止語リスト (1行1語、# でコメント)
  --clean               __pycache__ 等の生成物を削除してから検査する`;

type Args = { paths: string[]; all: boolean; platform: string[]; record: string | null; counts: boolean;
  check_invocations: string | null; self_check: boolean; deny_file: string | null; clean: boolean };
class ArgError extends Error {}
class HelpExit extends Error {}
const OPTS: [string, "help" | "flag" | "value"][] = [
  ["-h", "help"], ["--help", "help"], ["--all", "flag"], ["--platform", "value"], ["--record", "value"], ["--counts", "flag"],
  ["--check-invocations", "value"], ["--self-check", "flag"], ["--deny-file", "value"], ["--clean", "flag"],
];
const OPT_KIND = new Map(OPTS);
const actionName = (o: string): string => (o === "-h" || o === "--help" ? "-h/--help" : o);
type Tup = [string | null, string | null, string | null];   // [option, sep, explicit]

function parseOptional(arg: string): Tup[] | null {
  if (!arg || arg[0] !== "-") return null;
  if (OPT_KIND.has(arg)) return [[arg, null, null]];
  if (cpLen(arg) === 1) return null;
  const eq = arg.indexOf("=");
  if (eq >= 0 && OPT_KIND.has(arg.slice(0, eq))) return [[arg.slice(0, eq), "=", arg.slice(eq + 1)]];
  const tuples: Tup[] = [];
  if (arg[1] === "-") {
    const prefix = eq >= 0 ? arg.slice(0, eq) : arg;
    const [sep, explicit] = eq >= 0 ? ["=", arg.slice(eq + 1)] : [null, null];
    for (const [o] of OPTS) if (o.startsWith(prefix)) tuples.push([o, sep, explicit]);
  } else {
    const short = arg.slice(0, 2), rest = arg.slice(2);
    for (const [o] of OPTS) {
      if (o === short) tuples.push([o, "", rest]);
      else if (o.startsWith(arg)) tuples.push([o, null, null]);
    }
  }
  if (tuples.length) return tuples;
  if (re(`^-\\.?${D}`, "u").test(arg)) return null;
  if (arg.includes(" ")) return null;
  return [[null, null, null]];
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { paths: [], all: false, platform: [], record: null, counts: false, check_invocations: null,
    self_check: false, deny_file: null, clean: false };
  const pat: string[] = [];
  const optAt = new Map<number, Tup[]>();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--") { pat.push("-"); for (let k = i + 1; k < argv.length; k++) pat.push("A"); break; }
    const t = parseOptional(argv[i]);
    if (t === null) pat.push("A");
    else { optAt.set(i, t); pat.push("O"); }
  }
  const extras: string[] = [];
  let pathsLeft = true;
  const consumePositionals = (start: number): number => {
    if (!pathsLeft) return start;
    let n = 0;
    while (start + n < pat.length && (pat[start + n] === "A" || pat[start + n] === "-")) n++;
    if (n === 0 && start < pat.length && pat[start] === "O") return start;
    const args = argv.slice(start, start + n);
    if (pat.slice(start, start + n).includes("-")) args.splice(args.indexOf("--"), 1);
    a.paths = args;
    pathsLeft = false;
    return start + n;
  };
  const take = (o: string, v: string | null): void => {
    const kind = OPT_KIND.get(o)!;
    if (kind === "help") throw new HelpExit();
    if (kind === "flag") {
      if (o === "--all") a.all = true;
      else if (o === "--counts") a.counts = true;
      else if (o === "--self-check") a.self_check = true;
      else a.clean = true;
      return;
    }
    if (o === "--platform") a.platform.push(v!);
    else if (o === "--record") a.record = v;
    else if (o === "--check-invocations") a.check_invocations = v;
    else a.deny_file = v;
  };
  const consumeOptional = (start: number): number => {
    const tuples = optAt.get(start)!;
    if (tuples.length > 1) throw new ArgError(`ambiguous option: ${argv[start]} could match ${tuples.map((t) => t[0]).join(", ")}`);
    let [o, sep, explicit] = tuples[0];
    const acts: [string, string | null][] = [];
    let stop: number;
    for (;;) {
      if (o === null) { extras.push(argv[start]); return start + 1; }
      const kind = OPT_KIND.get(o)!;
      if (explicit !== null) {
        const argCount = kind === "value" ? 1 : 0;
        if (argCount === 0 && o[1] !== "-" && explicit !== "") {
          if (sep || explicit[0] === "-") throw new ArgError(`argument ${actionName(o)}: ignored explicit argument ${reprStr(explicit)}`);
          acts.push([o, null]);
          const next = "-" + explicit[0];
          if (OPT_KIND.has(next)) {
            o = next;
            explicit = explicit.slice(1);
            if (!explicit) { sep = null; explicit = null; } else if (explicit[0] === "=") { sep = "="; explicit = explicit.slice(1); } else sep = "";
          } else { extras.push("-" + explicit); stop = start + 1; break; }
        } else if (argCount === 1) { acts.push([o, explicit]); stop = start + 1; break; }
        else throw new ArgError(`argument ${actionName(o)}: ignored explicit argument ${reprStr(explicit)}`);
      } else {
        if (kind === "value") {
          if (pat[start + 1] !== "A") throw new ArgError(`argument ${actionName(o)}: expected one argument`);
          acts.push([o, argv[start + 1]]);
          stop = start + 2;
        } else { acts.push([o, null]); stop = start + 1; }
        break;
      }
    }
    for (const [x, v] of acts) take(x, v);
    return stop;
  };
  let start = 0;
  const maxOpt = optAt.size ? Math.max(...optAt.keys()) : -1;
  while (start <= maxOpt) {
    let next = start;
    while (next <= maxOpt && !optAt.has(next)) next++;
    if (start !== next) {
      const end = consumePositionals(start);
      if (end > start) { start = end; continue; }
      start = end;
    }
    if (!optAt.has(start)) {
      extras.push(...argv.slice(start, next));
      start = next;
    }
    start = consumeOptional(start);
  }
  const stopIdx = consumePositionals(start);
  extras.push(...argv.slice(stopIdx));
  if (extras.length) throw new ArgError(`unrecognized arguments: ${extras.join(" ")}`);
  return a;
}

export async function main(argv: string[]): Promise<number> {
  let a: Args;
  try { a = parseArgs(argv); } catch (e) {
    if (e instanceof HelpExit) { out(HELP); return 0; }
    if (e instanceof ArgError) { process.stderr.write(`${USAGE}\ncheck_skill.mts: error: ${e.message}\n`); return 2; }
    throw e;
  }

  for (const name of a.platform) {
    try {
      ACTIVE_PLATFORM.push(loadPlatform(name));
    } catch (e) {
      if (!(e instanceof OSErr || e instanceof JSONDecodeErr || e instanceof UnicodeDecodeErr)) throw e;
      err(`platform プロファイルを読めない: ${name} (${e.message})`);
      //   **Python では main() の戻り値が捨てられ、ここは rc 0 で抜けていた。** 振る舞いを変えないので 0 のまま
      return 0;
    }
  }
  if (a.counts) return showCounts(a.record);
  if (a.check_invocations) {
    const [fs, n, outside] = checkInvocations(a.check_invocations, HERE);
    for (const f of fs) out(String(f));
    out(`  呼び出し ${n} 件を検査` +
      (fs.length ? "" : " — 長い引数はどれも道具が知っている") +
      (outside ? `（道が木の外の ${outside} 件は見ていない）` : ""));
    // **終了コードを捨てない。** Python では main() の戻り値が捨てられていた。
    //   CI の終了コードを直している最中に、同じ型を踏んだ (2026-08-14)
    return fs.length ? 1 : 0;
  }
  if (a.self_check) return selfCheck();
  if (!a.paths.length) {
    // **0本見た0を黙らない。**（2026-09-05。codereview の実測 2026-09-04）
    //   引数なしだと `for p in a.paths` が回らず、**0本検査して rc=0・出力は空**だった。
    //   skill は「check_skill rc=0 → 大丈夫」を2度、何も測っていない0を根拠に言った
    //   （族 I-23「0件が2通りに読める」／N-65）。→ 道が無ければ言って、引数の誤り（2）で終わる
    out("0本見た（道を渡していない。`--all <root>` か SKILL の道を）");
    return 2;
  }

  const deny = loadDeny(a.deny_file);
  const targets: string[] = [];
  for (const p of a.paths) {
    if (a.all) targets.push(...discoverSkills(p));
    else targets.push(p);
  }
  if (a.all && !targets.length) {
    out("SKILL.md を持つディレクトリが見つからない");
    return 1;
  }

  if (a.clean) {
    let n = 0;
    for (const t of targets) {
      for (const [dirpath, dirnames, filenames] of pyWalk(t)) {
        for (const d of [...dirnames]) {
          if (JUNK_DIRS.has(d) && d !== ".git") {      // .git は消さない
            const p = pyJoin(dirpath, d);
            //   shutil.rmtree(ignore_errors=True) は symlink を消さない（誤りとして黙って飛ばす）
            if (!isLink(p)) { try { rmSync(p, { recursive: true, force: true }); } catch { /* ignore_errors */ } }
            removeFrom(dirnames, d); n += 1;
          }
        }
        for (const fn of filenames) {
          if (JUNK_NAMES.has(fn)) { unlinkSync(pyJoin(dirpath, fn)); n += 1; }
        }
      }
    }
    out(`--clean: ${n} 件の生成物を削除した`);
  }

  const sibs = targets.map((x) => x.replace(/\/+$/, ""));      // **道つきで渡す**（名前は checkSkill が basename で取る）
  let worst = 0;
  const seen = new Map<string, string[]>();
  for (const t of targets) {
    const [name, fs, files] = checkSkill(t, deny, sibs);
    if (!seen.has(name)) seen.set(name, []);
    seen.get(name)!.push(t);
    const fails = fs.filter((f) => f.level === "FAIL");
    const warns = fs.filter((f) => f.level === "WARN");
    const mark = fails.length ? "❌ FAIL" : (warns.length ? "⚠️  WARN" : "✓ PASS");
    out(`\n${mark}  ${name}  (${files.length} ファイル)`);
    for (const f of [...fails, ...warns]) out(String(f));
    worst = fold(worst, fails.length > 0, warns.length > 0);
    // **発火しなかったことも書く。** それが分母になる
    recordRun(t, name, fs, a.record);
  }

  if (recordSkipped) {
    // **黙って測らないのをやめる。** 分母が作れないことを言う
    out(`\n  [注意] 検査の記録を残していない（${recordSkipped} 件）。`
      + "--record か SKILL_OPS_DATA で置き場を指定すると、"
      + "台帳の分母が作れる");
  }

  // 名前空間は階層と無関係にフラット。深さが違っても同名なら衝突する
  for (const name of sorted(seen.keys())) {
    const dirs = seen.get(name)!;
    if (dirs.length > 1) {
      out(`\n❌ FAIL  [NAME_DUPLICATE] ${name}`);
      out("      " + dirs.join(", "));
      out("      名前空間は階層と無関係にフラット。同名のスキルは共存できない");
      worst = 1;
    }
  }
  out();
  // **WARN は 3。2 を使わない。** argparse は引数の誤りで 2 を返すので、
  //   2 を「WARN のみ」にしていると、**検査器が起動すらしていない状態が
  //   合格として通る。** 実際に起きた (2026-08-14): CI が改名前の
  //   --harness を渡し続け、7174459 以降 PR 4件が検査されずにマージされた
  return worst === 1 ? 1 : (worst === 2 ? 3 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then((rc) => { process.exitCode = rc; }, (e) => {
    //   Python の traceback と同じく、止まった所までの出力を残して rc 1
    process.stderr.write(`${e instanceof Error ? e.stack : String(e)}\n`);
    process.exitCode = 1;
  });
}
