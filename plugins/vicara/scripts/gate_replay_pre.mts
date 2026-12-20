// **Replay the before-a-tool gates on the transcripts, two versions side by side** (2026-12-20, the owner's decision: a PR that changes a
// gate replays the last week's tool calls through the new gate before it merges, and does not merge if it stops more than before. That day
// the gates stopped right work at least 7 times, and neither the tests nor the mutation tests caught it).
// **道具の前に走る門を、会話の記録で 2 つの版に流し直して比べる**（2026-12-20、オーナーの決め: 門を変える PR は merge の前に、直近 1 週間の
// 道具の呼び出しを新しい門で流し直し、止めすぎが増えたら merge しない。その日、門が正しい作業を止めた件が少なくとも 7 件あり、試験も変異試験も
// それを見つけられなかった）。gate_replay.mts（hearsay・bell・lang）の PreToolUse 版。
//
//   How / 当て方:
//     Each tool_use in the records (main and subagent) becomes the PreToolUse payload the gate would have read. The payloads go to a
//     temporary file; one child process per version loads **that version's** gates (wired by that version's hooks/registry.json) and calls
//     each gate's main() on each payload. Nothing is run: a gate only reads the command. Each child has its own temporary ledger and state
//     folder (MAYNAE_GUARD_LOG・MAYNAE_STATE_DIR), and CLAUDE_PROJECT_DIR is taken away so a gate finds its own version's files.
//     記録（本筋と子）の tool_use ごとに、門が読んだはずの PreToolUse の入力を組み立てる。入力は一時の file に置き、版ごとに 1 つの子の過程が
//     **その版の**門（その版の hooks/registry.json の配線）を読み込み、入力ごとに門の main() を呼ぶ。命令は走らせない（門は命令を読むだけ）。
//     子ごとに一時の台帳と状態の置き場を持ち、CLAUDE_PROJECT_DIR は外す（門が自分の版の file を見つけるように）。
//   A version / 版:
//     --base <rev>   a git revision of --repo / --repo の git の rev
//     --head <dir|rev>  a folder (a work tree with uncommitted changes, the default: the repo this script is in) or a revision
//                    作業木（既定はこの台本のある repo）か rev
//     Both are made the same way: `git clone --shared --no-checkout` into a temporary folder and the revision checked out; for a folder,
//     its changed and untracked files are copied over. The source repo and work tree are only read (see materialize) /
//     2 つとも同じ形で作る: 一時の置き場へ git clone --shared --no-checkout し、rev を checkout。作業木なら変えた file と未追跡の file を重ねる。
//     元の repo と作業木は読むだけ（materialize を見よ）
//   Answers that are not the gate's own / 門そのものでない答えを除く:
//     `gh` is a stub on PATH that fails without touching the network (push-guard and pr-guard call it), and every call whose answer differs
//     between the versions is replayed once more on both: **a difference counts only when the second pass gives the same difference**;
//     the others are counted as unsteady (review dfdd4c32, F1). The second pass replays each input file that holds such a call whole, in
//     the same order, from the same state as the first (review 9bad7d3c, G2) / PATH の先の gh はネットに出ずに失敗する偽物（push-guard・
//     pr-guard が呼ぶ）。版で答えの割れた回は両方の版にもう 1 度当て、**2 回とも同じ差のときだけ数える**。ほかは揺れとして別に数える
//     （査読 dfdd4c32 の F1）。2 度目は、割れた回を含む入力の file を丸ごと、同じ順で、1 度目と同じ状態から当てる（査読 9bad7d3c の G2）
//     **Time: one differing call replays its whole file, so with --jobs 1 a run can take about twice as long** /
//     **時間: 割れた回が 1 つでもあれば、その file を丸ごと当て直す。--jobs 1 では走りがおよそ 2 倍になりうる**
//   Counted per gate / 門ごとに数えるもの:
//     overstop  before: not stopped, after: stopped — **the gate stops more** (rc 1 when any) / 前は通し後は止める（止めすぎが増えた）
//     loosened  before: stopped, after: not stopped — the gate stops less / 前は止め後は通す（止める力が減った）
//     A crash counts as a stop (live, a crashed before-a-tool gate denies) and is counted on its own too /
//     落ちたのも止めたと数える（live では道具の前の門は落ちたら拒否する）。落ちた数も別に数える
//   Not the same as live / live と同じでないところ:
//     The gates read today's state (the folder in cwd, its branch and remotes, the transcript as it is now, today's word lists). Both
//     versions read the same state, so a difference between them is the gates' own. A cwd that is gone is passed as it was.
//     門は今日の状態（cwd の置き場・枝・remote・いまの会話の記録・今日の語の一覧）を読む。2 つの版は同じ状態を読むので、差は門そのものの差。
//     消えた cwd もそのまま渡す。
//   **It stays on this machine's own records**: the examples it prints carry only the heads of the command (per stage the program and its
//   first subcommand, and marks for heredoc, -c and pipes; no other argument), or 〔伏せた〕 when anything in it is key- or value-like.
//   Run it here; do not send the output elsewhere / **この機械の記録だけを読む**。例には命令の頭だけ（段ごとのプログラムの名と最初の
//   サブコマンド、heredoc・-c・パイプの印。ほかの引数は出さない）を出し、鍵や値らしい物が 1 つでもあれば丸ごと〔伏せた〕にする
//
//   Usage / 使い方:
//     node plugins/vicara/scripts/gate_replay_pre.mts --base <rev> [--head <dir|rev>] [--repo <dir>] [--gates a,b] [--since YYYY-MM-DD]
//                                                     [--projects <dir>] [--examples N] [--jobs N] [--out <json>] [--plugin <rel>]
//     --plugin <rel>  where the plugin sits inside each version (default plugins/vicara; maynae: dist/claude-code) /
//                     版の中のプラグインの置き場（既定 plugins/vicara。maynae は dist/claude-code）
//     --jobs N   children per version (default 1; 2 × N processes run at once) / 版ごとの子の数（既定 1。同時に 2 × N の過程）
//   rc: 0 no overstop / 1 overstop / 2 usage or a version that cannot be loaded
import { spawn, spawnSync } from "node:child_process";
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, type WorkerOptions } from "node:worker_threads";
import { epoch, lines } from "./gate_rate.mts";
import { subOf, sweepStale, TMP_PREFIX, transcripts } from "./gate_replay.mts";
import { gateName } from "./gate_files.mts";

type Payload = Record<string, unknown>;
const SCRIPT = fileURLToPath(import.meta.url);
/** The repo this script is in / この台本のある repo */
export const OWN_ROOT = resolve(dirname(SCRIPT), "..", "..", "..");
/** The before-a-tool gates replayed by default (Bash first) / 既定で流し直す道具の前の門（まず Bash に掛かるもの） */
export const PRE_GATES = ["publish-guard", "promise-guard", "push-guard", "pr-guard", "secret-guard", "discard-guard"] as const;
//   Where a version keeps its plugin (hooks/registry.json, hooks/lib, data/), relative to the version's root: vicara's by default;
//   maynae's is dist/claude-code (--plugin, handed to the children through GATE_REPLAY_PLUGIN) /
//   版の中のプラグインの置き場（hooks/registry.json・hooks/lib・data/）。既定は vicara の置き方。maynae は dist/claude-code
//   （--plugin。子へは GATE_REPLAY_PLUGIN で渡す）
let PLUGIN = process.env.GATE_REPLAY_PLUGIN || join("plugins", "vicara");
const DAY = 86400_000;

/** One version's before-a-tool wiring of the chosen gates: gate → script path and tool test, read from <root>/<PLUGIN>/hooks/registry.json (plugins/vicara by default, see --plugin).
 *  A gate not wired in a version is absent (that version never sees the call) /
 *  1 つの版の、選んだ門の道具の前の配線。版の registry.json から読む。配線の無い門は入れない（その版では呼ばれない） */
export function preWiring(root: string, gates: readonly string[]): Map<string, { script: string; tool: (t: string) => boolean }> {
  const hooks = join(root, PLUGIN, "hooks");
  const reg = JSON.parse(readFileSync(join(hooks, "registry.json"), "utf8")) as Record<string, { matcher?: string | null; script?: string }[]>;
  const out = new Map<string, { script: string; tool: (t: string) => boolean }>();
  for (const x of reg.PreToolUse ?? []) {
    if (!x.script) continue;
    const g = gateName(x.script);
    if (!gates.includes(g)) continue;
    const m = x.matcher ?? "";
    const test: (t: string) => boolean = m === "" || m === "*" ? () => true
      : /^[A-Za-z0-9_|]+$/u.test(m) ? ((names) => (t: string) => names.has(t))(new Set(m.split("|")))
      : ((re) => (t: string) => re.test(t))(new RegExp(`^(?:${m})$`, "u"));
    const prev = out.get(g);
    out.set(g, { script: resolve(hooks, x.script), tool: prev ? ((a, b) => (t: string) => a(t) || b(t))(prev.tool, test) : test });
  }
  return out;
}

/** What an example shows instead of a command that holds anything key- or value-like / 鍵や値らしい物を含む命令の代わりに出す字 */
export const HIDDEN = "〔伏せた〕";
//   Key- or value-like forms. **One hit hides the whole example**: masking word by word missed Authorization values, -p<password>,
//   user:pass@host and `--password <value>` (review dfdd4c32, F2; the same idea as maynae's PRM-469) /
//   鍵や値らしい形。**1 つでも当たれば例を丸ごと伏せる**: 語ごとに伏せる形は Authorization の値・-p<パスワード>・user:pass@host・
//   `--password <値>` を出していた（査読 dfdd4c32 の F2。maynae の PRM-469 と同じ考え）
const SECRET_FORMS: readonly RegExp[] = [
  /\b(?:gh[pousr]_|github_pat_|glpat-|xox[abprs]-|sk-|AKIA[0-9A-Z]{8})/u,
  /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\./u,
  /-----BEGIN [A-Z ]*PRIVATE KEY/u,
  /\bauthorization\b|\bbearer\b|\bbasic\s+[A-Za-z0-9+/=]{8,}/iu,
  /(?:pass(?:word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth|salt|cookie|session)["']?\s*[=:]/iu,
  /--(?:password|passwd|pass|token|secret|api-key|auth)\b/iu,
  /(?:^|\s)-p(?!\s|ath\b|rint|rune\b|erm\b|ipefail\b)\S/u,   // mysql's -p<password>; find's -path・-print・-prune・-perm are not / find の述語は除く
  /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/u,
];
/** Whether a run of key-like characters looks like a key: a piece between slashes of 24+ characters with upper case, lower case and
 *  digits (a commit hash and a folder name do not have all three) / 鍵らしい字の並び: 「/」の間に 24 字以上で、大文字・小文字・数字を全部含む
 *  （commit の名前や folder の名前は 3 つは揃わない） */
const keyRun = (s: string): boolean => (s.match(/[A-Za-z0-9+/=_-]{24,}/gu) ?? [])
  .some((r) => r.split("/").some((p) => p.length >= 24 && /[A-Z]/u.test(p) && /[a-z]/u.test(p) && /[0-9]/u.test(p)));
export const secretLike = (s: string): boolean => SECRET_FORMS.some((re) => re.test(s)) || keyRun(s);

/** Split a command at `|`, `||`, `&&`, `;`, `&` and a line end outside quotes: the stages and the marks between them. **The quote state
 *  is carried across lines**, so a line break inside quotes stays in its word (review 66b8f590, H1) /
 *  引用の外の |・||・&&・;・&・改行で命令を段に分ける（段と、段の間の印）。**引用の状態は行をまたいで持ち越す**（引用の中の改行は語の一部。査読 66b8f590 の H1） */
function stages(line: string): { text: string; op: string }[] {
  const out: { text: string; op: string }[] = [];
  let cur = "", q: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q) q = null; else if (c === "\\" && q === '"') { cur += c + (line[++i] ?? ""); continue; } cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === "\\") { cur += c + (line[++i] ?? ""); continue; }
    const two = line.slice(i, i + 2);
    //   `2>&1`・`&>f`・`<&3` are redirections, not marks / リダイレクトの & は段の印でない
    const redirect = c === "&" && (line[i - 1] === ">" || line[i - 1] === "<" || line[i + 1] === ">");
    const op = two === "||" || two === "&&" ? two : c === "|" || c === ";" || c === "&" && !redirect ? c : c === "\n" ? ";" : "";
    if (op) { out.push({ text: cur, op }); cur = ""; i += c === "\n" ? 0 : op.length - 1; continue; }
    cur += c;
  }
  out.push({ text: cur, op: "" });
  return out;
}
/** Words of a stage, split at blanks outside quotes / 段の語（引用の外の空白で分ける） */
function words(stage: string): string[] {
  return stage.match(/(?:[^\s'"]+|'[^']*'?|"(?:[^"\\]|\\[\s\S])*"?)+/gu) ?? [];
}
/** **The closed vocabulary of an example** (review bd0e04e8, I1: values leaked through four rounds because the heads were words taken from
 *  the command). A program is shown by its name only when it is a key here, else as `?`; its second word only when it is in the
 *  program's list, else as `?`. However a command is split or misread, nothing outside these lists and MARKS is printed /
 *  **例の閉じた語彙**（査読 bd0e04e8 の I1: 命令から取り出した語を出す形だったので、値の漏れが 4 巡続いた）。プログラムはここの鍵にあれば名、
 *  無ければ ?。2 つ目の語は、そのプログラムの一覧にあれば名、無ければ ?。どう分け損ねても、この一覧と MARKS の外の字は出ない */
const words_ = (s: string) => s.split(" ");
const PROGRAMS = new Map<string, readonly string[]>([
  ["git", words_("status diff log show add commit push pull fetch checkout switch branch merge rebase reset restore stash tag remote clone init worktree rev-parse ls-files grep blame cherry-pick config describe clean apply mv rm submodule bisect revert shortlog reflog archive")],
  ["gh", words_("pr issue run api repo release workflow auth secret search gist browse label cache")],
  ["npm", words_("install ci run test exec init publish view ls list update uninstall audit outdated pack version")],
  ["pnpm", words_("install add remove run test exec")], ["yarn", words_("install add remove run test exec")],
  ["docker", words_("run build ps images exec logs pull push compose stop rm rmi inspect")],
  ["brew", words_("install upgrade update list info search uninstall services doctor")],
  ["cargo", words_("build test run check fmt clippy install add doc")], ["go", words_("build test run mod get vet fmt install")],
  ["kubectl", words_("get describe apply delete logs exec")], ["launchctl", words_("list load unload bootstrap bootout kickstart print")],
  ["systemctl", words_("status start stop restart enable disable")], ["apt", words_("install update upgrade remove")], ["apt-get", words_("install update upgrade remove")],
  ["pip", words_("install uninstall list show freeze")], ["pip3", words_("install uninstall list show freeze")], ["uv", words_("pip run sync add")],
  ["security", words_("find-generic-password add-generic-password delete-generic-password find-internet-password list-keychains")],
  ["defaults", words_("read write delete")], ["claude", words_("mcp config plugin doctor update")],
  ...words_("npx node tsc python python3 bash sh zsh cat grep rg sed awk head tail wc sort uniq cut tr ls cd pwd mkdir rm cp mv ln touch chmod "
    + "find xargs echo printf test diff jq curl wget ssh scp rsync tar gzip unzip zip open env sudo time timeout sleep kill pgrep ps lsof date which make "
    + "sshpass htpasswd mysql psql sqlite3 base64 tee mktemp basename dirname realpath stat du df file less").map((p) => [p, []] as [string, readonly string[]]),
]);
/** The marks: a heredoc, `-c`, a redirection, and those between stages / 印: heredoc・-c・リダイレクト・段の間 */
const MARKS = ["<<", "-c", ">", "|", "&&", "||", ";", "&"] as const;
/** Every word an example of a command can hold / 命令の例に出うる語のすべて */
export const HEAD_WORDS: ReadonlySet<string> = new Set(["?", ...MARKS, ...PROGRAMS.keys(), ...[...PROGRAMS.values()].flat()]);
/** The programs whose second word is a subcommand / 2 つ目の語がサブコマンドであるプログラム（査読 66b8f590 の H2） */
const WITH_SUBCOMMANDS = new Set([...PROGRAMS].filter(([, subs]) => subs.length).map(([p]) => p));
/** **The heads of a command, and nothing else**: per stage the program's name and its first subcommand, with marks for a heredoc (`<<`),
 *  `-c`, and the marks between stages (`|`, `&&`, `||`, `;`, `&`). Every other argument is left out, and so are the lines of a heredoc's
 *  body. **Every word printed is in HEAD_WORDS**: a program not in PROGRAMS and a second word not in its program's list print as `?`, so
 *  a misread command can print only `?` (review bd0e04e8, I1). A line continued with `\` is one line, and a line break inside quotes is
 *  part of its word. **No list of secret forms decides what is shown** (review 9bad7d3c, G1, the owner's direction on 12-20: do not keep
 *  adding forms) /
 *  **命令の頭だけ**: 段ごとにプログラムの名と最初のサブコマンド、heredoc（`<<`）・`-c`・`>` の印、段の間の印（|・&&・||・;・&）。ほかの引数と、
 *  heredoc の本文の行は出さない。**出す語はみな HEAD_WORDS の中**: PROGRAMS に無いプログラムと、そのプログラムの一覧に無い 2 つ目の語は ? と出す。
 *  読み損ねても ? が出るだけ（査読 bd0e04e8 の I1）。行末の \ で続けた行は 1 行、引用の中の改行は語の一部。
 *  **秘密の形の一覧で出す物を決めない**（査読 9bad7d3c の G1、12-20 のオーナーの方針: 形ごとの例外を足さない） */
export function heads(command: string): string {
  //   1. the heredoc bodies taken out, line by line / heredoc の本文を行ごとに外す
  const kept: string[] = [];
  let until: string | null = null;
  for (const line of command.split("\n")) {
    if (until !== null) { if (line.trim() === until) until = null; continue; }
    kept.push(line);
    //   `<<EOF`・`<<'EOF'`・`<<"END-OF-FILE"`・`<<\EOF`; a heredoc whose end word cannot be read drops every later line (review bd0e04e8, I1) /
    //   区切りの語が読めない heredoc は、後の行を全部外す
    if (!/<<(?!<)/u.test(line)) continue;
    const doc = /<<(?!<)-?\s*\\?(['"]?)([^\s'"<>;|&()]+)\1/u.exec(line);
    until = doc ? doc[2] : "\0";
  }
  //   2. the whole command split at once: a `\` before a line end joins the lines (stages keeps an escaped character in its word), and the
  //   quote state is carried across lines (review 66b8f590, H1) / 命令全体を一度に分ける: 行末の \ は行をつなぎ（stages は逃がした字を語に残す）、
  //   引用の状態は行をまたぐ
  const parts: string[] = [];
  for (const { text, op } of stages(kept.join("\n"))) {
    const ws = words(text);
    let k = 0;
    while (k < ws.length && /^[A-Za-z_][A-Za-z0-9_]*=/u.test(ws[k])) k++;   // leading VAR=value / 頭の 変数=値
    const name = ws[k]?.replace(/^.*\//u, "") ?? "";
    const shown: string[] = [];
    //   only words of the closed vocabulary / 閉じた語彙の語だけ
    if (name) shown.push(PROGRAMS.has(name) ? name : "?");
    const sub = ws[k + 1];
    if (WITH_SUBCOMMANDS.has(name) && sub !== undefined) shown.push(PROGRAMS.get(name)!.includes(sub) ? sub : "?");
    if (ws.slice(k + 1).includes("-c")) shown.push("-c");
    if (text.includes("<<")) shown.push("<<");
    else if (text.includes(">")) shown.push(">");
    if (shown.length) parts.push(shown.join(" "));
    if (op) parts.push(op);
  }
  //   no mark at the end, and no mark twice in a row / 末尾の印と、続けて並ぶ印は落とす
  const isMark = (x: string) => /^(?:[|;&]|&&|\|\|)$/u.test(x);
  const out = parts.filter((x, i) => !isMark(x) || i > 0 && !isMark(parts[i - 1]));
  while (out.length && isMark(out[out.length - 1])) out.pop();
  return out.join(" ");
}

/** The command as an example: **only its heads** (see heads), hidden whole when anything in it is key- or value-like, cut to `max`
 *  characters. A path (not a command) is shown as it is unless key- or value-like /
 *  例に出す命令: **頭だけ**（heads を見よ）。鍵や値らしい物が 1 つでもあれば丸ごと伏せ、max 字で切る。命令でない道はそのまま（鍵や値らしければ伏せる） */
export function preview(s: string, max = 120, command = true): string {
  if (secretLike(s)) return HIDDEN;
  const m = command ? heads(s) : s.replace(/\s+/gu, " ");
  const a = [...m];
  return a.length > max ? a.slice(0, max).join("") + "…" : m;
}

/** One call to replay, with where it came from / 流し直す 1 回と、その出どころ */
export type Call = { payload: Payload; session: string; line: number; tool: string; t: number; preview: string };

/** The PreToolUse payloads of the tool calls in one record whose tool is `want`ed. A subagent's record gives agent_id and the parent's
 *  transcript_path, as live. A tool_use id seen before (`seen`) is skipped /
 *  記録 1 本の、want の道具の呼び出しの PreToolUse の入力。子の記録なら agent_id と親の transcript_path（live と同じ）。前に見た id は飛ばす */
export function* preCalls(src: Iterable<string>, path: string, want: (tool: string) => boolean, seen: Set<string> = new Set(),
  since = -Infinity): Generator<Call> {
  const so = subOf(path);
  const transcript = so ? so.transcript : path;
  let session = so ? so.session : path.replace(/^.*\//u, "").replace(/\.jsonl$/u, "");
  let cwd: unknown = undefined, t = NaN, n = 0, mode: unknown = undefined;
  for (const raw of src) {
    n++;
    if (!raw.trim() || !raw.includes('"tool_use"') && !raw.includes('"cwd"') && !raw.includes('"permissionMode"')) continue;
    let o: Payload;
    try { o = JSON.parse(raw); } catch { continue; }
    if (typeof o.timestamp === "string") t = epoch(o.timestamp);
    if (typeof o.sessionId === "string" && !so) session = o.sessionId;
    if (typeof o.cwd === "string") cwd = o.cwd;
    if (typeof o.permissionMode === "string") mode = o.permissionMode;
    if (o.type !== "assistant") continue;
    const m = o.message as Payload | undefined;
    for (const b of Array.isArray(m?.content) ? (m!.content as Payload[]) : []) {
      if (b?.type !== "tool_use") continue;
      const name = String(b.name ?? ""), id = String(b.id ?? "");
      if (!want(name) || seen.has(id) || t < since) continue;
      seen.add(id);
      const input = b.input && typeof b.input === "object" && !Array.isArray(b.input) ? (b.input as Payload) : {};
      //   a command shows its heads; otherwise the path (a search pattern is not shown) / 命令は頭だけ、ほかは道（探す語は出さない）
      const isCommand = typeof input.command === "string";
      const shown = isCommand ? String(input.command) : String(input.file_path ?? input.path ?? "");
      yield {
        payload: { session_id: session, transcript_path: transcript, cwd, hook_event_name: "PreToolUse", tool_name: name, tool_input: input,
          tool_use_id: id, ...(mode !== undefined ? { permission_mode: mode } : {}), ...(so ? { agent_id: so.agentId } : {}) },
        session, line: n, tool: name, t, preview: preview(shown, 120, isCommand),
      };
    }
  }
}

const git = (cwd: string, ...a: string[]) => spawnSync("git", ["-C", cwd, ...a], { encoding: "utf8", maxBuffer: 1 << 30 });

/**
 * A version as a git tree of its own under `into`: `git clone --shared --no-checkout` of `repo`, then the revision checked out. **Both
 * versions are made this way**, because a gate reads its own repo too (publish-guard compares its settings with HEAD: a tree with no .git
 * stopped every gh call as bad_config, 2026-12-20). With `overlay` (a work tree of `repo`), its changed and untracked files are copied
 * over and its deleted files removed, so uncommitted work is replayed. The source repo and work tree are only read /
 * 版を `into` の下の自前の git の木にする: repo を clone --shared --no-checkout し、rev を checkout。**2 つの版をともにこの形で作る**: 門は
 * 自分の repo も読む（publish-guard は設定を HEAD と比べる。.git の無い木では gh をすべて bad_config で止めた、2026-12-20）。overlay（repo の
 * 作業木）を渡すと、変えた file と未追跡の file を写し、消した file を消す（commit していない変更を流す）。元の repo と作業木は読むだけ
 */
export function materialize(repo: string, rev: string, into: string, overlay?: string): string {
  const ok = git(repo, "rev-parse", "--verify", "--quiet", `${rev}^{commit}`);
  if (ok.status !== 0) throw new Error(`rev が見つからない / no such revision: ${rev} in ${repo}`);
  const dir = mkdtempSync(join(into, "tree-"));
  const cl = spawnSync("git", ["clone", "--quiet", "--shared", "--no-checkout", repo, dir], { encoding: "utf8" });
  if (cl.status !== 0) throw new Error(`git clone failed: ${String(cl.stderr).slice(-300)}`);
  const co = git(dir, "checkout", "--quiet", "--detach", ok.stdout.trim());
  if (co.status !== 0) throw new Error(`git checkout failed: ${String(co.stderr).slice(-300)}`);
  if (overlay) {
    const list = (...a: string[]) => { const r = git(overlay, "ls-files", "-z", ...a); if (r.status !== 0) throw new Error(`git ls-files failed in ${overlay}`); return r.stdout.split("\0").filter(Boolean); };
    const gone = new Set(list("-d"));
    for (const f of gone) rmSync(join(dir, f), { force: true });
    for (const f of list("-m", "-o", "--exclude-standard")) {
      if (gone.has(f)) continue;
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      cpSync(join(overlay, f), join(dir, f), { dereference: false });
    }
  }
  return dir;
}

/** A gate's answer for one call: stop (deny), crash (threw: live closes), pass (wrote pass or note), outside (skip, no row, or not wired) /
 *  1 回への門の答え */
export type Answer = "deny" | "crash" | "pass" | "outside";
const stops = (a: Answer | undefined) => a === "deny" || a === "crash";

// ---- the child: one version / 子の過程: 1 つの版 ----

/** Run one version's gates on the payload file and write one answer line per payload. Called as `--worker <root> <in> <out> <gates>` /
 *  1 つの版の門を入力の file に当て、入力ごとに答えの行を書く */
async function worker(root: string, input: string, output: string, gates: string[]): Promise<number> {
  const log = process.env.MAYNAE_GUARD_LOG;
  if (!log || !process.env.MAYNAE_STATE_DIR) throw new Error("the parent sets MAYNAE_GUARD_LOG and MAYNAE_STATE_DIR / 親が一時の置き場を渡す");
  //   the version's settings, read the entry's way (MAYNAE_* string keys, the environment wins) / 版の既定の設定を入口と同じ読み方で
  const defaults = join(root, PLUGIN, "data", "env-defaults.json");
  if (existsSync(defaults)) {
    const v = JSON.parse(readFileSync(defaults, "utf8")) as Record<string, unknown>;
    for (const [k, x] of Object.entries(v)) if (/^MAYNAE_[A-Z0-9_]+$/u.test(k) && typeof x === "string" && process.env[k] === undefined) process.env[k] = x;
  }
  //   **The real ledger is never written**: every shared part of this version must point at the temporary one /
  //   **本物の台帳には書かない**: この版の共通部がみな一時の台帳を指すことを確かめる
  for (const lib of [join(root, PLUGIN, "hooks", "lib", "gate.mts"), join(root, PLUGIN, "vendor", "maynae", "hooks", "lib", "gate.mts")]) {
    if (!existsSync(lib)) continue;
    const l = await import(pathToFileURL(lib).href);
    if (typeof l.logPath === "function" && l.logPath() !== log) throw new Error(`the gates' ledger is not the temporary one / 門の台帳が一時の置き場でない: ${lib}`);
  }
  const wiring = preWiring(root, gates);
  //   A gate that exports main() is called in this process; one that does not (promise-guard) is started the entry's way, in a worker
  //   thread with the payload in workerData (dispatch.mts), and its printed verdict is read /
  //   main() を export する門はこの過程で呼ぶ。しない門（promise-guard）は入口と同じく worker thread に workerData で入力を渡して起こし、出した判定を読む
  const mains = new Map<string, (d: Payload) => Promise<Said>>();
  for (const [g, w] of wiring) {
    const m = await import(pathToFileURL(w.script).href);
    if (typeof m.main === "function") {
      //   cut at CUT_MS as the entry does (review dfdd4c32, F5) / 入口と同じく CUT_MS で切る
      mains.set(g, async (d) => {
        let said = "", threw = false, cut = false, timer: NodeJS.Timeout | undefined;
        const write = process.stdout.write;
        process.stdout.write = ((s: string | Uint8Array) => { if (!cut) said += typeof s === "string" ? s : Buffer.from(s).toString("utf8"); return true; }) as typeof process.stdout.write;
        try {
          await Promise.race([Promise.resolve().then(() => m.main(d)),
            new Promise<void>((ok) => { timer = setTimeout(() => { cut = true; ok(); }, CUT_MS); })]);
        } catch { threw = true; } finally { clearTimeout(timer); process.stdout.write = write; }
        return cut ? { said: "", threw: false, cut } : { said, threw };
      });
    } else mains.set(g, (d) => inWorker(w.script, d));
  }
  writeFileSync(log, "");
  let off = 0;
  const fresh = (): Payload[] => {
    const size = statSync(log).size;
    if (size <= off) return [];
    const fd = openSync(log, "r"), buf = Buffer.alloc(size - off);
    try { readSync(fd, buf, 0, size - off, off); } finally { closeSync(fd); }
    off = size;
    return buf.toString("utf8").split("\n").filter((x) => x.trim()).flatMap((x) => { try { return [JSON.parse(x)]; } catch { return []; } });
  };
  const out = openSync(output, "w");
  let k = 0;
  try {
    for (const raw of lines(input)) {
      if (!raw.trim()) continue;
      const { i, payload } = JSON.parse(raw) as { i: number; payload: Payload };
      const ans: Record<string, [Answer, string | null]> = {};
      for (const [g, w] of wiring) {
        if (!w.tool(String(payload.tool_name))) continue;
        const { said, threw: thrown, cut } = await mains.get(g)!(structuredClone(payload));
        const rows = fresh().filter((r) => r.hook === g);
        if (cut) { ans[g] = ["pass", "cut"]; continue; }
        const threw = thrown || rows.some((r) => r.decision === "crash");
        const denyRow = rows.find((r) => r.decision === "deny");
        const rule = (denyRow ?? rows.find((r) => r.decision !== "skip") ?? rows[0])?.rule;
        const a: Answer = threw ? "crash" : said.includes('"permissionDecision":"deny"') || denyRow ? "deny"
          : rows.some((r) => r.decision === "pass" || r.decision === "note") ? "pass" : "outside";
        ans[g] = [a, typeof rule === "string" ? rule : null];
      }
      writeSync(out, JSON.stringify({ i, a: ans }) + "\n");
      if (++k % 2000 === 0) process.stderr.write(`  ${root.replace(/^.*\//u, "")}: ${k}\n`);
    }
  } finally { closeSync(out); }
  return 0;
}

/** What a gate printed, whether it threw, and whether it was cut / 門が刷った物・落ちたか・切ったか */
type Said = { said: string; threw: boolean; cut?: boolean };
/** The entry's cut for one gate (dispatch.mts PER_GUARD_TIMEOUT_MS) / 入口が門 1 つに与える時間 */
export const CUT_MS = Number(process.env.GATE_REPLAY_CUT_MS) || 10_000;

/** Start a gate as the entry does: a worker thread, the payload in workerData, cut at CUT_MS (live: a cut gate passes). It answers when
 *  the worker has exited **and** its output has ended, so a verdict printed just before the exit is not lost (review dfdd4c32, F5) /
 *  入口と同じく門を起こす: worker thread・workerData に入力・CUT_MS で切る（live では切った門は通す）。worker が終わり**かつ**出力が流れ終わってから
 *  答える（終わる直前に刷った判定を落とさない。査読 dfdd4c32 の F5） */
//   `make` is for the tests: on node 26 a real worker's output has always been read by its exit (8 forms × 20 runs, 12-20), so only a
//   stand-in can send the verdict after the exit (review 9bad7d3c, G3) /
//   make は試験のため: node 26 の本物の worker は、終わりの時点で出力をいつも読み終えていた（8 形 × 20 回、12-20）。終わりの後に判定を流すのは代役だけ
export function inWorker(script: string, d: Payload, make: (script: string, o: WorkerOptions) => Worker = (s, o) => new Worker(s, o)): Promise<Said> {
  return new Promise((done) => {
    const w = make(script, { workerData: { gate: script, raw: JSON.stringify(d) }, stdout: true, stderr: true });
    let said = "", finished = false, exited: boolean | null = null, ended = false;
    w.stdout.setEncoding("utf8");
    w.stdout.on("data", (c: string) => { said += c; });
    w.stderr.resume();
    const end = (r: Said) => { if (finished) return; finished = true; clearTimeout(timer); done(r); };
    const settle = () => { if (exited !== null && ended) end({ said, threw: exited }); };
    const timer = setTimeout(() => { void w.terminate(); end({ said: "", threw: false, cut: true }); }, CUT_MS);
    w.stdout.on("end", () => { ended = true; settle(); });
    w.on("error", () => { exited = true; settle(); });
    w.on("exit", (code) => { if (exited === null) exited = code !== 0; settle(); });
  });
}

// ---- the parent / 親 ----

/** A `gh` that fails at once without touching the network, put first on the children's PATH: push-guard and pr-guard call gh, and an
 *  answer from the network can differ between the two versions' calls (review dfdd4c32, F1) /
 *  ネットに出ずにすぐ失敗する gh。子の PATH の先頭に置く: push-guard・pr-guard は gh を呼び、ネットの答えは 2 つの版の呼び出しで割れうる */
export function stubGh(tmp: string): string {
  const bin = join(tmp, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho 'gate_replay_pre: gh is not run in a replay' >&2\nexit 1\n", { mode: 0o755 });
  return bin;
}

/** One child on one version. Its state folder starts as a copy of `seed`, the state taken before the first pass, so the first and the
 *  second pass start from the same state (review 9bad7d3c, G2) /
 *  版 1 つに子 1 つ。状態の置き場は seed（最初の走りの前に取った状態）の写しから始める。1 度目と 2 度目が同じ状態から始まる（査読 9bad7d3c の G2） */
function runWorker(root: string, input: string, output: string, gates: string[], tmp: string, seed: string): Promise<{ rc: number | null; err: string }> {
  const state = mkdtempSync(join(tmp, "state-"));
  cpSync(seed, join(state, "state"), { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, MAYNAE_GUARD_LOG: join(state, "guard.jsonl"), MAYNAE_STATE_DIR: join(state, "state"),
    CLAUDE_PLUGIN_ROOT: join(root, PLUGIN), PATH: `${stubGh(tmp)}:${process.env.PATH ?? ""}` };
  delete env.CLAUDE_PROJECT_DIR;
  delete env.NODE_TEST_CONTEXT;
  return new Promise((done) => {
    const c = spawn(process.execPath, [SCRIPT, "--worker", root, input, output, gates.join(",")], { env, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    c.stderr.on("data", (b: Buffer) => { const s = b.toString("utf8"); err = (err + s).slice(-4000); if (/^\s+\S+: \d+$/mu.test(s)) process.stderr.write(s); });
    c.on("close", (rc) => done({ rc, err }));
  });
}

export type Tally = { calls: number; target_before: number; target_after: number; before: number; after: number; overstop: number; loosened: number;
  unsteady: number; crash_before: number; crash_after: number };
type Answers = Map<number, Record<string, [Answer, string | null]>>;
export type Example = { gate: string; session: string; line: number; tool: string; before: string; after: string; command: string };

/** The answer files of one version, by call / 1 つの版の答えの file を呼び出しごとに */
export function readAnswers(files: string[]): Answers {
  const m: Answers = new Map();
  for (const f of files) if (existsSync(f)) for (const raw of lines(f)) if (raw.trim()) { const o = JSON.parse(raw); m.set(o.i, o.a); }
  return m;
}
/** The calls whose answer differs between the versions for any gate (stopped or not) / どれかの門で止めたかどうかが版で割れた呼び出し */
export function differing(b: Answers, a: Answers, gates: readonly string[]): Set<number> {
  const out = new Set<number>();
  for (const [i, x] of b) { const y = a.get(i); if (y && gates.some((g) => stops(x[g]?.[0]) !== stops(y[g]?.[0]))) out.add(i); }
  return out;
}

/** Compare the two versions call by call. With `again` (the second pass over the differing calls), **a difference counts only when the
 *  second pass gives the same difference**; any other is counted as unsteady, not as overstop or loosened /
 *  2 つの版を呼び出しごとに比べる。again（割れた回の 2 度目）があれば、**2 度目も同じ差のときだけ数え**、ほかは揺れとして数える */
export function compare(b: Answers, a: Answers, calls: Call[], gates: readonly string[], keep = 5, again?: { b: Answers; a: Answers }) {
  const tally = new Map<string, Tally>(gates.map((g) => [g, { calls: 0, target_before: 0, target_after: 0, before: 0, after: 0, overstop: 0, loosened: 0,
    unsteady: 0, crash_before: 0, crash_after: 0 }]));
  const over: Example[] = [], loose: Example[] = [];
  let missing = 0;
  for (let i = 0; i < calls.length; i++) {
    const x = b.get(i), y = a.get(i);
    if (!x || !y) { missing++; continue; }
    for (const g of gates) {
      const p = x[g], q = y[g];
      if (!p && !q) continue;
      const c = tally.get(g)!;
      c.calls++;
      const sp = stops(p?.[0]), sq = stops(q?.[0]);
      if (p && p[0] !== "outside") c.target_before++;
      if (q && q[0] !== "outside") c.target_after++;
      if (sp) c.before++;
      if (sq) c.after++;
      if (p?.[0] === "crash") c.crash_before++;
      if (q?.[0] === "crash") c.crash_after++;
      const ex = (): Example => ({ gate: g, session: calls[i].session, line: calls[i].line, tool: calls[i].tool,
        before: `${p?.[0] ?? "unwired"}${p?.[1] ? " " + p[1] : ""}`, after: `${q?.[0] ?? "unwired"}${q?.[1] ? " " + q[1] : ""}`, command: calls[i].preview });
      if (sp !== sq && again && (stops(again.b.get(i)?.[g]?.[0]) !== sp || stops(again.a.get(i)?.[g]?.[0]) !== sq)) { c.unsteady++; continue; }
      if (!sp && sq) { c.overstop++; if (over.filter((e) => e.gate === g).length < keep) over.push(ex()); }
      if (sp && !sq) { c.loosened++; if (loose.filter((e) => e.gate === g).length < keep) loose.push(ex()); }
    }
  }
  return { tally, over, loose, missing };
}

export function report(r: ReturnType<typeof compare>, head: string): string {
  const rows = [...r.tally].map(([g, c]) => `${g} | ${c.calls} | ${c.target_before} → ${c.target_after} | ${c.before} | ${c.after} | **${c.overstop}** | ${c.loosened} | ${c.unsteady} | ${c.crash_before} → ${c.crash_after}`);
  const ex = (xs: Example[]) => xs.length ? xs.map((e) => `- ${e.gate} ${e.tool} ${e.session.slice(0, 8)}:${e.line}  前 ${e.before} → 後 ${e.after}  \`${e.command.replace(/`/gu, "'")}\``).join("\n") : "（なし）";
  return [`門 | 当てた回 | 門の対象（前 → 後） | 前に止めた | 後に止めた | 止めすぎが増えた | 止める力が減った | 揺れ（2 度目で差が変わった） | 落ちた（前 → 後）`, "---|---|---|---|---|---|---|---|---", ...rows, "",
    `止めすぎが増えた例（前は通し、${head} は止める）:`, ex(r.over), "", "止める力が減った例（前は止め、後は通す）:", ex(r.loose),
    ...(r.missing ? ["", `答えが揃わなかった回 ${r.missing}（片方の子が途中で落ちた）`] : [])].join("\n") + "\n";
}

async function main(argv: string[]): Promise<number> {
  if (argv[0] === "--worker") return worker(argv[1], argv[2], argv[3], argv[4].split(","));
  const opt = (name: string, dflt: string) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
  const base = opt("--base", "");
  if (!base) { process.stderr.write("--base <rev> が要る / --base is required\n"); return 2; }
  //   the same check whether the place came from --plugin or from GATE_REPLAY_PLUGIN / --plugin でも環境変数でも同じ検査を掛ける
  const plugin = opt("--plugin", "") || PLUGIN;
  if (isAbsolute(plugin) || plugin.split(/[\\/]/u).includes("..")) { process.stderr.write(`--plugin は版の中の相対の道 / --plugin must be relative inside the version: ${plugin}\n`); return 2; }
  PLUGIN = plugin;
  process.env.GATE_REPLAY_PLUGIN = plugin;
  const repo = resolve(opt("--repo", OWN_ROOT));
  const headArg = opt("--head", OWN_ROOT);
  //   named only with a value: an empty or trailing --gates means the default list / 値のある --gates だけを名指しと読む（空や末尾の --gates は既定の一覧）
  const named = opt("--gates", "") !== "";
  let skipped: string[] = [];
  let gates = opt("--gates", PRE_GATES.join(",")).split(",").filter(Boolean);
  const projects = opt("--projects", join(homedir(), ".claude", "projects"));
  const since = opt("--since", "");
  const sinceT = since ? epoch(since + "T00:00:00Z") : Date.now() - 7 * DAY;
  if (Number.isNaN(sinceT)) { process.stderr.write(`--since が読めない / bad --since: ${since}\n`); return 2; }
  const keep = Number(opt("--examples", "5"));
  const jobs = Number(opt("--jobs", "1"));
  if (!Number.isInteger(jobs) || jobs < 1) { process.stderr.write(`--jobs は 1 以上の整数 / bad --jobs: ${jobs}\n`); return 2; }
  const started = Date.now();
  sweepStale();
  const tmp = mkdtempSync(join(tmpdir(), TMP_PREFIX));
  try {
    let before: string, after: string;
    try {
      before = materialize(repo, base, tmp);
      after = existsSync(headArg) && statSync(headArg).isDirectory() ? materialize(resolve(headArg), "HEAD", tmp, resolve(headArg))
        : materialize(repo, headArg, tmp);
    } catch (e) { process.stderr.write(String((e as Error).message) + "\n"); return 2; }
    //   a version without wiring at PLUGIN is a usage error (rc 2), not a crash that reads as rc 1 / 置き場に配線の無い版は使い方の誤り（rc 2）
    for (const v of [before, after]) {
      const reg = join(v, PLUGIN, "hooks", "registry.json");
      if (!existsSync(reg)) { process.stderr.write(`版に配線の file が無い（--plugin を見よ） / no wiring in a version (see --plugin): ${join(PLUGIN, "hooks", "registry.json")}\n`); return 2; }
    }
    const wb = preWiring(before, gates), wa = preWiring(after, gates);
    const unknown = gates.filter((g) => !wb.has(g) && !wa.has(g));
    //   without --gates, the default list shrinks to the gates either version wires (maynae has no publish-guard or promise-guard);
    //   a gate named with --gates and wired nowhere stays a usage error /
    //   --gates 無しなら、既定の一覧をどちらかの版が配線する門に絞る（maynae に publish-guard・promise-guard は無い）。名指した門が無いのは使い方の誤りのまま
    if (!named && unknown.length < gates.length) {
      if (unknown.length) process.stderr.write(`どちらの版にも無いので流さない門 / not in either version, skipped: ${unknown.join(",")}\n`);
      skipped = unknown;
      gates = gates.filter((g) => !unknown.includes(g));
    } else if (unknown.length) { process.stderr.write(`どちらの版でも道具の前に配線されていない門 / not wired before a tool: ${unknown.join(",")}\n`); return 2; }
    const want = (t: string) => [...wb.values(), ...wa.values()].some((w) => w.tool(t));
    const found = transcripts(projects, sinceT);
    //   The calls are dealt round-robin into `jobs` input files; each version runs one child per file (2 × jobs children) /
    //   呼び出しを jobs 本の入力の file に順に配り、版ごとに file 1 本に子 1 つ（子は 2 × jobs）
    const inputs = Array.from({ length: jobs }, (_, k) => join(tmp, `in-${k}.jsonl`));
    const fds = inputs.map((f) => openSync(f, "w"));
    const calls: Call[] = [];
    const seen = new Set<string>();
    try {
      for (const f of found.files) for (const c of preCalls(lines(f), f, want, seen, sinceT)) {
        writeSync(fds[calls.length % jobs], JSON.stringify({ i: calls.length, payload: c.payload }) + "\n");
        calls.push({ ...c, payload: {} });
      }
    } finally { for (const fd of fds) closeSync(fd); }
    process.stderr.write(`会話の記録 ${found.files.length} 本・道具の呼び出し ${calls.length} 回を 2 つの版に当てる（子 ${2 * jobs}）\n`);
    const ob = inputs.map((_, k) => join(tmp, `before-${k}.jsonl`)), oa = inputs.map((_, k) => join(tmp, `after-${k}.jsonl`));
    //   the state before the first pass, copied into every child of both passes / 最初の走りの前の状態。2 度とも、どの子もこの写しから始める
    const seed = mkdtempSync(join(tmp, "seed-"));
    const rs = await Promise.all(inputs.flatMap((f, k) => [runWorker(before, f, ob[k], gates, tmp, seed), runWorker(after, f, oa[k], gates, tmp, seed)]));
    const bad = rs.find((x) => x.rc !== 0);
    if (bad) { process.stderr.write(`版の子が落ちた / a version's child failed: rc=${bad.rc}\n${bad.err.slice(-1500)}\n`); return 2; }
    const b1 = readAnswers(ob), a1 = readAnswers(oa);
    //   The second pass: every input file that holds a differing call, **whole and in the same order, from the same state**, on both
    //   versions. A gate that reads its state (what earlier calls left) then sees the same history, so a real difference that depends on
    //   it is not taken for unsteady (review 9bad7d3c, G2) /
    //   2 度目: 割れた回を含む入力の file を、**丸ごと・同じ順・同じ状態から**両方の版にもう 1 度。状態（前の呼び出しが残した物）を読む門も
    //   同じ経緯を見るので、それに依る本当の差を揺れと取り違えない
    const diff = differing(b1, a1, gates);
    let again: { b: Answers; a: Answers } | undefined;
    //   the calls actually replayed on the second pass, and from how many files (review 66b8f590, H3) / 2 度目に実際に当て直した呼び出しと file の数
    let rerun = 0, rerunFiles = 0;
    if (diff.size) {
      const ks = inputs.map((_, k) => k).filter((k) => [...readAnswers([ob[k]]).keys()].some((i) => diff.has(i)));
      const ob2 = ks.map((k) => join(tmp, `before-again-${k}.jsonl`)), oa2 = ks.map((k) => join(tmp, `after-again-${k}.jsonl`));
      const rs2 = await Promise.all(ks.flatMap((k, j) => [runWorker(before, inputs[k], ob2[j], gates, tmp, seed), runWorker(after, inputs[k], oa2[j], gates, tmp, seed)]));
      const bad2 = rs2.find((x) => x.rc !== 0);
      if (bad2) { process.stderr.write(`2 度目の子が落ちた / a second-pass child failed: rc=${bad2.rc}\n${bad2.err.slice(-1500)}\n`); return 2; }
      again = { b: readAnswers(ob2), a: readAnswers(oa2) };
      rerun = again.b.size;
      rerunFiles = ks.length;
    }
    const r = compare(b1, a1, calls, gates, keep, again);
    const headName = existsSync(headArg) && statSync(headArg).isDirectory() ? "作業木" : headArg;
    const notRead = Object.values(found.skipped).reduce((x, y) => x + y, 0);
    const md = report(r, headName) + `\n前 ${base} ／ 後 ${headName} ／ ${new Date(sinceT).toISOString().slice(0, 10)} から ／ 会話の記録 ${found.files.length} 本`
      + `（読まなかった .jsonl ${notRead} 本・中を見られなかった ${found.unreadable}） ／ 道具の呼び出し ${calls.length} 回（割れた回 ${diff.size}・2 度目に当て直した呼び出し ${rerun}（file ${rerunFiles} 本）） ／ ${Math.round((Date.now() - started) / 1000)} 秒\n`
      //   the gates left out stay in the report, so a quiet table is not read as "those gates stop no more" /
      //   外した門は表の後にも残す。表に無い門を「止めすぎ 0」と読ませないため
      + (skipped.length ? `流さなかった門（どちらの版にも無い） / gates not replayed (in neither version): ${skipped.join(",")}\n` : "");
    process.stdout.write(md);
    const out = opt("--out", "");
    if (out) {
      mkdirSync(dirname(resolve(out)), { recursive: true });
      writeFileSync(out, JSON.stringify({ base, head: headName, since: new Date(sinceT).toISOString(), files: found.files.length, not_read: notRead,
        calls: calls.length, differing: diff.size, second_pass: rerun, second_pass_files: rerunFiles, tally: Object.fromEntries(r.tally), overstop: r.over, loosened: r.loose, missing: r.missing, skipped }) + "\n");
    }
    return [...r.tally.values()].some((c) => c.overstop > 0) ? 1 : 0;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) process.exit(await main(process.argv.slice(2)));
