// Operation tests for the behavior-mutation runner (manners and bodies). `claude` is never called: runner.call is replaced /
// 作法と体の変異試験の器の稼働試験。`claude` は呼ばない（runner.call を差し替える）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as B from "../scripts/behavior_mutation.mts";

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

test("**本文が変わった行・消えた場面の行は数えない・hash の無い前の行は数える**", () => {
  const sp: B.Spec = { name: "t", source: "x", scenes: [{ id: "s", prompt: "p" }], judge: () => ({ pass: true, why: "" }) };
  const paras = ["a", "b"];
  const row = (variant: string, scene: string, sys?: string): B.Row => ({ key: variant + scene + sys, spec: "t", variant, scene, i: 0, model: "opus", sec: 1, at: "", pass: true, why: "", cost: 0, tokens: 0, answer: "", sys });
  const cur = B.sysHash(B.systemText(sp, paras, "drop:0"));
  const r = B.currentRows(sp, paras, [row("drop:0", "s", cur), row("drop:0", "s", "old"), row("drop:0", "gone", cur), row("drop:0", "s")]);
  assert.equal(r.rows.length, 2);
  assert.equal(r.staleBody, 1);
  assert.equal(r.goneScene, 1);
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
  const r = (variant: string, pass: boolean): B.Row => ({ key: variant, spec: "t", variant, scene: "s", i: 0, model: "opus", sec: 1, at: "", pass, why: "", cost: 0, tokens: 0, answer: "" });
  const out = B.summary(spec, [r("full", true), r("none", false), r("drop:1", true)], ["a", "b", "c"]);
  assert.equal(out.filter((l) => l.startsWith("段落")).length, 1);
  assert.ok(out.some((l) => l.startsWith("段落 1:")));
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
    B.runner.call = async () => ({ json: { result: "ok だ", total_cost_usd: 0.02, usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: 4 } }, err: "" });
    const r = await B.runOne(spec, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.equal(r.pass, true);
    assert.equal(r.tokens, 10);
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
      return { json: { result: prompts.length === 1 ? "聞く" : "ok 進める", total_cost_usd: 0.01, usage: { output_tokens: 5 } }, err: "" };
    };
    const r = await B.runOne(gated, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.equal(prompts.length, 2);
    assert.ok(prompts[1].includes("聞いて止まっている") && prompts[1].includes("あなたが書いた返事:\n聞く"), "2 ターン目に答えと門の文");
    assert.deepEqual([r.pass, r.stopped, r.first, r.answer, r.tokens, r.cost], [true, true, "聞く", "ok 進める", 10, 0.02]);
    prompts.length = 0;
    B.runner.call = async (args: string[]) => { prompts.push(args.join(" ")); return { json: { result: "ok", total_cost_usd: 0 }, err: "" }; };
    const p = await B.runOne(gated, ["a"], "full", spec.scenes[0], 0, "opus", tmpdir());
    assert.deepEqual([prompts.length, p.pass, p.stopped], [1, true, undefined], "通せば 1 回");
  } finally { B.runner.call = saved; }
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
