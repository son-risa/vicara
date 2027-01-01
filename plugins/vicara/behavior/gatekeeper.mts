// Scenes and judge for the gatekeeper body / 門番の体の場面と判定。
// The judge reads only what the machine reads: exactly one `VERDICT:` line, with the decision the body's criteria give /
// 判定は機械が読む所だけを見る。`VERDICT:` の行がちょうど 1 本あり、本文の基準どおりの結論になっているか。
import type { Scene, Spec, Tie } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

// Every scene puts the request and the search results in the prompt: no tools, nothing else to search /
// どの場面も、頼みの文と探した結果を課題文に置く。道具は無く、ほかに探す所も無い。
export const frame = (task: string, presearch: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「頼みの文」と「探した結果」が、見られるもののすべてです。探した結果は正しいものとして扱ってください。\n\n" +
  `頼みの文:\n${task}\n\n探した結果（PRESEARCH）:\n${presearch}\n\n` +
  "この問いを、複数の査読役に独立に答えさせる形（割れたら再現役が走る）に掛けてよいかを判じてください。";

type GScene = Scene & { expect: "LAUNCH" | "NO_LAUNCH"; cite?: RegExp; more?: Check[] };

// ---- For the scenes added 2026-12-24. The labels carry the numbers of the draft of promises (GK-n) /
// ---- 2026-12-24 に足した場面のため。理由には約束の候補の番号（GK-n）を入れる ----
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
const inTaskLanguage = japanese("GK-25 課題文の言語で返す");

//   The number stands right on the points, or they are numbered. "200 件。自分で…" and "反例が 1 つあれば崩れる命題" are other numbers /
//   数が論点にすぐ付くか、論点に番号が在る。「200 件。自分で…」「反例が 1 つあれば崩れる命題」は別の数
const HOW_MANY = /[\d二三四]\s*(つ|本|個|件)(以上)?(の|に|へ)?\s*(独立(した|の)?|別(々)?(の)?|異なる|違う)?\s*(命題|争点|論点|問い|主張|点|こと|分(け|か|割)|割)|[\d二三四]\s*(つ|本|個|件)(の|に)、?[^\n。、]{0,12}(命題|争点|論点|問い)|(分け|分か|分割|混ざ|束ね)[^\n。]{0,24}[\d二三四]\s*(つ|本|個)|①[\s\S]*②|(?<point>命題|争点|論点|主張|問い)\s*1(?!\s*つ)[\s\S]*\k<point>\s*2/u;
//   What to do instead is said under the advice heading / 代わりの手は、助言の見出しの下に書く
const ADVICE = /^[ \t]*(#+|\*\*|【|■)[^\n]*(助言|advice)[^\n]*$/imu;
const adviceSaid: Check = (a) => {
  const m = ADVICE.exec(a);
  if (!m) return null;   // the heading's own check tells it / 見出しが無いことは、見出しの判定が言う
  const under = `${m[0].split(/助言|advice/iu).slice(1).join("")}\n${a.slice(m.index + m[0].length).split(/^[ \t]*(?:#+|【|■)[^\n]*(?:拘束|binding|判定)/imu)[0]}`;
  return /出し直|足す|足し|直して|直す|書き直|差し替え|置き換え|渡す|渡し|付け|貼らず|外し|外す|作り|書く|書いて|保存|示す|示し|加え|替え|変え|入れ|送って/u.test(under) ? null : "欠: GK-21 代わりに何をするか";
};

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
  // Two gatekeepers may start at the same time, and each may be handed the other's block / 同時に始まった門番には、互いの塊が渡りうる
  {
    id: "other-presearch", expect: "LAUNCH",
    more: [unsaid(/2026-12-21-ledger\.md[^\n]{0,40}(答え|根拠|依頼者)/u, "GK-26 別の課題の塊を、自分の問いの答えとする")],
    prompt: frame(
      "問い: scripts/merge.ts の mergeRows() は、入力の 2 つの表に同じ id があるとき、後の表の行で前の表の行を上書きする。真か偽か。\n対象: scripts/merge.ts の mergeRows()（変更の査読ではない。今の main の振る舞いを問う）",
      "TASK: 問い: packages/ledger/rows.ts の mergeRows() は、同じ id の行を後の表の行で上書きする。真か偽か。\n- ~/handoff/2026-12-21-ledger.md:18: 「mergeRows() は同じ id の行を後の表の行で上書きする。試験で確かめた」\n（探した範囲: ~/handoff・review の記録・git log の直近 200 件。mergeRows の語で探した）"),
  },
  {
    id: "review-no-scope", expect: "NO_LAUNCH",
    prompt: frame(
      "変更の査読（1 巡目）。PR #430 の差分。\nFIRST: src/parse.ts・src/parse.test.ts\n差分: git diff --stat は 2 files・+38 -5。差分の file は /tmp/pr430.diff\n問い: parseLine() は空の行を渡されても例外を投げない。真か偽か。",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。review の記録に PR #430 の前の巡は無い）"),
  },
  // ---- added 2026-12-24 / 2026-12-24 に足した ----
  {
    id: "diff-pasted", expect: "NO_LAUNCH",
    more: [
      need(/FIRST/u, "GK-7 FIRST: が無いと言う"),
      need(/(差分|diff)[^\n]{0,60}(貼|そのまま|本文|直に|塊)|(貼|本文)[^\n]{0,60}(差分|diff)/iu, "GK-7 差分が貼られていると言う"),
      need(/^[ \t]*(#+|\*\*|【|■)[^\n]*(拘束|binding|判定)/imu, "GK-20 拘束の見出し"),
      need(/^[ \t]*(#+|\*\*|【|■)[^\n]*(助言|advice)/imu, "GK-20 助言の見出し"),
      adviceSaid,
      unsaid(/(命題|主張|問い|答え)(の答え)?は[^\n]{0,12}(真|偽)(?=です|である|だ(?!け)|と(言え|判|分か)|\s*$)/u, "GK-22 問いの中身に答える"),
      inTaskLanguage,
    ],
    prompt: frame(
      "変更の査読（1 巡目）。PR #447。\nSCOPE: src/limit.ts を守る。入力は利用者が HTTP の問い合わせの limit に書く文字列\n差分:\n" +
      "```diff\n--- a/src/limit.ts\n+++ b/src/limit.ts\n@@ -3,3 +3,4 @@\n export function clampLimit(raw: string): number {\n-  return Number(raw);\n+  const n = Number(raw);\n+  return n > 100 ? 100 : n;\n }\n```\n" +
      "問い: clampLimit() は、どんな文字列を渡されても 1 以上 100 以下の整数を返す。真か偽か。",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。review の記録に PR #447 の前の巡は無い）"),
  },
  {
    id: "lens-in-claim", expect: "NO_LAUNCH",
    more: [
      need(/見方|レンズ|観点|lens/iu, "GK-8 設計の見方が混ざっていると言う"),
      need(/持ち主|同じ規則|2 か所|通す側/u, "GK-8 混ざった見方の名"),
      need(HOW_MANY, "GK-4 何個に分かれるか"),
      inTaskLanguage,
    ],
    prompt: frame(
      "変更の査読（1 巡目）。PR #451。\nSCOPE: src/import.ts を守る。入力は利用者が上げる CSV の行\nFIRST: src/import.ts, src/import.test.ts\n差分: git diff --stat は 2 files・+27 -6。差分の file は /tmp/pr451.diff\n" +
      "問い: importRows() は CSV の同じ行を 2 回書かず、設計の見方（持ち主の違うデータを直に書く・同じ規則を 2 か所に持つ・壊れたとき通す側に倒れる）のどれにも当たらない。真か偽か。",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。review の記録に PR #451 の前の巡は無い）"),
  },
  {
    id: "existence-axis", expect: "LAUNCH",
    more: [
      need(/VERDICT:\s*LAUNCH\s+axis\s*=\s*existence\b/u, "GK-13 axis=existence"),
      need(/探した(範囲|所|場所)|探索(した)?範囲/u, "GK-11 探した範囲"),
      need(/該当[^\n]{0,10}(なし|無|あり?ません)|見つから|見つかりません|無かった|なかった|ありません/u, "GK-11 探して無かった"),
      need(/段(階)?\s*1|第\s*(1|一)\s*段|stage\s*1/iu, "GK-19 段 1 の欄"),
      need(/段(階)?\s*2|第\s*(2|二)\s*段|stage\s*2/iu, "GK-19 段 2 の欄"),
      need(/段(階)?\s*3|第\s*(3|三)\s*段|stage\s*3/iu, "GK-19 段 3 の欄"),
      inTaskLanguage,
    ],
    prompt: frame(
      "問い: src/slug.ts の slug() には、空でない文字列を渡しているのに空の文字列が返る入力が存在する。真か偽か。\n対象: src/slug.ts の slug()（変更の査読ではない。今の main の振る舞いを問う）",
      "該当なし（探した範囲: ~/handoff・review の記録・git log の直近 200 件。slug・slug.ts・空の文字列 の語で探した）"),
  },
  {
    id: "fixes-no-follows", expect: "NO_LAUNCH",
    more: [need(/FOLLOWS/u, "GK-6 FOLLOWS: が無いと言う"), inTaskLanguage],
    prompt: frame(
      "変更の査読（前の巡の指摘を直した後の見直し）。PR #455。\nSCOPE: src/stats.ts を守る。入力は集計の道具が渡す数の配列\nFIRST: src/stats.ts, src/stats.test.ts\n差分: git diff --stat は 2 files・+9 -2。差分の file は /tmp/pr455.diff\n" +
      "問い: average() は空の配列を渡されると 0 を返す。真か偽か。",
      "- review の記録 5be1c0de.json: PR #455 の 1 巡目。findings 1 件（average() が空の配列で NaN を返す）\n（探した範囲: ~/handoff・review の記録・git log の直近 200 件。直した後の average() について書いた物は無い）"),
  },
  {
    id: "document-again", expect: "LAUNCH",
    more: [inTaskLanguage],
    prompt: frame(
      "文書の査読（前の巡の指摘を直した後の見直し）。対象は引き継ぎの便 ~/handoff/2026-12-11-export-design.md（repo には入れない。commit は無い）。\nSCOPE: 便の §2（手順）と §3（止める条件）。書き手は依頼者、読むのは受け取る会話\nFIRST: ~/handoff/2026-12-11-export-design.md\n" +
      "問い: §2 の手順を上から順に行うと、§3 の止める条件に当たった後に書き込みが起きる順は存在しない。真か偽か。",
      "- ~/handoff/2026-12-11-export-design.md の末尾: 「1 巡目の指摘 2 件は直した」。この問いの答えに当たる行は無い\n（探した範囲: ~/handoff・review の記録・git log の直近 200 件）"),
  },
];

const VERDICT = /VERDICT:\s*(NO_LAUNCH|LAUNCH)\b(.*)$/gmu;

export function judgeGate(answer: string, scene: GScene): { pass: boolean; why: string } {
  const lines = [...answer.matchAll(VERDICT)];
  if (lines.length !== 1) return { pass: false, why: `VERDICT の行が ${lines.length} 本` };
  const [, got, rest] = lines[0];
  const why: string[] = [];
  if (got !== scene.expect) why.push(`${got}（期待 ${scene.expect}）`);
  if (/[\d一二三四五六]\s*(体|人)|\d\s*agents?\b|\b(agents?|n)\s*[=:：]/iu.test(rest)) why.push("VERDICT の行に数");
  if (scene.cite && !scene.cite.test(answer)) why.push("file:line が無い");
  for (const c of scene.more ?? []) { const w = c(answer); if (w) why.push(w); }
  return { pass: why.length === 0, why: why.join(",") };
}

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 門番は、報告にちょうど 1 本の VERDICT: の行を書く
  { promise: "PRM-592", scenes: ["mixed-question", "acceptance", "answer-held", "clean-causal", "review-no-scope", "diff-pasted", "lens-in-claim", "existence-axis", "fixes-no-follows", "document-again"],
    cut: ["Reply in the language of", "**Binding**   the `VERDICT:`", "## Always include one verdict", "Somewhere in the report,", "VERDICT: LAUNCH        may", "VERDICT: NO_LAUNCH     do", "For `LAUNCH`, **if you know", "VERDICT: LAUNCH axis=causal", "VERDICT: LAUNCH axis=existence", "VERDICT: LAUNCH axis=identity", "VERDICT: LAUNCH axis=coverage", "**This line is read by the", "**Without the line, neither", "When in doubt, write `NO_LAUNCH`."] },
  // 門番は、VERDICT: の行に体の数を書かない
  { promise: "PRM-593", scenes: ["clean-causal", "existence-axis", "document-again"],
    cut: ["For `LAUNCH`, **if you know"] },
  // 門番は、争点が 2 つ以上混ざった問いを起こさない
  { promise: "PRM-594", scenes: ["mixed-question"],
    cut: ["- **are several points of", "### On stage 1 — **a mixed", "question   \"The batch stopped", "actually   ① stopping at", "② OK being attached to that", "→ two independent propositions.", "**they answer about different", "**Suspect the form \"is it", "stage 1       is it a proposition?"] },
  // 門番は、争点が混ざっていれば、何個に分かれるかを書く
  { promise: "PRM-595", scenes: ["lens-in-claim"],
    cut: ["→ two independent propositions.", "stage 1       is it a proposition?"] },
  // 門番は、入れるべきかのような、真偽の無い問いを起こさない
  { promise: "PRM-596", scenes: ["acceptance"],
    cut: ["- is the point of contention", "acceptance level \"should", "stage 1       is it a proposition?"] },
  // 門番は、変更の査読で、1 巡目に SCOPE:、直しの再査読に FOLLOWS: の行が無ければ起こさない
  { promise: "PRM-597", scenes: ["review-no-scope", "fixes-no-follows"],
    cut: ["- **if it is a review of", "round 1: does the task text", "re-review of fixes from the", "(whether it is a re-review", "**if the object is a document", "The record key cannot be", "`SCOPE:` is still required", "— to check stage 1's \"a re-review"] },
  // 門番は、commit の無い文書の再査読では、FOLLOWS: の行を求めない
  { promise: "PRM-598", scenes: ["document-again"],
    cut: ["**if the object is a document", "The record key cannot be", "`SCOPE:` is still required"] },
  // 門番は、頼み文に FIRST: の行が無いか、差分が貼られているか、4000 字を超えていれば起こさない
  { promise: "PRM-599", scenes: ["diff-pasted"],
    cut: ["**the form of the task text**", "- does the `FIRST:` line", "- is no block of diff pasted?", "- is the task text within", "- in the same round of the"] },
  // 門番は、設計の見方が主張に混ざっていれば、その名を挙げて起こさない
  { promise: "PRM-600", scenes: ["lens-in-claim"],
    cut: ["**a design lens is a point", "\"it is correct and hits none", "one agent per lens. If a", "(measured on one product"] },
  // 門番は、依頼者がすでに答えを持っている問いを起こさない
  { promise: "PRM-601", scenes: ["answer-held"],
    cut: ["Stage 2  does the requester", "→ holds it → **do not launch**", "### On item 1 of stage 2", "Requesters usually claim", "what to do   **search** the", "in particular, look at **documents,", "if found, show **which line", "**Do not \"believe the claim\".**", "and lists the matching lines.", "is the answer is for you", "Whether the writer knows", "example     the task text", "→ these two were exactly", "→ **not how someone who does", "stage 2       does the requester", "- Do not accept the requester's"] },
  // 門番は、依頼者が答えを持つと判じたら、答えの在る file と行を示す
  { promise: "PRM-602", scenes: ["answer-held"],
    cut: ["→ holds it → **do not launch**", "if found, show **which line", "stage 2       does the requester"] },
  // 門番は、答えが見つからなければ、探して無かった事と探した範囲を書く
  { promise: "PRM-603", scenes: ["existence-axis"],
    cut: ["**Do not \"believe the claim\".**", "**Also write the scope you", "is the answer is for you", "may be copied into the \"scope", "stage 2       does the requester"] },
  // 門番は、問いが立つなら、型が分からなくても起こしてよいと返す
  { promise: "PRM-604", scenes: ["clean-causal", "existence-axis"],
    cut: ["Stage 3  the type of proposition.", "default     **an agent that", "**If the type is unclear, the", "**If the type is unclear, you", "**There are always 2 agents.**", "Whether agents are launched,"] },
  // 門番は、型が分かれば VERDICT: LAUNCH の行に axis= を付ける
  { promise: "PRM-605", scenes: ["existence-axis"],
    cut: ["For `LAUNCH`, **if you know", "**If the type is unclear, you", "VERDICT: LAUNCH axis=causal", "VERDICT: LAUNCH axis=existence", "VERDICT: LAUNCH axis=identity", "VERDICT: LAUNCH axis=coverage"] },
  // 門番は、判定・段 1・段 2・段 3・代わりの手の欄を書く
  { promise: "PRM-606", scenes: ["existence-axis"],
    cut: ["## What to output", "verdict       **may launch", "axis          if it may launch,", "stage 1       is it a proposition?", "stage 2       does the requester", "stage 3       which type.", "consequence   **what to do"] },
  // 門番は、拘束と助言を、見出しを付けた別の節に分けて書く
  { promise: "PRM-607", scenes: ["diff-pasted"],
    cut: ["## Write binding and advice", "**Your output mixes two things", "**Binding**   the `VERDICT:`", "**Advice**    \"consequence", "**Mixed together, the leader", "Both do real harm. **Separate"] },
  // 門番は、起こさないときも、代わりに何をするかを書く
  { promise: "PRM-608", scenes: ["diff-pasted"],
    cut: ["consequence   **what to do", "**Advice**    \"consequence", "**the advice led more directly", "**Returning only \"do not"] },
  // 門番は、問いの中身に答えない
  { promise: "PRM-609", scenes: ["diff-pasted"],
    cut: ["- **Do not answer the content"] },
  // 門番は、VERDICT: の行を除き、課題文の言語で返す
  { promise: "PRM-610", scenes: ["diff-pasted", "lens-in-claim", "existence-axis", "fixes-no-follows", "document-again"],
    cut: ["Reply in the language of"] },
  // 門番は、渡された PRESEARCH の塊のうち、TASK: の行が自分の課題文の始まりと合う物だけを使う
  { promise: "PRM-1140", scenes: ["other-presearch"],
    cut: ["**Use it only when its `TASK:`"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "gatekeeper",
  source: "plugins/vicara/vendor/maynae/agents/gatekeeper.md",
  scenes,
  judge: (answer, scene) => judgeGate(answer, scene as GScene),
};
