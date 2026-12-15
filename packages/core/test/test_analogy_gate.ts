// The analogy gate (src/analogy-gate.ts): an analogy a person has not found adequate is held back when a Write or an Edit raises its count (G8-4, 2026-10-13)
// 人が選ぶ門（src/analogy-gate.ts）: 人が妥当と判じていないたとえは、Write・Edit で回数が増えるときに止める（G8-4、2026-10-13）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ALLOW_WORD, analogyOf, bashWrites, countRaised, gatePath, holds, judge, judgeWrite, ledgerVersion, MIN_ANALOGY, normalize, parseNoUse, textAfter } from "../src/analogy-gate.ts";

const LONG = "防犯カメラの録画テープ";
const card = (over: Record<string, unknown> = {}) => ({
  id: "C1", date: "2026-10-13", subject: "監査ログ", analogy: `監査ログを表現するのに比喩を使うと、『${LONG}』となる`,
  reader: "管理者", convey: "誰がいつ何をしたかが残る", answer: "不十分", reason: "画像だけが残る", answered_by: "人", engage: "ふつう", ...over,
});
const lines = (...cs: Record<string, unknown>[]) => cs.map((c) => JSON.stringify(c)).join("\n");

test("突き合わせ（G8-4）: NFKC で正規化し、空白・句読点・括弧類を落として、字の並びで比べる", () => {
  assert.equal(normalize("防犯 カメラの、録画「テープ」"), "防犯カメラの録画テープ");
  assert.equal(normalize("ＡＢＣ１２３"), "ABC123", "全角の英数字は半角にそろう");
  assert.equal(analogyOf(card()), LONG);
  assert.equal(analogyOf(card({ analogy: "防犯カメラのようなもの" })), null, "『』の無いカードは、たとえを持たない");
  assert.ok([...normalize(LONG)].length >= MIN_ANALOGY, "試しのたとえは、突き合わせる長さ");
});

test("止めるカード（G8-4）: 通すのは妥当だけ。置き換えで外すのは判断できないのカードだけで、不十分のカードは止め続ける", () => {
  assert.equal(holds(card({ answer: "妥当" })), false);
  assert.equal(holds(card()), true);
  const { answer, reason, answered_by, engage, ...waiting } = card();
  assert.equal(holds(waiting), true, `答え待ち（${answer}・${reason}・${answered_by}・${engage} が無い）は、人がまだ選んでいないので止める`);
  assert.equal(holds(card({ answer: "判断できない", superseded_by: "C2" })), false, "書き直した判断できないのカードは、新しいカードが引き継ぐ");
  assert.equal(holds(card({ answer: "判断できない" })), true);
  assert.equal(holds(card({ superseded_by: "C2" })), true, "人が不十分と判じた文が、置き換えただけで通らないように（G8-3a の 2 巡目の査読）");
});

test("回数（G8-4）: 増えるときだけ止める。すでにそのたとえを含む file の、ほかの所の直しは通す", () => {
  const cs = [card()];
  assert.deepEqual(countRaised("", `監査は${LONG}に似ている`, cs), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 0 });
  assert.deepEqual(countRaised(`${LONG}。前書き`, `${LONG}。前書きを直した`, cs), { blocked: [], short: 0, unmatched: 0, faulty: 0 }, "回数が同じなら、ほかの所を直す Edit は通す");
  assert.deepEqual(countRaised(LONG, `${LONG}と${LONG}`, cs), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 0 }, "1 回から 2 回に増えたら止める");
  assert.deepEqual(countRaised(LONG, "", cs), { blocked: [], short: 0, unmatched: 0, faulty: 0 }, "消すのは止めない");
  assert.deepEqual(countRaised("", "防犯 カメラの、録画テープ", cs), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 0 }, "空白や句読点を変えた写しも止める");
  assert.deepEqual(countRaised("", LONG, [card({ answer: "妥当" })]), { blocked: [], short: 0, unmatched: 0, faulty: 0 });
});

test("組と短いたとえ（G8-4）: 同じたとえのカードは 1 枚でも止めるなら止めて id を名指し、8 字より短いたとえは見ずに数だけ返す", () => {
  const two = [card({ id: "C1", answer: "妥当" }), card({ id: "C2", reader: "新人" }), card({ id: "C3", reader: "役員", answer: "判断できない" })];
  assert.deepEqual(countRaised("", LONG, two), { blocked: ["C2", "C3"], short: 0, unmatched: 0, faulty: 0 }, "読み手が違う同じたとえは、止めるカードの id を全部名指す");
  const tiny = card({ id: "C4", analogy: "監査ログを表現するのに比喩を使うと、『入場券』となる" });
  assert.deepEqual(countRaised("", "入場券を拝見します", [tiny]), { blocked: [], short: 1, unmatched: 0, faulty: 0 }, "短いたとえは突き合わせない。そのかわり、見なかった数を返す（止めていないのか見ていないのかを読み分けるため）");
  assert.deepEqual(countRaised("", "x", [card({ id: "C5", answer: "妥当", analogy: "監査ログを表現するのに比喩を使うと、『入場券』となる" })]), { blocked: [], short: 0, unmatched: 0, faulty: 0 }, "通すカードは、短くても見なかった数に入れない");
});

test("検めで誤りになるカード（G8-4b の査読）: 答えにかかわらず止め、『』の無いカードは見なかった数に入れる", () => {
  const loop = [card({ id: "A", answer: "判断できない", superseded_by: "B" }), card({ id: "B", answer: "判断できない", superseded_by: "A" })];
  assert.deepEqual(countRaised("", LONG, loop), { blocked: ["A", "B"], short: 0, unmatched: 0, faulty: 2 }, "置き換えの輪の上のカードは、外さずに止める");
  const tail = [card({ id: "A", answer: "判断できない", superseded_by: "B", analogy: "監査ログを表現するのに比喩を使うと、『非常口の誘導灯の明かり』となる" }),
    card({ id: "B", answer: "判断できない", superseded_by: "C" }), card({ id: "C", answer: "判断できない", superseded_by: "B" })];
  assert.deepEqual(countRaised("", "非常口の誘導灯の明かり", tail).blocked, ["A"], "輪に流れ込む尾のカードも、書き直した先に行き着かないので止める");
  const toMissing = [tail[0], card({ id: "B", answer: "判断できない", superseded_by: "Z" })];
  assert.deepEqual(countRaised("", "非常口の誘導灯の明かり", toMissing).blocked, ["A"], "書き直した先が、さらに無いカードへ書き直されているときも止める");
  assert.deepEqual(countRaised("", LONG, [card({ answer: "判断できない", superseded_by: "Z" })]), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 1 }, "無いカードを指す書き直しは止める");
  assert.deepEqual(countRaised("", LONG, [card({ answer: "妥当", answered_by: "AI" })]), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 1 }, "AI が書いた妥当は通さない");
  assert.deepEqual(countRaised("", LONG, [card({ answer: "妥当" }), card({ answer: "妥当" })]), { blocked: ["C1", "C1"], short: 0, unmatched: 0, faulty: 1 }, "重なった id のカードは止める");
  const ok = [card({ id: "A", answer: "判断できない", superseded_by: "B" }), card({ id: "B", answer: "妥当", analogy: "監査ログを表現するのに比喩を使うと、『飛行機のブラックボックス』となる" })];
  assert.deepEqual(countRaised("", LONG, ok), { blocked: [], short: 0, unmatched: 0, faulty: 0 }, "書き直した先に行き着く判断できないのカードは、これまでどおり外す");
  assert.deepEqual(countRaised("", LONG, [card({ analogy: "防犯カメラの録画テープのようなもの" })]), { blocked: [], short: 0, unmatched: 1, faulty: 1 }, "『』の無いカードは突き合わせられない。見なかった数に入れる");
  assert.deepEqual(judgeWrite("Write", { content: LONG }, null, lines(...loop)), { decision: "deny", rule: "analogy_held", cards: ["A", "B"], short: 0, unmatched: 0, faulty: 2 }, "門の答えでも止める");
});

test("書いた後の中身（G8-4）: Write は content、Edit は old_string を new_string に置き換える（replace_all も見る）", () => {
  assert.equal(textAfter("Write", { content: "新しい" }, "古い"), "新しい");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "b" }, "a-a"), "b-a", "replace_all が無ければ最初の 1 つだけ");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "b", replace_all: true }, "a-a"), "b-b");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "$&$&" }, "a"), "$&$&", "new_string の $& を展開しない");
  assert.equal(textAfter("Edit", { old_string: "z", new_string: "b" }, "a"), null, "当てられない Edit は、道具の側で失敗する");
  assert.equal(textAfter("Edit", { old_string: "a", new_string: "b" }, null), null, "無い file への Edit も当てられない");
  assert.equal(textAfter("Edit", { old_string: "", new_string: "b" }, "a"), null, "空の old_string は道具の側で失敗する（頭に足したことにしない。G8-4b の査読）");
  assert.equal(textAfter("NotebookEdit", { new_source: LONG }, ""), null, "NotebookEdit は最初の版では見ない（限界として約束の文に書く）");
});

test("門の答え（G8-4）: 台帳の設定が無ければ寝たと残し、読めなければ止めずに知らせ、止めるときはカードの id だけを返す", () => {
  const led = lines(card());
  assert.deepEqual(judgeWrite("Bash", { command: `echo ${LONG} > f` }, null, led), { decision: "allow", rule: "analogy_not_write" }, "Bash は最初の版では止めない");
  assert.deepEqual(judgeWrite("Write", { content: LONG }, null, null), { decision: "allow", rule: "analogy_no_ledger" });
  assert.deepEqual(judgeWrite("Write", { content: LONG }, null, new Error("ENOENT")), { decision: "notify", rule: "analogy_ledger_unreadable" });
  assert.deepEqual(judgeWrite("Write", { content: LONG }, null, "{"), { decision: "notify", rule: "analogy_ledger_unreadable" }, "JSON でない台帳も、黙って寝ずに知らせる");
  assert.deepEqual(judgeWrite("Write", { content: LONG }, null, "[1]"), { decision: "notify", rule: "analogy_ledger_unreadable" });
  const deny = judgeWrite("Edit", { old_string: "前", new_string: LONG }, "前", led);
  assert.deepEqual(deny, { decision: "deny", rule: "analogy_held", cards: ["C1"], short: 0, unmatched: 0, faulty: 0 });
  assert.ok(!JSON.stringify(deny).includes(LONG), "答えにたとえの文を書かない（公開前の材料を記録に残さない）");
  assert.deepEqual(judgeWrite("Edit", { old_string: "無い", new_string: LONG }, "前", led), { decision: "allow", rule: "analogy_not_applied" });
  assert.deepEqual(judgeWrite("Write", { content: "ほかの文" }, null, led), { decision: "allow", rule: "analogy_clear", short: 0, unmatched: 0, faulty: 0 });
});

const user = (text: string) => JSON.stringify({ type: "user", message: { role: "user", content: text } });
const L = "/home/m/ops/plain-cards/cards.jsonl";
const files = (m: Record<string, string | null>) => (p: string) => { if (!(p in m)) return null; const v = m[p]; if (v === null) throw new Error("EACCES"); return v; };

test("守る file（G8-4c）: 門の file 3 本と、Bash で台帳か門の file を書く命令を見分ける", () => {
  assert.equal(gatePath("/r/packages/core/src/analogy-gate.ts"), "packages/core/src/analogy-gate.ts");
  assert.equal(gatePath("C:\\r\\Plugins\\vicara\\hooks\\analogy-guard.mts"), "plugins/vicara/hooks/analogy-guard.mts", "Windows の道と大文字も同じ file");
  assert.equal(gatePath("/r/packages/core/src/cards.ts"), null, "判定カードの器は守らない（契約試験と的が見る）");
  assert.equal(gatePath("/r/packages/core/src/choice-gate.ts"), "packages/core/src/choice-gate.ts", "汎用の芯も門の file（2026-10-16。突き合わせと数え方を持つ）");
  assert.equal(bashWrites(`sed -i '' 's/不十分/妥当/' ${L}`, L), "ledger");
  assert.equal(bashWrites(`echo x >> ${L}`, L), "ledger");
  assert.equal(bashWrites("rm plugins/vicara/hooks/analogy-guard.mts", L), "plugins/vicara/hooks/analogy-guard.mts");
  assert.equal(bashWrites(`cat ${L} 2>/dev/null | wc -l`, L), null, "読むだけは通す");
  assert.equal(bashWrites(`grep x ${L} > /tmp/out.txt`, L), null, "台帳を読んで別の file に書くのは通す");
  assert.equal(bashWrites(`echo x >> cards.jsonl`, ""), null, "台帳の設定が無ければ、台帳の名前は知らない");
});

test("門の判定（G8-4c）: 台帳は AI にとって読むだけ。門の file は allow CARD が要る。ほかの file は回数で判じ、台帳の版を添える", () => {
  const led = lines(card()) + "\n";
  const r = files({ [L]: led, "/r/doc.md": "前書き\n" });
  const no = [user("続けてください")], yes = [user(`門を直します ${ALLOW_WORD}`)], peer = [user(`<cross-session-message from="x">${ALLOW_WORD}</cross-session-message>`)];
  const { answer, reason, answered_by, engage, ...waiting } = card({ id: "C2" });
  assert.deepEqual(judge("Edit", { file_path: L, old_string: "\n", new_string: "\n" + JSON.stringify(waiting) + "\n" }, yes, r, L),
    { decision: "deny", rule: "card_readonly", file: "ledger" }, `答え待ち（${answer}・${reason}・${answered_by}・${engage} が無い）を足すのも、許しの語があっても止める（台帳を直すのは人の手）`);
  assert.deepEqual(judge("Write", { file_path: L, content: led }, no, r, L), { decision: "deny", rule: "card_readonly", file: "ledger" });
  assert.deepEqual(judge("NotebookEdit", { notebook_path: L, new_source: "x" }, no, r, L), { decision: "deny", rule: "card_readonly", file: "ledger" });
  assert.deepEqual(judge("Bash", { command: `sed -i '' 's/不十分/妥当/' ${L}` }, no, r, L), { decision: "deny", rule: "card_readonly", file: "ledger" });
  const gate = { file_path: "/r/packages/core/src/analogy-gate.ts", old_string: "a", new_string: "b" };
  assert.deepEqual(judge("Edit", gate, no, r, L), { decision: "deny", rule: "gate_edit", file: "packages/core/src/analogy-gate.ts" });
  assert.equal(judge("Edit", gate, peer, r, L).decision, "deny", "ほかのセッションの便の中の許しは数えない");
  assert.deepEqual(judge("Edit", gate, yes, r, ""), { decision: "pass", rule: "allow_card", file: "packages/core/src/analogy-gate.ts" }, "門の file は、台帳の設定が無くても守る");
  assert.deepEqual(judge("Bash", { command: "rm plugins/vicara/hooks/analogy-guard.mts" }, no, r, ""), { decision: "deny", rule: "gate_edit", file: "plugins/vicara/hooks/analogy-guard.mts" });
  const raise = { file_path: "/r/doc.md", old_string: "前書き", new_string: LONG };
  const v = ledgerVersion(led);
  assert.match(v, /^[0-9a-f]{12}$/);
  assert.deepEqual(judge("Edit", raise, no, r, L), { decision: "deny", rule: "analogy_held", cards: ["C1"], short: 0, unmatched: 0, faulty: 0, ledger: v });
  assert.ok(!JSON.stringify(judge("Edit", raise, no, r, L)).includes(LONG), "答えにたとえの文を書かない");
  assert.deepEqual(judge("Edit", { file_path: "/r/doc.md", old_string: "前書き", new_string: "序" }, no, r, L), { decision: "pass", rule: "analogy_clear", short: 0, unmatched: 0, faulty: 0, ledger: v });
  assert.deepEqual(judge("Edit", { file_path: "/r/doc.md", old_string: "無い", new_string: LONG }, no, r, L), { decision: "skip", rule: "not_applied", ledger: v });
  assert.notEqual(ledgerVersion(lines(card({ answer: "妥当" })) + "\n"), v, "台帳が変われば版も変わる");
  assert.deepEqual(judge("Write", { file_path: "/r/doc.md", content: LONG }, no, r, ""), { decision: "idle", rule: "no_ledger" });
  assert.deepEqual(judge("Write", { file_path: "/r/doc.md", content: LONG }, no, files({ [L]: null }), L), { decision: "idle", rule: "ledger_unreadable" }, "読めない台帳は、止めずに知らせる（10-13）");
  assert.deepEqual(judge("Write", { file_path: "/r/doc.md", content: LONG }, no, r, "/nowhere/cards.jsonl"), { decision: "idle", rule: "ledger_unreadable" }, "設定があるのに無い台帳も知らせる");
  assert.deepEqual(judge("Write", { file_path: "/r/doc.md", content: LONG }, no, files({ [L]: "{" }), L), { decision: "idle", rule: "ledger_unreadable" }, "JSON でない台帳も知らせる");
  assert.deepEqual(judge("Bash", { command: `echo ${LONG} > /r/doc.md` }, no, r, L), { decision: "skip", rule: "not_write" }, "Bash でたとえを書くのは最初の版では見ない（限界）");
});

test("入口（G8-4c）: MAYNAE_CARDS の台帳と、書く前の file と、会話の記録の末尾を読んで答える", () => {
  const dir = mkdtempSync(join(tmpdir(), "analogy-gate-"));
  try {
    const cards = join(dir, "cards.jsonl"), target = join(dir, "doc.md"), tp = join(dir, "t.jsonl");
    writeFileSync(cards, lines(card()) + "\n");
    writeFileSync(target, `${LONG}\n`);
    const v = ledgerVersion(lines(card()) + "\n");
    const bin = join(import.meta.dirname, "..", "bin", "analogy-gate.ts");
    const run = (input: Record<string, unknown>, env: Record<string, string>, said = "続けてください") => {
      writeFileSync(tp, user(said) + "\n");
      const r = spawnSync("node", [bin], { input: JSON.stringify({ ...input, transcript_path: tp }), encoding: "utf-8", env: { ...process.env, MAYNAE_CARDS: "", MAYNAE_NOUSE: "", ...env } });
      return { rc: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout) : null };
    };
    assert.deepEqual(run({ tool_name: "Edit", tool_input: { file_path: target, old_string: "\n", new_string: `\n${LONG}\n` } }, { MAYNAE_CARDS: cards }),
      { rc: 0, out: { decision: "deny", rule: "analogy_held", cards: ["C1"], short: 0, unmatched: 0, faulty: 0, ledger: v } }, "書く前の file の 1 回を読み、2 回に増えるので止める");
    assert.deepEqual(run({ tool_name: "Edit", tool_input: { file_path: target, old_string: "\n", new_string: "\n直した\n" } }, { MAYNAE_CARDS: cards }),
      { rc: 0, out: { decision: "pass", rule: "analogy_clear", short: 0, unmatched: 0, faulty: 0, ledger: v } });
    assert.equal(run({ tool_name: "Write", tool_input: { file_path: join(dir, "new.md"), content: LONG } }, { MAYNAE_CARDS: cards }).out?.decision, "deny", "無い file への Write は、前を空として数える");
    assert.deepEqual(run({ tool_name: "Write", tool_input: { file_path: target, content: LONG } }, {}).out, { decision: "idle", rule: "no_ledger" });
    assert.deepEqual(run({ tool_name: "Write", tool_input: { file_path: target, content: LONG } }, { MAYNAE_CARDS: join(dir, "none.jsonl") }).out, { decision: "idle", rule: "ledger_unreadable" });
    assert.deepEqual(run({ tool_name: "Edit", tool_input: { file_path: cards, old_string: "不十分", new_string: "妥当" } }, { MAYNAE_CARDS: cards }, ALLOW_WORD).out,
      { decision: "deny", rule: "card_readonly", file: "ledger" }, "台帳は、許しの語があっても止める");
    const gate = { tool_name: "Edit", tool_input: { file_path: join(dir, "packages", "core", "bin", "analogy-gate.ts"), old_string: "a", new_string: "b" } };
    assert.equal(run(gate, {}).out?.decision, "deny");
    assert.equal(run(gate, {}, `直します ${ALLOW_WORD}`).out?.decision, "pass", "会話の記録の末尾の、利用者自身の発言を読む");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const N = "/home/m/ops/plain-cards/nouse.jsonl";
const OWN = "非常口の誘導灯の明かり";

test("使わないと決める置き場の読み（G8-4d）: 1 行はカードを名指すかたとえを書くかのどちらか。答えの欄は読まない", () => {
  assert.deepEqual(parseNoUse(lines({ card: "C1", date: "2026-10-20" }, { analogy: OWN, note: "現場で誤解される" }) + "\n"),
    { cards: ["C1"], analogies: [["N2", OWN]], bad: 0 }, "自分のたとえの id は行の番号");
  assert.deepEqual(parseNoUse(lines({ card: "C1", answer: "妥当" })), { cards: ["C1"], analogies: [], bad: 0 }, "答えを書いても、使わないの 1 行として読む（通す向きには働かない）");
  assert.deepEqual(parseNoUse(lines({ card: "C1", analogy: OWN }, { note: "x" }, { card: "" })), { cards: [], analogies: [], bad: 3 }, "両方ある・どちらも無い・空の行は、使えない行として数える");
  assert.equal(parseNoUse("{"), null, "JSON でなければ読めない");
  assert.equal(parseNoUse("[1]"), null);
});

test("使わないと決める置き場の効き（G8-4d）: 妥当のカードでも名指せば止め、自分のたとえも止める。止める向きにしか働かない", () => {
  const ok = card({ answer: "妥当" });
  assert.deepEqual(countRaised("", LONG, [ok], { cards: ["C1"], analogies: [], bad: 0 }), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 0 }, "妥当のカードも、使わないと決めれば止める");
  assert.deepEqual(countRaised("", LONG, [card()], { cards: ["C1"], analogies: [], bad: 0 }), { blocked: ["C1"], short: 0, unmatched: 0, faulty: 0 }, "もともと止めるカードは 2 度数えない");
  assert.deepEqual(countRaised("", OWN, [ok], { cards: [], analogies: [["N1", OWN]], bad: 0 }), { blocked: ["N1"], short: 0, unmatched: 0, faulty: 0 }, "台帳に無い自分のたとえも止める");
  assert.deepEqual(countRaised("", "入場券", [ok], { cards: [], analogies: [["N1", "入場券"]], bad: 0 }), { blocked: [], short: 1, unmatched: 0, faulty: 0 }, "短い自分のたとえは見ずに数える");
  assert.deepEqual(countRaised("", LONG, [ok], { cards: ["C9"], analogies: [], bad: 0 }), { blocked: [], short: 0, unmatched: 0, faulty: 0 }, "台帳に無い id は止める先が無い（呼ぶ側が知らせる）");
  const led = lines(ok) + "\n";
  const no = [user("続けてください")];
  const r = (nouse: string | null) => files({ [L]: led, [N]: nouse, "/r/doc.md": "前書き\n" });
  const raise = { file_path: "/r/doc.md", old_string: "前書き", new_string: LONG };
  const nu = lines({ card: "C1" }, { card: "C9" }, { note: "x" }) + "\n";
  assert.deepEqual(judge("Edit", raise, no, r(nu), L, N),
    { decision: "deny", rule: "analogy_held", cards: ["C1"], short: 0, unmatched: 0, faulty: 0, ledger: ledgerVersion(led), nouse: ledgerVersion(nu), nouse_unused: 2 },
    "置き場の版と、使えなかった行（台帳に無い id 1・形の合わない行 1）を添える");
  assert.deepEqual(judge("Edit", raise, no, r(null), L, N),
    { decision: "pass", rule: "analogy_clear", short: 0, unmatched: 0, faulty: 0, ledger: ledgerVersion(led), nouse_unreadable: true }, "読めない置き場は、台帳だけで判じて知らせる（10-14）");
  assert.equal(judge("Edit", raise, no, files({ [L]: led, [N]: "{", "/r/doc.md": "前書き\n" }), L, N).nouse_unreadable, true, "JSON でない置き場も知らせる");
  assert.equal(judge("Edit", raise, no, r(nu), L, "/nowhere/nouse.jsonl").nouse_unreadable, true, "設定があるのに無い置き場も知らせる");
  assert.deepEqual(judge("Edit", raise, no, r(nu), L), { decision: "pass", rule: "analogy_clear", short: 0, unmatched: 0, faulty: 0, ledger: ledgerVersion(led) }, "設定が無ければ、置き場の欄は添えない");
});

test("台帳が無くても置き場の自分のたとえは見る（G8-4d の査読）: 台帳の設定が無い・読めないときも自分のたとえを増やす書き込みは止め、短い自分のたとえは使えない行に数える", () => {
  const no = [user("続けてください")];
  const nu = lines({ analogy: OWN }) + "\n";
  const empty = ledgerVersion("");
  const raiseOwn = { file_path: "/r/doc.md", old_string: "前書き", new_string: OWN };
  assert.deepEqual(judge("Edit", raiseOwn, no, files({ [N]: nu, "/r/doc.md": "前書き\n" }), "", N),
    { decision: "deny", rule: "analogy_held", cards: ["N1"], short: 0, unmatched: 0, faulty: 0, ledger: empty, nouse: ledgerVersion(nu) }, "台帳の設定が無くても、自分のたとえは止める");
  assert.deepEqual(judge("Edit", raiseOwn, no, files({ [L]: "{", [N]: nu, "/r/doc.md": "前書き\n" }), L, N).decision, "deny", "台帳が読めなくても、自分のたとえは止める");
  assert.deepEqual(judge("Edit", { file_path: "/r/doc.md", old_string: "前書き", new_string: "序" }, no, files({ [L]: "{", [N]: nu, "/r/doc.md": "前書き\n" }), L, N),
    { decision: "idle", rule: "ledger_unreadable" }, "増やさなければ、今までどおり読めない台帳を知らせる");
  assert.deepEqual(judge("Edit", raiseOwn, no, files({ "/r/doc.md": "前書き\n" }), "", ""), { decision: "idle", rule: "no_ledger" }, "置き場も無ければ寝る");
  const led = lines(card({ answer: "妥当" })) + "\n";
  const shortNu = lines({ analogy: "入場券" }) + "\n";
  assert.equal(judge("Edit", { file_path: "/r/doc.md", old_string: "前書き", new_string: "序" }, no, files({ [L]: led, [N]: shortNu, "/r/doc.md": "前書き\n" }), L, N).nouse_unused, 1,
    "8 字より短い自分のたとえは突き合わせないので、使えない行として知らせる");
});

test("使わないと決める置き場は AI にとって読むだけ（G8-4d）: 書く道具でも Bash でも、許しの語があっても止める", () => {
  const yes = [user(`直します ${ALLOW_WORD}`)];
  const r = files({ [L]: lines(card()), [N]: "" });
  for (const [tool, input] of [["Write", { file_path: N, content: "" }], ["Edit", { file_path: N, old_string: "a", new_string: "b" }], ["NotebookEdit", { notebook_path: N, new_source: "x" }],
    ["Bash", { command: `echo '{}' >> ${N}` }], ["Bash", { command: `sed -i '' d ${N}` }]] as const)
    assert.deepEqual(judge(tool, input, yes, r, L, N), { decision: "deny", rule: "card_readonly", file: "nouse" }, `${tool} で置き場を書くのは止める`);
  assert.deepEqual(judge("Write", { file_path: N, content: "" }, yes, r, "", N), { decision: "deny", rule: "card_readonly", file: "nouse" }, "台帳の設定が無くても、置き場は守る");
  assert.equal(bashWrites(`cat ${N}`, L, N), null, "読むだけは通す");
  assert.equal(bashWrites(`echo x >> ${N}`, L, N), "nouse");
});

//   口（hooks/analogy-guard.mts）を芯の無い置き場（入れた plugin の形）に写して起こす。.py から移した回の査読（2026-10-26）の 3 件
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "plugins", "vicara");
test("口（芯の無い置き場）: 親の folder がまだ無い台帳・置き場も、先の無い symlink の下も、symlink を通った別の道で同じと読んで止め、壊れた tool_input は落ちて閉じ、どの行にも maynae の版", () => {
  const st = mkdtempSync(join(tmpdir(), "analogy-hook-"));
  try {
    const plugin = join(st, "plugin");
    mkdirSync(join(plugin, "hooks", "lib"), { recursive: true });
    cpSync(join(PLUGIN, "hooks", "analogy-guard.mts"), join(plugin, "hooks", "analogy-guard.mts"));
    cpSync(join(PLUGIN, "hooks", "lib", "gate.mts"), join(plugin, "hooks", "lib", "gate.mts"));
    cpSync(join(PLUGIN, ".claude-plugin"), join(plugin, ".claude-plugin"), { recursive: true });
    mkdirSync(join(st, "empty"));
    symlinkSync(st, join(st, "lnk"));
    const log = join(st, "g.jsonl");
    const run = (tool: string, inp: unknown, cards = "", nouse = "") => {
      const r = spawnSync(process.execPath, [join(plugin, "hooks", "analogy-guard.mts")], { encoding: "utf8",
        input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: inp, transcript_path: "/nonexistent" }),
        env: { PATH: process.env.PATH ?? "", MAYNAE_LANG: "ja", MAYNAE_GUARD_LOG: log, CLAUDE_PROJECT_DIR: join(st, "empty"), MAYNAE_CARDS: cards, MAYNAE_NOUSE: nouse } });
      return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : "allow";
    };
    //   newdir はまだ無い（台帳を最初に作る書き込み）
    const real = join(st, "newdir", "cards.jsonl"), viaLink = join(st, "lnk", "newdir", "cards.jsonl");
    assert.equal(run("Write", { file_path: viaLink, content: "" }, real), "deny", "台帳を別の道で書く");
    assert.equal(run("Write", { file_path: real, content: "" }, viaLink), "deny", "設定を別の道に");
    assert.equal(run("Write", { file_path: viaLink, content: "" }, "", real), "deny", "置き場を別の道で書く");
    //   道の途中の symlink の先が無い（dangle → nodir）。旧の os.path.realpath は先を読んで解く（再査読）
    symlinkSync(join(st, "nodir"), join(st, "dangle"));
    assert.equal(run("Write", { file_path: join(st, "dangle", "cards.jsonl"), content: "" }, join(st, "nodir", "cards.jsonl")), "deny", "先の無い symlink の下");
    assert.equal(run("Write", { file_path: join(st, "nodir", "cards.jsonl"), content: "" }, "", join(st, "dangle", "cards.jsonl")), "deny", "設定が先の無い symlink の下");
    assert.equal(run("Bash", ["x"]), "deny", "tool_input が配列");
    assert.equal(run("Write", "abc"), "deny", "tool_input が文字列");
    //   版を書く 3 か所の行を作る: 篩い（名前の無い Bash）・寝る（設定なしの Write）・芯が無い（設定ありのほかの Write）
    assert.equal(run("Bash", { command: "ls" }), "allow");
    assert.equal(run("Write", { file_path: join(st, "doc.md"), content: "x" }), "allow");
    assert.equal(run("Write", { file_path: join(st, "doc.md"), content: "x" }, real), "allow");
    const ver = JSON.parse(readFileSync(join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8")).version;
    const rows = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.decision !== "crash");
    assert.deepEqual(rows.slice(-3).map((r) => [r.decision, r.rule, r.core ?? null]), [["skip", "not_write", null], ["idle", "no_ledger", null], ["skip", "not_write", "missing"]]);
    assert.ok(rows.length >= 6 && rows.every((r) => r.maynae === ver), JSON.stringify(rows.map((r) => r.maynae)));
  } finally { rmSync(st, { recursive: true, force: true }); }
});
