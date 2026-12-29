// Tools a person or a schedule starts by hand that no test had run: the sending side (vicara/send), the reader of Claude Code's
// records, the skill template, the check before a run, the platform check, and the workflow that publishes the pages (2026-12-29).
// 人か予定の仕事が起こす道具のうち、どの試験も走らせていなかった物: 送り側（vicara/send）・Claude Code の記録の読み手・スキルの雛形・
// 走らせる前の確かめ・実行系の検査・頁を公開する workflow（2026-12-29）。
//
//   vicara/send/tests/test_send.ts runs the sending side together with the public maynae's masking tool and is not on this list of
//   tests, because GitHub has no public maynae next to it. These run without it. Everything here is made up; no real record is read /
//   vicara/send/tests/test_send.ts は公開の maynae の隠す道具と組で走るので、GitHub では走らない。ここの試験はそれ無しで走る。
//   材料はどれも作り物で、本物の記録は読まない
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SCRIPTS = join(ROOT, "plugins", "vicara", "scripts"), SEND = join(ROOT, "vicara", "send");

function withTmp(f: (d: string) => void): void {
  const d = mkdtempSync(join(tmpdir(), "ways-in-"));
  try { f(d); } finally { rmSync(d, { recursive: true, force: true }); }
}
const run = (tool: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, [tool, ...args], { encoding: "utf-8", timeout: 60_000, env: { ...process.env, SKILL_OPS_DATA: "", ...env } });   // check_skill would add a row to the records there / check_skill がそこの記録に行を足すので空にする
const jsonl = (rows: unknown[]): string => rows.map((r) => JSON.stringify(r) + "\n").join("");
const read = (p: string) => readFileSync(p, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);

test("受け口 accept.mts: 名簿の種に合う行だけを残し、合わない行は欄と理由の数だけを出す（値は出さない）", () => withTmp((d) => {
  const fields = { at: { kind: "time" }, hook: { kind: "A", values: ["rc-guard"] }, len: { kind: "B" }, session: { kind: "C" }, cmd: { kind: "D" }, version: { kind: "ver" } };
  const good = { at: "2026-12-29T08:00", hook: "rc-guard", len: 3, session: "0123456789abcdef", version: "v0.65.1" };
  const bad = [{ ...good, at: "secret-at" }, { ...good, hook: "secret-hook" }, { ...good, len: "secret-len" }, { ...good, session: "secret-session" },
    { ...good, version: "secret-version" }, { ...good, cmd: "secret-cmd" }, { ...good, unknown: "secret-unknown" }];
  writeFileSync(join(d, "fields.json"), JSON.stringify({ fields }));
  writeFileSync(join(d, "in.jsonl"), jsonl([good, ...bad]) + "not json secret-text\n");
  const r = run(join(SEND, "accept.mts"), [join(d, "in.jsonl"), join(d, "out.jsonl"), "--fields", join(d, "fields.json")]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(join(d, "out.jsonl")), [good]);
  const said = JSON.parse(r.stdout) as Record<string, unknown>;
  assert.deepEqual([said.read, said.kept, said.refused, said.not_json], [9, 1, 7, 1]);
  assert.deepEqual(said.why, { "at:not_time": 1, "hook:not_listed_word": 1, "len:not_number": 1, "session:not_pseudonym": 1,
    "version:not_version": 1, "cmd:kind_D": 1, "unknown:unlisted": 1 });
  assert.ok(!(r.stdout + r.stderr).includes("secret"), r.stdout + r.stderr);
}));

test("名簿作り build_fields.mts: 許す語は門の宣言と、記録の中の識別子の形の名だけで、自由な文は入らず、宣言が 1 つも無ければ作らない", () => withTmp((d) => {
  const hooks = join(d, "hooks"), log = join(d, "guard.jsonl");
  mkdirSync(hooks);
  writeFileSync(join(hooks, "made-guard.mts"), 'export const DECISIONS = ["stop_it"];\n');
  writeFileSync(log, jsonl([{ rule: "old_rule", decision: "seen_name" }, { rule: "Made/Place", decision: "Taro wrote this", event: "Taro did", native: "Taro did", agent_type: "ratchet:Taro did" }]));
  let r = run(join(SEND, "build_fields.mts"), ["--hooks", hooks, "--log", log]);
  assert.equal(r.status, 2, "RULES の宣言が無い");
  assert.equal(r.stdout, "");
  writeFileSync(join(hooks, "made-guard.mts"), 'export const DECISIONS = ["stop_it"];\nexport const RULES = [\n  "made_rule",   // not "in_comment"\n];\n');
  r = run(join(SEND, "build_fields.mts"), ["--hooks", hooks, "--log", log]);
  assert.equal(r.status, 0, r.stderr);
  const f = (JSON.parse(r.stdout) as { fields: Record<string, { kind: string; values?: string[] }> }).fields;
  assert.deepEqual(f.rule.values!.filter((v) => /made|old|place|comment/iu.test(v)), ["made_rule", "old_rule"]);
  assert.ok(f.decision.values!.includes("stop_it") && f.decision.values!.includes("seen_name"));
  assert.ok(f.hook.values!.includes("made-guard"));
  assert.ok(!r.stdout.includes("Made/Place") && !r.stdout.includes("Taro"));
  assert.equal(f.cmd.kind, "D", "命令の文は送らない欄");
}));

test("記録集め collect.mts: 隠す道具が無ければ何も受け取らずに落ち、名簿の知らせ先に便を 1 通書く。受け取り済みの日は集め直さない", () => withTmp((d) => {
  const ho = join(d, "ho"), state = join(d, "state"), data = join(d, "data"), idle = join(d, "idle");
  for (const x of [ho, idle, join(state, "peer-review")]) mkdirSync(x, { recursive: true });
  writeFileSync(join(ho, "parties.json"), JSON.stringify({ alerts_to: ["maynae"] }));
  writeFileSync(join(idle, "launchd.log"), "now\n");
  writeFileSync(join(state, "peer-review", "guard.jsonl"), jsonl([{ at: "2026-12-01T08:00:00+0900", hook: "rc-guard", cmd: "secret-cmd" }]));
  const env = { XDG_STATE_HOME: state, VICARA_DATA: data, MAYNAE_OSS: join(d, "no-oss"), HANDOFF_DIR: ho, HANDOFF_ROSTER: join(ho, "parties.json"),
    MAYNAE_IDLE_STATE: idle, VICARA_PROJECTS: join(d, "no-records"), MAYNAE_STATE_DIR: "" };
  const go = () => run(join(SEND, "collect.mts"), ["--day", "2026-12-01", "--machines", "maynae"], env);
  const letters = () => readdirSync(ho).filter((x) => x.endsWith(".md"));
  let r = go();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const accepted = join(data, "accepted", "maynae", "2026-12-01.jsonl");
  assert.ok(!existsSync(accepted));
  assert.equal(letters().length, 1);
  assert.ok(readFileSync(join(ho, letters()[0]!), "utf-8").includes("maynae 2026-12-01: 隠す段で落ちた"));
  assert.ok(!(r.stdout + r.stderr).includes("secret-cmd"));
  rmSync(join(ho, letters()[0]!));
  writeFileSync(accepted, "{}\n");
  r = go();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('"already accepted"'), r.stdout);
  assert.equal(readFileSync(accepted, "utf-8"), "{}\n");
  assert.deepEqual(letters(), []);
}));

test("モデルの記録 model_log.mts: その日の最初の返事と、モデルの系統が替わった所だけを、本筋と子の体に分けて書き、会話の文は出さない", () => withTmp((d) => {
  const p = join(d, "projects", "-made"), out = join(d, "out.jsonl");
  mkdirSync(join(p, "s1", "subagents"), { recursive: true });
  const reply = (ts: string, model: string) => ({ type: "assistant", timestamp: ts, message: { model, content: "secret text" } });
  writeFileSync(join(p, "s1.jsonl"), jsonl([reply("2026-11-30T10:00:00Z", "claude-opus-5"), reply("2026-12-01T01:00:00Z", "claude-opus-5"),
    reply("2026-12-01T02:00:00Z", "claude-opus-5"), reply("2026-12-01T03:00:00Z", "claude-haiku-5-5"), reply("2026-12-02T01:00:00Z", "claude-opus-5")]));
  writeFileSync(join(p, "s1", "subagents", "agent-ag1.jsonl"), jsonl([reply("2026-12-01T04:00:00Z", "claude-haiku-5-5")]));
  const r = run(join(SEND, "model_log.mts"), ["--day", "2026-12-01", "--out", out, "--projects", join(d, "projects")], { TZ: "UTC" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(out).map((x) => [x.at, x.session, x.agent_id, x.model]).sort(), [
    ["2026-12-01T01:00:00+0000", "s1", null, "opus-5"], ["2026-12-01T03:00:00+0000", "s1", null, "haiku"], ["2026-12-01T04:00:00+0000", "s1", "ag1", "haiku"]]);
  assert.ok(!(r.stdout + readFileSync(out, "utf-8")).includes("secret"));
  assert.equal(run(join(SEND, "model_log.mts"), ["--out", out]).status, 2, "日が無ければ書かない");
}));

test("記録の読み手 cc_logs.mts: 取り出すときは既定でメールアドレスを伏せ、数えるとき（fields）は読めない行の数と記録の無い場所を言う", () => withTmp((d) => {
  mkdirSync(join(d, ".claude"));
  writeFileSync(join(d, ".claude", "history.jsonl"), jsonl([{ display: "mail made.up@example.com", project: "x" }]) + "broken{\n");
  const go = (...a: string[]) => run(join(SCRIPTS, "cc_logs.mts"), a, { HOME: d });
  const r = go("extract", "history");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { display: "mail <メール>", project: "x" });
  assert.ok(go("extract", "history", "--no-redact").stdout.includes("made.up@example.com"));
  assert.match(go("fields", "history").stdout, /1 件を読んだ（読めなかった 1 件）/u);
  const none = go("fields", "transcripts");
  assert.equal(none.status, 1);
  assert.match(none.stdout, /記録が無い/u);
}));

test("スキルの雛形 new_skill.mts: 名を確かめて雛形を置き、その場で検査し、在る場所には書かない", () => withTmp((d) => {
  const go = (dest: string, name: string) => run(join(SCRIPTS, "new_skill.mts"), [dest, "--name", name, "--description", "Use when made up.", "--runtime"]);
  const dest = join(d, "made-skill");
  const r = go(dest, "made-skill");
  const md = readFileSync(join(dest, "SKILL.md"), "utf-8");
  assert.match(md, /^name: made-skill$/mu);
  assert.match(md, /^description: Use when made up\.$/mu);
  assert.ok(existsSync(join(dest, "runtime.json")));
  assert.match(r.stdout, /検査:/u);
  assert.equal(r.status, run(join(SCRIPTS, "check_skill.mts"), [dest]).status, "検査の結果をそのまま返す");
  writeFileSync(join(dest, "SKILL.md"), "mine\n");
  assert.equal(go(dest, "made-skill").status, 1);
  assert.equal(readFileSync(join(dest, "SKILL.md"), "utf-8"), "mine\n");
  assert.equal(go(join(d, "Bad_Name"), "Bad_Name").status, 1);
  assert.ok(!existsSync(join(d, "Bad_Name")));
}));

test("走らせる前の確かめ preflight.mts: SKILL.md が挙げた file が無いか、必須の環境変数が空なら落ちる", () => withTmp((d) => {
  mkdirSync(join(d, "scripts"));
  cpSync(join(SCRIPTS, "preflight.mts"), join(d, "scripts", "preflight.mts"));
  writeFileSync(join(d, "SKILL.md"), "Run scripts/preflight.mts, then scripts/made.mts.\n");
  writeFileSync(join(d, "runtime.json"), JSON.stringify({ env: { SKILL_OPS_DATA: "where the data goes", OTHER_VALUE: "optional" } }));
  const go = (data: string) => run(join(d, "scripts", "preflight.mts"), [], { SKILL_OPS_DATA: data, OTHER_VALUE: "" });
  let r = go("/made");
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /1 件無い\n\s+scripts\/made\.mts/u);
  writeFileSync(join(d, "scripts", "made.mts"), "");
  r = go("");
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /SKILL_OPS_DATA が未設定/u);
  r = go("/made");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OTHER_VALUE 未設定 \(任意\)/u);
}));

test("実行系の検査 check_platforms.mts: 宣言した判定が出ない実行系と、宣言に無い判定が出る実行系を落とす", async () => {
  const { check } = await import("../scripts/check_platforms.mts");
  const path = join(ROOT, "plugins", "vicara", "platform", "claude-code.json");
  const real = JSON.parse(readFileSync(path, "utf-8")) as { usage_log: { judgements_expected: Record<string, string[]> } };
  const now = check("made", path, false);
  assert.equal(now[1], "PASS", now[2]);
  const measured = Object.entries(now[3]).filter(([, r]) => r.status === "measured").map(([k]) => k);
  assert.ok(measured.length > 0);
  withTmp((d) => {
    const made = (names: string[]) => {
      const p = join(d, "p.json");
      writeFileSync(p, JSON.stringify({ ...real, usage_log: { ...real.usage_log, judgements_expected: { "-": names } } }));
      return check("made", p, false);
    };
    assert.equal(made(measured)[1], "PASS");
    const lack = made([...measured, "made_up"]);
    assert.deepEqual([lack[1], lack[2].includes("未実施: made_up")], ["FAIL", true]);
    const extra = made(measured.slice(1));
    assert.deepEqual([extra[1], extra[2].includes(`宣言が古い）: ${measured[0]}`)], ["FAIL", true]);
  });
});

test("頁の公開 pages.yml: main からだけ公開し、PR では組み立てるだけ。公開の権限は公開の仕事だけが持つ", () => {
  const y = readFileSync(join(ROOT, ".github", "workflows", "pages.yml"), "utf-8");
  assert.match(y, /^permissions: \{\}$/mu);
  const [build, deploy] = y.slice(y.indexOf("\n  build:\n")).split("\n  deploy:\n");
  assert.ok(build && deploy);
  assert.match(deploy, /^    if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'$/mu);
  assert.match(deploy, /^      pages: write$/mu);
  assert.match(deploy, /^      - id: deployment\n        uses: actions\/deploy-pages@[0-9a-f]{40} /mu);
  assert.ok(!/: write$/mu.test(build), "組み立ての仕事は書く権限を持たない");
  assert.equal(y.split("actions/deploy-pages@").length, 2);
});
