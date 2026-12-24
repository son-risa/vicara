// Operation tests for the behavior-mutation runner (manners and bodies). `claude` is never called: runner.call is replaced /
// 作法と体の変異試験の器の稼働試験。`claude` は呼ばない（runner.call を差し替える）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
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

test("**夜の入口: 空いていなければ回さない・残りのある最初の spec を回す・走る間だけ印を置く**", async () => {
  const marks = mkdtempSync(join(tmpdir(), "bm-mark-"));
  const s2 = { ...spec, source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md" };
  const paras = B.paragraphs(B.stripFrontmatter(readFileSync(join(B.ROOT, s2.source), "utf-8")));
  const all = B.pending(s2, paras, B.variants(paras), 1, "opus", []);
  const doneRows = all.map(([v, sc, i]) => ({ key: B.keyOf("t", v, sc.id, i, "opus"), spec: "t", variant: v, scene: sc.id, i, model: "opus",
    pass: true, why: "", sec: 1, cost: 0, tokens: 0, at: "", sys: B.sysHash(B.systemText(s2, paras, v)) }) as B.Row);
  const ran: string[] = [], seen: string[][] = [], bodies: string[] = [], logs: string[] = [];
  const deps = (why: string[], rows: Record<string, B.Row[]>, locked: string[] = [], others: string[] = []): B.NightDeps => ({
    reasons: () => why, names: () => ["a", "b", "c"], load: async () => s2, rows: (n) => rows[n] ?? [], locked: (n) => locked.includes(n),
    markDir: () => marks, log: (l) => logs.push(l), lockOf: (n) => join(marks, `${n}.lock`),
    others: () => [...readdirSync(marks).map((f) => join(marks, f)), ...others],
    run: (async (sp: B.Spec, o: { max?: number; noWait?: boolean }) => {
      ran.push(String(o.max)); assert.equal(o.noWait, true, "night は待たない"); seen.push(readdirSync(marks));
      for (const f of readdirSync(marks)) bodies.push(readFileSync(join(marks, f), "utf-8"));
      return [];
    }) as typeof B.run,
  });
  const o = { n: 1, jobs: 2, model: "opus", max: 7 };
  assert.equal(await B.night(o, deps(["CI の予約が 09:00 まで"], {})), null);
  assert.deepEqual(ran, []);
  assert.match(logs.at(-1) ?? "", /空いていない: CI の予約/u);
  //   a is complete, b is locked by another run: c runs, with max passed through / a はそろい、b は別の走行が握る: c を回す
  assert.equal(await B.night(o, deps([], { a: doneRows }, ["b"])), "c");
  assert.deepEqual(ran, ["7"]);
  assert.deepEqual(seen[0], [`mutation-run-behavior-${process.pid}.txt`]);   // the mark is there while running / 走る間は印が在る
  //   its content is what other_runs and mutationPick read: the tree, then the pid (review b9ee4642: an empty mark passed) /
  //   中身は other_runs と mutationPick が読む形: 木の道、次に pid（査読 b9ee4642: 空の印でも緑だった）
  assert.deepEqual(bodies[0].split("\n"), [B.ROOT, String(process.pid), ""]);
  assert.deepEqual(readdirSync(marks), []);                                    // and gone after / 終われば消える
  //   another run seen after our mark went up: do not run, and take our mark away (review b9ee4642) /
  //   印を立てた後にほかの走行が見えたら回さず、自分の印を消す（査読 b9ee4642）
  assert.equal(await B.night(o, deps([], {}, [], [join(marks, "mutation-run-ci-x-1.txt")])), null);
  assert.deepEqual(ran, ["7"]);
  assert.match(logs.at(-1) ?? "", /印を立てた後にほかの走行が見えた.*mutation-run-ci-x-1/u);
  assert.deepEqual(readdirSync(marks), []);
  assert.equal(await B.night(o, deps([], { a: doneRows, b: doneRows, c: doneRows })), null);
  assert.match(logs.at(-1) ?? "", /どの spec も各 1 回そろっている/u);
  //   held by another run is said as such, not as complete (review b9ee4642) / 握られているのを「そろっている」と言わない
  assert.equal(await B.night(o, deps([], { a: doneRows, c: doneRows }, ["b"])), null);
  assert.match(logs.at(-1) ?? "", /ほかの走行が握っている（b）/u);
});

test("spec の名前: plugins/vicara/behavior/ の .mts を名前順に", () => {
  const names = B.specNames();
  assert.ok(names.includes("report-manners") && names.includes("peer"));
  assert.deepEqual(names, [...names].sort());
});

test("**night の数は正の整数だけ**: `--max 3OO`・0・負・数でない並列は断る（査読 b9ee4642: 上限なしで回った）", () => {
  assert.deepEqual(B.nightOpts([]), { n: 40, jobs: 2, max: 300, model: "opus" });
  assert.deepEqual(B.nightOpts(["--max", "50", "--jobs", "3", "--n", "20", "--model", "sonnet"]), { n: 20, jobs: 3, max: 50, model: "sonnet" });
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
  assert.deepEqual(B.runOpts([]), { n: 10, jobs: 8, max: 0, model: "opus" });
  assert.deepEqual(B.runOpts(["--max", "0"]), { n: 10, jobs: 8, max: 0, model: "opus" });
  for (const bad of [["--max", "3OO"], ["--max", "-1"], ["--jobs", "x"], ["--jobs", "0"], ["--n", "0"]]) {
    assert.equal(typeof B.runOpts(bad), "string", bad.join(" "));
  }
});

test("**night の本物の配線: 見直しは点検の other_runs、印は点検の置き場、錠は記録の横**（査読 b1a3a1ea）", () => {
  const idle = { idle_reasons: () => ["r"], state_dir: () => "/st", other_runs: () => ["/st/mutation-run-ci-1.txt"] };
  const d = B.nightDeps(idle, () => {});
  assert.deepEqual([d.reasons(), d.markDir(), d.others(), d.lockOf("x")], [["r"], "/st", ["/st/mutation-run-ci-1.txt"], `${B.recordPath("x")}.lock`]);
  assert.equal(d.run, B.run);
});

test("**合図（SIGTERM）を受けたら、印と自分の錠を消して 143 で抜ける**（査読 b1a3a1ea: 登録を外しても緑だった）", { timeout: 30_000 }, async () => {
  const d = mkdtempSync(join(tmpdir(), "bm-sig-"));
  const script = join(d, "child.mts");
  writeFileSync(script, `
import * as B from ${JSON.stringify(pathToFileURL(join(B.ROOT, "plugins/vicara/scripts/behavior_mutation.mts")).href)};
import { existsSync, writeFileSync } from "node:fs";
const dir = ${JSON.stringify(d)};
const spec = { name: "t", source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md", scenes: [{ id: "s", prompt: "p" }], judge: () => ({ pass: true, why: "" }) };
await B.night({ n: 1, jobs: 1, model: "opus", max: 1 }, {
  reasons: () => [], names: () => ["t"], load: async () => spec, rows: () => [], locked: () => false,
  markDir: () => dir, others: () => [], lockOf: () => dir + "/t.jsonl.lock", log: () => {},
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
  assert.equal(own(), "");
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
