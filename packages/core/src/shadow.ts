// Stage 4: compare old and new side by side (the shadow verdict).
// 段4: 新旧を並べて比べる（影の判定）。
//
// The TS verdict part (judge.ts) redoes, **from the record's fields alone**, the per-target results that the harness (Python)
// 器（Python）が走行の記録（run-record/1）に書いた的ごとの結果を、TS の判定の部品（judge.ts）が
// wrote into the run record (run-record/1), and counts the disagreements. There is no need to run the mutation test again.
// **記録の欄だけから**やり直し、食い違いを数える。変異試験をもう一度走らせる必要は無い。
// The fields needed to redo it (landed, hit, exact) were added to the record in the first step of stage 4. Old rows without them are counted as "cannot compare".
// やり直しに要る欄（landed・hit・exact）は段4 の 1 つ目で記録に足した。欄の無い古い行は「比べられない」に数える。
import { verdict, type Verdict } from "./judge.ts";
import { msg } from "./messages.ts";

type Rec = Record<string, unknown>;

export interface Rejudge {
  key: string;
  py: string;            // The result the harness wrote ／ 器が書いた結果
  ts: Verdict | null;    // The result TS redid (null if it could not compare) ／ TS がやり直した結果（比べられなければ null）
  why?: string;          // The reason it could not compare ／ 比べられなかった理由
}

/** Redo the TS verdict from one row of the record. need is the baseline's check count (the record's base[test].checks)
 *  記録の 1 行から、TS の判定をやり直す。need は土台の検査の数（記録の base[test].checks） */
export function rejudgeRow(row: Rec, need: number | null | undefined): Rejudge {
  const key = String(row.key ?? "");
  const py = String(row.result ?? "");
  if (typeof row.landed !== "boolean" || (row.landed && typeof row.hit !== "boolean")) {
    return { key, py, ts: null, why: msg("shadow.no_landed_hit") };
  }
  // Rebuild the results table from the record: the intended red (hit), the collateral reds (collateral), the rest green, with the count from checks
  // 記録から結果の表を組み直す: 狙いの赤（hit）・巻き添えの赤（collateral）・残りは緑で、数は checks
  const results = new Map<string, boolean>();
  const expect = String(row.expect_red ?? "");
  if (row.hit) results.set(expect, false);
  for (const c of (Array.isArray(row.collateral) ? row.collateral : [])) results.set(String(c), false);
  const n = typeof row.checks === "number" ? row.checks : 0;
  for (let i = results.size; i < n; i++) results.set(`\u0000緑-${i}`, true);
  const ts = verdict({
    landed: row.landed, expectRed: expect, need,
    exact: row.exact === true,
    run: { results, rc: typeof row.rc === "number" ? row.rc : null, broke: row.broke === true },
  });
  return { key, py, ts };
}

/** Redo every row of one run record / 走行の記録 1 本の全部の行をやり直す */
export function rejudgeRecord(rec: Rec): Rejudge[] {
  const base = (rec.base ?? {}) as Record<string, { checks?: number }>;
  const rows = Array.isArray(rec.targets) ? (rec.targets as Rec[]) : [];
  return rows.map((r) => rejudgeRow(r, base[String(r.test ?? "test_contract.py")]?.checks ?? null));
}

/** Summary: number compared, agreements, disagreements (per pair of harness and TS results), number that could not be compared
 *  集計: 比べた数・一致・食い違い（器と TS の結果の組ごと）・比べられない数 */
export function summarize(all: Rejudge[]) {
  const compared = all.filter((x) => x.ts !== null);
  const mismatch = compared.filter((x) => x.ts !== x.py);
  const pairs = new Map<string, number>();
  for (const x of mismatch) pairs.set(`${x.py}→${x.ts}`, (pairs.get(`${x.py}→${x.ts}`) ?? 0) + 1);
  return { total: all.length, compared: compared.length, agree: compared.length - mismatch.length,
           mismatch: mismatch.length, pairs: Object.fromEntries(pairs), skipped: all.length - compared.length };
}
