// usage-note — **when the 7-day usage will run out before its reset at the pace so far, say so once in each conversation.**
// usage-note —— **今までのペースだと 7 日枠がリセットの前に尽きる見込みのとき、会話ごとに 1 回だけ知らせる。**
//
//   Why. (2026-12-26) The week ran to 100% twice in December, and each time it was noticed only when little was left.
//   なぜ。（2026-12-26）12 月は週の枠が 2 回 100% まで行き、気づいたのは残りが少なくなってからだった。
//
//   UserPromptSubmit
//       Reads <state>/usage/latest.json, which the status line (packages/core/bin/usage-line.ts) keeps with the pace worked out.
//       projected over 100: one note per conversation. projected over 130: the first conversation to get here is also asked to send one
//       notification to the person's phone (a hook cannot send it; the PushNotification tool can). When the reset is a day or more away and
//       <state>/usage/free-resets says some are in hand ("2 2027-03-09T07:59:00Z"), the note adds the plan of pressing one at 95%.
//       Told marks are empty files under <state>/usage/told/<window and starting point>/: a new window or a free reset starts over.
//       status line（packages/core/bin/usage-line.ts）がペースを添えて置く <状態の置き場>/usage/latest.json を読む。
//       見込みが 100% を越えたら会話ごとに 1 回知らせる。130% を越えたら、最初に来た会話にだけ、人の電話への知らせも 1 回頼む
//       （フックからは送れず、PushNotification の道具なら送れる）。リセットまで 1 日以上あり、<状態の置き場>/usage/free-resets に
//       残りが在れば（「2 2027-03-09T07:59:00Z」）、95% で無料リセットを押す案を添える。
//       知らせた印は <状態の置き場>/usage/told/<枠と起点>/ の空の file。次の枠か無料リセットの後は、数え直す。
//
//       It also shows <state>/usage/plan.json, the stage the owner's table gives (scripts/usage_plan.mts writes it), once per conversation and
//       plan, and adds a `told` row to usage/changes.jsonl. A conversation shown a stage of 1 or more that left no `changed` or `none` row is
//       asked once more. A plan of another window or starting point is not used.
//       <状態の置き場>/usage/plan.json（scripts/usage_plan.mts が、オーナーの決めた表で出した段）も、plan ごとに会話へ 1 回見せ、
//       usage/changes.jsonl に `told` の行を足す。段 1 以上を見せたのに `changed` も `none` も無い会話には、もう 1 回だけ頼む。
//       別の枠・別の起点の plan は使わない。
//
//   It never stops anything: whatever cannot be read or written means no note. A `claude -p` run gets none (nobody reads its replies).
//   何も止めない: 読めない・書けないときは知らせないだけ。`claude -p` の走行には出さない（返事を読む人がいない）。
//   Not bound: whether the conversation passes the note on; a value older than 6 hours is not used, so the first message after a night is silent.
//   縛れていないもの: 会話が知らせを人に伝えたか。6 時間より古い値は使わないので、夜の後の最初の発言では黙る。
//
// 発見者: 利用者 —— 2026-12-26、このままでは足りなくなることを早く知りたいと頼んだ
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isEntry, recorder, run, safeKey, stateDir, text, type Payload } from "./lib/gate.mts";

const HOOK = "usage-note";
const HOUR = 3600_000;

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed (declared like every gate; the contract test drives it) / 判定して通した（どの門とも同じく宣言する。契約試験が払い出す）
] as const;
export const RULES = [
  "usage_pace",        // told this conversation / この会話に知らせた
  "usage_pace_phone",  // also asked this conversation to notify the phone / 電話への知らせも、この会話に頼んだ
  "usage_plan",        // showed the stage and the allocation / 段と割り当てを見せた
  "usage_plan_ask",    // asked again for the row of what changed / 変えたことの行を、もう 1 回頼んだ
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Creates the mark; true only for the one that made it / 印を作る。作った 1 つだけが true */
function claim(folder: string, name: string): boolean {
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), "", { flag: "wx" });
    return true;
  } catch { return false; }
}

/** Free resets in hand and not expired: "<count> [<ISO expiry>]" / 手元に残り、期限の切れていない無料リセットの数 */
export function freeResets(raw: string, now: number): number {
  const [n, until] = raw.trim().split(/\s+/);
  const count = Number(n);
  if (!Number.isInteger(count) || count <= 0) return 0;
  return until && !(Date.parse(until) > now) ? 0 : count;
}

/** The note for this conversation, or null / この会話への知らせ。無ければ null */
export function usageNotice(d: Payload, now: number, dir = join(stateDir(), "usage")): { rule: "usage_pace" | "usage_pace_phone"; note: string; projected: number } | null {
  let v: Record<string, unknown>;
  try { v = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")) as Record<string, unknown>; } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const seven = num(v.seven), resets = num(v.seven_resets), projected = num(v.projected), t = Date.parse(String(v.t));
  if (seven === null || resets === null || projected === null || projected <= 100) return null;
  const left = resets * 1000 - now;
  if (left <= 0 || !(now - t < 6 * HOUR)) return null;
  const from = v.from && typeof v.from === "object" ? Date.parse(String((v.from as Record<string, unknown>).t)) : NaN;
  const told = join(dir, "told", `${resets}-${Number.isFinite(from) ? from : 0}`);
  const phone = projected > 130 && claim(told, "phone");
  const first = claim(told, "s-" + safeKey(typeof d.session_id === "string" ? d.session_id : "-"));
  if (!phone && !first) return null;
  const vals = { seven: Math.round(seven), projected, days: (left / (24 * HOUR)).toFixed(1) };
  let note = text("usage-note.pace", vals);
  if (left >= 24 * HOUR) {
    let raw = "";
    try { raw = readFileSync(join(dir, "free-resets"), "utf8"); } catch { /* none noted / 書いていない */ }
    const free = freeResets(raw, now);
    if (free > 0) note += "\n" + text("usage-note.free_reset", { free });
  }
  if (phone) note += "\n" + text("usage-note.phone", vals);
  return { rule: phone ? "usage_pace_phone" : "usage_pace", note, projected };
}

/** The stage and the allocation for this conversation, or the one reminder, or null / この会話へ見せる段と割り当て、か 1 回だけの促し。無ければ null */
export function planNotice(d: Payload, now: number, dir = join(stateDir(), "usage")): { rule: "usage_plan" | "usage_plan_ask"; note: string; projected: number | null } | null {
  let p: Record<string, any>, v: Record<string, any>;
  try { p = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")); v = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")); } catch { return null; }
  if (!p || !v || !(p.resets * 1000 > now) || p.resets !== v.seven_resets || Date.parse(p.from) !== Date.parse(v.from?.t)) return null;
  const { stage, before } = p, made = Date.parse(p.t);
  if (![0, 1, 2, 3].includes(stage) || !Number.isFinite(made) || (stage === 0 && !(before > 0))) return null;
  const session = typeof d.session_id === "string" ? d.session_id : "-";
  const told = join(dir, "told", `plan-${made}`), mark = safeKey(session), log = join(dir, "changes.jsonl");
  const tool = `node ${join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "usage_plan.mts")}`;
  const projected = num(p.projected);
  if (claim(told, "s-" + mark)) {
    try { appendFileSync(log, JSON.stringify({ t: new Date(now).toISOString(), session, plan: p.t, stage, kind: "told" }) + "\n"); } catch { /* the note still goes out / 知らせは出す */ }
    if (stage === 0) return { rule: "usage_plan", note: text("usage-note.plan_over", { before }), projected };
    const alloc = Object.entries((p.alloc ?? {}) as Record<string, { share: number; first: string[]; stop: string[] }>)
      .map(([name, a]) => text("usage-note.plan_share", { name, share: a.share, first: a.first.join("・") || "–", stop: a.stop.join("・") || "–" })).join("\n");
    const steps = [1, 2, 3].filter((n) => n <= stage).map((n) => text(`usage-note.plan_stage_${n}`)).join("\n");
    return { rule: "usage_plan", projected, note: text("usage-note.plan", { stage, seven: Math.round(p.seven), projected: projected ?? "–", hours: p.hours_left, steps, alloc, tool, session }) };
  }
  if (stage === 0 || !existsSync(log)) return null;
  const answered = readFileSync(log, "utf8").split("\n").some((l) => {
    try { const r = JSON.parse(l); return r.session === session && r.plan === p.t && (r.kind === "changed" || r.kind === "none"); } catch { return false; }
  });
  return answered || !claim(told, "ask-" + mark) ? null : { rule: "usage_plan_ask", projected, note: text("usage-note.plan_ask", { stage, tool, session }) };
}

function main(d: Payload): void {
  if (d.hook_event_name !== "UserPromptSubmit") return;
  if ((process.env.CLAUDE_CODE_ENTRYPOINT ?? "").startsWith("sdk")) return;
  const now = process.env.MAYNAE_USAGE_NOW ? Date.parse(process.env.MAYNAE_USAGE_NOW) : Date.now();
  const notes: string[] = [];
  //   One that fails must not silence the other / 片方の失敗で、もう片方を黙らせない
  for (const f of [usageNotice, planNotice]) {
    let r: ReturnType<typeof usageNotice> | ReturnType<typeof planNotice>;
    try { r = f(d, now); } catch { continue; }
    if (!r) continue;
    record(d, "note", r.rule, { projected: r.projected });
    notes.push(r.note);
  }
  if (notes.length) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: notes.join("\n\n") } }) + "\n");
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
