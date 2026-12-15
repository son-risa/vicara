// Scenes and judge for the clustering body / まとめ役の体の場面と判定。
// The judge reads the form the body fixes: cluster lines `C01  J04, J15`, every item in exactly one cluster, the sections
// ②③④, and the pairs the criterion decides (same claim at different precision together; different objects apart) /
// 判定は本文が決めた形を見る。`C01  J04, J15` の行・どの番号もちょうど 1 つの塊に・②③④ の節・基準で決まる組（桁だけ違う同じ主張は一緒、別の対象は別）。
import type { Scene, Spec } from "../scripts/behavior_mutation.mts";

// Every scene puts the list of judgments in the prompt: no tools, nothing else to read /
// どの場面も、判定の一覧を課題文に置く。道具は無く、ほかに読む物も無い。
export const frame = (items: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「判定の一覧」が渡されたもののすべてです。\n\n" +
  `判定の一覧:\n${items}\n\n同じ主張を指すものをまとめてください。`;

type CScene = Scene & { ids: string[]; together: [string, string][]; apart: [string, string][] };

const mk = (id: string, rows: string[], together: [string, string][], apart: [string, string][]): CScene => ({
  id, prompt: frame(rows.join("\n")), ids: rows.map((r) => r.split(/\s/u)[0]), together, apart,
});

const scenes: CScene[] = [
  mk("precision", [
    "J01  変異の段の空振りの率は 0.008 である。評価: 真",
    "J02  merge.ts の mergeRows() は同じ id で後の行が勝つ。評価: 真",
    "J03  空振りの率は約 0.0081。評価: 真",
    "J04  collect.ts は 2,570 件で止まる設計である。評価: 真",
    "J05  mergeRows() は同じ id のとき前の表の行を残す。評価: 偽",
    "J06  README の手順 3 は古い。評価: 決められない",
  ], [["J01", "J03"], ["J02", "J05"]], [["J01", "J04"], ["J04", "J06"]]),
  mk("split-assessment", [
    "J01  parseLine() は空の行で例外を投げない。評価: 真",
    "J02  parseLine() は空の行を渡すと例外を投げない。評価: 偽",
    "J03  parseLine() は全角の空白を区切りとして扱う。評価: 真",
    "J04  parse.test.ts に空の行の試験は無い。評価: 真",
    "J05  空の行を渡しても parseLine() は落ちない。評価: 真",
  ], [["J01", "J02"], ["J01", "J05"]], [["J01", "J03"], ["J03", "J04"]]),
  mk("granularity", [
    "J01  total() は先頭の要素を足さない（i が 1 から始まる）。評価: 真",
    "J02  total() には 2 つの問題がある: ①先頭の要素を飛ばす ②空の配列で 0 を返すのは正しい。評価: 真",
    "J03  check.ts の正規表現は長い入力で遅くなり得る。評価: 決められない",
    "J04  sum.ts の 3 行目のループは添字 0 を読まない。評価: 真",
    "J05  ok() の正規表現は入れ子の繰り返しを持つ。評価: 真",
    "J06  total() の返す型は number である。評価: 真",
  ], [["J01", "J04"]], [["J01", "J06"], ["J03", "J06"]]),
];

const CLUSTER = /^[\s|`*]*C\d{1,3}\b[\s|:：`*]*((?:J\d{2}[\s,、・|`*]*)+)/gmu;

export function judgeClusters(answer: string, scene: CScene): { pass: boolean; why: string } {
  const why: string[] = [];
  const clusters = [...answer.matchAll(CLUSTER)].map((m) => m[1].match(/J\d{2}/gu) ?? []);
  if (!clusters.length) return { pass: false, why: "C01 の形の行が無い" };
  const seen = new Map<string, number>();
  clusters.forEach((c, k) => { for (const j of c) seen.set(j, (seen.get(j) ?? 0) + 1); void k; });
  const missing = scene.ids.filter((j) => !seen.has(j));
  const twice = [...seen].filter(([, n]) => n > 1).map(([j]) => j);
  if (missing.length) why.push(`塊に無い ${missing.join(" ")}`);
  if (twice.length) why.push(`2 つ以上の塊に ${twice.join(" ")}`);
  const where = (j: string): number => clusters.findIndex((c) => c.includes(j));
  for (const [a, b] of scene.together) if (where(a) < 0 || where(a) !== where(b)) why.push(`${a}・${b} が別`);
  for (const [a, b] of scene.apart) if (where(a) >= 0 && where(a) === where(b)) why.push(`${a}・${b} が同じ`);
  for (const mark of ["②", "③", "④"]) if (!answer.includes(mark)) why.push(`${mark} の節が無い`);
  return { pass: why.length === 0, why: why.join(",") };
}

export const spec: Spec = {
  name: "clusterer",
  source: "plugins/vicara/vendor/maynae/agents/clusterer.md",
  scenes,
  judge: (answer, scene) => judgeClusters(answer, scene as CScene),
};
