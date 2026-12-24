// Check that the analysis passes on every declared platform (P4, 2026-11-14: rewritten from check_platforms.py as is).
// 宣言した実行系すべてで、分析が通ることを確かめる。（P4、2026-11-14: check_platforms.py をそのまま書き直した）
//
// なぜ要るか (2026-08-14 に実際に踏んだ):
//   platform/*.json を用意し、コードに実行系名の分岐を書かない、という
//   設計は守れていた。それでも **Claude Code 経路は KeyError で落ちていた。**
//   qm 側だけを見て作り込み、cc 側を一度も通していなかった。
//
//   **「分離できている」は宣言では確かめられない。** 通していない経路は壊れる。
//
// 何をするか:
//   platform/*.json ごとに、その宣言 (usage_log.available / record_form) から
//   最小の入力を合成し、analyze_weekly.mts に通す。
//   合成データなので通信も実行系も要らず、CI で回せる。
//
// 何を確かめるか:
//   ① 落ちないこと
//   ② 出力が契約 (schema/summary.schema.json) に合うこと
//   ③ 全判定が measured か not_measured(理由つき) のどちらかであること
//      → 「黙って何も言わない」判定が無い
//
// 使い方:
//   node check_platforms.mts            結果の表を出す
//   node check_platforms.mts --verbose  各実行系の判定内訳も出す
// 終了コード: 0 = 全実行系で通る / 1 = 通らないものがある
//
// 発見者: 利用者 —— 2026-08-13T21:36「qm での実施と cc での実施で機能差ができていませんか？」→ **31分後**
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pyLoads, pyStr, type PyDict, type PyVal } from "./import_usage.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLATFORM_DIR = join(HERE, "..", "platform");
const ANALYZE = join(HERE, "analyze_weekly.mts");

//   合成する行数。判定が動く最小限で足りる
const N_ROWS = 6;
const SKILLS = ["alpha", "beta"];

type Row = Record<string, unknown>;
type Profile = { usage_log?: Row | null } & Row;
type Judge = Record<string, unknown>;

//   Python's sorted() and str[:n] count code points / Python の sorted と str[:n] は code point で数える
const cmpCp = (a: string, b: string): number => {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0)! - y[i].codePointAt(0)!;
  return x.length - y.length;
};
const cut = (s: string, n: number): string => [...s].slice(0, n).join("");
//   f"{s:16}": pad on the right to 16 code points / f"{s:16}" は右を空白で 16 字に
const pad = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - [...s].length));
/**
 * 検査すべき入力の種類を列挙する。
 *
 * **経路ごとに項目集合が違うなら、経路ごとに検査する。**
 * qm は供給 (ターン内) とエクスポート (過去データ) で揃う項目が違い、
 * 片方だけ通しても「宣言したものが動く」ことにならない
 */
export function sources(profile: Profile): [string, Set<string>][] {
  const ul = (profile.usage_log || {}) as Row;
  const by = ul.emitted_by_source;
  if (by && typeof by === "object" && !Array.isArray(by) && Object.keys(by).length) {
    return Object.entries(by as Record<string, string[]>).sort((a, b) => cmpCp(a[0], b[0])).map(([k, v]) => [k, new Set(v)]);
  }
  return [["-", new Set(((ul.emitted || ul.available || []) as string[]))]];
}

/**
 * プロファイルの宣言から、最小の入力を作る。
 *
 * **宣言に無い項目は入れない。** 入れると、実際には来ないものが
 * 来た前提で通ってしまい、検査の意味が無くなる
 */
export function synth(profile: Profile, avail?: Set<string>): Row[] {
  const ul = (profile.usage_log || {}) as Row;
  if (avail === undefined) avail = new Set((ul.emitted || ul.available || []) as string[]);
  const form = "record_form" in ul ? ul.record_form : "event";
  const now = Date.now();
  const rows: Row[] = [];
  if (form === "snapshot") {
    for (const s of SKILLS) {
      const r: Row = { skill: s, record_type: "snapshot" };
      if (avail.has("usage_count")) r.usage_count = 3;
      if (avail.has("last_used_at")) r.last_used_at = now - 86400000;
      rows.push(r);
    }
    //   **一度も使われていないスキル。** 供給されているのに使用記録が
    //     無いものを、供給側が0回として出してくる形。これが判定に
    //     届かないと、最も dead なものが永久に出てこない (2026-08-14)
    if (avail.has("usage_count")) rows.push({ skill: "never-used", record_type: "snapshot", usage_count: 0 });
    return rows;
  }
  for (let i = 0; i < N_ROWS; i++) {
    for (const s of SKILLS) {
      const r: Row = { skill: s };
      if (avail.has("ts")) r.ts = now - i * 3600000;
      for (const [k, v] of [["scope", "p"], ["principal", "x"]]) if (avail.has(k)) r[k] = v;
      if (avail.has("session")) r.session = `sess${i}`;
      if (avail.has("turn")) r.turn = 0;          // 実測で衝突する。衝突したまま渡す
      if (avail.has("used")) r.used = s === SKILLS[0];
      if (avail.has("turn_outcome")) r.turn_outcome = "ok";
      if (avail.has("outcome")) r.outcome = "completed";
      if (avail.has("elapsed_sec")) r.elapsed_sec = 12;
      if (avail.has("tokens")) r.tokens = { input: 5, cache_read: 100 };
      rows.push(r);
    }
  }
  return rows;
}

//   The fifth item: str(value or reason) per judgement, read as Python reads JSON (0.0 stays 0.0) /
//   5 つめ: 判定ごとの str(value か reason)。Python と同じく JSON を読む（0.0 を 0 にしない）
type Checked = [string, "PASS" | "FAIL" | "SKIP", string, Record<string, Judge>, Record<string, string>];

export function check(name: string, path: string, _verbose: boolean, avail?: Set<string>, srcKey = "-"): Checked {
  const prof = JSON.parse(readFileSync(path, "utf-8")) as Profile;
  const rows = synth(prof, avail);
  if (!rows.length) return [name, "SKIP", "合成できる入力が無い (usage_log の宣言が空)", {}, {}];
  const d = mkdtempSync(join(tmpdir(), "cp-"));
  let summary: Row;
  let raw: PyDict;
  try {
    const src = join(d, "in.jsonl");
    const out = join(d, "summary.json");
    //   json.dumps(r, ensure_ascii=False): ", " and ": " between items / 項目の間は ", " と ": "
    writeFileSync(src, rows.map((r) => pyJson(r) + "\n").join(""), "utf-8");
    const p = spawnSync(process.execPath, [ANALYZE, "--from", src, "--platform", path, "--out", out], { encoding: "utf-8" });
    if (p.status !== 0) {
      const lines = (p.stderr || p.stdout || "").trim().split(/\r\n|\r|\n/);
      const tail = lines.length && lines[0] !== "" ? lines[lines.length - 1] : "";
      return [name, "FAIL", `落ちた: ${cut(tail, 80)}`, {}, {}];
    }
    try {
      const text = readFileSync(out, "utf-8");
      summary = JSON.parse(text) as Row;
      raw = pyLoads(text) as PyDict;
    } catch (e) {
      return [name, "FAIL", `出力を読めない (${(e as Error).message})`, {}, {}];
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }

  const js = (summary.judgements || {}) as Record<string, Judge>;
  if (!Object.keys(js).length) return [name, "FAIL", "judgements が空", {}, {}];
  const shown: Record<string, string> = {};
  const rj = (raw.get("judgements") ?? new Map()) as PyDict;
  for (const [jn, r] of rj) {
    if (!(r instanceof Map)) continue;
    const v = (r.get("status") === "measured" ? r.get("value") : r.get("reason")) as PyVal | undefined;
    shown[jn] = pyStr(v === undefined ? null : v);
  }
  const bad: string[] = [];
  for (const [jn, r] of Object.entries(js)) {
    if (!r || typeof r !== "object" || Array.isArray(r)) bad.push(`${jn}: Result 形でない`);
    else if (r.status === "measured") {
      if (r.value === null || r.value === undefined) bad.push(`${jn}: measured なのに null`);
    } else if (r.status === "not_measured") {
      if (!r.reason) bad.push(`${jn}: 理由が無い`);
    } else bad.push(`${jn}: status が不正`);
  }
  if (bad.length) return [name, "FAIL", bad.slice(0, 2).join("; "), js, shown];
  //   **宣言した能力が実際に出ているかを照合する。**
  //     落ちないことだけを見ていると、「何も測れない」と
  //     「何も測れないはず」が区別できない。実際、snapshot 対応を潰しても
  //     0/6 になるだけで PASS のままだった (2026-08-14)
  const got = new Set(Object.entries(js).filter(([, r]) => r.status === "measured").map(([jn]) => jn));
  const expAll = ((prof.usage_log || {}) as Row).judgements_expected;
  if (expAll && typeof expAll === "object" && !Array.isArray(expAll)) {
    const ea = expAll as Record<string, string[]>;
    const exp = new Set(srcKey in ea ? ea[srcKey] : (ea["-"] ?? []));
    const lack = [...exp].filter((x) => !got.has(x)).sort(cmpCp);
    const extra = [...got].filter((x) => !exp.has(x)).sort(cmpCp);
    if (lack.length) return [name, "FAIL", `宣言では実施できるはずだが未実施: ${lack.join(", ")}`, js, shown];
    if (extra.length) return [name, "FAIL", `宣言に無い判定が実施された（宣言が古い）: ${extra.join(", ")}`, js, shown];
    return [name, "PASS", `${got.size}/${Object.keys(js).length} 判定が実施（宣言どおり）`, js, shown];
  }
  return [name, "PASS", `${got.size}/${Object.keys(js).length} 判定が実施（期待の宣言なし）`, js, shown];
}

/** json.dumps(v, ensure_ascii=False) for the synthesized rows (strings, ints, bools, flat objects) /
 *  合成した行の json.dumps(ensure_ascii=False)（文字列・整数・真偽・平たい辞書） */
function pyJson(v: unknown): string {
  if (v && typeof v === "object" && !Array.isArray(v)) return "{" + Object.entries(v as Row).map(([k, x]) => JSON.stringify(k) + ": " + pyJson(x)).join(", ") + "}";
  if (Array.isArray(v)) return "[" + v.map(pyJson).join(", ") + "]";
  return JSON.stringify(v);
}

export function main(argv: string[] = process.argv.slice(2)): number {
  let verbose = false;
  for (const x of argv) {
    if (x === "--verbose") verbose = true;
    else if (x === "-h" || x === "--help") {
      process.stdout.write("usage: check_platforms.mts [-h] [--verbose]\n\noptions:\n  -h, --help  show this help message and exit\n  --verbose\n");
      return 0;
    } else {
      process.stderr.write(`usage: check_platforms.mts [-h] [--verbose]\ncheck_platforms.mts: error: unrecognized arguments: ${argv.filter((y) => y !== "--verbose").join(" ")}\n`);
      return 2;
    }
  }
  const files = readdirSync(PLATFORM_DIR).filter((f) => f.endsWith(".json")).sort(cmpCp);
  if (!files.length) {
    console.log("platform/*.json が無い");
    return 1;
  }
  let ng = 0;
  console.log(`${pad("platform", 16)} ${pad("結果", 6)} 内容`);
  for (const f of files) {
    const base = f.slice(0, -5);
    const path = join(PLATFORM_DIR, f);
    const prof = JSON.parse(readFileSync(path, "utf-8")) as Profile;
    for (const [src, avail] of sources(prof)) {
      const name = src === "-" ? base : `${base}/${src}`;
      const [n, st, msg, js, shown] = check(name, path, verbose, avail, src);
      const mark = { PASS: "✓", FAIL: "✗", SKIP: "…" }[st];
      console.log(`${pad(n, 16)} ${mark} ${pad(st, 4)} ${msg}`);
      if (st === "FAIL") ng++;
      if (verbose && Object.keys(js).length) {
        for (const [jn, r] of Object.entries(js)) {
          console.log(`    ${pad(jn, 16)} ${pad(String(r.status), 13)} ${cut(shown[jn] ?? "None", 46)}`);
        }
      }
    }
  }
  if (ng) {
    console.log(`\n${ng} 件の実行系で通らない。**宣言しているのに動かない状態。**`);
    return 1;
  }
  console.log("\n宣言した実行系すべてで通る");
  return 0;
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
