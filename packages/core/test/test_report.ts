// The promise report (src/report.ts): every finding on synthetic records, and the cases that must not be reported (2026-10-06)
// 約束の報告（src/report.ts）: 合成した記録で全部の名指しと、名指してはいけない形（2026-10-06）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activeConflicts, buildReport, buildPromiseReport, checkPromises, cutNote, newestRows, overlapCandidates, singleBreakers, type Rec } from "../src/report.ts";
import { msg } from "../src/messages.ts";

const tests = { _why: ["x"], "T-1": { name: "一" }, "T-2": { name: "二" }, "T-3": { name: "三" }, "T-4": { name: "四" }, "T-5": { name: "五" } };
const muts = [
  { key: "a", expect_red: ["T-1"] },               // red alone ／ 狙いだけ赤
  { key: "b", expect_red: ["T-2"] },               // not_red, nothing else reacts: dead aim and silent ／ 赤くならず、ほかも反応しない
  { key: "c", expect_red: ["T-3"] },               // red with collateral, whole run: certain overlap ／ 巻き添えつき・丸ごと: 確かな重なり
  { key: "d", expect_red: ["T-3"] },               // red with collateral, stopped early: lower bound ／ 巻き添えつき・早止め: 下限
  { key: "e", expect_red: ["T-4"] },               // no row: unrecorded ／ 行が無い: 記録が無い
  { key: "u", expect_red: ["T-1"], unaimed: true }, // an unaimed probe no check reacts to: missing promise ／ 抜き打ちで反応なし: 足りない約束
];
const row = (key: string, o: Record<string, unknown>) => ({ key, landed: true, sliced: false, broke: false, rc: 0, collateral_ids: [] as string[], ...o });
const recs: Rec[] = [
  { finished_at: "2026-10-06T01:00:00Z", early_marked: true, head: "h1", targets: [
    row("a", { result: "not_red", hit: false }),   // older: superseded by the newer row below ／ 古い: 下の新しい行に置き換わる
    row("b", { result: "not_red", hit: false }),
    row("c", { result: "red", hit: true, collateral_ids: ["T-1"] }),
    row("d", { result: "red", hit: true, broke: true, collateral_ids: ["T-2"] }),
    row("u", { result: "not_red", hit: false }),
  ] },
  { finished_at: "2026-10-06T02:00:00Z", early_marked: true, targets: [row("a", { result: "red", hit: true })] },
];

test("名指し: 死んだ検査（版つき）・退いた番号・重なり（確か／下限）・足りない約束（抜き打ち）と狙った壊し方の反応なし・記録の無い鍵", () => {
  const r = buildReport(tests, muts, recs);
  assert.equal(r.checks, 5);
  assert.deepEqual(r.dead.map((d) => d.id), ["T-2"], "T-1 は新しい行で赤なので死んでいない");
  assert.deepEqual(r.dead[0].heads, ["h1"], "死んだ検査に、測った版を添える");
  assert.deepEqual(r.retired, ["T-5"], "狙う的の無い宣言の番号は、退いた番号");
  assert.deepEqual(r.overlap.map((o) => [o.key, o.certain]), [["c", true], ["d", false]]);
  assert.deepEqual(r.missing.map((s) => s.key), ["u"], "抜き打ちの反応なしだけが足りない約束");
  assert.deepEqual(r.silentAimed.map((s) => s.key), ["b"], "狙った壊し方の反応なしは死んだ検査の候補として別に出す");
  assert.deepEqual(r.unrecorded, ["e"]);
  assert.equal(r.recorded, 5);
  assert.equal(r.unaimed, 1);
});

test("名指し: 全員で採点した丸ごとの行があれば、後の短い台本・早止めの行に隠されず、その巻き添えを確かな重なりとして読む", () => {
  const one = [{ key: "c", expect_red: ["T-3"] }];
  const whole = { finished_at: "2026-11-16T01:00:00Z", early_marked: true, targets: [row("c", { result: "red", hit: true, collateral_ids: ["T-1"] })] };
  const later = { finished_at: "2026-11-16T02:00:00Z", early_marked: true, targets: [row("c", { result: "red", hit: true, sliced: true })] };
  const r = buildReport(tests, one, [{ ...whole, head: "h1" }, later]);
  assert.deepEqual(r.overlap, [{ key: "c", aim: ["T-3"], collateral: ["T-1"], certain: true, head: "h1" }], "丸ごとの行の版を添える");
  //   A later early-stopped row does not hide it either / 後の早止めの行も隠さない
  const early = { finished_at: "2026-11-16T02:30:00Z", early_marked: true, targets: [row("c", { result: "red", hit: true, broke: true })] };
  assert.equal(buildReport(tests, one, [whole, early]).overlap[0]?.certain, true);
  //   A later whole row without collateral says there is none / 後の丸ごとの行に巻き添えが無ければ、重なりは無い
  const clean = { finished_at: "2026-11-16T03:00:00Z", early_marked: true, targets: [row("c", { result: "red", hit: true })] };
  assert.deepEqual(buildReport(tests, one, [whole, later, clean]).overlap, []);
  //   A died whole row is not a whole grading: the newest early-stopped red with collateral stays a lower bound
  //   died の丸ごとの行は全員で採点した行ではない: 最も新しい早止めの赤の巻き添えは下限のまま出す
  const died = { finished_at: "2026-11-16T04:00:00Z", early_marked: true, targets: [row("c", { result: "died", hit: false })] };
  const earlyColl = { finished_at: "2026-11-16T05:00:00Z", early_marked: true, targets: [row("c", { result: "red", hit: true, broke: true, collateral_ids: ["T-2"] })] };
  assert.deepEqual(buildReport(tests, one, [died, earlyColl]).overlap, [{ key: "c", aim: ["T-3"], collateral: ["T-2"], certain: false }]);
  //   Once the newest row is no longer red, an old whole row does not keep reporting / 最も新しい行が赤でなくなれば、古い丸ごとの行から出さない
  const fixed = { finished_at: "2026-11-16T06:00:00Z", early_marked: true, targets: [row("c", { result: "not_red", hit: false, sliced: true })] };
  assert.deepEqual(buildReport(tests, one, [whole, fixed]).overlap, []);
});

test("名指さない形: 狙いの壊し方が 1 本でも赤なら死んでいない／早止めを書く前の記録・短い台本の重なりは確かと言わない／止めた回は反応しないと言わない", () => {
  const two = [{ key: "x", expect_red: ["T-1"] }, { key: "y", expect_red: ["T-1"] }];
  const r1 = buildReport(tests, two, [{ finished_at: "t", early_marked: true, targets: [row("x", { result: "not_red", hit: false }), row("y", { result: "red", hit: true })] }]);
  assert.deepEqual(r1.dead, [], "片方が赤なら死んでいない");
  const old = buildReport(tests, [{ key: "c", expect_red: ["T-3"] }], [{ finished_at: "t", targets: [row("c", { result: "red", hit: true, collateral_ids: ["T-1"] })] }]);
  assert.equal(old.overlap[0].certain, false, "early_marked の無い記録は下限");
  const sl = buildReport(tests, [{ key: "c", expect_red: ["T-3"] }], [{ finished_at: "t", early_marked: true, targets: [row("c", { result: "red", hit: true, sliced: true, collateral_ids: ["T-1"] })] }]);
  assert.equal(sl.overlap[0].certain, false, "短い台本は下限");
  const stopped = buildReport(tests, [{ key: "b", expect_red: ["T-2"] }], [{ finished_at: "t", early_marked: true, targets: [row("b", { result: "not_red", hit: false, broke: true })] }]);
  assert.deepEqual(stopped.silentAimed, [], "止めた回は最後まで見ていないので、反応しないとは言わない");
  const outside = buildReport(tests, [{ key: "u", expect_red: ["T-1"], unaimed: true }], [{ finished_at: "t", early_marked: true, targets: [row("u", { result: "not_red", hit: false, rc: 1 })] }]);
  assert.deepEqual(outside.missing, [], "宣言の外の検査が落ちた回（終了値が 0 でない）は、反応しないとは言わない（ratchetreview の査読）");
  const blocked = buildReport(tests, [{ key: "b", expect_red: ["T-2"] }], [{ finished_at: "t", early_marked: true, targets: [row("b", { result: "unjudged", hit: null, landed: null })] }]);
  assert.deepEqual([blocked.dead, blocked.silentAimed], [[], []], "判定していない的は死んだとも反応しないとも言わない");
});

test("鍵ごとに最も新しい行を使う（finished_at の順）", () => {
  const m = newestRows([{ finished_at: "2", targets: [row("k", { result: "red" })] }, { finished_at: "1", targets: [row("k", { result: "not_red" })] }]);
  assert.equal(m.get("k")?.row.result, "red");
});

test("入口: 台帳と置き場の下の記録（選び方ごとの置き場を含む）を読み、--json で同じ名指しを出す。読むだけで終了値 0", () => {
  const repo = mkdtempSync(join(tmpdir(), "report-repo-")), state = mkdtempSync(join(tmpdir(), "report-state-"));
  try {
    mkdirSync(join(repo, "L"));
    //   The entry reads through loadLedger (the same door as run-mutation), which needs the target and runner declarations too
    //   入口は loadLedger（run-mutation と同じ口）で読むので、対象と走らせ役の宣言も要る
    writeFileSync(join(repo, "L", "target.json"), JSON.stringify({ name: "r" }));
    writeFileSync(join(repo, "L", "runners.json"), JSON.stringify({ r: { cmd: ["true"], timeout_s: 5, output: "jsonl" } }));
    writeFileSync(join(repo, "L", "tests.json"), JSON.stringify(tests));
    writeFileSync(join(repo, "L", "mutations.json"), JSON.stringify(muts));
    mkdirSync(join(state, "runs", "generic", "full"), { recursive: true });
    writeFileSync(join(state, "runs", "generic", "full", "r1.json"), JSON.stringify(recs[0]));
    writeFileSync(join(state, "runs", "generic", "r2.json"), JSON.stringify(recs[1]));
    const p = spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "report-promises.ts"), "--repo", repo, "--ledger", "L", "--state", state, "--json"], { encoding: "utf-8" });
    assert.equal(p.status, 0, p.stderr);
    const j = JSON.parse(p.stdout);
    assert.equal(j.records, 2);
    assert.deepEqual(j.dead.map((d: { id: string }) => d.id), ["T-2"]);
    assert.deepEqual(j.missing.map((s: { key: string }) => s.key), ["u"]);
    assert.deepEqual(j.retired, ["T-5"]);
  } finally { rmSync(repo, { recursive: true, force: true }); rmSync(state, { recursive: true, force: true }); }
});

test("一覧を --top で切ったら、残した数を言う（G3-2: 14 枚のうち 10 枚だけが並び、残したことをどこにも書いていなかった）", () => {
  assert.equal(cutNote(14, 10), msg("report.more", { n: 4 }));
  assert.equal(cutNote(10, 10), "", "切っていなければ何も足さない");
  const repo = mkdtempSync(join(tmpdir(), "report-top-")), state = mkdtempSync(join(tmpdir(), "report-state-"));
  try {
    mkdirSync(join(repo, "L"));
    writeFileSync(join(repo, "L", "target.json"), JSON.stringify({ name: "r" }));
    writeFileSync(join(repo, "L", "runners.json"), JSON.stringify({ r: { cmd: ["true"], timeout_s: 5, output: "jsonl" } }));
    writeFileSync(join(repo, "L", "tests.json"), JSON.stringify(tests));
    writeFileSync(join(repo, "L", "mutations.json"), JSON.stringify(muts));
    mkdirSync(join(state, "runs", "generic"), { recursive: true });
    writeFileSync(join(state, "runs", "generic", "r1.json"), JSON.stringify(recs[0]));
    const run = (top: string) => spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "report-promises.ts"), "--repo", repo, "--ledger", "L", "--state", state, "--top", top],
      { encoding: "utf-8", env: { ...process.env, MAYNAE_LANG: "ja" } });
    const cut = run("1"), all = run("10");
    assert.equal(cut.status, 0, cut.stderr);
    assert.ok(cut.stdout.includes("…ほか 1（--top で増やせる）"), "重なりの組 2 つのうち 1 つだけ並べたら、残した 1 を言う");
    assert.ok(!all.stdout.includes("…ほか"), "全部並べたら言わない");
  } finally { rmSync(repo, { recursive: true, force: true }); rmSync(state, { recursive: true, force: true }); }
});

test("1 行に並べる一覧（両立しない組・的が 1 本の約束）も、--top で切ったら行の尾で残した数を言う（G3-2 の査読: 尾を消しても試験が緑だった）", () => {
  const repo = mkdtempSync(join(tmpdir(), "report-tail-")), state = mkdtempSync(join(tmpdir(), "report-state-"));
  try {
    mkdirSync(join(repo, "L"));
    writeFileSync(join(repo, "L", "target.json"), JSON.stringify({ name: "r" }));
    writeFileSync(join(repo, "L", "runners.json"), JSON.stringify({ r: { cmd: ["true"], timeout_s: 5, output: "jsonl" } }));
    writeFileSync(join(repo, "L", "tests.json"), JSON.stringify({ "T-1": { name: "一" } }));
    writeFileSync(join(repo, "L", "mutations.json"), JSON.stringify([{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }, { key: "b", expect_red: ["T-1"], promise: "PRM-2" }]));
    writeFileSync(join(repo, "L", "prom" + "ises.json"), JSON.stringify({
      "PRM-1": { state: "active", text: "", conflicts: [{ with: "PRM-2", reason: "x" }] }, "PRM-2": { state: "active", text: "" },
      "PRM-3": { state: "active", text: "", conflicts: [{ with: "PRM-4", reason: "y" }] }, "PRM-4": { state: "active", text: "" } }));
    mkdirSync(join(state, "runs", "generic"), { recursive: true });
    const p = spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "report-promises.ts"), "--repo", repo, "--ledger", "L", "--state", state, "--top", "1"],
      { encoding: "utf-8", env: { ...process.env, MAYNAE_LANG: "ja" } });
    assert.equal(p.status, 0, p.stderr);
    const line = (s: string) => p.stdout.split("\n").find((l) => l.includes(s)) ?? "";
    assert.ok(line("PRM-1×PRM-2").endsWith("…ほか 1（--top で増やせる）"), "両立しない組 2 つのうち 1 つだけ並べたら、同じ行の尾で残した 1 を言う\n" + p.stdout);
    assert.ok(line(msg("report.single_breakers", { n: 2, ids: "" }).trim()).endsWith("…ほか 1（--top で増やせる）"), "的が 1 本の約束 2 枚のうち 1 枚だけ並べたら、同じ行の尾で言う\n" + p.stdout);
  } finally { rmSync(repo, { recursive: true, force: true }); rmSync(state, { recursive: true, force: true }); }
});

test("入口: amate の形の台帳（鍵を id に持つ）も run-mutation と同じ口で訳して読み、狙われている検査を「狙う的が無い」と言わない（ratchetreview の査読）", () => {
  const repo = mkdtempSync(join(tmpdir(), "report-amate-")), state = mkdtempSync(join(tmpdir(), "report-state-"));
  try {
    const L = join(repo, "ledger");
    mkdirSync(L);
    writeFileSync(join(L, "runners.json"), JSON.stringify([{ name: "r1", command: ["node", "--test", "a.test.ts"], cwd: ".", env: null, unset_env: null,
      check_line: "^ *(ok|not ok) \\d+ - ", done_line: "^# fail \\d+", select: null, timeout_s: 60 }]));
    writeFileSync(join(L, "tests.json"), JSON.stringify({ "TST-1": { file: "a.test.ts", name: "one", runner: "r1" }, "TST-2": { file: "b.test.ts", name: "two", runner: "r1" } }));
    writeFileSync(join(L, "mutations.json"), JSON.stringify([{ id: "m-one", file: "app.txt", find: "V=1", replace: "V=2", expect_red: ["TST-1"], runner: "r1", why: "w", by: "amate" }]));
    const p = spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "report-promises.ts"), "--repo", repo, "--ledger", "ledger", "--state", state, "--json"], { encoding: "utf-8" });
    assert.equal(p.status, 0, p.stderr);
    const j = JSON.parse(p.stdout);
    assert.deepEqual(j.retired, ["TST-2"], "狙われている TST-1 は出さない（生のまま読むと鍵が無く、両方を出していた）");
    assert.deepEqual(j.unrecorded, ["m-one"]);
  } finally { rmSync(repo, { recursive: true, force: true }); rmSync(state, { recursive: true, force: true }); }
});

test("約束ごと（G2-1）: 反応する・反応しない・まだ試していない・壊し方をまだ作っていない、約束 × 約束の重なり、引けない巻き添え", () => {
  const t = { "T-1": { name: "**一の検査**" }, "T-2": { name: "二の検査" }, "T-3": { name: "三の検査" }, "T-9": { name: "どの約束でもない" } };
  const cards = { _schema: 2,
    "PRM-1": { state: "active", text: "一", check: "一の検査" },
    "PRM-2": { state: "active", text: "二", check: "二の検査" },
    "PRM-3": { state: "active", text: "三", check: "三の検査" },
    "PRM-4": { state: "active", text: "四", no_target: "まだ無い" },
    "PRM-5": { state: "retired", text: "五" } };
  const m = [
    { key: "a", expect_red: ["T-1"], promise: "PRM-1" },
    { key: "b", expect_red: ["T-2"], promise: "PRM-2" },
    { key: "c", expect_red: ["T-3"], promise: "PRM-3" },
    { key: "d", expect_red: ["T-3"], promise: "PRM-3" },
    { key: "z", expect_red: ["T-9"] },
  ];
  const rr: Rec[] = [{ finished_at: "2026-10-09T00:00:00Z", early_marked: true, targets: [
    row("a", { result: "red", hit: true, collateral_ids: ["T-2", "T-9"] }),
    row("b", { result: "not_red", hit: false }),
    row("c", { result: "not_red", hit: false }),
  ] }];
  const r = buildPromiseReport(t, m, cards, rr);
  const v = Object.fromEntries(r.promises.map((p) => [p.id, p.verdict]));
  assert.deepEqual(v, { "PRM-1": "effective", "PRM-2": "dead", "PRM-3": "unmeasured", "PRM-4": "no_target", "PRM-5": null });
  assert.equal(r.promises.find((p) => p.id === "PRM-4")?.no_target, "まだ無い", "壊し方をまだ作っていない理由を添える");
  assert.deepEqual(r.pairs, [{ from: "PRM-1", to: "PRM-2", mutations: 1, certain: 1, intended: false }], "巻き添えの検査を約束に引き直す");
  assert.deepEqual(r.orphanCollateral, ["T-9"], "どの約束にも引けない巻き添え");
  assert.deepEqual(r.untraced, ["z"], "約束を指さない的");
  const late: Rec[] = [...rr, { finished_at: "2026-10-09T01:00:00Z", early_marked: true, targets: [row("d", { result: "red", hit: true })] }];
  assert.equal(buildPromiseReport(t, m, cards, late).promises.find((p) => p.id === "PRM-3")?.verdict, "effective", "1 本でも狙いを赤くすれば反応する");
});

test("約束ごと（G2-1）: 検査の宣言の promises を先に使い、同じ約束への巻き添えは重なりに数えない。早止めは確かに数えない", () => {
  const t = { "T-1": { name: "x", promises: ["PRM-1"] }, "T-2": { name: "y", promises: ["PRM-1", "PRM-2"] } };
  assert.deepEqual(checkPromises(t, { "PRM-1": { check: "y" } }).get("T-1"), ["PRM-1"], "宣言の promises が名前より先");
  const cards = { "PRM-1": { state: "active", text: "" }, "PRM-2": { state: "active", text: "" } };
  const rr: Rec[] = [{ finished_at: "t", early_marked: false, targets: [row("a", { result: "red", hit: true, collateral_ids: ["T-2"] })] }];
  const r = buildPromiseReport(t, [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }], cards, rr);
  assert.deepEqual(r.pairs, [{ from: "PRM-1", to: "PRM-2", mutations: 1, certain: 0, intended: false }]);
});

test("約束ごと（G2-1）: 測れなかった行（unjudged・died・unlanded）だけの約束は死んでいると言わない。版を添える", () => {
  const t = { "T-1": { name: "一の検査" } };
  const cards = { "PRM-1": { state: "active", text: "", check: "一の検査" } };
  const m = [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }, { key: "b", expect_red: ["T-1"], promise: "PRM-1" }];
  const one = (ra: string, rb: string) => buildPromiseReport(t, m, cards, [{ finished_at: "t", early_marked: true, head: "h9", targets: [
    row("a", { result: ra, hit: false }), row("b", { result: rb, hit: false })] }]).promises[0];
  assert.equal(one("not_red", "not_red").verdict, "dead");
  assert.deepEqual(one("not_red", "not_red").heads, ["h9"], "反応しない版を添える");
  for (const [ra, rb] of [["unjudged", "unjudged"], ["died", "died"], ["unlanded", "unlanded"], ["not_red", "unjudged"]])
    assert.equal(one(ra, rb).verdict, "unmeasured", `${ra}・${rb}`);
});

test("約束ごと（G2-3）: 意図した重なりを宣言した組は intended（どちらのカードの宣言でもよい）", () => {
  const t = { "T-1": { name: "一" }, "T-2": { name: "二" } };
  const m = [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }];
  const rr: Rec[] = [{ finished_at: "t", early_marked: true, targets: [row("a", { result: "red", hit: true, collateral_ids: ["T-2"] })] }];
  const base = { "PRM-1": { state: "active", text: "", check: "一" }, "PRM-2": { state: "active", text: "", check: "二" } };
  assert.equal(buildPromiseReport(t, m, base, rr).pairs[0].intended, false);
  const onTo = { ...base, "PRM-2": { ...base["PRM-2"], overlaps: [{ with: "PRM-1", reason: "芯と口" }] } };
  assert.equal(buildPromiseReport(t, m, onTo, rr).pairs[0].intended, true, "狙われた側の宣言");
  const onFrom = { ...base, "PRM-1": { ...base["PRM-1"], overlaps: [{ with: "PRM-2", reason: "芯と口" }] } };
  assert.equal(buildPromiseReport(t, m, onFrom, rr).pairs[0].intended, true, "狙った側の宣言");
});

test("重なりの原因の候補（G2-4）: 壊し方が粗い・検査が粗い・約束の重複・作りの共有と、まとめる／分けるの候補", () => {
  const t = { "T-1": { name: "一" }, "T-2": { name: "二" }, "T-3": { name: "三" }, "T-4": { name: "四" }, "T-5": { name: "五" } };
  const cards = Object.fromEntries(["一", "二", "三", "四", "五"].map((n, i) => [`PRM-${i + 1}`, { state: "active", text: n, check: n }]));
  const m = [
    { key: "a", expect_red: ["T-1"], promise: "PRM-1", file: "x.ts", find: "a\nb" },   // 2 行を変える ／ two lines
    { key: "b", expect_red: ["T-2"], promise: "PRM-2", file: "x.ts", find: "c" },       // PRM-1 と同じ file ／ same file as PRM-1
    { key: "c", expect_red: ["T-3"], promise: "PRM-3", file: "y.ts", find: "d" },
    { key: "d", expect_red: ["T-4"], promise: "PRM-4", file: "z.ts", find: "e" },
  ];
  const rr: Rec[] = [{ finished_at: "t", early_marked: true, targets: [
    row("a", { result: "red", hit: true, collateral_ids: ["T-2"] }),   // 1 → 2
    row("b", { result: "red", hit: true, collateral_ids: ["T-1", "T-5"] }), // 2 → 1（両向き）, 2 → 5
    row("c", { result: "red", hit: true, collateral_ids: ["T-5"] }),   // 3 → 5
    row("d", { result: "red", hit: true, collateral_ids: ["T-5"] }),   // 4 → 5（五は 3 つの約束に反応する）
  ] }];
  const pr = buildPromiseReport(t, m, cards, rr);
  const oc = overlapCandidates(pr, t, cards, m, rr);
  const of = (f: string, to: string) => oc.pairs.find((p) => p.from === f && p.to === to)?.causes;
  assert.deepEqual(of("PRM-1", "PRM-2"), ["coarse_mutation", "duplicate", "shared_structure"]);
  assert.deepEqual(of("PRM-3", "PRM-5"), ["coarse_check"]);
  assert.deepEqual(oc.granularity, { merge: [["PRM-1", "PRM-2"]], split: ["PRM-5"] });
  const declared = { ...cards, "PRM-2": { ...cards["PRM-2"], overlaps: [{ with: "PRM-1", reason: "2 層" }] } };
  const oc2 = overlapCandidates(buildPromiseReport(t, m, declared, rr), t, declared, m, rr);
  assert.equal(oc2.pairs.some((p) => p.from === "PRM-1" && p.to === "PRM-2"), false, "意図した重なりは候補を出さない");
  assert.deepEqual(oc2.granularity.merge, [], "意図した重なりはまとめる候補にしない");
});

test("重なりの原因の候補（G2-4）: 組の材料は、相手の検査を赤くした壊し方だけ（無関係な壊し方から原因を付けない）", () => {
  const t = { "T-1": { name: "一" }, "T-2": { name: "二" } };
  const cards = { "PRM-1": { state: "active", text: "", check: "一" }, "PRM-2": { state: "active", text: "", check: "二" } };
  const m = [
    { key: "m1", expect_red: ["T-1"], promise: "PRM-1", file: "x.ts", find: "a" },      // B も赤くした 1 行 ／ one line, made B red
    { key: "m2", expect_red: ["T-1"], promise: "PRM-1", file: "y.ts", find: "b\nc" },  // B に触れない 2 行 ／ two lines, left B alone
    { key: "b1", expect_red: ["T-2"], promise: "PRM-2", file: "y.ts", find: "d" },
  ];
  const rr: Rec[] = [{ finished_at: "t", early_marked: true, targets: [
    row("m1", { result: "red", hit: true, collateral_ids: ["T-2"] }), row("m2", { result: "red", hit: true }), row("b1", { result: "red", hit: true })] }];
  const oc = overlapCandidates(buildPromiseReport(t, m, cards, rr), t, cards, m, rr);
  assert.deepEqual(oc.pairs, [{ from: "PRM-1", to: "PRM-2", causes: [] }]);
});

test("意味の同じ変異（G3-3）: 宣言した壊し方は、死んだ検査・反応しない壊し方・約束の的に数えず、別に挙げる。赤なら宣言の誤り", () => {
  const t = { "T-1": { name: "一" }, "T-2": { name: "二" } };
  const m = [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }, { key: "e", expect_red: ["T-1"], promise: "PRM-1", equivalent: "同じ" },
    { key: "f", expect_red: ["T-2"], promise: "PRM-2", equivalent: "同じ" }];
  const rr = (fr: string): Rec[] => [{ finished_at: "t", early_marked: true, targets: [row("a", { result: "red", hit: true }), row("e", { result: "not_red", hit: false }),
    row("f", { result: fr, hit: fr === "red" })] }];
  const r = buildReport(t, m, rr("not_red"));
  assert.deepEqual(r.dead, [], "宣言した壊し方だけが狙う T-2 を死んだと言わない");
  assert.deepEqual(r.silentAimed, [], "宣言どおり赤くならない壊し方を、反応しない壊し方に数えない");
  assert.deepEqual(r.equivalent, [{ key: "e", red: false }, { key: "f", red: false }]);
  assert.deepEqual(buildReport(t, m, rr("red")).equivalent.find((x) => x.key === "f"), { key: "f", red: true }, "赤なら宣言の誤り");
  const cards = { "PRM-1": { state: "active", text: "" }, "PRM-2": { state: "active", text: "" } };
  const p = buildPromiseReport(t, m, cards, rr("not_red"));
  assert.deepEqual(p.promises.map((x) => [x.id, x.targets, x.verdict]), [["PRM-1", 1, "effective"], ["PRM-2", 0, "no_target"]], "宣言した壊し方は約束の的に数えない");
});

test("意味の同じ変異（G3-3 の査読の軽 1）: 宣言した壊し方が赤になってほかの約束の検査を巻き込んでも、約束 × 約束の重なりに数えない", () => {
  const t = { "T-1": { name: "一", promises: ["PRM-1"] }, "T-2": { name: "二", promises: ["PRM-2"] } };
  const m = [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }, { key: "b", expect_red: ["T-2"], promise: "PRM-2" },
    { key: "e", expect_red: ["T-1"], promise: "PRM-1", equivalent: "同じ" }];
  const cards = { "PRM-1": { state: "active", text: "" }, "PRM-2": { state: "active", text: "" } };
  const rr: Rec[] = [{ finished_at: "t", early_marked: true, targets: [row("a", { result: "red", hit: true }), row("b", { result: "red", hit: true }),
    row("e", { result: "red", hit: true, collateral_ids: ["T-2"] })] }];
  const p = buildPromiseReport(t, m, cards, rr);
  assert.deepEqual(p.pairs, [], "宣言の誤りは別の行で知らせるので、重なりには数えない");
  assert.deepEqual(p.orphanCollateral, []);
});

test("作り方の決まり ②（G2-5）: 狙う的がちょうど 1 本の現役の約束を挙げる（引退した約束・的が無い約束は挙げない）", () => {
  const cards = { "PRM-1": { state: "active", text: "" }, "PRM-2": { state: "active", text: "" }, "PRM-3": { state: "active", text: "" }, "PRM-4": { state: "retired", text: "" } };
  const m = [{ key: "a", expect_red: ["T-1"], promise: "PRM-1" }, { key: "b", expect_red: ["T-1"], promise: "PRM-2" }, { key: "c", expect_red: ["T-1"], promise: "PRM-2" },
    { key: "d", expect_red: ["T-1"], promise: "PRM-4" }];
  assert.deepEqual(singleBreakers(buildPromiseReport({}, m, cards, [])), ["PRM-1"]);
});

test("両立しない約束（G2-6）: 両方が現役の宣言された組を、向きなしで 1 度だけ挙げる。片方が保留なら解けている", () => {
  const c = { _schema: 2,
    "PRM-1": { state: "active", conflicts: [{ with: "PRM-2", reason: "x" }] },
    "PRM-2": { state: "active", conflicts: [{ with: "PRM-1", reason: "x" }] },
    "PRM-3": { state: "active", conflicts: [{ with: "PRM-4", reason: "y" }] },
    "PRM-4": { state: "held" } };
  assert.deepEqual(activeConflicts(c), [["PRM-1", "PRM-2"]]);
});

test("約束ごと: **文の無い札は、要件の詳細の番号（detail）を文の欄に出す**。文のある札は文のまま（req-tools の札は detail だけ。2026-12-12）", () => {
  const t = { "T-1": { name: "一の検査" }, "T-2": { name: "二の検査" } };
  const cards = { "PRM-1": { state: "active", detail: "RD-12", check: "一の検査" }, "PRM-2": { state: "active", text: "二の文", detail: "RD-13", check: "二の検査" } };
  const r = buildPromiseReport(t, [], cards, []);
  assert.deepEqual(r.promises.map((p) => [p.id, p.text]), [["PRM-1", "RD-12"], ["PRM-2", "二の文"]]);
});

test("約束ごと（2026-12-16 の台帳の標準）: **文の欄は ja → text → en → detail の順に探す**", () => {
  const t = { "T-1": { name: "一の検査" } };
  const c = (x: Record<string, unknown>) => ({ state: "active", check: "一の検査", ...x });
  const cards = {
    "PRM-1": c({ ja: "日本語", text: "古い文", en: "English", detail: "RD-1" }),
    "PRM-2": c({ text: "古い文", en: "English", detail: "RD-2" }),
    "PRM-3": c({ en: "English", detail: "RD-3" }),
    "PRM-4": c({ ja: "", text: "古い文" }),
    "PRM-5": c({ ja: " ", en: "English" }),
  };
  const r = buildPromiseReport(t, [], cards, []);
  assert.deepEqual(r.promises.map((p) => [p.id, p.text]),
    [["PRM-1", "日本語"], ["PRM-2", "古い文"], ["PRM-3", "English"], ["PRM-4", "古い文"], ["PRM-5", "English"]], "空の欄は飛ばす（査読 F3）");
});
