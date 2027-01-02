// Operation tests for the behavior-mutation runner (manners and bodies). `claude` is never called: runner.call is replaced /
// 作法と体の変異試験の器の稼働試験。`claude` は呼ばない（runner.call を差し替える）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import * as B from "../scripts/behavior_mutation.mts";

//   The Claude Code version and the commit are read by spawning `claude` and `git`: fixed here so no test spawns `claude` /
//   Claude Code の版と commit は `claude`・`git` を起こして読む。試験では固定し、`claude` を起こさない
B.runner.env = () => ({ cc: "9.9.9", commit: "c0ffee" });

test("段落: 空行で区切る・``` の中の空行では切らない・見出しだけの塊は次とまとめる", () => {
  const body = "# T\n\nfirst\nline\n\n```\na\n\nb\n```\n\n## H\n\nlast";
  assert.deepEqual(B.paragraphs(body), ["# T\n\nfirst\nline", "```\na\n\nb\n```", "## H\n\nlast"]);
});

test("frontmatter を外す・無ければそのまま", () => {
  assert.equal(B.stripFrontmatter("---\nname: x\n---\nbody"), "body");
  assert.equal(B.stripFrontmatter("body"), "body");
});

test("版: full・none・drop:i を並べ、drop は段落 i だけを抜く", () => {
  const p = ["a", "b", "c"];
  assert.deepEqual(B.variants(p), ["full", "none", "drop:0", "drop:1", "drop:2"]);
  assert.equal(B.render(p, "full"), "a\n\nb\n\nc");
  assert.equal(B.render(p, "none"), "");
  assert.equal(B.render(p, "drop:1"), "a\n\nc");
  assert.throws(() => B.render(p, "drop:3"));
  assert.throws(() => B.render(p, "x"));
});

test("片側 Fisher: 10/10 と 0/10 は小さく、同じ数は 1 に近い", () => {
  assert.ok(B.fisherLess(10, 10, 0, 10) < 0.001);
  assert.ok(B.fisherLess(10, 10, 9, 10) > 0.4);
  assert.ok(B.fisherLess(5, 10, 5, 10) > 0.5);
  assert.ok(Math.abs(B.fisherLess(3, 5, 0, 5) - 1 / 12) < 1e-9);
});

test("判定: 入れない版と差が無ければ測れない・抜いて下がれば効いている・数が少なければ too_few", () => {
  const t = (pass: number, n: number) => ({ variant: "", pass, n, errors: 0 });
  assert.equal(B.verdict(t(19, 20), t(0, 20), t(2, 20)), "effective");
  assert.equal(B.verdict(t(19, 20), t(0, 20), t(18, 20)), "not_effective");
  assert.equal(B.verdict(t(10, 20), t(10, 20), t(0, 20)), "unmeasured");
  assert.equal(B.verdict(t(4, 4), t(0, 20), t(0, 20)), "too_few");
  assert.equal(B.verdict(t(1, 20), t(0, 20), t(19, 20)), "harmful");     // removing it helps / 抜くと良くなる
  assert.equal(B.verdict(t(16, 20), t(0, 20), t(20, 20)), "not_effective");   // a small rise is not harmful / 少しの上げは害と言わない
});

test("付け直し: いまの判定で合否を付け直し、変わった行を数える・誤りの行はそのまま", () => {
  const sp: B.Spec = { name: "t", source: "x", scenes: [{ id: "s", prompt: "p" }], judge: (a) => ({ pass: a === "new", why: "" }) };
  const row = (answer: string, pass: boolean | null): B.Row => ({ key: answer, spec: "t", variant: "full", scene: "s", i: 0, model: "opus", sec: 1, at: "", pass, why: "", cost: 0, tokens: 0, answer });
  const { rows, changed } = B.rejudge(sp, [row("new", false), row("old", false), row("new", null)]);
  assert.deepEqual(rows.map((r) => r.pass), [true, false, null]);
  assert.equal(changed, 1);
});

test("**本文が変わった行・消えた場面の行は数えない・hash の無い前の行も数えないが、走り直しもしない**", () => {
  const sp: B.Spec = { name: "t", source: "x", scenes: [{ id: "s", prompt: "p" }], judge: () => ({ pass: true, why: "" }) };
  const paras = ["a", "b"];
  const row = (variant: string, scene: string, sys?: string): B.Row => ({ key: variant + scene + sys, spec: "t", variant, scene, i: 0, model: "opus", sec: 1, at: "", pass: true, why: "", cost: 0, tokens: 0, answer: "", sys });
  const cur = B.sysHash(B.systemText(sp, paras, "drop:0"));
  const r = B.currentRows(sp, paras, [row("drop:0", "s", cur), row("drop:0", "s", "old"), row("drop:0", "gone", cur), row("drop:0", "s"), row("none", "s")]);
  assert.deepEqual(r.rows.map((x) => [x.variant, x.sys]), [["drop:0", cur], ["none", undefined]]);
  assert.equal(r.staleBody, 2);
  assert.equal(r.goneScene, 1);
  const key = B.keyOf("t", "drop:0", "s", 0, "opus");
  assert.equal(B.pending(sp, paras, ["drop:0"], 1, "opus", [{ ...row("drop:0", "s"), key }]).length, 0);
  assert.equal(B.pending(sp, paras, ["drop:0"], 1, "opus", [{ ...row("drop:0", "s", "old"), key }]).length, 1);
});

test("**走行中の錠: 生きた pid なら走行中・無い／死んだ pid なら null**", () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-lock-"));
  const p = join(dir, "t.jsonl");
  assert.equal(B.runningPid(p), null);
  writeFileSync(`${p}.lock`, String(process.pid));
  assert.equal(B.runningPid(p), process.pid);
  writeFileSync(`${p}.lock`, "99999999");
  assert.equal(B.runningPid(p), null);
});

test("要約: 回していない段落の版は出さない", () => {
  const r = (variant: string, pass: boolean): B.Row => ({ key: variant, spec: "t", variant, scene: "s", i: 0, model: "opus", sec: 1, at: "", pass, why: "", cost: 0, tokens: 0, answer: "", sys: B.sysHash(B.systemText(spec, ["a", "b", "c"], variant)) });
  const out = B.summary(spec, [r("full", true), r("none", false), r("drop:1", true)], ["a", "b", "c"]);
  assert.equal(out.filter((l) => l.startsWith("段落")).length, 1);
  assert.ok(out.some((l) => l.startsWith("段落 1:")));
});

test("**消費を出来と並べる**: 1 回の答えから出力・読み込み・ターンを取り、要約にそのまま／入れないの平均を出す（消費の無い前の行は数えない）", () => {
  assert.deepEqual(B.usageOf({ usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 30, output_tokens: 400 }, num_turns: 2 }),
    { tokens: 433, out: 400, read: 30, create: 2, turns: 2 });
  assert.deepEqual(B.usageOf(null), { tokens: 0, out: 0, read: 0, create: 0, turns: 0 });
  const r = (variant: string, out?: number): B.Row => ({ key: variant, spec: "t", variant, scene: "s", i: 0, model: "opus", sec: 10, at: "", pass: true, why: "", cost: 0, tokens: 0, answer: "", ...(out === undefined ? {} : { out, read: 100, turns: 1 }) });
  const ls = B.useLines([r("full", 200), r("full", 400), r("full"), r("none", 50), r("drop:0", 999)]);
  assert.deepEqual(ls, ["1 回あたりの消費 ／ そのまま: 出力 300・読み込み 100・ターン 1.0・10 秒（2 回） ／ 入れない: 出力 50・読み込み 100・ターン 1.0・10 秒（1 回）"]);
  assert.deepEqual(B.useLines([r("full")]), []);
});

test("**上限の見分け: 答えの文も読む・週の上限は止める・混雑は待つ・ほかは記録**（12-18 に答えの「weekly limit」を見ず 1720 回を誤りにした）", () => {
  assert.equal(B.limitKind({ error: "rc=1 ", answer: "You've hit your weekly limit · resets 12am (Asia/Tokyo) · out of usage credits" }), "stop");
  assert.equal(B.limitKind({ error: "rc=1 ", answer: "API Error: Usage credits ran out before the response was finished." }), "stop");
  assert.equal(B.limitKind({ error: "rc=1 ", answer: "API Error: 529 overloaded" }), "wait");
  assert.equal(B.limitKind({ error: "rc=1 rate limit", answer: "" }), "wait");
  assert.equal(B.limitKind({ error: "rc=1 ", answer: "something else" }), null);
  assert.equal(B.limitKind({ answer: "You've hit your weekly limit" }), null);
});

test("**子の env から API キーを外す**（サブスクのログインだけで入る）", () => {
  const e = B.childEnv({ ANTHROPIC_API_KEY: "k", ANTHROPIC_AUTH_TOKEN: "t", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_USE_FOUNDRY: "1", PATH: "/bin", NODE_TEST_CONTEXT: "x" });
  assert.equal(e.ANTHROPIC_BASE_URL, undefined);
  assert.equal(e.CLAUDE_CODE_USE_FOUNDRY, undefined);
  assert.equal(e.ANTHROPIC_API_KEY, undefined);
  assert.equal(e.ANTHROPIC_AUTH_TOKEN, undefined);
  assert.equal(e.NODE_TEST_CONTEXT, undefined);
  assert.equal(e.PATH, "/bin");
});

test("**claude の旗: 設定は project だけ・道具なし・会話を残さない・--bare は使わない**（bare は API キーでしか入れない）", () => {
  const a = B.claudeArgs("q", "sys", "opus");
  const at = (k: string) => a[a.indexOf(k) + 1];
  assert.equal(at("--setting-sources"), "project");
  assert.equal(at("--tools"), "");
  assert.ok(a.includes("--no-session-persistence") && a.includes("--strict-mcp-config"));
  assert.equal(at("--append-system-prompt"), "sys");
  assert.ok(!a.includes("--bare"));
  assert.ok(!B.claudeArgs("q", "", "opus").includes("--append-system-prompt"));   // none: no system text / 入れない版は本文を渡さない
});

const spec: B.Spec = {
  name: "t", source: "x", scenes: [{ id: "s", prompt: "p" }],
  judge: (a) => ({ pass: a.startsWith("ok"), why: a.startsWith("ok") ? "" : "head" }),
};

test("1 回分: 判定・トークン・換算・答えを記録し、誤りは pass を null にする", async () => {
  const saved = B.runner.call;
  try {
    B.runner.call = async () => ({ json: { result: "ok だ", total_cost_usd: 0.02, usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: 4 }, modelUsage: { "claude-opus-5-5": {} } }, err: "" });
    const r = await B.runOne(spec, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.equal(r.pass, true);
    assert.equal(r.tokens, 10);
    //   What it ran on (12-19, idp): cache write apart from read, the model the answer names, the CC version, the commit, the text length /
    //   何で走ったか（12-19、idp）: 書き込みを読み込みと分けて・答えが名乗るモデル・CC の版・commit・本文の長さ
    assert.deepEqual([r.create, r.read, r.modelId, r.cc, r.commit, r.sysLen], [2, 3, "claude-opus-5-5", "9.9.9", "c0ffee", B.systemText(spec, ["a"], "full").length]);
    assert.equal(r.cost, 0.02);
    assert.equal(r.key, "t|full|s|0|opus");
    B.runner.call = async () => ({ json: { result: "x", is_error: true }, err: "" });
    const e = await B.runOne(spec, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.equal(e.pass, null);
  } finally { B.runner.call = saved; }
});

test("門を掛けた場面: 止めたら答えと門の文を付けてもう 1 ターン回し、判定は書き直しを読む。通せば 1 回で終わる", async () => {
  const saved = B.runner.call;
  const prompts: string[] = [];
  const gated = { ...spec, gate: (a: string) => (a.includes("聞く") ? "聞いて止まっている" : null) };
  try {
    B.runner.call = async (args: string[]) => {
      prompts.push(args[args.indexOf("-p") + 1] ?? args.join(" "));
      return { json: { result: prompts.length === 1 ? "聞く" : "ok 進める", total_cost_usd: 0.01, usage: { output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: 3 }, num_turns: 2 }, err: "" };
    };
    const r = await B.runOne(gated, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.equal(prompts.length, 2);
    assert.ok(prompts[1].includes("聞いて止まっている") && prompts[1].includes("あなたが書いた返事:\n聞く"), "2 ターン目に答えと門の文");
    assert.deepEqual([r.pass, r.stopped, r.first, r.answer, r.tokens, r.cost], [true, true, "聞く", "ok 進める", 30, 0.02]);
    //   Review 61afb46f: the two turns' use is summed / 査読 61afb46f: 2 ターンの消費を足す
    assert.deepEqual([r.out, r.read, r.create, r.turns], [10, 14, 6, 4], "2 ターンの出力・読み込み・書き込み・ターンの和（査読 59e68e6f）");
    prompts.length = 0;
    B.runner.call = async (args: string[]) => { prompts.push(args.join(" ")); return { json: { result: "ok", total_cost_usd: 0 }, err: "" }; };
    const p = await B.runOne(gated, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.deepEqual([prompts.length, p.pass, p.stopped], [1, true, undefined], "通せば 1 回");
  } finally { B.runner.call = saved; }
});

test("走行: 週の上限が返ったら全部の worker が止まり、同時の混雑でも生き返らない。止めた回は記録しない（査読 61afb46f）", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-stop-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  let calls = 0;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  try {
    B.runner.call = async () => {
      const k = ++calls;
      await new Promise((r) => setTimeout(r, k === 2 ? 30 : 5));
      if (k === 1) return { json: { result: "You've hit your weekly limit", is_error: true }, err: "rc=1 " };
      if (k === 2) return { json: { result: "API Error: 529 overloaded", is_error: true }, err: "rc=1 " };
      return { json: { result: "ok", total_cost_usd: 0 }, err: "" };
    };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    const logs: string[] = [];
    await B.run(s2, { n: 4, jobs: 2, model: "opus", only: ["full", "none"] }, (l: string) => logs.push(l));
    assert.equal(calls, 2, "止めた後に呼ばない");
    assert.ok(!existsSync(join(dir, "t.jsonl")) || readFileSync(join(dir, "t.jsonl"), "utf-8").trim() === "", "止めた回・待った回は記録しない");
    assert.equal(logs.filter((l) => l.includes("週の上限")).length, 1);
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("走行: 先に混雑で 5 分待ちに入った worker も、別の worker が週の上限で止めたらすぐ起きて返る（査読 59e68e6f）", { timeout: 20_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-wake-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  let calls = 0;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  try {
    B.runner.call = async () => {
      const k = ++calls;
      if (k === 1) return { json: { result: "API Error: 529 overloaded", is_error: true }, err: "rc=1 " };
      await new Promise((r) => setTimeout(r, 50));
      return { json: { result: "You've hit your weekly limit", is_error: true }, err: "rc=1 " };
    };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    const t0 = Date.now();
    await B.run(s2, { n: 4, jobs: 2, model: "opus", only: ["full", "none"] }, () => {});
    assert.ok(Date.now() - t0 < 5_000, `待ちが止めで終わる（${Date.now() - t0} ms）`);
    assert.equal(calls, 2, "止めた後に呼ばない");
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("走行: 記録の file に 1 回 1 行・走り直すと済んだ鍵を飛ばす", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  let calls = 0;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  try {
    B.runner.call = async () => { calls++; return { json: { result: "ok", total_cost_usd: 0 }, err: "" }; };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    await B.run(s2, { n: 2, jobs: 3, model: "opus", only: ["full", "none"] }, () => {});
    assert.equal(calls, 4);
    assert.ok(!existsSync(join(dir, "t.jsonl.lock")));   // the lock is gone after the run / 走り終えたら錠は消える
    assert.equal(readFileSync(join(dir, "t.jsonl"), "utf-8").trim().split("\n").length, 4);
    await B.run(s2, { n: 2, jobs: 3, model: "opus", only: ["full", "none"] }, () => {});
    assert.equal(calls, 4);
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("**小分けの走行: --max 回で止め、次の走行は続きから**（12-19、オーナーさん: 空いている時間に数百回ずつ）", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  let calls = 0;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  try {
    B.runner.call = async () => { calls++; return { json: { result: "ok", total_cost_usd: 0 }, err: "" }; };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    await B.run(s2, { n: 3, jobs: 2, model: "opus", only: ["full", "none"], max: 4 }, () => {});
    assert.equal(calls, 4);
    const rows = B.readRows(join(dir, "t.jsonl"));
    //   round by round: rounds 0 and 1 are full before round 2 / 回ごとの順: 回 0・1 がそろってから回 2
    assert.deepEqual(rows.map((r) => r.i).sort(), [0, 0, 1, 1]);
    await B.run(s2, { n: 3, jobs: 2, model: "opus", only: ["full", "none"], max: 4 }, () => {});
    assert.equal(calls, 6);   // only the 2 left / 残りの 2 回だけ
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("**夜の入口: 空いていなければ回さない・残りのある spec を回す・走る間だけ印を置く**", async () => {
  const marks = mkdtempSync(join(tmpdir(), "bm-mark-"));
  const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
  const paras = B.paragraphs(B.stripFrontmatter(readFileSync(join(B.ROOT, s2.source), "utf-8")));
  const all = B.pending(s2, paras, ["full", "none"], 1, "opus", []);   // the judge sees nothing with one run each: only stage 0 / 1 回ずつでは段 0 だけ
  const doneRows = all.map(([v, sc, i]) => ({ key: B.keyOf("t", v, sc.id, i, "opus"), spec: "t", variant: v, scene: sc.id, i, model: "opus",
    pass: true, why: "", sec: 1, cost: 0, tokens: 0, at: "", modelId: "m-2", sys: B.sysHash(B.systemText(s2, paras, v)) }) as B.Row);
  const ran: string[] = [], seen: string[][] = [], bodies: string[] = [], logs: string[] = [];
  const deps = (why: string[], rows: Record<string, B.Row[]>, locked: string[] = [], others: string[] = []): B.NightDeps => ({
    reasons: () => why, names: () => ["a", "b", "c"], load: async () => s2, rows: (n) => rows[n] ?? [], locked: (n) => locked.includes(n),
    markDir: () => marks, slot: () => ({ release() {} }), log: (l) => logs.push(l), lockOf: (n) => join(marks, `${n}.lock`),
    others: () => [...readdirSync(marks).map((f) => join(marks, f)), ...others],
    modelId: async () => "m-2",
    run: (async (sp: B.Spec, o: { max?: number; noWait?: boolean }) => {
      ran.push(String(o.max)); assert.equal(o.noWait, true, "night は待たない"); seen.push(readdirSync(marks));
      for (const f of readdirSync(marks)) bodies.push(readFileSync(join(marks, f), "utf-8"));
      return [];
    }) as typeof B.run,
  });
  const o = { n: 1, wide: 1, jobs: 2, model: "opus", max: 7 };
  assert.deepEqual(await B.night(o, deps(["CI の予約が 09:00 まで"], {})), []);
  assert.deepEqual(ran, []);
  assert.match(logs.at(-1) ?? "", /空いていない: CI の予約/u);
  //   a is complete, b is locked by another run: c runs, with max passed through / a はそろい、b は別の走行が握る: c を回す
  assert.deepEqual(await B.night(o, deps([], { a: doneRows }, ["b"])), ["c"]);
  assert.deepEqual(ran, ["7"]);
  assert.deepEqual(seen[0], [`mutation-run-behavior-${process.pid}.txt`]);   // the mark is there while running / 走る間は印が在る
  //   its content is what other_runs and mutationPick read: the tree, then the pid (review b9ee4642: an empty mark passed) /
  //   中身は other_runs と mutationPick が読む形: 木の道、次に pid（査読 b9ee4642: 空の印でも緑だった）
  assert.deepEqual(bodies[0].split("\n"), [B.ROOT, String(process.pid), ""]);
  assert.deepEqual(readdirSync(marks), []);                                    // and gone after / 終われば消える
  //   another run seen after our mark went up: do not run, and take our mark away (review b9ee4642) /
  //   印を立てた後にほかの走行が見えたら回さず、自分の印を消す（査読 b9ee4642）
  assert.deepEqual(await B.night(o, deps([], {}, [], [join(marks, "mutation-run-ci-x-1.txt")])), []);
  assert.deepEqual(ran, ["7"]);
  assert.match(logs.at(-1) ?? "", /印を立てた後にほかの走行が見えた.*mutation-run-ci-x-1/u);
  assert.deepEqual(readdirSync(marks), []);
  assert.deepEqual(await B.night(o, deps([], { a: doneRows, b: doneRows, c: doneRows })), []);
  assert.match(logs.at(-1) ?? "", /どの spec も m-2 でそろっている/u);
  //   held by another run is said as such, not as complete (review b9ee4642) / 握られているのを「そろっている」と言わない
  assert.deepEqual(await B.night(o, deps([], { a: doneRows, c: doneRows }, ["b"])), []);
  assert.match(logs.at(-1) ?? "", /ほかの走行が握っている（b）/u);
});

test("spec の名前: plugins/vicara/behavior/ の .mts を名前順に", () => {
  const names = B.specNames();
  assert.ok(names.includes("report-manners") && names.includes("peer"));
  //   Only the .mts files, without the ending. "a-b.mts" comes before "a.mts" as a file but after it as a name, so an unsorted list shows /
  //   .mts だけを、尻を外して。a-b.mts は file としては a.mts より先、名としては後なので、並べ直さない形が見える
  const d = mkdtempSync(join(tmpdir(), "bm-specs-"));
  for (const f of ["b.mts", "a.mts", "a-b.mts", "note.md", "old.mts.bak"]) writeFileSync(join(d, f), "");
  assert.deepEqual(B.specNames(d), ["a", "a-b", "b"]);
});

test("**night の数は正の整数だけ**: `--max 3OO`・0・負・数でない並列は断る（査読 b9ee4642: 上限なしで回った）", () => {
  assert.deepEqual(B.nightOpts([]), { n: 40, wide: 10, jobs: 2, max: 300, model: "claude-opus-5-6" });
  assert.deepEqual(B.nightOpts(["--max", "50", "--jobs", "3", "--n", "20", "--model", "sonnet"]), { n: 20, wide: 10, jobs: 3, max: 50, model: "sonnet" });
  for (const bad of [["--max", "3OO"], ["--max", "0"], ["--max", "-1"], ["--jobs", "x"], ["--n", "1.5"]]) {
    assert.equal(typeof B.nightOpts(bad), "string", bad.join(" "));
  }
});

test("**合図のときの片づけ: 中身の pid が自分の印と錠だけ消す**（査読 b9ee4642）", () => {
  const d = mkdtempSync(join(tmpdir(), "bm-drop-"));
  const mine = join(d, "m.txt"), lock = join(d, "t.jsonl.lock"), theirs = join(d, "o.txt"), theirLock = join(d, "u.lock");
  writeFileSync(mine, `/tree\n${process.pid}\n`); writeFileSync(lock, String(process.pid));
  writeFileSync(theirs, "/tree\n1\n"); writeFileSync(theirLock, "1");
  assert.equal(B.dropMarks([mine, lock, theirs, theirLock, join(d, "gone.txt")], process.pid), 2);
  assert.deepEqual(readdirSync(d).sort(), ["o.txt", "u.lock"]);
});

test("**モデルの id は、いちばん多く書いたモデル**（補助のモデルが先に並んでも。査読 b9ee4642）", () => {
  assert.equal(B.modelIdOf({ modelUsage: { "claude-haiku-5-5": { outputTokens: 30 }, "claude-opus-5-5": { outputTokens: 900 } } }), "claude-opus-5-5");
  assert.equal(B.modelIdOf({ modelUsage: {} }), "");
  assert.equal(B.modelIdOf(null), "");
});

test("**手で打つ run の数: 0 は上限なし・整数でなければ断る**（査読 b1a3a1ea）", () => {
  assert.deepEqual(B.runOpts([]), { n: 10, jobs: 8, max: 0, model: "claude-opus-5-6" });
  assert.deepEqual(B.runOpts(["--max", "0"]), { n: 10, jobs: 8, max: 0, model: "claude-opus-5-6" });
  for (const bad of [["--max", "3OO"], ["--max", "-1"], ["--jobs", "x"], ["--jobs", "0"], ["--n", "0"]]) {
    assert.equal(typeof B.runOpts(bad), "string", bad.join(" "));
  }
});

test("**night の本物の配線: 見直しは点検の other_runs、印は点検の置き場、錠は記録の横**（査読 b1a3a1ea）", () => {
  const idle = { idle_reasons: () => ["r"], state_dir: () => "/st", other_runs: () => ["/st/mutation-run-ci-1.txt"],
    ci_reserved: () => null, try_slot: (name: string) => ({ release() {}, name }), slot_waiting: () => [], C: { STATE: "/idle" } };
  const d = B.nightDeps(idle, () => {});
  assert.equal((d.slot() as unknown as { name: string }).name, "behavior_mutation night");
  assert.deepEqual([d.reasons(), d.markDir(), d.others(), d.lockOf("x")], [["r", "他の変異試験が走っている"], "/st", ["/st/mutation-run-ci-1.txt"], `${B.recordPath("x")}.lock`]);
  assert.equal(d.run, B.run);
  assert.equal(d.modelId, B.probeModelId);
});

//   A fake idle check that answers as the real idle_reasons does: the load and the overlap only when `start` is not false
//   本物の idle_reasons と同じく答える偽の点検: 負荷と重なりは `start` が false でないときだけ
function fakeIdle(o: { marks: string[]; state: string; person?: boolean; reserved?: string | null }): B.IdleParts & { asked: unknown[] } {
  const asked: unknown[] = [];
  return {
    asked,
    idle_reasons: (a?: { start?: boolean }) => {
      asked.push(a);
      const why = o.person ? ["人の入力が 300 秒以内（18 秒前）"] : [];
      if (a?.start !== false) why.push("負荷 7.7 が 4.0 以上", ...(o.marks.length ? ["他の変異試験が走っている"] : []));
      return why;
    },
    state_dir: () => "/st", other_runs: () => o.marks, ci_reserved: () => o.reserved ?? null, try_slot: () => ({ release() {} }), slot_waiting: () => [], C: { STATE: o.state },
  };
}

test("夜の走行は、負荷が高く点検が走っていても見送らない（体の試験は claude -p を呼ぶだけ。点検の線で 7 回中 7 回見送っていた）", () => {
  const d = mkdtempSync(join(tmpdir(), "bm-idle-"));
  const state = join(d, "ratchet-idle");
  //   the idle check's own run-mutation marks: its clone, and another repo's clone / 点検自身の run-mutation の印: 点検の複製と、ほかの repo の複製
  const own = join(d, "mutation-run-generic-aaa.txt"), other = join(d, "mutation-run-generic-bbb.txt");
  writeFileSync(own, `${join(state, "tree")}\n1\n`);
  writeFileSync(other, `${join(state, "other", "maynae", "tree")}\n2\n`);
  const idle = fakeIdle({ marks: [own, other], state });
  const n = B.nightDeps(idle, () => {});
  assert.deepEqual(n.reasons(), []);
  assert.deepEqual(n.others(), []);
  assert.deepEqual(idle.asked, [{ start: false }], "点検の判定は負荷と重なりを除いて聞く");
  assert.equal(B.isIdleCheckMark(own, state), true);
  assert.equal(B.isIdleCheckMark(other, state), true);
  //   a tree whose name only begins like the folder is not the check's / 名前の頭だけが同じ道は点検の物でない
  const near = join(d, "mutation-run-generic-ccc.txt");
  writeFileSync(near, `${state}-x/tree\n3\n`);
  assert.equal(B.isIdleCheckMark(near, state), false);
  assert.equal(B.isIdleCheckMark(join(d, "gone.txt"), state), false);
});

test("夜の走行は、手元 CI などの重い走行の印・人の入力・CI の予約では見送る", () => {
  const d = mkdtempSync(join(tmpdir(), "bm-idle-"));
  const state = join(d, "ratchet-idle");
  const ci = join(d, "mutation-run-ci-k-9.txt"), hand = join(d, "mutation-run-generic-ddd.txt"), check = join(d, "mutation-run-generic-eee.txt");
  writeFileSync(ci, "/Users/x/projects/vicara\n9\n");
  writeFileSync(hand, "/Users/x/projects/vicara\n10\n");
  writeFileSync(check, `${join(state, "tree")}\n11\n`);
  const a = B.nightDeps(fakeIdle({ marks: [ci, check], state }), () => {});
  assert.deepEqual(a.reasons(), ["他の変異試験が走っている"]);
  assert.deepEqual(a.reasons(ci), [], "自分の印は、自分を止める理由に数えない");
  assert.deepEqual(a.others(), [ci], "印を立てた後の見直しも、点検自身の印を除いて重い走行を見る");
  assert.deepEqual(B.nightDeps(fakeIdle({ marks: [hand], state }), () => {}).reasons(), ["他の変異試験が走っている"]);
  assert.deepEqual(B.nightDeps(fakeIdle({ marks: [], state, person: true }), () => {}).reasons(), ["人の入力が 300 秒以内（18 秒前）"]);
  assert.deepEqual(B.nightDeps(fakeIdle({ marks: [], state, reserved: "09:00" }), () => {}).reasons(), ["CI の予約が 09:00 まで"]);
});

test("夜の走行は、上限 1 本の機械でも点検の札だけでは見送らず、ほかの走行の札が在れば見送り、枠を待つ走行が来れば譲る", async () => {
  const I = await import("../scripts/mutation_idle.mts");
  const d = mkdtempSync(join(tmpdir(), "bm-slot-")), dir = join(d, "slots");
  mkdirSync(dir);                            // no slots.json beside it: one run at a time / 隣に slots.json が無いので同時に 1 本
  const saved = [process.env.MAYNAE_SLOT_DIR, process.env.MAYNAE_SLOT_HELD];
  //   tickets of a live process that is not this one / この過程ではない、生きた過程の札
  //   Made a second ago: before this run's own ticket, but not long before its process, which would read as a reused number (maynae PRM-497) /
  //   作ったのは 1 秒前。この走行の札より先で、過程よりずっと古くはない（古いと番号の使い回しと読まれる）
  const t0 = Date.now() - 1000;
  const put = (made: number, name: string): void => writeFileSync(join(dir, `${made}-${process.ppid}.json`),
    JSON.stringify({ pid: process.ppid, host: hostname(), name, weight: 1, made: t0 + made, cwd: d }));
  try {
    process.env.MAYNAE_SLOT_DIR = dir;
    delete process.env.MAYNAE_SLOT_HELD;
    const n = B.nightDeps({ ...fakeIdle({ marks: [], state: d }), try_slot: I.try_slot, slot_waiting: I.slot_waiting }, () => {});
    put(1, "mutation_idle vicara");
    const s = n.slot();
    assert.ok(s, "点検の札だけでは見送らない");
    assert.deepEqual(n.reasons(), [], "自分の札と点検の札は、待つ走行に数えない");
    put(Date.now() - t0 + 1000, "ci_local");
    assert.deepEqual(n.reasons(), ["枠を待っている走行が在るか、記憶の空きが足りない（ci_local）"]);
    s.release();
    assert.equal(n.slot(), null, "点検のほかの札が在れば見送る");
    //   the check's ticket alone, but no memory to give / 点検の札だけでも、記憶の空きが無ければ見送る
    rmSync(dir, { recursive: true });
    mkdirSync(dir);
    put(1, "mutation_idle vicara");
    writeFileSync(join(d, "slots.json"), JSON.stringify({ max: 1, min_free_gb: 99999 }));
    assert.equal(n.slot(), null, "記憶の空きは見る");
  } finally {
    for (const [i, k] of ["MAYNAE_SLOT_DIR", "MAYNAE_SLOT_HELD"].entries()) if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i];
  }
});

test("夜の走行の配線は本物の点検の file の口に合う（IdleParts の名前を違えると main が落ちる）", async () => {
  //   Every part night really asks for is looked up in the real file; the answers are made up, so nothing is measured and no ticket is put /
  //   夜の走行が実際に呼ぶ部品を 1 つずつ本物の file に探す。答えは作り物なので、機械を測らず、枠の札も置かない
  const I = await import("../scripts/mutation_idle.mts") as Record<string, unknown>;
  const answers: Record<string, unknown> = { idle_reasons: () => [], state_dir: () => "/st", other_runs: () => ["/st/none"], ci_reserved: () => null, try_slot: () => null, slot_waiting: () => [], C: I.C };
  const asked = new Set<string>();
  const n = B.nightDeps(new Proxy({}, { get: (_t, k) => {
    asked.add(String(k));
    assert.equal(typeof I[String(k)], k === "C" ? "object" : "function", `点検の file に ${String(k)} が無い`);
    return answers[String(k)];
  } }) as B.IdleParts, () => {});
  n.reasons(); n.others(); n.markDir(); n.slot();
  assert.deepEqual([...asked].sort(), Object.keys(answers).sort());
  assert.equal(typeof (I.C as { STATE: unknown }).STATE, "string");
});

test("**合図（SIGTERM）を受けたら、印と自分の錠を消して 143 で抜ける**（査読 b1a3a1ea: 登録を外しても緑だった）", { timeout: 30_000 }, async () => {
  const d = mkdtempSync(join(tmpdir(), "bm-sig-"));
  const script = join(d, "child.mts");
  writeFileSync(script, `
import * as B from ${JSON.stringify(pathToFileURL(join(B.ROOT, "plugins/vicara/scripts/behavior_mutation.mts")).href)};
import { existsSync, writeFileSync } from "node:fs";
const dir = ${JSON.stringify(d)};
const spec = { name: "t", source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md", scenes: [{ id: "s", prompt: "p" }], judge: () => ({ pass: true, why: "" }) };
await B.night({ n: 1, wide: 1, jobs: 1, model: "opus", max: 1 }, {
  reasons: () => [], names: () => ["t"], load: async () => spec, rows: () => [], locked: () => false,
  markDir: () => dir, slot: () => ({ release: () => writeFileSync(dir + "/released", "") }), others: () => [], lockOf: () => dir + "/t.jsonl.lock", log: () => {}, modelId: async () => "m-2",
  run: async () => {
    writeFileSync(dir + "/t.jsonl.lock", String(process.pid));
    void B.runner.call(["-p", "x"], dir, 60_000);   // a real child through the real runner (the fake claude on PATH) / 本物の器から子を起こす
    setInterval(() => { if (existsSync(dir + "/claude.pid")) console.log("ready"); }, 50);
    await new Promise(() => {}); return [];
  },
});
`);
  //   A fake `claude` that writes its pid and sleeps, so the test sees whether the signal ends the child too (review, new eyes) /
  //   pid を書いて眠る偽の claude。合図で子も止まるかを見る（新しい目の査読）
  const bin = join(d, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "claude"), `#!/bin/sh\necho $$ > ${JSON.stringify(join(d, "claude.pid"))}\nexec /bin/sleep 30\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` }; delete env.NODE_TEST_CONTEXT;
  const p = spawn(process.execPath, [script], { env, stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  p.stderr.on("data", (b) => { err += b; });
  await new Promise<void>((res, rej) => {
    p.stdout.on("data", (b) => { if (String(b).includes("ready")) res(); });
    p.on("exit", () => rej(new Error(`started no run: ${err}`)));
  });
  const own = (): string => readdirSync(d).filter((f) => !["child.mts", "bin", "claude.pid"].includes(f)).sort().join(",");
  assert.equal(own(), `mutation-run-behavior-${p.pid}.txt,t.jsonl.lock`);
  const kid = Number(readFileSync(join(d, "claude.pid"), "utf-8").trim());
  const code = await new Promise<number | null>((res) => { p.on("exit", (c) => res(c)); p.kill("SIGTERM"); });
  assert.equal(code, 143);
  assert.equal(own(), "released");   // the slot ticket too / 枠の札も返す
  //   the child got the signal too / 子にも合図が届いた
  let alive = true;
  for (let k = 0; k < 40 && alive; k++) {
    try { process.kill(kid, 0); await new Promise((r) => setTimeout(r, 50)); } catch { alive = false; }
  }
  assert.equal(alive, false, "偽の claude が止まっていない");
});

test("**夜の走行は上限や混雑で待たずに止める**（新しい目の査読: 5 時間の上限で朝まで印を持ち、手元 CI を塞ぐ）", { timeout: 10_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  const logs: string[] = [];
  try {
    B.runner.call = async () => ({ json: null, err: "rc=1 usage limit reached" });
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    const rows = await B.run(s2, { n: 2, jobs: 2, model: "opus", only: ["full"], noWait: true }, (l) => logs.push(l));
    assert.equal(rows.length, 0);
    assert.ok(logs.some((l) => /夜の走行は待たずに止める/u.test(l)));
    assert.ok(!existsSync(join(dir, "t.jsonl.lock")));
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("夜の走行は、1 つの作法の途中でも、並列の数だけ回すごとに見直し、空いていなければ止める", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-")), marks = mkdtempSync(join(tmpdir(), "bm-mark-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  const logs: string[] = [], mine: (string | undefined)[] = [];
  let calls = 0;
  try {
    B.runner.call = async () => { calls++; return { json: { result: "はい", modelUsage: { "m-2": { outputTokens: 3 } } }, err: "" }; };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    const ran = await B.night({ n: 3, wide: 1, jobs: 2, model: "opus", max: 100 }, {
      reasons: (m) => { mine.push(m); return calls >= 2 ? ["人が操作している"] : []; }, names: () => ["t"], load: async () => s2, rows: () => [], locked: () => false,
      markDir: () => marks, slot: () => ({ release() {} }), others: () => [], lockOf: (n) => join(marks, `${n}.lock`), modelId: async () => "m-2", run: B.run, log: (l) => logs.push(l),
    });
    assert.deepEqual(ran, ["t"]);
    assert.equal(calls, 2);
    assert.ok(logs.some((l) => /途中で止める: 人が操作している/u.test(l)));
    assert.match(mine.at(-1) ?? "", /mutation-run-behavior-/u);
    //   a look that throws stops the run too, and what was started is still written / 見直しが投げても止まり、始めた分は記録に残る
    const rows = await B.run(s2, { n: 9, jobs: 2, model: "opus", only: ["full"], stop: () => { throw new Error("pmset"); } }, (l) => logs.push(l));
    assert.equal(rows.length, 2);
    assert.match(logs.at(-1) ?? "", /途中で止める: 空いているかを読めない: pmset/u);
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("**別の走行が錠を持つ記録には、上書きも追記もしない**（新しい目の査読）", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-"));
  const saved = B.runner.call, savedDir = process.env.VICARA_BEHAVIOR_DIR;
  process.env.VICARA_BEHAVIOR_DIR = dir;
  let calls = 0;
  try {
    writeFileSync(join(dir, "t.jsonl.lock"), String(process.ppid));   // a live process that is not us / 生きた別の過程
    B.runner.call = async () => { calls++; return { json: { result: "ok", total_cost_usd: 0 }, err: "" }; };
    const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
    assert.deepEqual(await B.run(s2, { n: 1, jobs: 1, model: "opus", only: ["full"] }, () => {}), []);
    assert.equal(calls, 0);
    assert.equal(readFileSync(join(dir, "t.jsonl.lock"), "utf-8"), String(process.ppid));
  } finally {
    B.runner.call = saved;
    if (savedDir === undefined) delete process.env.VICARA_BEHAVIOR_DIR; else process.env.VICARA_BEHAVIOR_DIR = savedDir;
  }
});

test("**合図で子を止める: 生きた子を数えて SIGTERM を送る**（新しい目の査読: 外しても緑だった）", { timeout: 10_000 }, async () => {
  const p = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
  B.track(p);
  const gone = new Promise<string | null>((res) => p.on("close", (_c, sig) => res(sig)));
  assert.equal(B.killChildren(), 1);
  assert.equal(await gone, "SIGTERM");
  assert.equal(B.killChildren(), 0);   // closed children leave the set / 終わった子は数えない
});

test("**錠より若い過程は番号の使い回し: 走行と読まない**（新しい目の査読: 止めた走行の錠がその spec をずっと握った）", () => {
  const dir = mkdtempSync(join(tmpdir(), "bm-lock-"));
  const path = join(dir, "t.jsonl");
  writeFileSync(`${path}.lock`, String(process.ppid));
  const old = (Date.now() - 3600_000) / 1000;
  utimesSync(`${path}.lock`, old, old);                                  // the lock is an hour old / 錠は 1 時間前
  assert.equal(B.runningPid(path, () => 10), null);                     // the process is 10 s old: reused / 過程は 10 秒前: 使い回し
  assert.equal(B.runningPid(path, () => 7200), process.ppid);           // older than the lock: the run / 錠より古い: 走行
  assert.equal(B.runningPid(path, () => null), process.ppid);           // cannot tell: running / 読めない: 走行中
});

//   A spec with three paragraphs and two scenes; rows are made from a pass rate / 段落 3 つ・場面 2 つの spec。行は合格の数から作る
const P3 = ["| alpha one |\n| one of a |\n| alpha end |", "beta two", "gamma three"];
const sp3: B.Spec = { name: "t", source: "x", scenes: [{ id: "s1", prompt: "p" }, { id: "s2", prompt: "q" }], judge: () => ({ pass: true, why: "" }),
  ties: [{ promise: "PRM-A", scenes: ["s1"], cut: ["beta", "one of a"] }, { promise: "PRM-B", scenes: ["s2"], cut: ["gamma"] }] };
const made = (variant: string, scene: string, pass: number, n: number, modelId: string | undefined = "m-2", at = "2026-12-24T00:00:00Z"): B.Row[] =>
  Array.from({ length: n }, (_, i) => ({ key: B.keyOf("t", variant, scene, i, "opus"), spec: "t", variant, scene, i, model: "opus", modelId, sec: 1, at,
    pass: i < pass, why: "", cost: 0, tokens: 0, answer: "", sys: B.sysHash(B.systemText(sp3, P3, variant)) }));
const kinds = (j: B.Job[]): string[] => [...new Set(j.map(([v, s]) => `${v}/${s.id}`))].sort();

test("モデルの版が替わったら回し直す: 済みと数えるのは、いま答える版の行だけ（2026-12-24: 別名は同じで、16 の記録のうち 11 が前の版のまま済みだった）", () => {
  const old = made("full", "s1", 2, 2, "m-1"), cur = made("full", "s1", 2, 2, "m-2");
  const noHash = made("full", "s1", 2, 2, undefined).map((r) => ({ ...r, modelId: undefined, sys: undefined }));
  const left = (rows: B.Row[], id: string): number => B.pending(sp3, P3, ["full"], 2, "opus", rows, id, [sp3.scenes[0]]).length;
  assert.equal(left(old, "m-2"), 2);
  assert.equal(left(noHash, "m-2"), 2, "版を名乗らない行は済みにしない");
  assert.equal(left([...old, ...cur], "m-2"), 0);
  assert.equal(left(old, ""), 0, "版を求めなければ前と同じ");
  const r = B.currentRows(sp3, P3, [...old, ...cur, ...noHash], "m-2");
  assert.deepEqual([r.rows.length, r.otherModel], [2, 4]);
  assert.equal(B.latestModelId([...made("full", "s1", 1, 1, "m-2", "2026-12-24T01:00:00Z"), ...made("full", "s1", 1, 1, "m-1")]), "m-2");
  assert.equal(B.latestModelId(noHash), "");
  assert.ok(B.summary(sp3, noHash, P3).some((l) => /どの行も版を名乗らない/u.test(l)));
});

test("呼んだ名が違っても、同じ版が答えた回は済み: 既定は版まで名指しし、別名で残した行も、その版の成績に入れる", () => {
  assert.match(B.MODEL, /^claude-[a-z]+-\d+-\d+$/u, "既定は別名でなく版の名");
  const alias = made("full", "s1", 2, 2, B.MODEL), other = made("full", "s1", 2, 2, "m-1");   // both called as "opus" / どちらも "opus" と呼んだ行
  const left = (rows: B.Row[], name: string, id: string): number => B.pending(sp3, P3, ["full"], 2, name, rows, id, [sp3.scenes[0]]).length;
  assert.equal(left(alias, B.MODEL, B.MODEL), 0, "別名で回した同じ版の回は、回し直さない");
  assert.equal(left(other, B.MODEL, B.MODEL), 2, "前の版の回は、別名が同じでも済みにしない");
  const named = alias.map((r) => ({ ...r, model: B.MODEL, key: B.keyOf("t", r.variant, r.scene, r.i, B.MODEL) }));
  assert.equal(left(named, "opus", B.MODEL), 0, "版の名で回した回は、別名で呼ぶときも済み");
  assert.equal(left(alias.slice(0, 1), B.MODEL, B.MODEL), 1, "まだの回は残る");
  assert.deepEqual(B.rowsOf([...alias, ...other, ...named], B.MODEL).length, 4);
  assert.deepEqual(B.rowsOf([...alias, ...other, ...named], "opus").length, 4, "別名で頼めば、別名で呼んだ行");
});

test("回す順: 全文と本文なし → 結びの行 → 全部の段落を少しずつ → 判じきれない段落。本文で変わらない場面では段落を抜かない", () => {
  const next = (rows: B.Row[]): { stage: number; jobs: B.Job[] } | null => B.nextStage(sp3, P3, { n: 40, wide: 10 }, "opus", rows, "m-2");
  assert.deepEqual([next([])?.stage, next([])?.jobs.length], [0, 160]);
  //   s1 changes with the text, s2 does not / s1 は本文で変わり、s2 は変わらない
  const base = [...made("full", "s1", 38, 40), ...made("none", "s1", 5, 40), ...made("full", "s2", 40, 40), ...made("none", "s2", 40, 40)];
  const n1 = next(base);
  assert.deepEqual([n1?.stage, n1?.jobs.length, kinds(n1?.jobs ?? [])], [1, 40, ["cut:PRM-A/s1"]]);
  const tied = [...base, ...made("cut:PRM-A", "s1", 10, 40)];
  const n2 = next(tied);
  assert.deepEqual([n2?.stage, n2?.jobs.length, kinds(n2?.jobs ?? [])], [2, 30, ["drop:0/s1", "drop:1/s1", "drop:2/s1"]]);
  //   drop:0 at 8/10 is lower but not clear yet; drop:2 at 10/10 differs by exactly the 5 points that keep it open /
  //   drop:0 は 8/10（下がったがまだ判じられない）、drop:2 は 10/10（差がちょうど 5 点で、まだ足す）
  const wide = [...tied, ...made("drop:0", "s1", 8, 10), ...made("drop:1", "s1", 2, 10), ...made("drop:2", "s1", 10, 10)];
  const f = { variant: "", pass: 38, n: 40, errors: 0 }, z = { variant: "", pass: 5, n: 40, errors: 0 };
  assert.equal(B.verdict(f, z, { variant: "", pass: 8, n: 10, errors: 0 }), "not_effective");
  const n3 = next(wide);
  assert.deepEqual([n3?.stage, n3?.jobs.length, kinds(n3?.jobs ?? [])], [3, 60, ["drop:0/s1", "drop:2/s1"]]);
});

test("約束の結び: その場面だけで、全文・本文なし・その行を抜いた版を比べる。足りない・見えない・届かないは、そう言う", () => {
  const line = (rows: B.Row[], sp = sp3, id = "PRM-A"): string => B.summary(sp, rows, P3).find((l) => l.startsWith(`約束 ${id}`)) ?? "";
  const base = [...made("full", "s1", 38, 40), ...made("none", "s1", 5, 40), ...made("full", "s2", 40, 40), ...made("none", "s2", 40, 40)];
  assert.match(line([...base, ...made("cut:PRM-A", "s1", 10, 40)]), /そのまま 38\/40・入れない 5\/40・その行を抜く 10\/40 → effective/u);
  assert.match(line([...base, ...made("cut:PRM-A", "s1", 38, 40)]), /→ not_effective/u);
  assert.match(line(base), /→ 未測定/u);
  assert.match(line(base, sp3, "PRM-B"), /→ unmeasured（場面が本文の効き目を見ていない）/u);
  assert.match(line(base, { ...sp3, ties: [{ promise: "PRM-A", scenes: ["s1"], cut: ["alpha"] }] }), /→ 的の行が届かない/u);   // on two lines / 2 行に在る
  assert.equal(B.systemText(sp3, P3, "cut:PRM-A"), "| alpha one |\n| alpha end |\n\n\ngamma three");   // only its lines go, the rest of the table stays / 抜くのはその行だけ
  //   a paragraph is compared on its own scenes: 38/40 against 38/40, not 78/80 / 段落も同じ場面どうしで比べる
  const wide = [...made("full", "s1", 20, 40), ...made("none", "s1", 0, 40), ...made("full", "s2", 40, 40), ...made("none", "s2", 40, 40), ...made("drop:0", "s1", 20, 40)];
  assert.match(B.summary(sp3, wide, P3).find((l) => l.startsWith("段落 0")) ?? "", /20\/40 not_effective/u);
});

test("約束の札: 同じ場面のほかの約束の外れは数えず、その札の外れと、札の無い外れだけを数える", () => {
  const why = (rows: B.Row[], w: string): B.Row[] => rows.map((r) => (r.pass ? r : { ...r, why: w }));
  const two: B.Spec = { ...sp3, ties: [{ promise: "PRM-A", label: "PW-1", scenes: ["s1"], cut: ["beta"] }, { promise: "PRM-B", label: "PW-14", scenes: ["s1"], cut: ["gamma"] }] };
  const line = (rows: B.Row[], id: string, sp = two): string => B.summary(sp, rows, P3).find((l) => l.startsWith(`約束 ${id}`)) ?? "";
  //   PW-14 always fails and hides PW-1; PW-1 itself changes with the text / PW-14 がいつも外れて PW-1 を隠す。PW-1 は本文で変わる
  const rows = [...why(made("full", "s1", 0, 10), "PW-14 欠: 途中だと"), ...why(made("none", "s1", 0, 10), "PW-14 欠: 途中だと / PW-1 欠: 係の報告だと")];
  assert.match(line(rows, "PRM-A"), /そのまま 10\/10・入れない 0\/10/u);
  assert.match(line(rows, "PRM-B"), /そのまま 0\/10・入れない 0\/10/u);
  assert.match(line(rows, "PRM-A", { ...two, ties: [{ promise: "PRM-A", scenes: ["s1"], cut: ["beta"] }] }), /そのまま 0\/10/u, "札が無ければ前と同じ");
  //   An empty answer fails every promise / 空の答えは、どの約束も外す
  assert.match(line([...why(made("full", "s1", 0, 10), "empty"), ...made("none", "s1", 0, 0)], "PRM-A"), /そのまま 0\/10/u);
  //   The line of PW-1 is cut next, though the whole scene never passes / 場面全体は 1 度も合格しなくても、PW-1 の行を抜く段へ進む
  const n = B.nextStage({ ...two, scenes: [two.scenes[0]] }, P3, { n: 10, wide: 5 }, "opus", rows, "m-2");
  assert.deepEqual([n?.stage, kinds(n?.jobs ?? [])], [1, ["cut:PRM-A/s1"]]);
});

//   The mark says only what was measured; it is not leave to remove the promise (owner, 2027-01-01) / 印は測った結果だけを言う。外してよいという許しではない
type Marked = { state?: string; line_effect?: { result?: string; date?: string; note?: string } };
function badMarks(cards: Record<string, Marked>, tied: Set<string>): string[] {
  return Object.entries(cards).filter(([id, c]) => c.line_effect !== undefined && !(c.state === "active" && tied.has(id)
    && c.line_effect.result === "no_difference" && /^\d{4}-\d{2}-\d{2}$/u.test(c.line_effect.date ?? "")
    && /外す候補/u.test(c.line_effect.note ?? "") && /測り直し/u.test(c.line_effect.note ?? "") && /伺/u.test(c.line_effect.note ?? ""))).map(([id]) => id);
}
test("差が出なかった印: 付くのは有効な約束だけで、場面の結びが在り、日付と、外す前に測り直して伺うことを書く", async () => {
  const good = { result: "no_difference", date: "2027-01-01", note: "外す候補。測り直してオーナーに伺ってから" };
  const ex: Record<string, Marked> = { "PRM-1": { state: "active", line_effect: good }, "PRM-2": { state: "retired", line_effect: good }, "PRM-3": { state: "active", line_effect: good },
    "PRM-4": { state: "active", line_effect: { ...good, result: "removed" } }, "PRM-5": { state: "active", line_effect: { ...good, date: "1-1" } },
    "PRM-6": { state: "active", line_effect: { ...good, note: "外す候補。測り直してから" } }, "PRM-7": { state: "active" } };
  assert.deepEqual(badMarks(ex, new Set(["PRM-1", "PRM-2", "PRM-4", "PRM-5", "PRM-6"])), ["PRM-2", "PRM-3", "PRM-4", "PRM-5", "PRM-6"]);
  const cards = JSON.parse(readFileSync(join(B.ROOT, ".vicara", "ledger", "promises.json"), "utf-8")) as Record<string, Marked>;
  const tied = new Set<string>();
  for (const n of B.specNames()) for (const t of (await B.loadSpec(n)).ties ?? []) tied.add(t.promise);
  assert.deepEqual(badMarks(cards, tied), []);
});

test("夜の走行は max を使い切るまで次の spec へ進み、上限で止まったらそこで終わる・版が読めなければ回さない・人が戻れば止める", async () => {
  const marks = mkdtempSync(join(tmpdir(), "bm-mark-"));
  const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
  let ran: string[] = [], rows: Record<string, B.Row[]> = {}, cap = Infinity, back = Infinity;
  const logs: string[] = [];
  const deps = (id = "m-2"): B.NightDeps => ({
    reasons: () => (ran.length >= back ? ["人が操作している"] : []), names: () => ["a", "b", "c"], load: async (n) => ({ ...s2, name: n }), rows: (n) => rows[n] ?? [],
    locked: () => false, markDir: () => marks, slot: () => ({ release() {} }), log: (l) => logs.push(l), lockOf: (n) => join(marks, `${n}.lock`), others: () => [], modelId: async () => id,
    run: (async (sp: B.Spec, o: { max: number; modelId: string; jobsToRun: B.Job[] }) => {
      assert.equal(o.modelId, "m-2");
      const got = o.jobsToRun.slice(0, Math.min(o.max, cap)).map(([v, sc, i]) => ({ key: B.keyOf(sp.name, v, sc.id, i, "opus"), spec: sp.name, variant: v, scene: sc.id, i,
        model: "opus", modelId: "m-2", pass: true, why: "", sec: 1, cost: 0, tokens: 0, at: "", sys: B.sysHash(B.systemText(sp, B.paragraphs(B.stripFrontmatter(readFileSync(join(B.ROOT, s2.source), "utf-8"))), v)) }) as B.Row);
      ran.push(`${sp.name}:${got.length}/${o.max}`); rows[sp.name] = [...(rows[sp.name] ?? []), ...got];
      return got;
    }) as unknown as typeof B.run,
  });
  const k = s2.scenes.length * 2;   // stage 0 of one spec, one run each / 1 つの spec の段 0
  const go = (max: number, d = deps()): Promise<string[]> => B.night({ n: 1, wide: 1, jobs: 1, model: "opus", max }, d);
  assert.deepEqual(await go(k + 1), ["a", "b"]);
  assert.deepEqual(ran, [`a:${k}/${k + 1}`, "b:1/1"]);
  ran = []; rows = {}; cap = 1;
  assert.deepEqual(await go(100), ["a"]);   // a limit stopped it: do not go on to the next / 上限で止まった
  ran = []; rows = {}; cap = Infinity; back = 1;
  assert.deepEqual(await go(100), ["a"]);
  assert.match(logs.at(-1) ?? "", /ここで止める: 人が操作している/u);
  //   someone came back while the model's id was asked: not one run / 版を聞く間に人が戻った: 1 回も回さない
  ran = []; rows = {}; back = Infinity;
  let asked = 0;
  assert.deepEqual(await go(100, { ...deps(), reasons: () => (asked++ ? ["人が操作している"] : []) }), []);
  assert.deepEqual(ran, []);
  ran = []; rows = {};
  assert.deepEqual(await go(100, deps("")), []);
  assert.deepEqual(ran, []);
  assert.match(logs.at(-1) ?? "", /何の版で答えるかを読めない/u);
});

test("版の聞き方: 答えが名乗った id を読む。誤りなら空", async () => {
  const saved = B.runner.call;
  try {
    B.runner.call = async () => ({ json: { result: "はい", modelUsage: { "claude-opus-9-9": { outputTokens: 3 } } }, err: "" });
    assert.equal(await B.probeModelId("opus"), "claude-opus-9-9");
    B.runner.call = async () => ({ json: { is_error: true, modelUsage: { "claude-opus-9-9": { outputTokens: 3 } } }, err: "" });
    assert.equal(await B.probeModelId("opus"), "");
  } finally { B.runner.call = saved; }
});

test("場面の結び: どの spec の結びも、在る場面と、ちょうど 1 行を指す", async () => {
  const cards = JSON.parse(readFileSync(join(B.ROOT, ".vicara/ledger/promises.json"), "utf-8")) as Record<string, { state?: string }>;
  for (const name of B.specNames()) {
    const sp = await B.loadSpec(name);
    const paras = B.paragraphs(B.stripFrontmatter(readFileSync(join(B.ROOT, sp.source), "utf-8")));
    for (const t of sp.ties ?? []) {
      assert.equal(cards[t.promise]?.state, "active", `${name} ${t.promise}: 台帳に有効な約束が無い`);
      assert.equal(B.missesOf(sp, paras, t), null, name);
      assert.ok(t.scenes.length > 0, `${name} ${t.promise}: 場面が無い`);
      for (const s of t.scenes) assert.ok(sp.scenes.some((x) => x.id === s), `${name} ${t.promise}: 場面 ${s} が無い`);
    }
  }
});

test("夜の走行は、作法か体を 1 つ回すごとに枠の札を 1 枚持ち、空いていなければ見送って終える", async () => {
  const marks = mkdtempSync(join(tmpdir(), "bm-mark-"));
  const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
  const go = async (room: (n: number) => boolean, seen: string[] = []) => {
    const logs: string[] = [], held: number[] = [];
    let now = 0, n = 0;
    const ran = await B.night({ n: 1, wide: 1, jobs: 1, model: "opus", max: s2.scenes.length * 4 }, {
      reasons: () => [], names: () => ["a", "b"], load: async (name) => ({ ...s2, name }), rows: () => [], locked: () => false, markDir: () => marks,
      slot: () => { if (!room(++n)) return null; now += 1; return { release: () => { now -= 1; } }; },
      others: () => seen, lockOf: (name) => join(marks, `${name}.lock`), modelId: async () => "m-2", log: (l) => logs.push(l),
      run: (async (_sp: B.Spec, o: { jobsToRun: B.Job[] }) => { held.push(now); return o.jobsToRun; }) as unknown as typeof B.run,
    });
    return { ran, held, left: now, last: logs.at(-1) ?? "" };
  };
  const a = await go(() => true);
  assert.deepEqual([a.ran, a.held, a.left], [["a", "b"], [1, 1], 0]);
  const b = await go((n) => n < 2);
  assert.deepEqual([b.ran, b.left, b.last, readdirSync(marks)], [["a"], 0, "見送る: 重い走行の枠が空いていない", []]);
  //   Another run seen after the mark: nothing runs, and the ticket goes back / 印の後にほかの走行が見えた: 回さず、札も返す
  const c = await go(() => true, [join(marks, "mutation-run-ci-x-1.txt")]);
  assert.deepEqual([c.ran, c.held, c.left], [[], [], 0]);
});

test("夜の走行は、文が最後に変わった作法から回す: 順は git の最後の commit、同じ時刻と読めない file は名前の順", async () => {
  const d = mkdtempSync(join(tmpdir(), "bm-changed-"));
  execFileSync("git", ["init", "-q", "-b", "main", d]);
  const put = (f: string, text: string, at: number): void => {
    writeFileSync(join(d, f), text);
    execFileSync("git", ["-C", d, "add", "-A"]);
    execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", f],
      { env: { ...process.env, GIT_AUTHOR_DATE: `${at} +0000`, GIT_COMMITTER_DATE: `${at} +0000` } });
  };
  put("a.md", "1", 1_700_000_000); put("b.md", "1", 1_700_000_100); put("c.md", "1", 1_700_000_200); put("a.md", "2", 1_700_000_300);
  assert.deepEqual(["a.md", "b.md", "none.md"].map((f) => B.changedAt(f, d)), [1_700_000_300, 1_700_000_100, 0]);
  const load = async (n: string): Promise<B.Spec> => ({ ...spec, name: n, source: `${n[0]}.md` });
  //   x and y have no commit; b2 shares b's file / x と y は commit が無い。b2 は b と同じ file を読む
  assert.deepEqual(await B.changedFirst(["a", "b", "b2", "c", "x", "y"], load, (s) => B.changedAt(s, d)), ["a", "c", "b", "b2", "x", "y"]);
  //   The real wiring: every spec, in that order. The times are made up, so a shallow clone gives the same answer /
  //   本物の配線: 全部の spec がその順で並ぶ。時刻は作り物なので、浅い clone でも同じ答え
  const idle = { idle_reasons: () => [], state_dir: () => "/st", other_runs: () => [], ci_reserved: () => null, try_slot: () => null, slot_waiting: () => [], C: { STATE: "/idle" } };
  const names = await B.nightDeps(idle, () => {}, (s) => (s.includes("/report-manners/") ? 2 : s.includes("/peer.") ? 1 : 0)).names();
  assert.deepEqual(names.slice(0, 2), ["report-manners", "peer"]);
  assert.deepEqual([...names].sort(), B.specNames());
  //   night itself takes them in the order it is given / night は渡された順に回す
  const ran: string[] = [];
  const src = "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md";
  await B.night({ n: 1, wide: 1, jobs: 1, model: "opus", max: 1000 }, {
    reasons: () => [], names: async () => ["z", "a"], load: async (n) => ({ ...spec, name: n, source: src }), rows: () => [], locked: () => false,
    markDir: () => d, others: () => [], lockOf: (n) => join(d, `${n}.lock`), slot: () => ({ release() {} }), modelId: async () => "m", log: () => {},
    run: (async (sp: B.Spec, o: { jobsToRun?: B.Job[] }) => { ran.push(sp.name); return (o.jobsToRun ?? []).map(() => ({})); }) as unknown as typeof B.run,
  });
  assert.deepEqual(ran.slice(0, 2), ["z", "a"]);
});
