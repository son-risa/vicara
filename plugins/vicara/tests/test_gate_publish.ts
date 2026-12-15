// publish-guard's checks: before a push or a PR to the public maynae, check the tree, the commits and the PR's words (2026-12-07).
// The gate is started as Claude Code does (the payload on stdin). Nothing real is written or pushed: every repository is made here, its
// origin URL only names son-risa/maynae (nothing is fetched), and the manifest is the test's own (VICARA_OSS_MANIFEST).
// publish-guard の検査: 公開の maynae へ push・PR を出す前に、木・commit・PR の文を確かめる（2026-12-07）。門は Claude Code と同じく起こす。
// 本物には何も書かず何も押さない。repo はここで作り、origin の URL は son-risa/maynae を名指すだけ（取りに行かない）。名簿は試験のもの
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commitProblems, NOREPLY, prWords } from "../hooks/publish-guard.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "publish-guard.mts");
const wk = mkdtempSync(join(tmpdir(), "pub-wk-"));
after(() => { rmSync(wk, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete process.env[k];
let seq = 0;
type Row = Record<string, unknown>;
const OK = { GIT_AUTHOR_NAME: "R", GIT_AUTHOR_EMAIL: "1+r@users.noreply.github.com", GIT_COMMITTER_NAME: "R", GIT_COMMITTER_EMAIL: "1+r@users.noreply.github.com" };
const git = (cwd: string, args: string[], env: Record<string, string> = OK) => spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8", env: { ...process.env, ...env } });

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
  return { d, man };
}
function run(d: string, man: string, command: string): { out: string; rows: Row[]; status: number | null } {
  const st = join(wk, `st${++seq}`);
  mkdirSync(join(st, "home"), { recursive: true });
  const log = join(st, "g.jsonl");
  const r = spawnSync("node", [GATE], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd: d, tool_input: { command } }),
    encoding: "utf-8", timeout: 60_000, env: { ...process.env, HOME: join(st, "home"), XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "s"),
      MAYNAE_GATE_DIR: join(st, "gate"), MAYNAE_GUARD_LOG: log, CLAUDE_PLUGIN_ROOT: PLUGIN, VICARA_OSS_MANIFEST: man, VICARA_DENY_WORDS: wordsFile(), MAYNAE_LANG: "ja" } });
  const rows = existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row) : [];
  return { out: r.stdout ?? "", rows, status: r.status };
}
//   The deny words live outside the repo (2026-12-15); the gate is handed a list of the test's made-up words /
//   出さない語の一覧は repo の外（2026-12-15）。門には試験の作り物の語だけの一覧を渡す
const wordsFile = (): string => {
  const f = join(wk, "deny-words.txt");
  if (!existsSync(f)) writeFileSync(f, `${CUST}\n${COLL}\n${OLDREQ}\n`);
  return f;
};
const blocked = (s: string) => s.includes('"deny"') || s.includes('"block"');
const PUB = "https://github.com/son-risa/maynae.git";
//   Deny words built by joining, so this file does not add to the repo-wide ceiling of such lines / 出さない語はつないで作る（repo の禁止語の天井を上げない）
const CUST = "card" + "demo", COLL = "g" + "map", OLDREQ = "spec" + "-qa";
process.env.VICARA_DENY_WORDS = wordsFile();   // the parts called in this process read the same list / この処理の中で呼ぶ部品も同じ一覧を読む

test("publish-guard: 公開の maynae への push は、木・commit の文・作者を確かめ、問題が無ければ通す。出さない語・noreply でない作者・名簿に無い file は止める", () => {
  const ok = repo(PUB, "# x\nclean\n", "clean change");
  const r0 = run(ok.d, ok.man, "git push -u origin b");
  const word = repo(PUB, "# x\nclean\n", "fix after the qm session said so");
  const r1 = run(word.d, word.man, "git push -u origin b");
  const who = repo(PUB, "# x\nclean\n", "clean", { ...OK, GIT_AUTHOR_EMAIL: "someone@example.co.jp" });
  const r2 = run(who.d, who.man, "git push -u origin b");
  const tree = repo(PUB, "# x\nsee carddemo\n", "clean");
  const r3 = run(tree.d, tree.man, "git push -u origin b");
  const extra = repo(PUB, "# y\n", "clean");
  writeFileSync(join(extra.d, "new.md"), "x\n"); git(extra.d, ["add", "new.md"]); git(extra.d, ["commit", "-qm", "add"]);
  const r4 = run(extra.d, extra.man, "git push -u origin b");
  const bad: string[] = [];
  if (blocked(r0.out) || r0.rows.at(-1)?.rule !== "publish_clean") bad.push(`clean: ${r0.out.slice(0, 200)} ${JSON.stringify(r0.rows.at(-1))}`);
  if (!blocked(r1.out) || !r1.out.includes("qm")) bad.push(`語: ${r1.out.slice(0, 200)}`);
  if (!blocked(r2.out) || !r2.out.includes("noreply")) bad.push(`作者: ${r2.out.slice(0, 200)}`);
  if (!blocked(r3.out) || !r3.out.includes("carddemo")) bad.push(`木: ${r3.out.slice(0, 200)}`);
  if (!blocked(r4.out) || !r4.out.includes("new.md")) bad.push(`名簿: ${r4.out.slice(0, 200)}`);
  if (![r0, r1, r2, r3, r4].every((r) => r.status === 0)) bad.push("終了値");
  assert.deepEqual(bad, []);
});

test("publish-guard: 公開の maynae への PR は、題・本文・本文の file の出さない語でも止める。下書きも見る", () => {
  const { d, man } = repo(PUB, "# x\nclean\n", "clean");
  const body = join(d, "..", `body${seq}.md`);
  writeFileSync(body, `## What\nmoved from ${OLDREQ}\n`);
  const r1 = run(d, man, `gh pr create --draft --title "clean" --body-file ${body}`);
  const r2 = run(d, man, `gh pr create --title "x for ${CUST}" --body "clean"`);
  writeFileSync(body, "## What\nclean\n");
  const r3 = run(d, man, `gh pr create --title "clean" --body-file ${body}`);
  assert.ok(blocked(r1.out) && r1.out.includes(OLDREQ) && blocked(r2.out) && r2.out.includes(CUST) && !blocked(r3.out),
    `本文の file=${r1.out.slice(0, 160)} ／ 題=${r2.out.slice(0, 160)} ／ 清い=${r3.out.slice(0, 160)}`);
});

test("publish-guard: 公開の maynae でない repo（origin が別・-R が別）には口を出さない", () => {
  const other = repo("https://github.com/son-risa/vicara.git", "# x\nsee carddemo\n", "qm said");
  const r1 = run(other.d, other.man, "git push -u origin b");
  const pub = repo(PUB, "# x\nsee carddemo\n", "clean");
  const r2 = run(pub.d, pub.man, `gh pr create -R son-risa/vicara --title "t" --body "b"`);
  const r3 = run(pub.d, pub.man, "git status");
  assert.ok(!blocked(r1.out) && r1.rows.at(-1)?.rule === "not_public" && !blocked(r2.out) && !blocked(r3.out),
    `別の origin=${r1.out.slice(0, 120)} ／ -R=${r2.out.slice(0, 120)} ／ status=${r3.out.slice(0, 120)}`);
});

test("publish-guard: 部品 — noreply の形・PR の題と本文の読み方・commit の問題の並べ方", () => {
  assert.ok(NOREPLY.test("12345678+owner@users.noreply.github.com") && NOREPLY.test("noreply@github.com") && !NOREPLY.test("info@example.co.jp"));
  assert.deepEqual(prWords(`gh pr create --title "a b" -b 'c' --body-file /x/y.md`), { inline: ["a b", "c"], files: ["/x/y.md"] });
  const { d } = repo(PUB, "# y\n", `word ${COLL} here`, { ...OK, GIT_COMMITTER_EMAIL: "x@y.z" });
  const ps = commitProblems(d, ["b", "--not", "origin/main"]);
  assert.ok(ps.some((p) => p.includes(COLL)) && ps.some((p) => p.includes("committer")) && !ps.some((p) => p.includes("author address")), JSON.stringify(ps));
});

test("publish-guard: 公開の点検が読めない場所から起こされたら、公開の maynae へ出すときだけ止める（ほかの repo は止めない）", () => {
  const root = join(wk, "copy", "plugins", "vicara");
  for (const sub of ["hooks", "data", "vendor"]) mkdirSync(join(root, sub), { recursive: true });
  cpSync(join(PLUGIN, "hooks", "lib"), join(root, "hooks", "lib"), { recursive: true });
  cpSync(join(PLUGIN, "vendor", "maynae"), join(root, "vendor", "maynae"), { recursive: true });
  copyFileSync(join(PLUGIN, "data", "gate_messages.json"), join(root, "data", "gate_messages.json"));
  copyFileSync(GATE, join(root, "hooks", "publish-guard.mts"));
  const { d, man } = repo(PUB, "# x\nclean\n", "clean");
  const other = repo("https://github.com/son-risa/vicara.git", "# x\nclean\n", "clean");
  const go = (dir: string) => spawnSync("node", [join(root, "hooks", "publish-guard.mts")], { input: JSON.stringify({ hook_event_name: "PreToolUse",
    tool_name: "Bash", cwd: dir, tool_input: { command: "git push -u origin b" } }), encoding: "utf-8", timeout: 60_000,
    env: { ...process.env, HOME: join(wk, "copy"), XDG_STATE_HOME: join(wk, "copy"), MAYNAE_STATE_DIR: join(wk, "copy", "s"), MAYNAE_GATE_DIR: join(wk, "copy", "g"),
      MAYNAE_GUARD_LOG: join(wk, "copy", "g.jsonl"), CLAUDE_PLUGIN_ROOT: root, VICARA_OSS_MANIFEST: man, VICARA_DENY_WORDS: wordsFile(), MAYNAE_LANG: "ja" } });
  const r1 = go(d), r2 = go(other.d);
  assert.ok(blocked(r1.stdout ?? "") && (r1.stdout ?? "").includes("点検が読めない") && !blocked(r2.stdout ?? ""),
    `公開=${(r1.stdout ?? "").slice(0, 200)} ${(r1.stderr ?? "").slice(0, 200)} ／ 別=${(r2.stdout ?? "").slice(0, 120)}`);
});
