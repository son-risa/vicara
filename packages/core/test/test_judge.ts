// That the judging parts give the same answers as the Python harness (answers recorded from test_mutations.py before P3 deleted it) (old/new comparison), and
// that the shape of promises judge-1 to 7 is also checked directly on the TS side.
// If only one side is fixed, it shows up as an old/new mismatch when used side by side in CC. Stop it here first.
// 判定の部品が、Python の器（P3 で消す前の test_mutations.py から記録した答え）と同じ答えを出すこと（新旧の比較）と、
// 約束 judge-1〜7 の形を、TS の側でも直接確かめる。
// 片方だけ直すと、CC で並べて使うときに新旧の食い違いとして出る。ここで先に止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCheckLine, parseOutput, redFor, collateral, allGreen, finished, drifted, verdict, untilFor, type Run,
} from "../src/judge.ts";
import { readFileSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");

const run = (stdout: string, rc: number | null, broke = false): Run => ({ results: parseOutput(stdout), rc, broke });

test("検査の行: タブの後ろは名前に入れない・検査の行でなければ null", () => {
  assert.deepEqual(parseCheckLine("  ✓ [機構] **門が止める**\t註"), { mark: "✓", name: "**門が止める**" });
  assert.deepEqual(parseCheckLine("✗ [仕様] 名前 "), { mark: "✗", name: "名前" });
  assert.equal(parseCheckLine("  1683 件 / 失敗 0"), null);
  assert.equal(parseCheckLine("✓ 括弧が無い"), null);
});

test("judge-1: 空を緑と読まない", () => {
  assert.equal(allGreen(new Map()), false);
  assert.equal(allGreen(parseOutput("✓ [機構] a\n✓ [機構] b")), true);
  assert.equal(allGreen(parseOutput("✓ [機構] a\n✗ [機構] b")), false);
});

test("judge-2: 名前の動きは増えた側だけを見る", () => {
  const base = parseOutput("✓ [機構] a\n✓ [機構] b\n✓ [機構] c");
  assert.deepEqual(drifted(parseOutput("✓ [機構] a"), base), []);           // only reduced by the cut-off ／ 打ち切りで減っただけ
  assert.deepEqual(drifted(parseOutput("✓ [機構] a\n✗ [機構] b2"), base), ["b2"]);
});

test("judge-3・4・5・7: 完走の判定", () => {
  assert.equal(finished(run("✗ [機構] a", 1, true), 10), true);          // cut off ／ 打ち切り
  assert.equal(finished(run("✓ [機構] a", 0), 10), true);                // rc=0 even if the count falls short (judge-5) ／ 件数が足りなくても rc=0（judge-5）
  assert.equal(finished(run("✓ [機構] a\n✗ [機構] b", 1), 2), true);      // rc=1 but the count is enough ／ rc=1 でも数が足りる
  assert.equal(finished(run("✓ [機構] a", 3), 10), false);               // dead child (judge-4) ／ 死んだ子（judge-4）
  assert.equal(finished(run("✓ [機構] a", null), 10), false);            // child killed after hanging (rc not measured) ／ 固まって殺した子（rc を測れていない）
  assert.equal(finished(run("✓ [機構] a", 0), null), false);             // no denominator (judge-7) ／ 母数が無い（judge-7）
  assert.equal(finished(run("✓ [機構] a", 0), 0), false);
});

test("1 対 1 の対応: exact の的は打ち切らず、ほかも赤くなれば not_exact", () => {
  assert.equal(untilFor({ expect_red: "狙い", exact: true }), null);
  assert.equal(untilFor({ expect_red: "狙い" }), "狙い");
  const both = run("✗ [機構] 狙い\n✗ [機構] 別", 1);
  assert.equal(verdict({ landed: true, run: both, expectRed: "狙い", need: 2, exact: true }), "not_exact");
  assert.equal(verdict({ landed: true, run: both, expectRed: "狙い", need: 2 }), "red");
  // The target is red but did not run to the end (2/100, rc=1, not a cut-off) → died if exact, red if not exact
  // 狙いは赤いが最後まで走っていない（2/100 件・rc=1・打ち切りでない）→ exact なら died、exact でなければ red
  const cut = run("✓ [機構] a\n✗ [機構] 狙い", 1);
  assert.equal(verdict({ landed: true, run: cut, expectRed: "狙い", need: 100, exact: true }), "died");
  assert.equal(verdict({ landed: true, run: cut, expectRed: "狙い", need: 100 }), "red");
});

test("judge-6: 子が死んだ回と、的が主張していない回を別の語にする", () => {
  const base = { landed: true, expectRed: "狙い", need: 3 };
  assert.equal(verdict({ ...base, run: run("✓ [機構] x\n✗ [機構] 狙いの検査", 1, true) }), "red");
  assert.equal(verdict({ ...base, run: run("✓ [機構] x\n✓ [機構] 狙いの検査\n✓ [機構] y", 0) }), "not_red");
  assert.equal(verdict({ ...base, run: run("✓ [機構] x", 3) }), "died");
  assert.equal(verdict({ ...base, need: null, run: run("✗ [機構] 狙いの検査", 1, true) }), "unjudged");
  assert.equal(verdict({ ...base, landed: false, run: run("", null) }), "unlanded");
  assert.deepEqual(collateral(parseOutput("✗ [機構] 狙い\n✗ [機構] 別\n✓ [機構] 緑"), "狙い"), ["別"]);
  assert.deepEqual(redFor(parseOutput("✗ [機構] 狙い1\n✓ [機構] 狙い2"), "狙い"), ["狙い1"]);
});

// ---- old/new comparison: pass the same input through the Python harness and see whether it gives the same answer as TS ----
// ---- 新旧の比較: 同じ入力を Python の器に通し、TS と同じ答えかを見る ----
const CASES = [
  { stdout: "✓ [機構] a\n✗ [機構] 狙いの検査\t註\n", rc: 1, broke: true, need: 5, expect: "狙い", landed: true },
  { stdout: "✓ [機構] a\n✓ [機構] 狙いの検査\n✓ [機構] b\n", rc: 0, broke: false, need: 3, expect: "狙い", landed: true },
  { stdout: "✓ [機構] a\n", rc: 3, broke: false, need: 3, expect: "狙い", landed: true },
  { stdout: "✓ [機構] a\n", rc: null, broke: false, need: 3, expect: "狙い", landed: true },
  { stdout: "✗ [機構] 狙い\n", rc: 1, broke: true, need: null, expect: "狙い", landed: true },
  { stdout: "✗ [機構] 狙い\n", rc: 1, broke: true, need: 0, expect: "狙い", landed: true },
  { stdout: "", rc: null, broke: false, need: 3, expect: "狙い", landed: false },
  { stdout: "✓ [機構] 同じ\n✗ [機構] 同じ\n✓ [機構] c\n", rc: 1, broke: false, need: 2, expect: "同じ", landed: true },
  { stdout: "前置き\n  ✗ [仕様] 𠮷の検査\n✓ [機構] ｚ\n✓ [機構] Ａ\n", rc: 1, broke: false, need: 3, expect: "𠮷", landed: true },
  { stdout: "✓ [機構] a\n✗ [機構] 別\n", rc: 1, broke: false, need: 2, expect: "狙い", landed: true },
  { stdout: "✓ [機構] a\r✗ [機構] 狙い\r\n✓ [機構] c\n", rc: 1, broke: false, need: 3, expect: "狙い", landed: true },  // lone \r ／ 単独の \r
  // One-to-one correspondence (exact): others also red → not_exact ／ only the target red → red ／ if not exact, red even with collateral
  // 1 対 1 の対応（exact）: ほかも赤い → not_exact ／ 狙いだけ赤い → red ／ exact でなければ巻き添えがあっても red
  { stdout: "✗ [機構] 狙い\n✗ [機構] 別\n✓ [機構] c\n", rc: 1, broke: false, need: 3, expect: "狙い", landed: true, exact: true },
  { stdout: "✗ [機構] 狙い\n✓ [機構] 別\n✓ [機構] c\n", rc: 1, broke: false, need: 3, expect: "狙い", landed: true, exact: true },
  { stdout: "✗ [機構] 狙い\n✗ [機構] 別\n✓ [機構] c\n", rc: 1, broke: false, need: 3, expect: "狙い", landed: true, exact: false },
  // exact and the target is red, but it did not run to the end (the child failed after the target) → died
  // exact で狙いは赤いが、最後まで走っていない（狙いの後に子が落ちた）→ died
  { stdout: "✓ [機構] a\n✗ [機構] 狙い\n", rc: 1, broke: false, need: 100, expect: "狙い", landed: true, exact: true },
];

// The Python harness's answers for CASES, recorded once on 2026-10-08 from tests/test_mutations.py before it was deleted (P3).
// If CASES change, the old side cannot be re-run: add new cases with expected values written by hand in the tests below instead
// CASES への Python の器の答え。2026-10-08 に、消す前の tests/test_mutations.py から一度だけ書き出した（P3）。
// CASES を変えると古い側は走らせ直せない。新しい見本は、下の試験に手で期待値を書いて足す
const PY_ANSWERS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "judge-python-answers.json"), "utf8")) as unknown[];

test("新旧の比較: 判定・名前・全部緑・巻き添え・名前の動き・完走が、Python の器の記録した答えと一致する", () => {
  const py = PY_ANSWERS;
  assert.equal(py.length, CASES.length, "見本の数と記録した答えの数が違う（CASES を変えたら、記録した答えは使えない）");
  const base = parseOutput("✓ [機構] a\n✓ [機構] b\n✓ [機構] c");
  const ts = CASES.map((c) => {
    const r = run(c.stdout, c.rc, c.broke);
    return {
      v: verdict({ landed: c.landed, run: r, expectRed: c.expect, need: c.need, exact: (c as { exact?: boolean }).exact }),
      names: [...r.results.keys()], green: allGreen(r.results), coll: collateral(r.results, c.expect),
      drift: drifted(r.results, base), fin: finished(r, c.need),
    };
  });
  assert.deepEqual(ts, py);
});
