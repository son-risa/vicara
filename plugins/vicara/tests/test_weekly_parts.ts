// Tests of scripts/weekly_parts.mts, the weekly table of the parts (2026-12-24, plan A) / 部品の週の表（scripts/weekly_parts.mts）の試験（2026-12-24、案 A）
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addSignals, countWeek, dayOf, main, monday, quietGates, signals0, table, weigh } from "../scripts/weekly_parts.mts";

const FROM = Date.parse("2026-12-14T00:00:00+09:00"), H = 3600_000;
const K = { "rc-guard": { kind: "B" }, "abspath-guard": { kind: "B" }, "branch-guard": { kind: "A" }, "cut-note": { kind: "C" } };
const iso = (ms: number) => new Date(ms).toISOString();
/** One assistant message with its calls, 100 tokens in / 道具の呼びを持つ 1 通。入力は 100 */
const say = (t: number, id: string, calls: [string, string, unknown][], tokens = 100) => JSON.stringify({ timestamp: iso(t), message: { id, usage: { input_tokens: tokens },
  content: calls.map(([cid, name, input]) => ({ type: "tool_use", id: cid, name, input })) } });
const stopped = (t: number, id: string) => JSON.stringify({ timestamp: iso(t), toolDenialKind: "permission-rule", message: { content: [{ type: "tool_result", tool_use_id: id, content: "the text of the gate" }] } });
const row = (t: number, hook: string, decision: string, more: object = {}) => JSON.stringify({ at: iso(t), session: "s1", event: "PreToolUse", hook, decision, ...more });

function box(rows: string[], talk: string[], sub: string[] = []): { guard: string; projects: string } {
  const d = mkdtempSync(join(tmpdir(), "weekly-")), projects = join(d, "projects"), sd = join(projects, "p", "s1", "subagents");
  mkdirSync(sd, { recursive: true });
  const guard = join(d, "guard.jsonl");
  writeFileSync(guard, rows.join("\n") + "\n");
  writeFileSync(join(projects, "p", "s1.jsonl"), talk.join("\n") + "\n");
  if (sub.length) { writeFileSync(join(sd, "agent-a.jsonl"), sub.join("\n") + "\n"); writeFileSync(join(sd, "agent-a.meta.json"), '{"agentType":"vicara:peer"}'); }
  return { guard, projects };
}
const OLD = row(FROM - 60 * 24 * H, "cut-note", "pass");      // the ledger reaches back past the window / 台帳が窓より前から在る

test("weekly_parts: 週は月曜 0 時（+09:00）から。重みは入力＋書き込み 1.25＋読み 0.1＋出力 5", () => {
  assert.equal(dayOf(monday(Date.parse("2026-12-20T23:59:59+09:00"))), "2026-12-14");
  assert.equal(dayOf(monday(Date.parse("2026-12-21T00:00:00+09:00"))), "2026-12-21");
  assert.equal(weigh({ input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 10 }), 285);
});

test("weekly_parts: 門は、止め・知らせ・止めた直後の 1 手を週の中だけ数え、受け口の写しと対象外の行は数えない", () => {
  const { guard, projects } = box([OLD, row(FROM - H, "rc-guard", "deny"), row(FROM + H, "rc-guard", "deny"), row(FROM + H, "dispatch", "deny"), row(FROM + H, "rc-guard", "skip"),
    row(FROM + 4 * H, "rc-guard", "deny", { observe: true }), row(FROM + 2 * H, "rc-guard", "note"), row(FROM + 3 * H, "rc-guard", "pass"), row(FROM + 7 * 24 * H, "rc-guard", "deny"), "broken"],
  [say(FROM + H - 5, "m1", [["c1", "Bash", { command: "a" }]], 7), stopped(FROM + H, "c1"), say(FROM + H + 5000, "m2", [["c2", "Bash", { command: "b" }]], 40), say(FROM + 2 * H, "m3", [], 900)]);
  const w = countWeek(guard, projects, FROM, 4), g = w.gates.get("rc-guard")!;
  assert.deepEqual([g.looked, g.stops, g.notes, g.fires, g.cost, g.unjoined, w.badRows, w.gates.has("dispatch")], [4, 1, 1, 2, 40, 0, 1, false]);
  assert.equal(w.main.weight, 947);
});

test("weekly_parts: 子の止めは、本体の次の 1 手に足さず、別に数える", () => {
  const child = [say(FROM + H - 9, "k1", [["c1", "Bash", { command: "a" }]]), stopped(FROM + H, "c1")];
  const { guard, projects } = box([OLD, row(FROM + H, "rc-guard", "deny"), row(FROM + H + 200, "bell-guard", "deny"), row(FROM + 2 * H, "body-guard", "deny", { agent_id: "x" }), row(FROM + 2 * H, "lang-guard", "block", { event: "SubagentStop" }),
    row(FROM + 3 * H, "lang-guard", "block", { event: "Stop" })], [say(FROM + 5 * H, "m1", [], 5000)], child);
  const w = countWeek(guard, projects, FROM, 4), of = (h: string) => { const g = w.gates.get(h)!; return [g.stops, g.childStops, g.cost, g.unjoined]; };
  assert.deepEqual([of("rc-guard"), of("body-guard"), of("lang-guard"), w.noCall], [[1, 1, 0, 0], [1, 1, 0, 0], [2, 1, 5000, 0], 2]);
  assert.deepEqual([of("bell-guard"), w.spare], [[1, 1, 0, 0], 2]);      // the second gate on the same call; body-guard has no record here / 同じ呼びの 2 つ目の門
  assert.equal(w.after.get("rc-guard")!.end, 1);
  //   the main conversation's own stop 0.2 s after a child's stays its own / 子の止めの 0.2 秒後に在る本体の止めは、本体の物のまま
  const both = box([OLD, row(FROM + H, "rc-guard", "deny"), row(FROM + H + 200, "bell-guard", "deny")],
    [say(FROM + H + 100, "m1", [["p1", "Bash", { command: "b" }]]), stopped(FROM + H + 210, "p1"), say(FROM + 2 * H, "m2", [], 5000)], child);
  const g = countWeek(both.guard, both.projects, FROM, 4).gates;
  assert.deepEqual(["rc-guard", "bell-guard"].map((h) => [g.get(h)!.childStops, g.get(h)!.cost]), [[1, 0], [0, 5000]]);
  //   a second gate's row right after the main stop goes with it, though a child's stop is within 0.5 s too / 本体の止めの直後に在る 2 つ目の門の行は、0.5 秒以内に子の止めが在っても、本体の物
  const three = box([OLD, row(FROM + H, "rc-guard", "deny"), row(FROM + H + 200, "bell-guard", "deny"), row(FROM + H + 210, "body-guard", "deny")],
    [say(FROM + H + 100, "m1", [["p1", "Bash", { command: "b" }]]), stopped(FROM + H + 200, "p1"), say(FROM + 2 * H, "m2", [], 5000)], child);
  const body = countWeek(three.guard, three.projects, FROM, 4).gates.get("body-guard")!;
  assert.deepEqual([body.childStops, body.cost], [0, 5000]);
});

test("weekly_parts: 止めた直後は 4 つに分け、同じ 1 通に並べた呼びは飛ばし、次も止まれば続けて止まったと数える", () => {
  const t = (n: number) => FROM + n * 60_000;
  const { guard, projects } = box([OLD, ...[1, 2, 3, 4, 5].map((n) => row(t(n) + 900, "rc-guard", "deny"))], [
    say(t(1), "m1", [["a", "Bash", { command: "x" }], ["side", "Read", {}]]), stopped(t(1) + 900, "a"),
    say(t(2), "m2", [["b", "Bash", { command: "x" }]]), stopped(t(2) + 900, "b"),
    say(t(3), "m3", [["c", "Bash", { command: "y" }]]), stopped(t(3) + 900, "c"),
    say(t(4), "m4", [["d", "Edit", {}]]), say(t(4) + 100, "m5", [["e", "Bash", { command: "z" }]]), stopped(t(4) + 900, "e")]);
  const a = countWeek(guard, projects, FROM, 4).after;
  assert.deepEqual(a.get("rc-guard"), { denied: 4, same: 1, changed: 1, other: 1, end: 1, chain: 2 });
  assert.equal(a.has("?"), false);
});

test("weekly_parts: 体は種類ごとに、回・重み・前置きを数え、作法は本体と子の読んだ回を足す", () => {
  const { guard, projects } = box([OLD], [say(FROM + H, "m1", [["a", "Skill", { skill: "git-manners" }]])],
    [say(FROM + H, "k1", [["b", "Skill", { skill: "git-manners" }]], 300), say(FROM + H, "k1", [], 300), say(FROM + 2 * H, "k2", [], 50)]);
  const w = countWeek(guard, projects, FROM, 4);
  assert.deepEqual(w.bodies.get("vicara:peer"), { n: 1, weight: 350, pre: [300] });
  assert.equal(w.manners.get("git-manners"), 2);
  assert.match(table(w, K), /\| 1 回だけの子（1 種） \| 1 \| 0\.00M \| 300 \|/u);
});

test("weekly_parts: 引退の候補に出すのは B の門だけ。A の門は流し直し待ち、見た回の無い門・落ちた門・記録だけの止めが在る門・窓より若い門は候補に出さない", () => {
  const before = row(FROM - 40 * 24 * H, "abspath-guard", "pass");
  const rows = [row(FROM - 10 * 24 * H, "abspath-guard", "pass"), row(FROM + H, "branch-guard", "pass"), row(FROM + H, "rc-guard", "skip"), row(FROM + H, "new-guard", "pass")];
  const q = (r: string[], weeks = 4) => { const b = box(r, []); return quietGates(countWeek(b.guard, b.projects, FROM, weeks), K); };
  assert.deepEqual(q([before, ...rows]), { candidates: ["abspath-guard"], young: [], replay: ["branch-guard"], unknown: ["new-guard"] });
  for (const [d, more] of [["note", {}], ["crash", {}], ["deny", { observe: true }]] as const)
    assert.deepEqual(q([before, ...rows, row(FROM - 10 * 24 * H, "abspath-guard", d, more)]).candidates, [], d);
  const young = q([OLD, ...rows]);
  assert.deepEqual([young.candidates, young.young, young.replay], [[], ["abspath-guard"], ["branch-guard"]]);
});

test("weekly_parts: 台帳や記録の置き場が無い・読めない・その週が空・旗が読めないときは 2 で終わり、0 件の表を出さない", () => {
  const { guard, projects } = box([row(FROM + H, "rc-guard", "pass")], [say(FROM + H, "m1", [])]), empty = box([OLD], []), log = console.log, err = console.error, said: string[] = [], why: string[] = [];
  console.log = (s) => { said.push(s); }; console.error = (s) => { why.push(s); };
  try {
    assert.equal(main(["--guard", guard + ".none", "--projects", projects]), 2);
    assert.equal(main(["--guard", guard, "--projects", projects + ".none"]), 2);
    assert.deepEqual(why.map((s) => s.includes("が無い")), [true, true]);      // told as missing, not as an empty week / 空の週でなく、無いと言う
    assert.equal(main(["--gard", guard]), 2);
    assert.equal(main(["--week", "x", "--guard", guard, "--projects", projects]), 2);
    assert.equal(main(["--week", "2026-12-16", "--guard", empty.guard, "--projects", projects]), 2);
    assert.equal(main(["--week", "2026-12-16", "--guard", guard, "--projects", empty.projects]), 2);
    assert.equal(main(["--week", "2026-12-16", "--guard", guard, "--projects", guard]), 2);
    //   Beside a readable folder: the unreadable one must not be left out in silence / 読める置き場の隣でも、読めない方を黙って落とさない
    mkdirSync(join(projects, "q")); writeFileSync(join(projects, "q", "s2.jsonl"), say(FROM + H, "m9", []) + "\n");
    if (process.getuid?.() !== 0) {
      chmodSync(join(projects, "p"), 0);
      try { assert.equal(main(["--week", "2026-12-16", "--guard", guard, "--projects", projects]), 2); } finally { chmodSync(join(projects, "p"), 0o700); }
    }
    assert.deepEqual(said, []);
    assert.equal(main(["--week", "2026-12-16", "--guard", guard, "--projects", projects]), 0);
    assert.match(said[0], /2026-12-14 の週/u);
  } finally { console.log = log; console.error = err; }
});

/** One row of a conversation record / 会話の記録の 1 行 */
const line = (t: number, uuid: string, type: "user" | "assistant", content: unknown, more: object = {}, stop = "end_turn") =>
  JSON.stringify({ type, uuid, timestamp: iso(t), message: { content: typeof content === "string" && type === "assistant" ? [{ type: "text", text: content }] : content, stop_reason: stop }, ...more });
const count = (rows: string[], child = false, times = 1) => {
  const p = join(mkdtempSync(join(tmpdir(), "signals-")), "s.jsonl"), s = signals0(), seen = new Set<string>();
  writeFileSync(p, rows.join("\n") + "\n");
  for (let i = 0; i < times; i++) addSignals(p, FROM, FROM + 7 * 24 * H, child, seen, s);
  return s;
};

test("weekly_parts: 目安は、人が打った言葉だけを週の中で 1 回ずつ数える。試しの走行・知らせ・要約・長い定期の文・写しの通は数えない", () => {
  const rows = [line(FROM - H, "u0", "user", "進捗は？"), line(FROM + H, "u1", "user", "進捗は？"), line(FROM + H, "u2", "user", [{ type: "text", text: "表を直して" }]),
    line(FROM + H, "u3", "user", "進捗は？", { entrypoint: "sdk-cli" }), line(FROM + H, "u4", "user", "<task-notification>進捗"), line(FROM + H, "u5", "user", "進捗", { isCompactSummary: true }),
    line(FROM + H, "u6", "user", "進捗", { origin: { kind: "peer" } }), line(FROM + H, "u7", "user", "進捗".repeat(300)), line(FROM + H, "u8", "user", "進捗", { isMeta: true }), line(FROM + 7 * 24 * H, "u9", "user", "進捗は？"),
    line(FROM + H, "v1", "user", "[Image #1] この画面です"), line(FROM + H, "v2", "user", "<pasted_content id=\"a\">表</pasted_content>"), line(FROM + H, "v3", "user", "[Request interrupted by user]")];
  const s = count(rows, false, 2);
  assert.deepEqual([s.owner, s.asked, s.allowed], [4, 1, 0]);
});

test("weekly_parts: 待ちは、返事がターンを終えてから許しの返事までの時間。1 回 8 時間で切り、間に別の知らせが入った分と、問いの文は数えない", () => {
  const day = 24 * H, end = (n: number, text = "できました。") => line(FROM + n * day, `a${n}`, "assistant", text), ok = (n: number, after: number) => line(FROM + n * day + after, `u${n}`, "user", "よいです");
  const s = count([end(0, "取り込んでよいですか？"), ok(0, H), end(1), ok(1, 20 * H), end(2), line(FROM + 2 * day + H, "n", "user", "<task-notification>"), ok(2, 2 * H),
    line(FROM + 3 * day, "a3", "assistant", "見ます", {}, "tool_use"), ok(3, H), end(4), line(FROM + 4 * day + H, "u4", "user", "再起動した方が良いですか？")]);
  assert.deepEqual([s.owner, s.allowed, s.waitMs / H, s.replies, s.questions], [5, 4, 9, 4, 1]);
  //   a summary written while the reply waits does not end the wait / 待っている間に圧縮の要約が入っても、待ちは続く
  const c = count([end(0), line(FROM + H, "c", "user", "要約", { isCompactSummary: true }), ok(0, 3 * H)]);
  assert.deepEqual([c.owner, c.waitMs / H], [1, 3]);
  //   one reply comes as two rows, the thinking and the words: it is one reply / 考えと本文の 2 行に分かれた返事は 1 つ
  assert.equal(count([line(FROM, "t", "assistant", [{ type: "thinking", thinking: "x" }]), end(0)]).replies, 1);
});

test("weekly_parts: 道具の結果は、誤りと門などの止めに分け、子の分も足す。子の言葉は人の発言に数えない。目安は表に出る", () => {
  const res = (id: string, more: object = {}, body: object = {}) => line(FROM + H, id, "user", [{ type: "tool_result", content: "x", ...body }], more);
  const rows = [res("r1"), res("r2", {}, { is_error: true }), res("r3", { toolDenialKind: "permission-rule" }, { is_error: true }), res("r4", {}, { is_error: true, content: "PreToolUse:Bash hook error: x" }), res("r5", { toolDenialKind: "automode-unavailable" }, { is_error: true }), line(FROM + H, "u1", "user", "進めて")];
  assert.deepEqual(count(rows), { ...signals0(), results: 4, errors: 1, stopped: 2, owner: 1, allowed: 1 });
  assert.deepEqual(count(rows, true), { ...signals0(), results: 4, errors: 1, stopped: 2 });
  const { guard, projects } = box([OLD], rows, rows.map((x) => x.replace(/"uuid":"/u, '"uuid":"k')));
  const w = countWeek(guard, projects, FROM, 4);
  assert.deepEqual([w.signals.results, w.signals.owner], [8, 1]);
  assert.match(table(w, K), /\| 門などが道具を止めた割合（結果のうち） \| 50\.0%（4\/8） \|/u);
});
