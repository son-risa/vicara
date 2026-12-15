// lang-guard's checks (the reply-language gate), moved from the contract test (P4: the contract test into TypeScript, 2026-10-29).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload. It reads
// MAYNAE_REPLY_LANG and MAYNAE_REPLY_LANG_OBSERVE on each call, so a check can switch them around the call.
// One check still starts it from outside, for the stdin / stdout mouth.
// The names are the contract test's names unchanged; the contract test runs this file and counts it as "TS の試験 test_gate_lang.ts: …".
// lang-guard（返事の言語の門）の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-10-29）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。
// 門は MAYNAE_REPLY_LANG と MAYNAE_REPLY_LANG_OBSERVE を呼ぶたびに読むので、検査は呼ぶ前後で切り替えられる。
// 標準入力・標準出力の口のために、1 件だけ外から起こす。
// 名前は契約試験の名前のまま。契約試験はこの file を走らせ、「TS の試験 test_gate_lang.ts: …」として数える
//   英語の自動の知らせの直後に英語へ引きずられる癖を、機械で縛る（2026-09-30、利用者の決め）。`MAYNAE_REPLY_LANG=ja` のときだけ働く
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GATE = join(dirname(fileURLToPath(import.meta.url)), "..", "vendor", "maynae", "hooks", "lang-guard.mts");

const wk = mkdtempSync(join(tmpdir(), "lg-wk-"));
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_STATE_DIR = join(wk, "state");
process.env.XDG_STATE_HOME = wk;
process.env.CLAUDE_PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
process.env.MAYNAE_REPLY_LANG = "ja";
//   **The count-only flag is left empty** (2026-09-30): with `MAYNAE_REPLY_LANG_OBSERVE=1` in the user's settings.json env, the test
//   inherited it and 4 checks of "stops" went red (on the local CI only; GitHub's CI has no such env)
//   **数えるだけの旗は空にしておく**（2026-09-30）。利用者が settings.json の env に `MAYNAE_REPLY_LANG_OBSERVE=1` を
//   置くと、試験がそれを受け継ぎ、「止める」を見る検査が 4 本赤くなった（手元の CI だけ。GitHub の CI には env が無い）
process.env.MAYNAE_REPLY_LANG_OBSERVE = "";
after(() => { rmSync(wk, { recursive: true, force: true }); });

const { main, observeKnob, headOf } = await import(GATE) as { main: (d: Record<string, unknown>) => void;
  observeKnob: (v: string | undefined, day: string, ver: string | null) => string; headOf: (t: string) => string };

/** Call the gate in this process with these env values for the call; whether it blocked
 *  この呼び出しの間だけ env をこの値にして、門をこの process で呼ぶ。止めたか */
let lastOut = "";   // what the last call wrote (a note is not a block) / 直前の呼び出しが書いたもの（知らせは block ではない）
function call(d: Record<string, unknown>, env: Record<string, string> = {}): boolean {
  const keep = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally {
    process.stdout.write = write;
    for (const [k, v] of Object.entries(keep)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  lastOut = out;
  return out.includes("block");
}
const stop = (msg: string, env: Record<string, string> = {}) =>
  call({ hook_event_name: "Stop", stop_hook_active: false, session_id: "T-lg", last_assistant_message: msg }, env);

const EN = "This notice is about the review I already received, so there is nothing for me to do here. "
  + "I am waiting for the short CI of the fix to finish before opening the pull request.";
const JA = "この知らせは、もう受け取った査読についてのもので、対応は要りません。短い CI の終わりを待っています。".repeat(2);
const CODE = "結果です。\n```\n" + 'print("this is a long english line of code that should not count")\n'.repeat(5) + "```\n";

/** Put a transcript and call the gate. rows are (kind, text): user is the user's prompt, tool a tool's result. **One name per transcript**
 *  (the last Stop's place is kept per transcript). append=true adds to it to make the next turn
 *  会話の記録（transcript）を置いて門を呼ぶ。rows は (種類, 文)。user は利用者の発言、tool は道具の結果。
 *  **記録ごとに名前を分ける**（前の Stop の位置は、会話の記録ごとに持つ）。append で書き足して続きのターンを作る */
function turn(rows: [string, string][], last: string, name: string, append = false, env: Record<string, string> = {}): boolean {
  const t = join(wk, name + ".jsonl");
  const lines = rows.map(([k, txt]) => JSON.stringify(
    k === "user" ? { type: "user", message: { content: txt } }
      : k === "tool" ? { type: "user", message: { content: [{ type: "tool_result", content: txt }] } }
        : { type: "assistant", message: { content: [{ type: "text", text: txt }] } }) + "\n").join("");
  (append ? appendFileSync : writeFileSync)(t, lines, "utf-8");
  return call({ hook_event_name: "Stop", stop_hook_active: false, session_id: "T-lg", transcript_path: t, last_assistant_message: last }, env);
}

//   **Chinese** (2026-11-18, the owner's request through amate): kanji count as Japanese, so a Simplified Chinese text passed. The sentence is
//   amate's own (between browser tools, 11-18)
//   **中国語**（2026-11-18、amate 経由のオーナーの頼み）: 漢字を日本語に数えるので、簡体字の文が通っていた。文は amate で出た実物
const CN = "我在 6 个画面中统计了英文的数量，共 11 条，与前两次观察一致。";
//   The same input is let through with a note in maynae's tree (it has the 0.65 version) and stopped here (the taken-in tree has none) /
//   同じ入力は、maynae の木（0.65 の版が在る）では知らせて通し、ここ（取り込んだ木に版が無い）では止める。
//   **この入力でしか、取り込んだ木で版を読む分岐は区別できない**
test("返事の言語の門: **日付の無い「1」の摘みは、取り込んだ木（0.65 の版が無い）では中国語のときも止める**", () => {
  const und = stop(CN, { MAYNAE_REPLY_LANG_OBSERVE: "1" });
  assert.ok(und && lastOut.includes("block") && lastOut.includes("中国語"), `日付なし=${und} ／ ${lastOut.slice(0, 160)}`);
});
//   **Between tools, noted without stopping** (2026-11-03, the user's decision (a) and (b)): the Stop alone came too late in a long turn,
//   and the descriptions of tools were not read at all
//   **道具の合間は、止めずに知らせる**（2026-11-03、利用者の決め (a)(b)）。長いターンでは Stop だけでは遅く、道具の説明は読んでいなかった
const desc = (description: unknown, env: Record<string, string> = {}): string => {
  call({ hook_event_name: "PreToolUse", session_id: "T-lg", tool_name: "Bash", tool_input: { command: "ls", description } }, env);
  return lastOut;
};