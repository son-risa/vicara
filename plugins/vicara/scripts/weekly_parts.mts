#!/usr/bin/env node
// **The weekly table of the parts** — what each gate, manner and body cost in a week, and what happened right after each stop (2026-12-24,
// owner's word: go on with plan A). No model is called; it reads the gate ledger and the conversation records, and writes nothing to them.
// **部品の週の表** —— 門・作法・体が 1 週間にどれだけ使ったかと、止めた直後に何が起きたか（2026-12-24、オーナーの許し: 案 A）。
// モデルは呼ばない。門の台帳と会話の記録を読むだけで、そこには何も書かない。
//
//   Weight / 重み: input + cache write × 1.25 + cache read × 0.1 + output × 5. A week is Monday to Monday, +09:00 / 週は月曜から月曜、+09:00
//   Gate / 門:     looked = every row but skip and idle. stop cost = the weight of the next turn of the main conversation after a stop of its own
//                  (an upper bound: part of that turn would have been spent anyway). A child's stop carries the parent's session id, so it is
//                  told apart by the record it is in and counted aside. dispatch rows are copies of a gate's own row and are left out
//                  見た回は skip と idle 以外の行。止めた費用は、本体の止めの直後の本体の 1 手の重み（上限側の近似）。子の止めは台帳では親の会話の番号を
//                  持つので、止まった記録がどちらに在るかで見分け、別に数える。dispatch の行は写しなので数えない
//                  Two gates stopping within 3 seconds of each other can be taken for one another / 3 秒以内に別の門も止めると、門の名を取り違えることがある
//   After a stop / 止めた直後の、同じ体の次の道具の呼び:
//                  same = the same call again, changed = the same tool with another input, other = another tool, end = no call came,
//                  chain = the next call was stopped too. Calls sent side by side in one message are not a reaction and are passed over
//                  same＝同じ呼び、changed＝同じ道具で入力が違う、other＝別の道具、end＝次が無い、chain＝次もまた止まった。1 通に並べた呼びは飛ばす
//   Candidates / 引退の候補: only kind B gates (data/gate_kinds.json) in the ledger since before the window, with no stop (recorded only, too), no note
//                  and no crash in --quiet-weeks weeks although they looked at calls.
//                  Kind A gates (permission, a step that cannot be undone) are never listed as candidates, however quiet: they wait for a replay
//                  of past accidents. **The table decides nothing; who decides to retire a gate follows docs/improvement-stages.md**
//                  候補に出すのは B の門だけ（窓の前から台帳に在り、--quiet-weeks 週の間、見た回はあるのに、止め〔記録だけも〕・知らせ・落ちが 0）。A の門（権限・戻せない一手）はどれだけ静かでも候補に
//                  せず、過去の事故を流し直す待ちとして並べる。**表は何も決めない。門の引退を誰が決めるかは docs/improvement-stages_ja.md に従う**
//   Signals / 目安: the same measure every week, whatever the gates are that week (2026-12-25). How often the person asked how it was going, how often
//                  their word was a permission and how long the conversation had waited for it, how often a reply ended in a question, and how
//                  often a tool gave an error or was stopped. Words are matched, so read the direction, not the size
//                  その週の門が何であっても同じ物差しで数える（2026-12-25）。人が進み具合を聞いた回・許しの返事とその前の待ち・問いで終えた返事・道具の誤りと止め。
//                  言葉の一致で拾うので、大きさでなく向きを読む
//   Not seen / 見ていない物: whether a stop was right, which gate added which note text, what was found after a merge / 止めが正しかったか・文を足した門の別・合流の後に見つかった抜け
//
//   Usage / 使い方:
//     node weekly_parts.mts [--week YYYY-MM-DD] [--quiet-weeks 4] [--guard <guard.jsonl>] [--projects <dir>] [--json <out>]
//       --week  any day of the week to count (default: the last full week) / 数える週の中の 1 日（既定は、終わった直近の週）
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { textLines } from "./check_wiring.mts";
import { kinds } from "./gate_rate.mts";

const DAY = 86400_000, JST = 9 * 3600_000;
const STOPS = new Set(["deny", "block"]), OUTSIDE = new Set(["skip", "idle"]);

/** The Monday 00:00 (+09:00) of the week that holds `ms` / その時刻を含む週の月曜 0 時（+09:00） */
export function monday(ms: number): number {
  const day = Math.floor((ms + JST) / DAY);          // 1970-01-01 was a Thursday / 1970-01-01 は木曜
  return (day - ((day + 3) % 7)) * DAY - JST;
}
export const dayOf = (ms: number): string => new Date(ms + JST).toISOString().slice(0, 10);

type Usage = { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
export function weigh(u: Usage): number {
  return (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1 + (u.output_tokens ?? 0) * 5;
}

type Call = { id: string; name: string; input: string; msg: string };
export type Talk = { turns: [number, number][]; first: number; skills: string[]; calls: Call[]; denied: Map<string, number> };

/** Reads one conversation record inside [from, to) / 会話の記録 1 本を [from, to) の間だけ読む */
export function readTalk(path: string, from: number, to: number): Talk {
  const o: Talk = { turns: [], first: 0, skills: [], calls: [], denied: new Map() };
  const seen = new Set<string>();
  for (const line of textLines(path)) {
    if (!line.includes('"tool_use"') && !line.includes('"tool_result"') && !line.includes('"usage"')) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    const t = Date.parse(r?.timestamp ?? "");
    if (!(t >= from && t < to)) continue;
    const m = r.message ?? {};
    if (m.usage && !seen.has(m.id)) {
      seen.add(m.id);
      o.turns.push([t, weigh(m.usage)]);
      if (o.turns.length === 1) o.first = (m.usage.input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0);
    }
    if (!Array.isArray(m.content)) continue;
    for (const c of m.content) {
      if (c?.type === "tool_use") {
        o.calls.push({ id: c.id, name: c.name, input: JSON.stringify(c.input), msg: m.id });
        if (c.name === "Skill") o.skills.push(String(c.input?.skill));
      } else if (c?.type === "tool_result" && r.toolDenialKind === "permission-rule") o.denied.set(c.tool_use_id, t);
    }
  }
  o.turns.sort((a, b) => a[0] - b[0]);
  return o;
}

export type Signals = { owner: number; asked: number; allowed: number; waitMs: number; replies: number; questions: number; results: number; errors: number; stopped: number };
export const signals0 = (): Signals => ({ owner: 0, asked: 0, allowed: 0, waitMs: 0, replies: 0, questions: 0, results: 0, errors: 0, stopped: 0 });
export const WAIT_CAP = 8 * 3600_000;      // a night is not a wait / 一晩は待ちに数えない
const ASKED = /進捗|どうなってい?(?:ます|る)|(?:終|お)わりましたか|[止と]まってい?(?:ます|る)|まだですか|何をしてい|あと何分/u;
const ALLOWED = /[てで]も?(?:よい|良い|いい|ok)|(?:よい|良い)です|おすすめ|すすめて|進めて|続けて|許します|お願いします/iu;
//   "Should I …?" is not a permission: sentences that ask are dropped first / 「〜した方が良いですか？」は許しでない。問いの文を先に外す
const ASKING = /[^。？?\n]*(?:[？?]|か(?=[。\n]|$))/gu;
const QUESTION = /(?:か|[？?])[。）)*]*$/u;
type Block = { type?: string; text?: string; is_error?: boolean; content?: unknown };

/** Adds the signals of one record inside [from, to) to `into`. `seen` holds the message ids: a resumed conversation carries copies of the old
 *  ones / 会話の記録 1 本の目安を足す。続きの会話は前の通を写して持つので、通の番号（seen）で 1 回だけ数える */
export function addSignals(path: string, from: number, to: number, child: boolean, seen: Set<string>, into: Signals): void {
  let ended = 0;      // when the last reply ended the turn; 0 = nothing is waiting for the person / 直前の返事がターンを終えた時刻。0 は人を待っていない
  for (const line of textLines(path)) {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    //   Trial runs (`claude -p`) are nobody's work / 試しの走行（claude -p）は、人との仕事でない
    if (r.isSidechain && !child || String(r.entrypoint).startsWith("sdk") || !r.uuid || seen.has(r.uuid)) continue;
    const t = Date.parse(r.timestamp ?? "");
    if (!(t < to)) continue;
    seen.add(r.uuid);
    const c = r.message?.content, parts: Block[] = Array.isArray(c) ? c : [], here = t >= from;
    const text = (typeof c === "string" ? c : parts.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n")).trim();
    if (here) for (const b of parts) if (b?.type === "tool_result" && r.toolDenialKind !== "automode-unavailable") {
      //   (the check that decides on a call could not be reached: neither the tool's error nor a stop / 判定が使えなかった回は、道具の誤りでも止めでもない)
      into.results++;
      if (b.is_error) into[r.toolDenialKind || JSON.stringify(b.content ?? "").includes("hook error") ? "stopped" : "errors"]++;
    }
    if (child) continue;
    if (r.type === "assistant") {
      ended = r.message?.stop_reason === "end_turn" ? t : 0;
      if (here && ended && text) { into.replies++; if (QUESTION.test(text)) into.questions++; }
      continue;
    }
    //   A summary written by the harness answers nobody: the reply before it is still waiting / 圧縮の要約は誰の返事でもない。前の返事はまだ待っている
    if (!text || r.isCompactSummary) continue;
    //   Only the person's own short words: not a notice, a peer's message, a scheduled text or a summary / 人が打った短い言葉だけ。知らせ・ほかの会話・定期の文・要約は外す
    const own = !r.isMeta && !r.toolUseResult && !/^(?:<(?!pasted_content)|\[(?!Image))/u.test(text) && text.length <= 400 && [undefined, "human"].includes(r.origin?.kind);
    if (own && here) {
      into.owner++;
      if (ASKED.test(text)) into.asked++;
      if (ALLOWED.test(text.replace(ASKING, ""))) { into.allowed++; if (ended) into.waitMs += Math.min(t - ended, WAIT_CAP); }
    }
    ended = 0;
  }
}

export type After = { denied: number; same: number; changed: number; other: number; end: number; chain: number };
const after0 = (): After => ({ denied: 0, same: 0, changed: 0, other: 0, end: 0, chain: 0 });

/** What the same body did after each stop / 止めた後に同じ体がしたこと */
export function reactions(k: Talk, gateOf: (t: number) => string, into: Map<string, After>): void {
  const at = new Map(k.calls.map((c, i) => [c.id, i]));
  for (const [id, t] of k.denied) {
    const i = at.get(id);
    if (i === undefined) continue;
    const g = gateOf(t), s = into.get(g) ?? after0();
    into.set(g, s);
    s.denied++;
    let j = i + 1;
    while (j < k.calls.length && k.calls[j].msg === k.calls[i].msg) j++;
    const a = k.calls[i], b = k.calls[j];
    if (!b) { s.end++; continue; }
    s[a.name !== b.name ? "other" : a.input === b.input ? "same" : "changed"]++;
    if (k.denied.has(b.id)) s.chain++;
  }
}

type Gate = { first: number; looked: number; fires: number; stops: number; notes: number; cost: number; unjoined: number; childStops: number; quietLooked: number; quietFired: number };
/** One stop in the ledger. call: it stopped a tool call; child: a child's, not the main conversation's; beside, own: how far (ms) a joined
 *  stop of a child, or of the main conversation, stands from it, up to 0.5 s / 台帳の止め 1 つ。call は道具の呼びを止めた物、child は子の止め、beside と own は、結べた子の止め・本体の止めまでの近さ（ミリ秒、0.5 秒まで） */
type Stop = { t: number; gate: Gate; hook: string; call: boolean; child: boolean; beside: number; own: number; used: boolean };
type Body = { n: number; weight: number; pre: number[] };
export type Week = { week: string; quietFrom: string; rows: number; noCall: number; spare: number; gates: Map<string, Gate>; after: Map<string, After>; bodies: Map<string, Body>; main: Body; manners: Map<string, number>; badRows: number; signals: Signals };

//   Not there is an empty folder; any other failure is raised, so that an unreadable place is not counted as 0 / 無いのは空と同じ。ほかの誤りは投げ、読めない置き場を 0 件と数えない
const ls = (d: string): string[] => { try { return readdirSync(d); } catch (e) { if (["ENOENT", "ENOTDIR"].includes((e as { code?: string }).code ?? "")) return []; throw e; } };
const fresh = (p: string, from: number): boolean => { try { return statSync(p).mtimeMs >= from; } catch { return false; } };

export function countWeek(guard: string, projects: string, from: number, quietWeeks: number): Week {
  const to = from + 7 * DAY, quiet = to - quietWeeks * 7 * DAY;
  const gates = new Map<string, Gate>(), stops = new Map<string, Stop[]>();
  let badRows = 0, rows = 0, noCall = 0;
  for (const line of textLines(guard)) {
    if (!line) continue;
    let r;
    try { r = JSON.parse(line); } catch { badRows++; continue; }
    const t = Date.parse(r?.at ?? "");
    if (Number.isNaN(t)) { badRows++; continue; }
    if (t >= to || r.hook === "dispatch" || typeof r.hook !== "string") continue;
    if (t >= from) rows++;
    const g = gates.get(r.hook) ?? { first: t, looked: 0, fires: 0, stops: 0, notes: 0, cost: 0, unjoined: 0, childStops: 0, quietLooked: 0, quietFired: 0 };
    gates.set(r.hook, g);
    g.first = Math.min(g.first, t);
    if (t < quiet) continue;
    const d = String(r.decision), stop = STOPS.has(d) && r.observe !== true;
    if (OUTSIDE.has(d)) continue;
    g.quietLooked++;
    if (STOPS.has(d) || d === "note" || d === "crash") g.quietFired++;
    if (t < from) continue;
    g.looked++;
    if (stop || d === "note") g.fires++;
    if (d === "note") g.notes++;
    if (!stop) continue;
    g.stops++;
    const v = stops.get(r.session) ?? [];
    stops.set(r.session, v);
    const event = String(r.event ?? ""), call = event.startsWith("PreToolUse");
    if (!call) noCall++;
    v.push({ t, gate: g, hook: r.hook, call, child: "agent_id" in r || event.startsWith("SubagentStop"), beside: Infinity, own: Infinity, used: false });
  }
  const out: Week = { week: dayOf(from), quietFrom: dayOf(quiet), rows, noCall, spare: 0, gates, after: new Map(),
    bodies: new Map(), main: { n: 0, weight: 0, pre: [] }, manners: new Map(), badRows, signals: signals0() };
  const seen = new Set<string>();
  const turns = new Map<string, [number, number][]>();
  const take = (k: Talk, b: Body, session: string, child: boolean): void => {
    for (const s of k.skills) out.manners.set(s, (out.manners.get(s) ?? 0) + 1);
    const near = stops.get(session) ?? [];
    //   The ledger row nearest in time, within 3 seconds; "?" when there is none / 時刻がいちばん近い台帳の行（3 秒まで）。無ければ "?"
    reactions(k, (t) => {
      const s = near.filter((x) => x.call && !x.used && Math.abs(x.t - t) <= 3000).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
      if (!s) return "?";
      s.used = true;
      if (child) s.child = true;
      //   A second gate's row for the same call has no record of its own: it belongs to the nearer joined stop /
      //   同じ呼びを止めた 2 つ目の門の行には、結ぶ記録が無い。近い方の、結べた止めの物にする
      for (const x of near) {
        const far = Math.abs(x.t - s.t);
        if (!x.call || far > 500) continue;
        if (child) x.beside = Math.min(x.beside, far); else x.own = Math.min(x.own, far);
      }
      return s.hook;
    }, out.after);
    if (!k.turns.length) return;
    b.n++; b.pre.push(k.first);
    for (const [, w] of k.turns) b.weight += w;
  };
  for (const p of ls(projects)) for (const f of ls(join(projects, p))) {
    const here = join(projects, p, f);
    if (f.endsWith(".jsonl")) {
      if (!fresh(here, from)) continue;
      const k = readTalk(here, from, to), session = basename(f, ".jsonl");
      take(k, out.main, session, false);
      addSignals(here, from, to, false, seen, out.signals);
      turns.set(session, [...(turns.get(session) ?? []), ...k.turns]);
      continue;
    }
    for (const m of ls(join(here, "subagents"))) {
      if (!m.endsWith(".meta.json")) continue;
      const rec = join(here, "subagents", m.replace(/\.meta\.json$/u, ".jsonl"));
      if (!fresh(rec, from)) continue;
      let kind = "?";
      try { kind = JSON.parse(readFileSync(join(here, "subagents", m), "utf8")).agentType || "?"; } catch { /* the record still counts / 記録は数える */ }
      const b = out.bodies.get(kind) ?? { n: 0, weight: 0, pre: [] };
      take(readTalk(rec, from, to), b, f, true);
      if (b.n) out.bodies.set(kind, b);
      addSignals(rec, from, to, true, seen, out.signals);
    }
  }
  //   After every record is read, so that a child's stop is known as one / 子の止めと分かるのは、全部の記録を読んだ後
  for (const [session, v] of stops) {
    const all = (turns.get(session) ?? []).sort((a, b) => a[0] - b[0]);
    for (const s of v) {
      if (s.call && !s.used) out.spare++;
      const child = s.child || (!s.used && s.beside < s.own);
      const next = child ? undefined : all.find(([t]) => t > s.t);
      if (child) s.gate.childStops++; else if (next) s.gate.cost += next[1]; else s.gate.unjoined++;
    }
  }
  return out;
}

/** The quiet gates, split: B may be a candidate, unless its first row is inside the window (young); A waits for a replay, unknown kinds are named
 *  / 静かな門を分ける。B は候補（最初の行が窓の中なら、若い門として候補にしない）、A は流し直し待ち、種類の無い門は名を出す */
export function quietGates(w: Week, K: ReturnType<typeof kinds>): { candidates: string[]; young: string[]; replay: string[]; unknown: string[] } {
  const q = [...w.gates].filter(([, g]) => g.quietLooked > 0 && g.quietFired === 0).map(([h]) => h).sort(), b = q.filter((h) => K[h]?.kind === "B");
  const old = (h: string): boolean => dayOf(w.gates.get(h)!.first) <= w.quietFrom;
  return { candidates: b.filter(old), young: b.filter((h) => !old(h)), replay: q.filter((h) => K[h]?.kind === "A"), unknown: q.filter((h) => !K[h]) };
}

const M = (n: number): string => (n / 1e6).toFixed(2) + "M";
const mid = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), n = s.length; return !n ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

const rate = (n: number, of: number): string => (of ? `${(100 * n / of).toFixed(1)}%（${n}/${of}）` : "–（0 件）");
export function signalLines(s: Signals): string[] {
  return ["## 目安（毎週同じ物差し。言葉の一致で拾うので、大きさでなく向きを読む）", "", "| 目安 | この週 |", "|---|---|", `| 人が進み具合を聞いた割合（人の発言のうち） | ${rate(s.asked, s.owner)} |`,
    `| 許しか「進めて」の返事の割合（人の発言のうち） | ${rate(s.allowed, s.owner)} |`, `| その返事の前に待った時間の合計（1 回 8 時間まで。並行する会話は足す） | ${(s.waitMs / 3600_000).toFixed(1)} 時間 |`,
    `| 問いで終えた返事の割合 | ${rate(s.questions, s.replies)} |`, `| 道具が誤りを返した割合（結果のうち） | ${rate(s.errors, s.results)} |`, `| 門などが道具を止めた割合（結果のうち） | ${rate(s.stopped, s.results)} |`, ""];
}

export function table(w: Week, K: ReturnType<typeof kinds>): string {
  const L: string[] = [`# 部品の週の表 ${w.week} の週`, "", ...signalLines(w.signals)];
  const bodies = [...w.bodies].sort((a, b) => b[1].weight - a[1].weight), sum = bodies.reduce((s, [, b]) => s + b.weight, 0), once = bodies.filter(([, b]) => b.n === 1);
  L.push("## 体", "", "| 体 | 回 | 重み | 前置きの中央値 |", "|---|---|---|---|", `| 本体の会話 | ${w.main.n} | ${M(w.main.weight)} | ${Math.round(mid(w.main.pre))} |`,
    `| 子の合計 | ${bodies.reduce((s, [, b]) => s + b.n, 0)} | ${M(sum)} | |`, ...bodies.filter(([, b]) => b.n > 1).map(([k, b]) => `| ${k} | ${b.n} | ${M(b.weight)} | ${Math.round(mid(b.pre))} |`),
    //   Bodies named for one errand are one row; --json keeps each / 用ごとに名を付けて 1 回だけ起こした子は 1 行に。--json には 1 つずつ残る
    ...(once.length ? [`| 1 回だけの子（${once.length} 種） | ${once.length} | ${M(once.reduce((s, [, b]) => s + b.weight, 0))} | ${Math.round(mid(once.flatMap(([, b]) => b.pre)))} |`] : []), "");
  L.push("## 門", "", "| 門 | 種類 | 見た回 | 止め | 知らせ | うち子 | 止めの後の本体の 1 手 | 同じ呼び | 入力を変えた | 別の道具 | 次が無い | 続けて止まった |", "|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [h, g] of [...w.gates].filter(([, g]) => g.fires > 0).sort((a, b) => b[1].cost - a[1].cost || b[1].fires - a[1].fires)) {
    const a = w.after.get(h) ?? after0();
    L.push(`| ${h} | ${K[h]?.kind ?? "?"} | ${g.looked} | ${g.stops} | ${g.notes} | ${g.childStops} | ${M(g.cost)} | ${a.same} | ${a.changed} | ${a.other} | ${a.end} | ${a.chain} |`);
  }
  const q = quietGates(w, K), names = (v: string[]) => v.join("・") || "なし";
  const all = (f: (g: Gate) => number): number => [...w.gates.values()].reduce((s, g) => s + f(g), 0);
  L.push("", `止めの後ろの 5 列は、道具の呼びを止めた回だけ（ターンの終わりなどの止め ${w.noCall} 件は入らない）。門の名を引けなかった止め: ${w.after.get("?")?.denied ?? 0} 件。拒否と結べなかった道具の止め: ${w.spare} 件。子の止め: ${all((g) => g.childStops)} 件（1 手の重みに入れない）。本体の次の 1 手が見つからない止め: ${all((g) => g.unjoined)} 件。読めない台帳の行（全期間）: ${w.badRows}。`, "",
    "## 作法", "", "| 作法 | 読んだ回 |", "|---|---|", ...[...w.manners].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`), "",
    `## 静かな門（${w.quietFrom} から、止め・知らせ・落ちが 0）`, "",
    `- 引退の候補（B の門。誰が決めるかは docs/improvement-stages_ja.md に従う）: ${names(q.candidates)}`, `- まだ若い B の門（台帳に在るのが窓の途中から。候補にしない）: ${names(q.young)}`,
    `- 過去の事故を流し直す待ち（A の門。候補にしない）: ${names(q.replay)}`, `- 種類が data/gate_kinds.json に無い: ${names(q.unknown)}`, "");
  return L.join("\n");
}

export function main(argv: string[]): number {
  const known = new Set(["--week", "--quiet-weeks", "--guard", "--projects", "--json"]), a = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    if (!known.has(argv[i]) || argv[i + 1] === undefined) { console.error(`weekly_parts: ${argv[i]} が読めない（使い方は file の頭）`); return 2; }
    a.set(argv[i], argv[i + 1]);
  }
  const day = a.get("--week"), at = day === undefined ? monday(Date.now()) - 7 * DAY : Date.parse(`${day}T00:00:00+09:00`), quiet = Number(a.get("--quiet-weeks") ?? 4);
  if (Number.isNaN(at) || !Number.isInteger(quiet) || quiet < 1) { console.error("weekly_parts: --week は YYYY-MM-DD、--quiet-weeks は 1 以上の整数"); return 2; }
  const guard = a.get("--guard") ?? join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"), "peer-review", "guard.jsonl");
  const projects = a.get("--projects") ?? join(homedir(), ".claude", "projects");
  for (const p of [guard, projects]) if (!existsSync(p)) { console.error(`weekly_parts: ${p} が無い（0 件とは数えない）`); return 2; }
  let w: Week;
  try { w = countWeek(guard, projects, monday(at), quiet); } catch (e) { console.error(`weekly_parts: 読めない（0 件とは数えない）: ${e instanceof Error ? e.message : e}`); return 2; }
  const talks = w.main.n + [...w.bodies.values()].reduce((s, b) => s + b.n, 0), K = kinds();
  if (!w.rows || !talks) { console.error(`weekly_parts: ${w.week} の週に、台帳の行が ${w.rows}、会話の記録が ${talks}。0 件の表は出さない`); return 2; }
  const json = a.get("--json");
  if (json) writeFileSync(json, JSON.stringify({ ...w, gates: Object.fromEntries(w.gates), after: Object.fromEntries(w.after), manners: Object.fromEntries(w.manners),
    bodies: Object.fromEntries([...w.bodies].map(([k, b]) => [k, { n: b.n, weight: Math.round(b.weight), pre_median: mid(b.pre) }])),
    main: { n: w.main.n, weight: Math.round(w.main.weight), pre_median: mid(w.main.pre) }, quiet: quietGates(w, K) }, null, 1) + "\n");
  console.log(table(w, K));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
