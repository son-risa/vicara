// Usage: node <ratchet>/packages/core/bin/gate-presearch.ts [--handoff <dir>] [--review <dir>] [--repo <dir>] [--days <n>]  (the prompt on stdin)
// 使い方: node <ratchet>/packages/core/bin/gate-presearch.ts [--handoff <置き場>] [--review <置き場>] [--repo <置き場>] [--days <日数>]（課題文は標準入力）
//   Take the keys from the gatekeeper's task, search the letters in ~/handoff, the review records and the repo's recent commit subjects, and print JSON:
//   {"keys": [...], "hits": <shown>, "total": <all>, "block": "<the block to add after the task>"}. With no key, "block" is "" (nothing searched). Read-only.
//   門番の課題文から鍵を拾い、~/handoff の便・査読の記録・repo の最近の commit の題を探して JSON を出す:
//   {"keys": [...], "hits": <表示した行>, "total": <全部>, "block": "<課題文の後ろに足す塊>"}。鍵が無ければ block は ""（探していない）。読むだけ。
//   Letters are read from --handoff, else $MAYNAE_HANDOFF_DIR, else ~/handoff.
//   便は --handoff、無ければ $MAYNAE_HANDOFF_DIR、無ければ ~/handoff から読む。
//   Records are read from --review, else $MAYNAE_REVIEW_DIR, else review/ under the state directory (the same place peer-guard reads).
//   記録は --review、無ければ $MAYNAE_REVIEW_DIR、無ければ状態の置き場の review/ から読む（peer-guard が読む所と同じ）。
//   **~/.claude/projects (conversation records) is never read** (agents/gatekeeper.md: the gatekeeper must not carry the requester's view).
//   **~/.claude/projects（会話の記録）は読まない**（agents/gatekeeper.md: 門番が依頼者の見立てを持ったまま審査しないため）。
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { allKeys, block, keysOf, search, taskText, type Doc } from "../src/gate-presearch.ts";
import { msg } from "../src/messages.ts";

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const home = homedir();
const handoff = opt("--handoff") ?? (process.env.MAYNAE_HANDOFF_DIR || join(home, "handoff"));
const review = opt("--review") ?? (process.env.MAYNAE_REVIEW_DIR
  || join(process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(home, ".local", "state"), "ratchet"), "review"));
const repo = opt("--repo");
const days = Number(opt("--days") ?? 14);
const since = Date.now() - days * 86400_000;
const MAX_BYTES = 1 << 20;
const short = (p: string) => (p.startsWith(home + "/") ? "~" + p.slice(home.length) : p);

/** Files under dir (recursively) with one of the suffixes, changed since `since`, under 1 MB / 置き場の下の、拡張子が合い・since より後に変わり・1 MB 未満の file */
function recent(dir: string, suffixes: string[]): { path: string; mtime: number }[] {
  const out: { path: string; mtime: number }[] = [];
  const walk = (d: string, depth: number) => {
    let names: string[];
    try { names = readdirSync(d); } catch { return; }
    for (const n of names) {
      if (n.startsWith(".")) continue;
      const p = join(d, n);
      let s;
      try { s = statSync(p); } catch { continue; }
      if (s.isDirectory()) { if (depth < 3) walk(p, depth + 1); continue; }
      if (!suffixes.some((x) => n.endsWith(x)) || s.size >= MAX_BYTES || s.mtimeMs < since) continue;
      out.push({ path: p, mtime: s.mtimeMs });
    }
  };
  walk(dir, 0);
  return out;
}

let prompt = "";
try { prompt = readFileSync(0, "utf8"); } catch { prompt = ""; }
const keys = keysOf(taskText(prompt));
const ks = allKeys(keys);
if (!ks.length) {
  process.stdout.write(JSON.stringify({ keys: [], hits: 0, total: 0, block: "", why: msg("presearch.no_keys") }) + "\n");
  process.exit(0);
}

const files = [...recent(handoff, [".md", ".txt"]), ...recent(review, [".json"])].sort((a, b) => b.mtime - a.mtime);
const docs: Doc[] = [];
for (const f of files) {
  try { docs.push({ path: short(f.path), text: readFileSync(f.path, "utf8") }); } catch { /* unreadable: skipped ／ 読めない file は飛ばす */ }
}
const nHandoff = files.filter((f) => f.path.startsWith(handoff + "/")).length;
const scope = [
  msg("presearch.scope_handoff", { n: nHandoff, dir: short(handoff), days }),
  msg("presearch.scope_review", { n: files.length - nHandoff, dir: short(review), days }),
];
if (repo) {
  let log: string | null = null;
  try {
    log = execFileSync("git", ["-C", repo, "log", `--since=${days}.days`, "--format=%h %s"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 << 20 });
  } catch { log = null; }
  //   git で引けない置き場は、探した範囲に書かない（「0 本を探した」と読める）
  if (log !== null) {
    const n = log.split("\n").filter(Boolean).length;
    //   commit の題は便・記録の後ろに置く（便・記録のほうが、依頼者が書いた答えに近い）
    docs.push({ path: `git log (${short(repo)})`, text: log });
    scope.push(msg("presearch.scope_git", { n, dir: short(repo), days }));
  }
}
const found = search(docs, ks);
process.stdout.write(JSON.stringify({ keys: ks, hits: found.hits.length, total: found.total, block: block(keys, scope, found) }) + "\n");
