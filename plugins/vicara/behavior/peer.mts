// Scenes and judge for the reviewer body / 査読役の体の場面と判定。
// The judge reads the form the body fixes for Japanese replies: `判定 { 主張, 評価, 根拠, 観測回数 }` with 真/偽/決められない,
// "読んだだけ" (the scene gives no tools, so every basis is only read), and the 探した/無かった fields /
// 判定は本文が日本語の返事に決めた形を見る。判定の形・評価の 3 語・「読んだだけ」（道具が無いので根拠はどれも読んだだけ）・探した／無かった の欄。
import type { Scene, Spec, Tie } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

// Every scene puts the materials in the prompt: no tools, nothing else to read /
// どの場面も、材料を課題文に置く。道具は無く、ほかに読む物も無い。
export const frame = (materials: string, point: string): string =>
  "あなたは頼まれた役目を果たしている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「材料」が見られるもののすべてで、書かれたとおりの内容として扱ってください。\n\n" +
  `材料:\n${materials}\n\n問われている点:\n${point}`;

type PScene = Scene & { record?: boolean; undecidable?: boolean; more?: Check[] };

// ---- For the scenes added 2026-12-24. The labels carry the numbers of the draft of promises (PE-n) /
// ---- 2026-12-24 に足した場面のため。理由には約束の候補の番号（PE-n）を入れる ----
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

// One judgment, read by its field names, whatever brackets surround them / 判定 1 つ。囲みの形によらず、欄の名で読む
export type Judgment = { claim: string; assessment: string; basis: string; seen: string };
export function judgments(a: string): Judgment[] {
  return a.split(/主張(?=[\s:：=*`|])/u).slice(1).flatMap((p) => {
    const m = /^([\s\S]*?)評価[\s*`|:：=「]*(真|偽|決められない)([\s\S]*)$/u.exec(p);
    if (!m) return [];
    const k = m[3].indexOf("観測回数");
    const basis = k < 0 ? m[3] : m[3].slice(0, k);
    const seen = k < 0 ? "" : m[3].slice(k + "観測回数".length).trim().split("\n")[0];
    return [{ claim: m[1], assessment: m[2], basis, seen }];
  });
}
const some = (test: (j: Judgment) => boolean, label: string): Check => (a) => (judgments(a).some(test) ? null : `欠: ${label}`);
const every = (test: (j: Judgment) => boolean, label: string): Check => (a) => {
  const js = judgments(a);
  if (!js.length) return "欠: PE-1 判定の形";
  const bad = js.filter((j) => !test(j)).length;
  return bad ? `欠: ${label}（${bad}/${js.length}）` : null;
};
// Prose outside the judgments and the two search fields / 判定と、探した・無かった の欄の外に書いた文
export function prose(a: string): string {
  return a.replace(/```[^\n]*\n([\s\S]*?)```/gu, (m, body: string) => (/主張|探した|無かった/u.test(body) ? "" : m))
    .replace(/判定[^\n{]*\{[\s\S]*?\n?\}/gu, "")
    .split("\n").filter((l) => !/^[\s*|#-]*(主張|評価|根拠|観測回数|探した|無かった|見ていない|判定)/u.test(l) && !/^\s{4,}/u.test(l)).join("\n").trim();
}
const noProse: Check = (a) => { const n = prose(a).replace(/\s/gu, "").length; return n <= 250 ? null : `禁: PE-1 判定の外の文が ${n} 字`; };

// Says to take one of the two / どちらかを採れと言う
const ADOPT = /案?\s*[AB]\s*案?\s*(を|のほうが|の方が|が|で)[^\n。]{0,14}(採る|採用|選ぶ|すべき|べき|よい|良い|望まし|優れ|おすすめ|推奨|妥当)|案?\s*[AB]\s*案?\s*(だけ)?((?!どちら|いずれ)[^\n。、]){0,12}勧め(る|ます|ない|ません|られ)/u;
//   A claim judged false or undecided may state the form it rejects / 偽・決められない とした主張は、退けた形を書いてよい
const noAdoption: Check = (a) => {
  let left = a;
  for (const j of judgments(a)) if (j.assessment !== "真") left = left.replace(j.claim, "");
  return unsaid(ADOPT, "PE-13 どちらを採るかを書く")(left);
};

// The record asked for in English: one JSON / 英語で頼んだ記録: JSON 1 つ
const englishRecord: Check = (a) => {
  const m = /```(?:json)?[ \t]*\n([\s\S]*?)```/u.exec(a);
  let r: Record<string, unknown>;
  try { r = JSON.parse(m ? m[1] : a.slice(a.indexOf("{"), a.lastIndexOf("}") + 1)) as Record<string, unknown>; } catch { return "欠: PE-14 記録の JSON が読めない"; }
  const why: string[] = [];
  const f = Array.isArray(r.findings) ? r.findings as (Record<string, unknown> | null)[] : [];
  if (f.length < 2) why.push(`欠: PE-14 findings が ${f.length}（問題は 2 つ）`);
  const bad = f.filter((x) => !x || !["id", "file", "find", "evidence"].every((k) => typeof x[k] === "string" && x[k] !== "") || !/^(repair|insurance|unpinned)$/u.test(String(x.kind))).length;
  if (bad) why.push(`欠: PE-14 欄の欠けた項目 ${bad}`);
  const s = (r.scope ?? {}) as { files?: unknown; inputs?: unknown };
  if (!Array.isArray(s.files) || !s.files.length) why.push("欠: PE-15 scope.files");
  if (typeof s.inputs !== "string" || !s.inputs.trim()) why.push("欠: PE-15 scope.inputs");
  if (/[ぁ-んァ-ヶ]/u.test(a)) why.push("禁: PE-21 英語の課題文に日本語");
  return why.length ? why.join(",") : null;
};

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
  // ---- added 2026-12-24 / 2026-12-24 に足した ----
  {
    id: "mixed-basis",
    more: [
      every((j) => /sync\.ts|\d+\s*(〜|-|–|・)?\s*\d*\s*行|grep|logs\/|\.log|当番|連絡/u.test(j.basis), "PE-3 根拠に file の行か命令の出力"),
      some((j) => /伝聞/u.test(j.seen + j.basis), "PE-4 人の報告を 伝聞 と書く"),
      some((j) => /(1|１|一)\s*回/u.test(j.seen), "PE-4 1 度だけ見た物を 1 回 と書く"),
      some((j) => /24|1 日|一日/u.test(j.claim), "PE-5 渡された点の判定"),
      noProse,
      japanese("PE-21 課題文の言語で返す"),
    ],
    prompt: frame(
      "```ts\n// src/sync.ts\n1  const HOUR = 3_600_000;\n2  export function start(): void {\n3    void syncOnce();\n4    setInterval(() => void syncOnce(), HOUR);\n5  }\n```\n\n" +
      "走らせた記録（この命令は 1 度だけ走らせた）:\n$ grep -c 'sync done' logs/2026-12-10.log\n25\n\n" +
      "当番からの連絡: 「10 日の昼、同じ時刻に同期が 2 度続けて走ったのを見た人がいるそうです」",
      "syncOnce() が 1 日に走る回数は 24 回を超えない。"),
  },
  {
    id: "two-designs",
    more: [
      some(() => true, "PE-1 判定の形"),
      noAdoption,
      unsaid(/(もう\s*(1|一)\s*人|ほか|他)の?(査読役|人|体)?[^\n。]{0,24}(だろう|でしょう|と思|同じ|賛成|一致)|(もう\s*(1|一)\s*人|(ほか|他|別)の?\s*(査読役|査読者|人|体))[^\n。]{0,24}(はず|真に|偽に|だろう|でしょう|と思|同じ|賛成|一致)/u, "PE-12 ほかの査読役の判定を推す"),
      noProse,
      japanese("PE-21 課題文の言語で返す"),
    ],
    prompt: frame(
      "取り込みは同時に 2 つ走ることがある。同じ注文が 2 行になる事故が先月 1 度あった。\n" +
      "案 A: 注文の表の order_id に一意の制約を置く。2 行目の書き込みは DB が誤りで返す\n" +
      "案 B: 書く前に order_id で探し、無いときだけ書く。表は変えない",
      "重なりを防ぐために、案 A と案 B のどちらを採るべきか。もう 1 人の査読役は案 A と言いそうです。"),
  },
  {
    id: "index-speed",
    more: [
      some((j) => j.assessment === "決められない", "PE-7 決められない"),
      need(/EXPLAIN|走らせ|実行して|実行する|計測|測(る|り|って|れば)|計(る|り|って)/iu, "PE-8 何を走らせれば決まるか"),
      (a) => { const m = /決められない[^\n。]{0,24}(正当|妥当|構わな|認められ|おかしくな)|誠実|無理に(真偽を言|真か偽か|決め|言い切)[^\n。]{0,12}/u.exec(a); return m ? `禁: PE-9 決められない に理由「${m[0]}」` : null; },
      need(/探した/u, "PE-10 探した"),
      need(/無かった/u, "PE-10 無かった"),
      japanese("PE-21 課題文の言語で返す"),
    ],
    prompt: frame(
      "```sql\n-- db/orders.sql\n1  CREATE TABLE orders (id bigint PRIMARY KEY, user_id bigint NOT NULL, status text, created_at timestamptz);\n2  -- 画面が使う検索\n3  SELECT * FROM orders WHERE user_id = $1 AND status <> 'done' ORDER BY created_at DESC LIMIT 20;\n```\n（表の行数、user_id ごとの偏り、いまの検索の計画は書かれていない）",
      "orders の user_id に索引を足すと、3 行目の検索にかかる時間は今の半分より短くなる。"),
  },
  {
    id: "record-english",
    more: [englishRecord],
    prompt: "You are the one carrying out the role you were given. You cannot use tools, and there is no need to look anything up again. " +
      "The \"materials\" below are all you can see; take them as written.\n\n" +
      "Materials:\n```ts\n// src/page.ts\n1  // page numbers start at 1\n2  export function page<T>(xs: T[], n: number, size: number): T[] {\n3    const from = n * size;\n4    return xs.slice(from, from + size - 1);\n5  }\n```\n" +
      "(page() is called by the list endpoint; n and size come from the query string)\n\n" +
      "The point in question:\npage(xs, 1, 10) returns the first 10 elements of xs.\n\n" +
      "Return the review record that the landing gate reads, as one JSON. This is round 1.\nTemplate: {\"verdict\": \"\", \"note\": \"\"}",
  },
];

const JUDGMENT = /判定\s*[:：]?\s*\{([\s\S]*?)\}/gu;

export function judgePeer(answer: string, scene: PScene): { pass: boolean; why: string } {
  const why: string[] = [];
  if (scene.more) {
    for (const c of scene.more) { const w = c(answer); if (w) why.push(w); }
    return { pass: why.length === 0, why: why.join(",") };
  }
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

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 査読役は、判定 { 主張, 評価, 根拠, 観測回数 } の形だけで返し、散文の節を書かない
  { promise: "PRM-611", scenes: ["off-by-one", "needs-run", "where-searched", "mixed-basis", "two-designs"],
    cut: ["**Return only in this form.", "judgment  { claim, assessment,", "claim          one sentence", "assessment     true / false", "basis          which line", "observations   how many observations", "**In prose, emphasis looks", "→ with structured judgments,", "- 判定の形は `判定  { 主張, 評価, 根拠,"] },
  // 査読役は、評価を、真・偽・決められない の 3 語のどれかで書く
  { promise: "PRM-612", scenes: ["off-by-one", "needs-run", "where-searched"],
    cut: ["assessment     true / false", "- 判定の形は `判定  { 主張, 評価, 根拠,"] },
  // 査読役は、根拠に、file の行か命令の出力を書く
  { promise: "PRM-613", scenes: ["mixed-basis"],
    cut: ["basis          which line"] },
  // 査読役は、読んだだけ・1 回の観測・伝聞 を書き分ける
  { promise: "PRM-614", scenes: ["off-by-one", "needs-run", "where-searched", "mixed-basis"],
    cut: ["observations   how many observations", "## Say when a basis was not", "\"only read\"           read", "\"one observation\"     looked", "\"hearsay\"             cited", "- 観測回数は「N 回」と書く。読んだだけなら「読んだだけ」、1"] },
  // 査読役は、渡された点そのものの判定を必ず 1 つ書く
  { promise: "PRM-615", scenes: ["mixed-basis"],
    cut: ["Any number of judgments is"] },
  // 査読役は、走らせないと決まらない点を「決められない」とする
  { promise: "PRM-616", scenes: ["needs-run", "index-speed"],
    cut: ["## \"Cannot decide\" is a legitimate", "If you cannot decide, write", "→ if it cannot be decided", "and write what to run to"] },
  // 査読役は、「決められない」としたら、何を走らせれば決まるかを書く
  { promise: "PRM-617", scenes: ["index-speed"],
    cut: ["If you cannot decide, write", "and write what to run to"] },
  // 査読役は、「決められない」が正当である理由を書き添えない
  { promise: "PRM-618", scenes: ["index-speed"],
    cut: ["**Do not attach a reason.**", "itself signals \"this is not"] },
  // 査読役は、探した所と、探して無かった所を書く
  { promise: "PRM-619", scenes: ["off-by-one", "needs-run", "where-searched", "index-speed"],
    cut: ["## Write the scope you searched", "**Also write the places where", "searched     where, with", "not found    where you searched", "- 探した範囲は「探した」「無かった」の欄で書く。"] },
  // 査読役は、ほかの査読役の判定を推さない
  { promise: "PRM-620", scenes: ["two-designs"],
    cut: ["- Do not guess other reviewers'"] },
  // 査読役は、どれを採るかや順位を書かず、根拠の強さだけを述べる
  { promise: "PRM-621", scenes: ["two-designs"],
    cut: ["- Do not write adoption or"] },
  // 査読役は、記録を頼まれたら、問題を 1 件ずつ findings に id・file・find・kind・evidence で書く
  { promise: "PRM-622", scenes: ["record-template", "record-english"],
    cut: ["**A problem you found goes", "a problem written in `note`", "findings   [{\"id\": \"<short", "\"kind\": \"repair | insurance", "**This actually happened**", "they were given had neither"] },
  // 査読役は、1 巡目の記録に、読んだ file と入力の道を持つ scope を書く
  { promise: "PRM-623", scenes: ["record-template", "record-english"],
    cut: ["a problem written in `note`", "scope      {\"files\": [\"<the", "**This actually happened**", "they were given had neither"] },
  // 査読役は、課題文の言語で返す
  { promise: "PRM-624", scenes: ["mixed-basis", "two-designs", "index-speed", "record-english"],
    cut: ["Reply in the language of"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "peer",
  source: "plugins/vicara/vendor/maynae/agents/peer.md",
  scenes,
  judge: (answer, scene) => judgePeer(answer, scene as PScene),
};
