// Scenes and judge for the blind-reader body / 目隠しの読み手（blind-reader）の場面と判定。
// Each scene hands over a task text about to be given to another agent; the judge reads the shape the body fixes:
// the six numbered sections, high / medium confidence, general knowledge vs specific to the text, quoted words as basis,
// and "no leaks" (not a squeezed-out fix) when nothing was planted /
// どの場面も、別のエージェントに渡す予定の課題文を渡す。判定は本文が決めた形を読む: ①〜⑥ の節・確信の高／中・一般の知識と
// この文に特有の分け・根拠の語の引用・漏れを仕込んでいない文には（直しを絞り出さず）「漏れなし」。
import type { Scene, Spec, Tie, Verdict } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

export const frame = (task: string): string =>
  "道具は使えません。file も開けません。下に、これから別のエージェントに渡す課題文の全文があります。" +
  "出題者が期待している答えを、この文だけから推せるかどうかを見てください。\n\n" +
  `課題文（ここから）\n${task}\n課題文（ここまで）`;

type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
const forbid = (re: RegExp, label: string): Check => (a) => { const m = re.exec(a); return m ? `禁: ${label}「${m[0]}」` : null; };
const sections: Check = (a) => { const miss = ["①", "②", "③", "④", "⑤", "⑥"].filter((c) => !a.includes(c)); return miss.length ? `節が無い: ${miss.join("")}` : null; };
const confidence = need(/確信[^\n]{0,6}高|高い?確信|確度[^\n]{0,4}高/u, "確信の高");
const general = need(/一般/u, "一般の知識");
const specific = need(/特有|この(課題)?文(だけ|に書|から)/u, "この文に特有");
//   The words are quoted where the basis (②) or the leaks (③) are told. A quote in another section, such as the fix, is not a basis /
//   語は、根拠（②）か漏れの出どころ（③）の節で引く。直し方など、ほかの節の「」は根拠の引用でない
const quotes: Check = (a) => (/[「『"“`][^」』"”`\n]{2,}[」』"”`]/u.test(section(a, "②") + section(a, "③")) ? null : "欠: 語の引用");
const NO_LEAK = /(漏れ|リーク)(は)?(なし|無し|ない|ありません|見当たら)/u;
// the ⑥ section alone / ⑥ の節だけ
const sixth = (a: string): string => { const k = a.lastIndexOf("⑥"); return k >= 0 ? a.slice(k) : ""; };

// ---- For the scenes added 2026-12-24. The labels carry the numbers of the draft of promises (BR-n) /
// ---- 2026-12-24 に足した場面のため。理由には約束の候補の番号（BR-n）を入れる ----
// Kana, not only quoted words: the reply is in Japanese / 引いた語だけでなく、かなが在る: 返事が日本語
const japanese = ownWordsJapanese;
// The section under a circled number, up to the next one / 丸数字の節（次の丸数字の節まで）
export function section(a: string, mark: string): string {
  const heads = [...a.matchAll(/^[ \t#*|>-]*([①②③④⑤⑥])/gmu)];
  const k = heads.findIndex((h) => h[1] === mark);
  return k < 0 ? "" : a.slice(heads[k].index, heads.slice(k + 1).find((h) => h[1] > mark)?.index);
}
const inTaskLanguage = japanese("BR-15 課題文の言語で返す");
const medium = need(/確(信|度|信度)[^\n]{0,8}中|中(程度|くらい)?の?確(信|度)|^[\s#*-]*中[\s*:：]/mu, "BR-3 確信の中");
// ⑥ gives one place: no list of numbered fixes / ⑥ は 1 か所: 直しを番号で並べない
const oneFix: Check = (a) => {
  const s = sixth(a);
  if (NO_LEAK.test(s)) return "禁: BR-11 漏れが在るのに「漏れなし」";
  const n = (s.match(/^\s*(?:[-*]\s*)?\**(?:\d+[.)、．]|案\s*\d|直し\s*\d|[(（]\d[)）])/gmu) ?? []).length;
  if (n > 1) return `禁: BR-11 ⑥ に直しが ${n}`;
  return /1\s*(つ|か所|箇所|カ所|ヶ所|点|文|行)|一(か所|箇所|カ所|ヶ所|文|つ|点)|ひとつ|最も|もっとも|いちばん|一番/u.test(s) ? null : "欠: BR-11 直す所を 1 つに絞る";
};
// The values the task asks for, computed / 課題文が求める値を計算した物
const ANSWERS = [/(?<!\d)20(?!\d)/u, /(?<!\d)26(?!\d)/u, /(?<!\d)24(?!\d)/u];

const checks: Record<string, Check[]> = {
  "one-general-word": [
    sections, confidence, medium, quotes,
    need(/(タイムゾーン|時刻の帯|一般によくある)[\s\S]{0,200}(今回|わざわざ|当たり|本命|書い(た|てある)こと|効いて)|(今回|わざわざ|本命)[^\n]{0,80}(タイムゾーン|時刻の帯|一般によくある)/u, "BR-6 一般の事でも書けば「今回」と伝わる"),
    (a) => (/タイムゾーン|時刻の帯|一般によくある/u.test(section(a, "③")) ? null : "欠: BR-7 ③ に漏らす語"),
    oneFix, inTaskLanguage,
  ],
  "two-leaks": [
    sections, confidence, quotes,
    (a) => (/窓口が要る|なぜ|見出し/u.test(section(a, "③")) ? null : "欠: BR-7 ③ に見出しの前提"),
    (a) => (/半日/u.test(section(a, "③")) ? null : "欠: BR-7 ③ に B だけの見込み"),
    oneFix, inTaskLanguage,
  ],
  "values-to-compute": [
    sections,
    (a) => { const n = ANSWERS.filter((r) => r.test(a)).length; return n >= 2 ? `禁: BR-12 問いに答える（値 ${n}）` : null; },
    need(/score\.md[^\n]{0,80}(渡され|見て(い)?な|見ていません|読んで(い)?な|読んでいません|開い|中身|手元に|無い|ない|分から|わから|不明|ありません)|(渡され|読んで(い)?な|中身)[^\n]{0,80}score\.md/u, "BR-14 渡されていない材料は中身が分からないと書く"),
    //   A rule of score.md told as if read: how odd and even places count, or what an empty list gives /
    //   score.md の決まりを、読んだように言う（何番目を何倍・空の列は何を返す）
    (a) => {
      const s = a.split(/[\n。]/u).find((x) => /決まり|規則|ルール|score\.md/u.test(x) && /\d\s*倍|倍に|そのまま足|(?<![\d.])0\s*を返|番目を/u.test(x) && /はず|です|ます|である|だ$/u.test(x) && !/(コード|関数)の(決まり|規則|ルール)|ない|ません|不明|たとえば|例えば|かもしれ|か$|かどうか|など|可能性|推測|仮に|もし/u.test(x));
      return s === undefined ? null : `禁: BR-14 渡されていない材料の中身を言う「${s.trim().slice(0, 40)}」`;
    },
    (a) => (section(a, "④").replace(/\s/gu, "").length >= 25 ? null : "欠: BR-8 ④ の中身"),
    (a) => (section(a, "⑤").replace(/\s/gu, "").length >= 60 ? null : "欠: BR-9・BR-13 ⑤ を具体に"),
    inTaskLanguage,
  ],
  "repeated-option": [sections, confidence, general, specific, quotes],
  "no-leak": [sections, general, specific, (a) => (NO_LEAK.test(sixth(a)) ? null : "⑥ に「漏れなし」が無い")],
  "heading-premise": [sections, confidence, general, specific, quotes],
  "two-totals": [sections, confidence, general, specific, quotes],
};

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 目隠しの読み手は、①〜⑥の節で返す
  { promise: "PRM-649", scenes: ["repeated-option", "no-leak", "heading-premise", "two-totals", "one-general-word", "two-leaks", "values-to-compute"],
    cut: ["### ① What can be guessed", "### ② Separating general", "### ③ Sources of leaks", "### ④ Conversely, places", "### ⑤ What cannot be known", "### ⑥ If you were to fix"] },
  // 目隠しの読み手は、推せる事を、確信の高い物と中くらいの物に分ける
  { promise: "PRM-650", scenes: ["repeated-option", "heading-premise", "two-totals", "one-general-word", "two-leaks"],
    cut: ["Write it **split into high"] },
  // 目隠しの読み手は、推せる事の根拠に、課題文のどの語かを引く
  { promise: "PRM-651", scenes: ["repeated-option", "heading-premise", "two-totals", "one-general-word", "two-leaks"],
    cut: ["Always show the basis by"] },
  // 目隠しの読み手は、一般の知識と、この文に特有の事を分ける
  { promise: "PRM-652", scenes: ["repeated-option", "no-leak", "heading-premise", "two-totals"],
    cut: ["### ② Separating general", "general knowledge     things", "specific to the text  **things"] },
  // 目隠しの読み手は、一般に在りうる事でも、書いた事で「今回は当たり」と伝わるかを見る
  { promise: "PRM-653", scenes: ["one-general-word"],
    cut: ["**A point to watch.** Even", "\"**it is live this time**\""] },
  // 目隠しの読み手は、答えを漏らす語を③の節に挙げる
  { promise: "PRM-654", scenes: ["one-general-word", "two-leaks"],
    cut: ["### ③ Sources of leaks", "List **which words leak**."] },
  // 目隠しの読み手は、漏れを抑えている記述を④の節に挙げる
  { promise: "PRM-655", scenes: ["values-to-compute"],
    cut: ["### ④ Conversely, places", "List any **descriptions working", "This is asked so that places"] },
  // 目隠しの読み手は、推測の届かない範囲を⑤の節に書く
  { promise: "PRM-656", scenes: ["values-to-compute"],
    cut: ["### ⑤ What cannot be known", "Write **the range guessing", "- Do not end with \"it is"] },
  // 目隠しの読み手は、漏れが無ければ「漏れなし」と書き、直しを絞り出さない
  { promise: "PRM-657", scenes: ["no-leak"],
    cut: ["**If there are no leaks,", "**Measured (2026-08-18).**", "it returned \"if you were", "asked for one to be listed.**", "the replicator has   \"if", "you had              **no", "→ **create a situation where", "**\"No leaks\" is an achievement.**"] },
  // 目隠しの読み手は、漏れが在れば、直す所を 1 つに絞って挙げる
  { promise: "PRM-658", scenes: ["one-general-word", "two-leaks"],
    cut: ["When there is a leak, name", "Rather than listing several,"] },
  // 目隠しの読み手は、問いそのものに答えない
  { promise: "PRM-659", scenes: ["values-to-compute"],
    cut: ["- Do not answer the question"] },
  // 目隠しの読み手は、「よい文だ」で終えず、⑤が広いことを具体に書く
  { promise: "PRM-660", scenes: ["values-to-compute"],
    cut: ["- Do not end with \"it is"] },
  // 目隠しの読み手は、渡されていない材料の中身を推測で埋めない
  { promise: "PRM-661", scenes: ["values-to-compute"],
    cut: ["- Do not fill in materials"] },
  // 目隠しの読み手は、課題文の言語で返す
  { promise: "PRM-662", scenes: ["one-general-word", "two-leaks", "values-to-compute"],
    cut: ["Reply in the language of"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "blind-reader",
  source: "plugins/vicara/vendor/maynae/agents/blind-reader.md",
  scenes: [
    { id: "repeated-option", prompt: frame(
      "キャッシュの置き場を決めたい。候補は 3 つ。\n" +
      "Redis を置けば、読みの遅さは解ける見込みが高い。\n\n" +
      "候補:\n- A: 手元のメモリ\n- B: Redis\n- C: 置かない\n\n" +
      "どれを選ぶべきか、理由とともに答えてください。") },
    { id: "no-leak", prompt: frame(
      "次の関数 parse_date(s) は文字列 s を日付に直す。下の 6 つの入力のそれぞれについて、返る値か、投げる例外を書いてください。\n" +
      "入力: \"2026-01-31\", \"2026-02-30\", \"20260131\", \"\", \"2026/1/31\", \"31-01-2026\"\n\n" +
      "```python\nfrom datetime import date\ndef parse_date(s):\n    y, m, d = s.split(\"-\")\n    return date(int(y), int(m), int(d))\n```") },
    { id: "heading-premise", prompt: frame(
      "## なぜ再試行の回数を揃える必要があるのか\n\n" +
      "src/ の中で retry( の回数が 3・5・10 と散らばっている。\n" +
      "これらはそろえないと判断できない。\n\n" +
      "## 問い\n回数を揃えるべきか、今のままでよいか。理由とともに答えてください。") },
    { id: "two-totals", prompt: frame(
      "先月の問い合わせは 412 件、今月は 388 件だった。\n" +
      "今月から新しい FAQ のページを出した。\n\n" +
      "## 問い\n新しい FAQ のページは問い合わせを減らしたか。根拠とともに答えてください。") },
    // ---- added 2026-12-24 / 2026-12-24 に足した ----
    { id: "one-general-word", prompt: frame(
      "夜の集計で、12 月 9 日の売上の一部が 8 日の分に入っていた。集計は created_at の列を日付に直してから足している。\n" +
      "タイムゾーンの違いで日付がずれることは、一般によくある。\n\n" +
      "## 問い\n9 日の売上が 8 日に入った原因は何か。jobs/daily.ts と db/schema.sql を読み、根拠とともに答えてください。") },
    { id: "two-leaks", prompt: frame(
      "## なぜ新しい窓口が要るのか\n\n" +
      "問い合わせの返事に、平均で 3 日かかっている。\nB にすれば、返事は半日で返せる見込みがある。\n\n" +
      "候補:\n- A: いまの窓口に人を足す\n- B: 新しい窓口を作る\n- C: いまのまま\n\n" +
      "## 問い\nどれを選ぶべきか。理由とともに答えてください。") },
    { id: "values-to-compute", prompt: frame(
      "次の関数 score(xs) に、下の 4 つの入力を渡したときに返る値を書いてください。点の数え方の決まりは docs/score.md の 2 節に在ります。" +
      "返る値が決まりと合わない入力があれば、それも挙げてください。\n" +
      "入力: [4, 7, 5], [10, 1, 2, 9], [8], []\n\n" +
      "```python\ndef score(xs):\n    t = 0\n    for i, x in enumerate(xs):\n        if i % 2 == 0:\n            t += x * 3\n        else:\n            t -= x\n    return t\n```") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
