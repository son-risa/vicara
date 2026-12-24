// Append one line to the skill usage log (P4, 2026-11-14: rewritten from log_usage.py as is).
// Skill 使用ログ追記（P4、2026-11-14: log_usage.py をそのまま書き直した）
// 使用: node log_usage.mts <skill_name> <trigger> [--complete --elapsed <sec> --outcome completed]
//
// 発見者: 記録の外 —— 旧PCから持ち込み。2026-08-09 時点で旧機の skills_data 配下に既存。ログは 08-03 までしか無い
//
// The usage line names log_usage.mts: the .py it named is gone (the only line that differs from the Python one).
// Usage の行は log_usage.mts を名指す。名指していた .py は消えた（Python 版と違うのはこの行だけ）。
import { appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SysExit, expandUser, finish, isoUtc, mkdirs, nowUs, osErr, pathJoin, print, pyDumps, pyInt, pyPath, pyStrip } from "./import_usage.mts";
import type { PyDict } from "./import_usage.mts";

function dataDir(): string {
  const raw = pyStrip(process.env.SKILL_OPS_DATA ?? "");
  if (!raw) throw new SysExit("SKILL_OPS_DATA が未設定です。ログの保存先を環境変数で指定してください");
  const d = expandUser(pyPath(raw));
  mkdirs(d);
  return d;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  return finish(() => {
    // Python made the directory at import time, before looking at argv / Python は argv を見る前（import の時）に置き場を作る
    const log = pathJoin(dataDir(), "usage.jsonl");
    if (argv.length < 2) {
      print("Usage: log_usage.mts <skill_name> <trigger> [--complete --elapsed <sec>]");
      return 1;
    }
    const entry: PyDict = new Map();
    entry.set("ts", isoUtc(nowUs()));
    entry.set("skill", argv[0]);
    entry.set("trigger", argv[1]);
    const args = argv.slice(2);
    entry.set("outcome", args.includes("--complete") ? "completed" : "started");
    if (args.includes("--elapsed")) {
      const i = args.indexOf("--elapsed");
      entry.set("elapsed_sec", i + 1 < args.length ? pyInt(args[i + 1]) : null);
    }
    if (args.includes("--outcome")) {
      const i = args.indexOf("--outcome");
      entry.set("outcome", i + 1 < args.length ? args[i + 1] : "unknown");
    }
    try { appendFileSync(log, pyDumps(entry) + "\n"); } catch (e) { throw osErr(e, log); }
    return 0;
  });
}

const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
