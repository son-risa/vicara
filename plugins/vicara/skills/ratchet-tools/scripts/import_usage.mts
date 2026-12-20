// Import usage records taken out of a platform into usage.jsonl (P4, 2026-11-14: rewritten from import_usage.py as is).
// 実行系から取り出した使用記録を usage.jsonl に取り込む。（P4、2026-11-14: import_usage.py をそのまま書き直した）
//
// なぜ必要か:
//   ダウンロードしたファイルをそのまま usage.jsonl に置くと壊れる。
//   実測 (2026-08-13): qm の usage-log は ts が epoch ミリ秒の数値で、
//   週次分析は ISO 文字列を期待している。置いた瞬間に AttributeError で
//   分析が丸ごと落ちた。**形式が違うことは、置いてみるまで分からない。**
//
// 何をするか:
//   ① 実行系のプロファイル (platform/*.json) を見て、何が取れるはずかを知る
//   ② 形式を usage.jsonl の語彙に直す
//   ③ 既にある行と重複させない
//   ④ **何を取り込めなかったかを報告する**
//
// 粒度を混ぜないこと:
//   ターン単位の値を、スキル単位の欄に入れない。
//     ターンの成否   → turn_outcome   (outcome ではない)
//     ターンの時間   → elapsed_ms     (elapsed_sec ではない)
//   outcome / elapsed_sec は「そのスキルがどうだったか」を指す欄で、
//   ターンの値を入れると、よく供給されるスキルほど失敗率が高く見える。
//
// 使い方:
//   node import_usage.mts <取り込むファイル> --platform qm
//   node import_usage.mts <取り込むファイル> --platform qm --dry-run
//
// 発見者: 利用者 —— 2026-08-13T12:05「skill-ops の取り込みから始めて git 上のスキル改善までの流れを説明して」→ **2分後**
//
// The first half of this file holds the parts that make node behave as Python did (JSON with int/float kept apart,
// key order, repr, datetime.fromisoformat, round, argparse). analyze_weekly.mts, update_claude_md.mts and log_usage.mts import them.
// この file の前半は、node を Python と同じに振る舞わせる部品（int と float を分けた JSON・鍵の順・repr・
// datetime.fromisoformat・round・argparse）。analyze_weekly.mts・update_claude_md.mts・log_usage.mts が import する。
import { createHmac, randomBytes } from "node:crypto";
import { appendFileSync, closeSync, constants as fsc, existsSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ───────────────────────── Python と同じに振る舞わせる部品 ─────────────────────────

/** A Python float (JSON "1.0" stays 1.0, not 1) / Python の float（JSON の "1.0" を 1 にしない） */
export class PyFloat { readonly v: number; constructor(v: number) { this.v = v; } }
export type PyVal = null | boolean | number | PyFloat | string | PyVal[] | PyDict;
/** A dict keeps insertion order like Python's (a plain object would move "2" before "b") / 挿入の順を保つ（素の object は "2" を前へ動かす） */
export type PyDict = Map<string, PyVal>;

/** An exception Python would not catch: printed like a traceback's last line, rc 1 / Python が捕まえない例外。traceback の最後の行の形で出し rc 1 */
export class PyErr extends Error {
  readonly pyType: string;
  constructor(pyType: string, message: string) { super(message); this.pyType = pyType; }
}
/** sys.exit(): a string goes to stderr with rc 1, a number is the rc / sys.exit()。文字列は stderr へ出して rc 1、数はそのまま rc */
export class SysExit extends Error {
  readonly code: string | number;
  constructor(code: string | number) { super(String(code)); this.code = code; }
}
const OS_ERR = new Set(["FileNotFoundError", "IsADirectoryError", "PermissionError", "NotADirectoryError", "OSError"]);
const VALUE_ERR = new Set(["ValueError", "JSONDecodeError", "UnicodeDecodeError"]);
export const isOSError = (e: unknown): boolean => e instanceof PyErr && OS_ERR.has(e.pyType);
export const isValueError = (e: unknown): boolean => e instanceof PyErr && VALUE_ERR.has(e.pyType);

/** The last step of a script: what Python prints and returns when main ends or raises / main の終わり方を Python と同じ出力と rc にする */
export function finish(run: () => number): number {
  try {
    return run();
  } catch (e) {
    if (e instanceof SysExit) {
      if (typeof e.code === "number") return e.code;
      process.stderr.write(e.code + "\n");
      return 1;
    }
    if (e instanceof PyErr) {
      const t = e.pyType === "JSONDecodeError" ? "json.decoder.JSONDecodeError" : e.pyType;
      process.stderr.write(`Traceback (most recent call last):\n  (node: the frames of Python's traceback are not reproduced)\n${t}: ${e.message}\n`);
      return 1;
    }
    throw e;
  }
}
export const print = (s = ""): void => { process.stdout.write(s + "\n"); };

//   Python's sorted() on str: code point order / Python の文字列の sorted は code point の順
export const cmpCp = (a: string, b: string): number => {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0)! - y[i].codePointAt(0)!;
  return x.length - y.length;
};
/** str[:n] counts code points / str[:n] は code point で数える */
export const cpSlice = (s: string, a: number, b?: number): string => [...s].slice(a, b).join("");

export const typeName = (v: PyVal): string =>
  v === null ? "NoneType" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "int" : v instanceof PyFloat ? "float"
    : typeof v === "string" ? "str" : Array.isArray(v) ? "list" : "dict";
const isNum = (v: PyVal): v is boolean | number | PyFloat => typeof v === "boolean" || typeof v === "number" || v instanceof PyFloat;
export const num = (v: boolean | number | PyFloat): number => (v instanceof PyFloat ? v.v : Number(v));
export const isDict = (v: PyVal): v is PyDict => v instanceof Map;

export function truthy(v: PyVal): boolean {
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (v instanceof PyFloat) return v.v !== 0;   // nan は真（JS の NaN は偽）
  if (typeof v === "string" || Array.isArray(v)) return v.length > 0;
  return v.size > 0;
}

export function pyEq(a: PyVal, b: PyVal): boolean {
  if (isNum(a) && isNum(b)) return num(a) === num(b);
  if (typeof a === "string" || typeof b === "string") return a === b;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (isDict(a) && isDict(b)) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && pyEq(v, b.get(k)!));
  return false;
}
/** a < b, raising TypeError where Python does / Python が TypeError を出す組では同じく出す */
export function pyLt(a: PyVal, b: PyVal): boolean {
  if (isNum(a) && isNum(b)) return num(a) < num(b);
  if (typeof a === "string" && typeof b === "string") return cmpCp(a, b) < 0;
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (!pyEq(a[i], b[i])) return pyLt(a[i], b[i]);
    return a.length < b.length;
  }
  throw new PyErr("TypeError", `'<' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
}
export function pySorted<T>(xs: Iterable<T>, key: (x: T) => PyVal = (x) => x as unknown as PyVal): T[] {
  return [...xs].sort((p, q) => { const a = key(p), b = key(q); return pyLt(a, b) ? -1 : pyLt(b, a) ? 1 : 0; });
}

let nanSeq = 0;
/** The hash identity of a dict key or set member (1 == 1.0 == True; list/dict are unhashable) / 辞書の鍵・集合の要素としての同一性 */
export function hkey(v: PyVal): string {
  if (v === null) return "N";
  if (isNum(v)) { const n = num(v); return Number.isNaN(n) ? `nan${nanSeq++}` : `n${n === 0 ? 0 : n}`; }
  if (typeof v === "string") return "s" + v;
  throw new PyErr("TypeError", `unhashable type: '${typeName(v)}'`);
}
export const tupleKey = (...vs: PyVal[]): string => vs.map(hkey).join("\u0000|");

/** A dict whose keys are any hashable value / 鍵に hashable な値を何でも取る dict */
export class KeyMap<T> {
  private m = new Map<string, [PyVal, T]>();
  get(k: PyVal): T | undefined { return this.m.get(hkey(k))?.[1]; }
  has(k: PyVal): boolean { return this.m.has(hkey(k)); }
  set(k: PyVal, v: T): void { const h = hkey(k); const o = this.m.get(h); if (o) o[1] = v; else this.m.set(h, [k, v]); }
  setDefault(k: PyVal, mk: () => T): T { const h = hkey(k); let o = this.m.get(h); if (!o) { o = [k, mk()]; this.m.set(h, o); } return o[1]; }
  entries(): [PyVal, T][] { return [...this.m.values()]; }
  keys(): PyVal[] { return [...this.m.values()].map((e) => e[0]); }
  get size(): number { return this.m.size; }
}

//   str.isspace() / str.strip() の空白
const PY_WS = "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
export const pyStrip = (s: string): string => s.replace(new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "g"), "");

/** repr(float): the shortest digits, exponent below 1e-4 and from 1e16 / repr(float)。最短の桁、1e-4 未満と 1e16 以上は指数 */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const sign = x < 0 ? "-" : "";
  const [m, e] = Math.abs(x).toExponential().split("e");
  const digits = m.replace(".", "");
  const exp = Number(e), decpt = exp + 1;
  if (decpt <= -4 || decpt > 16) {
    return `${sign}${digits[0]}${digits.length > 1 ? "." + digits.slice(1) : ""}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  if (decpt <= 0) return `${sign}0.${"0".repeat(-decpt)}${digits}`;
  if (decpt >= digits.length) return `${sign}${digits}${"0".repeat(decpt - digits.length)}.0`;
  return `${sign}${digits.slice(0, decpt)}.${digits.slice(decpt)}`;
}
const intRepr = (n: number): string => (Number.isInteger(n) && Math.abs(n) >= 1e21 ? BigInt(n).toString() : String(n === 0 ? 0 : n));

const PRINTABLE_NOT = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
/** repr(str) */
export function strRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let o = q;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === q || ch === "\\") o += "\\" + ch;
    else if (ch === "\t") o += "\\t";
    else if (ch === "\n") o += "\\n";
    else if (ch === "\r") o += "\\r";
    else if (c < 0x20 || c === 0x7f) o += "\\x" + c.toString(16).padStart(2, "0");
    else if (c < 0x7f || ch === " ") o += ch;
    else if (PRINTABLE_NOT.test(ch)) o += c < 0x100 ? "\\x" + c.toString(16).padStart(2, "0") : c < 0x10000 ? "\\u" + c.toString(16).padStart(4, "0") : "\\U" + c.toString(16).padStart(8, "0");
    else o += ch;
  }
  return o + q;
}
export function pyRepr(v: PyVal): string {
  if (v === null) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return intRepr(v);
  if (v instanceof PyFloat) return floatRepr(v.v);
  if (typeof v === "string") return strRepr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + [...v].map(([k, x]) => `${strRepr(k)}: ${pyRepr(x)}`).join(", ") + "}";
}
/** str(x), as in an f-string / f 文字列の中の str(x) */
export const pyStr = (v: PyVal): string => (typeof v === "string" ? v : pyRepr(v));
/** ", ".join(xs): every item must be a str / 要素は str でなければならない */
export function pyJoin(sep: string, xs: PyVal[]): string {
  xs.forEach((x, i) => { if (typeof x !== "string") throw new PyErr("TypeError", `sequence item ${i}: expected str instance, ${typeName(x)} found`); });
  return (xs as string[]).join(sep);
}

/** json.dumps(v, ensure_ascii=False[, indent]) */
export function pyDumps(v: PyVal, indent?: number): string {
  const esc = (s: string): string => '"' + s.replace(/[\x00-\x1f\\"]/g, (c) => ({ "\\": "\\\\", '"': '\\"', "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t" } as Record<string, string>)[c]
    ?? "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + '"';
  const enc = (x: PyVal, lv: number): string => {
    if (x === null) return "null";
    if (typeof x === "boolean") return x ? "true" : "false";
    if (typeof x === "number") return intRepr(x);
    if (x instanceof PyFloat) return Number.isNaN(x.v) ? "NaN" : !Number.isFinite(x.v) ? (x.v > 0 ? "Infinity" : "-Infinity") : floatRepr(x.v);
    if (typeof x === "string") return esc(x);
    const items = Array.isArray(x) ? x.map((y) => enc(y, lv + 1)) : [...x].map(([k, y]) => `${esc(k)}: ${enc(y, lv + 1)}`);
    const [o, c] = Array.isArray(x) ? ["[", "]"] : ["{", "}"];
    if (!items.length) return o + c;
    if (indent === undefined) return o + items.join(", ") + c;
    const pad = " ".repeat(indent * (lv + 1));
    return `${o}\n${pad}${items.join(",\n" + pad)}\n${" ".repeat(indent * lv)}${c}`;
  };
  return enc(v, 0);
}

class StopIter { readonly idx: number; constructor(idx: number) { this.idx = idx; } }
/** json.loads, with Python's error words and positions (counted in code points) / Python の誤りの文面と位置（code point で数える）ごと */
export function pyLoads(s: string): PyVal {
  const c = Array.from(s), n = c.length;
  const fail = (msg: string, pos: number): never => {
    let ln = 1, last = -1;
    for (let i = 0; i < pos; i++) if (c[i] === "\n") { ln++; last = i; }
    throw new PyErr("JSONDecodeError", `${msg}: line ${ln} column ${pos - last} (char ${pos})`);
  };
  const ws = (i: number): number => { while (i < n && (c[i] === " " || c[i] === "\t" || c[i] === "\n" || c[i] === "\r")) i++; return i; };
  const isD = (i: number): boolean => i < n && c[i] >= "0" && c[i] <= "9";
  const word = (i: number, w: string): boolean => c.slice(i, i + w.length).join("") === w;
  const str = (end: number): [string, number] => {
    const begin = end - 1;
    let o = "";
    for (;;) {
      let nx = end;
      for (; nx < n; nx++) {
        const d = c[nx];
        if (d === '"' || d === "\\") break;
        if (d.codePointAt(0)! <= 0x1f) fail("Invalid control character at", nx);
      }
      o += c.slice(end, nx).join("");
      if (nx === n) fail("Unterminated string starting at", begin);
      if (c[nx] === '"') return [o, nx + 1];
      nx++;
      if (nx === n) fail("Unterminated string starting at", begin);
      const e = c[nx];
      if (e !== "u") {
        end = nx + 1;
        const m: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (!(e in m)) fail("Invalid \\escape", end - 2);
        o += m[e];
        continue;
      }
      nx++;
      end = nx + 4;
      if (end > n) fail("Invalid \\uXXXX escape", nx - 1);
      const hex = (from: number, to: number): number => {
        const h = c.slice(from, to).join("");
        if (!/^[0-9a-fA-F]{4}$/.test(h)) fail("Invalid \\uXXXX escape", to - 5);
        return parseInt(h, 16);
      };
      let u = hex(nx, end);
      if (u >= 0xd800 && u <= 0xdbff && end + 6 < n && c[end] === "\\" && c[end + 1] === "u") {
        const u2 = hex(end + 2, end + 6);
        if (u2 >= 0xdc00 && u2 <= 0xdfff) { u = 0x10000 + ((u - 0xd800) << 10) + (u2 - 0xdc00); end += 6; }
      }
      o += String.fromCodePoint(u);
    }
  };
  const numAt = (start: number): [PyVal, number] => {
    let i = start, isFloat = false;
    if (c[i] === "-") { i++; if (i >= n) throw new StopIter(start); }
    if (c[i] >= "1" && c[i] <= "9") { i++; while (isD(i)) i++; }
    else if (c[i] === "0") i++;
    else throw new StopIter(start);
    if (i < n - 1 && c[i] === "." && isD(i + 1)) { isFloat = true; i += 2; while (isD(i)) i++; }
    if (i < n - 1 && (c[i] === "e" || c[i] === "E")) {
      const eStart = i;
      i++;
      if (i < n - 1 && (c[i] === "-" || c[i] === "+")) i++;
      while (isD(i)) i++;
      if (c[i - 1] >= "0" && c[i - 1] <= "9") isFloat = true; else i = eStart;
    }
    const t = c.slice(start, i).join("");
    return [isFloat ? new PyFloat(Number(t)) : (Number(t) === 0 ? 0 : Number(t)), i];
  };
  const scan = (i: number): [PyVal, number] => {
    if (i >= n) throw new StopIter(i);
    switch (c[i]) {
      case '"': return str(i + 1);
      case "{": {
        const o: PyDict = new Map();
        i = ws(i + 1);
        if (i >= n || c[i] !== "}") {
          for (;;) {
            if (i >= n || c[i] !== '"') fail("Expecting property name enclosed in double quotes", i);
            const [k, a] = str(i + 1);
            i = ws(a);
            if (i >= n || c[i] !== ":") fail("Expecting ':' delimiter", i);
            const [v, b] = scan(ws(i + 1));
            o.set(k, v);
            i = ws(b);
            if (i < n && c[i] === "}") break;
            if (i >= n || c[i] !== ",") fail("Expecting ',' delimiter", i);
            const comma = i;
            i = ws(i + 1);
            if (i < n && c[i] === "}") fail("Illegal trailing comma before end of object", comma);
          }
        }
        return [o, i + 1];
      }
      case "[": {
        const o: PyVal[] = [];
        i = ws(i + 1);
        if (i >= n || c[i] !== "]") {
          for (;;) {
            const [v, b] = scan(i);
            o.push(v);
            i = ws(b);
            if (i < n && c[i] === "]") break;
            if (i >= n || c[i] !== ",") fail("Expecting ',' delimiter", i);
            const comma = i;
            i = ws(i + 1);
            if (i < n && c[i] === "]") fail("Illegal trailing comma before end of array", comma);
          }
        }
        return [o, i + 1];
      }
      case "n": if (i + 3 < n && word(i, "null")) return [null, i + 4]; break;
      case "t": if (i + 3 < n && word(i, "true")) return [true, i + 4]; break;
      case "f": if (i + 4 < n && word(i, "false")) return [false, i + 5]; break;
      case "N": if (i + 2 < n && word(i, "NaN")) return [new PyFloat(NaN), i + 3]; break;
      case "I": if (i + 7 < n && word(i, "Infinity")) return [new PyFloat(Infinity), i + 8]; break;
      case "-": if (i + 8 < n && word(i, "-Infinity")) return [new PyFloat(-Infinity), i + 9]; break;
    }
    return numAt(i);
  };
  if (c[0] === "﻿") fail("Unexpected UTF-8 BOM (decode using utf-8-sig)", 0);
  let v: PyVal, end: number;
  try {
    [v, end] = scan(ws(0));
  } catch (e) {
    if (e instanceof StopIter) fail("Expecting value", e.idx);
    throw e;
  }
  end = ws(end);
  if (end !== n) fail("Extra data", end);
  return v;
}

/** OSError as Python words it: [Errno 2] No such file or directory: 'x' / Python の OSError の文面 */
export function osErr(e: unknown, filename: string): PyErr {
  const x = e as NodeJS.ErrnoException;
  const t: Record<string, [string, number, string]> = {
    ENOENT: ["FileNotFoundError", 2, "No such file or directory"], EISDIR: ["IsADirectoryError", 21, "Is a directory"],
    EACCES: ["PermissionError", 13, "Permission denied"], ENOTDIR: ["NotADirectoryError", 20, "Not a directory"],
  };
  const [ty, no, msg] = t[x.code ?? ""] ?? ["OSError", x.errno ?? 0, x.message];
  return new PyErr(ty, `[Errno ${no}] ${msg}: ${strRepr(filename)}`);
}
/** The first bad UTF-8 sequence as CPython's decoder reports it: [start, end, reason], or null.
 *  final=false leaves an incomplete sequence at the end for the next chunk / final でなければ末尾の途中の列は次へ回す */
function utf8Bad(b: Uint8Array, final: boolean): [number, number, string] | "partial" | null {
  const n = b.length, cont = (x: number | undefined): boolean => x !== undefined && (x & 0xc0) === 0x80;
  for (let i = 0; i < n;) {
    const c = b[i];
    if (c < 0x80) { i++; continue; }
    if (c < 0xc2 || c > 0xf4) return [i, i + 1, "invalid start byte"];
    const len = c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4;
    // the second byte has a narrower range after E0, ED, F0, F4 / E0・ED・F0・F4 の次の字は範囲が狭い
    const lo = c === 0xe0 ? 0xa0 : c === 0xf0 ? 0x90 : 0x80, hi = c === 0xed ? 0x9f : c === 0xf4 ? 0x8f : 0xbf;
    for (let k = 1; k < len; k++) {
      const x = b[i + k];
      if (x === undefined) return final ? [i, n, "unexpected end of data"] : "partial";
      if (k === 1 ? x < lo || x > hi : !cont(x)) return [i, i + k, "invalid continuation byte"];
    }
    i += len;
  }
  return null;
}
/** open(path, encoding='utf-8'): strict UTF-8 and universal newlines. lineByLine=true reads as `for l in open(...)` does:
 *  8192 bytes at a time (measured on Python 3.14: the chunk stays 8192 whatever the bytes per char), an incomplete tail
 *  carried to the next chunk, and the end decoded alone, so a decoding error's position counts from the chunk as Python's does.
 *  厳格な UTF-8 と改行の統一。lineByLine は `for l in open(...)` と同じく 8192 byte ずつ（Python 3.14 で測った）読み、
 *  途中の列は次へ回し、終わりは残りだけを読む。誤りの位置もその塊から数える */
export function readText(path: string, lineByLine = false): string {
  let b: Buffer;
  try { b = readFileSync(path); } catch (e) { throw osErr(e, path); }
  const fail = (chunk: Uint8Array, [st, en, why]: [number, number, string]): PyErr => new PyErr("UnicodeDecodeError", en - st === 1
    ? `'utf-8' codec can't decode byte 0x${chunk[st].toString(16).padStart(2, "0")} in position ${st}: ${why}`
    : `'utf-8' codec can't decode bytes in position ${st}-${en - 1}: ${why}`);
  if (!lineByLine) {
    const bad = utf8Bad(b, true);
    if (bad !== null && bad !== "partial") throw fail(b, bad);
  } else {
    let off = 0, pending = Buffer.alloc(0);
    for (;;) {
      const input = b.subarray(off, off + 8192);
      off += input.length;
      const chunk = Buffer.concat([pending, input]), bad = utf8Bad(chunk, input.length === 0);
      if (bad !== null && bad !== "partial") throw fail(chunk, bad);
      if (input.length === 0) break;
      let k = chunk.length;
      if (bad === "partial") { k--; while (k > 0 && (chunk[k] & 0xc0) === 0x80) k--; }
      pending = Buffer.from(chunk.subarray(k));
    }
  }
  const s = new TextDecoder("utf-8", { fatal: true }).decode(b);
  return s.replace(/\r\n?/g, "\n");
}
/** for l in open(...): the lines keep their "\n" / 行は "\n" を付けたまま */
export const lines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/** Path(s) as str(): no "." parts, no repeated or trailing "/" / str(Path(s))。"." と重ねた "/"・末尾の "/" を落とす */
export function pyPath(s: string): string {
  if (s === "") return ".";
  const lead = s.startsWith("//") && !s.startsWith("///") ? "//" : s.startsWith("/") ? "/" : "";
  const parts = s.split("/").filter((p) => p !== "" && p !== ".");
  return lead + parts.join("/") || (lead || ".");
}
/** Path(p).mkdir(parents=True, exist_ok=True): the error names the path whose mkdir failed, as Python's does / 失敗した段の道を名指す（Python と同じ） */
export function mkdirs(p: string): void {
  const isDir = (x: string): boolean => { try { return statSync(x).isDirectory(); } catch { return false; } };
  const parent = (x: string): string => { const i = x.lastIndexOf("/"); return i < 0 ? "." : i === 0 ? "/" : x.slice(0, i); };
  try { mkdirSync(p); } catch (e) {
    const c = (e as NodeJS.ErrnoException).code;
    if (c === "ENOENT" && parent(p) !== p) {
      mkdirs(parent(p));
      try { mkdirSync(p); } catch (e2) { throw osErrX(e2, p); }
      return;
    }
    if (!isDir(p)) throw osErrX(e, p);
  }
}
const osErrX = (e: unknown, p: string): PyErr =>
  (e as NodeJS.ErrnoException).code === "EEXIST" ? new PyErr("FileExistsError", `[Errno 17] File exists: ${strRepr(p)}`) : osErr(e, p);
/** Path(a) / b: no lexical "..", and an absolute b wins / ".." は畳まない。b が絶対なら b */
export const pathJoin = (a: string, b: string): string => pyPath(b.startsWith("/") ? b : `${a}/${b}`);
export function expandUser(p: string): string {
  if (p !== "~" && !p.startsWith("~/")) return p;
  return pyPath((process.env.HOME || homedir()) + p.slice(1));
}
/** int(x) */
export function pyInt(v: PyVal): number {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  if (v instanceof PyFloat) {
    if (Number.isNaN(v.v)) throw new PyErr("ValueError", "cannot convert float NaN to integer");
    if (!Number.isFinite(v.v)) throw new PyErr("OverflowError", "cannot convert float infinity to integer");
    return Math.trunc(v.v) || 0;
  }
  if (typeof v === "string") {
    const t = pyStrip(v);
    const m = t.match(/^([+-]?)(\p{Nd}+(?:_\p{Nd}+)*)$/u);
    if (!m) throw new PyErr("ValueError", `invalid literal for int() with base 10: ${strRepr(v)}`);
    let x = 0;
    for (const ch of m[2].replace(/_/g, "")) {
      let c = ch.codePointAt(0)!, k = 0;
      while (/\p{Nd}/u.test(String.fromCodePoint(c - 1))) { c--; k++; }
      x = x * 10 + (k % 10);
    }
    return m[1] === "-" ? -x || 0 : x;
  }
  throw new PyErr("TypeError", `int() argument must be a string, a bytes-like object or a real number, not '${typeName(v)}'`);
}

//   ── datetime（UTC の epoch からの µs を bigint で持つ。年 1〜9999 は number に収まらない）──
const daysFromCivil = (y: number, m: number, d: number): number => {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400), yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
};
const civilFromDays = (z: number): [number, number, number] => {
  z += 719468;
  const era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp + (mp < 10 ? 3 : -9);
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
};
const isLeap = (y: number): boolean => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysInMonth = (y: number, m: number): number => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
export const US_DAY = 86_400_000_000n;
export const floorDiv = (a: bigint, b: bigint): bigint => { const q = a / b; return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q; };

/** datetime.fromisoformat(s) of CPython 3.14 (C), returning the instant in µs; a naive time is read as UTC (both callers do so) */
// CPython 3.14 の C の datetime.fromisoformat を写した。瞬間を µs で返す。時差の無い時刻は UTC と読む（呼ぶ側 2 つがそうする）
export function fromIsoformat(s: string): bigint {
  const bad = (): never => { throw new PyErr("ValueError", `Invalid isoformat string: ${strRepr(s)}`); };
  const cps = [...s];
  if (cps.length < 7) bad();
  //   3.14 reads a non-ASCII character at 7, 8 or 10 as the separator "T" / 3.14 は 7・8・10 番目の非 ASCII の字を区切りの "T" と読む
  for (const pos of [7, 8, 10]) {
    if (pos > cps.length) break;
    if (pos < cps.length && cps[pos].codePointAt(0)! > 0x7f) { cps[pos] = "T"; break; }
  }
  if (cps.some((ch) => /^\p{Cs}$/u.test(ch))) bad();
  const buf = [...Buffer.from(cps.join(""), "utf-8"), 0];
  const len = buf.length - 1;
  const at = (i: number): number => (i < buf.length ? buf[i] : 0);
  const isDigit = (b: number): boolean => b >= 0x30 && b <= 0x39;
  const digits = (p: number, k: number): [number, number] | null => {
    let v = 0;
    for (let i = 0; i < k; i++) { const t = at(p + i) - 0x30; if (t < 0 || t > 9) return null; v = v * 10 + t; }
    return [v, p + k];
  };
  // _find_isoformat_datetime_separator
  const sepLoc = ((): number => {
    if (len === 7) return 7;
    if (at(4) === 0x2d) {
      if (at(5) === 0x57) {
        if (len < 8) return -1;
        if (len > 8 && at(8) === 0x2d) { if (len === 9) return -1; if (len > 10 && isDigit(at(10))) return 8; return 10; }
        return 8;
      }
      return 10;
    }
    if (at(4) === 0x57) {
      let idx = 7;
      for (; idx < len; idx++) if (!isDigit(at(idx))) break;
      if (idx < 9) return idx;
      return idx % 2 === 0 ? 7 : 8;
    }
    return 8;
  })();
  // parse_isoformat_date
  let year = 0, month = 0, day = 0;
  const date = ((): number => {
    let r = digits(0, 4);
    if (!r) return -1;
    year = r[0];
    let p = r[1];
    const useSep = at(p) === 0x2d;
    if (useSep) p++;
    if (at(p) === 0x57) {
      p++;
      r = digits(p, 2);
      if (!r) return -3;
      const week = r[0];
      p = r[1];
      let wd = 1;
      if (p < sepLoc) {
        if (useSep && at(p++) !== 0x2d) return -2;
        r = digits(p, 1);
        if (!r) return -4;
        wd = r[0];
      }
      // iso_to_ymd
      if (week <= 0 || week >= 53) {
        let out = true;
        if (week === 53) {
          const first = (daysFromCivil(year, 1, 1) % 7 + 7 + 3) % 7;   // 0=月曜
          if (first === 3 || (first === 2 && isLeap(year))) out = false;
        }
        if (out) return -2;
      }
      if (wd <= 0 || wd >= 8) return -3;
      const jan4 = daysFromCivil(year, 1, 4);
      const wk1 = jan4 - ((jan4 % 7 + 7 + 3) % 7);
      [year, month, day] = civilFromDays(wk1 + (week - 1) * 7 + (wd - 1));
      return 0;
    }
    r = digits(p, 2);
    if (!r) return -1;
    month = r[0];
    p = r[1];
    if (useSep && at(p++) !== 0x2d) return -2;
    r = digits(p, 2);
    if (!r) return -1;
    day = r[0];
    return 0;
  })();
  // parse_hh_mm_ss_ff: returns [rv, h, m, s, us]
  const hms = (start: number, end: number): [number, number, number, number, number] => {
    const v = [0, 0, 0];
    let p = start, hasSep = true;
    for (let i = 0; i < 3; i++) {
      const r = digits(p, 2);
      if (!r) return [-3, v[0], v[1], v[2], 0];
      v[i] = r[0];
      p = r[1];
      const ch = at(p++);
      if (i === 0) hasSep = ch === 0x3a;
      //   3.14: a decimal mark with no digits after it is refused / 3.14: 小数点の後に数字が無ければ断る
      if (p >= end) return [ch === 0x2e || ch === 0x2c ? -3 : ch !== 0 ? 1 : 0, v[0], v[1], v[2], 0];
      else if (hasSep && ch === 0x3a) { if (i === 2) return [-4, v[0], v[1], v[2], 0]; continue; }
      else if (ch === 0x2e || ch === 0x2c) { if (i < 2) return [-3, v[0], v[1], v[2], 0]; break; }
      else if (!hasSep) p--;
      else return [-4, v[0], v[1], v[2], 0];
    }
    const toParse = Math.min(end - p, 6);
    const r = digits(p, toParse);
    if (!r) return [-3, v[0], v[1], v[2], 0];
    let us = r[0];
    p = r[1];
    if (toParse < 6) us *= [100000, 10000, 1000, 100, 10][toParse - 1];
    while (isDigit(at(p))) p++;
    return [at(p) !== 0 ? 1 : 0, v[0], v[1], v[2], us];
  };
  let hour = 0, minute = 0, second = 0, us = 0, tzOff = 0n;
  let rv = date;
  if (!rv && len > sepLoc) {
    const t0 = sepLoc + 1, tEnd = len;
    let tz = t0;
    do { const b = at(tz); if (b === 0x5a || b === 0x2b || b === 0x2d) break; } while (++tz < tEnd);
    const r = hms(t0, tz);
    [, hour, minute, second, us] = r;
    if (r[0] < 0) rv = r[0];
    else if (tz === tEnd) rv = r[0] === 1 ? -5 : 0;
    else if (at(tz) === 0x5a) rv = at(tz + 1) !== 0 ? -5 : 1;
    else {
      //   3.14 does not range-check the offset's fields; timezone() refuses 24 h or more / 3.14 は時差の欄の範囲を見ない。24 時間以上は timezone() が断る
      const sign = at(tz) === 0x2d ? -1n : 1n;
      const z = hms(tz + 1, tEnd);
      tzOff = sign * (BigInt(z[1] * 3600 + z[2] * 60 + z[3]) * 1_000_000n + BigInt(z[4]));
      rv = z[0] ? -5 : 1;
    }
  }
  if (rv < 0) bad();
  if (tzOff >= US_DAY || tzOff <= -US_DAY) {
    const dd = floorDiv(tzOff, US_DAY), rest = tzOff - dd * US_DAY;
    const f = [dd ? `days=${dd}` : "", rest / 1_000_000n ? `seconds=${rest / 1_000_000n}` : "", rest % 1_000_000n ? `microseconds=${rest % 1_000_000n}` : ""].filter(Boolean);
    throw new PyErr("ValueError", `offset must be a timedelta strictly between -timedelta(hours=24) and timedelta(hours=24), not datetime.timedelta(${f.join(", ") || "0"})`);
  }
  if (hour === 24 && month <= 12) {
    const dim = daysInMonth(year, month < 1 ? 1 : month);
    if (month >= 1 && day <= dim) {
      if (minute === 0 && second === 0 && us === 0) {
        hour = 0; day += 1;
        if (day > dim) { day = 1; month += 1; if (month > 12) { month = 1; year += 1; } }
      } else throw new PyErr("ValueError", "minute, second, and microsecond must be 0 when hour is 24");
    }
  }
  if (year < 1 || year > 9999) throw new PyErr("ValueError", `year must be in 1..9999, not ${year}`);
  if (month < 1 || month > 12) throw new PyErr("ValueError", `month must be in 1..12, not ${month}`);
  if (day < 1 || day > daysInMonth(year, month)) throw new PyErr("ValueError", `day ${day} must be in range 1..${daysInMonth(year, month)} for month ${month} in year ${year}`);
  if (hour > 23) throw new PyErr("ValueError", `hour must be in 0..23, not ${hour}`);
  if (minute > 59) throw new PyErr("ValueError", `minute must be in 0..59, not ${minute}`);
  if (second > 59) throw new PyErr("ValueError", `second must be in 0..59, not ${second}`);
  const local = BigInt(daysFromCivil(year, month, day)) * US_DAY + BigInt((hour * 3600 + minute * 60 + second)) * 1_000_000n + BigInt(us);
  return local - tzOff;
}
/** datetime.isoformat() of a UTC instant: +00:00, and the fraction only when not zero / UTC の瞬間の isoformat。端数は 0 でないときだけ */
export function isoUtc(t: bigint): string {
  const days = floorDiv(t, US_DAY), rest = t - days * US_DAY;
  const [y, m, d] = civilFromDays(Number(days));
  if (y < 1 || y > 9999) throw new PyErr("ValueError", `year ${y} is out of range`);
  const sec = Number(rest / 1_000_000n), us = Number(rest % 1_000_000n);
  const p2 = (x: number): string => String(x).padStart(2, "0");
  return `${String(y).padStart(4, "0")}-${p2(m)}-${p2(d)}T${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}`
    + (us ? "." + String(us).padStart(6, "0") : "") + "+00:00";
}
/** datetime.now(timezone.utc) in µs / 今の時刻を µs で */
export const nowUs = (): bigint => BigInt(Math.round((performance.timeOrigin + performance.now()) * 1000));

/** f'{x:.{d}f}' and round(x, d): half to even on the exact binary value / 2 進の正確な値で偶数への丸め */
export function fixed(x: number, d: number): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "nan" : x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, Math.abs(x));
  const hi = dv.getUint32(0), lo = dv.getUint32(4);
  const ex = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let e2: number;
  if (ex === 0) e2 = -1074; else { mant |= 1n << 52n; e2 = ex - 1075; }
  let q: bigint;
  const scaled = mant * 10n ** BigInt(d);
  if (e2 >= 0) q = scaled << BigInt(e2);
  else {
    const den = 1n << BigInt(-e2);
    q = scaled / den;
    const r2 = (scaled % den) * 2n;
    if (r2 > den || (r2 === den && q % 2n === 1n)) q += 1n;
  }
  let s = q.toString().padStart(d + 1, "0");
  if (d) s = s.slice(0, -d) + "." + s.slice(-d);
  return (neg ? "-" : "") + s;
}
export const pyRound = (x: number, d: number): PyFloat => new PyFloat(Number(fixed(x, d)));

/** dict.get on something that may not be a dict: AttributeError as Python / dict でないものの .get は Python と同じく AttributeError */
export function get(o: PyVal, k: string, dflt: PyVal = null): PyVal {
  if (!isDict(o)) throw new PyErr("AttributeError", `'${typeName(o)}' object has no attribute 'get'`);
  return o.has(k) ? o.get(k)! : dflt;
}
export function items(o: PyVal): [string, PyVal][] {
  if (!isDict(o)) throw new PyErr("AttributeError", `'${typeName(o)}' object has no attribute 'items'`);
  return [...o];
}
/** iter(x): list items, str characters, dict keys / list は要素、str は 1 字ずつ、dict は鍵 */
export function iter(v: PyVal): PyVal[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return [...v];
  if (isDict(v)) return [...v.keys()];
  throw new PyErr("TypeError", `'${typeName(v)}' object is not iterable`);
}
/** x in container / 包含 */
export function contains(container: PyVal, x: PyVal): boolean {
  if (isDict(container)) return typeof x === "string" ? container.has(x) : (hkey(x), false);
  if (Array.isArray(container)) return container.some((y) => pyEq(y, x));
  if (typeof container === "string") {
    if (typeof x !== "string") throw new PyErr("TypeError", `'in <string>' requires string as left operand, not ${typeName(x)}`);
    return container.includes(x);
  }
  throw new PyErr("TypeError", `argument of type '${typeName(container)}' is not a container or iterable`);
}

//   ── argparse（使う範囲）──
export type ArgSpec = { dest: string; flags?: string[]; flag?: boolean; required?: boolean };
type Hit = [ArgSpec | "help" | null, string, string | null, string | null];
/** argparse.ArgumentParser().parse_args(), as far as these tools use it: errors go to stderr with rc 2 / 使う範囲の argparse。誤りは stderr・rc 2 */
export function argparse(prog: string, argv: string[], specs: ArgSpec[], usage: string, help: string): Record<string, string | boolean | null> | number {
  const opts = new Map<string, ArgSpec | "help">([["-h", "help"], ["--help", "help"]]);
  for (const s of specs) for (const f of s.flags ?? []) opts.set(f, s);
  const name = (s: ArgSpec | "help"): string => (s === "help" ? "-h/--help" : s.flags ? s.flags.join("/") : s.dest);
  const err = (m: string): number => { process.stderr.write(`${usage}${prog}: error: ${m}\n`); return 2; };
  const tuples = (arg: string): Hit[] => {
    const out: Hit[] = [];
    const [pre, sep, ex] = arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), "=", arg.slice(arg.indexOf("=") + 1)] : [arg, null, null];
    if (arg[1] === "-") {
      for (const [o, s] of opts) if (o.startsWith(pre)) out.push([s, o, sep, ex]);
    } else {
      for (const [o, s] of opts) {
        if (o === arg.slice(0, 2)) out.push([s, o, "", arg.slice(2)]);
        else if (o.startsWith(pre)) out.push([s, o, sep, ex]);
      }
    }
    return out;
  };
  const classify = (arg: string): Hit[] | null => {
    if (!arg || arg[0] !== "-") return null;
    if (opts.has(arg)) return [[opts.get(arg)!, arg, null, null]];
    if (arg.length === 1) return null;
    const i = arg.indexOf("=");
    if (i >= 0 && opts.has(arg.slice(0, i))) return [[opts.get(arg.slice(0, i))!, arg.slice(0, i), "=", arg.slice(i + 1)]];
    const t = tuples(arg);
    if (t.length) return t;
    if (/^-\.?\d/.test(arg)) return null;
    if (arg.includes(" ")) return null;
    return [[null, arg, null, null]];
  };
  const kinds: (Hit[] | null | "--")[] = [];
  let dd = false;
  for (const a of argv) {
    if (!dd && a === "--") { dd = true; kinds.push("--"); continue; }
    kinds.push(dd ? null : classify(a));
  }
  const res: Record<string, string | boolean | null> = {};
  for (const s of specs) res[s.dest] = s.flag ? false : null;
  const seen = new Set<string>();
  const positionals = specs.filter((s) => !s.flags);
  const extras: string[] = [];
  let pos = 0;
  for (let i = 0; i < argv.length; i++) {
    const k = kinds[i];
    if (k === "--") continue;
    if (k === null) {
      if (pos < positionals.length) { res[positionals[pos].dest] = argv[i]; seen.add(positionals[pos].dest); pos++; } else extras.push(argv[i]);
      continue;
    }
    if (k.length > 1) return err(`ambiguous option: ${argv[i]} could match ${k.map((t) => t[1]).join(", ")}`);
    const [s, o, sep, ex] = k[0];
    if (s === null) { extras.push(argv[i]); continue; }
    if (s === "help" || s.flag) {
      //   "-hx" still shows the help; "--dry-run=x" and "-h=" are errors / "-hx" は help を出す。"--dry-run=x" と "-h=" は誤り
      if (ex !== null && !(o[1] !== "-" && ex !== "" && sep !== "=" && ex[0] !== "-")) {
        return err(`argument ${name(s)}: ignored explicit argument ${strRepr(ex)}`);
      }
      if (s === "help") { process.stdout.write(help); return 0; }
      res[s.dest] = true; seen.add(s.dest);
      continue;
    }
    if (ex !== null) { res[s.dest] = ex; seen.add(s.dest); continue; }
    let j = i + 1;
    while (j < argv.length && kinds[j] === "--") j++;
    if (j >= argv.length || kinds[j] !== null) return err(`argument ${name(s)}: expected one argument`);
    res[s.dest] = argv[j]; seen.add(s.dest);
    i = j;
  }
  const miss = specs.filter((s) => (s.flags ? s.required : true) && !seen.has(s.dest)).map((s) => name(s));
  if (miss.length) return err(`the following arguments are required: ${miss.join(", ")}`);
  if (extras.length) return err(`unrecognized arguments: ${extras.join(" ")}`);
  return res;
}

// ───────────────────────── ここから import_usage.py の本体 ─────────────────────────

const HERE = dirname(realpathSync(fileURLToPath(import.meta.url)));
const PLATFORM_DIR = join(dirname(HERE), "platform");

function dataDir(): string {
  const raw = pyStrip(process.env.SKILL_OPS_DATA ?? "");
  if (!raw) throw new SysExit("SKILL_OPS_DATA が未設定です。ログの保存先を環境変数で指定してください");
  const d = expandUser(pyPath(raw));
  mkdirs(d);
  return d;
}

export function loadPlatform(name: string): PyVal {
  let isFile = false;
  try { isFile = statSync(name === "" ? "." : name).isFile(); } catch { /* 無いなら PLATFORM_DIR を見る */ }
  const p = isFile ? pyPath(name) : pathJoin(PLATFORM_DIR, `${name}.json`);
  return pyLoads(readText(p));
}

/** epoch ミリ秒 / 秒 / ISO文字列 のいずれでも ISO 8601 UTC にする */
export function iso(ts: PyVal): string | null {
  if (typeof ts === "string") return ts;
  if (typeof ts === "number" || typeof ts === "boolean" || ts instanceof PyFloat) {
    // 10桁なら秒、13桁ならミリ秒。2001年以降を秒として解釈すると
    // ミリ秒の値が西暦58000年になるので、桁で見分ける
    const v = num(ts);
    const sec = v > 1e11 ? v / 1000 : v;
    //   datetime.fromtimestamp: the fraction is rounded half to even at µs / 端数は µs で偶数へ丸める
    if (!Number.isFinite(sec)) throw new PyErr(Number.isNaN(sec) ? "ValueError" : "OverflowError", Number.isNaN(sec) ? "Invalid value NaN (not a number)" : "cannot convert float infinity to integer");
    const cRound = (x: number): number => (x < 0 ? -Math.round(-x) : Math.round(x));   // C の round は 0 から遠い方へ
    let ip = Math.trunc(sec), fp = (sec - ip) * 1e6;
    const r = cRound(fp);
    fp = Math.abs(fp - r) === 0.5 ? 2 * cRound(fp / 2) : r;
    if (fp >= 1e6) { fp -= 1e6; ip += 1; } else if (fp < 0) { fp += 1e6; ip -= 1; }
    return isoUtc(BigInt(ip) * 1_000_000n + BigInt(fp));
  }
  return null;
}

// 取り込み元の欄 → usage.jsonl の欄。**粒度を保ったまま名前を変える**
export const RENAME: [string, string][] = [
  ["outcome", "turn_outcome"],      // ターンの成否。スキルの成否ではない
  ["elapsed_ms", "elapsed_ms"],     // ターンの時間。elapsed_sec に落とさない
];
// Claude Code の skillUsage は「回数と最終使用日」の形で、1行=1回ではない。
//   ts が無いので、そのままでは時系列の集計に入れない。
//   last_used_at (epoch ミリ秒) を ts に読み替え、usage_count は残す。
//   **1行が複数回を表すことは失わない** — 回数は count として持つ
const COUNT_FORM: [string, string][] = [["last_used_at", "ts"], ["usage_count", "count"]];
// **principal はここに入れない。** 生のメールアドレスが out に書き戻され、
//   usage.jsonl にそのまま残る。仮名化は principal_id で別に行う
export const PASS_THROUGH = ["skill", "scope", "session", "turn", "record_type",
  "turn_outcome",            // 実行系が最初から正しい名前で出す場合
  "outcome", "elapsed_sec",  // スキル自身の申告 (log_usage.py)
  "tokens", "model_calls", "tool_calls", "trigger",
  "used",          // 供給された行に付く。使われたかの真偽
  // 検出方式の版。**版が違う行は同じ意味ではない。**
  //   版を持たない行は古い検出器の産物で、実行系側が
  //   遡って押していない (正しい判断)。不明として扱う
  "detector",
  // どのエージェント実行体が動いたか (claude / codex / …)。
  //   実行系が持つ一級の概念。platform (供給元) とは別の層
  "harness",
  // 参照の経路 (exec / read)。**決定 (used) は変えないので
  //   計器の版は上がらない。** 後から絞り込むための識別情報
  "via"];


// 供給の記録か、使用の記録か。**これを混ぜると判定が壊れる。**
//   全スキルが毎ターン供給される実行系では、
//     co-occurrence  どの組み合わせも100%になり、閾値80%を必ず超える
//     dead skill     どのスキルも件数が同じになり、永久にゼロ件
//   どちらも「使われたか」を問うているのに、供給は「使えたか」しか言わない
function recordType(rec: PyDict): PyVal {
  // 出す側が明示していればそれに従う。推測は最後の手段
  if (truthy(get(rec, "record_type"))) return rec.get("record_type")!;
  // スキル自身の申告 (log_usage.py) には trigger か outcome がある。
  // 供給の記録には無い。
  // 供給の行に used が付いていれば、その行が分母と分子の両方を持つ
  if (rec.has("used")) return "supply+use";
  return rec.has("trigger") || rec.has("outcome") ? "use" : "supply";
}


// **principal は個人情報 (メールアドレス)。** 分母を数えるのに必要だが、
//   値そのものは要らない。取り込みの時点で仮名化し、生値は保存しない。
//   **匿名化ではない** — 同じ人が同じ id になる (数えるために必要)。
//   収集側で salt を残したまま「匿名化した」と言わないのと同じ区別 (docs/06)
// **鍵付きの HMAC（2026-12-10、rust-idp の指摘とオーナーさんの了承）。** それまでは鍵なしの sha256 で、メールアドレスの候補
//   （社員の名簿など）を持つ人なら同じ計算で突き合わせて元の人に戻せた。鍵は監査ログを送る道具（mask_log.ts）と同じ塩
//   <state dir>/send-salt（無ければ初回に 32 byte の乱数を hex で、mode 600 で作る）。表示しない・出力にも repo にも書かない。
//   鍵を替えると仮名も変わり、週ごとの集計で同じ人が替えた週から別人に数えられる
//   **目的ごとの子の鍵**（同じ日、rust-idp の勧め）: 塩をそのまま使わず、HMAC(塩, PSEUDONYM_LABEL) で取り込み用の鍵を作る。
//   塩の file は 1 つのまま、監査ログの側の仮名と同じ鍵では計算しない（塩を持つ人でも、片方の計算をもう片方に使い回せない）
//   Keyed HMAC since 2026-12-10: the unkeyed sha256 could be reversed by anyone holding a list of candidate addresses. The key is derived
//   from the send tool's salt for this purpose only (HMAC(salt, PSEUDONYM_LABEL)); changing the salt changes every pseudonym
export function pseudonymKeyPath(): string {
  const dir = process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "maynae");
  return join(dir, "send-salt");
}
export const PSEUDONYM_LABEL = "maynae/import_usage/pseudonym/v1";
let pseudonymKeyCache: Buffer | null = null;
function pseudonymKey(): Buffer {
  if (pseudonymKeyCache) return pseudonymKeyCache;
  const path = pseudonymKeyPath();
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    const fd = openSync(path, fsc.O_WRONLY | fsc.O_CREAT | fsc.O_EXCL, 0o600);
    try { writeSync(fd, randomBytes(32).toString("hex")); } finally { closeSync(fd); }
  }
  const key = readFileSync(path, "utf-8").trim();
  if ([...key].length < 32) throw new Error(`salt: ${path} is shorter than 32 characters / 塩が 32 字より短い`);
  return (pseudonymKeyCache = createHmac("sha256", Buffer.from(key, "utf-8")).update(PSEUDONYM_LABEL, "utf-8").digest());
}
export function pseudonymize(value: PyVal): string {
  return "p_" + createHmac("sha256", pseudonymKey()).update(pyStr(value), "utf-8").digest("hex").slice(0, 12);
}


// **ts で切ってよい欄と、そうでない欄がある（実行系の実装 2026-08-15）。**
//   meta 行が分類を持つ。
//     stamped    行の ts に支配される。書き込み時に監査行へ焼き込まれる
//     generated  **meta_version に支配される。** 生成器が毎回すべて計算し直す
//                → 行の ts は無関係。ts の刃を入れると**正しい行が落ちる**
//   2026-08-14 に used へ field_valid_from を入れて、まさにそれをやった。
//   設定の誤りとして読み込み時に落とす
export function checkValidFrom(validFrom: PyVal, generated: PyVal): void {
  const a = truthy(validFrom) ? iter(validFrom) : [];
  const g = new Set((truthy(generated) ? iter(generated) : []).map(hkey));
  const bad = pySorted(uniq(a.filter((x) => g.has(hkey(x)))));
  if (bad.length) {
    throw new SysExit(
      `field_valid_from に生成される欄が指定されている: ${pyJoin(", ", bad)}\n`
      + "  **これらは行の ts ではなく生成器の版に支配される。**\n"
      + "  ts で切ると、修正後に取った写しの正しい行まで落ちる。\n"
      + "  版で扱うこと (meta_version)。**設定を直すまで実施しない。**");
  }
}
/** set(xs) keeping the first of equal items / 等しいものは最初の 1 つを残す */
export function uniq(xs: PyVal[]): PyVal[] {
  const m = new KeyMap<null>();
  for (const x of xs) if (!m.has(x)) m.set(x, null);
  return m.keys();
}


/**
 * **文字列で比べない。** 表記が混ざると両方向に誤る（2026-08-15、追試の指摘）。
 *
 *   'T' (0x54) と ' ' (0x20)   '2026-08-14 05:37' < '2026-08-14T01:00' が真になる
 *   '.' (0x2e) と 'Z' (0x5a)   '…22:47:00.5+00:00' < '…22:47:00Z' が真になる
 *
 * 実測で両方向の誤りを確認した。いまの宣言は表記が揃っているので発火して
 * いなかったが、Z 表記が1つ混ざれば壊れる。
 */
function toDt(v: PyVal): bigint | null {
  if (!truthy(v)) return null;
  let t = pyStrip(pyStr(v)).replaceAll("Z", "+00:00");
  // **順序に注意。** 先に ' ' を 'T' にすると ' UTC' が消せなくなる
  for (const suf of [" UTC", " GMT"]) {
    if (t.endsWith(suf)) t = t.slice(0, -suf.length) + "+00:00";
  }
  if (t.includes(" ") && !t.includes("T")) t = t.replace(" ", "T");
  try {
    return fromIsoformat(t);
  } catch (e) {
    if (e instanceof PyErr && e.pyType === "ValueError") return null;
    throw e;
  }
}


/**
 * 知っている欄だけを通す。**知らない欄は落とすが、黙っては落とさない。**
 * 出す側が名前を変えたときに気づけないと、判定が静かに未実施になる。
 * 実際に起きた (2026-08-13): 実行系が outcome を turn_outcome に直した結果、
 * 許可一覧に無い名前になり、ターン失敗率が黙って未実施に落ちた
 */
export function normalize(rec0: PyVal, source: PyVal, validFrom: PyVal = null): [PyDict, Set<string>, Set<string>, Set<string>] {
  if (!isDict(rec0)) throw new PyErr("AttributeError", `'${typeName(rec0)}' object has no attribute 'get'`);
  let rec = rec0;
  const out: PyDict = new Map<string, PyVal>([["source", source], ["record_type", recordType(rec)]]);
  if (rec.has("principal")) {
    // 生値は out に入れない。**分母を数えるのに値は要らない**
    out.set("principal_id", pseudonymize(rec.get("principal")!));
  }
  if (rec.has("scope")) {
    // **scope の値にも個人情報が入る。** personal:<メールアドレス> の形。
    //   出力の検査を書いた直後に実物が引っかかった (2026-08-14)。
    //   種別 (personal / org) だけ残し、識別子は仮名化する
    const raw = pyStr(rec.get("scope")!);
    const i = raw.indexOf(":");
    const [kind, ident] = i >= 0 ? [raw.slice(0, i), raw.slice(i + 1)] : [raw, ""];
    rec = new Map(rec);
    // **区切りが無いときこそ仮名化する。** 契約上は personal:… の形だが、
    //   裸の値が来たときに素通しでは、防御コードの意味が無い
    rec.set("scope", ident ? `${kind}:${pseudonymize(ident)}` : pseudonymize(raw));
  }
  const t = iso(get(rec, "ts"));
  if (t) out.set("ts", t);
  for (const k of PASS_THROUGH) if (rec.has(k)) out.set(k, rec.get(k)!);
  for (const [src, dst] of RENAME) if (rec.has(src) && !out.has(dst)) out.set(dst, rec.get(src)!);
  for (const [src, dst] of COUNT_FORM) if (rec.has(src) && !out.has(dst)) out.set(dst, dst === "ts" ? iso(rec.get(src)!) : rec.get(src)!);
  const known = new Set([...PASS_THROUGH, ...RENAME.map((r) => r[0]), ...COUNT_FORM.map((r) => r[0]), "ts", "principal"]);
  const dropped = new Set([...rec.keys()].filter((k) => !known.has(k)));
  // **この仕組みは「書き込み時に焼き込まれる欄」にしか使えない。**
  //   行の ts で切るので、値が行の時刻に凍っている必要がある。
  //   毎回計算し直される派生値 (used など) には使えない — そちらは
  //   行の ts ではなく**写しを取った時刻**に依存する（実行系の訂正 2026-08-15）
  // **欄には「いつから信用できるか」がある。** 導入前の期間は固定値が
  //   入っていることがあり、値の形は正しいまま中身が実態を表さない。
  //   detector と違い、欄の有無では分離できない (実行系からの申告
  //   2026-08-14: via は導入前 "exec" 固定で、実際は read の可能性)
  const masked = new Set<string>();
  const unjudged = new Set<string>();
  for (const [field, bound] of truthy(validFrom) ? items(validFrom) : []) {
    if (!out.has(field)) continue;
    if (!truthy(get(out, "ts"))) {
      // **ts が無いなら判定できない。落とさない。**
      //   落とすと下流から「分析器が伏せた」と「元々供給されなかった」が
      //   区別できなくなる（2026-08-15、追試で指摘された）。
      //   不在を黙って作らない、という自分の規約の違反だった
      unjudged.add(field);
      continue;
    }
    const a = toDt(out.get("ts")!), bd = toDt(bound);
    if (a === null || bd === null) {
      unjudged.add(field);
      continue;
    }
    if (a < bd) {
      out.delete(field);
      masked.add(field);
    }
  }
  return [out, dropped, masked, unjudged];
}


// **書き込みの境界で最後に見る。** 出力 (summary) 側の検査だけでは、
//   usage.jsonl に落ちる生値を捕まえられない。実際に principal が
//   すり抜けた（レビュー指摘 2026-08-14）。欄が増えたときの最後の網
export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;


function assertNoPii(rec: PyDict): PyDict {
  const hit = pyDumps(rec).match(EMAIL_RE) ?? [];
  if (hit.length) {
    const keys = pySorted([...rec].filter(([, v]) => new RegExp(EMAIL_RE.source).test(pyStr(v))).map(([k]) => k));
    throw new SysExit(
      `保存しようとした記録に個人情報が含まれる: ${hit.length} 件\n`
      + "  仮名化を通っていない欄がある。**書き込みを中止した。**\n"
      + `  欄: ${pyRepr(keys)}`);
  }
  return rec;
}


/**
 * 網羅性について言えることを言う。
 * **行数から打ち切りは判定できない。** 供給の記録は1レコードが
 * 供給スキル数だけ行に展開されるので、上限 (元レコード数) と行数は一致しない。
 * 以前ここで「10000行ちょうどなら打ち切り」と判定していたが、
 * 測る対象が違っていた。判定できないなら、できないと言う
 */
export function noteTruncation(ul: PyVal, nRows: number): void {
  const t0 = get(truthy(ul) ? ul : new Map(), "truncation");
  const t = truthy(t0) ? t0 : new Map();
  if (truthy(get(t, "signalled"))) return;
  const lim = get(t, "source_limit");
  if (!truthy(lim)) return;
  // 1レコードは供給スキル数だけ行になるので **行数 >= レコード数**。
  //   したがって行数が上限に届いていなければ、レコードも届いていない。
  //   ここまでは言い切れる。毎回「確かめられない」と出すと、
  //   本当に危ないときに読み飛ばされる (SRE でいうアラート疲れ)
  if (pyLt(nRows, lim)) return;
  print(`網羅性      確かめられない。${nRows} 行で、元レコードの上限 ${pyStr(lim)} 件に届いている可能性がある`);
  print("            実行系は打ち切りを知らせない。期間を狭めて取り直すこと");
}


/** 同じ出来事を二度数えないための鍵。窓を重ねて取り出しても増えない */
function key(rec: PyVal): string {
  return tupleKey(get(rec, "session"), get(rec, "turn"), get(rec, "skill"), get(rec, "ts"));
}

const USAGE = "usage: import_usage.mts [-h] --platform PLATFORM [--dry-run] path\n";
const HELP = `${USAGE}
positional arguments:
  path                 実行系から取り出したファイル (JSONL)

options:
  -h, --help           show this help message and exit
  --platform PLATFORM
  --dry-run
`;

export function main(argv: string[] = process.argv.slice(2)): number {
  return finish(() => {
    const a = argparse("import_usage.mts", argv, [
      { dest: "path" }, { dest: "platform", flags: ["--platform"], required: true }, { dest: "dry_run", flags: ["--dry-run"], flag: true },
    ], USAGE, HELP);
    if (typeof a === "number") return a;
    const path = a.path as string, platform = a.platform as string;

    let prof: PyVal;
    try {
      prof = loadPlatform(platform);
    } catch (e) {
      if (isOSError(e) || isValueError(e)) throw new SysExit(`platform プロファイルを読めない: ${platform} (${(e as Error).message})`);
      throw e;
    }
    const ul = get(prof, "usage_log", new Map());

    let raw: PyVal[];
    try {
      raw = lines(readText(path, true)).filter((l) => pyStrip(l)).map(pyLoads);
    } catch (e) {
      if (isOSError(e) || isValueError(e)) throw new SysExit(`取り込み元を読めない: ${path} (${(e as Error).message})`);
      throw e;
    }
    if (!raw.length) throw new SysExit(`${path} は空。取り込むものが無い`);

    // 形の確認。パッチが当たっていない qm は、エラーにならず
    //   通常の監査 JSON を返す (platform/qm.json の requires を参照)
    if (!contains(raw[0], "skill")) {
      throw new SysExit("skill 欄が無い。usage_log 形式ではない可能性がある。\n"
        + `  先頭行の欄: ${pyRepr(pySorted(iter(raw[0])))}\n`
        + `  ${pyStr(get(ul, "source", ""))} を確認すること`);
    }

    const log = pathJoin(dataDir(), "usage.jsonl");
    const existing: PyVal[] = [];
    if (existsSync(log)) {
      for (const l of lines(readText(log, true))) {
        if (pyStrip(l)) {
          try {
            existing.push(pyLoads(l));
          } catch (e) {
            if (!isValueError(e)) throw e;
          }
        }
      }
    }
    const seen = new Set(existing.map(key));

    const added: PyDict[] = [];
    let dup = 0;
    const droppedAll = new Set<string>();
    for (const r of raw) {
      const [n, dropped] = normalize(r, get(prof, "platform", platform), get(truthy(ul) ? ul : new Map(), "field_valid_from"));
      assertNoPii(n);   // **保存する直前に見る。** 出力側の検査では届かない
      for (const d of dropped) droppedAll.add(d);
      if (seen.has(key(n))) {
        dup += 1;
        continue;
      }
      seen.add(key(n));
      added.push(n);
    }

    // 何が入って、何が入らなかったか
    const present = new Set<string>();
    for (const n of added) for (const k of n.keys()) present.add(k);
    const em = get(ul, "emitted");
    const av = truthy(em) ? em : get(ul, "available");
    const declared = uniq(truthy(av) ? iter(av) : []);
    const renamed = new Set(RENAME.map((r) => r[0]));
    const missing = pySorted(declared.filter((x) => !(typeof x === "string" && (present.has(x) || renamed.has(x)))));
    print(`取り込み元  ${path}  ${raw.length} 行`);
    print(`platform    ${pyStr(get(prof, "platform"))}`);
    print(`新規        ${added.length} 行 / 重複 ${dup} 行`);
    if (droppedAll.size) {
      print(`落とした欄  ${pySorted(droppedAll).join(", ")}`);
      print("            知らない名前は取り込まない。出す側が名前を変えたなら PASS_THROUGH に足すこと");
    }
    if (missing.length) {
      print(`欠けている  ${pyJoin(", ", missing)}`);
      print("            プロファイルは出せると宣言している。出力側かパッチの状態を確認すること");
    }
    noteTruncation(ul, raw.length);

    if (a.dry_run) {
      print("\n--dry-run のため書き込まない");
      return 0;
    }
    appendFileSync(log, added.map((n) => pyDumps(n) + "\n").join(""), "utf-8");
    print(`\n→ ${log} に追記した`);
    return 0;
  });
}

const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
