// The review loop's records: count rounds by following `follows`, classify each finding by where it sits, and advise whether to go on (D-32).
// 査読の輪の記録: `follows` をたどって巡を数え、指摘を場所で分け、続けるかを助言する（D-32）。
//   Git is not touched here. The caller passes what git says (file contents, the commit that last touched a line, commit ranges).
//   ここでは git に触らない。git の答え（file の中身・その行を最後に触った commit・commit の範囲）は呼ぶ側が渡す。
import type { MsgKey } from "./messages.ts";

export type Kind = "repair" | "insurance" | "unpinned";
export type Place = "base" | "this_pr" | "prior_round";
export type Advice = "closed" | "continue" | "stop_stocktake" | "stop_separate_pr" | "shrink" | "stop";

export interface Finding { id: string; file: string; find: string | string[]; kind: Kind; evidence: string }
// A follow names the previous round's finding it answers. **Or `cause: "ci"`** (2026-12-05, amate PR #499): a round started by CI going
// red after a round that closed with no findings has no finding to name. Leaving `follows` empty would reset the chain to round 1 and
// walk past the round limit; adding a finding to the old record would rewrite the past. So the chain is kept and the reason is named.
// follow は、前の巡のどの指摘に答える巡かを名指す。**または `cause: "ci"`**（2026-12-05、amate の PR #499）: 指摘 0 で閉じた巡の後に
// CI が赤くなって始まった巡には、名指す指摘が無い。follows を空にすると鎖が 1 巡目に戻り巡の上限を素通りでき、古い記録に指摘を
// 書き足せば過去を書き換える。なので鎖は残し、理由を名指す
export interface Follow { key: string; finding?: string; cause?: "ci" }
export interface Scope { files: string[]; inputs: string }
export interface RoundRecord {
  sha: string; key: string;
  // The merge base with the main line when the record was written. Kept so that the advice is the same however late it is read
  // (after landing, the merge base is the record's own sha and this PR's commits are gone).
  // 記録を書いた時点の本線との merge base。いつ引いても同じ助言になるよう残す（合流の後は merge base が記録の sha 自身になり、この PR の commit が消える）。
  base?: string;
  follows?: Follow[]; scope?: Scope; findings?: Finding[];
}

export const KINDS: readonly Kind[] = ["repair", "insurance", "unpinned"];

export const finds = (f: Finding): string[] => (Array.isArray(f.find) ? f.find : [f.find]);

// The lines (1-based) where `text` sits in `content`. A finding points at a line by its text, not its number (numbers drift with one commit).
// `content` の中で `text` が在る行（1 始まり）。指摘は行の番号でなく字面で指す（番号は 1 commit でずれる）。
export function linesOf(content: string, text: string): number[] {
  const out: number[] = [];
  if (!text) return out;
  content.split("\n").forEach((l, i) => { if (l.includes(text)) out.push(i + 1); });
  return out;
}

// What is wrong with a record's new fields, as message keys (the caller renders them). `show(file)` returns the file's content in the
// record's sha tree, or null if it is not there. `known(key)` returns the record with that key, or null.
// 記録の新しい欄の誤りを、文の鍵で返す（文にするのは呼ぶ側）。`show(file)` は記録の sha の木での file の中身（無ければ null）。
// `known(key)` はその鍵の記録（無ければ null）。
export interface Problem { key: MsgKey; vals: Record<string, string | number> }
export function checkRecord(r: RoundRecord, show: (file: string) => string | null, known: (key: string) => RoundRecord | null): Problem[] {
  const out: Problem[] = [];
  const ids = new Set<string>();
  //   A findings field that is not a list is an error, not a crash (#131 review) ／ findings が配列でなければ落ちずに誤りとして返す（#131 の査読）
  if (r.findings !== undefined && !Array.isArray(r.findings)) return [{ key: "rounds.findings_not_list", vals: {} }];
  for (const f of r.findings ?? []) {
    if (!f.id || ids.has(f.id)) out.push({ key: "rounds.id_bad", vals: { id: JSON.stringify(f.id ?? null) } });
    ids.add(f.id);
    if (!KINDS.includes(f.kind)) out.push({ key: "rounds.kind_bad", vals: { id: f.id } });
    if (typeof f.evidence !== "string" || !f.evidence.trim()) out.push({ key: "rounds.evidence_empty", vals: { id: f.id } });
    const body = show(f.file);
    if (body === null) { out.push({ key: "rounds.file_missing", vals: { id: f.id, file: f.file, sha: r.sha.slice(0, 7) } }); continue; }
    const fs = finds(f);
    if (fs.length === 0) out.push({ key: "rounds.find_empty", vals: { id: f.id } });
    for (const t of fs) {
      const n = linesOf(body, t).length;
      if (n !== 1) out.push({ key: "rounds.find_not_one", vals: { id: f.id, file: f.file, n, text: t } });
    }
  }
  for (const fo of r.follows ?? []) {
    const p = known(fo.key);
    if (!p) { out.push({ key: "rounds.follows_missing", vals: { key: fo.key.slice(0, 12) } }); continue; }
    if (fo.cause !== undefined) {
      //   one or the other, and the only cause is ci / どちらか一方。理由は ci だけ
      if (fo.cause !== "ci" || fo.finding !== undefined) out.push({ key: "rounds.follows_cause_bad", vals: { key: fo.key.slice(0, 12), cause: JSON.stringify(fo.cause) } });
      continue;
    }
    if (!(p.findings ?? []).some((f) => f.id === fo.finding)) out.push({ key: "rounds.follows_no_finding", vals: { key: fo.key.slice(0, 12), finding: String(fo.finding) } });
  }
  if (!(r.follows ?? []).length && !r.scope) out.push({ key: "rounds.scope_missing", vals: {} });
  if ((r.findings ?? []).length && !/^[0-9a-f]{7,40}$/.test(r.base ?? "")) out.push({ key: "rounds.base_missing", vals: { sha: r.sha.slice(0, 7) } });
  return out;
}

// The round: 1 + the longest chain of `follows`. A loop or a missing record stops the chain there.
// 巡: 1 ＋ `follows` の最長の鎖。輪や欠けた記録はそこで鎖を切る。
// Each key is followed once: `follows` has one entry per finding, so a round that follows three findings of the round before
// listed its key three times, and the walk read 3^round records (round 9 took 10 s on amate, past peer-guard's 5 s; 2026-10-28)
// 鍵ごとに 1 回だけたどる: `follows` は指摘ごとに 1 項目なので、前の巡の指摘 3 件を受けた巡は同じ鍵を 3 回持ち、
// たどると 3^巡 本の記録を読んだ（amate で巡 9 が 10 秒、peer-guard の 5 秒の打ち切りを越えた。2026-10-28）
// A diamond (different keys meeting at one ancestor) is still walked once per path; with records cached that is a map lookup,
// and keys are per tree (D-32), so it stays small. Caching by key would change the answer when there is a loop (review, light 1)
// 菱形（別の鍵が同じ祖先に合流する形）は、まだ経路の数だけたどる。記録を覚えた CLI では引くのは Map だけで、鍵は木ごと（D-32）なので
// 小さいままに留まる。鍵ごとに答えを覚えると、輪があるとき経路で答えが変わる（査読の軽 1）
export function roundOf(r: RoundRecord, known: (key: string) => RoundRecord | null, seen: Set<string> = new Set()): number {
  if (seen.has(r.key)) return 0;
  const s = new Set(seen).add(r.key);
  let best = 0;
  for (const k of new Set((r.follows ?? []).map((fo) => fo.key))) {
    const p = known(k);
    if (p) best = Math.max(best, roundOf(p, known, s));
  }
  return best + 1;
}

// The records of the longest `follows` chain ending at `r`, oldest first: the same chain roundOf counts (its length is roundOf's answer).
// r で終わる最長の `follows` の鎖の記録を、古い順に返す。roundOf が数える鎖と同じ（長さが roundOf の答え）。
export function chainOf(r: RoundRecord, known: (key: string) => RoundRecord | null, seen: Set<string> = new Set()): RoundRecord[] {
  if (seen.has(r.key)) return [];
  const s = new Set(seen).add(r.key);
  let best: RoundRecord[] = [];
  const keys = new Set((r.follows ?? []).map((fo) => fo.key));
  for (const k of keys) {
    const p = known(k);
    if (!p) continue;
    const c = chainOf(p, known, s);
    if (c.length > best.length) best = c;
  }
  return [...best, r];
}

// From round 4, the files that kept drawing findings (2026-12-06, amate's request on PR #502: count the kinds before fixing; the count is
// made by the tool from the records, not written by the author, so it works even when the author does not admit the approach is wrong).
// `run` = rounds in a row up to the last one with a finding in the file; `rounds` = rounds with one at all. Only run >= 3 is returned.
// Counting only: nothing is stopped by it.
// 4 巡目から、指摘が続いた file（2026-12-06、amate の PR #502 での依頼: 直す前に種類を数える。数えるのは書き手でなく器が記録から。
// 書き手がやり方の誤りを認めなくても効くように）。`run` は最後の巡まで続けて指摘があった巡の数、`rounds` は指摘があった巡の数。run が 3 以上だけ返す。
// 数えるだけで、止めない。
export const REPEAT_FROM_ROUND = 4;
export const REPEAT_MIN_RUN = 3;
export interface Repeat { file: string; run: number; rounds: number; findings: number }
export function repeats(chain: RoundRecord[]): Repeat[] {
  if (chain.length < REPEAT_FROM_ROUND) return [];
  const per = chain.map((c) => {
    const m = new Map<string, number>();
    for (const f of Array.isArray(c.findings) ? c.findings : []) if (f && typeof f.file === "string") m.set(f.file, (m.get(f.file) ?? 0) + 1);
    return m;
  });
  const files = new Set(per.flatMap((m) => [...m.keys()]));
  const out: Repeat[] = [];
  for (const file of files) {
    let run = 0;
    for (let i = per.length - 1; i >= 0 && per[i].has(file); i--) run++;
    if (run < REPEAT_MIN_RUN) continue;
    out.push({ file, run, rounds: per.filter((m) => m.has(file)).length, findings: per.reduce((a, m) => a + (m.get(file) ?? 0), 0) });
  }
  return out.sort((a, b) => b.run - a.run || b.findings - a.findings || (a.file < b.file ? -1 : 1));
}

// Where a line sits. `prior` = commits between the followed record's sha and this record's sha; `pr` = commits since the merge base.
// prior_round wins over this_pr: on a fixing branch, the whole diff is the previous round's fix.
// prior_round is only a commit that is also in this PR: other PRs that landed on the main line in between are not the previous round's fix.
// 行の場所。`prior` は follows の記録の sha から今の記録の sha までの commit、`pr` は merge base からの commit。
// prior_round を this_pr より先に採る: 直しの枝では、差分がまるごと前の巡の直しだから。
// prior_round は、この PR にも在る commit だけ: 間に本線へ入った別の PR は、前の巡の直しではない（#127 の後の査読の repair）。
export function placeOf(commit: string, prior: Set<string>, pr: Set<string>): Place {
  if (prior.has(commit) && pr.has(commit)) return "prior_round";
  if (pr.has(commit)) return "this_pr";
  return "base";
}

// A finding with several lines takes the newest place among them (prior_round > this_pr > base).
// 複数の行にまたがる指摘は、その中でいちばん新しい場所を採る（prior_round ＞ this_pr ＞ base）。
const RANK: Record<Place, number> = { base: 0, this_pr: 1, prior_round: 2 };
export function newest(ps: Place[]): Place {
  return ps.reduce<Place>((a, b) => (RANK[b] > RANK[a] ? b : a), "base");
}

export interface Placed { id: string; kind: Kind; place: Place }

// The user's own leave for another round (2026-10-22, the owner: the round limit is cut by the user, not the AI; in AMATE, by the owner only).
// `said` is the user's own words at the head of the turn (lastUserText): words in the task text, letters, tool output or other sessions'
// messages never reach here. Returns the rest of the line after `allow ROUND` (the reason, may be empty), or null.
// A quoted word (in backticks, as the gate's message shows it) or an unfilled `<reason>` is not a leave.
// 利用者自身が出したもう 1 巡の許し（2026-10-22、オーナー: 巡の上限を切るのは AI でなく利用者。AMATE ならオーナーだけ）。
// `said` はターンの頭の利用者自身の発言（lastUserText）。課題文・便・道具の出力・他のセッションの知らせの語はここに来ない。`allow ROUND` の後ろの文（理由。空でもよい）か null を返す。
// 引用の語（門の文の見せ方と同じ backtick の中）と書きかけの `<理由>` は許しでない。
const OWNER_ALLOW = /(?<![`\w])allow\s+ROUND\b(?!`)(?:[:：][ \t]*|[ \t]*)(?![ \t<:：])(.*)/;
export function ownerAllow(said: string): string | null {
  const m = OWNER_ALLOW.exec(said);
  return m ? m[1].trim() : null;
}

// The user's own switch for the advice stop, across turns (2026-10-22, the owner: the switch is in the user's hands; AMATE: the owner's).
// A line that starts with `ROUND off` or `ROUND on`, then an optional target: a branch name or `#<PR number>`; none = every branch.
// Words after it that are not a name (`ROUND on。`, `ROUND on してください`) leave no target.
// But `off` counts only when the line ends, or ends in punctuation, after the name (so `ROUND off にはしないで` is not an off for every branch).
// `said` is one turn head of the user's own words (the caller reads each line with lastUserText). Returns the switches in order.
// 助言の止めを、利用者自身がターンをまたいで入り切りする（2026-10-22、オーナー: 入り切りは利用者の手に。AMATE ならオーナーの手に）。
// 行の頭が `ROUND off` か `ROUND on`、続けて対象（枝の名前か `#<PR の番号>`。無ければすべての枝）。
// 後ろが名前でない語（`ROUND on。`・`ROUND on してください`）なら対象は無い。
// ただし `off` は、名前の後ろが行末か句読点で終わるときだけ読む（`ROUND off にはしないで`・全角の空白の後の名前は、すべての枝の off にしない）。
// `said` はターンの頭の利用者自身の発言 1 つ（呼ぶ側が 1 行ずつ lastUserText で読む）。入り切りを書いた順に返す。
export interface RoundMode { mode: "off" | "on"; target: string | null }
const OFF_TAIL = /^[ \t]*(?:[。．.、，,！!？?）)].*)?$/;
export function ownerModes(said: string): RoundMode[] {
  const out: RoundMode[] = [];
  for (const m of said.matchAll(/^[ \t]*ROUND[ \t]+(off|on)\b(?:[ \t]+([A-Za-z0-9._\/#-]+))?(.*)$/gm)) {
    if (m[1] === "off" && !OFF_TAIL.test(m[3])) continue;
    out.push({ mode: m[1] as "off" | "on", target: m[2] ?? null });
  }
  return out;
}

// The switch that applies to this branch: the last one whose target is none, the branch, or a PR whose head is the branch.
// Returns it only when it is `off`. `prHead(n)` returns the PR's head branch, or null (unknown: the switch does not apply).
// この枝に効く入り切り: 対象が無い・この枝・頭がこの枝の PR のうち最後のもの。`off` のときだけ返す。
// `prHead(n)` は PR の頭の枝（分からなければ null。そのときは効かない）。
// `hits(target)`: does the target name the work under review? The latest switch that applies wins; `on` cancels.
// `hits(対象)`: 対象が査読している仕事を指すか。効く入り切りのうち最後のものが勝つ。`on` で戻る。
export function modeFor(modes: RoundMode[], hits: (target: string) => boolean): RoundMode | null {
  for (let i = modes.length - 1; i >= 0; i--) {
    const t = modes[i].target;
    if (t === null || hits(t)) return modes[i].mode === "off" ? modes[i] : null;
  }
  return null;
}

// The advice table. The first row that matches is taken.
// 助言の表。上から当て、最初に合った行を採る。
export function advise(fs: Placed[]): Advice {
  if (fs.length === 0) return "closed";
  if (fs.some((f) => f.kind === "repair")) return "continue";
  if (fs.some((f) => f.kind === "unpinned" && f.place === "this_pr")) return "continue";
  if (fs.every((f) => f.kind === "unpinned" && f.place === "prior_round")) return "stop_stocktake";
  if (fs.every((f) => f.kind === "insurance")) return "stop_separate_pr";
  if (fs.every((f) => f.place === "prior_round")) return "shrink";
  return "stop";
}
