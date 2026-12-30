// Build the declarations that make ratchet itself the first target of the generic runner (generic runner stage 2, 2026-10-02).
// ratchet 自身を、汎用の走らせ役の最初の対象にする宣言を作る（汎用の走らせ役 段2、2026-10-02）。
//
//                                                  Write .ratchet-ledger/tests.json and .ratchet-ledger/mutations.json
//   node packages/core/bin/ratchet-target.ts           .ratchet-ledger/tests.json と .ratchet-ledger/mutations.json を書く
//                                                  Whether the rebuilt contents equal the current files (rc=1 if not)
//   node packages/core/bin/ratchet-target.ts --check   作り直した中身が今の file と同じか（違えば rc=1）
//
// **Generated. Do not write by hand.** The source of truth is `plugins/vicara/tests/mutations.json` (the target table the current Python harness reads).
// **生成物。手で書かない。**正本は `plugins/vicara/tests/mutations.json`（今の Python の器が読む的の表）。
//   tests.json: a TST id per targeted name (expect_red) × runner. **Once assigned, a number never changes** (a new name gets the next number at the end.
//     Names no longer used are not deleted either —— run records keep ids, so compacting the numbers would make old records' ids point at different checks)
//   tests.json: 狙う名前（expect_red）× 走らせ役 ごとに TST の id。**一度振った番号は変えない**（新しい名前は末尾の番号を足す。
//     使われなくなった名前も消さない —— 走行の記録が id で残るので、番号を詰めると昔の記録の id が別の検査を指す）
//   mutations.json: the generic form (file is a path from the repo root; expect_red is a list of TST ids). corpus is copied into requires.
//     **key keeps the key built from the original target with the same formula as the current harness** (stage 4: the same target gets the same key old and new, so run records can be compared by key)
//   mutations.json: 汎用の形（file は repo の根からの道・expect_red は TST の id の並び）。corpus は requires に写す。
//     **key に、元の的から今の器と同じ式で作った鍵を残す**（段4: 新旧で同じ的が同じ鍵になり、走行の記録を鍵で比べられる）
// target.json and runners.json are written by hand (this tool does not touch them).
// target.json と runners.json は手で書く（この道具は触らない）。
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { msg } from "../src/messages.ts";
import { part } from "../src/mutation-parts.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PLUGIN = "plugins/vicara";

type Rec = Record<string, unknown>;
const runnerOf = (m: Rec) => (typeof m.test === "string" ? String(m.test).replace(/^test_/, "").replace(/\.py$/, "") : "contract");
//   Paths are looked up the same way as the current harness: under the plugin if present there, otherwise the repo root (`ratchet.json` is at the root).
//   Originally plugins/vicara/ was always prefixed, so targets aiming at root files became "unlanded" (found in the 10-02 night old/new comparison)
//   道は今の器と同じ探し方: プラグインの下に在ればそこ、無ければ repo の根（`ratchet.json` は根に在る）。
//   もとは頭に必ず plugins/vicara/ を付けていて、根の file を狙う的が「届かない」になった（10-02 夜の新旧の比べで見つかった）
const inPlugin = (f: string) => existsSync(join(REPO, PLUGIN, f));
const repoPath = (f: string, exists: (f: string) => boolean = inPlugin) => (exists(f) ? `${PLUGIN}/${f}` : f);

export function build(muts: Rec[], prior: Rec, exists: (f: string) => boolean = inPlugin): { tests: Rec; mutations: Rec[] } {
  const tests: Rec = { _why: [
    "**生成物。手で書かない。**`node packages/core/bin/ratchet-target.ts` が `plugins/vicara/tests/mutations.json` から作る",
    "狙う名前（expect_red、検査の名前の一部）× 走らせ役 ごとの id。一度振った番号は変えない（走行の記録が id で残るため）",
  ] };
  const { mutKey } = part("ledger");
  let next = 1;
  const key = (name: string, runner: string) => `${runner}\u0000${name}`;
  const byKey = new Map<string, string>();
  for (const [id, t0] of Object.entries(prior)) {
    if (id.startsWith("_")) continue;
    const t = t0 as Rec;
    tests[id] = t;
    byKey.set(key(String(t.name), String(t.runner)), id);
    next = Math.max(next, Number(id.slice(4)) + 1);
  }
  //   A target with no promise shows that a test turns red, and not what is lost when it does. 303 such targets had piled up unseen
  //   (tied on 2026-12-25), so the lists are not built from one /
  //   約束の無い的は、試験が赤になることは示しても、何が守られなくなるのかを言わない。気づかれずに 303 個溜まっていた（2026-12-25 に結んだ）ので、
  //   1 個でも在れば作らない
  const untied = muts.filter((m) => typeof m.promise !== "string" || !m.promise);
  if (untied.length) throw new Error(`${untied.length} targets name no promise / 約束を指していない的 ${untied.length} 個: ${untied.slice(0, 5).map((m) => `${m.file} (${m.expect_red})`).join(" ／ ")}`);
  const mutations: Rec[] = [];
  for (const m of muts) {
    const runner = runnerOf(m);
    const k = key(String(m.expect_red), runner);
    let id = byKey.get(k);
    if (!id) {
      id = `TST-${next++}`;
      byKey.set(k, id);
      tests[id] = { name: m.expect_red, runner };
    }
    const g: Rec = { key: mutKey(m), file: repoPath(String(m.file), exists), find: m.find, replace: m.replace, expect_red: [id], why: m.why, by: m.by };
    //   Which promise the target guards (the target side points at the promise; G1 step 2, 2026-10-08) ／ 的が守る約束（的の側から約束を指す。G1 段2）
    if (typeof m.promise === "string") g.promise = m.promise;
    //   Why the mutation changes more than one small place (G2-5) ／ 変異が 1 か所の小さな所より広く変える理由（G2-5）
    if (typeof m.wide === "string") g.wide = m.wide;
    //   The reason the mutation leaves the output the same (G3-3). It was not carried before 2026-11-06, so a declared target counted as a failure
    //   変異が出力を変えない理由（G3-3）。2026-11-06 まで写していなかったので、宣言した的が失敗に数えられていた
    if (typeof m.equivalent === "string") g.equivalent = m.equivalent;
    if (m.exact) g.exact = true;
    if (m.corpus) g.requires = m.corpus;
    mutations.push(g);
  }
  return { tests, mutations };
}

const dump = (x: unknown) => JSON.stringify(x, null, 1) + "\n";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const muts = JSON.parse(readFileSync(join(REPO, PLUGIN, "tests", "mutations.json"), "utf-8")) as Rec[];
  const { ledgerDirIn, problems } = part("target");
  const DIR = join(REPO, ledgerDirIn(REPO));
  const tp = join(DIR, "tests.json"), mp = join(DIR, "mutations.json");
  const prior = existsSync(tp) ? (JSON.parse(readFileSync(tp, "utf-8")) as Rec) : {};
  const { tests, mutations } = build(muts, prior);
  const target = JSON.parse(readFileSync(join(DIR, "target.json"), "utf-8")) as Rec;
  const runners = JSON.parse(readFileSync(join(DIR, "runners.json"), "utf-8")) as Rec;
  //   The promises are hand-written (not generated); read them so the targets' promise fields can be checked (G1 step 2, 2026-10-08)
  //   約束は手で書く（作らない）。的の promise 欄を確かめるために読む（G1 段2、2026-10-08）
  const promisesFile = join(DIR, "promises.json");
  const promises = existsSync(promisesFile) ? (JSON.parse(readFileSync(promisesFile, "utf-8")) as Rec) : undefined;
  const p = problems({ target, runners, tests, mutations, ...(promises ? { promises } : {}) });
  if (p.length) {
    console.error(msg("decl.mismatch") + "\n  " + p.slice(0, 10).join("\n  "));
    process.exit(2);
  }
  if (process.argv.includes("--check")) {
    //   The key values are not compared (10-04, mutation 431). Whether key matches the harness's formula is compared directly against the Python harness by test_ledger.ts.
    //   Comparing them here too would turn even "rebuilt and unchanged" red under a mutation that breaks the key formula, breaking one-to-one (collateral TST-367)
    //   key の値は比べない（10-04、変異 431）。key が器の式と合うかは test_ledger.ts が Python の器と直接比べる。
    //   ここでも比べると、鍵の式を壊した変異で「作り直しても同じ」まで赤くなり、1 対 1 が崩れる（巻き添え TST-367）
    const mask = (s: string) => s.replace(/^  "key": "[^"]*",$/gm, '  "key": "",');
    const same = existsSync(tp) && existsSync(mp) && readFileSync(tp, "utf-8") === dump(tests) && mask(readFileSync(mp, "utf-8")) === mask(dump(mutations));
    console.log(msg(same ? "target.same" : "target.differ"));
    process.exit(same ? 0 : 1);
  }
  writeFileSync(tp, dump(tests));
  writeFileSync(mp, dump(mutations));
  console.log(`tests ${Object.keys(tests).length - 1} ／ mutations ${mutations.length}`);
}
