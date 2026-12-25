// Tests for model_review.mts (PR 3-2 of the per-model review, 2026-11-26) / モデルの測り直しの器の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import * as mr from "../scripts/model_review.mts";

const DAY = 86400e3;
const T0 = Date.parse("2026-11-26T03:00:00Z");
type TL = [number, string][];

test("model_review: 番になるのは、本筋で初めて見えてから 14 日以上 60 日以内で、まだ測っていないモデルだけ。古い順に並べ、相手は直前 14 日にいちばん多くの会話で効いていたモデル", () => {
  const tls = new Map<string, TL>([
    //   s1 starts in opus-5 before the window and lasts into it; s6 switches to sonnet-5 inside it / s1 は窓の前に opus-5 で始まり窓の中まで続く
    ["s1", [[T0 - 40 * DAY, "opus-5"], [T0 - 20 * DAY, "opus-5-5"]]],
    ["s2", [[T0 - 30 * DAY, "opus-5"], [T0 - 15 * DAY, "fable-5-2"]]],
    ["s3", [[T0 - 25 * DAY, "sonnet-5"], [T0 - 24 * DAY, "other"]]],
    ["s4", [[T0 - 10 * DAY, "haiku"]]],
    ["s5", [[T0 - 90 * DAY, "fable-5"]]],
    ["s6", [[T0 - 26 * DAY, "sonnet-5"]]],
    ["s7", [[T0 - 50 * DAY, "opus-5"], [T0 - 45 * DAY, "sonnet-5"]]],   // ended before the window / 窓の前に終わった
    ["s8", [[T0 - 33 * DAY, "fable-5-2"], [T0 - 35 * DAY, "sonnet-5"]]],  // times out of order / 時刻が逆順
    ["s9", [[T0 - 28 * DAY, "sonnet-5"]]],
  ]);
  const f = mr.firstSeen(tls);
  assert.equal(f.get("opus-5")!.sessions, 3);
  assert.equal(f.get("fable-5-2")!.first, T0 - 33 * DAY, "初めて見えた時刻は最小をとる");
  //   haiku: 10 days (too new); fable-5: 90 days (older than the window); other: unknown name
  assert.deepEqual(mr.dueModels(f, {}, T0), ["opus-5", "sonnet-5", "fable-5-2", "opus-5-5"]);
  assert.deepEqual(mr.dueModels(f, { "opus-5-5": {}, "opus-5": {} }, T0), ["sonnet-5", "fable-5-2"]);
  //   opus-5-5 first at T0-20, window T0-34..T0-20: opus-5 in s1 (in effect at the start) and s2 = 2; sonnet-5 in s3, s6, s9 = 3;
  //   fable-5-2 in s8 = 1; s7 ended before the window / 窓の中: opus-5 は 2、sonnet-5 は 3、fable-5-2 は 1。s7 は窓の前に終わった
  assert.equal(mr.previousModel(tls, "opus-5-5", T0 - 20 * DAY), "sonnet-5");
  //   without s3, s6, s9: opus-5 2 beats fable-5-2 1 (s1 counts only through the model in effect at the window's start)
  //   s3・s6・s9 が無ければ opus-5 が 2 対 1 で勝つ（s1 は窓の始まりに効いていたモデルとしてだけ数える）
  const t2 = new Map([...tls].filter(([k]) => !["s3", "s6", "s9"].includes(k)));
  assert.equal(mr.previousModel(t2, "opus-5-5", T0 - 20 * DAY), "opus-5");
  assert.equal(mr.previousModel(tls, "opus-5", T0 - 50 * DAY), null);
});

type Call = string[];
function stubRun(amate: "ok" | "fail" | "rc-with-mark", rcMac = 0, machines = ["amate", "maynae"]) {
  const calls: Call[] = [];
  mr.M.run = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === "ssh") {
      if (amate === "ok") return { status: 0, stdout: '@@MODEL-REVIEW@@\n# amate replay\n', stderr: "" };
      if (amate === "rc-with-mark") return { status: 255, stdout: '@@MODEL-REVIEW@@\n# cut\n', stderr: "lost" };
      return { status: 255, stdout: "", stderr: "ssh: connect timed out" };
    }
    //   write only the files named after --out / --md (never args[0], the tool itself) / --out・--md の後の file だけを書く
    const o = args.indexOf("--out"), md = args.indexOf("--md");
    if (rcMac === 0 && o >= 0) writeFileSync(args[o + 1], JSON.stringify({ machines }));
    if (rcMac === 0 && md >= 0) writeFileSync(args[md + 1], "# replay\n");
    return { status: rcMac, stdout: "the table\n", stderr: rcMac ? `node:internal/x:1\n\nError: the reason${" at a frame".repeat(60)}` : "" };
  };
  return calls;
}
function fixture(): { st: string; projects: string } {
  const st = mkdtempSync(join(tmpdir(), "mr-"));
  const pj = join(st, "projects", "p");
  mkdirSync(pj, { recursive: true });
  const at = new Date(T0 - 20 * DAY).toISOString();
  writeFileSync(join(pj, "s.jsonl"), JSON.stringify({ type: "assistant", timestamp: at, message: { model: "claude-opus-5-5" } }) + "\n");
  return { st, projects: join(st, "projects") };
}

test("model_review: 門ごとの率は集めた監査ログから 1 回で出し、流し直しは 2 台で取る。率の器は渡す引数のまま本物で動く。amate の ssh が通らなければ「amate 未取得」と書き、そのモデルは番のまま別の日にもう一度（同じ日の file は使い回す）", () => {
  const saved = mr.M.run;
  try {
    const { st, projects } = fixture();
    let calls = stubRun("fail");
    const said: string[] = [];
    assert.deepEqual(mr.review({ now: T0, state: st, projects, say: (s) => said.push(s) }), ["opus-5-5"]);
    const d1 = mr.loadRec(st).done["opus-5-5"];
    assert.equal(d1.ok, false);
    assert.match(readFileSync(join(d1.dir, "summary.md"), "utf8"), /amate: 未取得/);
    assert.ok(existsSync(join(d1.dir, "rate.json")) && !existsSync(join(d1.dir, "replay-amate.md")));
    assert.equal(readFileSync(join(d1.dir, "rate.md"), "utf8"), "the table\n");
    //   The real tool takes the very arguments it is given, over logs of two machines / 本物の器が、渡す引数のまま、2 台分のログで動く
    const data = mkdtempSync(join(tmpdir(), "mr-data-"));
    for (const pc of ["amate", "maynae"]) { mkdirSync(join(data, "accepted", pc), { recursive: true });
      writeFileSync(join(data, "accepted", pc, "2026-11-20.jsonl"), JSON.stringify({ at: "2026-11-20T10:00", session: "s", hook: "rc-guard", decision: "pass" }) + "\n"); }
    const rates = calls.filter((c) => c[1]?.endsWith("gate_rate.mts"));
    assert.equal(rates.length, 1, "率は 1 回で出す");
    rmSync(join(d1.dir, "rate.json"));   // the stub's; the next line must be the real tool's / 代役の file を消し、本物が書いた物だけを読む
    const real = spawnSync(rates[0][0], rates[0].slice(1), { encoding: "utf8", env: { ...process.env, VICARA_DATA: data } });
    assert.equal(real.status, 0, real.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(d1.dir, "rate.json"), "utf8")).machines, ["amate", "maynae"]);
    //   The table is of the measured model, with and without a model to compare / 比べる相手が在っても無くても、表は測るモデルの物
    for (const prev of [null, "opus-5"]) {
      const dir = join(st, `pair-${prev}`), c2 = stubRun("ok");
      mr.measure("sonnet-5", prev, dir);
      const c = c2.find((x) => x[1]?.endsWith("gate_rate.mts"))!;
      const head = spawnSync(c[0], c.slice(1), { encoding: "utf8", env: { ...process.env, VICARA_DATA: data } }).stdout.split("\n")[0];
      assert.match(head, / sonnet-5 止め/, `相手が ${prev} のとき、表に測るモデルの列が在る`);
      if (prev) assert.match(head, / opus-5 止め/);
    }
    const ssh = calls.find((c) => c[0] === "ssh")!;
    for (const o of ["BatchMode=yes", "ServerAliveInterval=30"]) assert.ok(ssh.includes(o), `ssh は ${o} で呼ぶ`);
    const remote = ssh.at(-1)!;
    assert.match(remote, /^set -e; cd ~\/\.claude\/plugins\/local\/vicara; /, "amate の写しの中で走らせる");
    assert.match(remote, /MAYNAE_REPLY_LANG=ja nice -n 19 \/opt\/homebrew\/bin\/node plugins\/vicara\/scripts\/gate_replay\.mts --out /);
    assert.doesNotMatch(remote, /gate_rate/, "率は集めたログから。amate では流し直しだけ");
    assert.match(remote, /mkdir \/tmp\/model-review\.lock .*exit 75/, "amate 側で 2 本を重ねない");
    assert.ok(said.some((s) => s.includes("amate 未取得")));
    //   the same day, 7 hours later: not tried again / 同じ日の 7 時間後: もう一度は試さない
    calls = stubRun("ok");
    assert.deepEqual(mr.review({ now: T0 + 7 * 3600e3, state: st, projects, say: () => {} }), []);
    assert.equal(calls.length, 0);
    //   the next day: still due; this Mac's files of that day are made again, amate answers / 次の日: 番のまま。今度は amate が答える
    calls = stubRun("ok");
    assert.deepEqual(mr.review({ now: T0 + DAY, state: st, projects, say: () => {} }), ["opus-5-5"]);
    const d2 = mr.loadRec(st).done["opus-5-5"];
    assert.equal(d2.ok, true);
    assert.equal(readFileSync(join(d2.dir, "replay-amate.md"), "utf8"), "# amate replay\n");
    //   done: not measured again / 済んだら測らない
    calls = stubRun("ok");
    assert.deepEqual(mr.review({ now: T0 + 2 * DAY, state: st, projects, say: () => {} }), []);
    assert.equal(calls.length, 0);
    //   reuse within one day: a second try on the same folder runs only ssh / 同じ folder の 2 回目は ssh だけ
    const { st: st2 } = fixture();
    const dir = join(st2, "x");
    stubRun("fail"); mr.measure("opus-5-5", null, dir);
    calls = stubRun("ok");
    assert.equal(mr.measure("opus-5-5", null, dir).ok, true);
    assert.deepEqual(calls.map((c) => c[0] === "ssh" ? "ssh" : "mac"), ["ssh"]);
  } finally { mr.M.run = saved; }
});

test("model_review: 済みにするのは全部の段が rc 0 で amate の分が届いた時だけ。ssh の rc が 0 でなければ印があっても取らない。空いていなくなったら段の間で止め、記録しない。壊れた記録は空で上書きしない", () => {
  const saved = mr.M.run;
  try {
    let { st, projects } = fixture();
    stubRun("ok", 1);
    mr.review({ now: T0, state: st, projects, say: () => {} });
    const bad = mr.loadRec(st).done["opus-5-5"];
    assert.equal(bad.ok, false, "この Mac の段が rc≠0 なら済みにしない");
    assert.match(readFileSync(join(bad.dir, "summary.md"), "utf8"), /門ごとの率 が rc=1: Error: the reason/, "誤りは頭から書く");
    //   logs of one machine, or of none, are not a measurement of both / 1 台分だけ・空のログの率では済みにしない
    for (const got of [["maynae"], []]) {
      const dir = join(st, `lack-${got.length}`);
      stubRun("ok", 0, got);
      const r = mr.measure("opus-5-5", null, dir);
      assert.equal(r.ok, false);
      assert.match(r.notes.join(), /集めた監査ログに amate.* の分が無い/);
      assert.ok(!existsSync(join(dir, "rate.json")) && !existsSync(join(dir, "rate.md")), "次の回に取り直せるよう残さない");
    }
    //   half a pair (an old failed run's empty rate.md, or a run cut before rate.md) is made again / 片方だけの file は終わった印にしない
    for (const left of ["rate.md", "rate.json"]) {
      const dir = join(st, `half-${left}`);
      mkdirSync(dir);
      writeFileSync(join(dir, left), "");
      const c = stubRun("ok");
      assert.equal(mr.measure("opus-5-5", null, dir).ok, true);
      assert.equal(c.filter((x) => x[1]?.endsWith("gate_rate.mts")).length, 1, `${left} だけなら率を取り直す`);
      assert.equal(readFileSync(join(dir, "rate.md"), "utf8"), "the table\n");
    }
    ({ st, projects } = fixture());
    stubRun("rc-with-mark");
    mr.review({ now: T0, state: st, projects, say: () => {} });
    const d = mr.loadRec(st).done["opus-5-5"];
    assert.equal(d.ok, false);
    assert.ok(!existsSync(join(d.dir, "replay-amate.md")), "ssh の rc≠0 では amate の file を書かない");
    ({ st, projects } = fixture());
    const calls = stubRun("ok");
    let n = 0;
    const said: string[] = [];
    mr.review({ now: T0, state: st, projects, say: (s) => said.push(s), busy: () => (++n >= 1 ? ["人が戻った"] : []) });
    assert.equal(calls.length, 1, "最初の段の後で止める");
    assert.deepEqual(mr.loadRec(st).done, {});
    assert.ok(said.some((s) => s.includes("空いていなくなったので止めた")));
    //   stopped: the next start reads again at once (checked_at is cleared) / 止めた回は、次の起動ですぐ読み直す
    stubRun("ok");
    assert.deepEqual(mr.review({ now: T0 + 600e3, state: st, projects, say: () => {} }), ["opus-5-5"]);
    //   a broken record throws / 壊れた記録は投げる
    writeFileSync(join(st, "model-review.json"), "{broken");
    assert.throws(() => mr.review({ now: T0 + DAY, state: st, projects, say: () => {} }));
    assert.equal(readFileSync(join(st, "model-review.json"), "utf8"), "{broken");
  } finally { mr.M.run = saved; }
});

test("model_review: 会話の記録を読むのは 6 時間に 1 回まで・1 回の起動で 1 モデルまで。系統の表に無い名前は番にせず 1 回だけ知らせる。main を呼ぶ試験は測り直しを差し替える", () => {
  const saved = mr.M.run;
  try {
    const { st, projects } = fixture();
    const pj = join(projects, "p");
    const line = (t: number, m: string) => JSON.stringify({ type: "assistant", timestamp: new Date(t).toISOString(), message: { model: m } });
    writeFileSync(join(pj, "s2.jsonl"), [line(T0 - 25 * DAY, "claude-sonnet-5"), line(T0 - 18 * DAY, "claude-zeta-9")].join("\n") + "\n");
    stubRun("ok");
    const said: string[] = [];
    assert.deepEqual(mr.review({ now: T0, state: st, projects, say: (s) => said.push(s) }), ["sonnet-5"], "1 回に 1 モデル");
    assert.equal(said.filter((s) => s.includes("系統の表に無いモデル")).length, 1);
    assert.deepEqual(mr.review({ now: T0 + 3600e3, state: st, projects, say: (s) => said.push(s) }), [], "6 時間たつまで読まない");
    assert.deepEqual(mr.review({ now: T0 + 7 * 3600e3, state: st, projects, say: (s) => said.push(s) }), ["opus-5-5"]);
    assert.equal(said.filter((s) => s.includes("系統の表に無いモデル")).length, 1, "知らせは 1 回");
  } finally { mr.M.run = saved; }
  //   every test file that runs the idle check's main replaces model_review / 点検の main を呼ぶ試験の file は、どれも測り直しを差し替える
  const dir = dirname(fileURLToPath(import.meta.url));
  const callers = readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "test_model_review.ts" && readFileSync(join(dir, f), "utf8").includes("mi.main("));
  assert.ok(callers.length >= 2);
  for (const f of callers) assert.match(readFileSync(join(dir, f), "utf8"), /model_review: \(\) => \[\]/, `${f} は model_review を差し替える`);
});
