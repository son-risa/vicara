// Fixes the exit-code contract of the checker (moved from test_exit_codes.py to TypeScript, P4 bundle 9, 2026-11-16; the same cases with
// the same names, the Python file was removed the same day). Runs with plain node (`node --test` or `node <file>`).
// 検査器の終了コードの契約を固定する（test_exit_codes.py を TypeScript に移した。P4 束 9、2026-11-16。場合も名前も同じ。Python の file は同じ日に消した）。
// 依存なしの node で走る。
//
// **This contract has broken three times**, each time by "throwing the exit code away":
// **この契約は3度破れている。** どれも「終了コードを捨てた」形だった。
//   1st  --harness renamed to --platform → argparse returned 2; CI read "2 = WARN only" and passed. **PR #1-#4 never ran the check**
//   1度目  --harness を --platform に改名 → argparse が 2 を返す。CI は「2 = WARN のみ」と書いていたので通過。**PR #1〜#4 で検査が一度も走っていなかった**
//   2nd  --check-invocations threw main()'s return value away and always gave 0
//   2度目  --check-invocations が main() の戻り値を捨てて常に 0
//   3rd  2026-08-16, the CI branch still said "2=WARN": WARN had moved to 3, so rc=3 passed silently and rc=2 (a bad argument) passed as WARN
//   3度目  2026-08-16、CI の分岐が「2=WARN」のまま残っていた。WARN を 3 に移したので rc=3 は黙って通り、rc=2（引数の誤り）は WARN 扱いで通る状態だった
// It breaks the same way each time, so **it is a test, not prose** (docs/09 principle 5).
// 破れ方が毎回同じなので、**文章ではなく試験にする**（docs/09 原則5）。
//
// The contract. **Only 0 and 3 are on the "pass" side** / 契約。**0 と 3 だけが「通す」側**
//   0  合格
//   1  FAIL がある
//   2  argparse に残してある（引数の誤り）。**検査結果ではない**
//   3  WARN のみ
//
// When a case is red, the CI branch may disagree: see .github/workflows/check-skills.yml /
// 赤なら CI の分岐と食い違っている可能性がある。.github/workflows/check-skills.yml を見ること
//
//   node --test plugins/vicara/skills/ratchet-tools/tests/test_exit_codes.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const CHECK = join(ROOT, "scripts", "check_skill.mts");   // P4, 2026-11-14: rewritten from .py, started with node / .py から書き直した。node で起こす

//   **Find the root by its mark** (2026-09-15, found after the ②2b-1 review). It used to be `dirname` twice: right while the test lived in
//   `ops/skill-ops/tests/`, but after the move it pointed at `plugins/vicara`, and `--all .` swept only `ratchet` and `ratchet-tools`.
//   **It was green anyway** (ratchet-tools happened to be WARN, rc=3) until the WARN was fixed (family I-16, the other side).
//   → **Do not count depth; walk up to `ratchet.json`** (the same as `check_skill.mts`) /
//   **根は目印で探す。**（2026-09-15。②2b-1 の読みの後に見つけた）もとは `dirname` を 2 回。試験が `ops/skill-ops/tests/` に在ったときは
//   それでリポジトリの根だったが、**移って `plugins/vicara` を指すようになった**。`--all .` がその下だけを掃くので、**`ratchet` と `ratchet-tools` の
//   2 本しか見ない**。**それでも緑だった** —— たまたま `ratchet-tools` が WARN で rc=3 だったため。**WARN を直したら、この試験が赤くなって初めて分かった**
//   （族 I-16 の裏側）。→ **深さを数えない。`ratchet.json` を目印に上へ歩く**（`check_skill.mts` と同じ形）
function repoRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(d, "ratchet.json"))) return d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  throw new Error("リポジトリの根が見つからない（`ratchet.json` が上に無い）");
}
const REPO = repoRoot(ROOT);

function run(args: string[], cwd = REPO): [number | null, string] {
  const p = spawnSync("node", [CHECK, ...args], { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
  return [p.status, (p.stdout ?? "") + (p.stderr ?? "")];
}

test("[実測] 引数を間違えたら 2。**検査結果と混ぜない**", () => {
  assert.equal(run(["--all", ".", "--harness", "qm"])[0], 2);
});

test("[仕様] 知らない引数でも 2", () => {
  assert.equal(run(["--all", ".", "--no-such-flag"])[0], 2);
});

test("[仕様] SKILL.md が無い場所は 1。**黙って合格にしない**", () => {
  const d = mkdtempSync(join(tmpdir(), "ratchet-exit-"));
  try {
    assert.equal(run([d])[0], 1);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

//   **The exit code this tree declared for the whole tree** (2026-09-21, R1-5). **It depends on which skills are in the tree**, so a
//   hard-coded `3` is **always red in a ratchet-only tree** (measured: `0` there): not a defect of the tree, the ruler belonged to
//   another tree (family I-16, reversed). **When it cannot be read, fail** (no default; family I-23) /
//   **この木が宣言した、木全体の終了コード。**（2026-09-21、R1-5）**どのスキルが入っているかで変わる**ので、`3` を直書きすると
//   **ratchet だけの木では必ず赤になる**（実測: そこでは `0`）。**木の欠陥ではなく、物差しが他所の木のものだった**（族 `I-16` の裏返し）。
//   **読めなければ落とす**（既定に落ちない。族 `I-23`）
function declaredRc(): number | null {
  try {
    const v = ((JSON.parse(readFileSync(join(REPO, "ratchet.json"), "utf-8")) as { floors?: { skill_rc?: unknown } }).floors ?? {}).skill_rc;
    return typeof v === "number" && Number.isInteger(v) ? v : null;
  } catch {
    return null;
  }
}
test("[実測] この木が宣言した終了コードを、リポジトリ全体が返す", () => {
  const want = declaredRc();
  assert.notEqual(want, null, "宣言が読めない（ratchet.json の floors.skill_rc）");
  assert.equal(run(["--all", "."])[0], want);
});

//   **Do not name the sample skill by path** (2026-09-15, when this test moved into ratchet in ②2b). It used to pass `ROOT` (this test's
//   parent): in `ops/skill-ops/tests/` that was **a skill that passes**; now `ROOT` is `plugins/vicara`, **which has no `SKILL.md`** (rc=1).
//   → **Pick a passing skill by searching, not by path**: run `--all` and take one skill that printed PASS. **With 0 samples, say so and
//   fail** (family I-23: 0 is not "passed"). It once read `(rc, 0) if 'PASS' in out else (rc, 0)` — both branches the same, the `if`
//   decided nothing (noticed 2026-08-20). **rc and the output are both checked; one alone does not pass** /
//   **見本のスキルを、道で名指ししない。**（2026-09-15。②2b でこの試験が ratchet へ移った）もとは `ROOT`（＝この試験の親）を渡していた。
//   試験が `ops/skill-ops/tests/` に在ったとき `ROOT` は **PASS するスキルそのもの**だったので通っていた。移ったいま `ROOT` は `plugins/vicara` で、
//   **そこに `SKILL.md` は無い**（rc=1）。→ **「PASS するスキルを 1 つ選ぶ」を、道でなく探索で解く。**`--all` で回して、**PASS と出たスキルの道を 1 つ取る**。
//   **見本が 0 件なら、そう言って落ちる**（族 `I-23`: 0 件を「通った」と読まない）。**もとは `(rc, 0) if 'PASS' in out else (rc, 0)` と書いてあった。**
//   両方の枝が同じ値なので、`if` は何も分けていない（2026-08-20 に気づく）。ここでは rc と出力の両方を突き合わせる。**片方だけでは通らない。**
test("[仕様] WARN も FAIL も無いスキルは 0", () => {
  const out = run(["--all", REPO])[1];
  const names = [...out.matchAll(/✓ PASS\s+(\S+)/g)].map((m) => m[1]);
  assert.ok(names.length > 0, "見本のスキルが 0 件（PASS するスキルが 1 つ以上要る）");
  //   **From the name found, look up its path**: `--all` prints names only, so search the tree (top-down, like os.walk; .git and
  //   node_modules are not walked) / **見つけた名前から、その道を引く。**`--all` は名前しか出さないので木から探す
  const want = names[0];
  const find = (d: string): string | null => {
    let subs: string[];
    try { subs = readdirSync(d).filter((n) => statSync(join(d, n)).isDirectory()); } catch { return null; }
    for (const n of subs) if (n === want && existsSync(join(d, n, "SKILL.md"))) return join(d, n);
    for (const n of subs) {
      if (n === ".git" || n === "node_modules") continue;
      const hit = find(join(d, n));
      if (hit) return hit;
    }
    return null;
  };
  const cand = find(REPO);
  assert.ok(cand, `${want} の道が引けない`);
  const [rc, o] = run([cand]);
  assert.deepEqual([rc, o.includes("PASS")], [0, true]);
});

//   **Call the real `fold()`.** Making a WARN with a sample was hard, and lining up skills **did not bite** (2026-08-22, noticed the same
//   day). P4 (2026-11-14): fold of check_skill.mts is imported (argv[1] is this test, so its entry check does not run main).
//   Order: WARN only → 2 / **WARN then FAIL → 1** / FAIL then WARN → 1 / FAIL only → 1 / nothing → 0 /
//   **本物の `fold()` を呼ぶ。** 見本で WARN を作るのが難しく、スキルを並べる形では**試験が噛まなかった**（2026-08-22、同日に気づいた）。
//   P4（2026-11-14）: check_skill.mts の fold を import して呼ぶ（argv[1] はこの試験なので、入口の判定で main は走らない）。
//   順は WARN だけ → 2 ／ **WARN の後に FAIL → 1** ／ FAIL の後に WARN → 1 ／ FAIL だけ → 1 ／ 何も無い → 0
test("[実測] **WARN の後に FAIL が来ても 1**（重さの畳み方）", async () => {
  const m = await import(CHECK) as { fold: (worst: number, hasFail: boolean, hasWarn: boolean) => number };
  assert.deepEqual([m.fold(0, false, true), m.fold(2, true, false), m.fold(1, false, true), m.fold(0, true, false), m.fold(0, false, false)],
    [2, 1, 1, 1, 0]);
});
