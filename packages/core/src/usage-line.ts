// The status line that records the plan's usage percentage (candidate 3 of the token inventory, 2026-10-25).
// 枠の使用率を記録する status line（トークンの棚卸しの候補 3、2026-10-25）。
//   Claude Code passes the status line command a JSON on stdin. Only this JSON carries the 5-hour and 7-day usage
//   percentages (rate_limits.*.used_percentage, 0..100; resets_at in epoch seconds) —— no hook input or CLI exposes them.
//   Claude Code は status line の台本に JSON を標準入力で渡す。5 時間枠と 7 日枠の使用率（rate_limits.*.used_percentage、
//   0〜100。resets_at は epoch 秒）が載るのはこの JSON だけで、フックの入力にも CLI にも無い。
//   Each window may be absent (before the first API response, after resets_at, or on a non-subscription login).
//   どちらの枠も欠けうる（会話の最初の応答の前・resets_at を過ぎた後・契約でないログイン）。
//   The 5-hour window stopped coming on 2026-10-31 16:22 UTC for this side's account (news on the same days: a plan was renamed,
//   and accounts on the renamed plan no longer have the 5-hour window; the 7-day window stays).
//   こちらの契約では 2026-10-31 16:22 UTC から 5 時間枠が来ない（同じころの報道: ある契約の名が改められ、その契約では
//   5 時間枠が無くなった。7 日枠は残る）。

import { type Lang, lang, msg } from "./messages.ts";

export interface Window { pct: number; resets: number | null }
export interface Usage { five: Window | null; seven: Window | null }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function window(v: unknown): Window | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const pct = num(o.used_percentage);
  //   Outside 0..100 is not a percentage: treat it as absent / 0〜100 の外は % でない: 欠けとみなす
  return pct === null || pct < 0 || pct > 100 ? null : { pct, resets: num(o.resets_at) };
}

/** The two windows from the status line input; null where absent or malformed / status line の入力から 2 つの枠。欠け・形違いは null */
export function usageOf(input: unknown): Usage {
  const rl = input && typeof input === "object" ? (input as Record<string, unknown>).rate_limits : null;
  const o = rl && typeof rl === "object" ? (rl as Record<string, unknown>) : {};
  return { five: window(o.five_hour), seven: window(o.seven_day) };
}

const pctText = (w: Window | null) => (w ? `${Math.round(w.pct)}%` : "―");

/** The one line shown at the bottom of the screen, in the chosen language. The 5-hour window is shown only when the input carries it
 *  (verified Ultra accounts have had no 5-hour window since 2026-10-31; plans that still have one keep seeing it) /
 *  画面の下に出す 1 行（選んだ言語で）。5 時間枠は入力に載ったときだけ出す（確認済みの Ultra の契約は 2026-10-31 から 5 時間枠が無い。
 *  まだ在る契約では今までどおり出る） */
export function label(u: Usage, l: Lang = lang()): string {
  return msg("usage.label", { seven: pctText(u.seven) }, l) + (u.five ? msg("usage.label_five", { five: pctText(u.five) }, l) : "");
}

/** The conversation's name on one line of at most 40 characters, or null. Control characters would break the screen that shows it /
 *  会話の名を 1 行・40 字までに。無ければ null。制御文字は、名を出す画面を壊す */
function nameOf(v: unknown): string | null {
  return typeof v === "string" ? [...v.replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, 40).join("") || null : null;
}

/** The ledger row, or null when neither window is present (nothing to learn from) / 台帳の 1 行。どちらの枠も無ければ null（学ぶものが無い） */
export function row(input: unknown, u: Usage, now: Date, host: string): Record<string, unknown> | null {
  const none = !u.five && !u.seven;
  if (none) return null;
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const model = o.model && typeof o.model === "object" ? (o.model as Record<string, unknown>).id : undefined;
  const cost = o.cost && typeof o.cost === "object" ? num((o.cost as Record<string, unknown>).total_cost_usd) : null;
  return {
    t: now.toISOString(), host, session: typeof o.session_id === "string" ? o.session_id : null,
    model: typeof model === "string" ? model : null,
    five: u.five?.pct ?? null, five_resets: u.five?.resets ?? null,
    seven: u.seven?.pct ?? null, seven_resets: u.seven?.resets ?? null,
    session_cost_usd: cost, name: nameOf(o.session_name),
  };
}

/** Write at most one row per session per minute: the key of the minute / 1 つの会話で 1 分に 1 行まで。その分の鍵 */
export function minuteKey(session: unknown, now: Date): string {
  return `${typeof session === "string" ? session : "-"}@${now.toISOString().slice(0, 16)}`;
}

/** The one shared "latest" value for every session on this machine, or null when this input must not replace it.
 *  A session that is idle keeps redrawing the percentage of its last reply, so "the last one written" swings between old and new values
 *  (December 2026, one machine: 189 false falls of 5 points or more). Only a session that has spent since its last row carries a new value.
 *  この機械の全部の会話で使う「いちばん新しい値」1 つ。この入力で置き換えてはいけないときは null。
 *  止まっている会話は、最後の返事のときの % を描き直し続けるので、「最後に書かれた値」は新旧を行き来する（2026 年 12 月、1 台で、
 *  5 ポイント以上の偽の下がりが 189 回）。前の行から費用が増えた会話だけが、新しい値を持つ */
export function latest(rows: unknown[], r: Record<string, unknown>): Record<string, unknown> | null {
  const cost = num(r.session_cost_usd);
  if (r.seven === null || r.session === null || cost === null) return null;
  let last: { t: number; c: number } | null = null;
  for (const x of rows) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const t = typeof o.t === "string" ? Date.parse(o.t) : NaN;
    const c = num(o.session_cost_usd);
    if (o.session !== r.session || !Number.isFinite(t) || c === null) continue;
    if (!last || t >= last.t) last = { t, c };
  }
  if (!last || cost <= last.c) return null;
  return { t: r.t, seven: r.seven, seven_resets: r.seven_resets, session: r.session };
}

const WEEK_MS = 7 * 86400_000;
const DAY_MS = 86400_000;

/** Time from a to b, counting the part after doubleUntil twice: while "up to 2x usage" lasts the percentage already includes it, so after
 *  it ends the same work can move the percentage up to twice as fast (taken as the maximum) /
 *  a から b までの時間。doubleUntil より後は 2 倍に数える: 「最大 2 倍使える」間の % はもうそれを含んでいるので、終わった後は同じ仕事で
 *  % が最大 2 倍の速さで伸びる（最大として扱う） */
export function weighted(a: number, b: number, doubleUntil: number | null): number {
  if (b <= a) return 0;
  return b - a + (doubleUntil === null ? 0 : Math.max(0, b - Math.max(a, doubleUntil)));
}

/** The latest value with its pace: projected is the percentage at the window's reset if the pace so far goes on (null for the first day, when it
 *  swings too much); suggest_usage says since when there is a reason to look at /usage, each reason once per window.
 *  The pace is counted from the window's start, or from a fall of 5 points or more inside the window (a free reset keeps the reset time). /
 *  最新の値にペースを添える: projected は今までのペースが続いたときの、枠のリセットの時刻の %（始めの 1 日は振れが大きいので null）。
 *  suggest_usage は /usage を見る理由がいつから在るか。同じ理由は 1 つの枠に 1 回。
 *  ペースの起点は枠の始め。枠の中で 5 ポイント以上下がったらそこから（無料リセットは、リセットの時刻を変えない） */
export function withPace(cur: Record<string, unknown>, prev: unknown, doubleUntil: number | null = null): Record<string, unknown> {
  const now = Date.parse(String(cur.t)), seven = num(cur.seven), resets = num(cur.seven_resets);
  if (!Number.isFinite(now) || seven === null || resets === null) return { ...cur, projected: null, from: null, suggest_usage: {} };
  const end = resets * 1000;
  const p = prev && typeof prev === "object" ? (prev as Record<string, unknown>) : {};
  const same = p.seven_resets === resets;
  const pf = same && p.from && typeof p.from === "object" ? (p.from as Record<string, unknown>) : {};
  const pt = Date.parse(String(pf.t)), ps = num(pf.seven), before = num(p.seven);
  let from = Number.isFinite(pt) && ps !== null ? { t: pt, seven: ps } : { t: end - WEEK_MS, seven: 0 };
  if (same && before !== null && before - seven >= 5) from = { t: now, seven };
  const spent = weighted(from.t, now, doubleUntil);
  const projected = now - from.t < DAY_MS || end <= now || spent <= 0 ? null
    : Math.round(seven + (Math.max(0, seven - from.seven) * weighted(now, end, doubleUntil)) / spent);
  const told = same && p.suggest_usage && typeof p.suggest_usage === "object" ? (p.suggest_usage as Record<string, unknown>) : {};
  const suggest: Record<string, unknown> = { ...told };
  const add = (k: string, on: boolean) => { if (on && !(k in suggest)) suggest[k] = cur.t; };
  add("week_start", true);
  add("pace", projected !== null && projected > 100);
  add("over80", seven > 80);
  return { ...cur, projected, from: { t: new Date(from.t).toISOString(), seven: from.seven }, suggest_usage: suggest };
}

/** The hourly spend limit in USD: $MAYNAE_USAGE_HOURLY_USD when it is a positive number, else 10 (token inventory candidate 4) /
 *  1 時間の額の目安（ドル）: $MAYNAE_USAGE_HOURLY_USD が正の数ならそれ、無ければ 10（トークンの棚卸しの候補 4） */
export function hourlyLimit(env: Record<string, string | undefined> = process.env): number {
  const v = Number(env.MAYNAE_USAGE_HOURLY_USD);
  return env.MAYNAE_USAGE_HOURLY_USD && Number.isFinite(v) && v > 0 ? v : 10;
}

/** This session's spend over the last hour (USD), or null when it cannot be told / この会話がこの 1 時間に使った額（ドル）。分からなければ null
 *  The base is this session's latest row at or before one hour ago; if the session has no row that old, its earliest row in the hour.
 *  基点は、この会話の 1 時間前以前の最新の行。そこまで古い行が無ければ、この 1 時間の最初の行。
 *  Rows are written when the screen redraws after a reply, so a gap in the rows is a gap in the spending too (the base's cost ≒ the cost an hour ago).
 *  行は返事の後に画面を描き直すときに書かれるので、行の空きは使っていない間でもある（基点の額 ≒ 1 時間前の額）。
 *  The cost going down (a resumed session counting again from 0) is unknown, not negative / 額が減った（再開した会話が 0 から数え直した）なら負でなく分からない
 *  It errs low, never high: a young session's spend before its first row, and a restarted count, are not added / 少なく数える側に倒れる:
 *  若い会話の最初の行より前の額と、数え直した後の額は足さない */
export function hourlySpend(rows: unknown[], session: unknown, costNow: number | null, now: Date): number | null {
  if (typeof session !== "string" || costNow === null) return null;
  const hourAgo = now.getTime() - 3600_000;
  let before: { t: number; c: number } | null = null;
  let first: { t: number; c: number } | null = null;
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const t = typeof o.t === "string" ? Date.parse(o.t) : NaN;
    const c = num(o.session_cost_usd);
    if (o.session !== session || !Number.isFinite(t) || c === null || t > now.getTime()) continue;
    if (t <= hourAgo) { if (!before || t > before.t) before = { t, c }; }
    else if (!first || t < first.t) first = { t, c };
  }
  const base = before ?? first;
  if (!base || costNow < base.c) return null;
  return costNow - base.c;
}

/** The warning added to the line when the hour's spend is over the limit, else "" / 1 時間の額が目安を超えたときに行に足す知らせ。超えなければ "" */
export function hourlyNote(spend: number | null, limit: number, l: Lang = lang()): string {
  return spend !== null && spend > limit ? msg("usage.hourly_over", { usd: spend.toFixed(1), limit: String(limit) }, l) : "";
}
