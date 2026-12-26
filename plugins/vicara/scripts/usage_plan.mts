// usage_plan.mts — the stages that slow the week down when the 7-day usage would run out, and what each conversation changed
// usage_plan.mts —— 7 日枠が足りなくなる見込みのとき、週のペースを落とす段と、各会話が変えたことの記録
//
//   node plugins/vicara/scripts/usage_plan.mts show
//   node … usage_plan.mts write [--alloc <file.json>]
//       Writes <state>/usage/plan.json. The stage comes from the table below, never from the caller. It writes only when a checkpoint has been
//       passed that the plan in force has not used: 18, 72 and 120 hours from the starting point, and 80% and 90%.
//       <状態の置き場>/usage/plan.json を書く。段は下の表から出し、呼ぶ側は選べない。書けるのは、いまの plan がまだ使っていない区切り
//       （起点から 18・72・120 時間、使用率 80%・90%）を過ぎたときだけ。
//       alloc: {"<session name>": {"share": 40, "first": ["…"], "stop": ["trials"]}}. `stop` takes only what the stage's row stops
//       (hooks/lib/usage-stops.mts) / alloc の `stop` に書けるのは、その段の行が止める仕事だけ（hooks/lib/usage-stops.mts）。
//   node … usage_plan.mts changed --session <id> --what deferred|fewer-agents|cheaper-model|reused-check --which "<work>" [--until "<when>"]
//   node … usage_plan.mts none --session <id> --why "<10 characters or more>"
//   node … usage_plan.mts count
//       Counts the rows of the plan in force. Read it before `write`, which starts a new plan / いまの plan の行を数える。`write` で新しい plan に
//       替わるので、その前に読む。
//
//   Exit codes / 終了値: 0 done／1 refused (the reason is printed / 理由を出す)／2 unknown command / 知らない命令
//   The gate usage-note shows plan.json to each conversation and adds the `told` rows. The rows are in <state>/usage/changes.jsonl.
//   門 usage-note が plan.json を各会話に見せ、`told` の行を足す。行の置き場は <状態の置き場>/usage/changes.jsonl。
//   Not bound: whether a conversation really did what its row says / 縛れていないもの: 会話が、行に書いたとおりに変えたか
//   The lines and the work each stage stops were decided by the owner on 2026-12-26. Changing them needs the owner's word.
//   段の線と、段ごとに止める仕事は、オーナーが 2026-12-26 に決めた。変えるにはオーナーの言葉が要る。
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { weighted } from "../../../packages/core/src/usage-line.ts";
import { isEntry } from "../hooks/lib/gate.mts";
import { allocation, type Alloc } from "../hooks/lib/usage-stops.mts";

const HOUR = 3600_000;
export type Latest = { t: number; seven: number; resets: number; from: { t: number; seven: number } };
export type Plan = { t: string; resets: number; from: string; seven: number; projected: number | null; hours_left: number; stage: number;
  before: number; done: string[]; alloc: Alloc };

export const WHATS = ["deferred", "fewer-agents", "cheaper-model", "reused-check"];
const HOURS = [18, 72, 120], PERCENTS = [80, 90];

/** The percentage at the reset if the pace goes on, from 18 hours after the starting point; null before that /
 *  いまのペースが続いたときの、リセットの時刻の %。起点から 18 時間たつまでは null */
export function projection(v: Latest, doubleUntil: number | null = null): number | null {
  const end = v.resets * 1000;
  if (v.t - v.from.t < HOURS[0] * HOUR || end <= v.t) return null;
  return Math.round(v.seven + (Math.max(0, v.seven - v.from.seven) * weighted(v.t, end, doubleUntil)) / weighted(v.from.t, v.t, doubleUntil));
}

/** The stage by the owner's table. Going up is at once; going down is one stage, or to 0 near the reset with room left /
 *  オーナーの決めた表で段を出す。上がるのはすぐ。下がるのは 1 段ずつで、リセットが近く余る見込みなら 0 に戻す */
export function stageOf(seven: number, projected: number | null, hoursLeft: number, before: number): number {
  const p = projected ?? 0;
  const line = seven >= 90 && hoursLeft >= 24 ? 3 : p > 150 || (seven >= 80 && hoursLeft >= 48) ? 2 : p > 120 ? 1 : 0;
  if (line >= before) return line;
  if (projected !== null && projected <= 80 && hoursLeft < 48) return line;
  return projected !== null && projected <= 100 ? Math.max(line, before - 1) : before;
}

/** The checkpoints passed so far / これまでに過ぎた区切り */
export function passed(v: Latest): string[] {
  return [...HOURS.filter((h) => v.t - v.from.t >= h * HOUR).map((h) => `${h}h`), ...PERCENTS.filter((p) => v.seven >= p).map((p) => `${p}%`)];
}

/** The plan in force for this window and starting point, or null / この枠と起点の plan。無ければ null */
export function inForce(plan: Plan | null, v: Latest): Plan | null {
  return plan && plan.resets === v.resets && Date.parse(plan.from) === v.from.t ? plan : null;
}

// ---- files / file ----
export function usageDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.MAYNAE_STATE_DIR || join(env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet"), "usage");
}
const json = (path: string): any => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };
export function readLatest(dir: string): Latest | null {
  const v = json(join(dir, "latest.json")), t = Date.parse(v?.t), from = Date.parse(v?.from?.t);
  return typeof v?.seven === "number" && typeof v.seven_resets === "number" && typeof v.from?.seven === "number" && t > 0 && from > 0
    ? { t, seven: v.seven, resets: v.seven_resets, from: { t: from, seven: v.from.seven } } : null;
}
export function readRows(dir: string): Record<string, unknown>[] {
  let raw = "";
  try { raw = readFileSync(join(dir, "changes.jsonl"), "utf8"); } catch { return []; }
  return raw.split("\n").flatMap((l) => { try { const r = JSON.parse(l); return r && typeof r === "object" ? [r] : []; } catch { return []; } });
}
/** Conversations shown the plan written at `t`, and how each answered / `t` に書いた plan を見せた会話と、その答え */
export function counted(rows: Record<string, unknown>[], t: string): { told: number; changed: number; none: number; silent: string[] } {
  const by = (kind: string) => new Set(rows.filter((r) => r.plan === t && r.kind === kind).map((r) => String(r.session)));
  const told = by("told"), changed = by("changed"), none = by("none");
  return { told: told.size, changed: changed.size, none: none.size, silent: [...told].filter((s) => !changed.has(s) && !none.has(s)) };
}

function main(argv: string[]): number {
  const [cmd, ...rest] = argv, dir = usageDir();
  const flags: Record<string, string[]> = { show: [], write: ["alloc"], count: [], changed: ["session", "what", "which", "until"], none: ["session", "why"] };
  const opt = (k: string): string => { const i = rest.indexOf(`--${k}`); return i < 0 ? "" : (rest[i + 1] ?? "").trim(); };
  const no = (why: string): number => { console.log(why); return 1; };
  const now = process.env.MAYNAE_USAGE_NOW ? new Date(process.env.MAYNAE_USAGE_NOW) : new Date();
  const add = (row: Record<string, unknown>): void => { mkdirSync(dir, { recursive: true }); appendFileSync(join(dir, "changes.jsonl"), JSON.stringify({ t: now.toISOString(), ...row }) + "\n"); };
  if (!Object.hasOwn(flags, cmd ?? "")) { console.log("show | write | changed | none | count"); return 2; }
  for (let i = 0; i < rest.length; i += 2)
    if (!flags[cmd].some((f) => rest[i] === `--${f}`) || !rest[i + 1]?.trim()) return no(`unknown option or no value / 知らない旗か、値が無い: ${rest[i]}`);
  const v = readLatest(dir);
  if (!v || v.resets * 1000 <= now.getTime()) return no("no usage of this window yet (usage/latest.json) / この枠の使用率がまだ無い");
  const plan = inForce(json(join(dir, "plan.json")) as Plan | null, v);
  if (cmd === "show" || cmd === "write") {
    const until = Date.parse((() => { try { return readFileSync(join(dir, "double-until"), "utf8").trim(); } catch { return ""; } })());
    const projected = projection(v, Number.isFinite(until) ? until : null), hours_left = Math.round((v.resets * 1000 - v.t) / HOUR);
    const before = plan?.stage ?? 0, stage = stageOf(v.seven, projected, (v.resets * 1000 - v.t) / HOUR, before);
    const used = plan?.done ?? [], due = passed(v).filter((c) => !used.includes(c));
    //   A percentage can go down and pass its line again; a used checkpoint stays used / % は下がってまた線を越えることがある。使った区切りは使ったまま
    const done = [...used, ...due];
    if (cmd === "show") { console.log(JSON.stringify({ seven: v.seven, projected, hours_left, stage, due, plan }, null, 1)); return 0; }
    if (!due.length) return no("no new checkpoint, so the plan stays / 新しい区切りを過ぎていないので、plan は変えない");
    const file = opt("alloc"), alloc = file ? allocation(json(file), stage) : {};
    if (typeof alloc === "string") return no(alloc);
    const next: Plan = { t: now.toISOString(), resets: v.resets, from: new Date(v.from.t).toISOString(), seven: v.seven, projected, hours_left, stage, before, done, alloc };
    const tmp = join(dir, `plan.json.${process.pid}.tmp`);
    writeFileSync(tmp, JSON.stringify(next, null, 1) + "\n");
    renameSync(tmp, join(dir, "plan.json"));
    add({ kind: "plan", plan: next.t, stage, before, seven: v.seven, projected, done });
    console.log(`stage ${before} → ${stage} (${due.join(", ")}) / 段 ${before} → ${stage}`);
    if (stage === 3 && before < 3) console.log("Ask the owner once whether to press a free reset / 無料リセットを押すかを、オーナーに 1 回だけ伺う");
    return 0;
  }
  if (!plan) return no("no plan in force / いま効いている plan が無い");
  if (cmd === "count") { console.log(JSON.stringify({ plan: plan.t, stage: plan.stage, ...counted(readRows(dir), plan.t) })); return 0; }
  const session = opt("session"), base = { session, plan: plan.t, stage: plan.stage };
  if (!session) return no("--session is needed / --session が要る");
  if (cmd === "none") {
    if ([...opt("why")].length < 10) return no("--why needs 10 characters or more / --why は 10 字以上");
    add({ ...base, kind: "none", why: opt("why") });
    return 0;
  }
  if (!WHATS.includes(opt("what")) || !opt("which")) return no(`--what ${WHATS.join("|")} --which "<work>"`);
  add({ ...base, kind: "changed", what: opt("what"), which: opt("which"), until: opt("until") || null });
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = main(process.argv.slice(2));
