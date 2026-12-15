// Counting what a drafter wrote against what a person wrote (G4-4, 2026-10-12; D-19).
// 下書きの読み手が書いたものを、人が書いたものと突き合わせて数える（G4-4、2026-10-12。D-19）。
//
// The judging of "same meaning" is not done here: a clusterer body groups the drafts and the human items with their sources hidden, and this
// part only counts the groups it returns. What this part checks by itself is that every quoted line exists in the material given to the drafter.
// 「同じ意味か」の判定はここではしない。突き合わせの体が出所を伏せて下書きと人の項目をまとめ、この部品はその組を数えるだけ。
// この部品が自分で確かめるのは、下書きが引いた行が、読み手に渡した材料に実在することだけ。

export interface Evidence { file: string; line: number; quote: string }
export interface DraftItem { id: string; evidence?: Evidence[]; needs_run?: boolean }

const squash = (s: string) => s.replace(/\s+/g, "");
/** The shortest quote counted as evidence (whitespace removed), or the whole line when the line is shorter: one character such as "D" is on almost every COBOL line
 *  根拠と数える引用の最短の字数（空白を除く）。行がそれより短ければ行の全部。"D" のような 1 字は COBOL のたいていの行に在る（G4-4b-2 の査読） */
export const MIN_QUOTE = 8;

/** Quotes that are not in the material: the line is out of range, the quoted text is not on that line (whitespace ignored), or the quote is too short to tell lines apart
 *  材料に無い引用: 行が範囲の外か、引いた字がその行に無い（空白は無視する）か、行を見分けられないほど短い */
export function checkEvidence(items: DraftItem[], sources: Record<string, string[]>): string[] {
  const problems: string[] = [];
  for (const it of items) {
    const ev = it.evidence ?? [];
    if (ev.length === 0) problems.push(`${it.id}: no evidence`);
    for (const e of ev) {
      const lines = Object.hasOwn(sources, e.file) ? sources[e.file] : undefined;
      if (!lines) { problems.push(`${it.id}: ${e.file} (not in the material)`); continue; }
      if (!Number.isInteger(e.line) || e.line < 1 || e.line > lines.length) { problems.push(`${it.id}: ${e.file}:${e.line} (out of range)`); continue; }
      const q = squash(e.quote ?? ""), line = squash(lines[e.line - 1]);
      if (!q || !line.includes(q)) problems.push(`${it.id}: ${e.file}:${e.line} (quote not on the line)`);
      else if (q.length < Math.min(MIN_QUOTE, line.length)) problems.push(`${it.id}: ${e.file}:${e.line} (quote too short)`);
    }
  }
  return problems;
}

export interface Member { source: string; id: string }

export interface Screened {
  /** The groups with only the known items, each item in one group ／ 知っている項目だけを残した組（各項目は 1 つの組だけ） */
  groups: Member[][];
  /** Members that are neither a checked draft item nor a human item: a copied-wrong or invented ID ／ 検めを通った下書きにも人の項目にも無い（写し間違いか作った ID） */
  unknown: Member[];
  /** Members whose quotes failed the check: dropped before counting ／ 引用の検めで落ちた項目（数える前に外す） */
  excluded: Member[];
  /** Known items put in more than one group: taken out of every group, since either placing would be a guess ／ 2 つ以上の組に入った項目（どちらに数えても推測なので、全部の組から外す） */
  repeated: Member[];
  /** Known items in no group: they would otherwise drop out of the count silently ／ どの組にも居ない項目（名指さないと黙って数えから消える） */
  unplaced: Member[];
  /** The sides of each kept group (same order as `groups`), screened like the groups; undefined when the clusterer gave none
   *  残した組ごとの側（`groups` と同じ順）。組と同じく検める。突き合わせの体が側を返さなかった組は undefined */
  sides: (Member[][] | undefined)[];
}

/** Check the clusterer's groups before counting: every member must be a known item (`known`), and every known item must sit in exactly one group.
 *  Members in `excluded` (quotes not in the material) are taken out; what is unknown, repeated or unplaced is taken out or named, never counted as found.
 *  数える前に突き合わせの体の組を検める: 各項目は知っている項目（`known`）であること、知っている項目はちょうど 1 つの組に居ること。
 *  `excluded`（材料に無い字を引いた項目）は外す。知らない・重なった・どこにも居ない項目は外すか名指し、拾われたとは数えない（G4-4b-2 の査読） */
export function screenGroups(groups: Member[][], known: Member[], excluded: Member[] = [], sides: (Member[][] | undefined)[] = []): Screened {
  const key = (m: Member) => `${m.source}\u0000${m.id}`;
  const knownMap = new Map(known.map((m) => [key(m), m] as const));
  const excludedKeys = new Set(excluded.map(key));
  const seen = new Map<string, number>();
  const unknown: Member[] = [], dropped: Member[] = [];
  for (const g of groups) for (const m of g) {
    const k = key(m);
    if (excludedKeys.has(k)) { dropped.push(m); continue; }
    if (!knownMap.has(k)) { unknown.push(m); continue; }
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const repeated = [...knownMap.values()].filter((m) => (seen.get(key(m)) ?? 0) > 1);
  const unplaced = [...knownMap.values()].filter((m) => !seen.has(key(m)));
  const twice = new Set(repeated.map(key));
  const keep = (m: Member) => knownMap.has(key(m)) && !excludedKeys.has(key(m)) && !twice.has(key(m));
  //   Sides travel with their group: dropping empty groups shifts the order, so they cannot be matched by position afterwards (G4-4b-3 review)
  //   側は組と一緒に運ぶ。空の組を落とすと並びがずれるので、後から並びの番号で結べない（G4-4b-3 の査読）
  const pairs = groups.map((g, i) => ({ g: g.filter(keep), s: sides[i]?.map((side) => side.filter(keep)).filter((side) => side.length) })).filter((x) => x.g.length);
  return { groups: pairs.map((x) => x.g), unknown, excluded: dropped, repeated, unplaced, sides: pairs.map((x) => x.s) };
}

export interface MatchCount {
  /** Human items that some drafter's item joined ／ 下書きのどれかと同じ組に入った人の項目 */
  found: string[];
  /** Human items no drafter found ／ どの下書きも拾わなかった人の項目 */
  missed: string[];
  /** Groups of drafts with no human item: new candidates ／ 人の項目の無い下書きの組（新しい候補） */
  fresh: Member[][];
  /** Of `fresh`, the groups that every drafter joined on one side ／ `fresh` のうち、読み手が全員同じ側に入った組 */
  agreed: Member[][];
  /** Human items whose group has drafters only on the other side: the drafters said the opposite, which is not finding the item
   *  組に読み手は居るが、どれも人と逆の側に居る人の項目。逆のことを言ったので、拾ったとは数えない（G4-4b-3 の査読） */
  opposite: string[];
  /** Of the groups every drafter joined, those where the drafters stand on different sides: not agreement
   *  読み手が全員入ったが、側が分かれた組。一致とは数えない（G4-4b-3 の査読） */
  split: Member[][];
}

/** The side a member stands on: its index in `sides`, or -1 for the members no side names (they form one more side together)
 *  項目の立つ側: `sides` の中の番号。どの側にも書かれていない項目は -1（それらで 1 つの側とする） */
const sideOf = (sides: Member[][] | undefined, m: Member) => sides?.findIndex((s) => s.some((x) => x.source === m.source && x.id === m.id)) ?? -1;

/** Count the groups a clusterer returned. `human` is the source name of the human items, `readers` the drafters' source names.
 *  `sides` (same order as `groups`) splits a group whose members say opposite things about the same subject; a human item is found only by a drafter on its side.
 *  突き合わせの体が返した組を数える。`human` は人の項目の出所の名前、`readers` は読み手の出所の名前。
 *  `sides`（`groups` と同じ順）は、同じ対象について逆のことを言う項目を組の中で分ける。人の項目は、同じ側の読み手にだけ拾われる（G4-4b-3 の査読） */
export function countMatches(groups: Member[][], human: string, humanIds: string[], readers: string[], sides: (Member[][] | undefined)[] = []): MatchCount {
  const found = new Set<string>(), opposite = new Set<string>();
  const fresh: Member[][] = [], split: Member[][] = [];
  groups.forEach((g, i) => {
    const hs = g.filter((m) => m.source === human);
    const rs = g.filter((m) => readers.includes(m.source));
    for (const h of hs) {
      if (rs.some((r) => sideOf(sides[i], r) === sideOf(sides[i], h))) found.add(h.id);
      else if (rs.length) opposite.add(h.id);
    }
    if (hs.length || !rs.length) return;
    fresh.push(g);
    if (readers.every((r) => g.some((m) => m.source === r)) && !rs.every((r) => sideOf(sides[i], r) === sideOf(sides[i], rs[0]))) split.push(g);
  });
  //   An item found on its side in one group and opposite in another counts as found ／ ある組で同じ側に拾われ、別の組で逆向きなら、拾ったと数える
  const agreed = fresh.filter((g) => readers.every((r) => g.some((m) => m.source === r)) && !split.includes(g));
  return { found: humanIds.filter((h) => found.has(h)), missed: humanIds.filter((h) => !found.has(h) && !opposite.has(h)),
    fresh, agreed, opposite: humanIds.filter((h) => opposite.has(h) && !found.has(h)), split };
}

export interface PairAgreement {
  pairsA: number; pairsB: number; common: number; jaccard: number; catchAll: number;
  /** Items compared (in both), and the items only one grouping has: left out of the pairs, so a grouping that drops items does not look like agreement
   *  比べた項目の数（両方に在る）と、片方にしか無い項目。対から外すので、項目を落とした分け方が一致に見えないよう名指す（G4-4b-2 の査読） */
  compared: number; onlyA: string[]; onlyB: string[];
}

/** How far two ways of grouping the same items agree: the pairs of items put in one group, compared as sets (Jaccard; NaN when neither has a pair).
 *  Items in a catch-all group (`catchAll`, e.g. "other") make no pairs, since one big group alone would push the agreement up; they are counted apart.
 *  同じ項目の 2 つの分け方がどれだけ一致するか: 同じ組に入った項目の対を集合として比べる（Jaccard。どちらにも対が無ければ NaN）。
 *  受け皿の組（`catchAll`、たとえば「その他」）の項目は対を作らない（大きな組 1 つだけで一致が高く見えるため）。別に数える */
export function pairAgreement(a: Record<string, string>, b: Record<string, string>, catchAll: string[] = []): PairAgreement {
  const items = Object.keys(a).filter((k) => Object.hasOwn(b, k)).sort();
  const pairs = (m: Record<string, string>) => {
    const s = new Set<string>();
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const x = m[items[i]], y = m[items[j]];
      if (x === y && !catchAll.includes(x)) s.add(`${items[i]}\u0000${items[j]}`);
    }
    return s;
  };
  const pa = pairs(a), pb = pairs(b);
  let common = 0;
  for (const p of pa) if (pb.has(p)) common++;
  const union = pa.size + pb.size - common;
  const caught = items.filter((k) => catchAll.includes(a[k]) || catchAll.includes(b[k])).length;
  const onlyA = Object.keys(a).filter((k) => !Object.hasOwn(b, k)).sort(), onlyB = Object.keys(b).filter((k) => !Object.hasOwn(a, k)).sort();
  return { pairsA: pa.size, pairsB: pb.size, common, jaccard: union ? common / union : NaN, catchAll: caught, compared: items.length, onlyA, onlyB };
}
