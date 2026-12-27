// shell-env — **at the start of a conversation, tell only Claude's shell to pass a `*` that matches nothing as it is.**
// shell-env —— **会話の始めに、Claude の Bash だけへ、合う file の無い `*` を字のまま渡す設定を効かせる。**
//
//   Why. (2026-12-27) In zsh a `*` that matches no file fails the whole command ("no matches found"), and what follows it does not run. In the
//   week from 2026-12-21 (to 10:48 on 12-27) this happened 1,029 times, about 3.1% of the Bash calls on the development machine. bash passes the word as it is, and so does
//   zsh with `no_nomatch`.
//   なぜ。（2026-12-27）zsh では、合う file の無い `*` が 1 つ在ると命令が丸ごと失敗し（「no matches found」）、その先も動かない。
//   2026-12-21 から 12-27 10:48 までに、開発機で 1,029 回、Bash の約 3.1% で起きた。bash は字のまま渡す。zsh も `no_nomatch` で同じになる。
//
//   SessionStart
//       Adds one line to the file Claude Code reads before each Bash command (CLAUDE_ENV_FILE). The user's own shell files are not touched.
//       The line does nothing outside zsh, and nothing while <state>/shell-env-off exists: making that file turns it off at the next command,
//       in the conversations already open too. The line is added once, however many times the event comes.
//       Claude Code が Bash の命令の前に読む file（CLAUDE_ENV_FILE）に 1 行足す。利用者のシェルの設定の file には触らない。
//       その行は、zsh でなければ何もしない。<状態の置き場>/shell-env-off が在る間も何もしない: その file を作れば、開いている会話でも
//       次の命令から切れる。行事が何度来ても、行は 1 つ。
//
//   It never stops anything: whatever cannot be written only leaves a row.
//   何も止めない: 書けないときは、行を残すだけ。
//   Not bound: a `*` (and a `?` or a `[…]`) that matches nothing now reaches the command, so a loop over it runs once with the word itself and may leave a file
//   with `*` in its name. git expands such a word itself, in the folders below too: `git checkout -- *.log` and `git rm -f *.log` reach files
//   that zsh used to keep out of their way by failing. discard-guard (0.38.19 on) reads such a word the way git does and stops the command when
//   changes not committed would be lost, also after `cd` or with `git -C`. It does not see a word that reaches git through a loop variable
//   (`for f in *.log; do git restore $f; done`), `xargs` or `bash -c`.
//   縛れていないもの: 合わない `*`（`?` と `[…]` も）が命令に届くので、それを回す輪は字のまま 1 回まわり、名に `*` の入った file を残すことがある。git はその字を自分で
//   下の階層まで当てる: `git checkout -- *.log` や `git rm -f *.log` が、zsh が失敗で止めていた file に届く。discard-guard（0.38.19 から）は
//   その字を git と同じに読み、commit していない変更が失われるときは止める（`cd` の後と `git -C` も）。輪の変数（`for f in *.log; do git restore $f; done`）・
//   `xargs`・`bash -c` を通って git に届く字は見えない。
//
// 発見者: 失敗の週の一覧 —— 2026-12-27、候補 N-123（実物を見ずに決めて打つ）の中でいちばん多い形だった
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isEntry, recorder, run, stateDir, type Payload } from "./lib/gate.mts";

const HOOK = "shell-env";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed (declared like every gate; the contract test drives it) / 判定して通した（どの門とも同じく宣言する。契約試験が払い出す）
] as const;
export const RULES = [
  "shell_env_set",      // the line is in the file / 行が file に在る
  "shell_env_no_file",  // Claude Code named no file / Claude Code が file を渡さなかった
  "shell_env_failed",   // the line could not be written / 行を書けなかった
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

const quote = (s: string): string => "'" + s.replaceAll("'", "'\\''") + "'";

/** The one line for the shell; `off` is the file that turns it off / シェルに渡す 1 行。off は切るための file */
export const shellLine = (off: string): string => `if [ -n "\${ZSH_VERSION:-}" ] && [ ! -e ${quote(off)} ]; then setopt no_nomatch; fi`;

function main(d: Payload): void {
  if (d.hook_event_name !== "SessionStart") return;
  const file = process.env.CLAUDE_ENV_FILE;
  if (!file) return record(d, "note", "shell_env_no_file", { source: d.source });
  const line = shellLine(join(stateDir(), "shell-env-off"));
  try {
    let had = "";
    try { had = readFileSync(file, "utf8"); } catch { /* not made yet / まだ無い */ }
    if (!had.split("\n").includes(line)) appendFileSync(file, (had && !had.endsWith("\n") ? "\n" : "") + line + "\n");
  } catch { return record(d, "note", "shell_env_failed", { source: d.source }); }
  record(d, "note", "shell_env_set", { source: d.source });
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
