// The promise gate's judgement (G2-2, 2026-10-09; adapter A like the anchor gate: a thin Python hook calls this core).
// 約束の門の判定（G2-2、2026-10-09。錨の門と同じ案 A: Python の薄い口がこの芯を呼ぶ）。
//
// Adding a promise is free; weakening one needs a human (the owner's decision, 10-08: kinds own / expert / dual, and the word `allow PROMISE`).
// A Write or Edit of the promise ledger is judged by its result: the ledger before (the file on disk) and after (the Write's content, or the Edit
// applied) are compared, and the call passes unless it weakens a promise: removes one, moves one to held or retired, lowers its kind, rewrites the
// text of a promise past candidate, or lowers `_schema` from 2. A weakening call passes only when the user's own message in this turn contains
// ALLOW_WORD (the same reading of the turn as the anchor gate: lastUserText). The gate's own files are guarded the same way.
// 約束を足すのは自由、弱めるには人が要る（オーナーの決め、10-08: 種類 own・expert・dual と、語 `allow PROMISE`）。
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

import { posix } from "node:path";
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
  //   AMATE's ledger (2026-11-22, the owner): all 30 stops on amate were in the repo holding it, which has no core; ledger-watch now compares it
  //   with the plugin's own core. Its cards hold the text in `name` (`requirement` names the parent REQ, re-parenting is daily work) /
  //   AMATE の台帳（2026-11-22、オーナー）: amate で止めた 30 件はすべてこの台帳を持つ repo の中で、そこに芯は無い。見張りの門が plugin の芯で
  //   比べる。札の文は `name` に在る（`requirement` は親の要件の番号で、付け替えは日々の作業。査読、2026-11-22）
  "deploy/layers/sonrisa/ratchet/promises.json",
] as const;
//   A system's ledger kept outside the system's repo, by its shape: an earlier, archived requirements tool's targets/<name>/ledger and req-tools' systems/<name>/ledger
//   (2026-12-07: they were not guarded; rust-idp writes them from clones under /private/tmp, so the path's tail is what is matched)
//   システムの repo の外に置いた台帳を形で見分ける: 以前の要件の道具（アーカイブ）の targets/<名>/ledger と req-tools の systems/<名>/ledger
//   （2026-12-07: 守られていなかった。rust-idp は /private/tmp の下の clone から書くので、道の末尾で当てる）
const SYSTEM_LEDGER = /(?:^|\/)((?:systems|targets)\/[^/]+\/ledger\/promises\.json)$/;
const isLedger = (file: string) => (LEDGER_FILES as readonly string[]).includes(file) || SYSTEM_LEDGER.test(file);

//   **The ledger's other files** (2026-12-10, the owner: "add the gate in that shape"; asked by rust-idp): the mutations, tests, runners, target and
//   unbound files beside promises.json. Removing or changing what is in them takes targets away as surely as retiring a promise, so a Write or
//   Edit passes only when everything before is still there after (adding passes); otherwise it needs the same word. A Bash write naming them,
//   or a glob inside a ledger folder, cannot be compared and ledger-watch does not keep them, so it is stopped before it runs unless allowed.
//   Limits: a generator run by node (ratchet-target.ts) writes them without naming them, and vicara's own source of the targets
//   (plugins/vicara/tests/mutations.json) is not guarded here; AMATE's folder (deploy/layers/…) moves to `.vicara/ledger` and is not listed
//   **台帳の残りの file**（2026-12-10、オーナー「その形で門を足してください」。rust-idp の頼み）: promises.json の隣の mutations・tests・runners・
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

//   **A standing allow with an end date** (2026-11-22, the owner: "for these gates, allow PROMISE and go on by yourself"). The user writes
//   `allow PROMISE until YYYY-MM-DD` in their own message; it holds in this session until the end of that day, at most STANDING_MAX_DAYS
//   calendar days after the day of the message. Only lines whose origin is human and that the user typed (promptSource typed or queued;
//   not an accepted suggestion) count: a Stop hook's reply,
//   a message from another session (the old shape without an origin too), a notice, a summary or a tool result never does (reviews,
//   2026-11-22). Read after NFKC (full-width spaces and digits); `-`, `/` or `.` between the parts; one- or two-digit month and day; a date
//   that does not exist is not read. Only the last 4 MB of the transcript are read, so a long session may need it said again /
//   **期限つきの許し**（2026-11-22、オーナー「これらの門については allow PROMISE して勝手に進めて」）。利用者が自分の発言に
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

/** The guarded file a Bash command writes, or null ／ Bash の命令が書く守る file。無ければ null */
export function bashWrites(cmd: string): string | null {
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
    if (b.state !== "candidate" && typeof b.text === "string" && a.text !== b.text) out.add(id);
    if (b.state !== "candidate" && typeof b.name === "string" && typeof b.text !== "string" && a.name !== b.name) out.add(id);   // AMATE's cards hold the text in `name` / AMATE の札の文は name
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
  | "ledger_add" | "ledger_shrink" | "ledger_unknown";
export interface Verdict { decision: "pass" | "deny" | "skip"; rule: Rule; file?: string; promises?: string[]; lost?: string[]; standing?: string }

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

/** The verdict for one of the ledger's other files (see OTHER_FILES) ／ 台帳の残りの file への判定（OTHER_FILES を見よ） */
function judgeOther(tool: string, input: Rec, file: string, read: (path: string) => string | null,
  allowed: () => boolean, by: () => { standing?: string }): Verdict {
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
  if (allowed()) return { decision: "pass", rule: "allow_promise", file, lost: shown, ...by() };
  return { decision: "deny", rule: "ledger_shrink", file, lost: shown };
}

/** The gate's verdict for one tool call. `read` gives a file's current text (null when absent)
 *  道具の呼び出し 1 回への門の判定。`read` は file の今の中身を返す（無ければ null） */
export function judge(tool: string, input: Rec, transcript: string[], read: (path: string) => string | null): Verdict {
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
  if (isOther(file)) return judgeOther(tool, input, file, read, allowed, by);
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
  if (allowed()) return { decision: "pass", rule: "allow_promise", file, promises: weak, ...by() };
  return { decision: "deny", rule: "promise_weaken", file, promises: weak };
}
