// **Measure the gates again when a new model has been in use for a while** — once per model, when it was first seen on the main thread
// at least DAYS days ago (and not more than WINDOW days ago), count the gates' rates (gate_rate.mts, over the audit logs collected from
// every machine) and replay them (gate_replay.mts) on this Mac and on amate (PR 3-2 of the per-model review, 2026-11-26; design: handoff
// 2026-11-24-maynae-モデルごとの測り直しと退役の候補の設計.md, line 18). It writes files and decides nothing.
// **新しいモデルがしばらく使われたら、門を測り直す** —— 本筋で初めて見えてから DAYS 日以上（WINDOW 日以内）たったモデルごとに 1 回、門ごとの率
// （gate_rate.mts。全部の機械から集めた監査ログから）と、流し直し（gate_replay.mts。この Mac と amate で）を取る（モデルごとの測り直しの PR 3-2、2026-11-26）。
// file を書くだけで、何も決めない。
//
//   Where it runs: the idle check (mutation_idle.mts) calls `review()` when the machine is idle, before its batches. amate has no idle
//   check of its own: its part runs over ssh from here (owner, 11-26: "Mac から ssh で取る"), at nice 19, under a lock on amate so two
//   runs never overlap there. When a step fails (amate does not answer, a tool exits non-zero), the model stays due and is tried again
//   the next day, reusing this Mac's files of the same day.
//   どこで走るか: 空いている時の点検が、束の前に `review()` を呼ぶ。amate には点検の起動が無いので、amate の分はここから ssh で、nice 19 で、
//   amate 側の錠の下で走らせる（2 本が重ならない）。段のどれかが失敗したら（amate が答えない・器が rc≠0）、そのモデルは番のまま、次の日に
//   もう一度試す（同じ日のこの Mac の file は使い回す）。
//
//   Cost limits (review of 11-26): the conversation records are read at most once per CHECK_HOURS (reading them takes ~7 s and the
//   idle check starts every 10 minutes); one model per start; idleness is asked again between the steps, and a busy machine stops the
//   review without recording it.
//   費用の上限（11-26 の査読）: 会話の記録を読むのは CHECK_HOURS 時間に 1 回まで（読むのに約 7 秒、点検は 10 分ごとに起きる）・1 回の起動で 1 モデル
//   まで・段の間で空いているかを聞き直し、空いていなければ記録せずに止める。
//
//   Output / 出すもの: <state>/model-review/<model>-<YYYY-MM-DD>/
//     rate.json, rate.md               gate_rate over the collected audit logs (both machines in one run; its default since 2026-12-15),
//                                      --compare <previous model>,<model> / 集めた監査ログ（2 台分を 1 回で。12-15 からの既定）の門ごとの率と表
//     replay-mac.md, replay-amate.md   gate_replay --md of each machine / 各機の流し直し
//     summary.md                       what was produced and what is missing / 何を作り、何が欠けたか
//   and <state>/model-review.json: { done: { <model>: { at, dir, ok } }, checked_at, unknown_told } / 済んだモデルの記録
//
//   Usage / 使い方:
//     node plugins/vicara/scripts/model_review.mts --status            which models are due / どのモデルが測り直しの番か
//     node plugins/vicara/scripts/model_review.mts --run [--model M]   measure now (the due one, or M) / いま測る
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { at, readTimelines, type Timeline } from "./gate_rate.mts";
import { idle_state_dir } from "./mutation_defer.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const DAY = 86400e3;

export const C = {
  DAYS: 14,        // the design's "14 日以上" / 設計の 14 日
  //   Models first seen earlier were there before this tool and were measured by hand (opus-5-5, 2026-09-25, in PR 1-3)
  //   それより古いモデルはこの器より前から居て、手で測った（opus-5-5 は 09-25 に初出、PR 1〜3 で測った）
  WINDOW: 60,
  CHECK_HOURS: 6,
  STATE: idle_state_dir(),   // the idle check's folder (it calls review with its own) / 点検の置き場
  PROJECTS: join(process.env.HOME ?? "", ".claude", "projects"),
  AMATE: "amate",
  MACHINES: ["amate", "maynae"],   // the machines whose collected logs the rates must cover / 率が覆っていなければならない機械
  AMATE_COPY: "~/.claude/plugins/local/vicara",
  AMATE_NODE: "/opt/homebrew/bin/node",   // Volta's default node on amate cannot run .mts (memory model-review-gate-rate-1124)
  //   One step's limit, about 3 times the longest step measured at the idle check's own priority. The idle check runs from launchd as
  //   ProcessType Background with LowPriorityIO and Nice 19, and there gate_replay took 1,880 s (11-27 14:12, `taskpolicy -b nice -n 19`),
  //   4.7 times the 401 s it takes at the normal priority (11-27 14:04; 11-26 12:25: 405 s). The first limit, 20 min, came from the
  //   normal-priority run and cut fable-5-2's replay on 11-27 12:24 (ETIMEDOUT). Other steps (11-26): gate_rate 10 s, ssh to amate 109 s /
  //   1 段の上限。点検と同じ優先度で測った、いちばん長い段の約 3 倍。点検は launchd から Background・LowPriorityIO・Nice 19 で走り、
  //   そこでの流し直しは 1,880 秒（11-27 14:12、`taskpolicy -b nice -n 19`）。ふつうの優先度の 401 秒（11-27 14:04。11-26 12:25 は 405 秒）の
  //   4.7 倍。最初の上限 20 分はふつうの優先度の実測から決めたため、11-27 12:24 に fable-5-2 の流し直しを打ち切った（ETIMEDOUT）。
  //   ほかの段（11-26）: 率 10 秒・amate への ssh 109 秒
  STEP_MS: 95 * 60e3,
  SKIP: new Set(["other", "unknown"]),
};

/** When each model was first seen on the main thread, and in how many sessions / モデルごとに本筋で初めて見えた時刻と会話の数 */
export function firstSeen(tls: Map<string, Timeline>): Map<string, { first: number; sessions: number }> {
  const out = new Map<string, { first: number; sessions: number }>();
  for (const tl of tls.values()) {
    const seenHere = new Set<string>();
    for (const [t, m] of tl) {
      if (!Number.isFinite(t)) continue;
      const o = out.get(m) ?? { first: t, sessions: 0 };
      if (t < o.first) o.first = t;
      if (!seenHere.has(m)) { o.sessions++; seenHere.add(m); }
      out.set(m, o);
    }
  }
  return out;
}

/** Models first seen between WINDOW and DAYS days ago, not yet done, oldest first. Unknown names ("other") are never due: the family
 *  table of gate_rate.mts must learn them first (review() tells once)
 *  WINDOW 日前〜DAYS 日前に初めて見え、まだ測っていないモデル（古い順）。知らない名前（other）は番にしない。先に gate_rate.mts の系統の表に
 *  足す必要がある（review() が 1 回知らせる） */
export function dueModels(first: Map<string, { first: number }>, done: Record<string, unknown>, now: number, days = C.DAYS, window = C.WINDOW): string[] {
  return [...first].filter(([m, o]) => !C.SKIP.has(m) && !Object.hasOwn(done, m) && now - o.first >= days * DAY && now - o.first <= window * DAY)
    .sort((a, b) => a[1].first - b[1].first).map(([m]) => m);
}

/** The model to compare against: the one in effect in the most main sessions during the DAYS days before `model` was first seen (in
 *  effect = the model at the window's start in a session that lasted into it, or one switched to inside it)
 *  比べる相手: そのモデルが初めて見えた前の DAYS 日に、本筋でいちばん多くの会話で効いていたモデル（窓の中まで続いた会話の窓の始まりのモデルか、
 *  窓の中で替わった先） */
export function previousModel(tls: Map<string, Timeline>, model: string, firstAt: number, days = C.DAYS): string | null {
  const n = new Map<string, number>();
  const from = firstAt - days * DAY;
  for (const tl of tls.values()) {
    const seen = new Set<string>();
    const start = at(tl, from, "");
    if (start && tl.some(([t]) => t >= from)) seen.add(start);
    for (const [t, m] of tl) if (t >= from && t < firstAt) seen.add(m);
    for (const m of seen) if (m !== model && !C.SKIP.has(m)) n.set(m, (n.get(m) ?? 0) + 1);
  }
  let best: string | null = null, bn = 0;
  for (const [m, k] of n) if (k > bn) { best = m; bn = k; }
  return best;
}

type Run = (cmd: string, args: string[], env?: Record<string, string>) => { status: number | null; stdout: string; stderr: string };
const realRun: Run = (cmd, args, env) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, timeout: C.STEP_MS, env: { ...process.env, ...(env ?? {}) } });
  return { status: r.status, stdout: r.stdout ?? "", stderr: (r.stderr ?? "") + (r.error ? String(r.error) : "") };
};
/** Replaceable for tests (the ssh and the gate tools) / 試験のための差し替え口（ssh と門の器） */
export const M = { run: realRun };

//   No password prompt under launchd; a dropped network ends the call in ~90 s instead of the step's limit
//   launchd の下で合言葉を聞かない。網が切れたら段の上限まで待たず約 90 秒で終える
export const SSH = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=3"];
const MARK = "@@MODEL-REVIEW@@";

/** The command run on amate: in its own copy, at nice 19, under a lock (a lock older than 3 hours is from a run that died), printing the
 *  files to stdout so nothing is left on amate / amate で走らせる命令。写しの中で・nice 19 で・錠の下で（3 時間より古い錠は死んだ回のもの）、
 *  file を標準出力に出す（amate に何も残さない） */
export function remoteCommand(tag: string): string {
  const tmp = `/tmp/model-review-${tag}`, lock = "/tmp/model-review.lock";
  const node = `nice -n 19 ${C.AMATE_NODE}`;
  return `set -e; cd ${C.AMATE_COPY}; find ${lock} -maxdepth 0 -mmin +180 -exec rm -rf {} + 2>/dev/null || true; `
    + `mkdir ${lock} 2>/dev/null || { echo "amate では別の測り直しが走っている" >&2; exit 75; }; `
    + `mkdir -p ${tmp}; trap 'rm -rf ${tmp} ${lock}' EXIT; `
    + `MAYNAE_REPLY_LANG=ja ${node} plugins/vicara/scripts/gate_replay.mts --out ${tmp}/p.json --md ${tmp}/p.md >/dev/null; `
    + `echo '${MARK}'; cat ${tmp}/p.md`;
}

/** Measure one model on both machines and write the folder. `busy` is asked between the steps; a busy answer stops with `stopped`.
 *  ok only when every step exited 0, the rates cover every machine and amate's part arrived
 *  1 つのモデルを 2 台で測り、folder を書く。段の間で `busy` に聞き、空いていなければ stopped で止める。ok は全部の段が rc 0 で、率が全部の機械を覆い、amate の分が届いた時だけ */
export function measure(model: string, prev: string | null, dir: string, busy: () => string[] = () => []):
  { ok: boolean; amate: "ok" | "missing"; notes: string[]; stopped?: string } {
  mkdirSync(dir, { recursive: true });
  const notes: string[] = [];
  let failed = false;
  const node = process.execPath, rate = join(HERE, "gate_rate.mts"), replay = join(HERE, "gate_replay.mts");
  //   Always name the measured model: without a pair the tool compares its own two defaults, and the table would lack this model
  //   測るモデルを必ず名指す。渡さないと器は自分の既定の 2 つを比べ、このモデルの無い表になる
  const cmp = ["--compare", `${prev ?? "-"},${model}`];
  const lang = { MAYNAE_REPLY_LANG: "ja" };   // gate_replay refuses to replay lang under another language (PR 2) / ja でないと lang を流さない
  const step = (name: string, file: string, f: () => ReturnType<Run>): void => {
    if (existsSync(join(dir, file))) return;   // the same day's earlier try made it / 同じ日の前の回で作った
    const r = f();
    if (r.status === 0) return;
    failed = true;
    notes.push(`${name} が rc=${r.status}: ${(/^\w*Error: .*$/mu.exec(r.stderr)?.[0] ?? r.stderr).slice(0, 300)}`);
  };
  const stop = (): string | undefined => { const w = busy(); return w.length ? w.join("／") : undefined; };
  //   Until 2026-12-25 each machine's rates were taken and merged here; the tool's default had become the collected logs, already merged, so
  //   the merge was refused and the model stayed due for 8 days / 12-25 までは機械ごとに率を取って合わせていた。器の既定が合わせ済みの
  //   集めたログに替わっていたので合算が拒まれ、8 日続けて番のままだった
  //   rate.md is written last, so with rate.json it marks a finished step. Alone it is what a failed run of before 2026-12-25 left (empty)
  //   rate.md を最後に書く。rate.json と揃っていれば段が終わった印。rate.md だけなら、12-25 より前の失敗した回が残した空の file
  if (!existsSync(join(dir, "rate.json"))) rmSync(join(dir, "rate.md"), { force: true });
  step("門ごとの率", "rate.md", () => {
    const out = join(dir, "rate.json"), r = M.run(node, [rate, ...cmp, "--out", out]);
    if (r.status !== 0) return r;
    const got: string[] = JSON.parse(readFileSync(out, "utf8")).machines ?? [];
    const lack = C.MACHINES.filter((m) => !got.includes(m));
    if (lack.length) { rmSync(out); return { ...r, status: 1, stderr: `集めた監査ログに ${lack.join("・")} の分が無い` }; }
    writeFileSync(join(dir, "rate.md"), r.stdout);
    return r;
  });
  let s = stop(); if (s) return { ok: false, amate: "missing", notes, stopped: s };
  step("この Mac の gate_replay", "replay-mac.md", () => M.run(node, [replay, "--out", join(dir, "replay-mac.json"), "--md", join(dir, "replay-mac.md")], lang));
  s = stop(); if (s) return { ok: false, amate: "missing", notes, stopped: s };
  let amate: "ok" | "missing" = existsSync(join(dir, "replay-amate.md")) ? "ok" : "missing";
  if (amate === "missing") {
    const am = M.run("ssh", [...SSH, C.AMATE, remoteCommand(String(process.pid))]);
    const parts = am.stdout.split(MARK + "\n");
    if (am.status === 0 && parts.length === 2) {
      writeFileSync(join(dir, "replay-amate.md"), parts[1]);
      amate = "ok";
    } else { failed = true; notes.push(`amate 未取得（ssh rc=${am.status}）: ${am.stderr.slice(0, 300)}`); }
  }
  writeFileSync(join(dir, "summary.md"), [
    `# ${model} の測り直し（比べる相手: ${prev ?? "無し"}）`, "",
    `- 作った file: ${["rate.json", "rate.md", "replay-mac.md", "replay-amate.md"].filter((f) => existsSync(join(dir, f))).join("・") || "無し"}`,
    `- amate: ${amate === "ok" ? "取れた" : "未取得"}`,
    `- 済み: ${failed ? "まだ（次の日にもう一度試す）" : "済み"}`,
    ...notes.map((n) => `- ${n}`), "",
    "表を出すだけで、何も決めない。退役を決めるのは人（設計の便 2026-11-24）。", "",
  ].join("\n"));
  return { ok: !failed, amate, notes };
}

type Rec = { done: Record<string, { at: string; dir: string; ok: boolean }>; checked_at?: string; unknown_told?: string };
/** The record; a missing file is empty, a broken one throws (it must not be overwritten as empty: every model would be measured again)
 *  記録。file が無ければ空、壊れていれば投げる（空で上書きすると全部のモデルを測り直してしまう） */
export function loadRec(state = C.STATE): Rec {
  let t: string;
  try { t = readFileSync(join(state, "model-review.json"), "utf8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { done: {} };
    throw e;
  }
  const j = JSON.parse(t);
  return { ...j, done: j.done ?? {} };
}
function saveRec(r: Rec, state = C.STATE): void {
  mkdirSync(state, { recursive: true });
  const p = join(state, "model-review.json");
  writeFileSync(p + ".tmp", JSON.stringify(r, null, 1) + "\n");
  renameSync(p + ".tmp", p);
}
const day = (t: number): string => new Date(t).toISOString().slice(0, 10);

/** Called by the idle check: measure at most one due model. A failed one stays due and is tried again on a later day
 *  点検から呼ぶ。番のモデルを 1 つまで測る。失敗したモデルは番のまま、別の日にもう一度試す */
export function review(o: { now?: number; state?: string; projects?: string; say?: (s: string) => void; busy?: () => string[] } = {}): string[] {
  const now = o.now ?? Date.now(), state = o.state ?? C.STATE, say = o.say ?? ((s: string) => console.log(s));
  const rec = loadRec(state);
  if (rec.checked_at && now - Date.parse(rec.checked_at) < C.CHECK_HOURS * 3600e3) return [];
  rec.checked_at = new Date(now).toISOString();
  const tls = readTimelines(o.projects ?? C.PROJECTS);
  const first = firstSeen(tls);
  const unk = first.get("other");
  if (unk && now - unk.first <= C.WINDOW * DAY && rec.unknown_told !== day(unk.first)) {
    say(`本筋の記録に、系統の表に無いモデルの名前が出ている（初めて ${day(unk.first)}）。gate_rate.mts の family() に足すまで測り直さない`);
    rec.unknown_told = day(unk.first);
  }
  //   a failed model waits for another day / 失敗したモデルは別の日まで待つ
  const waiting = Object.fromEntries(Object.entries(rec.done).filter(([, v]) => v.ok || day(Date.parse(v.at)) === day(now)));
  const due = dueModels(first, waiting, now).slice(0, 1);
  for (const m of due) {
    const f = first.get(m)!.first;
    const prev = previousModel(tls, m, f);
    const dir = join(state, "model-review", `${m}-${day(now)}`);
    say(`モデルの測り直し: ${m}（初めて見えたのは ${day(f)}、比べる相手 ${prev ?? "無し"}）→ ${dir}`);
    const r = measure(m, prev, dir, o.busy);
    for (const n of r.notes) say("  " + n);
    if (r.stopped) { say(`  空いていなくなったので止めた（記録しない）: ${r.stopped}`); rec.checked_at = undefined; break; }
    rec.done[m] = { at: new Date(now).toISOString(), dir, ok: r.ok };
  }
  saveRec(rec, state);
  return due;
}

function main(argv: string[]): number {
  const i = argv.indexOf("--model");
  if (argv.includes("--status")) {
    const tls = readTimelines(C.PROJECTS), first = firstSeen(tls), rec = loadRec();
    for (const [m, o] of [...first].sort((a, b) => a[1].first - b[1].first))
      console.log([m, day(o.first), `会話 ${o.sessions}`, rec.done[m] ? `${rec.done[m].ok ? "済み" : "失敗"} ${rec.done[m].at.slice(0, 10)}` : ""].join(" | "));
    console.log("番:", dueModels(first, Object.fromEntries(Object.entries(rec.done).filter(([, v]) => v.ok)), Date.now()).join("・") || "無し");
    return 0;
  }
  if (argv.includes("--run")) {
    if (i >= 0 && argv[i + 1]) {
      const m = argv[i + 1], tls = readTimelines(C.PROJECTS), f = firstSeen(tls).get(m);
      if (!f) { console.error(`${m} は本筋の記録に無い`); return 2; }
      const dir = join(C.STATE, "model-review", `${m}-${day(Date.now())}`);
      const r = measure(m, previousModel(tls, m, f.first), dir);
      const rec = loadRec();
      rec.done[m] = { at: new Date().toISOString(), dir, ok: r.ok };
      saveRec(rec);
      console.log(dir, r.ok ? "済み" : "失敗"); for (const n of r.notes) console.log(n);
      return r.ok ? 0 : 1;
    }
    const rec = loadRec(); rec.checked_at = undefined; saveRec(rec);
    review();
    return 0;
  }
  console.error("usage: model_review.mts --status | --run [--model M]");
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
