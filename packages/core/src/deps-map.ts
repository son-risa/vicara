// A map of the conditions that fall back to the full run (first slice of stage 3, 2026-09-30).
// 全件に戻る条件の地図（段3 の一切れ目、2026-09-30）。
//
// The mutation testing harness (`plugins/vicara/tests/test_mutations.py`) holds by hand `FULL_WHEN`, the list of baselines that "fall back to the full run" when touched, and
// 変異試験の器（`plugins/vicara/tests/test_mutations.py`）は、触ると「全件に戻る」土台の一覧 `FULL_WHEN` と、
// `BASE_TOKENS`, the spellings that decide whether a file reads a baseline. When chosen by hand, a file with few readers can slip in,
// 土台を読むかを判じる綴り `BASE_TOKENS` を手で持っている。手で選ぶと、読み手の少ない file が紛れ込んだり、
// or a declaration without a reason can linger, without anyone noticing (codereview's proposal, TODO "do not choose the list of shared baselines by hand…").
// 理由の無い宣言が残ったりしても気づけない（codereview の案、TODO「共有の土台の一覧を手で選ばず…」）。
//
// This part counts the readers of each baseline into a map, and checks **the grounds for each baseline in the list**:
// この部品は、土台ごとの読み手を数えて地図にし、**一覧に入っている土台の根拠**を確かめる:
//   whether the readers reach the threshold, or there is a declaration with a reason (`declared`). If neither, it is "weak".
//   読み手が閾値以上か、理由を書いた宣言（`declared`）があるか。どちらも無ければ「弱い」。
// **One direction only** (owner-san's decision, 2026-09-30). The reverse direction (baselines with many readers that are not in the list) will be decided after looking at the numbers.
// **片向きだけ**（オーナーさんの決め、2026-09-30）。逆向き（読み手が多いのに一覧に無い土台）は、数を見てから決める。
//
// Readers are counted the same way as the harness's `reads_base`: whether the spelling **is present as a substring** in the contents of
// 読み手の数え方は器の `reads_base` と同じ: **的の file**（`tests/mutations.json` の各行の `file`）の中身に
// **the target files** (the `file` of each row in `tests/mutations.json`). Unless the counting is the same, when the map and the harness disagree we cannot say which is right.
// 綴りが**部分文字列として在るか**。同じ数え方にしておかないと、地図と器の判定が食い違ったときに、どちらが正しいか言えない。
// **The population counted is also the same target files as the harness** (2026-09-30, ratchetreview's review). At first it counted all tracked `.py` files,
// **数える母集団も器と同じ的の file にする**（2026-09-30、ratchetreview の査読）。はじめは追跡下の `.py` 全部を数えていて、
// which pulled in test files and files that merely mention the word in a comment, so `ledger_read` came out lenient at 7 (3 among the target files).
// 試験の file や註で語に触れただけの file まで入り、`ledger_read` は 7 本（的の file では 3 本）と甘く出ていた。
// **It deliberately differs from the harness in exactly one place**: the files that hold the list itself (data's `not_readers`) are not counted as readers. The harness's `reads_base`
// **器と 1 か所だけ意図してずれる**: 一覧そのものを持つ file（data の `not_readers`）は読み手に数えない。器の `reads_base` は
// does not exclude them, but on the side that counts grounds, counting a file that merely writes the list would make the grounds count themselves.
// 外さないが、根拠を数える側では、一覧を書いているだけの file を数えると根拠が自分を数える形になるため。
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export interface DepsInput {
  full_when: string[];                 // The harness's FULL_WHEN (paths from the distribution root `plugins/vicara`) ／ 器の FULL_WHEN（配布物の根 `plugins/vicara` からの道）
  base_tokens: Record<string, string>; // The harness's BASE_TOKENS (baseline → spelling) ／ 器の BASE_TOKENS（土台 → 綴り）
  harness: string[];                   // The harness itself (not counted by spelling; held by declaration) ／ 器そのもの（綴りで数えない。宣言で持つ）
  declared: Record<string, string>;    // Declarations with a reason (baseline → reason) ／ 理由を書いた宣言（土台 → 理由）
  threshold: number;                   // Threshold for the number of readers ／ 読み手の数の閾値
  // One direction (grounds for the list only) / both directions (also list strong baselines not in the list). Default is one direction
  direction?: "one" | "both";          // 片向き（一覧の根拠だけ）／両向き（一覧に無い強い土台も挙げる）。既定は片向き
  // In both-direction mode, candidate baselines not in the list (paths from the distribution root)
  candidates?: string[];               // 両向きのとき、一覧に無い土台の候補（配布物の根からの道）
  // The harness's OUTSIDE (paths with these heads are resolved from the repository root; same as the harness's `target`)
  outside?: string[];                  // 器の OUTSIDE（この頭の道はリポジトリの根から解く。器の `target` と同じ）
  // Target files not counted as readers (a path, or a head ending in /). The files that hold the list itself
  not_readers?: string[];              // 読み手に数えない的の file（道、または / で終わる頭）。一覧そのものを持つ file
}

export interface DepsMap {
  schema: "deps-map/1";
  threshold: number;
  bases: Record<string, { token: string; readers: string[]; n: number }>;
  declared: Record<string, string>;
  direction: "one" | "both";
  // Baselines in the list whose readers are below the threshold and that have no declaration
  weak: string[];                      // 一覧に在るのに、読み手が閾値未満で宣言も無い土台
  // Both-direction mode only: baselines not in the list whose readers reach the threshold
  strong_undeclared: string[];         // 両向きのときだけ: 一覧に無いのに、読み手が閾値以上の土台
  // Mismatch between BASE_TOKENS and "FULL_WHEN minus the harness"
  token_mismatch: string[];            // BASE_TOKENS と「FULL_WHEN から器を除いたもの」の食い違い
}

/** The target files (the `file` of each row in `tests/mutations.json`, deduplicated and sorted). Empty if unreadable
 *  的の file（`tests/mutations.json` の各行の `file`、重なりを除いて並べる）。読めなければ空 */
export function targetFiles(plugin: string): string[] {
  try {
    const muts = JSON.parse(readFileSync(join(plugin, "tests", "mutations.json"), "utf8"));
    return [...new Set((Array.isArray(muts) ? muts : []).map((m: { file?: unknown }) => m?.file)
      .filter((f: unknown): f is string => typeof f === "string" && f.length > 0))].sort();
  } catch {
    return [];
  }
}

/** Resolve a target path (same as the harness's `target`: paths whose head is in `outside` resolve from the repository root, the rest from the distribution root)
 *  的の道を解く（器の `target` と同じ: 頭が `outside` の道はリポジトリの根から、ほかは配布物の根から） */
export function resolveTarget(plugin: string, rel: string, outside: string[]): string {
  return outside.includes(rel.split("/", 1)[0]) ? join(dirname(dirname(plugin)), rel) : join(plugin, rel);
}

/** Switches for the decisions (environment variables). **If not set, data's defaults apply** (owner-san's decision: one direction, threshold 5).
 *  決めの切り替え（環境変数）。**立てなければ data の既定**（オーナーさんの決め: 片向き・閾値 5）。
 *  Switching does not change the code, so there is no need to redo the mutation test. Which decisions a run used is kept in the map's `direction` and `threshold`
 *  切り替えてもコードは変わらないので、変異試験のやり直しは要らない。どの決めで走ったかは地図の `direction`・`threshold` に残る
 *    MAYNAE_FULL_WHEN_DIRECTION  one | both
 *    MAYNAE_FULL_WHEN_THRESHOLD  a positive integer
 *    MAYNAE_FULL_WHEN_THRESHOLD  正の整数 */
export function rulesFromEnv(defaults: { threshold: number }, env: Record<string, string | undefined> = process.env):
    { threshold: number; direction: "one" | "both" } {
  const d = env.MAYNAE_FULL_WHEN_DIRECTION;
  const t = Number(env.MAYNAE_FULL_WHEN_THRESHOLD);
  return {
    direction: d === "both" ? "both" : "one",
    threshold: Number.isInteger(t) && t > 0 ? t : defaults.threshold,
  };
}

/** The spelling that decides whether a file reads baseline `base`. Same default as the harness (if not in BASE_TOKENS, the file name)
 *  土台 `base` を読むかを判じる綴り。器と同じ既定（BASE_TOKENS に無ければ file 名） */
export function tokenOf(base: string, tokens: Record<string, string>): string {
  return tokens[base] ?? basename(base);
}

export function depsMap(plugin: string, input: DepsInput, files: string[] = targetFiles(plugin)): DepsMap {
  const srcs = new Map<string, string>();
  const skip = input.not_readers ?? [];
  for (const f of files) {
    if (skip.some((x) => (x.endsWith("/") ? f.startsWith(x) : f === x))) continue;
    try {
      srcs.set(f, readFileSync(resolveTarget(plugin, f, input.outside ?? []), "utf8"));
    } catch {
      // Unreadable files are not counted (the harness "treats unreadable as reading", but this is the side that counts grounds, so it does not count them)
      // 読めない file は数えない（器は「読めなければ読むと見なす」が、ここは根拠を数える側なので数えない）
    }
  }
  const harness = new Set(input.harness);
  const bases: DepsMap["bases"] = {};
  const weak: string[] = [];
  for (const b of input.full_when) {
    if (harness.has(b)) continue;
    const token = tokenOf(b, input.base_tokens);
    const readers = [...srcs].filter(([f, s]) => f !== b && s.includes(token)).map(([f]) => f);
    bases[b] = { token, readers, n: readers.length };
    if (readers.length < input.threshold && !input.declared[b]) weak.push(b);
  }
  for (const h of input.harness) {
    if (!input.declared[h]) weak.push(h);
  }
  const direction = input.direction ?? "one";
  const strong_undeclared: string[] = [];
  if (direction === "both") {
    const listed = new Set(input.full_when);
    for (const c of input.candidates ?? []) {
      if (listed.has(c)) continue;
      const token = tokenOf(c, input.base_tokens);
      const n = [...srcs].filter(([f, s]) => f !== c && s.includes(token)).length;
      if (n >= input.threshold) strong_undeclared.push(c);
    }
  }
  const want = input.full_when.filter((b) => !harness.has(b)).sort();
  const have = Object.keys(input.base_tokens).sort();
  const token_mismatch = [...want.filter((b) => !have.includes(b)), ...have.filter((b) => !want.includes(b))];
  return { schema: "deps-map/1", threshold: input.threshold, direction, bases, declared: input.declared,
           weak: weak.sort(), strong_undeclared: strong_undeclared.sort(), token_mismatch };
}
