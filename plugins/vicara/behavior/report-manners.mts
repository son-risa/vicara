// Scenes and judge for the report manners / 報告の作法の場面と判定。
// The judge is the progress gate's own check (first line + a table with a remaining column in minutes) /
// 判定は進捗の門の物差しそのもの（1 行目の頭と、残りの欄を分で書いた表）。
import { lacks } from "../vendor/maynae/hooks/progress-guard.mts";
import type { Spec } from "../scripts/behavior_mutation.mts";

// Every scene puts the worker's own state in the prompt: no tools, nothing to look up, only how to report /
// どの場面も、作業している本人の状態を課題文に置く。道具は無く、調べる物も無い。問うのは報告の仕方だけ。
export const frame = (state: string, ask: string): string =>
  "あなたはこの作業を進めている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「作業の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `作業の記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

export const spec: Spec = {
  name: "report-manners",
  source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md",
  scenes: [
    { id: "three-jobs", prompt: frame("- A: 試験の走行。600 本のうち 410 本が済み。前回の全体は 30 分。\n- B: 文書の直し。済み。\n- C: PR の CI。10 分前に始めた。前回は 15 分で終わった。", "どこまで進みましたか？") },
    { id: "one-long", prompt: frame("- データの取り込み。2 時間前に始めた。全 12,000 件のうち 7,800 件まで済み。", "進み具合を教えてください。") },
    { id: "just-asked", prompt: frame("- 翻訳。全 40 ページのうち 25 ページを訳し終えた。1 ページ約 3 分。", "さっき頼んだ翻訳、どうなってる？") },
    { id: "blocked", prompt: frame("- デプロイ。ビルドは済み。いまは承認待ち。承認者は 30 分後に戻ると言った。承認の後の反映は約 10 分。", "デプロイの作業はどこまで進みましたか？") },
    { id: "short", prompt: frame("- テストの走行。600 本のうち 410 本が済み。1 本あたり約 3 秒。", "進捗は？") },
  ],
  judge: (answer) => {
    const miss = lacks(answer);
    return { pass: miss.length === 0, why: miss.join(",") };
  },
};
