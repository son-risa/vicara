// **Replay the gates on the transcripts** — rebuild, from the conversation records, the inputs hearsay-guard, bell-guard and lang-guard saw,
// and hand them to **today's** gate, so a change of the model is told apart from a change of the gate (2026-11-25, PR 2 of the per-model
// review; design: handoff 2026-11-24-maynae-モデルごとの測り直しと退役の候補の設計.md). It prints a table and decides nothing.
// **会話の記録で門を流し直す** —— 会話の記録から hearsay-guard・bell-guard・lang-guard が当時見た入力を組み立て直し、**いまの版の門**に当てる。
// モデルが替わったせいと門を直したせいを分けるため（2026-11-25、モデルごとの測り直しの PR 2）。表を出すだけで、何も決めない。
//
//   How / 当て方:
//     The gate's own main() is called in this process, with its ledger and state folder moved to a temporary folder (the real ledger is
//     never written), and the rows it writes there are read back. So the judgment is the gate's, not a copy of it.
//     門の main() をこの過程の中で呼ぶ。台帳と状態の置き場は一時の置き場に移し（本物の台帳には書かない）、そこに書いた行を読み戻す。判じは門そのもの。
//   Inputs rebuilt / 組み立てる入力:
//     bell-guard     PreToolUse of each SendMessage tool_use / SendMessage の呼び出しごとの PreToolUse
//     hearsay-guard  PostToolUse of the tools hooks/registry.json wires to it (Bash today; its notebook), then Stop at each Stop-hook summary
//                    line of the main transcript, SubagentStop at the end of a subagent's transcript
//                    道具の後（帳面）と、本筋の Stop フックの行ごとの Stop、子の記録の終わりの SubagentStop
//     lang-guard     Stop only (its tool-time checks only note). The turn's lines since its last judged Stop go to a temporary transcript
//                    Stop だけ（道具の合間の検査は知らせるだけ）。前に判じた Stop の後の行を一時の会話の記録に書いて渡す
//                    After a judged Stop, the position file says {"offset": 0}, as live had one / 判じた Stop の後は、live と同じく位置の file（頭）を置く
//   The gates' environment variables (KNOBS) are written into the output; lang needs MAYNAE_REPLY_LANG=ja (rc 2 otherwise). bell reads
//   today's letters / 門の環境変数は出力に書く。lang は MAYNAE_REPLY_LANG=ja が要る（無ければ rc 2）。bell は今日の便で判じる
//     stop_hook_active is true after a "Stop hook feedback" message and before the next prompt / 「Stop hook feedback」の後、次の指示までは真
//   Counted / 数えるもの（門 × 本筋/子 × モデル × 月）:
//     replayed  judgments handed to the gate / 当て直した回
//     target    the gate wrote pass, note or deny (the same denominator as gate_rate.mts) / 門の対象だった回（gate_rate.mts と同じ分母）
//     deny      **the gate today would stop** / いまの門なら止める回
//     outside   skip, idle or no row / 対象外
//     crash     the gate threw / 門が落ちた
//     unbuildable  inputs that could not be rebuilt: a broken line, a Stop with no reply before it in the file, a tool call with no result
//              (hearsay's notebook misses it), a subagent record with no reply, and a last turn cut off before its Stop-hook line in a record
//              that has them (no_stop_line). **Not "clean": counted and printed**
//              組み立てられない回。壊れた行・前に返事の無い Stop・結果の無い道具（帳面が欠ける）・返事の無い子の記録・Stop フックの行のある記録で
//              行の前で切れた最後のターン（no_stop_line）。**0 件と読まず、数えて出す**
//     no_stop_hook  turns with no Stop hook live: every turn of a record with no Stop-hook line at all, and the turns before the first one in
//              a record whose Stop-hook lines start partway (the hook was set up later; most are before the gate existed). Not unbuildable: the
//              gate never ran there. A message sent during the first turn of a hooked record is read as a turn of its own here (0 of the 42
//              hooked records on this Mac, 11-25) / Stop フックが live で無かったターン。Stop フックの行が 1 つも無い記録のターン全部と、行が途中から
//              始まる記録の最初の行より前のターン（フックを後から入れた。多くは門ができる前）。門が走っていないので「組み立てられない」と分ける。
//              フックのある記録の最初のターンの途中の一言はここでは 1 ターンに読む（この Mac のフックのある 42 本で 0、11-25）
//   **It stays on this machine's own conversation records** (2026-12-15): gate_rate and scorecard read the collected audit logs by default,
//   but this tool hands the gates the message text again, and no message text leaves a machine (the masked logs hold none). Run it on each
//   machine and bring back the --out file / **この機械の会話の記録を読むまま**（2026-12-15）: gate_rate と scorecard は集めた監査ログを既定で
//   読むが、この道具は門に本文を渡し直す。本文は機械の外へ出ない（隠した記録には無い）。各機械で走らせ、--out の file を持ち帰る
//   No message text goes out: only counts, and for each stop the session id and line number (the sampled text is scorecard.mts's job)
//   本文は出さない。数と、止めた回の会話の id と行の番号だけ（本文が要る見本は scorecard.mts）
//
//   Usage / 使い方:
//     node plugins/vicara/scripts/gate_replay.mts [--projects <dir>] [--gates bell-guard,hearsay-guard,lang-guard] [--since YYYY-MM-DD]
//                                                 [--out <json>] [--md <markdown>]
import { closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gateName, gatePath } from "./gate_files.mts";
import { pathToFileURL } from "node:url";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { epoch, family, lines } from "./gate_rate.mts";

type Payload = Record<string, unknown>;
export const GATES = ["bell-guard", "hearsay-guard", "lang-guard"] as const;
const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks", "registry.json");

/**
 * Which tools reach a gate at an event, **read from hooks/registry.json** (the live wiring), not from the gate's own lists: hearsay's
 * notebook takes Read・Grep・WebFetch…, but only Bash is wired to its PostToolUse, so feeding the others made `unverified_hearsay`
 * (runs 0) pass where the live gate stopped (11-25 review). A matcher of "" or "*" is every tool, letters and | are exact names, else a regex /
 * ある行事で門に届く道具を **hooks/registry.json（いまの配線）から読む**。門の中の道具の並びではない: hearsay の帳面は Read・Grep・WebFetch も
 * 取るが、PostToolUse に配線されているのは Bash だけ。ほかも食わせると、live で止まる unverified_hearsay（runs 0）を通していた（11-25 の査読）
 */
export function wired(gate: string, event: string, registry: string = REGISTRY): (tool: string) => boolean {
  const reg = JSON.parse(readFileSync(registry, "utf8")) as Record<string, { matcher?: string; script?: string }[]>;
  const tests = (reg[event] ?? []).filter((x) => gateName(x.script) === gate).map((x): ((t: string) => boolean) => {
    const m = x.matcher ?? "";
    if (m === "" || m === "*") return () => true;
    if (/^[A-Za-z0-9_|]+$/u.test(m)) { const names = new Set(m.split("|")); return (t) => names.has(t); }
    const re = new RegExp(`^(?:${m})$`, "u");
    return (t) => re.test(t);
  });
  return (tool) => tests.some((f) => f(tool));
}

/** One input for a gate. `judge` false: fed only (hearsay's notebook), not counted. `turn`: lang's transcript lines /
 *  門への入力 1 つ。judge が偽なら食わせるだけで数えない（hearsay の帳面）。turn は lang に渡す会話の記録の行 */
export type Ev = { gate: string; payload: Payload; judge: boolean; actor: "main" | "sub"; model: string; t: number; line: number; turn?: string[]; pos?: boolean;
  skill?: SkillState };

/**
 * **The skill paired with each gate** (2026-11-27, PR 3-3 of the per-model review: how much a skill works, per model). A gate's stop is
 * what its skill teaches against: report-manners against bell's letterless long message, research-manners against hearsay's "none / all"
 * with no scope. lang-guard has no skill of its own and is left out of this table /
 * **門ごとの対のスキル**（2026-11-27、モデルごとの測り直しの PR 3-3: スキルの効きをモデルごとに）。門が止めるものは、対のスキルが避けるよう
 * 教えるもの。report-manners は bell の便の無い長い連絡、research-manners は hearsay の範囲を書かない「無い・全部」。lang-guard には
 * 対のスキルが無いので、この表に入れない
 */
export const PAIR: Readonly<Record<string, string>> = { "bell-guard": "report-manners", "hearsay-guard": "research-manners" };
/** Whether the paired skill reached a judgment: read in this turn (since the last prompt); not read but **a hook's note in this turn
 *  named it** (hook_additional_context, such as progress-note: in the records the steps mostly arrive this way, 11-27); read only in an
 *  earlier turn of the same record; or none of these. Read = a Skill tool call, or a prompt that runs it as a slash command /
 *  判じる前に対のスキルが届いていたか: このターン（前の指示の後）で読んだ・読んではいないが**このターンのフックの知らせが名指しした**
 *  （hook_additional_context。progress-note など。記録では手順はたいていこの道で渡っている、11-27）・同じ記録の前のターンだけで読んだ・
 *  どれでもない。読んだ＝Skill の道具の呼び出しか、スラッシュの命令で走らせた指示 */
export type SkillState = "turn" | "hook" | "earlier" | "none";
/** The texts of a hook's note line in a transcript; [] for any other line / 会話の記録のフックの知らせの行の文。ほかの行は [] */
function hookNotes(o: Payload): string[] {
  const a = o.attachment as Payload | undefined;
  if (o.type !== "attachment" || !a || a.type !== "hook_additional_context") return [];
  const c = a.content;
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : typeof c === "string" ? [c] : [];
}
/** A skill's own name: the plugin's prefix and a leading slash taken off / スキルの名。plugin の頭と先頭の「/」を外す */
const skillName = (s: string): string => s.trim().replace(/^\//u, "").replace(/^.*:/u, "");
const COMMAND_NAME = /<command-name>([^<]+)<\/command-name>/gu;
export type Unbuilt = { gate: string; actor: "main" | "sub"; model: string; t: number; why: string };
/** The why of a turn with no Stop hook live: counted in its own column, not as unbuildable / Stop フックが無かったターン。「組み立てられない」と別の列 */
export const NO_STOP_HOOK = "no_stop_hook";

const month = (t: number): string => (Number.isNaN(t) ? "?" : new Date(t).toISOString().slice(0, 7));
const isFeedback = (s: string): boolean => /^Stop hook feedback/u.test(s);
const INTERRUPT = /^\[Request interrupted/u;
/** The text of a prompt line / 指示の行の文 */
function promptText(o: Payload): string {
  const c = (o.message as Payload | undefined)?.content;
  if (typeof c === "string") return c;
  const t = Array.isArray(c) ? (c.find((b) => b && (b as Payload).type === "text") as Payload | undefined) : undefined;
  return String(t?.text ?? "");
}

/** The texts of a user line: a plain prompt, a feedback message, or tool results / user 行の中身 */
function userKind(o: Payload): "prompt" | "feedback" | "tool" | "other" {
  const c = (o.message as Payload | undefined)?.content;
  if (o.isMeta === true || o.isCompactSummary === true) return "other";
  if (typeof c === "string") return isFeedback(c) ? "feedback" : "prompt";
  if (!Array.isArray(c)) return "other";
  if (c.some((b) => b && (b as Payload).type === "tool_result")) return "tool";
  const t = c.find((b) => b && (b as Payload).type === "text") as Payload | undefined;
  if (!t) return "other";
  return isFeedback(String(t.text ?? "")) ? "feedback" : "prompt";
}

/** Where a subagent's record says it belongs: its session, agent id and the parent's record; null for a main record. scorecard.mts
 *  reads a row's subagent the same way / 子の記録の会話・agent_id・親の記録。本筋の記録なら null。scorecard.mts も子をこの読み方で引く */
export function subOf(path: string): { session: string; agentId: string; transcript: string } | null {
  const at = path.lastIndexOf("/subagents/");
  if (at < 0) return null;
  return { session: basename(path.slice(0, at)), agentId: basename(path, ".jsonl").replace(/^agent-?/u, ""), transcript: path.slice(0, at) + ".jsonl" };
}

/**
 * Rebuild the gates' inputs from one transcript. `path` is the record itself; a subagent's record (…/<session>/subagents/agent-<id>.jsonl)
 * is read as the subagent: agent_id set, transcript_path the parent's, SubagentStop at its end /
 * 会話の記録 1 本から門の入力を組み立てる。子の記録は子として読む（agent_id あり、transcript_path は親の、終わりに SubagentStop）
 */
export function* rebuild(src: Iterable<string>, path: string, gates: readonly string[] = GATES,
  notebook: (tool: string) => boolean = wired("hearsay-guard", "PostToolUse")): Generator<Ev | Unbuilt> {
  //   A subagent's record sits under <session>/subagents/, directly or in workflows/wf_*/ (a workflow's agents, 11-25) /
  //   子の記録は <会話>/subagents/ の下（直下か workflows/wf_*/ の下。workflow の子、11-25）
  const so = subOf(path);
  const sub = so !== null;
  const agentId = so?.agentId;
  const transcript = so ? so.transcript : path;
  const actor = sub ? "sub" : "main";
  const want = new Set(gates);
  let model = "unknown", t = NaN, n = 0, msgId = "", text = "", replies = 0, feedback = false, session = so ? so.session : basename(path, ".jsonl");
  let cwd: unknown = undefined;
  let turn: string[] = [];
  //   judged: lang has judged a Stop in this record, so live had a saved position / この記録で lang が Stop を判じた（live には位置の file があった）
  //   open: replies since the last Stop-hook line or prompt. ended: turns before the first Stop-hook line that ended at a prompt, kept until
  //   the first Stop-hook line or the end of the record / open: 前の Stop フックの行か指示の後に返事がある。ended: 最初の Stop フックの行より前で
  //   指示に続いたターン（最初の Stop フックの行か記録の終わりまで控える）
  let judged = false, open = false, stopLines = 0;
  const ended: Unbuilt[] = [];
  const pending = new Map<string, { name: string; input: unknown; model: string; t: number }>();
  //   the skills read in this turn and anywhere earlier in this record / このターンで読んだスキルと、この記録の前で読んだスキル
  //   and the paired skills a hook's note named in this turn / このターンのフックの知らせが名指しした対のスキル
  let turnSkills = new Set<string>(), turnTold = new Set<string>();
  const seenSkills = new Set<string>();
  const read = (s: string) => { const k = skillName(s); if (k) { turnSkills.add(k); seenSkills.add(k); } };
  const state = (gate: string): SkillState | undefined => {
    const p = PAIR[gate];
    return p === undefined ? undefined : turnSkills.has(p) ? "turn" : turnTold.has(p) ? "hook" : seenSkills.has(p) ? "earlier" : "none";
  };
  const base = (): Payload => ({ session_id: session, transcript_path: transcript, cwd, ...(agentId ? { agent_id: agentId } : {}) });
  const ev = (gate: string, payload: Payload, judge: boolean, extra: Partial<Ev> = {}): Ev => {
    const skill = state(gate);
    return { gate, payload, judge, actor, model, t, line: n, ...(skill ? { skill } : {}), ...extra };
  };
  const lost = (gate: string, why: string): Unbuilt => ({ gate, actor, model, t, why });
  const noStop = (why: string): Unbuilt[] => ["hearsay-guard", "lang-guard"].filter((g) => want.has(g)).map((g) => lost(g, why));

  for (const raw of src) {
    n++;
    if (!raw.trim()) continue;
    let o: Payload;
    try { o = JSON.parse(raw); } catch { for (const g of want) yield lost(g, "broken_line"); continue; }
    if (!sub && want.has("lang-guard")) turn.push(raw);
    if (typeof o.timestamp === "string") t = epoch(o.timestamp);
    if (typeof o.sessionId === "string" && !sub) session = o.sessionId;
    if (typeof o.cwd === "string") cwd = o.cwd;
    for (const s of hookNotes(o)) for (const p of Object.values(PAIR)) if (s.includes(p)) turnTold.add(p);
    if (o.type === "assistant") {
      const m = o.message as Payload | undefined;
      if (!m) continue;
      if (typeof m.model === "string" && m.model.startsWith("claude-")) model = family(m.model);
      if (m.id !== msgId) { msgId = String(m.id ?? ""); text = ""; }
      replies++;
      open = true;
      for (const b of Array.isArray(m.content) ? (m.content as Payload[]) : []) {
        if (b?.type === "text" && typeof b.text === "string") text += (text ? "\n" : "") + b.text;
        if (b?.type !== "tool_use") continue;
        const name = String(b.name ?? "");
        pending.set(String(b.id), { name, input: b.input, model, t });
        if (name === "Skill" && b.input && typeof b.input === "object") read(String((b.input as Payload).skill ?? ""));
        if (name === "SendMessage" && want.has("bell-guard")) {
          if (b.input === null || typeof b.input !== "object" || Array.isArray(b.input)) { yield lost("bell-guard", "no_input"); continue; }
          yield ev("bell-guard", { ...base(), hook_event_name: "PreToolUse", tool_name: name, tool_input: b.input }, true);
        }
      }
    } else if (o.type === "user") {
      const k = userKind(o);
      if (k === "prompt") {
        feedback = false;
        //   Replies, then a prompt with no Stop-hook line between. After a Stop-hook line this is a message sent during the turn (live: the
        //   same turn, no Stop), so nothing is done. Before the first one (a record with none: 857 on this Mac; or one whose hook came later)
        //   the turn had no Stop hook live and is kept as no_stop_hook. An interrupt has no Stop live either /
        //   返事の後、Stop フックの行なしで指示。Stop フックの行の後なら、ターンの途中に送った一言（live でも同じターンで Stop は無い）なので何もしない。
        //   最初の行より前（1 行も無い記録: この Mac で 857 本、またはフックを後から入れた記録）なら、live で Stop フックが無かったターンとして
        //   no_stop_hook に控える。中断は live でも Stop が無い
        if (open && !sub && !stopLines && !INTERRUPT.test(promptText(o))) ended.push(...noStop(NO_STOP_HOOK));
        open = false;
        //   a new turn; a slash command in the prompt runs its skill in this turn / 新しいターン。指示のスラッシュの命令はこのターンでスキルを走らせる
        turnSkills = new Set();
        turnTold = new Set();
        for (const m of promptText(o).matchAll(COMMAND_NAME)) read(m[1]);
      }
      if (k === "feedback") feedback = true;
      if (k !== "tool") continue;
      for (const b of (o.message as Payload).content as Payload[]) {
        if (b?.type !== "tool_result") continue;
        const p = pending.get(String(b.tool_use_id));
        if (!p) continue;
        pending.delete(String(b.tool_use_id));
        if (b.is_error === true || !notebook(p.name) || !want.has("hearsay-guard")) continue;   // a failure is PostToolUseFailure / 失敗は別のイベント
        yield ev("hearsay-guard", { ...base(), hook_event_name: "PostToolUse", tool_name: p.name, tool_input: p.input,
          tool_response: o.toolUseResult ?? b.content }, false);
      }
    } else if (o.type === "system" && o.subtype === "stop_hook_summary" && !sub) {
      const stop = { ...base(), hook_event_name: "Stop", stop_hook_active: feedback, last_assistant_message: text };
      //   the turns before the first Stop-hook line had no hook live: counted, not dropped (11-25 review) /
      //   最初の Stop フックの行より前のターンは live でフックが無かった。黙って落とさず数える（11-25 の査読）
      if (!stopLines) { yield* ended; ended.length = 0; }
      open = false;
      stopLines++;
      if (!replies) {
        for (const g of ["hearsay-guard", "lang-guard"]) if (want.has(g)) yield lost(g, "no_reply_before_stop");
        continue;
      }
      if (want.has("hearsay-guard")) yield ev("hearsay-guard", stop, true);
      if (want.has("lang-guard")) {
        //   pos: live had the position saved by the last judged Stop, which is the start of this temporary record /
        //   pos: live には前に判じた Stop が書いた位置があった。一時の記録ではその位置は頭
        yield ev("lang-guard", stop, true, { turn, ...(judged ? { pos: true } : {}) });
        if (!feedback) { turn = []; judged = true; }   // lang moves its position only on a judged Stop / lang が位置を進めるのは判じた Stop だけ
      }
    }
  }
  if (!sub && !stopLines) yield* ended;
  //   the last turn has no Stop-hook line: in a record with none, no hook; else cut off or still going /
  //   最後のターンに Stop フックの行が無い。1 行も無い記録ならフックが無かった、あれば切れたか続いている
  if (!sub && open) yield* noStop(stopLines ? "no_stop_line" : NO_STOP_HOOK);
  for (const p of pending.values()) if (notebook(p.name) && want.has("hearsay-guard")) yield { gate: "hearsay-guard", actor, model: p.model, t: p.t, why: "no_tool_result" };
  if (sub && want.has("hearsay-guard")) {
    if (!replies) yield lost("hearsay-guard", "no_reply_in_subagent");
    else yield ev("hearsay-guard", { ...base(), hook_event_name: "SubagentStop", stop_hook_active: false, last_assistant_message: text }, true);
  }
}

export type Cell = { replayed: number; target: number; deny: number; outside: number; crash: number; unbuildable: number; no_stop_hook: number };
const cell = (): Cell => ({ replayed: 0, target: 0, deny: 0, outside: 0, crash: 0, unbuildable: 0, no_stop_hook: 0 });
export const key = (gate: string, actor: string, model: string, t: number): string => [gate, actor, model, month(t)].join("|");

/**
 * The runner. **Sets MAYNAE_GUARD_LOG and MAYNAE_STATE_DIR to a temporary folder before the gates are loaded**, and checks the gates' own
 * logPath() points there before anything is fed /
 * 当てる器。**門を読み込む前に台帳と状態の置き場を一時の置き場へ移し**、食わせる前に門の logPath() がそこを指すことを確かめる
 */
export async function replayer(gates: readonly string[] = GATES) {
  //   **No signal listener**: the loop is synchronous, so a listener never runs and only takes away Ctrl-C's default exit (11-25 review: still
  //   at 98% CPU 70 s after kill -INT). A run killed by a signal leaves its folder; the next run removes it / **signal の聞き手は置かない**:
  //   回す輪が同期なので聞き手は走らず、Ctrl-C の既定の終わり方を消すだけ（11-25 の査読: kill -INT の 70 秒後も CPU 98%）。signal で
  //   止めた回の置き場は、次の回の始めに消す
  sweepStale();
  const tmp = mkdtempSync(join(tmpdir(), TMP_PREFIX));
  const close = () => rmSync(tmp, { recursive: true, force: true });
  try {
    return await load(tmp, gates, close);
  } catch (e) { close(); throw e; }   // a throw / throw でも消す
}

/** The prefix of the replay's temporary folders. Only folders with it are ever swept / 流し直しの一時の置き場の頭。消すのはこの頭のものだけ */
export const TMP_PREFIX = "gate-replay-run-";

/**
 * Remove the temporary folders left by earlier runs that were killed: directly under `dir`, named TMP_PREFIX…, owned by this user, and
 * untouched (the folder and the files directly in it) for `maxAgeMs`. A running replay writes its ledger all the time, so it is never
 * that old / signal で止めた前の回が残した一時の置き場を消す: dir の直下で TMP_PREFIX で始まり、この利用者のもので、置き場とその直下の
 * file が maxAgeMs のあいだ変わっていないもの。走っている回は台帳を書き続けるので、その古さにならない
 */
export function sweepStale(dir: string = tmpdir(), maxAgeMs = 3600_000, now = Date.now()): string[] {
  const gone: string[] = [];
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return gone; }
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  for (const f of names) {
    if (!f.startsWith(TMP_PREFIX)) continue;
    const full = join(dir, f);
    try {
      const st = lstatSync(full);
      if (!st.isDirectory() || (uid !== undefined && st.uid !== uid)) continue;
      let last = st.mtimeMs;
      for (const g of readdirSync(full)) last = Math.max(last, lstatSync(join(full, g)).mtimeMs);
      if (now - last < maxAgeMs) continue;
      rmSync(full, { recursive: true, force: true });
      gone.push(f);
    } catch { /* gone meanwhile, or not ours to read / 途中で消えたか、読めない */ }
  }
  return gone;
}

async function load(tmp: string, gates: readonly string[], close: () => void) {
  const log = join(tmp, "guard.jsonl");
  process.env.MAYNAE_GUARD_LOG = log;
  process.env.MAYNAE_STATE_DIR = join(tmp, "state");
  //   The settings the entry gives the gates (data/env-defaults.json), read the entry's way / 入口が門に渡す設定を、入口の読み方で
  const disp = await import("../hooks/dispatch.mts");
  //   From a shell there is no CLAUDE_PLUGIN_ROOT, and the words file in env-defaults.json is named from it: without it every hearsay Stop
  //   stopped on words_unreadable (2026-12-06 review, overstopping). The plugin's root is the folder above data/ /
  //   殻から走らせると CLAUDE_PLUGIN_ROOT が無く、env-defaults.json の語の file はそこからの道なので、hearsay の Stop がすべて words_unreadable で
  //   止まった（2026-12-06 の査読、止めすぎ）。plugin の根は data/ の 1 つ上
  process.env.CLAUDE_PLUGIN_ROOT ??= dirname(dirname(disp.ENV_DEFAULTS));
  disp.envDefaults(disp.ENV_DEFAULTS, process.env);
  const lib = await import("../hooks/lib/gate.mts");
  if (lib.logPath() !== log) throw new Error("the gates' ledger is not the temporary one / 門の台帳が一時の置き場を指していない");
  const mains = new Map<string, (d: Payload) => void>();
  let tells: string[] | undefined;
  let loadPos: ((d: Payload) => number | null) | undefined;
  for (const g of gates) {
    const m = await import(pathToFileURL(gatePath(join(dirname(fileURLToPath(import.meta.url)), "..", "hooks"), `${g}.mts`)).href);
    if (typeof m.main !== "function") throw new Error(`${g} has no exported main / main を export していない`);
    mains.set(g, m.main);
    if (g === "hearsay-guard") tells = m.TELLS;
    if (g === "lang-guard") loadPos = m.loadPos;
  }
  writeFileSync(log, "");
  let off = 0, seq = 0;
  const fresh = (): Payload[] => {
    const size = statSync(log).size;
    if (size === off) return [];
    const fd = openSync(log, "r"), buf = Buffer.alloc(size - off);
    try { readSync(fd, buf, 0, size - off, off); } finally { closeSync(fd); }
    off = size;
    return buf.toString("utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  };
  const cells = new Map<string, Cell>();
  //   the same counts by whether the paired skill was read (gate|actor|model|state, no month: the counts are thin) /
  //   同じ数を対のスキルを読んだかで分ける（門|本筋/子|モデル|読んだか。月では分けない: 数が薄い）
  const bySkill = new Map<string, Cell>();
  const stops: [string, string, string, string, number][] = [];   // gate, actor, model, session, line
  const at = (k: string, m: Map<string, Cell> = cells) => { let c = m.get(k); if (!c) m.set(k, c = cell()); return c; };

  /** lang's position file for the temporary record, `{"offset": 0}`: the record starts where live's last judged Stop left off. The path
   *  is checked through lang's own loadPos, so a change of its key fails here instead of reading the turn the other way /
   *  一時の記録の lang の位置の file に {"offset": 0}（記録の頭が live の前に判じた Stop の位置）。lang 自身の loadPos で読み戻して確かめる
   *  （鍵の作り方が変わったら、黙って別の読み方をせずにここで落ちる） */
  function startAt0(payload: Payload): string {
    const key = (String(payload.session_id ?? "") + "|" + String(payload.transcript_path)).replace(/[^A-Za-z0-9_-]/gu, "_");
    const f = join(lib.stateDir(), "lang-guard", key + ".json");
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, `{"offset": 0}`);
    if (!loadPos || loadPos(payload) !== 0) throw new Error("lang-guard does not read the position written / lang-guard が書いた位置を読まない");
    return f;
  }

  function feed(e: Ev | Unbuilt): void {
    if ("why" in e) {
      const c = at(key(e.gate, e.actor, e.model, e.t));
      if (e.why === NO_STOP_HOOK) c.no_stop_hook++; else c.unbuildable++;
      return;
    }
    const main = mains.get(e.gate)!;
    let payload = e.payload, tf = "";
    if (e.turn) {   // lang: a fresh path each time; its position is written when live had one / 毎回新しい道。live に位置があった回は位置も書く
      tf = join(tmp, `turn-${seq++}.jsonl`);
      writeFileSync(tf, e.turn.join("\n") + (e.turn.length ? "\n" : ""));
      payload = { ...payload, transcript_path: tf };
      if (e.pos) startAt0(payload);
    }
    if (tells) tells.length = 0;   // hearsay's per-process list of tell-only notes; one hook call is one process / 1 回の呼び出しは 1 過程
    const write = process.stdout.write;
    let threw = false;
    process.stdout.write = (() => true) as typeof process.stdout.write;
    try { main(payload); } catch { threw = true; } finally { process.stdout.write = write; }
    if (tf) { rmSync(tf, { force: true }); rmSync(join(lib.stateDir(), "lang-guard"), { recursive: true, force: true }); }
    const rows = fresh().filter((r) => r.hook === e.gate);
    if (!e.judge) return;
    const cs = [at(key(e.gate, e.actor, e.model, e.t)), ...(e.skill ? [at([e.gate, e.actor, e.model, e.skill].join("|"), bySkill)] : [])];
    for (const c of cs) c.replayed++;
    if (threw) { for (const c of cs) c.crash++; return; }
    const ds = new Set(rows.map((r) => r.decision));
    if (ds.has("deny")) { for (const c of cs) { c.deny++; c.target++; } stops.push([e.gate, e.actor, e.model, String(e.payload.session_id ?? ""), e.line]); }
    else if (ds.has("pass") || ds.has("note")) for (const c of cs) c.target++;
    else for (const c of cs) c.outside++;
  }
  return { feed, cells, bySkill, stops, done: close, tmp };
}

/** Every transcript under `projects`: main records (<project>/*.jsonl) and subagent records (agent*.jsonl anywhere under
 *  <project>/<session>/subagents/, workflows included). **Every other .jsonl is listed in `skipped`** with its shape (ids turned to ID),
 *  so a record the tool does not read is counted, never silently missing (11-25: 959 workflow records were left out) /
 *  本筋の記録と子の記録（subagents/ の下の agent*.jsonl。workflows の下も）を全部。**読まない .jsonl は形ごとに skipped に数える**
 *  （黙って欠けない。11-25 に workflow の子の記録 959 本を読んでいなかった） */
export function transcripts(projects: string, since = -Infinity): { files: string[]; skipped: Record<string, number>; unreadable: number } {
  const files: string[] = [], skipped: Record<string, number> = {};
  let unreadable = 0;
  const skip = (rel: string) => { const k = rel.replace(/[0-9a-f]{6,}(?:-[0-9a-f]+)*/gu, "ID"); skipped[k] = (skipped[k] ?? 0) + 1; };
  const walk = (dir: string, rel: string, depth: number): void => {
    let names: string[] = [];
    //   a folder that cannot be listed is counted, not passed over (11-25 review) / 中を見られない置き場は数える（黙って飛ばさない）
    try { names = readdirSync(dir).sort(); } catch { unreadable++; return; }
    for (const f of names) {
      const full = join(dir, f), r = rel ? rel + "/" + f : f;
      let st;
      try { st = statSync(full); } catch { unreadable++; continue; }
      if (st.isDirectory()) { walk(full, r, depth + 1); continue; }
      if (!f.endsWith(".jsonl")) continue;
      //   --since cuts the read and the not-read alike, so both counts share one universe (11-25 review) /
      //   --since は読んだ本数と読まなかった本数を同じに切る（母数をそろえる。11-25 の査読）
      if (st.mtimeMs < since) continue;
      if (depth === 1) files.push(full);
      else if (r.split("/").includes("subagents") && f.startsWith("agent")) files.push(full);
      else skip(r.split("/").slice(1).join("/"));
    }
  };
  walk(projects, "", 0);
  return { files, skipped, unreadable };
}

export function markdown(cells: Map<string, Cell>): string {
  const rows = [...cells].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const pct = (c: Cell) => (c.target ? (100 * c.deny / c.target).toFixed(2) + "%" : "-");
  return ["門 | 本筋/子 | モデル | 月 | 止める/対象 | 率 | 当て直した | 対象外 | 落ちた | 組み立てられない | Stop フックの行が無い",
    "---|---|---|---|---|---|---|---|---|---|---",
    ...rows.map(([k, c]) => [...k.split("|"), `${c.deny}/${c.target}`, pct(c), c.replayed, c.outside, c.crash, c.unbuildable, c.no_stop_hook].join(" | "))].join("\n") + "\n";
}

const STATE_JA: Record<string, string> = { turn: "このターンで読んだ", hook: "フックの知らせで渡した", earlier: "前のターンだけ", none: "どれでもない" };
/** The table by the paired skill. **Not an effect**: a turn that reads the skill is often a turn the work already called for it, so the
 *  rows are compared, not read as cause / 対のスキルで分けた表。**効果とは読まない**: スキルを読むターンは、仕事がもともとそれを要したターンで
 *  あることが多い。並べて比べるだけで、原因とは読まない */
export function skillMarkdown(bySkill: Map<string, Cell>): string {
  const order = (k: string) => { const p = k.split("|"); return [p[0], p[1], p[2], ["turn", "hook", "earlier", "none"].indexOf(p[3])].join("|"); };
  const rows = [...bySkill].sort(([a], [b]) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  const pct = (c: Cell) => (c.target ? (100 * c.deny / c.target).toFixed(2) + "%" : "-");
  return ["門 | 対のスキル | 本筋/子 | モデル | スキルを | 止める/対象 | 率 | 当て直した | 落ちた",
    "---|---|---|---|---|---|---|---|---",
    ...rows.map(([k, c]) => { const [g, a, m, s] = k.split("|"); return [g, PAIR[g], a, m, STATE_JA[s] ?? s, `${c.deny}/${c.target}`, pct(c), c.replayed, c.crash].join(" | "); }),
  ].join("\n") + "\n\n対のスキルを読んだターンは、仕事がもともとそのスキルを要したターンであることが多い。率の差をスキルの効果とは読まない（並べて比べるだけ）。"
    + "読んだと数えるのは Skill の呼び出しとスラッシュの命令。フックの知らせで渡したと数えるのは、そのターンのフックの知らせ（進み具合の知らせなど）の文に対のスキルの名がある回で、門が止めた後の差し戻しの文は数えていない。"
    + "lang-guard には対のスキルが無いので、この表に入れていない\n";
}

/** The line on what was read: read and not-read records, **"not read 0" written out** (0 is a count, not "clean"), and the folders or
 *  files that could not be looked at / 読んだ本数と読まなかった本数。**0 本も書く**（0 は数で、「きれい」ではない）。見られなかった置き場も数える */
export function readLine(read: number, notRead: number, skipped: Record<string, number>, unreadable = 0): string {
  const kinds = Object.entries(skipped).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join("・");
  return `読んだ会話の記録 ${read} 本 ／ 読まなかった .jsonl ${notRead} 本${kinds ? "（" + kinds + "）" : "（形の内訳なし）"} ／ 中を見られなかった置き場・file ${unreadable}`;
}

/** The environment variables that change what the three gates do. Their values are written into the output, so a table is read with
 *  the settings it was made under (11-25 review) / 3 つの門の振る舞いを変える環境変数。値を出力に書く（どの設定の表かを読めるように。11-25 の査読） */
export const KNOBS = ["MAYNAE_REPLY_LANG", "MAYNAE_REPLY_LANG_OBSERVE", "MAYNAE_HEARSAY_STOP", "MAYNAE_HEARSAY_TELL", "MAYNAE_BELL_MAX",
  "HANDOFF_DIR", "MAYNAE_LANG", "MAYNAE_OBSERVE", "MAYNAE_OBSERVE_GATES"] as const;
export function knobLine(knobs: Record<string, string | null>, gates: readonly string[]): string {
  const env = "門の環境変数: " + Object.entries(knobs).map(([k, v]) => `${k}=${v === null ? "（未設定）" : v}`).join("・");
  //   bell reads the letters in the folder today, not the letters as they were then / bell は当時の便でなく、今日の便の置き場で判じる
  const bell = gates.includes("bell-guard")
    ? `\nbell-guard は今日の便の置き場（${knobs.HANDOFF_DIR ?? join(homedir(), "handoff")}）で判じた。当時の便の版は使っていない`
    : "";
  return env + bell;
}

async function main(argv: string[]): Promise<number> {
  const opt = (name: string, dflt: string) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
  const projects = opt("--projects", join(homedir(), ".claude", "projects"));
  const gates = opt("--gates", GATES.join(",")).split(",");
  const bad = gates.filter((g) => !(GATES as readonly string[]).includes(g));
  if (bad.length) { process.stderr.write(`流し直せない門 / not replayable: ${bad.join(",")}\n`); return 2; }
  //   lang only judges when MAYNAE_REPLY_LANG is ja; otherwise every Stop is "skip off" and the table reads 0 stops (11-25 review) /
  //   lang は MAYNAE_REPLY_LANG が ja のときだけ判じる。でなければ全部「skip off」で、表が止め 0 に見える（11-25 の査読）
  if (gates.includes("lang-guard") && process.env.MAYNAE_REPLY_LANG !== "ja") {
    process.stderr.write("lang-guard を当てるには MAYNAE_REPLY_LANG=ja が要る / lang-guard needs MAYNAE_REPLY_LANG=ja\n");
    return 2;
  }
  const knobs = Object.fromEntries(KNOBS.map((k) => [k, process.env[k] ?? null])) as Record<string, string | null>;
  const since = opt("--since", "");
  const sinceT = since ? epoch(since + "T00:00:00Z") : -Infinity;
  const started = Date.now();
  const found = transcripts(projects, sinceT);
  const notebook = wired("hearsay-guard", "PostToolUse");
  const r = await replayer(gates);
  let files = 0;
  try {
    for (const f of found.files) {
      files++;
      for (const e of rebuild(lines(f), f, gates, notebook)) if (!(e.t < sinceT)) r.feed(e);
    }
  } finally { r.done(); }
  const notRead = Object.values(found.skipped).reduce((a, b) => a + b, 0);
  const md = markdown(r.cells) + (r.bySkill.size ? "\n" + skillMarkdown(r.bySkill) : "") + "\n" + readLine(files, notRead, found.skipped, found.unreadable) + "\n" + knobLine(knobs, gates) + "\n";
  process.stdout.write(md);
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  process.stdout.write(`会話の記録 ${files} 本 ／ ${seconds} 秒\n`);
  const out = opt("--out", ""), mdOut = opt("--md", "");
  if (out) {
    const rows = [...r.cells].map(([k, c]) => [...k.split("|"), c.replayed, c.target, c.deny, c.outside, c.crash, c.unbuildable, c.no_stop_hook]);
    writeFileSync(out, JSON.stringify({ columns: ["hook", "actor", "model", "month", "replayed", "target", "deny", "outside", "crash", "unbuildable",
      "no_stop_hook"],
      rows, by_skill: { columns: ["hook", "actor", "model", "skill", "replayed", "target", "deny", "outside", "crash"], pair: PAIR,
        rows: [...r.bySkill].map(([k, c]) => [...k.split("|"), c.replayed, c.target, c.deny, c.outside, c.crash]) },
      stops: r.stops, stop_columns: ["hook", "actor", "model", "session", "line"], files, not_read: notRead, skipped: found.skipped,
      unreadable: found.unreadable, env: knobs, since: since || null, seconds }) + "\n");
  }
  if (mdOut) { mkdirSync(dirname(mdOut), { recursive: true }); writeFileSync(mdOut, md); }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(await main(process.argv.slice(2)));
