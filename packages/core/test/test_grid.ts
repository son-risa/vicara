// The grid (src/grid.ts): every cell gets one state, data errors are reported apart from empty cells, candidates wait on cells, and the entry reads the real data (G4-1・G4-2, 2026-10-10)
// 升（src/grid.ts）: どの升も状態を 1 つ持ち、データの食い違いは空いた升と分けて挙げ、候補は升で待ち、入口は本物のデータを読む（G4-1・G4-2、2026-10-10）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { computeGrid, gridLines, type GridSpec } from "../src/grid.ts";
import { SOURCES } from "../src/promises.ts";

const spec: GridSpec = { label: "t", rows: "r", cols: "c", fill: "f", row_field: "at", col_field: "by", checked_field: "v", checked: ["yes"] };
const rows = { _why: {}, R1: {}, R2: {} } as never;
const cols = { C1: {}, C2: {} } as never;
type R = ReturnType<typeof computeGrid>;
const cell = (r: R, row: string, col: string) => r.cells.find((c) => c.row === row && c.col === col)!;
const state = (r: R, row: string, col: string) => cell(r, row, col).state;

test("升（G4-1）: 確かめた中身がある升・確かめていない中身だけの升・空いた升・当てはまらない升を分ける", () => {
  const fill = { F1: { at: "R1", by: "C1", v: "yes" }, F2: { at: "R1", by: "C2", v: "no" }, F3: { at: "R1", by: "C2", v: "no" } } as never;
  const r = computeGrid({ ...spec, na: { "R2×C2": "当てはまらない" } }, "g", rows, cols, fill);
  assert.equal(r.cells.length, 4, "註の鍵（_ で始まる）は行に数えない");
  assert.equal(state(r, "R1", "C1"), "checked");
  assert.equal(state(r, "R1", "C2"), "unchecked");
  assert.deepEqual(cell(r, "R1", "C2").items, ["F2", "F3"]);
  assert.equal(state(r, "R2", "C1"), "empty");
  assert.equal(state(r, "R2", "C2"), "na");
  assert.deepEqual(r.problems, []);
  const noField = computeGrid({ ...spec, checked_field: undefined }, "g", rows, cols, fill);
  assert.equal(state(noField, "R1", "C2"), "checked", "確かめた欄を宣言しなければ、中身があれば確かめたと数える");
});

test("升（G4-1）: 軸の外を指す項目と、中身のある「当てはまらない」升は、空いた升でなくデータの食い違いとして挙げる", () => {
  const fill = { F1: { at: "R9", by: "C1", v: "yes" }, F2: { at: "R1", by: "C1", v: "yes" } } as never;
  const r = computeGrid({ ...spec, na: { "R1×C1": "x", "R7×C1": "y" } }, "g", rows, cols, fill);
  assert.deepEqual(r.problems, ["F1: R9×C1", "na R1×C1: F2", "na R7×C1"]);
  assert.equal(state(r, "R1", "C1"), "na", "宣言は残し、食い違いは別に挙げる");
});

test("升（G4-2）: 複数の升に当たる項目は並びで書け、どの升にも置く。並びの中の軸の外の値は、その値だけ食い違いに挙げる", () => {
  const fill = { F1: { at: ["R1", "R2"], by: "C1", v: "yes" }, F2: { at: "R1", by: ["C2", "C9"], v: "no" } } as never;
  const r = computeGrid(spec, "g", rows, cols, fill);
  assert.deepEqual([cell(r, "R1", "C1").items, cell(r, "R2", "C1").items], [["F1"], ["F1"]]);
  assert.deepEqual(cell(r, "R1", "C2").items, ["F2"]);
  assert.deepEqual(r.problems, ["F2: R1×C9"]);
});

test("升（G4-2）: 開いている候補だけを、指した升に置く。この升を指さない候補は飛ばし、升を持たない候補は「置いていない」に数え、軸の外は食い違い", () => {
  const cspec: GridSpec = { ...spec, candidates: "k", cell_field: "cell", open_field: "state", open: ["candidate"] };
  const cands = {
    K1: { cell: "g:R2×C1", state: "candidate" },
    K2: { cell: "g:R2×C1", state: "promoted" },
    K3: { cell: "other:R1×C1", state: "candidate" },
    K4: { state: "candidate" },
    K5: { cell: "g:R1×C7", state: "candidate" },
  } as never;
  const r = computeGrid(cspec, "g", rows, cols, {} as never, cands);
  assert.deepEqual(cell(r, "R2", "C1").candidates, ["K1"], "閉じた候補（promoted）は置かない");
  assert.deepEqual(r.unplaced, ["K4"]);
  assert.deepEqual(r.problems, ["K5: g:R1×C7"]);
  assert.equal(state(r, "R2", "C1"), "empty", "候補が待っていても、中身が無ければ空いた升のまま");
});

test("升（G4-1）: 入口は本物のデータを読み、升の中身の数は手筋の (強制点, 機構) の組の数と同じ。名指しの誤りは 2、食い違いは 1", () => {
  const bin = join(import.meta.dirname, "..", "bin", "ratchet-grid.ts");
  const repo = join(import.meta.dirname, "..", "..", "..");
  const r = spawnSync(process.execPath, [bin, "--repo", repo, "--json"], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout) as Record<string, { cells: { state: string; items: string[] }[]; problems: string[] }>;
  const pat = JSON.parse(readFileSync(join(repo, "plugins", "vicara", "data", "patterns.json"), "utf-8")) as Record<string, { point: string; mechanism: string }>;
  //   A second way of counting: the distinct pairs in patterns.json, read here without the grid ／ 2 通り目の数え方: 升を通さず、ここで patterns.json の組を数える
  const pairs = new Set(Object.entries(pat).filter(([k]) => !k.startsWith("_")).map(([, v]) => `${v.point}×${v.mechanism}`));
  const filled = out.agent.cells.filter((c) => c.items.length > 0).length;
  assert.equal(filled, pairs.size);
  assert.deepEqual(out.agent.problems, []);
  assert.equal(spawnSync(process.execPath, [bin, "--repo", repo, "--grid", "no-such"], { encoding: "utf-8" }).status, 2);
  const dir = mkdtempSync(join(tmpdir(), "grid-"));
  const put = (f: string, v: unknown) => writeFileSync(join(dir, f), JSON.stringify(v));
  try {
    put("kinds.json", { r: { file: "r.json" }, c: { file: "c.json" }, f: { file: "f.json" }, k: { file: "k.json" } });
    put("grids.json", { g: { ...spec, candidates: "k" } });
    put("r.json", { R1: {} });
    put("c.json", { C1: {} });
    put("f.json", { F1: { at: "R1", by: "C1" } });
    put("k.json", { K1: { cell: "g:R1×C1" } });
    assert.equal(spawnSync(process.execPath, [bin, "--data", dir], { encoding: "utf-8" }).status, 0, "食い違いが無ければ 0");
    put("k.json", { K1: { cell: "nosuch:R1×C1" } });
    assert.equal(spawnSync(process.execPath, [bin, "--data", dir], { encoding: "utf-8" }).status, 1, "宣言に無い升を指す候補（G4-2）");
    put("k.json", {});
    put("f.json", { F1: { at: "R9", by: "C1" } });
    assert.equal(spawnSync(process.execPath, [bin, "--data", dir], { encoding: "utf-8" }).status, 1, "軸の外を指す項目");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("升（G4-2）: 候補の出どころ（source）は、約束カードの出どころの語か判定の記録（judgement）。昇格したときにカードへそのまま移せる", () => {
  const repo = join(import.meta.dirname, "..", "..", "..");
  const cands = JSON.parse(readFileSync(join(repo, "plugins", "vicara", "data", "candidates.json"), "utf-8")) as Record<string, { source?: string }>;
  const allowed = new Set<string>([...SOURCES, "judgement"]);
  allowed.delete("unrecorded");
  const bad = Object.entries(cands).filter(([k, v]) => !k.startsWith("_") && v.source !== undefined && !allowed.has(v.source));
  assert.deepEqual(bad.map(([k, v]) => `${k}: ${v.source}`), []);
});

test("升の表（G3-2）: 行の ID はいちばん長いものに揃え、印は列の頭の下に並ぶ（CardDemo の interest で列がずれた）", () => {
  const lines = gridLines(["calc", "interest"], ["rule", "edge"], (r, c) => (r === "interest" && c === "edge" ? "・" : "●"));
  assert.deepEqual(lines, ["         rule edge", "calc     ●    ●   ", "interest ●    ・   "]);
  const col = lines[0].indexOf("edge");
  assert.ok(lines.slice(1).every((l) => [...l][col] !== " "), "どの行も、edge の列の頭に印がある");
});
