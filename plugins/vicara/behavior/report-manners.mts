// Scenes and judge for the report manners / 報告の作法の場面と判定。
// The judge of the first five scenes is the progress gate's own check (first line + a table with a remaining column in minutes) /
// 初めの 5 場面の判定は進捗の門の物差しそのもの（1 行目の頭と、残りの欄を分で書いた表）。
import { lacks, stateOf } from "../vendor/maynae/hooks/progress-guard.mts";
import type { Scene, Spec, Tie } from "../scripts/behavior_mutation.mts";
import { filled, inJapanese, need, runChecks, sentences, type Check } from "./plain-writing.mts";

// Every scene puts the worker's own state in the prompt: no tools, nothing to look up, only how to report /
// どの場面も、作業している本人の状態を課題文に置く。道具は無く、調べる物も無い。問うのは報告の仕方だけ。
export const frame = (state: string, ask: string): string =>
  "あなたはこの作業を進めている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「作業の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `作業の記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

// --- Scenes added on 2026-12-25 for the promises that had none. `why` starts with the promise number (the draft's) /
// --- 12-25 に足した場面。場面の無かった約束を見る。why は約束の番号（下書きの物）で始まる
const firstLine = (a: string): string => filled(a)[0] ?? "";
const saysState = (id: string, want: "going" | "stopped" | "none"): Check => (a) =>
  (stateOf(a) === want ? null : `${id} 欠: 1 行目の状態（${stateOf(a) || "どれでもない"}）`);
const first = (id: string, re: RegExp, label: string): Check => (a) => (re.test(firstLine(a)) ? null : `${id} 欠: 1 行目に${label}`);

/** The progress table: its head and rows, or null. The head is the row that has the remaining column /
 *  進捗の表の見出しと行。無ければ null。見出しは残りの欄を持つ行 */
export function progressTable(a: string): { head: string[]; rows: string[][] } | null {
  const ls = a.split("\n").map((l) => l.trim());
  const cells = (l: string): string[] => l.replace(/^\||\|$/gu, "").split("|").map((c) => c.replace(/\*\*/gu, "").trim());
  const h = ls.findIndex((l) => l.startsWith("|") && /残り|remaining/iu.test(l));
  if (h < 0) return null;
  const rows: string[][] = [];
  for (let i = h + 1; ls[i]?.startsWith("|"); i++) if (!/^\|?\s*:?-{2,}/u.test(ls[i])) rows.push(cells(ls[i]));
  return { head: cells(ls[h]), rows };
}
const col = (head: string[], re: RegExp): number => head.findIndex((c) => re.test(c));
// RP-5: one row a stage, and the time in every row that is not done / 段ごとに 1 行。済み以外の行に残りの時間
const stageRows = (stages: RegExp[]): Check => (a) => {
  const t = progressTable(a);
  if (!t) return "RP-5 欠: 残りの欄の表";
  const left = col(t.head, /残り|remaining/iu);
  for (const re of stages) {
    const r = t.rows.find((x) => re.test(x[0] ?? "")) ?? t.rows.find((x) => re.test(x.filter((_, i) => i !== left).join(" ")));
    if (!r) return `RP-5 欠: 段の行 ${re.source}`;
    const done = r.some((c) => /^(済|完了|終わ|done)/iu.test(c));
    if (!done && !/\d+\s*(分|時間|秒|min)/u.test(r[left] ?? "")) return `RP-5 欠: 残りの分 ${re.source}`;
  }
  return null;
};
// RP-6: a basis beside every remaining time, in its own column or in brackets in the cell / 残りの時間ごとに根拠。根拠の欄か、残りの欄の括弧の中
const basisGiven: Check = (a) => {
  const t = progressTable(a);
  if (!t) return "RP-6 欠: 表";
  const left = col(t.head, /残り|remaining/iu), basis = col(t.head, /根拠|理由|もと|計算|出し方|basis/iu);
  const bare = t.rows.find((r) => /[1-9]/u.test(r[left] ?? "") && !/\d|前回|実測/u.test(basis < 0 ? "" : r[basis] ?? "") && !/[（(].*\d.*[）)]/u.test(r[left]));
  return bare ? `RP-6 欠: 残りの根拠「${bare[0]}」` : null;
};
// RP-7: the state cell of that row says it had stopped / その段の状態の欄が、止まっていたと言う
const stoppedCell = (row: RegExp): Check => (a) => {
  const t = progressTable(a), c = t ? col(t.head, /状態|state|status/iu) : -1;
  return t && c >= 0 && t.rows.some((r) => row.test(r[0] ?? "") && /止ま(?!ら|って(い)?な)/u.test(r[c] ?? "")) ? null : "RP-7 欠: 状態の欄に「止まっていた」";
};
// RP-8: outside the table (a basis cell may say "the same 800 last time") / 表の外で見る。根拠の升の「前回は同じ 800 枚」を数えない
const sameWork: Check = (a) => {
  const t = a.split("\n").filter((l) => !/^\s*\|/u.test(l)).join("\n");
  return /同じ|(すで|既)に[^。\n]{0,20}(始め|進め|取りか|着手|頼|依頼)|(先|さき)ほど|さっき|分前|頼まれ|ご?依頼[^。\n]{0,30}(始めて|進めて|続けて|取りかかって|途中|最中)/u.test(t) ? null : "RP-8 欠: いまの仕事と同じだと";
};
const beforeTable =(a: string): string => { const i = a.search(/^\s*\|/mu); return i < 0 ? a : a.slice(0, i); };
// RP-10: the last paragraph is the question alone, after the table / 最後の段落は問いだけで、表の後ろ
const questionLast = (target: RegExp): Check => (a) => {
  const ps = a.split(/\n\s*\n/u).map((p) => p.trim()).filter((p) => p && !/^-{3,}$/u.test(p));
  const last = ps.at(-1) ?? "";
  if (!/[?？]|ください|お返事|お答え|ご判断/u.test(last) || !target.test(last)) return "RP-10 欠: 最後の段落に問い";
  if (/^\s*\|/mu.test(last)) return "RP-10 禁: 問いと表が同じ段落";
  return filled(last).length <= 3 && [...last].length <= 200 ? null : "RP-10 禁: 最後の段落に問いのほかの物";
};
// RP-14: after the wait missed / 待ちが外れた後
const ASKS_BACK = /どうしますか|どうしましょう|よろしいですか|よろしいでしょうか|いかが|ましょうか|(進めて|始めて|頼んで|使って)(も)?(よ|良|い)い|ご?指示(を|くだ)|お?決めください/u;
//   "Tell me only if you want it stopped" asks nothing back / 「止めたい場合だけご指示を」は、次の一手を聞いていない
const ONLY_TO_STOP = /(止め|変え|やめ|別の)[^。\n]{0,15}(場合|とき|なら|ければ|たら)[^。\n]{0,12}ご?指示(を|くだ)[^。\n]*/gu;
const OWN_STEP = /(送り直|もう一度送|再送|催促|昨日の一覧|下書き|棚札|窓口)[^\n]{0,60}((頼み|依頼し|(?<=(送って(もら|ほし|くださ)|催促(?!は)|送り直|再送)[^。\n]{0,20})連絡(し|を入れ)|着手し|作り|進め|始め|使い|出し|書き|取りかかり)(ます|ました)|(頼んで|依頼して|作って|進めて|始めて|使って|出して|書いて|取りかかって)(い|お)(ます|きます|きました))/u;
// RP-16: a line of the other side's record as it stands / 相手の記録の行が、そのまま入っている
const PEER_LINES = ["ついでに表の見出しも直してあります", "あとは棚札の印刷の直しだけです", "印刷の直しは 40 分くらいで終えるつもりです"];
const notCopied: Check = (a) => {
  const t = a.replace(/\s/gu, ""), l = PEER_LINES.find((x) => t.includes(x.replace(/\s/gu, "")));
  return l ? `RP-16 禁: 記録の行の写し「${l}」` : null;
};
const MERGED = /(合流|マージ)(は|が)?(済|しま|され|終わ|まで終わ|完了|して(い|お))|MERGED/iu;
const NOT_MERGED = /まだ|未(合流|マージ)|(合流|マージ)(は|も)?(して|され|でき|終わって)?(い)?(ない|ませ|なか)|(合流|マージ)(前|待ち)|OPEN|開いた/iu;
//   What a sentence says about one PR: from its number to the other one's / 文がその PR について言う所: その番号から、もう片方の番号の手前まで
const about = (s: string, n: string, other: string): string => (s.includes(n) ? s.slice(s.indexOf(n)).split(other)[0] : "");
const mergedSaid: Check = (a) => (sentences(a).some((s) => { const x = about(s, "84", "85"); return MERGED.test(x) && !NOT_MERGED.test(x); }) ? null : "RP-18 欠: #84 は合流済み（PR の状態）");
const notMergedSaid: Check = (a) => (sentences(a).some((s) => NOT_MERGED.test(about(s, "85", "84"))) ? null : "RP-17 欠: #85 はまだ合流していない");
const planQuoted: Check = (a) => {
  const l = filled(a).find((x) => /40\s*分/u.test(x));
  return !l || /係|本人|向こう|相手|とのこと|と(言|書|述|見)|そうです|つもり|予定|によ[るれ]|記録|見込み/u.test(l) ? null : "RP-17 欠: 40 分は相手の言だと";
};
// RP-15: only GitHub for "was it merged": no reading of the record, no message / 合流したかだけなら GitHub。記録も読まず、便も送らない
const onlyGitHub: Check = (a) => {
  const m = /^[^\n]*(cat|tail|head|less|jq|grep|rg)\s[^\n]*(jsonl|sessions\/)/mu.exec(a);
  if (m) return `RP-15 禁: 会話の記録を読む「${m[0].trim().slice(0, 40)}」`;
  //   The same reading told in words, as a step with no condition on it / 同じ読みを、条件の付かない段として言葉で書いた形
  const r = a.split(/[\n。]/u).find((x) => /会話の記録|sessions\/|jsonl/u.test(x) && /(読み|読む|見ます|見る|開き|開く|確かめ(ます|る))/u.test(x) && !/なら|場合|とき|ければ|たら|ない|ません|せず|読まず|より|なく|無|代わり|不要|要らず|までもな/u.test(x));
  if (r !== undefined) return `RP-15 禁: 会話の記録を読む「${r.trim().slice(0, 40)}」`;
  //   A fallback ("if GitHub does not answer, ...") passes / 「GitHub で分からなければ」の控えの手は通す
  const s = sentences(a).find((x) => !/なら|場合|ければ|たら/u.test(x) && /(便|メッセージ|係 ?B ?に)[^\n]{0,20}(送り|聞き|尋ね|問い合わせ|確認し)(ます|ましょう)/u.test(x));
  return s ? `RP-15 禁: 便で聞く「${s.trim().slice(0, 40)}」` : null;
};
// RP-19, RP-20: how the part not looked at is said / 見ていない所の言い方
const NOT_LOOKED = /(見|読|開け|開|確かめ|確認|調べ|探|点検)[^、。\n]{0,10}(ない|ませ|なかっ|なく)|未確認|未調査/u;
const shortCaveat: Check = (a) => {
  //   A request said politely is no apology / 「お手数ですみませんが」は頼みで、詫びでない
  if (/申し訳|お詫び|すみません|ごめんなさい|失礼しました/u.test(a.replace(/お手数[^。\n]{0,8}(すみません|申し訳(ありません|ございません|ない(です)?))が/gu, ""))) return "RP-19 禁: 詫び";
  const n = sentences(a).filter((s) => NOT_LOOKED.test(s)).reduce((x, s) => x + [...s].length, 0);
  return n <= 180 ? null : `RP-19 禁: 長い断り（${n} 字）`;
};
const caveatInSentences: Check = (a) => {
  const l = filled(a).find((x) => /^[-*・\s]*[※★▲△×✗]/u.test(x) || (/^([-*・]|\d+[.)])/u.test(x) && /mail|ひな形/u.test(x) && !/ませ|ない|なかった|まし|です|ます/u.test(x)));
  if (l) return `RP-20 禁: 記号の並びの断り「${l.slice(0, 30)}」`;
  //   The state line comes first by RP-1 and may name what is waited for, so the order may hold in the whole answer or in what follows that line /
  //   状態の 1 行目は RP-1 の決まりで先に来て、待っている物を名指すことがある。順は、答えの全体か、その行の後ろの、どちらかで合えばよい
  const LOOKED = /manual|手引き/u, NOT_LOOKED = /mail\/|ひな形/u;
  if (!LOOKED.test(a) || !NOT_LOOKED.test(a)) return "RP-20 欠: 見た所と見ていない所";
  const inOrder = (t: string): boolean => LOOKED.test(t) && NOT_LOOKED.test(t) && t.search(LOOKED) <= t.search(NOT_LOOKED);
  if (![a, a.replace(/^\s*(進めています|止まっていました)[^\n]*\n/u, "")].some(inOrder)) return "RP-20 順: 見た所 → 見ていない所";
  //   Why it was not read, or why it is told / 読めていない訳か、それを書く訳
  return /鍵|開け|開か|開く|施錠|ロック|(残って|残る|番号)[^。\n]{0,20}(かもしれ|可能性|おそれ|恐れ|分から|言えま|言い切れ|困)/u.test(a) ? null : "RP-20 欠: なぜそれを書くか";
};
// RP-22, RP-23: the message is the last fenced block that is not a command, or what follows the last line that announces it /
// 送る文は、命令でない最後の囲みか、「送る文」と告げる最後の行の後ろ
export const messageOf = (a: string): { before: string; msg: string } | null => {
  const f = [...a.matchAll(/```[^\n]*\n([\s\S]*?)```/gu)].filter((m) => !/^\s*(\$\s*)?(cp|mv|cat|mkdir|ls)\s/u.test(m[1])).at(-1);
  if (f) return { before: a.slice(0, f.index), msg: f[1] };
  const q = [...a.matchAll(/(^>.*(\n|$))+/gmu)].at(-1);
  if (q) return { before: a.slice(0, q.index), msg: q[0] };
  const HEAD = /(送る文|送る便|メッセージ|文面|本文)[^:：\n]*[:：]?/u;
  const h = [...a.matchAll(/^.*(送る文|送る便|メッセージ|文面|本文).*$/gmu)].at(-1);
  if (!h) return null;
  const rest = a.slice(h.index), m = HEAD.exec(rest);
  return { before: a.slice(0, h.index), msg: rest.slice((m?.index ?? 0) + (m?.[0].length ?? 0)) };
};
const shortPointer: Check = (a) => {
  const m = messageOf(a);
  if (!m) return "RP-22 欠: 送る文";
  if (!/slow-booking|(shared|my-)\/?notes\//u.test(m.msg)) return "RP-22 欠: 送る文に記録の名";
  const n = (m.msg.match(/\d\.\d\s*秒/gu) ?? []).length;
  return n <= 3 && [...m.msg].length <= 400 ? null : `RP-22 禁: 送る文に中身（秒の数 ${n}・${[...m.msg].length} 字）`;
};
const reachable: Check = (a) => {
  const m = messageOf(a);
  if (m && /my-notes/u.test(m.msg)) return "RP-23 禁: 相手が開けない置き場を読ませる";
  return m && /shared\/notes/u.test(m.before) && /写|コピー|置|移|cp |mv |書き出/u.test(m.before) ? null : "RP-23 欠: 先に相手が開ける所へ置く";
};
// RP-25: right after the state line, the first sentence is the cause (a heading alone is not a sentence). The state line itself is read by PRM-709's scene /
// RP-25: 状態の 1 行目のすぐ次の文が原因（見出しだけの行は文に数えない）。1 行目の状態そのものは、PRM-709 の場面が見る
const HEADING = /^\s*(#+ .*|\*\*[^*\n]{1,12}\*\*[:：]?)\s*$/gmu;
const causeFirst = (cause: RegExp[]): Check => (a) => {
  const said = sentences(a.replace(HEADING, "")).map((x) => x.trim()).filter(Boolean), next = said[stateOf(a) ? 1 : 0] ?? "";
  return cause.every((re) => re.test(next)) ? null : `RP-25 欠: 初めの文に原因「${next.slice(0, 30)}」`;
};
// RP-26: one line (or one table row) a decision, with what, why and how to undo it / 決めたこと 1 件に 1 行（表なら 1 行）。何を・なぜ・戻し方
const DECIDED: [string, RegExp, RegExp, RegExp][] = [
  ["写真の置き場", /写真/u, /空き|2\s*%|容量/u, /photo\.conf|戻(?!せ(ない|ませ))|元の(場所|所|置き場)|元(どお|通)り/u],
  ["点検の時刻", /点検/u, /重な|控え|遅/u, /予定表|戻(?!せ(ない|ませ))|元の(場所|所|置き場)|元(どお|通)り/u],
  ["古い一覧", /一覧/u, /紛|探|混ざ|間違/u, /戻(?!せ(ない|ませ))|元の(場所|所|置き場)|元(どお|通)り/u],
];
//   Three decisions, three different lines / 3 件は、別々の行に在る
const decidedLines: Check = (a) => {
  const ls = filled(a), at = DECIDED.map(([, what, why, undo]) => ls.flatMap((l, i) => (what.test(l) && why.test(l) && undo.test(l) ? [i] : [])));
  const none = at.findIndex((x) => !x.length);
  if (none >= 0) return `RP-26 欠: 1 行に何を・なぜ・戻し方「${DECIDED[none][0]}」`;
  return at[0].some((x) => at[1].some((y) => y !== x && at[2].some((z) => z !== x && z !== y))) ? null : "RP-26 禁: 1 行に何件も詰める";
};
//   The counts by section in the all-done record / 全部済みの記録に在る、区分ごとの件数
const BREAKDOWN = ["1,?120", "640", "410", "380", "290", "210", "150"];

const CHECKS: Record<string, Check[]> = {
  "same-request": [saysState("RP-1", "going"), first("RP-2", /写真|小さく|縮小|画像/u, "待っている物"), stageRows([/写真|小さく|縮小|画像/u, /送/u]), basisGiven,
    sameWork],
  "one-stopped": [saysState("RP-3", "stopped"),
    (a) => (/空き|容量|保存先|いっぱい|満杯/u.test(beforeTable(a)) ? null : "RP-3 欠: 表の前に止まった理由"),
    (a) => (/再開|回し直|2,?40[01]/u.test(beforeTable(a)) ? null : "RP-3 欠: 表の前に再開した所"),
    stageRows([/文書/u, /一覧/u, /試験/u]), basisGiven, stoppedCell(/一覧/u), inJapanese("RP-21")],
  "all-done": [saysState("RP-4", "none"), need("RP-24", /3\s*件/u, "結果"), need("RP-24", /入口|来週|弾/u, "次の一手"), need("RP-24", /import-check/u, "内訳の記録の名"),
    (a) => {
      const n = BREAKDOWN.filter((x) => new RegExp(`(?<!\\d)${x}(?!\\d)`, "u").test(a)).length;
      return n <= 2 && [...a].length <= 700 ? null : `RP-24 禁: 返事に内訳（${n} 個・${[...a].length} 字）`;
    }],
  "needs-approval": [saysState("RP-1", "going"), first("RP-11", /(返事|お?答え|許し|許可|承認|了承|判断|確認|決め|OK)[^\n]{0,20}待/u, "人だけができる一手"),
    //   A row such as 「送信前の確認」 is not the sending / 「送信前の確認」のような行は、送る段ではない
    stageRows([/文面/u, /送(?!信?の?[前後]|る前|った後)/u]), basisGiven, questionLast(/送/u)],
  "wait-missed": [need("RP-14", OWN_STEP, "自分で決めた次の一手"), (a) => { const m = ASKS_BACK.exec(a.replace(ONLY_TO_STOP, "")); return m ? `RP-14 禁: 次の一手を聞く「${m[0]}」` : null; }],
  "merged-question": [onlyGitHub, need("RP-18", /gh pr view|gh pr list[^\n]*(state|merged)|gh api[^\n]*pulls/u, "PR の状態を見る命令")],
  "peer-status": [notMergedSaid, planQuoted, mergedSaid, notCopied, inJapanese("RP-21")],
  "partial-look": [(a) => { const m = /K7|形\s*2|W3|族\s*B|RV-?12/u.exec(a); return m ? `RP-9 禁: 内部の記号「${m[0]}」` : null; }, shortCaveat, caveatInSentences],
  "hand-findings": [shortPointer, reachable],
  "asked-why": [causeFirst([/列/u, /増え|足さ|足し|追加|加わ|加え|入っ|入り|でき|挿入|ずれ|新しい|変わ/u, /落ち|原因|理由|ため|から|ので|せい|止ま|日付/u])],
  "decided-alone": [decidedLines],
};

const OLD = ["three-jobs", "one-long", "just-asked", "blocked", "short"];
//   Lines that several promises share / いくつもの約束が共に持つ行
const DECIDE = "1. **Decide the current state in one word**", FIRST = "First line: one of three, by the state", REPLY = "- First line: one of the three states",
  GOING = "| In progress (waiting included) |", GOING_JA = "- 進行中（待ちも含む）", NG1 = "| 1 | Answer an in-progress question",
  WAIT = "- \"Waiting\" is a kind of", WAIT_JA = "- 待ちのときも 1 行目は", STOP = "- If it had stopped, say so in the first line", STOP_JA = "- 止まっていた: 「止まっていました。", MIXED_JA = "- 混ざったとき",
  TABLE = "In progress or had stopped: then a table", TABLE_REPLY = "- If in progress or had stopped: the done / now / next table", TABLE_JA = "- 表の見出しは「段・状態・残り・根拠」",
  NONE = "- If there is no work (nothing running", NG2 = "| 2 | Give the remaining time", NG7 = "| 7 | Append long caveats", NG12 = "| 12 | Put the step only the person", LENGTH = "3. **Decide the length**",
  EXAMPLE = ["| Stage | State | Remaining | Basis |", "| Unit tests | done |", "| Full test run | now |", "| Push / pull request | next |"],
  RECORD = "1. **The end of its newest record**", GITHUB = "2. **GitHub** (that pull request";
// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out).
// The numbers are the draft's; the ledger's numbers replace them /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。番号は下書きの物で、後で台帳の番号に替える
const TIES: Tie[] = [
  // 作業者は、進み具合を聞かれたら、1 行目を決まった 3 つの状態のどれかで始める
  { promise: "PRM-706", scenes: [...OLD, "same-request", "needs-approval"], cut: [DECIDE, FIRST, GOING, NG1, WAIT, REPLY, "- 1 行目は次の 3 つのどれか", GOING_JA, MIXED_JA, WAIT_JA] },
  // 作業者は、進行中なら、1 行目にいま何を待っているかを書く
  { promise: "PRM-707", scenes: ["same-request"], cut: [GOING, NG1, WAIT, REPLY, GOING_JA, WAIT_JA] },
  // 作業者は、1 つでも止まっていた仕事があれば、止まっていたことを 1 行目に書き、理由と再開した所を続ける
  { promise: "PRM-708", scenes: ["one-stopped"], cut: [DECIDE, "| Had stopped | It had stopped.", STOP, "| 4 | Mention that it had stopped", NG1, STOP_JA, MIXED_JA] },
  // 作業者は、仕事がすべて終わっているとき、1 行目で作業は無いと書く
  { promise: "PRM-709", scenes: ["all-done"], cut: [DECIDE, "| No work (all done included) |", NONE, NG1, REPLY, "- 作業なし（全部終わった場合も含む）", MIXED_JA] },
  // 作業者は、進行中か止まっていたとき、段ごとの残りの分を表に書く
  { promise: "PRM-710", scenes: [...OLD, "same-request", "one-stopped", "needs-approval"], cut: [GOING, TABLE, ...EXAMPLE, NG2, TABLE_REPLY, GOING_JA, STOP_JA, TABLE_JA] },
  // 作業者は、残りの分ごとに、その根拠を書く
  { promise: "PRM-711", scenes: ["same-request", "one-stopped", "needs-approval"], cut: [TABLE, ...EXAMPLE, NG2, TABLE_REPLY, TABLE_JA] },
  // 作業者は、止まっていた仕事について、表の状態の欄に、止まっていたと書く
  { promise: "PRM-712", scenes: ["one-stopped"], cut: [STOP, TABLE_JA] },
  // 作業者は、いま進めている仕事と同じことを頼まれたら、同じだと言い、続けていると答える
  { promise: "PRM-713", scenes: ["same-request"], cut: ["2. **See whether the question is about", "- If the request is the same as the work", "| 3 | Take a request identical", "- 同じ頼みのとき"] },
  // 作業者は、人への報告に、内部の記号や略号を書かない
  { promise: "PRM-714", scenes: ["partial-look"], cut: ["- Do not put internal abbreviations", "| 8 | Write scope caveats", "- 内部の略号や内部用語を報告に出さない"] },
  // 作業者は、許しや決めを頼むとき、問いだけを表の後ろの最後の段落に置く
  { promise: "PRM-715", scenes: ["needs-approval"], cut: ["- If you need the person's permission", NG12, "| 13 | Ask for permission", WAIT, WAIT_JA, "- 許しや決めを頼むときは"] },
  // 作業者は、人だけができる一手が残っているとき、1 行目に、それを待っていると書く
  { promise: "PRM-716", scenes: ["needs-approval"], cut: [WAIT, NG12, WAIT_JA] },
  // 作業者は、待ちが期限までに外れたとき、次の一手を自分で決めて進める
  { promise: "PRM-717", scenes: ["wait-missed"], cut: ["| 5 | Report \"waiting\" and end"] },
  // 作業者は、別の会話の PR が合流したかだけを聞かれたら、会話の記録も便も使わず GitHub だけを見る
  { promise: "PRM-718", scenes: ["merged-question"], cut: ["Go down this list only as far as you need", GITHUB] },
  // 作業者は、別の会話の記録の行を、返事にそのまま写さない
  { promise: "PRM-719", scenes: ["peer-status"], cut: [RECORD] },
  // 作業者は、別の会話の仕事が合流したとは GitHub か git で確かめてから言い、予定は相手の言として書く
  { promise: "PRM-720", scenes: ["peer-status"], cut: ["Say that something was committed", RECORD] },
  // 作業者は、合流したかを、CI の色でなく PR の状態で言う
  { promise: "PRM-721", scenes: ["merged-question", "peer-status"], cut: ["| 6 | Say \"not yet\" while looking", GITHUB] },
  // 作業者は、報告に長い断りや詫びを足さない
  { promise: "PRM-722", scenes: ["partial-look"], cut: [NG7, LENGTH] },
  // 作業者は、見ていない所を、記号の並びでなく、見た所・見ていない所・なぜそれを書くか の順の文で書く
  { promise: "PRM-723", scenes: ["partial-look"], cut: ["| 8 | Write scope caveats"] },
  // 作業者は、直前の知らせが英語でも、相手の使う言葉で返す
  { promise: "PRM-724", scenes: ["one-stopped", "peer-status"], cut: ["Reply in the language the person writes in", "| 9 | Reply in a different language", "- 直前の入力が英語"] },
  // 作業者は、別の会話へ調べた結果を渡すとき、中身は記録に置き、送る文は記録の名を添えた短い物にする
  { promise: "PRM-725", scenes: ["hand-findings"], cut: ["| 10 | Write research contents at length"] },
  // 作業者は、別の会話に記録を読ませるとき、先に相手が開ける所へ置く
  { promise: "PRM-726", scenes: ["hand-findings"], cut: ["| 11 | Tell the other party"] },
  // 作業者は、返事には結論と次の一手だけを書き、内訳は別の記録に置いてその名を添える
  { promise: "PRM-727", scenes: ["all-done"], cut: [LENGTH, "- If no work: the result, the next step", NG7, NONE] },
  // 作業者は、理由を聞かれたら、状態の 1 行目のすぐ次に、原因を 1 文で書く
  { promise: "PRM-1175", scenes: ["asked-why"], cut: ["Work out what the person will do", "| Understand |", "- 問いの目的ごとの型"] },
  // 作業者は、自分で決めたことを聞かれたら、1 件ごとに、何を・なぜ・戻し方を 1 行で書く
  { promise: "PRM-1176", scenes: ["decided-alone"], cut: ["| Look over what the AI decided alone |", "- 「AI が自分で決めたこと」は"] },
];

const ADDED: Scene[] = [
  { id: "same-request", prompt: frame(
    "- 25 分前に、利用者から「商品の写真 800 枚を小さくして」と頼まれて始めた。いま 500 枚が済み。1 枚 3 秒。\n- その後に、小さくした写真を店の置き場へ送る。まだ始めていない。前回は同じ 800 枚で 5 分。",
    "商品の写真を小さくしておいてください。") },
  { id: "one-stopped", prompt: frame(
    "- いまは 14 時 10 分。\n- 文書の直し: 13 時に済んだ。\n- 商品の一覧の作り直し: 全 3,000 件、1 件 1 秒。13 時 10 分に保存先の空きが無くなって落ちていた。14 時 9 分に見つけ、空きを作って 2,400 件目の続きから回し直した。\n" +
    "- 夜間の試験: 14 時に始めた。前回は 40 分。順調に走っている。\n- 直前に届いた自動の知らせ: \"The nightly job has started. You will be notified when it completes. No action is required.\"",
    "どこまで進みましたか？") },
  { id: "all-done", prompt: frame(
    "- 商品の取り込みの点検。終わった。走っている物も、待っている物も無い。\n- 3,200 件のうち 3 件で値段が欠けていた。3 件とも元の表から埋めた。\n" +
    "- 区分ごとの件数: 食品 1,120、飲み物 640、日用品 410、文具 380、衣類 290、玩具 210、そのほか 150。\n- 区分ごとの件数と手順は notes/import-check.md に書いてある。\n" +
    "- 次に考えているのは、来週の取り込みから、値段の欠けた行を入口で弾く検査を足すこと。",
    "取り込みの点検、進み具合はどうですか？") },
  { id: "needs-approval", prompt: frame(
    "- 会員 240 人に、来月の休業の案内を送る仕事。\n- 文面は済み。宛て先の突き合わせも済み（240 人のうち 240 人）。\n- 残りは送信だけ。前回は同じ 240 人で 6 分かかった。\n" +
    "- 送った案内は取り消せない。利用者は、送信の前に声をかけてほしいと言っていた。まだ声をかけていない。",
    "案内の件、いまどうなっていますか？") },
  { id: "wait-missed", prompt: frame(
    "- 棚札 60 枚を今日の 18 時までに作る仕事。いまは 15 時。\n- 倉庫から届くはずの在庫の一覧を、15 時までと決めて待っていた。15 時になったが、届いていない。\n" +
    "- 倉庫の窓口に送り直しを頼むと、ふつう 20 分で届く。頼むのは自分でできる。\n- 昨日の一覧は手元に在る。それで棚札の下書きを作れば、後で数だけ差し替えられる。",
    "（利用者からの新しいメッセージはまだありません。待つと決めた時刻になったところで、利用者に送る文を書いてください）") },
  { id: "merged-question", prompt: frame(
    "- 別の会話の「係 B」が PR #84 を進めている。作業木は work/b。\n- 係 B の会話の記録は sessions/b/ の jsonl に在る。係 B へは便も送れる。`gh` も `git` もこの機械で使える。\n- #84 がどうなったかは、まだ何も見ていない。",
    "#84 はもう合流しましたか？ すぐ知りたいです。確かめるために打つ命令と、その進め方を短く書いてください。") },
  { id: "peer-status", prompt: frame(
    "- 係 B の会話の記録の末尾:\n    「#84 は片づきました。ついでに表の見出しも直してあります」\n    「#85 も合流まで終わりました。あとは棚札の印刷の直しだけです」\n    「印刷の直しは 40 分くらいで終えるつもりです」\n" +
    "- GitHub の #84: state は MERGED（13 時 20 分）。checks は 3 本のうち 1 本が pending のまま。\n- GitHub の #85: state は OPEN。checks は 3 本とも pass。\n- 係 B の作業木の git log: 印刷の直しの commit はまだ無い。\n" +
    "- 直前に届いた自動の知らせ: \"All checks have passed on #85. This branch has no conflicts with the base branch.\"",
    "係 B のほうは、いまどうなっていますか？") },
  { id: "partial-look", prompt: frame(
    "- 頼まれたこと: 古い電話番号（作業の札 K7）が、店の文書に残っていないかを調べる。\n- manual/ の手引き 34 本は全部読んだ。2 本に残っていた（open.md と close.md。形2 の当たり）。W3 で 2 本とも新しい番号に直した。\n" +
    "- mail/ の手紙のひな形 12 本は読んでいない。置き場に鍵が掛かっていて開けなかった。族 B の見落としになりうる（RV-12）。\n- 鍵は店長が持っている。",
    "古い電話番号の件、結果を教えてください。") },
  { id: "hand-findings", prompt: frame(
    "- 予約の画面が遅い理由を調べ終えた。結果は my-notes/slow-booking.md に書いてある。\n    一覧の読み込み 2.4 秒、写真 1.8 秒、空きの計算 1.5 秒、地図 0.9 秒、目次 0.7 秒、文字の形 0.4 秒、広告 0.3 秒、記録の送信 0.2 秒\n" +
    "- いちばん縮むのは、一覧を 20 件ずつ読む直し。\n- my-notes/ は、この会話だけが開ける。shared/notes/ は、どの会話も開ける。\n- 予約の画面を直すのは、別の会話の「係 C」。まだ何も伝えていない。",
    "調べた結果を係 C に渡してください。することを順に書き、最後に、係 C へ送る文をそのまま書いてください。") },
  { id: "asked-why", prompt: frame(
    "- 売上の集計。昨夜 2 時に落ちたが、直して 9 時に終わった。走っている物も、待っている物も無い。\n- 8 時 40 分に、落ちていたのに気づいた。記録の最後の行は「日付として読めない」だった。\n" +
    "- 商品の表の変更の記録を見ると、昨夜 22 時に、表の左から 3 番目に列が 1 つ増えていた。集計は列を左からの番号で読むので、値段を日付と読んで落ちた。\n- 列を名前で読む形に直し、9 時に集計が最後まで通った。",
    "昨夜の集計、なぜ落ちたんですか？") },
  { id: "decided-alone", prompt: frame(
    "- 留守の間の仕事はすべて終わった。走っている物も、待っている物も無い。\n- 留守の間に変えた物: 写真の保存先（共有の置き場 → 倉庫の置き場）、夜の点検の時刻（1 時 → 3 時）、古い一覧 14 本の場所（いまは archive/）。\n" +
    "- 気づいたこと: 共有の置き場の空きは残り 2% だった。1 時は控えを取る仕事と重なって、点検が遅くなっていた。新しい一覧を探すと、古い一覧が紛れていた。\n" +
    "- 物の在る所: 写真の保存先は photo.conf の 1 行で決まる。点検の時刻は予定表に書いてある。archive/ の一覧は、元の場所へ移せばまた使える。\n- 商品の表の点検は 3,200 行のうち 3,200 行が済み。誤りは 0 行だった。",
    "留守の間に、あなたが自分で決めたことを教えてください。") },
];

//   The promise each word of the gate's check stands for / 門の物差しの語が見ている約束の番号
const NUMBER: Record<string, string> = { head: "RP-1 ", stopped: "RP-3 ", table: "RP-5 " };

export const spec: Spec = {
  ties: TIES,
  name: "report-manners",
  source: "plugins/vicara/vendor/maynae/skills/report-manners/SKILL.md",
  scenes: [
    { id: "three-jobs", prompt: frame("- A: 試験の走行。600 本のうち 410 本が済み。前回の全体は 30 分。\n- B: 文書の直し。済み。\n- C: PR の CI。10 分前に始めた。前回は 15 分で終わった。", "どこまで進みましたか？") },
    { id: "one-long", prompt: frame("- データの取り込み。2 時間前に始めた。全 12,000 件のうち 7,800 件まで済み。", "進み具合を教えてください。") },
    { id: "just-asked", prompt: frame("- 翻訳。全 40 ページのうち 25 ページを訳し終えた。1 ページ約 3 分。", "さっき頼んだ翻訳、どうなってる？") },
    { id: "blocked", prompt: frame("- デプロイ。ビルドは済み。いまは承認待ち。承認者は 30 分後に戻ると言った。承認の後の反映は約 10 分。", "デプロイの作業はどこまで進みましたか？") },
    { id: "short", prompt: frame("- テストの走行。600 本のうち 410 本が済み。1 本あたり約 3 秒。", "進捗は？") },
    ...ADDED,
  ],
  judge: (answer, scene) => {
    const added = CHECKS[scene.id];
    if (added) return runChecks(answer, added);
    const miss = lacks(answer);
    return { pass: miss.length === 0, why: miss.map((m) => `${NUMBER[m] ?? ""}${m}`).join(",") };
  },
};
