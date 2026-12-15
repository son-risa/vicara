// The gatekeeper's records search, run by a machine before the gatekeeper starts (2026-10-24, the second step of putting the gatekeeper's work on machines).
// The gatekeeper's stage 2 checks whether the requester already has the answer in the records. Each gatekeeper ran Grep, Glob and Read about 13 times on its own
// (amate's count: 309 gatekeepers, 3,966 calls). Here a machine takes the keys from the task (commit shas, #PR numbers, file names), searches the letters in ~/handoff
// and the review records, and lists the lines that hit. **It only lists candidates.** The gatekeeper still judges, and may still search on its own.
// 門番が起きる前に機械が記録を探す（2026-10-24、門番の機械化の 2 段目）。
// 門番の段 2 は「依頼者が答えを既に記録に持っていないか」を確かめる。門番は 1 体あたり Grep・Glob・Read を 13 回ほど自分で回していた
// （amate の集計: 門番 309 体で 3,966 回）。ここでは課題文から鍵（commit の sha・#PR の番号・file の名前）を拾い、~/handoff の便と査読の記録を機械で探し、
// 当たった行を並べる。**並べるのは候補だけ。** 判定は門番がする。門番は自分でも探してよい。
import { msg } from "./messages.ts";

export type Keys = { shas: string[]; prs: string[]; files: string[] };
export type Doc = { path: string; text: string };
export type Hit = { path: string; line: number; text: string; key: string };

const TASK_RE = /<<<TASK\s*([\s\S]*?)\s*TASK>>>/;
const MAX_KEYS = 12;
export const PER_KEY = 6;
export const MAX_HITS = 30;
const LINE_CHARS = 160;

/** The text the keys are taken from: inside `<<<TASK … TASK>>>`, else the whole prompt / 鍵を拾う文: `<<<TASK … TASK>>>` の中。無ければ全体 */
export function taskText(prompt: string): string {
  const m = TASK_RE.exec(prompt);
  return m ? m[1] : prompt;
}

/** Keys from the task: shas (7–40 hex with a digit; digits only must be 7–12 long and not a date), #PR numbers, file names (basename with a known suffix). Each list keeps the first order and has no repeats.
 *  課題文の鍵: sha（16 進 7〜40 字、数字を含む。数字だけなら 7〜12 字で日付の形でない）・#PR の番号・file の名前（決まった拡張子の basename）。それぞれ出た順で重複なし */
export function keysOf(task: string): Keys {
  const uniq = (xs: string[]) => [...new Set(xs)];
  const shas = uniq([...task.matchAll(/(?<![0-9A-Za-z])([0-9a-f]{7,40})(?![0-9A-Za-z])/g)].map((m) => m[1])
    //   数字だけの sha も在る（6361864）。ただし数字だけは 7〜12 字で、日付（20261024）の形でないものに限る
    .filter((s) => /[0-9]/.test(s) && (/[a-f]/.test(s) || (s.length <= 12 && !/^20\d{6}$/.test(s)))));
  const prs = uniq([...task.matchAll(/(?<![0-9A-Za-z&])#(\d{2,5})(?!\d)/g)].map((m) => "#" + m[1]));
  const files = uniq([...task.matchAll(/(?<![\w.-])((?:[\w.-]+\/)*([\w-][\w.-]*\.(?:py|ts|js|md|json|jsonl|sh|yml|yaml|toml|txt|cbl|cpy|jcl)))(?![\w])/g)]
    .map((m) => m[2]));
  //   **数を切る。** 鍵が多い課題文は、どの鍵も薄く当たって一覧が埋まる
  let left = MAX_KEYS;
  const take = (xs: string[]) => { const t = xs.slice(0, Math.max(0, left)); left -= t.length; return t; };
  return { shas: take(shas), prs: take(prs), files: take(files) };
}

/** The keys as one list, in the order shas → #PR → files / 鍵を 1 列で（sha → #PR → file の順） */
export const allKeys = (k: Keys): string[] => [...k.shas, ...k.prs, ...k.files];

/** Does the line hold the key as a word? A short sha also hits the head of a long one; #12 does not hit #123 / 行に鍵が語として在るか。短い sha は長い sha の頭にも当たる。#12 は #123 に当たらない */
export function holds(line: string, key: string): boolean {
  if (key.startsWith("#")) return holds2(line, key, /\d/);
  if (/^[0-9a-f]+$/.test(key)) return holds2(line, key, /[0-9A-Za-z]/, true);
  return holds2(line, key, /[\w.-]/);
}
function holds2(line: string, key: string, word: RegExp, headOk = false): boolean {
  for (let i = line.indexOf(key); i >= 0; i = line.indexOf(key, i + 1)) {
    const before = i > 0 ? line[i - 1] : "";
    const after = line[i + key.length] ?? "";
    if (before && word.test(before)) continue;
    if (after && word.test(after) && !(headOk && /[0-9a-f]/.test(after))) continue;
    return true;
  }
  return false;
}

/** **The text that goes into the gatekeeper's prompt cannot form a marker.** `<<<` and `>>>` are broken, so a hit cannot open a FOUND or TASK block
 *  **門番の課題文に入る文は、印を作れない。** `<<<`・`>>>` を崩す。当たった行が FOUND や TASK の印を作らないため */
export const defang = (s: string): string => s.replace(/<{3,}/g, (m) => m.split("").join(" ")).replace(/>{3,}/g, (m) => m.split("").join(" "));

/** Search the docs (newest first) for the keys. At most PER_KEY hits per key and MAX_HITS in all; a line is listed once, under the first key that hits it.
 *  文書（新しい順）を鍵で探す。鍵ごとに PER_KEY 行・全部で MAX_HITS 行まで。1 行は 1 回だけ、最初に当たった鍵で並べる */
export function search(docs: Doc[], keys: string[]): { hits: Hit[]; total: number } {
  const per = new Map<string, number>();
  const hits: Hit[] = [];
  let total = 0;
  for (const d of docs) {
    const lines = d.text.split("\n");
    for (let n = 0; n < lines.length; n++) {
      const key = keys.find((k) => holds(lines[n], k));
      if (!key) continue;
      total++;
      if (hits.length >= MAX_HITS || (per.get(key) ?? 0) >= PER_KEY) continue;
      per.set(key, (per.get(key) ?? 0) + 1);
      hits.push({ path: d.path, line: n + 1, key, text: defang(lines[n].trim()).slice(0, LINE_CHARS) });
    }
  }
  return { hits, total };
}

/** The block added after the task (outside `<<<TASK … TASK>>>`, so the task's hash does not change) / 課題文の後ろに足す塊（`<<<TASK … TASK>>>` の外なので、課題文の鍵は変わらない） */
export function block(keys: Keys, scope: string[], found: { hits: Hit[]; total: number }): string {
  const ks = allKeys(keys).join(", ");
  const head = [
    "PRESEARCH",
    msg("presearch.head"),
    msg("presearch.keys", { keys: ks }),
    msg("presearch.scope", { scope: scope.join(msg("presearch.sep")) }),
    found.total
      ? msg("presearch.hits", { total: String(found.total), shown: String(found.hits.length) })
      : msg("presearch.none"),
  ];
  const rows = found.hits.map((h) => defang(`${h.path}:${h.line}: ${h.text}`));
  return [...head, ...rows, "PRESEARCH END"].join("\n");
}
