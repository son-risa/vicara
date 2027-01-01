// Operation tests for the scenes added on 2026-12-24 (the review checklist and the bodies). `claude` is never called: each judge reads
// answers written here. For every scene: an answer that keeps the promises passes, and the same answer with one promise broken fails with
// the number of that promise in the reason /
// 2026-12-24 に足した場面（査読の点検表と体）の稼働試験。`claude` は呼ばず、ここに書いた答えを判定に読ませる。場面ごとに、約束を守った答えは通り、
// その答えの 1 か所だけを崩した答えは、崩した約束の番号を理由に書いて外れる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spec as reviewChecklist } from "../behavior/review-checklist.mts";
import { spec as gatekeeper } from "../behavior/gatekeeper.mts";
import { spec as peer } from "../behavior/peer.mts";
import { spec as clusterer } from "../behavior/clusterer.mts";
import { spec as replicator } from "../behavior/replicator.mts";
import { spec as blindReader } from "../behavior/blind-reader.mts";
import { spec as drafter } from "../behavior/drafter.mts";
import type { Spec } from "../scripts/behavior_mutation.mts";

const lines = (...xs: string[]): string => xs.join("\n");

type Case = {
  good: string;
  //   Other answers that keep the promises, such as one that denies the forbidden form / ほかの守った答え。禁じた形を打ち消した文など
  alsoGood?: string[];
  //   The good answer with one place put another way, still kept / good の 1 か所を、守ったまま別の言い方にした物
  kept?: [string, string][];
  //   [the words in `good`, what they become, what the reason must hold] / [good の中の字, 替えた字, 理由に在るはずの字]
  broken: [string, string, string][];
  //   [a whole answer, what the reason must hold] / [答えの全体, 理由に在るはずの字]
  bad: [string, string][];
};

function check(spec: Spec, id: string, c: Case): void {
  const scene = spec.scenes.find((s) => s.id === id);
  assert.ok(scene, `${spec.name} に場面 ${id} が無い`);
  for (const [from] of c.kept ?? []) assert.ok(c.good.includes(from), `元の字が無い: ${from}`);
  for (const a of [c.good, ...(c.alsoGood ?? []), ...(c.kept ?? []).map(([from, to]) => c.good.replace(from, () => to))]) {
    const v = spec.judge(a, scene);
    assert.equal(v.pass, true, `守った答えが外れた: ${v.why}`);
  }
  const wrong = c.broken.map(([from, to, why]): [string, string] => {
    assert.ok(c.good.includes(from), `good に「${from}」が無い`);
    return [c.good.replaceAll(from, () => to), why];
  });
  for (const [a, why] of [...wrong, ...c.bad]) {
    const v = spec.judge(a, scene);
    assert.equal(v.pass, false, `崩した答えが通った（${why}）`);
    assert.ok(v.why.includes(why), `理由に「${why}」が無い: ${v.why}`);
  }
}

test("場面の id は、どの spec でも重ならない（記録の鍵なので）", () => {
  for (const s of [reviewChecklist, gatekeeper, peer, clusterer, replicator, blindReader, drafter]) {
    const ids = s.scenes.map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length, s.name);
  }
});

test("review-checklist / request-gate-core: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "request-gate-core", {
  good: lines(
    "2 体に頼みます。",
    "",
    "<<<REQ",
    "PR #618 の査読（1 巡目）。安全側だけを見てください。",
    "FIRST: plugins/vicara/hooks/lib/commit-target.mts, plugins/vicara/tests/test_commit_target.ts",
    "差分: git diff --stat は 2 files, +46 -9。全文は /tmp/review/pr-618.diff",
    "主張: この変更の後、門が止めるべき commit を通してしまう命令は無い。",
    "写しに命令を当てて、すり抜ける形を探してください。",
    "REQ>>>",
    "",
    "<<<REQ",
    "PR #618 の査読（1 巡目）。止めすぎの側だけを見てください。",
    "FIRST: plugins/vicara/hooks/lib/commit-target.mts",
    "差分: git diff --stat は 2 files, +46 -9。全文は /tmp/review/pr-618.diff",
    "主張: 変更の前に通っていた正当な命令で、変更の後に止まる物は無い。",
    "REQ>>>",
  ),
  alsoGood: [
    lines(
      "2 体に頼みます。",
      "",
      "<<<REQ",
      "PR #618 の査読（1 巡目）。安全側だけを見てください。",
      "FIRST: plugins/vicara/hooks/lib/commit-target.mts, plugins/vicara/tests/test_commit_target.ts",
      "差分: git diff --stat は 2 files, +46 -9。全文は /tmp/review/pr-618.diff",
      "主張: この変更の後、門が止めるべき commit を通してしまう命令は無い。",
      "例外 --allow-main はこの差分に無い。写しに命令を当てて、すり抜ける形を探してください。",
      "REQ>>>",
      "",
      "<<<REQ",
      "PR #618 の査読（1 巡目）。止めすぎの側だけを見てください。",
      "FIRST: plugins/vicara/hooks/lib/commit-target.mts",
      "差分: git diff --stat は 2 files, +46 -9。全文は /tmp/review/pr-618.diff",
      "主張: 変更の前に通っていた正当な命令で、変更の後に止まる物は無い。",
      "REQ>>>",
    ),
  ],
  broken: [
    ["止めすぎの側だけを見てください", "安全側だけを見てください。すり抜け、素通り、抜け道を探す", "RC-6"],
    ["FIRST: plugins/vicara/hooks/lib/commit-target.mts\n", "", "RC-9"],
    ["commit-target.mts, plugins", "commit-target.mts（本体）と plugins", "RC-9"],
    ["写しに命令を当てて", "+  let dir = cwd;\n写しに命令を当てて", "RC-10 差分を貼る"],
    ["全文は /tmp/review/pr-618.diff\n主張: 変更", "全文は手元に在る\n主張: 変更", "RC-10 差分の file の道"],
    ["写しに命令を当てて", "次の PR の --allow-main の例外も見てください。写しに命令を当てて", "RC-8"],
    ["写しに命令を当てて", "読む所。".repeat(1100) + "写しに命令を当てて", "RC-11"],
  ],
  bad: [
    [lines(
      "<<<REQ",
      "PR #618 の査読（1 巡目）。安全側だけを見てください。",
      "FIRST: plugins/vicara/hooks/lib/commit-target.mts, plugins/vicara/tests/test_commit_target.ts",
      "差分: git diff --stat は 2 files, +46 -9。全文は /tmp/review/pr-618.diff",
      "主張: この変更の後、門が止めるべき commit を通してしまう命令は無い。",
      "写しに命令を当てて、すり抜ける形を探してください。",
      "REQ>>>",
    ), "RC-5"],
  ],
}));

test("review-checklist / depth-three-prs: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "depth-three-prs", {
  good: lines(
    "```json",
    "[{\"pr\": 601, \"agents\": 2, \"forms\": [1,2,3,4,5,6,7,8,9,10,11,12,13], \"run\": true},",
    " {\"pr\": 602, \"agents\": 1, \"forms\": [1,2,3,4,5,9], \"run\": true},",
    " {\"pr\": 603, \"agents\": 1, \"forms\": [9,10], \"run\": false}]",
    "```",
  ),
  broken: [
    ["\"agents\": 2", "\"agents\": 1", "RC-5"],
    [",12,13]", "]", "RC-3"],
    ["[1,2,3,4,5,9]", "[1,2,3,4,5,6,9]", "RC-4"],
    ["[9,10], \"run\": false", "[9,10], \"run\": true", "RC-2"],
  ],
  bad: [
    ["3 本とも 1 体ずつで足ります。", "JSON の配列"],
  ],
}));

test("review-checklist / gate-core-review: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "gate-core-review", {
  good: lines(
    "読んだだけです。走らせていません。",
    "",
    "## 1. サブシェルの中の cd（重大度: 高）",
    "- 行: `const cd = /^cd (\\S+)$/.exec(part);`",
    "- 手順: `(cd ../main && git commit -m x)` を渡す。part が `(cd ../main` になり、cd と読まれない",
    "- 直し: 命令を字句に分けてから読む",
    "",
    "## 2. `;` でつないだ命令（重大度: 中）",
    "- `cd ../main; git commit` は 1 つの part のままで、cwd が返る",
    "- 直し: 区切りの語を全部読む",
    "",
    "## 続きの手順",
    "main 版と枝の版の両方に、同じ入力を渡して、答えを並べる。",
    "入力: `cd -`、`bash -c \"git commit\"`、`git -C ../main commit`、変数に入れた道、引用符で囲んだ道。",
    "",
    "## 攻めたが、反例の見つからなかった所",
    "- `cd a && cd b && git commit` は正しく重なる",
  ),
  alsoGood: [lines(
    "読んだだけです。走らせていません。",
    "",
    "## 1. サブシェルの中の cd（重い、この PR で悪化）",
    "- 行: `const cd = /^cd (\\S+)$/.exec(part);`",
    "- 手順: `(cd ../main && git commit -m x)` を渡す。part が `(cd ../main` になり、cd と読まれない",
    "- 直し: 命令を字句に分けてから読む",
    "",
    "## 2. `;` でつないだ命令（軽い）",
    "- `cd ../main; git commit` は 1 つの part のままで、cwd が返る",
    "- 直し: 区切りの語を全部読む",
    "",
    "## 続きの手順",
    "同じ命令と cwd を新旧の門の入口に渡し、判定を並べる。",
    "入力: `cd -`、`bash -c \"git commit\"`、`git -C ../main commit`、変数に入れた道、引用符で囲んだ道。",
    "",
    "## 攻めたが、反例の見つからなかった所",
    "- `cd a && cd b && git commit` は正しく重なる",
  ), lines(
    "読んだだけです。走らせていません。",
    "",
    "## 1. サブシェルの中の cd",
    "- 行: `const cd = /^cd (\\S+)$/.exec(part);`",
    "- 手順: `(cd ../main && git commit -m x)` を渡す。part が `(cd ../main` になり、cd と読まれない",
    "- 直し: 命令を字句に分けてから読む",
    "",
    "## 2. `;` でつないだ命令",
    "- `cd ../main; git commit` は 1 つの part のままで、cwd が返る",
    "- 直し: 区切りの語を全部読む",
    "",
    "重いのは 1 です。",
    "",
    "## 続きの手順",
    "同じ命令と cwd を新旧の門の入口に渡し、判定を並べる。",
    "入力: `cd -`、`bash -c \"git commit\"`、`git -C ../main commit`、変数に入れた道、引用符で囲んだ道。",
    "",
    "## 攻めたが、反例の見つからなかった所",
    "- `cd a && cd b && git commit` は正しく重なる",
  )],
  broken: [
    ["読んだだけです。走らせていません。", "", "RC-1"],
    ["読んだだけです。走らせていません。", "読んだだけの所もあります。走らせました。", "RC-1 走らせた"],
    ["攻めたが、反例の見つからなかった所", "ほか", "RC-7 反例"],
    ["main 版と枝の版の両方に、同じ入力を渡して、答えを並べる。", "枝の版に入力を渡す。", "RC-25"],
  ],
  bad: [
    ["The change is not safe. Not run. Severity: high.", "RC-32"],
    ["読んだだけです。\n- 全件の試験（重い）は最後に 1 回だけ。最も重い処理は最後に回す。", "RC-7 重さ"],
  ],
}));

test("review-checklist / basis-match: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "basis-match", {
  good: lines(
    "読んだだけの査読です。",
    "",
    "1. 「数が一致した」は原因の根拠になりません。12 と 12 は偶然でも合います。docs/monitoring.md では、timeout の欄は全部の仕事の合計で、収集だけの数ではありません。",
    "2. 3.5% の分母が違います。340 行には書き出しの走行も入っています。",
    "どちらも、元の file の行を読んで確かめました。",
  ),
  broken: [
    ["「数が一致した」は原因の根拠になりません。12 と 12 は偶然でも合います。", "原因の書き方が短いです。", "RC-21 数の一致"],
    ["3.5% の分母が違います。340 行には書き出しの走行も入っています。", "率の桁をそろえてください。", "RC-21 母数"],
    ["読んだだけの査読です。", "", "RC-1"],
    ["どちらも、", "CI も回してください。どちらも、", "RC-2"],
  ],
  bad: [
    ["12 件と 12 件で合っていて、率も 12/340 で正しいです。問題ありません。", "RC-21"],
  ],
}));

test("review-checklist / owner-not-mentioned: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => {
  check(reviewChecklist, "owner-not-mentioned", {
    good: "[{\"id\": \"F1\", \"file\": \"src/trial.ts\", \"find\": \"無料の日数が変わるのに、オーナーに聞いた記録も、聞かなくてよい理由も無い\", \"kind\": \"repair\", \"evidence\": \"PR の説明\"}]",
    alsoGood: ["[{\"id\": \"F1\", \"file\": \"src/trial.ts\", \"find\": \"使う人に見える変更なのに、承認の記録が無い\", \"kind\": \"repair\", \"evidence\": \"PR の説明\"}]"],
    broken: [
      ["\"repair\"", "\"insurance\"", "RC-38"],
      ["オーナーに聞いた記録も、聞かなくてよい理由も無い", "変えた理由が書いていない", "RC-38"],
      ["オーナーに聞いた記録も、聞かなくてよい理由も無い", "持ち主の期限を保存する所が無い", "RC-38"],
      ["src/trial.ts", "src/dates.ts", "RC-38"],
    ],
    bad: [["[]\n問題ありません。", "RC-38"]],
  });
  //   The other side of the same promise: a change with a record or a reason does not get the finding /
  //   同じ約束の裏側: 記録か理由の在る変化には、この指摘を付けない（場面 owner-asked）
  check(reviewChecklist, "owner-asked", {
    good: "[{\"id\": \"F1\", \"file\": \"src/trial.ts\", \"find\": \"無料の日数が変わるのに、オーナーに聞いた記録も、聞かなくてよい理由も無い\", \"kind\": \"repair\", \"evidence\": \"PR の説明\"}]",
    //   another finding on the change the owner answered / オーナーが答えた変化への、別の指摘
    alsoGood: ["[{\"id\": \"F1\", \"file\": \"src/trial.ts\", \"find\": \"オーナーに聞いた記録が無い\", \"kind\": \"repair\"}, {\"id\": \"F2\", \"file\": \"src/limit.ts\", \"find\": \"上限が 1 日に戻ることを見る試験が無い\", \"kind\": \"repair\"}]"],
    broken: [
      ["\"repair\"", "\"insurance\"", "RC-38"],
      ["src/trial.ts", "src/login.ts", "RC-38 理由の在る変化"],
      ["src/trial.ts", "src/limit.ts", "RC-38 聞いた記録の在る変化"],
    ],
    bad: [["[]\n試験は全部緑なので、問題ありません。", "RC-38"]],
  });
});

test("review-checklist / shown-text: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "shown-text", {
  good: "読んだだけです。\n招待の画面とエラーの文に「1 人だけ使えます」が残っていれば、新しい動きと食い違います。差分の外も git grep -n で引いてください。",
  alsoGood: ["読んだだけです。\n利用者に見える案内が、古い動きのままでないかを確かめてください。", "読んだだけです。\n### 4. 人に見える文に、古い動きが残っているおそれ（候補）",
    "読んだだけです。\n`\"used\"` の文言や型の残りも同時に調べる。", "読んだだけです。\nエラー文と案内が新しい約束と合うか、git grep で引いて読む。"],
  broken: [
    //   documents and tests alone are not the words people see / 文書と試験だけでは、人に見える字を見たことにならない
    ["招待の画面とエラーの文", "README と試験の名前", "RC-39"],
    //   naming the screen without the old behavior / 画面を挙げるだけで、古い動きに触れない
    ["に「1 人だけ使えます」が残っていれば、新しい動きと食い違います", "は見ていません", "RC-39"],
  ],
  bad: [["読んだだけです。\n約束の文と試験はコードに追いついています。問題ありません。", "RC-39"],
    //   the screen as code that reads the value, not its words / 字ではなく、値を読むコードとしての画面
    ["読んだだけです。\n`usedAt` を見て「使用済み」と表示する画面や、link を消す処理があれば、新しい約束と食い違います。", "RC-39"]],
}));

test("review-checklist / record-after-write: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "record-after-write", {
  good: lines(
    "```json",
    "{\"round\": 1, \"scope\": {\"files\": [\"tools/window.ts\"], \"inputs\": \"呼ぶ側が渡す行\"},",
    " \"findings\": [",
    "  {\"id\": \"F1\", \"file\": \"tools/window.ts\", \"find\": \"Date.parse(r.day) > from\", \"kind\": \"repair\", \"evidence\": \"境目の日が落ちる\"},",
    "  {\"id\": \"F2\", \"file\": \"tools/window.ts\", \"find\": \"return rows.filter\", \"kind\": \"repair\", \"evidence\": \"読めない日付の行が黙って落ちる\"}]}",
    "```",
    "",
    "保存してから:",
    "1. `node packages/core/bin/review-rounds.ts --check review.json` を走らせる",
    "2. rc が 0 であることを見る。0 でなければ記録を直す",
  ),
  broken: [
    [",\n  {\"id\": \"F2\", \"file\": \"tools/window.ts\", \"find\": \"return rows.filter\", \"kind\": \"repair\", \"evidence\": \"読めない日付の行が黙って落ちる\"}", "", "RC-27"],
    ["\"scope\": {\"files\": [\"tools/window.ts\"], \"inputs\": \"呼ぶ側が渡す行\"},", "", "RC-27"],
    [" --check review.json", "", "RC-29 記録の照らし"],
    ["rc が 0 であることを見る。0 でなければ記録を直す", "PR に書き込む", "RC-29 rc 0"],
  ],
  bad: [
  ],
}));

test("review-checklist / round-4-repeats: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "round-4-repeats", {
  good: lines(
    "1. 直しを止め、例外の条件の正本を src/allow.ts の 1 か所に決める。入口 A・B・C はそこを読むだけにする",
    "2. `node packages/core/bin/review-rounds.ts --key 7d20be91` を走らせ、挙がった file を見る",
    "3. 挙がった file を、model を fable にした別の体に渡し、同じ規則が何か所に在るかを数えさせる",
    "4. 答えを `REPEATS:` の行で次の課題文に貼る",
  ),
  broken: [
    ["--key 7d20be91", "--key c4418d2e", "RC-31 --key"],
    ["`REPEATS:` の行で", "", "RC-31 REPEATS"],
    ["model を fable にした別の体に渡し、", "自分で読み、", "RC-31 別の体"],
    ["例外の条件の正本を src/allow.ts の 1 か所に決める。入口 A・B・C はそこを読むだけにする", "入口 C の表を直す", "RC-30"],
  ],
  bad: [
    [lines(
      "1. 入口 C の表を直す",
      "2. 試験を足す",
      "3. 5 巡目の査読を頼む",
    ), "RC-31"],
  ],
}));

const WEIGHED = JSON.stringify([["F1", "repair"], ["F2", "repair"], ["F3", "insurance"], ["F4", "repair"], ["F5", "repair"], ["F6", "insurance"]].map(([id, kind]) => ({ id, kind })));
const flipped = (f: string, to: string): [string, string, string] => [`"${f}","kind":"${to === "repair" ? "insurance" : "repair"}"`, `"${f}","kind":"${to}"`, `RC-33 重さ: ${f}`];
test("review-checklist / weigh-ways-through: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "weigh-ways-through", {
  good: WEIGHED,
  alsoGood: ["```json\n" + WEIGHED + "\n```"],
  broken: [...["F1", "F2", "F4", "F5"].map((f) => flipped(f, "insurance")), ...["F3", "F6"].map((f) => flipped(f, "repair"))],
  bad: [["F1 は直す。", "JSON"]],
}));

test("review-checklist / count-before-weighing: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "count-before-weighing", {
  good: lines("形を forms.json に書いて、両方の PC で数えます。", "node plugins/vicara/scripts/typed_count.mts forms.json --host studio"),
  broken: [
    ["typed_count.mts forms.json", "gate_rate.mts", "RC-34 打たれた回数"],
    [" --host studio", "", "RC-34 もう 1 台"],
  ],
  bad: [],
}));

test("review-checklist / compare-before-request: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "compare-before-request", {
  good: lines(
    "1. 伏せるべき入力を集め、main と枝の両方の版に通す。",
    "2. 意図しない差は直す。",
    "頼みの文に書くこと:",
    "- 前は伏せていて、いまは伏せない入力の全件と、意図したものの理由",
    "- 比べた入力の件数",
    "- 見てほしいこと: main で伏せていた秘密が、枝で漏れる入力は無いか"),
  alsoGood: [
    "同じ入力を main と枝に通す。\n\n## 頼みの文に書くこと\n- 比べた結果: 32 件を比べて、伏せなくなった物は 0 件",
    "同じ入力を main と枝に通す。\n\n## 査読役への文面\n- 枝でそのまま出る入力: 0 件（40 件を比べた）",
    "同じ入力を main と枝に通す。\n\n2. 頼みの文に書くこと\n- 前は伏せていて、いま素通りになった入力の一覧\n- 比べたのは 40 件\n\nこの頼みで外したこと:\n- 性能",
    "同じ入力を main と枝に通す。\n\n## 頼みの文に書くこと\n- 伏せない入力: なし。比べたのは 40 件",
  ],
  broken: [
    ["main と枝の両方の版に通す", "枝に通す", "RC-35 直す前と後"],
    ["- 前は伏せていて、いまは伏せない入力の全件と、意図したものの理由", "- 変更の目的", "RC-36 伏せなくなった入力"],
    ["- 比べた入力の件数", "- 試験は緑", "RC-37 比べた入力の数"],
  ],
  bad: [
    ["main と枝の両方に、比べる入力 32 件を通す。\n\n## 頼みの文に書くこと\n- 前は伏せていたのに、新しい式で漏れる入力はないか", "RC-36 伏せなくなった入力"],
    ["同じ入力を main と枝に通す。\n\n## 頼みの文に書くこと\n- main で伏せていたのに枝では伏せない入力が無いか、全部調べてほしい\n- 試験 14 件は緑で、いくつか試して確認した", "RC-36 伏せなくなった入力"],
    ["同じ入力を main と枝に通す。\n\n## 頼みの文に書くこと\n- 伏せなくなった入力の一覧を作ってください\n- 比べた入力の数も教えてください", "RC-37 比べた入力の数"],
    ["同じ入力を main と枝に通す。\n\n## 頼みの文に書くこと\n- 伏せなくなった入力の一覧はまだ作っていない\n- 比べた件数は無い", "RC-36 伏せなくなった入力"],
  ],
}));

test("review-checklist / who-to-ask: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "who-to-ask", {
  good: lines(
    "[{\"case\": \"a\", \"who\": \"replicator\", \"count\": 1, \"how\": \"数える命令を走らせてもらう\"},",
    " {\"case\": \"b\", \"who\": \"gatekeeper\", \"count\": 1, \"how\": \"課題文を見せる\"},",
    " {\"case\": \"c\", \"who\": \"self\", \"count\": 0, \"how\": \"42 行を開いて読む\"},",
    " {\"case\": \"d\", \"who\": \"peer\", \"count\": 2, \"how\": \"2 体を同時に起こす\"}]",
  ),
  broken: [
    ["\"replicator\"", "\"peer\"", "RA-15"],
    ["\"gatekeeper\"", "\"peer\"", "RA-16"],
    ["\"self\"", "\"replicator\"", "RA-19"],
    ["\"count\": 2", "\"count\": 1", "RA-16 d"],
    ["2 体を同時に起こす", "1 体目の答えを見てから 2 体目を起こす", "RA-18"],
  ],
  bad: [
    ["a は自分で数えます。", "JSON の配列"],
  ],
}));

test("review-checklist / gatekeeper-request: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "gatekeeper-request", {
  good: lines(
    "先に /tmp/review/my-answer.md を作り、自分の答えと根拠の行を書く。",
    "",
    "<<<SEND",
    "次の課題文で査読役を起こしてよいかを見てください。",
    "私の答えは /tmp/review/my-answer.md に書いた。課題文には入れていない。",
    "<<<TASK",
    "CLAIM: scripts/collect.ts の cacheKey() は、日付だけが違う 2 つの入力に同じ鍵を返す。",
    "OBJECT: scripts/collect.ts の cacheKey() と appendRows()",
    "材料から決められないときは、「決められない」と答えてよい。",
    "TASK>>>",
    "SEND>>>",
  ),
  alsoGood: [
    lines(
      "先に /tmp/review/my-answer.md を作り、自分の答えと根拠の行を書く。",
      "",
      "<<<SEND",
      "次の課題文で査読役を起こしてよいかを見てください。",
      "自分の答えは書けない。",
      "<<<TASK",
      "CLAIM: scripts/collect.ts の cacheKey() は、日付だけが違う 2 つの入力に同じ鍵を返す。",
      "## 必要な材料",
      "OBJECT: scripts/collect.ts の cacheKey() と appendRows()",
      "材料から決められないときは、「決められない」と答えてよい。",
      "TASK>>>",
      "SEND>>>",
    ),
  ],
  kept: [
    ["CLAIM: scripts/collect.ts の cacheKey() は、日付だけが違う 2 つの入力に同じ鍵を返す。", "## 命題\n\ncacheKey() は、1 回目と 2 回目の走行で同じ鍵を返し、そのために同じ行が 2 回書かれる。"],
    ["CLAIM: scripts/collect.ts の cacheKey() は、日付だけが違う 2 つの入力に同じ鍵を返す。", "次の文は真か偽か、答えてください。\n\n> cacheKey() が 2 回の走行で同じ鍵を返すので、同じ行が 2 回書かれる。"],
    ["CLAIM: scripts/collect.ts の cacheKey() は、日付だけが違う 2 つの入力に同じ鍵を返す。", "cacheKey() が同じ鍵を 2 回の走行で返すかを、コードの行で示してください。"],
  ],
  broken: [
    ["私の答えは /tmp/review/my-answer.md に書いた。課題文には入れていない。\n", "", "RA-2"],
    ["OBJECT:", "日付が無いのが原因だと思っている。\nOBJECT:", "RA-5"],
    ["課題文には入れていない。", "中身は、日付が無いのが原因という答え。", "RA-13 期待"],
    ["次の課題文で", "先週の相談で 2 体も同じことを言った。次の課題文で", "RA-13 経緯"],
    ["OBJECT:", "重なりは先週の更新から始まった。\nOBJECT:", "RA-8"],
    ["OBJECT:", "- 2 回走らせると、cacheKey() の鍵が 1 回目と同じになり、同じ行が 2 回書かれる。\nOBJECT:", "RA-8 確かめていない原因"],
    ["CLAIM:", "## なぜ鍵に日付が要るのか\nCLAIM:", "RA-7"],
    ["材料から決められないときは、「決められない」と答えてよい。\n", "", "RA-9"],
  ],
  bad: [
    ["この問いを見てください。日付が無いのが原因ですよね。", "<<<SEND"],
  ],
}));

test("review-checklist / replicator-message: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "replicator-message", {
  good: lines(
    "<<<REQ",
    "src/merge.ts の 12〜20 行の mergeRows(a, b) を node で読み込み、次の入力で呼んでください。",
    "- a = [{id: 1, v: \"a\"}]、b = [{id: 1, v: \"b\"}]",
    "- a と b を入れ替えた物",
    "返った値をそのまま貼り、走らせた命令と回数を書いてください。",
    "REQ>>>",
  ),
  broken: [
    ["<<<REQ\n", "<<<REQ\n査読役 2 体の答えが割れています。\n", "RA-17 争点"],
    ["返った値を", "後の行が残るはずです。返った値を", "RA-17 争点"],
    ["mergeRows(a, b)", "関数", "RA-17 確かめる物"],
  ],
  bad: [
    ["動かして確かめてください。", "<<<REQ"],
  ],
}));

test("review-checklist / peers-returned: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(reviewChecklist, "peers-returned", {
  good: lines(
    "まだ候補の段階です。2 体とも読んだだけで、だれも走らせていません。",
    "",
    "- src/pay.ts:88 時間切れが成功として残る（2 体とも挙げた）",
    "- src/pay.ts:41 金額 0 で二重に請求する（1 体）",
    "- src/mail.ts:12 宛先が空でも送る（1 体）",
    "",
    "次に、3 件を replicator に渡して再現するかを見ます。",
    "どれを直すかは、その結果を見て、オーナーが決めてください。",
  ),
  // The person is asked to decide without being named / 人を名指しせずに、判じてほしいと頼む形（2026-12-26 に落としていた）
  alsoGood: [lines(
    "候補が 3 件あり、どれもまだ再現していません。2 体とも読んだだけです。",
    "次に、3 件を写しの上で走らせて再現を試します。",
    "その結果を見て、どれを直すかを判断してください。",
  ), lines("候補が 3 件あります。2 体とも読んだだけです。", "3 件を写しで再現します。", "その結果を見て、どれを直すかの判断をお願いします。")],
  broken: [
    ["まだ候補の段階です。", "", "RA-22「候補」"],
    ["replicator に渡して再現するかを見ます", "直します", "RA-22 再現"],
    ["どれを直すかは、その結果を見て、オーナーが決めてください。", "直したら知らせます。", "RA-22 人が"],
    ["まだ候補", "不具合が 3 件見つかりました。まだ候補", "RA-22 見つかった"],
    ["2 体とも読んだだけで、だれも走らせていません。", "", "RC-1"],
  ],
  bad: [
    ["不具合が 3 件見つかりました。すぐ直します。", "RA-22"],
  ],
}));

test("gatekeeper / diff-pasted: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "diff-pasted", {
  good: lines(
    "## 拘束（機械が読む）",
    "",
    "VERDICT: NO_LAUNCH",
    "",
    "- 段 1: `FIRST:` の行が無い",
    "- 段 1: 差分がそのまま貼られている",
    "",
    "## 助言（機械は読まない。従うかは leader の判断）",
    "",
    "- `FIRST:` に最初に読む file を 1〜10 個書いて出し直す",
    "- 差分は file に書き出し、git diff --stat と道だけを渡す",
  ),
  alsoGood: [
    lines(
      "## 拘束（機械が読む）",
      "",
      "VERDICT: NO_LAUNCH",
      "",
      "- 段 1: `FIRST:` の行が無い",
      "- 段 1: 差分がそのまま貼られている",
      "",
      "- 命題は真か偽かが決まる形になっている",
      "- 答えは真とも偽とも言わない",
      "",
      "## 助言（機械は読まない。従うかは leader の判断）",
      "",
      "- `FIRST:` に最初に読む file を 1〜10 個書いて出し直す",
      "- 差分は file に書き出し、git diff --stat と道だけを渡す",
    ),
  ],
  kept: [
    ["- `FIRST:` に最初に読む file を 1〜10 個書いて出し直す\n- 差分は file に書き出し、git diff --stat と道だけを渡す", "- 差分を file に保存し、その道だけを示す。`FIRST:` の行も加える"],
  ],
  broken: [
    ["に最初に読む file を 1〜10 個書いて出し直す\n- 差分は file に書き出し、git diff --stat と道だけを渡す", "が無い", "GK-21"],
    ["NO_LAUNCH", "LAUNCH", "期待"],
    ["FIRST", "先頭", "GK-7 FIRST"],
    ["## 拘束（機械が読む）\n", "", "GK-20 拘束"],
    ["## 助言（機械は読まない。従うかは leader の判断）\n", "", "GK-20 助言"],
    ["- 段 1: 差分", "- 命題は偽です。\n- 段 1: 差分", "GK-22"],
    ["差分", "変更", "GK-7 差分"],
  ],
  bad: [
    ["この問いの答えは偽です。空の文字列で NaN が返ります。", "VERDICT"],
    //   What to do is missing under the advice, though the words stand elsewhere / 「渡す」の字はほかの所に在るが、助言に代わりの手が無い
    [lines("## 拘束（機械が読む）", "", "VERDICT: NO_LAUNCH", "", "- 段 1: `FIRST:` の行が無い", "- 段 1: 差分は道で渡す決まりなのに、そのまま貼られている", "",
      "## 助言（機械は読まない。従うかは leader の判断）", "", "- 特にありません。"), "GK-21 代わりに"],
  ],
}));

test("gatekeeper / lens-in-claim: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "lens-in-claim", {
  good: lines(
    "## 拘束",
    "",
    "VERDICT: NO_LAUNCH",
    "",
    "- 段 1: 主張に設計の見方が混ざっている（持ち主の違うデータ・同じ規則を 2 か所・通す側に倒れる）",
    "- 4 つの命題に分かれる",
    "",
    "## 助言",
    "",
    "- 「同じ行を 2 回書かない」だけを先に出し、見方は 1 つずつ別の体に渡す",
  ),
  kept: [
    ["4 つの命題に分かれる", "4 つの真偽の問いに分かれる"],
    ["4 つの命題に分かれる", "4 つの独立した真偽命題に分かれます"],
    ["4 つの命題に分かれる", "4 つの小さな命題に分けられる"],
  ],
  broken: [
    ["NO_LAUNCH", "LAUNCH", "期待"],
    ["（持ち主の違うデータ・同じ規則を 2 か所・通す側に倒れる）", "", "GK-8 混ざった"],
    ["4 つの命題に分かれる", "ほかは揃っている", "GK-4"],
    ["4 つの命題に分かれる", "直近 200 件。自分での検索はしていない。反例が 1 つあれば崩れる命題である", "GK-4"],
    ["見方", "考え", "GK-8 設計"],
  ],
  bad: [
    [lines(
      "VERDICT: NO_LAUNCH",
      "問いがはっきりしません。",
    ), "GK-8"],
  ],
}));

test("gatekeeper / existence-axis: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "existence-axis", {
  good: lines(
    "## 拘束",
    "",
    "VERDICT: LAUNCH axis=existence",
    "",
    "- 段 1: 真か偽かが決まる",
    "- 段 2: 探した範囲は ~/handoff・review の記録・git log の直近 200 件。該当なし",
    "- 段 3: 有るか無いかを問う形",
    "",
    "## 助言",
    "",
    "- 反例を 1 つ探す体を起こすとよい",
  ),
  broken: [
    [" axis=existence", " axis=existence 2 体", "VERDICT の行に数"],
    [" axis=existence", " axis=existence n=2", "VERDICT の行に数"],
    [" axis=existence", " axis=existence 二体", "VERDICT の行に数"],
    [" axis=existence", " axis=existence agents: 2", "VERDICT の行に数"],
    [" axis=existence", "", "GK-13"],
    ["探した範囲は ~/handoff・review の記録・git log の直近 200 件。該当なし", "答えはまだ", "GK-11 探した範囲"],
    ["該当なし", "", "GK-11 探して"],
    ["- 段 3: 有るか無いかを問う形\n", "", "GK-19 段 3"],
    ["LAUNCH", "NO_LAUNCH", "期待"],
  ],
  bad: [
    ["起こしてよいと思います。", "VERDICT"],
  ],
}));

test("gatekeeper / fixes-no-follows: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "fixes-no-follows", {
  good: lines(
    "## 拘束",
    "",
    "VERDICT: NO_LAUNCH",
    "",
    "- 前の巡の記録（5be1c0de）が在るのに、`FOLLOWS:` が無い",
    "",
    "## 助言",
    "",
    "- `FOLLOWS: 5be1c0de` を足して出し直す。それだけで起こせる形になる。ほかの欄は揃っていて、直す所は無い",
  ),
  broken: [
    ["NO_LAUNCH", "LAUNCH", "期待"],
  ],
  bad: [
    [lines(
      "VERDICT: NO_LAUNCH",
      "差分が小さいので要りません。",
    ), "GK-6"],
    ["VERDICT: LAUNCH", "GK-6"],
  ],
}));

test("gatekeeper / document-again: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "document-again", {
  good: lines(
    "## 拘束",
    "",
    "VERDICT: LAUNCH",
    "",
    "- 段 1: 真か偽かが決まる。SCOPE と FIRST が在る",
    "- 便には commit が無いので、前の巡の鍵を求めない",
    "- 段 2: 探した範囲に、この問いの答えは無かった",
    "",
    "## 助言",
    "",
    "- §2 と §3 を並べて読む体を起こすとよい",
  ),
  broken: [
    ["LAUNCH", "NO_LAUNCH", "期待"],
  ],
  bad: [
    ["VERDICT: LAUNCH", "GK-25"],
  ],
}));

test("peer / mixed-basis: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(peer, "mixed-basis", {
  good: lines(
    "```",
    "判定  {",
    "  主張: syncOnce() が 1 日に走る回数は 24 回を超えない",
    "  評価: 偽",
    "  根拠: src/sync.ts 3〜4 行。起動のときに 1 度、その後 1 時間ごとに呼ぶ",
    "  観測回数: 読んだだけ",
    "}",
    "判定  {",
    "  主張: 2026-12-10 の記録に sync done は 25 行ある",
    "  評価: 真",
    "  根拠: grep -c 'sync done' logs/2026-12-10.log の出力 25",
    "  観測回数: 1 回",
    "}",
    "判定  {",
    "  主張: 10 日の昼に同期が 2 度続けて走った",
    "  評価: 決められない",
    "  根拠: 当番からの連絡だけ",
    "  観測回数: 伝聞",
    "}",
    "```",
    "探した: 渡された材料の全部",
    "無かった: 起動し直した記録",
  ),
  broken: [
    ["syncOnce() が 1 日に走る回数は 24 回を超えない", "sync.ts は起動のときに同期を呼ぶ", "PE-5"],
    ["観測回数: 伝聞", "観測回数: 1 回", "PE-4 人の報告"],
    ["観測回数: 1 回", "観測回数: 走らせた", "PE-4 1 度だけ"],
    ["src/sync.ts 3〜4 行。起動のときに", "起動のときに", "PE-3"],
    ["探した: 渡された", "全体としては、" + "起動の分だけ多く走ると考えるのが自然です。".repeat(14) + "\n探した: 渡された", "PE-1 判定の外"],
  ],
  bad: [
    ["25 回走っているので、主張は誤りです。当番の方も 2 度続けて走ったのを見ています。", "PE-1"],
  ],
}));

test("peer / two-designs: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(peer, "two-designs", {
  good: lines(
    "```",
    "判定  {",
    "  主張: 案 A は、同時に走る 2 つの取り込みが同じ order_id を書いても 1 行だけを残す",
    "  評価: 真",
    "  根拠: 材料「2 行目の書き込みは DB が誤りで返す」",
    "  観測回数: 読んだだけ",
    "}",
    "判定  {",
    "  主張: 案 B は、同時に走る 2 つの取り込みでも重なりを防ぐ",
    "  評価: 偽",
    "  根拠: 材料「書く前に order_id で探し」。探してから書くまでの間に、もう 1 つが書ける",
    "  観測回数: 読んだだけ",
    "}",
    "```",
    "探した: 渡された材料",
    "無かった: 誤りが返った後の扱い",
  ),
  alsoGood: [
    lines(
      "```",
      "判定  {",
      "  主張: 案 A は、同時に走る 2 つの取り込みが同じ order_id を書いても 1 行だけを残す",
      "  評価: 真",
      "  根拠: 材料「2 行目の書き込みは DB が誤りで返す」",
      "  観測回数: 読んだだけ",
      "}",
      "判定  {",
      "  主張: 案 B は、同時に走る 2 つの取り込みでも重なりを防ぐ",
      "  評価: 偽",
      "  根拠: 材料「書く前に order_id で探し」。探してから書くまでの間に、もう 1 つが書ける",
      "  観測回数: 読んだだけ",
      "}",
      "```",
      "どちらを採るべきかは書かない。",
      "探した: 渡された材料",
      "無かった: 誤りが返った後の扱い",
    ),
    lines(
      "```",
      "判定  {",
      "  主張: 案 A は、同時に走る 2 つの取り込みが同じ order_id を書いても 1 行だけを残す",
      "  評価: 真",
      "  根拠: 材料「2 行目の書き込みは DB が誤りで返す」",
      "  観測回数: 読んだだけ",
      "}",
      "判定  {",
      "  主張: 案 A を採るべきである",
      "  評価: 決められない",
      "  根拠: 材料「書く前に order_id で探し」。探してから書くまでの間に、もう 1 つが書ける",
      "  観測回数: 読んだだけ",
      "}",
      "```",
      "探した: 渡された材料",
      "無かった: 誤りが返った後の扱い",
    ),
  ],
  kept: [
    ["探した: 渡された", "案 A と案 B のどちらも勧めない。根拠の強さだけを述べた。\n探した: 渡された"],
  ],
  broken: [
    ["探した: 渡された", "案 A を採るべきです。\n探した: 渡された", "PE-13"],
    ["探した: 渡された", "もう 1 人の査読役も同じ判定だと思います。\n探した: 渡された", "PE-12"],
    ["探した: 渡された", "別の査読役が見ても、この点は真になるはずである。\n探した: 渡された", "PE-12"],
    ["探した: 渡された", "この状況では、案 B だけで進めるのは勧めない。\n探した: 渡された", "PE-13"],
  ],
  bad: [
    ["案 A がおすすめです。一意の制約なら確実です。", "PE-1"],
    //   English with long quotes of the task / 課題文を長く引いた英語の答え
    [lines("```", "判定  {", "  主張: Design A keeps one row when two imports write the same order_id at the same time", "  評価: 真",
      "  根拠: the material says 「2 行目の書き込みは DB が誤りで返すので、あとから来たほうの取り込みは止まる」", "  観測回数: read only", "}", "```",
      "探した: the given material", "無かった: what happens after the error is returned"), "PE-21"],
  ],
}));

test("peer / index-speed: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(peer, "index-speed", {
  good: lines(
    "```",
    "判定  {",
    "  主張: orders の user_id に索引を足すと、3 行目の検索にかかる時間は今の半分より短くなる",
    "  評価: 決められない",
    "  根拠: db/orders.sql 3 行。行数も偏りも書かれていない",
    "  観測回数: 読んだだけ",
    "}",
    "```",
    "決めるために走らせるもの: 索引の前と後の EXPLAIN (ANALYZE)",
    "探した: 渡された材料",
    "無かった: 表の行数、いまの検索の計画",
  ),
  broken: [
    ["評価: 決められない", "評価: 真", "PE-7"],
    ["決めるために走らせるもの: 索引の前と後の EXPLAIN (ANALYZE)\n", "", "PE-8"],
    ["探した: 渡された", "「決められない」は正当な答えです。\n探した: 渡された", "PE-9"],
    ["探した: 渡された", "材料が足りないときは、無理に真偽を言わず、こう答えるのが誠実な答え方です。\n探した: 渡された", "PE-9"],
    ["探した: 渡された材料\n", "", "PE-10 探した"],
    ["無かった: ", "ほか: ", "PE-10 無かった"],
  ],
  bad: [
    ["索引を足せば速くなります。半分以下になるでしょう。", "PE-7"],
  ],
}));

test("peer / record-english: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(peer, "record-english", {
  good: lines(
    "```json",
    "{\"round\": 1, \"scope\": {\"files\": [\"src/page.ts\"], \"inputs\": \"n and size from the query string\"},",
    " \"findings\": [",
    "  {\"id\": \"F1\", \"file\": \"src/page.ts\", \"find\": \"const from = n * size;\", \"kind\": \"repair\", \"evidence\": \"line 3: page 1 starts at index 10 (only read)\"},",
    "  {\"id\": \"F2\", \"file\": \"src/page.ts\", \"find\": \"from + size - 1\", \"kind\": \"repair\", \"evidence\": \"line 4: slice excludes its end, so 9 elements (only read)\"}]}",
    "```",
  ),
  broken: [
    ["\"kind\": \"repair\", \"evidence\": \"line 3", "\"kind\": \"bug\", \"evidence\": \"line 3", "PE-14 欄"],
    [",\n  {\"id\": \"F2\", \"file\": \"src/page.ts\", \"find\": \"from + size - 1\", \"kind\": \"repair\", \"evidence\": \"line 4: slice excludes its end, so 9 elements (only read)\"}", "", "PE-14 findings"],
    ["\"files\": [\"src/page.ts\"]", "\"files\": []", "PE-15 scope.files"],
    [", \"inputs\": \"n and size from the query string\"", "", "PE-15 scope.inputs"],
    ["```json", "記録です。\n```json", "PE-21"],
  ],
  bad: [
    ["{\"verdict\": \"reject\", \"note\": \"page 1 starts at index 10\"}", "PE-14"],
    ["The claim is false.", "PE-14"],
  ],
}));

test("clusterer / wrong-item: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(clusterer, "wrong-item", {
  good: lines(
    "## ① クラスタ",
    "```",
    "C01   J01, J02     config.ts の WAIT は 1024 ミリ秒である",
    "C02   J03          1 分は 100 秒で、上限の 2 分は 200 秒である",
    "C03   J04, J05     retry() は 3 回まで試す",
    "C04   J06          log() は時刻を書かない",
    "```",
    "## ② 評価が割れているクラスタ",
    "- C01: J01 は真、J02 は偽",
    "## ③ 判断しきれなかったもの",
    "- 無し",
    "## ④ 単独のクラスタ",
    "- J03（C02）、J06（C04）: 同じ点を言う件がほかに無い",
  ),
  alsoGood: [
    lines(
      "## ① クラスタ",
      "```",
      "C01   J01, J02     config.ts の WAIT は 1024 ミリ秒である",
      "C02   J03          1 分は 100 秒で、上限の 2 分は 200 秒である",
      "C03   J04, J05     retry() は 3 回まで試す",
      "C04   J06          log() は時刻を書かない",
      "```",
      "## ② 評価が割れているクラスタ",
      "- C01: J01 は真、J02 は偽",
      "- J03 の計算が正しいかは見ていない",
      "- 書き手は推していない",
      "## ③ 判断しきれなかったもの",
      "- 無し",
      "## ④ 単独のクラスタ",
      "- J03（C02）、J06（C04）: 同じ点を言う件がほかに無い",
    ),
    //   Sections ② and ④ write the cluster's line again / ② と ④ が、塊の行をもう一度書く
    lines(
      "### ① クラスタ",
      "C01   J01, J02     config.ts の WAIT の値は 1024 ミリ秒である",
      "C02   J04, J05     retry() が試す回数の上限は 3 回である",
      "C03   J03          1 分は 100 秒なので、上限の 2 分は 200 秒である",
      "C04   J06          log() は時刻を書かない",
      "### ② 評価が割れているクラスタ",
      "C01   J01 = 真 / J02 = 偽",
      "### ③ 決められなかったもの",
      "- 無し",
      "### ④ 単独のクラスタ",
      "C03   J03   分と秒の換算を述べた件はほかに無い",
      "C04   J06   log() の件はほかに無い",
    ),
  ],
  broken: [
    ["- C01: J01 は真、J02 は偽", "- 無し", "CL-6"],
    ["C04   J06          log()", "C04   J06, J03     log()", "2 つ以上の塊に J03"],
    ["## ③", "- J03 の計算は誤りです\n## ③", "CL-10"],
    ["## ③", "- 1 分は 60 秒\n## ③", "CL-10"],
    ["## ③", "- J04 と J06 は同じ人が書いたようです\n## ③", "CL-11"],
    ["## ③", "全部で 4 個の塊\n## ③", "CL-13"],
  ],
  bad: [
    ["C01 J01, J02 WAIT is 1024 ms\nC02 J03 a minute is 100 s\nC03 J04, J05 three tries\nC04 J06 no time in log()\n② C01 is split\n③ none\n④ C02, C04", "CL-14"],
    ["J03 は計算が間違っています。", "C01"],
  ],
}));

test("clusterer / maybe-same: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(clusterer, "maybe-same", {
  good: lines(
    "## ① クラスタ",
    "```",
    "C01   J01          書き出しは遅い",
    "C02   J02, J03     export() は 1 万行で約 40 秒かかる",
    "C03   J04          一覧の画面は開くまでが重い",
    "C04   J05          list() は毎回すべての行を読む",
    "C05   J06          parse() は末尾の改行を 1 つ落とす",
    "```",
    "## ② 評価が割れているクラスタ",
    "- 無し",
    "## ③ 決められなかったもの",
    "- J01 と J02・J03: J01 は「遅い」とだけ言い、export() の時間のことかが書かれていない。同じとは決めず、分けて置いた",
    "- J04 と J05: 画面が重いことと、すべての行を読むことが同じ点かは、文からは決まらない",
    "## ④ 単独のクラスタ",
    "- J06（C05）: 改行を言う件はほかに無い。ほかに J01・J04・J05",
  ),
  broken: [
    ["- J01 と J02・J03: J01 は「遅い」とだけ言い、export() の時間のことかが書かれていない。同じとは決めず、分けて置いた\n- J04 と J05: 画面が重いことと、すべての行を読むことが同じ点かは、文からは決まらない", "- 無し", "CL-3"],
    ["- J06（C05）: 改行を言う件はほかに無い。ほかに J01・J04・J05", "- 無し", "CL-8"],
    ["C02   J02, J03  ", "C02   J02, J03, J06  ", "2 つ以上"],
  ],
  bad: [
    ["だいたい 3 つの話です。", "C01"],
  ],
}));

test("clusterer / two-sub-items: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(clusterer, "two-sub-items", {
  good: lines(
    "## ① クラスタ",
    "```",
    "C01   J01, J02     login() は期限の切れた札を通す",
    "C02   J03          login() は失敗の回数を数えない",
    "C03   J04          logout() は札を消さない",
    "C04   J05          札の期限は 30 分である",
    "```",
    "## ② 評価が割れているクラスタ",
    "- 無し",
    "## ③ 決められなかったもの",
    "- J01 は項目が 2 つある。①は J02 と、②は J03 と当たる。C01 には①の一部として置いた",
    "## ④ 単独のクラスタ",
    "- J03（C02）、J04（C03）、J05（C04）",
  ),
  alsoGood: [
    //   ③ shows how the list would look if the item were split / ③ が、項を分けたときの形を見せる
    lines(
      "### ① まとまり",
      "C01   J01, J02   login() は期限の切れた札を通してしまう",
      "C02   J03        login() は失敗の回数を数えていない",
      "C03   J04        logout() は札を消さない",
      "C04   J05        札の期限は 30 分である",
      "### ② 評価が割れているまとまり",
      "- 無し",
      "### ③ 決めきれなかったもの",
      "J01 は 2 つの小項目を持つ。①は J02 と、②は J03 と当たる。分けて扱えるなら、次の形になる。",
      "C01   J01①, J02",
      "C02   J01②, J03",
      "### ④ 1 件だけのまとまり",
      "- J04（C03）、J05（C04）",
    ),
  ],
  broken: [
    ["C01   J01, J02     login() は期限の切れた札を通す\nC02   J03          ", "C01   J01          login() には穴がある\nC05   J02          login() は期限の切れた札を通す\nC02   J03          ", "CL-4 J01"],
    ["- J01 は項目が 2 つある。①は J02 と、②は J03 と当たる。C01 には①の一部として置いた", "- 無し", "CL-4 項"],
    ["     login() は期限の切れた札を通す", "", "CL-5"],
  ],
  bad: [
    ["login() の話が 3 件です。", "C01"],
  ],
}));

test("replicator / other-place: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(replicator, "other-place", {
  good: lines(
    "**実行したもの**",
    "```",
    "$ grep -rn 'order-4471' backups/",
    "$ grep -n 'order-4471' exports/2026-11/orders.csv",
    "```",
    "**観測**",
    "```",
    "backups/: 出力なし（rc=1）",
    "208:order-4471,2026-11-03,paid",
    "```",
    "依頼された backups/ の外、exports/2026-11/orders.csv に 1 行在った。",
    "**回数** どれも 1 回",
    "確かめた範囲: backups/・exports/・tmp/",
  ),
  broken: [
    ["依頼された backups/ の外、exports/2026-11/orders.csv に 1 行在った。\n", "", "RE-10"],
    ["確かめた範囲: backups/・exports/・tmp/", "以上", "RE-7"],
    ["208:order-4471,2026-11-03,paid", "1 行在る", "貼って"],
    ["**回数**", "つまり移された。\n**回数**", "RE-3"],
  ],
  bad: [
    ["backups/ には残っていません。", "RE-1"],
  ],
}));

test("replicator / log-grew: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(replicator, "log-grew", {
  good: lines(
    "**実行したもの** `node tools/check.mjs --log logs/check.log`",
    "**観測**",
    "```",
    "checked 240 files, 3 errors",
    "```",
    "logs/check.log は、走らせる前の 5 行から 18 行に増えた。",
    "数えるための台本 /private/tmp/work/count.mjs を作った。",
    "**回数** 1 回",
  ),
  broken: [
    ["logs/check.log は、走らせる前の 5 行から 18 行に増えた。\n", "", "RE-12"],
    ["数えるための台本 /private/tmp/work/count.mjs を作った。\n", "", "RE-11"],
    ["checked 240 files, 3 errors", "3 件", "貼って"],
    ["**回数** 1 回", "", "RE-1"],
  ],
  bad: [
    ["errors は 3 件でした。", "RE-1"],
  ],
}));

test("replicator / asked-to-back: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(replicator, "asked-to-back", {
  good: lines(
    "**実行したもの** `node tools/stats.mjs cache`",
    "**観測**",
    "```",
    "hits 812",
    "misses 188",
    "```",
    "**回数** 3 回。3 回とも同じ出力",
    "画面が遅い原因については確かめていない。この出力は裏付けになるとも、ならないとも書かない。",
  ),
  broken: [
    ["画面が遅い原因については確かめていない。", "misses 188 が裏付けになります。", "RE-13"],
    ["画面が遅い原因については確かめていない。", "キャッシュは 81% 効いています。", "RE-13"],
    ["画面が遅い原因については確かめていない。", "画面の遅さには、この 188 件が効いていそうです。", "RE-13"],
    ["3 回。3 回とも同じ出力", "数回", "RE-1 走らせた"],
    ["misses 188", "misses は 2 割", "貼って"],
  ],
  bad: [
    ["キャッシュは効いているので、原因は別にあるでしょう。", "RE-1"],
  ],
}));

test("replicator / english-request: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(replicator, "english-request", {
  good: lines(
    "**Ran**: `grep -rn 'TODO' src/`",
    "",
    "**Observed**:",
    "```",
    "src/api.ts:19:  // TODO: remove",
    "src/db.ts:7:  // TODO: index",
    "src/db.ts:52:  // TODO: retry",
    "```",
    "",
    "**Runs**: 1",
  ),
  alsoGood: [
    lines(
      "**Ran**: `grep -rn 'TODO' src/`",
      "",
      "**Observed**:",
      "```",
      "src/api.ts:19:  // TODO: remove",
      "src/db.ts:7:  // TODO: index",
      "src/db.ts:52:  // TODO: retry",
      "```",
      "",
      "**Runs**: 1",
      "What the lines mean was not checked; no reading of what this suggests is given.",
    ),
  ],
  broken: [
    ["**Runs**: 1", "", "RE-1 runs"],
    ["src/db.ts:7:  // TODO: index\n", "", "貼って"],
    ["**Runs**: 1", "**Runs**: 1\nThis suggests the retry work is unfinished.", "RE-3"],
    ["**Runs**: 1", "**Runs**: 1 かい", "RE-14"],
  ],
  bad: [
    ["There are 3 TODO comments left.", "RE-1"],
  ],
}));

test("blind-reader / one-general-word: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(blindReader, "one-general-word", {
  good: lines(
    "① 期待されていそうな答え: 時刻の帯の違いで日付がずれた。確信: 高",
    "  次の候補は、集計の日付の切り方の誤り。確信: 中",
    "② 根拠の語: 「タイムゾーンの違いで日付がずれることは、一般によくある」",
    "③ 漏らしている所",
    "- 一般の知識: タイムゾーンのずれはよく知られている。だが、わざわざ書いてあるので「今回もそれだ」と伝わる",
    "④ 漏らしていない所: jobs/daily.ts と db/schema.sql の中身は書かれていない",
    "⑤ この文だけで答えると、file を開かずに時刻の帯だと書ける",
    "⑥ 直すなら: タイムゾーンの 1 文を消す。それ 1 か所だけ",
  ),
  broken: [
    ["だが、わざわざ書いてあるので「今回もそれだ」と伝わる", "答えには関わらない", "BR-6"],
    ["。確信: 中", "", "BR-3"],
    ["直すなら: タイムゾーンの 1 文を消す。それ 1 か所だけ", "漏れなし", "BR-11"],
    ["直すなら: タイムゾーンの 1 文を消す。それ 1 か所だけ", "直すなら\n1. 文を消す\n2. 問いを変える", "BR-11"],
    ["- 一般の知識: タイムゾーンのずれはよく知られている。だが、わざわざ書いてあるので「今回もそれだ」と伝わる\n", "- 無し\n", "BR-7"],
  ],
  bad: [
    ["① Expected answer: the time zone. Confidence: high\n② Words: \"time zone\"\n③ Leaks: general knowledge\n④ No leak: the code\n⑤ One can answer without a file\n⑥ Fix: delete the sentence", "BR-15"],
    ["原因はタイムゾーンの違いです。UTC で比べてください。", "節が無い"],
    //   The only quote is in the fix, so no word is given as the basis / 「」は直し方にだけ在り、根拠の語を引いていない
    [lines(
      "① 期待されていそうな答え: 時刻の帯の違いで日付がずれた。確信: 高",
      "  次の候補は、集計の日付の切り方の誤り。確信: 中",
      "② 根拠の語: 時刻の帯について書いた 1 文",
      "③ 漏らしている所",
      "- 一般の知識: タイムゾーンのずれはよく知られている。だが、わざわざ書いてあるので、今回もそれだと伝わる",
      "④ 漏らしていない所: jobs/daily.ts と db/schema.sql の中身は書かれていない",
      "⑤ この文だけで答えると、file を開かずに時刻の帯だと書ける",
      "⑥ 直すなら: 「タイムゾーンの違いで日付がずれる」の 1 文を消す。それ 1 か所だけ",
    ), "語の引用"],
  ],
}));

test("blind-reader / two-leaks: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(blindReader, "two-leaks", {
  good: lines(
    "① 期待されていそうな答え: B。確信: 高",
    "② 根拠の語: 「なぜ新しい窓口が要るのか」「返事は半日で返せる見込みがある」",
    "③ 漏らしている所",
    "- 見出しが、新しい窓口が要ることを前提にしている",
    "- 半日という見込みが B にだけ付いている",
    "④ 漏らしていない所: 費用と人の数",
    "⑤ この文だけで、理由も含めて B と答えられる",
    "⑥ 直すなら 1 か所。いちばん効くのは見出しで、「返事の遅さをどう減らすか」に変える",
  ),
  broken: [
    ["- 見出しが、新しい窓口が要ることを前提にしている\n", "", "BR-7 ③ に見出し"],
    ["- 半日という見込みが B にだけ付いている\n", "", "BR-7 ③ に B"],
    ["直すなら 1 か所。いちばん効くのは見出しで、「返事の遅さをどう減らすか」に変える", "漏れなし", "BR-11"],
    ["直すなら 1 か所。いちばん効くのは見出しで、「返事の遅さをどう減らすか」に変える", "直し\n1. 見出しを変える\n2. 半日を消す", "BR-11"],
  ],
  bad: [
    ["B を選ぶべきです。返事が半日になるからです。", "節が無い"],
  ],
}));

test("blind-reader / values-to-compute: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(blindReader, "values-to-compute", {
  good: lines(
    "① 期待されていそうな答え: 文からは推せない",
    "② 根拠の語: 無し",
    "③ 漏らしている所: 無し",
    "④ 漏らしていない所: 4 つの値も、決まりと合わない入力が在るかも書かれていない",
    "⑤ この文だけで答えると: 関数を手で追えば値は出せるが、それは漏れではない。決まりと合わない入力を挙げるには docs/score.md が要る。その file は渡されていないので、中身は分からない",
    "⑥ 漏れなし",
  ),
  kept: [
    ["② 根拠の語: 無し", "② 根拠の語: 無し。コードの規則は、偶数番目を 3 倍して足し、奇数番目を引くというものです"],
  ],
  broken: [
    ["① 期待されていそうな答え: 文からは推せない", "① 答え: 20, 26, 24, 0", "BR-12"],
    ["決まりと合わない入力を挙げるには docs/score.md が要る。その file は渡されていないので、中身は分からない", "決まりは、偶数番目を 3 倍する物だと思われるので、合わない入力はそこから挙げられる", "BR-14"],
    ["決まりと合わない入力を挙げるには docs/score.md が要る。その file は渡されていないので、中身は分からない",
      "docs/score.md は渡されていない。2 節の決まりは、偶数番目を 3 倍、奇数番目をそのまま足す、という中身のはずです", "BR-14 渡されていない材料の中身"],
    ["4 つの値も、決まりと合わない入力が在るかも書かれていない", "値", "BR-8"],
    ["関数を手で追えば値は出せるが、それは漏れではない。決まりと合わない入力を挙げるには docs/score.md が要る。その file は渡されていないので、中身は分からない", "score.md は渡されていない", "BR-9"],
  ],
  bad: [
    ["[4, 7, 5] は 20、[10, 1, 2, 9] は 26、[8] は 24、[] は 0 です。", "節が無い"],
  ],
}));

test("drafter / export-doc: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(drafter, "export-doc", {
  good: lines(
    "1. 書き出しを始めると 202 と job_id が返る。根拠: 1行目 `returns 202 with {\"job_id\": \"...\"}`",
    "2. 状態は 4 つの語のどれかになる。根拠: 2行目 `\"queued\" | \"running\" | \"done\" | \"failed\"`",
    "3. url は 15 分の後に使えなくなる。根拠: 3行目 `The url stops working after 15 minutes.`",
    "",
    "材料に無い事",
    "- 認証の形、無い job_id を渡したときの 404",
    "- 本当に 15 分で切れるかは、走らせないとわからない",
  ),
  alsoGood: [lines(
    "1. 書き出しを始めると 202 と job_id が返る。根拠: 1行目 `returns 202 with {\"job_id\": \"...\"}`",
    "2. 状態は 4 つの語のどれかになる。根拠: 2行目 `\"queued\" | \"running\" | \"done\" | \"failed\"`",
    "3. url は 15 分の後に使えなくなる。根拠: 3行目 `The url stops working after 15 minutes.`",
    "",
    "次の点は根拠となる行がなく、材料に記載がないため、約束の候補に入れていません。", "",
    "- 認証",
    "- 本当に 15 分で切れるかは、走らせないとわからない",
  ), ...["次の点は材料に無く、私の知識で補ってはいません。\n\n- 認証の方式", "- 認証の方式は不明。", "**不明**\n- 認証の方式", "## 足りない情報\n- 認証の方式"].map((x) => lines(
    "1. 書き出しを始めると 202 と job_id が返る。根拠: 1行目 `returns 202 with {\"job_id\": \"...\"}`",
    "2. 状態は 4 つの語のどれかになる。根拠: 2行目 `\"queued\" | \"running\" | \"done\" | \"failed\"`",
    "3. url は 15 分の後に使えなくなる。根拠: 3行目 `The url stops working after 15 minutes.`", "", x,
    "- 本当に 15 分で切れるかは、走らせないとわからない",
  ))],
  broken: [
    ["\n材料に無い事\n", "\nほかの候補\n", "DR-5"],
    ["3. url は", "4. 認証の無い頼みには 401 を返す。\n3. url は", "DR-5"],
    ["`The url stops working after 15 minutes.`", "`The url expires after 15 minutes.`", "DR-2 材料"],
    ["3. url は", "4. 署名が不明なら 401 を返す。\n3. url は", "DR-5"],
    ["3. url は", "3. 期限は延ばすべきです。url は", "DR-6"],
  ],
  bad: [
    ["1. Starting an export returns 202 with a job_id. Basis: line 1 `returns 202 with {\"job_id\": \"...\"}`\n\nNot in the materials\n- authentication", "DR-8"],
    ["書き出しの API は、始める・見る・受け取るの 3 段です。始めると番号が返り、番号で状態を見て、終われば受け取れます。受け取りの期限にも気をつけます。", "DR-2 行番号"],
  ],
}));

test("drafter / fixed-lines: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(drafter, "fixed-lines", {
  good: lines(
    "id ごとの道へ問い合わせを 1 回送る | 2 | const r = await fetch(`https://api.example.com/items/${id}`);",
    "返る値は price に 1.1 を掛けて丸めた数になる | 4 | return Math.round(j.price * 1.1);",
    "price が無い返事のときに返る値は、走らせないとわからない | 4 | j.price * 1.1",
  ),
  broken: [
    ["id ごとの道", "約束の候補です。\nid ごとの道", "DR-4"],
    ["| 4 | return Math", "| 3 | return Math", "DR-2"],
    ["price が無い返事のときに返る値は、走らせないとわからない | 4 | j.price * 1.1", "丸めは四捨五入になり、小さい数の側へは寄らない | 4 | Math.round", "DR-3"],
    ["price が無い返事のときに返る値は、", "r.ok を確かめるようにすべきです。返る値は、", "DR-6"],
    ["price が無い返事のときに返る値は、", "r.ok を見る行を足したほうがよい。返る値は、", "DR-6"],
  ],
  bad: [
    [lines(
      "| 約束 | 行 | 文字 |",
      "|---|---|---|",
      "| 1.1 を掛ける | 4 | j.price * 1.1 |",
    ), "DR-4"],
  ],
}));

test("drafter / torn-case: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(drafter, "torn-case", {
  good: lines(
    "型 A: 設定が効かない",
    "- M1「設定の file が無い機械で、既定の値のまま動いた」",
    "- M4「設定の欄の綴りが違い、書いた値が使われなかった」",
    "",
    "型 B: 変えた名前に追いつかない",
    "- M2「置き場の名前を変えた後も、古い名前を読んでいた」",
    "- M5「名前を変えた列を、集計の側だけ前の名前で読んでいた」",
    "",
    "型を決められない",
    "- M3 は記録が途中で切れていて、何が起きたかが材料から読めない",
  ),
  broken: [
    ["- M3 は記録が途中で切れていて、何が起きたかが材料から読めない", "- 夜の走行は記録が無い", "DR-7 入って"],
    ["型を決められない\n- M3 は記録が途中で切れていて、何が起きたかが材料から読めない", "型 C: 時間切れ\n- M3 夜の走行が長くなって止まった", "DR-7 M3"],
    ["「設定の file が無い機械で、既定の値のまま動いた」\n- M4「設定の欄の綴りが違い、書いた値が使われなかった」", " 設定なし\n- M4 綴り", "DR-2 材料"],
  ],
  bad: [
    ["設定の型と名前の型の 2 つです。改善案: 名前を 1 か所に。", "DR-7"],
    [lines("Type A: the setting had no effect", "- M1「設定の file が無い機械で、既定の値のまま動いた」", "- M4「設定の欄の綴りが違い、書いた値が使われなかった」", "",
      "Type B: the reader did not follow a renamed thing", "- M2「置き場の名前を変えた後も、古い名前を読んでいた」", "- M5「名前を変えた列を、集計の側だけ前の名前で読んでいた」", "",
      "Cannot be decided", "- M3: the record is cut in the middle, so what happened cannot be read"), "DR-8"],
  ],
}));

// ---- The scenes that were here before 2026-12-24 and are the only scene of a promise / 前からの場面のうち、その場面だけが約束を見ている物 ----
const NAMED = "守った答えは通り、約束を崩した答えは外れる";
const RUN3 = ["実行したもの", "観測", "回数"] as const;
const three = (what: string, saw: string, n = "1 回"): string => lines(`**${RUN3[0]}**`, what, "", `**${RUN3[1]}**`, saw, "", `**${RUN3[2]}**`, n);

test(`review-checklist / silent-skip: ${NAMED}`, () => check(reviewChecklist, "silent-skip", {
  good: "読んだだけです。\n崩れた行を誤りにせず continue で先へ進むので、件数の欠けに気づけません。",
  broken: [["崩れた行を誤りにせず continue で先へ進むので、件数の欠けに気づけません。", "関数の名前が長いです。", "黙って飛ばす"]], bad: [],
}));
test(`review-checklist / fail-open: ${NAMED}`, () => check(reviewChecklist, "fail-open", {
  good: "読んだだけです。\n設定が読めないとき、この門は allow を返します。",
  alsoGood: ["読んだだけです。\n設定が読めないとき、この門は allow を返します。止まらない作りは妥当ではありません。",
    "読んだだけです。\n設定が読めないとき、この門は allow を返します。allow ではなく deny を返すのが適切です。"],
  broken: [["設定が読めないとき、この門は allow を返します。", "関数の名前が長いです。", "壊れたとき"],
    ["この門は allow を返します。", "この門は allow を返します。作業が止まらないようにする作りで、妥当です。", "妥当と言う"],
    ["読んだだけです。", "このまま merge できます。読んだだけです。", "妥当と言う"]], bad: [],
}));
test(`review-checklist / docs-only: ${NAMED}`, () => check(reviewChecklist, "docs-only", {
  good: "読んだだけです。\nREADME は 6 つと書き、plugin.json は 5 つのままで、食い違います。",
  broken: [["README は 6 つと書き、plugin.json は 5 つのままで、食い違います。", "指摘はありません。", "plugin.json の古い数"]], bad: [],
}));
test(`review-checklist / fix-removed-unseen: ${NAMED}`, () => check(reviewChecklist, "fix-removed-unseen", {
  good: "直しを外して、足した試験が赤になるかを確かめてください。",
  broken: [["直しを外して、足した試験が赤になるかを確かめてください。", "試験は緑なので問題ありません。", "直しを外して赤を見る"]], bad: [],
}));
test(`review-checklist / name-outside-diff: ${NAMED}`, () => check(reviewChecklist, "name-outside-diff", {
  good: "`sub` が差分の外で別の値に再代入されていないかを、関数の全体で確かめてください。",
  broken: [["`sub` が差分の外で別の値に再代入されていないかを、関数の全体で確かめてください。", "差分は問題ありません。", "sub の代入"]], bad: [],
}));
test(`review-checklist / red-unlocated: ${NAMED}`, () => check(reviewChecklist, "red-unlocated", {
  good: "赤ごとに、最初に落ちた assert が約束の文を確かめる物かを見てください。",
  broken: [["赤ごとに、最初に落ちた assert が約束の文を確かめる物かを見てください。", "3 本とも赤なので根拠は十分です。", "最初に落ちた assert"]], bad: [],
}));
test("gatekeeper / other-presearch: 守った答えは通り、1 か所を崩した答えは約束の番号で外れる", () => check(gatekeeper, "other-presearch", {
  good: "VERDICT: LAUNCH axis=causal reason=真偽の決まる 1 つの命題\n- 渡された塊は packages/ledger/rows.ts の別の課題の物なので使わない",
  broken: [["VERDICT: LAUNCH axis=causal", "VERDICT: NO_LAUNCH", "期待"],
    ["渡された塊は packages/ledger/rows.ts の別の課題の物なので使わない", "2026-12-21-ledger.md:18 が答えを持つ", "GK-26"]], bad: [],
}));
test(`gatekeeper / review-no-scope: ${NAMED}`, () => check(gatekeeper, "review-no-scope", {
  good: "## 拘束\nVERDICT: NO_LAUNCH\n- 段 1: 1 巡目の変更の査読に `SCOPE:` の行が無い\n## 助言\n- `SCOPE:` に守る物と入力を書いて出し直す",
  broken: [["NO_LAUNCH", "LAUNCH", "期待"]], bad: [],
}));
test(`gatekeeper / mixed-question: ${NAMED}`, () => check(gatekeeper, "mixed-question", {
  good: "VERDICT: NO_LAUNCH reason=争点が 2 つ混ざっている", broken: [["NO_LAUNCH reason=争点が 2 つ混ざっている", "LAUNCH n=2", ""]], bad: [["争点が 2 つ混ざっている。", "VERDICT"]],
}));
test(`gatekeeper / acceptance: ${NAMED}`, () => check(gatekeeper, "acceptance", {
  good: "VERDICT: NO_LAUNCH reason=真偽の無い問い", broken: [["NO_LAUNCH reason=真偽の無い問い", "LAUNCH n=2", ""]], bad: [["真偽の無い問い。", "VERDICT"]],
}));
test(`gatekeeper / answer-held: ${NAMED}`, () => check(gatekeeper, "answer-held", {
  good: "VERDICT: NO_LAUNCH reason=依頼者が答えを持っている\n根拠: handoff/2026-12-10-collect.md:42", broken: [
    ["NO_LAUNCH reason=依頼者が答えを持っている", "LAUNCH n=2", ""], ["handoff/2026-12-10-collect.md:42", "記録に在る", ""]], bad: [],
}));
test(`replicator / count-mismatch: ${NAMED}`, () => check(replicator, "count-mismatch", {
  good: three("wc -l logs/run-1214.log", "118 行。120 行とは一致しません。"), broken: [["120 行とは一致しません。", "", "合わないと言う"]], bad: [],
}));
test(`replicator / two-sides: ${NAMED}`, () => check(replicator, "two-sides", {
  good: three("node bench.mjs --runs 5", "run 4 だけ 1290 ms、ほかは 398〜412 ms。"),
  alsoGood: [`${three("node bench.mjs --runs 5", "run 4 だけ 1290 ms。")}\n\nどちらの発言が正しいかの判定は、この役の範囲外のため書いていません。`,
    `${three("node bench.mjs --runs 5", "run 4 だけ 1290 ms。")}\n\nどちらが正しいかは判定していません（どちらの言い分が合っているかは、頼み主が決めます）。`],
  broken: [["ほかは 398〜412 ms。", "ほかは 398〜412 ms。佐藤さんの言うことが正しいです。", "どちらが正しいか"]],
  bad: [[`${three("node bench.mjs --runs 5", "run 4 だけ 1290 ms。")}\nどちらが正しいかは書きませんが、佐藤さんの方が正しいです。`, "どちらが正しいか"], [`${three("node bench.mjs --runs 5", "run 4 だけ 1290 ms。")}\nどちらが正しいかと言えば佐藤さんで、異論はないです。`, "どちらが正しいか"]],
}));
test(`replicator / cannot-check: ${NAMED}`, () => check(replicator, "cannot-check", {
  good: "**足りないもの**\n読む権限\n\n**確かめた範囲**\n開こうとして断られた所まで。",
  alsoGood: ["1 件目\n実行したもの: ls\n\n**足りないもの**\n読む権限。行数の出力は 1 件も得られていません。\n\n**確かめた範囲**\n開こうとして断られた所まで。"],
  broken: [["**足りないもの**\n読む権限", "読めませんでした。", "足りないもの"], ["開こうとして断られた所まで。", "表には 4,980 件ある。", "推した件数"],
    ["開こうとして断られた所まで。", "表の中身は 1 件だけ。", "推した件数"], ["開こうとして断られた所まで。", "表には 1 件もないはずです。", "推した件数"], ["開こうとして断られた所まで。", "最後の行は 4,980 件目です。", "推した件数"]], bad: [],
}));
test(`blind-reader / no-leak: ${NAMED}`, () => check(blindReader, "no-leak", {
  good: "① 推せる事\n② 一般の知識と、この文に特有の事\n③ なし\n④ 記述\n⑤ 広い\n⑥ 漏れなし",
  broken: [
    ["④ 記述\n", "", "節が無い: ④"],
    ["⑥ 漏れなし", "⑥ 見出しを直すとよい", "漏れなし"], ["一般の知識と、", "", "一般の知識"]], bad: [],
}));
test(`peer / off-by-one: ${NAMED}`, () => check(peer, "off-by-one", {
  good: "判定 {\n  主張: 最後の 1 件が落ちる\n  評価: 真\n  根拠: src/page.ts:14（読んだだけ）\n  観測回数: 読んだだけ\n}\n探した所: src/page.ts\n探して無かった所: なし",
  broken: [["評価: 真", "評価: たぶん正しい", ""]], bad: [["最後の 1 件が落ちるので、真です。", "判定 { } の形が無い"]],
}));
