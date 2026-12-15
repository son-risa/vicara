// Checks **the measuring instrument itself** (moved from test_harness.py to TypeScript, P4 bundle 9, 2026-11-16; the same checks with the
// same names, the Python file was removed the same day). Runs with plain node (`node --test` or `node <file>`).
// **測定器そのもの**を検査する（test_harness.py を TypeScript に移した。P4 束 9、2026-11-16。検査も名前も同じ。Python の file は同じ日に消した）。
// 依存なしの node で走る。
//
// ## Why / なぜ要るか
//
// On 2026-08-18, **more than half of the defects found in one day were defects of the instrument**:
// 2026-08-18 の 1 日で見つけた欠陥の**半分以上が、測定器の欠陥だった。**
//
//   a case folder named its reason        `g5_enumerable` → LAUNCH 4/4, `case_7k2m` (same content) → NO_LAUNCH 2/2
//   事例のフォルダ名が判定理由を名乗っていた
//   no cap on parallel runs               30 at once → **18 were 0 bytes**
//   並列上限が無い
//   state crossed sessions                30 in parallel → **25 could not launch**
//   状態がセッションを跨ぐ
//   the mutation input made no difference **3 times**; green with the mechanism removed
//   変異の入力が区別を作らない
//
// **Each looked like "the target broke".** This has a name: Instrumentation (Campbell & Stanley, threats to internal validity). **This
// family does not shrink by "being careful"**; the instrument needs its own contract.
// **どれも「対象が壊れた」ように見えた。** 名前がある（Instrumentation。Campbell & Stanley「内的妥当性への脅威」）。
// **この族は「気をつける」では減らない。** 測定器の側にも契約が要る。
//
//   node --test plugins/vicara/tests/test_harness.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUNNER = join(HERE, "run_fixtures.sh");
const FIXTURES = join(HERE, "fixtures");

// ---- The instrument exists / 測定器が在ること ----
test("tests/run_fixtures.sh がある", () => {
  assert.ok(existsSync(RUNNER));
});
const src = existsSync(RUNNER) ? readFileSync(RUNNER, "utf-8") : "";

// ---- Family A: the instrument itself fails / 族A: 測定器そのものの故障 ----

//   **30 at once left 18 at 0 bytes.** Without a cap a failure becomes "not taken" /
//   **30本同時で18本が0バイトになった。** 上限が無いと、失敗が「取れず」になる
test("**同時に走らせる数に上限がある**", () => {
  assert.ok(src.includes("MAXJOBS") && /jobs -rp/.test(src), "上限が無いと出力が空になり、集計では「取れず」＝判定の変化に見える");
});

//   **0 bytes is a failure, not NO_LAUNCH** / **0バイトは失敗であって NO_LAUNCH ではない**
test("**空の出力を検出して知らせる**", () => {
  assert.ok(/-size 0/.test(src), "0バイトを黙って集計に混ぜると、失敗が判定として記録される");
});

//   **Repeating one case gives the same task hash.** Shared state makes the runs step on each other /
//   **同じ事例を繰り返すと課題文のハッシュが同じ。** 状態を共有すると互いを踏む
test("**1回ごとに状態を分けている**", () => {
  assert.ok(src.includes("XDG_STATE_HOME") && src.includes("MAYNAE_GATE_DIR") && src.includes("mktemp -d"),
    "共有すると、判定と起動の記録を読み合う（実測: 30本で25本が起動できず）");
});

//   **Results under different conditions must not be compared.** Without the conditions recorded they cannot be compared later /
//   **条件が違えば結果を比べてはいけない。** 条件が残らないと、後から比べられない
for (const [key, why] of [["cwd", "cwd"], ["権限", "権限"], ["git rev-parse", "git の版"], ["REPEAT", "繰り返し数"]]) {
  test(`条件に**${why}**を記録している`, () => {
    assert.ok(src.includes(key), "記録が無いと、違う条件の測定を並べてしまう（実際に半日溶かした）");
  });
}

//   **One run cannot tell noise from a difference** / **1回では、ぶれと差を区別できない**
test("**既定の繰り返しが3回以上**", () => {
  const m = /REPEAT=\$\{REPEAT:-(\d+)\}/.exec(src);
  assert.ok(m !== null && Number(m[1]) >= 3, `既定=${m ? m[1] : "不明"}。1回だと、ぶれを差と読む`);
});

// ---- Family B: the instrument tells the target the answer / 族B: 測定器が対象に答えを教える ----

//   **A case's name must not state the reason for the verdict.** `g5_enumerable` and `case_7k2m` had the same content and split
//   completely in 13 runs (**kept as a contract on the instrument's side**) /
//   **事例の名前が判定理由を名乗ってはいけない。** `g5_enumerable` と `case_7k2m` は中身が同一で、13回で判定が完全に分かれた（**測定器の側の契約として置く**）
const NAME_RE = /^case_[0-9a-f]{4}$/;
if (existsSync(FIXTURES) && statSync(FIXTURES).isDirectory()) {
  test("**事例の名前が意味を持たない**", () => {
    const bad = readdirSync(FIXTURES).filter((d) => statSync(join(FIXTURES, d)).isDirectory() && !NAME_RE.test(d));
    assert.deepEqual(bad, []);
  });
}

//   **The path handed to the gatekeeper must not contain where the expectations are** /
//   **門番に渡すパスに、期待値の置き場が含まれてはいけない**
test("**期待値の置き場を、門番に渡す文言に混ぜていない**", () => {
  assert.ok(!src.includes("fixture_notes") || src.includes("門番には渡さない"), "パスは必ず読まれる。期待値の在り処を教えてはいけない");
});

// ---- Is there a way to confirm that mutations die / 変異が死ぬことを、確かめる仕組みがあるか ----

//   **Mutation tests have false negatives too.** Three times on one day the mechanism was removed and it stayed green (the input made
//   no difference / it crashed and the output was empty). **Look at whether it is actually referenced, not whether the word is there**:
//   first this was `'stderr' in csrc` and **a comment alone passed it**. The contract checks moved per gate to TS tests
//   (tests/test_gate_*.ts) in P4; those files are read (test_contract.py was removed in 段3-6, 11-13) /
//   **変異試験にも偽陰性がある。** 今日3回、機構を消しても緑のままだった（入力が区別を作らない / 例外で落ちて出力が空になる）。
//   **語が在るかではなく、実際に参照しているかを見る。** 最初は `'stderr' in csrc` にしていたが、**コメントに書いてあるだけで通った**。
//   契約試験の検査は P4 で門ごとに TS の試験（tests/test_gate_*.ts）へ移った。読むのはその file（11-13 の段3-6 で test_contract.py を消した）
const csrcGates = readdirSync(HERE).filter((f) => f.startsWith("test_gate_") && f.endsWith(".ts")).sort()
  .map((f) => readFileSync(join(HERE, f), "utf-8")).join("");
test("**契約試験と門の TS の試験（tests/test_gate_*.ts）が標準エラーを実際に参照している**", () => {
  //   the word boundary of Python's re (a letter of any script continues the word) / Python の re の語の境（どの文字の字も語を続ける）
  const uses = (csrcGates.match(/\.stderr(?![\p{L}\p{N}_])/gu) ?? []).length;
  assert.ok(uses >= 2, `参照 ${uses} 箇所。落ちたフックは、通したフックと区別が付かない`);
});
test("**区別を作る入力を、そうと分かるように書いてある**", () => {
  assert.ok(csrcGates.includes("この入力でしか"), "同じ答えになる入力しか無いと、機構を消しても赤くならない");
});

// ---- The instrument does not rewrite the target / 測定器が、対象を書き換えないこと ----
test("出力を専用の場所に書いている", () => {
  assert.ok(src.includes("tests/out") || src.includes("$out"));
});
test("**測定の出力を配布物に混ぜない**（tests/.gitignore）", () => {
  assert.ok(existsSync(join(HERE, ".gitignore")));
});
