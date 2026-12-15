// The grid of a domain and its empty cells (G4-1, 2026-10-10; D-20), and the candidates placed on its cells (G4-2; D-19).
// 分野の升と、空いた升の計算（G4-1、2026-10-10。D-20）と、升に置いた候補（G4-2。D-19）。
//
// A grid is declared per domain in data/grids.json: the kind of the rows × the kind of the columns × the kind that fills a cell
// (all keys of kinds.json). Each filling item names its row and column in two of its fields (one value, or a list when the item sits in
// several). Candidates name a cell as "<grid>:<row>×<col>". The grid shows where nothing has been placed yet and which candidates wait
// there; deciding what to add is the person's job, so this only reports places. No domain or axis name is written here.
// 升は data/grids.json に分野ごとに宣言する: 行の種類 × 列の種類 × 升を埋める種類（どれも kinds.json の鍵）。埋める項目は、自分の欄の 2 つで
// 行と列を指す（値 1 つ。複数の升に当たるなら並び）。候補は升を "<升の名>:<行>×<列>" で指す。器は「まだ何も置かれていない所」と、そこで
// 待つ候補を示すだけで、何を足すかは人が決める。分野の名前も軸の名前も、ここには書かない。

export interface GridSpec {
  label: string;
  rows: string;
  cols: string;
  fill: string;
  row_field: string;
  col_field: string;
  /** The field that says whether an item was checked, and the values that count as checked ／ 確かめたかを言う欄と、確かめたと数える値 */
  checked_field?: string;
  checked?: string[];
  /** Cells that do not apply, with the reason ("row×col": reason) ／ 当てはまらない升と理由（"行×列": 理由） */
  na?: Record<string, string>;
  /** The kind that holds candidates, the field naming their cell, and which of them are still open (G4-2)
   *  候補を持つ種類、升を指す欄、まだ開いている候補の欄と値（G4-2） */
  candidates?: string;
  cell_field?: string;
  open_field?: string;
  open?: string[];
}

export type CellState = "checked" | "unchecked" | "empty" | "na";

export interface Cell {
  row: string; col: string; state: CellState; items: string[]; checked: string[];
  /** Open candidates placed on this cell ／ この升に置いた、開いている候補 */
  candidates: string[];
  reason?: string;
}

type Table = Record<string, Record<string, unknown>>;

/** The ids of a table, without the notes (keys starting with "_") ／ 表の ID（"_" で始まる註の鍵を除く） */
export const ids = (t: Table) => Object.keys(t).filter((k) => !k.startsWith("_"));

export const cellKey = (row: string, col: string) => `${row}×${col}`;

/** The grid as text lines: a head of column ids, then one line per row, each column as wide as its id, the row ids padded to the
 *  longest (G3-2, 2026-10-11: rows were padded to 4, so a longer row id pushed its marks out of their columns)
 *  升を文字の行に: 列の ID の見出しと、行ごとの 1 行。列は ID の幅、行の ID はいちばん長いものに揃える（G3-2、2026-10-11: 行を 4 文字に
 *  揃えていたので、長い行の ID で印が列からずれた） */
export function gridLines(rowIds: string[], colIds: string[], mark: (row: string, col: string) => string): string[] {
  const w = Math.max(4, ...rowIds.map((r) => r.length));
  return [["".padEnd(w), ...colIds].join(" "), ...rowIds.map((r) => [r.padEnd(w), ...colIds.map((c) => mark(r, c).padEnd(c.length))].join(" "))];
}

//   One value, or a list when the item sits in several cells ／ 値 1 つ。複数の升に当たるなら並び
const values = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [String(v ?? "")]);

/** Every cell of the grid with its state, the open candidates not placed on any cell, and the problems in the data
 *  升ごとの状態と、どの升にも置いていない開いた候補と、データの食い違い */
export function computeGrid(spec: GridSpec, name: string, rows: Table, cols: Table, fill: Table, cands: Table = {}):
  { cells: Cell[]; unplaced: string[]; problems: string[] } {
  const problems: string[] = [];
  const rs = ids(rows), cs = ids(cols);
  const placed = new Map<string, string[]>();
  for (const id of ids(fill)) {
    const item = fill[id];
    for (const r of values(item[spec.row_field])) for (const c of values(item[spec.col_field])) {
      //   An item that points outside the axes is a data error, not an empty cell ／ 軸の外を指す項目は、空いた升でなくデータの誤り
      if (!rs.includes(r) || !cs.includes(c)) { problems.push(`${id}: ${cellKey(r, c)}`); continue; }
      const k = cellKey(r, c);
      placed.set(k, [...(placed.get(k) ?? []), id]);
    }
  }
  const na = spec.na ?? {};
  for (const k of Object.keys(na)) {
    const [r, c] = k.split("×");
    if (!rs.includes(r) || !cs.includes(c)) problems.push(`na ${k}`);
    else if (placed.has(k)) problems.push(`na ${k}: ${placed.get(k)!.join(", ")}`);
  }
  //   Candidates: only the open ones, and only those that name this grid ／ 候補: 開いているもので、この升を指すものだけ
  const field = spec.cell_field ?? "cell";
  const open = new Set(spec.open ?? []);
  const waiting = new Map<string, string[]>();
  const unplaced: string[] = [];
  for (const id of ids(cands)) {
    const cand = cands[id];
    if (spec.open_field && !open.has(String(cand[spec.open_field] ?? ""))) continue;
    const at = cand[field];
    if (at === undefined || at === "") { unplaced.push(id); continue; }
    const [g, cell] = String(at).split(":");
    if (g !== name) continue;
    const [r, c] = (cell ?? "").split("×");
    if (!rs.includes(r) || !cs.includes(c)) { problems.push(`${id}: ${String(at)}`); continue; }
    waiting.set(cellKey(r, c), [...(waiting.get(cellKey(r, c)) ?? []), id]);
  }
  const ok = new Set(spec.checked ?? []);
  const cells: Cell[] = [];
  for (const row of rs) for (const col of cs) {
    const k = cellKey(row, col);
    const items = placed.get(k) ?? [];
    const checked = spec.checked_field ? items.filter((i) => ok.has(String(fill[i][spec.checked_field!] ?? ""))) : items;
    const candidates = waiting.get(k) ?? [];
    if (k in na) cells.push({ row, col, state: "na", items, checked, candidates, reason: na[k] });
    else if (items.length === 0) cells.push({ row, col, state: "empty", items, checked, candidates });
    else cells.push({ row, col, state: checked.length > 0 ? "checked" : "unchecked", items, checked, candidates });
  }
  return { cells, unplaced, problems };
}
