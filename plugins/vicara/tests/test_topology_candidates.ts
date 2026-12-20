// The checks of candidates, open items and document numbers, moved from the contract test (P4: the contract test into TypeScript,
// 2026-11-11). The old checks sat in three sections: "run the registered ways to check and compare them with the written values"
// (the register is run with bash -c, the tree stays clean, the format "確認:", every "確認:" in a document is in the register),
// "the promotion of candidates does not disagree between the two sides" (the four states, the kind, promoted / candidate by number,
// the line-number anchors and the document numbers, the head letter of a family, the same name, the set promotion, dropped / archived,
// the searched range) and "the tests do not hold the file names of documents" (the four states of a document).
// "The journal has not come back to the ledger" with its mark and its four controls came later (P4 段3-5, 2026-11-12): split_log.py
// was rewritten as scripts/split_log.mts, and this file imports its blocks() / dated(), the same formula as the tool.
// "The contract test holds no file names of documents" with its control "claims.json holds paths" went to test_docs_and_points.ts
// (P4 段3-5, 2026-11-12), widened to the TS tests.
// The contract test runs this file and counts it as "TS の試験 test_topology_candidates.ts: …".
// 候補・未決・文書の番号の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）。旧い検査は 3 つの節にあった:
// 「未決の『確かめ方』を実行し、書いてある値と突き合わせる」（登録簿を bash -c で走らせる・木が汚れない・`確認:` の書式・文書の `確認:` が登録簿に在る）
// 「候補の昇格が、両側で食い違っていないこと」（状態の 4 語・kind・昇格／候補を番号で引く・行番号の錨と文書の番号・族の頭文字・同じ名前・
// セット昇格・dropped／archived・探した範囲）、「試験が、文書のファイル名を持たないこと」（文書の状態の 4 語）。
// 「日誌が、台帳へ戻ってきていない」とその印・対照 4 つは後から移した（P4 段3-5、2026-11-12）。split_log.py を scripts/split_log.mts に
// 書き直し、その blocks()・dated() を読む（器と同じ判定式）。
// 「契約試験が、文書のファイル名を持たない」とその対照「claims.json が道を持っている」は、TS の試験にも広げて test_docs_and_points.ts へ移した（段3-5）。
// 契約試験はこの file を走らせ、「TS の試験 test_topology_candidates.ts: …」として数える。
//   The register's commands run in the repository root with the caller's env (less PYTHONDONTWRITEBYTECODE), as the contract test did.
//   They read the tree and a few places under HOME (V27・V28); nothing in this file writes there /
//   登録簿の命令は、契約試験と同じく repo の根で、呼び手の env（PYTHONDONTWRITEBYTECODE だけ外す）で走らせる。
//   読むのは木と HOME の下の数か所（V27・V28）。この file が HOME に書くことはない
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as SL from "../scripts/split_log.mts";
import * as TD from "../scripts/topology_data.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = dirname(dirname(PLUGIN));
const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };

type Row = Record<string, any>;
const has = (o: Row, k: string): boolean => o !== null && typeof o === "object" && Object.hasOwn(o, k);
/** Python's dict.get(k, dflt) / Python の dict.get(k, dflt) */
const pget = (o: Row, k: string, dflt: unknown = undefined): any => (has(o, k) ? o[k] : dflt);
/** Python's str() of a value that may be missing (None) / 無いかもしれない値の Python の str()（無ければ None） */
const pstr = (v: unknown): string => (v === undefined ? "None" : TD.pyStr(v));
/** The first n code points, as Python's s[:n] / Python の s[:n]（code point で数える） */
const cut = (s: string, n: number): string => Array.from(s).slice(0, n).join("");
/** Python's truth value of a JSON value / JSON の値の Python の真偽 */
const truthy = (v: unknown): boolean =>
  v === undefined || v === null || v === false || v === 0 || v === "" ? false
    : Array.isArray(v) ? v.length > 0 : typeof v === "object" ? Object.keys(v as Row).length > 0 : true;
/** Python's == of two JSON values / 2 つの JSON の値の Python の == */
const pyEq = (a: unknown, b: unknown): boolean => (typeof a === "object" || typeof b === "object" ? JSON.stringify(a) === JSON.stringify(b) : a === b);
const sortCp = (xs: string[]): string[] => [...xs].sort(TD.cmpCp);
/** Python's os.path.dirname / Python の os.path.dirname（node の dirname は 'x.md' を '.' にする） */
function pyDirname(p: string): string {
  const head = p.slice(0, p.lastIndexOf("/") + 1);
  return head && head !== "/".repeat(head.length) ? head.replace(/\/+$/, "") : head;
}
//   Python's int() of a run of \d (Unicode Nd) / Python の int()（\d、Unicode の Nd の並び）
function ndInt(s: string): number {
  let n = 0;
  for (const ch of s) {
    let cp = ch.codePointAt(0)!, start = cp;
    while (start > 0 && /^\p{Nd}$/u.test(String.fromCodePoint(start - 1))) start--;
    n = n * 10 + ((cp - start) % 10);
  }
  return n;
}

/** The roots of the declared corpora (ratchet.json at the repository root) / 宣言された資料の置き場（repo の根の ratchet.json） */
let CORPUS: Row = {};
try { CORPUS = JSON.parse(readFileSync(join(REPO, "ratchet.json"), "utf-8")).corpus || {}; } catch { CORPUS = {}; }
/** The declared place of a corpus, or null when not declared or not there (_corpus_dir of the contract test) /
 *  宣言された資料の置き場。宣言が無い／実物が無ければ null（契約試験の _corpus_dir） */
function corpusDir(name: string, root: string = REPO): string | null {
  const d = pget(CORPUS, name);
  if (!d) return null;
  const p = String(d).startsWith("/") ? String(d) : join(root, String(d));
  try { return statSync(p).isDirectory() ? p : null; } catch { return null; }
}

/** os.walk, top down. A symlink to a folder is listed with the folders but not entered, as os.walk does /
 *  os.walk（上から）。folder への symlink は folder に数えるが、中には入らない（os.walk と同じ） */
function walk(root: string, visit: (dir: string, dirs: string[], files: string[]) => void, prune: (dir: string) => boolean = () => false): void {
  if (prune(root)) return;
  let ents;
  try { ents = readdirSync(root, { withFileTypes: true }); } catch { return; }
  const dirs: string[] = [], files: string[] = [], into: string[] = [];
  for (const e of ents) {
    let isDir = e.isDirectory();
    if (!isDir && e.isSymbolicLink()) { try { isDir = statSync(join(root, e.name)).isDirectory(); } catch { isDir = false; } }
    (isDir ? dirs : files).push(e.name);
    if (e.isDirectory()) into.push(e.name);
  }
  visit(root, dirs, files);
  for (const d of sortCp(into)) walk(join(root, d), visit, prune);
}

// ---- **未決の「確かめ方」を実行し、書いてある値と突き合わせる**（2026-08-31）
//   Only what is registered in data/checks.json is run (a markdown file dropped in the tree must not run with the developer's rights).
//   The format "確認: `cmd` → `value`" stays in the documents; the register holds what runs /
//   走らせるのは登録簿（data/checks.json）に在るものだけ（木に落ちた markdown を開発者の権限で走らせない）。書式は文書に残す
const UD_RE = /確認: `([^`]+)` *→ *`([^`]+)`/gu;
const udReg = TD.load("check");

/** The __pycache__ folders in the tree, measured before and after running the register. A path with "/.git" (also .github) is
 *  not counted, as the contract test did / 木に在る __pycache__ の集合。登録簿を走らせる前後で測る。"/.git" を含む道（.github も）は数えない */
function udPyc(root: string): Set<string> {
  const out = new Set<string>();
  walk(root, (dir, dirs) => { for (const d of dirs) if (d === "__pycache__") out.add(relative(root, join(dir, d))); },
    (dir) => dir.includes("/.git"));
  return out;
}

/** One line for a disagreement. The stderr is always added when there is one, and never mixed into the value /
 *  食い違いの申し送りを 1 行に。err が在れば必ず添え、値には混ぜない（健全でも stderr を出す条が在る） */
function udLine(vid: string, doc: unknown, cmd: string, expect: unknown, got: string, err: string): string {
  const t = err ? " ／ stderr の末尾 " + TD.pyRepr(cut(err.split("\n").at(-1)!, 120)) : "";
  return `${vid} ${TD.pyStr(doc)}: ${cut(cmd, 40)} → 書いてある ${TD.pyRepr(expect)} ／ 実際 ${TD.pyRepr(cut(got, 40))}${t}`;
}

const udPyc0 = udPyc(REPO);
//   A row whose doc or corpus points outside this tree has nothing to measure here, and is counted as out of scope.
//   The places are collected from the claims, not spelt / 担当外の条は走らせない。置き場は claim から集め、綴りを書かない
const udUndecl = sortCp([...new Set(Object.values(TD.load("claim"))
  .filter((cv) => truthy(pget(cv, "corpus")) && !has(CORPUS, String(cv.corpus)))
  .map((cv) => pyDirname(String(cv.path)) + "/"))]);
const udNg: string[] = [];
let udN = 0, udOut = 0;
const udEnv: NodeJS.ProcessEnv = { ...process.env };
delete udEnv.NODE_TEST_CONTEXT;   // a registered command that runs node --test must report its own failures (2026-11-11) / 登録した命令が node --test でも、自分の失敗を終了値で返すように
delete udEnv.PYTHONDONTWRITEBYTECODE;   // so a missing -B shows as a dirty tree whoever runs this / 走らせる側の env で答えが変わらないように
for (const vid of TD.ids("check")) {
  const v = udReg[vid];
  if (udUndecl.some((d) => TD.pyStr(pget(v, "doc", "")).startsWith(d))
      || (truthy(pget(v, "corpus")) && !has(CORPUS, String(v.corpus)))) {
    udOut++;
    continue;
  }
  udN++;
  let got: string, err: string;
  const r = spawnSync("bash", ["-c", v.cmd], { cwd: REPO, encoding: "utf-8", timeout: 90_000, env: udEnv, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) { got = `（走らない: ${r.error.message}）`; err = ""; }
  else { got = TD.pyStrip(r.stdout || ""); err = TD.pyStrip(r.stderr || ""); }
  if (got !== TD.pyStrip(TD.pyStr(v.expect))) udNg.push(udLine(vid, v.doc, v.cmd, v.expect, got, err));
}

test(`**登録した「確かめ方」が、いまも同じ値を返す**（${udN}件）`, (t) => {
  if (udOut) t.diagnostic(`担当外 ${udOut}`);
  assert.ok(udN > 0 && !udNg.length, udNg.length ? TD.pyRepr(udNg) : "確かめ方が1件も登録されていない");
});

//   Positive control: a row that returns only a number (grep -c, wc -l) still gives a reason when it breaks /
//   陽性対照: 数だけを返す条が壊れても、理由が出る
test("**陽性対照: 数だけを返す条が壊れても、理由が申し送りに出る**（`grep -c` は壊れても数を出すので、値の差だけでは何も分からない）", () => {
  const s = udLine("V0", "doc", "cmd", "1", "0", "bash: nope: command not found");
  assert.ok(s.includes("stderr の末尾") && s.includes("nope: command not found"), s);
});
test("**陰性対照: stderr が無ければ、添えない**（空の「stderr の末尾 ''」を出さない）", () => {
  const s = udLine("V0", "doc", "cmd", "1", "0", "");
  assert.ok(!s.includes("stderr"), s);
});
test("**値の比べ物に stderr を混ぜない**（健全でも stderr を出す条が 4 件在る）", () => {
  const s = udLine("V0", "doc", "cmd", "1", "1", "出るけれど正しい走行");
  assert.equal(s.split("実際 ")[1].split(" ／")[0].replace(/^'+|'+$/g, ""), "1", s);
});
test("**登録簿の `cmd` が、自分で `2>/dev/null` を書かない**（壊れたときに「実際 ''」だけが残る）", () => {
  const muted = sortCp(Object.entries(udReg).filter(([, v]) => String(v.cmd).includes("2>/dev/null")).map(([k]) => k));
  assert.ok(!muted.length, `黙らせている条: ${TD.pyRepr(muted)}`);
});

//   Running the register leaves the tree clean (V20 once made a .pyc and four CI stages fell). Measured around the real run above /
//   登録簿を走らせても、木が汚れない（V20 が .pyc を作り CI の 4 段が落ちた）。上で実際に走らせた前後を測る
const udPyc1 = udPyc(REPO);
//   (The reach test's Python probe, tests/probe/sitecustomize.py, once left its own .pyc here and it was removed and not counted;
//   the probe went in P4 stage 3-6, 2026-11-13, and so did that exception) /
//   （到達の試験の Python の計測器 tests/probe/sitecustomize.py が残す .pyc を数えずに消す例外は、計測器と一緒に段3-6 で消した）
test(`**登録した「確かめ方」を走らせても、木が汚れない**（${udN}件を実行）`, () => {
  const grown = sortCp([...udPyc1].filter((p) => !udPyc0.has(p)));
  assert.ok(!grown.length, `増えた \`__pycache__\`: ${TD.pyRepr(grown)}。**\`python3 -B\` で走らせること。** CI の4段がこれで落ちた`);
});

//   Positive control: the walker really picks __pycache__ (a tree is made, not a constant) / 陽性対照: 走査器が本当に __pycache__ を拾う
test("**走査器が `__pycache__` だけを拾う**（陽性対照）", () => {
  const d = tmp("pyc-probe-");
  mkdirSync(join(d, "sub", "__pycache__"), { recursive: true });
  mkdirSync(join(d, "sub", "plain"), { recursive: true });
  const got = sortCp([...udPyc(d)]);
  assert.deepEqual(got, [join("sub", "__pycache__")], `拾えたもの: ${TD.pyRepr(got)}。拾えないなら、上の「木が汚れない」は何も主張していない`);
});

//   Do not write a way to check as "確かめ方:" (the runner picks only "確認:"); only the runnable shape `cmd` → `value` is looked at /
//   `確かめ方:` の書式で書かない（実行器は `確認:` しか拾わない）。実行させたい形だけを見る
const CK_RE = /確かめ方\*{0,2}\s*[:：]\s*`[^`]+`\s*(?:→|->)\s*`/u;
/** The .md files the walks read: not under a path with "/.git" or "node_modules", not directly in a folder named data (made files).
 *  The body and the control both go through this / 歩いて読む .md: "/.git"・"node_modules" を含む道の下と、data という folder の直下（生成物）は除く。
 *  本体も対照もここを通す */
function mdFiles(root: string): string[] {
  const out: string[] = [];
  walk(root, (dir, _dirs, files) => {
    if (dir.split("/").at(-1) === "data") return;
    for (const f of sortCp(files)) if (f.endsWith(".md")) out.push(join(dir, f));
  }, (dir) => dir.includes("/.git") || dir.includes("node_modules"));
  return out;
}
function ckScan(root: string): string[] {
  const out: string[] = [];
  for (const fp of mdFiles(root)) {
    readFileSync(fp, "utf-8").split("\n").forEach((l, i) => { if (CK_RE.test(l)) out.push(`${relative(root, fp)}:${i + 1}`); });
  }
  return out;
}
test("**確かめ方は `確認:` の書式で書く**（`確かめ方:` は実行器が拾わない）", () => {
  const bad = ckScan(REPO);
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**2026-09-01 に同じ節で2度書いた。書式が2通り読めると次も起きる**`);
});

//   Positive control on a tree, walked by the same function as the body. Stronger than the contract test: its control walked the
//   tree with its own loop, without the data / node_modules exclusions; here a data/ file and a node_modules/ file must not be picked /
//   陽性対照は木を作り、本体と同じ関数で歩く。契約試験より強めた: 元の対照は自前の loop で歩き、data・node_modules の除外を通らなかった。
//   ここでは data/ と node_modules/ の file を拾わないことも見る
test("**木の中の `確かめ方:` を1行だけ拾う**（陽性対照。`確認:` と `.txt` は拾わない）", () => {
  const d = tmp("ck-probe-");
  for (const sub of ["docs", "data", "node_modules"]) mkdirSync(join(d, sub));
  writeFileSync(join(d, "docs", "x.md"), "前置き\n  **確かめ方**: `grep -c \"x\" y` → `0`\n  確認: `echo 1` → `1`\n");   // the right format is not picked / 正しい書式は拾わない
  writeFileSync(join(d, "docs", "y.txt"), "確かめ方: `echo 2` → `2`\n");      // not .md / .md でないので拾わない
  writeFileSync(join(d, "data", "z.md"), "確かめ方: `echo 3` → `3`\n");       // a made file / 生成物は拾わない
  writeFileSync(join(d, "node_modules", "w.md"), "確かめ方: `echo 4` → `4`\n"); // others' files / 他社の file は拾わない
  const got = ckScan(d);
  assert.deepEqual(got, [join("docs", "x.md") + ":2"], `拾えたもの: ${TD.pyRepr(got)}。拾えないなら、上の 0件は何も主張していない`);
});

//   A "確認:" in a document that is not in the register is not skipped silently; and the written value is compared with "expect" /
//   文書に在るのに登録簿に無い `確認:` を黙って飛ばさない。書いてある値も expect と突き合わせる
const udSeen = new Map<string, string>();
for (const [k, v] of Object.entries(udReg)) udSeen.set(`${TD.pyStr(v.doc)}\u0000${TD.pyStr(v.cmd)}`, k);
const udStale: string[] = [], udUnreg: string[] = [];
for (const fp of mdFiles(REPO)) {
  const rel = relative(REPO, fp);
  for (const m of readFileSync(fp, "utf-8").matchAll(UD_RE)) {
    const key = udSeen.get(`${rel}\u0000${m[1]}`);
    if (key === undefined) { udUnreg.push(`${rel}: ${cut(m[1], 50)}`); continue; }
    const exp = TD.pyStr(pget(udReg[key], "expect", ""));
    if (exp && TD.pyStrip(m[2]) !== TD.pyStrip(exp)) udStale.push(`${rel}: 文書 \`${cut(m[2], 40)}\` ／ 正本 \`${cut(exp, 40)}\``);
  }
}
test(`**文書の \`確認:\` が、すべて登録簿に在る**（${udN}件を照合）`, () => {
  assert.ok(!udUnreg.length, `未登録: ${TD.pyRepr(udUnreg)}。**登録簿に足すこと。走らない確かめ方は腐る**`);
});
test(`**文書の \`確認:\` の値が、登録簿の \`expect\` と一致する**（${udN}件を照合。手で写した数は古くなる）`, () => {
  assert.ok(!udStale.length, `ずれ: ${TD.pyRepr(udStale)}。**正本は登録簿。文書の側を直すこと**`);
});

// ---- **候補の昇格が、両側で食い違っていないこと**（2026-08-31。段5）
//   candidates.json holds the candidates of every kind; the states are four words, like the six of "decision", and do not grow /
//   candidates.json に 5 種すべての候補を集める。状態は 4 語で、増やさない
const CAND_STATES = new Set(["candidate", "promoted", "dropped", "archived"]);
const cd = TD.load("candidate");
const tdKinds = TD.kinds();

test(`**候補の状態が4語のいずれか**（${Object.keys(cd).length}件）`, () => {
  const bad = sortCp(Object.entries(cd).filter(([, v]) => !CAND_STATES.has(pget(v, "state"))).map(([k, v]) => `${k}:${pstr(pget(v, "state"))}`));
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**語を増やすと、読む側が数えられなくなる**`);
});
test("**候補の `kind` が、種別の名簿に在る**", () => {
  const bad = sortCp(Object.entries(cd).filter(([, v]) => !(typeof pget(v, "kind") === "string" && Object.hasOwn(tdKinds, v.kind)))
    .map(([k, v]) => `${k}:${pstr(pget(v, "kind"))}`));
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**名簿に無い種別への候補は、昇格先が無い**`);
});

//   Look up by number: the head letter changes on promotion (N-40 → I-40), the number does not /
//   番号で照合する。昇格すると頭文字が変わる（N-40 → I-40）が、番号は恒久
/** "N-40" → 40. An ID with no number ("E7") gives null / `N-40` → `40`。番号を持たない ID（`E7`）は null */
function cdNum(k: string): number | null {
  const m = /-(\p{Nd}+)\n?$/u.exec(k);
  return m ? ndInt(m[1]) : null;
}
/** The item of the source with the same number, or null / 正本の中から、同じ番号の項目を引く。無ければ null */
function srcByNum(kind: string, num: number | null): [string, Row] | null {
  if (num === null) return null;
  for (const [k, v] of Object.entries(TD.load(kind))) if (cdNum(k) === num) return [k, v];
  return null;
}
/** Is the candidate in the source? An ID with no number is looked up by its spelling (E7) / 正本に在るか。番号を持たない ID は綴りで引く */
const inSource = (k: string, v: Row): boolean => {
  const kind = String(pget(v, "kind", "family"));
  return cdNum(k) === null ? Object.hasOwn(TD.load(kind), k) : srcByNum(kind, cdNum(k)) !== null;
};

test("**「昇格」と書いた候補が、正本に実在する**（**番号で引く**）", () => {
  const ghost = sortCp(Object.entries(cd).filter(([k, v]) => pget(v, "state") === "promoted" && !inSource(k, v)).map(([k]) => k));
  assert.ok(!ghost.length, `${TD.pyRepr(ghost)}。**片方だけ進めると、繋がっていないのに繋がって見える**`);
});
test("**「候補」のままの番号が、正本に在らない**", () => {
  const dup = sortCp(Object.entries(cd).filter(([k, v]) => pget(v, "state") === "candidate" && inSource(k, v)).map(([k]) => k));
  assert.ok(!dup.length, `${TD.pyRepr(dup)}。**昇格したなら状態を変えること**`);
});
test("**番号で正本を引ける。在らない番号は引けない**（陽性対照。器を実際に呼ぶ）", () => {
  const probe: string[] = [];
  const fam = TD.ids("family")[0];                       // e.g. T-1 / 例: `T-1`
  if (srcByNum("family", cdNum(fam)) === null) probe.push(`${fam} を番号で引けない`);
  if (srcByNum("family", 9999) !== null) probe.push("在らない番号 9999 を引けてしまう");
  assert.ok(!probe.length, `${TD.pyRepr(probe)}。**引けないなら、上の 0件は何も主張していない**`);
});

//   A line-number reference carries an anchor (a quoted phrase), and the anchor is within two lines of it: a line that exists can still
//   point at the wrong thing. The document is found by its number (docs/11_*.md), one letter of suffix allowed (11a) /
//   行番号の参照に錨（引用句）を付け、錨が前後 2 行に在ることを実際に開いて確かめる。文書は番号で引く（接尾 1 字を許す）
const LN_ANY = /`docs\/(\p{Nd}+[a-z]?):(\p{Nd}+)(?:「([^」]{4,40})」)?`/gu;
/** Is the anchor within `width` lines of the line? The window is taken here only, so a control cannot copy it /
 *  錨が、その行の前後 width 行に在るか。窓の取り方はここ 1 箇所（対照が窓を写さないように） */
function lnHit(lines: string[], lineno: number, anchor: string, width = 2): boolean {
  const i = lineno - 1;
  return lines.slice(Math.max(0, i - width), i + width + 1).join("\n").includes(anchor);
}
/** glob(dir/NUM_*.md), sorted / glob(dir/NUM_*.md) を並べて */
const docsByNum = (dir: string, num: string): string[] =>
  sortCp(readdirSync(dir).filter((f) => f.startsWith(num + "_") && f.endsWith(".md")).map((f) => join(dir, f)));
const lnDocs = corpusDir("theory");
const lnBad: string[] = [];
let lnN = 0, lnOff = 0;
const lnJdir = corpusDir("journal");
const DATA = join(PLUGIN, "data");
for (const lf of lnDocs ? sortCp(readdirSync(DATA)) : []) {
  if (!lf.endsWith(".json")) continue;
  for (const m of readFileSync(join(DATA, lf), "utf-8").matchAll(LN_ANY)) {
    lnN++;
    if (!m[3]) { lnBad.push(`${lf}: ${m[0]} に錨が無い`); continue; }
    let lg = docsByNum(lnDocs!, m[1]);
    if (!lg.length && m[1].endsWith("a")) {
      //   The journal (NNa_*_log.md) is another corpus; with no "journal" declared, an anchor into it is out of scope and counted /
      //   日誌は別の置き場。宣言の無い木では、日誌を指す錨は担当外として数え、刷る
      if (!lnJdir) { lnN--; lnOff++; continue; }
      lg = docsByNum(lnJdir, m[1]);
    }
    if (!lg.length) { lnBad.push(`${lf}: docs/${m[1]} が見つからない`); continue; }
    if (!lnHit(readFileSync(lg[0], "utf-8").split("\n"), ndInt(m[2]), m[3])) lnBad.push(`${lf}: docs/${m[1]}:${m[2]}「${m[3]}」が前後2行に無い`);
  }
}

//   Document numbers do not overlap (fix_anchors looks up docs/{num}_*.md and raises on two hits; 37 and 30 once overlapped) /
//   文書の番号が重なっていないか（fix_anchors は 2 件当たると例外を出す）
const DNUM = new Map<string, string[]>();
if (lnDocs) {
  for (const df of sortCp(readdirSync(lnDocs))) if (df.endsWith(".md")) { const k = df.split("_")[0]; DNUM.set(k, [...(DNUM.get(k) ?? []), df]); }
  const dupOf = (m: Map<string, string[]>) => [...m].filter(([, v]) => v.length > 1);
  test(`**文書の番号が重なっていない**（${DNUM.size}種 / ${[...DNUM.values()].reduce((a, v) => a + v.length, 0)}本）`, () => {
    const dup = dupOf(DNUM);
    assert.ok(!dup.length, `${TD.pyRepr(Object.fromEntries(dup))}。**\`docs/NN\` で引けなくなる**（\`fix_anchors\` が例外を出す）`);
  });
} else {
  console.log("  — [採番] **この木は理論の文書を宣言していない。番号の重なりは担当外**");
}
test("**番号が重なった名簿を、式が拾う**（陽性対照）", () => {
  const fake = new Map(DNUM);
  fake.set("99", ["99_a.md", "99_b.md"]);
  assert.ok([...fake].filter(([, v]) => v.length > 1).some(([k]) => k === "99"), "拾えないなら、上の 0件は何も主張していない");
});

if (lnOff) console.log(`  — [日誌] **日誌を指す錨 ${lnOff} 件は担当外**（この木は \`journal\` を宣言していない）`);
test(`**行番号の参照が、錨で照合できる**（${lnN}件を実際に開いて確かめた）`, () => {
  assert.ok((lnN > 0 && !lnBad.length) || !lnDocs, `${lnBad.length ? TD.pyRepr(lnBad) : "参照が1件も無い"}。**行は実在しても、指している中身が違うことがある**`);
});
test("**前後2行の窓が、外の行を拾わない**（陽性対照。器を実際に呼ぶ。5通りで当てる）", () => {
  const lines = ["あ", "い", "う", "え", "お", "か", "き"];
  const probe: string[] = [];
  //   pointing at line 4 (え): う..か are in the window, あ and き are not / 4 行目（え）を指したとき、う〜か は窓の中、あ と き は外
  for (const [q, want] of [["え", true], ["う", true], ["か", true], ["あ", false], ["き", false]] as const)
    if (lnHit(lines, 4, q) !== want) probe.push(`${q}: 期待 ${want ? "True" : "False"}`);
  assert.ok(!probe.length, `${TD.pyRepr(probe)}。窓が広すぎると、**どこを指していても当たる**`);
});

//   The head letter of a family agrees with its group (T: changes with the setup, K: appears under conditions, I: independent).
//   The group column stays; the two say the same thing, so their disagreement is looked at here /
//   族の頭文字が group と一致すること。group 欄は残す（消すと門が緩む）。ID と欄が同じことを言うので、食い違いをここで見る
const GRP_HEAD: Record<string, string> = { 構成で変わる: "T", 条件つきで出る: "K", 構成と独立: "I" };
const grpWant = (v: Row): string | undefined => { const g = pget(v, "group", ""); return typeof g === "string" && Object.hasOwn(GRP_HEAD, g) ? GRP_HEAD[g] : undefined; };
test(`**族の頭文字が \`group\` と一致する**（${Object.keys(TD.load("family")).length}族 / 3種）`, () => {
  const bad: string[] = [];
  for (const [k, v] of Object.entries(TD.load("family"))) {
    const want = grpWant(v);
    if (want === undefined) bad.push(`${k}: group が3種に無い（${TD.pyRepr(pget(v, "group", null))}）`);
    else if (!k.startsWith(want + "-")) bad.push(`${k}: group「${pstr(pget(v, "group"))}」なら ${want}- のはず`);
  }
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**ID と欄が別のことを言うと、どちらが正しいか決まらない**`);
});
test("**頭文字をずらすと、一致しなくなる**（陽性対照）", () => {
  const probe: string[] = [];
  for (const [k, v] of Object.entries(TD.load("family"))) {
    const want = grpWant(v);
    const fake = (want !== "X" ? "X" : "Y") + Array.from(k).slice(1).join("");
    if (fake.startsWith(want + "-")) probe.push(k);
  }
  assert.ok(!probe.length, `${TD.pyRepr(probe)}。拾えないなら、上の 0件は何も主張していない`);
});

//   ⑥ A promoted candidate and its source item have the same name (E7 was "設計の層に効く点" as a candidate and "設計点" in the source).
//   Promotion moves one line; it does not rewrite while moving. The body and the control go through one function /
//   昇格した候補と正本が同じ名前を持つ。昇格は「1 行移す」であって「移しながら書き換える」ではない。本体も対照もこの関数を通す
function cdRenameGap(c: Record<string, Row>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (pget(v, "state") !== "promoted") continue;
    const kind = String(pget(v, "kind", "family"));
    const got = srcByNum(kind, cdNum(k));
    const src = (got ? got[1] : pget(TD.load(kind), k)) || {};
    if (truthy(pget(src, "name")) && !pyEq(src.name, pget(v, "name"))) out.push(`${k}: 候補「${pstr(pget(v, "name"))}」/ 正本「${pstr(src.name)}」`);
  }
  return out;
}
test("**昇格した候補と正本が、同じ名前を持つ**", () => {
  const gap = cdRenameGap(cd);
  assert.ok(!gap.length, `${TD.pyRepr(gap)}。**昇格は「1行移す」であって「移しながら書き換える」ではない。別名を作ると、族 N-42 を増やしながら昇格することになる**`);
});
const firstPromoted = Object.entries(cd).find(([, v]) => pget(v, "state") === "promoted")?.[0] ?? null;
test("**名前をずらした候補を、器が拾う**（陽性対照。器を実際に呼ぶ）", () => {
  const fake = structuredClone(cd);
  if (firstPromoted) fake[firstPromoted].name = TD.pyStr(pget(fake[firstPromoted], "name", "")) + "＋";
  assert.ok(firstPromoted !== null && cdRenameGap(fake).length === 1,
    `昇格済みの候補: ${pstr(firstPromoted ?? undefined)}。**昇格が0件だと、この対照も上の検査も空集合を見ている**`);
});

//   ⑧ A promoted family holds a tactic (set promotion: tactic = family × point × mechanism). Only candidates promoted through
//   candidates.json are judged, not the old families (the user's decision (a)). A P number inside the brackets lists the
//   implementation and is not a binding /
//   昇格した族は手筋を持っている（セット昇格）。candidates.json を通って昇格したものだけに当てる（利用者の判断 (a)）。
//   括弧の中の P 番号は実装の列挙で、縛りではない
const hasTactic = (bind: unknown): boolean => /P\p{Nd}+/u.test(TD.pyStr(bind).split("（")[0]);
const famPromoted = Object.values(cd).filter((v) => pget(v, "state") === "promoted" && pget(v, "kind") === "family").length;
test(`**昇格した族は、手筋を持っている**（セット昇格。いま族の昇格は ${famPromoted}件）`, () => {
  const bad: string[] = [];
  for (const [k, v] of Object.entries(cd)) {
    if (pget(v, "state") !== "promoted" || pget(v, "kind") !== "family") continue;
    const got = srcByNum("family", cdNum(k));
    if (!got) continue;                                  // ③ looks at it / ③が別に見る
    const bind = TD.pyStr(pget(got[1], "bind", ""));
    if (!hasTactic(bind)) bad.push(`${k} → ${got[0]}: bind に手筋が無い（${cut(bind, 30)}）`);
  }
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**族だけ入れると「どこで何で止めるか」が決まっていない**`);
});
/** The promoted families with no tactic; the body of the controls / 昇格した族のうち、手筋を持たないもの。対照はここを通す */
function setGap(c: Record<string, Row>, fam: Record<string, Row>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (pget(v, "state") !== "promoted" || pget(v, "kind") !== "family") continue;
    const n = cdNum(k);
    const hit = Object.entries(fam).find(([a]) => cdNum(a) === n);
    if (hit && !hasTactic(pget(hit[1], "bind", ""))) out.push(k);
  }
  return out;
}
test("**手筋を持たない族の昇格を、器が拾う**（陽性対照。器を実際に呼ぶ）", () => {
  //   Pick a family with no tactic and make its numbered candidate "promoted" / 手筋ゼロの族を 1 つ選び、その番号の候補を「昇格した」ことにする
  const fam = Object.entries(TD.load("family")).find(([, v]) => !hasTactic(pget(v, "bind", "")))?.[0] ?? null;
  const fake: Record<string, Row> = fam ? { [`N-${cdNum(fam)}`]: { kind: "family", state: "promoted", name: "x", count: 1, date: "x" } } : {};
  assert.ok(fam !== null && pyEq(setGap(fake, TD.load("family")), [`N-${cdNum(fam)}`]),
    `手筋ゼロの族: ${pstr(fam ?? undefined)}。**拾えないなら、上の 0件は何も主張していない**`);
});
test("**括弧の中だけに P番号が在る族の昇格を、器が拾う**（陽性対照。合成した台帳）", () => {
  assert.deepEqual(setGap({ "N-99": { kind: "family", state: "promoted" } }, { "I-99": { bind: "○（P30 を参考にした。まだ張っていない）" } }), ["N-99"],
    "**括弧で切らないと、実装の列挙を縛りと読む**");
});
test("**族以外への昇格を、族の門が拾わない**（陰性対照。同じ番号の族は手筋ゼロ）", () => {
  assert.deepEqual(setGap({ "E-99": { kind: "point", state: "promoted" } }, { "I-99": { bind: "×" } }), [],
    "**種別で絞らないと、強制点の昇格を族として裁く**");
});

//   ⑦ dropped and archived are not in the source (docs/00: dropped = already covered, archived = kept as a record). Placed while
//   there are 0, with a control, so the first one is checked. Looked up by number (the direct key missed after renumbering) /
//   dropped と archived は正本に在らない。0 件のうちに対照つきで置く。番号で引く（改番でキーの直引きが外れた）
const cdGoneGap = (c: Record<string, Row>): string[] =>
  sortCp(Object.entries(c).filter(([k, v]) => ["dropped", "archived"].includes(pget(v, "state"))
    && srcByNum(String(pget(v, "kind", "family")), cdNum(k)) !== null).map(([k, v]) => `${k}:${pstr(pget(v, "state"))}`));
const goneN = Object.values(cd).filter((v) => ["dropped", "archived"].includes(pget(v, "state"))).length;
test(`**\`dropped\` と \`archived\` の ID が、正本に在らない**（いま ${goneN}件。**0件のうちに置いた**）`, () => {
  const gone = cdGoneGap(cd);
  assert.ok(!gone.length, `${TD.pyRepr(gone)}。**捨てた／しまったものが一軍に居る**`);
});
test("**捨てたと書いた ID が正本に在れば、器が拾う**（陽性対照。器を実際に呼ぶ）", () => {
  const fake = structuredClone(cd);
  if (firstPromoted) fake[firstPromoted].state = "dropped";
  const got = firstPromoted ? cdGoneGap(fake) : null;
  assert.ok(firstPromoted !== null && pyEq(got, [`${firstPromoted}:dropped`]),
    `昇格済みの候補: ${pstr(firstPromoted ?? undefined)} / 拾えたもの: ${got ? TD.pyRepr(got) : "—"}。**対象が0件のときこそ、対照が要る**`);
});

//   ⑤ A candidate that claims two or more cases writes the range it searched (one case does not promote) /
//   2 件以上を主張する候補は、探した範囲を書いている（1 件では昇格しない）
test("**2件以上を主張する候補は、探した範囲を書いている**", () => {
  const noScope = sortCp(Object.entries(cd).filter(([, v]) => Number(pget(v, "count", 0)) >= 2 && !truthy(pget(v, "searched"))).map(([k]) => k));
  assert.ok(!noScope.length, `${TD.pyRepr(noScope)}。**範囲が無いと「探していないだけ」と区別できない**`);
});

// ---- **試験が、文書のファイル名を持たないこと**（2026-08-31。段6）
//   The states of a document are four words; with the words not fixed, the states grow and cannot be read /
//   文書の状態の語彙を固定する。欄だけ残って語彙の説明が消えると、綴りが増える
const CL_STATES = ["current", "moved", "dropped", "archived"];
test(`**文書の状態が4語のいずれか**（${sortCp(CL_STATES).join("/")}）`, () => {
  const bad = sortCp(Object.entries(TD.load("claim")).filter(([, v]) => !CL_STATES.includes(TD.pyStr(pget(v, "state", "")))).map(([i, v]) => `${i}=${pstr(pget(v, "state"))}`));
  assert.ok(!bad.length, `${TD.pyRepr(bad)}。**語彙を決めないと、状態が増えて読めなくなる**`);
});

// ---- **日誌が、台帳へ戻ってきていない**（2026-09-03。契約試験から移した、P4 段3-5、2026-11-12）
//   Moving the journal out once is not enough: tomorrow someone writes a journal on the ledger side again. The check uses the same
//   formula as the tool (blocks() / dated() of scripts/split_log.mts); two formulas for one thing let one of them rot.
//   日誌を 7 本切り出した（台帳側 10,067 → 3,724 行）。**移すだけでは、明日また台帳側に日誌を書く。** 1 回きりの掃除で終わらせない。
//   **器と同じ判定式を使う。**（split_log.mts の blocks・dated）同じことを見る式を 2 つ持つと片方が腐る（2026-09-02、不変条件5）。
//   An independent review measured three ways through (2026-09-03), all closed: ① two lines or fewer passed (no threshold now),
//   ② splitting passed (12 lines as six blocks of two gave 0; neighbouring dated blocks are counted together), ③ the words of the
//   bookmark could be written in the body (the bookmark is matched strictly from the head of the line).
//   独立レビューが 3 つの抜け方を実測し、3 つとも塞いだ: ①2 行以下は素通り → 閾値を外した ②割れば通る → 隣り合う日付つきの塊を
//   まとめて数える ③栞の字面を本文から書ける → 栞を行頭から厳密に照合する。
//   **The way out stays**: a dated chapter can be ledger (the date in 10_families §0 is the day of the decision); writing
//   `この章は台帳である` lets it pass. **False negatives are not covered**: a date is a proxy for "journal", and "a journal with no
//   date" has no control. The range is all the ledger documents; the ones not cut yet are counted and tied to the mark.
//   **逃げ道は残す**: 日付つきでも台帳のことがある → `この章は台帳である` と書けば通る。**偽陰性は覆えていない**（「日誌なのに
//   日付が無い」には対照が無い）。範囲は台帳のすべてで、未着手は数えて印で縛る。
const LB_PTR = /^\*\*この[章節]の本文は `docs\/\S+` に移した。\*\*/u;   // the bookmark, strictly from the head / 栞は行頭から厳密に

/** The journal blocks left on the ledger side. The controls and the real check both go through here /
 *  台帳側に残っている日誌の塊。対照も本体もここを通す */
function logBack(src: string): string[] {
  const t = readFileSync(src, "utf-8").split("\n");
  const bs = SL.blocks(t);
  const out: string[] = [];
  let i = 0;
  while (i < bs.length) {
    const [a, b] = bs[i];
    if (!SL.dated(t, a, b)) { i++; continue; }
    //   Neighbouring dated blocks are counted together (closes "splitting passes") / 隣り合う日付つきの塊をまとめる（割れば通る、を塞ぐ）
    let j = i;
    while (j + 1 < bs.length && SL.dated(t, bs[j + 1][0], bs[j + 1][1])) j++;
    const body: string[] = [];
    for (let x = i; x <= j; x++) {
      body.push(...t.slice(bs[x][0] + 1, bs[x][1]).filter((y) => SL.strip(y) !== "" && !LB_PTR.test(SL.strip(y)) && !/^[-=]*$/.test(SL.strip(y))));
    }
    if (body.length && !body.some((y) => y.includes("は台帳である"))) out.push(`${basename(src)}: ${cut(t[a], 40)}（${body.length}行 / ${j - i + 1}塊）`);
    i = j + 1;
  }
  return out;
}

//   The place is taken from the declaration (corpus.theory of ratchet.json), not built; with no declaration the check is out of
//   scope. What is counted is the skill-ops documents; the mark sits in D-AUTH (the owner is the counted side, 2026-09-21, R1-3).
//   置き場は組み立てず宣言（ratchet.json の corpus.theory）から引き、宣言が無ければ担当外。数える対象は skill-ops の文書、
//   印は D-AUTH に在る（持ち主は数える対象の側、2026-09-21、R1-3）。
//   Resolved by corpusDir() like the other declared places, so an absolute path is used as is (os.path.join did; review of 段3-5) /
//   ほかの宣言の置き場と同じく corpusDir() で解く（絶対の道はそのまま。旧 os.path.join と同じ。段3-5 の査読）
const lbDocs = corpusDir("theory");
if (lbDocs) {
  const head = (f: string): string => f.split("_")[0];
  const ls = sortCp(readdirSync(lbDocs));
  const led = ls.filter((f) => f.endsWith(".md") && !head(f).endsWith("a"));
  //   A journal may also sit in the `journal` place (2026-09-25, 段2 の B) / 日誌は journal の置き場にも在りうる
  const jdir = corpusDir("journal");
  const cutOut = (d: string, f: string): boolean => readdirSync(d).some((g) => g.startsWith(head(f) + "a_") && g.endsWith(".md"));
  const done = led.filter((f) => cutOut(lbDocs, f) || (!!jdir && cutOut(jdir, f)));
  const todo = led.filter((f) => !done.includes(f));
  const bad = done.flatMap((f) => logBack(join(lbDocs, f)));
  test(`**日誌が、台帳へ戻ってきていない**（切り出し済み ${done.length}本）`, () => {
    assert.ok(!bad.length, `${TD.pyRepr(bad)}。**\`docs/NNa_*_log.md\` へ移すか、\`この章は台帳である\` と書くこと**`);
  });
  //   The not-yet-cut ones are counted and tied by the mark; the number lives only in the mark (docs/00). The file name is not
  //   spelt, and a missing path gives '' so the check fails with a name instead of killing the run (2026-09-21, R1-2) /
  //   未着手を数えて印で縛る（数は印の中にだけ置く）。ファイル名を直書きしない。道が切れていたら '' にして、名前の付いた ✗ にする
  const mark = `日誌の切り出し: **${done.length}本 / ${led.length}本**（未着手 **${todo.length}本**）`;
  const ap = TD.docPath("D-AUTH", REPO);
  const auth = existsSync(ap) ? readFileSync(ap, "utf-8") : "";
  if (!!jdir || ls.some((f) => head(f).endsWith("a"))) {
    test(`**切り出しの進みが、印で書いてある**（${done.length}/${led.length}）`, () => {
      assert.ok(auth.includes(mark), `この1行が要る: \`${mark}\`。**黙って減らさない**`);
    });
  } else {
    console.log("  — [日誌] **日誌の置き場（`journal`）を宣言していない。切り出しの進みの印は担当外**");
  }
} else {
  console.log("  — [日誌] **この木は理論の文書を宣言していない。切り出しの印は担当外**");
}

//   Four controls: the three ways through the review measured, and the one way out /
//   対照 4 つ。レビューが実測した 3 つの抜け方と、逃げ道の 1 つ
test("**1行でも／割っても／栞を真似ても拾い、宣言が在れば通す**（陽性3 ＋ 陰性1。器を実際に呼ぶ）", () => {
  const d = tmp("lb-");
  const w = (body: string): string[] => { const p = join(d, "99_x.md"); writeFileSync(p, body, "utf-8"); return logBack(p); };
  const c1 = w("# x\n\n## 1. 測った（2026-09-03）\n\nあ\n");   // ㋐ one line / 1 行でも拾う
  const c2 = w("# x\n\n### 1. 測った（2026-09-03）\n\nあ\nい\n"   // ㋑ three blocks of two / 2 行ずつ 3 塊に割っても拾う
    + "### 2. 測った（2026-09-03）\n\nう\nえ\n"
    + "### 3. 測った（2026-09-03）\n\nお\nか\n");
  const c3 = w("# x\n\n## 1. 測った（2026-09-03）\n\n"   // ㋒ the bookmark's words in the body / 栞の字面を本文に混ぜても拾う
    + "あ（`docs/99a_x.md` に移した。**）\nい\n");
  const c4 = w("# x\n\n## 1. 測った（2026-09-03）\n\n"   // ㋓ the declaration lets it pass / 宣言が在れば通す
    + "あ\n**この章は台帳である。**\n");
  assert.ok(c1.length === 1 && c2.length === 1 && c3.length === 1 && !c4.length,
    `1行:${TD.pyRepr(c1)} ／ 3塊:${TD.pyRepr(c2)} ／ 栞まね:${TD.pyRepr(c3)} ／ 宣言:${TD.pyRepr(c4)}`);
});

//   The tool stops before writing when the arguments are not exactly 4 (review of 段3-5: with 2〜3 it wrote "moved to undefined"
//   into the source with rc 0) / 器は引数がちょうど 4 個でなければ書く前に rc 2 で止める（段3-5 の査読: 2〜3 個で元の文書に
//   「undefined に移した」を書いて rc 0 だった）
test("**日誌の器は、引数が足りなければ書かずに止まる**（2 個・3 個で rc 2、元の文書は 1 バイトも変わらない。4 個なら切り出す）", () => {
  const d = tmp("sl-args-");
  const doc = "# x\n\n## 1. 測った（2026-09-03）\n\nあ\n\n## 2. 決まり\n\nい\n";
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const tool = join(PLUGIN, "scripts", "split_log.mts");
  for (const extra of [["log.md"], ["log.md", "日誌"]]) {
    const src = join(d, `src${extra.length}.md`);
    writeFileSync(src, doc);
    const r = spawnSync(process.execPath, [tool, src, ...extra.map((x) => join(d, x))], { encoding: "utf-8", env, timeout: 30_000 });
    assert.equal(r.status, 2, `引数 ${1 + extra.length} 個: rc=${r.status} ${r.stderr}`);
    assert.equal(readFileSync(src, "utf-8"), doc, `引数 ${1 + extra.length} 個: 元の文書が変わった`);
  }
  const src = join(d, "src4.md");
  writeFileSync(src, doc);
  const r = spawnSync(process.execPath, [tool, src, join(d, "log4.md"), "日誌", "台帳"], { encoding: "utf-8", env, timeout: 30_000 });
  assert.equal(r.status, 0, `引数 4 個: rc=${r.status} ${r.stderr}`);
  assert.ok(existsSync(join(d, "log4.md")) && readFileSync(src, "utf-8") !== doc, "引数 4 個: 切り出していない（陽性対照）");
});
