// Judgment cards for analogies (G8-3, 2026-10-13; D-19 and the plain-writing skill).
// たとえの判定カード（G8-3、2026-10-13。D-19 と plain-writing のスキル）。
//
// A card holds one analogy and a person's answers on two axes: whether it conveys the point correctly (② correct), and whether it keeps
// the listener engaged (① engaging). The AI's answers are kept in a separate file, so an AI cannot overwrite a person's answer unnoticed.
// The cards themselves stay outside the repository (they can hold material not yet published); this part only checks and counts them.
// 1 枚に 1 つのたとえと、人の答えを 2 つの欄で持つ。② 正しく伝わるか、① 楽しく集中して聞けるか（利用者の 2 原則、10-13）。
// AI の答えは別の file に分ける（同じ行に混ぜると、人の答えを AI が書き換えても見分けられない。amate の G8-3）。
// カード自体は repo の外に置く（公開前の材料を含みうる）。この部品は検めて数えるだけ。

/** ② Does the analogy convey the point without getting in the way of a correct understanding ／ ② 正しい理解をじゃましない表現か */
export const CORRECT = ["妥当", "不十分", "判断できない"] as const;
/** ① Can the listener follow it with interest, even if it takes effort ／ ① 負担はあっても、楽しく集中して聞けるか */
export const ENGAGE = ["引き込まれる", "ふつう", "集中が切れる"] as const;
const REQUIRED = ["id", "date", "subject", "analogy", "reader", "convey"];
//   The person's answer and its reason and author come together, or not at all: a card without them is waiting for the person (G8-4)
//   人の答えと理由と答えた人は、そろって在るか、そろって無い。無いカードは人の答え待ち（G8-4）
const ANSWERED = ["answer", "reason", "answered_by"];
const AI_LISTS = ["not_conveyed", "misreadings", "imaging_split"];
const OPTIONAL = [...ANSWERED, ...AI_LISTS, "engage", "compared_with", "superseded_by", "finder", "note"];
const OPENING = ["を表現するのに比喩を使うと、『", "』となる"] as const;
/** The day the person started answering ① too (the two principles, 10-13) ／ ① も聞き始めた日（利用者の 2 原則、10-13） */
export const ENGAGE_FROM = "2026-10-13";

type Rec = Record<string, unknown>;
const text = (v: unknown) => typeof v === "string" && v.trim() !== "";

/** Problems in one card, as sentences (empty when valid). `ids` are the ids of all cards, for `compared_with`
 *  1 枚のカードの誤りを文で返す（正しければ空）。`ids` は全部のカードの id（compared_with のため） */
export function cardErrors(card: Rec, ids: Set<string>): string[] {
  const out: string[] = [];
  const missing = REQUIRED.filter((k) => !Object.hasOwn(card, k));
  if (missing.length) out.push(`欄が無い: ${missing.join(", ")}`);
  const unknown = Object.keys(card).filter((k) => !REQUIRED.includes(k) && !OPTIONAL.includes(k));
  if (unknown.length) out.push(`知らない欄: ${unknown.sort().join(", ")}`);
  const answered = ANSWERED.some((k) => Object.hasOwn(card, k));
  //   Waiting for the person: no answer, no reason, no author, no ① either (① is the person's answer too) (G8-4 design review)
  //   答え待ち: 答えも理由も答えた人も ① も無い（① も人の答え）。答えた人だけ在るカードは、答え待ちか写し忘れかを区別できない（G8-4 の設計の読み）
  if (!answered && Object.hasOwn(card, "engage")) out.push("答え待ちのカードに engage がある（① も人の答え。answer と一緒に書く）");
  const half = ANSWERED.filter((k) => !Object.hasOwn(card, k));
  if (answered && half.length) out.push(`人の答えの欄が欠けている: ${half.join(", ")}（answer・reason・answered_by はそろえて書く）`);
  //   Nested, not joined with &&, so that the mutation target keeps its text (G8-4a review) ／ && でまとめずに入れ子にしているのは、変異の的の字の並びを保つため（G8-4a の査読）
  if (Object.hasOwn(card, "answer")) {
    if (!CORRECT.includes(card.answer as (typeof CORRECT)[number])) out.push(`answer は ${CORRECT.join("／")} のどれか（いま ${JSON.stringify(card.answer)}）`);
  }
  //   ① is optional: the cards answered before 10-13 asked ② only ／ ① は任意。10-13 より前のカードは ② だけを聞いた
  if (Object.hasOwn(card, "engage") && !ENGAGE.includes(card.engage as (typeof ENGAGE)[number])) out.push(`engage は ${ENGAGE.join("／")} のどれか（いま ${JSON.stringify(card.engage)}）`);
  //   From 10-13 the person answers both axes, so a newer card without ① is a forgotten question (G8-3a review) ／ 10-13 からは 2 欄とも聞くので、① の無い新しいカードは聞き忘れ（G8-3a の査読）
  if (answered && card.engage === undefined && typeof card.date === "string" && card.date >= ENGAGE_FROM) out.push(`${ENGAGE_FROM} からのカードは engage が要る（① 楽しく集中して聞けるか）`);
  if (Object.hasOwn(card, "answered_by")) {
    if (card.answered_by !== "人") out.push("answer を書くのは人だけ（answered_by は「人」）");
  }
  const a = typeof card.analogy === "string" ? card.analogy : "";
  if (!(a.includes(OPENING[0]) && a.endsWith(OPENING[1]))) out.push("analogy は「〇〇を表現するのに比喩を使うと、『……』となる」の形");
  if (!text(card.convey)) out.push("convey（比喩で伝えたい事柄）が空");
  if (card.answer === "判断できない" && !text(card.reason)) out.push("判断できない ときは reason が要る");
  for (const k of AI_LISTS) if (Object.hasOwn(card, k) && !(Array.isArray(card[k]) && (card[k] as unknown[]).every((x) => typeof x === "string"))) out.push(`${k} は文字列の並び`);
  if (Object.hasOwn(card, "compared_with") && !(Array.isArray(card.compared_with) && card.compared_with.every((x) => typeof x === "string"))) out.push("compared_with は文字列の並び");
  for (const other of Array.isArray(card.compared_with) ? card.compared_with : []) if (!ids.has(other)) out.push(`compared_with が無いカードを指す: ${other}`);
  //   A card rewritten into a new one names it; only a card the person found lacking can be replaced (G8-4) ／ 書き直したカードは新しいカードを名指す。置き換えられるのは、人が足りないと判じたカードだけ（G8-4）
  if (Object.hasOwn(card, "superseded_by")) {
    const to = card.superseded_by;
    if (typeof to !== "string" || !ids.has(to) || to === card.id) out.push(`superseded_by は在るほかのカードの id（いま ${JSON.stringify(to)}）`);
    if (card.answer !== "不十分" && card.answer !== "判断できない") out.push("置き換えられるのは、不十分か判断できないと人が判じたカードだけ");
  }
  return out;
}

/** Problems across all cards: duplicate ids and each card's problems, prefixed with the card's line ／ 全部のカードの誤り（id の重なりと、各カードの誤り。行番号つき） */
export function checkCards(rows: Array<[number, Rec]>): string[] {
  const ids = rows.map(([, c]) => String(c.id));
  const seen = new Map<string, number>();
  for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
  const out = [...seen].filter(([, n]) => n > 1).map(([id]) => `id が重なる: ${id}`).sort();
  const all = new Set(ids);
  for (const [n, c] of rows) for (const e of cardErrors(c, all)) out.push(`${n} ${String(c.id ?? "?")}: ${e}`);
  out.push(...supersedeLoops(rows.map(([, c]) => c)));
  return out;
}

/** Replacements that come back around (A → B → A): the gate leaves a rewritten card out, so every card on a loop would drop out and its
 *  analogy pass with no card holding it (G8-4a review). A card pointing at itself is named by cardErrors
 *  置き換えの輪（A → B → A）。門は書き直したカードを数えから外すので、輪の上のカードはどれも外れ、たとえがどのカードにも止められずに通る
 *  （G8-4a の査読）。自分を指すカードは cardErrors が名指す */
export function supersedeLoops(cards: Rec[]): string[] {
  const next = new Map<string, string>();
  for (const c of cards) if (typeof c.superseded_by === "string" && c.superseded_by !== c.id) next.set(String(c.id), c.superseded_by);
  const named = new Set<string>(), out: string[] = [];
  for (const start of [...next.keys()].sort()) {
    const path: string[] = [];
    let at: string | undefined = start;
    while (at !== undefined && !path.includes(at) && !named.has(at)) { path.push(at); at = next.get(at); }
    if (at === undefined || named.has(at)) { for (const p of path) named.add(p); continue; }
    const loop = path.slice(path.indexOf(at));
    for (const p of path) named.add(p);
    out.push(`置き換えが輪になっている: ${[...loop, at].join(" → ")}`);
  }
  return out;
}

/** Ids of the cards the gate cannot trust: a card with an error, an id used twice, and a rewritten card whose chain of replacements never
 *  reaches a card that is not rewritten (a loop, the tail flowing into a loop, or a missing card). The gate holds these back whatever
 *  their answer says, so a ledger the check rejects does not let an analogy through (G8-4b review)
 *  門が信じられないカードの id。誤りのあるカード・重なった id・書き直しをたどっても書き直されていないカードに行き着かないカード
 *  （輪、輪に流れ込む尾、無いカード）。門はこれらを答えにかかわらず止める（検めで誤りになる台帳で、たとえが通らないように。G8-4b の査読） */
export function faultyCards(cards: Rec[]): Set<string> {
  const ids = cards.map((c) => String(c.id));
  const all = new Set(ids);
  const out = new Set(ids.filter((id, i) => ids.indexOf(id) !== i));
  for (const c of cards) if (cardErrors(c, all).length) out.add(String(c.id));
  const next = new Map<string, string>();
  for (const c of cards) if (typeof c.superseded_by === "string") next.set(String(c.id), c.superseded_by);
  for (const start of next.keys()) {
    const seen = new Set<string>();
    let at = start;
    while (next.has(at) && !seen.has(at)) { seen.add(at); at = next.get(at)!; }
    if (seen.has(at) || !all.has(at)) out.add(start);
  }
  return out;
}

export interface AxisTally {
  /** Per card: the person's answer, how many AI answers matched, how many there were, and their spread ／ カードごと: 人の答え・AI の一致の数・回数・内訳 */
  rows: Array<{ card: string; human: string; same: number; runs: number; spread: Record<string, number> }>;
  agree: number; total: number;
  /** Cards with a person's answer on this axis but no AI answer ／ この欄に人の答えがあるが、AI の判定が無いカード */
  unjudged: string[];
}

/** Count how far the AI's answers match the person's, on one axis (`answer` for ②, `engage` for ①). Cards without a person's answer on the axis are left out,
 *  and AI answers for such cards are named in `orphan`, not counted. An AI answer outside the axis's values is an error, returned in `bad`.
 *  1 つの欄（② は answer、① は engage）で、AI の答えが人の答えとどれだけ合うかを数える。その欄に人の答えが無いカードは外し、
 *  そのカードへの AI の答えは orphan に名指して数えない。欄の値に無い AI の答えは誤りとして bad に返す */
export function tallyAxis(cards: Rec[], judgments: Array<[number, Rec]>, axis: "answer" | "engage"): AxisTally & { orphan: string[]; unknown: string[]; bad: string[] } {
  const allowed: readonly string[] = axis === "answer" ? CORRECT : ENGAGE;
  const human = new Map(cards.filter((c) => typeof c[axis] === "string").map((c) => [String(c.id), String(c[axis])] as const));
  const got = new Map<string, string[]>();
  const orphan: string[] = [], unknown: string[] = [], bad: string[] = [];
  //   A card no card file has (a copied-wrong id) is told apart from a card without the person's answer on this axis: the old cards have no ①,
  //   so on ① the second kind is common and would hide the first (G8-3a review)
  //   台帳に無いカード（id の写し間違い）と、この欄に人の答えが無いカードを分ける。古いカードは ① を持たないので、① では後者が多く、前者が埋もれる（G8-3a の査読）
  const ids = new Set(cards.map((c) => String(c.id)));
  for (const [n, j] of judgments) {
    if (!Object.hasOwn(j, axis)) continue;
    if (!allowed.includes(j[axis] as string)) { bad.push(`${n}: ${axis} は ${allowed.join("／")} のどれか（いま ${JSON.stringify(j[axis])}）`); continue; }
    const card = String(j.card);
    if (!ids.has(card)) { unknown.push(card); continue; }
    if (!human.has(card)) { orphan.push(card); continue; }
    got.set(card, [...(got.get(card) ?? []), String(j[axis])]);
  }
  let agree = 0, total = 0;
  const rows = [...human.keys()].sort().map((card) => {
    const g = got.get(card) ?? [], h = human.get(card)!;
    const same = g.filter((x) => x === h).length;
    agree += same; total += g.length;
    const spread: Record<string, number> = {};
    for (const x of g) spread[x] = (spread[x] ?? 0) + 1;
    return { card, human: h, same, runs: g.length, spread };
  });
  return { rows, agree, total, unjudged: rows.filter((r) => r.runs === 0).map((r) => r.card), orphan: [...new Set(orphan)].sort(), unknown: [...new Set(unknown)].sort(), bad };
}

/** Problems in the AI's answers before counting: each line names a card and answers at least one axis. A line with neither (a misspelt field, say)
 *  would otherwise drop out of both counts silently and shrink the denominator (G8-3a review)
 *  数える前の AI の答えの誤り: 各行はカードを名指し、少なくとも 1 つの欄に答える。どちらも無い行（欄名の綴りの誤りなど）は、
 *  そのままでは両方の数えから黙って消え、分母を縮める（G8-3a の査読） */
export function judgmentErrors(judgments: Array<[number, Rec]>): string[] {
  const out: string[] = [];
  for (const [n, j] of judgments) {
    if (typeof j.card !== "string" || !j.card) out.push(`${n}: card（どのカードへの判定か）が無い`);
    if (!Object.hasOwn(j, "answer") && !Object.hasOwn(j, "engage")) out.push(`${n}: answer も engage も無い（どちらの欄の判定か分からない）`);
  }
  return out;
}
