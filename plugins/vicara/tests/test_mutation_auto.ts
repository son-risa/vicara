//   **Mutation targets made by fixed breakage patterns** (2026-11-18, Exit Zero 4): mutation_auto.mts and its place in the idle check
//   **決まった壊し方で作る変異の的**（2026-11-18、Exit Zero 4）: mutation_auto.mts と、空いている時の点検へのつなぎ
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

test("自動の的の週 1 の走行: **赤くならなかった的だけを、門の名を書いたほかの試験でも当て直し、赤にした試験の名を残す**（専用の試験の赤とは分ける。壊す前に緑でない試験は飛ばす。点検は当て直さない）", () => {
  const d = tree(GOOD), T = "plugins/vicara/tests";
  writeFileSync(join(d, T, "test_a_red.ts"), "// a-guard.mts");
  writeFileSync(join(d, T, "test_b_sees.ts"), "// a-guard.mts");
  writeFileSync(join(d, T, "test_c_silent.ts"), "// another gate");
  assert.deepEqual(A.otherTests(d, "a-guard.mts").map((p) => p.slice(T.length + 1)), ["test_a_red.ts", "test_b_sees.ts"]);
  const gate = join(d, "plugins/vicara/hooks/a-guard.mts"), before = readFileSync(gate, "utf-8");
  const ts = A.generate(d), own = ts[0].test, seen = ts.find((t) => t.kind === "if_false")!;
  //   Its own test sees one breakage only; test_b_sees.ts sees one more; test_a_red.ts is red from the start /
  //   専用の試験が見る壊しは 1 つだけ。test_b_sees.ts はもう 1 つを見る。test_a_red.ts は初めから赤い
  const more = ts.find((t) => t !== seen)!;
  const calls: string[] = [];
  const run = (_t: string, f: string) => {
    calls.push(f);
    const now = readFileSync(gate, "utf-8").split("\n"), broke = (t: AutoTarget) => now[t.line - 1] === t.replace;
    return f.endsWith("test_a_red.ts") || (f === own && broke(seen)) || (f.endsWith("test_b_sees.ts") && broke(more)) ? "red" as const : "green" as const;
  };
  const res = A.runAuto(d, ts, 60, run, () => true, true);
  assert.deepEqual(ts.map((t) => res[t.key]), ts.map((t) => (t === seen ? "red" : t === more ? `red in ${T}/test_b_sees.ts` : "not_red")));
  assert.equal(calls.filter((f) => f.endsWith("test_a_red.ts")).length, 1, "初めから赤い試験は 1 度見たら当てない");
  assert.ok(!calls.some((f) => f.endsWith("test_c_silent.ts")) && readFileSync(gate, "utf-8") === before);
  const r = A.report(ts, [res]);
  assert.equal(r.rc, 0);
  assert.ok(r.lines[0].includes("ほかの試験だけが赤 1・") && r.lines.some((l) => l.includes(`:${more.line} `) && l.includes("test_b_sees.ts")), r.lines.join("\n"));
  calls.length = 0;
  A.runAuto(d, ts, 60, run);
  assert.deepEqual([...new Set(calls)], [own]);
});

test("自動の的の週 1 の走行: **壊す前から緑でなくて飛ばした試験の名を、終わり方と一緒に一覧に出す**（一覧に出すだけで、的の分けと終わりの値は変えない。同じ試験は 1 行にまとめる。点検は出さない）", () => {
  const d = tree(GOOD), T = "plugins/vicara/tests";
  for (const f of ["test_a_red.ts", "test_b_slow.ts", "test_c_ok.ts"]) writeFileSync(join(d, T, f), "// a-guard.mts");
  const ts = A.generate(d), run = (_t: string, f: string) => (f.endsWith("test_a_red.ts") ? "red" as const : f.endsWith("test_b_slow.ts") ? "timeout" as const : "green" as const);
  const res = A.runAuto(d, ts, 60, run, () => true, true);
  assert.deepEqual(Object.entries(res).filter(([k]) => !ts.some((t) => t.key === k)), [[`before ${T}/test_a_red.ts`, "red"], [`before ${T}/test_b_slow.ts`, "timeout"]]);
  //   Three parts: one file always red, one that ends in a different way in each / 3 つの分: 1 つはいつも赤、もう 1 つは終わり方が分ごとに違う
  const half = (i: number) => Object.fromEntries(A.shardOf(ts, `${i}/2`).map((t) => [t.key, res[t.key]]));
  const red = { [`before ${T}/test_a_red.ts`]: "red" as const }, slow = { [`before ${T}/test_b_slow.ts`]: "timeout" as const };
  const r = A.report(ts, [{ ...half(1), ...red }, { ...half(2), ...red, [`before ${T}/test_b_slow.ts`]: "died" as const }, slow]);
  assert.equal(r.rc, 0, r.lines.join("\n"));
  assert.deepEqual(r.lines.slice(-3).map((l) => l.trim()), [r.lines.at(-3)!, `- ${T}/test_a_red.ts（赤）`, `- ${T}/test_b_slow.ts（途中で落ちた・時間切れ）`]);
  assert.ok(r.lines.at(-3)!.includes("壊す前から緑でなく"), r.lines.join("\n"));
  assert.ok(!A.report(ts, [{ ...half(1), ...half(2) }]).lines.some((l) => l.includes("壊す前から")));
  //   A gate's own test that is not green is named by the weekly run only / 門の専用の試験が緑でないときも、名を出すのは週 1 の走行だけ
  const none = (again: boolean) => Object.keys(A.runAuto(d, ts, 60, () => "red", () => true, again)).filter((k) => k.startsWith("before "));
  assert.deepEqual([none(true), none(false)], [[`before ${ts[0].test}`], []]);
});

test("自動の的の週 1 の走行: **本物の命令も、専用の試験が見ていない行を、門の名を書いたほかの試験で当て直す**", () => {
  const d = tree(GOOD), res = join(mkdtempSync(join(tmpdir(), "auto-again-")), "1.json"), other = "plugins/vicara/tests/test_b.ts";
  writeFileSync(join(d, other), 'import assert from "node:assert/strict";\nimport { unused } from "../hooks/a-guard.mts";\nassert.equal(unused, true);\n');
  const git = (...a: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: d }).status, 0);
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "0");
  const all = A.generate(d), at = all.findIndex((t) => t.find.includes("unused"));
  assert.equal(A.cli(["--run", "--repo", d, "--shard", `${at + 1}/${all.length}`, "--out", res], 60), 0);
  assert.deepEqual(JSON.parse(readFileSync(res, "utf-8")), { [all[at].key]: `red in ${other}` });
});

test("自動の的: **当てたことの無い的が先、次に古い順。もう作られない的は台帳から消す**", () => {
  const t = (key: string) => ({ key, file: "f", line: 1, kind: "ret_flip" as const, find: "x", replace: "y", test: "t" });
  assert.deepEqual(A.pickAuto([t("c"), t("b"), t("a")], { targets: { a: { at: 5 }, b: { at: 1 } } }, 2).map((x) => x.key), ["c", "b"]);
  const led = A.recordAuto({ targets: { gone: { at: 1 } } }, [t("a")], [t("a")], { a: "not_red" }, "h", 9);
  assert.deepEqual(Object.keys(led.targets as object), ["a"]);
  assert.ok(A.statusLines([t("a")], led).some((l) => l.includes("f:1 ret_flip")), "赤くならなかった的を一覧に出す");
});

test("自動の的の週 1 の走行: **分けた分を合わせると、どの的もちょうど 1 度ずつ当たる**（順に配り、1 つの試験の的を固めない）", () => {
  const t = (key: string) => ({ key, file: "f", line: 1, kind: "ret_flip" as const, find: "x", replace: "y", test: "t" });
  const all = ["a", "b", "c", "d", "e"].map(t);
  assert.deepEqual([1, 2].map((i) => A.shardOf(all, `${i}/2`).map((x) => x.key)), [["a", "c", "e"], ["b", "d"]]);
  for (const bad of ["0/2", "3/2", "x"]) assert.throws(() => A.shardOf(all, bad), /I\/N/u);
});

test("自動の的の週 1 の走行: **赤くならない的は一覧に出すだけで、結果の無い的・2 つ在る的・判定できない的が在れば 1 で終わる**", () => {
  const t = (key: string) => ({ key, file: `f-${key}`, line: 1, kind: "ret_flip" as const, find: "x", replace: "y", test: "t" });
  const all = [t("a"), t("b")];
  const ok = A.report(all, [{ a: "red" }, { b: "not_red" }]);
  assert.equal(ok.rc, 0);
  assert.ok(ok.lines.some((l) => l.includes("f-b:1")) && !ok.lines.some((l) => l.includes("f-a:1")), ok.lines.join("\n"));
  assert.deepEqual([
    A.report(all, [{ a: "red" }]), A.report(all, [{ a: "red", b: "red" }, { b: "red" }]), A.report(all, [{ a: "red", b: "unjudged" }]), A.report([], []),
  ].map((r) => r.rc), [1, 1, 1, 1]);
});

test("自動の的の週 1 の走行: **本物の命令が、きれいな木で全部の的を当てて合わせ、書きかけの在る木では 2 で終わる**", () => {
  const d = tree(GOOD), out = mkdtempSync(join(tmpdir(), "auto-out-"));
  const git = (...a: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: d }).status, 0);
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "0");
  const env: NodeJS.ProcessEnv = { ...process.env, MAYNAE_STATE_DIR: join(ROOT, "state") }; delete env.NODE_TEST_CONTEXT;
  const run = (...a: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, "../scripts/mutation_auto.mts"), ...a], { encoding: "utf-8", env });
  const files = [1, 2].map((i) => join(out, `${i}.json`));
  for (const [i, f] of files.entries()) { const r = run("--run", "--repo", d, "--shard", `${i + 1}/2`, "--out", f); assert.equal(r.status, 0, r.stderr); }
  const rep = run("--report", "--repo", d, ...files);
  assert.equal(rep.status, 0, rep.stdout + rep.stderr);
  assert.match(rep.stdout, /赤くならなかった的/u);
  assert.equal(run("--report", "--repo", d, files[0]).status, 1);
  writeFileSync(join(d, "x.txt"), "x");
  assert.equal(run("--run", "--repo", d, "--shard", "1/1", "--out", join(out, "3.json")).status, 2);
  assert.ok(!existsSync(join(out, "3.json")));
});

test("自動の的の週 1 の走行: **壊すと試験が終わらなくなる的は、試験の組ごと止め、一覧に出すだけで赤にしない**（壊す前から終わらなければ判定できない）", async () => {
  //   The test file writes its own number and never ends when the gate is broken / 門が壊れると、自分の番号を書いて終わらない試験の file
  const out = mkdtempSync(join(tmpdir(), "auto-slow-")), pid = join(out, "pid"), res = join(out, "1.json");
  const d = tree(GOOD.replace('test("t"', `import { writeFileSync } from "node:fs";\nif (!big(11)) { writeFileSync(${JSON.stringify(pid)}, String(process.pid)); for (;;) { /* never ends */ } }\ntest("t"`));
  const git = (...a: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: d }).status, 0);
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "0");
  const all = A.generate(d);
  assert.equal(all[0].kind, "if_false");
  assert.equal(A.cli(["--run", "--repo", d, "--shard", `1/${all.length}`, "--out", res], 6), 0);
  const got = JSON.parse(readFileSync(res, "utf-8"));
  assert.deepEqual(got, { [all[0].key]: "timeout" });
  //   The kill lands a moment later; a child left behind would run for good / 止まるのは一瞬あと。残された子なら、ずっと動き続ける
  const alive = (): boolean => { try { process.kill(Number(readFileSync(pid, "utf-8")), 0); return true; } catch { return false; } };
  for (let i = 0; i < 100 && alive(); i++) await new Promise((r) => setTimeout(r, 50));
  const left = alive();
  if (left) process.kill(Number(readFileSync(pid, "utf-8")), "SIGKILL");
  assert.equal(left, false, "止めた試験の子が残っている");
  const rep = A.report([all[0]], [got]);
  assert.equal(rep.rc, 0);
  assert.ok(rep.lines.some((l) => l.includes(`:${all[0].line} if_false`)), rep.lines.join("\n"));
  assert.deepEqual(A.runAuto(d, [all[0]], 6, () => "timeout"), { [all[0].key]: "unjudged" });
});

test("自動の的の週 1 の走行: **GitHub の CI が週 1 回と手で押したときに、全部の的を当てて合わせる**（分け方の数が合い、どれか 1 つでも落ちたら赤）", () => {
  const yml = readFileSync(join(import.meta.dirname, "../../../.github/workflows/mutation-auto.yml"), "utf-8");
  assert.match(yml, /\non:\n  schedule:\n    - cron: '\d+ \d+ \* \* [0-6]'[^\n]*\n  workflow_dispatch:\n/u);
  //   The step's own lines are run with a stand-in for node and git, once per shard / 段の行を、node と git の代わりを置いて分けた数だけ走らせる
  const step = /- name: Break one line and run the gate's own tests\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/u.exec(yml)?.[1].replace(/^ {10}/gmu, "") ?? "";
  const shards = (/\n        shard: \[([\d, ]+)\]\n/u.exec(yml)?.[1] ?? "").split(", ");
  const go = (SHARD: string, fail = "none") => {
    const d = mkdtempSync(join(tmpdir(), "auto-step-"));
    mkdirSync(join(d, "bin"));
    writeFileSync(join(d, "bin/git"), "#!/bin/sh\n", { mode: 0o755 });
    writeFileSync(join(d, "bin/node"), `#!/bin/sh\necho "$@"\ncase "$*" in *"${fail}"*) exit 1;; esac\n`, { mode: 0o755 });
    return spawnSync("bash", ["-e", "-c", step], { cwd: d, encoding: "utf-8", env: { ...process.env, SHARD, PATH: `${join(d, "bin")}:${process.env.PATH}` } });
  };
  const parts = shards.flatMap((s) => { const r = go(s); assert.equal(r.status, 0, r.stderr); return [...r.stdout.matchAll(/--shard (\d+\/\d+) /gu)].map((m) => m[1]); });
  const n = parts.length;
  assert.deepEqual(parts.sort(), Array.from({ length: n }, (_, i) => `${i + 1}/${n}`).sort());
  assert.equal(go("1", "--shard 1/").status, 1);
  //   A merge job that is skipped, or allowed to fail, would leave the run green / まとめが飛ばされるか、落ちてよいことになると、走行は緑になる
  assert.match(yml, /\n  merge:\n    needs: shard\n    if: \$\{\{ !cancelled\(\) \}\}\n/u);
  assert.doesNotMatch(yml, /continue-on-error/u);
  assert.match(yml, /\n          node vicara\/plugins\/vicara\/scripts\/mutation_auto\.mts --report --repo "\$PWD\/vicara" parts\/auto-\*\.json > report\.txt 2>&1 \|\| rc=\$\?\n[^\n]+\n          exit "\$rc"\n/u);
});

//   ---- the daily run of the ledger's targets: mutation.yml / 台帳の的の毎日の走行 ----
const DAILY = readFileSync(join(import.meta.dirname, "../../../.github/workflows/mutation.yml"), "utf-8");
const jobOf = (name: string): string => new RegExp(`\\n  ${name}:\\n((?:(?:    .*|  #.*)?\\n)+)`, "u").exec(DAILY)?.[1] ?? "";
//   A step's own lines are run, with stand-ins for the tools it calls, so what it does and not its wording is checked /
//   段の行を、呼ぶ道具の代わりを置いて走らせる。字面でなく働きを見る
const stepOf = (job: string, name: string): string =>
  (new RegExp(`- name: ${name}\\n[\\s\\S]*?run: \\|\\n((?: {10}.*\\n)+)`, "u").exec(jobOf(job))?.[1] ?? "exit 99\n").replace(/^ {10}/gmu, "");
const runStep = (body: string, d: string, tools: Record<string, string>, env: Record<string, string>) => {
  mkdirSync(join(d, "../bin"), { recursive: true });
  for (const [n, sh] of Object.entries(tools)) writeFileSync(join(d, "../bin", n), `#!/bin/bash\n${sh}\n`, { mode: 0o755 });
  const files = { GITHUB_OUTPUT: join(d, "../output"), GITHUB_STEP_SUMMARY: join(d, "../summary") };
  for (const f of Object.values(files)) writeFileSync(f, "");
  const r = spawnSync("bash", ["-e", "-c", body], { cwd: d, encoding: "utf-8", env: { ...process.env, ...files, ...env, PATH: `${join(d, "../bin")}:${process.env.PATH}` } });
  return { ...r, output: readFileSync(files.GITHUB_OUTPUT, "utf-8") };
};
const workDir = (): string => { const d = join(mkdtempSync(join(tmpdir(), "daily-step-")), "w"); mkdirSync(d); return d; };

test("台帳の的の毎日の走行: **1 日 1 回、前の緑の回から変わった的だけを選び、手で押したときは全部を選ぶ。決められなければ赤**", () => {
  assert.match(DAILY, /\non:\n  schedule:\n    - cron: '\d+ \d+ \* \* \*'[^\n]*\n  workflow_dispatch:\npermissions:\n  contents: read\n/u);
  assert.match(jobOf("decide"), /\n          path: repo\n          fetch-depth: 0\n/u);
  const go = (EVENT: string, gh: string, rc = 0) => {
    const d = workDir();
    const r = runStep(stepOf("decide", "Decide what to run"), d, {
      gh, node: `echo "$@" >> ../called; while [ $# -gt 0 ]; do [ "$1" = --out ] && printf 'k1\\nk2\\n' > "$2"; shift; done; exit ${rc}`,
    }, { EVENT, GITHUB_REPOSITORY: "o/r" });
    const called = existsSync(join(d, "../called")) ? readFileSync(join(d, "../called"), "utf-8").trim().replaceAll(/\S+\/out\/keys\.txt/gu, "OUT").replaceAll(/\S+\/req-tools\//gu, "req-tools/") : "";
    return { rc: r.status, called, output: r.output.replaceAll(" ", "") };
  };
  const due = "req-tools/mutation/bin/mutation-due.ts --repo repo";
  assert.deepEqual(go("schedule", "echo abc123"), { rc: 0, called: `${due} --since abc123 --out OUT`, output: "" });
  assert.deepEqual(go("schedule", ":"), { rc: 0, called: `${due} --out OUT`, output: "" });
  assert.deepEqual(go("workflow_dispatch", "echo abc123"),
    { rc: 0, called: "req-tools/mutation/bin/mutation-results.ts pick --repo repo --shard 1/1 --out OUT", output: "mode=full\ncount=2\n" });
  //   Without these the run would go on with no keys, and end green / これが無いと、鍵の無いまま進んで緑で終わる
  assert.equal(go("schedule", "echo abc123", 2).rc, 2);
  assert.equal(go("schedule", "exit 1").rc, 1);
  //   Only a green daily run counts as judged / 判じたと数えるのは、緑の毎日の回だけ
  assert.match(stepOf("decide", "Decide what to run"), / --workflow mutation\.yml --event schedule --status success --limit 1 /u);
});

test("台帳の的の毎日の走行: **選んだ的を 8 つに分けてちょうど 1 度ずつ当て、赤くならない的が在れば赤になる**（残した通しが 9 日より古いのに、また通しが要るときも赤）", () => {
  const shards = (/\n        shard: \[([\d, ]+)\]\n/u.exec(jobOf("shard"))?.[1] ?? "").split(", ");
  const keys = Array.from({ length: 19 }, (_, i) => `key${i}`);
  const go = (SHARD: string, picked: string[], MODE = "full", rc = 0, writes = true) => {
    const d = workDir();
    mkdirSync(join(d, "picked"));
    writeFileSync(join(d, "picked/keys.txt"), picked.map((k) => `${k}\n`).join(""));
    const r = runStep(stepOf("shard", "Break the code and expect red"), d, {
      node: `while [ $# -gt 0 ]; do case "$1" in --only-keys) cat "$2" >> ../ran;; --result-json) ${writes ? 'echo "{}" > "$2"' : ":"};; esac; shift; done; exit ${rc}`,
    }, { SHARD, MODE });
    return { rc: r.status, ran: existsSync(join(d, "../ran")) ? readFileSync(join(d, "../ran"), "utf-8").trim().split("\n") : [] };
  };
  const all = shards.map((s) => go(s, keys));
  assert.deepEqual(all.map((r) => r.rc), shards.map(() => 0));
  assert.deepEqual(all.flatMap((r) => r.ran).sort(), [...keys].sort());
  assert.deepEqual(go(shards.at(-1)!, ["only"], "partial"), { rc: 0, ran: [] });
  //   1 = a target stayed green. After a full run the merge job says so / 1 は緑のままの的が在る。全部の回は、まとめの仕事が言う
  assert.deepEqual([go("1", keys, "partial", 1).rc, go("1", keys, "full", 1).rc, go("1", keys, "full", 2).rc, go("1", keys, "full", 0, false).rc], [1, 0, 1, 1]);
  assert.match(jobOf("shard"), /^    needs: decide\n    if: \$\{\{ needs\.decide\.outputs\.mode == 'full' \|\| needs\.decide\.outputs\.mode == 'partial' \}\}\n/u);
  assert.match(jobOf("merge"), /^    needs: \[decide, shard\]\n    if: \$\{\{ !cancelled\(\) && needs\.decide\.outputs\.mode == 'full' && needs\.shard\.result != 'skipped' \}\}\n/u);
  assert.doesNotMatch(DAILY, /continue-on-error|\|\| true/u);
  //   `date -d` is not on every machine, so the clock is a stand-in / `date -d` の無い機械も在るので、時計は代わりを置く
  const old = (days: number) => runStep(stepOf("stale", "Check the age of the kept full run"), workDir(),
    { jq: "echo kept", date: `case "$*" in *-d*) echo 0;; *) echo ${days * 86_400};; esac` }, {}).status;
  assert.deepEqual([old(9), old(10)], [0, 1]);
  assert.match(jobOf("stale"), /^    needs: decide\n    if: \$\{\{ github\.event_name == 'schedule' && needs\.decide\.outputs\.mode == 'full' \}\}\n/u);
});

test("台帳の的の毎日の走行: **通しの結果を PR にして、検査の始め方を書く。書けるのはその仕事だけで、本線には書かない**", () => {
  assert.deepEqual([...DAILY.matchAll(/^.*: write$/gmu)].map((m) => m[0].trim()), ["contents: write", "pull-requests: write"]);
  assert.match(jobOf("propose"), /\n    permissions:\n      contents: write\n      pull-requests: write\n    steps:\n/u);
  assert.match(jobOf("propose"), /^    needs: merge\n(?:    #.*\n)*    if: \$\{\{ !cancelled\(\) && needs\.merge\.result != 'skipped' \}\}\n/u);
  const go = (result: string, MERGED: string) => {
    const d = workDir();
    const g = (...a: string[]): string => {
      const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: d, encoding: "utf-8" });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    spawnSync("git", ["init", "-q", "--bare", "-b", "main", join(d, "../origin.git")]);
    g("init", "-q", "-b", "main"); g("remote", "add", "origin", join(d, "../origin.git"));
    mkdirSync(join(d, ".vicara/ledger"), { recursive: true });
    writeFileSync(join(d, ".vicara/ledger/mutation_results.json"), "old\n");
    writeFileSync(join(d, "TODO.md"), "# T\n\n本線     #5 まで（前の題）\n\n- #5 まで\n");
    g("add", "-A"); g("commit", "-qm", "A change that names maynae (#58) in passing (#7)");
    g("commit", "-q", "--allow-empty", "-m", "A commit without a number");
    g("push", "-q", "origin", "main");
    const main = g("rev-parse", "main");
    mkdirSync(join(d, "results")); writeFileSync(join(d, "results/mutation_results.json"), result);
    writeFileSync(join(d, ".git/info/exclude"), "results\n");
    const attempt = (n: string): string[] => {
      const r = runStep(stepOf("propose", "Open the results pull request"), d,
        { gh: 'echo "$*" >> ../gh; case "$1 $2" in "pr list") echo 3;; esac' }, { MERGED, GITHUB_RUN_ID: "42", GITHUB_RUN_ATTEMPT: n });
      assert.equal(r.status, 0, r.stderr);
      return existsSync(join(d, "../gh")) ? readFileSync(join(d, "../gh"), "utf-8").trim().split("\n") : [];
    };
    const gh = attempt("1");
    //   Started again after the branch was pushed, the job still gets to the pull request / 枝を送った後にやり直しても、PR まで進む
    g("switch", "-q", "main");
    assert.equal(attempt("2").length, gh.length * 2);
    assert.equal(g("ls-remote", "origin", "refs/heads/main").split("\t")[0], main);
    return { g, gh };
  };
  const { g, gh } = go("new\n", "success");
  const b = "mutation-results/run-42-1";
  assert.match(g("ls-remote", "origin"), /refs\/heads\/mutation-results\/run-42-1$/mu);
  assert.deepEqual(g("diff", "--name-only", "main", b).split("\n"), [".vicara/ledger/mutation_results.json", "TODO.md"]);
  assert.equal(g("show", `${b}:.vicara/ledger/mutation_results.json`), "new");
  //   The number a test compares with the last merged pull request; nothing else in the file moves / 最後に合流した PR と試験が比べる番号だけを直す
  assert.equal(g("show", `${b}:TODO.md`), "# T\n\n本線     #7 まで（前の題）\n\n- #5 まで");
  assert.deepEqual(gh.map((l) => l.split(" ").slice(0, 3).join(" ")), ["pr list --state", "pr close 3", "pr create --base"]);
  assert.match(gh[2], new RegExp(`--base main --head ${b} .*Every target turned red\\. .*press Approve workflows to run\\.$`, "u"));
  assert.match(go("new\n", "failure").gh[2], /A target survived or could not be judged: read the run before merging\. /u);
  assert.deepEqual(go("old\n", "success").gh, []);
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

test("空いている時の点検: **--no-targets で何もすることが無い回も、記録に 1 行書く**（書かないと、毎朝の記録集めが「止まった」と知らせる）", async () => {
  const lines: string[] = [];
  await runMain(["--no-targets", "--max-batches", "1"], { mark_read: () => [], stall_check: () => false, collect_quiet: () => false, model_review: () => [], write: (x: string) => { lines.push(x); } });
  assert.equal(lines.filter((l) => l.includes("確かめだけをして終わる")).length, 1, JSON.stringify(lines));
});

test("空いている時の点検: **--no-targets なら、便と記録集めの確かめとモデルの測り直しはして、的は 1 本も当てない**（的は GitHub が当てる。渡さなければ今までどおり当てる）", async () => {
  const go = async (argv: string[]): Promise<string[]> => {
    const log: string[] = [], auto: string[][] = [];
    const did = (n: string, v: unknown) => () => { log.push(n); return v; };
    await runMain(argv, { mark_read: did("letters", []), stall_check: did("stall", false), collect_quiet: did("collect", false), model_review: did("models", []),
      prepare_tree: did("tree", "h".repeat(40)), sliced_new_due: did("new", []), run_batch: did("batch", [{ k1: "red" }, {}]), others: did("others", []), auto: fakeAuto(auto) });
    return [...log, ...(auto.length ? ["auto"] : [])];
  };
  const checks = ["letters", "stall", "collect", "models"];
  assert.deepEqual(await go(["--no-targets", "--max-batches", "1"]), checks);
  assert.deepEqual(await go(["--max-batches", "1"]), [...checks, "tree", "new", "others", "batch", "auto"]);
  //   Together they ask for the opposite / 一緒に渡すと、逆のことを頼んでいる
  for (const f of ["--force", "--deferred"]) assert.throws(() => mi.parse_args(["--no-targets", f]), f);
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
