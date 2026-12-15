// The one reader of the topology data, and the maker of the forms people read (rewritten from scripts/topology_data.py, P4, 2026-11-11).
// 繋ぎの正本を読む唯一の読み手、そして人が読む形を作る器（scripts/topology_data.py から書き直した。P4、2026-11-11）。
//
//   **The Python one was deleted on 2026-11-14.** tests/test_topology_data.ts holds this CLI to what the Python one wrote on a made-up
//   data/ (tests/topology_data_py/) and to the committed .md files.
//   **Python 版は 2026-11-14 に消した。** tests/test_topology_data.ts が、作り物の data/ で Python 版の書いたもの
//   （tests/topology_data_py/）と、commit した .md を、この CLI に求める。
//
//   **No kind name is written here.** data/kinds.json is the roster; this module only walks it. A new kind needs no line here.
//   **種別名をここに書かない。** data/kinds.json が名簿で、この器はそれを回すだけ。種別を足しても、ここは 1 行も直さない。
//
//     kinds()                 the roster (keys starting with "_" dropped) / 種別の名簿（"_" で始まる鍵は落とす）
//     load(kind)              the items of a kind ("_why" dropped) / その種別の項目（"_why" は落とす）
//     why(kind)               the lines people read, put at the head of the made file / 人が読む説明。生成物の冒頭に置く
//     get(kind, id)           one item, or null / 1 件。無ければ null
//     ids(kind)               ids in number order (E2 before E10) / 番号の順の ID（E10 が E2 の前に来ない）
//     gaps(kind)              missing numbers, for kinds with a prefix / 通番の欠番（接頭辞を持つ種別だけ）
//     holes(kind)             [id, column] pairs whose required column is empty / 必須の欄が空の [ID, 欄] の組
//     cross(a, b, field)      [key, value] pairs of a whose field points at no item of b / a の欄が b に無い項目を指す [鍵, 値] の組
//     docs() / docRel(id) / docPath(id, root)   the register of documents (role "doc") / 文書の登録簿（role "doc"）
//     render(kind)            the markdown people read (made, never written by hand) / 人が読む markdown（生成物。手で書かない）
//     missing()               kinds whose JSON is not there yet / JSON がまだ無い種別
//     main()                  writes data/<file>.md for every kind it can, and counts the rest / 出せる種別の .md を書き、残りを数える
//
//   The Python names doc_rel / doc_path are exported too (doc_rel = docRel, doc_path = docPath) so a test moved from the contract
//   test can keep `_TD.doc_path(...)` as `TD.doc_path(...)`.
//   Python の名前 doc_rel・doc_path も出す（docRel・docPath と同じ物）。契約試験から移す試験が `_TD.doc_path(...)` を
//   `TD.doc_path(...)` と書き換えるだけで済むように。
//
//   **Where it differs from Python** (each is checked or guarded in the test):
//   **Python との違い**（どれも試験で見るか、守りを置いた）:
//     - JSON.parse puts integer-like keys ("1", "42") first; Python keeps file order. The data has none (the test checks).
//       JSON.parse は整数のような鍵（"1"・"42"）を先頭に並べ替える。Python は file の順。data には無い（試験が見る）。
//     - A number written 1.0 in JSON reads back as 1 here (Python prints "1.0"); integers past 2^53 lose digits. The data has only
//       small integers.
//       JSON の 1.0 はここでは 1 になる（Python は "1.0" と出す）。2^53 を超える整数は桁を失う。data にあるのは小さい整数だけ。
//     - The display width (wide = 2) uses a table of East Asian Width W/F copied from Python 3.14's unicodedata (Unicode 16.0.0).
//       Another Python with another Unicode may count a few new characters differently.
//       表示の幅（全角 = 2）は Python 3.14 の unicodedata（Unicode 16.0.0）から写した East Asian Width の W・F の表で数える。
//       Unicode の版が違う Python では、新しい字の幅がずれうる。
//     - Python's repr() of a str (used for the width of a list cell, as Python does) is written here; "printable" follows the
//       Unicode tables of this node.
//       Python の str の repr()（Python と同じく、list の欄の幅に使う）をここに書いた。「印字できる字」はこの node の Unicode の表に従う。
//     - Errors are Error objects with Python's words, not KeyError / TypeError classes.
//       誤りは Python と同じ文面の Error で投げる（KeyError・TypeError の型ではない）。
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

type Row = Record<string, unknown>;
type Kind = { label: string; prefix: string; file: string; columns: string[]; layout?: string; required?: string[];
  role?: string; doc: string; [k: string]: unknown };

export const HERE = dirname(fileURLToPath(import.meta.url));
export const DATA = join(dirname(HERE), "data");

//   **Read once.** A test may put a fake in place of a file and take it out again (the contract test does this with _TD._CACHE).
//   **一度だけ読む。** 試験は file の代わりに偽物を置き、あとで戻してよい（契約試験が _TD._CACHE でしていること）。
export const _CACHE = new Map<string, any>();

/** Read a JSON in data/, once / data/ の JSON を読む。一度だけ */
export function _read(name: string): any {
  if (!_CACHE.has(name)) _CACHE.set(name, JSON.parse(readFileSync(join(DATA, name), "utf-8")));
  return _CACHE.get(name);
}

const dropUnderscore = <T,>(d: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("_")));

/** The roster of kinds. "_why" is dropped (it is for people, not a kind) / 種別の名簿。"_why" は落とす */
export function kinds(): Record<string, Kind> { return dropUnderscore(_read("kinds.json")) as Record<string, Kind>; }

function kindOf(kind: string): Kind {
  const ks = kinds();
  if (!Object.hasOwn(ks, kind)) throw new Error(`KeyError: '${kind}'`);
  return ks[kind];
}

/** The items of a kind. "_why" is dropped / その種別の項目。"_why" は落とす */
export function load(kind: string): Record<string, Row> {
  const ks = kinds();
  if (!Object.hasOwn(ks, kind)) throw new Error(`名簿に無い種別: ${kind}（在るのは ${pyRepr(Object.keys(ks).sort(cmpCp))}）`);
  return dropUnderscore(_read(ks[kind].file)) as Record<string, Row>;
}

/** The lines people read, put at the head of the made file / 人が読む説明。生成物の冒頭に置く */
export function why(kind: string): string[] {
  const d = _read(kindOf(kind).file);
  return Object.hasOwn(d, "_why") ? d._why : [];
}

/** One item, or null / 1 件引く。無ければ null */
export function get(kind: string, ident: string): Row | null {
  const d = load(kind);
  return Object.hasOwn(d, ident) ? d[ident] : null;
}

// ---- Python's ordering / Python の並べ方 ----

/** Compare strings by code point, as Python does (JS's < compares UTF-16 units) / Python と同じく code point で比べる */
export function cmpCp(a: string, b: string): number {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i].codePointAt(0)!, q = y[i].codePointAt(0)!;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

//   Python's int() of a run of \d (Unicode Nd). Every Nd block runs 0..9 in order, so a digit's value is its place in its run of Nd.
//   Python の int()（\d、Unicode の Nd の並び）。Nd は 0〜9 が順に並ぶので、字の値は Nd の並びの中の位置で決まる。
const ND = /^\p{Nd}$/u;
function digitValue(ch: string): number {
  const cp = ch.codePointAt(0)!;
  if (cp >= 0x30 && cp <= 0x39) return cp - 0x30;
  let start = cp;
  while (start > 0 && ND.test(String.fromCodePoint(start - 1))) start--;
  return (cp - start) % 10;
}
function pyIntDigits(s: string): bigint {
  let n = 0n;
  for (const ch of s) n = n * 10n + BigInt(digitValue(ch));
  return n;
}

type KeyPart = string | bigint;
function cmpKey(a: KeyPart[], b: KeyPart[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const p = a[i], q = b[i];
    if (typeof p !== typeof q) throw new Error(`TypeError: '<' not supported between instances of '${typeof p === "bigint" ? "int" : "str"}' and '${typeof q === "bigint" ? "int" : "str"}'`);
    const c = typeof p === "bigint" ? (p < (q as bigint) ? -1 : p > (q as bigint) ? 1 : 0) : cmpCp(p, q as string);
    if (c) return c;
  }
  return a.length - b.length;
}

/** IDs in number order, so E10 does not come before E2 / ID を番号の順に返す（E10 が E2 の前に来ないように） */
export function ids(kind: string): string[] {
  const pre = kindOf(kind).prefix;
  const key = (x: string): KeyPart[] => {
    const t = pre && x.startsWith(pre) ? x.slice(pre.length) : x;
    return t.split(/(\p{Nd}+)/u).map((p) => (/^\p{Nd}+$/u.test(p) ? pyIntDigits(p) : p));
  };
  const keyed = Object.keys(load(kind)).map((x) => [key(x), x] as const);
  return keyed.sort((a, b) => cmpKey(a[0], b[0])).map((p) => p[1]);
}

/** Missing sequence numbers, for kinds with a prefix only (families are T-1, I-17, not sequential) /
 *  通番の欠番。接頭辞を持つ種別だけを見る（族は T-1・I-17 で通番ではない） */
export function gaps(kind: string): number[] {
  const pre = kindOf(kind).prefix;
  if (!pre) return [];
  //   Python slices without checking the prefix (x[len(pre):]); so does this / Python は接頭辞を確かめずに切る。ここも同じ
  const ns = new Set(Object.keys(load(kind)).map((x) => [...x].slice([...pre].length).join(""))
    .filter((t) => /^\p{Nd}+$/u.test(t)).map((t) => Number(pyIntDigits(t))));
  if (!ns.size) return [];
  const out: number[] = [];
  for (let n = 1; n <= Math.max(...ns); n++) if (!ns.has(n)) out.push(n);
  return out;
}

// ---- Python's str() and repr() / Python の str() と repr() ----

//   Python's str.strip() whitespace (the same as hooks/lib/gate.mts PY_WS) / Python の str.strip() の空白（hooks/lib/gate.mts の PY_WS と同じ）
const PY_WS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const STRIP = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "gu");
export const pyStrip = (s: string): string => s.replace(STRIP, "");

//   Not printable in Python: categories C* and Z*, except the ASCII space / Python で印字できない字: C* と Z*（ASCII の空白は除く）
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

function reprNum(n: number): string {
  if (Number.isNaN(n)) return "nan";
  if (!Number.isFinite(n)) return n > 0 ? "inf" : "-inf";
  return String(n);
}

/** Python's repr() of a JSON value / JSON の値の Python の repr() */
export function pyRepr(v: unknown): string {
  if (typeof v === "string") return reprStr(v);
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return reprNum(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.entries(v as Row).map(([k, x]) => `${reprStr(k)}: ${pyRepr(x)}`).join(", ") + "}";
}

/** Python's str() of a JSON value / JSON の値の Python の str() */
export const pyStr = (v: unknown): string => (typeof v === "string" ? v : pyRepr(v));

/** Python's dict.get(k, "") / Python の dict.get(k, "") */
const at = (row: Row, c: string): unknown => (Object.hasOwn(row, c) ? row[c] : "");

/** [id, column] pairs whose required column is empty. Empty is '', — (U+2014) or - (U+002D); − (U+2212) means "decided not to bind"
 *  and passes. The roster's "required" decides the columns /
 *  必須の欄が空の [ID, 欄] の組。空とみなす字は ''・—（U+2014）・-（U+002D）。−（U+2212）は「縛らないと決めた」の印で通る。
 *  必須の欄は名簿の required が決める */
export function holes(kind: string): [string, string][] {
  const req = kindOf(kind).required || [];
  const d = load(kind);
  const out: [string, string][] = [];
  for (const i of ids(kind)) for (const c of req) if (["", "—", "-"].includes(pyStrip(pyStr(at(d[i], c))))) out.push([i, c]);
  return out;
}

/** Pairs [key, value] where an item of a points through field at an item b does not have; sorted as Python sorts tuples.
 *  Writing only one side makes things look joined when they are not /
 *  a の項目が欄 field で b を指すとき、b に無いものを指す [鍵, 値] の組。Python の tuple と同じ順に並べる。
 *  片側だけ書くと、繋がっていないのに繋がって見える */
export function cross(a: string, b: string, field: string): [string, string][] {
  const right = new Set(Object.keys(load(b)));
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(load(a))) {
    const val = Object.hasOwn(v, field) ? v[field] : null;
    //   Python: [val] if str, else (val or []). A falsy non-list (0, "", null) gives nothing / str なら [val]、そうでなければ (val or [])
    const xs: unknown[] = typeof val === "string" ? [val] : Array.isArray(val) ? val : val ? Object.keys(val as Row) : [];
    for (const x of xs) if (x && !right.has(x as string)) out.push([k, x as string]);
  }
  return out.sort((p, q) => cmpCp(p[0], q[0]) || cmpCp(p[1], q[1]));
}

// ---- the register of documents / 文書の登録簿 ----

/** Every entry of the register (the kind whose role is "doc"). So that counters need not write the kind name /
 *  登録簿の全件（role が "doc" の種別）。数える側に種別名を書かせないための口 */
export function docs(): Record<string, Row> {
  const kind = Object.entries(kinds()).find(([, v]) => v.role === "doc")?.[0];
  if (kind === undefined) throw new Error("名簿に `role: doc` の種別が無い");
  return load(kind);
}

function docEntry(ident: string): Row {
  const d = docs();
  const v = Object.hasOwn(d, ident) ? d[ident] : null;
  if (!v || !Object.keys(v).length) throw new Error(`登録簿に無い: ${ident}（在るのは ${pyRepr(Object.keys(d).sort(cmpCp))}）`);
  return v;
}

/** The path of a document from the repository root / 文書の道を、リポジトリの根からの相対で引く */
export function docRel(ident: string): string { return docEntry(ident).path as string; }

//   os.path.join: an absolute part restarts; no normalising / os.path.join: 絶対の道で頭からやり直す。正規化はしない
function pyJoin(a: string, b: string): string { return b.startsWith("/") ? b : !a || a.endsWith("/") ? a + b : a + "/" + b; }

/** The path of a document. The root is three folders above this file unless given (an empty root counts as not given) /
 *  文書の道を引く。根は与えなければこの file の 3 つ上（空の root も与えないのと同じ） */
export function docPath(ident: string, root?: string | null): string {
  const v = docEntry(ident);
  return pyJoin(root || dirname(dirname(dirname(HERE))), v.path as string);
}
export const doc_rel = docRel;
export const doc_path = docPath;

// ---- the made markdown / 生成物の markdown ----

//   East Asian Width W and F, from Python 3.14 unicodedata (Unicode 16.0.0) / East Asian Width の W と F（Python 3.14 の unicodedata、Unicode 16.0.0）
const WIDE = [
  0x1100,0x115f, 0x231a,0x231b, 0x2329,0x232a, 0x23e9,0x23ec, 0x23f0,0x23f0, 0x23f3,0x23f3, 0x25fd,0x25fe, 0x2614,0x2615,
  0x2630,0x2637, 0x2648,0x2653, 0x267f,0x267f, 0x268a,0x268f, 0x2693,0x2693, 0x26a1,0x26a1, 0x26aa,0x26ab, 0x26bd,0x26be,
  0x26c4,0x26c5, 0x26ce,0x26ce, 0x26d4,0x26d4, 0x26ea,0x26ea, 0x26f2,0x26f3, 0x26f5,0x26f5, 0x26fa,0x26fa, 0x26fd,0x26fd,
  0x2705,0x2705, 0x270a,0x270b, 0x2728,0x2728, 0x274c,0x274c, 0x274e,0x274e, 0x2753,0x2755, 0x2757,0x2757, 0x2795,0x2797,
  0x27b0,0x27b0, 0x27bf,0x27bf, 0x2b1b,0x2b1c, 0x2b50,0x2b50, 0x2b55,0x2b55, 0x2e80,0x2e99, 0x2e9b,0x2ef3, 0x2f00,0x2fd5,
  0x2ff0,0x303e, 0x3041,0x3096, 0x3099,0x30ff, 0x3105,0x312f, 0x3131,0x318e, 0x3190,0x31e5, 0x31ef,0x321e, 0x3220,0x3247,
  0x3250,0xa48c, 0xa490,0xa4c6, 0xa960,0xa97c, 0xac00,0xd7a3, 0xf900,0xfaff, 0xfe10,0xfe19, 0xfe30,0xfe52, 0xfe54,0xfe66,
  0xfe68,0xfe6b, 0xff01,0xff60, 0xffe0,0xffe6, 0x16fe0,0x16fe4, 0x16ff0,0x16ff1, 0x17000,0x187f7, 0x18800,0x18cd5, 0x18cff,0x18d08,
  0x1aff0,0x1aff3, 0x1aff5,0x1affb, 0x1affd,0x1affe, 0x1b000,0x1b122, 0x1b132,0x1b132, 0x1b150,0x1b152, 0x1b155,0x1b155, 0x1b164,0x1b167,
  0x1b170,0x1b2fb, 0x1d300,0x1d356, 0x1d360,0x1d376, 0x1f004,0x1f004, 0x1f0cf,0x1f0cf, 0x1f18e,0x1f18e, 0x1f191,0x1f19a, 0x1f200,0x1f202,
  0x1f210,0x1f23b, 0x1f240,0x1f248, 0x1f250,0x1f251, 0x1f260,0x1f265, 0x1f300,0x1f320, 0x1f32d,0x1f335, 0x1f337,0x1f37c, 0x1f37e,0x1f393,
  0x1f3a0,0x1f3ca, 0x1f3cf,0x1f3d3, 0x1f3e0,0x1f3f0, 0x1f3f4,0x1f3f4, 0x1f3f8,0x1f43e, 0x1f440,0x1f440, 0x1f442,0x1f4fc, 0x1f4ff,0x1f53d,
  0x1f54b,0x1f54e, 0x1f550,0x1f567, 0x1f57a,0x1f57a, 0x1f595,0x1f596, 0x1f5a4,0x1f5a4, 0x1f5fb,0x1f64f, 0x1f680,0x1f6c5, 0x1f6cc,0x1f6cc,
  0x1f6d0,0x1f6d2, 0x1f6d5,0x1f6d7, 0x1f6dc,0x1f6df, 0x1f6eb,0x1f6ec, 0x1f6f4,0x1f6fc, 0x1f7e0,0x1f7eb, 0x1f7f0,0x1f7f0, 0x1f90c,0x1f93a,
  0x1f93c,0x1f945, 0x1f947,0x1f9ff, 0x1fa70,0x1fa7c, 0x1fa80,0x1fa89, 0x1fa8f,0x1fac6, 0x1face,0x1fadc, 0x1fadf,0x1fae9, 0x1faf0,0x1faf8,
  0x20000,0x2fffd, 0x30000,0x3fffd,
];
function wide(cp: number): boolean {
  let lo = 0, hi = WIDE.length / 2 - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (cp < WIDE[2 * m]) hi = m - 1;
    else if (cp > WIDE[2 * m + 1]) lo = m + 1;
    else return true;
  }
  return false;
}

/** Display width: wide characters count 2 (counting characters put the columns out, 2026-08-31) /
 *  表示幅。全角は 2 と数える（2026-08-31 に字数で測って桁を外した） */
export function _w(s: string): number {
  let n = 0;
  for (const ch of s) n += wide(ch.codePointAt(0)!) ? 2 : 1;
  return n;
}
//   Python's len(): code points, not UTF-16 units / Python の len(): UTF-16 の単位でなく code point の数
const pyLen = (s: string): number => [...s].length;
const _pad = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - _w(s)));

/** A cell: a dict is "`k` v ／ …", a list is joined with ・, anything else is Python's str() /
 *  欄の値: 辞書は「`k` v ／ …」、list は ・ でつなぐ、ほかは Python の str() */
export function _cell(v: unknown): string {
  if (v && typeof v === "object" && !Array.isArray(v))
    return Object.entries(v as Row).map(([k, x]) => `\`${k}\` ${pyStr(x)}`).join(" ／ ");
  if (Array.isArray(v)) {
    const bad = v.find((x) => typeof x !== "string");
    if (bad !== undefined) throw new Error(`TypeError: sequence item ${v.indexOf(bad)}: expected str instance`);
    return v.join("・");
  }
  return pyStr(v);
}

function _head(kind: string): string[] {
  const ks = kindOf(kind);
  const out = [`# ${ks.label} —— **生成物。手で書かない**`, "",
    `正本は \`plugins/vicara/data/${ks.file}\`。`,
    "直すときは JSON を直し、`node plugins/vicara/scripts/topology_data.mts` を走らせる。",
    "**桁も並びも、器がそろえる。**", ""];
  return [...out, ...ks.doc.split("\n"), "", ...why(kind)];
}

function renderList(kind: string): string {
  const ks = kindOf(kind);
  const d = load(kind);
  const out = [..._head(kind), ""];
  for (const k of ids(kind)) {
    const v = d[k];
    out.push(`### ${k} — ${pyStr(at(v, "name"))}`, "");
    for (const c of ks.columns) {
      if (c === "name") continue;
      const val = _cell(at(v, c));
      if (val) out.push(`- **${c}** … ${val}`);
    }
    out.push("");
  }
  return out.join("\n");
}

function renderTable(kind: string): string {
  const ks = kindOf(kind);
  const cols = ks.columns;
  const d = load(kind);
  //   The width is taken from Python's str() of the value, not from the cell: a list is measured as "['a', 'b']" (as Python does)
  //   幅は欄の値でなく Python の str() で測る。list は "['a', 'b']" の幅になる（Python と同じ）
  const w: Record<string, number> = {};
  for (const c of cols) w[c] = Math.max(pyLen(c), ...Object.values(d).map((v) => _w(pyStr(at(v, c)))));
  const idw = Math.max(pyLen("ID"), ...Object.keys(d).map(_w));
  const out = [..._head(kind), "", "```"];
  out.push(_pad("ID", idw) + "  " + cols.map((c) => _pad(c, w[c])).join("  "));
  out.push("-".repeat(Math.max(0, idw + 2 + cols.reduce((s, c) => s + w[c] + 2, 0))));
  for (const k of ids(kind)) out.push(_pad(k, idw) + "  " + cols.map((c) => _pad(_cell(at(d[k], c)), w[c])).join("  "));
  out.push("```", "");
  return out.join("\n");
}

/** The markdown people read. "list" layout for kinds with long columns, else a table (kinds.json's layout chooses) /
 *  人が読む markdown。欄が長い種別は list、ほかは表（kinds.json の layout が選ぶ） */
export function render(kind: string): string {
  return kindOf(kind).layout === "list" ? renderList(kind) : renderTable(kind);
}

/** Kinds whose JSON is not there yet; counted, never skipped in silence / JSON がまだ無い種別。黙って飛ばさず数える */
export function missing(): string[] {
  return Object.entries(kinds()).filter(([, v]) => !existsSync(join(DATA, v.file))).map(([k]) => k);
}

/** Write data/<file>.md for every kind that has its JSON, and count the rest / 出せる種別の .md を書き出し、残りは数えて出す */
export function main(): number {
  const todo = missing();
  let n = 0;
  for (const [k, v] of Object.entries(kinds())) {
    if (todo.includes(k)) continue;
    const p = join(DATA, v.file.slice(0, -5) + ".md");
    writeFileSync(p, render(k), "utf-8");
    console.log(`  ${relative(process.cwd(), p) || "."}  (${Object.keys(load(k)).length} 件)`);
    n++;
  }
  console.log(`  ${n} 種を書き出した`);
  if (todo.length) {
    const ks = kinds();
    console.log(`  **まだ出していない ${todo.length}種**: ${todo.map((k) => ks[k].label).join("・")}`
      + `（\`${todo.map((k) => ks[k].file).join("`, `")}\`）`);
  }
  return 0;
}

//   Run main only when node was started with this file. Under `node -e`, argv[1] is a plain argument, not the program, so it is not
//   trusted there (a path put in argv[1] would write the .md files).
//   node がこの file で起こされたときだけ main を走らせる。`node -e` では argv[1] はただの引数で入口ではないので信じない
//   （argv[1] に道を置くと .md を書いてしまう）。
function isEntry(): boolean {
  const m = (import.meta as { main?: unknown }).main;
  if (typeof m === "boolean") return m;
  if (process.execArgv.some((a) => /^(-e|-p|--eval|--print)(=|$)/.test(a))) return false;
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) process.exit(main());
