// Tests for vicara/oss/export.mts and publish-watch.mts on made-up repos in a temp dir, and the export of this repo's own tree.
// 一時 dir の作り物の repo で export.mts と publish-watch.mts を試す。この repo の木の書き出しも試す。
//
//     node --test vicara/oss/tests/test_export.ts
//
//   The list words are built by joining, so this file holds no word of any list / 一覧の語はつないで作る（この file はどの一覧の語も持たない）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { arraySpans, buildCopy, deadTargets, dropElements, excluded, parseReplace, runExport, TARGETS } from "../export.mts";
import { CI_PROC, ciBusy, outgoing, RESERVED, SKIP_MAX_SEC, skipRound, statePath, watchOnce } from "../publish-watch.mts";
import { verifyWritten } from "../blob-check.mts";
import { loadPublishConfig, type Target } from "../publish-config.mts";
import { GIT_NO_SWAP, GIT_PLACE_VARS } from "../check_oss.mts";
import { PRIVATE_ONLY, SNAPSHOT_MARK, skipInSnapshot } from "../public-snapshot.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..", "..");
const EXPORT = join(HERE, "..", "export.mts");
const W1 = "zq" + "xv" + "word", W2 = "\u30DD" + "\u30E0" + "\u30C3";   // made-up list words / 作り物の一覧の語
const NOREPLY = "1+t@users.noreply.github.com";

function sh(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", `user.email=${NOREPLY}`, "-c", "init.defaultBranch=main", ...args], { encoding: "utf-8" });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return (r.stdout ?? "").trim();
}
function put(root: string, p: string, body: string): void {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), body);
}
function filesUnder(root: string, dir = root, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) filesUnder(root, p, out); else out.push(relative(root, p));
  }
  return out;
}
/** Hits of the made-up words in every file of a tree (paths too) / 木の全部の file（道も）で作り物の語の当たり */
const wordHits = (root: string): string[] => filesUnder(root).flatMap((p) =>
  [W1, W2].filter((w) => p.includes(w) || readFileSync(join(root, p), "utf-8").normalize("NFKC").toLowerCase().includes(w.toLowerCase())).map((w) => `${p}: ${[W1, W2].indexOf(w) + 1}`));

type Fx = { d: string; src: string; clone: string; pub: string; env: NodeJS.ProcessEnv; commit: (m?: string) => void };
/** A made-up source repo with a config row, its origin, and the public copy's clone with its origin / 作り物の元の repo と写しの clone */
//   The default replace table: one made-up pair that touches nothing / 既定の置き換えの表: 何にも当たらない作り物の 1 組
const NO_HIT = `# made up\n${"qj" + "zz"}\tplain\n`;
/** `opts.replace`: the table's text (default NO_HIT), or null for a row without a table / 表の文（既定 NO_HIT）。null は表の無い行 */
function setup(t: { after: (f: () => void) => void }, row: Record<string, unknown> = {}, opts: { replace?: string | null } = {}): Fx {
  const table = opts.replace === undefined ? NO_HIT : opts.replace;
  const d = mkdtempSync(join(tmpdir(), "vicara-export-test-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const home = join(d, "home"), src = join(d, "src"), pub = join(d, "pub.git"), srcOrigin = join(d, "src.git");
  const clone = join(home, "clone");
  mkdirSync(home);
  put(home, "words.txt", `# made up\n${W1}\n${W2}\n`);
  if (table !== null) put(home, "replace.tsv", table);
  for (const b of [pub, srcOrigin]) { mkdirSync(b); sh(b, "init", "-q", "--bare"); }
  sh(d, "clone", "-q", pub, clone);
  sh(clone, "config", "user.email", NOREPLY);
  sh(clone, "config", "user.name", "t");
  sh(clone, "checkout", "-q", "-b", "main");
  mkdirSync(src);
  sh(src, "init", "-q");
  sh(src, "remote", "add", "origin", srcOrigin);
  put(src, ".vicara/publish.json", JSON.stringify({ version: 1, targets: [{
    repo: "o/pub", kind: "words", words: "$TEST_WORDS", exclude: ["secret/", "lists/words.txt", "overlay/"],
    export: { command: ["node", EXPORT, "--target", "o/pub", "--src", ".", "--overlay", "overlay"], clone: "~/clone", branch: "main",
      ...(table !== null ? { replace: "~/replace.tsv" } : {}) }, ...row }] }, null, 1) + "\n");
  put(src, "README.md", "# private readme\n");
  put(src, "lib/a.txt", "hello\n");
  put(src, "secret/x.txt", `${W1}\n`);
  put(src, "lists/words.txt", `${W1}\n${W2}\n`);
  put(src, "overlay/README.md", "# public readme\n");
  //   Nested and dot-folder overlay files (the intro pages and their Pages workflow) / 入れ子と点の folder の overlay（紹介の頁と Pages の流れ）
  put(src, "overlay/site/en/index.md", "# intro\n");
  put(src, "overlay/.github/workflows/pages.yml", "name: Pages\n");
  //   An executable overlay file (site/build.sh lost +x twice, 2026-12-18) / 実行の印の付いた overlay の file（2026-12-18 に 2 度印を失った）
  put(src, "overlay/site/build.sh", "#!/bin/sh\n"); chmodSync(join(src, "overlay/site/build.sh"), 0o755);
  //   The \u escape hides a word in the table; it must stay an escape in the copy / 表は \u の逃がしで語を隠す。写しでも逃がしのまま
  put(src, TARGETS, `[\n {\n  "file": "lib/a.txt",\n  "find": "hello",\n  "replace": "h\\u0065y",\n  "expect_red": "x"\n },\n`
    + ` {\n  "file": "secret/x.txt",\n  "find": "a",\n  "replace": "b",\n  "expect_red": "y"\n },\n`
    + ` {\n  "file": "lib/a.txt",\n  "find": "hello",\n  "replace": "bye",\n  "expect_red": "T: **${PRIVATE_ONLY[1]}"\n }\n]\n`);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, TEST_WORDS: join(home, "words.txt"), MAYNAE_GUARD_LOG: join(d, "guard.jsonl"),
    VICARA_PUBLISH_LOG: join(d, "publish.log"), VICARA_PUBLISH_STATE: join(d, "state"), VICARA_PUBLISH_REF: "" };
  const commit = (m = "c"): void => { sh(src, "add", "-A"); sh(src, "commit", "-q", "-m", m); sh(src, "push", "-q", "origin", "HEAD:main"); };
  commit("start");
  return { d, src, clone, pub, env, commit };
}

test("export: the copy holds no word of the list and no excluded path; the overlay replaces; dead targets are dropped (escapes kept); marker and own row written; a noreply commit, not pushed / 写しに一覧の語も外す道も無い", (t) => {
  const { src, clone, pub, env } = setup(t);
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(r.ok && r.commit, JSON.stringify(r.problems));
  assert.deepEqual(wordHits(clone), [], "一覧の語が写しに在る");
  const files = filesUnder(clone).sort();
  assert.ok(!files.some((p) => excluded(p, ["secret/", "lists/words.txt", "overlay/"])), files.join(","));
  assert.equal(readFileSync(join(clone, "README.md"), "utf-8"), "# public readme\n");
  assert.equal(readFileSync(join(clone, "site/en/index.md"), "utf-8"), "# intro\n");
  assert.equal(readFileSync(join(clone, ".github/workflows/pages.yml"), "utf-8"), "name: Pages\n");
  assert.equal(sh(clone, "ls-files", "-s", "site/build.sh").slice(0, 6), "100755", "the overlay lost +x / overlay の実行の印が落ちた");
  assert.ok(existsSync(join(clone, SNAPSHOT_MARK)));
  const own = JSON.parse(readFileSync(join(clone, ".vicara/publish.json"), "utf-8"));
  assert.ok(own.targets.length === 1 && own.targets[0].repo === "o/pub" && own.targets[0].export === undefined, JSON.stringify(own));
  const tt = readFileSync(join(clone, TARGETS), "utf-8");
  assert.equal(JSON.parse(tt).length, 1);
  assert.ok(tt.includes("h\\u0065y"), "the escape was decoded / 逃がしが戻った");
  assert.equal(sh(clone, "log", "-1", "--format=%ae"), NOREPLY);
  assert.equal(sh(pub, "for-each-ref").length, 0, "the export pushed / 台本が push した");
  //   The same source again: nothing changes, no new commit / 同じ元をもう一度: 変わらず commit も増えない
  const again = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(again.ok && again.commit === null, JSON.stringify(again));
});

test("export: a list word left in a kept file stops before the commit; the clone's HEAD stays / 残した語は commit の前に止める", (t) => {
  const { src, clone, env, commit } = setup(t);
  put(src, "lib/b.txt", `x ${W2.normalize("NFKD")} y\n`);
  commit();
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r.ok && r.commit === null && r.problems.some((p) => p.includes("lib/b.txt")), JSON.stringify(r.problems));
  assert.notEqual(spawnSync("git", ["-C", clone, "rev-parse", "-q", "--verify", "HEAD"]).status, 0, "committed / commit した");
  //   The check on the staged tree stops it before any commit object exists; a commit undone by the second check would leave one /
  //   add した木の点検が commit の物を作る前に止める。2 度目の点検で戻した commit なら物が残る
  const objs = spawnSync("git", ["-C", clone, "cat-file", "--batch-all-objects", "--batch-check=%(objecttype)"], { encoding: "utf-8" }).stdout;
  assert.equal(objs.split("\n").filter((l) => l === "commit").length, 0, "a commit was made and undone / commit を作って戻した");
});

test("export: the replace table (outside the repo) clears a word; a table named but missing stops, also in buildCopy itself; $NAME names it too / 置き換えの表で語を消す。表が無ければ止める", (t) => {
  const { src, clone, env, commit } = setup(t, {}, { replace: `# made up\n${W1}\tplain\n` });
  put(src, "lib/c.txt", `x ${W1} y\n`);
  commit();
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(r.ok && readFileSync(join(clone, "lib/c.txt"), "utf-8") === "x plain y\n", JSON.stringify(r.problems));
  rmSync(join(env.HOME!, "replace.tsv"));
  put(src, "lib/c.txt", "changed\n");
  commit();
  const r2 = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r2.ok && r2.problems.some((p) => p.includes("no replace table")), JSON.stringify(r2.problems));
  //   buildCopy stops on its own too (the watcher's command may call it without runExport) / buildCopy も自分で止める
  const cfg = loadPublishConfig({ root: src });
  const row = "error" in cfg ? null : cfg.config!.targets[0];
  assert.throws(() => buildCopy(src, { ...row!, root: src }, "HEAD", "overlay", env), /replace table missing/u);
  //   `$NAME`: an env variable holding the table's path, like the word list / 語の一覧と同じく env の名でも名指せる
  const named = join(env.HOME!, "named.tsv");
  writeFileSync(named, `${W1}\tplain\n`);
  const cfgText = readFileSync(join(src, ".vicara/publish.json"), "utf-8").replace('"~/replace.tsv"', '"$TEST_REPLACE"');
  put(src, ".vicara/publish.json", cfgText);
  put(src, "lib/c.txt", `y ${W1} y\n`);
  commit();
  const r3 = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env: { ...env, TEST_REPLACE: named } });
  assert.ok(r3.ok && readFileSync(join(clone, "lib/c.txt"), "utf-8") === "y plain y\n", JSON.stringify(r3.problems));
  const r4 = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r4.ok && r4.problems.some((p) => p.includes("no replace table")), JSON.stringify(r4.problems));
});

test("export: a row whose export has no replace table stops before any work, as no_list / 置き換えの表の無い行は no_list と同じく止める", (t) => {
  const { src, clone, env } = setup(t, {}, { replace: null });
  //   The clone on another branch: a stop before any work names the table, not the clone / clone の枝違い: 先に止まれば表の名を言う
  sh(clone, "checkout", "-q", "-b", "other");
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r.ok && r.problems[0].includes("no replace table") && r.files === 0, JSON.stringify(r));
  sh(clone, "symbolic-ref", "HEAD", "refs/heads/main");
  assert.notEqual(spawnSync("git", ["-C", clone, "rev-parse", "-q", "--verify", "HEAD"]).status, 0, "committed / commit した");
  //   buildCopy stops on its own as well (review 6ff21859 F4) / buildCopy も自分で止める（査読 F4）
  const cfg = loadPublishConfig({ root: src });
  const row = "error" in cfg ? null : cfg.config!.targets[0];
  assert.throws(() => buildCopy(src, { ...row!, root: src }, "HEAD", "overlay", env), /no replace table/u);
});

test("export: a second check that finds an unpushed commit's message undoes the new commit; an overlay file in exclude stops; a symlink stops / 2 度目の点検で当たれば commit を戻す。exclude の overlay は止める。symlink は止める", (t) => {
  const { src, clone, env, commit } = setup(t);
  //   An earlier commit in the clone, not pushed, whose message holds a list word: the staged tree is clean, the commit range is not /
  //   clone に push していない前の commit（文に一覧の語）: add した木は緑、commit の範囲は赤
  put(clone, "old.txt", "old\n");
  sh(clone, "add", "old.txt"); sh(clone, "commit", "-q", "-m", `note ${W1}`);
  const before = sh(clone, "rev-parse", "HEAD");
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r.ok && r.commit === null, JSON.stringify(r));
  assert.equal(sh(clone, "rev-parse", "HEAD"), before, "the new commit was not undone / 新しい commit を戻していない");
  //   An overlay file that sits in exclude / exclude に入る overlay の file
  put(src, "overlay/secret/y.txt", "y\n");
  commit();
  const cfg = loadPublishConfig({ root: src });
  const tg = { ...("error" in cfg ? null : cfg.config!.targets[0])!, root: src };
  assert.throws(() => buildCopy(src, tg, "HEAD", "overlay", env), /in exclude/u);
  sh(src, "rm", "-q", "overlay/secret/y.txt");
  //   A symlink in the source / 元の symlink
  spawnSync("ln", ["-s", "a.txt", join(src, "lib", "link.txt")]);
  commit();
  //   The half-made copy is removed on a stop (review afd87aad G3) / 止めたら作りかけの写しを消す（査読 G3）
  const own = mkdtempSync(join(tmpdir(), "vicara-export-own-"));
  t.after(() => rmSync(own, { recursive: true, force: true }));
  const was = process.env.TMPDIR;
  process.env.TMPDIR = own;
  try { assert.throws(() => buildCopy(src, tg, "HEAD", "overlay", env), /symlink/u); } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was; }
  assert.deepEqual(readdirSync(own), [], "the half-made copy stayed / 作りかけの写しが残った");
});

test("export: a symlink in the clone on the way of a copied file stops, and nothing is written through it (review afd87aad G2) / clone の道の symlink で止め、辿って書かない", (t) => {
  const { src, clone, env } = setup(t);
  const outside = mkdtempSync(join(tmpdir(), "vicara-export-outside-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  spawnSync("ln", ["-s", outside, join(clone, "lib")]);
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r.ok && r.problems.some((p) => p.includes("symlink in the clone")), JSON.stringify(r.problems));
  assert.deepEqual(readdirSync(outside), [], "wrote through the symlink / symlink を辿って書いた");
});

test("export: a .gitattributes that converts between blob and file stops (review afd87aad G1) / blob と file を変換する属性は止める", (t) => {
  const { src, clone, env, commit } = setup(t);
  put(src, ".gitattributes", "# made up\n*.md " + "id" + "ent\n");
  commit();
  const r = runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env });
  assert.ok(!r.ok && r.problems.some((p) => p.includes("converting attribute")), JSON.stringify(r.problems));
  assert.notEqual(spawnSync("git", ["-C", clone, "rev-parse", "-q", "--verify", "HEAD"]).status, 0, "committed / commit した");
});

test("export: stops with no word list, a dirty clone, a clone on another branch, a clone user.email that is not noreply, or a row without export / 止まる 5 つの形", (t) => {
  const { src, clone, env } = setup(t);
  const go = (e: NodeJS.ProcessEnv = env) => runExport({ src, target: "o/pub", ref: "HEAD", overlay: "overlay", env: e });
  const r1 = go({ ...env, TEST_WORDS: join(env.HOME!, "none.txt") });
  assert.ok(!r1.ok && r1.problems[0].includes("no word list"), JSON.stringify(r1.problems));
  assert.ok(go().ok);
  put(clone, "README.md", "dirty\n");
  const r2 = go();
  assert.ok(!r2.ok && r2.problems[0].includes("uncommitted"), JSON.stringify(r2.problems));
  sh(clone, "checkout", "-q", "--", ".");
  sh(clone, "checkout", "-q", "-b", "other");
  const r3 = go();
  assert.ok(!r3.ok && r3.problems[0].includes("not main"), JSON.stringify(r3.problems));
  sh(clone, "checkout", "-q", "main");
  sh(clone, "config", "user.email", "t@example.com");
  const r4 = go();
  assert.ok(!r4.ok && r4.problems[0].includes("noreply"), JSON.stringify(r4.problems));
  const r5 = runExport({ src, target: "o/other", ref: "HEAD", env });
  assert.ok(!r5.ok && r5.problems[0].includes("no row"), JSON.stringify(r5.problems));
});

test("export: the JSON array is cut by text, other bytes kept / 配列は文で切り、ほかの字はそのまま", () => {
  const text = `[\n {"a": "x,}]\\"", "b": [1, {"c": 2}]},\n {"a": "\\u0067"},\n {"a": 3}\n]\n`;
  assert.equal(arraySpans(text).length, 3);
  assert.equal(dropElements(text, new Set([1])), `[\n {"a": "x,}]\\"", "b": [1, {"c": 2}]},\n {"a": 3}\n]\n`);
  assert.equal(dropElements(text, new Set([0, 2])), `[\n {"a": "\\u0067"}\n]\n`);
  assert.deepEqual(JSON.parse(dropElements(text, new Set([0, 1, 2]))), []);
  assert.deepEqual(parseReplace("# c\na\tb\n\nno tab\nc\t\n"), [["a", "b"], ["c", ""]]);
});

test("watch: pushes when main moves, does nothing on the same tip, and stops (no push, a log line and a decision row) when the copy holds a list word / 見張り: 進めば push、同じなら何もしない、語が在れば止める", (t) => {
  const { src, pub, env, commit } = setup(t);
  const w1 = watchOnce(src, { env });
  assert.ok(w1.rc === 0 && w1.rows[0]?.status === "pushed", JSON.stringify(w1));
  const pushed = sh(pub, "rev-parse", "main");
  assert.ok(pushed.length === 40);
  assert.ok(readFileSync(statePath("o/pub", env), "utf-8").includes("pushed"));
  const w2 = watchOnce(src, { env });
  assert.equal(w2.rows[0]?.status, "same");
  put(src, "lib/d.txt", `${W1}\n`);
  commit();
  const w3 = watchOnce(src, { env });
  assert.ok(w3.rc === 1 && w3.rows[0]?.status === "stopped", JSON.stringify(w3));
  assert.equal(sh(pub, "rev-parse", "main"), pushed, "pushed past a stop / 止めたのに push した");
  assert.ok(readFileSync(env.VICARA_PUBLISH_LOG!, "utf-8").includes("stopped o/pub"));
  const rows = readFileSync(env.MAYNAE_GUARD_LOG!, "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(rows.some((x) => x.hook === "publish-guard" && x.decision === "deny" && x.x_gate === "watch"), JSON.stringify(rows));
  //   The same stopped tip is not tried again / 止めた先端はやり直さない
  assert.equal(watchOnce(src, { env }).rows[0]?.status, "same");
});

test("watch: a command that commits a list word itself, skipping the export's check, still cannot push past the watcher's check / 点検を飛ばす命令でも見張りの点検は越えられない", (t) => {
  const bad = `printf '${W1}\\n' > leak.txt && git add leak.txt && git -c user.name=t -c user.email=${NOREPLY} commit -q -m leak`;
  const { src, clone, pub, env } = setup(t, {});
  const cfg = JSON.parse(readFileSync(join(src, ".vicara/publish.json"), "utf-8"));
  cfg.targets[0].export.command = ["sh", "-c", `cd "$HOME/clone" && ${bad}`];
  put(src, ".vicara/publish.json", JSON.stringify(cfg, null, 1) + "\n");
  sh(src, "add", "-A"); sh(src, "commit", "-q", "-m", "cmd"); sh(src, "push", "-q", "origin", "HEAD:main");
  const w = watchOnce(src, { env });
  assert.ok(w.rc === 1 && w.rows[0]?.status === "stopped" && w.rows[0].why!.some((p) => p.includes("leak.txt")), JSON.stringify(w));
  assert.equal(sh(pub, "for-each-ref").length, 0, "pushed / push した");
  assert.ok(existsSync(join(clone, "leak.txt")));
});

test("watch: --dry checks without pushing and without remembering the tip; the settings are the tip's: an edit not committed is not read, a broken file at the tip stops / --dry は push も記憶もしない。設定は先端の物", (t) => {
  const { src, pub, env, commit } = setup(t);
  const w = watchOnce(src, { env, dry: true });
  assert.ok(w.rc === 0 && w.rows[0]?.status === "checked", JSON.stringify(w));
  assert.equal(sh(pub, "for-each-ref").length, 0);
  assert.ok(!existsSync(statePath("o/pub", env)));
  put(src, ".vicara/publish.json", "{}\n");
  assert.equal(watchOnce(src, { env, dry: true }).rows[0]?.status, "checked", "read the working tree / 作業木を読んだ");
  commit();
  assert.equal(watchOnce(src, { env }).rc, 1);
});

//   A command that runs the real export, then does `extra` in the clone / 本物の書き出しの後に clone で extra をする命令
function withCommand(src: string, extra: string): void {
  const cfg = JSON.parse(readFileSync(join(src, ".vicara/publish.json"), "utf-8"));
  cfg.targets[0].export.command = ["sh", "-c", `"${process.execPath}" "${EXPORT}" --target o/pub --src . --overlay overlay && cd "$HOME/clone" && ${extra}`];
  put(src, ".vicara/publish.json", JSON.stringify(cfg, null, 1) + "\n");
}

test("watch: the settings, the command and the content come from the same tip: a folder added to exclude in the same merge as its file stays out, even when the source's HEAD is older (review 6ff21859 F1) / 設定・命令・中身は同じ先端から", (t) => {
  const { src, pub, env, commit } = setup(t);
  assert.equal(watchOnce(src, { env }).rows[0]?.status, "pushed");
  const cfg = JSON.parse(readFileSync(join(src, ".vicara/publish.json"), "utf-8"));
  cfg.targets[0].exclude.push("secret2/");
  put(src, ".vicara/publish.json", JSON.stringify(cfg, null, 1) + "\n");
  put(src, "secret2/y.txt", "plain\n");
  commit();
  sh(src, "reset", "-q", "--hard", "HEAD~1");
  const w = watchOnce(src, { env });
  assert.equal(w.rows[0]?.status, "pushed", JSON.stringify(w));
  assert.ok(!sh(pub, "ls-tree", "-r", "--name-only", "main").split("\n").some((p) => p.startsWith("secret2/")), "the excluded folder went out / 外す folder が出た");
  //   The watcher's own check reads the tip's exclude too: a command that puts the newly excluded file in itself stops /
  //   見張り自身の点検も先端の exclude を読む: 新しく外した file を命令が自分で入れても止まる
  sh(src, "reset", "-q", "--hard", "origin/main");
  withCommand(src, `mkdir -p secret3 && printf 'plain\\n' > secret3/z.txt && git add secret3 && git -c user.name=t -c user.email=${NOREPLY} commit -q -m s3`);
  const cfg2 = JSON.parse(readFileSync(join(src, ".vicara/publish.json"), "utf-8"));
  cfg2.targets[0].exclude.push("secret3/");
  put(src, ".vicara/publish.json", JSON.stringify(cfg2, null, 1) + "\n");
  commit();
  sh(src, "reset", "-q", "--hard", "HEAD~1");
  const w2 = watchOnce(src, { env });
  assert.equal(w2.rows[0]?.status, "stopped", JSON.stringify(w2));
  assert.ok(!sh(pub, "ls-tree", "-r", "--name-only", "main").split("\n").some((p) => p.startsWith("secret3/")), "the excluded folder went out / 外す folder が出た");
});

test("watch: every commit to go out is checked, not only the tip: a word put in and taken out again stops; the clone on another branch, a dirty clone, or an unknown range stops (review 6ff21859 F2, F3) / 出ていく commit を全部見る", (t) => {
  const { src, pub, env, commit } = setup(t);
  const run = (extra: string): ReturnType<typeof watchOnce> => {
    withCommand(src, extra);
    commit();
    return watchOnce(src, { env });
  };
  const ci = `git -c user.name=t -c user.email=${NOREPLY} commit -q`;
  const w1 = run(`printf '${W1}\\n' > leak.txt && git add leak.txt && ${ci} -m a && git rm -q leak.txt && ${ci} -m b`);
  assert.ok(w1.rows[0]?.status === "stopped" && w1.rows[0].why!.some((p) => p.includes("leak.txt")), JSON.stringify(w1));
  assert.equal(sh(pub, "for-each-ref").length, 0, "pushed / push した");
  sh(join(env.HOME!, "clone"), "reset", "-q", "--hard", "HEAD~2");
  const w2 = run("echo x >> README.md");
  assert.ok(w2.rows[0]?.status === "stopped" && w2.rows[0].why!.some((p) => p.includes("uncommitted")), JSON.stringify(w2));
  sh(join(env.HOME!, "clone"), "checkout", "-q", "--", ".");
  const w3 = run("git checkout -q -b other");
  assert.ok(w3.rows[0]?.status === "stopped" && w3.rows[0].why!.some((p) => p.includes("not main")), JSON.stringify(w3));
  sh(join(env.HOME!, "clone"), "checkout", "-q", "main");
  //   A blob that differs from its file: the committed leak.txt holds a word, the file in the work tree does not and git is told not to look
  //   (review afd87aad G1) / blob と file が違う: commit した leak.txt に語、作業木の file には無く、git に見ないよう言う（査読 G1）
  const w5 = run(`printf '${W1}\\n' > leak.txt && git add leak.txt && ${ci} -m c && git update-index --skip-worktree leak.txt && printf 'clean\\n' > leak.txt`);
  assert.ok(w5.rows[0]?.status === "stopped" && w5.rows[0].why!.some((p) => p.includes("leak.txt")), JSON.stringify(w5));
  sh(join(env.HOME!, "clone"), "update-index", "--no-skip-worktree", "leak.txt");
  sh(join(env.HOME!, "clone"), "reset", "-q", "--hard", "HEAD~1");
  const w4 = run(`git remote set-url origin "$HOME/none.git"`);
  assert.ok(w4.rows[0]?.status === "stopped" && w4.rows[0].why!.some((p) => p.includes("unknown")), JSON.stringify(w4));
  assert.equal(sh(pub, "for-each-ref").length, 0, "pushed / push した");
});

test("snapshot: a test not on the list cannot skip itself, and every name on the list is a test title in this repo / 表に無い試験は飛べない。表の名はどれもこの repo の試験の題", () => {
  assert.throws(() => skipInSnapshot({ name: "some other test", skip: () => {} }, REPO), /PRIVATE_ONLY/u);
  const src = readFileSync(join(REPO, "plugins", "vicara", "tests", "test_docs_and_points.ts"), "utf-8");
  for (const p of PRIVATE_ONLY) assert.equal(src.split(p).length - 1 >= 1 && [...src.matchAll(/^test\("([^"]*)"/gmu)].filter((m) => m[1].includes(p)).length, 1, p);
});

test("export of this repo: the real row's excluded paths are gone, every kept target can turn red in the copy, and the copy's target ledger rebuilds / この repo の書き出し: 外す道は無く、残した的は写しで赤になれ、台帳は作り直せる", (t) => {
  const cfg = loadPublishConfig({ root: REPO });
  const row = "error" in cfg ? null : cfg.config?.targets.find((r) => r.export);
  if (!row) { t.skip("この木に export の行が無い（.vicara/publish.json）"); return; }
  //   A made-up table that touches nothing: this test checks the paths and the targets, not the words /
  //   何にも当たらない作り物の表: この試験は道と的を見る。語は見ない
  const tdir = mkdtempSync(join(tmpdir(), "vicara-export-table-"));
  t.after(() => rmSync(tdir, { recursive: true, force: true }));
  writeFileSync(join(tdir, "t.tsv"), NO_HIT);
  const tg: Target = { ...row, root: REPO, export: { ...row.export!, replace: "$TEST_REPLACE" } };
  const ov = row.export!.command[row.export!.command.indexOf("--overlay") + 1] ?? null;
  const { dir, files, dropped } = buildCopy(REPO, tg, "HEAD", ov, { ...process.env, TEST_REPLACE: join(tdir, "t.tsv") });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(files.filter((p) => excluded(p, row.exclude)), []);
  assert.ok(existsSync(join(dir, SNAPSHOT_MARK)) && !existsSync(join(dir, "plugins/vicara/data/deny_words.txt")));
  const muts = JSON.parse(readFileSync(join(dir, TARGETS), "utf-8")) as Record<string, unknown>[];
  assert.deepEqual([...deadTargets(dir, muts)], [], "a kept target cannot turn red / 残した的が赤になれない");
  assert.ok(dropped > 0 && muts.length > 100, `dropped ${dropped}, kept ${muts.length}`);
});

test("watch: the range is unknown when the clone's origin/<branch> is not the remote's, or the branch does not hold it (review afd87aad G2) / 範囲が分からない 2 つの形", (t) => {
  const { d, clone, pub } = setup(t);
  put(clone, "a.txt", "a\n");
  sh(clone, "add", "a.txt"); sh(clone, "commit", "-q", "-m", "a");
  sh(clone, "push", "-q", "origin", "main");
  assert.deepEqual(outgoing(clone, "main"), { commits: [] });
  //   Someone else moves the public branch / ほかの誰かが公開の枝を進める
  const other = join(d, "other");
  sh(d, "clone", "-q", pub, other);
  put(other, "b.txt", "b\n");
  sh(other, "add", "b.txt"); sh(other, "commit", "-q", "-m", "b"); sh(other, "push", "-q", "origin", "main");
  const r1 = outgoing(clone, "main");
  assert.ok("error" in r1 && r1.error.includes("is not the remote's"), JSON.stringify(r1));
  //   Tracked now, but the branch is behind and does not hold it / 追跡は合ったが、枝が後ろで含まない
  sh(clone, "fetch", "-q", "origin");
  const r2 = outgoing(clone, "main");
  assert.ok("error" in r2 && r2.error.includes("does not hold"), JSON.stringify(r2));
});

test("watch: a commit to go out with paths that fold into one file by the key (case, NFC), a symlink or a submodule stops, even when the next commit takes it out (review dfdcb56c H1, H2) / 重なる道・symlink・submodule は止める", (t) => {
  const { src, pub, env, commit } = setup(t);
  const clone = join(env.HOME!, "clone");
  const ci = `git -c user.name=t -c user.email=${NOREPLY} commit -q`;
  //   Put entries in the index directly (the work tree of this file system cannot hold both names), commit, then take them out /
  //   index に直に置いて commit し、次の commit で外す（この file system の作業木には 2 つの名を置けない）
  const via = (add: string, names: string): ReturnType<typeof watchOnce> => {
    withCommand(src, `${add} && ${ci} -m in && git rm -q --cached ${names} && ${ci} -m out`);
    commit();
    return watchOnce(src, { env });
  };
  const blob = (body: string): string => `$(printf '${body}' | git hash-object -w --stdin)`;
  const w1 = via(`git update-index --add --cacheinfo 100644,${blob(W1)},Leak.txt --cacheinfo 100644,${blob("clean")},leak.txt`, "Leak.txt leak.txt");
  assert.ok(w1.rows[0]?.status === "stopped" && w1.rows[0].why!.some((p) => p.includes("case and normalization")), JSON.stringify(w1));
  sh(clone, "reset", "-q", "--hard", "HEAD~2");
  const w2 = via(`git update-index --add --cacheinfo 120000,${blob("a.txt")},lnk`, "lnk");
  assert.ok(w2.rows[0]?.status === "stopped" && w2.rows[0].why!.some((p) => p.includes("symlink in the tree")), JSON.stringify(w2));
  sh(clone, "reset", "-q", "--hard", "HEAD~2");
  const w3 = via(`git update-index --add --cacheinfo 160000,$(git rev-parse HEAD),sub`, "sub");
  assert.ok(w3.rows[0]?.status === "stopped" && w3.rows[0].why!.some((p) => p.includes("submodule in the tree")), JSON.stringify(w3));
  assert.equal(sh(pub, "for-each-ref").length, 0, "pushed / push した");
});

test("blob-check: a written file that differs from its blob, or is missing, is a problem (the second guard of review 4d09e73a J1) / 書いた file が blob と違う・無いのは問題", (t) => {
  const d = mkdtempSync(join(tmpdir(), "vicara-verify-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const blobs = new Map([["1", Buffer.from(W1)], ["2", Buffer.from("b")], ["3", Buffer.from("c")]]);
  writeFileSync(join(d, "a.txt"), "clean");
  writeFileSync(join(d, "b.txt"), "b");
  const probs = verifyWritten(d, [{ mode: "100644", sha: "1", path: "a.txt" }, { mode: "100644", sha: "2", path: "b.txt" }, { mode: "100644", sha: "3", path: "c.txt" }], blobs);
  assert.deepEqual(probs.map((p) => p.split(": ").pop()), ["a.txt", "c.txt"]);
});

/** Whether the temp folder's file system folds the two names into one file: made exclusively, the second says EEXIST /
 *  一時 folder の file system が 2 つの名を 1 つの file に重ねるか: 排他で作り、2 つ目が EEXIST か */
function foldsNames(a: string, b: string, base = tmpdir()): boolean {
  const d = mkdtempSync(join(base, "vicara-fold-"));
  try {
    writeFileSync(join(d, a), "", { flag: "wx" });
    try { writeFileSync(join(d, b), "", { flag: "wx" }); return false; } catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return true; throw e; }
  } finally { rmSync(d, { recursive: true, force: true }); }
}

test("watch: names the file system itself folds (ſ and s, ß and ss, a folder too) stop where it folds them, and go out where it does not; a word in either still stops (review 4d09e73a J1, K1) / file system が重ねる名は、重ねる所では止め、重ねない所では出す", (t) => {
  const LS = "\u017F", SZ = "\u00DF";
  const ci = `git -c user.name=t -c user.email=${NOREPLY} commit -q`;
  const blob = (body: string): string => `$(printf '${body}' | git hash-object -w --stdin)`;
  //   [path a, path b, the names to ask the file system about, a's body, b's body] / [道 a, 道 b, file system に聞く名, a の中身, b の中身]
  const cases: [string, string, [string, string], string, string][] = [
    ["s.txt", `${LS}.txt`, ["s.txt", `${LS}.txt`], "same", "same"],
    ["s/a.txt", `${LS}/b.txt`, ["s", LS], "same", "same"],
    ["xss.txt", `x${SZ}.txt`, ["xss.txt", `x${SZ}.txt`], "same", "same"],
    ["s.txt", `${LS}.txt`, ["s.txt", `${LS}.txt`], W1, "clean"],
  ];
  for (const [a, b, [pa, pb], ba, bb] of cases) {
    const { src, pub, env, commit } = setup(t);
    withCommand(src, `git update-index --add --cacheinfo 100644,${blob(ba)},${a} --cacheinfo 100644,${blob(bb)},'${b}' && ${ci} -m in && git rm -q --cached ${a} '${b}' && ${ci} -m out`);
    commit();
    const w = watchOnce(src, { env });
    const folds = foldsNames(pa, pb);
    const at = `${a} ${b} (folds ${folds}): ${JSON.stringify(w)}`;
    if (folds) {
      assert.ok(w.rows[0]?.status === "stopped" && w.rows[0].why!.some((p) => p.includes("collides")), at);
    } else if (ba === W1) {
      assert.ok(w.rows[0]?.status === "stopped" && w.rows[0].why!.some((p) => p.includes(a)), at);
    } else {
      assert.equal(w.rows[0]?.status, "pushed", at);
    }
    if (ba === W1 || folds) assert.equal(sh(pub, "for-each-ref").length, 0, `pushed / push した: ${at}`);
  }
});

test("loadPublishConfig: a GIT_DIR naming another repo (as a pre-push hook in a linked worktree gets) does not change which repo is read / 別の repo を指す GIT_DIR（作業用の木の pre-push が受ける形）があっても、読む repo は変わらない", (t) => {
  const base = mkdtempSync(join(tmpdir(), "pubcfg-gitdir-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const a = join(base, "a"), b = join(base, "b");
  for (const d of [a, b]) { mkdirSync(d); sh(d, "init", "-q"); }
  put(a, ".vicara/publish.json", JSON.stringify({ version: 1, targets: [] }));
  sh(a, "add", "-A"); sh(a, "commit", "-qm", "config");
  put(b, "x.txt", "x\n");
  sh(b, "add", "-A"); sh(b, "commit", "-qm", "other");
  const before = process.env.GIT_DIR;
  process.env.GIT_DIR = join(b, ".git");
  try {
    const cfg = loadPublishConfig({ root: a });
    assert.ok(!("error" in cfg), JSON.stringify(cfg));
  } finally {
    if (before === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = before;
  }
});

test("GIT_PLACE_VARS and the two fixed by GIT_NO_SWAP are together the list git itself gives (git rev-parse --local-env-vars) / 外す一覧と決めた値に置く 2 つで、git 自身の一覧と同じ", () => {
  const r = spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([...GIT_PLACE_VARS, ...Object.keys(GIT_NO_SWAP)].sort(), r.stdout.split("\n").filter(Boolean).sort());
});

test("watch: skips the round while local CI is going (a reservation ahead within 24 h, or a running ci_local); a past, far or unreadable mark does not / 手元 CI の間はその回を飛ばす（2026-12-19）", () => {
  const d = mkdtempSync(join(tmpdir(), "pw-ci-"));
  try {
    const mark = join(d, "ci-reserve.txt"), env = { VICARA_CI_RESERVE: mark, HOME: d };
    const no = () => false, yes = () => true, at = 1_800_000_000;
    assert.equal(ciBusy(env, at, no), null, "印が無い");
    writeFileSync(mark, String(at + 600));
    assert.match(ciBusy(env, at, no) ?? "", /CI の予約/u, "先の予約");
    writeFileSync(mark, String(at - 1));
    assert.equal(ciBusy(env, at, no), null, "過ぎた予約");
    writeFileSync(mark, String(at + 86_401));
    assert.equal(ciBusy(env, at, no), null, "24 時間より先は書き違い");
    writeFileSync(mark, "abc");
    assert.equal(ciBusy(env, at, no), null, "読めない印");
    assert.match(ciBusy(env, at, yes) ?? "", /走っている/u, "走っている ci_local");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("watch: the ci_local match is node's own process, not a shell or a tail naming it; skipping on a process match past the limit is logged and the round goes on, a reservation is not limited; main skips under a reservation (review ae6880f8 F1–F3) / CI の過程は node だけ・飛ばしすぎは記録して進む・入口の配線", () => {
  const re = new RegExp(CI_PROC, "u");
  for (const c of ["node plugins/vicara/scripts/ci_local.mts --fast", "/opt/homebrew/bin/node /x/ci_local.mts"]) assert.ok(re.test(c), c);
  for (const c of ["/bin/zsh -c until ! pgrep -f ci_local.mts; do sleep 15; done", "tail -f ci_local.mts", "node other.mts ci_local.mts"]) assert.ok(!re.test(c), c);
  const d = mkdtempSync(join(tmpdir(), "pw-skip-"));
  try {
    const log = join(d, "publish.log"), env = { VICARA_PUBLISH_STATE: join(d, "st"), VICARA_PUBLISH_LOG: log, HOME: d };
    const at = 1_800_000_000;
    assert.equal(skipRound("CI", env, at), true, "初めて飛ばす");
    assert.equal(skipRound("CI", env, at + SKIP_MAX_SEC), true, "上限まで飛ばす");
    assert.equal(existsSync(log), false, "上限までは記録しない");
    assert.equal(skipRound("CI", env, at + SKIP_MAX_SEC + 1), false, "上限を超えたら進む");
    assert.match(readFileSync(log, "utf-8"), /went on: skipped for/u);
    assert.equal(skipRound(null, env, at + SKIP_MAX_SEC + 2), false, "CI が終われば飛ばさない");
    assert.equal(skipRound("CI", env, at + SKIP_MAX_SEC + 3), true, "忘れた後は改めて数える");
    assert.equal(skipRound(`${RESERVED} 21:00 まで`, env, at + SKIP_MAX_SEC * 5), true, "予約の間は上限なく飛ばす（査読 F5）");
    const mark = join(d, "ci-reserve.txt");
    writeFileSync(mark, String(Math.floor(Date.now() / 1000) + 600));
    const w = fileURLToPath(new URL("../publish-watch.mts", import.meta.url));
    const r = spawnSync(process.execPath, [w, "--repo", join(d, "no-such-repo")], { encoding: "utf-8", env: { ...process.env, ...env, VICARA_CI_RESERVE: mark } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^skipped: CI の予約が/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
