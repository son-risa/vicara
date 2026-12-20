// The checks of families, patterns (手筋) and axis 2, moved from the contract test (P4: the contract test into TypeScript, 2026-11-11).
// They read the topology data through scripts/topology_data.mts (the TS reader; the contract test used topology_data.py as _TD).
// The old checks sat in these sections of the contract test: "手筋Pの「消す族」は、族の表に在る ID で書く", "族と手筋が、両側から名指しし合っていること",
// "未決を集める節が、最終更新を持つこと", "一軍に入る門: 必須の欄が埋まっている" with "軸2「レギュラー後の輪」の欄は、まず数える", "両側の照合を、実際に走らせる",
// "手筋と条の対応が、実装と合っていること", "族の行が持つ数には、測った日が在る" (with "本体すべてが台帳へ書ける"), "族の台帳が、自分と食い違わないこと",
// "発見者の欄を、全機構に強制する" and "ここから別の族" (invariants 7, 9, 11, 12, 13).
// The ledger name table (④⑤, "台帳の名前の表が、新旧の行を 1 つに揃える") is not here: it moved with evals/ledger_names.mts to
// tests/test_decisions.ts (P4 stage 3-4, 2026-11-12).
// The contract test runs this file and counts it as "TS の試験 test_topology_families.ts: …".
// 族・手筋・軸2 の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）。繋ぎの正本は scripts/topology_data.mts（TS の読み手）で読む
// （契約試験は topology_data.py を _TD として読んでいた）。
// 台帳の名前の表（④⑤「新旧の行を 1 つに揃える」）はここに無い。evals/ledger_names.mts と一緒に tests/test_decisions.ts へ移した（P4 段3-4、2026-11-12）。
// 契約試験はこの file を走らせ、「TS の試験 test_topology_families.ts: …」として数える。
//
//   Nothing is written: every check reads the repo (data/, docs, hooks). A probe puts a fake into TD._CACHE and takes it out again /
//   何も書かない。どの検査も repo（data/・文書・門）を読むだけ。陽性対照は TD._CACHE に偽物を置き、必ず戻す
//
//   **Python's regex, not JS's** / **正規表現は Python と同じ意味に**:
//     Python's \d and \b are Unicode-aware on str. \d is written \p{Nd} here, and \b around a token is written as the lookarounds
//     (?<!W) / (?!W) with W = [\p{L}\p{N}_] (Python's \w is str.isalnum() or "_"). With JS's ASCII \b, "pr-guardが" would be read as
//     "pr-guard" (Python does not: "d" and "が" are both word characters), and the count of material names would differ.
//     Python の str の \d・\b は Unicode を見る。\d は \p{Nd} と書き、語の前後の \b は W = [\p{L}\p{N}_]（Python の \w は str.isalnum() か "_"）の
//     先読み・後読みで書く。JS の ASCII の \b だと「pr-guardが」を pr-guard と読む（Python は「d」と「が」がどちらも語の字なので読まない）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as TD from "../scripts/topology_data.mts";
import { gatePath } from "../scripts/gate_files.mts";
import * as GF from "../scripts/gate_files.mts";

type Row = Record<string, unknown>;
const SELF = fileURLToPath(import.meta.url);
const PLUGIN = join(dirname(SELF), "..");
const HOOKS = join(PLUGIN, "hooks");
const REPO = join(PLUGIN, "..", "..");
const NOT_A_HOOK = ["_base.py"];

const read = (p: string): string => readFileSync(p, "utf-8");
const W = "[\\p{L}\\p{N}_]";
/** Python's "\b" before / after a token that starts / ends with a word character / 語の字で始まる・終わる字の前後の Python の \b */
const B0 = `(?<!${W})`;
const B1 = `(?!${W})`;
/** Python's dict.get(k, "") / Python の dict.get(k, "") */
const at = (row: Row | undefined, c: string, dflt: unknown = ""): unknown => (row && Object.hasOwn(row, c) ? row[c] : dflt);
/** Python's str(v).strip() / Python の str(v).strip() */
const sstrip = (v: unknown): string => TD.pyStrip(TD.pyStr(v));
/** Python's truthiness of a JSON value / JSON の値の Python の真偽 */
const truthy = (v: unknown): boolean =>
  !(v === undefined || v === null || v === false || v === 0 || v === "" || (Array.isArray(v) && v.length === 0)
    || (typeof v === "object" && !Array.isArray(v) && Object.keys(v as Row).length === 0));
/** Python's sorted() of strs (code point order) / Python の str の sorted()（code point の順） */
const sorted = (xs: Iterable<string>): string[] => [...xs].sort(TD.cmpCp);
const pyList = (xs: unknown[]): string => TD.pyRepr(xs);
/** Python's int() of a run of Unicode digits (Nd comes in aligned runs of ten) / Unicode の数字の並びの Python の int()（Nd は 10 字ずつ揃って並ぶ） */
const ND = /^\p{Nd}$/u;
function pyInt(s: string): number {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    let start = cp;
    while (start > 0 && ND.test(String.fromCodePoint(start - 1))) start -= 1;
    n = n * 10 + ((cp - start) % 10);
  }
  return n;
}
/** Python's str slicing by code points / Python の str の切り出し（code point で数える） */
const cpSlice = (s: string, a: number, b?: number): string => Array.from(s).slice(a, b).join("");
const range1 = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
const sameNums = (a: number[], b: number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

// ---- 登録簿と、この木の担当（契約試験の _CORPUS・_cl_in_scope・_has・_corpus_dir・_doc_text） ----
let CORPUS: Row = {};
try { CORPUS = (JSON.parse(read(join(REPO, "ratchet.json"))).corpus as Row) || {}; } catch { CORPUS = {}; }
/** **この木の担当か。**corpus 欄が無ければ ratchet 自身の文書（常に担当）。名簿に無い ID は落ちる（Python の KeyError と同じ） */
function inScope(ident: string): boolean {
  const claims = TD.load("claim");
  if (!Object.hasOwn(claims, ident)) throw new Error(`KeyError: '${ident}'`);
  const c = at(claims[ident], "corpus", null);
  return !truthy(c) || Object.hasOwn(CORPUS, c as string);
}
/** 宣言された資料の置き場。宣言が無い／実物が無ければ null。Python の os.path.join と同じく、宣言の末尾の / を残す */
function corpusDir(name: string): string | null {
  const d = CORPUS[name];
  if (!truthy(d)) return null;
  const p = join(REPO, d as string) + ((d as string).endsWith("/") ? "/" : "");
  return existsSync(p) && statSync(p).isDirectory() ? p : null;
}
/** Python の os.path.dirname（末尾が / なら、その / を落とすだけ） */
const pyDirname = (p: string): string => (p.endsWith("/") ? p.slice(0, -1) : dirname(p));
/** 登録簿の文書を読む。担当外・不在なら '' */
function docText(ident: string): string {
  const p = TD.doc_path(ident, REPO);
  return !inScope(ident) || !existsSync(p) ? "" : read(p);
}
const offNote = (ident: string): string => `**担当外**（${ident} の宣言が無い）`;

// ---- **手筋Pの「消す族」は、族の表に在る ID で書く**（2026-08-30）-----------
//   段2.6 —— 鎖を繋ぐ。ID を先に置き、名前を括弧で残す。機構は ID で照合し、名前は人が読む（突き合わせの規則そのものを消した）。
//   ★ この枝は検査 5 件を丸ごと飛ばす（契約試験と同じ。理論の文書を宣言していない木では名前ごと出ない）。黙って飛ばさず、担当外を刷る
const TOPO = TD.doc_path("D-TOPO", REPO);
const FAM_IDS = new Set(Object.keys(TD.load("family")));
const pIds = (tail: string): string[] => [...tail.split("（")[0].matchAll(/([A-Z]-\p{Nd}+)/gu)].map((m) => m[1]);
if (!existsSync(TOPO)) {
  console.log("  — [表1・§3.5] **この木は理論の文書を宣言していない。手筋の通番・族ID の照合・§3.5 の数（検査 5 件）は担当外**");
} else {
  const tp = read(TOPO);
  const PAT = TD.load("pattern");
  const pRows: [string, string][] = TD.ids("pattern").map((k) => {
    const v = PAT[k];
    const fams = at(v, "families", []) as string[];
    return [cpSlice(k, 1), fams.join("・") || TD.pyStr(at(v, "note"))];
  });
  //   数を直書きしない。① 通番で欠番が無いこと ② 本文が書く数と一致すること
  const pn = pRows.map(([x]) => pyInt(x)).sort((a, b) => a - b);
  const pmax = pn.length ? Math.max(...pn) : 0;
  test(`**表1 の手筋が通番でそろっている**（P1〜P${pmax}、${pRows.length}行）`, () => {
    assert.ok(pn.length ? sameNums(pn, range1(pmax)) : false,
      `**1桁の手筋は桁を揃えるため空白2つで書かれている** —— \`^P\\d+ \\S\` だと P1〜P9 を取り逃がす（\`check_consolidation.py:118\` に同じ記録）。いま: ${pyList(pn)}`);
  });
  //   本文が書く数と、正本の件数が一致すること。4 種すべてを見る（2026-09-11。もとは手筋の 1 行だけを見ていた）
  test(`**§3.5 の表の 4 種の数が、正本の件数と一致する**（族${TD.ids("family").length}/強制点${TD.ids("point").length}/`
    + `機構${TD.ids("mechanism").length}/手筋${TD.ids("pattern").length}）`, () => {
    const ng: string[] = [];
    for (const [lbl, kind] of [["族", "family"], ["強制点E", "point"], ["機構M", "mechanism"], ["手筋P", "pattern"]]) {
      const real = TD.ids(kind).length;
      const m = new RegExp(`\\*\\*${lbl}\\*\\*.*?\\*\\*(\\p{Nd}+)種\\*\\*`, "u").exec(tp);
      if (!m || pyInt(m[1]) !== real) ng.push(`${lbl}: 本文 ${m ? m[1] : "書いていない"} / 実物 ${real}`);
    }
    assert.deepEqual(ng, [], `${pyList(ng)}。**足したのに、数を書いた行を直していない**`);
  });
  const badId: string[] = [];
  const nofam: string[] = [];
  for (const [n, tail] of pRows) {
    const ids = pIds(tail);
    if (!ids.length) { nofam.push(`P${n}`); continue; }
    for (const i of ids) if (!FAM_IDS.has(i)) badId.push(`P${n}: ${i}`);
  }
  test(`**表1 が挙げる族ID は、すべて族の表に在る**（族 ${FAM_IDS.size}種）`, () => {
    assert.deepEqual(badId, [], `表に無い: ${pyList(badId)}。**名前で書くと、突き合わせに正規化が要る**`);
  });
  //   族を持たない手筋は、持たないと明記されていること（黙って空にしない）
  test("**族を持たない手筋は、持たないと書いてある**（黙って空にしない）", () => {
    assert.ok(pRows.filter(([, t]) => !pIds(t).length).every(([, t]) => t.includes("族なし") || t.includes("層の指定")), pyList(nofam));
  });
  //   陽性対照 —— 在らない族ID を1つ混ぜたら、落ちること。本物の行を混ぜない（対照は、対照だけで閉じる）
  test("**在らない族ID を足すと落ちる**（この検査が噛んでいる）", () => {
    const probe: [string, string][] = [["99", "Z-9（在らない族）"], ["98", "T-9（在る族）"]];
    const pb = sorted(probe.flatMap(([n, t]) => pIds(t).filter((i) => !FAM_IDS.has(i)).map((i) => `P${n}: ${i}`)));
    assert.deepEqual(pb, ["P99: Z-9"], `${pyList(pb)}。**在る族（T-9）は挙がらないこと**も同時に見る`);
  });
}

// ---- **族と手筋が、両側から名指しし合っていること**（2026-08-31。段B）------
//   片側だけ書くと、繋がっていないのに繋がって見える。手筋の families は配列、族の bind は散文（「（」の前だけを見る規約）
{
  const p2f = new Map<string, Set<string>>();
  const f2p = new Map<string, Set<string>>();
  const cell = new Map<string, string>();
  for (const [k, v] of Object.entries(TD.load("pattern"))) p2f.set(k, new Set(at(v, "families", []) as string[]));
  for (const [i, v] of Object.entries(TD.load("family"))) {
    const c = at(v, "bind") as string;
    f2p.set(i, new Set([...c.split("（")[0].matchAll(/P(\p{Nd}+)/gu)].map((m) => m[1])));
    cell.set(i, TD.pyStrip(c));
  }
  //   ① 台帳が指す手筋が、その族を書いていること
  test(`**族の台帳が指す手筋が、その族を消すと書いている**（族 ${f2p.size}種）`, () => {
    const lk1 = sorted([...f2p].flatMap(([f, ps]) => [...ps].filter((x) => !(p2f.get("P" + x) ?? new Set()).has(f)).map((x) => `${f}→P${x}`)));
    assert.deepEqual(lk1, [], `${pyList(lk1)}。**片側だけだと、繋がっていないのに繋がって見える**`);
  });
  //   ② 手筋が指す族が、その手筋を書いていること（保留を明記した族は除く。T-2 は台帳が「× 縛れない」と実測で書いている）
  const hold = new Set([...cell].filter(([, c]) => c.startsWith("**×**")).map(([f]) => f));
  test(`**手筋が消すと書いた族が、その手筋を指している**（**× と書いた族 ${hold.size}種は除く**）`, () => {
    const lk2 = sorted([...p2f].flatMap(([p, fs]) => [...fs]
      .filter((f) => !hold.has(f) && !(f2p.get(f) ?? new Set()).has(cpSlice(p, 1))).map((f) => `P${cpSlice(p, 1)}→${f}`)));
    assert.deepEqual(lk2, [], pyList(lk2));
  });
  //   ③ 規約が読める場所に在るかは、検査しない（語の在否しか見ないので）。④ 陽性対照 —— 括弧の中に書いたら、拾わないこと
  test("**括弧の中の ID は拾わない**（この規約が噛んでいる）", () => {
    const probe = [..."X-1・X-2（X-3 を含む）".split("（")[0].matchAll(/[A-Z]-\p{Nd}+/gu)].map((m) => m[0]);
    assert.deepEqual(probe, ["X-1", "X-2"], `${pyList(probe)}。**括弧の中に書くと「書いていない」と読まれる**`);
  });
}

// ---- **未決を集める節が、最終更新を持つこと**（2026-08-31。案d）------------
//   集める節自身が古びる。→ 最終更新の日付を要求する。担当外の資料は問わない（D-TOPO は外の木に在りうる）
for (const [ucId, ucSec] of [["D-README", "## 未解決"], ["D-TOPO", "5. いま何が測れていないか"]]) {
  if (!inScope(ucId)) { console.log(`  — [最終更新] **この木は ${ucId} を宣言していない。担当外**`); continue; }
  const f = TD.doc_path(ucId, REPO);
  const secName = cpSlice(ucSec.replace(/^[# ]+/, ""), 0, 18);
  test(`**${basename(f)} の「${secName}」が最終更新を持つ**`, () => {
    const t = docText(ucId);
    const i = t.indexOf(ucSec);
    //   Python は 900 字（code point）を切り出す。i は UTF-16 の位置なので、頭を切ってから code point で数える
    const head = i >= 0 ? cpSlice(t.slice(i), 0, 900) : "";
    assert.ok(i >= 0 && /最終更新: *20\p{Nd}\p{Nd}-\p{Nd}\p{Nd}-\p{Nd}\p{Nd}/u.test(head), "**この節は古くなりやすい。** 日付が無いと、いつの話か読めない");
  });
}

// ---- **一軍に入る門: 必須の欄が埋まっている**（2026-09-01。段0）--------------
//   種別名をここに書かない。kinds.json の required が決め、器の holes() が引く
const holeAll: Record<string, [string, string][]> = Object.fromEntries(Object.keys(TD.kinds()).map((k) => [k, TD.holes(k)]));

// ---- **軸2「レギュラー後の輪」の欄は、まず数える（止めない）**（2026-09-04。段0.5）------
/** 辞書 d のうち、欄 col が空の項目数。純関数（駆動して数え方を検査できる） */
const countEmpty = (d: Record<string, Row>, col: string): number => Object.keys(d).filter((i) => !sstrip(at(d[i], col))).length;
const axis2Empty = (kind: string, col: string): number => countEmpty(TD.load(kind), col);
//   段2: 強制点の material・made_by は required へ移した。手筋の blind は 16 行が規則上埋められないので錨のまま数える
const AXIS2: Record<string, number> = { "pattern/blind": axis2Empty("pattern", "blind") };
test("**軸2 の欄が名簿に宣言されている**（手筋 blind は columns のみ ／ 強制点 material・made_by は段2で required に入った）", () => {
  const ks = TD.kinds();
  const pc = ks.pattern.columns, pr = ks.pattern.required ?? [], oc = ks.point.columns, or = ks.point.required ?? [];
  assert.ok(pc.includes("blind") && !pr.includes("blind") && ["material", "made_by"].every((c) => oc.includes(c))
    && ["material", "made_by"].every((c) => or.includes(c)), pyList(pc));
});
//   blind が引く ID（族・候補）が、すべて実在する。値の形は <ID>: <1行>。値を持つ行が0なら赤（何も主張しない）
test("patterns: **blind が引く ID（族・候補）が、すべて実在する**（`<ID>: …` の形。値を持つ行が0なら赤）", () => {
  const withVal = Object.entries(TD.load("pattern")).filter(([, r]) => sstrip(at(r, "blind")));
  const known = new Set([...Object.keys(TD.load("family")), ...Object.keys(TD.load("candidate"))]);
  const bad = sorted(withVal.filter(([, r]) => {
    const m = /^([A-Z]-\p{Nd}+):/u.exec(sstrip(at(r, "blind")));
    return !m || !known.has(m[1]);
  }).map(([i]) => i));
  assert.ok(withVal.length > 0 && bad.length === 0, `値を持つ行 ${withVal.length} ／ 形が違うか実在しない: ${pyList(bad)}`);
});
//   数え方が働くこと（もとは 0<=v<=len で恒真だった）。作り物の辞書に当てて、既知の答えと突き合わせる
test("**軸2 の空欄の数え方が働く**（値あり1・空/空白/欄なし の3を空と数える）", () => {
  const fx: Record<string, Row> = { a: { blind: "x" }, b: { blind: "" }, c: { blind: "  " }, d: {} };
  assert.equal(countEmpty(fx, "blind"), 3, `作り物で ${countEmpty(fx, "blind")}（期待 3）`);
});
//   数は名簿（kinds.json の empty_anchor）に置く。ここに直書きしない（下の「直書きしていない」がこの行の形を見る。1 行で書くこと）
const AXIS2_ANCHOR: Record<string, unknown> = Object.fromEntries(Object.entries(TD.kinds()).flatMap(([k, v]) => Object.entries((v.empty_anchor as Row) || {}).map(([c, n]) => [`${k}/${c}`, n])));
/** 錨との食い違い。減っても増えても出す。本体も対照もこれを通す。錨に在って測っていない鍵は（undefined ≠ 錨で）食い違いとして出す */
function anchorGap(now: Record<string, unknown>, anchor: Record<string, unknown>): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  for (const k of Object.keys(anchor)) {
    const v = Object.hasOwn(now, k) ? now[k] : null;
    if (v !== anchor[k]) out[k] = [v, anchor[k]];
  }
  return out;
}
test("**軸2 の空欄が、錨とちょうど一致する**（止めない。埋めたら錨を同じコミットで下げる＝記録。ずれたら赤）", () => {
  const ne = anchorGap(AXIS2, AXIS2_ANCHOR);
  //   錨に無い鍵も見る（欄を足して錨を忘れた）
  const fresh = sorted(Object.keys(AXIS2).filter((k) => !Object.hasOwn(AXIS2_ANCHOR, k)));
  assert.ok(!Object.keys(ne).length && !fresh.length, `錨とずれ: ${TD.pyRepr(ne)} ／ 錨に無い鍵: ${pyList(fresh)}（いま ${TD.pyRepr(AXIS2)}）`);
});
//   ±1 の両側（本体の anchorGap を通す —— !== を > に戻すと減の側が空になり赤）
test("**錨の等号は、増でも減でも赤・一致だけ緑**（±1 の両側。埋め忘れ・戻し忘れの両方を捕まえる）", () => {
  assert.ok(Object.keys(anchorGap({ x: 35 }, { x: 36 })).length > 0 && Object.keys(anchorGap({ x: 37 }, { x: 36 })).length > 0
    && Object.keys(anchorGap({ x: 36 }, { x: 36 })).length === 0);
});
//   錨は名簿に在り、欄の宣言と食い違わない（錨の欄は columns に在り、required に無い）。錨が1つも無ければ、この節は何も数えていない
test("**錨の欄は名簿の columns に在り、required に無い**（錨は名簿 `empty_anchor` から読む。空でない）", () => {
  const bad = Object.entries(TD.kinds()).flatMap(([k, v]) => Object.keys((v.empty_anchor as Row) || {})
    .filter((c) => !(v.columns || []).includes(c) || (v.required || []).includes(c)).map((c) => `${k}/${c}`));
  assert.ok(Object.keys(AXIS2_ANCHOR).length > 0 && !bad.length, `錨=${TD.pyRepr(AXIS2_ANCHOR)} 食い違い=${pyList(bad)}`);
});
//   強制点の material に現れる器の名は、すべて実在する。両側に語境界（Python の \b。上の註）
const MAT_TOK = new RegExp(`${B0}([a-z]+-guard)${B1}|${B0}(dispatch|ci_local|check_skill|registry\\.json|mutations\\.json|runtime\\.json|`
  + `agents/[a-z-]+\\.md|review/<key>\\.json|ci-local\\.json)${B1}`, "gu");
function matExists(n: string): boolean {
  if (n === "review/<key>.json" || n === "ci-local.json") return true; // 状態の置き場の名（走行時にできる）
  return [`plugins/vicara/hooks/${n}.py`, `plugins/vicara/hooks/${n}.mts`, `plugins/vicara/hooks/${n}`, `plugins/vicara/vendor/maynae/hooks/${n}.mts`,
    `plugins/vicara/scripts/${n}.py`, `plugins/vicara/scripts/${n}.mts`, `plugins/vicara/skills/ratchet-tools/scripts/${n}.py`, `plugins/vicara/skills/ratchet-tools/scripts/${n}.mts`,
    `plugins/vicara/skills/ratchet-tools/scripts/adapters/${n}.py`, `plugins/vicara/${n}`, `plugins/vicara/tests/${n}`,
    `plugins/vicara/skills/ratchet-tools/${n}`, `ops/skill-ops/${n}`].some((c) => existsSync(join(REPO, c)));
}
const matNames: [string, string][] = Object.entries(TD.load("point"))
  .flatMap(([k, v]) => [...TD.pyStr(at(v, "material")).matchAll(MAT_TOK)].map((m) => [k, m[1] || m[2]] as [string, string]));
//   語境界が Python と同じであること（repo の data には器の名の直後に語の字が続く所が無いので、上の 2 本では ASCII の \b との違いが出ない）
//   答えは Python 3.14 の re で一度だけ取り、値として書いた
test("enforcement: **material の器の名の語境界は Python の `\\b` と同じ**（`pr-guardが`・`ぴpr-guard` は読まず、`「pr-guard」` は読む）", () => {
  const got = ["pr-guardが読む", "ぴpr-guard","「pr-guard」・dispatch。", "agents/peer.md を"].map((s) => [...s.matchAll(MAT_TOK)].map((m) => m[1] || m[2]));
  assert.deepEqual(got, [[], [], ["pr-guard", "dispatch"], ["agents/peer.md"]]);
});
test("enforcement: **material に現れる器の名が、すべて実在する**（改名で黙って腐らない。名を持つ行が0なら何も主張していない）", () => {
  const missing = sorted(new Set(matNames.filter(([, n]) => !matExists(n)).map(([k, n]) => `${k}: ${n}`)));
  const named = new Set(matNames.map(([k]) => k)).size;
  assert.ok(named > 0 && !missing.length, `名を持つ行 ${named} ／ 実在しない: ${pyList(missing)}`);
});
//   抽出できないものを「無い」と読まない。抽出した名の総数を名簿の錨（point.name_anchor.material）と突き合わせる
test("enforcement: **material から抽出した名の総数が、名簿の錨と一致する**（抽出できなくなった改名を「無い」と読まない）", () => {
  const anchor = at((at(TD.kinds().point as Row, "name_anchor", null) as Row) || {}, "material", null);
  assert.ok(anchor !== null && matNames.length === anchor, `抽出 ${matNames.length} ／ 錨 ${TD.pyRepr(anchor)}`);
});
//   数をここに直書きしていない（自分の本文を読む。二重帳簿を作らない）。錨の代入行が名簿（TD.kinds()）から読む形であることを要求する。
//   契約試験では契約試験自身の `_AXIS2_ANCHOR = … _TD.kinds()` の行を見ていた。いまはこの file の `const AXIS2_ANCHOR … TD.kinds()` の行を見る
test("**錨の数を、契約試験に直書きしていない**（代入行が名簿 `_TD.kinds()` から読む形であることを要求。数が2箇所に在ると片方だけ動いて嘘になる。族 I-42・N-60）", () => {
  assert.match(read(SELF), /^const AXIS2_ANCHOR\b[^\n=]*=[^\n]*\bTD\.kinds\(\)/m);
});

test("**必須の欄が、すべて埋まっている**", (t) => {
  const ng = Object.fromEntries(Object.entries(holeAll).filter(([, v]) => v.length).map(([k, v]) => [k, v.slice(0, 4)]));
  t.diagnostic(`（${Object.keys(holeAll).length}種 / ${Object.keys(holeAll).reduce((s, k) => s + (TD.kinds()[k].required || []).length, 0)}欄）`);
  assert.deepEqual(ng, {}, `${TD.pyRepr(ng)}。**空欄の行を一軍に入れると、後から検査を足しても通ってしまう**`);
});

/** 偽物を TD._CACHE に置いて fn を呼び、必ず元に戻す（置く前に無ければ消す） */
function withFake<T>(file: string, fake: unknown, fn: () => T): T {
  const had = TD._CACHE.has(file);
  const orig = TD._CACHE.get(file);
  try {
    TD._CACHE.set(file, fake);
    return fn();
  } finally {
    if (had) TD._CACHE.set(file, orig);
    else TD._CACHE.delete(file);
  }
}
/** 辞書の値（dict）を 1 段写す（Python の {k: dict(v) if isinstance(v, dict) else v}） */
const copy1 = (d: Row): Row => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Row) } : v]));

//   陽性対照 —— 門が本当に噛むか。空欄を1つ作って、拾えること。全種別で回す（1種別だけの対照は、他の種別について何も主張していない）
test(`**門が、空欄を拾う**（陽性対照。**${Object.keys(TD.kinds()).length}種すべて**で当てる）`, () => {
  const ng: [string, string][] = [];
  for (const hk of Object.keys(TD.kinds())) {
    const reqs = TD.kinds()[hk].required || [];
    const file = TD.kinds()[hk].file;
    if (!reqs.length || !TD.ids(hk).length) { ng.push([hk, "必須の欄またはデータが無い"]); continue; }
    const req = reqs[reqs.length - 1]; // 最後の欄を使う（name に偏らせない）
    const hid = TD.ids(hk)[0];
    const fake = copy1(TD._CACHE.get(file) ?? TD._read(file));
    (fake[hid] as Row)[req] = "";
    const got = withFake(file, fake, () => TD.holes(hk));
    if (!got.some(([i, c]) => i === hid && c === req)) ng.push([hk, req]);
  }
  assert.deepEqual(ng, [], `${TD.pyRepr(ng)}。**拾えないなら、上の 0件は何も主張していない**`);
});

//   「決めた」と「空」を、字面で分ける。1文字だけのダッシュは U+2212 に限る。他は禁じる（迷ったら空にすればよい。空なら門が止まる）
const DASH_NG = "-\u2010\u2012\u2013\u2014\u2015\uff0d";
/** 1文字だけのダッシュで、U+2212 でないものを探す。対照も本体も、この関数を通す。宣言された欄だけを見る。
 *  Python の `s in _DASH_NG` は部分文字列を見るので、ここも includes で見る */
function dashScan(load: (k: string) => Record<string, Row>): string[] {
  const out: string[] = [];
  for (const k of Object.keys(TD.kinds())) {
    const cols = TD.kinds()[k].columns;
    for (const [i, v] of Object.entries(load(k))) {
      for (const c of cols) {
        const val = at(v, c);
        const t = TD.pyStrip(typeof val === "string" ? val : Array.isArray(val) ? val.map(TD.pyStr).join("・") : TD.pyStr(val));
        if (t && DASH_NG.includes(t)) out.push(`${k}/${i}/${c} = U+${t.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`);
      }
    }
  }
  return out;
}
test("**1文字のダッシュは `−`(U+2212) に限る**（「決めた」と「空」を字面で分ける）", () => {
  const bad = dashScan(TD.load);
  assert.deepEqual(bad, [], `${pyList(bad)}。**U+2212 以外は門を通らない。迷ったら空にすること（空なら門が止まる）**`);
});
//   陽性対照 —— 禁じた字を宣言された欄すべてに入れた台帳を、走査に食わせる。全種別 × 全欄（1点に注入する限り、点を動かしても穴が動くだけ）
function dashLoadProbe(kind: string): Record<string, Row> {
  const d = copy1(TD.load(kind)) as Record<string, Row>;
  for (const col of TD.kinds()[kind].columns) d[TD.ids(kind)[0]][col] = "\u2014"; // EM DASH
  return d;
}
{
  const want = Object.values(TD.kinds()).reduce((s, v) => s + v.columns.length, 0);
  test(`**禁じた字を混ぜた台帳を、走査が拾う**（陽性対照。器を実際に呼ぶ。**${Object.keys(TD.kinds()).length}種 × 全欄 = ${want}欄**で当てる）`, () => {
    const probe = dashScan(dashLoadProbe);
    assert.ok(probe.length === want && probe.every((x) => x.endsWith("U+2014")),
      `拾えた ${probe.length}件 / 要る ${want}件。**1種別だけ・1欄だけの対照は、残りについて何も主張していない** —— `
      + "点を動かしても、見逃す集合が動くだけである（実測: `[:1]` と `[-1:]` で、外れる欄は**同じ29欄**だった）");
  });
}

//   必須の欄が、減っていないこと。等号で見る（減っても増えても赤）。数を required から生成する形は採らない（生成すると常に一致し、何も主張しない）。
//   増やすときは、この行も一緒に上げること。それが記録になる。point を 5 → 6 に上げた（2026-09-14、seam_kind）
const REQ_N: Record<string, number> = { family: 7, point: 6, mechanism: 2, pattern: 8, topology: 3, candidate: 5, claim: 3, check: 3 };
const reqNow: Record<string, number> = Object.fromEntries(Object.entries(TD.kinds()).map(([k, v]) => [k, (v.required || []).length]));
/** 床との食い違い。減っても増えても出す。比較をここ1箇所に畳む（対照も本体も、この関数を通す） */
function reqGap(now: Record<string, number>, want: Record<string, number>): Record<string, [number, number | null]> {
  const out: Record<string, [number, number | null]> = {};
  for (const [k, n] of Object.entries(want)) {
    const v = Object.hasOwn(now, k) ? now[k] : null;
    if (v !== n) out[k] = [n, v];
  }
  return out;
}
test(`**必須の欄の数が、決めたとおり**（${Object.keys(REQ_N).length}種 / ${Object.values(REQ_N).reduce((a, b) => a + b, 0)}欄。減っても増えても赤くなる）`, () => {
  const diff = reqGap(reqNow, REQ_N);
  const fresh = sorted(Object.keys(reqNow).filter((k) => !Object.hasOwn(REQ_N, k)));
  assert.ok(!Object.keys(diff).length && !fresh.length,
    `食い違い（決めた, いま）: ${TD.pyRepr(diff)} ／ 数を決めていない種別: ${pyList(fresh)}。**門が緩んだことは、門を動かしても分からない**`);
});
//   陽性対照 —— 床が、両側で本当に動くか（本体と同じ関数を通す）
test("**床は、増やしても減らしても赤くなる**（陽性対照。両側で当てる）", () => {
  const ng = [-1, +1].filter((rd) => !Object.keys(reqGap({ ...reqNow, pattern: reqNow.pattern + rd }, REQ_N)).length);
  assert.deepEqual(ng, [], `${pyList(ng)} の向きで赤くならない。**片側だけの対照は、もう片方について何も主張していない**`);
});
//   必須の欄が、持ちうる欄の部分集合であること（綴りの誤りを拾う）
test("**`required` が `columns` の部分集合**（綴りの誤りを拾う）", () => {
  const bad = Object.fromEntries(Object.entries(TD.kinds()).map(([k, v]) => [k, (v.required || []).filter((c) => !v.columns.includes(c))]).filter(([, v]) => v.length));
  assert.deepEqual(bad, {}, `${TD.pyRepr(bad)}。**\`columns\` に無い欄を必須にしても、永久に空のまま**`);
});

// ---- **両側の照合を、実際に走らせる**（2026-09-01。独立レビュー2通目 §5）--
//   cross() は呼び出し0件だった。呼ばない照合は、書いていないのと同じ
for (const [a, b, f, why] of [["pattern", "family", "families", "手筋が消すと書いた族が、正本に実在する"],
  ["pattern", "point", "point", "手筋が指す強制点が、正本に実在する"],
  ["pattern", "mechanism", "mechanism", "手筋が指す機構が、正本に実在する"]]) {
  test(`**${why}**（\`cross(${a}→${b})\`）`, () => {
    const cx = TD.cross(a, b, f);
    assert.deepEqual(cx, [], `片側だけ: ${TD.pyRepr(cx)}。**片方だけ書くと、繋がっていないのに繋がって見える**`);
  });
}
//   陽性対照 —— 在らない ID を混ぜた正本を渡して、cross() に拾わせる（器を実際に呼ぶ）。偽物は patterns.json の名簿の名で置く
test("**`cross()` が、実在しない ID を拾う**（陽性対照。器を実際に呼ぶ）", () => {
  const file = TD.kinds().pattern.file;
  const fake = { ...((TD._CACHE.get(file) as Row) ?? {}), P_probe: { name: "x", families: ["Z-999"], point: "E1", mechanism: "M1" } };
  const hit = withFake(file, fake, () => TD.cross("pattern", "family", "families"));
  assert.ok(hit.some(([k, v]) => k === "P_probe" && v === "Z-999"), `${TD.pyRepr(hit)}。**拾えないなら、上の 0件は何も主張していない**`);
});
//   逆向きも見る。族の「縛る」欄が指す手筋が、正本に実在すること（\bP\d+\b は Python の Unicode の語境界で）
test(`**族が縛ると書いた手筋が、正本に実在する**（${Object.keys(TD.load("family")).length}族）`, () => {
  const pats = TD.load("pattern");
  const bad: [string, string][] = [];
  for (const [fk, fv] of Object.entries(TD.load("family")))
    for (const m of TD.pyStr(at(fv, "bind")).matchAll(new RegExp(`${B0}P\\p{Nd}+${B1}`, "gu")))
      if (!Object.hasOwn(pats, m[0])) bad.push([fk, m[0]]);
  assert.deepEqual(bad, [], `${TD.pyRepr(bad)}。**手筋を消したら、族の欄が宙に浮く**`);
});

// ---- **手筋と条の対応が、実装と合っていること**（2026-08-21）----------------
//   表2 の「実装例」欄（data の impl）が、手筋 → 条の対応表。2桁を読む（もとは 条(\d) で 1 桁しか拾わず、条10 を条1 と読んでいた）
const ruleRe = /条(\p{Nd}+)/gu;
const IMPL_RULES = new Set<string>();
for (const h of ["peer-guard.mts", "hearsay-guard.mts"]) for (const m of read(gatePath(HOOKS, h)).matchAll(ruleRe)) IMPL_RULES.add(m[1]);
test("**表2 が名指しする条が、すべて実装に在る**", () => {
  const cited = new Set(Object.values(TD.load("pattern")).flatMap((v) => [...TD.pyStr(at(v, "impl")).matchAll(ruleRe)].map((m) => m[1])));
  const ghost = sorted([...cited].filter((x) => !IMPL_RULES.has(x)));
  assert.deepEqual(ghost, [], `実装に無い条: ${pyList(ghost.map((x) => "条" + x))}`);
});
//   条は通番で、欠番が無いこと（条N が飛ぶと、読む側が「消えた」と読む）
const RN = [...IMPL_RULES].map(pyInt).sort((a, b) => a - b);
const JO_MAX = RN.length ? Math.max(...RN) : 0;
test(`**条が通番になっている**（条1〜条${JO_MAX}、欠番なし）`, () => {
  assert.ok(RN.length ? sameNums(RN, range1(JO_MAX)) : false, `いま: ${pyList(RN)}`);
});
//   文書が書く「条1〜条N」の N が、実装と一致すること。人が数えない —— 文書を全数走査する。鉤括弧の中は引用（当時の記録）なので除く。
//   宣言から引く（契約試験の os.path.dirname(_corpus_dir('theory'))。宣言の末尾が / なので、置き場そのものになる）
/** Python の os.walk（上から、.md を名前の順に）。'.git' を含む道は飛ばす */
function walkMd(top: string, out: string[] = []): string[] {
  if (!existsSync(top) || !statSync(top).isDirectory()) return out;
  const ents = readdirSync(top, { withFileTypes: true });
  if (!top.includes(".git")) for (const e of ents.filter((x) => x.isFile() && x.name.endsWith(".md")).map((x) => x.name).sort(TD.cmpCp)) out.push(join(top, e));
  for (const e of ents) if (e.isDirectory()) walkMd(join(top, e.name), out);
  return out;
}
test(`**文書が書く条の数が、実装と一致する**（いま 条1〜条${JO_MAX}）`, () => {
  const cd = corpusDir("theory");
  const joDocs = cd ? pyDirname(cd) : null;
  const bad: string[] = [];
  for (const fp of joDocs ? walkMd(joDocs) : []) {
    const t = read(fp);
    for (const m of t.matchAll(/条1[〜–\-]条(\p{Nd}+)/gu)) {
      if (pyInt(m[1]) === JO_MAX) continue;
      const s = m.index ?? 0, e = s + m[0].length;
      const q = s > 0 ? t.lastIndexOf("「", s - 1) : -1;
      if (q !== -1 && t.indexOf("」", q) > e - 1) continue;
      bad.push(`${relative(REPO, fp)}:${t.slice(0, s).split("\n").length} 条1〜条${m[1]}`);
    }
  }
  //   宣言が在るのに置き場が無いときは、0 件で緑にしない（契約試験は os.walk が黙って 0 件になっていた。担当外は宣言が無いときだけ）
  assert.ok(!truthy(CORPUS.theory) || joDocs !== null, `theory を宣言しているのに置き場が無い: ${TD.pyRepr(CORPUS.theory)}`);
  assert.deepEqual(bad, [], `${pyList(bad)}。**足したのに、参照している表を直していない**`);
});
//   族 ↔ 条 の名指しが、両側で一致すること（K-30 が条9 を指していた。「実装に在るか」では捕まらない）
{
  const readmeJ2f = new Map<string, string>();
  for (const m of read(TD.doc_path("D-README", REPO)).matchAll(/条(\p{Nd}+)\s+\*\*[^*]+\*\*（族 ([A-Z]-\p{Nd}+)）/gu)) readmeJ2f.set(m[1], m[2]);
  test(`**族と条の名指しが、両側で一致する**（README が族を書く条 ${readmeJ2f.size}件）`, () => {
    const famF2j = new Map<string, Set<string>>();
    for (const [i, v] of Object.entries(TD.load("family"))) {
      const js = [...TD.pyStr(at(v, "bind")).matchAll(ruleRe)].map((m) => m[1]);
      if (js.length) famF2j.set(i, new Set(js));
    }
    const ng = [...readmeJ2f].sort((p, q) => TD.cmpCp(p[0], q[0]) || TD.cmpCp(p[1], q[1]))
      .filter(([j, f]) => !(famF2j.get(f) ?? new Set()).has(j))
      .map(([j, f]) => {
        const s = sorted([...(famF2j.get(f) ?? [])].map((x) => "条" + x));
        return `README 条${j}→${f} ／ 台帳 ${f}→${s.length ? pyList(s) : "名指しなし"}`;
      });
    assert.ok(readmeJ2f.size > 0 && !ng.length, ng.length ? pyList(ng) : "README が族を1件も名指ししていない");
  });
}

// ---- **族の行が持つ数には、測った日が在る**（2026-08-26）--------------------
//   数は動く。日付の無い数は、いつの値か分からない
{
  const numbered: string[] = [], undated: string[] = [];
  for (const [i, v] of Object.entries(TD.load("family"))) {
    const line = Object.values(v).map(TD.pyStr).join(" ");
    if (!/n=\p{Nd}+|\*\*\p{Nd}[\p{Nd},]*件\*\*|実測 \*\*\p{Nd}|通り中/u.test(line)) continue;
    numbered.push(i);
    if (!/20\p{Nd}\p{Nd}-\p{Nd}\p{Nd}-\p{Nd}\p{Nd}/u.test(line)) undated.push(i);
  }
  test("**陽性対照: 数を持つ族の行が 9行以上見つかる**（0行なら何も主張していない）", () => {
    assert.ok(numbered.length >= 9, `${numbered.length}行: ${pyList(numbered)}`);
  });
  test("**数を持つ族の行には、測った日が書いてある**（**日付の無い数は、いつの値か分からない**）", () => {
    assert.deepEqual(undated, [], `日付が無い: ${pyList(undated)}`);
  });
}

//   本体すべてが台帳へ書ける（track-guard だけ record を持っていなかった）。
//   契約試験は Python の門（hooks/*.py）だけを読み、Python の門が 0 本になった 2026-11-09 から何も読まずにいつも緑だった。
//   TS の門も読む: 受け口（dispatch.mts）は自前の record() を、ほかの門は土台の recorder( を持つこと。読んだ門が 0 本なら赤
test("**すべてのフックが台帳へ書ける**（record を持つ）", () => {
  const none: string[] = [];
  let seen = 0;
  for (const f of GF.gateFiles(HOOKS, (x) => x.endsWith(".py") || x.endsWith(".mts")).sort(TD.cmpCp)) {
    if (f.endsWith(".py") && !NOT_A_HOOK.includes(f)) {
      seen += 1;
      if (!read(join(HOOKS, f)).includes("def record(")) none.push(f);
    } else if (f.endsWith(".mts")) {
      seen += 1;
      const src = read(GF.gatePath(HOOKS, f));
      if (!(f === "dispatch.mts" ? /\bfunction record\(/.test(src) : /\brecorder\(/.test(src))) none.push(f);
    }
  }
  assert.ok(seen > 0, "門を 1 本も読んでいない（hooks/ の形が変わり、走査が空振りしている）");
  assert.deepEqual(none, [], `持っていない: ${pyList(none)}。**止めた記録すら残らない**`);
});

// ---- **族の台帳が、自分と食い違わないこと**（2026-08-22）--------------------
//   族の数が docs/10・11・12 に散り、同じ日に4回読み違えた。→ docs/11 §1.8 を台帳（マスター）にした
const TOP = corpusDir("theory");
const M11 = TD.doc_path("D-TOPO", REPO);
const MT = existsSync(M11) ? read(M11) : "";
/** §1.8 の切り出し。Python の str.index と同じく、「2. 経験の回し方」が無ければ落ちる（その検査が赤になる） */
function reg(): string {
  if (!MT.includes("1.8")) return "";
  const a = MT.indexOf("1.8"), b = MT.indexOf("2. 経験の回し方");
  if (b < 0) throw new Error("ValueError: substring not found（2. 経験の回し方）");
  return MT.slice(a, b);
}
const FAM = TD.load("family");
const FAM_ORDER = TD.ids("family");
test(`**台帳が、自分の行数を正しく書いている**（いま ${FAM_ORDER.length}行）`, (t) => {
  if (!inScope("D-TOPO")) { t.diagnostic(offNote("D-TOPO")); return; }
  const said = /族の行\s*\*\*(\p{Nd}+)行\*\*/u.exec(reg());
  assert.ok(said !== null && pyInt(said[1]) === FAM_ORDER.length, `書いてある数: ${said ? said[1] : "なし"}`);
});
//   不変条件8 — 縛る層の内訳を、1つずつ表から数え直して照合する（合計だけの検査は、足して合う限りどんな内訳の誤りも通す）
/** 縛る欄の1文字目の状態を返す。**×** のような強調も剥がす */
function bindState(c0: string): string {
  const c = TD.pyStrip(TD.pyStrip(c0).replace(/^\*+/, ""));
  if (c === "−") return "−";
  if (c.includes("素手")) return "素手";
  for (const k of ["○", "△", "×"]) if (c.startsWith(k)) return k;
  return "?";
}
const ACTUAL: Record<string, string> = Object.fromEntries(FAM_ORDER.map((i) => [i, bindState(TD.pyStr(at(FAM[i], "bind")))]));
const TALLY: Record<string, number> = {};
for (const k of Object.values(ACTUAL)) TALLY[k] = (TALLY[k] ?? 0) + 1;
test(`**台帳の縛る層の内訳が、1つずつ表と合う**（${TD.pyRepr(TALLY)}）`, (t) => {
  if (!inScope("D-TOPO")) { t.diagnostic(offNote("D-TOPO")); return; }
  const saidSt: Record<string, number> = {};
  for (const m of reg().matchAll(/^(○|△|×|素手|−)[^\n*]*?\*\*(\p{Nd}+)\*\*/gmu)) saidSt[m[1]] = pyInt(m[2]);
  const bad = sorted(new Set([...Object.keys(TALLY), ...Object.keys(saidSt)])).filter((k) => (TALLY[k] ?? 0) !== (saidSt[k] ?? 0));
  assert.ok(!bad.length && !Object.hasOwn(TALLY, "?"),
    `食い違う状態: ${pyList(bad)}。書いてある=${TD.pyRepr(saidSt)} / 表から数えた=${TD.pyRepr(TALLY)}。**合計だけ見ると、誤りが2つあって打ち消し合ったとき通る**`);
});

// ---- **発見者の欄を、全機構に強制する**（2026-08-22、指摘は利用者）----------
//   後から機械では引けない。書くときに書くしかない。契約試験は hooks/ と theory の隣の scripts/ の *.py だけを読み、どちらも 0 本になって
//   いつも緑だった（hooks/*.py は 2026-11-09 から 0 本、skill-ops/scripts は無い）。TS の門（hooks/*.mts）も読む。
//   2026-11-11 に欄を持たない TS の門が 4 本在る（受け口 dispatch.mts を含む）。この 4 本を錨にして、増えたら赤・埋めたら錨を同じ commit で外す
//   stall-watch.mts is a copy pinned to OSS maynae (2026-12-02), so the field cannot be written here / stall-watch.mts は OSS maynae に縛った写しなので、ここで欄を書けない
//   hearsay-guard, npm-age-guard and stall-watch left hooks/ on 2026-12-03: maynae's files taken in under vendor/, not written here /
//   hearsay-guard・npm-age-guard・stall-watch は 2026-12-03 に hooks/ を出た（vendor/ に取り込んだ maynae の file。ここでは書かない）
const NOWHO_TS_ANCHOR = ["dispatch.mts", "run-guard.mts"];
test("**すべての機構が、発見者の欄を持っている**", () => {
  const dirs = [HOOKS, ...(TOP ? [normalize(join(TOP, "..", "scripts"))] : [])];
  const nowho: string[] = [];
  let seenPy = 0;
  for (const d of dirs) {
    if (!existsSync(d) || !statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d).sort(TD.cmpCp)) {
      if (!f.endsWith(".py")) continue;
      seenPy += 1;
      if (!read(join(d, f)).includes("# 発見者:")) nowho.push(f);
    }
  }
  //   In a TS gate the field sits in a // comment line (the Python gates wrote "# 発見者:"); a bare "発見者:" in code or a string is not it
  //   (review of p4-d) / TS の門では欄は // の註の行に在る（Python の門は "# 発見者:"）。コードや文字列の中の字は欄と読まない（p4-d の査読）
  const tsNowho = readdirSync(HOOKS).filter((f) => f.endsWith(".mts")).sort(TD.cmpCp).filter((f) => !/^\/\/.*発見者:/m.test(read(join(HOOKS, f))));
  const tsSeen = readdirSync(HOOKS).filter((f) => f.endsWith(".mts")).length;
  assert.deepEqual(nowho, [], `欄が無い: ${pyList(nowho)}。**後からログでは引けない**（自動判定は11件すべて外れた）`);
  assert.ok(seenPy + tsSeen > 0, "機構を 1 本も読んでいない");
  assert.deepEqual(tsNowho, NOWHO_TS_ANCHOR, `欄が無い TS の門: ${pyList(tsNowho)}（錨 ${pyList(NOWHO_TS_ANCHOR)}）。増えたら欄を書く・埋めたら錨から外す`);
});

// ==== ここから **別の族** ====================================================
// 上（不変条件1〜6・8）が縛るのは一貫性、下（不変条件7）が縛るのは完全性 —— 外に在るものが台帳に入っていること。
// 全数は測れなくても、自分が既に名指したものとの照合はできる。
//
// 不変条件7 — 1.7 が族として名前を付けたものが、すべて台帳に在る。資料が在る木だけの担当（文書が無いと 0 件で黙って緑になるので、宣言で分ける）
const S17 = (/1\.7 族は「1件の性質」[\s\S]*?(?=^1\.8 )/m.exec(MT) ?? [""])[0];
const NAMED = [...S17.matchAll(/^([^\s`][^\n]*?)[ 　]{2,}\*\*\p{Nd}+[件回]/gmu)].map((m) => m[1]);
//   頭文字を直書きしない（改番で腐った）。正本から頭文字を集める
const HEADS = sorted(new Set([...Object.keys(TD.load("family")), ...Object.keys(TD.load("candidate"))].map((k) => k[0]))).join("");
const reEsc = (s: string): string => s.replace(/[\\\]^-]/g, "\\$&");
if (inScope("D-TOPO") && MT) {
  const refs = new Map<string, string>();
  for (const m of S17.matchAll(new RegExp(`^([^\\s\`][^\\n]*?)[ 　]{2,}\\*\\*\\p{Nd}+[件回][^\\n]*?→ \\*\\*([${reEsc(HEADS)}]-\\p{Nd}+)\\*\\*`, "gmu"))) refs.set(m[1], m[2]);
  test(`**1.7 が名前を付けた族が、すべて台帳の行を指している**（${NAMED.length}件）`, () => {
    const noref = NAMED.filter((n) => !refs.has(n));
    assert.deepEqual(noref, [], `参照が無い: ${pyList(noref)}。**名前を付けたのに数えていない状態になる**`);
  });
  test("**1.7 の参照が、台帳に実在する行を指している**", () => {
    const ids = new Set([...Object.keys(ACTUAL), ...[...reg().matchAll(/^(N-\p{Nd}+)\s/gmu)].map((m) => m[1])]);
    const dangling = sorted(new Set([...refs.values()].filter((x) => !ids.has(x))));
    assert.deepEqual(dangling, [], `台帳に無い: ${pyList(dangling)}。台帳に在る id: ${pyList(sorted(ids))}`);
  });
} else {
  console.log("  — [1.7] **この木は理論の文書を宣言していない。族の照合は担当外**");
}

// 不変条件12 — すべての族が、観測領域の欄を持っている（契約試験の註は「空でも通す」と書くが、検査は欄が空の族も赤にする。同じ比べのまま写した）
test(`**すべての族が、条件・観測領域の欄を持っている**（${FAM_ORDER.length}行）`, () => {
  const noobs = FAM_ORDER.filter((i) => !truthy(at(FAM[i], "observed", null)));
  assert.deepEqual(noobs, [], `欄が無い: ${pyList(noobs)}。**昇格と種数推定は、ここだけを見る**`);
});
// 不変条件13 — すべての族が「入口 × 種類」の欄を持っている（塞ぐ範囲は「入口」ではなく「入口 × 種類」で決まる）
test(`**すべての族が、入口 × 種類の欄を持っている**（${FAM_ORDER.length}行）`, () => {
  const noent = FAM_ORDER.filter((i) => !truthy(at(FAM[i], "scope", null)));
  assert.deepEqual(noent, [], `欄が無い: ${pyList(noent)}。**入口だけでは、塞ぐ範囲が決まらない**`);
});

// 不変条件9 — 手が在ると書いてある族が、台帳で「−」になっていない。完全性の族は、入口ごとに別の照合が要る
{
  const dash = new Set(Object.entries(ACTUAL).filter(([, v]) => v === "−").map(([k]) => k));
  //   ① 逆引きの表が「この機構がこの族を消している」と書いた族（末尾の \b は Python の Unicode の語境界）
  const rvRe = new RegExp(`^\\| \\S+ \\| \\*{0,2}([${reEsc(HEADS)}]-\\p{Nd}+)${B1}`, "gmu");
  //   ② docs/10 の「機構が在る」一覧に載る族名 → 台帳の族名で引く
  const m10 = TD.doc_path("D-FAM", REPO);
  const t10 = existsSync(m10) ? read(m10) : "";
  const have = /\*\*機構が在る（\p{Nd}+族）\*\*\n([\s\S]*?)\n\n/u.exec(t10);
  const names10 = have ? have[1].split("\n").map((l) => TD.pyStrip(TD.pyStrip(l).split("  ")[0])).filter((x) => x) : [];
  const name2id = new Map<string, string>(FAM_ORDER.map((i) => [TD.pyStr(at(FAM[i], "name")), i]));
  const from10 = names10.filter((n) => name2id.has(n)).map((n) => name2id.get(n)!);
  let rv: string[] = [];
  try { rv = [...reg().matchAll(rvRe)].map((m) => m[1]); } catch { rv = []; }
  const claimed = sorted(new Set([...rv, ...from10]));
  test(`**手が在ると他所に書いてある族が、台帳で「−」になっていない**（照合 ${claimed.length}族）`, () => {
    reg(); //   §1.8 が切り出せないなら、ここで落ちる（契約試験は str.index で試験ごと落ちていた）
    const contra = claimed.filter((x) => dash.has(x));
    assert.deepEqual(contra, [], `食い違う: ${pyList(contra)}。逆引きの表か docs/10 が手を挙げているのに、台帳は「未整理」と書いている。**入口ごとに照合が要る**`);
  });
}
// 他の文書は、族の合計を名乗らない
test("**台帳以外の文書が、族の合計を名乗っていない**", () => {
  const others = ["D-FAM", "D-ELEM"].filter((f) => {
    const p = TD.doc_path(f, REPO);
    return existsSync(p) && /(名前が付いている族|族は?\s*(合計)?\s*\*\*?20)/.test(read(p));
  });
  assert.deepEqual(others, [], `${pyList(others)}。数はここで散る。**台帳を参照させる**`);
});

// 不変条件11 — 不在と 0 を、型で分けている（P24。族 I-18 甘い方向に狂う）。器の在り処を道で決め打たない —— repo の下を歩いて、名前で見つける。
//   契約試験は最初に見つかった 1 本だけを読んでいた（os.walk の順は file system 任せ）。ここは見つかった全部を読む。0 本なら赤
function findTool(name: string, top: string = REPO, out: string[] = []): string[] {
  for (const e of readdirSync(top, { withFileTypes: true })) {
    if (e.isDirectory()) { if (![".git", "node_modules", "__pycache__"].includes(e.name)) findTool(name, join(top, e.name), out); }
    else if (e.name === name) out.push(join(top, e.name));
  }
  return out;
}
test("**未測定と「測って0」が、型で分かれている**（P24 / 族 I-18）", () => {
  const aws = findTool("analyze_weekly.mts");
  const needs: [string, string][] = [["\"not_measured\"", "未測定を表す値が在る"], ["reason", "未測定には理由を要求する"]];
  const lost = aws.flatMap((p) => needs.filter(([s]) => !read(p).includes(s)).map(([, w]) => `${relative(REPO, p)}: ${w}`));
  assert.ok(aws.length > 0 && !lost.length, `見つけた器 ${aws.length}本 ／ 消えた: ${pyList(lost)}。**不在を 0 と同じ値に潰すと、その判定自身が再測定を止める**`);
});
