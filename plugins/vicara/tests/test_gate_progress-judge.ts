// progress-judge's checks: the three stages (rules, the classifier, Haiku) on fixed inputs, the 8-second timeout decided by the
// classifier's 0.5, the cache, no claude command, and the mark progress-guard reads at Stop. Haiku is a fake claude command (a shell script).
// progress-judge の検査: 決まった入力での 3 段（規則・分類器・Haiku）、8 秒の時間切れを分類器の 0.5 で決めること、控え、claude の無い環境、
// progress-guard が Stop で読む印。Haiku は偽の claude の命令（殻の台本）。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

for (const k of Object.keys(process.env)) if (/^(MAYNAE_|CLAUDE_|VICARA_)/.test(k) || k === "NODE_TEST_CONTEXT") delete process.env[k];
const wk = mkdtempSync(join(tmpdir(), "pj-wk-"));
const LOG = join(wk, "g.jsonl");
process.env.MAYNAE_STATE_DIR = join(wk, "st");
process.env.MAYNAE_GUARD_LOG = LOG;
process.env.MAYNAE_LANG = "ja";
after(() => { rmSync(wk, { recursive: true, force: true }); });

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const J = await import(join(HOOKS, "progress-judge.mts")) as typeof import("../hooks/progress-judge.mts");
const M = await import(join(HOOKS, "..", "vendor", "maynae", "hooks", "lib", "gate.mts")) as typeof import("../vendor/maynae/hooks/lib/gate.mts");
const { main: guard } = await import(join(HOOKS, "..", "vendor", "maynae", "hooks", "progress-guard.mts")) as { main: (d: Record<string, unknown>) => void };
const { main: wordNote } = await import(join(HOOKS, "..", "vendor", "maynae", "hooks", "progress-note.mts")) as { main: (d: Record<string, unknown>) => void };
const K = M.promptKey;

/** A fake claude: prints Haiku's answer after `sleep` seconds / 偽の claude: sleep 秒の後に Haiku の答えを刷る */
function fake(name: string, labelOut: string, sleep = 0): string {
  const p = join(wk, name);
  writeFileSync(p, `#!/bin/sh\ncat >/dev/null\n${sleep ? `sleep ${sleep}\n` : ""}echo '[{"id": 1, "label": "${labelOut}", "why": "x"}]'\n`);
  chmodSync(p, 0o755);
  return p;
}
const YES = fake("yes.sh", "yes"), NO = fake("no.sh", "no"), SLOW = fake("slow.sh", "yes", 3);

function call(main: (d: Record<string, unknown>) => void, d: Record<string, unknown>): string {
  let out = "";
  const w = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally { process.stdout.write = w; }
  return out;
}
const base = (sid: string) => ({ session_id: sid, transcript_path: join(wk, sid + ".jsonl"), cwd: wk });
const mark = (sid: string): Record<string, unknown> | null => { const s = M.state().read(J.FOLDER, M.turnKey(base(sid))); return s ? JSON.parse(s) : null; };
const rows = (sid: string) => existsSync(LOG)
  ? readFileSync(LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.hook === "progress-judge" && x.session === sid) : [];
const prompt = (text: string, sid: string) => call(J.main, { ...base(sid), hook_event_name: "UserPromptSubmit", prompt: text });

//   Fixed inputs and what the stages say (the classifier's numbers are model.json of 2026-12-16; retraining changes them) /
//   決まった入力と各段の答え（分類器の数は 2026-12-16 の model.json のもの。学習し直せば変わる）
test("**progress-judge: 決まった入力に、段 1 の規則・分類器（帯 0.2〜0.8 の外は 0.5）・帯の中の判定がこの答えを返す**", () => {
  assert.deepEqual(["進捗は？", "進み具合", "テストを続けてください", "A", "allow PROMISE", "今どうなっていますか"].map(J.rule), [true, true, true, false, false, null]);
  const p = (t: string) => Math.round(J.prob(t) * 1e4) / 1e4;
  assert.deepEqual({
    "終わりましたか？": p("終わりましたか？"),
    "この関数の意味を説明して": p("この関数の意味を説明して"),
    "今どうなっていますか": p("今どうなっていますか"),
    "テストはどこまで済みましたか": p("テストはどこまで済みましたか"),
  }, { "終わりましたか？": 0.8655, "この関数の意味を説明して": 0.0794, "今どうなっていますか": 0.4092, "テストはどこまで済みましたか": 0.6074 });
  assert.deepEqual(J.BAND, [0.2, 0.8]);
  assert.equal(J.TIMEOUT_MS, 8000);
  //   The marks of the sure stages / 確かな段の印
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = NO;
  prompt("進捗は？", "T-pj-r");
  assert.deepEqual(mark("T-pj-r"), { asked: true, by: "rule", prompt: K("進捗は？") });
  prompt("終わりましたか？", "T-pj-c1");
  assert.deepEqual(mark("T-pj-c1"), { asked: true, by: "clf", prompt: K("終わりましたか？") });
  prompt("この関数の意味を説明して", "T-pj-c0");
  assert.deepEqual(mark("T-pj-c0"), { asked: false, by: "clf", prompt: K("この関数の意味を説明して") });
  //   Every row has the word gate's answer beside it / どの行にも語の門の答えを並べる
  assert.deepEqual([rows("T-pj-r")[0].rule, rows("T-pj-r")[0].word, rows("T-pj-c1")[0].rule, rows("T-pj-c1")[0].word, rows("T-pj-c0")[0].rule],
    ["rule_yes", true, "clf_yes", false, "clf_no"]);
});

test("**progress-judge: 答えが yes で語が当たっていないときだけ、progress-note の一言を差し込む（帯の中は「もし」を付ける）**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = "none";
  assert.equal(prompt("進捗は？", "T-pj-n1"), "", "the words caught it: progress-note puts it in / 語が当たった");
  assert.ok(prompt("終わりましたか？", "T-pj-n2").includes("report-manners"), "yes without a word / 語の無い yes");
  assert.equal(prompt("この関数の意味を説明して", "T-pj-n3"), "");
});

test("**progress-judge: 帯の中は Haiku の答えで決め、同じ文は控えから同じ答えにする**", () => {
  const job = (sid: string, text: string, until = Date.now() + 8000) => {
    const j = { d: base(sid), text, p: J.prob(text), word: false, job: "J-" + sid, until, prompt: K(text) };
    M.state().write(J.FOLDER, M.turnKey(base(sid)), JSON.stringify({ pending: true, until, fallback: j.p >= 0.5, by: "haiku", job: j.job, prompt: j.prompt }));
    return j;
  };
  assert.equal(J.answer(job("T-pj-h1", "今どうなっていますか"), YES), "haiku_yes");
  assert.deepEqual(mark("T-pj-h1"), { asked: true, by: "haiku", job: "J-T-pj-h1", prompt: K("今どうなっていますか") });
  //   The same text again: the cache answers, no call / 同じ文: 控えが答え、呼ばない
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = "none";
  prompt("今どうなっていますか", "T-pj-h2");
  assert.deepEqual(mark("T-pj-h2"), { asked: true, by: "haiku_cache", prompt: K("今どうなっていますか") });
  //   A late answer does not overwrite another turn's mark / 遅い答えは別のターンの印を書き換えない
  const late = job("T-pj-h3", "テストはどこまで済みましたか");
  M.state().write(J.FOLDER, M.turnKey(base("T-pj-h3")), JSON.stringify({ asked: false, by: "rule", prompt: K("別の発言") }));
  J.answer(late, NO);
  assert.deepEqual(mark("T-pj-h3"), { asked: false, by: "rule", prompt: K("別の発言") });
});

test("**progress-judge: Haiku が 8 秒（試験では縮めた期限）で答えなければ、分類器の 0.5 で決める**", () => {
  const job = (sid: string, text: string, until: number) => {
    const j = { d: base(sid), text, p: J.prob(text), word: false, job: "J-" + sid, until, prompt: K(text) };
    M.state().write(J.FOLDER, M.turnKey(base(sid)), JSON.stringify({ pending: true, until, fallback: j.p >= 0.5, by: "haiku", job: j.job, prompt: j.prompt }));
    return j;
  };
  //   0.607 → yes, 0.409 → no / 0.607 は yes、0.409 は no
  assert.equal(J.answer(job("T-pj-t1", "テストはどこまで済みましたか", Date.now() + 500), SLOW), "haiku_timeout");
  assert.deepEqual(mark("T-pj-t1"), { asked: true, by: "haiku_timeout", job: "J-T-pj-t1", prompt: K("テストはどこまで済みましたか") });
  assert.equal(J.answer(job("T-pj-t2", "今どうなっていますか", Date.now() + 500), SLOW), "haiku_timeout");
  assert.deepEqual(mark("T-pj-t2"), { asked: false, by: "haiku_timeout", job: "J-T-pj-t2", prompt: K("今どうなっていますか") });
  //   Already past its time: no call / 期限を過ぎていれば呼ばない
  assert.equal(J.answer(job("T-pj-t3", "今どうなっていますか", Date.now() - 1), YES), "haiku_timeout");
  assert.equal(mark("T-pj-t3")?.asked, false);
});

test("**progress-judge: claude の命令が無ければ帯の中でも印を書かず（語の門で決まる）、自分の Haiku の呼び出しの発言は判定しない**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = "none";
  prompt("まだかかりそう？", "T-pj-x1");
  assert.equal(mark("T-pj-x1"), null);
  assert.equal(rows("T-pj-x1")[0].rule, "no_claude");
  process.env.VICARA_PROGRESS_JUDGE_CHILD = "1";
  try { prompt("進捗は？", "T-pj-x2"); } finally { delete process.env.VICARA_PROGRESS_JUDGE_CHILD; }
  assert.equal(mark("T-pj-x2"), null);
  assert.equal(rows("T-pj-x2")[0].rule, "child");
});

test("**progress-judge → progress-guard: 帯の中の文は裏で Haiku に聞き、Stop の progress-guard がその答えを待って使う（語の無い問いを止める・語だけの文を通す）**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = YES;
  const both = (text: string, sid: string) => { call(wordNote, { ...base(sid), hook_event_name: "UserPromptSubmit", prompt: text }); prompt(text, sid); };
  both("残りはどれくらいですか", "T-pj-e1");
  assert.deepEqual([mark("T-pj-e1")?.pending, mark("T-pj-e1")?.prompt], [true, K("残りはどれくらいですか")]);
  const out = call(guard, { ...base("T-pj-e1"), hook_event_name: "Stop", last_assistant_message: "承知しました。" });
  assert.equal(JSON.parse(out).decision, "block", out);
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = NO;
  both("進捗の門の仕組みを教えて", "T-pj-e2");
  assert.equal(call(guard, { ...base("T-pj-e2"), hook_event_name: "Stop", last_assistant_message: "承知しました。" }), "");
  const g = readFileSync(LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.hook === "progress-guard" && x.session === "T-pj-e2").pop();
  assert.deepEqual([g.rule, g.judge_by, g.word_asked], ["not_asked", "haiku", true]);
  //   A judge mark without the fingerprint (the old form) is dropped and the words decide / 指紋の無い印（古い形）は捨てられ、語で決まる
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = "none";
  both("進捗の門の仕組みを教えて", "T-pj-e3");
  const old = { ...mark("T-pj-e3") }; delete old.prompt;
  M.state().write(J.FOLDER, M.turnKey(base("T-pj-e3")), JSON.stringify(old));
  call(guard, { ...base("T-pj-e3"), hook_event_name: "Stop", last_assistant_message: "承知しました。" });
  const g3 = readFileSync(LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.hook === "progress-guard" && x.session === "T-pj-e3").pop();
  assert.equal(g3.judge_by, "word");
});

test("**progress-judge: 裏の Haiku を起こせなければ、印は分類器の 0.5 で決まった haiku_failed（発言の指紋つき）になる**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = YES;
  const keep = J.io.startChild;
  J.io.startChild = () => false;
  try { prompt("どこまでできた？", "T-pj-f1"); } finally { J.io.startChild = keep; }
  //   0.718 → yes (a text no other test asks, so no cache) / 0.718 は yes（ほかの試験が聞かない文なので控えに無い）
  assert.deepEqual(mark("T-pj-f1"), { asked: true, by: "haiku_failed", prompt: K("どこまでできた？") });
});

test("**progress-judge: 確かめの途中で落ちたら、何も刷らず印も残さず、crash の judge_failed を記録に書く（会話は止めない）**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = YES;
  const keep = J.io.startChild;
  J.io.startChild = () => { throw new Error("boom"); };
  let out = "";
  try { out = prompt("どこまでできた？", "T-pj-crash"); } finally { J.io.startChild = keep; }
  assert.equal(out, "");
  assert.equal(mark("T-pj-crash"), null);
  const r = rows("T-pj-crash").at(-1);
  assert.equal(r?.decision, "crash");
  assert.equal(r?.rule, "judge_failed");
});

test("**progress-judge: 公開する重みの語彙に、メールの @・道の /・「字.字」の名・www・http の断片が無い**", () => {
  const vocab = (JSON.parse(readFileSync(join(HOOKS, "..", "data", "progress-judge", "model.json"), "utf-8")) as { vocab: string[] }).vocab;
  assert.ok(vocab.length > 1000, String(vocab.length));
  const bad = vocab.filter((v) => /[@/]|[^.\s]\.[^.\s]|www|http/i.test(v));
  assert.deepEqual(bad, []);
});

test("**progress-judge: Haiku を待つ間の印の控えの答え（fallback）は、確率が 0.5 以上なら「聞いている」、未満なら「聞いていない」**", () => {
  process.env.VICARA_PROGRESS_JUDGE_CLAUDE = YES;
  const keep = J.io.startChild;
  J.io.startChild = () => true;   // the child never answers, so the waiting mark stays / 子は答えないので、待つ印のまま残る
  try {
    //   0.578 and 0.346: texts no other test asks, so no cache / 0.578 と 0.346。ほかの試験が聞かない文なので控えに無い
    prompt("あとどれくらいかかる？", "T-pj-w1");
    prompt("残りの仕事はどれですか", "T-pj-w2");
  } finally { J.io.startChild = keep; }
  assert.deepEqual(["T-pj-w1", "T-pj-w2"].map((s) => [mark(s)?.pending, mark(s)?.fallback]), [[true, true], [true, false]]);
});
