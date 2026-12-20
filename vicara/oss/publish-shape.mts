// publish-shape — **the shape of .vicara/publish.json and the comparison of two versions of it (pure: no file, no git).**
// publish-shape —— **.vicara/publish.json の形と、2 つの版の比べ（純粋: file も git も読まない）。**
//
//   Split from publish-config.mts (2026-12-16) so that ledger-watch, which runs on every tool call, can read it without loading the public
//   check. publish-config.mts re-exports everything here. /
//   publish-config.mts から分けた（2026-12-16）。道具を使うたびに走る ledger-watch が、公開の点検を読み込まずに使えるように。publish-config.mts が
//   ここの物を全部出し直す。
import { isAbsolute, normalize } from "node:path";

export const CONFIG_PATH = ".vicara/publish.json";

/** How a public repo is checked: words = the list and shapes only (a copy of a private repo); manifest = check_oss with a manifest /
 *  公開先の点検の種類: words は語と形だけ（非公開の repo の写し）、manifest は名簿つきの check_oss */
export type Kind = "words" | "manifest";
/** How the watcher makes the public copy (P3/P4) / 見張りが公開の写しを作る形 */
export type Export = {
  command: string[];   // run from the config's repo root / 設定の在る repo の根から走らせる
  clone: string;       // `~/…`: the public copy's clone / 公開の写しの clone
  branch: string;
  replace?: string;    // `~/…` or `$NAME`: the word replacement table, outside the repo; the export stops without it / 語の置き換えの表（repo の外）。無ければ書き出しは止まる
};
/** One row of the file / file の 1 行 */
export type TargetRow = {
  repo: string;        // `owner/name` of the public repo, lower case / 公開先（小文字）
  kind: Kind;
  words: string;       // `~/…` or `$NAME` / 語の一覧の道
  manifest?: string;   // kind manifest: from the config's repo root / 名簿（設定の在る repo の根から）
  public?: string;     // kind manifest: the names decided public / 公開を決めた名前の一覧
  exclude: string[];   // paths that must not be tracked in the public tree (a trailing / is a folder) / 公開の木で追跡されてはいけない道
  export?: Export;
};
export type PublishConfig = { version: 1; targets: TargetRow[] };
/** A row and the root of the repo whose config held it / 行と、その設定の在った repo の根 */
export type Target = TargetRow & { root: string };
/** What targetOf finds: a row, a floor name with no row, a config that cannot be read, or not public /
 *  targetOf の答え: 行・床の名で行が無い・設定が読めない・公開でない */
export type TargetResult = Target | "no_config" | "bad_config" | null;
/** A root to search, in order. `file` reads that file directly (the env override for tests), not HEAD /
 *  探す根（順に）。`file` が在れば HEAD でなくその file を直に読む（試験の差し替え） */
export type Root = { root: string; file?: string };

/** `owner/name` of any spelling (https, ssh, git@host:, host:, a path, `owner/name`), lower case, without .git and trailing / /
 *  どの綴りでも `owner/name`（小文字、.git と末尾の / を外す） */
export function repoNameOfUrl(u: string): string {
  return u.trim().replace(/\/+$/u, "").replace(/\.git$/u, "").split(/[/:]/u).filter(Boolean).slice(-2).join("/").toLowerCase();
}

const WORDS_PATH = /^(?:~\/[^\0]+|\$[A-Za-z_][A-Za-z0-9_]*)$/u;
const HOME_PATH = /^~\/[^\0]+$/u;
//   A path inside the config's repo: relative, no `..` / 設定の repo の中の道: 相対で `..` を含まない
const inRepo = (p: unknown): p is string => typeof p === "string" && p !== "" && !isAbsolute(p) && !normalize(p).split("/").includes("..");
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string" && s !== "");

/** Parse and check the file's text. Any unknown kind, missing field or word path inside a repo is an error (closed) /
 *  file の文を読んで確かめる。知らない kind・欠けた欄・repo の中の語の道は誤り（閉じる向き） */
export function parseConfig(text: string): { config: PublishConfig } | { error: string } {
  let j: unknown;
  try { j = JSON.parse(text); } catch (e) { return { error: `JSON: ${(e as Error).message}` }; }
  const o = j as Record<string, unknown>;
  if (typeof o !== "object" || o === null || Array.isArray(o)) return { error: "not an object" };
  if (o.version !== 1) return { error: "version must be 1" };
  if (!Array.isArray(o.targets)) return { error: "targets must be a list" };
  const targets: TargetRow[] = [];
  const seen = new Set<string>();
  for (const [i, r0] of o.targets.entries()) {
    const r = r0 as Record<string, unknown>;
    const at = `targets[${i}]`;
    if (typeof r !== "object" || r === null || Array.isArray(r)) return { error: `${at}: not an object` };
    if (typeof r.repo !== "string" || !/^[^/\s]+\/[^/\s]+$/u.test(r.repo)) return { error: `${at}.repo: owner/name` };
    const repo = repoNameOfUrl(r.repo);
    if (seen.has(repo)) return { error: `${at}.repo: ${repo} twice` };
    seen.add(repo);
    if (r.kind !== "words" && r.kind !== "manifest") return { error: `${at}.kind: words or manifest` };
    if (typeof r.words !== "string" || !WORDS_PATH.test(r.words)) return { error: `${at}.words: ~/… or $NAME (outside the repo)` };
    if (r.kind === "manifest" && (!inRepo(r.manifest) || !inRepo(r.public))) return { error: `${at}: manifest and public (paths in the repo)` };
    const exclude = r.exclude ?? [];
    if (!strs(exclude) || !exclude.every(inRepo)) return { error: `${at}.exclude: a list of paths in the repo` };
    let exp: Export | undefined;
    if (r.export !== undefined) {
      const e = r.export as Record<string, unknown>;
      if (typeof e !== "object" || e === null || !strs(e.command) || !e.command.length || typeof e.clone !== "string" || !HOME_PATH.test(e.clone)
        || typeof e.branch !== "string" || !e.branch || (e.replace !== undefined && (typeof e.replace !== "string" || !WORDS_PATH.test(e.replace)))) {
        return { error: `${at}.export: command (a list), clone (~/…), branch, replace (~/… or $NAME)` };
      }
      exp = { command: e.command, clone: e.clone, branch: e.branch, ...(e.replace !== undefined ? { replace: e.replace as string } : {}) };
    }
    targets.push({ repo, kind: r.kind, words: r.words, ...(r.kind === "manifest" ? { manifest: r.manifest as string, public: r.public as string } : {}),
      exclude, ...(exp ? { export: exp } : {}) });
  }
  return { config: { version: 1, targets } };
}

/** What an edit from `before` to `after` loosens (2026-12-16, P2; review 1b63ae07 F3). Tightening passes: adding a words row without
 *  export, or adding an exclude path. Loosening: removing the file or a row, changing a row's kind either way (a manifest is a file in the
 *  repo that decides what may go out), another word list, manifest or public file, dropping an exclude path, any change to export (the
 *  watcher runs its command), adding a row that is a manifest row or has export (a new file with such a row too), or a file that cannot be
 *  read. A before that is missing or cannot be read counts as no rows. [] means nothing is loosened /
 *  before から after への書き換えが緩める物（2026-12-16、P2。査読 1b63ae07 F3）。締める変更は通す: export の無い words の行を足す・exclude の
 *  道を足す。緩める変更: file や行を消す・行の kind をどちらへでも変える（manifest は repo の中の file が出してよい物を決める）・語の一覧・名簿・
 *  公開の一覧の道を変える・exclude の道を外す・export を変える（見張りがその命令を走らせる）・manifest の行か export の在る行を足す（そういう行を
 *  持つ file を新しく作るのも）・読めない file。before が無い・読めないなら行は 0 と数える。[] なら緩めていない */
export function loosenings(before: string | null, after: string | null): string[] {
  const b = before === null ? null : parseConfig(before);
  const rows0 = b && "config" in b ? b.config.targets : [];
  if (after === null) return rows0.length ? ["the file was removed / file を消した"] : [];
  const a = parseConfig(after);
  if ("error" in a) return [`cannot be read / 読めない: ${a.error}`];
  const out: string[] = [];
  for (const r of rows0) {
    const n = a.config.targets.find((x) => x.repo === r.repo);
    if (!n) { out.push(`${r.repo}: row removed / 行を消した`); continue; }
    if (n.kind !== r.kind) out.push(`${r.repo}: ${r.kind} → ${n.kind}`);
    if (n.words !== r.words) out.push(`${r.repo}: words changed / 語の一覧の道を変えた`);
    if (r.kind === "manifest" && n.kind === "manifest" && (n.manifest !== r.manifest || n.public !== r.public)) out.push(`${r.repo}: manifest or public changed / 名簿の道を変えた`);
    for (const e of r.exclude) if (!n.exclude.includes(e)) out.push(`${r.repo}: exclude ${e} removed / exclude を外した`);
    if (JSON.stringify(n.export ?? null) !== JSON.stringify(r.export ?? null)) out.push(`${r.repo}: export changed / export を変えた`);
  }
  for (const n of a.config.targets) {
    if (rows0.some((r) => r.repo === n.repo)) continue;
    if (n.kind === "manifest") out.push(`${n.repo}: a manifest row added / manifest の行を足した`);
    if (n.export) out.push(`${n.repo}: a row with export added / export の在る行を足した`);
  }
  return out;
}
