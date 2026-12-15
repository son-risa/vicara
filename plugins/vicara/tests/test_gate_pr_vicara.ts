// pr-guard's checks (the gate that looks for the review record of the tree before a PR lands). Most were moved from the contract test
// (P4: the contract test into TypeScript, 2026-11-11): "do not open a PR before the review ends" with its sections (the anchors, the escape
// outside quotes, `cd X &&` and `-R`, the flag equal to cwd's origin, the flag reading, the gates in front, the pass-throughs ① to ⑦, the
// spaces, the separators inside quotes, the landing gate, the record's recipe, the fingerprint, the same session, the scope as a field,
// other repositories) and "do not land with findings left to fix first" (D-32).
// Left in the contract test: the waits of the round-counting tool against the seconds dispatch gives each gate (it reads dispatch, peer-guard
// and this gate), the promotion checks, and the checks on every gate (wiring, the text table, the crash form).
// The gate does not export main, so every check starts it as a child (node <gate>, the payload on stdin), as Claude Code does. Every call
// also checks that the gate exited 0 and wrote no crash row: a crash closes with "deny", which must not be read as the gate's decision.
// Names that already hold "pr-guard" are kept; the others get "pr-guard: " in front. The contract test runs this file and counts it as
// "TS の試験 test_gate_pr.ts: …".
// pr-guard（PR が着地する前に、木の査読の記録を確かめる門）の検査。大半は契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）:
// 「レビューが終わる前に PR を立てさせない」とその節（錨・引用の外の逃げ道・`cd X &&` と `-R`・cwd の origin と同じ短旗・短旗の読み方・手前の門・
// 素通り①〜⑦・空白・引用の中の区切り・着地の門・記録の処方・中身の指紋・同じセッション・範囲の欄・他所のリポジトリ）と、
// 「直してからの指摘が残る記録で着地させない」（D-32）。
// 契約試験に残したもの: 巡を数える道具の待ちと dispatch が門ごとに切る秒の比べ（dispatch・peer-guard・この門を読む）・昇格の検査・全部の門をまたぐ検査
// （配線・文の表・落ちたときの形）。
// 門は main を書き出していないので、検査は全部、子の process で起こす（node <門>、入力は標準入力。Claude Code と同じ）。呼ぶたびに、終了値が 0 で
// 台帳に crash の行が増えていないことも見る（落ちたときも deny で閉じるので、それを門の判定と読まない）。
// 名前にもとから「pr-guard」があるものは元のまま、ほかは頭に「pr-guard: 」を足した。契約試験はこの file を走らせ、「TS の試験 test_gate_pr.ts: …」として数える
//   Nothing is written into this repository. The repositories, the review folders, the ledgers, HOME and a stand-in `gh` (it fails, so the
//   real one is never asked over the network) are made in a temporary folder
//   このリポジトリには何も書かない。repo・記録の置き場・台帳・HOME・代わりの `gh`（失敗を返す。本物に網越しで聞かない）は一時の folder に作る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync,
  writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PH } from "./run_contract.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "vendor", "maynae", "hooks", "pr-guard.mts");
//   The repository's root (the round-counting tool lives there) / リポジトリの根（巡を数える道具が在る）
const REPO = resolve(PLUGIN, "..", "..");
const wk = realpathSync(mkdtempSync(join(tmpdir(), "pg-wk-")));
after(() => rmSync(wk, { recursive: true, force: true }));

//   The caller's state is not read: HOME, the state folders, the review folder, the ledger, the project folder and the observe flag /
//   呼び手の状態は読まない（HOME・状態の置き場・記録の置き場・台帳・project の folder・観測の旗）
const BIN0 = join(wk, "bin0");
mkdirSync(BIN0);
writeFileSync(join(BIN0, "gh"), "#!/bin/sh\nexit 1\n");
chmodSync(join(BIN0, "gh"), 0o755);
mkdirSync(join(wk, "home"));
process.env.HOME = join(wk, "home");
process.env.XDG_STATE_HOME = join(wk, "xdg");
process.env.MAYNAE_STATE_DIR = join(wk, "state");
process.env.MAYNAE_LANG = "ja";
process.env.MAYNAE_CONFIG_NAMES = "ratchet.json";
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_CONFIG_GLOBAL = "/dev/null";
process.env.PATH = BIN0 + ":" + (process.env.PATH ?? "");
//   MAYNAE_REVIEW_REQUIRED too (2026-12-02): the tests below judge vicara's default (required); the tests at the end judge the switch /
//   MAYNAE_REVIEW_REQUIRED も消す（2026-12-02）: 下の試験は vicara の既定（求める）で見る。切り替えそのものは末尾の試験が見る
for (const k of ["MAYNAE_OBSERVE", "MAYNAE_REVIEW_DIR", "MAYNAE_GUARD_LOG", "CLAUDE_PROJECT_DIR", "READ_PRIOR", "MAYNAE_REVIEW_REQUIRED"]) delete process.env[k];
//   vicara stops a landing without a record by default, as data/env-defaults.json gives it; a repo's own "required": false still wins /
//   vicara は既定で記録の無い着地を止める（data/env-defaults.json と同じ）。repo の設定 file の "required": false はこれより先に効く
process.env.MAYNAE_REVIEW_DEFAULT = "1";

const git = (cwd: string, ...a: string[]): string => {
  const r = spawnSync("git", a, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const commit = (cwd: string, ...a: string[]): string => git(cwd, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", ...a);
const tmp = (prefix: string): string => mkdtempSync(join(wk, prefix));

/** One repo, one record under the HEAD's sha, one `gh pr create`: [stdout, the ledger's decisions] /
 *  木を 1 つ作り、HEAD の sha の鍵で記録を置き、`gh pr create` を流す: [標準出力, 台帳の決め] */
function runWith(name: string, rec: unknown): [string, string[]] {
  const repo = join(wk, name);
  mkdirSync(repo);
  git(repo, "init", "-q");
  writeFileSync(join(repo, "a.txt"), "a\n");
  git(repo, "add", "a.txt");
  git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "a");
  const sha = git(repo, "rev-parse", "HEAD");
  const rdir = join(wk, name + "-review");
  mkdirSync(rdir);
  writeFileSync(join(rdir, sha + ".json"), JSON.stringify(rec));
  const log = join(wk, name + "-g.jsonl");
  const payload = { hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-S", cwd: repo,
    tool_input: { command: "gh pr create --title x --body y" } };
  const env = { ...process.env, MAYNAE_REVIEW_DIR: rdir, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(wk, name + "-state"),
    CLAUDE_PROJECT_DIR: repo, PATH: process.env.PATH ?? "" };
  delete (env as Record<string, string | undefined>).CLAUDE_PLUGIN_ROOT;
  const r = spawnSync(process.execPath, [GATE], { cwd: repo, input: JSON.stringify(payload), encoding: "utf8", env });
  const rows = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)) : [];
  return [r.stdout, rows.map((x) => `${x.decision}_${x.rule}`)];
}

type Row = Record<string, unknown>;
type Out = { stdout: string; rows: Row[] };
const readRows = (p: string): Row[] =>
  existsSync(p) ? readFileSync(p, "utf8").split("\n").filter((x) => x.trim()).map((x) => JSON.parse(x) as Row) : [];
/** The ledger's old name, as evals/ledger_names.py restores it: decision and rule (both, so a row with another decision is another name) /
 *  台帳の旧名と同じ区別（decision と rule の両方。decision が違えば別の名） */
const dn = (x: Row): string => `${x.decision}/${x.rule}`;

/** Start the gate with one payload; what it printed and the rows it added. **A crash is not a decision**: exit 0 and no crash row /
 *  門を 1 回起こす。刷った文と、足した台帳の行。**落ちたのは判定ではない**: 終了値 0 で crash の行が無いこと */
function hook(payload: Row, env: Record<string, string | undefined>): Out {
  const log = env.MAYNAE_GUARD_LOG as string;
  const before = readRows(log).length;
  const r = spawnSync(process.execPath, [GATE], { input: JSON.stringify(payload), encoding: "utf8", env });
  const all = readRows(log);
  const rows = all.slice(Math.min(before, all.length));
  const crashed = rows.filter((x) => x.decision === "crash");
  assert.ok(r.status === 0 && !crashed.length, `the gate crashed / 門が落ちた: rc=${r.status} ${JSON.stringify(crashed).slice(0, 300)} ${r.stderr.slice(-300)}`);
  return { stdout: r.stdout, rows };
}
const reasonOf = (out: string): string => {
  try {
    const j = JSON.parse(out) as Row;
    return String(((j.hookSpecificOutput ?? j) as Row).permissionDecisionReason ?? "");
  } catch { return ""; }
};
/** The fingerprint of a tree, counted here and not by the gate: each tracked name and the sha256 of its contents (`?` if unreadable) /
 *  木の中身の指紋（門の関数を使わず、ここで数える）: 追跡下の名前と中身の sha256（読めなければ `?`） */
function treeKey(repo: string): string {
  const out = spawnSync("git", ["ls-files", "-z"], { cwd: repo }).stdout as Buffer;
  const h = createHash("sha256");
  for (const n of out.toString("utf8").split("\0")) {
    if (!n) continue;
    h.update(Buffer.from(n, "utf8"));
    try { h.update(createHash("sha256").update(readFileSync(join(repo, n))).digest()); } catch { h.update("?"); }
  }
  return h.digest("hex");
}
const putRec = (dir: string, name: string, rec: unknown): void => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name + ".json"), typeof rec === "string" ? rec : JSON.stringify(rec));
};
const clearDir = (dir: string): void => { for (const f of readdirSync(dir)) unlinkSync(join(dir, f)); };

//   **Spell the command by parts**: written whole in this file, the command that edits this file would be stopped (the contract test's
//   fifth stop) / **綴りは組み立てる。** この file に直に書くと、この file を編集する命令が止まる（契約試験の 5 回目）
const G = "gh" + " pr " + "cre" + "ate";

//   The main tree (the contract test used this repository; here a made one with an origin of its own), its review folder and ledger /
//   主の木（契約試験はこのリポジトリを使った。ここでは origin つきの作った木）と、記録の置き場・台帳
const PGD = tmp("pgd-");
const LG = join(PGD, "g.jsonl");
const RV = join(PGD, "review");
const MAIN = join(PGD, "main");
mkdirSync(MAIN);
git(MAIN, "init", "-q", "-b", "main");
writeFileSync(join(MAIN, "a.txt"), "A\n");
writeFileSync(join(MAIN, "b.txt"), "B\n");
git(MAIN, "add", "-A");
commit(MAIN, "-m", "main");
git(MAIN, "remote", "add", "origin", "https://github.com/main-owner/main-repo.git");
const SHA = git(MAIN, "rev-parse", "HEAD");
const CK = treeKey(MAIN);
//   Not a git tree / git ツリーでない置き場
const NOTREPO = tmp("pgn-");
const ENV_PG: Record<string, string | undefined> = { ...process.env, MAYNAE_GUARD_LOG: LG, MAYNAE_REVIEW_DIR: RV, CLAUDE_PLUGIN_ROOT: PLUGIN };
const pg = (cmd: string, cwd = MAIN, extra: Row = {}): Out =>
  hook({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd, tool_input: { command: cmd }, ...extra }, ENV_PG);
const ledger = (): Row[] => readRows(LG);
const lastRow = (o: Out): string => (o.rows.length ? dn(o.rows[o.rows.length - 1]) : "");

// ---- **`cd X &&` and `-R`** (2026-08-30, independent review) / **`cd X &&` と `-R` を見る**（独立レビューの実測）----
//   The sha judged and the contents of the PR were different things / 判定に使った sha と、PR に入る中身が別物になっていた
const OTHER = tmp("pgo-");
git(OTHER, "init", "-q");
commit(OTHER, "--allow-empty", "-m", "x");
const OSHA = git(OTHER, "rev-parse", "HEAD");
// ---- **A flag equal to cwd's `origin` passes** (2026-09-03, qm) / **短旗が cwd の `origin` と同じなら通す**（qm の実測）----
//   qm is a private fork whose CLAUDE.md requires the flag (without it `gh repo view` returns upstream). **Another message than OTHER's**:
//   made in the same second with the same message, author and empty tree, the sha would be the same /
//   qm は private fork で、CLAUDE.md が短旗を必ず渡せと定めている。**文を変える** —— 直前の木と同じ文・著者・空の木で同じ秒に作ると sha が一致する
const PGO = tmp("pgorg-");
git(PGO, "init", "-q");
commit(PGO, "--allow-empty", "-m", "origin-probe");
git(PGO, "remote", "add", "origin", "https://github.com/test-owner/test-repo.git");
const GSHA = git(PGO, "rev-parse", "HEAD");
//   **ready and merge from outside a tree, and every cd before the landing** (2026-12-10: `cd <scratch> && git clone … aa59 && cd aa59 &&
//   gh pr checkout 59 || … ; gh pr ready 59 -R other` landed without a record as no_repo: -R was read only on create, and only the first cd) /
//   木の外からの ready・merge と、着地より前の cd を全部読む（12-10 に記録なしの ready が no_repo で通った）
const RDY = "gh" + " pr " + "ready", MRG = "gh" + " pr " + "merge";
// ---- **A space is no proxy for "is it prose"** (2026-09-03, independent review). **The PR bodies here are Japanese**, which has no spaces:
//      `--body "-Rを…"` was read as a flag (I-19). Read only when it has a repository's shape /
//      **空白は「散文かどうか」の代理指標にならない**。**この家の PR 本文は日本語**。リポジトリの形をしているときだけ読む ----
const JB = "-R" + "を渡すと上流に立つ";
//   **`--draft=<value>` is read as gh reads it** (2026-09-05, codereview): `--draft=false` is not a draft and passed without a record.
//   **Measured with an empty review folder** (RV holds this tree's records by now) /
//   **`--draft=<値>` は gh と同じ綴りで解く。** **記録の無い置き場で見る**（ここまでで RV にこの木の記録を置いたので）
const RV_NR = tmp("pgnr-");
const pgNr = (cmd: string): Out =>
  hook({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd: MAIN, tool_input: { command: cmd } }, { ...ENV_PG, MAYNAE_REVIEW_DIR: RV_NR });
// ---- **Only separators outside quotes count** (2026-09-03, qm): the stopping side read the `|` of a regex inside quotes as a pipe.
//      **Measured on a tree with no record** (a record would let `reviewed` pass and the check would assert nothing, I-13) /
//      **区切りは、引用の外のものだけ数える**（qm の実測）。**記録の無いツリーで測る**（記録が在ると reviewed で通り、何も主張しない）----
const PGQ = tmp("pgq-");
git(PGQ, "init", "-q");
commit(PGQ, "--allow-empty", "-m", "quote-probe");
const QSHA = git(PGQ, "rev-parse", "HEAD");
// ---- **The record's recipe does not overwrite the earlier record** (2026-09-04, qm's idea 3). One file per key: two readers of one head
//      and the later wins (qm's note was lost at 07:47). **The recipe itself is run**: ① it places ② again it stops and the first is intact
//      ③ with `READ_PRIOR=1` it adds to `notes` / **記録の処方は、先の記録を上書きしない**（qm の案3）。**処方そのものを走らせて測る** ----
let rc = "false";
const rcRun = (extra: Record<string, string> = {}) => spawnSync("/bin/sh", ["-c", rc], { encoding: "utf8", env: { ...process.env, ...extra } });
const RC_P = join(RV, QSHA + ".json");
let rcFirst = "";
let rc2: ReturnType<typeof rcRun> | null = null;
//   **The second reader is in the ledger too** (2026-09-04, independent review (c)(d)) / **2人目も台帳に出る**
const lastReviewed = (): Row => [...ledger()].reverse().find((r) => r.hook === "pr-guard" && r.rule === "reviewed") ?? {};
// ---- **Count "a record written in the same context"** (2026-08-30). Two independent routes: "the recipe in the stopping text is the way
//      around". **Not stopped; counted** / **「同じ文脈で書いた記録」を数える**。**止めない。数える** ----
function withSession(sess: string, recSess: string | null, extra: Row = {}): Out {
  clearDir(RV);
  const row: Row = { sha: SHA, by: "試験", at: "x", ...extra };
  if (recSess !== null) row.session = recSess;
  putRec(RV, SHA, row);
  return pg(`${G} --title x`, MAIN, { session_id: sess });
}
function sessKind(sess: string, recSess: string | null): unknown {
  writeFileSync(LG, "");
  withSession(sess, recSess);
  const rr = ledger().filter((x) => dn(x) === "pass/reviewed");
  return rr.length ? rr[rr.length - 1].x_same_session : null;
}
//   **Passed, but shown on the spot** (2026-08-30, after qm's point) / **通すが、その場で見せる。**（qm の指摘を受けて）
let oSame = "";
// ---- **The scope as a field** (2026-09-04): #267's `by` said "partial …" in 73 characters, the ledger cut it at 40, and the scope survived
//      only because it came first. → a boolean field `x_partial`. **The decision does not change** /
//      **範囲を、欄で持つ**。#267 の範囲は語順の偶然で残った。→ 真偽の欄 `x_partial`。**判定は変えない** ----
function partialRow(recPartial: boolean | null, notePartials: boolean[] | null = null): Row | null {
  writeFileSync(LG, "");
  const extra: Row = {};
  if (recPartial !== null) extra.partial = recPartial;
  if (notePartials !== null) extra.notes = notePartials.map((p, i) => ({ by: "n" + i, partial: p }));
  withSession("T-S9", "T-S9", extra);
  const rr = ledger().filter((x) => dn(x) === "pass/reviewed");
  return rr.length ? rr[rr.length - 1] : null;
}
// ---- **Stopped in other repositories too, on purpose** (medium 5): the two neighbours narrow by `ci_local.py`, qm has none /
//      **他所のリポジトリでも止める。これは意図である**（中5）。隣2本は `ci_local.py` で絞るが、qm に `ci_local.py` は無い ----
const FOREIGN = tmp("pgf-");
git(FOREIGN, "init", "-q");
commit(FOREIGN, "--allow-empty", "-m", "foreign-probe");
test("pr-guard: 対照のリポジトリは `ci_local.py` を持たない（**隣2本なら管轄外**）", () => {
  assert.ok(!existsSync(join(FOREIGN, "ops", "skill-ops", "scripts", "ci_local.py")));
});
test("pr-guard: **`ci_local.py` を持たないリポジトリでも止める**（qm を覆うため）", () => {
  assert.ok(pg(`${G} --title x`, FOREIGN).stdout.includes("deny"), "隣2本と線が違う。**絞ると qm が外れる**");
});
// ---- pr-guard **do not land with findings left to fix first** (2026-10-11, D-32 branch 3). With a new-form record (findings) and a
//      kind: repair left, stop. Only the record's JSON decides; the tool (core) is called to copy rounds and advice to the ledger (its failure
//      does not stop the landing) / pr-guard **直してからの指摘が残る記録で着地させない**（D-32 の枝 3）。止めるかは記録の JSON だけで決め、
//      道具（芯）は台帳に巡・助言を写すためだけに呼ぶ ----
const L3 = tmp("l3-");
const L3W = join(L3, "w");
mkdirSync(L3W);
git(L3W, "init", "-q", "-b", "main");
writeFileSync(join(L3W, "a.py"), "old = 1\n");
git(L3W, "add", "-A");
commit(L3W, "-m", "base");
const L3SHA = git(L3W, "rev-parse", "HEAD");
const L3D = join(L3, "review");
mkdirSync(L3D);
const L3LOG = join(L3, "g.jsonl");
const L3E: Record<string, string | undefined> = { ...process.env, XDG_STATE_HOME: L3, MAYNAE_STATE_DIR: join(L3, "ratchet"),
  MAYNAE_GUARD_LOG: L3LOG, MAYNAE_REVIEW_DIR: L3D, CLAUDE_PLUGIN_ROOT: PLUGIN, CLAUDE_PROJECT_DIR: REPO, MAYNAE_LANG: "en" };
const l3rec = (kinds: string[]): void => putRec(L3D, L3SHA, { sha: L3SHA, key: L3SHA, by: "試験", at: "x", partial: false, base: L3SHA,
  scope: { files: ["a.py"], inputs: "commit を書く人" },
  findings: kinds.map((k, i) => ({ id: "f" + i, file: "a.py", find: "old = 1", kind: k, evidence: "見せた" })) });
const l3 = (cmd: string, env = L3E): string =>
  hook({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd: L3W, tool_input: { command: cmd } }, env).stdout;
const l3rows = (): Row[] => readRows(L3LOG);
//   A record without repairs passes, and the reviewed row gets the round, the advice and the count per kind. A failing tool does not stop
//   and leaves its mark / repair の無い記録は通し、reviewed の行に巡・助言・種類ごとの数を写す。道具が落ちても止めず、落ちた印を残す
let l3ok = "";
let l3broken = "";
// ---- **Whether a landing without a record stops** (2026-12-02, maynae's code; vicara's REVIEW_DEFAULT is true) /
//      **記録の無い着地を止めるか**（2026-12-02、maynae のコード。vicara の REVIEW_DEFAULT は true） ----
//   vicara stops in any repository unless told otherwise (no settings file, no "review"): the same as since 2026-08-30. The settings
//   file's "review": {"required": false} or the knob MAYNAE_REVIEW_REQUIRED "0" tells instead of stopping; the knob "1" wins over the file /
//   vicara は、指定が無ければ（設定 file が無い・"review" が無い）どの repo でも止める。2026-08-30 からと同じ。設定 file の
//   "review": {"required": false} か摘み MAYNAE_REVIEW_REQUIRED の "0" なら止めずに知らせる。摘みの "1" は file より先に効く
function unreviewedWith(name: string, cfg: string | null, knob: string | undefined, file = "ratchet.json"): [string, string[]] {
  const repo = join(wk, name);
  mkdirSync(repo);
  git(repo, "init", "-q");
  writeFileSync(join(repo, "a.txt"), "a\n");
  if (cfg !== null) writeFileSync(join(repo, file), cfg);
  git(repo, "add", "-A");
  commit(repo, "-m", "a");
  const rdir = join(wk, name + "-review");
  mkdirSync(rdir);
  const log = join(wk, name + "-g.jsonl");
  const payload = { hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-S", cwd: repo,
    tool_input: { command: "gh pr create --title x --body y" } };
  const env: Record<string, string | undefined> = { ...process.env, MAYNAE_REVIEW_DIR: rdir, MAYNAE_GUARD_LOG: log,
    MAYNAE_STATE_DIR: join(wk, name + "-state"), CLAUDE_PROJECT_DIR: repo, MAYNAE_REVIEW_REQUIRED: knob };
  if (knob === undefined) delete env.MAYNAE_REVIEW_REQUIRED;
  delete env.CLAUDE_PLUGIN_ROOT;
  const r = spawnSync(process.execPath, [GATE], { cwd: repo, input: JSON.stringify(payload), encoding: "utf8", env });
  const rows = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)) : [];
  return [r.stdout, rows.map((x) => `${x.decision}_${x.rule}`)];
}
test("pr-guard: **vicara は、指定が無い repo でも記録の無い着地を止める**（設定 file が無い・\"review\" が無い。既定は true）", () => {
  for (const [i, cfg] of [null, "{}", JSON.stringify({ ci: {} })].entries()) {
    const [out, rows] = unreviewedWith(`dreq${i}`, cfg, undefined);
    assert.ok(out.includes('"deny"') && rows.includes("deny_unreviewed") && !rows.includes("note_unreviewed_not_required"),
      `cfg=${cfg} ／ ${out.slice(0, 160)} ／ ${rows}`);
  }
});
test("pr-guard: **\"review\": {\"required\": false} か摘みの \"0\" なら、止めずに知らせる**（摘みの \"1\" は file より先。maynae.json も読む）", () => {
  const cfg = JSON.stringify({ review: { required: false } });
  for (const file of ["ratchet.json", "maynae.json"]) {
    const [out, rows] = unreviewedWith(`nreq-${file}`, cfg, undefined, file);
    assert.ok(!out.includes('"deny"') && rows.includes("note_unreviewed_not_required") && !rows.includes("deny_unreviewed")
      && out.includes("止めていません"), `${file} ／ ${out.slice(0, 160)} ／ ${rows}`);
  }
  const [out0, rows0] = unreviewedWith("nreq-knob0", null, "0");
  assert.ok(!out0.includes('"deny"') && rows0.includes("note_unreviewed_not_required"), `${out0.slice(0, 160)} ／ ${rows0}`);
  const [out1, rows1] = unreviewedWith("nreq-knob1", cfg, "1");
  assert.ok(out1.includes('"deny"') && rows1.includes("deny_unreviewed"), `${out1.slice(0, 160)} ／ ${rows1}`);
});

//   vicara: the setting the entry gives every gate (data/env-defaults.json) finds the repo's real counter from the vendored copy, one folder
//   deeper than in maynae / vicara: 入口が門に渡す設定で、1 段深い取り込みの写しからも本物の道具が見つかる（rust-idp の会話の core_missing 131 回）
test("pr-guard（取り込み）: **入口の既定の設定で、道具の無い repo からも巡を数える道具が見つかる**", async () => {
  const { roundsCore } = await import(GATE) as { roundsCore: (env?: NodeJS.ProcessEnv) => string | null };
  const defaults = JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf8")) as Record<string, string>;
  const got = roundsCore({ CLAUDE_PROJECT_DIR: wk, MAYNAE_ROUNDS_CORE: defaults.MAYNAE_ROUNDS_CORE });
  assert.equal(got, resolve(PLUGIN, "..", "..", "packages", "core", "bin", "review-rounds.ts"));
});
