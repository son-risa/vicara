// Stage 4 part 2: tests for the harness that compares the current harness's and the new core's run records by target key (2026-10-02)
// 段4 その2: 今の器と新しい芯の走行の記録を、的の鍵で比べる道具の試験（2026-10-02）
import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, compareOne, newestByKey, select } from "../bin/compare-runs.ts";

const rec = (rows: [string, string][]) => ({ targets: rows.map(([key, result]) => ({ key, result, file: "f", test: "t" })) });

test("鍵ごとに、いちばん新しい記録の行を使う", () => {
  const m = newestByKey([{ mtime: 2, rec: rec([["k1", "red"]]) }, { mtime: 1, rec: rec([["k1", "not_red"]]) }]);
  assert.equal(m.get("k1")!.result, "red");
});

test("比べの語: 同じ／分かれてよい（not_red と unjudged）／比べない（どちらかが died）／食い違い", () => {
  assert.equal(compareOne("red", "red"), "same");
  assert.equal(compareOne("not_red", "unjudged"), "allowed");
  assert.equal(compareOne("died", "red"), "uncomparable");
  assert.equal(compareOne("red", "died"), "uncomparable");
  assert.equal(compareOne("red", "not_red"), "differ");
});

test("比べた数と食い違いを数え、新しい芯にしか無い鍵は別に数える", () => {
  const py = newestByKey([{ mtime: 1, rec: rec([["a", "red"], ["b", "red"], ["c", "not_red"]]) }]);
  const ts = newestByKey([{ mtime: 1, rec: rec([["a", "red"], ["b", "not_red"], ["c", "unjudged"], ["z", "red"]]) }]);
  const r = compare(py, ts);
  assert.equal(r.compared, 3);
  assert.equal(r.same, 1);
  assert.equal(r.allowed, 1);
  assert.equal(r.differ, 1);
  assert.equal(r.onlyGeneric, 1);
  assert.deepEqual(r.differences.find((d) => d.v === "differ")!.key, "b");
});

test("比べる的を選ぶ: 今の器の記録がある的から、走らせ役ごとに散らす（died は選ばない）", () => {
  const py = newestByKey([{ mtime: 1, rec: rec([["k0", "red"], ["k1", "red"], ["k2", "red"], ["k3", "died"]]) }]);
  const muts = [{ key: "k0", expect_red: ["T1"] }, { key: "k1", expect_red: ["T1"] }, { key: "k2", expect_red: ["T2"] }, { key: "k3", expect_red: ["T2"] }, { key: "kx", expect_red: ["T1"] }];
  const tests = { T1: { runner: "contract" }, T2: { runner: "letters" } };
  assert.deepEqual(select(py, muts, tests, 2), [0, 2]);
  assert.deepEqual(select(py, muts, tests, 10), [0, 1, 2]);
});

test("当てていない行（記録の landed が null、--baseline の土台で止めた）は not_applied として別に数え、食い違いに入れない", () => {
  const py = newestByKey([{ mtime: 1, rec: { head: "a", targets: [{ key: "k1", result: "red", file: "f", test: "t" }, { key: "k2", result: "red", file: "f", test: "t" }] } }]);
  const ts = newestByKey([{ mtime: 2, rec: { head: "b", targets: [
    { key: "k1", result: "unjudged", file: "f", test: "t", landed: null, unrunnable: "baseline: 元のままで pass でない検査 TST-1=fail" },
    { key: "k2", result: "unjudged", file: "f", test: "t", landed: true, unrunnable: "requires: curl: curl が無い" },
  ] } }]);
  const c = compare(py, ts);
  assert.equal(c.not_applied, 1);
  assert.equal(c.differ, 1, "当てて走らせなかった行（landed が真偽）は、これまでどおり食い違いに数える");
  assert.deepEqual(c.differences.map((d) => [d.key, d.v]).sort(), [["k1", "not_applied"], ["k2", "differ"]]);
});
