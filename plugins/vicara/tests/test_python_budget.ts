// Python budget (P0 of the plan to retire all Python, 2026-10-05). The tracked .py files and lines must equal the last row of
// `.ratchet-ledger/python-budget.json`; a raise needs a reason. Runs with plain node (no dependencies).
// Python の予算（Python を全部退かせる計画の P0、2026-10-05）。追跡している .py の file 数と行数は
// `.ratchet-ledger/python-budget.json` の最後の行とぴったり合う。上げるには理由が要る。依存なしの node で走る
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const LEDGER = join(REPO, ".vicara", "ledger", "python-budget.json");

type Row = { date: string; files: number; lines: number; reason: string };

// Count like `wc -l`: newline characters. Ask git, not find (find walks ignored and nested vendor trees).
// `wc -l` と同じく改行の数で数える。find でなく git に聞く（find は無視された file やよその部品の木まで歩く）
export function countPython(repo: string): { files: number; lines: number } {
  const out = execFileSync("git", ["-C", repo, "ls-files", "-z", "--", "*.py"], { encoding: "utf-8" });
  const paths = out.split("\0").filter(Boolean);
  let lines = 0;
  for (const p of paths) for (const b of readFileSync(join(repo, p))) if (b === 0x0a) lines++;
  return { files: paths.length, lines };
}

// Problems as English / Japanese pairs. An empty list means the budget holds.
// 食い違いを英語・日本語の組で返す。空なら予算どおり
export function judgeBudget(history: Row[], now: { files: number; lines: number }): string[] {
  const out: string[] = [];
  if (!history.length) return ["history is empty / history が空"];
  history.forEach((r, i) => {
    if (!r.reason || !r.reason.trim()) out.push(`history[${i}] has no reason / history[${i}] に理由が無い`);
    const prev = history[i - 1];
    if (prev && (r.files > prev.files || r.lines > prev.lines) && !(r.reason || "").trim())
      out.push(`history[${i}] raises the budget without a reason / history[${i}] は理由なしに予算を上げている`);
  });
  const last = history[history.length - 1];
  for (const k of ["files", "lines"] as const) {
    if (now[k] > last[k])
      out.push(`Python ${k} grew: ${now[k]} > budget ${last[k]} (do not add Python; to raise, add a row with a reason) / ` +
        `Python の ${k} が増えた: ${now[k]} > 予算 ${last[k]}（Python を足さない。上げるなら理由つきの行を足す）`);
    if (now[k] < last[k])
      out.push(`Python ${k} shrank: ${now[k]} < budget ${last[k]} (lower the budget: add a row with ${k} ${now[k]}) / ` +
        `Python の ${k} が減った: ${now[k]} < 予算 ${last[k]}（予算を下げる: ${k} ${now[k]} の行を足す）`);
  }
  return out;
}

test("this repo: tracked Python equals the budget / この repo: 追跡している Python が予算とぴったり合う", () => {
  const { history } = JSON.parse(readFileSync(LEDGER, "utf-8")) as { history: Row[] };
  const now = countPython(REPO);
  assert.deepEqual(judgeBudget(history, now), []);
});

test("negative controls: growth, an unlowered shrink and a raise without a reason are caught / 陰性対照: 増えた・下げ忘れ・理由なしの引き上げを捕まえる", () => {
  const h: Row[] = [{ date: "d", files: 10, lines: 100, reason: "start" }];
  assert.deepEqual(judgeBudget(h, { files: 10, lines: 100 }), []);
  assert.equal(judgeBudget(h, { files: 11, lines: 100 }).length, 1);
  assert.match(judgeBudget(h, { files: 10, lines: 101 })[0], /lines grew/);
  assert.match(judgeBudget(h, { files: 9, lines: 100 })[0], /files shrank/);
  const raised: Row[] = [...h, { date: "d", files: 10, lines: 120, reason: " " }];
  assert.ok(judgeBudget(raised, { files: 10, lines: 120 }).some((s) => s.includes("raises the budget without a reason")));
  assert.deepEqual(judgeBudget([...h, { date: "d", files: 10, lines: 120, reason: "gate fix" }], { files: 10, lines: 120 }), []);
  assert.deepEqual(judgeBudget([], { files: 0, lines: 0 }), ["history is empty / history が空"]);
});
