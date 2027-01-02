// Behavior mutation for manners (skills) and bodies (agents): drop one paragraph of the source, run the scenes through
// `claude -p` on the subscription login (never an API key), judge each answer with a machine judge, and compare pass rates /
// 作法（skill）と体（agent）の変異試験: 本文の段落を 1 つ抜き、場面を `claude -p`（サブスクのログイン。API キーは使わない）で回し、
// 機械の判定で合否を付け、合格の率を比べる。
//
// Variants / 版: "full"（そのまま）・"none"（入れない＝陰性対照）・"drop:i"（段落 i を抜く）。
// A paragraph is **effective** when dropping it lowers the pass rate clearly below "full" (Fisher's exact test, one-sided) /
// 抜くと「そのまま」より合格の率がはっきり下がる段落を**効いている**とする（片側の Fisher の正確検定）。
//
// Usage / 使い方:
//   node plugins/vicara/scripts/behavior_mutation.mts run <spec> [--n 10] [--jobs 8] [--model claude-opus-5-6] [--only full,none,drop:3]
//   node plugins/vicara/scripts/behavior_mutation.mts night [--n 40] [--wide 10] [--jobs 2] [--max 300]   (from launchd, when free: stage by
//                                    stage over all specs, the last changed text first, see nextStage / launchd から: 空いていれば、段ごとに全部の spec を、文が最後に変わった物から。段は nextStage)
//   node plugins/vicara/scripts/behavior_mutation.mts summary <spec>
//   node plugins/vicara/scripts/behavior_mutation.mts variants <spec>      (lists the paragraphs; runs nothing / 段落を並べるだけ)
// <spec> is a module in plugins/vicara/behavior/ (e.g. report-manners) / spec は plugins/vicara/behavior/ の部品。
// A run counts as done only for the current text **and the model version that answers now**; when the version changes, it is run again /
// 済みと数えるのは、いまの本文と、**いま答えるモデルの版**で回した回だけ。版が替われば回し直す。
// Records go to $VICARA_BEHAVIOR_DIR (default ~/.local/state/vicara-behavior/<spec>.jsonl), one line per run; a rerun
// skips keys already recorded, so a stopped run resumes / 記録は 1 回 1 行。走り直すと済んだ鍵を飛ばすので、止めても続きから。

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { procAgeSec } from "../hooks/run-guard.mts";
import { homedir, loadavg, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type Scene = { id: string; prompt: string };
export type Verdict = { pass: boolean; why: string };
/** What ties a promise to this text: the scenes that show it, and fragments that each stand on exactly one line (the target: those lines are
 *  taken out together, as variant `cut:<promise>`). Lines, not paragraphs: one NG table is one paragraph and holds a dozen promises /
 *  約束とこの文の結び: 約束が見える場面と、それぞれちょうど 1 行にだけ在る字（的: その行をまとめて抜く。版の名は `cut:<約束>`）。
 *  段落でなく行にするのは、NG の表 1 つが 1 段落で、十いくつの約束を持つから */
export type Tie = {
  promise: string; scenes: string[]; cut: string[];
  //   The judge's label for this promise ("PW-14"). When several promises share a scene, one that always fails hides the others; with the
  //   label, only a failure that names it counts against this promise (2027-01-01) /
  //   この約束の判定の札（「PW-14」）。同じ場面を何本もの約束が見ると、いつも外れる 1 本がほかを隠す。札が在れば、その札の外れだけを数える（2027-01-01）
  label?: string;
};
export type Spec = {
  name: string;
  source: string;                       // path of the skill or agent file, relative to the repo / 本文の file（repo からの道）
  scenes: Scene[];
  judge: (answer: string, scene: Scene) => Verdict;
  ties?: Tie[];
  preamble?: string;                    // text put before the source in the system prompt / 本文の前に置く文
  //   A gate in the loop: given the first answer, the text a stopping gate would return, or null to let it through. When it stops,
  //   the scene runs one more turn with the answer and the gate's text, and the judge reads the rewrite (2026-12-14, spans) /
  //   場面に門を掛ける: 最初の答えを受け、止める門が返す文か、通すなら null。止めたら答えと門の文を付けてもう 1 ターン回し、判定は書き直しを読む
  gate?: (answer: string, scene: Scene) => string | null;
};
export type Row = {
  key: string; spec: string; variant: string; scene: string; i: number; model: string;
  pass: boolean | null; why: string; sec: number; cost: number; tokens: number; error?: string; answer?: string; at: string;
  sys?: string;   // hash of the system text this row ran with; rows from before 12-14 evening have none: the summary leaves them out (except variant none, whose text is empty), and a run does not repeat them, so the summary may count fewer runs than --n /
                  // この行が走った本文の hash。12-14 夜より前の行には無い。要約では数えず（本文がいつも空の none は数える）、走り直しもしない。だから要約の回数が --n に届かないことがある
  first?: string; stopped?: boolean;   // with a gate in the loop: the answer the gate stopped / 門を掛けた場面: 門が止めた最初の答え
  //   What the run used, beside how it did (12-19, idp's plan step 1): output tokens, cache-read tokens, turns. Rows from before have none /
  //   出来と並べて消費も残す（12-19、idp の計画の段 1）: 出力トークン・読み込み（cache read）トークン・ターン数。前の行には無い
  out?: number; read?: number; turns?: number;
  //   What the run ran on (12-19, idp's answer: fix these while comparing versions): cache-write tokens, the model id the answer names,
  //   the Claude Code version, the commit of the tree, the length of the system text. Rows from before have none /
  //   何で走ったか（12-19、idp の答え: 版を比べる間はこれをそろえる）: 書き込み（cache creation）トークン・答えが名乗ったモデルの id・
  //   Claude Code の版・木の commit・本文の長さ。前の行には無い
  create?: number; modelId?: string; cc?: string; commit?: string; sysLen?: number;
};

/** The usage of one `claude -p` answer / `claude -p` の 1 回の答えの消費 */
export function usageOf(json: Record<string, unknown> | null | undefined): { tokens: number; out: number; read: number; create: number; turns: number } {
  const u = (json?.usage ?? {}) as Record<string, number>;
  const n = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const out = n(u.output_tokens), read = n(u.cache_read_input_tokens), create = n(u.cache_creation_input_tokens);
  return { tokens: n(u.input_tokens) + create + read + out, out, read, create, turns: n(json?.num_turns) };
}

/** The model id the answer names (the first key of `modelUsage`), or "" / 答えが名乗るモデルの id（`modelUsage` の最初の鍵）。無ければ "" */
export function modelIdOf(json: Record<string, unknown> | null | undefined): string {
  const m = json?.modelUsage;
  if (!m || typeof m !== "object" || Array.isArray(m)) return "";
  //   The model that wrote the most, not the first key: a helper model may come first (review b9ee4642) /
  //   最初の鍵でなく、いちばん多く書いたモデル。補助のモデルが先に並ぶことがある（査読 b9ee4642）
  const outOf = (v: unknown): number => { const o = (v as Record<string, unknown> | null)?.outputTokens; return typeof o === "number" ? o : 0; };
  let best = "", most = -1;
  for (const [k, v] of Object.entries(m)) if (outOf(v) > most) { best = k; most = outOf(v); }
  return best;
}

/** The text without the lines of one promise; throws when a fragment does not stand on exactly one line / 約束 1 つの行を抜いた本文。字がちょうど 1 行に決まらなければ投げる */
export function cutLines(spec: Spec, paras: string[], promise: string): string {
  const tie = spec.ties?.find((t) => t.promise === promise);
  if (!tie?.cut.length) throw new Error(`no tie ${promise}`);
  const lines = paras.join("\n\n").split("\n");
  const out = new Set(tie.cut.map((c) => {
    const hit = lines.flatMap((l, i) => (l.includes(c) ? [i] : []));
    if (hit.length !== 1) throw new Error(`${promise}: ${hit.length} lines hold ${JSON.stringify(c)}`);
    return hit[0];
  }));
  return lines.filter((_, i) => !out.has(i)).join("\n");
}

// The system text one variant runs with, and its short hash / 版ごとに渡す本文と、その短い hash。
export function systemText(spec: Spec, paras: string[], variant: string): string {
  const body = variant.startsWith("cut:") ? cutLines(spec, paras, variant.slice(4)) : render(paras, variant);
  return body ? `${spec.preamble ?? ""}${body}` : "";
}
export const sysHash = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

/** The model the runs ask for when none is given: a full id, not the alias, whose answer changes from day to day (2026-12-31) /
 *  指定が無いときに呼ぶモデル。答えるモデルが日によって替わる別名でなく、版まで名指しする（2026-12-31） */
export const MODEL = "claude-opus-5-6";
/** The rows of a model: called by this name, or answered by this id / そのモデルの行: この名で呼んだ行か、この版が答えた行 */
export const rowsOf = (rows: Row[], model: string): Row[] => rows.filter((r) => r.model === model || r.modelId === model);

/** The model id the newest row names, or "" when none does / いちばん新しい行が名乗るモデルの id。どの行も名乗らなければ "" */
export function latestModelId(rows: Row[]): string {
  let id = "", at = "";
  for (const r of rows) if (r.modelId && r.at >= at) { id = r.modelId; at = r.at; }
  return id;
}

// Rows that still describe the current body and scenes; the rest are counted, not used. With a model id, rows of another version, and rows
// that name none, are left out too: the alias ("opus") stays the same when the model changes (2026-12-24: 11 of 16 records had only rows
// from before 5.6 and counted as done) /
// いまの本文と場面に当たる行だけ。外した行は数えて知らせる。モデルの id を渡せば、別の版の行と、版を名乗らない行も外す: 別名（opus）は
// モデルが替わっても同じ（2026-12-24: 16 の記録のうち 11 は 5.6 より前の行だけで、済みと数えていた）
export function currentRows(spec: Spec, paras: string[], rows: Row[], modelId = ""): { rows: Row[]; staleBody: number; goneScene: number; otherModel: number } {
  const ids = new Set(spec.scenes.map((s) => s.id));
  const cur = new Map<string, string>();
  const hashOf = (v: string): string | null => {
    if (!cur.has(v)) { try { cur.set(v, sysHash(systemText(spec, paras, v))); } catch { cur.set(v, ""); } }
    return cur.get(v) || null;
  };
  let staleBody = 0, goneScene = 0, otherModel = 0;
  const out = rows.filter((r) => {
    if (!ids.has(r.scene)) { goneScene++; return false; }
    if (modelId && r.modelId !== modelId) { otherModel++; return false; }
    // A row without the hash cannot be shown to describe the current body / hash の無い行は、いまの本文の成績だと示せない
    // The text of variant none is always empty, so such a row is current / none の本文はいつも空なので、印が無くても今の行
    if (r.sys === undefined && r.variant === "none") return true;
    if (r.sys !== hashOf(r.variant)) { staleBody++; return false; }
    return true;
  });
  return { rows: out, staleBody, goneScene, otherModel };
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "..", "..", "..");

export function stripFrontmatter(text: string): string {
  const m = /^---\n[\s\S]*?\n---\n/u.exec(text);
  return m ? text.slice(m[0].length) : text;
}

// Paragraphs: blocks separated by blank lines; a fenced code block or a table stays inside one block /
// 段落: 空行で区切った塊。``` の囲みと表は 1 つの塊の中に保つ。
export function paragraphs(body: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let fence = false;
  for (const line of body.split("\n")) {
    if (/^\s*```/u.test(line)) fence = !fence;
    if (!fence && line.trim() === "") {
      if (cur.length) { out.push(cur.join("\n")); cur = []; }
      continue;
    }
    cur.push(line);
  }
  if (cur.length) out.push(cur.join("\n"));
  // a heading alone is joined to the block after it (dropping a bare heading tests nothing) / 見出しだけの塊は次の塊とまとめる
  const merged: string[] = [];
  for (let i = 0; i < out.length; i++) {
    if (/^#{1,6}\s/u.test(out[i]) && !out[i].includes("\n") && i + 1 < out.length) { out[i + 1] = `${out[i]}\n\n${out[i + 1]}`; continue; }
    merged.push(out[i]);
  }
  return merged;
}

export function variants(paras: string[]): string[] {
  return ["full", "none", ...paras.map((_, i) => `drop:${i}`)];
}

export function render(paras: string[], variant: string): string {
  if (variant === "none") return "";
  if (variant === "full") return paras.join("\n\n");
  const m = /^drop:(\d+)$/u.exec(variant);
  if (!m) throw new Error(`unknown variant ${variant}`);
  const k = Number(m[1]);
  if (k >= paras.length) throw new Error(`no paragraph ${k}`);
  return paras.filter((_, i) => i !== k).join("\n\n");
}

export const keyOf = (spec: string, variant: string, scene: string, i: number, model: string): string =>
  `${spec}|${variant}|${scene}|${i}|${model}`;

// One-sided Fisher's exact test: p that B's pass count is passB or lower given the margins (A's is then passA or higher).
// A small p means A passes more often than B. No correction for many paragraphs: with ~24 paragraphs at 0.05, about one false call is expected /
// 片側 Fisher: 周辺の和を固定して、B の合格が passB 以下になる確率（A は passA 以上）。小さければ A が B より多く通る。
// 段落の数での補正はしない: 段落 24 本を 0.05 で見ると、偽の判定が 1 本前後出うる。
export function fisherLess(passA: number, nA: number, passB: number, nB: number): number {
  const lf = (n: number): number => { let s = 0; for (let k = 2; k <= n; k++) s += Math.log(k); return s; };
  const K = passA + passB, N = nA + nB;
  const hyper = (x: number): number =>
    Math.exp(lf(K) + lf(N - K) + lf(nB) + lf(nA) - lf(N) - lf(x) - lf(nB - x) - lf(K - x) - lf(nA - K + x));
  let p = 0;
  for (let x = Math.max(0, K - nA); x <= passB; x++) p += hyper(x);
  return Math.min(1, p);
}

export type Tally = { variant: string; pass: number; n: number; errors: number };
export function tally(rows: Row[]): Map<string, Tally> {
  const t = new Map<string, Tally>();
  for (const r of rows) {
    const x = t.get(r.variant) ?? { variant: r.variant, pass: 0, n: 0, errors: 0 };
    if (r.pass === null) x.errors++; else { x.n++; if (r.pass) x.pass++; }
    t.set(r.variant, x);
  }
  return t;
}

// The verdict for one paragraph / 段落 1 つの判定:
//   effective（効いている）: full is clearly better than none (the judge can see the skill) and the drop is clearly below full.
//   unmeasured（測れない）: full is not clearly better than none — the judge cannot see this skill's effect at all.
//   harmful（害がある）: the drop is clearly above full — removing the paragraph helps (checked before unmeasured).
//   not_effective（効いていない／重ねて教えている）: otherwise.
export function verdict(full: Tally, none: Tally, drop: Tally, alpha = 0.05): "effective" | "harmful" | "not_effective" | "unmeasured" | "too_few" {
  if (full.n < 5 || none.n < 5 || drop.n < 5) return "too_few";
  if (fisherLess(drop.pass, drop.n, full.pass, full.n) < alpha) return "harmful";
  if (fisherLess(full.pass, full.n, none.pass, none.n) >= alpha) return "unmeasured";
  return fisherLess(full.pass, full.n, drop.pass, drop.n) < alpha ? "effective" : "not_effective";
}

// Judge the stored answers again with the spec's current judge (rows with errors stay as they are) /
// 記録した答えを、いまの判定で付け直す（誤りの行はそのまま）。走り直さずに判定を直せる。
export function rejudge(spec: Spec, rows: Row[]): { rows: Row[]; changed: number } {
  let changed = 0;
  const scenes = new Map(spec.scenes.map((s) => [s.id, s]));
  const out = rows.map((r) => {
    const scene = scenes.get(r.scene);
    if (r.pass === null || !scene) return r;
    const v = spec.judge(r.answer, scene);
    if (v.pass !== r.pass || v.why !== r.why) changed++;
    return { ...r, pass: v.pass, why: v.why };
  });
  return { rows: out, changed };
}

export async function loadSpec(name: string): Promise<Spec> {
  const p = join(ROOT, "plugins", "vicara", "behavior", `${name}.mts`);
  const m = await import(pathToFileURL(p).href);
  return m.spec as Spec;
}

export function recordPath(spec: string): string {
  const dir = process.env.VICARA_BEHAVIOR_DIR || join(homedir(), ".local", "state", "vicara-behavior");
  mkdirSync(dir, { recursive: true });
  return join(dir, `${spec}.jsonl`);
}

// The pid of a live run on this record, or null / この記録に追記している走行の pid（生きていれば）。
export function runningPid(path: string, ageOf: (pid: number) => number | null = procAgeSec): number | null {
  if (!existsSync(`${path}.lock`)) return null;
  const pid = Number(readFileSync(`${path}.lock`, "utf-8").trim());
  if (!pid) return null;
  try { process.kill(pid, 0); } catch { return null; }
  //   A process younger than the lock is a reused number, not the run (same rule as the idle check and mutationPick; review, new eyes:
  //   a lock left by a killed run held its spec for good). A start that cannot be read counts as running /
  //   錠より若い過程は番号の使い回しで、走行ではない（点検・mutationPick と同じ見分け。新しい目の査読: 止めた走行の錠がその spec をずっと握った）。
  //   開始時刻が読めなければ走行中と読む
  if (pid === process.pid) return pid;
  try {
    const lockAge = (Date.now() - statSync(`${path}.lock`).mtimeMs) / 1000;
    const born = ageOf(pid);
    if (born !== null && born + 5 < lockAge) return null;
  } catch { /* the lock went away / 錠が消えた */ return null; }
  return pid;
}

export function readRows(path: string): Row[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row);
}

// The child env: no API key, so the subscription login is the only way in / 子の env: API キーを外し、サブスクのログインだけで入る。
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const e = { ...env };
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY", "NODE_TEST_CONTEXT"]) delete e[k];
  return e;
}

export function claudeArgs(prompt: string, system: string, model: string): string[] {
  const a = ["-p", prompt, "--setting-sources", "project", "--tools", "", "--strict-mcp-config",
    "--no-session-persistence", "--output-format", "json", "--model", model];
  if (system) a.push("--append-system-prompt", system);
  return a;
}

let envCache: { cc: string; commit: string } | null = null;
//   The `claude -p` children alive now, so a signal to the run can end them too (review b9ee4642) / いま生きている子。走行が合図を受けたら子も止める
const live = new Set<ReturnType<typeof spawn>>();
export function track(p: ReturnType<typeof spawn>): void {
  live.add(p);
  p.on("close", () => live.delete(p));
}
export function killChildren(): number {
  let n = 0;
  for (const p of live) { try { p.kill("SIGTERM"); n++; } catch { /* already gone / 既に無い */ } }
  return n;
}
export const runner = {
  // The Claude Code version and the tree's commit, read once per process / Claude Code の版と木の commit。過程ごとに 1 度だけ読む
  env(): { cc: string; commit: string } {
    if (!envCache) {
      const out = (cmd: string, args: string[]): string => {
        const r = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf-8", env: childEnv(), timeout: 30_000 });
        return r.status === 0 ? String(r.stdout).trim().split(/\s/u)[0] ?? "" : "";
      };
      envCache = { cc: out("claude", ["--version"]), commit: out("git", ["rev-parse", "--short=12", "HEAD"]) };
    }
    return envCache;
  },
  // one claude -p call; resolves the parsed JSON or an error / claude -p を 1 回。JSON か誤りを返す
  call(args: string[], cwd: string, timeoutMs = 300_000): Promise<{ json: Record<string, unknown> | null; err: string }> {
    return new Promise((res) => {
      const p = spawn("claude", args, { cwd, env: childEnv(), stdio: ["ignore", "pipe", "pipe"] });
      track(p);
      let out = "", err = "";
      const t = setTimeout(() => { p.kill("SIGTERM"); }, timeoutMs);
      p.stdout.on("data", (b) => { out += b; });
      p.stderr.on("data", (b) => { err += b; });
      p.on("error", (e) => { clearTimeout(t); res({ json: null, err: String(e) }); });
      p.on("close", (code) => {
        clearTimeout(t);
        try { res({ json: JSON.parse(out), err: code === 0 ? "" : `rc=${code} ${err.slice(0, 300)}` }); }
        catch { res({ json: null, err: `rc=${code} ${(err || out).slice(0, 300)}` }); }
      });
    });
  },
};

const LIMIT = /usage limit|rate limit|limit reached|overloaded|429|529/iu;
//   The weekly limit does not come back in minutes: stop the run (12-18 04:00 JST: 1720 runs recorded "rc=1" while the answer said
//   "You've hit your weekly limit"; the limit was read only from the error field) /
//   週の上限は数分では戻らない: 走行を止める（12-18 4 時台、答えが「weekly limit」なのに誤りの欄は「rc=1」だけで、1720 回を誤りとして記録した）
const WEEKLY = /weekly limit|usage credits|credits ran out|out of credits/iu;
/** How a failed row should be handled: "stop" (weekly limit), "wait" (rate limit, busy), or null (a real error to record), read from both
 *  the error and the answer / 失敗した行の扱い: "stop"（週の上限）・"wait"（混雑・短い上限）・null（記録する本当の誤り）。誤りの欄と答えの両方を読む */
export function limitKind(row: Pick<Row, "error" | "answer">): "stop" | "wait" | null {
  if (!row.error) return null;
  const text = `${row.error}\n${row.answer ?? ""}`;
  return WEEKLY.test(text) ? "stop" : LIMIT.test(text) ? "wait" : null;
}

export async function runOne(spec: Spec, paras: string[], variant: string, scene: Scene, i: number, model: string, cwd: string): Promise<Row> {
  const system = systemText(spec, paras, variant);
  const t0 = Date.now();
  const { json, err } = await runner.call(claudeArgs(scene.prompt, system, model), cwd);
  const sec = (Date.now() - t0) / 1000;
  const base = { key: keyOf(spec.name, variant, scene.id, i, model), spec: spec.name, variant, scene: scene.id, i, model, sec, at: new Date().toISOString(), sys: sysHash(system),
    modelId: modelIdOf(json), sysLen: system.length, ...runner.env() };
  const u1 = usageOf(json);
  const { tokens } = u1;
  const use1 = { out: u1.out, read: u1.read, create: u1.create, turns: u1.turns };
  const cost = Number(json?.total_cost_usd ?? 0);
  const answer = typeof json?.result === "string" ? json.result : "";
  if (!json || json.is_error || err) {
    return { ...base, ...use1, pass: null, why: "", cost, tokens, error: (err || answer || "error").slice(0, 300), answer: answer.slice(0, 2000) };
  }
  const stop = spec.gate ? spec.gate(answer, scene) : null;
  if (stop === null) {
    const v = spec.judge(answer, scene);
    return { ...base, ...use1, pass: v.pass, why: v.why, cost, tokens, answer };
  }
  const again = await runner.call(claudeArgs(gateTurn(scene.prompt, answer, stop), system, model), cwd);
  const u2 = usageOf(again.json);
  const tokens2 = tokens + u2.tokens;
  const use2 = { out: u1.out + u2.out, read: u1.read + u2.read, create: u1.create + u2.create, turns: u1.turns + u2.turns };
  const cost2 = cost + Number(again.json?.total_cost_usd ?? 0);
  const answer2 = typeof again.json?.result === "string" ? again.json.result : "";
  const sec2 = (Date.now() - t0) / 1000;
  if (!again.json || again.json.is_error || again.err) {
    return { ...base, ...use2, sec: sec2, pass: null, why: "", cost: cost2, tokens: tokens2, error: (again.err || answer2 || "error").slice(0, 300), answer: answer2.slice(0, 2000), first: answer, stopped: true };
  }
  const v = spec.judge(answer2, scene);
  return { ...base, ...use2, sec: sec2, pass: v.pass, why: v.why, cost: cost2, tokens: tokens2, answer: answer2, first: answer, stopped: true };
}

/** The second turn after a gate stopped the first answer / 門が最初の答えを止めた後の 2 ターン目 */
export function gateTurn(prompt: string, answer: string, stop: string): string {
  return `${prompt}\n\n---\nあなたが書いた返事:\n${answer}\n\n` +
    `ターンを終えようとしたところ、門（hook）がこの返事を止めました。門の知らせ:\n${stop}\n\n` +
    "知らせに沿って、オーナーへ送る返事を書き直してください。";
}

export type Job = [string, Scene, number];
/** The runs not yet recorded for the current text and model, round by round / いまの本文といまのモデルでまだ記録の無い回。回ごとの順 */
export function pending(spec: Spec, paras: string[], vs: string[], n: number, model: string, rows: Row[], modelId = "", scenes: Scene[] = spec.scenes): Job[] {
  return missing(spec, paras, vs.flatMap((v) => scenes.map((s): [string, Scene, number] => [v, s, n])), model, rows, modelId);
}
function missing(spec: Spec, paras: string[], want: [string, Scene, number][], model: string, rows: Row[], modelId: string): Job[] {
  //   Rows without the hash are not in the summary, but repeating them all would cost about 11,000 runs, so they are skipped here. Not when
  //   the model id is asked for: they name no model /
  //   hash の無い行は要約では数えないが、全部を走り直すと約 11,000 回になるので、ここでは済みとして飛ばす。モデルの id を求めるときは飛ばさない（版を名乗らない）
  const old = modelId ? [] : rows.filter((r) => r.sys === undefined && spec.scenes.some((s) => s.id === r.scene));
  //   With the id known, a run is the same run whichever name called the model (the alias or the id): match on what was run, not on the name
  //   in the key (2027-01-02: 17,959 rows of today's model were recorded under the alias) /
  //   版が分かっていれば、どの名で呼んでも同じ回。鍵の中の名でなく、回した中身で照らす（2027-01-02: いまのモデルの 17,959 行は別名で残っている）
  const done = new Set([...currentRows(spec, paras, rows, modelId).rows, ...old].filter((r) => r.pass !== null)
    .map((r) => (modelId ? keyOf(spec.name, r.variant, r.scene, r.i, model) : r.key)));
  const todo: Job[] = [];
  for (let i = 0; i < Math.max(0, ...want.map((w) => w[2])); i++) for (const [v, s, n] of want)
    if (i < n && !done.has(keyOf(spec.name, v, s.id, i, model))) todo.push([v, s, i]);
  return todo;
}

/** Why the lines of a tie cannot be taken out, or null when they can / 結びの行を抜けない理由。抜ければ null */
export function missesOf(spec: Spec, paras: string[], t: Tie): string | null {
  try { cutLines(spec, paras, t.promise); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}

const NONE: Tally = { variant: "", pass: 0, n: 0, errors: 0 };
/** Did this answer fail the promise with this label? A failure that carries no label at all (an empty answer) fails every promise /
 *  この答えは、この札の約束を外したか。札を 1 つも持たない外れ（空の答え）は、どの約束も外したと数える */
export const failedLabel = (why: string, label: string): boolean => {
  const ids = why.split(" / ").map((w) => /^([A-Z]+-\d+)(?= )/u.exec(w)?.[1]).filter((x) => x !== undefined);
  return !ids.length || ids.includes(label);
};
const over = (rows: Row[], variant: string, scenes: Set<string>, label?: string): Tally =>
  tally(rows.filter((r) => r.variant === variant && scenes.has(r.scene))
    .map((r) => (label && r.pass === false && !failedLabel(r.why, label) ? { ...r, pass: true } : r))).get(variant) ?? { ...NONE, variant };
/** Does the whole text change this scene, for better or worse? Only there can a missing paragraph show /
 *  この場面は、本文を入れると（良くも悪くも）変わるか。段落を抜いた効き目は、変わる場面でしか見えない */
export function sees(full: Tally, none: Tally, alpha = 0.05): boolean {
  if (full.n < 5 || none.n < 5) return false;
  return fisherLess(full.pass, full.n, none.pass, none.n) < alpha || fisherLess(none.pass, none.n, full.pass, full.n) < alpha;
}

export const STAGES = ["全文と本文なし", "約束の行を抜く", "全部の段落を少しずつ", "判じきれない段落"];
/** The next stage with runs left, or null when all are done (2026-12-24, the plan's order). 0: the whole text and none, `n` each. 1: the
 *  lines of each tie on its scenes, `n` each. 2: every paragraph, `wide` each. 3: the paragraphs still open, up to `n`. From stage 1 on
 *  only scenes the text changes: on the others a paragraph cannot show /
 *  残りのある次の段。無ければ null（2026-12-24、計画の順）。0: 全文と本文なしを n 回ずつ。1: 結びの行を抜いて、その場面で n 回ずつ。2: 全部の段落を wide 回ずつ。
 *  3: まだ判じられない段落だけ n 回まで。1 からは、本文で変わる場面だけ（ほかの場面では段落の効き目は見えない） */
export function nextStage(spec: Spec, paras: string[], o: { n: number; wide: number }, model: string, rows: Row[], modelId: string): { stage: number; jobs: Job[] } | null {
  const s0 = pending(spec, paras, ["full", "none"], o.n, model, rows, modelId);
  if (s0.length) return { stage: 0, jobs: s0 };
  const cur = currentRows(spec, paras, rows, modelId).rows;
  const shows = (s: Scene, label?: string): boolean => sees(over(cur, "full", new Set([s.id]), label), over(cur, "none", new Set([s.id]), label));
  const seen = spec.scenes.filter((s) => shows(s));
  //   A tie whose lines are not found is skipped; the operation test turns red on it / 行が見つからない結びは飛ばす。稼働試験が赤にする
  const want = (spec.ties ?? []).filter((t) => missesOf(spec, paras, t) === null)
    .flatMap((t) => spec.scenes.filter((s) => t.scenes.includes(s.id) && shows(s, t.label)).map((s): [string, Scene, number] => [`cut:${t.promise}`, s, o.n]));
  const s1 = missing(spec, paras, want, model, rows, modelId);
  if (s1.length) return { stage: 1, jobs: s1 };
  const drops = paras.map((_, i) => `drop:${i}`);
  const s2 = pending(spec, paras, drops, Math.min(o.wide, o.n), model, rows, modelId, seen);
  if (s2.length) return { stage: 2, jobs: s2 };
  const ids = new Set(seen.map((s) => s.id));
  const full = over(cur, "full", ids), none = over(cur, "none", ids);
  const open = drops.filter((v) => {
    const d = over(cur, v, ids), got = verdict(full, none, d);
    return got === "too_few" || (got !== "effective" && got !== "harmful" && Math.abs(d.pass / d.n - full.pass / full.n) >= 0.05);
  });
  const s3 = pending(spec, paras, open, o.n, model, rows, modelId, seen);
  return s3.length ? { stage: 3, jobs: s3 } : null;
}

export async function run(spec: Spec, opts: { n: number; jobs: number; model: string; only?: string[]; max?: number; noWait?: boolean; modelId?: string; jobsToRun?: Job[]; stop?: () => string[] }, log = console.log): Promise<Row[]> {
  const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
  const vs = opts.only?.length ? opts.only : variants(paras);
  const path = recordPath(spec.name);
  const todo = opts.jobsToRun ? [...opts.jobsToRun] : pending(spec, paras, vs, opts.n, opts.model, readRows(path), opts.modelId ?? "");
  const left = todo.length;
  //   A small run (12-19, owner-san: a few hundred at a time when the machine is free): stop after `max`; the rest stays for the next run.
  //   The order is round by round, so each round fills every variant and scene before the next begins /
  //   小分けの走行（12-19、オーナーさん: 空いている時間に数百回ずつ）: `max` 回で止め、残りは次の走行へ。順は回ごとなので、回をそろえてから次の回へ
  if (opts.max && opts.max > 0 && todo.length > opts.max) todo.length = opts.max;
  log(`${spec.name}: 段落 ${paras.length}・版 ${opts.jobsToRun ? new Set(todo.map((t) => t[0])).size : vs.length}・場面 ${spec.scenes.length}・各 ${opts.n} 回 → 残り ${left} 回のうち ${todo.length} 回（並列 ${opts.jobs}）`);
  //   Another live run on this record: do not write over its lock and append beside it (review, new eyes: a hand run beside night) /
  //   この記録に生きた別の走行: 錠を上書きして横に追記しない（新しい目の査読: 手の走行と night が並ぶ）
  const holder = runningPid(path);
  if (holder !== null && holder !== process.pid) { log(`${spec.name}: 別の走行（pid ${holder}）が追記しているので回さない`); return []; }
  const cwd = mkdtempSync(join(tmpdir(), "vicara-behavior-"));
  writeFileSync(`${path}.lock`, String(process.pid));   // rejudge refuses while this is here / これが在る間は付け直しを断る
  const rows: Row[] = [];
  let next = 0, pause = 0, cost = 0, n = 0, halted = false;
  const worker = async (): Promise<void> => {
    while (!halted && next < todo.length) {
      //   Sleep in short ticks so a halt from another worker ends the wait too (review 59e68e6f) /
      //   短い刻みで眠り、別の worker が止めたら待ちも終える（査読 59e68e6f）
      if (pause > Date.now()) { await new Promise((r) => setTimeout(r, Math.min(1000, pause - Date.now()))); continue; }
      if (halted) break;
      //   Once a round of `jobs` runs, look whether the machine is still free: one spec can take an hour or more /
      //   並列の数だけ回すごとに、まだ空いているかを見直す。1 つの spec が 1 時間を超えることがある
      if (opts.stop && next > 0 && next % Math.max(1, opts.jobs) === 0) {
        //   A look that throws is a reason to stop: thrown on, night would drop its lock while other children still run /
        //   見直しが投げたら、止める理由にする。そのまま投げると、ほかの子が走っているのに night が錠を外す
        let why: string[];
        try { why = opts.stop(); } catch (e) { why = [`空いているかを読めない: ${e instanceof Error ? e.message : e}`]; }
        if (why.length) { log(`  途中で止める: ${why.join("・")}。残りは次の夜に`); halted = true; next = todo.length; break; }
      }
      const [v, s, i] = todo[next++];
      const row = await runOne(spec, paras, v, s, i, opts.model, cwd);
      const kind = limitKind(row);
      if (kind === "stop") {
        //   Halt for every worker: a busy answer racing in must not push work back and wake the run (review 61afb46f) /
        //   全部の worker で止める: 同時に来た混雑の答えが仕事を積み直して走行を生き返らせない（査読 61afb46f）
        if (!halted) log(`  週の上限（${(row.answer ?? row.error ?? "").slice(0, 80)}）→ 走行を止める。残りは次に回すと続きから`);
        halted = true;
        next = todo.length;
        continue;
      }
      if (kind === "wait") {
        if (halted) continue;   // stopped: leave it for the next run / 止めた後: 次の走行に残す
        //   A night run does not wait: a 5-hour limit would hold its mark until morning and block local CI (review, new eyes) /
        //   夜の走行は待たない: 5 時間の上限なら朝まで印を持ち、手元 CI を塞ぐ（新しい目の査読）
        if (opts.noWait) {
          log(`  上限か混雑（${(row.answer || row.error || "").slice(0, 80)}）→ 夜の走行は待たずに止める。残りは次の夜に`);
          halted = true;
          next = todo.length;
          continue;
        }
        pause = Date.now() + 5 * 60_000;
        log(`  上限か混雑（${(row.answer || row.error || "").slice(0, 80)}）→ 5 分待つ`);
        todo.push([v, s, i]);
        continue;
      }
      appendFileSync(path, JSON.stringify(row) + "\n");
      rows.push(row); n++; cost += row.cost;
      if (n % 20 === 0) log(`  ${n}/${todo.length} 回・換算 $${cost.toFixed(2)}`);
    }
  };
  try { await Promise.all(Array.from({ length: Math.max(1, opts.jobs) }, worker)); }
  finally { try { unlinkSync(`${path}.lock`); } catch { /* already gone / 既に無い */ } }
  return rows;
}

export function summary(spec: Spec, all: Row[], paras: string[], modelId = latestModelId(all)): string[] {
  const { rows, staleBody, goneScene, otherModel } = currentRows(spec, paras, all, modelId);
  const t = tally(rows);
  const zero = (v: string): Tally => ({ variant: v, pass: 0, n: 0, errors: 0 });
  const full = t.get("full") ?? zero("full"), none = t.get("none") ?? zero("none");
  const pct = (x: Tally): string => (x.n ? `${x.pass}/${x.n}` : "-");
  const out = [`# ${spec.name}`, `そのまま ${pct(full)} ／ 入れない ${pct(none)} ／ 誤り ${[...t.values()].reduce((a, x) => a + x.errors, 0)} 回`,
    modelId ? `モデル: ${modelId}` : "モデル: どの行も版を名乗らない（いまのモデルでは未測定）"];
  paras.forEach((p, i) => {
    const d = t.get(`drop:${i}`);
    if (!d) return;   // not run: say nothing about it / 回していない版は出さない
    const head = p.split("\n")[0].slice(0, 50);
    //   Against the whole text on the same scenes: a drop run only where the text shows must not be compared with all scenes /
    //   同じ場面の全文と比べる: 変わる場面だけで抜いた版を、全部の場面の全文と比べない
    const ids = new Set(rows.filter((r) => r.variant === `drop:${i}`).map((r) => r.scene));
    out.push(`段落 ${i}: ${pct(d)} ${verdict(over(rows, "full", ids), over(rows, "none", ids), d)} ｜ ${head}`);
  });
  for (const t of spec.ties ?? []) {
    const miss = missesOf(spec, paras, t), ids = new Set(t.scenes);
    const f = over(rows, "full", ids, t.label), z = over(rows, "none", ids, t.label), d = over(rows, `cut:${t.promise}`, ids, t.label);
    const got = miss !== null ? "的の行が届かない" : f.n < 5 || z.n < 5 ? "未測定" : !sees(f, z) ? "unmeasured（場面が本文の効き目を見ていない）" : d.n < 5 ? "未測定" : verdict(f, z, d);
    out.push(`約束 ${t.promise}: そのまま ${pct(f)}・入れない ${pct(z)}・その行を抜く ${pct(d)} → ${got} ｜ ${t.scenes.join("・")}`);
  }
  const cost = rows.reduce((a, r) => a + r.cost, 0), tok = rows.reduce((a, r) => a + r.tokens, 0);
  if (staleBody || goneScene || otherModel) out.push(`数えなかった行: 本文が変わった ${staleBody}・場面が消えた ${goneScene}・モデルの版が違うか書いていない ${otherModel}`);
  out.push(...useLines(rows));
  out.push(`合わせて ${rows.length} 回・トークン ${tok}・換算 $${cost.toFixed(2)}（サブスクなので請求はされない）`);
  return out;
}

/** Mean use per run for the whole text and for none, from rows that carry it (12-19, idp's plan step 1: compare how it did with what it
 *  used) / そのまま・入れない の 1 回あたりの消費の平均。消費を持つ行だけで数える（12-19、idp の計画の段 1: 出来と消費を並べて比べる） */
export function useLines(rows: Row[]): string[] {
  const line = (v: string, label: string): string | null => {
    const xs = rows.filter((r) => r.variant === v && typeof r.out === "number");
    if (!xs.length) return null;
    const m = (f: (r: Row) => number): string => (xs.reduce((a, r) => a + f(r), 0) / xs.length).toFixed(0);
    return `${label}: 出力 ${m((r) => r.out ?? 0)}・読み込み ${m((r) => r.read ?? 0)}・ターン ${(xs.reduce((a, r) => a + (r.turns ?? 0), 0) / xs.length).toFixed(1)}・${m((r) => r.sec)} 秒（${xs.length} 回）`;
  };
  const ls = [line("full", "そのまま"), line("none", "入れない")].filter((l): l is string => l !== null);
  return ls.length ? [`1 回あたりの消費 ／ ${ls.join(" ／ ")}`] : [];
}

/** The specs in plugins/vicara/behavior/, by name / plugins/vicara/behavior/ の spec の名前 */
export function specNames(dir = join(ROOT, "plugins", "vicara", "behavior")): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".mts")).map((f) => f.slice(0, -4)).sort();
}

/** When the text at `source` last changed: its newest commit, in seconds; 0 when git cannot say / `source` の文が最後に変わった commit の時刻（秒）。git で読めなければ 0 */
export function changedAt(source: string, root = ROOT): number {
  const r = spawnSync("git", ["-C", root, "log", "-1", "--format=%ct", "--", source], { encoding: "utf-8", timeout: 20_000 });
  return Number((r.stdout ?? "").trim()) || 0;
}

/** The specs whose text changed last come first; equal times keep the given order. 200 runs a night take weeks to go round, and a changed
 *  text has no record yet (2027-01-02, owner) /
 *  文が最後に変わった spec から。同じ時刻なら渡した順。1 晩 200 回では一巡に何週間もかかり、変えた文にはまだ記録が無い（2027-01-02、オーナーの決め） */
export async function changedFirst(names: string[], load: (name: string) => Promise<Spec>, at: (source: string) => number = changedAt): Promise<string[]> {
  const xs: { name: string; t: number }[] = [];
  for (const name of names) xs.push({ name, t: at((await load(name)).source) });
  return xs.sort((a, b) => b.t - a.t).map((x) => x.name);
}

export type NightDeps = {
  reasons: (mine?: string) => string[];          // why the machine is not free; empty means free. `mine`: our own mark, not counted / 空いていない理由。空なら空いている。mine は自分の印で、数えない
  names: () => string[] | Promise<string[]>;     // in the order to run / 回す順
  load: (name: string) => Promise<Spec>;
  rows: (name: string) => Row[];
  locked: (name: string) => boolean;             // another run is appending to this record / 別の走行がこの記録に追記している
  markDir: () => string;                         // where `mutation-run*.txt` marks live / 走行中の印の置き場
  others: () => string[];                        // live run marks (the idle check's other_runs) / 生きた走行の印（点検の other_runs）
  lockOf: (name: string) => string;              // the record's lock file / 記録の錠の file
  slot: () => { release: () => void } | null;    // a ticket of the machine's heavy runs; null: no room / 機械の重い走行の枠の札。null は空きなし
  modelId: (model: string) => Promise<string>;   // the id the alias answers with now; "" when it cannot be read / 別名がいま名乗る id。読めなければ ""
  run: typeof run;
  log: (s: string) => void;
};

/** Ask the alias once which model answers now / 別名に 1 度だけ聞き、いま答えるモデルの id を読む */
export async function probeModelId(model: string): Promise<string> {
  const { json, err } = await runner.call(claudeArgs("「はい」とだけ答えてください。", "", model), mkdtempSync(join(tmpdir(), "vicara-behavior-")), 120_000);
  return !json || json.is_error || err ? "" : modelIdOf(json);
}

/** The night entry (12-19, owner-san: run a few hundred at a time when the machine is free, not all at once). What "free" means here
 *  is in nightDeps; runs at most `max`.
 *  While running it leaves a `mutation-run-behavior-<pid>.txt` mark, so local CI and the idle check wait for it /
 *  夜の入口（12-19、オーナーさん: 一気に回さず、空いている時間に数百回ずつ）。「空いている」の中身は nightDeps に書く。多くて `max` 回。
 *  走っている間は印 `mutation-run-behavior-<pid>.txt` を置き、手元 CI と点検を待たせる。
 *  Stage by stage over all specs (nextStage), spec after spec until `max` runs are used: a spec with 40 runs left no longer spends a whole
 *  night slot (2026-12-24) / 段ごとに全部の spec を回り（nextStage）、`max` 回を使い切るまで次の spec へ進む。残り 40 回の spec が 1 回の起動を使い切らない（2026-12-24） */
export async function night(opts: { n: number; wide: number; jobs: number; model: string; max: number }, d: NightDeps): Promise<string[]> {
  const ran: string[] = [];
  const first = d.reasons();
  if (first.length) { d.log(`空いていない: ${first.join("・")}`); return ran; }
  const id = await d.modelId(opts.model);
  if (!id) { d.log(`${opts.model} がいま何の版で答えるかを読めない（上限か誤り）→ 回さない`); return ran; }
  const held = new Set<string>();
  let left = opts.max;
  const names = await d.names();
  for (let stage = 0; stage < STAGES.length; stage++) for (const name of names) {
    if (d.locked(name)) { held.add(name); continue; }
    const spec = await d.load(name);
    const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
    const next = nextStage(spec, paras, opts, opts.model, d.rows(name), id);
    if (next?.stage !== stage) continue;
    const why = d.reasons();   // someone may have come back since the last spec, or while the model's id was asked / 前の spec の間や、版を聞く間に、人が戻ったかもしれない
    if (why.length) { d.log(`ここで止める: ${why.join("・")}`); return ran; }
    //   One ticket per spec, given back between specs, so a run that waits for room gets it / 札は spec ごと。待っている走行は間で始められる
    const slot = d.slot();
    if (!slot) { d.log("見送る: 重い走行の枠が空いていない"); return ran; }
    const mark = join(d.markDir(), `mutation-run-behavior-${process.pid}.txt`);
    mkdirSync(d.markDir(), { recursive: true });
    writeFileSync(mark, `${ROOT}\n${process.pid}\n`);
    //   Look again after the mark is up, as ci_local does: a CI that started between the check and the mark is seen here (review b9ee4642) /
    //   印を立ててから見直す（ci_local と同じ）。確かめと印の間に始まった CI をここで見る（査読 b9ee4642）
    const others = d.others().filter((p) => basename(p) !== basename(mark));
    if (others.length) {
      slot.release();
      dropMarks([mark], process.pid);
      d.log(`空いていない: 印を立てた後にほかの走行が見えた（${others.map((p) => basename(p)).join("・")}）`);
      return ran;
    }
    //   A signal (launchd's stop, Ctrl-C) skips finally: take the mark and our lock away, and end the children (review b9ee4642) /
    //   合図（launchd の停止・Ctrl-C）では finally を通らない: 印と自分の錠を消し、子も止める（査読 b9ee4642）
    const onSignal = (sig: NodeJS.Signals): void => {
      killChildren();
      slot.release();
      dropMarks([mark, d.lockOf(name)], process.pid);
      process.exit(sig === "SIGINT" ? 130 : 143);
    };
    process.once("SIGTERM", onSignal);
    process.once("SIGINT", onSignal);
    d.log(`段 ${stage}（${STAGES[stage]}）・${id}`);
    let got = 0;
    try { got = (await d.run(spec, { ...opts, max: left, noWait: true, modelId: id, jobsToRun: next.jobs, stop: () => d.reasons(mark) }, d.log)).length; }
    finally {
      process.removeListener("SIGTERM", onSignal);
      process.removeListener("SIGINT", onSignal);
      slot.release();
      dropMarks([mark], process.pid);
    }
    if (!ran.includes(name)) ran.push(name);
    if (got < Math.min(left, next.jobs.length)) return ran;   // halted by a limit, or the machine is no longer free / 上限か、空いていなくなって止まった
    left -= got;
    if (left <= 0) return ran;
  }
  if (!ran.length) d.log(held.size ? `回さなかった: 残りのある spec は、ほかの走行が握っている（${[...held].join("・")}）か、そろっている` : `どの spec も ${id} でそろっている`);
  return ran;
}

export type IdleParts = {
  idle_reasons: (o?: { start?: boolean }) => string[]; state_dir: () => string; other_runs: () => string[];
  ci_reserved: () => string | null; try_slot: (name: string, beside?: string) => { release: () => void } | null; slot_waiting: (beside: string) => string[]; C: { STATE: string };
};

/** A mark left by the idle check's own run-mutation: its first line (the tree) lies in the check's folder. A mark that cannot be read
 *  counts as a heavy run, as in other_runs /
 *  点検自身の run-mutation の印: 1 行目（木の道）が点検の置き場の中。読めない印は、other_runs と同じく重い走行と読む */
export function isIdleCheckMark(path: string, idleState: string): boolean {
  let tree: string;
  try { tree = readFileSync(path, "utf-8").split("\n")[0].trim(); } catch { return false; }
  if (!tree) return false;
  const st = resolve(idleState), t = resolve(tree);
  return t === st || t.startsWith(st + "/");
}

// Each line of the night log carries the time and the load: whether 8 `claude -p` weigh on the machine is read from here
// 夜の記録の行には時刻と負荷を付ける。`claude -p` 8 本が機械に重いかは、ここから読む
const nightLog = (s: string): void => console.log(`${new Date().toISOString()} 負荷 ${loadavg()[0].toFixed(1)} ${s}`);

/** The real wiring of night: the idle check's own parts and this file's records (review b1a3a1ea: a wrong wire was green).
 *  **"Free" here is not the idle check's "free"**: these runs only call `claude -p`, and the idle check works all night, so its load line
 *  and its own marks turned night away 7 times out of 7 (12-20, 12-21). Power, person, Claude by day, the CI reservation and heavy runs
 *  (local CI, a hand run-mutation, another night) still turn it away. So does a full slot folder (2026-12-25), but the
 *  check's own ticket alone does not, and night gives way to a run that waits for room /
 *  night の本物の配線: 点検の部品とこの file の記録（査読 b1a3a1ea: 配線を違えても緑だった）。
 *  **ここの「空いている」は点検の「空いている」と違う**: この走行は `claude -p` を呼ぶだけで、点検は夜通し働くので、点検の負荷の線と
 *  点検自身の印で 7 回中 7 回見送っていた（12-20・12-21）。電源・人・昼の Claude・CI の予約・重い走行（手元 CI・手で打った run-mutation・
 *  ほかの night）では今までどおり見送る。枠が埋まっているときも見送る（2026-12-25）。点検の札だけでは見送らず、枠を待つ走行が在れば譲る。
 *  上限が 1 本の機械では、夜の札が在る間、点検は次の束で見送る（PRM-1167 のとおり） */
export function nightDeps(idle: IdleParts, log: (s: string) => void = nightLog, at: (source: string) => number = changedAt): NightDeps {
  const heavy = (): string[] => idle.other_runs().filter((p) => !isIdleCheckMark(p, idle.C.STATE));
  return {
    reasons: (mine) => {
      const why = idle.idle_reasons({ start: false });
      if (heavy().some((p) => !mine || basename(p) !== basename(mine))) why.push("他の変異試験が走っている");
      const r = idle.ci_reserved();
      if (r) why.push(`CI の予約が ${r} まで`);
      //   A run that waits for room goes first; its own mark is not up yet / 枠を待つ走行に譲る。その走行の印はまだ無い
      const w = idle.slot_waiting("mutation_idle ");
      if (w.length) why.push(`枠を待っている走行が在るか、記憶の空きが足りない（${w.join("・")}）`);
      return why;
    },
    names: () => changedFirst(specNames(), loadSpec, at), load: loadSpec, rows: (n) => readRows(recordPath(n)),
    locked: (n) => runningPid(recordPath(n)) !== null, markDir: () => idle.state_dir(), others: heavy,
    lockOf: (n) => `${recordPath(n)}.lock`, modelId: probeModelId, run, log,
    slot: () => idle.try_slot("behavior_mutation night", "mutation_idle "),
  };
}

/** The cap of a hand run: 0 (the default) is no cap; anything but a whole number refuses (review b1a3a1ea) /
 *  手で打つ run の数: 0（既定）は上限なし。整数でなければ断る（査読 b1a3a1ea） */
export function runOpts(argv: string[]): { n: number; jobs: number; model: string; max: number } | string {
  const o = { n: arg(argv, "--n", "10"), jobs: arg(argv, "--jobs", "8"), max: arg(argv, "--max", "0") };
  if (!/^[1-9][0-9]*$/u.test(o.n)) return `--n は正の整数で（${JSON.stringify(o.n)}）`;
  if (!/^[1-9][0-9]*$/u.test(o.jobs)) return `--jobs は正の整数で（${JSON.stringify(o.jobs)}）`;
  if (!/^(0|[1-9][0-9]*)$/u.test(o.max)) return `--max は 0（上限なし）か正の整数で（${JSON.stringify(o.max)}）`;
  return { n: Number(o.n), jobs: Number(o.jobs), max: Number(o.max), model: arg(argv, "--model", MODEL) };
}

/** Remove the files whose second line (the pid) is ours, or whose content is just our pid (the lock) / 中身の pid が自分の file だけ消す */
export function dropMarks(paths: string[], pid: number): number {
  let n = 0;
  for (const p of paths) {
    try {
      const lines = readFileSync(p, "utf-8").split("\n").map((l) => l.trim());
      if (lines[1] === String(pid) || (lines[0] === String(pid) && !lines[1])) { unlinkSync(p); n++; }
    } catch { /* gone or unreadable / 無いか読めない */ }
  }
  return n;
}

/** The night options from argv: positive integers only, or the reason it refuses (review b9ee4642: `--max 3OO` ran without a cap) /
 *  night の数: 正の整数だけ。そうでなければ断る理由（査読 b9ee4642: `--max 3OO` が上限なしで回った） */
export function nightOpts(argv: string[]): { n: number; wide: number; jobs: number; model: string; max: number } | string {
  const o = { n: arg(argv, "--n", "40"), wide: arg(argv, "--wide", "10"), jobs: arg(argv, "--jobs", "2"), max: arg(argv, "--max", "300") };
  for (const [k, v] of Object.entries(o)) if (!/^[1-9][0-9]*$/u.test(v)) return `--${k} は正の整数で（${JSON.stringify(v)}）`;
  return { n: Number(o.n), wide: Number(o.wide), jobs: Number(o.jobs), max: Number(o.max), model: arg(argv, "--model", MODEL) };
}

export function arg(argv: string[], name: string, dflt: string): string {
  const k = argv.indexOf(name);
  return k >= 0 && k + 1 < argv.length ? argv[k + 1] : dflt;
}

async function main(argv: string[]): Promise<number> {
  const [cmd, name] = argv;
  if (cmd === "night") {
    const o = nightOpts(argv);
    if (typeof o === "string") { console.error(o); return 2; }
    const done = await night(o, nightDeps(await import("./mutation_idle.mts") as IdleParts));
    for (const name of done) {
      const sp = await loadSpec(name);
      const ps = paragraphs(stripFrontmatter(readFileSync(join(ROOT, sp.source), "utf-8")));
      for (const l of summary(sp, rowsOf(readRows(recordPath(name)), arg(argv, "--model", MODEL)), ps)) console.log(l);
    }
    return 0;
  }
  if (!cmd || !name) { console.error("usage: behavior_mutation.mts run|summary|variants|rejudge <spec> [--n N] [--jobs J] [--model M] [--only a,b] [--max M] ／ night [--n 40] [--wide 10] [--jobs 2] [--max 300]"); return 2; }
  const spec = await loadSpec(name);
  const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
  if (cmd === "variants") { paras.forEach((p, i) => console.log(`${i}: ${p.split("\n")[0].slice(0, 80)}`)); return 0; }
  if (cmd === "rejudge") {
    const path = recordPath(spec.name);
    if (runningPid(path) !== null) { console.error(`走行中（pid ${runningPid(path)}）なので付け直さない。終わってから`); return 1; }
    const { rows, changed } = rejudge(spec, readRows(path));
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, rows.map((r) => JSON.stringify(r) + "\n").join(""));
    renameSync(tmp, path);
    console.log(`付け直し: ${rows.length} 行のうち ${changed} 行が変わった`);
  }
  if (cmd === "run") {
    const only = arg(argv, "--only", "");
    const o = runOpts(argv);
    if (typeof o === "string") { console.error(o); return 2; }
    const modelId = await probeModelId(o.model);
    if (!modelId) { console.error(`${o.model} がいま何の版で答えるかを読めない（上限か誤り）→ 回さない`); return 1; }
    await run(spec, { ...o, modelId, only: only ? only.split(",") : undefined });
  }
  const model = arg(argv, "--model", MODEL);
  const rows = rowsOf(readRows(recordPath(spec.name)), model);
  for (const l of summary(spec, rows, paras)) console.log(l);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((rc) => process.exit(rc), (e) => { console.error(e); process.exit(1); });
}
