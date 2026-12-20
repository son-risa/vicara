// The frame of the drift check of another system's ledger (2026-12-05, agreed with rust-idp): a missing system, a repository that is not
// a git tree, or a missing ledger without "pending" is red, not a pass. The check on the real copy in systems/rust-idp/ went with the copy
// (2026-12-10: the ledger lives in rust-idp's own .vicara/ledger and req-tools checks it weekly)
// 別のシステムの台帳のずれの照合の枠（2026-12-05、rust-idp と合意）: システムが無い・相手が git の木でない・"pending" と書かずに台帳が無い、
// は通さず赤。systems/rust-idp/ の本物の写しでの検査は、写しと一緒に外した（2026-12-10: 台帳は rust-idp の .vicara/ledger に在り、req-tools が週 1 で照らす）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { systemDrift, checkA, checkC, type Check } from "../src/system-drift.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const BIN = join(HERE, "..", "bin", "system-drift.ts");
const ENV = { ...process.env, MAYNAE_LANG: "en", RATCHET_LANG: "en", LANG: "C" };
//   The checks called in this process print their words in this process's language: fix it too / この process の中で呼ぶ項目の文も英語に固定する
process.env.MAYNAE_LANG = "en";

/** A made-up vicara root with one system folder, and a git tree to check against / 作り物の vicara の根と、照らす相手の git の木 */
function fake(sys: Record<string, unknown> | null, ledger: boolean): { root: string; repo: string } {
  const w = mkdtempSync(join(tmpdir(), "sysdrift-"));
  const root = join(w, "v"), repo = join(w, "r");
  mkdirSync(join(root, "systems", "x"), { recursive: true });
  if (sys) writeFileSync(join(root, "systems", "x", "system.json"), JSON.stringify(sys));
  if (ledger) mkdirSync(join(root, "systems", "x", "ledger"));
  spawnSync("git", ["init", "-q", repo]);
  return { root, repo };
}

test("system-drift: 読めないものは通さない: システムが無い・相手が git の木でない・pending と書かずに台帳が無い は rc 1、引数の誤りは rc 2", () => {
  const run = (root: string, name: string, repo: string): { status: number | null; err: string } => {
    const r = spawnSync("node", [BIN, "--system", name, "--repo", repo], { encoding: "utf8", env: { ...ENV, VICARA_ROOT: root } });
    return { status: r.status, err: r.stderr };
  };
  const a = fake({ name: "x", repo: "o/x", ledger: "pending" }, false);
  const none = run(a.root, "y", a.repo);
  const notGit = run(a.root, "x", tmpdir());
  const b = fake({ name: "x", repo: "o/x" }, false);
  const noLedger = run(b.root, "x", b.repo);
  const usage = spawnSync("node", [BIN, "--system", "x"], { encoding: "utf8", env: ENV });
  assert.ok(none.status === 1 && none.err.includes("No system folder") && notGit.status === 1 && notGit.err.includes("not a git working tree")
    && noLedger.status === 1 && noLedger.err.includes("does not say") && usage.status === 2,
  `無い=${none.status} ${none.err} ／ git でない=${notGit.status} ${notGit.err} ／ 台帳なし=${noLedger.status} ${noLedger.err} ／ 引数=${usage.status}`);
});

test("system-drift: 台帳が在れば項目を全部走らせ、ずれを集める（pending の間は走らせない）", () => {
  const seen: string[] = [];
  const checks: Check[] = [
    { id: "a", run: (c) => { seen.push("a"); return [{ check: "a", where: "w", detail: c.ledgerDir.endsWith("ledger") ? "one" : "?" }]; } },
    { id: "b", run: () => { seen.push("b"); return []; } },
  ];
  const p = fake({ name: "x", repo: "o/x", ledger: "present" }, true);
  const out = systemDrift(p.root, "x", p.repo, checks);
  const q = fake({ name: "x", repo: "o/x", ledger: "pending" }, false);
  const held = systemDrift(q.root, "x", q.repo, checks);
  assert.ok(out.ok && out.report.items === 2 && out.report.problems.length === 1 && out.report.problems[0].detail === "one"
    && held.ok && held.report.items === 0 && seen.join(",") === "a,b", JSON.stringify({ out, held, seen }));
});

//   A small ledger and checkout, with one drift of each kind that check-drift.sh's (a)(c) report (the same answers were compared with
//   check-drift.sh by hand on the real ledger and on a broken copy with 11 drifts, 2026-12-06) /
//   小さな台帳と取り出しに、check-drift.sh の (a)(c) が出すずれを 1 種類ずつ入れる（本物の台帳と、11 件壊した写しで check-drift.sh と
//   同じ答えになることは 2026-12-06 に手で突き合わせた）
function small(): { root: string; repo: string; dir: string } {
  const f = fake({ name: "x", repo: "o/x", ledger: "present" }, true);
  const dir = join(f.root, "systems", "x", "ledger");
  mkdirSync(join(f.repo, "src"));
  writeFileSync(join(f.repo, "src", "a.rs"), "fn one() {}\r\nfn two() {}\r\nlet x = 1;\r\n");
  const put = (n: string, v: unknown) => writeFileSync(join(dir, n), JSON.stringify(v));
  put("promises.json", {
    _why: "w",
    "PRM-1": { state: "active", check: "t::one" },
    "PRM-2": { state: "retired", check: "t::two" },
    "PRM-3": { state: "active", check: "t::missing", retirement: { successors: ["PRM-1", "PRM-9"] } },
  });
  put("tests.json", { _why: "w", "TST-1": { name: "t::one", promises: ["PRM-1"] }, "TST-2": { name: "t::two", promises: ["PRM-2", "PRM-8"] } });
  put("mutations.json", [
    { file: "src/a.rs", find: "fn one() {}\nfn two", promise: "PRM-1", expect_red: ["TST-1"] },
    { file: "src/a.rs", find: "fn ", promise: "PRM-1", expect_red: ["TST-1"] },
    { file: "src/none.rs", find: "x", promise: "PRM-2", expect_red: ["TST-7"] },
    { file: "src/a.rs", find: "let x", expect_red: [] },
  ]);
  return { ...f, dir };
}

test("system-drift: (a) 的の find はちょうど 1 回（改行は Python と同じく \\r\\n を \\n と読む）。2 回・file が無いはずれ", () => {
  const s = small();
  const out = systemDrift(s.root, "x", s.repo, [checkA]);
  const got = out.ok ? out.report.problems.map((p) => `${p.where} | ${p.detail}`) : [out.error];
  assert.deepEqual(got, [
    "target 1 (PRM-1) | find occurs 2 times in src/a.rs (not once): fn",
    "target 2 (PRM-2) | no such file: src/none.rs",
  ], JSON.stringify(got));
});

test("system-drift: (c) 在らない約束・引退した約束・在らない試験・check の試験が無い・在らない後継を、それぞれの場所で出す", () => {
  const s = small();
  const out = systemDrift(s.root, "x", s.repo, [checkC]);
  const got = out.ok ? out.report.problems.map((p) => `${p.where} | ${p.detail}`) : [out.error];
  assert.deepEqual(got, [
    "TST-2 | points to a retired promise: PRM-2",
    "TST-2 | points to a promise that does not exist: PRM-8",
    "target 2 (PRM-2) | points to a retired promise: PRM-2",
    "target 2 (PRM-2) | waits for a test that does not exist: TST-7",
    "target 3 (?) | points to a promise that does not exist: None",
    "PRM-3 | the check's test is not in tests.json: t::missing",
    "PRM-3 | points to a successor that does not exist: PRM-9",
  ], JSON.stringify(got));
});

test("system-drift: 台帳の file が JSON として読めなければ、通さず誤り（rc 1）", () => {
  const s = small();
  writeFileSync(join(s.dir, "tests.json"), "{ not json");
  const out = systemDrift(s.root, "x", s.repo, [checkC]);
  const r = spawnSync("node", [BIN, "--system", "x", "--repo", s.repo], { encoding: "utf8", env: { ...ENV, VICARA_ROOT: s.root } });
  assert.ok(!out.ok && out.error.includes("Could not read the ledger file") && r.status === 1, JSON.stringify(out) + " rc=" + r.status);
});

test("system-drift --ledger: repo の中の台帳の folder を直に照らす。相手は既定でその folder の git の木・名前はその木の folder 名。folder が無い・git の外・値の無い --ledger は通さない", () => {
  const w = mkdtempSync(join(tmpdir(), "sysdrift-ledger-"));
  const repo = join(w, "app"), dir = join(repo, ".vicara", "ledger");
  spawnSync("git", ["init", "-q", repo]);
  mkdirSync(join(repo, "src"), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(repo, "src", "a.ts"), "export const x = 1;\n");
  writeFileSync(join(dir, "promises.json"), JSON.stringify({ "PRM-1": { text: "x is one", state: "active" } }));
  writeFileSync(join(dir, "tests.json"), JSON.stringify({ "TST-1": { file: "t.ts", promises: ["PRM-1"] } }));
  const target = (find: string) => [{ file: "src/a.ts", find, replace: "x", expect_red: ["TST-1"], promise: "PRM-1" }];
  writeFileSync(join(dir, "mutations.json"), JSON.stringify(target("const x = 1;")));
  const cli = (...args: string[]) => spawnSync("node", [BIN, ...args, "--json"], { encoding: "utf8", env: ENV });
  const green = cli("--ledger", dir);
  const g = JSON.parse(green.stdout || "{}") as { system?: string; items?: number; problems?: unknown[] };
  writeFileSync(join(dir, "mutations.json"), JSON.stringify(target("const y = 2;")));
  const red = cli("--ledger", dir);
  const rj = JSON.parse(red.stdout || "{}") as { problems?: { check: string; detail: string }[] };
  const named = cli("--ledger", dir, "--repo", repo, "--system", "amate");
  const missing = cli("--ledger", join(repo, "nothing"));
  const outside = mkdtempSync(join(tmpdir(), "sysdrift-nogit-"));
  const notGit = cli("--ledger", outside);
  const noValue = spawnSync("node", [BIN, "--ledger"], { encoding: "utf8", env: ENV });
  assert.ok(green.status === 0 && g.system === "app" && g.items === 2 && g.problems?.length === 0, `緑: rc=${green.status} ${green.stdout}${green.stderr}`);
  assert.ok(red.status === 1 && rj.problems?.length === 1 && rj.problems[0].check === "a" && rj.problems[0].detail.includes("0 times"), `赤: rc=${red.status} ${red.stdout}`);
  assert.ok(named.status === 1 && (JSON.parse(named.stdout) as { system: string }).system === "amate", `名前: ${named.stdout}`);
  assert.ok(missing.status === 1 && missing.stderr.includes("--ledger is missing"), `無い: rc=${missing.status} ${missing.stderr}`);
  assert.ok(notGit.status === 1 && notGit.stderr.includes("not a git working tree"), `git の外: rc=${notGit.status} ${notGit.stderr}`);
  assert.equal(noValue.status, 2);
});
