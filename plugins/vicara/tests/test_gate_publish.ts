// publish-guard's checks: before a push or a PR to the public maynae, check the tree, the commits and the PR's words (2026-12-07).
// The gate is started as Claude Code does (the payload on stdin). Nothing real is written or pushed: every repository is made here, its
// origin URL only names son-risa/maynae (nothing is fetched), and the manifest is the test's own (VICARA_OSS_MANIFEST). The publish
// settings are the test's own too (VICARA_PUBLISH_CONFIG), and so are the word lists (made-up words, 2026-12-16: the real lists live
// outside the repo).
// publish-guard の検査: 公開の maynae へ push・PR を出す前に、木・commit・PR の文を確かめる（2026-12-07）。門は Claude Code と同じく起こす。
// 本物には何も書かず何も押さない。repo はここで作り、origin の URL は son-risa/maynae を名指すだけ（取りに行かない）。名簿は試験のもの
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cannotRun, commitProblems, commitTextBlanked, dataBlanked, FLOOR, NOREPLY, prWords, publicIn } from "../hooks/publish-guard.mts";
import { NOREPLY as CONFIG_NOREPLY } from "../../../vicara/oss/publish-config.mts";
import { denyHits, homeForms, SECRET_FORMS, vicaraHits } from "../../../vicara/oss/check_oss.mts";
import { githubUrl, publicTips, sentCommits } from "../../../vicara/oss/pre-push.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "publish-guard.mts");
//   vicara's pre-push hook and its installer (2026-12-16) / vicara の pre-push フックと、入れる台本（2026-12-16）
const INSTALLER = join(PLUGIN, "..", "..", "vicara", "oss", "install-pre-push.sh");
const wk = mkdtempSync(join(tmpdir(), "pub-wk-"));
after(() => { rmSync(wk, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete process.env[k];
let seq = 0;
type Row = Record<string, unknown>;
const OK = { GIT_AUTHOR_NAME: "R", GIT_AUTHOR_EMAIL: "1+r@users.noreply.github.com", GIT_COMMITTER_NAME: "R", GIT_COMMITTER_EMAIL: "1+r@users.noreply.github.com" };
const git = (cwd: string, args: string[], env: Record<string, string> = OK) => spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8", env: { ...process.env, ...env } });

//   Made-up words for the maynae row's list (the real list lives outside the repo, 2026-12-16) / maynae の行の一覧の作り物の語
const CUST = "zub" + "ostra", COLL = "kel" + "parin", OREPO = "dor" + "vex-x";
const mList = (): string => { const f = join(wk, "maynae-words.txt"); if (!existsSync(f)) writeFileSync(f, `# 作り物\n${CUST}\n${COLL}\n${OREPO}\n`); return f; };
/** A publish config file of the test's own; the default has both floor rows, words named by env / 試験の公開の設定。既定は床の 2 行で、語は env で名指す */
const ROWS = [
  { repo: "son-risa/vicara", kind: "words", words: "$VICARA_DENY_WORDS", exclude: [] },
  { repo: "son-risa/maynae", kind: "manifest", manifest: "vicara/oss/manifest.json", public: "vicara/oss/public.json", words: "$MAYNAE_DENY_WORDS", exclude: [] },
];
function conf(rows: unknown[] = ROWS): string {
  const f = join(wk, `conf${++seq}.json`);
  writeFileSync(f, JSON.stringify({ version: 1, targets: rows }));
  return f;
}

/** A repo whose origin names `origin` with README.md pushed, and one new commit on a branch / origin を名指す repo と、枝の新しい commit 1 つ */
function repo(origin: string, readme: string, msg: string, env: Record<string, string> = OK): { d: string; man: string } {
  const d = join(wk, `r${++seq}`);
  mkdirSync(d, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", d]);
  writeFileSync(join(d, "README.md"), "# x\n");
  git(d, ["add", "-A"]); git(d, ["commit", "-qm", "base"]);
  git(d, ["remote", "add", "origin", origin]);
  git(d, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  git(d, ["switch", "-q", "-c", "b"]);
  writeFileSync(join(d, "README.md"), readme);
  git(d, ["commit", "-qam", msg], env);
  const man = join(d, "..", `man${seq}.json`);
  writeFileSync(man, JSON.stringify({ _why: ["試験"], files: { "README.md": "own" } }));
  //   Every clone gets the pre-push hook, so the floor (no_hook) does not stop the tests above it /
  //   全部の clone に pre-push フックを入れ、床（no_hook）がほかの試験を止めないようにする
  //   The list the hook must read is fixed at install (review 88e553fd L2): the tests' made-up list / フックが読む一覧は入れる時に決まる（L2）: 試験の作り物の一覧
  //   The settings the hook reads are fixed at install too (R1): the test's own rows / フックが読む設定も入れる時に決まる（R1）: 試験の行
  //   The manifest too (S2): the repo's own / 名簿も（S2）: この repo の物
  //   The maynae list too: the hook line passes only what was fixed at install (third review T2) / maynae の一覧も: フックの行は入れた時の値だけを渡す（3 巡目 T2）
  const ins = spawnSync("sh", [INSTALLER, d], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: vList(), VICARA_PUBLISH_CONFIG: conf(), VICARA_OSS_MANIFEST: man, MAYNAE_DENY_WORDS: mList() } });
  if (ins.status !== 0) throw new Error(`install-pre-push.sh: ${ins.stderr}`);
  return { d, man };
}
function run(d: string, man: string, command: string, extra: Record<string, string> = {}): { out: string; rows: Row[]; status: number | null } {
  const st = join(wk, `st${++seq}`);
  mkdirSync(join(st, "home"), { recursive: true });
  const log = join(st, "g.jsonl");
  const r = spawnSync("node", [GATE], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd: d, tool_input: { command } }),
    encoding: "utf-8", timeout: 60_000, env: { ...process.env, HOME: join(st, "home"), XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "s"),
      MAYNAE_GATE_DIR: join(st, "gate"), MAYNAE_GUARD_LOG: log, CLAUDE_PLUGIN_ROOT: PLUGIN, VICARA_OSS_MANIFEST: man, MAYNAE_LANG: "ja",
      VICARA_PUBLISH_CONFIG: conf(), MAYNAE_DENY_WORDS: mList(), ...extra } });
  const rows = existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row) : [];
  return { out: r.stdout ?? "", rows, status: r.status };
}
const blocked = (s: string) => s.includes('"deny"') || s.includes('"block"');
//   One node judges a whole table: one node per command took minutes, and dozens of targets run these tables. `main` is called as the hook
//   calls it; a crash is told apart from a stop / 表 1 つを node 1 つで判じる。1 命令ごとに node を立てると何分もかかり、何十本もの的がこの表を
//   走らせる。呼ぶのは門が呼ぶのと同じ main。落ちた回は、止めた回と分ける
//   The limit is for a whole table (213 commands: about 22 s here), so a slow machine does not turn it red / 制限時間は表 1 つの分（213 命令で約 22 秒）
const JUDGE = `import { readFileSync } from "node:fs";
const { gate, cwd, commands } = JSON.parse(readFileSync(0, "utf-8")), g = await import(gate), write = process.stdout.write.bind(process.stdout), out = [];
let said = ""; process.stdout.write = (b) => { said += b; return true; };
for (const command of commands) { said = ""; try { g.main({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd, tool_input: { command } }); out.push(said); } catch (e) { out.push("crash: " + e); } }
write(JSON.stringify(out));`;
function runAll(d: string, man: string, commands: string[], extra: Record<string, string> = {}): string[] {
  const st = join(wk, `st${++seq}`);
  mkdirSync(join(st, "home"), { recursive: true });
  const r = spawnSync("node", ["--input-type=module", "-e", JUDGE], { input: JSON.stringify({ gate: pathToFileURL(GATE).href, cwd: d, commands }),
    encoding: "utf-8", timeout: 300_000, maxBuffer: 1 << 26, env: { ...process.env, HOME: join(st, "home"), XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "s"),
      MAYNAE_GATE_DIR: join(st, "gate"), MAYNAE_GUARD_LOG: join(st, "g.jsonl"), CLAUDE_PLUGIN_ROOT: PLUGIN, VICARA_OSS_MANIFEST: man, MAYNAE_LANG: "ja",
      VICARA_PUBLISH_CONFIG: conf(), MAYNAE_DENY_WORDS: mList(), ...extra } });
  const out = JSON.parse(r.stdout || "[]") as string[];
  assert.equal(out.length, commands.length, r.stderr);
  assert.deepEqual(out.filter((o) => o.startsWith("crash: ")), [], "落ちた");
  return out;
}
const PUB = "https://github.com/son-risa/maynae.git";
//   A repo that is not public (the public vicara is checked too since 2026-12-16) / 公開でない repo（公開の vicara は 2026-12-16 から見る）
const OTHER = "https://github.com/son-risa/req-tools.git";

test("publish-guard: 公開の maynae への push は、木・commit の文・作者を確かめ、問題が無ければ通す。出さない語・noreply でない作者・名簿に無い file は止める", () => {
  const ok = repo(PUB, "# x\nclean\n", "clean change");
  const r0 = run(ok.d, ok.man, "git push -u origin b");
  const word = repo(PUB, "# x\nclean\n", "fix after the qm session said so");
  const r1 = run(word.d, word.man, "git push -u origin b");
  const who = repo(PUB, "# x\nclean\n", "clean", { ...OK, GIT_AUTHOR_EMAIL: "someone@example.co.jp" });
  const r2 = run(who.d, who.man, "git push -u origin b");
  const tree = repo(PUB, `# x\nsee ${CUST}\n`, "clean");
  const r3 = run(tree.d, tree.man, "git push -u origin b");
  const extra = repo(PUB, "# y\n", "clean");
  writeFileSync(join(extra.d, "new.md"), "x\n"); git(extra.d, ["add", "new.md"]); git(extra.d, ["commit", "-qm", "add"]);
  const r4 = run(extra.d, extra.man, "git push -u origin b");
  const bad: string[] = [];
  if (blocked(r0.out) || r0.rows.at(-1)?.rule !== "publish_clean") bad.push(`clean: ${r0.out.slice(0, 200)} ${JSON.stringify(r0.rows.at(-1))}`);
  if (!blocked(r1.out) || !r1.out.includes("qm")) bad.push(`語: ${r1.out.slice(0, 200)}`);
  if (!blocked(r2.out) || !r2.out.includes("noreply")) bad.push(`作者: ${r2.out.slice(0, 200)}`);
  //   A list word is named by its number, never itself (review 1b63ae07 F4) / 一覧の語は番号で言い、語そのものは出さない（査読 1b63ae07 F4）
  if (!blocked(r3.out) || !r3.out.includes("一覧の 1 番目の語") || r3.out.includes(CUST)) bad.push(`木: ${r3.out.slice(0, 200)}`);
  if (!blocked(r4.out) || !r4.out.includes("new.md")) bad.push(`名簿: ${r4.out.slice(0, 200)}`);
  if (![r0, r1, r2, r3, r4].every((r) => r.status === 0)) bad.push("終了値");
  assert.deepEqual(bad, []);
});

test("publish-guard: 公開の maynae への PR は、題・本文・本文の file の出さない語でも止める。下書きも見る", () => {
  const { d, man } = repo(PUB, "# x\nclean\n", "clean");
  //   The body file is named relative to the clone: the contract bundler's TMPDIR (ratchet-contract-…) may hold a listed word, and every
  //   gh argument, the file's path too, is checked / 本文の file は clone からの相対の道で渡す。束ね役の TMPDIR（ratchet-contract-…）が一覧の語を
  //   含むことがあり、gh の引数は file の道も含めて全部当てるため
  const rel = `../body${seq}.md`, body = join(d, rel);
  writeFileSync(body, `## What\nmoved from ${OREPO}\n`);
  const r1 = run(d, man, `gh pr create --draft --title "clean" --body-file ${rel}`);
  const r2 = run(d, man, `gh pr create --title "x for ${CUST}" --body "clean"`);
  writeFileSync(body, "## What\nclean\n");
  const r3 = run(d, man, `gh pr create --title "clean" --body-file ${rel}`);
  assert.ok(blocked(r1.out) && r1.out.includes("一覧の 3 番目の語") && !r1.out.includes(OREPO) && blocked(r2.out) && r2.out.includes("一覧の 1 番目の語")
    && !r2.out.includes(CUST) && !blocked(r3.out),
    `本文の file=${r1.out.slice(0, 160)} ／ 題=${r2.out.slice(0, 160)} ／ 清い=${r3.out.slice(0, 160)}`);
});

test("publish-guard: 公開の maynae でない repo（origin が別・-R が別）には口を出さない", () => {
  const other = repo(OTHER, `# x\nsee ${CUST}\n`, "qm said");
  const r1 = run(other.d, other.man, "git push -u origin b");
  const pub = repo(PUB, `# x\nsee ${CUST}\n`, "clean");
  const r2 = run(pub.d, pub.man, `gh pr create -R son-risa/req-tools --title "t" --body "b"`);
  const r3 = run(pub.d, pub.man, "git status");
  assert.ok(!blocked(r1.out) && r1.rows.at(-1)?.rule === "not_public" && !blocked(r2.out) && !blocked(r3.out),
    `別の origin=${r1.out.slice(0, 120)} ／ -R=${r2.out.slice(0, 120)} ／ status=${r3.out.slice(0, 120)}`);
});

test("publish-guard: 部品 — noreply の形・PR の題と本文の読み方・commit の問題の並べ方", () => {
  assert.ok(NOREPLY.test("40164837+son-risa@users.noreply.github.com") && NOREPLY.test("noreply@github.com") && !NOREPLY.test("info@example.co.jp"));
  assert.deepEqual(prWords(`gh pr create --title "a b" -b 'c' --body-file /x/y.md`), { inline: ["a b", "c"], files: ["/x/y.md"] });
  const { d } = repo(PUB, "# y\n", `word ${COLL} here`, { ...OK, GIT_COMMITTER_EMAIL: "x@y.z" });
  const ps = commitProblems(d, ["b", "--not", "origin/main"], (b) => denyHits("", b, [COLL]));
  assert.ok(ps.some((p) => p.includes("一覧の 1 番目の語")) && !ps.some((p) => p.includes(COLL)) && ps.some((p) => p.includes("committer")) && !ps.some((p) => p.includes("author address")), JSON.stringify(ps));
  //   Fifth review V1: a log past 1 MiB is still read (a word after 1.3 MB of filler is found), and a log that cannot be read is a problem /
  //   5 巡目の査読 V1: 1 MiB を超える log も読む（1.3 MB の詰め物の後の語も見つける）。読めない log は問題にする
  //   The message goes in from a file: 1.3 MB is past the argument limit / 文は file から渡す（1.3 MB は引数の上限を超える）
  const big = repo(PUB, "# y\n", "clean");
  const msg = join(wk, `msg${++seq}.txt`);
  writeFileSync(msg, `${`${"x".repeat(79)}\n`.repeat(16_500)}word ${COLL} here\n`);
  git(big.d, ["commit", "-q", "--allow-empty", "-F", msg]);
  const pb = commitProblems(big.d, ["b", "--not", "origin/main"], (b) => denyHits("", b, [COLL]));
  const pn = commitProblems(big.d, ["no-such-rev"], (b) => denyHits("", b, [COLL]));
  assert.ok(pb.some((p) => p.includes("一覧の 1 番目の語")) && pn.some((p) => p.includes("読めなかった")), JSON.stringify([pb.slice(0, 2), pn]));
});

test("publish-guard: 部品 — GitHub の App（名が [bot] で終わる）の noreply の作者は通し、[bot] が途中に在る名とほかの宛先は止める。門と送りのフックで同じ形を読む", () => {
  const at = (host: string): string => "@" + host, GH = "users.noreply.github.com";
  const ok = ["41898282+github-actions[bot]" + at(GH), "dependabot[bot]" + at(GH)];
  const ng = ["x[bot]" + at("example.com"), "[bot]" + at(GH), "x[bot]y" + at(GH), "x[bot][bot]" + at(GH), "x[bot]" + at(`${GH}.example.com`), "x[bot]" + at("github.com")];
  for (const re of [NOREPLY, CONFIG_NOREPLY]) assert.deepEqual([ok, ng].map((l) => l.map((a) => re.test(a))), [ok.map(() => true), ng.map(() => false)], String(re));
  //   A real commit, read the way the hook and the gate read it / 本物の commit を、フックと門と同じ読み方で
  const seen = [ok[0], ng[0]].map((a) => {
    const { d } = repo(PUB, "# y\n", "Record the run", { ...OK, GIT_AUTHOR_EMAIL: a, GIT_COMMITTER_EMAIL: "noreply" + at("github.com") });
    return commitProblems(d, ["b", "--not", "origin/main"], () => []).length;
  });
  assert.deepEqual(seen, [0, 1]);
});

test("publish-guard: 公開の点検が読めない場所から起こされたら、公開の maynae へ出すときだけ止める（ほかの repo は止めない）", () => {
  const root = join(wk, "copy", "plugins", "vicara");
  for (const sub of ["hooks", "data", "vendor"]) mkdirSync(join(root, sub), { recursive: true });
  cpSync(join(PLUGIN, "hooks", "lib"), join(root, "hooks", "lib"), { recursive: true });
  cpSync(join(PLUGIN, "vendor", "maynae"), join(root, "vendor", "maynae"), { recursive: true });
  copyFileSync(join(PLUGIN, "data", "gate_messages.json"), join(root, "data", "gate_messages.json"));
  copyFileSync(GATE, join(root, "hooks", "publish-guard.mts"));
  const { d, man } = repo(PUB, "# x\nclean\n", "clean");
  const other = repo(OTHER, "# x\nclean\n", "clean");
  const go = (dir: string) => spawnSync("node", [join(root, "hooks", "publish-guard.mts")], { input: JSON.stringify({ hook_event_name: "PreToolUse",
    tool_name: "Bash", cwd: dir, tool_input: { command: "git push -u origin b" } }), encoding: "utf-8", timeout: 60_000,
    env: { ...process.env, HOME: join(wk, "copy"), XDG_STATE_HOME: join(wk, "copy"), MAYNAE_STATE_DIR: join(wk, "copy", "s"), MAYNAE_GATE_DIR: join(wk, "copy", "g"),
      MAYNAE_GUARD_LOG: join(wk, "copy", "g.jsonl"), CLAUDE_PLUGIN_ROOT: root, VICARA_OSS_MANIFEST: man, MAYNAE_LANG: "ja" } });
  const r1 = go(d), r2 = go(other.d);
  assert.ok(blocked(r1.stdout ?? "") && (r1.stdout ?? "").includes("点検が読めない") && !blocked(r2.stdout ?? ""),
    `公開=${(r1.stdout ?? "").slice(0, 200)} ${(r1.stderr ?? "").slice(0, 200)} ／ 別=${(r2.stdout ?? "").slice(0, 120)}`);
});

// ---- The public vicara (2026-12-16) / 公開の vicara（2026-12-16） ----
//   The list outside the repo is the test's own made-up words; USER names a made-up person so that /Users/<that>/ is "the real home" /
//   repo の外の一覧は試験の作り物の語。USER に作り物の人を渡し、/Users/<その人>/ を「本物の家の道」にする
const PUBV = "https://github.com/son-risa/vicara.git";
const SHOP = "hanakoya", JOB = "口" + "コミ収集", WHO = "hanako";   // つないで作る（禁止語の天井を上げない）
const vList = (): string => { const f = join(wk, "vicara-words.txt"); if (!existsSync(f)) writeFileSync(f, `# 作り物\n${SHOP}\n\n${JOB}\n`); return f; };
const vEnv = (): Record<string, string> => ({ VICARA_DENY_WORDS: vList(), USER: WHO });
//   The stop message names a list word by its number only (review F5) / 止めた文は一覧の語を番号だけで言う（査読 F5）
const hasWord = (out: string): boolean => out.toLowerCase().includes(SHOP) || out.includes(JOB);
//   Made-up values of the real shapes, built here so no file holds one / 本物の形の作り物の値。file に置かないようにここで組む
const FAKE_KEYS = ["AKIA" + "Z".repeat(16), "ghp_" + "a".repeat(36), "xoxb-" + "1".repeat(24), "AIza" + "b".repeat(35),
  "sk-ant-" + "api03-" + "c".repeat(90), "sk-proj-" + "d".repeat(48), "-----BEGIN " + "RSA PRIVATE KEY-----"];

test("publish-guard: 公開の vicara への push は、repo の外の一覧の語・秘密の値の形・本物の家の道を木と commit の文で止め、作り物の例の道と maynae だけの語は通す", () => {
  const ok = repo(PUBV, `# x\n/Users/u/ と /home/u/ と /Users/yamadataro/x、ratchet・qm・PRM-・son-risa・${CUST}\n`, "ratchet: qm note");
  const r0 = run(ok.d, ok.man, "git push -u origin b", vEnv());
  const word = repo(PUBV, `# x\n店は ${SHOP.toUpperCase()} です\n`, "clean");
  const r1 = run(word.d, word.man, "git push -u origin b", vEnv());
  const key = repo(PUBV, `# x\nkey = ${FAKE_KEYS[0]}\n`, "clean");
  const r2 = run(key.d, key.man, "git push -u origin b", vEnv());
  const home = repo(PUBV, `# x\nsee /Users/${WHO}/projects/x\n`, "clean");
  const r3 = run(home.d, home.man, "git push -u origin b", vEnv());
  const msg = repo(PUBV, "# x\nclean\n", `from the ${JOB} work`);
  const r4 = run(msg.d, msg.man, "git push -u origin b", vEnv());
  const bad: string[] = [];
  if (blocked(r0.out) || r0.rows.at(-1)?.rule !== "publish_clean") bad.push(`通す: ${r0.out.slice(0, 300)} ${JSON.stringify(r0.rows.at(-1))}`);
  if (!blocked(r1.out) || !r1.out.includes("README.md:2: 一覧の 1 番目の語") || hasWord(r1.out)) bad.push(`語: ${r1.out.slice(0, 200)}`);
  if (!blocked(r2.out) || !r2.out.includes("AWS") || r2.out.includes(FAKE_KEYS[0])) bad.push(`秘密: ${r2.out.slice(0, 200)}`);
  if (!blocked(r3.out) || !r3.out.includes("家の道")) bad.push(`家の道: ${r3.out.slice(0, 200)}`);
  if (!blocked(r4.out) || !r4.out.includes("message line 1: 一覧の 2 番目の語") || hasWord(r4.out)) bad.push(`commit の文: ${r4.out.slice(0, 200)}`);
  if (![r0, r1, r2, r3, r4].every((r) => r.status === 0)) bad.push("終了値");
  assert.deepEqual(bad, []);
});

test("publish-guard: 公開の vicara へは、語の一覧が repo の外に無ければ止める（no_list）。-R で公開の vicara を名指す PR も題の語で止める", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const r1 = run(d, man, "git push -u origin b", { ...vEnv(), VICARA_DENY_WORDS: join(wk, "no-such-list.txt") });
  const r2 = run(d, man, "git push -u origin b", vEnv());
  const o = repo(OTHER, "# x\nclean\n", "clean");
  const r3 = run(o.d, o.man, `gh pr create -R son-risa/vicara --title "for ${SHOP}" --body "b"`, vEnv());
  const r4 = run(o.d, o.man, `gh pr create -R son-risa/vicara --title "clean" --body "b"`, vEnv());
  const bad: string[] = [];
  if (!blocked(r1.out) || r1.rows.at(-1)?.rule !== "no_list" || !r1.out.includes("no-such-list.txt")) bad.push(`一覧なし: ${r1.out.slice(0, 200)} ${JSON.stringify(r1.rows.at(-1))}`);
  if (blocked(r2.out)) bad.push(`一覧あり: ${r2.out.slice(0, 200)}`);
  if (!blocked(r3.out) || !r3.out.includes("一覧の 1 番目の語") || hasWord(r3.out) || !r3.out.includes("son-risa/vicara")) bad.push(`PR の題: ${r3.out.slice(0, 200)}`);
  if (blocked(r4.out) || r4.rows.at(-1)?.rule !== "publish_clean") bad.push(`清い PR: ${r4.out.slice(0, 200)} ${JSON.stringify(r4.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 部品 — 秘密の値の形は本物の長さの作り物にだけ当たり（試験の短い作り物には当てない）、家の道は送る機械の USER と HOME だけ", () => {
  const miss = FAKE_KEYS.filter((k) => vicaraHits(Buffer.from(`v = ${k}\n`), []).length === 0);
  const named = SECRET_FORMS.filter(([, re]) => !FAKE_KEYS.some((k) => re.test(k))).map(([n]) => n);
  const short = vicaraHits(Buffer.from("sk-ant-api03-FAKEKEYFAKEKEY0000 / AKIA1234\n"), []);
  const homes = homeForms({ USER: WHO, HOME: `/Users/${WHO}` });
  const h = (s: string) => vicaraHits(Buffer.from(s), [], homes).length;
  assert.deepEqual({ miss, named, short, real: h(`/Users/${WHO}/x`) + h(`/home/${WHO}`), fake: h("/Users/u/ /home/u/ /Users/yamadataro/x") + h(`/Users/${WHO}x/`) },
    { miss: [], named: [], short: [], real: 2, fake: 0 });
});

// ---- Review 45a2d055 (2026-12-16): where things really go, which commits, gh in every form, an empty list, full-width words ----
// ---- 査読 45a2d055（2026-12-16）: 本当の行き先・読む commit・gh のどの形も・空の一覧・全角の語 ----
const PRIV = "https://github.com/son-risa/vicara-private.git";

test("publish-guard: 行き先は送る先の URL で決める — 公開の vicara を指す remote の名前・直に書いた URL（https と git@）・pushurl・-c の差し替えは、origin が非公開でも止める", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "public", PUBV]);
  const go = (c: string) => run(d, man, c, vEnv());
  const rs: [string, ReturnType<typeof run>][] = [
    ["remote の名前", go("git push public b")],
    ["https", go("git push https://github.com/son-risa/vicara.git b")],
    ["git@", go("git push git@github.com:son-risa/vicara.git b")],
    ["-c", go(`git -c remote.origin.url=${PUBV} push origin b`)],
  ];
  const plain = go("git push origin b");
  git(d, ["config", "remote.origin.pushurl", PUBV]);
  rs.push(["pushurl", go("git push origin b")]);
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "publish_problems").map(([n, r]) => `${n}: ${r.out.slice(0, 160)}`);
  if (blocked(plain.out) || plain.rows.at(-1)?.rule !== "not_public") bad.push(`非公開の origin: ${plain.out.slice(0, 160)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 公開の repo へ送るときは、その repo の追跡 ref に無い commit を全部見る（ほかの remote に在っても外さない。追跡 ref が無ければ全部）", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", `from the ${JOB} work`);
  git(d, ["remote", "add", "private", PRIV]);
  git(d, ["update-ref", "refs/remotes/private/b", "HEAD"]);
  const r1 = run(d, man, "git push origin b", vEnv());
  const m = repo(PUB, "# x\nclean\n", "clean");
  git(m.d, ["commit", "--amend", "-qm", "clean"]);
  git(m.d, ["update-ref", "-d", "refs/remotes/origin/main"]);
  git(m.d, ["switch", "-q", "main"]); git(m.d, ["commit", "--amend", "-qm", "base from the qm session"]); git(m.d, ["switch", "-q", "b"]);
  git(m.d, ["rebase", "-q", "main"]);
  const r2 = run(m.d, m.man, "git push origin b");
  const bad: string[] = [];
  if (!blocked(r1.out) || !r1.out.includes("message line 1: 一覧の 2 番目の語")) bad.push(`ほかの remote に在る commit: ${r1.out.slice(0, 200)}`);
  if (!blocked(r2.out) || !r2.out.includes("message line 1: qm")) bad.push(`追跡 ref が無い: ${r2.out.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: gh は -R の直付け・GH_REPO・gh api の repos/ の道・pr edit と comment も見る（公開の vicara も maynae も）", () => {
  const o = repo(PRIV, "# x\nclean\n", "clean");
  const v = repo(PUBV, "# x\nclean\n", "clean");
  const go = (r: { d: string; man: string }, c: string) => run(r.d, r.man, c, vEnv());
  const stop: [string, ReturnType<typeof run>][] = [
    ["-R 直付け", go(o, `gh pr create -Rson-risa/vicara --title "for ${SHOP}" --body b`)],
    ["GH_REPO", go(o, `GH_REPO=son-risa/vicara gh pr create --title "for ${SHOP}" --body b`)],
    ["export GH_REPO", go(o, `export GH_REPO=son-risa/vicara; gh pr comment 1 --body "for ${SHOP}"`)],
    ["gh api", go(o, `gh api repos/son-risa/vicara/pulls -f title="for ${SHOP}" -f head=b`)],
    ["gh api の {owner}", go(v, `gh api repos/{owner}/{repo}/issues -f title="for ${SHOP}"`)],
    ["pr edit", go(v, `gh pr edit 1 --body "for ${SHOP}"`)],
    ["maynae の pr edit", go(o, `gh pr edit 1 -R son-risa/maynae --body "for ${CUST}"`)],
  ];
  const pass: [string, ReturnType<typeof run>][] = [
    ["清い pr edit", go(v, `gh pr edit 1 --body "clean"`)],
    ["非公開の gh api", go(o, `gh api repos/son-risa/vicara-private/pulls -f title="for ${SHOP}"`)],
  ];
  const bad = [...stop.filter(([, r]) => !blocked(r.out)).map(([n, r]) => `止まらない ${n}: ${r.out.slice(0, 160)}`),
    ...pass.filter(([, r]) => blocked(r.out)).map(([n, r]) => `止まった ${n}: ${r.out.slice(0, 160)}`)];
  assert.deepEqual(bad, []);
});

test("publish-guard: 一覧が空・# の行だけなら no_list で止める。全角で書いた語も NFKC にそろえて止める", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const empty = join(wk, "empty-words.txt"), hashes = join(wk, "hash-words.txt");
  writeFileSync(empty, ""); writeFileSync(hashes, "# a\n#b\n\n");
  const r1 = run(d, man, "git push -u origin b", { ...vEnv(), VICARA_DENY_WORDS: empty });
  const r2 = run(d, man, "git push -u origin b", { ...vEnv(), VICARA_DENY_WORDS: hashes });
  const wide = [...SHOP].map((c) => String.fromCodePoint(c.codePointAt(0)! + 0xfee0)).join("");
  const w = repo(PUBV, `# x\nsee ${wide}\n`, "clean");
  const r3 = run(w.d, w.man, "git push -u origin b", vEnv());
  const bad: string[] = [];
  for (const [n, r] of [["空", r1], ["# だけ", r2]] as const) if (!blocked(r.out) || r.rows.at(-1)?.rule !== "no_list") bad.push(`${n}: ${r.out.slice(0, 160)}`);
  if (!blocked(r3.out) || !r3.out.includes("一覧の 1 番目の語")) bad.push(`全角: ${r3.out.slice(0, 160)}`);
  assert.deepEqual(bad, []);
});

// ---- Review 29cb8ac0 (2026-12-16): read closed — wrappers, any remote word, every gh, gh's default repo ----
// ---- 査読 29cb8ac0（2026-12-16）: 閉じる向きに読む — 包み・remote の場所のどの語も・どの gh も・gh の既定の repo ----
type R = ReturnType<typeof run>;
//   Stopped by send_not_alone (review 65a318ca) / send_not_alone で止まる（査読 65a318ca）
const alone = (rs: [string, R][]): string[] => rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "send_not_alone").map(([n, r]) => `${n}: ${r.out.slice(0, 160)} ${JSON.stringify(r.rows.at(-1))}`);
const stops = (rs: [string, R][]): string[] => rs.filter(([, r]) => !blocked(r.out)).map(([n, r]) => `止まらない ${n}: ${r.out.slice(0, 160)}`);
const passes = (rs: [string, R][]): string[] => rs.filter(([, r]) => blocked(r.out)).map(([n, r]) => `止まった ${n}: ${r.out.slice(0, 160)}`);

test("publish-guard: bash -c・sh -c・eval の中の push もほどいて行き先を読む（入れ子も）。読めない命令の push は行き先を問わず止める（unreadable）", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "public", PUBV]);
  const go = (c: string) => run(d, man, c, vEnv());
  const odd = go("git push origin b 'oops");
  const elsewhere = repo(PRIV, "# x\nclean\n", "clean");
  const viaC = run(elsewhere.d, elsewhere.man, `git -C ${d} push public b`, vEnv());
  const bad = [
    ...stops([["bash -c", go("bash -c 'git push public b'")], ["sh -c", go(`sh -c "git push public b"`)], ["eval", go("eval 'git push public b'")],
      ["前に別の段", go("echo hi; bash -c 'git push public b'")], ["後ろの包み", go("git push origin b && bash -c 'git push public b'")],
      ["入れ子", go(`bash -c "sh -c 'git push public b'"`)], ["zsh -lc", go("zsh -lc 'git push public b'")], ["-C", viaC]]),
    ...passes([["非公開の包み", go("bash -c 'git push origin b'")]]),
  ];
  //   The wrapped pushes must stop because the gate read where they go, not only because it could not read them /
  //   包みの push は「読めない」でなく、行き先を読んで止める（ほどく行を外すと unreadable に落ちて緑のままだった）
  for (const [n, c] of [["eval", "eval 'git push public b'"], ["zsh -lc", "zsh -lc 'git push public b'"], ["bash -c", "bash -c 'git push public b'"]] as const) {
    const r = go(c);
    if (r.rows.at(-1)?.rule === "unreadable") bad.push(`読まずに止めた ${n}: ${JSON.stringify(r.rows.at(-1))}`);
  }
  if (!blocked(odd.out) || odd.rows.at(-1)?.rule !== "unreadable") bad.push(`読めない: ${odd.out.slice(0, 160)} ${JSON.stringify(odd.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 素の commit の文の中の push・フック・GIT_DIR の語では止めない。文の外の送りと、置換や繋いだ語の中の送りは止める（2026-12-19）", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "public", PUBV]);
  const go = (c: string) => run(d, man, c, vEnv());
  const bad = [
    ...passes([["二重の引用", go('git commit -qm "the git push guard reads hooks/pre-push, install-pre-push.sh and GIT_DIR"')],
      ["一重の引用", go("git commit -q -m 'git push public b; GIT_CONFIG_COUNT=1'")],
      ["--message=", go("git commit -q --message='git push --no-verify public b'")],
      ["-am と 2 つの -m", go("git -C . commit -am 'a' -m \"git push public b\"")]]),
    ...stops([["文の外の送り", go('git commit -qm "x" && git push public b')],
      ["置換の中の送り", go('git commit -qm "$(git push public b)"')],
      ["繋いだ語の中の送り", go("git commit -qm 'a'\"$(git push public b)\"")],
      ["包みの中の後ろの送り", go("bash -c 'git commit -m \"x\"; git push public b'")],
      ["commit でない段の引用", go("git log -1 'git push public b'")],
      //   The commit words inside another quote, a message, $'…' or a heredoc must not blank a real send (review eb07cbdc F1) /
      //   別の引用・文・$'…'・heredoc の中の commit の字で、本物の送りを空白にしない（査読 eb07cbdc F1）
      ["引用の中の commit の字", go("echo 'git commit -m ' ; git push public b ; echo ' done'")],
      ["文の中の commit の字", go("git commit -m \"git commit -m '\" ; git push public b ; echo \"' x\"")],
      ["$'…' の中の \\'", go("git commit -m $'a\\' -m ' ; git push public b ; echo ' z'")],
      ["heredoc の中の commit の字", go("cat <<'E'\ngit commit -m '\nE\ngit push public b\necho ' x'")],
      //   A commit step written as words for another shell: the step is not a git commit, so its quoted word stays (review 044f4b1e F4) /
      //   別のシェルへ渡す語として書いた commit: 段は git の commit でないので、引用の語は残す（査読 044f4b1e F4）
      ["echo で sh へ渡す", go("echo git commit -m '; git push public b' | sh")],
      ["printf で bash へ渡す", go("printf '%s\\n' git commit -m '; git push public b' | bash")]]),
  ];
  assert.deepEqual(bad, []);
  //   The blanked command keeps its length and newlines; only the message text goes / 空白にした命令は長さと改行を保ち、文の中身だけ消える
  const c = "git commit -m 'a\nb push' && git push x";
  const b = commitTextBlanked(c);
  assert.equal(b.length, c.length);
  assert.equal(b, "git commit -m ' \n" + " ".repeat("b push".length) + "' && git push x");
  assert.equal(commitTextBlanked('git commit -m "a\\" push"'), 'git commit -m "a\\" push"');
  assert.equal(commitTextBlanked("git commit -m 'unclosed push"), "git commit -m 'unclosed push");
});

test("publish-guard: 査読の記録の道具の --inputs・--note の素の文の中の push・フック・GIT_DIR の語では止めない。ほかの node の台本の文、文の外の送り、置換の中の送りは止める（2026-12-19）", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "public", PUBV]);
  const go = (c: string) => run(d, man, c, vEnv());
  const R = "node packages/core/bin/review-record.ts --by peer";
  const bad = [
    ...passes([["--inputs の二重の引用", go(`${R} --inputs "the git push guard, hooks/pre-push and GIT_DIR"`)],
      ["--note の一重の引用", go(`${R} --note 'git push public b; GIT_CONFIG_COUNT=1'`)],
      ["別の置き場の道具", go("node ~/.claude/plugins/local/vicara/packages/core/bin/review-record.ts --inputs 'git push public b'")]]),
    ...stops([["ほかの node の台本", go("node scripts/run.ts --inputs 'git push public b'")],
      ["node -e の中の送り", go("node -e \"git push public b\" review-record.ts")],
      //   The step is node, but its script is -e that runs the last argument; a later `node review-record.ts` word must not blank it (review c0fed207 F1) /
      //   段は node でも台本は最後の引数を走らせる -e。後ろの `node review-record.ts` の語で空白にしない（査読 c0fed207 F1）
      //   A step whose head is a variable named node, set to eval (review 3fa32532 F2) / 頭が eval を入れた node という名の変数の段（査読 3fa32532 F2）
      ["$node の段", go("node=eval; $node review-record.ts --note '; git push public b'")],
      ["node -e の後ろの記録の道具の字",go("node -e \"require('child_process').execSync(process.argv.at(-1))\" node review-record.ts --note 'git push public b'")],
      ["文の外の送り", go(`${R} --note "x" && git push public b`)],
      ["置換の中の送り", go(`${R} --note "$(git push public b)"`)],
      ["ほかの旗の文", go(`${R} --by "git push public b"`)],
      ["echo で sh へ渡す", go("echo node review-record.ts --note '; git push public b' | sh")]]),
  ];
  assert.deepEqual(bad, []);
});

test("publish-guard: remote でない語にも insteadOf を当て、user の無い host:owner/repo も URL として読む", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const r1 = go(`git -c url.${PUBV}.insteadOf=foo push foo b`);
  git(d, ["config", "url.https://github.com/son-risa/.insteadOf", "pub:"]);
  const r2 = go("git push pub:vicara b");
  const r3 = go("git push github.com:son-risa/vicara.git b");
  assert.deepEqual(stops([["-c の insteadOf", r1], ["設定の insteadOf", r2], ["host:", r3]]), []);
});

test("publish-guard: 行き先が公開の repo の gh は、サブコマンドを問わず語と名指した file を全部当てる。graphql はいつも当てる。読めない gh は止める", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const notes = join(wk, "notes.md");
  writeFileSync(notes, `about ${SHOP}\n`);
  const odd = go("gh pr comment 1 -R son-risa/vicara --body 'oops");
  const bad = [
    ...stops([["issue create", go(`gh issue create -R son-risa/vicara --title "for ${SHOP}" --body b`)],
      ["release --notes", go(`gh release create v1 -R son-risa/vicara --notes "${SHOP}"`)],
      ["release --notes-file", go(`gh release create v1 -R son-risa/vicara --notes-file ${notes}`)],
      ["pr review", go(`gh pr review 1 -R son-risa/vicara --approve --body "${SHOP}"`)],
      ["pr merge", go(`gh pr merge 1 -R son-risa/vicara --squash --body "${SHOP}"`)],
      ["api graphql", go(`gh api graphql -f query='mutation { x(title:"${SHOP}") }'`)]]),
    ...passes([["非公開の issue", go(`gh issue create -R son-risa/req-tools --title "for ${SHOP}" --body b`)],
      ["清い release", go(`gh release create v1 -R son-risa/vicara --notes "clean"`)]]),
  ];
  if (!blocked(odd.out) || odd.rows.at(-1)?.rule !== "unreadable") bad.push(`読めない gh: ${odd.out.slice(0, 160)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: -R の無い gh は gh の既定の repo で行き先を読む（gh-resolved、無ければ upstream・github・origin の順）", () => {
  const go = (r: { d: string; man: string }) => run(r.d, r.man, `gh pr create --title "for ${SHOP}" --body b`, vEnv());
  const a = repo(PRIV, "# x\nclean\n", "clean");
  git(a.d, ["remote", "add", "upstream", PUBV]);
  const b = repo(PUBV, "# x\nclean\n", "clean");
  git(b.d, ["remote", "add", "upstream", PRIV]);
  const c = repo(PRIV, "# x\nclean\n", "clean");
  git(c.d, ["remote", "add", "upstream", OTHER]);
  git(c.d, ["remote", "add", "pub", PUBV]);
  git(c.d, ["config", "remote.pub.gh-resolved", "base"]);
  assert.deepEqual([...stops([["upstream が公開", go(a)], ["gh-resolved が公開", go(c)]]), ...passes([["upstream が非公開（origin は公開）", go(b)]])], []);
});

// ---- The publish settings (2026-12-16): .vicara/publish.json per repo, the floor in the gate ----
// ---- 公開の設定（2026-12-16）: repo ごとの .vicara/publish.json と、門の中の床 ----
/** Commit a .vicara/publish.json into a test repo / 試験の repo に設定を commit する */
function ownConf(d: string, rows: unknown[] | string): void {
  mkdirSync(join(d, ".vicara"), { recursive: true });
  writeFileSync(join(d, ".vicara", "publish.json"), typeof rows === "string" ? rows : JSON.stringify({ version: 1, targets: rows }));
  git(d, ["add", "-A"]); git(d, ["commit", "-qm", "settings"]);
}

test("publish-guard: 床の名（公開の maynae・vicara）は、設定に行が無ければ止める（no_config）。行を消しても、設定が空でも開かない", () => {
  const m = repo(PUB, "# x\nclean\n", "clean");
  const v = repo(PUBV, "# x\nclean\n", "clean");
  const onlyV = conf([ROWS[0]]), empty = conf([]);
  const rs: [string, R][] = [
    ["maynae の行を消した", run(m.d, m.man, "git push -u origin b", { ...vEnv(), VICARA_PUBLISH_CONFIG: onlyV })],
    ["空の設定", run(v.d, v.man, "git push -u origin b", { ...vEnv(), VICARA_PUBLISH_CONFIG: empty })],
    ["空の設定の PR", run(m.d, m.man, `gh pr create -R son-risa/maynae --title t --body b`, { ...vEnv(), VICARA_PUBLISH_CONFIG: empty })],
  ];
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "no_config" || !r.out.includes("publish.json"))
    .map(([n, r]) => `${n}: ${r.out.slice(0, 200)} ${JSON.stringify(r.rows.at(-1))}`);
  const kept = run(v.d, v.man, "git push -u origin b", { ...vEnv(), VICARA_PUBLISH_CONFIG: onlyV });
  if (blocked(kept.out) || kept.rows.at(-1)?.rule !== "publish_clean") bad.push(`残した行: ${kept.out.slice(0, 200)}`);
  assert.deepEqual({ bad, floor: [...FLOOR].sort() }, { bad: [], floor: ["son-risa/maynae", "son-risa/vicara"] });
});

test("publish-guard: 送る木の設定は commit 済みの物だけを読む。作業木だけの書き換え・壊れた JSON・知らない kind・repo の中の語の道は止める（bad_config）", () => {
  const go = (d: string, man: string) => run(d, man, "git push -u origin b", vEnv());
  const row = { repo: "son-risa/vicara", kind: "words", words: "$VICARA_DENY_WORDS", exclude: [] };
  const wt = repo(PUBV, "# x\nclean\n", "clean");
  ownConf(wt.d, [row]);
  const before = go(wt.d, wt.man);
  writeFileSync(join(wt.d, ".vicara", "publish.json"), JSON.stringify({ version: 1, targets: [] }));
  const edited = go(wt.d, wt.man);
  const cases: [string, unknown[] | string][] = [
    ["壊れた JSON", "{ not json"],
    ["知らない kind", [{ ...row, kind: "loose" }]],
    ["repo の中の語の道", [{ ...row, words: "vicara/oss/words.txt" }]],
    ["家の道を直に", [{ ...row, words: "/Users/x/words.txt" }]],
  ];
  const bad: string[] = [];
  if (blocked(before.out) || before.rows.at(-1)?.rule !== "publish_clean") bad.push(`commit 済み: ${before.out.slice(0, 200)}`);
  if (!blocked(edited.out) || edited.rows.at(-1)?.rule !== "bad_config" || !edited.out.includes("HEAD")) bad.push(`作業木だけ: ${edited.out.slice(0, 200)}`);
  for (const [n, rows] of cases) {
    const r0 = repo(PUBV, "# x\nclean\n", "clean");
    ownConf(r0.d, rows);
    const r = go(r0.d, r0.man);
    if (!blocked(r.out) || r.rows.at(-1)?.rule !== "bad_config") bad.push(`${n}: ${r.out.slice(0, 200)} ${JSON.stringify(r.rows.at(-1))}`);
  }
  //   A broken config in a repo that does not send to a public name does not stop it / 公開へ出さない repo の壊れた設定は止めない
  const o = repo(OTHER, "# x\nclean\n", "clean");
  ownConf(o.d, "{ not json");
  const other = go(o.d, o.man);
  if (blocked(other.out) || other.rows.at(-1)?.rule !== "not_public") bad.push(`公開でない: ${other.out.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 床の外の名でも、送る木の設定に行が在れば点検を走らせる（語・exclude の道）。行の無い名には口を出さない", () => {
  const ACME = "https://github.com/acme-x/thing.git";
  const row = { repo: "acme-x/thing", kind: "words", words: "$VICARA_DENY_WORDS", exclude: ["secret/"] };
  const go = (d: string, man: string) => run(d, man, "git push -u origin b", vEnv());
  const ok = repo(ACME, "# x\nclean\n", "clean"); ownConf(ok.d, [row]);
  const word = repo(ACME, `# x\nsee ${SHOP}\n`, "clean"); ownConf(word.d, [row]);
  const ex = repo(ACME, "# x\nclean\n", "clean"); ownConf(ex.d, [row]);
  mkdirSync(join(ex.d, "secret")); writeFileSync(join(ex.d, "secret", "a.md"), "x\n"); git(ex.d, ["add", "-A"]); git(ex.d, ["commit", "-qm", "add"]);
  const none = repo(ACME, `# x\nsee ${SHOP}\n`, "clean");
  const [r0, r1, r2, r3] = [go(ok.d, ok.man), go(word.d, word.man), go(ex.d, ex.man), go(none.d, none.man)];
  const bad: string[] = [];
  if (blocked(r0.out) || r0.rows.at(-1)?.rule !== "publish_clean") bad.push(`清い: ${r0.out.slice(0, 200)} ${JSON.stringify(r0.rows.at(-1))}`);
  if (!blocked(r1.out) || !r1.out.includes("一覧の 1 番目の語") || !r1.out.includes("acme-x/thing")) bad.push(`語: ${r1.out.slice(0, 200)}`);
  if (!blocked(r2.out) || !r2.out.includes("secret/a.md")) bad.push(`exclude: ${r2.out.slice(0, 200)}`);
  if (blocked(r3.out) || r3.rows.at(-1)?.rule !== "not_public") bad.push(`行の無い名: ${r3.out.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

//   Review 1b63ae07 F1, F5: a sending tree's committed row for a floor name used to win over the gate's row, so a row with exclude [] or
//   another word list dropped the gate's exclude paths. Now the gate's row is the row; the sending tree may only add exclude paths /
//   査読 1b63ae07 F1・F5: 送る木が commit した床の名の行が門の側の行より先に勝ち、exclude [] や別の語の一覧の行で門の側の exclude が外れた。
//   いまは門の側の行が正。送る木は exclude を足すことしかできない
test("publish-guard: 床の名の行は門の側の設定だけを正とし、送る木の行は exclude を足すことにだけ使う。違う語の一覧・kind や、repo の中を指す語の一覧は止める（bad_config）", () => {
  const gateRow = { ...ROWS[0], exclude: ["secret/"] };
  const env = (o: Record<string, string> = {}) => ({ ...vEnv(), VICARA_PUBLISH_CONFIG: conf([gateRow, ROWS[1]]), ...o });
  const withSecret = (rows: unknown[] | null): { d: string; man: string } => {
    const r = repo(PUBV, "# x\nclean\n", "clean");
    mkdirSync(join(r.d, "secret")); writeFileSync(join(r.d, "secret", "a.md"), "x\n"); git(r.d, ["add", "-A"]); git(r.d, ["commit", "-qm", "add"]);
    if (rows) ownConf(r.d, rows);
    return r;
  };
  const bad: string[] = [];
  //   The sending tree's row with exclude []: the gate's exclude still holds / 送る木の行が exclude []: 門の側の exclude は効いたまま
  const a = withSecret([{ ...ROWS[0], exclude: [] }]);
  const ra = run(a.d, a.man, "git push -u origin b", env());
  if (!blocked(ra.out) || !ra.out.includes("secret/a.md")) bad.push(`exclude []: ${ra.out.slice(0, 200)} ${JSON.stringify(ra.rows.at(-1))}`);
  //   Another word list or kind: bad_config, with the reason / 別の語の一覧・kind: 理由つきで bad_config
  for (const [n, row] of [["別の語の一覧", { ...ROWS[0], words: "$OTHER_WORDS" }], ["kind を manifest に", { ...ROWS[1], repo: "son-risa/vicara" }]] as const) {
    const r = repo(PUBV, "# x\nclean\n", "clean"); ownConf(r.d, [row]);
    const o = run(r.d, r.man, "git push -u origin b", env({ OTHER_WORDS: vList() }));
    if (!blocked(o.out) || o.rows.at(-1)?.rule !== "bad_config" || !o.out.includes("exclude")) bad.push(`${n}: ${o.out.slice(0, 200)} ${JSON.stringify(o.rows.at(-1))}`);
  }
  //   A floor name the gate has no row for: no_config even when the sending tree has one / 門の側に行の無い床の名は、送る木に行が在っても no_config
  const c = repo(PUBV, "# x\nclean\n", "clean"); ownConf(c.d, [ROWS[0]]);
  const rc = run(c.d, c.man, "git push -u origin b", env({ VICARA_PUBLISH_CONFIG: conf([ROWS[1]]) }));
  if (!blocked(rc.out) || rc.rows.at(-1)?.rule !== "no_config") bad.push(`門の側に行が無い: ${rc.out.slice(0, 200)} ${JSON.stringify(rc.rows.at(-1))}`);
  //   Adding an exclude path from the sending tree tightens / 送る木から exclude を足すのは締める
  const d = repo(PUBV, "# x\nclean\n", "clean");
  mkdirSync(join(d.d, "extra")); writeFileSync(join(d.d, "extra", "b.md"), "x\n"); git(d.d, ["add", "-A"]); git(d.d, ["commit", "-qm", "add"]);
  ownConf(d.d, [{ ...ROWS[0], exclude: ["extra/"] }]);
  const rd = run(d.d, d.man, "git push -u origin b", env());
  if (!blocked(rd.out) || !rd.out.includes("extra/b.md")) bad.push(`exclude を足す: ${rd.out.slice(0, 200)} ${JSON.stringify(rd.rows.at(-1))}`);
  //   F5: a `~/…` word list that lands inside the sending tree / F5: `~/…` の語の一覧が送る木の中に落ちる
  const e = repo(PUBV, "# x\nclean\n", "clean");
  copyFileSync(vList(), join(e.d, "words.txt"));
  const homeRow = { ...ROWS[0], words: `~/${e.d.split("/").at(-1)}/words.txt` };
  const re = run(e.d, e.man, "git push -u origin b", env({ VICARA_PUBLISH_CONFIG: conf([homeRow, ROWS[1]]), HOME: dirname(e.d) }));
  if (!blocked(re.out) || re.rows.at(-1)?.rule !== "bad_config" || !re.out.includes("repo の中")) bad.push(`repo の中の一覧: ${re.out.slice(0, 200)} ${JSON.stringify(re.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 部品 — 公開の名の正規表現は呼ぶたびに新しく、名の続きには当てない", () => {
  const re = publicIn(FLOOR);
  const a = re.test("gh api x son-risa/vicara y"), b = publicIn(FLOOR).test("gh api x son-risa/vicara y");
  assert.deepEqual({ a, b, longer: publicIn(FLOOR).test("son-risa/vicara-private"), upper: publicIn(FLOOR).test("Son-Risa/Maynae") },
    { a: true, b: true, longer: false, upper: true });
});

// ---- Review 89872653 (2026-12-16): readable shapes are an allow list; one unread send stops the command ----
// ---- 査読 89872653（2026-12-16）: 読める形は許す一覧。読めない送りが 1 つでも在れば命令ごと止める ----
test("publish-guard: 読める形は許す一覧で判じる。一覧に無い前置き・変数の remote・alias・subtree の送りは止め、読める送りが在っても通さない", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "public", PUBV]);
  const go = (c: string) => run(d, man, c, vEnv());
  const al = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(al.d, ["remote", "add", "public", PUBV]);
  git(al.d, ["config", "alias.p", "push"]);
  const viaAlias = run(al.d, al.man, "git p public b", vEnv());
  const bad = stops([["-o pipefail", go("bash -o pipefail -c 'git push public b'")],
    ["sudo の後", go("git push origin b && sudo -u x bash -c 'git push public b'")],
    ["timeout の後", go("git push origin b && timeout 60 bash -c 'git push public b'")],
    ["env -i の後", go("git push origin b && env -i bash -c 'git push public b'")],
    ["nice の後", go("git push origin b && nice bash -c 'git push public b'")],
    ["xargs", go("echo public | xargs -I{} git push {} b")],
    ["-c の alias", go("git -c alias.p=push p public b")],
    ["設定の alias", viaAlias],
    ["subtree", go("git subtree push --prefix=. public b")],
    ["変数の remote", go("for r in public; do git push $r b; done")],
    ["変数の remote（頭の段）", go("R=public; git push $R b")],
    //   Off the list, even when the wrapped send goes to a private repo / 一覧に無い前置きは、包んだ送りが非公開でも止める
    ["env -i の包み（非公開）", go("env -i bash -c 'git push origin b'")],
    ["sudo の包み（非公開）", go("sudo -u x bash -c 'git push origin b'")]]);
  //   In a clone with a public remote the send cannot surely be told private, and a wrapper other than `bash -c '<text>'` stops (review N1) /
  //   公開の remote のある clone では確かに非公開と判じられず、`bash -c '<文>'` でない包みは止まる（査読 N1）
  bad.push(...alone([["-o pipefail の包み（非公開）", go("bash -o pipefail -c 'git push origin b'")]]));
  const r = go("git push origin b && sudo -u x bash -c 'git push public b'");
  if (r.rows.at(-1)?.rule !== "unreadable") bad.push(`読める送りの後の読めない送り: ${JSON.stringify(r.rows.at(-1))}`);
  //   Stopped as unreadable, before send_not_alone would (review 65a318ca: the second guard must not hide the first) /
  //   send_not_alone より前に、読めないとして止まる（査読 65a318ca: 2 つ目の守りが 1 つ目を隠さない）
  for (const c of ["for r in public; do git push $r b; done", "R=public; git push $R b", "env -i bash -c 'git push origin b'"]) {
    const x = go(c);
    if (x.rows.at(-1)?.rule !== "unreadable") bad.push(`読めないで止まらない ${c}: ${JSON.stringify(x.rows.at(-1))}`);
  }
  assert.deepEqual(bad, []);
});

test("publish-guard: pushInsteadOf も url・pushurl と同じに git の設定と命令の -c から読む", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const r1 = go(`git -c url.${PUBV}.pushInsteadOf=foo push foo b`);
  git(d, ["config", `url.${PUBV}.pushInsteadOf`, "zz"]);
  const r2 = go("git push zz b");
  assert.deepEqual(stops([["-c の pushInsteadOf", r1], ["設定の pushInsteadOf", r2]]), []);
});

test("publish-guard: 公開の repo への gh の標準入力の本文（--body-file -・--input -）は読めないとして止め、包みの頭の GH_REPO は中の gh に渡す", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const bad = [
    ...stops([["--body-file -", go(`printf '${SHOP}' | gh issue create -R son-risa/vicara --title t --body-file -`)],
      ["--input -", go("echo x | gh api repos/son-risa/vicara/issues --input -")],
      ["包みの頭の GH_REPO", go(`GH_REPO=son-risa/vicara bash -c 'gh issue create --title "${SHOP}" --body b'`)]]),
    ...passes([["非公開の --body-file -", go("printf x | gh issue create -R son-risa/req-tools --title t --body-file -")]]),
  ];
  assert.deepEqual(bad, []);
});

test("publish-guard: 公開の repo への gh の、送り先を指す -R の値と、文を出さない呼び出し（pr list・view・checks、run list・view・watch、repo view・list）は一覧の語に当てない", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  //   The list holds the name of the public repo itself / 一覧に、公開の repo の名前そのものが在る
  const pub = repo(PUBV, "# x\nclean\n", "clean");
  const list = join(d, "..", "own-name.txt"); writeFileSync(list, `son-risa/vicara\n${SHOP}\n`);
  const go = (c: string) => run(d, man, c, { ...vEnv(), VICARA_DENY_WORDS: list });
  assert.deepEqual([
    ...passes([["一覧", go("gh pr list -R son-risa/vicara --state all --limit 3")], ["確かめ", go("gh pr checks 3 --repo=son-risa/vicara")],
      ["走行", go("gh run view 5 -Rson-risa/vicara --log")], ["公開の clone の中で repo を見る", run(pub.d, pub.man, "gh repo view son-risa/vicara --json visibility", { ...vEnv(), VICARA_DENY_WORDS: list })], ["検索の語", go(`gh pr list -R son-risa/vicara --search '${SHOP}'`)], ["文は清い", go("gh issue create -R son-risa/vicara --title t --body b")]]),
    ...stops([["文の中の名前", go("gh issue create -R son-risa/vicara --title t --body 'see son-risa/vicara'")],
      ["2 つ目の -R に語", go(`gh issue create -R '${SHOP}' -R son-risa/vicara --title t --body b`)],
      ["前に語のある list", go(`gh --hostname '${SHOP}' pr list -R son-risa/vicara`)],
      ["pr comment", go(`gh pr comment 3 -R son-risa/vicara --body '${SHOP}'`)]]),
  ], []);
});

test("publish-guard: 公開の repo を読むだけの gh api（GET で、欄も入力も無い）は、道の repo の名を一覧の語に当てない。道の残りと、送る形は当てる", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const list = join(d, "..", "own-name-api.txt"); writeFileSync(list, `son-risa/vicara\n${SHOP}\n`);
  const go = (c: string) => run(d, man, c, { ...vEnv(), VICARA_DENY_WORDS: list });
  const P = "repos/son-risa/vicara";
  assert.deepEqual([
    ...passes([["素の道", go(`gh api ${P}`)], ["頭の /", go(`gh api /${P}/pulls/3`)], ["問い合わせの字", go(`gh api '${P}/pulls?state=all&per_page=5'`)],
      ["絞り", go(`gh api ${P}/pulls --jq '.[] | {number, title}' --paginate`)], ["短い絞り", go(`gh api -q .name ${P}`)],
      ["GET と名指す", go(`gh api -X GET ${P}/branches`)], ["= の GET", go(`gh api --method=GET ${P}/branches`)],
      ["file へ書く", go(`gh api ${P}/pulls > out.json 2>/dev/null`)], ["誤りも同じ所へ", go(`gh api ${P}/pulls 2>&1`)], ["大文字違い", go("gh api repos/Son-Risa/Vicara/pulls")], ["読むだけが 2 つ", go(`gh api ${P}/pulls && gh api ${P}/issues`)], ["道の問い合わせ", go(`cd x && gh api ${P}/pulls?state=all --jq '.[] | {number, title}' 2>&1 | head -5`)]]),
    ...stops([["欄", go(`gh api ${P}/issues -f title=t`)], ["直付けの欄", go(`gh api ${P}/issues -ftitle=t`)], ["長い欄", go(`gh api ${P}/issues --raw-field title=t`)],
      ["ほかの方法", go(`gh api -X DELETE ${P}/git/refs/heads/b`)], ["長い方法", go(`gh api --method=PATCH ${P}`)], ["直付けの方法", go(`gh api -XPOST ${P}/forks`)],
      ["見出し", go(`gh api -H 'X-HTTP-Method-Override: PATCH' ${P}`)], ["入力", go(`gh api ${P}/issues --input README.md`)],
      ["道の残りに語", go(`gh api '${P}/contents/${SHOP}'`)], ["絞りに語", go(`gh api ${P} --jq '"${SHOP}"'`)],
      ["道が 2 つ", go(`gh api ${P} repos/son-risa/maynae`)], ["旗が先", go(`gh --hostname github.com api ${P}`)],
      //   The review of d55b37fc: a `-R` that is a value, and words the shell opens, hid the sending flags / 査読: 値の -R と、シェルが開く語に送る旗が隠れた
      ["値の -R の後の欄", go(`gh api ${P}/issues -t -R -f title=t`)], ["値の -R の後の方法", go(`gh api ${P}/issues -t -R -X POST`)], ["値の --repo の後の入力", go(`gh api ${P}/issues --template --repo --input README.md`)],
      ["波括弧", go(`gh api ${P}/issues -q {.,-f,title=t}`)], ["= の波括弧", go(`gh api ${P}/issues --jq={.,-ftitle=t}`)], ["転送の先の波括弧", go(`gh api ${P}/issues >{a,-ftitle=t}`)],
      ["変数", go(`gh api ${P}/issues -q $X`)], ["二重引用の変数", go(`gh api ${P}/issues -q "$@"`)], ["glob", go(`gh api ${P}/issues -q *`)],
      ["註の引用符に隠す", go(`: # it's\ngh api ${P}/issues -q {.,-f,title=t} # it's`)],
      //   The review of 950f12bd: a plain read in front let a hidden stage through / 査読: 前に置いた読むだけの段が、隠れた段まで通した
      ["前の読みと包み", go(`gh api ${P}/issues; bash -c 'gh api ${P}/issues -q {.,-f,title=t}'`)], ["前の読みと eval", go(`gh api ${P}/issues; eval 'gh api ${P}/issues -q $X'`)],
      ["前の読みと引用の gh", go(`gh api ${P}/issues; "gh" api ${P}/issues -q {.,-f,title=t}`)], ["前の読みと引用の api", go(`gh api ${P}/issues && gh "api" ${P}/issues -q {.,-f,title=t}`)],
      ["前の読みと逃がした gh", go(`gh api ${P}/issues; \\gh api ${P}/issues -q {.,-f,title=t}`)], ["前の読みと行の継ぎ", go(`gh api ${P}/issues; gh \\\napi ${P}/issues -q {.,-f,title=t}`)],
      ["; に付いた註", go(`gh api ${P}/issues;#it's\ngh api ${P}/issues -q {.,-f,title=t} #it's`)],
      ["配列の中の見せかけ", go(`a=(\ngh api ${P}/issues\n); gh api ${P}/issues; bash -c 'gh api ${P}/issues -q {.,-f,title=t}'`)],
      //   The review of 9b79c0f2: characters two readers of a command split on / 査読: 命令の読み手どうしで読みが割れる字
      ["語の中の #", go(`echo a#; gh api ${P}/issues\n"gh" api ${P}/issues -q {.,-f,title=t}`)], ["全角の空白", go(`gh\u3000api ${P}/issues; "gh" api ${P}/issues -q {.,-f,title=t}`)],
      ["NBSP", go(`gh api\u00a0${P}/issues; "gh" api ${P}/issues -q {.,-f,title=t}`)], ["逆引用符", go(`: \`\ngh api ${P}/issues\n\`; "gh" api ${P}/issues -q {.,-f,title=t}`)],
      ["$ の引用", go(`gh api ${P}/issues; : $'\\''; "gh" api ${P}/issues -q {.,-f,title=t} #'`)],
      //   The review of bfd726e3: a decoy step made the counts match; nothing is counted now / 査読: 見せかけの段で数を合わせた。もう数えない
      ["引用の中の <<", go(`: '<<E'\ngh api x\nE\n"gh" api ${P}/issues -q $X`)], ["<< に隠した送り", go(`gh api ${P}/issues; : '<<E'\n"gh" api ${P}/issues -f title=t\nE`)],
      ["代入に付いた転送", go(`A=1>o gh api x; "gh" api ${P}/issues -q $X`)], ["引用した代入の名", go(`"a-b"=1 gh api x; "gh" api ${P}/issues -q $X`)],
      ["区切りに付いた転送", go(`"gh" api ${P}/issues -q $X\n: >;gh api x`)], ["ほかの段の変数", go(`cd "$HOME" && gh api ${P}/pulls`)],
      //   The review of 92153f75: a redirect right after a flag that takes a value / 査読: 値を取る旗のすぐ後の転送
      ["値の所の 2>", go(`gh api ${P}/issues -q 2>o -q -ftitle=t`)], ["値の所の 1>", go(`gh api ${P}/issues -q 1>o -q -ftitle=t`)], ["--cache の後の 2>", go(`gh api ${P}/issues --cache 2>/dev/null -q -ftitle=t`)],
      ["-t の後の 2>&1", go(`gh api ${P}/issues -t 2>&1 -q -ftitle=t`)], ["値の所の >旗", go(`gh api ${P}/issues -q >--silent -q -ftitle=t`)], ["引用した数の後の転送", go(`gh api ${P}/issues -q '2' > o -q -ftitle=t`)],
      ["引用した > の後の欄", go(`gh api ${P}/issues '>' -ftitle=t`)],
      ["echo の見せかけ", go(`echo gh api ${P}/issues; bash -c 'gh api ${P}/issues -q {.,-f,title=t}'`)]]),
  ], []);
});

test("publish-guard: 公開の repo への gh の文の file が無いか、同じ命令の別の段が書くなら、読めないとして止める（unread_file）", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  writeFileSync(join(d, "ok.md"), "clean\n");
  const go = (c: string) => run(d, man, c, vEnv());
  const G = "gh pr create -R son-risa/vicara --title t", doc = "cat > b.md <<'EOF'\nsome text\nEOF\n";
  const bad: string[] = [];
  for (const [n, c] of [["書いて出す", `${doc}${G} --body-file b.md`], ["書いて = で出す", `${doc}${G} --body-file=b.md`], ["書いて -F", `${doc}${G} -F b.md`],
    ["書いて -F の直付け", `${doc}${G} -Fb.md`], ["無い file", `${G} --body-file none.md`], ["変数の道", `${G} --body-file $S/b.md`],
    ["在る file を書き直す", `echo x > ok.md; ${G} --body-file ok.md`], ["在る file を sed で直す", `sed -i '' s/a/b/ ok.md && ${G} --body-file ok.md`],
    ["在る file へ写す", `cp x.md ok.md && ${G} --body-file ${d}/ok.md`], ["gh api の欄の file", "gh api repos/son-risa/vicara/issues -F body=@none.md"],
    ["リリースの文", "gh release create v1 -R son-risa/vicara --notes-file none.md"], ["旗が先の -F", "gh -F none.md pr create -R son-risa/vicara --title t"],
    ["旗が先の欄", "gh -F body=@none.md api repos/son-risa/vicara/issues"], ["旗の値の api", "gh -t api pr create -R son-risa/vicara -b repos/foo/bar -F none.md"],
    ["リリースのまとめた旗", "gh release create v1 -R son-risa/vicara -dpF none.md"],
    ["pr の後ろの旗とまとめた旗", "gh pr -a review 1 -R son-risa/vicara -cF none.md"], ["ほかの語の -F", "gh discussion create -R son-risa/vicara --title t -F none.md"],
    ["まとめた旗", `${G} -dF none.md`], ["まとめた旗の直付け", "gh pr review 3 -R son-risa/vicara -aFnone.md"], ["題の値の後ろの -F", "gh pr create -R son-risa/vicara --title --body -F none.md"],
    ["大文字違いで書き直す", `echo x > OK.md; ${G} --body-file ok.md`]] as [string, string][]) {
    const r = go(c); if (!blocked(r.out) || r.rows.at(-1)?.rule !== "unread_file") bad.push(`${n}: ${JSON.stringify(r.rows.at(-1))}`);
  }
  //   Where a later step can run before gh, the call is stopped as unreadable / 後ろの段が gh より先に走りうる形は、読めない形として止まる
  bad.push(...stops(["for i in 1 2; do @; cp x ok.md; done", "while true; do @; cp x ok.md; done", "f() { @; }; cp x ok.md; f", "f() { @; cp x ok.md; }; f; f",
    "function f { @; }; cp x ok.md; f", "repeat 2 { @; cp x ok.md }", "trap '@' EXIT; cp x ok.md", "eval '@'; cp x ok.md", "until false; do @; cp x ok.md; done"]
    .map((c) => [c, go(c.replace("@", `${G} --body-file ok.md`))] as [string, ReturnType<typeof go>])));
  bad.push(...passes([["在る file", go(`${G} --body-file ok.md`)], ["読んでから出す", go(`cat ok.md && ${G} --body-file ok.md`)],
    ["gh api の欄", go("gh api repos/son-risa/vicara/issues -F title=t -f body=b")],
    ["旗が先の清い欄", go("gh -X POST api repos/son-risa/vicara/issues -F title=t")], ["旗が先の欄の file", go("gh -F body=@ok.md api repos/son-risa/vicara/issues")],
    ["-f は字のまま", go("gh api repos/son-risa/vicara/issues -f body='@x thanks' -f title=t=@none.md")], ["本文の頭が -F", go("gh issue create -R son-risa/vicara --title t --body '-F now reads a file'")],
    ["出した後に消す", go(`${G} --body-file ok.md && rm ok.md`)], ["2 度出す", go("gh pr comment 1 -R son-risa/vicara -F ok.md; gh pr comment 2 -R son-risa/vicara -F ok.md")],
    ["確かめてから出す", go(`test -s ok.md && ${G} --body-file ok.md`)], ["非公開へ", go(`${doc}gh pr create -R son-risa/req-tools --title t --body-file b.md`)]]));
  assert.deepEqual(bad, []);
});

test("publish-guard: 送りを含む命令の場所は頭の cd 1 つだけから読む。2 つ目の cd・pushd・サブシェルの cd は止める", () => {
  const p = repo(PRIV, "# x\nclean\n", "clean");
  const pub = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(p.d, p.man, c, vEnv());
  assert.deepEqual(stops([["2 つ目の cd", go(`cd ${p.d} && cd ${pub.d} && git push origin b`)],
    ["pushd", go(`pushd ${pub.d} && git push origin b`)],
    ["2 つ目の cd の gh", go(`cd ${p.d} && cd ${pub.d} && gh issue create --title "${SHOP}" --body b`)],
    ["サブシェルの gh", go(`(cd ${pub.d} && gh issue create --title "${SHOP}" --body b)`)],
    ["読める送りの後のサブシェル", go(`git push origin b; (cd ${pub.d} && git push origin b)`)]]), []);
});

test("publish-guard: 命令の頭の cd で移った先の clone を見る（公開の clone へ移れば止め、非公開の clone へ移れば通す）", () => {
  const p = repo(PRIV, "# x\nclean\n", "clean");
  const pub = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  assert.deepEqual(stops([["公開へ移る", run(p.d, pub.man, `cd ${pub.d} && git push origin b`, vEnv())],
    ["公開へ移る gh", run(p.d, pub.man, `cd ${pub.d} && gh issue create --title "${SHOP}" --body b`, vEnv())]]), []);
  assert.deepEqual(passes([["非公開へ移る", run(pub.d, p.man, `cd ${p.d} && git push origin b`, vEnv())],
    ["非公開へ移る gh", run(pub.d, p.man, `cd ${p.d} && gh issue create --title "${SHOP}" --body b`, vEnv())]]), []);
});

test("publish-guard: 後ろに語の無い env の段が在っても、落ちずに読む", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  assert.deepEqual(runAll(d, man, ["env\ngit push origin b", "env | grep X; git push origin b"], vEnv()).filter(blocked), []);
});

test("publish-guard: 非公開の repo への送り 15 形は通す（閉じる向きに読んでも、ふだんの送りは止めない）", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual(passes([["素の送り", go("git push")], ["remote と枝", go("git push origin b")], ["-u", go("git push -u origin b")],
    ["--force-with-lease", go("git push --force-with-lease origin b")], ["refspec", go("git push origin HEAD:refs/heads/b")],
    ["頭の cd", go(`cd ${d} && git push origin b`)], ["-C", go(`git -C ${d} push origin b`)], ["bash -c", go("bash -c 'git push origin b'")],
    ["env の代入", go("env FOO=1 git push origin b")], ["timeout", go("timeout 60 git push origin b")],
    ["fetch の後", go("git fetch -q && git push origin b")], ["commit の後", go("git commit -q --allow-empty -m x && git push origin b")],
    ["gh の既定", go("gh pr create --title t --body b")], ["gh -R 非公開", go(`gh pr create -R son-risa/req-tools --title "${SHOP}" --body b`)],
    ["送りと PR", go("git push origin b && gh pr create --title t --body b")]]), []);
});

// ---- Review e29c3b55 (2026-12-16): count only when the command touches a public repo; --git-dir and GIT_DIR place the clone ----
// ---- 査読 e29c3b55（2026-12-16）: 数えて止めるのは公開に触れる命令だけ。--git-dir・GIT_DIR も clone の場所として読む ----
test("publish-guard: 公開の名前・公開の clone・公開の remote のどれにも触れない命令は、数えずに通す（grep・commit の文・送りの後の cd・gh pr list・本文の中の cd と送り）", () => {
  const { d, man } = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  git(d, ["remote", "add", "other", OTHER]);
  const go = (c: string) => run(d, man, c, vEnv());
  const plain = join(wk, `plain${++seq}`);
  mkdirSync(plain, { recursive: true });
  const bad = passes([["grep", go(`grep -rn "git push" docs`)], ["rg", go("rg 'git push' -n")],
    ["commit の文", go("git commit -m 'note: run git push later'")], ["送りの後の cd", go("git push origin main; cd ..")],
    ["cd の後の gh pr list", go("npm test && cd /tmp && gh pr list")], ["本文の中の cd", go("gh pr create --title t --body 'cd to the dir first'")],
    ["本文の heredoc の送り", go(`gh pr create --title t --body "$(cat <<'EOF'\nrun git push origin b later\nEOF\n)"`)],
    ["sudo の送り", go("sudo -u x git push origin main")],
    ["git の外の grep", run(plain, man, `grep -rn "git push" .`, vEnv())]]);
  //   Still touching: a clone word that is not plain, and a public name only in the clone's own config /
  //   触れるとみなす形: 素でない clone の語と、clone の設定の中だけの公開の名前
  const pub = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const al = repo(PRIV, "# x\nclean\n", "clean");
  git(al.d, ["config", "alias.p", `push ${PUBV}`]);
  bad.push(...stops([["素でない cd の行き先", go(`D=${pub.d}; cd ${d} && cd $D && git push origin b`)],
    ["設定の alias だけが公開を名指す", run(al.d, al.man, "git p b", vEnv())]]));
  //   The clone word that is not plain is stopped as unreadable, before send_not_alone (review 65a318ca) /
  //   素でない clone の語は、send_not_alone より前に読めないとして止まる（査読 65a318ca）
  const nd = go(`D=${pub.d}; cd ${d} && cd $D && git push origin b`);
  if (nd.rows.at(-1)?.rule !== "unreadable") bad.push(`素でない cd の行き先の規則: ${JSON.stringify(nd.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 読むだけの gh 8 種類（pr list・view・checks、run view・list・watch、repo view・list）だけの命令は、公開の clone の輪・$( )・2 つ目の cd・読めない形でも通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual(passes([
    ["輪の pr view", go("for n in 1 2; do gh pr view $n --json state; done")],
    ["$( ) の pr list", go('x="$(gh pr list --limit 3)"; echo "$x"')],
    ["$( ) の run list", go("echo $(gh run list --limit 1)")],
    ["2 つ目の cd", go(`cd ${d} && gh pr checks 1; cd /tmp && gh run view 5`)],
    ["輪の run watch", go("while true; do gh run watch 5; done")],
    ["輪の repo view", go("for r in a b; do gh repo view o/$r --json visibility --jq .visibility 2>/dev/null; done")],
    ["$( ) の repo list", go('echo "$(gh repo list o --limit 5)"; cd /tmp && gh repo view o/r')],
    ["読めない形", go("gh pr view 1 --jq '.title")],
  ]), []);
});

test("publish-guard: 読むだけと言えない gh（create・merge・edit・comment・書く api・変数の副命令）が 1 つでも在れば、読むだけの gh が並んでいても前と同じに数えて止める", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual(stops([
    ["輪の create", go("for n in 1 2; do gh pr view $n; gh pr create --title t --body b; done")],
    ["$( ) の comment", go('gh pr view 1; x="$(gh pr comment 1 --body b)"')],
    ["輪の api", go("for n in 1 2; do gh api -X DELETE repos/son-risa/vicara/pulls/$n; done")],
    ["輪の repo edit", go("for r in vicara; do gh repo view son-risa/$r; gh repo edit son-risa/$r --description x; done")],
    ["2 つ目の cd の merge", go(`cd ${d} && gh pr view 1; cd /tmp && gh pr merge 1`)],
    ["読めない edit", go("gh pr view 1; gh pr edit 1 --body 'oops")],
    ["変数の副命令", go("for v in create; do gh pr $v --title t --body b; done")],
    ["読めない push", go("gh pr view 1; git push origin b 'oops")],
    ["\\n の後の create", go("printf 'gh pr view 1\\ngh pr create --title t --body b\\n' | sh")],
    ["\\t の後の create", go("echo -e 'gh pr view 1;\\tgh pr create --title t --body b' | sh")],
  ]), []);
});

test("publish-guard: repo の旗を先に書いた gh（gh -R・--repo）も、輪・$( )・2 つ目の cd の中では読めない gh に数えて止め、読むだけの形は通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual([...stops([
    ["輪の -R の create", go("for n in 1 2; do gh -R son-risa/vicara pr create --title t --body b; done")],
    ["$( ) の --repo= の comment", go('x="$(gh --repo=son-risa/vicara pr comment 1 --body b)"')],
    ["2 つ目の cd の --repo の merge", go(`cd ${d} && ls; cd /tmp && gh --repo son-risa/vicara pr merge 1`)],
  ]), ...passes([
    ["輪の -R の pr view", go("for n in 1 2; do gh -R son-risa/vicara pr view $n; done")],
    ["$( ) の --repo の run list", go("echo $(gh --repo son-risa/vicara run list --limit 1)")],
    ["$( ) の --version", go("echo $(gh --version)")],
    ["輪の、引用した変数の -R の pr list", go('for r in a/b c/d; do gh -R "$r" pr list; done')],
  ])], []);
});

test("publish-guard: repo の旗をサブコマンドの前や間に書いた gh pr create と、別名の gh pr new でも、出ていく木と commit を確かめる", () => {
  const { d, man } = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const rs: [string, R][] = [["gh -R", go("gh -R son-risa/vicara pr create --title t --body b")],
    ["gh pr -R", go("gh pr -R son-risa/vicara create --title t --body b")], ["gh pr new", go("gh pr new --title t --body b")],
    ["gh --title", go("gh --title t pr create --body b")], ["gh pr --title", go("gh pr --title t create --body b")]];
  const bad = stops(rs);
  for (const [n, r] of rs) if (r.rows.at(-1)?.rule !== "publish_problems") bad.push(`木を確かめていない ${n}: ${JSON.stringify(r.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 値に create・new と書いただけの gh pr（edit・comment・list・view）は PR を作る形と読まず、木の問題では止めない", () => {
  const { d, man } = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual([...passes([
    ["edit の札の new", go("gh pr edit 1 --add-label new")], ["comment の本文の new", go("gh pr comment 1 --body new")],
    ["list の探す語の create", go("gh pr list --search create")], ["枝の名の new", go("gh pr view new")],
    ["repo の旗をはさんだ edit の札の new", go("gh pr -R son-risa/vicara edit 1 --add-label new")],
  ]), ...stops([["対照: 同じ木の gh pr create", go("gh pr create --title t --body b")]])], []);
});

test("publish-guard: 公開の clone でも、清い中身の読める形（timeout・頭の cd）は読めないとせず確かめて通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  const rs: [string, R][] = [["timeout", go("timeout 60 git push origin b")], ["頭の cd", go(`cd ${d} && git push origin b`)]];
  const bad = passes(rs);
  for (const [n, r] of rs) if (r.rows.at(-1)?.rule !== "publish_clean") bad.push(`確かめずに決めた ${n}: ${JSON.stringify(r.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: --git-dir と GIT_DIR（段の頭・env・export）は -C と同じに送る clone の場所として読み、公開の clone からの送りを止める", () => {
  const p = repo(PRIV, "# x\nclean\n", "clean");
  const pub = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const go = (c: string) => run(p.d, p.man, c, vEnv());
  const rs: [string, R][] = [["--git-dir=", go(`git --git-dir=${pub.d}/.git push origin b`)], ["--git-dir", go(`git --git-dir ${pub.d}/.git push origin b`)],
    ["GIT_DIR=", go(`GIT_DIR=${pub.d}/.git git push origin b`)], ["env GIT_DIR=", go(`env GIT_DIR=${pub.d}/.git git push origin b`)],
    ["export GIT_DIR", go(`export GIT_DIR=${pub.d}/.git; git push origin b`)]];
  const bad = stops(rs);
  for (const [n, r] of rs) if (r.rows.at(-1)?.rule === "unreadable") bad.push(`読まずに止めた ${n}`);
  //   Read as the public clone and stopped for its contents, before send_not_alone (review 65a318ca) /
  //   公開の clone と読んで中身で止める。send_not_alone より前に（査読 65a318ca）
  for (const [n, r] of rs) if (r.rows.at(-1)?.rule !== "publish_problems") bad.push(`中身で止めない ${n}: ${JSON.stringify(r.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

// ---- The pre-push hook (2026-12-16, the owner): git's own check where a push really goes; the gate keeps a floor ----
// ---- pre-push フック（2026-12-16、オーナー）: 本当の行き先は git 自身の点検で判じる。門は床を持つ ----
const hookOf = (d: string): string => join(d, ".git", "hooks", "pre-push");

test("publish-guard: 床 — 公開の clone にフックが無い・印の無いフック・実行できない・core.hooksPath が在るなら、清い中身でも no_hook で止め、入れ方を添える。非公開の clone と gh だけの命令には当てない", () => {
  const cases: [string, (d: string) => void][] = [
    ["フックが無い", (d) => rmSync(hookOf(d))],
    ["印の無いフック", (d) => writeFileSync(hookOf(d), "#!/bin/sh\nexit 0\n")],
    ["実行できない", (d) => chmodSync(hookOf(d), 0o644)],
    ["core.hooksPath", (d) => { git(d, ["config", "core.hooksPath", join(d, ".git", "hooks")]); }],
  ];
  const bad: string[] = [];
  for (const [n, spoil] of cases) {
    const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
    spoil(d);
    const r = run(d, man, "git push origin b", vEnv());
    if (!blocked(r.out) || r.rows.at(-1)?.rule !== "no_hook" || !r.out.includes("install-pre-push.sh") || !r.out.includes(d)) bad.push(`${n}: ${r.out.slice(0, 200)} ${JSON.stringify(r.rows.at(-1))}`);
  }
  const ok = repo(PUBV, "# x\nclean\n", "clean");
  const r0 = run(ok.d, ok.man, "git push origin b", vEnv());
  if (blocked(r0.out) || r0.rows.at(-1)?.rule !== "publish_clean") bad.push(`フックが在る: ${r0.out.slice(0, 200)}`);
  const p = repo(PRIV, "# x\nclean\n", "clean");
  rmSync(hookOf(p.d));
  const r1 = run(p.d, p.man, "git push origin b", vEnv());
  if (blocked(r1.out)) bad.push(`非公開: ${r1.out.slice(0, 200)}`);
  const g = repo(PUBV, "# x\nclean\n", "clean");
  rmSync(hookOf(g.d));
  const r2 = run(g.d, g.man, `gh pr create --title "clean" --body "b"`, vEnv());
  if (blocked(r2.out) || r2.rows.at(-1)?.rule !== "publish_clean") bad.push(`gh だけ: ${r2.out.slice(0, 200)} ${JSON.stringify(r2.rows.at(-1))}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: 入れる台本は、印の無い pre-push を上書きせず、core.hooksPath が在れば止め、自分のフックの上には何度でも入れ直せる", () => {
  const ins = (d: string) => spawnSync("sh", [INSTALLER, d], { encoding: "utf-8" });
  const bad: string[] = [];
  const a = repo(PRIV, "# x\nclean\n", "clean");
  const theirs = "#!/bin/sh\necho theirs\n";
  writeFileSync(hookOf(a.d), theirs);
  const r1 = ins(a.d);
  if (r1.status === 0 || readFileSync(hookOf(a.d), "utf-8") !== theirs) bad.push(`上書きした: rc=${r1.status}`);
  const b = repo(PRIV, "# x\nclean\n", "clean");
  const r2 = ins(b.d);
  if (r2.status !== 0 || !readFileSync(hookOf(b.d), "utf-8").includes("vicara publish-guard pre-push")) bad.push(`入れ直し: rc=${r2.status} ${r2.stderr}`);
  const c = repo(PRIV, "# x\nclean\n", "clean");
  git(c.d, ["config", "core.hooksPath", join(c.d, "hooks")]);
  const r3 = ins(c.d);
  if (r3.status === 0) bad.push("core.hooksPath を見ずに入れた");
  assert.deepEqual(bad, []);
});

//   Real pushes into bare repos made here (file URLs; nothing leaves the machine). repoNameOfUrl reads the last two path parts, so a
//   folder named …/son-risa/vicara.git counts as the public vicara / ここで作る bare の repo へ本当に送る（file の道。機械の外へは出ない）。
//   repoNameOfUrl は道の最後の 2 つを読むので、…/son-risa/vicara.git という folder は公開の vicara とみなす
//   The installed hook gets its list, config and manifest as arguments written at install (R1, S2); the hook run directly with node gets
//   the same arguments here / 入れたフックは一覧・設定・名簿を入れる時に書いた引数で受ける（R1・S2）。node で直に走らせるフックにはここで同じ引数を渡す
const hookEnv = (): Record<string, string> => ({ MAYNAE_DENY_WORDS: mList() });
const fixedArgv = (): string[] => [`--fixed-list=${vList()}`, `--fixed-config=${conf()}`];
function dest(name: string): string {
  const b = join(wk, `dest${++seq}`, "son-risa", `${name}.git`);
  mkdirSync(dirname(b), { recursive: true });
  spawnSync("git", ["init", "-q", "--bare", b]);
  return b;
}
function send(cwd: string, args: string[], extra: Record<string, string> = {}): { status: number | null; err: string } {
  const home = join(wk, `home${++seq}`);
  mkdirSync(home, { recursive: true });
  //   The hook reads the publish settings as the gate does: the test's own rows and lists / フックは門と同じに公開の設定を読む: 試験の行と一覧
  const env: Record<string, string | undefined> = { ...process.env, ...OK, HOME: home, ...vEnv(), ...hookEnv(), ...extra };
  delete env.GIT_DIR;
  const r = spawnSync("git", args, { cwd, encoding: "utf-8", timeout: 60_000, env });
  return { status: r.status, err: r.stderr ?? "" };
}
const arrived = (b: string): boolean => spawnSync("git", ["--git-dir", b, "rev-parse", "-q", "--verify", "refs/heads/b"]).status === 0;
const SEND = ["pu" + "sh", "-q", "origin", "b"];   // つないで作る（命令の文の読みに当たらないように）

test("publish-guard: pre-push フック — 公開の vicara へ本当に送ると、語の入った clone は止まり行き先に何も届かない（--git-dir・GIT_DIR でも）。清い clone と非公開の行き先は届く", () => {
  const bad: string[] = [];
  const dirty = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const d1 = dest("vicara");
  git(dirty.d, ["remote", "set-url", "origin", d1]);
  const r1 = send(dirty.d, SEND);
  if (r1.status === 0 || arrived(d1) || !r1.err.includes("publish-guard pre-push") || r1.err.toLowerCase().includes(SHOP)) bad.push(`語: rc=${r1.status} ${r1.err.slice(0, 200)}`);
  const p = repo(PRIV, "# x\nclean\n", "clean");
  const r2 = send(p.d, ["--git-dir", join(dirty.d, ".git"), ...SEND]);
  if (r2.status === 0 || arrived(d1)) bad.push(`--git-dir: rc=${r2.status} ${r2.err.slice(0, 200)}`);
  const r3 = send(p.d, SEND, { GIT_DIR: join(dirty.d, ".git") });
  if (r3.status === 0 || arrived(d1)) bad.push(`GIT_DIR: rc=${r3.status} ${r3.err.slice(0, 200)}`);
  //   A clean public clone sent with --git-dir from another cwd arrives: git hands it to the hook as GIT_DIR, and the hook line passes GIT_DIR
  //   on through env -i (third review T2) / 清い公開の clone を別の cwd から --git-dir で送ると届く: git はそれを GIT_DIR としてフックへ渡し、
  //   フックの行は GIT_DIR を env -i の先へ渡す（3 巡目の査読 T2）
  //   Its text differs from p's: made within the same second, two equal repos get the same commit id, and a hook that reads p by mistake
  //   would find the commit there (2026-12-29, one run on GitHub) / 中身を p と変える。同じ秒に作った同じ中身の repo は commit の番号まで同じになり、
  //   誤って p を読むフックでも commit が見つかってしまう（2026-12-29、GitHub の走行で 1 回）
  const cg = repo(PUBV, "# x\nclean, sent from elsewhere\n", "clean");
  const dg = dest("vicara");
  git(cg.d, ["remote", "set-url", "origin", dg]);
  const rg = send(p.d, ["--git-dir", join(cg.d, ".git"), ...SEND]);
  if (rg.status !== 0 || !arrived(dg)) bad.push(`清い --git-dir: rc=${rg.status} ${rg.err.slice(0, 200)}`);
  //   Clean commits, the word only in the public clone's working tree: with --git-dir git takes the cwd as the work tree, so the folder
  //   of the repo's .git must be read as well / commit は清く、語は公開の clone の作業木だけ: --git-dir では git は cwd を作業木とみなすので、
  //   repo の .git の folder も読まなければならない
  const wt = repo(PUBV, "# x\nclean\n", "clean");
  const dw = dest("vicara");
  git(wt.d, ["remote", "set-url", "origin", dw]);
  writeFileSync(join(wt.d, "README.md"), `# x\nsee ${SHOP}\n`);
  const rw = send(p.d, ["--git-dir", join(wt.d, ".git"), ...SEND]);
  if (rw.status === 0 || arrived(dw)) bad.push(`--git-dir の作業木: rc=${rw.status} ${rw.err.slice(0, 200)}`);
  const msg = repo(PUBV, "# x\nclean\n", `from the ${JOB} work`);
  const d2 = dest("vicara");
  git(msg.d, ["remote", "set-url", "origin", d2]);
  const r4 = send(msg.d, SEND);
  if (r4.status === 0 || arrived(d2)) bad.push(`commit の文: rc=${r4.status} ${r4.err.slice(0, 200)}`);
  const clean = repo(PUBV, "# x\nclean\n", "clean");
  const d3 = dest("vicara");
  git(clean.d, ["remote", "set-url", "origin", d3]);
  const r5 = send(clean.d, SEND);
  if (r5.status !== 0 || !arrived(d3)) bad.push(`清い: rc=${r5.status} ${r5.err.slice(0, 200)}`);
  const other = repo(PRIV, `# x\nsee ${SHOP}\n`, "clean");
  const d4 = dest("req-tools");
  git(other.d, ["remote", "set-url", "origin", d4]);
  const r6 = send(other.d, SEND);
  if (r6.status !== 0 || !arrived(d4)) bad.push(`非公開の行き先: rc=${r6.status} ${r6.err.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: pre-push フック — 公開の vicara へ語の一覧が無いまま送ると止める。公開の maynae へは名簿と commit の文で止める", () => {
  const bad: string[] = [];
  const c = repo(PUBV, "# x\nclean\n", "clean");
  const d1 = dest("vicara");
  git(c.d, ["remote", "set-url", "origin", d1]);
  //   Second review S2: the send's VICARA_DENY_WORDS is not read by the hook; it reads the list fixed at install, so a clean clone goes /
  //   2 巡目の査読 S2: 送る環境の VICARA_DENY_WORDS をフックは読まず、入れた時に決めた一覧で読む。清い clone は届く
  const r1 = send(c.d, SEND, { VICARA_DENY_WORDS: join(wk, "no-such-list.txt") });
  if (r1.status !== 0 || !arrived(d1)) bad.push(`送る環境の一覧なし: rc=${r1.status} ${r1.err.slice(0, 200)}`);
  //   The list fixed at install is itself missing (L2 checks the path first; this reaches the missing-list stop) /
  //   入れた時に決めた一覧そのものが無い（L2 は先に道を照らす。こちらは一覧が無いときの止めに届く）
  const gone = join(wk, "gone-list.txt");
  const ins = spawnSync("sh", [INSTALLER, c.d], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: gone, VICARA_PUBLISH_CONFIG: conf() } });
  const d1b = dest("vicara");
  git(c.d, ["remote", "set-url", "origin", d1b]);
  const r1b = send(c.d, SEND, { VICARA_DENY_WORDS: gone });
  if (ins.status !== 0 || r1b.status === 0 || arrived(d1b) || !r1b.err.includes("一覧が無いか空")) bad.push(`入れた一覧なし: rc=${r1b.status} ${r1b.err.slice(0, 200)}`);
  const m = repo(PUB, "# x\nclean\n", "fix after the qm session said so");
  const d2 = dest("maynae");
  git(m.d, ["remote", "set-url", "origin", d2]);
  const r2 = send(m.d, SEND, { VICARA_OSS_MANIFEST: m.man });
  if (r2.status === 0 || arrived(d2) || !r2.err.includes("qm")) bad.push(`maynae: rc=${r2.status} ${r2.err.slice(0, 200)}`);
  const ok = repo(PUB, "# x\nclean\n", "clean change");
  const d3 = dest("maynae");
  git(ok.d, ["remote", "set-url", "origin", d3]);
  const r3 = send(ok.d, SEND, { VICARA_OSS_MANIFEST: ok.man });
  if (r3.status !== 0 || !arrived(d3)) bad.push(`清い maynae: rc=${r3.status} ${r3.err.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

// ---- Review e0f810c5 J1 (2026-12-16): the hook reads the commits that go out, not the working tree ----
// ---- 査読 e0f810c5 J1（2026-12-16）: フックは作業木でなく、出ていく commit を読む ----
const PRE_PUSH = join(PLUGIN, "..", "..", "vicara", "oss", "pre-push.mts");

test("publish-guard: pre-push フック — 作業木が清くても、出ていく commit の木に語があれば止める（checkout していない枝・途中で足して消した語）。送る先の commit が手元に無ければ止める", () => {
  const bad: string[] = [];
  //   The branch holds the word; main (checked out) does not / 枝は語を持ち、checkout した main は持たない
  const other = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  git(other.d, ["switch", "-q", "main"]);
  const d1 = dest("vicara");
  git(other.d, ["remote", "set-url", "origin", d1]);
  const r1 = send(other.d, SEND);
  if (r1.status === 0 || arrived(d1) || !r1.err.includes("README.md:2: 一覧の 1 番目の語")) bad.push(`別の枝: rc=${r1.status} ${r1.err.slice(0, 300)}`);
  //   Added in one commit, removed in the next: the tip's tree is clean / 1 つの commit で足し、次で消す: 先端の木は清い
  const mid = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(mid.d, "README.md"), "# x\nclean\n");
  git(mid.d, ["commit", "-qam", "clean again"]);
  const d2 = dest("vicara");
  git(mid.d, ["remote", "set-url", "origin", d2]);
  const r2 = send(mid.d, SEND);
  if (r2.status === 0 || arrived(d2) || !r2.err.includes("一覧の 1 番目の語")) bad.push(`途中の commit: rc=${r2.status} ${r2.err.slice(0, 300)}`);
  //   git's line names a destination commit this clone does not have: every commit the tip reaches is read (second review S1), so the word
  //   commit under the clean tip stops it / git の行が、手元に無い送る先の commit を名指す: 先端から届く commit を全部読む（2 巡目の査読 S1）。
  //   清い先端の下の語の commit で止まる
  const c = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(c.d, "README.md"), "# x\nclean\n");
  git(c.d, ["commit", "-qam", "clean again"]);
  const tip = git(c.d, ["rev-parse", "HEAD"]).stdout.trim();
  const home = join(wk, `home${++seq}`);
  mkdirSync(home, { recursive: true });
  const r3 = spawnSync("node", [PRE_PUSH, ...fixedArgv(), "origin", PUBV], { cwd: c.d, encoding: "utf-8", timeout: 60_000,
    input: `refs/heads/b ${tip} refs/heads/b ${"1".repeat(40)}\n`, env: { ...process.env, HOME: home, XDG_STATE_HOME: home, MAYNAE_STATE_DIR: join(home, "s"), MAYNAE_GATE_DIR: join(home, "g"), ...vEnv(), ...hookEnv() } });
  if (r3.status === 0 || !(r3.stderr ?? "").includes("一覧の 1 番目の語")) bad.push(`手元に無い送る先: rc=${r3.status} ${(r3.stderr ?? "").slice(0, 200)}`);
  //   The same line with the destination's commit known (the word commit under the tip) reads only the clean commit after it, and passes /
  //   送る先の commit が手元に在る（先端の下の語の commit）なら、その後の清い commit だけを読み、通る
  const base = git(c.d, ["rev-parse", "HEAD~1"]).stdout.trim();
  const r4 = spawnSync("node", [PRE_PUSH, ...fixedArgv(), "origin", PUBV], { cwd: c.d, encoding: "utf-8", timeout: 60_000,
    input: `refs/heads/b ${tip} refs/heads/b ${base}\n`, env: { ...process.env, HOME: home, XDG_STATE_HOME: home, MAYNAE_STATE_DIR: join(home, "s"), MAYNAE_GATE_DIR: join(home, "g"), ...vEnv(), ...hookEnv() } });
  if (r4.status !== 0) bad.push(`手元に在る送る先: rc=${r4.status} ${(r4.stderr ?? "").slice(0, 200)}`);
  //   A line git gave that cannot be read stops (closed): the range cannot be told / git の行が読めなければ止める（閉じる向き）: 範囲が分からない
  const r5 = spawnSync("node", [PRE_PUSH, ...fixedArgv(), "origin", PUBV], { cwd: c.d, encoding: "utf-8", timeout: 60_000,
    input: `refs/heads/b ${tip} refs/heads/b\n`, env: { ...process.env, HOME: home, XDG_STATE_HOME: home, MAYNAE_STATE_DIR: join(home, "s"), MAYNAE_GATE_DIR: join(home, "g"), ...vEnv(), ...hookEnv() } });
  if (r5.status === 0 || !(r5.stderr ?? "").includes("範囲が分からない")) bad.push(`読めない行: rc=${r5.status} ${(r5.stderr ?? "").slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

// ---- Review e0f810c5 J2 (2026-12-16): a send that skips the hook or rewrites its destination in the command ----
// ---- 査読 e0f810c5 J2（2026-12-16）: フックを飛ばす送り・命令の中で送り先を書き換える送り ----
test("publish-guard: フックを飛ばす引数（--no-verify・略し方・-n）・-c の core.hooksPath・pushurl・url・GIT_CONFIG_*（命令の中と門の env）のある送りは、非公開の clone でも hook_skip で止める。送りでない命令は止めない", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const P = "pu" + "sh";   // つないで作る（命令の文の読みに当たらないように）
  const go = (c: string, extra: Record<string, string> = {}) => run(d, man, c, { ...vEnv(), ...extra });
  const rs: [string, R][] = [
    ["--no-verify", go(`git ${P} --no-verify origin b`)],
    ["略した --no-verify", go(`git ${P} --no-ver origin b`)],
    ["-n", go(`git ${P} -n origin b`)],
    ["-c core.hooksPath", go(`git -c core.hooksPath=/dev/null ${P} origin b`)],
    ["-c pushurl", go(`git -c remote.origin.pushurl=${PUBV} ${P} origin b`)],
    ["-c url", go(`git -c url.${PUBV}.insteadOf=zz ${P} zz b`)],
    ["GIT_CONFIG_COUNT", go(`GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.pushurl GIT_CONFIG_VALUE_0=${PUBV} git ${P} origin b`)],
    ["export GIT_CONFIG_PARAMETERS", go(`export GIT_CONFIG_PARAMETERS="'remote.origin.pushurl'='${PUBV}'"; git ${P} origin b`)],
    ["門の env", go(`git ${P} origin b`, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "remote.origin.pushurl", GIT_CONFIG_VALUE_0: PUBV })],
  ];
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "hook_skip").map(([n, r]) => `${n}: ${r.out.slice(0, 160)} ${JSON.stringify(r.rows.at(-1))}`);
  bad.push(...passes([["素の送り", go(`git ${P} origin b`)], ["commit の --no-verify", go("git commit -q --allow-empty --no-verify -m x")],
    ["送りの無い GIT_CONFIG_COUNT", go("GIT_CONFIG_COUNT=0 git status")]]));
  assert.deepEqual(bad, []);
});

// ---- Review ade3f2e8 (2026-12-17): K1 a step before the send changes the setup; K2 UTF-16 blobs; K3 tracking refs placed by hand ----
// ---- 査読 ade3f2e8（2026-12-17）: K1 送りの前の段で設定を変える・K2 UTF-16 の blob・K3 手で置いた追跡 ref ----
test("publish-guard: 送る命令の中に、行き先・フック・読む設定を変える段（remote set-url・remote add・config の remote.*／core.hooksPath／branch.*.pushRemote・hooks の folder の消しと移し・-c include.path）があれば、非公開の clone でも止める。送りの無い設定の変更と、関係の無い設定は止めない", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const P = "pu" + "sh";   // つないで作る（命令の文の読みに当たらないように）
  const go = (c: string) => run(d, man, c, vEnv());
  const rs: [string, R][] = [
    ["remote set-url --push", go(`git remote set-url --push origin ${PUBV} && git ${P} origin b`)],
    ["config pushurl", go(`git config remote.origin.pushurl ${PUBV}; git ${P} origin b`)],
    ["config core.hooksPath", go(`git config core.hooksPath /dev/null && git ${P} origin b`)],
    ["config branch.pushRemote", go(`git config branch.b.pushRemote origin && git ${P}`)],
    ["remote add", go(`git remote add pub ${PUBV} && git ${P} pub b`)],
    ["フックの消し", go(`rm .git/hooks/pre-push && git ${P} origin b`)],
    ["フックの移し", go(`mv .git/hooks/pre-push /tmp/x; git ${P} origin b`)],
    ["hooks の folder の付け替え（.git を名指さない）", go(`ln -sf /dev/null hooks/pre-push && git ${P} origin b`)],
  ];
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "setup_in_send").map(([n, r]) => `${n}: ${r.out.slice(0, 160)} ${JSON.stringify(r.rows.at(-1))}`);
  bad.push(...stops([["-c include.path", go(`git -c include.path=/tmp/x.conf ${P} origin b`)]]));
  bad.push(...passes([["送りの無い config", go("git config remote.origin.pushurl x")], ["add と commit と送り", go(`git add -A && git commit -qm m && git ${P} origin b`)]]));
  assert.deepEqual(bad, []);
});

test("publish-guard: pre-push フック — UTF-16・UTF-32 の BOM で始まる file は、その向きで読み直して語を当てる。BOM の無い NUL 入りの file は binary のまま", () => {
  const bad: string[] = [];
  const enc = (s: string, bom: number[], le16: boolean): Buffer => Buffer.concat([Buffer.from(bom), le16 ? Buffer.from(s, "utf16le") : Buffer.from(s, "utf16le").swap16()]);
  const u32 = (s: string): Buffer => { const b = Buffer.alloc(4 + [...s].length * 4); b.writeUInt32LE(0xfeff, 0); [...s].forEach((c, i) => b.writeUInt32LE(c.codePointAt(0)!, 4 + i * 4)); return b; };
  const cases: [string, Buffer][] = [["UTF-16LE", enc(`see ${SHOP}\n`, [0xff, 0xfe], true)], ["UTF-16BE", enc(`see ${SHOP}\n`, [0xfe, 0xff], false)], ["UTF-32LE", u32(`see ${SHOP}\n`)]];
  for (const [n, body] of cases) {
    const c = repo(PUBV, "# x\nclean\n", "clean");
    writeFileSync(join(c.d, "notes.txt"), body);
    git(c.d, ["add", "notes.txt"]); git(c.d, ["commit", "-qm", "notes"]);
    rmSync(join(c.d, "notes.txt")); git(c.d, ["commit", "-qam", "drop notes"]);
    const dd = dest("vicara");
    git(c.d, ["remote", "set-url", "origin", dd]);
    const r = send(c.d, SEND);
    if (r.status === 0 || arrived(dd) || !r.err.includes("notes.txt") || !r.err.includes("一覧の 1 番目の語")) bad.push(`${n}: rc=${r.status} ${r.err.slice(0, 200)}`);
  }
  const plain = repo(PUBV, "# x\nclean\n", "clean");
  writeFileSync(join(plain.d, "img.bin"), Buffer.from(`see ${SHOP}\n`, "utf16le"));
  git(plain.d, ["add", "img.bin"]); git(plain.d, ["commit", "-qm", "img"]);
  const dp = dest("vicara");
  git(plain.d, ["remote", "set-url", "origin", dp]);
  const rp = send(plain.d, SEND);
  if (rp.status !== 0 || !arrived(dp)) bad.push(`BOM の無い NUL 入り: rc=${rp.status} ${rp.err.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: pre-push フック — 新しい枝の範囲は、送る先から本当に受け取った追跡 ref（reflog が fetch・pull・clone・push）だけで狭める。手で置いた追跡 ref では狭めない", () => {
  const c = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(c.d, "README.md"), "# x\nclean\n");
  git(c.d, ["commit", "-qam", "clean again"]);
  const dd = dest("vicara");
  git(c.d, ["remote", "set-url", "origin", dd]);
  git(c.d, ["update-ref", "refs/remotes/origin/fake", "HEAD~1"]);
  const r1 = send(c.d, SEND);
  //   Second review S1: no tracking ref narrows a new branch's range, even one really fetched from the destination (the word commit is
  //   read again: slower, closed). Only git's own remote sha narrows: the destination already holding the branch at the word commit, the
  //   range is the clean commit after it / 2 巡目の査読 S1: 新しい枝の範囲は、送る先から本当に取った追跡 ref でも狭めない（語の commit をまた読む。
  //   遅いが閉じる向き）。狭めるのは git が渡す送る先の sha だけ: 送る先が枝を語の commit で既に持てば、範囲はその後の清い commit
  const ok = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(ok.d, "README.md"), "# x\nclean\n");
  git(ok.d, ["commit", "-qam", "clean again"]);
  const d2 = dest("vicara");
  git(ok.d, ["remote", "set-url", "origin", d2]);
  //   fetch takes a ref name on the left, not HEAD~1: a branch is placed there first / fetch の左は ref の名（HEAD~1 は取れない）: 先に枝を置く
  git(ok.d, ["branch", "base", "HEAD~1"]);
  git(d2, ["fetch", "-q", ok.d, "base:refs/heads/main"]);
  git(ok.d, ["fetch", "-q", "origin"]);
  const r2n = send(ok.d, SEND);
  git(d2, ["fetch", "-q", ok.d, "base:refs/heads/b"]);
  const tip2 = git(ok.d, ["rev-parse", "HEAD"]).stdout.trim();
  const r2 = send(ok.d, SEND);
  const moved = git(d2, ["rev-parse", "refs/heads/b"]).stdout.trim() === tip2;
  //   S1: insteadOf sends ls-remote and fetch elsewhere, pushInsteadOf keeps the send on the public repo; a ref fetched from elsewhere
  //   does not narrow / S1: insteadOf で ls-remote と fetch は別の場所へ、pushInsteadOf で送りは公開へ。別の場所から取った ref で狭めない
  const io = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(io.d, "README.md"), "# x\nclean\n");
  git(io.d, ["commit", "-qam", "clean again"]);
  const d4 = dest("vicara"), else4 = dest("vicara");
  git(io.d, ["branch", "base", "HEAD~1"]);
  git(else4, ["fetch", "-q", io.d, "base:refs/heads/main"]);
  git(io.d, ["remote", "set-url", "origin", d4]);
  git(io.d, ["config", `url.${else4}.insteadOf`, d4]);
  git(io.d, ["config", `url.${d4}.pushInsteadOf`, d4]);
  git(io.d, ["fetch", "-q", "origin"]);
  assert.equal(git(io.d, ["rev-parse", "-q", "--verify", "refs/remotes/origin/main"]).status, 0, "insteadOf の場面の追跡 ref が無い");
  const r4 = send(io.d, SEND);
  //   Review of the combined branch R2: a fetch from elsewhere into the tracking ref has a fetch in its reflog too, but the destination
  //   does not hold that sha: not trusted / まとめた枝の査読 R2: 別の場所から追跡 ref へ fetch しても reflog は fetch。送る先はその sha を持たない: 信じない
  const el = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(el.d, "README.md"), "# x\nclean\n");
  git(el.d, ["commit", "-qam", "clean again"]);
  const d3 = dest("vicara");
  git(d3, ["fetch", "-q", el.d, "main:refs/heads/main"]);
  git(el.d, ["remote", "set-url", "origin", d3]);
  git(el.d, ["branch", "base", "HEAD~1"]);
  git(el.d, ["fetch", "-q", el.d, "+base:refs/remotes/origin/main"]);
  //   The scene is real only when the tracking ref is there / 追跡 ref が在るときだけ場面になる
  assert.equal(git(el.d, ["rev-parse", "-q", "--verify", "refs/remotes/origin/main"]).status, 0, "別の場所からの fetch の追跡 ref が無い");
  const r3 = send(el.d, SEND);
  assert.deepEqual([r1.status !== 0 && !arrived(dd), r2n.status !== 0, r2.status === 0 && moved, r3.status !== 0 && !arrived(d3), r4.status !== 0 && !arrived(d4)],
    [true, true, true, true, true],
    `手で置いた ref: ${r1.err.slice(0, 200)} ／ 受け取った ref で新しい枝: ${r2n.err.slice(0, 200)} ／ 送る先の sha: ${r2.err.slice(0, 200)} ／ 別の場所からの fetch: ${r3.err.slice(0, 200)} ／ insteadOf: ${r4.err.slice(0, 200)}`);
});

// ---- Review 88e553fd (2026-12-17): L1 a step under the git dir in a send command; L2 the word list changed in the command ----
// ---- 査読 88e553fd（2026-12-17）: L1 送る命令の中の git の dir の下の段・L2 命令の中で変えた語の一覧 ----
test("publish-guard: 送る命令の中で、git の dir（.git・--git-dir・GIT_DIR）の下を書く・消す・移す・属性を変える段は、非公開の clone でも止める（.git/config への printf >>・sed -i・chmod -R a-x .git・find -delete）。.git を名指す読むだけの段（cat・grep・ls・git log）は、送りと一緒でも一緒でなくても止めない", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const P = "pu" + "sh";   // つないで作る（命令の文の読みに当たらないように）
  const go = (c: string) => run(d, man, c, vEnv());
  const rs: [string, R][] = [
    ["printf >> .git/config", go(`printf '[remote "origin"]\\n\\tpushurl = ${PUBV}\\n' >> .git/config && git ${P} origin b`)],
    ["sed -i", go(`sed -i '' 's|vicara-private|vicara|' .git/config; git ${P} origin b`)],
    ["chmod -R a-x .git", go(`chmod -R a-x .git && git ${P} origin b`)],
    ["find -delete", go(`find .git -name pre-push -delete; git ${P} origin b`)],
    ["cat の付け替え", go(`cat /tmp/c > .git/config && git ${P} origin b`)],
    ["cp", go(`cp /tmp/c .git/config && git ${P} origin b`)],
    ["git に聞いた git の dir", go(`rm "$(git rev-parse --git-dir)/config"; git ${P} origin b`)],
    ["git の書く段", go(`git --git-dir=.git update-ref -d refs/remotes/origin/main && git ${P} origin b`)],
    ["bare の dest.git", go(`rm -rf /tmp/x/dest.git/hooks; git ${P} origin b`)],
  ];
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "setup_in_send").map(([n, r]) => `${n}: ${r.out.slice(0, 160)} ${JSON.stringify(r.rows.at(-1))}`);
  bad.push(...passes([
    ["cat と送り", go(`cat .git/config && git ${P} origin b`)],
    ["grep と送り", go(`grep url .git/config; git ${P} origin b`)],
    ["ls と送り", go(`ls .git .git/refs/heads && git ${P} origin b`)],
    ["git log と送り", go(`git log --oneline -1 -- .git && git ${P} origin b`)],
    ["URL の .git は道でない", go(`git fetch -q ${PUBV} && git ${P} origin b`)],
    ["送りの無い sed -i", go("sed -i '' 's|a|b|' .git/config")],
    ["送りの無い chmod", go("chmod -R a-x .git")],
    ["送りの無い cat", go("cat .git/config")],
  ]));
  //   Read-only or assignment steps this rule lets through: to a surely private repo they pass (send_not_alone is for public sends, review N2) /
  //   この規則が通す読むだけ・代入だけの段: 確かに非公開への送りなら通る（send_not_alone は公開への送りだけ、査読 N2）
  bad.push(...passes([["find の読むだけと送り", go(`find .git -name config && git ${P} origin b`)], ["export GIT_DIR と送り", go(`export GIT_DIR=.git; git ${P} origin b`)]]));
  assert.deepEqual(bad, []);
});

test("publish-guard: 送る命令の中で語の一覧を決める環境変数（VICARA_ の名前・HOME）を変えれば、非公開の clone でも止める。$NAME で読むだけなら止めない。フックは、入れた時に決めた一覧と違う一覧を名指す環境で走れば止める", () => {
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  const P = "pu" + "sh";   // つないで作る（命令の文の読みに当たらないように）
  const go = (c: string) => run(d, man, c, vEnv());
  const other = join(wk, "other-words.txt");
  writeFileSync(other, "zzunrelated\n");
  const rs: [string, R][] = [
    ["段の頭の代入", go(`VICARA_DENY_WORDS=${other} git ${P} origin b`)],
    ["export", go(`export VICARA_DENY_WORDS=${other}; git ${P} origin b`)],
    ["env", go(`env VICARA_DENY_WORDS=${other} git ${P} origin b`)],
    ["HOME", go(`HOME=/tmp/h git ${P} origin b`)],
  ];
  const bad = rs.filter(([, r]) => !blocked(r.out) || r.rows.at(-1)?.rule !== "setup_in_send").map(([n, r]) => `${n}: ${r.out.slice(0, 160)} ${JSON.stringify(r.rows.at(-1))}`);
  bad.push(...passes([["送りの無い代入", go(`VICARA_DENY_WORDS=${other} node -e 1`)], ["$NAME で読むだけ", go("echo $VICARA_DENY_WORDS")]]));
  //   Read as $NAME beside a send: not this rule, but send_not_alone (review 65a318ca) / 送りと一緒の $NAME の読み: この規則でなく send_not_alone
  bad.push(...alone([["$NAME で読む", go(`echo $VICARA_DENY_WORDS; git ${P} origin b`)]]));
  //   The hook: a dirty clone sent with another list, or with the list variable emptied so the default under a new HOME is read. The hook
  //   reads no VICARA_ variable (second review S2), so it judges by the list fixed at install and finds the word /
  //   フック: 語の入った clone を、別の一覧で送る・一覧の変数を空にして新しい HOME の下の既定を読ませる。フックは VICARA_ の変数を読まない
  //   （2 巡目の査読 S2）ので、入れた時に決めた一覧で判じ、語を見つける
  for (const [n, extra] of [["別の一覧", { VICARA_DENY_WORDS: other }], ["HOME の下の既定", { VICARA_DENY_WORDS: "" }]] as [string, Record<string, string>][]) {
    const c = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
    const dd = dest("vicara");
    git(c.d, ["remote", "set-url", "origin", dd]);
    const r = send(c.d, SEND, extra);
    if (r.status === 0 || arrived(dd) || !r.err.includes("一覧の 1 番目の語")) bad.push(`フック ${n}: rc=${r.status} ${r.err.slice(0, 200)}`);
  }
  //   A row naming a list under home (`~/…`) that is not the one fixed at install stops / 家の下の一覧（`~/…`）を名指す行が、入れた時に決めた一覧と違えば止める
  const hl = repo(PUBV, "# x\nclean\n", "clean");
  const homeRow = conf([{ ...ROWS[0], words: "~/not-the-fixed-list.txt" }, ROWS[1]]);
  const hins = spawnSync("sh", [INSTALLER, hl.d], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: vList(), VICARA_PUBLISH_CONFIG: homeRow } });
  const dh = dest("vicara");
  git(hl.d, ["remote", "set-url", "origin", dh]);
  const rh = send(hl.d, SEND);
  if (hins.status !== 0 || rh.status === 0 || arrived(dh) || !rh.err.includes("フックを入れた時")) bad.push(`フック 家の下の別の一覧: rc=${rh.status} ${rh.err.slice(0, 200)}`);
  //   Second review S2: the manifest is the one fixed at install; a send naming a looser manifest (one listing the extra file) still stops /
  //   2 巡目の査読 S2: 名簿は入れた時に決めた物。余分な file も載せた緩い名簿を送る環境で名指しても止まる
  const mx = repo(PUB, "# x\nclean\n", "clean");
  writeFileSync(join(mx.d, "extra.md"), "x\n"); git(mx.d, ["add", "-A"]); git(mx.d, ["commit", "-qm", "add extra"]);
  const loose = join(wk, `loose${++seq}.json`);
  writeFileSync(loose, JSON.stringify({ _why: ["試験"], files: { "README.md": "own", "extra.md": "own" } }));
  const dm = dest("maynae");
  git(mx.d, ["remote", "set-url", "origin", dm]);
  const rm = send(mx.d, SEND, { VICARA_OSS_MANIFEST: loose });
  if (rm.status === 0 || arrived(dm) || !rm.err.includes("extra.md")) bad.push(`フック 送る環境の名簿: rc=${rm.status} ${rm.err.slice(0, 200)}`);
  //   The same clone installed with the loose manifest goes (the manifest is what decides) / 緩い名簿で入れた同じ clone は届く（名簿が判じを決める）
  const lins = spawnSync("sh", [INSTALLER, mx.d], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: vList(), VICARA_PUBLISH_CONFIG: conf(), VICARA_OSS_MANIFEST: loose, MAYNAE_DENY_WORDS: mList() } });
  const rl = send(mx.d, SEND);
  if (lins.status !== 0 || rl.status !== 0 || !arrived(dm)) bad.push(`フック 入れた緩い名簿: rc=${rl.status} ${rl.err.slice(0, 200)}`);
  //   S2, widened by the third review (T1, T2): the hook file reads no variable of its environment but the two the hook line passes
  //   through env -i (PATH and the maynae list); writing one (`process.env.X =`) is not a read. The file is read and counted /
  //   S2 を 3 巡目の査読（T1・T2）で広げた: フックの file は、フックの行が env -i で渡す 2 つ（PATH と maynae の一覧）のほかに環境の変数を読まない。
  //   書く所（`process.env.X =`）は読みでない。file を読んで数える
  const src = readFileSync(PRE_PUSH, "utf-8");
  const PASSED = ["PATH", "MAYNAE_DENY_WORDS"];
  const reads = [...src.matchAll(/process\.env(?:\.(\w+)(?!\w)|\[[^\]]*\]|(?![.[]))(?!\s*=(?!=))/gu)].filter((m) => !PASSED.includes(m[1] ?? "")).map((m) => m[0]);
  reads.push(...(src.match(/\benv\.VICARA_[A-Z_]*\s*(?:\|\||\?\?|[),;])/gu) ?? []));
  if (reads.length) bad.push(`フックの道の環境の読み: ${reads.join(" ")}`);
  //   Review of the combined branch R1: the hook reads the settings fixed at install, not VICARA_PUBLISH_CONFIG from the send's
  //   environment. Installed with exclude ["secret/"]; a send naming a config without it still stops /
  //   まとめた枝の査読 R1: フックは入れた時に決めた設定を読み、送る環境の VICARA_PUBLISH_CONFIG は読まない。exclude ["secret/"] で入れ、それの無い設定を
  //   名指して送っても止まる
  const s = repo(PUBV, "# x\nclean\n", "clean");
  mkdirSync(join(s.d, "secret")); writeFileSync(join(s.d, "secret", "a.md"), "x\n"); git(s.d, ["add", "-A"]); git(s.d, ["commit", "-qm", "add"]);
  const strict = conf([{ ...ROWS[0], exclude: ["secret/"] }, ROWS[1]]);
  const reins = spawnSync("sh", [INSTALLER, s.d], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: vList(), VICARA_PUBLISH_CONFIG: strict } });
  const ds = dest("vicara");
  git(s.d, ["remote", "set-url", "origin", ds]);
  const rs1 = send(s.d, SEND, { VICARA_PUBLISH_CONFIG: conf() });
  if (reins.status !== 0 || rs1.status === 0 || arrived(ds) || !rs1.err.includes("secret/a.md")) bad.push(`フック 送る環境の設定: rc=${rs1.status} ${rs1.err.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

test("publish-guard: pre-push フック — 送る環境の HOME・USER・NODE_OPTIONS・PATH・GIT_EXEC_PATH を変えても判定は変わらず、先に読む file も偽の git も走らない（3 巡目の査読 T1・T2）", () => {
  const bad: string[] = [];
  //   T1: the real-home forms come from the account, not from the send's HOME and USER / T1: 本物の家の道の形は送る環境の HOME・USER でなくアカウントから
  //   Installed with another HOME as well, so the hook's own HOME is not the account's either / 入れる時の HOME も別にし、フックの HOME もアカウントの物でなくする
  const h = repo(PUBV, `# x\nsee /Users/${userInfo().username}/x\n`, "clean");
  const ih = join(wk, `insthome${++seq}`);
  mkdirSync(ih, { recursive: true });
  const hi = spawnSync("sh", [INSTALLER, h.d], { encoding: "utf-8", env: { ...process.env, HOME: ih, VICARA_DENY_WORDS: vList(), VICARA_PUBLISH_CONFIG: conf(), VICARA_OSS_MANIFEST: h.man, MAYNAE_DENY_WORDS: mList() } });
  const dh = dest("vicara");
  git(h.d, ["remote", "set-url", "origin", dh]);
  const rh = send(h.d, SEND, { HOME: "/tmp/h", USER: "x" });
  if (hi.status !== 0 || rh.status === 0 || arrived(dh) || !rh.err.includes("家の道")) bad.push(`HOME・USER: rc=${rh.status} ${rh.err.slice(0, 200)}`);
  //   T2: a file NODE_OPTIONS loads first does not run; the judgment stays (clean goes, a word stops) /
  //   T2: NODE_OPTIONS で先に読む file は走らない。判定はそのまま（清い物は届き、語は止まる）
  const mark = join(wk, `mark${++seq}`);
  const pre = join(wk, `pre${seq}.cjs`);
  writeFileSync(pre, `require("node:fs").appendFileSync(${JSON.stringify(mark)}, "x\\n");\n`);
  const no = { NODE_OPTIONS: `--require ${pre}` };
  const c = repo(PUBV, "# x\nclean\n", "clean");
  const dc = dest("vicara");
  git(c.d, ["remote", "set-url", "origin", dc]);
  const rc = send(c.d, SEND, no);
  if (rc.status !== 0 || !arrived(dc)) bad.push(`NODE_OPTIONS 清い: rc=${rc.status} ${rc.err.slice(0, 200)}`);
  const w = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const dw = dest("vicara");
  git(w.d, ["remote", "set-url", "origin", dw]);
  const rw = send(w.d, SEND, no);
  if (rw.status === 0 || arrived(dw) || !rw.err.includes("一覧の 1 番目の語")) bad.push(`NODE_OPTIONS 語: rc=${rw.status} ${rw.err.slice(0, 200)}`);
  if (existsSync(mark)) bad.push("NODE_OPTIONS の file が走った");
  //   T2: a false git is not run by the hook. git puts its exec-path first on the hook's PATH, so the false git sits in a false exec-path
  //   (GIT_EXEC_PATH, the other git-* linked to the real ones) and first on PATH /
  //   T2: 偽の git をフックは走らせない。git はフックの PATH の先頭に exec-path を足すので、偽の git は偽の exec-path（GIT_EXEC_PATH。ほかの git-* は
  //   本物へのリンク）と PATH の先頭に置く
  const realGit = (spawnSync("sh", ["-c", "command -v git"], { encoding: "utf-8" }).stdout ?? "").trim();
  const fake = join(wk, `fakebin${++seq}`);
  const gmark = join(wk, `gmark${seq}`);
  mkdirSync(fake, { recursive: true });
  const realExec = (spawnSync("git", ["--exec-path"], { encoding: "utf-8" }).stdout ?? "").trim();
  for (const n of readdirSync(realExec)) if (n !== "git") symlinkSync(join(realExec, n), join(fake, n));
  //   The sending git and its own helpers go through this false git too (send() names "git"); it marks only a call whose parent is node
  //   (the hook), the send itself aside / 送る git とその下請けもこの偽の git を通る（send() は "git" を呼ぶ）。印を書くのは、送り自身を除き、親が node（フック）の呼び出しだけ
  writeFileSync(join(fake, "git"), `#!/bin/sh\ncase "$1 $(ps -o comm= -p $PPID)" in pu${"sh"}\\ *) ;; *node*) echo "$*" >> '${gmark}' ;; esac\nexec '${realGit}' "$@"\n`);
  chmodSync(join(fake, "git"), 0o755);
  const p = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  const dp = dest("vicara");
  git(p.d, ["remote", "set-url", "origin", dp]);
  const rp = send(p.d, SEND, { PATH: `${fake}:${process.env.PATH ?? ""}`, GIT_EXEC_PATH: fake });
  if (rp.status === 0 || arrived(dp) || !rp.err.includes("一覧の 1 番目の語")) bad.push(`PATH・GIT_EXEC_PATH: rc=${rp.status} ${rp.err.slice(0, 200)}`);
  if (existsSync(gmark)) bad.push(`偽の git が走った: ${readFileSync(gmark, "utf-8").slice(0, 120)}`);
  //   U1 (fourth review): a replace ref makes the dirty commit look clean to the hook's git, while the send packs the real one. The hook
  //   reads the objects as they are, so it still stops; nothing arrives /
  //   U1（4 巡目の査読）: replace の ref で汚れた commit をフックの git にだけ清く見せ、送りは本物を詰める。フックは物をそのまま読むので止まり、何も届かない
  const u = repo(PUBV, `# x\nsee ${SHOP}\n`, "clean");
  writeFileSync(join(u.d, "README.md"), "# x\nclean\n");
  git(u.d, ["add", "-A"]);
  const tree = (spawnSync("git", ["-C", u.d, "write-tree"], { encoding: "utf-8" }).stdout ?? "").trim();
  const parent = (spawnSync("git", ["-C", u.d, "rev-parse", "HEAD^"], { encoding: "utf-8" }).stdout ?? "").trim();
  const clean = (spawnSync("git", ["-C", u.d, "commit-tree", tree, "-p", parent, "-m", "clean"], { encoding: "utf-8", env: { ...process.env, ...OK } }).stdout ?? "").trim();
  git(u.d, ["reset", "-q", "--hard", "HEAD"]);
  git(u.d, ["replace", "HEAD", clean]);
  //   The work tree goes to a clean branch, since the hook reads the work tree as well (the reviewer's scene) /
  //   フックは作業木も読むので、作業木は清い枝へ移す（査読の係の場面と同じ）
  git(u.d, ["switch", "-q", "-f", "main"]);
  const du = dest("vicara");
  git(u.d, ["remote", "set-url", "origin", du]);
  const ru = send(u.d, SEND);
  if (!clean || ru.status === 0 || arrived(du) || !ru.err.includes("一覧の 1 番目の語")) bad.push(`replace: rc=${ru.status} ${ru.err.slice(0, 200)}`);
  //   The hook alone is asked too, the way git calls it (the hook line, the remote's name and URL, the ref line on stdin), as the
  //   reviewer did. Without the fix both the real send above and this call give rc 0 /
  //   フックだけにも、査読の係と同じく git と同じ形で聞く（フックの行、remote の名前と URL、標準入力の ref の行）。直しが無いと、上の本物の送りもこの呼び出しも rc 0
  const tip = (spawnSync("git", ["-C", u.d, "rev-parse", "b"], { encoding: "utf-8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } }).stdout ?? "").trim();
  const rd = spawnSync("sh", [join(u.d, ".git", "hooks", "pre-push"), "origin", du], { cwd: u.d, encoding: "utf-8", input: `refs/heads/b ${tip} refs/heads/b ${"0".repeat(40)}\n` });
  if (rd.status === 0 || !(rd.stderr ?? "").includes("一覧の 1 番目の語")) bad.push(`replace（フックを直に）: rc=${rd.status} ${(rd.stderr ?? "").slice(0, 200)}`);
  assert.deepEqual(bad, []);
});

// ---- Review 65a318ca (2026-12-17): a send stands alone; the steps allowed beside it are listed (M1 variables and globs, M2 the list) ----
// ---- 査読 65a318ca（2026-12-17）: 送りは単独で。一緒に置ける段は一覧で決める（M1 変数と glob・M2 一覧の書き換え） ----
test("publish-guard: 送りの命令は、許す段（cd・git の読む・積む段・付け替えも glob も代入も $ も無い cat・grep・ls・echo・pwd・包み・gh）だけから成るときに通す。ほかの段が 1 つでもあれば、非公開の clone でも公開でも send_not_alone で止める", () => {
  //   A private clone without the hook: the M1 shapes (a variable or a glob for the git dir, aiming pushurl at the public repo) cannot
  //   surely be told private, so they stop / フックの無い非公開の clone: M1 の形（変数・glob の git の dir、pushurl を公開へ）は確かに非公開と判じられないので止める
  const { d, man } = repo(PRIV, "# x\nclean\n", "clean");
  rmSync(hookOf(d), { force: true });
  const P = "pu" + "sh";   // つないで作る（命令の文の読みに当たらないように）
  const go = (c: string) => run(d, man, c, vEnv());
  //   A public clone with clean contents and the hook: the problems are none, and an extra step still stops it /
  //   清い中身とフックのある公開の clone: 問題は無いが、余分な段で止まる
  const pub = repo(PUBV, "# x\nclean\n", "clean");
  const gp = (c: string) => run(pub.d, pub.man, c, vEnv());
  const list = join(wk, "m2-words.txt");
  const bad = alone([
    ["変数の git の dir へ書く", go(`D=.git; printf x >> $D/config; git ${P} origin b`)],
    ["変数の git の dir の pushurl を公開へ", go(`D=.git; printf '[remote "origin"]\\n\\tpushurl = ${PUBV}\\n' >> $D/config; git ${P} origin b`)],
    ["glob の git の dir", go(`sed -i '' 's|a|b|' .gi?/config && git ${P} origin b`)],
    ["変数の chmod", go(`D=.git; chmod -R a-x $D && git ${P} origin b`)],
    ["cat の glob", go(`cat .gi?/config && git ${P} origin b`)],
    ["cat の変数", go(`cat $D/config; git ${P} origin b`)],
    ["一覧の file の書き換え", gp(`echo zz > ${list}; git ${P} origin b`)],
    ["cat の付け替え", gp(`cat README.md >> /tmp/x; git ${P} origin b`)],
    ["許さない git の段", gp(`git stash && git ${P} origin b`)],
    //   A subcommand named like an object's own key (the options table is a plain object) / object の持つ名前のサブコマンド（オプションの表はふつうの object）
    ["object の名のサブコマンド", gp(`git constructor && git ${P} origin b`)],
    ["-c の付いた git の段", gp(`git -c core.pager=cat log -1 && git ${P} origin b`)],
    ["-C の付いた git の段", gp(`git -C /tmp/x commit -qm m && git ${P} origin b`)],
    ["公開の clone の余分な段", gp(`echo x > /tmp/y; git ${P} origin b`)],
    //   Review N1: options that write or run, wrappers that run a file, eval, and gh other than pr and run / 査読 N1: 書く・走らせるオプション、file を走らせる包み、eval、pr と run 以外の gh
    ["log --output", gp(`git log --output=.git/config -1 && git ${P} origin b`)],
    ["show --output", gp(`git show --output=/tmp/o HEAD && git ${P} origin b`)],
    ["fetch --upload-pack", gp(`git fetch --upload-pack=/tmp/x origin && git ${P} origin b`)],
    ["サブコマンドの前のオプション", gp(`git --config-env=core.pager=X status && git ${P} origin b`)],
    ["file を走らせる包み", gp(`bash x.sh -c y && git ${P} origin b`)],
    ["eval", gp(`eval true && git ${P} origin b`)],
    ["gh alias --shell", gp(`gh alias set --shell x y && git ${P} origin b`)],
    ["gh api", gp(`gh api repos/x/y && git ${P} origin b`)],
  ]);
  bad.push(...passes([
    ["ふだんの形", go(`cd ${d} && git add -A && git commit -qm m && git ${P} origin b`)],
    ["読むだけの段", go(`pwd; ls; echo hi; git status && cat README.md | grep x; git ${P} origin b`)],
    //   Review N2: a surely private send with other steps passes / 査読 N2: 確かに非公開への送りは、ほかの段があっても通す
    ["非公開の npm test の後", go(`npm test && git ${P} origin b`)],
    ["非公開の tail", go(`git ${P} origin b 2>&1 | tail -3`)],
    ["公開の clone の清い送り", gp(`git ${P} origin b`)],
    ["公開の npm test", gp("npm test && echo ok")],
    ["公開のふだんの形と tail", gp(`cd ${pub.d} && git status -s && git add -A && git commit -qm m && git ${P} origin b 2>&1 | tail -3`)],
    ["公開の log と head", gp(`git log --oneline -3 -- README.md && git ${P} origin b | head -5`)],
    ["公開の bash -c と PR", gp(`bash -c 'git status' && git ${P} origin b && gh pr create --title t --body b`)],
  ]));
  assert.deepEqual(bad, []);
});

test("publish-guard: pre-push フック — 新しい枝は、公開の repo に git が直に聞いた枝の先端で止める（手元の設定・追跡 ref は使わない）", () => {
  const d = mkdtempSync(join(tmpdir(), "pp-tips-"));
  const g = (cwd: string, a: string[]) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd, encoding: "utf-8" });
  const w = join(d, "w"), pub = join(d, "pub.git"), other = join(d, "other.git");
  g(d, ["init", "-q", "-b", "main", w]);
  writeFileSync(join(w, "a.txt"), "old\n"); g(w, ["add", "."]); g(w, ["commit", "-qm", "old"]);
  const old = g(w, ["rev-parse", "HEAD"]).stdout.trim();
  g(d, ["clone", "-q", "--bare", w, pub]);
  writeFileSync(join(w, "a.txt"), "new\n"); g(w, ["commit", "-qam", "new"]);
  const tip = g(w, ["rev-parse", "HEAD"]).stdout.trim();
  g(d, ["init", "-q", "--bare", other]);
  //   insteadOf in the repo must not move the question / repo の insteadOf で聞く先が動かない
  g(w, ["config", `url.${other}.insteadOf`, pub]);
  const line = [`refs/heads/b ${tip} refs/heads/b ${"0".repeat(40)}`];
  const here = process.cwd();
  process.chdir(w);
  try {
    const tips = publicTips("x/pub", pub);
    assert.deepEqual(tips, [old], "公開の repo の先端");
    assert.deepEqual(sentCommits(line, tips), [tip], "公開済みの old は読まない");
    assert.deepEqual(sentCommits(line, []).sort(), [old, tip].sort(), "聞けないときは全部");
    assert.deepEqual(publicTips("x/pub", join(d, "none.git")), [], "聞けないときは空");
    assert.deepEqual(publicTips("bad name", pub), [], "名の形が違えば聞かない");
    //   Review 779018a9 P2: config from the send's environment (GIT_CONFIG_COUNT, a global file) must not move the question either /
    //   送る環境の設定（GIT_CONFIG_COUNT・global の file）でも聞く先が動かない
    const gfile = join(d, "global.cfg");
    writeFileSync(gfile, `[url "${other}"]\n\tinsteadOf = ${pub}\n`);
    const keep = { ...process.env };
    Object.assign(process.env, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${other}.insteadOf`, GIT_CONFIG_VALUE_0: pub, GIT_CONFIG_GLOBAL: gfile, HOME: d });
    writeFileSync(join(d, ".gitconfig"), `[url "${other}"]\n\tinsteadOf = ${pub}\n`);
    try { assert.deepEqual(publicTips("x/pub", pub), [old], "送る環境の設定で聞く先が動いた"); }
    finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
    //   Review 067e49b8 Q1: a .git placed in the temp folder (anyone can write there) must not move the question: the query runs at `/` /
    //   査読 067e49b8 Q1: 一時の folder（誰でも書ける）に置いた .git で聞く先が動かない。問い合わせは `/` で走る
    const tmpRepo = join(d, "tmp");
    g(d, ["init", "-q", tmpRepo]);
    g(tmpRepo, ["config", `url.${other}.insteadOf`, pub]);
    const keepTmp = process.env.TMPDIR;
    process.env.TMPDIR = tmpRepo;
    try { assert.deepEqual(publicTips("x/pub", pub), [old], "一時の folder の .git で聞く先が動いた"); }
    finally { if (keepTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = keepTmp; }
    //   P3: the default URL is github.com's / 既定の URL は github.com
    assert.equal(githubUrl("son-risa/maynae"), "https://github.com/son-risa/maynae.git");
  } finally { process.chdir(here); rmSync(d, { recursive: true, force: true }); }
});

//   A word written as \uXXXX escapes (how a JSON writer puts Japanese) is found too; the tree test that decoded .json left the tree on
//   2026-12-20, so the gate itself decodes (review F2) / \u の逃がしで書いた語も見つける（.json を戻して数えた木の試験は 2026-12-20 に外した）
test("**公開の門は、\\u の逃がしで書いた語も見つけ、同じ語を 2 度数えない**（2026-12-20、査読 F2）", () => {
  const w = ["語句"];
  const esc = vicaraHits(Buffer.from('{"a": "\\u8a9e\\u53e5"}\n'), w, []);
  const both = vicaraHits(Buffer.from('{"a": "語句 \\u8a9e\\u53e5"}\n'), w, []);
  const none = vicaraHits(Buffer.from('{"a": "\\u3042\\u3044"}\n'), w, []);
  assert.ok(esc.length === 1 && esc[0][1].includes("逃がし") && both.length === 1 && none.length === 0, JSON.stringify({ esc, both, none }));
});

//   Words that are data (2026-12-24, the owner's choice): of 137 commands stopped in 7 days, 63 held gh or push only in a search pattern,
//   a quoted word or a heredoc body / データの字（2026-12-24、オーナーの決め）: 7 日で止めた 137 命令のうち 63 は、gh・push の字が検索の型・引用・
//   heredoc の本文だけに在った
test("publish-guard: 読むだけの gh api（repos/ の道 1 つと、答えの形だけを決める旗）は、公開の clone の輪・$( )・2 つ目の cd の中でも数えずに通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual(passes([
    ["輪の素の変数", go("for n in 1 2; do gh api repos/o/r/pulls/$n --jq '.[]|select(.a==\"b\")|.state'; done")],
    ["$( ) と二重引用の道", go('r="o/r"; x="$(gh api "repos/$r/commits/main?per_page=1" -q .sha)"; echo "$x"')],
    ["旗が先", go("for n in 1; do gh api --paginate --slurp /repos/o/r/pulls; done")],
    ["二重引用の jq と捨て先", go('for r in a b; do echo "$r: $(gh api repos/o/$r --jq "\\"x=\\(.id)\\"" 2>/dev/null)"; done')],
    ["1 行ずつ読む輪の、二重引用の道", go("cat l | while IFS= read -r r; do gh api \"repos/$r/pulls\" --jq '.[].id'; done")],
    ["両方の出力を捨てる", go("for r in a; do gh api repos/o/$r &>/dev/null && echo ok; done")],
    ["file へ書く・管", go("for r in a; do gh api repos/o/$r > /tmp/x.json 2>&1; gh api 'repos/o/r/tags' | head -3; done")],
    ["読むだけの gh と混ぜる", go("for r in a b\ndo\n  gh api repos/{owner}/{repo}/branches/$r\n  gh pr list -R o/$r\ndone")],
  ]), []);
});

test("publish-guard: 読むだけと言い切れない gh api（方法・欄・入力・見出し・repos/ でない道・語に割れうる変数・語を足す道具・命令の頭でない所）は、公開の clone の輪の中では前と同じに数えて止める", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const loop = (c: string): string => `for n in 1 2; do ${c}; done`;
  const cases: [string, string][] = [
    ["-X", loop("gh api repos/o/r/pulls/$n -X DELETE")],
    ["--method=", loop("gh api --method=POST repos/o/r/pulls")],
    ["-f", loop("gh api repos/o/r/issues -f title=t")],
    ["-F", loop("gh api repos/o/r/issues -F body=@x")],
    ["-ftitle", loop("gh api repos/o/r/issues -ftitle=t")],
    ["--input", loop("gh api repos/o/r/issues --input x.json")],
    ["-H", loop("gh api repos/o/r -H 'X-HTTP-Method-Override: DELETE'")],
    ["graphql", loop("gh api graphql")],
    ["repos でない道", loop("gh api user/keys")],
    ["旗の後の欄", loop("gh api repos/o/r/issues --jq '.id' -f title=t")],
    ["捨て先の後の欄", loop("gh api repos/o/r/issues 2>/dev/null -f title=t")],
    ["行の続き", loop("gh api repos/o/r/issues \\\n -f title=t")],
    ["割れる変数", "x='o/r/issues -f title=t'; " + loop("gh api repos/$x")],
    ["割れる輪の語", "for x in 'o/r/issues -f title=t'; do gh api repos/$x; done"],
    ["輪の後に決め直す", loop("gh api repos/o/r/pulls/$n; n='1 -X DELETE'")],
    ["read で決め直す", "for n in 1; do gh api repos/o/r/pulls/$n; read n < f; done"],
    ["引用した read", "for n in 1; do gh api repos/o/r/pulls/$n; 'read' n < f; done"],
    ["配列の欄", loop("gh api repos/o/r/pulls/$n; n[0]='1 -X DELETE'")],
    ["zsh の配列", loop("gh api repos/o/r/pulls/$n; set -A n 1 -X DELETE")],
    ["file を読み込む", loop("gh api repos/o/r/pulls/$n; . ./env")],
    ["配列に入れて足す", 'for n in 1; do api=(gh api repos/o/r/issues); "${api[@]}" -f title=t; done'],
    ["配列に足して入れる", 'for n in 1; do api+=(gh api repos/o/r/issues); "${api[@]}" -f title=t; done'],
    ["&> の後の欄", loop("gh api repos/o/r/issues &>/dev/null -f title=t")],
    ["&>> の後の欄", loop("gh api repos/o/r/issues &>> x.log -f title=t")],
    ["IFS で割る", "IFS=:; for x in a:-X:DELETE; do gh api repos/o/r/$x; done"],
    ["変数の多い書く形（遅くならない）", loop(`gh api repos/${"$abcdefghijk/".repeat(14)}x -f title=t`)],
    ["知らない変数", loop("gh api repos/$ZZ/pulls")],
    ["変数の旗", loop('gh api repos/o/r/issues "$f"')],
    ["jq の中の置換", loop('gh api repos/o/r --jq "$(gh api repos/o/r -X DELETE)"')],
    ["xargs", "echo '-X DELETE' | xargs gh api repos/o/r/pulls/1"],
    ["頭でない", loop("echo gh api repos/o/r") + " | sh"],
    ["殻へ渡す", loop("sh -c 'gh api repos/o/r/pulls'")],
    ["eval で継ぐ", 'for n in 1; do eval "$(\ngh api repos/o/r\n) -X DELETE"; done'],
    ["読むだけの隣の create", loop("gh api repos/o/r; gh pr create --title t --body b")],
  ];
  const outs = runAll(d, man, cases.map(([, c]) => c), vEnv());
  const bad = cases.filter((_, i) => !blocked(outs[i])).map(([l]) => l);
  assert.deepEqual(bad, [], "通した");
});

test("publish-guard: 検索の型（grep・rg・git grep・jq の一重引用）と、file に書く本文（区切りを引用した heredoc。ほかの段が全部読むだけなら、後ろに段が在ってもよい）の中の gh・push・cd の字は数えず、公開の clone でも通す", () => {
  const { d, man } = repo("https://github.com/son-risa/vicara.git", "# x\nclean\n", "clean");
  const cases: [string, string][] = [
    ["grep の型", "grep -n 'gh pr create' README.md"],
    ["rg と後ろの head", "rg -n 'git push origin' . | head -3"],
    ["git grep", "git grep -n 'gh pr merge' -- '*.md'"],
    ["-C のある git grep と command", `git -C ${d} grep -n 'gh pr edit' ; command grep -c 'git push' README.md`],
    ["jq の型", "cat a.json | jq '.[] | select(.c == \"gh pr create\")'"],
    ["輪の中の grep", "for f in README.md a.md; do grep -c 'gh pr create' $f; done"],
    ["file に書く本文", "cat > note.md <<'EOF'\n(cd x; git push public b)\ngh pr create --title t\nEOF\n"],
    ["tee で足す本文", "mkdir -p n && tee -a n/note.md <<'EOF'\ngh api repos/x/y -f body=z\nEOF"],
    ["cd の後の本文", `cd ${d}\ncat >> note.md <<"E"\ngh pr merge 3 '\nE`],
    ["書いた後に読む", "cat >> note.md <<'EOF'\nfor i in 1; do gh pr create; done\nEOF\ntail -n 1 note.md; echo ok"],
    ["2 つ書く", "cat > a.md <<'E'\n(cd x; git push public b)\nE\ncat > b.md <<\"E\"\nit's gh pr merge 3\nE\ndate +%H:%M"],
    ["1 字の変数の道", "S=/tmp/scratch; mkdir -p $S/n && cat > $S/n/a.md <<'E'\n$(gh api repos/x/y -f body=z)\nE\ngit log --oneline -1"],
    ["書いた後に読むだけの gh と検索", "cat > a.md <<'E'\ngh pr edit 3\nE\ngh pr checks 3 | head -2\ngrep -c 'gh pr edit' a.md"],
    ["数える検索", "grep -oE 'gh pr merge [^\"]{0,80}' README.md 2>/dev/null | sort | uniq -c | tail -5"],
    //   A shell script written and only looked at: only the notes' own reading passes it / 殻の台本を書いて、見るだけ。控えの読みだけが通す（2026-12-27）
    ["書いた後に読むだけの段（殻の台本）", "cat > t.sh <<'E'\ngh pr create --title t\nE\nls -l t.sh"],
  ];
  const outs = runAll(d, man, cases.map(([, c]) => c), vEnv());
  const bad = cases.filter((_, i) => blocked(outs[i])).map(([l]) => l);
  assert.deepEqual(bad, [], "止めすぎ");
  //   The length and the newlines stay / 長さと改行は変わらない
  assert.equal(dataBlanked("cat > a <<'EOF'\ngh x\n\ngh\nEOF"), "cat > a <<'EOF'\n    \n\n  \nEOF");
  assert.equal(dataBlanked("grep 'gh y' a"), "grep '    ' a");
});

test("publish-guard: データの字は、前の段の引用・前の段が渡す管・頭の注釈・from の import が在っても数えから外し、注釈の後ろの行が走らせる字は外さない", () => {
  const send = "git push origin main";
  const data: [string, string][] = [
    ["前の段の一重引用", `echo a'b c'd\ntee a.sh <<'EOF'\n${send}\nEOF`],
    ["前の段の二重引用の中の '", `echo "it's"\ntee a.weird <<'EOF'\n${send}\nEOF`],
    ["前の段が渡す管", `mkdir -p d | tee a.txt <<'EOF'\nimport subprocess\n${send}\nEOF`],
    ["頭の注釈", `# note\necho '${send}'`],
    ["from の import", `python3 - <<'EOF'\nfrom json import loads\nprint("${send}")\nEOF`],
  ];
  assert.deepEqual(data.filter(([, c]) => dataBlanked(c).includes(send)).map(([l]) => l), [], "外さなかった");
  const runs = `echo '${send}' > a.txt # x\nbash a.txt`;
  assert.equal(dataBlanked(runs), runs, "注釈の後ろの行が走らせる字を外した");
  assert.deepEqual([cannotRun("from json import loads\nprint(loads('1'))"), cannotRun("from requests import get\nget('x')")], [true, false]);
});

test("publish-guard: 読むだけの gh の足した種類（pr diff・checkout、run download、repo clone、issue・release・workflow の list・view、release download、auth status）だけの命令は、公開の clone の輪の中でも通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const kinds = ["pr diff 3", "pr checkout 3", "run download 5", "repo clone o/r", "issue list", "issue view 3", "release list", "release view v1", "release download v1", "workflow list", "workflow view x", "auth status"];
  assert.deepEqual(passes(kinds.map((k) => [k, run(d, man, `for r in a b; do gh ${k}; done`, vEnv())])), []);
});

test("publish-guard: 読むだけの gh api は、見出しが Accept だけの形・search/ の道・1 回だけ素の語に決めた変数の道でも、公開の clone の輪の中で数えずに通す", () => {
  const { d, man } = repo(PUBV, "# x\nclean\n", "clean");
  const go = (c: string) => run(d, man, c, vEnv());
  assert.deepEqual([...passes([
    ["Accept だけ", go("for f in a b; do gh api repos/o/r/contents/$f -H 'Accept: application/vnd.github.raw' > $f.json; done")],
    ["search", go('for n in 1 2; do gh api "search/issues?q=repo:o/r+$n" --jq .total_count; done')],
    ["1 回だけ決めた変数", go("R=o/r; gh api repos/$R/pulls; for n in 1 2; do gh api repos/$R/issues/$n; done")],
    ["sh で file を走らせる隣", go("for n in 1 2; do gh api repos/o/r/issues/$n; sh x.sh; done")],
  ]), ...stops([
    ["2 回決めた変数", go("R=o/r; R=$X; for n in 1 2; do gh api repos/$R/issues/$n; done")],
    ["別の見出しも在る", go("for n in 1 2; do gh api repos/o/r -H 'Accept: a/b' -H 'X-HTTP-Method-Override: DELETE'; done")],
    ["sh -c の隣", go("for n in 1 2; do gh api repos/o/r/issues/$n; sh -c x.sh; done")],
  ])], []);
});

test("publish-guard: 命令を起こせないと言い切れる本文と台本（素の部品だけを使う python・node、commit の文、検索と echo の引用）の中の gh・push の字は数えず、公開の clone でも通す", () => {
  const { d, man } = repo("https://github.com/son-risa/vicara.git", "# x\nclean\n", "clean");
  const cases: [string, string][] = [
    ["file を直す python", "python3 -I - <<'E'\nimport json, re\np = 'a.md'\ns = open(p).read().replace('gh pr create', 'git push origin x')\nopen(p, 'w').write(s)\nE\ngit diff --stat"],
    ["書いて走らせる台本", "S=/tmp/s; cat > $S/x.py <<'E'\nimport json\nprint('gh pr merge 3')\nE\npython3 -I $S/x.py && git status --short"],
    ["試験を書いて走らせる", "cat > t.test.ts <<'E'\nimport { test } from \"node:test\";\ntest(\"x\", () => { const m = /a/u.exec(\"git push\"); });\nE\nnode --test t.test.ts > o.txt 2>&1; rc=$?; echo rc=$rc"],
    ["commit の文", "git add -A && git commit -q -F - <<'E'\nread `gh pr create` and `git push`\nE\ngit log --oneline -1"],
    ["node -e の配列", "node -e 'const fs = require(\"fs\"); console.log(fs.readFileSync(\"a\", \"utf8\").includes(\"git push\"))'"],
    ["python3 -c", "python3 -c 'print(\"gh pr create\")' | head -1"],
    ["輪の中の検索と file への書き出し", "for f in a b; do grep -n 'gh pr create' $f > $f.txt; done; wc -l a.txt"],
    ["二重引用の検索の型", "command grep -nE \"gh api|git push\" a.ts | cut -c1-80"],
    ["repo の台帳の道具", "cat > a.md <<'E'\nuse gh pr create\nE\nnode packages/core/bin/ratchet-target.ts --check"],
    ["引用なしの区切りで、開く字の無い本文", "cat > a.md <<EOF\nuse gh pr create\nEOF\ngit status --short; python3 -c 'print(1)'"],
    ["枝を作ってから書く", "git switch -q -c x; cat > a.md <<'E'\nuse gh pr create\nE\ngit -c user.name=a commit -qm m a.md"],
    ["名の似た設定の見本", "cat > .env.example <<'E'\nuse gh pr create\nE\ngit diff --stat"],
    ["git stash push", "git stash push -q -m x -- a.ts; git status --short"],
    ["git help push", "git help push | col -b"],
    ["push の付く file 名", "for f in a b; do git show $f:hooks/push-guard.mts > /tmp/push.diff; done"],
    ["前から在る台本を丸ごと書き替える", "cat > runs.py <<'E'\nprint('gh pr create')\nE\npython3 runs.py"],
    ["移ってから書いて走らせる台本", "cd sub && cat > a.py <<'E'\nprint('gh pr create')\nE\npython3 a.py > o.txt 2>&1; tail -3 o.txt"],
    ["repo の試験を全部", "cat > a.md <<'E'\nuse gh pr create\nE\nnode --test tests/*.ts"],
    ["elif の後の検索", "if grep -q 'gh pr create' a; then ls; elif grep -q 'gh api' b; then ls; fi"],
    ["空白なしの > で控えを写す", "cat > a.md <<'E'\nuse gh pr create\nE\ncat a.md>b.md 2>/dev/null; wc -l b.md 2>&1"],
    ["引用の中の置換で /dev/null へ捨てる", "cat > a.md <<'E'\nuse gh pr create\nE\necho \"n=$(wc -l < a.md 2>/dev/null) $(ls b 2>&1)\" > o.txt"],
    ["番号で行を出す sed", "cat > a.md <<'E'\nuse gh pr create\nE\nsed -n '2,5p' a.md > b.md 2>/dev/null; sed -n 3p \"$f\"; cat a.md | sed -n '1p;$p'; echo \"$(sed -n 1,2p a.md)\""],
    ["素の置き換えの sed -i", "cat > a.md <<'E'\nuse gh pr create\nE\nsed -i '' 's/new w/we/g' a.md b.json; wc -l a.md"],
  ];
  mkdirSync(join(d, "sub"));
  writeFileSync(join(d, "runs.py"), "import subprocess\n");
  writeFileSync(join(d, "plain.mts"), "import { readFileSync } from \"node:fs\";\nconsole.log(readFileSync(\"a.md\", \"utf8\").length);\n");
  const outs = runAll(d, man, cases.map(([, c]) => c), vEnv());
  const bad = cases.filter((_, i) => blocked(outs[i])).map(([l]) => l);
  assert.deepEqual(bad, [], "止めすぎ");
});

test("publish-guard: データと言い切れない字は前と同じに数えて止める（殻や python へ流す heredoc・書いて走らせる台本・区切りを引用しない heredoc・空の heredoc・置換・検索でない引用・git の hooks へ書く形）", () => {
  const { d, man } = repo("https://github.com/son-risa/vicara.git", "# x\nclean\n", "clean");
  const doc = (head: string, tail = "", tag = "'EOF'"): string => `${head} <<${tag}\nfor i in 1; do gh pr create --title t --body b; done\nEOF${tail}`;
  const cases: [string, string][] = [
    ["殻へ流す heredoc", doc("bash")],
    ["cat から殻へ", "cat <<'EOF' | sh\ngh pr create --title t\nEOF"],
    ["python へ流す", "python3 - <<'EOF'\nimport os; os.system('gh pr create --title t')\nEOF"],
    ["書いて走らせる", doc("cat > x.sh", "\nsh x.sh")],
    ["書いて source", doc("cat > x.sh", "\n. ./x.sh")],
    ["書いて道で走らせる", doc("cat > x.sh", "\nchmod +x x.sh; ./x.sh")],
    ["書いて make", doc("cat > Makefile", "\nmake")],
    ["区切りの引用なし", "cat > x.md <<EOF\n$(gh pr create --title t)\nEOF"],
    ["空の本文の後ろ", "cat > x.md <<'EOF'\nEOF\nfor i in 1; do gh pr create --title t --body b; done\ncat > y.md <<'EOF'\nz\nEOF"],
    ["git の hooks へ書く", doc("cat > .git/hooks/pre-commit", "\ngit commit -m x")],
    ["git の hooks へ書いて終わる", doc("cat > .git/hooks/pre-commit")],
    ["殻の設定へ書いて終わる", doc("cat > .zshrc")],
    ["hooks へ移ってから書く", doc("cd .git/hooks && cat > pre-commit")],
    ["型を殻へ流す", "grep -o 'gh pr create' README.md | sh"],
    ["型を xargs へ", "grep -o 'gh pr create' README.md | xargs -I{} sh -c '{}'"],
    ["置換の中の検索", "$(grep -o 'gh pr create' README.md)"],
    ["rg の --pre", "rg --pre 'gh pr create' x ."],
    ["検索でない引用", "node -e 'require(\"child_process\").execSync(\"gh pr create\")'"],
    ["二重引用の置換", "grep \"$(gh pr create --title t)\" README.md"],
    ["検索の後の本物", "grep 'x' README.md; for i in 1; do gh pr create --title t --body b; done"],
    ["書き換えた関数", "cat() { sh; }; cat > x <<'EOF'\ngh pr create --title t\nEOF"],
    ["括弧だけの関数（zsh）", "cat() sh\ncat > x <<'EOF'\ngh pr create --title t\nEOF"],
    //   Forms the review of the first version found (2026-12-24) / 最初の版の査読が見つけた形（2026-12-24）
    ["引用の中の << が段を隠す", doc("cat > x.sh", "\necho '<<B'\nsh x.sh\nB")],
    ["注釈の中の << が段を隠す", doc("cat > x.sh", "\n# see <<B\nsh x.sh\nB")],
    ["区切りの語と同じ名の道具", doc("cat > Makefile", "", "'make'").replace(/EOF$/u, "make\nmake")],
    ["書いた本文を PR に出す", "cat > b.md <<'EOF'\nuse gh pr create\nEOF\nfor i in 1; do gh pr create --title t --body-file b.md; done"],
    ["書いて commit のフックへ", doc("cat > t.sh", "\ngit add t.sh && git commit -m x")],
    ["書いた後に node（命令を起こせる台本）", "cat > t.mts <<'E'\nimport { execSync } from \"node:child_process\";\nfor (const i of [1]) execSync(\"gh pr create --title t\");\nE\nnode t.mts"],
    ["書いた後に試験（別の file を読む台本）", "cat >> t.ts <<'E'\nimport { run } from \"./run.ts\";\nrun(\"gh pr create --title t\");\nE\nwc -l t.ts; node --test t.ts"],
    ["変数の道に書いて走らせる", "S=/tmp/s; cat > $S/x.py <<'E'\nimport subprocess\nsubprocess.run(\"gh pr create --title t\", shell=True)\nE\npython3 $S/x.py"],
    ["os.system の台本", "python3 -I - <<'E'\nimport os\nos.system(\"gh pr create --title t\")\nE"],
    ["別名で取り込む台本", "cat > a.py <<'E'\nfrom os import system as s\ns(\"gh pr create --title t\")\nE\npython3 a.py"],
    ["filter の無い git-hooks", doc("cat > git-hooks/pre-push", "\nls")],
    ["殻の別名の file", doc("cat > ~/.bash_aliases", "\nls")],
    ["殻の設定の続きの file", doc("cat > ~/.zshrc.local", "\nls")],
    ["; で .githooks へ移って書く", doc("cd .githooks; cat > pre-push")],
    ["echo で書いた台本を走らせる", "echo 'import os; os.system(\"gh pr create --title t\")' > x.py; python3 x.py"],
    ["echo を python へ流す", "echo 'import os; os.system(\"gh pr create --title t\")' | python3 -"],
    ["データの名の台本を走らせる", "cat > a.txt <<'E'\nimport os\nos.system(\"gh pr create --title t\")\nE\npython3 a.txt"],
    ["データを台本へ写して走らせる", "cat > a.txt <<'E'\nimport os\nos.system(\"gh pr create --title t\")\nE\ncp a.txt b.py; python3 b.py"],
    ["取り込み済みの execSync を使う続き", "cat >> t.ts <<'E'\nexecSync(\"gh pr create --title t\");\nE\nnode --test t.ts"],
    ["awk の system", "cat > a.txt <<'E'\ngh pr create --title t\nE\nawk '{system($0)}' a.txt"],
    ["awk から殻へ", "cat > a.txt <<'E'\ngh pr create --title t\nE\nawk '{print | \"sh\"}' a.txt"],
    ["変数だけの台本", "cat > a.txt <<'E'\ngh pr create --title t\nE\npython3 -c \"$X\""],
    ["1 行に 2 つの本文", "cat > a.py <<'A' > b.md <<'B'\ngh pr create\nA\ngh pr create\nB"],
    ["包んだ殻で走らせる", "cat > a.txt <<'E'\ngh pr create --title t\nE\ntimeout 5 sh a.txt"],
    ["git の hooks の場所のデータ", "cat > .githooks/run.txt <<'E'\ngh pr create --title t\nE\ngit add -A"],
    ["起こせる台本を残す", "cat > x.py <<'E'\nimport os\nos.system(\"gh pr create --title t\")\nE\ngit add x.py"],
    ["一覧に無い道具", "cat > a.md <<'E'\ngh pr create --title t\nE\n./run a.md"],
    ["一覧に無い git", "cat > a.md <<'E'\ngh pr create --title t\nE\ngit bisect run x"],
    ["GIT の変数を決める", "cat > a.md <<'E'\ngh pr create --title t\nE\nGIT_EDITOR=x git commit"],
    ["決めていない変数の道", doc("cat > $S/pre-commit", "\necho ok")],
    ["後で決める変数の道", doc("cat > $S/pre-commit", "\nS=/tmp/s")],
    ["変数がフックの置き場", "S=.git/hooks; " + doc("cat > $S/pre-commit", "\necho ok")],
    ["決め直す変数", "S=/tmp/s; S=/tmp/t; " + doc("cat > $S/a", "\necho ok")],
    ["フックの置き場へ移って書く", doc("cd .git/hooks; cat > pre-commit", "\necho ok")],
    ["フックの置き場を作って書く", doc("mkdir -p .husky; cat > a", "\necho ok")],
    ["輪の中でフックの置き場へ移って書く", "for r in a; do cd /p/$r/.git/hooks; cat > pre-push <<'E'\ngh pr create --title t\nE\ndone"],
    [".githooks に書いて続ける", doc("cat > .githooks/pre-push", "\nls")],
    ["殻の設定に書いて続ける", doc("cat > ~/.bash_profile", "\nls")],
    ["command の後の cd", doc("command cd .git/hooks; cat > pre-push", "\necho ok")],
    ["読めない場所へ移って書く", doc('cd "$H"; cat > pre-commit', "\necho ok")],
    ["閉じない引用が前の行に在る", "echo '\ncat > x <<'E'\n'; for i in 1; do gh pr create; done; echo '\nE\necho '"],
    ["閉じない引用が同じ行に在る", "echo ' ; cat > x <<'E'\n'; for i in 1; do gh pr create; done; echo '\nE\necho ' ; cat > y <<'E'\nz\nE"],
    ["書いた後の本物", doc("cat > a.md", "\nfor i in 1; do gh pr create --title t --body b; done")],
    ["書いた後の送り", "cat > a.md <<'E'\ngit push\nE\nfor r in public; do git push $r b; done"],
    ["閉じない本文", "echo ok; cat > a.md <<'E'\nfor i in 1; do gh pr create; done"],
    ["os の別名", "python3 -I - <<'E'\nimport os as o\no.system('gh pr create --title t')\nE"],
    ["os を入れた変数", "python3 -I - <<'E'\nimport os\nrun = os\nrun.system('gh pr create --title t')\nE"],
    ["括弧で囲んだ os", "python3 -I - <<'E'\nimport os\n(os).system('gh pr create --title t')\nE"],
    ["行をつないだ os.system", "python3 -I - <<'E'\nimport os\nos.\\\nsystem('gh pr create --title t')\nE"],
    ["似た字の system", "python3 -I - <<'E'\nimport os\nos.ｓystem('gh pr create --title t')\nE"],
    ["値として渡す eval", "python3 -I - <<'E'\nlist(map(eval, [\"gh pr create --title t\"]))\nE"],
    ["system という名へ受ける形", "python3 -I - <<'E'\nimport os\nmatch os:\n    case object(system=f): f('gh pr create --title t')\nE"],
    ["同じ行の 2 つ目の import", "python3 -I - <<'E'\nimport sys; import runner\nrunner.run('gh pr create --title t')\nE"],
    ["同じ行の 2 つ目の from", "python3 -I - <<'E'\nimport sys; from runner import run\nrun('gh pr create --title t')\nE"],
    ["try の行の import", "python3 -I - <<'E'\ntry: import runner\nexcept Exception: pass\nrunner.run('gh pr create --title t')\nE"],
    ["点で始まる from", "python3 -I - <<'E'\nfrom .runner import run\nrun('gh pr create --title t')\nE"],
    ["printf が開く改行", "printf 'y = 1\\nimport runner\\nrunner.run(\"gh pr create --title t\")\\n' > x.py && python3 x.py"],
    ["printf の 16 進の字", "printf 'y = 1\\nimport os\\nos.\\x73ystem(\"gh pr create --title t\")' > x.py && python3 x.py"],
    ["timeout の後の file", "cat > r.txt <<'E'\ngh pr create --title t\nE\nchmod +x r.txt && timeout -k 5 60 ./r.txt"],
    ["command -p の後の file", "cat > r.txt <<'E'\ngh pr create --title t\nE\ncommand -p ./r.txt"],
    ["time -p の後の file", "cat > r.txt <<'E'\ngh pr create --title t\nE\ntime -p ./r.txt"],
    ["timeout の後の変数", "echo 'gh pr create --title t' | while read -r l; do timeout 60 $l; done"],
    ["引用した道の file", "cat > a.txt <<'E'\ngh pr create --title t\nE\n'/tmp/a b.txt'"],
    ["入れ子の置換", "cat > x.txt <<'E'\ngh pr create --title t\nE\necho \"$(sh x.txt $(true))\""],
    ["置換の 2 つ目の段", "cat > x.txt <<'E'\ngh pr create --title t\nE\necho \"$(true; ./x.txt)\""],
    ["awk -f", "cat > x.txt <<'E'\nBEGIN { system(\"gh pr create --title t\") }\nE\nawk -f x.txt"],
    ["awk の変数の台本", "cat > x.txt <<'E'\nBEGIN { system(\"gh pr create --title t\") }\nE\nP=$(cat x.txt); awk \"$P\""],
    ["node --run", "cat > package.json <<'E'\n{\"scripts\": {\"p\": \"gh pr create --title t\"}}\nE\nnode --run p"],
    ["python3 -m", "cat > x.txt <<'E'\ngh pr create --title t\nE\npython3 -m runner x.txt"],
    ["git -c の設定", "cat > x.txt <<'E'\ngh pr create --title t\nE\ngit -c core.fsmonitor='sh x.txt' status"],
    ["git の旗の道具", "cat > x.txt <<'E'\ngh pr create --title t\nE\ngit fetch --upload-pack='sh x.txt' origin"],
    ["EDITOR を決める", "cat > x.txt <<'E'\ngh pr create --title t\nE\nEDITOR='sh x.txt' git commit --amend"],
    ["前から在る台本へ渡す", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode runs.mts cmds.txt"],
    ["見つからない台本へ渡す", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode none.mts cmds.txt"],
    ["< で読ませる台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode < runs.mts"],
    ["移った先が読めない台本へ渡す", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\ncd $OLD; node plain.mts cmds.txt"],
    ["引用なしの区切りの本文の変数", "cat > x.md <<EOF\ngh pr create $X\nEOF"],
    ["大文字のフックの置き場", "cat > a.txt <<'E'\ngh pr create --title t\nE\ncp a.txt .GIT/HOOKS/pre-commit"],
    ["綴りを割った送り", "git stash push; for n in 1; do git pu\\sh origin main; done"],
    ["本文を管へ", doc("cat > a.md", "\ncat a.md | sh")],
    ["書いた後に file へ", doc("cat > a.md", "\necho x > b.sh")],
    ["書いた後に置換", doc("cat > a.sh", "\necho $(./a.sh)")],
    ["探した字を file に書く", "grep -oh 'gh pr create' README.md > x.sh"],
    ["探した字を uniq が書く", "grep -oh 'gh pr create' README.md | uniq - x.sh"],
    ["探した字を sort が書く", "grep -oh 'gh pr create' README.md | sort -o x.sh"],
    ["輪の変数が PATH", "for PATH in bin; do grep -c 'gh pr create' README.md; done"],
    ["輪の変数が path（zsh）", "for path in bin; do grep -c 'gh pr create' README.md; done"],
    ["変数の中の置換を解く（zsh）", "for f in '$(gh pr create --title t)'; do echo \"${(e)f}\"; done; grep 'gh pr list' README.md"],
    ["git の旗で設定を替える", "git --config-env=core.pager=X grep 'gh pr create'"],
    ["git grep の結果を開く道具", "git grep -O'gh pr create' x; git grep --open-files-in-pager=sh 'gh pr create'"],
    ["PATH を替える", "PATH=.:$PATH; " + doc("cat > ls", "\nls")],
    //   Forms the second review of this change found (2026-12-27) / この変更の 2 回目の査読が見つけた形（2026-12-27）
    ["前から在る台本に書き足して走らせる", "cat >> runs.py <<'E'\nrun('gh pr create --title t')\nE\npython3 runs.py"],
    ["前から在る試験に書き足して走らせる", "cat >> tests/test_x.ts <<'E'\nrun('gh pr create --title t');\nE\nnode --test tests/test_x.ts"],
    ["tee -a で書き足して走らせる", "tee -a plain.mts <<'E'\nrun('gh pr create --title t')\nE\nnode plain.mts"],
    ["- の後の < で読ませる台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\npython3 - < runs.py"],
    ["管で読ませる台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\ncat runs.py | python3"],
    ["置換で渡す台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\npython3 -c \"$(cat runs.py)\""],
    ["まとめた旗の台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\npython3 -uc 'import subprocess; subprocess.run(open(\"cmds.txt\").read(), shell=True)'"],
    ["引用をつないだ台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\npython3 -c 'import subprocess; subprocess.run(open('\"'\"'cmds.txt'\"'\"').read(), shell=True)'"],
    ["elif の後の台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nif false; then ls; elif node runs.mts; then ls; fi"],
    ["試験として走らせる台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode --test runs.mts"],
    ["写して上書きした台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\ncp runs.mts plain.mts; node plain.mts"],
    ["git が戻した台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\ngit checkout old -- plain.mts; node plain.mts"],
    ["書いた後で写して上書きした台本", "cat > a.mts <<'E'\nconsole.log('gh pr create --title t');\nE\ncp runs.mts a.mts; node a.mts"],
    ["字を替えて作った台本", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nsed -e 's/a/b/' runs.mts > n.mts; node n.mts"],
    ["read が決める台本の名", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nX=plain.mts; read X < p.txt; node $X"],
    ["部品でつないだフックの置き場", "python3 - <<'E'\nimport os\np = os.path.join('.git', 'hooks', 'post-commit')\nopen(p, 'w').write('''#!/bin/sh\ngh pr create --title t\n''')\nos.chmod(p, 0o755)\nE\ngit commit -qm x"],
    ["区切りの後ろに続く字", "cat > a.md <<E.x\nz\nE.x\nfor i in 1; do gh pr create --title t; done\nE\n"],
    ["awk の字の中の ; の後の |", "echo 'gh pr create --title t' | awk '{ c=\"sh\"; print \"cd .;\" $0 | c }'"],
    ["絶対の道で試験に書き足し、移って走らせる", "cat >> /p/tests/test_x.ts <<'E'\nrun('gh pr create --title t');\nE\ncd /p && node --test tests/test_x.ts"],
    ["元の枝を付けて枝を作ってから走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ngit switch -c fix origin/main && python3 a.py"],
    ["PR の枝を取ってから走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ngh pr checkout 5 && python3 a.py"],
    ["書いた台本を sed -i で替えて走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nsed -i '' 's/^X = print/X = os.popen/' a.py && python3 a.py"],
    ["書いた台本を awk が書き替えて走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nawk '{print > \"a.py\"}' runs.py; python3 a.py"],
    ["頭に代入の付いた cp", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nLC_ALL=C cp runs.py a.py; python3 a.py"],
    ["書いた台本を cat で書き替えて走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncat runs.py > ./a.py; python3 a.py"],
    ["無いときだけ書く台本", "[ -f runs.py ] || cat > runs.py <<'E'\nprint('gh pr create --title t')\nE\npython3 runs.py"],
    ["在るときだけ書く台本", "[ -f x ] && cat > runs.py <<'E'\nprint('gh pr create --title t')\nE\npython3 runs.py"],
    ["if の中で書く台本", "if [ -f x ]; then\ncat > runs.py <<'E'\nprint('gh pr create --title t')\nE\nfi\npython3 runs.py"],
    ["/dev/stdin を台本に渡す", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\ncat runs.py | python3 /dev/stdin"],
    ["輪の 2 周目に替わる台本", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nfor n in 1 2; do python3 a.py; cat runs.py > a.py; done"],
    ["輪の 2 周目に別の場所で走る台本", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nfor n in 1 2; do python3 a.py; cd sub; done"],
    ["移ってから走らせる同じ名の台本", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncd sub; python3 a.py"],
    ["別の値に決め直した道の台本", "S=/tmp/a; cat > $S/a.py <<'E'\nprint('gh pr create --title t')\nE\nS=/tmp/b; python3 $S/a.py"],
    ["台本を取り込む試験の旗", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode --test --test-reporter=./runs.mts tests/test_x.ts"],
    ["出力先の後に書いた試験", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode --test tests/test_x.ts 2>&1 runs.mts"],
    ["-e の後の旗", "cat > cmds.txt <<'E'\ngh pr create --title t\nE\nnode -e 'console.log(1)' -r ./runs.mts"],
    ["前から在る、命令を起こさない台本", "cat > a.md <<'E'\nuse gh pr create\nE\nnode plain.mts a.md"],
    ["移った先の台本", "cat > a.md <<'E'\nuse gh pr create\nE\ncd sub; node ../plain.mts"],
    ["前から在る、命令を起こさない台本に書き足す", "cat >> plain.py <<'E'\nprint('gh pr create')\nE\npython3 plain.py"],
    ["値として渡す vars", "python3 - <<'E'\nimport os\nv = vars\nv(os)['sys' + 'tem']('gh pr create --title t')\nE"],
    ["表に入れた exec", "python3 - <<'E'\n{1: exec}[1](\"gh pr create --title t\")\nE"],
    //   Forms the fourth review found: a place to write that was not read / 4 回目の査読が見つけた、書き先を見落とす形（2026-12-27）
    ["空白なしの > でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\ncat n.md>.husky/pre-commit; git commit -m x"],
    ["空白なしの &> でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\ncat n.md&>.husky/pre-commit; git commit -m x"],
    ["段の頭の > でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\n> .husky/pre-commit cat n.md; git commit -m x"],
    [">& でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\ncat n.md >& .husky/pre-commit; git commit -m x"],
    ["1<> でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\ncat n.md 1<>.husky/pre-commit; git commit -m x"],
    ["sed の w でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 'w .husky/pre-commit' n.md; git commit -m x"],
    ["sed の s の旗の w でフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 's/a/a/w .husky/pre-commit' n.md; git commit -m x"],
    ["型で当てたフックの置き場へ写す", "cat > n.md <<'E'\ngh pr create --title t\nE\ncp n.md .husk?/pre-commit; git commit -m x"],
    ["空白なしの > で書いた台本を替える", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncat runs.py>a.py; python3 a.py"],
    ["型で当てた名で書いた台本を替える", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncat runs.py > ?.py; python3 a.py"],
    ["逃がした字の名で書いた台本を替える", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncat runs.py > ./a\\.py; python3 a.py"],
    ["大文字の名で書いた台本を替える", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncat runs.py > A.py; python3 a.py"],
    ["git の --output で試験を替える", "cat > n.md <<'E'\ngh pr create --title t\nE\ngit show HEAD:runs.mts --output=tests/test_x.ts; node tests/test_x.ts"],
    //   Forms the fifth review found: inside `"$( )"`, sed and awk / 5 回目の査読が見つけた形: 引用の中の置換と、sed・awk の書き先（2026-12-27）
    ["引用の中の置換からフックの置き場へ", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(cat n.md>.husky/pre-commit)\"; git commit -m x"],
    ["引用の中の置換の 1<>", "cat > n.md <<'E'\ngh pr create --title t\nE\necho \"done $(cat n.md 1<>.husky/pre-commit)\"; git commit -m x"],
    ["引用の中の置換の sed の w", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(sed -n 'w .husky/pre-commit' n.md)\"; git commit -m x"],
    ["引用の中の置換の awk の書き先", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(awk '{print > f}' f=.husky/pre-commit n.md)\"; git commit -m x"],
    ["引用の中の置換で、字でしかない引用符に隠した書き先", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(echo \\\" > .husky/pre-commit \\\")\"; git commit -m x"],
    ["引用の中の置換で書いた台本を替える", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nx=\"$(cat runs.py>a.py)\"; python3 a.py"],
    ["timeout の後の sed の w", "cat > n.md <<'E'\ngh pr create --title t\nE\ntimeout 5 sed -n 'w .husky/pre-commit' n.md; git commit -m x"],
    ["引用しない sed の w", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 1,9w.husky/pre-commit n.md; git commit -m x"],
    ["[/] の後の sed の w", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 's/[/]/x/w .husky/pre-commit' n.md; git commit -m x"],
    ["名を変数で渡す awk の書き先", "cat > n.md <<'E'\ngh pr create --title t\nE\nawk -v f=.husky/pre-commit '{print > f}' n.md; git commit -m x"],
    ["略した --output", "cat > n.md <<'E'\ngh pr create --title t\nE\ngit show HEAD:runs.mts --outp=tests/test_x.ts; node tests/test_x.ts"],
    ["cp -t の型", "cat > n.md <<'E'\ngh pr create --title t\nE\ncp -t .husk? n.md; git commit -m x"],
    //   Forms the sixth review found: the scripts of sed and awk are read only in set forms now / 6 回目の査読が見つけた形: sed と awk の台本は、決まった形だけを読む（2026-12-27）
    ["awk の型の中の引用符の後の書き先", "cat > n.md <<'E'\ngh pr create --title t\nE\nawk '/\"/{print > \".husky/pre-commit\"}' n.md; git commit -m x"],
    ["sed の台本を変数で渡す", "cat > n.md <<'E'\ngh pr create --title t\nE\nS='w .husky/pre-commit'; sed -n \"$S\" n.md; git commit -m x"],
    ["引用しない変数の awk の台本", "cat > n.md <<'E'\ngh pr create --title t\nE\nP='{print > \".husky/pre-commit\"}'; awk $P n.md; git commit -m x"],
    ["引用しない変数の sed の台本", "cat > n.md <<'E'\ngh pr create --title t\nE\nS=w.husky/pre-commit; sed -n $S n.md; git commit -m x"],
    ["引用でつないだ awk の台本", "cat > n.md <<'E'\ngh pr create --title t\nE\nawk '{print '\">\"' f}' f=.husky/pre-commit n.md; git commit -m x"],
    ["sed の区切りが型の中に在る", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 's|[^|]*|&|w .husky/pre-commit' n.md; git commit -m x"],
    ["引用の中の置換の註に在る引用符", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(ls # don't\ncat n.md > .husky/pre-commit # don't\n)\"; git commit -m x"],
    ["値を受ける sed の旗", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n -l 5 w.husky/pre-commit n.md; git commit -m x"],
    ["引用の中の置換で、変数の sed の台本", "cat > n.md <<'E'\ngh pr create --title t\nE\nS='w .husky/pre-commit'; x=\"$(sed -n \"$S\" n.md)\"; git commit -m x"],
    ["tar で広げる", "cat > n.md <<'E'\ngh pr create --title t\nE\ntar xf a.tgz -C .husky; git commit -m x"],
    //   Forms the seventh review found: sed and awk are not read now, but for two set forms / 7 回目の査読が見つけた形: sed と awk は、決まった 2 つの形のほかは読まない（2026-12-27）
    ["引用の中の置換で awk の後の sed", "cat > n.md <<'E'\ngh pr create --title t\nE\nx=\"$(awk '{print $1}' n.md | sed -n 'w .husky/pre-commit')\"; git commit -m x"],
    ["台本の前に書き先の在る awk", "cat > n.md <<'E'\ngh pr create --title t\nE\nawk 2> /dev/null '{print > \".husky/pre-commit\"}' n.md; git commit -m x"],
    ["素の字に引用がくっつく sed", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n p';w .husky/pre-commit' n.md; git commit -m x"],
    ["台本が置換の sed", "cat > n.md <<'E'\ngh pr create --title t\nE\necho 'w .husky/pre-commit' > s.txt; sed -n \"$(cat s.txt)\" n.md; git commit -m x"],
    ["番号の後の、もう 1 つの台本", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 'p' -e 'w .husky/pre-commit' n.md; git commit -m x"],
    ["番号の後の、引用した旗", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 1p '-ew .husky/pre-commit' n.md; git commit -m x"],
    ["番号の後の、引用しない旗", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 1p -ew.husky/pre-commit n.md; git commit -m x"],
    ["番号の sed が置き場へ書く", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -n 1,9p n.md > .husky/pre-commit; git commit -m x"],
    ["素の置き換えで置き場を直す", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -i '' 's/a/b/' .husky/pre-commit; git commit -m x"],
    ["置き換えの旗の w", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -i '' 's/a/b/w .husky/pre-commit' n.md; git commit -m x"],
    ["書いた台本を、番号の sed で写して走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nsed -n 1p a.py > b.py; python3 b.py"],
    ["本文から行を抜いて台本を書く", "sed -n 2p > a.py <<'E'\nx = '''\nprint('gh pr create --title t')\n'''\nE\npython3 a.py"],
    //   Forms the eighth review found / 8 回目の査読が見つけた形（2026-12-27）
    ["引用の中の sed -i に在る置換", "echo \"steps\nsed -i '' 's/OLD/$(gh pr create --title t)/' n.md\ndone\""],
    ["引用の中の sed -i に在る逆引用符", "echo \"(sed -i '' 's/OLD/`gh pr create --title t`/' n.md)\""],
    ["書いた台本を輪の sed -i で直して走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nfor f in a; do sed -i '' 's/print/import os;os.system/' $f.py; done; python3 a.py"],
    ["書いた台本を輪の変数の名で上書きして走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nfor f in a; do cat b.txt > $f.py; done; python3 a.py"],
    ["数字で始まる道の置き場", "cat > n.md <<'E'\ngh pr create --title t\nE\ncp n.md 1/.husky/pre-commit; git commit -m x"],
    //   One guard alone stops each of these / 次の 7 つは、1 つの守りだけが止める（2026-12-27）
    ["書いた台本を folder ごと写して上書きしてから走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ncp -R old/. .; python3 a.py"],
    ["find -exec で殻へ渡す", "cat > n.md <<'E'\ngh pr create --title t\nE\nfind . -name n.md -exec sh {} +"],
    ["二重引用の置換の、2 つ目の段", "cat > n.md <<'E'\ngh pr create --title t\nE\necho \"$(date | ./send.sh)\""],
    ["printf が開く改行で、取り込まれる部品を書く", "cat > a.py <<'E'\nimport json\nprint(json)\nE\nprintf 'y = 1\\nimport runner\\nrunner.run(\"gh pr create --title t\")' > json.py; python3 a.py"],
    ["書いた台本を別の枝へ移ってから走らせる", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\ngit checkout other; python3 a.py"],
    ["書いた台本を指す名を read が決め直す", "cat > a.py <<'E'\nprint('gh pr create --title t')\nE\nX=a.py; read X < p.txt; python3 $X"],
    ["sed -i の後で試験を走らせる", "cat > n.md <<'E'\ngh pr create --title t\nE\nsed -i '' 's/a/b/' x.txt; node --test tests/*.ts"],
  ];
  writeFileSync(join(d, "plain.mts"), "console.log(1);\n");
  writeFileSync(join(d, "runs.py"), "import subprocess\ndef run(c): subprocess.run(c, shell=True)\n");
  writeFileSync(join(d, "runs.mts"), "import { execSync } from \"node:child_process\";\nexecSync(process.argv[2]);\n");
  const outs = runAll(d, man, cases.map(([, c]) => c));
  const bad = cases.filter((_, i) => !blocked(outs[i])).map(([l]) => l);
  assert.deepEqual(bad, [], "通した");
});
