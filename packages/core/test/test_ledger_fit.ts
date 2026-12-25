// Tests of the count of tests that no name in the ledger reaches / 台帳のどの名も届かない試験を数える道具の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { looseTests, readBinds, type Binds } from "../bin/ledger-fit.ts";
import { TABLE } from "../../../plugins/vicara/tests/run_contract.mts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("台帳の名の届かない試験: 的が狙う試験の名と有効な約束の check を、太字の印を外して比べる（引退した約束と、的が使わない試験の名では届いたことにしない）", () => {
  const d = { tests: { "TST-1": { name: "**秘密を読む命令**を止める" }, "TST-2": { name: "的の無い試験" } }, mutations: [{ expect_red: ["TST-1"] }],
    promises: { _modules: { check: "的の" }, "PRM-1": { state: "active", check: "約束の試験" }, "PRM-2": { state: "retired", check: "引退した" }, "PRM-3": { state: "active" } } };
  assert.deepEqual(looseTests(d, ["門: 秘密を読む**命令を止める**（読むだけでも）", "**約束**の試験", "引退した試験", "的の無い試験"]), ["引退した試験", "的の無い試験"]);
  //   A heading is not a test when the tests of its file are printed one by one / 試験を 1 本ずつ刷る file の見出しは、試験でない
  const rows = [TABLE.find((r) => r.each)!.umb, TABLE.find((r) => !r.each)!.umb];
  assert.deepEqual(looseTests(d, rows), [rows[1]]);
});

test("試験を約束に結ぶ一覧: 走らなかった試験・有効でない約束・ほかの行がもう持つ試験を指す行は誤り（名は全文で比べ、頭か尻の … だけが残りの字の代わり）", () => {
  const promises = { "PRM-1": { state: "active" }, "PRM-2": { state: "active" }, "PRM-3": { state: "retired" } };
  const ran = ["甲の試験", "甲の試験（続き）", "a.mts: 落ちない", "b.mts: 落ちない", "在るだけ"];
  const list = (b: Partial<Binds>) => { const r = readBinds({ binds: {}, apart: {}, ...b }, promises, ran, ran); return [[...r.held], r.errors.map((e) => e.split(":")[0])]; };
  assert.deepEqual(list({ binds: { "PRM-1": ["甲の試験"], "PRM-2": ["a.mts…"] }, apart: { "在ることだけを見る": ["在るだけ"] } }),
    [["甲の試験", "a.mts: 落ちない", "在るだけ"], []]);
  assert.deepEqual(list({ binds: { "PRM-1": ["甲の", "落ちない", ""], "PRM-2": ["…甲の", "の試験…", "…無い…", "…"] } }), [[], ["PRM-1", "PRM-1", "PRM-1", "PRM-2", "PRM-2", "PRM-2", "PRM-2"]]);
  assert.deepEqual(list({ binds: { "PRM-3": ["在るだけ"], "PRM-9": ["甲の試験"] } })[1], ["PRM-3 is not an active promise / 有効な約束でない", "PRM-9 is not an active promise / 有効な約束でない"]);
  assert.deepEqual(list({ binds: { "PRM-1": ["a.mts…"], "PRM-2": ["…a.mts…"] } })[1], ["PRM-2"]);
});

test("試験を約束に結ぶ一覧の 1 行は、台帳のほかの名がまだ届いていない試験 1 本だけを指す（2 本に当たる … の行と、的か check が届いている試験の行は誤り）", () => {
  const ran = ["a.mts: 落ちない", "b.mts: 落ちない", "届いた試験"], promises = { "PRM-1": { state: "active" } };
  const errs = (names: string[]) => readBinds({ binds: { "PRM-1": names }, apart: {} }, promises, ran, ran.slice(0, 2)).errors.map((e) => e.split(" / ")[1]?.split(":")[0]);
  assert.deepEqual([errs(["a.mts…"]), errs(["…: 落ちない"]), errs(["届いた試験"])], [[], ["2 本に当たる。1 本ずつ書く"], ["的か check がもう届いている。行を消す"]]);
});

const FIT = join(ROOT, "packages/core/bin/ledger-fit.ts");
const inLedger = (f: string) => JSON.parse(readFileSync(join(ROOT, ".vicara/ledger", f), "utf-8"));
//   One line for each name the real list holds, so the list itself has no error / 本物の一覧の名を 1 行ずつ。一覧の側に誤りが無い走行になる
const listed = (): string[] => Object.values(inLedger("test_binds.json") as Binds).flatMap((k) => Object.values(k)).filter(Array.isArray).flat() as string[];
const output = (names: string[]): string => names.map((n) => `  ✓ [機構] ${n}`).join("\n") + `\n\n  ${names.length} 件 (機構 ${names.length}) / 失敗 0\n`;

test("試験を約束に結ぶ一覧の口: 一覧の試験は届いた物と数え、一覧の試験が走っていなければ rc 1 で名を言う", () => {
  const dir = mkdtempSync(join(tmpdir(), "vicara-ledger-fit-"));
  try {
    const f = join(dir, "out.txt"), names = listed();
    const run = (ns: string[]) => { writeFileSync(f, output(ns)); const r = spawnSync("node", [FIT, f, "--loose", "0"], { encoding: "utf-8" }); return [r.status, r.stdout.split("\n").filter((l) => l.startsWith("test_binds.json: ")).length]; };
    assert.ok(names.length > 1);
    assert.deepEqual([run(names), run(names.slice(1))], [[0, 0], [1, 1]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("台帳の名の届かない試験の口: 走り切っていない出力は数えず rc 2、書いた数と違えば rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "vicara-ledger-fit-"));
  try {
    const f = join(dir, "out.txt");
    const run = (body: string, ...a: string[]) => { writeFileSync(f, body); return spawnSync("node", [FIT, f, ...a], { encoding: "utf-8" }); };
    assert.equal(run("  ✓ [機構] ある試験\n").status, 2);
    assert.equal(run("\n  0 件 () / 失敗 0\n").status, 2);
    assert.equal(run("  ✓ [機構] ある試験\n\n  1 件 (機構 1) / 失敗 0\n", "--loose", "x").status, 2);
    //   A name of the real ledger, then a test that no name reaches / 本物の台帳に在る名を 1 本と、名の無い試験を 1 本
    const named = inLedger("promises.json")["PRM-888"].check as string;
    const lines = output([...listed(), named, "名の無い試験"]);
    const loose = (max: string) => { const r = run(lines, "--loose", max); return [r.status, /^loose .*名の無い試験$/mu.test(r.stdout)]; };
    assert.deepEqual([loose("1"), loose("0"), loose("2")], [[0, false], [1, true], [1, false]]);
    //   A red run is not counted, even when the number would match / 赤の在る走行は、数が合っていても数えない
    assert.equal(run(lines.replace("失敗 0", "失敗 1"), "--loose", "1").status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CI: 約束試験を丸ごと走らせた出力を残し、同じ仕事の中で、台帳の名の届かない試験を数える（束ね役の失敗は tee を挟んでも fail に届く）", () => {
  const yml = readFileSync(join(ROOT, ".github/workflows/check-skills.yml"), "utf-8");
  assert.match(yml, /\n +set -o pipefail\n +node plugins\/vicara\/tests\/run_contract\.mts \| tee "\$RUNNER_TEMP\/contract\.txt" \|\| fail=1\n +node packages\/core\/bin\/ledger-fit\.ts "\$RUNNER_TEMP\/contract\.txt" --loose \d+ \|\| fail=1\n/u);
});
