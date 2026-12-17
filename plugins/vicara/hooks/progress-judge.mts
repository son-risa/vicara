// progress-judge — **tell whether the user's words ask how the work is going (or ask for the work already under way) in three stages, and
// write the answer where progress-guard reads it.** It never stops.
// progress-judge —— **利用者の発言が、進み具合を聞くか（進めている作業と同じ頼みか）を 3 段で見分け、progress-guard が読む所に答えを書く。** 止めない。
//
//   Why. (2026-12-16, the owner: "release it if it is right 9 times in 10") progress-note decides by a word list (進捗・何分・進めてください …).
//   It misses questions with no such word ("今どうなっていますか") and catches words that are not a question ("進捗の門の仕組みを教えて").
//   The weights were retrained after the measurement (personal fragments taken out). On the 224 held-out prompts these weights give
//   precision 0.920 and recall 0.911 in three stages (8 false yes, 9 false no), the same as the first weights; the handoffs of 2026-12-16
//   hold both (2026-12-16-3dan-measure.md, 2026-12-16-3dan-retrain.md).
//   なぜ。（2026-12-16、オーナー「9 割当たるならリリースしよう」）progress-note は語の一覧（進捗・何分・進めてください …）で決める。
//   語の無い問い（「今どうなっていますか」）を逃し、問いでない語（「進捗の門の仕組みを教えて」）に当たる。
//   重みは測りの後に学習し直した（個人の断片を外した）。取り置いた 224 件で、いまの重みは 3 段で適合 0.920・再現 0.911（偽陽 8・偽陰 9）。
//   最初の重みと同じ。数は 2026-12-16 の便 2 つ（2026-12-16-3dan-measure.md・2026-12-16-3dan-retrain.md）にある。
//
//   UserPromptSubmit
//       Reads only the text the user typed (progress-note's typed(): pasted text, system-reminder and task-notification blocks out; for a
//       slash command only the arguments). Then, first match wins:
//         1. rules for the sure cases: "進捗は？" alone and a short "…進めてください / 続けてください" are yes; 2 characters or less,
//            or "allow …", are no                                                                     (by: rule)
//         2. the classifier (character 2–3 grams, TF-IDF, and 7 cues; data/progress-judge/model.json): outside the band 0.2–0.8 its
//            0.5 decides                                                                               (by: clf)
//         3. in the band: Haiku (claude -p --model haiku) answers yes or no. The same text gets the same answer (a cache keyed by the
//            text's hash; the text itself is not kept). A new text is asked in the background, so the prompt does not wait: the mark
//            says pending, and progress-guard waits for it at Stop. No answer in 8 seconds: the classifier's 0.5 decides
//                                                                                        (by: haiku, haiku_cache, haiku_timeout, haiku_failed)
//       The answer goes to `<maynae state>/progress-judge/<turn key>.json`, the slot of progress-guard (maynae 0.34.0), which then
//       uses it instead of the word mark. **In the band, with no claude command, it writes no mark**: the word mark decides, as before.
//       When the answer is yes and the words did not catch it, it puts in progress-note's note; in the band, the note says "if".
//       Every turn is recorded with the word gate's answer beside it (word), so the judge keeps being measured against the words.
//       利用者が打った文だけを読む（progress-note の typed()）。上から最初に当たった段で決める:
//         1. 確かな物の規則: 「進捗は？」だけ・短い「…進めてください／続けてください」は yes。2 字以下・「allow …」は no   （by: rule）
//         2. 分類器（2〜3 字の断片の TF-IDF と手がかり 7 つ。data/progress-judge/model.json）。帯 0.2〜0.8 の外は 0.5 で決める  （by: clf）
//         3. 帯の中は Haiku（claude -p --model haiku）が yes / no で答える。同じ文は同じ答え（文の hash を鍵にした控え。文そのものは残さない）。
//            新しい文は裏で聞くので、発言は待たない: 印は「決めている途中」と書き、progress-guard が Stop で待つ。8 秒で答えが無ければ
//            分類器の 0.5 で決める
//       答えは `<maynae の状態の置き場>/progress-judge/<ターンの鍵>.json`（progress-guard の差し込み口、maynae 0.34.0）に書き、
//       progress-guard は語の印の代わりにそれを使う。**帯の中で claude の命令が無い環境では印を書かない**: これまでどおり語の印で決まる。
//       答えが yes で語が当たっていないときは progress-note の一言を差し込む（帯の中は「もし」を付けて）。
//       毎ターン、語の門の答え（word）と並べて記録する（判定を語と比べ続けるため）。
//
//   Background: `node lib/progress-judge-child.mts` reads one job from VICARA_PROGRESS_JUDGE_JOB, asks Haiku, writes the cache and the mark (only while the
//   mark is still its own job: a late answer does not overwrite the next turn) and one row in the decision log.
//   裏: `node lib/progress-judge-child.mts` は VICARA_PROGRESS_JUDGE_JOB から仕事を 1 つ読み、Haiku に聞き、控えと印（印がまだ自分の仕事のときだけ。遅い答えが
//   次のターンを書き換えない）と判定の記録の 1 行を書く。
//
// 発見者: オーナー —— 2026-12-16 語の一覧では「今どうなっていますか」を逃すことから、3 段の門を試して 9 割で出すと決めた
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { emit, isEntry, pyDumps, recorder, run, state, text, type Payload } from "./lib/gate.mts";
//   The mark goes where progress-guard reads it: the maynae gates' state store (its default folder differs from vicara's) /
//   印は progress-guard が読む所へ: maynae の門の状態の置き場（既定の folder が vicara と違う）
import { state as maynaeState, text as maynaeText, brand, promptKey, turnKey } from "../vendor/maynae/hooks/lib/gate.mts";
import { typed, WORDS } from "../vendor/maynae/hooks/progress-note.mts";

const HOOK = "progress-judge";
const HERE = dirname(fileURLToPath(import.meta.url));
export const MODEL = join(HERE, "..", "data", "progress-judge", "model.json");
export const PROMPT = join(HERE, "..", "data", "progress-judge", "prompt.md");

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped (this mechanism does not use it) / 止めた（この機構は使わない）
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
export const RULES = [
  "rule_yes",         // stage 1 decided yes / 段 1 の規則で yes
  "rule_no",          // stage 1 decided no / 段 1 の規則で no
  "clf_yes",          // the classifier, outside the band, yes / 帯の外の分類器で yes
  "clf_no",           // the classifier, outside the band, no / 帯の外の分類器で no
  "haiku_cache",      // in the band; the same text was answered before / 帯の中。同じ文の答えが控えに在った
  "haiku_asked",      // in the band; Haiku is asked in the background (pending) / 帯の中。裏で Haiku に聞いた（決めている途中）
  "haiku_yes",        // the background answer: yes / 裏の答え: yes
  "haiku_no",         // the background answer: no / 裏の答え: no
  "haiku_timeout",    // no answer in 8 seconds; the classifier's 0.5 decided / 8 秒で答えが無く、分類器の 0.5 で決めた
  "haiku_failed",     // the call failed or the answer could not be read; the classifier's 0.5 decided / 呼び出しが落ちた・答えが読めず、0.5 で決めた
  "no_claude",        // in the band, but no claude command: no mark, the words decide / 帯の中だが claude が無い。印を書かず語で決まる
  "child",            // a prompt of this gate's own Haiku call (not judged) / この門自身の Haiku の呼び出しの発言（判定しない）
  "judge_failed",     // the check failed (prints nothing, writes no mark) / 確かめが落ちた（何も出さず、印も書かない）
  "not_applicable",   // another event / 行事が違う
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);

export const BAND: readonly [number, number] = [0.2, 0.8];
export const TIMEOUT_MS = 8_000;
export const FOLDER = "progress-judge";          // the slot progress-guard reads / progress-guard が読む口
export const CACHE = "progress-judge-cache";     // Haiku's answers by the text's hash / 文の hash ごとの Haiku の答え
const CHILD_ENV = "VICARA_PROGRESS_JUDGE_CHILD";
export const JOB_ENV = "VICARA_PROGRESS_JUDGE_JOB";
const CHILD = join(HERE, "lib", "progress-judge-child.mts");   // the background entry / 裏の入口

// ---- stage 1: the sure cases (the rules measured on 2026-12-16) / 段 1: 確かな物（2026-12-16 に測った規則）
export function rule(s: string): boolean | null {
  const t = s.trim();
  if (/^(進捗|進み具合)は?[？?]?$/u.test(t)) return true;
  if ([...t].length <= 40 && /(進めて|続けて)ください。?$/u.test(t)) return true;
  if ([...t].length <= 2 || /^allow\s/iu.test(t)) return false;
  return null;
}

// ---- stage 2: the classifier / 段 2: 分類器
type Model = { vocab: string[]; idf: number[]; w: number[]; b: number };
let model: { m: Model; vi: Map<string, number> } | null = null;
function loadModel(): { m: Model; vi: Map<string, number> } {
  if (!model) {
    const m = JSON.parse(readFileSync(MODEL, "utf8")) as Model;
    model = { m, vi: new Map(m.vocab.map((g, k) => [g, k])) };
  }
  return model;
}
const norm = (t: string): string => t.slice(0, 600).toLowerCase().replace(/\s+/g, " ");
function grams(t: string): Map<string, number> {
  const c = Array.from(" " + norm(t) + " ");
  const m = new Map<string, number>();
  for (const n of [2, 3]) for (let i = 0; i + n <= c.length; i++) { const g = c.slice(i, i + n).join(""); m.set(g, (m.get(g) ?? 0) + 1); }
  return m;
}
//   The seven cues, fixed before the held-out set was looked at / 手がかり 7 つ（試しの組を見る前に固定した）
const CUE_WORDS = /進捗|進み具合|何分|進めてください|合流まで/;
export function cues(t: string): number[] {
  const s = t.trim();
  return [
    CUE_WORDS.test(s) ? 1 : 0,                                              // the word gate's hit / 語の門の当たり
    Math.log(1 + s.length) / 7,                                             // length / 長さ
    /[？?]\s*$|(ですか|ますか|でしょうか)[。？?]?\s*$/.test(s) ? 1 : 0,       // a question at the end / 文末の疑問の形
    /(ください|して欲しい|してほしい|お願い)[。！!]?\s*$/.test(s) ? 1 : 0,     // a request at the end / 文末の命令の形
    /(進めて|続けて|すすめて|続行)/.test(s) ? 1 : 0,                         // a verb to go on / 続ける動詞
    /(状況|現状|状態|どこまで|終わ|済ん|完了|あと何)/.test(s) ? 1 : 0,        // a word about the state / 状態の語
    Math.log(1 + (s.match(/\n/g) ?? []).length) / 3,                       // lines / 行の数
  ];
}
/** The classifier's probability of yes / 分類器の yes の確率 */
export function prob(t: string): number {
  const { m, vi } = loadModel();
  const v: [number, number][] = [];
  let z = 0;
  for (const [g, c] of grams(t)) {
    const k = vi.get(g);
    if (k === undefined) continue;
    const x = (1 + Math.log(c)) * m.idf[k];
    v.push([k, x]); z += x * x;
  }
  z = Math.sqrt(z) || 1;
  let a = m.b;
  for (const [k, x] of v) a += m.w[k] * x / z;
  cues(t).forEach((x, j) => { a += m.w[m.vocab.length + j] * x; });
  return 1 / (1 + Math.exp(-a));
}

// ---- stage 3: Haiku / 段 3: Haiku
/** The claude command, or null: VICARA_PROGRESS_JUDGE_CLAUDE ("none" for none), else claude on PATH /
 *  claude の命令。無ければ null: VICARA_PROGRESS_JUDGE_CLAUDE（"none" で無し）、無ければ PATH の claude */
export function claudeBin(env: NodeJS.ProcessEnv = process.env): string | null {
  const o = env.VICARA_PROGRESS_JUDGE_CLAUDE;
  if (o) return o === "none" ? null : o;
  for (const d of (env.PATH ?? "").split(delimiter)) {
    if (!d) continue;
    try { accessSync(join(d, "claude"), constants.X_OK); return join(d, "claude"); } catch { /* not here / ここに無い */ }
  }
  return null;
}
export const hashOf = (t: string): string => createHash("sha256").update(t).digest("hex").slice(0, 32);
/** yes / no in Haiku's answer, or null / Haiku の答えの yes / no。読めなければ null */
export function label(out: string): boolean | null {
  const m = /"label"\s*:\s*"(yes|no)"/.exec(out);
  return m ? m[1] === "yes" : null;
}
function cached(h: string): boolean | null {
  try { const v = JSON.parse(state().read(CACHE, h + ".json") ?? ""); return typeof v?.asked === "boolean" ? v.asked : null; } catch { return null; }
}

//   prompt: the fingerprint of the prompt (maynae's promptKey()); every mark carries it, or progress-guard drops the mark and the words decide /
//   prompt: 発言の指紋（maynae の promptKey()）。どの印にも書く。無い印は progress-guard が捨てて語で決める
export type Job = { d: Payload; text: string; p: number; word: boolean; job: string; until: number; prompt: string };

function writeMark(d: Payload, mark: Record<string, unknown>): void {
  maynaeState().write(FOLDER, turnKey(d), pyDumps(mark));
}

/** The background half: ask Haiku once, then write the cache, the mark (only while it is still this job's) and one row /
 *  裏の半分: Haiku に 1 回聞き、控え・印（まだこの仕事の印のときだけ）・記録の 1 行を書く */
export function answer(j: Job, bin: string | null = claudeBin(), now: () => number = Date.now): (typeof RULES)[number] {
  const left = j.until - now();
  let asked: boolean, rl: (typeof RULES)[number], extra: Record<string, unknown> = {};
  if (!bin || left <= 0) { asked = j.p >= 0.5; rl = left <= 0 ? "haiku_timeout" : "haiku_failed"; }
  else {
    const body = JSON.stringify({ id: 1, text: j.text.slice(0, 2000) });
    const r = spawnSync(bin, ["-p", "--model", "haiku", "--setting-sources", "project", "--tools", ""], {
      input: readFileSync(PROMPT, "utf8") + body, encoding: "utf8", timeout: left, cwd: tmpdir(),
      env: { ...process.env, [CHILD_ENV]: "1" },
    });
    const l = r.error || r.status !== 0 ? null : label(r.stdout ?? "");
    if (l === null) {
      asked = j.p >= 0.5;
      rl = (r.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT" || now() >= j.until ? "haiku_timeout" : "haiku_failed";
      extra = { status: r.status, why: String(r.error ?? (r.stderr ?? "").slice(0, 120)) };
    } else {
      asked = l; rl = l ? "haiku_yes" : "haiku_no";
      try { state().write(CACHE, hashOf(j.text) + ".json", pyDumps({ asked: l })); } catch { /* no cache is not a reason to fail / 控えが書けなくても続ける */ }
    }
  }
  const by = rl === "haiku_yes" || rl === "haiku_no" ? "haiku" : rl;
  try {
    maynaeState().update(FOLDER, turnKey(j.d), (old) => {
      try { if (JSON.parse(old ?? "").job !== j.job) return old; } catch { return old; }
      return pyDumps({ asked, by, job: j.job, prompt: j.prompt });
    });
  } catch { /* progress-guard falls back on its own / progress-guard が自分で fallback する */ }
  record(j.d, "note", rl, { p: Math.round(j.p * 1000) / 1000, word: j.word, asked, ...extra });
  return rl;
}

/** Start the background half; false when it could not start. **Only a synchronous call** (the entry kills a timed-out gate's
 *  descendants and the contract test allows only synchronous child calls): /bin/sh starts node in the background and returns at once, so
 *  the node is not a descendant of the entry and is not killed with them. The job goes in the environment, not on stdin /
 *  裏の半分を起こす。起こせなければ false。**同期の呼び出しだけ**（受け口は時間切れの門の子孫を殺し、契約試験は同期の子の呼び出しだけを許す）:
 *  /bin/sh が node を背景で起こしてすぐ戻るので、node は受け口の子孫にならず、一緒に殺されない。仕事は標準入力でなく環境で渡す */
function startChild(j: Job): boolean {
  try {
    const r = spawnSync("/bin/sh", ["-c", '"$0" "$1" >/dev/null 2>&1 </dev/null &', process.execPath, CHILD], {
      stdio: "ignore", timeout: 3000, env: { ...process.env, [JOB_ENV]: JSON.stringify(j) },
    });
    return !r.error && r.status === 0;
  } catch { return false; }
}

/** The background start, replaceable by the tests (to see the mark when it cannot start) / 裏の起こし方。試験が差し替える（起こせなかった回の印を見るため） */
export const io = { startChild };

function note(asked: boolean, word: boolean, maybe: boolean): void {
  if (!asked || word) return;   // the words caught it: progress-note already put the note in / 語が当たった: progress-note が差し込み済み
  const reply = maynaeText("progress-note.reply", { brand: brand() });
  emit({ note: { event: "UserPromptSubmit", text: maybe ? text("progress-judge.maybe") + reply : reply } });
}

function main(d: Payload): void {
  if (d.hook_event_name !== "UserPromptSubmit") {
    record(d, "skip", "not_applicable");
    return;
  }
  if (process.env[CHILD_ENV]) {
    record(d, "skip", "child");
    return;
  }
  let said: string, word: boolean;
  try {
    said = typed(d.prompt);
    word = WORDS.test(said);
    const r = rule(said);
    if (r !== null) {
      writeMark(d, { asked: r, by: "rule", prompt: promptKey(d.prompt) });
      record(d, "note", r ? "rule_yes" : "rule_no", { word });
      note(r, word, false);
      return;
    }
    const p = prob(said);
    const p3 = Math.round(p * 1000) / 1000;
    if (p < BAND[0] || p >= BAND[1]) {
      writeMark(d, { asked: p >= 0.5, by: "clf", prompt: promptKey(d.prompt) });
      record(d, "note", p >= 0.5 ? "clf_yes" : "clf_no", { p: p3, word });
      note(p >= 0.5, word, false);
      return;
    }
    const c = cached(hashOf(said));
    if (c !== null) {
      writeMark(d, { asked: c, by: "haiku_cache", prompt: promptKey(d.prompt) });
      record(d, "note", "haiku_cache", { p: p3, word, asked: c });
      note(c, word, false);
      return;
    }
    if (!claudeBin()) {
      //   No mark: progress-guard decides by the words, as before / 印を書かない: progress-guard はこれまでどおり語で決める
      try { maynaeState().remove(FOLDER, turnKey(d)); } catch { /* none / 無い */ }
      record(d, "note", "no_claude", { p: p3, word });
      return;
    }
    const until = Date.now() + TIMEOUT_MS;
    const job: Job = { d: { session_id: d.session_id, transcript_path: d.transcript_path, cwd: d.cwd, hook_event_name: d.hook_event_name }, text: said, p, word, job: hashOf(`${until}:${Math.random()}`), until, prompt: promptKey(d.prompt) };
    writeMark(d, { pending: true, until, fallback: p >= 0.5, by: "haiku", job: job.job, prompt: job.prompt });
    if (!io.startChild(job)) writeMark(d, { asked: p >= 0.5, by: "haiku_failed", prompt: job.prompt });
    record(d, "note", "haiku_asked", { p: p3, word });
    note(true, word, true);
  } catch (e) {
    const why = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    try { maynaeState().remove(FOLDER, turnKey(d)); } catch { /* none / 無い */ }
    record(d, "crash", "judge_failed", { why: why.slice(0, 200) });
  }
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
