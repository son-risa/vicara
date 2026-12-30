// The list of files kept in two places (policy P29), and what is wrong with it. Data: plugins/vicara/data/copies.json /
// 2 か所に置く file の一覧（方針 P29）と、その不備を読む。データは plugins/vicara/data/copies.json
//
// It sees only files with the same bytes. A copy whose two sides had already grown apart before it was listed is not found /
// 見つけるのは中身が 1 字も違わない file だけ。一覧に載る前に別々に育った写しは見つからない
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `until`: the day the two places become one. `no_end`: why there is no such day. Exactly one of the two /
 *  until は 2 か所を解く日、no_end はその日が無い理由。どちらか片方だけを書く */
export type Pair = { original: string; copy: string; until?: string; no_end?: string; apart?: Apart };
/** Written while the original has moved ahead and the copy has not followed yet: why, and the day it must have / 正本が先に進み、写しがまだ追いついていない間だけ書く。理由と、追いつく日 */
export type Apart = { why: string; until: string };
export type File = { sha: string; lines: number };
/** Shorter files can be the same by chance / これより短い file は、偶然同じことがある */
export const MIN_LINES = 10;

const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const reason = (s: unknown): boolean => typeof s === "string" && s.trim().length >= 10;

/** The tracked files of a repo, named with a prefix. Bytes are compared as git holds them (the index), not as they lie in the folder: a mutation
 *  run breaks a listed file in place, and must turn red only the tests of that file / repo の追跡している file。名の頭に prefix を付ける。中身は folder の物でなく
 *  git の索引の物で比べる。変異試験は一覧の file をその場で壊すので、その file の試験だけが赤になるように */
export function filesOf(root: string, prefix = ""): Map<string, File> {
  const r = spawnSync("git", ["-C", root, "ls-files", "-s", "-z"], { encoding: "utf-8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`git ls-files failed in ${root}: ${r.stderr}`);
  const out = new Map<string, File>();
  for (const row of r.stdout.split("\0").filter(Boolean)) {
    const [head, f] = [row.slice(0, row.indexOf("\t")), row.slice(row.indexOf("\t") + 1)], p = join(root, f);
    if (!lstatSync(p, { throwIfNoEntry: false })?.isFile()) continue;
    const t = readFileSync(p, "latin1");
    out.set(prefix + f, { sha: head.split(" ")[1], lines: t.split("\n").length - (t.endsWith("\n") || !t ? 1 : 0) });
  }
  return out;
}

/** What is wrong, one line each; none means the list holds. A pair counts only when one side is in this repo /
 *  不備を 1 行ずつ。無ければ一覧は保たれている。数えるのは、片方がこの repo に在る対だけ */
export function problems(pairs: Pair[], here: Map<string, File>, there: Map<string, File>, today: string): string[] {
  const all = new Map([...here, ...there]), bad: string[] = [], listed = new Set<string>();
  const key = (x: string, y: string): string => [x, y].sort().join("\0");
  for (const p of pairs) {
    const name = `${p.original} -> ${p.copy}`, a = all.get(p.original), b = all.get(p.copy);
    if (p.original === p.copy) { bad.push(`one file, not two / 正本と写しが同じ file: ${name}`); continue; }
    if (listed.has(key(p.original, p.copy))) bad.push(`listed twice / 2 度載っている: ${name}`);
    listed.add(key(p.original, p.copy));
    if (!a || !b) { bad.push(`no such file / file が無い: ${name}`); continue; }
    if (p.apart) {
      if (a.sha === b.sha) bad.push(`the same again; take apart out / もう同じなので apart を外す: ${name}`);
      else if (!isDay(p.apart.until) || !reason(p.apart.why)) bad.push(`apart needs a day and a reason / apart に日付と理由が要る: ${name}`);
      else if (p.apart.until < today) bad.push(`still apart after ${p.apart.until} / 追いつく日を過ぎた: ${name}`);
    } else if (a.sha !== b.sha) bad.push(`the two differ (as git add last saw them) / 中身が違う（比べるのは git add した中身）: ${name}`);
    if ((p.until === undefined) === (p.no_end === undefined)) bad.push(`needs one of until and no_end / until か no_end の片方が要る: ${name}`);
    else if (p.until !== undefined && !isDay(p.until)) bad.push(`until is not a date / until が日付でない: ${name}`);
    else if (p.until !== undefined && p.until < today) bad.push(`past its day ${p.until} / 期限を過ぎた: ${name}`);
    else if (p.no_end !== undefined && !reason(p.no_end)) bad.push(`no_end needs a reason / no_end に理由が要る: ${name}`);
  }
  const same = new Map<string, string[]>();
  for (const [f, x] of all) if (x.lines >= MIN_LINES) same.set(x.sha, [...(same.get(x.sha) ?? []), f]);
  for (const fs of same.values()) {
    for (const [i, x] of fs.entries()) for (const y of fs.slice(i + 1)) {
      if (!here.has(x) && !here.has(y)) continue;
      if (!listed.has(key(x, y))) bad.push(`same bytes, not listed / 中身が同じで、一覧に無い: ${x} = ${y}`);
    }
  }
  return bad;
}
