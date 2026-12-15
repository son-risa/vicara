// Before running, check that the declared requirements are met (P4, 2026-11-14: rewritten from preflight.py as is).
// 実行前に、宣言した要求が満たされているかを確かめる。（P4、2026-11-14: preflight.py をそのまま書き直した）
//
//   runtime.json の env に書いた変数のうち、必須のものが設定されているか見る。
//   **未設定のまま走らせない。** 黙って別の場所を見るより、ここで止めるほうがよい。
//
// 使い方: node preflight.mts [--quiet]
// 終了コード 0=合格 / 1=不合格
//
// 発見者: こちら —— 「NO_PREFLIGHT が preflight.js 決め打ちで、Python のスキルは永久に警告され続ける」自己発見
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))));
//   未設定なら止める変数。ここに無いものは任意扱い
const REQUIRED = new Set(["SKILL_OPS_DATA"]);

//   Python's sorted() on str: code point order / Python の文字列の sorted は code point の順
const cmpCp = (a: string, b: string): number => {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0)! - y[i].codePointAt(0)!;
  return x.length - y.length;
};

// SKILL.md が挙げたファイルが実在するかを見る。
//
// なぜ要るか (2026-08-14 に実際に踏んだ):
//   実行系によっては SKILL.md だけ先に置かれ、scripts/ と docs/ は
//   あとから展開される。展開が起きないと **SKILL.md は読めるのに
//   中身が無い**状態になり、読む側には「スキルが壊れている」と見える。
//   「まだ展開されていない」とは見えない。
//   実際、エージェントは分析スクリプトが無いと判断して自力集計に走り、
//   桁を取り違えた集計結果を出した。
//
// ここで言い切れば、その分岐に入らない。
export function checkUnpacked(root: string = ROOT): string[] {
  const md = join(root, "SKILL.md");
  if (!existsSync(md)) return ["SKILL.md が無い"];
  const txt = readFileSync(md, "utf-8");
  //   (?<![\w/]) with Python's Unicode \w / Python の Unicode の \w と同じ
  const re = /(?<![\p{L}\p{N}\p{Mn}\p{Mc}\p{Pc}/])((?:docs|scripts|templates|platform)\/(?:[A-Za-z0-9_.\-]+\/)*[A-Za-z0-9_.\-]+\.[A-Za-z0-9]+)/gu;
  const refs = [...new Set([...txt.matchAll(re)].map((m) => m[1]))].sort(cmpCp);
  return refs.filter((r) => !existsSync(join(root, r)));
}

export function main(argv: string[] = process.argv.slice(2), root: string = ROOT): number {
  const quiet = argv.includes("--quiet");
  const missing = checkUnpacked(root);
  if (missing.length) {
    console.error(`  ✗ SKILL.md が挙げたファイルが ${missing.length} 件無い`);
    for (const r of missing.slice(0, 5)) console.error(`      ${r}`);
    console.error("\n  **スキルが壊れているのではなく、展開されていない可能性がある。**\n"
      + "  実行系によっては、ディレクトリを名指すコマンドが走って初めて\n"
      + "  scripts/ と docs/ が置かれる。自力で代替せず、まずこれを解消すること");
    return 1;
  }
  let env: Record<string, string>;
  try {
    env = (JSON.parse(readFileSync(join(root, "runtime.json"), "utf-8")).env || {}) as Record<string, string>;
  } catch (e) {
    //   A missing file is worded as Python's OSError; a JSON error keeps node's words / 無い file は Python の OSError の文面。JSON の誤りは node の文面のまま
    const x = e as NodeJS.ErrnoException;
    const msg = x.code === "ENOENT" ? `[Errno 2] No such file or directory: '${x.path}'` : x.message;
    console.error(`runtime.json を読めない: ${msg}`);
    return 1;
  }
  const ng: [string, string][] = [];
  for (const [name, why] of Object.entries(env).sort((a, b) => cmpCp(a[0], b[0]))) {
    if (process.env[name]) {
      if (!quiet) console.log(`  ✓ ${name}`);
    } else if (REQUIRED.has(name)) {
      ng.push([name, why]);
    } else if (!quiet) {
      console.log(`  … ${name} 未設定 (任意)`);
    }
  }
  for (const [name, why] of ng) console.error(`  ✗ ${name} が未設定 — ${why}`);
  if (ng.length) {
    console.error("\n必須の環境変数が足りない。設定してから実行すること");
    return 1;
  }
  if (!quiet) console.log("✓ preflight 合格");
  return 0;
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
