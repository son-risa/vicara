// Usage (<配布物の根 plugins/vicara> = distribution root plugins/vicara; 入力.json = input.json):
// 使い方: node <ratchet>/packages/core/bin/deps-map.ts <配布物の根 plugins/vicara> < 入力.json
//   Input (stdin): {"full_when": [...], "base_tokens": {...}, "outside": [...]}  —— the harness's FULL_WHEN, BASE_TOKENS, OUTSIDE
//   入力（標準入力）: {"full_when": [...], "base_tokens": {...}, "outside": [...]}  —— 器の FULL_WHEN・BASE_TOKENS・OUTSIDE
//   The population counted is the target files listed in `tests/mutations.json` under the distribution root (same as the harness's reads_base).
//   数える母集団は、配布物の根の `tests/mutations.json` に載る的の file（器の reads_base と同じ）。
//   The decisions (threshold, harness, declarations) are read from `packages/core/data/full-when.json`.
//   決め（閾値・器・宣言）は `packages/core/data/full-when.json` から読む。
//   Switches: MAYNAE_FULL_WHEN_DIRECTION (one|both), MAYNAE_FULL_WHEN_THRESHOLD. If unset, the defaults in data.
//   切り替え: MAYNAE_FULL_WHEN_DIRECTION（one|both）・MAYNAE_FULL_WHEN_THRESHOLD。立てなければ data の既定。
//     In both-direction mode, also looks at the input's "candidates" (baseline candidates not in the list).
//     両向きのときは、入力の "candidates"（一覧に無い土台の候補）も見る。
//   Output: one map (deps-map/1) as JSON. rc 1 if there is a weak baseline or a spelling mismatch (the map is still printed). Read-only.
//   出力: 地図（deps-map/1）を JSON で 1 つ。弱い土台か綴りの食い違いがあれば rc 1（地図は出す）。読むだけ。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { depsMap, rulesFromEnv } from "../src/deps-map.ts";
import { msg } from "../src/messages.ts";

const plugin = process.argv[2];
if (!plugin) {
  process.stderr.write(msg("deps.need_plugin") + "\n");
  process.exit(2);
}
const rules = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "data", "full-when.json"), "utf8"));
const given = JSON.parse(readFileSync(0, "utf8"));
const sw = rulesFromEnv({ threshold: rules.threshold });
const map = depsMap(plugin, {
  full_when: given.full_when, base_tokens: given.base_tokens, candidates: given.candidates ?? [], outside: given.outside ?? [], not_readers: rules.not_readers ?? [],
  harness: rules.harness, declared: rules.declared, threshold: sw.threshold, direction: sw.direction,
});
process.stdout.write(JSON.stringify(map) + "\n");
process.exit(map.weak.length || map.token_mismatch.length || map.strong_undeclared.length ? 1 : 0);
