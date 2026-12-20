// Binds the repo-root `ratchet.json` (the declaration of the CI stages) and ratchet's runner `scripts/ci_local.mts` (2026-09-08, the 2nd
// step of the move; the runner moved from Python's ci_local.py to TS on 2026-11-11; this test moved from test_ci_declaration.py to
// TypeScript in P4 bundle 9, 2026-11-16, with the same checks and names, and the Python file was removed the same day).
// Runs with plain node (`node --test` or `node <file>`).
// repo 直下の `ratchet.json`（CI の段の宣言）と、ratchet の走らせ役 `scripts/ci_local.mts` を縛る（2026-09-08、移行の 2 本目。走らせ役は 2026-11-11 に
// Python の ci_local.py から TS へ移した。この試験は P4 束 9、2026-11-16 に test_ci_declaration.py から TypeScript へ移した。検査も名前も同じ。
// Python の file は同じ日に消した）。依存なしの node で走る。
//   - the declaration reads, and the stage names equal CI's stages (the declaration is the source; the runner holds no names)
//   - the tool each stage's command points at exists
//   - the runner's `--list` prints the same order as the declaration
//   - a broken declaration (no stages) fails (nothing is filled in by guessing)
//   - push-guard / branch-guard decide "my repo" by whether ratchet.json (or maynae.json) is there, not by ci_local.py
//   - the full text of a failed test (not cut) is left in the stamp folder, for python and node tests alike (the move had dropped it in
//     both places; codereview 2026-09-08)
//   - 宣言が読めて、段の名前が CI の段と一致する（宣言が正本。走らせ役は名前を持たない）
//   - 段の命令が指す器が実在する
//   - 走らせ役 `--list` が宣言と同じ並びを出す
//   - 壊れた宣言（stages 無し）は落ちる（推測で補わない）
//   - push-guard／branch-guard は「ratchet.json の有無」で自分の repo を決め、ci_local.py の有無では決めない
//   - 落ちた試験の全文（切っていない）が python・node とも印の置き場に残る（移行で 2 か所とも落ちていた。codereview 2026-09-08）
//
// Children never inherit NODE_TEST_CONTEXT; the runner's stdin is closed (an entry that waits for stdin cannot hang the test).
// Every temporary repo and state folder is made here and removed at the end.
// 子に NODE_TEST_CONTEXT を渡さない。走らせ役の stdin は閉じる（標準入力を待つ入口で止まらない）。一時の repo と置き場はここで作り、終わりに消す。
//
//   node --test plugins/vicara/tests/test_ci_declaration.ts
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gatePath } from "../scripts/gate_files.mts";
import { envDefaults, ENV_DEFAULTS } from "../hooks/dispatch.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = dirname(HERE);
const ROOT = resolve(PLUGIN, "..", "..");
const RUNNER = join(PLUGIN, "scripts", "ci_local.mts");

const TMPS: string[] = [];
after(() => { for (const d of TMPS) rmSync(d, { recursive: true, force: true }); });
const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); TMPS.push(d); return d; };
//   Every child (the runner, the gates) gets a temporary state place unless a check sets its own (P4 bundle 9, 2026-11-16: the TS file is
//   counted by "hooks を起こす所は、全数、置き場ごと隔離している" in test_docs_and_points.ts; the Python version was not) /
//   子（走らせ役・門）の置き場は、検査が自分で渡さない限り一時の所（P4 束 9、2026-11-16。TS の file は test_docs_and_points.ts の隔離の検査が数える。Python 版は数えなかった）
const ISO_ST = tmp("ratchet-cid-iso-");
process.env.XDG_STATE_HOME = join(ISO_ST, "xdg");
process.env.MAYNAE_STATE_DIR = join(ISO_ST, "state");
process.env.MAYNAE_GATE_DIR = join(ISO_ST, "gate");

type Env = Record<string, string | undefined>;
/** The environment of a child: this process's, plus `extra`, never NODE_TEST_CONTEXT / 子の env（NODE_TEST_CONTEXT は渡さない） */
function env(extra: Env = {}): NodeJS.ProcessEnv {
  const e: Env = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  return e as NodeJS.ProcessEnv;
}
type Run = { status: number | null; stdout: string; stderr: string };
/** Start the runner (or any node script) with stdin closed / 走らせ役（ほかの node の台本も）を stdin を閉じて起こす */
function node(args: string[], o: { cwd?: string; env?: Env; timeout?: number } = {}): Run {
  const r = spawnSync("node", args, { cwd: o.cwd, env: env(o.env), encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], timeout: o.timeout });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}
function git(...args: string[]): void {
  const r = spawnSync("git", args, { encoding: "utf-8", env: env(), stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
}
const readRules = (p: string): unknown[] =>
  existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter((x) => x.trim()).map((x) => (JSON.parse(x) as { rule?: unknown }).rule ?? null) : [];
/** Python's repr of a list of strings, as the names were written / 名前に使っていた Python の list の repr */
const pyList = (xs: readonly string[]): string => "[" + xs.map((x) => `'${x}'`).join(", ") + "]";

type Stages = { stages: { name: string; cmd?: string[]; kind?: string }[] };
const decl = JSON.parse(readFileSync(join(ROOT, "ratchet.json"), "utf-8")) as { ci?: Stages; ci_local?: Stages; floors?: Record<string, unknown> };
//   The stages sit under ci_local since 2026-12-20 (push and merge are gated by GitHub's check) / 2026-12-20 から段は ci_local の下
const stages = (decl.ci ?? decl.ci_local ?? { stages: [] }).stages;
//   **vicara's push is not gated by the local CI's stamp** (2026-12-20, the owner's decision: GitHub runs the heavy tests and the mutations on
//   every PR; push and merge pass by GitHub's check). push-guard (maynae's code) asks for the stamp only where the settings have "ci" /
//   **vicara の push は手元の CI の印で止めない**（2026-12-20、オーナーの決め: 重い試験と変異試験は GitHub が PR のたびに走らせ、push と合流は GitHub の検査で
//   通す）。push-guard（maynae のコード）は設定に "ci" が在る所でだけ印を求める
test("**vicara の宣言は段を \"ci\" でなく \"ci_local\" に置く**（push-guard は手元の CI の印を求めず、走らせ役は同じ段を走らせる。2026-12-20）", () => {
  assert.ok(!Object.hasOwn(decl, "ci") && Array.isArray(decl.ci_local?.stages) && decl.ci_local!.stages.length > 0,
    `ci=${Object.hasOwn(decl, "ci")} ／ ci_local の段=${decl.ci_local?.stages?.length}`);
});
const names = stages.map((s) => s.name);
//   2026-10-08 (P3): the "変異試験" stage was added (the Python harness removed; the TS entry called with `--production`, kind `mutations`) /
//   2026-10-08（P3）: 「変異試験」の段を足した（Python の器を消し、TS の入口を `--production` で直に呼ぶ。kind `mutations`）
//   2026-11-30: "maynae の原本との見比べ" was added. Local only: GitHub's CI cannot fetch maynae (private) /
//   2026-11-30:「maynae の原本との見比べ」を足した。手元だけの段（GitHub の CI は非公開の maynae を取り出せない）
const WANT = ["配布可能性", "呼び出しの引数", "規約と検査器", "実行系すべて", ".js の構文", "maynae の原本との見比べ", "型の検査（TypeScript）", "残してある試験", "変異試験", "生成物"];
//   **No number in the name** (2026-09-14). It once said "equals **CI's 6 stages**", and **the name became a lie** the day a stage was
//   added (`.js の構文`) — exactly the TODO.md item "the name and the observation of 宣言の段が CI の 6 段と一致 drift".
//   → **the name says only "equal"; the number is held by the formula** (WANT.length in the detail) /
//   **数を名前に書かない。**（2026-09-14）もとは「**CI の 6 段**と一致する」で、段を 1 つ足した日に**名前のほうが嘘になった**（`.js の構文` を足した）。
//   `TODO.md` の宿題「宣言の段が CI の 6 段と一致 の名前と観測のずれ」が、まさにこれ。→ **名前は「一致する」だけを言い、数は式が持つ**（`WANT.length` を detail に出す）
test("宣言の段が、CI の段と順序も含めて一致する", () => {
  assert.ok(JSON.stringify(names) === JSON.stringify(WANT), `宣言 ${names.length} 段 / 期待 ${WANT.length} 段 ／ ${JSON.stringify(names)}`);
});
for (const s of stages) {
  if (s.cmd) {
    test(`  段「${s.name}」の器が実在する`, () => { assert.ok(existsSync(join(ROOT, s.cmd![1])), s.cmd![1]); });
  } else {
    test(`  段「${s.name}」は kind=${s.kind ?? "None"}`, () => { assert.ok(["tests", "mutations", "no_pycache"].includes(String(s.kind))); });
  }
}

const r1 = node([RUNNER, "--list"], { cwd: ROOT });
test("走らせ役 --list が宣言と同じ並び", () => {
  const got = r1.stdout.trim().split(/\r?\n/).map((l) => l.split("  ")[0]);
  assert.ok(r1.status === 0 && JSON.stringify(got) === JSON.stringify(names), r1.stdout.slice(-200) + r1.stderr.slice(-200));
});
test("skill-ops に呼び出し器が残っていない（移行の 5 本目で落とした）", () => {
  assert.ok(!existsSync(join(ROOT, "ops", "skill-ops", "scripts", "ci_local.py")));
});
test("cwd が木の外でも器の上から根を見つける", () => {
  const r3 = node([RUNNER, "--list"], { cwd: homedir() });
  assert.ok(r3.status === 0 && r3.stdout === r1.stdout, r3.stderr.slice(-200));
});
test("壊れた宣言（stages 無し）は落ちる", () => {
  const t = tmp("ratchet-cid-bad-");
  writeFileSync(join(t, "ratchet.json"), JSON.stringify({ ci: {} }));
  const r4 = node([RUNNER, "--list"], { cwd: t, env: { MAYNAE_CI_ROOT: t } });
  assert.ok(r4.status !== 0 && (r4.stderr + r4.stdout).includes("ci.stages"), (r4.stderr + r4.stdout).slice(-160));
});
//   The declaration's new name (the rename of 2026-10-26): maynae.json alone is read, and having both fails /
//   宣言の新しい名前（2026-10-26 の改名）: maynae.json だけでも読み、両方あれば落ちる
test("走らせ役は maynae.json だけの木も読み、ratchet.json と両方ある木では落ちる", () => {
  const t = tmp("ratchet-cid-name-");
  writeFileSync(join(t, "maynae.json"), '{"ci": {"stages": [{"name": "新しい名前", "kind": "no_pycache"}]}}\n');
  const r5 = node([RUNNER, "--list"], { cwd: t, env: { MAYNAE_CI_ROOT: t } });
  writeFileSync(join(t, "ratchet.json"), JSON.stringify({ ci: { stages: [{ name: "x", kind: "no_pycache" }] } }));
  const r6 = node([RUNNER, "--list"], { cwd: t, env: { MAYNAE_CI_ROOT: t } });
  assert.ok(r5.status === 0 && r5.stdout.startsWith("新しい名前") && r6.status !== 0 && (r6.stderr + r6.stdout).includes("両方"),
    (r5.stdout + r5.stderr + r6.stderr + r6.stdout).slice(-240));
});
//   branch-guard is TS (2026-11-01): it looks the declaration's names up in a table. push-guard is TS too (2026-11-02); since 2026-12-02
//   (maynae's code) it reads the first declaration by the same table and needs its "ci" key /
//   branch-guard は TS（2026-11-01）: 宣言の名前の表を引く形で見る。push-guard も TS（2026-11-02）。2026-12-02 から（maynae のコード）同じ表で
//   先に在る宣言を読み、"ci" の鍵を求める
//   push-guard is maynae's file since 2026-12-04 and reads MAYNAE_CONFIG_NAMES the same way (maynae 0.20.1) /
//   push-guard も 2026-12-04 から maynae の file で、同じく MAYNAE_CONFIG_NAMES を読む（maynae 0.20.1）
for (const [g, own] of [["push-guard.mts", "for (const n of configNames()) {"],
  //   branch-guard is maynae's file since 2026-12-03 (plan B): maynae.json, plus the names in MAYNAE_CONFIG_NAMES, which vicara's
  //   data/env-defaults.json sets to ratchet.json (the marks below check it works) / 2026-12-03 から maynae の file。ratchet.json は data/env-defaults.json から
  ["branch-guard.mts", "configNames().some((n) => isFile(pyJoin(top, n)))"]]) {
  test(`${g} は宣言（maynae.json か ratchet.json）の有無で自分の repo を決める（旧い目印は 5 本目で落とした）`, () => {
    const src = readFileSync(gatePath(join(PLUGIN, "hooks"), g), "utf-8");
    assert.ok(src.includes(own) && !src.includes('"skill-ops", "scripts", "ci_local.py"'));
  });
}

// ---- Bound by behaviour (independent review 5c9f188: a string check stays green with or→and) / 振る舞いで縛る（独立レビュー 5c9f188 の読み: 文字列の検査は or→and でも緑）----
//   The gates against real trees: 3 combinations of marks × "a commit on main". A tree with only the old mark is someone else's tree /
//   門を本物の木に当てる: 目印の組み合わせ 3 通り × 「main の上の commit」。旧い目印だけの木はよその木（5 本目で or を落とした）
function runGuard(guard: string, cwd: string, cmd: string): [boolean, unknown[]] {
  const d = tmp("ratchet-cid-");
  const lg = join(d, "g.jsonl");
  //   With the settings the entry gives the gates (data/env-defaults.json), read the entry's way / 入口が門に渡す設定を、入口の読み方で足す
  const e = env({ MAYNAE_STATE_DIR: d, MAYNAE_GUARD_LOG: lg });
  envDefaults(ENV_DEFAULTS, e);
  const r = spawnSync("node", [gatePath(join(PLUGIN, "hooks"), guard)], { env: e, encoding: "utf-8", timeout: 40_000,
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-cid", cwd, tool_input: { command: cmd } }) });
  return [(r.stdout ?? "").includes("deny"), readRules(lg)];
}
function repo(markers: readonly string[]): string {
  const d = tmp("ratchet-cidr-");
  git("init", "-q", "-b", "main", d);
  git("-C", d, "config", "user.email", "t@t");
  git("-C", d, "config", "user.name", "t");
  if (markers.includes("old")) {
    mkdirSync(join(d, "ops", "skill-ops", "scripts"), { recursive: true });
    writeFileSync(join(d, "ops", "skill-ops", "scripts", "ci_local.py"), "# 旧い目印\n");
  }
  for (const [m, n] of [["new", "ratchet.json"], ["maynae", "maynae.json"]]) {   // maynae.json is the new name of the 2026-10-26 rename / 2026-10-26 の改名の新しい名前
    if (markers.includes(m)) writeFileSync(join(d, n), '{"ci": {"stages": [{"name": "x", "kind": "no_pycache"}]}}\n');
  }
  writeFileSync(join(d, "README.md"), "x\n");
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "init");
  return d;
}
//   A tree with only the old mark is "someone else's" (the 5th step dropped the or) / 旧い目印だけの木は「よその木」（5 本目で or を落とした）
const MARKS: [readonly string[], boolean][] = [[["new"], true], [["maynae"], true], [["maynae", "new"], true], [["old"], false], [["old", "new"], true], [[], false]];
for (const [markers, wantOwn] of MARKS) {
  test(`branch-guard: 目印 ${markers.length ? pyList(markers) : "無し"} → ${wantOwn ? "自分の木（main の commit を止める）" : "よその木（通す）"}`, () => {
    const [blocked, rules] = runGuard("branch-guard.mts", repo(markers), "git commit -m x");
    const own = rules.includes("commit_on_trunk");   // the ledger's rule is commit_on_trunk (decision deny) / 台帳の rule は commit_on_trunk（decision が deny）
    assert.ok(own === wantOwn && blocked === wantOwn, `rules=${JSON.stringify(rules)} blocked=${blocked}`);
  });
}
//   push-guard with the same table (independent review 14f899a, ①: only branch-guard was covered). In its own tree it asks for the CI stamp
//   (there is none, so deny_push_unchecked); in someone else's it does not (push_no_ci_mirror). The stamp folder is isolated by MAYNAE_STATE_DIR /
//   push-guard も同じ表で（独立レビュー 14f899a の読み ①: branch-guard だけだった）。自分の木なら CI の印を求める（印が無いので deny_push_unchecked）、
//   よその木なら求めない（push_no_ci_mirror）。印の置き場は MAYNAE_STATE_DIR で隔離しているので印は無い
for (const [markers, wantOwn] of MARKS) {
  test(`push-guard: 目印 ${markers.length ? pyList(markers) : "無し"} → ${wantOwn ? "自分の木（印が無ければ押させない）" : "よその木（印を求めない）"}`, () => {
    const d = repo(markers);
    git("-C", d, "checkout", "-q", "-b", "topic");
    const [blocked, rules] = runGuard("push-guard.mts", d, "git push origin topic");
    const own = rules.includes("unchecked");
    const other = rules.includes("no_ci_mirror");   // the ledger's rule drops the deny_/push_ prefix / 台帳の rule は接頭辞（deny_/push_）を落とした名
    assert.ok(own === wantOwn && other === !wantOwn && blocked === wantOwn, `rules=${JSON.stringify(rules)} blocked=${blocked}`);
  });
}
//   A tree whose settings keep the stages under "ci_local" (2026-12-20): push-guard does not ask for the stamp (no_ci_mirror, not unchecked),
//   the runner lists the same stages, and a tree with both keys fails (nothing is guessed) /
//   段を "ci_local" に置く木（2026-12-20）: push-guard は印を求めず（unchecked でなく no_ci_mirror）、走らせ役は同じ段を出し、両方の鍵がある木では落ちる
test("**段を \"ci_local\" に置いた木: push-guard は手元の CI の印を求めず、走らせ役は段を読み、\"ci\" と両方あれば落ちる**（2026-12-20）", () => {
  const d = repo([]);
  writeFileSync(join(d, "ratchet.json"), '{"ci_local": {"stages": [{"name": "下見", "kind": "no_pycache"}]}}\n');
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "ci_local");
  git("-C", d, "checkout", "-q", "-b", "topic");
  const [blocked, rules] = runGuard("push-guard.mts", d, "git push origin topic");
  const listed = node([RUNNER, "--list"], { cwd: d, env: { MAYNAE_CI_ROOT: d } });
  const t = tmp("ratchet-cid-both-");
  writeFileSync(join(t, "ratchet.json"), JSON.stringify({ ci: { stages: [{ name: "x", kind: "no_pycache" }] }, ci_local: { stages: [{ name: "y", kind: "no_pycache" }] } }));
  const both = node([RUNNER, "--list"], { cwd: t, env: { MAYNAE_CI_ROOT: t } });
  assert.ok(!blocked && rules.includes("no_ci_mirror") && !rules.includes("unchecked")
    && listed.status === 0 && listed.stdout.startsWith("下見")
    && both.status !== 0 && (both.stderr + both.stdout).includes("ci_local"),
  `blocked=${blocked} rules=${JSON.stringify(rules)} ／ --list rc=${listed.status} ${listed.stdout.slice(0, 40)} ／ 両方 rc=${both.status} ${(both.stderr + both.stdout).slice(-120)}`);
});
//   --list returns before the guard (another process's mutation-run mark). Even with the mark on a live PID (1) the list prints /
//   --list は番人（他の過程の変異走行の印）より前に返す。印を生きた PID（1）で置いても一覧が出る
test("印が生きていても --list は通る（段を走らせないので番人の前）", () => {
  const st = tmp("ratchet-cid-mark-");
  writeFileSync(join(st, "mutation-run-test.txt"), ROOT + "\n1\n");
  const r = node([RUNNER, "--list"], { cwd: ROOT, env: { MAYNAE_STATE_DIR: st } });
  assert.ok(r.status === 0 && r.stdout === r1.stdout, (r.stdout + r.stderr).slice(-200));
});

// ---- The full text of a failed test is kept (codereview 2026-09-08: the move dropped dump_full from the python and node loops and only the
//   last 600 characters were left; no test bound it) ----
//   A temporary repo with one failing test in python and one in node, through the runner; the stamp folder isolated by MAYNAE_STATE_DIR.
//   The mark HEAD_MARK is printed first and 2,000 characters follow, so it is not in the last 600 characters: it is only in the full file
// ---- 落ちた試験の全文が残る（codereview の読み 2026-09-08: 移行で python・node の輪から dump_full が落ち、末尾 600 字しか残らなかった。試験は 0 行で縛っていなかった）----
//   一時 repo に「落ちる試験」を python と node で 1 本ずつ置き、走らせ役を通す。印の置き場は MAYNAE_STATE_DIR で隔離。
//   落ちた行の目印 HEAD_MARK は出力の先頭に置き、その後ろに 2,000 字を流す → 末尾 600 字には入らない。全文の file にだけ在る
const fr = (() => {
  const d = repo([]);
  mkdirSync(join(d, "x", "tests"), { recursive: true });
  writeFileSync(join(d, "x", "tests", "test_fail.py"), 'import sys\nprint("HEAD_MARK")\nprint("z" * 2000)\nsys.exit(1)\n');
  writeFileSync(join(d, "x", "tests", "test_fail.js"), 'console.log("HEAD_MARK"); console.log("z".repeat(2000)); process.exit(1);\n');
  writeFileSync(join(d, "ratchet.json"), '{"ci": {"stages": [{"name": "残してある試験", "kind": "tests"}]}}\n');
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "fail");
  return d;
})();
const fst = tmp("ratchet-cid-st-");
const fRun = node([RUNNER], { cwd: fr, env: { MAYNAE_CI_ROOT: fr, MAYNAE_STATE_DIR: fst }, timeout: 120_000 });
test("落ちる試験 2 本の一時 repo で走らせ役は落ちる（rc≠0）", () => {
  assert.ok(fRun.status !== 0, (fRun.stdout + fRun.stderr).slice(-300));
});
test("落ちた試験ごとに「全文（切っていない）」の道を出す（python・node で 2 回）", () => {
  const n = fRun.stdout.split("全文**（切っていない）").length - 1;
  assert.ok(n === 2, `count=${n} ` + fRun.stdout.slice(-300));
});
for (const t of ["test_fail.py", "test_fail.js"]) {
  test(`全文の file が印の置き場に在り、末尾 600 字の外の行（HEAD_MARK）を含む: ${t}`, () => {
    //   名に走行の PID が入る（同じ置き場を使う別の CI と取り合わない）/ the name carries the run's pid
    const hit = existsSync(fst) ? readdirSync(fst).filter((f) => new RegExp(`^ci-[0-9]+-${t.replace(/\./g, "\\.")}\\.log$`).test(f)) : [];
    assert.equal(hit.length, 1, JSON.stringify(existsSync(fst) ? readdirSync(fst) : []));
    assert.ok(readFileSync(join(fst, hit[0]), "utf-8").includes("HEAD_MARK"));
  });
}
test("画面の末尾 600 字には HEAD_MARK が無い（切られている＝全文の file が要る理由）", () => {
  assert.ok(!fRun.stdout.includes("HEAD_MARK"), "HEAD_MARK が画面に在る（試験の前提が崩れた）");
});

// ---- **The guard judges and leaves one row** (2026-09-08. Independent review: of five exits only :383 wrote nothing to the ledger, and
//   run-guard's path depended on the tool's depth. **Look for "the good thing is there", not "the bad thing is absent"**) ----
// ---- **番人は判定して 1 行残す**（2026-09-08。独立レビュー: 5 つの出口のうち :383 だけ台帳に書かず、
//      しかも run-guard の道が器の深さで決まっていた。**「悪いものが無い」でなく「良いものが在る」で見る**）----
test("番人が判定して台帳に 1 行残す（`ci_overlap_clear`）", () => {
  const ovFr = repo(["new"]);
  const ovSt = tmp("ratchet-cid-ov-");
  const ov = node([RUNNER, "--check-overlap"], { cwd: ovFr, env: { MAYNAE_CI_ROOT: ovFr, MAYNAE_STATE_DIR: ovSt }, timeout: 60_000 });
  const rules = readRules(join(ovSt, "ci-overlap.jsonl"));
  assert.ok(ov.status === 0 && JSON.stringify(rules) === '["ci_overlap_clear"]', `rc=${ov.status} rules=${JSON.stringify(rules)} ${(ov.stdout + ov.stderr).slice(-160)}`);
});
//   **A tree with no run-guard next to the tool.** Only the tool and what it imports statically (hooks/lib,
//   packages/core/src) are copied; run-guard.mts is not. Before the fix the "not found" exit left no row (counted as judged) /
//   **run-guard が隣に無い木**を作って当てる。器と、器が静的に読み込む部品（hooks/lib・packages/core/src）だけを写し、run-guard.mts は置かない。
//   直す前は「見つからない」出口が台帳に 1 行も残さず（judged 扱い）、消えた痕跡が無かった
test("run-guard が器の隣に無ければ `ci_overlap_unjudged` を 1 行残して通す（5 つ目の出口も数える）", () => {
  const ov2 = tmp("ratchet-cid-ov2-");
  mkdirSync(join(ov2, "plugins", "vicara", "scripts"), { recursive: true });
  copyFileSync(RUNNER, join(ov2, "plugins", "vicara", "scripts", "ci_local.mts"));
  cpSync(join(PLUGIN, "hooks", "lib"), join(ov2, "plugins", "vicara", "hooks", "lib"), { recursive: true });
  //   packages/core/src whole: the tool reads content-key.ts and runner.ts (the start-of-run copy, 2026-11-21) and what they import /
  //   packages/core/src は丸ごと: 器は content-key.ts と runner.ts（走り始めの写し、2026-11-21）と、それらが読む部品を読む
  cpSync(join(ROOT, "packages", "core", "src"), join(ov2, "packages", "core", "src"), { recursive: true });
  writeFileSync(join(ov2, "ratchet.json"), '{"ci": {"stages": [{"name": "x", "kind": "no_pycache"}]}}\n', "utf-8");
  const st = tmp("ratchet-cid-ov2s-");
  const r2 = node([join(ov2, "plugins", "vicara", "scripts", "ci_local.mts"), "--check-overlap"],
    { cwd: ov2, env: { MAYNAE_CI_ROOT: ov2, MAYNAE_STATE_DIR: st }, timeout: 60_000 });
  const rules = readRules(join(st, "ci-overlap.jsonl"));
  assert.ok(r2.status === 0 && JSON.stringify(rules) === '["ci_overlap_unjudged"]', `rc=${r2.status} rules=${JSON.stringify(rules)} ${(r2.stdout + r2.stderr).slice(-200)}`);
});

//   ---- **A test stage does not disappear silently** (2026-09-13) ----
//   **The declaration's stages are bound, the test files are not.** The tool walks for `test_*.py` / `test_*.js` / `test_*.ts`
//   (`tests()` in `ci_local.mts`), so **deleting a file removes a stage and CI goes green with "37 stages / 0 failed"**. Measured
//   (2026-09-13, all tracked `.py` searched with 6 words): **there was no floor on the count.** **No hand-kept roster**: a count rots and
//   names must be edited at each addition. → **start from `git ls-files`**: the tracked test files against the list the tool picks.
//   **Deleting removes it from git too, so both shrink together** —— so **only "on the trunk but not picked up" is checked** (it rings
//   when the picking breaks). **Where git cannot be used, it does not pass silently** (family I-23): it says it cannot measure.
//   ---- **試験の段が黙って消えないこと**（2026-09-13）----
//   **段の宣言（`ratchet.json` の段）は縛られているが、試験の段は縛られていない。** 器は `test_*.py` / `test_*.js` / `test_*.ts` を歩いて拾う
//   （`ci_local.mts` の tests()）ので、**file を消すと段が 1 つ減り、CI は「37 段 / 落ちた 0 段」で緑になる。**
//   実測（2026-09-13、追跡 `.py` 全数を 6 語で探索）: **本数に床は 1 つも無かった。** **名簿を手で持たない。** 数で持つと腐り、名前で持つと足すたびに直すことになる。
//   → **`git ls-files` から起こす。** 追跡に在る試験 file と、器が拾う一覧を突き合わせる。**消せば `git` 側から消えるので、両方が同時に減る** —— だから
//   **「本線に在るのに拾われない」だけを見る**（拾い方が壊れたときに鳴る）。**`git` が使えない台では黙って通さない**（族 I-23）—— 測れないことを言う。
const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf-8", env: env() });
if (tracked.status !== 0) {
  test("本線の試験 file が、器の拾う一覧に全部在る", () => { assert.fail("git ls-files が使えない（測れない）"); });
} else {
  //   **The count (the floor's "いま N 本") is: tracked files whose basename starts with `test_` and ends in .py, .js or .ts** /
  //   **数え方（床の「いま N 本」）: 追跡下で、名前が `test_` で始まり .py・.js・.ts で終わる file**
  const tf = new Set((tracked.stdout ?? "").split("\0").filter((x) => x && basename(x).startsWith("test_")
    && (x.endsWith(".py") || x.endsWith(".js") || x.endsWith(".ts"))));
  //   **`--list` does not print test names** (only the one line `残してある試験  <tests>`; measured) → **call the tool's `tests()`
  //   directly**: borrow only "how it picks", the judgment stays here (the TS tool is loaded by node and answers JSON; the path goes
  //   after argv so the tool does not take itself for the entry) /
  //   **`--list` は試験の名前を出さない**（`残してある試験  <tests>` の 1 行だけ。実測）。→ **器の `tests()` を直に呼ぶ。** 走らせ役の中身を持たないのが器の設計なので、
  //   ここも「拾い方」だけを借りて、判定はこの試験が持つ（TS の器を node で読み込み、JSON で受ける。道は argv の後ろに置く）
  const tq = node(["--input-type=module", "-e",
    'const m = await import(new URL("file://" + process.argv[1]).href); console.log(JSON.stringify(m.tests(process.argv[2])));',
    RUNNER, ROOT], { cwd: ROOT, timeout: 60_000 });
  const [py, js] = tq.status === 0 ? (JSON.parse(tq.stdout) as [string[], string[]]) : [[], []];
  const got = new Set([...py, ...js].map((x) => relative(ROOT, x)));
  const miss = [...tf].filter((x) => !got.has(x)).sort();
  test(`**本線の試験 file が、器の拾う一覧に全部在る**（追跡 ${tf.size} 本 / 拾えた ${got.size} 本）`, () => {
    assert.ok(miss.length === 0, `拾われない ${miss.length} 本: ${JSON.stringify(miss.slice(0, 5))}。**拾い方が壊れたときに鳴る。消えたときは鳴らない**（下の床が見る）`);
  });
  //   ---- **The floor** (2026-09-13, added after the independent review's demonstration) ----
  //   **The comparison above does not catch "deleted".** Deleting from both git and disk **shrinks both sets together** (measured:
  //   tracked 32 / picked 32 → **green**). The positive control first used "keep it tracked, hide the file", **a different state from the
  //   feared break (deleting a test in a commit)**. **The floor only goes up**: raise it when a test is added (the same form as
  //   `state_max`); **when lowering it, write why tests may be fewer** (in ratchet.json). **The tree declares the floor** (2026-09-21,
  //   R1-5): **37 was the count of all of private-skills, a ratchet-only tree has 16**. It once said 33 (re-measured 2026-09-22 after
  //   codereview): 4 collection tests came on 09-15 (33 → 37) and the floor was not raised — **for 7 days, 4 tests loose**. Written in
  //   ratchet's code it is **always red in a standalone tree**: the ruler belonged to another tree (family `I-16`, reversed).
  //   **Without the field, fail** (fail-closed): removing the declaration must not remove the floor.
  //   ---- **床。**（2026-09-13。独立レビューの実演で足した）----
  //   **上の突き合わせは「消えた」を捕まえない。** 追跡からも実体からも消すと、**2 つの集合が一緒に縮む**ので差が出ない（実測: 追跡 32 / 拾えた 32 → **緑**）。
  //   こちらが当てた陽性対照は「**追跡は残して実体だけ隠す**」で、**恐れている壊れ方（commit で試験を消す）とは別の状態**を作っていた。
  //   **床は上げる一方。** 試験を足したらこの数を上げる（`state_max` と同じ形）。**下げるときは、なぜ試験を減らしてよいかを書くこと**（ratchet.json に）。
  //   ★ **床は木が宣言する。**（2026-09-21、R1-5）**37 は private-skills 全体の数**で、**ratchet だけの木は 16 本**である。
  //   ★ **もとは 33 と書いていた**（2026-09-22 に測り直した。指摘は codereview）—— **09-15 に collection の試験が 4 本足って 33 → 37 になったのに、上げていなかった**。
  //   **註は「床は上げる一方」と書いているのに、7 日間 4 本ぶん緩んでいた。** ratchet の code に直書きすると、**単独の木で必ず赤になる**
  //   —— **木の欠陥ではなく、物差しが他所の木のものだった**（族 `I-16` の裏返し）。**欄が無ければ落とす**（fail-closed）。宣言を消して床を消す形にしない。
  const floorRaw = (decl.floors ?? {}).tests;
  const floorOk = typeof floorRaw === "number" && Number.isInteger(floorRaw);
  test("**試験の本数の床を、木が宣言している**（`ratchet.json` の `floors.tests`）", () => {
    assert.ok(floorOk, `\`floors.tests\` が読めない: ${JSON.stringify(floorRaw)}。**宣言を消せば床も消える、という形にしない**（族 \`I-11\`）`);
  });
  const floor = floorOk ? (floorRaw as number) : 10 ** 9;
  test(`**試験 file の本数が床を下回らない**（いま ${tf.size} 本 / 床 ${floor}）`, () => {
    assert.ok(tf.size >= floor, `${tf.size} 本まで減った（床 ${floor}）。**段が黙って減ると、CI は「N-1 段 / 落ちた 0 段」で緑になる**`);
  });
}
