// run-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-11). The old checks were spread over
// four places: "while mutation testing runs, stop operations on the target repository" (the thresholds section, with _hook), "while
// mutation testing runs, do not touch this repository" (the main block), "while a measurement runs, do not move the instrument's version"
// and the one run-guard check in the ci_local overlap section ("the skip_pid mark is not counted").
// Left in the contract test: the wiring counts, the fail-closed copy of every gate, check_wiring, the ci_local overlap checks (with "its
// own mark's name hits run-guard's glob", which reads ci_local and this gate), and the two checks that read the mutation runner
// (then packages/core/bin/run-mutation.ts, in req-tools since 2026-12-30: "a mark per path" and "puts the mark while running and removes it at the end").
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload. One check still starts it
// from outside, for the stdin / stdout mouth, and reads the reason so that a crash closing is not taken for the gate's decision.
// Names that already hold "run-guard" are kept; the others get "run-guard: " in front. The contract test runs this file and counts it as
// "TS の試験 test_gate_run.ts: run-guard: …".
// run-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）。旧い検査は 4 か所に散っていた:「変異試験が走っている間、
// 対象リポジトリへの操作を止める」（閾値の節。_hook で呼ぶ）「変異試験の走行中は、このリポジトリを触らせない」（本体の塊）「測定が走っている間、
// 計器の版を動かさない」と、ci_local の重なりの節の run-guard の検査 1 本（「skip_pid の印は数えない」）。
// 契約試験に残したもの: 配線の本数・全部の門を写す閉じ方の検査・check_wiring・ci_local の重なりの検査（「自分の印の名は run-guard の glob に当たる」
// は ci_local とこの門の両方を読むので残す）・変異の器（当時の packages/core/bin/run-mutation.ts。2026-12-30 から req-tools に在る）を読む 2 本（「道ごとの名前で印を置く」「走行中に
// 印を置いて、終わりに消す」）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。標準入力・標準出力の口のために 1 件だけ外から起こし、
// 落ちたときの閉じ方を門の判定と取り違えないよう、止めた理由の文面まで見る。
// 名前にもとから「run-guard」があるものは元のまま、ほかは頭に「run-guard: 」を足した。契約試験はこの file を走らせ、
// 「TS の試験 test_gate_run.ts: run-guard: …」として数える。
//   Nothing is written into this repository: the gate is only asked, and every command it is shown stays a string. The mutation marks,
//   the measurement folders, HOME and the other repositories are made here. Two folders are made next to the repository (as the contract
//   test made them), for the relative cd from outside the tree
//   このリポジトリには何も書かない。門に聞くだけで、見せる命令は文字列のまま。変異の印・測定の置き場・HOME・別の repo はここで作る。
//   木の外からの相対の cd を試すため、2 つの folder をリポジトリの隣に作る（契約試験と同じ）
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, utimesSync,
  writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "run-guard.mts");
//   The repository's root, as the contract test's _REPO (not made real) / リポジトリの根（契約試験の _REPO と同じ。実体の道にはしない）
const REPO = resolve(PLUGIN, "..", "..");

//   A folder of our own for the state (the mutation marks), the ledger and HOME. **The gate reads the marks' glob when it is imported**
//   (MUT_GLOB = <state>/mutation-run*.txt), so the state is set first and stays; the marks in it are put and taken per check
//   状態（変異の印）・台帳・HOME の、自分だけの置き場。**印の glob は門を読み込むときに決まる**（MUT_GLOB）ので、状態の置き場は先に置いて変えない。
//   印は検査ごとに置き直す
const wk = realpathSync(mkdtempSync(join(tmpdir(), "rg-wk-")));
const MD = join(wk, "state");
const LOG = join(MD, "g.jsonl");
const HOME0 = join(wk, "home");
mkdirSync(MD, { recursive: true });
mkdirSync(HOME0, { recursive: true });
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = MD;
process.env.MAYNAE_GUARD_LOG = LOG;
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_LANG = "ja";
process.env.HOME = HOME0;
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = "t";
process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = "t@t";
//   No measurement folder and no threshold from the caller (the instrument checks give their own) /
//   呼び手の測定の置き場・閾値は読まない（計器の検査は自分で渡す）
delete process.env.MAYNAE_RUNS_DIR;
delete process.env.MAYNAE_RUN_STALE_MIN;
const made: string[] = [wk];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => Promise<void>;
type Mark = [string, number, string];
const { main, mutationPick } = await import(pathToFileURL(GATE).href) as
  { main: Main; mutationPick: (here: string | null, skip?: string | null, glob?: string) => Mark | null };

const git = (...a: string[]) => spawnSync("git", a, { encoding: "utf-8" });
const tmp = (prefix: string, dir = tmpdir()): string => { const d = mkdtempSync(join(dir, prefix)); made.push(d); return d; };

/** Call the gate in this process; what it printed. The body runs to its end before the first await, so only the gate's writes are
 *  caught. A throw fails the test (a throw is not a decision) /
 *  門をこの process で呼ぶ。刷った文。本体は最初の await より前に終わるので、拾うのは門の書いた文だけ。投げたら試験が落ちる（投げたのは判定ではない） */
async function call(d: Record<string, unknown>, env: Record<string, string> = {}): Promise<string> {
  let out = "";
  const keep: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) { keep[k] = process.env[k]; process.env[k] = v; }
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  let p: Promise<void> = Promise.resolve();
  try { p = main(d); } finally {
    process.stdout.write = write;
    for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  await p;
  return out;
}
const bash = (cwd: string, cmd: string, sid = "T-mm") =>
  ({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: sid, cwd, tool_input: { command: cmd } });
/** The contract test's _rg (the mutation face): a Bash command from cwd / 契約試験の _rg（変異の面）。cwd から Bash の命令を当てる */
const rg = (cwd: string, cmd: string, env: Record<string, string> = {}) => call(bash(cwd, cmd), env);
/** A writing tool with its path under key / 書く道具を、key に道を入れて当てる */
const rgTool = (cwd: string, tool: string, fp: string, key = "file_path") =>
  call({ hook_event_name: "PreToolUse", tool_name: tool, session_id: "T-mm", cwd, tool_input: { [key]: fp, content: "a" } });
const denied = (o: string) => o.includes("deny");

/** Put exactly these marks in the state folder (the others are taken away): [file name, content, mtime in seconds or none].
 *  The content is `<repo>\n<pid>\n`, as the runner writes it / 状態の置き場の印をこれだけにする（ほかは消す）。[file 名, 中身, mtime（秒）] */
function marks(...ms: [string, string, number?][]): void {
  for (const f of readdirSync(MD)) if (f.startsWith("mutation-run")) unlinkSync(join(MD, f));
  for (const [name, body, at] of ms) {
    writeFileSync(join(MD, name), body);
    if (at !== undefined) utimesSync(join(MD, name), at, at);
  }
}
const now = () => Date.now() / 1000;
/** **A live PID** (2026-08-30): run-guard reads the mark's PID, and a dead number is read as abandoned, so the check would test nothing /
 *  **生きている PID を書く**（2026-08-30）。死んだ番号だと「見捨てられた」と読まれ、検査が何も試さなくなる */
const live = (repo: string): [string, string] => ["mutation-run.txt", `${repo}\n${process.pid}\n`];

type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Row) : [];
/** A row's old name, as the contract test read it (evals/ledger_names.旧名) / 行の旧名（契約試験の読み方。ledger_names.旧名） */
const RULES = JSON.parse(readFileSync(join(PLUGIN, "evals", "rules.json"), "utf-8"))["_綴り"];
function dn(row: Row): unknown {
  if (row.rule === undefined || row.rule === null) return row.decision;
  const e = RULES["地点"][`${row.hook ?? ""}/${row.rule}`] ?? RULES["横断"][row.rule as string];
  if (!e) return row.decision;
  if (row.decision !== undefined && row.decision !== null && row.decision !== e.decision) return row.decision;
  return e["旧名"];
}

const GC = "git" + " commit -m x";      // **the words are built**: written raw, the Bash editing this test stops / 字を組み立てる
const GK = "git" + " checkout main";

// ---- **Writes during a mutation run are not stopped** (2026-11-20, Exit Zero 3 E part 2). The run takes one copy of the tree at its start
//   and reads nothing else (PRM-254), and on this Mac all 30 sampled stops of the mutation face were false, so the face went (PRM-99, 178,
//   180, 181 and 214 retired with owner's allow PROMISE). Its checks went with it; the mark's judgment (mutationPick) stays for ci_local's
//   overlap guard and is checked directly below
// ---- **変異試験の走行中の書き込みは止めない**（2026-11-20、Exit Zero 3 の E の 2 本目）。走行は走り始めに木の写しを 1 度だけ取り、ほかは読まない
//   （PRM-254）。この Mac で変異の面の止めを 30 件抜いて判じると、すべて空振りだったので、面を外した（PRM-99・178・180・181・214 はオーナーさんの
//   allow PROMISE で引退）。その検査も一緒に外した。印の判定（mutationPick）は ci_local の重なりの番人のために残し、下で直に確かめる
test("run-guard: 変異試験の走行中でも、走行中の木への書き込みと版の移動は止めない（走行は走り始めの写しで走る）", async () => {
  marks(live(REPO));
  const edit = await call({ hook_event_name: "PreToolUse", tool_name: "Edit", session_id: "T-mm", cwd: "/", tool_input: { file_path: join(REPO, "README.md") } });
  const bashW = await call(bash(REPO, "echo x > " + REPO + "/a.md"));
  const commit = await call(bash(REPO, GC));
  assert.ok(!denied(edit) && !denied(bashW) && !denied(commit), `edit=${edit.slice(0, 120)} bash=${bashW.slice(0, 120)} commit=${commit.slice(0, 120)}`);
  marks();
});
//   **The mark's judgment, directly** (moved from the gate's checks: PID, age, a reused number, a mark per repository) /
//   **印の判定を直に**（門を通した検査から移した: PID・古さ・番号の使い回し・リポジトリごとの印）
const GLOB = join(MD, "mutation-run*.txt");
const pick = (here: string, stale = 30): Mark | null => mutationPick(here, null, GLOB, stale);
const DEADPID = 2 ** 22 - 1;          // **a number that cannot exist** (over the PID limit) / **在りえない番号**（PID の上限を超える）
test("run-guard: mutationPick: 生きている PID の印は走行と見る・印が無ければ null", () => {
  marks(live(REPO));
  assert.equal(pick(REPO)?.[0], REPO);
  marks();
  assert.equal(pick(REPO), null);
});
test("run-guard: mutationPick: 印が閾値より古くても、PID が生きていて印より古ければ走行と見る（走行は 30 分未満、という想定の狭さ）", () => {
  marks(["mutation-run.txt", `${REPO}\n${process.pid}\n`, now() - 2]);
  assert.equal(pick(REPO, 0.01)?.[0], REPO, "10:14 に見捨てられ、走行が続く間その木は守られていなかった");
  marks();
});
test("run-guard: mutationPick: 印より若い番号・死んだ番号・在りえない番号は走行と見ない（番号の使い回し・落ちた走行）", () => {
  marks(["mutation-run.txt", `${REPO}\n${process.pid}\n`, now() - 90 * 60]);
  assert.equal(pick(REPO), null, "この過程は印（90分前）より若い");
  const dead = spawnSync("true").pid;
  assert.ok(dead, "子の PID が取れない");
  marks(["mutation-run.txt", `${REPO}\n${dead}\n`, now() - 90 * 60]);
  assert.equal(pick(REPO), null);
  marks(["mutation-run.txt", `${REPO}\n${DEADPID}\n`]);
  assert.equal(pick(REPO), null, `PID ${DEADPID} は在りえない。**印の PID を見ていない**`);
  marks();
});
test("run-guard: mutationPick: PID が読めない・PID を持たない印は mtime に任せる（新しければ走行、古ければ見捨てた）", () => {
  marks(["mutation-run.txt", `${REPO}\nnot-a-pid\n`]);
  assert.equal(pick(REPO)?.[0], REPO);
  marks(["mutation-run.txt", `${REPO}\n`]);
  assert.equal(pick(REPO)?.[0], REPO);
  marks(["mutation-run.txt", `${REPO}\nnot-a-pid\n`, now() - 90 * 60]);
  assert.equal(pick(REPO), null);
  marks(["mutation-run.txt", `${REPO}\n`, 0]);
  assert.equal(pick(REPO), null, "閾値が無いと、落ちた走行の印で作業が止まる");
  marks();
});
test("run-guard: mutationPick: 印はリポジトリごと。2 本が同時に走っても、cwd の木の印を先に返す", () => {
  const rb = tmp("otherrepo-");
  marks(["mutation-run-aaaaaaaaaaaa.txt", `${REPO}\n${process.pid}\n`], ["mutation-run-bbbbbbbbbbbb.txt", `${rb}\n${process.pid}\n`]);
  assert.equal(pick(REPO)?.[0], REPO, "1つのファイルに固定すると、**後から始めたほうが上書きする**");
  assert.equal(pick(rb)?.[0], rb);
  marks();
});

//   第1便 走行中にツリーが **7回**切り替わり、**2事例ぶんを捨てた** ／ 第4便 走行中に commit し、1走行の版が **2通り** → **機構にする**
const RGD = tmp("rg-runs-");
for (const [n, files] of [["live", ["conditions.txt"]], ["done", ["conditions.txt", "run.json"]], ["finals_x", ["a.txt"]]] as [string, string[]][]) {
  mkdirSync(join(RGD, n));
  for (const f of files) writeFileSync(join(RGD, n, f), f === "run.json" ? "{}" : "cond");   // finals_x: not a run / 走行ではない置き場
}
/** The contract test's _rg (the instrument face): no mutation mark, the measurement folder `runs` / 契約試験の _rg（計器の面）。変異の印は無し */
async function ins(cmd: string, runs: string, cwd: string, home?: string): Promise<string> {
  marks();
  const env: Record<string, string> = { MAYNAE_RUNS_DIR: runs };
  if (home) env.HOME = home;
  return call({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-rg", cwd, tool_input: { command: cmd } }, env);
}
//   **Only operations on the instrument's tree are stopped.** It stopped without looking at the cwd, so even a commit to `~/handoff`
//   stopped (2026-08-22, we stepped on it) → the destination is taken from three: `-C` / `cd` / the caller's `cwd`
//   **計器のツリーへの操作だけを止める。** cwd を見ずに止めていたので、`~/handoff` へのコミットまで止まった（2026-08-22）
const INSTR = realpathSync(join(PLUGIN, "..", ".."));
test("run-guard: **走行中は `git commit` を止める**（計器の版が動く）", async () => {
  assert.ok(denied(await ins(GC, RGD, INSTR)));
});
test("run-guard: 走行中は `git checkout` を止める", async () => {
  assert.ok(denied(await ins("cd " + INSTR + " && " + GK, RGD, "/tmp")));
});
test("run-guard: 走行中は `git merge` を止める", async () => {
  assert.ok(denied(await ins("git merge origin/main", RGD, INSTR)));
});
test("run-guard: **改行の後でも止める**（branch-guard で踏んだ形）", async () => {
  assert.ok(denied(await ins("true\n" + GC, RGD, INSTR)));
});
//   **The subcommand after git's head flags, and `GIT_WRITE`'s words, are read** (2026-10-01, ratchetreview's review). `MOVES` was 7
//   hand-written words and read only `-C`. The destination comes from the path in the flag (the cwd is outside the tree)
//   **git の頭の旗の先の下位命令と、`GIT_WRITE` の語も見る**（2026-10-01、ratchetreview の査読）。行き先は旗の中の道から拾う（cwd は木の外）
test("run-guard: **計器の門: git の頭の旗（`-C`・`-c`・`--git-dir`）の先の下位命令と、pull・stash も止める**（`git -C 計器 status` は通す）", async () => {
  const stop = ["git" + " -C " + INSTR + " pull", "git" + " -c a=b -C " + INSTR + " commit -m x",
    "git" + " --git-dir=" + INSTR + "/.git reset --hard", "git" + " -C " + INSTR + " stash"];
  for (const c of stop) assert.ok(denied(await ins(c, RGD, "/tmp")), `止めるはず: ${c}`);
  assert.ok(!denied(await ins("git" + " -C " + INSTR + " status", RGD, "/tmp")), "git -C 計器 status");
});
//   **Quotes are taken off the destination and variables solved** / `stash list` does not move the version (2026-10-01) /
//   **行き先の道の引用符を外し、変数をほどく** ／ `stash list` は版を動かさない（2026-10-01、ratchetreview の査読）
test("run-guard: **計器の門: 行き先の道の引用符を外し、変数をほどく**（`stash list` は通す）", async () => {
  for (const c of ["git" + ' -C "' + INSTR + '" pull', "git" + ' -C "$CLAUDE_PLUGIN_ROOT/../.." pull']) {
    assert.ok(denied(await ins(c, RGD, "/tmp")), `止めるはず: ${c}`);
  }
  assert.ok(!denied(await ins("git" + " -C " + INSTR + " stash list", RGD, "/tmp")), "stash list");
});
//   **Stops where the settings cannot be read** (2026-08-22, red only on CI). `plugin_trees()` reads `~/.claude/settings.json`; **CI has
//   none**. The set came out empty and this mechanism passed 5 cases silently: "no settings" and "nothing to stop" **had the same shape**
//   → the hook is always inside the instrument (`own_tree()`). **A fact, not a guess**
//   **設定が読めない環境でも止まること。**（2026-08-22、CI だけ赤になった）→ フックは必ず計器の中に在る（`own_tree()`）。**推測ではなく事実**
test("run-guard: **`~/.claude/settings.json` が無くても止める**（CI で丸ごと無効だった）", async () => {
  //   When the settings did not solve the instrument's place, it passed silently / 設定から計器の場所が解けないとき、黙って通していた
  const empty = tmp("rg-emptyhome-");
  assert.ok(denied(await ins(GC, RGD, INSTR, empty)), "設定から計器の場所が解けないとき、黙って通していた");
});
//   **Added in the move (a strengthening)**: the settings' side is read too. A repository named only by `~/.claude/settings.json` (an
//   enabled plugin's marketplace path) is the instrument, and a repository not named there is not. Without this, the check above passes
//   on own_tree alone and nothing shows that the settings are read at all
//   **移すときに足した（強めた）**: 設定の側も読むこと。`~/.claude/settings.json`（有効な plugin の marketplace の道）だけが名指す repo は計器で、
//   名指さない repo は計器でない。これが無いと、上の検査は own_tree だけで通り、設定を読んでいることを誰も見ていない
test("run-guard: **計器の門: `~/.claude/settings.json` が名指す plugin の木も計器と読む**（名指さない木は通す）", async () => {
  const other = realpathSync(tmp("rg-instr2-"));
  git("init", "-q", other);
  const plain = realpathSync(tmp("rg-plain-"));
  git("init", "-q", plain);
  const h = tmp("rg-sethome-");
  mkdirSync(join(h, ".claude"));
  writeFileSync(join(h, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "vicara@mk": true },
    extraKnownMarketplaces: { mk: { source: { source: "directory", path: other } } } }));
  assert.ok(denied(await ins(GC, RGD, other, h)), "設定が名指す木");
  assert.ok(!denied(await ins(GC, RGD, plain, h)), "設定が名指さない木");
});
test("run-guard: **版を動かさない git は通す**（偽陽性を出さない）", async () => {
  assert.ok(!denied(await ins("git status", RGD, INSTR)));
});
test("run-guard: `git push` は通す（版を動かさない。**branch-guard の担当**）", async () => {
  assert.ok(!denied(await ins("git" + " push", RGD, INSTR)));
});
test("run-guard: git でないものは通す", async () => {
  assert.ok(!denied(await ins("ls -la", RGD, INSTR)));
});
test("run-guard: **別の場所への commit は通す**（`~/handoff` を止めた実害から）", async () => {
  assert.ok(!denied(await ins(GC, RGD, "/tmp")));
});
//   **Any destination being the instrument stops** (seen as a union). `cd /tmp && …` from inside the instrument stops, since **a compound
//   command can come back to the instrument**. **A false stop costs a wait; a miss costs a run** (decided 2026-08-22)
//   **行き先のどれかが計器なら止める**（union で見る）。**偽陽性は待ち時間、偽陰性は走行1本。**（2026-08-22 に決めた）
test("run-guard: **計器の中から出す複合コマンドは、行き先が外でも止める**", async () => {
  assert.ok(denied(await ins("cd /tmp && " + GC, RGD, INSTR)));
});
//   **Silent once the run ends** / **走行が終わっていれば黙る**
test("run-guard: **走行が終わっていれば黙る**（run.json が在る／conditions.txt が無い）", async () => {
  const only = tmp("rg-done-");
  for (const [n, files] of [["done", ["conditions.txt", "run.json"]], ["finals_x", ["a.txt"]]] as [string, string[]][]) {
    mkdirSync(join(only, n));
    for (const f of files) writeFileSync(join(only, n, f), f === "run.json" ? "{}" : "cond");
  }
  assert.ok(!denied(await ins(GC, only, INSTR)));
});
//   **An abandoned run does not stop forever** / **見捨てられた走行で永久に止まらない**
test("run-guard: **見捨てられた走行では止めない**（1走行の最長は9.8分。閾値30分）", async () => {
  const st = tmp("rg-stale-");
  mkdirSync(join(st, "old"));
  writeFileSync(join(st, "old", "conditions.txt"), "cond");
  utimesSync(join(st, "old", "conditions.txt"), now() - 3600, now() - 3600);
  assert.ok(!denied(await ins(GC, st, INSTR)));
});
//   **No fall when the folder is missing** / **置き場が無くても落ちない**
test("run-guard: 測定の置き場が無ければ通す（**判定できないので止めない**）", async () => {
  assert.ok(!denied(await ins(GC, join(RGD, "nope"), INSTR)));
});

// ---- **run-guard's side: the `skip_pid` mark is not counted** (the mouth through which ci_local looks at the others, leaving out its own).
//   The real thing: mutationPick with the glob pointed at a temporary folder (from the ci_local overlap section; the other checks of that
//   section read ci_local and stay in the contract test)
// ---- **run-guard 側: `skip_pid` の印は数えない**（ci_local が自分を除いて見る口）。実物で（glob は一時の置き場を指す。ci_local の重なりの節から。
//   その節のほかの検査は ci_local を読むので契約試験に残す）
test("run-guard: **`skip_pid` の印は数えない**（ci_local が自分の印を除いて他を見るための口。既定 None は従来どおり）", () => {
  const d = tmp("ratchet-rgskip-");
  writeFileSync(join(d, "mutation-run-ci-x.txt"), `${d}\n${process.pid}\n`);   // a live PID older than the mark (this process) / 生きていて印より古い PID
  const glob = join(d, "mutation-run*.txt");
  const seen = mutationPick(null, null, glob);
  const skipped = mutationPick(null, String(process.pid), glob);
  assert.ok(seen !== null && seen[0] === d && seen[2] === String(process.pid) && skipped === null,
    `seen=${JSON.stringify(seen)} skipped=${JSON.stringify(skipped)}`);
});
