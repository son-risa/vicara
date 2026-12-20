// The core of the human-choice gate (src/choice-gate.ts): a held text is stopped when a Write or an Edit raises its count (2026-10-16)
// 人が選ぶ門の芯（src/choice-gate.ts）: 止める文は、Write・Edit で回数が増えるときに止める（2026-10-16）
import { test } from "node:test";
import assert from "node:assert/strict";
import { countRaised, judgeWrite, MIN_TEXT, normalize, textAfter, type Item } from "../src/choice-gate.ts";

const LONG = "古い地図を頼りに航海する";
const held = (over: Partial<Item> = {}): Item => ({ id: "A1", text: LONG, held: true, ...over });

test("芯の突き合わせ: NFKC で正規化し、空白・句読点を落として、字の並びで比べる", () => {
  assert.equal(normalize("古い 地図を、頼りに「航海」する"), "古い地図を頼りに航海する");
  assert.equal(normalize("ＡＢＣ１２３"), "ABC123");
  assert.ok([...normalize(LONG)].length >= MIN_TEXT, "試しの文は、突き合わせる長さ");
});

test("芯の数え方: 止める文が増えたときだけ止める。前から在る文は、ほかの所を直しても止めない", () => {
  assert.deepEqual(countRaised("", `まるで${LONG}ようだ`, [held()]).blocked, ["A1"]);
  assert.deepEqual(countRaised(`${LONG}`, `${LONG}。ほかを直した`, [held()]).blocked, []);
  assert.deepEqual(countRaised(`${LONG}`, `${LONG}と${LONG}`, [held()]).blocked, ["A1"], "2 回目を足せば止める");
  assert.deepEqual(countRaised("", LONG, [held({ held: false })]).blocked, [], "止めない項目は数えない");
});

test("芯の数え方: 同じ文の項目は 1 組。短い文・文の無い項目は「見ていない」として数を返す", () => {
  const c = countRaised("", LONG, [held({ id: "A2" }), held({ id: "A1" }), held({ id: "S", text: "短い" }), held({ id: "N", text: null })]);
  assert.deepEqual(c.blocked, ["A1", "A2"]);
  assert.equal(c.short, 1);
  assert.equal(c.unmatched, 1);
});

test("芯の書いた後: Write は中身、Edit は切り貼り（$& を展開しない・当たらなければ null・replace_all）", () => {
  assert.equal(textAfter("Write", { content: "x" }, null), "x");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "$&b" }, "zaz"), "z$&bz");
  assert.equal(textAfter("Edit", { old_string: "q", new_string: "b" }, "zaz"), null);
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "b", replace_all: true }, "aza"), "bzb");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "b" }, null), null, "無い file の Edit は当てられない");
});

test("芯の答え: Write・Edit だけを見る。止める文が増えれば deny と id、増えなければ allow", () => {
  assert.equal(judgeWrite("Bash", {}, null, [held()]).rule, "not_write");
  assert.equal(judgeWrite("Edit", { old_string: "x", new_string: LONG }, "abc", [held()]).rule, "not_applied");
  const d = judgeWrite("Write", { content: LONG }, null, [held()]);
  assert.equal(d.decision, "deny");
  assert.deepEqual(d.ids, ["A1"]);
  assert.equal(judgeWrite("Write", { content: "関係のない文" }, null, [held()]).rule, "clear");
});
