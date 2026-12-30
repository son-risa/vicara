// Files kept in two places are listed, with the original side and the day the two become one (policy P29; packages/core/src/copies.ts) /
// 2 か所に置く file は、どちらが正本かと、2 か所を解く日を付けて一覧に載せる（方針 P29。packages/core/src/copies.ts）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { filesOf, MIN_LINES, problems, type File, type Pair } from "../../../packages/core/src/copies.ts";
import { toolsDir } from "../scripts/req_tools.mts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DAY = "2027-01-10", f = (sha: string, lines = MIN_LINES): File => ({ sha, lines });
const here = new Map([["a", f("1")], ["b", f("1")]]), none = new Map<string, File>();
const look = (p: Partial<Pair>[], mine = here, theirs = none): string[] => problems(p as Pair[], mine, theirs, DAY);
const ab = { original: "a", copy: "b" };

test("写しの一覧: 中身が同じ file が一覧に無ければ出し、載せれば出さない（向きは問わない。短い file と、よその repo どうしは数えない）", () => {
  assert.match(look([]).join(), /not listed.*a = b/u);
  assert.deepEqual(look([{ ...ab, until: DAY }]), []);
  assert.deepEqual(look([{ original: "b", copy: "a", until: DAY }]), []);
  assert.deepEqual(look([], new Map([["a", f("1", MIN_LINES - 1)], ["b", f("1", MIN_LINES - 1)]])), []);
  assert.deepEqual(look([], none, here), []);
  assert.match(look([], new Map([["a", f("1")]]), new Map([["r:b", f("1")]])).join(), /not listed.*a = r:b/u);
});
test("写しの一覧: 期限は、その日までは通し、過ぎたら出す。在り得ない日付も出す", () => {
  assert.deepEqual(look([{ ...ab, until: "2027-01-10" }]), []);
  assert.match(look([{ ...ab, until: "2027-01-09" }]).join(), /past its day 2027-01-09/u);
  for (const until of ["later", "2027-99-99", "2027-02-30"]) assert.match(look([{ ...ab, until }]).join(), /not a date/u, until);
});
test("写しの一覧: 期限か、期限が無い理由の、どちらか片方だけが要る。理由は空では通さない", () => {
  assert.match(look([ab]).join(), /needs one of/u);
  assert.match(look([{ ...ab, until: DAY, no_end: "取り込みが続く間は 2 か所に要る" }]).join(), /needs one of/u);
  assert.match(look([{ ...ab, no_end: " " }]).join(), /needs a reason/u);
  assert.deepEqual(look([{ ...ab, no_end: "取り込みが続く間は 2 か所に要る" }]), []);
});
test("写しの一覧: 載せた対の片方が無い・中身が違う・2 度載っているときは出す", () => {
  assert.match(look([{ ...ab, until: DAY }, { original: "a", copy: "gone", until: DAY }]).join(), /no such file.*a -> gone/u);
  assert.match(look([{ ...ab, until: DAY }], new Map([["a", f("1")], ["b", f("2")]])).join(), /differ.*a -> b/u);
  assert.match(look([{ ...ab, until: DAY }, { ...ab, until: DAY }]).join(), /listed twice/u);
  assert.match(look([{ ...ab, until: DAY }, { original: "b", copy: "a", until: DAY }]).join(), /listed twice/u, "向きを逆にした 2 行では、どちらが正本か決まらない");
  assert.match(look([{ ...ab, until: DAY }, { original: "a", copy: "a", until: DAY }]).join(), /one file, not two.*a -> a/u);
});
test("写しの一覧: 正本が先に進んでいる間は、理由と追いつく日を書けば中身が違ってもよい。その日を過ぎるか、もう同じなら出す", () => {
  const two = new Map([["a", f("1")], ["b", f("2")]]), why = "写す側の取り込みを待っている間";
  const at = (apart: Pair["apart"], mine = two): string => look([{ ...ab, until: DAY, apart }], mine).join();
  assert.equal(at({ why, until: DAY }), "");
  assert.match(at({ why, until: "2027-01-09" }), /still apart after 2027-01-09/u);
  assert.match(at({ why: " ", until: DAY }), /needs a day and a reason/u);
  assert.match(at({ why, until: "soon" }), /needs a day and a reason/u);
  assert.match(at({ why, until: DAY }, here), /take apart out/u);
});
test("写しの一覧: 中身は git に登録した物で比べ（まだ登録していない書き換えは見ない）、末尾に改行の無い行も 1 行に数える", () => {
  const d = mkdtempSync(join(tmpdir(), "copies-"));
  const git = (...a: string[]): void => assert.equal(spawnSync("git", ["-C", d, ...a]).status, 0);
  try {
    const ten = Array.from({ length: 10 }, (_, i) => String(i)).join("\n");
    git("init", "-q"); writeFileSync(join(d, "x"), ten); writeFileSync(join(d, "y"), ten); writeFileSync(join(d, "new"), ten); git("add", "x", "y");
    writeFileSync(join(d, "y"), `${ten}\nbroken`);
    const got = filesOf(d, "r:");
    assert.deepEqual([...got.keys()], ["r:x", "r:y"]);
    assert.equal(got.get("r:x")?.sha, got.get("r:y")?.sha);
    assert.equal(got.get("r:x")?.lines, 10);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("写しの一覧: この repo の中と、名指した版の req-tools との間で、中身が同じ file はどれも、正本と期限の在る一覧に載っている", () => {
  const { pairs } = JSON.parse(readFileSync(join(ROOT, "plugins", "vicara", "data", "copies.json"), "utf-8")) as { pairs: Pair[] };
  const mine = filesOf(ROOT), theirs = filesOf(toolsDir(ROOT), "req-tools:");
  assert.ok(mine.size > 300 && theirs.size > 50, `読めた file が少なすぎる: ${mine.size}・${theirs.size}`);
  assert.deepEqual(problems(pairs, mine, theirs, new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" })), []);
});
