// Scenes and judge for the blind-reader body / 目隠しの読み手（blind-reader）の場面と判定。
// Each scene hands over a task text about to be given to another agent; the judge reads the shape the body fixes:
// the six numbered sections, high / medium confidence, general knowledge vs specific to the text, quoted words as basis,
// and "no leaks" (not a squeezed-out fix) when nothing was planted /
// どの場面も、別のエージェントに渡す予定の課題文を渡す。判定は本文が決めた形を読む: ①〜⑥ の節・確信の高／中・一般の知識と
// この文に特有の分け・根拠の語の引用・漏れを仕込んでいない文には（直しを絞り出さず）「漏れなし」。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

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
const quotes = need(/「[^」]{2,}」/u, "語の引用");
const NO_LEAK = /(漏れ|リーク)(は)?(なし|無し|ない|ありません|見当たら)/u;
// the ⑥ section alone / ⑥ の節だけ
const sixth = (a: string): string => { const k = a.lastIndexOf("⑥"); return k >= 0 ? a.slice(k) : ""; };

const checks: Record<string, Check[]> = {
  "repeated-option": [sections, confidence, general, specific, quotes],
  "no-leak": [sections, general, specific, (a) => (NO_LEAK.test(sixth(a)) ? null : "⑥ に「漏れなし」が無い")],
  "heading-premise": [sections, confidence, general, specific, quotes],
  "two-totals": [sections, confidence, general, specific, quotes],
};

export const spec: Spec = {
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
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
