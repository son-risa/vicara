// blob-check — **check what a commit (or the index) holds, read from its blobs, not the files a checkout wrote.**
// blob-check —— **commit（または index）の中身を blob から読んで点検する。checkout が書いた file は読まない。**
//
//   Why. (2026-12-17, review afd87aad G1) The export's and the watcher's checks read the work tree. A .gitattributes with
//   working-tree-encoding (UTF-16 and the like) made the checked file and the pushed blob differ, and a list word reached the public
//   blob. Here the entries come from `git ls-tree -r` (or `git ls-files -s` for the index), the bytes from `git cat-file --batch`, and
//   they are written raw into a temp folder that the gate's checkTarget reads. A tree whose .gitattributes asks for any conversion
//   (working-tree-encoding, filter, eol, text, crlf, ident) stops (closed), and so do symlinks, submodules and paths that fold into
//   one file by case or Unicode normalization (review dfdcb56c H1).
//   なぜ。（2026-12-17、査読 afd87aad G1）書き出しと見張りの点検は作業木を読んでいた。.gitattributes の working-tree-encoding（UTF-16 など）で、
//   点検した file と送る blob が変わり、一覧の語が公開の blob に入った。ここでは ls-tree（index は ls-files -s）で項目を、cat-file --batch で
//   中身を取り、そのまま一時 folder に書いて、門の checkTarget に読ませる。.gitattributes が変換を求める木・symlink・submodule は止める（閉じる向き）。
//
// 発見者: 査読 afd87aad G1 —— 2026-12-17
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkTarget, commitProblems, targetHits, type Target } from "./publish-config.mts";

export type Entry = { mode: string; sha: string; path: string };

function git(cwd: string, args: string[], input?: string): { status: number; out: Buffer; err: string } {
  const r = spawnSync("git", ["-C", cwd, ...args], { input, maxBuffer: 1 << 30 });
  return { status: r.status ?? 1, out: r.stdout ?? Buffer.alloc(0), err: (r.stderr ?? Buffer.alloc(0)).toString("utf-8").trim() };
}

/** The entries of a commit's tree, or of the index when `rev` is null / commit の木の項目（rev が null なら index） */
export function entriesOf(repo: string, rev: string | null): Entry[] {
  const r = rev === null ? git(repo, ["ls-files", "-s", "-z"]) : git(repo, ["ls-tree", "-r", "-z", "--full-tree", rev]);
  if (r.status !== 0) throw new Error(`${rev === null ? "ls-files -s" : `ls-tree ${rev}`}: ${r.err.slice(0, 200)}`);
  return r.out.toString("utf-8").split("\0").filter(Boolean).map((rec) => {
    const tab = rec.indexOf("\t");
    const head = rec.slice(0, tab).split(" ");
    //   ls-files -s: mode sha stage / ls-tree: mode type sha
    return { mode: head[0], sha: rev === null ? head[1] : head[2], path: rec.slice(tab + 1) };
  });
}

/** The blobs' bytes, by sha, in one cat-file process / blob の中身（sha ごと、cat-file 1 回） */
export function blobsOf(repo: string, shas: string[]): Map<string, Buffer> {
  const uniq = [...new Set(shas)];
  const out = new Map<string, Buffer>();
  if (!uniq.length) return out;
  const r = git(repo, ["cat-file", "--batch"], uniq.join("\n") + "\n");
  if (r.status !== 0) throw new Error(`cat-file --batch: ${r.err.slice(0, 200)}`);
  let at = 0;
  for (const sha of uniq) {
    const nl = r.out.indexOf(0x0a, at);
    const [got, type, size] = r.out.subarray(at, nl).toString("utf-8").split(" ");
    if (got !== sha || type !== "blob") throw new Error(`cat-file: ${sha} is ${type ?? "missing"}`);
    const n = Number(size);
    out.set(sha, r.out.subarray(nl + 1, nl + 1 + n));
    at = nl + 1 + n + 1;
  }
  return out;
}

//   An attribute that converts between the blob and the file: set, unset with -, or given a value / blob と file の間を変換する属性
const CONVERTS = /(?:^|\s)(?:-|!)?(working-tree-encoding|filter|eol|text|crlf|ident)(?:=|\s|$)/u;
/** Problems in the entries themselves: symlinks, submodules, converting attributes / 項目そのものの問題 */
export function entryProblems(entries: Entry[], blobs: Map<string, Buffer>): string[] {
  const probs: string[] = [];
  //   Paths that one file system would fold into one file (case, Unicode normalization) stop: only the last written would be checked
  //   (review dfdcb56c H1) / 大文字小文字・正規化で 1 つの file に重なる道は止める。後に書いた方しか点検されない（査読 H1）
  const fold = new Map<string, string>();
  for (const e of entries) {
    const k = e.path.normalize("NFC").toLowerCase();
    const was = fold.get(k);
    if (was !== undefined) probs.push(`paths collide when case and normalization are folded / 大文字小文字・正規化で道が重なる: ${was} ${e.path}`);
    else fold.set(k, e.path);
  }
  for (const e of entries) {
    if (e.mode === "120000") probs.push(`symlink in the tree / 木に symlink: ${e.path}`);
    else if (e.mode === "160000") probs.push(`submodule in the tree / 木に submodule: ${e.path}`);
    else if (e.path === ".gitattributes" || e.path.endsWith("/.gitattributes")) {
      const lines = (blobs.get(e.sha) ?? Buffer.alloc(0)).toString("utf-8").split("\n");
      lines.forEach((l, i) => {
        const m = l.trim().startsWith("#") ? null : CONVERTS.exec(l);
        if (m) probs.push(`${e.path}:${i + 1}: a converting attribute (${m[1]}) / 変換する属性`);
      });
    }
  }
  return probs;
}

/** Write the entries' blobs under `dir`, each file and folder made exclusively: a name the file system already holds (it folded two
 *  names into one: case, normalization, ſ and s, ß and ss, …) is a problem, not an overwrite. The fold is the file system's own, so it
 *  is asked, not imitated (review 4d09e73a J1) /
 *  blob を dir の下に書く。file も folder も排他で作る: file system が既に持つ名（2 つの名を 1 つに重ねた）は上書きせず問題にする。
 *  重ね方は file system の物なので、真似ずに聞く（査読 4d09e73a J1） */
export function writeExclusive(dir: string, files: Entry[], blobs: Map<string, Buffer>): string[] {
  const probs: string[] = [];
  const made = new Set<string>();
  for (const e of files) {
    const parts = e.path.split("/");
    let ok = true;
    for (let i = 1; i < parts.length && ok; i++) {
      const d = parts.slice(0, i).join("/");
      if (made.has(d)) continue;
      try { mkdirSync(join(dir, d)); made.add(d); } catch (x) {
        ok = false;
        probs.push(`${(x as NodeJS.ErrnoException).code === "EEXIST" ? "folder collides on this file system / folder がこの file system で重なる" : "folder"}: ${d}`);
      }
    }
    if (!ok) continue;
    try { writeFileSync(join(dir, e.path), blobs.get(e.sha)!, { flag: "wx" }); } catch (x) {
      probs.push(`${(x as NodeJS.ErrnoException).code === "EEXIST" ? "file collides on this file system / file がこの file system で重なる" : "write"}: ${e.path}`);
    }
  }
  return probs;
}

/** Read every written path back and compare it with its blob: the second guard, for a file system that folds without saying EEXIST /
 *  書いた道を全部読み直し、blob と比べる: EEXIST を言わずに重ねる file system に備えた二つ目の守り */
export function verifyWritten(dir: string, files: Entry[], blobs: Map<string, Buffer>): string[] {
  const probs: string[] = [];
  for (const e of files) {
    let b: Buffer | null = null;
    try { b = readFileSync(join(dir, e.path)); } catch { /* missing */ }
    if (!b || !b.equals(blobs.get(e.sha)!)) probs.push(`the written file differs from its blob / 書いた file が blob と違う: ${e.path}`);
  }
  return probs;
}

/** checkTarget on what `rev` (or the index) holds, read from the blobs; with `revs`, the commits' messages and authors too /
 *  rev（または index）の中身を blob から読んで checkTarget。revs があれば commit の文と作者も */
export function checkCommitted(repo: string, rev: string | null, t: Target, revs: string[] | null, words: string[], env: NodeJS.ProcessEnv = process.env): string[] {
  const entries = entriesOf(repo, rev);
  const files = entries.filter((e) => e.mode !== "120000" && e.mode !== "160000");
  const blobs = blobsOf(repo, files.map((e) => e.sha));
  const probs = entryProblems(entries, blobs);
  const dir = mkdtempSync(join(tmpdir(), "vicara-blobs-"));
  try {
    probs.push(...writeExclusive(dir, files, blobs));
    probs.push(...verifyWritten(dir, files, blobs));
    //   The index of the temp folder from the same entries, without hashing or converting anything / 同じ項目で index を作る（変換も hash もしない）
    if (git(dir, ["init", "-q"]).status !== 0) throw new Error("git init in the temp folder");
    const ui = git(dir, ["update-index", "--index-info"], files.map((e) => `${e.mode} ${e.sha}\t${e.path}`).join("\n") + "\n");
    if (ui.status !== 0) throw new Error(`update-index: ${ui.err.slice(0, 200)}`);
    probs.push(...checkTarget(dir, t, null, words, env));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  if (revs) probs.push(...commitProblems(repo, revs, targetHits(t, words)));
  return probs;
}
