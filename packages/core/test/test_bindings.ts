// Operation tests for bindings.ts (promise → promise tests) / bindings.ts（約束 → 約束試験）の稼働試験。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check, derive, main } from "../bin/bindings.ts";

const muts = [
  { key: "a", promise: "PRM-2", expect_red: ["TST-10"] },
  { key: "b", promise: "PRM-2", expect_red: ["TST-3", "TST-10"] },
  { key: "c", promise: "PRM-1", expect_red: ["TST-5"] },
  { key: "d", promise: null, expect_red: ["TST-7"] },
];

test("derive: 約束ごとに的の expect_red の和を、番号の順に並べる・約束の無い的は飛ばす", () => {
  assert.deepEqual(derive(muts), { "PRM-1": ["TST-5"], "PRM-2": ["TST-3", "TST-10"] });
});

test("derive: すでに在る結びは消さない（人が足した結びを残す）", () => {
  assert.deepEqual(derive(muts, { "PRM-1": ["TST-9"], "PRM-4": ["TST-8"] })["PRM-1"], ["TST-5", "TST-9"]);
  assert.deepEqual(derive(muts, { "PRM-4": ["TST-8"] })["PRM-4"], ["TST-8"]);
});

const promises = { "PRM-1": { state: "active" }, "PRM-2": { state: "active" }, "PRM-3": { state: "active" }, "PRM-4": { state: "retired" } };
const tests = { _why: "x", "TST-3": {}, "TST-5": {}, "TST-7": {}, "TST-10": {} };

test("derive: 「_」で始まる人の書き添えは残す", () => {
  assert.equal(derive(muts, { _why: ["x"] } as never)._why[0], "x");
});

test("**check: 台帳の file が無ければ rc 2（空のきれいな台帳と読まない）**", () => {
  const dir = mkdtempSync(join(tmpdir(), "bindings-none-"));
  assert.equal(main(["check", "--ledger", join(dir, "typo")], () => {}), 2);
});

test("**vicara 自身の台帳: 結びに誤り 0**（的を足したら derive で結びを足す）", () => {
  const root = join(import.meta.dirname, "..", "..", "..", ".vicara", "ledger");
  const lines: string[] = [];
  assert.equal(main(["check", "--ledger", root], (l) => lines.push(l)), 0, lines.join("\n"));
});

test("check: 揃っていれば誤り 0・結びの無い約束・約束を指さない的・結ばない稼働試験を数える", () => {
  const r = check(derive(muts), promises, tests, muts);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.unboundPromises, ["PRM-3"]);
  assert.equal(r.targetsWithoutPromise, 1);
  assert.deepEqual(r.unboundTests, ["TST-7"]);
});

test("**check: 的の expect_red が約束の結びに無ければ誤り**", () => {
  const r = check({ "PRM-1": ["TST-5"], "PRM-2": ["TST-10"] }, promises, tests, muts);
  assert.deepEqual(r.errors, ["的 b の TST-3 が、約束 PRM-2 の結びに無い"]);
});

test("**check: 無い試験・無い約束・引退した約束への結びは誤り**", () => {
  const r = check({ ...derive(muts), "PRM-3": ["TST-99"], "PRM-4": ["TST-5"], "PRM-9": ["TST-5"] }, promises, tests, muts);
  assert.deepEqual(r.errors.sort(), ["PRM-3 に結んだ TST-99 が tests.json に無い", "結びの約束 PRM-4 は retired", "結びの約束 PRM-9 が promises.json に無い"].sort());
});

test("入口: derive で書き、check は誤りがあれば rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "bindings-"));
  writeFileSync(join(dir, "mutations.json"), JSON.stringify(muts));
  writeFileSync(join(dir, "promises.json"), JSON.stringify(promises));
  writeFileSync(join(dir, "tests.json"), JSON.stringify(tests));
  const quiet = (): void => {};
  assert.equal(main(["derive", "--ledger", dir], quiet), 0);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "bindings.json"), "utf-8"))["PRM-2"], ["TST-3", "TST-10"]);
  assert.equal(main(["check", "--ledger", dir], quiet), 0);
  writeFileSync(join(dir, "bindings.json"), JSON.stringify({ "PRM-2": ["TST-10"] }));
  assert.equal(main(["check", "--ledger", dir], quiet), 1);
});
