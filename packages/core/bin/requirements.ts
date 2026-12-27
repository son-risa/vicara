#!/usr/bin/env node
// vicara's requirements: the overview page made from the ledger (2026-12-24, the owner's decision).
// vicara の要件: 台帳から作る覧の頁（2026-12-24、オーナーの決め）。
//
//   requirements.ts overview [--write]        docs/requirements/overview.md and overview_ja.md equal what the ledger says
//                                             覧の頁が、台帳から作り直した物と同じか（--write で書き直す）
//   rc 0: yes / 合っている    rc 1: no / 合っていない
//
// A person writes one requirement per part in docs/requirements/parts.json; a part is the `module` of the promise cards. Everything else
// on the page comes from .vicara/ledger/, so a changed promise changes the page.
// 人が書くのは docs/requirements/parts.json の部品ごとの要件だけ。部品は約束カードの module。ほかの欄は台帳から埋まるので、約束が変われば頁も変わる。
//
// That a pull request changing a part's code changes its promise too is looked at by req-tools' `drift.ts --pr` (.vicara/follow.json) /
// コードを変えた PR がその部品の約束も変えたかは、req-tools の `drift.ts --pr` が見る（設定は .vicara/follow.json）
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

type Text = { en: string; ja: string };
export type Parts = { groups: Record<string, Text>; parts: Record<string, { group: string; title: Text; req: Text }> };
type Card = { state?: string; module?: string; text?: string; spec?: string[] };
type Target = { file: string; promise?: string | null };
export type Ledger = { promises: Record<string, Card>; bindings: Record<string, string[]>; targets: Target[] };

const num = (id: string): number => Number(id.replace(/\D+/gu, "")) || 0;
const byNum = (a: string, b: string): number => num(a) - num(b);
const active = (l: Ledger): [string, Card][] => Object.entries(l.promises)
  .filter(([id, c]) => id.startsWith("PRM-") && c.state === "active").sort(([a], [b]) => byNum(a, b));

/** Parts and the ledger name the same parts / 部品の表と台帳の部品が同じか */
export function partProblems(parts: Parts, l: Ledger): string[] {
  const used = new Set(active(l).map(([, c]) => c.module ?? ""));
  const out: string[] = [];
  for (const m of used) if (!parts.parts[m]) out.push(`${m}: has active promises but no requirement in parts.json / 有効な約束が在るのに、parts.json に要件が無い`);
  for (const [m, p] of Object.entries(parts.parts)) {
    if (!used.has(m)) out.push(`${m}: no active promise / 有効な約束が無い`);
    if (!parts.groups[p.group]) out.push(`${m}: unknown group ${p.group} / 群が無い`);
    for (const t of [p.title, p.req]) if (!t?.en?.trim() || !t?.ja?.trim()) out.push(`${m}: English or Japanese is empty / 英日のどちらかが空`);
  }
  return out;
}

/** The first sentence, short enough for one line of a list / 一覧の 1 行に収まる、最初の文 */
const lead = (s: string): string => {
  let cps = Array.from(s.replace(/\s+/gu, " ")), depth = 0;
  for (const [i, c] of cps.entries()) {
    if (c === "（") depth += 1; else if (c === "）") depth -= 1;
    else if (c === "。" && depth <= 0) { cps = cps.slice(0, i); break; }   // not inside parentheses / 括弧の中では切らない
  }
  return (cps.length > 120 ? cps.slice(0, 119).join("") + "…" : cps.join("")).replace(/[|<>*_`[\]\\]/gu, "\\$&");
};

export function overview(parts: Parts, l: Ledger, lang: "en" | "ja"): string {
  const en = lang === "en";
  const cards = active(l);
  const files = new Map<string, Set<string>>(), hits = new Map<string, number>();
  for (const t of l.targets) {
    const m = t.promise ? l.promises[t.promise]?.module : null;
    if (!m) continue;
    hits.set(m, (hits.get(m) ?? 0) + 1);
    if (!/(^|\/)(?:tests?|vendor)\//u.test(t.file)) files.set(m, (files.get(m) ?? new Set()).add(t.file));
  }
  const loose = l.targets.filter((t) => !t.promise).length;
  const out: string[] = en ? [
    "# vicara's requirements", "", "[日本語](overview_ja.md)", "",
    "What vicara must do, part by part. The requirement of each part is written by a person in [parts.json](parts.json); the promises, tests, targets and files come from [the ledger](../../.vicara/ledger/). Do not edit this page: run `node packages/core/bin/requirements.ts overview --write`.", "",
    "A **promise** is one behaviour that must not break. A **test** turns red when it breaks. A **target** breaks the code on purpose, to see that the test really turns red.", "",
    `${Object.keys(parts.parts).length} parts, ${cards.length} active promises. ${loose} targets are not tied to a promise yet.`, "",
    "To change a part: its requirement, its promise, a test that turns red, the code, then this page. CI stops a pull request that changes a part's code and none of its promises; if the behaviour stays the same, say why in a commit message: `No-Change: <file>: <reason>`. It also stops one that rewords a promise and changes no file its targets are in; if only the words change, write `No-Change: PRM-n code: <reason>`.", "",
    "The requirements of the skills and of the bodies (reviewers) are in [plugins/vicara/docs/requirements.md](../../plugins/vicara/docs/requirements.md). The items D-nn are in [the design document](../design/00_index.md).", "",
  ] : [
    "# vicara の要件", "", "[English](overview.md)", "",
    "vicara がしなければならないことを、部品ごとに並べます。部品ごとの要件は [parts.json](parts.json) に人が書き、約束・試験・的・file の欄は [台帳](../../.vicara/ledger/) から埋めます。この頁は直に直さず、`node packages/core/bin/requirements.ts overview --write` で作り直してください。", "",
    "**約束**は、壊れてはいけない動き 1 つです。**試験**は、それが壊れると赤くなります。**的**は、試験が本当に赤くなるかを見るために、コードをわざと壊す場所です。", "",
    `部品 ${Object.keys(parts.parts).length}・有効な約束 ${cards.length}。約束にまだ結んでいない的が ${loose} あります。`, "",
    "部品を直す順は、要件 → 約束 → 赤くなる試験 → コード → この頁です。部品のコードを変えたのに約束が 1 つも変わらない PR は、CI が止めます。動きが同じなら、理由を commit 文に `No-Change: <file>: <理由>` と書きます。逆に、約束の文を変えたのに、その的が在る file が 1 つも変わらない PR も止めます。文だけの直しなら `No-Change: PRM-n code: <理由>` と書きます。", "",
    "スキルと体（査読役など）の要件は [plugins/vicara/docs/requirements.md](../../plugins/vicara/docs/requirements.md)、D-nn の項目は [設計書](../design/00_index.md) に在ります。", "",
  ];
  for (const [g, title] of Object.entries(parts.groups)) {
    out.push(`## ${title[lang]}`, "");
    for (const [m, p] of Object.entries(parts.parts).filter(([, x]) => x.group === g)) {
      const mine = cards.filter(([, c]) => c.module === m);
      const tests = new Set(mine.flatMap(([id]) => l.bindings[id] ?? [])).size;
      const spec = [...new Set(mine.flatMap(([, c]) => c.spec ?? []))].sort(byNum).join(", ");
      const where = [...files.get(m) ?? []].sort().map((f) => `\`${f}\``).join(", ");
      out.push(`### ${p.title[lang]} (${m})`, "", p.req[lang], "");
      out.push(en ? `- Design: ${spec || "none"}` : `- 設計: ${spec || "なし"}`);
      out.push(en ? `- Files the targets break: ${where || "none"}` : `- 的が壊す file: ${where || "なし"}`);
      out.push(en ? `- ${mine.length} promises, ${tests} tests, ${hits.get(m) ?? 0} targets` : `- 約束 ${mine.length}・試験 ${tests}・的 ${hits.get(m) ?? 0}`);
      if (en) out.push(`- Promises: ${mine.map(([id]) => id).join(", ")}`, "");
      else out.push("", ...mine.map(([id, c]) => `  - ${id}: ${lead(c.text ?? "")}`), "");
    }
  }
  return out.join("\n").trimEnd() + "\n";
}

const L = ".vicara/ledger";
const ledger = (read: (p: string) => string): Ledger => {
  const targets = JSON.parse(read(`${L}/mutations.json`));
  return { promises: JSON.parse(read(`${L}/promises.json`)), bindings: JSON.parse(read(`${L}/bindings.json`)), targets: targets.targets ?? targets };
};

export function main(argv: string[], cwd = process.cwd()): number {
  const fromDisk = (p: string): string => readFileSync(join(cwd, p), "utf-8");
  if (argv[0] === "overview") {
    const parts = JSON.parse(fromDisk("docs/requirements/parts.json")) as Parts, l = ledger(fromDisk);
    const problems = partProblems(parts, l);
    if (!problems.length) for (const [lang, name] of [["en", "overview.md"], ["ja", "overview_ja.md"]] as const) {
      const path = `docs/requirements/${name}`, want = overview(parts, l, lang);
      if (argv.includes("--write")) { writeFileSync(join(cwd, path), want); continue; }
      let now = "";
      try { now = fromDisk(path); } catch { /* not there: differs / 無ければ違う */ }
      if (now !== want) problems.push(`${path}: differs from the ledger; run \`node packages/core/bin/requirements.ts overview --write\` / 台帳と違う。左の命令で作り直す`);
    }
    for (const p of problems) console.log(`✗ ${p}`);
    if (!problems.length) console.log("✓ requirements overview / 要件の覧");
    return problems.length ? 1 : 0;
  }
  console.error("usage: requirements.ts overview [--write]");
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
