// The draft count entry point (G4-4, 2026-10-12; D-19).
// 下書きの数えの入口（G4-4、2026-10-12。D-19）。
//
//   node packages/core/bin/draft-report.ts --material <dir> --drafts <file.json> [--drafts <file.json> ...] [--groups <file.json> --human <file.json>]
//
// --material  the files the drafters were given, as embedded in their task text (read as lines; the file name is the path under <dir>)
// --drafts    one drafter's output: {"reader": "<name>", "items": [{"id", "evidence": [{"file", "line", "quote"}], "needs_run"?}]}
// --groups    the clusterer's groups: [[{"source", "id"}, ...], ...], or [{"id": "C04", "members": [...], "sides"?: [[...], [...]]}, ...]   --human  {"source": "<name>", "ids": [...]}
//             sides: members that say opposite things about the same subject; a human item is found only by a drafter on its side (G4-4b-3 review)
// Prints one JSON object: the quotes not found in the material (per drafter), and, with --groups, the counts of src/drafts.ts.
// Before counting, the groups are screened (screenGroups): items whose quotes failed, IDs no draft or human item has, items in two groups, and items in none are taken out or named.
// Read-only: it writes nothing. Exit code 0 (a count, not a gate); 2 for bad arguments or a file that is not JSON.
// --material  読み手に渡した材料（課題文に埋め込んだもの。行で読む。file 名は <dir> の下の道）
// --drafts    読み手 1 体の出力 ／ --groups  突き合わせの体の組（id と側 sides を持つ形も。側は同じ対象で逆のことを言う項目の分かれで、人の項目は同じ側の読み手にだけ拾われる）／ --human  人の項目の出所と ID
// JSON を 1 つ出す: 材料に無い引用（読み手ごと）と、--groups があれば src/drafts.ts の数。数える前に組を検める（引用が落ちた項目・下書きにも人にも無い ID・2 つの組に居る項目・どこにも居ない項目を外すか名指す）。
// 読むだけ。終了値 0（数えであって門ではない）、引数の誤りと JSON でない file は 2。
import { join, relative } from "node:path";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { checkEvidence, countMatches, screenGroups, type DraftItem, type Member } from "../src/drafts.ts";

const args = process.argv.slice(2);
const all = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const one = (name: string) => all(name)[0];
const material = one("--material");
const drafts = all("--drafts");
const groups = one("--groups"), human = one("--human");
if (!material || drafts.length === 0 || !groups !== !human) {
  console.error("usage: draft-report.ts --material <dir> --drafts <file.json> [--drafts ...] [--groups <file.json> --human <file.json>]");
  process.exit(2);
}
const read = (p: string) => {
  try { return JSON.parse(readFileSync(p, "utf-8")); } catch (e) { console.error(`draft-report.ts: ${p}: ${(e as Error).message}`); process.exit(2); }
};

const sources: Record<string, string[]> = {};
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else sources[relative(material, p)] = readFileSync(p, "utf-8").split(/\r?\n/);
  }
};
walk(material);

const out: Record<string, unknown> = { evidence: {} as Record<string, { items: number; bad: string[] }> };
const readers: string[] = [];
//   Items whose quotes are not in the material are dropped before counting: an invented line must not become a candidate (G4-4 design review).
//   Only the checked items and the human items are known; any other ID in the groups is named as unknown, not counted (G4-4b-2 review)
//   材料に無い字を引いた項目は、数える前に外す（作り話の行を候補にしない。G4-4 の設計の読み）。
//   知っている項目は検めを通った下書きと人の項目だけ。組に在るそれ以外の ID は unknown と名指し、数えない（G4-4b-2 の査読）
const known: Member[] = [], excluded: Member[] = [];
for (const f of drafts) {
  const d = read(f) as { reader: string; items: DraftItem[] };
  readers.push(d.reader);
  const bad = checkEvidence(d.items, sources);
  for (const it of d.items) (bad.some((b) => b.startsWith(`${it.id}: `)) ? excluded : known).push({ source: d.reader, id: it.id });
  (out.evidence as Record<string, unknown>)[d.reader] = { items: d.items.length, bad };
}
if (groups && human) {
  const h = read(human) as { source: string; ids: string[] };
  //   Groups may carry an id and sides; a side naming a member its group lacks is a mistake, not something to drop silently (G4-4b-3 review)
  //   組は id と側を持てる。組に無い項目を側に書くのは誤りで、黙って外さない（G4-4b-3 の査読）
  type Raw = Member[] | { id?: string; members: Member[]; sides?: Member[][] };
  const raw = read(groups) as Raw[];
  const members = raw.map((g) => (Array.isArray(g) ? g : g.members));
  const sides = raw.map((g) => (Array.isArray(g) ? undefined : g.sides));
  raw.forEach((g, i) => {
    if (Array.isArray(g)) return;
    if (!Array.isArray(g.members)) { console.error(`draft-report.ts: group ${g.id ?? i}: no members`); process.exit(2); }
    if (g.sides !== undefined && !(Array.isArray(g.sides) && g.sides.every((side) => Array.isArray(side)))) { console.error(`draft-report.ts: group ${g.id ?? i}: sides must be a list of lists`); process.exit(2); }
    //   A member on two sides would be counted by whichever side comes first, so the answer would depend on the order (G4-4b-4 review)
    //   2 つの側に居る項目は、先に書いた側で数えることになり、並びで答えが変わる（G4-4b-4 の査読）
    const once = new Set<string>();
    for (const m of (g.sides ?? []).flat()) {
      if (!g.members.some((x) => x.source === m.source && x.id === m.id)) { console.error(`draft-report.ts: group ${g.id ?? i}: side member ${m.source}:${m.id} is not in the group`); process.exit(2); }
      if (once.has(`${m.source}\u0000${m.id}`)) { console.error(`draft-report.ts: group ${g.id ?? i}: side member ${m.source}:${m.id} is on two sides`); process.exit(2); }
      once.add(`${m.source}\u0000${m.id}`);
    }
  });
  const s = screenGroups(members, [...known, ...h.ids.map((id) => ({ source: h.source, id }))], excluded, sides);
  const m = countMatches(s.groups, h.source, h.ids, readers, s.sides);
  const names = (ms: Member[]) => ms.map((x) => `${x.source}:${x.id}`);
  out.matches = { human: h.ids.length, found: m.found.length, missed: m.missed, opposite: m.opposite, fresh: m.fresh.length, agreed: m.agreed, split: m.split,
    unknown: names(s.unknown), excluded: names(s.excluded), repeated: names(s.repeated), unplaced: names(s.unplaced) };
}
console.log(JSON.stringify(out, null, 1));
