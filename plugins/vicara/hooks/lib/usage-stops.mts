// usage-stops.mts — the work each stage of the week's usage stops, and the only shape of an allocation that is written or shown
// usage-stops.mts —— 使用量の段ごとに止める仕事と、書いてよい・見せてよい割り当ての形
//
//   scripts/usage_plan.mts checks an allocation with it before writing plan.json, and the gate usage-note checks again before showing it: the
//   text goes into every conversation, so a line in it must not be able to look like a rule of the table (review, 2026-12-26).
//   scripts/usage_plan.mts が plan.json を書く前に、門 usage-note が見せる前に、同じ検査をする。割り当ての字は全部の会話に入るので、
//   表の決まりに見える行を作れないようにする（2026-12-26 の査読）。
//   Not bound: what a name in `first` says; it is shown as a quoted name / 縛れていないもの: `first` の名前の中身。かぎかっこの名前として見せる
export type Alloc = Record<string, { share: number; first: string[]; stop: string[] }>;

/** What each stage stops, added to the stages below it / 段ごとに止める仕事。下の段の分も含む */
export const STOPS: Record<string, { stage: number; ja: string; en: string }> = {
  trials: { stage: 1, ja: "作法と体の行を抜く試し", en: "trials that cut lines from manners and bodies" },
  "model-compare": { stage: 1, ja: "モデルの比べ", en: "comparing models" },
  "old-records": { stage: 1, ja: "過去の記録の大きな読み直し", en: "large re-reads of old records" },
  "optional-fixes": { stage: 2, ja: "任意の直し", en: "optional fixes" },
  "new-work": { stage: 3, ja: "新しい仕事", en: "new work" },
};

const words = (x: unknown): string[] | null =>
  (Array.isArray(x) && x.length <= 5 && x.every((s) => typeof s === "string" && /^[^\p{C}\p{Zl}\p{Zp}「」]{1,40}$/u.test(s) && s.trim()) ? x as string[] : null);

/** The allocation, or the reason it is refused / 割り当て。断るときは理由の文 */
export function allocation(raw: unknown, stage: number): Alloc | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "the allocation is not an object / 割り当てが object でない";
  const out: Alloc = {};
  let sum = 0;
  for (const [name, v] of Object.entries(raw as Record<string, any>)) {
    if (!/^[\w-]{1,30}$/.test(name)) return "a session name is 1 to 30 of A-Z a-z 0-9 _ - / 会話の名は英数字・_・- の 1〜30 字";
    const share = v?.share, first = words(v?.first ?? []), stop = words(v?.stop ?? []);
    if (typeof share !== "number" || !(share >= 1 && share <= 100)) return `${name}: share must be 1 to 100 / share は 1〜100`;
    if (!first || !stop) return `${name}: first and stop hold up to 5 names of 1 to 40 characters / first と stop は 1〜40 字の名前を 5 つまで`;
    const beyond = stop.filter((s) => !Object.hasOwn(STOPS, s) || STOPS[s].stage > stage);
    if (beyond.length) return `${name}: stage ${stage} does not stop / 段 ${stage} の表に無い: ${beyond.join(", ")}`;
    sum += share;
    out[name] = { share, first, stop };
  }
  return sum > 100 ? `shares add up to ${sum} / share の合計が ${sum}` : out;
}
