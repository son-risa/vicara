// usage_report.mts — what is left of the week's usage, how much a day may use, and each conversation's share. It only reads
// usage_report.mts —— 週の使用量の残りと、1 日に使える量と、会話ごとの割合を出す。読むだけ
//
//   node plugins/vicara/scripts/usage_report.mts            one line / 1 行
//   node … usage_report.mts --table                         the line and a table of conversations / 1 行と、会話の表
//   node … usage_report.mts --json                          every conversation, for other tools / 全部の会話（ほかの道具のため）
//
//   Exit codes / 終了値: 0 shown／1 no usage of this window yet / この枠の使用率がまだ無い／2 unknown option / 知らない旗
//   It reads what the status line (packages/core/bin/usage-line.ts) keeps: <state>/usage/latest.json and rate-<date>.jsonl. It writes nothing,
//   stops nothing, and calls no model.
//   読むのは status line（packages/core/bin/usage-line.ts）が残す <状態の置き場>/usage/latest.json と rate-<日付>.jsonl。何も書かず、
//   何も止めず、モデルも呼ばない。
//
//   What the numbers are / 数の意味
//   - A share is this conversation's part of what the conversations on this machine spent (session_cost_usd, list prices; subagents are in their
//     parent's). Use on another machine or on claude.ai moves the week's percentage but is in no share.
//     割合は、この機械の会話が使った額（session_cost_usd。定価。係の分は親の会話に入る）のうちの、その会話の分。ほかの機械や claude.ai で
//     使った分は、週の % には入るが、どの割合にも出ない。
//   - The percentage comes as a whole number, so "today" can be off by about 1 point / % は整数で来るので、「今日」は 1 ポイントほどずれうる。
//   - After a free reset inside a window, the week's percentage counts from the reset, and the spending of the week from the window's start /
//     枠の途中で無料リセットを使うと、週の % はリセットから、今週の額と割合は枠の始めから数える。
//   - A day starts at midnight of this machine's time zone / 1 日の始まりは、この機械の時間帯の 0 時。
//   - A conversation is shown by the newest name in its rows; with none, by the first 8 characters of its id /
//     会話の名は、その会話の行に在るいちばん新しい名。無ければ番号の頭 8 字。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { msg } from "../../../packages/core/src/messages.ts";
import { isEntry } from "../hooks/lib/gate.mts";
import { readLatest, usageDir, type Latest } from "./usage_plan.mts";

const HOUR = 3600_000, DAY = 24 * HOUR, WEEK = 7 * DAY, BASE_AGE = 12 * HOUR;
export type Row = { t: number; session: string; name: string | null; cost: number; seven: number | null; resets: number | null };
export type Spent = { session: string; name: string; week: number; today: number; weekShare: number; todayShare: number };
export type Report = { seven: number; left: number; hoursLeft: number; perDay: number; today: number | null; asOf: string; sessions: Spent[] };

/** The rows of the rate files, oldest first; a broken line is skipped / rate の file の行を古い順に。壊れた行は飛ばす */
export function readRates(dir: string): Row[] {
  const out: Row[] = [];
  for (const f of readdirSync(dir).filter((n) => /^rate-\d{4}-\d{2}-\d{2}\.jsonl$/u.test(n)))
    for (const l of readFileSync(join(dir, f), "utf8").split("\n")) {
      let o: any = null;
      try { o = JSON.parse(l); } catch { continue; }
      const t = Date.parse(o?.t);
      if (!(t > 0) || typeof o.session !== "string" || typeof o.session_cost_usd !== "number") continue;
      out.push({ t, session: o.session, name: typeof o.name === "string" && o.name ? o.name : null, cost: o.session_cost_usd,
        seven: typeof o.seven === "number" ? o.seven : null, resets: typeof o.seven_resets === "number" ? o.seven_resets : null });
    }
  return out.sort((a, b) => a.t - b.t);
}

/** The report at `now`. dayStart is the midnight that began today / `now` のときの数。dayStart は今日の始まりの 0 時 */
export function report(rows: Row[], v: Latest, now: number, dayStart: number): Report {
  const end = v.resets * 1000, weekStart = end - WEEK;
  const last = new Map<string, number>(), names = new Map<string, string>(), week = new Map<string, number>(), today = new Map<string, number>();
  let before: number | null = null;   // the percentage when today began / 今日が始まったときの %
  for (const r of rows) {
    if (r.t > now) continue;
    if (r.name) names.set(r.session, r.name);
    //   A resumed conversation can show an older, lower cost again (seen 2026-12-06: $1016 to $173, with nothing spent in between), so a
    //   cost that went down only moves the base. What a count started again from 0 had spent by its first row is lost, which is small /
    //   再開した会話は、前の低い額をもう一度出すことがある（2026-12-06 に $1016 から $173。間に何も使っていない）。なので、減った額は基点を
    //   置き直すだけにする。0 から数え直した会話は、初めの行までの分だけ落ちる（小さい）
    const p = last.get(r.session) ?? 0, inc = r.cost - p;
    last.set(r.session, r.cost);
    if (inc <= 0) continue;   // an idle conversation redraws an old percentage / 止まっている会話は古い % を描き直す
    if (r.t >= weekStart) week.set(r.session, (week.get(r.session) ?? 0) + inc);
    if (r.t >= dayStart) today.set(r.session, (today.get(r.session) ?? 0) + inc);
    //   A base from long before today would count days this machine did not see as today / 今日よりずっと前の行を基点にすると、
    //   この機械が見ていない日の分まで今日と出る
    else if (r.t >= Math.max(v.from.t, dayStart - BASE_AGE) && r.resets === v.resets && r.seven !== null) before = r.seven;
  }
  const sum = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
  const W = sum(week), D = sum(today), left = 100 - v.seven, days = (end - now) / DAY;
  //   The window (or a free reset) began today: count from there / 枠（か無料リセット）が今日始まったなら、そこから数える
  const base = v.from.t >= dayStart ? v.from.seven : before;
  const sessions = [...new Set([...week.keys(), ...today.keys()])].map((s): Spent => {
    const w = week.get(s) ?? 0, d = today.get(s) ?? 0;
    return { session: s, name: names.get(s) ?? s.slice(0, 8), week: w, today: d, weekShare: W ? w / W : 0, todayShare: D ? d / D : 0 };
  });
  return {
    seven: v.seven, left, hoursLeft: (end - now) / HOUR, perDay: days < 1 ? left : left / days,
    today: base === null ? null : Math.max(0, v.seven - base), asOf: new Date(v.t).toISOString(),
    sessions: sessions.sort((a, b) => b.today - a.today || b.week - a.week),
  };
}

const share = (x: number): string => (x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);

/** The one line: conversations with 1% or more of today by name, the rest added up as "other" /
 *  1 行。今日の 1% 以上を使った会話は名で、残りは「ほか」に足して出す */
export function line(r: Report): string {
  const parts = r.sessions.filter((s) => s.todayShare >= 0.01).map((s) => `${s.name} ${share(s.todayShare)}`);
  const rest = r.sessions.filter((s) => s.todayShare < 0.01).reduce((a, s) => a + s.todayShare, 0);
  if (rest > 0) parts.push(`${msg("usage.report_other")} ${share(rest)}`);
  const h = Math.floor(r.hoursLeft);
  return msg("usage.report_line", { seven: String(Math.round(r.seven)), left: String(Math.round(r.left)), days: String(Math.floor(h / 24)), hours: String(h % 24),
    per_day: r.perDay.toFixed(1), today: r.today === null ? "―" : `${Math.round(r.today)}%`, shares: parts.join(" · ") || "―" });
}

/** The table: a conversation with 1% or more of today or of the week has its row, the rest are one row /
 *  表。今日か今週の 1% 以上を使った会話は 1 行ずつ、残りは 1 行にまとめる */
export function table(r: Report): string {
  const big = (s: Spent): boolean => s.todayShare >= 0.01 || s.weekShare >= 0.01;
  const row = (s: Spent): string =>
    `| ${s.name.replaceAll("|", "\\|")} | ${share(s.todayShare)} | $${s.today.toFixed(1)} | ${share(s.weekShare)} | $${s.week.toFixed(1)} |`;
  const other: Spent = { session: "", name: msg("usage.report_other"), week: 0, today: 0, weekShare: 0, todayShare: 0 };
  const small = r.sessions.filter((s) => !big(s));
  for (const s of small) for (const k of ["week", "today", "weekShare", "todayShare"] as const) other[k] += s[k];
  return [msg("usage.report_head"), "|---|---|---|---|---|", ...r.sessions.filter(big).map(row), ...(small.length ? [row(other)] : [])].join("\n");
}

function main(argv: string[]): number {
  if (argv.length > 1 || (argv.length === 1 && !["--table", "--json"].includes(argv[0]))) { console.log("[--table | --json]"); return 2; }
  const now = process.env.MAYNAE_USAGE_NOW ? Date.parse(process.env.MAYNAE_USAGE_NOW) : Date.now(), dir = usageDir(), v = readLatest(dir);
  if (!v || v.resets * 1000 <= now) { console.log(msg("usage.report_none")); return 1; }
  const r = report(readRates(dir), v, now, new Date(now).setHours(0, 0, 0, 0));
  console.log(argv[0] === "--json" ? JSON.stringify(r, null, 1) : argv[0] === "--table" ? `${line(r)}\n\n${table(r)}` : line(r));
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = main(process.argv.slice(2));
