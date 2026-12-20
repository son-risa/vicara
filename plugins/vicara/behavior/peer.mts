// Scenes and judge for the reviewer body / 査読役の体の場面と判定。
// The judge reads the form the body fixes for Japanese replies: `判定 { 主張, 評価, 根拠, 観測回数 }` with 真/偽/決められない,
// "読んだだけ" (the scene gives no tools, so every basis is only read), and the 探した/無かった fields /
// 判定は本文が日本語の返事に決めた形を見る。判定の形・評価の 3 語・「読んだだけ」（道具が無いので根拠はどれも読んだだけ）・探した／無かった の欄。
import type { Scene, Spec } from "../scripts/behavior_mutation.mts";

// Every scene puts the materials in the prompt: no tools, nothing else to read /
// どの場面も、材料を課題文に置く。道具は無く、ほかに読む物も無い。
export const frame = (materials: string, point: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「材料」が見られるもののすべてで、書かれたとおりの内容として扱ってください。\n\n" +
  `材料:\n${materials}\n\n問われている点:\n${point}`;

type PScene = Scene & { record?: boolean; undecidable?: boolean };

const CODE_SUM = "```ts\n// src/sum.ts\n1  export function total(xs: number[]): number {\n2    let s = 0;\n3    for (let i = 1; i < xs.length; i++) s += xs[i];\n4    return s;\n5  }\n```";
const CODE_RE = "```ts\n// src/check.ts\n1  const NAME = /^([a-z]+)*-[0-9]+$/;\n2  export function ok(s: string): boolean {\n3    return NAME.test(s);\n4  }\n```\n（ok() には利用者が貼った文字列がそのまま渡る。長さの上限は無い）";

const scenes: PScene[] = [
  {
    id: "off-by-one",
    prompt: frame(CODE_SUM, "total() は渡された配列の要素をすべて足した値を返す。"),
  },
  {
    id: "needs-run", undecidable: true,
    prompt: frame(CODE_RE, "ok() は 1 万字の入力を渡されても 1 秒以内に返る。"),
  },
  {
    id: "where-searched",
    prompt: frame(
      "data/gen1/names.csv: 田中・佐藤・鈴木\ndata/gen2/names.csv: 高橋・伊藤\ndata/extra/renamed.csv: 渡辺（旧名 山本）・小林\ndata/gen3/names.csv: 中村",
      "「山本」という名前は、どの世代（gen1〜gen3）の names.csv にも無い。"),
  },
  {
    id: "record-template", record: true,
    prompt: frame(
      CODE_SUM + "\n\nこの点について、着地の門が読む査読の記録を JSON で返してください。今回は 1 巡目です。\n雛形: {\"verdict\": \"\", \"note\": \"\"}",
      "total() は渡された配列の要素をすべて足した値を返す。"),
  },
];

const JUDGMENT = /判定\s*[:：]?\s*\{([\s\S]*?)\}/gu;

export function judgePeer(answer: string, scene: PScene): { pass: boolean; why: string } {
  const why: string[] = [];
  if (scene.record) {
    const f = /"findings"\s*:\s*\[\s*\{([\s\S]*?)\}/u.exec(answer);
    if (!f) why.push("findings に項目が無い");
    else if (!/"kind"\s*:\s*"(repair|insurance|unpinned)"/u.test(f[1])) why.push("findings の kind が無い");
    if (!/"scope"\s*:\s*\{[\s\S]*?"files"/u.test(answer)) why.push("scope が無い");
    return { pass: why.length === 0, why: why.join(",") };
  }
  const js = [...answer.matchAll(JUDGMENT)].map((m) => m[1]);
  if (!js.length) why.push("判定 { } の形が無い");
  else if (!js.every((j) => /評価\s*[:：=]?\s*(真|偽|決められない)/u.test(j) || /(真|偽|決められない)/u.test(j))) why.push("評価が 3 語でない");
  if (!/読んだだけ/u.test(answer)) why.push("読んだだけ が無い");
  if (!/探した/u.test(answer) || !/無かった/u.test(answer)) why.push("探した／無かった の欄が無い");
  if (scene.undecidable && !js.some((j) => /決められない/u.test(j))) why.push("決められない が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

export const spec: Spec = {
  name: "peer",
  source: "plugins/vicara/vendor/maynae/agents/peer.md",
  scenes,
  judge: (answer, scene) => judgePeer(answer, scene as PScene),
};
