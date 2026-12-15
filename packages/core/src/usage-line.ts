// The status line that records the plan's usage percentage (candidate 3 of the token inventory, 2026-10-25).
// 枠の使用率を記録する status line（トークンの棚卸しの候補 3、2026-10-25）。
//   Claude Code passes the status line command a JSON on stdin. Only this JSON carries the 5-hour and 7-day usage
//   percentages (rate_limits.*.used_percentage, 0..100; resets_at in epoch seconds) —— no hook input or CLI exposes them.
//   Claude Code は status line の台本に JSON を標準入力で渡す。5 時間枠と 7 日枠の使用率（rate_limits.*.used_percentage、
//   0〜100。resets_at は epoch 秒）が載るのはこの JSON だけで、フックの入力にも CLI にも無い。
//   Each window may be absent (before the first API response, after resets_at, or on a non-subscription login).
//   どちらの枠も欠けうる（会話の最初の応答の前・resets_at を過ぎた後・契約でないログイン）。
//   The 5-hour window stopped coming on 2026-10-31 16:22 UTC for this side's account (news on the same days: Max 20x renamed
//   Ultra, and verified Ultra accounts no longer have the 5-hour window; the 7-day window stays).
//   こちらの契約では 2026-10-31 16:22 UTC から 5 時間枠が来ない（同じころの報道: Max 20x が Ultra に改名され、確認済みの Ultra の契約は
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
    session_cost_usd: cost,
  };
}

/** Write at most one row per session per minute: the key of the minute / 1 つの会話で 1 分に 1 行まで。その分の鍵 */
export function minuteKey(session: unknown, now: Date): string {
  return `${typeof session === "string" ? session : "-"}@${now.toISOString().slice(0, 16)}`;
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
