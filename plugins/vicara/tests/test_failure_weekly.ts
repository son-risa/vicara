// Tests of scripts/failure_weekly.mts, the weekly list of failures (2026-12-27) / 失敗の週の一覧（scripts/failure_weekly.mts）の試験（2026-12-27）
//   No model is called: the answers are given by the test / モデルは呼ばない。答えは試験が渡す
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Ask, askNames, collect, gatesOf, known, literalNames, main, nameAll, notSteady, readGroups, readNames, readPlaces, readSecond, sample, section, split, stillGood, unmatched } from "../scripts/failure_weekly.mts";
import { dayOf, monday } from "../scripts/weekly_parts.mts";

const FROM = Date.parse("2026-12-14T00:00:00+09:00"), H = 3600_000, WEEK = 7 * 24 * H;
const body = (rows: string[]) => `Summary:\n1. Primary Request:\n - x\n\n4. Errors and fixes:\n${rows.map((x) => `   - ${x}`).join("\n")}\n\n5. Problem Solving:\n   - この行は失敗の節の外に在る`;
const sum = (t: number, uuid: string, rows: string[], more: object = {}) => JSON.stringify({ type: "user", isCompactSummary: true, uuid, timestamp: new Date(t).toISOString(), message: { content: body(rows) }, ...more });
function box(talks: Record<string, string[]>): string {
  const d = mkdtempSync(join(tmpdir(), "failure-"));
  for (const [p, lines] of Object.entries(talks)) { mkdirSync(join(d, p)); writeFileSync(join(d, p, "s.jsonl"), lines.join("\n") + "\n"); }
  return d;
}
const K = known({ "T-1": { name: "型の一", observed: "例" } }, { "N-1": { name: "候補の一", kind: "family", state: "candidate" }, "N-2": { name: "落とした候補", kind: "family", state: "dropped" } },
  { B1: { kind: "門", where: "hooks/a.mts", families: ["T-1"], state: "有効" }, B2: { kind: "門", where: "hooks/b.mts", families: ["T-1"], state: "引退" } }, { K1: { name: "つまみの一" } });
const item = (n: number, day = "2026-12-14", where = "p") => ({ n, day, where, text: `失敗の行 ${n}` });
/** Runs main and returns its code and what it printed / main を回し、終了値と出した字を返す */
async function run(argv: string[], ask: Ask): Promise<{ rc: number; out: string; err: string }> {
  const o: string[] = [], e: string[] = [], log = console.log, error = console.error;
  console.log = (x) => { o.push(String(x)); }; console.error = (x) => { e.push(String(x)); };
  try { return { rc: await main(argv, ask), out: o.join("\n"), err: e.join("\n") }; } finally { console.log = log; console.error = error; }
}
const reply = (text: string, weight = 10) => ({ text, weight, err: "" });

test("failure_weekly: 失敗の節の行だけを取り、前の区間の言い直しと短すぎる行は取らない", () => {
  assert.deepEqual(section(body(["配列の file を辞書として読んで落ちた", "前の区間: 旗を取り違えて落ちた → 直した", "無し"])), ["配列の file を辞書として読んで落ちた"]);
  //   Japanese headings, other numbers, and a next section by any name; a numbered list inside does not end the section
  for (const [h, n] of [["## 4. 誤りと直し", "## 5. 利用者の発言"], ["## 6. Errors and Fixes", "## 7. Status"], ["5. 誤りと直し:", "6. 確かめたこと"], ["4. Errors and fixes", "5. All user messages:"]])
    assert.deepEqual(section(`Summary:\n${h}\n- 待ちの条件がゆるくて早く鳴った\n- 旗を取り違えて、道具に断られた\n${n}\n- ここは次の節の、失敗でない行`), ["待ちの条件がゆるくて早く鳴った", "旗を取り違えて、道具に断られた"], h);
  assert.equal(section("## 4. 誤りと直し\n- 手順の途中で止まった失敗\n5. 番号つきの続きの行\n- その後に書いた別の失敗の行\n## 5. 次").length, 2);
  assert.deepEqual(section("Summary:\n1. Primary Request:\n - 失敗の節が無い要約の、長い行"), []);
});

test("failure_weekly: 1 行に詰めた何件もの失敗を、丸数字と、矢印を持つ文ごとに分ける。1 件の行は分けない", () => {
  assert.deepEqual(section(body(["この区間: ①旗を取り違えて、道具に断られた → 直した。②待ちが早く鳴ったので、条件を締めた。③配列を辞書として読んで落ちた"])), ["旗を取り違えて、道具に断られた → 直した。", "待ちが早く鳴ったので、条件を締めた。", "配列を辞書として読んで落ちた"]);
  assert.deepEqual(split("甲が落ちた → 直した。理由は乙。丙も落ちた → 戻した。"), ["甲が落ちた → 直した。理由は乙。", "丙も落ちた → 戻した。"]);
  assert.deepEqual(split("甲が落ちた。乙が理由だった → 直した。もう起きない。"), ["甲が落ちた。乙が理由だった → 直した。もう起きない。"]);
});

test("failure_weekly: 週の中の要約だけを読み、写しの要約と、後の要約が持ち越した行は 1 回だけ残す", () => {
  const a = "配列の file を辞書として読んで落ちた。鍵を見てから書き直した", b = "待ちの条件がゆるくて早く鳴った。条件を締めた見張りに替えた";
  const d = box({ p: [sum(FROM + H, "u1", [a]), sum(FROM + H, "u1", [a]), sum(FROM + 2 * H, "u2", [`${a}（済み）`, b]), sum(FROM - H, "u3", ["週の前の日に起きた、別の失敗の行"]), sum(FROM + WEEK, "u4", ["次の週の頭に起きた、別の失敗の行"]),
    JSON.stringify({ type: "user", uuid: "u5", timestamp: new Date(FROM + H).toISOString(), message: { content: body(["要約でない通に在る、失敗に見える行"]) }, toolUseResult: { isCompactSummary: true } })] });
  const c = collect(d, FROM, FROM + WEEK);
  assert.deepEqual([c.summaries, c.lines, c.items.map((x) => [x.n, x.day, x.text])], [2, 3, [[1, "2026-12-14", a], [2, "2026-12-14", b]]]);
});

test("failure_weekly: 別の会話の同じ行は別の 1 件に数え、写しでつながる 2 つの file は 1 つの会話と見る", () => {
  const a = "配列の file を辞書として読んで落ちた。鍵を見てから書き直した", b = "待ちの条件がゆるくて早く鳴った。条件を締めた見張りに替えた";
  const apart = collect(box({ p: [sum(FROM + H, "u1", [a])], q: [sum(FROM + 72 * H, "u2", [a])] }), FROM, FROM + WEEK);
  assert.deepEqual(apart.items.map((x) => [x.day, x.where]), [["2026-12-14", "p"], ["2026-12-17", "q"]]);
  //   p and q share u1, so the line q carries on from it is not a second failure; b was first told before the week
  const one = collect(box({ p: [sum(FROM - H, "u0", [b]), sum(FROM + H, "u1", [a])], q: [sum(FROM + H, "u1", [a]), sum(FROM + 72 * H, "u2", [a])], r: [sum(FROM - H, "u0", [b]), sum(FROM + 2 * H, "u3", [b])] }), FROM, FROM + WEEK);
  assert.deepEqual([one.summaries, one.items.map((x) => x.text)], [3, [a]]);
});

test("failure_weekly: 答えは、聞いた番号と在る記号だけを受け取る。落とした候補と、名の無い NEW は受け取らない", () => {
  const got = readNames("1\tT-1\t型\n2\tN-2\t落とした候補\n3\tNEW\t\n4\tNEW\t道の思い違い\n5\tX-9\t無い記号\n9\tT-1\t聞いていない\n1\tN-1\t2 度目", [1, 2, 3, 4, 5].map((n) => item(n)), K);
  assert.deepEqual([...got], [[1, { code: "T-1", name: "型" }], [4, { code: "NEW", name: "道の思い違い" }]]);
  assert.ok(!askNames([item(1)], K).includes("落とした候補"));
});

test("failure_weekly: 答えの無かった行だけを、もう 1 度だけ聞く", async () => {
  const asked: number[][] = [];
  const ask: Ask = async (p) => { const ns = [...p.slice(p.indexOf("# 行")).matchAll(/^(\d+)\t/gmu)].map((m) => Number(m[1])); asked.push(ns); return reply(ns.filter((n) => n !== 2).map((n) => `${n}\tNOT\t`).join("\n")); };
  const r = await nameAll([1, 2, 3].map((n) => item(n)), K, ask);
  assert.deepEqual([asked, [...r.got.keys()], r.weight], [[[1, 2, 3], [2]], [1, 3], 20]);
});

test("failure_weekly: 回は同じ日・同じ folder を 1 回に畳む。答えが落とした名は 1 つの束として残し、無い箱の記号は捨てる", () => {
  const by = new Map([["甲", [item(1), item(2)]], ["乙", [item(3, "2026-12-15")]], ["丙", [item(4)]]]);
  const { groups, left } = readGroups("束\t1,2\tB1,B2,K1,Z9\n別の束\t2\tB1", ["甲", "乙", "丙"], by, K);
  assert.deepEqual([left, groups.map((g) => [g.name, g.times, g.items.length, g.places])], [1, [["束", 2, 3, ["B1", "K1"]], ["丙", 1, 1, null]]]);
  assert.deepEqual(readGroups("束\t1\t選べません\n別\t2\t無し\n三\t3\t**K1**（つまみ）", ["甲", "乙", "丙"], by, K).groups.map((g) => [g.name, g.places]), [["束", null], ["別", []], ["三", ["K1"]]]);
});

test("failure_weekly: 箱の結びの無い候補が 2 回以上起きたら、見る所の案を聞いて並べる。無い記号と聞いていない型は捨てる", async () => {
  assert.deepEqual([...readPlaces("N-1\tB1,Z9\nT-1\tB1\nN-1\tK1", ["N-1"], K)], [["N-1", ["B1"]]]);
  //   An answer that cannot be read is not "none fits" / 読めない答えは「合う物が無い」ではない
  assert.deepEqual(["選べません", "Z9", "", "無し", "K1（つまみ）", "**B1**"].map((x) => readPlaces(`N-1\t${x}`, ["N-1"], K).get("N-1")), [undefined, undefined, undefined, [], ["K1"], ["B1"]]);
  const free = [...known().candidates.keys()].find((c) => !known().byFamily.has(c))!, [spot] = known().places.keys();
  const a = "配列の file を辞書として読んで落ちた", d = box({ p: [sum(FROM + H, "u1", [a])], q: [sum(FROM + H, "u2", ["存在しない旗を付けて、道具に断られた"])] });
  const r = await run(["--week", "2026-12-14", "--projects", d], async (p) => reply(p.includes("# 型（記号") ? `${free}\t${spot}` : `1\t${free}\t\n2\t${free}\t`));
  assert.match(r.out, new RegExp(`\\| ${free} \\| [^|]+ \\| 2 \\| 2 \\| 案: ${spot} `, "u"), r.err);
  //   Every one that came up twice is listed, however many / 2 回以上の物は、いくつ在っても全部並べる
  const codes = [...known().candidates.keys()].filter((c) => !known().byFamily.has(c)).slice(0, 20), word = (i: number) => String.fromCodePoint(0x4e00 + i * 37).repeat(20);
  const many = box({ p: [sum(FROM + H, "u1", codes.map((_, i) => word(i)))], q: [sum(FROM + 2 * H, "u2", codes.map((_, i) => word(i)))] });
  const all = await run(["--week", "2026-12-14", "--projects", many], async (p) => reply(p.includes("# 型（記号") ? codes.map((c) => `${c}\t${spot}`).join("\n") : [...codes, ...codes].map((c, i) => `${i + 1}\t${c}\t`).join("\n")));
  assert.equal(all.out.match(/案: /gu)?.length, codes.length, all.err);
});

test("failure_weekly: 2 回以上起きた型の無い束だけを一覧の先に出し、1 回の物は出さない", async () => {
  const d = box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた", "待ちの条件がゆるくて早く鳴った"])], q: [sum(FROM + H, "u2", ["存在しない旗を付けて、道具に断られた"])] });
  const parts = join(d, "parts.json"), json = join(d, "out.json");
  writeFileSync(parts, JSON.stringify({ week: "2026-12-14", gates: { "a-guard": { stops: 3 }, "b-guard": { stops: 0 } }, after: { "a-guard": { changed: 2 } } }));
  const ask: Ask = async (p) => reply(p.includes("# 名（") ? "確かめずに決める\t1,2\tK1\n早く鳴る待ち\t3\t" : "1\tNEW\t形の思い込み\n2\tNEW\t待ちの早鳴り\n3\tNEW\t旗の思い込み");
  const r = await run(["--week", "2026-12-14", "--projects", d, "--parts", parts, "--json", json], async (p) => p.includes("# 名（") ? reply("確かめずに決める\t1,3\tK1\n早く鳴る待ち\t2\t") : ask(p));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out.split("\n")[2], /^\*\*2 回以上起きたのに、型にも候補にも無い物: 1 件\*\*（目的は 0 件。1 回きりの物は数えない）$/u);
  assert.match(r.out, /\| 確かめずに決める \| 2 \| 2 \| K1 /u);
  assert.ok(!r.out.includes("早く鳴る待ち"));
  assert.match(r.out, /\| a-guard \| 3 \| 2 \|/u);
  assert.ok(!r.out.includes("b-guard"));
  assert.equal((JSON.parse(readFileSync(json, "utf-8")) as { groups: unknown[] }).groups.length, 2);
});

test("failure_weekly: 読めないとき・答えが足りないとき・失敗の行が 0 のときは、一覧を出さずに 0 以外で終わる", async () => {
  const free = [...known().candidates.keys()].find((c) => !known().byFamily.has(c))!, d = box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた"])] }), w = ["--week", "2026-12-14", "--projects", d];
  const two = box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた"])], q: [sum(FROM + H, "u2", ["存在しない旗を付けて、道具に断られた"])] });
  const none: Ask = async () => ({ text: "", weight: 0, err: "上限" });
  const cases: [string, string[], Ask, number, RegExp][] = [
    ["答えが無い", w, none, 1, /1 件に答えが無い.*上限/u],
    ["まとめの答えが無い", w, async (p) => p.includes("# 名（") ? none(p) : reply("1\tNEW\t思い込み"), 1, /名をまとめる答えが無い/u],
    ["まとめの答えが名を落とす", w, async (p) => reply(p.includes("# 名（") ? "まとめられません" : "1\tNEW\t思い込み"), 1, /まとめの答えに無い/u],
    ["見る所の答えが無い", ["--week", "2026-12-14", "--projects", two], async (p) => p.includes("# 型（記号") ? none(p) : reply(`1\t${free}\t\n2\t${free}\t`), 1, /見る所の答えが無い/u],
    ["見る所の答えが読めない", ["--week", "2026-12-14", "--projects", two], async (p) => reply(p.includes("# 型（記号") ? `${free}\t選べません` : `1\t${free}\t\n2\t${free}\t`), 1, /1 個のうち 1 個に答えが無い/u],
    ["決められない物ばかり", w, async () => reply("1\tUNK\t"), 1, /「決められない」/u],
    ["失敗でない物ばかり", w, async () => reply("1\tNOT\t"), 1, /「失敗でない」/u],
    ["--json が git の木の中", [...w, "--json", new URL("./x/out.json", import.meta.url).pathname], none, 2, /git の木の中/u],
    ["節の無い要約が多い", ["--week", "2026-12-14", "--projects", box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた"]), sum(FROM + 2 * H, "u2", [])] })], none, 2, /2 通のうち 1 通に失敗の節が見つからない/u],
    ["--dry に 1 でない物", [...w, "--dry", "true"], none, 2, /--dry に渡せるのは 1 だけ/u],
    ["その週の要約が無い", ["--week", "2026-11-02", "--projects", d], none, 2, /0 件の一覧は出さない/u],
    ["記録の置き場が無い", ["--week", "2026-12-14", "--projects", join(d, "none")], none, 2, /0 件とは数えない/u],
    ["知らない旗", ["--weeks", "2026-12-14"], none, 2, /が読めない/u]];
  for (const [name, argv, ask, rc, err] of cases) {
    const r = await run(argv, ask);
    assert.deepEqual([name, r.rc, r.out], [name, rc, ""]); assert.match(r.err, err, name);
  }
});

test("failure_weekly: 長くて後ろを読ませなかった件数と、週がまだ途中であることを書く", async () => {
  const now = monday(Date.now()), d = box({ p: [sum(now + 1, "u1", ["長い失敗の行".repeat(60), "配列の file を辞書として読んで落ちた"])] });
  const r = await run(["--week", dayOf(now), "--projects", d], async (p) => reply(p.includes("# 名（") ? "束\t1,2\t無し" : "1\tNEW\t甲\n2\tNEW\t乙"));
  assert.match(r.out, /の週（途中。/u, r.err);
  assert.match(r.out, /2 件（うち 1 件は長く/u);
});

test("failure_weekly: 門の止めは、同じ週の表からだけ読む", () => {
  const p = join(mkdtempSync(join(tmpdir(), "failure-")), "parts.json");
  writeFileSync(p, JSON.stringify({ week: "2026-12-07", gates: { "a-guard": { stops: 3 } } }));
  assert.throws(() => gatesOf(p, "2026-12-14"), /2026-12-07 の週の表/u);
  assert.deepEqual(gatesOf(p, "2026-12-07"), [{ gate: "a-guard", stops: 3, changed: 0 }]);
});

/** A record of the gates with one stop at each time / 門の止めが、渡した時刻に 1 回ずつ在る記録 */
const gateLog = (d: string, ...at: number[]): string => {
  const p = join(d, "guard.jsonl");
  writeFileSync(p, at.map((t) => JSON.stringify({ at: new Date(t).toISOString(), hook: "a-guard", decision: "deny", session: "T-1", event: "PreToolUse" })).join("\n") + "\n");
  return p;
};
const nums = (p: string): string[] => [...p.slice(p.indexOf("# 行")).matchAll(/^(\d+)\t/gmu)].map((m) => m[1]);
const tool = (t: number, id: string, content: string, more: object = {}) => JSON.stringify({ type: "user", timestamp: new Date(t).toISOString(), message: { content: [{ type: "tool_result", tool_use_id: id, content }] }, ...more });
test("failure_weekly: 毎日の形は、2 日目に新しい行だけを聞き、前の日の答えも数えて、頭に 3 つの数と字のままの名の数を出す", async () => {
  const a = "配列の file を辞書として読んで落ちた", b = "存在しない旗を付けて、道具に断られた", c = "待ちの条件がゆるくて早く鳴った", at = Date.parse("2026-12-20T00:00:00+09:00");
  const d = box({ p: [sum(at + H, "u1", [a]), tool(at + H, "t1", "(eval):1: no matches found: x*")], q: [sum(at + 25 * H, "u2", [b])], r: [sum(at + 49 * H, "u3", [c])] });
  const keep = join(mkdtempSync(join(tmpdir(), "failure-")), "new", "daily"), guard = gateLog(d, at + H, at + 2 * H), asked: string[][] = [];
  const places = mkdtempSync(join(tmpdir(), "failure-")), ask: Ask = async (p) => { if (p.includes("# 名（")) return reply("束\t1\t無し"); asked.push(nums(p)); return reply(nums(p).map((n) => `${n}\tNEW\t思い込み`).join("\n")); };
  const day = (until: string) => run(["--daily", keep, "--until", until, "--projects", d, "--guard", guard, "--places", places], ask);
  const one = await day("2026-12-22"), two = await day("2026-12-23");
  assert.deepEqual([one.rc, two.rc, asked], [0, 0, [["1", "2"], ["3"]]], one.err + two.err);
  const L = two.out.split("\n");
  assert.match(L[0], /^# 失敗の一覧 2026-12-16 から 7 日$/u);
  assert.match(L[2], /^1\. \*\*2 回以上起きたのに、型にも候補にも無い物: 1 件\*\*/u);
  assert.deepEqual([L[3], L[4]], ["2. **合わない * で止まった命令: 1 回**（N-123）", "3. **門が止めた回数: 2 回**（N-124）"]);
  assert.match(L[6], /file: 0 個$/u);
  assert.match(two.out, /\| 束 \| 3 \| 3 \|/u);
  //   The same day run again replaces its row / 同じ日をもう 1 度回しても、行は増えない
  await day("2026-12-23");
  const rows = readFileSync(join(keep, "history.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { until: string; open: number });
  assert.deepEqual([asked.length, rows.map((x) => [x.until, x.open])], [2, [["2026-12-22", 1], ["2026-12-23", 1]]]);
  //   An earlier day is refused: it would drop the later day and its answers / 前の日は断る。後の日の数と答えが消えるため
  const kept = ["history.jsonl", "answers.json"].map((x) => readFileSync(join(keep, x), "utf-8")), back = await day("2026-12-22");
  assert.deepEqual([back.rc, back.out], [2, ""]); assert.match(back.err, /2026-12-22 より後の日の数が在る/u);
  assert.deepEqual(["history.jsonl", "answers.json"].map((x) => readFileSync(join(keep, x), "utf-8")), kept);
});

test("failure_weekly: 前の答えは、名簿から消えた記号と、名簿が変わった後の「当たる所が無い」だけを聞き直す", async () => {
  const xs = [1, 2, 3, 4].map((n) => item(n)), keep = mkdtempSync(join(tmpdir(), "failure-")), d = box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた"])] });
  await run(["--daily", keep, "--until", "2026-12-21", "--projects", d, "--guard", gateLog(d, FROM + H), "--places", keep], async (p) => reply(p.includes("# 名（") ? "束\t1\t無し" : "1\tNEW\t思い込み"));
  const [[key, row]] = Object.entries(JSON.parse(readFileSync(join(keep, "answers.json"), "utf-8")) as Record<string, { roster: string }>), one = collect(d, FROM, FROM + WEEK).items;
  assert.deepEqual([...stillGood(one, { [key]: row } as never, known())], [[1, { code: "NEW", name: "思い込み" }]]);
  assert.equal(stillGood(one, { [key]: row } as never, K).size, 0);
  const put = (code: string) => stillGood(one, { [key]: { code, name: "" } }, K).size;
  assert.deepEqual([put("T-1"), put("N-1"), put("NOT"), put("N-2"), put("UNK"), stillGood(xs, {}, K).size], [1, 1, 1, 0, 0, 0]);
});

test("failure_weekly: 合わない * の止まりは、行の頭に在るシェルの言葉だけを、呼び出しごとに 1 回、係の会話も含めて数える", () => {
  const d = box({ p: [tool(FROM + H, "t1", "先の出力\n(eval):3: no matches found: a*\n(eval):4: no matches found: b*"), tool(FROM + H, "t2", "zsh: no matches found: c*"), tool(FROM + H, "t3", "控えに「no matches found: d*」と書いた"),
    tool(FROM - H, "t4", "(eval):1: no matches found: e*"), tool(FROM + WEEK, "t5", "(eval):1: no matches found: f*")], q: [tool(FROM + H, "t1", "(eval):3: no matches found: a*")] });
  mkdirSync(join(d, "p", "s", "subagents"), { recursive: true });
  writeFileSync(join(d, "p", "s", "subagents", "a.jsonl"), tool(FROM + H, "t6", "(eval):1: no matches found: g*") + "\n");
  assert.equal(unmatched(d, FROM, FROM + WEEK), 3);
});

test("failure_weekly: 字のままの * と ? を名に持つ file を数え、2 個を超えたら知らせると書く", async () => {
  const w = mkdtempSync(join(tmpdir(), "failure-")), now = Date.now();
  for (const p of ["a", "node_modules"]) mkdirSync(join(w, p));
  for (const f of ["x*.log", "a/y?.ts", "a/z.ts", "node_modules/n*.js"]) writeFileSync(join(w, f), "");
  assert.deepEqual(literalNames([w, join(w, "none")], now - H, now + H).sort(), [join(w, "a", "y?.ts"), join(w, "x*.log")]);
  assert.deepEqual(literalNames([w], now + H, now + 2 * H), []);
  const until = dayOf(now), d = box({ p: [sum(Date.parse(`${until}T00:00:00+09:00`) - H, "u1", ["配列の file を辞書として読んで落ちた"])] }), guard = gateLog(d, Date.parse(`${until}T00:00:00+09:00`) - H);
  const list = () => run(["--daily", join(d, "keep"), "--projects", d, "--guard", guard, "--places", w], async (p) => reply(p.includes("# 名（") ? "束\t1\t無し" : "1\tNEW\t思い込み"));
  const two = await list(); assert.match(two.out, /file: 2 個（/u, two.err);
  writeFileSync(join(w, "a", "w*"), "");
  assert.match((await list()).out, /file: 3 個。\*\*2 個を超えたので idp に知らせる\*\*/u);
});

test("failure_weekly: 週 1 に戻してよいのは、01-03 から後で、続いた 3 日の上位 5 つが同じで、数の動きが 20% までのときだけ", () => {
  const p = (until: string, open: number, top = "a b c d e") => ({ until, open, top: top.split(" ") });
  const ok = [p("2027-01-01", 40), p("2027-01-02", 48, "e d c b a"), p("2027-01-03", 39)];
  assert.deepEqual(notSteady(ok), []);
  assert.deepEqual(notSteady([p("2026-12-20", 9, "z"), ...ok]), []);
  assert.match(notSteady([p("2026-12-31", 40), ...ok.slice(0, 2)]).join(), /^2027-01-03 より前$/u);
  assert.match(notSteady(ok.slice(1)).join(), /続けて 3 日分/u);
  assert.match(notSteady([p("2026-12-31", 40), ...ok.slice(1)]).join(), /続けて 3 日分/u);
  assert.match(notSteady([ok[0], ok[1], p("2027-01-03", 48, "a b c d f")]).join(), /顔ぶれが変わった/u);
  assert.match(notSteady([ok[0], ok[1], p("2027-01-03", 38)]).join(), /20% を超えて/u);
});

test("failure_weekly: 毎日の旗と週の旗は混ぜない。答えの置き場は git の木の中に置かず、門の記録が読めなければ一覧を出さない", async () => {
  const d = box({ p: [sum(FROM + H, "u1", ["配列の file を辞書として読んで落ちた"])] }), keep = join(d, "keep"), none: Ask = async () => ({ text: "", weight: 0, err: "上限" }), at = ["--until", "2026-12-21", "--projects", d], log = gateLog(d, FROM + H), old = gateLog(mkdtempSync(join(tmpdir(), "failure-")), FROM - 30 * 24 * H);
  for (const [argv, rc, err] of [[["--daily", keep, "--week", "2026-12-14"], 2, /--daily なしで使う/u], [["--until", "2026-12-21"], 2, /--daily なしで使う/u], [["--daily", keep, "--until", "きのう"], 2, /YYYY-MM-DD/u],
    [["--daily", "", ...at], 2, /--daily なしで使う/u], [["--daily", keep, ...at, "--guard", old, "--places", d], 2, /行が 1 つも無い/u], [["--daily", keep, ...at, "--guard", log, "--places", join(d, "none")], 2, /場所が 1 つも無い/u],
    [["--daily", new URL("./x", import.meta.url).pathname], 2, /--daily の置き場が git の木の中/u], [["--daily", keep, ...at, "--guard", join(d, "none")], 2, /数えられない/u]] as [string[], number, RegExp][]) {
    const r = await run(argv, none);
    assert.deepEqual([r.rc, r.out], [rc, ""], r.err); assert.match(r.err, err);
  }
  assert.ok(!existsSync(join(keep, "history.jsonl")));
});

/** A written list with groups of the given lines / 渡した行の束を持つ、書いてある一覧 */
const written = (...groups: { name: string; items: ReturnType<typeof item>[]; times: number }[]): string => {
  const p = join(mkdtempSync(join(tmpdir(), "failure-")), "list.json");
  writeFileSync(p, JSON.stringify({ week: "2026-12-14", groups }));
  return p;
};
test("failure_weekly: 2 人目の読みは、2 回以上の束から 10 例までを等間隔に取り、聞いた番号と在る記号だけを 1 度だけ受け取り、回を道具が数える", () => {
  const g = sample([{ name: "甲", times: 2, places: null, items: Array.from({ length: 30 }, (_, i) => item(i + 1, i < 15 ? "2026-12-14" : "2026-12-15")) }, { name: "乙", times: 1, places: null, items: [item(99)] }]);
  assert.deepEqual(g.map((x) => [x.name, x.items.map((y) => y.n)]), [["甲", [1, 4, 7, 10, 13, 16, 19, 22, 25, 28]]]);
  const r = readSecond("FIT\tT-1\t1,4\nFIT\tX-9\t7\nFIT\tN-2\t7\nNEW\t新しい形\t4,10,16,99\nNEW\t\t13\nNEW\tN-1\t25\nNOT\t-\t19\nNEW\t新しい形\t22", g, K);
  assert.deepEqual([r.fits.map((x) => [x.code, x.items.map((y) => y.n), x.times]), r.fresh.map((x) => [x.name, x.items.map((y) => y.n), x.times]), r.not.map((x) => x.n), r.unread.map((x) => x.n)],
    [[["T-1", [1, 4], 1]], [["新しい形", [10, 16, 22], 2]], [19], [7, 13, 25, 28]]);
});

test("failure_weekly: 2 人目の読みは、4 回以上在る新しい形だけを足す案に出し、少ない物は別に並べ、名簿を変えない", async () => {
  const xs = [14, 15, 16, 17].map((d, i) => item(i + 1, `2026-12-${d}`)), roster = new URL("../data/candidates.json", import.meta.url), before = readFileSync(roster, "utf-8");
  const r = await run(["--second", written({ name: "甲", items: [...xs, item(5), item(6, "2026-12-15"), item(7, "2026-12-16"), item(8)], times: 4 })], async () => reply("NEW\t足す形\t1,2,3,4\nNEW\t足さない形\t5,6,7\nNOT\t-\t8"));
  assert.equal(r.rc, 0, r.err);
  const [add, wait] = r.out.split("## まだ足さない形: 1 個");
  assert.match(add, /\*\*候補に足す案: 1 個\*\*/u); assert.match(add, /\| 足す形 \| 4 \| 4 \|/u); assert.ok(!add.includes("足さない形"));
  assert.match(add, /^失敗でないと答えた例の番号: 8$/mu); assert.ok(!r.out.includes("答えが無かった例の番号"));
  assert.match(wait, /\| 足さない形 \| 3 \| 3 \|/u);
  assert.equal(readFileSync(roster, "utf-8"), before);
});

test("failure_weekly: 2 人目の読みは、一覧が読めない・答えが 1 割より多く足りない・ほかの旗と混ざるとき、出さずに 0 以外で終わる。束が 0 なら聞かない", async () => {
  const ten = Array.from({ length: 10 }, (_, i) => item(i + 1, i ? "2026-12-15" : "2026-12-14")), list = written({ name: "甲", items: ten, times: 2 }), bad = written(); writeFileSync(bad, "{}");
  const noTimes = written(); writeFileSync(noTimes, JSON.stringify({ week: "2026-12-14", groups: [{ name: "甲", items: ten }] }));
  const say = (n: number): Ask => async () => reply(`NEW\t形\t${ten.slice(0, n).map((x) => x.n).join(",")}`), never: Ask = async () => { throw new Error("聞いた"); };
  for (const [argv, ask, rc, err] of [[["--second", list], say(9), 0, /^$/u], [["--second", list], say(8), 1, /10 例のうち 2 例に無い/u], [["--second", list], async () => ({ text: "", weight: 0, err: "上限" }), 1, /上限/u],
    [["--second", bad], never, 2, /一覧の形でない/u], [["--second", noTimes], never, 2, /束に times/u], [["--second", `${list}x`], never, 2, /読めない/u], [["--second", list, "--week", "2026-12-14"], never, 2, /--model だけ/u],
    [["--second", written({ name: "乙", items: [item(1)], times: 1 })], never, 0, /^$/u]] as [string[], Ask, number, RegExp][]) {
    const r = await run(argv, ask);
    assert.equal(r.rc, rc, r.err); assert.match(r.err, err); assert.equal(r.out === "", rc !== 0);
  }
});
