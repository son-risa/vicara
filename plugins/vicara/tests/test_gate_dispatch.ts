// The entry's (hooks/dispatch.mts) checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-11). The old checks
// were spread over nine places: "the entry does not block an event that passes" (CLOSE_EVENTS and the copy without lib/gate.mts), "the entry"
// (the file exists), "merge the notes and the user messages into one JSON" (the copy with five made-up gates), "the entry's choice of tool"
// (matches), the compile cache, "when the entry crashes, it does not pass" (with the misshapen registries and the gate that waits on a
// synchronous child), the Stop re-entry, the unknown event and the empty input, "arm S" and "the observe flag's value is an end date",
// "does a broken gate leave a trace" with the two accident branches, and "the dispatcher writes the gate_version mark".
// Kept elsewhere: the registry and hooks.json checks (the wiring count, every script exists and is wired, hooks.json calls only the entry),
// "the tool chooses which gates run" and "a writing gate is not called on Bash", the pair of gates that print a JSON that does not stop and
// the real merge of cut-note and lang-guard, "the verdict through the entry equals the direct call", "two gates stopping together hand
// over both reasons", the child_process imports of every gate, "the entry and lib/gate.mts read the observe flag the same way",
// CLOSE_EVENTS against the base's table and the pr-guard/peer-guard waits against PER_GUARD_TIMEOUT_MS are in tests/test_wiring.ts
// (moved from the contract test with the bundle H1, 2026-11-11); the timestamps of every gate are in tests/test_decisions.ts. Left in the
// contract test: the translation of PostToolUseFailure (it reads cut-note's rows and on_failure), the state folder formula of the base and
// the entry, the record() drivers of every gate, and check_wiring.
// The entry ends with process.exit, so it cannot be called in this process: every check that runs it starts it as a child (node <entry>,
// with the payload on stdin), as Claude Code does. The pure parts (matches, CLOSE_EVENTS) are imported.
// Names that already hold "dispatch" are kept; the others get "dispatch: " in front. The contract test runs this file and counts it as
// "TS の試験 test_gate_dispatch.ts: dispatch: …".
// 受け口（hooks/dispatch.mts）の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）。旧い検査は 9 か所に散っていた:
// 「受け口が、通すべき行事に block を出さない」（CLOSE_EVENTS と、lib/gate.mts を消した写し）「受け口」（file が在る）「注記と知らせを 1 つの JSON に
// 束ねる」（作り物の門 5 本の写し）「受け口の道具選び」（matches）・読み込みの控え・「受け口が落ちたら、通さない」（形の崩れた registry と、同期の子を
// 待つ門も）・Stop の再入・知らない行事・空の入力・「腕S」と「観測の旗の値は終わりの日付」・「壊れた判定器は、痕跡を残すか」と事故の枝 2 つ・
// 「振り分け役が、門の版の印を台帳に書く」。
// ほかの file にあるもの: registry と hooks.json の検査（配線の本数・本体が実在し配線されている・hooks.json は受け口しか呼ばない）・「道具によって、
// 呼ばれる本体が変わる」「書き込みの機構は、Bash では呼ばれない」・止めない JSON を出す門の組と、本物の cut-note と lang-guard を束ねる検査・
// 「受け口ごしの判定が直接呼びと同じ」・「2本が同時に止めたら、理由を2つとも渡す」・全部の門の child_process の import・「入口と lib/gate.mts が
// 同じ値を同じに読む」・土台の表との CLOSE_EVENTS の突き合わせ・pr-guard と peer-guard の待ちと PER_GUARD_TIMEOUT_MS の比べは tests/test_wiring.ts に
// （束 H1 と一緒に契約試験から移した、2026-11-11）。全部の門の時刻は tests/test_decisions.ts に。契約試験に残したもの: PostToolUseFailure の訳し
// （cut-note の行と on_failure を読む）・土台と受け口の置き場の式・全部の門の record() の払い出し・check_wiring。
// 受け口は process.exit で終わるので、同じ process の中では呼べない。走らせる検査は全部、子の process で起こす（node <受け口>、入力は標準入力。
// Claude Code と同じ）。純な部品（matches・CLOSE_EVENTS）は読み込んで呼ぶ。
// 名前にもとから「dispatch」があるものは元のまま、ほかは頭に「dispatch: 」を足した。契約試験はこの file を走らせ、
// 「TS の試験 test_gate_dispatch.ts: dispatch: …」として数える。
//   Nothing is written into this repository or under the real HOME: every run gets its own state folder, ledger and HOME, and the copies of
//   the entry are made here
//   このリポジトリにも本物の HOME の下にも書かない。走らせるたびに状態の置き場・台帳・HOME を作り、受け口の写しもここで作る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const ENTRY = "dispatch.mts";
const DISP = join(HOOKS, ENTRY);

//   The importing process's own folders too (the entry decides its ledger when imported, though importing writes nothing) /
//   読み込む側の置き場も一時の folder に（受け口は読み込むときに台帳の道を決める。読み込むだけでは何も書かない）
const wk = mkdtempSync(join(tmpdir(), "dp-wk-"));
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

const { matches, CLOSE_EVENTS } = await import(pathToFileURL(DISP).href) as
  { matches: (m: unknown, t: string) => boolean; CLOSE_EVENTS: string[] };

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];

/** The env of one run: a fresh state folder, ledger and HOME (the contract test's _isolated). The ledger is the default <state>/guard.jsonl
 *  unless extra names one; the observe flag and the compile cache of the caller are not passed /
 *  1 回分の env: まっさらな状態の置き場・台帳・HOME（契約試験の _isolated）。台帳は extra が名指さなければ既定の <状態>/guard.jsonl。呼び手の観測の旗と
 *  読み込みの控えは渡さない */
function isolated(extra: Record<string, string> = {}, root = PLUGIN): { env: NodeJS.ProcessEnv; st: string; log: string } {
  const st = tmp("dp-st-");
  const env: NodeJS.ProcessEnv = { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    CLAUDE_PLUGIN_ROOT: root, HOME: join(st, "home"), MAYNAE_LANG: "ja" };
  for (const k of ["MAYNAE_OBSERVE", "MAYNAE_OBSERVE_GATES", "NODE_COMPILE_CACHE", "MAYNAE_GUARD_LOG"]) delete env[k];
  Object.assign(env, extra);
  mkdirSync(join(st, "home"), { recursive: true });
  return { env, st, log: env.MAYNAE_GUARD_LOG ?? join(st, "ratchet", "guard.jsonl") };
}

type Run = { stdout: string; stderr: string; status: number | null; rows: Row[]; secs: number };
/** Start an entry (the real one or a copy) as Claude Code does: the payload on stdin, JSON on stdout / 受け口（本物か写し）を Claude Code と同じく起こす */
function run(entry: string, payload: unknown, extra: Record<string, string> = {}, opt: { root?: string; timeout?: number; raw?: string } = {}): Run {
  const { env, log } = isolated(extra, opt.root);
  const t0 = Date.now();
  const r = spawnSync("node", [entry], { input: opt.raw ?? JSON.stringify(payload), encoding: "utf-8", env, timeout: opt.timeout ?? 90_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status, rows: rowsOf(log), secs: (Date.now() - t0) / 1000 };
}

/** Did it stop? **Either of the two forms** (taking the wrong form passes silently) / 止めたか。**2 つの形のどちらでも拾う** */
function stops(stdout: string): boolean {
  const out = stdout.trim();
  if (!out) return false;
  let o: Row;
  try { o = JSON.parse(out) as Row; } catch { return false; }
  const h = o.hookSpecificOutput as Row | undefined;
  return h?.permissionDecision === "deny" || h?.permissionDecision === "ask" || o.decision === "block";
}
const dispRows = (rows: Row[]) => rows.filter((r) => r.hook === "dispatch");

/** A copy of hooks/ (the contract test's copytree(HOOKS)): the entry, lib/gate.mts, registry.json and the gates; the plugin's data/ is not
 *  copied, so the entry's messages fall back to their own text / hooks/ の写し（契約試験の copytree(HOOKS)）。data/ は写さないので、受け口の文は自前の文になる */
function hooksCopy(): string {
  const d = join(tmp("dp-h-"), "hooks");
  cpSync(HOOKS, d, { recursive: true });
  return d;
}
/** A copy of the whole plugin (the contract test's copytree(PLUGIN)), edited by edit / プラグイン丸ごとの写し。edit で手を入れる */
function pluginCopy(edit: (hooks: string) => void): string {
  const p = join(tmp("dp-p-"), "ratchet");
  cpSync(PLUGIN, p, { recursive: true });
  edit(join(p, "hooks"));
  return p;
}

// ---- **The entry does not block an event that passes** (2026-09-01, heavy 4). emit_block branched only on PreToolUse and printed
//   {"decision":"block"} for everything else, PostToolUse included, where registry.json wires peer/track/fixit; with _base.py missing, the
//   design's "pass" events were blocked
// ---- **受け口が、通すべき行事に block を出さない**（2026-09-01。【重-4】）。emit_block は PreToolUse かどうかだけで分岐し、それ以外すべてに
//   {"decision":"block"} を出していた。その中に PostToolUse が入り、registry.json はそこに peer/track/fixit の 3 本を配線している。
//   → _base.py が欠けたとき、設計が「通せ」と言っている行事に block が出た
test("dispatch: **受け口は、閉じる行事を1箇所で持つ**（CLOSE_EVENTS）", () => {
  //   Imported, not read as text: the value the entry uses / 字で読まず読み込む。受け口が使う値そのもの
  assert.deepEqual([...CLOSE_EVENTS].sort(), ["PreToolUse", "Stop", "SubagentStop", "UserPromptSubmit"],
    "通すべき行事に block を出すと、設計と食い違う");
  assert.match(readFileSync(DISP, "utf-8"), /^export const CLOSE_EVENTS = \[/mu, "1 か所で持つ（定数に畳む）");
});

//   **Run it.** A copy without the base (lib/gate.mts since the entry moved to TS), event by event. **Strengthened**: the old check looked only
//   at "stdout is not empty", so any output passed; now the ledger must say base_missing (deny) or base_missing_pass (skip), and a stop must be
//   the fallback's words about the missing base
//   **実際に走らせて確かめる。** 土台（受け口が TS になってからは lib/gate.mts）を消した写しで、行事ごとの出方を見る。**強めた**: 元は「stdout が空でない」
//   だけを見ていて、何が出ても通った。台帳が base_missing（deny）か base_missing_pass（skip）と言い、止めの文が土台の欠けを言うことまで見る
test("dispatch: **土台が欠けたとき、閉じる行事だけ止める**（7行事で実測）", () => {
  const h = hooksCopy();
  unlinkSync(join(h, "lib", "gate.mts"));
  const bad: string[] = [];
  for (const [ev, want] of [["PreToolUse", true], ["Stop", true], ["SubagentStop", true], ["UserPromptSubmit", true], ["PostToolUse", false],
    ["SessionStart", false], ["Notification", false]] as const) {
    const r = run(join(h, ENTRY), { hook_event_name: ev, session_id: "T-ce", cwd: PLUGIN });
    const got = r.stdout.trim() !== "";
    const rule = dispRows(r.rows).map((x) => `${x.decision}/${x.rule}`).filter((x) => x.includes("base_missing"));
    //   An event with no gate wired leaves before the base is looked at (no row) / 門が 1 本も配線されていない行事は、土台を見る前に出る（行は無い）
    const wired = ((JSON.parse(readFileSync(join(h, "registry.json"), "utf-8")) as Record<string, unknown[]>)[ev] ?? []).length > 0;
    const ruleOk = want ? rule.join() === "deny/base_missing" : rule.join() === (wired ? "skip/base_missing_pass" : "");
    const textOk = !want || (stops(r.stdout) && r.stdout.includes("gate.mts"));
    if (got !== want || !ruleOk || !textOk) bad.push(`${ev}: 期待 ${want} ／ 実際 ${got} 台帳=${rule} 出力=${r.stdout.slice(0, 80)}`);
  }
  assert.deepEqual(bad, [], "通す行事に block を出すと、設計が「通せ」と言うものを止める");
});

// ---- **The entry: wiring done once** (2026-08-21). hooks.json is read only at start-up; 12 of 40 commits that touched hooks needed a restart
// ---- 受け口 — **配線を一度で終わらせる**（2026-08-21）。hooks.json は起動時にしか読まれない。フックを触った 40 commit のうち 12 回で再起動が要った
test("**hooks/dispatch.mts がある**（受け口。2026-11-07 に TS へ）", () => {
  assert.ok(existsSync(DISP));
});

// ---- **The entry: merge the notes and the user messages into one JSON** (SessionStart has peer-guard and compact-note). A copy of the entry
//   with two gates that print a note, one that prints something not JSON, and two that print only a user message (token-advice's Stop form);
//   it does not depend on the real gates. The entry runs gates in workers, so the made-up gates are .mts too
// ---- **受け口: 注記と知らせを 1 つの JSON に束ねる**（SessionStart には peer-guard と compact-note が居る）。受け口の写しに、注記を出す本体 2 本と JSON で
//   ない出力の本体 1 本と、知らせだけを出す本体 2 本（token-advice の Stop の形）を配線して確かめる（本物の門の状態に依らない）。受け口は門を worker で
//   走らせるので、写しの本体も .mts で書く
const MG = join(tmp("dp-merge-"), "hooks");
mkdirSync(join(MG, "lib"), { recursive: true });
cpSync(DISP, join(MG, ENTRY));
cpSync(join(HOOKS, "lib", "gate.mts"), join(MG, "lib", "gate.mts"));
for (const [f, src] of [
  ["a.mts", 'console.log(JSON.stringify({hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: "注記A"}}))'],
  ["b.mts", 'console.log(JSON.stringify({hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: "注記B"}, systemMessage: "知らせB", suppressOutput: true}))'],
  ["c.mts", 'console.log("JSON でない出力")'],
  ["d.mts", 'console.log(JSON.stringify({systemMessage: "知らせD"}))'],
  ["e.mts", 'console.log(JSON.stringify({systemMessage: "知らせE"}))'],
]) writeFileSync(join(MG, f), src + "\n");
function mgRun(scripts: string[]): string[] {
  writeFileSync(join(MG, "registry.json"), JSON.stringify({ SessionStart: scripts.map((s) => ({ script: s, role: "数える" })) }));
  const r = run(join(MG, ENTRY), { hook_event_name: "SessionStart", source: "compact", session_id: "T-merge" });
  return r.stdout.split("\n").filter((l) => l.trim());
}
const jsonLines = (ls: string[]) => ls.filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as Row);

test("dispatch: **受け口: 注記の JSON が 2 つ以上なら、1 つの JSON に束ねて出す**（注記は空行で連結、ほかの欄と JSON でない出力は残す。1 つなら変えない）", () => {
  const two = mgRun(["a.mts", "b.mts", "c.mts"]);
  const one = mgRun(["a.mts", "c.mts"]);
  const js = jsonLines(two);
  assert.equal(js.length, 1, `2 本=${JSON.stringify(two)}`);
  assert.deepEqual(js[0].hookSpecificOutput, { hookEventName: "SessionStart", additionalContext: "注記A\n\n注記B" });
  assert.equal(js[0].systemMessage, "知らせB");
  assert.equal(js[0].suppressOutput, true);
  assert.ok(two.includes("JSON でない出力"), `2 本=${JSON.stringify(two)}`);
  assert.deepEqual(jsonLines(one), [{ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "注記A" } }]);
  assert.ok(one.includes("JSON でない出力"), `1 本=${JSON.stringify(one)}`);
});

test("dispatch: **受け口: 利用者向けの知らせ（systemMessage）を出す JSON が 2 つ以上なら、1 つの JSON に束ね、知らせは改行で連結する**（注記だけの JSON と知らせだけの JSON も 1 つにする）", () => {
  const msg3 = mgRun(["b.mts", "c.mts", "d.mts", "e.mts"]);
  const m3 = jsonLines(msg3);
  assert.equal(m3.length, 1, `知らせ 3 本=${JSON.stringify(msg3)}`);
  assert.equal(m3[0].systemMessage, "知らせB\n知らせD\n知らせE");
  assert.equal((m3[0].hookSpecificOutput as Row | undefined)?.additionalContext, "注記B");
  assert.ok(msg3.includes("JSON でない出力"));
  assert.deepEqual(jsonLines(mgRun(["d.mts", "e.mts"])), [{ systemMessage: "知らせD\n知らせE" }]);
  assert.deepEqual(jsonLines(mgRun(["a.mts", "d.mts"])),
    [{ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "注記A" }, systemMessage: "知らせD" }]);
});

// ---- **The entry's choice of tool, on the real function** (2026-08-23). Measured: mutating matches()'s "None, '' or *" test into `if True:`
//   left all 642 cells of the contract test green; the 36 cells naming dispatch only looked at "does not fail", "exit 0" and "is in the
//   registry". **Every gate goes through here**: broken while green, all of them misfire or all fall silent
// ---- **受け口の道具選びを、実物で確かめる**（2026-08-23）。実測: matches() の「None・空・*」の判定を `if True:` に変異させても、契約試験 642 升が
//   すべて緑のままだった。dispatch を名指しする升は 36 件あるが、どれも「落ちない」「終了コードが 0」「registry に載っている」の形で、道具選びそのものを
//   見ていない。**全部の門がここを通る。** 緑のまま壊れると、全機構が誤発火するか全機構が黙るかのどちらかになる
test("dispatch: **受け口に、道具選びの関数がある**（`matches`）", () => {
  assert.equal(typeof matches, "function");
  assert.match(readFileSync(DISP, "utf-8"), /^export function matches\(/mu);
});

//   Python's repr, as the old names wrote the matcher / 元の名前と同じく matcher を Python の repr で書く
const pyRepr = (v: string | null) => (v === null ? "None" : `'${v}'`);
for (const [m, tool, want, why] of [
  ["Bash", "Bash", true, "名前がそのまま一致する"],
  ["Bash", "Write", false, "**別の道具には当たらない**"],
  ["*", "Write", true, "`*` は全部に当たる"],
  ["", "Write", true, "空も全部に当たる"],
  [null, "Write", true, "無指定も全部に当たる"],
  ["Write|Edit|NotebookEdit", "Edit", true, "選択のうち1つに当たる"],
  ["Write|Edit|NotebookEdit", "Bash", false, "**選択の外は当たらない**"],
  ["Agent", "AgentTool", false, "**前方一致では当たらない**（完全一致）"],
  ["[", "Bash", false, "壊れた正規表現は**当たらない**（落ちない）"],
] as [string | null, string, boolean, string][]) {
  test(`dispatch: 受け口: matcher=${pyRepr(m)} 道具='${tool}' → ${want ? "当たる" : "当たらない"}（${why}）`, () => {
    let got: unknown;
    assert.doesNotThrow(() => { got = matches(m, tool); });
    assert.equal(got, want, "ここが緑のまま壊れると、全部の門がまとめて誤発火するか黙る");
  });
}

// ---- **TS gates use node's compile cache** (2026-11-03). Start the entry once in an isolated folder and see that the cache folder appears
//   next to the ledger
// ---- **TS の門は node の読み込みの控えを使う**（2026-11-03）。隔離した置き場で入口を 1 回起こし、台帳の隣に控えの置き場ができたかを見る
test("dispatch: 入口: **TS の門を起こすとき、node の読み込みの控えを使う**（控えが無いと門 1 本ごとに約 35 ms 遅い）", () => {
  const st = tmp("dp-nc-");
  const r = run(DISP, { session_id: "T-nc", cwd: st, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } },
    { MAYNAE_GUARD_LOG: join(st, "g.jsonl") });
  const dir = join(st, "node-compile-cache");
  const count = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(join(d, e.name)) : 1), 0);
  const n = existsSync(dir) ? count(dir) : 0;
  assert.ok(n > 0, `控えの file ${n} 本（${dir}） rc=${r.status}`);
});

// ---- **When the entry crashes, it does not pass**. The entry became the single point of failure of every gate: **crashing into a pass is
//   the most dangerous**. **Strengthened**: the old check looked only at "it stopped"; the ledger must also say crashed, so a stop from a gate
//   or from base_missing is not taken for the crash closing
// ---- **受け口が落ちたら、通さない**。受け口は全部の門の単一障害点になった。**落ちて素通りが、いちばん危ない**。**強めた**: 元は「止めたか」だけを見ていた。
//   台帳が crashed と言うことも見て、門の止めや base_missing の止めを、落ちたときの閉じ方と取り違えない
const BAD = hooksCopy();
const BAD_ENTRY = join(BAD, ENTRY);
const crashedRow = (rows: Row[]) => dispRows(rows).some((x) => x.decision === "crash" && x.rule === "crashed");
writeFileSync(join(BAD, "registry.json"), "{ これは JSON ではない");
for (const [ev, want] of [["PreToolUse", true], ["Stop", true], ["SubagentStop", true], ["PostToolUse", false]] as const) {
  test(`dispatch: **受け口が落ちたら通さない** — ${ev}（期待=${want ? "止める" : "通す"}）`, () => {
    const r = run(BAD_ENTRY, { hook_event_name: ev, tool_name: "Agent", session_id: "T-crash" });
    assert.equal(stops(r.stdout), want, `実際=${stops(r.stdout)}。落ちた受け口と通した受け口は区別が付かない ${r.stdout.slice(0, 120)}`);
    assert.ok(crashedRow(r.rows), `台帳=${JSON.stringify(dispRows(r.rows)).slice(0, 200)}`);
  });
}

//   **Strengthened (new)**: the Stop re-entry is the one closing event where a crash must not stop (it could never end); the old checks ran
//   the re-entry only on the working entry / **強めた（新しい検査）**: Stop の再入は、落ちても止めてはならない唯一の閉じる行事（終われなくなる）。元の検査は
//   再入を、落ちていない受け口でしか走らせていなかった
test("dispatch: **Stop の再入では、受け口が落ちても止めない**（台帳には crashed が残る）", () => {
  const r = run(BAD_ENTRY, { hook_event_name: "Stop", stop_hook_active: true, session_id: "T-crash-re" });
  assert.equal(r.stdout.trim(), "", `再入で止めた: ${r.stdout.slice(0, 120)}`);
  assert.ok(crashedRow(r.rows), `台帳=${JSON.stringify(dispRows(r.rows)).slice(0, 200)}`);
});

//   **Readable as JSON but misshapen still closes** (2026-11-07, the review of the move to TS). The old Python crashed on these shapes and so
//   closed; skipping them quietly would drop every gate of the event. Each shape runs on its own copy (they share nothing)
//   **JSON としては読めても、形が崩れていれば閉じる**（2026-11-07、受け口を TS に移した回の査読）。旧の Python はこの形で落ちて閉じた。黙って飛ばすと、
//   その行事の門がまとめて消える。形ごとに別の写しで走らせる（互いに何も共有しない）
for (const shape of ["[]", '"PreToolUse"', '{"PreToolUse": {"matcher": "*"}}', '{"PreToolUse": [{"matcher": "*"}]}',
  '{"PreToolUse": ["peer-guard.mts"]}', '{"PreToolUse": [{"script": null}]}']) {
  test(`dispatch: **形の崩れた registry では通さない** — ${shape}`, () => {
    const h = join(tmp("dp-shape-"), "hooks");
    mkdirSync(join(h, "lib"), { recursive: true });
    cpSync(DISP, join(h, ENTRY));
    cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
    writeFileSync(join(h, "registry.json"), shape);
    const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-shape" });
    assert.ok(stops(r.stdout), `実際=${stops(r.stdout)} rc=${r.status}。その行事の門がまとめて消えたまま通っている`);
    assert.ok(crashedRow(r.rows), `台帳=${JSON.stringify(dispRows(r.rows)).slice(0, 200)}`);
  });
}

//   **A gate waiting on a synchronous child (git, gh) that times out does not hold the others** (2026-11-07, review heavy 1). A worker blocked
//   in spawnSync cannot be terminated and process.exit waits for it; without killing the descendants at the exit, one slow git goes past
//   hooks.json's 30-second limit and loses the deny the other gates already gave
//   **同期の子（git・gh）を待つ門が時間切れでも、受け口は 10 秒台で返り、ほかの門の止めを届ける**（2026-11-07、査読の重 1）。spawnSync で止まった worker は
//   terminate できず、process.exit もそれを待つ。出口で子孫を殺さないと、遅い git が 1 本あるだけで hooks.json の上限（30 秒）を越え、ほかの門が出し終えた
//   deny まで失う
test("dispatch: **同期の子を待つ門が時間切れでも、受け口は 20 秒未満で返り、ほかの門の止めを届ける**", () => {
  const h = join(tmp("dp-sync-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  writeFileSync(join(h, "slowsync.mts"), 'import { spawnSync } from "node:child_process";\nspawnSync("sh", ["-c", "sleep 40; echo x"], { encoding: "utf8" });\n');
  writeFileSync(join(h, "nope.mts"), 'process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", ' +
    'permissionDecision: "deny", permissionDecisionReason: "NOPE-SYNC" } }) + "\\n");\n');
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: [{ matcher: "*", script: "slowsync.mts" }, { matcher: "*", script: "nope.mts" }] }));
  const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "T-sync" }, {},
    { timeout: 35_000 });
  assert.ok(r.secs < 20 && r.stdout.includes("NOPE-SYNC"),
    `${r.secs.toFixed(1)} 秒、止めの文=${r.stdout.includes("NOPE-SYNC")}。遅い git が 1 本あるだけで、ほかの門の deny まで失う`);
});

//   The children of a gate that timed out get SIGTERM and a short wait before SIGKILL, so a git can drop its index.lock (2026-12-29) /
//   時間切れの門の子には、まず SIGTERM を送り、少し待ってから SIGKILL する。git が index.lock を片づけられるように（2026-12-29）
test("dispatch: 時間切れの門の子は、片づけてから終われる（すぐには強く止めない）", () => {
  const h = join(tmp("dp-term-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  const done = join(h, "tidied");
  const sh = `trap 'sleep 0.05; echo x > "${done}"; exit 0' TERM; while :; do sleep 0.05; done`;
  writeFileSync(join(h, "slowtidy.mts"), `import { spawnSync } from "node:child_process";\nspawnSync("sh", ["-c", ${JSON.stringify(sh)}], { encoding: "utf8", timeout: 40_000, killSignal: "SIGKILL" });\n`);
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: [{ matcher: "*", script: "slowtidy.mts" }] }));
  const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "T-term" }, {},
    { timeout: 35_000 });
  const kill = r.rows.find((x) => x.rule === "killed_stragglers");
  assert.ok(existsSync(done) && kill !== undefined, `片づけた=${existsSync(done)} 台帳=${JSON.stringify(kill)}`);
});

//   A child that ignores SIGTERM is killed after that short wait, or the entry would wait until the child ends (2026-12-29) /
//   SIGTERM を無視する子は、少し待った後に SIGKILL する。しないと、受け口は子が終わるまで待つ（2026-12-29）
test("dispatch: 時間切れの門の子が合図を無視しても、少し待った後に強く止め、受け口は 20 秒未満で返る", () => {
  const h = join(tmp("dp-kill-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  const pid = join(h, "pid"), tidied = join(h, "went-on");
  const sh = `trap '' TERM; echo $$ > "${pid}"; sleep 28; echo x > "${tidied}"`;
  writeFileSync(join(h, "deaf.mts"), `import { spawnSync } from "node:child_process";\nspawnSync("sh", ["-c", ${JSON.stringify(sh)}], { encoding: "utf8" });\n`);
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: [{ matcher: "*", script: "deaf.mts" }] }));
  const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "T-deaf" }, {},
    { timeout: 45_000 });
  const kill = r.rows.find((x) => x.rule === "killed_stragglers");
  assert.ok(r.secs < 20 && !existsSync(tidied) && Number(kill?.hard) >= 1, `${r.secs.toFixed(1)} 秒、子は最後まで走った=${existsSync(tidied)} 台帳=${JSON.stringify(kill)}`);
  assert.throws(() => process.kill(Number(readFileSync(pid, "utf-8")), 0), "合図を無視した子が残っている");
});

//   A command the publish gate could not finish reading is stopped (2026-12-31, the owner's decision; until then it passed). The stand-in is
//   slow the way the real one was (it never leaves the CPU), and the row is the real registry's, so taking the mark off turns this red. The
//   second slow gate has no mark: it alone must not stop anything /
//   公開の門が読み終えられなかった命令は止める（2026-12-31、オーナーの決め。それまでは通っていた）。代役は、本物が遅くなったときと同じ形（CPU を離さない）。
//   行は本物の registry から取るので、印を外すと赤になる。2 本目の遅い門には印が無く、それだけでは何も止めない
const slowPublish = (extra: Record<string, string> = {}): Run => {
  const h = join(tmp("dp-close-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  for (const f of ["publish-guard.mts", "slow.mts"]) writeFileSync(join(h, f), "for (;;) { /* busy */ }\n");
  const real = JSON.parse(readFileSync(join(HOOKS, "registry.json"), "utf-8")).PreToolUse.filter((r: { script: string }) => r.script === "publish-guard.mts");
  assert.equal(real.length, 1);
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: [...real, { matcher: "*", script: "slow.mts" }] }));
  return run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "T-close" }, extra, { timeout: 35_000 });
};
const timeouts = (r: Run) => dispRows(r.rows).filter((x) => x.decision === "crash" && x.rule === "timeout").map((x) => x.script).sort();
test("dispatch: 公開の門が時間切れになった命令は止め、印の無い門の時間切れは止めない", () => {
  const r = slowPublish();
  const h = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(h.permissionDecision, "deny");
  assert.match(h.permissionDecisionReason, /publish-guard\.mts/);
  assert.deepEqual(dispRows(r.rows).filter((x) => x.rule === "block").map((x) => x.by), [["publish-guard.mts"]]);
  assert.deepEqual(timeouts(r), ["publish-guard.mts", "slow.mts"]);
});
test("dispatch: 名指しの観測の旗の下では、公開の門の時間切れも止めずに残す", () => {
  const r = slowPublish({ MAYNAE_OBSERVE_GATES: `${new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)}:publish-guard` });
  assert.equal(r.stdout.trim(), "");
  assert.deepEqual(dispRows(r.rows).filter((x) => x.rule === "observe_gate_pass").map((x) => x.would_block), [["publish-guard.mts"]]);
  assert.deepEqual(timeouts(r), ["publish-guard.mts", "slow.mts"]);
});
test("dispatch: 時間切れで止めるのは、印の在る行の、道具が走る前だけ", async () => {
  const { closesOnTimeout } = await import(pathToFileURL(DISP).href);
  assert.equal(closesOnTimeout({ on_timeout: "deny" }, "PreToolUse"), true);
  assert.equal(closesOnTimeout({}, "PreToolUse"), false);
  for (const ev of ["PostToolUse", "Stop", "SubagentStop", "UserPromptSubmit"]) assert.equal(closesOnTimeout({ on_timeout: "deny" }, ev), false, ev);
});

//   The time of a row carries the machine's own offset, with its sign (2026-12-29) / 台帳の行の時刻に、この機械の時差を符号ごと書く（2026-12-29）
test("dispatch: 台帳の時刻の時差は、UTC より東なら +、西なら - で書く", () => {
  const h = join(tmp("dp-tz-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  writeFileSync(join(h, "registry.json"), "[]");
  const at = (TZ: string): string => {
    const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-tz" }, { TZ });
    return String(dispRows(r.rows)[0]?.at ?? "");
  };
  const got = [at("Asia/Tokyo"), at("America/Phoenix")];
  assert.deepEqual(got.map((x) => x.slice(19)), ["+0900", "-0700"], JSON.stringify(got));
  for (const x of got) assert.ok(Math.abs(Date.now() - Date.parse(x.replace(/(\d\d)(\d\d)$/u, "$1:$2"))) < 120_000, x);
});

// ---- **Stop re-entry does not stop** (stopping there, it could never end). **Strengthened**: the old check looked only at exit 0, which the
//   entry always gives (and with no time limit a hang never turned red); now a time limit, and no block on stdout
// ---- **Stop の再入では止めない。** 止めると終われなくなる。**強めた**: 元は終了値 0 だけを見ていた。受け口はいつも 0 で出るので赤になりえず、時間の上限も無く、
//   止まったまま返らなくても赤にならなかった。時間の上限を置き、stdout に止めが無いことを見る
test("dispatch: **Stop の再入で受け口が終了する**（無限に止めない）", () => {
  const r = run(DISP, { hook_event_name: "Stop", stop_hook_active: true, session_id: "T-reentry" }, {}, { timeout: 60_000 });
  assert.equal(r.status, 0, `rc=${r.status} ${r.stderr.slice(0, 160)}`);
  assert.ok(!stops(r.stdout), `再入で止めた: ${r.stdout.slice(0, 160)}`);
});

//   **An unknown event passes silently**: throwing would stop every tool / **知らない行事は、黙って通す。** 例外を投げると全部の道具が止まる
test("dispatch: **知らない行事では、受け口は何もしない**", () => {
  const r = run(DISP, { hook_event_name: "MadeUpEvent", session_id: "T-unknown" });
  assert.ok(r.status === 0 && !r.stdout.trim(), `rc=${r.status} 出力=${r.stdout.slice(0, 60)}`);
  //   A crash on such an event is silent too, so only the ledger tells / 落ちても、この行事では何も出ない。落ちたことは台帳にだけ残る
  assert.deepEqual(r.rows.filter((x) => x.decision === "crash"), []);
});

//   **An empty input says nothing extra** (the same as the declared mouth's tests) / **空の入力で、余計なことを言わないこと**
test("dispatch: **空の入力でも、受け口は黙って通す**", () => {
  const r = run(DISP, null, {}, { raw: "{}" });
  assert.ok(r.status === 0 && !r.stderr.trim(), `rc=${r.status} stderr=${r.stderr.slice(0, 80)}`);
});

// ---- **Arm S (the observe arm)**: both "it stops nothing" and "the flag is left" (2026-08-25). MAYNAE_OBSERVE has the same shape as the hole
//   stepped on the same day with MAYNAE_GUARD_LOG: leaked into real use, the mechanisms stop silently and look like "worked, found nothing"
// ---- **腕S（観測腕）** —— 止めないことと、旗が残ることの**両方**（2026-08-25）。MAYNAE_OBSERVE は、同日に MAYNAE_GUARD_LOG で踏んだ穴と同じ形。
//   本番に漏れたら機構は黙って止まり、「働いて何も無かった」と区別が付かない。→ 片方だけ当てても足りない（要求は qm）
/** One call of the entry; its output and the ledger. observe is "1" or the flag's value (2026-11-03: the value is an end date) /
 *  受け口を 1 回呼び、出力と台帳の両方を返す。observe は「1」か旗の値 */
function obs(observe: string | null, cmd: string, event = "PreToolUse"): [string, Row[]] {
  const r = run(DISP, { hook_event_name: event, tool_name: "Bash", stop_hook_active: false, session_id: "T-obs", cwd: PLUGIN,
    tool_input: { command: cmd } }, observe ? { MAYNAE_OBSERVE: observe } : {});
  return [r.stdout, r.rows];
}
//   **Pick a form that stops.** Built from pieces, so this test is not stopped itself (2026-08-25, written raw it was stopped: a correct fire) /
//   **止まる形を 1 つ選ぶ。** 字面を組み立てる —— この試験自身が機構に止められないように（2026-08-25、素で書いて実際に止められた。正しい発火である）
const BADCMD = "x=$(ls" + " | hea" + "d -3); echo \"rc=$" + "?\"";
const stopped = (out: string) => out.includes("deny") || out.includes('"block"');
const [outB, rowsB] = obs(null, BADCMD);
//   Arm S with an end date, not "1": the gates taken in from maynae read their own version for "1" (2026-12-03, plan B); how "1" is read is
//   checked by the observe-flag tests below / 腕S は「1」でなく終わりの日付で: maynae から取り込んだ門は「1」を自分の版で読む（案 B）。「1」の読み方は下の観測の旗の試験が見る
const [outS, rowsS] = obs(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), BADCMD);
test("dispatch: **陽性対照: 旗が無ければ、この命令は止まる**", () => {
  assert.ok(stopped(outB), `止まらなかった。この検査は何も主張していない: ${outB.slice(0, 120)}`);
});
test("dispatch: **旗が立っていない行にも `observe: false` が在る**（欄が無い行と区別する）", () => {
  assert.ok(rowsB.length > 0 && rowsB.every((r) => r.observe === false), JSON.stringify(rowsB.map((r) => [r.decision, r.observe])));
});
test("dispatch: **腕S: 止めない。stdout に一切書かない**（`passthru` も抑える）", () => {
  assert.equal(outS.trim(), "", `出力が在る: ${outS.slice(0, 200)}`);
});
test("dispatch: **腕S: 台帳の全行に `observe: true` が残る**（黙って止まったのと区別する）", () => {
  assert.ok(rowsS.length > 0 && rowsS.every((r) => r.observe === true), JSON.stringify(rowsS.map((r) => [r.decision, r.observe])));
});
test("dispatch: **腕S: 止めたはずの機構の名前が残る**（これが分母になる）", () => {
  //   The old name observe_pass is decision "note" + rule "observe_pass" on the entry's row / 旧名 observe_pass は、受け口の行の rule
  assert.ok(dispRows(rowsS).some((r) => r.rule === "observe_pass" && Array.isArray(r.would_block) && r.would_block.length > 0),
    JSON.stringify(dispRows(rowsS).map((r) => [r.rule, r.would_block])));
});

// ---- **The observe flag's value is an end date** (2026-11-03, the user's decision). On amate the "count only" flag of the Japanese gate
//   stayed "1" for 34 days and nobody noticed. Past the date it stops as usual; "1" without a date counts only in the 0.65 versions, and
//   Stop writes a ledger row (arm S writes nothing on stdout)
// ---- **観測の旗の値は終わりの日付**（2026-11-03、利用者の決め）。amate では日本語の門の「数えるだけ」の旗が「1」のまま 34 日、誰も気づかなかった。
//   日付を過ぎたらふつうに止め、日付の無い「1」は 0.65 の版の間だけ数えるだけにして、Stop で台帳にだけ残す（腕S は stdout に書かない）
test("dispatch: **観測の旗: 終わりの日付を過ぎたら止め（`observe: false`）、日付までは止めない（`observe: true`）**", () => {
  const [outP, rowsP] = obs("2020-01-01", BADCMD);
  const [outF, rowsF] = obs("2099-12-31", BADCMD);
  assert.ok(stopped(outP) && rowsP.length > 0 && rowsP.every((r) => r.observe === false), `過ぎた=${outP.slice(0, 80)} ${JSON.stringify(rowsP.map((r) => r.observe))}`);
  assert.ok(outF.trim() === "" && rowsF.length > 0 && rowsF.every((r) => r.observe === true), `日付まで=${outF.slice(0, 80)} ${JSON.stringify(rowsF.map((r) => r.observe))}`);
});
test("dispatch: **観測の旗: 日付が無い・期限が切れたことを、Stop で台帳に 1 行ずつ残す**（画面には書かない）", () => {
  const [outU, rowsU] = obs("1", "", "Stop");
  const [, rowsX] = obs("2020-01-01", "", "Stop");
  assert.equal(outU.trim(), "", outU.slice(0, 80));
  assert.deepEqual(dispRows(rowsU).filter((r) => r.rule === "observe_undated").map((r) => r.knob), ["1"]);
  assert.deepEqual(dispRows(rowsX).filter((r) => r.rule === "observe_expired").map((r) => r.knob), ["2020-01-01"]);
});

// ---- **The observe flag for named gates** (2026-11-19, owner-san: find the gates the model no longer needs). Only the named gates stop
//   nothing until the date; the others stop; their rows carry observe: true so the scorecard does not count them; past the date or without
//   one, every gate stops / **名指しの門だけの観測の旗**。日付まで名指しの門だけ止めず、ほかの門は止める。名指しの門の行は observe: true（成績表が数えない）。
//   日付を過ぎた・日付が無いときは、どの門も止める
//   A date 5 days ahead (the flag takes no date more than 31 days ahead) / 5 日先の日付（31 日より先は受けない）
const SOON = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
function obsG(knob: string, cmd: string, event = "PreToolUse"): [string, Row[]] {
  const r = run(DISP, { hook_event_name: event, tool_name: "Bash", stop_hook_active: false, session_id: "T-obsg", cwd: PLUGIN,
    tool_input: { command: cmd } }, { MAYNAE_OBSERVE_GATES: knob });
  return [r.stdout, r.rows];
}
test("dispatch: **名指しの観測の旗: 日付までは名指しの門だけ止めず、止めたはずの回を残す。ほかの門は止める**", () => {
  const [outN, rowsN] = obsG(`${SOON}:rc-guard`, BADCMD);
  assert.equal(outN.trim(), "", `名指しの門で止めた: ${outN.slice(0, 160)}`);
  assert.ok(dispRows(rowsN).some((r) => r.rule === "observe_gate_pass" && JSON.stringify(r.would_block).includes("rc-guard")),
    JSON.stringify(dispRows(rowsN).map((r) => [r.rule, r.would_block])));
  const rc = rowsN.filter((r) => r.hook === "rc-guard");
  assert.ok(rc.length > 0 && rc.every((r) => r.observe === true), JSON.stringify(rc.map((r) => [r.decision, r.observe])));
  assert.ok(rowsN.filter((r) => r.hook !== "rc-guard" && r.hook !== "dispatch").every((r) => r.observe === false), "名指しでない門の行まで observe");
  const [outO] = obsG(`${SOON}:run-guard`, BADCMD);
  assert.ok(stopped(outO), `名指しでない門が止めなかった: ${outO.slice(0, 120)}`);
});
test("dispatch: **名指しの観測の旗: 日付を過ぎた・日付が無い・形が違うときは止め、Stop で台帳に 1 行残す**", () => {
  for (const knob of ["2020-01-01:rc-guard", "rc-guard", "2099-12-31:"]) {
    const [out, rows] = obsG(knob, BADCMD);
    assert.ok(stopped(out) && rows.filter((r) => r.hook === "rc-guard").every((r) => r.observe === false), `${knob}: ${out.slice(0, 80)}`);
  }
  assert.deepEqual(dispRows(obsG("2020-01-01:rc-guard", "", "Stop")[1]).filter((r) => r.rule === "observe_gates_expired").map((r) => r.knob), ["2020-01-01:rc-guard"]);
  assert.deepEqual(dispRows(obsG("rc-guard", "", "Stop")[1]).filter((r) => r.rule === "observe_gates_bad").map((r) => r.knob), ["rc-guard"]);
});
test("dispatch: **名指しの観測の旗: 名指しの門と名指しでない門が同じ呼び出しで止めたら、名指しでない門の止めだけを届ける**", () => {
  //   rc-guard (named) and push-guard (not named) both stop this; built from pieces (2026-11-19 review, medium 2) /
  //   rc-guard（名指し）と push-guard（名指しでない）が両方止める形。字面を組み立てる
  //   secret-guard stands in for the unnamed gate (vicara's push-guard no longer asks for the local CI stamp, 2026-12-20) /
  //   名指しでない門は secret-guard にする（vicara の push-guard は手元 CI の印を求めなくなった。2026-12-20）
  const both = BADCMD + "; cat ~/.s" + "sh/id_ed" + "25519";
  const [out0] = obsG(`${SOON}:run-guard`, both);
  assert.ok(out0.includes("rc-guard") || out0.includes("2つ") || out0.includes("同時"), `陽性対照: 2 つの門が止めていない: ${out0.slice(0, 160)}`);
  const [out, rows] = obsG(`${new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)}:rc-guard`, both);
  assert.ok(stopped(out), `名指しでない門の止めまで消えた: ${out.slice(0, 160)}`);
  assert.ok(dispRows(rows).some((r) => r.rule === "observe_gate_pass" && JSON.stringify(r.would_block).includes("rc-guard")
    && !JSON.stringify(r.would_block).includes("secret-guard")), JSON.stringify(dispRows(rows).map((r) => [r.rule, r.would_block, r.by])));
  assert.ok(dispRows(rows).some((r) => r.rule === "block" && JSON.stringify(r.by).includes("secret-guard") && !JSON.stringify(r.by).includes("rc-guard")),
    JSON.stringify(dispRows(rows).map((r) => [r.rule, r.by])));
});
test("dispatch: **名指しの観測の旗: 暦に無い日付や 31 日より先の日付は受けず、どの門も止める**（置き忘れても 1 か月で切れる）", () => {
  const far = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  for (const knob of [`${far}:rc-guard`, "2026-13-45:rc-guard", "2026-02-30:rc-guard"]) {
    const [out, rows] = obsG(knob, BADCMD);
    assert.ok(stopped(out) && rows.filter((r) => r.hook === "rc-guard").every((r) => r.observe === false), `${knob}: ${out.slice(0, 80)}`);
  }
});
test("dispatch: **名指しの観測の旗は、受け口と lib/gate.mts が同じに読む**", async () => {
  const lib = await import(pathToFileURL(join(PLUGIN, "hooks", "lib", "gate.mts")).href) as { observeGates: (v?: string, d?: string) => { mode: string; gates: Set<string> } };
  const ent = await import(pathToFileURL(DISP).href) as typeof lib;
  for (const v of [undefined, "", "2026-11-19:a-guard,b", "2026-11-18:a", "a", "2026-11-19:", "2026-11-19:A", "2026-1-19:a", "2026-12-20:a",
    "2026-12-21:a", "2026-02-30:a", "2026-13-01:a"])
    assert.deepEqual([...Object.entries(lib.observeGates(v, "2026-11-19"))].map(([k, x]) => [k, x instanceof Set ? [...x] : x]),
      [...Object.entries(ent.observeGates(v, "2026-11-19"))].map(([k, x]) => [k, x instanceof Set ? [...x] : x]), String(v));
});

// ---- **Does a broken gate leave a trace** (2026-08-25, found by measuring). A gate with a syntax error passed without a single row; a
//   missing file left one, but **only the present-but-broken one was invisible** (the flag's family: "not being able to run leaves no trace").
//   **On a copy; the real hooks/ is not touched**
// ---- **壊れた判定器は、痕跡を残すか**（2026-08-25。実測して見つけた）。構文エラーのある判定器は、1 行も残さず素通りしていた。file が「無い」場合は残るのに、
//   **在るのに壊れている方だけが見えない。** 旗と同じ族（走れなかったことが残らない → I-23）。**写しで当てる。本物の hooks/ には触らない**
//   rc-guard is maynae's file taken in under vendor/ since 2026-12-03; the copy holds it there / 2026-12-03 から rc-guard は vendor/ の取り込み
const RC_TAKEN = join("..", "vendor", "maynae", "hooks", "rc-guard.mts");
function broken(breakIt: boolean): [string, Row[]] {
  const p = pluginCopy((h) => { if (breakIt) writeFileSync(join(h, RC_TAKEN), readFileSync(join(h, RC_TAKEN), "utf-8") + "\nthis is not typescript(((\n"); });
  const r = run(join(p, "hooks", ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-brk", cwd: p,
    tool_input: { command: BADCMD } }, {}, { root: p, timeout: 120_000 });
  return [r.stdout, r.rows];
}
const brokenRow = (rows: Row[]) => dispRows(rows).some((r) => r.rule === "guard_broken" && String(r.script).includes("rc-guard"));
const [okOut, okRows] = broken(false);
const [bkOut, bkRows] = broken(true);
test("dispatch: **陽性対照: 複製でも、壊さなければ止まる**", () => {
  assert.ok(stopped(okOut), `複製が動いていない。この検査は何も主張していない: ${okOut.slice(0, 120)}`);
});
test("dispatch: **壊れていなければ「壊れた」と書かない**（偽陽性を出さない）", () => {
  assert.ok(!dispRows(okRows).some((r) => r.rule === "guard_broken"), JSON.stringify(dispRows(okRows).map((r) => [r.decision, r.rule, r.script])));
});
test("dispatch: **壊れた判定器は素通りする**（いまの挙動。**変えていない**）", () => {
  assert.ok(!stopped(bkOut), `止まった。挙動が変わっている: ${bkOut.slice(0, 120)}`);
});
test("dispatch: **壊れた判定器が、台帳に1行残る**（「働いて何も無かった」と区別する）", () => {
  assert.ok(brokenRow(bkRows), JSON.stringify(dispRows(bkRows).map((r) => [r.decision, r.rule, r.script])));
});

//   **The entry's two accident branches, on a copy too** (2026-11-10, evals-out): only the evals' positive controls (poscontrol_hooks.py)
//   went through them; moved to maynae-evals, the reach test read them as "no longer reached". The real hooks/ is not touched
//   **受け口の事故の枝 2 つも、写しで通す。**（2026-11-10、evals-out）この 2 つは evals の陽性対照（poscontrol_hooks.py）だけが通していた。maynae-evals へ
//   移したので、到達の試験が「新しく通らなくなった」と読んだ。本物の hooks/ には触らない
function dispCopy(edit: (h: string) => void, extra: Record<string, string>): [string, Row[]] {
  const p = pluginCopy(edit);
  const r = run(join(p, "hooks", ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-dc", cwd: p,
    tool_input: { command: "echo hi" } }, extra, { root: p, timeout: 120_000 });
  return [r.stdout, r.rows];
}
test("dispatch: **受け口は、名簿に在るのに file が無い門を、台帳に `missing_script` で残す**", () => {
  const [, rows] = dispCopy((h) => unlinkSync(join(h, RC_TAKEN)), {});
  assert.ok(rows.some((r) => r.rule === "missing_script" && String(r.script).includes("rc-guard")), JSON.stringify(rows.map((r) => [r.decision, r.rule])));
});
test("dispatch: **観測の旗の下で受け口が落ちたら、止めずに台帳に `observe_crashed` で残す**", () => {
  const [out, rows] = dispCopy((h) => writeFileSync(join(h, "registry.json"), "{ 壊れた JSON"), { MAYNAE_OBSERVE: "2099-12-31" });
  assert.ok(rows.some((r) => r.rule === "observe_crashed") && !stops(out), `止めた: ${out.slice(0, 120)} ／ ${JSON.stringify(rows.map((r) => [r.decision, r.rule]))}`);
});

//   **A broken data/env-defaults.json is noted, not fatal** (2026-12-03, plan B step 3): the entry gives the gates vicara's settings from it
//   (maynae #4). Broken, the gates still run on what the environment holds, and the ledger says why the settings were not given /
//   **data/env-defaults.json が壊れていても止まらず、台帳に env_defaults_bad を残す**（2026-12-03、案 B の段 3）
test("dispatch: **data/env-defaults.json が壊れていたら、門は走らせたまま、台帳に `env_defaults_bad` で残す**", () => {
  const [out, rows] = dispCopy((h) => writeFileSync(join(h, "..", "data", "env-defaults.json"), "{ 壊れた JSON"), {});
  assert.ok(rows.some((r) => r.rule === "env_defaults_bad") && !stops(out) && rows.some((r) => r.hook === "rc-guard"),
    `${out.slice(0, 120)} ／ ${JSON.stringify(rows.map((r) => [r.hook, r.decision, r.rule]))}`);
});

// ---- **The dispatcher writes the gate_version mark** (2026-09-30). The counter that splits before and after this mark moved to maynae-evals
//   (2026-11-09); the side that writes it is the entry, so it stays here. A row only when the version differs from the one seen last
// ---- **振り分け役が、門の版の印（gate_version）を台帳に書く**（2026-09-30）。この印を境に前後を数える器は maynae-evals に移した（2026-11-09）。印を書く側は
//   受け口なので、ここに残す。いま読んでいる門の版が、前に見た版と違うときだけ、台帳に印を 1 行書く
test("dispatch: **振り分け役: 門の版が前に見た版と違うときだけ、台帳に `gate_version` の印を 1 行書く**（同じ版で呼ばれ続けても増えない）", () => {
  const d = tmp("dp-gv-");
  const log = join(d, "g.jsonl");
  //   One state folder for the three calls (the mark lives next to the ledger) / 3 回とも同じ置き場（印は台帳の隣）
  const env: NodeJS.ProcessEnv = { ...process.env, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(d, "st"), XDG_STATE_HOME: d,
    MAYNAE_GATE_DIR: join(d, "gate"), HOME: join(d, "home"), CLAUDE_PLUGIN_ROOT: PLUGIN };
  mkdirSync(join(d, "home"), { recursive: true });
  const go = () => spawnSync("node", [DISP], { input: JSON.stringify({ hook_event_name: "Stop", session_id: "T-gv" }), encoding: "utf-8", env, timeout: 90_000 });
  go(); go();
  const rows1 = rowsOf(log).filter((r) => r.rule === "gate_version");
  writeFileSync(log + ".version-vicara", "older0000000");
  go();
  const rows2 = rowsOf(log).filter((r) => r.rule === "gate_version");
  const show = (rs: Row[]) => JSON.stringify(rs.map((r) => [r.version, r.prev]));
  assert.ok(rows1.length === 1 && !!rows1[0].version && rows1[0].prev === null
    && rows2.length === 2 && rows2[1].prev === "older0000000" && rows2[1].version === rows1[0].version,
    `1・2 回目=${show(rows1)} ／ 版を変えた後=${show(rows2)}`);
});

// ---- **Strengthened (new): two made-up gates stopping together**. The contract test keeps the check with the real peer-guard and
//   payload-guard; this one does not depend on their state, and also looks at the one JSON, the header and the ledger's "by"
// ---- **強めた（新しい検査）: 作り物の門 2 本が同時に止める**。本物の peer-guard と payload-guard で見る検査は契約試験に残した。こちらはその状態に依らず、
//   1 つの JSON・見出し・台帳の by まで見る
test("dispatch: **写しの門 2 本が同時に止めたら、理由を 2 つとも 1 つの JSON で渡し、台帳の by に 2 本残す**", () => {
  const h = join(tmp("dp-two-"), "hooks");
  mkdirSync(join(h, "lib"), { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  cpSync(join(HOOKS, "lib", "gate.mts"), join(h, "lib", "gate.mts"));
  for (const [f, why] of [["x.mts", "WHY-X"], ["y.mts", "WHY-Y"]]) {
    writeFileSync(join(h, f), `process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "${why}" } }) + "\\n");\n`);
  }
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: [{ matcher: "*", script: "x.mts" }, { matcher: "*", script: "y.mts" }] }));
  const r = run(join(h, ENTRY), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "T-two" });
  const lines = r.stdout.split("\n").filter((l) => l.trim());
  assert.equal(lines.length, 1, r.stdout.slice(0, 200));
  const why = String((JSON.parse(lines[0]).hookSpecificOutput as Row).permissionDecisionReason);
  assert.ok(why.includes("WHY-X") && why.includes("WHY-Y") && why.includes("2つの機構が同時に止めた"), why.slice(0, 200));
  const blk = dispRows(r.rows).filter((x) => x.rule === "block");
  assert.deepEqual(blk.map((x) => x.by), [["x.mts", "y.mts"]]);
});

// ---- a gate's plain text reaches the model (2026-12-04, maynae 0.19.2) / 門の素の文がモデルに届く ----
test("入口: PreToolUse・PostToolUse の素の文は additionalContext に包む。JSON とほかの行事はそのまま", async () => {
  const { wrapPlain } = await import(pathToFileURL(DISP).href) as { wrapPlain: (l: string[], e?: string) => string[] };
  assert.deepEqual(JSON.parse(wrapPlain(["**note** text"], "PreToolUse")[0]),
    { hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: "**note** text" } });
  assert.equal(JSON.parse(wrapPlain(["x"], "PostToolUse")[0]).hookSpecificOutput.hookEventName, "PostToolUse");
  const j = JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: "a" } });
  assert.deepEqual(wrapPlain([j], "PreToolUse"), [j]);
  assert.deepEqual(wrapPlain(["x"], "UserPromptSubmit"), ["x"]);
  assert.deepEqual(wrapPlain(["x"], "Stop"), ["x"]);
});

// ---- **vicara next to the maynae plugin** (2026-12-28, hooks/lib/rest.mts): the shared gates are left to maynae only where its fresh mark is seen
// ---- **maynae のプラグインと並べて使う**（2026-12-28）: 共通の門を任せるのは、maynae の新しい印を見た会話だけ
const REST = join(HOOKS, "lib", "rest.mts");
const { rest, atLeast, settingsReach } = await import(pathToFileURL(REST).href) as typeof import("../hooks/lib/rest.mts");
/** A small plugin with one shared gate and one of vicara's own; each writes its name when it runs / 共通の門 1 本と vicara だけの門 1 本の小さな写し。走ると名を書く */
const pair = (need = "1.9.0") => {
  const root = tmp("dp-rest-"), h = join(root, "p", "hooks"), v = join(root, "p", "vendor", "maynae", "hooks"), data = join(root, "p", "data"), st = join(root, "st"), ran = join(root, "ran");
  for (const d of [join(h, "lib"), join(v, "lib"), data, join(st, "entry"), join(root, "home")]) mkdirSync(d, { recursive: true });
  cpSync(DISP, join(h, ENTRY));
  for (const f of ["gate.mts", "rest.mts"]) cpSync(join(HOOKS, "lib", f), join(h, "lib", f));
  cpSync(join(PLUGIN, "vendor", "maynae", "hooks", "lib", "gate.mts"), join(v, "lib", "gate.mts"));
  for (const [f, n] of [[join(v, "s.mts"), "shared"], [join(h, "own.mts"), "own"]])
    writeFileSync(f, `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(ran)}, "${n} ");\n`);
  const rows = [{ script: "../vendor/maynae/hooks/s.mts" }, { script: "own.mts" }];
  writeFileSync(join(h, "registry.json"), JSON.stringify({ PreToolUse: rows, Stop: rows, SessionStart: rows }));
  writeFileSync(join(data, "env-defaults.json"), JSON.stringify({ _why: "w", MAYNAE_BRAND: "b", MAYNAE_AGENT_NS: "n" }));
  writeFileSync(join(data, "maynae-plugin.json"), JSON.stringify({ commit: "c", version: need }));
  const named = join(root, "named.json"), mark = join(st, "entry", "T-rest");
  writeFileSync(named, JSON.stringify({ MAYNAE_BRAND: "b", MAYNAE_AGENT_NS: "n" }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(root, "home"), XDG_STATE_HOME: root, MAYNAE_STATE_DIR: st, MAYNAE_GUARD_LOG: join(root, "g.jsonl"), MAYNAE_DEFAULTS_FILE: named };
  /** Run the entry once: the gates that ran, in name order, and the notes / 入口を 1 回。走った門（名の順）と、残した行 */
  const go = (event = "PreToolUse", e: NodeJS.ProcessEnv = env, session = "T-rest") => {
    for (const f of [ran, join(root, "g.jsonl")]) rmSync(f, { force: true });
    const r = spawnSync("node", [join(h, ENTRY)], { input: JSON.stringify({ hook_event_name: event, tool_name: "Bash", tool_input: { command: "ls" }, session_id: session }), encoding: "utf-8", env: { ...e, XDG_STATE_HOME: root }, cwd: root, timeout: 90_000 });
    assert.equal(r.status, 0, r.stderr);
    return { ran: existsSync(ran) ? readFileSync(ran, "utf8").trim().split(" ").sort().join(" ") : "",
      notes: rowsOf(join(root, "g.jsonl")).filter((x) => x.rule === "maynae_rest").map((x) => x.state) };
  };
  const put = (version: string, agoMs = 0) => { writeFileSync(mark, version + "\n"); const at = new Date(Date.now() - agoMs); utimesSync(mark, at, at); };
  return { h, data, env, mark, named, go, put };
};

test("dispatch: maynae の新しい印が在る会話でだけ、共通の門を maynae に任せる。vicara だけの門はいつも走る", () => {
  const p = pair();
  assert.deepEqual(p.go(), { ran: "own shared", notes: [] }, "印が無い");
  p.put("1.9.0");
  assert.deepEqual(p.go(), { ran: "own", notes: [] }, "新しい印");
  assert.equal(p.go("PreToolUse", p.env, "T-other").ran, "own shared", "ほかの会話の印では任せない");
  p.put("1.9.0");
  assert.deepEqual(p.go("Stop"), { ran: "own", notes: ["resting"] });
});

test("dispatch: maynae が止まったら、その行事から共通の門がまた走る。古い印は消え、次の行事からは待たない", () => {
  const p = pair();
  p.put("1.9.0", 3_600_000);
  assert.deepEqual(p.go(), { ran: "own shared", notes: ["gone"] });
  assert.ok(!existsSync(p.mark));
  assert.deepEqual(p.go(), { ran: "own shared", notes: [] });
});

test("dispatch: maynae の版が取り込んだ版より古い・設定が届いていない・決める部品が無いときは、共通の門を vicara が走らせる", () => {
  const p = pair();
  p.put("1.8.9");
  assert.deepEqual(p.go("Stop"), { ran: "own shared", notes: ["old"] });
  p.put("1.10.0");
  assert.equal(p.go().ran, "own", "1.10.0 は 1.9.0 より新しい");
  const { MAYNAE_DEFAULTS_FILE: _, ...without } = p.env;
  p.put("1.9.0");
  assert.deepEqual(p.go("Stop", without), { ran: "own shared", notes: ["settings"] }, "名指しが無い");
  p.put("1.9.0");
  assert.equal(p.go("PreToolUse", { ...p.env, MAYNAE_DEFAULTS_FILE: "named.json" }).ran, "own shared", "maynae は相対の道を読まない");
  writeFileSync(p.named, JSON.stringify({ MAYNAE_BRAND: "b" }));
  p.put("1.9.0");
  assert.equal(p.go().ran, "own shared", "鍵が 1 つ足りない");
  writeFileSync(p.named, JSON.stringify({ MAYNAE_BRAND: "b", MAYNAE_AGENT_NS: "x" }));
  p.put("1.9.0");
  assert.equal(p.go().ran, "own shared", "値が違う");
  writeFileSync(p.named, JSON.stringify({ MAYNAE_BRAND: "b", MAYNAE_AGENT_NS: "n", MAYNAE_OBSERVE: "2099-01-01" }));
  p.put("1.9.0");
  assert.equal(p.go().ran, "own shared", "鍵が 1 つ多い（maynae の門だけが止めなくなる）");
  writeFileSync(p.named, JSON.stringify({ MAYNAE_BRAND: "b", MAYNAE_AGENT_NS: "n" }));
  p.put("1.9.0");
  assert.equal(p.go().ran, "own");
  p.put("1.9.0");
  rmSync(join(p.data, "maynae-plugin.json"));
  assert.equal(p.go().ran, "own shared", "取り込んだ版が分からない");
  unlinkSync(join(p.h, "lib", "rest.mts"));
  p.put("1.9.0");
  assert.equal(p.go().ran, "own shared", "決める部品が無い");
});

test("dispatch: 同じ行事の印が少し遅れて来ても、待って任せる。会話の始めに待つのは、maynae へ渡す設定が在るときだけ", async () => {
  const p = pair(), scripts = ["../vendor/maynae/hooks/s.mts", "own.mts"];
  const ask = (event: string, env = p.env, wait = 5000) => rest(scripts, { event, session: "T-rest", env, data: p.data, started: Date.now(), wait });
  p.put("1.9.0", 3_600_000);
  setTimeout(() => p.put("1.9.0"), 150);
  assert.deepEqual((await ask("PreToolUse")).scripts, ["own.mts"]);
  rmSync(p.mark);
  setTimeout(() => p.put("1.9.0"), 150);
  assert.deepEqual((await ask("SessionStart")).scripts, ["own.mts"]);
  rmSync(p.mark);
  const { MAYNAE_DEFAULTS_FILE: _, ...without } = p.env;
  for (const [event, env] of [["SessionStart", without], ["PreToolUse", p.env]] as const) {
    const t = Date.now();
    assert.deepEqual((await ask(event, env, 60_000)).scripts, scripts);
    assert.ok(Date.now() - t < 30_000, "待たない");
  }
  assert.ok(atLeast("0.39.0", "0.38.25") && atLeast("0.38.25", "0.38.25") && !atLeast("0.38.9", "0.38.25") && !atLeast("", "0.1.0") && !atLeast("1.0.0", ""));
});

test("dispatch: maynae へ渡す設定の file は、vicara が共通の門に渡す設定と同じ物を指す", () => {
  const read = (f: string) => JSON.parse(readFileSync(join(PLUGIN, "data", f), "utf8")) as Record<string, string>;
  const mine = read("env-defaults.json"), theirs = read("maynae-defaults.json"), keys = (o: object) => Object.keys(o).filter((k) => k.startsWith("MAYNAE_")).sort();
  assert.deepEqual(keys(theirs), keys(mine));
  assert.ok(settingsReach({ MAYNAE_DEFAULTS_FILE: join(PLUGIN, "data", "maynae-defaults.json") }, join(PLUGIN, "data")));
  for (const k of ["MAYNAE_PLAIN_CORE", "MAYNAE_HANDOFF_TOOL", "MAYNAE_ROUNDS_CORE", "MAYNAE_WORDS_FILE"]) assert.ok(existsSync(resolve(PLUGIN, "data", theirs[k])), k);
});

//   With both plugins on, the same bodies exist under two names; the entry hands the gates vicara's real settings, so both must be bound /
//   両方の plugin を入れると、同じ体が 2 つの名で在る。入口が門に渡す本物の設定で、どちらの名の体も縛られるかを見る
test("dispatch: vicara: の名の体も maynae: の名の体も、入口から呼ばれた門が同じに守る", () => {
  const st = tmp("dp-ns-");
  const stopped = (who: string): boolean => run(DISP, { session_id: "T-ns", cwd: st, hook_event_name: "PreToolUse", agent_id: "a1", agent_type: who, tool_name: "Read",
    tool_input: { file_path: "/tmp/a.txt" } }, { MAYNAE_GUARD_LOG: join(st, "g.jsonl") }).stdout.includes('"deny"');
  assert.deepEqual(["vicara:blind-reader", "maynae:blind-reader", "other:blind-reader"].map(stopped), [true, true, false]);
  const set = JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf8")) as Record<string, string>;
  const peers = set.MAYNAE_REVIEW_UNNAMED_AGENTS.split(",");
  assert.deepEqual(set.MAYNAE_AGENT_NS.split(",").filter((n) => !peers.includes(`${n}:peer`)), [], "査読の体の名の一覧にも、同じ名を書く");
});

test("dispatch: vicara が任せる共通の門は、取り込んだ maynae の登録に、同じ行事・同じ道具で全部在る", () => {
  type Reg = Record<string, { script: string; matcher?: string; on_failure?: boolean }[]>;
  const read = (p: string) => JSON.parse(readFileSync(join(PLUGIN, p), "utf8"));
  const mine = read("hooks/registry.json") as Reg, theirs = read("vendor/maynae/hooks/registry.json") as Reg;
  const key = (r: Reg[string][number]) => JSON.stringify([r.script.split("/").at(-1), r.matcher ?? "*", !!r.on_failure]);
  let n = 0;
  for (const [event, rows] of Object.entries(mine)) for (const r of Array.isArray(rows) ? rows : []) {
    if (!r.script.startsWith("../vendor/maynae/hooks/")) continue;
    n++;
    assert.ok((theirs[event] ?? []).some((x) => key(x) === key(r)), `${event} ${key(r)}`);
  }
  assert.ok(n > 30, String(n));
  const calls = (p: string) => Object.entries(read(p).hooks as Record<string, { matcher?: string }[]>).map(([e, g]) => [e, g.map((x) => x.matcher ?? "*")]).sort();
  assert.deepEqual(calls("vendor/maynae/hooks/hooks.json"), calls("hooks/hooks.json"));
});
