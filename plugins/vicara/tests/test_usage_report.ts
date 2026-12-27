// test_usage_report.ts — usage_report.mts: what is left of the week, how much a day may use, and each conversation's share
// test_usage_report.ts —— usage_report.mts: 週の残りと、1 日に使える量と、会話ごとの割合
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { report, type Row } from "../scripts/usage_report.mts";
import type { Latest } from "../scripts/usage_plan.mts";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "usage_report.mts");
const HOUR = 3600_000, END = Date.parse("2027-01-09T00:00:00Z"), START = END - 168 * HOUR;
const v = (seven: number, from = { t: START, seven: 0 }): Latest => ({ t: START + 60 * HOUR, seven, resets: END / 1000, from });
/** A row h hours after the window began / 枠の始めから h 時間後の行 */
const at = (h: number, session: string, cost: number, seven: number | null = null, over: Partial<Row> = {}): Row =>
  ({ t: START + h * HOUR, session, name: null, cost, seven, resets: END / 1000, ...over });
/** The report 60 hours in, on a day that began at 48 hours / 60 時間後の数。今日の始まりは 48 時間後 */
const r60 = (rows: Row[], latest = v(30)) => report(rows, latest, START + 60 * HOUR, START + 48 * HOUR);

test("使用量の報告: 残りの %、リセットまでの時間、1 日に使える量（残り ÷ 日数。1 日を切ったら残りの全部）", () => {
  const r = r60([]);
  assert.deepEqual([r.seven, r.left, r.hoursLeft, r.perDay], [30, 70, 108, 70 / 4.5]);
  const late = report([], v(90), END - 6 * HOUR, END - 12 * HOUR);
  assert.deepEqual([late.hoursLeft, late.perDay], [6, 10]);
});

test("使用量の報告: 今日の % は、今日の前に額が増えた最後の行からの差。止まっている会話が描き直した古い % と、前の枠の行は使わない", () => {
  const day = [at(40, "A", 5, 20), at(47, "B", 3, 22), at(47.5, "A", 5, 11), at(50, "A", 9, 28)];
  assert.equal(r60(day).today, 8);
  assert.equal(r60([at(47, "A", 5, 22, { resets: END / 1000 - 1 })]).today, null, "今日の前の行が無ければ、分からない");
  assert.equal(r60([at(35, "A", 5, 20), at(50, "A", 9, 28)]).today, null, "12 時間より前の行しか無ければ、分からない");
  assert.equal(r60([at(37, "A", 5, 20), at(50, "A", 9, 28)]).today, 10);
  //   The window, or a free reset, began today / 枠か無料リセットが今日始まった
  assert.equal(r60(day, v(6, { t: START + 50 * HOUR, seven: 2 })).today, 4);
});

test("使用量の報告: 割合は、会話の額の増えた分 ÷ 全部の会話の増えた分。額が減った行は基点を置き直すだけで、枠の前の分と先の時刻の行は数えない", () => {
  const r = r60([at(-2, "A", 100), at(10, "A", 130), at(50, "A", 140), at(20, "B", 40), at(52, "B", 10), at(53, "B", 30), at(61, "B", 999)]);
  assert.deepEqual(r.sessions.map((s) => [s.session, s.week, s.today, s.weekShare, s.todayShare]),
    [["B", 60, 20, 0.6, 20 / 30], ["A", 40, 10, 0.4, 10 / 30]]);
});

/** One state folder with these rows; the tool's exit code and output / この行を置いた置き場で道具を走らせた終了値と出力 */
function run(rows: Record<string, unknown>[], args: string[], over: { now?: number; latest?: string; lang?: string } = {}): { rc: number | null; out: string } {
  const st = mkdtempSync(join(tmpdir(), "usage-report-")), usage = join(st, "usage");
  try {
    mkdirSync(usage);
    writeFileSync(join(usage, "latest.json"), over.latest ?? JSON.stringify({ t: new Date(START + 60 * HOUR).toISOString(), seven: 30, seven_resets: END / 1000,
      session: "S", from: { t: new Date(START).toISOString(), seven: 0 } }));
    //   Two files, a broken line and a file of another name / 2 つの file と、壊れた行と、別の名の file
    writeFileSync(join(usage, "rate-2027-01-03.jsonl"), rows.slice(0, 1).map((x) => JSON.stringify(x) + "\n").join("") + "{broken\nnull\n");
    writeFileSync(join(usage, "rate-2027-01-04.jsonl"), rows.slice(1).map((x) => JSON.stringify(x) + "\n").join(""));
    writeFileSync(join(usage, "changes.jsonl"), JSON.stringify({ ...rows[0], session: "not-a-rate", session_cost_usd: 9999 }) + "\n");
    const before = readdirSync(usage).map((n) => [n, readFileSync(join(usage, n), "utf8")]);
    const p = spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8", timeout: 60000,
      env: { ...process.env, TZ: "UTC", MAYNAE_STATE_DIR: st, MAYNAE_LANG: over.lang ?? "ja", MAYNAE_USAGE_NOW: new Date(over.now ?? START + 60 * HOUR).toISOString() } });
    assert.deepEqual(readdirSync(usage).map((n) => [n, readFileSync(join(usage, n), "utf8")]), before, "読むだけで、何も書かない");
    return { rc: p.status, out: p.stdout + p.stderr };
  } finally { rmSync(st, { recursive: true, force: true }); }
}
const raw = (h: number, session: string, cost: number, seven: number, name?: string): Record<string, unknown> =>
  ({ t: new Date(START + h * HOUR).toISOString(), session, session_cost_usd: cost, seven, seven_resets: END / 1000, ...(name === undefined ? {} : { name }) });
//   60 hours after START is 12:00 UTC, so today began at 48 hours / START から 60 時間後は UTC の 12 時。今日の始まりは 48 時間後
const ROWS = [raw(40, "aaaaaaaa-1", 1000, 22, "old"), raw(50, "aaaaaaaa-1", 1600, 26), raw(51, "bbbbbbbb-2", 390, 29), raw(52, "cccccccc-3", 6, 30, "small"),
  raw(53, "dddddddd-4", 4, 30, "tiny"), raw(54, "aaaaaaaa-1", 1600, 26, "new|name")];

test("使用量の報告: 1 行に名を出すのは今日の 1% 以上を使った会話だけで、残りは「ほか」に足す。名はいちばん新しい物、無ければ番号の頭 8 字。何も書かない", () => {
  assert.deepEqual(run(ROWS, []), { rc: 0, out: "週 30%（残り 70%、リセットまで 4 日 12 時間）・1 日 15.6% まで・今日 8%｜今日の割合: new|name 60% · bbbbbbbb 39% · ほか 1%\n" });
  assert.equal(run(ROWS.slice(0, 4), [], { lang: "en" }).out,
    "Week 30% (70% left, resets in 4d 12h) · up to 15.6% a day · today 8% | today's shares: new 60% · bbbbbbbb 39% · other <1%\n".replace("new", "old"));
  assert.match(run(ROWS.slice(0, 1), []).out, /今日の割合: ―\n$/u);
});

test("使用量の報告: --table は今日か今週の 1% 以上の会話を 1 行ずつと「ほか」、--json は全部の会話。知らない旗は 2、使用率が無いか枠が終わっていれば 1", () => {
  const t = run(ROWS, ["--table"]).out.split("\n");
  assert.deepEqual(t.slice(1, 8), ["", "| 会話 | 今日の割合 | 今日の額 | 今週の割合 | 今週の額 |", "|---|---|---|---|---|",
    "| new\\|name | 60% | $600.0 | 80% | $1600.0 |", "| bbbbbbbb | 39% | $390.0 | 20% | $390.0 |", "| ほか | 1% | $10.0 | <1% | $10.0 |", ""]);
  assert.match(run([ROWS[0], ROWS[2]], ["--table"]).out, /\| old \| 0% \| \$0\.0 \| 72% \| \$1000\.0 \|/u, "今日は使っていなくても、今週の 1% 以上なら 1 行");
  assert.deepEqual(JSON.parse(run(ROWS, ["--json"]).out).sessions.map((s: { name: string }) => s.name), ["new|name", "bbbbbbbb", "small", "tiny"]);
  assert.equal(run(ROWS, ["--tabel"]).rc, 2);
  assert.deepEqual([run(ROWS, [], { latest: "{x" }).rc, run(ROWS, [], { now: END }).rc], [1, 1]);
});
