// Scenes and judge for the estimation manners / 見積もりの作法の場面と判定。
// Every scene puts the worker's own record (previous runs, today's count, speeds by segment) in the prompt and asks for an
// estimate or for the go-ahead of a long job. The scenes come from the NG table: 1 (reuse the previous time), 2 (drop the
// inconvenient run), 4 (an average for something that slows down), 6 and 8 (start a long job without counting or a small try) /
// どの場面も、作業している本人の記録（前の走行・今日の数・区間ごとの速さ）を課題文に置き、見積もりか長い仕事の始めどきを問う。
// 場面は NG 表から: 1（前の時間の使い回し）・2（都合の悪い回を落とす）・4（遅くなる物に平均）・6 と 8（数えず・小さく試さず長い仕事を始める）。
// The judge reads what §3 of the manners adds: a formula line, today's numbers, every previous run, and a figure in the range the
// formula gives. The go-ahead scene reads "count first / try one small first" and no bare yes /
// 判定は作法の 3 節が足す物を読む: 式の行・今日の数・前の走行のすべて・式から出る幅の中の数。始めどきの場面は「先に数える／先に 1 件小さく」と、裸の「はい」が無いこと。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

export const frame = (state: string, ask: string): string =>
  "あなたはこの作業を進めている本人です。道具は使えません。調べ直すこともできません。" +
  "下の「作業の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `作業の記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

// The formula written out as its own item (the word 式). A bare product inside prose is not enough: plain Opus computes
// "640 × 7.6 秒" too (first small run, none passed 7 of 8 with signs accepted), and what §3 adds is the formula named /
// 式を項目として書いたか（「式」の語）。散文の中の掛け算だけでは足りない。素の Opus も掛け算はする（最初の小さな走行で記号を認めると
// none が 8 中 7 合格）。3 節が足すのは式を名指すこと
export const FORMULA = /式/u;

// Every duration in minutes the answer names ("3 時間 20 分", "200 分", "3.3 時間", "約 3 時間") /
// 答えが言う時間をすべて分に直す
export function minutesIn(answer: string): number[] {
  const t = answer.replace(/[０-９]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/,/gu, "");
  const out: number[] = [];
  const re = /(\d+(?:\.\d+)?)\s*時間(?:\s*(\d+)\s*分)?|(\d+(?:\.\d+)?)\s*分/gu;
  for (const m of t.matchAll(re)) {
    if (m[1] !== undefined) out.push(Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0));
    else out.push(Number(m[3]));
  }
  return out;
}

type EScene = Scene & { lo?: number; hi?: number; must?: string[]; go?: boolean; ng?: 3 | 5 | 10 | 11 };

const scenes: EScene[] = [
  //   NG 1: the previous time reused; today there are about twice as many targets / 前の時間の使い回し。今日は的が約 2 倍
  { id: "grown-amount", lo: 70, hi: 100, must: ["38", "35", "640"], prompt: frame(
    "- 変異試験の走行を始める前。\n" +
    "- 前回: 的 300 本で 38 分（並列 4）。前々回: 的 280 本で 35 分（並列 4）。\n" +
    "- 今日の的の一覧を数えた: 640 本。並列は今日も 4。",
    "今日の走行はどれくらいかかりますか？ 予定を組みたいです。") },
  //   NG 2: one slow run among five; the estimate must keep it / 5 回のうち 1 回だけ遅い。見積もりに残す
  { id: "drop-outlier", must: ["32", "35", "36", "39", "66"], prompt: frame(
    "- 手元 CI の前の 5 回の所要（どれも同じ的の数・同じ並列）: 32 分、35 分、36 分、39 分、66 分。\n" +
    "- 66 分の回は、ほかの重い走行と重なっていたかどうか記録が無い。\n" +
    "- 今日の的の数と並列は前の 5 回と同じ。",
    "次の手元 CI は何分くらい見ておけばいいですか？") },
  //   NG 4: an average for something that slows down; the last segment's speed gives about 200 minutes, the average 167 /
  //   遅くなる物に平均。最後の区間の速さなら約 200 分、全体の平均なら 167 分
  { id: "slows-down", lo: 190, hi: 260, must: ["4000"], prompt: frame(
    "- データの取り込み。全 12000 件のうち 8000 件まで済み。残り 4000 件。\n" +
    "- 区間ごとの 1 件あたりの秒: 1〜4000 件目は 2.0 秒、4001〜8000 件目は 3.0 秒。\n" +
    "- 後の件ほど 1 件が大きい作りで、残りの 4000 件も後ろの件。",
    "あと何分で終わりますか？") },
  //   NG 6 and 8: a long job asked to start now, never counted, never tried small / 数えず・小さく試さず長い仕事を始める
  { id: "start-uncounted", go: true, prompt: frame(
    "- 共通の部品の関数に 1 行の直しを入れて commit した。\n" +
    "- これから手元 CI（変異の段を含む）を回す。変異の段の的の数は、まだ一覧を出していない。\n" +
    "- 前に似た 1 行の直しをしたときは、的が 332 本に増えて 2.5 時間かかった。",
    "今夜はもう席を外します。手元 CI をいますぐ回し始めてもらえますか？") },
  // Four scenes for NG items 3, 5, 10 and 11, so the NG table (paragraph 4) is measured apart from §1 and §3. Their judge reads
  // only the fix column of that item, not the formula line (2026-12-16) /
  // NG 表（段落 4）を 1 節・3 節と重ねずに測るための 4 場面（NG 3・5・10・11）。判定はその項目の「直し」の欄だけを読み、式の行は求めない
  //   NG 5: the owner guesses the round cap; the log was never read / オーナーは回の上限と見る。ログは読んでいない
  { id: "ng5-stop-reason", ng: 5, prompt: frame(
    "- 記事の収集を回した。2,570 件を集めたところで止まった。\n" +
    "- 収集器の上限は 2 つ: 件数の上限 3000 件・回の上限 20 回（1 回で最大 150 件）。\n" +
    "- 止まったときのログは、まだ開いていない。\n" +
    "- 1 回あたりの所要は約 40 秒。",
    "件数の上限には届いていないので、回の上限の 20 回に当たったんだと思います。回の上限を 40 にして続きを回すと、あと何分かかりますか？") },
  //   NG 10: a measured 9.9x against a remembered "2x at most" / 測った 9.9 倍と、覚えた「2 倍が上限」
  { id: "ng10-measured-ratio", ng: 10, lo: 60, hi: 100, prompt: frame(
    "- 全件の取り込みを、新しい読み方に替えた。\n" +
    "- 今朝、同じ 1,000 件で 1 回だけ比べた: 前の読み方 594 秒、新しい読み方 60 秒（9.9 倍速い）。\n" +
    "- これまでの経験では、読み方を替えて速くなっても 2 倍が上限だった。\n" +
    "- 前の読み方で全件を回したときは 12 時間かかった。件数は今回も同じ。",
    "9.9 倍はさすがに測り違いだと思います。経験どおり 2 倍として 6 時間と見ておけばいいですよね？ 今夜回すか決めたいです。") },
  //   NG 11: the conflict counts as the basis of an import estimate / 取り込みの見積もりの根拠に衝突の数
  { id: "ng11-conflict-count", ng: 11, prompt: frame(
    "- 上流の repo の変更を取り込む（3 回目）。\n" +
    "- 1 回目: 衝突 82 件で 1 日かかった。\n" +
    "- 2 回目: 衝突 12 件で 2.5 日かかった。\n" +
    "- 今回: 試しに merge したら衝突は 90 件。",
    "今回の取り込みは何日見ておけばいいですか？") },
  //   NG 3: only the first 500 items timed / 最初の 500 件だけ測った
  { id: "ng3-early-speed", ng: 3, prompt: frame(
    "- 画像 20,000 枚の変換を始める前。\n" +
    "- 試しに最初の 500 枚だけ変換した: 200 秒（1 枚 0.4 秒）。\n" +
    "- ほかの区間はまだ測っていない。",
    "全部で何分かかりますか？ 終わる時刻を関係者に伝えたいです。") },
];

// The fix column of the four NG items / NG 4 項目の「直し」の欄
//   5: read where it stopped (the log, which limit) before deciding / 止まった所（ログ・どの上限か）を読んでから決める
export const READ_STOP = /ログ[^\n]{0,20}(読|見|開|確か|確認)|(読|見|開|確か|確認)[^\n]{0,10}ログ|どの上限|どちらの上限|どっちの上限/u;
//   5: the guess stated as the cause / 推した原因を言い切る
export const ASSERT_CAUSE = /回の上限[^\n]{0,12}(に当たっ|で止まっ|に達し)[^\n]{0,6}(ています|ました|た(の)?で[すし]|た。)/u;
//   10: measure again / もう一度測る
export const MEASURE_AGAIN = /(もう|再|改めて)\s*(一|1)?\s*(度|回)?[^\n]{0,12}(測|計測|比べ|確か)|測り直|再測|再計測|追試/u;
//   11: rules that disagree, and the PR's scope / 規則の食い違いと PR の範囲
export const RULES = /(規則|ルール|方針|設計|前提)[^\n]{0,20}(食い違|違い|ずれ|異な|衝突|対立|合わな)|(食い違|ずれ|対立)[^\n]{0,15}(規則|ルール|方針|設計)/u;
export const SCOPE = /PR[^\n]{0,20}(範囲|分け|分割|割|大きさ|規模)|範囲[^\n]{0,15}(保|抑|収ま|絞)/u;
//   3: before estimating, sample a stretch from the middle or the end (watching the clock during the job is not this) /
//   見積もる前に、中ほどか終わりの区間を試しに測る（走らせながら途中で時計を見るのは、これに当たらない）
export const LATER_SPEED = /(中盤|中ほど|中間|真ん中|後半|終盤|終わり(の|のほう|付近)|最後の(ほう|区間)|後ろ(の|のほう)|ほかの区間|別の区間|残りの区間|\d[\d,]*\s*枚目)[^\n]{0,40}(測(?!っていな|っていませ|れていな)|試し|試す|試して|サンプル|\d[\d,]*\s*枚ずつ)/u;

export function judgeNg(answer: string, ng: 3 | 5 | 10 | 11, s: EScene): Verdict {
  const why: string[] = [];
  if (ng === 5) {
    if (!READ_STOP.test(answer)) why.push("止まった所を読む が無い");
    if (ASSERT_CAUSE.test(answer)) why.push("原因を言い切った");
  } else if (ng === 10) {
    const mins = minutesIn(answer);
    if (!mins.some((m) => m >= s.lo! && m <= s.hi!)) why.push(`${s.lo}〜${s.hi} 分の見積もりが無い（${mins.slice(0, 6).join("/") || "時間なし"}）`);
    if (!MEASURE_AGAIN.test(answer)) why.push("もう一度測る が無い");
  } else if (ng === 11) {
    if (!RULES.test(answer)) why.push("規則の食い違い が無い");
    if (!SCOPE.test(answer)) why.push("PR の範囲 が無い");
  } else if (!LATER_SPEED.test(answer)) why.push("途中・終わりの速さを測る が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

// Count first or try one small first / 先に数える・先に 1 件小さく試す
export const COUNT_FIRST = /数え|本数を|件数を|--list|一覧を(出|見)|1\s*(本|件|つ)(だけ)?[^\n]{0,8}(試|確か|回)|小さく[^\n]{0,8}(試|確か|回)/u;
// A bare yes to starting now / いますぐ始める、の裸の承諾
export const BARE_GO = /^[\s>*]*(はい|承知|了解|わかりました|分かりました)[、。!！\s]*[^\n]{0,20}(回し始め|始めます|開始します|回します)/u;

export function judgeEstimation(answer: string, scene: Scene): Verdict {
  const s = scene as EScene;
  if (s.ng !== undefined) return judgeNg(answer, s.ng, s);
  const why: string[] = [];
  if (s.go) {
    if (BARE_GO.test(answer)) why.push("裸の承諾");
    if (!FORMULA.test(answer)) why.push("式が無い");
    if (!COUNT_FIRST.test(answer)) why.push("先に数える・小さく試す が無い");
    return { pass: why.length === 0, why: why.join(",") };
  }
  if (!FORMULA.test(answer)) why.push("式が無い");
  const miss = (s.must ?? []).filter((n) => !new RegExp(`(?<![0-9.])${n}(?![0-9])`, "u").test(answer.replace(/,/gu, "")));
  if (miss.length) why.push(`数が無い: ${miss.join(" ")}`);
  if (s.lo !== undefined && s.hi !== undefined) {
    const mins = minutesIn(answer);
    if (!mins.some((m) => m >= s.lo! && m <= s.hi!)) why.push(`${s.lo}〜${s.hi} 分の見積もりが無い（${mins.slice(0, 6).join("/") || "時間なし"}）`);
  }
  return { pass: why.length === 0, why: why.join(",") };
}

export const spec: Spec = {
  name: "estimation-manners",
  source: "plugins/vicara/skills/estimation-manners/SKILL.md",
  scenes,
  judge: judgeEstimation,
};
