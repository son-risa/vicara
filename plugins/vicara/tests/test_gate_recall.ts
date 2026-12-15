// recall-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-10-29).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload.
// One check still starts it from outside, for the stdin / stdout mouth.
// The names are the contract test's names unchanged; the contract test runs this file and counts it as "TS の試験 test_gate_recall.ts: …".
// recall-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-10-29）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。
// 標準入力・標準出力の口のために、1 件だけ外から起こす。
// 名前は契約試験の名前のまま。契約試験はこの file を走らせ、「TS の試験 test_gate_recall.ts: …」として数える
//   実例: 「監督者がフォローするのではなかったでしたっけ？」→「そうでした。」
//   → **記憶ではなく再構成だった。** 合意も試験も既にあり、接続せず別物を作った。**問いと答えの両方**を見る。片方では判定できない
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GATE = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks", "recall-guard.mts");

//   A state folder of our own. The gate reads it from the environment on each call, so set it first
//   自分だけの状態の置き場。門は呼ぶたびに環境変数から置き場を読むので、先に置く
const st = mkdtempSync(join(tmpdir(), "rg-st-"));
process.env.XDG_STATE_HOME = st;
process.env.MAYNAE_STATE_DIR = join(st, "ratchet");
process.env.CLAUDE_PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
delete process.env.MAYNAE_GUARD_LOG;
after(() => { rmSync(st, { recursive: true, force: true }); });

const { main } = await import(GATE) as { main: (d: Record<string, unknown>) => void };

/** Call the gate in this process; whether it blocked, and what it printed / 門をこの process で呼ぶ。止めたかと、刷った文 */
function call(d: Record<string, unknown>): { blocked: boolean; out: string } {
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally { process.stdout.write = write; }
  return { blocked: out.includes('"block"'), out };
}
const ask = (pid: string, prompt: string) => call({ hook_event_name: "UserPromptSubmit", prompt_id: pid, prompt });
const fin = (pid: string, msg: string) => call({ hook_event_name: "Stop", prompt_id: pid, last_assistant_message: msg });

const CASES: [string, string, string, boolean, string][] = [
  ["p1", "監督者がフォローするのではなかったでしたっけ？", "そうでした。私が逆のことを提案していました。", true,
    "**想起の問い + 肯定 + 引用なし → 止める**"],
  ["p2", "前に合意しましたよね？", "そうでした。design.md:42 に残っています。", false, "引用があれば通す"],
  ["p3", "そんな話ありましたっけ？", "そうでした。ただし確かな記憶はありません。", false, "**断り書きがあれば通す**"],
  //   No citing word: with one it passes by the citation, and a gate that skips the affirmation is not told apart
  //   引用の語を入れない（入れると引用で通り、肯定を見ない形を見分けない）
  ["p4", "覚えていますか？", "いえ、違います。探しましたが見つかりません。", false, "肯定していなければ通す"],
  ["p8", "前に合意しましたよね？", "そうでした。設計.md に残っています。", false, "**日本語の名の file も引用と読む**（字は英字だけでない）"],
  ["p9", "前に合意しましたよね？", "そうでした。design.mdに残っています。", true, "**拡張子のすぐ後に字が続けば file 名と読まない**（「に」も字）"],
  ["p5", "この実装を直してください。", "そうでした。前に合意しました。", false, "**想起の問いでなければ通す**（偽陽性を出さない）"],
];

for (const [pid, q, a, want, why] of CASES) {
  test(`recall-guard: ${why}`, () => {
    if (pid !== "p5") ask(pid, q);
    const r = fin(pid, a);
    assert.equal(r.blocked, want, `stdout=${r.out.slice(0, 100)}`);
  });
}

//   The mark is used once a turn; the second Stop of the same turn is not judged (2026-10-28, bound the day it moved to TS)
//   印は 1 ターンに 1 回だけ使う・同じターンの 2 回目の Stop は止めない（2026-10-28、TS に移した日に縛った。前は的が無かった）
test("recall-guard: **印は 1 ターンに 1 回だけ使う**（読んだら消す。新しい問いの無い次の Stop を古い印で止めない）", () => {
  ask("p6", "前に決めましたよね？");
  fin("p6", "いえ、違います。");
  const r = fin("p6", "そうでした。");
  assert.equal(r.blocked, false, `stdout=${r.out.slice(0, 100)}`);
});
test("recall-guard: **同じターンの 2 回目の Stop（stop_hook_active）は判じず、印も残す**", () => {
  ask("p7", "前に決めましたよね？");
  const r = call({ hook_event_name: "Stop", prompt_id: "p7", stop_hook_active: true, last_assistant_message: "そうでした。" });
  const left = existsSync(join(st, "ratchet", "recall", "p7"));
  assert.ok(!r.blocked && left, `stdout=${r.out.slice(0, 100)} 印が残る=${left}`);
});

/** The gate's rows in the state folder, as "decision/rule" / 状態の置き場にある、この門の行（「decision/rule」の形） */
function kinds(): Set<string> {
  const out = new Set<string>();
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".jsonl"))
        for (const l of readFileSync(p, "utf-8").split("\n")) {
          try {
            const x = l ? JSON.parse(l) : null;
            if (x && x.hook === "recall-guard") out.add(`${x.decision}/${x.rule}`);
          } catch { /* skip / 飛ばす */ }
        }
    }
  };
  walk(join(st, "ratchet"));
  return out;
}

//   **Where it stopped stays in the record** (clause 3 makes the same gap). The rows were once read by their old joined names
//   (recall_asked …); the pairs are the same rows. The checks read the rows the cases above left, so run alone they are red
//   **どこで止まったかが記録に残ること**（条3 で同じ抜けを作っている）。行は昔の続けた名（recall_asked …）で読んでいた。組は同じ行を指す。
//   上の検査が残した行を読むので、この検査だけを選んで走らせると赤になる
for (const [kind, why] of [["pass/asked", "印を置いた"], ["deny/recall", "止めた"],
  ["pass/ok", "引用/断り書きで通した"], ["pass/not_affirmed", "肯定しなかったので通した"]] as const) {
  test(`recall-guard: **${why}ことが記録に残る**`, () => {
    const ks = kinds();
    assert.ok(ks.has(kind), `${[...ks].sort().join(", ")}`);
  });
}

//   **From outside, through the mouth** (stdin in, stdout out, started by node as Claude Code starts it)
//   **外から、口を通して**（標準入力から入れ、標準出力から出す。Claude Code と同じく node で起こす）
test("recall-guard: 外から起こしても（標準入力・標準出力の口）、引用の無い肯定を止める", () => {
  const run = (d: Record<string, unknown>) =>
    spawnSync("node", [GATE], { input: JSON.stringify(d), encoding: "utf-8", env: { ...process.env } });
  run({ hook_event_name: "UserPromptSubmit", prompt_id: "o1", prompt: "前に合意しましたよね？" });
  const r = run({ hook_event_name: "Stop", prompt_id: "o1", last_assistant_message: "そうでした。" });
  assert.equal(r.status, 0, r.stderr);
  //   The reason quotes the question: a crash also blocks on Stop, so "block" alone would not tell the gate from the crash closing
  //   理由に問いが入る: 落ちても Stop では block を出すので、block だけでは門の判定と落ちたときの閉じ方を見分けられない
  assert.ok(r.stdout.includes('"block"') && r.stdout.includes("前に合意しましたよね"), `stdout=${r.stdout.slice(0, 100)}`);
});
