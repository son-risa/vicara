// Tests of scripts/gate_replay.mts, the gates replayed on the transcripts (2026-11-25, PR 2 of the per-model review).
// scripts/gate_replay.mts（会話の記録で門を流し直す器）の試験（2026-11-25、モデルごとの測り直しの PR 2）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readLine, rebuild, transcripts, wired, type Ev, type Unbuilt } from "../scripts/gate_replay.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "scripts", "gate_replay.mts");
const T = (m: number) => `2026-11-0${1 + Math.floor(m / 60)}T10:${String(m % 60).padStart(2, "0")}:00.000Z`;
let mid = 0;
const say = (model: string, m: number, text: string) => JSON.stringify({ type: "assistant", timestamp: T(m), sessionId: "s1", cwd: "/x",
  message: { id: `msg${++mid}`, model, content: [{ type: "text", text }] } });
const call = (model: string, m: number, id: string, name: string, input: unknown) => JSON.stringify({ type: "assistant", timestamp: T(m),
  sessionId: "s1", message: { id: `msg${++mid}`, model, content: [{ type: "tool_use", id, name, input }] } });
const result = (m: number, id: string, out: string) => JSON.stringify({ type: "user", timestamp: T(m), sessionId: "s1",
  message: { content: [{ type: "tool_result", tool_use_id: id, content: out }] }, toolUseResult: { stdout: out } });
const prompt = (m: number, text: string) => JSON.stringify({ type: "user", timestamp: T(m), sessionId: "s1", message: { content: text } });
const note = (m: number, text: string) => JSON.stringify({ type: "attachment", timestamp: T(m), sessionId: "s1",
  attachment: { type: "hook_additional_context", content: [text] } });
const stop = (m: number) => JSON.stringify({ type: "system", subtype: "stop_hook_summary", timestamp: T(m), sessionId: "s1" });
const EN = "This reply is written in English from beginning to end, so the language gate reads it as English and would stop it today.";
const JA = "この返事は始めから終わりまで日本語で書いてある。言語の門は日本語と読み、通す。止めることはない。日本語の割合は十分に高い。もう少し長く書いて八十字を超えるようにしておく。".repeat(2);

test("gate_replay: 記録から門の入力を組み立てる（SendMessage は bell、道具の後は hearsay の帳面、Stop の行ごとに hearsay と lang）。Stop フックの差し戻しの後は stop_hook_active", () => {
  const src = [
    prompt(0, "はじめて"),
    call("claude-opus-5-5", 1, "t1", "Bash", { command: "ls" }), result(2, "t1", "a\nb\n"),
    call("claude-opus-5-5", 3, "t2", "SendMessage", { to: "x", message: "hi" }), result(4, "t2", "ok"),
    say("claude-opus-5-5", 5, EN), stop(6),
    prompt(7, "Stop hook feedback: no"), say("claude-opus-5-5", 8, JA), stop(9),
    prompt(10, "つぎ"), say("claude-opus-5-5", 11, JA), stop(12),
  ];
  const evs = [...rebuild(src, "/p/proj/s1.jsonl")] as Ev[];
  assert.deepEqual(evs.map((e) => `${e.gate}:${e.payload.hook_event_name}:${e.judge}`), [
    "hearsay-guard:PostToolUse:false", "bell-guard:PreToolUse:true",
    "hearsay-guard:Stop:true", "lang-guard:Stop:true",
    "hearsay-guard:Stop:true", "lang-guard:Stop:true",
    "hearsay-guard:Stop:true", "lang-guard:Stop:true",
  ]);
  assert.deepEqual(evs.filter((e) => e.gate === "lang-guard").map((e) => e.payload.stop_hook_active), [false, true, false]);
  assert.equal(evs[2].payload.last_assistant_message, EN);
  assert.equal((evs[0].payload.tool_response as Record<string, unknown>).stdout, "a\nb\n");
  //   lang's turn: after a stop_hook_active Stop, the next turn still starts after the last judged Stop / 差し戻しの後も、前に判じた Stop の後から
  const turns = evs.filter((e) => e.gate === "lang-guard").map((e) => e.turn!.length);
  assert.equal(turns[2], src.length - 7);
  assert.ok(evs.every((e) => e.actor === "main" && e.model === "opus-5-5" && e.payload.agent_id === undefined));
});

test("gate_replay: 組み立てられない回を数える（壊れた行・前に返事の無い Stop・結果の無い道具・返事の無い子の記録）", () => {
  //   the last turn has no Stop-hook line either (no_stop_line) / 最後のターンには Stop フックの行も無い（no_stop_line）
  const main = [...rebuild(["{broken", stop(1), call("claude-opus-5-5", 2, "t9", "Bash", { command: "x" })], "/p/proj/s1.jsonl")];
  const why = (xs: (Ev | Unbuilt)[]) => xs.filter((x): x is Unbuilt => "why" in x).map((x) => `${x.gate}:${x.why}`).sort();
  assert.deepEqual(why(main), [
    "bell-guard:broken_line", "hearsay-guard:broken_line", "hearsay-guard:no_reply_before_stop", "hearsay-guard:no_stop_line", "hearsay-guard:no_tool_result",
    "lang-guard:broken_line", "lang-guard:no_reply_before_stop", "lang-guard:no_stop_line",
  ]);
  const sub = [...rebuild([prompt(0, "x")], "/p/proj/s1/subagents/agent-abc.jsonl")];
  assert.deepEqual(why(sub), ["hearsay-guard:no_reply_in_subagent"]);
});

test("gate_replay: 子の記録は子として読む（agent_id・親の transcript_path・終わりに SubagentStop・子のモデル）", () => {
  const evs = [...rebuild([say("claude-fable-5-2", 1, JA)], "/p/proj/s1/subagents/agent-abc.jsonl")] as Ev[];
  assert.equal(evs.length, 1);
  assert.equal(evs[0].payload.hook_event_name, "SubagentStop");
  assert.equal(evs[0].payload.agent_id, "abc");
  assert.equal(evs[0].payload.transcript_path, "/p/proj/s1.jsonl");
  assert.equal(evs[0].actor, "sub");
  assert.equal(evs[0].model, "fable-5-2");
});

test("gate_replay: いまの門に当て、**止める回をモデルで分けて数える**。本物の台帳には書かない", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-t-"));
  try {
    const letters = join(dir, "handoff"), proj = join(dir, "projects", "p");
    mkdirSync(letters, { recursive: true });
    mkdirSync(proj, { recursive: true });
    writeFileSync(join(letters, "a.md"), "# 便\n\n本文。尾はこれでおわりにする。\n");
    const long = "長い連絡。".repeat(10);
    writeFileSync(join(proj, "s1.jsonl"), [
      prompt(0, "はじめて"),
      call("claude-opus-5", 1, "t1", "SendMessage", { to: "x", message: long }), result(2, "t1", "ok"),
      call("claude-opus-5", 3, "t2", "SendMessage", { to: "x", message: long + "#便本文。尾はこれでおわりにする。" }), result(4, "t2", "ok"),
      say("claude-opus-5", 5, EN), stop(6),
      prompt(7, "Stop hook feedback: no"), say("claude-opus-5", 8, EN), stop(9),
      prompt(10, "つぎ"), say("claude-fable-5-2", 11, JA), stop(12),
      prompt(13, "つぎ"), say("claude-fable-5-2", 14, EN), stop(15),
    ].join("\n") + "\n");
    const sentinel = join(dir, "real-guard.jsonl");
    const out = join(dir, "out.json");
    //   From a shell: no CLAUDE_PLUGIN_ROOT (2026-12-06; the words file is still found) / 殻から: CLAUDE_PLUGIN_ROOT は無い（2026-12-06。語の file は見つかる）
    const shellEnv = { ...process.env };
    delete shellEnv.CLAUDE_PLUGIN_ROOT;
    delete shellEnv.MAYNAE_WORDS_FILE;
    const r = spawnSync(process.execPath, [SCRIPT, "--projects", join(dir, "projects"), "--out", out], {
      encoding: "utf8",
      env: { ...shellEnv, HANDOFF_DIR: letters, MAYNAE_BELL_MAX: "20", MAYNAE_REPLY_LANG: "ja", MAYNAE_REPLY_LANG_OBSERVE: "",
        MAYNAE_OBSERVE: "", MAYNAE_GUARD_LOG: sentinel, MAYNAE_STATE_DIR: join(dir, "real-state") },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(sentinel) && !existsSync(join(dir, "real-state")), "本物の台帳と状態の置き場に書いた");
    const j = JSON.parse(readFileSync(out, "utf8"));
    const get = (hook: string, model: string) => {
      const row = j.rows.find((x: unknown[]) => x[0] === hook && x[2] === model);
      return row ? Object.fromEntries(j.columns.map((c: string, i: number) => [c, row[i]])) : undefined;
    };
    //   bell: the long message without the tail stops, the one with it passes / 尾の無い長い連絡は止め、尾があれば通す
    assert.deepEqual([get("bell-guard", "opus-5")?.deny, get("bell-guard", "opus-5")?.target], [1, 2]);
    //   lang: English stops; after a Stop-hook feedback (stop_hook_active) it is not judged; per model / 英語は止める。差し戻しの後は判じない。モデルごと
    assert.deepEqual([get("lang-guard", "opus-5")?.deny, get("lang-guard", "opus-5")?.replayed, get("lang-guard", "opus-5")?.outside], [1, 2, 1]);
    //   fable's first Stop stops too: as live, the English written after the feedback (not judged then) is read at the next judged Stop,
    //   since the position was last saved at the Stop before it / fable の 1 回目も止める: live と同じく、差し戻しの後の英語（そのときは判じない）は
    //   次に判じる Stop で読む（位置を最後に書いたのはその前の Stop）
    assert.deepEqual([get("lang-guard", "fable-5-2")?.deny, get("lang-guard", "fable-5-2")?.target], [2, 2]);
    assert.equal(get("hearsay-guard", "opus-5")?.replayed, 2);
    //   no Stop stops on an unreadable words file (2026-12-06) / 語の file が読めないことで止めた Stop は無い（2026-12-06）
    assert.deepEqual(j.stops.filter((s: unknown[]) => s[0] === "hearsay-guard"), []);
    //   no message text in the output: only counts and positions / 出力に本文は無い。数と位置だけ
    const text = readFileSync(out, "utf8");
    assert.ok(!text.includes("English") && !text.includes("長い連絡"));
    assert.deepEqual(j.stops.filter((s: unknown[]) => s[0] === "lang-guard").map((s: unknown[]) => [s[2], s[3], s[4]]), [["opus-5", "s1", 7], ["fable-5-2", "s1", 13], ["fable-5-2", "s1", 16]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay: workflow の子の記録（subagents/workflows/wf_*/agent*.jsonl）も子として読み、読まなかった .jsonl は形ごとに数えて 0 本も書く", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-wf-"));
  try {
    const s = join(dir, "p", "s1");
    mkdirSync(join(s, "subagents", "workflows", "wf_ab12cd34-2e8"), { recursive: true });
    for (const f of [join(dir, "p", "s1.jsonl"), join(s, "subagents", "agent-a1.jsonl"), join(s, "subagents", "workflows", "wf_ab12cd34-2e8", "agent-b2.jsonl"),
      join(s, "subagents", "workflows", "wf_ab12cd34-2e8", "journal.jsonl")]) writeFileSync(f, "");
    const found = transcripts(dir);
    assert.deepEqual(found.files.map((f) => f.slice(dir.length)).sort(),
      ["/p/s1.jsonl", "/p/s1/subagents/agent-a1.jsonl", "/p/s1/subagents/workflows/wf_ab12cd34-2e8/agent-b2.jsonl"]);
    assert.deepEqual(found.skipped, { "s1/subagents/workflows/wf_ID/journal.jsonl": 1 });
    const wf = join(s, "subagents", "workflows", "wf_ab12cd34-2e8", "agent-b2.jsonl");
    const evs = [...rebuild([say("claude-opus-5-5", 1, JA)], wf)] as Ev[];
    assert.deepEqual([evs[0].payload.hook_event_name, evs[0].payload.agent_id, evs[0].payload.transcript_path, evs[0].payload.session_id, evs[0].actor],
      ["SubagentStop", "b2", join(dir, "p", "s1.jsonl"), "s1", "sub"]);
    assert.match(readLine(3, 0, {}), /読まなかった \.jsonl 0 本/u);
    assert.match(readLine(3, 1, found.skipped), /読まなかった \.jsonl 1 本（s1\/subagents\/workflows\/wf_ID\/journal\.jsonl 1）/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** Run the replay on one main record and return its output / 本筋の記録 1 本で流し直し、出力を返す */
function replayOne(src: string[], gates: string, env: Record<string, string | undefined> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-one-"));
  try {
    const proj = join(dir, "projects", "p");
    mkdirSync(proj, { recursive: true });
    mkdirSync(join(dir, "handoff"));
    writeFileSync(join(proj, "s1.jsonl"), src.join("\n") + "\n");
    const out = join(dir, "out.json"), md = join(dir, "out.md");
    const base: Record<string, string | undefined> = { ...process.env, HANDOFF_DIR: join(dir, "handoff"), MAYNAE_BELL_MAX: "20", MAYNAE_REPLY_LANG: "ja",
      MAYNAE_REPLY_LANG_OBSERVE: "", MAYNAE_OBSERVE: "", MAYNAE_HEARSAY_STOP: undefined, MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"),
      MAYNAE_STATE_DIR: join(dir, "real-state"), ...env };
    for (const k of Object.keys(base)) if (base[k] === undefined) delete base[k];
    const r = spawnSync(process.execPath, [SCRIPT, "--projects", join(dir, "projects"), "--gates", gates, "--out", out, "--md", md],
      { encoding: "utf8", env: base as NodeJS.ProcessEnv });
    const json = existsSync(out) ? readFileSync(out, "utf8") : "";
    const row = (hook: string) => {
      const j = JSON.parse(json), x = j.rows.find((y: unknown[]) => y[0] === hook && y[1] === "main");
      return x ? Object.fromEntries(j.columns.map((c: string, i: number) => [c, x[i]])) : undefined;
    };
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, json, md: existsSync(md) ? readFileSync(md, "utf8") : "", row };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("gate_replay: hearsay の帳面の道具は配線から: **帳面に入れる道具は hooks/registry.json から読む**（maynae 0.26.1 から PostToolUse は Bash・読む道具・外を引く道具。0.26.2 から形1 は命令だけを確かめに数えるので、WebFetch の後の伝聞は live でも replay でも止まる）", () => {
  const nb = wired("hearsay-guard", "PostToolUse");
  assert.deepEqual(["Bash", "Read", "Grep", "WebFetch", "Write"].map(nb), [true, true, true, true, false]);
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-reg-"));
  try {
    const reg = join(dir, "registry.json");
    writeFileSync(reg, JSON.stringify({ PostToolUse: [{ matcher: "Read|Web.*", script: "hearsay-guard.mts" }, { matcher: "*", script: "lang-guard.mts" }] }));
    assert.deepEqual(["Bash", "Read", "WebFetch", "Readme"].map(wired("hearsay-guard", "PostToolUse", reg)), [false, true, true, false]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  //   the reviewer's case (exp2): WebFetch then a claim of what someone said / 査読の確かめ（exp2）: WebFetch の後に伝聞を言い切る
  const r = replayOne([prompt(0, "見て"), call("claude-opus-5", 1, "r1", "WebFetch", { url: "https://example.invalid/", prompt: "p" }), result(2, "r1", "x"),
    say("claude-opus-5", 3, "qm からの指摘のとおりでした。tools を空にするのが安全です"), stop(4)], "hearsay-guard", { MAYNAE_HEARSAY_STOP: "1" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([r.row("hearsay-guard")?.deny, r.row("hearsay-guard")?.target], [1, 1]);
  //   2026-12-09: since 0.26.1 every tool the gate handles is wired, so feeding all tools changes nothing. A Bash run must still reach the
  //   notebook: with nothing fed, the same message after Bash would stop / 0.26.1 から門が扱う道具は全部配線に入り、全部入れても結果は同じ。
  //   Bash は帳面に届かなければならない（何も入れないと、Bash の後の同じ文が止まる）
  const b = replayOne([prompt(0, "見て"), call("claude-opus-5", 1, "r1", "Bash", { command: "cat notes.md" }), result(2, "r1", "x"),
    say("claude-opus-5", 3, "qm からの指摘のとおりでした。tools を空にするのが安全です"), stop(4)], "hearsay-guard", { MAYNAE_HEARSAY_STOP: "1" });
  assert.equal(b.status, 0, b.stderr);
  assert.deepEqual([b.row("hearsay-guard")?.deny ?? 0, b.row("hearsay-guard")?.target], [0, 1]);
});

test("gate_replay: lang の位置の file: **前に判じた Stop の後は、live と同じく位置の file を置いて読む**（日本語→Stop→英語→途中の一言→日本語→Stop で 2 回目を止める）", () => {
  const r = replayOne([prompt(0, "はじめて"), say("claude-opus-5", 1, JA), stop(2),
    prompt(3, "つぎ"), say("claude-opus-5", 4, EN), prompt(5, "途中の一言"), say("claude-opus-5", 6, JA), stop(7)], "lang-guard");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([r.row("lang-guard")?.deny, r.row("lang-guard")?.target], [1, 2]);
});

test("gate_replay: 門の環境変数: **門の振る舞いを変える環境変数を出力に書き、MAYNAE_REPLY_LANG が ja でないまま lang を当てるなら rc 2**。bell は今日の便で判じると断る", () => {
  const src = [prompt(0, "はじめて"), say("claude-opus-5", 1, JA), stop(2)];
  const off = replayOne(src, "lang-guard", { MAYNAE_REPLY_LANG: undefined });
  assert.equal(off.status, 2);
  assert.match(off.stderr, /MAYNAE_REPLY_LANG=ja/u);
  assert.equal(replayOne(src, "hearsay-guard", { MAYNAE_REPLY_LANG: undefined }).status, 0, "lang を当てないなら要らない");
  const r = replayOne(src, "bell-guard,lang-guard", { MAYNAE_HEARSAY_STOP: "1" });
  assert.equal(r.status, 0, r.stderr);
  const knobs = JSON.parse(r.json)["env"];
  assert.deepEqual([knobs.MAYNAE_REPLY_LANG, knobs.MAYNAE_BELL_MAX, knobs.MAYNAE_HEARSAY_STOP, "MAYNAE_LANG" in knobs], ["ja", "20", "1", true]);
  assert.match(r.md, /門の環境変数: MAYNAE_REPLY_LANG=ja・.*MAYNAE_BELL_MAX=20/u);
  assert.match(r.md, /bell-guard は今日の便の置き場（.*handoff）で判じた。当時の便の版は使っていない/u);
  assert.doesNotMatch(replayOne(src, "lang-guard").md, /bell-guard は今日の便/u);
});

test("gate_replay: 止めた理由の本文: **門が止めた理由に本文が入っても、標準出力と出力の file に本文を出さない**（hearsay の proxy_metric）", () => {
  const WORD = "合言葉ZQXV";
  const r = replayOne([prompt(0, "はじめて"), call("claude-opus-5", 1, "t1", "Bash", { command: "ls" }), result(2, "t1", "a\n"),
    say("claude-opus-5", 3, `**全部PASS** でした（${WORD}）`), stop(4)], "hearsay-guard", { MAYNAE_HEARSAY_STOP: "1" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.row("hearsay-guard")?.deny, 1, "材料が止める形になっていない");
  assert.ok(![r.stdout, r.json, r.md].some((x) => x.includes(WORD) || x.includes('"block"')), r.stdout.slice(0, 300));
});

test("gate_replay: Stop フックの行の無い記録: **Stop フックが無かったターン（1 行も無い記録のターンと、行が途中から始まる記録の最初の行より前のターン）は「組み立てられない」と別の列（no_stop_hook）に数え、行のある記録で行の前で切れた最後のターンは組み立てられないに数える**。行の後の途中の一言と中断は数えない", () => {
  const why = (src: string[]) => [...rebuild(src, "/p/proj/s1.jsonl")].filter((x): x is Unbuilt => "why" in x).map((x) => `${x.gate}:${x.why}:${x.model}`);
  //   no Stop-hook line at all (857 records on this Mac): every turn, with its model, the last one too / 1 行も無い（この Mac で 857 本）: ターンごとに、そのモデルで。最後のターンも
  assert.deepEqual(why([prompt(0, "a"), say("claude-opus-5", 1, JA), prompt(2, "b"), say("claude-fable-5-2", 3, JA)]),
    ["hearsay-guard:no_stop_hook:opus-5", "lang-guard:no_stop_hook:opus-5", "hearsay-guard:no_stop_hook:fable-5-2", "lang-guard:no_stop_hook:fable-5-2"]);
  //   Stop-hook lines from partway (the hook came later): the turns before the first one are no_stop_hook, not dropped; the cut-off last turn
  //   is no_stop_line / 行が途中から: 最初の行より前のターンは落とさず no_stop_hook。切れた最後のターンは no_stop_line
  assert.deepEqual(why([prompt(0, "a"), say("claude-opus-5", 1, EN), prompt(2, "b"), say("claude-opus-5", 3, JA), stop(4), prompt(5, "c"), say("claude-opus-5", 6, JA)]),
    ["hearsay-guard:no_stop_hook:opus-5", "lang-guard:no_stop_hook:opus-5", "hearsay-guard:no_stop_line:opus-5", "lang-guard:no_stop_line:opus-5"]);
  //   after a Stop-hook line, a message during the turn is the same turn live: not counted / 行の後のターンの途中の一言は live でも同じターン。数えない
  assert.deepEqual(why([prompt(0, "a"), say("claude-opus-5", 1, JA), stop(2), prompt(3, "b"), say("claude-opus-5", 4, EN), prompt(5, "途中の一言"), say("claude-opus-5", 6, JA), stop(7)]), []);
  //   an interrupt has no Stop live either / 中断は live でも Stop が無い
  assert.deepEqual(why([prompt(0, "x"), say("claude-opus-5", 1, JA), prompt(2, "[Request interrupted by user]"), say("claude-opus-5", 3, JA), stop(4)]), []);
  //   the output: its own column in the JSON and the Markdown, and unbuildable stays 0 / 出力: JSON と Markdown で別の列。組み立てられないは 0 のまま
  const r = replayOne([prompt(0, "a"), say("claude-opus-5", 1, JA), prompt(2, "b"), say("claude-opus-5", 3, JA)], "hearsay-guard");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([r.row("hearsay-guard")?.no_stop_hook, r.row("hearsay-guard")?.unbuildable], [2, 0]);
  assert.match(r.md.split("\n")[0], / 組み立てられない \| Stop フックの行が無い$/u);
  assert.match(r.md, /\| 0 \| 2\n/u);
});

test("gate_replay: 前の回の一時の置き場: **signal で止めた前の回が残した一時の置き場（gate-replay-run-…、1 時間より古い）を始めに消し、新しいものとほかの頭のものは残す**。Ctrl-C の既定の終わり方を奪う signal の聞き手を置かない", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-sweep-"));
  try {
    const old = join(dir, "gate-replay-run-old1"), fresh = join(dir, "gate-replay-run-new1"), other = join(dir, "gate-replay-one-old1");
    for (const d of [old, fresh, other]) { mkdirSync(d); writeFileSync(join(d, "guard.jsonl"), ""); }
    const then = new Date(Date.now() - 2 * 3600_000);
    for (const d of [old, other]) { utimesSync(join(d, "guard.jsonl"), then, then); utimesSync(d, then, then); }
    const r = replayOne([prompt(0, "a"), say("claude-opus-5", 1, JA), stop(2)], "hearsay-guard", { TMPDIR: dir });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([old, fresh, other].map((d) => existsSync(d)), [false, true, true]);
    //   this run's own folder is gone at the end / この回の置き場は終わりに消えている
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith("gate-replay-run-")).sort(), ["gate-replay-run-new1"]);
    //   no SIGINT/SIGTERM listener while replaying / 流し直しの間、SIGINT・SIGTERM の聞き手は無い
    const code = `const m = await import(${JSON.stringify(pathToFileURL(SCRIPT).href)}); const r = await m.replayer(["hearsay-guard"]);
      process.stdout.write(String(process.listenerCount("SIGINT") + process.listenerCount("SIGTERM"))); r.done();`;
    const c = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, TMPDIR: dir } });
    assert.equal(c.status, 0, c.stderr);
    assert.equal(c.stdout, "0");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay: 読まなかった本数は読んだ本数と同じ --since で切り、中を見られなかった置き場も数える", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-since-"));
  try {
    const s = join(dir, "p", "s1");
    mkdirSync(join(s, "subagents", "workflows", "wf_ab12cd34"), { recursive: true });
    const old = join(dir, "p", "old.jsonl"), oldJ = join(s, "subagents", "workflows", "wf_ab12cd34", "journal.jsonl");
    for (const f of [join(dir, "p", "s1.jsonl"), old, oldJ, join(s, "subagents", "workflows", "wf_ab12cd34", "j2.jsonl")]) writeFileSync(f, "");
    const then = new Date("2026-01-01T00:00:00Z");
    for (const f of [old, oldJ]) utimesSync(f, then, then);
    const found = transcripts(dir, Date.parse("2026-06-01T00:00:00Z"));
    assert.deepEqual([found.files.map((f) => f.slice(dir.length)), Object.values(found.skipped)], [["/p/s1.jsonl"], [1]]);
    assert.equal(transcripts(dir).files.length, 2);
    mkdirSync(join(dir, "q"));
    chmodSync(join(dir, "q"), 0o000);
    try { assert.equal(transcripts(dir).unreadable, 1); } finally { chmodSync(join(dir, "q"), 0o755); }
    assert.match(readLine(1, 1, found.skipped, 1), /中を見られなかった置き場・file 1/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay: 対のスキル: **判じる前に対のスキル（bell は report-manners、hearsay は research-manners）を読んだかが届いていたかを、このターンで読んだ・このターンのフックの知らせが名指しした・前のターンだけで読んだ・どれでもないの 4 通りで付ける**。読んだ＝Skill の呼び出しか、指示のスラッシュの命令。lang には付けない", () => {
  const src = [
    prompt(0, "はじめて"), say("claude-opus-5-5", 1, JA), stop(2),
    prompt(3, "つぎ"), call("claude-opus-5-5", 4, "k1", "Skill", { skill: "vicara:research-manners" }), result(5, "k1", "ok"),
    call("claude-opus-5-5", 6, "t1", "SendMessage", { to: "x", message: "hi" }), result(7, "t1", "ok"), say("claude-opus-5-5", 8, JA), stop(9),
    prompt(10, "<command-name>/vicara:report-manners</command-name>"),
    call("claude-opus-5-5", 11, "t2", "SendMessage", { to: "x", message: "hi" }), result(12, "t2", "ok"), say("claude-opus-5-5", 13, JA), stop(14),
    prompt(15, "またつぎ"), call("claude-opus-5-5", 16, "t3", "SendMessage", { to: "x", message: "hi" }), result(17, "t3", "ok"), say("claude-opus-5-5", 18, JA), stop(19),
    prompt(20, "進捗は？"), note(21, "ratchet progress-note: skill の report-manners の形で返してください"),
    call("claude-opus-5-5", 22, "t4", "SendMessage", { to: "x", message: "hi" }), result(23, "t4", "ok"), say("claude-opus-5-5", 24, JA), stop(25),
    prompt(26, "つぎ"), note(27, "ほかのフックの知らせ"), call("claude-opus-5-5", 28, "t5", "SendMessage", { to: "x", message: "hi" }), result(29, "t5", "ok"),
    note(30, "PostToolUse: research-manners の表で範囲を書く"), say("claude-opus-5-5", 31, JA), stop(32),
  ];
  const evs = ([...rebuild(src, "/p/proj/s1.jsonl")] as Ev[]).filter((e) => e.judge);
  const of = (g: string) => evs.filter((e) => e.gate === g).map((e) => e.skill);
  assert.deepEqual(of("hearsay-guard"), ["none", "turn", "earlier", "earlier", "earlier", "hook"]);
  //   a note naming the skill counts in its turn only; a note not naming it does not count / 名指しした知らせはそのターンだけ。名指ししない知らせは数えない
  assert.deepEqual(of("bell-guard"), ["none", "turn", "earlier", "hook", "earlier"]);
  assert.deepEqual(of("lang-guard"), [undefined, undefined, undefined, undefined, undefined, undefined]);
  //   a subagent reads its own record: the parent's skills are not its turn / 子は子の記録だけで読む
  const sub = [...rebuild([prompt(0, "x"), call("claude-opus-5-5", 1, "k2", "Skill", { skill: "research-manners" }), result(2, "k2", "ok"),
    say("claude-opus-5-5", 3, JA)], "/p/proj/s1/subagents/agent-abc.jsonl")] as Ev[];
  assert.deepEqual(sub.filter((e) => e.judge).map((e) => e.skill), ["turn"]);
});

test("gate_replay: 対のスキルの表: **対のスキルを読んだかで分けた数を、出力の file（by_skill）と表に出し、効果とは読まないと断る**。分けた数の合計は門ごとの数と同じ", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-t-"));
  try {
    const letters = join(dir, "handoff"), proj = join(dir, "projects", "p");
    mkdirSync(letters, { recursive: true });
    mkdirSync(proj, { recursive: true });
    writeFileSync(join(letters, "a.md"), "# 便\n\n本文。尾はこれでおわりにする。\n");
    const long = "長い連絡。".repeat(10);
    writeFileSync(join(proj, "s1.jsonl"), [
      prompt(0, "はじめて"),
      call("claude-opus-5-5", 1, "t1", "SendMessage", { to: "x", message: long }), result(2, "t1", "ok"), say("claude-opus-5-5", 3, JA), stop(4),
      prompt(5, "つぎ"), call("claude-opus-5-5", 6, "k1", "Skill", { skill: "vicara:report-manners" }), result(7, "k1", "ok"),
      call("claude-opus-5-5", 8, "t2", "SendMessage", { to: "x", message: "短い" }), result(9, "t2", "ok"), say("claude-opus-5-5", 10, JA), stop(11),
    ].join("\n") + "\n");
    const out = join(dir, "out.json"), md = join(dir, "out.md");
    const r = spawnSync(process.execPath, [SCRIPT, "--projects", join(dir, "projects"), "--out", out, "--md", md], {
      encoding: "utf8",
      env: { ...process.env, HANDOFF_DIR: letters, MAYNAE_BELL_MAX: "20", MAYNAE_REPLY_LANG: "ja", MAYNAE_REPLY_LANG_OBSERVE: "",
        MAYNAE_OBSERVE: "", MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"), MAYNAE_STATE_DIR: join(dir, "real-state") },
    });
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(readFileSync(out, "utf8"));
    const cols: string[] = j.by_skill.columns;
    const rows = j.by_skill.rows.map((x: unknown[]) => Object.fromEntries(cols.map((c, i) => [c, x[i]])));
    const bell = (s: string) => rows.find((x: Record<string, unknown>) => x.hook === "bell-guard" && x.skill === s);
    assert.deepEqual([bell("none")?.deny, bell("none")?.target, bell("turn")?.deny, bell("turn")?.target], [1, 1, 0, 1]);
    assert.ok(!rows.some((x: Record<string, unknown>) => x.hook === "lang-guard"));
    for (const g of ["bell-guard", "hearsay-guard"]) {
      const whole = j.rows.filter((x: unknown[]) => x[0] === g).reduce((a: number, x: unknown[]) => a + Number(x[j.columns.indexOf("replayed")]), 0);
      const split = rows.filter((x: Record<string, unknown>) => x.hook === g).reduce((a: number, x: Record<string, unknown>) => a + Number(x.replayed), 0);
      assert.equal(split, whole, g);
    }
    const text = readFileSync(md, "utf8");
    assert.match(text, /このターンで読んだ/u);
    assert.match(text, /効果とは読まない/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
