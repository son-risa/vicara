// The gate that lets a person choose the analogies (G8-4, 2026-10-13; D-23 and the design note, 2nd edition).
// 人が選ぶ門（G8-4、2026-10-13。D-23 と設計案 第 2 版）。
//
// An analogy that a person has not found adequate must not be written into a file by the AI. For a Write or an Edit, the gate builds the
// file's text before and after the call, and counts how often each such analogy appears in both. It stops only when the count goes up:
// a file that already holds the analogy can still be edited elsewhere. The cards come from the judgment-card ledger (src/cards.ts).
// 人が妥当と判じていないたとえを、AI が file に書き込まないようにする。Write と Edit について、書く前と書いた後の file の中身を組み立て、
// そうしたたとえが前と後で何回現れるかを数える。止めるのは回数が増えるときだけ（すでにそのたとえを含む file でも、ほかの所は直せる）。
// カードは判定カードの台帳から読む（src/cards.ts）。
//
// Not seen in this first edition: Bash writes (the gate cannot know the text before it is written) and NotebookEdit. The record and the
// deny message name card ids only, never the analogy's text (the cards can hold material not yet filed).
// 最初の版で見ないもの: Bash の書き込み（門は書く前に中身を知れない）と NotebookEdit。記録と止めた文には、カードの id だけを書き、
// たとえの文は書かない（カードは公開前の材料を含みうる）。
//
// The ledger is read-only for the AI (G8-4c, 10-14: this gate applies decided cards; collecting answers happens elsewhere). Any call that writes
// the ledger is stopped, with no word to pass it: a person edits the ledger by hand. The gate's own files are guarded with ALLOW_WORD.
// 台帳は AI にとって読むだけ（G8-4c、10-14: この門は決まったカードを当てる。答えを集めるのは別の所）。台帳を書く呼び出しは、通す語なしに
// いつも止める（台帳を直すのは人の手）。門そのものの file は ALLOW_WORD で守る。

import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { basename, dirname, posix } from "node:path";
import { lastUserText } from "./anchor-gate.ts";

import { faultyCards } from "./cards.ts";
//   The matching and counting live in the generic core (src/choice-gate.ts, 2026-10-16): this file turns judgment cards and the not-to-use
//   list into the core's items, and keeps what belongs to this product (the ledger, the gate's own files, the record's fields)
//   突き合わせと数え方は汎用の芯（src/choice-gate.ts、2026-10-16）に置く。この file は、判定カードと使わないと決める置き場を芯の項目に直し、
//   この製品のもの（台帳・門そのものの file・記録の欄）を持つ
import { countRaised as countItems, MIN_TEXT, normalize, textAfter, type Item } from "./choice-gate.ts";
export { normalize, textAfter };

type Rec = Record<string, unknown>;

/** Shorter analogies are not matched (the core's MIN_TEXT) ／ これより短いたとえは突き合わせない（芯の MIN_TEXT） */
export const MIN_ANALOGY = MIN_TEXT;

/** The analogy inside 『』 of a card's `analogy`, or null when the card has none ／ カードの analogy の『』の中。無ければ null */
export function analogyOf(card: Rec): string | null {
  const a = card.analogy;
  if (typeof a !== "string") return null;
  const i = a.indexOf("『"), j = a.lastIndexOf("』");
  return i >= 0 && j > i ? a.slice(i + 1, j) : null;
}

/** Whether the gate holds this card's analogy back. Only 妥当 passes. A rewritten 判断できない card is left out (its new card takes over);
 *  a rewritten 不十分 card keeps holding its old analogy back, so a rejected sentence does not pass just by being replaced (G8-3a 2nd review)
 *  門がこのカードのたとえを止めるか。通すのは 妥当 だけ。書き直した 判断できない のカードは外す（新しいカードが引き継ぐ）。
 *  書き直した 不十分 のカードは古いたとえを止め続ける（人が不十分と判じた文が、置き換えただけで通らないように。G8-3a の 2 巡目の査読） */
export function holds(card: Rec): boolean {
  if (card.answer === "妥当") return false;
  if (card.answer === "判断できない" && Object.hasOwn(card, "superseded_by")) return false;
  return true;
}

export interface GateCount {
  /** Ids of the held cards whose analogy appears more often after the call ／ 回数が増えた、止めるたとえのカードの id */
  blocked: string[];
  /** Held cards not matched because their analogy is shorter than MIN_ANALOGY: "not looked at", not "let through"
   *  短くて突き合わせなかった、止めるカードの数（「通した」でなく「見ていない」） */
  short: number;
  /** Held cards not matched because their analogy has no 『』: also "not looked at" (G8-4b review) ／ 『』が無くて突き合わせなかった、止めるカードの数（これも「見ていない」。G8-4b の査読） */
  unmatched: number;
  /** Cards held back because the ledger check finds them wrong (faultyCards) ／ 検めで誤りになるので止める側に数えたカードの数（faultyCards） */
  faulty: number;
}

/** Compare the text before and after a call against the cards ／ 書く前と後の中身を、カードと突き合わせる */
export function countRaised(before: string, after: string, cards: Rec[], nouse: NoUse | null = null): GateCount {
  //   Cards with the same analogy (for different readers, say) are one group in the core; one held card is enough to hold the group back
  //   同じたとえのカード（読み手が違うなど）は芯で 1 つの組になる。1 枚でも止めるカードがあれば、組ごと止める
  const faulty = faultyCards(cards);
  //   A card the check finds wrong is held whatever its answer says (G8-4b review) ／ 検めで誤りになるカードは、答えにかかわらず止める（G8-4b の査読）
  const items: Item[] = cards.map((c) => ({ id: String(c.id), text: analogyOf(c), held: holds(c) || faulty.has(String(c.id)) }));
  //   G8-4d: what the user decided not to use is held too, and only held: a named card that is already held is not counted twice, an id the
  //   ledger lacks is told by the caller, and a named card without 『』 is faulty, so it is already an item above (left out here, not counted twice)
  //   G8-4d: 使う人が使わないと決めたものも止める（止めるだけ）。すでに止めるカードは 2 度数えない。台帳に無い id は呼ぶ側が知らせる。
  //   『』の無いカードは検めで誤りになるので、上の項目にもう在る（ここでは外す。2 度数えない）
  if (nouse) {
    const byId = new Map(cards.map((c) => [String(c.id), c] as const));
    const named: Array<[string, string | null]> = [];
    for (const id of nouse.cards) {
      const c = byId.get(id);
      if (c !== undefined && !holds(c) && !faulty.has(id)) named.push([id, analogyOf(c)]);
    }
    for (const [id, a] of [...named, ...nouse.analogies]) if (a !== null) items.push({ id, text: a, held: true });
  }
  const { blocked, short, unmatched } = countItems(before, after, items);
  return { blocked, short, unmatched, faulty: faulty.size };
}

export interface GateDecision {
  decision: "allow" | "deny" | "notify";
  rule: string;
  cards?: string[];
  short?: number;
  unmatched?: number;
  faulty?: number;
}

/** The gate's answer for one call. `ledger` is the cards file's text, null when no ledger is set, or an Error when it is set but unreadable.
 *  1 回の呼び出しへの門の答え。ledger は台帳の中身。設定が無ければ null、設定があるのに読めなければ Error */
export function judgeWrite(tool: string, input: Rec, before: string | null, ledger: string | null | Error, nouse: NoUse | null = null): GateDecision {
  if (tool !== "Write" && tool !== "Edit") return { decision: "allow", rule: "analogy_not_write" };
  //   No ledger: asleep, but say so, for the denominator ／ 台帳の設定が無い: 寝る。ただし寝たことを残す（分母のため）
  if (ledger === null) return { decision: "allow", rule: "analogy_no_ledger" };
  //   Set but unreadable: tell every time, do not block (10-13, the owner) ／ 設定があるのに読めない: 毎回知らせる。止めない（10-13、オーナー）
  if (ledger instanceof Error) return { decision: "notify", rule: "analogy_ledger_unreadable" };
  const cards: Rec[] = [];
  for (const l of ledger.split(/\r?\n/)) {
    if (!l.trim()) continue;
    let v: unknown;
    try { v = JSON.parse(l); } catch { return { decision: "notify", rule: "analogy_ledger_unreadable" }; }
    if (typeof v !== "object" || v === null || Array.isArray(v)) return { decision: "notify", rule: "analogy_ledger_unreadable" };
    cards.push(v as Rec);
  }
  const after = textAfter(tool, input, before);
  if (after === null) return { decision: "allow", rule: "analogy_not_applied" };
  const { blocked, short, unmatched, faulty } = countRaised(before ?? "", after, cards, nouse);
  if (blocked.length) return { decision: "deny", rule: "analogy_held", cards: blocked, short, unmatched, faulty };
  return { decision: "allow", rule: "analogy_clear", short, unmatched, faulty };
}

// ---- G8-4c: the ledger is read-only, the gate's own files need a word, and the verdict names the ledger's version ----
// ---- G8-4c: 台帳は読むだけ、門そのものの file は語が要る、判定は台帳の版を名指す ----

/** The word that lets one turn edit the gate's own files ／ そのターンだけ、門そのものの file の書き換えを通す語 */
export const ALLOW_WORD = "allow CARD";

/** The gate's own files: the core, the entry and the hook ／ 門そのものの file（芯・入口・口） */
export const GATE_FILES = [
  "packages/core/src/analogy-gate.ts",
  //   The generic core holds the matching and counting (2026-10-16): rewriting it to "always allow" would open the gate, so it is guarded too
  //   汎用の芯は突き合わせと数え方を持つ（2026-10-16）。「いつも通す」に書き換えると門が開くので、これも守る
  "packages/core/src/choice-gate.ts",
  "packages/core/bin/analogy-gate.ts",
  "plugins/vicara/hooks/analogy-guard.mts",
] as const;

function norm(p: string): string { return posix.normalize(p.replace(/\\/g, "/")).toLowerCase(); }

/** The gate file a path names, or null ／ 道が当たる門の file。無ければ null */
export function gatePath(path: string): string | null {
  const p = norm(path);
  return GATE_FILES.find((a) => p === a || p.endsWith("/" + a)) ?? null;
}

/** Whether a path is the cards ledger (the caller makes both absolute) ／ 道が台帳か（絶対の道にするのは呼ぶ側） */
export function isLedger(path: string, ledgerPath: string): boolean {
  return ledgerPath !== "" && path !== "" && norm(realOf(path)) === norm(realOf(ledgerPath));
}

/** The path with its existing parent folder resolved (realpath), so a path through a symlink reads as the same file; the file itself may not
 *  exist yet. Left as written when the parent cannot be resolved (G8-4c review insurance-1)
 *  道を、在る親の folder まで realpath で解いた形にする（symlink を通った別の道も同じ file と読む。file そのものは無くてよい）。
 *  親が解けなければ字のまま（G8-4c の査読 insurance-1） */
function realOf(p: string): string {
  try { return posix.join(realpathSync(dirname(p)).replace(/\\/g, "/"), basename(p)); } catch { return p; }
}

/** Write forms of a shell command (a copy of the promise gate's list, itself a copy of the anchor gate's; moving them into one shared place
 *  touches both guarded cores, so it waits for allow ANCHOR and allow PROMISE together: TODO)
 *  シェルの命令の書く形（約束の門の一覧の写し。それも錨の門の写し。1 か所にまとめると 2 つの門の守る芯に触るので、allow ANCHOR と
 *  allow PROMISE を一緒にいただく回まで待つ。TODO） */
const WRITE_FORMS = [
  /\b(tee|sponge|truncate|install|rsync|unlink|shred)\b/, /\bsed\b.*\s(-[a-zA-Z]*i|--in-place)\b/, /\bperl\b.*\s-[a-zA-Z]*i/,
  /\b(mv|cp|rm|ln)\s/, /\bdd\b.*\bof=/, /\s--write\b/,
  /\bgit\s+(checkout|restore|rm|mv|reset|stash|apply|am|cherry-pick|revert)\b/,
  /\b(writeFile|writeFileSync|appendFile|appendFileSync|copyFile|copyFileSync|cpSync|rename|renameSync|unlink|unlinkSync|rmSync|truncateSync)\s*\(/,
  /\bopen\([^)]*['"][wax]b?\+?['"]/, /\.(write_text|write_bytes|write|unlink|rename|replace|touch)\(/, /\bjson\.dump\(/,
  /\b(shutil\.(copy\w*|move|rmtree)|os\.(remove|unlink|rename|replace))\(/,
];
const REDIRECT_TO_VAR = /(^|[^0-9&>-])>{1,2}\s*["']?\$/;

/** The guarded file a Bash command writes: a gate file, "ledger", or null (the promise gate's reading: a guarded name plus a write form, or a
 *  redirect into it) ／ Bash の命令が書く守る file（門の file か "ledger"）。無ければ null（約束の門と同じ読み方: 守る名前と書く形、またはそこへの書き出し） */
export function bashWrites(cmd: string, ledgerPath: string, nousePath = ""): string | null {
  const names: Array<[string, string]> = GATE_FILES.map((p) => [p.split("/").pop() as string, p]);
  if (ledgerPath) names.push([ledgerPath.split("/").pop() as string, "ledger"]);
  if (nousePath) names.push([nousePath.split("/").pop() as string, "nouse"]);
  const hit = names.find(([b]) => cmd.includes(b));
  if (!hit) return null;
  if (WRITE_FORMS.some((re) => re.test(cmd))) return hit[1];
  const re = new RegExp(`>{1,2}\\s*["']?[^\\s;&|"']*(${names.map(([b]) => b.replace(/[.]/g, "\\.")).join("|")})`);
  for (const seg of cmd.split(/;|&&|\|\||\||\n/)) {
    const m = re.exec(seg);
    if (m) return names.find(([b]) => b === m[1])![1];
    if (REDIRECT_TO_VAR.test(seg)) return hit[1];
  }
  return null;
}

/** The ledger's version: the first 12 hex digits of its SHA-256, so a record says which decided cards it was judged by
 *  台帳の版: SHA-256 の頭 12 桁（記録が、どの決まったカードで判じたかを言えるように） */
export function ledgerVersion(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);
}

export interface Verdict {
  decision: "pass" | "deny" | "idle" | "skip";
  rule: "not_write" | "no_ledger" | "ledger_unreadable" | "not_applied" | "analogy_clear" | "analogy_held" | "card_readonly" | "allow_card" | "gate_edit";
  file?: string; cards?: string[]; short?: number; unmatched?: number; faulty?: number; ledger?: string;
  /** G8-4d: the not-to-use list's version, how many of its lines the gate could not use, and whether it could not be read at all
   *  G8-4d: 使わないと決める置き場の版・門が使えなかった行の数・置き場がまるごと読めなかったか */
  nouse?: string; nouse_unused?: number; nouse_unreadable?: true;
}

/** The gate's verdict for one call, in the hook's words. `read` gives a file's text (null when absent; throws when unreadable), `ledgerPath`
 *  is MAYNAE_CARDS made absolute ("" when unset), `transcript` the session record's last lines
 *  1 回の呼び出しへの門の判定（口の言葉で）。read は file の中身（無ければ null、読めなければ投げる）、ledgerPath は MAYNAE_CARDS を絶対にした道
 *  （無ければ ""）、transcript は会話の記録の末尾の行 */
export function judge(tool: string, input: Rec, transcript: string[], read: (p: string) => string | null, ledgerPath: string, nousePath = ""): Verdict {
  const path = String(input.file_path ?? input.notebook_path ?? "");
  const writes = tool === "Write" || tool === "Edit" || tool === "NotebookEdit";
  const bash = tool === "Bash" ? bashWrites(String(input.command ?? ""), ledgerPath, nousePath) : null;
  //   The gate's own files, by any tool that writes ／ 門そのものの file は、書くどの道具でも
  const gate = (writes ? gatePath(path) : null) ?? (bash !== null && bash !== "ledger" && bash !== "nouse" ? bash : null);
  if (gate !== null) {
    if (lastUserText(transcript).includes(ALLOW_WORD)) return { decision: "pass", rule: "allow_card", file: gate };
    return { decision: "deny", rule: "gate_edit", file: gate };
  }
  //   The ledger, by any tool that writes: always stopped, no word passes it ／ 台帳は、書くどの道具でも、いつも止める（通す語は無い）
  if (bash === "ledger" || (writes && isLedger(path, ledgerPath))) return { decision: "deny", rule: "card_readonly", file: "ledger" };
  //   G8-4d: so is the user's not-to-use list: only the person writes it ／ G8-4d: 使わないと決める置き場も同じ（書くのは人だけ）
  if (bash === "nouse" || (writes && isLedger(path, nousePath))) return { decision: "deny", rule: "card_readonly", file: "nouse" };
  if (tool !== "Write" && tool !== "Edit") return { decision: "skip", rule: "not_write" };
  //   G8-4d review insurance-1: the user's own analogies need no ledger, so they are held back even with no ledger set
  //   G8-4d の査読 insurance-1: 使う人自身のたとえは台帳に頼らないので、台帳の設定が無くても止める
  if (!ledgerPath && nousePath) {
    const own = ownOnly(tool, input, path, read, readNoUse(read, nousePath));
    if (own) return own;
  }
  if (!ledgerPath) return { decision: "idle", rule: "no_ledger" };
  let ledger: string | Error;
  try { ledger = read(ledgerPath) ?? new Error("ENOENT"); } catch (e) { ledger = e as Error; }
  let before: string | null;
  try { before = read(path); } catch { return { decision: "skip", rule: "not_applied" }; }
  const nu = readNoUse(read, nousePath);
  const v = judgeWrite(tool, input, before, ledger, nu.list);
  //   An unreadable ledger always comes back as notify, so past this line the ledger is text ／ 読めない台帳は必ず notify で返るので、ここから先の台帳は文字列
  if (v.decision === "notify" || typeof ledger !== "string") return ownOnly(tool, input, path, read, nu) ?? { decision: "idle", rule: "ledger_unreadable" };
  const version = ledgerVersion(ledger);
  const extra = noUseFields(nu, ledger);
  if (v.decision === "deny") return { decision: "deny", rule: "analogy_held", cards: v.cards, short: v.short, unmatched: v.unmatched, faulty: v.faulty, ledger: version, ...extra };
  if (v.rule === "analogy_not_applied") return { decision: "skip", rule: "not_applied", ledger: version, ...extra };
  return { decision: "pass", rule: "analogy_clear", short: v.short, unmatched: v.unmatched, faulty: v.faulty, ledger: version, ...extra };
}

// ---- G8-4d: the user's not-to-use list (10-14, the owner: a user of ① may decide only "not to use") ----
// ---- G8-4d: 使わないと決める置き場（10-14、オーナーの決め: ①の客が決められるのは「使わない」だけ） ----

/** The not-to-use list, read: card ids named, the user's own analogies (id `N<line>`), and lines the gate cannot use (neither or both of the two)
 *  読んだ置き場: 名指したカードの id・使う人自身のたとえ（id は `N<行>`）・門が使えない行（2 つのどちらも無い、または両方ある） */
export interface NoUse { cards: string[]; analogies: Array<[string, string]>; bad: number }

/** Read the list's text. A line names a card (`card`) or writes an analogy (`analogy`); it has no answer field, so it can only hold back.
 *  Null when a line is not a JSON object (the list cannot be read)
 *  置き場の中身を読む。1 行は、カードを名指す（card）か、たとえを書く（analogy）。答えの欄は無いので、止める向きにしか働かない。
 *  JSON の object でない行があれば null（置き場が読めない） */
export function parseNoUse(text: string): NoUse | null {
  const out: NoUse = { cards: [], analogies: [], bad: 0 };
  const rows = text.split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].trim()) continue;
    let v: unknown;
    try { v = JSON.parse(rows[i]); } catch { return null; }
    if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
    const r = v as Rec;
    const card = typeof r.card === "string" && r.card !== "";
    const own = typeof r.analogy === "string" && r.analogy.trim() !== "";
    if (card === own) { out.bad++; continue; }
    if (card) out.cards.push(r.card as string);
    else out.analogies.push([`N${i + 1}`, r.analogy as string]);
  }
  return out;
}

interface NoUseRead { list: NoUse | null; text: string | null; unreadable: boolean }

/** Read the list at `path` ("" when unset). Set but missing or unreadable: the gate goes on with the ledger alone and tells (it only ever holds
 *  back, so without it the gate is no looser than the ledger; 10-14, the owner)
 *  置き場を読む（設定が無ければ ""）。設定があるのに無い・読めないときは、台帳だけで判じて知らせる（止める向きにしか働かないので、
 *  無くても台帳より甘くはならない。10-14、オーナー） */
function readNoUse(read: (p: string) => string | null, path: string): NoUseRead {
  if (!path) return { list: null, text: null, unreadable: false };
  let text: string | null;
  try { text = read(path); } catch { text = null; }
  const list = text === null ? null : parseNoUse(text);
  return { list, text, unreadable: list === null };
}

/** The verdict's fields for the list: its version, and how many lines named a card the ledger lacks or could not be used
 *  判定に添える置き場の欄: 版と、台帳に無いカードを名指した行・使えなかった行の数 */
function noUseFields(nu: NoUseRead, ledger: string): Pick<Verdict, "nouse" | "nouse_unused" | "nouse_unreadable"> {
  if (nu.unreadable) return { nouse_unreadable: true };
  if (nu.list === null || nu.text === null) return {};
  const ids = new Set<string>();
  for (const l of ledger.split(/\r?\n/)) if (l.trim()) ids.add(String((JSON.parse(l) as Rec).id));
  //   An own analogy shorter than MIN_ANALOGY is not matched, so it is told as unused (the user wrote it on purpose; G8-4d review insurance-2)
  //   MIN_ANALOGY より短い自分のたとえは突き合わせないので、使えない行として知らせる（使う人がわざわざ書いた行。G8-4d の査読 insurance-2）
  const short = nu.list.analogies.filter(([, a]) => [...normalize(a)].length < MIN_ANALOGY).length;
  return { nouse: ledgerVersion(nu.text), nouse_unused: nu.list.bad + nu.list.cards.filter((id) => !ids.has(id)).length + short };
}

/** The user's own analogies alone, when the ledger is not set or cannot be read: held back if the write raises one (G8-4d review insurance-1).
 *  Null when there is nothing to hold back (no list, no own analogy, or the write raises none); the caller then answers as before
 *  台帳の設定が無い・読めないときの、使う人自身のたとえだけの判定。書き込みがそれを増やすなら止める（G8-4d の査読 insurance-1）。
 *  止めるものが無ければ null（置き場が無い・自分のたとえが無い・増やさない）。そのとき呼ぶ側は今までどおり答える */
function ownOnly(tool: string, input: Rec, path: string, read: (p: string) => string | null, nu: NoUseRead): Verdict | null {
  if (nu.list === null || nu.text === null || nu.list.analogies.length === 0) return null;
  let before: string | null;
  try { before = read(path); } catch { return null; }
  const v = judgeWrite(tool, input, before, "", { cards: [], analogies: nu.list.analogies, bad: 0 });
  if (v.decision !== "deny") return null;
  //   The ledger's version is that of an empty ledger: the record says no decided card took part ／ 台帳の版は空の台帳の版（決まったカードは使っていない、と記録が言う）
  return { decision: "deny", rule: "analogy_held", cards: v.cards, short: v.short, unmatched: v.unmatched, faulty: v.faulty,
    ledger: ledgerVersion(""), nouse: ledgerVersion(nu.text) };
}
