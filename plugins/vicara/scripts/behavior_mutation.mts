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
//   node plugins/vicara/scripts/behavior_mutation.mts summary <spec>
//   node plugins/vicara/scripts/behavior_mutation.mts variants <spec>      (lists the paragraphs; runs nothing / 段落を並べるだけ)
// <spec> is a module in plugins/vicara/behavior/ (e.g. report-manners) / spec は plugins/vicara/behavior/ の部品。
// Records go to $VICARA_BEHAVIOR_DIR (default ~/.local/state/vicara-behavior/<spec>.jsonl), one line per run; a rerun
// skips keys already recorded, so a stopped run resumes / 記録は 1 回 1 行。走り直すと済んだ鍵を飛ばすので、止めても続きから。

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
  sys?: string;   // hash of the system text this row ran with; rows from before 12-14 evening have none and count as current /
                  // この行が走った本文の hash。12-14 夜より前の行には無く、いまの本文の行として数える
  first?: string; stopped?: boolean;   // with a gate in the loop: the answer the gate stopped / 門を掛けた場面: 門が止めた最初の答え
};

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
    if (r.sys !== undefined && r.sys !== hashOf(r.variant)) { staleBody++; return false; }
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
export function runningPid(path: string): number | null {
  if (!existsSync(`${path}.lock`)) return null;
  const pid = Number(readFileSync(`${path}.lock`, "utf-8").trim());
  if (!pid) return null;
  try { process.kill(pid, 0); return pid; } catch { return null; }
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

export const runner = {
  // one claude -p call; resolves the parsed JSON or an error / claude -p を 1 回。JSON か誤りを返す
  call(args: string[], cwd: string, timeoutMs = 300_000): Promise<{ json: Record<string, unknown> | null; err: string }> {
    return new Promise((res) => {
      const p = spawn("claude", args, { cwd, env: childEnv(), stdio: ["ignore", "pipe", "pipe"] });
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

export async function runOne(spec: Spec, paras: string[], variant: string, scene: Scene, i: number, model: string, cwd: string): Promise<Row> {
  const system = systemText(spec, paras, variant);
  const t0 = Date.now();
  const { json, err } = await runner.call(claudeArgs(scene.prompt, system, model), cwd);
  const sec = (Date.now() - t0) / 1000;
  const base = { key: keyOf(spec.name, variant, scene.id, i, model), spec: spec.name, variant, scene: scene.id, i, model, sec, at: new Date().toISOString(), sys: sysHash(system) };
  const usage = (json?.usage ?? {}) as Record<string, number>;
  const tokens = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.output_tokens ?? 0);
  const cost = Number(json?.total_cost_usd ?? 0);
  const answer = typeof json?.result === "string" ? json.result : "";
  if (!json || json.is_error || err) {
    return { ...base, pass: null, why: "", cost, tokens, error: (err || answer || "error").slice(0, 300), answer: answer.slice(0, 2000) };
  }
  const stop = spec.gate ? spec.gate(answer, scene) : null;
  if (stop === null) {
    const v = spec.judge(answer, scene);
    return { ...base, pass: v.pass, why: v.why, cost, tokens, answer };
  }
  const again = await runner.call(claudeArgs(gateTurn(scene.prompt, answer, stop), system, model), cwd);
  const u2 = (again.json?.usage ?? {}) as Record<string, number>;
  const tokens2 = tokens + (u2.input_tokens ?? 0) + (u2.cache_creation_input_tokens ?? 0) + (u2.cache_read_input_tokens ?? 0) + (u2.output_tokens ?? 0);
  const cost2 = cost + Number(again.json?.total_cost_usd ?? 0);
  const answer2 = typeof again.json?.result === "string" ? again.json.result : "";
  const sec2 = (Date.now() - t0) / 1000;
  if (!again.json || again.json.is_error || again.err) {
    return { ...base, sec: sec2, pass: null, why: "", cost: cost2, tokens: tokens2, error: (again.err || answer2 || "error").slice(0, 300), answer: answer2.slice(0, 2000), first: answer, stopped: true };
  }
  const v = spec.judge(answer2, scene);
  return { ...base, sec: sec2, pass: v.pass, why: v.why, cost: cost2, tokens: tokens2, answer: answer2, first: answer, stopped: true };
}

/** The second turn after a gate stopped the first answer / 門が最初の答えを止めた後の 2 ターン目 */
export function gateTurn(prompt: string, answer: string, stop: string): string {
  return `${prompt}\n\n---\nあなたが書いた返事:\n${answer}\n\n` +
    `ターンを終えようとしたところ、門（hook）がこの返事を止めました。門の知らせ:\n${stop}\n\n` +
    "知らせに沿って、オーナーへ送る返事を書き直してください。";
}

export async function run(spec: Spec, opts: { n: number; jobs: number; model: string; only?: string[] }, log = console.log): Promise<Row[]> {
  const paras = paragraphs(stripFrontmatter(readFileSync(join(ROOT, spec.source), "utf-8")));
  const vs = opts.only?.length ? opts.only : variants(paras);
  const path = recordPath(spec.name);
  const done = new Set(currentRows(spec, paras, readRows(path)).rows.filter((r) => r.pass !== null).map((r) => r.key));
  const todo: [string, Scene, number][] = [];
  for (let i = 0; i < opts.n; i++) for (const v of vs) for (const s of spec.scenes)
    if (!done.has(keyOf(spec.name, v, s.id, i, opts.model))) todo.push([v, s, i]);
  log(`${spec.name}: 段落 ${paras.length}・版 ${vs.length}・場面 ${spec.scenes.length}・各 ${opts.n} 回 → 残り ${todo.length} 回（並列 ${opts.jobs}）`);
  const cwd = mkdtempSync(join(tmpdir(), "vicara-behavior-"));
  writeFileSync(`${path}.lock`, String(process.pid));   // rejudge refuses while this is here / これが在る間は付け直しを断る
  const rows: Row[] = [];
  let next = 0, pause = 0, cost = 0, n = 0;
  const worker = async (): Promise<void> => {
    while (next < todo.length) {
      if (pause > Date.now()) { await new Promise((r) => setTimeout(r, pause - Date.now())); continue; }
      const [v, s, i] = todo[next++];
      const row = await runOne(spec, paras, v, s, i, opts.model, cwd);
      if (row.error && LIMIT.test(row.error)) {
        pause = Date.now() + 5 * 60_000;
        log(`  上限か混雑（${row.error.slice(0, 80)}）→ 5 分待つ`);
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
  out.push(`合わせて ${rows.length} 回・トークン ${tok}・換算 $${cost.toFixed(2)}（サブスクなので請求はされない）`);
  return out;
}

function arg(argv: string[], name: string, dflt: string): string {
  const k = argv.indexOf(name);
  return k >= 0 && k + 1 < argv.length ? argv[k + 1] : dflt;
}

async function main(argv: string[]): Promise<number> {
  const [cmd, name] = argv;
  if (!cmd || !name) { console.error("usage: behavior_mutation.mts run|summary|variants|rejudge <spec> [--n N] [--jobs J] [--model M] [--only a,b]"); return 2; }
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
    await run(spec, { n: Number(arg(argv, "--n", "10")), jobs: Number(arg(argv, "--jobs", "8")), model: arg(argv, "--model", "opus"), only: only ? only.split(",") : undefined });
  }
  const model = arg(argv, "--model", "opus");
  const rows = readRows(recordPath(spec.name)).filter((r) => r.model === model);
  for (const l of summary(spec, rows, paras)) console.log(l);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((rc) => process.exit(rc), (e) => { console.error(e); process.exit(1); });
}
