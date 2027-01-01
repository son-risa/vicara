// usage-plan — **when the 7-day usage will run out before its reset, offer the free reset in hand and ask for one notice to the phone; show the stage.**
// usage-plan —— **7 日枠がリセットの前に尽きる見込みのとき、手元の無料リセットの案と、電話への 1 回の知らせを頼む。使用量の段も見せる。**
//
//   The percentage itself and "it will run out" are told by maynae's usage-note (vendor/maynae/hooks/usage-note.mts), so they are not said twice.
//   使用率そのものと「尽きる見込み」は maynae の usage-note（vendor/maynae/hooks/usage-note.mts）が知らせる。ここでは重ねて言わない。
//
//   Why. (2026-12-26) The week ran to 100% twice in December, and each time it was noticed only when little was left.
//   なぜ。（2026-12-26）12 月は週の枠が 2 回 100% まで行き、気づいたのは残りが少なくなってからだった。
//
//   UserPromptSubmit
//       Reads <state>/usage/latest.json, which the status line (packages/core/bin/usage-line.ts) keeps with the pace worked out.
//       projected over 100, the reset a day or more away and <state>/usage/free-resets says some are in hand ("2 2027-03-09T07:59:00Z"): one
//       note per conversation with the plan of pressing one at 95%. projected over 130: the first conversation to get here is asked to send one
//       notification to the person's phone (a hook cannot send it; the PushNotification tool can). With neither, nothing is said.
//       Told marks are empty files under <state>/usage/told/<window and starting point>/: a new window or a free reset starts over.
//       status line（packages/core/bin/usage-line.ts）がペースを添えて置く <状態の置き場>/usage/latest.json を読む。
//       見込みが 100% を越え、リセットまで 1 日以上あり、<状態の置き場>/usage/free-resets に残りが在れば（「2 2027-03-09T07:59:00Z」）、
//       95% で無料リセットを押す案を会話ごとに 1 回知らせる。130% を越えたら、最初に来た会話にだけ、人の電話への知らせを 1 回頼む
//       （フックからは送れず、PushNotification の道具なら送れる）。どちらも無ければ何も言わない。
//       知らせた印は <状態の置き場>/usage/told/<枠と起点>/ の空の file。次の枠か無料リセットの後は、数え直す。
//
//       It also shows <state>/usage/plan.json, the stage the owner's table gives (scripts/usage_plan.mts writes it), once per conversation and
//       plan, and adds a `told` row to usage/changes.jsonl. A conversation shown a stage of 1 or more that left no `changed` or `none` row is
//       asked once more. When the stage goes back to 0, or the plan's window or starting point has passed, a conversation that was shown a
//       stage is told once that it is over.
//       <状態の置き場>/usage/plan.json（scripts/usage_plan.mts が、オーナーの決めた表で出した段）も、plan ごとに会話へ 1 回見せ、
//       usage/changes.jsonl に `told` の行を足す。段 1 以上を見せたのに `changed` も `none` も無い会話には、もう 1 回だけ頼む。
//       段が 0 に戻るか、plan の枠か起点が過ぎたら、段を見せた会話に、終わったことを 1 回知らせる。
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
import { isEntry, recorder, run, safeKey, stateDir, text, type Payload, lang } from "./lib/gate.mts";
import { allocation, STOPS } from "./lib/usage-stops.mts";

const HOOK = "usage-plan";
const HOUR = 3600_000;

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed (declared like every gate; the contract test drives it) / 判定して通した（どの門とも同じく宣言する。契約試験が払い出す）
] as const;
export const RULES = [
  "usage_pace",        // offered the free reset in hand / 手元の無料リセットの案を知らせた
  "usage_pace_phone",  // also asked this conversation to notify the phone / 電話への知らせも、この会話に頼んだ
  "usage_plan",        // showed the stage and the allocation / 段と割り当てを見せた
  "usage_plan_ask",    // asked again for the row of what changed / 変えたことの行を、もう 1 回頼んだ
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

const read = (path: string): string | null => { try { return readFileSync(path, "utf8"); } catch { return null; } };
const sessionOf = (d: Payload): string => (typeof d.session_id === "string" ? d.session_id : "-");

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
  const free = left >= 24 * HOUR ? freeResets(read(join(dir, "free-resets")) ?? "", now) : 0;
  const first = free > 0 && claim(told, "s-" + safeKey(sessionOf(d)));
  if (!phone && !first) return null;
  const vals = { seven: Math.round(seven), projected, days: (left / (24 * HOUR)).toFixed(1), free };
  const notes = [...(first ? [text("usage-plan.free_reset", vals)] : []), ...(phone ? [text("usage-plan.phone", vals)] : [])];
  return { rule: phone ? "usage_pace_phone" : "usage_pace", note: notes.join("\n"), projected };
}

/** The stage and the allocation for this conversation, or the one reminder, or null / この会話へ見せる段と割り当て、か 1 回だけの促し。無ければ null */
export function planNotice(d: Payload, now: number, dir = join(stateDir(), "usage")): { rule: "usage_plan" | "usage_plan_ask"; note: string; projected: number | null } | null {
  let p: Record<string, any>, v: Record<string, any>;
  try { p = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")); v = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")); } catch { return null; }
  if (!p || !v) return null;
  const made = Date.parse(p.t), resets = num(p.resets), seven = num(v.seven), before = Number(read(join(dir, "shown", safeKey(sessionOf(d)))) ?? 0);
  if (![0, 1, 2, 3].includes(p.stage) || !Number.isFinite(made) || resets === null || seven === null) return null;
  //   A plan holds for one window and starting point; after them no stage holds / plan は 1 つの枠と起点の物。過ぎたら、どの段も効かない
  const holds = resets * 1000 > now && resets === v.seven_resets && Date.parse(p.from) === Date.parse(v.from?.t);
  const stage = holds ? p.stage as number : 0;
  if (stage === 0 && !(before > 0)) return null;
  const session = sessionOf(d), mark = safeKey(session), log = join(dir, "changes.jsonl"), projected = num(p.projected);
  const told = join(dir, "told", `plan-${made}`), shown = holds ? "s-" : "end-";
  const tool = `node ${join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "usage_plan.mts")}`;
  if (claim(told, shown + mark)) {
    try {
      mkdirSync(join(dir, "shown"), { recursive: true });
      writeFileSync(join(dir, "shown", mark), String(stage));
      appendFileSync(log, JSON.stringify({ t: new Date(now).toISOString(), session, plan: p.t, stage, kind: stage > 0 ? "told" : "ended" }) + "\n");
    } catch { /* the note still goes out / 知らせは出す */ }
    if (stage === 0) return { rule: "usage_plan", note: text("usage-plan.plan_over", { before }), projected };
    const checked = allocation(p.alloc ?? {}, stage), names = (x: string[]) => x.map((s) => `「${s}」`).join("") || "–";
    const alloc = typeof checked === "string" ? "" : Object.entries(checked)
      .map(([name, a]) => text("usage-plan.plan_share", { name, share: a.share, first: names(a.first), stop: a.stop.map((s) => STOPS[s][lang()]).join(lang() === "ja" ? "・" : ", ") || "–" }) + "\n").join("");
    const steps = [1, 2, 3].filter((n) => n <= stage).map((n) => text(`usage-plan.plan_stage_${n}`)).join("\n");
    const hours = Math.round((resets * 1000 - now) / 3600_000);
    return { rule: "usage_plan", projected, note: text("usage-plan.plan", { stage, seven: Math.round(seven), then: num(p.seven) ?? "–", projected: projected ?? "–", hours, steps, alloc, tool, session }) };
  }
  if (stage === 0 || existsSync(join(told, "ask-" + mark))) return null;
  const answered = (read(log) ?? "").split("\n").some((l) => {
    try { const r = JSON.parse(l); return r.session === session && r.plan === p.t && (r.kind === "changed" || r.kind === "none"); } catch { return false; }
  });
  //   The mark is made for an answer too, so the rows are not read again / 答えが在っても印を作り、行を読み直さない
  return !claim(told, "ask-" + mark) || answered ? null : { rule: "usage_plan_ask", projected, note: text("usage-plan.plan_ask", { stage, tool, session }) };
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
