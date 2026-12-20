// The core of a gate that lets a person choose (2026-10-16): a text the AI may not write into a file until a person has chosen it.
// 人が選ぶ門の芯（2026-10-16）: 人が選ぶまで、AI が file に書いてはいけない文。
//
// The core knows nothing of where the choices come from. The caller turns its own records (judgment cards, a list the user keeps, …) into
// items: an id, the text, and whether the text is held back. For a Write or an Edit, the core builds the file's text before and after the
// call, and counts how often each held text appears in both. It stops only when the count goes up: a file that already holds the text can
// still be edited elsewhere.
// 芯は、選んだ答えがどこから来るかを知らない。呼ぶ側が自分の記録（判定カード・使う人の置き場など）を、項目（id・文・止めるか）に直して渡す。
// Write と Edit について、書く前と書いた後の file の中身を組み立て、止める文が前と後で何回現れるかを数える。止めるのは回数が増えるときだけ
// （すでにその文を含む file でも、ほかの所は直せる）。
//
// Not seen: Bash writes (the core cannot know the text before it is written) and NotebookEdit. The answer names ids only, never the text.
// 見ないもの: Bash の書き込み（芯は書く前に中身を知れない）と NotebookEdit。答えには id だけを書き、文は書かない。

type Rec = Record<string, unknown>;

/** One text the gate knows: its id, the text (null when the record has none), and whether it is held back
 *  門が知る文 1 つ: id・文（記録に無ければ null）・止めるか */
export interface Item { id: string; text: string | null; held: boolean }

/** Shorter texts are not matched: a 3-letter one would hit almost any text ／ これより短い文は突き合わせない（3 字の文はどの文にも当たる） */
export const MIN_TEXT = 8;

/** NFKC, then drop spaces and punctuation, so that a re-spaced or re-punctuated copy still matches
 *  NFKC で正規化し、空白・句読点を落とす（空白や句読点を変えた写しも当たるように） */
export function normalize(s: string): string {
  return s.normalize("NFKC").replace(/[\s\p{P}]/gu, "");
}

/** Non-overlapping occurrences of `needle` in `hay` ／ hay の中の needle の、重ならない出現の数 */
function occurrences(hay: string, needle: string): number {
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
}

export interface Count {
  /** Ids of the held items whose text appears more often after the call ／ 回数が増えた、止める文の id */
  blocked: string[];
  /** Held items not matched because their text is shorter than MIN_TEXT: "not looked at", not "let through"
   *  短くて突き合わせなかった、止める項目の数（「通した」でなく「見ていない」） */
  short: number;
  /** Held items not matched because they have no text: also "not looked at" ／ 文が無くて突き合わせなかった、止める項目の数（これも「見ていない」） */
  unmatched: number;
}

/** Compare the text before and after a call against the items. Items with the same text are one group; one held item holds the group back
 *  書く前と後の中身を、項目と突き合わせる。同じ文の項目は 1 つの組。1 つでも止める項目があれば、組ごと止める */
export function countRaised(before: string, after: string, items: Item[]): Count {
  const groups = new Map<string, string[]>();
  let short = 0, unmatched = 0;
  for (const it of items) {
    if (!it.held) continue;
    if (it.text === null) { unmatched++; continue; }
    const key = normalize(it.text);
    if ([...key].length < MIN_TEXT) { short++; continue; }
    groups.set(key, [...(groups.get(key) ?? []), it.id]);
  }
  const b = normalize(before), f = normalize(after);
  const blocked: string[] = [];
  for (const [key, ids] of groups) if (occurrences(f, key) > occurrences(b, key)) blocked.push(...ids);
  return { blocked: blocked.sort(), short, unmatched };
}

/** The file's text after a Write or an Edit, or null when the call is not one the gate reads (or the Edit cannot apply)
 *  Write・Edit の後の file の中身。門が読まない呼び出し（または当てられない Edit）なら null */
export function textAfter(tool: string, input: Rec, before: string | null): string | null {
  if (tool === "Write") return typeof input.content === "string" ? input.content : null;
  if (tool !== "Edit" || before === null) return null;
  const from = input.old_string, to = input.new_string;
  if (typeof from !== "string" || typeof to !== "string" || from === "") return null;
  //   Slices, not String.replace: a `$&` in new_string would otherwise be expanded ／ String.replace でなく切り貼り（new_string の `$&` が展開されないように）
  if (input.replace_all === true) return before.split(from).join(to);
  const i = before.indexOf(from);
  return i < 0 ? null : before.slice(0, i) + to + before.slice(i + from.length);
}

export interface Decision {
  decision: "allow" | "deny";
  rule: "not_write" | "not_applied" | "clear" | "held";
  ids?: string[];
  short?: number;
  unmatched?: number;
}

/** The gate's answer for one Write or Edit, given the file's text before the call (null when absent) and the items
 *  1 回の Write・Edit への門の答え。書く前の file の中身（無ければ null）と項目から */
export function judgeWrite(tool: string, input: Rec, before: string | null, items: Item[]): Decision {
  if (tool !== "Write" && tool !== "Edit") return { decision: "allow", rule: "not_write" };
  const after = textAfter(tool, input, before);
  if (after === null) return { decision: "allow", rule: "not_applied" };
  const { blocked, short, unmatched } = countRaised(before ?? "", after, items);
  if (blocked.length) return { decision: "deny", rule: "held", ids: blocked, short, unmatched };
  return { decision: "allow", rule: "clear", short, unmatched };
}
