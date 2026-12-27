// The roster of boxes (data/boxes.json) and what holds it against the repository (scripts/boxes.mts), 2026-12-26.
// 箱の名簿（data/boxes.json）と、名簿を repo と突き合わせる道具（scripts/boxes.mts）の試験。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as TD from "../scripts/topology_data.mts";
import { ciSteps, ciWrong, compare, count, found, keyOf, misstated, withoutTarget, type Box, type CiRule } from "../scripts/boxes.mts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ROWS = TD.load("box") as unknown as Record<string, Box>;
const TMP = mkdtempSync(join(tmpdir(), "boxes-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));

const put = (root: string, path: string, body: string): void => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), body); };
const DISPATCH = { command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/dispatch.mts"' };
/** A small repository with one box of each kind, and maynae's copies / 種類ごとに 1 つずつ箱と、maynae の写しを持つ小さな repo */
function repo(name: string): string {
  const root = join(TMP, name), P = "plugins/vicara";
  put(root, `${P}/skills/own/SKILL.md`, "x");
  put(root, `${P}/vendor/maynae/skills/theirs/SKILL.md`, "x");
  put(root, `${P}/agents/mine.md`, "x");
  put(root, `${P}/agents/shared.md`, "x");
  put(root, `${P}/vendor/maynae/agents/shared.md`, "x");
  put(root, `${P}/hooks/registry.json`, JSON.stringify({ PreToolUse: [{ matcher: "Bash", script: "a.mts" }, { matcher: "Edit", script: "a.mts" }],
    Stop: [{ script: "a.mts" }, { script: "../vendor/maynae/hooks/b.mts" }] }));
  put(root, `${P}/hooks/hooks.json`, JSON.stringify({ hooks: { PreToolUse: [{ hooks: [DISPATCH] }] } }));
  put(root, ".vicara/policies.json", JSON.stringify({ policies: [{ id: "P01" }] }));
  return root;
}
const KEYS = [
  "作法 vicara plugins/vicara/skills/own/SKILL.md 仕事の前",
  "作法 maynae packages/manners/skills/theirs/SKILL.md 仕事の前",
  "体 maynae packages/bodies/agents/shared.md 起動のとき",
  "体 vicara plugins/vicara/agents/mine.md 起動のとき",
  "門 vicara plugins/vicara/hooks/a.mts PreToolUse",
  "門 vicara plugins/vicara/hooks/a.mts Stop",
  "門 maynae packages/core/hooks/b.mts Stop",
  "方針 vicara .vicara/policies.json#P01 選ぶ前",
];
/** Rows that fit the boxes found / 在る箱にちょうど合う行 */
const rowsFor = (root: string): Record<string, Box> => Object.fromEntries(found(root).map((p, i) => [`B${i + 1}`, { ...p, how: "止める",
  families: ["無し"], pattern: ["無し"], target: "まだ", runs: "−", line: "−", state: "有効" }]));

test("箱の名簿: repo に在る作法・門・体・方針のどれにも、名簿の行がちょうど 1 つ在る", () => {
  const places = found(ROOT);
  assert.deepEqual(compare(places, ROWS), { missing: [], gone: [], twice: [] });
  for (const kind of ["作法", "門", "体", "方針"]) assert.ok(places.some((p) => p.kind === kind), `${kind} が 1 つも拾えていない`);
});

test("箱の名簿: 拾うのは作法・体・方針の 1 つずつと、門の台本 × 時点。maynae の写しは 1 回だけ数え、元の file が無ければ落ちる", () => {
  const root = repo("found");
  assert.deepEqual(found(root).map(keyOf).sort(), [...KEYS].sort());
  rmSync(join(root, ".vicara/policies.json"));
  assert.throws(() => found(root), /policies\.json/);
  assert.throws(() => found(join(TMP, "nowhere")), /no plugins/);
});

test("箱の名簿: 作法・体・門・門の時点・方針・hooks.json に直につないだ門の、どれを 1 つ足しても、もれに出る", () => {
  const P = "plugins/vicara";
  const registry = (rows: object): string => JSON.stringify(rows);
  const cases: [string, string, string, string][] = [
    ["event", `${P}/hooks/registry.json`, registry({ PreToolUse: [{ script: "a.mts" }], PostToolUse: [{ script: "a.mts" }],
      Stop: [{ script: "a.mts" }, { script: "../vendor/maynae/hooks/b.mts" }] }), "門 vicara plugins/vicara/hooks/a.mts PostToolUse"],
    ["skill", `${P}/skills/new/SKILL.md`, "x", "作法 vicara plugins/vicara/skills/new/SKILL.md 仕事の前"],
    ["their-skill", `${P}/vendor/maynae/skills/new/SKILL.md`, "x", "作法 maynae packages/manners/skills/new/SKILL.md 仕事の前"],
    ["agent", `${P}/agents/new.md`, "x", "体 vicara plugins/vicara/agents/new.md 起動のとき"],
    ["plugin", "plugins/other/agents/new.md", "x", "体 vicara plugins/other/agents/new.md 起動のとき"],
    ["direct", `${P}/hooks/hooks.json`, JSON.stringify({ hooks: { Stop: [{ hooks: [DISPATCH, { command: "node x.mts" }] }] } }), "門 vicara node x.mts Stop"],
    ["policy", ".vicara/policies.json", JSON.stringify({ policies: [{ id: "P01" }, { id: "P02" }] }), "方針 vicara .vicara/policies.json#P02 選ぶ前"],
  ];
  for (const [name, path, body, key] of cases) {
    const root = repo(`add-${name}`), rows = rowsFor(root);
    assert.deepEqual(compare(found(root), rows), { missing: [], gone: [], twice: [] }, name);
    put(root, path, body);
    assert.deepEqual(compare(found(root), rows), { missing: [key], gone: [], twice: [] }, name);
  }
});

test("箱の名簿: repo から消えた箱の行と、同じ箱の 2 つ目の行が出る。引退の行は出ず、引退と書いた箱がまだ在ればもれに出る", () => {
  const root = repo("gone"), rows = rowsFor(root);
  const [id] = Object.entries(rows).find(([, b]) => b.where.endsWith("own/SKILL.md"))!;
  const twice = { ...rows, B99: { ...rows[id] } };
  assert.deepEqual(compare(found(root), twice), { missing: [], gone: [], twice: [`B99 ${KEYS[0]}`] });
  const retired = { ...rows, [id]: { ...rows[id], state: "引退" } };
  assert.deepEqual(compare(found(root), retired), { missing: [KEYS[0]], gone: [], twice: [] });
  rmSync(join(root, "plugins/vicara/skills/own"), { recursive: true });
  assert.deepEqual(compare(found(root), rows), { missing: [], gone: [`${id} ${KEYS[0]}`], twice: [] });
  assert.deepEqual(compare(found(root), retired), { missing: [], gone: [], twice: [] });
});

test("箱の名簿: 種類・効き方・状態は決めた語、族と手筋は表に在る番号だけ。外れた欄が 1 つずつ出る", () => {
  const fams = Object.keys(TD.load("family")), pats = Object.keys(TD.load("pattern"));
  assert.deepEqual(misstated(ROWS, fams, pats), []);
  const ok = ROWS.B1;
  const bad: [Partial<Box>, string][] = [
    [{ kind: "道具" }, "B1 kind: 道具"], [{ how: "たぶん止める" }, "B1 how: たぶん止める"], [{ state: "休み" }, "B1 state: 休み"],
    [{ families: ["T-99"] }, "B1 families: T-99"], [{ pattern: ["P999"] }, "B1 pattern: P999"],
    [{ families: ["無し", "T-1"] }, "B1: 無し beside a number / 無し と番号が並んでいる"],
    [{ pattern: ["無し", "P1"] }, "B1: 無し beside a number / 無し と番号が並んでいる"],
  ];
  for (const [change, want] of bad) assert.deepEqual(misstated({ B1: { ...ok, ...change } }, fams, pats), [want]);
});

test("箱の名簿: 的が在ると書いた行の、書いた所に的が無ければ出る（門は的の台帳、作法と体は行を抜く場面の file）", () => {
  assert.deepEqual(withoutTarget(ROWS, ROOT), []);
  const root = repo("target"), rows = rowsFor(root);
  put(root, "plugins/vicara/tests/mutations.json", JSON.stringify([{ file: "hooks/other.mts" }]));
  put(root, "plugins/vicara/behavior/own.mts", "export const TIES = [];");
  const at = (end: string, target: string): Record<string, Box> => {
    const [id, b] = Object.entries(rows).find(([, r]) => r.where.endsWith(end))!;
    return { [id]: { ...b, target } };
  };
  const say = (r: Record<string, Box>): string[] => Object.entries(r).map(([id, b]) => `${id} ${b.target}`);
  const gate = at("hooks/a.mts", "plugins/vicara/tests/mutations.json"), manner = at("own/SKILL.md", "plugins/vicara/behavior/own.mts（約束の行を抜く版）");
  const absent = at("mine.md", "plugins/vicara/behavior/mine.mts");
  for (const r of [gate, manner, absent]) assert.deepEqual(withoutTarget(r, root), say(r));
  assert.deepEqual(withoutTarget(at("hooks/a.mts", "まだ"), root), []);
  assert.deepEqual(withoutTarget(at("hooks/b.mts", ".vicara/ledger/mutations.json（maynae の台帳）"), root), []);
  put(root, "plugins/vicara/tests/mutations.json", JSON.stringify([{ file: "hooks/a.mts" }]));
  put(root, "plugins/vicara/behavior/own.mts", 'export const TIES = [{ cut: ["x"] }];');
  for (const r of [gate, manner]) assert.deepEqual(withoutTarget(r, root), []);
  //   the target is there, but the row names another place / 的は在るが、行が別の所を指す
  const elsewhere = at("hooks/a.mts", "plugins/vicara/tests/other.json");
  assert.deepEqual(withoutTarget(elsewhere, root), say(elsewhere));
});

test("箱の名簿: 数えるのは種類ごとの生きている行と、「まだ」で始まる欄。引退の行は数えない", () => {
  const b = { ...ROWS.B1, target: "x", runs: "x", line: "x", state: "有効" };
  const n = count({ B1: b, B2: { ...b, target: "まだ" }, B3: { ...b, runs: "まだ（12 月に決める）", line: "まだ" }, B4: { ...b, target: "まだ", state: "引退" }, B5: { ...b, kind: "方針" } });
  assert.deepEqual(n["作法"], { rows: 3, target: 1, runs: 1, line: 1 });
  assert.deepEqual(n["方針"], { rows: 1, target: 0, runs: 0, line: 0 });
  assert.deepEqual(n["門"], { rows: 0, target: 0, runs: 0, line: 0 });
});

test("箱の名簿: 入口の check は、合えば終了値 0、もれ・消えた箱・決めていない語・的の無い行のどれか 1 つで終了値 1。知らない命令は 2", () => {
  const root = repo("cli"), P = "plugins/vicara";
  for (const f of ["scripts/boxes.mts"]) { mkdirSync(join(root, P, "scripts"), { recursive: true }); cpSync(join(ROOT, P, f), join(root, P, f)); }
  put(root, `${P}/tests/mutations.json`, "[]");
  put(root, `${P}/data/families.json`, JSON.stringify({ _why: [], "T-1": {} }));
  put(root, `${P}/data/patterns.json`, "{}");
  const run = (rows: Record<string, unknown>, command = "check"): [number | null, string] => {
    put(root, `${P}/data/boxes.json`, JSON.stringify({ _why: [], ...rows }));
    const r = spawnSync(process.execPath, [join(root, P, "scripts/boxes.mts"), command], { encoding: "utf-8", env: { ...process.env, MAYNAE_STATE_DIR: join(TMP, "state") } });
    return [r.status, r.stdout + r.stderr];
  };
  const rows = rowsFor(root), { B1, ...rest } = rows;
  assert.deepEqual(run(rows), [0, "8 boxes found, 8 rows / 在る箱 8・名簿の行 8\n"]);
  const bad: [Record<string, unknown>, RegExp][] = [
    [rest, /名簿に行が無い: 作法 vicara/], [{ ...rows, B9: { ...B1, where: "gone" } }, /箱がもう無い: B9 /], [{ ...rows, B9: B1 }, /行が 2 つ在る: B9 /],
    [{ ...rows, B1: { ...B1, state: "休み" } }, /決めていない語か番号: B1 state/], [{ ...rows, B1: { ...B1, target: "none.mts" } }, /書いた所に的が無い: B1 none\.mts/],
  ];
  for (const [r, say] of bad) { const [rc, out] = run(r); assert.equal(rc, 1, out); assert.match(out, say); }
  const [rc, out] = run(rows, "count");
  assert.equal(rc, 0); assert.match(out, /^門 3 行 \/ rows — まだ: 的 target 3/m);
  assert.equal(run(rows, "chek")[0], 2);
});

const CI = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(ROOT, "plugins/vicara/data/ci_rules.json"), "utf-8")))
  .filter(([k]) => !k.startsWith("_"))) as Record<string, CiRule>;
test("CI の決まりの一覧: workflow の名前の付いた段のどれにも、行がちょうど 1 つ在り、書いた的は台帳に在る", () => {
  assert.ok(ciSteps(ROOT).length > 0, "段が 1 つも拾えていない");
  assert.deepEqual(ciWrong(ROOT, CI), []);
});

test("CI の決まりの一覧: 行の無い段・段の無い行・2 つ目の行・台帳に無い的が 1 つずつ出て、入口の check が終了値 1 になる", () => {
  const root = repo("ci"), P = "plugins/vicara", W = ".github/workflows/a.yml", AIMS = `${P}/tests/mutations.json`;
  put(root, W, "jobs:\n  t:\n    steps:\n      - uses: x\n        with:\n          name: not-a-step\n      - name: One\n        run: a\n      - name: Two \n        run: b\n");
  put(root, AIMS, JSON.stringify([{ file: W, promise: "PRM-1" }, { file: "hooks/a.mts", promise: "PRM-2" }]));
  const row = (step: string, more = {}): CiRule => ({ where: `${W}#${step}`, red: "x", target: "まだ", promise: "まだ", runs: "−", line: "−", state: "有効", ...more });
  const ok = { C1: row("One", { target: AIMS, promise: "PRM-1" }), C2: row("Two") };
  assert.deepEqual(ciSteps(root), [`${W}#One`, `${W}#Two`]);
  assert.deepEqual(ciWrong(root, ok), []);
  const bad: [Record<string, CiRule>, string][] = [
    [{ C1: ok.C1 }, `no CI row / CI の一覧に行が無い: ${W}#Two`],
    [{ ...ok, C2: row("Two", { state: "引退" }) }, `no CI row / CI の一覧に行が無い: ${W}#Two`],
    [{ ...ok, C3: row("Gone") }, `no such CI step / CI の段がもう無い: C3 ${W}#Gone`],
    [{ ...ok, C3: row("Two") }, `two CI rows / CI の行が 2 つ在る: ${W}#Two`],
    [{ ...ok, C2: row("Two", { target: AIMS, promise: "PRM-2" }) }, "no CI target there / 書いた的が台帳に無い: C2 PRM-2"],
    [{ ...ok, C2: row("Two", { target: AIMS, promise: "PRM-9" }) }, "no CI target there / 書いた的が台帳に無い: C2 PRM-9"],
  ];
  for (const [rows, want] of bad) assert.deepEqual(ciWrong(root, rows), [want]);
  mkdirSync(join(root, P, "scripts"), { recursive: true });
  cpSync(join(ROOT, P, "scripts/boxes.mts"), join(root, P, "scripts/boxes.mts"));
  for (const f of ["families.json", "patterns.json"]) put(root, `${P}/data/${f}`, "{}");
  put(root, `${P}/data/boxes.json`, JSON.stringify(rowsFor(root)));
  const run = (rows: Record<string, CiRule>): [number | null, string] => {
    put(root, `${P}/data/ci_rules.json`, JSON.stringify({ _why: [], ...rows }));
    const r = spawnSync(process.execPath, [join(root, P, "scripts/boxes.mts"), "check"], { encoding: "utf-8", env: { ...process.env, MAYNAE_STATE_DIR: join(TMP, "state") } });
    return [r.status, r.stdout + r.stderr];
  };
  assert.equal(run(ok)[0], 0, run(ok)[1]);
  const [rc, out] = run(bad[0][0]);
  assert.equal(rc, 1, out); assert.match(out, /CI の一覧に行が無い/);
});
