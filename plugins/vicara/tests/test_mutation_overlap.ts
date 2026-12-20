// Mutation targets never overlap within a file (2026-10-06). Applying targets in groups (the contract test "組でまとめて当てても全件届く")
// breaks when two targets rewrite overlapping text: the first one applied removes the second one's find. That check only says a target became
// unreachable; this one names the two targets and where they overlap, before any run. Runs with plain node
// 変異の的は同じ file の中で重ならない（2026-10-06）。組でまとめて当てる（契約試験「組でまとめて当てても全件届く」）と、2 本の的が重なる文字列を
// 書き換えるとき、先に当てた方が後の方の find を消す。その検査は「届かない的が出た」としか言わないので、こちらは走らせる前に 2 本と重なる場所を名指しする。
// 依存なしの node で走る
//
// Where this check and the contract test's group check differ (ratchetreview review, 10-06; notes added in the switch PR):
//   ① This reads only the original text. A find that an earlier target's replace creates or removes (the count after applying) is seen only by the
//     contract test's group check, which counts find on the text after each earlier target is applied.
//   ② This reads the working tree; the group check reads the committed text (git show HEAD:). With uncommitted edits the two can disagree:
//     this one turns red first, and the group check only after the commit. When they disagree, commit and read the group check
// この検査と契約試験の組の検査の違い（ratchetreview の査読、10-06。切り替えの PR で註にした）:
//   ① こちらは元の本文だけを見る。前の的の replace が後の的の find を作る・消す形（当てた後の本文での回数）は、前の的を当てた後の本文で
//     find を数える契約試験の組の検査だけが見る。
//   ② こちらは作業木の本文、組の検査は commit 済みの本文（git show HEAD:）を読む。commit していない変更があると答えが分かれうる。
//     こちらが先に赤くなり、組の検査は commit してから気づく。分かれたら commit して組の検査を読む
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
type Row = { key?: string; file: string; find: string; requires?: string };

// Problems as English / Japanese pairs, and the targets skipped because their material is declared out of scope (requires).
// A harness applying one target at a time rewrites the first occurrence (two or more still land), but applying targets in groups (the contract
// test "組でまとめて当てても全件届く") needs each find exactly once. So a find that does not occur exactly once is a problem by itself, and overlaps
// are judged between those single occurrences (an overlap with a later occurrence never eats the other target; ratchetreview review, 10-06).
// A missing file is skipped (and counted) only when its material (requires) is not declared in this tree's ratchet.json corpus, as the
// contract test decides; when the material is declared, a missing file is a problem (never drop silently)
// 食い違い（英語・日本語の組）と、飛ばした的の数。1 本ずつ当てる器は最初の出現を書き換える（2 回以上でも届く）が、組でまとめて当てる
// （契約試験「組でまとめて当てても全件届く」）には各 find がちょうど 1 回出ることが要る。だからちょうど 1 回でない find はそれだけで食い違い、
// 重なりはその 1 回の出現どうしで判じる（後の出現との重なりは食い合わない。ratchetreview の査読、10-06）。file が無い的は、その資料（requires）が
// この木の ratchet.json の corpus に宣言されていないときだけ飛ばして数える（契約試験と同じ判じ方）。宣言されていれば file が無いのは食い違い
export function overlaps(rows: Row[], read: (f: string) => string | null, corpus: Set<string> = new Set()): { problems: string[]; skipped: number } {
  const out: string[] = [];
  let skipped = 0;
  const byFile = new Map<string, { k: string; s: number; e: number }[]>();
  for (const r of rows) {
    const k = r.key ?? r.find.slice(0, 30);
    const text = read(r.file);
    if (text === null) {
      if (r.requires && !corpus.has(r.requires)) { skipped++; continue; }
      out.push(`${k}: ${r.file} is missing / ${k}: ${r.file} が無い`);
      continue;
    }
    let n = 0;
    for (let i = r.find ? text.indexOf(r.find) : -1; i >= 0; i = text.indexOf(r.find, i + 1)) n++;
    if (n !== 1) { out.push(`${k}: find occurs ${n} times in ${r.file} (applying in groups needs exactly once) / ${k}: find が ${r.file} に ${n} 回（組でまとめて当てるにはちょうど 1 回が要る）`); continue; }
    const s0 = text.indexOf(r.find);
    if (!byFile.has(r.file)) byFile.set(r.file, []);
    byFile.get(r.file)!.push({ k, s: s0, e: s0 + r.find.length });
  }
  for (const [file, ts] of byFile) {
    for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) {
      if (ts[a].s < ts[b].e && ts[b].s < ts[a].e) out.push(`${file}: ${ts[a].k} and ${ts[b].k} overlap at ${Math.max(ts[a].s, ts[b].s)} / ${file}: ${ts[a].k} と ${ts[b].k} が ${Math.max(ts[a].s, ts[b].s)} 字目で重なる`);
    }
  }
  return { problems: out, skipped };
}

test("this repo: no two mutation targets overlap in the same file / この repo: 同じ file の中で重なる的が無い", () => {
  const rows = JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "mutations.json"), "utf-8")) as Row[];
  const read = (f: string) => (existsSync(join(REPO, f)) ? readFileSync(join(REPO, f), "utf-8") : null);
  assert.ok(rows.length >= 500, `targets: ${rows.length}`);
  const corpus = new Set(Object.keys((JSON.parse(readFileSync(join(REPO, "ratchet.json"), "utf-8")) as { corpus?: Record<string, unknown> }).corpus ?? {}).filter((k) => !k.startsWith("_")));
  const r = overlaps(rows, read, corpus);
  assert.deepEqual(r.problems, []);
  //   Say how many were skipped, so a skip is never silent ／ 飛ばした数を言う（黙って飛ばさない）
  if (r.skipped) console.log(`skipped (requires, material missing): ${r.skipped} / 飛ばした（requires、資料が無い）: ${r.skipped}`);
});

test("negative controls / 陰性対照", () => {
  const files: Record<string, string> = { "a.ts": "alpha beta gamma\nbeta again\n", "b.ts": "x = 1\ny = x + 1\n" };
  const read = (f: string) => files[f] ?? null;
  const p = (rows: Row[]) => overlaps(rows, read).problems;
  //   the same text, and a find contained in another, overlap ／ 同じ文字列、ほかに含まれる find は重なる
  assert.match(p([{ key: "1", file: "a.ts", find: "alpha beta" }, { key: "2", file: "a.ts", find: "alpha beta g" }])[0], /overlap/);
  assert.match(p([{ key: "1", file: "a.ts", find: "alpha beta gamma" }, { key: "2", file: "a.ts", find: "a beta" }])[0], /overlap/);
  //   neighbours do not ／ 隣り合うだけは重ならない
  assert.deepEqual(p([{ key: "1", file: "a.ts", find: "alpha" }, { key: "2", file: "a.ts", find: " beta g" }]), []);
  //   a find that occurs twice is a problem by itself (reviewer's case: x occurs twice) ／ 2 回出る find はそれだけで食い違い（査読の例: x が 2 回）
  assert.deepEqual(p([{ key: "A", file: "b.ts", find: "y = x" }, { key: "B", file: "b.ts", find: "x" }]).length, 1);
  assert.match(p([{ key: "B", file: "b.ts", find: "x" }])[0], /occurs 2 times/);
  assert.match(p([{ key: "Z", file: "b.ts", find: "nowhere" }])[0], /occurs 0 times/);
  //   a missing file is a problem unless requires is declared, and then it is counted ／ file が無いのは requires が無ければ食い違い、あれば数える
  assert.match(p([{ key: "M", file: "gone.ts", find: "x" }])[0], /missing/);
  assert.deepEqual(overlaps([{ key: "M", file: "gone.ts", find: "x", requires: "theory" }], read), { problems: [], skipped: 1 });
  //   …but not when the material is declared in this tree: then the file must be there ／ …ただし資料がこの木に宣言されていれば飛ばさない（file が要る）
  assert.match(overlaps([{ key: "M", file: "gone.ts", find: "x", requires: "theory" }], read, new Set(["theory"])).problems[0], /missing/);
});

//   A target that points at "TS の試験 <file>: <name>" needs <file> listed with "each" in run_contract.mts: the contract test only names
//   the tests of the files listed that way, so a target on any other file points at a test that never runs there (2026-12-12: the new
//   target for line-adapter.ts did, and the local CI found it only after 45 minutes; this reads it in a second)
//   「TS の試験 <file>: <名前>」を指す的は、<file> が run_contract.mts に "each" 付きで載っていることが要る。契約試験はそう載った file の
//   試験だけを名前で出すので、ほかの file を指す的は、そこでは走らない試験を指す（2026-12-12: line-adapter.ts の新しい的がそうなり、
//   手元 CI が 45 分後に見つけた。こちらは 1 秒で読む）
export function unlisted(expects: unknown[], contractSrc: string): string[] {
  const each = new Set([...contractSrc.matchAll(/"each": "([^"]+)"/gu)].map((m) => m[1]));
  const out = new Set<string>();
  for (const e of expects) {
    for (const x of Array.isArray(e) ? e : [e]) {
      const m = /^TS の試験 (\S+\.ts): /u.exec(typeof x === "string" ? x : "");
      if (m && !each.has(m[1])) out.add(m[1]);
    }
  }
  return [...out].sort();
}
test("the test file a target points at is listed with each in run_contract.mts / 的が指す試験の file は run_contract.mts に each 付きで載っている", () => {
  const rows = JSON.parse(readFileSync(join(REPO, "plugins/vicara/tests/mutations.json"), "utf8")) as { expect_red?: unknown }[];
  const src = readFileSync(join(REPO, "plugins/vicara/tests/run_contract.mts"), "utf8");
  assert.deepEqual(unlisted(rows.map((r) => r.expect_red), src), []);
  //   negative control: a file not listed is named; a listed one, a list of names and another form are not ／
  //   陰性対照: 載っていない file は名指しし、載っている file・名前の配列・別の形は出さない
  const s = `{"files": ["x"], "umb": "u", "each": "test_a.ts"}`;
  assert.deepEqual(unlisted(["TS の試験 test_b.ts: n", ["TS の試験 test_a.ts: n", "TS の試験 test_c.ts: m"], "**umb**", null], s), ["test_b.ts", "test_c.ts"]);
});
