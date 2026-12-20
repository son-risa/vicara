// Re-derive line numbers from the anchors (P4, 2026-11-14: rewritten from fix_anchors.py as is).
// **錨から行番号を引き直す器。**（2026-09-02。P4、2026-11-14: fix_anchors.py をそのまま書き直した）
//
// ## なぜ要るか
//
// `data/*.json` は文書を `docs/11:2847「機構は文を守り」` の形で引く。
// **錨（引用句）は動かないが、行番号は文書を編集するたびに動く。**
//
// 実測（2026-09-02 の1日）——
//
//     2839 → 2847   `docs/11` §3.5 に段落を足した
//     2847 → 2857   `docs/11` §3.3 に段落を足した
//     **3回、手で数え直した。**
//
// 契約試験の「行番号の参照が、錨で照合できる」が**3回とも捕まえた**が、
// **捕まえるたびに人が数え直していた。** 数え直しは機械の仕事である。
//
// ## 使い方
//
//     node plugins/vicara/scripts/fix_anchors.mts          直す
//     node plugins/vicara/scripts/fix_anchors.mts --check  数えるだけ（直さない）
//
// **錨が文書に1つも無い／2つ以上在るときは止める。**
// どちらも「どの行を指しているか決まらない」ので、黙って直してはいけない。
//
// 発見者: こちら —— 2026-09-02。**同じ日に3回、行番号を手で数え直した**。
//   直接のきっかけは利用者の「網羅的理解が大事」という指示で、
//   「原理的に無理」を55本・62箇所で全数走査した回に、
//   **文書へ段落を足すたびに参照が動いた**。契約試験は3回とも捕まえたが、
//   **捕まえるたびに人が数え直していた。** 数え直しは機械の仕事である。
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
//   `HERE` は `plugins/vicara/scripts`。**根は3つ上。**
//   （2026-09-02 に**2つ上と書いて `ops/ops/…` になった**。
//     `topology_data.doc_path` の註が「2026-08-31 に同じ誤りをした」と書いている。
//     **同じ計算がこれで2箇所目。**候補 N-42「同じものが、複数の名前を持つ」の隣）
const ROOT = dirname(dirname(dirname(HERE)));
//   **番号のうしろに1文字の接尾を許す。**（2026-09-03）
//     日誌を `11a_topology_log.md` へ切り出したとき、錨の指す文が3件そちらへ移った。
//     `(\d+)` のままだと `docs/11a:985` は**この式に当たらず、黙って検査を外れる**
//     （族 I-23「0件が2通りに読める」——「参照が無い」と「参照が読めない」）。
//   u の印で数える: `{4,60}` を Python と同じく字の数で数える（UTF-16 の単位で数えない）
const REF = /`docs\/(\d+[a-z]?):(\d+)「([^」]{4,60})」`/gu;

class Outside extends Error {}
class Stuck extends Error {}

const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };

//   **置き場は木の根の宣言から引く。組み立てない。**（2026-09-21、R1-4）
//     もとは `os.path.join(ROOT, 'ops', 'skill-ops', 'docs', …)` と綴っていた。
//     **ratchet だけの木ではその置き場が無く、17 件の参照が全部「止めた」になり、
//     出力が 1 行増えて `V23` が食い違った**（実測 2026-09-21）。
//     **参照が読めないのではない。この木の担当ではない。**
//   宣言された資料の置き場。宣言が無い／実物が無ければ null（担当外）
function corpusDir(name: string): string | null {
  //   宣言の名前は新しい名前を先に、無ければ古い名前（2026-10-26 の改名）。両方あれば止める
  const decl = ["maynae.json", "ratchet.json"].map((n) => join(ROOT, n)).filter(isFile);
  if (decl.length > 1) {
    console.error("maynae.json and ratchet.json both exist / 両方ある: " + ROOT);
    process.exit(1);
  }
  let d: unknown;
  try {
    d = (JSON.parse(readFileSync(decl[0] ?? join(ROOT, "maynae.json"), "utf-8")).corpus ?? {})[name];
  } catch {
    return null;
  }
  if (!d) return null;
  const p = join(ROOT, String(d));
  return isDir(p) ? p : null;
}

const DOCS = corpusDir("theory");
//   ★ **日誌（`NNa_*_log.md`）は別の置き場**（corpus `journal`。2026-09-25、段2 の B）。
//     理論の文書だけを ratchet の中へ移し、日誌はアーカイブに残した。**見なくなると「見た」が黙って減る**
//     （実測: 17 件 → 12 件。日誌を指す 5 件が数から消えた。族 `I-23`）。
const JOURNAL = corpusDir("journal");

const globNum = (dir: string, num: string): string[] =>
  readdirSync(dir).filter((f) => f.startsWith(`${num}_`) && f.endsWith(".md")).map((f) => join(dir, f));

//   `docs/11` のような番号から本文の行を返す。**題名は持たない**
function docLines(num: string): string[] {
  if (DOCS === null) throw new Outside("この木は理論の文書を宣言していない");
  let g = globNum(DOCS, num);
  if (!g.length && num.endsWith("a")) {
    if (JOURNAL === null) throw new Outside("この木は日誌の置き場（journal）を宣言していない");
    g = globNum(JOURNAL, num);
  }
  if (g.length !== 1) throw new Stuck(`docs/${num} が ${g.length}本 見つかった`);
  return readFileSync(g[0], "utf-8").split("\n");
}

type Moved = [string, string, number, string];
type Stuck3 = [string, string, string];

//   `data/*.json` の参照を、錨から引き直す。（直した, 止めた, 見た, 担当外）を返す
export function scan(fix = false): { moved: Moved[]; stuck: Stuck3[]; seen: number; outside: Stuck3[] } {
  const moved: Moved[] = [], stuck: Stuck3[] = [], outside: Stuck3[] = [];
  let seen = 0;
  const dataDir = join(ROOT, "plugins", "vicara", "data");
  const files = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => f.endsWith(".json")).sort().map((f) => join(dataDir, f)) : [];
  for (const f of files) {
    const t = readFileSync(f, "utf-8");
    let out = t;
    for (const m of t.matchAll(REF)) {
      seen++;
      let lines: string[];
      try {
        lines = docLines(m[1]);
      } catch (e) {
        if (e instanceof Outside) {
          //   **担当外は「止めた」に数えない。**（2026-09-21、R1-4）
          //     混ぜると「錨が決まらない」と同じ顔になり、**直せる問題に見える**。
          seen--;
          outside.push([basename(f), m[0], e.message]);
          continue;
        }
        if (e instanceof Stuck) { stuck.push([basename(f), m[0], e.message]); continue; }
        throw e;
      }
      const hit = lines.flatMap((l, i) => (l.includes(m[3]) ? [i + 1] : []));
      if (hit.length !== 1) {
        //   **0件でも2件以上でも止める。** どの行か決まらない
        stuck.push([basename(f), m[0], `錨が ${hit.length}行に当たる`]);
        continue;
      }
      if (Number(m[2]) !== hit[0]) {
        moved.push([basename(f), m[2], hit[0], m[3]]);
        out = out.replaceAll(m[0], `\`docs/${m[1]}:${hit[0]}「${m[3]}」\``);
      }
    }
    if (fix && out !== t) writeFileSync(f, out);
  }
  return { moved, stuck, seen, outside };
}

function main(argv: string[]): number {
  const fix = !argv.includes("--check");
  const { moved, stuck, seen, outside } = scan(fix);
  //   **担当外と「1件も見ていない」を分ける。**（2026-09-21、R1-4。族 `I-23`）
  if (!seen && outside.length) {
    console.log(`  **この木は理論の文書を宣言していない。参照 ${outside.length}件は担当外**`);
    return 0;
  }
  //   **0件が2通りに読める**（族 I-23）。
  //     「動いていない」のか「1件も見ていない」のか。
  //     **実際に踏んだ** —— 根を2つ上と書いて `data/*.json` が0本になり、
  //     **0件が「異常なし」に見えていた。**
  if (!seen) {
    console.log("  **参照を1件も見ていない。**道の計算が誤っている可能性がある");
    console.log(`    根: ${ROOT}`);
    return 2;
  }
  for (const [f, a, b, q] of moved) console.log(`  ${f}  ${a} → ${b}  「${Array.from(q).slice(0, 40).join("")}」`);
  console.log(`  ${fix ? "直した" : "動いている"}参照: **${moved.length}件** / 見た ${seen}件`);
  if (stuck.length) {
    //   **黙って飛ばさない。** 数えて出す
    console.log(`  **止めた参照: ${stuck.length}件**（錨が決まらない）`);
    for (const [f, r, why] of stuck) console.log(`    ${f}  ${r}  —— ${why}`);
  }
  return stuck.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
