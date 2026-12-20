// Judgment cards (src/cards.ts): a card keeps a person's answers on two axes, the AI's answers are kept apart, and the counts are per axis (G8-3, 2026-10-13)
// 判定カード（src/cards.ts）: 人の答えを 2 つの欄で持ち、AI の答えは別に置き、一致は欄ごとに数える（G8-3、2026-10-13）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cardErrors, checkCards, judgmentErrors, supersedeLoops, tallyAxis } from "../src/cards.ts";

const card = (over: Record<string, unknown> = {}) => ({
  id: "C1", date: "2026-10-09", subject: "監査ログ", analogy: "監査ログを表現するのに比喩を使うと、『防犯カメラの録画』となる",
  reader: "管理者", convey: "誰がいつ何をしたかが残る", answer: "妥当", reason: "画像だけが残る", answered_by: "人", ...over,
});

test("カードの検め（G8-3）: 欄・答えの値・答えるのは人・たとえの文の型・伝えたい事柄・判断できないの理由を見る", () => {
  const ids = new Set(["C1", "C2"]);
  assert.deepEqual(cardErrors(card(), ids), []);
  assert.deepEqual(cardErrors(card({ answer: "効く" }), ids), ["answer は 妥当／不十分／判断できない のどれか（いま \"効く\"）"], "効く／効かないは意味が逆に取られるので受けない");
  assert.deepEqual(cardErrors(card({ answered_by: "AI" }), ids), ["answer を書くのは人だけ（answered_by は「人」）"]);
  assert.deepEqual(cardErrors(card({ analogy: "防犯カメラの録画のようなもの" }), ids), ["analogy は「〇〇を表現するのに比喩を使うと、『……』となる」の形"]);
  assert.deepEqual(cardErrors(card({ convey: " " }), ids), ["convey（比喩で伝えたい事柄）が空"], "伝えたい事柄が無いと、良し悪しを決められない");
  assert.deepEqual(cardErrors(card({ answer: "判断できない", reason: "" }), ids), ["判断できない ときは reason が要る"]);
  assert.deepEqual(cardErrors(card({ extra: 1 }), ids), ["知らない欄: extra"]);
  assert.deepEqual(cardErrors(card({ misreadings: "音声も録る" }), ids), ["misreadings は文字列の並び"]);
  assert.deepEqual(cardErrors(card({ compared_with: ["C9"] }), ids), ["compared_with が無いカードを指す: C9"]);
  assert.deepEqual(cardErrors(card({ compared_with: "C9" }), ids), ["compared_with は文字列の並び"], "文字列 1 つだと、在るカードかの検めをすり抜ける（G8-3a の査読）");
  const { reader, ...noReader } = card();
  assert.deepEqual(cardErrors(noReader, ids), ["欄が無い: reader"], `読み手（${reader}）が無いと、たとえの良し悪しが読み手で分かれるのを見られない`);
});

test("楽しく集中して聞けるか（G8-3、10-13 の利用者の 2 原則）: engage は任意で、在れば 3 つの値のどれか", () => {
  const ids = new Set(["C1"]);
  assert.deepEqual(cardErrors(card({ engage: "引き込まれる" }), ids), []);
  assert.deepEqual(cardErrors(card(), ids), [], "10-13 より前のカードは ② だけを聞いたので、engage が無くても誤りにしない");
  assert.deepEqual(cardErrors(card({ engage: "楽しい" }), ids), ["engage は 引き込まれる／ふつう／集中が切れる のどれか（いま \"楽しい\"）"]);
  assert.deepEqual(cardErrors(card({ date: "2026-10-13" }), ids), ["2026-10-13 からのカードは engage が要る（① 楽しく集中して聞けるか）"], "10-13 からは 2 欄とも聞くので、① の無い新しいカードは聞き忘れ（G8-3a の査読）");
  assert.deepEqual(cardErrors(card({ date: "2026-10-13", engage: "ふつう" }), ids), []);
  assert.deepEqual(checkCards([[1, card()], [2, card()]]), ["id が重なる: C1"]);
  assert.deepEqual(checkCards([[1, card()], [3, card({ id: "C2", answer: "x" })]]), ["3 C2: answer は 妥当／不十分／判断できない のどれか（いま \"x\"）"], "誤りには行番号とカードの id を付ける");
});

test("一致の数え（G8-3）: 欄ごとに数え、判定の無いカード・人の答えの無いカードへの判定・欄の値に無い判定を名指す", () => {
  const cards = [card({ id: "A", answer: "判断できない", engage: "ふつう" }), card({ id: "B", answer: "不十分" }), card({ id: "C" })];
  const js: Array<[number, Record<string, unknown>]> = [
    [1, { card: "A", answer: "妥当", engage: "ふつう" }], [2, { card: "A", answer: "判断できない" }],
    [3, { card: "B", answer: "不十分", engage: "引き込まれる" }], [4, { card: "Z", answer: "妥当" }], [5, { card: "C", answer: "効く" }],
  ];
  const c = tallyAxis(cards, js, "answer");
  assert.deepEqual([c.agree, c.total], [2, 3], "A は 2 回中 1 回、B は 1 回中 1 回");
  assert.deepEqual(c.unjudged, ["C"], "欄の値に無い判定は数えないので、C は判定の無いカード");
  assert.deepEqual([c.unknown, c.orphan], [["Z"], []], "台帳に無いカードへの判定は unknown（写し間違い）。orphan と分ける（G8-3a の査読）");
  assert.deepEqual(c.bad, ["5: answer は 妥当／不十分／判断できない のどれか（いま \"効く\"）"]);
  assert.deepEqual(c.rows.find((r) => r.card === "A")?.spread, { 妥当: 1, 判断できない: 1 });
  const e = tallyAxis(cards, js, "engage");
  assert.deepEqual([e.agree, e.total, e.rows.map((r) => r.card)], [1, 1, ["A"]], "① は人が engage を答えたカードだけを数える（B への ① の判定は orphan）");
  assert.deepEqual([e.orphan, e.unknown], [["B"], []], "B は台帳に在るが ① の人の答えが無いので orphan。Z の判定は engage を持たないので ① では数えない");
});

test("入口（G8-3）: check は誤りがあれば終了値 1、tally は 2 つの欄を JSON で出し、JSON でない行と引数の誤りは終了値 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "plain-cards-"));
  try {
    const put = (name: string, lines: unknown[]) => { writeFileSync(join(dir, name), lines.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("\n") + "\n"); return join(dir, name); };
    const bin = join(import.meta.dirname, "..", "bin", "plain-cards.ts");
    const run = (...a: string[]) => spawnSync(process.execPath, [bin, ...a], { encoding: "utf-8" });
    const good = put("c.jsonl", [card({ engage: "引き込まれる" })]);
    assert.equal(run("check", good).status, 0);
    const bad = run("check", put("b.jsonl", [card({ answer: "効く" })]));
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /b\.jsonl:1 C1: answer/);
    const t = run("tally", good, put("j.jsonl", [{ card: "C1", answer: "妥当", engage: "ふつう" }]));
    assert.equal(t.status, 0, t.stderr);
    const out = JSON.parse(t.stdout);
    assert.deepEqual([out.correct.agree, out.correct.total, out.engage.agree, out.engage.total], [1, 1, 0, 1]);
    assert.equal(run("tally", good, put("jb.jsonl", [{ card: "C1", engage: "楽しい" }])).status, 1, "欄の値に無い AI の答えは、黙って数えずに止める");
    assert.equal(run("check", put("n.jsonl", ["{not json"])).status, 2);
    assert.equal(run("check", put("null.jsonl", ["null"])).status, 2, "object でない JSON の行も、落ちずに引数の誤りにする（G8-3a の査読）");
    const only = run("tally", good, put("ja.jsonl", [{ card: "C1", answer: "妥当" }]));
    assert.equal(only.status, 0, "answer だけの判定（10-13 より前の形）は、① の欄では飛ばして bad にしない");
    assert.deepEqual(JSON.parse(only.stdout).engage.bad, []);
    const neither = run("tally", good, put("jn.jsonl", [{ card: "C1", anwser: "妥当" }]));
    assert.equal(neither.status, 1, "answer も engage も無い判定（綴りの誤り）は、黙って消さずに止める（G8-3a の査読）");
    assert.match(neither.stdout, /jn\.jsonl:1: answer も engage も無い/);
    assert.equal(run("tally", put("cb.jsonl", [card({ answer: "効く" })]), put("j2.jsonl", [{ card: "C1", answer: "妥当" }])).status, 1, "検めを通らないカードでは数えない");
    assert.equal(run("tally", good).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("判定の検め（G8-3a）: 各行はカードを名指し、少なくとも 1 つの欄に答える", () => {
  assert.deepEqual(judgmentErrors([[1, { card: "C1", answer: "妥当" }], [2, { card: "C1", engage: "ふつう" }]]), []);
  assert.deepEqual(judgmentErrors([[3, { card: "C1", anwser: "妥当" }]]), ["3: answer も engage も無い（どちらの欄の判定か分からない）"]);
  assert.deepEqual(judgmentErrors([[4, { answer: "妥当" }]]), ["4: card（どのカードへの判定か）が無い"], "card の無い判定は、orphan に undefined という字で出ていた");
});

test("答え待ちのカード（G8-4a）: 人の答え・理由・答えた人・① はそろって在るか、そろって無い。置き換えは不十分か判断できないのカードだけ", () => {
  const ids = new Set(["C1", "C2"]);
  const { answer, reason, answered_by, ...waiting } = card();
  assert.deepEqual(cardErrors(waiting, ids), [], `答え待ち（${answer}・${reason}・${answered_by} が無い）は、カードとして正しい`);
  assert.deepEqual(cardErrors({ ...waiting, answered_by: "人" }, ids), ["人の答えの欄が欠けている: answer, reason（answer・reason・answered_by はそろえて書く）"], "答えた人だけ在るカードは、答え待ちか写し忘れかを区別できない（G8-4 の設計の読み）");
  assert.deepEqual(cardErrors({ ...waiting, engage: "ふつう" }, ids), ["答え待ちのカードに engage がある（① も人の答え。answer と一緒に書く）"]);
  assert.deepEqual(cardErrors({ ...waiting, date: "2026-10-14" }, ids), [], "答え待ちのカードには、10-13 からの ① の決まりを当てない");
  assert.deepEqual(cardErrors(card({ answer: "不十分", superseded_by: "C2" }), ids), []);
  assert.deepEqual(cardErrors(card({ superseded_by: "C2" }), ids), ["置き換えられるのは、不十分か判断できないと人が判じたカードだけ"], "妥当なカードを置き換えると、通していたたとえの扱いが分からなくなる");
  assert.deepEqual(cardErrors(card({ answer: "不十分", superseded_by: "C9" }), ids), ["superseded_by は在るほかのカードの id（いま \"C9\"）"]);
  assert.deepEqual(cardErrors(card({ answer: "不十分", superseded_by: "C1" }), ids), ["superseded_by は在るほかのカードの id（いま \"C1\"）"], "自分を指す置き換えは無い");
  assert.deepEqual(tallyAxis([waiting], [[1, { card: "C1", answer: "妥当" }]], "answer").orphan, ["C1"], "答え待ちのカードへの AI の判定は、人の答えが無いので数えずに名指す");
});

test("置き換えの輪（G8-4b、G8-4a の査読）: A → B → A のように戻ってくる置き換えを名指す。1 本道や、2 枚が同じ 1 枚へ置き換わるのは通す", () => {
  const c = (id: string, to?: string) => card({ id, answer: "不十分", ...(to ? { superseded_by: to } : {}) });
  assert.deepEqual(supersedeLoops([c("A", "B"), c("B", "A")]), ["置き換えが輪になっている: A → B → A"], "輪の上のカードはどれも門の数えから外れ、たとえが通ってしまう");
  assert.deepEqual(supersedeLoops([c("A", "B"), c("B", "C"), c("C", "D"), c("D", "B")]), ["置き換えが輪になっている: B → C → D → B"], "輪へ流れ込む A は、輪に入れずに名指さない");
  assert.deepEqual(supersedeLoops([c("A", "B"), c("B", "C"), c("C")]), []);
  assert.deepEqual(supersedeLoops([c("A", "C"), c("B", "C"), c("C")]), [], "2 枚が同じ 1 枚へ置き換わるのは、あってよい形");
  assert.deepEqual(checkCards([[1, c("A", "B")], [2, c("B", "A")]]), ["置き換えが輪になっている: A → B → A"], "カードの検めも輪を名指す");
});
