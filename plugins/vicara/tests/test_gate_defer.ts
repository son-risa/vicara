// defer-guard's checks: do not push while the deferred mutation tests are old. Moved out of test_gate_push.ts on 2026-12-04, when
// push-guard began to run from maynae's file taken in and this check became a vicara gate of its own. The gate is called in the same
// process (its main, with stdout caught). Nothing real is written: every repository is made here and "origin" is a ref made with update-ref.
// defer-guard の検査: 持ち越した変異試験が古いまま押さない。2026-12-04 に test_gate_push.ts から移した（push-guard が取り込んだ maynae の
// file から動くようになり、この検査は vicara の門として独り立ちした）。門は同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。
// 本物には何も書かない。repo はここで作り、origin は update-ref で作った参照にする
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "defer-guard.mts");

//   A folder of our own for the state, the ledger, the idle state and HOME (git reads no one's config) /
//   状態・台帳・点検の置き場・HOME の、自分だけの置き場（git は誰の設定も読まない）
const wk = mkdtempSync(join(tmpdir(), "dg-wk-"));
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_IDLE_STATE = join(wk, "idle");
process.env.MAYNAE_LANG = "ja";
process.env.MAYNAE_CONFIG_NAMES = "ratchet.json";   // as data/env-defaults.json gives it / data/env-defaults.json と同じ
process.env.HOME = join(wk, "home");
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = "t";
process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = "t@t";
delete process.env.GH_HOST;
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(wk, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => void;
const { main, deferSelf } = await import(pathToFileURL(GATE).href) as { main: Main; deferSelf: (cfg: Record<string, unknown>) => string[] };

const git = (...a: string[]) => spawnSync("git", a, { encoding: "utf-8" });
const bashPayload = (command: string, cwd: string, sid = "T-dg") =>
  ({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: sid, cwd, tool_input: { command } });

/** Call the gate in this process; what it printed. A throw fails the test (a throw is not a decision) /
 *  門をこの process で呼ぶ。刷った文。投げたら試験が落ちる（投げたのは判定ではない） */
function call(d: Record<string, unknown>): string {
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally { process.stdout.write = write; }
  return out;
}
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Row) : [];

// ---- **Do not push while the deferred tests are old** (2026-09-29, TODO 2.6) / **持ち越しが古いまま押さない**（2026-09-29、TODO 2.6） ----
//   A deferral merged into main (a row whose commit is `origin/main` itself) is put in a ledger of its own, and the gate is judged by its
//   age. **Not on the real tree's branch diff** (on the real tree, a branch that fixes only the checker hits "a fixing branch passes" and
//   turns red; ratchetreview's review)
//   main に入った持ち越し（`origin/main` 自身を commit にした行）を一時の台帳に置き、古さで門の判定を見る。**本物の木の枝の差分に頼らない**
//   （本物の木で当てると、点検の器だけを直す枝の上で「直す枝は通す」に当たって赤になる。ratchetreview の査読）
let pgdN = 0;
//   vicara's ratchet.json names the same three files (2026-12-02: the gate reads them from the settings file, maynae's code) /
//   vicara の ratchet.json と同じ 3 つの道（2026-12-02: 門は設定 file から読む。maynae のコード）
const CI_CFG = JSON.stringify({ ci: { defer_self: ["plugins/vicara/scripts/mutation_idle.mts", "plugins/vicara/scripts/mutation_defer.mts",
  "plugins/vicara/hooks/defer-guard.mts"] } });
/** A repository with `ratchet.json` (with `"ci"`) and `origin/main`; its main commit / 押しの検査の一時の git の木（`"ci"` 入りの `ratchet.json` と `origin/main` を持つ） */
function pgdRepo(cfg = CI_CFG): [string, string] {
  const d = join(wk, `pgd${pgdN++}`);
  git("init", "-q", "-b", "main", d);
  writeFileSync(join(d, "ratchet.json"), cfg);
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "main");
  git("-C", d, "update-ref", "refs/remotes/origin/main", "HEAD");
  return [d, git("-C", d, "rev-parse", "HEAD").stdout.trim()];
}
/** Point the state, the ledger and the idle state at `idle`; the rules with "defer" in them the call left, and what it printed /
 *  状態・台帳・点検の置き場を `idle` に向けて門を呼ぶ。残った行のうち defer を含む rule と、刷った文 */
function deferCall(idle: string, cmd: string, cwd: string): [unknown[], string] {
  const lg = join(idle, "g.jsonl");
  const keep = [process.env.MAYNAE_STATE_DIR, process.env.MAYNAE_GUARD_LOG, process.env.MAYNAE_IDLE_STATE];
  process.env.MAYNAE_STATE_DIR = idle;
  process.env.MAYNAE_GUARD_LOG = lg;
  process.env.MAYNAE_IDLE_STATE = idle;
  try {
    const out = call(bashPayload(cmd, cwd, "T-pgd"));
    return [rowsOf(lg).map((x) => x.rule).filter((r) => String(r ?? "").includes("defer")), out];
  } finally {
    [process.env.MAYNAE_STATE_DIR, process.env.MAYNAE_GUARD_LOG, process.env.MAYNAE_IDLE_STATE] = keep;
  }
}
function pgDefer(ageDays: number, cmd = "git push origin x", merged = true, at?: unknown, cfg = CI_CFG): [unknown[], string] {
  const [d, mainC] = pgdRepo(cfg);
  const idle = join(d, ".idle");
  mkdirSync(idle);
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [{ branch: "b", commit: merged ? mainC : "0".repeat(40),
    keys: ["k1", "k2"], at: at === undefined ? Date.now() / 1000 - ageDays * 86400 : at, why: "t" }] }));
  return deferCall(idle, cmd, d);
}
test("defer-guard: **持ち越しが 14 日を超えて当たっていなければ、押す前に止める**（止める文に、自分で解く道と逃げ道を書く）", () => {
  const [rules, out] = pgDefer(20);
  assert.ok(JSON.stringify(rules) === JSON.stringify(["deferred_stale"]) && out.includes("--force --deferred") && out.includes("allow DEFERRED"),
    `台帳=${JSON.stringify(rules)}`);
});
//   A repo gated by GitHub's check keeps its local CI under "ci_local" (2026-12-20, so push-guard does not ask for the local stamp); the
//   deferral is still judged there, and defer_self is read from it / GitHub の検査で通す repo は手元の CI を "ci_local" に置く（2026-12-20。
//   push-guard が手元の印を求めないように）。持ち越しはそこでも判じ、defer_self もそこから読む
test("defer-guard: **設定に \"ci\" が無くても \"ci_local\" が在れば持ち越しを判じ、defer_self も \"ci_local\" から読む**（2026-12-20）", () => {
  const [rules] = pgDefer(20, undefined, true, undefined, CI_CFG.replace('{"ci":', '{"ci_local":'));
  const self = deferSelf({ ci_local: { defer_self: ["a.mts"] } });
  const first = deferSelf({ ci: { defer_self: ["a.mts"] }, ci_local: { defer_self: ["b.mts"] } });
  assert.ok(JSON.stringify(rules) === JSON.stringify(["deferred_stale"]) && JSON.stringify(self) === '["a.mts"]' && JSON.stringify(first) === '["a.mts"]',
    `台帳=${JSON.stringify(rules)} ／ ci_local の defer_self=${JSON.stringify(self)} ／ 両方あるとき=${JSON.stringify(first)}`);
});
test("defer-guard: **持ち越しが新しければ、持ち越しでは止めない**", () => {
  const [rules] = pgDefer(1);
  assert.deepEqual(rules, ["deferred_fresh"], `台帳=${JSON.stringify(rules)}`);
});
//   Two rows merged into main, the older one first: the oldest decides (2026-12-29, a line no test turned red for) /
//   main に入った行が 2 つ在り、古い方が先: いちばん古い行で判じる（2026-12-29、壊しても赤にならなかった行）
test("defer-guard: 新しい持ち越しが混ざっていても、いちばん古い行が 14 日を超えていれば止める", () => {
  const [d, mainC] = pgdRepo();
  const idle = join(d, ".idle");
  mkdirSync(idle);
  const row = (branch: string, days: number) => ({ branch, commit: mainC, keys: ["k"], at: Date.now() / 1000 - days * 86400, why: "t" });
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [row("old", 20), row("new", 1)] }));
  const [rules] = deferCall(idle, "git push origin x", d);
  assert.deepEqual(rules, ["deferred_stale"]);
});
/** `pgDefer` with a committed `.ratchet-ledger/deferred-allow.json` holding `rows` / 台帳の行を commit した木で `pgDefer` */
function pgDeferRows(rows: unknown[], cmd: string, folder = ".ratchet-ledger"): [unknown[], string] {
  const [d] = pgdRepo();
  mkdirSync(join(d, folder), { recursive: true });
  writeFileSync(join(d, folder, "deferred-allow.json"), JSON.stringify({ rows }));
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "ledger");
  const mainC = git("-C", d, "rev-parse", "HEAD").stdout.trim();
  git("-C", d, "update-ref", "refs/remotes/origin/main", "HEAD");
  const idle = join(d, ".idle");
  mkdirSync(idle);
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [{ branch: "b", commit: mainC, keys: ["k1"], at: Date.now() / 1000 - 20 * 86400, why: "t" }] }));
  return deferCall(idle, cmd, d);
}
function dayAhead(n: number): string {
  const t = new Date(Date.now() + n * 86400000);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}
const ALLOW_OK = (until: string) => `git push origin x  # allow DEFERRED 理由=点検の器が停止 担当=owner 期限=${until}`;
test("defer-guard: **理由・担当・期限が揃い、同じ行が台帳に commit されていれば通す**（Exit Zero 2）", () => {
  const u = dayAhead(3);
  const [rules] = pgDeferRows([{ reason: "点検の器が停止", owner: "owner", until: u }], ALLOW_OK(u));
  assert.deepEqual(rules, ["allow_deferred"], `台帳=${JSON.stringify(rules)}`);
});
test("defer-guard: **台帳を新しい置き場（.vicara/ledger）に移した repo でも、台帳の行と合う許しは通す**（2026-12-10、vicara が置き場を移した）", () => {
  const u = dayAhead(3);
  const [rules] = pgDeferRows([{ reason: "点検の器が停止", owner: "owner", until: u }], ALLOW_OK(u), ".vicara/ledger");
  assert.deepEqual(rules, ["allow_deferred"], `台帳=${JSON.stringify(rules)}`);
});
test("defer-guard: **`allow DEFERRED` だけ・期限切れ・遠すぎる期限・台帳に無い行は、どれも止める**（Exit Zero 2）", () => {
  const row = (u: string) => [{ reason: "点検の器が停止", owner: "owner", until: u }];
  const whys: string[] = [];
  const see = (rows: unknown[], cmd: string) => {
    const [r, out] = pgDeferRows(rows, cmd);
    whys.push(`${JSON.stringify(r)}:${out.includes("理由=") && out.includes("deferred-allow.json") ? "文あり" : "文なし"}`);
  };
  see(row(dayAhead(3)), "git push origin x  # allow DEFERRED");
  see(row(dayAhead(-1)), ALLOW_OK(dayAhead(-1)));
  see(row(dayAhead(30)), ALLOW_OK(dayAhead(30)));
  see([], ALLOW_OK(dayAhead(3)));
  see(row(dayAhead(3)), ALLOW_OK(dayAhead(4)));
  see([{ reason: "別の理由", owner: "owner", until: dayAhead(3) }], ALLOW_OK(dayAhead(3)));
  see([{ reason: "点検の器が停止", owner: "別の人", until: dayAhead(3) }], ALLOW_OK(dayAhead(3)));
  see([{ reason: "", owner: "", until: dayAhead(3) }], `git push origin x  # allow DEFERRED 期限=${dayAhead(3)}`);
  see(row(dayAhead(3)), `git push origin x  # allow DEFERRED 無理由=点検の器が停止 担当=owner 期限=${dayAhead(3)}`);
  assert.deepEqual(whys, Array(9).fill(`["allow_deferred_invalid"]:文あり`), whys.join(" ／ "));
});
test("defer-guard: **止める文に、欠け・期限切れ・遠すぎる・台帳に無いを書き分ける**（Exit Zero 2）", () => {
  const u = dayAhead(3);
  const lgWhy = (rows: unknown[], cmd: string): string => {
    const [, out] = pgDeferRows(rows, cmd);
    return String(out.match(/欠け|期限切れ|遠すぎる|台帳に無い|Missing|Expired|Too far|Not in the ledger/u)?.[0] ?? "");
  };
  const got = [lgWhy([], "git push origin x  # allow DEFERRED"), lgWhy([], ALLOW_OK(dayAhead(-1))),
    lgWhy([], ALLOW_OK(dayAhead(30))), lgWhy([], ALLOW_OK(u))];
  assert.ok(got.every((x) => x !== "") && new Set(got).size === 4, got.join(" ／ "));
});
test("defer-guard: **`allow DEFERRED` は引用の外に書いたときだけ通す**（台帳に残る）", () => {
  const u = dayAhead(3);
  const okRow = [{ reason: "点検の器が停止", owner: "owner", until: u }];
  const [allow] = pgDeferRows(okRow, ALLOW_OK(u));
  const [quoted] = pgDeferRows(okRow, `git push origin x -o "allow DEFERRED 理由=点検の器が停止 担当=owner 期限=${u}"`);
  assert.ok(JSON.stringify(allow) === JSON.stringify(["allow_deferred"]) && JSON.stringify(quoted) === JSON.stringify(["deferred_stale"]),
    `外=${JSON.stringify(allow)} ／ 引用の中=${JSON.stringify(quoted)}`);
});
//   **A row with a broken time is dropped when read** (2026-09-30). It used to reach the gate and be kept as "cannot judge". Now the push
//   is not stopped and "cannot judge" is not kept either; "cannot judge" is only for when the checker itself cannot be read (unreached in
//   the reachability list)
//   **時刻の壊れた行は、読むときに捨てる**（2026-09-30）。もとは門まで届いて「判じられない」と残していた。いまは押しを止めず、「判じられない」とも
//   残さない。「判じられない」は器そのものが読めないときだけ（到達の名簿の unreached）
test("defer-guard: **持ち越しの台帳の時刻が壊れた行は、読むときに捨てて押しを止めない**（「判じられない」とも残さない。ratchetreview の査読）", () => {
  const [rules] = pgDefer(0, undefined, true, "壊れた時刻");
  assert.deepEqual(rules, [], `台帳=${JSON.stringify(rules)}`);
});
test("defer-guard: **マージされていない枝の持ち越しでは、押しを止めない**（捨てた枝の行で関係の無い全員を止めない。ratchetreview の査読）", () => {
  const [rules] = pgDefer(20, undefined, false);
  assert.deepEqual(rules, [], `台帳=${JSON.stringify(rules)}`);
});
//   **A branch that only fixes the checker, the deferral ledger or this gate passes** (when the checker breaks and rows pile up, the PR that
//   fixes it is not stopped). main and a branch in a made-up tree; compared when the branch's diff is the checker alone and when it touches
//   another file too
//   **点検の器・持ち越しの台帳・この門だけを直す枝は通す**（器が壊れて溜まったとき、直す PR まで止めない）。一時の git の木に main と枝を作り、
//   枝の差分が点検の器だけのとき／他の file も触るときで比べる
function pgSelf(extra: boolean): unknown[] {
  const [d, mainC] = pgdRepo();
  git("-C", d, "checkout", "-q", "-b", "fix");
  mkdirSync(join(d, "plugins", "vicara", "scripts"), { recursive: true });
  writeFileSync(join(d, "plugins", "vicara", "scripts", "mutation_idle.mts"), "// 直した\n");
  if (extra) writeFileSync(join(d, "other.txt"), "x");
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "fix");
  const idle = join(d, ".idle");
  mkdirSync(idle);
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [{ branch: "b", commit: mainC, keys: ["k"],
    at: Date.now() / 1000 - 20 * 86400, why: "t" }] }));
  return deferCall(idle, "git push origin fix", d)[0];
}
test("defer-guard: **点検の器・持ち越しの台帳・この門だけを直す枝は、持ち越しが古くても通す**（他の file にも触れる枝は止める）", () => {
  const only = pgSelf(false);
  const more = pgSelf(true);
  assert.ok(JSON.stringify(only) === JSON.stringify(["defer_self_fix"]) && JSON.stringify(more) === JSON.stringify(["deferred_stale"]),
    `点検の器だけ=${JSON.stringify(only)} ／ 他の file も=${JSON.stringify(more)}`);
});
//   One command that pushes from two repos. A pass goes on to the next repo; a stop ends there, so the reply is one JSON (2026-12-29) /
//   1 つの命令で 2 つの repo から押す。通した後は次の repo も判じ、止めた後はそこで終える（答えの JSON は 1 つ）（2026-12-29）
test("defer-guard: 1 つの命令で 2 つの repo から押すとき、1 つ目を許しで通しても 2 つ目を判じ、1 つ目を止めたらそこで終える", () => {
  const u = dayAhead(3);
  const two = (first: "row" | "none", cmd: (a: string, b: string) => string): [unknown[], number] => {
    //   Different contents, or the two commits made in one second would share an id / 中身を変える。同じ秒に作ると commit の番号が同じになる
    const [a, b] = [pgdRepo()[0], pgdRepo(`${CI_CFG}\n`)[0]];
    if (first === "row") {
      mkdirSync(join(a, ".vicara", "ledger"), { recursive: true });
      writeFileSync(join(a, ".vicara", "ledger", "deferred-allow.json"), JSON.stringify({ rows: [{ reason: "点検の器が停止", owner: "owner", until: u }] }));
      git("-C", a, "add", "-A");
      git("-C", a, "commit", "-q", "-m", "ledger");
      git("-C", a, "update-ref", "refs/remotes/origin/main", "HEAD");
    }
    const idle = join(wk, `two${pgdN++}`);
    mkdirSync(idle);
    writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [a, b].map((r) => ({ branch: "b",
      commit: git("-C", r, "rev-parse", "HEAD").stdout.trim(), keys: ["k"], at: Date.now() / 1000 - 20 * 86400, why: "t" })) }));
    const [rules, out] = deferCall(idle, cmd(a, b), a);
    return [rules, out.split("permissionDecisionReason").length - 1];
  };
  const push = (a: string, b: string) => `git -C ${a} push origin x && git -C ${b} push origin x`;
  const allow = (a: string, b: string) => `${push(a, b)}  # allow DEFERRED 理由=点検の器が停止 担当=owner 期限=${u}`;
  assert.deepEqual(two("row", allow), [["allow_deferred", "allow_deferred_invalid"], 1], "1 つ目は台帳の行と合い、2 つ目は台帳に無い");
  assert.deepEqual(two("none", allow), [["allow_deferred_invalid"], 1], "許しが台帳に無い 1 つ目で終える");
  assert.deepEqual(two("none", push), [["deferred_stale"], 1], "古い 1 つ目で終える");
});

//   A push into a tree whose settings have no "ci" is not this gate's: one skip row (the denominator), nothing printed /
//   "ci" の無い設定の木への押しはこの門の外: skip の行を 1 つ書き（分母）、何も刷らない
test("defer-guard: **\"ci\" の無い木への押しは、判じずに skip の行だけ残す**（0 件の分母が読める）", () => {
  const d = join(wk, "no-ci");
  git("init", "-q", "-b", "main", d);
  writeFileSync(join(d, "ratchet.json"), JSON.stringify({ review: {} }));
  git("-C", d, "add", "-A");
  git("-C", d, "commit", "-q", "-m", "main");
  const idle = join(wk, "no-ci-idle");
  mkdirSync(idle, { recursive: true });
  const lg = join(idle, "g.jsonl");
  const keep = [process.env.MAYNAE_GUARD_LOG];
  process.env.MAYNAE_GUARD_LOG = lg;
  try {
    const out = call(bashPayload("git push origin main", d, "T-dg-noci"));
    const rules = rowsOf(lg).map((x) => x.rule);
    assert.ok(out === "" && rules.includes("no_ci") && !rules.some((r) => String(r).startsWith("deferred")), `out=${JSON.stringify(out)} rules=${JSON.stringify(rules)}`);
  } finally {
    [process.env.MAYNAE_GUARD_LOG] = keep;
  }
});
