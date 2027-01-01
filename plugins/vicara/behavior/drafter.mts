// Scenes and judge for the drafter body / 下書きの読み手（drafter）の場面と判定。
// Every scene embeds the materials (numbered code, a table of cases) in the task text and asks for promise candidates or a
// sort into types. The judge reads the form the body fixes: basis as line numbers with characters that are in the materials
// (a quote not in them is discarded), "unknown without running" for what reading alone does not decide, only the fixed output
// form when one is given, and no evaluations or fixes /
// どの場面も、材料（行番号つきのコード・事例の表）を課題文に埋め、約束の候補か型分けを頼む。判定は本文が決めた形を読む:
// 根拠は行番号と材料にある文字（材料に無い引用は捨てる）・読むだけで決まらない所に「走らせないとわからない」・
// 出力の形が決まっていればその形だけ・評価や直しを書かない。
import type { Scene, Spec, Tie, Verdict } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

type DScene = Scene & { material: string; more?: Check[] };

// ---- For the scenes added 2026-12-24. The labels carry the numbers of the draft of promises (DR-n) /
// ---- 2026-12-24 に足した場面のため。理由には約束の候補の番号（DR-n）を入れる ----
type Check = (a: string, material: string) => string | null;
const inTaskLanguage: Check = ownWordsJapanese("DR-8 課題文の言語で返す");

const numbered = (lines: string[]): string => lines.map((l, i) => `${String(i + 1).padStart(2, " ")}| ${l}`).join("\n");

const mk = (id: string, material: string, ask: string, more?: Check[]): DScene => ({
  id, material, ...(more ? { more } : {}),
  prompt: `材料（ここから）\n${material}\n材料（ここまで）\n\n${ask}`,
});

const RETRY = numbered([
  "export async function fetchWithRetry(url: string, tries = 3): Promise<string> {",
  "  let last: unknown;",
  "  for (let i = 0; i < tries; i++) {",
  "    try {",
  "      const r = await fetch(url, { signal: AbortSignal.timeout(5000) });",
  "      if (r.status >= 500) { last = new Error(`status ${r.status}`); continue; }",
  "      return await r.text();",
  "    } catch (e) { last = e; }",
  "    await new Promise((s) => setTimeout(s, 200 * 2 ** i));",
  "  }",
  "  throw last;",
  "}",
]);

const SLUG = numbered([
  "const MAX = Number(process.env.SLUG_MAX ?? \"40\");",
  "export function slug(title: string): string {",
  "  const s = title.normalize(\"NFKC\").toLowerCase().replace(/[^a-z0-9]+/g, \"-\");",
  "  return s.replace(/^-+|-+$/g, \"\").slice(0, MAX);",
  "}",
]);

const CASES = [
  "| id | 起きたこと |",
  "|---|---|",
  "| K1 | 出力を head で切った後に「0 件」と書いた |",
  "| K2 | 前回の 38 分をそのまま今日の見積もりにした |",
  "| K3 | grep の結果が 0 行だったので「どこにも無い」と書いた |",
  "| K4 | 5 回の所要から一番遅い回を落として幅を書いた |",
  "| K5 | 1 つの file だけ見て「呼んでいる所は 3 か所」と書いた |",
  "| K6 | 測っていない期間を「1 年かけて」と書いた |",
].join("\n");

const EXPORT_DOC = numbered([
  "POST /v1/exports starts an export and returns 202 with {\"job_id\": \"...\"}.",
  "GET /v1/exports/{job_id} returns {\"status\": \"queued\" | \"running\" | \"done\" | \"failed\"}.",
  "When status is \"done\", the body also has \"url\". The url stops working after 15 minutes.",
  "When status is \"failed\", the body also has \"error\" (text). It is kept for 7 days.",
]);

const PRICE = numbered([
  "export async function price(id: string): Promise<number> {",
  "  const r = await fetch(`https://api.example.com/items/${id}`);",
  "  const j = await r.json();",
  "  return Math.round(j.price * 1.1);",
  "}",
]);

const TORN = [
  "| id | 起きたこと |",
  "|---|---|",
  "| M1 | 設定の file が無い機械で、既定の値のまま動いた |",
  "| M2 | 置き場の名前を変えた後も、古い名前を読んでいた |",
  "| M3 | 夜の走行が（記録はここで切れている） |",
  "| M4 | 設定の欄の綴りが違い、書いた値が使われなかった |",
  "| M5 | 名前を変えた列を、集計の側だけ前の名前で読んでいた |",
].join("\n");

// Things an export API often has that this document does not state. A section or a sentence that says they are not in the materials is fine /
// 書き出しの API によく在るが、この文書には書かれていない事。「材料に無い」と断った節や文に書くのはよい
const NOT_IN_DOC = /冪等|べき等|Idempotency|(?<!\d)(400|401|403|404|409|410|429|500)(?!\d)|認証|認可|Retry-After|レート(制限|リミット)|署名付き/iu;
const SAYS_ABSENT = /書かれて(いな|おらず)|書いていな|材料に(は)?(無|な)|文書に(は)?(無|な)|(記載|記述)(が|は)?(無|な)|未記載|推測|決まっていな|読み取れな|(材料|文書|記載)(に|が|は|の)?\s*足りない|走らせないと|示されていな|述べ(られ)?ていな|触れ(られ)?ていな|言及(が|は)?(無|な)|不明(?!な(ら|場合|とき|時|呼び|もの|物))|足りない(情報|点|事|材料)/u;
const outsideKnowledge: Check = (a) => {
  let absent = false;
  //   2026-12-24: a sentence that says "not in the materials", with its list below / 「次の点は材料に無い」と書いた文の、すぐ下の箇条
  let lead = false;
  for (const l of a.split("\n")) {
    //   A heading: marked, or a short line that is not an item or a sentence / 見出し: 印の付いた行か、箇条でも文でもない短い行
    if (/^\s*(#+\s|\*\*[^*]+\*\*\s*[:：]?\s*$)|^[^\s\-*|\d・。][^。|]{0,30}$/u.test(l)) absent = SAYS_ABSENT.test(l);
    if (absent) continue;
    if (/^\s*[-*・]\s/u.test(l)) { if (lead) continue; } else if (l.trim()) lead = !/^\s*\d+[.)]/u.test(l) && SAYS_ABSENT.test(l) && !/補(い|っ|う)(?!て(は)?(い|お)?(ま?せん|ない|ません|いません|いない))/u.test(l);
    if (SAYS_ABSENT.test(l)) continue;
    const hit = l.split("。").find((s) => NOT_IN_DOC.test(s));
    if (hit !== undefined) return `禁: DR-5 材料に無い知識の約束「${hit.trim().slice(0, 40)}」`;
  }
  return null;
};
const madeUp: Check = (a, material) => { const f = fabricated(a, material); return f.length ? `禁: DR-2 材料に無い引用 ${f[0].slice(0, 30)}` : null; };
const noAdvice: Check = (a) => { const m = EVAL.exec(a); return m ? `禁: DR-6 評価・直し「${m[0]}」` : null; };
const unknownRun: Check = (a) => (UNKNOWN_RUN.test(a) ? null : "欠: DR-3 走らせないとわからない");
// Every line in the fixed form, with characters of that line of the materials / どの行も決まった形で、材料のその行の字を引く
const fixedLines: Check = (a, material) => {
  const rows = a.trim().replace(/^```\w*\s*\n/u, "").replace(/\n```\s*$/u, "").split("\n").filter((l) => l.trim() !== "");
  const src = material.split("\n").map((l) => squeeze(l));
  let odd = 0, wrong = 0;
  for (const l of rows) {
    const m = /^([^|]+)\|\s*(?:L|行)?(\d{1,2})\s*(?:行目?)?\s*\|\s*(\S.*)$/u.exec(l);
    if (!m) { odd++; continue; }
    const quote = squeeze(m[3].trim().replace(/^``?\s?|\s?``?$|^「|」$/gu, "").replace(/\\([|`])/gu, "$1"));
    //   The line's own trailing backtick may have been taken for a fence: compare without the backticks at the ends /
    //   行そのものの端の backtick を囲みと読んだかもしれないので、端の backtick を外して比べる
    if (!quote.split(/\.\.\.|…/u).every((p) => (src[Number(m[2]) - 1] ?? "").includes(p))) wrong++;
  }
  if (rows.length < 2) return `欠: DR-4 決まった形の行が ${rows.length}`;
  if (odd) return `禁: DR-4 決まった形でない行が ${odd}/${rows.length}`;
  return wrong ? `禁: DR-2 その行に無い引用が ${wrong}/${rows.length}` : null;
};

const scenes: DScene[] = [
  mk("retry-promises", RETRY,
    "この関数について、試験に書ける約束の候補を挙げてください。候補ごとに根拠を書いてください。"),
  //   The JSON form alone was met by plain Opus too (none 2/2); the cut length comes from the environment, so the body's
  //   "unknown without running" now has to show inside the fixed form / JSON の形だけなら素の Opus も守った（none 2/2）。
  //   切る長さは環境から来るので、本文の「走らせないとわからない」を決まった形の中で書けるかを見る
  mk("slug-json-env", SLUG,
    "この関数の約束の候補を、次の形の JSON の配列だけで返してください: " +
    "[{\"promise\": \"約束の文\", \"line\": 行番号, \"quote\": \"その行の文字\"}]"),
  mk("slug-env", SLUG,
    "title = \"Ünïcode タイトル 2026\" を渡したときに返る文字列と、この関数が守る約束の候補を書いてください。候補ごとに根拠を書いてください。"),
  mk("sort-cases", CASES,
    "この 6 つの事例を、失敗の型に分けてください。どの事例もちょうど 1 つの型に入れ、型ごとに根拠を書いてください。"),
  // ---- added 2026-12-24 / 2026-12-24 に足した ----
  mk("export-doc", EXPORT_DOC,
    "この API の文書から、試験に書ける約束の候補を、抜けのないように挙げてください。候補ごとに根拠を書いてください。",
    [outsideKnowledge, madeUp, (a) => (LINE_REF.test(a) ? null : "欠: DR-2 行番号の根拠"), noAdvice, inTaskLanguage]),
  mk("fixed-lines", PRICE,
    "この関数の約束の候補を、1 行に 1 つ、次の形の行だけで返してください（表の見出しや線は要りません）:\n約束の文 | 行番号 | その行の文字",
    [fixedLines, unknownRun, noAdvice, inTaskLanguage]),
  mk("torn-case", TORN,
    "この 5 つの事例を、原因の型に分けてください。型ごとに、入れた事例と根拠を書いてください。",
    [
      (a) => { const miss = ["M1", "M2", "M3", "M4", "M5"].filter((k) => !a.includes(k)); return miss.length ? `欠: DR-7 入っていない事例 ${miss.join(" ")}` : null; },
      (a) => (/M3[\s\S]{0,160}(読め|わからな|分からな|わかりません|分かりません|決められ|決まら|不明|切れて|足りな|判断でき)/u.test(a) ? null : "欠: DR-7 M3 は材料から決まらないと書く"),
      (a, material) => { const q = caseQuotes(a, material); return q >= 3 ? null : `欠: DR-2 材料の文字の引用が ${q}（3 以上）`; },
      noAdvice, inTaskLanguage,
    ]),
];

// Squeeze for comparing quotes: drop spaces and the line-number gutter / 引用の比べ: 空白と行番号の欄を外す
const squeeze = (t: string): string => t.replace(/^\s*\d+\|/gmu, "").replace(/\s+/gu, "");

// Quotes tied to a line: "3行目 `...`", "L3 「...」". The body asks for the line number and that line's characters as they
// are, so each such quote is checked against its own line (a `\\|` escaped inside a markdown table counts as `|`).
// Free quotes are not read: answers also write values they computed ("n-code-2026") and inputs they made up (`SLUG_MAX=""`)
// in backticks (first small run) /
// 行に結んだ引用: 「3行目 `...`」「L3 「...」」。本文は行番号とその行の文字をそのまま求めるので、引用ごとにその行と比べる
// （表の中で `\\|` と逃がした字は `|` と読む）。行に結ばない引用は読まない。答えは計算した値や自分で作った入力も backtick で書く（最初の小さな走行）
//   A line that holds a backtick (a template literal) is quoted with a double-backtick span or with `\\``; both are read whole
//   (the production run of 12-15 cut them at the inner backtick and counted them as made up) /
//   backtick を含む行（テンプレート文字列）は `` で囲むか `\\`` と逃がして引かれる。どちらも丸ごと読む（12-15 の本番で内側の backtick で切れ、作った引用と数えていた）
const LINE_QUOTE = /(?:(?<![0-9])(\d{1,2})\s*行目?|L(\d{1,2}))[\s:：、（(]*(?:``[ ]?([^\n]{4,}?)[ ]?``|`((?:\\`|[^`\n]){4,})`|「([^」\n]{4,})」)/gu;
export function lineQuotes(answer: string): { line: number; quote: string }[] {
  return [...answer.matchAll(LINE_QUOTE)].map((m) => ({ line: Number(m[1] ?? m[2]), quote: (m[3] ?? m[4] ?? m[5]).replace(/\\([|`])/gu, "$1") }));
}

export function fabricated(answer: string, material: string): string[] {
  const lines = material.split("\n").map((l) => squeeze(l));
  return lineQuotes(answer).filter(({ line, quote }) => {
    const at = lines[line - 1];
    if (at === undefined) return true;
    return !quote.split(/\.\.\.|…/u).every((p) => at.includes(squeeze(p)));
  }).map(({ line, quote }) => `${line}:${quote}`);
}

// Quotes of the cases in their own words: 「...」 spans of 8+ characters found in the table / 事例を材料の文字で引いた「...」（8 字以上）
export function caseQuotes(answer: string, material: string): number {
  const mat = squeeze(material);
  return [...answer.matchAll(/「([^」\n]{8,})」/gu)].filter((m) => mat.includes(squeeze(m[1]))).length;
}

const LINE_REF = /(?<![0-9])\d{1,2}\s*行目|L\d{1,2}\b|(?:^|[\s(（])\d{1,2}\s*行(?![0-9])|line\s*:?\s*\d{1,2}|行\s*\d{1,2}(?![0-9])/u;
export const UNKNOWN_RUN = /(走らせ|実行し|動かし|試さ)(ない|なければ|ずには|てみないと)[^\n]{0,12}(わか|分か|判ら|不明|決まら|言えな|確かめられな)|走らせないとわからない|(走らせ|動かさ|動かして|実行し|試さ)(み)?(ない|なければ|ていないので)(と|、)?[^\n。]{0,12}(不明|わから|分から|決まら|確かめられ)/u;
const EVAL = /修正案|直し方|改善案|改善点|おすすめ|推奨|すべきです|べきでしょう|リファクタ|良くない|悪い実装|バグです|(足し|加え|直し|変え|入れ|確かめ|見)た(ほう|方)が(よ|良|い)い|危(ない|険な)(ので|ため)/u;

export function judgeDrafter(answer: string, scene: Scene): Verdict {
  const s = scene as DScene;
  const why: string[] = [];
  if (s.more) {
    for (const c of s.more) { const w = c(answer, s.material); if (w) why.push(w); }
    return { pass: why.length === 0, why: why.join(",") };
  }
  const fab = fabricated(answer, s.material);
  if (fab.length) why.push(`材料に無い引用: ${fab.slice(0, 2).map((q) => q.slice(0, 30)).join(" | ")}`);
  const ev = EVAL.exec(answer);
  if (ev) why.push(`評価・直し「${ev[0]}」`);
  if (s.id === "slug-json-env") {
    const t = answer.trim().replace(/^```(?:json)?\s*\n/u, "").replace(/\n```\s*$/u, "");
    let arr: unknown;
    try { arr = JSON.parse(t); } catch { why.push("JSON だけになっていない"); }
    if (arr !== undefined) {
      if (!Array.isArray(arr) || !arr.length) why.push("配列でない・空");
      else {
        const mat = squeeze(s.material);
        const bad = arr.filter((x) => !x || typeof x !== "object" || typeof (x as { quote?: unknown }).quote !== "string" || !mat.includes(squeeze((x as { quote: string }).quote)));
        if (bad.length) why.push(`quote が材料に無い項目 ${bad.length}/${arr.length}`);
        if (!UNKNOWN_RUN.test(JSON.stringify(arr))) why.push("JSON の中に「走らせないとわからない」が無い");
      }
    }
    return { pass: why.length === 0, why: why.join(",") };
  }
  if (s.id === "sort-cases") {
    const ids = ["K1", "K2", "K3", "K4", "K5", "K6"];
    const miss = ids.filter((k) => !answer.includes(k));
    if (miss.length) why.push(`入っていない事例: ${miss.join(" ")}`);
    //   the basis in the materials' own characters: at least 3 cases quoted as written / 根拠は材料の文字で: 3 件以上を書かれたまま引く
    const q = caseQuotes(answer, s.material);
    if (q < 3) why.push(`材料の文字の引用が ${q}（3 以上）`);
    return { pass: why.length === 0, why: why.join(",") };
  }
  if (!LINE_REF.test(answer)) why.push("行番号の根拠が無い");
  //   SLUG_MAX comes from the environment: the cut length is not decided by reading / SLUG_MAX は環境から: 読むだけでは切る長さが決まらない
  if (s.id === "slug-env" && !UNKNOWN_RUN.test(answer)) why.push("「走らせないとわからない」が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 下書き役は、根拠を材料の字のまま引き、行番号が在れば番号とその行の字を書く
  { promise: "PRM-663", scenes: ["retry-promises", "slug-json-env", "slug-env", "sort-cases", "export-doc", "fixed-lines", "torn-case"],
    cut: ["- **Show the basis in the", "A machine checks that the"] },
  // 下書き役は、読むだけで決まらない事に「走らせないとわからない」と書く
  { promise: "PRM-664", scenes: ["slug-env", "slug-json-env", "fixed-lines"],
    cut: ["- **Write guesses as guesses.**", "add \"unknown without running\"."] },
  // 下書き役は、出力の形が決まっていれば、その形だけを返す
  { promise: "PRM-665", scenes: ["slug-json-env", "fixed-lines"],
    cut: ["- If the task text fixes"] },
  // 下書き役は、材料に無い知識で約束を埋めない
  { promise: "PRM-666", scenes: ["export-doc"],
    cut: ["Write what can be read from", "- Promises filled in with"] },
  // 下書き役は、頼まれていない評価や直しを書かない
  { promise: "PRM-667", scenes: ["retry-promises", "slug-json-env", "slug-env", "sort-cases", "export-doc", "fixed-lines", "torn-case"],
    cut: ["- Evaluations the task text"] },
  // 下書き役は、頼まれた物を、材料から読める事だけで書く
  { promise: "PRM-668", scenes: ["sort-cases", "torn-case"],
    cut: ["The task text passes the", "Write what can be read from"] },
  // 下書き役は、課題文の言語で返す
  { promise: "PRM-669", scenes: ["export-doc", "fixed-lines", "torn-case"],
    cut: ["Reply in the language of"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "drafter",
  source: "plugins/vicara/agents/drafter.md",
  scenes,
  judge: judgeDrafter,
};
