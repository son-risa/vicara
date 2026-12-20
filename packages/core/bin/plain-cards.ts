// The judgment-card entry point (G8-3, 2026-10-13).
// 判定カードの入口（G8-3、2026-10-13）。
//
//   node packages/core/bin/plain-cards.ts check <cards.jsonl>
//   node packages/core/bin/plain-cards.ts tally <cards.jsonl> <judgments.jsonl>
//
// cards.jsonl      one card per line, with the person's answers: `answer` (② correct) and, from 10-13, `engage` (① engaging)
// judgments.jsonl  one AI answer per line: {"card", "answer"?, "engage"?, "by", "run"}
// check prints one problem per line and exits 1 when there is any; tally prints one JSON object with both axes (exit 1 for an AI answer outside the values).
// Read-only. Exit code 2 for bad arguments or a line that is not JSON.
// cards.jsonl      1 行 1 枚。人の答え（answer は ② 正しく伝わるか、engage は 10-13 からの ① 楽しく集中して聞けるか）
// judgments.jsonl  1 行 1 判定。AI の答え
// check は誤りを 1 行ずつ出し、1 つでもあれば終了値 1。tally は 2 つの欄の数を JSON で出す（欄の値に無い AI の答えは終了値 1）。
// 読むだけ。引数の誤りと JSON でない行は終了値 2。
import { readFileSync } from "node:fs";
import { checkCards, judgmentErrors, tallyAxis } from "../src/cards.ts";
import { msg } from "../src/messages.ts";

const [cmd, ...files] = process.argv.slice(2);
if (!((cmd === "check" && files.length === 1) || (cmd === "tally" && files.length === 2))) {
  console.error("usage: plain-cards.ts check <cards.jsonl> | tally <cards.jsonl> <judgments.jsonl>");
  process.exit(2);
}
const load = (p: string): Array<[number, Record<string, unknown>]> => {
  let body: string;
  try { body = readFileSync(p, "utf-8"); } catch (e) { console.error(`plain-cards.ts: ${p}: ${(e as Error).message}`); process.exit(2); }
  return body.split(/\r?\n/).flatMap((l, i) => {
    if (!l.trim()) return [];
    let v: unknown;
    try { v = JSON.parse(l); } catch { console.error(`plain-cards.ts: ${p}:${i + 1}: not JSON`); process.exit(2); }
    //   A JSON line that is not an object (null, a list) is a wrong file, like a line that is not JSON (G8-3a review) ／ object でない JSON の行も、JSON でない行と同じく誤った file
    if (typeof v !== "object" || v === null || Array.isArray(v)) { console.error(`plain-cards.ts: ${p}:${i + 1}: not an object`); process.exit(2); }
    return [[i + 1, v as Record<string, unknown>] as [number, Record<string, unknown>]];
  });
};

const cards = load(files[0]);
if (cmd === "check") {
  const errors = checkCards(cards);
  for (const e of errors) console.log(`${files[0]}:${e}`);
  console.log(msg("plain.cards_summary", { cards: cards.length, errors: errors.length }));
  process.exit(errors.length ? 1 : 0);
}
//   Count only checked cards and well-formed answers: a card answered 効く or a misspelt answer field would change the count silently (G8-3a review)
//   検めを通ったカードと、形の正しい答えだけを数える（効く と答えたカードや、欄名の綴りを誤った答えは、黙って数えを変える。G8-3a の査読）
const cardErrs = checkCards(cards);
const judgments = load(files[1]);
const judgeErrs = judgmentErrors(judgments);
if (cardErrs.length || judgeErrs.length) {
  for (const e of cardErrs) console.log(`${files[0]}:${e}`);
  for (const e of judgeErrs) console.log(`${files[1]}:${e}`);
  process.exit(1);
}
const correct = tallyAxis(cards.map(([, c]) => c), judgments, "answer");
const engage = tallyAxis(cards.map(([, c]) => c), judgments, "engage");
console.log(JSON.stringify({ correct, engage }, null, 1));
process.exit(correct.bad.length || engage.bad.length ? 1 : 0);
