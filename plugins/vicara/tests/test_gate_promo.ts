// promo-guard's checks: a landing that promotes a candidate needs a judge's review record. Moved out of test_docs_and_points.ts on
// 2026-12-05, when pr-guard began to run from maynae's file taken in and this check became a vicara gate of its own. The gate is started
// as Claude Code does (the payload on stdin). Nothing real is written: every repository is made here and "origin" is a ref made with update-ref.
// promo-guard の検査: 候補を昇格させる着地には、判定者の査読の記録が要る。2026-12-05 に test_docs_and_points.ts から移した（pr-guard が
// 取り込んだ maynae の file から動くようになり、この検査は vicara の門として独り立ちした）。門は Claude Code と同じく起こす（標準入力に中身）。
// 本物には何も書かない。repo はここで作り、origin は update-ref で作った参照にする
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");

const wk = mkdtempSync(join(tmpdir(), "pm-wk-"));
const made: string[] = [wk];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete process.env[k];
process.env.HOME = join(wk, "home");
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
mkdirSync(process.env.HOME, { recursive: true });
void homedir;

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];
const read = (p: string): string => readFileSync(p, "utf-8");

const RULES = JSON.parse(read(join(PLUGIN, "evals", "rules.json")))["_綴り"] as { 地点: Record<string, Row>; 横断: Record<string, Row> };
const pointOf = (hook: string, rule: string): Row | undefined => RULES["地点"][`${hook}/${rule}`] ?? RULES["横断"][rule];
/** The old name of a row (ledger_names.旧名, the contract test's _dn) / 行の旧名（契約試験の _dn） */
function oldName(row: unknown): unknown {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const r = row as Row;
  if (r.rule === undefined || r.rule === null) return r.decision;
  const e = pointOf(String(r.hook || ""), String(r.rule));
  if (!e) return r.decision;
  if (r.decision !== undefined && r.decision !== null && r.decision !== e.decision) return r.decision;
  return e["旧名"];
}
const crashRows = (rows: Row[]): Row[] => rows.filter((r) => r.rule === "hook_crashed" || oldName(r) === "hook_crashed");

/** The env of one run: a fresh state folder, gate folder, ledger and HOME under st / 1 回分の env */
function isolated(st: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  mkdirSync(join(st, "home"), { recursive: true });
  return { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    MAYNAE_GUARD_LOG: join(st, "g.jsonl"), CLAUDE_PLUGIN_ROOT: PLUGIN, HOME: join(st, "home"), ...extra };
}
type Run = { stdout: string; stderr: string; status: number | null };
/** Start the gate as Claude Code does: the payload on stdin / 門を Claude Code と同じく起こす */
function hook(script: string, payload: unknown, env: NodeJS.ProcessEnv): Run {
  const r = spawnSync("node", [script], { input: JSON.stringify(payload), encoding: "utf-8", env, timeout: 90_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
const git = (cwd: string, args: string[], env?: NodeJS.ProcessEnv) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8", env: env ?? process.env });

// ---- **昇格の門**（2026-09-05）
//   Inserting a candidate may pass with partial:true, but a promotion is a substance judgement: a landing needs one record that counts as a
//   judge (partial:false). A temporary repo with origin/main, one row of candidates.json turned promoted, and the gate called for real /
//   候補の挿入は partial:true で通してよいが、昇格は substance の判定なので、着地に判定者として数える記録（partial:false）が 1 つ要る。
//   一時の repo に origin/main を持たせ、candidates.json の 1 行を promoted にして門を当てる
const PROMO_PG = join(HOOKS, "promo-guard.mts");
const promoSrc = read(PROMO_PG);
function pgPromo(records: (boolean | null)[], promote = true, withOrigin = true, candRel = "plugins/vicara/data/candidates.json",
  originRel: string | null = null, viaCd = false): { out: string; rows: unknown[]; status: number | null; crashed: number } {
  const d = tmp("ratchet-pgpromo-");
  let c = join(d, dirname(originRel ?? candRel));
  mkdirSync(c, { recursive: true });
  const base: Row = { _why: ["試験"], "N-1": { kind: "family", name: "x", count: 2, state: "candidate", date: "x" } };
  writeFileSync(join(c, "candidates.json"), JSON.stringify(base));
  //   The gate reads the candidate file's path from the settings file (2026-12-02, maynae's code): vicara's ratchet.json names it /
  //   門は候補の file の道を設定 file から読む（2026-12-02、maynae のコード）。vicara の ratchet.json と同じ道を名指す
  writeFileSync(join(d, "ratchet.json"), JSON.stringify({ review: { candidates: "plugins/vicara/data/candidates.json" } }));
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
  spawnSync("git", ["init", "-q", d]);
  git(d, ["add", "-A"]); git(d, ["commit", "-q", "-m", "base"], env);
  if (withOrigin) git(d, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  if (originRel && originRel !== candRel) {   // the moment of landing: main has the new path, the work tree the old (moved without commit)
    const c2 = join(d, dirname(candRel)); mkdirSync(c2, { recursive: true });
    renameSync(join(c, "candidates.json"), join(c2, "candidates.json")); c = c2;
  }
  if (promote) {
    (base["N-1"] as Row).state = "promoted";
    writeFileSync(join(c, "candidates.json"), JSON.stringify(base));
  }
  const rvp = tmp("ratchet-pgpromo-rv-");
  const st = tmp("ratchet-pgpromo-st-");
  const lgp = join(rvp, "g.jsonl");
  const sp = (git(d, ["rev-parse", "HEAD"]).stdout ?? "").trim();
  //   null writes no "partial" key at all (a record without the field) / null は partial の鍵そのものを書かない（欄の無い記録の見本）
  const withPartial = (o: Row, p: boolean | null): Row => (p === null ? o : { ...o, partial: p });
  const rec: Row = withPartial({ sha: sp, by: "試験", at: "x" }, records[0]);
  if (records.length > 1) rec.notes = records.slice(1).map((x) => withPartial({ by: "試験", at: "x" }, x));
  writeFileSync(join(rvp, sp + ".json"), JSON.stringify(rec));
  const r = hook(PROMO_PG, { hook_event_name: "PreToolUse", tool_name: "Bash", cwd: viaCd ? st : d,
    tool_input: { command: viaCd ? `cd ${d} && gh pr merge 1` : "gh pr merge 1" } },
    //   MAYNAE_CONFIG_NAMES as data/env-defaults.json gives it (repoConfig is maynae's since 2026-12-04) / data/env-defaults.json と同じ
    isolated(st, { MAYNAE_REVIEW_DIR: rvp, MAYNAE_GUARD_LOG: lgp, MAYNAE_CONFIG_NAMES: "ratchet.json" }));
  const rows = rowsOf(lgp);
  return { out: r.stdout, rows: rows.map(oldName), status: r.status, crashed: crashRows(rows).length };
}
//   Strengthened (every case): the gate exited 0 and left no crash row (a crash denies too, and a crash row is not a decision) /
//   強めた（どの回も）: 門が終了値 0 で、落ちた行を残していないこと（落ちても deny を出す）
const promoOk = (p: ReturnType<typeof pgPromo>): boolean => p.status === 0 && p.crashed === 0;
test("promo-guard: **昇格を含む着地に、判定者の記録が無ければ止める**（記録が partial:true だけ。台帳に `deny_pr_promotion_unreviewed`）", () => {
  const p = pgPromo([true]);
  assert.ok(promoOk(p) && p.out.includes("deny") && p.rows.includes("deny_pr_promotion_unreviewed"), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
});
test("promo-guard: 命令の頭の cd で移った先の repo を見て、昇格を含む着地を止める（門が起きた folder は repo の外）", () => {
  const p = pgPromo([true], true, true, undefined, null, true);
  assert.ok(promoOk(p) && p.out.includes("deny") && p.rows.includes("deny_pr_promotion_unreviewed"), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
});
test("promo-guard: **2人目が partial:false なら通る**（`notes` の判定者も数える。台帳に `pr_promotion_reviewed`）", () => {
  const p = pgPromo([true, false]);
  assert.ok(promoOk(p) && !p.out.includes("deny") && p.rows.includes("pr_promotion_reviewed"), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
});
test("promo-guard: **1人目が partial:false なら通る**", () => {
  const p = pgPromo([false]);
  assert.ok(promoOk(p) && !p.out.includes("deny") && p.rows.includes("pr_promotion_reviewed"), JSON.stringify(p.rows));
});
test("promo-guard: **昇格を含まない着地は、partial:true の記録だけでも通る**（候補の挿入レビューの形。偽陽性を出さない）", () => {
  const p = pgPromo([true], false);
  assert.ok(promoOk(p) && !p.out.includes("deny") && !p.rows.includes("pr_promotion_reviewed") && !p.rows.includes("deny_pr_promotion_unreviewed"), JSON.stringify(p.rows));
});
test("promo-guard: **origin/main が読めなければ止めず、`pr_promotion_unjudged` で数える**（判定できないことを黙らない）", () => {
  const p = pgPromo([true], true, false);
  assert.ok(promoOk(p) && !p.out.includes("deny") && p.rows.includes("pr_promotion_unjudged"), JSON.stringify(p.rows));
});
test("promo-guard: **昇格の門が本文に在る**（`promotedIds`／`promotion_unreviewed`）", () => {
  assert.ok(promoSrc.includes("promotedIds") && promoSrc.includes("promotion_unreviewed") && promoSrc.includes("x.partial === false"));
});
//   A record without the field is not a judge (38 of 80 records had no field) / 欄の無い記録は判定者に数えない（置き場 80 本中 38 本が欄を持たなかった）
test("promo-guard: **`partial` の欄が無い記録は、昇格の判定者に数えない**（欄を書き忘れた記録で昇格が着地しない）", () => {
  const p = pgPromo([null]);
  assert.ok(promoOk(p) && p.out.includes("deny") && p.rows.includes("deny_pr_promotion_unreviewed"), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
});
//   The fifth migration step dropped the old path: a tree with only the old path is someone else's tree /
//   移行の 5 本目で旧い道を落とした。旧い道だけの木は「よその木」で、門は口を出さない
test("promo-guard: **旧い道（ops/skill-ops/data）だけの木には口を出さない**（移行が終わったので候補の道は 1 つ）", () => {
  const p = pgPromo([true], true, true, "ops/skill-ops/data/candidates.json");
  assert.ok(promoOk(p) && !p.out.includes("deny") && !p.rows.includes("deny_pr_promotion_unreviewed"), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
});

test("promo-guard: **候補の道は 1 つ**（移行の間の旧い道は 5 本目で落とした）", () => {
  assert.ok(!promoSrc.includes("CAND_REL_OLD"));
});

// ---- **The ways through without judging** (2026-12-05): each leaves its own skip row and stops nothing /
//      **判定せずに通す道**（2026-12-05）: どれも自分の名前の skip の行を残し、止めない ----
//   ghHead puts a fake gh first on PATH that prints that PR head (no network) / ghHead は PR の HEAD を印字する偽の gh を PATH の先に置く
function promoSkip(cmd: string, opts: { repo?: boolean; ghHead?: string } = {}): { out: string; rows: unknown[]; ok: boolean } {
  const d = tmp("ratchet-promoskip-");
  if (opts.repo !== false) {
    git(d, ["init", "-q"]);
    writeFileSync(join(d, "a.txt"), "a\n");
    git(d, ["add", "-A"]);
    git(d, ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "a"]);
  }
  const st = tmp("ratchet-promoskip-st-");
  const rv = tmp("ratchet-promoskip-rv-");
  const lg = join(rv, "g.jsonl");
  const extra: Record<string, string> = { MAYNAE_REVIEW_DIR: rv, MAYNAE_GUARD_LOG: lg, MAYNAE_CONFIG_NAMES: "ratchet.json" };
  if (opts.ghHead) {
    const bin = tmp("ratchet-promoskip-bin-");
    writeFileSync(join(bin, "gh"), `#!/bin/sh\necho ${opts.ghHead}\n`, { mode: 0o755 });
    extra.PATH = bin + ":" + (process.env.PATH ?? "");
  }
  const r = hook(PROMO_PG, { hook_event_name: "PreToolUse", tool_name: "Bash", cwd: d, tool_input: { command: cmd } }, isolated(st, extra));
  const rows = rowsOf(lg);
  return { out: r.stdout, rows: rows.map(oldName), ok: r.status === 0 && crashRows(rows).length === 0 };
}
const skipCases: [string, string, Parameters<typeof promoSkip>[1]][] = [
  ["git の repo の外", "gh pr create --title x", { repo: false }],
  ["人の一言で査読を省いた", "gh pr create --title x  # allow " + "NOREVIEW", {}],
  ["よその repo を名指した", "gh pr create --title x -R someone/else", {}],
  ["PR の HEAD が手元に無い", "gh pr merge 1", { ghHead: "d".repeat(40) }],
  ["査読の記録が無い（無いことは pr-guard が止める）", "gh pr create --title x", {}],
];
const skipNames = ["promo_no_repo", "promo_allow_noreview", "promo_other_repo", "promo_head_missing", "promo_no_record"];
for (const [i, [why, cmd, opts]] of skipCases.entries()) {
  test(`promo-guard: **${why}なら、判定せずに通し \`${skipNames[i]}\` を残す**`, () => {
    const p = promoSkip(cmd, opts);
    assert.ok(p.ok && !p.out.includes("deny") && p.rows.includes(skipNames[i]), `${p.out.slice(0, 120)} / ${JSON.stringify(p.rows)}`);
  });
}
