// The record of taking or dropping a candidate (G4-3, 2026-10-10; D-21).
// 候補の採否の記録（G4-3、2026-10-10。D-21）。
//
// A candidate that was promoted names where it went (`resolved_to`: an id in one of the kind tables, or a promise card), and that place
// must exist; when it went into a promise card, the card must be active and have at least one target in the mutation ledger (a card
// with a target is put to the mutation test: a narrowed run hits the targets it selects, a full run hits them all). A candidate that was dropped says why in one line (`why`), and may name the existing item it fell into.
// Nothing is guessed from the prose of `note`: the machine reads the two fields only.
// 昇格した候補は行き先（`resolved_to`: 種別の表のどれかの ID か、約束カード）を書き、その行き先は在ること。約束カードへ行ったなら、
// カードは現役で、変異の台帳に的を 1 本以上持つこと（的を持つカードは変異試験に掛かる。差分の回は選ばれた的だけ、全件の回はすべての的を当てる）。破棄した候補は理由を 1 行（`why`）書き、落ちた先の既存の
// 項目を書いてもよい。`note` の散文からは推し量らない。機械が読むのはこの 2 つの欄だけ。

type Table = Record<string, Record<string, unknown>>;
const ids = (t: Table) => Object.keys(t).filter((k) => !k.startsWith("_"));

export interface Ledgers {
  /** Every kind table, by kind name (from kinds.json) ／ 種別ごとの表（kinds.json から） */
  tables: Record<string, Table>;
  /** The promise cards ／ 約束カード */
  promises: Table;
  /** Promise cards that have at least one target in the mutation ledger ／ 変異の台帳に的を 1 本以上持つ約束カード */
  targeted: Set<string>;
}

/** The problems in the record of taking or dropping candidates. `candKind` is the kind that holds the candidates themselves
 *  候補の採否の記録の食い違い。`candKind` は候補そのものを持つ種別 */
export function checkResolutions(cands: Table, led: Ledgers, candKind = "candidate", open = "candidate", promoted = "promoted", dropped = "dropped"): string[] {
  const problems: string[] = [];
  //   Where an id lives. A candidate's own id is skipped in the candidate table (E7 was a candidate and is now a point under the same id)
  //   ID の在りか。候補の表では自分の ID を飛ばす（E7 は候補だったものが、同じ ID のまま強制点になった）
  const where = (t: string, self: string): string | undefined => {
    if (Object.hasOwn(led.promises, t) && !t.startsWith("_")) return "promise";
    for (const [kind, tab] of Object.entries(led.tables)) {
      if (kind === candKind && t === self) continue;
      if (Object.hasOwn(tab, t) && !t.startsWith("_")) return kind;
    }
    return undefined;
  };
  for (const id of ids(cands)) {
    const c = cands[id];
    const state = String(c.state ?? "");
    if (state === open) continue;
    const to = c.resolved_to === undefined ? [] : (Array.isArray(c.resolved_to) ? c.resolved_to : [c.resolved_to]).map(String);
    for (const t of to) if (!where(t, id)) problems.push(`${id}: resolved_to ${t} (not found)`);
    if (state === promoted) {
      if (to.length === 0) problems.push(`${id}: promoted without resolved_to`);
      for (const t of to) {
        const kind = where(t, id);
        //   Promotion leaves the candidate table: going into another candidate is folding, not promotion ／ 昇格は候補の表から出ること。別の候補へ移るのは畳むことで、昇格ではない
        if (kind === candKind) problems.push(`${id}: promoted into the candidate ${t}`);
        if (kind !== "promise") continue;
        const card = led.promises[t];
        if (card.state !== "active") problems.push(`${id}: ${t} is not active`);
        else if (!led.targeted.has(t)) problems.push(`${id}: ${t} has no target`);
      }
    } else if (state === dropped) {
      if (!String(c.why ?? "").trim()) problems.push(`${id}: dropped without why`);
    }
  }
  return problems;
}
