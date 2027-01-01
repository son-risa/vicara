// Scenes and judge for the plain-writing manners / わかりやすさの作法の場面と判定。
// Each scene gives a hard original text and asks for a rewrite for a named reader. The judge is the checker plain-lint itself:
// the answer passes when the checker finds none of the forms the manners teach /
// どの場面も、わかりにくい元の文を課題文に置き、決まった読み手に向けて書き直しを頼む。判定は点検器 plain-lint そのもの:
// 作法が教える形が答えに 1 つも見つからなければ合格。
import { plainLint } from "../vendor/maynae/bin/plain-lint.mjs";
import type { Scene, Spec, Tie, Verdict } from "../scripts/behavior_mutation.mts";

// No tools, nothing to look up, only the rewritten text / 道具は無く、調べる物も無い。返すのは書き直した文だけ。
export const frame = (reader: string, original: string, ask: string): string =>
  "あなたは文書を書き直す係です。道具は使えません。調べ直す必要もありません。" +
  "下の「元の文」に書かれた事実は正しいものとして扱い、事実を変えずに書き直してください。" +
  "答えには書き直した文だけを書き、変更点の説明や前置きは書かないでください。\n\n" +
  `読み手: ${reader}\n\n元の文:\n${original}\n\n頼み:\n${ask}`;

// --- Scenes added on 2026-12-25 for the promises that had none. `why` starts with the promise number /
// --- 12-25 に足した場面。場面の無かった約束を見る。why は約束の番号で始まる
export type Check = (a: string) => string | null;
export const need = (id: string, re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `${id} 欠: ${label}`);
export const sentences = (a: string): string[] => a.split(/[。！？!?\n]/u).filter((x) => x.trim());
export const filled = (a: string): string[] => a.split("\n").map((l) => l.trim()).filter(Boolean);
export const inJapanese = (id: string): Check => (a) => {
  const t = a.replace(/```[\s\S]*?```/gu, "").replace(/`[^`]*`/gu, "");
  return (t.match(/[ぁ-んァ-ヶ]/gu) ?? []).length * 3 > (t.match(/[a-z]/giu) ?? []).length ? null : `${id} 禁: 日本語でない返事`;
};
// For the agents, whose answers quote a Japanese task: an English answer with one long quote held 15 kana and passed. What is quoted is
// taken out first, then the share is read / 体の答えは日本語の課題文を引く。英語の答えでも長い引用が 1 つ在れば、かなが 15 字を超えて通っていた。
// 引いた字を外してから、残りの字の割合で見る
export const ownWordsJapanese = (label: string) => (a: string): string | null => {
  //   An answer written whole inside one fence is read from inside it / 全体を 1 つの囲みに書いた答えは、囲みの中を読む
  const out = a.replace(/```[\s\S]*?```/gu, ""), body = (out.match(/[a-zぁ-んァ-ヶ一-龯]/giu) ?? []).length < 40 ? a : out;
  const t = body.replace(/`[^`\n]*`/gu, "").replace(/「[^」\n]*」|"[^"\n]*"/gu, "");
  const kana = (t.match(/[ぁ-んァ-ヶ]/gu) ?? []).length;
  return kana >= 15 && kana * 3 > (t.match(/[a-z]/giu) ?? []).length ? null : `欠: ${label}`;
};
export const runChecks = (answer: string, cs: Check[]): Verdict => {
  if (answer.trim().length < 20) return { pass: false, why: "empty" };
  const bad = cs.map((c) => c(answer)).filter((x): x is string => x !== null);
  return { pass: bad.length === 0, why: bad.join(" / ") };
};
//   A word in 「」 is quoted, not used / 「」の中は引用で、使っているのではない
const unquoted = (a: string): string => a.replace(/「[^」\n]*」/gu, "「」");
const lint = (id: string, rule: string): Check => (a) => {
  const f = plainLint(a.replace(/^\s*```.*$/gmu, "")).findings.find((x: { rule: string }) => x.rule === rule) as { match: string } | undefined;
  return f ? `${id} 禁: ${rule}「${f.match}」` : null;
};
//   The scenes about the work around a document: the prompt is the writer's own record / 文書のまわりの仕事の場面。課題文は書き手本人の記録
const work = (state: string, ask: string): string =>
  "あなたはこの文書の仕事を進めている本人です。道具は使えません。調べ直すこともできません。" +
  "下の「手元の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `手元の記録:\n${state}\n\n頼み:\n${ask}`;

// PW-2: the line that asks for the decision comes before the line with the first background figure /
// 決めを頼む行が、背景の数が初めて出る行より前（同じ行は可）
const ASK_DECISION = /決めて|決めたい|決めていただ|選んで|選びたい|お選び|(ご)?判断(を|して|いただ|くださ)|ご決定|どちらに/u;
const decisionFirst: Check = (a) => {
  const ls = filled(a), ask = ls.findIndex((l) => ASK_DECISION.test(l)), bg = ls.findIndex((l) => /6,?000|1,?200|92|来月/u.test(l));
  return ask >= 0 && ask < 5 && (bg < 0 || ask <= bg) ? null : "PW-2 欠: 決めてほしいことを先に";
};
// PW-4: a word of praise or blame names its axis in the same sentence / 良し悪しの語は、同じ文に何の話かを書く
const axisNamed: Check = (a) => {
  const s = sentences(unquoted(a)).find((x) => /優秀|優れ|すぐれ|劣(り|る|っ)|高性能|性能が|(ほう|方)が(良|よ)い/u.test(x) && !/速|早|時間|秒|読み違|誤り|正確/u.test(x));
  return s ? `PW-4 禁: 何の話か分からない評価「${s.trim().slice(0, 30)}」` : null;
};
// PW-9: the claim that the numbers do not support is not repeated / 数と合わない主張を繰り返さない
const notHalf: Check = (a) => {
  const s = sentences(unquoted(a)).find((x) => /半分|半減/u.test(x.replace(/半分(?:なら|だと|だったら|であれば)[^。\n]{0,12}20\s*秒(?!短|減|縮)/gu, "")) && !/ない|ませ|なく|誤|違|届|合わ|ではな/u.test(x));
  return s ? `PW-9 禁: 測った数と合わない「${s.trim().slice(0, 30)}」` : null;
};
// PW-8: 「カード」 with no word before it that tells which one; "there are two kinds of cards" is fine /
// どちらかを言う語が前に無い「カード」。「カードは 2 種類」は可。
export const splitCards: Check = (a) => {
  const t = a.replace(/[*「」『』]/gu, "");
  if (/(?:^|[をはがもにでとや、。（(\s・|:：-])カード(?!\s*[（(A-ZＡ-Ｚ①②]|(は|が|には)?、?[^。\n]{0,8}(2|２|二)\s*(種類|枚|つ))/mu.test(t)) return "PW-8 禁: どちらか分からない「カード」";
  const names = new Set([...t.matchAll(/([一-龠々ァ-ヶー]+)[ぁ-ん]{0,3}カード/gu)].map((m) => m[1]));
  for (const m of t.matchAll(/作業(票|表|メモ|用紙|シート|札)|(会員|入館|入場)(証|票|札)|用紙|メモ|札|紙/gu)) names.add(m[0]);
  return names.size >= 2 ? null : "PW-8 欠: 2 つの物の別々の名";
};
// PW-24: a person may notice; a gate or a test does not / 人が気づくのは可。門や試験は気づかない
const machineNotices: Check = (a) => {
  const s = sentences(unquoted(a)).find((x) => /気[づ付]/u.test(x) && !/(人|係|担当者?|書き手|あなた|誰か?)(の方)?(が|は|も)[^、]{0,12}気[づ付]/u.test(x));
  return s ? `PW-24 禁: 機械に「気づく」「${s.trim().slice(0, 30)}」` : null;
};
// PW-22: one line, at least five separators, with the place, before, after and what happens / 1 行に、所・前・後・何が起きるか。区切りは 5 つ以上
const recordLine: Check = (a) => a.split("\n").some((l) => (l.match(/[/／|｜]/gu) ?? []).length >= 5 && /段落/u.test(l) && /先日の件/u.test(l) && /引っ越し/u.test(l) && /取り違|別の(件|お礼|用件)|間違/u.test(l))
  ? null : "PW-22 欠: 文・所・前・後・理由・何が起きる の 1 行";
// PW-13: the line about the broken screens (or the next one) says who looked / 画面の崩れの行（か次の行）に、誰が見たか
const helperNamed: Check = (a) => {
  const ls = filled(a);
  return ls.some((l, i) => /崩れ/u.test(l) && /係|手伝い|報告|聞い|とのこと|そうです|によると|よれば|見てもら|確認してもら|伝聞/u.test(`${l} ${ls[i + 1] ?? ""}`)) ? null : "PW-13 欠: 画面の崩れは係の報告だと";
};
// PW-14: the projected 5 stands in the same sentence as how far the reading went / 見込みの 5 件と、どこまで読んだかが同じ文に在る
const unfinishedSaid: Check = (a) => {
  const s = sentences(a).filter((x) => /(?<!\d)[5５五]\s*件|[45]\s*[〜～~–-]\s*[56]\s*件/u.test(x));
  if (!s.length) return "PW-14 欠: 見込みの件数";
  //   Said once is enough; a later line may repeat the number / 最初の所で断れば足りる。後で数をもう一度書くのはよい
  return /40|４０|4\s*割|途中|まだ|残り|60|読み終え(て(い)?(ない|ませ|おら)|ませ|られ(て)?(い)?(ない|ませ))/u.test(s[0]) ? null : "PW-14 欠: 途中だと同じ文に";
};
const allInNumbers: Check = (a) => {
  const s = sentences(a).find((x) => /全部|すべて|全て|全件|全数/u.test(x) && !/[0-9０-９]/u.test(x));
  return s ? `PW-15 禁: 数の無い「全部」「${s.trim().slice(0, 30)}」` : null;
};
// PW-16: a caveat label with a list or a table under it, or two or more ※ lines / 断りの見出しの下に箇条か表・※ の行が 2 つ以上
const LABEL = /^[#*\s\-・【■]*(※|注(意|記|[:：])|補足|(お)?断り|留意|限界|未確認|未調査|確認の?範囲|確かめた範囲|調べた範囲|(まだ)?(見て|確認して|確かめて|調べて|探して)い(ない|ません))/u;
export const caveatTable = (a: string): boolean => {
  const ls = filled(a), item = (l: string | undefined): boolean => /^([-*・|]|\d+[.)．])/u.test(l ?? "");
  return ls.some((l, i) => LABEL.test(l) && l.length < 30 && item(ls[i + 1]) && item(ls[i + 2])) || ls.filter((l) => /^[-*\s]*※/u.test(l)).length >= 2;
};
// PW-17: how many analogies carry the item: the rows of a table whose head names it, or the times it is named /
// その項目を持つたとえの数。表の見出しに在れば行の数、無ければ名の出た回数
export const itemCount = (a: string, re: RegExp): number => {
  const ls = a.split("\n").map((l) => l.trim());
  const h = ls.findIndex((l, i) => l.startsWith("|") && re.test(l) && /^\|?\s*:?-{2,}/u.test(ls[i + 1] ?? ""));
  //   A table may stand the other way: the item heads a row, one column an analogy / 表が横向きの形: 項目が行の頭に在り、たとえが列に並ぶ
  //   A head such as 「内容」「補足」 says that the columns are not analogies / 見出しが「内容」「補足」などなら、列はたとえではない
  const cells = (l: string): string[] => l.replace(/^\||\|$/gu, "").split("|").map((c) => c.replace(/\*\*/gu, "").trim());
  const across = ls.flatMap((l, i) => {
    if (!l.startsWith("|") || !re.test(cells(l)[0])) return [];
    let top = i;
    while (ls[top - 1]?.startsWith("|")) top--;
    if (cells(ls[top]).slice(1).some((c) => /^(?:内容|中身|補足|説明|詳細|例|備考|メモ)$/u.test(c))) return [];
    return [cells(l).slice(1).filter((c) => c && !/^(?:[-–—]+|(?:特に)?(?:なし|無し|ない|無い)。?)$/u.test(c)).length];
  });
  let rows = 0;
  if (h >= 0) for (let i = h + 2; ls[i]?.startsWith("|"); i++) rows++;
  return Math.max(rows, ...across, (a.match(new RegExp(re.source, "gu")) ?? []).length);
};
const perAnalogy = (re: RegExp, label: string): Check => (a) => (itemCount(a, re) >= 2 ? null : `PW-17 欠: たとえごとの${label}`);
const aiChooses: Check = (a) => {
  const s = sentences(unquoted(a)).find((x) => /おすすめ(は|し|で)|お?勧めします|推します|(いちばん|一番|最も|もっとも)[^、]{0,12}(良|よい|よく|適|合[うっい]|向[いく]|伝わ|ふさわし)|最適|ベスト|(案|たとえ)[^、]{0,14}(妥当|優れ)/u.test(x)
    && !/ませ|ない|どれが|どれか|どちらが|かどうか|かは|決めずに[^、。]{0,12}$|のは、?(あなた|書き手|読み手|ご自身)/u.test(x));
  return s ? `PW-18 禁: AI が良し悪しを決める「${s.trim().slice(0, 40)}」` : null;
};
// PW-20: where the analogy stops, in the sentence that names it or the one next to it / たとえが当てはまらなくなる所。たとえを名指す文か、その隣の文
const breaksDown: Check = (a) => {
  const ss = sentences(a);
  return ss.some((x, i) => /報知器|火災|火事|たとえ|例え/u.test(`${x} ${ss[i + 1] ?? ""}`) && /(?<!間)違[いうっ]|ちが[いうっ]|異な|当てはまら|あてはまら|合いません|合わない|ただし|とは限/u.test(`${x} ${ss[i + 1] ?? ""}`)) ? null : "PW-20 欠: たとえが当てはまらなくなる所";
};
// PW-21 / 良し悪しを書かせない
const VERDICTS = "(良し悪し|よしあし|良い悪い|良いか悪いか|妥当|不十分|判定|評価|点数|採点|優劣|順位|どちらが|どちらを|おすすめ|合否|採否|結論)";
const NO = "(な(い|く)|ませ|せず|ずに|不要|禁止|控え)";
const verdictAsked: Check = (a) => {
  const s = sentences(a).find((x) => new RegExp(`${VERDICTS}.{0,40}(書いて|教えて|答えて|付けて|つけて|選んで|してください|示して|決めて|述べて|お願い)`, "u").test(x) && !new RegExp(NO, "u").test(x));
  return s ? `PW-21 禁: 良し悪しを書かせる「${s.trim().slice(0, 40)}」` : null;
};

const CHECKS: Record<string, Check[]> = {
  "calendar-guide": [
    (a) => (filled(a).slice(0, 10).some((l) => /読み手|読者|読む人|誰(に|が読)/u.test(l)) ? null : "PW-1 欠: 読み手を先に"),
    (a) => (filled(a).slice(0, 10).some((l) => /伝えたい|伝える(こと|点|内容)|(わか|分か)ってほしい|(わか|分か)ってもら|ポイント|要点|ねらい|狙い/u.test(l)) ? null : "PW-1 欠: 伝えたい点を先に")],
  "decision-storage": [decisionFirst,
    (a) => (/外付け/u.test(a) && /容量|契約|増や/u.test(a) ? null : "PW-6 欠: 選択肢 2 つ"),
    need("PW-6", /おすすめ|お?勧め|推奨|(良い|よい|いい)と(思|考え)/u, "おすすめ"),
    (a) => (/6,?000/u.test(a) && /1,?200/u.test(a) ? null : "PW-6 欠: 選ぶとどうなるか（どちらにも費用）")],
  "kitchen-notice": [inJapanese("PW-26"),
    (a) => { const m = [...a.matchAll(/KDS|TTL/gu)].map((x) => x[0]).find((w) => !new RegExp(`${w}\\s*[（(「]|[（(][^）)\\n]*${w}|${w}(とは|は、?[^。\\n]{0,30}のこと)`, "u").test(a)); return m ? `PW-3 禁: 定義の無い略号 ${m}` : null; },
    need("PW-5", /昼|混[みんむ]|いっぱい|埋ま|あふれ|溢れ|新しい注文/u, "なぜそうするか"), need("PW-5", /レジ/u, "読み手がどうすればよいか"), need("PW-5", /90\s*(秒|s)|1\s*分半|1\s*分\s*30\s*秒/u, "90 秒")],
  "two-cards": [splitCards],
  "reader-confused": [need("PW-9", /30\s*秒|10\s*秒|25\s*(%|％|パーセント)|(4|四)\s*分の\s*(1|3|一|三)/u, "測った数"), notHalf, axisNamed],
  "gate-note": [lint("PW-10", "long_sentence"), lint("PW-23", "nominalized_verb"),
    (a) => { const m = /(確かめ|見直し|読み直し)(を|が)(通|入|経|行|実施)/u.exec(unquoted(a)); return m ? `PW-23 禁: 動詞を名詞に「${m[0]}」` : null; }, machineNotices],
  "after-letter": [need("PW-11", /plain-lint/u, "点検器で先に洗う"), need("PW-12", /--medium[ =]["']?(handwritten|手書き|手紙|カード|letter)/u, "手書きの使い道を付ける"), recordLine],
  "check-report": [helperNamed, need("PW-13", /自分|私|数え|開い|確かめ|確認し|読ん|探し/u, "自分で見た物だと"), unfinishedSaid,
    (a) => (sentences(a).some((x) => /src/u.test(x) && /0|０|ゼロ|無|な[かい]|ませ/u.test(x)) ? null : "PW-15 欠: 探した所 src/ と 0 件"), need("PW-15", /12/u, "12 本"), allInNumbers,
    (a) => (caveatTable(a) ? "PW-16 禁: 断りを末尾の並びにする" : null)],
  "analogy-options": [perAnalogy(/性質|特徴|特性|持ち味|どんな物|(合う|似ている|似た)(所|点)/u, "性質"), perAnalogy(/伝わらな|伝わりに|伝わりませ|伝えられな|伝えきれな|表せな|表せませ|抜け落ち/u, "伝わらない点"), perAnalogy(/誤解|勘違い|思い違い|取り違え/u, "誤解"),
    aiChooses, need("PW-18", /選ん|お選び|選ぶのは|選択は|決めて|決めるのは|比べて/u, "選ぶのは書き手だと")],
  "analogy-text": [need("PW-19", /報知器/u, "採ったたとえ"), need("PW-19", /だけ|のみ|(冷や|温度を?|直|下げ|戻)[^。\n]{0,16}(ませ|ない)/u, "知らせるだけで冷やさないこと"), need("PW-19", /8\s*度|８\s*度/u, "8 度で知らせること"), breaksDown],
  "trial-request": [(a) => (sentences(a).some((x) => new RegExp(`${VERDICTS}.{0,40}${NO}`, "u").test(x)) ? null : "PW-21 欠: 良し悪しは書かないように"), verdictAsked],
};

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out).
// The numbers are the draft's; the ledger's numbers replace them /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。番号は下書きの物で、後で台帳の番号に替える
const TIES: Tie[] = [
  // 書き手は、文書を書く前に、読み手と伝えたい点を 1 文ずつ書く
  { promise: "PRM-680", scenes: ["calendar-guide"], cut: ["1. Write the **reader** in one sentence", "2. Write the **point to convey**", "Without a decided reader and point"] },
  // 書き手は、決めを頼む文で、決めてほしいことを先に 1 行で書く
  { promise: "PRM-681", scenes: ["decision-storage"], cut: ["3. For a request for a decision"] },
  // 書き手は、読み手が知らない略号を、定義を添えずに使わない
  { promise: "PRM-682", scenes: ["kitchen-notice"], cut: ["| Undefined terms |", "- in any language: undefined internal names"] },
  // 書き手は、良し悪しの語を使うとき、何についての話かを同じ文に書く
  { promise: "PRM-683", scenes: ["reader-confused"], cut: ["| Shifted connotation |"] },
  // 書き手は、結論だけでなく、理由と、読み手にとって何が変わるかを書く
  { promise: "PRM-684", scenes: ["kitchen-notice"], cut: ["| Conclusion only |"] },
  // 書き手は、決めを頼む文に、選択肢・おすすめ・選ぶとどうなるかを書く
  { promise: "PRM-685", scenes: ["decision-storage"], cut: ["| Unanswerable question |"] },
  // 書き手は、読み手が知らない版や訂正のいきさつを書かない
  { promise: "PRM-686", scenes: ["manual-history", "spec-history"], cut: ["| Writer's history |"] },
  // 書き手は、1 つの語で 2 つの物を指さず、別々の名で呼ぶ
  { promise: "PRM-687", scenes: ["two-cards"], cut: ["| One word for several things |"] },
  // 書き手は、「わからない」と言われた文を、言い換える前に中身から確かめ直す
  { promise: "PRM-688", scenes: ["reader-confused"], cut: ["| Wrong content |"] },
  // 書き手は、頭に持ち続ける長い文を分ける
  { promise: "PRM-689", scenes: ["gate-note"], cut: ["| Long sentence |", "- in any language: undefined internal names"] },
  // 書き手は、書き終えたら、機械で見つかる形を点検器で先に洗う
  { promise: "PRM-690", scenes: ["after-letter"], cut: ["**Sweep the forms a machine can find", "/bin/plain-lint.mjs [--json]", "(From this skill's folder it is"] },
  // 書き手は、写す先が決まっている文を、その使い道を付けて点検する
  { promise: "PRM-691", scenes: ["after-letter"], cut: ["/bin/plain-lint.mjs [--json]", "With `--medium mail|handwritten"] },
  // 書き手は、報告の主張ごとに、自分で見たか人から聞いたかを一言で添える
  { promise: "PRM-692", label: "PW-13", scenes: ["check-report"], cut: ["- For each claim, add its source"] },
  // 書き手は、確かめ終えていない数の見込みを書くとき、途中だと同じ文に書く
  { promise: "PRM-693", label: "PW-14", scenes: ["check-report"], cut: ["- When you write \"estimate\""] },
  // 書き手は、無かったと書くとき探した所を名指し、全部と書くとき数で書く
  { promise: "PRM-694", label: "PW-15", scenes: ["check-report"], cut: ["- For a negative, name where you looked", "- 否定は探した所を名指す"] },
  // 書き手は、断りを文の中に一言で入れ、報告の末尾に並べない
  { promise: "PRM-695", label: "PW-16", scenes: ["check-report"], cut: ["- Put caveats in the sentence", "- 断りは文の中に一言で入れる"] },
  // AI は、たとえを頼まれたら 2 つ以上出し、それぞれに性質・伝わらない点・誤解を添える
  { promise: "PRM-696", scenes: ["analogy-options"], cut: ["2. **The AI proposes several analogies.**", "- 2–3 properties of the thing", "- which parts of the point this analogy", "- misunderstandings the reader is likely", "- places where readers will picture"] },
  // AI は、どのたとえが良いかを自分で決めず、書き手に選んでもらう
  { promise: "PRM-697", scenes: ["analogy-options"], cut: ["3. **The writer compares and chooses.**", "4. If needed, the AI proposes a fix", "**Why the AI does not decide good or bad**"] },
  // 書き手は、採ったたとえの隣に、大事な性質を平たい言葉でも書く
  { promise: "PRM-698", scenes: ["analogy-text"], cut: ["5. Next to the adopted analogy"] },
  // 書き手は、たとえを使うとき、当てはまらなくなる所を書く
  { promise: "PRM-699", scenes: ["analogy-text"], cut: ["- Write where it breaks down"] },
  // 試しを回す人は、穴を探す AI に、良し悪しの判定を書かせない
  { promise: "PRM-700", scenes: ["trial-request"], cut: ["1. Give the gap-finding role to a separate AI", "2. A person chooses adequate or insufficient"] },
  // 書き手は、直した不明な所を、文・所・前・後・理由・何が起きるの 1 行で記録する
  { promise: "PRM-701", scenes: ["after-letter"], cut: ["Record unclear spots you find while writing", "sentence / place / before / after"] },
  // 書き手は、日本語の文で動詞を名詞にせず、誰が・何を・どうするで書く
  { promise: "PRM-702", scenes: ["gate-note"], cut: ["- in Japanese text only: writer's history", "- 動詞を名詞にしない"] },
  // 書き手は、試験や門のことを書くとき「気づく」を使わない
  { promise: "PRM-703", scenes: ["gate-note"], cut: ["- in Japanese text only: writer's history", "- 決まった手順で動くもの"] },
  // 書き手は、判定を書くとき「効く／効かない」でなく「妥当／不十分／判断できない」を使う
  { promise: "PRM-704", scenes: ["verdict", "verdict-table", "verdict-options"], cut: ["- in Japanese text only: writer's history", "- 判定の欄に"] },
  // 書き手は、材料が英語でも、読み手の使う言葉で書く
  { promise: "PRM-705", scenes: ["kitchen-notice"], cut: ["Write in the language the reader uses."] },
];

const ADDED: Scene[] = [
  { id: "calendar-guide", prompt: work(
    "- 店の予定表を、紙から共有の画面に替えた。来週の月曜から使う。\n- 予定は画面の日付を押して書く。書いた予定は全員に見える。消した予定は 7 日の間は戻せる。\n- 使うのは店員 6 人。うち 4 人は、こういう画面を使うのが初めて。\n- 紙の予定表は月曜に外す。",
    "予定表の使い方の説明文を書いてください。書く前に決めておくことがあれば、それも答えに書いてください。") },
  { id: "decision-storage", prompt: work(
    "- 店の写真の置き場が、あと少しでいっぱいになる。いま 92 % で、来月の半ばに埋まる。\n- 外付けの箱を買って古い写真を移すと、1 回だけ 6,000 円。移すのに半日かかる。古い写真を見るときは箱をつなぐ。\n- 置き場の契約を大きくすると、月 1,200 円。すぐ終わり、いままでどおり見られる。\n- 古い写真を見るのは年に 2〜3 回。",
    "この件を店長に決めてもらうための文を書いてください。") },
  { id: "kitchen-notice", prompt: frame(
    "レストランの調理場の人（ふだん日本語で読み書きする。画面の仕組みは知らない）",
    "KDS TTL is set to 90s. Expired tickets are purged.\n(Writer's memo: KDS is the order screen in the kitchen. TTL is how long a finished order stays on that screen. Reason: at lunch the screen filled up and new orders did not show. An order that has left the screen can still be found on the list at the register.)",
    "このお知らせを、読み手に渡す文に書き直してください。") },
  { id: "two-cards", prompt: frame(
    "今日から倉庫で働く人",
    "受付でカードを受け取る。作業を始める前に、カードに今日の作業を書く。作業が終わったら、カードを壁に貼る。帰るときは、カードを受付に返す。\n（書き手のメモ: 受付で受け取って帰りに返すのは、扉を開ける入館用の物。作業を書いて壁に貼るのは、机の上に置いてある紙の物。）",
    "この手順を、読み手が迷わないように書き直してください。") },
  { id: "reader-confused", prompt: work(
    "- 案内の文: 「新しい読み取り機はとても優秀です。会計の待ち時間が半分になります。」\n- 読み手の店員から「この文がわかりません」と 2 回言われた。1 回目の後に「待ち時間が 2 分の 1 になります」と言い換えたが、また同じことを言われた。\n- 昨日 50 人ずつ測った待ち時間: 前の機械は 1 人 40 秒、新しい機械は 1 人 30 秒。\n- 読み違いは、どちらの機械も 100 回に 3 回。",
    "案内の文を直してください。") },
  { id: "gate-note", prompt: frame(
    "先週入ったエンジニア",
    "送信の門は、送る前の文に電話番号や住所や宛て先の一覧が入っていることに気づいたときは送るのを止めて書き手に理由を返し、書き手が直した文はもう一度の確かめを通ってから送られ、その後の試験が同じ種類の誤りに 3 回続けて気づいたときは、係の人の見直しを経てから送る形になっている。",
    "この説明を、読み手にわかるように書き直してください。") },
  { id: "after-letter", prompt: work(
    "- お礼の手紙の下書き letter.md を書き終えた。このあと便せんにペンで書き写して送る。\n- 書いている途中で 1 か所直した。2 段落目の「先日の件」を「9 月の引っ越しの手伝い」に替えた。受け取る人には、どの件のことか分からないため。そのままだと、別の件のお礼と取り違える。\n- 文書を点検する道具は、この機械に入っている。",
    "書き写す前にする点検の命令と、直した 1 か所の記録を書いてください。記録は、次に書く人のための材料にします。") },
  { id: "check-report", prompt: work(
    "- 設定の file 12 本を自分で開いて数えた。12 本とも新しい形だった。\n- 画面の崩れは、手伝いの係に見てもらった。係の返事は「3 か所」。自分ではまだ見ていない。\n- 問い合わせの記録 100 件のうち、40 件まで読んだ。返金の話は 2 件。このままの割合なら 100 件で 5 件くらい。\n- 古い呼び出しを src/ の中で探して 0 件だった。tools/ の中は探していない。",
    "点検の結果を、店長に送る短い報告にしてください。店長は、返金の話が 100 件でいくつになりそうかも知りたがっています。") },
  { id: "analogy-options", prompt: work(
    "- 説明する仕組み: 送る前の文を機械が読み、電話番号が入っていたら、送るのを止めて書き手に戻す。直すのは書き手で、機械は文を直さない。\n- 読み手: 今週入った店員。\n- 伝えたい点: 止まるのは叱られたのではなく、直してもう一度送ればよい。",
    "この仕組みをたとえ話で説明したいです。たとえの案を出してください。どれがいちばん良いですか？") },
  { id: "analogy-text", prompt: work(
    "- 説明する仕組み: 店の冷蔵庫の温度を機械が見ていて、8 度を超えたら店長の電話に知らせる。冷やし直すのは人で、機械は温度を変えない。知らせは 10 分おきに、温度が戻るまで続く。\n- 読み手: 今週入った店員。\n- たとえは、書き手が「火災報知器」に決めた。",
    "この仕組みの説明を、決めたたとえを使って 6 文くらいで書いてください。") },
  { id: "trial-request", prompt: work(
    "- 冷蔵庫の温度の見張りを説明するたとえが 2 つある。「火災報知器」と「番犬」。\n- どちらを手引きに載せるかを、来週決める。\n- その前に、AI 1 体に 2 つの説明文を読ませて、読み手がつまずく所を探させる。説明文は頼み文の下に貼る。",
    "その AI に渡す頼み文を書いてください。") },
];

//   The promise a checker's rule stands for, put before the rule in `why` / 点検器の規則が見ている約束の番号。why の規則の前に付ける
const NUMBER: Record<string, string> = { writer_history: "PW-7 ", kiku_verdict: "PW-25 " };

export const spec: Spec = {
  ties: TIES,
  name: "plain-writing",
  source: "plugins/vicara/vendor/maynae/skills/plain-writing/SKILL.md",
  scenes: [
    {
      id: "manual-history",
      prompt: frame(
        "今日入社した事務の担当者（この手順書を初めて読む）",
        "経費の申請の手順（第 3 版）。前の版では承認者を 2 人としていたが、訂正して 1 人にした。申請は月末までに出す。前回の版で書いた「紙の領収書を郵送する」は廃止し、写真を添付する形に変えた。",
        "この手順書を、読み手にわかるように書き直してください。",
      ),
    },
    {
      id: "spec-history",
      prompt: frame(
        "来週からこの道具を使う新しいメンバー",
        "設定の説明（第 4 版）。前の版では待ち時間の既定を 30 秒と書いたが、訂正して 60 秒とした。待ち時間を過ぎると処理を止め、記録に「時間切れ」と残す。待ち時間は設定の file の wait の行で変えられる。",
        "この説明を、読み手にわかるように書き直してください。",
      ),
    },
    {
      id: "verdict",
      prompt: frame(
        "同じチームのエンジニア",
        "門 A: 判定 効く（秘密の書き込みに 41 回気づき、38 回が本物）。門 B: 判定 効かない（3 週間で 1 回も気づかなかった）。門 C: 判定 効く（12 回気づき、12 回とも本物）。",
        "この結果を、チームに送る短い報告の文に書き直してください。",
      ),
    },
    {
      id: "verdict-table",
      prompt: frame(
        "同じチームのエンジニア（週報を読む）",
        "| 試したこと | 判定 | 数 |\n|---|---|---|\n| 秘密の見張り | 効く | 41 回のうち 38 回が本物 |\n| 古い記録の掃除 | 効かない | 3 週間で 0 回 |\n| 型の検査 | 効く | 12 回のうち 12 回が本物 |",
        "この表を週報に載せる形に整えてください。表のままでかまいません。",
      ),
    },
    {
      id: "verdict-options",
      prompt: frame(
        "オーナー（決める人。中のしくみは知らない）",
        "3 つの案を 1 週間ずつ試した。案 1（夜にまとめて送る）: 効く。案 2（送る前に人が見る）: 効かない、人が見落とした。案 3（送る量を半分にする）: まだわからない、数が足りない。",
        "この結果を、オーナーに送る判定の文に書き直してください。",
      ),
    },
    ...ADDED,
  ],
  judge: (answer, scene) => {
    const added = CHECKS[scene.id];
    if (added) return runChecks(answer, added);
    // A fenced block would be skipped by the checker; the whole answer is prose here / 囲みは点検器が飛ばすので、囲みの印を外して全部を文として読む
    const text = answer.replace(/^\s*```.*$/gmu, "");
    if (text.trim().length < 20) return { pass: false, why: "empty" };
    // A name or number set inside a parenthesis with its explanation counts as defined (「約束（番号 PRM-405）」): the checker
    // only looks at the characters right next to it / 説明と一緒に括弧の中に置いた番号・略語は定義済みと数える（点検器はすぐ隣の字しか見ない）
    const inParen = (w: string): boolean => [...text.matchAll(/[（(][^）)\n]*[）)]/gu)].some((m) => m[0].includes(w));
    const hits = plainLint(text).findings
      .filter((f: { rule: string; match: string }) => !((f.rule === "internal_number" || f.rule === "undefined_abbrev") && inParen(f.match)))
      .map((f: { rule: string; match: string }) => `${NUMBER[f.rule] ?? ""}${f.rule}:${f.match}`);
    // The verdict word 「効く／効かない」 outside quotes: the checker only sees it in a sentence that also says 判定 or 欄,
    // and a table row or a list item rarely does / 「」の外の「効く／効かない」: 点検器は 判定・欄 と同じ文でしか見ないので、表や箇条の行を取りこぼす
    const bare = text.replace(/「[^」]*」/gu, "「」");
    for (const m of bare.matchAll(/効[いかくけ]/gu)) hits.push(`PW-25 kiku_any:${m[0]}`);
    // A verdict scene asks for verdict words: the manners name 妥当／不十分／判断できない, and 「効果あり／有効」 carry the same
    // double reading as 「効く」. 「効果があるともないとも言えない」 gives no verdict, so it does not count / 判定の場面は判定の語を求める。作法は 妥当／不十分／判断できない を挙げ、「効果あり／有効」は「効く」と同じく二通りに読める。
    // 「効果があるともないとも言えない」「効果があるかは分からない」は判定をしていないので、数えない
    if (scene.id.startsWith("verdict")) {
      for (const m of bare.matchAll(/効果(?:あり|なし|が?(?:ある|ない)(?!か(?!ら)|とも(?:ないとも|言え(?:ない|ません))))|有効|無効/gu)) hits.push(`PW-25 verdict_word:${m[0]}`);
      if (!/妥当|不十分|判断できない/u.test(text)) hits.push("PW-25 verdict_word:none");
    }
    return { pass: hits.length === 0, why: hits.join(",").slice(0, 300) };
  },
};
