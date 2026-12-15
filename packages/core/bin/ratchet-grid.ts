// The grid entry point (G4-1, 2026-10-10; candidates on cells G4-2). Read-only.
// 升の入口（G4-1、2026-10-10。升に置いた候補は G4-2）。読むだけ。
//
//   node packages/core/bin/ratchet-grid.ts [--repo <path>] [--data <dir>] [--grid <name>] [--json]
//
// Reads <data>/grids.json and, for each declared grid (or the one named), the tables it names through kinds.json, and prints the
// grid, its empty cells with the candidates waiting there, and how many cells hold unchecked items. Exit code 0 (it shows places;
// a person decides what to add), 1 when the data contradicts itself (an item or a candidate pointing outside the axes or at a grid
// that is not declared, or a "does not apply" cell that has items), 2 for a usage error.
// <data>/grids.json と、宣言された升ごとに（または名指した 1 つ）kinds.json で引いた表を読み、升と、空いた升とそこで待つ候補と、
// 確かめていない中身の数を出す。終了値 0（場所を示すだけ。何を足すかは人が決める）。データが食い違えば 1（軸の外や宣言に無い升を指す
// 項目・候補、中身のある「当てはまらない」升）。使い方の誤りは 2。
import { join, resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { computeGrid, gridLines, ids, type Cell, type GridSpec } from "../src/grid.ts";
import { msg } from "../src/messages.ts";

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const repo = resolve(opt("--repo", "."));
const data = resolve(repo, opt("--data", join("plugins", "vicara", "data")));
const only = opt("--grid", "");
const json = args.includes("--json");

const read = (f: string) => JSON.parse(readFileSync(join(data, f), "utf-8"));
if (!existsSync(join(data, "grids.json"))) {
  console.error(msg("grid.no_grids", { data }));
  process.exit(2);
}
const grids = read("grids.json") as Record<string, GridSpec>;
const kinds = read("kinds.json") as Record<string, { file: string }>;
const declared = ids(grids as never);
const names = declared.filter((n) => !only || n === only);
if (names.length === 0) {
  console.error(msg("grid.unknown", { name: only, known: declared.join(", ") }));
  process.exit(2);
}

const MARK: Record<Cell["state"], string> = { checked: "●", unchecked: "○", empty: "・", na: "－" };
const out: Record<string, { cells: Cell[]; unplaced: string[]; problems: string[] }> = {};
let bad = 0;
const candKinds = new Map<string, string>();
for (const name of names) {
  const g = grids[name];
  const table = (kind: string) => {
    if (!kinds[kind]) { console.error(msg("grid.unknown_kind", { grid: name, kind })); process.exit(2); }
    return read(kinds[kind].file);
  };
  const rows = table(g.rows), cols = table(g.cols), fill = table(g.fill);
  if (g.candidates) candKinds.set(g.candidates, g.cell_field ?? "cell");
  const r = computeGrid(g, name, rows, cols, fill, g.candidates ? table(g.candidates) : {});
  out[name] = r;
  bad += r.problems.length;
  if (json) continue;
  console.log(msg("grid.head", { name, label: g.label }));
  const cs = ids(cols);
  for (const line of gridLines(ids(rows), cs, (row, c) => MARK[r.cells.find((x) => x.row === row && x.col === c)!.state])) console.log(line);
  const name_ = (t: Record<string, Record<string, unknown>>, id: string) => String(t[id]?.name ?? id);
  const at = (c: Cell) => `${c.row} ${name_(rows, c.row)} × ${c.col} ${name_(cols, c.col)}`;
  const empty = r.cells.filter((c) => c.state === "empty");
  console.log(msg("grid.count", {
    all: r.cells.length, checked: r.cells.filter((c) => c.state === "checked").length,
    unchecked: r.cells.filter((c) => c.state === "unchecked").length,
    empty: empty.length, na: r.cells.filter((c) => c.state === "na").length,
  }));
  //   Filled cells show how many of their items were checked; empty cells show the candidates waiting there
  //   中身のある升は「確かめた数／中身の数」を、空いた升はそこで待つ候補を添える
  for (const c of r.cells.filter((x) => x.state === "checked" || x.state === "unchecked"))
    console.log(`  ${MARK[c.state]} ${at(c)}  ${msg("grid.checked_of", { checked: c.checked.length, items: c.items.length })} (${c.items.join(", ")})`);
  for (const c of empty)
    console.log(`  ・ ${at(c)}${c.candidates.length ? "  " + msg("grid.waiting", { ids: c.candidates.join(", ") }) : ""}`);
  if (g.candidates) console.log(msg("grid.unplaced", { n: r.unplaced.length }));
  for (const p of r.problems) console.log(msg("grid.problem", { problem: p }));
}
//   A candidate naming a grid that is not declared would be skipped by every grid: report it here
//   宣言に無い升を指す候補は、どの升からも飛ばされる。ここで挙げる
if (!only) for (const [kind, field] of candKinds) {
  const t = read(kinds[kind].file) as Record<string, Record<string, unknown>>;
  for (const id of ids(t)) {
    const g = String(t[id][field] ?? "").split(":")[0];
    if (g && !declared.includes(g)) {
      bad++;
      if (!json) console.log(msg("grid.problem", { problem: `${id}: ${String(t[id][field])}` }));
    }
  }
}
if (json) console.log(JSON.stringify(out, null, 1));
process.exit(bad > 0 ? 1 : 0);
