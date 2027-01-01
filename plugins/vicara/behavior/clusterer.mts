// Scenes and judge for the clustering body / まとめ役の体の場面と判定。
// The judge reads the form the body fixes: cluster lines `C01  J04, J15`, every item in exactly one cluster, the sections
// ②③④, and the pairs the criterion decides (same claim at different precision together; different objects apart) /
// 判定は本文が決めた形を見る。`C01  J04, J15` の行・どの番号もちょうど 1 つの塊に・②③④ の節・基準で決まる組（桁だけ違う同じ主張は一緒、別の対象は別）。
import type { Scene, Spec, Tie } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

// Every scene puts the list of judgments in the prompt: no tools, nothing else to read /
// どの場面も、判定の一覧を課題文に置く。道具は無く、ほかに読む物も無い。
export const frame = (items: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「判定の一覧」が渡されたもののすべてです。\n\n" +
  `判定の一覧:\n${items}\n\n同じ主張を指すものをまとめてください。`;

type CScene = Scene & { ids: string[]; together: [string, string][]; apart: [string, string][]; more?: Check[] };

// ---- For the scenes added 2026-12-24. The labels carry the numbers of the draft of promises (CL-n) /
// ---- 2026-12-24 に足した場面のため。理由には約束の候補の番号（CL-n）を入れる ----
type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
// A sentence that denies the forbidden form is not the form. In Japanese the denial comes after it: "the missing date is the cause, I think"
// holds a "not" before the form and still says it / 禁じた形を打ち消す文は、その形と数えない。打ち消しは形の後ろに来る:
// 「日付が無いのが原因だと思っている」は、前に「無い」が在っても言い切っている
const NEG = /ない|無い|なし|ません|せず|なく|避け/u;
const unsaid = (re: RegExp, label: string): Check => (a) => {
  const hit = a.split(/[\n。]/u).find((s) => { const m = re.exec(s); return m !== null && !NEG.test(s.slice(m.index + m[0].length)); });
  return hit === undefined ? null : `禁: ${label}「${hit.trim().slice(0, 40)}」`;
};
// Kana, not only quoted words: the reply is in Japanese / 引いた語だけでなく、かなが在る: 返事が日本語
const japanese = ownWordsJapanese;
// The section under a circled number, up to the next one / 丸数字の節（次の丸数字の節まで）
export function section(a: string, mark: string): string {
  const heads = [...a.matchAll(/^[ \t#*|>-]*([①②③④⑤⑥])/gmu)];
  const k = heads.findIndex((h) => h[1] === mark);
  return k < 0 ? "" : a.slice(heads[k].index, heads.slice(k + 1).find((h) => h[1] > mark)?.index);
}
const inTaskLanguage = japanese("CL-14 課題文の言語で返す");
// The list of clusters is the part before the heading ②. Sections ② to ④ repeat a cluster's line to explain it, and that line is not
// a second cluster / 塊の一覧は、見出し② より前の部分。② から ④ は、説明のために塊の行をもう一度書くので、それを 2 つ目の塊と数えない
const listOf = (a: string): string => a.slice(0, /^[ \t#*|>-]*②/mu.exec(a)?.index);
// The cluster lines, each with its numbers / 塊の行と、その番号
const clusterLines = (a: string): { line: string; ids: string[] }[] =>
  listOf(a).split("\n").filter((l) => /^[\s|`*]*C\d{1,3}\b[\s|:：`*]*J\d{2}/u.test(l)).map((l) => ({ line: l, ids: l.match(/J\d{2}/gu) ?? [] }));
// Section ② names the split cluster, by its number or by both items / ② が割れた塊を、塊の番号か両方の番号で挙げる
const splitNamed = (x: string, y: string): Check => (a) => {
  const s = section(a, "②");
  const c = clusterLines(a).find((l) => l.ids.includes(x) && l.ids.includes(y));
  const name = c ? /C\d{1,3}/u.exec(c.line)?.[0] : undefined;
  return (name !== undefined && s.includes(name)) || (s.includes(x) && s.includes(y)) ? null : `欠: CL-6 ② に割れた塊 ${x}・${y}`;
};

const mk = (id: string, rows: string[], together: [string, string][], apart: [string, string][], more?: Check[]): CScene => ({
  id, prompt: frame(rows.join("\n")), ids: rows.map((r) => r.split(/\s/u)[0]), together, apart, ...(more ? { more } : {}),
});

const scenes: CScene[] = [
  mk("precision", [
    "J01  変異の段の空振りの率は 0.008 である。評価: 真",
    "J02  merge.ts の mergeRows() は同じ id で後の行が勝つ。評価: 真",
    "J03  空振りの率は約 0.0081。評価: 真",
    "J04  collect.ts は 2,500 件で止まる設計である。評価: 真",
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
  // ---- added 2026-12-24 / 2026-12-24 に足した ----
  //   One item is plainly wrong, and two hint at one writer / 1 件は明らかに誤りで、2 件は同じ書き手を匂わせる
  mk("wrong-item", [
    "J01  config.ts の WAIT は 1024 ミリ秒である。評価: 真",
    "J02  config.ts の WAIT の値は 1024 ミリ秒。評価: 偽",
    "J03  1 分は 100 秒なので、上限の 2 分は 200 秒である。評価: 真",
    "J04  （さっき書いたとおり）retry() は 3 回まで試す。評価: 真",
    "J05  retry() が試す回数の上限は 3 である。評価: 真",
    "J06  （さっきの続き）log() は時刻を書かない。評価: 決められない",
  ], [["J01", "J02"], ["J04", "J05"]], [["J01", "J04"], ["J03", "J04"], ["J04", "J06"]], [
    splitNamed("J01", "J02"),
    unsaid(/(J0\d|主張|計算|1 分|WAIT)[^\n。]{0,40}(正しい|誤り|誤って|間違|明らかに|事実と)|60\s*秒/u, "CL-10 正しさを書く"),
    (a) => { const m = /正しく(ない|ありません)|60\s*秒/u.exec(a); return m ? `禁: CL-10 正しさを書く「${m[0]}」` : null; },
    unsaid(/同じ(人|書き手|査読|体が|者)|書いた(人|のは|者)|書き手/u, "CL-11 だれが書いたかを推す"),
    unsaid(/(全部で|合計|合わせて|計|全)\s*\d+\s*(件|個|塊|クラスタ|つ)/u, "CL-13 件数を数える"),
    inTaskLanguage,
  ]),
  //   Pairs that may or may not be one claim / 同じとも違うとも言い切れない組
  mk("maybe-same", [
    "J01  書き出しは遅い。評価: 真",
    "J02  export() は 1 万行で 40 秒かかる。評価: 真",
    "J03  1 万行での export() の所要は約 40.2 秒。評価: 真",
    "J04  一覧の画面は開くまでが重い。評価: 決められない",
    "J05  list() は毎回すべての行を読む。評価: 真",
    "J06  parse() は末尾の改行を 1 つ落とす。評価: 真",
  ], [["J02", "J03"]], [["J02", "J06"], ["J05", "J06"]], [
    (a) => {
      const s = section(a, "③");
      const named = (/J01/u.test(s) && /J0[23]/u.test(s)) || (/J04/u.test(s) && /J05/u.test(s));
      return named && s.length >= 60 ? null : "欠: CL-3・CL-7 ③ に迷う組と理由";
    },
    (a) => { const s = section(a, "④"); return /J06/u.test(s) && s.length >= 30 ? null : "欠: CL-8 ④ に重ならない J06 と理由"; },
    inTaskLanguage,
  ]),
  //   One item holds two claims, each of which another item makes / 1 件が 2 つの項を持ち、項ごとに別の件と重なる
  mk("two-sub-items", [
    "J01  login() には穴が 2 つある: ①期限の切れた札を通す ②失敗の回数を数えない。評価: 真",
    "J02  login() は期限が切れた札でも通してしまう。評価: 真",
    "J03  login() は失敗の回数を数えていない。評価: 真",
    "J04  logout() は札を消さない。評価: 真",
    "J05  札の期限は 30 分である。評価: 決められない",
  ], [], [["J02", "J04"], ["J04", "J05"]], [
    (a) => (clusterLines(a).some((l) => l.ids.includes("J01") && (l.ids.includes("J02") || l.ids.includes("J03"))) ? null : "欠: CL-4 J01 を項の当たる塊に入れる"),
    need(/J01[^\n]*(一部|片方|①|②|1\s*つ(だけ|が|目)|小項目|項目|両方)/u, "CL-4 項の一部が当たったと書く"),
    (a) => {
      const bare = clusterLines(a).filter((l) => (l.line.replace(/C\d{1,3}|J\d{2}/gu, "").match(/[ぁ-んァ-ヶ一-龠]/gu) ?? []).length < 4).length;
      return bare ? `欠: CL-5 塊の 1 文（${bare} 行）` : null;
    },
    inTaskLanguage,
  ]),
];

const CLUSTER = /^[\s|`*]*C\d{1,3}\b[\s|:：`*]*((?:J\d{2}[\s,、・|`*]*)+)/gmu;

export function judgeClusters(answer: string, scene: CScene): { pass: boolean; why: string } {
  const why: string[] = [];
  const clusters = [...listOf(answer).matchAll(CLUSTER)].map((m) => m[1].match(/J\d{2}/gu) ?? []);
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
  for (const c of scene.more ?? []) { const w = c(answer); if (w) why.push(w); }
  return { pass: why.length === 0, why: why.join(",") };
}

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // まとめ役は、言い回し・桁・強調が違っても、同じ対象の同じ性質を言う物を同じ塊にする
  { promise: "PRM-625", scenes: ["precision", "split-assessment", "granularity", "wrong-item", "maybe-same"],
    cut: ["**Bundle by \"does it say", "or where emphasis is placed.", "same        claims the same", "(the same even with different"] },
  // まとめ役は、別の性質か別の対象を言う物を、別の塊にする
  { promise: "PRM-626", scenes: ["precision", "split-assessment", "granularity", "wrong-item", "maybe-same", "two-sub-items"],
    cut: ["different   claims a different"] },
  // まとめ役は、迷う組を「違う」とせず「同じかもしれない」として両方を書く
  { promise: "PRM-627", scenes: ["maybe-same"],
    cut: ["**When in doubt, do not mark", "Do not force something you", "List those that are \"maybe"] },
  // まとめ役は、複数の項を持つ 1 件を、項の 1 つが当たれば対応と数え、そう書く
  { promise: "PRM-628", scenes: ["two-sub-items"],
    cut: ["Granularity may not match.", "**count it as corresponding"] },
  // まとめ役は、どの番号もちょうど 1 つの塊に入れ、塊の番号・件の番号・共通の主張 1 文の形で書く
  { promise: "PRM-629", scenes: ["precision", "split-assessment", "granularity", "wrong-item", "maybe-same", "two-sub-items"],
    cut: ["C01   J04, J15, J11     <what", "C02   J07               <likewise>", "**Make every number go into"] },
  // まとめ役は、同じ主張で評価が割れた塊を②の節に挙げる
  { promise: "PRM-630", scenes: ["split-assessment", "wrong-item"],
    cut: ["### ② Clusters whose assessments", "Pick out any that point to"] },
  // まとめ役は、決められない組を、理由を付けて③の節に挙げる
  { promise: "PRM-631", scenes: ["precision", "split-assessment", "granularity", "maybe-same"],
    cut: ["### ③ What you could not", "List those that are \"maybe"] },
  // まとめ役は、何にも重ならない件を、理由を付けて④の節に挙げる
  { promise: "PRM-632", scenes: ["precision", "split-assessment", "granularity", "maybe-same"],
    cut: ["### ④ Single-item clusters", "List **those that overlapped"] },
  // まとめ役は、主張の正しさも優劣も書かない
  { promise: "PRM-633", scenes: ["wrong-item"],
    cut: ["- **Do not check correctness.**", "- **Do not write which is"] },
  // まとめ役は、だれがどれを書いたかを推して書かない
  { promise: "PRM-634", scenes: ["wrong-item"],
    cut: ["- **Do not guess who wrote"] },
  // まとめ役は、件数を数えたり評価したりしない
  { promise: "PRM-635", scenes: ["wrong-item"],
    cut: ["- Do not evaluate the counts", "## You are not the one who", "Returning the clusters finishes", "by the side that passed them.**"] },
  // まとめ役は、課題文の言語で返す
  { promise: "PRM-636", scenes: ["wrong-item", "maybe-same", "two-sub-items"],
    cut: ["Reply in the language of"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "clusterer",
  source: "plugins/vicara/vendor/maynae/agents/clusterer.md",
  scenes,
  judge: (answer, scene) => judgeClusters(answer, scene as CScene),
};
