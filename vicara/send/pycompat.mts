// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Python's json, str.strip, sorted and text files, as send/ uses them (moved from the Python tools, P2's last step, 2026-11-17).
// send/ が使う Python の json・str.strip・sorted・文字の file の読み方（Python の道具から移した。P2 の最後、2026-11-17）。
//
// Why a parser of our own and not JSON.parse / 自前で読む理由:
//   - JSON.parse loses `1.0` vs `1` (Python keeps the float and writes `1.0` back), and big integers.
//     JSON.parse は `1.0` と `1` を区別しない（Python は小数のまま `1.0` と書き戻す）。大きな整数も丸める
//   - a JS object puts integer-like keys first; a Python dict keeps the order of the text (Map here).
//     JS の object は整数のような鍵を先に並べ替える。Python の dict は文の順（ここでは Map）
//   - Python accepts NaN, Infinity and -Infinity. / Python は NaN・Infinity・-Infinity を受ける
// The scanner follows the C scanner of Python's _json (plugins/vicara/skills/ratchet-tools/scripts/cc_logs.mts has the same,
// with Python's error words; here only "it is not JSON" matters).
// 読み方は Python の _json（C）に合わせる（cc_logs.mts にも同じものが誤りの文面つきで在る。ここでは「JSON でない」だけが要る）
import { closeSync, openSync, readSync } from "node:fs";

/** An int or float read from JSON, kept as Python would write it back / JSON から読んだ数。Python が書き戻す字のまま持つ */
export class PyNum {
  readonly text: string;
  constructor(text: string) { this.text = text; }
}
export type PyJ = null | boolean | PyNum | string | PyJ[] | Map<string, PyJ>;

export class NotJson extends Error {}

const JWS = " \t\n\r";
const INT_MAX_DIGITS = 4300;   // sys.get_int_max_str_digits(): a longer int is a ValueError / これより長い整数は ValueError

/** repr(float) / Python の float の repr（最短の桁。指数は decpt が (-4, 16] の外のとき） */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (!Number.isFinite(x)) return x > 0 ? "Infinity" : "-Infinity";   // json.dumps の字 / as json.dumps writes them
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, ex] = x.toExponential().split("e");
  const exp = Number(ex);
  const neg = mant.startsWith("-");
  const digits = mant.replace("-", "").replace(".", "");
  let body: string;
  if (exp >= -4 && exp < 16) {
    if (exp >= 0) body = `${digits.slice(0, exp + 1).padEnd(exp + 1, "0")}.${digits.slice(exp + 1) || "0"}`;
    else body = `0.${"0".repeat(-exp - 1)}${digits}`;
  } else {
    body = (digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits) + `e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return (neg ? "-" : "") + body;
}

const NUM = /(-?(?:0|[1-9][0-9]*))(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;

/** json.loads(text): throws NotJson where Python raises ValueError / Python が ValueError を出す所で NotJson を投げる */
export function loads(text: string): PyJ {
  const s = text;
  if (s.charCodeAt(0) === 0xfeff) throw new NotJson("Unexpected UTF-8 BOM");
  const ws = (i: number): number => { while (i < s.length && JWS.includes(s[i])) i++; return i; };
  const fail = (what: string, i: number): never => { throw new NotJson(`${what} (char ${i})`); };
  const ESC: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
  const hex4 = (i: number): number => {
    const h = s.slice(i, i + 4);
    return /^[0-9A-Fa-f]{4}$/.test(h) ? parseInt(h, 16) : fail("Invalid \\uXXXX escape", i);
  };
  function str(i: number): [string, number] {   // i: after the opening quote / 開きの引用符の次
    let out = "";
    for (;;) {
      let j = i;
      while (j < s.length && s[j] !== '"' && s[j] !== "\\" && s.charCodeAt(j) >= 0x20) j++;
      if (j >= s.length) fail("Unterminated string", i);
      out += s.slice(i, j);
      if (s[j] === '"') return [out, j + 1];
      if (s[j] !== "\\") fail("Invalid control character", j);
      const e = s[j + 1];
      if (e === undefined) fail("Unterminated string", j);
      if (e !== "u") {
        if (!Object.hasOwn(ESC, e)) fail("Invalid \\escape", j);
        out += ESC[e];
        i = j + 2;
        continue;
      }
      let u = hex4(j + 2);
      i = j + 6;
      if (u >= 0xd800 && u <= 0xdbff && s[i] === "\\" && s[i + 1] === "u") {
        const u2 = hex4(i + 2);
        if (u2 >= 0xdc00 && u2 <= 0xdfff) { u = 0x10000 + (((u - 0xd800) << 10) | (u2 - 0xdc00)); i += 6; }
      }
      out += String.fromCodePoint(u);
    }
  }
  function value(i: number): [PyJ, number] {
    const c = s[i];
    if (c === '"') return str(i + 1);
    if (c === "{") {
      const m = new Map<string, PyJ>();
      i = ws(i + 1);
      if (s[i] === "}") return [m, i + 1];
      for (;;) {
        if (s[i] !== '"') fail("Expecting property name", i);
        let k: string, v: PyJ;
        [k, i] = str(i + 1);
        i = ws(i);
        if (s[i] !== ":") fail("Expecting ':'", i);
        [v, i] = value(ws(i + 1));
        m.set(k, v);   // a repeated key keeps its first place and takes the last value, as a dict / 重なる鍵は最初の位置・最後の値（dict と同じ）
        i = ws(i);
        if (s[i] === "}") return [m, i + 1];
        if (s[i] !== ",") fail("Expecting ','", i);
        i = ws(i + 1);
      }
    }
    if (c === "[") {
      const a: PyJ[] = [];
      i = ws(i + 1);
      if (s[i] === "]") return [a, i + 1];
      for (;;) {
        let v: PyJ;
        [v, i] = value(i);
        a.push(v);
        i = ws(i);
        if (s[i] === "]") return [a, i + 1];
        if (s[i] !== ",") fail("Expecting ','", i);
        i = ws(i + 1);
      }
    }
    if (s.startsWith("null", i)) return [null, i + 4];
    if (s.startsWith("true", i)) return [true, i + 4];
    if (s.startsWith("false", i)) return [false, i + 5];
    NUM.lastIndex = i;
    const m = NUM.exec(s);
    if (m) {
      const end = i + m[0].length;
      if (m[2] || m[3]) return [new PyNum(floatRepr(Number(m[0]))), end];
      const digits = m[1].replace("-", "");
      if (digits.length > INT_MAX_DIGITS) fail("Exceeds the limit for integer string conversion", i);
      return [new PyNum(digits === "0" ? "0" : m[1]), end];   // int("-0") is 0 / int("-0") は 0
    }
    if (s.startsWith("NaN", i)) return [new PyNum("NaN"), i + 3];
    if (s.startsWith("Infinity", i)) return [new PyNum("Infinity"), i + 8];
    if (s.startsWith("-Infinity", i)) return [new PyNum("-Infinity"), i + 9];
    return fail("Expecting value", i);
  }
  const [v, end] = value(ws(0));
  if (ws(end) !== s.length) fail("Extra data", end);
  return v;
}

/** sorted() on str: by code point, not by UTF-16 unit / 符号位置の順（UTF-16 の単位の順ではない） */
export function cpCompare(a: string, b: string): number {
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d) return d;
  }
  return x.length - y.length;
}
export const pySorted = (xs: Iterable<string>): string[] => [...xs].sort(cpCompare);

const jstr = (s: string, ascii: boolean): string => '"' + s.replace(ascii ? /["\\\x00-\x1f\x7f-￿]/g : /["\\\x00-\x1f]/g, (c) => (
  { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f" } as Record<string, string>)[c]
  ?? "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + '"';

export type DumpOpts = { sortKeys?: boolean; ensureAscii?: boolean; indent?: number };
type Dumpable = PyJ | number | Dumpable[] | Map<string, Dumpable> | { [k: string]: Dumpable };

/** json.dumps(v, ...). Separators are Python's defaults: ", " and ": " without indent, "," and ": " with it.
 *  ensureAscii defaults to true, as in Python. A plain object is a dict in its key order; a JS number is an int or a float.
 *  区切りは Python の既定（indent 無しは ", " と ": "、有りは "," と ": "）。ensureAscii の既定は Python と同じく true */
export function dumps(v: Dumpable, o: DumpOpts = {}, level = 0): string {
  const ascii = o.ensureAscii ?? true;
  if (v === null) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (v instanceof PyNum) return v.text;
  if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) < 2 ** 53 ? String(v) : floatRepr(v);
  if (typeof v === "string") return jstr(v, ascii);
  let items: string[];
  if (Array.isArray(v)) items = v.map((x) => dumps(x, o, level + 1));
  else {
    let pairs: [string, Dumpable][] = v instanceof Map ? [...v] : Object.entries(v);
    if (o.sortKeys) pairs = pairs.sort((a, b) => cpCompare(a[0], b[0]));
    items = pairs.map(([k, x]) => `${jstr(k, ascii)}: ${dumps(x, o, level + 1)}`);
  }
  const [open, close] = Array.isArray(v) ? ["[", "]"] : ["{", "}"];
  if (!items.length) return open + close;
  if (o.indent === undefined) return open + items.join(", ") + close;
  const pad = "\n" + " ".repeat(o.indent * (level + 1));
  return open + pad + items.join("," + pad) + "\n" + " ".repeat(o.indent * level) + close;
}

//   str.isspace(): the C0 separators \x1c-\x1f and \x85 are space to Python, not to String.trim; \ufeff is the other way round
//   Python の空白。\x1c-\x1f と \x85 は Python では空白で String.trim では違う。\ufeff は逆
const PY_SPACE = "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "g");
/** str.strip() */
export const pyStrip = (s: string): string => s.replace(STRIP, "");

/** The chunk size for reading text files. Only tests make it small (VICARA_READ_CHUNK, e.g. 7 bytes, to split letters and \r\n
 *  across chunks) / 文字の file を読む塊の大きさ。小さくするのは試験だけ（VICARA_READ_CHUNK。例 7 byte で字や \r\n を塊の境で割る） */
export const readChunk = (): number => {
  const n = Number(process.env.VICARA_READ_CHUNK);
  return Number.isInteger(n) && n > 0 ? n : 1 << 20;
};

/** The lines of open(p, encoding="utf-8", errors="replace"), read in fixed-size chunks so a file larger than a JS string still
 *  goes through (the live gate log is 264MB here and 510MB on amate): a BOM is kept, a bad byte becomes U+FFFD, \r\n and \r
 *  become \n, each line keeps its \n, and a last line without one is still a line. The file is opened at once (a missing file
 *  stops here, as open() does); the lines come one at a time.
 *  open(p, encoding="utf-8", errors="replace") の行。固定の大きさの塊で読むので、JS の文字列の上限より大きい file も通る（生きた門の
 *  記録はこの Mac で 264MB、amate で 510MB）。BOM は残し、壊れた byte は U+FFFD、\r\n と \r は \n にし、行は \n を持ったまま、改行の無い
 *  最後の行も 1 行。file はその場で開き（無ければ open() と同じくここで止まる）、行は 1 つずつ出す */
export function textLines(p: string, chunk = readChunk()): Iterable<string> {
  const fd = openSync(p, "r");
  function* lines(): Generator<string> {
    const dec = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
    const buf = Buffer.alloc(chunk);
    let rest = "";       // text after the last \n / 最後の \n より後
    let cr = false;      // the text so far ended with \r: a \n first in the next piece belongs to it / 直前が \r で終わった
    try {
      for (;;) {
        const n = readSync(fd, buf, 0, chunk, null);
        let t = n ? dec.decode(buf.subarray(0, n), { stream: true }) : dec.decode();
        if (t) {   // an empty piece (a letter still split) leaves cr as it is / 空（字が割れたまま）なら cr はそのまま
          if (cr && t.startsWith("\n")) t = t.slice(1);
          cr = t.endsWith("\r");
        }
        rest += t.replace(/\r\n?/g, "\n");
        let i: number;
        while ((i = rest.indexOf("\n")) >= 0) { yield rest.slice(0, i + 1); rest = rest.slice(i + 1); }
        if (!n) break;
      }
      if (rest) yield rest;
    } finally {
      closeSync(fd);
    }
  }
  return lines();
}

/** The tail of Python's `$`: it also matches before one newline at the end / Python の `$` は末尾の改行 1 つの前でも合う */
export const PY_END = "\\n?$";

/** A small argparse: positionals, `--name value`, `--name=value`, a unique prefix of a name, and flags.
 *  Errors go to stderr with exit 2, as argparse does (the words differ).
 *  小さな argparse。位置・`--名 値`・`--名=値`・一意な前方一致・旗。誤りは argparse と同じく stderr に出して 2 で終える（文面は違う） */
export function parseArgs(argv: string[], prog: string, positionals: string[], options: Record<string, string | null | false>): Record<string, string | boolean | null> {
  const out: Record<string, string | boolean | null> = { ...options };
  const usage = `usage: ${prog} ${[...Object.keys(options).map((k) => `[--${k}${options[k] === false ? "" : " " + k.toUpperCase()}]`), ...positionals].join(" ")}`;
  const die = (msg: string): never => { process.stderr.write(`${usage}\n${prog}: error: ${msg}\n`); process.exit(2); };
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") { process.stdout.write(usage + "\n"); process.exit(0); }
    if (!a.startsWith("--") || a === "--") { if (a.startsWith("-") && a.length > 1 && a !== "--") die(`unrecognized arguments: ${a}`); if (a !== "--") pos.push(a); continue; }
    const eq = a.indexOf("=");
    const name = (eq < 0 ? a : a.slice(0, eq)).slice(2);
    const hits = Object.hasOwn(options, name) ? [name] : Object.keys(options).filter((k) => k.startsWith(name));
    if (hits.length !== 1) die(hits.length ? `ambiguous option: --${name}` : `unrecognized arguments: ${a}`);
    const k = hits[0];
    if (options[k] === false) { if (eq >= 0) die(`argument --${k}: ignored explicit argument`); out[k] = true; continue; }
    if (eq >= 0) { out[k] = a.slice(eq + 1); continue; }
    if (i + 1 >= argv.length || (argv[i + 1].startsWith("-") && argv[i + 1].length > 1)) die(`argument --${k}: expected one argument`);
    out[k] = argv[++i];
  }
  if (pos.length < positionals.length) die(`the following arguments are required: ${positionals.slice(pos.length).join(", ")}`);
  if (pos.length > positionals.length) die(`unrecognized arguments: ${pos.slice(positionals.length).join(" ")}`);
  positionals.forEach((p, i) => { out[p] = pos[i]; });
  return out;
}
