// Write a review record in one command: the key, the sha, the merge base and the changed files come from git; the fields are checked
// before the file is written; then the round and the advice are printed (2026-12-09, amate's request for P4).
// 査読の記録を 1 命令で書く: 鍵・sha・merge base・変えた file は git から取る。書く前に欄を確かめ、書いた後に巡と助言を出す（2026-12-09、amate の P4 の依頼）。
//
//   node packages/core/bin/review-record.ts --by NAME --inputs TEXT (--findings FILE | --none) [--follows KEY[:FINDING|:ci]]...
//        [--session ID] [--note TEXT] [--repo DIR] [--base origin/main] [--replace]
//
// What it does not do: read the diff. The reviewer still writes the findings (a JSON list in --findings) or says there are none (--none);
// neither is the default. A record that already sits under the key is not overwritten without --replace.
// しないこと: 差分を読むこと。指摘は読み手が書く（--findings に JSON の配列）か、無いと言う（--none）。どちらも既定にしない。
// 同じ鍵の記録が既にあれば --replace なしでは上書きしない。
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contentKey } from "../src/content-key.ts";
import { msg } from "../src/messages.ts";
import { checkRecord, type Finding, type Follow, type RoundRecord } from "../src/review-rounds.ts";

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const all = (name: string): string[] => argv.flatMap((a, i) => (a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
function fail(text: string): never { process.stderr.write(text + "\n"); process.exit(1); }

const repo = opt("--repo") ?? process.cwd();
const baseRef = opt("--base") ?? "origin/main";
const by = opt("--by");
const inputs = opt("--inputs");
const findingsPath = opt("--findings");
const none = argv.includes("--none");
//   The same place review-rounds.ts and the gates read ／ review-rounds.ts と門が読むのと同じ置き場
const dir = process.env.MAYNAE_REVIEW_DIR
  || join(process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet"), "review");

if (!by || !inputs?.trim()) fail(msg("record.usage"));
if (none === (findingsPath !== undefined)) fail(msg("record.findings_or_none"));

const git = (...a: string[]): string | null => {
  try { return execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }).trim(); }
  catch { return null; }
};

let findings: Finding[] = [];
if (findingsPath !== undefined) {
  try { findings = JSON.parse(readFileSync(findingsPath, "utf8")); }
  catch (e) { fail(msg("record.findings_unreadable", { file: findingsPath, err: (e as Error).message })); }
  if (!Array.isArray(findings) || findings.length === 0) fail(msg("record.findings_empty", { file: findingsPath }));
}

const follows: Follow[] = all("--follows").map((s) => {
  const [key, rest] = s.split(":");
  return rest === "ci" ? { key, cause: "ci" } : rest ? { key, finding: rest } : { key };
});

//   A dirty tree would give a key that no commit holds: the record would then sit under a key nobody pushes
//   作業木が汚れていると、どの commit も持たない鍵になる。誰も押さない鍵の下に記録が置かれる
if (git("status", "--porcelain", "--untracked-files=no") !== "") fail(msg("record.dirty", { repo }));
const sha = git("rev-parse", "HEAD") ?? fail(msg("record.no_git", { repo }));
const base = git("merge-base", baseRef, "HEAD") ?? fail(msg("record.no_base", { base: baseRef }));
const key = contentKey(repo) ?? fail(msg("content_key.unavailable", { root: repo }));
const files = (git("diff", "--name-only", `${base}...HEAD`) ?? "").split("\n").filter(Boolean);

const rec: RoundRecord & Record<string, unknown> = {
  sha, key, base,
  ...(follows.length ? { follows } : {}),
  scope: { files, inputs },
  findings,
  by, at: new Date().toISOString(),
  ...(opt("--session") ? { session: opt("--session") } : {}),
  partial: false,
  ...(opt("--note") ? { note: opt("--note") } : {}),
};

const known = (k: string): RoundRecord | null => {
  try { return JSON.parse(readFileSync(join(dir, `${k}.json`), "utf8")) as RoundRecord; } catch { return null; }
};
const problems = checkRecord(rec, (file) => git("show", `${sha}:${file}`), known);
if (problems.length) fail([msg("rounds.problems", { n: problems.length }), ...problems.map((p) => "  " + msg(p.key, p.vals))].join("\n"));

const path = join(dir, `${key}.json`);
if (existsSync(path) && !argv.includes("--replace")) fail(msg("record.exists", { path }));
mkdirSync(dir, { recursive: true });
writeFileSync(path + ".tmp", JSON.stringify(rec, null, 2) + "\n");
renameSync(path + ".tmp", path);
process.stdout.write(msg("record.written", { path, sha: sha.slice(0, 8), n: files.length, f: findings.length }) + "\n");

//   The round and the advice, from the same tool the gates trust ／ 巡と助言は、門が頼るのと同じ道具から
const rounds = join(dirname(fileURLToPath(import.meta.url)), "review-rounds.ts");
const r = spawnSync(process.execPath, [rounds, "--repo", repo, "--base", baseRef, "--key", key], { encoding: "utf8", env: { ...process.env, MAYNAE_REVIEW_DIR: dir } });
process.stdout.write(r.stdout ?? "");
process.stderr.write(r.stderr ?? "");
process.exit(r.status ?? 1);
