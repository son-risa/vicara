// The one reader of the ledger's points (2026-08-31; P4 stage 3-4, 2026-11-12: evals/ledger_names.py rewritten in TS).
// 台帳の地点を引く、唯一の読み手（2026-08-31。P4 段3-4、2026-11-12: evals/ledger_names.py を TS に書き直した）。
//
//   Why one: the readers of the rules.json table were spread over 3 files and 6 places, and every change of the table's shape had to be
//   chased through all of them. The same way of reading sits in one place.
//   なぜ 1 つにするか: rules.json の表を読む器が 3 file・6 箇所に散っていて、表の形を変えるたびに全部を追う必要が出た。同じ読み方を 1 箇所に置く。
//
//   The table (rules.json `_綴り`) / 表の形:
//     地点  "hook/rule" → {decision, 条, 旧名}
//     横断  "rule"      → {decision, 条, 旧名}   (every gate writes them / 全部の門が出す)
//
//   pointOf(hook, rule)  the entry of the point, or undefined / その地点の情報。無ければ undefined
//   oldName(row)         the decision name before 2026-08-31, for old ledgers and the readers written with old names /
//                        台帳の行から 2026-08-31 より前の決定名を復元する（過去の台帳と、旧名で書かれた試験・分析器のため）
//   align(row)           a copy of the row with decision set to the old name / decision を旧名にした行の写し
//   inSource(src, h, r)  whether a gate's source holds the point / 実装の原文にその地点が在るか
//   The old name is for reference; new code writes (hook, rule). / 旧名は参考。新しく書くものは (hook, rule) で書く。
//
//   Usage / 使い方: node evals/ledger_names.mts   (prints the counts / 件数を刷る)
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const RULES = join(HERE, "rules.json");
export const WORDS = ["crash", "deny", "idle", "note", "pass", "skip"];

export type Entry = { decision: string; 条?: unknown; 旧名: string } & Record<string, unknown>;
export type Table = [Record<string, Entry>, Record<string, Entry>];
type Row = Record<string, unknown>;

const cache = new Map<string, Table>();
/** [points, cross], read once per path / (地点, 横断) を返す。道ごとに一度だけ読む */
export function table(path: string = RULES): Table {
  let t = cache.get(path);
  if (!t) {
    const d = JSON.parse(readFileSync(path, "utf-8"))["_綴り"];
    t = [d["地点"], d["横断"]];
    cache.set(path, t);
  }
  return t;
}

/** The entry of the point. A cross branch is found from any gate / その地点の情報。横断する枝は、どのフックからでも引ける */
export function pointOf(hook: string, rule: string, path: string = RULES): Entry | undefined {
  const [pt, cr] = table(path);
  return pt[`${hook}/${rule}`] || cr[rule] || undefined;
}

/** The old decision name of a row (Python: 旧名).
 *  A row without rule (ledgers before the column, replies to the harness) is returned as it is: no guessing.
 *  **The row's decision is not thrown away** (2026-08-31): the table holds one word per point, so reading only (hook, rule) gave the same
 *  name to a row with another word, and a mutation that flips the outcome word went unseen by every check through this reader (the
 *  mutation test's 条8 caught it: the only one of 60 that did not turn red). A row that disagrees with the table keeps its own decision.
 *  行の旧名。rule の無い行（新しい欄より前の台帳・ハーネスへの返答）はそのまま返す（推測で埋めない）。
 *  **行の decision を捨てない**（2026-08-31）: 表は地点ごとに結果の語を 1 つ持つので、(hook, rule) だけで引くと別の語の行にも同じ名前が付き、
 *  結果の語を倒す変異がこの読み手を通る検査すべてから見えなかった（変異試験の条8 が実測。60 件中この 1 件だけ赤くならず）。
 *  表と食い違う行には旧名を名乗らせず、行の側を返す */
export function oldName(row: unknown, path: string = RULES): unknown {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return row;
  const r = (row as Row).rule;
  if (r === undefined || r === null) return (row as Row).decision;
  const e = pointOf(String((row as Row).hook || ""), String(r), path);
  if (!e) return (row as Row).decision;
  const d = (row as Row).decision;
  if (d !== undefined && d !== null && d !== e.decision) return d;   // not the table's pair: no old name / 表に無い組。旧名は与えない
  return e["旧名"];
}

/** A copy of the row that the analysers can read: decision set to the old name (Python: 揃える). The original is not changed.
 *  (2026-09-01, an independent review: with 6 decision words, readers keyed by old names hit no row and said "0", which cannot be told
 *  from "never stopped".) / 分析器が読める形の写し（decision を旧名に）。原本は書き換えない（2026-09-01、独立レビュー: 6 語になって旧名で引く器は
 *  1 行も当たらず「0 件」を返し、「一度も止めなかった」と区別が付かなかった） */
export function align(row: unknown, path: string = RULES): unknown {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return row;
  const n = oldName(row, path);
  if (n === undefined || n === null || n === (row as Row).decision) return row;
  return { ...(row as Row), decision: n };
}

/** Whether a gate's source holds the point: the pair `"<decision>", "<rule>"` (the old name is not in the source) /
 *  実装の原文にその地点が在るか。対で探す（旧名の綴りは原文に無い） */
export function inSource(src: string, hook: string, rule: string, path: string = RULES): boolean {
  const e = pointOf(hook, rule, path);
  return !!e && src.includes(`"${e.decision}", "${rule}"`);
}

/** Entry check through real paths (as lib/gate.mts isEntry) / 入口の判定は実の道で比べる（lib/gate.mts の isEntry と同じ） */
function isEntry(): boolean {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  const [pt, cr] = table();
  const k = Object.keys(pt)[0];
  console.log(`  地点 ${Object.keys(pt).length} ／ 横断 ${Object.keys(cr).length}`);
  console.log(`  例: ${k} → ${JSON.stringify(pt[k])}`);
}
