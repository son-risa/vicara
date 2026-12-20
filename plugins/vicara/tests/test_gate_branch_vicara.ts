// branch-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-09). Two old sections: "stop pushing
// onto a merged branch" and "do not commit on the trunk". The section's last three (the wiring on PreToolUse, the one splitRepo, the
// declaration's name) followed in P4 段3-5 (2026-11-12), at the end of this file.
// The gate is called in the same process (its main, with stdout and stderr caught), not started as a child per payload. One check still
// starts it from outside, for the stdin / stdout mouth, and reads the reason so that a crash closing is not taken for the gate's decision.
// Names that already start with "branch-guard: " (or "**branch-guard: ") are kept; the others get "branch-guard: " in front. The contract
// test runs this file and counts it as "TS の試験 test_gate_branch.ts: branch-guard: …".
// branch-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-09）。旧い節は 2 つ:「マージ済みの枝に積んで押すのを止める」
// と「本流の上で commit させない」。節に残っていた 3 本（PreToolUse の配線・splitRepo は 1 つ・宣言の名前）も P4 段3-5（2026-11-12）で
// この file の末尾へ移した。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力・標準エラーを拾う）。標準入力・標準出力の口のために
// 1 件だけ外から起こし、落ちたときの閉じ方を門の判定と取り違えないよう、止めた理由の文面まで見る。
// 名前がもとから「branch-guard: 」（「**branch-guard: 」）で始まるものは元のまま、ほかは頭に「branch-guard: 」を足した。契約試験はこの
// file を走らせ、「TS の試験 test_gate_branch.ts: branch-guard: …」として数える。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "vendor", "maynae", "hooks", "branch-guard.mts");
const ROOT_REPO = dirname(dirname(PLUGIN));

//   A folder of our own for the state, the ledger and HOME. The gate reads them on each call, so set them first
//   状態・台帳・HOME の、自分だけの置き場。門は呼ぶたびに読むので、先に置く
const BGS = mkdtempSync(join(tmpdir(), "bg-wk-"));
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.XDG_STATE_HOME = BGS;
process.env.MAYNAE_STATE_DIR = join(BGS, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(BGS, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(BGS, "gate");
process.env.MAYNAE_LANG = "ja";
//   The settings the entry gives the gates taken in from maynae (data/env-defaults.json: the qm source, the ratchet.json name), read the
//   entry's way; the gates here are called without the entry / 入口が取り込んだ門に渡す設定を、入口の読み方で（ここでは門を入口なしで呼ぶ）
{ const D = await import("../hooks/dispatch.mts"); D.envDefaults(D.ENV_DEFAULTS, process.env); }
process.env.HOME = join(BGS, "home");
process.env.GIT_CONFIG_NOSYSTEM = "1";
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(BGS, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => void;
const mod = await import(pathToFileURL(GATE).href) as { main: Main; explicitTarget?: (c: string) => [string | null, string | null] };
const { main } = mod;
const SRC = readFileSync(GATE, "utf-8");

const payload = (command: string, cwd: string) =>
  ({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-bg", cwd, tool_input: { command } });
/** Call the gate in this process with a Bash command; what it printed. A throw fails the test (a throw is not a decision), and so does
 *  anything written to stderr / Bash の命令で門をこの process で呼ぶ。刷った文。投げたら試験が落ちる（投げたのは判定ではない）。stderr に何か書いても落ちる */
function bg(command: string, cwd: string): string {
  let out = "", err = "";
  const write = process.stdout.write, ewrite = process.stderr.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((s: string | Uint8Array) => { err += String(s); return true; }) as typeof process.stderr.write;
  try { main(payload(command, cwd)); } finally { process.stdout.write = write; process.stderr.write = ewrite; }
  assert.equal(err, "", "stderr must stay empty / stderr は空のはず");
  return out;
}
const denied = (command: string, cwd: string) => bg(command, cwd).includes("deny");
const git = (...a: string[]) => spawnSync("git", a, { encoding: "utf-8" });

//   **Measured on a made-up repository.** Leaning on the real branch, it turns green whenever the state changes
//   **作り物のリポジトリで測る。** 本物の枝に依存すると、状態が変われば緑になる
const BGR = join(BGS, "repo");
mkdirSync(BGR);
const g = (...a: string[]) => git("-C", BGR, ...a);
git("init", "-q", "-b", "main", BGR);
g("config", "user.email", "x@y");
g("config", "user.name", "x");
writeFileSync(join(BGR, "a.txt"), "1");
g("add", "-A");
g("commit", "-qm", "init");
//   The remote is made inside itself (origin/main and origin/<branch>) / 遠隔を、自分自身の中に作る（origin/main と origin/<枝> を持たせる）
g("update-ref", "refs/remotes/origin/main", "HEAD");
g("checkout", "-qb", "merged");
g("update-ref", "refs/remotes/origin/merged", "HEAD");

//   **Look at the repo the command goes to** (2026-10-18): with the session's cwd on main, a commit after `cd <another repo> &&` or
//   `git -C <another repo>` is not stopped; the other way round, with the session's cwd in another repo, a commit after `cd <the main repo> &&`
//   is stopped
//   **命令が向かう repo を見る**（2026-10-18）: セッションの cwd が main でも、`cd 別の repo &&`・`git -C 別の repo` の commit は止めない。
//   逆に、セッションの cwd が別の repo でも、`cd main の repo &&` の commit は止める
const XR_MAIN = join(BGS, "xr-main");
const XR_OTHER = join(BGS, "xr-other");
for (const xr of [XR_MAIN, XR_OTHER]) {
  git("init", "-q", "-b", "main", xr);
  if (xr === XR_MAIN) writeFileSync(join(xr, "ratchet.json"), "{}");
  git("-C", xr, "-c", "user.email=x@y", "-c", "user.name=x", "commit", "-q", "--allow-empty", "-m", "init");
}
const TMP = tmpdir();
//   **The remote and the branch are not read from shell symbols** (2026-08-21, measured by measure): the two words after push were taken
//   unconditionally, and `git push 2>&1 | tail` read remote=`2>&1` / branch=`|` and **slipped through**. The gate is TS (2026-11-01):
//   explicitTarget is called directly and its [remote, branch] compared
//   **遠隔と枝を、殻の記号から読み取らない**（2026-08-21、measure が実測）。もとは push の後の2語を無条件に取り、`git push 2>&1 | tail` が
//   remote=`2>&1` / branch=`|` と読まれて**素通り**していた。門は TS（2026-11-01）: 書き出した explicitTarget を直に呼び、[遠隔, 枝] を比べる
const et = mod.explicitTarget;
const etIs = (cmd: string, want: [string | null, string | null]) => {
  assert.equal(typeof et, "function");
  const got = et!(cmd);
  assert.deepEqual([...got], want, JSON.stringify(got));
};
// ---- **Do not commit on the trunk** (2026-08-24) / **本流の上で commit させない**（2026-08-24） ----
//   **Measured**: of **all 261** first parents of `origin/main`: Merge PR **162** / squash (#NN) **31** / **direct commits 68**. On 2026-08-24
//   alone we worked on main **twice** and **noticed just before opening the PR** (#199 / #200). **Unnoticed, it would have gone straight
//   into main.** `git commit` **never asks which branch it is on**. → **Stop designing for remembering.** Only repositories with this kit
//   are bound
//   **実測**: `origin/main` の第一親 **全261件**のうち Merge PR **162** ／ squash（#NN） **31** ／ **直接 commit 68件**。
//   2026-08-24 の1日で、こちらは**2回** main の上で作業し、**PR を出す直前に気づいて枝を切り直した**（#199 / #200）。
//   **気づかなければ main に直接入っていた。** `git commit` は**どの枝に居るかを一度も聞かない**。
//   → **思い出す設計をやめる。** この器を持つリポジトリだけを縛る
/** Whether the gate's source holds the point (hook, rule): the pair `"<decision>", "<rule>"`, the decision taken from evals/rules.json
 *  (the old _src_has, through ledger_names.原文に在る) / 門の原文に地点が在るか。決定の語は evals/rules.json から引き、対で探す（旧い _src_has） */
const RULES = JSON.parse(readFileSync(join(PLUGIN, "evals", "rules.json"), "utf-8"))["_綴り"];
function srcHas(src: string, hook: string, rule: string): boolean {
  const e = RULES["地点"][`${hook}/${rule}`] ?? RULES["横断"][rule];
  return Boolean(e) && src.includes(`"${e.decision}", "${rule}"`);
}
let bgN = 0;
/** One commit command with a fresh state and ledger; whether it was denied / 状態と台帳を新しくして commit の命令を 1 つ当てる。止めたか */
function bgCommit(cmd: string, cwd: string): boolean {
  const d = join(BGS, `commit${bgN++}`);
  mkdirSync(d);
  process.env.MAYNAE_STATE_DIR = d;
  process.env.MAYNAE_GUARD_LOG = join(d, "g.jsonl");
  return denied(cmd, cwd);
}
//   **Make a trunk and aim at it.** Clone and stand on main / **本流を作って当てる。** 複製して main に立つ
const CLONE = join(BGS, "bgt", "r");
mkdirSync(dirname(CLONE));
git("clone", "-q", "--depth", "1", ROOT_REPO, CLONE);
git("-C", CLONE, "checkout", "-q", "-B", "main");
//   **The declaration's rename** (2026-10-26, to maynae): the gate takes its repository by either name. It does not stop a commit on main in
//   a tree without a declaration, and stops one in a tree with only maynae.json. (The runner's half is in tests/test_ci_local.ts)
//   **宣言の名前の改名**（2026-10-26、maynae へ）: 門は新旧どちらの名前でも自分の repo と見る。宣言の無い木の main の commit は止めず、
//   maynae.json だけの木の main の commit は止める（走らせ役の半分は tests/test_ci_local.ts）
test("branch-guard: **宣言の名前**: 門は maynae.json だけの木も自分の repo と見て、宣言の無い木の main の commit は止めない", () => {
  const seen: boolean[] = [];
  for (const cn of ["none", "maynae"]) {
    const d = join(BGS, "cfg-" + cn);
    git("init", "-q", "-b", "main", d);
    if (cn === "maynae") writeFileSync(join(d, "maynae.json"), "{}");
    git("-C", d, "-c", "user.email=x@y", "-c", "user.name=x", "commit", "-q", "--allow-empty", "-m", "init");
    seen.push(bgCommit("git commit -m x", d));
  }
  assert.deepEqual(seen, [false, true]);
});
