// The promise gate's judgement (G2-2, 2026-10-09; adapter A like the anchor gate: a thin Python hook calls this core).
// 約束の門の判定（G2-2、2026-10-09。錨の門と同じ案 A: Python の薄い口がこの芯を呼ぶ）。
//
// Adding a promise is free; weakening one needs a human (owner's decision, 10-08: kinds own / expert / dual, and the word `allow PROMISE`).
// A Write or Edit of the promise ledger is judged by its result: the ledger before (the file on disk) and after (the Write's content, or the Edit
// applied) are compared, and the call passes unless it weakens a promise: removes one, moves one to held or retired, lowers its kind, rewrites the
// text of a promise past candidate, or lowers `_schema` from 2. A weakening call passes only when the user's own message in this turn contains
// ALLOW_WORD (the same reading of the turn as the anchor gate: lastUserText). The gate's own files are guarded the same way.
// 約束を足すのは自由、弱めるには人が要る（オーナーさんの決め、10-08: 種類 own・expert・dual と、語 `allow PROMISE`）。
// 約束の台帳への Write・Edit は結果で判じる: 前（置き場の file）と後（Write の中身、または Edit を当てた後）を比べ、約束を弱めなければ通す。
// 弱める＝消す・保留か引退へ移す・種類を軽くする・候補でない約束の文を書き換える・`_schema` を 2 から下げる。弱める呼び出しは、
// そのターンの利用者自身の発言に ALLOW_WORD があるときだけ通す（ターンの読み方は錨の門と同じ lastUserText）。門そのものの file も同じに守る。
//
// Limits (kept honest): a Bash command cannot be judged by its result, so a Bash command that names a guarded file with a write form is stopped
// unless allowed (the strict side; use Edit for ledger changes). An Edit whose old text is not in the file, or an after-state that is not JSON,
// is also stopped unless allowed (the tool would fail or leave a broken ledger). The write forms are a copy of the anchor gate's list: moving them
// into one shared place touches the anchor gate's guarded core and needs allow ANCHOR (TODO). `src/promises.ts` (the rules) is not guarded here;
// the contract test and its mutations watch it.
// 限界: Bash は結果で判じられないので、守る file の名前と書く形のある Bash は、許しが無ければ止める（厳しい側。台帳の変更は Edit で）。
// Edit の元の文が file に無い、または後の形が JSON でないときも、許しが無ければ止める（道具が落ちるか、壊れた台帳が残る）。
// 書く形の一覧は錨の門の写し。1 か所にまとめると錨の門の守る芯に触るので allow ANCHOR が要る（TODO）。決まりの `src/promises.ts` はここでは
// 守らない。契約試験と的が見る。

import { createHash } from "node:crypto";
import { existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { lastUserText } from "./anchor-gate.ts";
import { weakened } from "./promises.ts";

/** The promise ledger, repo-relative, under the new and the old folder name (the readers take the new one first, so both are guarded). The new name
 *  is `.vicara/ledger` since 2026-12-10 (the 12-09 placement: each repo keeps its ledger there); `.maynae-ledger`, the new name of the
 *  2026-10-26 rename that no clone took up, stays guarded but is no longer read
 *  約束の台帳（repo 相対）。新旧 2 つの置き場の名前（読む側は新しい名前を先に読むので、両方を守る）。新しい名前は 2026-12-10 から `.vicara/ledger`
 *  （12-09 の置き場の決め: どの repo も台帳をここに置く）。`.maynae-ledger`（10-26 の改名の新しい名前。使った clone は無かった）は守り続けるが、もう読まない */
export const LEDGER_FILES = [
  ".vicara/ledger/promises.json",
  ".ratchet-ledger/promises.json",
  ".maynae-ledger/promises.json",
  //   AMATE's ledger (2026-11-22, owner): all 30 stops on amate were in the repo holding it, which has no core; ledger-watch now compares it
  //   with the plugin's own core. Its cards hold the text in `name` (`requirement` names the parent REQ, re-parenting is daily work) /
  //   AMATE の台帳（2026-11-22、オーナーさん）: amate で止めた 30 件はすべてこの台帳を持つ repo の中で、そこに芯は無い。見張りの門が plugin の芯で
  //   比べる。札の文は `name` に在る（`requirement` は親の要件の番号で、付け替えは日々の作業。査読、2026-11-22）
  "deploy/layers/sonrisa/ratchet/promises.json",
] as const;
//   A system's ledger kept outside the system's repo, by its shape: spec-qa's targets/<name>/ledger and req-lists' systems/<name>/ledger
//   (2026-12-07: they were not guarded; rust-idp writes them from clones under /private/tmp, so the path's tail is what is matched)
//   システムの repo の外に置いた台帳を形で見分ける: spec-qa の targets/<名>/ledger と req-lists の systems/<名>/ledger
//   （2026-12-07: 守られていなかった。rust-idp は /private/tmp の下の clone から書くので、道の末尾で当てる）
const SYSTEM_LEDGER = /(?:^|\/)((?:systems|targets)\/[^/]+\/ledger\/promises\.json)$/;
const isLedger = (file: string) => (LEDGER_FILES as readonly string[]).includes(file) || SYSTEM_LEDGER.test(file);

//   **The ledger's other files** (2026-12-10, owner: "add the gate in that shape"; asked by rust-idp): the mutations, tests, runners, target and
//   unbound files beside promises.json. Removing or changing what is in them takes targets away as surely as retiring a promise, so a Write or
//   Edit passes only when everything before is still there after (adding passes); otherwise it needs the same word. A Bash write naming them,
//   or a glob inside a ledger folder, cannot be compared and ledger-watch does not keep them, so it is stopped before it runs unless allowed.
//   Limits: a generator run by node (ratchet-target.ts) writes them without naming them, and vicara's own source of the targets
//   (plugins/vicara/tests/mutations.json) is not guarded here; AMATE's folder (deploy/layers/…) moves to `.vicara/ledger` and is not listed
//   **台帳の残りの file**（2026-12-10、オーナーさん「その形で門を足してください」。rust-idp の頼み）: promises.json の隣の mutations・tests・runners・
//   target・unbound。中身を消す・変えると、約束を引退させるのと同じく的が減る。Write・Edit は、前の中身がすべて後にも在るときだけ通す（足すのは通す）。
//   それ以外は同じ語が要る。名前を出した Bash の書き換えと、台帳の folder の中の glob は比べられず、見張りの門も控えないので、許しが無ければ走る前に止める。
//   限界: node で走る作り手（ratchet-target.ts）は名前を出さずに書く。vicara 自身の的の正本（plugins/vicara/tests/mutations.json）はここでは守らない。
//   AMATE の folder（deploy/layers/…）は `.vicara/ledger` へ移るので並べない
export const LEDGER_DIRS = [".vicara/ledger", ".ratchet-ledger", ".maynae-ledger"] as const;
export const OTHER_NAMES = ["mutations.json", "tests.json", "runners.json", "target.json", "unbound.json"] as const;
export const OTHER_FILES: readonly string[] = LEDGER_DIRS.flatMap((d) => OTHER_NAMES.map((n) => `${d}/${n}`));
const OTHER_RE = OTHER_NAMES.map((n) => n.replace(/[.]/g, "\\.")).join("|");
const SYSTEM_OTHER = new RegExp(`(?:^|\\/)((?:systems|targets)\\/[^/]+\\/ledger\\/(?:${OTHER_RE}))$`);
//   A glob inside a ledger folder is named `<folder>/*` (it may cover any of the files) / 台帳の folder の中の glob は `<folder>/*` と呼ぶ（どの file にも当たりうる）
const isOther = (file: string) => OTHER_FILES.includes(file) || SYSTEM_OTHER.test(file) || file.endsWith("/*");

/** The gate's own files: the core, the entry and the hook ／ 門そのものの file（芯・入口・口） */
export const GATE_FILES = [
  "packages/core/src/promise-gate.ts",
  "packages/core/bin/promise-gate.ts",
  "plugins/vicara/hooks/promise-guard.mts",
  //   It hands the entry the standing allow's lines from before the tail; a rewrite could forge one (2026-11-22) /
  //   入口に末尾より前の期限つきの許しの行を渡す。書き換えれば許しを偽れる（2026-11-22）
  "packages/core/src/standing-scan.ts",
  //   ledger-watch's copy (review) / 見張りの門の写し（査読）
  "plugins/vicara/hooks/lib/standing-scan.mts",
] as const;

export const GUARDED_FILES: readonly string[] = [...LEDGER_FILES, ...GATE_FILES];

/** The word that lets one turn weaken promises ／ そのターンだけ約束を弱めるのを通す語 */
export const ALLOW_WORD = "allow PROMISE";

//   **A standing allow with an end date** (2026-11-22, owner: "for these gates, allow PROMISE and go on by yourself"). The user writes
//   `allow PROMISE until YYYY-MM-DD` in their own message; it holds in this session until the end of that day, at most STANDING_MAX_DAYS
//   calendar days after the day of the message. Only lines whose origin is human and that the user typed (promptSource typed or queued;
//   not an accepted suggestion) count: a Stop hook's reply,
//   a message from another session (the old shape without an origin too), a notice, a summary or a tool result never does (reviews,
//   2026-11-22). Read after NFKC (full-width spaces and digits); `-`, `/` or `.` between the parts; one- or two-digit month and day; a date
//   that does not exist is not read. Only the last 4 MB of the transcript are read, so a long session may need it said again /
//   **期限つきの許し**（2026-11-22、オーナーさん「これらの門については allow PROMISE して勝手に進めて」）。利用者が自分の発言に
//   `allow PROMISE until YYYY-MM-DD` と書くと、この会話の中でその日の終わりまで許す。期限は発言の日から最長 STANDING_MAX_DAYS 日（暦の日）。
//   数えるのは origin が人で、利用者が打った行だけ（promptSource が typed か queued。受け入れた候補は数えない）。Stop フックの返事・ほかのセッションの便（origin の無い古い形も）・知らせ・要約・
//   道具の結果は数えない（査読、2026-11-22）。NFKC で読む（全角の空白と数字）。区切りは `-`・`/`・`.`、月日は 1 桁も可、無い日付は読まない。
//   会話の記録は後ろ 4 MB だけ読むので、長い会話ではもう一度書いてもらうことがある
export const STANDING_RE = /allow\s+PROMISE\s+until\s+(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/gu;
export const STANDING_MAX_DAYS = 14;

/** The text blocks of a message's content / 発言の中身の文の部分 */
function contentText(c: unknown): string {
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  return c.filter((x) => x && typeof x === "object" && (x as { type?: string }).type === "text")
    .map((x) => String((x as { text?: unknown }).text ?? "")).join("\n");
}

/** The user's own words in every line of the transcript, with their times (ms): lines whose origin is human only /
 *  会話の記録の全行のうち、利用者自身の言葉と時刻（ms）。origin が人の行だけ */
export function userWords(lines: string[]): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = [];
  for (const line of lines) {
    let d: Record<string, unknown>;
    try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== "object" || d.isSidechain) continue;
    const at = Date.parse(String(d.timestamp ?? ""));
    if (!Number.isFinite(at)) continue;
    const att = d.attachment as { type?: unknown; prompt?: unknown; origin?: { kind?: unknown } } | undefined;
    if (d.type === "attachment" && att && att.type === "queued_command" && att.origin?.kind === "human") {
      out.push({ text: contentText(att.prompt), at });
      continue;
    }
    if (d.type !== "user" || d.toolUseResult !== undefined || d.isCompactSummary || d.isMeta) continue;
    const origin = d.origin as { kind?: unknown } | undefined;
    if (!origin || typeof origin !== "object" || origin.kind !== "human") continue;
    //   Only what the user typed: a suggestion they accepted with one key (`suggestion_accepted`) is text the AI wrote (re-review, 2026-11-22) /
    //   利用者が打った行だけ。キー 1 つで受け入れた候補（`suggestion_accepted`）の文は AI が書いたもの（再査読、2026-11-22）
    if (d.promptSource !== "typed" && d.promptSource !== "queued") continue;
    const c = (d.message as { content?: unknown } | undefined)?.content;
    if (Array.isArray(c) && c.some((x) => x && typeof x === "object" && (x as { type?: string }).type === "tool_result")) continue;
    out.push({ text: contentText(c), at });
  }
  return out;
}

const dayNo = (y: number, m: number, d: number): number => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);

/** The last day (YYYY-MM-DD) of the standing allow in force now, or null / 今効いている期限つきの許しの最後の日。無ければ null */
export function standingUntil(lines: string[], now: number): string | null {
  let best: string | null = null, bestEnd = -Infinity;
  for (const { text, at } of userWords(lines)) {
    if (at > now) continue;
    const said = new Date(at);
    for (const m of text.normalize("NFKC").matchAll(STANDING_RE)) {
      const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
      const day = new Date(y, mo - 1, da);
      if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== da) continue;
      const span = dayNo(y, mo, da) - dayNo(said.getFullYear(), said.getMonth() + 1, said.getDate());
      const end = new Date(y, mo - 1, da, 23, 59, 59, 999).getTime();
      if (span < 0 || span > STANDING_MAX_DAYS || now > end || end <= bestEnd) continue;
      best = `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
      bestEnd = end;
    }
  }
  return best;
}

/** Whether a standing allow is in force now / 期限つきの許しが今効いているか */
export function standingAllowed(lines: string[], now: number): boolean {
  return standingUntil(lines, now) !== null;
}

const BASENAMES = GUARDED_FILES.map((p) => p.split("/").pop() as string);
const NAME_RE = BASENAMES.map((b) => b.replace(/[.]/g, "\\.")).join("|");

/** Write forms of a shell command (a copy of the anchor gate's list; see the limits above) ／ シェルの命令の書く形（錨の門の一覧の写し。上の限界） */
const WRITE_FORMS = [
  /\b(tee|sponge|truncate|install|rsync|unlink|shred)\b/, /\bsed\b.*\s(-[a-zA-Z]*i|--in-place)\b/, /\bperl\b.*\s-[a-zA-Z]*i/,
  /\b(mv|cp|rm|ln)\s/, /\bdd\b.*\bof=/, /\s--write\b/, /\s-delete\b/,
  /\bgit\s+(checkout|restore|rm|mv|reset|stash|apply|am|cherry-pick|revert)\b/,
  /\b(writeFile|writeFileSync|appendFile|appendFileSync|copyFile|copyFileSync|cpSync|rename|renameSync|unlink|unlinkSync|rmSync|truncateSync)\s*\(/,
  /\bopen\([^)]*['"][wax]b?\+?['"]/, /\.(write_text|write_bytes|write|unlink|rename|replace|touch)\(/, /\bjson\.dump\(/,
  /\b(shutil\.(copy\w*|move|rmtree)|os\.(remove|unlink|rename|replace))\(/,
  //   Only here, not in the anchor gate's list (2026-12-16): `mv` `cp` `rm` `ln` at the end of the command (`ls <ledger> | xargs rm`, the names
  //   coming from the pipe) / ここだけに足し、錨の門の一覧には足していない（2026-12-16）: 命令の末尾の `mv` `cp` `rm` `ln`（`ls <台帳> | xargs rm`。名前はパイプから来る）
  /\b(mv|cp|rm|ln)$/,
];
const REDIRECT_TO_GUARDED = new RegExp(`>{1,2}\\s*["']?[^\\s;&|"']*(${NAME_RE})`);
const REDIRECT_TO_VAR = /(^|[^0-9&>-])>{1,2}\s*["']?\$/;
//   The ledger's folder named on its own (`mv .ratchet-ledger /tmp/x`, `rm -r .maynae-ledger/`, `.ratchet-ledger/*`): moving the folder moves the ledger
//   without naming it (the readers then take the other name first; review of the 2026-10-26 rename, medium 1)
//   台帳の folder だけの名指し: folder を動かすと、台帳の名前を出さずに台帳が動く（読む側はもう一方の名前を先に読む。2026-10-26 の改名の査読の中 1）
//   Case-blind (APFS is), and braces, backquotes, `/.` and `//` around it (re-review, medium B). Limit: a glob over the name (`.ratchet-led*`) is not seen.
//   Seen over the whole command, like the write forms (the name may sit in a variable or a loop): a read beside an unrelated write is stopped (fails closed)
//   大文字小文字を区別しない（APFS が区別しない）・前後の `{` `,` `` ` `` `/.` `//` も拾う（再読の中 B）。限界: 名前に掛かる glob（`.ratchet-led*`）は見ない。
//   書く形と同じく命令全体で見る（名前は変数・for にありうる）: 読むだけの命令が同じ行の無関係な書き込みと一緒に止まる（閉じる側）
//   `.vicara` alone is named too: moving it moves `.vicara/ledger` with it (2026-12-10) / `.vicara` だけの名指しも拾う: 動かすと中の台帳も動く
const LEDGER_DIR_NAMED = /(^|[\s"'=/{,`(\\])\.(ratchet-ledger|maynae-ledger|vicara(?:\/+ledger)?)(\/+\.?\/*\*?)?(?=$|[\s"';&|)}{,`\\])/i;
//   The whole folder moves the other files too, which ledger-watch does not keep, so it is judged as a glob over the folder (2026-12-10) /
//   folder ごとだと残りの file も動き、見張りの門はそれを控えないので、folder の中の glob として判じる（2026-12-10）
const DIR_GLOB: Record<string, string> = { "ratchet-ledger": ".ratchet-ledger/*", "maynae-ledger": ".maynae-ledger/*" };

function norm(p: string): string { return posix.normalize(p.replace(/\\/g, "/")).toLowerCase(); }

/** The guarded file a Write / Edit / NotebookEdit path names, or null ／ Write・Edit・NotebookEdit の道が当たる守る file。無ければ null */
export function guardedPath(path: string): string | null {
  const p = norm(path);
  return [...GUARDED_FILES, ...OTHER_FILES].find((a) => p === a.toLowerCase() || p.endsWith("/" + a.toLowerCase()))
    ?? SYSTEM_LEDGER.exec(p)?.[1] ?? SYSTEM_OTHER.exec(p)?.[1] ?? null;
}

//   A path inside a ledger folder in a command: the folder and what follows it / 命令の中の台帳の folder の中の道: folder とその後ろ
const LEDGER_INSIDE = /(?:^|[\s"'=/{,`(\\])\.(vicara\/+ledger|ratchet-ledger|maynae-ledger)\/+([^\s"';&|)}{,`\\<>]+)/gi;
const SYSTEM_OTHER_IN = new RegExp(`(?:^|[\\s"'=/{,\`(\\\\])((?:systems|targets)\\/[^/\\s"';&|]+\\/ledger\\/(?:${OTHER_RE}))(?=$|[\\s"';&|)}{,\`\\\\<>])`, "i");

/** The other ledger file (or `<folder>/*` for a glob) a Bash command writes, or null ／ Bash の命令が書く台帳の残りの file（glob なら `<folder>/*`）。無ければ null */
function otherIn(text: string): string | null {
  for (const m of text.matchAll(LEDGER_INSIDE)) {
    const dir = "." + m[1].toLowerCase().replace(/\/+/g, "/");
    const rest = m[2].replace(/^(\.\/+)+/, "").toLowerCase();
    if (/[*?[]/.test(rest)) return `${dir}/*`;
    if ((OTHER_NAMES as readonly string[]).includes(rest)) return `${dir}/${rest}`;
  }
  return SYSTEM_OTHER_IN.exec(text)?.[1] ?? null;
}
function bashWritesOther(cmd: string): string | null {
  //   With a write form anywhere, any mention counts (the same whole-command view as below); without one, only a redirect's target /
  //   書く形がどこかに在れば名指しは全部数える（下と同じく命令全体で見る）。無ければリダイレクトの行き先だけ
  if (WRITE_FORMS.some((re) => re.test(cmd))) return otherIn(cmd);
  for (const m of cmd.matchAll(/>{1,2}\s*["']?([^\s;&|"'<>]+)/g)) {
    const hit = otherIn(" " + m[1]);
    if (hit) return hit;
  }
  return null;
}

//   **A step that only reads is taken out before the whole-command view** (2026-12-16, the owner: "fix it now"): `git clone … && git checkout -b x
//   origin/main && ls .vicara/ledger/` was stopped as a ledger rewrite, the write form in one step and the name in another. A step counts as a read
//   when every part of its pipe starts with a reading command and it has no redirect, `$(`, backquote or process substitution. A name in any other
//   step (a `for`, a `cd`, a variable, `| xargs`) still meets the write forms over the whole command.
//   **読むだけの段は、命令全体で見る前に外す**（2026-12-16、オーナー「今直して」）: `git clone … && git checkout -b x origin/main && ls .vicara/ledger/`
//   が台帳の書き換えとして止まった（書く形は 1 つの段に、名前は別の段に）。パイプのどの部分も読む命令で始まり、リダイレクト・`$(`・逆引用符・
//   プロセス置換の無い段を読むだけとする。ほかの段（`for`・`cd`・変数・`| xargs`）の名前は、これまでどおり命令全体の書く形と合わせて見る。
const READ_ONLY_PART = /^(?:command\s+)?(?:ls|cat|head|tail|wc|grep|egrep|fgrep|rg|jq|diff|cmp|stat|file|du|cut|git\s+(?:log|show|diff|status|ls-files|blame|cat-file))(?:\s|$)/;
//   **`sed -n <lines>p` is read as `cat`** (2026-12-31, the owner): printing some lines of the ledger is a read as well, and `sed … -i` used to be found
//   across the steps (`sed -n 5p <ledger>; grep -i x y`). Only in a command whose every character is certain to split the way the shell does: whole
//   quotes, no expansion, no redirect, no group, one line, and no other use of the word `sed`.
//   **`sed -n <行>p` は `cat` と読む**（2026-12-31、オーナー）: 台帳の何行かを見るのも読むだけで、`sed … -i` の形が段をまたいで見つかって止まっていた
//   （`sed -n 5p <台帳>; grep -i x y`）。読み替えるのは、殻と同じに段を分けられると言い切れる命令だけ: 引用が閉じ、展開・リダイレクト・括弧が無く、
//   1 行で、`sed` という語のほかの使い方が無い物
const CERTAIN = /^(?:'[^'\n]*'|"(?:[^"\\`$\n]|\\[^\n])*"|[^'"\\`$\n<>(){}#])*$/;
const PATHS = String.raw`(?:\s+(?!-)[\w./~@%+,:-]+)`;
const SED_LINES = new RegExp(String.raw`^\s*sed\s+-n\s+(['"]?)\d+(?:,\d+)?p\1(${PATHS}*)\s*$`);
function sedAsCat(cmd: string): string {
  if (!CERTAIN.test(cmd.trim())) return cmd;
  if (/\bsed\b(?!\s+-n\s+['"]?\d)/.test(cmd)) return cmd;
  const parts = cmd.trim().match(/(?:'[^']*'|"(?:[^"\\]|\\.)*"|\\.|[^'"\\;&|])+|[;&|]+/g) ?? [];
  return parts.map((part) => part.replace(SED_LINES, " cat$2 ")).join("");
}
//   **A command that only takes the ledger out into a temporary file** (2026-12-31, the owner): one `cat` with one redirect to a path under `/tmp`, written
//   out or after one letter set to it at the start, then at most commands that look at a file. The whole command must have this form.
//   **台帳を一時の file に出すだけの命令**（2026-12-31、オーナー）: `cat` が 1 つで、リダイレクトの先が `/tmp` の下の道（そのまま書くか、頭で 1 字の名に決めた
//   物）で、後ろは file を見る命令だけ。命令の全体がこの形の物に限る
const TEMP = String.raw`/(?:private/)?tmp/[\w.@%+,:/-]+`;
const TAKE_OUT = new RegExp(String.raw`^\s*(?:([A-Z])=(${TEMP})\s*(?:;|&&)\s*)?cat${PATHS}+\s*>\s*(?:(${TEMP})|\$([A-Z])(/[\w.@%+,:/-]+))`
  + String.raw`(?:\s*(?:;|&&)\s*(?:wc|ls|head|tail)(?:\s+[\w./~@%+,:$-]+)*)*\s*$`);
/** Whether a path is a plain copy in a temporary folder: links followed, it stays there, no other name shares it, and no git repository holds it (a
 *  ledger changed in a clone there could be pushed by a later command that no gate looks at)
 *  道が一時の置き場のただの写しか: リンクをたどってもそこに在り、ほかの名と中身を分け合わず、git の repo の中に無い（そこの clone で変えた台帳は、
 *  どの門も見ない後の命令で push できる） */
export function plainCopy(path: string): boolean {
  let at = path;
  while (!existsSync(at)) { if (lstatSync(at, { throwIfNoEntry: false })) return false; at = dirname(at); }
  if (at === path && statSync(at).nlink !== 1) return false;
  try { at = realpathSync(at); } catch { return false; }
  if (!/^\/(?:private\/)?tmp\//.test(`${at}/`)) return false;
  for (; at !== dirname(at); at = dirname(at)) if (existsSync(join(at, ".git"))) return false;
  return true;
}
type IsCopy = (path: string) => boolean;
function takesOut(cmd: string, isCopy: IsCopy): boolean {
  const m = TAKE_OUT.exec(cmd);
  if (!m) return false;
  if (m[4] !== undefined && m[4] !== m[1]) return false;
  const to = m[3] ?? m[2] + m[5];
  if (to.split("/").includes("..")) return false;
  return isCopy(to);
}
export function withoutReadSteps(cmd0: string, isCopy: IsCopy = plainCopy): string {
  //   Both new forms are for a command on one line only: a next line is another command, and `\s` reads it as more words (review d8d43a26) /
  //   新しい 2 つの形は、1 行の命令だけ: 次の行は別の命令なのに、`\s` は語の続きと読む（査読 d8d43a26）
  const oneLine = !/[\n\r]/.test(cmd0.trim());
  if (oneLine && takesOut(cmd0, isCopy)) return "";
  const cmd = oneLine ? sedAsCat(cmd0) : cmd0;
  return cmd.split(/;|&&|\|\||\n/).filter((step) => {
    const s = step.trim();
    //   A lone `&` (a background step) keeps the step: what follows it is another command. So do options that write or run something
    //   (`rg --pre`, `git … --output`, `--ext-diff`, `--textconv`) /
    //   単独の `&`（裏で走らせる）が在る段は外さない（後ろは別の命令）。書く・別の命令を走らせる選択肢（`rg --pre`・`git … --output`・
    //   `--ext-diff`・`--textconv`）の在る段も外さない
    if (s === "" || /[<>`&]|\$\(/.test(s)) return true;
    if (/(?:^|\s)--(?:pre|output|ext-diff|textconv)(?:[=\s]|$)/.test(s)) return true;
    return !s.split("|").every((part) => READ_ONLY_PART.test(part.trim()));
  }).join(" ; ");
}

/** The guarded file a Bash command writes, or null ／ Bash の命令が書く守る file。無ければ null */
export function bashWrites(cmd0: string, isCopy: IsCopy = plainCopy): string | null {
  const cmd = withoutReadSteps(cmd0, isCopy);
  const other = bashWritesOther(cmd);
  if (other) return other;
  const dir = LEDGER_DIR_NAMED.exec(cmd);
  if (dir && WRITE_FORMS.some((re) => re.test(cmd))) return DIR_GLOB[dir[2].toLowerCase()] ?? `${LEDGER_DIRS[0]}/*`;
  const named = BASENAMES.find((b) => cmd.includes(b));
  if (!named) return null;
  const hit = GUARDED_FILES[BASENAMES.indexOf(named)];
  if (WRITE_FORMS.some((re) => re.test(cmd))) return hit;
  for (const seg of cmd.split(/;|&&|\|\||\||\n/)) {
    const m = REDIRECT_TO_GUARDED.exec(seg);
    if (m) return GUARDED_FILES[BASENAMES.indexOf(m[1])];
    if (REDIRECT_TO_VAR.test(seg)) return hit;
  }
  return null;
}

type Rec = Record<string, unknown>;
/** The fields that hold a promise's text: the old name and the two languages ／ 約束の本文を持つ欄: 古い名と 2 つの言葉 */
export const TEXT_KEYS = ["text", "ja", "en"] as const;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** The promises a change weakens: `weakened` (removed, held, retired, lighter kind), plus, for a promise past candidate, any move of its state other
 *  than to active (back to candidate or to rejected too: back to candidate would let its text be rewritten next without a word), a rewritten text,
 *  a changed or removed `check`, and a lowered `_schema` (ratchetreview review of G2-2)
 *  変わり方が弱める約束: `weakened`（消す・保留・引退・種類を軽く）に、候補でない約束の状態を現役以外へ移すこと（候補へ戻す・不採用も。候補へ戻すと
 *  次の手で文を一言なしに書き換えられる）、文の書き換え、`check` の差し替えと外し、`_schema` を下げることを足す（G2-2 の ratchetreview の査読） */
export function weakening(before: Rec, after: Rec): string[] {
  const out = new Set(weakened(before, after));
  for (const id of Object.keys(before)) {
    const b = before[id], a = after[id];
    if (id.startsWith("_") || !isRec(b) || !isRec(a)) continue;
    //   The text in its two forms (the ledger standard of 2026-12-16): `text` (the old name), `ja` and `en`. Rewriting or removing any of them that
    //   was there weakens; adding one that was not there (en added beside the Japanese) passes. Moving `text` to `ja` is a removal of `text`, so it
    //   needs the word ／ 本文の 2 形（2026-12-16 の台帳の標準）: `text`（古い名）・`ja`・`en`。在った物の書き換えと外しは弱める。無かった物を足す
    //   （日本語の隣に en を足す）のは通す。`text` を `ja` へ移すのは `text` を外すことなので一言が要る
    if (b.state !== "candidate" && TEXT_KEYS.some((k) => typeof b[k] === "string" && a[k] !== b[k])) out.add(id);
    //   A ja added beside a text must say the same as the text: the card reads ja first, so a different ja would swap the shown text (review
    //   e0606c4c F2) ／ text の隣に足す ja は text と同じ中身に限る。カードは ja を先に読むので、違う ja は出る文をすり替える（査読 e0606c4c の F2）
    //   The old text is `text`, else AMATE's `name` (review 2nd round F4); a ja that was null counts as absent, the same as the card rules
    //   (F5) ／ 元の本文は text、無ければ AMATE の name（2 巡目 F4）。null の ja は無いと同じ（カードの決まりと同じ、F5）
    const was = typeof b.text === "string" ? b.text : typeof b.name === "string" ? b.name : undefined;
    if (b.state !== "candidate" && was !== undefined && b.ja == null && a.ja != null && a.ja !== was) out.add(id);
    //   AMATE's cards hold the text in `name`; only a card with neither text nor ja reads it there, so adding en first does not free `name`
    //   (review e0606c4c F1) ／ AMATE の札の文は name。text も ja も無い札だけ name を本文と読む。先に en を足しても name は外れない（F1）
    if (b.state !== "candidate" && typeof b.name === "string" && typeof b.text !== "string" && typeof b.ja !== "string" && a.name !== b.name) out.add(id);
    if (b.state !== "candidate" && a.state !== b.state && a.state !== "active") out.add(id);
    if (b.state !== "candidate" && typeof b.check === "string" && a.check !== b.check) out.add(id);
    //   A new intended overlap takes a pair out of the named overlaps: accepting a found defect, like a retirement (G2-3 review). Removing one
    //   only brings the naming back, so it passes ／ 意図した重なりの宣言を足すと、組が重なりの名指しから外れる。見つかった欠陥を受け入れる判断で、
    //   引退と同じく人が要る（G2-3 の査読）。外すのは名指しが戻る向きなので通す
    const withs = (c: Rec) => new Set(Array.isArray(c.overlaps) ? c.overlaps.map((o) => (isRec(o) ? String(o.with) : "")) : []);
    if (b.state !== "candidate" && [...withs(a)].some((w) => !withs(b).has(w))) out.add(id);
    //   A removed conflict declaration takes a pair out of the named conflicts: the other direction of the same rule (G2-6 review). Adding one
    //   names more, so it passes ／ 両立しない宣言を外すと、組が名指しから消える。上と同じ決まりの逆向き（G2-6 の査読）。足すのは名指しが増えるので通す
    const conf = (c: Rec) => new Set(Array.isArray(c.conflicts) ? c.conflicts.map((o) => (isRec(o) ? String(o.with) : "")) : []);
    if (b.state !== "candidate" && [...conf(b)].some((w) => !conf(a).has(w))) out.add(id);
  }
  if (before._schema === 2 && after._schema !== 2) out.add("_schema");
  return [...out];
}

/** Canonical JSON (keys sorted) / 鍵を並べた JSON */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (isRec(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** What of `before` is not in `after`, as paths (`$.TST-1.name`, `$[3]`): a key gone, a value changed, or an array element no longer among the
 *  elements after (order is free, so adding and reordering pass) ／ `before` のうち `after` に無いものを道で返す。鍵が消えた・値が変わった・
 *  配列の要素が後の要素の中に無い（順は問わないので、足すのと並べ替えは通す） */
export function lost(before: unknown, after: unknown, at = "$"): string[] {
  if (Array.isArray(before) && Array.isArray(after)) {
    const have = new Set(after.map(canon));
    return before.flatMap((e, i) => (have.has(canon(e)) ? [] : [`${at}[${i}]`]));
  }
  if (isRec(before) && isRec(after)) {
    return Object.keys(before).flatMap((k) => (k in after ? lost(before[k], after[k], `${at}.${k}`) : [`${at}.${k}`]));
  }
  return canon(before) === canon(after) ? [] : [at];
}

export type Rule = "not_promise" | "promise_add" | "allow_promise" | "promise_weaken" | "promise_unknown" | "gate_edit"
  | "ledger_add" | "ledger_shrink" | "ledger_unknown" | "upstream_removed" | "branch_only";
export interface Verdict { decision: "pass" | "deny" | "skip"; rule: Rule; file?: string; promises?: string[]; lost?: string[]; standing?: string; upstream?: string[] }

/** Runs git in a folder: stdout, or null when git fails (an rc in `ok` also counts as success). `outside` runs it outside any repo with an
 *  empty config but the credential lines, so no repo or user setting (insteadOf, sshCommand, proxy) can redirect it. `input` goes to stdin;
 *  `binary` returns the bytes as latin1 (one char per byte) ／ folder で git を走らせる。落ちたら null（`ok` の rc も成功と読む）。`outside` は
 *  repo の外で、資格の行だけの空の設定で走らせる（repo や利用者の設定で行き先を変えさせない）。`input` は標準入力へ。`binary` は byte を latin1 で返す */
export interface GitOpt { ok?: number[]; outside?: boolean; input?: string; binary?: boolean }
export type Git = (root: string, args: string[], opt?: GitOpt) => string | null;

//   **A promise narrowed because the upstream removed its tests passes without the word** (case A, the owner's decision, 2026-12-15).
//   When an upstream import deletes tests, the promise those tests held has to lose the same clauses; a person already decided to take the
//   upstream in. The promise names the commit and the tests in `upstream_removed: { commit, tests }`, and the gate checks with git that
//   (1) the commit exists and is in main (or master) as a GitHub remote says now, (2) every named test was bound to this promise in the
//   ledger at HEAD, and (3) that test's file held the name at the commit's first parent and does not at the commit, and no file in the work
//   tree holds the name any more. (1) and (3) read only objects the gate hashed itself. The record must be new in this change. Only the text (text, name, ja), operations, settings and a move to retired may change; anything else (a lighter kind,
//   check, overlaps, conflicts, a removed promise) still needs the word. **What the new text says is not compared** (the gate cannot read
//   meaning): the pass is recorded with the commit and the tests (a reader of those rows for the patrol is still to be made, TODO). On the Bash
//   path (ledger-watch) the core's root is the state folder, so git fails and the call is judged as before /
//   **上流が試験を消したために狭めた約束は、語なしで通す**（案 A、オーナーの決め、2026-12-15）。上流の取り込みで試験が消えると、その試験が
//   支えていた約束も同じ条を外すしかない。上流を取り込む判断は人が済ませている。約束に `upstream_removed: { commit, tests }` で commit と試験を
//   書き、門が git で確かめる: (1) commit が在り、GitHub の遠くが今言う main（か master）に入っている (2) 名指しの試験はどれも HEAD の台帳で
//   この約束に結ばれていた (3) その試験の file は commit の最初の親では名前を持ち、commit では持たず、作業木のどの file にももう無い。(1) と (3) は
//   門が自分で hash を取った object だけを読む。記録はこの変更で新しく書いた物に限る。変えてよいのは文
//   （text・name・ja）・operations・settings・引退への移しだけ。ほか（種類を軽く・check・重なり・両立しない宣言・約束を消す）は今どおり語が要る。
//   **新しい文が何と言っているかは比べない**（門は意味を読めない）。通した行は commit と試験つきで記録する（見回りで読む器は TODO）。
//   Bash の道（ledger-watch）では芯の root が状態の folder なので git が落ち、今どおりに判じる
export const UPSTREAM_FIELD = "upstream_removed";
const LOOSE = new Set(["text", "name", "ja", "operations", "settings", "state", "retirement", UPSTREAM_FIELD]);
const SHA = /^[0-9a-f]{7,40}$/;

/** Whether the upstream commit named on promise `id` explains its weakening; the row to record, or null ／
 *  約束 `id` に書いた上流の commit が弱めを説明するか。記録する行、または null */
export function upstreamRemoved(id: string, before: Rec, after: Rec, root: string, ledgerDir: string, read: (path: string) => string | null, git: Git): string | null {
  const b = before[id], a = after[id];
  if (id.startsWith("_") || !isRec(b) || !isRec(a)) return null;
  const u = a[UPSTREAM_FIELD];
  if (!isRec(u) || typeof u.commit !== "string" || !SHA.test(u.commit)) return null;
  const tests = Array.isArray(u.tests) ? u.tests.filter((t): t is string => typeof t === "string") : [];
  if (tests.length === 0 || tests.length !== (u.tests as unknown[]).length) return null;
  if (a.state !== b.state && a.state !== "retired") return null;
  const rest = (c: Rec) => canon(Object.fromEntries(Object.entries(c).filter(([k]) => !LOOSE.has(k))));
  if (rest(a) !== rest(b)) return null;
  const top = root || ".";
  const g = (args: string[], opt?: GitOpt) => git(top, args, opt);
  //   **Nothing local is trusted about history: every object the check rests on is hashed again here.** The agent can write replace refs,
  //   info/grafts, the commit-graph, a forged loose object at a real sha, or alternates, and git reads them without hashing (reviews C1, D1:
  //   each passed in turn). So the commits from the remote's tip down to the named commit, and the trees and blobs of the test's file, are
  //   read with cat-file and hashed by the gate; an object whose bytes do not hash to its name counts as missing /
  //   **履歴について手元は何も信じない: 確かめの拠り所の object はすべてここで hash を計算し直す**。体は replace の参照・info/grafts・
  //   commit-graph・本物の sha の置き場の偽の loose object・alternates を書け、git はそれらを hash を確かめずに読む（査読 C1・D1 で順に通った）。
  //   そこで遠くの tip から名指しの commit までの commit と、試験の file の tree・blob を cat-file で読み、門が hash を取る。中身の hash が名前に
  //   合わない object は無いものと読む
  const seen = new Map<string, { type: string; body: Buffer } | null>();
  const fetch = (shas: string[]): void => {
    const want = [...new Set(shas)].filter((x) => !seen.has(x));
    if (want.length === 0) return;
    for (const x of want) seen.set(x, null);
    const out = g(["cat-file", "--batch"], { input: want.join("\n") + "\n", binary: true });
    if (out === null) return;
    const buf = Buffer.from(out, "latin1");
    let at = 0;
    while (at < buf.length) {
      const nl = buf.indexOf(10, at);
      if (nl < 0) break;
      const [name, type, size] = buf.subarray(at, nl).toString("latin1").split(" ");
      at = nl + 1;
      if (type === "missing" || size === undefined) continue;
      const n = Number(size), body = buf.subarray(at, at + n);
      at += n + 1;
      const algo = name.length === 64 ? "sha256" : "sha1";
      const sum = createHash(algo).update(Buffer.concat([Buffer.from(`${type} ${n}\0`, "latin1"), body])).digest("hex");
      if (sum === name && body.length === n) seen.set(name, { type, body });
    }
  };
  const obj = (x: string, type: string) => { fetch([x]); const o = seen.get(x); return o && o.type === type ? o.body : null; };
  const head = (body: Buffer) => body.toString("utf8").split("\n\n")[0].split("\n");
  const parents = (x: string) => { const c = obj(x, "commit"); return c === null ? null : head(c).filter((l) => l.startsWith("parent ")).map((l) => l.slice(7)); };
  const blobAt = (c: string, file: string): string | null | undefined => {   // text, null = no such file, undefined = cannot tell / 文・null は file が無い・undefined は分からない
    const cb = obj(c, "commit");
    let tree: string | undefined = cb === null ? undefined : head(cb).find((l) => l.startsWith("tree "))?.slice(5);
    if (tree === undefined) return undefined;
    const segs = file.split("/");
    for (let i = 0; i < segs.length; i++) {
      const t = obj(tree, "tree");
      if (t === null) return undefined;
      const width: number = tree.length / 2;
      let at = 0, hit: { mode: string; sha: string } | null = null;
      while (at < t.length) {
        const sp = t.indexOf(32, at), z = t.indexOf(0, sp);
        if (sp < 0 || z < 0) return undefined;
        const mode = t.subarray(at, sp).toString("latin1"), name = t.subarray(sp + 1, z).toString("utf8");
        const sha: string = t.subarray(z + 1, z + 1 + width).toString("hex");
        at = z + 1 + width;
        if (name === segs[i]) hit = { mode, sha };
      }
      if (hit === null) return null;
      if (i === segs.length - 1) { const b = obj(hit.sha, "blob"); return b === null ? undefined : b.toString("utf8"); }
      if (hit.mode !== "40000") return null;
      tree = hit.sha;
    }
    return undefined;
  };
  const resolve = (c: unknown): string | null => {
    if (typeof c !== "string" || !SHA.test(c)) return null;
    const full = (g(["rev-parse", "--verify", "--quiet", `${c}^{commit}`]) ?? "").trim();
    return /^[0-9a-f]{40,64}$/u.test(full) ? full : null;
  };
  const commit = resolve(u.commit);
  if (commit === null) return null;
  //   The same record cannot be used again: a new narrowing needs a new record (review A3). Compared as the resolved commit and the set of
  //   tests, so a shorter sha or a test named twice is the same record (review B3) / 同じ記録の使い回しは通さない（査読 A3）。解いた commit と
  //   試験の集合で比べる。sha を縮めても試験を重ねても同じ記録（査読 B3）
  const old = b[UPSTREAM_FIELD];
  if (isRec(old) && Array.isArray(old.tests) && resolve(old.commit) === commit
    && canon([...new Set(old.tests.map(String))].sort()) === canon([...new Set(tests)].sort())) return null;
  //   **The commit came from upstream**: it is in the history of main (or master) **as a GitHub remote says now** (git ls-remote; local
  //   refs and MERGE_HEAD can be made by a tool, review A1: a commit the agent made itself passed). The URL is read after insteadOf
  //   (`ls-remote --get-url`) and must be https on github.com; ls-remote then runs on that URL outside the repo with an empty config, so a
  //   url.*.insteadOf, sshCommand or proxy set by the agent cannot point it at a local copy (review B1). Limit: a remote that points at a
  //   GitHub repo the agent controls is not told apart /
  //   **commit が上流から来た**: GitHub の遠くが**今言う** main（か master）の履歴に入っている（git ls-remote。手元の参照と MERGE_HEAD は
  //   道具が作れる。査読 A1: 体が自分で作った commit が通った）。URL は insteadOf の後（`ls-remote --get-url`）で読み、github.com の https に
  //   限る。ls-remote はその URL に repo の外・空の設定で走らせるので、体が足した url.*.insteadOf・sshCommand・proxy で手元の写しへ向けられない
  //   （査読 B1）。限り: 体が持つ GitHub の repo を指す遠くは見分けない
  const remotes = (git(top, ["remote"]) ?? "").split("\n").map((r) => r.trim()).filter(Boolean);
  let upTip = "";
  const upstream = remotes.some((rm) => {
    const url = (git(top, ["ls-remote", "--get-url", rm]) ?? "").trim();
    if (!/^https:\/\/github\.com\/[^\s]+$/u.test(url)) return false;
    const out = git(top, ["ls-remote", "--", url, "refs/heads/main", "refs/heads/master"], { outside: true }) ?? "";
    const tip = (/^([0-9a-f]{40,64})\trefs\/heads\/main$/mu.exec(out) ?? /^([0-9a-f]{40,64})\trefs\/heads\/master$/mu.exec(out))?.[1];
    if (!tip) return false;
    //   The path from the tip down to the commit, each commit hashed; the parents are read from the hashed bytes (review D1) /
    //   tip から commit までの道。commit はどれも hash を取り、親は hash を取った中身から読む（査読 D1）
    const path = (g(["rev-list", "--ancestry-path", `${commit}..${tip}`]) ?? "").split("\n").filter(Boolean);
    if (path.length > 20_000) return false;
    const inPath = new Set([...path, tip, commit]);
    fetch([...inPath]);
    const todo = [tip], done = new Set<string>();
    while (todo.length > 0) {
      const x = todo.pop() as string;
      if (x === commit) { upTip = tip; return obj(commit, "commit") !== null; }
      if (done.has(x)) continue;
      done.add(x);
      for (const p of parents(x) ?? []) if (inPath.has(p)) todo.push(p);
    }
    return false;
  });
  if (!upstream) return null;
  const headTests = parse(g(["show", `HEAD:${posix.join(ledgerDir, "tests.json")}`]));
  if (headTests === null) return null;
  for (const tid of tests) {
    const t = headTests[tid];
    if (!isRec(t) || typeof t.file !== "string" || typeof t.name !== "string" || t.name === "") return null;
    if (!Array.isArray(t.promises) || !t.promises.includes(id)) return null;
    //   The commit removed the test: its first parent's file holds the name and the commit's does not (both read from hashed objects) /
    //   commit が試験を消した: 最初の親の file は名前を持ち、commit の file は持たない（どちらも hash を取った object から読む）
    const parent = (parents(commit) ?? [])[0];
    if (parent === undefined) return null;
    const was = blobAt(parent, t.file), is = blobAt(commit, t.file);
    if (typeof was !== "string" || !was.includes(t.name) || is === undefined || (is !== null && is.includes(t.name))) return null;
    //   **And the upstream still lacks it now**: a later upstream commit may have put the test back (review E1) /
    //   **上流が今も持たない**: 上流の後の commit が試験を戻したかもしれない（査読 E1）
    const atTip = blobAt(upTip, t.file);
    if (atTip === undefined || (atTip !== null && atTip.includes(t.name))) return null;
    //   **Gone from the whole work tree**, not only from its file: a test moved to another file or a renamed file stays alive (review A2).
    //   git grep answers 1 with no output when nothing holds the name; any other failure (a bad setting, the time budget) is not "none"
    //   (review B2) / **作業木の全体から消えている**。file の中だけでなく: 別の file へ移した・file ごと改名した試験は生きている（査読 A2）。
    //   名前を持つ file が無ければ git grep は 1 で何も出さない。ほかの落ち方（設定の誤り・持ち時間）は「無い」と読まない（査読 B2）
    //   The ledger's own folder is left out: tests.json holds the name / 台帳の folder は外す: tests.json が名前を持つ
    const hits = git(top, ["grep", "-l", "-F", "--untracked", "-e", t.name, "--", ".", `:(exclude)${ledgerDir}`], { ok: [1] });
    if (hits === null || hits.trim() !== "") return null;
    const now = read(posix.join(top, t.file));
    if (now !== null && now.includes(t.name)) return null;
  }
  return `${id}@${commit}:${tests.join("+")}`;
}

/** The ledger after a Write or Edit, or null when it cannot be known ／ Write・Edit の後の台帳。分からなければ null */
function afterText(tool: string, input: Rec, before: string | null): string | null {
  if (tool === "Write") return typeof input.content === "string" ? input.content : null;
  if (tool === "Edit") {
    const o = input.old_string, n = input.new_string;
    if (before === null || typeof o !== "string" || typeof n !== "string" || o === "" || !before.includes(o)) return null;
    return input.replace_all === true ? before.split(o).join(n) : before.replace(o, () => n);
  }
  return null;
}

const parse = (t: string | null): Rec | null => { if (t === null) return null; try { const v = JSON.parse(t); return isRec(v) ? v : null; } catch { return null; } };
const NOT_JSON = Symbol("not JSON");
const parseAny = (t: string | null): unknown => { if (t === null) return NOT_JSON; try { return JSON.parse(t); } catch { return NOT_JSON; } };

//   **What this branch added is not yet a promise of main's** (the owner's decision, 2026-12-28): a promise or a ledger row that is in neither
//   the tip of origin/main nor the place the branch left it can be rewritten or removed without the word. Both are compared: after a squash
//   merge the branch point lacks what was merged, and a local origin/main left unfetched lacks what others merged. When git does not answer,
//   there is no origin/main, the remote's default branch is another one, the file is not there, or it is not JSON, the word is asked as before.
//   Limits: with both of them old (nothing fetched) a promise already merged is not seen, and refs made by hand are believed; the follow check on
//   GitHub and the review by someone else remain. On the Bash path (ledger-watch) the core's root is the state folder, so git fails and the
//   call is judged as before /
//   **この枝が足した物は、まだ main の約束ではない**（オーナーの決め、2026-12-28）: origin/main の先端にも、枝の分かれ目にも無い約束と台帳の行は、
//   語なしで書き直しても消してもよい。両方と比べる: squash で取り込んだ後の分かれ目には取り込んだ分が無く、fetch していない手元の origin/main には
//   ほかの人が取り込んだ分が無い。git が答えない・origin/main が無い・遠くの既定の枝が別・その file が無い・JSON でないときは、今どおり語を求める。
//   限界: 両方とも古い（fetch していない）と、取り込み済みの約束が見えない。手で作った参照は信じる。GitHub の追従の検査と本人以外の査読が残る。
//   Bash の道（ledger-watch）では芯の root が状態の folder なので git が落ち、今どおりに判じる
/** The file at the tip of origin/main and at each place the branch left it, parsed; null when any of them cannot be known ／
 *  origin/main の先端と、枝の分かれ目それぞれでの file の中身。1 つでも分からなければ null */
export function mainSides(root: string, file: string, git: Git): unknown[] | null {
  const top = root || ".";
  const first = git(top, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], { ok: [1] });
  if (first === null || !["", "refs/remotes/origin/main"].includes(first.trim())) return null;
  const tip = (git(top, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main^{commit}"]) ?? "").trim();
  if (tip === "") return null;
  const left = (git(top, ["merge-base", "--all", "HEAD", tip]) ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (left.length === 0) return null;
  const sides = [...new Set([tip, ...left])].map((c) => parseAny(git(top, ["show", `${c}:./${file}`])));
  return sides.includes(NOT_JSON) ? null : sides;
}

/** What tells a target whose key was made anew: the words it breaks, its reason, or its promise and test together in the same file (the key
 *  also changes when the target moves to another file). One of `replace`, promise or
 *  test alone is shared by many new targets (counted over 81 merges, 2026-12-28) ／ key が作り直された的を見分ける組: 壊す所の字、理由、または
 *  同じ file で約束と赤くなる試験の両方（key は別の file へ移しても替わる）。`replace`・約束・試験は 1 つだけなら新しい的の多くも同じ（取り込み 81 回分で数えた、2026-12-28） */
const TARGET_SIGNS = [["find"], ["why"], ["file", "promise", "expect_red"]] as const;

/** Whether everything `after` loses of `before` is absent from `side` (main's copy): a key or an element of main's stays, and a value at a
 *  place main also has does not change ／ `before` から `after` で無くなる物が、どれも `side`（main の側の中身）に無いか。main に在る鍵と要素は
 *  残り、main にも在る場所の値は変わらない */
export function onlyBranch(before: unknown, after: unknown, side: unknown): boolean {
  if (canon(before) === canon(after)) return true;
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(side)) {
    const kept = new Set(after.map(canon)), theirs = new Set(side.map(canon));
    //   A target is told by its `key`: main's target rewritten once with the word is still main's (one without a key cannot be told) /
    //   的は `key` で見分ける: 語で 1 度書き換えた main の的も main の物（`key` の無い的は見分けられない）
    const keys = new Set(side.flatMap((e) => (isRec(e) && typeof e.key === "string" ? [e.key] : [])));
    //   The key is made from the target's words, so the maker gives main's target a new key when its words are fixed. A target of main's missing
    //   here, with one of TARGET_SIGNS the same, is taken as this one's former self (2026-12-28 review) /
    //   key は的の字から作るので、main の的の字を直して作り直すと key も替わる。main の的がここに無く、TARGET_SIGNS の組が 1 つでも同じなら、
    //   その的の元の姿とみなす（2026-12-28 の査読）
    const here = new Set(before.flatMap((e) => (isRec(e) ? [canon(e), String(e.key)] : [])));
    const moved = side.filter((e): e is Rec => isRec(e) && !here.has(canon(e)) && !here.has(String(e.key)));
    const former = (e: Rec) => moved.some((m) => TARGET_SIGNS.some((fs) => fs.every((f) => m[f] !== undefined && canon(m[f]) === canon(e[f]))));
    return before.every((e) => kept.has(canon(e)) || (!theirs.has(canon(e)) && !(isRec(e) && (keys.has(String(e.key)) || former(e)))));
  }
  if (isRec(before) && isRec(after) && isRec(side)) {
    return Object.keys(before).every((k) => !Object.hasOwn(side, k) || (k in after && onlyBranch(before[k], after[k], side[k])));
  }
  return false;
}

/** The verdict for one of the ledger's other files (see OTHER_FILES) ／ 台帳の残りの file への判定（OTHER_FILES を見よ） */
function judgeOther(tool: string, input: Rec, file: string, read: (path: string) => string | null,
  allowed: () => boolean, by: () => { standing?: string }, git?: Git): Verdict {
  const unknown = (): Verdict => (allowed() ? { decision: "pass", rule: "allow_promise", file, ...by() } : { decision: "deny", rule: "ledger_unknown", file });
  if (tool !== "Write" && tool !== "Edit") return unknown();
  const full = posix.normalize(String(input.file_path ?? "").replace(/\\/g, "/"));
  const beforeText = read(full);
  //   Not there yet: compared with the same file under the other folder name of the pair, as for promises.json (the readers take `.vicara/ledger` first) /
  //   まだ無ければ、promises.json と同じく組のもう一方の置き場の同じ file と比べる（読む側は `.vicara/ledger` を先に読む）
  const pair = LEDGER_DIRS.slice(0, 2).map((d) => `${d}/${file.split("/").pop()}`);
  const base = full.slice(0, full.length - file.length);
  const siblingText = beforeText === null && pair.includes(file) ? read(posix.join(base || ".", pair.find((f) => f !== file) as string)) : null;
  const before = beforeText !== null ? parseAny(beforeText) : siblingText !== null ? parseAny(siblingText) : undefined;
  const after = parseAny(afterText(tool, input, beforeText));
  if (before === NOT_JSON || after === NOT_JSON) return unknown();
  const gone = before === undefined ? [] : lost(before, after);
  if (gone.length === 0) return { decision: "pass", rule: "ledger_add", file };
  const shown = gone.length > 5 ? [...gone.slice(0, 5), `…+${gone.length - 5}`] : gone;
  //   Only what this branch added goes (2026-12-28) / 無くなるのはこの枝が足した物だけ（2026-12-28）
  if (git && beforeText !== null && mainSides(base, file, git)?.every((side) => onlyBranch(before, after, side))) return { decision: "pass", rule: "branch_only", file, lost: shown };
  if (allowed()) return { decision: "pass", rule: "allow_promise", file, lost: shown, ...by() };
  return { decision: "deny", rule: "ledger_shrink", file, lost: shown };
}

/** The gate's verdict for one tool call. `read` gives a file's current text (null when absent)
 *  道具の呼び出し 1 回への門の判定。`read` は file の今の中身を返す（無ければ null） */
export function judge(tool: string, input: Rec, transcript: string[], read: (path: string) => string | null, git?: Git): Verdict {
  //   A pass by the standing allow carries its last day (`standing`): the mouth records it and tells the user (Fable's review, 2026-11-22) /
  //   期限つきの許しで通すときは、その最後の日（`standing`）を付ける。口が記録し、利用者に知らせる（Fable の査読、2026-11-22）
  let standing: string | null = null;
  const allowed = () => {
    if (lastUserText(transcript).includes(ALLOW_WORD)) return true;
    standing = standingUntil(transcript, Date.now());
    return standing !== null;
  };
  const by = (): { standing?: string } => (standing ? { standing } : {});
  let file: string | null = null;
  if (tool === "Write" || tool === "Edit" || tool === "NotebookEdit") file = guardedPath(String(input.file_path ?? input.notebook_path ?? ""));
  else if (tool === "Bash") file = bashWrites(String(input.command ?? ""));
  if (!file) return { decision: "skip", rule: "not_promise" };
  if (isOther(file)) return judgeOther(tool, input, file, read, allowed, by, git);
  if (!isLedger(file) || tool === "Bash" || tool === "NotebookEdit") {
    if (allowed()) return { decision: "pass", rule: "allow_promise", file, ...by() };
    return { decision: "deny", rule: isLedger(file) ? "promise_unknown" : "gate_edit", file };
  }
  //   The path is normalized first: cutting the name off `.maynae-ledger/./promises.json` read a wrong sibling and compared with empty (re-review, medium A)
  //   道を先に整える: `.maynae-ledger/./promises.json` から名前を切ると別の場所を読み、空と比べていた（再読の中 A）
  const path = posix.normalize(String(input.file_path ?? "").replace(/\\/g, "/"));
  const beforeText = read(path);
  //   A ledger that does not exist yet is compared with the ledger under the other folder name, when that one exists: the readers take the new name first,
  //   so an empty ledger written there would hide every promise (review of the 2026-10-26 rename, medium 1). With neither, it is an empty ledger (adding the first promises)
  //   まだ無い台帳は、もう一方の置き場の名前の台帳が在ればそれと比べる: 読む側は新しい名前を先に読むので、そこへ空の台帳を書くと約束が全部隠れる
  //   （2026-10-26 の改名の査読の中 1）。どちらも無ければ空の台帳（最初の約束を足す）
  //   Only the two folder names of one ledger have a sibling / 兄弟が在るのは同じ台帳の 2 つの置き場の名前だけ
  //   The repo's root is the path less the guarded name's length (`.vicara/ledger` is two folders deep, so going up two folders is not enough)
  //   repo の根は、道から守る名前の長さを切ったもの（`.vicara/ledger` は 2 段なので、2 段上がるだけでは足りない）
  const pair = (LEDGER_FILES as readonly string[]).slice(0, 2);
  const root = path.slice(0, path.length - file.length);
  const sibling = beforeText === null && pair.includes(file) ? read(posix.join(root || ".", pair.find((f) => f !== file) as string)) : null;
  const before = beforeText !== null ? parse(beforeText) : sibling !== null ? parse(sibling) : {};
  const after = parse(afterText(tool, input, beforeText));
  if (before === null || after === null) {
    if (allowed()) return { decision: "pass", rule: "allow_promise", file, ...by() };
    return { decision: "deny", rule: "promise_unknown", file };
  }
  const weak = weakening(before, after);
  if (weak.length === 0) return { decision: "pass", rule: "promise_add", file };
  //   Every weakened promise is one this branch added (2026-12-28) / 弱めた約束のどれもが、この枝が足した物（2026-12-28）
  if (git && beforeText !== null && mainSides(root, file, git)?.every((side) => isRec(side) && weak.every((id) => !Object.hasOwn(side, id)))) {
    return { decision: "pass", rule: "branch_only", file, promises: weak };
  }
  //   Case A: every weakened promise is explained by an upstream commit that removed its tests (2026-12-15) /
  //   案 A: 弱めた約束のどれもが、試験を消した上流の commit で説明できる（2026-12-15）
  if (git && file.endsWith("promises.json")) {
    const rows = weak.map((id) => upstreamRemoved(id, before, after, root, posix.dirname(file), read, git));
    if (rows.every((r): r is string => r !== null)) return { decision: "pass", rule: "upstream_removed", file, promises: weak, upstream: rows };
  }
  if (allowed()) return { decision: "pass", rule: "allow_promise", file, promises: weak, ...by() };
  return { decision: "deny", rule: "promise_weaken", file, promises: weak };
}
