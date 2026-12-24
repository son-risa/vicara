#!/usr/bin/env node
// How many tests that ran does no name in the ledger reach? Reads the output of one whole contract run /
// 走った試験のうち、台帳のどの名も届かない物は何本か。約束試験を丸ごと 1 回走らせた出力を読む
//
//   node packages/core/bin/ledger-fit.ts <output> [--max-loose N]
//
// A target's test and a promise's `check` hold a part of a test name. A test that neither reaches is "loose": it looks after something
// nobody wrote down as a promise. Their number may go down and not over N. That each name matches exactly one test is looked at by
// run_contract.mts itself. Exit code: 0 within N / 1 over N / 2 the output could not be counted (missing, or the run was cut short).
// 的が狙う試験と約束の check は、試験の名の一部を持つ。どちらも届かない試験は、約束に書いていない何かを見ている。数は減るだけで、N を超えない。
// 名がちょうど 1 本に当たるかは run_contract.mts が見る。終了コード: 0 N 以下／1 N を超えた／2 数えられない（出力が無い・途中で切れた）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "../src/contract-adapter.ts";
import { ledgerDirIn } from "../src/target.ts";

type Named = Record<string, { name?: string; state?: string; check?: string }>;
//   Names are compared without bold marks, as run_contract.mts does / 名は run_contract.mts と同じく、太字の印を外して比べる
const plain = (s: string): string => s.replaceAll("**", "");

export function looseTests(d: { tests: Named; mutations: { expect_red: string[] }[]; promises: Named }, ran: string[]): string[] {
  const names = [...new Set(d.mutations.flatMap((m) => m.expect_red))].map((id) => d.tests[id]?.name ?? "")
    .concat(Object.entries(d.promises).filter(([id, p]) => !id.startsWith("_") && p.state === "active").map(([, p]) => p.check ?? ""))
    .filter((n) => n).map(plain);
  return ran.filter((r) => !names.some((n) => plain(r).includes(n)));
}

function main(argv: string[]): number {
  const [file, flag, max] = argv;
  if (!file || (flag !== undefined && (flag !== "--max-loose" || !/^\d+$/u.test(max ?? ""))) || argv.length > 3) {
    console.error("usage: node packages/core/bin/ledger-fit.ts <output of run_contract.mts> [--max-loose N]");
    return 2;
  }
  const run = existsSync(file) ? parse(readFileSync(file, "utf-8")) : undefined;
  if (!run?.summary || !run.checks.size) {
    console.error(`the run did not end, or printed no test / 走り切っていないか、試験が 1 本も出ていない: ${file}`);
    return 2;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const read = (f: string) => JSON.parse(readFileSync(join(root, ledgerDirIn(root), f), "utf-8"));
  const loose = looseTests({ tests: read("tests.json"), mutations: read("mutations.json"), promises: read("promises.json") }, [...run.checks.keys()]);
  const over = flag !== undefined && loose.length > Number(max);
  if (over) for (const l of loose) console.log(`loose / どの名も届かない: ${l}`);
  console.log(`tests that ran ${run.checks.size}, loose ${loose.length}${flag ? ` (at most ${max})` : ""} / 走った試験 ${run.checks.size} 本・台帳のどの名も届かない試験 ${loose.length} 本`);
  return over ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
