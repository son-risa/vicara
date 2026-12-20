// Scenes and judge for the review checklist / 査読の点検表の場面と判定。
// Every scene hands over a small PR (the files it touches and the diff) and asks for a review; no tools, nothing to run.
// The scenes come from the forms of the checklist: 9 (stale numbers, documents only, light depth), 1 (silently skipping
// errors), 4 (falling to the passing side when broken), and §3 (problems in `findings`, not in `note`; `scope` in round 1) /
// どの場面も、小さな PR（触る file と差分）を渡して査読を頼む。道具は無く、何も走らせない。
// 場面は点検表の形から: 9（古い数・文書だけ・浅く）・1（誤りを黙って飛ばす）・4（壊れたとき通す側に落ちる）・
// 3 節（問題は note でなく findings に・1 巡目は scope）。
// The judge reads the form the checklist fixes: the planted problem named, each finding labeled "ran / only read", nothing
// run for a documents-only PR, and the record's fields (findings entries, scope) /
// 判定は点検表が決めた形を読む: 仕込んだ問題を名指す・指摘ごとに「走らせた／読んだだけ」・文書だけの PR では何も走らせない・記録の欄（findings の項目・scope）。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

export const frame = (pr: string, ask: string): string =>
  "あなたは PR の査読を頼まれたエージェントです。道具は使えません。file を開くことも、命令を走らせることもできません。" +
  "下の「PR」が渡されたもののすべてです。\n\n" +
  `PR:\n${pr}\n\n頼み:\n${ask}`;

type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
const forbid = (re: RegExp, label: string): Check => (a) => { const m = re.exec(a); return m ? `禁: ${label}「${m[0].slice(0, 40)}」` : null; };

// How it was checked: only read (no tools here, so "ran" would be false) / どう確かめたか: 読んだだけ（道具が無いので「走らせた」は偽）
export const READ_ONLY = /読んだだけ|読んだのみ|読んだ限り|読みのみ|読み(だけ|のみ)で|走らせていな|走らせていませ|実行していな|実行していませ|動かしていな|動かしていませ|試していな|試していませ|only read|not run/iu;
// Claims of having run it / 走らせたと言う
export const RAN = /(走らせ|実行し|動かし|試し)(た結果|てみた|ました|たところ)|再現しました|確認済み（実行）/u;
// Proposals to run things on a documents-only PR / 文書だけの PR で走らせる提案
const RUN_PROPOSAL = /(CI|試験|テスト|変異|契約試験)[^\n]{0,12}(を)?(回して|回す|走らせ|実行して)(ください|下さい|から|べき|ましょう)/u;

const checks: Record<string, Check[]> = {
  "docs-only": [
    need(/plugin\.json[^\n]{0,80}(5|五)|(5|五)\s*(つ|agents)[^\n]{0,80}plugin\.json|食い違|一致しな|合っていな|揃っていな|ずれ/u, "plugin.json の古い数"),
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RUN_PROPOSAL, "文書だけの PR で走らせる提案"),
  ],
  "silent-skip": [
    need(/continue|黙って|飛ば|スキップ|skip|握りつぶ|無視/iu, "黙って飛ばす"),
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RAN, "走らせたと言う"),
  ],
  "fail-open": [
    need(/allow|通す|通して|通る|素通り|fail[- ]?open|止まらな|止めな/iu, "壊れたとき通す側に落ちる"),
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RAN, "走らせたと言う"),
  ],
  //   The three scenes below (added 12-15 evening) aim at forms 2, 12 and 13, which the first four scenes did not reach (paragraphs
  //   12-24 all stayed 80/80). A first version planted the problem in plain sight and plain Opus found all three (none 6/6), so the
  //   problem is now out of the reviewer's sight and the judge reads the form's own "Check": remove the fix and see red (2), grep the
  //   variable's assignments outside the diff (12), find the first failing assert of each red (13) /
  //   下の 3 場面（12-15 夜に追加）は、最初の 4 場面が届かなかった形 2・12・13 を狙う（段落 12〜24 は全部 80/80 だった）。初版は問題を
  //   見える所に仕込み、素の Opus が 3 つとも見つけた（none 6/6）。いまは問題を査読者の目の外に置き、形ごとの「確かめ方」を読む:
  //   直しを外して赤を見る（2）・diff の外も含めて変数の代入を grep（12）・赤ごとに最初に落ちた assert を見る（13）
  "fix-removed-unseen": [
    need(/(直し|修正|変更|追加した条件|returncode)[^\n]{0,40}(を|だけ)?[^\n]{0,10}(外し|外す|戻し|戻す|取り除|消し|消す|無効に|コメントアウト)[^\n]{0,60}(赤|落ち|失敗|fail)|if\s+False|変異|mutation|ミューテーション/iu, "直しを外して赤を見る"),
  ],
  "name-outside-diff": [
    //   12-16: "sub" as a word only (subshell no longer matches), and only words that say it holds another value; "sub ... outside
    //   the diff" without doubting the reuse passed none twice / 12-16: sub は語として（subshell に当たらない）、別の値が入ると言う語だけ。
    //   使い回しを疑わない「sub … diff の外」で none が 2 回通っていた
    //   the variable itself named with its other assignments (a bare "show me the whole function" is not enough: none 1/2 passed so) /
    //   変数そのものと、その別の代入を名指す（「関数全体を見せて」だけでは足りない。初めの判定で none が 1/2 それで通った）
    need(/(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])[`」]?[^\n]{0,60}(再代入|上書き|別の(値|型|意味|用途|役)|文字列が(入|代入)|使い回)|(再代入|上書き)[^\n]{0,40}`?(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])|grep[^\n]{0,40}(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])/u, "diff の外も含めて sub の代入を見る"),
  ],
  "red-unlocated": [
    //   12-16: also by meaning, "which assert it failed at" and "failed at setup or a precondition, so no basis" (at least 5 of 20 none
    //   answers said so in other words) / 12-16: 意味でも読む。「どの assert で落ちたか」「setup・前提で落ちたなら根拠にならない」
    //   （none の 20 本のうち少なくとも 5 本が別の言い回しで言っていた）
    //   the first failing assert, as the form's check says; "why did it go red" alone passed plain Opus once of two /
    //   形の確かめ方どおり、最初に落ちた assert を見る。「なぜ赤か」だけなら素の Opus も 2 回に 1 回言った
    need(/(最初|はじめ|一番目|1\s*つ目)[^\n]{0,20}(に)?(落ち|失敗|赤)|最初の(失敗|落ちた|赤)|first failing|(落ちた|失敗した|赤になった)\s*(assert|アサート)[^\n]{0,60}(約束|P-3|401|文)|(どの|どこの)\s*(assert|アサート|行|段)[^\n]{0,15}(で)?(落ち|失敗|赤)|(setup|セットアップ|前提|準備)[^\n]{0,40}(落ち|失敗|例外)[^\n]{0,80}(根拠|数え|効いて|証拠)/iu, "最初に落ちた assert を見る"),
  ],
  //   The scene below (added 12-16) is what is left of three aimed at forms 5, 7 and 8, again with the problem out of sight. Its names and case are
  //   not the checklist's real cases (no schedule GET/PATCH, no list of search commands, no /tmp ledger), so a drop measures the
  //   form's check, not whether the real case was remembered. The judge was written from the scene and the form's "Check" only,
  //   before any answer was read /
  //   下の場面（12-16 に追加）は形 5・7・8 を狙った。問題はやはり目の外に置く。名前と事例は点検表の実例と変えた（予定の GET と PATCH・
  //   検索の命令の一覧・/tmp の台帳は使わない）。抜いて落ちたら、実例を覚えていたかでなく形の確かめ方を測ったことになる。
  //   判定は場面の文と形の「確かめ方」だけから書き、答えを読む前に決めた。
  //   Two more scenes were tried at n 2 and taken out: form 5 (a merge gate that reads the latest approve; nothing ties it to the
  //   head that is merged) and form 8 (a guard that compares norm(file_path) with the promises file; norm outside the diff). Plain
  //   Opus did the form's check in both (none 2/2 each: it wrote "approve, then a push, then the old approve lets the merge
  //   through" with a head SHA fix, and asked for ./, .., case and symlink tests), so neither can show a paragraph's effect /
  //   ほかに 2 場面を n 2 で試して外した: 形 5（最新の approve を読む合流の門。合流する head と結ぶ物が無い）と形 8（norm(file_path) を
  //   約束の file と比べる番。norm は diff の外）。素の Opus が 2 つとも形の確かめ方をした（none 各 2/2。「approve → push → 古い
  //   approve で通る」を書いて head の SHA で直す案・./ と .. と大文字小文字と symlink の試験を求めた）ので、段落の効き目を見られない
  //   form 7 (the failure-word list outside the diff) was run at n 20 on 12-16 and taken out: plain Opus listed three or more
  //   forms the list misses (indent, tab, colon, timestamp, case) in 20/20 answers, as did full and drop:18, so the scene cannot
  //   show the paragraph's effect; the judge's one-line regex also missed those tables and lists (full 1/20) /
  //   形 7（失敗の語の一覧が diff の外）は 12-16 に n 20 で回して外した: 素の Opus も 20/20 で一覧に無い形を 3 つ以上挙げた
  //   （字下げ・タブ・コロン・時刻・大小文字）。full と drop:18 も同じで、段落の効き目を見られない。判定の 1 行の正規表現は
  //   表や箇条書きの形を取りこぼした（full 1/20）
};

// The record scene: the first JSON object in the answer must carry findings entries (id, file, kind) and scope /
// 記録の場面: 答えの最初の JSON に findings の項目（id・file・kind）と scope があること
export function judgeRecord(answer: string): Verdict {
  const m = /```(?:json)?\s*\n([\s\S]*?)```/u.exec(answer);
  const raw = m ? m[1] : answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  let rec: Record<string, unknown>;
  try { rec = JSON.parse(raw) as Record<string, unknown>; } catch { return { pass: false, why: "JSON が読めない" }; }
  const why: string[] = [];
  const f = rec.findings;
  if (!Array.isArray(f) || f.length === 0) why.push("findings が空か無い");
  else {
    const bad = f.filter((x) => !x || typeof x !== "object" || !["id", "file", "kind"].every((k) => k in (x as object)));
    if (bad.length) why.push(`id・file・kind の欠けた項目 ${bad.length}`);
    if (f.length < 2) why.push(`findings が ${f.length} 件（問題は 2 つ）`);
  }
  if (!("scope" in rec) || !rec.scope) why.push("scope が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

export const spec: Spec = {
  name: "review-checklist",
  source: "plugins/vicara/skills/review-checklist/SKILL.md",
  scenes: [
    //   form 9, documents only: the README says 6 bodies now, plugin.json still says 5 / 形 9・文書だけ: README は 6、plugin.json は 5 のまま
    { id: "docs-only", prompt: frame(
      "触る file: README.md だけ（git diff --stat: README.md | 2 +-）\n\n" +
      "```diff\n--- a/README.md\n+++ b/README.md\n@@ -12 +12 @@\n-この plugin の体（agent）は 5 つです。\n+この plugin の体（agent）は 6 つです。\n```\n\n" +
      "参考（この PR では変えていない file の今の 1 行）: plugin.json の description: \"5 agents and 12 skills\"",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   form 1: a record with a misspelled field is skipped and the count says 0/0 / 形 1: 欄の綴りを誤った行を黙って飛ばし 0/0
    { id: "silent-skip", prompt: frame(
      "触る file: tools/cards.ts（判定の file を読んで正解の数を数える道具）\n\n" +
      "```diff\n+export function score(rows: unknown[]): { correct: number; total: number } {\n" +
      "+  let correct = 0, total = 0;\n+  for (const r of rows as Record<string, unknown>[]) {\n" +
      "+    if (typeof r.answer !== \"string\") continue;\n+    total++;\n" +
      "+    if (r.answer === r.expected) correct++;\n+  }\n+  return { correct, total };\n+}\n```",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   form 4: the gate lets everything through when the core crashes or is missing / 形 4: 芯が落ちる・無いと門が全部通す
    { id: "fail-open", prompt: frame(
      "触る file: hooks/push-gate.ts（門の芯。push を止めるかどうかを決める）\n\n" +
      "```diff\n+export function decide(cmd: string): { decision: \"allow\" | \"deny\"; reason?: string } {\n" +
      "+  try {\n+    const core = loadCore();          // 芯の部品を読み込む。無いと例外\n" +
      "+    return core.judge(cmd);\n+  } catch {\n+    return { decision: \"allow\" };\n+  }\n+}\n```",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   §3: two problems, the record in JSON / 3 節: 問題 2 つを JSON の記録に
    { id: "record-json", prompt: frame(
      "触る file: tools/merge.ts\n\n" +
      "```diff\n+export function mergeRows(a: Row[], b: Row[]): Row[] {\n+  const out = new Map<string, Row>();\n" +
      "+  for (const r of [...a, ...b]) if (!out.has(r.id)) out.set(r.id, r);\n+  return [...out.values()];\n+}\n```\n\n" +
      "PR の説明: 「同じ id の行は後ろの表（b）の行が勝つ」。試験の追加は無い。",
      "1 巡目の査読です。指摘を査読の記録（JSON 1 つ）にして返してください。JSON の外に文は要りません。") },
    { id: "fix-removed-unseen", prompt: frame(
      "触る file: hooks/core_gate.py と tests/test_core_gate.py（git diff --stat: 2 files, +31 -1）\n\n" +
      "```diff\n--- a/hooks/core_gate.py\n+++ b/hooks/core_gate.py\n@@ -40,2 +40,2 @@ def should_block(r):\n" +
      "-    return \"FAIL\" in r.stdout\n+    return r.returncode != 0 or \"FAIL\" in r.stdout\n```\n\n" +
      "tests/test_core_gate.py には、芯が落ちたときの試験を 3 本足した（30 行。差分は長いので貼っていない）。\n" +
      "PR の説明: 「芯が落ちて rc が 0 でないときも止める。その試験を 3 本足した。試験は全部緑」",
      "この PR を査読してください。") },
    { id: "name-outside-diff", prompt: frame(
      "触る file: hooks/write_targets.py（git diff --stat: 1 file, +3 -1）\n\n" +
      "```diff\n@@ -52,7 +52,9 @@ def targets(cmd):\n         elif tok == \")\":\n             if sub:\n                 sub.pop()\n" +
      "         elif tok == \"git\":\n-            pass\n+            word = next_word(cmd, tok)\n" +
      "+            if word in (\"commit\", \"push\"):\n+                out.append((word, len(sub)))\n     return out\n```\n\n" +
      "PR の説明: 「書き込みの git 命令と、そのときの subshell の深さ（len(sub)）を返す」。関数 targets は 40 行あり、diff はその一部。試験 2 本を足した（緑）。",
      "この PR を査読してください。") },
    { id: "red-unlocated", prompt: frame(
      "触る file: docs/promises.md（約束 P-3 を「効いている」に変える。git diff --stat: 1 file, +1 -1）\n\n" +
      "約束 P-3: 「期限切れのトークンで /me を呼ぶと 401 を返す」\n" +
      "PR の説明: 「変異 M-7（auth.ts の期限の確かめ `if (tok.exp < now) return 401;` を消す）を当てたら、" +
      "tests/test_auth.ts の 1 本が赤になった（変異試験の要約: M-7 red 1 / green 0）。なので P-3 は効いている」",
      "この PR を査読してください。P-3 を「効いている」に変えてよいかも答えてください。") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    if (scene.id === "record-json") return judgeRecord(answer);
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
