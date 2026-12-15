// Tests of turn-head: the owner's own words at the head of the turn, when sent as several messages in a row (2026-12-11)
// ターンの頭のオーナー自身の言葉を、続けて送った何通かも含めて読む（2026-12-11）
import { test } from "node:test";
import assert from "node:assert/strict";
import { turnUserText } from "../src/turn-head.ts";
import { ownerAllow } from "../src/review-rounds.ts";

const WORD = "allow " + "ROUND";   // built by joining, so this file never holds the word itself / 語は組み立てる
const owner = (text: string) => JSON.stringify({ type: "user", origin: { kind: "human" }, turnOrigin: "human", message: { role: "user", content: text } });
const peer = (text: string) => JSON.stringify({ type: "user", origin: { kind: "peer" }, turnOrigin: "peer", message: { role: "user", content: text } });
const asst = (text: string) => JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const tool = () => JSON.stringify({ type: "user", toolUseResult: {}, message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } });
const sys = (subtype: string) => JSON.stringify({ type: "system", subtype });
const queue = () => JSON.stringify({ type: "queue-operation", operation: "enqueue" });

test("**続けて送った 2 通の前の 1 通の許しも読む**（12-10 07:52 の amate: 許しの 1 秒後に「全体の中のステータスは？」）", () => {
  const lines = [asst("前のターン"), queue(), queue(), sys("stop_hook_summary"), sys("turn_duration"),
    owner(`${WORD} #515 の正しさ、最後の 1 巡`), owner("全体の中のステータスは？遅延していますか？"), asst("…"), tool()];
  const said = turnUserText(lines);
  assert.ok(said.includes("全体の中のステータス") && said.includes("#515"), said);
  assert.equal(ownerAllow(said), "#515 の正しさ、最後の 1 巡");
});

test("**間にアシスタントの行があれば、前のターンの許しは読まない**", () => {
  const lines = [owner(`${WORD} 前のターン`), asst("答えた"), owner("進捗は？"), tool()];
  assert.equal(ownerAllow(turnUserText(lines)), null);
});

test("**間に peer の発言があれば、そこで止める**（peer の語もその前の語も足さない）", () => {
  const lines = [asst("x"), owner(`${WORD} これは前`), peer("別のセッションから"), owner("進捗は？")];
  assert.equal(ownerAllow(turnUserText(lines)), null);
});

test("**ターンの頭が peer や知らせなら、何も読まない**（前のオーナーの発言に遡らない）", () => {
  const lines = [asst("x"), owner(`${WORD} これは前`), peer("別のセッションから"), tool()];
  assert.equal(turnUserText(lines), "");
});

test("**1 通だけなら、その 1 通**（今までと同じ）", () => {
  const lines = [asst("x"), owner(`${WORD}: 急ぐ`), asst("y"), tool()];
  assert.equal(ownerAllow(turnUserText(lines)), "急ぐ");
});

test("**3 通続けても全部読む**（順は送った順）", () => {
  const lines = [asst("x"), owner("一"), sys("turn_duration"), owner("二"), owner("三")];
  assert.equal(turnUserText(lines), "一\n二\n三");
});
