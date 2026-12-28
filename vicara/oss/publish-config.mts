// publish-config — **read a repo's publish settings (.vicara/publish.json), find the row for a public repo, and check what goes there.**
// publish-config —— **repo ごとの公開の設定（.vicara/publish.json）を読み、公開先の行を探し、そこへ出ていく物を確かめる。**
//
//   Why. (2026-12-16) The public names and their checks were written into the gate (publish-guard): two names, two kinds. A third public
//   repo (amate's) needed a gate change for each name and kind. Now each repo says in a committed file which public repos it sends to and
//   how each is checked; the gate (publish-guard), the export script and the watcher read the same file through this module.
//   なぜ。（2026-12-16）公開先の名と点検は門（publish-guard）に直に書いてあった（名 2 つ・種類 2 つ）。3 つ目の公開先（amate）を足すたびに門を
//   直す必要があった。これからは repo ごとに、commit した file で「どの公開先へ出すか・どう確かめるか」を書く。門・書き出しの台本・見張りは
//   この部品で同じ file を読む。
//
//   Rules / 決まり:
//     - Only the committed file is read (`git show HEAD:.vicara/publish.json`). A working-tree file that differs from HEAD is a bad config:
//       an uncommitted edit cannot loosen the gate. / commit 済みの file だけを読む。作業木が HEAD と違えば壊れた設定（commit しない書き換えで
//       門を緩められない）。
//     - Word lists live outside the repo: `words` is `~/…` or `$NAME` (an env variable naming the file). Any other path is a bad config. /
//       語の一覧は repo の外: `words` は `~/…` か `$NAME`（file の道を持つ env の名）。ほかの道は壊れた設定。
//     - The floor (public names the gate always knows) is the gate's, passed in: a floor name with no row stops (no_config). /
//       床（門がいつも知っている公開の名）は門の物を渡す。床の名で行が無ければ止める（no_config）。
//
// 発見者: オーナー —— 2026-12-16 idp の会話で「公開の仕組みを repo ごとの設定で使えるように」
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { check, checkVicara, denyHits, format, gitEnv, loadDenyWords, loadPublic, tracked, vicaraHits, type Manifest } from "./check_oss.mts";

export * from "./publish-shape.mts";
import { CONFIG_PATH, parseConfig, repoNameOfUrl, type PublishConfig, type Root, type Target, type TargetResult, type TargetRow } from "./publish-shape.mts";

function gitOut(cwd: string, ...a: string[]): string | null {
  const r = spawnSync("git", ["-C", cwd, ...a], { encoding: "utf-8", timeout: 5000, env: gitEnv() });
  return r.status === 0 ? r.stdout ?? "" : null;
}

/** The committed config of a repo. A working tree that differs from HEAD (edited, added, deleted) is an error /
 *  repo の commit 済みの設定。作業木が HEAD と違えば（書き換え・足した・消した）誤り */
export function loadPublishConfig(at: Root): { config: PublishConfig | null } | { error: string } {
  if (at.file !== undefined) {
    if (!existsSync(at.file)) return { error: `${at.file}: missing` };
    return parseConfig(readFileSync(at.file, "utf-8"));
  }
  const head = gitOut(at.root, "show", `HEAD:${CONFIG_PATH}`);
  const wf = join(at.root, CONFIG_PATH);
  const wt = existsSync(wf) ? readFileSync(wf, "utf-8") : null;
  if (head === null && wt === null) return { config: null };
  if (head !== wt) return { error: `${CONFIG_PATH}: the working tree differs from HEAD (commit it first)` };
  return parseConfig(head!);
}

/** Read every root once (the same root twice is read once) / 根を 1 度ずつ読む */
export function loadRoots(roots: Root[]): { root: string; config: PublishConfig | null; error?: string }[] {
  const out: { root: string; config: PublishConfig | null; error?: string }[] = [];
  const seen = new Set<string>();
  for (const at of roots) {
    if (!at.root || seen.has(at.root + "\0" + (at.file ?? ""))) continue;
    seen.add(at.root + "\0" + (at.file ?? ""));
    const r = loadPublishConfig(at);
    out.push("error" in r ? { root: at.root, config: null, error: r.error } : { root: at.root, config: r.config });
  }
  return out;
}

/** The public names: the floor and every name of a config that could be read / 公開の名: 床と、読めた設定の名の全部 */
export function publicNames(roots: Root[], floor: readonly string[]): string[] {
  const names = new Set(floor.map(repoNameOfUrl));
  for (const r of loadRoots(roots)) for (const t of r.config?.targets ?? []) names.add(t.repo);
  return [...names];
}

/** The row for a repo name and why it is bad (review 1b63ae07 F1, F5). The last root is the gate's own (vicara); the roots before it are
 *  the sending tree's. A config that cannot be read stops a name that is public (floor or another config's).
 *  - A pinned name (a floor name, or a name the gate's config has a row for) takes the gate's row only. A floor name the gate's config has
 *    no row for is no_config, whatever the sending tree says. A sending tree's row for a pinned name may only tighten it: its exclude paths
 *    are added; another kind, word list, manifest or public file is bad_config.
 *  - Any other name takes the first row found (the sending tree's), as before.
 *  - A word list that resolves inside one of the roots (`~/…` into a clone) is bad_config: a list in a repo can be edited by what it checks /
 *  repo の名の行と、悪い理由（査読 1b63ae07 F1・F5）。最後の根が門の側（vicara）、それより前が送る木。読めない設定は公開の名（床か、ほかの
 *  設定の名）を止める。
 *  - 決まった名（床の名か、門の側の設定に行の在る名）は門の側の行だけを使う。門の側に行の無い床の名は、送る木が何と書いても no_config。送る木の
 *    行は締めることにだけ使う: exclude の道は足す。kind・語の一覧・名簿・公開の一覧が違えば bad_config。
 *  - ほかの名は、前と同じく最初に見つけた行（送る木の行）を使う。
 *  - 語の一覧がどれかの根の中を指せば（`~/…` で clone の中）bad_config: repo の中の一覧は、それが確かめる物と一緒に書き換えられる */
function resolveTarget(name: string, roots: Root[], floor: readonly string[]): { t: TargetResult; why: string | null } {
  const n = repoNameOfUrl(name);
  if (!n) return { t: null, why: null };
  const read = loadRoots(roots);
  const known = new Set(floor.map(repoNameOfUrl));
  for (const r of read) for (const t of r.config?.targets ?? []) known.add(t.repo);
  const err = read.find((r) => r.error !== undefined);
  if (err && known.has(n)) return { t: "bad_config", why: `${err.root}: ${err.error}` };
  const gate = read.at(-1);
  const g = gate?.config?.targets.find((x) => x.repo === n);
  let t: Target;
  if (floor.map(repoNameOfUrl).includes(n) || g) {
    if (!g || !gate) return { t: "no_config", why: null };
    const exclude = [...g.exclude];
    for (const r of read.slice(0, -1)) {
      const s = r.config?.targets.find((x) => x.repo === n);
      if (!s) continue;
      const diff = s.kind !== g.kind ? "kind" : s.words !== g.words ? "words"
        : g.kind === "manifest" && (s.manifest !== g.manifest || s.public !== g.public) ? "manifest or public" : null;
      if (diff) return { t: "bad_config", why: `${r.root}: ${CONFIG_PATH}: ${n}: ${diff} differs from the gate's row (a sending tree may only add exclude paths) / 門の側の行と ${diff} が違う（送る木は exclude を足すことしかできない）` };
      for (const e of s.exclude) if (!exclude.includes(e)) exclude.push(e);
    }
    t = { ...g, exclude, root: gate.root };
  } else {
    const r = read.find((x) => x.config?.targets.some((y) => y.repo === n));
    if (!r) return { t: known.has(n) ? "no_config" : null, why: null };
    t = { ...r.config!.targets.find((y) => y.repo === n)!, root: r.root };
  }
  const p = wordsPath(t.words);
  if (p) {
    //   A file that does not exist yet still resolves through its parents (macOS: /var is /private/var) / まだ無い file も親をたどって解く
    const real = (x: string): string => {
      try { return realpathSync(x); } catch { const up = dirname(resolve(x)); return up === resolve(x) ? up : join(real(up), basename(x)); }
    };
    const rp = real(p);
    const inside = read.map((r) => real(r.root)).find((root) => rp === root || rp.startsWith(root.endsWith(sep) ? root : root + sep));
    if (inside) return { t: "bad_config", why: `${n}: the word list ${t.words} is inside ${inside} / 語の一覧が repo の中を指す` };
  }
  return { t, why: null };
}

/** The row for a repo name (see resolveTarget) / repo の名の行（resolveTarget を見る） */
export function targetOf(name: string, roots: Root[], floor: readonly string[]): TargetResult {
  return resolveTarget(name, roots, floor).t;
}
/** Why targetOf said bad_config for the name, for the stop message / targetOf が bad_config と言った理由（止めた文に出す） */
export function targetError(name: string, roots: Root[], floor: readonly string[]): string | null {
  return resolveTarget(name, roots, floor).why;
}

/** The first config error among the roots, for the stop message / 止めた文に出す、最初の設定の誤り */
export function configError(roots: Root[]): string | null {
  const r = loadRoots(roots).find((x) => x.error !== undefined);
  return r ? `${r.root}: ${r.error}` : null;
}

/** The list file a row names: `~/x` under HOME, `$NAME` from the env (unset → null) / 行が名指す一覧の file */
export function wordsPath(words: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (words.startsWith("~/")) return join(env.HOME || homedir(), words.slice(2));
  const m = /^\$([A-Za-z_][A-Za-z0-9_]*)$/u.exec(words);
  return m ? env[m[1]] || null : null;
}
/** The row's words: the list, or the path that is missing or empty (the gate stops with no_list) /
 *  行の語: 一覧か、無い・空の一覧の道（門は no_list で止める） */
export function targetWords(t: TargetRow, env: NodeJS.ProcessEnv = process.env): { words: string[] } | { missing: string } {
  const p = wordsPath(t.words, env);
  const words = p ? loadDenyWords(p) : null;
  return words ? { words } : { missing: p ?? t.words };
}

/** What a row's check finds in a piece of text (a commit message, a PR's words) / 行の点検が文の中に見つける物 */
export function targetHits(t: TargetRow, words: string[]): (b: Buffer) => [number, string][] {
  return t.kind === "words" ? (b) => vicaraHits(b, words) : (b) => denyHits("", b, words);
}

//   A GitHub noreply address (`123+name@users.noreply.github.com`, `name@users.noreply.github.com`, `noreply@github.com`). A GitHub App's
//   name ends in `[bot]`: the nightly results are committed by `github-actions[bot]`, and a branch that takes main in sends that commit too
//   (2026-12-29) /
//   GitHub の noreply のアドレス。GitHub の App の名は `[bot]` で終わる。毎晩の結果は `github-actions[bot]` が commit し、main を取り込んだ枝は
//   その commit も送る（2026-12-29）
export const NOREPLY = /^(?:\d+\+)?[A-Za-z0-9-]+(?:\[bot\])?@users\.noreply\.github\.com$|^noreply@github\.com$/u;

/** Problems in the commits to go out: words in messages, non-noreply authors. A log that cannot be read is a problem, not "none": the
 *  whole history of a first send passes 1 MiB (fifth review V1: the default buffer and 5 s made the check say 0 and let it go) /
 *  出ていく commit の問題。読めない log は「0 件」でなく問題にする。初めての送りの全部の履歴は 1 MiB を超える（5 巡目の査読 V1: 既定の器と 5 秒で
 *  点検が 0 件と言い、通した） */
export function commitProblems(top: string, revs: string[], hits: (b: Buffer) => [number, string][]): string[] {
  const r = spawnSync("git", ["-C", top, "log", "--format=%h%x1f%ae%x1f%ce%x1f%B%x1e", ...revs], { encoding: "utf-8", timeout: 120_000, maxBuffer: 1 << 30 });
  const out = r.status === 0 ? r.stdout ?? "" : null;
  if (out === null) return [`commits could not be read (git log: ${r.error?.message ?? `rc ${r.status}`}) / commit を読めなかった`];
  const probs: string[] = [];
  for (const rec of out.trim().split("\x1e")) {
    const [h, ae, ce, body] = rec.replace(/^\n+/u, "").split("\x1f");
    if (!h) continue;
    for (const [who, a] of [["author", ae], ["committer", ce]] as const) {
      if (a && !NOREPLY.test(a)) probs.push(`commit ${h}: ${who} address is not a GitHub noreply address / ${who === "author" ? "作者" : "committer"} が noreply でない`);
    }
    for (const [line, word] of hits(Buffer.from(body ?? "", "utf-8"))) probs.push(`commit ${h} message line ${line}: ${word}`);
  }
  return probs;
}

/** Excluded paths still tracked in the tree / 外すはずの道が木で追跡されている */
export function excludedTracked(top: string, exclude: string[]): string[] {
  if (!exclude.length) return [];
  return tracked(top).filter((p) => exclude.some((e) => (e.endsWith("/") ? p.startsWith(e) : p === e || p.startsWith(e + "/"))))
    .map((p) => `excluded path is tracked / 外す道が追跡されている: ${p}`);
}

/** Check a tree (and its commits, when revs are given) against a row: the gate, the export script and the watcher all call this.
 *  The manifest of a manifest row may be replaced with VICARA_OSS_MANIFEST (tests) /
 *  木（revs が在れば commit も）を行で確かめる。門・書き出しの台本・見張りが同じこれを呼ぶ。名簿は VICARA_OSS_MANIFEST で差し替えられる（試験） */
export function checkTarget(top: string, t: Target, revs: string[] | null, words: string[], env: NodeJS.ProcessEnv = process.env): string[] {
  const probs: string[] = [];
  if (t.kind === "words") probs.push(...checkVicara(top, words).map(format));
  else {
    const man = JSON.parse(readFileSync(env.VICARA_OSS_MANIFEST || join(t.root, t.manifest!), "utf-8")) as Manifest;
    probs.push(...check(top, man, t.root, loadPublic(join(t.root, t.public!)), words, t.repo).map(format));
  }
  probs.push(...excludedTracked(top, t.exclude));
  if (revs) probs.push(...commitProblems(top, revs, targetHits(t, words)));
  return probs;
}
