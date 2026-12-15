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
//   Not bound: a push that names another remote URL directly (`git push https://…`), content changed after the check in the same
//   command, and the tree is the working tree (as check_oss), not the commit pushed.
//   縛れていないもの: remote の URL を直に書いた push・同じ命令の中で点検の後に変えた中身。木は作業木を見る（check_oss と同じ）。押す commit ではない。
//
// 発見者: 利用者 —— 2026-12-07「公開したのちも vicara を経由して maynae の commit は続いていくでしょうから秘匿情報がもれないようにチェックが必要ですね」
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deny, falsy, isEntry, recorder, run, text, type Payload } from "./lib/gate.mts";
import { commandHit, originRepo, pushTargets, pyExpanduser, pyGet, pyIsdir, pyJoin, splitRepo } from "../vendor/maynae/hooks/push-guard.mts";
import { CD, git, PR_LOOSE, REPO_FLAG, unquoted } from "../vendor/maynae/hooks/pr-guard.mts";
import type * as OssCheck from "../../../vicara/oss/check_oss.mts";

const HOOK = "publish-guard";
export const PUBLIC_REPO = "son-risa/maynae";
const VICARA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
//   The public check lives in vicara's tree, not in the plugin: read it softly, so a copy of the gates elsewhere still starts; a push
//   to the public maynae with no check to run is stopped (2026-12-07) /
//   公開の点検は plugin の外（vicara の木）に在る。静かに読み、門の写しが別の場所でも起動するようにする。点検が無いまま公開の maynae へ出すなら止める
let oss: typeof OssCheck | null = null;
try { oss = await import(new URL("../../../vicara/oss/check_oss.mts", import.meta.url).href) as typeof OssCheck; } catch { oss = null; }

export const DECISIONS = ["crash", "deny", "pass", "skip"] as const;
export const RULES = [
  "publish_problems",   // something going out to the public maynae holds a problem / 公開の maynae へ出ていく物に問題がある
  "publish_clean",      // checked, nothing found / 確かめて何も無かった
  "not_public",         // not a push or PR to the public maynae / 公開の maynae への push・PR でない
  "no_check",           // the public check could not be read / 公開の点検が読めない
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);

//   A GitHub noreply address (`123+name@users.noreply.github.com`, `name@users.noreply.github.com`, `noreply@github.com`) /
//   GitHub の noreply のアドレス
export const NOREPLY = /^(?:\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com$|^noreply@github\.com$/u;

const isPublic = (cwd: unknown): boolean => originRepo(cwd)[1].toLowerCase() === PUBLIC_REPO;
//   The manifest; a test names its own with VICARA_OSS_MANIFEST / 名簿。試験は VICARA_OSS_MANIFEST で自分のものを渡す
const manifestPath = (o: typeof OssCheck): string => process.env.VICARA_OSS_MANIFEST || o.MANIFEST;

/** The values of --title/-t and --body/-b, and the --body-file/-F path, of a `gh pr create` / `gh pr create` の題・本文と本文の file */
export function prWords(cmd: string): { inline: string[]; files: string[] } {
  const inline: string[] = [];
  const files: string[] = [];
  const val = String.raw`("(?:[^"\\]|\\.)*"|'[^']*'|[^\s'"]+)`;
  for (const m of cmd.matchAll(new RegExp(String.raw`(?:^|\s)(?:--title|-t|--body|-b)(?:=|\s+)` + val, "gu"))) inline.push(m[1].replace(/^['"]|['"]$/gu, ""));
  for (const m of cmd.matchAll(new RegExp(String.raw`(?:^|\s)(?:--body-file|-F)(?:=|\s+)` + val, "gu"))) files.push(m[1].replace(/^['"]|['"]$/gu, ""));
  return { inline, files };
}

/** Problems in the commits to go out: deny words in messages, non-noreply authors / 出ていく commit の問題 */
export function commitProblems(top: string, revs: string[]): string[] {
  if (!oss) return [];
  const { denyHits } = oss;
  const out = git(top, "log", "--format=%h%x1f%ae%x1f%ce%x1f%B%x1e", ...revs);
  if (out === null) return [];
  const probs: string[] = [];
  for (const rec of out.split("\x1e")) {
    const [h, ae, ce, body] = rec.replace(/^\n+/u, "").split("\x1f");
    if (!h) continue;
    for (const [who, a] of [["author", ae], ["committer", ce]] as const) {
      if (a && !NOREPLY.test(a)) probs.push(`commit ${h}: ${who} address is not a GitHub noreply address / ${who === "author" ? "作者" : "committer"} が noreply でない`);
    }
    for (const [line, word] of denyHits("", Buffer.from(body ?? "", "utf-8"))) probs.push(`commit ${h} message line ${line}: ${word}`);
  }
  return probs;
}

export function main(d: Payload): void {
  if (d.hook_event_name !== "PreToolUse" || d.tool_name !== "Bash") return;
  const ti = d.tool_input;
  const c0 = pyGet(falsy(ti) ? {} : ti, "command");
  const cmd = typeof c0 === "string" ? c0 : "";
  let cwd: unknown = falsy(d.cwd) ? process.cwd() : d.cwd;
  const cdm = CD.exec(unquoted(cmd));
  if (cdm) {
    let t = pyExpanduser(cdm[1].replace(/^['"]+|['"]+$/gu, ""));
    if (!t.startsWith("/")) t = pyJoin(cwd, t);
    if (pyIsdir(t)) cwd = t;
  }
  let pr = commandHit(cmd, ["gh", "pr", "create"]);
  if (pr === null) pr = PR_LOOSE.test(cmd);
  const roots: { top: string; revs: string[] }[] = [];
  if (pr) {
    const rfs = [...cmd.matchAll(REPO_FLAG)].map((m) => splitRepo(m[1])[1].toLowerCase());
    const toPublic = rfs.length ? rfs.includes(PUBLIC_REPO) : isPublic(cwd);
    const top = (git(cwd, "rev-parse", "--show-toplevel") || "").trim();
    if (toPublic && top) roots.push({ top, revs: ["HEAD", "--not", "origin/main"] });
  } else {
    const { targets } = pushTargets(cmd, cwd);
    for (const [dir, branch] of targets ?? []) {
      const top = (git(dir, "rev-parse", "--show-toplevel") || "").trim();
      if (top && isPublic(top) && !roots.some((r) => r.top === top)) roots.push({ top, revs: [branch || "HEAD", "--not", "--remotes"] });
    }
  }
  if (!roots.length) { record(d, "skip", "not_public"); return; }
  if (!oss) {
    record(d, "deny", "no_check", { x_gate: pr ? "pr" : "push" });
    deny(text("publish-guard.no_check", { repo: PUBLIC_REPO, path: join(VICARA, "vicara", "oss", "check_oss.mts") }));
    return;
  }
  const { check, denyHits, format, loadPublic } = oss;
  const probs: string[] = [];
  for (const { top, revs } of roots) {
    const man = JSON.parse(readFileSync(manifestPath(oss), "utf-8"));
    probs.push(...check(top, man, VICARA, loadPublic()).map(format));
    probs.push(...commitProblems(top, revs));
  }
  if (pr) {
    const { inline, files } = prWords(cmd);
    inline.forEach((s, i) => { for (const [, word] of denyHits("", Buffer.from(s, "utf-8"))) probs.push(`PR title/body ${i + 1}: ${word}`); });
    for (const f0 of files) {
      const f = f0.startsWith("/") ? f0 : join(String(cwd), pyExpanduser(f0));
      if (!existsSync(f)) continue;
      for (const [line, word] of denyHits(f, readFileSync(f))) probs.push(`PR body file line ${line}: ${word}`);
    }
  }
  if (probs.length) {
    record(d, "deny", "publish_problems", { x_n: probs.length, x_gate: pr ? "pr" : "push" });
    deny(text("publish-guard.publish_problems", { repo: PUBLIC_REPO, problems: probs.slice(0, 30).map((p) => "  - " + p).join("\n"), n: probs.length }));
    return;
  }
  record(d, "pass", "publish_clean", { x_gate: pr ? "pr" : "push" });
}

if (isEntry(import.meta.url)) await run(HOOK, main);
