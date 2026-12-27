// publish-guard — **before a push or a PR to the public maynae, check what goes out: the tree, the commits and the PR's words.**
// publish-guard —— **公開の maynae へ push・PR を出す前に、出ていく物（木・commit・PR の文）を確かめる。**
//
//   Why. (2026-12-07) maynae was to be made public that day, and commits keep coming from vicara afterwards. The public check
//   (vicara/oss/check_oss.mts) existed but nothing ran it: no gate, no CI. A team's internal session name stood in 34 places of the gate
//   notes and was green, because the word was not on the deny list; the commit of the PR that fixed it carried a personal author line
//   (main is squashed, but a PR's commits stay visible). The check runs here at the moment things leave, and also reads what the check
//   did not: the commit messages and authors, and the PR's title and body.
//   なぜ。（2026-12-07）maynae をその日に公開することになり、公開の後も vicara から commit が続く。公開の点検（vicara/oss/check_oss.mts）は
//   在ったが、走らせる門も CI も無かった。社内のセッション名が門の注記に 34 か所残っていて緑だった（出さない語の一覧に無かった）。それを
//   直した PR の commit には個人の作者欄が入った（main は squash だが PR の commit は見え続ける）。出ていく瞬間にここで点検を走らせ、点検が
//   見ていなかった commit の文・作者と、PR の題・本文も読む。
//
//   PreToolUse(Bash)
//       `git push` whose repo's origin is son-risa/maynae, and `gh pr create` there (its -R or the cwd's origin), drafts too (a draft
//       PR is public as well).
//         1. check_oss on the tree (manifest, copies, deny words, names decided public)
//         2. each commit to go out (`--not --remotes` for a push; not on origin/main for a PR): deny words in its message, and an
//            author or committer address that is not a GitHub noreply address
//         3. for a PR: deny words in --title / --body and in the --body-file file
//       Any problem → stop, listing file:line and the word (never the line). Nothing to read (no repo) → skip row.
//       son-risa/maynae を origin に持つ repo の `git push` と、そこへの `gh pr create`（-R か cwd の origin）。下書きも（下書きの PR も公開で見える）。
//         1. 木の check_oss（名簿・写し・出さない語・公開を決めた名前）
//         2. 出ていく commit ごと（push は `--not --remotes`、PR は origin/main に無いもの）: 文の中の出さない語と、GitHub の noreply でない
//            作者・committer のアドレス
//         3. PR: --title・--body と --body-file の file の中の出さない語
//       1 つでも問題があれば止め、file:行 と語だけを並べる（行そのものは出さない）。読む物が無い（repo でない）なら skip の行。
//
//   The public son-risa/vicara (2026-12-16) is checked the same way, but with words and shapes only (it is a copy of vicara, so the
//   maynae words and the manifest do not fit): the owner's list outside the repo, secret value shapes and the sending machine's real home.
//   No list → stop (no_list).
//   Since 2026-12-16 which public repos there are and how each is checked is read from .vicara/publish.json (the sending tree's, then
//   vicara's; committed content only) through vicara/oss/publish-config.mts. The gate keeps a floor of public names: a floor name with no
//   row stops (no_config), a config that cannot be read or differs from HEAD stops (bad_config). Both word lists live outside the repo.
//   公開の son-risa/vicara（2026-12-16）も同じ時に見るが、語と形だけ（vicara の写しなので maynae の語と名簿は合わない）: repo の外のオーナーの一覧
//   ・秘密の値の形・送る機械の本物の家の道。一覧が無ければ止める（no_list）。
//   2026-12-16 から、どの公開先が在り、どう確かめるかは .vicara/publish.json（送る木の物、次に vicara の物。commit 済みの中身だけ）から
//   vicara/oss/publish-config.mts で読む。門は公開の名の床を持つ: 床の名で行が無ければ止め（no_config）、読めない・HEAD と違う設定なら止める
//   （bad_config）。語の一覧は 2 つとも repo の外。
//
//   The destination is the URL the push really sends to (remote names, pushurl, insteadOf, -c, URLs written directly), and gh in every
//   form that sends words (-R, GH_REPO, gh api, pr edit and comment) (2026-12-16 review 45a2d055).
//   Not bound: content changed after the check in the same command, a push through a tool other than git and gh, and the tree is
//   the working tree (as check_oss), not the commit pushed.
//   行き先は push が本当に送る URL（remote の名前・pushurl・insteadOf・-c・直に書いた URL）と、文を送る gh のどの形（-R・GH_REPO・gh api・
//   pr edit と comment）でも読む（2026-12-16 の査読 45a2d055）。
//   縛れていないもの: 同じ命令の中で点検の後に変えた中身・git と gh 以外の道具で送る形。木は作業木を見る（check_oss と同じ）。押す commit ではない。
//
// 発見者: 利用者 —— 2026-12-07「公開したのちも vicara を経由して maynae の commit は続いていくでしょうから秘匿情報がもれないようにチェックが必要ですね」
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, falsy, isEntry, recorder, run, segments, text, type Payload } from "./lib/gate.mts";
import { PUSH_LOOSE, pushTargets, pyExpanduser, pyGet, pyIsdir, pyJoin } from "../vendor/maynae/hooks/push-guard.mts";
import { CD, git, PR_LOOSE, unquoted } from "../vendor/maynae/hooks/pr-guard.mts";
import type * as PublishConfig from "../../../vicara/oss/publish-config.mts";

const HOOK = "publish-guard";
//   The floor: public names the gate always knows (2026-12-16). Which repo goes where and how it is checked is in each repo's
//   .vicara/publish.json (vicara/oss/publish-config.mts); a floor name with no row there is stopped (no_config), so deleting a row cannot
//   open the gate. The public vicara (2026-12-16, the owner: it stays public and every update is checked by the gate before it goes) /
//   床: 門がいつも知っている公開の名（2026-12-16）。どの repo をどこへ出し、どう確かめるかは各 repo の .vicara/publish.json
//   （vicara/oss/publish-config.mts）に在る。床の名で行が無ければ止める（no_config）ので、行を消しても門は開かない。公開の vicara（2026-12-16、
//   オーナー: 公開を続け、更新は毎回門で確かめてから送る）
export const FLOOR: readonly string[] = ["son-risa/maynae", "son-risa/vicara"];
const VICARA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
//   The public check and the settings reader live in vicara's tree, not in the plugin: read them softly, so a copy of the gates elsewhere
//   still starts; a push to a floor name with no check to run is stopped (2026-12-07) /
//   公開の点検と設定の読み手は plugin の外（vicara の木）に在る。静かに読み、門の写しが別の場所でも起動するようにする。点検が無いまま床の名へ
//   出すなら止める
let pc: typeof PublishConfig | null = null;
try { pc = await import(new URL("../../../vicara/oss/publish-config.mts", import.meta.url).href) as typeof PublishConfig; } catch { pc = null; }

export const DECISIONS = ["crash", "deny", "pass", "skip"] as const;
export const RULES = [
  "publish_problems",   // something going out to a public repo holds a problem / 公開の repo へ出ていく物に問題がある
  "publish_clean",      // checked, nothing found / 確かめて何も無かった
  "not_public",         // not a push or PR to a public repo / 公開の repo への push・PR でない
  "no_check",           // the public check could not be read / 公開の点検が読めない
  "no_list",            // the deny-word list outside the repo is missing / repo の外の語の一覧が無い
  "no_config",          // a floor name with no row in .vicara/publish.json / 床の名で設定の行が無い
  "bad_config",         // a .vicara/publish.json that cannot be read, or differs from HEAD / 読めない・HEAD と違う設定
  "no_hook",            // a push to a public repo from a clone without the pre-push hook / pre-push フックの無い clone から公開へ送る
  "hook_skip",          // a send that skips the pre-push hook or rewrites where it sends in the command / フックを飛ばす・命令の中で送り先を書き換える送り
  "setup_in_send",      // a send with a step that changes where it goes, the hook, the config read, the git dir or the word list / 行き先・フック・読む設定・git の dir・語の一覧を変える段のある送り
  "send_not_alone",     // a send with a step not on the list of steps allowed beside it / 送りと一緒に置ける段の一覧に無い段のある送り
  "unread_file",        // the text file of a gh call that may go public is not there, or this command writes it / 公開へ出る gh の文の file が無いか、同じ命令が書く
  "unreadable",         // a push, or a gh call that may go public, in a command that cannot be read / 読めない命令の push・公開へ出るかもしれない gh
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);

//   A GitHub noreply address; the check itself lives in publish-config (the export script and the watcher use it too) /
//   GitHub の noreply のアドレス。点検そのものは publish-config に在る（書き出しの台本と見張りも使う）
export const NOREPLY = /^(?:\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com$|^noreply@github\.com$/u;

/** The values of --title/-t and --body/-b, and the --body-file/-F path, of a `gh pr create` / `gh pr create` の題・本文と本文の file */
export function prWords(cmd: string): { inline: string[]; files: string[] } {
  const inline: string[] = [];
  const files: string[] = [];
  const val = String.raw`("(?:[^"\\]|\\.)*"|'[^']*'|[^\s'"]+)`;
  for (const m of cmd.matchAll(new RegExp(String.raw`(?:^|\s)(?:--title|-t|--body|-b)(?:=|\s+)` + val, "gu"))) inline.push(m[1].replace(/^['"]|['"]$/gu, ""));
  for (const m of cmd.matchAll(new RegExp(String.raw`(?:^|\s)(?:--body-file|-F)(?:=|\s+)` + val, "gu"))) files.push(m[1].replace(/^['"]|['"]$/gu, ""));
  return { inline, files };
}

/** Problems in the commits to go out: deny words in messages (the hits given; by default the floor's manifest row), non-noreply authors /
 *  出ていく commit の問題（当て方を渡す。既定は manifest の行） */
export function commitProblems(top: string, revs: string[], hits?: (b: Buffer) => [number, string][]): string[] {
  if (!pc) return [];
  return pc.commitProblems(top, revs, hits ?? ((b: Buffer) => [] as [number, string][]));
}

// ---- Where things go (2026-12-16 review F1–F3) / 行き先（2026-12-16 の査読 F1〜F3） ----
//   The destination is the URL a push really sends to, not the origin: a remote's name is read through git's own config (url, pushurl,
//   insteadOf, and the -c pairs the command adds), and so is any other word in the remote's place, as written and as git expands it.
//   `bash -c`, `sh -c`, `zsh -c` and `eval` are unwrapped and read the same way (nested too). gh: any subcommand whose repo is public
//   (-R in every spelling, GH_REPO, `gh api repos/<owner>/<repo>/…`, gh's default repo) has all of its words and the files it names
//   checked; `gh api graphql` names no repo and is checked against the public vicara's list always. A command that cannot be read is
//   stopped when it holds a push, or a gh call that may go to a public repo (closed; review 29cb8ac0).
//   行き先は origin でなく push が本当に送る URL で決める: remote の名前は git の設定（url・pushurl・insteadOf と命令の -c）で解き、remote の場所の
//   ほかの語も、書いたとおりと git が展開した先の両方で読む。`bash -c`・`sh -c`・`zsh -c`・`eval` はほどいて同じに読む（入れ子も）。gh は、行き先が
//   公開の repo（-R のどの書き方・GH_REPO・`gh api repos/<owner>/<repo>/…`・gh の既定の repo）なら、サブコマンドを問わず語と名指した file を全部
//   当てる。`gh api graphql` は repo を名指さないので、いつも公開の vicara の一覧で当てる。読めない命令は、push か、公開へ出るかもしれない gh を
//   含めば止める（閉じる向き。査読 29cb8ac0）

/** `git [-c k=v]… -C top …` (5 s): stdout trimmed, null on failure / 命令の -c を付けて git を呼ぶ */
function gitc(top: string, cs: string[], ...a: string[]): string | null {
  const r = spawnSync("git", [...cs.flatMap((c) => ["-c", c]), "-C", top, ...a], { encoding: "utf-8", timeout: 5000 });
  return r.status === 0 ? (r.stdout ?? "").trim() : null;
}
//   The last two path parts of any URL spelling (https, ssh, git@host:, host: without a user, a path), host not looked at (closed) /
//   どの綴りの URL でも道の最後の 2 つ（https・ssh・git@host:・user の無い host:・道）。host は見ない（閉じる向き）
export const repoNameOfUrl = (u: string): string =>
  u.trim().replace(/\/+$/u, "").replace(/\.git$/u, "").split(/[/:]/u).filter(Boolean).slice(-2).join("/").toLowerCase();
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
/** A public repo's name anywhere in the words (the closed reading): a new pattern on each call / 語のどこかに在る公開の repo の名（閉じる向きの読み）。呼ぶたびに新しく作る */
export function publicIn(names: readonly string[]): RegExp {
  return new RegExp(`(?:${names.map(escapeRe).join("|")})(?![A-Za-z0-9_-])`, "iu");
}
/** Where to look for settings, in order: the sending tree, then the gate's own vicara (VICARA_PUBLISH_CONFIG names a file instead; tests) /
 *  設定を探す順: 送る木、次に門の置き場の vicara（VICARA_PUBLISH_CONFIG が在ればその file。試験） */
export function rootsOf(top: string): PublishConfig.Root[] {
  const own = process.env.VICARA_PUBLISH_CONFIG ? { root: VICARA, file: process.env.VICARA_PUBLISH_CONFIG } : { root: VICARA };
  return top ? [{ root: top }, own] : [own];
}
type Found = PublishConfig.Target | "no_config" | "bad_config" | "no_check" | null;
/** The row for a public repo name, seen from a tree; with no reader, a floor name is no_check / 木から見た公開先の行。読み手が無ければ床の名は no_check */
const seenTargets = new Map<string, Found>();
function targetOf(name: string, top: string): Found {
  if (!pc) return FLOOR.includes(repoNameOfUrl(name)) ? "no_check" : null;
  const k = `${top}\0${repoNameOfUrl(name)}`;
  if (!seenTargets.has(k)) seenTargets.set(k, pc.targetOf(name, rootsOf(top), FLOOR));
  return seenTargets.get(k)!;
}
export const namesOf = (top: string): string[] => (pc ? pc.publicNames(rootsOf(top), FLOOR) : [...FLOOR]);
/** Is a URL (any spelling) one of the public names / URL（どの綴りでも）が公開の名のどれかか */
export const isPublicUrl = (u: string, names: readonly string[]): boolean => { const n = repoNameOfUrl(u); return !!n && names.includes(n); };
const remotes = (top: string): string[] => (git(top, "remote") || "").split("\n").filter(Boolean);

/** One step's `git … push`: the -c pairs, the -C dir and the remote argument (null: not written) / 1 段の push */
/** A step whose head is git: its -c pairs, -C dir, subcommand and the words after it / 頭が git の段: -c・-C・サブコマンドとその後の語 */
//   --git-dir and GIT_DIR move the repo a git step works on, like -C (review e29c3b55 I2); --work-tree and GIT_WORK_TREE move the tree /
//   --git-dir と GIT_DIR は、-C と同じに git の段が働く repo を変える（査読 e29c3b55 I2）。--work-tree と GIT_WORK_TREE は木を変える
export function gitStep(seg: string[]): { cs: string[]; dir: string | null; gitDir: string | null; workTree: boolean; sub: string; rest: string[] } | null {
  const i = headIdx(seg);
  if (baseName(seg[i]) !== "git") return null;
  const cs: string[] = [];
  let dir: string | null = null;
  let gitDir: string | null = null;
  let workTree = false;
  for (const w of seg.slice(0, i)) {
    const m = /^(GIT_DIR|GIT_WORK_TREE)=([\s\S]*)$/u.exec(w);
    if (m?.[1] === "GIT_DIR") gitDir = m[2];
    else if (m) workTree = true;
  }
  let j = i + 1;
  for (; j < seg.length && seg[j].startsWith("-"); j++) {
    if (seg[j] === "-C") dir = seg[++j] ?? null;
    else if (seg[j] === "-c") cs.push(seg[++j] ?? "");
    else if (seg[j] === "--git-dir") gitDir = seg[++j] ?? "";
    else if (seg[j].startsWith("--git-dir=")) gitDir = seg[j].slice(10);
    else if (seg[j] === "--work-tree") { workTree = true; j++; }
    else if (seg[j].startsWith("--work-tree=")) workTree = true;
    else if (seg[j] === "--namespace") j++;
  }
  return { cs, dir, gitDir, workTree, sub: seg[j] ?? "", rest: seg.slice(j + 1) };
}

export function gitPush(seg: string[]): { cs: string[]; dir: string | null; gitDir: string | null; workTree: boolean; remote: string | null } | null {
  const g = gitStep(seg);
  if (!g || g.sub !== "push") return null;
  const { cs, dir, gitDir, workTree } = g;
  let remote: string | null = null;
  const rest = g.rest;
  for (let k = 0; k < rest.length; k++) {
    const a = rest[k];
    if (a === "--") { remote ??= rest[k + 1] ?? null; break; }
    if (a.startsWith("--repo=")) { remote = a.slice(7); continue; }
    if (a === "--repo") { remote = rest[++k] ?? null; continue; }
    if (["-o", "--push-option", "--receive-pack", "--exec"].includes(a)) { k++; continue; }
    if (a.startsWith("-")) continue;
    remote ??= a;
    break;
  }
  return { cs, dir, gitDir, workTree, remote };
}

/** The remote a push with no remote written uses / remote を書かない push の行き先 */
function defaultRemote(top: string, cs: string[]): string {
  const b = gitc(top, cs, "symbolic-ref", "--short", "-q", "HEAD") || "";
  const keys = b ? [`branch.${b}.pushRemote`, "remote.pushDefault", `branch.${b}.remote`] : ["remote.pushDefault"];
  for (const k of keys) { const v = gitc(top, cs, "config", "--get", k); if (v) return v; }
  return "origin";
}

/** Every URL a push may send to, all read (closed): the word as written, git's expansion of it (insteadOf, also for a word that is
 *  not a remote; the command's -c included), and a remote's push URLs (pushurl, else url) /
 *  push が送るかもしれない URL を全部（閉じる向き）: 書いたままの語・git の展開（insteadOf。remote でない語にも。命令の -c 込み）・remote の push の URL */
export function pushUrls(top: string, cs: string[], remote: string | null): string[] {
  const name = remote ?? defaultRemote(top, cs);
  const urls = [name, gitc(top, cs, "ls-remote", "--get-url", name) || ""];
  const got = gitc(top, cs, "remote", "get-url", "--push", "--all", name);
  if (got) urls.push(...got.split("\n"));
  //   pushInsteadOf, read like url and pushurl from git's config and the command's -c (review 89872653 H2): git rewrites only the URL it
  //   sends to, so ls-remote and remote get-url do not show it. Every rule whose prefix starts any URL read so far adds its rewrite /
  //   pushInsteadOf も url・pushurl と同じに git の設定と命令の -c から読む（査読 89872653 H2）。git は送る URL だけを書き換えるので、ls-remote も
  //   remote get-url も見せない。ここまでの URL のどれかの頭に合う規則は、書き換えた先も足す
  const rules = (gitc(top, cs, "config", "--get-regexp", "^url\\..*\\.pushinsteadof$") || "").split("\n")
    .map((l) => /^url\.([\s\S]+)\.pushinsteadof (.+)$/iu.exec(l)).filter((m): m is RegExpExecArray => m !== null);
  for (const u of [...urls]) for (const [, base, pre] of rules) if (u.startsWith(pre)) urls.push(base + u.slice(pre.length));
  return urls.filter(Boolean);
}

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
//   The readable shapes are an allow list (review 89872653 H1): a step's head is read past only these prefixes — assignments, `env`
//   followed by assignments only, `command`, `exec`, `nohup`, `time` and `timeout <duration>`. Anything else in front (sudo and its flags,
//   nice, xargs, env -i, do, a loop) makes the head that word, so the git / gh / shell behind it is not read, and a send there counts as
//   unread / 読める形は許す一覧（査読 89872653 H1）: 段の頭は、代入・代入だけが続く env・command・exec・nohup・time・`timeout <秒>` だけを飛ばして読む。
//   それ以外（sudo とその旗・nice・xargs・env -i・do・ループ）が前に在れば、その語が頭になり、後ろの git・gh・シェルは読まない（送りは読めない数に入る）
const PREFIX = new Set(["command", "exec", "nohup", "time"]);
const ASSIGN = /^[A-Za-z_]\w*=/u;
export function headIdx(seg: string[]): number {
  let h = 0;
  for (;;) {
    if (h < seg.length && (ASSIGN.test(seg[h]) || PREFIX.has(seg[h]))) h++;
    else if (seg[h] === "env" && (h + 1 >= seg.length || !seg[h + 1].startsWith("-"))) h++;
    else if (seg[h] === "timeout" && /^\d+(?:\.\d+)?[smhd]?$/u.test(seg[h + 1] ?? "")) h += 2;
    else return h;
  }
}
const baseName = (w: string | undefined): string => (w?.split("/").pop() || "").toLowerCase();

/** The steps of a command with `bash -c` / `sh -c` / `zsh -c` / `eval` unwrapped (nested too): the wrapper step and then the steps
 *  inside, each inner step led by the wrapper's own assignments (`GH_REPO=… bash -c '…'`, review H3). The shell is read only at the
 *  step's head; its flags may take a value (-o, +o, -O, +O). Subshells are split too. null when any level cannot be read /
 *  命令の段。包み（bash -c など・eval）の中身もほどいて並べる（入れ子も）。中の段の頭には包みの段の代入を引き継ぐ（査読 H3）。シェルは段の頭だけで読み、
 *  値を取る旗（-o・+o・-O・+O）も飛ばす。サブシェルの中も割る。どこかが読めなければ null */
export function flatSteps(cmd: string, depth = 0): string[][] | null {
  if (depth > 5) return null;
  const segs = segments(cmd, { newline: true, nested: true });
  if (segs === null) return null;
  const out: string[][] = [];
  for (const seg of segs) {
    out.push(seg);
    const h = headIdx(seg);
    const head = baseName(seg[h]);
    let inner: string | null = null;
    if (SHELLS.has(head)) {
      for (let k = h + 1; k < seg.length && /^[-+]/u.test(seg[k]); k++) {
        if (/^[-+][oO]$/u.test(seg[k])) { k++; continue; }
        if (/^-[A-Za-z]*c[A-Za-z]*$/u.test(seg[k])) { inner = seg[k + 1] ?? null; break; }
      }
    } else if (head === "eval") inner = seg.slice(h + 1).join(" ");
    if (inner === null) continue;
    const sub = flatSteps(inner, depth + 1);
    if (sub === null) return null;
    const lead = seg.slice(0, h).filter((w) => ASSIGN.test(w));
    out.push(...sub.map((s) => [...lead, ...s]));
  }
  return out;
}

//   Sends written anywhere in the command, quotes included, counted wider than they are read: `git` then `push` or `send-pack` later in
//   the same piece (subtree push and a `-c alias.x=push` count too). More of these than readable sends → unreadable (H1) /
//   命令のどこかに書いた送り（引用の中も）。読むより広く数える: git の後の同じ切れの中に push か send-pack（subtree の送りも、-c alias.x=push も数える）。
//   読めた送りより多ければ読めない（H1）
const SEND_RAW = /(?<![\w.-])git(?![\w.-])[^;&|\n]*?(?<![\w-])(?:push|send-pack)(?![\w-])/gu;
//   A flag may stand before the subcommand: `gh -R o/r pr create` (2026-12-24: uncounted, so a loop hid it) /
//   サブコマンドの前に旗が立つ形も数える: `gh -R o/r pr create`（2026-12-24: 数えず、輪の中で見落とした）
const GH_RAW = /(?<![\w.-])gh(?![\w.-])\s+(?:[A-Za-z]|-R|--repo(?![\w-]))/gu;
//   gh calls that only read and send no text. When every gh word of a command is one of these, not reading them (a loop, $( ), a second
//   cd) loses nothing, so they are not counted. One gh word outside the list → counted as before /
//   読むだけで文を送らない gh。命令の gh の語が全部これなら、段で読めなくても（輪・$( )・2 つ目の cd）見落とす物が無いので数えない。
//   一覧の外の gh の語が 1 つでも在れば、前と同じに数える
const GH_READ = /(?<![\w.-])gh\s+(?:(?:-R|--repo)[=\s]\s*(?:[\w./-]+|"[\w./${}-]+")\s+)?(?:pr\s+(?:list|view|checks)|run\s+(?:view|list|watch)|repo\s+(?:view|list))(?=[\s;&|)"'`]|$)/gu;
//   gh right after an escape (`\ngh`, `\tgh`): printf, echo -e or $'…' makes it a word of its own, so it is not "only reads" (review, 2026-12-23) /
//   逃がし字のすぐ後の gh（`\ngh`・`\tgh`）。printf・echo -e・$'…' が 1 つの語に開くので、読むだけとは言わない（査読、2026-12-23）
const GH_ESCAPED = /\\\w+gh(?![\w-])/u;
//   `gh api` that only reads, written whole (2026-12-27, the owner's choice): gh where a command starts, one path under repos/, and flags
//   that only shape the answer; then the call ends. Any other word (a method, a field, an input, a header) leaves it counted. A variable
//   in the path is read inside double quotes, or bare when it is a loop's plain word: a shell may split a bare one into more words /
//   読むだけの `gh api` を丸ごと書いた形（2026-12-27、オーナーの決め）。命令の頭の gh・repos/ の道 1 つ・答えの形だけを決める旗で、そこで呼び出しが
//   終わる。ほかの語（方法・欄・入力・見出し）が在れば数える。道の変数は、二重引用の中か、輪の素の語のときの裸だけを読む（殻は裸の変数を 2 語以上に割りうる）
//   `(?!\w)`: a name is read one way only, or many variables make the match very slow / 名の読み方を 1 通りにする。無いと変数が多い道で急に遅くなる
const API_VAR = "\\$\\w+(?!\\w)|\\$\\{\\w+\\}", API_HOLE = "\\{(?:owner|repo|branch)\\}";
const API_WHERE = `(?:"/?repos/(?:[\\w./?=&%:@+,~-]|${API_HOLE}|${API_VAR})+"|'/?repos/[^'\\n]+'|/?repos/(?:[\\w./?=%:@+,~-]|${API_HOLE}|${API_VAR})+)`;
const API_FLAG = `(?:--paginate|--slurp|--silent|(?:--jq|-q)[ \\t=]+(?:'[^']*'|"(?:[^"\\\\\`$]|\\\\[^\\n])*"|\\.[\\w.]*))`;
const API_TO = "(?:[ \\t]*(?:[12]|&)?>>?(?:&[12]|[ \\t]*(?:[\\w./~$-]+(?![\\w./~$-])|\"[\\w./~$-]+\")))*";
const GH_API_READ = new RegExp(`(?<=(?:^|[;&|(\\n\`]|(?<![\\w-])(?:do|then|else))[ \\t]*)gh[ \\t]+api(?:[ \\t]+${API_FLAG})*[ \\t]+(${API_WHERE})(?:[ \\t]+${API_FLAG})*${API_TO}[ \\t]*(?=$|&(?!>)|[;|)\\n\`])`, "gu");
//   Tools that may add words to a call, or run text, and a call kept in an array (`a=(gh api …)`), anywhere in the command: then no `gh api` is read as only reading /
//   呼び出しに語を足すか、文を走らせうる道具と、配列に入れた呼び出し（`a=(gh api …)`）。命令のどこかに在れば、`gh api` を読むだけとは言わない
const ADDS_WORDS = /(?<![\w.-])(?:xargs|parallel|eval|source|alias|(?:ba|z|da|k)?sh)(?![\w.-])|[\w\]]\+?=\(|(?<![\w-])-exec|(?:^|[;&|({\n]|(?<![\w-])(?:do|then|else))[ \t]*\.[ \t]+[^\s;&|]/u;
//   Builtins that set a name without `name=` / `名=` と書かずに名を決める組み込み
const SETS_NAMES = /(?<![\w.-])(?:read|typeset|declare|local|getopts|mapfile|readarray|select|vared|set[ \t]+-A|printf[ \t]+-v)(?=[ \t\n;"']|$)/u;
/** Is this name set only as the variable of a `for … in` over plain words / その名は、素の語を回す for の変数としてだけ決まるか */
function loopWord(cmd: string, name: string): boolean {
  const sets = [...cmd.matchAll(new RegExp(`(?<![\\w$])${name}(?=(?:\\[[^\\]\\n]*\\])?[+:]*=|[ \\t]+in[ \\t])`, "gu"))];
  return !SETS_NAMES.test(cmd) && !/(?<!\w)IFS(?!\w)/u.test(cmd) && sets.length > 0 && sets.every((m) => /(?:^|[\s;&|(])for[ \t]+$/u.test(cmd.slice(0, m.index))
    && /^\w+[ \t]+in(?:[ \t]+[\w./:@+][\w./:@+-]*)+[ \t]*(?:;|\n)/u.test(cmd.slice(m.index)));
}
export function ghOnlyReads(cmd: string): boolean {
  if (GH_ESCAPED.test(cmd)) return false;
  let left = cmd.replace(GH_READ, " ");
  if (!ADDS_WORDS.test(cmd)) left = left.replace(GH_API_READ, (all: string, where: string) =>
    /^["']/u.test(where) || [...where.matchAll(/\$\{?(\w+)/gu)].every((v) => loopWord(cmd, v[1])) ? " " : all);
  return !/(?<![\w-])gh(?![\w-])/u.test(left);
}
//   A remote or -C word is read only when it is plain (no $, backquote, braces or globs) / remote・-C の語は、素のとき（$・逆引用符・波括弧・glob が無い）だけ読む
const PLAIN = /^[A-Za-z0-9_.@:/~+%=,-]+$/u;
//   cd, pushd and popd anywhere (in quotes too) / どこかの cd・pushd・popd（引用の中も）
const CD_ANY = /(?:^|[\s;&|('"])(?:cd|pushd|popd)(?=[\s;&|)'"]|$)/gu;

/** The commits to read (review F2): from the tip, minus only what the destination's own tracking refs hold, that is the refs of the
 *  remotes whose own URL (without the command's -c) is the same public repo. None → every commit from the tip. Other remotes do not
 *  count: a commit on the private remote goes out for the first time /
 *  読む commit（査読 F2）: 先端から、送る先の追跡 ref に在るものだけを除く（-c を除いた自分の URL が同じ公開の repo の remote の ref）。無ければ全部。
 *  ほかの remote は数えない（非公開の remote に在る commit も、公開へは初めて出る） */
export function revsFor(top: string, repo: string, tip: string): string[] {
  const names = remotes(top)
    .filter((n) => (git(top, "remote", "get-url", "--all", n) || "").split("\n").some((u) => repoNameOfUrl(u) === repo))
    .filter((n) => !!git(top, "for-each-ref", "--count=1", `refs/remotes/${n}/`));
  return names.length ? [tip, "--not", ...names.map((n) => `--remotes=${n}`)] : [tip];
}

const API_PATH = /^\/?repos\//u;
const pathRepo = (p: string): string => p.replace(API_PATH, "").split("/").slice(0, 2).join("/");
/** `api` behind a flag, with a path or graphql in the call / 旗の後ろに api が在り、道か graphql を名指す */
const apiLater = (words: string[]): boolean => !!words[0]?.startsWith("-") && words.includes("api") && words.some((a) => a === "graphql" || API_PATH.test(a));
/** One step's gh call: the repo it names (-R in every spelling, the api path, GH_REPO) or that gh's default repo decides, and all of
 *  its words. Any subcommand (review 29cb8ac0 G3: issue, release, pr review and merge sent words unchecked). `gh api graphql` names no
 *  repo: graphql is set / 1 段の gh の呼び出し。サブコマンドを問わない。graphql は repo を名指さない */
export function ghCall(seg: string[], env: Record<string, string>, names: readonly string[] = FLOOR): { verb: string; creates: boolean; repo: string | null; byDefault: boolean; graphql: boolean; args: string[]; words: string[]; flagged: string[]; also: string[] } | null {
  const i = headIdx(seg);
  if (baseName(seg[i]) !== "gh" || i + 1 >= seg.length) return null;
  const local = { ...env };
  for (const w of seg.slice(0, i)) { const m = /^([A-Za-z_]\w*)=([\s\S]*)$/u.exec(w); if (m) local[m[1]] = m[2]; }
  const args = seg.slice(i + 1);
  let repo: string | null = null;
  const words: string[] = [];   // the words that are not the repo flag / repo の旗を除いた語
  const flagged: string[] = [];   // the repo flag's values / repo の旗の値
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (a === "-R" || a === "--repo") repo = args[++k] ?? null;
    else if (a.startsWith("--repo=")) repo = a.slice(7);
    else if (/^-R./u.test(a)) repo = a.slice(2).replace(/^=/u, "");
    else { words.push(a); continue; }
    if (repo !== null) flagged.push(repo);
  }
  const verb = words.slice(0, 2).join(" ");
  //   `gh -R o/r pr create`, `gh pr -R o/r create` and the alias `new` open a PR too (2026-12-24). The word right after `pr` decides, so a
  //   value (`gh pr edit 1 --add-label new`) does not; only when another flag stands there are the later words read, values too /
  //   旗が先の形と、別名の new も PR を作る。pr のすぐ後の語で決め、値の new は数えない。そこにほかの旗が立つときだけ、後ろの語も値も見る
  const makes = (w: string | undefined): boolean => w === "create" || w === "new";
  const pr = words[0]?.startsWith("-") ? words.indexOf("pr") : words[0] === "pr" ? 0 : -1;
  const creates = pr >= 0 && (makes(words[pr + 1]) || (!!words[pr + 1]?.startsWith("-") && words.slice(pr + 2).some(makes)));
  //   A flag may stand before `api` too, and `api` may as well be that flag's value (`gh -t api pr create`). Which it is cannot be told here,
  //   so the path (or graphql: every public name) is one more destination, and never takes the place of the first (review of 41a486ad) /
  //   api の前にも旗は立つ。api がその旗の値のこともあり、ここでは見分けられない。道（graphql なら公開の名を全部）は送り先に足すだけで、置き換えない
  const also = !apiLater(words) ? [] : args.includes("graphql") ? [...names] : args.filter((a) => API_PATH.test(a)).map(pathRepo);
  const no = { verb, creates, byDefault: false, graphql: false, args, words, flagged, also };
  if (words[0] === "api") {
    if (args.includes("graphql")) return { ...no, repo, graphql: true };
    const path = args.find((a) => API_PATH.test(a));
    if (path) repo = pathRepo(path);
    else if (!repo) return { ...no, repo: publicIn(names).exec(args.join(" "))?.[0] ?? null };
  }
  if (repo !== null && !repo.includes("{")) return { ...no, repo };
  if (local.GH_REPO) return { ...no, repo: local.GH_REPO };
  return { ...no, repo: null, byDefault: true };
}

//   gh calls that send no text to the repo (closed: these alone, with nothing before them) / repo へ文を出さない gh（閉じる向き: これだけ。前に何も無い形）
const GH_LOOKS: Record<string, string[]> = { pr: ["list", "view", "checks"], run: ["view", "list", "watch"], repo: ["view", "list"] };
//   The one-letter switches that may stand in front of `-F` in one word (`-dF b.md`) / 1 語の中で `-F` の前に立てる 1 字の切り替え
const SWITCHES: Record<string, string> = { review: "acr", merge: "dmrs", release: "dp" };
/** The files a gh call takes its text from, "-" for standard input. `-F` names a file in every call but `gh api` and `gh workflow`, where
 *  it is a field, and a file only after `=@` (`-f` sends its value as written). A word that is the value of a text flag is not a flag /
 *  gh が文を取る file。標準入力は "-"。`-F` は file を指す。`gh api`・`gh workflow` だけは欄で、`=@` の後ろだけが file（`-f` は字のまま送る）。
 *  文の旗の値になっている語は、旗と読まない。旗の後ろに api が在る形は、`名=値` なら欄、ほかは file と読む */
export function ghFiles(words: string[]): string[] {
  const out: string[] = [], field = words[0] === "api" || words[0] === "workflow", prose = ["pr", "issue", "release"].includes(words[0]);
  const either = apiLater(words), verb = [words[0], ...(words[1]?.startsWith("-") ? words : words.slice(1, 2))].find((w) => Object.hasOwn(SWITCHES, w ?? ""));
  const joined = new RegExp(`^-[${field ? "i" : verb ? SWITCHES[verb] : "defw"}]*F(?:=?([\\s\\S]+))?$`, "u");
  for (let k = 0; k < words.length; k++) {
    const a = words[k], long = /^(--body-file|--notes-file|--input|--field)(?:=([\s\S]*))?$/u.exec(a), short = joined.exec(a);
    if (prose && /^(?:--body|--title|--notes|--subject|-[btn])$/u.test(a)) { k++; continue; }
    if (!long && !short) continue;
    const v = (long ? long[2] : short![1]) ?? words[++k] ?? "";
    const f = (field || (either && /^[^=\s]+=/u.test(v))) && long?.[1] !== "--input" ? /^[^=\s]+=@([\s\S]+)$/u.exec(v)?.[1] : v;
    if (f !== undefined) out.push(f);
  }
  return out;
}
//   The endpoint of a call that reads one repo, and the flags such a call may hold (closed: a field, --input, a header or another method is not
//   here) / 1 つの repo を読む呼び出しの道と、そこに付いてよい旗（閉じる向き: 欄・--input・見出し・ほかの方法は入れない）
const API_ENDPOINT = /^\/?repos\/[\w.-]+\/[\w.-]+(?:[/?][\w./?=&%:@+~-]*)?$/u;
const API_ALONE = new Set(["--paginate", "--slurp", "--include", "-i", "--silent", "--method=GET", "-XGET"]);
const API_VALUE = new Set(["--jq", "-q", "--template", "-t", "--cache"]);
/** Where the endpoint stands in the words of a `gh api` that only reads (GET, no field, no input), or -1. The word `api` comes first; any
 *  word not known here makes it -1. So does a word starting with `-` where a value or a redirect's target stands: the shell takes redirects
 *  out, so the value may be another word (`-q 2>o -q -ftitle=t` sends). Every word starting with `-` is then a flag listed above /
 *  読むだけの `gh api`（GET で、欄も入力も無い）の道が何語目か。違えば -1。`api` が先頭で、知らない語が 1 つでも在れば -1。値か転送の先の所に `-` で始まる語が
 *  在るときも -1。シェルは転送を抜くので、本当の値は別の語のことがある（`-q 2>o -q -ftitle=t` は送る）。だから `-` で始まる語は、必ず上に並べた旗だけになる */
export function apiReadAt(words: string[]): number {
  if (words[0] !== "api") return -1;
  let at = -1;
  for (let k = 1; k < words.length; k++) {
    const a = words[k], redir = /^(?:\d+|&)?>[>|&]?([\s\S]*)$/u.exec(a);
    if (redir) { if (!redir[1] && words[++k]?.startsWith("-")) return -1; continue; }
    if (/^\d+$/u.test(a) && words[k + 1]?.startsWith(">")) continue;   // `2>` comes as two words / `2>` は 2 語に分かれて届く
    if (API_ALONE.has(a) || /^--(?:jq|template|cache)=/u.test(a)) continue;
    if (API_VALUE.has(a)) { if (words[++k]?.startsWith("-")) return -1; continue; }
    if ((a === "-X" || a === "--method") && words[k + 1] === "GET") { k++; continue; }
    if (at >= 0 || !API_ENDPOINT.test(a)) return -1;
    at = k;
  }
  return at;
}
/** Whether the shell opens nothing anywhere in a command, so that the words read here are the words that run. A brace, a `$` or a glob can
 *  turn one word into many (`-q {.,-f,title=t}` sends), and the words no longer show the quotes. The whole command is judged, not the
 *  `gh api` steps: finding those a second time was fooled four times (the reviews of d55b37fc to bfd726e3). Any of these: false.
 *  A `$` or a backquote outside single quotes; `<<` anywhere; outside quotes, a character not listed here (`#`, a parenthesis, a brace, a
 *  backslash, a glob, a space other than blank, tab, newline), or a `?` outside a path's query; a shell or eval that runs a string /
 *  命令のどこでも、シェルが何も開かないか（ここで読んだ語が、走る語そのものか）。波括弧・`$`・glob は 1 語を何語にも変え（`-q {.,-f,title=t}` は送る）、
 *  語になった後では引用が見えない。`gh api` の段だけでなく命令の全体で判じる（段を探し直す形は 4 度すり抜けた。査読 d55b37fc〜bfd726e3）。
 *  次のどれかが在れば false: 一重引用の外の `$` か逆引用符。どこかの `<<`。引用の外の、並びに無い字（`#`・括弧・波括弧・逆斜線・glob・空白とタブと改行の
 *  ほかの空白）か、道の問い合わせでない `?`。文を走らせるシェルか eval の段 */
export function opensNothing(cmd: string, steps: string[][]): boolean {
  if (cmd.includes("<<")) return false;
  if (steps.some((s) => { const h = baseName(s[headIdx(s)]); return SHELLS.has(h) || h === "eval"; })) return false;
  const bare = cmd.replace(/\\|'[^']*'|"(?:\\[\s\S]|[^"\\])*"/gu, (q) => (q === "\\" || (q[0] === '"' && /[$`]/u.test(q)) ? "#" : "_"));
  return /^[\w \t\n.\/:=@,%+~;&|<>-]*$/u.test(bare.replace(/([ \t])\/?repos\/[\w.\/-]+\?/gu, "$1_"));
}
//   Steps besides the reading ones that name a file and do not write it / 読むだけの段のほかに、file の名を書いてもそれを書き換えない段
const leaves = (s: string[]): boolean => readStep(s) || s[0] === "test" || s[0] === "[" || (s[0] === "git" && s[1] === "add")
  || (s[0] === "gh" && ["pr", "issue"].includes(s[1]) && ["create", "comment", "edit", "review", "view"].includes(s[2]));
/** Another step of the command that may write the file before gh reads it: it names the file and does more than read it, or sends its output
 *  there. What the gate reads now is then not what gh will send. Steps after gh do not count: where the text order is not the running order
 *  (a loop, a function), a gh call is stopped as unreadable before this / gh が読む前に、同じ命令の別の段がその file を書きうるか: 名を書いていて、読むだけの段でないか、出力の先にしている。
 *  そのとき、門がいま読む中身は gh が出す中身ではない。gh の後ろの段は数えない。書いた順に走るとは限らない形（輪・関数）の gh は、この前に読めない形として止まる */
export function writtenHere(steps: string[][], self: string[], file: string): boolean {
  const base = file.split("/").at(-1)!.toLowerCase(), has = (w: string) => w.toLowerCase().includes(base);   // one file on macOS / macOS では同じ file
  const at = steps.indexOf(self);
  return steps.some((s, i) => s !== self && (at < 0 || i < at) && s.some(has)
    && (!leaves(s) || s.some((w, k) => /^(?:\d+|&)?>/u.test(w) && (has(w) || (WRITE_REDIR.test(w) && !!s[k + 1] && has(s[k + 1]))))));
}

/** gh's default repo in a clone: the remote marked gh-resolved, else upstream, github, origin, else the first / gh の既定の repo */
function ghDefaultRepo(top: string): string | null {
  const names = remotes(top);
  const pick = names.find((n) => !!git(top, "config", "--get", `remote.${n}.gh-resolved`))
    ?? ["upstream", "github", "origin"].find((n) => names.includes(n)) ?? names[0];
  return pick ? repoNameOfUrl(git(top, "remote", "get-url", pick) || "") : null;
}

//   A public name in words or config: a public name, or a public name's owner/ with nothing more of a name (a URL rule's base) /
//   語や設定の中の公開の名前: 公開の名か、公開の名の owner/ の後に名前の続きが無いもの（URL の書き換えの規則の頭）
export function touchIn(names: readonly string[]): RegExp {
  const owners = [...new Set(names.map((n) => n.split("/")[0] + "/"))];
  return new RegExp(`(?:${[...names, ...owners].map(escapeRe).join("|")})(?![A-Za-z0-9_-])`, "iu");
}
const CD_TGT = /(?:^|[\s;&|('"])(?:cd|pushd)\s+([^\s;&|)'"]+)/gu;
const DIR_WORD = /(?:--git-dir[=\s]+|GIT_DIR=)([^\s;&|)'"]+)/gu;

/** Does a clone (any dir in it, its .git too) have a remote that reaches a public repo, or a public name in its own config /
 *  clone（中のどの dir でも、.git でも）に公開へ届く remote か、自分の設定の中の公開の名前が在るか */
function clonePublic(dir: string, names0: readonly string[]): boolean {
  //   The clone's own config may name more public repos than the cwd's / clone 自身の設定は、cwd のものより多くの公開の名を持ちうる
  const names = [...new Set([...names0, ...namesOf((git(dir, "rev-parse", "--show-toplevel") || "").trim())])];
  if (remotes(dir).some((n) => pushUrls(dir, [], n).some((u) => isPublicUrl(u, names)))) return true;
  return touchIn(names).test(gitc(dir, [], "config", "--list", "--local") || "");
}

/** Does the command touch a public repo (review e29c3b55 I1): a public name or a URL rewrite rule in it, a public GH_REPO, or a clone it
 *  names (cwd, -C, --git-dir, GIT_DIR, every cd and pushd) that is public by clonePublic. A clone word that is not plain counts /
 *  命令が公開の repo に触れるか（査読 e29c3b55 I1）: 命令の中の公開の名前か URL の書き換えの規則・公開の GH_REPO・命令が名指す clone（cwd・-C・
 *  --git-dir・GIT_DIR・cd と pushd の全部）のどれかが公開。素でない clone の語は触れるとみなす */
export function touchesPublic(cmd: string, cwd: unknown, steps: string[][], ghEnv: string, names: readonly string[] = FLOOR): boolean {
  if (touchIn(names).test(cmd) || /insteadof/iu.test(cmd) || isPublicUrl(ghEnv, names)) return true;
  const words: string[] = [];
  for (const seg of steps) { const g = gitStep(seg); if (g?.dir != null) words.push(g.dir); if (g?.gitDir != null) words.push(g.gitDir); }
  for (const re of [CD_TGT, DIR_WORD]) for (const m of cmd.matchAll(re)) words.push(m[1]);
  const dirs = new Set<string>([String(cwd)]);
  for (const w of words) {
    if (!PLAIN.test(w)) return true;
    dirs.add(w.startsWith("/") ? w : pyJoin(cwd, pyExpanduser(w)));
  }
  for (const d of dirs) if (pyIsdir(d) && clonePublic(d, names)) return true;
  return false;
}

// ---- One check for the gate and the pre-push hook (2026-12-16) / 門と pre-push フックの点検を 1 つに（2026-12-16） ----
//   Both call publish-config's checkTarget with the row targetOf finds (vicara/oss/publish-config.mts) / 門もフックも、targetOf が見つけた行で
//   publish-config の checkTarget を呼ぶ

//   The mark the installer writes into the hook, and the installer / 入れる台本がフックに書く印と、入れる台本
export const HOOK_MARK = "vicara publish-guard pre-push";
export const INSTALLER = join(VICARA, "vicara", "oss", "install-pre-push.sh");
export const installCommand = (top: string): string => `sh ${INSTALLER} ${top}`;

/** Is vicara's pre-push hook in this clone's own hooks folder (core.hooksPath unset, the file executable and marked) /
 *  この clone の hooks の folder に vicara の pre-push フックが在るか（core.hooksPath が無く、file が実行でき、印が在る） */
export function hookInstalled(top: string): boolean {
  if (git(top, "config", "--get", "core.hooksPath")) return false;
  const common = (git(top, "rev-parse", "--path-format=absolute", "--git-common-dir") || "").trim();
  if (!common) return false;
  const f = join(common, "hooks", "pre-push");
  try {
    return (statSync(f).mode & 0o111) !== 0 && readFileSync(f, "utf-8").includes(HOOK_MARK);
  } catch { return false; }
}

//   Config that decides whether the hook runs or where a send goes / フックが走るか・送り先を決める設定
const SKIP_KEY = /^(?:core\.hookspath|remote\..+\.pushurl|url\..+|include\..+|includeif\..+)(?:=|$)/iu;
//   --no-verify and the prefixes git accepts for it, and -n (with other short flags too) / --no-verify と git が受ける略し方、-n（ほかの短い旗と並べても）
const NO_VERIFY = /^--no-v(?:e(?:r(?:i(?:fy?)?)?)?)?$|^-[A-Za-z]*n[A-Za-z]*$/u;
const CONFIG_ENV = /(?:^|[^\w])(GIT_CONFIG(?:_\w*)?)=/u;

/** What in a command with a send skips the pre-push hook or rewrites where it sends, or null / 送りを含む命令のうち、フックを飛ばすか送り先を書き換える物 */
export function hookSkip(cmd: string, steps: string[][], sends: boolean, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!sends) return null;
  for (const seg of steps) {
    const g = gitStep(seg);
    if (!g || g.sub !== "push") continue;
    const c = g.cs.find((x) => SKIP_KEY.test(x));
    if (c !== undefined) return `-c ${c.split("=")[0]}`;
    for (const a of g.rest) { if (a === "--") break; if (NO_VERIFY.test(a)) return a; }
  }
  const m = CONFIG_ENV.exec(cmd);
  if (m) return m[1];
  for (const k of ["GIT_CONFIG_COUNT", "GIT_CONFIG_PARAMETERS"]) if (env[k]) return k;
  return null;
}

//   The keys that decide where a send goes, whether the hook runs, or which config is read (review ade3f2e8 K1) /
//   送りの行き先・フックが走るか・読む設定を決める鍵（査読 ade3f2e8 K1）
const SETUP_KEY = /^(?:remote\.|url\.|core\.hookspath|include\.|includeif\.|branch\..+\.(?:remote|pushremote)$)/iu;
const REMOTE_EDIT = new Set(["set-url", "add", "rename", "remove", "rm"]);
//   A write, removal or move in the hooks folder, or the installer, named in the command text (closed: any mention) /
//   hooks の folder への書き込み・消し・移しと、入れる台本（閉じる向き: 名前が出れば）
const HOOKS_TOUCH = /\.git\/hooks|hooks\/pre-push|install-pre-push|--git-path\s+['"]?hooks/iu;

/** A step in a command with a send that changes where it goes, the hook, or the config read before it, or null (review ade3f2e8 K1:
 *  `remote set-url --push`, `config …pushurl`, `config core.hooksPath`, removing .git/hooks/pre-push, in an earlier step, passed) /
 *  送りを含む命令の中で、行き先・フック・読む設定を変える段。無ければ null（査読 ade3f2e8 K1: 前の段の `remote set-url --push`・`config …pushurl`・
 *  `config core.hooksPath`・.git/hooks/pre-push の消しが通った） */
export function setupInSend(cmd: string, steps: string[][], sends: boolean): string | null {
  if (!sends) return null;
  for (const seg of steps) {
    const g = gitStep(seg);
    if (!g) continue;
    if (g.sub === "remote" && REMOTE_EDIT.has(g.rest.find((a) => !a.startsWith("-")) ?? "")) return `remote ${g.rest.find((a) => !a.startsWith("-"))}`;
    if (g.sub === "config") { const k = g.rest.find((a) => SETUP_KEY.test(a)); if (k) return `config ${k.split("=")[0]}`; }
  }
  const h = HOOKS_TOUCH.exec(cmd);
  if (h) return h[0];
  const w = gitDirWrite(cmd, steps);
  if (w) return w;
  const e = LIST_ENV.exec(cmd);
  return e ? e[0] : null;
}

//   A word that names the git dir (review 88e553fd L1): a path part ending in .git (.git, x/.git/config, a bare dest.git), the git dir
//   asked of git, or GIT_DIR. A URL is not a path here / git の dir を名指す語（査読 88e553fd L1）: .git で終わる道の部分（.git・x/.git/config・
//   bare の dest.git）、git に聞いた git の dir、GIT_DIR。URL は道とみなさない
const GIT_PATH = /(?:^|[/\s'"=])[^/\s'"=]*\.git(?=$|[/\s'"])|--git-(?:dir|common-dir|path)|\bGIT_DIR\b/u;
const URL_WORD = /^[A-Za-z][\w+.-]*:\/\/|^[\w.-]+@[\w.-]+:/u;
//   Steps that only read (closed: a list of what is allowed) / 読むだけの段（閉じる向き: 許す形の一覧）
const READ_HEADS = new Set(["cat", "less", "more", "head", "tail", "grep", "egrep", "fgrep", "rg", "ls", "wc", "stat", "file", "diff", "cmp",
  "test", "[", "echo", "printf", "readlink", "realpath", "basename", "dirname", "du", "true", "find", "git"]);
const READ_GIT = new Set(["push", "log", "status", "show", "diff", "rev-parse", "ls-files", "ls-tree", "cat-file", "for-each-ref", "rev-list",
  "describe", "blame", "grep", "shortlog"]);
//   find's actions that write, remove or run / find の、書く・消す・走らせる動き
const FIND_ACT = /^-(?:delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/u;
const WRITE_REDIR = /^(?:\d+|&)?>>?\|?$/u;

/** A step in a command with a send that writes, removes, moves or changes the mode of something under the git dir, or null (review
 *  88e553fd L1: `printf >> .git/config`, `sed -i … .git/config`, `chmod -R a-x .git`, `find .git -name pre-push -delete` passed).
 *  Every step naming the git dir is stopped except the read-only ones; a write redirection into the git dir is stopped on any step /
 *  送りを含む命令の中で、git の dir の下を書く・消す・移す・属性を変える段。無ければ null（査読 88e553fd L1: `printf >> .git/config`・
 *  `sed -i … .git/config`・`chmod -R a-x .git`・`find .git -name pre-push -delete` が通った）。git の dir を名指す段は、読むだけの段を除き全部止める。
 *  git の dir へ書く向きの付け替えは、どの段でも止める */
export function gitDirWrite(_cmd: string, steps: string[][]): string | null {
  const names = (w: string | undefined): boolean => w !== undefined && !URL_WORD.test(w) && GIT_PATH.test(w);
  for (const seg of steps) {
    //   `export GIT_DIR=…` and bare assignments are read by the gate as where the send works (I2) / export と素の代入は、門が送りの場所として読む（I2）
    if (seg.length && seg.every((w) => w === "export" || ASSIGN.test(w))) continue;
    for (let k = 0; k + 1 < seg.length; k++) if (WRITE_REDIR.test(seg[k]) && names(seg[k + 1])) return `${seg[k]} ${seg[k + 1]}`;
    const h = headIdx(seg);
    if (h >= seg.length || !seg.slice(h).some((w) => names(w))) continue;
    const head = baseName(seg[h]);
    const g = head === "git" ? gitStep(seg) : null;
    const reads = READ_HEADS.has(head)
      && (head !== "git" || (!!g && READ_GIT.has(g.sub)))
      && (head !== "find" || !seg.some((w) => FIND_ACT.test(w)));
    if (!reads) return seg.slice(h).find((w) => names(w)) ?? seg[h];
  }
  return null;
}

//   The steps allowed beside a send (review 65a318ca M1, M2: listing the shapes that change things never closes; a variable or a glob
//   for the git dir, or rewriting the word list, passed). Closed: a list of what is allowed /
//   送りと一緒に置ける段（査読 65a318ca M1・M2: 変える形を数え上げても閉じない。git の dir を変数・glob で書く形、一覧の file の書き換えが通った）。
//   閉じる向き: 許す形の一覧
const ALONE_GIT = new Set(["status", "log", "diff", "show", "rev-parse", "fetch", "add", "commit"]);
const ALONE_READ = new Set(["cat", "grep", "ls", "echo", "pwd", "tail", "head"]);
//   The options each git step may carry (review N1: `log --output=.git/config` wrote, `fetch --upload-pack` ran a program). Any other
//   option stops it; a top-level option before the subcommand stops it too / git の段ごとに許すオプション（査読 N1: `log --output=.git/config` が書き、
//   `fetch --upload-pack` がプログラムを走らせた）。ほかのオプションは止める。サブコマンドの前のオプションも止める
const LOG_OPTS = /^(?:-\d+|-n\d*|-p|-s|--oneline|--stat|--shortstat|--numstat|--name-only|--name-status|--graph|--decorate|--no-decorate|--cached|--staged|--no-color|--color|--no-patch|--reverse|--first-parent|--merges|--no-merges|--max-count=\d+|--format=.*|--pretty=.*|--since=.*|--until=.*|--author=.*|--grep=.*)$/u;
const GIT_OPTS: Record<string, RegExp> = {
  status: /^(?:-[sbu]+|--short|--branch|--porcelain(?:=v[12])?|--untracked-files(?:=\w+)?)$/u,
  log: LOG_OPTS, show: LOG_OPTS, diff: LOG_OPTS,
  "rev-parse": /^(?:--show-toplevel|--abbrev-ref|--verify|-q|--quiet|--short(?:=\d+)?|--is-inside-work-tree|--show-prefix)$/u,
  fetch: /^(?:-q|--quiet|-p|--prune|--all|--tags|--no-tags|-v)$/u,
  add: /^(?:-A|--all|-u|--update|-v|--verbose|-N|--intent-to-add)$/u,
  commit: /^(?:-[aqsnm]+|--amend|--no-edit|--allow-empty|--quiet|--all|--signoff|--no-verify|--message=.*)$/u,
};
//   Options that take the next word as their value / 次の語を値に取るオプション
const GIT_VALUE = /^(?:-n|-[aqsn]*m)$/u;
/** Are a git step's words after the subcommand only allowed options (values and words after `--` as they are) / サブコマンドの後の語が許すオプションだけか */
function gitOptsOk(sub: string, words: string[]): boolean {
  const ok = GIT_OPTS[sub];
  if (!ok) return false;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (w === "--") return true;
    if (!w.startsWith("-")) continue;
    if (!ok.test(w)) return false;
    if (GIT_VALUE.test(w)) k++;
  }
  return true;
}
//   gh subcommands allowed beside a send / 送りと一緒に置ける gh のサブコマンド
const GH_OK: Record<string, string[]> = { pr: ["create", "view", "checks", "merge", "edit", "list"], run: ["view", "list", "watch"] };
//   A redirection, a glob, or an expansion in a word / 語の中の付け替え・glob・展開
const REDIR_WORD = /^(?:\d+|&)?(?:[<>]|>>|>&|<&|<<<?|>\||&>>?)/u;
const GLOB_CH = /[*?[\]{}]/u;
const EXPAND = /[$`]/u;

/** The first step in a command with a send that is not allowed beside it, or null: the send itself, `cd <plain path>`, a git step
 *  that reads or stages with no -c, -C, --git-dir or --work-tree, and cat, grep, ls, echo, pwd with no redirection, glob, assignment
 *  or $ (review 65a318ca) / 送りを含む命令で、送りと一緒に置けない最初の段。無ければ null: 送りそのもの・`cd <素の道>`・-c・-C・--git-dir・
 *  --work-tree の無い git の読む・積む段・付け替え・glob・代入・$ の無い cat・grep・ls・echo・pwd（査読 65a318ca） */
export function sendNotAlone(steps: string[][], sends: boolean): string | null {
  if (!sends) return null;
  for (const seg of steps) {
    if (!seg.length || gitPush(seg)) continue;
    const plainWords = seg.every((w) => !REDIR_WORD.test(w) && !EXPAND.test(w));
    if (seg[0] === "cd" && seg.length === 2 && PLAIN.test(seg[1])) continue;
    if (seg[0] === "git" && plainWords) {
      const g = gitStep(seg);
      //   No option before the subcommand (-c, -C, --git-dir, --work-tree, --config-env …): the subcommand is the second word /
      //   サブコマンドの前のオプション（-c・-C・--git-dir・--work-tree・--config-env …）は無し: サブコマンドは 2 つ目の語
      if (g && ALONE_GIT.has(g.sub) && seg[1] === g.sub && gitOptsOk(g.sub, seg.slice(2))) continue;
    }
    if (ALONE_READ.has(seg[0]) && plainWords && !seg.some((w) => GLOB_CH.test(w) || ASSIGN.test(w))) continue;
    //   A wrapper only as `bash -c '<text>'` (its inner steps flatSteps lists after it and are checked here too), and gh only for PRs and
    //   runs, both with no redirection (review N1: `bash x.sh -c`, eval and `gh alias --shell` ran things) /
    //   包みは `bash -c '<文>'` の形だけ（中の段は flatSteps が後ろに並べ、ここで同じに確かめる）。gh は PR と run だけ。どちらも付け替えが無いとき
    //   （査読 N1: `bash x.sh -c`・eval・`gh alias --shell` が走らせた）
    const wraps = SHELLS.has(seg[0]) && seg[1] === "-c" && seg.length === 3;
    const ghOk = seg[0] === "gh" && Object.hasOwn(GH_OK, seg[1]) && GH_OK[seg[1]].includes(seg[2]);
    if ((wraps || ghOk) && !seg.some((w) => REDIR_WORD.test(w))) continue;
    return seg.slice(0, 3).join(" ");
  }
  return null;
}

//   The environment that decides which word list or manifest the pre-push hook reads (review 88e553fd L2): any VICARA_ name not read
//   as $NAME, and HOME (the default list sits under it). The gate reads its own; the hook runs in the command's environment /
//   pre-push フックが読む語の一覧・名簿を決める環境変数（査読 88e553fd L2）: $NAME で読む形でない VICARA_ の名前と、HOME（既定の一覧はその下）。
//   門は自分の環境で読むが、フックは命令の環境で走る
const LIST_ENV = /(?<![\w${])VICARA_[A-Z_]*(?![\w])|(?<![\w${])HOME=/u;

//   A git commit step's head: git, then only -c/-C with one plain word each, then commit / git commit の段の頭: git、-c・-C と素の語 1 つずつだけ、commit
const COMMIT_HEAD = /(?<![\w.-])git(?:\s+-[cC]\s+[^\s;&|'"`$()<>]+)*\s+commit(?![\w-])/gu;
const MSG_FLAG = /^(?:-[a-z]*m|--message)$/u;
//   The review record tool's step (2026-12-19): node, the script by a plain path, then its free text after --inputs or --note. Only this
//   tool: a node script may in general run the text it is given, and this one only writes it into a record /
//   査読の記録の道具の段（2026-12-19）: node・素の道の台本・--inputs と --note の後ろの文。この道具だけ: node の台本は一般には受けた文を走らせうるが、
//   これは記録に書くだけ
const RECORD_HEAD = /(?<![\w./-])node\s+[^\s;&|'"`$()<>]*review-record\.ts(?![\w.-])/gu;
const RECORD_FLAG = /^--(?:inputs|note)$/u;
const RECORD_STEP = (seg: string[]): boolean => seg.length > 1 && seg[0] === "node" && /(?:^|\/)review-record\.ts$/u.test(seg[1]);

/** The command with the text of each plain commit message blanked to spaces (2026-12-19: `git commit -m "… push …"` was counted as a
 *  send because sends are counted in quotes too (H1), and the checks for a send's setup then stopped the commit). A message is blanked
 *  only when it is the whole word after -m, -am or --message (or after --message=), in single quotes, or in double quotes with no $,
 *  backquote or backslash, and the quote is followed by a space, the end or ; & |. Anything else (a word built of several pieces, a
 *  heredoc, a substitution) is kept for the gate to read. Newlines and the length stay, so every position read later is the same /
 *  素の commit の文の中身を空白にした命令（2026-12-19: 送りは引用の中も数えるので（H1）、`git commit -m "… push …"` を送りと数え、送りの設定の
 *  確かめが commit を止めた）。空白にするのは、-m・-am・--message の後ろ（--message= の後ろも）の語が丸ごと 1 つの引用のときだけ: 一重の引用か、
 *  $・逆引用符・\ の無い二重の引用で、閉じた後ろが空白・終わり・; & | のとき。ほかの形（いくつかの切れを繋いだ語・heredoc・置換）は残して門が読む。
 *  改行と長さは変えないので、後で読む位置は同じ */
export function commitTextBlanked(cmd: string): string {
  const out = cmd.split("");
  const heads = [...[...cmd.matchAll(COMMIT_HEAD)].map((m) => ({ m, flag: MSG_FLAG, eqOk: true })),
    ...[...cmd.matchAll(RECORD_HEAD)].map((m) => ({ m, flag: RECORD_FLAG, eqOk: false }))];
  for (const { m, flag, eqOk } of heads) {
    let i = (m.index ?? 0) + m[0].length;
    let prev = "";
    while (i < cmd.length) {
      while (i < cmd.length && (cmd[i] === " " || cmd[i] === "\t")) i++;
      if (i >= cmd.length || ";&|\n".includes(cmd[i])) break;
      let start = i;
      const eq = eqOk && cmd.startsWith("--message=", i);
      if (eq) start = i + "--message=".length;
      const flagged = eq || flag.test(prev);
      const q = cmd[start];
      if (flagged && (q === "'" || q === '"')) {
        const close = cmd.indexOf(q, start + 1);
        if (close < 0) break;
        const body = cmd.slice(start + 1, close);
        const after = cmd[close + 1];
        const plain = q === "'" || !/[$`\\]/u.test(body);
        if (plain && (after === undefined || " \t;&|\n".includes(after))) {
          for (let k = start + 1; k < close; k++) if (cmd[k] !== "\n") out[k] = " ";
          prev = "";
          i = close + 1;
          continue;
        }
      }
      //   Any other word: walk it whole, quotes included; an unclosed quote ends the walk / ほかの語: 引用ごと丸ごと進む。閉じない引用で止める
      let w = "";
      let open = true;
      while (i < cmd.length && !" \t;&|\n".includes(cmd[i])) {
        const c = cmd[i];
        if (c === "'" || c === '"') {
          const close = cmd.indexOf(c, i + 1);
          if (close < 0) { open = false; break; }
          w += cmd.slice(i, close + 1);
          i = close + 1;
        } else { w += c; i++; }
      }
      if (!open) break;
      prev = w;
    }
  }
  return out.join("");
}

/** The blanked command only when the gate's own reader agrees that nothing but commit messages changed, else the command as written
 *  (review eb07cbdc F1: the blanking starts wherever `git commit -m` is written, so inside another quote, a heredoc or a comment it read
 *  a closing quote as an opening one and blanked a real send). Closed: the steps and their words, read by flatSteps before and after,
 *  must be the same except words right after -m/-am/--message (or a --message= word) in a step whose git subcommand is commit /
 *  空白にした命令は、門の読み手が「commit の文のほかは変わっていない」と認めたときだけ使う。そうでなければ書いたままの命令（査読 eb07cbdc F1:
 *  空白は `git commit -m` の字の在る所から始まるので、別の引用・heredoc・注釈の中だと閉じの引用を開きと読み、本物の送りを空白にした）。閉じる向き:
 *  flatSteps で読んだ前後の段と語は、git の commit の段の -m・-am・--message の直後の語（と --message= の語）のほかは同じであること */
export function commitTextSafe(cmd: string): string {
  const b = commitTextBlanked(cmd);
  if (b === cmd) return cmd;
  const a = flatSteps(cmd), z = flatSteps(b);
  if (a === null || z === null || a.length !== z.length) return cmd;
  for (let i = 0; i < a.length; i++) {
    if (a[i].length !== z[i].length) return cmd;
    for (let j = 0; j < a[i].length; j++) {
      if (a[i][j] === z[i][j]) continue;
      const commitMsg = (a[i][j].startsWith("--message=") || (j > 0 && MSG_FLAG.test(a[i][j - 1]))) && gitStep(a[i])?.sub === "commit";
      const recordText = j > 1 && RECORD_FLAG.test(a[i][j - 1]) && RECORD_STEP(a[i]);
      //   The changed word must be a message of a commit step or the free text of the record tool, and blank after the change /
      //   変わった語は commit の段の文か記録の道具の文で、変えた後は空白だけ
      if (!commitMsg && !recordText) return cmd;
      if (/\S/u.test(z[i][j].replace(/^--message=/u, ""))) return cmd;
    }
  }
  return b;
}

//   Steps that only read (closed: a list of what is allowed). A search is data only when every step is one of these: nothing is written,
//   and nothing is given to a program that runs it / 読むだけの段（閉じる向き: 許す形の一覧）。検索がデータなのは、段が全部これのときだけ。
//   何も書かず、渡された物を走らせる道具も無い
const READS = new Set(["cat", "grep", "egrep", "fgrep", "rg", "jq", "head", "tail", "wc", "ls", "echo", "printf", "cd", "pwd", "true",
  "cut", "tr", "basename", "dirname", "do", "done"]);
const LOOK_GIT = new Set(["grep", "log", "show", "diff", "status", "ls-files", "rev-parse"]);
//   Words a step may begin with, before its command / 段の頭に立ち、後ろに命令が来る語
const LEAD_WORD = new Set(["do", "command"]);
export function readStep(seg0: string[]): boolean {
  let k = 0;
  while (k + 1 < seg0.length && LEAD_WORD.has(seg0[k])) k++;
  const [head, ...rest] = seg0.slice(k);
  //   One small letter: `for PATH in …` and zsh's `path` choose the programs / 小文字 1 字だけ。`for PATH in …` や zsh の `path` は道具の探し先を替える
  if (head === "for") return /^[a-z]$/u.test(rest[0] ?? "") && rest[1] === "in";
  if (head === "git") {
    const g = rest[0] === "-C" ? rest.slice(2) : rest;
    return LOOK_GIT.has(g[0] ?? "") && !g.some((w) => /^(?:-[A-Za-z]*O|--open|--ext|--output|--textconv)/u.test(w));
  }
  if (head === "sed") return rest[0] === "-n" && /^[\d,$p;]+$/u.test(rest[1] ?? "") && !rest.slice(1).some((w) => w.startsWith("-"));
  //   Their second name, and `-o`, are written to / 2 つ目の名と `-o` は書き先になる
  if (head === "sort" || head === "uniq") return rest.every((w) => /^(?:-[a-np-zA-Z\d,.]+|\d+)$/u.test(w));
  return READS.has(head) && !(head === "rg" && rest.some((w) => /^--(?:pre|hostname)/u.test(w)));
}
const SEARCH_HEAD = /^\s*(?:(?:do|command)\s+)*(?:grep|egrep|fgrep|rg|jq|git(?:\s+-C\s+[\w./~@+-]+)?\s+grep)\s/u;
//   A command that writes one text file and ends there: `cd` and `mkdir` with plain names, then `cat > name` or `tee name` with a quoted
//   marker / file を 1 つ書いて、そこで終わる命令。素の名の `cd`・`mkdir` の後に、区切りを引用した `cat > 名` か `tee 名`
const NAME = "(?!-)[\\w./~@+-]+";
const WRITE_ONLY = new RegExp(`^\\s*(?:(?:cd|mkdir(?:[ \\t]+-p)?)(?:[ \\t]+${NAME})+[ \\t]*(?:&&|;|\\n)\\s*)*`
  + `(?:cat[ \\t]*>>?[ \\t]*(${NAME})|tee(?:[ \\t]+-a)?[ \\t]+(${NAME}))[ \\t]*<<[ \\t]*(['"])(\\w+)\\3[ \\t]*\\n`, "u");
//   A place git or a shell runs files from / git や殻が file を走らせる場所
const RUN_PLACE = /(?:^|\/)(?:\.git|\.husky|\.?hooks|\.?githooks|\.config|\.[a-z_]*(?:rc|profile|env|config|login|logout))(?:\/|$)/u;

/** The searched words of a command whose steps are all `ok`; null when it holds anything this cannot read / 段が全部 `ok` の命令の、検索の語の所。
 *  ここで読めない物が在れば null */
function searchSpans(cmd: string, ok: (seg: string[]) => boolean): [number, number][] | null {
  if (cmd.includes("<<")) return null;
  const spans: [number, number][] = [];
  const steps = flatSteps(cmd);
  if (steps === null || !steps.every(ok)) return null;
  let step = 0;   // where the step begins / 段の始まり
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    //   Outside quotes: no escape, substitution, parenthesis or comment / 引用の外に、逃がし・置換・括弧・注釈が無い
    if ("\\`()#".includes(c) || /^\$[^\w{]|^\$\{\W/u.test(cmd.slice(i, i + 3))) return null;
    if (c === ">") {
      const to = /^>(?:[ \t]*\/dev\/null|&[12])(?=[\s;|&]|$)/u.exec(cmd.slice(i));
      if (!to) return null;
      i += to[0].length - 1;
    } else if (";&|\n".includes(c)) step = i + 1;
    else if (c === "'") {
      const j = cmd.indexOf("'", i + 1);
      if (j < 0) return null;
      if (/\s/u.test(cmd[i - 1] ?? "") && /^(?:$|[\s;&|])/u.test(cmd.slice(j + 1, j + 2)) && SEARCH_HEAD.test(cmd.slice(step, i))) spans.push([i + 1, j]);
      i = j;
    } else if (c === '"') {
      const q = /^"(?:[^"\\`$]|\\[^\n]|\$(?=\w)|\$\{\w+\})*"/u.exec(cmd.slice(i));
      if (!q) return null;
      i += q[0].length - 1;
    }
  }
  return spans;
}
//   A line that writes a note: plain steps, then `cat > name` or `tee name` with a quoted marker, and nothing after it. The name may begin
//   with a one-letter variable the command itself sets / 控えを書く行: 素の段の後に、区切りを引用した `cat > 名` か `tee 名` で終わる。名の頭には、
//   同じ命令が決めた 1 字の変数を置ける
const NOTE_LINE = new RegExp(`^((?:[^'"<]*(?:&&|;))?[ \\t]*)(?:cat[ \\t]*>>?[ \\t]*|tee(?:[ \\t]+-a)?[ \\t]+)((?:\\$[A-Z]/)?${NAME})[ \\t]*<<[ \\t]*(['"])(\\w+)\\3[ \\t]*$`, "u");
/** The bodies of notes, and the searched words, in a command that writes notes and otherwise only reads (2026-12-27, the owner's choice);
 *  null for any other command. Read line by line, so a quote left open on one line cannot hide a step on the next /
 *  控えを書き、ほかの段は読むだけの命令の、本文と検索の語の所（2026-12-27、オーナーの決め）。ほかの命令は null。1 行ずつ読むので、ある行の閉じない
 *  引用が次の行の段を隠せない */
function noteSpans(cmd: string): [number, number][] | null {
  const spans: [number, number][] = [], set = new Set<string>();
  let at = 0, end: string | null = null, from = 0, notes = 0;
  //   A place is plain, or begins with a letter this command has set to a plain place / 場所は素の道か、この命令が素の道に決めた 1 字で始まる道
  const place = (w: string): boolean => !RUN_PLACE.test(w) && !w.replace(/^\$([A-Z])(?=\/|$)/u, (all, v: string) => (set.has(v) ? "" : all)).includes("$");
  for (const line of cmd.split("\n")) {
    if (end !== null) {
      if (line === end) { spans.push([from, at]); end = null; }
    } else {
      const m = NOTE_LINE.exec(line);
      const text = m ? `${m[1]}true` : line;
      const quiet = searchSpans(text, (seg) => {
        const v = seg.length === 1 ? /^([A-Z])=([\w./~-]+)$/u.exec(seg[0]) : null;
        if (v) { if (RUN_PLACE.test(v[2]) || set.has(v[1])) return false; set.add(v[1]); return true; }
        const bare = seg.slice(seg.findIndex((w) => !LEAD_WORD.has(w)));   // `do cd x`, `command cd x`
        if (bare[0] === "cd" || bare[0] === "mkdir") return bare.slice(1).every((w) => w === "-p" || place(w));
        return readStep(seg) || seg[0] === "date" || (seg[0] === "gh" && ghOnlyReads(text));
      });
      if (quiet === null || (m && !place(m[2]))) return null;
      for (const [a, b] of quiet) spans.push([at + a, at + b]);
      if (m) { end = m[4]; from = at + line.length + 1; notes++; }
    }
    at += line.length + 1;
  }
  return end === null && notes > 0 ? spans : null;
}

/** The command as the counts below read it (2026-12-24, the owner's choice): the spelling of a send or of gh is counted anywhere in the
 *  text, so a search for the words, or a note holding them, was stopped. Three forms are blanked to spaces, each read whole, and any other
 *  command comes back as written: (1) a command that writes one text file and ends there: the body; (2) a command whose every step only
 *  reads: a word of a search (grep, rg, git grep, jq) that is one single-quoted string; (3) a command that writes
 *  notes and otherwise only reads (noteSpans). Places and newlines do not move /
 *  下の数えが読む命令（2026-12-24、オーナーの決め）。送りと gh の綴りは字の全体から数えるので、その語を探す命令や、その語を含む控えの本文で止まった。
 *  空白にする形は 3 つで、どれも命令の全体を読んで決める。ほかの命令は書いたまま返す。(1) file を 1 つ書いて、そこで終わる命令の本文。
 *  (2) 段が全部読むだけの命令の、検索（grep・rg・git grep・jq）の丸ごと 1 つの一重引用の語。(3) 控えを書き、ほかの段は読むだけの
 *  命令（noteSpans）。位置と改行は動かない */
export function dataBlanked(cmd: string): string {
  const spans: [number, number][] = [];
  const notes = noteSpans(cmd);
  const w = WRITE_ONLY.exec(cmd);
  if (notes) spans.push(...notes);
  else if (w) {
    //   The first line that is the marker closes the body; after it, nothing / 区切りの語だけの最初の行が本文を閉じる。その後ろには何も無い
    const a = w[0].length, lines = cmd.slice(a).split("\n"), n = lines.indexOf(w[4]);
    if (n < 0 || lines.slice(n + 1).some((l) => l.trim()) || w[0].split(/[\s>]+/u).some((x) => RUN_PLACE.test(x))) return cmd;
    spans.push([a, a + lines.slice(0, n).join("\n").length]);
  } else {
    const quiet = cmd.includes("'") ? searchSpans(cmd, readStep) : null;
    if (quiet === null) return cmd;
    spans.push(...quiet);
  }
  let out = cmd;
  for (const [a, b] of spans) out = out.slice(0, a) + out.slice(a, b).replace(/[^\n]/g, " ") + out.slice(b);   // code units / 符号単位
  return out;
}

export function main(d: Payload): void {
  if (d.hook_event_name !== "PreToolUse" || d.tool_name !== "Bash") return;
  const ti = d.tool_input;
  const c0 = pyGet(falsy(ti) ? {} : ti, "command");
  //   A plain commit message is not read as part of the command (2026-12-19) / 素の commit の文は命令として読まない（2026-12-19）
  const cmd = typeof c0 === "string" ? commitTextSafe(c0) : "";
  let cwd: unknown = falsy(d.cwd) ? process.cwd() : d.cwd;
  const cdm = CD.exec(unquoted(cmd));
  if (cdm) {
    let t = pyExpanduser(cdm[1].replace(/^['"]+|['"]+$/gu, ""));
    if (!t.startsWith("/")) t = pyJoin(cwd, t);
    if (pyIsdir(t)) cwd = t;
  }
  const topOf = (dir: unknown): string => (git(dir, "rev-parse", "--show-toplevel") || "").trim();
  const steps = flatSteps(cmd);
  const roots: { top: string; revs: string[]; t: PublishConfig.Target; push: boolean }[] = [];
  const addRoot = (top: string, t: PublishConfig.Target, tip: string, push = false): void => {
    const r = roots.find((x) => x.top === top && x.t.repo === t.repo);
    if (r) r.push ||= push;
    else roots.push({ top, revs: revsFor(top, t.repo, tip), t, push });
  };
  //   Floor names that cannot be checked: no reader, no row, a config that cannot be read / 確かめられない床の名: 読み手が無い・行が無い・設定が読めない
  const stops: { rule: "no_check" | "no_config" | "bad_config"; name: string; top: string }[] = [];
  const found = (f: Found, name: string, top: string): PublishConfig.Target | null => {
    if (f === null) return null;
    if (typeof f === "string") { if (!stops.some((x) => x.rule === f && x.name === repoNameOfUrl(name))) stops.push({ rule: f, name: repoNameOfUrl(name), top }); return null; }
    return f;
  };
  //   The public names seen from the cwd's clone (the floor and every readable config's) / cwd の clone から見た公開の名（床と、読めた設定の名の全部）
  const top0 = topOf(cwd);
  const names0 = namesOf(top0);
  // ---- push ----
  const { targets } = pushTargets(cmd, cwd);
  const dirOf = (d0: string | null, base: unknown = cwd): string => (d0 === null ? String(base) : d0.startsWith("/") ? d0 : pyJoin(base, pyExpanduser(d0)));
  //   GIT_DIR and GIT_WORK_TREE set by an earlier step (`export GIT_DIR=…; git …`, or a bare assignment, read closed) reach the git steps
  //   after it (I2) / 前の段で置いた GIT_DIR・GIT_WORK_TREE（export も、素の代入も閉じる向きに）は、後ろの git の段に効く（I2）
  const exported: Record<string, string> = {};
  const pushes: NonNullable<ReturnType<typeof gitPush>>[] = [];
  for (const seg of steps ?? []) {
    if (seg.length && seg.every((w) => w === "export" || ASSIGN.test(w))) {
      for (const w of seg) { const m = /^(GIT_DIR|GIT_WORK_TREE)=([\s\S]*)$/u.exec(w); if (m) exported[m[1]] = m[2]; }
      continue;
    }
    const p = gitPush(seg);
    if (p) pushes.push({ ...p, gitDir: p.gitDir ?? exported.GIT_DIR ?? null, workTree: p.workTree || "GIT_WORK_TREE" in exported });
  }
  //   The clone a push works on: --git-dir / GIT_DIR (a repo's .git, against -C) like -C; any other git dir or a moved work tree → null /
  //   送りが働く clone: --git-dir・GIT_DIR（repo の .git。-C から見て）も -C と同じに読む。それ以外の git dir と、木を動かした形は null
  const pushTop = (p: (typeof pushes)[number]): string | null => {
    if (p.workTree) return null;
    if (p.gitDir === null) return topOf(dirOf(p.dir));
    if (!PLAIN.test(p.gitDir)) return null;
    const gd = dirOf(p.gitDir.replace(/\/+$/u, ""), dirOf(p.dir));
    return baseName(gd) === ".git" ? topOf(dirname(gd)) : null;
  };
  //   A git step whose subcommand is an alias that sends or runs a shell (from the command's -c or the config) cannot be read (H1) /
  //   サブコマンドが、送るかシェルを走らせる alias（命令の -c か設定）の git の段は読めない（H1）
  const aliasSend = (steps ?? []).map(gitStep).some((g) => {
    if (!g || !g.sub || g.sub === "push" || g.sub.startsWith("-")) return false;
    const key = `alias.${g.sub.toLowerCase()}=`;
    const c = g.cs.find((x) => x.toLowerCase().startsWith(key));
    const v = c !== undefined ? c.slice(key.length) : git(dirOf(g.dir), "config", "--get", `alias.${g.sub}`);
    return !!v && /^\s*!|(?<![\w-])(?:push|send-pack)(?![\w-])/u.test(v);
  });
  //   Sends are read closed (review 89872653 H1): every send written in the command must be a readable step, with a plain remote, -C and
  //   git dir word. One unread send stops the whole command, whatever the readable ones go to /
  //   送りは閉じる向きに読む（査読 89872653 H1）: 命令に書いた送りは全部、読める段で、remote・-C・git dir の語が素でなければならない。読めない送りが
  //   1 つでも在れば、読めた送りの行き先も問わず、命令ごと止める
  const said = dataBlanked(cmd);   // the counts read this, everything else the command as written / 数えはこれを読む。ほかは書いたままの命令
  const rawSends = (said.match(SEND_RAW) ?? []).length;
  const plainWords = pushes.every((p) => (p.remote === null || PLAIN.test(p.remote)) && (p.dir === null || PLAIN.test(p.dir)) && (p.gitDir === null || pushTop(p) !== null) && !p.workTree);
  const countsUnread = steps === null
    ? !!targets?.length || PUSH_LOOSE.test(said) || rawSends > 0
    : rawSends > pushes.length || (!!targets?.length && !pushes.length) || aliasSend;
  //   Where a command with a send runs is read from one leading cd only: a second cd, pushd, popd or a cd in a subshell or a wrapper
  //   cannot be read (H4) / 送りを含む命令の場所は、頭の cd 1 つだけから読む。2 つ目の cd・pushd・popd・サブシェルや包みの中の cd は読めない（H4）
  const onlyReads = ghOnlyReads(said);
  const rawGh = onlyReads ? 0 : (said.match(GH_RAW) ?? []).length;
  const cds = (said.match(CD_ANY) ?? []).length;
  const cdShape = (rawSends > 0 || rawGh > 0 || pushes.length > 0) && (cds > 1 || (cds === 1 && !/^\s*cd\s/u.test(cmd)));
  //   The counts above stop a command only when it touches a public repo (review e29c3b55 I1): a public name or a URL rewrite rule in
  //   the command, a public GH_REPO, or any clone the command names (cwd, -C, --git-dir, GIT_DIR, every cd and pushd) that has a remote
  //   reaching a public repo or a public name in its config. A clone word that cannot be read counts as touching (closed). Without any,
  //   a grep, a commit message or a second cd in a private clone passes uncounted /
  //   上の数えで止めるのは、命令が公開の repo に触れるときだけ（査読 e29c3b55 I1）: 命令に公開の名前か URL の書き換えの規則が在る・GH_REPO が公開・
  //   命令が名指す clone（cwd・-C・--git-dir・GIT_DIR・cd と pushd の行き先の全部）のどれかに、公開へ届く remote か設定の中の公開の名前が在る。
  //   読めない clone の語は触れるとみなす（閉じる向き）。どれも無ければ、非公開の clone の grep・commit の文・2 つ目の cd は数えずに通す
  const ghEnv = process.env.GH_REPO ?? "";
  let touched: boolean | null = null;
  const touches = (): boolean => (touched ??= touchesPublic(cmd, cwd, steps ?? [], ghEnv, names0));
  const pushUnread = !plainWords || (countsUnread && touches());
  const cdUnread = cdShape && touches();
  const tips = new Map<string, string>();
  for (const [dir, branch] of targets ?? []) { const top = topOf(dir); if (top && branch) tips.set(top, branch); }
  for (const p of pushes) {
    const top = pushTop(p);
    if (!top) continue;
    for (const u of pushUrls(top, p.cs, p.remote)) { const t = found(targetOf(u, top), u, top); if (t) addRoot(top, t, tips.get(top) || "HEAD", true); }
  }
  // ---- gh ----
  const env: Record<string, string> = process.env.GH_REPO ? { GH_REPO: process.env.GH_REPO } : {};
  const ghTargets = new Map<string, PublishConfig.Target>();
  const texts: { label: string; b: Buffer }[] = [];
  let readGh = 0;
  let stdinBody = false;
  let ghFile: string | null = null;   // a file whose text cannot be read here / ここで文を読めない file
  for (const seg of steps ?? []) {
    if (seg.length && seg.every((w) => w === "export" || /^[A-Za-z_]\w*=/u.test(w))) {
      for (const w of seg) { const m = /^GH_REPO=([\s\S]*)$/u.exec(w); if (m) env.GH_REPO = m[1]; }
      continue;
    }
    const g = ghCall(seg, env, names0);
    if (!g) continue;
    readGh++;
    //   graphql names no repo: every public name is applied (closed) / graphql は repo を名指さないので、公開の名を全部当てる（閉じる向き）
    const asked = g.graphql ? names0 : g.byDefault ? (top0 ? [ghDefaultRepo(top0) ?? ""] : []) : g.repo ? [g.repo] : [];
    const ts = [...new Set([...asked, ...g.also])].filter(Boolean).map((n) => found(targetOf(n, top0), n, top0)).filter((t): t is PublishConfig.Target => t !== null);
    for (const t of ts) {
      ghTargets.set(t.repo, t);
      if (g.creates && top0) addRoot(top0, t, "HEAD");
    }
    if (!ts.length) continue;
    //   All the words, and every file a word names (--body-file, -F, --notes-file, --input, key=@file) / 語を全部と、語が名指す file を全部
    //   The repo flag's value is where it goes, not what goes out, when it names a repo found public (2026-12-24: the name itself held a
    //   word of the list, so `gh pr list -R` was stopped). A call that sends no text is not read /
    //   repo の旗の値は、公開と判じた repo の名なら、送り先で、出ていく物ではない（2026-12-24: 名前そのものが一覧の語に当たり、`gh pr list -R` が止まった）。
    //   文を出さない呼び出しは照らさない
    if (Object.hasOwn(GH_LOOKS, seg[1] ?? "") && seg[0] === "gh" && GH_LOOKS[seg[1]].includes(seg[2] ?? "")) continue;
    const odd = g.flagged.filter((r) => !ts.some((t) => t.repo.toLowerCase() === r.toLowerCase()));
    //   The same for the path of a `gh api` that only reads: its repo name is where it reads (2026-12-24: every read of one public repo was
    //   stopped). The rest of the path and the other words are compared as before /
    //   読むだけの `gh api` の道も同じ。repo の名は読む先（2026-12-24: 公開の repo の 1 つは、読むだけでも毎回止まった）。道の残りとほかの語は前と同じに当てる
    //   `gh api` has no repo flag: a `-R` there is some flag's value, and the word after it was taken out of g.words, so all is compared /
    //   `gh api` に repo の旗は無い。そこに立つ `-R` はほかの旗の値で、次の語が g.words から抜けているので、全部を当てる
    const at = g.words.length === g.args.length && opensNothing(cmd, steps ?? []) ? apiReadAt(g.words) : -1;
    const read = at >= 0 && ts.some((t) => t.repo.toLowerCase() === pathRepo(g.words[at]).split("?")[0].toLowerCase());
    const said = !read ? g.words : g.words.map((w, k) => (k === at ? w.replace(API_PATH, "").replace(/^[\w.-]+\/[\w.-]+/u, "") : w));
    texts.push({ label: `gh ${g.verb}`, b: Buffer.from([...said, ...odd].join("\n"), "utf-8") });
    for (const f0 of ghFiles(g.words)) {
      //   A body read from standard input (`-`) cannot be read here (review 89872653 H3) / 標準入力から読む本文（-）はここで読めない（査読 H3）
      if (f0 === "-") { stdinBody = true; continue; }
      const f1 = pyExpanduser(f0), f = f1.startsWith("/") ? f1 : join(String(cwd), f1);
      //   Not there yet, or written by this same command: what goes out cannot be read (2026-12-24) / まだ無い file と、同じ命令が書く file: 出ていく文を読めない
      if (!f0 || !existsSync(f) || !statSync(f).isFile() || writtenHere(steps ?? [], seg, f0)) { ghFile ??= f0 || "?"; continue; }
      texts.push({ label: `gh ${g.verb} file ${f0}`, b: readFileSync(f) });
    }
  }
  //   A gh call the steps did not read (the command cannot be read, or gh is written somewhere no step has it at the head): stopped
  //   when a public name shows, GH_REPO or gh's default repo is public (closed) / 段で読めない gh（命令が読めない・頭でない所に gh が在る）は、
  //   公開の名前が見えるか、GH_REPO か gh の既定の repo が公開なら止める（閉じる向き）
  const ghMissed = steps === null ? !onlyReads && /(?:^|[^\w-])gh(?:\s|$)/u.test(cmd) : rawGh > readGh;
  const ghUnread = stdinBody || (ghMissed && touches());
  //   A send that skips the pre-push hook, or rewrites where it sends inside the command, is stopped whatever the destination (review
  //   e0f810c5 J2): the hook is where a send's real destination is judged, so these shapes would leave nothing to judge it /
  //   pre-push フックを飛ばす送りと、命令の中で送り先を書き換える送りは、行き先を問わず止める（査読 e0f810c5 J2）。本当の行き先はフックで判じるので、
  //   この形では判じる所が残らない
  const skip = hookSkip(cmd, steps ?? [], rawSends > 0 || pushes.length > 0, process.env);
  if (skip) {
    record(d, "deny", "hook_skip", { x_gate: "push" });
    deny(text("publish-guard.hook_skip", { what: skip }));
    return;
  }
  const setup = setupInSend(cmd, steps ?? [], rawSends > 0 || pushes.length > 0);
  if (setup) {
    record(d, "deny", "setup_in_send", { x_gate: "push" });
    deny(text("publish-guard.setup_in_send", { what: setup }));
    return;
  }
  if (pushUnread || ghUnread || cdUnread) {
    record(d, "deny", "unreadable", { x_gate: pushUnread || (cdUnread && rawSends > 0) ? "push" : "pr" });
    deny(text("publish-guard.unreadable", {}));
    return;
  }
  if (ghFile !== null) {
    record(d, "deny", "unread_file", { x_gate: "pr" });
    deny(text("publish-guard.unread_file", { file: ghFile }));
    return;
  }
  const any = roots.length > 0 || ghTargets.size > 0 || stops.length > 0;
  const gate = ghTargets.size || stops.length && !roots.length ? "pr" : "push";
  //   A send to a public repo, or to one that cannot surely be told private, stands alone (review 65a318ca: a step written with a variable
  //   or a glob changed the setup of a private clone without the hook). Surely private (review N2: `npm test &&` and `| tail -3` were
  //   stopped on private sends): no public destination read, the command touches no public repo, and no word holds $, a backquote or a
  //   glob. A public destination's problems are told first /
  //   公開へ送るか、非公開と確かに判じられない送りは単独で（査読 65a318ca: 変数や glob で書いた段が、フックの無い非公開の clone の設定を変えた）。
  //   確かに非公開（査読 N2: 非公開への送りの `npm test &&`・`| tail -3` が止まった）: 公開の行き先を読まず、命令が公開に触れず、$・逆引用符・glob の
  //   語が無い。公開の行き先の問題は先に言う
  const lone = sendNotAlone(steps ?? [], pushes.length > 0);
  const notAlone = (): void => { record(d, "deny", "send_not_alone", { x_gate: "push" }); deny(text("publish-guard.send_not_alone", { what: lone })); };
  const unsure = (): boolean => touches() || (steps ?? []).some((seg) => seg.some((w) => EXPAND.test(w) || GLOB_CH.test(w)));
  if (!any && lone && unsure()) { notAlone(); return; }
  if (!any) { record(d, "skip", "not_public"); return; }
  const repo = [...new Set([...roots.map((r) => r.t.repo), ...ghTargets.keys(), ...stops.map((x) => x.name)])].join("・");
  const noCheck = stops.find((x) => x.rule === "no_check");
  if (!pc || noCheck) {
    record(d, "deny", "no_check", { x_gate: gate });
    deny(text("publish-guard.no_check", { repo, path: join(VICARA, "vicara", "oss", "publish-config.mts") }));
    return;
  }
  const bad = stops.find((x) => x.rule === "bad_config");
  if (bad) {
    record(d, "deny", "bad_config", { x_gate: gate });
    deny(text("publish-guard.bad_config", { repo: bad.name, why: pc.targetError(bad.name, rootsOf(bad.top), FLOOR) ?? pc.configError(rootsOf(bad.top)) ?? "" }));
    return;
  }
  const none = stops.find((x) => x.rule === "no_config");
  if (none) {
    record(d, "deny", "no_config", { x_gate: gate });
    deny(text("publish-guard.no_config", { repo: none.name, path: join(none.top || VICARA, pc.CONFIG_PATH) }));
    return;
  }
  //   Each row's word list lives outside the repo: with none, or an empty one, nothing goes out (fail closed) /
  //   行ごとの語の一覧は repo の外にしか無い。一覧が無い・空なら出さない（閉じる向き）
  const words = new Map<string, string[]>();
  for (const t of [...roots.map((r) => r.t), ...ghTargets.values()]) {
    if (words.has(t.root + "\0" + t.repo)) continue;
    const w = pc.targetWords(t);
    if ("missing" in w) {
      record(d, "deny", "no_list", { x_gate: gate });
      deny(text("publish-guard.no_list", { repo: t.repo, path: w.missing }));
      return;
    }
    words.set(t.root + "\0" + t.repo, w.words);
  }
  const wordsOf = (t: PublishConfig.Target): string[] => words.get(t.root + "\0" + t.repo)!;
  const probs: string[] = [];
  for (const { top, revs, t } of roots) probs.push(...pc.checkTarget(top, t, revs, wordsOf(t)));
  for (const t of ghTargets.values()) {
    const hits = pc.targetHits(t, wordsOf(t));
    for (const x of texts) for (const [line, word] of hits(x.b)) probs.push(`${x.label} line ${line}: ${word}`);
  }
  if (probs.length) {
    record(d, "deny", "publish_problems", { x_n: probs.length, x_gate: gate });
    deny(text("publish-guard.publish_problems", { repo, problems: probs.slice(0, 30).map((p) => "  - " + p).join("\n"), n: probs.length }));
    return;
  }
  if (lone) { notAlone(); return; }
  //   The floor (2026-12-16, the owner): where a push really goes is judged by git's pre-push hook, which sees the URL git uses and the
  //   refs it sends whatever the command looked like (--git-dir, GIT_DIR, aliases). A push from a clone to a public repo without that
  //   hook is stopped, with how to install it / 床（2026-12-16、オーナー）: 本当の行き先は git の pre-push フックで判じる（命令の形を問わず、git が使う URL と
  //   送る ref を見る）。そのフックが無い clone から公開の repo へ送るなら、入れ方を添えて止める
  const bare = [...new Set(roots.filter((r) => r.push).map((r) => r.top))].filter((t) => !hookInstalled(t));
  if (bare.length) {
    record(d, "deny", "no_hook", { x_gate: "push" });
    deny(text("publish-guard.no_hook", { repo, clones: bare.map((t) => "  - " + t).join("\n"), install: bare.map(installCommand).join("\n") }));
    return;
  }
  record(d, "pass", "publish_clean", { x_gate: gate });
}

if (isEntry(import.meta.url)) await run(HOOK, main);
