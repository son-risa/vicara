// The promise report: from the ledger and the run records, the table of checks × mutations and the three named findings (2026-10-06; step 1 of the
// plan for the patent outline's claims that ratchet did not yet do).
// 約束の報告: 台帳と走行の記録から、検査 × 壊し方の表と 3 種の名指しを作る（2026-10-06。骨子に書いたが ratchet が動かしていなかったことの計画の 1 番）。
//
//   dead       a check every mutation aiming at it leaves green (its latest result is not_red), so it asserts nothing
//              狙う壊し方がどれも赤くならない検査（最新の結果が not_red）。何も主張していない
//   retired    a declared check id no mutation aims at (on amate's ledger, which can declare checks with no mutation, this is "a check with no
//              mutation"; on ratchet's own ledger it is a retired id, as below; the report's wording covers both). The ledger's tests.json is built from the mutations' aims and never drops an id,
//              so these are retired aims (renamed or removed checks), not "checks with no mutation": checks no mutation ever aimed at are not in this
//              table at all (finding those needs the contract test's own list of check names; ratchetreview review, 10-06)
//              狙う的が無くなった宣言の検査の番号。台帳の tests.json は的の狙いから作り、番号を消さないので、これは退いた狙い（名前を変えた・外した検査）で、
//              「壊し方の無い検査」ではない。一度も狙われなかった検査はこの表に現れない（それを名指すには契約試験の検査の名前の一覧と照らす。ratchetreview の査読、10-06）
//   overlap    a mutation that turned its aim red and other declared checks red too (collateral is counted among declared checks only; red outside the
//              declaration is not seen). "certain" only when the run went to the end with the whole script
//              (not stopped early, not the short script, and the record marks early stops); otherwise the collateral is a lower bound
//              狙いに加えて、ほかの検査も赤くした壊し方。最後まで丸ごと走った回（早止めでも短い台本でもなく、記録が早止めを書く版）だけ「確か」。
//              ほかは巻き添えが下限
//   missing    an unaimed probe (outside interference, not aimed at any promise) no check reacts to: the missing promise
//   silentAimed a mutation aimed at a promise that no check reacts to: usually its aim is dead (a dead candidate), so it is kept apart from missing
//              "No check reacts" = not red, no declared collateral, ran to the end with the whole script, and the child's exit code is 0 (a check outside the
//              declaration that fails makes it non-zero; ratchetreview review)
//   missing    約束を狙わない抜き打ち（外からの妨げ）で、どの検査も反応しない壊し方: 足りない約束
//   silentAimed 約束を狙った壊し方で、どの検査も反応しないもの: 多くは狙いの検査が死んでいる側（死んだ検査の候補）なので、missing と分ける
//              「どの検査も反応しない」＝赤くない・宣言の巻き添え無し・最後まで丸ごと走った・子の終了値が 0（宣言の外の検査が落ちれば 0 でない。ratchetreview の査読）
//
// Only the generic runner's records are read (they carry check ids). The newest row per mutation key is used; keys with no row are "unrecorded".
// 汎用の走らせ役の記録だけを読む（検査の id を持つ）。的の鍵ごとに最も新しい行を使い、行の無い鍵は「記録が無い」とする。
import { msg } from "./messages.ts";
import { part } from "./mutation-parts.ts";

export interface Row { key?: string | null; result?: string; sliced?: boolean; broke?: boolean; landed?: boolean | null; hit?: boolean | null;
  expect_red_ids?: string[]; collateral_ids?: string[]; rc?: number | null }
export interface Rec { finished_at?: string; early_marked?: boolean; head?: string | null; targets?: Row[] }
export interface Mut { key?: string; expect_red: string[]; unaimed?: boolean; equivalent?: unknown }

export interface Report {
  checks: number; mutations: number; recorded: number; unrecorded: string[];
  dead: { id: string; name: string; targets: number; heads: (string | null)[] }[];
  retired: string[];
  /** `head`: the version a whole row was measured on, when the overlap comes from it (it may be older than the newest row) ／
   *  `head`: 丸ごとの行から出した重なりなら、その行を測った版（最も新しい行より古いことがある） */
  overlap: { key: string; aim: string[]; collateral: string[]; certain: boolean; head?: string | null }[];
  missing: { key: string }[];
  silentAimed: { key: string }[];
  unaimed: number;
  /** Mutations declared equivalent with a row; red = the declaration is wrong (G3-3) ／ 意味の同じ変異と宣言した、記録のある壊し方。red は宣言の誤り（G3-3） */
  equivalent: { key: string; red: boolean }[];
}

/** The newest row per key across records (by finished_at, then input order) ／ 記録を通して鍵ごとに最も新しい行（finished_at の順、同じなら渡した順） */
export function newestRows(records: Rec[]): Map<string, { row: Row; earlyMarked: boolean; head: string | null }> {
  const out = new Map<string, { row: Row; earlyMarked: boolean; head: string | null; at: string }>();
  for (const r of records) {
    const at = r.finished_at ?? "";
    for (const t of r.targets ?? []) {
      if (!t.key) continue;
      const prev = out.get(t.key);
      if (!prev || at >= prev.at) out.set(t.key, { row: t, earlyMarked: r.early_marked === true, head: r.head ?? null, at });
    }
  }
  return new Map([...out].map(([k, v]) => [k, { row: v.row, earlyMarked: v.earlyMarked, head: v.head }]));
}

export function buildReport(tests: Record<string, { name: string } | string[]>, muts: Mut[], records: Rec[]): Report {
  const ids = Object.keys(tests).filter((k) => !k.startsWith("_"));
  const rows = newestRows(records);
  //   The newest whole row per key (2026-11-16, the idle check's whole-run grading): a later short-script or early-stopped row must not
  //   hide the collateral a whole run counted in full, so the overlap reads this row when there is one
  //   鍵ごとに最も新しい丸ごとの行（2026-11-16、点検の全員で採点）。後の短い台本・早止めの行が、丸ごとで全部数えた巻き添えを隠さないよう、
  //   重なりはこの行があればこちらを読む
  //   Only decided rows (red, not_exact, not_red): a died or unjudged row says nothing about collateral (2026-11-16, review)
  //   判定のついた行だけ（red・not_exact・not_red）。died・unjudged の行は巻き添えについて何も言わない（2026-11-16、査読）
  const wholeRows = newestRows(records.map((r) => ({ ...r, targets: r.early_marked === true
    ? (r.targets ?? []).filter((t) => t.broke !== true && t.sliced !== true && ["red", "not_exact", "not_red"].includes(t.result as string)) : [] })));
  const keys = muts.map((m) => m.key).filter((k): k is string => !!k);
  const unrecorded = keys.filter((k) => !rows.has(k));
  const { equivalentBroke, isEquivalent } = part("ledger");
  const byCheck = new Map<string, string[]>();
  //   A mutation declared equivalent is not a way to break anything, so it does not make a check dead or alive (G3-3)
  //   意味の同じ変異と宣言した壊し方は何も壊さないので、検査を死んだとも生きているとも決めない（G3-3）
  for (const m of muts) for (const id of m.expect_red) if (m.key && !isEquivalent(m)) byCheck.set(id, [...(byCheck.get(id) ?? []), m.key]);
  const dead = [...byCheck].filter(([, ks]) => {
    const seen = ks.map((k) => rows.get(k)?.row.result).filter((x): x is string => !!x);
    return seen.length > 0 && seen.length === ks.length && seen.every((x) => x === "not_red");
    //   heads: the versions the newest rows were measured on, so a check fixed since then reads as "dead on that version" (ratchetreview review)
    //   heads: 最新の行を測った版。その後に直した検査は「その版で死んでいた」と読める（ratchetreview の査読）
  }).map(([id, ks]) => ({ id, name: (tests[id] as { name?: string } | undefined)?.name ?? id, targets: ks.length,
    heads: [...new Set(ks.map((k) => rows.get(k)?.head ?? null))] }));
  const retired = ids.filter((id) => !byCheck.has(id));
  const overlap: Report["overlap"] = [];
  const missing: Report["missing"] = [];
  const silentAimed: Report["silentAimed"] = [];
  const equivalent: Report["equivalent"] = [];
  for (const m of muts) {
    const got = m.key ? rows.get(m.key) : undefined;
    if (!got || !m.key) continue;
    if (isEquivalent(m)) { equivalent.push({ key: m.key, red: equivalentBroke(m, got.row.result) }); continue; }
    const { row, earlyMarked } = got;
    const whole = earlyMarked && row.broke !== true && row.sliced !== true;
    const coll = row.collateral_ids ?? [];
    //   The whole row is used only while the newest row still breaks the aim (red or not_exact); once the newest row is not red, an old
    //   whole row must not keep reporting an overlap. The overlap carries the whole row's version (2026-11-16, review)
    //   丸ごとの行を使うのは、最も新しい行がまだ狙いを赤くしている（red・not_exact）間だけ。最も新しい行が赤でなくなったら、古い丸ごとの行から
    //   重なりを出し続けない。重なりには丸ごとの行を測った版を添える（2026-11-16、査読）
    const wr = wholeRows.get(m.key);
    const w = wr && (row.result === "red" || row.result === "not_exact") ? wr.row : undefined;
    if (w) {
      const wc = w.collateral_ids ?? [];
      if ((w.result === "red" || w.result === "not_exact") && wc.length) overlap.push({ key: m.key, aim: m.expect_red, collateral: wc, certain: true, head: wr!.head });
    } else if ((row.result === "red" || row.result === "not_exact") && coll.length) {
      overlap.push({ key: m.key, aim: m.expect_red, collateral: coll, certain: whole });
    }
    if (row.landed === true && row.hit === false && coll.length === 0 && whole && row.rc === 0 && row.result === "not_red") (m.unaimed === true ? missing : silentAimed).push({ key: m.key });
  }
  return { checks: ids.length, mutations: keys.length, recorded: keys.length - unrecorded.length, unrecorded, dead, retired, overlap, missing, silentAimed,
    unaimed: muts.filter((m) => m.unaimed === true).length, equivalent };
}

// ---- Findings per promise (G2-1, 2026-10-09: the unit of naming moves from the check to the promise) ----
// ---- 約束ごとの名指し（G2-1、2026-10-09: 名指しの単位を検査から約束へ）----
//
//   effective   at least one mutation aiming at the promise turned its aim red (red or not_exact)
//   dead        mutations aim at it, all of them have a row, and every row is not_red
//   unmeasured  otherwise: some aiming mutation has no row, or a row is unjudged, died or unlanded (not a measurement)
//   no_target   no mutation aims at it (the card's `no_target` gives the reason)
//   反応する（effective）       狙う的のうち 1 本以上が、狙いの検査を赤くした（red か not_exact）
//   反応しない（dead）          狙う的があり、どれも記録があり、どの行も not_red
//   まだ試していない（unmeasured） それ以外: 記録の無い的が残る、または unjudged・died・unlanded の行がある（測りではない）
//   壊し方をまだ作っていない（no_target） 狙う的が 0 本（カードの `no_target` が理由）
//   人が読む名前は「効く」を使わない（「役に立つ」と逆に読まれる。利用者の決め、2026-10-10）。機械が読む値は英語のまま
//
// A check is traced back to promises by the check declaration's `promises` (amate's ledger), else by the cards whose `check` is part of the
// check's name (ratchet's ledger; the contract test pins each card's check to exactly one name). A collateral check that traces to no promise
// is counted as "a check with no promise". Overlaps between promises: a mutation aiming at promise A that also turned a check of promise B red.
// 検査から約束へは、検査の宣言の `promises`（amate の台帳）、無ければ `check` を名前に含むカード（ratchet の台帳。契約試験が名前のちょうど 1 本を縛る）で引く。
// どの約束にも引けない巻き添えの検査は「約束の無い検査」として数える。約束 × 約束の重なり: 約束 A を狙う的が、約束 B の検査も赤くした組。

export type PromiseVerdict = "effective" | "dead" | "unmeasured" | "no_target";
export interface PromiseRow { id: string; state: string; text: string; targets: number; recorded: number; red: number;
  verdict: PromiseVerdict | null; heads: (string | null)[]; no_target?: string }
export interface PromisePair { from: string; to: string; mutations: number; certain: number; intended: boolean }
export interface PromiseReport { promises: PromiseRow[]; pairs: PromisePair[]; orphanCollateral: string[]; untraced: string[] }

/** Which promises each check states ／ 検査ごとに、言い表す約束 */
export function checkPromises(tests: Record<string, unknown>, cards: Record<string, unknown>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const list = Object.entries(cards).filter(([k, c]) => !k.startsWith("_") && typeof c === "object" && c !== null) as [string, { check?: unknown }][];
  for (const [id, t] of Object.entries(tests)) {
    if (id.startsWith("_") || typeof t !== "object" || t === null || Array.isArray(t)) continue;
    const decl = (t as { promises?: unknown }).promises;
    if (Array.isArray(decl)) { out.set(id, decl.filter((p): p is string => typeof p === "string")); continue; }
    const name = String((t as { name?: unknown }).name ?? "").replace(/\*\*/g, "");
    const hit = list.filter(([, c]) => typeof c.check === "string" && c.check.trim() !== "" && name.includes(c.check)).map(([k]) => k);
    if (hit.length) out.set(id, hit);
  }
  return out;
}

export function buildPromiseReport(tests: Record<string, unknown>, muts: (Mut & { promise?: string })[], cards: Record<string, unknown>, records: Rec[]): PromiseReport {
  const rows = newestRows(records);
  const { isEquivalent } = part("ledger");
  const byCheck = checkPromises(tests, cards);
  const ids = Object.keys(cards).filter((k) => !k.startsWith("_"));
  const promises: PromiseRow[] = [];
  for (const id of ids) {
    const c = cards[id] as { state?: string; text?: string; ja?: string; en?: string; detail?: string; no_target?: string };
    const aimed = muts.filter((m) => m.promise === id && m.key && !isEquivalent(m));
    const got = aimed.map((m) => rows.get(m.key as string)?.row).filter((r): r is Row => !!r);
    const red = got.filter((r) => r.result === "red" || r.result === "not_exact").length;
    //   Dead only when every aiming mutation has a row and every row is not_red, as buildReport's dead: unjudged, died or unlanded rows are
    //   not measurements, so the promise is unmeasured (ratchetreview review of G2-1)
    //   反応しない（dead）のは、狙う的がどれも記録を持ち、どの行も not_red のときだけ（buildReport の dead と同じ）。unjudged・died・unlanded の行は
    //   測りではないので、まだ試していない（G2-1 の ratchetreview の査読）
    const allNotRed = got.length === aimed.length && got.every((r) => r.result === "not_red");
    const verdict: PromiseVerdict | null = c.state !== "active" ? null
      : aimed.length === 0 ? "no_target"
      : red > 0 ? "effective"
      : allNotRed ? "dead" : "unmeasured";
    //   heads: the versions the newest rows were measured on ／ heads: 最新の行を測った版
    const heads = [...new Set(aimed.map((m) => rows.get(m.key as string)).filter((g) => !!g).map((g) => g!.head))];
    //   The card shows ja first, then text, then en (the ledger standard of 2026-12-16) ／ カードの文は ja・text・en の順に探す（2026-12-16 の台帳の標準）
    //   A card with no text names its requirement detail instead (2026-12-12: req-tools' cards carry only `detail`, RD-n, since #408) /
    //   文の無い札は要件の詳細の番号を出す（req-tools の札は #408 から `detail` だけ）
    //   The first field that is not empty (an empty ja must not blank the card; review F3 of 12-16) ／ 空でない最初の欄（空の ja でカードを空にしない。12-16 の査読 F3）
    const shown = [c.ja, c.text, c.en, c.detail].find((v) => typeof v === "string" && v.trim() !== "");
    promises.push({ id, state: String(c.state ?? ""), text: String(shown ?? ""), targets: aimed.length, recorded: got.length, red, verdict, heads,
      ...(aimed.length === 0 && typeof c.no_target === "string" ? { no_target: c.no_target } : {}) });
  }
  const pairs = new Map<string, PromisePair>();
  const orphan = new Set<string>();
  //   Intended overlaps declared on either card (G2-3; the pair is unordered) ／ どちらかのカードが宣言した意図した重なり（G2-3。組に向きは無い）
  const said = (a: string, b: string) => {
    const o = (cards[a] as { overlaps?: unknown } | undefined)?.overlaps;
    return Array.isArray(o) && o.some((x) => typeof x === "object" && x !== null && (x as { with?: unknown }).with === b);
  };
  const declared = (a: string, b: string) => said(a, b) || said(b, a);
  for (const m of muts) {
    if (!m.key || !m.promise || isEquivalent(m)) continue;
    const got = rows.get(m.key);
    if (!got) continue;
    const { row, earlyMarked } = got;
    if (!(row.result === "red" || row.result === "not_exact")) continue;
    const wholeRun = earlyMarked && row.broke !== true && row.sliced !== true;
    const to = new Set<string>();
    for (const cid of row.collateral_ids ?? []) {
      const ps = byCheck.get(cid);
      if (!ps || ps.length === 0) { orphan.add(cid); continue; }
      for (const p of ps) if (p !== m.promise) to.add(p);
    }
    for (const p of to) {
      const k = `${m.promise}\u0000${p}`;
      const prev = pairs.get(k) ?? { from: m.promise, to: p, mutations: 0, certain: 0, intended: declared(m.promise, p) };
      prev.mutations += 1; if (wholeRun) prev.certain += 1;
      pairs.set(k, prev);
    }
  }
  //   Mutations aimed at no promise (ratchet's own contract-test targets, mostly) ／ 約束を指さない的（多くは ratchet 自身の契約試験の的）
  const untraced = muts.filter((m) => m.key && !m.promise).map((m) => m.key as string);
  return { promises, pairs: [...pairs.values()].sort((a, b) => b.mutations - a.mutations || a.from.localeCompare(b.from)), orphanCollateral: [...orphan].sort(), untraced };
}

// ---- Candidates for the cause of an overlap and for the granularity fix (G2-4, 2026-10-09) ----
// ---- 重なりの原因の候補と、粒度の直しの候補（G2-4、2026-10-09）----
//
// The report proposes; a person decides (the overlap's cause is confirmed by re-running with a finer mutation, a split check or a rebuilt
// structure, D-13). Each named overlap pair (not declared intended) gets the candidate causes its material supports:
//   coarse_mutation  a mutation of the pair changes more than one line (it may break two things at once)
//   coarse_check     the check of the reacting promise also reacts to mutations of 3 or more other promises (it says too much)
//   duplicate        the pair overlaps both ways (A's mutations turn B red and B's turn A red: the two promises may say the same thing)
//   shared_structure a mutated file is also mutated by targets of the reacting promise (both rest on the same code)
// Granularity candidates: merge the promises of a two-way pair; split the promise behind a coarse check.
// 報告は候補を出し、決めるのは人（原因は、細かい壊し方・分けた検査・組み替えた作りで当て直して確かめる。D-13）。名指した重なりの組（意図した重なりでない）
// ごとに、材料が支える原因の候補を添える:
//   coarse_mutation  組の壊し方が 2 行以上を変える（1 つの壊し方で 2 つを壊しているかもしれない）
//   coarse_check     反応した側の約束の検査が、ほかの 3 つ以上の約束の壊し方にも反応する（検査が言い過ぎ）
//   duplicate        組が両向きに重なる（A を壊すと B が、B を壊すと A が赤い。2 つの約束が同じことを言っているかもしれない）
//   shared_structure 壊した file を、反応した側の約束の的も壊している（両方が同じ作りに乗っている）
// 粒度の候補: 両向きの組の約束をまとめる。粗い検査の後ろの約束を分ける。

export type OverlapCause = "coarse_mutation" | "coarse_check" | "duplicate" | "shared_structure";
export interface PairCauses { from: string; to: string; causes: OverlapCause[] }
export interface Granularity { merge: [string, string][]; split: string[] }

/** Candidate causes per named pair, and granularity candidates ／ 名指した組ごとの原因の候補と、粒度の候補 */
//   The material of a pair is only the mutations of `from` whose row turned a check of `to` red (G2-4 review: mutations of `from` that left `to`
//   alone gave causes to pairs they had nothing to do with). The thresholds (2 lines, 3 promises) are values that do not flood the current records;
//   their ground is weak, and the report only proposes
//   組の材料は、行が `to` の検査を赤くした `from` の壊し方だけ（G2-4 の査読: `to` に触れなかった `from` の壊し方が、無関係な組に原因を付けていた）。
//   閾値（2 行・3 つ）は今の記録で候補が出すぎない値。根拠は弱く、報告は候補を出すだけ
export function overlapCandidates(pr: PromiseReport, tests: Record<string, unknown>, cards: Record<string, unknown>,
  muts: (Mut & { promise?: string; file?: string; find?: string })[], records: Rec[]): { pairs: PairCauses[]; granularity: Granularity } {
  const rows = newestRows(records);
  const byCheck = checkPromises(tests, cards);
  const named = pr.pairs.filter((p) => !p.intended);
  //   Which promises' mutations made each promise's checks react ／ 約束ごとに、その検査を反応させた壊し方の約束
  const reactedFrom = new Map<string, Set<string>>();
  for (const p of named) { const s = reactedFrom.get(p.to) ?? new Set<string>(); s.add(p.from); reactedFrom.set(p.to, s); }
  const filesOf = (id: string) => new Set(muts.filter((m) => m.promise === id && m.file).map((m) => m.file as string));
  const has = (a: string, b: string) => named.some((p) => p.from === a && p.to === b);
  const pairs: PairCauses[] = named.map((p) => {
    const causes: OverlapCause[] = [];
    //   The mutations of `from` that made `to` react ／ `to` を反応させた `from` の壊し方
    const theirs = muts.filter((m) => {
      const r = m.promise === p.from && m.key ? rows.get(m.key)?.row : undefined;
      return !!r && (r.result === "red" || r.result === "not_exact") && (r.collateral_ids ?? []).some((c) => (byCheck.get(c) ?? []).includes(p.to));
    });
    if (theirs.some((m) => (m.find ?? "").replace(/\n$/, "").includes("\n"))) causes.push("coarse_mutation");
    if ((reactedFrom.get(p.to)?.size ?? 0) >= 3) causes.push("coarse_check");
    if (has(p.to, p.from)) causes.push("duplicate");
    const toFiles = filesOf(p.to);
    if (theirs.some((m) => m.file && toFiles.has(m.file))) causes.push("shared_structure");
    return { from: p.from, to: p.to, causes };
  });
  const merge: [string, string][] = [];
  for (const p of named) if (p.from < p.to && has(p.to, p.from)) merge.push([p.from, p.to]);
  const split = [...reactedFrom].filter(([, s]) => s.size >= 3).map(([id]) => id).sort();
  return { pairs, granularity: { merge, split } };
}

// ---- The rules for making mutations, as the report sees them (G2-5, 2026-10-09; D-10) ----
// ---- 壊し方の作り方の決まりを、報告から見る（G2-5、2026-10-09。D-10）----
//   ① one small change per mutation: checked on the ledger (src/target.ts of req-tools, `wide`)
//   ② several mutations per promise: active promises aimed at by exactly one mutation are candidates (one way of breaking may happen to miss a
//      neighbour, so an overlap stays hidden)
//   ③ unaimed probes mixed in: their count (buildReport's `unaimed`); none means missing promises are not measured
//   ① 1 つの壊し方は 1 か所の小さな変化: 台帳で見る（req-tools の src/target.ts、`wide`）
//   ② 1 つの約束から何通りも: 狙う的がちょうど 1 本の現役の約束を候補に出す（1 通りだけだと、たまたま隣に触れない形になり、重なりが隠れる）
//   ③ 抜き打ちを混ぜる: その数（buildReport の `unaimed`）。0 なら足りない約束は測っていない

/** What a list cut at `top` left out, as a short tail (empty when nothing was cut). A list that stops at `top` without saying so reads
 *  as the whole list (G3-2, 2026-10-11: 10 of 14 promises were listed and nothing said 4 were left out)
 *  `top` で切った一覧が残した数を、短い尾で言う（切っていなければ空）。黙って切ると、一覧の全部に読める（G3-2、2026-10-11: 約束 14 枚の
 *  うち 10 枚だけが並び、4 枚を残したことをどこにも書いていなかった） */
export function cutNote(total: number, top: number): string {
  return total > top ? msg("report.more", { n: total - top }) : "";
}

/** Active promises aimed at by exactly one mutation ／ 狙う的がちょうど 1 本の現役の約束 */
export function singleBreakers(pr: PromiseReport): string[] {
  return pr.promises.filter((p) => p.verdict !== null && p.targets === 1).map((p) => p.id);
}

// ---- Declared conflicts between active promises (G2-6, 2026-10-09; D-16) ----
// ---- 両立しない現役の約束の組（G2-6、2026-10-09。D-16）----
//   From the cards' `conflicts` (either side declares; a pair has no direction). Named while both are active; a held or retired side is the
//   conflict resolved. Finding conflicts by themselves (two promises whose checks cannot both be green) is not done here
//   カードの `conflicts` から（どちらの側の宣言でもよい。組に向きは無い）。両方が現役のあいだ名指す。片方が保留・引退なら解けている。
//   宣言なしに見つけること（両方の検査が同時に緑になれない組）は、ここではしない

/** Declared conflicting pairs where both promises are active, sorted ／ 両方が現役の、宣言された両立しない組（並べて返す） */
export function activeConflicts(cards: Record<string, unknown>): [string, string][] {
  const st = (id: string) => (cards[id] as { state?: unknown } | undefined)?.state;
  const out = new Set<string>();
  for (const [id, c] of Object.entries(cards)) {
    if (id.startsWith("_") || typeof c !== "object" || c === null) continue;
    const list = (c as { conflicts?: unknown }).conflicts;
    if (!Array.isArray(list)) continue;
    for (const o of list) {
      const w = typeof o === "object" && o !== null ? (o as { with?: unknown }).with : undefined;
      if (typeof w === "string" && w !== id && st(id) === "active" && st(w) === "active") out.add([id, w].sort().join("\u0000"));
    }
  }
  return [...out].sort().map((k) => k.split("\u0000") as [string, string]);
}
