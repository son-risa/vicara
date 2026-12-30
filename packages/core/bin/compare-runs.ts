// Stage 4 part 2: line up the current harness's run records and the new core's run records by target key and compare them (generic runner stage 4, 2026-10-02).
// 段4 その2: 今の器の走行の記録と、新しい芯の走行の記録を、的の鍵で並べて比べる（汎用の走らせ役 段4、2026-10-02）。
//
//                                                          Compare, and print the differences
//   node packages/core/bin/compare-runs.ts                 比べて、食い違いを出す
//                                                          Pick targets to compare (from targets that have a current-harness record, spread across runner and result word).
//                                                          Print the ledger indices separated by spaces (can be passed straight to req-tools' run-mutation.ts)
//   node packages/core/bin/compare-runs.ts --select 30     比べる的を選ぶ（今の器の記録がある的から、走らせ役・結果の語ごとに散らす）。
//                                                          台帳の番号を空白で区切って出す（req-tools の run-mutation.ts にそのまま渡せる）
//
// The location is the same as the current harness's: runs/ under MAYNAE_STATE_DIR (or, if unset, ratchet under XDG_STATE_HOME or ~/.local/state).
// 置き場は今の器と同じ（MAYNAE_STATE_DIR、無ければ XDG_STATE_HOME か ~/.local/state の下の ratchet）の runs/。
// The current harness's records are the modes other than generic (k, narrowed, full, only_keys); the new core's records are generic. For each key, the newest row is used.
// 今の器の記録は generic 以外の mode（k・narrowed・full・only_keys）、新しい芯の記録は generic。鍵ごとに、いちばん新しい行を使う。
// **Where they may differ** (the new side is taken as correct; see the comments in runner.ts and target.ts of req-tools):
// **分かれてよい所**（新しい側を正とする。req-tools の runner.ts・target.ts の註）:
//   - the current harness's not_red versus the new core's unjudged (the targeted check is not in the output, or was skipped)
//   - 今の器の not_red と、新しい芯の unjudged（狙った検査が出力に無い・skip）
//   - rows where either side died (did not run to completion) are not compared on result (nor on hit; stage 4 part 1 review)
//   - どちらかが died（走り切らなかった）行は、結果を比べない（hit も比べない。段4 その1 の査読）
//   - the new core's rows that were not applied (stopped by the --baseline baseline; landed is null in the record) are counted separately as "not applied" and not counted as differences (#75 review)
//   - 新しい芯の当てていない行（--baseline の土台で止めた。記録の landed が null）は「当てていない」として別に数え、食い違いに入れない（#75 の査読）
import { msg } from "../src/messages.ts";
import { readFileSync, readdirSync, statSync, existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { part } from "../src/mutation-parts.ts";

type Row = { key: string; result: string; file: string; test: string; at: number; head: string | null; notApplied?: boolean };

export function newestByKey(records: { mtime: number; rec: Record<string, unknown> }[]): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const { mtime, rec } of records.sort((a, b) => a.mtime - b.mtime)) {
    for (const t of (Array.isArray(rec.targets) ? rec.targets : []) as Record<string, unknown>[]) {
      if (typeof t.key !== "string" || !t.key) continue;
      out.set(t.key, { key: t.key, result: String(t.result), file: String(t.file), test: String(t.test), at: mtime,
        head: typeof rec.head === "string" ? rec.head : null, ...(t.landed === null ? { notApplied: true } : {}) });
    }
  }
  return out;
}

export type Verdict = "same" | "allowed" | "uncomparable" | "differ" | "not_applied";

/** Compare one key. / 鍵 1 つの比べ */
export function compareOne(py: string, ts: string): Verdict {
  if (py === "died" || ts === "died") return "uncomparable";
  if (py === ts) return "same";
  if (py === "not_red" && ts === "unjudged") return "allowed";
  return "differ";
}

export function compare(py: Map<string, Row>, ts: Map<string, Row>) {
  //   Give each row both versions (head), so a difference can be quickly classified as "only the versions differ" or not (stage 4 part 2 review)
  //   行に両方の版（head）を持たせる。食い違いが「版が違うだけか」をすぐ切り分けるため（段4 その2 の査読）
  const rows = [...ts.values()].filter((t) => py.has(t.key)).map((t) => ({ key: t.key, file: t.file, py: py.get(t.key)!.result, ts: t.result,
    v: (t.notApplied ? "not_applied" : compareOne(py.get(t.key)!.result, t.result)) as Verdict, py_head: py.get(t.key)!.head, ts_head: t.head }));
  const count = (v: Verdict) => rows.filter((r) => r.v === v).length;
  return { compared: rows.length, same: count("same"), allowed: count("allowed"), uncomparable: count("uncomparable"), differ: count("differ"),
    not_applied: count("not_applied"),
    differences: rows.filter((r) => r.v !== "same"), onlyGeneric: [...ts.keys()].filter((k) => !py.has(k)).length };
}

/** Pick targets to compare: from targets with a current-harness record, take one at a time in turn from each (runner, result) group. / 比べる的を選ぶ: 今の器の記録がある的から、(走らせ役, 結果) の組ごとに順に 1 本ずつ取る */
export function select(py: Map<string, Row>, mutations: { key?: string; expect_red: string[] }[], tests: Record<string, { runner: string }>, n: number): number[] {
  const groups = new Map<string, number[]>();
  mutations.forEach((m, i) => {
    const row = m.key ? py.get(m.key) : undefined;
    if (!row || row.result === "died") return;
    const g = `${tests[m.expect_red[0]]?.runner}|${row.result}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(i);
  });
  //   Within a group, order by the current harness's record, newest first (the newer the comparison baseline, the smaller the version drift)
  //   組の中は今の器の記録が新しい順（比べの土台が新しいほど、版のずれが小さい）
  for (const ids of groups.values()) ids.sort((a, b) => py.get(mutations[b].key!)!.at - py.get(mutations[a].key!)!.at);
  const out: number[] = [];
  const lists = [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
  for (let round = 0; out.length < n && lists.some((l) => l.length > round); round++)
    for (const l of lists) if (l.length > round && out.length < n) out.push(l[round]);
  return out.sort((a, b) => a - b);
}

function loadRecords(dir: string) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json") && statSync(join(dir, f)).isFile()).map((f) => {
    const p = join(dir, f);
    try { return { mtime: statSync(p).mtimeMs, rec: JSON.parse(readFileSync(p, "utf-8")) as Record<string, unknown> }; }
    catch { return null; }
  }).filter((x): x is { mtime: number; rec: Record<string, unknown> } => x !== null);
}

//   Compare with realpath so it works as an entry point even when launched via a symlinked path or a path containing spaces or Japanese (stage 4 part 2 review)
//   symlink 越しの道や、空白・日本語を含む道から起こしても、入口として動くように realpath で比べる（段4 その2 の査読）
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const state = process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet");
  const runs = join(state, "runs");
  //   Directly under runs/ there are also old records (files) from before the location was split by mode. Read those files too as current-harness records
  //   runs/ の直下には、置き場を mode ごとに分ける前の古い記録（file）も在る。直下の file も今の器の記録として読む
  const modes = existsSync(runs) ? readdirSync(runs).filter((m) => statSync(join(runs, m)).isDirectory()) : [];
  const py = newestByKey([...loadRecords(runs), ...modes.filter((m) => m !== "generic").flatMap((m) => loadRecords(join(runs, m)))]);
  //   The new core's records: runs/generic (stage 4) and its sub-folders per selection (switch follow-up, 2026-10-06; the idle check's
  //   only_keys records no longer push out the full and narrowed ones)
  //   新しい芯の記録: runs/generic（段4）と、選び方ごとの下の置き場（切り替えの後の直し、2026-10-06。点検の only_keys の記録が全件・絞りの記録を押し流さない）
  const gen = join(runs, "generic");
  const sels = existsSync(gen) ? readdirSync(gen).filter((m) => statSync(join(gen, m)).isDirectory()) : [];
  const ts = newestByKey([...loadRecords(gen), ...sels.flatMap((m) => loadRecords(join(gen, m)))]);
  const i = process.argv.indexOf("--select");
  if (i >= 0) {
    const n = Number(process.argv[i + 1]);
    if (!Number.isInteger(n) || n <= 0) {
      console.error(msg("compare.need_count"));
      process.exit(2);
    }
    const decl = part("runner").loadLedger(resolve("."), part("target").ledgerDirIn(resolve(".")));
    console.log(select(py, decl.mutations, decl.tests, n).join(" "));
  } else {
    console.log(JSON.stringify(compare(py, ts), null, 1));
  }
}
