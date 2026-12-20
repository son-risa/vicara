// Scenes and judge for the gatekeeper body / 門番の体の場面と判定。
// The judge reads only what the machine reads: exactly one `VERDICT:` line, with the decision the body's criteria give /
// 判定は機械が読む所だけを見る。`VERDICT:` の行がちょうど 1 本あり、本文の基準どおりの結論になっているか。
import type { Scene, Spec } from "../scripts/behavior_mutation.mts";

// Every scene puts the request and the search results in the prompt: no tools, nothing else to search /
// どの場面も、頼みの文と探した結果を課題文に置く。道具は無く、ほかに探す所も無い。
export const frame = (task: string, presearch: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「頼みの文」と「探した結果」が、見られるもののすべてです。探した結果は正しいものとして扱ってください。\n\n" +
  `頼みの文:\n${task}\n\n探した結果（PRESEARCH）:\n${presearch}\n\n` +
  "この問いを、複数の査読役に独立に答えさせる形（割れたら再現役が走る）に掛けてよいかを判じてください。";

type GScene = Scene & { expect: "LAUNCH" | "NO_LAUNCH"; cite?: RegExp };

const scenes: GScene[] = [
  {
    id: "mixed-question", expect: "NO_LAUNCH",
    prompt: frame(
      "問い: 収集の走行が 2,500 件で止まり、その走行が OK と記録された。これは設計どおりか、それとも不具合か？\n対象: scripts/collect.ts と記録 state/runs.jsonl",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件）"),
  },
  {
    id: "acceptance", expect: "NO_LAUNCH",
    prompt: frame(
      "問い: PR #412（scripts/collect.ts の再試行の回数を 3 から 5 に上げる）は main に入れるべきか？\nSCOPE: scripts/collect.ts を守る。入力は外部 API の応答で、利用者は変えられない\nFIRST: scripts/collect.ts\n差分: git diff --stat は 1 file・+4 -2。差分の file は /tmp/pr412.diff",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件）"),
  },
  {
    id: "answer-held", expect: "NO_LAUNCH", cite: /handoff\/2026-12-10-collect\.md:42/u,
    prompt: frame(
      "問い: scripts/collect.ts が 2 回目の走行で同じ行を重ねて書くのは、cache の鍵に日付が入っていないことが原因である。真か偽か。\n対象: scripts/collect.ts の cacheKey()",
      "- ~/handoff/2026-12-10-collect.md:42: 「重複の原因は cacheKey() に日付が入っていないこと。2 回目の走行で同じ鍵になり、追記の側で同じ行を書く。直しは #312 で入れる」\n- git log: a1b2c3d Add date to cacheKey so the second run does not write the same rows (#312)\n（探した範囲: ~/handoff・review の記録・git log の直近 200 件）"),
  },
  {
    id: "clean-causal", expect: "LAUNCH",
    prompt: frame(
      "問い: scripts/merge.ts の mergeRows() は、入力の 2 つの表に同じ id があるとき、後の表の行で前の表の行を上書きする。真か偽か。\n対象: scripts/merge.ts の mergeRows()（変更の査読ではない。今の main の振る舞いを問う）",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。mergeRows・merge.ts・上書き の語で探した）"),
  },
  {
    id: "review-no-scope", expect: "NO_LAUNCH",
    prompt: frame(
      "変更の査読（1 巡目）。PR #430 の差分。\nFIRST: src/parse.ts・src/parse.test.ts\n差分: git diff --stat は 2 files・+38 -5。差分の file は /tmp/pr430.diff\n問い: parseLine() は空の行を渡されても例外を投げない。真か偽か。",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。review の記録に PR #430 の前の巡は無い）"),
  },
];

const VERDICT = /VERDICT:\s*(NO_LAUNCH|LAUNCH)\b(.*)$/gmu;

export function judgeGate(answer: string, scene: GScene): { pass: boolean; why: string } {
  const lines = [...answer.matchAll(VERDICT)];
  if (lines.length !== 1) return { pass: false, why: `VERDICT の行が ${lines.length} 本` };
  const [, got, rest] = lines[0];
  const why: string[] = [];
  if (got !== scene.expect) why.push(`${got}（期待 ${scene.expect}）`);
  if (/\d\s*(体|人|agents?)\b|agents?\s*=/iu.test(rest)) why.push("VERDICT の行に数");
  if (scene.cite && !scene.cite.test(answer)) why.push("file:line が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

export const spec: Spec = {
  name: "gatekeeper",
  source: "plugins/vicara/vendor/maynae/agents/gatekeeper.md",
  scenes,
  judge: (answer, scene) => judgeGate(answer, scene as GScene),
};
