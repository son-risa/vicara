// The idle check (scripts/mutation_idle.mts) and the deferral ledger (scripts/mutation_defer.mts), written in TypeScript (P4, 2026-11-11).
// Moved from the contract test's section "空いている時の点検" (42 of its 43 checks; "的の鍵は台帳の項目の中身から作る" went to
// tests/test_contract_parts.ts on 2026-11-11, calling the TS mutKey). Runs with plain node (`node --test`).
// 空いている時の点検（scripts/mutation_idle.mts）と持ち越しの台帳（scripts/mutation_defer.mts）の試験（P4、2026-11-11）。
// 契約試験の節「空いている時の点検」の 43 本のうち 42 本を移した（「的の鍵は台帳の項目の中身から作る」は 2026-11-11 に TS の mutKey を
// 呼ぶ形で tests/test_contract_parts.ts へ）。依存なしの node で走る。
//
//   Where these are stronger than the Python checks (which read the source text) / Python の検査（原文の字を見ていた）より強めた所:
//     - main passes equivalent_keys(TREE) to misses, hits new targets with slice=false, looks again with own=JOBS between batches:
//       main is run with replaced parts and the arguments are looked at / main を差し替えで回し、渡した引数を見る
//     - nice 19 and MAYNAE_MUT_SLICE=0: run_batch is run with a fake spawn, and the command and env it starts are looked at
//       / run_batch を偽の spawn で回し、起こす命令と env を見る
//     - stop_group stops the runner groups before KILL: a child that ignores SIGTERM, GRACE=1, and whether the child was still alive
//       when kill_listed_groups was called / SIGTERM を無視する子と GRACE=1 で、kill_listed_groups を呼んだ時に子がまだ生きていたかを見る
//     - The state folder formula: besides the same answer as push-guard (shared by import), the default path string itself
//       / 置き場の式: push-guard と同じ答え（import で共有）に加え、既定の道の字そのものも比べる
//
//   **Never start pmset / ioreg** (absent on Linux, where GitHub's CI runs): every test that reaches idle_reasons replaces on_ac,
//   human_idle_sec and other_runs. **Nothing is written under the real ~/.local/state**: the folders are set before the import.
//   **pmset・ioreg を起こさない**（GitHub の CI は Linux で、無い）。**本物の ~/.local/state に書かない**: 置き場は読み込みの前に立てる。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(PLUGIN, "..", "..");
const ROOT = mkdtempSync(join(tmpdir(), "ratchet-mi-ts-"));
//   Isolate before the import: C.STATE is fixed when the module loads / 読み込みの前に隔離する（C.STATE は読み込みの時に決まる）
process.env.MAYNAE_IDLE_STATE = join(ROOT, "idle");
process.env.MAYNAE_STATE_DIR = join(ROOT, "state");
process.env.MAYNAE_IDLE_PROJECTS = join(ROOT, "projects");
process.env.HANDOFF_DIR = join(ROOT, "handoff");
delete process.env.HANDOFF_ROSTER;
const mi = await import("../scripts/mutation_idle.mts");
const md = await import("../scripts/mutation_defer.mts");
const { RUNNER, toolsDir } = await import("../scripts/req_tools.mts");
const TOOLS = toolsDir(REPO);
const C = mi.C as Record<string, any>;
const M = mi.M as Record<string, any>;
//   The trees here are made up and name no version of the tools / ここの木は作り物で、道具の版を名指さない
M.tools = (tree: string): string => join(tree, "tools");
after(() => rmSync(ROOT, { recursive: true, force: true }));

let seq = 0;
const tmp = (p: string): string => mkdtempSync(join(ROOT, `${p}-${++seq}-`));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The env for a child node: no NODE_TEST_CONTEXT (a nested node --test would report to us and exit 0) / 子の node の env */
function childEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete e[k];
  return e;
}
/** Replace fields of M and C for the call, then put them back / 呼ぶ間だけ M と C の欄を差し替え、後で戻す */
async function patched<T>(m: Record<string, unknown>, c: Record<string, unknown>, fn: () => T | Promise<T>): Promise<T> {
  const sm: Record<string, unknown> = {}, sc: Record<string, unknown> = {};
  for (const k of Object.keys(m)) sm[k] = M[k];
  for (const k of Object.keys(c)) sc[k] = C[k];
  Object.assign(M, m); Object.assign(C, c);
  try { return await fn(); } finally { Object.assign(M, sm); Object.assign(C, sc); }
}
/** Idle as far as the macOS tools go (they are never started) / macOS の道具の分は空いている（道具は起こさない） */
const IDLE = { on_ac: () => true, human_idle_sec: () => 10 ** 6, other_runs: () => [] as string[] };
const isoAgo = (s: number): string => new Date(Date.now() - s * 1000).toISOString().replace(/\.\d{3}Z$/u, ".000Z");
const deadPid = (): number => spawnSync("true").pid!;
function alive(pid: number): boolean { try { process.kill(pid, 0); return true; } catch { return false; } }
function groupAlive(pid: number): boolean { try { process.kill(-pid, 0); return true; } catch { return false; } }

/** Run main once with every part replaced; `over` replaces some. Returns rc and the record / 部品を全部差し替えて main を 1 回走らせる */
async function runMain(argv: string[], over: Record<string, unknown> = {}): Promise<{ rc: number; out: string }> {
  let out = "";
  const base: Record<string, unknown> = {
    idle_reasons: () => [], take_lock: () => ({ close() {} }), load_ledger: () => ({}), mark_read: () => [], save_ledger: () => {},
    sweep: () => 0, prepare_tree: () => "h".repeat(40), all_keys: async () => ["k1"], sliced_new_due: () => [],
    run_batch: async (keys: string[]) => [Object.fromEntries(keys.map((k) => [k, "red"])), {}], record: (led: unknown) => led,
    pick: () => [], equivalent_keys: async () => new Set<string>(), notify: () => [],
    defer: { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => new Set<string>(),
      settle: (_t: string, d: unknown) => [d, 0, 0] },
    loadavg: () => 0, write: (s: string) => { out += s; }, model_review: () => [], others: () => [],
    try_slot: () => ({ release() {}, file: "/x/ticket" }),   // never the real slot folder / 本物の枠の置き場に触らない
    auto: { generate: () => [], pickAuto: () => [], runAuto: () => ({}), recordAuto: (l: unknown) => l, loadLedger: () => ({}),
      saveLedger: () => {}, statusLines: () => [] },
  };
  const rc = await patched({ ...base, ...over }, {}, () => mi.main(argv));
  return { rc, out };
}

// ---------------------------------------------------------------- choosing and recording / 選ぶ・記録する
test("空いている時の点検: 最後に当てた時刻が古い的から当てる（当てたことの無い的が先頭）", () => {
  assert.deepEqual(mi.pick(["a", "b", "c"], { targets: { a: { at: 5 }, b: { at: 1 } } }, 2), ["c", "b"]);
});

test("空いている時の点検: 意味の同じ変異と宣言した的は、赤くならなければ知らせず、赤になれば知らせる", () => {
  const got = mi.misses({ r: "red", n: "not_red", er: "red", en: "not_red", d: "died", ed: "unjudged" }, new Set(["er", "en", "ed"]));
  assert.deepEqual(got, { n: "not_red", er: "red" });
});

test("空いている時の点検: 意味の同じ変異の宣言は理由の文がある的だけを読み、main はその宣言を知らせの判定に渡す", async () => {
  //   A tree whose packages/ is the real one (for ledger.ts's mutKey) and whose ledger is ours. The 2nd and 4th hold a reason
  //   (one alone would pass `eq[0]`) / packages は本物（ledger.ts の mutKey）、台帳はこちらの物。2 本目と 4 本目が理由の文を持つ
  const tree = tmp("eq");
  symlinkSync(join(REPO, "packages"), join(tree, "packages"));
  mkdirSync(join(tree, "plugins", "vicara", "tests"), { recursive: true });
  writeFileSync(join(tree, "plugins", "vicara", "tests", "mutations.json"), JSON.stringify([
    { file: "a.py", find: "p", replace: "q", equivalent: " " }, { file: "a.py", find: "x", replace: "y", equivalent: "意味が同じ" },
    { file: "a.py", find: "m", replace: "n" }, { file: "a.py", find: "s", replace: "t", equivalent: "同じ値" }]));
  const eq = await mi.equivalent_keys(tree);
  const keys = await mi.all_keys(tree);
  assert.equal(keys.length, 4);
  assert.deepEqual([...eq].sort(), [keys[1], keys[3]].sort());
  //   main: the set equivalent_keys(TREE) returned reaches misses / main が equivalent_keys(TREE) の集合を misses に渡す
  const decl = new Set(["k1"]);
  const seen: { tree?: string; eq?: Set<string> } = {};
  const r = await runMain(["--force"], {
    pick: () => ["k1"], run_batch: async () => [{ k1: "not_red" }, {}],
    equivalent_keys: async (t: string) => { seen.tree = t; return decl; },
    misses: (res: Record<string, unknown>, e: Set<string>) => { seen.eq = e; return mi.misses(res, e); },
    notify: () => { throw new Error("知らせてはいけない"); },
  });
  assert.equal(r.rc, 0);
  assert.equal(seen.tree, C.TREE);
  assert.equal(seen.eq, decl);
});

test("空いている時の点検: 判定できなかった的（子が死んだ・土台の件数が無い）は時刻を進めない", () => {
  const led = mi.record({ targets: { k2: { at: 1 } } }, ["k1", "k2", "k3"], { k1: "red", k2: "died", k3: "unjudged" }, "h", 100);
  assert.equal(led.targets.k1?.at, 100);
  assert.equal(led.targets.k2.at, 1);
  assert.ok(!("k3" in led.targets));
});

test("空いている時の点検: 短い台本で赤にした新しい的は、まだ確かめていない鍵だけを選び、file 丸ごとの台本だけで当てる", async () => {
  const sd = tmp("sn");
  mkdirSync(join(sd, "runs", "generic", "narrowed"), { recursive: true });
  writeFileSync(join(sd, "runs", "generic", "narrowed", "r.json"), JSON.stringify({ targets: [
    { key: "n1", result: "red", sliced_new: true }, { key: "n2", result: "red", sliced_new: true },
    { key: "n3", result: "not_red", sliced_new: true }, { key: "o1", result: "red", sliced: true },
    { key: "gone", result: "red", sliced_new: true }] }));
  const got = await patched({ state_dir: () => sd }, {}, () => mi.sliced_new_due(["n1", "n2", "n3", "o1"], { confirmed_new: { n2: { at: 1 } } }));
  assert.deepEqual(got, ["n1"], "n2 は確かめ済み・n3 は赤でない・o1 は新しくない・gone は台帳に無い");
  //   main hits them with slice="wide" (only the file-wide script, 2026-11-13); the later batch with slice=true
  //   main は slice="wide"（file 丸ごとの台本だけ、2026-11-13）で当て、後の束は slice=true
  const calls: unknown[][] = [];
  let idle = 0;
  await runMain([], {
    idle_reasons: () => (++idle <= 2 ? [] : ["止める"]), sliced_new_due: () => ["n1"], pick: () => ["k1"],
    run_batch: async (keys: string[], hd: string, force: boolean, slice = true) => { calls.push([keys, hd, force, slice]); return [{}, {}]; },
  });
  assert.deepEqual(calls, [[["n1"], "h".repeat(40), false, "wide"], [["k1"], "h".repeat(40), false, true]]);
  //   slice=false sets MAYNAE_MUT_SLICE=0 and slice="wide" sets MAYNAE_MUT_SLICE=wide for the harness
  //   slice=false は器に MAYNAE_MUT_SLICE=0、slice="wide" は MAYNAE_MUT_SLICE=wide を渡す
  assert.equal(mi.batch_command("k", "r", false).env.MAYNAE_MUT_SLICE, "0");
  assert.equal(mi.batch_command("k", "r", "wide").env.MAYNAE_MUT_SLICE, "wide");
  assert.equal(mi.batch_command("k", "r", true).env.MAYNAE_MUT_SLICE, process.env.MAYNAE_MUT_SLICE, "slice=true は外の値を変えない");
});

test("空いている時の点検: 全員で採点: 持ち越しが無い間、ふつうの束の後に、全員で採点した時刻が古い的を短い台本も早止めも使わずに当て、巻き添えを台帳に残す（--force・持ち越しのある間は走らない）", async () => {
  //   Oldest whole-run grading first; never graded first; undecided on this version left out / 古い順・したことの無い的が先・この版で判定できない的は外す
  assert.deepEqual(mi.pick_full(["a", "b", "c", "x"], { full: { a: { at: 5 }, b: { at: 1 } }, blocked: { x: { head: "h" } } }, 3, "h"), ["c", "b", "a"]);
  assert.deepEqual(mi.pick_full(["a"], {}, 0, "h"), [], "0 本なら選ばない");
  //   The harness gets neither the short script nor stopping early / 器に短い台本も早止めも使わせない
  const fe = mi.batch_command("k", "r", "full").env;
  assert.deepEqual([fe.MAYNAE_MUT_SLICE, fe.MAYNAE_MUT_FULL], ["0", "1"]);
  //   Decided results go to `full` with the collateral; undecided ones and keys gone from the ledger do not / 判定できた的だけ巻き添えと一緒に残す
  //   Undecided ones are written too (to the back of the round, never picked again every start) / 判定できなかった的も書き、順の後ろへ回す
  const led0 = mi.record_full({ full: { gone: { at: 1 } } }, ["a", "b", "c", "d"], ["a", "b", "c", "d", "e"], { a: "red", b: "died", c: "red", d: "unjudged" }, { a: ["T-1", "T-2"] }, "h", 9);
  assert.deepEqual(led0.full, { a: { at: 9, head: "h", result: "red", collateral_n: 2, collateral: ["T-1", "T-2"] }, b: { at: 9, head: "h", result: "died", collateral_n: 0 },
    c: { at: 9, head: "h", result: "red", collateral_n: 0 }, d: { at: 9, head: "h", result: "unjudged", collateral_n: 0 } }, "結果の無い e・台帳から消えた gone は書かない");
  //   main: an ordinary batch, then one whole-run batch (idleness looked at again in between) / ふつうの束の後に全員で採点の束を 1 つ
  const led: Record<string, any> = {};
  const calls: unknown[][] = [];
  let idle = 0;
  const run_batch = async (keys: string[], _hd: string, force: boolean, slice = true) => {
    calls.push([keys, force, slice]);
    return [Object.fromEntries(keys.map((k) => [k, "red"])), {}, slice === "full" ? { f1: ["T-9"] } : {}];
  };
  const recorded: string[][] = [];
  await runMain([], { load_ledger: () => led, idle_reasons: () => (++idle <= 2 ? [] : ["止める"]), all_keys: async () => ["k1", "f1"],
    pick: () => ["k1"], pick_full: (_k: string[], _l: unknown, n: number) => ["f1"].slice(0, n), run_batch,
    record: (l: unknown, b: string[]) => { recorded.push(b); return l; } });
  assert.deepEqual(calls, [[["k1"], false, true], [["f1"], false, "full"]]);
  assert.equal(led.full?.f1?.collateral_n, 1, "巻き添えを台帳に残す");
  assert.deepEqual(recorded, [["k1"], ["f1"]], "判定できた全員で採点の結果は targets にも書く");
  //   A whole run that died does not reach `targets` (no blocked list) / died になった全員で採点は targets に書かない（止めている一覧に入れない）
  calls.length = 0; idle = 0; recorded.length = 0;
  await runMain([], { idle_reasons: () => (++idle <= 2 ? [] : ["止める"]), pick: () => ["k1"], pick_full: () => ["f1"],
    run_batch: async (keys: string[], _h: string, _f: boolean, slice = true) => [Object.fromEntries(keys.map((k) => [k, slice === "full" ? "died" : "red"])), {}, {}],
    record: (l: unknown, b: string[]) => { recorded.push(b); return l; } });
  assert.deepEqual(recorded, [["k1"], []]);
  //   At most one whole-run batch per start, even with more ordinary batches / 1 回の起動で全員で採点は 1 束まで
  calls.length = 0;
  await runMain(["--max-batches", "3"], { idle_reasons: () => [], pick: () => ["k1"], pick_full: () => ["f1"], run_batch });
  assert.deepEqual(calls.map((c) => c[2]), [true, "full", true, true]);
  //   Not idle any more before the whole-run batch: stop there / 全員で採点の前に空いていなくなれば、そこで止める
  calls.length = 0; idle = 0;
  const r1 = await runMain([], { idle_reasons: () => (++idle <= 1 ? [] : ["止める"]), pick: () => ["k1"], pick_full: () => ["f1"], run_batch });
  assert.deepEqual(calls.map((c) => c[2]), [true]);
  assert.ok(r1.out.includes("全員で採点の前に、空いていなくなったので止める"), r1.out.slice(-200));
  //   Not under --force, and not while a deferred target is due / --force と持ち越しのある間は走らない
  for (const [argv, due] of [[["--force"], new Set<string>()], [[], new Set(["k1"])]] as const) {
    calls.length = 0; idle = 0;
    await runMain(argv as unknown as string[], { idle_reasons: () => (++idle <= 2 ? [] : ["止める"]), pick: () => ["k1"], run_batch,
      pick_full: () => ["f1"], defer: { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => due,
        settle: (_t: string, d: unknown) => [d, 0, 0] } });
    assert.ok(calls.length > 0 && !calls.some((c) => c[2] === "full"), `${argv.join(" ") || "持ち越しあり"} では、ふつうの束は走り、全員で採点はしない`);
  }
});

test("空いている時の点検: 変異の器は nice 19 だけで下げて起こし、背景の QoS（taskpolicy -b）は使わない", async () => {
  const st = tmp("rb");
  const seen: { cmd?: string; args?: string[]; opt?: Record<string, any> } = {};
  const fake = (cmd: string, args: string[], opt: Record<string, any>): ChildProcess => {
    Object.assign(seen, { cmd, args, opt });
    const rf = args[args.indexOf("--result-json") + 1];
    writeFileSync(rf, JSON.stringify({ head: "H", results: { k: "red" }, reasons: {} }));
    const p = new EventEmitter() as any;
    p.exitCode = null; p.signalCode = null; p.pid = undefined;
    setImmediate(() => { p.exitCode = 0; p.emit("exit", 0, null); });
    return p;
  };
  const got = await patched({ spawn: fake }, { STATE: st, TREE: join(st, "tree") }, () => mi.run_batch(["k"], "H", true, false));
  assert.deepEqual(got, [{ k: "red" }, {}, {}], "判定・理由・巻き添え（無ければ空）");
  assert.deepEqual([seen.cmd, ...seen.args!.slice(0, 4)],
    ["nice", "-n", "19", "node", join(st, "tree", "tools", RUNNER)]);
  assert.ok(![seen.cmd, ...seen.args!].includes("taskpolicy"));
  assert.equal(seen.opt!.detached, true, "群れごと止めるため、新しい組で起こす");
  assert.equal(seen.opt!.cwd, join(st, "tree"));
  assert.equal(seen.opt!.env.MAYNAE_MUT_SLICE, "0");
  assert.equal(seen.opt!.env.MAYNAE_MUT_JOBS, String(C.JOBS));
  assert.ok(!("NODE_TEST_CONTEXT" in seen.opt!.env), "束の子は親の node --test へ報告しない");
});

test("空いている時の点検: 束と束の間は、負荷の上限に自分の並列の分を足す（自分の負荷で止まらない）", async () => {
  const [start, between, heavy] = await patched({ ...IDLE }, { NO_CLAUDE: true }, () => [
    mi.idle_reasons({ load: 5.0, hour: 12 }), mi.idle_reasons({ own: C.JOBS, load: 5.0, hour: 12 }),
    mi.idle_reasons({ own: C.JOBS, load: C.LOAD_MAX + C.JOBS + 0.5, hour: 12 })]);
  assert.ok(start.some((w: string) => w.includes("負荷")), JSON.stringify(start));
  assert.deepEqual(between, []);
  assert.ok(heavy.some((w: string) => w.includes("負荷")), JSON.stringify(heavy));
  //   main looks again with own=JOBS between batches / main は束の間に own=JOBS で見直す
  const args: unknown[] = [];
  await runMain([], { idle_reasons: (o?: Record<string, unknown>) => { args.push(o ?? null); return args.length < 3 ? [] : ["止める"]; },
    pick: () => ["k1"] });
  assert.deepEqual(args.slice(1), [{ own: C.JOBS }, { own: C.JOBS }]);
});

test("空いている時の点検: CI の予約の印の時刻までは始めない（走っている点検は束の間でも止めない。過ぎた・壊れた・24 時間より先の印は予約なし）", async () => {
  const d = tmp("cr");
  const now = Date.now() / 1000;
  const rows = await patched({ ...IDLE, state_dir: () => d }, {}, () => {
    const out: unknown[] = [];
    for (const v of [String(now + 600), String(now - 1), "壊れ", "inf", String(now * 1000)]) {
      writeFileSync(join(d, "ci-reserve.txt"), v);
      const f = (w: string[]) => w.filter((x) => x.includes("CI の予約"));
      out.push([mi.ci_reserved(), f(mi.idle_reasons({ load: 0, hour: 12 })), f(mi.idle_reasons({ start: false, hour: 12 })),
        f(mi.idle_reasons({ own: C.JOBS, load: 0, hour: 12 }))]);
    }
    return out as [string | null, string[], string[], string[]][];
  });
  assert.ok(rows[0][0] && rows[0][1].length === 1, JSON.stringify(rows[0]));
  assert.deepEqual(rows[0].slice(2), [[], []]);
  for (const r of rows.slice(1)) assert.deepEqual(r, [null, [], [], []]);
});

// ---------------------------------------------------------------- idle or not / 空いているか
test("空いている時の点検: 会話の記録は、file の更新時刻でなく末尾の行の時刻で見る（止めた理由に file を出す）", async () => {
  const d = tmp("lt");
  mkdirSync(join(d, "p"));
  const f = join(d, "p", "s.jsonl");
  writeFileSync(f, JSON.stringify({ type: "user", timestamp: isoAgo(7200) }) + "\n");    // mtime now, line 2 hours ago / 更新時刻はいま
  const [touch, talk] = await patched({ ...IDLE }, { PROJECTS: d, NO_CLAUDE: false }, () => {
    const a = mi.idle_reasons({ start: false, hour: 12 });
    appendFileSync(f, JSON.stringify({ type: "user", timestamp: isoAgo(5) }) + "\n");
    return [a, mi.idle_reasons({ start: false, hour: 12 })];
  });
  assert.deepEqual(touch, []);
  assert.ok(talk.some((w: string) => w.includes("Claude") && w.includes("s.jsonl")), JSON.stringify(talk));
});

test("空いている時の点検: 夜（既定 0-7 時）は Claude の会話の記録を見ずに走る（人の入力は夜も見る。0 時をまたぐ書き方も読み、読めない書き方なら夜は無い）", async () => {
  const d = tmp("nt");
  mkdirSync(join(d, "p"));
  writeFileSync(join(d, "p", "s.jsonl"), JSON.stringify({ type: "user", timestamp: isoAgo(5) }) + "\n");
  const r = await patched({ ...IDLE }, { PROJECTS: d, NO_CLAUDE: false, NIGHT: "0-7" }, async () => {
    const [night, day, edge] = [3, 12, 7].map((h) => mi.idle_reasons({ start: false, hour: h }));
    const human = await patched({ human_idle_sec: () => 5 }, {}, () => mi.idle_reasons({ start: false, hour: 3 }));
    C.NIGHT = "22-7";
    const cross = [23, 6, 7, 12].map((h) => mi.is_night(h));
    C.NIGHT = "x";
    return { night, day, edge, human, cross, bad: mi.is_night(3) };
  });
  assert.deepEqual(r.night, []);
  assert.ok(r.day.some((w: string) => w.includes("Claude")) && r.edge.some((w: string) => w.includes("Claude")));
  assert.ok(r.human.some((w: string) => w.includes("人の入力")));
  assert.deepEqual(r.cross, [true, true, false, false]);
  assert.equal(r.bad, false);
});

test("空いている時の点検: Claude の会話の記録が最近書かれていれば、空いていないと読む", async () => {
  const d = tmp("cb");
  mkdirSync(join(d, "p"));
  const f = join(d, "p", "x.jsonl");
  writeFileSync(f, "{}\n");
  const [busy, quiet] = await patched({ ...IDLE }, { PROJECTS: d, NO_CLAUDE: false }, () => {
    const a = mi.idle_reasons({ start: false, hour: 12 });
    const t = Date.now() / 1000 - 7200;
    utimesSync(f, t, t);
    return [a, mi.idle_reasons({ start: false, hour: 12 })];
  });
  assert.ok(busy.some((w: string) => w.includes("Claude")), JSON.stringify(busy));
  assert.deepEqual(quiet, []);
});

test("空いている時の点検: 人の入力が最近ある・電源が AC でない（読めない）なら、空いていないと読む", async () => {
  const human = await patched({ ...IDLE, human_idle_sec: () => 10 }, { NO_CLAUDE: true }, () => mi.idle_reasons({ start: false, hour: 12 }));
  const noac = await patched({ ...IDLE, on_ac: () => false }, { NO_CLAUDE: true }, () => mi.idle_reasons({ start: false, hour: 12 }));
  const none = await patched({ ...IDLE, human_idle_sec: () => null }, { NO_CLAUDE: true }, () => mi.idle_reasons({ start: false, hour: 12 }));
  assert.ok(human.some((w: string) => w.includes("人の入力")), JSON.stringify(human));
  assert.ok(noac.some((w: string) => w.includes("AC")), JSON.stringify(noac));
  assert.ok(none.some((w: string) => w.includes("人の入力")), "読めない入力の時刻も空いていないと読む");
});

test("空いている時の点検: 会話の記録が 1 本も読めなければ、空いていないと読む（Claude を使わない機械だけ旗で外す）", async () => {
  const d = tmp("np");
  const none = await patched({ ...IDLE }, { PROJECTS: d, NO_CLAUDE: false }, () => mi.idle_reasons({ start: false, hour: 12 }));
  const noc = await patched({ ...IDLE }, { PROJECTS: d, NO_CLAUDE: true }, () => mi.idle_reasons({ start: false, hour: 12 }));
  assert.ok(none.some((w: string) => w.includes("読めない")), JSON.stringify(none));
  assert.deepEqual(noc, []);
});

test("空いている時の点検: 他の変異試験の印を正しく読む（生きている PID と読めない印は走行中、死んだ PID は数えない）", async () => {
  const d = tmp("mr");
  writeFileSync(join(d, "mutation-run-alive.txt"), `/r\n${process.pid}\n`);
  writeFileSync(join(d, "mutation-run-dead.txt"), `/r\n${deadPid()}\n`);
  writeFileSync(join(d, "mutation-run-bad.txt"), "garbage");
  const runs = await patched({ state_dir: () => d }, {}, () => mi.other_runs().map((p: string) => p.slice(d.length + 1)).sort());
  assert.deepEqual(runs, ["mutation-run-alive.txt", "mutation-run-bad.txt"]);
});

test("空いている時の点検: **印より後に始まった過程の番号は、使い回しで走行に数えない**（2026-12-05。12-01 に残った印で約 9 時間止まった）", async () => {
  const d = tmp("mr2");
  const f = join(d, "mutation-run-reused.txt");
  writeFileSync(f, `/r\n${process.pid}\n`);
  const t = Date.now() / 1000 - 30 * 86400;   // the mark is 30 days old; this process is younger / 印は 30 日前、この過程はもっと若い
  utimesSync(f, t, t);
  const runs = await patched({ state_dir: () => d }, {}, () => mi.other_runs());
  assert.deepEqual(runs, []);
});

test("空いている時の点検: **ほかの利用者の過程でも、印より後に始まった番号は走行に数えない**（2026-12-25。朝から昼まで止まった）", async () => {
  //   PID 1 belongs to root, so a signal to it is refused (EPERM) / PID 1 は root の過程なので、合図は断られる（EPERM）
  const d = tmp("mr3");
  const old = join(d, "mutation-run-old.txt");
  writeFileSync(old, "/r\n1\n");
  const t = Date.now() / 1000 - 3650 * 86400;   // the mark is ten years old; PID 1 is younger / 印は 10 年前、PID 1 はもっと若い
  utimesSync(old, t, t);
  writeFileSync(join(d, "mutation-run-new.txt"), "/r\n1\n");   // older than its mark: still a run / 印より古い過程は、いまも走行と数える
  const runs = await patched({ state_dir: () => d }, {}, () => mi.other_runs().map((p: string) => p.slice(d.length + 1)));
  assert.deepEqual(runs, ["mutation-run-new.txt"]);
});

test("空いている時の点検: **他の走行の印で 4 時間止まり続けたら、知らせ先ごとに便を 1 通書く**（続く間は 1 回。印が消えたら台帳から消す）", async () => {
  const d = tmp("st");
  mkdirSync(join(d, "ho"), { recursive: true });
  writeFileSync(join(d, "ho", "parties.json"), JSON.stringify({ parties: ["ratchet", "idle"], alerts_to: ["ratchet"] }));
  const c = { HANDOFF_DIR: join(d, "ho"), ROSTER: join(d, "ho", "parties.json") };
  const mark = join(d, "mutation-run-x.txt");
  writeFileSync(mark, `/r\n12345\n`);
  await patched({}, c, () => {
    const led: Record<string, any> = {};
    const t0 = 1_800_000_000;
    const letters = () => readdirSync(c.HANDOFF_DIR).filter((x) => x.endsWith(".md"));
    assert.equal(mi.stall_check(led, [mark], t0), true, "最初の起動で始まりを残す");
    assert.equal(mi.stall_check(led, [mark], t0 + mi.STALL_SEC - 60), false, "4 時間前は書かない");
    assert.deepEqual(letters(), []);
    assert.equal(mi.stall_check(led, [mark], t0 + mi.STALL_SEC + 60), true);
    const got = letters();
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.ok(got[0].includes("-to-ratchet-") && readFileSync(join(c.HANDOFF_DIR, got[0]), "utf8").includes(mark), got[0]);
    assert.equal(mi.stall_check(led, [mark], t0 + 2 * mi.STALL_SEC), false, "続く間は 2 通目を書かない");
    assert.equal(letters().length, 1);
    assert.equal(mi.stall_check(led, [], t0 + 3 * mi.STALL_SEC), true);
    assert.equal(Object.hasOwn(led, "stall"), false, "印が消えたら台帳から消す");
  });
});

test("空いている時の点検: **毎朝の記録集めの記録が 30 時間書かれなければ、知らせ先ごとに便を 1 通書く**（続く間 1 回。書かれたら台帳から消す。記録が無い機械と起きて間もない機械では書かない）", async () => {
  const d = tmp("cq");
  mkdirSync(join(d, "ho"), { recursive: true });
  writeFileSync(join(d, "ho", "parties.json"), JSON.stringify({ parties: ["ratchet", "idle"], alerts_to: ["ratchet"] }));
  const log = join(d, "collect.log");
  const c = { HANDOFF_DIR: join(d, "ho"), ROSTER: join(d, "ho", "parties.json"), COLLECT_LOG: log };
  await patched({}, c, () => {
    const led: Record<string, any> = {};
    const letters = () => readdirSync(c.HANDOFF_DIR).filter((x) => x.endsWith(".md"));
    assert.equal(mi.collect_quiet(led, 1_800_000_000, null), false, "記録が無い機械では書かない");
    writeFileSync(log, "{}\n");
    const m = statSync(log).mtimeMs / 1000;
    assert.equal(mi.collect_quiet(led, m + mi.COLLECT_QUIET_SEC - 60, null), false, "30 時間前は書かない");
    assert.equal(mi.collect_quiet(led, m + mi.COLLECT_QUIET_SEC + 60, mi.COLLECT_QUIET_SEC - 60), false, "起きて間もない");
    assert.deepEqual(letters(), []);
    assert.equal(mi.collect_quiet(led, m + mi.COLLECT_QUIET_SEC + 60, null), true);
    const got = letters();
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.ok(got[0].includes("-idle-to-ratchet-毎朝の記録集めが止まっている-") && readFileSync(join(c.HANDOFF_DIR, got[0]), "utf8").includes(log), got[0]);
    assert.equal(mi.collect_quiet(led, m + 2 * mi.COLLECT_QUIET_SEC, null), false, "続く間は 2 通目を書かない");
    assert.equal(letters().length, 1);
    assert.equal(mi.collect_quiet(led, m + 60, null), true);
    assert.equal(Object.hasOwn(led, "collect_quiet"), false, "書かれたら台帳から消す");
  });
});

test("空いている時の点検: 変異試験の印の置き場は、門（lib/gate.mts の stateDir）と同じ式", () => {
  const xdg = tmp("xdg");
  const gate = (env: Record<string, string | undefined>): string => spawnSync(process.execPath, ["--input-type=module", "-e",
    "const g = await import(process.argv[2]); process.stdout.write(g.stateDir())", "_",
    pathToFileURL(join(PLUGIN, "hooks", "lib", "gate.mts")).href], { env: childEnv(env), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000 }).stdout;
  const saved = [process.env.MAYNAE_STATE_DIR, process.env.XDG_STATE_HOME];
  try {
    for (const v of [undefined, "/tmp/ratchet-sd-probe"]) {
      if (v === undefined) delete process.env.MAYNAE_STATE_DIR; else process.env.MAYNAE_STATE_DIR = v;
      process.env.XDG_STATE_HOME = xdg;
      const mine = mi.state_dir();
      assert.equal(mine, gate({ MAYNAE_STATE_DIR: v, XDG_STATE_HOME: xdg }));
      assert.equal(mine, v ?? join(xdg, "ratchet"));
    }
  } finally {
    if (saved[0] === undefined) delete process.env.MAYNAE_STATE_DIR; else process.env.MAYNAE_STATE_DIR = saved[0];
    if (saved[1] === undefined) delete process.env.XDG_STATE_HOME; else process.env.XDG_STATE_HOME = saved[1];
  }
});

// ---------------------------------------------------------------- stopping / 止める
test("空いている時の点検: 止めるときは子の群れごと止め、孫を残さない", async () => {
  const p = spawn("sh", ["-c", "sleep 300 & sleep 300 & wait"], { detached: true, stdio: "ignore" });
  await sleep(500);
  await mi.stop_group(p);
  let left = true;
  for (let i = 0; i < 50 && left; i++) { left = groupAlive(p.pid!); if (left) await sleep(100); }
  if (left) process.kill(-p.pid!, "SIGKILL");
  assert.equal(left, false);
});

test("空いている時の点検: SIGTERM で止まらない群れは、猶予の後に走らせ役の組を止めてから KILL する", async () => {
  const p = spawn("sh", ["-c", "trap '' TERM; sleep 300 & wait"], { detached: true, stdio: "ignore" });
  await sleep(500);
  //   The order is seen through process.kill (the exit event of a KILLed child arrives later, so "still alive" cannot tell it)
  //   順は process.kill ごしに見る（KILL した子の exit の知らせは後から来るので、「まだ生きている」では見分けられない）
  const events: unknown[] = [];
  const gone = new Promise<void>((r) => p.once("exit", () => r()));
  const realKill = process.kill;
  process.kill = ((pid: number, sig?: string | number) => { events.push([pid, sig]); return realKill.call(process, pid, sig); }) as typeof process.kill;
  try {
    await patched({ kill_listed_groups: (o: number) => { events.push(["listed", o]); return 0; } }, { GRACE: 1 }, () => mi.stop_group(p));
  } finally { process.kill = realKill; }
  await Promise.race([gone, sleep(5000)]);
  let left = true;
  for (let i = 0; i < 50 && left; i++) { left = groupAlive(p.pid!); if (left) await sleep(100); }
  if (left) process.kill(-p.pid!, "SIGKILL");
  assert.deepEqual(events, [[-p.pid!, "SIGTERM"], ["listed", p.pid], [-p.pid!, "SIGKILL"]], "猶予の後、KILL の前に、その入口の組を止める");
  assert.equal(p.signalCode, "SIGKILL");
  assert.equal(left, false);
});

test("空いている時の点検: 群れごとの KILL の後に、入口が書いた走らせ役の組も止める（走らせ役は別の組なので、群れへの KILL が届かない）", async () => {
  const repo = tmp("kg"), state = tmp("kg-state"), priv = tmp("kg-tmp");
  const started = join(repo, "started"), done = join(repo, "finished");
  writeFileSync(join(repo, "app.txt"), "VALUE=1\n");
  mkdirSync(join(repo, ".ratchet-ledger"));
  const files: [string, unknown][] = [["target.json", { name: "kg" }],
    ["runners.json", { slow: { cmd: ["bash", "-c", `touch ${started}; sleep 6; touch ${done}`], timeout_s: 30, output: "jsonl" } }],
    ["tests.json", { "TST-1": { name: "x", runner: "slow" } }],
    ["mutations.json", [{ file: "app.txt", find: "VALUE=1", replace: "VALUE=2", expect_red: ["TST-1"], why: "w", by: "t" }]]];
  for (const [f, x] of files) writeFileSync(join(repo, ".ratchet-ledger", f), JSON.stringify(x));
  spawnSync("git", ["-C", repo, "init", "-q"]);
  const p = spawn(process.execPath, [join(TOOLS, RUNNER), "--repo", repo, "--no-record", "--no-anchors", "0"],
    { env: childEnv({ MAYNAE_STATE_DIR: state, TMPDIR: priv }), detached: true, stdio: "ignore" });
  const gone = new Promise<void>((r) => p.once("exit", () => r()));
  for (let i = 0; i < 100 && !existsSync(started); i++) await sleep(100);
  const up = existsSync(started);
  process.kill(-p.pid!, "SIGKILL");
  await gone;
  const n = await patched({ state_dir: () => state }, {}, () => mi.kill_listed_groups(p.pid!));
  const leftFiles = readdirSync(state).filter((f) => f.startsWith("mutation-groups-"));
  await sleep(7000);
  assert.ok(up, "走らせ役が起動した");
  assert.ok(n >= 1, `止めた組=${n}`);
  assert.deepEqual(leftFiles, []);
  assert.equal(existsSync(done), false, "走らせ役が走り切らない");
});

test("空いている時の点検: 組の file より後に始まった過程の組は止めない（番号が振り直された別の群れを止めすぎない）", async () => {
  const state = tmp("ry");
  const p = spawn("sleep", ["30"], { detached: true, stdio: "ignore" });
  try {
    const f = join(state, "mutation-groups-generic-x-1.txt");
    writeFileSync(f, `${deadPid()}\n${p.pid}\n`);
    const t = Date.now() / 1000 - 3600;
    utimesSync(f, t, t);                       // written an hour ago, before the group started / 1 時間前に書いた
    const n = await patched({ state_dir: () => state }, {}, () => mi.kill_listed_groups());
    await sleep(300);
    assert.equal(n, 0);
    assert.ok(p.exitCode === null && p.signalCode === null && alive(p.pid!), "別の群れが生きている");
  } finally { try { p.kill("SIGKILL"); } catch { /* gone */ } }
});

// ---------------------------------------------------------------- the lock / 錠
test("空いている時の点検: 点検どうしの錠を、走行の間ずっと持つ（2 本目は錠を取れない。いまの OS の形）", async () => {
  const d = tmp("lk");
  const [l1, l2] = await patched({}, { STATE: d }, () => [mi.take_lock(), mi.take_lock()]);
  try {
    assert.notEqual(l1, null);
    assert.equal(l2, null);
  } finally { l1?.close(); l2?.close(); }
  const l3 = await patched({}, { STATE: d }, () => mi.take_lock());
  assert.notEqual(l3, null, "閉じた後は取れる");
  l3?.close();
  //   The macOS flags are seen on every OS: a run on Linux takes the other lock and never opens with them /
  //   macOS の旗は、どの OS の走行でも見る。Linux の走行は別の錠を取り、この旗では開かない
  assert.equal(mi.MAC_LOCK_FLAGS & 0x20, 0x20, "macOS の錠の旗（O_EXLOCK）を持つ");
});

test("空いている時の点検: macOS 以外の錠（lock.pid）も 2 本目を止め、死んだ持ち主の錠は引き継ぐ（GitHub の CI の Linux の形）", async () => {
  const d = tmp("lkx");
  const desc = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { ...desc, value: "linux" });
  try {
    const [l1, l2] = await patched({}, { STATE: d }, () => [mi.take_lock(), mi.take_lock()]);
    assert.notEqual(l1, null);
    assert.equal(l2, null);
    assert.equal(readFileSync(join(d, "lock.pid"), "utf8"), String(process.pid));
    assert.ok(!existsSync(join(d, "lock")), "macOS の錠の file は作らない");
    l1!.close();
    assert.ok(!existsSync(join(d, "lock.pid")), "閉じたら消す");
    writeFileSync(join(d, "lock.pid"), String(deadPid()));
    const l3 = await patched({}, { STATE: d }, () => mi.take_lock());
    assert.notEqual(l3, null, "死んだ持ち主の錠は引き継ぐ");
    assert.equal(readFileSync(join(d, "lock.pid"), "utf8"), String(process.pid));
    l3!.close();
    //   2026-11-11 review: an empty lock.pid (an owner between create and write, under the old form) is not taken over, and the
    //   private files used on the way are not left behind / 空の lock.pid は引き取らない・途中で使う自分だけの file を残さない
    writeFileSync(join(d, "lock.pid"), "");
    const l4 = await patched({}, { STATE: d }, () => mi.take_lock());
    assert.equal(l4, null, "空の lock.pid では錠を取らない");
    assert.equal(readFileSync(join(d, "lock.pid"), "utf8"), "", "持ち主の file を消さない");
    assert.deepEqual(readdirSync(d).filter((n) => n.startsWith("lock.pid.")), [], "途中の file を残さない");
  } finally { Object.defineProperty(process, "platform", desc); }
});

// ---------------------------------------------------------------- alerts / 知らせ
//   The parent's name carries PRM-76's words: the contract test reads only the top-level names, so the promise is found through the parent
//   親の名に PRM-76 の字を入れる（契約試験は字下げの無い名前だけを読むので、約束は親の名で当たる）
test("空いている時の点検: 赤くならない的の便・読んだかの確かめ・会話の始めに、まだ読まれていない知らせの便を出す・空いていない回の位置", async (t) => {
  const d = tmp("ni");
  for (const x of ["ho", "pr/projX", "st"]) mkdirSync(join(d, x), { recursive: true });
  writeFileSync(join(d, "ho", "parties.json"), JSON.stringify({ parties: ["ratchet", "ratchetreview", "idle"],
    who: { ratchet: "projX", ratchetreview: "projY" }, alerts_to: ["ratchet", "Bad Name"] }));
  const c = { HANDOFF_DIR: join(d, "ho"), ROSTER: join(d, "ho", "parties.json"), PROJECTS: join(d, "pr"), STATE: join(d, "st"),
    LEDGER: join(d, "st", "ledger.json") };
  await patched({}, c, async () => {
    const al: Record<string, any> = { at: Date.now() / 1000 - 5, head: "abcdef1234567890", targets: { k1: "not_red" } };
    al.letters = mi.notify(al);
    const again = mi.notify(al);
    const files = readdirSync(c.HANDOFF_DIR).filter((x) => x.endsWith(".md")).sort();
    await t.test("空いている時の点検: 赤くならない的が出たら、名簿の alerts_to の宛先へ便を書く（名前の形に合わない宛先は外す。同じ名前の便は上書きしない）", () => {
      assert.deepEqual(al.letters.map((x: Record<string, unknown>) => x.to), ["ratchet"]);
      assert.equal(files.length, 1);
      assert.deepEqual(again, []);
      assert.equal(files[0], al.letters[0].name);
      assert.ok(files[0].includes("-idle-to-ratchet-"));
    });
    const name = al.letters[0].name as string;
    const log = join(d, "pr", "projX", "a.jsonl");
    const ts = new Date().toISOString().replace(/\.\d{3}Z$/u, "");
    writeFileSync(log, JSON.stringify({ timestamp: ts, message: { content: [{ type: "text", text: name + " は tool_use で開く" }] } }) + "\n");
    const r0 = mi.mark_read({ alerts: [al] });
    appendFileSync(log, JSON.stringify({ timestamp: ts, message: { content: [
      { type: "tool_use", name: "Read", input: { file_path: join(c.HANDOFF_DIR, name) } }] } }) + "\n");
    const r1 = mi.mark_read({ alerts: [al] });
    await t.test("空いている時の点検: 知らせの便は、宛先の会話の記録が道具で触れたときだけ「読んだ」にする（本文で名前に触れただけは数えない）", () => {
      assert.deepEqual(r0, []);
      assert.deepEqual(r1, [name]);
      assert.ok(al.letters[0].read_at);
    });
    const sz = statSync(log).size;
    const l2: Record<string, unknown> = { to: "ratchet", name, read_at: null, scanned: { "a.jsonl": sz } };
    const r2 = mi.mark_read({ alerts: [{ ...al, letters: [l2] }] });
    const l3: Record<string, unknown> = { to: "ratchet", name, read_at: null };
    const r3 = mi.mark_read({ alerts: [{ ...al, letters: [l3] }] });
    await t.test("空いている時の点検: 知らせの便を確かめるとき、会話の記録は前に読み終えた所から先だけ読む", () => {
      assert.deepEqual(r2, []);
      assert.deepEqual(l2.scanned, { "a.jsonl": sz });
      assert.deepEqual(r3, [name]);
      assert.deepEqual(l3.scanned, { "a.jsonl": sz });
    });
    let said = "";
    await patched({ write: (s: string) => { said += s; } }, {}, () => mi.say("  試し"));
    await t.test("空いている時の点検: 記録の各行の先頭に時刻を付ける", () => {
      assert.match(said, /^\d\d-\d\d \d\d:\d\d 試し\n$/u);
    });
    //   The session-start gate reads the ledger only (peer-guard.mts idleNotice) / 会話の始めの門。台帳を読むだけ
    const gst = tmp("ni-gate"), emptyHo = tmp("ni-ho");
    const ss = (folder: string): string => spawnSync(process.execPath, [join(PLUGIN, "hooks", "idle-note.mts")], {
      input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: "T-ni",
        transcript_path: join(d, "pr", folder, "x.jsonl"), cwd: d }),
      env: childEnv({ MAYNAE_GUARD_LOG: join(gst, "g.jsonl"), MAYNAE_GATE_DIR: join(gst, "gate"), MAYNAE_BLIND_DIR: join(gst, "blind"),
        XDG_STATE_HOME: gst, MAYNAE_STATE_DIR: join(gst, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN, HANDOFF_DIR: c.HANDOFF_DIR,
        HANDOFF_ROSTER: c.ROSTER, MAYNAE_IDLE_STATE: c.STATE, MAYNAE_LANG: "ja", MAYNAE_HANDOFF_DIR: emptyHo }),
      encoding: "utf8", timeout: 60000 }).stdout;
    const never = ss("projX"), neverOther = ss("projY");
    writeFileSync(c.LEDGER, JSON.stringify({ alerts: [{ ...al, letters: [{ ...al.letters[0], read_at: null }] }] }));
    const unread = ss("projX"), other = ss("projY");
    writeFileSync(c.LEDGER, JSON.stringify({ alerts: [al] }));
    const read = ss("projX");
    await t.test("空いている時の点検: 会話の始めに、まだ読まれていない知らせの便を出す（知らせ先のセッションだけ。読まれたら出さない。台帳が無ければ「まだ一度も回っていない」）", () => {
      assert.ok(never.includes("まだ一度も回っていません"), never.slice(0, 200));
      assert.ok(unread.includes(name) && unread.includes("まだ読まれていません"), unread.slice(0, 200));
      assert.equal(other.trim(), "");
      assert.equal(neverOther.trim(), "");
      assert.equal(read.trim(), "");
    });
    //   Through main's "not idle" exit, with the real lock, ledger and mark_read / main の「空いていない」で抜ける道（錠・台帳・mark_read は本物）
    writeFileSync(c.LEDGER, JSON.stringify({ alerts: [{ ...al, letters: [{ to: "ratchet", name, read_at: null }] }] }));
    writeFileSync(log, JSON.stringify({ timestamp: ts, message: { content: [{ type: "text", text: name }] } }) + "\n");
    const rc = await patched({ idle_reasons: () => ["試しの忙しさ"], write: () => {} }, {}, () => mi.main([]));
    const afterL = JSON.parse(readFileSync(c.LEDGER, "utf8")).alerts[0].letters[0];
    await t.test("空いている時の点検: 空いていない回にも、知らせの便を読み終えた位置を台帳に残す", () => {
      assert.equal(rc, 0);
      assert.deepEqual(afterL.scanned, { "a.jsonl": statSync(log).size });
      assert.ok(!afterL.read_at);
    });
  });
});

// ---------------------------------------------------------------- main's order / main の順
test("空いている時の点検: 丸ごとの確かめを終えた後も、束 1 を始める前に空いているかを見直す（手元 CI と重ならない）", async () => {
  const calls = { idle: 0, run: 0, pick: 0 };
  const r = await runMain([], {
    idle_reasons: () => (++calls.idle === 1 ? [] : ["他の変異試験が走っている"]), sliced_new_due: () => ["k1"],
    run_batch: async (keys: string[]) => { calls.run++; return [Object.fromEntries(keys.map((k) => [k, "red"])), {}]; },
    pick: () => { calls.pick++; return []; },
  });
  assert.equal(r.rc, 0);
  assert.deepEqual(calls, { idle: 2, run: 1, pick: 0 });
  assert.ok(r.out.includes("空いていなくなったので止める"), r.out.slice(-200));
});

test("空いている時の点検: --force で起こした回は、丸ごとの確かめの後の束 1 の前には空いているかを見直さない", async () => {
  const calls = { idle: 0, run: 0, pick: 0 };
  const r = await runMain(["--force"], {
    idle_reasons: () => (++calls.idle === 1 ? [] : ["他の変異試験が走っている"]), sliced_new_due: () => ["k1"],
    run_batch: async (keys: string[]) => { calls.run++; return [Object.fromEntries(keys.map((k) => [k, "red"])), {}]; },
    pick: () => { calls.pick++; return []; },
  });
  assert.equal(r.rc, 0);
  assert.deepEqual(calls, { idle: 1, run: 1, pick: 1 });
  assert.ok(!r.out.includes("空いていなくなったので止める"));
});

test("空いている時の点検: 束を選ぶとき、鍵を名指しした持ち越しの行の鍵を先に当てる鍵として渡す（器の行の鍵は渡さない）", async () => {
  const got: { first?: string[]; due?: string[] } = {};
  const rows = [{ keys: ["n"] }, { keys: "all" }];
  const dueKeys = (d: { rows: Record<string, any>[] }, all: string[]) =>
    new Set(d.rows.flatMap((r) => (r.keys === "all" ? all : r.keys)));
  await runMain(["--force"], {
    all_keys: async () => ["n", "k1"],
    pick: (_k: string[], _l: unknown, _n: number, due: Iterable<string>, _h: string, first: Iterable<string>) => {
      got.first = [...first].sort(); got.due = [...due].sort(); return [];
    },
    defer: { load: () => ({ rows }), save: () => {}, merged_rows: (_t: string, d: { rows: unknown[] }) => d.rows, due_keys: dueKeys,
      settle: (_t: string, d: unknown) => [d, 0, 0] },
  });
  assert.deepEqual(got, { first: ["n"], due: ["k1", "n"] });
});

test("空いている時の点検: 持ち越しの的を先に当てる（残りは古い順）", () => {
  assert.deepEqual(mi.pick(["a", "b", "c"], { targets: { a: { at: 5 }, b: { at: 1 }, c: { at: 9 } } }, 2, new Set(["c"])), ["c", "b"]);
});

test("空いている時の点検: 持ち越しの中では、鍵を名指しした行（土台の行）の鍵を先に当てる", () => {
  assert.deepEqual(mi.pick(["a", "b", "c"], { targets: { a: { at: 5 }, b: { at: 1 }, c: { at: 9 } } }, 2, new Set(["a", "c"]), null,
    new Set(["c"])), ["c", "a"]);
});

// ---------------------------------------------------------------- the blocked list / 止めている一覧
test("空いている時の点検: 止めている一覧（同じ版のうちは当て直さない・版の数を持つ・判定できたら外す・決まった版数で 1 回だけ知らせる）", async (t) => {
  const led: Record<string, any> = {};
  mi.record(led, ["a", "b"], { a: "unjudged", b: "red" }, "h1", 1, { a: "baseline_not_pass" });
  const same = mi.pick(["a", "b", "c"], led, 3, [], "h1");
  const neu = mi.pick(["a", "b", "c"], led, 3, [], "h2");
  mi.record(led, ["a"], { a: "unjudged" }, "h1", 2, { a: "baseline_not_pass" });
  const nSame = led.blocked?.a?.n;
  mi.record(led, ["a"], { a: "died" }, "h2", 3, {});
  mi.record(led, ["a"], { a: "died" }, "h3", 4, {});
  const n3 = led.blocked?.a?.n;
  const al1 = mi.streak_alerts(led, ["a"]);
  const al2 = mi.streak_alerts(led, ["a"]);
  mi.record(led, ["a"], { a: "red" }, "h4", 5, {});
  await t.test("空いている時の点検: 判定できなかった的は、同じ版のうちは当て直さない（版が変わったら当て直す）", () => {
    assert.ok(!same.includes("a") && neu.includes("a"), `同じ版=${same} ／ 新しい版=${neu}`);
  });
  await t.test("空いている時の点検: 止めている一覧は、理由の鍵と続けて判定できなかった版の数を持ち、判定できたら外す", () => {
    assert.equal(nSame, 1);
    assert.equal(n3, 3);
    assert.ok(!("a" in (led.blocked ?? {})));
    assert.equal(led.targets?.a?.result, "red");
  });
  await t.test(`空いている時の点検: 続けて判定できない的は、決まった版数（${C.BLOCKED_STREAK}）で 1 回だけ知らせる`, () => {
    assert.deepEqual(Object.keys(al1), ["a"]);
    assert.deepEqual(al2, {});
  });
});

// ---------------------------------------------------------------- the deferral ledger / 持ち越しの台帳
test("持ち越しの台帳", async (t) => {
  const dir = tmp("md");
  const saved = process.env.MAYNAE_IDLE_STATE;
  process.env.MAYNAE_IDLE_STATE = dir;
  try {
    md.add("b1", "c1", ["k1"], "w", 1);
    md.add("b1", "c2", ["k2", "k3"], "w", 2);
    md.add("b2", "c3", [], "w", 3);
    const rows = md.load().rows;
    //   Rows dropped at step 1 (commit / keys) also carry a time, or step 2 (the time) would drop them and hide step 1
    //   1 段目で捨てる行にも時刻を持たせる（無いと 2 段目でも捨てられ、1 段目を外す的が赤くならない）
    writeFileSync(md.path(), JSON.stringify({ rows: ["x", { commit: 5, keys: [], at: 1 }, { commit: "c", keys: "x", at: 1 },
      { commit: "c", keys: ["k"], at: 1 }, { commit: "c", keys: ["k2"], at: "壊れた時刻" }, { commit: "c", keys: ["k3"], at: true },
      { commit: "c", keys: ["k4"] }] }));
    const bad = md.load();
    md.save({ rows });
    await t.test("持ち越しの台帳: 同じ枝の行は最新の 1 行に置き換え、空の持ち越しは積まない", () => {
      assert.equal(rows.length, 1);
      assert.equal(rows[0].commit, "c2");
      assert.deepEqual(rows[0].keys, ["k2", "k3"]);
    });
    await t.test("持ち越しの台帳: 形の合わない行は読むときに捨て、捨てた数を持つ（時刻が数でない行・時刻の欄が無い行も捨てる）", () => {
      assert.deepEqual(bad.rows.map((r) => r.keys), [["k"]]);
      assert.equal(bad.dropped, 6);
    });

    //   Version-based tidying: A (main before the merge) → branch B → merge M; a dead branch C
    //   片づけは版で見る: A（マージ前の main）→ 枝に B → M（マージ）。捨てた枝 C
    const g = tmp("mdg");
    const ge = childEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
    const git = (args: string[], extra: Record<string, string> = {}): string =>
      spawnSync("git", ["-C", g, ...args], { env: { ...ge, ...extra }, encoding: "utf8" }).stdout.trim();
    spawnSync("git", ["init", "-q", "-b", "main", g], { env: ge });
    const commit = (f: string, m: string): string => { writeFileSync(join(g, f), f); git(["add", "-A"]); git(["commit", "-q", "-m", m]); return git(["rev-parse", "HEAD"]); };
    const A = commit("a", "A");
    git(["checkout", "-q", "-b", "pr"]);
    const B = commit("b", "B");
    git(["checkout", "-q", "main"]);
    git(["checkout", "-q", "-b", "dead"]);
    const Cc = commit("c", "C");
    git(["checkout", "-q", "main"]);
    const day = Math.trunc(Date.now() / 1000) - 86400;
    git(["merge", "-q", "--no-ff", "-m", "M", "pr"], { GIT_COMMITTER_DATE: `${day} +0000`, GIT_AUTHOR_DATE: `${day} +0000` });
    const Mm = git(["rev-parse", "HEAD"]);
    const gled = { k1: { at: 200, head: A }, k2: { at: 200, head: Mm } };
    const d = { rows: [{ branch: "pr", commit: B, keys: ["k1", "k2", "gone"], at: 100 }, { branch: "dead", commit: Cc, keys: ["k1"], at: 0 },
      { branch: "new", commit: Cc, keys: ["k1"], at: 10 ** 10 - 100 }] };
    const [afterD, , ab] = md.settle(g, structuredClone(d), ["k1", "k2"], gled, Mm, 10 ** 10);
    const due = md.due_keys({ rows: [d.rows[0]] }, ["k1", "k2"], gled, g);
    const all = md.due_keys({ rows: [{ commit: B, keys: "all", at: 100 }] }, ["k1", "k2", "k3"], gled, g);
    const mt = md.merged_at(g, B, Mm);
    const mr = md.merged_rows(g, structuredClone(d), Mm).map((r) => r.branch);
    await t.test("持ち越しの台帳: main に入った行だけを返す（マージされていない枝・捨てた枝の行は理由にしない）", () => {
      assert.deepEqual(mr, ["pr"]);
    });
    await t.test("持ち越しの台帳: main に入った行は、その中身を含む版で当てた鍵と台帳に無い鍵を外し、マージされない行は 30 日で捨てる", () => {
      assert.deepEqual(afterD.rows.map((r) => r.branch), ["pr", "new"]);
      assert.deepEqual(afterD.rows[0].keys, ["k1"]);
      assert.equal(ab, 1);
    });
    await t.test("持ち越しの台帳: マージ前の版で当てた結果では、持ち越しを当て終えたことにしない", () => {
      assert.deepEqual([...due], ["k1"]);
      assert.deepEqual([...all].sort(), ["k1", "k3"]);
    });
    await t.test("持ち越しの台帳: main に入った時刻を、マージの commit から取る", () => {
      assert.ok(mt !== null && Math.abs(mt - day) < 5, `入った時刻=${mt} ／ マージ=${day}`);
    });
  } finally {
    if (saved === undefined) delete process.env.MAYNAE_IDLE_STATE; else process.env.MAYNAE_IDLE_STATE = saved;
  }
});

test("持ち越しの台帳: 置き場の式は 1 か所（点検の器・持ち越しの台帳・push-guard が同じ置き場を見る）", () => {
  //   push-guard's idleStateDir and the ledger's idle_state_dir, run as a child under 4 values of MAYNAE_IDLE_STATE. The default path is
  //   compared as a string too (both share one formula by import, so comparing them alone cannot turn red)
  //   変数が在る・無い・空・`~` で始まるの 4 通り。既定の道は字でも比べる（import で式を共有するので、2 つを比べるだけでは赤にならない）
  const home = tmp("md-home"), dir = tmp("md-dir");
  const both = (val: string | undefined): [string, string] => JSON.parse(spawnSync(process.execPath, ["--input-type=module", "-e",
    "const a = await import(process.argv[2]); const b = await import(process.argv[3]); "
    + "process.stdout.write(JSON.stringify([a.idleStateDir(), b.idle_state_dir()]))", "_",
    pathToFileURL(join(PLUGIN, "hooks", "defer-guard.mts")).href, pathToFileURL(join(PLUGIN, "scripts", "mutation_defer.mts")).href],
  { env: childEnv({ HOME: home, MAYNAE_IDLE_STATE: val }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 }).stdout);
  const want = [dir, join(home, ".local", "state", "ratchet-idle"), join(home, ".local", "state", "ratchet-idle"), join(home, "idle-x")];
  const got = [dir, undefined, "", "~/idle-x"].map(both);
  assert.deepEqual(got, want.map((w) => [w, w]));
  assert.equal(C.STATE, join(ROOT, "idle"), "点検の置き場は台帳の式から");
  assert.equal(C.LEDGER, join(ROOT, "idle", "ledger.json"));
  for (const f of ["mutation_idle.mts", "mutation_defer.mts"]) {
    assert.ok(!readFileSync(join(PLUGIN, "scripts", f), "utf8").includes("MAYNAE_IDLE_STATE"), `${f} が式を自分で持たない`);
  }
});

// ---------------------------------------------------------------- the TS entry the check starts / 点検が起こす TS の入口
const TSB = readFileSync(join(TOOLS, RUNNER), "utf8");
test("変異の器: SIGTERM でも後始末（印・写し）を通す（空いている時の点検は群れごと SIGTERM で止める）", () => {
  assert.ok(TSB.includes('for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => process.exit(128 + SIGNO[sig]));'));
  assert.ok(TSB.includes('process.on("exit", () => { abortCurrent(); unmark(); });'));
  assert.deepEqual(mi.batch_command("k", "r", true).cmd.slice(3, 5), ["node", join(C.TREE, "tools", RUNNER)],
    "点検は TS の入口を直に起こす（SIGTERM が入口に直接届く）");
});

test("変異の器: 的ごとの判定の file は、全部当て終えた後にだけ書く", () => {
  const a = TSB.indexOf("await Promise.all(");
  assert.ok(0 < a && a < TSB.indexOf("if (resultJson) {"));
  assert.ok(TSB.includes("renameSync(tmp, resultJson);"));
});

test("空いている時の点検: 空いている時の起動では、束の前にモデルの測り直しを 1 回呼ぶ。--force・--deferred・空いていない時は呼ばず、測り直しが失敗しても束は走る", async () => {
  let n = 0, batches = 0;
  const over = (fail = false) => ({
    model_review: () => { n++; if (fail) throw new Error("試しの失敗"); return []; },
    pick: () => ["k1"], run_batch: async (keys: string[]) => { batches++; return [Object.fromEntries(keys.map((k) => [k, "red"])), {}]; },
  });
  await runMain(["--max-batches", "1"], over());
  assert.equal(n, 1, "空いている時の起動で 1 回");
  n = 0;
  await runMain(["--force"], over());
  assert.equal(n, 0, "--force では呼ばない");
  await runMain(["--deferred"], over());
  assert.equal(n, 0, "--deferred では呼ばない");
  await runMain([], { ...over(), idle_reasons: () => ["試しの忙しさ"] });
  assert.equal(n, 0, "空いていない時は呼ばない");
  batches = 0;
  const r = await runMain(["--max-batches", "1"], over(true));
  assert.equal(n, 1);
  assert.equal(r.rc, 0);
  assert.match(r.out, /モデルの測り直しが失敗した: Error: 試しの失敗/);
  assert.ok(batches >= 1, "失敗しても束は走る");
});

// ---------------------------------------------------------------- other repos' ledgers / ほかの repo の台帳（2026-12-12）
test("空いている時の点検: ほかの repo の指定を「名前=remote」で読み、置き場の下に repo ごとの複製・台帳・土台の控えを置く（読めない語は飛ばす・空なら無い）", () => {
  const os = mi.others("maynae=https://example.invalid/m.git  bad Bad=x z=");
  assert.deepEqual(os.map((o: any) => [o.name, o.remote]), [["maynae", "https://example.invalid/m.git"]]);
  const d = join(C.STATE, "other", "maynae");
  assert.deepEqual([os[0].tree, os[0].ledger, os[0].baseCache], [join(d, "tree"), join(d, "ledger.json"), join(d, "base-cache.json")]);
  assert.deepEqual(mi.others(""), []);
  assert.match(C.OTHERS, /^maynae=https:\/\/github\.com\/son-risa\/maynae\.git$/u, "既定は maynae");
});

test("空いている時の点検: ほかの repo の鍵は .vicara/ledger/mutations.json の key を読み、束はその複製と台帳に当てる（短い台本はその repo の宣言に任せる）", () => {
  const tree = tmp("other");
  mkdirSync(join(tree, ".vicara", "ledger"), { recursive: true });
  writeFileSync(join(tree, ".vicara", "ledger", "mutations.json"), JSON.stringify([{ key: "a1" }, { file: "x" }, { key: "" }, { key: "b2" }]));
  assert.deepEqual(mi.other_keys(tree), ["a1", "b2"]);
  const o = { name: "m", remote: "r", tree, ledger: join(tree, "l.json"), baseCache: join(tree, "bc.json") };
  const { cmd, env } = mi.batch_command("k", "r", true, o);
  const at = (n: string) => cmd[cmd.indexOf(n) + 1];
  assert.deepEqual([at("--repo"), at("--ledger"), at("--base-cache"), env.MAYNAE_MUT_SLICE], [tree, ".vicara/ledger", o.baseCache, process.env.MAYNAE_MUT_SLICE]);
  assert.equal(cmd[cmd.indexOf("--repo") - 1], join(C.TREE, "tools", RUNNER), "器はこの点検の vicara の複製のもの");
  //   vicara's own batch is unchanged / vicara の束は変わらない
  const v = mi.batch_command("k", "r", true);
  assert.deepEqual([v.cmd[v.cmd.indexOf("--repo") + 1], v.cmd.includes("--ledger"), v.env.MAYNAE_MUT_SLICE], [C.TREE, false, undefined]);
});

test("空いている時の点検: ほかの repo と vicara が束を順に取り、ほかの repo は組を 1 つずつ表の順に回して repo の台帳に書き、組の一巡を閉じると赤にならない的を腐った的の候補に出し、知らせには repo の名前を付ける（--force・持ち越しの間・取り出せない repo・枠が空いていない時は外す）", async () => {
  const O = { name: "maynae", remote: "r", tree: "/x/tree", ledger: "/x/ledger.json", baseCache: "/x/bc.json" };
  const GS = [{ group: "守りの門", keys: ["o1", "o2"] }, { group: "合流の門", keys: ["o3"] }];
  const run = async (argv: string[], over: Record<string, unknown> = {}) => {
    //   vicara's k1 was hit long ago and never-hit o1 ties nothing: the turn, not the time, decides (12-15: vicara's undecided targets
    //   stay at 0 and maynae ran 0 times) / 順番で決める（時刻では決めない）
    const led: Record<string, any> = { targets: { k1: { at: 0 } } }, oled: Record<string, any> = {};
    const calls: [string[], string | undefined][] = [], letters: any[] = [], slices: unknown[] = [], tickets: string[] = [];
    let held = 0;
    const r = await runMain(argv, {
      others: () => [O], other_groups: () => GS, prepare_tree: (tree?: string) => (tree === O.tree ? "o".repeat(40) : "h".repeat(40)),
      load_ledger: (p?: string) => (p === O.ledger ? oled : led), pick: (keys: string[]) => keys.slice(0, 1), record: mi.record,
      next_group_batch: mi.next_group_batch,
      try_slot: (name: string) => { tickets.push(name); held += 1; return { release: () => { held -= 1; }, file: "/x/ticket" }; },
      run_batch: async (keys: string[], _h: string, _f: boolean, _s: unknown, o?: { name: string }) => {
        calls.push([keys, o?.name]);
        if (o) { slices.push(_s); assert.equal(held, 1, "ほかの repo の束は札を持って走る"); assert.equal(process.env.MAYNAE_SLOT_HELD, "/x/ticket"); }
        return [Object.fromEntries(keys.map((k) => [k, k === "o2" ? "not_red" : "red"])), {}];
      },
      notify: (al: unknown) => { letters.push(al); return []; }, pick_full: () => [], ...over,
    });
    return { r, led, oled, calls, letters, slices, tickets, held: () => held };
  };
  //   Turns: maynae, vicara, maynae, ...; maynae walks 守りの門 (o1, o2), closes it, then 合流の門 (o3) /
  //   順番: maynae・vicara・maynae…。maynae は守りの門（o1・o2）を当てて閉じ、次に合流の門（o3）
  const a = await run(["--max-batches", "6"]);
  assert.deepEqual(a.calls, [[["o1"], "maynae"], [["k1"], undefined], [["o2"], "maynae"], [["k1"], undefined], [["o3"], "maynae"], [["k1"], undefined]]);
  assert.deepEqual(a.slices, [true, true, true], "ほかの repo の束も短い台本を許す（使うかはその repo の宣言）");
  assert.deepEqual(a.tickets.filter((t) => t !== "mutation_idle vicara"), ["mutation_idle maynae 守りの門", "mutation_idle maynae 守りの門", "mutation_idle maynae 合流の門"]);
  assert.equal(a.held(), 0, "札は束の後に返す");
  assert.equal(a.oled.targets?.o1?.head, "o".repeat(40), "repo の台帳に、その repo の版で書く");
  assert.equal(a.led.targets.o1, undefined, "vicara の台帳の targets には書かない");
  assert.deepEqual(a.oled.rounds.map((x: any) => [x.group, x.n, x.hit, x.red, x.not_red]), [["守りの門", 2, 2, 1, { o2: "not_red" }]]);
  assert.equal(a.oled.round.group, "合流の門");
  assert.ok(a.r.out.includes("maynae の組「守りの門」の一巡を閉じた: 的 2 本（赤 1 本・赤にならない 1 本・判定できない 0 本）。腐った的の候補: o2"), a.r.out.slice(-600));
  assert.deepEqual(a.letters.map((l: any) => [l.repo, l.group, Object.keys(l.targets)]), [["maynae", "守りの門", ["o2"]]]);
  assert.ok(a.r.out.includes("maynae の束（組「守りの門」）: 的 1 本"), a.r.out.slice(-300));
  //   --force: vicara only / --force は vicara だけ
  assert.deepEqual((await run(["--force"])).calls, [[["k1"], undefined]]);
  //   A deferred target due: vicara only / 持ち越しがある間は vicara だけ
  const due = { load: () => ({ rows: [] }), save: () => {}, merged_rows: () => [], due_keys: () => new Set(["k1"]), settle: (_t: string, d: unknown) => [d, 0, 0] };
  assert.deepEqual((await run(["--max-batches", "1"], { defer: due })).calls, [[["k1"], undefined]]);
  //   A repo that cannot be fetched is said and left out; vicara still runs / 取り出せない repo は言って外し、vicara は走る
  const f = await run(["--max-batches", "2"], { prepare_tree: (tree?: string) => { if (tree === O.tree) throw new Error("network"); return "h".repeat(40); } });
  assert.deepEqual(f.calls, [[["k1"], undefined], [["k1"], undefined]]);
  assert.ok(f.r.out.includes("maynae の台帳を当てない（取り出せない・読めない）: network"), f.r.out.slice(-300));
  //   No room in the slot for maynae's batch: it waits, vicara runs / maynae の束に枠が空いていなければ見送り、vicara が走る
  const n = await run(["--max-batches", "1"], { try_slot: (name: string) => name.includes("maynae") ? null : { release() {}, file: "/x/t" } });
  assert.deepEqual(n.calls, [[["k1"], undefined]]);
  assert.ok(n.r.out.includes("maynae の束を見送る: 重い走行の枠が空いていない"), n.r.out.slice(-300));
  //   Stopped while hitting the other repo: the start ends, and the ticket is given back / ほかの repo の束の途中で止めたら起動を終え、札は返す
  const st = await run(["--max-batches", "3"], { run_batch: async () => null });
  assert.equal(st.held(), 0);
  assert.ok(!st.r.out.includes("束 1:"), st.r.out.slice(-300));
});

test("空いている時の点検: ほかの repo の的が全部この版で止めている一覧に入っていれば、組の一巡を閉じず rounds にも積まない（呼ぶたびに空の一巡が積もって本当の一巡を流さない）", () => {
  const hd = "o".repeat(40);
  const s = { o: { name: "maynae" }, hd, groups: [{ group: "守りの門", keys: ["o1", "o2"] }, { group: "合流の門", keys: ["o3"] }] };
  const blocked = Object.fromEntries(["o1", "o2", "o3"].map((k) => [k, { head: hd, reason: "died", last: 1 }]));
  const real = { group: "守りの門", hit: 2 };
  const oled: Record<string, any> = { blocked, rounds: [real] };
  for (let i = 0; i < 3; i++) assert.equal(mi.next_group_batch(s as never, oled, 1), null);
  assert.deepEqual(oled.rounds, [real], "当てる的が 0 本の組は閉じない");
  //   Once a target is free again, the batch comes from the round in hand / 的が空けば、いまの一巡から束を出す
  delete oled.blocked.o3;
  assert.deepEqual(mi.next_group_batch(s as never, oled, 1)?.batch, ["o3"]);
  assert.deepEqual(oled.rounds, [real]);
});

test("空いている時の点検: maynae の組の名簿は gate-placement.md の「Groups」の表の門と知らせに揃い、どれにも当たらない file は土台（lib の npm-age-gate は守りの門）", () => {
  const doc = readFileSync(join(REPO, "plugins", "vicara", "docs", "gate-placement.md"), "utf8");
  const rows = doc.split("\n").filter((l) => /^\| [a-z]+ gates \(|^\| notes \(/u.test(l));
  const members = rows.map((l) => l.split("|")[2].split(",").map((x) => x.trim()));
  assert.equal(rows.length, 6, rows.join("\n"));
  //   The doc writes gates by their short name (secret, pr, ...) and notes by their full name (compact-note, ...) / 門は短い名前、知らせは全部の名前
  assert.deepEqual(mi.GROUPS.maynae.map(([, ms]: [string, string[]]) => ms), members);
  const g = (f: string) => mi.group_of("maynae", f);
  assert.deepEqual(
    ["packages/core/hooks/secret-guard.mts", "packages/core/hooks/lib/npm-age-gate.mts", "packages/core/hooks/progress-guard.mts",
      "packages/core/hooks/progress-note.mts", "packages/core/hooks/lib/gate.mts", "packages/manners/bin/plain-lint.mjs"].map(g),
    ["守りの門", "守りの門", "伝え方の門", "知らせ", "土台", "土台"]);
  assert.equal(mi.group_of("other", "x.mts"), "all", "表の無い repo は 1 組");
  const tree = tmp("groups");
  mkdirSync(join(tree, ".vicara", "ledger"), { recursive: true });
  writeFileSync(join(tree, ".vicara", "ledger", "mutations.json"), JSON.stringify([
    { key: "d1", file: "packages/core/data/gate_messages.json" }, { key: "p1", file: "packages/core/hooks/pr-guard.mts" },
    { key: "s1", file: "packages/core/hooks/secret-guard.mts" }, { key: "", file: "x" }, { key: "p2", file: "packages/core/hooks/push-guard.mts" }]));
  assert.deepEqual(mi.other_groups(tree, "maynae"), [{ group: "守りの門", keys: ["s1"] }, { group: "合流の門", keys: ["p1", "p2"] }, { group: "土台", keys: ["d1"] }]);
});

test("空いている時の点検: vicara 自身の束（新しい的の確かめ・ふつうの束・全員で採点・決まった壊し方の的）も枠の札を 1 枚持って走り、空いていなければそこで見送って終える（--force は見送らない）", async () => {
  const go = async (argv: string[], room: (n: number) => boolean) => {
    const ran: string[] = [], held: number[] = [], names: string[] = [];
    const led: Record<string, any> = { targets: { k1: { at: 0 } }, next_turn: "vicara" }, env0 = process.env.MAYNAE_SLOT_HELD;
    process.env.MAYNAE_SLOT_HELD = "/x/before";   // a mark of our own: an earlier test may have left one / 前の試験の残りと紛れない印
    let n = 0, now = 0;
    const did = (what: string): void => { ran.push(what); held.push(now); };
    const r = await runMain(argv, {
      try_slot: (name: string) => { names.push(name); if (!room(++n)) return null; now += 1; return { release: () => { now -= 1; }, file: "/x/ticket" }; },
      sliced_new_due: () => ["k1"], pick: () => ["k1"], pick_full: () => ["k1"], load_ledger: () => led,
      other_batch: async () => { led.next_turn = "maynae"; return "none"; },
      run_batch: async (keys: string[]) => {
        did("run");
        return [Object.fromEntries(keys.map((k) => [k, "red"])), {}, {}];
      },
      auto: { generate: () => [{}], pickAuto: () => [{}], runAuto: () => { did("auto"); return {}; }, recordAuto: (l: unknown) => l, loadLedger: () => ({}),
        saveLedger: () => {}, statusLines: () => [] },
    });
    const after = process.env.MAYNAE_SLOT_HELD;
    if (env0 === undefined) delete process.env.MAYNAE_SLOT_HELD; else process.env.MAYNAE_SLOT_HELD = env0;
    assert.equal(after, "/x/before", "札の env は束の後に元へ戻す");
    return { ran, held, names: [...new Set(names)], out: r.out, left: now, turn: led.next_turn };
  };
  const all = ["run", "run", "run", "auto"];
  const a = await go(["--max-batches", "1"], () => true);
  assert.deepEqual([a.ran, a.held, a.names, a.left], [all, [1, 1, 1, 1], ["mutation_idle vicara"], 0]);
  for (const [i, what] of ["新しい的の確かめ", "vicara の束", "全員で採点", "決まった壊し方の的"].entries()) {
    const f = await go(["--max-batches", "1"], (n) => n !== i + 1);
    assert.deepEqual([f.ran, f.left], [all.slice(0, i), 0], what);
    if (i === 1) assert.equal(f.turn, "vicara", "見送った回は、vicara の番を使わない");
    assert.ok(f.out.includes(`${what}を見送る: 重い走行の枠が空いていない`), f.out.slice(-300));
  }
  assert.deepEqual((await go(["--force"], () => false)).ran, ["run", "run"]);
});

test("枠の札を待たずに取る: 空いていれば置いて返せば消え、埋まっていれば自分の札を残さず null、先祖が生きた札を持てば 2 枚目を取らない", () => {
  const dir = join(tmp("slot"), "slots");
  mkdirSync(dir);
  const saved = [process.env.MAYNAE_SLOT_DIR, process.env.MAYNAE_SLOT_HELD];
  try {
    process.env.MAYNAE_SLOT_DIR = dir;       // no slots.json beside it: one run at a time / 隣に slots.json が無いので同時に 1 本
    delete process.env.MAYNAE_SLOT_HELD;
    const s = mi.try_slot("t");
    assert.deepEqual(readdirSync(dir).map((f) => join(dir, f)), [s?.file]);
    assert.equal(mi.try_slot("u"), null);
    assert.equal(readdirSync(dir).length, 1);
    process.env.MAYNAE_SLOT_HELD = s!.file;
    const child = mi.try_slot("child");
    assert.equal(child?.file, s!.file);
    child!.release();
    assert.equal(readdirSync(dir).length, 1, "先祖の札は消さない");
    s!.release();
    assert.deepEqual(readdirSync(dir), []);
    //   The ancestor's ticket is gone: take our own / 先祖の札がもう無い: 自分で取る
    const own = mi.try_slot("own");
    //   Not by the name: a ticket taken in the same millisecond has the same one / 名では比べない: 同じミリ秒に取った札は同じ名になる
    assert.ok(own);
    assert.equal(readdirSync(dir).length, 1);
    own.release();
  } finally {
    for (const [i, k] of ["MAYNAE_SLOT_DIR", "MAYNAE_SLOT_HELD"].entries()) if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i];
  }
});
