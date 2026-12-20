// Stage 4: that the part that redoes TS judging from run records (shadow.ts) gives the same results as the harness from the record's fields alone.
// The old/new comparison of judging itself is held by test_judge.ts. This binds the "rebuild the result table from the record's fields" part.
// 段4: 走行の記録から TS の判定をやり直す部品（shadow.ts）が、記録の欄だけで器と同じ結果を出すこと。
// 判定そのものの新旧の比較は test_judge.ts が持つ。ここは「記録の欄から結果の表を組み直す」所を縛る。
import { test } from "node:test";
import assert from "node:assert/strict";
import { rejudgeRow, rejudgeRecord, summarize } from "../src/shadow.ts";

const row = (o: Record<string, unknown>) => ({
  key: "k", file: "f", test: "test_contract.py", expect_red: "狙い", sliced: false, seconds: 1,
  checks: 10, rc: 1, broke: true, collateral: [], collateral_n: 0, landed: true, hit: true, exact: false, ...o,
});

test("記録の行から、器と同じ結果をやり直す（赤・赤でない・死んだ・判定できない・届かない・1 対 1）", () => {
  const cases: [Record<string, unknown>, number | null, string][] = [
    [row({ result: "red" }), 10, "red"],                                                            // red by cut-off ／ 打ち切りで赤
    [row({ result: "not_red", hit: false, broke: false, rc: 0 }), 10, "not_red"],                   // ran to completion and not red ／ 完走して赤くならない
    [row({ result: "died", hit: false, broke: false, rc: 3, checks: 2 }), 10, "died"],              // died partway ／ 途中で死んだ
    [row({ result: "unjudged" }), null, "unjudged"],                                                // no baseline count ／ 土台の件数が無い
    [row({ result: "unlanded", landed: false, hit: null, checks: 0, rc: null, broke: false }), 10, "unlanded"],
    [row({ result: "not_exact", exact: true, broke: false, collateral: ["別"], collateral_n: 1 }), 10, "not_exact"],
    [row({ result: "died", exact: true, broke: false, checks: 2 }), 10, "died"],                    // exact and not run to completion ／ exact で完走していない
    [row({ result: "red", exact: true, broke: false, checks: 10 }), 10, "red"],                     // exact and only the target red ／ exact で狙いだけ赤
  ];
  for (const [r, need, want] of cases) {
    const got = rejudgeRow(r, need);
    assert.equal(got.ts, want, JSON.stringify(r));
    assert.equal(got.ts, got.py);
  }
});

test("段4 より前の記録（landed・hit の欄が無い）は比べず、比べられない数に入れる", () => {
  const old = { ...row({ result: "red" }) } as Record<string, unknown>;
  delete old.landed;
  delete old.hit;
  assert.equal(rejudgeRow(old, 10).ts, null);
  const rec = { base: { "test_contract.py": { checks: 10 } }, targets: [old, row({ result: "red" }), row({ result: "red", hit: false, broke: false, rc: 0 })] };
  const s = summarize(rejudgeRecord(rec));
  assert.deepEqual([s.total, s.compared, s.agree, s.mismatch, s.skipped], [3, 2, 1, 1, 1]);
  assert.deepEqual(s.pairs, { "red→not_red": 1 });
});
