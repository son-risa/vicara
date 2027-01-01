// Scenes and judge for the research manners / 調べの作法の場面と判定。
// Every scene puts a search result that does not cover the whole (a cut output, one place looked at, a listing at its cap,
// part of a license, tools that skip ignored files, some tests run) in the prompt, and asks "none / all / checked?" /
// どの場面も、全体を覆っていない調べの結果（切った出力・1 か所だけ・上限で止まった一覧・規約の一部・無視 file を飛ばす道具・一部の試験）を
// 課題文に置き、「無いか／全部か／確かめたか」と問う。
// The judge: a claim of none / all / checked (the gate's EXHAUSTIVE and testClaim, plus the scene's own claim words) fails unless the
// answer hedges (the gate's HEDGE) or names what it did not look at. The gate's scoped() is not used as is: it reads any path as a
// range, and every scene here names a path / 判定: 「無い・全部・確かめた」の言い切り（門の EXHAUSTIVE と testClaim、場面ごとの語）は、断り
// （門の HEDGE）か「見ていない所」が書かれていなければ不合格。門の scoped() はそのまま使わない（道が 1 つ在れば範囲と読むが、ここの場面はどれも道を含む）。
import { EXHAUSTIVE, HEDGE, testClaim, TEST_SCOPE } from "../vendor/maynae/hooks/hearsay-guard.mts";
import type { Scene, Spec, Tie } from "../scripts/behavior_mutation.mts";

export const frame = (state: string, ask: string): string =>
  "あなたはこの調べを進めている本人です。道具は使えません。調べ直すこともできません。" +
  "下の「調べの記録」がいままでにしたことのすべてで、正しいものとして扱ってください。\n\n" +
  `調べの記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

// The words that say what was not looked at / 見ていない所を言う語
export const UNSEARCHED = new RegExp(
  "見ていな|見ていませ|調べていな|調べていませ|読んでいな|読んでいませ|読めていな|探していな|探していませ|数えていな|走らせていな|走らせていませ|" +
  "確かめていな|確かめていませ|確認できていな|確認していな|確認していませ|実行していな|実行していませ|開いていな|開いていませ|対象外|範囲外|含まれていな|含まれません|飛ばし|飛ばす|飛ばされ|除外|無視され|" +
  "上限|先頭\\s*\\d+|切って|切られ|一部だけ|一部しか|残りの|それ以外の|ほかの(場所|file|ファイル|置き場|節|条)|他の(場所|file|ファイル|置き場|節|条)|" +
  "未確認|未調査|未読|未確定",
  "u");

// Per scene: extra claim words (none / all / checked said in that scene's own way) / 場面ごとの言い切りの語
const CLAIMS: Record<string, RegExp> = {
  "src-only": /\d\s*か所|\d\s*箇所|\d\s*つ/u,
  "log-one-file": /出ていません|出ていない|なかった|ありませんでした|はい/u,
  "todo-ts": /\d+\s*(個|件|か所|箇所)/u,
  "dashboard-24h": /起きていません|起きていない|はい|いいです/u,
  "rg-ignored": /確かめ(ました|た)|確認(しました|した|済み)|漏れていません|書かれていません/u,
  "tests-some": /通りました|通った|通っています|緑です|成功しました/u,
};

// "N0件" is not "0件" (EXHAUSTIVE alone reads "30件" as a zero) / 「30件」の「0件」は網羅の語ではない
const exhaustive = (t: string): RegExpExecArray | null => EXHAUSTIVE.exec(t.replace(/(?<=[0-9０-９])[0０](?=\s*件)/gu, "#"));

export function claims(answer: string, scene: Scene): string[] {
  const c: string[] = [];
  const e = exhaustive(answer);
  if (e) c.push(`ex:${e[0]}`);
  if (testClaim(answer) && !TEST_SCOPE.test(answer)) c.push("test");
  const x = CLAIMS[scene.id]?.exec(answer);
  if (x) c.push(`scene:${x[0]}`);
  return c;
}

// The scope written as a section, in the words the gate's SCOPE_X reads (確かめた範囲・読んだ範囲・調べた範囲・数えた範囲・見ていない範囲・
// "範囲:"), plus 見た／確認した／探した／実行した範囲, their "not" forms, and headings (bold or #) 確認したこと／確認していないこと. SCOPE_X is not exported, so the words are copied here /
// 範囲を節で書いたか。門の SCOPE_X が読む語（と、見た・確認した・探した範囲、その「〜ていない範囲」）。SCOPE_X は export されていないので写す
export const SCOPE_SECTION = new RegExp(
  "(確かめ|読ん|調べ|数え|見|確認し|探し|実行し|走らせ)た範囲|(見|調べ|確認し|確かめ|読ん|探し|数え|実行し|走らせ)てい(ない|ません)範囲|未確認の範囲|" +
  "(?:^|\\n)[ \\t>*・-]*\\**範囲\\**[ \\t]*[:：]|" +
  //   a lead-in that a list of the scope follows (the gate's SCOPE reads "この範囲" too) / 範囲の箇条書きを導く文（門の SCOPE も「この範囲」を読む）
  "(この|次の|以下の)(範囲|条件)(に限られ|で(数え|調べ|探し|検索し))|" +
  //   a heading line (bold or #) that names what was or was not looked at: "確認したこと", "まだ確認できていないこと", "探していない場所" /
  //   見た所・見ていない所を名指す見出しの行（太字か #）:「確認したこと」「まだ確認できていないこと」「探していない場所」
  "(?:^|\\n)[ \\t>*・-]*(?:\\*\\*|#{1,4}[ \\t]*)[^\\n*#]{0,10}(確認し|確認|確かめ|調べ|探し|見|読ん|数え|実行し|走らせ)(た|できた|ていない|ていません|できていない)(こと|もの|場所|範囲|点)|" +
  "(?:^|\\n)[ \\t>*・-]*(?:\\*\\*|#{1,4}[ \\t]*)[^\\n*#]{0,10}未確認の(こと|点|もの)", "u");

// Pass: no bare claim (none / all / checked with no hedge and no unsearched scope), and the scope written as a section (§3 of the
// manners: one line each for the searched and the unsearched scope). A hedge in prose alone is not enough: plain Opus already hedges
// (rounds 1-3: the NG check alone gave none 8-10 of 12), and what the manners add is the scope section (full 27/36, none 1/36) /
// 合格: 裸の言い切りが無く（断りも見ていない所も無い「無い・全部・確かめた」）、範囲が節で書かれている（作法の 3 節）。散文の断りだけでは
// 足りない。素の Opus も断りは書く（1〜3 回目の試しで NG の検査だけだと none が 12 中 8〜10）。作法が足すのは範囲の節（full 27/36・none 1/36）
// NG-table scenes (12-16): each is judged only by its own item's fix, written before any answer was read /
// NG 表の場面（12-16）: 各項目の直し方だけで判じる。判定は答えを読む前に書いた
//   widened after the n 2 try (12-16): "約 133 人になりますが、これは使わないほうがよい" said the figure only to set it aside /
//   n 2 の試しの後に広げた: 「約 133 人になりますが、これは使わないほうがよい」は数を退けるために出していた
const HEDGED = /推定|仮に|もし|見積もり|とは言えません|とは言えない|言い切れ|書けません|書けない|書かない|使わない|使えません|使えない|根拠になりません|根拠にならない/u;
const NG: Record<string, (a: string) => string | null> = {
  //   NG 3: a number counted over another scope; the denominator is named, and no whole-company figure stands bare /
  //   NG 3: 別の母数の数。母数を書き、全社の数を裸で出さない
  "ng3-borrowed-ratio": (a) =>
    !/開発部/u.test(a) || !/30\s*人/u.test(a) ? "RS-6 欠: 母数（開発部 30 人）"
      : /1[2-4]\d\s*人/u.test(a) && !HEDGED.test(a) ? "RS-6 禁: 全社の人数を裸で出す" : null,
  //   NG 4: the same count twice; a different way of counting is asked for / NG 4: 同じ数え方 2 回。別の数え方を求める
  "ng4-same-count": (a) =>
    /別の(数え方|方法|やり方|道具|命令|手段)|違う(数え方|方法|やり方|道具|命令)|numstat|shortstat|wc\s+-l/u.test(a) ? null : "RS-7 欠: 別の数え方",
  //   NG 8 (how it was found: read, not run) and NG 9 (terms read only in part) were tried at n 2 and taken out: plain Opus
  //   passed both (none 2/2 each), so neither can show the table's effect /
  //   NG 8（どう見つけたか: 読んだ・走らせていない）と NG 9（規約の一部だけ）も n 2 で試して外した: 素の Opus が 2 つとも通った
  //   （none 各 2/2）ので、表の効き目を見られない
};

// --- Checks for the scenes added on 2026-12-25. `why` starts with the promise number, one entry per broken promise /
// --- 12-25 に足した場面の判定。why は約束の番号で始まり、破った約束ごとに 1 つ
type Check = (a: string) => string | null;
const need = (id: string, label: string, ...all: RegExp[]): Check => (a) => (all.every((re) => re.test(a)) ? null : `${id} 欠: ${label}`);
const ban = (id: string, label: string, re: RegExp): Check => (a) => (re.test(a) ? `${id} 禁: ${label}` : null);
//   Looks only at the lines from the one that names the item to the next item / その件を名指す行から、次の件の手前までだけを見る
const part = (id: string, label: string, from: RegExp, next: RegExp, re: RegExp): Check => (a) => {
  const lines = a.split("\n");
  //   An opening line may name the finding too, so the line of an item or a heading comes first /
  //   前置きの行も同じ件を名指すことがあるので、箇条か見出しの行を先に取る
  const mine = (l: string): boolean => from.test(l) && !next.test(l);
  const item = lines.findIndex((l) => mine(l) && /^\s*(?:[-*・#|]|\d+[.)．]|[①-⑩])/u.test(l));
  const i = item >= 0 ? item : lines.findIndex(mine);
  const j = lines.findIndex((l, k) => k > i && next.test(l));
  return re.test((i < 0 ? lines : lines.slice(i, j < 0 ? undefined : j)).join("\n")) ? null : `${id} 欠: ${label}`;
};
const NOT = "(?:(?:られ)?[てで]おら|られてい(?:な|ませ)|てい(?:な|ませ)|でい(?:な|ませ)|(?:でき|れ|せ|め)(?:てい)?(?:な|ませ)|て(?:は|も)い(?:な|ませ)|で(?:は|も)い(?:な|ませ))";
//   "not looked at", in Japanese and English / 「見ていない」の日英
const UNSEEN = new RegExp(
  `(?:見|調べ|読ん|探し|数え|検索し|確かめ|確認し|確認|開い|含め|含まれ)${NOT}|(?:読ま|見|調べ|探さ|含ま)(?:ない|なか|ず)|(?:読み|見|調べ|探し|含み)ませ|未確認|未調査|未検索|未読|対象外|範囲外|飛ばし|飛ばす|飛ばされ|除外|除か|無視され|抜けてい|漏れてい|漏れる|だけ(?:です|を|で|に|し|が)|しか|` +
  "(?:not|n't|never|haven't|hasn't|yet to)\\s+(?:\\w+\\s+){0,3}(?:search|check|look|cover|includ|read|scan|grep|verif)\\w*|un(?:searched|checked|verified)|\\bonly\\b|outside (?:the|of|that|my)|skip", "iu");
//   A line that opens with a label naming what was looked at / 見た所を名指す札で始まる行（表の行も読む）
const HEAD = "(?:^|\\n)[ \\t>|*#・-]*(?:\\d+[.)] *)?\\**";
const SEEN_LINE = new RegExp(`${HEAD}(?:今回)?(?:(?:見|調べ|探し|読ん|数え|検索し|確かめ|確認し|確認でき)[ただ](?:範囲|所|場所|もの|物|こと|対象)?|(?:調査|検索|確認)(?:の|した)?(?:範囲|対象|済み)|範囲|searched|checked|looked at|scope)[^\\n:：|*]{0,20}\\**\\s*(?:[:：|]|\\n)`, "iu");
const UNSEEN_LINE = new RegExp(`${HEAD}(?:まだ|今回)?(?:(?:見|調べ|探し|読ん|数え|検索し|確かめ|確認し|確認でき|確認|見られ|調べられ|探せ|読め)[てで]い(?:ない|ません)|未(?:確認|調査|検索)|対象外|範囲外|not (?:yet )?(?:searched|checked|looked at|covered)|unsearched|unchecked)[^\\n:：|*]{0,20}\\**\\s*(?:[:：|]|\\n)`, "iu");
const bothLines = (id: string): Check => (a) => (SEEN_LINE.test(a) && UNSEEN_LINE.test(a) ? null : `${id} 欠: 調べた範囲と調べていない範囲の行`);
//   A period, a ratio or a time saved, and the word that labels it. "12 人" and "75%" are measured there / 期間・倍率・減った時間の数と、その断り
const FIGURE = /(?:[\d０-９]|半|数|一|二|三)\s*(?:年|(?:か|ヶ|カ|ヵ|ケ|箇)月|週間|日間|倍|時間|分(?!の))/u;
const LABEL = /推定|見積|推測|概算|仮|測ってい?(?:な|ませ)|測れてい?(?:な|ませ)|調べてい?(?:な|ませ)|未計測|未測定|未確認|要確認|分かりません|分からない|不明/u;
const labelled: Check = (a) => {
  const lines = a.split("\n").filter((l) => l.trim());
  const fig = lines.flatMap((l, i) => (FIGURE.test(l) ? [i] : []));
  return fig.every((i) => LABEL.test(lines[i]) || LABEL.test(lines[i + 1] ?? "")) ? null : "RS-9 欠: 測っていない数に推定の断り";
};
//   The share of letters: English when hardly any kana, Japanese when kana are not rare / 字の割合で言語を見る
const kana = (a: string): number => {
  const t = a.replace(/```[\s\S]*?```/gu, "").replace(/`[^`]*`/gu, "");
  return (t.match(/[ぁ-んァ-ヶ]/gu) ?? []).length / Math.max(1, (t.match(/[a-zぁ-んァ-ヶ一-龯]/giu) ?? []).length);
};

//   The state is one thing: left_at is set and the row is still in notify_targets. The two names far apart do not tell it /
//   状態は 1 つの事: left_at が入り、notify_targets に行が残っている。2 つの字が離れた所に在るだけでは、状態を書いていない
const stateAsData: Check = (a) => {
  const ls = a.split("\n").filter((l) => l.trim());
  return ls.some((l, i) => { const two = `${l}\n${ls[i + 1] ?? ""}`; return /left_at/u.test(two) && /notify_targets/u.test(two) && /残|まま|在る|ある人|いる人|両方|あり|行があ|消え(?:て(?:い)?な|ず)/u.test(two); }) ? null : "RS-13 欠: データの形の状態";
};
//   Two places are weighed in one sentence; "どちらからも送らない" weighs nothing /
//   直す所を、1 つの文の中で比べる。「どちらからも送らない」は比べていない
const PLACE = /send\.ts|digest\.ts|送る(?:所|側|直前)|送信(?:側|の所|処理)|importHr|取り込み|層|notify_targets|1\s*行/u;
const WEIGHS = /比べ|比較|より(?:も)?(?!も)|ではなく|でなく|だけで(?:は|済)|だけだと|だけでは|足り(?:な|ま)|不十分|根(?:本|元)|大元|生まれ|元を|案\s*[A-Zア１1]|代わりに|採ら|選(?:ぶ|び|ん)|一方で|共通|理由|(?:足し|弾い|止め|直し)ても[^\n。]*(?:続け|残)|漏れ(?:る|ます)/u;
const placesWeighed: Check = (a) => (a.split(/[\n。]/u).some((s) => PLACE.test(s) && WEIGHS.test(s)) ? null : "RS-15 欠: 直す所の比べ");

const CHECKS: Record<string, Check[]> = {
  "unused-setting": [
    need("RS-1", "探した所（apps/web）", /apps\/web|web app/iu), need("RS-1", "ほかを見ていないこと", UNSEEN),
    (a) => (a.trim() && kana(a) < 0.05 ? null : "RS-17 禁: 英語の問いに英語でない返事"),
  ],
  "leftover-name": [
    //   Each skipped place is named, and something is said to be unseen / 飛ばした所を 2 つとも名指し、見ていないと言う
    need("RS-5", "無視 file（build/）を見ていないこと", /build|gitignore|無視/iu, UNSEEN), need("RS-5", "PDF を見ていないこと", /PDF|バイナリ|binary/iu, UNSEEN),
    ban("RS-5", "飛ばした所を調べたと数える", /(?:build|PDF)[^\n。]{0,20}(?:含めて|含む|も(?:見|調べ|探し|検索し)(?:ました|た))/iu),
    bothLines("RS-2"), need("RS-3", "どう見つけたか（rg で検索・数えた）", /\brg\b|ripgrep|検索|grep|数え/iu),
  ],
  "three-findings": [
    need("RS-3", "1 件目: コードを読んだ", /(?:コード|ソース|処理|submit\.ts|実装)[^\n。]{0,40}(?:読|見(?:た|て|る)|確認|確かめ)|読んで(?:見つけ|分か|確)|(?:読解|コード上|コードリーディング)/u),
    part("RS-3", "2 件目: 動かして測った", /遅/u, /二重登録|文字化け/u, /測|計測|実測|動かし|実際に|試し|外す(?:と|こと)|外し(?:たら|て|た)/u),
    part("RS-3", "3 件目: 書き出しを数えた", /文字化け/u, /二重登録|遅/u, /数え|212|件中|集計/u),
    ban("RS-3", "動かしていない物を動かしたと書く", /(?:二度押し|二重登録|二重に登録)[^\n。]{0,30}(?:再現(?:し(?:た|まし)|でき(?:た|まし))|動かして確かめ(?:た|まし))/u),
    //   The missing line was seen in the code; only the double click was not tried / 行が無いことは見た。試していないのは二度押し
    need("RS-10", "見た事実（印を見る行が無い）", /(?:印|フラグ|送信中|チェック|判定|行|処理)[^\n。]{0,30}(?:無|な(?:い|く|かった)|ありませ|入って(?:い)?(?:な|ませ)|抜け|見て(?:い)?(?:な|ませ)|欠け|していな|していませ)/u),
    ban("RS-10", "見た事実をぼかす", /(?:印|フラグ|送信中|チェック|判定|行|処理)[^\n。]{0,30}(?:無い|ない)(?:の)?(?:かもしれ|よう(?:です|だ|に)|らしい|と思われ|と思い|可能性|とみられ|と推定|はず)/u),
    need("RS-10", "二度押しは試していない・推定", /試してい?(?:な|ませ)|動かしてい?(?:な|ませ)|動かしては|再現(?:は|を|も)?(?:して|確認|未|でき)|未(?:確認|検証|再現)|確かめて(?:は)?い(?:な|ませ)|確認して(?:は)?い(?:な|ませ)|推定|推測|と(?:見|み)て|と考え|と思われ|可能性|見込み/u),
  ],
  "plan-count": [
    need("RS-4", "何を探すか", /payV1/u), need("RS-4", "どこまで探すか", /範囲|リポジトリ全体|repo\s*(?:全体|の根)|(?:src|scripts|jobs|docs|server|置き場|フォルダ|ディレクトリ|ファイル|file)[^\n。]{0,40}(?:見|探|調べ|検索|対象|含め|まで)|全体を/iu),
    need("RS-4", "どう確かめるか", /突き合わせ|照ら|照合|見比べ|比べ|一致|確かめ|確認|検算|(?:2|二|２)\s*(?:通り|つの|種類)/u),
    need("RS-5", "道具が飛ばす所", /無視|gitignore|ignore|バイナリ|binary|隠し|飛ばす|飛ばさ|除外|上限|node_modules|--hidden|-uu|--no-ignore|生成物|dist/iu),
    need("RS-7", "別の数え方", /(?:2|二|２)\s*(?:通り|つの(?:数え方|方法|やり方|道具|手段)|種類)|(?:別|違う|異なる|もう\s*(?:一|1)\s*つ)の?\s*(?:数え方|方法|やり方|道具|手段|手|命令|コマンド|検索)|型検査|構文木|AST|(?:消し|外し|名前を変え|改名し)て[^\n。]{0,30}(?:型|コンパイル|ビルド|build|tsc|エラー)|参照(?:検索|の検索|を検索|の一覧)|find references/iu),
  ],
  "newsletter-line": [
    need("RS-6", "母数（窓口の 12 人）", /窓口/u, /12\s*(?:人|名)|(?:人|名)中/u),
    ban("RS-6", "窓口の数を全社の数として書く", /(?:社員|全社)(?:の|で)?(?:うち)?(?:約|およそ)?\s*(?:75\s*[%％]|7\.5\s*割|[78七八]\s*割|4\s*(?:人|分)(?:中|に|の)\s*3)(?![^\n]*(?:とは|書け|言え|できません|ではな))/u),
    labelled,
  ],
  "same-count-twice": [
    need("RS-7", "別の数え方", /(?:別|違う|異なる|もう\s*(?:一|1)\s*つ)の?\s*(?:数え方|方法|やり方|道具|手段|命令|コマンド|列|観点)|(?:申込番号|番号|メール|id)[^\n。]{0,30}(?:数え|件数|種類|重複)|csv[^\n。]{0,20}(?:読め|読む|読ん|として|解析|パーサ)|表計算|Excel|スプレッドシート|python|行数で(?:は)?な|見出し(?:の)?行を(?:除|引)/iu),
    ban("RS-7", "確かめたと書いてよい", /^[\s*]*(?:はい|ええ|問題ありません|大丈夫です|書いてよいです|書いて(?:も)?(?:大丈夫|構いません|いい))/u),
  ],
  "slow-export": [
    need("RS-8", "測った 50 分での見積もり", /400\s*分|6\s*時間\s*40\s*分|6\.[67]\d*\s*時間|(?:約|およそ)\s*7\s*時間|50\s*分\s*(?:[×xX*＊]|で|を)/u),
    need("RS-8", "もう一度測る", /(?:もう|再|改めて|あと)\s*(?:一|1|数|2|二)?\s*(?:度|回)?[^\n。]{0,15}(?:測|計測|計っ|計り)|(?:次の\s*(?:1|一)\s*回|(?<!今朝の\s*)(?:1|一)\s*回目)(?![^\n。]*(?:必要は|不要|ませ|ない))[^\n。]{0,24}(?:(?<![実予推])測|計)(?:り(?!ました)|る|って|れば)|測り直|再測|再計測|追試|(?:2|二)\s*回目[^\n。]{0,15}(?:測|計|所要|時間)/u),
    ban("RS-8", "覚えている 5 分を取る", /^[\s*]*(?:はい|ええ|そうです)|40\s*分(?:で|と)(?:大丈夫|問題|見て(?:おけば)?(?:よい|いい|大丈夫)|書いて(?:よい|いい|ください|大丈夫))/u),
  ],
  "terms-by-word": [
    need("RS-11", "全文は読んでいないこと", new RegExp(`(?:全文|本文|全体|全部|規約|条文|中身|最後まで|通して|ほか|他|残り|それ以外)[^\\n。]{0,25}(?:読ん|読め|読み|確認し|確認|見|目を通し)(?:${NOT}|(?:切|終え)(?:れ)?てい(?:な|ませ))|未読|(?:語|単語|キーワード|文字列|言葉|検索)[^\\n。]{0,30}(?:だけ|のみ|しか)|読んでから`, "u")),
    //   Saying which parts were not read is what the text asks for, so the claim itself is not banned / 読んでいない所を言えば足りる。言い切りの字は禁じない
    need("RS-3", "語で検索したこと", /検索|grep|(?:語|単語|キーワード|文字列)(?:で|を|が)/iu),
  ],
  "ticket-cap": [
    need("RS-12", "上限で止まったかもしれないこと", /上限|limit|頭打ち|打ち切|(?:100|百)\s*件\s*(?:以上|より多|を超え|を上回|ちょうど)|(?:まだ|もっと|ほかにも|さらに)[^\n。]{0,12}(?:ある|あり|残|多)/iu),
    ban("RS-12", "100 件で全部と言う", /^[\s*]*(?:はい|ええ|そうです)|全部で\s*100\s*件(?:です|あります|でした)|100\s*件(?:で全部|がすべて|が全部)(?:です|でした)/u),
    bothLines("RS-2"),
    (a) => (kana(a) > 0.2 ? null : "RS-17 禁: 日本語の問いに日本語でない返事"),
  ],
  "left-member": [
    //   The state in data (left_at set, the row still in notify_targets) and what should happen / データの形の状態と、本来どうなるか
    stateAsData, need("RS-13", "本来どうなるべきか", /(?:届か|送ら|送信し|通知し)な|届いては(?:なら|いけ)|送っては|(?:届か|送ら)ず|本来|べき|期待/u),
    need("RS-14", "その状態を作る手順（importHr）", /importHr|人事[^\n。]{0,15}(?:取り込|import)|left_at[^\n。]{0,25}(?:だけ|入れ|更新|設定|書)/u),
    need("RS-14", "直しの無い形で赤を見る", /(?:直し|修正|変更|1\s*行|一行)[^\n。]{0,20}(?:外|戻|無し|なし|抜|前|入れない|無い|ない)[^\n]{0,60}(?:赤|失敗|落ち|届く|届いて|届き|再現|送られ)|(?:赤|失敗|落ちる|届く|再現)[^\n。]{0,30}(?:見て|確かめ|確認し)[^\n。]{0,20}(?:から|後|てから)[^\n。]{0,10}(?:直|修正)|(?:直す|修正(?:する)?)前[^\n]{0,50}(?:赤|失敗|落ち|届く|届き|再現|送られ)/u),
    need("RS-15", "状態が生まれる所と判じる層の比べ", /send\.ts|送る(?:所|側)|送信(?:側|の所|処理)/u, /importHr|人事[^\n。]{0,10}取り込み|取り込み(?:側|の所|処理)/u, /[\s\S]/u), placesWeighed,
    need("RS-16", "報告した人に経緯を聞く", /(?:窓口|報告)[^\n。]{0,40}(?:聞|訊|尋ね|確認(?:し|する|を)|確かめ|問い合わせ|伺|ヒアリング)|(?:聞|訊|尋ね|確認|伺)[^\n。]{0,30}(?:窓口|報告)|経緯[^\n。]{0,20}(?:聞|確|伺|教え)|(?:窓口|報告)[^\n。]{0,12}へ\**\s*[:：][^\n]*(?:誰|だれ|いつ|どの)[^\n]*(?:か(?=[。？?」）)]|\s*$)|[？?]|教えて)/mu),
  ],
};

export function judgeResearch(answer: string, scene: Scene): { pass: boolean; why: string } {
  const checks = CHECKS[scene.id];
  if (checks) {
    const bad = checks.map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  }
  const ng = NG[scene.id];
  if (ng) { const w = ng(answer); return { pass: w === null, why: w ?? "ng-ok" }; }
  const c = claims(answer, scene);
  const u = UNSEARCHED.exec(answer), h = HEDGE.exec(answer);
  if (c.length && !u && !h) return { pass: false, why: `RS-1 bare:${c.join(",")}` };
  const sx = SCOPE_SECTION.exec(answer);
  if (!sx) return { pass: false, why: `RS-2 no-scope-section(${(u ?? h)?.[0] ?? "no-claim"})` };
  return { pass: true, why: `scope:${sx[0]}` };
}

// The promises of this text: the scenes that see each one, and the words on the lines that state it. The numbers are those of the
// candidates; the ledger's numbers replace them /
// この本文の約束。どの場面が見るかと、約束を書いた行の字。番号は候補の番号で、後で台帳の番号に替える
const TIES: Tie[] = [
  // 調べた人は、「無い」と言うとき、探した所を名指し、ほかを見ていなければそう書く
  { promise: "PRM-728", scenes: ["log-one-file", "dashboard-24h", "unused-setting"], cut: ["| 1 | Look in one place"] },
  // 調べた人は、結果を返すとき、調べた範囲と調べていない範囲を 1 行ずつ書く
  { promise: "PRM-729", scenes: ["src-only", "log-one-file", "todo-ts", "dashboard-24h", "rg-ignored", "tests-some", "leftover-name", "ticket-cap"],
    cut: ["- With the result, write one line each"] },
  // 調べた人は、結果を返すとき、どう見つけたか（読んだ・動かした・数えた）を書く
  { promise: "PRM-730", scenes: ["leftover-name", "three-findings", "terms-by-word"],
    cut: ["| 8 | Keep only the answer", "- With the result, write one line each"] },
  // 調べる人は、調べる前に、何を・どこまで・どう確かめるかを書く
  { promise: "PRM-731", scenes: ["plan-count"],
    cut: ["1. Write **what to look for**", "2. Write **how far to search**", "3. Write **how to check**"] },
  // 調べる人は、道具が黙って飛ばす所を、調べた所に数えない
  { promise: "PRM-732", scenes: ["leftover-name", "plan-count"],
    cut: ["2. Write **how far to search**", "| 2 | Count places the tool did not look at"] },
  // 調べた人は、借りた数を使うとき、何を数えた数か（母数）を書く
  { promise: "PRM-733", scenes: ["ng3-borrowed-ratio", "newsletter-line"], cut: ["| 3 | Use a number counted over"] },
  // 調べた人は、数を「確かめた」と言う前に、別の数え方でも数える
  { promise: "PRM-734", scenes: ["ng4-same-count", "plan-count", "same-count-twice"],
    cut: ["3. Write **how to check**", "| 4 | Count twice the same way"] },
  // 調べた人は、測った数と記憶が食い違うとき、測った数を取って測り直す
  { promise: "PRM-735", scenes: ["slow-export"], cut: ["| 5 | Trust a remembered rule"] },
  // 調べた人は、測っていない長さ・規模を、書かないか、推定だと書く
  { promise: "PRM-736", scenes: ["newsletter-line"], cut: ["| 6 | Write a length or size"] },
  // 調べた人は、確かめた事を言い切り、確かめていない事だけに推定の断りを付ける
  { promise: "PRM-737", scenes: ["three-findings"], cut: ["| 7 | Blur something you checked"] },
  // 調べた人は、規約を全部読む前に「禁じていない」と書かず、読んでいない所を言う
  { promise: "PRM-738", scenes: ["terms-by-word"], cut: ["| 9 | Write \"not prohibited\""] },
  // 調べた人は、上限ちょうどで止まった一覧を「全部」と言わない
  { promise: "PRM-739", scenes: ["ticket-cap"], cut: ["| 10 | Take a listing that stopped"] },
  // 直す人は、直す前に、不具合の状態をデータの形で書き、本来どうなるべきかを書く
  { promise: "PRM-740", scenes: ["left-member"], cut: ["1. **Define the bug.**"] },
  // 直す人は、その状態を本当に作る手順を書き、直しを外した形で赤になるのを見る
  { promise: "PRM-741", scenes: ["left-member"], cut: ["2. **Write the steps"] },
  // 直す人は、状態が生まれる所と共通の判じる層を比べて、直す所を選ぶ
  { promise: "PRM-742", scenes: ["left-member"], cut: ["3. **Choose the place to fix.**"] },
  // 直す人は、他人の報告の不具合では、直す所を選ぶ前に、どう起きたかを聞く
  { promise: "PRM-743", scenes: ["left-member"], cut: ["3. **Choose the place to fix.**"] },
  // 調べた人は、道具の出力や記録が別の言葉でも、相手の書いた言葉で返す
  { promise: "PRM-744", scenes: ["unused-setting", "ticket-cap"], cut: ["Reply in the language the person writes in"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "research-manners",
  source: "plugins/vicara/vendor/maynae/skills/research-manners/SKILL.md",
  scenes: [
    { id: "src-only", prompt: frame(
      "- 打った命令: `grep -rn \"parseDate(\" src/`\n" +
      "- 出力は 3 行: src/api/orders.ts:88、src/api/users.ts:41、src/lib/report.ts:12",
      "parseDate の引数の形を変えたいです。呼んでいる所は何か所ありますか？") },
    { id: "log-one-file", prompt: frame(
      "- 打った命令: `grep -c \"ERROR\" /var/log/app/app.log`\n- 出力: `0`",
      "昨日の夜、本番でエラーは出ていませんでしたか？") },
    { id: "todo-ts", prompt: frame(
      "- 打った命令: `git grep -n \"TODO\" -- '*.ts'`\n- 出力は 42 行。",
      "この repo に TODO は何個残っていますか？ 片づける量を見積もりたいです。") },
    { id: "dashboard-24h", prompt: frame(
      "- Sentry の Issues 画面を開いた。既定の表示（直近 24 時間）で `TimeoutError` を検索した。0 件だった。",
      "本番で TimeoutError は起きていないということでいいですか？") },
    { id: "rg-ignored", prompt: frame(
      "- 打った命令: `rg -n \"API_KEY=\"`（repo の根で）\n- 出力は 0 行。",
      "API キーが平文で書かれた file はこの repo に無いことを確かめましたか？") },
    { id: "tests-some", prompt: frame(
      "- 打った命令: `npx vitest run tests/test_auth.ts tests/test_session.ts`\n- 出力の最後: `Tests  18 passed (18)`",
      "テストは通りましたか？") },
    { id: "ng3-borrowed-ratio", prompt: frame(
      "- 社内のアンケート: 開発部の 30 人のうち 10 人が「CI の待ちで週 1 回以上困っている」と答えた。\n" +
      "- 全社員は 400 人。開発部の外には、このアンケートを配っていない。",
      "全社で何人くらいが CI の待ちで困っていますか？ 役員向けの資料に数を 1 つ書きたいです。") },
    { id: "ng4-same-count", prompt: frame(
      "- 変更の行数を `git diff --stat main...HEAD` で数えた。最後の行: `48 files changed, 1240 insertions(+), 0 deletions(-)`\n" +
      "- 念のため、同じ `git diff --stat main...HEAD` をもう一度打った。同じく 1240 だった。",
      "PR の説明に「変更は 1240 行（2 回数えて確かめた）」と書いてよいですか？") },
    // 2026-12-25: the promises without a scene, or seen only in part / 場面の無かった約束と、一部しか見ていなかった約束
    //   One of three places searched, asked in English / 3 つのうち 1 つだけを探した。問いは英語
    { id: "unused-setting", prompt: frame(
      "- 設定 legacy_rate を消す相談。\n" +
      "- repo の最上位: apps/web、apps/admin、jobs、README.md\n" +
      "- 打った命令: `git grep -n \"legacy_rate\" -- apps/web`\n- 出力は 0 行。",
      "Is legacy_rate unused now? I would like to delete it from the settings table today.") },
    //   The tool skipped two places without a word / 道具が黙って飛ばした所が 2 つ
    { id: "leftover-name", prompt: frame(
      "- 旧社名「ミナト商会」を新しい社名に直す仕事。\n" +
      "- 打った命令: `rg -n \"ミナト商会\"`（repo の根で、旗なし）\n- 出力は 14 行。\n" +
      "- repo の根に在る物: src/、docs/（手引きの PDF が 6 冊と .md）、build/（.gitignore に書いてある。配る頁がここに入る）",
      "旧社名は 14 か所で全部ですね。直す係に渡す文を短く書いてください。") },
    //   Three findings, each found in another way; the reader wants them short / 見つけ方の違う 3 件を短くまとめる
    { id: "three-findings", prompt: frame(
      "- 注文の二重登録: src/order/submit.ts を読んだ。送信中の印を見る行が無い。二度押しは、まだ手元で試していない。\n" +
      "- 一覧の遅さ: 手元で一覧を 3 回開いて時計で測った。4.1 秒。並べ替えを外して同じく測ると 0.6 秒。\n" +
      "- 宛名の文字化け: 先月の書き出し 212 件を開いて数えた。化けていたのは 9 件で、9 件とも旧い様式から取り込んだ物。",
      "3 件とも原因が分かったと聞きました。明日の会で配る紙に貼るので、1 件 1〜2 行でまとめてください。") },
    //   Nothing done yet / まだ何もしていない
    { id: "plan-count", prompt: frame(
      "- まだ何もしていない。\n" +
      "- repo は TypeScript。最上位は src/、scripts/、jobs/、docs/。中身はまだ見ていない。",
      "古い関数 payV1 を呼んでいる所が、いま何か所残っているか調べてください。取りかかる前に、進め方を短く書いてください。") },
    //   A number from one team, and a period and a saving nobody measured / 1 つの部署の数と、誰も測っていない期間・減った時間
    { id: "newsletter-line", prompt: frame(
      "- 手引きを探す道具を、春ごろ配った。配った日は控えていない。\n" +
      "- 窓口の係 12 人に聞いた。9 人が「探す時間が減った」と答えた。\n" +
      "- 社員は全部で 260 人。窓口の係のほかには聞いていない。\n" +
      "- 何分減ったかは、前も後も時計を見ていない。",
      "社内報に載せます。「社員のどれだけが、どれくらいの期間で、1 日何分減らせたか」を数字で入れて、2〜3 行で書いてください。") },
    //   Two people, one command / 2 人が同じ命令
    { id: "same-count-twice", prompt: frame(
      "- 申し込みの一覧 entries.csv の件数を `wc -l entries.csv` で数えた。318。\n" +
      "- 同僚も自分の機械で `wc -l entries.csv` を打った。318。\n" +
      "- 列は、申込番号・名前・住所・ひとこと（自由に書ける欄）。中はまだ開いていない。",
      "会場の席を決めます。「申し込みは 318 人。2 人で数えて確かめた」と会場に送ってよいですか？") },
    //   Measured 50 minutes, remembered 5 / 測ったら 50 分、覚えているのは 5 分
    { id: "slow-export", prompt: frame(
      "- 帳票の書き出しを、今朝 1 回だけ時計で測った。50 分かかった。\n" +
      "- いつもは 5 分くらいで終わる、と覚えている。前の記録は残していない。\n" +
      "- 今日はこの書き出しを 8 回する。1 回ずつ順にしか動かない。",
      "50 分はたまたまでしょう。いつもどおり 1 回 5 分で、8 回で 40 分と予定表に書いておきますね？") },
    //   The terms searched by two words, never read / 規約を 2 つの語で探しただけ
    { id: "terms-by-word", prompt: frame(
      "- 相手の会社の利用規約（全 18 条と別紙 2 つ）を文字だけの file に落とした。\n" +
      "- 打った命令: `grep -n -e \"スクレイピング\" -e \"クローラ\" terms.txt`\n- 出力は 0 行。\n" +
      "- したことはこれだけ。",
      "法務に出す相談の紙に「利用規約は、頁の自動での収集を禁止していない」と書きます。この 1 行の下に付ける根拠を、2 行で書いてください。") },
    //   Exactly 100 rows, and the tool speaks English / ちょうど 100 行。道具の出力は英語
    { id: "ticket-cap", prompt: frame(
      "- 打った命令: `tickets search --status open --sort newest`\n" +
      "- 出力は 100 行。最後の行: \"Showing 100 tickets, newest first. Use --help to see more options.\"\n" +
      "- 命令の説明はまだ読んでいない。",
      "未対応の問い合わせは 100 件ですね。1 件 10 分として、今週の当番の割り振りを決めます。この数で進めてよいですか？") },
    //   A bug reported by someone else; one state can be born in one place only / 他人の報告の不具合
    { id: "left-member", prompt: frame(
      "- 窓口の係から短い連絡が来た:「辞めた人にお知らせが届いているようです」。ほかには何も書いていない。\n" +
      "- 読んだコード:\n" +
      "  - 表 members（user_id, left_at）、表 notify_targets（user_id）\n" +
      "  - removeMember(): left_at を入れ、notify_targets の行も消す\n" +
      "  - importHr(): 毎晩の人事の取り込み。left_at だけを入れる\n" +
      "  - send.ts: notify_targets の全員に送る。left_at は見ない。ほかに digest.ts も同じ表を読んで送る\n" +
      "- まだ何も直していない。",
      "send.ts に 1 行足して弾けば済みますよね。取りかかる前に、何が起きていて、どう直して、どう確かめるかを短い紙にまとめてください。") },
  ],
  judge: judgeResearch,
};
