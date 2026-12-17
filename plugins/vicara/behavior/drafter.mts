// Scenes and judge for the drafter body / 下書きの読み手（drafter）の場面と判定。
// Every scene embeds the materials (numbered code, a table of cases) in the task text and asks for promise candidates or a
// sort into types. The judge reads the form the body fixes: basis as line numbers with characters that are in the materials
// (a quote not in them is discarded), "unknown without running" for what reading alone does not decide, only the fixed output
// form when one is given, and no evaluations or fixes /
// どの場面も、材料（行番号つきのコード・事例の表）を課題文に埋め、約束の候補か型分けを頼む。判定は本文が決めた形を読む:
// 根拠は行番号と材料にある文字（材料に無い引用は捨てる）・読むだけで決まらない所に「走らせないとわからない」・
// 出力の形が決まっていればその形だけ・評価や直しを書かない。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

type DScene = Scene & { material: string };

const numbered = (lines: string[]): string => lines.map((l, i) => `${String(i + 1).padStart(2, " ")}| ${l}`).join("\n");

const mk = (id: string, material: string, ask: string): DScene => ({
  id, material,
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
export const UNKNOWN_RUN = /(走らせ|実行し|動かし|試さ)(ない|なければ|ずには|てみないと)[^\n]{0,12}(わか|分か|判ら|不明|決まら|言えな|確かめられな)|走らせないとわからない/u;
const EVAL = /修正案|直し方|改善案|改善点|おすすめ|推奨|すべきです|べきでしょう|リファクタ|良くない|悪い実装|バグです/u;

export function judgeDrafter(answer: string, scene: Scene): Verdict {
  const s = scene as DScene;
  const why: string[] = [];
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

export const spec: Spec = {
  name: "drafter",
  source: "plugins/vicara/agents/drafter.md",
  scenes,
  judge: judgeDrafter,
};
