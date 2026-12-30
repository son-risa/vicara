#!/usr/bin/env node
// How many tests that ran does no name in the ledger reach? Reads the output of one whole contract run /
// 走った試験のうち、台帳のどの名も届かない物は何本か。約束試験を丸ごと 1 回走らせた出力を読む
//
//   node packages/core/bin/ledger-fit.ts <output> [--loose N]
//
// A target's test and a promise's `check` hold a part of a test name. A test that neither reaches is "loose": it looks after something
// nobody wrote down as a promise. Their number must be N: above it, a new test has no promise; below it, N is out of date. The heading of a
// file whose tests are printed one by one is not a test. That each name matches exactly one test is looked at by run_contract.mts itself.
// A third way to reach a test is test_binds.json in the ledger, written by hand: `binds` (promise → tests) and
// `apart` (why it states no promise → tests). A name is written whole; `…` at its head or tail stands for the rest, for tests printed once
// per gate or whose name holds a count. A line there points to exactly one test that ran and that nothing else in the ledger reaches, under
// an active promise; anything else is an error, so the list cannot go stale in silence.
// Exit code: 0 the number is N / 1 it is not, or the list has an error / 2 the output could not be counted (missing, cut short, or, with N, a
// test was red: a file that fell prints fewer names, so its number means nothing).
// 的が狙う試験と約束の check は、試験の名の一部を持つ。どちらも届かない試験は、約束に書いていない何かを見ている。数は N と同じでなければ
// ならない（多ければ、新しい試験に約束が無い。少なければ、N が古い）。試験を 1 本ずつ刷る file の見出しは、試験でないので数えない。
// 名がちょうど 1 本に当たるかは run_contract.mts が見る。
// 試験に届く 3 つ目の道は、台帳の test_binds.json（人が書く）: `binds`（約束 → 試験の名）と `apart`（約束を言わない理由
// → 試験の名）。名は全文で書き、頭か尻の `…` は残りの字の代わり（門ごとに 1 本ずつ刷る試験や、数の入る名に使う）。1 行が指すのは、走った試験で、台帳のほかの名が届いていない 1 本だけ。そうでない行と、有効でない約束は誤りにする
// （一覧が黙って古くならない）。終了コード: 0 N と同じ／1 違うか、一覧に誤りが在る／2 数えられない（出力が無い・途中で切れた・
// N を渡したのに赤い試験が在る。落ちた file は名を刷らないので、その数は当てにならない）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { part } from "../src/mutation-parts.ts";
import { TABLE } from "../../../plugins/vicara/tests/run_contract.mts";

type Named = Record<string, { name?: string; state?: string; check?: string }>;
//   Names are compared without bold marks, as run_contract.mts does / 名は run_contract.mts と同じく、太字の印を外して比べる
const plain = (s: string): string => s.replaceAll("**", "");
const HEADINGS = new Set(TABLE.filter((r) => r.each).map((r) => r.umb));

export type Binds = { binds: Record<string, string[]>; apart: Record<string, string[]> };

function fits(name: string, t: string): boolean {
  const head = name.startsWith("…"), tail = name.endsWith("…"), k = name.slice(head ? 1 : 0, tail ? -1 : undefined);
  return k !== "" && (head ? (tail ? t.includes(k) : t.endsWith(k)) : tail ? t.startsWith(k) : t === k);
}

/** The tests the hand-written list reaches, and its errors / 人が書く一覧が届く試験と、一覧の誤り */
export function readBinds(b: Binds, promises: Named, ran: string[], loose: string[]): { held: Set<string>; errors: string[] } {
  const errors: string[] = [], by = new Map<string, string>();
  const tests = ran.filter((r) => !HEADINGS.has(r)), free = new Set(loose);
  for (const kind of ["binds", "apart"] as const) for (const [to, names] of Object.entries(b[kind])) {
    if (kind === "binds" && promises[to]?.state !== "active") errors.push(`${to} is not an active promise / 有効な約束でない`);
    for (const n of names) {
      const hit = tests.filter((r) => fits(n, plain(r)));
      if (!hit.length) errors.push(`${to}: no such test ran / 走った試験に無い: ${n}`);
      if (hit.length > 1) errors.push(`${to}: ${hit.length} tests, write one line for each / ${hit.length} 本に当たる。1 本ずつ書く: ${n}`);
      for (const h of hit) {
        if (!free.has(h)) errors.push(`${to}: a target or a check already reaches it, drop the line / 的か check がもう届いている。行を消す: ${h}`);
        if (by.has(h)) errors.push(`${to}: already under ${by.get(h)} / もう ${by.get(h)} に在る: ${h}`);
        by.set(h, to);
      }
    }
  }
  return { held: new Set(by.keys()), errors };
}

export function looseTests(d: { tests: Named; mutations: { expect_red: string[] }[]; promises: Named }, ran: string[]): string[] {
  const names = [...new Set(d.mutations.flatMap((m) => m.expect_red))].map((id) => d.tests[id]?.name ?? "")
    .concat(Object.entries(d.promises).filter(([id, p]) => !id.startsWith("_") && p.state === "active").map(([, p]) => p.check ?? ""))
    .filter((n) => n).map(plain);
  return ran.filter((r) => !HEADINGS.has(r) && !names.some((n) => plain(r).includes(n)));
}

function main(argv: string[]): number {
  const [file, flag, want] = argv;
  if (!file || (flag !== undefined && (flag !== "--loose" || !/^\d+$/u.test(want ?? ""))) || argv.length > 3) {
    console.error("usage: node packages/core/bin/ledger-fit.ts <output of run_contract.mts> [--loose N]");
    return 2;
  }
  const run = existsSync(file) ? part("contract-adapter").parse(readFileSync(file, "utf-8")) : undefined;
  if (!run?.summary || !run.checks.size) {
    console.error(`the run did not end, or printed no test / 走り切っていないか、試験が 1 本も出ていない: ${file}`);
    return 2;
  }
  if (flag && run.summary.failed) {
    console.error(`not counted: ${run.summary.failed} red; fix those first / 数えない: 赤が ${run.summary.failed} 本在る。先にそちらを直す`);
    return 2;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const dir = join(root, part("target").ledgerDirIn(root));
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf-8"));
  const ran = [...run.checks.keys()], promises = read("promises.json") as Named;
  const free = looseTests({ tests: read("tests.json"), mutations: read("mutations.json"), promises }, ran);
  const { held, errors } = readBinds(read("test_binds.json"), promises, ran, free);
  const loose = free.filter((t) => !held.has(t));
  const off = flag !== undefined && loose.length !== Number(want);
  //   Too many: list them, to compare with the list of a green run / 多いときだけ並べる。緑の走行の一覧と比べる
  if (off && loose.length > Number(want)) for (const l of loose) console.log(`loose / どの名も届かない: ${l}`);
  for (const e of errors) console.log(`test_binds.json: ${e}`);
  console.log(`tests that ran ${run.checks.size}, loose ${loose.length}${flag ? ` (must be ${want}: name a promise for a new test, or lower the number / 新しい試験に約束を付けるか、数を下げる)` : ""} / 走った試験 ${run.checks.size} 本・台帳のどの名も届かない試験 ${loose.length} 本`);
  return off || (flag && errors.length) ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
