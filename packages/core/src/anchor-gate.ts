// The anchor gate's judgement (step 2 of the patent-outline plan, 2026-10-07; P3's first TS gate, adapter A: a thin Python hook calls this core).
// 錨の門の判定（骨子と実装の計画の 2 番、2026-10-07。P3 の最初の TS の門。案 A: Python の薄い口がこの芯を呼ぶ）。
//
// The anchors (known-answer targets) check the harness before every run; if the harness and the anchors break the same way at the same time, a wrong
// verdict slips through. So anchors may be added freely, but weakening them (removing, changing an answer, editing their content) needs a human:
// an edit to an anchor file passes only when the user's own message in this turn contains ALLOW_WORD. Claude cannot write the user's message, and a
// message relayed from another session (<cross-session-message>) or an automatic notice does not count (a peer cannot grant it).
// 錨（答えの決まった的）は毎回、当てる前に器を確かめる。器と錨が同時に同じ向きに壊れると、誤った判定がすり抜ける。だから錨を足すのは自由、
// 弱める（外す・答えを変える・中身を変える）には人が要る: 錨の file を書き換える呼び出しは、そのターンの利用者自身の発言に ALLOW_WORD があるときだけ通す。
// Claude は利用者の発言を書けない。ほかのセッションから中継された文（<cross-session-message>）や自動の知らせは数えない（peer は許せない）。
//
// Limits (kept honest): a Bash command is judged by its text (a guarded file named anywhere, plus a write form of the list below over the whole command,
// or a redirection into a guarded file or a variable). A write form not in the list passes, and so does a program that builds the path at run time;
// the anchors ledger (test_anchors_ledger.ts) and review still catch a weakened anchor after the fact. The transcript is read from the end (4 MB in
// bin/anchor-gate.ts): when the turn's head is further back, nobody is seen to allow it, so the gate stops (the strict side). The guarded paths are
// repo paths: the hook in an installed plugin's folder (~/.claude/plugins/cache/...) and the settings that register hooks are not guarded by Write/Edit,
// a limit every gate shares (editing the installed hook or the settings takes any gate off).
// 限界: Bash は命令の字面で判じる（守る file の名前が命令のどこかにあり、下の一覧の書く形が命令全体のどこかにあるか、区切りのどれかが守る file か変数へ
// リダイレクトする）。一覧にない書き方は通り、走らせてから道を組み立てる台本も見えない。錨の台帳（test_anchors_ledger.ts）と査読が後から捕まえる。
// 会話の記録は末尾から読む（bin/anchor-gate.ts で 4MB）。ターンの頭がそれより前なら、誰も許していないと読んで止める（厳しい側）。
// 守る道は repo の中の道なので、入れた plugin の置き場の口（~/.claude/plugins/cache/…）と、門を登録する設定は Write・Edit では守られない。
// これは門ぜんぶに共通の限界（置き場の口や設定を書き換えれば、どの門も外れる。ratchetreview の再々査読、10-07）。

import { posix } from "node:path";

/** The anchor files, repo-relative (2026-10-07: every tracked file of the anchors; fix_anchors.py and docs 29 use "anchor" in another sense)
 *  錨の file（repo 相対。2026-10-07: 錨の追跡下の file の全部。fix_anchors.py と文書 29 番は別の意味の anchor） */
export const ANCHOR_FILES = [
  "packages/core/data/anchors.json",
  //   The ledger under the new and the old folder names (`.vicara/ledger` since 2026-12-10; `.maynae-ledger` of the 2026-10-26 rename stays guarded) ／
  //   台帳は新旧の置き場の名前（2026-12-10 から `.vicara/ledger`。10-26 の改名の `.maynae-ledger` も守り続ける）
  ".vicara/ledger/anchors-ledger.json",
  ".ratchet-ledger/anchors-ledger.json",
  ".maynae-ledger/anchors-ledger.json",
  "packages/core/src/anchors.ts",
  "packages/core/test/test_anchors.ts",
  "plugins/vicara/tests/test_anchors_ledger.ts",
] as const;

/** The gate's own files: the core and the hook. Kept apart from the anchors because they are not anchors, but guarded the same way, or one edit of
 *  the core to always pass would open the gate without the user (2026-10-07, ratchetreview)
 *  門そのものの file（芯と口）。錨ではないので別の一覧にするが、同じように守る。守らないと、芯を「いつも通す」に書き換える 1 手で、利用者なしに門が外れる
 *  （2026-10-07、ratchetreview の査読） */
export const GATE_FILES = [
  "packages/core/src/anchor-gate.ts",
  "packages/core/bin/anchor-gate.ts",
  "plugins/vicara/hooks/anchor-guard.mts",
] as const;

/** Every file the gate guards ／ 門が守る file の全部 */
export const GUARDED_FILES: readonly string[] = [...ANCHOR_FILES, ...GATE_FILES];

/** The word that lets one turn edit the anchors (one place; the name may change with the term, 10-07) ／ そのターンだけ錨の編集を通す語（1 か所。呼び名が決まれば替える、10-07） */
export const ALLOW_WORD = "allow ANCHOR";

const BASENAMES = GUARDED_FILES.map((p) => p.split("/").pop() as string);
const NAME_RE = BASENAMES.map((b) => b.replace(/[.]/g, "\\.")).join("|");

/** Write forms of a shell command, other than redirection, seen over the whole command (the name may sit in another segment: a variable, a loop, a
 *  here-document; ratchetreview, 10-07). Redirection is judged per segment, below.
 *  シェルの命令の書く形（リダイレクトを除く）。命令全体で見る（名前は別の区切りにありうる: 変数・for・here-document。ratchetreview の査読、10-07）。
 *  リダイレクトは下で区切りごとに見る */
const WRITE_FORMS = [
  /\b(tee|sponge|truncate|install|rsync|unlink|shred)\b/, /\bsed\b.*\s(-[a-zA-Z]*i|--in-place)\b/, /\bperl\b.*\s-[a-zA-Z]*i/,
  /\b(mv|cp|rm|ln)\s/, /\bdd\b.*\bof=/, /\s--write\b/, /\s-delete\b/,
  /\bgit\s+(checkout|restore|rm|mv|reset|stash|apply|am|cherry-pick|revert)\b/,
  /\b(writeFile|writeFileSync|appendFile|appendFileSync|copyFile|copyFileSync|cpSync|rename|renameSync|unlink|unlinkSync|rmSync|truncateSync)\s*\(/,
  /\bopen\([^)]*['"][wax]b?\+?['"]/, /\.(write_text|write_bytes|write|unlink|rename|replace|touch)\(/, /\bjson\.dump\(/,
  /\b(shutil\.(copy\w*|move|rmtree)|os\.(remove|unlink|rename|replace))\(/,
];
const REDIRECT_TO_ANCHOR = new RegExp(`>{1,2}\\s*["']?[^\\s;&|"']*(${NAME_RE})`);
/** A redirection into a variable (`> $f`, `> "${f}"`); counted when the command names a guarded file somewhere ／ 変数へのリダイレクト。命令のどこかに守る file の名前があるときに数える */
const REDIRECT_TO_VAR = /(^|[^0-9&>-])>{1,2}\s*["']?\$/;

/** Normalize a path for comparing: posix separators, `..` and `//` folded, lower case (macOS's default file system ignores case; ratchetreview, 10-07)
 *  比べるための道の正規化: posix の区切り・`..` と `//` を畳む・小文字（macOS の既定の file system は大文字と小文字を区別しない。ratchetreview の査読、10-07） */
function norm(p: string): string { return posix.normalize(p.replace(/\\/g, "/")).toLowerCase(); }

/** The anchor file a tool call writes, or null ／ 道具の呼び出しが書く錨の file。無ければ null */
export function touchedAnchor(tool: string, input: Record<string, unknown>): string | null {
  if (tool === "Write" || tool === "Edit" || tool === "NotebookEdit") {
    const p = norm(String(input.file_path ?? input.notebook_path ?? ""));
    return GUARDED_FILES.find((a) => p === a.toLowerCase() || p.endsWith("/" + a.toLowerCase())) ?? null;
  }
  if (tool === "Bash") {
    //   A guarded name anywhere in the command, and a write: a write form over the whole command, or a redirection (per segment) into a guarded file
    //   or into a variable. Per-segment only for redirection, so `> /dev/null` beside a guarded name stays a read (ratchetreview, 10-07)
    //   命令のどこかに守る file の名前があり、かつ書く: 書く形が命令全体のどこかにある、または区切りのどれかが守る file か変数へリダイレクトする。
    //   区切りごとに見るのはリダイレクトだけ（守る名前の横の `> /dev/null` を読むだけのままにする。ratchetreview の査読、10-07）
    const cmd = String(input.command ?? "");
    const named = BASENAMES.find((b) => cmd.includes(b));
    if (!named) return null;
    const hit = GUARDED_FILES[BASENAMES.indexOf(named)];
    if (WRITE_FORMS.some((re) => re.test(cmd))) return hit;
    for (const seg of cmd.split(/;|&&|\|\||\||\n/)) {
      const m = REDIRECT_TO_ANCHOR.exec(seg);
      if (m) return GUARDED_FILES[BASENAMES.indexOf(m[1])];
      if (REDIRECT_TO_VAR.test(seg)) return hit;
    }
    return null;
  }
  return null;
}

/** Messages that are not the user's own words, though the transcript gives them the user role
 *  会話の記録では利用者の役で載るが、利用者自身の言葉ではない文 */
const NOT_USER = [/^\s*<cross-session-message/, /^\s*<task-notification/, /^\s*<system-reminder/, /^\s*<command-/, /^\s*<local-command/,
  /^\s*Caveat:/, /^\s*This session is being continued/, /^\s*\[Request interrupted/];

/** The text blocks of a list of blocks, one per line; other blocks (images) are left out ／ 塊の並びのうち、文の塊だけを 1 行ずつ。画像などは除く */
const blockText = (blocks: unknown[]): string => blocks
  .filter((x) => x && typeof x === "object" && (x as { type?: unknown }).type === "text" && typeof (x as { text?: unknown }).text === "string")
  .map((x) => (x as { text: string }).text).join("\n");

/** The text of the message that heads the current turn, if the user wrote it; otherwise "" (2026-10-07, ratchetreview: skipping non-user lines and
 *  going further back let the previous turn's allow pass a turn started by a peer, a task notification, an image or a compaction summary).
 *  Walking back, the first user-role line that heads a turn ends the search: a line with `origin` (or `turnOrigin`) is a head, and only kind "human"
 *  counts. Lines without origin: tool results and isMeta lines (hook feedback inside a turn) are passed over; any other line is taken as the head of an
 *  older transcript and judged by the NOT_USER shapes.
 *  今のターンの頭の発言の文。利用者が書いたものなら返し、そうでなければ ""（2026-10-07、ratchetreview の査読: 利用者でない行を飛ばしてさらに遡ると、
 *  peer・自動の知らせ・画像・圧縮の要約で始まったターンにも、前のターンの許しが効いた）。後ろから見て、最初に出会ったターンの頭で止める:
 *  `origin`（か `turnOrigin`）を持つ行が頭で、kind が "human" のときだけ数える。origin の無い行は、道具の結果と isMeta（ターンの中のフックの指摘）は
 *  飛ばし、それ以外は古い形の記録の頭として NOT_USER の形で判じる。 */
export function lastUserText(lines: string[]): string {
  //   A message the user sends while a turn is running is written as an attachment (queued_command), not as a user line. Count it as the user's
  //   words of that turn only when its origin kind is "human"; a task notification comes in the same shape with another kind (2026-10-24, owner:
  //   the allow sent in the middle of a turn was not read)
  //   ターンの途中に利用者が送った発言は、利用者の行でなく添え物（queued_command）として書かれる。origin の kind が "human" のときだけ、
  //   そのターンの利用者の言葉として数える。自動の知らせも同じ形で来るが kind が違う（2026-10-24、オーナーさん: 途中に送った許しが読まれなかった）
  const queued: string[] = [];
  const withQueued = (head: string) => [head, ...queued].filter((t) => t).join("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    let d: Record<string, unknown>;
    try { d = JSON.parse(lines[i]); } catch { continue; }
    const att = d.attachment as { type?: unknown; prompt?: unknown; origin?: { kind?: unknown } } | undefined;
    //   The prompt is either a string or a list of blocks; read the text blocks of a list (2026-12-28: an allow that came as a list was not read)
    //   prompt は文字列のことも、塊の並びのこともある。並びなら文の塊を読む（2026-12-28: 並びで届いた許しが読まれなかった）
    if (att && Array.isArray(att.prompt)) att.prompt = blockText(att.prompt);
    if (d.type === "attachment" && !d.isSidechain && att && att.type === "queued_command" && att.origin?.kind === "human"
      && typeof att.prompt === "string") { queued.push(att.prompt); continue; }
    if (d.type !== "user" || d.isSidechain || d.toolUseResult !== undefined) continue;
    const c = (d.message as { content?: unknown } | undefined)?.content;
    if (Array.isArray(c) && c.length && c.every((x) => x && typeof x === "object" && (x as { type?: string }).type === "tool_result")) continue;
    const text = typeof c === "string" ? c
      : Array.isArray(c) ? c.filter((x) => x && typeof x === "object" && (x as { type?: string }).type === "text").map((x) => String((x as { text?: unknown }).text ?? "")).join("\n") : "";
    //   A compaction summary may copy an earlier allow; never read it as the user's words, whatever its origin says (ratchetreview, 10-07)
    //   圧縮の要約は前の許しを書き写しうる。origin が何であれ利用者の言葉と読まない（ratchetreview の査読、10-07）
    //   An automatic compaction in the middle of a turn writes the summary with that turn's turnOrigin. When it is "human", the turn was started
    //   by the user, so pass over the summary (unread) and go back to that turn's head; any other turnOrigin ends the search (2026-10-22, amate:
    //   owner's allow ROUND at the head of the turn was lost when a summary was written after it. owner: go back to the user's words before it)
    //   ターンの途中の自動の圧縮は、要約をそのターンの turnOrigin で書く。"human" なら利用者が始めたターンなので、要約は読まずに飛ばし、
    //   そのターンの頭まで遡る。ほかの turnOrigin なら探すのをやめる（2026-10-22、amate: ターンの頭のオーナーさんの allow ROUND が、
    //   後ろに要約が書かれて消えた。オーナーさんの決め: 要約の手前の利用者の発言まで遡る）
    if (d.isCompactSummary) {
      const userTurn = d.turnOrigin === "human" && !d.origin;
      if (userTurn) continue;
      return withQueued("");
    }
    const origin = d.origin as { kind?: unknown } | undefined;
    if ((origin && typeof origin === "object") || d.turnOrigin !== undefined) {
      const kind = origin && typeof origin === "object" ? origin.kind : d.turnOrigin;
      return withQueued(kind === "human" && !d.isMeta ? text : "");
    }
    if (d.isMeta) continue;
    return withQueued(NOT_USER.some((re) => re.test(text)) ? "" : text);
  }
  return withQueued("");
}

export interface Verdict { decision: "pass" | "deny" | "skip"; rule: "not_anchor" | "allow_anchor" | "anchor_edit"; file?: string }

/** The gate's verdict for one tool call ／ 道具の呼び出し 1 回への門の判定 */
export function judge(tool: string, input: Record<string, unknown>, transcript: string[]): Verdict {
  const file = touchedAnchor(tool, input);
  if (!file) return { decision: "skip", rule: "not_anchor" };
  if (lastUserText(transcript).includes(ALLOW_WORD)) return { decision: "pass", rule: "allow_anchor", file };
  return { decision: "deny", rule: "anchor_edit", file };
}
