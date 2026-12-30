// The PR narrowing of the mutation harness: which targets a diff touches, the full-run lists and the deferral (P4 stage 3-2, 2026-11-12;
// rewritten from tests/contract_tools.py and scripts/contract_narrow.py, which are gone). The generic runner calls it through the
// declaration `target.narrow` in `.ratchet-ledger/target.json`:
// 変異の器の PR の絞り: 差分が触った的・全件に戻る一覧・持ち越し（P4 段3-2、2026-11-12。tests/contract_tools.py と scripts/contract_narrow.py
// を書き直した。Python の 2 本は消した）。汎用の走らせ役は `.ratchet-ledger/target.json` の宣言 `target.narrow` を通してこれを呼ぶ:
//
//   node plugins/vicara/tests/contract_tools.mts --ref <version> --out <file>
//
// Exit code: 0 = written (possibly 0 keys) / 1 = cannot narrow (the caller applies everything) / 2 = bad arguments.
// 終了値: 0 = 書いた（0 件もありうる） ／ 1 = 絞れない（呼ぶ側は全件を当てる） ／ 2 = 引数の誤り
//
// **Where it differs from the Python narrowing (team-lead's decision 3, 2026-11-12)**: Python read test_contract.py as Python (ast) and
// chose only the targets whose check's block a diff rewrote (and the names that block's code flows into). A TypeScript file cannot read
// Python, and the contract test goes in stage 3-6, so touching test_contract.py now chooses every target whose check name is in that file
// (and every target aimed at the file), the same file-level grain as a touched TS test file. It falls to the side of more targets.
// **Python の絞りとの違い（team-lead の決め 3、2026-11-12）**: Python は test_contract.py を Python（ast）として読み、差分が書き換えた検査の区画
// （とその区画の code が流れ込む名前）を当てにする的だけを選んでいた。TS は Python を読めず、契約試験は段3-6 で消えるので、test_contract.py を
// 触ったら、その file に名前が在る検査を狙う的と、その file を狙う的を全部選ぶ（触った TS の試験 file と同じ file の粒度）。多い側に倒れる。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { part } from "../../../packages/core/src/mutation-parts.ts";
import * as D from "../scripts/mutation_defer.mts";

//   Read here at the top: the tests that import this file move the state folder afterwards / 頭で読む: この file を読む試験は、後で状態の置き場を移す
export const { mkey, mutKey, pyJsonDumps } = part("ledger");

const HERE = dirname(fileURLToPath(import.meta.url));
export const PLUGIN = dirname(HERE);
export const REPO = dirname(dirname(PLUGIN));

//   **When the checking machinery itself changes, the targets on it are not chosen as "touched files"** (they are chosen by the test file's
//   names below) / **検査の仕組みそのもの**の file は「直した file」では選ばない（下の試験の file の名前で選ぶ）
export const MACHINERY = ["tests/test_contract.py", "tests/mutations.json", "tests/contract_tools.mts"];

//   **The heads of paths outside the plugin.** `target()` and `narrow()` use the same list (do not write it twice). The tree-root file
//   `ratchet.json` is in it too (without it `plugins/vicara/ratchet.json` was looked for; FileNotFoundError, 2026-09-19)
//   **プラグインの外を指す道の頭。** `target()` と `narrow()` が同じ判定を使う（2 か所に書かない）。木の根の `ratchet.json` も入る
//   `vicara` (2026-12-06): the public check vicara/oss/check_oss.mts got its first targets / 公開の点検に初めて的を置いた
//   "plugins" is for plugins/vicara/docs/: a bare docs/ means the docs/ at the repository root (2026-12-24)
//   "plugins" は plugins/vicara/docs/ のため。頭が docs/ だけの道は repo の根の docs/ を指す（2026-12-24）
export const OUTSIDE = ["ops", "collection", "docs", "plugins", ".github", "ratchet.json", "packages", ".ratchet-ledger", ".vicara", "vicara"];

//   ★★ **Going back to all targets only in two cases** (2026-09-26, the user's decision "plan 2", measured on 51 past PRs and 12 cases):
//     (1) the mutation harness itself changed; (2) a shared baseline many gates use changed.
//   The shared baselines were chosen by the number of readers (2026-09-26, codereview's measurement); the map packages/core/src/deps-map.ts
//   checks the grounds of each one against packages/core/data/full-when.json.
//   ★★ **全件に戻すのは 2 つの場合だけ**（2026-09-26、利用者の判断「案2」。過去の PR 51 本と事例 12 件で測って決めた）:
//     ① 変異の器そのものを変えた ② 多くの門が使う共有の土台を変えた。
//   共有の土台は読み手の数で選んだ（2026-09-26、codereview の実測）。根拠は地図 packages/core/src/deps-map.ts が full-when.json と突き合わせる
//   The harness (2026-11-11, team-lead's decision at the 3-1 review: the contract bundler tests/run_contract.mts is harness too)
//   器（2026-11-11、段3-1 の査読の team-lead の決め: 契約試験の束ね役 tests/run_contract.mts も器）
export const HARNESS = ["tests/contract_tools.mts", "tests/run_contract.mts"];
export const FULL_WHEN = [...HARNESS, "hooks/lib/gate.mts", "hooks/dispatch.mts", "hooks/registry.json",
  "evals/ledger_read.mts", "evals/ledger_names.mts"];

export const BREAKER = 3;             // 同じ土台の持ち越しがこの本数たまったら、土台を読む的を全部当てる
export const SAMPLE_BASE = 30;        // 土台に触れたときの標本の上限（file ごとに 1 本）
export const SAMPLE_HARNESS = 40;     // 器に触れたときの標本の上限（判定の道ごとに最低 1 本、残りは file ごと）
export const BREAKER_RECENT_DAYS = 7;

//   Baseline file → the spelling of its readers (import or the name as text; comments count too, so more are chosen = the safe side)
//   土台の file → 読む側の綴り（import か名前の文字列で近似。註も拾うので多めに選ぶ側＝安全側に倒れる）
export const BASE_TOKENS: Record<string, string> = {
  "hooks/lib/gate.mts": "gate.mts", "hooks/dispatch.mts": "dispatch", "hooks/registry.json": "registry.json",
  "evals/ledger_read.mts": "ledger_read", "evals/ledger_names.mts": "ledger_names",
};

export type Target = { file: string; find: string; replace: string; expect_red: string; test?: string; [k: string]: unknown };
export interface Where { repo: string; plugin: string }
const HOME: Where = { repo: REPO, plugin: PLUGIN };

//   `maxBuffer`: without it node stops reading at 1 MiB, and a longer ledger counts as unreadable, so every target was chosen (2026-12-26) /
//   `maxBuffer`: 無いと node は 1 MiB で読むのをやめる。それより長い台帳が「読めない」になり、全部の的が選ばれていた（2026-12-26）
const git = (repo: string, ...a: string[]) => spawnSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });

/** Where a target's file is: heads in OUTSIDE from the repo root, the rest from the plugin (2026-08-23)
 *  的を当てる先を解く: OUTSIDE の頭の道はリポジトリの根から、それ以外はプラグインから */
export function target(plugin: string, rel: string): string {
  if (OUTSIDE.includes(rel.split("/", 1)[0])) return join(dirname(dirname(plugin)), rel);
  return join(plugin, rel);
}

/** The salt mixed into samples: the PR's HEAD (a different sample per PR, the same within one PR) / 標本に混ぜる塩（PR の HEAD） */
export function salt(repo: string): string {
  return (git(repo, "rev-parse", "HEAD").stdout || "").trim();
}

/** Whether a target's file reads a touched baseline. **A file that cannot be read counts as reading it** (choose more)
 *  的の file が、触った土台を読むか。**file が読めなければ読むと見なす**（選ぶ側に倒す） */
export function readsBase(m: Target, bases: string[], plugin: string): boolean {
  let src: string;
  try { src = readFileSync(target(plugin, m.file), "utf8"); } catch { return true; }
  return bases.some((b) => src.includes(BASE_TOKENS[b] ?? basename(b)));
}

/** A stratified sample: **at least one per stratum**, then one per `then` (or stratum) up to `cap`. The order is a hash of the key and the
 *  salt, so the sample is not the same every time / 層別の標本。各層から最低 1 本、残りを `then` ごとに 1 本ずつ `cap` 本まで。順は鍵と塩の hash */
export function stratified<T extends Target>(pool: T[], stratum: (m: T) => string, cap: number, s: string, then?: (m: T) => string): T[] {
  const h = (m: T) => createHash("sha256").update(s + mkey(m), "utf8").digest("hex");
  const order = pool.map((m) => [h(m), m] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, m]) => m);
  const got: T[] = [];
  const seen = new Set<string>();
  for (const m of order) if (!seen.has(stratum(m))) { seen.add(stratum(m)); got.push(m); }
  const by = then ?? stratum;
  const seen2 = new Set(got.map(by));
  for (const m of order) {
    if (got.length >= cap) break;
    if (!got.includes(m) && !seen2.has(by(m))) { seen2.add(by(m)); got.push(m); }
  }
  return got.slice(0, Math.max(cap, seen.size));
}

/** Rows of other branches' deferrals that touched the same baseline (for the breaker). Only rows merged into main or recent ones count:
 *  an abandoned branch's row stays 30 days (ratchetreview review). 0 when unreadable
 *  他の枝の持ち越しのうち、同じ土台に触れた行の数（ブレーカー用）。main に入った行と最近の行だけ数える。読めなければ 0 */
export function deferredRowsFor(bases: string[], repo: string, now = Date.now() / 1000): number {
  try {
    const me = D.branch_name(repo);
    return D.load().rows.filter((r) => r.branch !== me && bases.some((b) => String(r.why ?? "").includes(b))
      && (now - Number(r.at ?? 0) <= BREAKER_RECENT_DAYS * 86400 || D.is_merged(repo, String(r.commit ?? ""), "origin/main") === true)).length;
  } catch {
    return 0;
  }
}

export interface Narrowed { keep: Target[]; defer: [string[] | "all", string] | null; lines: string[] }

/** The targets related to the diff `ref...HEAD`. **null when it cannot tell** (the caller applies everything; never narrow by guessing)
 *  差分 `ref...HEAD` に関係する的。**判定できないときは null**（呼ぶ側が全件に倒す。推測で減らさない）
 *
 *  Chosen: (1) targets on touched files (2) targets new or rewritten since the ref's ledger (3) targets whose check name is in a touched
 *  test file, and targets aimed at that file (4) targets of a touched TS test file's checks (5) a sample of the targets reading a touched
 *  baseline (all of them when the breaker is up), and a sample per judging path when the harness is touched; the rest is deferred
 *  選ぶ的: ①直した file を狙う的 ②ref の台帳に無い（足した・書き換えた）的 ③触った試験の file に名前が在る検査を狙う的と、その file を狙う的
 *  ④触った TS の試験 file の検査を狙う的 ⑤触った土台を読む的の標本（ブレーカーが上がれば全部）と、器を触ったときの判定の道ごとの標本。残りは持ち越す */
export function narrow(muts: Target[], ref: string, w: Where = HOME): Narrowed | null {
  const lines: string[] = [];
  const d = git(w.repo, "diff", "--name-only", `${ref}...HEAD`);
  if (d.status !== 0) { console.log(`  **差分が取れない（${ref}）。全件当てる**`); return null; }
  const files = (d.stdout || "").split("\n").filter((x) => x.trim());
  const rel = relative(w.repo, w.plugin).split(sep).join("/");
  //   **A target's path resolves two ways** (as `target()`): heads in OUTSIDE from the root, the rest from the plugin. Both count as touched
  //   (until 2026-09-08 only plugin-relative ones did, and targets outside the plugin were never chosen)
  //   **的の道は 2 通りで解かれる**（`target()` と同じ）。両方を触った file に含める（09-08 まではプラグインの外の的が原理的に選ばれなかった）
  const touched = new Set(files.filter((f) => f.startsWith(rel + "/")).map((f) => f.slice(rel.length + 1)));
  for (const f of files) if (OUTSIDE.includes(f.split("/", 1)[0])) touched.add(f);
  const hit = [...touched].filter((t) => FULL_WHEN.includes(t)).sort();
  const harness = HARNESS.some((h) => hit.includes(h));
  const bases = hit.filter((t) => !HARNESS.includes(t));
  //   **If the old ledger cannot be read, every target is new** (never fall to the side that drops checks) / 台帳が読めなければ全部を「新しい」と読む
  const old = git(w.repo, "show", `${ref}:${rel}/tests/mutations.json`);
  let oldset = new Set<string>();
  try { if (old.status === 0) oldset = new Set((JSON.parse(old.stdout) as unknown[]).map((m) => pyJsonDumps(m))); } catch { oldset = new Set(); }
  const key = (m: Target) => pyJsonDumps(m);
  const testOf = (m: Target) => m.test || "test_contract.py";
  const s1 = muts.filter((m) => touched.has(m.file) && !MACHINERY.includes(m.file));
  const s2 = muts.filter((m) => !oldset.has(key(m)));
  //   **A touched TS test file chooses the targets of its checks** (2026-10-29, the P4 review). The names are built when they run
  //   (「TS の試験 <file>: …」), so they are chosen per file / **TS の試験 file を触ったら、その file の検査を狙う的を選ぶ**（file ごと）
  const tsf = new Set(files.map((f) => basename(f)).filter((b) => /^test_[^/]*\.m?ts$/.test(b)));
  const s6 = muts.filter((m) => [...tsf].some((t) => String(m.expect_red ?? "").startsWith(`TS の試験 ${t}: `)));
  const ids = new Set([...s1, ...s2, ...s6].map(key));
  let defer: Narrowed["defer"] = null;
  const s = salt(w.repo);
  let s5: Target[] = [], sample5: Target[] = [];
  //   ★★ **Never back to all** (2026-09-29, TODO 2.6, the user's decision: a PR hits only what it changed, all when idle): a touched baseline
  //   hits one target per file of its readers and defers the rest; the harness hits one per judging path and defers all. **When BREAKER
  //   rows for the same baseline are stacked, all its readers are hit** (ratchetreview review)
  //   ★★ **全件に戻さない**（2026-09-29、TODO 2.6）。土台に触れたら読む的から file ごとに 1 本の標本、器に触れたら判定の道ごとの標本。
  //   **同じ土台の持ち越しが BREAKER 本以上たまっていたら、土台を読む的を全部当てる**
  if (bases.length) {
    s5 = muts.filter((m) => !ids.has(key(m)) && readsBase(m, bases, w.plugin));
    const stack = deferredRowsFor(bases, w.repo);
    if (stack >= BREAKER) {
      console.log(`  **共有の土台の持ち越しが ${stack} 本たまっている（${bases.join(", ")}）。土台を読む的を全部当てる**`);
      sample5 = s5;
    } else {
      sample5 = stratified(s5, (m) => m.file, SAMPLE_BASE, s);
      defer = [s5.filter((m) => !sample5.includes(m)).map((m) => mutKey(m)), "共有の土台: " + bases.join(", ")];
    }
    for (const m of sample5) ids.add(key(m));
  }
  let sampleH: Target[] = [];
  if (harness) {
    sampleH = stratified(muts.filter((m) => !ids.has(key(m))),
      (m) => JSON.stringify([testOf(m), MACHINERY.includes(m.file), !oldset.has(key(m))]), SAMPLE_HARNESS, s, (m) => m.file);
    for (const m of sampleH) ids.add(key(m));
    defer = ["all", "変異の器"];
  }
  const keep = muts.filter((m) => ids.has(key(m)));
  lines.push(`  差分 ${files.length}ファイル → 関係する変異 **${keep.length}件**`
    + `（\`${ref}...HEAD\`。直した file ${s1.length} ／ 足した・書き換えた的 ${s2.length} ／ `
    + `触った TS の試験の的 ${s6.length}。重なりは 1 件に数える）`);
  if (bases.length || harness) {
    lines.push(`  **全件は空いている時の点検へ持ち越す**（土台を読む的 ${s5.length} 本のうち標本 ${sample5.length} 本`
      + `${harness ? ` ／ 器の標本 ${sampleH.length} 本` : ""}。`
      + `持ち越し ${defer && defer[0] === "all" ? "全件" : defer ? defer[0].length : 0}）`);
  }
  for (const l of lines) console.log(l);
  return { keep, defer, lines };
}

/** Targets of material this tree does not declare are left out before narrowing (the generic runner judges them unjudged by `requires`).
 *  The declaration's new name first, else the old one (the 2026-10-26 rename); both present stops / この木が宣言していない資料の的は絞りの前に外す */
export function declaredCorpus(repo: string): Record<string, unknown> | null {
  const decl = ["maynae.json", "ratchet.json"].map((n) => join(repo, n)).filter((p) => existsSync(p));
  if (decl.length > 1) return null;
  try { return (JSON.parse(readFileSync(decl[0] ?? join(repo, "maynae.json"), "utf8")).corpus as Record<string, unknown>) ?? {}; } catch { return {}; }
}

export function main(argv: string[], w: Where = HOME): number {
  const at = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const ref = at("--ref"), out = at("--out");
  if (!ref || !out || ref.startsWith("--") || out.startsWith("--")) { console.error("usage: contract_tools.mts --ref <version> --out <file>"); return 2; }
  let muts = JSON.parse(readFileSync(join(w.plugin, "tests", "mutations.json"), "utf8")) as Target[];
  const corpus = declaredCorpus(w.repo);
  if (corpus === null) { console.error(`maynae.json and ratchet.json both exist / 両方ある: ${w.repo}`); return 1; }
  muts = muts.filter((m) => !(m.corpus && !(String(m.corpus) in corpus)));
  const r = narrow(muts, ref, w);
  if (!r) { console.error(`cannot narrow against ${ref}`); return 1; }
  //   The deferral is stacked here (MAYNAE_MUT_DEFER=0 turns it off) / 持ち越しはここで積む（MAYNAE_MUT_DEFER=0 で積まない）
  if (r.defer && process.env.MAYNAE_MUT_DEFER !== "0") {
    try {
      const br = D.branch_name(w.repo);
      const row = D.add(br, salt(w.repo), r.defer[0], r.defer[1]);
      if (row) {
        const n = row.keys === "all" ? "all" : String((row.keys as string[]).length);
        console.log(`  deferred (branch ${br}, ${n}) / 持ち越しを積んだ（枝 ${br}、${row.keys === "all" ? "全件" : `${n} 本`}）`);
      }
    } catch (e) {
      console.log(`  could not stack the deferral (${String(e)}): the rest of this PR is not in the idle check's ledger`
        + ` / 持ち越しを積めなかった（${String(e)}）。この PR の残りは点検の台帳に載っていない`);
    }
  }
  writeFileSync(resolve(out), r.keep.map((m) => mutKey(m) + "\n").join(""));
  return 0;
}

const isEntry = (() => { try { return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isEntry) process.exitCode = main(process.argv.slice(2));
