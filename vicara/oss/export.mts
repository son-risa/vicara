// export — **make the public copy of this repo in the copy's clone, check it with the gate's checkTarget, and commit it. Never pushes.**
// export —— **この repo の公開の写しを写しの clone に作り、門と同じ checkTarget で確かめ、commit する。push はしない。**
//
//     node vicara/oss/export.mts --target <owner/name> [--ref REF] [--overlay DIR] [--src DIR]
//       --ref      the source commit (default: $VICARA_PUBLISH_REF, else origin/main) / 元の commit
//       --overlay  a folder in the source whose files replace the copy's (README, LICENSE, TODO.md of the public copy) /
//                  写しの file を置き換える元の中の folder（公開版の README・LICENSE・TODO.md）
//     rc 0: committed, or nothing changed / commit した・変わらなかった。rc 1: stopped (the reason on stdout) / 止めた。rc 2: usage
//
//   Why. (2026-12-16) The public son-risa/vicara was made by hand on 12-15: a snapshot and five cleanup passes. Nothing made the next one,
//   and the copy's CI was red from the first run. The settings live in the source's .vicara/publish.json (the row of --target and its
//   export field); this script and the watcher (publish-watch.mts) read them through publish-config.mts, as the gate does.
//   なぜ。（2026-12-16）公開の son-risa/vicara は 12-15 に手で作った（撮って片づけ 5 回）。次の版を作る物が無く、写しの CI は 1 回目から赤だった。
//   設定は元の .vicara/publish.json（--target の行とその export 欄）。この台本と見張り（publish-watch.mts）は、門と同じく publish-config.mts で読む。
//
//   Steps / 段:
//     1. the row of --target with an export field, its word list and its replace table (either missing or empty → stop, as no_list) /
//        行と語の一覧と置き換えの表（どちらも無い・空なら止める。no_list と同じ扱い）
//     2. `git archive REF` of the source (tracked files only) into a temp folder / 元の REF を撮る（追跡下だけ）
//     3. take out the row's exclude and the overlay folder; lay the overlay's files over the copy / exclude と overlay を外し、overlay を重ねる
//     4. the row's replace table (outside the repo: `~/…` or `$NAME`, like the word list) on every text file /
//        置き換えの表（repo の外。語の一覧と同じく `~/…` か `$NAME`）を文字の file に
//     5. drop the mutation targets that cannot turn red in the copy (their file is gone, their find is gone, or they aim at a test that
//        skips there: public-snapshot.mts), then rebuild the target ledger with the copy's own ratchet-target.ts /
//        写しで赤にならない的を外し（file が無い・find が無い・写しで飛ぶ試験を狙う）、写しの ratchet-target.ts で的の台帳を作り直す
//     6. the marker .vicara/public-snapshot and .vicara/publish.json holding only this row (without export) / 印と、この行だけの設定
//     7. the clone: clean and on the row's branch, else stop. Its tracked files are replaced by the copy's and staged /
//        clone は汚れが無く行の枝に在ること。追跡下の file を写しに置き換えて add する
//     8. **checkTarget on the staged tree** (the gate's own check, from publish-config.mts). Any problem → unstage nothing, commit nothing,
//        stop. The watcher runs outside Claude, so the hook gate is not there: the script calls the same function itself /
//        **add した木に checkTarget**（門と同じ点検）。1 件でも当たれば commit せずに止める。見張りは Claude の外で走りフックの門が効かないので、
//        台本の中で同じ関数を呼ぶ
//     9. commit with the clone's own user.email, which must be a GitHub noreply address; then checkTarget once more with the commit /
//        clone の user.email（GitHub の noreply であること）で commit し、commit も含めてもう一度 checkTarget。当たれば commit を戻す
//
// 発見者: オーナー —— 2026-12-16「公開を続け、更新は毎回門で確かめてから送る」
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONFIG_PATH, NOREPLY, loadPublishConfig, repoNameOfUrl, targetWords, wordsPath, type Target, type TargetRow } from "./publish-config.mts";
import { checkCommitted } from "./blob-check.mts";
import { SNAPSHOT_MARK, SNAPSHOT_TEXT, privateOnlyTarget } from "./public-snapshot.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PLUGIN = "plugins/vicara";
export const TARGETS = `${PLUGIN}/tests/mutations.json`;

export type ExportOpts = { src: string; target: string; ref?: string; overlay?: string | null; env?: NodeJS.ProcessEnv };
export type ExportResult = { ok: boolean; problems: string[]; commit: string | null; files: number; dropped: number; clone: string | null };

function git(cwd: string, args: string[], input?: string | Buffer): { status: number; out: string; err: string; raw: Buffer } {
  const r = spawnSync("git", ["-C", cwd, ...args], { input, maxBuffer: 1 << 30 });
  return { status: r.status ?? 1, out: (r.stdout ?? Buffer.alloc(0)).toString("utf-8"), err: (r.stderr ?? Buffer.alloc(0)).toString("utf-8").trim(), raw: r.stdout ?? Buffer.alloc(0) };
}
/** `~/x` under HOME / `~/x` を HOME の下に */
export const expandHome = (p: string, env: NodeJS.ProcessEnv = process.env): string => (p.startsWith("~/") ? join(env.HOME || homedir(), p.slice(2)) : p);
/** Whether a path is one of the row's exclude (a trailing / is a folder) / 道が exclude のどれかに当たるか（末尾の / は folder） */
export const excluded = (p: string, exclude: readonly string[]): boolean =>
  exclude.some((e) => (e.endsWith("/") ? p.startsWith(e) : p === e || p.startsWith(e + "/")));

/** Every file under a folder, as paths relative to it / folder の下の file を全部（相対の道） */
//   A symlink stops: following it would read or write outside the copy (review 6ff21859 F6; the tree holds none today) /
//   symlink は止める: 辿ると写しの外を読み書きする（査読 6ff21859 F6。今の木には 0 本）
function walk(root: string, dir = root, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error(`symlink, not copied / symlink は写さない: ${relative(root, p)}`);
    if (e.isDirectory()) walk(root, p, out);
    else out.push(relative(root, p));
  }
  return out;
}
const isBinary = (b: Buffer): boolean => b.subarray(0, 8000).includes(0);

/** The replace table: `from<TAB>to` per line; blank and # lines skipped / 置き換えの表 */
export function parseReplace(text: string): [string, string][] {
  return text.split("\n").filter((l) => l.trim() !== "" && !l.startsWith("#")).flatMap((l) => {
    const i = l.indexOf("\t");
    return i > 0 ? [[l.slice(0, i), l.slice(i + 1).replace(/\r$/u, "")] as [string, string]] : [];
  });
}

/** The spans [start, end) of the top-level elements of a JSON array, read from the text (strings and escapes respected). Used to drop
 *  elements without re-writing the file: JSON.stringify would decode the \uXXXX escapes the table uses to hide words /
 *  JSON の配列の要素の範囲を文から読む（文字列と逃がしを守る）。file を書き直さずに要素を外すため: JSON.stringify は、表が語を隠すのに使う
 *  \uXXXX の逃がしを戻してしまう */
export function arraySpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let depth = 0, inStr = false, start = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === "\"") inStr = false; continue; }
    if (c === "\"") { inStr = true; if (depth === 1 && start < 0) start = i; continue; }
    if (c === "{" || c === "[") { if (depth === 1 && start < 0) start = i; depth++; continue; }
    if (c === "}" || c === "]") {
      depth--;
      if (depth === 1 && start >= 0) { spans.push([start, i + 1]); start = -1; }
      else if (depth === 0 && start >= 0) { spans.push([start, text.slice(start, i).trimEnd().length + start]); start = -1; }
      continue;
    }
    if (depth === 1 && start < 0 && !/[\s,]/u.test(c)) start = i;
    if (depth === 1 && start >= 0 && c === ",") { spans.push([start, i]); start = -1; }
  }
  return spans;
}
/** The array's text without the elements at `drop`, keeping every other byte / `drop` の要素を外した配列の文（ほかの字はそのまま） */
export function dropElements(text: string, drop: ReadonlySet<number>): string {
  if (!drop.size) return text;
  const spans = arraySpans(text);
  const keep = spans.filter((_, i) => !drop.has(i));
  const open = text.indexOf("["), close = text.lastIndexOf("]");
  if (!keep.length) return text.slice(0, open + 1) + "]" + text.slice(close + 1);
  //   The separator between kept elements is the one the file used after its first element / 間の区切りは、file が最初の要素の後に使ったもの
  const sep = spans.length > 1 ? text.slice(spans[0][1], spans[1][0]) : ",\n ";
  return text.slice(0, spans[0][0]) + keep.map(([a, b]) => text.slice(a, b)).join(sep) + text.slice(spans[spans.length - 1][1]);
}

/** Which targets cannot turn red in the copy: file gone, find gone, or aimed at a test that skips there / 写しで赤にならない的 */
export function deadTargets(copy: string, muts: Record<string, unknown>[]): Set<number> {
  const drop = new Set<number>();
  const content = new Map<string, string | null>();
  const read = (f: string): string | null => {
    if (!content.has(f)) {
      const inPlugin = join(copy, PLUGIN, f), atRoot = join(copy, f);
      const p = existsSync(inPlugin) ? inPlugin : existsSync(atRoot) ? atRoot : null;
      content.set(f, p && statSync(p).isFile() ? readFileSync(p, "utf-8") : null);
    }
    return content.get(f) ?? null;
  };
  muts.forEach((m, i) => {
    const body = typeof m.file === "string" ? read(m.file) : null;
    if (body === null || typeof m.find !== "string" || !body.includes(m.find) || privateOnlyTarget(m.expect_red)) drop.add(i);
  });
  return drop;
}

/** The copy in a temp folder (steps 2–6). Throws with the reason / 一時 folder に写しを作る（段 2〜6）。止めるときは例外 */
export function buildCopy(src: string, t: Target, ref: string, overlay: string | null, env: NodeJS.ProcessEnv): { dir: string; files: string[]; dropped: number } {
  const dir = mkdtempSync(join(tmpdir(), "vicara-export-"));
  //   A stop part way removes the half-made copy (review afd87aad G3) / 途中で止めたら作りかけの写しを消す（査読 G3）
  try { return buildIn(dir, src, t, ref, overlay, env); } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
}
function buildIn(dir: string, src: string, t: Target, ref: string, overlay: string | null, env: NodeJS.ProcessEnv): { dir: string; files: string[]; dropped: number } {
  const ar = git(src, ["archive", "--format=tar", ref]);
  if (ar.status !== 0) throw new Error(`git archive ${ref}: ${ar.err}`);
  const tar = spawnSync("tar", ["-x", "-f", "-", "-C", dir], { input: ar.raw, maxBuffer: 1 << 30 });
  if (tar.status !== 0) throw new Error(`tar: ${(tar.stderr ?? "").toString().trim()}`);
  const ov = overlay ? overlay.replace(/\/+$/u, "") + "/" : null;
  //   The overlay's files, read before the folder goes / overlay の file を、folder を消す前に読む
  //   With the file mode, so an executable stays executable (2026-12-18: site/build.sh lost +x twice and Pages failed) /
  //   file の mode も持つ: 実行の印を落とさない（2026-12-18: site/build.sh が 2 度 +x を失い Pages が落ちた）
  const layer = new Map<string, { b: Buffer; mode: number }>();
  for (const p of walk(dir)) {
    if (ov && p.startsWith(ov)) layer.set(p.slice(ov.length), { b: readFileSync(join(dir, p)), mode: statSync(join(dir, p)).mode & 0o777 });
    if (excluded(p, t.exclude) || (ov && p.startsWith(ov))) unlinkSync(join(dir, p));
  }
  if (ov && !layer.size) throw new Error(`overlay ${ov} holds no file at ${ref}`);
  for (const [p, { b, mode }] of layer) {
    if (excluded(p, t.exclude)) throw new Error(`overlay file ${p} is in exclude`);
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), b);
    chmodSync(join(dir, p), mode);
  }
  //   Replace (step 4). No table named → stop here too, not only in runExport (review 6ff21859 F4) /
  //   置き換え（段 4）。表の名が無ければここでも止める（runExport だけでなく。査読 F4）
  if (!t.export?.replace) throw new Error("no replace table / 置き換えの表が無い: export.replace not set");
  {
    const f = wordsPath(t.export.replace, env);
    if (!f || !existsSync(f)) throw new Error(`replace table missing: ${f ?? t.export.replace}`);
    const pairs = parseReplace(readFileSync(f, "utf-8"));
    if (!pairs.length) throw new Error(`replace table empty: ${f}`);
    for (const p of walk(dir)) {
      const b = readFileSync(join(dir, p));
      if (isBinary(b)) continue;
      const s0 = b.toString("utf-8");
      const s = pairs.reduce((acc, [a, z]) => acc.split(a).join(z), s0);
      if (s !== s0) writeFileSync(join(dir, p), s);
    }
  }
  //   Targets and their ledger (step 5) / 的と台帳（段 5）
  let dropped = 0;
  const tf = join(dir, TARGETS);
  if (existsSync(tf)) {
    const text = readFileSync(tf, "utf-8");
    const drop = deadTargets(dir, JSON.parse(text) as Record<string, unknown>[]);
    dropped = drop.size;
    if (dropped) writeFileSync(tf, dropElements(text, drop));
    const tool = join(dir, "packages", "core", "bin", "ratchet-target.ts");
    if (existsSync(tool)) {
      const r = spawnSync(process.execPath, [tool], { cwd: dir, encoding: "utf-8", timeout: 120_000, env: { ...env, NODE_TEST_CONTEXT: "" } });
      if (r.status !== 0) throw new Error(`ratchet-target in the copy: rc=${r.status} ${(r.stderr || r.stdout || "").trim().slice(-400)}`);
    }
  }
  //   The marker and this row only (step 6) / 印とこの行だけの設定（段 6）
  mkdirSync(join(dir, ".vicara"), { recursive: true });
  writeFileSync(join(dir, SNAPSHOT_MARK), SNAPSHOT_TEXT);
  const { export: _x, root: _r, ...row } = t;
  writeFileSync(join(dir, CONFIG_PATH), JSON.stringify({ version: 1, targets: [row as TargetRow] }, null, 1) + "\n");
  return { dir, files: walk(dir).sort(), dropped };
}

/** The whole export (steps 1–9) / 書き出しの全部（段 1〜9） */
export function runExport(o: ExportOpts): ExportResult {
  const env = o.env ?? process.env;
  const res: ExportResult = { ok: false, problems: [], commit: null, files: 0, dropped: 0, clone: null };
  const stop = (why: string): ExportResult => ({ ...res, problems: [...res.problems, why] });
  const name = repoNameOfUrl(o.target);
  const cfg = loadPublishConfig({ root: o.src });
  if ("error" in cfg) return stop(`bad config / 設定が読めない: ${cfg.error}`);
  const row = cfg.config?.targets.find((r) => r.repo === name);
  if (!row) return stop(`no row for ${name} in ${CONFIG_PATH} / 設定に行が無い`);
  if (!row.export) return stop(`the row of ${name} has no export / 行に export が無い`);
  const t: Target = { ...row, root: o.src };
  const w = targetWords(t, env);
  if ("missing" in w) return stop(`no word list / 語の一覧が無い・空: ${w.missing}`);
  //   The replace table: the copy of a private repo needs one, so a row without it stops like no_list (closed). The pairs are words, so
  //   the table lives outside the repo; a test builds its words by joining letters /
  //   置き換えの表: 非公開の repo の写しには要るので、無い行は no_list と同じく止める（閉じる向き）。表の中身は語なので repo の外
  const rp = row.export.replace ? wordsPath(row.export.replace, env) : null;
  if (!rp || !existsSync(rp)) return stop(`no replace table / 置き換えの表が無い: ${rp ?? row.export.replace ?? "(export.replace not set)"}`);
  const clone = expandHome(row.export.clone, env);
  res.clone = clone;
  //   The clone first, so a dirty clone stops before any work (step 7) / clone を先に見る（段 7）
  if (git(clone, ["rev-parse", "--is-inside-work-tree"]).out.trim() !== "true") return stop(`not a clone / clone でない: ${clone}`);
  if (realpathSync(git(clone, ["rev-parse", "--show-toplevel"]).out.trim() || "/") !== realpathSync(clone)) {
    return stop(`the clone path is not the top of its work tree / clone の道が作業木の根でない: ${clone}`);
  }
  const branch = git(clone, ["symbolic-ref", "--short", "-q", "HEAD"]).out.trim();
  if (branch !== row.export.branch) return stop(`the clone is on ${branch || "(detached)"}, not ${row.export.branch} / clone の枝が違う`);
  if (git(clone, ["status", "--porcelain", "--untracked-files=no"]).out.trim()) return stop(`the clone has uncommitted changes / clone に commit していない変更がある`);
  const email = git(clone, ["config", "user.email"]).out.trim();
  if (!NOREPLY.test(email)) return stop(`the clone's user.email is not a GitHub noreply address / clone の user.email が noreply でない`);
  const ref = o.ref || env.VICARA_PUBLISH_REF || "origin/main";
  let built: { dir: string; files: string[]; dropped: number };
  try { built = buildCopy(o.src, t, ref, o.overlay ?? null, env); } catch (e) { return stop(`export / 書き出し: ${(e as Error).message}`); }
  res.files = built.files.length;
  res.dropped = built.dropped;
  try {
    //   Replace the clone's tracked files by the copy's and stage exactly those (no stray untracked file) / 追跡下を写しに置き換え、それだけを add
    for (const p of git(clone, ["ls-files", "-z"]).out.split("\0").filter(Boolean)) { try { unlinkSync(join(clone, p)); } catch { /* gone */ } }
    for (const p of built.files) {
      //   No symlink on the way in the clone either (F6) / clone の側の道にも symlink を置かない（F6）
      const link = p.split("/").map((_, i, a) => a.slice(0, i + 1).join("/")).find((q) => { try { return lstatSync(join(clone, q)).isSymbolicLink(); } catch { return false; } });
      if (link) return stop(`symlink in the clone / clone に symlink: ${link}`);
      mkdirSync(dirname(join(clone, p)), { recursive: true });
      copyFileSync(join(built.dir, p), join(clone, p));
    }
    git(clone, ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "."]);
    const add = git(clone, ["add", "-f", "--pathspec-from-file=-", "--pathspec-file-nul"], built.files.join("\0"));
    if (add.status !== 0) return stop(`git add: ${add.err}`);
  } finally { rmSync(built.dir, { recursive: true, force: true }); }
  if (git(clone, ["diff", "--cached", "--quiet"]).status === 0) return { ...res, ok: true };
  //   Step 8: the gate's check on the staged tree. On a problem the staged copy stays for a person to look at; nothing is committed /
  //   段 8: add した木に門の点検。当たれば add した写しは人が見るために残し、commit しない
  //   Read from the index's blobs, not the files (review afd87aad G1) / index の blob から読む（file ではない。査読 G1）
  let p1: string[];
  try { p1 = checkCommitted(clone, null, t, null, w.words, env); } catch (e) { return stop(`check / 点検: ${(e as Error).message}`); }
  if (p1.length) return { ...res, problems: p1 };
  const tip = git(o.src, ["rev-parse", "--short", ref]).out.trim();
  const msg = `vicara: public snapshot of ${tip || ref} (${new Date().toISOString().slice(0, 10)})`;
  const had = git(clone, ["rev-parse", "-q", "--verify", "HEAD"]).status === 0;
  const c = git(clone, ["commit", "-q", "--no-verify", "-m", msg]);
  if (c.status !== 0) return stop(`git commit: ${c.err}`);
  //   Step 9: the commit too; undo it on a problem / 段 9: commit も含めて。当たれば commit を戻す
  const remotes = git(clone, ["for-each-ref", "--count=1", "refs/remotes/"]).out.trim();
  let p2: string[];
  try { p2 = checkCommitted(clone, "HEAD", t, remotes ? ["HEAD", "--not", "--remotes"] : ["HEAD"], w.words, env); } catch (e) { p2 = [`check / 点検: ${(e as Error).message}`]; }
  if (p2.length) {
    if (had) git(clone, ["reset", "-q", "--soft", "HEAD~1"]); else git(clone, ["update-ref", "-d", "HEAD"]);
    return { ...res, problems: p2 };
  }
  return { ...res, ok: true, commit: git(clone, ["rev-parse", "HEAD"]).out.trim() };
}

function main(argv: string[]): number {
  let target = "", ref = "", overlay: string | null = null, src = REPO;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--target") target = argv[++i] ?? "";
    else if (a === "--ref") ref = argv[++i] ?? "";
    else if (a === "--overlay") overlay = argv[++i] ?? null;
    else if (a === "--src") src = resolve(argv[++i] ?? "");
    else { process.stderr.write(`unknown argument: ${a}\n`); return 2; }
  }
  if (!target) { process.stderr.write("usage: export.mts --target <owner/name> [--ref REF] [--overlay DIR] [--src DIR]\n"); return 2; }
  const r = runExport({ src, target, ref: ref || undefined, overlay });
  for (const p of r.problems.slice(0, 50)) process.stdout.write(`  - ${p}\n`);
  process.stdout.write(r.ok
    ? `ok: ${r.commit ? `committed ${r.commit.slice(0, 12)}` : "nothing changed / 変わらない"} in ${r.clone} (${r.files} files, ${r.dropped} targets dropped)\n`
    : `stopped / 止めた: ${r.problems.length} problems; nothing committed / commit していない\n`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
