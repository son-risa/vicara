// Verdicts of the mutation test (the part that only decides. Stage 3).
// 変異試験の判定（決めるだけの所。段3）。
//
// It gives the same answers as the Python harness's (`plugins/vicara/tests/test_mutations.py`)
// Python の器（`plugins/vicara/tests/test_mutations.py`）の
//   parse_check_line, red_for, collateral, all_green, finished, drifted, and
//   parse_check_line・red_for・collateral・all_green・finished・drifted と、
//   the way the per-target result is decided (the `_RES[mut_key(m)] = …` expression)
//   的ごとの結果の決め方（`_RES[mut_key(m)] = …` の式）
// The old-vs-new comparison is done by `test/test_judge.ts`, which feeds the same input to both.
// と同じ答えを出す。新旧の比較は `test/test_judge.ts` が同じ入力を両方に通して見る。
// The binding promises are judge-1 to 7 (legacy ids) in the ledger `.ratchet-ledger/promises.json` (moved there in G1 step 2).
// 縛る約束は台帳 `.ratchet-ledger/promises.json` の judge-1〜7（移す前の名。G1 段2 で移した）。
//
// ★ Use it side by side with Python in CC, and once stable move only the TS to AMATE (owner-san's decision of 2026-09-30).
// ★ CC で Python と並べて使い、安定したら TS だけを AMATE へ移す（2026-09-30 のオーナーさんの決め）。
//   No rewriting inside the harness yet (the Python harness keeps using its own verdicts as before).
//   器の中の書き換えはまだしない（Python の器は今までどおり自分の判定を使う）。

/** The mark of a check line / 検査の行の印 */
export type Mark = "✓" | "✗";

/** The result of running the tests once. `results` is check name → passed or not (same name: last one wins; order is first appearance)
 *  試験を 1 回走らせた結果。`results` は検査名 → 通ったか（同じ名前は後勝ち、並びは最初に出た順） */
export interface Run {
  results: Map<string, boolean>;
  /** The child's exit code. `null` means "not measured" (do not fall back to a default) / 子の終了コード。`null` は「測っていない」（既定に落とさない） */
  rc: number | null;
  /** Whether it stopped early on hitting the intended red (stopping early is normal) / 目当ての赤に当たって打ち切ったか（打ち切りは正常） */
  broke: boolean;
}

/** The per-target result. The same 5 words as the harness's `--result-json` (unlanded means find does not exist)
 *  的ごとの結果。器の `--result-json` と同じ 5 語（unlanded は find が実在しない） */
export type Verdict = "unlanded" | "unjudged" | "died" | "red" | "not_red" | "not_exact";

const CHECK_LINE = /^\s*([✓✗])\s*\[[^\]]*\]\s*(.*)/u;

/** Take the mark and name from a check line. null if it is not a check line. **What follows a tab is not the name** (where `check(..., note=)` puts its note)
 *  検査の行から印と名前を取る。検査の行でなければ null。**タブの後ろは名前ではない**（`check(..., note=)` の置き場） */
export function parseCheckLine(line: string): { mark: Mark; name: string } | null {
  const m = CHECK_LINE.exec(line);
  if (!m) return null;
  return { mark: m[1] as Mark, name: m[2].split("\t")[0].trim() };
}

/** Turn the test output (stdout) into check name → passed or not (same as `_take`. Same name: last one wins)
 *  試験の出力（stdout）を、検査名 → 通ったか にする（`_take` と同じ。同じ名前は後勝ち） */
export function parseOutput(stdout: string): Map<string, boolean> {
  const out = new Map<string, boolean>();
  // Also split on a lone `\r` (the harness's line-by-line read and `splitlines()` both split on it. Without splitting, a later red is missed. From ratchetreview's review)
  // 単独の `\r` でも割る（器の行ごとの読みも `splitlines()` も割る。割らないと後ろの赤を見落とす。ratchetreview の査読）
  for (const line of stdout.split(/\r\n|\r|\n/)) {
    const c = parseCheckLine(line);
    if (c) out.set(c.name, c.mark === "✓");
  }
  return out;
}

/** Among the checks whose name contains `needle`, the red ones / `needle` を名前に含む検査のうち、赤いもの */
export function redFor(results: Map<string, boolean>, needle: string): string[] {
  return [...results].filter(([k, ok]) => k.includes(needle) && !ok).map(([k]) => k);
}

/** Checks that went red other than the aim (collateral). Only up to where it stopped early, so a **lower bound**
 *  狙い以外で赤くなった検査（巻き添え）。打ち切りの手前までなので**下限** */
export function collateral(results: Map<string, boolean>, needle: string): string[] {
  return [...results].filter(([k, ok]) => !ok && !k.includes(needle)).map(([k]) => k);
}

/** Whether the baseline is all green. **false if empty** (do not read what did not run as green. judge-1)
 *  土台が全部緑か。**空なら false**（走っていないものを緑と読まない。judge-1） */
export function allGreen(results: Map<string, boolean>): boolean {
  return results.size > 0 && ![...results.values()].some((v) => v === false);
}

/**
 * Whether the child ran to completion (judge-3, 4, 5, 7). If any one of the 3 holds, it completed:
 * 子が最後まで走ったか（judge-3・4・5・7）。3 つのうち 1 つでも立てば完走:
 *   it stopped early / rc is 0 / the number of checks reached the baseline (need).
 *   打ち切った ／ rc が 0 ／ 検査の数が土台（need）に届いた。
 * **Without a denominator (null, 0) do not call it complete** (because `len >= 0` is always true).
 * **母数が無ければ（null・0）完走と言わない**（`len >= 0` が常に真になるため）。
 */
export function finished(run: Run, need: number | null | undefined): boolean {
  if (!need) return false;
  return run.broke || run.rc === 0 || run.results.size >= need;
}

// Python's sorted() orders by code point. JS's default sort orders by UTF-16 code unit, and they disagree on supplementary-plane characters
// Python の sorted() は符号点の順。JS の既定の sort は UTF-16 の単位の順で、補助面の字で食い違う
function byCodePoint(a: string, b: string): number {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/** Checks whose names changed under the mutation. **Only the direction of names that appeared** (the side that shrinks from stopping early is almost always non-empty. judge-2)
 *  変異で名前が変わった検査。**向きは増えた側だけ**（打ち切りで減る側はほぼ常に非空。judge-2） */
export function drifted(after: Map<string, boolean>, base: Map<string, boolean>): string[] {
  return [...after.keys()].filter((k) => !base.has(k)).sort(byCodePoint);
}

/**
 * The per-target result (judge-6). Decided in the same order as the harness's expression:
 * 的ごとの結果（judge-6）。器の式と同じ順で決める:
 *   unlanded → unlanded / no baseline count → unjudged / no red and did not complete → died / red → red / otherwise → not_red
 *   届かない → unlanded ／ 土台の件数が無い → unjudged ／ 赤が無く完走していない → died ／ 赤 → red ／ それ以外 → not_red
 * **Use different words for "the child died" and "the target makes no claim"** (with the same word, a reader takes it that the target is dead)
 * **「子が死んだ」と「的が主張していない」を別の語にする**（同じ語だと、読む人は的が死んでいると読む）
 */
export function verdict(o: { landed: boolean; run: Run; expectRed: string; need: number | null | undefined; exact?: boolean }): Verdict {
  if (!o.landed) return "unlanded";
  const hit = redFor(o.run.results, o.expectRed).length > 0;
  const died = !hit && !finished(o.run, o.need);
  if (!o.need) return "unjudged";
  if (died) return "died";
  if (!hit) return "not_red";
  if (!o.exact) return "red";
  // A target that requires a one-to-one correspondence (the harness's exact_result): if it did not run to completion, died (the other checks were not seen);
  // 1 対 1 の対応を求める的（器の exact_result）: 最後まで走っていなければ died（ほかの検査を見ていない）、
  // if others also went red, not_exact
  // ほかも赤くなったなら not_exact
  if (!finished(o.run, o.need)) return "died";
  return collateral(o.run.results, o.expectRed).length > 0 ? "not_exact" : "red";
}

/** The stop-early word used when hitting a target (the harness's until_for). exact targets do not stop early (to count all the collateral)
 *  的を当てるときの打ち切りの語（器の until_for）。exact の的は打ち切らない（巻き添えを全部数えるため） */
export function untilFor(m: { expect_red: string; exact?: boolean }): string | null {
  return m.exact ? null : m.expect_red;
}
