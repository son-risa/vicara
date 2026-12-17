// **Gate rates per model** — count, per gate, how often it stopped while each model drove the main thread, and split by the gate's own
// version so a change of the model is told apart from a change of the gate (2026-11-24, owner's request; the first design was checked
// with Fable 5.2: handoff 2026-11-24-maynae-モデルごとの測り直しと退役の候補の設計.md). PR 1 of 3: it prints a table and decides nothing.
// **門ごとの止めた率をモデルごとに** —— 本筋を動かしていたモデルごとに、門が何回止めたかを数える。門の版（門の file の最後の直し）でも分け、
// モデルが替わったせいと門を直したせいを分けられるようにする（2026-11-24、オーナーさんの依頼。最初の設計は Fable 5.2 にも聞いた）。3 本の PR の 1 本目: 表を出すだけで、何も決めない。
//
//   What is counted / 何を数えるか:
//     target   rows where the gate looked at the call: pass + note + deny (skip and idle are calls outside the gate's concern; counting them
//              made a model that calls more tools look better. Fable found it, 11-24: skip was 56% of the ledger)
//              門が対象として見た回: pass＋note＋deny（skip と idle は門の対象外。分母に入れると道具を多く呼ぶモデルほど率が低く見えた）
//     deny     the stops / 止めた回
//     actor    main thread or a subagent (a row with agent_id). A subagent may run another model, so it is its own column
//              本筋か子の体か（agent_id のある行）。子は別のモデルのことがあるので別の列
//     model    the main transcript's model at the row's time (~/.claude/projects/*/<session>.jsonl, assistant rows' "model")
//              行の時刻に本筋の会話の記録で使われていたモデル
//     gatever  the last commit on main that touched the gate's own file, at the plugin version in effect (dispatch's gate_version rows,
//              written since 2026-10-01). Changes of hooks/lib are not followed. "-" before the first gate_version row, "?" for a version
//              not on main. A rename with the same contents counts as a new version.
//              / その時に効いていた版で、門の file（と packages/core/src/<名>-gate.ts の芯）を最後に直した main の commit。lib の直しは追わない。中身が同じ改名も新しい版に数える
//     observe  rows written in observe mode are left out (they did not stop) / 記録だけの行は除く
//   Old decision words (before 2026-08-31) are read through evals/ledger_names.mts; rows it cannot place are counted as "unknown".
//   古い判定の綴りは ledger_names.mts の表で読み替える。置けない行は unknown として数える。
//
//   Usage / 使い方:
//     node plugins/vicara/scripts/gate_rate.mts [--accepted <~/vicara-data/accepted>] [--machines <pc>,<pc>] [--out <json>]
//                                               [--compare <model>,<model>] [--min-target 300] [--min-days 14]
//         **the default since 2026-12-15**: the collected audit logs of every machine (scripts/accepted_log.mts). The model comes from
//         the <pc>-model boxes (a subagent's row takes its own model); the gate version is the plugin version's pseudonym
//         **2026-12-15 からの既定**: 全部の機械の集めた監査ログ。モデルは <pc>-model の置き場から（子の行は子のモデル）。門の版はプラグインの版の仮名
//     node plugins/vicara/scripts/gate_rate.mts [--ledger <guard.jsonl>] [--projects <dir>] [--repo <dir>] [--out <json>]
//         this machine's own log and conversation records, as before (either flag chooses it) / この機械の台帳と会話の記録（どちらかの旗で選ぶ）
//                                               [--compare <model>,<model>] [--min-target 300] [--min-days 14]
//     node plugins/vicara/scripts/gate_rate.mts --merge <machine>=<json> --merge <machine>=<json> … [--compare …] [--min-target …] [--min-days …]
//         adds the --out files of several machines: numerators and denominators are summed (rates are never averaged), days are the
//         union of the dated lists (a day on both machines counts once), and a B gate is "comparable" only when every machine ran it under
//         the new model (PR 3 of the per-model review, 2026-11-26)
//         各機の --out を足し合わせる。分子と分母のまま足し（率どうしは足さない）、日は日付の一覧の和（両機の同じ日は 1 日）。B 種は、どの機でも新しい
//         モデルで走っていて初めて「比べられる」（モデルごとの測り直しの PR 3、2026-11-26）
import { closeSync, openSync, readFileSync, readSync, readdirSync, writeFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { table, WORDS } from "../evals/ledger_names.mts";
import { ACCEPTED, boxes, boxLines, modelOf, modelTimelines } from "./accepted_log.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const KINDS_PATH = join(HERE, "..", "data", "gate_kinds.json");

type Row = Record<string, unknown>;
export type Timeline = [number, string][];   // sorted (epoch ms, value) / 時刻順の（時刻, 値）

/** "2026-10-01T03:44:37+0900" or "...Z" → epoch ms; NaN when it cannot be read / 時刻を数に。読めなければ NaN */
export function epoch(s: unknown): number {
  if (typeof s !== "string") return NaN;
  return Date.parse(s.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
}

/** The model family, newest names first so "opus-5-5" is not read as "opus-5" / モデルの系統。長い名前から当てる */
export function family(m: string): string {
  for (const k of ["fable-5-2", "fable-5-1", "fable-5", "opus-5-5", "opus-5", "sonnet-5-5", "sonnet-5", "haiku"]) if (m.includes(k)) return k;
  return "other";
}

/** The value in effect at time t: the last entry at or before t; `before` when t is earlier than all / 時刻 t に効いていた値 */
export function at(tl: Timeline, t: number, before: string): string {
  let lo = 0, hi = tl.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (tl[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans < 0 ? before : tl[ans][1];
}

/** Model timeline of one transcript's text: a point each time the assistant's model changes / 会話の記録 1 本のモデルの移り */
export function modelTimeline(text: string | Iterable<string>): Timeline {
  const out: Timeline = [];
  let last = "";
  for (const line of typeof text === "string" ? text.split("\n") : text) {
    if (!line.includes('"type":"assistant"') || !line.includes('"model":"claude-')) continue;
    const m = /"model":"(claude-[a-z0-9.-]+)"/.exec(line), t = /"timestamp":"([0-9T:.\-]+Z?)"/.exec(line);
    if (!m || !t) continue;
    const e = epoch(t[1].endsWith("Z") ? t[1] : t[1] + "Z");
    if (Number.isNaN(e)) continue;
    const f = family(m[1]);
    if (f !== last) { out.push([e, f]); last = f; }
  }
  return out;
}

/** The lines of a file, read 8 MB at a time (amate's ledger is over 512 MB, longer than one string can be; 11-24) /
 *  file の行を 8 MB ずつ読む（amate の台帳は 512 MB を超え、文字列 1 本に入らない。11-24） */
export function* lines(path: string): Generator<string> {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(8 << 20);
    let rest = Buffer.alloc(0), n: number;
    while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) {
      let chunk = Buffer.concat([rest, buf.subarray(0, n)]), i: number;
      while ((i = chunk.indexOf(10)) >= 0) { yield chunk.subarray(0, i).toString("utf8"); chunk = chunk.subarray(i + 1); }
      rest = Buffer.from(chunk);
    }
    if (rest.length) yield rest.toString("utf8");
  } finally { closeSync(fd); }
}

/** Top-level transcripts only (a subagent's transcript sits one folder deeper) / 本筋の記録だけ（子の記録は 1 段深い） */
export function readTimelines(projects: string): Map<string, Timeline> {
  const tl = new Map<string, Timeline>();
  let dirs: string[] = [];
  try { dirs = readdirSync(projects); } catch { return tl; }
  for (const d of dirs) {
    let files: string[] = [];
    try { files = readdirSync(join(projects, d)).filter((f) => f.endsWith(".jsonl")); } catch { continue; }
    for (const f of files) {
      let seq: Timeline;
      try { seq = modelTimeline(lines(join(projects, d, f))); } catch { continue; }
      if (seq.length) tl.set(f.slice(0, -6), seq);
    }
  }
  return tl;
}

/** The six-word decision of a row; old words through the ledger_names table; "unknown" when it cannot be placed /
 *  行の 6 語の判定。古い綴りは表で読み替える。置けなければ unknown */
export function word(r: Row, byOld: Map<string, string>): string {
  const d = String(r.decision ?? "");
  if (WORDS.includes(d)) return d;
  const hook = String(r.hook ?? ""), rule = r.rule;
  const [pt, cr] = table();
  if (rule !== undefined && rule !== null) {
    const e = pt[`${hook}/${rule}`] || cr[String(rule)];
    if (e && e["旧名"] === d) return e.decision;
  }
  return byOld.get(`${hook}/${d}`) ?? "unknown";
}

/** hook/old name → word, from the table; an old name used by two words of the same gate is left out / 旧名 → 語。曖昧なものは入れない */
export function oldWords(): Map<string, string> {
  const m = new Map<string, string>(), bad = new Set<string>();
  const [pt] = table();
  for (const [k, e] of Object.entries(pt)) {
    const key = `${k.split("/")[0]}/${e["旧名"]}`;
    if (m.has(key) && m.get(key) !== e.decision) bad.add(key);
    m.set(key, e.decision);
  }
  for (const k of bad) m.delete(k);
  return m;
}

/** old name → the one gate that used it; names used by two gates are left out / 旧名 → それを使った唯一の門 */
export function oldHooks(): Map<string, string> {
  const m = new Map<string, string>(), bad = new Set<string>();
  const [pt] = table();
  for (const [k, e] of Object.entries(pt)) {
    const h = k.split("/")[0], n = String(e["旧名"]);
    if (m.has(n) && m.get(n) !== h) bad.add(n);
    m.set(n, h);
  }
  for (const n of bad) m.delete(n);
  return m;
}

/** For each gate, its own versions along main: [position on first-parent main (0 = oldest), short sha] /
 *  門ごとに、main の上での自分の file の直し。古い順の位置と短い sha */
export function gateHistory(repo: string): { pos: Map<string, number>; changes: Map<string, [number, string][]> } {
  const pos = new Map<string, number>(), changes = new Map<string, [number, string][]>();
  const r = spawnSync("git", ["-C", repo, "log", "--first-parent", "--reverse", "--format=@%H", "--name-only", "origin/main"],
    { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) return { pos, changes };
  let i = -1, sha = "";
  for (const line of r.stdout.split("\n")) {
    if (line.startsWith("@")) { i++; sha = line.slice(1); pos.set(sha.slice(0, 12), i); continue; }
    //   the gate's file under hooks/, or its core under packages/core/src/<name>-gate.ts (npm-age-gate.ts is npm-age-guard's core; review 11-24)
    //   or, since 2026-12-02, hooks/lib/<name>-gate.mts (npm-age-gate.mts moved there to match maynae)
    //   hooks/ の門の file か、packages/core/src/<名>-gate.ts の芯（npm-age-gate.ts は npm-age-guard の芯。査読 11-24）。
    //   2026-12-02 からは hooks/lib/<名>-gate.mts も（npm-age-gate.mts を maynae にそろえてそこへ移した）
    let g: string;
    if (line && /\/hooks\/[^/]+\.(mts|py|ts)$/.test(line)) g = basename(line).replace(/\.(mts|py|ts)$/, "").replace(/_/g, "-");
    else if (line && /^packages\/core\/src\/[^/]+-gate\.ts$/.test(line)) g = basename(line).replace(/-gate\.ts$/, "-guard");
    else if (line && /\/hooks\/lib\/[^/]+-gate\.mts$/.test(line)) g = basename(line).replace(/-gate\.mts$/, "-guard");
    else continue;
    const c = changes.get(g) ?? [];
    if (!c.length || c[c.length - 1][0] !== i) c.push([i, sha.slice(0, 9)]);
    changes.set(g, c);
  }
  return { pos, changes };
}

/** The gate's own version in effect when the plugin was at `plugin` (a 12-char sha) / プラグインがその版のときの、門の版 */
export function gateVersionAt(gate: string, plugin: string, h: ReturnType<typeof gateHistory>): string {
  if (plugin === "-") return "-";
  const p = h.pos.get(plugin.slice(0, 12));
  if (p === undefined) return "?";
  const c = h.changes.get(gate) ?? [];
  let v = "-";
  for (const [i, s] of c) { if (i <= p) v = s; else break; }
  return v;
}

export type Cell = { target: number; deny: number; note: number; outside: number; crash: number; unknown: number; days: Set<string> };
const cell = (): Cell => ({ target: 0, deny: 0, note: 0, outside: 0, crash: 0, unknown: 0, days: new Set() });

/** Count the ledger's rows into cells keyed hook|actor|model|gatever / 台帳の行を「門|本筋か子|モデル|門の版」ごとに数える */
export function tally(lines: Iterable<string>, modelAt: (session: string, t: number, row: Row) => string,
  gateVer: (gate: string, t: number) => string): { cells: Map<string, Cell>; dropped: Record<string, number> } {
  const cells = new Map<string, Cell>(), dropped: Record<string, number> = { bad: 0, dispatch: 0, no_hook: 0, observe: 0, bad_time: 0 };
  const byOld = oldWords(), hookOf = oldHooks();
  for (const line of lines) {
    if (!line.trim()) continue;
    let r: Row;
    try { r = JSON.parse(line); } catch { dropped.bad++; continue; }
    if (!r || typeof r !== "object") { dropped.bad++; continue; }
    //   A row from before the hook column: its old decision word names one gate when only one gate used it (verify_asleep →
    //   verify-guard); otherwise it is counted as no_hook, printed under the table (review 11-24: 7,143 such rows were dropped unseen)
    //   hook の欄より前の行: 古い判定の綴りを使った門が 1 本だけなら、その門の行と読む。そうでなければ no_hook として表の下に出す
    let hook = typeof r.hook === "string" ? r.hook : "";
    if (!hook) hook = hookOf.get(String(r.decision ?? "")) ?? "";
    if (hook === "dispatch") { dropped.dispatch++; continue; }
    if (!hook) { dropped.no_hook++; continue; }
    if (r.observe === true) { dropped.observe++; continue; }
    const t = epoch(r.at);
    if (Number.isNaN(t)) { dropped.bad_time++; continue; }
    const actor = r.agent_id ? "sub" : "main";
    const model = modelAt(String(r.session ?? ""), t, r);
    const gv = gateVer(hook, t);
    const k = [hook, actor, model, gv].join("|");
    const c = cells.get(k) ?? cell();
    const w = word({ ...r, hook }, byOld);
    if (w === "deny") { c.deny++; c.target++; }
    else if (w === "pass") c.target++;
    else if (w === "note") { c.note++; c.target++; }
    else if (w === "skip" || w === "idle") c.outside++;
    else if (w === "crash") c.crash++;
    else c.unknown++;
    c.days.add(String(r.at).slice(0, 10));
    cells.set(k, c);
  }
  return { cells, dropped };
}

/** The plugin version timeline from dispatch's gate_version rows / dispatch の gate_version の行から、プラグインの版の移り */
export function pluginTimeline(lines: Iterable<string>): Timeline {
  const tl: Timeline = [];
  for (const line of lines) {
    if (!line.includes('gate_version')) continue;
    try {
      const r = JSON.parse(line);
      if (r.hook === "dispatch" && r.rule === "gate_version" && typeof r.version === "string") {
        const t = epoch(r.at);
        if (!Number.isNaN(t)) tl.push([t, r.version]);
      }
    } catch { /* skip */ }
  }
  return tl.sort((a, b) => a[0] - b[0]);
}

export function kinds(path: string = KINDS_PATH): Record<string, { kind: string; nudge?: boolean }> {
  return JSON.parse(readFileSync(path, "utf8")).gates;
}

/** Sum cells over the keys that pass `keep` into hook|actor|model / 条件に合う欄を「門|本筋か子|モデル」に足し合わせる */
export function rollup(cells: Map<string, Cell>, keep: (hook: string, actor: string, model: string, gv: string) => boolean): Map<string, Cell> {
  const out = new Map<string, Cell>();
  for (const [k, c] of cells) {
    const [hook, actor, model, gv] = k.split("|");
    if (!keep(hook, actor, model, gv)) continue;
    const key = [hook, actor, model].join("|");
    const o = out.get(key) ?? cell();
    o.target += c.target; o.deny += c.deny; o.note += c.note; o.outside += c.outside; o.crash += c.crash; o.unknown += c.unknown;
    for (const d of c.days) o.days.add(d);
    out.set(key, o);
  }
  return out;
}

/** The main thread's counts, only for the gate versions both models ran under (so a change of the gate is not read as a change of the
 *  model). Empty for a gate whose every version ran under one model only. / 両方のモデルが同じ門の版で走った回だけの本筋の数（門の直しを
 *  モデルの違いと読まないため）。どの版も片方のモデルだけで走った門は空 */
export function sameVersion(cells: Map<string, Cell>, ma: string, mb: string): Map<string, Cell> {
  const seen = new Map<string, Set<string>>();
  for (const [k, c] of cells) {
    const [hook, actor, model, gv] = k.split("|");
    if (actor !== "main" || c.target === 0 || gv === "-" || gv === "?") continue;
    const s = seen.get(hook + "|" + gv) ?? new Set();
    s.add(model); seen.set(hook + "|" + gv, s);
  }
  const both = new Set<string>();
  for (const [k, s] of seen) if (s.has(ma) && s.has(mb)) both.add(k);
  return rollup(cells, (h, a, _m, gv) => a === "main" && both.has(h + "|" + gv));
}

/** Read the --out files of several machines into one set of cells, and which machines each hook|actor|model was seen on (target > 0).
 *  A file whose days are a count (written before PR 3) cannot be unioned and is refused. / 各機の --out を 1 つの欄の組に読み、門|本筋か子|モデルが
 *  どの機で見えたか（対象 > 0）も返す。日が数のままの file（PR 3 より前の形）は和を取れないので断る */
export function mergeOuts(inputs: [string, string][]): { cells: Map<string, Cell>; seen: Map<string, Set<string>>; dropped: Record<string, Record<string, number>> } {
  const cells = new Map<string, Cell>(), seen = new Map<string, Set<string>>(), dropped: Record<string, Record<string, number>> = {};
  //   the same machine or file twice doubles every count while the rates and the days stay the same, so nothing in the table shows it
  //   (review 11-26) / 同じ機や同じ file を 2 回渡すと、率と日は変わらず数だけ 2 倍になり、表からは見えない（査読 11-26）
  const names = new Set<string>(), paths = new Set<string>();
  for (const [name, path] of inputs) {
    const real = realpathSync(path);
    if (names.has(name) || paths.has(real)) throw new Error(`--merge: ${name}=${path} is given twice / 同じ機か同じ file を 2 回渡している`);
    names.add(name); paths.add(real);
  }
  for (const [name, path] of inputs) {
    const j = JSON.parse(readFileSync(path, "utf8"));
    //   a merged file has lost which machine each row came from, so merging it again would skip the every-machine check (review 11-26)
    //   合わせた file はどの機の行かを失っているので、もう一度合わせると「どの機でも」の確かめが効かない（査読 11-26）
    if (j.machines) throw new Error(`${path}: a merged file (${j.machines.join("・")}); merge the machines' own files / 合わせた file。各機の file を渡す`);
    const col = (c: string) => { const i = j.columns.indexOf(c); if (i < 0) throw new Error(`${path}: no column ${c}`); return i; };
    const [ih, ia, im, ig, it, id, ino, io, ic, iu, iy] = ["hook", "actor", "model", "gatever", "target", "deny", "note", "outside", "crash", "unknown", "days"].map(col);
    for (const r of j.rows) {
      if (!Array.isArray(r[iy])) throw new Error(`${path}: days is a count, not a list of dates — write it again with this version's --out / 日が数のまま。いまの版の --out で取り直す`);
      for (const i of [it, id, ino, io, ic, iu]) if (!Number.isInteger(r[i]) || r[i] < 0) throw new Error(`${path}: ${j.columns[i]} is not a count: ${JSON.stringify(r[i])} / 数でない`);
      const k = [r[ih], r[ia], r[im], r[ig]].join("|");
      const o = cells.get(k) ?? cell();
      o.target += r[it]; o.deny += r[id]; o.note += r[ino]; o.outside += r[io]; o.crash += r[ic]; o.unknown += r[iu];
      for (const d of r[iy]) o.days.add(d);
      cells.set(k, o);
      if (r[it] > 0) { const sk = [r[ih], r[ia], r[im]].join("|"); const s = seen.get(sk) ?? new Set(); s.add(name); seen.set(sk, s); }
    }
    dropped[name] = j.dropped ?? {};
  }
  return { cells, seen, dropped };
}

/** The gate version of a collected row. Since 2026-12-15 the version goes raw (kind ver: 7 to 40 lowercase hex, or vX.Y.Z) and is
 *  used whole, so v0.65.134 and v0.65.137 stay apart. Rows from before were a 16-hex pseudonym, kept as before: "p:" + 8. A raw head
 *  of exactly 16 hex cannot be told from a pseudonym and is cut the same way; today's raw heads are 12 hex /
 *  集めた行の門の版。2026-12-15 から版は生で届く（種類 ver: 小文字の 16 進 7〜40 字か vX.Y.Z）ので全部を使い、v0.65.134 と v0.65.137 を
 *  分ける。それより前の行は 16 字の仮名で、今までどおり "p:" と 8 字。ちょうど 16 字の生の頭は仮名と見分けられず同じく切る（今の生の頭は 12 字） */
export function acceptedVersion(p: string): string {
  if (p === "-") return "-";
  return /^[0-9a-f]{16}$/u.test(p) ? "p:" + p.slice(0, 8) : p;
}

/** Count the collected audit logs (2026-12-15, the default): each gate box is tallied on its own, with its plugin timeline and the
 *  models of its machine's <pc>-model box, then added up as --merge adds machines (a box of the OSS maynae plugin counts for its pc).
 *  The gate version is the plugin version as sent (acceptedVersion) /
 *  集めた監査ログを数える（2026-12-15 からの既定）。門の置き場ごとに、その置き場のプラグインの版の移りと、同じ機械の <pc>-model のモデルで
 *  数え、--merge と同じく足す（OSS maynae の置き場はその pc の分）。門の版は送られてきたプラグインの版（acceptedVersion） */
export function fromAccepted(dir: string, machines: string[] = []): { cells: Map<string, Cell>; seen: Map<string, Set<string>>;
  dropped: Record<string, Record<string, number>>; names: string[]; models: number } {
  const bs = boxes(dir, machines), tls = modelTimelines(dir, bs);
  const cells = new Map<string, Cell>(), seen = new Map<string, Set<string>>(), dropped: Record<string, Record<string, number>> = {};
  for (const b of bs.filter((x) => x.kind === "gates")) {
    const ptl = pluginTimeline(boxLines(dir, b.box));
    const gateVer = (_g: string, t: number) => acceptedVersion(at(ptl, t, "-"));
    const r = tally(boxLines(dir, b.box), (_s, _t, row) => modelOf(tls, b.pc, row), gateVer);
    for (const [k, c] of r.cells) {
      const o = cells.get(k) ?? cell();
      o.target += c.target; o.deny += c.deny; o.note += c.note; o.outside += c.outside; o.crash += c.crash; o.unknown += c.unknown;
      for (const d of c.days) o.days.add(d);
      cells.set(k, o);
      if (c.target > 0) { const sk = k.split("|").slice(0, 3).join("|"); const s = seen.get(sk) ?? new Set(); s.add(b.pc); seen.set(sk, s); }
    }
    dropped[b.box] = r.dropped;
  }
  const names = [...new Set(bs.filter((x) => x.kind === "gates").map((x) => x.pc))];
  return { cells, seen, dropped, names, models: tls.size };
}

/** The status of a B gate under a model: too few to judge, or comparable / B 種の門の状態: 数が足りない／比べられる */
export function status(kind: string, c: Cell | undefined, minTarget: number, minDays: number, nudge = false, missing: string[] = []): string {
  if (kind !== "B") return kind === "A" ? "A（退役の候補にしない）" : "C（数えるだけ）";
  //   a nudge stops nothing, so its rate is always 0 and says nothing; it is judged by its paired gate (review 11-24)
  //   促しは止めないので率はいつも 0 で何も言わない。対になる門で見る（査読 11-24）
  if (nudge) return "促し（対になる門で見る）";
  if (!c || c.target < minTarget || c.days.size < minDays) return "数が足りない";
  //   the design's "both machines": a machine that never ran the gate under the model leaves it uncompared / 設計の「2 台とも」: そのモデルで門が走っていない機があれば比べない
  if (missing.length) return `走っていない: ${missing.join("・")}`;
  return "比べられる";
}

function main(argv: string[]): number {
  const opt = (name: string, dflt: string) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
  const ledger = opt("--ledger", join(homedir(), ".local", "state", "peer-review", "guard.jsonl"));
  const projects = opt("--projects", join(homedir(), ".claude", "projects"));
  const repo = opt("--repo", join(HERE, "..", "..", ".."));
  const out = opt("--out", "");
  const [ma, mb] = opt("--compare", "opus-5,opus-5-5").split(",");
  const minTarget = Number(opt("--min-target", "300")), minDays = Number(opt("--min-days", "14"));

  const merges = argv.flatMap((a, i) => a === "--merge" && argv[i + 1] ? [argv[i + 1]] : []);
  if (merges.length) {
    const inputs = merges.map((m): [string, string] => { const i = m.indexOf("="); if (i <= 0) throw new Error(`--merge wants <machine>=<json>: ${m}`); return [m.slice(0, i), m.slice(i + 1)]; });
    const { cells, seen, dropped } = mergeOuts(inputs);
    if (argv.includes("--ledger") || argv.includes("--projects")) throw new Error("--merge reads the machines' --out files; --ledger and --projects are not read with it / --merge と一緒には読まない");
    const names = inputs.map(([n]) => n);
    //   both columns must be counted on the same machines: an old model seen on one machine only set against a new model summed over two
    //   compares different worlds (review 11-26) / 2 つの列は同じ機の組で数えたものでなければ比べない。片方の機だけの旧モデルと 2 台分の新モデルは数えた世界が違う（査読 11-26）
    const lacks = (h: string) => [ma, mb].flatMap((m) => names.filter((n) => !seen.get(`${h}|main|${m}`)?.has(n)).map((n) => `${n} の ${m}`));
    report(cells, ma, mb, minTarget, minDays, lacks);
    console.log("合わせた機 / machines:", names.join("・"), " 除いた行 / dropped:", JSON.stringify(dropped));
    if (out) writeOut(out, cells, dropped, names);
    return 0;
  }

  //   **The collected audit logs are the default** (2026-12-15). --ledger or --projects reads this machine's own log and conversation
  //   records, the way it was before / **集めた監査ログが既定**（2026-12-15）。--ledger か --projects があれば、いままでどおりこの機械の台帳と会話の記録を読む
  if (!argv.includes("--ledger") && !argv.includes("--projects")) {
    const dir = opt("--accepted", ACCEPTED);
    const machines = opt("--machines", "").split(",").filter(Boolean);
    const { cells, seen, dropped, names, models } = fromAccepted(dir, machines);
    //   the same check as --merge: both models counted on every machine / --merge と同じ確かめ: 両方のモデルがどの機でも数えられているか
    const lacks = (h: string) => names.flatMap((n) => [ma, mb].filter((m) => !seen.get(`${h}|main|${m}`)?.has(n)).map((m) => `${n} の ${m}`));
    report(cells, ma, mb, minTarget, minDays, lacks);
    console.log("集めた監査ログ / accepted:", dir, " 機械:", names.join("・"), " モデルの移り:", models, " 除いた行 / dropped:", JSON.stringify(dropped));
    if (!models) console.log("モデルの行が無い（<機械>-model の置き場が空）: モデルは全部 unknown。collect.mts がモデルの行を送り始めた日から埋まる");
    if (out) writeOut(out, cells, dropped, names);
    return 0;
  }

  const tls = readTimelines(projects);
  const ptl = pluginTimeline(lines(ledger));
  const hist = gateHistory(repo);
  const verCache = new Map<string, string>();
  const gateVer = (g: string, t: number) => {
    const p = at(ptl, t, "-");
    const k = g + "@" + p;
    let v = verCache.get(k);
    if (v === undefined) { v = gateVersionAt(g, p, hist); verCache.set(k, v); }
    return v;
  };
  //   A row before the session's first reply takes the session's first model (the opening hooks run seconds before it); a session with no
  //   transcript is "unknown" / 会話の最初の返事より前の行は、その会話の最初のモデル（始まりの門は返事の数秒前に走る）。記録の無い会話は unknown
  const modelAt = (s: string, t: number) => { const tl = tls.get(s); return tl ? at(tl, t, tl[0][1]) : "unknown"; };
  const { cells, dropped } = tally(lines(ledger), modelAt, gateVer);
  report(cells, ma, mb, minTarget, minDays, () => []);
  console.log("除いた行 / dropped:", JSON.stringify(dropped), " 会話の記録:", tls.size, " 版の移り:", ptl.length);
  if (out) writeOut(out, cells, dropped);
  return 0;
}

/** Days go out as the sorted list of dates, so another machine's file can be unioned with it / 日は日付の一覧で書く（別の機の file と和を取れるように） */
function writeOut(out: string, cells: Map<string, Cell>, dropped: unknown, machines?: string[]): void {
  const rows = [...cells].map(([k, c]) => [...k.split("|"), c.target, c.deny, c.note, c.outside, c.crash, c.unknown, [...c.days].sort()]);
  writeFileSync(out, JSON.stringify({ columns: ["hook", "actor", "model", "gatever", "target", "deny", "note", "outside", "crash", "unknown", "days"],
    rows, dropped, ...(machines ? { machines } : {}) }) + "\n");
}

function report(cells: Map<string, Cell>, ma: string, mb: string, minTarget: number, minDays: number, missing: (hook: string) => string[]): void {
  const K = kinds();

  const all = rollup(cells, () => true);
  const same = sameVersion(cells, ma, mb);

  const pct = (c?: Cell) => c && c.target ? (100 * c.deny / c.target).toFixed(2) + "%" : "-";
  const n = (c?: Cell) => c ? `${c.deny}/${c.target}` : "0/0";
  const hooks = [...new Set([...all.keys()].map((k) => k.split("|")[0]))].sort();
  console.log(`門 | 種類 | ${ma} 止め/対象 | 率 | ${mb} 止め/対象 | 率 | 同じ門の版で ${ma} | ${mb} | ${mb} の状態`);
  for (const h of hooks) {
    const kind = K[h]?.kind ?? "?";
    const a = all.get(`${h}|main|${ma}`), b = all.get(`${h}|main|${mb}`);
    const sa = same.get(`${h}|main|${ma}`), sb = same.get(`${h}|main|${mb}`);
    console.log([h, kind, n(a), pct(a), n(b), pct(b), `${n(sa)} ${pct(sa)}`, `${n(sb)} ${pct(sb)}`, status(kind, b, minTarget, minDays, K[h]?.nudge === true, missing(h))].join(" | "));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
