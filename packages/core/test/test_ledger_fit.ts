// Tests of the count of tests that no name in the ledger reaches / 台帳のどの名も届かない試験を数える道具の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { looseTests } from "../bin/ledger-fit.ts";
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

test("台帳の名の届かない試験の口: 走り切っていない出力は数えず rc 2、書いた数と違えば rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "vicara-ledger-fit-"));
  try {
    const f = join(dir, "out.txt");
    const run = (body: string, ...a: string[]) => { writeFileSync(f, body); return spawnSync("node", [join(ROOT, "packages/core/bin/ledger-fit.ts"), f, ...a], { encoding: "utf-8" }); };
    assert.equal(run("  ✓ [機構] ある試験\n").status, 2);
    assert.equal(run("\n  0 件 () / 失敗 0\n").status, 2);
    assert.equal(run("  ✓ [機構] ある試験\n\n  1 件 (機構 1) / 失敗 0\n", "--loose", "x").status, 2);
    //   A name of the real ledger, then a test that no name reaches / 本物の台帳に在る名を 1 本と、名の無い試験を 1 本
    const named = JSON.parse(readFileSync(join(ROOT, ".vicara/ledger/promises.json"), "utf-8"))["PRM-888"].check as string;
    const lines = [named, "名の無い試験"].map((n) => `  ✓ [機構] ${n}`).join("\n") + "\n\n  2 件 (機構 2) / 失敗 0\n";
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
