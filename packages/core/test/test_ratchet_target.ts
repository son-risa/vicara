// Tests for the harness that builds ratchet's own declarations (generic runner stage 2, 2026-10-02)
// ratchet 自身の宣言を作る道具の試験（汎用の走らせ役 段2、2026-10-02）
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "../bin/ratchet-target.ts";
import { part } from "../src/mutation-parts.ts";

const m = (expect_red: string, extra: Record<string, unknown> = {}) =>
  ({ file: "hooks/x.py", find: "a", replace: "b", expect_red, why: "w", by: "skill", promise: "PRM-1", ...extra });

test("一度振った番号は変えない（新しい名前は末尾の番号を足す）", () => {
  const prior = { "TST-5": { name: "古い検査", runner: "contract" } };
  const { tests, mutations } = build([m("新しい検査"), m("古い検査")], prior);
  assert.deepEqual(tests["TST-5"], { name: "古い検査", runner: "contract" });
  assert.deepEqual(tests["TST-6"], { name: "新しい検査", runner: "contract" });
  assert.deepEqual(mutations.map((x) => x.expect_red), [["TST-6"], ["TST-5"]]);
});

test("使われなくなった名前も消さない（昔の記録の id が別の検査を指さないように）", () => {
  const prior = { "TST-1": { name: "消えた検査", runner: "contract" } };
  assert.ok("TST-1" in build([m("別の検査")], prior).tests);
});

test("走らせ役は test の欄から、道はプラグインの下に在ればそこ・無ければ repo の根、corpus は requires に", () => {
  const inPlugin = (f: string) => f.startsWith("hooks/");
  const { tests, mutations } = build([m("便の検査", { test: "test_handoff_letters.py", corpus: "theory" }), m("TS", { file: "packages/core/src/a.ts" }),
    m("根", { file: "ratchet.json" })], {}, inPlugin);
  assert.equal((tests["TST-1"] as { runner: string }).runner, "handoff_letters");
  assert.equal(mutations[0].file, "plugins/vicara/hooks/x.py");
  assert.equal(mutations[0].requires, "theory");
  assert.equal(mutations[1].file, "packages/core/src/a.ts");
  //   Files not under the plugin are taken from the repo root (same lookup as the current harness; a mismatch found in the 10-02 nightly comparison)
  //   プラグインの下に無い file は repo の根から（今の器と同じ探し方。10-02 夜の比べで見つかった食い違い）
  assert.equal(mutations[2].file, "ratchet.json");
});

test("宣言の key は、元の的から今の器と同じ式で作った鍵（新旧の記録を鍵で比べるため）", () => {
  const orig = m("検査");
  const { mutations } = build([orig], {});
  assert.equal(mutations[0].key, part("ledger").mutKey(orig));
});
