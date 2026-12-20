// The map of conditions that fall back to the full set (first slice of stage 3). Check the counting on a synthetic tree, and the basis of the harness's hand-written list on the real tree.
// 全件に戻る条件の地図（段3 の一切れ目）。合成した木で数え方を、本物の木で器の手書きの一覧の根拠を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { depsMap, resolveTarget, rulesFromEnv, tokenOf } from "../src/deps-map.ts";
import * as CT from "../../../plugins/vicara/tests/contract_tools.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const PLUGIN = join(REPO, "plugins", "vicara");
const BIN = join(HERE, "..", "bin", "deps-map.ts");
const RULES = JSON.parse(readFileSync(join(HERE, "..", "data", "full-when.json"), "utf8"));

// A tree shaped like the distribution root. Only the files listed in `targets` are put in the targets (tests/mutations.json) (same population as the harness)
// 配布物の根の形の木。`targets` に挙げた file だけを的（tests/mutations.json）に載せる（器と同じ母集団）
function tree(files: Record<string, string>, targets: string[]): string {
  const d = mkdtempSync(join(tmpdir(), "ratchet-dm-"));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(d, name)), { recursive: true });
    writeFileSync(join(d, name), body);
  }
  mkdirSync(join(d, "tests"), { recursive: true });
  writeFileSync(join(d, "tests", "mutations.json"), JSON.stringify(targets.map((file) => ({ file, find: "x", replace: "y" }))));
  return d;
}

const INPUT = (over: object = {}) => ({
  full_when: ["tests/harness.py", "hooks/common.py", "hooks/rare.py"],
  base_tokens: { "hooks/common.py": "common", "hooks/rare.py": "rare" },
  harness: ["tests/harness.py"], declared: { "tests/harness.py": "器" }, threshold: 3, ...over,
});

test("地図: 読み手を器と同じ数え方（的の file の中身に綴りが在るか）で数え、閾値未満で宣言の無い土台を弱いと出す", () => {
  const d = tree({
    "hooks/common.py": "x", "hooks/rare.py": "y", "tests/harness.py": "common rare",
    "a.py": "import common", "b.py": "from common import z", "c.py": "# rare だけ",
    "e.py": "common rare（的に載っていないので数えない）",
  }, ["a.py", "b.py", "c.py", "tests/harness.py", "hooks/common.py", "hooks/rare.py"]);
  try {
    const m = depsMap(d, INPUT());
    assert.deepEqual(m.bases["hooks/common.py"].readers, ["a.py", "b.py", "tests/harness.py"]);
    assert.equal(m.bases["hooks/rare.py"].n, 2);
    assert.deepEqual(m.weak, ["hooks/rare.py"]);
    assert.equal("tests/harness.py" in m.bases, false);            // the harness does not count by spelling ／ 器は綴りで数えない
    assert.deepEqual(depsMap(d, INPUT({ declared: { "tests/harness.py": "器", "hooks/rare.py": "理由" } })).weak, []);
    assert.deepEqual(depsMap(d, INPUT({ declared: {} })).weak, ["hooks/rare.py", "tests/harness.py"]);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("地図: 綴りの一覧（BASE_TOKENS）と「一覧から器を除いたもの」が食い違えば出す", () => {
  const d = tree({ "a.py": "common" }, ["a.py"]);
  try {
    assert.deepEqual(depsMap(d, INPUT()).token_mismatch, []);
    assert.deepEqual(depsMap(d, INPUT({ base_tokens: { "hooks/common.py": "common" } })).token_mismatch, ["hooks/rare.py"]);
    assert.deepEqual(depsMap(d, INPUT({ base_tokens: { "hooks/common.py": "common", "hooks/rare.py": "rare", "x.py": "x" } })).token_mismatch, ["x.py"]);
    assert.equal(tokenOf("evals/other.py", {}), "other.py");      // same default as the harness (file name) ／ 器と同じ既定（file 名）
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("地図: 既定は片向き。両向きにすると、一覧に無いのに読み手が閾値以上の土台を挙げる（環境変数で切り替え）", () => {
  const d = tree({ "hooks/common.py": "x", "hooks/extra.py": "y", "a.py": "extra.py", "b.py": "extra.py", "c.py": "extra.py common" },
                 ["a.py", "b.py", "c.py"]);
  try {
    const cand = { candidates: ["hooks/extra.py", "hooks/common.py"] };
    assert.deepEqual(depsMap(d, INPUT(cand)).strong_undeclared, []);
    assert.equal(depsMap(d, INPUT(cand)).direction, "one");
    assert.deepEqual(depsMap(d, INPUT({ ...cand, direction: "both" })).strong_undeclared, ["hooks/extra.py"]);
    assert.deepEqual(rulesFromEnv({ threshold: 5 }, {}), { threshold: 5, direction: "one" });
    assert.deepEqual(rulesFromEnv({ threshold: 5 }, { MAYNAE_FULL_WHEN_DIRECTION: "both", MAYNAE_FULL_WHEN_THRESHOLD: "8" }),
                     { threshold: 8, direction: "both" });
    assert.deepEqual(rulesFromEnv({ threshold: 5 }, { MAYNAE_FULL_WHEN_DIRECTION: "x", MAYNAE_FULL_WHEN_THRESHOLD: "-1" }),
                     { threshold: 5, direction: "one" });
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("地図: 本物の木で、器の手書きの一覧（FULL_WHEN・BASE_TOKENS）は、どの土台も根拠を持つ（片向き・既定の決め）", () => {
  //   The lists are imported from the harness (tests/contract_tools.mts; it was read with python3 until P4 stage 3-2, 2026-11-12)
  //   一覧は器（tests/contract_tools.mts）から import する（P4 段3-2 までは python3 で contract_tools.py を読んでいた）
  const lists = JSON.stringify({ full_when: CT.FULL_WHEN, base_tokens: CT.BASE_TOKENS, outside: CT.OUTSIDE });
  const env = { ...process.env };
  delete env.MAYNAE_FULL_WHEN_DIRECTION;
  delete env.MAYNAE_FULL_WHEN_THRESHOLD;
  const r = spawnSync(process.execPath, [BIN, PLUGIN], { input: lists, encoding: "utf8", env });
  const m = JSON.parse(r.stdout);
  assert.equal(r.status, 0, JSON.stringify({ weak: m.weak, token_mismatch: m.token_mismatch }));
  assert.equal(m.threshold, RULES.threshold);
  assert.equal(m.direction, "one");
  for (const [b, v] of Object.entries(m.bases) as [string, { n: number }][]) {
    assert.ok(v.n >= RULES.threshold || RULES.declared[b], `${b}: 読み手 ${v.n}`);
  }
});

test("地図: 的の道は器の target と同じに解く（頭が OUTSIDE の道はリポジトリの根から）", () => {
  assert.equal(resolveTarget("/r/plugins/vicara", "packages/core/src/x.ts", ["packages"]), "/r/packages/core/src/x.ts");
  assert.equal(resolveTarget("/r/plugins/vicara", "hooks/a.py", ["packages"]), "/r/plugins/vicara/hooks/a.py");
});

test("地図: 一覧そのものを持つ file（not_readers）は読み手に数えない（道と、/ で終わる頭）", () => {
  const d = tree({ "a.py": "common", "tests/list.json": "common", "pkg/map.ts": "common", "hooks/common.py": "x" },
                 ["a.py", "tests/list.json", "pkg/map.ts"]);
  try {
    const m = depsMap(d, INPUT({ not_readers: ["tests/list.json", "pkg/"] }));
    assert.deepEqual(m.bases["hooks/common.py"].readers, ["a.py"]);
    assert.equal(depsMap(d, INPUT()).bases["hooks/common.py"].n, 3);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
