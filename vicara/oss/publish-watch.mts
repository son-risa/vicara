// publish-watch — **when the source's main moves, run each public row's export, check the copy with the gate's checkTarget, and push it.**
// publish-watch —— **元の main が進んだら、公開の行ごとに書き出しの命令を走らせ、写しを門と同じ checkTarget で確かめてから push する。**
//
//     node vicara/oss/publish-watch.mts --repo <source clone> [--dry]
//       --dry  run the export and the check, do not push and do not remember the tip / 書き出しと点検だけ。push せず、先端も覚えない
//     launchd runs it every 10 minutes (vicara/launchd/com.vicara.publish.plist). rc 0: nothing to do or pushed; rc 1: stopped somewhere.
//     launchd が 10 分ごとに起こす。rc 0: することが無い・push した。rc 1: どこかで止めた。
//
//   Why. (2026-12-16) The public copy is to follow every merge, and the copy's own words are checked before every push. The hook gate only
//   sees Claude's tools, and this runs from launchd, so it calls the gate's check itself, after the row's command, whoever wrote the
//   command (amate's export script too): a command that skips the check still cannot push past it.
//   なぜ。（2026-12-16）公開の写しを合流ごとに新しくし、push の前に毎回語を確かめる。フックの門は Claude の道具しか見ず、これは launchd から
//   走るので、門の点検を自分で呼ぶ。行の命令が誰の物でも（amate の書き出しの台本でも）、命令の後に当てる。点検を飛ばす命令でも、ここは越えられない。
//
//   One run / 1 回の動き:
//     1. `git fetch -q origin` in the source; the tip of origin/main / 元で fetch し、origin/main の先端
//     2. .vicara/publish.json **at that tip** (`git show <tip>:…`), not at the source's HEAD: the settings, the command and the content
//        all come from the same commit. Unreadable → stop, log. A run that took exclude from an older HEAD and the content from the tip let
//        a folder added to exclude in the same merge go out (review 6ff21859 F1) /
//        **先端の** 設定を読む（元の HEAD ではない）。設定・命令・中身を同じ commit から取る。読めなければ止めて記録。古い HEAD の exclude と
//        先端の中身を合わせた回は、同じ合流で exclude に足した folder を公開に出した（査読 6ff21859 F1）
//     3. per row with export: the tip remembered for that row (~/.local/state/vicara/publish/<owner>_<name>.sha). Same → nothing
//        export の在る行ごとに、覚えた先端と比べる。同じなら何もしない
//     4. the row's export.command from a temporary work tree of the tip (git worktree, removed after), with VICARA_PUBLISH_REF set to
//        the tip; rc ≠ 0 → stop that row / 行の命令を先端の一時の作業木から走らせる（VICARA_PUBLISH_REF に先端）。rc が 0 でなければ止める
//     5. checkTarget on **every commit to go out**: the range from the clone's origin/<branch> (or, when the remote has no branch yet, the
//        whole branch) to the branch; each commit's tree in a temporary work tree, and the branch's tip with its messages and authors.
//        The range unknown (the remote cannot be read, the remote has the branch but the clone does not track it, or the branch does not
//        hold origin/<branch>) → stop. A word put in by one commit and taken out by the next would otherwise go out in the history
//        (review 6ff21859 F2) / **出ていく commit を全部** 点検する: clone の origin/<branch>（公開先に枝が無ければ枝の全部）から枝まで。
//        各 commit の木を一時の作業木で、枝の先端は文と作者も。範囲が分からなければ止める。入れて次で消した語が履歴で出るのを防ぐ（査読 F2）
//     6. `git push origin <branch>` in the clone (unless --dry); then remember the tip. A stopped tip is remembered as stopped, so the same
//        tip is not tried again every 10 minutes; the next merge tries again
//        clone で push し、先端を覚える。止めた先端も「止めた」と覚え、10 分ごとに同じ先端をやり直さない。次の合流でやり直す
//   Every row's outcome is a line in ~/vicara-data/publish.log (VICARA_PUBLISH_LOG); a stop is also a row of the gates' decision log
//   (hook publish-guard, rule publish_problems or no_list, x_gate watch), so the morning letter to the owner carries it.
//   行ごとの結果は ~/vicara-data/publish.log に 1 行。止めたときは門の判定の記録にも 1 行（オーナーへの朝の 1 通に載る）。
//
// 発見者: オーナー —— 2026-12-16「公開を続け、更新は毎回門で確かめてから送る」
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkCommitted } from "./blob-check.mts";
import { CONFIG_PATH, commitProblems, parseConfig, targetHits, targetWords, type PublishConfig, type Target } from "./publish-config.mts";
import { appendJsonl, logPath, stamp } from "../../plugins/vicara/hooks/lib/gate.mts";
import { expandHome } from "./export.mts";

export type RowOutcome = { repo: string; status: "same" | "pushed" | "checked" | "stopped"; tip: string; why?: string[] };

function git(cwd: string, args: string[], timeout = 120_000): { status: number; out: string; err: string } {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8", timeout, maxBuffer: 1 << 28 });
  return { status: r.status ?? 1, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}
/** Where a row's tip is remembered / 行の先端を覚える置き場 */
export const statePath = (repo: string, env: NodeJS.ProcessEnv = process.env): string =>
  join(env.VICARA_PUBLISH_STATE || join(env.HOME || homedir(), ".local", "state", "vicara", "publish"), repo.replace(/\//gu, "_") + ".sha");
export const publishLog = (env: NodeJS.ProcessEnv = process.env): string => env.VICARA_PUBLISH_LOG || join(env.HOME || homedir(), "vicara-data", "publish.log");

function note(env: NodeJS.ProcessEnv, line: string): void {
  try { mkdirSync(dirname(publishLog(env)), { recursive: true }); appendFileSync(publishLog(env), `${stamp()} ${line}\n`); } catch { /* the log never stops the run / 記録のために止めない */ }
}
function audit(env: NodeJS.ProcessEnv, rule: "publish_problems" | "no_list" | "bad_config", n: number, repo: string): void {
  try { appendJsonl(logPath(env), { at: stamp(), event: "launchd", session: null, hook: "publish-guard", decision: "deny", rule, x_gate: "watch", x_n: n, x_repo: repo }); } catch { /* same */ }
}

/** A detached work tree of `rev` in a temp folder, handed to `f`, removed after / `rev` の一時の作業木を f に渡し、後で消す */
function withTree<T>(repo: string, rev: string, f: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "vicara-watch-"));
  try {
    const a = git(repo, ["worktree", "add", "-q", "--detach", dir, rev]);
    if (a.status !== 0) throw new Error(`git worktree add ${rev.slice(0, 12)}: ${a.err.slice(0, 200)}`);
    return f(dir);
  } finally {
    git(repo, ["worktree", "remove", "--force", dir]);
    rmSync(dir, { recursive: true, force: true });
    git(repo, ["worktree", "prune"]);
  }
}

/** The settings at a commit: null when the file is not there / commit の設定（file が無ければ null） */
export function configAt(src: string, rev: string): { config: PublishConfig | null } | { error: string } {
  if (git(src, ["cat-file", "-e", `${rev}:${CONFIG_PATH}`]).status !== 0) return { config: null };
  const r = git(src, ["show", `${rev}:${CONFIG_PATH}`]);
  return r.status === 0 ? parseConfig(r.out) : { error: `git show ${CONFIG_PATH}: ${r.err.slice(0, 200)}` };
}

/** The commits to go out from the clone's branch, oldest first, or why the range is unknown / 出ていく commit（古い順）か、範囲が分からない理由 */
export function outgoing(clone: string, branch: string): { commits: string[] } | { error: string } {
  const ls = git(clone, ["ls-remote", "--heads", "origin", branch], 5 * 60_000);
  if (ls.status !== 0) return { error: `ls-remote: ${ls.err.slice(0, 200)}` };
  const remote = ls.out.split("\n").find((l) => l.endsWith(`\trefs/heads/${branch}`))?.split("\t")[0] ?? "";
  const tracked = git(clone, ["rev-parse", "-q", "--verify", `refs/remotes/origin/${branch}`]).out;
  if (remote && tracked !== remote) return { error: `origin/${branch} in the clone (${tracked.slice(0, 12) || "none"}) is not the remote's (${remote.slice(0, 12)})` };
  if (tracked && git(clone, ["merge-base", "--is-ancestor", tracked, branch]).status !== 0) return { error: `${branch} does not hold origin/${branch}` };
  const r = git(clone, ["rev-list", "--reverse", ...(tracked ? [`${tracked}..${branch}`] : [branch])]);
  if (r.status !== 0) return { error: `rev-list: ${r.err.slice(0, 200)}` };
  return { commits: r.out.split("\n").filter(Boolean) };
}

/** One run over every row of the source's config / 元の設定の行を 1 回ずつ見る */
export function watchOnce(src: string, opts: { dry?: boolean; env?: NodeJS.ProcessEnv } = {}): { rc: number; rows: RowOutcome[] } {
  const env = opts.env ?? process.env;
  const f = git(src, ["fetch", "-q", "origin"]);
  if (f.status !== 0) { note(env, `stopped: fetch: ${f.err.slice(0, 200)}`); return { rc: 1, rows: [] }; }
  const tip = git(src, ["rev-parse", "origin/main"]).out;
  if (!tip) { note(env, "stopped: no origin/main"); return { rc: 1, rows: [] }; }
  //   The settings of the tip itself (F1) / 先端そのものの設定（F1）
  const cfg = configAt(src, tip);
  if ("error" in cfg) { note(env, `stopped: config at ${tip.slice(0, 12)}: ${cfg.error}`); audit(env, "bad_config", 1, src); return { rc: 1, rows: [] }; }
  const rows = (cfg.config?.targets ?? []).filter((r) => r.export);
  if (!rows.length) return { rc: 0, rows: [] };
  //   One work tree of the tip for every row: the command runs there and a manifest row reads its manifest there /
  //   行の全部に先端の作業木を 1 つ: 命令はそこで走り、manifest の行の名簿もそこから読む
  try {
    return withTree(src, tip, (tipDir) => rowsAt(tipDir, tip, rows, opts.dry === true, env));
  } catch (e) {
    note(env, `stopped: work tree of the tip / 先端の作業木: ${(e as Error).message}`);
    return { rc: 1, rows: [] };
  }
}

function rowsAt(tipDir: string, tip: string, rows: PublishConfig["targets"], dry: boolean, env: NodeJS.ProcessEnv): { rc: number; rows: RowOutcome[] } {
  const opts = { dry };
  const out: RowOutcome[] = [];
  for (const row of rows) {
    const t: Target = { ...row, root: tipDir };
    const sp = statePath(row.repo, env);
    const last = existsSync(sp) ? readFileSync(sp, "utf-8").trim().split(/\s+/u)[0] : "";
    if (last === tip) { out.push({ repo: row.repo, status: "same", tip }); continue; }
    const remember = (how: string): void => { if (!opts.dry) { mkdirSync(dirname(sp), { recursive: true }); writeFileSync(sp, `${tip} ${how}\n`); } };
    const stopRow = (why: string[], rule: "publish_problems" | "no_list"): void => {
      out.push({ repo: row.repo, status: "stopped", tip, why });
      note(env, `stopped ${row.repo} at ${tip.slice(0, 12)}: ${why.length} problems: ${why.slice(0, 5).join(" | ")}`);
      audit(env, rule, why.length, row.repo);
      remember("stopped");
    };
    const w = targetWords(t, env);
    if ("missing" in w) { stopRow([`no word list / 語の一覧が無い・空: ${w.missing}`], "no_list"); continue; }
    //   Step 4: the row's own command, from a work tree of the tip (the script and its settings are the tip's too) /
    //   段 4: 行の命令を先端の作業木から（台本も設定も先端の物）
    const [cmd, ...args] = row.export!.command;
    const exe = cmd === "node" ? process.execPath : cmd;
    const r = spawnSync(exe, args, { cwd: tipDir, encoding: "utf-8", timeout: 30 * 60_000, maxBuffer: 1 << 28,
      env: { ...env, VICARA_PUBLISH_REF: tip, NODE_TEST_CONTEXT: "" } });
    if (r.status !== 0) {
      const tail = (r.stdout + "\n" + r.stderr).trim().split("\n").slice(-5);
      stopRow([`export command rc=${r.status} / 書き出しの命令が rc ${r.status}`, ...tail], "publish_problems");
      continue;
    }
    //   Step 5: the gate's check on what goes out, whoever made it / 段 5: 誰が作った写しでも、出ていく物に門の点検
    const clone = expandHome(row.export!.clone, env);
    const branch = row.export!.branch;
    const on = git(clone, ["symbolic-ref", "--short", "-q", "HEAD"]).out;
    if (on !== branch) { stopRow([`the clone is on ${on || "(detached)"}, not ${branch} / clone の枝が違う`], "publish_problems"); continue; }
    if (git(clone, ["status", "--porcelain", "--untracked-files=no"]).out) { stopRow(["the clone has uncommitted changes after the export / 書き出しの後に clone に commit していない変更がある"], "publish_problems"); continue; }
    //   Every commit to go out (F2): the trees of the ones below the tip, then the tip's tree with every message and author /
    //   出ていく commit を全部（F2）: 先端より下の commit の木、そして先端の木と全部の文・作者
    const range = outgoing(clone, branch);
    if ("error" in range) { stopRow([`the commits to go out are unknown / 出ていく commit が分からない: ${range.error}`], "publish_problems"); continue; }
    //   Each commit's tree read from its blobs, the tip's included (review afd87aad G1) / 各 commit の木を blob から読む（先端も。査読 G1）
    const head = git(clone, ["rev-parse", branch]).out;
    const probs: string[] = [];
    try {
      for (const c of [...new Set([...range.commits, ...(head ? [head] : [])])]) {
        probs.push(...checkCommitted(clone, c, t, null, w.words, env).map((p) => `${c.slice(0, 12)}: ${p}`));
      }
    } catch (e) { stopRow([`check of a commit / commit の点検: ${(e as Error).message}`], "publish_problems"); continue; }
    const tracked = git(clone, ["rev-parse", "-q", "--verify", `refs/remotes/origin/${branch}`]).out;
    probs.push(...commitProblems(clone, tracked ? [branch, "--not", tracked] : [branch], targetHits(t, w.words)));
    if (probs.length) { stopRow(probs, "publish_problems"); continue; }
    if (opts.dry) { out.push({ repo: row.repo, status: "checked", tip }); note(env, `checked ${row.repo} at ${tip.slice(0, 12)} (dry: not pushed)`); continue; }
    //   Step 6 / 段 6
    const p = git(clone, ["push", "-q", "origin", `${branch}:${branch}`], 10 * 60_000);
    if (p.status !== 0) { stopRow([`push: ${p.err.slice(0, 300)}`], "publish_problems"); continue; }
    out.push({ repo: row.repo, status: "pushed", tip });
    note(env, `pushed ${row.repo} at ${tip.slice(0, 12)}`);
    remember("pushed");
  }
  return { rc: out.some((o) => o.status === "stopped") ? 1 : 0, rows: out };
}

/** Whether local CI is going (2026-12-19): the reservation mark (its end in UNIX seconds, ahead of now and at most 24 h ahead) or a
 *  running ci_local process. The reason, or null. A run during CI starts node and git, and a node run beside CI has turned its
 *  isolation check red (12-10), so the watch skips the round; the next round, 10 minutes on, tries again /
 *  手元 CI が走っているか: 予約の印（終わりの UNIX 秒が今より先で 24 時間以内）か、走っている ci_local の過程。理由か null。
 *  CI の横で node を回すと隔離の検査が赤になった（12-10）ので、その回は飛ばす。10 分後の回でやり直す */
/** The ci_local process: node itself as the first word (a shell whose command text names ci_local.mts, such as a loop waiting for CI,
 *  begins with the shell and does not count — review ae6880f8 F1) /
 *  ci_local の過程: 最初の語が node のもの（ci_local.mts の名を文に含むシェル、CI を待つ輪などは数えない。査読 ae6880f8 F1） */
export const CI_PROC = "^[^ ]*/?node [^ ]*ci_local\\.mts";
/** Skipping on a process match for longer than this means a wrong match: the watch writes it in the log and goes on (review ae6880f8 F2) /
 *  過程の一致でこれより長く飛ばし続けたら、取り違えと読み、記録に書いて先へ進む（査読 ae6880f8 F2） */
export const SKIP_MAX_SEC = 2 * 3600;
/** The head of the reason a reservation gives / 予約による理由の頭 */
export const RESERVED = "CI の予約が";
/** Whether to skip this round: while CI is busy, skip, remembering when skipping began; past SKIP_MAX_SEC (a process match only), log and go on.
 *  Not busy: forget the start / この回を飛ばすか。CI の間は飛ばし、飛ばし始めを覚える。SKIP_MAX_SEC を超えたら記録に書いて進む */
export function skipRound(busy: string | null, env: NodeJS.ProcessEnv = process.env, nowSec = Date.now() / 1000): boolean {
  const since = statePath("ci-skip-since", env);
  if (!busy) { rmSync(since, { force: true }); return false; }
  //   A reservation is already bounded (at most 24 h ahead): no limit, or a CI longer than two hours would run beside the watch
  //   (review b37a2efa F5) / 予約は 24 時間で縛ってある。上限をかけると 2 時間を超える CI の横で見張りが動く（査読 F5）
  if (busy.startsWith(RESERVED)) return true;
  let t = NaN;
  try { t = Number(readFileSync(since, "utf-8").trim()); } catch { /* first skip / 初めて */ }
  if (!Number.isFinite(t)) { mkdirSync(dirname(since), { recursive: true }); writeFileSync(since, String(Math.floor(nowSec))); return true; }
  if (nowSec - t <= SKIP_MAX_SEC) return true;
  mkdirSync(dirname(publishLog(env)), { recursive: true });
  appendFileSync(publishLog(env), `${stamp()} went on: skipped for ${Math.round((nowSec - t) / 60)} min (${busy}); a wrong match\n`);
  return false;
}

export function ciBusy(env: NodeJS.ProcessEnv = process.env, nowSec = Date.now() / 1000,
  running: () => boolean = () => spawnSync("pgrep", ["-f", CI_PROC], { encoding: "utf-8" }).status === 0): string | null {
  const mark = env.VICARA_CI_RESERVE || join(env.HOME || homedir(), ".local", "state", "peer-review", "ci-reserve.txt");
  try {
    const t = Number((readFileSync(mark, "utf-8").trim().split(/\s+/u)[0]) || NaN);
    if (Number.isFinite(t) && nowSec < t && t <= nowSec + 86400) return `${RESERVED} ${new Date(t * 1000).toTimeString().slice(0, 5)} まで`;
  } catch { /* no mark: no reservation / 印が無ければ予約なし */ }
  return running() ? "手元 CI が走っている" : null;
}

function main(argv: string[]): number {
  let repo = "", dry = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--repo") repo = argv[++i] ?? "";
    else if (argv[i] === "--dry") dry = true;
    else { process.stderr.write(`unknown argument: ${argv[i]}\n`); return 2; }
  }
  if (!repo) { process.stderr.write("usage: publish-watch.mts --repo <source clone> [--dry]\n"); return 2; }
  const busy = dry ? null : ciBusy();
  if (skipRound(busy)) { process.stdout.write(`skipped: ${busy}\n`); return 0; }
  const { rc, rows } = watchOnce(resolve(repo), { dry });
  for (const r of rows) process.stdout.write(`${r.status} ${r.repo} ${r.tip.slice(0, 12)}${r.why ? ": " + r.why.slice(0, 5).join(" | ") : ""}\n`);
  return rc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
