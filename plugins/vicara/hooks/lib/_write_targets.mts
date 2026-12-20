// Python's posixpath and glob as Python does them, for run-guard and ci_local (the same as hooks/lib/_write_targets.py, moved with run-guard,
// 2026-11-04).
// Python の posixpath と glob を Python と同じ動きで書いた部品（run-guard と ci_local が使う。hooks/lib/_write_targets.py と同じ。2026-11-04 に移した）。
//
//   **The write-target solver that was here (segments, targets, reaches) was removed on 2026-11-20** with run-guard's mutation face (Exit
//   Zero 3 E part 2: the mutation run takes one copy of the tree at its start, so writes during a run no longer need judging). Its history
//   is in git. The file keeps its name so the importers do not move.
//   **ここに在った書く先を解く本体（segments・targets・reaches）は 2026-11-20 に外した**（run-guard の変異の面と一緒に。Exit Zero 3 の E の 2 本目:
//   変異試験は走り始めに木の写しを 1 度だけ取るので、走行中の書き込みを判じる要が無くなった）。経緯は git に残る。読み込む側を動かさないよう名前は残す。
//
//   Python's posixpath (join, normpath, dirname, realpath with strict=False, expanduser) is written here as Python does it; the paths are
//   compared as strings, as in Python.
//   Python の posixpath（join・normpath・dirname・strict=False の realpath・expanduser）は Python と同じ動きで書く。道は字で比べる（Python と同じ）。
import { lstatSync, readlinkSync, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { spawnSync } from "node:child_process";

// ---- Python's posixpath / Python の posixpath ----

/** os.path.join / os.path.join */
export function pyJoin(a: string, ...rest: string[]): string {
  let s = a;
  for (const b of rest) s = b.startsWith("/") ? b : !s || s.endsWith("/") ? s + b : s + "/" + b;
  return s;
}
/** os.path.dirname / os.path.dirname */
export function pyDirname(p: string): string {
  let head = p.slice(0, p.lastIndexOf("/") + 1);
  if (head && head !== "/".repeat(head.length)) head = head.replace(/\/+$/u, "");
  return head;
}
/** os.path.normpath: two leading slashes are kept, three or more become one / os.path.normpath（頭の // は残す） */
export function pyNormpath(p: string): string {
  if (p === "") return ".";
  let initial = p.startsWith("/") ? 1 : 0;
  if (initial && p.startsWith("//") && !p.startsWith("///")) initial = 2;
  const out: string[] = [];
  for (const c of p.split("/")) {
    if (c === "" || c === ".") continue;
    if (c !== ".." || (!initial && !out.length) || (out.length && out[out.length - 1] === "..")) out.push(c);
    else if (out.length) out.pop();
  }
  return ("/".repeat(initial) + out.join("/")) || ".";
}
/** os.path.abspath / os.path.abspath */
export function pyAbspath(p: string): string {
  return pyNormpath(p.startsWith("/") ? p : pyJoin(process.cwd(), p));
}
export function pyIsdir(p: string): boolean {
  try { return statSync(p).isDirectory(); } catch { return false; }
}
export function pyIsfile(p: string): boolean {
  try { return statSync(p).isFile(); } catch { return false; }
}
/** os.path.expanduser: `~` and `~/…` take HOME (or the account's home), `~name` looks the name up; not found → unchanged (the same as
 *  track-guard) / os.path.expanduser（track-guard と同じ） */
export function pyExpanduser(p: string): string {
  if (!p.startsWith("~")) return p;
  let i = p.indexOf("/", 1);
  if (i < 0) i = p.length;
  let home: string;
  if (i === 1) {
    home = "HOME" in process.env ? process.env.HOME! : homedir();
  } else {
    const name = p.slice(1, i);
    if (name === userInfo().username) home = userInfo().homedir;
    else {
      if (!/^[A-Za-z0-9._-]+$/u.test(name) || /^-?[0-9]*$/u.test(name)) return p;
      const r = spawnSync("/bin/sh", ["-c", `printf %s ~${name}`], { encoding: "utf8", timeout: 5000 });
      if (r.status !== 0 || !r.stdout || r.stdout.startsWith("~")) return p;
      home = r.stdout;
    }
  }
  home = home.replace(/\/+$/u, "");
  return (home + p.slice(i)) || "/";
}
/** os.path.realpath(p) (strict=False): a part that does not exist is kept, a symlink loop stops resolving there; the result is
 *  normalized as Python's is (the same as track-guard's pyRealpath + normpath) /
 *  os.path.realpath（strict=False。無い所は残す・輪はそこで止める。track-guard の pyRealpath ＋ normpath と同じ） */
export function pyRealpath(filename: string): string {
  if (filename.includes("\0")) throw new Error("ValueError: embedded null character in path");
  const rest: (string | null)[] = filename.split("/").reverse();
  let partCount = rest.length;
  let path = filename.startsWith("/") ? "/" : process.cwd();
  const seen = new Map<string, string | null>();
  while (partCount) {
    const name = rest.pop();
    if (name === null || name === undefined) {
      seen.set(rest.pop() as string, path);   // a resolved symlink target / 解けた symlink の先
      continue;
    }
    partCount--;
    if (!name || name === ".") continue;
    if (name === "..") {
      path = path.slice(0, path.lastIndexOf("/")) || "/";
      continue;
    }
    const newpath = path === "/" ? path + name : path + "/" + name;
    let isLink: boolean;
    try { isLink = lstatSync(newpath).isSymbolicLink(); } catch { path = newpath; continue; }
    if (!isLink) { path = newpath; continue; }
    if (seen.has(newpath)) {
      const got = seen.get(newpath)!;
      path = got !== null ? got : newpath;   // null: a loop / null は輪
      continue;
    }
    let target: string;
    try { target = readlinkSync(newpath, "utf8"); } catch { path = newpath; continue; }
    if (target.startsWith("/")) path = "/";
    seen.set(newpath, null);
    rest.push(newpath, null);
    const parts = target.split("/").reverse();
    rest.push(...parts);
    partCount += parts.length;
  }
  return pyNormpath(path);
}
/** os.path.expanduser("~") / os.path.expanduser("~") */
export const pyHome = (): string => pyExpanduser("~");
