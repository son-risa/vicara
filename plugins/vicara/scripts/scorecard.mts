#!/usr/bin/env node
// The scorecard of the gates: how often a stop was real, gate by gate, against the 70% bar (Exit Zero 3, 2026-11-19).
// 門の成績表: 止めた回のうち本物はどれだけか、門ごとに 70% の線と比べる（Exit Zero 3、2026-11-19）。
//
//   Why a tool (owner-san, 2026-11-19): "1 週間後の測り直しを成績表の器で作ってください". The first measurement (2026-11-18) was
//   hand-made: 30 stops per gate, drafted by a body, and hearsay was 4 of 30. A re-measurement by hand drifts (another seed, another
//   way to drop doubles), so the same three steps are kept here and run on every machine that has the gates.
//   器にする理由（オーナーさん、2026-11-19）。最初の測り（11-18）は手作りだった。手で測り直すと抜き方や二重の外し方がずれるので、
//   同じ 3 つの段をここに置き、門の入ったどの機械でも同じに走らせる。
//
//   **Judged where the records are gathered, in time** (owner-san, 2026-11-19): this time amate drafts its own share and sends only the
//   judgment and a reason; later the OSS sites send masked rows and the judging happens where they are gathered. So the steps are split:
//   `sample` runs where the log is, `table` runs anywhere on the drafts. `needed` in a draft names the fields the drafter missed, the
//   list of fields the send side may have to add (each one asked of owner-san, one at a time).
//   **将来は集めた先で判じる**（オーナーさん、2026-11-19）。だから段を分ける: `sample` は記録の在る所で、`table` は下書きが在ればどこでも。
//   下書きの `needed` は、判じるのに足りなかった欄。送る側に足すかもしれない欄の一覧になる（足すときは 1 つずつ伺う）。
//
//   Use / 使い方:
//     node scorecard.mts sample --from YYYY-MM-DD --to YYYY-MM-DD [--accepted <~/vicara-data/accepted>] [--machines <pc>,<pc>] [--by-model] … --out <dir>
//         **the default since 2026-12-15**: the collected audit logs, one folder per gate box (<dir>/<box>/, the box being the machine
//         name `table` takes); with --by-model the model comes from the same machine's <pc>-model box (scripts/accepted_log.mts).
//         The masked rows carry no kind D field (cmd, reason …): what a drafter misses goes into `needed`, as before
//         **2026-12-15 からの既定**: 集めた監査ログを門の置き場ごとに。--by-model のモデルは同じ機械の <pc>-model から。隠した行には D の欄
//         （cmd・reason など）が無い。下書きが足りない欄は、いままでどおり needed に書く
//     node scorecard.mts sample --log <guard.jsonl> --from YYYY-MM-DD --to YYYY-MM-DD [--n 30] [--min 50] [--seed S] --out <dir>
//         → <dir>/samples.jsonl (one stop per line) and <dir>/counts.json (stops per gate and rule)
//     node scorecard.mts sample … --by-model [--projects <~/.claude/projects>] --out <dir>
//         → the same two files per model, in <dir>/<main|sub>.<model>/ (PR 2 of the per-model review, 2026-11-25: up to 20 per gate and
//           model, so pass --n 20). The model is the main transcript's at the row's time, read as gate_rate.mts reads it; a row with
//           agent_id is "sub" and takes the model of its own record (subagents/agent-<agent_id>.jsonl, as gate_replay.mts reads it).
//           Each folder goes to `table` as its own --counts name
//         → モデルごとに同じ 2 つの file を <dir>/<main|sub>.<model>/ に（モデルごとの測り直しの PR 2。門×モデルごとに最大 20 件なので --n 20）。
//           モデルは行の時刻に本筋の会話の記録で使われていたもの（gate_rate.mts と同じ読み方）。agent_id のある行は sub で、モデルは子の記録
//           （subagents/agent-<agent_id>.jsonl。gate_replay.mts と同じ読み方）から引く
//     node scorecard.mts cards --drafts <name>=<drafts.jsonl> … [--per 5] [--seed S] --out <cards.jsonl>
//         → the cards owner-san marks: each line has "confirm": "" to be set to 本物 / 空振り / 判じられない
//     node scorecard.mts table --drafts <name>=<drafts.jsonl> … [--counts <name>=<counts.json> …] [--confirm <cards.jsonl>]
//                              [--bar 0.7] [--prev <table.json>] --out <table.json>  (a Markdown table is printed)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { at, epoch, lines as fileLines, modelTimeline, readTimelines, type Timeline } from "./gate_rate.mts";
import { subOf, transcripts } from "./gate_replay.mts";
import { ACCEPTED, boxes, dayFiles, modelOf, modelTimelines, type Box } from "./accepted_log.mts";

export type Row = Record<string, unknown>;
export type Draft = { id: string; gate: string; pattern?: string; draft: string; why?: string; source?: string; needed?: string[] };
export const REAL = "本物", FALSE = "空振り", UNKNOWN = "判じられない";

//   **dispatch rows are doubles** (amate, 2026-11-19: all 3,692 dispatch denies named a gate in `by`, and that gate wrote its own deny within
//   3 s), and an observe row did not stop anyone / dispatch の行は二重の記録、observe の行は誰も止めていない
export function isStop(r: Row): boolean {
  return r.decision === "deny" && r.hook !== "dispatch" && r.observe !== true;
}
const day = (r: Row): string => String(r.at ?? "").slice(0, 10);

/** A small seeded generator, so that the same seed draws the same stops on any machine / 同じ種なら、どの機械でも同じ回を抜く */
export function rng(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Draw n per gate (all of a gate with fewer), only gates with at least `min` stops / 門ごとに n 件（少なければ全部）。min 件以上の門だけ */
export function sample(lines: string[], from: string, to: string, n: number, min: number, seed: string, keep: (r: Row) => boolean = () => true):
  { picks: { id: string; gate: string; line: number; row: Row }[]; counts: Record<string, Record<string, number>> } {
  const byGate = new Map<string, { line: number; row: Row }[]>();
  const counts: Record<string, Record<string, number>> = {};
  lines.forEach((l, i) => {
    if (!l.includes('"deny"')) return;
    let r: Row;
    try { r = JSON.parse(l); } catch { return; }
    if (!isStop(r) || day(r) < from || day(r) > to || !keep(r)) return;
    const g = String(r.hook), rule = String(r.rule ?? "");
    (counts[g] ??= {})[rule] = (counts[g][rule] ?? 0) + 1;
    if (!byGate.has(g)) byGate.set(g, []);
    byGate.get(g)!.push({ line: i + 1, row: r });
  });
  const picks: { id: string; gate: string; line: number; row: Row }[] = [];
  for (const g of [...byGate.keys()].sort()) {
    const all = byGate.get(g)!;
    if (all.length < min) continue;
    const next = rng(`${seed}|${g}`);
    const pool = [...all];
    //   A partial Fisher-Yates: the first n of a shuffled pool / 混ぜた先頭の n 件
    for (let i = 0; i < Math.min(n, pool.length); i++) {
      const j = i + Math.floor(next() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (const p of pool.slice(0, n).sort((a, b) => a.line - b.line)) picks.push({ id: `${g}#${p.line}`, gate: g, line: p.line, row: p.row });
  }
  return { picks, counts };
}

/** Each subagent record's model timeline, keyed "<session>|<agent_id>", found and read as gate_replay.mts reads a subagent
 *  (<session>/subagents/agent-<id>.jsonl, under workflows too) / 子の記録ごとのモデルの移り。鍵は「会話|agent_id」。gate_replay.mts と同じ探し方・読み方 */
export function subTimelines(projects: string): Map<string, Timeline> {
  const out = new Map<string, Timeline>();
  for (const f of transcripts(projects).files) {
    const so = subOf(f);
    if (!so) continue;
    let seq: Timeline;
    try { seq = modelTimeline(fileLines(f)); } catch { continue; }
    if (seq.length) out.set(`${so.session}|${so.agentId}`, seq);
  }
  return out;
}

/** The model group of each stop row, "main.<model>" or "sub.<model>" (a row with agent_id). A main row takes the main transcript's model
 *  at the row's time; **a subagent's row takes its own record's** (<session>/subagents/agent-<agent_id>.jsonl, not the parent's: 11-25
 *  review); "unknown" when there is no record. Keyed by the row's JSON, since `sample` parses the line again (two equal rows fall
 *  in the same group anyway) / 止めた行ごとのモデルの組。本筋の行は行の時刻に本筋の記録で使われていたモデル、**子の行は子の記録のモデル**
 *  （親のではない。11-25 の査読）。記録が無ければ unknown。sample が行を読み直すので、鍵は行の JSON（同じ行は同じ組になる） */
export function byModel(lines: string[], tls: Map<string, Timeline>, subs: Map<string, Timeline> = new Map()): { get: (r: Row) => string | undefined; values: () => Iterable<string> } {
  return byModelWith(lines, (r) => {
    const sess = String(r.session ?? "");
    const tl = r.agent_id ? subs.get(`${sess}|${String(r.agent_id)}`) : tls.get(sess), t = epoch(r.at);
    return tl ? at(tl, t, tl[0][1]) : "unknown";
  });
}

/** byModel with the model read by `modelOf` (the collected logs give it from the <pc>-model box: accepted_log.mts's modelOf) /
 *  モデルの引き方を渡す byModel（集めた監査ログでは <pc>-model の置き場から） */
export function byModelWith(lines: string[], modelOf: (r: Row) => string): { get: (r: Row) => string | undefined; values: () => Iterable<string> } {
  const m = new Map<string, string>();
  for (const l of lines) {
    if (!l.includes('"deny"')) continue;
    let r: Row;
    try { r = JSON.parse(l); } catch { continue; }
    if (!isStop(r)) continue;
    const model = modelOf(r);
    m.set(rowKey(r), `${r.agent_id ? "sub" : "main"}.${model}`);
  }
  return { get: (r: Row) => m.get(rowKey(r)), values: () => m.values() };
}
const rowKey = (r: Row): string => JSON.stringify(r);

/** Wilson's 95% interval for k of n (a sample of 30 says little alone; the width is printed with it) / k/n の 95% の幅（ウィルソン） */
export function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, w = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - w), Math.min(1, c + w)];
}

export type Line = { machine: string; gate: string; stops: number | null; real: number; false_: number; unknown: number;
  confirmed: number; agree: number; precision: number | null; low: number; high: number; verdict: string; prev: number | null };

/** The table. A card owner-san marked wins over the draft of the same id; unmarked drafts count as drafted / 表。オーナーさんの判定は同じ id の下書きに勝つ */
export function table(drafts: Map<string, Draft[]>, counts: Map<string, Record<string, Record<string, number>>>,
  confirm: Map<string, string>, bar: number, prev: Line[] = []): Line[] {
  const out: Line[] = [];
  for (const [machine, ds] of drafts) {
    const gates = [...new Set(ds.map((d) => d.gate))].sort();
    for (const gate of gates) {
      let real = 0, false_ = 0, unknown = 0, confirmed = 0, agree = 0;
      for (const d of ds.filter((x) => x.gate === gate)) {
        const c = confirm.get(`${machine}:${d.id}`);
        const v = c || d.draft;
        if (c) { confirmed++; if (c === d.draft) agree++; }
        if (v === REAL) real++; else if (v === FALSE) false_++; else unknown++;
      }
      const judged = real + false_;
      const [low, high] = wilson(real, judged);
      const precision = judged ? real / judged : null;
      //   **Only the low end clears the bar** (a high draw of 30 must not reopen a stop) / 幅の下端が線を越えたときだけ「止めてよい」
      const verdict = precision === null ? "判じた件が無い" : low >= bar ? "止めてよい" : high < bar ? "直す候補" : "幅が線をまたぐ";
      const stops = Object.values(counts.get(machine)?.[gate] ?? {}).reduce((a, b) => a + b, 0) || null;
      const p = prev.find((x) => x.machine === machine && x.gate === gate);
      out.push({ machine, gate, stops, real, false_, unknown, confirmed, agree, precision, low, high, verdict, prev: p?.precision ?? null });
    }
  }
  return out;
}

const pct = (x: number | null): string => (x === null ? "—" : `${Math.round(x * 100)}%`);
export function markdown(lines: Line[], bar: number): string {
  const head = `| 機械 | 門 | 止めた回 | 本物 | 空振り | 判じられない | 本物の率 | 95% の幅 | ${pct(bar)} と比べて | 前回 | 確かめた（一致。カードは判じられないを先に選ぶので、一致の率は下書きの正答率ではない） |\n|---|---|---|---|---|---|---|---|---|---|---|`;
  return [head, ...lines.map((l) => `| ${l.machine} | ${l.gate} | ${l.stops ?? "—"} | ${l.real} | ${l.false_} | ${l.unknown} | ${pct(l.precision)} | ${pct(l.low)}〜${pct(l.high)} | ${l.verdict} | ${pct(l.prev)} | ${l.confirmed ? `${l.confirmed}（${l.agree}）` : "0（下書きだけ）"} |`)].join("\n");
}

/** Cards for owner-san: `per` drafts per machine and gate, the "判じられない" ones first (they need a person most) /
 *  判定カード: 機械と門ごとに per 件。「判じられない」を先に（人が要る） */
export function cards(drafts: Map<string, Draft[]>, per: number, seed: string): Row[] {
  const out: Row[] = [];
  for (const [machine, ds] of drafts) {
    for (const gate of [...new Set(ds.map((d) => d.gate))].sort()) {
      const next = rng(`${seed}|${machine}|${gate}`);
      const pool = ds.filter((d) => d.gate === gate).map((d) => ({ d, k: (d.draft === UNKNOWN ? 0 : 1) + next() }));
      pool.sort((a, b) => a.k - b.k);
      for (const { d } of pool.slice(0, per)) out.push({ key: `${machine}:${d.id}`, gate, pattern: d.pattern ?? "", draft: d.draft, why: d.why ?? "", confirm: "" });
    }
  }
  return out;
}

const jsonl = (p: string): Row[] => readFileSync(p, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
/** `name=path` pairs; a path without a name is "this". **The same name twice is refused** (a Map would keep only the last, silently) /
 *  名前=道 の組。名前の無い道は "this"。**同じ名前を 2 度渡すのは断る**（Map は黙って後勝ちにする） */
export function named(args: string[], flag: string): [string, string][] | string {
  const out: [string, string][] = [];
  args.forEach((a, i) => {
    if (a !== flag || !args[i + 1]) return;
    const s = args[i + 1], m = /^([A-Za-z0-9_.-]+)=(.+)$/u.exec(s);
    out.push(m ? [m[1], m[2]] : ["this", s]);
  });
  const dup = out.map(([k]) => k).find((k, i, all) => all.indexOf(k) !== i);
  return dup ? `${flag} に同じ名前 ${dup} が 2 度ある（file を分けたなら 1 つにまとめる）` : out;
}
const opt = (args: string[], flag: string, def: string): string => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const WORDS = new Set([REAL, FALSE, UNKNOWN]);
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
/** A whole number of at least `lo`, or null / lo 以上の整数でなければ null */
const whole = (s: string, lo: number): number | null => (/^\d+$/u.test(s) && +s >= lo ? +s : null);
const fail = (why: string): number => { process.stderr.write(why + "\n"); return 2; };

/** `sample` on the collected audit logs (the default since 2026-12-15): each gate box (<pc>, <pc>-maynae) of --accepted (default
 *  ~/vicara-data/accepted), narrowed by --machines, into <out>/<box>/ (per model group with --by-model, the model from the same machine's
 *  <pc>-model box). A pick's `source` is "<box>/<day>.jsonl:<line>"; its `line` counts within the box's files of the window /
 *  集めた監査ログで sample（2026-12-15 からの既定）: 門の置き場ごとに <out>/<置き場>/ へ（--by-model なら組ごと。モデルは同じ機械の
 *  <pc>-model から）。source は置き場・日・行。line は期間の file を続けて数えた行 */
function sampleAccepted(args: string[], from: string, to: string, n: number, min: number, out: string): number {
  const dir = opt(args, "--accepted", ACCEPTED), seed = opt(args, "--seed", from), byM = args.includes("--by-model");
  let bs: Box[];
  try { bs = boxes(dir, opt(args, "--machines", "").split(",").filter(Boolean)); } catch (e) { return fail((e as Error).message); }
  const tls = byM ? modelTimelines(dir, bs) : new Map<string, Timeline>();
  if (byM && !tls.size) process.stdout.write("モデルの行が無い（<機械>-model の置き場が空）: モデルは全部 unknown\n");
  for (const b of bs.filter((x) => x.kind === "gates")) {
    const all: string[] = [], where: string[] = [];
    for (const f of dayFiles(dir, b.box, from, to)) {
      let i = 0;
      for (const l of fileLines(f)) { all.push(l); where.push(`${b.box}/${basename(f)}:${++i}`); }
    }
    const put = (sub: string, keep?: (r: Row) => boolean, extra: Row = {}): void => {
      const r = sample(all, from, to, n, min, seed, keep);
      const picks = r.picks.map((p) => ({ ...p, ...extra, source: where[p.line - 1] }));
      mkdirSync(join(out, b.box, sub), { recursive: true });
      writeFileSync(join(out, b.box, sub, "samples.jsonl"), picks.map((p) => JSON.stringify(p)).join("\n") + (picks.length ? "\n" : ""));
      writeFileSync(join(out, b.box, sub, "counts.json"), JSON.stringify(r.counts, null, 1) + "\n");
      process.stdout.write(`${b.box}${sub ? " " + sub : ""}: 抜いた ${picks.length} 件 ／ 止めた回の門 ${Object.keys(r.counts).length}（${from}〜${to}）\n`);
    };
    if (!byM) { put(""); continue; }
    const groups = byModelWith(all, (r) => modelOf(tls, b.pc, r));
    for (const g of [...new Set(groups.values())].sort()) put(g, (row) => groups.get(row) === g, { model: g });
  }
  return 0;
}

export function main(argv: string[]): number {
  const [cmd, ...args] = argv;
  if (!["sample", "cards", "table"].includes(cmd)) return fail("段は sample・cards・table / the steps are sample, cards and table");
  const out = opt(args, "--out", "");
  if (!out) return fail("--out が要る / --out is needed");
  if (cmd === "sample") {
    const log = opt(args, "--log", ""), from = opt(args, "--from", ""), to = opt(args, "--to", "");
    if (!from || !to) return fail("--from・--to が要る / --from and --to are needed");
    //   Dates are compared as text, so 2026-11-1 would drop 11-02..11-09 / 日付は字で比べるので、0 埋めの無い日付は範囲を欠く
    if (!DATE.test(from) || !DATE.test(to)) return fail("--from・--to は YYYY-MM-DD / --from and --to are YYYY-MM-DD");
    const n = whole(opt(args, "--n", "30"), 1), min = whole(opt(args, "--min", "50"), 0);
    if (n === null || min === null) return fail("--n は 1 以上、--min は 0 以上の整数 / --n and --min are whole numbers");
    //   **The collected audit logs are the default** (2026-12-15): without --log, each gate box of ~/vicara-data/accepted/ is sampled on its
    //   own into <out>/<box>/, the box being the machine name `table` takes / **集めた監査ログが既定**（2026-12-15）: --log が無ければ、
    //   集めた監査ログの門の置き場ごとに <out>/<置き場>/ へ抜く。置き場の名が table の機械の名になる
    if (!log) return sampleAccepted(args, from, to, n, min, out);
    const all = readFileSync(log, "utf-8").split("\n");
    if (args.includes("--by-model")) {
      const projects = opt(args, "--projects", join(homedir(), ".claude", "projects"));
      const groups = byModel(all, readTimelines(projects), subTimelines(projects));
      for (const g of [...new Set(groups.values())].sort()) {
        const r = sample(all, from, to, n, min, opt(args, "--seed", from), (row) => groups.get(row) === g);
        mkdirSync(join(out, g), { recursive: true });
        writeFileSync(join(out, g, "samples.jsonl"), r.picks.map((p) => JSON.stringify({ ...p, model: g })).join("\n") + (r.picks.length ? "\n" : ""));
        writeFileSync(join(out, g, "counts.json"), JSON.stringify(r.counts, null, 1) + "\n");
        process.stdout.write(`${g}: 抜いた ${r.picks.length} 件 ／ 止めた回 ${Object.entries(r.counts).map(([k, v]) => k + " " + Object.values(v).reduce((a, b) => a + b, 0)).join("・")}\n`);
      }
      return 0;
    }
    const r = sample(all, from, to, n, min, opt(args, "--seed", from));
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "samples.jsonl"), r.picks.map((p) => JSON.stringify(p)).join("\n") + (r.picks.length ? "\n" : ""));
    writeFileSync(join(out, "counts.json"), JSON.stringify(r.counts, null, 1) + "\n");
    process.stdout.write(`抜いた ${r.picks.length} 件 ／ 門 ${new Set(r.picks.map((p) => p.gate)).size} ／ 止めた回の門 ${Object.keys(r.counts).length}（${from}〜${to}）\n`);
    return 0;
  }
  const dn = named(args, "--drafts");
  if (typeof dn === "string") return fail(dn);
  const drafts = new Map<string, Draft[]>(dn.map(([k, p]) => [k, jsonl(p) as Draft[]]));
  if (!drafts.size) return fail("--drafts が要る / --drafts is needed");
  //   A draft outside the 3 words would fall into 判じられない silently / 3 語のほかの下書きは黙って「判じられない」に落ちる
  for (const [k, ds] of drafts) {
    const bad = ds.filter((d) => !WORDS.has(d.draft));
    if (bad.length) return fail(`${k} の下書き ${bad.length} 件の draft が 本物・空振り・判じられない のどれでもない（例: ${bad[0].id}）`);
  }
  if (cmd === "cards") {
    const per = whole(opt(args, "--per", "5"), 1);
    if (per === null) return fail("--per は 1 以上の整数 / --per is a whole number");
    const cs = cards(drafts, per, opt(args, "--seed", "cards"));
    writeFileSync(out, cs.map((c) => JSON.stringify(c)).join("\n") + "\n");
    process.stdout.write(`カード ${cs.length} 枚 → ${out}（confirm に 本物 / 空振り / 判じられない を入れる。table でも --drafts は同じ名前で渡す）\n`);
    return 0;
  }
  const barS = opt(args, "--bar", "0.7"), bar = +barS;
  //   --bar 70 (meant as %) would make every gate a fix candidate / % のつもりの 70 は、全部の門を「直す候補」にする
  if (!/^(?:0?\.\d+|1(?:\.0+)?)$/u.test(barS) || bar <= 0) return fail("--bar は 0 より大きく 1 以下の小数（70% なら 0.7）");
  const cn = named(args, "--counts");
  if (typeof cn === "string") return fail(cn);
  const counts = new Map(cn.map(([k, p]) => [k, JSON.parse(readFileSync(p, "utf-8"))]));
  const confirm = new Map<string, string>();
  for (const [, p] of (named(args, "--confirm") as [string, string][])) {
    for (const c of jsonl(p)) {
      const v = String(c.confirm ?? "").trim();
      if (!v) continue;
      if (!WORDS.has(v)) return fail(`判定 ${String(c.key)} の confirm「${v}」が 本物・空振り・判じられない のどれでもない`);
      confirm.set(String(c.key), v);
    }
  }
  //   A card whose key meets no draft (another machine name in table than in cards) is said, not dropped silently /
  //   どの下書きにも当たらない判定（cards と table で機械の名前が違う など）は、黙って捨てずに数を言う
  const ids = new Set([...drafts].flatMap(([k, ds]) => ds.map((d) => `${k}:${d.id}`)));
  const lost = [...confirm.keys()].filter((k) => !ids.has(k));
  const prevP = opt(args, "--prev", "");
  if (prevP && !existsSync(prevP)) return fail(`--prev の ${prevP} が無い`);
  const prev: Line[] = prevP ? JSON.parse(readFileSync(prevP, "utf-8")).lines : [];
  const lines = table(drafts, counts, confirm, bar, prev);
  writeFileSync(out, JSON.stringify({ bar, lines, lost }, null, 1) + "\n");
  process.stdout.write(markdown(lines, bar) + "\n");
  if (lost.length) process.stdout.write(`**どの下書きにも当たらなかった判定 ${lost.length} 件**（例: ${lost[0]}）。--drafts の名前を cards のときと揃える\n`);
  return 0;
}

const isMain = (() => { try { return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) process.exit(main(process.argv.slice(2)));
