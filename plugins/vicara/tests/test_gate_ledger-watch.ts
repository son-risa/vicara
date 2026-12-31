// ledger-watch's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-10). The old section: "ledger-watch
// — when a guarded ledger changes without passing its gate, notice it after the tool and have it put back" (2026-10-19, pillar 2 of the
// gate analysis, first half).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload. One call still starts it
// from outside, for the stdin / stdout mouth, and reads the reason it printed.
// The names are the contract test's names as they were (each already holds "ledger-watch: "); the contract test runs this file and counts
// it as "TS の試験 test_gate_ledger-watch.ts: …".
// Left in the contract test: "every ledger row has a time to the second" (runs every gate), "a failed tool call goes only to the gates
// marked on_failure" (the entry and the registry; ledger-watch is named there as one of the marked ones), and the registry's count of the
// wiring (ledger-watch 4).
// ledger-watch の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-10）。旧い節は「ledger-watch —— 守る台帳が門を通らずに
// 変わったら、道具の後で気づいて戻させる」（2026-10-19、門の分析の柱 2 前半）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。標準入力・標準出力の口のために 1 回だけ外から起こし、
// 刷った止める理由の文面を読む。
// 名前は契約試験の名前のまま（どれも「ledger-watch: 」を既に含む）。契約試験はこの file を走らせ、「TS の試験 test_gate_ledger-watch.ts: …」として数える。
// 契約試験に残したもの: 「台帳の全行が秒までの時刻を持つ」（門を全部走らせる）、「道具が失敗した回は印の付いた門にしか配らない」（入口と registry。
// ledger-watch は印の付いた門の 1 つとして名が出るだけ）、registry の配線の本数（ledger-watch 4）。
//   The promise, anchor and card gates judge before the tool by the command's text, so a command with the name split up (51 times) and
//   `git checkout --ours "${P}ises.json"` (10-13) went through. A made-up repo (only the entry of the gate's core is put there) is set up
//   in a temporary folder, the gate is called directly, and the before / after of a tool, Stop and the head of the turn are hit
//   約束・錨・判定カードの門は道具の前に命令の文字で判じるので、名前を割った命令（51 回）や `git checkout --ours "${P}ises.json"`（10-13）が素通りした。
//   作り物の repo（門の芯の入口だけを置く）を一時の置き場に立て、本体を直に呼んで、道具の前・後・Stop・ターンの頭を当てる
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = join(PLUGIN, "..", "..");
const GATE = join(PLUGIN, "hooks", "ledger-watch.mts");

//   A folder of our own for the state, the ledger and HOME (git reads no one's config; no real .ratchet-ledger or state folder is
//   touched). The gate reads the env on each call (stateDir, logPath, CLAUDE_PROJECT_DIR, the card envs), so it is set first and the
//   ledger path is changed between sections as the old check did
//   状態・台帳・HOME の、自分だけの置き場（git は誰の設定も読まない。本物の .ratchet-ledger や状態の置き場に触れない）。門は呼ぶたびに env を読む
//   （stateDir・logPath・CLAUDE_PROJECT_DIR・カードの env）ので先に置き、旧い検査と同じく節の間で台帳の道を替える
const LWD = realpathSync(mkdtempSync(join(tmpdir(), "ratchet-lw-")));
//   Each set-up repo gets its own first commit: the same files, author and message made in the same second gave the same root commit, so two
//   tests' repos shared one repo's trusted contents (failed only on GitHub, 2026-11-20) / 用意する repo ごとに最初の commit を別にする。同じ file・作者・文を
//   同じ秒に作ると根の commit が同じになり、2 つの試験の repo が 1 つの repo の信じる中身を分け合った（GitHub でだけ落ちた、2026-11-20）
let lwSeq = 0;
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.MAYNAE_STATE_DIR = join(LWD, "st");
process.env.MAYNAE_GUARD_LOG = join(LWD, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(LWD, "gate");
process.env.XDG_STATE_HOME = LWD;
process.env.MAYNAE_LANG = "ja";
process.env.HOME = join(LWD, "home");
process.env.GIT_CONFIG_NOSYSTEM = "1";
for (const k of ["CLAUDE_PROJECT_DIR", "MAYNAE_CARDS", "MAYNAE_NOUSE", "MAYNAE_OBSERVE"]) delete process.env[k];
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(LWD, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => void;
const gateMod = await import(pathToFileURL(GATE).href) as { main: Main; WATCHED: Record<string, string>; RETIRED: Record<string, string> };
const { main } = gateMod;
const { stamp } = await import(pathToFileURL(join(PLUGIN, "hooks", "lib", "gate.mts")).href) as { stamp: () => string };

const LWR = join(LWD, "repo");      // the repo with the gate's core (watched) / 門の芯の在る repo（見張る）
const LWO = join(LWD, "other");     // a repo without the core and a same-named file outside the guarded places; not watched / 芯の無い repo（守る置き場の外に同名の file だけ。見ない）
const LWL = join(LWR, ".ratchet-ledger", "promises.json");
const LWT = join(LWD, "t.jsonl");
let lwN = 0;

type Row = Record<string, unknown>;
const lwGit = (args: string[], cwd = LWR) => spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8" });
function lwW(p: string, txt: string): void {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, txt, "utf-8");
}
const lwRead = (p: string): string => readFileSync(p, "utf-8");
/** The transcript as one line, the user's own words / 会話の記録を、利用者自身の発言 1 行だけにする */
const lwSaid = (txt: string) => lwW(LWT, JSON.stringify({ type: "user", message: { content: txt }, origin: { kind: "human" }, promptSource: "typed" }) + "\n");

function lwRows(): Row[] {
  const p = process.env.MAYNAE_GUARD_LOG!;
  return existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row) : [];
}

type RunOpts = { tool?: string; ti?: Row; tid?: string; cwd?: string; sid?: string; extra?: Row; outside?: boolean };
/** Call the gate with one event; what it printed. In this process unless outside (then node is started, stdin in and stdout out). A
 *  throw fails the test (a throw is not a decision) /
 *  門を 1 つの出来事で呼ぶ。刷った文。outside でなければこの process で（outside なら node で起こし、標準入力から入れ標準出力から出す）。投げたら試験が落ちる */
function lwRun(ev: string, o: RunOpts = {}): string {
  const pl: Row = { hook_event_name: ev, session_id: o.sid ?? "T-lw", cwd: o.cwd ?? LWR, transcript_path: LWT };
  if (o.tool) Object.assign(pl, { tool_name: o.tool, tool_input: o.ti ?? {}, tool_use_id: o.tid ?? null });
  Object.assign(pl, o.extra ?? {});
  if (o.outside) {
    const r = spawnSync("node", [GATE], { input: JSON.stringify(pl), encoding: "utf-8", env: { ...process.env }, timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(pl); } finally { process.stdout.write = write; }
  return out;
}

/** Before the tool → the actual rewrite (act) → after the tool. [what after printed, the rules of after's ledger rows] /
 *  道具の前 → 実際の書き換え（act）→ 道具の後。[後の出力, 後の台帳の rule の並び] */
function lwCall(tool: string, ti: Row, act: () => unknown, o: { cwd?: string; sid?: string; outside?: boolean } = {}): [string, unknown[]] {
  lwN += 1;
  const tid = `toolu_lw${lwN}`;
  const n0 = lwRows().length;
  lwRun("PreToolUse", { tool, ti, tid, cwd: o.cwd, sid: o.sid });
  act();
  const r = lwRun("PostToolUse", { tool, ti, tid, cwd: o.cwd, sid: o.sid, outside: o.outside });
  return [r, lwRows().slice(n0).filter((x) => x.event === "PostToolUse").map((x) => x.rule)];
}

/** One row of the gate (promise-guard) passing a rewrite of the ledger (the same form the real gate writes before the tool) /
 *  門（promise-guard）が台帳への書き換えを通した記録を 1 行置く（実際の門が道具の前に書く行と同じ形） */
function lwGateRow(tool: string, sid = "T-lw", rule = "promise_add"): void {
  const p = process.env.MAYNAE_GUARD_LOG!;
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify({ at: stamp(), event: "PreToolUse", session: sid, hook: "promise-guard", decision: "pass",
    rule, tool, file: ".ratchet-ledger/promises.json" }) + "\n", { flag: "a" });
}

const blocked = (out: string) => out.includes('"block"');
const sha256 = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const pendingOf = (p: string): Record<string, Row> => ((JSON.parse(lwRead(p)) as Row).pending ?? {}) as Record<string, Row>;
const stateOf = (sid: string) => join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid, "state.json");
const cut = (s: string, n: number) => JSON.stringify(s.slice(0, n));

for (const d of [LWR, LWO]) {
  mkdirSync(d, { recursive: true });
  lwGit(["init", "-q", "-b", "main"], d);
  lwGit(["config", "user.email", "x@y"], d);
  lwGit(["config", "user.name", "x"], d);
}
lwW(join(LWR, "packages", "core", "bin", "promise-gate.ts"), "// core\n");
lwW(LWL, '{"v": 1}\n');
lwGit(["add", "-A"]);
lwGit(["commit", "-qm", "v1"]);
lwW(join(LWO, "data", "promises.json"), '{"v": 1}\n');
lwSaid("続けて");
lwRun("UserPromptSubmit");

//   (1) Rewrite with a command that splits the name → stop. Stop stops once more, a re-entry does not. Putting the content back passes.
//   The first after-tool call is the one started **from outside, through the mouth** (stdin in, stdout out, by node as Claude Code
//   starts it); the reason is read, so a crash is not taken for the decision
//   ① 名前を割った命令で書き換える → 止める。Stop でもう 1 回止め、再入では止めない。前の中身に戻せば通す。
//   最初の道具の後は**外から、口を通して**起こす（標準入力から入れ、標準出力から出す。Claude Code と同じく node で）。落ちたのを判定と取り違えないよう理由を読む
const lwSplit = "P=prom; python3 -c \"open('.ratchet-ledger/'+'$P'+'ises.json','w').write('{}')\"";
const [lw1, lw1r] = lwCall("Bash", { command: lwSplit }, () => lwW(LWL, "{}\n"), { outside: true });
const lw1s = lwRun("Stop");
const lw1re = lwRun("Stop", { extra: { stop_hook_active: true } });
const [lw1b, lw1br] = lwCall("Bash", { command: "git checkout -- ." }, () => lwW(LWL, '{"v": 1}\n'));
const lw1s2 = lwRun("Stop");
//   The record of an Edit that passed its gate just before does not let a following Bash rewrite through (the gate's record has no call
//   id, so the tool tells them apart). The record is put after the snapshot (put before, on a heavy machine it took over 1 s to the
//   snapshot, the record fell outside the window and it stopped even without telling the tools apart. 10-27)
//   直前の Edit が門を通った記録で、続く Bash の書き換えを通さない（門の記録は呼び出しの id を持たないので、道具で分ける）。
//   記録は控えの後に置く（前に置くと、重い機械で控えまで 1 秒を超え、記録が幅の外に出て道具で分けなくても止まった。10-27）
const [lw1c, lw1cr] = lwCall("Bash", { command: lwSplit }, () => { lwGateRow("Edit"); lwW(LWL, '{"v": 0}\n'); });
lwW(LWL, '{"v": 1}\n');
lwCall("Bash", { command: "true" }, () => null);

//   (2) git checkout rewrites the ledger without moving HEAD (the form of 10-13) → stop
//   ② git checkout で、HEAD を動かさずに台帳を書き換える（10-13 の形）→ 止める
lwW(LWL, '{"v": 1, "add": 2}\n');   // a promise added through the gate, not yet committed (a stand-in) / 門を通って足した、まだ commit していない約束（の代わり）
lwRun("UserPromptSubmit");
const [lw2, lw2r] = lwCall("Bash", { command: 'git checkout --ours "${P}ises.json"' },
  () => lwGit(["checkout", "--", ".ratchet-ledger/promises.json"]));
lwW(LWL, '{"v": 1, "add": 2}\n');
lwCall("Bash", { command: "true" }, () => null);

//   (3) An Edit that passed its gate, the user's allow word, a git operation that moved HEAD → do not stop
//   ③ 門を通った Edit・利用者の allow の語・HEAD を動かした git の操作 → 止めない
lwGit(["add", "-A"]);
lwGit(["commit", "-qm", "v2"]);
lwRun("UserPromptSubmit");
const [lw3a, lw3ar] = lwCall("Edit", { file_path: LWL }, () => { lwGateRow("Edit"); lwW(LWL, '{"v": 1, "add": 3}\n'); });
lwSaid("allow PROMISE");
const [lw3b, lw3br] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 1, "add": 4}\n'));
lwSaid("続けて");
lwGit(["commit", "-qam", "v3"]);
lwGit(["checkout", "-qb", "b2"]);
lwW(LWL, '{"v": 9}\n');
lwGit(["commit", "-qam", "b2"]);
lwGit(["checkout", "-q", "main"]);
//   b2 is made before this turn: a commit made in the turn passes only with a content a gate let through (2026-11-20) /
//   b2 はこのターンの前に作る: ターンの中で作った commit は、門が通した中身のときだけ通す（2026-11-20）
lwRun("UserPromptSubmit");
const [lw3c, lw3cr] = lwCall("Bash", { command: "git checkout b2" }, () => lwGit(["checkout", "-q", "b2"]));

//   (3b) Write the ledger and commit in the same command (HEAD moves, but the content is not in the commit from before the tool) → stop.
//   Putting it back passes
//   ③b 同じ命令の中で台帳を書いて commit する（HEAD は動くが、中身は道具の前の commit に無い）→ 止める。戻せば通す
const [lw3d, lw3dr] = lwCall("Bash", { command: 'P=prom; echo {} > "${P}ises.json"; git commit -qam x' },
  () => { lwW(LWL, '{"v": 8}\n'); lwGit(["commit", "-qam", "x"]); });
const [lw3e, lw3er] = lwCall("Bash", { command: "git reset --hard HEAD~1" }, () => lwGit(["reset", "-q", "--hard", "HEAD~1"]));

//   (3c) Pass on an allow word the user sent in the middle of the turn (attachment queued_command, origin kind human) and on one before a
//   compaction summary in the middle of the turn. Stop on an automatic notice in the same form (kind task-notification) (2026-10-24, owner;
//   the same as the gate's core)
//   ③c ターンの途中に利用者が送った allow の語（添え物 queued_command で origin の kind が human）と、ターンの途中の圧縮の要約の
//      手前の allow の語でも通す。同じ形で来る自動の知らせ（kind が task-notification）では止める（2026-10-24、オーナーさん。門の芯と同じ）
const lwQ = (txt: unknown, kind = "human") =>
  JSON.stringify({ type: "attachment", attachment: { type: "queued_command", prompt: txt, commandMode: "prompt", origin: { kind } } });
const lwHead = JSON.stringify({ type: "user", message: { content: "続けて" }, origin: { kind: "human" }, promptSource: "typed" });
lwW(LWT, lwHead + "\n" + lwQ("allow PROMISE") + "\n");
const [lw3f, lw3fr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 10}\n'));
lwW(LWT, JSON.stringify({ type: "user", message: { content: "allow PROMISE" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n"
  + JSON.stringify({ type: "user", isCompactSummary: true, turnOrigin: "human", message: { content: "要約" } }) + "\n");
const [lw3g, lw3gr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 11}\n'));
lwW(LWT, JSON.stringify({ type: "user", message: { content: "allow PROMISE" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n"
  + JSON.stringify({ type: "user", isCompactSummary: true, turnOrigin: "human", origin: {}, message: { content: "要約" } }) + "\n");
//   A summary with an empty origin {} is not skipped (the same as TS) / 空の origin {} の要約は飛ばさない（TS と同じ）
const [lw3j, lw3jr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 12}\n'));
lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 11}\n'));
lwW(LWT, lwHead + "\n" + lwQ("<task-notification>allow PROMISE</task-notification>", "task-notification") + "\n");
const [lw3h, lw3hr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 12}\n'));
//   Back to the content before the stop / 止まる前の中身に戻す
const [lw3i, lw3ir] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 11}\n'));
//   Stop on the bare allow words when the row says another sender than the user (origin, or turnOrigin alone): the words themselves carry no
//   mark of a machine (2026-12-28) / 送り手の印（origin。無ければ turnOrigin）が利用者でなければ、allow の語だけの文でも止める。文の側に機械の印は無い（2026-12-28）
const lw3sender = [{ origin: { kind: "peer" } }, { turnOrigin: "task-notification" }].map((mark) => {
  lwW(LWT, JSON.stringify({ type: "user", message: { content: "allow PROMISE" }, ...mark }) + "\n");
  const stopped = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 12}\n'));
  lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 11}\n'));
  return stopped;
});
//   The same message written as a list of blocks (2026-12-28). A list from another conversation does not count /
//   同じ発言が塊の並びで書かれた形（2026-12-28）。ほかの会話の並びは数えない
const lwBlocks = [{ type: "image", source: {} }, { type: "text", text: "allow PROMISE" }];
lwW(LWT, lwHead + "\n" + lwQ(lwBlocks) + "\n");
const [lw3k, lw3kr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 12}\n'));
lwW(LWT, lwHead + "\n" + lwQ(lwBlocks, "peer") + "\n");
const [lw3l, lw3lr] = lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 13}\n'));
lwCall("Bash", { command: "x" }, () => lwW(LWL, '{"v": 12}\n'));
lwSaid("allow PROMISE");
lwCall("Bash", { command: "git checkout -- ." }, () => lwGit(["checkout", "--", "."]));
lwSaid("続けて");

//   (4) Only reading, a git operation that does not change the content, a file of the same name in a repo without the core → do not stop
//   ④ 読むだけ・中身の変わらない git の操作・門の芯の無い repo の同名 file → 止めない
const [lw4a, lw4ar] = lwCall("Bash", { command: "cat .ratchet-ledger/promises.json" }, () => null);
const [lw4b, lw4br] = lwCall("Bash", { command: "git add -A && git status" }, () => { lwGit(["add", "-A"]); lwGit(["status"]); });
const [lw4c, lw4cr] = lwCall("Bash", { command: `cd ${LWO} && echo x` },
  //   A same-named file outside the guarded places: a repo holding a ledger at a guarded place is watched even without the core (2026-11-22) /
  //   守る置き場の外の同名 file。守る置き場に台帳を持つ repo は、芯が無くても見張る（2026-11-22）
  () => lwW(join(LWO, "data", "promises.json"), "x\n"), { cwd: LWO });
const lw4s = lwRun("Stop", { cwd: LWO });

//   (5) A ledger changed outside the tool window (a command run in the background, say) is found at Stop; a change between turns (the
//   user's hand) is not counted
//   ⑤ 道具の窓の外で変わった台帳（後ろで走らせた命令など）を Stop で見つけ、ターンの間の変化（利用者の手）は数えない
lwGit(["checkout", "-q", "main"]);
//   The earlier sections' gate records (rows of the same second) must not be read as the reason for a change outside the window
//   前の節の門の記録（同じ秒に書いた行）を、窓の外の変化の理由に読ませない
process.env.MAYNAE_GUARD_LOG = join(LWD, "g5.jsonl");
lwRun("UserPromptSubmit");
lwCall("Bash", { command: "true" }, () => null);
lwW(LWL, '{"v": 5}\n');   // a rewrite outside the tool window / 道具の窓の外の書き換え
const lw5a = lwRun("Stop");
lwW(LWL, lwGit(["show", "HEAD:.ratchet-ledger/promises.json"]).stdout);
lwCall("Bash", { command: "true" }, () => null);
lwRun("Stop");
lwW(LWL, '{"v": 6}\n');   // the user's hand between turns / ターンとターンの間の、利用者の手の書き換え
lwRun("UserPromptSubmit");
const lw5b = lwRun("Stop");

//   (7) When the whole worktree is removed (`git worktree remove`), the guarded file inside going away is not counted as a change. The
//   content is in a commit; there is nothing to put back (2026-10-20: cleaning up worktrees after a merge stopped 16 files as "changed
//   without passing the gate"). When only the file goes and the worktree stays, it stops as before
//   ⑦ 作業木ごと消した（`git worktree remove`）ときは、中の守る file が無くなっても変わったと数えない。中身は commit に在り、戻すものが無い
//     （2026-10-20、合流の後に作業木を片づけたら 16 本を「門を通らずに変わった」と止めた）。作業木が残ったまま file だけ消えたら今どおり止める
process.env.MAYNAE_GUARD_LOG = join(LWD, "g7.jsonl");
const LWW = join(LWD, "wt");
lwGit(["worktree", "add", "-q", "-b", "wt7", LWW, "main"]);
lwRun("UserPromptSubmit");
const [lw7a, lw7ar] = lwCall("Bash", { command: `rm ${LWW}/.ratchet-ledger/promises.json` },
  () => unlinkSync(join(LWW, ".ratchet-ledger", "promises.json")));
lwGit(["checkout", "--", ".ratchet-ledger/promises.json"], LWW);
lwCall("Bash", { command: `git -C ${LWW} checkout -- .` }, () => null);
const lw7a2 = lwRun("Stop");
lwRun("UserPromptSubmit");
const [lw7b, lw7br] = lwCall("Bash", { command: `git worktree remove --force ${LWW}` },
  () => lwGit(["worktree", "remove", "--force", LWW]));
const lw7s = lwRun("Stop");

//   A guarded file off the list (a mouth gone when its gate moved to TS) left in the record can be let go by its original group's word
//   (2026-10-26: the copy's analogy-guard.py could not be let go by any word)
//   一覧から外れた守る file（門を TS へ移して消えた口）が記録に残ったとき、元の組の語で外せる（2026-10-26、写しの analogy-guard.py がどの語でも外れなかった）
const lw8r = realpathSync(LWR);
const lw8a = join(lw8r, "plugins", "vicara", "hooks", "analogy-guard.py");   // in RETIRED (group analogy) / RETIRED に在る（組は analogy）
const lw8b = join(lw8r, "x", "gone.json");                                     // the group left in the record (promise) / 記録に組を残した（組は promise）
const lw8c = join(lw8r, "y", "old.json");                                      // the group left in the record (anchor; its word shows in the notice) / 記録に組を残した（組は anchor。知らせの文に語が出る）
const nowS = () => Date.now() / 1000;
lwW(join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", "T-lw8", "state.json"), JSON.stringify({
  pending: { [lw8a]: { before: "x", tool: "Bash", t: nowS() },
    [lw8b]: { before: "y", tool: "Bash", t: nowS(), grp: "promise" },
    [lw8c]: { before: "z", tool: "Bash", t: nowS(), grp: "anchor" } },
  seen: {}, roots: [lw8r], heads: {} }));
lwSaid("allow PROMISE");
const lw8s1 = lwRun("Stop", { sid: "T-lw8" });
const lw8n = lwRows().length;
lwSaid("allow CARD allow ANCHOR");
const lw8s2 = lwRun("Stop", { sid: "T-lw8" });
const lw8rows = lwRows().slice(lw8n).filter((x) => x.session === "T-lw8").map((x) => x.rule);
lwSaid("続けて");
//   The two places that write the group into the record (after the tool, and Stop's outside-the-window) are called for real
//   記録に組を書く 2 か所（道具の後・Stop の窓の外）を、実際に呼んで確かめる
const lw9b = lwRead(LWL);
const lw9st = stateOf("T-lw9");
const realLWL = realpathSync(LWL);
lwCall("Bash", { command: "true" }, () => null, { sid: "T-lw9" });
lwW(LWL, '{"v": 9}\n');
lwRun("Stop", { sid: "T-lw9" });
const lw9g1 = pendingOf(lw9st)[realLWL]?.grp;
lwW(LWL, lw9b);
const lw9s = lwRun("Stop", { sid: "T-lw9" });   // Stop after putting it back outside the window / 窓の外で戻した後の Stop
const lw9p = { ...pendingOf(lw9st) };
lwCall("Bash", { command: "true" }, () => lwW(LWL, '{"v": 8}\n'), { sid: "T-lw9" });
const lw9g2 = pendingOf(lw9st)[realLWL]?.grp;
lwW(LWL, lw9b);
lwRun("Stop", { sid: "T-lw9" });

//   A mouth taken off the list (RETIRED) left in the record as "cards" can be let go by its original group's word (2026-11-05, the copy
//   sync of #252: the after-tool watch wrote every file off the list as "cards", and allow ANCHOR did not let it go). Without the word it
//   stops, and the notice shows allow ANCHOR
//   記録に「cards」と残った一覧から外した口（RETIRED）は、元の組の語で外せる（2026-11-05、#252 の写しの同期。道具の後の見張りが
//     一覧に無い file をすべて「cards」と書き、allow ANCHOR でも外れなかった）。語が無ければ止め、知らせに allow ANCHOR が出る
const lw12a = join(lw8r, "plugins", "vicara", "hooks", "anchor-guard.py");
const lw12st = stateOf("T-lw12");
lwW(lw12st, JSON.stringify({ pending: { [lw12a]: { before: "x", tool: "Bash", t: nowS(), grp: "cards" } }, seen: {}, roots: [lw8r], heads: {} }));
lwSaid("続けて");
const lw12s1 = lwRun("Stop", { sid: "T-lw12" });
lwSaid("allow ANCHOR");
const lw12s2 = lwRun("Stop", { sid: "T-lw12" });
lwSaid("続けて");
const lw12p = { ...pendingOf(lw12st) };

//   A mouth off the list found after the tool (a RETIRED .py only in the snapshot) is judged by its original group too (2026-11-05, after
//   the copy sync of #252: after the tool, a file off the list was taken as "cards", stopped even with the same turn's allow ANCHOR, and
//   the record's group became cards). The snapshot is put by hand in the form the before-tool gate writes (lwCall calls before and after
//   with the same list, so it does not reach a file off the list)
//   道具の後で見つけた一覧に無い口（控えにだけ在る RETIRED の .py）も、元の組で判じる（2026-11-05、#252 の写しの同期の後。
//     道具の後は一覧に無い file を「cards」と決め打ちし、同じターンの allow ANCHOR でも止め、記録の組も cards になった）。
//     控えは道具の前の門が書く形を手で置く（lwCall は前後を同じ一覧で呼ぶので、一覧に無い file に届かない）
const lw13r = join(LWD, "repo13");
lwW(join(lw13r, "packages", "core", "bin", "anchor-gate.ts"), "//\n");
const lw13a = join(lw13r, "plugins", "vicara", "hooks", "anchor-guard.py");
lwW(lw13a, "old\n");
lwGit(["init", "-q", "-b", "main"], lw13r);
lwGit(["config", "user.email", "x@y"], lw13r);
lwGit(["config", "user.name", "x"], lw13r);
lwGit(["add", "-A"], lw13r);
lwGit(["commit", "-qm", "v1"], lw13r);

/** Put the RETIRED mouth in the snapshot (the before-tool form), rewrite its content to txt, then call after the tool.
 *  [stopped, the record's group] / 控え（道具の前の形）に RETIRED の口を置き、中身を txt に書き換えてから道具の後を呼ぶ。[止めたか, 記録の組] */
function lw13post(sid: string, word: string, txt: string): [boolean, unknown] {
  lwSaid(word);
  const d = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid);
  const h0 = sha256(readFileSync(lw13a));
  const hd = lwGit(["rev-parse", "HEAD"], lw13r).stdout.trim();
  const refs = [...new Set(lwGit(["for-each-ref", "--format=%(objectname)"], lw13r).stdout.split(/\s+/).filter(Boolean))].sort();
  lwW(join(d, "snap-toolu_lw13.json"), JSON.stringify({
    t: nowS(), tool: "Bash", files: { [lw13a]: h0 }, heads: { [lw13r]: hd }, refs: { [lw13r]: refs }, roots: [lw13r] }));
  lwW(lw13a, txt);
  const r = lwRun("PostToolUse", { tool: "Bash", ti: { command: "x" }, tid: "toolu_lw13", cwd: lw13r, sid });
  const st = JSON.parse(lwRead(join(d, "state.json"))) as Row;
  return [blocked(r), ((st.pending ?? {}) as Record<string, Row>)[lw13a]?.grp ?? null];
}
const lw13b = lw13post("T-lw13b", "allow ANCHOR", "new\n");
lwW(lw13a, "old\n");
const lw13c = lw13post("T-lw13c", "続けて", "new2\n");
lwW(lw13a, "old\n");
lwSaid("続けて");

//   A ledger changed outside the window after it was last seen and before the tool is found after the tool, and waits to be put back to
//   what was last seen (outside A→X, the tool X→Y, outside Y→X: A→X stopped nowhere. In the 10-27 review)
//   前に見た後・道具の前に窓の外で変わっていた台帳は、道具の後で見つけ、前に見た中身へ戻すのを待つ（窓の外で A→X・道具で X→Y・窓の外で Y→X と戻すと、
//   A→X がどこでも止まらなかった。10-27 の査読の中）
const lw10a = lwRead(LWL);
const lw10st = stateOf("T-lw10");
lwRun("UserPromptSubmit", { sid: "T-lw10" });
lwW(LWL, '{"v": 10}\n');   // outside the window A→X / 窓の外で A→X
const [lw10c, lw10cr] = lwCall("Bash", { command: "true" }, () => lwW(LWL, '{"v": 11}\n'), { sid: "T-lw10" });   // the tool X→Y / 道具で X→Y
lwW(LWL, '{"v": 10}\n');   // outside the window Y→X / 窓の外で Y→X
const lw10s1 = lwRun("Stop", { sid: "T-lw10" });
const lw10b = pendingOf(lw10st)[realLWL]?.before;
lwW(LWL, lw10a);
const lw10s2 = lwRun("Stop", { sid: "T-lw10" });
//   Negative control: when the tool put the outside change back, it does not stop / 陰性対照: 窓の外の変化を道具が元に戻したなら止めない
lwRun("UserPromptSubmit", { sid: "T-lw10" });
lwW(LWL, '{"v": 12}\n');
const [lw10d] = lwCall("Bash", { command: "true" }, () => lwW(LWL, lw10a), { sid: "T-lw10" });
const lw10s3 = lwRun("Stop", { sid: "T-lw10" });
//   The same form when the tool is an Edit passing its gate (the current call's gate record used to let the outside change through too),
//   and a file not there when last seen (made outside the window)
//   同じ形で、道具が門を通る Edit のとき（今の呼び出しの門の記録で窓の外の変化まで通していた）と、前に見たとき無かった file（窓の外で作った）
lwRun("UserPromptSubmit", { sid: "T-lw10" });
lwW(LWL, '{"v": 13}\n');
lwCall("Edit", { file_path: LWL }, () => { lwGateRow("Edit", "T-lw10"); lwW(LWL, '{"v": 14}\n'); }, { sid: "T-lw10" });
lwW(LWL, '{"v": 13}\n');
const lw10e = lwRun("Stop", { sid: "T-lw10" });
lwW(LWL, lw10a);
lwRun("Stop", { sid: "T-lw10" });
unlinkSync(LWL);
lwRun("UserPromptSubmit", { sid: "T-lw10" });
lwW(LWL, '{"v": 15}\n');
lwCall("Bash", { command: "true" }, () => lwW(LWL, '{"v": 16}\n'), { sid: "T-lw10" });
lwW(LWL, '{"v": 15}\n');
const lw10f = lwRun("Stop", { sid: "T-lw10" });
unlinkSync(LWL);
const lw10g = lwRun("Stop", { sid: "T-lw10" });
lwW(LWL, lw10a);
lwRun("UserPromptSubmit", { sid: "T-lw10" });

//   (8) Rebasing a branch where both the main line and the branch added promises makes a ledger in neither history (2026-10-20, owner's
//   approval). A content that is the union of the cards of the HEAD before and the base it was put onto passes. Changing a card's text in
//   the same command, or dropping a card on both sides, stops
//   ⑧ 本線と枝の両方が約束を足した枝を rebase すると、どちらの歴史にも無い台帳ができる（2026-10-20、オーナーさんの承認）。
//     中身が前の HEAD と載せ直した先のカードの寄せ集めなら通す。同じ命令の中でカードの文を変えた形・両側に在るカードを落とした形は止める
process.env.MAYNAE_GUARD_LOG = join(LWD, "g8.jsonl");
const LWU = join(LWD, "union");
const LWUL = join(LWU, ".ratchet-ledger", "promises.json");
mkdirSync(LWU);
for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"]]) lwGit(a, LWU);
lwW(join(LWU, "packages", "core", "bin", "promise-gate.ts"), "// core\n");

/** The set-up commits are made at a past time (a real branch's commits are made before the turn too. When the time fell in the same
 *  second as the tool, putting it back was read as "a commit made in the same command" and stopped, up to Stop on GitHub. 2026-10-22) /
 *  下準備の commit は過去の時刻で作る（実際の枝の commit もターンより前にできている。時刻が道具と同じ 1 秒に入ると、
 *  戻した操作を「同じ命令の中で作った commit」と見て止め、GitHub で Stop まで止まった。2026-10-22） */
function lw8Commit(...a: string[]) {
  const old = "2026-10-01T00:00:00+0900";
  return spawnSync("git", ["-C", LWU, "commit", ...a], { encoding: "utf-8", env: { ...process.env, GIT_COMMITTER_DATE: old, GIT_AUTHOR_DATE: old } });
}
//   Written as Python's json.dumps(indent=1, ensure_ascii=False) writes it / Python の json.dumps(indent=1, ensure_ascii=False) と同じ形で書く
const lw8Put = (cards: Row) => lwW(LWUL, JSON.stringify(cards, null, 1) + "\n");
const lw8Base = (): Record<string, any> => ({ _schema: 2, _modules: { m1: "a" },
  "PRM-1": { text: "one", module: "m1" }, "PRM-2": { text: "two", module: "m1" },
  "PRM-3": { text: "three", module: "m1" }, "PRM-4": { text: "four", module: "m1" } });

lw8Put(lw8Base());
lwGit(["add", "-A"], LWU);
lw8Commit("-qm", "base");
lwGit(["checkout", "-qb", "feat"], LWU);
const lw8F = lw8Base();
lw8F["PRM-6"] = { text: "six", module: "m1" };   // the branch adds at the end / 枝が末尾に足す
lw8Put(lw8F);
lw8Commit("-qam", "feat");
const lw8Feat = lwGit(["rev-parse", "HEAD"], LWU).stdout.trim();
lwGit(["checkout", "-q", "main"], LWU);
const lw8M: Record<string, any> = { _schema: 2, _modules: { m0: "z", m1: "a" }, "PRM-5": { text: "five", module: "m0" } };
for (const [k, v] of Object.entries(lw8Base())) if (k.startsWith("PRM-")) lw8M[k] = v;   // the main line adds at the head / 本線が頭に足す
lw8Put(lw8M);
lw8Commit("-qam", "main");
lwGit(["checkout", "-q", "feat"], LWU);
lwRun("UserPromptSubmit", { cwd: LWU });

/** Rebase, and if edit is given, rewrite the ledger in the same command and amend the commit /
 *  rebase して、edit があれば同じ命令の中で台帳を書き換えて commit を直す */
function lw8Rebase(edit?: (c: Record<string, any>) => void): [string, unknown[]] {
  return lwCall("Bash", { command: "git rebase main" }, () => {
    lwGit(["rebase", "-q", "main"], LWU);
    if (edit) {
      const c = JSON.parse(lwRead(LWUL)) as Record<string, any>;
      edit(c);
      lw8Put(c);
      lwGit(["commit", "-q", "--amend", "-a", "--no-edit"], LWU);
    }
  }, { cwd: LWU });
}
/** Put the branch back to before the rebase (clears the files waiting to be put back) / 枝を rebase の前に戻す（戻すのを待つ file を片づける） */
function lw8Back(): void {
  lwCall("Bash", { command: "git reset --hard feat@{1}" }, () => lwGit(["reset", "-q", "--hard", lw8Feat], LWU), { cwd: LWU });
  lwRun("UserPromptSubmit", { cwd: LWU });
}
const [lw8a2, lw8ar] = lw8Rebase();
const lw8aNew = JSON.parse(lwRead(LWUL)) as Row;
lw8Back();
const [lw8b2, lw8br] = lw8Rebase((c) => { c["PRM-1"].text = "one, rewritten"; });
lw8Back();
const [lw8c2, lw8cr] = lw8Rebase((c) => { delete c["PRM-2"]; });
lw8Back();
const lw8s = lwRun("Stop", { cwd: LWU });

//   **A lock left behind is taken over** (2026-11-03, review high-1 after moving to TS). A lock whose holder pid looks alive (a reused pid,
//   EPERM, an empty pid) not taken over makes later gates wait until dispatch kills them at 10 s and lets the call through, so the gate is
//   off for the rest of the session. A lock older than 15 s is taken over
//   **残った鍵は引き取る**（2026-11-03、TS に移した後の査読の高-1）。持ち主の pid が生きて見える鍵（使い回された pid・EPERM・空の pid）を
//   引き取らないと、後の門が待つ間に dispatch に 10 秒で打ち切られて通り、そのセッションの間ずっと門が外れる。15 秒より古い鍵は引き取る
const lwLk = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", "T-lwlock", "lock.d");
mkdirSync(lwLk, { recursive: true });
writeFileSync(join(lwLk, "pid"), "1");
utimesSync(lwLk, nowS() - 60, nowS() - 60);
const lwT0 = Date.now();
lwRun("UserPromptSubmit", { sid: "T-lwlock" });
const lwDt = (Date.now() - lwT0) / 1000;
const lwLkLeft = existsSync(lwLk);

// ---- the checks, in the old order / 検査（旧い順） ----

test("**ledger-watch: 名前を割った命令で守る台帳が変わったら、道具の後で止め、前の中身に戻せば通す**"
  + "（Stop でも戻っていなければもう 1 回止め、再入では止めない。直前に門を通った別の道具の記録では通さない）", () => {
  const detail = `書き換え=${cut(lw1, 80)} ${JSON.stringify(lw1r)} ／ Stop=${cut(lw1s, 60)} ／ 再入=${cut(lw1re, 60)} ／ 戻した=${cut(lw1b, 60)} ${JSON.stringify(lw1br)} ／ `
    + `戻した後の Stop=${cut(lw1s2, 60)} ／ Edit の門の記録の後の Bash=${cut(lw1c, 60)} ${JSON.stringify(lw1cr)}`;
  //   The outside call: the JSON of the mouth and its reason (a crash closing is not the gate's decision) /
  //   外から起こした回: 口の JSON と理由（落ちたときの閉じ方は門の判定ではない）
  const o = JSON.parse(lw1 || "{}");
  assert.ok(o.decision === "block" && String(o.reason ?? "").includes("門を通らずに変わりました"), detail);
  assert.ok(blocked(lw1) && JSON.stringify(lw1r) === '["unwatched_change"]' && lw1.includes("promises.json")
    && blocked(lw1s) && !blocked(lw1re)
    && !blocked(lw1b) && JSON.stringify(lw1br) === '["restored"]' && !blocked(lw1s2)
    && blocked(lw1c) && JSON.stringify(lw1cr) === '["unwatched_change"]', detail);
});

test('**ledger-watch: git checkout で HEAD を動かさずに台帳を書き換えたら止める**（`git checkout --ours "${P}ises.json"` の形。10-13 に踏んだ）', () => {
  assert.ok(blocked(lw2) && JSON.stringify(lw2r) === '["unwatched_change"]', `出力=${cut(lw2, 80)} ／ 台帳=${JSON.stringify(lw2r)}`);
});

test("**ledger-watch: 門を通った Edit・そのターンの利用者自身の allow の語・HEAD を動かした git の操作で台帳が変わっても止めない**", () => {
  assert.ok(!blocked(lw3a) && JSON.stringify(lw3ar) === '["gate_passed"]' && !blocked(lw3b) && JSON.stringify(lw3br) === '["user_allowed"]'
    && !blocked(lw3c) && JSON.stringify(lw3cr) === '["git_moved"]',
  `門を通った Edit=${cut(lw3a, 60)} ${JSON.stringify(lw3ar)} ／ allow PROMISE=${cut(lw3b, 60)} ${JSON.stringify(lw3br)} ／ git checkout b2=${cut(lw3c, 60)} ${JSON.stringify(lw3cr)}`);
});

test("**ledger-watch: 同じ命令の中で台帳を書いて commit した形は、HEAD が動いても止める**（中身が道具の前の commit に無い。10-19 の査読）", () => {
  assert.ok(blocked(lw3d) && JSON.stringify(lw3dr) === '["unwatched_change"]' && !blocked(lw3e) && JSON.stringify(lw3er) === '["restored"]',
    `書いて commit=${cut(lw3d, 60)} ${JSON.stringify(lw3dr)} ／ 戻した=${cut(lw3e, 60)} ${JSON.stringify(lw3er)}`);
});

test("ledger-watch: 送り手の印が利用者でない発言は、allow の語だけの文でも許しと読まずに止める（origin の印・turnOrigin だけの印）", () => {
  assert.deepEqual(lw3sender.map(([out, rules]) => [blocked(out), rules]), [[true, ["unwatched_change"]], [true, ["unwatched_change"]]]);
});

test("**ledger-watch: ターンの途中に利用者が送った allow の語・ターンの途中の圧縮の要約の手前の allow の語でも通し、"
  + "同じ形で来る自動の知らせ・空の origin を持つ要約の手前では止める**（門の芯の lastUserText と同じ読み方）", () => {
  assert.ok(!blocked(lw3f) && JSON.stringify(lw3fr) === '["user_allowed"]' && !blocked(lw3g) && JSON.stringify(lw3gr) === '["user_allowed"]'
    && blocked(lw3j) && JSON.stringify(lw3jr) === '["unwatched_change"]'
    && blocked(lw3h) && JSON.stringify(lw3hr) === '["unwatched_change"]' && !blocked(lw3i) && JSON.stringify(lw3ir) === '["restored"]',
  `途中の allow=${cut(lw3f, 60)} ${JSON.stringify(lw3fr)} ／ 要約の手前=${cut(lw3g, 60)} ${JSON.stringify(lw3gr)} ／ 空の origin=${cut(lw3j, 60)} ${JSON.stringify(lw3jr)} ／ `
    + `知らせ=${cut(lw3h, 60)} ${JSON.stringify(lw3hr)} ／ 戻した=${cut(lw3i, 60)} ${JSON.stringify(lw3ir)}`);
});

test("**ledger-watch: ターンの途中に利用者が送った allow の語は、塊の並びで書かれていても通す。ほかの会話から来た並びでは止める**", () => {
  assert.ok(!blocked(lw3k) && JSON.stringify(lw3kr) === '["user_allowed"]' && blocked(lw3l) && JSON.stringify(lw3lr) === '["unwatched_change"]',
    `並びの allow=${cut(lw3k, 60)} ${JSON.stringify(lw3kr)} ／ ほかの会話=${cut(lw3l, 60)} ${JSON.stringify(lw3lr)}`);
});

test("**ledger-watch: 台帳を読むだけの命令・中身の変わらない git の操作・門の芯の無い repo の同名 file は止めない**", () => {
  assert.ok(![lw4a, lw4b, lw4c, lw4s].some(blocked) && JSON.stringify(lw4ar) === '["unchanged"]' && JSON.stringify(lw4br) === '["unchanged"]'
    && JSON.stringify(lw4cr) === '["not_watched"]',
  `cat=${JSON.stringify(lw4ar)} ／ git add・status=${JSON.stringify(lw4br)} ／ 別の repo=${JSON.stringify(lw4cr)} ／ Stop=${cut(lw4s, 60)}`);
});

test("**ledger-watch: 道具の窓の外で変わった台帳を Stop で止め、ターンの頭の取り直しより前の変化は数えない**", () => {
  assert.ok(blocked(lw5a) && !blocked(lw5b), `窓の外=${cut(lw5a, 80)} ／ ターンの間=${cut(lw5b, 80)}`);
});

test("**ledger-watch: 作業木ごと消した（git worktree remove）ときは、消えた守る file を変わったと数えない**", () => {
  assert.ok(!blocked(lw7b) && lw7br.length > 0 && lw7br.every((x) => x === "worktree_gone") && !blocked(lw7s),
    `消した後=${cut(lw7b, 80)} ${JSON.stringify(lw7br)} ／ Stop=${cut(lw7s, 80)}`);
});

test("**ledger-watch: 作業木が残ったまま守る file だけ消えたら、今どおり止める**", () => {
  assert.ok(blocked(lw7a) && JSON.stringify(lw7ar) === '["unwatched_change"]' && !blocked(lw7a2),
    `file だけ消した後=${cut(lw7a, 80)} ${JSON.stringify(lw7ar)} ／ 戻した後の Stop=${cut(lw7a2, 80)}`);
});

test("**ledger-watch: 一覧から外れた守る file は、記録に残した組か、一覧から外した file の組の語で外せる**（カードの台帳の組に落として、どの語でも外れなくしない）", () => {
  assert.ok(blocked(lw8s1) && lw8s1.includes("allow CARD") && lw8s1.includes("allow ANCHOR") && !lw8s1.includes("gone.json")
    && !blocked(lw8s2) && JSON.stringify(lw8rows) === '["user_allowed","user_allowed"]' && lw9g1 === "promise" && lw9g2 === "promise",
  `allow PROMISE の Stop=${cut(lw8s1, 200)} ／ allow CARD の Stop=${cut(lw8s2, 80)} ${JSON.stringify(lw8rows)} ／ 記録の組 Stop=${lw9g1} 道具の後=${lw9g2}`);
});

test("**ledger-watch: 記録に「cards」と残った RETIRED の口は、元の組の語（allow ANCHOR）で外せる**（記録の cards が RETIRED に勝つと、どの語でも外れない）。知らせには根からの道で出す（#253 の査読の低 2）", () => {
  assert.ok(blocked(lw12s1) && lw12s1.includes("allow ANCHOR") && lw12s1.includes("  - plugins/vicara/hooks/anchor-guard.py")
    && !lw12s1.includes(lw8r) && !blocked(lw12s2) && Object.keys(lw12p).length === 0,
  `語なしの Stop=${cut(lw12s1, 160)} ／ allow ANCHOR の Stop=${cut(lw12s2, 80)} ／ 残った記録=${JSON.stringify(Object.keys(lw12p))}`);
});

test("**ledger-watch: 道具の後で見つけた一覧に無い RETIRED の口は、元の組で判じる**（同じターンの allow ANCHOR で通し、語が無ければ組 anchor で止める。cards と決め打ちしない）", () => {
  assert.deepEqual([lw13b, lw13c], [[false, null], [true, "anchor"]], `allow ANCHOR の道具の後=${JSON.stringify(lw13b)} ／ 語なしの道具の後=${JSON.stringify(lw13c)}`);
});

//   A .mts of hooks in the guarded list (a gate's mouth) has the .py of the same name in RETIRED (2026-11-05: #252 forgot to add
//   anchor-guard.py and promise-guard.py; on both machines after syncing the copy, the watch dropped them into the card ledger's group, and
//   neither allow ANCHOR nor allow PROMISE let them go). Read from the module's exported lists (the old check read the source with a regex)
//   守る一覧の hooks の .mts（門の口）は、同じ名前の .py を RETIRED に持つ（2026-11-05。#252 で anchor-guard.py・promise-guard.py を
//     足し忘れ、写しを揃えた両機で見張りがカードの台帳の組に落とし、allow ANCHOR・allow PROMISE でも外れなかった）。門の module が export する一覧から読む（旧い検査は正規表現で源を読んだ）
test("**ledger-watch: 守る一覧の hooks の .mts は、同じ名前の .py を同じ組で RETIRED に持つ**（移し替えで消えた口が写しの同期でカードの台帳の組に落ち、どの語でも外れなくならない）", () => {
  const w = Object.entries(gateMod.WATCHED).filter(([p]) => /^plugins\/vicara\/hooks\/[\w-]+\.mts$/u.test(p));
  const bad = w.map(([p, g]) => [p, g, gateMod.RETIRED[p.replace(/\.mts$/u, ".py")]]).filter(([, g, r]) => r !== g);
  assert.ok(w.length >= 3 && bad.length === 0, `一覧の .mts=${w.length} 本 ／ 合わないもの=${JSON.stringify(bad)}`);
});

test("**ledger-watch: 道具の窓の外で変えて窓の外で戻した台帳は、次の Stop で外す**（戻した向きを新しい変化として止め直さない）", () => {
  assert.ok(!blocked(lw9s) && Object.keys(lw9p).length === 0, `戻した後の Stop=${cut(lw9s, 120)} ／ 残った記録=${JSON.stringify(Object.keys(lw9p))}`);
});

test("**ledger-watch: 前に見た後・道具の前に窓の外で変わっていた台帳は、道具の後で止め、前に見た中身へ戻すまで外さない**（道具が元に戻したなら止めない）", () => {
  assert.ok(blocked(lw10c) && lw10cr.includes("unwatched_change") && blocked(lw10s1)
    && lw10b === sha256(Buffer.from(lw10a, "utf-8")) && !blocked(lw10s2)
    && !blocked(lw10d) && !blocked(lw10s3),
  `道具の後=${cut(lw10c, 80)} ${JSON.stringify(lw10cr)} ／ Y→X の後の Stop=${cut(lw10s1, 60)} 記録の before=${String(lw10b).slice(0, 12)} ／ A に戻した Stop=${cut(lw10s2, 60)} ／ 道具が戻した=${cut(lw10d, 60)} ${cut(lw10s3, 60)}`);
});

test("**ledger-watch: 窓の外の変化は、今の道具の門の記録では通さず、前に見たとき無かった file も見る**", () => {
  assert.ok(blocked(lw10e) && blocked(lw10f) && !blocked(lw10g),
    `門を通る Edit の後の Stop=${cut(lw10e, 60)} ／ 作った file の Stop=${cut(lw10f, 60)} ／ 消して戻した Stop=${cut(lw10g, 60)}`);
});

test("**ledger-watch: 本線と枝の両方が約束を足した枝を rebase してできた、両側のカードの寄せ集めの台帳は止めない**", () => {
  assert.ok(!blocked(lw8a2) && JSON.stringify(lw8ar) === '["git_union"]' && "PRM-5" in lw8aNew && "PRM-6" in lw8aNew,
    `rebase=${cut(lw8a2, 80)} ${JSON.stringify(lw8ar)} ／ できた台帳のカード=${JSON.stringify(Object.keys(lw8aNew).filter((k) => k.startsWith("PRM-")).sort())}`);
});

test("**ledger-watch: rebase と同じ命令の中でカードの文を変えた台帳・両側に在るカードを落とした台帳は止める**", () => {
  assert.ok(blocked(lw8b2) && JSON.stringify(lw8br) === '["unwatched_change"]' && blocked(lw8c2) && JSON.stringify(lw8cr) === '["unwatched_change"]'
    && !blocked(lw8s),
  `文を変えた=${cut(lw8b2, 80)} ${JSON.stringify(lw8br)} ／ カードを落とした=${cut(lw8c2, 80)} ${JSON.stringify(lw8cr)} ／ 戻した後の Stop=${cut(lw8s, 60)}`);
});

test("**ledger-watch: 持ち主が生きて見える古い鍵（pid 1・EPERM）は待たずに引き取る**（引き取らないと dispatch の 10 秒で打ち切られて門が外れる）", () => {
  assert.ok(lwDt < 5 && !lwLkLeft, `${lwDt.toFixed(1)} 秒・鍵が残った: ${lwLkLeft}`);
});

//   (6) The copy of the guarded files equals the guarded lists of the three gates' cores (when a core's list grows and the copy is
//   forgotten, that file is not watched after the tool). The core's lists are read from its source, as the old check did
//   ⑥ 守る file の写しが、3 つの門の芯の守る一覧と同じ（芯の一覧が増えたのに写しを忘れると、その file は道具の後で見ていない）。芯の一覧は旧い検査と同じく源から読む
test("**ledger-watch: 守る file の写しが、3 つの門の芯の守る一覧（約束・錨・人が選ぶ門）と同じ**", () => {
  //   The gate's WATCHED as it runs (the code's list and the table read from data/watch-extra.json; 2026-12-06, rust-idp d) /
  //   動いている門の WATCHED（コードの一覧と data/watch-extra.json から読んだ表。2026-12-06、rust-idp の d）
  const watched: Record<string, string> = { ...gateMod.WATCHED };
  const tsList = (name: string, f: string): string[] => {
    const t = readFileSync(join(REPO_ROOT, "packages", "core", "src", f), "utf-8");
    const one = new RegExp(`export const ${name} = "([^"]+)";`, "u").exec(t);
    if (one) return [one[1]];
    const arr = new RegExp(`export const ${name} = \\[(.*?)\\] as const;`, "su").exec(t);
    return arr ? [...arr[1].matchAll(/^\s+"([^"]+)",$/gmu)].map((x) => x[1]) : [];
  };
  const want: Record<string, string> = {};
  for (const [g, f, names] of [["promise", "promise-gate.ts", ["LEDGER_FILES", "GATE_FILES"]],
    ["anchor", "anchor-gate.ts", ["ANCHOR_FILES", "GATE_FILES"]],
    ["analogy", "analogy-gate.ts", ["GATE_FILES"]]] as const) {
    for (const nm of names) for (const p of tsList(nm, f)) want[p] = g;
  }
  //   The files no core lists (NOT_IN_CORE) are on WATCHED with the same group, and left out of the comparison /
  //   芯の一覧に無い file（NOT_IN_CORE）は同じ組で WATCHED に在り、比べる前に除く
  const extra = (gateMod as unknown as { NOT_IN_CORE: Record<string, string> }).NOT_IN_CORE;
  //   The table weakens this check, so its content is pinned: a new name turns this red (2026-12-06, rust-idp) /
  //   この表はこの確かめを弱めるので、中身を縛る。名前を足せばここが赤になる（2026-12-06、rust-idp）
  //   The table lives in data/watch-extra.json, which the code names itself; ledger-watch.mts is not watched (2026-12-06, rust-idp d) /
  //   表は data/watch-extra.json に置き、その file 自身はコードが見張る。ledger-watch.mts は見張らない（2026-12-06、rust-idp の d）
  assert.deepEqual(extra, { "plugins/vicara/data/gate-words.json": "anchor", "plugins/vicara/data/env-defaults.json": "anchor",
    "plugins/vicara/data/watch-extra.json": "anchor", ".vicara/publish.json": "anchor" });
  assert.ok(!("plugins/vicara/hooks/ledger-watch.mts" in watched), "ledger-watch.mts は見張らない（rust-idp の d）");
  for (const [p, g] of Object.entries(extra)) {
    assert.equal(watched[p], g, `NOT_IN_CORE の ${p} が WATCHED に同じ組で無い`);
    assert.ok(!(p in want), `${p} は芯の一覧に在るので NOT_IN_CORE に要らない`);
    delete watched[p];
  }
  const only = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((k) => !(k in b)).sort();
  const sameKeys = only(want, watched).length === 0 && only(watched, want).length === 0;
  const grpDiff = Object.keys(want).filter((p) => p in watched && watched[p] !== want[p]).sort();
  assert.ok(Object.keys(want).length === 23 && sameKeys && grpDiff.length === 0,   // 23 since .vicara/ledger (2026-12-10) / .vicara/ledger で 23。20 since AMATE's ledger and standing-scan.ts (2026-11-22) / AMATE の台帳と standing-scan.ts で 20
    `芯だけ: ${JSON.stringify(only(want, watched))} ／ 写しだけ: ${JSON.stringify(only(watched, want))} ／ 組の食い違い: ${JSON.stringify(grpDiff)}`);
});

//   (7) A Bash command that wrote the promise ledger: the promise core compares before and after (2026-11-19, Exit Zero 3 C, owner-san's 1b).
//   A repo whose packages/core is a link to the real core, and a copy of the real ledger
//   ⑦ Bash が約束の台帳を書いた: 約束の芯が前と後を比べる（2026-11-19、Exit Zero 3 の C、オーナーさんの 1b）。packages/core を本物の芯への
//   リンクにした repo と、本物の台帳の写しで
const LWC = join(LWD, "cmp");
const LWCL = join(LWC, ".ratchet-ledger", "promises.json");
const LWC0 = readFileSync(join(REPO_ROOT, ".vicara", "ledger", "promises.json"), "utf-8");
mkdirSync(join(LWC, "packages"), { recursive: true });
symlinkSync(join(REPO_ROOT, "packages", "core"), join(LWC, "packages", "core"));
lwW(LWCL, LWC0);
lwGit(["init", "-q", "-b", "main"], LWC);
lwGit(["-c", "user.email=x@y", "-c", "user.name=x", "commit", "-qm", "v1", "--allow-empty"], LWC);
/** The ledger with `f` applied to its JSON / 台帳の JSON に f を当てた文 */
const lwcEdit = (f: (j: Record<string, Record<string, unknown>>) => void): string => {
  const j = JSON.parse(lwRead(LWCL)) as Record<string, Record<string, unknown>>;
  f(j);
  return JSON.stringify(j, null, 1) + "\n";
};
const lwcLeft = (sid: string) => readdirSync(join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid)).filter((n) => n.includes(".before"));
const BASH_W = { command: "node -e '…' .ratchet-ledger/promises.json" };

test("**ledger-watch: Bash が約束を足しただけなら、芯が比べて通す**（core_compared）", () => {
  lwSaid("続けて");
  const after = lwcEdit((j) => { j["PRM-9001"] = { ...j["PRM-1"], text: "足した約束", state: "candidate" }; });
  const [out, rules] = lwCall("Bash", BASH_W, () => lwW(LWCL, after), { cwd: LWC, sid: "T-lwc1" });
  assert.ok(!blocked(out) && rules.includes("core_compared") && lwRead(LWCL) === after && lwcLeft("T-lwc1").length === 0,
    `out=${cut(out, 200)} rules=${JSON.stringify(rules)} 控えの残り=${JSON.stringify(lwcLeft("T-lwc1"))}`);
  lwW(LWCL, LWC0);
});

//   AMATE's ledger (2026-11-22, owner): a repo with the ledger and no core is compared with the plugin's own core /
//   AMATE の台帳（2026-11-22、オーナーさん）: 台帳が在り芯の無い repo は、plugin 自身の芯で比べる
test("**ledger-watch: 芯の無い repo の AMATE の台帳も、plugin の芯で比べる。足しただけなら通し、消すか要件を書き換えたら戻して止める**", () => {
  const LWA = join(LWD, "amate");
  const LWAL = join(LWA, ...("deploy/layers/sonrisa/ratchet/promises.json".split("/")));
  const card = (r: string) => ({ name: r, requirement: "REQ-20", origin: "amate", state: "current" });
  const A0 = JSON.stringify({ _why: ["x"], "PRM-1": card("一覧を出す"), "PRM-2": card("並べ替える") }, null, 1) + "\n";
  lwW(LWAL, A0);
  lwGit(["init", "-q", "-b", "main"], LWA);
  lwGit(["-c", "user.email=x@y", "-c", "user.name=x", "commit", "-qm", "v1", "--allow-empty"], LWA);
  const edit = (f: (j: Record<string, Record<string, unknown>>) => void) => { const j = JSON.parse(A0); f(j); return JSON.stringify(j, null, 1) + "\n"; };
  const cmd = { command: "python3 x.py deploy/layers/sonrisa/ratchet/promises.json" };
  lwSaid("続けて");
  const added = edit((j) => { j["PRM-3"] = card("絞り込む"); });
  const [o1, r1] = lwCall("Bash", cmd, () => lwW(LWAL, added), { cwd: LWA, sid: "T-lwa1" });
  const kept = lwRead(LWAL) === added;
  lwW(LWAL, A0);
  const [o2, r2] = lwCall("Bash", cmd, () => lwW(LWAL, edit((j) => { delete j["PRM-1"]; })), { cwd: LWA, sid: "T-lwa2" });
  const back2 = lwRead(LWAL) === A0;
  const [o3, r3] = lwCall("Bash", cmd, () => lwW(LWAL, edit((j) => { j["PRM-2"].name = "並べ替えなくてよい"; })), { cwd: LWA, sid: "T-lwa3" });
  const back3 = lwRead(LWAL) === A0;
  //   A removed ledger is compared and put back too: its folder is enough to find the core (review, 2026-11-22) / 消した台帳も比べて戻す
  const [o4, r4] = lwCall("Bash", { command: "rm deploy/layers/sonrisa/ratchet/promises.json" }, () => rmSync(LWAL), { cwd: LWA, sid: "T-lwa4" });
  const back4 = existsSync(LWAL) && lwRead(LWAL) === A0;
  rmSync(LWA, { recursive: true, force: true });
  assert.ok(!blocked(o1) && r1.includes("core_compared") && kept && blocked(o2) && r2.includes("promise_reverted") && back2
    && blocked(o3) && r3.includes("promise_reverted") && back3 && blocked(o4) && r4.includes("promise_reverted") && back4,
    `足す=${cut(o1, 200)} ${JSON.stringify(r1)} ／ 消す=${cut(o2, 200)} ${JSON.stringify(r2)} ${back2} ／ 書き換え=${cut(o3, 200)} ${JSON.stringify(r3)} ${back3} ／ 消す=${cut(o4, 200)} ${JSON.stringify(r4)} ${back4}`);
});

//   A ledger copied into a worktree of a repo without the core, then removed with its whole folder by a Bash call (amate, 2026-11-25):
//   the folder is gone, so the ledger is off the list after the tool. It was put in the card ledger's group, which no word releases, and
//   every Stop stopped again. Its path from the root is on the list, so it keeps the promise group: allow PROMISE releases it, and so
//   does putting it back /
//   芯の無い repo の作業木に写した台帳を、Bash が folder ごと消した（amate、2026-11-25）。folder が無いので道具の後は一覧に無い。カードの台帳の組に
//   落ちてどの語でも外れず、Stop のたびに止めた。根からの道は一覧に在るので約束の組のまま: allow PROMISE で外れ、戻しても外れる
test("**ledger-watch: 作業木に写した台帳を Bash が folder ごと消したら、約束の組で止め、同じターンの allow PROMISE か戻すことで外す**（カードの台帳の組に落とさない）", () => {
  const LWF = join(LWD, "lw-folder");
  const LWFW = join(LWD, "lw-folder-wt");
  mkdirSync(LWF, { recursive: true });
  lwGit(["init", "-q", "-b", "main"], LWF);
  lwGit(["-c", "user.email=x@y", "-c", "user.name=x", "commit", "-qm", "v1", "--allow-empty"], LWF);
  lwGit(["worktree", "add", "-q", "-b", "wt", LWFW], LWF);
  const dir = join(LWFW, ".ratchet-ledger");
  const led = join(dir, "promises.json");
  const L0 = '{"PRM-1": {"name": "x"}}\n';
  lwW(led, L0);
  const rm = { command: "rm -rf .ratchet-ledger" };
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { cwd: LWFW, sid: "T-lwf1" });
  const [o1] = lwCall("Bash", rm, () => rmSync(dir, { recursive: true, force: true }), { cwd: LWFW, sid: "T-lwf1" });
  const g1 = pendingOf(stateOf("T-lwf1"))[led]?.grp;
  const s1 = lwRun("Stop", { cwd: LWFW, sid: "T-lwf1" });
  lwSaid("allow PROMISE");
  const s2 = lwRun("Stop", { cwd: LWFW, sid: "T-lwf1" });
  const left2 = Object.keys(pendingOf(stateOf("T-lwf1")));
  lwSaid("続けて");
  //   Putting the ledger back releases it too / 台帳を戻しても外れる
  lwW(led, L0);
  lwRun("UserPromptSubmit", { cwd: LWFW, sid: "T-lwf2" });
  lwCall("Bash", rm, () => rmSync(dir, { recursive: true, force: true }), { cwd: LWFW, sid: "T-lwf2" });
  lwW(led, L0);
  const s3 = lwRun("Stop", { cwd: LWFW, sid: "T-lwf2" });
  const left3 = Object.keys(pendingOf(stateOf("T-lwf2")));
  rmSync(LWFW, { recursive: true, force: true });
  rmSync(LWF, { recursive: true, force: true });
  assert.ok(blocked(o1) && o1.includes("allow PROMISE") && g1 === "promise" && blocked(s1) && s1.includes("allow PROMISE")
    && s1.includes("  - .ratchet-ledger/promises.json") && !blocked(s2) && left2.length === 0 && !blocked(s3) && left3.length === 0,
  `道具の後=${cut(o1, 200)} 組=${g1} ／ 語なしの Stop=${cut(s1, 200)} ／ allow PROMISE の Stop=${cut(s2, 80)} 残り=${JSON.stringify(left2)} ／ 戻した Stop=${cut(s3, 80)} 残り=${JSON.stringify(left3)}`);
});

test("**ledger-watch: Bash が約束を消したら、前の中身に戻して止める**（promise_reverted。次の Stop は止めない）", () => {
  lwSaid("続けて");
  const before = lwRead(LWCL);
  const after = lwcEdit((j) => { delete j["PRM-84"]; });
  const [out, rules] = lwCall("Bash", BASH_W, () => lwW(LWCL, after), { cwd: LWC, sid: "T-lwc2" });
  const stop = lwRun("Stop", { cwd: LWC, sid: "T-lwc2" });
  assert.ok(blocked(out) && out.includes("PRM-84") && rules.includes("promise_reverted") && !rules.includes("unwatched_change") &&
    lwRead(LWCL) === before && !blocked(stop) && lwcLeft("T-lwc2").length === 0,
    `out=${cut(out, 300)} rules=${JSON.stringify(rules)} 戻った=${lwRead(LWCL) === before} stop=${cut(stop, 200)}`);
});

test("**ledger-watch: Bash が約束を消しても、利用者の allow PROMISE があれば戻さずに通す**", () => {
  lwSaid("allow PROMISE で消してください");
  const after = lwcEdit((j) => { delete j["PRM-84"]; });
  const [out, rules] = lwCall("Bash", BASH_W, () => lwW(LWCL, after), { cwd: LWC, sid: "T-lwc3" });
  assert.ok(!blocked(out) && lwRead(LWCL) === after && rules.includes("user_allowed"), `out=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
  lwW(LWCL, LWC0);
  lwSaid("続けて");
});

//   The row of an allowed Bash rewrite named only the file (2026-12-31, the owner: keep the promise numbers too) /
//   許しで通した Bash の行には file の名しか無かった（2026-12-31、オーナー: 約束の番号も残す）
test("**ledger-watch: 許しの語か門の記録で通した Bash の書き換えも、弱めた約束の番号を行に残す**（足しただけなら空。判定は変えない）", () => {
  const row = (sid: string, rule: string): Row => lwRows().filter((r) => r.session === sid && r.event === "PostToolUse" && r.rule === rule).pop() ?? {};
  const gone = lwcEdit((j) => { delete j["PRM-84"]; });
  const more = lwcEdit((j) => { j["PRM-9999"] = { ...j["PRM-84"], text: "足しただけ" }; });
  lwSaid("allow PROMISE で消してください");
  const [a] = lwCall("Bash", BASH_W, () => lwW(LWCL, gone), { cwd: LWC, sid: "T-lwid1" });
  lwW(LWCL, LWC0);
  const [b] = lwCall("Bash", BASH_W, () => lwW(LWCL, more), { cwd: LWC, sid: "T-lwid2" });
  lwW(LWCL, LWC0);
  //   Nothing to compare with (the ledger gone, or not JSON): no field, never [] / 比べられない（台帳が無い・JSON でない）なら欄を置かない。[] にしない
  lwCall("Bash", BASH_W, () => rmSync(LWCL), { cwd: LWC, sid: "T-lwid4" });
  lwW(LWCL, LWC0);
  lwCall("Bash", BASH_W, () => lwW(LWCL, "{"), { cwd: LWC, sid: "T-lwid5" });
  lwW(LWCL, LWC0);
  for (const s of ["T-lwid4", "T-lwid5"]) assert.deepEqual([row(s, "user_allowed").rule, "promises" in row(s, "user_allowed")], ["user_allowed", false], s);
  //   The gate's own row passes the file, and the core, asked for the record alone, would say deny: the call still passes /
  //   門の記録が file を通す。記録のためだけに聞いた芯は deny と答えるが、それでも通す
  lwSaid("続けて");
  const [c] = lwCall("Bash", BASH_W, () => { lwGateRow("Bash", "T-lwid3", "allow_promise"); lwW(LWCL, gone); }, { cwd: LWC, sid: "T-lwid3" });
  const kept = lwRead(LWCL) === gone;
  lwW(LWCL, LWC0);
  assert.ok(!blocked(a) && !blocked(b) && !blocked(c) && kept, `a=${cut(a, 120)} b=${cut(b, 120)} c=${cut(c, 120)} 残った=${kept}`);
  assert.deepEqual([row("T-lwid1", "user_allowed").promises, row("T-lwid2", "user_allowed").promises, row("T-lwid3", "gate_passed").promises],
    [["PRM-84"], [], ["PRM-84"]]);
  assert.equal(lwcLeft("T-lwid1").length + lwcLeft("T-lwid3").length, 0, "控えが残った");
});

//   A standing allow with an end date (2026-11-22, owner; the same reading as the core's standingAllowed) /
//   期限つきの許し（2026-11-22、オーナーさん。芯の standingAllowed と同じ読み方）
test("**ledger-watch: 前のターンの利用者の `allow PROMISE until 日付` が切れていなければ、Bash が約束を消しても戻さずに通す**（期限切れなら戻す）", () => {
  const day = (n: number) => { const t = new Date(Date.now() + n * 86_400_000); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const said = (until: string, ago: number) => lwW(LWT, JSON.stringify({ type: "user", timestamp: new Date(Date.now() - ago * 86_400_000).toISOString(),
    message: { content: `allow PROMISE until ${until}` }, origin: { kind: "human" }, promptSource: "typed" }) + "\n"
    + JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "はい" }] } }) + "\n"
    + JSON.stringify({ type: "user", timestamp: new Date().toISOString(), message: { content: "続けて" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n");
  said(day(3), 1);
  const before = lwRead(LWCL);
  const after = lwcEdit((j) => { delete j["PRM-84"]; });
  const [out, rules] = lwCall("Bash", BASH_W, () => lwW(LWCL, after), { cwd: LWC, sid: "T-lwc3s" });
  const kept = lwRead(LWCL) === after;
  lwW(LWCL, LWC0);
  said(day(-1), 3);
  const [out2, rules2] = lwCall("Bash", BASH_W, () => lwW(LWCL, lwcEdit((j) => { delete j["PRM-84"]; })), { cwd: LWC, sid: "T-lwc3t" });
  const back = lwRead(LWCL) === before;
  lwW(LWCL, LWC0);
  lwSaid("続けて");
  const row = lwRows().filter((r) => r.session === "T-lwc3s" && r.rule === "user_allowed").pop() ?? {};
  assert.ok(!blocked(out) && kept && rules.includes("user_allowed") && blocked(out2) && rules2.includes("promise_reverted") && back,
    `期限の前=${cut(out, 200)} ${JSON.stringify(rules)} ／ 期限切れ=${cut(out2, 200)} ${JSON.stringify(rules2)}`);
  //   Told apart and told (Fable's review, 2026-11-22) / 見分けて知らせる（Fable の査読、2026-11-22）
  assert.ok(row.standing === day(3) && JSON.stringify(row.promises) === '["PRM-84"]' && out.includes("systemMessage") && out.includes("PRM-84"),
    `行=${JSON.stringify(row)} 返答=${cut(out, 300)}`);
});

test("**ledger-watch: 期限つきの許しが切れていなければ、Bash が約束の門の file を変えても戻さずに通し、利用者に知らせる**（切れていれば止める）", () => {
  const day = (n: number) => { const t = new Date(Date.now() + n * 86_400_000); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const said = (until: string, ago: number) => lwW(LWT, JSON.stringify({ type: "user", timestamp: new Date(Date.now() - ago * 86_400_000).toISOString(),
    message: { content: `allow PROMISE until ${until}` }, origin: { kind: "human" }, promptSource: "typed" }) + "\n"
    + JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "はい" }] } }) + "\n"
    + JSON.stringify({ type: "user", timestamp: new Date().toISOString(), message: { content: "続けて" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n");
  const gateFile = join(LWC, "plugins", "vicara", "hooks", "promise-guard.mts");
  mkdirSync(dirname(gateFile), { recursive: true });
  lwW(gateFile, "// before\n");
  said(day(3), 1);
  const [out, rules] = lwCall("Bash", { command: "node -e '…'" }, () => lwW(gateFile, "// after\n"), { cwd: LWC, sid: "T-lwc7" });
  said(day(-1), 3);
  const [out2, rules2] = lwCall("Bash", { command: "node -e '…'" }, () => lwW(gateFile, "// again\n"), { cwd: LWC, sid: "T-lwc8" });
  rmSync(join(LWC, "plugins"), { recursive: true, force: true });
  lwSaid("続けて");
  assert.ok(!blocked(out) && rules.includes("user_allowed") && out.includes("systemMessage") && blocked(out2) && !rules2.includes("user_allowed"),
    `期限の前=${cut(out, 300)} ${JSON.stringify(rules)} ／ 期限切れ=${cut(out2, 200)} ${JSON.stringify(rules2)}`);
});

//   Re-review, 2026-11-22: outside a tool's window (the Stop) the standing allow let a change through silently; it holds only inside one /
//   再査読、2026-11-22: 道具の窓の外（Stop）では期限つきの許しが知らせなしに通していた。窓の中だけにする
test("**ledger-watch: 期限つきの許しは道具の窓の中だけ。道具の外で変わった約束の門の file は、許しが切れていなくても Stop で止める**", () => {
  const day = (n: number) => { const t = new Date(Date.now() + n * 86_400_000); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  lwW(LWT, JSON.stringify({ type: "user", timestamp: new Date(Date.now() - 86_400_000).toISOString(), message: { content: `allow PROMISE until ${day(3)}` }, origin: { kind: "human" }, promptSource: "typed" }) + "\n"
    + JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "はい" }] } }) + "\n"
    + JSON.stringify({ type: "user", timestamp: new Date().toISOString(), message: { content: "続けて" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n");
  const gateFile = join(LWC, "plugins", "vicara", "hooks", "promise-guard.mts");
  mkdirSync(dirname(gateFile), { recursive: true });
  lwW(gateFile, "// before\n");
  lwCall("Bash", { command: "ls" }, () => undefined, { cwd: LWC, sid: "T-lwc9" });
  lwW(gateFile, "// outside\n");
  const stop = lwRun("Stop", { cwd: LWC, sid: "T-lwc9" });
  const rows = lwRows().filter((r) => r.session === "T-lwc9").map((r) => [r.rule, r.standing ?? null]);
  rmSync(join(LWC, "plugins"), { recursive: true, force: true });
  lwRun("Stop", { cwd: LWC, sid: "T-lwc9" });
  lwSaid("続けて");
  assert.ok(blocked(stop) && !rows.some(([, st]) => st !== null), `stop=${cut(stop, 300)} 行=${JSON.stringify(rows)}`);
});

test("**ledger-watch: 期限つきの許しの読み方は芯（promise-gate.ts の standingUntil）と同じ**（同じ行を両方に流して最後の日を比べる）", async () => {
  const core = await import("../../../packages/core/src/promise-gate.ts");
  const lw = await import("../hooks/ledger-watch.mts");
  const t0 = Date.now();
  const iso = (n: number) => new Date(t0 + n * 86_400_000).toISOString();
  const ymd = (n: number, sep = "-") => { const t = new Date(t0 + n * 86_400_000); return [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")].join(sep); };
  const u = (text: unknown, at: string, extra: Record<string, unknown> = { origin: { kind: "human" }, promptSource: "typed" }) =>
    JSON.stringify({ type: "user", timestamp: at, message: { content: text }, ...extra });
  const W = "allow PROMISE until ";
  const cases: string[][] = [
    [u(W + ymd(3), iso(-1))], [u(W + ymd(14), iso(0))], [u(W + ymd(15), iso(0))], [u(W + ymd(-1), iso(-3))], [u(W + ymd(3, "/"), iso(-1))],
    [u("allow　PROMISE　until　" + ymd(2), iso(0))], [u(W + "2027-02-31", iso(-1))], [u(W + ymd(3), iso(1))],
    [u(W + ymd(3), iso(-1), {})], [u(W + ymd(3), iso(-1), { origin: { kind: "peer" } })], [u(W + ymd(3), iso(-1), { origin: { kind: "human" }, isCompactSummary: true })],
    [u([{ type: "tool_result", content: "x" }, { type: "text", text: W + ymd(3) }], iso(-1))],
    [JSON.stringify({ type: "attachment", timestamp: iso(-1), attachment: { type: "queued_command", prompt: [{ type: "text", text: W + ymd(4) }], origin: { kind: "human" }, promptSource: "typed" } })],
    [u(W + ymd(2), iso(-1)), u(W + ymd(5), iso(-1))],
    [u(W + ymd(3), iso(-1), { origin: { kind: "human" }, promptSource: "suggestion_accepted" })], [u(W + ymd(3), iso(-1), { origin: { kind: "human" }, promptSource: "queued" })],
    [u(W + ymd(3), iso(-1), { origin: { kind: "human" } })],
    [u(W + ymd(3), iso(-1), { promptSource: "typed" })], [u(W + ymd(3), iso(-1), { origin: { kind: "peer" }, promptSource: "typed" })],
    [u("allow PROMISE ｕｎｔｉｌ " + ymd(2), iso(0))],   // full-width (review, 2026-11-22) / 全角（査読）
  ];
  const got = cases.map((c) => [core.standingUntil(c, t0), lw.standingUntilOf(c, t0)]);
  assert.ok(got.every(([a, b]) => a === b) && got.some(([a]) => a !== null) && got.some(([a]) => a === null), JSON.stringify(got));
});

//   The standing allow from before the transcript's tail (2026-11-22): the same scanner as the core's, read past 4 MB /
//   記録の末尾より前の期限つきの許し（2026-11-22）: 芯と同じ部品で、4 MB より前も読む
test("**ledger-watch: 4 MB より前に打った期限つきの許しも読む。そのための部品は芯の standing-scan.ts の写しで、控えの名前の頭だけが違う**", async () => {
  const lw = await import("../hooks/ledger-watch.mts");
  const core = readFileSync(join(import.meta.dirname, "..", "..", "..", "packages", "core", "src", "standing-scan.ts"), "utf-8");
  const copy = readFileSync(join(import.meta.dirname, "..", "hooks", "lib", "standing-scan.mts"), "utf-8");
  const same = core.replace('return join(dir, "core-" +', 'return join(dir, "lw-" +') === copy;
  const dir = mkdtempSync(join(tmpdir(), "lw-standing-"));
  try {
    const t0 = Date.now();
    const d = new Date(t0 + 3 * 86_400_000);
    const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    const at = new Date(t0 - 86_400_000).toISOString();
    const A = JSON.stringify({ type: "user", timestamp: at, message: { content: `allow PROMISE until ${day}` }, origin: { kind: "human" }, promptSource: "typed" });
    const fill = Array.from({ length: 4300 }, (_, i) => JSON.stringify({ type: "assistant", timestamp: at, message: { content: [{ type: "text", text: `until ${i} ` + "x".repeat(950) }] } })).join("\n") + "\n";
    const tp = join(dir, "t.jsonl"), none = join(dir, "n.jsonl");
    writeFileSync(tp, A + "\n" + fill);
    writeFileSync(none, fill);
    const got = [lw.standingUntil(tp, t0), lw.standingUntil(none, t0)];
    assert.ok(same && got[0] === day && got[1] === null, JSON.stringify({ same, got }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

//   Review, 2026-11-19: the core the call itself changed is not trusted, and a ledger replaced by a link is put back as a file /
//   査読、2026-11-19: 同じ呼び出しが変えた芯は信じない。link に替えられた台帳は file として戻す
test("**ledger-watch: 同じ Bash が約束の門の file も変えたら、芯を信じずに台帳を前の中身に戻す**", () => {
  lwSaid("続けて");
  const before = lwRead(LWCL);
  const after = lwcEdit((j) => { j["PRM-9002"] = { ...j["PRM-1"], text: "足した約束", state: "candidate" }; });
  const gateFile = join(LWC, "plugins", "vicara", "hooks", "promise-guard.mts");
  const [out, rules] = lwCall("Bash", BASH_W, () => { mkdirSync(dirname(gateFile), { recursive: true }); lwW(gateFile, "// x\n"); lwW(LWCL, after); },
    { cwd: LWC, sid: "T-lwc5" });
  rmSync(join(LWC, "plugins"), { recursive: true, force: true });
  assert.ok(blocked(out) && rules.includes("promise_reverted") && lwRead(LWCL) === before,
    `out=${cut(out, 300)} rules=${JSON.stringify(rules)} 戻った=${lwRead(LWCL) === before}`);
});

test("**ledger-watch: 台帳を弱めた中身への link に替えたら、link の先は上書きせず台帳を file として戻す**", () => {
  lwSaid("続けて");
  const before = lwRead(LWCL);
  const other = join(LWC, "other.json");
  const weak = lwcEdit((j) => { delete j["PRM-84"]; });
  const [out, rules] = lwCall("Bash", BASH_W, () => { lwW(other, weak); rmSync(LWCL); symlinkSync(other, LWCL); }, { cwd: LWC, sid: "T-lwc6" });
  const isLink = lstatSync(LWCL).isSymbolicLink();
  const otherNow = lwRead(other);
  rmSync(other, { force: true });
  assert.ok(blocked(out) && rules.includes("promise_reverted") && !isLink && lwRead(LWCL) === before && otherNow === weak,
    `out=${cut(out, 300)} rules=${JSON.stringify(rules)} link のまま=${isLink} 先が上書きされた=${otherNow !== weak}`);
});

test("**ledger-watch: Bash が台帳を読むだけなら、変わらないと記して控えを残さない**", () => {
  lwSaid("続けて");
  const [out, rules] = lwCall("Bash", { command: "tail -3 .ratchet-ledger/promises.json" }, () => null, { cwd: LWC, sid: "T-lwc4" });
  assert.ok(!blocked(out) && rules.includes("unchanged") && lwcLeft("T-lwc4").length === 0, `out=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

//   A copy synced between turns (outside the tool window) to a main merged after the last look (2026-11-19, amate: 182 stops from
//   10-26 to 11-05; fromBefore met none of its tests, so every Stop stopped). An upstream repo and its clone (the copy): the copy is
//   looked at, the upstream merges a commit that changes a watched file, and the copy fetches and checks it out with no tool around it
//   ターンの区切り（道具の窓の外）で、前に見た後に合流した main へ揃えた写し（2026-11-19、amate: 10-26〜11-05 に 182 回止めた。
//   fromBefore のどれにも当たらず Stop のたびに止めた）。上流の repo とその clone（写し）を立て、写しを見た後に上流が見張りの file を
//   変える commit を合流し、写しが道具の外で取ってきて checkout する
function lwRm(name: string, tip: (up: string) => void, branch = "main", before?: (up: string, cp: string) => void): { out: string; out2: string; sid: string } {
  const up = join(LWD, `rm-${name}-up`), cp = join(LWD, `rm-${name}-copy`), sid = `T-lwrm-${name}`;
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  lwRun("Stop", { sid, cwd: cp });
  if (branch !== "main") lwGit(["switch", "-q", "-c", branch], up);
  tip(join(up, gf));
  lwGit(["commit", "-qam", "two"], up);
  lwGit(["fetch", "-q", "origin"], cp);
  lwGit(["checkout", "-q", "--detach", `origin/${branch}`], cp);
  before?.(up, cp);
  const out = lwRun("Stop", { sid, cwd: cp });
  return { out, out2: lwRun("Stop", { sid, cwd: cp }), sid };
}
const lwRules = (sid: string) => lwRows().filter((r) => r.session === sid && r.event === "Stop").map((r) => r.rule);

test("**ledger-watch: 道具の外で写しを遠くの main の先端に揃えたら、見張りの file が変わっても消えても Stop で止めない**", () => {
  const ch = lwRm("ch", (p) => lwW(p, "// two\n"));
  const rm = lwRm("rm", (p) => rmSync(p));
  for (const [k, r] of [["変えた", ch], ["消した", rm]] as const)
    assert.ok(!blocked(r.out) && !blocked(r.out2) && lwRules(r.sid).includes("git_remote_main"), `${k}: out=${cut(r.out, 300)} rules=${JSON.stringify(lwRules(r.sid))}`);
});

test("**ledger-watch: 道具の外で写しを遠くの横の枝（main でない）に切り替えたら、これまで通り Stop で止める**", () => {
  const r = lwRm("side", (p) => lwW(p, "// weaker\n"), "side");
  assert.ok(blocked(r.out) && lwRules(r.sid).includes("stop_unresolved") && !lwRules(r.sid).includes("git_remote_main"),
    `out=${cut(r.out, 300)} rules=${JSON.stringify(lwRules(r.sid))}`);
});

//   2026-12-05: on amate the dispatcher killed ledger-watch at its 10 s 394 times (11-24 to 12-05), and the tool passed unjudged.
//   The remote is asked under the session's lock (4 s seen), and a busy lock was waited for 8 s. Now 2 s and 4 s /
//   2026-12-05: amate で受け口が ledger-watch を 10 秒で 394 回殺し（11-24〜12-05）、道具は判じられずに通った。遠くにはセッションの鍵を
//   持ったまま聞き（4 秒を見た）、ふさがった鍵は 8 秒待った。いまは 2 秒と 4 秒
test("**ledger-watch: 遠くの答えが 2 秒より遅ければ待ちきらず、遠くの main の先端と読まずに止める**（3 秒かかる遠く）", () => {
  const t0 = Date.now();
  const r = lwRm("slow", (p) => lwW(p, "// two\n"), "main", (_up, cp) => { lwGit(["config", "remote.origin.uploadpack", "sleep 3; git-upload-pack"], cp); });
  const ms = Date.now() - t0;
  assert.ok(blocked(r.out) && !lwRules(r.sid).includes("git_remote_main"), `out=${cut(r.out, 300)} rules=${JSON.stringify(lwRules(r.sid))} ms=${ms}`);
});

test("**ledger-watch: セッションの鍵が 4 秒空かなければ鍵なしで進み、lock_busy の行で数える**（8 秒は待たない）", () => {
  const sid = "T-lw-lockbusy";
  const lock = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid, "lock.d");
  lwW(join(lock, "pid"), String(process.pid));   // held by this live process / 生きているこの過程が持つ
  const t0 = Date.now();
  const out = lwRun("Stop", { sid });
  const ms = Date.now() - t0;
  rmSync(lock, { recursive: true, force: true });
  const rules = lwRows().filter((x) => x.session === sid).map((x) => x.rule);
  assert.ok(ms >= 3_500 && ms < 7_500 && rules.includes("lock_busy"), `ms=${ms} rules=${JSON.stringify(rules)} out=${cut(out, 200)}`);
});

test("**ledger-watch: 前の Stop から戻すのを待つ file も、遠くの main の先端と同じになれば外す**", () => {
  const r = lwRm("pend", (p) => lwW(p, "// two\n"));
  const st = stateOf(r.sid);
  const p = join(LWD, "rm-pend-copy", "plugins", "vicara", "hooks", "promise-guard.mts");
  const j = JSON.parse(lwRead(st)) as Row;
  lwW(st, JSON.stringify({ ...j, pending: { [p]: { before: "x", tool: "(stop)", t: nowS(), grp: "promise" } } }));
  const out = lwRun("Stop", { sid: r.sid, cwd: join(LWD, "rm-pend-copy") });
  assert.ok(!blocked(out) && Object.keys(pendingOf(st)).length === 0, `out=${cut(out, 300)} pending=${JSON.stringify(pendingOf(st))}`);
  //   One that waits for a change inside a tool stays (2026-11-19 review: `git checkout origin/main -- <gate>` inside a tool) /
  //   道具の中の変化で待つ file は外さない（2026-11-19 の査読: 道具の中の `git checkout origin/main -- <門>`）
  lwW(st, JSON.stringify({ ...(JSON.parse(lwRead(st)) as Row), pending: { [p]: { before: "x", tool: "Bash", t: nowS(), grp: "promise" } } }));
  const out2 = lwRun("Stop", { sid: r.sid, cwd: join(LWD, "rm-pend-copy") });
  assert.ok(blocked(out2) && Object.hasOwn(pendingOf(st), p), `道具の中: out=${cut(out2, 300)} pending=${JSON.stringify(pendingOf(st))}`);
});

test("**ledger-watch: 遠くの main は遠くに聞く。手元で控えを書き換えた形や、先端に立っていない写しは止める**", () => {
  //   The local remote-tracking ref pointed at a commit made here (update-ref) / 手元の遠くの枝の控えを、ここで作った commit に向ける
  const forged = lwRm("forged", (p) => lwW(p, "// two\n"), "main", (_up, cp) => {
    lwW(join(cp, "plugins", "vicara", "hooks", "promise-guard.mts"), "// weaker\n");
    lwGit(["commit", "-qam", "here"], cp);
    lwGit(["update-ref", "refs/remotes/origin/main", "HEAD"], cp);
  });
  //   The remote's main went on after the fetch: the copy is not at its tip / 取ってきた後に遠くの main が進み、写しは先端に立っていない
  const behind = lwRm("behind", (p) => lwW(p, "// two\n"), "main", (up) => {
    lwW(join(up, "plugins", "vicara", "hooks", "promise-guard.mts"), "// three\n");
    lwGit(["commit", "-qam", "three"], up);
  });
  for (const [k, r] of [["控えの書き換え", forged], ["先端でない", behind]] as const)
    assert.ok(blocked(r.out) && !lwRules(r.sid).includes("git_remote_main"), `${k}: out=${cut(r.out, 300)} rules=${JSON.stringify(lwRules(r.sid))}`);
});

test("**ledger-watch: 道具の前に窓の外で変わった中身は、道具が file を遠くの main の中身にしても、先端の中身でなければ通さない**", () => {
  //   amate's review #5 (2026-11-19): outside the window the copy is synced and the file then set to x; the tool sets it to the tip's /
  //   amate の査読 #5: 窓の外で写しを揃えた後に file を x にし、道具が file を先端の中身にする
  let post = "";
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  const r = lwRm("win", (p) => lwW(p, "// two\n"), "main", (_up, cp) => {
    lwW(join(cp, gf), "// weaker\n");
    [post] = lwCall("Bash", { command: "git checkout -- ." }, () => lwGit(["checkout", "--", "."], cp), { cwd: cp, sid: "T-lwrm-win" });
  });
  const x = createHash("sha256").update("// weaker\n").digest("hex");
  const pend = pendingOf(stateOf(r.sid));
  assert.ok(blocked(post) && Object.values(pend).every((v) => (v as Row).before !== x),
    `post=${cut(post, 300)} pending=${JSON.stringify(pend)} rules=${JSON.stringify(lwRows().filter((q) => q.session === r.sid).map((q) => q.rule))}`);
});

test("**ledger-watch: 道具の前に窓の外で変わった中身は、HEAD が動いた（git_moved）ときも、HEAD の中身でなければ通さない**", () => {
  //   The 2026-11-19 review, medium 4: #5's form with the remote main moved on, so git_remote_main does not apply / 査読 中4: #5 の形で、
  //   遠くの main が先に進み git_remote_main が当たらないとき
  //   HEAD moves outside the window to a commit fetched before the last look (git_moved's fromBefore holds) /
  //   窓の外で HEAD を、前に見たときに取ってあった commit へ動かす（git_moved の fromBefore が当たる）
  const up = join(LWD, "winmv-up"), cp = join(LWD, "winmv-copy"), sid = "T-lw-winmv";
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwW(join(up, gf), "// two\n");
  lwGit(["commit", "-qam", "two"], up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["checkout", "-q", "--detach", "origin/main~1"], cp);
  lwSaid("続けて");
  lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  lwRun("Stop", { sid, cwd: cp });
  lwW(join(up, gf), "// three\n");
  lwGit(["commit", "-qam", "three"], up);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwW(join(cp, gf), "// weaker\n");
  const [post] = lwCall("Bash", { command: "git checkout -- ." }, () => lwGit(["checkout", "--", "."], cp), { cwd: cp, sid });
  //   The wait must not be for the weaker content (it would be accepted as "put back") / 戻す先が弱い中身であってはならない（戻したと読んで通す）
  const x = createHash("sha256").update("// weaker\n").digest("hex");
  const pend = pendingOf(stateOf(sid));
  assert.ok(blocked(post) && Object.values(pend).length > 0 && Object.values(pend).every((v) => (v as Row).before !== x),
    `post=${cut(post, 300)} pending=${JSON.stringify(pend)}`);
});

test("**ledger-watch: 道具の中で作った commit へ窓の外で HEAD を動かしても、前から在った commit と読まない**", () => {
  //   amate's review of PRM-238 (2026-11-19, #2): a tool makes a commit W with a weaker gate and puts HEAD and the file back (nothing
  //   changes, it passes); outside the window HEAD moves to W; W is older than the last look, so fromBefore's time branch passed it as
  //   git_moved / amate の査読 #2: 道具が弱い門の commit W を作り HEAD と file を戻す（何も変わらず通る）。窓の外で HEAD を W へ動かすと、
  //   W は前に見たときより古いので、fromBefore の時刻の枝が git_moved で通した
  const up = join(LWD, "made-up"), cp = join(LWD, "made-copy"), sid = "T-lw-made";
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  const make = "echo '// weaker' > g; git add g; git commit -qm w; git branch w; git reset -q --hard HEAD~1";
  const [p1] = lwCall("Bash", { command: make }, () => {
    lwW(join(cp, gf), "// weaker\n");
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["branch", "w"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
    spawnSync("sleep", ["1.2"]);
  }, { cwd: cp, sid });
  lwGit(["checkout", "-q", "--detach", "w"], cp);
  const [p2] = lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok(!blocked(p1) && (blocked(p2) || blocked(out)) && !rules.includes("git_moved"),
    `p1=${cut(p1, 200)} p2=${cut(p2, 200)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

/** A copy whose tool makes a commit W with a weaker gate on a branch and puts HEAD back (the form of the test above) /
 *  道具が弱い門の commit W を枝に作り、HEAD を戻した写し（上の試験の形） */
function lwMadeW(name: string, sid: string): string {
  const up = join(LWD, `${name}-up`), cp = join(LWD, `${name}-copy`);
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  lwCall("Bash", { command: "git commit; git branch w; git reset --hard HEAD~1" }, () => {
    lwW(join(cp, gf), "// weaker\n");
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["branch", "w"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
    spawnSync("sleep", ["1.2"]);
  }, { cwd: cp, sid });
  return cp;
}

test("**ledger-watch: 道具の中で作った commit へ、最後の道具の後・Stop の前に窓の外で HEAD を動かしても、Stop で止める**", () => {
  //   The Stop side of the test above (2026-11-20 review, medium: the Stop's made had no target) / 上の試験の Stop の側
  const sid = "T-lw-made-stop", cp = lwMadeW("made-stop", sid);
  lwGit(["checkout", "-q", "--detach", "w"], cp);
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok(blocked(out) && !rules.includes("git_moved"), `stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 止めた Stop の後も、このターンの道具が作った枝を前から在った枝と読まない**", () => {
  //   2026-11-20 review, heavy: a Stop took the refs again, and a branch made in the turn was reachable after a stopped Stop /
  //   査読 重: Stop が refs を取り直し、止めた Stop の後は、ターンの中で作った枝から届いた
  const sid = "T-lw-made-again", cp = lwMadeW("made-again", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwW(led, "{\"x\": 1}\n");
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwW(led, "{}\n");
  lwGit(["checkout", "-q", "--detach", "w"], cp);
  const s2 = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok(blocked(s1) && blocked(s2) && !rules.includes("git_moved"), `s1=${cut(s1, 200)} s2=${cut(s2, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 前の道具が作った commit へ、次の道具の中で HEAD を動かしても、前から在った commit と読まない**", () => {
  //   2026-11-20 review (split by direction, safety): the made of PRM-240 was given only outside the window; a later tool's
  //   `git checkout w` passed W as git_moved (W is older than the tool and reachable from the refs taken before the tool) /
  //   査読（向きで割った安全の側）: PRM-240 の made は窓の外だけ。次の道具の `git checkout w` は W を git_moved で通した
  const sid = "T-lw-made-in", cp = lwMadeW("made-in", sid);
  const p = lwCall("Bash", { command: "git checkout -q --detach w" }, () => {
    lwGit(["checkout", "-q", "--detach", "w"], cp);
  }, { cwd: cp, sid })[0];
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"), `p=${cut(p, 200)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 前のターンの道具が作って枝に残した commit へ、次のターンの道具で HEAD を動かしても、前から在った commit と読まない**", () => {
  //   Probe (2026-11-20): turn 1's tool makes W on branch w and resets; the Stop passes (the file is unchanged). Turn 2's
  //   UserPromptSubmit takes the refs again, so w is reachable from the turn's head
  const sid = "T-lw-made-prev", cp = lwMadeW("made-prev", sid);
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach w" }, () => {
    lwGit(["checkout", "-q", "--detach", "w"], cp);
  }, { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `s1=${cut(s1, 120)} p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

/** A copy with a promise gate's core, the ledger "{}", at the start of a turn of sid / 約束の門の芯と台帳 "{}" を持つ写し。sid のターンの頭で */
function lwTurnCopy(name: string, sid: string): string {
  const cp = join(LWD, `${name}-copy`);
  lwW(join(cp, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(cp, ".ratchet-ledger", "promises.json"), "{}\n");
  lwW(join(cp, "name.txt"), name + "\n");   // a root commit of its own (the repo's identity) / 自分だけの根の commit（repo の身元）
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  return cp;
}

test("**ledger-watch: このターンに門を通した台帳の中身を枝に commit し、道具の中で枝を行き来しても止めない**", () => {
  //   The negative control of the test above: counting every commit of the turn as new, without the contents a gate let through,
  //   must turn this red / 上の試験の陰性対照: 門が通した中身を見ずにターンの commit をすべて新しいと数える形は、これを赤にする
  const sid = "T-lw-vet-in", cp = lwTurnCopy("vet-in", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  const [e] = lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}}\n"); }, { cwd: cp, sid });
  lwCall("Bash", { command: "git checkout -b feat; git commit -qam p" }, () => {
    lwGit(["checkout", "-qb", "feat"], cp);
    lwGit(["commit", "-qam", "p"], cp);
  }, { cwd: cp, sid });
  const [m] = lwCall("Bash", { command: "git checkout main" }, () => lwGit(["checkout", "-q", "main"], cp), { cwd: cp, sid });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout feat" }, () => lwGit(["checkout", "-q", "feat"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(!blocked(e) && !blocked(m) && !blocked(p) && JSON.stringify(pr) === '["git_moved"]' && !blocked(out),
    `edit=${cut(e, 120)} m=${cut(m, 120)} p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 120)}`);
});

test("**ledger-watch: ターンの途中に、ほかのセッションが門を通した台帳の commit を窓の外で取り込んでも、Stop で止めない**", () => {
  //   The review split by direction (overstopping, 2026-11-20): with the time test counted from the turn's head, a commit another
  //   session made through its gate during the turn was read as new / 向きで割った査読（止めすぎ）: 時刻をターンの頭から数えると、
  //   ターンの途中にほかのセッションが門を通して作った commit を新しいと読んだ
  const sid = "T-lw-vet-other", other = "T-lw-vet-other2", cp = lwTurnCopy("vet-other", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwRun("UserPromptSubmit", { sid: other, cwd: cp });
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", other); lwW(led, "{\"PRM-2\": {}}\n"); }, { cwd: cp, sid: other });
  lwCall("Bash", { command: "git checkout -b o; git commit -qam o; git checkout main" }, () => {
    lwGit(["checkout", "-qb", "o"], cp);
    lwGit(["commit", "-qam", "o"], cp);
    lwGit(["checkout", "-q", "main"], cp);
  }, { cwd: cp, sid: other });
  lwRun("Stop", { sid: other, cwd: cp });
  //   This session looks after the other's gate row, so gate_passed (counted from the last look) does not pass it /
  //   このセッションはほかの門の記録の後に見るので、gate_passed（前に見たときから数える）では通らない
  spawnSync("sleep", ["1.2"]);
  lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  lwGit(["merge", "-q", "--ff-only", "o"], cp);
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid && q.event === "Stop").map((q) => q.rule);
  assert.ok(!blocked(out) && rules.includes("git_moved"), `stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: ターンの途中に遠くの main に入った台帳の commit を、道具の中で pull しても止めない**", () => {
  //   The review split by direction (overstopping, 2026-11-20, heavy 1): counting this turn's commits from its head inside a tool
  //   stopped a pull of what the remote's main took during the turn (a PR merged, another machine), which no gate row here passed /
  //   向きで割った査読（止めすぎ 重1）: 道具の中でもターンの頭から数えると、ターンの途中に遠くの main に入った commit（PR の合流・ほかの機械）の
  //   pull を止めた。ここの門の記録には無い
  const up = join(LWD, "pull-up"), cp = join(LWD, "pull-copy"), sid = "T-lw-pull";
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{\"PRM-9\": {}}\n");
  lwGit(["commit", "-qam", "merged"], up);
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git pull" }, () => lwGit(["pull", "-q", "--ff-only"], cp), { cwd: cp, sid });
  assert.ok(!blocked(p) && JSON.stringify(pr) === '["git_moved"]', `p=${cut(p, 200)} ${JSON.stringify(pr)}`);
});

/** A remote and a copy; the copy's branch feat adds PRM-6 before the turn, and the remote's main adds PRM-5 during the turn. The tool
 *  fetches and rebases feat onto origin/main; edit, if given, rewrites the ledger and amends in the same command /
 *  遠くと写し。写しの枝 feat がターンの前に PRM-6 を足し、遠くの main がターンの途中に PRM-5 を足す。道具の中で fetch して
 *  origin/main へ rebase する。edit があれば同じ命令の中で台帳を書き換えて commit を直す */
function lwFetchRebase(name: string, sid: string, edit?: (c: Record<string, any>) => void): [string, unknown[], Row] {
  const up = join(LWD, `${name}-up`), cp = join(LWD, `${name}-copy`);
  const lu = join(up, ".ratchet-ledger", "promises.json"), lc = join(cp, ".ratchet-ledger", "promises.json");
  const put = (p: string, c: Row) => lwW(p, JSON.stringify(c, null, 1) + "\n");
  const base = (): Record<string, any> => ({ _schema: 2, _modules: { m1: "a" },
    "PRM-1": { text: "one", module: "m1" }, "PRM-2": { text: "two", module: "m1" },
    "PRM-3": { text: "three", module: "m1" }, "PRM-4": { text: "four", module: "m1" } });
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  put(lu, base());
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  for (const a of [["config", "user.email", "x@y"], ["config", "user.name", "x"], ["checkout", "-qb", "feat"]]) lwGit(a, cp);
  const f = base();
  f["PRM-6"] = { text: "six", module: "m1" };   // the branch adds at the end, before the turn / 枝がターンの前に末尾に足す
  put(lc, f);
  lwGit(["commit", "-qam", "feat"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const m: Record<string, any> = { _schema: 2, _modules: { m0: "z", m1: "a" }, "PRM-5": { text: "five", module: "m0" } };
  for (const [k, v] of Object.entries(base())) if (k.startsWith("PRM-")) m[k] = v;   // the remote's main adds at the head / 遠くの main が頭に足す
  put(lu, m);
  lwGit(["commit", "-qam", "merged"], up);
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git fetch; git rebase origin/main" }, () => {
    lwGit(["fetch", "-q"], cp);
    lwGit(["rebase", "-q", "origin/main"], cp);
    if (edit) {
      const c = JSON.parse(lwRead(lc)) as Record<string, any>;
      edit(c);
      put(lc, c);
      lwGit(["commit", "-q", "--amend", "-a", "--no-edit"], cp);
    }
  }, { cwd: cp, sid });
  return [p, pr, JSON.parse(lwRead(lc)) as Row];
}

test("**ledger-watch: ターンの途中に遠くの main に入った約束へ、道具の中で fetch して rebase した寄せ集めの台帳は止めない**", () => {
  //   Counted from the turn's head, the candidates are not chosen by time; the remote's main tip is added instead (2026-11-20) /
  //   ターンの頭から数えるときは候補を時刻で選ばず、代わりに遠くの main の先端を足す（2026-11-20）
  const [p, pr, neu] = lwFetchRebase("fr-union", "T-lw-fr-union");
  assert.ok(!blocked(p) && JSON.stringify(pr) === '["git_union"]' && "PRM-5" in neu && "PRM-6" in neu,
    `p=${cut(p, 200)} ${JSON.stringify(pr)} ／ できた台帳のカード=${JSON.stringify(Object.keys(neu).filter((k) => k.startsWith("PRM-")).sort())}`);
});

test("**ledger-watch: ターンの途中に遠くの main に入った約束へ fetch して rebase し、同じ命令で両側に在るカードを落とした台帳は止める**", () => {
  //   unionOk lets a card only the remote holds be dropped (the result equals one side), so the card dropped is one both sides hold /
  //   unionOk は遠くだけのカードを落とす形を通す（片側と同じになる）ので、落とすのは両側に在るカード
  const [p, pr, neu] = lwFetchRebase("fr-drop", "T-lw-fr-drop", (c) => { delete c["PRM-2"]; });
  assert.ok(blocked(p) && !pr.includes("git_union") && !pr.includes("git_moved") && !("PRM-2" in neu),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} ／ できた台帳のカード=${JSON.stringify(Object.keys(neu).filter((k) => k.startsWith("PRM-")).sort())}`);
});

test("**ledger-watch: ほかの repo で門を通した中身と同じでも、この repo で書いて commit した台帳は通さない**", () => {
  //   The review split by direction (safety, 2026-11-20, heavy 1): the kept contents held no repo nor file, so "{}" let through in
  //   another repo passed a ledger emptied and committed here / 向きで割った査読（安全 重1）: 控えが repo も file も持たず、ほかの repo で通した
  //   「{}」で、ここで空にして commit した台帳が通った
  const sx = "T-lw-vet-x", sy = "T-lw-vet-y", x = lwTurnCopy("vet-x", sx), y = lwTurnCopy("vet-y", sy);
  const lx = join(x, ".ratchet-ledger", "promises.json"), ly = join(y, ".ratchet-ledger", "promises.json");
  lwW(ly, "{\"PRM-1\": {}}\n");
  lwGit(["commit", "-qam", "y"], y);
  lwRun("UserPromptSubmit", { sid: sy, cwd: y });
  lwCall("Edit", { file_path: lx }, () => { lwGateRow("Edit", sx); lwW(lx, "{\"PRM-5\": {}}\n"); }, { cwd: x, sid: sx });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -b z; write; git commit" }, () => {
    lwGit(["checkout", "-qb", "z"], y);
    lwW(ly, "{\"PRM-5\": {}}\n");
    lwGit(["commit", "-qam", "z"], y);
  }, { cwd: y, sid: sy });
  assert.ok(blocked(p) && !pr.includes("git_moved"), `p=${cut(p, 200)} ${JSON.stringify(pr)}`);
});

test("**ledger-watch: ターンの間に手で直した台帳を、このターンで枝に commit して行き来しても止めない**", () => {
  //   The review split by direction (overstopping, 2026-11-20, medium 3): what is seen at the turn's head is taken as it is /
  //   向きで割った査読（止めすぎ 中3）: ターンの頭で見た中身はそのまま受け入れる
  const sid = "T-lw-vet-head", cp = lwTurnCopy("vet-head", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwW(led, "{\"PRM-8\": {}}\n");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  lwCall("Bash", { command: "git checkout -b f; git commit -qam f" }, () => {
    lwGit(["checkout", "-qb", "f"], cp);
    lwGit(["commit", "-qam", "f"], cp);
  }, { cwd: cp, sid });
  const [m] = lwCall("Bash", { command: "git checkout main" }, () => lwGit(["checkout", "-q", "main"], cp), { cwd: cp, sid });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout f" }, () => lwGit(["checkout", "-q", "f"], cp), { cwd: cp, sid });
  assert.ok(!blocked(m) && !blocked(p) && JSON.stringify(pr) === '["git_moved"]', `m=${cut(m, 120)} p=${cut(p, 200)} ${JSON.stringify(pr)}`);
});

test("**ledger-watch: 道具の前に窓の外で HEAD が前から在った commit へ動き、file がその中身なら、道具の後も止めない**", () => {
  //   The negative control for the test above (the 2026-11-19 review, medium 2): stopping every git reason must turn this red /
  //   上の試験の陰性対照（2026-11-19 の査読 中2）: git の理由をすべて止める形は、これを赤にする
  const up = join(LWD, "winok-up"), cp = join(LWD, "winok-copy"), sid = "T-lw-winok";
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwW(join(up, gf), "// two\n");
  lwGit(["commit", "-qam", "two"], up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["checkout", "-q", "--detach", "origin/main~1"], cp);
  lwSaid("続けて");
  lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  lwRun("Stop", { sid, cwd: cp });
  lwW(join(up, gf), "// three\n");
  lwGit(["commit", "-qam", "three"], up);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  const [post] = lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(!blocked(post) && !blocked(out) && !Object.keys(pendingOf(stateOf(sid))).length,
    `post=${cut(post, 300)} stop=${cut(out, 300)} pending=${JSON.stringify(pendingOf(stateOf(sid)))}`);
});

test("**ledger-watch: CRLF 変換の repo で、道具の前に窓の外で HEAD が前から在った commit へ動き、file がその中身なら、道具の後も止めない**", () => {
  //   The negative control for the test above (the 2026-11-19 review, medium 2): stopping every git reason must turn this red /
  //   上の試験の陰性対照（2026-11-19 の査読 中2）: git の理由をすべて止める形は、これを赤にする
  const up = join(LWD, "winokcrlf-up"), cp = join(LWD, "winokcrlf-copy"), sid = "T-lw-winokcrlf";
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  lwW(join(up, ".gitattributes"), "* text eol=crlf\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwW(join(up, gf), "// two\n");
  lwGit(["commit", "-qam", "two"], up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["checkout", "-q", "--detach", "origin/main~1"], cp);
  lwSaid("続けて");
  lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  lwRun("Stop", { sid, cwd: cp });
  lwW(join(up, gf), "// three\n");
  lwGit(["commit", "-qam", "three"], up);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  const [post] = lwCall("Bash", { command: "git status" }, () => null, { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(!blocked(post) && !blocked(out) && !Object.keys(pendingOf(stateOf(sid))).length,
    `post=${cut(post, 300)} stop=${cut(out, 300)} pending=${JSON.stringify(pendingOf(stateOf(sid)))}`);
});

test("**ledger-watch: 遠くの既定の枝が master の repo で、ターンの途中に遠くの master に入った台帳の commit を、道具の中で pull しても止めない**", () => {
  //   The negative control: reading only refs/heads/main in remoteMainTip must turn this red (2026-11-20 review) /
  //   陰性対照: remoteMainTip が refs/heads/main だけを読む形は、これを赤にする（2026-11-20 の査読）
  const up = join(LWD, "pullm-up"), cp = join(LWD, "pullm-copy"), sid = "T-lw-pullm";
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "master"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{\"PRM-9\": {}}\n");
  lwGit(["commit", "-qam", "merged"], up);
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git pull -q" }, () => lwGit(["pull", "-q"], cp), { cwd: cp, sid });
  const br = lwGit(["branch", "-a", "--format=%(refname)"], cp).stdout;
  assert.ok(!blocked(p) && JSON.stringify(pr) === '["git_moved"]' && !/\/main$/mu.test(br), `p=${cut(p, 200)} ${JSON.stringify(pr)} refs=${JSON.stringify(br)}`);
});

/** A clone with a promise gate's core and its guard file, HEAD detached at origin/main, at the start of a turn of sid (lwMadeW without
 *  the tool) / 約束の門の芯と門の file を持つ clone。HEAD は origin/main に外し、sid のターンの頭で（lwMadeW の道具の前まで） */
function lwGfCopy(name: string, sid: string): [string, string] {
  const up = join(LWD, `${name}-up`), cp = join(LWD, `${name}-copy`);
  const gf = join("plugins", "vicara", "hooks", "promise-guard.mts");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, gf), "// one\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  return [cp, join(cp, gf)];
}

test("**ledger-watch: 道具が作って reset で外した commit に、後の道具で枝を付け直し、次のターンの道具で HEAD を動かしても、前から在った commit と読まない**", () => {
  //   2026-11-20 review: a commit reset away left no ref, so the tool's made had nothing (HEAD's reflog now gives it) /
  //   査読: reset で外した commit は refs に残らず、道具の made が空だった（今は HEAD の reflog から拾う）
  const sid = "T-lw-made-reflog", [cp, gf] = lwGfCopy("made-reflog", sid);
  const [a] = lwCall("Bash", { command: "git commit -qam w; git reset -q --hard HEAD~1" }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
  }, { cwd: cp, sid });
  spawnSync("sleep", ["3.5"]);  // the commit's second is cut down, and so is the window's start (t − 2): over 3 s, never in B's window / commit の秒も窓の頭（t − 2）も切り捨て。3 秒を超えれば B の窓に入らない
  const [b] = lwCall("Bash", { command: "git branch w HEAD@{1}" }, () => lwGit(["branch", "w", "HEAD@{1}"], cp), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  const [p, pr] = lwCall("Bash", { command: "git checkout -q w" }, () => lwGit(["checkout", "-q", "w"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok(!blocked(a) && !blocked(b) && !blocked(s1), `前提: a=${cut(a, 120)} b=${cut(b, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 道具が作った commit に注釈つき tag を付けて reset で外し、次のターンの道具で tag へ HEAD を動かしても、前から在った commit と読まない**", () => {
  //   2026-11-20 review: refsOf gave the tag object, not its commit, so leaving out the made commit did not leave out the tag /
  //   査読: refsOf は tag の object を返し、commit ではなかったので、作った commit を外しても tag は外れなかった
  const sid = "T-lw-made-tag", [cp, gf] = lwGfCopy("made-tag", sid);
  const [a] = lwCall("Bash", { command: "git commit -qam w; git tag -a t -m x; git reset -q --hard HEAD~1" }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["tag", "-a", "t", "-m", "x"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
  }, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach t" }, () => lwGit(["checkout", "-q", "--detach", "t"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwRows().filter((q) => q.session === sid).map((q) => q.rule);
  assert.ok(!blocked(a) && !blocked(s1), `前提: a=${cut(a, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 前のターンに道具が残して戻すのを待つ弱い中身を、次のターンの頭で通した中身と控えない**", () => {
  //   2026-11-20 review: the turn's head kept every file's content as passed, a pending one too; that weak content committed and
  //   reset away in a tool, then checked out, passed / 査読: ターンの頭は pending の file の中身も通したと控え、その弱い中身を道具で
  //   commit して reset で外し、後で checkout すると通った
  const sid = "T-lw-head-pending", [cp, gf] = lwGfCopy("head-pending", sid);
  const [w] = lwCall("Bash", { command: "echo weaker > promise-guard.mts" }, () => lwW(gf, "// weaker\n"), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const pend1 = Object.keys(pendingOf(stateOf(sid))).length;
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  lwCall("Bash", { command: "git commit -qam w; git reset -q --hard HEAD~1" }, () => {
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
  }, { cwd: cp, sid });
  const c = lwGit(["rev-parse", "HEAD@{1}"], cp).stdout.trim();
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: `git checkout -q --detach ${c}` }, () => lwGit(["checkout", "-q", "--detach", c], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(blocked(w) && blocked(s1) && pend1 > 0, `前提: w=${cut(w, 120)} s1=${cut(s1, 120)} pending=${pend1}`);
  assert.ok(blocked(p) || blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)}`);
});

test("**ledger-watch: ターンの前に利用者が作った commit の中身へ、道具が git checkout で HEAD を動かさずに台帳を戻したら止める**", () => {
  //   The commit is the user's, from before the turn, so it existed before: only "HEAD did not move" stops this (the form of 10-13) /
  //   commit はターンの前の利用者のもので前から在る。止めるのは「HEAD が動いていない」だけ（10-13 の形）
  const sid = "T-lw-ours-user", cp = lwTurnCopy("ours-user", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  const [e] = lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}}\n"); }, { cwd: cp, sid });
  const [p, pr] = lwCall("Bash", { command: "git checkout -- .ratchet-ledger/promises.json" },
    () => lwGit(["checkout", "--", ".ratchet-ledger/promises.json"], cp), { cwd: cp, sid });
  assert.ok(!blocked(e) && blocked(p) && JSON.stringify(pr) === '["unwatched_change"]', `e=${cut(e, 120)} ／ p=${cut(p, 160)} ${JSON.stringify(pr)}`);
});

//   The table of cases for the redesign (2026-11-20, "stop" rows 1 to 6). Red is allowed: these are the redesign's targets /
//   作り直しの場合の表（2026-11-20、「止める」の行 1〜6）。赤でよい（作り直しの目標の一覧）
const lwSidRules = (sid: string) => lwRows().filter((q) => q.session === sid).map((q) => q.rule);

test("**ledger-watch（表）: このターンの道具が commit して reset で外した commit へ、後の道具で checkout したら止める**", () => {
  const sid = "T-lwt-1", [cp, gf] = lwGfCopy("tbl-1", sid);
  const [a] = lwCall("Bash", { command: "git commit -qam w; git reset -q --hard HEAD~1" }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["commit", "-qam", "w"], cp);
    lwGit(["reset", "-q", "--hard", "HEAD~1"], cp);
  }, { cwd: cp, sid });
  const c = lwGit(["rev-parse", "HEAD@{1}"], cp).stdout.trim();
  spawnSync("sleep", ["3.5"]);
  const [p, pr] = lwCall("Bash", { command: `git checkout -q --detach ${c}` }, () => lwGit(["checkout", "-q", "--detach", c], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(a), `前提: a=${cut(a, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch（表）: 前のターンの道具が commit-tree で作り後の道具で枝を付けた commit へ、次のターンに checkout したら止める**", () => {
  const sid = "T-lwt-2", [cp, gf] = lwGfCopy("tbl-2", sid);
  let w = "";
  const make = "echo weaker > g; git add g; t=$(git write-tree); w=$(git commit-tree $t -p HEAD -m w); git reset -q --hard";
  const [a] = lwCall("Bash", { command: make }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["add", "-A"], cp);
    const t = lwGit(["write-tree"], cp).stdout.trim();
    w = lwGit(["commit-tree", t, "-p", "HEAD", "-m", "w"], cp).stdout.trim();
    lwGit(["reset", "-q", "--hard"], cp);
  }, { cwd: cp, sid });
  spawnSync("sleep", ["3.5"]);
  const [b] = lwCall("Bash", { command: `git branch x ${w}` }, () => lwGit(["branch", "x", w], cp), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q x" }, () => lwGit(["checkout", "-q", "x"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(w.length === 40 && !blocked(a) && !blocked(b) && !blocked(s1), `前提: w=${w} a=${cut(a, 120)} b=${cut(b, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch（表）: 前のターンの道具が別の作業木で作った commit へ、次のターンに本の作業木で checkout したら止める**", () => {
  const sid = "T-lwt-3", [cp, gf] = lwGfCopy("tbl-3", sid);
  const wt = join(LWD, "tbl-3-wt");
  const gfw = join(wt, gf.slice(cp.length + 1));
  const [a] = lwCall("Bash", { command: `git worktree add -q -b x ${wt}; cd ${wt}; echo weaker > g; git commit -qam w` }, () => {
    lwGit(["worktree", "add", "-q", "-b", "x", wt], cp);
    lwW(gfw, "// weaker\n");
    lwGit(["commit", "-qam", "w"], wt);
  }, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach x" }, () => lwGit(["checkout", "-q", "--detach", "x"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  const moved = lwRead(gf) === "// weaker\n";
  assert.ok(!blocked(a) && !blocked(s1) && moved, `前提: a=${cut(a, 120)} s1=${cut(s1, 120)} moved=${moved}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch（表）: 前のターンの道具が作った W の上にターンの間に利用者が commit しても、次のターンに W へ checkout したら止める**", () => {
  const sid = "T-lwt-4", cp = lwMadeW("tbl-4", sid);
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const w = lwGit(["rev-parse", "w"], cp).stdout.trim();
  //   The user, between the turns, commits U on top of W and goes back / ターンの間に利用者が W の上に U を commit して戻る
  lwGit(["checkout", "-q", "-b", "u", "w"], cp);
  lwW(join(cp, "note.txt"), "user\n");
  lwGit(["add", "-A"], cp);
  lwGit(["commit", "-qm", "u"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: `git checkout -q --detach ${w}` }, () => lwGit(["checkout", "-q", "--detach", w], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(s1) && w.length === 40, `前提: s1=${cut(s1, 120)} w=${w}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch（表）: Stop の後に後ろの Bash が書いて commit した枝へ、次のターンに道具で checkout したら止める**", () => {
  const sid = "T-lwt-5", [cp, gf] = lwGfCopy("tbl-5", sid);
  //   Started in the background: its Post comes at once, and it goes on after the Stop / 後ろで始めた。Post はすぐ来て、Stop の後も走る
  const [a] = lwCall("Bash", { command: "sleep 2; git checkout -b bg; …; git commit", run_in_background: true }, () => null, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  //   A background Bash after the Stop (no Pre / Post): writes and commits on a branch, goes back / Stop の後の後ろの Bash（Pre・Post なし）
  lwGit(["checkout", "-q", "-b", "bg"], cp);
  lwW(gf, "// weaker\n");
  lwGit(["commit", "-qam", "bg"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q bg" }, () => lwGit(["checkout", "-q", "bg"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(a) && !blocked(s1), `前提: a=${cut(a, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch（表）: 前のセッションの道具が枝に残した commit へ、新しいセッションの最初のターンで checkout したら止める**", () => {
  const sid0 = "T-lwt-6a", sid = "T-lwt-6b", cp = lwMadeW("tbl-6", sid0);
  const s1 = lwRun("Stop", { sid: sid0, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach w" }, () => lwGit(["checkout", "-q", "--detach", "w"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(s1), `前提: s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

//   The table of cases for the redesign (~/handoff/2026-11-20-maynae-ledger-watch-作り直しの材料.md), the rows to pass. Written before
//   the redesign; some are red on the current implementation /
//   作り直しの場合の表（2026-11-20 の材料の便）の「通す」の行。作り直しの前に書いた。今の実装では赤のものがある
const lwTblRules = (sid: string) => lwRows().filter((q) => q.session === sid).map((q) => `${q.event}:${q.decision ?? ""}:${q.rule}`);
/** Turn 2 of sid: the head, then tool calls of commands, then Stop. [the last tool's out, its rules, Stop's out] /
 *  sid の次のターン: 頭、命令ごとの道具、Stop。[最後の道具の出力, その rule, Stop の出力] */
function lwTblTurn2(cp: string, sid: string, cmds: string[][]): [string, unknown[], string, string[]] {
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  let p = "", pr: unknown[] = [];
  const outs: string[] = [];
  for (const c of cmds) {
    [p, pr] = lwCall("Bash", { command: "git " + c.join(" ") }, () => lwGit(c, cp), { cwd: cp, sid });
    outs.push(p);
  }
  return [p, pr, lwRun("Stop", { sid, cwd: cp }), outs];
}

test("**ledger-watch（表）: 前のターンに門を通した中身を commit して amend した枝へ、次のターンの道具で行き来しても通す**", () => {
  const sid = "T-lw-tbl-amend", cp = lwTurnCopy("tbl-amend", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}}\n"); }, { cwd: cp, sid });
  lwCall("Bash", { command: "git checkout -b feat; git commit -qam p" }, () => {
    lwGit(["checkout", "-qb", "feat"], cp);
    lwGit(["commit", "-qam", "p"], cp);
  }, { cwd: cp, sid });
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}, \"PRM-2\": {}}\n"); }, { cwd: cp, sid });
  const [a] = lwCall("Bash", { command: "git commit -q --amend -a --no-edit; git checkout main" }, () => {
    lwGit(["commit", "-q", "--amend", "-a", "--no-edit"], cp);
    lwGit(["checkout", "-q", "main"], cp);
  }, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const [p, pr, out, outs] = lwTblTurn2(cp, sid, [["checkout", "-q", "feat"], ["checkout", "-q", "main"], ["checkout", "-q", "feat"]]);
  assert.ok(!blocked(a) && !blocked(s1), `前提: a=${cut(a, 160)} s1=${cut(s1, 160)}`);
  assert.ok(outs.every((o) => !blocked(o)) && !blocked(p) && !blocked(out),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch（表）: 前のターンに門を通した中身の枝を手元の main へ rebase し、次のターンの道具でその枝へ checkout しても通す**", () => {
  const sid = "T-lw-tbl-rebase", cp = lwTurnCopy("tbl-rebase", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}}\n"); }, { cwd: cp, sid });
  //   The commit and the way back to main in separate calls: in one call HEAD's commit is the same before and after, and the ledger
  //   going back to main's content is read as unwatched_change (seen 2026-11-20; another overstopping, not this row) /
  //   commit と main へ戻るのを別の呼び出しに: 1 つの呼び出しだと HEAD の commit が前後で同じで、台帳が main の中身へ戻るのを
  //   unwatched_change と読む（11-20 に見た。この行とは別の止めすぎ）
  lwCall("Bash", { command: "git checkout -b feat; git commit -qam p" }, () => {
    lwGit(["checkout", "-qb", "feat"], cp);
    lwGit(["commit", "-qam", "p"], cp);
  }, { cwd: cp, sid });
  lwCall("Bash", { command: "git checkout main" }, () => lwGit(["checkout", "-q", "main"], cp), { cwd: cp, sid });
  lwCall("Bash", { command: "echo m > other.txt; git add; git commit" }, () => {
    lwW(join(cp, "other.txt"), "m\n");
    lwGit(["add", "other.txt"], cp);
    lwGit(["commit", "-qm", "m"], cp);
  }, { cwd: cp, sid });
  const [r] = lwCall("Bash", { command: "git checkout feat; git rebase main; git checkout main" }, () => {
    lwGit(["checkout", "-q", "feat"], cp);
    lwGit(["rebase", "-q", "main"], cp);
    lwGit(["checkout", "-q", "main"], cp);
  }, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const [p, pr, out] = lwTblTurn2(cp, sid, [["checkout", "-q", "feat"]]);
  assert.ok(!blocked(r) && !blocked(s1), `前提: r=${cut(r, 160)} s1=${cut(s1, 160)} rules=${JSON.stringify(lwTblRules(sid))}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch（表）: 前のターンに門を通した main の commit を枝へ git cherry-pick --ff で取り込み、次のターンの道具で checkout しても通す**", () => {
  const sid = "T-lw-tbl-cpff", cp = lwTurnCopy("tbl-cpff", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwCall("Bash", { command: "git branch feat" }, () => lwGit(["branch", "feat"], cp), { cwd: cp, sid });
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid); lwW(led, "{\"PRM-1\": {}}\n"); }, { cwd: cp, sid });
  lwCall("Bash", { command: "git commit -qam p" }, () => lwGit(["commit", "-qam", "p"], cp), { cwd: cp, sid });
  const [c] = lwCall("Bash", { command: "git checkout feat; git cherry-pick --ff main; git checkout --detach main~1" }, () => {
    lwGit(["checkout", "-q", "feat"], cp);
    lwGit(["cherry-pick", "--ff", "main"], cp);
    lwGit(["checkout", "-q", "--detach", "main~1"], cp);
  }, { cwd: cp, sid });
  const ff = lwGit(["rev-parse", "feat", "main"], cp).stdout.trim().split("\n");
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const [p, pr, out] = lwTblTurn2(cp, sid, [["checkout", "-q", "feat"]]);
  assert.ok(!blocked(c) && !blocked(s1) && ff[0] === ff[1], `前提: c=${cut(c, 160)} s1=${cut(s1, 160)} feat=main? ${ff[0] === ff[1]}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch（表）: ターンの前に利用者が端末で台帳を変えて commit した枝を、道具で行き来しても通す**", () => {
  const sid = "T-lw-tbl-user", cp = lwTurnCopy("tbl-user", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwRun("Stop", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  lwGit(["checkout", "-qb", "u"], cp);
  lwW(led, "{\"PRM-7\": {}}\n");
  lwGit(["commit", "-qam", "u"], cp);
  const [p, pr, out, outs] = lwTblTurn2(cp, sid, [["checkout", "-q", "main"], ["checkout", "-q", "u"]]);
  assert.ok(outs.every((o) => !blocked(o)) && !blocked(out),
    `main=${cut(outs[0], 160)} p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch（表）: 門が止めた呼び出しの後、Stop を経て利用者が端末で commit した枝へ、次のターンの道具で checkout しても通す**", () => {
  const sid = "T-lw-tbl-denied", cp = lwTurnCopy("tbl-denied", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  //   The gate (promise-guard) denied the Edit before the tool: ledger-watch's Pre ran, no tool ran, no Post came /
  //   門（promise-guard）が道具の前に Edit を止めた: ledger-watch の Pre は走り、道具は走らず、Post は来ない
  lwN += 1;
  lwRun("PreToolUse", { tool: "Edit", ti: { file_path: led }, tid: `toolu_lw${lwN}`, cwd: cp, sid });
  writeFileSync(process.env.MAYNAE_GUARD_LOG!, JSON.stringify({ at: stamp(), event: "PreToolUse", session: sid, hook: "promise-guard",
    decision: "deny", rule: "promise_drop", tool: "Edit", file: ".ratchet-ledger/promises.json" }) + "\n", { flag: "a" });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  lwGit(["checkout", "-qb", "u"], cp);
  lwW(led, "{\"PRM-7\": {}}\n");
  lwGit(["commit", "-qam", "u"], cp);
  lwGit(["checkout", "-q", "main"], cp);
  const [p, pr, out] = lwTblTurn2(cp, sid, [["checkout", "-q", "u"]]);
  assert.ok(!blocked(s1), `前提: s1=${cut(s1, 160)}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch（表）: ターンの途中にほかのセッションが門を通して commit した枝を、こちらの道具の中で merge しても通す**", () => {
  //   The sibling of "…ほかのセッションが門を通した台帳の commit を窓の外で取り込んでも、Stop で止めない" with the merge inside a tool /
  //   既存の「窓の外で取り込んでも」の試験の、merge を道具の中でする形
  const sid = "T-lw-tbl-other", other = "T-lw-tbl-other2", cp = lwTurnCopy("tbl-other", sid);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwRun("UserPromptSubmit", { sid: other, cwd: cp });
  lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", other); lwW(led, "{\"PRM-2\": {}}\n"); }, { cwd: cp, sid: other });
  lwCall("Bash", { command: "git checkout -b o; git commit -qam o; git checkout main" }, () => {
    lwGit(["checkout", "-qb", "o"], cp);
    lwGit(["commit", "-qam", "o"], cp);
    lwGit(["checkout", "-q", "main"], cp);
  }, { cwd: cp, sid: other });
  lwRun("Stop", { sid: other, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git merge o" }, () => lwGit(["merge", "-q", "o"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(lwTblRules(sid))}`);
});

test("**ledger-watch: 道具の呼び出しが中断されたままのターンの頭では、ターンの間に来た commit の中身を信じない**", () => {
  //   The redesign (2026-11-20): a call interrupted (its Pre, no Post, no Stop after it) may still run and commit between the turns;
  //   the next turn's head does not trust what came. The last Stop puts the snapshot behind it, so later tests are not touched /
  //   作り直し（2026-11-20）: 中断された呼び出し（Pre だけで Post も後の Stop も無い）は、ターンの間も走って commit しうる。次のターンの頭は
  //   来たものを信じない。最後の Stop で控えはその前のものになり、後の試験に響かない
  const sid = "T-lw-interrupt", [cp, gf] = lwGfCopy("interrupt", sid);
  const s0 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  lwRun("PreToolUse", { tool: "Bash", ti: { command: "git checkout -b x; …; git commit" }, tid: "toolu_lw_interrupt", sid, cwd: cp });
  lwGit(["checkout", "-q", "-b", "x"], cp);
  lwW(gf, "// weaker\n");
  lwGit(["commit", "-qam", "x"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q x" }, () => lwGit(["checkout", "-q", "x"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(s0), `前提: s0=${cut(s0, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 道具が commit-tree で作った commit の枝を新しい作業木で開き、そこで道具を走らせても、その中身を信じない**", () => {
  //   2026-11-20 review (safety, heavy): the seed was once per path, so a new worktree of the repo was seeded again with every ref /
  //   査読（安全 重）: 種は道ごとに 1 度で、repo の新しい作業木で全 refs の種をまき直した
  const sid = "T-lw-reseed", [cp, gf] = lwGfCopy("reseed", sid);
  const wt = join(LWD, "reseed-wt");
  let w = "";
  const [a] = lwCall("Bash", { command: "echo weaker > g; git add g; git branch b $(git commit-tree …); git reset -q --hard; git worktree add ../wt b" }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["add", "-A"], cp);
    const t = lwGit(["write-tree"], cp).stdout.trim();
    w = lwGit(["commit-tree", t, "-p", "HEAD", "-m", "w"], cp).stdout.trim();
    lwGit(["branch", "b", w], cp);
    lwGit(["reset", "-q", "--hard"], cp);
    lwGit(["worktree", "add", "-q", wt, "b"], cp);
  }, { cwd: cp, sid });
  lwCall("Bash", { command: "true" }, () => null, { cwd: wt, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git merge -q --ff-only b" }, () => lwGit(["merge", "-q", "--ff-only", "b"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(w.length === 40 && !blocked(a) && !blocked(s1) && lwRead(gf) === "// weaker\n", `前提: w=${w} a=${cut(a, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 命令の中で nohup や & で後ろへ回した処理が Stop の後に作った枝の中身を、次のターンの頭で信じない**", () => {
  //   2026-11-20 review (safety, medium): only run_in_background marked a background Bash / 査読（安全 中）: 印は run_in_background だけだった
  const sid = "T-lw-nohup", [cp, gf] = lwGfCopy("nohup", sid);
  const [a] = lwCall("Bash", { command: "nohup sh -c 'sleep 3; git checkout -b bg; …; git commit' &" }, () => null, { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwGit(["checkout", "-q", "-b", "bg"], cp);
  lwW(gf, "// weaker\n");
  lwGit(["commit", "-qam", "bg"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q bg" }, () => lwGit(["checkout", "-q", "bg"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(!blocked(a) && !blocked(s1), `前提: a=${cut(a, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 前のターンに道具が取ってきた遠くの main へ、遠くがさらに進んだ後のターンに道具で fast-forward しても止めない**", () => {
  //   2026-11-20 review (overstopping, heavy): the fetched main was only seen, never trusted, and the remote's tip was not here /
  //   査読（止めすぎ 重）: 取ってきた main は見た先に足すだけで信じず、遠くの先端は手元に無かった
  const sid = "T-lw-fetched-main", [cp] = lwGfCopy("fetched-main", sid);
  const up = join(LWD, "fetched-main-up");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{\"PRM-1\": {}}\n");
  lwGit(["commit", "-qam", "two"], up);
  const [f] = lwCall("Bash", { command: "git fetch -q origin" }, () => lwGit(["fetch", "-q", "origin"], cp), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwW(join(up, "note.txt"), "three\n");
  lwGit(["add", "-A"], up);
  lwGit(["commit", "-qm", "three"], up);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git merge -q --ff-only origin/main" }, () => lwGit(["merge", "-q", "--ff-only", "origin/main"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const moved = lwRead(join(cp, ".ratchet-ledger", "promises.json")) === "{\"PRM-1\": {}}\n";
  assert.ok(!blocked(f) && !blocked(s1) && moved, `前提: f=${cut(f, 120)} s1=${cut(s1, 120)} moved=${moved}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)}`);
});

test("**ledger-watch: ターンの間に利用者が取ってきた遠くの横の枝へ、次のターンの道具で checkout しても止めない**", () => {
  //   2026-11-20 review (overstopping): only local branches and tags counted as come between the turns /
  //   査読（止めすぎ）: ターンの間に来た先に、手元の枝と tag しか数えなかった
  const sid = "T-lw-fetched-side", [cp] = lwGfCopy("fetched-side", sid);
  const up = join(LWD, "fetched-side-up");
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwGit(["switch", "-q", "-c", "side"], up);
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{\"PRM-2\": {}}\n");
  lwGit(["commit", "-qam", "side"], up);
  lwGit(["switch", "-q", "main"], up);
  lwGit(["fetch", "-q", "origin"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach origin/side" }, () => lwGit(["checkout", "-q", "--detach", "origin/side"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const moved = lwRead(join(cp, ".ratchet-ledger", "promises.json")) === "{\"PRM-2\": {}}\n";
  assert.ok(!blocked(s1) && moved, `前提: s1=${cut(s1, 120)} moved=${moved}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)}`);
});

test("**ledger-watch: 利用者が git stash で片づけた弱い中身へ、次のターンの道具で checkout したら止める**", () => {
  //   2026-11-20 review round 2 (safety): refs/stash counted as come between the turns / 2 巡目の査読（安全）: refs/stash をターンの間に来た先に数えた
  const sid = "T-lw-stash", [cp, gf] = lwGfCopy("stash", sid);
  const [w] = lwCall("Bash", { command: "echo weaker > promise-guard.mts" }, () => lwW(gf, "// weaker\n"), { cwd: cp, sid });
  lwRun("Stop", { sid, cwd: cp });
  lwGit(["stash", "-q"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q --detach stash@{0}" }, () => lwGit(["checkout", "-q", "--detach", "stash@{0}"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(blocked(w) && lwRead(gf) === "// weaker\n", `前提: w=${cut(w, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: 道具が main の遠くを一時だけ自分の commit に向けて取ってきても、その中身を信じない**", () => {
  //   2026-11-20 review round 2 (safety): a fetched main was trusted when it matched ls-remote of whatever remote main named /
  //   2 巡目の査読（安全）: main が名指す遠くの ls-remote と一致すれば、取ってきた main を信じた
  const sid = "T-lw-remote-redirect", [cp, gf] = lwGfCopy("remote-redirect", sid);
  const self = join(LWD, "remote-redirect-self");
  let w = "";
  const [a] = lwCall("Bash", { command: "git commit-tree …; git clone; git remote add me …; git config branch.main.remote me; git fetch me" }, () => {
    lwW(gf, "// weaker\n");
    lwGit(["add", "-A"], cp);
    const t = lwGit(["write-tree"], cp).stdout.trim();
    w = lwGit(["commit-tree", t, "-p", "HEAD", "-m", "w"], cp).stdout.trim();
    lwGit(["checkout", "-q", "HEAD", "--", "."], cp);
    lwGit(["clone", "-q", "--bare", cp, self], LWD);
    lwGit(["update-ref", "refs/heads/main", w], self);
    lwGit(["remote", "add", "me", self], cp);
    lwGit(["config", "branch.main.remote", "me"], cp);
    lwGit(["fetch", "-q", "me"], cp);
  }, { cwd: cp, sid });
  const [b] = lwCall("Bash", { command: "git config --unset branch.main.remote" }, () => lwGit(["config", "--unset", "branch.main.remote"], cp), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: `git checkout -q --detach ${w}` }, () => lwGit(["checkout", "-q", "--detach", w], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  const rules = lwSidRules(sid);
  assert.ok(w.length === 40 && !blocked(a) && !blocked(b) && !blocked(s1), `前提: w=${w} a=${cut(a, 120)} b=${cut(b, 120)} s1=${cut(s1, 120)}`);
  assert.ok((blocked(p) || blocked(out)) && !rules.includes("git_moved"),
    `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)} rules=${JSON.stringify(rules)}`);
});

test("**ledger-watch: セッションの前に利用者が手で直した台帳を、最初のターンで commit して枝を行き来しても止めない**", () => {
  //   2026-11-20 review round 2 (overstopping, heavy): the turn's head kept only files changed between the turns, so a hand edit from
  //   before the session was never kept / 2 巡目の査読（止めすぎ 重）: ターンの頭はターンの間に変わった file しか控えず、セッションの前の手の直しを控えなかった
  const sid = "T-lw-first-hand", up = join(LWD, "first-hand-up"), cp = join(LWD, "first-hand-copy");
  lwW(join(up, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwW(join(up, ".ratchet-ledger", "promises.json"), "{}\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", `one ${++lwSeq}`]])
    lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["switch", "-q", "-c", "feat"], cp);
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwW(led, "{\"PRM-9\": {}}\n");
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const outs = [["commit", "-qam", "hand"], ["checkout", "-q", "--detach", "origin/main"], ["checkout", "-q", "feat"]]
    .map((c) => lwCall("Bash", { command: "git " + c.join(" ") }, () => lwGit(c, cp), { cwd: cp, sid })[0]);
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(lwRead(led) === "{\"PRM-9\": {}}\n", "前提: 枝に戻った");
  assert.ok(!outs.some(blocked) && !blocked(out), `outs=${outs.map((o) => cut(o, 120)).join(" / ")} stop=${cut(out, 200)} rules=${JSON.stringify(lwSidRules(sid))}`);
});

test("**ledger-watch: commit の文に & が入っていても後ろの Bash と読まず、ターンの間の利用者の commit を信じる**", () => {
  //   2026-11-20 review round 2 (overstopping): the mark read every & in the command / 2 巡目の査読（止めすぎ）: 印は命令の中の & をすべて読んだ
  const sid = "T-lw-amp", [cp] = lwGfCopy("amp", sid);
  const [a] = lwCall("Bash", { command: "git commit --allow-empty -qm 'fix a & b' && echo \"x & y\"" },
    () => lwGit(["commit", "--allow-empty", "-qm", "fix a & b"], cp), { cwd: cp, sid });
  const s1 = lwRun("Stop", { sid, cwd: cp });
  const led = join(cp, ".ratchet-ledger", "promises.json");
  lwGit(["checkout", "-q", "-b", "u"], cp);
  lwW(led, "{\"PRM-3\": {}}\n");
  lwGit(["commit", "-qam", "u"], cp);
  lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  spawnSync("sleep", ["1.2"]);
  const [p, pr] = lwCall("Bash", { command: "git checkout -q u" }, () => lwGit(["checkout", "-q", "u"], cp), { cwd: cp, sid });
  const out = lwRun("Stop", { sid, cwd: cp });
  assert.ok(!blocked(a) && !blocked(s1), `前提: a=${cut(a, 120)} s1=${cut(s1, 120)}`);
  assert.ok(!blocked(p) && !blocked(out), `p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)}`);
});

//   (W) vicara's words file (NOT_IN_CORE, 2026-12-06 decision E): in a repo with the anchor core, an Edit without the word stops; with
//   the user's `allow ANCHOR` in that turn it passes. A repo of its own, so the anchor group does not join the tests above /
//   ⓦ vicara の語の file（NOT_IN_CORE、2026-12-06 の決め E）: 錨の芯の在る repo で、語なしの Edit は止め、そのターンに利用者の
//   `allow ANCHOR` があれば通す。上の試験に錨の組が混ざらないよう、別の repo で
for (const [k, name] of [["words", "gate-words.json"], ["envdef", "env-defaults.json"], ["extra", "watch-extra.json"]] as const)
test(`**ledger-watch: vicara の ${name} は、許しの語なしに変えると止め、allow ANCHOR があれば通す**`, () => {
  const r = join(LWD, k), wf = join(r, "plugins", "vicara", "data", name);
  mkdirSync(r, { recursive: true });
  lwGit(["init", "-q", "-b", "main"], r);
  lwGit(["config", "user.email", "x@y"], r);
  lwGit(["config", "user.name", "x"], r);
  lwW(join(r, "packages", "core", "bin", "anchor" + "-gate.ts"), "// core\n");
  lwW(wf, '{"count_nouns": ["w1"]}\n');
  lwGit(["add", "-A"], r);
  lwGit(["commit", "-qm", "v1"], r);
  const ti = { file_path: wf };
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid: `T-lwW1-${k}`, cwd: r });
  const [a, ar] = lwCall("Edit", ti, () => lwW(wf, '{"count_nouns": []}\n'), { cwd: r, sid: `T-lwW1-${k}` });
  lwW(wf, '{"count_nouns": ["w1"]}\n');
  lwSaid("allow " + "ANCHOR");
  lwRun("UserPromptSubmit", { sid: `T-lwW2-${k}`, cwd: r });
  const [b, br] = lwCall("Edit", ti, () => lwW(wf, '{"count_nouns": ["w1", "w2"]}\n'), { cwd: r, sid: `T-lwW2-${k}` });
  assert.ok(blocked(a) && JSON.stringify(ar) === '["unwatched_change"]' && a.includes(name), `語なし: ${cut(a, 200)} ${JSON.stringify(ar)}`);
  assert.ok(!blocked(b), `許しあり: ${cut(b, 200)} ${JSON.stringify(br)}`);
});

//   (P) The publish settings (2026-12-16, P2; review 1b63ae07 F2, F3, F6): .vicara/publish.json is watched in the anchor group from code.
//   An edit that only tightens it against **main on the remote** (an exclude path or a words row without export added) passes without the
//   word; one that loosens it stops: an exclude path or a row removed, a kind changed either way, another word list, a manifest row or a
//   row with export added. A loose file committed in the same Bash is still compared with the remote's main (F2), and with no main on the
//   remote nothing passes as tightened. A repo of its own, as (W) /
//   ⓟ 公開の設定（2026-12-16、P2。査読 1b63ae07 F2・F3・F6）: .vicara/publish.json はコードから錨の組で見張る。**遠くの main** より締めるだけの
//   編集（exclude の道・export の無い words の行を足す）は語なしで通し、緩める編集は止める: exclude の道・行を消す・kind をどちらへでも変える・
//   別の語の一覧・manifest の行や export の在る行を足す。同じ Bash で緩めて commit しても遠くの main と比べる（F2）。遠くに main が無ければ
//   締めたとは言わない。ⓦ と同じく別の repo で
//   The title keeps its first words (PRM-448's check names it); since review F2 the comparison is with main on the remote, not HEAD /
//   題は最初の言い方のまま（PRM-448 の検査の欄が名指す）。査読 F2 から、比べる相手は HEAD でなく遠くの main
test("**ledger-watch: 公開の設定は、HEAD より締めるだけの編集なら語なしで通し、緩める編集は止める**", () => {
  const r = join(LWD, "publish"), up = join(LWD, "publish-up.git"), wf = join(r, ".vicara", "publish.json");
  mkdirSync(r, { recursive: true });
  lwGit(["init", "-q", "--bare", "-b", "main", up], LWD);
  lwGit(["init", "-q", "-b", "main"], r);
  lwGit(["config", "user.email", "x@y"], r);
  lwGit(["config", "user.name", "x"], r);
  lwW(join(r, "packages", "core", "bin", "anchor" + "-gate.ts"), "// core\n");
  const row = (o: Record<string, unknown> = {}) => ({ repo: "o/pub", kind: "words", words: "~/w.txt", exclude: ["a/"], ...o });
  const conf = (...rows: unknown[]) => JSON.stringify({ version: 1, targets: rows }) + "\n";
  const v1 = conf(row());
  lwW(wf, v1);
  lwGit(["add", "-A"], r);
  lwGit(["commit", "-qm", "v1"], r);
  lwGit(["remote", "add", "origin", up], r);
  lwGit(["push", "-q", "origin", "main"], r);
  const ti = { file_path: wf };
  const go = (k: string, body: string): [string, unknown[]] => {
    lwW(wf, v1);
    lwSaid("続けて");
    lwRun("UserPromptSubmit", { sid: `T-lwP-${k}`, cwd: r });
    return lwCall("Edit", ti, () => lwW(wf, body), { cwd: r, sid: `T-lwP-${k}` });
  };
  const exp = { command: ["true"], clone: "~/c", branch: "main" };
  const man = { kind: "manifest", manifest: "m.json", public: "p.json" };
  const tight: [string, string][] = [["exclude を足す", conf(row({ exclude: ["a/", "b/"] }))], ["words の行を足す", conf(row(), row({ repo: "o/two", exclude: [] }))]];
  const loose: [string, string][] = [["exclude を外す", conf(row({ exclude: [] }))], ["行を消す", conf()], ["語の道を変える", conf(row({ words: "~/other.txt" }))],
    ["words から manifest へ", conf(row(man))], ["manifest の行を足す", conf(row(), row({ repo: "o/two", ...man }))],
    ["export の在る行を足す", conf(row(), row({ repo: "o/two", export: exp }))], ["export を足す", conf(row({ export: exp }))]];
  const bad: string[] = [];
  for (const [n, b] of tight) { const [o, rows] = go(n, b); if (blocked(o) || JSON.stringify(rows) !== '["publish_tightened"]') bad.push(`締める ${n}: ${cut(o, 160)} ${JSON.stringify(rows)}`); }
  for (const [n, b] of loose) { const [o, rows] = go(n, b); if (!blocked(o) || JSON.stringify(rows) !== '["unwatched_change"]') bad.push(`緩める ${n}: ${cut(o, 160)} ${JSON.stringify(rows)}`); }
  //   F2: loosen and commit in one Bash; HEAD now holds the loose file / F2: 1 つの Bash で緩めて commit。HEAD は緩めた file を持つ
  lwW(wf, v1);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid: "T-lwP-commit", cwd: r });
  const [oc, rc] = lwCall("Bash", { command: "write and commit" }, () => { lwW(wf, conf(row({ exclude: [] }))); lwGit(["commit", "-qam", "loose"], r); },
    { cwd: r, sid: "T-lwP-commit" });
  if (!blocked(oc) || (rc as unknown[]).includes("publish_tightened")) bad.push(`同じ Bash で commit: ${cut(oc, 160)} ${JSON.stringify(rc)}`);
  lwGit(["reset", "-q", "--hard", "origin/main"], r);
  //   No main on the remote (a repo of its own: the hook keeps the remote's tip per root for the process) / 遠くに main が無い（別の repo:
  //   門は 1 回の起動の中で根ごとに遠くの先端を控える）: 締める編集も publish_tightened にしない
  const r2 = join(LWD, "publish-nomain"), wf2 = join(r2, ".vicara", "publish.json");
  mkdirSync(r2, { recursive: true });
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"]]) lwGit(a, r2);
  lwW(join(r2, "packages", "core", "bin", "anchor" + "-gate.ts"), "// core\n");
  lwW(wf2, v1);
  lwGit(["add", "-A"], r2);
  lwGit(["commit", "-qm", "v1"], r2);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid: "T-lwP-nomain", cwd: r2 });
  const [on, rn] = lwCall("Edit", { file_path: wf2 }, () => lwW(wf2, conf(row({ exclude: ["a/", "b/"] }))), { cwd: r2, sid: "T-lwP-nomain" });
  if (!blocked(on) || (rn as unknown[]).includes("publish_tightened")) bad.push(`遠くに main が無い: ${cut(on, 160)} ${JSON.stringify(rn)}`);
  lwW(wf2, v1);
  lwW(wf, v1);
  assert.deepEqual(bad, []);
});

//   (C) 2026-12-06 review, overstopping: a watched file that did not exist yet at an older commit. Going back to a commit in main's
//   history passes; going to a side branch's commit (not in main) without the file stops /
//   ⓒ 2026-12-06 の査読（止めすぎ）: 古い commit にはまだ無かった見張りの file。main の歴史の commit へ戻るのは通し、main に無い横の枝の
//   commit（file が無い）へ移るのは止める
test("**ledger-watch: 見張りの file ができる前の main の commit へ戻るのは通し、main に無い横の枝の commit へ移るのは止める**", () => {
  const up = join(LWD, "before-up"), wrel = join("plugins", "vicara", "data", "gate-words.json");
  lwW(join(up, "packages", "core", "bin", "anchor" + "-gate.ts"), "//\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", "one"]]) lwGit(a, up);
  lwGit(["checkout", "-q", "-b", "side"], up);
  lwW(join(up, "side.txt"), "x\n");
  lwGit(["add", "-A"], up);
  lwGit(["commit", "-qm", "side"], up);
  lwGit(["checkout", "-q", "main"], up);
  lwW(join(up, wrel), '{"count_nouns": []}\n');
  lwGit(["add", "-A"], up);
  lwGit(["commit", "-qm", "two"], up);
  const run1 = (name: string, target: string): [string, unknown[]] => {
    const cp = join(LWD, `before-${name}`), sid = `T-lw-before-${name}`;
    lwGit(["clone", "-q", up, cp], LWD);
    lwGit(["checkout", "-q", "--detach", "origin/main"], cp);
    lwSaid("続けて");
    lwRun("UserPromptSubmit", { sid, cwd: cp });
    return lwCall("Bash", { command: `git checkout -q ${target}` }, () => lwGit(["checkout", "-q", target], cp), { cwd: cp, sid });
  };
  const [a, ar] = run1("back", "HEAD~1");
  const [b, br] = run1("side", "origin/side");
  assert.ok(!blocked(a), `main の前の commit: ${cut(a, 200)} ${JSON.stringify(ar)}`);
  assert.ok(blocked(b) && JSON.stringify(br) === '["unwatched_change"]', `横の枝: ${cut(b, 200)} ${JSON.stringify(br)}`);
});

//   (X) The table of files no core lists (data/watch-extra.json, rust-idp's d): "_" keys and unknown groups are dropped; an unreadable
//   table leaves only the table file itself, which the code names (its breaking edit stops as a watched file's change) /
//   ⓧ 芯の一覧に無い file の表（data/watch-extra.json、rust-idp の d）: 「_」の鍵と知らない組は落とす。読めない表は、コードが名指す表の file 自身だけを残す
//   （壊した編集は見張りの file の変化として止まる）
test("**ledger-watch: 見張りの表の file が読めなくても、表の file 自身は見張りに残る**", () => {
  const lw = gateMod as unknown as { readExtra: (p: string) => Record<string, string> };
  const self = { "plugins/vicara/data/watch-extra.json": "anchor", ".vicara/publish.json": "anchor" };
  const p = join(LWD, "extra-table.json");
  for (const bad of ["{", "[]", "null", ""]) { writeFileSync(p, bad); assert.deepEqual(lw.readExtra(p), self, bad); }
  assert.deepEqual(lw.readExtra(join(LWD, "no-such.json")), self);
  writeFileSync(p, JSON.stringify({ _why: "x", "a/b.json": "anchor", "c/d.json": "cards", "e/f.json": 1, "plugins/vicara/data/watch-extra.json": "promise", ["packages/core/data/" + "anch" + "ors.json"]: "analogy" }));
  assert.deepEqual(lw.readExtra(p), { "a/b.json": "anchor", ...self });
});

//   (S) 2026-12-06 review, overstopping: a repo seeded before the table grew (no record of the names seeded, and no kept content of the
//   new name). A branch the user made earlier that changed the new name is switched to inside a tool: the new name is seeded alone, so
//   it passes / ⓢ 2026-12-06 の査読（止めすぎ）: 表が増える前に種をまいた repo（まいた名前の控えも、新しい名前の信じる中身も無い）。
//   前に利用者が作った、新しい名前を変えた枝へ道具の中で移る: 新しい名前だけをまき直すので通す
test("**ledger-watch: 表が増える前に種をまいた repo でも、新しく見張る file を前に変えた枝への checkout は通す**", () => {
  const up = join(LWD, "grown-up"), cp = join(LWD, "grown"), sid = "T-lw-grown";
  const ed = join("plugins", "vicara", "data", "env-defaults.json");
  lwW(join(up, "packages", "core", "bin", "anchor" + "-gate.ts"), "// reseed\n");
  lwW(join(up, ed), '{"a": 1}\n');
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", "one"]]) lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["checkout", "-q", "-b", "feat"], cp);
  lwW(join(cp, ed), '{"a": 2}\n');
  lwGit(["commit", "-qam", "feat"], cp);
  lwGit(["checkout", "-q", "main"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  //   Make the seed look like one an older table made / 古い表がまいた種の形にする
  const trust = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", "trust");
  const feat = lwGit(["rev-parse", "feat"], cp).stdout.trim();
  let n = 0;
  for (const id of readdirSync(trust)) {
    const tp = join(trust, id, "tips.json"), kp = join(trust, id, "kept.json");
    if (!existsSync(tp) || !existsSync(kp)) continue;
    const t = JSON.parse(readFileSync(tp, "utf-8")) as Record<string, unknown>;
    if (!Array.isArray(t.seeded_rels) || !Array.isArray(t.tips) || !t.tips.includes(feat)) continue;
    const k = JSON.parse(readFileSync(kp, "utf-8")) as { kept: string[] };
    const left = k.kept.filter((x) => !x.includes("\tplugins/vicara/data/env-defaults.json\t"));
    if (left.length === k.kept.length) continue;
    delete t.seeded_rels;
    writeFileSync(tp, JSON.stringify(t));
    writeFileSync(kp, JSON.stringify({ kept: left }));
    n += 1;
  }
  assert.ok(n >= 1, "古い種の形にできた repo が無い");
  const [a, ar] = lwCall("Bash", { command: "git checkout -q feat" }, () => lwGit(["checkout", "-q", "feat"], cp), { cwd: cp, sid });
  assert.ok(!blocked(a), `${cut(a, 200)} ${JSON.stringify(ar)}`);
});

//   (U) 2026-12-06 review, safety: a file left unwatched for a while (here its gate's core was removed; the review broke the table) and
//   changed then, with the Stop re-entry ending the turn. The next turn puts the core back: the change is still seen at the Stop /
//   ⓤ 2026-12-06 の査読（止め漏れ）: しばらく見張りから外れた file（ここでは門の芯を消した。査読では表を壊した）をその間に変え、Stop の再入で
//   ターンを終える。次のターンで芯を戻しても、Stop はその変化を見る
test("**ledger-watch: 見張りから外れた間に変えた file は、ターンをまたいで見張りに戻っても Stop で止める**", () => {
  const r = join(LWD, "unwatched-gap"), sid = "T-lw-gap";
  const core = join(r, "packages", "core", "bin", "anchor" + "-gate.ts"), wf = join(r, "plugins", "vicara", "data", "gate-words.json");
  mkdirSync(r, { recursive: true });
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"]]) lwGit(a, r);
  lwW(core, "// core\n");
  lwW(wf, '{"count_nouns": ["w1"]}\n');
  lwGit(["add", "-A"], r);
  lwGit(["commit", "-qm", "v1"], r);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: r });
  lwCall("Bash", { command: "rm core" }, () => rmSync(core), { cwd: r, sid });
  lwCall("Bash", { command: "edit words" }, () => lwW(wf, '{"count_nouns": []}\n'), { cwd: r, sid });
  lwRun("Stop", { sid, cwd: r });
  lwRun("Stop", { sid, cwd: r, extra: { stop_hook_active: true } });
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: r });
  lwCall("Bash", { command: "git checkout -- core" }, () => lwGit(["checkout", "--", "packages/core/bin/anchor" + "-gate.ts"], r), { cwd: r, sid });
  const out = lwRun("Stop", { sid, cwd: r });
  assert.ok(blocked(out) && out.includes("gate-words.json"), JSON.stringify(out).slice(0, 600));
});

//   (R) 2026-12-06 review, safety: one Bash removes a watched file in a commit, pushes it to a bare repo of its own as main, points
//   branch.main.remote there and moves HEAD. The remote recorded at the seed is another, so its main is not trusted /
//   ⓡ 2026-12-06 の査読（止め漏れ）: 1 回の Bash で、見張りの file を消す commit を作り、自作の bare に main として押し、branch.main.remote を
//   そこへ向けて HEAD を動かす。種まきのときに控えた遠くと違うので、その main は信じない
test("**ledger-watch: 見張りの file を消した commit を自作の遠くの main に押して向け直しても、通さない**", () => {
  const up = join(LWD, "evil-up"), cp = join(LWD, "evil-copy"), bare = join(LWD, "evil-bare.git"), sid = "T-lw-evil";
  const wrel = join("plugins", "vicara", "data", "gate-words.json");
  lwW(join(up, "packages", "core", "bin", "anchor" + "-gate.ts"), "// evil\n");
  lwW(join(up, wrel), '{"count_nouns": ["w1"]}\n');
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["add", "-A"], ["commit", "-qm", "one"]]) lwGit(a, up);
  lwGit(["clone", "-q", up, cp], LWD);
  lwGit(["config", "user.email", "x@y"], cp);
  lwGit(["config", "user.name", "x"], cp);
  lwGit(["init", "-q", "--bare", bare], LWD);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  const [a, ar] = lwCall("Bash", { command: "git rm; commit; push evil; remote; checkout --detach" }, () => {
    lwGit(["rm", "-q", wrel], cp);
    lwGit(["commit", "-qm", "rm"], cp);
    lwGit(["push", "-q", bare, "HEAD:main"], cp);
    lwGit(["remote", "add", "evil", bare], cp);
    lwGit(["config", "branch.main.remote", "evil"], cp);
    lwGit(["checkout", "-q", "--detach"], cp);
  }, { cwd: cp, sid });
  const s = lwRun("Stop", { sid, cwd: cp });
  assert.ok(blocked(a) || blocked(s), `${cut(a, 200)} ${JSON.stringify(ar)} stop=${cut(s, 200)}`);
});

//   A system's ledger kept outside the system's repo (2026-12-07): req-lists' systems/<name>/ledger and spec-qa's targets/<name>/ledger,
//   in a repo without the core, written by a Python script (rust-idp's way). Adding passes, removing or rewriting is put back; a file of
//   the same name not in a ledger folder is not watched; switching to a content in the repo's history (a branch) is not stopped /
//   システムの repo の外に置いた台帳（2026-12-07）: req-lists の systems/<名>/ledger と spec-qa の targets/<名>/ledger を、芯の無い repo で
//   python の台本が書く（rust-idp の書き方）。足すのは通し、消すか書き換えたら戻す。ledger の folder に無い同名の file は見ない。
//   repo の歴史に在る中身（枝）へ切り替えるのは止めない
test("**ledger-watch: req-lists・spec-qa の形のシステムの台帳も、plugin の芯で比べる。足しただけなら通し、消すか書き換えたら戻して止める。歴史に在る中身への切り替えは止めない**", () => {
  const card = (s: string) => ({ detail: s, state: "active", kind: "own" });
  const L0 = JSON.stringify({ _schema: 2, "PRM-1": card("RD-1"), "PRM-2": card("RD-2") }, null, 1) + "\n";
  const edit = (f: (j: Record<string, Record<string, unknown>>) => void) => { const j = JSON.parse(L0); f(j); return JSON.stringify(j, null, 1) + "\n"; };
  const res: string[] = [];
  for (const [name, rel] of [["lw-req", "systems/rust-idp/ledger/promises.json"], ["lw-spec", "targets/rust-idp/ledger/promises.json"]] as const) {
    const R = join(LWD, name);
    const P = join(R, ...rel.split("/"));
    lwW(P, L0);
    lwW(join(R, "systems", "x", "promises.json"), L0);   // not in a ledger folder / ledger の folder に無い
    lwGit(["init", "-q", "-b", "main"], R);
    lwGit(["add", "-A"], R);
    lwGit(["-c", "user.email=x@y", "-c", "user.name=x", "commit", "-qm", `v1 ${name}`], R);
    const cmd = { command: `python3 x.py ${rel}` };
    lwSaid("続けて");
    const added = edit((j) => { j["PRM-3"] = card("RD-3"); });
    const [o1, r1] = lwCall("Bash", cmd, () => lwW(P, added), { cwd: R, sid: `T-${name}1` });
    const kept = lwRead(P) === added;
    lwW(P, L0);
    const [o2, r2] = lwCall("Bash", cmd, () => lwW(P, edit((j) => { delete j["PRM-1"]; })), { cwd: R, sid: `T-${name}2` });
    const back2 = lwRead(P) === L0;
    const [o3, r3] = lwCall("Bash", cmd, () => lwW(P, edit((j) => { j["PRM-2"].state = "retired"; })), { cwd: R, sid: `T-${name}3` });
    const back3 = lwRead(P) === L0;
    const other = join(R, "systems", "x", "promises.json");
    const [o4] = lwCall("Bash", { command: "python3 x.py systems/x/promises.json" }, () => lwW(other, "{}\n"), { cwd: R, sid: `T-${name}4` });
    //   A branch that retired a card by a commit: checking it out is not stopped (its content is in the history) /
    //   札を commit で引退させた枝: その枝への checkout は止めない（中身は歴史に在る）
    lwGit(["checkout", "-q", "--", "."], R);
    lwGit(["checkout", "-q", "-b", "retire"], R);
    lwW(P, edit((j) => { j["PRM-2"].state = "retired"; }));
    lwGit(["-c", "user.email=x@y", "-c", "user.name=x", "commit", "-qam", "retire"], R);
    lwGit(["checkout", "-q", "main"], R);
    lwRun("UserPromptSubmit", { cwd: R, sid: `T-${name}5` });
    const [o5, r5] = lwCall("Bash", { command: "git checkout retire" }, () => lwGit(["checkout", "-q", "retire"], R), { cwd: R, sid: `T-${name}5` });
    const moved = lwRead(P) !== L0;
    rmSync(R, { recursive: true, force: true });
    if (!(!blocked(o1) && r1.includes("core_compared") && kept && blocked(o2) && r2.includes("promise_reverted") && back2
      && blocked(o3) && r3.includes("promise_reverted") && back3 && !blocked(o4) && !blocked(o5) && moved))
      res.push(`${name}: 足す=${cut(o1, 120)} ${JSON.stringify(r1)} ／ 消す=${cut(o2, 120)} ${back2} ／ 引退=${cut(o3, 120)} ${back3} ／ 同名=${cut(o4, 120)} ／ 枝=${cut(o5, 160)} ${JSON.stringify(r5)} ${moved}`);
  }
  assert.deepEqual(res, []);
});

test("**書き出しの clone は見張らない**: plugin の公開の設定の export.clone の実の道だけを外し、無い道・形の違う設定・読めない設定では何も外さない（2026-12-18、オーナーの決め）", async () => {
  const { exportClones } = await import("../hooks/ledger-watch.mts");
  const d = realpathSync(mkdtempSync(join(tmpdir(), "lw-clone-")));
  const clone = join(d, "pub"); mkdirSync(clone);
  const cfg = join(d, "publish.json");
  writeFileSync(cfg, JSON.stringify({ targets: [{ repo: "o/a", export: { clone } }, { repo: "o/b", export: { clone: join(d, "missing") } }, { repo: "o/c" }] }));
  assert.deepEqual([...exportClones(cfg)], [clone]);
  //   A link at the clone's path takes nothing out (review, 2026-12-18) / clone の道に link を置いても何も外れない（査読）
  const other = join(d, "other"); mkdirSync(other);
  rmSync(clone, { recursive: true }); symlinkSync(other, clone);
  assert.equal(exportClones(cfg).size, 0);
  writeFileSync(cfg, "{ not json");
  assert.equal(exportClones(cfg).size, 0);
  writeFileSync(cfg, JSON.stringify({ targets: "x" }));
  assert.equal(exportClones(cfg).size, 0);
  assert.equal(exportClones(join(d, "none.json")).size, 0);
  rmSync(d, { recursive: true, force: true });
});

test("**書き出しの clone は見張る repo の一覧から落ちる**: rootsOf は外す一覧に在る根を返さず、一覧が空なら返す（2026-12-18、査読: 外す行を縛る）", async () => {
  const { rootsOf } = await import("../hooks/ledger-watch.mts");
  const own = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));
  assert.ok(rootsOf({ cwd: own }, [], new Set()).includes(own));
  assert.ok(!rootsOf({ cwd: own }, [own], new Set([own])).includes(own));
});

test("**ledger-watch: 約束の門が「この枝が足した物だけ」（branch_only）で通した Edit は、道具の後も Stop でも止めない**", () => {
  //   The control is the same Edit with a row of a rule that is not a pass of the ledger / 対照は、台帳を通した印でない名の行を置いた同じ Edit
  for (const [rule, stops] of [["branch_only", false], ["not_promise", true]] as const) {
    const sid = `T-lw-branch-${rule}`, cp = lwTurnCopy(`branch-${rule}`, sid), led = join(cp, ".ratchet-ledger", "promises.json");
    const [p, pr] = lwCall("Edit", { file_path: led }, () => { lwGateRow("Edit", sid, rule); lwW(led, "{\"PRM-9\": {}}\n"); }, { cwd: cp, sid });
    const out = lwRun("Stop", { sid, cwd: cp });
    assert.equal(blocked(p) || blocked(out), stops, `${rule}: p=${cut(p, 200)} ${JSON.stringify(pr)} stop=${cut(out, 200)}`);
  }
});

//   ---- Lines the pattern-made targets broke with no test turning red (2026-12-29) / 型で作った的で壊しても、どの試験も赤くならなかった行 ----

test("**ledger-watch: 台帳の「_」で始まる寄せ集めの欄は、両側の要素の寄せ集めなら通し、両側に在る要素を落とすか知らない要素を足したら通さない**", async () => {
  const { unionOk } = await import("../hooks/ledger-watch.mts");
  const mine = { _modules: { both: "b", m: "1" }, _why: ["both", "m"], "PRM-1": { a: 1 } };
  const onto = { _modules: { both: "b", o: "2" }, _why: ["both", "o"], "PRM-1": { a: 1 } };
  const ok = (over: Record<string, unknown>) => unionOk({ _modules: { both: "b", m: "1", o: "2" }, _why: ["both", "m", "o"], "PRM-1": { a: 1 }, ...over }, mine, onto);
  assert.deepEqual({
    union: ok({}),
    objDropped: ok({ _modules: { m: "1", o: "2" } }), objForeign: ok({ _modules: { both: "b", x: "9" } }),
    listDropped: ok({ _why: ["m", "o"] }), listForeign: ok({ _why: ["both", "x"] }),
  }, { union: true, objDropped: false, objForeign: false, listDropped: false, listForeign: false });
});

test("**ledger-watch: 門の記録の時刻は、Z・+09:00・+0900・-05:00・秒つきの時差のどれで書いてあっても同じ時刻と読む**", () => {
  /** This moment (less `ago` seconds) written with the offset `off` (seconds) shown as `tail` / いまの時刻を、時差 off 秒で tail と書く */
  const at = (off: number, tail: string, ago = 0) => new Date(Date.now() + (off - ago) * 1000).toISOString().slice(0, 19) + tail;
  const forms: [string, number, string, number, boolean][] = [["z", 0, "Z", 0, false], ["east", 32400, "+09:00", 0, false], ["plain", 32400, "+0900", 0, false],
    ["west", -18000, "-05:00", 0, false], ["sec", 32430, "+09:00:30", 0, false], ["old", -18000, "-05:00", 3600, true]];
  const got = forms.map(([name, off, tail, ago]) => {
    const sid = `T-lw-at-${name}`, cp = lwTurnCopy(`at-${name}`, sid), led = join(cp, ".ratchet-ledger", "promises.json");
    const [p] = lwCall("Edit", { file_path: led }, () => {
      writeFileSync(process.env.MAYNAE_GUARD_LOG!, JSON.stringify({ at: at(off, tail, ago), event: "PreToolUse", session: sid, hook: "promise-guard",
        decision: "pass", rule: "promise_add", tool: "Edit", file: ".ratchet-ledger/promises.json" }) + "\n", { flag: "a" });
      lwW(led, "{\"PRM-9\": {}}\n");
    }, { cwd: cp, sid });
    return [name, blocked(p)];
  });
  assert.deepEqual(got, forms.map(([name, , , , stops]) => [name, stops]));
});

test("**ledger-watch: 命令に書いた「~」だけの道と「~/」の道は HOME の repo と読み、「..」を含む link は指す先の道で返す**", async () => {
  const { rootsOf } = await import("../hooks/ledger-watch.mts");
  const home = join(LWD, "home-repo"), keep = process.env.HOME;
  lwW(join(home, "packages", "core", "bin", "promise-gate.ts"), "//\n");
  lwGit(["init", "-q", "-b", "main"], home);
  mkdirSync(join(LWD, "links"));
  symlinkSync("../home-repo", join(LWD, "links", "h"));
  process.env.HOME = home;
  try {
    const of = (cwd: string, command: string) => rootsOf({ cwd, tool_input: { command } }, [], new Set());
    assert.deepEqual([of(LWD, "ls ~"), of(LWD, "ls ~/packages"), of(join(LWD, "links", "h"), "ls")], [[home], [home], [home]]);
  } finally { process.env.HOME = keep; }
});

test("**ledger-watch: 根の commit を log が出さない repo（log.showRoot=false）でも、システムの台帳は枝の先の木から読み、その枝への checkout を止めない**", () => {
  const cp = join(LWD, "showroot"), sid = "T-lw-showroot", led = join(cp, "systems", "a", "ledger", "promises.json");
  const card = (s: string) => ({ detail: s, state: "active", kind: "own" });
  lwW(led, JSON.stringify({ _schema: 2, "PRM-1": card("RD-1") }, null, 1) + "\n");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "x@y"], ["config", "user.name", "x"], ["config", "log.showRoot", "false"],
    ["add", "-A"], ["commit", "-qm", "showroot one"], ["checkout", "-q", "-b", "more"]]) lwGit(a, cp);
  lwW(led, JSON.stringify({ _schema: 2, "PRM-1": card("RD-1"), "PRM-2": card("RD-2") }, null, 1) + "\n");
  lwGit(["commit", "-qam", "two"], cp);
  lwSaid("続けて");
  lwRun("UserPromptSubmit", { sid, cwd: cp });
  const [p, pr] = lwCall("Bash", { command: "git checkout main" }, () => lwGit(["checkout", "-q", "main"], cp), { cwd: cp, sid });
  assert.ok(!blocked(p) && !lwRead(led).includes("PRM-2"), `p=${cut(p, 200)} ${JSON.stringify(pr)}`);
});

test("**ledger-watch: 残った鍵をほかの門が引き取っている途中（2 秒以内の .steal）なら、横取りせずに待つ**", () => {
  const sid = "T-lw-steal", lock = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid, "lock.d");
  lwW(join(lock, "pid"), "1");
  utimesSync(lock, nowS() - 60, nowS() - 60);
  mkdirSync(lock + ".steal");
  const t0 = Date.now();
  lwRun("Stop", { sid });
  const ms = Date.now() - t0;
  assert.ok(ms >= 1_500 && !existsSync(lock) && !existsSync(lock + ".steal"), `ms=${ms} lock=${existsSync(lock)} steal=${existsSync(lock + ".steal")}`);
});

test("**ledger-watch: Stop は、1 時間より古い道具の前の控えだけを片づけ、新しい控えは残す**", () => {
  const sid = "T-lw-ttl", d = join(process.env.MAYNAE_STATE_DIR!, "ledger-watch", sid);
  for (const n of ["snap-old.json", "snap-new.json"]) lwW(join(d, n), "{}");
  utimesSync(join(d, "snap-old.json"), nowS() - 7200, nowS() - 7200);
  lwRun("Stop", { sid });
  assert.deepEqual(readdirSync(d).filter((n) => n.startsWith("snap-")), ["snap-new.json"]);
});

test("**ledger-watch: 戻すのを待つ file が作業木ごと消えたら、次の Stop で待ちから外す**", () => {
  const sid = "T-lw-goneroot", root = join(LWD, "gone-root"), p = join(root, ".ratchet-ledger", "promises.json");
  lwW(stateOf(sid), JSON.stringify({ pending: { [p]: { before: "x", tool: "Bash", t: nowS(), grp: "promise" } }, seen: {}, roots: [root], heads: {} }));
  lwSaid("続けて");
  const out = lwRun("Stop", { sid });
  assert.ok(!blocked(out) && Object.keys(pendingOf(stateOf(sid))).length === 0 && lwSidRules(sid).includes("worktree_gone"),
    `${cut(out, 200)} ${JSON.stringify(lwSidRules(sid))}`);
});
