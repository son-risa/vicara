// Find PRs shown as "merged" that are not in main (P4, 2026-11-14: rewritten from check_prs.py as is).
// **「マージ済み」と表示されるのに、main に入っていない PR** を見つける。（P4、2026-11-14: check_prs.py をそのまま書き直した）
//
// ## なぜ要るか
//
// 2026-08-18 に**同じ間違いを2回**やった。
//
//     1回目   PR #62 / #63 の基点を `plugin/shared-state` にした
//             その枝は既に main へマージ済み → **2つは枝に入ったまま**
//     2回目   PR #65 も同じ。**「以後は基点を main にします」と書いた直後**
//
//     GitHub の表示   **MERGED**
//     実際            枝に入っただけ。**main には無い**
//     main の契約試験  **通る**（入っていないものは試験されない）
//
// **落ちた形で成立するので、結果に現れない。** 「気をつける」では2回とも防げなかった。
//
// ## 何を見るか
//
//     開いている PR   基点が main でないものを知らせる（意図的な積み上げなら無視してよい）
//     マージ済みの PR **基点が main でなく、かつ main の先祖になっていない**もの
//                     → これが「取り残された」状態。**こちらが本題**
//
// 使い方: `node check_prs.mts [--limit N]`
// 終了コード 0=取り残し無し / 1=取り残しあり / 2=調べられなかった
//
// 発見者: こちら —— 「同じ間違いを2回やった」（PR #62/#63、#65）。GitHub は MERGED、main には無い
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MAIN = "main";

type Sh = { returncode: number; stdout: string; stderr: string };
function sh(args: string[]): Sh {
  const r = spawnSync(args[0], args.slice(1), { encoding: "utf-8", maxBuffer: 1 << 26 });
  //   A command that cannot start is a failure, as Python's run would raise; here it is rc 127 / 起動できない命令は rc 127 とする
  return { returncode: r.error ? 127 : (r.status ?? 1), stdout: r.stdout ?? "", stderr: r.stderr ?? (r.error ? String(r.error.message) : "") };
}

type Pr = { number: number; state: string; baseRefName: string; title: string; headRefOid?: string };
//   Python's s[:n] counts code points / Python の s[:n] は code point で数える
const cut = (s: string, n: number): string => [...s].slice(0, n).join("");

export function main(argv: string[] = process.argv.slice(2)): number {
  let limit = "40";
  const at = argv.indexOf("--limit");
  if (at >= 0) limit = argv[at + 1];

  //   origin を --repo に渡す（2026-10-29、amate の報告）。渡さないと fork では上流の PR 一覧を見る。
  //   gh は origin の URL をそのまま受ける（https・git@・ssh://）。http(s) の user:token は落とす（引数に載ると ps で見える）
  const origin = sh(["git", "remote", "get-url", "origin"]).stdout.trim().replace(/^(https?:\/\/)[^@/]+@/i, "$1");
  if (!origin) {
    console.log("  調べられなかった（origin が無い）");
    return 2;
  }
  const r = sh(["gh", "pr", "list", "--repo", origin, "--state", "all", "--limit", limit,
    "--json", "number,state,baseRefName,title,headRefOid"]);
  if (r.returncode !== 0) {
    console.log("  調べられなかった（gh が使えない）:", cut(r.stderr.trim(), 120));
    return 2;
  }
  let prs: Pr[];
  try {
    prs = JSON.parse(r.stdout) as Pr[];
  } catch (e) {
    console.log("  調べられなかった（出力を読めない）:", (e as Error).message);
    return 2;
  }

  sh(["git", "fetch", "-q", "origin"]);

  const stranded: Pr[] = [], stacked: Pr[] = [];
  for (const p of prs) {
    if (p.baseRefName === MAIN) continue;
    if (p.state === "OPEN") { stacked.push(p); continue; }
    if (p.state !== "MERGED") continue;
    const c = p.headRefOid;
    if (!c) continue;
    //   **PR の先頭コミットが main に届いているかを見る。**
    //     マージコミットで見ると偽陽性が出る（別の PR 経由で中身が入っても、
    //     そのマージコミット自体は枝の中に残るため。実際に #65 で踏んだ）
    const a = sh(["git", "merge-base", "--is-ancestor", c, `origin/${MAIN}`]);
    if (a.returncode !== 0) stranded.push(p);
  }

  if (stacked.length) {
    console.log(`  積み上げている PR が ${stacked.length} 件（意図的なら、基点のマージ順に注意）`);
    for (const p of stacked) console.log(`    #${p.number} → ${p.baseRefName}  ${cut(p.title, 50)}`);
  }

  if (stranded.length) {
    console.log(`\n  ✗ **main に入っていないマージ済み PR が ${stranded.length} 件**`);
    for (const p of stranded) console.log(`    #${p.number} → ${p.baseRefName}  ${cut(p.title, 50)}`);
    console.log("\n  GitHub は MERGED と表示するが、**main には届いていない。**");
    console.log("  基点の枝から main への PR を出すこと。");
    return 1;
  }

  console.log("  ✓ main に届いていないマージ済み PR は無い");
  return 0;
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
