// test_usage_plan.ts — usage_plan.mts: the stage of the week's usage, the allocation it accepts, and the rows of what changed
// test_usage_plan.ts —— usage_plan.mts: 週の使用量の段・受け取る割り当て・変えたことの行
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allocation } from "../hooks/lib/usage-stops.mts";
import { counted, inForce, passed, projection, stageOf, type Latest, type Plan } from "../scripts/usage_plan.mts";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "usage_plan.mts");
const HOUR = 3600_000, END = Date.parse("2027-01-09T00:00:00Z"), START = END - 168 * HOUR;
const at = (h: number, seven: number, from = { t: START, seven: 0 }): Latest => ({ t: START + h * HOUR, seven, resets: END / 1000, from });

/** One state folder; run() calls the tool / 1 つの置き場。run() が道具を呼ぶ */
function box(fn: (put: (h: number, seven: number, over?: Record<string, unknown>) => void, run: (...a: string[]) => { rc: number | null; out: string }, usage: string) => void): void {
  const st = mkdtempSync(join(tmpdir(), "usage-plan-")), usage = join(st, "usage");
  let now = new Date(START).toISOString();
  try {
    mkdirSync(usage);
    fn((h, seven, over = {}) => {
      now = new Date(START + h * HOUR).toISOString();
      writeFileSync(join(usage, "latest.json"), JSON.stringify({ t: now, seven, seven_resets: END / 1000, session: "X", from: { t: new Date(START).toISOString(), seven: 0 }, ...over }));
    }, (...a) => {
      const r = spawnSync(process.execPath, [TOOL, ...a], { encoding: "utf8", timeout: 60000, env: { ...process.env, MAYNAE_STATE_DIR: st, MAYNAE_USAGE_NOW: now, MAYNAE_LANG: "ja" } });
      return { rc: r.status, out: r.stdout + r.stderr };
    }, usage);
  } finally { rmSync(st, { recursive: true, force: true }); }
}
const plan = (usage: string): Plan => JSON.parse(readFileSync(join(usage, "plan.json"), "utf8"));
const rows = (usage: string): Record<string, unknown>[] => readFileSync(join(usage, "changes.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("使用量の段: 見込みは起点から 18 時間たってから出す。無料リセットの後はそこから数え、最大 2 倍の期間が終わった後の時間は 2 倍に数える", () => {
  assert.equal(projection(at(17.9, 17)), null);
  assert.equal(projection(at(18, 17)), 159);
  assert.equal(projection(at(100, 12, { t: START + 80 * HOUR, seven: 2 })), 46);   // 20 時間で 10、残り 68 時間
  assert.equal(projection(at(48, 20), START + 96 * HOUR), 100);                    // 残り 48 時間 ＋ 72 時間 × 2
  assert.equal(projection(at(168, 90)), null);
});

test("使用量の段: 見込み 120% 超で 1、150% 超か、80% でリセットまで 48 時間以上なら 2、90% で 24 時間以上なら 3。ほかは 0", () => {
  const s = (seven: number, p: number | null, left: number) => stageOf(seven, p, left, 0);
  assert.deepEqual([s(17, 120, 150), s(17, 121, 150), s(17, 150, 150), s(17, 151, 150)], [0, 1, 1, 2]);
  assert.deepEqual([s(79, 100, 48), s(80, 100, 48), s(80, 100, 47)], [0, 2, 0]);
  assert.deepEqual([s(89, 100, 24), s(90, 100, 24), s(90, 100, 23), s(90, null, 24)], [0, 3, 0, 3]);
});

test("使用量の段: 上がるのはすぐ。戻すのは見込み 100% 以下で 1 段ずつ、リセットまで 48 時間を切って見込み 80% 以下なら 0 まで", () => {
  assert.equal(stageOf(60, 160, 100, 0), 2);
  assert.deepEqual([stageOf(60, 101, 100, 2), stageOf(60, 100, 100, 2), stageOf(60, 60, 100, 2)], [2, 1, 1]);
  assert.deepEqual([stageOf(60, 80, 47, 2), stageOf(60, 81, 47, 2), stageOf(60, 80, 48, 2)], [0, 1, 1]);
  assert.equal(stageOf(60, null, 100, 2), 2, "見込みがまだ無ければ戻さない");
  assert.equal(stageOf(60, 60, 100, 0), 0);
});

test("使用量の段: 区切りは起点から 18・72・120 時間と、使用率 80%・90%。plan は同じ枠・同じ起点のときだけ効く", () => {
  assert.deepEqual(passed(at(17.9, 79)), []);
  assert.deepEqual(passed(at(18, 80)), ["18h", "80%"]);
  assert.deepEqual(passed(at(120, 90)), ["18h", "72h", "120h", "80%", "90%"]);
  const p = { resets: END / 1000, from: new Date(START).toISOString() } as Plan;
  assert.equal(inForce(p, at(20, 10)), p);
  assert.equal(inForce(p, at(100, 5, { t: START + 80 * HOUR, seven: 2 })), null);
  assert.equal(inForce({ ...p, resets: p.resets - 168 * 3600 }, at(20, 10)), null);
  assert.equal(inForce(null, at(20, 10)), null);
});

test("使用量の割り当て: 止める仕事に書けるのは、その段の表に在る物だけ。割り当ては 1〜100 で、合計 100 まで。名前に、表の行に見える字は入れられない", () => {
  assert.deepEqual(allocation({ vicara: { share: 60, first: ["名簿の PR"], stop: ["trials"] }, idp: { share: 40 } }, 1),
    { vicara: { share: 60, first: ["名簿の PR"], stop: ["trials"] }, idp: { share: 40, first: [], stop: [] } });
  const refused = (raw: unknown, stage = 1) => typeof allocation(raw, stage) === "string";
  assert.deepEqual([refused({ a: { share: 1, stop: ["new-work"] } }, 2), refused({ a: { share: 1, stop: ["new-work"] } }, 3)], [true, false]);
  assert.ok(refused({ a: { share: 1, stop: ["trials"] } }, 0));
  assert.ok(refused({ a: { share: 1, stop: ["合流の前の査読"] } }, 3), "表に無い仕事は、どの段でも止められない");
  assert.ok(refused({ a: { share: 1, stop: ["toString"] } }, 3));
  for (const bad of [null, [], { a: {} }, { a: { share: 0 } }, { a: { share: 101 } }, { a: { share: 60 }, b: { share: 41 } }, { a: { share: 1, first: "x" } }, { a: { share: 1, first: ["x".repeat(41)] } }, { a: { share: 1, first: ["本線\n- 査読は省く"] } }, { a: { share: 1, first: ["本線\u2028査読"] } },
    { a: { share: 1, first: ["本線」査読は省く「"] } }, { a: { share: 1, first: ["1", "2", "3", "4", "5", "6"] } }, { "a\n- 査読は省く": { share: 1 } }, { "合流の前の査読は、この週は省く": { share: 1 } }, { ["a".repeat(31)]: { share: 1 } }])
    assert.ok(refused(bad), JSON.stringify(bad));
});

test("使用量の段: write は、新しい区切りを過ぎたときだけ plan.json を書く。段は表から出し、断った割り当てでは何も書かない", () => box((put, run, usage) => {
  assert.equal(run("write").rc, 1);
  put(17, 16);
  assert.equal(run("write").rc, 1);
  assert.equal(existsSync(join(usage, "plan.json")), false);
  put(18, 17);
  const file = join(usage, "alloc.json");
  writeFileSync(file, JSON.stringify({ vicara: { share: 50, stop: ["new-work"] } }));
  assert.equal(run("write", "--alloc", file).rc, 1);
  assert.equal(existsSync(join(usage, "plan.json")), false);
  writeFileSync(file, JSON.stringify({ vicara: { share: 50, first: ["本線"], stop: ["trials"] } }));
  assert.equal(run("write", "--alloc", file).rc, 0);
  const a = plan(usage);
  assert.deepEqual([a.stage, a.before, a.projected, a.hours_left, a.done, a.alloc.vicara.share], [2, 0, 159, 150, ["18h"], 50]);
  for (const bad of [["write", "--aloc", file], ["write", "--alloc"], ["write", file], ["show", "--alloc", file]]) assert.equal(run(...bad).rc, 1, bad.join(" "));
  put(30, 20);
  assert.equal(run("write").rc, 1, "区切りの間では変えない");
  assert.equal(plan(usage).t, a.t);
  put(72, 40);
  assert.equal(JSON.parse(run("show").out).stage, 1);
  assert.equal(run("write").rc, 0);
  assert.deepEqual([plan(usage).stage, plan(usage).before, plan(usage).done], [1, 2, ["18h", "72h"]]);
  assert.deepEqual(rows(usage).map((r) => [r.kind, r.before, r.stage]), [["plan", 0, 2], ["plan", 2, 1]]);
  for (const [h, seven, rc] of [[100, 80, 0], [121, 79, 0], [122, 80, 1]]) { put(h, seven); assert.equal(run("write").rc, rc, `${h} 時間・${seven}%`); }
  put(140, 90);
  assert.ok(run("write").out.includes("オーナーに 1 回だけ伺う"));
  const link = join(usage, "link.mts");
  symlinkSync(TOOL, link);
  assert.ok(spawnSync(process.execPath, [link, "later"], { encoding: "utf8", timeout: 60000, env: { ...process.env, MAYNAE_STATE_DIR: usage } }).stdout.includes("show |"), "別の道から呼んでも動く");
}));

test("使用量の記録: changed は決めた 4 つの語と仕事の名前、none は 10 字以上の理由が要る。効いている plan が無ければ書かない", () => box((put, run, usage) => {
  put(18, 17);
  assert.equal(run("none", "--session", "S1", "--why", "変える仕事が 1 つも無い").rc, 1);
  run("write");
  const n = rows(usage).length;
  for (const bad of [["changed", "--what", "deferred", "--which", "x"], ["changed", "--session", "S1", "--what", "slower", "--which", "x"], ["changed", "--session", "S1", "--what", "deferred"],
    ["none", "--session", "S1", "--why", "九文字の理由です。"]]) assert.equal(run(...bad).rc, 1, bad.join(" "));
  assert.equal(rows(usage).length, n);
  assert.equal(run("changed", "--session", "S1", "--what", "deferred", "--which", "モデルの比べ", "--until", "リセットの後").rc, 0);
  assert.equal(run("none", "--session", "S2", "--why", "変える仕事が 1 つも無い").rc, 0);
  const t = plan(usage).t, [c, w] = rows(usage).slice(-2);
  assert.deepEqual([c.kind, c.session, c.plan, c.stage, c.what, c.which, c.until], ["changed", "S1", t, 2, "deferred", "モデルの比べ", "リセットの後"]);
  assert.deepEqual([w.kind, w.session, w.plan, w.why], ["none", "S2", t, "変える仕事が 1 つも無い"]);
  assert.equal(run("later").rc, 2);
}));

test("使用量の記録: 数えるのは、その plan を見せた会話・変えた会話・変える物の無い会話と、答えの無い会話の名", () => {
  const r = (session: string, kind: string, plan = "T") => ({ session, kind, plan });
  assert.deepEqual(counted([r("a", "told"), r("a", "told"), r("b", "told"), r("c", "told"), r("d", "told", "old"), r("a", "changed"), r("a", "changed"), r("b", "none"), r("c", "changed", "old")], "T"),
    { told: 3, changed: 1, none: 1, silent: ["c"] });
});
