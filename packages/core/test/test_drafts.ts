// Counting drafts against human items (src/drafts.ts): quotes must exist in the material, groups are counted by source, and two groupings are compared by shared pairs (G4-4, 2026-10-12)
// 下書きを人の項目と突き合わせて数える（src/drafts.ts）: 引用は材料に在ること・組は出所で数えること・2 つの分け方は共通の対で比べること（G4-4、2026-10-12）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkEvidence, countMatches, pairAgreement, screenGroups } from "../src/drafts.ts";

const src = { "A.cbl": ["       IF WS-EOF = 'Y'", "           ADD TRAN-AMT TO WS-TOTAL", "       END-IF"] };

test("根拠の検め（G4-4）: 引いた字がその行に在れば通し、空白の違いは見ない", () => {
  assert.deepEqual(checkEvidence([{ id: "c1", evidence: [{ file: "A.cbl", line: 2, quote: "ADD TRAN-AMT  TO WS-TOTAL" }] }], src), []);
  assert.deepEqual(checkEvidence([{ id: "c2", evidence: [{ file: "A.cbl", line: 3, quote: "END-IF" }] }], src), [], "行が最短の字数より短ければ、行の全部を引けば足りる");
  assert.deepEqual(checkEvidence([{ id: "c3", evidence: [{ file: "A.cbl", line: 2, quote: "ADD TRAN-" }] }], src), [], "空白を除いて 8 字（MIN_QUOTE）あれば、長い行でも通す");
});

test("根拠の検め（G4-4）: 根拠が無い・材料に無い file・行の範囲の外・その行に無い字は、どれも名指す", () => {
  assert.deepEqual(checkEvidence([{ id: "c1" }], src), ["c1: no evidence"]);
  assert.deepEqual(checkEvidence([{ id: "c2", evidence: [{ file: "B.cbl", line: 1, quote: "x" }] }], src), ["c2: B.cbl (not in the material)"]);
  assert.deepEqual(checkEvidence([{ id: "c3", evidence: [{ file: "A.cbl", line: 4, quote: "END-IF" }] }], src), ["c3: A.cbl:4 (out of range)"]);
  assert.deepEqual(checkEvidence([{ id: "c4", evidence: [{ file: "A.cbl", line: 1, quote: "ADD TRAN-AMT" }] }], src), ["c4: A.cbl:1 (quote not on the line)"], "隣の行に在っても、引いた行に無ければ捨てる");
  assert.deepEqual(checkEvidence([{ id: "c5", evidence: [{ file: "A.cbl", line: 1, quote: "  " }] }], src), ["c5: A.cbl:1 (quote not on the line)"], "空白だけの引用はどの行にも在ることになるので、捨てる");
  assert.deepEqual(checkEvidence([{ id: "c6", evidence: [{ file: "constructor", line: 1, quote: "x" }] }], src), ["c6: constructor (not in the material)"], "材料の file 名は材料が自分で持つものだけ");
  assert.deepEqual(checkEvidence([{ id: "c7", evidence: [{ file: "A.cbl", line: 2, quote: "D" }] }], src), ["c7: A.cbl:2 (quote too short)"], "1 字はたいていの行に在るので、根拠と数えない");
  assert.deepEqual(checkEvidence([{ id: "c8", evidence: [{ file: "A.cbl", line: 2, quote: "ADD TRAN" }] }], src), ["c8: A.cbl:2 (quote too short)"], "空白を除いて 7 字は、長い行では短すぎる（8 字の境目）");
});

test("組の数え（G4-4）: 人の項目は読み手と同じ組に入れば拾われた、人の無い組は新しい候補、読み手が全員入った新しい組は一致", () => {
  const groups = [
    [{ source: "human", id: "P1" }, { source: "r1", id: "a" }],
    [{ source: "human", id: "P2" }],
    [{ source: "r1", id: "b" }, { source: "r2", id: "x" }],
    [{ source: "r2", id: "y" }],
  ];
  const m = countMatches(groups, "human", ["P1", "P2", "P3"], ["r1", "r2"]);
  assert.deepEqual(m.found, ["P1"]);
  assert.deepEqual(m.missed, ["P2", "P3"], "組に人しか居ない P2 と、どの組にも居ない P3 は拾われていない");
  assert.equal(m.fresh.length, 2);
  assert.deepEqual(m.agreed, [groups[2]], "読み手の片方だけの組は一致に数えない");
});

test("組の検め（G4-4b-2）: 下書きにも人にも無い ID・引用が落ちた項目・2 つの組に居る項目は数えから外し、どこにも居ない項目は名指す", () => {
  const known = [{ source: "human", id: "P1" }, { source: "r1", id: "a" }, { source: "r1", id: "b" }, { source: "r2", id: "x" }];
  const s = screenGroups([
    [{ source: "human", id: "P1" }, { source: "r1", id: "a" }],
    [{ source: "r1", id: "ghost" }, { source: "r2", id: "ghost2" }],
    [{ source: "r1", id: "bad" }, { source: "r2", id: "x" }],
    [{ source: "r2", id: "x" }, { source: "r1", id: "a" }],
  ], known, [{ source: "r1", id: "bad" }]);
  assert.deepEqual(s.unknown, [{ source: "r1", id: "ghost" }, { source: "r2", id: "ghost2" }], "写し間違いか作った ID は名指す");
  assert.deepEqual(s.excluded, [{ source: "r1", id: "bad" }]);
  assert.deepEqual(s.repeated, [{ source: "r1", id: "a" }, { source: "r2", id: "x" }], "2 つの組に居る項目は、どちらに数えても推測");
  assert.deepEqual(s.unplaced, [{ source: "r1", id: "b" }], "どの組にも居ない項目は黙って消さない");
  assert.deepEqual(s.groups, [[{ source: "human", id: "P1" }]], "残るのは、知っていて 1 つの組だけに居る項目");
  const m = countMatches(s.groups, "human", ["P1"], ["r1", "r2"]);
  assert.deepEqual([m.found, m.agreed], [[], []], "知らない ID の組は一致に入らず、重なった a で P1 を拾ったことにもしない");
});

test("入口（G4-4b-2）: 組に在る知らない ID は一致に入らず、unknown と名指す", () => {
  const dir = mkdtempSync(join(tmpdir(), "draft-report-"));
  try {
    mkdirSync(join(dir, "m"));
    writeFileSync(join(dir, "m", "A.cbl"), src["A.cbl"].join("\n"));
    const put = (name: string, v: unknown) => { writeFileSync(join(dir, name), JSON.stringify(v)); return join(dir, name); };
    const ev = (line: number, quote: string) => [{ file: "A.cbl", line, quote }];
    const r1 = put("r1.json", { reader: "r1", items: [{ id: "a", evidence: ev(2, "ADD TRAN-AMT") }, { id: "bad", evidence: ev(1, "MOVE ZERO TO X") }] });
    const r2 = put("r2.json", { reader: "r2", items: [{ id: "x", evidence: ev(1, "IF WS-EOF") }] });
    const groups = put("g.json", [[{ source: "r1", id: "ghost" }, { source: "r2", id: "ghost2" }], [{ source: "r1", id: "bad" }, { source: "r2", id: "x" }], [{ source: "r1", id: "a" }, { source: "human", id: "P1" }]]);
    const human = put("h.json", { source: "human", ids: ["P1"] });
    const bin = join(import.meta.dirname, "..", "bin", "draft-report.ts");
    const r = spawnSync(process.execPath, [bin, "--material", join(dir, "m"), "--drafts", r1, "--drafts", r2, "--groups", groups, "--human", human], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const m = JSON.parse(r.stdout).matches;
    assert.deepEqual(m.agreed, [], "引用の検めを通っていない ID の組を、2 体の一致と数えない");
    assert.deepEqual(m.unknown, ["r1:ghost", "r2:ghost2"]);
    assert.deepEqual(m.excluded, ["r1:bad"]);
    assert.equal(m.found, 1);
    const half = spawnSync(process.execPath, [bin, "--material", join(dir, "m"), "--drafts", r1, "--groups", groups], { encoding: "utf-8" });
    assert.equal(half.status, 2, "--groups だけで --human が無いと、黙って数えずに済ませない");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("組の側（G4-4b-3）: 人の項目は同じ側の読み手にだけ拾われ、逆の側だけなら逆向き。読み手が側で割れた組は一致に数えない", () => {
  const m = (source: string, id: string) => ({ source, id });
  const [H1, H2, H3, H4, H5] = ["H1", "H2", "H3", "H4", "H5"].map((id) => m("human", id));
  const groups = [
    [H1, m("r1", "a"), m("r2", "b")],
    [H2, H4, m("r1", "c"), m("r2", "d")],
    [m("r1", "e"), m("r2", "f")],
    [m("r1", "g"), m("r2", "h")],
    [H3],
    [H4, m("r1", "k")],
    [H5, m("r1", "i"), m("r2", "j")],
  ];
  const sides = [[[H1, m("r2", "b")], [m("r1", "a")]], [[H2, H4], [m("r1", "c"), m("r2", "d")]], [[m("r1", "e")], [m("r2", "f")]], undefined, undefined, undefined, [[m("r2", "j")]]];
  const r = countMatches(groups, "human", ["H1", "H2", "H3", "H4", "H5"], ["r1", "r2"], sides);
  assert.deepEqual(r.found, ["H1", "H4", "H5"], "H1 は同じ側の r2 に、H4 は別の組で拾われ、H5 はどの側にも書かれていない読み手 i と同じ側");
  assert.deepEqual(r.opposite, ["H2"], "読み手が逆の側だけに居る人の項目は、拾ったと数えない");
  assert.deepEqual(r.missed, ["H3"], "逆向きは拾い損ねとも分けて名指す");
  assert.deepEqual(r.split, [groups[2]], "2 体が逆の側に居る組は、割れた組");
  assert.deepEqual(r.agreed, [groups[3]], "割れた組は 2 体の一致に入らない");
  assert.deepEqual(countMatches(groups, "human", ["H2"], ["r1", "r2"]).found, ["H2"], "側が無ければ、今までどおり組に入れば拾った");
});

test("組の検めと側（G4-4b-3）: 側は組と一緒に検められ、空の組を落としても組から外れない", () => {
  const m = (source: string, id: string) => ({ source, id });
  const s = screenGroups([[m("r1", "ghost")], [m("human", "P1"), m("r1", "a"), m("r1", "bad")]], [m("human", "P1"), m("r1", "a")], [m("r1", "bad")],
    [[[m("r1", "ghost")]], [[m("human", "P1")], [m("r1", "a"), m("r1", "bad")]]]);
  assert.deepEqual(s.groups, [[m("human", "P1"), m("r1", "a")]]);
  assert.deepEqual(s.sides, [[[m("human", "P1")], [m("r1", "a")]]], "知らない ID だけの組が落ちても、残った組の側は残った組に付く。落ちた項目は側からも外れる");
});

test("入口（G4-4b-3）: id と側を持つ組を受け、逆向きと割れた組を名指す。組に無い項目を側に書いたら終了値 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "draft-report-"));
  try {
    mkdirSync(join(dir, "m"));
    writeFileSync(join(dir, "m", "A.cbl"), src["A.cbl"].join("\n"));
    const put = (name: string, v: unknown) => { writeFileSync(join(dir, name), JSON.stringify(v)); return join(dir, name); };
    const ev = (line: number, quote: string) => [{ file: "A.cbl", line, quote }];
    const r1 = put("r1.json", { reader: "r1", items: [{ id: "a", evidence: ev(2, "ADD TRAN-AMT") }, { id: "c", evidence: ev(1, "IF WS-EOF") }] });
    const r2 = put("r2.json", { reader: "r2", items: [{ id: "b", evidence: ev(2, "TO WS-TOTAL") }, { id: "d", evidence: ev(1, "WS-EOF = 'Y'") }] });
    const human = put("h.json", { source: "human", ids: ["P1"] });
    const P1 = { source: "human", id: "P1" }, a = { source: "r1", id: "a" }, b = { source: "r2", id: "b" }, c = { source: "r1", id: "c" }, d = { source: "r2", id: "d" };
    const groups = put("g.json", [{ id: "C01", members: [P1, a, b], sides: [[P1], [a, b]] }, { id: "C02", members: [c, d], sides: [[c], [d]] }]);
    const bin = join(import.meta.dirname, "..", "bin", "draft-report.ts");
    const run = (g: string) => spawnSync(process.execPath, [bin, "--material", join(dir, "m"), "--drafts", r1, "--drafts", r2, "--groups", g, "--human", human], { encoding: "utf-8" });
    const r = run(groups);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout).matches;
    assert.deepEqual([out.found, out.opposite, out.missed], [0, ["P1"], []], "読み手が逆の側だけなら、拾った数に入れない");
    assert.deepEqual([out.agreed, out.split], [[], [[c, d]]], "2 体が逆の側の組は、一致でなく割れた組");
    const bad = run(put("bad.json", [{ id: "C01", members: [P1, a], sides: [[P1], [b]] }]));
    assert.equal(bad.status, 2, "組に無い項目を側に書いたら、黙って外さずに止める");
    assert.match(bad.stderr, /C01.*r2:b/);
    const twice = run(put("twice.json", [{ id: "C01", members: [P1, a], sides: [[P1, a], [a]] }]));
    assert.equal(twice.status, 2, "2 つの側に居る項目は、側の並びで拾った／逆向きが変わるので止める（G4-4b-4 の査読）");
    assert.match(twice.stderr, /C01.*r1:a.*two sides/);
    assert.equal(run(put("shape.json", [{ id: "C01", members: [P1, a], sides: { x: 1 } }])).status, 2, "側が配列の配列でなければ、落ちずに引数の誤りにする");
    assert.equal(run(put("nomem.json", [{ id: "C01", sides: [] }])).status, 2, "members の無い組は、落ちずに引数の誤りにする");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("分け方の一致（G4-4）: 同じ組に入った対の重なり（Jaccard）。受け皿の組は対を作らず、別に数える", () => {
  const a = { e1: "T1", e2: "T1", e3: "T2", e4: "T2", e5: "other", e6: "other" };
  const b = { e1: "X", e2: "X", e3: "X", e4: "Y", e5: "Z", e6: "Z" };
  const r = pairAgreement(a, b, ["other"]);
  assert.deepEqual([r.pairsA, r.pairsB, r.common], [2, 4, 1], "a は e1e2・e3e4、b は e1e2・e1e3・e2e3・e5e6。共通は e1e2");
  assert.equal(r.jaccard, 1 / 5);
  assert.equal(r.catchAll, 2);
  assert.equal(pairAgreement(a, b).common, 2, "受け皿を外さなければ e5e6 も共通に数えて、一致が高く見える");
  assert.ok(Number.isNaN(pairAgreement({ e1: "A", e2: "B" }, { e1: "C", e2: "D" }).jaccard), "どちらにも対が無ければ数えられない（1 と言わない）");
  const drop = pairAgreement({ e1: "A", e2: "A", e3: "B" }, { e1: "X", e2: "X" });
  assert.deepEqual([drop.jaccard, drop.compared, drop.onlyA, drop.onlyB], [1, 2, ["e3"], []], "片方が落とした項目は、一致 1 の横に名指す（G4-4b-2 の査読）");
});
