// Whether a repository's mutation targets need a run today (2026-12-28): the rule, finding a test's file, and the entry point.
// 変異試験の的を今日走らせるか（2026-12-28）: 決まり・試験の file の探し方・入口。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decide, isTestFile, testFiles, type DueTarget, type Since } from "../src/mutation-due.ts";
import { keptKey } from "../src/mutation-results.ts";

const BIN = fileURLToPath(new URL("../bin/mutation-due.ts", import.meta.url));
const some = (n: number): DueTarget[] => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, kept: `c${i}`, files: [`src/f${i}.ts`, `test/f${i}.test.ts`], anyTest: false }));
const since = (n: number, ...files: string[]): Since => ({ files: new Set(files), known: new Set(some(n).map((t) => t.kept)) });

test("走らせるかの決まり: 比べる通しが無ければ全部。10% 以上が変わったら全部、それより少なければ変わった的だけ", () => {
  const no = decide(some(3), null, since(3), 0);
  assert.deepEqual([no.mode, no.why, no.keys.length], ["full", "no_full", 3]);
  const two = since(20, "src/f0.ts", "test/f1.test.ts"), one = since(20, "test/f1.test.ts");
  const share = decide(some(20), two, two, 1), part = decide(some(20), one, one, 1);
  assert.deepEqual([share.mode, share.why, share.changed, share.keys.length], ["full", "share", 2, 20]);
  assert.deepEqual([part.mode, part.why, part.keys], ["partial", "changed", ["k1"]]);
  //   7 of 70 is 10%, though 70 * 0.1 is a little more than 7 / 70 本のうち 7 本は 10%（小数で掛けると 7 をわずかに越える）
  assert.equal(decide(some(70), since(70, ...[0, 1, 2, 3, 4, 5, 6].map((i) => `src/f${i}.ts`)), since(70), 1).mode, "full");
});

test("走らせるかの決まり: 7 日たって 1 本でも変わっていれば全部。何も変わっていなければ、何日たっても走らせない", () => {
  const one = since(20, "src/f3.ts"), doc = since(20, "README.md");
  assert.equal(decide(some(20), one, since(20), 6).mode, "none");
  const week = decide(some(20), one, since(20), 7);
  assert.deepEqual([week.mode, week.why, week.keys.length], ["full", "days", 20]);
  const still = decide(some(20), doc, doc, 30);
  assert.deepEqual([still.mode, still.keys], ["none", []]);
  assert.equal(decide([], null, since(0), 30).mode, "none");
});

test("走らせるかの決まり: 新しい的は、少なければその的だけを走らせ、10% の数にも入れる。前の判定で走らせた的は 2 度走らせない", () => {
  const d = decide(some(20), since(19), since(19), 1);
  assert.deepEqual([d.mode, d.keys, d.changed], ["partial", ["k19"], 1]);
  assert.equal(decide(some(20), since(18), since(18), 1).mode, "full");
  assert.equal(decide(some(20), since(19), since(20), 1).mode, "none");
});

test("走らせるかの決まり: 試験の file が見つからない的は、試験の file が 1 つでも変わったら変わったと数える", () => {
  const ts = some(20).map((t, i) => (i === 4 ? { ...t, anyTest: true } : t));
  const at = (f: string) => decide(ts, since(20), since(20, f), 1).keys;
  assert.deepEqual(at("test/other.test.ts"), ["k4"]);
  assert.deepEqual(at("docs/other.md"), []);
});

test("的の試験の file: 行の file・名に書いた file・Rust の module の道・関数の名・試験の名の順に探す", () => {
  const src: Record<string, string> = {
    "test/follow.test.ts": "", "src/web/flow_tests.rs": "", "src/grants/mod.rs": "", "src/main.rs": "mod storage_tests { fn stops_the_server() {} }",
    "AppTests/Login.swift": "class SignInTests { func testSignsIn() {} }", "src/a.ts": "guard stops `it`",
    "src/store.rs": "shared_tests!();", "src/store_shared.rs": "macro_rules! shared_tests { () => { fn keeps_order() {} } }", "lib/turn.mts": "",
    "tests/test_guard.ts": 'test("a word called inside lib/turn.mts is counted"); test("guard stops \\`it\\`")', "tests/test_parts.ts": 'const T = [["a long title of one case"]]; for (const [n] of T) test(`parts: ${n}`);',
  };
  const files = Object.keys(src), at = (row: { name?: string; file?: string }) => testFiles(row, files, (f) => src[f]);
  assert.deepEqual(at({ name: "follow.test.ts > x", file: "deploy/own.test.ts" }), ["deploy/own.test.ts"]);
  assert.deepEqual(at({ name: "follow.test.ts > follow: x" }), ["test/follow.test.ts"]);
  assert.deepEqual(at({ name: "web::flow_tests::a_sign_in" }), ["src/web/flow_tests.rs"]);
  assert.deepEqual(at({ name: "grants::tests::contract::x" }), ["src/grants/mod.rs"]);
  assert.deepEqual(at({ name: "storage_tests::stops_the_server" }), ["src/main.rs"]);
  assert.deepEqual(at({ name: "store::tests::shared::keeps_order" }), ["src/store.rs", "src/store_shared.rs"]);
  assert.deepEqual(at({ name: "a word called inside lib/turn.mts is counted" }), ["tests/test_guard.ts"]);
  assert.deepEqual(at({ name: "test_guard.ts reads lib/turn.mts" }), ["tests/test_guard.ts"]);
  assert.deepEqual(at({ name: "AppTests/SignInTests/testSignsIn" }), ["AppTests/Login.swift"]);
  assert.deepEqual(at({ name: "guard stops `it`" }), ["tests/test_guard.ts"]);
  assert.deepEqual(at({ name: "parts: a long title of one case" }), ["tests/test_parts.ts"]);
  assert.deepEqual(at({ name: "nowhere: not written in any file" }), []);
  for (const f of ["test/a.ts", "tests/b.mts", "src/x_test.rs", "AppTests/A.swift", "plugins/p/tests/run.mjs"]) assert.ok(isTestFile(f), f);
  for (const f of ["src/a.ts", "tests/data.json", "src/latest/a.ts"]) assert.ok(!isTestFile(f), f);
});

test("走らせるかの入口: 変わった的の鍵を書き、前に判じた版から先だけを数える。決められないときは何も書かず終了値 2", () => {
  const top = mkdtempSync(join(tmpdir(), "due-test-"));
  try {
    const root = join(top, "r"), repo = join(root, "product"), out = join(top, "keys"), gh = join(top, "gh-output");
    const put = (f: string, v: unknown) => { mkdirSync(dirname(join(repo, f)), { recursive: true }); writeFileSync(join(repo, f), typeof v === "string" ? v : JSON.stringify(v)); };
    const git = (...a: string[]) => {
      const r = spawnSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    const commit = () => { git("add", "."); git("commit", "-qm", "x"); return git("rev-parse", "HEAD"); };
    const go = (...a: string[]) => {
      for (const f of [out, gh]) rmSync(f, { force: true });
      const r = spawnSync(process.execPath, [BIN, "--repo", repo, "--out", out, ...a], { encoding: "utf8", env: { ...process.env, MAYNAE_LANG: "en", GITHUB_OUTPUT: gh } });
      return { rc: r.status, text: r.stdout + r.stderr, keys: existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean) : null,
        said: existsSync(gh) ? readFileSync(gh, "utf8") : "" };
    };
    //   The product is a folder below the root of its repository / 製品は repo の根より下の folder に置く
    //   The ledger's own keys are hand-written here, so a tool that mixes them up with the content's keys fails
    //   台帳の鍵は手書きにする。中身から作る鍵と取り違えると落ちる
    const muts = Array.from({ length: 30 }, (_, i) => ({ key: `hand-${i}`, file: `src/f${i}.ts`, find: `a${i}`, replace: `b${i}`, expect_red: [`TST-${i}`] }));
    put(".vicara/ledger/target.json", { name: "t" });
    put(".vicara/ledger/runners.json", { node: { cmd: ["true"], output: "tap" } });
    put(".vicara/ledger/tests.json", Object.fromEntries([...muts.keys(), 30].map((i) => [`TST-${i}`, { name: `f${i}.test.ts > works`, runner: "node" }])));
    put(".vicara/ledger/mutations.json", muts);
    for (let i = 0; i <= 30; i++) { put(`src/f${i}.ts`, `a${i}`); put(`test/f${i}.test.ts`, "x"); }
    mkdirSync(repo, { recursive: true });
    git("-C", root, "init", "-q");
    const first = commit();
    const none = go();
    assert.deepEqual([none.rc, none.keys?.length, none.said], [0, 30, "mode=full\ncount=30\n"], none.text);
    const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const kept = (c: string, date: string) => ({ last_full_run: { date, commit: c }, results: Object.fromEntries(muts.map((m) => [keptKey(m), "red"])) });
    put(".vicara/ledger/mutation_results.json", kept(first, day(1)));
    commit();
    const quiet = go();
    assert.deepEqual([quiet.rc, quiet.keys, quiet.said], [0, [], "mode=none\ncount=0\n"], quiet.text);
    //   One changed test, then one new target / 試験 1 つの変更、そのあと新しい的 1 本
    put("test/f5.test.ts", "weaker");
    const second = commit();
    assert.deepEqual(go().keys, ["hand-5"]);
    put(".vicara/ledger/mutations.json", [...muts, { key: "hand-30", file: "src/f30.ts", find: "a30", replace: "b30", expect_red: ["TST-30"] }]);
    const third = commit(), both = go();
    assert.deepEqual([both.keys, both.said], [["hand-5", "hand-30"], "mode=partial\ncount=2\n"]);
    assert.deepEqual(go("--since", second).keys, ["hand-30"]);
    assert.deepEqual(go("--since", third).keys, []);
    //   A target that was away at the version judged last is run again when it is back / 前に判じた版に無かった的は、戻ったら走らせる
    put(".vicara/ledger/mutations.json", muts.slice(1));
    put("src/f0.ts", "a0 changed");
    const away = commit();
    put(".vicara/ledger/mutations.json", [...muts, { key: "hand-30", file: "src/f30.ts", find: "a30", replace: "b30", expect_red: ["TST-30"] }]);
    commit();
    assert.deepEqual(go("--since", away).keys, ["hand-0", "hand-30"]);
    git("revert", "--no-edit", "HEAD", "HEAD~1");
    //   A version this clone does not have: count from the last full run, and say so / この clone に無い版: 最後の通しから数え、そう言う
    const lost = go("--since", "0".repeat(40));
    assert.deepEqual(lost.keys, ["hand-5", "hand-30"]);
    assert.match(lost.text, /does not have 0{40}/u);
    //   Results from outside the ledger; a full run whose commit is not here cannot be compared
    //   台帳の外の結果。commit がこの clone に無い通しとは比べられない
    const res = join(top, "res.json");
    writeFileSync(res, JSON.stringify(kept(first, day(8))));
    assert.match(go("--results", res).text, /^full: .*days since/mu);
    writeFileSync(res, JSON.stringify(kept("f".repeat(40), day(1))));
    const gone = go("--results", res);
    assert.equal(gone.keys?.length, 31);
    assert.match(gone.text, /needs its history/u);
    rmSync(out, { force: true });
    const shut = spawnSync(process.execPath, [BIN, "--repo", repo, "--out", out], { encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: join(top, "no", "file") } });
    assert.deepEqual([shut.status, existsSync(out)], [2, false], "no place to say the mode: no keys either / mode を書けなければ鍵も残さない");
    for (const bad of [["--results", join(top, "none.json")], ["--ledger", "nowhere"], ["--since"], ["--surprise"]]) {
      const r = go(...bad);
      assert.deepEqual([r.rc, r.keys, r.said], [2, null, ""], bad.join(" "));
    }
  } finally { rmSync(top, { recursive: true, force: true }); }
});
