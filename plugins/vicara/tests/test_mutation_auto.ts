//   **Mutation targets made by fixed breakage patterns** (2026-11-18, Exit Zero 4): mutation_auto.mts and its place in the idle check
//   **決まった壊し方で作る変異の的**（2026-11-18、Exit Zero 4）: mutation_auto.mts と、空いている時の点検へのつなぎ
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AutoTarget } from "../scripts/mutation_auto.mts";

//   Isolate before the import: C.STATE is fixed when the module loads, and the slot folder is read when a ticket is taken. Without it
//   main read the real ~/.local/state/ratchet-idle (maynae's tree), ran a fake maynae batch and wrote tickets to the real slots
//   (2026-12-15, review) / 読み込みの前に隔離する（C.STATE は読み込みの時に決まり、slot の置き場は札を取る時に読む）。無いと、本物の
//   ~/.local/state/ratchet-idle（maynae の木）を読み、偽の maynae の束を回し、本物の slots に札を書いた
const ROOT = mkdtempSync(join(tmpdir(), "ratchet-auto-ts-"));
process.env.MAYNAE_IDLE_STATE = join(ROOT, "idle");
process.env.MAYNAE_STATE_DIR = join(ROOT, "state");
process.env.MAYNAE_IDLE_PROJECTS = join(ROOT, "projects");
process.env.MAYNAE_SLOT_DIR = join(ROOT, "slots");
process.env.HANDOFF_DIR = join(ROOT, "handoff");
delete process.env.HANDOFF_ROSTER;
const A = await import("../scripts/mutation_auto.mts");
const mi = await import("../scripts/mutation_idle.mts");

const SRC = [
  "// if (a) {",
  "/** block",
  " *  return true;",
  " */",
  "export function f(a: number, b: number): boolean {",
  "  if (a < b) {",
  "    deny(\"x\");",
  "  }",
  "  return true;",
  "}",
  "function g(): boolean {",
  "  return false;",
  "}",
  "  dup();",
  "  dup();",
  "  // a < b",
].join("\n");

test("自動の的: **4 つの壊し方を 1 行ずつ作り、註と 2 回以上出る行は外す**", () => {
  const got = A.mutantsOf(SRC).map((m) => `${m.line} ${m.kind} ${m.replace.trim()}`);
  assert.deepEqual(got, [
    "6 if_false if (false) {",
    "6 cmp_flip if (a >= b) {",
    "7 deny_drop void 0;",
    "9 ret_flip return false;",
    "12 ret_flip return true;",
  ]);
});

test("自動の的: **比べる向きは 4 つとも逆にする**（< と >= ・ > と <=）", () => {
  const flip = (l: string) => A.mutantsOf(l).find((m) => m.kind === "cmp_flip")?.replace;
  assert.deepEqual(["x < y;", "x > y;", "x <= y;", "x >= y;"].map(flip), ["x >= y;", "x <= y;", "x > y;", "x < y;"]);
});

/** A tree with gate a-guard (own test) and gate b-guard (no own test) / 専用の試験を持つ門と持たない門の木 */
function tree(testBody: string): string {
  const d = mkdtempSync(join(tmpdir(), "auto-"));
  mkdirSync(join(d, "plugins/vicara/hooks"), { recursive: true });
  mkdirSync(join(d, "plugins/vicara/tests"), { recursive: true });
  writeFileSync(join(d, "plugins/vicara/hooks/a-guard.mts"),
    "export function big(n: number): boolean {\n  if (n > 10) {\n    return true;\n  }\n  return false;\n}\nexport const unused = 1 < 2;\n");
  writeFileSync(join(d, "plugins/vicara/hooks/b-guard.mts"), "export function z(): boolean {\n  return true;\n}\n");
  writeFileSync(join(d, "plugins/vicara/tests/test_gate_a.ts"), testBody);
  return d;
}
const GOOD = "import { test } from \"node:test\";\nimport assert from \"node:assert/strict\";\nimport { big } from \"../hooks/a-guard.mts\";\n"
  + "test(\"t\", () => { assert.equal(big(11), true); assert.equal(big(3), false); });\n";

test("自動の的: **専用の試験の file を持つ門だけから作り、鍵は同じ中身なら同じ**", () => {
  const d = tree(GOOD);
  const ts = A.generate(d);
  assert.ok(ts.length > 0 && ts.every((t) => t.file === "plugins/vicara/hooks/a-guard.mts" && t.test === "plugins/vicara/tests/test_gate_a.ts"),
    JSON.stringify(ts.map((t) => t.file)));
  assert.deepEqual(A.generate(d).map((t) => t.key), ts.map((t) => t.key));
});

test("自動の的: **当てると、試験が見ている行は赤、見ていない行は赤くならない。当てた後は file を元に戻す**", () => {
  const d = tree(GOOD);
  const ts = A.generate(d);
  const before = readFileSync(join(d, "plugins/vicara/hooks/a-guard.mts"), "utf-8");
  const res = A.runAuto(d, ts, 60);
  const by = (pred: (t: AutoTarget) => boolean) => ts.filter(pred).map((t) => res[t.key]);
  assert.deepEqual(by((t) => t.kind === "if_false"), ["red"]);
  assert.deepEqual(by((t) => t.find.includes("unused")), ["not_red"]);
  assert.equal(readFileSync(join(d, "plugins/vicara/hooks/a-guard.mts"), "utf-8"), before);
});

test("自動の的: **変える前から赤い試験の file と、行がずれた的は判定できない**", () => {
  const d = tree(GOOD.replace("big(3), false", "big(3), true"));
  const ts = A.generate(d);
  const calls: string[] = [];
  const res = A.runAuto(d, ts, 60, (_t, f) => { calls.push(f); return "red"; });
  assert.ok(Object.values(res).every((v) => v === "unjudged") && calls.length === 1, `${JSON.stringify(res)} 呼んだ回数 ${calls.length}`);
  const moved = { ...ts[0], line: ts[0].line + 1 };
  assert.deepEqual(A.runAuto(d, [moved], 60, () => "green"), { [moved.key]: "unjudged" });
});

test("自動の的: **当てたことの無い的が先、次に古い順。もう作られない的は台帳から消す**", () => {
  const t = (key: string) => ({ key, file: "f", line: 1, kind: "ret_flip" as const, find: "x", replace: "y", test: "t" });
  assert.deepEqual(A.pickAuto([t("c"), t("b"), t("a")], { targets: { a: { at: 5 }, b: { at: 1 } } }, 2).map((x) => x.key), ["c", "b"]);
  const led = A.recordAuto({ targets: { gone: { at: 1 } } }, [t("a")], [t("a")], { a: "not_red" }, "h", 9);
  assert.deepEqual(Object.keys(led.targets as object), ["a"]);
  assert.ok(A.statusLines([t("a")], led).some((l) => l.includes("f:1 ret_flip")), "赤くならなかった的を一覧に出す");
});

//   ---- the idle check / 空いている時の点検 ----
async function runMain(argv: string[], over: Record<string, unknown>): Promise<string> {
  let out = "";
  const keep: Record<string, unknown> = {};
  const base: Record<string, unknown> = {
    idle_reasons: () => [], take_lock: () => ({ close() {} }), load_ledger: () => ({}), mark_read: () => [], save_ledger: () => {},
    sweep: () => 0, prepare_tree: () => "h".repeat(40), all_keys: async () => ["k1"], sliced_new_due: () => [],
    run_batch: async (keys: string[]) => [Object.fromEntries(keys.map((k) => [k, "red"])), {}], record: (led: unknown) => led,
    pick: () => ["k1"], pick_full: () => [], equivalent_keys: async () => new Set<string>(), notify: () => [],
    defer: { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => new Set<string>(),
      settle: (_t: string, d: unknown) => [d, 0, 0] },
    loadavg: () => 0, write: (s: string) => { out += s; }, model_review: () => [],
    //   no other repo and a ticket that touches nothing: vicara's own batches only / ほかの repo は無し、札はどこにも書かない
    others: () => [], other_groups: () => [], try_slot: () => ({ release: () => {}, file: join(ROOT, "slots", "ticket") }),
  };
  const all = { ...base, ...over };
  const M = mi.M as unknown as Record<string, unknown>;
  for (const k of Object.keys(all)) { keep[k] = M[k]; M[k] = all[k]; }
  try { await mi.main(argv); } finally { for (const k of Object.keys(keep)) M[k] = keep[k]; }
  return out;
}
function fakeAuto(log: string[][]): Record<string, unknown> {
  const t = { key: "z", file: "f", line: 1, kind: "ret_flip", find: "x", replace: "y", test: "t" };
  return { generate: () => [t], pickAuto: (ts: unknown[], _l: unknown, n: number) => ts.slice(0, n), loadLedger: () => ({}),
    runAuto: (_tree: string, ts: { key: string }[]) => { log.push(ts.map((x) => x.key)); return { z: "not_red" }; },
    recordAuto: (l: unknown) => l, saveLedger: () => { log.push(["saved"]); }, statusLines: () => [] };
}

test("空いている時の点検: **決まった壊し方の的を 1 回の起動で 1 度だけ当て、台帳に書く**（赤くならなくても止めない）", async () => {
  const log: string[][] = [];
  const out = await runMain(["--max-batches", "3"], { auto: fakeAuto(log) });
  assert.deepEqual(log, [["z"], ["saved"]], out.slice(-300));
  assert.ok(out.includes("赤くならなかった 1 本"), out.slice(-300));
});

test("空いている時の点検: **--force・--deferred・持ち越しのある間・当てる前に空いていなくなったときは、決まった壊し方の的を当てない**", async () => {
  for (const [argv, due, busy] of [[["--force"], [], false], [["--force", "--deferred", "--max-batches", "2"], ["k1"], false], [["--max-batches", "2"], ["k1"], false], [["--max-batches", "2"], [], true]] as const) {
    const log: string[][] = [];
    //   Busy only once the fixed-pattern targets are made, so the check right before them is the one that stops (counting calls went
    //   vacuous when the idle check's batch order changed, 2026-12-15) / 決まった壊し方の的を作った後にだけ忙しくする。その直前の確かめで
    //   止まることを見る（呼ぶ回数で決めると、点検の束の順が変わったとき空振りになった。2026-12-15）
    let made = false;
    let n = 0;
    const auto = fakeAuto(log);
    const gen = auto.generate as () => unknown[];
    auto.generate = () => { made = true; return gen(); };
    await runMain(argv as unknown as string[], { auto, idle_reasons: () => (busy && made ? (n++, ["止める"]) : []),
      defer: { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => new Set(due), settle: (_t: string, d: unknown) => [d, 0, 0] } });
    assert.ok(log.length === 0 && (!busy || n >= 1), `${argv.join(" ")} 持ち越し=${due.length} 忙しい=${busy} 作った後に見た回数=${n} 当てた=${JSON.stringify(log)}`);
  }
});

test("自動の的: **当てる前に毎回、空いているかを見て、空いていなければ残りを当てない**（止まらない的で CPU を使い続けない）", () => {
  const d = tree(GOOD);
  const ts = A.generate(d);
  let n = 0;
  const res = A.runAuto(d, ts, 60, () => "red", () => ++n <= 1);
  assert.equal(Object.keys(res).length, 1, JSON.stringify(res));
});

test("自動の的: **走らせ役が例外を投げても、壊した file を元に戻す**", () => {
  const d = tree(GOOD);
  const ts = A.generate(d);
  const p = join(d, "plugins/vicara/hooks/a-guard.mts");
  const before = readFileSync(p, "utf-8");
  let k = 0;
  assert.throws(() => A.runAuto(d, ts, 60, () => { if (++k === 2) throw new Error("boom"); return "green"; }));
  assert.equal(readFileSync(p, "utf-8"), before);
});

test("自動の的: **文字列の型板（`…`）の行の比べは逆にしない**（shell の < や > を比べと読まない）", () => {
  assert.deepEqual(A.mutantsOf("  const c = `wc -l < \"$T\"`;").filter((m) => m.kind === "cmp_flip"), []);
});

test("空いている時の点検: **束の間に届いた持ち越しがあれば、決まった壊し方の的を当てない**（全員で採点と同じく数え直す）", async () => {
  const log: string[][] = [];
  let calls = 0;
  await runMain(["--max-batches", "1"], { auto: fakeAuto(log),
    defer: { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => new Set(++calls >= 2 ? ["k1"] : []),
      settle: (_t: string, d: unknown) => [d, 0, 0] } });
  assert.ok(calls >= 2 && log.length === 0, `数えた回数=${calls} 当てた=${JSON.stringify(log)}`);
});
