// Usage ([記録の置き場…] = record location; default is runs/ under $MAYNAE_STATE_DIR or ~/.local/state/peer-review):
// 使い方: node <ratchet>/packages/core/bin/judge-records.ts [記録の置き場（既定は $MAYNAE_STATE_DIR か ~/.local/state/peer-review の runs/）]
//   Stage 4: for every run record the harness wrote, redo the result with the TS judging parts and print the mismatches as JSON. Read-only.
//   段4: 器が書いた走行の記録の全部について、TS の判定の部品で結果をやり直し、食い違いを JSON で出す。読むだけ。
//   rc 1 if there is a mismatch (the summary is still printed). Rows that cannot be compared (records from before stage 4) are only counted.
//   食い違いがあれば rc 1（集計は出す）。比べられない行（段4 より前の記録）は数えるだけ。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { rejudgeRecord, summarize, type Rejudge } from "../src/shadow.ts";

const root = process.argv[2] ?? join(process.env.MAYNAE_STATE_DIR || join(homedir(), ".local", "state", "peer-review"), "runs");
const all: Rejudge[] = [];
const walk = (d: string) => {
  if (!existsSync(d)) return;
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".json")) {
      try { all.push(...rejudgeRecord(JSON.parse(readFileSync(p, "utf8")))); } catch { /* half-written or broken files are not counted ／ 書きかけ・壊れた file は数えない */ }
    }
  }
};
walk(root);
const s = summarize(all);
process.stdout.write(JSON.stringify({ root, ...s, examples: all.filter((x) => x.ts !== null && x.ts !== x.py).slice(0, 10) }) + "\n");
process.exit(s.mismatch ? 1 : 0);
