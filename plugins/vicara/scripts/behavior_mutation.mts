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
//   node plugins/vicara/scripts/behavior_mutation.mts run <spec> [--n 10] [--jobs 8] [--model opus] [--only full,none,drop:3]
//   node plugins/vicara/scripts/behavior_mutation.mts night [--n 40] [--jobs 2] [--max 300]   (from launchd: the first spec with runs left, when free /
//                                                                                    launchd から: 空いていれば、残りのある最初の spec を少しずつ)
//   node plugins/vicara/scripts/behavior_mutation.mts summary <spec>
//   node plugins/vicara/scripts/behavior_mutation.mts variants <spec>      (lists the paragraphs; runs nothing / 段落を並べるだけ)
// <spec> is a module in plugins/vicara/behavior/ (e.g. report-manners) / spec は plugins/vicara/behavior/ の部品。
// Records go to $VICARA_BEHAVIOR_DIR (default ~/.local/state/vicara-behavior/<spec>.jsonl), one line per run; a rerun
// skips keys already recorded, so a stopped run resumes / 記録は 1 回 1 行。走り直すと済んだ鍵を飛ばすので、止めても続きから。

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { procAgeSec } from "../hooks/run-guard.mts";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type Scene = { id: string; prompt: string };
export type Verdict = { pass: boolean; why: string };
export type Spec = {
  name: string;
  source: string;                       // path of the skill or agent file, relative to the repo / 本文の file（repo からの道）
  scenes: Scene[];
  judge: (answer: string, scene: Scene) => Verdict;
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

// The system text one variant runs with, and its short hash / 版ごとに渡す本文と、その短い hash。
export function systemText(spec: Spec, paras: string[], variant: string): string {
  const body = render(paras, variant);
  return body ? `${spec.preamble ?? ""}${body}` : "";
}
export const sysHash = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

// Rows that still describe the current body and scenes; the rest are counted, not used /
// いまの本文と場面に当たる行だけ。外した行は数えて知らせる。
export function currentRows(spec: Spec, paras: string[], rows: Row[]): { rows: Row[]; staleBody: number; goneScene: number } {
  const ids = new Set(spec.scenes.map((s) => s.id));
  const cur = new Map<string, string>();
  const hashOf = (v: string): string | null => {
    if (!cur.has(v)) { try { cur.set(v, sysHash(systemText(spec, paras, v))); } catch { cur.set(v, ""); } }
    return cur.get(v) || null;
  };
  let staleBody = 0, goneScene = 0;
  const out = rows.filter((r) => {
    if (!ids.has(r.scene)) { goneScene++; return false; }
    // A row without the hash cannot be shown to describe the current body / hash の無い行は、いまの本文の成績だと示せない
    // The text of variant none is always empty, so such a row is current / none の本文はいつも空なので、印が無くても今の行
    if (r.sys === undefined && r.variant === "none") return true;
    if (r.sys !== hashOf(r.variant)) { staleBody++; return false; }
    return true;
  });
  return { rows: out, staleBody, goneScene };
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

/** The runs not yet recorded for the current text, round by round / いまの本文でまだ記録の無い回。回ごとの順 */
export function pending(spec: Spec, paras: string[], vs: string[], n: number, model: string, rows: Row[]): [string, Scene, number][] {
  // Rows without the hash are not in the summary, but repeating them all would cost about 11,000 runs; skip them here /
  // hash の無い行は要約では数えないが、全部を走り直すと約 11,000 回になるので、ここでは済みとして飛ばす
  const old = rows.filter((r) => r.sys === undefined && spec.scenes.some((s) => s.id === r.scene));
  const done = new Set([...currentRows(spec, paras, rows).rows, ...old].filter((r) => r.pass !== null).map((r) => r.key));
  const todo: [string, Scene, number][] = [];
  for (let i = 0; i < n; i++) for (const v of vs) for (const s of spec.scenes)
    if (!done.has(keyOf(spec.name, v, s.id, i, model))) todo.push([v, s, i]);
  return todo;
}

export async function run(spec: Spec, opts: { n: number; jobs: number; model: string; only?: string[]; max?: number; noWait?: boolean }, log = console.log): Promise<Row[]> {
  const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
  const vs = opts.only?.length ? opts.only : variants(paras);
  const path = recordPath(spec.name);
  const todo = pending(spec, paras, vs, opts.n, opts.model, readRows(path));
  const left = todo.length;
  //   A small run (12-19, owner-san: a few hundred at a time when the machine is free): stop after `max`; the rest stays for the next run.
  //   The order is round by round, so each round fills every variant and scene before the next begins /
  //   小分けの走行（12-19、オーナーさん: 空いている時間に数百回ずつ）: `max` 回で止め、残りは次の走行へ。順は回ごとなので、回をそろえてから次の回へ
  if (opts.max && opts.max > 0 && todo.length > opts.max) todo.length = opts.max;
  log(`${spec.name}: 段落 ${paras.length}・版 ${vs.length}・場面 ${spec.scenes.length}・各 ${opts.n} 回 → 残り ${left} 回のうち ${todo.length} 回（並列 ${opts.jobs}）`);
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

export function summary(spec: Spec, all: Row[], paras: string[]): string[] {
  const { rows, staleBody, goneScene } = currentRows(spec, paras, all);
  const t = tally(rows);
  const zero = (v: string): Tally => ({ variant: v, pass: 0, n: 0, errors: 0 });
  const full = t.get("full") ?? zero("full"), none = t.get("none") ?? zero("none");
  const pct = (x: Tally): string => (x.n ? `${x.pass}/${x.n}` : "-");
  const out = [`# ${spec.name}`, `そのまま ${pct(full)} ／ 入れない ${pct(none)} ／ 誤り ${[...t.values()].reduce((a, x) => a + x.errors, 0)} 回`];
  paras.forEach((p, i) => {
    const d = t.get(`drop:${i}`);
    if (!d) return;   // not run: say nothing about it / 回していない版は出さない
    const head = p.split("\n")[0].slice(0, 50);
    out.push(`段落 ${i}: ${pct(d)} ${verdict(full, none, d)} ｜ ${head}`);
  });
  const cost = rows.reduce((a, r) => a + r.cost, 0), tok = rows.reduce((a, r) => a + r.tokens, 0);
  if (staleBody || goneScene) out.push(`数えなかった行: 本文が変わった ${staleBody}・場面が消えた ${goneScene}`);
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

export type NightDeps = {
  reasons: () => string[];                       // why the machine is not free; empty means free / 空いていない理由。空なら空いている
  names: () => string[];
  load: (name: string) => Promise<Spec>;
  rows: (name: string) => Row[];
  locked: (name: string) => boolean;             // another run is appending to this record / 別の走行がこの記録に追記している
  markDir: () => string;                         // where `mutation-run*.txt` marks live / 走行中の印の置き場
  others: () => string[];                        // live run marks (the idle check's other_runs) / 生きた走行の印（点検の other_runs）
  lockOf: (name: string) => string;              // the record's lock file / 記録の錠の file
  run: typeof run;
  log: (s: string) => void;
};

/** The night entry (12-19, owner-san: run a few hundred at a time when the machine is free, not all at once). Same "free" as the idle
 *  check (power, person, Claude by day, load, other runs, CI reservation); picks the first spec with runs left and runs at most `max`.
 *  While running it leaves a `mutation-run-behavior-<pid>.txt` mark, so local CI and the idle check wait for it /
 *  夜の入口（12-19、オーナーさん: 一気に回さず、空いている時間に数百回ずつ）。空いているかは点検と同じ（電源・人・昼の Claude・負荷・ほかの走行・CI の予約）。
 *  残りのある最初の spec を選び、多くて `max` 回回す。走っている間は印 `mutation-run-behavior-<pid>.txt` を置き、手元 CI と点検を待たせる */
export async function night(opts: { n: number; jobs: number; model: string; max: number }, d: NightDeps): Promise<string | null> {
  const why = d.reasons();
  if (why.length) { d.log(`空いていない: ${why.join("・")}`); return null; }
  const held: string[] = [];
  for (const name of d.names()) {
    if (d.locked(name)) { held.push(name); continue; }
    const spec = await d.load(name);
    const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
    if (!pending(spec, paras, variants(paras), opts.n, opts.model, d.rows(name)).length) continue;
    const mark = join(d.markDir(), `mutation-run-behavior-${process.pid}.txt`);
    mkdirSync(d.markDir(), { recursive: true });
    writeFileSync(mark, `${ROOT}\n${process.pid}\n`);
    //   Look again after the mark is up, as ci_local does: a CI that started between the check and the mark is seen here (review b9ee4642) /
    //   印を立ててから見直す（ci_local と同じ）。確かめと印の間に始まった CI をここで見る（査読 b9ee4642）
    const others = d.others().filter((p) => basename(p) !== basename(mark));
    if (others.length) {
      dropMarks([mark], process.pid);
      d.log(`空いていない: 印を立てた後にほかの走行が見えた（${others.map((p) => basename(p)).join("・")}）`);
      return null;
    }
    //   A signal (launchd's stop, Ctrl-C) skips finally: take the mark and our lock away, and end the children (review b9ee4642) /
    //   合図（launchd の停止・Ctrl-C）では finally を通らない: 印と自分の錠を消し、子も止める（査読 b9ee4642）
    const onSignal = (sig: NodeJS.Signals): void => {
      killChildren();
      dropMarks([mark, d.lockOf(name)], process.pid);
      process.exit(sig === "SIGINT" ? 130 : 143);
    };
    process.once("SIGTERM", onSignal);
    process.once("SIGINT", onSignal);
    try { await d.run(spec, { ...opts, noWait: true }, d.log); }
    finally {
      process.removeListener("SIGTERM", onSignal);
      process.removeListener("SIGINT", onSignal);
      dropMarks([mark], process.pid);
    }
    return name;
  }
  d.log(held.length ? `回さなかった: 残りのある spec は、ほかの走行が握っている（${held.join("・")}）か、そろっている` : `どの spec も各 ${opts.n} 回そろっている`);
  return null;
}

export type IdleParts = { idle_reasons: () => string[]; state_dir: () => string; other_runs: () => string[] };
/** The real wiring of night: the idle check's own parts and this file's records (review b1a3a1ea: a wrong wire was green) /
 *  night の本物の配線: 点検の部品とこの file の記録（査読 b1a3a1ea: 配線を違えても緑だった） */
export function nightDeps(idle: IdleParts, log: (s: string) => void = console.log): NightDeps {
  return {
    reasons: () => idle.idle_reasons(), names: () => specNames(), load: loadSpec, rows: (n) => readRows(recordPath(n)),
    locked: (n) => runningPid(recordPath(n)) !== null, markDir: () => idle.state_dir(), others: () => idle.other_runs(),
    lockOf: (n) => `${recordPath(n)}.lock`, run, log,
  };
}

/** The cap of a hand run: 0 (the default) is no cap; anything but a whole number refuses (review b1a3a1ea) /
 *  手で打つ run の数: 0（既定）は上限なし。整数でなければ断る（査読 b1a3a1ea） */
export function runOpts(argv: string[]): { n: number; jobs: number; model: string; max: number } | string {
  const o = { n: arg(argv, "--n", "10"), jobs: arg(argv, "--jobs", "8"), max: arg(argv, "--max", "0") };
  if (!/^[1-9][0-9]*$/u.test(o.n)) return `--n は正の整数で（${JSON.stringify(o.n)}）`;
  if (!/^[1-9][0-9]*$/u.test(o.jobs)) return `--jobs は正の整数で（${JSON.stringify(o.jobs)}）`;
  if (!/^(0|[1-9][0-9]*)$/u.test(o.max)) return `--max は 0（上限なし）か正の整数で（${JSON.stringify(o.max)}）`;
  return { n: Number(o.n), jobs: Number(o.jobs), max: Number(o.max), model: arg(argv, "--model", "opus") };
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
export function nightOpts(argv: string[]): { n: number; jobs: number; model: string; max: number } | string {
  const o = { n: arg(argv, "--n", "40"), jobs: arg(argv, "--jobs", "2"), max: arg(argv, "--max", "300") };
  for (const [k, v] of Object.entries(o)) if (!/^[1-9][0-9]*$/u.test(v)) return `--${k} は正の整数で（${JSON.stringify(v)}）`;
  return { n: Number(o.n), jobs: Number(o.jobs), max: Number(o.max), model: arg(argv, "--model", "opus") };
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
    if (done) {
      const sp = await loadSpec(done);
      const ps = paragraphs(stripFrontmatter(readFileSync(join(ROOT, sp.source), "utf-8")));
      for (const l of summary(sp, readRows(recordPath(done)).filter((r) => r.model === arg(argv, "--model", "opus")), ps)) console.log(l);
    }
    return 0;
  }
  if (!cmd || !name) { console.error("usage: behavior_mutation.mts run|summary|variants|rejudge <spec> [--n N] [--jobs J] [--model M] [--only a,b] [--max M] ／ night [--n 40] [--jobs 2] [--max 300]"); return 2; }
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
    await run(spec, { ...o, only: only ? only.split(",") : undefined });
  }
  const model = arg(argv, "--model", "opus");
  const rows = readRows(recordPath(spec.name)).filter((r) => r.model === model);
  for (const l of summary(spec, rows, paras)) console.log(l);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((rc) => process.exit(rc), (e) => { console.error(e); process.exit(1); });
}
