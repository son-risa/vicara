// Whether every tracked `.js` file reads as syntax. It only asks `node --check` (P4, 2026-11-14: rewritten from check_js_syntax.py as is).
// **追跡している `.js` が、全数、構文として読めるか。** `node --check` に聞くだけ（P4、2026-11-14: check_js_syntax.py をそのまま書き直した）。
//
// ## なぜ在るか
//
// **この木の `.js` は 51 本で、CI が走らせるのは `test_*.js` の 13 本だけ**だった（2026-09-14 の実測。`.github/workflows/check-skills.yml` の
// `find … -name 'test_*.js'`）。→ **残り 38 本（うち `collection/` が 36 本）は、本線に在るのに誰も開いていない。**
//
// **きっかけは 1 本の file** —— `merge_generations.js`（285 行）を作業木から本線へ移したとき、「この 1 本に門を足すか」を議論した。
// **独立レビューの答えは「筋が悪い」**だった: **1 本だけに門を足すと、38 本のうち 1 本だけ扱いが変わる。「本線に在るのに誰も確かめていない」のは、
// この木では例外ではなく既定である。** やるなら全体に段を 1 つ。node は CI に既に在るので、費用は段 1 つぶん。
//
// **構文しか見ない。** 走らせない。**走らせるには依存（playwright ほか）が要る**からで、`test_*.js` が「依存を入れずに走るものだけ」という決まりを持つのと同じ線である。
//
// ## 断り —— **これは下限である**
//
// `node --check` が通ることは、**その file が正しいことを 1 つも意味しない。読めることしか言っていない。** それでも置くのは、
// いま 38 本について「読めるかどうかすら誰も見ていない」からである。2026-09-14 の実測: 51 本中 51 本が通った（この段は、いま赤を出さない）。
//   落ちるのは  新しく足した `.js` が構文として壊れているとき ／ 既存の `.js` を壊したとき
//   落ちないのは 動かない ／ 要件を満たさない ／ 依存が無い ―― どれも見ていない
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const node = process.execPath;

//   Only what git tracks (node_modules is not tracked). Filter here, not in git: `git ls-files '*.js'` returned 1 file instead of 51
//   (2026-09-14; the pathspec glob does not cross directories)
//   **追跡しているものだけ**を見る。絞りは git に渡さず、こちらで当てる（2026-09-14 に `git ls-files '*.js'` が 51 本でなく 1 本を返した。
//   pathspec の glob が階層をまたがない。空振りを「0 本」と読む形）
export function trackedJs(root: string): string[] | null {
  const r = spawnSync("git", ["-C", root, "ls-files"], { encoding: "utf-8", maxBuffer: 1 << 26 });
  if (r.status !== 0) return null;
  return r.stdout.split("\n").filter((f) => f.trim().endsWith(".js"));
}

//   The repo root, asked of git (counting dirname levels once read plugins/ as the root and 51 files became 1, 2026-09-14)
//   **repo 直下を git に聞く。** dirname を数えて登るのはやめる（2026-09-14 に 1 段間違え、plugins/ を直下と読んで 51 本が 1 本になった）
function toplevel(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const r = spawnSync("git", ["-C", here, "rev-parse", "--show-toplevel"], { encoding: "utf-8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

//   A step that finds 0 of 51 needs a control: a broken `.js` outside the tree must make `node --check` red, a correct one green
//   **対象が 0 件のときこそ、対照が要る。** 木の外の使い捨ての場所に壊れた `.js` を 1 本置いて、`node --check` が赤を返すのを見る（木に file を足さない）
export function selfcheck(): number {
  const d = mkdtempSync(join(tmpdir(), "jscheck-pc-"));
  let rb: number | null, rg: number | null;
  try {
    const bad = join(d, "broken.js");
    writeFileSync(bad, "function x( {\n");
    const good = join(d, "fine.js");
    writeFileSync(good, "const a = 1;\n");
    rb = spawnSync(node, ["--check", bad], { encoding: "utf-8" }).status;
    rg = spawnSync(node, ["--check", good], { encoding: "utf-8" }).status;
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
  const ok = rb !== 0 && rg === 0;
  console.log(`  陽性対照: 壊れた \`.js\` で rc=${rb}（0 でない）／ 正しい \`.js\` で rc=${rg}（0）  → ${ok ? "OK" : "**この段は何も主張していない**"}`);
  return ok ? 0 : 1;
}

function main(): number {
  const root = toplevel();
  if (!root) { console.log("  **git の木でない。** repo 直下が引けない"); return 1; }
  const js = trackedJs(root);
  if (js === null) { console.log("  **git に聞けなかった。** この木は追跡されていない"); return 1; }
  const bad: [string, string][] = [];
  for (const f of js) {
    const p = join(root, f);
    if (!existsSync(p)) continue;
    const r = spawnSync(node, ["--check", p], { encoding: "utf-8" });
    if (r.status !== 0) bad.push([f, (r.stderr ?? "").trim().split("\n").at(-1)!.slice(0, 100)]);
  }
  console.log(`  追跡している \`.js\` **${js.length} 本**（\`git ls-files\` の全数） ／ 構文が読めない **${bad.length} 本**`);
  if (selfcheck()) return 1;
  for (const [f, e] of bad) console.log(`    ✗ ${f}\n        ${e}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
