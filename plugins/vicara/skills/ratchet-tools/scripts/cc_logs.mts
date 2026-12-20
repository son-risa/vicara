// Survey and take out what Claude Code records, place by place (P4, 2026-11-14: rewritten from cc_logs.py as is).
// Claude Code が残す記録を、場所ごとに調べて取り出す。（P4、2026-11-14: cc_logs.py をそのまま書き直した）
//
// **まず「何がどこにあるか」を測る。** 抽出器を先に書くと、見ていない場所を
// 「無い」ことにしてしまう。実際 `adapters/claude_code.py` は
// `~/.claude.json` の skillUsage だけを見ており、239MB あるトランスクリプトに
// 触れていなかった（2026-08-15）。
//
//   node cc_logs.mts survey                 どこに何があるか
//   node cc_logs.mts fields <場所>          その場所の欄と出現率
//   node cc_logs.mts extract <場所> [--json] 取り出す
//   node cc_logs.mts skills                 スキルの使用に関わるものだけ
//
// **個人情報を出さない。** メールアドレスらしき文字列を含む値は伏せる。
// 集計に値そのものは要らない（docs/00「集計結果に生値を残さない」）。
//
// 発見者: 利用者（依頼） —— 2026-08-15T07:03「全部込みの汎用スクリプトを別途作って欲しいです」→ **1分後**。事故ではない
//
// **Python との違い**（cc_logs.py と同じ入力で stdout・stderr・rc を突き合わせた。違うのは次だけ）:
//   - 引数の使い方と help の文は cc_logs.mts と名乗る（折り返しは端末の幅 80 のときの Python と同じ形で固定）。
//   - 例外で止まる所（記録の行が JSON の文字列で、伏せた後に JSON として読めない 等）は、Python の traceback の
//     最後の 1 行と同じ文を stderr に出して rc 1。stdout は止まる所まで同じ。
//   - JSON は Python の json と同じ読み方・書き方（NaN・Infinity を受ける、整数と小数を分ける、dict の順を保つ、
//     誤りの文面も同じ）の写しで扱う。この写しは adapters/ の 2 本も import する。
//   - 並びは Python の os.walk・glob と同じく OS の readdir の順（node の readdirSync は名前順に並べ替えるので使わない）。
//
//   2026-11-14: the helpers below (JSON, repr, argparse) are copies of what Python does, as far as these tools use it.
//   2026-11-14: 下の部品（JSON・repr・argparse）は、この器が使う範囲で Python の振る舞いを写したもの。
import { lstatSync, opendirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { constants as osConstants, userInfo } from "node:os";
import { fileURLToPath } from "node:url";

// ---- Python の文字の扱い ------------------------------------------------
//   Python の \s（str.isspace）の字 / Python's whitespace
export const PY_WS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
export const S = `[${PY_WS}]`;
//   Python の \w（str.isalnum か _） / Python's \w
export const W = "[\\p{L}\\p{N}_]";
const STRIP = new RegExp(`^${S}+|${S}+$`, "gu");
export const pyStrip = (s: string): string => s.replace(STRIP, "");
export const cpLen = (s: string): number => [...s].length;
export const cpSlice = (s: string, a: number, b?: number): string => [...s].slice(a, b).join("");
export const ljust = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - cpLen(s)));
export const rjust = (s: string, n: number): string => " ".repeat(Math.max(0, n - cpLen(s))) + s;
/** Python と同じく code point で比べる（JS の < は UTF-16 の単位で比べる） */
export function cmpCp(a: string, b: string): number {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i].codePointAt(0)!, q = y[i].codePointAt(0)!;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}
export const sortedStr = (xs: Iterable<string>): string[] => [...xs].sort(cmpCp);
/** os.path.join（正規化しない） */
export function pyJoin(...ps: string[]): string {
  let out = ps[0];
  for (const b of ps.slice(1)) out = b.startsWith("/") ? b : !out || out.endsWith("/") ? out + b : out + "/" + b;
  return out;
}
export const pyBasename = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
export const pyDirname = (p: string): string => {
  const i = p.lastIndexOf("/") + 1;
  const h = p.slice(0, i);
  return h && h !== "/".repeat(h.length) ? h.replace(/\/+$/, "") : h;
};
/** os.path.expanduser('~')。HOME が在ればそれ（末尾の / を落とす）、無ければ passwd */
export function expanduser(): string {
  const h = process.env.HOME;
  if (h === undefined) return userInfo().homedir;
  return h.replace(/\/+$/, "") || "/";
}
export const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };
export const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
export const exists = (p: string): boolean => { try { statSync(p); return true; } catch { return false; } };
export const isLink = (p: string): boolean => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

/** os.scandir の順（readdir の順）。node の readdirSync は名前順に並べ替えるので opendir で読む */
export function listdirRaw(dir: string): string[] {
  const d = opendirSync(dir);
  const names: string[] = [];
  try { for (let e = d.readSync(); e; e = d.readSync()) names.push(e.name); } finally { d.closeSync(); }
  return names;
}
/** os.walk(top)（topdown・followlinks=False・onerror=None） */
export function* walk(top: string): Generator<[string, string[], string[]]> {
  let names: string[];
  try { names = listdirRaw(top); } catch { return; }
  const dirs: string[] = [], nondirs: string[] = [];
  for (const n of names) (isDir(pyJoin(top, n)) ? dirs : nondirs).push(n);
  yield [top, dirs, nondirs];
  for (const d of dirs) {
    const p = pyJoin(top, d);
    if (!isLink(p)) yield* walk(p);
  }
}

//   Python の str の repr() / Python's repr() of a str
const UNPRINTABLE = /[\p{C}\p{Z}]/u;
export function reprStr(s: string): string {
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
export function pyFixed(x: number, d: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const s = x.toFixed(Math.min(100, d + 60));
  const dot = s.indexOf(".");
  if (/^50*$/.test(s.slice(dot + 1 + d))) {
    const kept = d ? s.slice(0, dot + 1 + d) : s.slice(0, dot);
    if (Number(kept[kept.length - 1]) % 2 === 0) return kept;
  }
  return x.toFixed(d);
}
/** 整数の部分に 3 桁ごとの , を入れる（f'{x:,}'） */
export const commas = (s: string): string => s.replace(/^(-?)(\d+)/, (_m, sg: string, d: string) => sg + d.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
/** round(x)（偶数へ丸める）。int を返す */
export function pyRound(x: number): bigint {
  if (Number.isNaN(x)) throw new PyError("ValueError", "cannot convert float NaN to integer");
  if (!Number.isFinite(x)) throw new PyError("OverflowError", "cannot convert float infinity to integer");
  const f = Math.floor(x), r = x - f;
  return BigInt(r > 0.5 ? f + 1 : r < 0.5 ? f : f % 2 === 0 ? f : f + 1);
}

// ---- Python の誤り -------------------------------------------------------
//   type は traceback の最後の行の頭（例: AttributeError）。message は str(e)
export class PyError extends Error {
  readonly type: string;
  constructor(type: string, message: string) { super(message); this.type = type; }
}
const STRERROR: Record<string, [string, string]> = {
  ENOENT: ["FileNotFoundError", "No such file or directory"], EACCES: ["PermissionError", "Permission denied"],
  EISDIR: ["IsADirectoryError", "Is a directory"], ENOTDIR: ["NotADirectoryError", "Not a directory"],
  ELOOP: ["OSError", "Too many levels of symbolic links"], ENAMETOOLONG: ["OSError", "File name too long"],
  EPERM: ["PermissionError", "Operation not permitted"],
};
/** 読めない／書けない file（OSError）。str は Python の str(e) */
export class OSErr extends PyError {
  constructor(e: unknown, path: string) {
    const code = (e as NodeJS.ErrnoException).code ?? "";
    const no = (osConstants.errno as Record<string, number>)[code] ?? Math.abs((e as NodeJS.ErrnoException).errno ?? 0);
    const [type, strerror] = STRERROR[code] ?? ["OSError", code];
    super(type, `[Errno ${no}] ${strerror}: ${reprStr(path)}`);
  }
}
//   UTF-8 として読めない最初の所。Python の utf-8 の decoder と同じ区切り（start・end・理由）
type Bad = { start: number; end: number; reason: string };
export function utf8Bad(b: Uint8Array): Bad | null {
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
export class UnicodeDecodeErr extends PyError {
  constructor(b: Uint8Array, bad: Bad) {
    super("UnicodeDecodeError", bad.end - bad.start === 1
      ? `'utf-8' codec can't decode byte 0x${b[bad.start].toString(16).padStart(2, "0")} in position ${bad.start}: ${bad.reason}`
      : `'utf-8' codec can't decode bytes in position ${bad.start}-${bad.end - 1}: ${bad.reason}`);
  }
}
const KEEP_BOM = new TextDecoder("utf-8", { ignoreBOM: true });
/** open(p, encoding='utf-8').read()。改行は Python の text mode と同じく \n に揃える。strict でなければ errors='replace' */
export function readText(p: string, strict = true): string {
  let b: Buffer;
  try { b = readFileSync(p); } catch (e) { throw new OSErr(e, p); }
  if (strict) { const bad = utf8Bad(b); if (bad) throw new UnicodeDecodeErr(b, bad); }
  return KEEP_BOM.decode(b).replace(/\r\n?/g, "\n");
}

// ---- Python の json と同じ読み方・書き方 --------------------------------
//   整数は bigint、小数は PyFloat、dict は Map（順を保つ。JS の object は整数のような鍵を先に並べ替える）
export class PyFloat { readonly v: number; constructor(v: number) { this.v = v; } }
export type PyJ = null | boolean | bigint | PyFloat | string | PyJ[] | Map<string, PyJ>;
export class JSONDecodeErr extends PyError {}
function jde(msg: string, cs: string[], pos: number): JSONDecodeErr {
  let line = 1, lastNl = -1;
  for (let i = 0; i < pos && i < cs.length; i++) if (cs[i] === "\n") { line++; lastNl = i; }
  return new JSONDecodeErr("json.decoder.JSONDecodeError", `${msg}: line ${line} column ${pos - lastNl} (char ${pos})`);
}
const JWS = " \t\n\r";
/** json.loads（C の _json と同じ文面と位置） */
export function loads(text: string): PyJ {
  const cs = [...text];
  if (cs[0] === "﻿") throw jde("Unexpected UTF-8 BOM (decode using utf-8-sig)", cs, 0);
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
      if (JWS.includes(nc) && nc) { end = ws(end); nc = at(end); }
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
export const loadJson = (p: string): PyJ => loads(readText(p));

export function floatRepr(x: number): string {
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
//   json.dumps の文字列（ensure_ascii=False）。" \ と制御文字だけを逃がす
const jstr = (s: string): string => '"' + s.replace(/["\\\x00-\x1f]/g, (c) => (
  { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f" } as Record<string, string>)[c]
  ?? "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + '"';
/** json.dumps(v, ensure_ascii=False[, indent=N])。区切りは Python の既定（indent 無しは ", " と ": "） */
export function dumps(v: PyJ, indent: number | null = null, level = 0): string {
  if (v === null) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof PyFloat) return Number.isNaN(v.v) ? "NaN" : !Number.isFinite(v.v) ? (v.v > 0 ? "Infinity" : "-Infinity") : floatRepr(v.v);
  if (typeof v === "string") return jstr(v);
  const items = Array.isArray(v) ? v.map((x) => dumps(x, indent, level + 1))
    : [...v].map(([k, x]) => `${jstr(k)}: ${dumps(x, indent, level + 1)}`);
  const [o, c] = Array.isArray(v) ? ["[", "]"] : ["{", "}"];
  if (!items.length) return o + c;
  if (indent === null) return o + items.join(", ") + c;
  const pad = "\n" + " ".repeat(indent * (level + 1));
  return o + pad + items.join("," + pad) + "\n" + " ".repeat(indent * level) + c;
}

//   Python の真偽・str()・repr()・型の名前（JSON から読んだ値だけ）
export function pyTruthy(v: PyJ | undefined): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === "bigint") return v !== 0n;
  if (v instanceof PyFloat) return v.v !== 0;
  if (typeof v === "string" || Array.isArray(v)) return v.length > 0;
  if (v instanceof Map) return v.size > 0;
  return true;
}
/** a or b */
export const pyOr = (a: PyJ | undefined, b: PyJ): PyJ => (pyTruthy(a) ? a! : b);
export function pyRepr(v: PyJ | undefined): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof PyFloat) return floatRepr(v.v);
  if (typeof v === "string") return reprStr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + [...v].map(([k, x]) => `${reprStr(k)}: ${pyRepr(x)}`).join(", ") + "}";
}
export const pyStr = (v: PyJ | undefined): string => (typeof v === "string" ? v : pyRepr(v));
export const typeName = (v: PyJ | undefined): string =>
  v === null || v === undefined ? "NoneType" : typeof v === "boolean" ? "bool" : typeof v === "bigint" ? "int"
    : v instanceof PyFloat ? "float" : typeof v === "string" ? "str" : Array.isArray(v) ? "list" : "dict";
/** d.get(k[, def])。d が dict でなければ Python と同じく止まる（AttributeError） */
export function dget(d: PyJ | undefined, k: string, def: PyJ = null): PyJ {
  if (!(d instanceof Map)) throw new PyError("AttributeError", `'${typeName(d)}' object has no attribute 'get'`);
  return d.has(k) ? d.get(k)! : def;
}
/** for x in v。文字列は字ごと、dict は鍵 */
export function pyIter(v: PyJ | undefined): PyJ[] {
  if (typeof v === "string") return [...v];
  if (Array.isArray(v)) return v;
  if (v instanceof Map) return [...v.keys()];
  throw new PyError("TypeError", `'${typeName(v)}' object is not iterable`);
}
/** v.items()（v は dict でなければ AttributeError） */
export function pyItems(v: PyJ): [string, PyJ][] {
  if (!(v instanceof Map)) throw new PyError("AttributeError", `'${typeName(v)}' object has no attribute 'items'`);
  return [...v];
}
/** len(v) */
export function pyLen(v: PyJ | undefined): number {
  if (typeof v === "string") return cpLen(v);
  if (Array.isArray(v)) return v.length;
  if (v instanceof Map) return v.size;
  throw new PyError("TypeError", `object of type '${typeName(v)}' has no len()`);
}
/** a + b（int・float・bool だけ。ほかは Python と同じく TypeError） */
export function pyAdd(a: PyJ, b: PyJ, op = "+"): bigint | PyFloat {
  const num = (x: PyJ): bigint | PyFloat | null => typeof x === "boolean" ? (x ? 1n : 0n)
    : typeof x === "bigint" || x instanceof PyFloat ? x : null;
  const x = num(a), y = num(b);
  if (x === null || y === null) throw new PyError("TypeError", `unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
  if (x instanceof PyFloat || y instanceof PyFloat) return new PyFloat(toNum(x) + toNum(y));
  return x + y;
}
export const toNum = (x: bigint | PyFloat): number => (x instanceof PyFloat ? x.v : Number(x));
/** f'{x:,}' */
export const fmtComma = (x: bigint | PyFloat): string => {
  const s = x instanceof PyFloat ? floatRepr(x.v) : x.toString();
  return /e|n/.test(s) ? s : commas(s);
};
/** sep.join(xs)。str でない要素は Python と同じく TypeError */
export function pyJoinStr(sep: string, xs: PyJ[]): string {
  xs.forEach((x, i) => { if (typeof x !== "string") throw new PyError("TypeError", `sequence item ${i}: expected str instance, ${typeName(x)} found`); });
  return (xs as string[]).join(sep);
}

/** dict・set の鍵（Python で等しい 1・1.0・True は同じ鍵）。list と dict は鍵にできない */
export function hkey(v: PyJ, where: string | null = "dict key"): string {
  if (typeof v === "string") return "s" + v;
  if (v === null) return "N";
  if (typeof v === "boolean") return "n" + (v ? "1" : "0");
  if (typeof v === "bigint") return "n" + v.toString();
  if (v instanceof PyFloat) return Number.isInteger(v.v) ? "n" + BigInt(v.v).toString() : "f" + String(v.v);
  //   d[k]・set は「cannot use … as a dict key (…)」、Counter.update(list) は「unhashable type: …」だけ（3.14）
  throw new PyError("TypeError", where ? `cannot use '${typeName(v)}' as a ${where} (unhashable type: '${typeName(v)}')` : `unhashable type: '${typeName(v)}'`);
}
/** collections.Counter（鍵は最初に入れた値で持つ） */
export class Counter {
  readonly m = new Map<string, [PyJ, number]>();
  inc(k: PyJ, n = 1, where: string | null = "dict key"): void {
    const h = hkey(k, where);
    const cur = this.m.get(h);
    if (cur) cur[1] += n; else this.m.set(h, [k, n]);
  }
  get(k: PyJ): number { return this.m.get(hkey(k))?.[1] ?? 0; }
  has(k: PyJ): boolean { return this.m.has(hkey(k)); }
  get size(): number { return this.m.size; }
  total(): number { let t = 0; for (const [, n] of this.m.values()) t += n; return t; }
  /** most_common(n)。同数は入れた順（Python も安定） */
  mostCommon(n?: number): [PyJ, number][] {
    const xs = [...this.m.values()].map(([k, c]) => [k, c] as [PyJ, number]).sort((a, b) => b[1] - a[1]);
    return n === undefined ? xs : xs.slice(0, n);
  }
}
/** sorted(xs)。str どうし・数どうしだけ比べられる（ほかは Python と同じく TypeError） */
export function pySorted(xs: PyJ[]): PyJ[] {
  const kind = (v: PyJ): string => typeof v === "string" ? "str" : typeof v === "boolean" || typeof v === "bigint" || v instanceof PyFloat ? "num" : typeName(v);
  for (let i = 1; i < xs.length; i++) {
    const a = kind(xs[i]), b = kind(xs[i - 1]);
    if (a !== b || (a !== "str" && a !== "num"))
      throw new PyError("TypeError", `'<' not supported between instances of '${typeName(xs[i])}' and '${typeName(xs[i - 1])}'`);
  }
  if (xs.length === 1 && kind(xs[0]) !== "str" && kind(xs[0]) !== "num") return xs;
  const n = (v: PyJ): number => typeof v === "boolean" ? Number(v) : toNum(v as bigint | PyFloat);
  return [...xs].sort((a, b) => typeof a === "string" ? cmpCp(a, b as string) : n(a) - n(b));
}

// ---- 出力 ----------------------------------------------------------------
/** print(s)。対になっていない surrogate は Python と同じく書けずに止まる（UnicodeEncodeError） */
export function pr(s = ""): void {
  const m = /\p{Cs}+/u.exec(s);
  if (m) {
    const pos = cpLen(s.slice(0, m.index)), n = m[0].length;
    throw new PyError("UnicodeEncodeError", n === 1
      ? `'utf-8' codec can't encode character '\\u${m[0].charCodeAt(0).toString(16)}' in position ${pos}: surrogates not allowed`
      : `'utf-8' codec can't encode characters in position ${pos}-${pos + n - 1}: surrogates not allowed`);
  }
  process.stdout.write(s + "\n");
}
export const prErr = (s: string): void => { process.stderr.write(s + "\n"); };
/** 例外で止まったとき。Python の traceback の最後の行と同じ文、rc 1 */
export function crashed(e: PyError): number {
  process.stderr.write(`Traceback (most recent call last):\n  (node: no Python frames)\n${e.type}: ${e.message}\n`);
  return 1;
}

// ---- argparse（この器たちが使う範囲の写し。Python 3.14 の _parse_known_args と同じ手順） ----
export class ArgExit { readonly code: number; constructor(code: number) { this.code = code; } }
class ArgErr { readonly msg: string; constructor(msg: string) { this.msg = msg; } }
export type Act = {
  opts: string[]; dest: string; kind: "help" | "store" | "true" | "false" | "parsers";
  nargs: 0 | 1 | "P"; int?: boolean; required?: boolean; def?: unknown; parsers?: Map<string, ArgParser>;
};
export type ArgParser = { prog: string; usage: string; help: string; acts: Act[] };
export type NS = Record<string, unknown>;
export const HELP_ACT: Act = { opts: ["-h", "--help"], dest: "help", kind: "help", nargs: 0 };
const actName = (a: Act): string => (a.opts.length ? a.opts.join("/") : a.dest);
function fail(p: ArgParser, msg: string): never {
  process.stderr.write(`${p.usage}\n${p.prog}: error: ${msg}\n`);
  throw new ArgExit(2);
}
/** int(s)（Unicode の数字・空白・_ の区切りも Python と同じく受ける） */
function pyInt(s: string): bigint | null {
  const nd = /^\p{Nd}$/u, sp = new RegExp(`^${S}$`, "u");
  let t = "";
  for (const ch of s) {
    if (nd.test(ch)) {
      const cp = ch.codePointAt(0)!;
      let k = cp;
      while (nd.test(String.fromCodePoint(k - 1))) k--;
      t += String((cp - k) % 10);
    } else t += sp.test(ch) ? " " : ch;
  }
  t = t.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "");
  return /^[+-]?[0-9]+(?:_[0-9]+)*$/.test(t) ? BigInt(t.replace(/_/g, "")) : null;
}
export function parseArgs(p: ArgParser, argv: string[]): NS {
  const ns: NS = {};
  const extras = parseKnown(p, argv, ns);
  if (extras.length) fail(p, `unrecognized arguments: ${extras.join(" ")}`);
  return ns;
}
function parseKnown(p: ArgParser, args: string[], ns: NS): string[] {
  for (const a of p.acts) if (a.kind !== "help" && !(a.dest in ns)) ns[a.dest] = a.def ?? null;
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

  const takeAction = (a: Act, strs: string[]): void => {
    seen.add(a);
    if (a.kind === "help") { process.stdout.write(p.help); throw new ArgExit(0); }
    if (a.kind === "true" || a.kind === "false") { ns[a.dest] = a.kind === "true"; return; }
    if (a.kind === "store") {
      if (!a.int) { ns[a.dest] = strs[0]; return; }
      const n = pyInt(strs[0]);
      if (n === null) throw new ArgErr(`argument ${actName(a)}: invalid int value: ${reprStr(strs[0])}`);
      ns[a.dest] = n;
      return;
    }
    const name = strs[0];
    const sub = a.parsers!.get(name);
    if (!sub) throw new ArgErr(`argument ${actName(a)}: invalid choice: ${reprStr(name)} (choose from ${[...a.parsers!.keys()].map(reprStr).join(", ")})`);
    ns[a.dest] = name;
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
  const req = p.acts.filter((a) => !seen.has(a) && a.required).map(actName);
  if (req.length) throw new ArgErr(`the following arguments are required: ${req.join(", ")}`);
  return extras;
}

// ---- cc_logs 本体 ---------------------------------------------------------
const HOME = expanduser();
const CC = pyJoin(HOME, ".claude");
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// 場所ごとに (パス, 形式, 何が入っているか)
//   形式: jsonl / json / jsonl-tree（配下を再帰）/ opaque（構造不明）
const PLACES = new Map<string, [string, string, string]>([
  ["transcripts", [pyJoin(CC, "projects"), "jsonl-tree",
    "会話の全文。tool_use / tool_result / usage(tokens) / " + "timestamp / sessionId"]],
  ["history", [pyJoin(CC, "history.jsonl"), "jsonl",
    "利用者の入力履歴。display / project / sessionId / timestamp"]],
  ["skill_usage", [pyJoin(HOME, ".claude.json"), "json",
    "skillUsage {usageCount, lastUsedAt}。**回数と最終使用日のみ**"]],
  ["sessions", [pyJoin(CC, "sessions"), "json-tree",
    "セッションの生存情報。cwd / entrypoint / pid など"]],
  ["jobs", [pyJoin(CC, "jobs"), "json-tree", "背景ジョブ"]],
  ["file_history", [pyJoin(CC, "file-history"), "opaque", "編集前後の控え"]],
  ["shell", [pyJoin(CC, "shell-snapshots"), "opaque", "シェルの状態"]],
  ["daemon", [pyJoin(CC, "daemon.log"), "opaque", "常駐プロセスのログ"]],
]);

function* walkFiles(path: string): Generator<string> {
  if (isFile(path)) { yield path; return; }
  for (const [r, , fs] of walk(path)) for (const f of fs) yield pyJoin(r, f);
}

function measure(path: string): [number, number] {
  let n = 0, t = 0;
  for (const p of walkFiles(path)) {
    try { t += statSync(p).size; n += 1; } catch { /* OSError */ }
  }
  return [n, t];
}

//   Python では関数の属性 read_records.bad。記録を読み終えたときだけ書く
let readRecordsBad: number | undefined;
/** その場所の記録を1件ずつ返す。**読めなかった数を数える** */
function* readRecords(name: string, limit: bigint | null = null): Generator<PyJ> {
  const [path, kind] = PLACES.get(name)!;
  let bad = 0;
  let got = 0;
  const hit = (): boolean => limit !== null && limit !== 0n && BigInt(got) >= limit;
  if (!exists(path)) return;
  for (const p of walkFiles(path)) {
    if (kind === "jsonl" || kind === "jsonl-tree") {
      if (kind === "jsonl-tree" && !p.endsWith(".jsonl")) continue;
      let text: string;
      try { text = readText(p, false); } catch { bad += 1; continue; }
      for (let line of text.split("\n")) {
        line = pyStrip(line);
        if (!line) continue;
        let rec: PyJ | undefined;
        try { rec = loads(line); } catch (e) { if (!(e instanceof JSONDecodeErr)) throw e; bad += 1; }
        if (rec !== undefined) { yield rec; got += 1; }
        if (hit()) { readRecordsBad = bad; return; }
      }
    } else if (kind === "json" || kind === "json-tree") {
      let d: PyJ;
      try { d = loadJson(p); } catch (e) {
        if (e instanceof OSErr || e instanceof UnicodeDecodeErr || e instanceof JSONDecodeErr) { bad += 1; continue; }
        throw e;
      }
      yield d;
      got += 1;
      if (hit()) { readRecordsBad = bad; return; }
    } else continue;
  }
  readRecordsBad = bad;
}

function redact(v: PyJ): string {
  const s = typeof v !== "string" ? dumps(v) : v;
  return s.replace(EMAIL, "<メール>");
}

function cmdSurvey(): number {
  pr(`  ${ljust("場所", 14)} ${rjust("ファイル", 7)} ${rjust("サイズ", 9)}  中身`);
  for (const [name, [path, , desc]] of PLACES) {
    if (!exists(path)) {
      pr(`  ${ljust(name, 14)} ${rjust("—", 7)} ${rjust("—", 9)}  （無い）`);
      continue;
    }
    const [n, t] = measure(path);
    pr(`  ${ljust(name, 14)} ${rjust(String(n), 7)} ${rjust(pyFixed(t / 1024 / 1024, 1), 8)}MB  ${cpSlice(desc, 0, 64)}`);
  }
  pr();
  pr("  **opaque は構造を読んでいない。** 中身が要るなら fields で確かめること");
  return 0;
}

function unknownPlace(place: string): number {
  prErr(`知らない場所: ${place}（${[...PLACES.keys()].join(", ")}）`);
  return 1;
}

function cmdFields(a: NS): number {
  const place = a.place as string;
  if (!PLACES.has(place)) return unknownPlace(place);
  const c = new Counter();
  let n = 0;
  for (const rec of readRecords(place, a.limit as bigint | null)) {
    n += 1;
    if (rec instanceof Map) for (const k of rec.keys()) c.inc(k);
  }
  const bad = readRecordsBad ?? 0;
  pr(`  ${place}: ${n} 件を読んだ` + (bad ? `（読めなかった ${bad} 件）` : ""));
  if (!n) {
    pr("  **記録が無い。** 「0件だった」ではなく「読めていない」可能性もある");
    return 1;
  }
  for (const [k, v] of c.mostCommon(25)) {
    pr(`    ${ljust(k as string, 26)} ${rjust(String(v), 7)} 件 ${rjust(pyFixed(v / n * 100, 1), 5)}%`);
  }
  return 0;
}

function cmdExtract(a: NS): number {
  const place = a.place as string;
  if (!PLACES.has(place)) return unknownPlace(place);
  let n = 0;
  for (const rec of readRecords(place, a.limit as bigint | null)) {
    n += 1;
    const out = a.redact ? loads(redact(rec)) : rec;
    pr(dumps(out));
  }
  prErr(`  ${n} 件`);
  return 0;
}

/**
 * スキルの使用に関わるものだけを、**場所ごとに数える**。
 *
 * **場所によって数が違う。** 揃わないなら揃わないと出す —
 * どちらかを黙って採ると、説明できない数字が出る
 */
function cmdSkills(a: NS): number {
  // ① skillUsage
  let su: PyJ = new Map();
  let d: PyJ | undefined;
  try { d = loadJson(pyJoin(HOME, ".claude.json")); } catch (e) {
    if (!(e instanceof OSErr || e instanceof UnicodeDecodeErr || e instanceof JSONDecodeErr)) throw e;
  }
  if (d !== undefined) su = pyOr(dget(d, "skillUsage"), new Map());
  // ② transcripts の Skill 呼び出し
  const called = new Counter();
  for (const rec of readRecords("transcripts", a.limit as bigint | null)) {
    if (!(rec instanceof Map)) continue;
    const m = pyOr(rec.get("message") ?? null, new Map());
    const c = dget(m, "content");
    for (const x of Array.isArray(c) ? c : []) {
      if (x instanceof Map && x.get("type") === "tool_use" && x.get("name") === "Skill") {
        called.inc(dget(pyOr(x.get("input") ?? null, new Map()), "skill", "?"));
      }
    }
  }
  // ③ ディスク上のスキル
  const onDisk = new Set<string>();
  for (const base of [pyJoin(CC, "skills"), pyJoin(process.cwd(), ".claude", "skills")]) {
    if (!isDir(base)) continue;
    for (const [cur, , fs] of walk(base)) if (fs.includes("SKILL.md")) onDisk.add(pyBasename(cur));
  }
  const suLen = pyLen(su);
  if (!(su instanceof Map)) throw new PyError("AttributeError", `'${typeName(su)}' object has no attribute 'values'`);
  let total: bigint | PyFloat = 0n;
  for (const v of su.values()) total = pyAdd(total, dget(v, "usageCount", 0n));
  const suKeys = [...su.keys()];
  pr(`  skillUsage        ${rjust(String(suLen), 4)} スキル / 合計 ${pyStr(total)} 回`);
  pr(`  transcripts       ${rjust(String(called.size), 4)} スキル / 合計 ${called.total()} 回`
    + (a.limit ? "（--limit で打ち切り）" : ""));
  pr(`  ディスク上         ${rjust(String(onDisk.size), 4)} スキル`);
  const suSet = new Set(suKeys.map((k) => hkey(k)));
  const onlySu = sortedStr(suKeys.filter((k) => !called.has(k)));
  const onlyTr = pySorted([...called.m.values()].map(([k]) => k).filter((k) => !suSet.has(hkey(k))));
  if (onlySu.length || onlyTr.length) {
    pr("  **2つの記録が食い違っている**");
    if (onlySu.length) pr(`    skillUsage にのみ: ${onlySu.slice(0, 6).join(", ")}`);
    if (onlyTr.length) pr(`    transcripts にのみ: ${pyJoinStr(", ", onlyTr.slice(0, 6))}`);
    pr("    → **どちらかを黙って採らないこと。**" + " 計器が違うので、混ぜた数は説明できない");
  }
  const never = sortedStr([...onDisk].filter((k) => !suSet.has(hkey(k))));
  pr(`  一度も使われていない（ディスクにあり skillUsage に無い）: ${never.length}`);
  if (never.length) pr(`    ${never.slice(0, 8).join(", ")}`);
  pr("  **組み込みとプラグイン由来は数えられない。** ディスクに無いため");
  return 0;
}

//   argparse の文面。折り返しは端末の幅 80 のときの Python と同じ形
const PROG = "cc_logs.mts";
const USAGE = `usage: ${PROG} [-h] {survey,fields,extract,skills} ...`;
const LIMIT = (def: bigint | null): Act => ({ opts: ["--limit"], dest: "limit", kind: "store", nargs: 1, int: true, def });
const PLACE: Act = { opts: [], dest: "place", kind: "store", nargs: 1, required: true };
const sub = (name: string, usage: string, help: string, acts: Act[]): ArgParser =>
  ({ prog: `${PROG} ${name}`, usage: `usage: ${PROG} ${name} ${usage}`, help: `usage: ${PROG} ${name} ${usage}\n\n${help}`, acts: [HELP_ACT, ...acts] });
const TOP: ArgParser = {
  prog: PROG, usage: USAGE,
  help: `${USAGE}

Claude Code が残す記録を、場所ごとに調べて取り出す。

positional arguments:
  {survey,fields,extract,skills}
    survey              どこに何があるか
    fields              その場所の欄と出現率
    extract             取り出す
    skills              スキルの使用を場所ごとに数える

options:
  -h, --help            show this help message and exit
`,
  acts: [HELP_ACT, {
    opts: [], dest: "cmd", kind: "parsers", nargs: "P", required: true, parsers: new Map([
      ["survey", sub("survey", "[-h]", "options:\n  -h, --help  show this help message and exit\n", [])],
      ["fields", sub("fields", "[-h] [--limit LIMIT] place",
        "positional arguments:\n  place\n\noptions:\n  -h, --help     show this help message and exit\n  --limit LIMIT\n",
        [PLACE, LIMIT(20000n)])],
      ["extract", sub("extract", "[-h] [--limit LIMIT] [--redact] [--no-redact] place",
        "positional arguments:\n  place\n\noptions:\n  -h, --help     show this help message and exit\n  --limit LIMIT\n"
        + "  --redact       メールアドレスらしき値を伏せる（既定で有効）\n  --no-redact\n",
        [PLACE, LIMIT(null),
          { opts: ["--redact"], dest: "redact", kind: "true", nargs: 0, def: true },
          { opts: ["--no-redact"], dest: "redact", kind: "false", nargs: 0, def: true }])],
      ["skills", sub("skills", "[-h] [--limit LIMIT]",
        "options:\n  -h, --help     show this help message and exit\n  --limit LIMIT\n", [LIMIT(null)])],
    ]),
  }],
};

export function main(argv: string[] = process.argv.slice(2)): number {
  try {
    const a = parseArgs(TOP, argv);
    return ({ survey: cmdSurvey, fields: cmdFields, extract: cmdExtract, skills: cmdSkills } as Record<string, (a: NS) => number>)[a.cmd as string](a);
  } catch (e) {
    if (e instanceof ArgExit) return e.code;
    if (e instanceof PyError) return crashed(e);
    throw e;
  }
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
