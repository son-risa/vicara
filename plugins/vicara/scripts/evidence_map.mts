// Match the numbers to where they first appeared —— an intermediate for the paper (P4, 2026-11-14: rewritten from evidence_map.py as is).
// 数字と、その出所を突き合わせる —— 論文用の中間物を作る（P4、2026-11-14: evidence_map.py をそのまま書き直した）。
//
// **なぜ要るか**: この研究には性質の違う 2 種類の証拠がある。前半（なぜその設計をとったか）の出所は**セッションの記録**、後半（それが妥当か）の
// 出所は**リポジトリの検証**。後半は再現可能な形でリポジトリに在る（契約試験・変異試験）。**問題は前半で、中心的な主張ほど証拠がセッションの記録側にある。**
// しかもセッションの記録は既定 30 日で消える（`docs/11_topology.md` 6.4）。ログ全文を論文に載せる必要はない。要るのは中間物で、この道具は
// 「数字 → いつ・どこで最初に現れたか」を機械的に作る。**見つからないことを、見つからないと書く。** 埋めない。
//
// 使い方:
//   node plugins/vicara/scripts/evidence_map.mts --archive <アーカイブの置き場> [--out <出力先>]
//   置き場は環境変数 SKILL_OPS_ARCHIVE でも渡せる（既定は無し。必ず指定する）
// 発見者: こちら —— 論文用の中間物として自作。作りながら族「代理指標を本物として使う」を踏んだ
import { closeSync, openSync, readSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---- 主張を支えている数字 ----
//   pat  記録の中で探す文字列
//   ctx  **pat の近く（既定 200 字）に、ここの語が「全部」無ければ別件**とみなす
//
//   **発言のどこかに在ればよい、では足りない。** 最初にそう作って、14 件中 3 件を取り違えた（実測 2026-08-21）:
//     「強制点の一致 94%」 → 収集の仕事の**画像の取得率 940/1000（94%）**
//     「機構の一致 67%」   → 論文の**「人との差を47〜67%埋める」**
//     「ABS_PATH 13回」    → **門番の判定が13回パスで分かれた**話
//   どれも**もっともらしく、時期だけがおかしかった。** 族「代理指標を本物として使う」。**近さを条件にして絞った。**
//   **それでも 2 件残った。** 原因は「1 語でも当たれば通す」にしていたこと。「パス」「一致」のような広い語が拾ってしまう。**全部の語を要求する。**
export const NEAR = 200;

export const CLAIMS: [string, string, string[]][] = [
  ["自己遵守 0/9", "0/9", ["規律"]],
  ["査読者への指示 4/4", "4/4", ["守"]],
  ["体数のぶれ 2,2,1,1,1,1", "2,2,1,1,1,1", []],
  ["素の LLM の費用", "846,203", []],
  ["査読者を足した費用", "967,749", []],
  ["門番1回の費用", "73,080", []],
  ["変異 17通り中16通りが緑", "17通り", ["変異", "緑"]],
  ["腕1（素の LLM）4/10", "4/10", ["腕1", "検出"]],
  ["腕2（査読×1）5/10", "5/10", ["検出"]],
  ["名札の一致 78%", "78%", ["名札", "一致"]],
  ["機構の一致 67%", "67%", ["機構", "一致"]],
  ["強制点の一致 94%", "94%", ["強制点"]],
  ["Defects4J で族が付く 82%", "82%", ["族"]],
  ["ABS_PATH を13回踏んだ", "13回", ["ABS_PATH"]],
];

type Row = [ts: string, file: string, type: string, near: string, pos: number];

export function textsOf(d: Record<string, unknown>): string {
  const m = (d.message ?? {}) as Record<string, unknown>;
  const c = m.content;
  if (Array.isArray(c)) {
    return c.filter((x) => x && typeof x === "object" && (x as Record<string, unknown>).type === "text")
      .map((x) => String((x as Record<string, unknown>).text ?? "")).join(" ");
  }
  return typeof c === "string" ? c : "";
}

//   Read a file line by line without holding all of it (the archive is ~430MB)
//   file を全部は持たずに 1 行ずつ読む（アーカイブは約 430MB）
function* linesOf(path: string): Generator<string> {
  const fd = openSync(path, "r");
  const buf = Buffer.alloc(1 << 20);
  const dec = new TextDecoder("utf-8");
  let rest = "";
  try {
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      const s = rest + dec.decode(buf.subarray(0, n), { stream: true });
      const parts = s.split("\n");
      rest = parts.pop()!;
      yield* parts;
    }
    rest += dec.decode();
    if (rest) yield rest;
  } finally {
    closeSync(fd);
  }
}

function* walk(dir: string): Generator<string> {
  let ents: string[];
  try { ents = readdirSync(dir); } catch { return; }
  for (const e of ents) {
    const p = join(dir, e);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) yield* walk(p);
    else yield p;
  }
}

export function scan(archive: string): { found: Map<string, Row[]>; nfiles: number } {
  const found = new Map<string, Row[]>();
  let nfiles = 0;
  for (const path of walk(archive)) {
    if (!path.endsWith(".jsonl")) continue;
    nfiles++;
    let lines: Generator<string>;
    try { lines = linesOf(path); } catch { continue; }
    for (const line of lines) {
      //   **先に安い判定で落とす**（430MB を 14 回舐めない）
      if (!CLAIMS.some(([, p]) => line.includes(p))) continue;
      let d: Record<string, unknown>;
      try { d = JSON.parse(line); } catch { continue; }
      if (d.type !== "user" && d.type !== "assistant") continue;
      const ts = String(d.timestamp ?? "");
      const txt = textsOf(d);
      if (!txt || !ts) continue;
      for (const [name, pat, ctx] of CLAIMS) {
        const j = txt.indexOf(pat);
        if (j < 0) continue;
        const near = txt.slice(Math.max(0, j - NEAR), j + NEAR);
        if (ctx.length && !ctx.every((k) => near.includes(k))) continue;
        //   **抜粋は数字の位置で中心化する。** 左だけ出すと、肝心の数字が映らず判定できない
        const pos = Math.min(j, NEAR);
        if (!found.has(name)) found.set(name, []);
        found.get(name)!.push([ts, basename(path).slice(0, 8), String(d.type), near.replaceAll("\n", " "), pos]);
      }
    }
  }
  return { found, nfiles };
}

const cmp = (a: Row, b: Row): number => {
  for (let i = 0; i < 5; i++) {
    const x = a[i], y = b[i];
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
};

export function report(found: Map<string, Row[]>, nfiles: number): string {
  const lines: string[] = [];
  const w = (s: string) => lines.push(s);
  w(`走査したファイル: ${nfiles}`);
  w("");
  w(`${"主張".padEnd(28)}${"件数".padStart(6)}  ${"最古".padEnd(26)}${"出所".padEnd(10)}導出`);
  w("-".repeat(84));
  const missing: string[] = [];
  for (const [name] of CLAIMS) {
    const rows = [...(found.get(name) ?? [])].sort(cmp);
    if (!rows.length) {
      w(`${name.padEnd(28)}${"0".padStart(6)}  ${"**見つからない**".padEnd(26)}`);
      missing.push(name);
      continue;
    }
    const [ts, f, , near, pos] = rows[0];
    w(`${name.padEnd(28)}${String(rows.length).padStart(6)}  ${ts.padEnd(26)}${f.padEnd(10)}`);
    //   **近くの文を必ず出す。** 出さないと、取り違えに気づけない
    const seg = near.slice(Math.max(0, pos - 60), pos + 100);
    w(`${"".padEnd(28)}      抜粋: …${seg}…`);
  }
  w("");
  w(`見つからなかった主張: ${missing.length}件`);
  for (const m of missing) w(`  ${m}`);
  return lines.join("\n");
}

function main(argv: string[]): number {
  const at = (k: string): string | undefined => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const archive = at("--archive") ?? process.env.SKILL_OPS_ARCHIVE;
  const out = at("--out");
  let isDir = false;
  try { isDir = !!archive && statSync(archive).isDirectory(); } catch { isDir = false; }
  if (!isDir) {
    console.error("アーカイブの置き場を --archive か SKILL_OPS_ARCHIVE で指定すること");
    return 2;
  }
  const { found, nfiles } = scan(archive!);
  const text = report(found, nfiles);
  console.log(text);
  if (out) writeFileSync(out, text + "\n");
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
