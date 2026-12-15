#!/usr/bin/env node
// Cut the journal out of a ledger document (the same as the old scripts/split_log.py, rewritten in TypeScript in P4, 2026-11-12).
// 日誌を、台帳の文書から切り出す（旧 scripts/split_log.py と同じ。P4 で TypeScript に書き直した、2026-11-12）。
//
//   Found by the user (2026-09-02): "why do the skill-ops documents need a journal?" Measured: 40% of docs/*.md (9,109 of 22,524
//   lines in 37 files) was journal, and the evidence sat in three places (the git commit body, the journal in docs, `observed` in
//   the ledger). The journal in docs was only a place left over from before the canon moved out to data/*.json.
//   発見者: 利用者（2026-09-02）「なぜ skill-ops の文書に日誌が必要なのですか？」。測ると docs/*.md 37 件 22,524 行のうち 40%
//   （9,109 行）が日誌で、根拠が 3 箇所に重なっていた（git のコミット本文・docs の日誌・台帳の observed）。
//
//   **Two layers.** ① a chapter (`## ` or an underlined numbered heading) has a date or a 便 in its heading; ② the chapter is ledger
//   but a sub-section (`### `) inside has a date or a 便 (4.3 was 435 lines and 6 of its 15 sub-headings were dated; looking only at
//   chapters misses them).
//   **2 つの層を見る。** ①章の見出しに日付・便が在る ②章は台帳でも、中の小節（`### `）に日付・便が在る。
//   **The headings stay; only the bodies move.** References like `§2.5` stay alive (95 references name a document and a section).
//   **見出しは元に残し、中身だけ移す。** `§2.5` のような節番号の参照が生きたままになる（実測 95 件）。
//
//   tests/test_topology_candidates.ts imports blocks() and dated() so that the check "the journal has not come back to the ledger"
//   uses the same formula as this tool (two formulas for one thing let one of them rot; 不変条件5, 2026-09-02).
//   tests/test_topology_candidates.ts が blocks()・dated() を読み、「日誌が、台帳へ戻ってきていない」をこの器と同じ式で判定する。
//
//   Use: node plugins/vicara/scripts/split_log.mts <src> <dst> <title> <back> / 使い方は左のとおり
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

//   Python's str.strip(): Unicode whitespace (JS trim() also takes ﻿, which Python does not) /
//   Python の str.strip()（JS の trim() は ﻿ も落とすが、Python は落とさない）
const PY_WS = "[\\s\\u001c-\\u001f\\u0085]";
const STRIP_RE = new RegExp(`^(?:(?!\\uFEFF)${PY_WS})+|(?:(?!\\uFEFF)${PY_WS})+$`, "gu");
export const strip = (s: string): string => s.replace(STRIP_RE, "");
const RSTRIP_RE = new RegExp(`(?:(?!\\uFEFF)${PY_WS})+$`, "u");
const rstrip = (s: string): string => s.replace(RSTRIP_RE, "");
/** set(s) <= {'-', '='} / 字が '-' と '=' だけ（空も真） */
const onlyRules = (s: string): boolean => /^[-=]*$/.test(s);

/** Is line i a chapter heading. / 章の見出しか。
 *  **The number followed by a full stop was dropped once** (2026-09-03, found by checking): the pattern lacked `\.?`, so
 *  `2. 経験の回し方` did not match, the chapter border slipped by one and a whole chapter moved as the body of the one before.
 *  Measured: of 52 underlined lines, 7 are `N.␣`, 35 are `NN.M␣`, 10 follow an empty line (not headings: rules or table borders).
 *  **Check the count of chapters found against the table of contents before use.**
 *  **句点つきの番号を落としていた。**（2026-09-03。検算で見つけた）`\.?` が無く `2. 経験の回し方` が当たらず、章の境が 1 つずれた。
 *  **使う前に、拾えた章の全数を目次として検算すること。** */
export function isCh(t: string[], i: number): boolean {
  const l = t[i];
  if (l.startsWith("## ")) return true;
  if (!/^\p{Nd}+(\.\p{Nd}+)*\.?[ 　](?:﻿|[^\s\u001c-\u001f\u0085])/u.test(l)) return false;  // \S of Python / Python の \S
  return i + 1 < t.length && onlyRules(strip(t[i + 1])) && Array.from(strip(t[i + 1])).length >= 10;
}

const DATE = /202[0-9]-\p{Nd}\p{Nd}-\p{Nd}\p{Nd}/u;
/** Does the block a..b carry a date or a 便 in its heading, or a date in its first three lines / 塊に日付・便が在るか */
export function dated(t: string[], a: number, b: number): boolean {
  return /202[0-9]-\p{Nd}\p{Nd}-\p{Nd}\p{Nd}|第\p{Nd}+便/u.test(t[a]) || t.slice(a, Math.min(a + 3, b)).some((x) => DATE.test(x));
}

export type Block = [number, number, "ch" | "sub"];
/** [start, end, layer] in order; the layer is 'ch' or 'sub' / (開始, 終了, 層) の並び。層は 'ch' か 'sub' */
export function blocks(t: string[]): Block[] {
  const hs: number[] = [];
  for (let i = 0; i < t.length; i++) if (isCh(t, i) || t[i].startsWith("### ")) hs.push(i);
  hs.push(t.length);
  const out: Block[] = [];
  for (let j = 0; j < hs.length - 1; j++) out.push([hs[j], hs[j + 1], isCh(t, hs[j]) ? "ch" : "sub"]);
  return out;
}

export function split(src: string, dst: string, title: string, back: string): [number, number, number, number, number] {
  const t = readFileSync(src, "utf-8").split("\n");
  const bs = blocks(t);
  const keep = bs.length ? t.slice(0, bs[0][0]) : [...t];
  let moved: string[] = [];
  let nch = 0, nsub = 0, skipTo = -1;
  bs.forEach(([a, b, kind], k) => {
    if (a < skipTo) return;
    if (kind === "ch" && dated(t, a, b)) {
      //   The whole chapter moves, with its sub-sections / 章ごと移す（中の小節も一緒に）
      let end = b;
      for (const [, b2, k2] of bs.slice(k + 1)) { if (k2 === "ch") break; end = b2; }
      keep.push(t[a]);
      if (a + 1 < t.length && onlyRules(strip(t[a + 1])) && Array.from(strip(t[a + 1])).length > 10) keep.push(t[a + 1]);
      keep.push("", `**この章の本文は \`${back}\` に移した。**（2026-09-03。日誌と台帳を分けた）`, "");
      moved.push(...t.slice(a, end)); nch++; skipTo = end;
    } else if (kind === "sub" && dated(t, a, b)) {
      keep.push(t[a], "", `**この節の本文は \`${back}\` に移した。**（2026-09-03）`, "");
      moved.push(...t.slice(a, b)); nsub++;
    } else {
      keep.push(...t.slice(a, b));
    }
  });
  //   **Take off the `確認:` mark** (2026-09-03). `確認:` marks a way to check that runs now, and the contract test matches it with
  //   the register; a journal holds the values of the day, so carried as is it fails as "a way to check not in the register".
  //   Keep the record, change only the mark to `確認（当時）:`, with the same form as the check (`確認: `…` → `…``).
  //   **`確認:` の印を外す。**記録は消さず、印だけ `確認（当時）:` に書き換える。式は検査と同じ形にする。
  moved = moved.map((x) => x.replace(/確認: (?=`[^`]+` *→ *`)/gu, "確認（当時）: "));
  writeFileSync(dst,
    `# ${title}\n\n`
    + `**この文書は日誌である。台帳ではない。**（2026-09-03 に \`${basename(src)}\` から切り出した）\n\n`
    + "**見出しは元のまま**にしてある —— `§2.5` のような節番号の参照が生きたままになるため\n"
    + "（文書と節を一緒に名指しした参照が、走査164ファイルで **95件**在る）。\n\n"
    + "**いま何が真かは、台帳を見ること** —— `plugins/vicara/data/*.json`（正本）と\n"
    + "その生成物 `data/*.md`。ここに在るのは「**どうやってそれを知ったか**」であって、\n"
    + "「いま何が真か」ではない。**古い数がそのまま残っている。**\n\n"
    + "---\n\n" + rstrip(moved.join("\n")) + "\n", "utf-8");
  writeFileSync(src, rstrip(keep.join("\n")) + "\n", "utf-8");
  return [nch, nsub, moved.length, t.length, keep.length];
}

//   Run only when node was started with this file (not under `node -e`, where argv[1] is a plain argument) /
//   node がこの file で起こされたときだけ走らせる（`node -e` では argv[1] は入口ではない）
function isEntry(): boolean {
  const m = (import.meta as { main?: unknown }).main;
  if (typeof m === "boolean") return m;
  if (process.execArgv.some((a) => /^(-e|-p|--eval|--print)(=|$)/.test(a))) return false;
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  //   Exactly 4 arguments, or stop before writing (with fewer, the old .py failed on unpacking with rc 1 and wrote nothing; the first
  //   .mts wrote "moved to undefined" into the source with rc 0 — p4-s3g review) / 引数はちょうど 4 個。違えば書く前に rc 2 で止める
  //   （旧 .py は展開で落ちて rc 1・何も書かなかった。最初の .mts は元の文書に「undefined に移した」を書いて rc 0 だった。段3-5 の査読）
  //   CRLF is not normalized (the old io.open turned \r\n into \n); no tracked .md has \r today / CRLF は揃えない（旧は \n に揃えた。いま追跡下の .md に \r は 0 本）
  const args = process.argv.slice(2);
  if (args.length !== 4 || args.some((a) => a === "")) {
    console.error("usage: node split_log.mts <src.md> <dst.md> <title> <back-link>");
    process.exit(2);
  }
  const [src, dst, title, back] = args;
  const [nch, nsub, mv, before, after] = split(src, dst, title, back);
  console.log(`  ${basename(src)}  ${before} → **${after}行**（-${before - after}）`);
  console.log(`  ${basename(dst)}  **${mv}行**（章 ${nch}件 ／ 節 ${nsub}件）`);
}
