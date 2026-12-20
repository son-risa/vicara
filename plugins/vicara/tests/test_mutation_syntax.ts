// Mutation targets never break the syntax of the file they rewrite (2026-10-27). The contract test reads hook files with ast before judging,
// so a target that leaves a for or if with an empty body makes the run die there: the result is "died", not red, and the target says nothing
// about the check it names (lw-gone: 932, 439 and 880). This applies each target to the working tree's text and parses the result:
// Python with ast (one python3 call for all of them), TypeScript with node's type stripper, JSON with JSON.parse. Other files are not read.
// A file whose own text does not parse is skipped and named (this check judges the target, not the file); in this repo a skip fails the test.
// Limits: the stripper reads the syntax tree only, so an error that node raises at load (a name declared twice) is not seen; .md and .yml are counted, not read
// 変異の的は、書き換える file の構文を壊さない（2026-10-27）。契約試験は判定の前に門の file を ast で読むので、for・if の中身を空にする的は
// そこで落ち、結果は赤でなく died になり、名指した検査について何も言わない（lw-gone の 932・439・880）。ここでは的を作業木の本文に当てて
// 読めるかを見る。Python は ast（python3 を 1 回だけ起こす）、TypeScript は node の型の除去、JSON は JSON.parse。ほかの file は読まない。
// 元の本文が読めない file は飛ばして名指す（ここで判じるのは的で、file ではない）。この repo では飛ばしたら落とす。
// 限界: 型の除去は構文の木だけを読むので、node が読み込みで出す誤り（同じ名前の 2 度の宣言）は見ない。.md・.yml は数えるだけで読まない
//
// Like the overlap check, this reads the working tree and the first occurrence of find, as a harness applying one target at a time does
// 重なりの検査と同じく、作業木の本文と find の最初の出現を読む（1 本ずつ当てる器と同じ）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
type Row = { key?: string; file: string; find: string; replace: string };
type Py = (files: Record<string, string>, targets: [string, string, string, string][]) => { broken: [string, string][]; unreadable: string[] };

// One python3 call: parse each file once, then each target applied to it. Prints JSON ／ python3 を 1 回: file ごとに 1 度読み、的ごとに当てて読む
const PY = `import ast, json, sys
d = json.load(sys.stdin)
bad, skip = [], []
for f, t in d["files"].items():
    try:
        ast.parse(t)
    except SyntaxError:
        skip.append(f)
for k, f, find, rep in d["targets"]:
    if f in skip:
        continue
    try:
        ast.parse(d["files"][f].replace(find, rep, 1))
    except SyntaxError as e:
        bad.append([k, "line %s: %s" % (e.lineno, e.msg)])
print(json.dumps({"broken": bad, "unreadable": skip}))
`;

export const python: Py = (files, targets) =>
  JSON.parse(execFileSync("python3", ["-I", "-c", PY], { input: JSON.stringify({ files, targets }), maxBuffer: 1 << 26 }).toString());

const parses = (file: string, text: string): boolean => {
  try {
    if (/\.m?ts$/.test(file)) stripTypeScriptTypes(text);
    else JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** Targets whose applied text does not parse, and the files skipped because their own text does not ／ 当てた本文が読めない的と、元から読めずに飛ばした file */
export function broken(rows: Row[], read: (f: string) => string | null, py: Py = python): { problems: string[]; skipped: string[]; checked: Record<string, number>; unread: number } {
  const out: string[] = [];
  const skipped = new Set<string>();
  const checked: Record<string, number> = {};
  let unread = 0;
  const files: Record<string, string> = {};
  const targets: [string, string, string, string][] = [];
  for (const r of rows) {
    const k = r.key ?? r.find.slice(0, 30);
    const text = read(r.file);
    if (text === null || !r.find || !text.includes(r.find)) continue;   // the overlap check names these ／ 重なりの検査が名指す
    const ext = r.file.slice(r.file.lastIndexOf(".") + 1);
    if (r.file.endsWith(".py")) {
      checked.py = (checked.py ?? 0) + 1;
      files[r.file] = text;
      targets.push([k, r.file, r.find, r.replace]);
    } else if (/\.(m?ts|json)$/.test(r.file)) {
      if (!parses(r.file, text)) { skipped.add(r.file); continue; }
      checked[ext] = (checked[ext] ?? 0) + 1;
      //   a function, so "$&" in replace stays literal ／ 関数で渡す（replace の "$&" を字のまま）
      if (!parses(r.file, text.replace(r.find, () => r.replace))) out.push(`${k}: ${r.file} does not parse after the target / ${k}: 的を当てると ${r.file} が読めない`);
    } else unread++;
  }
  if (targets.length) {
    const p = py(files, targets);
    for (const [k, e] of p.broken) out.push(`${k}: Python does not parse after the target (${e}) / ${k}: 的を当てると Python が読めない（${e}）`);
    for (const f of p.unreadable) { skipped.add(f); checked.py -= targets.filter((t) => t[1] === f).length; }
  }
  return { problems: out, skipped: [...skipped], checked, unread };
}

test("this repo: no mutation target breaks the syntax of its file / この repo: 構文を壊す的が無い", () => {
  const rows = JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "mutations.json"), "utf-8")) as Row[];
  const read = (f: string) => (existsSync(join(REPO, f)) ? readFileSync(join(REPO, f), "utf-8") : null);
  const r = broken(rows, read);
  assert.deepEqual(r.problems, []);
  //   In this repo every file a target rewrites parses by itself, so a skip here means the check lost files silently (a .mts read as JSON,
  //   or a TypeScript feature the stripper does not take, such as enum): stop and name them (review, medium 2)
  //   この repo では的が書き換える file は全部それだけで読めるので、ここで飛ばすのは黙って file を落とした形（.mts を JSON として読む・
  //   enum のように型の除去が受けない書き方）。止めて名指す（査読の中 2）
  assert.deepEqual(r.skipped, [], `skipped (the file itself does not parse) / 飛ばした（元から読めない）: ${r.skipped.join(", ")}`);
  //   Floors, so a kind that drops out is seen (1119 targets on 2026-10-27: py 637, ts 376, mts 37, json 55) ／ 下限（種類ごとに落ちたら気づく）
  //   2026-11-03: py 490, mts 215 — the gates moving to TS move targets from py to mts, so py's floor goes down and mts's up /
  //   門が TS に移るたびに的が py から mts へ移るので、py の下限を下げ mts の下限を上げた
  //   2026-11-04: py 387, mts 328 (hearsay-guard moved to TS: 68 targets from py to mts) / hearsay-guard の 68 本が py から mts へ
  //   2026-11-04: py 332, mts 383 (run-guard moved to TS: 55 targets from py to mts) / run-guard の 55 本が py から mts へ
  //   2026-11-05: py 295, mts 420 (pr-guard moved to TS: 37 targets from py to mts) / pr-guard の 37 本が py から mts へ
  //   2026-11-07: py 235, mts 503 (the entry moved to TS: 19 targets from dispatch.py to dispatch.mts) / 受け口の 19 本が py から mts へ
  //   2026-11-10: py 186 (the evals tools moved to son-risa/maynae-evals, and the targets on evals/*.py with them), so py's floor goes to 180 /
  //   evals の器を maynae-evals へ移した（evals/*.py を狙う的も一緒に）。py の下限を 180 に下げた
  //   2026-11-11: py 169 (P4 moved contract checks to TS, and the targets that rewrote test_contract.py with them), so py's floor goes to 160 /
  //   P4 で契約試験の検査を TS へ移し、test_contract.py を書き換える的も TS の file へ移った（py 169）。py の下限を 160 に下げた
  //   2026-11-11: py 153 (bundles D1 and D2 moved to TS, and 16 targets that rewrote test_contract.py moved to their TS files), so py's floor goes to 150 /
  //   束 D1・D2 を TS へ移し、test_contract.py を書き換える的 16 本も TS の file へ移った（py 153）。py の下限を 150 に下げた
  //   2026-11-11: py 80, mts 610 (bundles E and G: ci_local.py and mutation_idle.py moved to .mts, and their 73 targets with them), so py's floor goes to 75 /
  //   束 E・G で ci_local.py・mutation_idle.py を .mts に替え、的 73 本も .mts へ移った（py 80）。py の下限を 75 に下げた
  //   2026-11-11 (P4 stage 2): 11 targets moved from mutation_defer.py / mutation_record.py to mutation_defer.mts / record.ts (py 69, mts 620), floor 65 /
  //   段2 で mutation_defer.py・mutation_record.py の的 11 本が mutation_defer.mts・record.ts へ移った（py 69、mts 620）。py の下限を 65 に下げた
  //   2026-11-12 (P4 stage 3-4): 6 targets moved from evals/ledger_names.py / ledger_read.py to their .mts (py 62), floor 60 /
  //   段3-4 で evals/ledger_names.py・ledger_read.py の的 6 本が .mts へ移った（py 62）。py の下限を 60 に下げた
  //   2026-11-12 (P4 stage 3-4, second half): 5 targets moved from test_contract.py to test_docs_and_points.ts (py 57), floor 55 /
  //   段3-4 後半で test_contract.py を書き換える的 5 本が test_docs_and_points.ts へ移った（py 57）。py の下限を 55 に下げた
  //   2026-11-12 (P4 stage 3-5, third): 5 targets on test_contract.py's `_someone_else` moved to run_contract.mts someoneElse (py 50), floor 48 /
  //   段3-5 の 3 つめで test_contract.py の `_someone_else` を書き換える的 5 本が run_contract.mts へ移った（py 50）。py の下限を 48 に下げた
  //   2026-11-12 (P4 stage 3-5, fourth): 2 more targets moved to TS tests (py 48 = the floor; the next move must lower it) /
  //   段3-5 の 4 つめでさらに 2 本が TS の試験へ移った（py 48＝下限ちょうど。次に py の的を移すときは下限を下げる）
  //   2026-11-12 (P4 stage 3-2): contract_tools.py went to .mts; 20 targets on its ast narrowing and slicing retired, 6 moved to TS (py 22), floor 20 /
  //   段3-2 で contract_tools.py を .mts に替えた。ast の絞りと切り出しを狙う 20 本を引退させ、6 本を TS へ移した（py 22）。py の下限を 20 に下げた
  //   2026-11-14 (P4 bundles 2-3): fix_anchors.py and check_skill.py went to .mts with their targets (py 18), floor 15 /
  //   束 2・3 で fix_anchors.py・check_skill.py を .mts に替え、的も .mts へ移った（py 18）。py の下限を 15 に下げた
  //   2026-11-16 (P4 bundle 7): handoff.py went to .mts with its 6 targets (py 9), floor 5 /
  //   束 7 で handoff.py を .mts に替え、的 6 本も .mts へ移った（py 9）。py の下限を 5 に下げた
  //   2026-11-16 (P4 bundle 8): check_consolidation.py and check_wiring.py went to .mts with 7 targets (py 2), floor 1 /
  //   束 8 で check_consolidation.py・check_wiring.py を .mts に替え、的 7 本も移った（py 2）。py の下限を 1 に下げた
  //   2026-11-16 (P4 bundle 9): tests/mutation_record.py was removed and its 2 targets moved to packages/core/src/record.ts (py 0). No
  //   target rewrites a .py any more, so py has no floor (the Python syntax path is still checked by the negative controls below) /
  //   束 9 で tests/mutation_record.py を消し、的 2 本を packages/core/src/record.ts へ移した（py 0）。.py を書き換える的が無くなったので py の下限は外した
  //   （Python の構文を見る道は、下の陰性対照が今も見る）
  assert.ok((r.checked.ts ?? 0) >= 300 && (r.checked.mts ?? 0) >= 480 && (r.checked.json ?? 0) >= 40, `checked: ${JSON.stringify(r.checked)}`);
  console.log(`checked ${JSON.stringify(r.checked)}, not read here (md, yml): ${r.unread} / 読んだ ${JSON.stringify(r.checked)}・ここで読まない（md・yml）: ${r.unread}`);
});

test("negative controls / 陰性対照", () => {
  const files: Record<string, string> = {
    "a.py": "for x in y:\n    print(x)\n",
    "b.ts": "const a: number = 1;\nif (a) { console.log(a); }\n",
    "c.json": '{"k": [1, 2]}\n',
    "d.py": "def (:\n",
    "e.md": "# title\n",
    "f.mts": "export const f = (x: string): string => x;\n",
    "g.ts": "enum E { A }\nconst a = E.A;\n",
  };
  const read = (f: string) => files[f] ?? null;
  const p = (rows: Row[]) => broken(rows, read);
  //   emptying a for body (the lw-gone shape) is caught, `pass` is not ／ for の中身を消す（lw-gone の形）は捕まえ、pass は通す
  assert.match(p([{ key: "1", file: "a.py", find: "    print(x)\n", replace: "" }]).problems[0], /^1: Python does not parse/);
  assert.deepEqual(p([{ key: "1", file: "a.py", find: "print(x)", replace: "pass" }]).problems, []);
  //   TypeScript and JSON ／ TypeScript と JSON
  assert.match(p([{ key: "2", file: "b.ts", find: " console.log(a); }", replace: "" }]).problems[0], /^2: .*b\.ts does not parse/);
  assert.deepEqual(p([{ key: "2", file: "b.ts", find: "console.log(a);", replace: "" }]).problems, []);
  assert.match(p([{ key: "3", file: "c.json", find: "]", replace: "" }]).problems[0], /^3: .*c\.json/);
  assert.match(p([{ key: "8", file: "f.mts", find: " => x;", replace: " =>;" }]).problems[0], /^8: .*f\.mts does not parse/);
  //   "$&" in replace is literal: read as the match it would put "]" back and hide the break (review, medium 1)
  //   replace の "$&" は字のまま（一致した字と読むと "]" が戻り、壊れが隠れる。査読の中 1）
  assert.match(p([{ key: "4", file: "c.json", find: "]", replace: "$&" }]).problems[0], /^4:/);
  //   a TypeScript file the stripper does not take is skipped and named ／ 型の除去が受けない TypeScript の file も飛ばして名指す
  assert.deepEqual(p([{ key: "9", file: "g.ts", find: "A }", replace: "A" }]).skipped, ["g.ts"]);
  //   a file that does not parse by itself is skipped and named, not blamed on the target ／ 元から読めない file は飛ばして名指し、的のせいにしない
  const r5 = p([{ key: "5", file: "d.py", find: "def", replace: "def" }]);
  assert.deepEqual([r5.problems, r5.skipped, r5.checked.py], [[], ["d.py"], 0]);
  //   other file types and finds that do not occur are not read here ／ ほかの種類の file と、出現しない find はここでは読まない
  assert.deepEqual(p([{ key: "6", file: "e.md", find: "#", replace: "((" }, { key: "7", file: "a.py", find: "nowhere", replace: "(" }]).problems, []);
});
