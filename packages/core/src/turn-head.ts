// turn-head — the owner's own words at the head of the turn, when the owner sent several messages in a row (2026-12-11).
// ターンの頭の、オーナー自身の言葉。オーナーが続けて何通か送ったときも、全部を読む（2026-12-11）。
//
//   Why. lastUserText (anchor-gate.ts) returns only the last message that heads the turn. On 2026-12-10 07:52 (amate) the owner sent a
//   leave for one more review round, then a second message one second later ("全体の中のステータスは？"). The round limit read only the
//   second, missed the leave, and the AI asked the owner to send the same line again (found by rust-idp's reading of the stops, 12-11).
//   なぜ。lastUserText はターンの頭の最後の 1 通だけを返す。12-10 07:52（amate）にオーナーが査読の巡の許しを送り、1 秒後に 2 通目を送った。
//   巡の上限は 2 通目だけを読んで許しを読み落とし、AI はオーナーに同じ 1 行を送り直させた（12-11、rust-idp の止まりの読み分けで見つけた）。
//
//   How. Take lastUserText's answer, then step back over lines that are neither the assistant's nor the user's (system notes, queue
//   operations, attachments, links). If the line before is another message the owner typed (origin kind "human", not meta, not a tool
//   result, not a compaction summary), read it too, and repeat. An assistant line, a peer's or a notice's message, or an older transcript
//   without origin ends it. anchor-gate.ts is left as it is (it is changed only for its ledger folder name).
//   どう。lastUserText の答えを取り、アシスタントでも利用者でもない行（system の注・queue の操作・添え物・リンク）を飛ばして遡る。
//   その前の行がオーナーの打った別の発言（origin の kind が "human"、meta でない、道具の結果でない、圧縮の要約でない）なら、それも読んで繰り返す。
//   アシスタントの行、peer や知らせの発言、origin の無い古い記録で止める。anchor-gate.ts は変えない（置き場の名前のときだけ変える決め）。
import { lastUserText } from "./anchor-gate.ts";

type Row = Record<string, unknown>;
const parse = (s: string): Row | null => { try { const d = JSON.parse(s); return d && typeof d === "object" ? d as Row : null; } catch { return null; } };

/** A message the owner typed: a user line whose origin kind is "human", not meta, not a sidechain, not a tool result, not a summary
 *  オーナーが打った発言の行 */
export function isOwnerHead(d: Row | null): boolean {
  if (!d || d.type !== "user" || d.isSidechain || d.isMeta || d.isCompactSummary || d.toolUseResult !== undefined) return false;
  const o = d.origin as { kind?: unknown } | undefined;
  if (!o || typeof o !== "object" || o.kind !== "human") return false;
  const c = (d.message as { content?: unknown } | undefined)?.content;
  if (Array.isArray(c) && c.some((x) => x && typeof x === "object" && (x as { type?: string }).type === "tool_result")) return false;
  return true;
}

/** The index of the line lastUserText takes as the head of the turn (it passes over the assistant's lines, tool results and meta lines)
 *  lastUserText がターンの頭と見る行の位置（アシスタントの行・道具の結果・meta の行は飛ばす） */
function headIndex(lines: string[]): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    const d = parse(lines[i]);
    if (!d || d.type !== "user" || d.isSidechain || d.toolUseResult !== undefined || d.isMeta) continue;
    const c = (d.message as { content?: unknown } | undefined)?.content;
    if (Array.isArray(c) && c.length && c.every((x) => x && typeof x === "object" && (x as { type?: string }).type === "tool_result")) continue;
    if (d.isCompactSummary && d.turnOrigin === "human" && !d.origin) continue;
    return i;
  }
  return -1;
}

/** The owner's message just before lines[end]: only lines outside the turn (system notes, queue operations, attachments) may stand between
 *  lines[end] の直前のオーナーの発言の位置。間に立ってよいのはターンの外の行だけ。無ければ -1 */
function ownerHeadBefore(lines: string[], end: number): number {
  for (let i = end - 1; i >= 0; i--) {
    const d = parse(lines[i]);
    if (!d || (d.type !== "user" && d.type !== "assistant")) continue;
    return isOwnerHead(d) ? i : -1;
  }
  return -1;
}

/** The owner's words at the head of the turn: lastUserText, plus the owner's messages sent just before it with no assistant line between
 *  ターンの頭のオーナーの言葉: lastUserText に、間にアシスタントの行が無い直前のオーナーの発言を足したもの */
export function turnUserText(lines: string[]): string {
  const last = lastUserText(lines);
  if (!last) return last;
  const parts = [last];
  let end = headIndex(lines);
  if (end < 0 || !isOwnerHead(parse(lines[end]))) return last;
  for (let n = 0; end > 0 && n < 50; n++) {
    const prev = ownerHeadBefore(lines, end);
    if (prev < 0) break;
    const c = (parse(lines[prev])!.message as { content?: unknown } | undefined)?.content;
    const text = typeof c === "string" ? c
      : Array.isArray(c) ? c.filter((x) => x && typeof x === "object" && (x as { type?: string }).type === "text").map((x) => String((x as { text?: unknown }).text ?? "")).join("\n") : "";
    parts.unshift(text);
    end = prev;
  }
  return parts.filter((t) => t).join("\n");
}
