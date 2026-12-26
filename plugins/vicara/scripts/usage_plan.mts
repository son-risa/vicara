// usage_plan.mts — the stages that slow the week down when the 7-day usage would run out, and what each conversation changed
// usage_plan.mts —— 7 日枠が足りなくなる見込みのとき、週のペースを落とす段と、各会話が変えたことの記録
//
//   node plugins/vicara/scripts/usage_plan.mts show
//   node … usage_plan.mts write [--alloc <file.json>]
//       Writes <state>/usage/plan.json. The stage comes from the table below, never from the caller. It writes only when a checkpoint has been
//       passed that the plan in force has not used: 18, 72 and 120 hours from the starting point, and 80% and 90%.
//       <状態の置き場>/usage/plan.json を書く。段は下の表から出し、呼ぶ側は選べない。書けるのは、いまの plan がまだ使っていない区切り
//       （起点から 18・72・120 時間、使用率 80%・90%）を過ぎたときだけ。
//       alloc: {"<session name>": {"share": 40, "first": ["…"], "stop": ["trials"]}}. `stop` takes only what the stage's row stops.
//       alloc の `stop` に書けるのは、その段の行が止める仕事だけ。
//   node … usage_plan.mts changed --session <id> --what deferred|fewer-agents|cheaper-model|reused-check --which "<work>" [--until "<when>"]
//   node … usage_plan.mts none --session <id> --why "<10 characters or more>"
//   node … usage_plan.mts count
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
import { fileURLToPath } from "node:url";
import { weighted } from "../../../packages/core/src/usage-line.ts";

const HOUR = 3600_000;
export type Latest = { t: number; seven: number; resets: number; from: { t: number; seven: number } };
export type Plan = { t: string; resets: number; from: string; seven: number; projected: number | null; hours_left: number; stage: number;
  before: number; done: string[]; alloc: Record<string, { share: number; first: string[]; stop: string[] }> };

/** What each stage stops, added to the stages below it / 段ごとに止める仕事。下の段の分も含む */
export const STOPS: Record<string, { stage: number; ja: string; en: string }> = {
  trials: { stage: 1, ja: "作法と体の行を抜く試し", en: "trials that cut lines from manners and bodies" },
  "model-compare": { stage: 1, ja: "モデルの比べ", en: "comparing models" },
  "old-records": { stage: 1, ja: "過去の記録の大きな読み直し", en: "large re-reads of old records" },
  "optional-fixes": { stage: 2, ja: "任意の直し", en: "optional fixes" },
  "new-work": { stage: 3, ja: "新しい仕事", en: "new work" },
};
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

const words = (x: unknown): string[] | null => (Array.isArray(x) && x.every((s) => typeof s === "string" && s.trim() && s.length <= 80) ? x as string[] : null);

/** The allocation in the shape the plan holds, or the reason it is refused / plan に入れる形の割り当て。断るときは理由の文 */
export function allocation(raw: unknown, stage: number, lang: "ja" | "en" = "ja"): Plan["alloc"] | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "alloc is not an object / 割り当てが object でない";
  const out: Plan["alloc"] = {};
  let sum = 0;
  for (const [name, v] of Object.entries(raw as Record<string, any>)) {
    const share = v?.share, first = words(v?.first ?? []), stop = words(v?.stop ?? []);
    if (typeof share !== "number" || !(share >= 0 && share <= 100)) return `${name}: share must be 0 to 100 / share は 0〜100`;
    if (!first || !stop) return `${name}: first and stop are lists of short texts / first と stop は短い文の並び`;
    const beyond = stop.filter((s) => !Object.hasOwn(STOPS, s) || STOPS[s].stage > stage);
    if (beyond.length) return `${name}: stage ${stage} does not stop / 段 ${stage} の表に無い: ${beyond.join(", ")}`;
    sum += share;
    out[name] = { share, first, stop: stop.map((s) => STOPS[s][lang]) };
  }
  return sum > 100 ? `shares add up to ${sum} / share の合計が ${sum}` : out;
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
  const opt = (k: string): string => { const i = rest.indexOf(`--${k}`); return i < 0 ? "" : (rest[i + 1] ?? "").trim(); };
  const no = (why: string): number => { console.log(why); return 1; };
  const now = process.env.MAYNAE_USAGE_NOW ? new Date(process.env.MAYNAE_USAGE_NOW) : new Date();
  const add = (row: Record<string, unknown>): void => { mkdirSync(dir, { recursive: true }); appendFileSync(join(dir, "changes.jsonl"), JSON.stringify({ t: now.toISOString(), ...row }) + "\n"); };
  if (!["show", "write", "changed", "none", "count"].includes(cmd)) { console.log("show | write | changed | none | count"); return 2; }
  const v = readLatest(dir);
  if (!v || v.resets * 1000 <= now.getTime()) return no("no usage of this window yet (usage/latest.json) / この枠の使用率がまだ無い");
  const plan = inForce(json(join(dir, "plan.json")) as Plan | null, v);
  if (cmd === "show" || cmd === "write") {
    const until = Date.parse((() => { try { return readFileSync(join(dir, "double-until"), "utf8").trim(); } catch { return ""; } })());
    const projected = projection(v, Number.isFinite(until) ? until : null), hours_left = Math.round((v.resets * 1000 - v.t) / HOUR);
    const before = plan?.stage ?? 0, stage = stageOf(v.seven, projected, (v.resets * 1000 - v.t) / HOUR, before);
    const done = passed(v), due = done.filter((c) => !plan?.done.includes(c));
    if (cmd === "show") { console.log(JSON.stringify({ seven: v.seven, projected, hours_left, stage, due, plan }, null, 1)); return 0; }
    if (!due.length) return no("no new checkpoint, so the plan stays / 新しい区切りを過ぎていないので、plan は変えない");
    const lang = /^en/i.test(process.env.MAYNAE_LANG ?? "") ? "en" : "ja";
    const file = opt("alloc"), alloc = file ? allocation(json(file), stage, lang) : {};
    if (typeof alloc === "string") return no(alloc);
    const next: Plan = { t: now.toISOString(), resets: v.resets, from: new Date(v.from.t).toISOString(), seven: v.seven, projected, hours_left, stage, before, done, alloc };
    const tmp = join(dir, `plan.json.${process.pid}.tmp`);
    writeFileSync(tmp, JSON.stringify(next, null, 1) + "\n");
    renameSync(tmp, join(dir, "plan.json"));
    add({ kind: "plan", plan: next.t, stage, before, seven: v.seven, projected, done });
    console.log(`stage ${before} → ${stage} (${due.join(", ")}) / 段 ${before} → ${stage}`);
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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
