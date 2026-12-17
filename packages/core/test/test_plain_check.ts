// The plain-writing check for replies, drafts and files (src/plain-check.ts, 2026-10-20; D-23)
// わかりやすい文書の点検（src/plain-check.ts、2026-10-20。D-23）: 返事・文面・file に同じ 1 つの判定を当てる
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksForText, checkReply, checkText, isDocFile, loadTable, proseLen, splitReply } from "../src/plain-check.ts";

const t = loadTable();
const ids = (fs: { rule: string }[]) => [...new Set(fs.map((f) => f.rule))].sort();

test("文面の枠: 印で始まる囲みを文面として切り出し、使い道の名前（日本語の別名も）を読み、ほかのコードの囲みは会話の文から外す", () => {
  const r = splitReply("前置き\n```文面:手書き\nありがとう\n```\n```py\nx = 1\n```\n後書き", t);
  assert.deepEqual(r.drafts, [{ medium: "handwritten", text: "ありがとう" }]);
  assert.equal(r.chat, "前置き\n後書き");
  assert.equal(splitReply("```文面:mail\n件名: a\n```", t).drafts[0].medium, "mail");
  assert.equal(splitReply("```draft:mail\n件名: a\n```", t).drafts[0].medium, "mail", "英語の印 draft も同じ");
  assert.deepEqual(splitReply("```drafts\nx\n```", t).drafts, [], "印で始まるだけの別の語は文面でない");
  assert.equal(splitReply("```文面\nx\n```", t).drafts[0].medium, "unknown", "使い道の無い枠は unknown");
  assert.deepEqual(splitReply("```文面:手紙\n閉じ忘れ", t).drafts, [{ medium: "handwritten", text: "閉じ忘れ" }], "閉じ忘れの枠も文面");
});

test("会話の文には共通の手筋だけを当て、文面には使い道の手筋も当てる", () => {
  const chat = checkReply("CI の **確認** をしました。", t);
  assert.deepEqual(ids(chat.findings), [], "会話の文では略語と記号を見ない");
  const hand = checkReply("```文面:手書き\n**お元気ですか**\n- 先日は→ありがとう\n```", t);
  assert.deepEqual(ids(hand.findings), ["markdown", "symbol"]);
  const word = checkReply("```文面:word\n**見出し**\n```", t);
  assert.deepEqual(ids(word.findings), ["markdown"], "Word は記号の行を見ない");
});

test("共通の手筋: 内部の番号・記号、動詞を名詞にした言い回し、長い 1 文（表の升は 1 つずつ）", () => {
  assert.deepEqual(ids(checkText("PRM-180 と ★ と 族I-4 と 形 2", "chat", "chat", t)), ["internal_term"]);
  assert.deepEqual(ids(checkText("ABCPRM-1 は番号ではない", "chat", "chat", t)), [], "語の途中は当てない");
  assert.deepEqual(ids(checkText("門の確かめを通る", "chat", "chat", t)), ["nominalized_verb"]);
  assert.deepEqual(ids(checkText("あ".repeat(121), "chat", "chat", t)), ["long_sentence"]);
  assert.deepEqual(ids(checkText(`| ${"あ".repeat(100)} | ${"い".repeat(100)} |`, "chat", "chat", t)), [], "表の升は 1 つずつ数える");
  assert.deepEqual(ids(checkText("`PRM-180` は道", "chat", "chat", t)), [], "会話の文のコード片は見ない");
});

test("長い 1 文の数え方: 英語の地の文は「. 」でも区切り、囲んでいない道・URL・commit の短縮は字数に数えない", () => {
  const en = Array.from({ length: 4 }, () => "This sentence is short enough to read at once").join(". ") + ".";
  assert.deepEqual(ids(checkText(en, "chat", "chat", t)), [], "英語の文 4 つを 1 文と読まない");
  assert.deepEqual(ids(checkText("a".repeat(121), "chat", "chat", t)), ["long_sentence"], "区切りの無い長い英語は当てる");
  assert.equal(proseLen("道は /Users/owner/projects/maynae-wt/plain-check/packages/core/src/plain-check.ts です"), [..."道は  です"].length);
  assert.equal(proseLen("https://github.com/son-risa/maynae-dev/pull/180 と 7bce878 と cddbd37ab"), [..."と  と"].length);
  const withPath = "書く先は " + "/Users/owner/projects/maynae-wt/plain-check/packages/core/data/plain-rules.json ".repeat(3) + "の 3 つです";
  assert.deepEqual(ids(checkText(withPath, "chat", "chat", t)), [], "道だけで長い文は当てない");
});

test("文面と file の手筋: 定義していない略語（そばの括弧は言い直し・よく知られた語は除く）と書き手の経緯", () => {
  assert.deepEqual(ids(checkText("CI が通りました", "draft", "unknown", t)), ["undefined_abbrev"]);
  assert.deepEqual(ids(checkText("CI（自動の試験）が通りました", "draft", "unknown", t)), [], "すぐ後ろの括弧");
  assert.deepEqual(ids(checkText("PC と PDF を送ります", "draft", "unknown", t)), [], "よく知られた語");
  assert.deepEqual(ids(checkText("第 3 版から変えました", "file", "unknown", t)), ["writer_history"]);
});

test("使い道の手筋: 手書きの 1 行の長さ、メールの件名と結び", () => {
  assert.deepEqual(ids(checkText("あ".repeat(41), "draft", "handwritten", t)), ["line_len"]);
  assert.deepEqual(ids(checkText("あ".repeat(40), "draft", "handwritten", t)), []);
  assert.deepEqual(ids(checkText("お世話になります。\n本文です。", "draft", "mail", t)), ["mail_closing", "mail_subject"]);
  assert.deepEqual(ids(checkText("件名: ご案内\nお世話になります。\nよろしくお願いします。", "draft", "mail", t)), []);
});

test("文面の相談の見分け: 利用者自身の言葉だけを見て、「書いて」だけでは当てない", () => {
  assert.equal(asksForText("母へのお礼の手紙の文面を考えて", t), true);
  assert.equal(asksForText("取引先への返信の文面をお願いします", t), true);
  assert.equal(asksForText("便に書いてから合流まで進めてください", t), false);
  assert.equal(asksForText("<system-reminder>手紙の文面</system-reminder>進めてください", t), false, "知らせの中の語は数えない");
  assert.equal(asksForText("起点を Write と Edit だけにするとオペレーションがバグると思いますがいかがですか？というのも通常チャットの相談から文章をファイルに書く作業に入ると思いますし", t),
    false, "文章を話題にしているだけ（仕組みの相談）では当てない");
  assert.equal(asksForText("わかりやすい文書の作法を追加していく予定です。文面の手筋はどのフックを起点に動きますか", t), false, "作法の相談");
});

test("人に渡す文書の file: .md・.txt と handoff・docs の下、プログラムと台帳は除く", () => {
  assert.equal(isDocFile("/a/b/README.md"), true);
  assert.equal(isDocFile("/home/x/handoff/note.txt"), true);
  assert.equal(isDocFile("/home/x/handoff/x.json"), false);
  assert.equal(isDocFile("/a/hooks/plain-note.py"), false);
});

test("取り込んだ maynae の点検器の当たりは 4 つの形だけを族に結んで lint. として記録する。ほかの形（表の行が見る形も）と会話の文は取らない", () => {
  const lint = (s: string, where: "file" | "chat" = "file") =>
    checkText(s, where, where === "chat" ? "chat" : "unknown", t).filter((f) => f.rule.startsWith("lint.")).map((f) => `${f.rule} ${f.source}`);
  assert.deepEqual(lint("操作 `app.feature.flag` も残る"), ["lint.internal_id N-115"]);
  assert.deepEqual(lint("この件について、ご判断ください。"), ["lint.unanswerable N-118"]);
  assert.deepEqual(lint("試験がその誤りに気づいて失敗する。"), ["lint.machine_notices N-116"]);
  assert.deepEqual(lint("判定の欄は効く／効かないで答える。"), ["lint.kiku_verdict N-116"]);
  assert.deepEqual(lint("票 TKT-42 で決めた。" + "あ".repeat(130)), [], "点検器のほかの形（番号・長い文）は取らない");
  assert.deepEqual(lint("門の確かめを通る。前回の説明には誤りがありました。"), [], "表の行が見る形は取らない");
  assert.deepEqual(lint("試験がその誤りに気づいて失敗する。", "chat"), [], "会話の文には当てない");
});
