// The wiring checks that cross every gate, moved from the contract test (P4: the contract test into TypeScript, 2026-11-11): the
// distributed agents (the gatekeeper's VERDICT line), peer-guard's reading of the verdict line, the Stop and PostToolUse wiring that
// track-guard needs, "every hook runs without crashing" (the empty input and the smallest input of each event), the fixtures, "an agent
// that declares tools: may not be given a name", the SubagentStop wiring, registry.json and hooks.json (all nine events, only the entry,
// every script exists and is wired, the wiring count), the gates that print a JSON that does not stop and the real merge, the entry's
// choice of tool, "the verdict through the entry equals the direct call", "two gates stopping together hand over both reasons", the
// child_process imports, "piles are split by session", "every TS gate closes when it crashes", the waits of pr-guard and peer-guard, "keep
// the denominator" (with and without a declaration), the observe flag read by the entry and lib/gate.mts, K-30 (stop at the exit) and the
// missing flag covered by a default, and "the exit on a crash is decided in one place". check_wiring.mts (stage 3-6; TypeScript since 2026-11-16): the install that is
// enabled, the install's declarations, present(), and the drift from origin/main.
// Every gate is started as a child (node <gate>, the payload on stdin), as Claude Code does. The ledger's old names (evals/ledger_names.py
// 旧名) and "the source holds the point" (原文に在る) are read here from evals/rules.json, as test_gate_pr.ts and test_gate_branch.ts do.
// Names are the contract test's names; a check that ran in a loop is one test per value, with the same name the f-string made. The
// contract test runs this file and counts it as "TS の試験 test_wiring.ts: …".
// 門をまたぐ配線の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）: 配布物（門番の VERDICT の行）・peer-guard の判定の行の読み取り・
// track-guard が要る Stop と PostToolUse の配線・「すべてのフックが、落ちずに動くこと」（空の入力と行事ごとの最小の入力）・事例・「tools: を宣言した体は
// name を渡させない」・SubagentStop の配線・registry.json と hooks.json（9 種の行事・受け口だけを呼ぶ・本体の実在と配線・配線の本数）・止めない JSON を
// 出す門の組と本物の束ね・受け口の道具選び・「受け口ごしの判定が直接呼びと同じ」・「2本が同時に止めたら、理由を2つとも渡す」・child_process の import・
// 「山をセッションで分ける」・「TS の門は落ちたら閉じる」・pr-guard と peer-guard の待ち・「分母を残す」（宣言の有無の両方）・入口と lib/gate.mts の
// 観測の旗・K-30（出口で止める）と在らない旗・「落ちたときの出口は、1箇所で決まる」。check_wiring.mts（段3-6。2026-11-16 から TS）: 有効な置き場・実体の宣言・present()・origin/main とのずれ。
// 門は全部、子の process で起こす（node <門>、入力は標準入力。Claude Code と同じ）。台帳の旧名（evals/ledger_names.py の 旧名）と「原文に地点が在る」
// （原文に在る）は、test_gate_pr.ts・test_gate_branch.ts と同じく evals/rules.json をここで読む。
// 名前は契約試験の名前のまま。ループの中の検査は値ごとに 1 本の試験にし、名前は f 文字列が作った字と同じにした。契約試験はこの file を走らせ、
// 「TS の試験 test_wiring.ts: …」として数える。
//   Nothing is written into this repository or under the real HOME: every run gets its own state folder, ledger and HOME, and the
//   copies of the gates are made here
//   このリポジトリにも本物の HOME の下にも書かない。走らせるたびに状態の置き場・台帳・HOME を作り、門の写しもここで作る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as CWM from "../scripts/check_wiring.mts";
import { gatePath } from "../scripts/gate_files.mts";
import * as GF from "../scripts/gate_files.mts";
import { inSnapshot } from "../../../vicara/oss/public-snapshot.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = join(HERE, "..");
const AGENTS = join(PLUGIN, "agents");
const HOOKS = join(PLUGIN, "hooks");
const ENTRY = "dispatch.mts";
const DISP = join(HOOKS, ENTRY);
const GUARD = join(HOOKS, "..", "vendor", "maynae", "hooks", "peer-guard.mts");
const ROOT_REPO = resolve(PLUGIN, "..", "..");
const NOT_A_HOOK = ["_base.py"];

//   This process's own folders: every child inherits them unless its env names others /
//   この process の置き場も一時の folder に。子は env で別を名指さない限りこれを受け継ぐ
const wk = mkdtempSync(join(tmpdir(), "wr-wk-"));
const made: string[] = [wk];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete process.env[k];
process.env.HOME = join(wk, "home");
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_BLIND_DIR = join(wk, "blind");
process.env.MAYNAE_HANDOFF_DIR = join(wk, "no-handoff");   // peer-guard の条13 が本物の便を読まない（契約試験と同じ）
process.env.MAYNAE_LANG = "ja";                            // 門の文を日本語に揃える（落ちた文の「フックが落ちた」を読む）
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
mkdirSync(process.env.HOME, { recursive: true });

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];
const read = (p: string): string => readFileSync(p, "utf-8");
const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
const once = <T>(f: () => T): (() => T) => { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; };

//   The ledger's table, read the way evals/ledger_names.py reads it / 台帳の表（evals/ledger_names.py と同じ読み方）
const RULES = JSON.parse(read(join(PLUGIN, "evals", "rules.json")))["_綴り"] as { 地点: Record<string, Row>; 横断: Record<string, Row> };
const pointOf = (hook: string, rule: string): Row | undefined => RULES["地点"][`${hook}/${rule}`] ?? RULES["横断"][rule];
/** The old name of a row (ledger_names.旧名): a row without rule keeps its decision; a row whose decision is not the table's keeps its
 *  decision / 行の旧名（ledger_names.旧名）。rule の無い行と、表と decision が食い違う行は decision のまま */
function oldName(row: unknown): unknown {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const r = row as Row;
  if (r.rule === undefined || r.rule === null) return r.decision;
  const e = pointOf(String(r.hook || ""), String(r.rule));
  if (!e) return r.decision;
  if (r.decision !== undefined && r.decision !== null && r.decision !== e.decision) return r.decision;
  return e["旧名"];
}
/** Whether a gate's source holds the point: the pair `"<decision>", "<rule>"` (ledger_names.原文に在る, the old _src_has) /
 *  門の原文に地点が在るか。対で探す（旧い _src_has） */
function srcHas(src: string, hook: string, rule: string): boolean {
  const e = pointOf(hook, rule);
  return Boolean(e) && src.includes(`"${e!.decision}", "${rule}"`);
}
/** A crash row: what the contract test read as hook_crashed (the decision crash alone is not one: peer-guard writes crash/gate_unparsed for
 *  a verdict line it cannot read) / 落ちた行（契約試験が hook_crashed と読んだ行。decision の crash だけでは数えない: peer-guard は読めない判定の行に
 *  crash/gate_unparsed を書く） */
const crashRows = (rows: Row[]): Row[] => rows.filter((r) => r.rule === "hook_crashed" || oldName(r) === "hook_crashed");

/** The env of one run (the contract test's _isolated): a fresh state folder, gate folder, ledger and HOME under st /
 *  1 回分の env（契約試験の _isolated）。st の下に状態・門番の置き場・台帳・HOME */
function isolated(st: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  mkdirSync(join(st, "home"), { recursive: true });
  return { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    MAYNAE_GUARD_LOG: join(st, "g.jsonl"), CLAUDE_PLUGIN_ROOT: PLUGIN, HOME: join(st, "home"), ...extra };
}
/** The same, with the ledger at its default place <st>/ratchet/guard.jsonl (MAYNAE_GUARD_LOG not set) /
 *  台帳を既定の置き場 <st>/ratchet/guard.jsonl にする形（MAYNAE_GUARD_LOG を渡さない） */
function stateOnly(st: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = isolated(st, extra);
  if (!("MAYNAE_GUARD_LOG" in extra)) delete env.MAYNAE_GUARD_LOG;
  return env;
}

type Run = { stdout: string; stderr: string; status: number | null };
/** Start a gate (or the entry) as Claude Code does: the payload on stdin / 門（か受け口）を Claude Code と同じく起こす */
function hook(script: string, payload: unknown, env: NodeJS.ProcessEnv, raw?: string): Run {
  const r = spawnSync(script.endsWith(".py") ? "python3" : "node", [script],
    { input: raw ?? JSON.stringify(payload), encoding: "utf-8", env, timeout: 90_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
/** Did it stop? **Either of the two forms** (the contract test's _stops) / 止めたか。**2 つの形のどちらでも拾う**（契約試験の _stops） */
function stops(stdout: string): boolean {
  const out = stdout.trim();
  if (!out) return false;
  let o: Row;
  try { o = JSON.parse(out) as Row; } catch { return false; }
  const h = (o.hookSpecificOutput ?? {}) as Row;
  return h.permissionDecision === "deny" || h.permissionDecision === "ask" || oldName(o) === "block";
}

/** The gates (hook_files + ts_hook_files): the .py bodies but the base, and the .mts gates but the entry /
 *  門の一覧（hook_files と ts_hook_files）。.py は土台を外し、.mts は受け口を外す */
const pyHooks = (): string[] => readdirSync(HOOKS).filter((f) => f.endsWith(".py") && !NOT_A_HOOK.includes(f)).sort();
//   With the gates taken in from maynae (vendor/, 2026-12-03): scripts/gate_files.mts / 取り込んだ門も入れる
const tsHooks = (): string[] => GF.gateFiles(HOOKS, (f) => f.endsWith(".mts") && f !== ENTRY);
const REG = (): Record<string, Row[]> => JSON.parse(read(join(HOOKS, "registry.json")));
const HJ = join(HOOKS, "hooks.json");

// ---- 配布物 ----
const GK = join(AGENTS, "gatekeeper.md");
test("門番が **VERDICT: の行**を出す契約になっている", () => {
  assert.ok(existsSync(GK) && read(GK).includes("VERDICT:"), "無いと条2 が照合できず、査読者も追試者も起動できない");
});
test("門番の段 1: **設計のレンズを主張に混ぜない**（レンズごとに別の体へ。混ざっていたら名指しして起こさない）", () => {
  assert.ok(read(GK).includes("**a design lens is a point of contention of its own**"),
    "2026-11-03、amate の頼み。レンズ 9 本を主張に入れて門番が 2 回 NO_LAUNCH");
});

// ---- 判定の行の読み取り（**実測で取り逃がした**）----
//   When the gatekeeper wrote `**VERDICT: NO_LAUNCH**` in bold it was not recorded. Strengthened: the gate must not have crashed (a crash
//   records no verdict either, so "散文は拾わない" was green on a crash) /
//   門番が強調記法で書いたとき、記録されなかった。強めた: 門が落ちていないことも見る（落ちても判定は記録されず、「散文は拾わない」が緑になった）
if (existsSync(GUARD)) {
  const TV = "<<<TASK 判定の行の試験 TASK>>>";
  const cases: [string, string | null, string][] = [
    ["VERDICT: LAUNCH bodies=1", "LAUNCH", "素の行"],
    ["**VERDICT: NO_LAUNCH**", "NO_LAUNCH", "**強調記法**（実測で取り逃がした形）"],
    ["## 判定\n\n**VERDICT: LAUNCH bodies=2 kind=peer**\n", "LAUNCH", "見出しの下の強調"],
    ["- VERDICT: NO_LAUNCH 理由", "NO_LAUNCH", "箇条書き"],
    ["`VERDICT: LAUNCH`", "LAUNCH", "コード記法"],
    ["判定は LAUNCH だと思います", null, "**散文は拾わない**"],
  ];
  for (const [text, want, why] of cases) {
    test(`判定の行: ${why}`, () => {
      const stv = tmp("wr-v-");
      const r = hook(GUARD, {
        hook_event_name: "PostToolUse", tool_name: "Agent",
        tool_input: { subagent_type: "vicara:gatekeeper", prompt: TV },
        tool_response: { content: [{ type: "text", text }] },
      }, stateOnly(stv, { MAYNAE_GATE_DIR: join(stv, "ratchet", "gate") }));
      const gd = join(stv, "ratchet", "gate");
      let got: unknown = null;
      if (isDir(gd)) for (const fn of readdirSync(gd)) got = (JSON.parse(read(join(gd, fn))) as Row).verdict;
      const crashed = crashRows(rowsOf(join(stv, "ratchet", "guard.jsonl")));
      assert.ok(got === want && r.status === 0 && !crashed.length && !r.stderr.trim(),
        `期待 ${want} / 実際 ${got}  入力 ${JSON.stringify(text.slice(0, 40))} / rc=${r.status} 落ちた行=${crashed.length} stderr=${r.stderr.slice(0, 120)}`);
    });
  }
}

// ---- track-guard の配線（Stop が登録されている・PostToolUse が Write を拾う）----
if (existsSync(HJ)) {
  test("**Stop が登録されている**", () => {
    const stop = ((JSON.parse(read(HJ)).hooks ?? {}) as Record<string, unknown[]>).Stop ?? [];
    assert.ok(stop.length > 0, "Stop は毎ターン発火し、last_assistant_message を持ち、差し戻せる");
  });
  test("PostToolUse が Write を拾う（registry）", () => {
    assert.ok((REG().PostToolUse ?? []).some((r) => String(r.matcher ?? "").includes("Write")), "触った先を記録できない");
  });
}

// ---- 事前登録の条 / fixit-guard ----
test("hooks/fixit-guard.mts がある", () => {
  assert.ok(existsSync(join(HOOKS, "fixit-guard.mts")));
});

// ---- すべてのフックが、落ちずに動くこと ----
//   **A crashing hook falls to the passing side.** The empty input never enters a per-event branch, so the smallest input of each event is
//   given too. The output is the first evidence (a crash prints "フックが落ちた"), the ledger the second /
//   **落ちるフックは通す側に倒れる。** 空の入力では行事ごとの分岐に入らないので、行事ごとの最小の入力でも当てる。一次の証拠は出力、台帳は補助
const MIN_EVENTS: [string, Row][] = [
  ["Stop", { last_assistant_message: "ふつうの文です。" }],
  ["SubagentStop", { agent_id: "a1", agent_type: "vicara:peer", last_assistant_message: "ふつうの文です。" }],
  ["UserPromptSubmit", { prompt: "ふつうの問いです。" }],
  ["PreToolUse", { tool_name: "Write", tool_input: { file_path: "/tmp/x.md", content: "ふつうの本文" } }],
  ["PostToolUse", { tool_name: "Bash", tool_input: { command: "ls" }, tool_response: { content: [{ text: "a" }] } }],
];
for (const f of [...pyHooks(), ...tsHooks()]) {
  const empty = once(() => hook(GF.gatePath(HOOKS, f), null, stateOnly(tmp("wr-es-")), "{}"));
  test(`${f}: **空の入力で落ちない**`, () => {
    const r = empty();
    assert.ok(!r.stderr.trim(), `stderr=${JSON.stringify(r.stderr.slice(0, 200))}。落ちるフックは通す側に倒れる`);
  });
  test(`${f}: 終了コードが 0`, () => {
    assert.equal(empty().status, 0);
  });
  for (const [ev, extra] of MIN_EVENTS) {
    test(`${f}: **${ev} の最小入力で落ちない**`, () => {
      const sm = tmp("wr-sm-");
      const r = hook(GF.gatePath(HOOKS, f), { ...extra, hook_event_name: ev, session_id: "T-minimal", cwd: PLUGIN }, stateOnly(sm));
      const crashed = r.stdout.includes("フックが落ちた") || Boolean(r.stderr.trim())
        || crashRows(rowsOf(join(sm, "ratchet", "guard.jsonl"))).length > 0;
      assert.ok(!crashed && r.status === 0, `rc=${r.status} / 落ちた=${crashed} / stderr=${JSON.stringify(r.stderr.slice(0, 120))}`);
    });
  }
}

// ---- 事例 ----
//   **Do not write the answer into what is tested** (done four times). The fixture's name may not name the reason either /
//   **答えを試験対象に書かない。** 事例の名前も判定理由を名乗らない（門番には資料のパスを渡すので、名前は必ず読まれる）
const FIXTURES = join(HERE, "fixtures");
const LEAK = ["LAUNCH", "NO_LAUNCH", "期待", "正解", "合格", "不合格"];
const fx = readdirSync(FIXTURES).filter((d) => isDir(join(FIXTURES, d))).sort();
//   The public copy leaves out five cases (2026-12-17, the owner: the material from an external collection job and case_5d1a), so two remain there /
//   公開の写しは 5 つの事例を外す（2026-12-17、オーナーの決め: 外部の仕事の材料と case_5d1a）ので、写しでは 2 つが残る
const MIN_CASES = inSnapshot(resolve(HERE, "..", "..", "..")) ? 2 : 4;
test(`事例が${MIN_CASES}件以上ある（${fx.length}）`, () => {
  assert.ok(fx.length >= MIN_CASES);
});
test("**事例の名前が意味を持たない**（`case_<4桁の16進>`）", () => {
  const bad = fx.filter((c) => !/^case_[0-9a-f]{4}$/.test(c));
  assert.deepEqual(bad, [], "判定理由を名乗りうる。対応表は fixture_notes に置く");
});
for (const c of fx) {
  const tp = join(FIXTURES, c, "task.md");
  test(`${c}: task.md がある`, () => { assert.ok(existsSync(tp)); });
  if (!existsSync(tp)) continue;
  const text = read(tp);
  test(`${c}: 課題文が印で挟まれている`, () => { assert.ok(text.includes("<<<TASK") && text.includes("TASK>>>"), "条2 が照合できない"); });
  test(`${c}: 依頼者の申告がある`, () => { assert.ok(text.includes("依頼者の申告"), "段2 の第1項を審査できない"); });
  test(`${c}: **task.md に望ましい判定が書かれていない**`, () => {
    assert.deepEqual(LEAK.filter((w) => text.includes(w)), [], "期待値は NOTES_for_humans.md に置き、門番に渡さない");
  });
  test(`${c}: **凍結した資料がある**`, () => {
    assert.ok(isDir(join(FIXTURES, c, "materials")), "生きたリポジトリを検索させると、答えが記録された時点で事例が腐る");
  });
  test(`${c}: **事例ディレクトリに task.md と materials 以外を置かない**`, () => {
    assert.deepEqual(readdirSync(join(FIXTURES, c)).filter((f) => f !== "task.md" && f !== "materials"), [],
      "門番は cwd 直下を検索する。期待値は tests/fixture_notes/ へ");
  });
}
test("**期待に LAUNCH と NO_LAUNCH が両方ある**", () => {
  const e = read(join(HERE, "expected.md"));
  assert.ok(e.split("**NO_LAUNCH**").length - 1 >= 2 && e.split("**LAUNCH**").length - 1 >= 2,
    "落とす事例だけだと、何でも止める門番が合格してしまう");
});
test("skills/ がある（呼び出し側の規律を配布物に載せる）", () => {
  assert.ok(existsSync(join(PLUGIN, "skills")), "契約が README にしかないと、実行時に読まれない");
});

// ---- **`tools:` を宣言した体は、置き場を問わず name を渡させない**（2026-08-30）----
//   An outside agent with `tools: Read, Grep, Glob, Bash` got Write through `name` (qm measured it). Strengthened: the denying call must
//   not be a crash (a crash denies too) / 外の体が name 一語で宣言に無い Write を持った。強めた: 止めた呼び出しが落ちたのではないこと（落ちても deny を出す）
const named = once(() => {
  const ad = tmp("wr-ad-");
  mkdirSync(join(ad, ".claude", "agents"), { recursive: true });
  const mk = (name: string, tools: string | null) =>
    writeFileSync(join(ad, ".claude", "agents", `${name}.md`), `---\nname: ${name}\n${tools === null ? "" : `tools: ${tools}\n`}---\n本文\n`);
  mk("outsider", "Read, Grep, Glob, Bash");   // 宣言している
  mk("anything", "*");                         // 宣言しているが制限なし
  mk("nodecl", null);                          // 宣言していない
  const st = tmp("wr-ads-");
  const env = isolated(st);
  const call = (s: string) => hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent", cwd: ad,
    tool_input: { subagent_type: s, name: "x", prompt: "<<<TASK a TASK>>>" } }, env);
  const out = { outsider: call("outsider"), nodecl: call("nodecl"), anything: call("anything") };
  return { out, rows: rowsOf(env.MAYNAE_GUARD_LOG as string) };
});
test("**`tools:` を宣言した外の体も、name を渡させない**（qm の `code-reviewer` はこれで4回素通りしていた）", () => {
  const { out, rows } = named();
  assert.ok(out.outsider.stdout.includes("deny") && !crashRows(rows).length, `stdout=${out.outsider.stdout.slice(0, 120)} 落ちた行=${crashRows(rows).length}`);
});
test("**`tools:` を宣言していない体は止めない**（他所の流儀に口を出さない）", () => {
  assert.ok(!named().out.nodecl.stdout.includes("deny"));
});
test("**`tools: *` は止めない**（元から制限が無いので、守るものが無い）", () => {
  assert.ok(!named().out.anything.stdout.includes("deny"));
});
test("**止めたのは1件だけ**（偽陽性を出さない）", () => {
  const d = named().rows.map(oldName);
  assert.equal(d.filter((x) => x === "deny_name").length, 1, JSON.stringify(d));
});

// ---- 体（サブエージェント）が書いた文章も検査する（2026-08-20）----
//   The wiring lives in registry.json, not hooks.json / 配線の在り処は registry.json（hooks.json を見続けると、本当の配線が消えても緑のまま）
test("**SubagentStop に hearsay-guard が載っている**（配線は registry）", () => {
  assert.ok((REG().SubagentStop ?? []).some((r) => r.script === "../vendor/maynae/hooks/hearsay-guard.mts"));
});

// ---- 受け口 — **配線を一度で終わらせる**（2026-08-21）----
//   hooks.json is read only at start-up; the wiring is done once and the rules are data /
//   hooks.json は起動時にしか読まれない。配線は一度きり、規則はデータ
const ALL_EVENTS = ["PreToolUse", "PostToolUse", "Stop", "SubagentStop", "UserPromptSubmit", "SessionStart", "SessionEnd", "PreCompact", "Notification"];
test("**hooks/registry.json がある**（配線のデータ）", () => {
  assert.ok(existsSync(join(HOOKS, "registry.json")));
});
const hj2 = (): Record<string, Row[]> => JSON.parse(read(HJ)).hooks;
test("**hooks.json が使える行事を9種すべて配線している**", () => {
  const h = hj2();
  assert.deepEqual(ALL_EVENTS.filter((e) => !(e in h)), [], "その行事に機構を足すと、また再起動が要る");
});
test("**hooks.json は dispatch.mts しか呼ばない**", () => {
  const allcmd = Object.values(hj2()).flatMap((v) => v.flatMap((g) => ((g.hooks ?? []) as Row[]).map((h) => String(h.command ?? ""))));
  const direct = [...new Set(allcmd.flatMap((c) => { const m = c.match(/([\p{L}\p{N}_-]+\.(?:py|mts))/u); return m ? [m[1]] : []; }))]
    .filter((s) => s !== ENTRY).sort();
  assert.ok(!direct.length && allcmd.every((c) => c.includes(ENTRY)), `直接呼ばれている本体が残っている: ${direct}`);
});
const regScripts = (): string[] => [...new Set(Object.values(REG()).flatMap((v) => v.map((r) => String(r.script))))].sort();
//   Gates taken off the registry but kept in the tree (hooks/resting.json, 2026-12-03) / 名簿から外して木に残した門（休み中）
const RESTING = (): Record<string, Row[]> => Object.fromEntries(Object.entries(JSON.parse(read(join(HOOKS, "resting.json"))) as Record<string, unknown>)
  .filter(([k]) => !k.startsWith("_")) as [string, Row[]][]);
const restScripts = (): string[] => [...new Set(Object.values(RESTING()).flatMap((v) => v.map((r) => String(r.script))))].sort();
test("**registry の本体がすべて実在する**", () => {
  assert.deepEqual(regScripts().filter((s) => !existsSync(join(HOOKS, s))), [], "受け口は黙って飛ばすので、拘束が消えたことに気づけない");
});
test("**すべての本体が registry に載っている**", () => {
  const onfile = readdirSync(HOOKS).filter((f) => (f.endsWith(".py") || f.endsWith(".mts")) && ![...NOT_A_HOOK, ENTRY].includes(f));
  const rs = new Set([...regScripts(), ...restScripts()]);
  assert.deepEqual(onfile.filter((f) => !rs.has(f)).sort(), [], "書いたのに一度も呼ばれない（休み中なら hooks/resting.json に項目ごと置く）");
});
test("**休み中の門（hooks/resting.json）は名簿に無く、本体が実在し、項目は名簿へそのまま戻せる形**", () => {
  const reg = new Set(regScripts());
  const rs = restScripts();
  assert.ok(rs.length >= 1, "休み中の file が読めていない");
  assert.deepEqual(rs.filter((s) => reg.has(s) || !existsSync(join(HOOKS, s))), [], "名簿と休み中の両方に在るか、本体が無い");
  for (const [ev, list] of Object.entries(RESTING())) {
    assert.ok(ev in REG(), `行事 ${ev} が名簿に無い`);
    for (const r of list) assert.ok(typeof r.script === "string" && typeof r.role === "string", JSON.stringify(r));
  }
});
//   **The gate table** (Exit Zero 1, 2026-11-18): per gate in the registry, the test files that load it and its mutation targets. A gate
//   with no test file or no target fails on every commit (payload-guard had 0 targets for 425 lines). Firing is check_wiring's (it needs
//   the real ledger). **A test file counts only when a code line quotes the gate's file name** ("lang-guard.mts"): naming the gate in
//   a list or a comment is not a test (review of bb87a702: run_contract.mts alone made 30 of 31 gates "tested")
//   / **門の表**（Exit Zero の 1、2026-11-18）: 名簿の門ごとに、門を読み込む試験の file と変異の的。**試験の file は、註でない行が門の
//   file 名を引用符で囲んで書いているときだけ数える**（一覧や註に名前が出るだけでは試験でない。bb87a702 の査読: run_contract.mts
//   1 本で 31 門のうち 30 門が「試験あり」になっていた）。試験の file か的が
//   0 の門は毎 commit で落とす（payload-guard は 425 行で的が 0 本だった）。発火は check_wiring の受け持ち（本物の台帳が要る）
export function gateTable(): Map<string, { tests: string[]; targets: number }> {
  const files: string[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const q = join(dir, e.name);
      if (e.isDirectory()) walk(q);
      else if (/\.m?ts$/.test(e.name)) files.push(q);
    }
  };
  walk(join(PLUGIN, "tests"));
  walk(join(ROOT_REPO, "packages", "core", "test"));
  const texts = files.map((f) => [f, readFileSync(f, "utf-8")] as const);
  const muts = JSON.parse(readFileSync(join(PLUGIN, "tests", "mutations.json"), "utf-8")) as { file: string }[];
  //   A taken-in gate's targets live in maynae's ledger (vicara retired its copies, 2026-12-12); the pin records how many hit each
  //   taken-in file at the vendor commit, and maynae_pin.mts --local turns red when the count is not maynae's /
  //   取り込んだ門の的は maynae の台帳にある（vicara の写しは 2026-12-12 に引退）。取り込んだ版で各 file に何本当たるかを pin が記し、
  //   maynae_pin.mts --local が maynae の数と違えば赤にする
  const vend = (JSON.parse(readFileSync(join(ROOT_REPO, "vicara", "oss", "maynae-pin.json"), "utf-8")) as
    { vendor?: { dir: string; targets?: Record<string, number>; tests?: Record<string, string[]> } }).vendor;
  const vendPre = vend ? `${vend.dir.replace(/^plugins\/vicara\//u, "")}/` : null;
  const out = new Map<string, { tests: string[]; targets: number }>();
  for (const g of regScripts()) {
    //   A gate taken in from maynae is registered by its path (../vendor/maynae/hooks/<gate>.mts, plan B, 2026-12-03): the name is the last
    //   part, and its mutation targets name the file from the plugin root / maynae から取り込んだ門は道で載る（案 B）。名前は道の最後、的は plugin の根からの道
    const base = g.split("/").pop() ?? g, file = `hooks/${g}`.replace(/^hooks\/\.\.\//u, "");
    const quoted = new RegExp(`["'\`]([^"'\`\\n]*/)?${base.replace(".", "\\.")}["'\`]`, "u");
    //   **its own test file, by name**: test_gate_<gate>.ts here, test_<gate>_gate.ts in packages/core (the gate without "-guard").
    //   Other files that name the gate in a list or a loop are not counted (second review: 14 gates stayed green with their own test gone)
    //   **専用の試験の file を名前で引く**: ここは test_gate_<門>.ts、packages/core は test_<門>_gate.ts（門から「-guard」を除く）。
    //   一覧やループで門の名前を書く他の file は数えない（再査読: 14 門が専用の試験を消しても緑のままだった）
    const short = base.replace(/\.mts$/, "").replace(/-guard$/, "");
    const own = new RegExp(`/(test_gate_${short}\\.ts|test_${short.replace(/-/g, "_")}_gate\\.ts)$`, "u");
    const loads = (t: string): boolean => t.split("\n").some((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && quoted.test(l));
    out.set(g, {
      //   A taken-in gate's own tests live in maynae (vicara took out its copies, 2026-12-12); the pin lists them per taken-in file at the
      //   vendor commit, and maynae_pin.mts --local turns red when the list is not maynae's /
      //   取り込んだ門の専用の試験は maynae にある（vicara の写しは 2026-12-12 に外した）。取り込んだ版での一覧を pin が記し、
      //   maynae_pin.mts --local が maynae の一覧と違えば赤にする
      tests: [...texts.filter(([f, t]) => own.test(f) && loads(t)).map(([f]) => f.slice(ROOT_REPO.length + 1)),
        ...(vendPre && file.startsWith(vendPre) ? (vend?.tests?.[file.slice(vendPre.length)] ?? []).map((f) => `maynae:${f}`) : [])],
      targets: muts.filter((m) => m.file === file).length
        + (vendPre && file.startsWith(vendPre) ? vend?.targets?.[file.slice(vendPre.length)] ?? 0 : 0),
    });
  }
  return out;
}
test("**門の表: 名簿の門はどれも、門の file 名を引用符で書いて読み込む専用の試験の file（test_gate_<門>.ts か test_<門>_gate.ts）と変異の的を 1 つ以上持つ**", () => {
  const t = gateTable();
  //   25: 29 gates after 5 went resting (2026-12-03) / 5 本が休み中になって 29 本
  assert.ok(t.size >= 25, `名簿の門が ${t.size} 本（読めていない）`);
  const bare = [...t].filter(([, v]) => !v.tests.length || !v.targets).map(([g, v]) => `${g}: 試験 ${v.tests.length} ／ 的 ${v.targets}`);
  assert.deepEqual(bare, [], "試験か的が 0 の門は、壊れても何も赤くならない");
});
test("**配線の本数が 62本**（移設時17 ＋ abspath 2 ＋ branch-guard 1 ＋ run-guard **2** "
  + "＋ **secret-guard 1** "
  + "＋ bell-guard 1 ＋ rc-guard 2 ＋ push-guard 2 ＋ discard-guard 1 ＋ intent-guard 3 ＋ **review-recorder 3** "
  + "＋ **peer-guard の SubagentStop 1** ＋ **pr-guard 1** ＋ **cut-note 3**（2026-09-26〜27、門から機構へ。(b) で Grep|Glob を 1 本）"
  + "＋ **peer-guard の SessionStart 1**（2026-09-29、条10 の基準を始めに置く）"
  + "＋ **lang-guard の Stop 1**（2026-09-30、返事の言語）"
  + "＋ **anchor-guard 1**（2026-10-07、錨の門）"
  + "＋ **promise-guard 1**（2026-10-09、約束の門）"
  + "＋ **analogy-guard 1**（2026-10-14、人が選ぶ門）"
  + "＋ **compact-note 2**（2026-10-19、圧縮の前に便を書き、後に読み直させる。PreCompact と SessionStart）"
  + "＋ **token-advice 2**（2026-10-19、トークンを減らす知らせ。SessionStart と Stop）"
  + "＋ **ledger-watch 4**（2026-10-19、守る台帳の指紋を道具の前後と Stop で比べ、ターンの頭で取り直す。PreToolUse・PostToolUse・Stop・UserPromptSubmit）"
  + "＋ **progress-note 1**（2026-10-20、進み具合を聞かれたら返し方を差し込む。UserPromptSubmit）"
  + "＋ **progress-guard 1**（2026-10-20、その返事が形どおりでなければ 1 回止める。Stop）"
  + "＋ **plain-note 3**（2026-10-20、わかりやすい文書の手筋を相談の頭・返事の後・file を書いた後で促し・記録する。UserPromptSubmit・Stop・PostToolUse）"
  + "＋ **npm-age-guard 1**（2026-10-25、npm の 7 日待ちの門。PreToolUse:Bash、口も TS）"
  + "＋ **lang-guard の PreToolUse・PostToolUse 2**（2026-11-03、道具の説明と合間の文が英語なら止めずに知らせる）"
  + "＋ **transcript-guard 1**（2026-11-23、会話の記録に AI に書かせない。PreToolUse:Bash|Write|Edit|NotebookEdit）"
  + "＋ **heavy-guard 1**（2026-11-25、ディスクの空きが少ないときの重い build・試験と cargo の 2 本目を止める。PreToolUse:Bash）"
  + "＋ **stall-watch 1**（2026-12-02、返事の終わりに、残った仕事を動かす物が無いかを数える。止めない。Stop）"
  + "－ **休み中 12**（2026-12-03、abspath・recall・fixit・verify・track を hooks/resting.json へ）"
  + "＋ **idle-note 1**（2026-12-04、空いている時の点検の知らせを peer-guard から切り出した。SessionStart）"
  + "＋ **defer-guard 1**（2026-12-04、持ち越しの古さの判定を push-guard から切り出した。push-guard は maynae の file から動く。PreToolUse:Bash）"
  + "＋ **promo-guard 1**（2026-12-05、昇格の判定者の記録の判定を pr-guard から切り出した。pr-guard は maynae の file から動く。PreToolUse:Bash）"
  + "＋ **publish-guard 1**（2026-12-07、公開の maynae へ push・PR を出す前に、木・commit の文と作者・PR の文を点検する。PreToolUse:Bash）"
  + "＋ **policy-guard 1**（2026-12-10、方針で AI が進めるはずの選択・作業・待ちをオーナーに渡した返事の終わりを数える。止めない。Stop）"
  + "＋ **progress-judge 1**（2026-12-16、進み具合の問いを規則・分類器・Haiku の 3 段で見分け、progress-guard の差し込み口に書く。止めない。UserPromptSubmit）"
  + "＋ **abspath-guard 3 を名簿へ戻した**（2026-12-16、PreToolUse の判定・PostToolUse の溜める・Stop の判定。同じ日に recall・verify は削除）", () => {
  const n = Object.values(REG()).reduce((a, v) => a + v.length, 0);
  assert.equal(n, 62, `いま ${n}本。**落ちた／増えた**`);
});

// ---- **止めない JSON を出す門の組と、入口の束ね方**（門をまたぐ）----
//   Only the decided pair prints a JSON that does not stop on a Bash call; the entry merges their hookSpecificOutput into one /
//   Bash の呼び出しで止めない JSON を出す門は決めた組だけ。入口が hookSpecificOutput を 1 つに束ねる
test("**止めない JSON を出す門は、決めた組だけ**（cut-note と lang-guard、合流の前だけ pr-guard。増えたら束ね方を見直す）", () => {
  const reg = REG();
  const emit: Record<string, string[]> = {};
  for (const ev of ["PreToolUse", "PostToolUse"]) {
    for (const w of reg[ev] ?? []) {
      const m = w.matcher as string | undefined | null;
      if (!((m || "*").includes("Bash") || m === "*" || m === "")) continue;
      const src = read(join(HOOKS, String(w.script)));
      const decl = src.match(/^(?:#|\/\/) 止めない JSON を出す道具: (.+)$/m);
      if (decl && !(decl[1].match(/[\p{L}\p{N}_]+/gu) ?? []).includes("Bash")) continue;
      //   emit({ note }) / emit({ rewrite }): the verdict exit of the gates taken in from maynae (0.25.6) / maynae の判定の出口
      if (src.includes("updatedInput") || src.includes("additionalContext") || /\bemit\(\{ *(?:note|rewrite):/.test(src)) (emit[ev] ??= []).includes(String(w.script)) || emit[ev].push(String(w.script));
    }
  }
  for (const k of Object.keys(emit)) emit[k].sort();
  const pair = ["../vendor/maynae/hooks/cut-note.mts", "../vendor/maynae/hooks/lang-guard.mts"];   // both are maynae's files since 2026-12-03 / 2026-12-03 から両方 maynae の file
  //   pr-guard adds one note before a merge whose approval it found (2026-12-24); the entry joins any number of notes / 許しを見つけた合流の前だけ 1 行を足す。入口は何本でも束ねる
  assert.deepEqual(emit, { PreToolUse: [...pair, "../vendor/maynae/hooks/pr-guard.mts"], PostToolUse: pair }, `出す門: ${JSON.stringify(emit)}`);
});
test("**入口は、書き換え（cut-note）と知らせ（lang-guard）を 1 つの JSON に束ねる**（2 行で並べると実行系が読めない）", () => {
  const w = tmp("wr-merge-");
  const t = join(w, "t.jsonl");
  writeFileSync(t, "");
  const r = hook(DISP, { hook_event_name: "PreToolUse", session_id: "T-merge", cwd: w, tool_name: "Bash",
    permission_mode: "bypassPermissions", transcript_path: t,
    tool_input: { command: "ls | head -1", description: "List the files in the folder" } },
  { ...isolated(tmp("wr-mst-")), MAYNAE_STATE_DIR: w, MAYNAE_GUARD_LOG: join(w, "g.jsonl"), MAYNAE_REPLY_LANG: "ja" });
  const ls = r.stdout.split("\n").filter((l) => l.trim());
  const h = ls.length === 1 ? ((JSON.parse(ls[0]) as Row).hookSpecificOutput ?? {}) as Row : {};
  assert.ok(ls.length === 1 && Boolean(h.updatedInput) && "additionalContext" in h,
    `行=${ls.length} ／ 欄=${Object.keys(h).sort()} ／ stdout=${JSON.stringify(r.stdout.slice(0, 200))}`);
});
test("**registry が SubagentStop に peer-guard を載せている**", () => {
  assert.ok((REG().SubagentStop ?? []).some((r) => r.script === "../vendor/maynae/hooks/peer-guard.mts"), "落ちると、門番の判定の出どころが1本に戻る");
});
test("**registry が SubagentStop に hearsay-guard を載せている**", () => {
  assert.ok((REG().SubagentStop ?? []).some((r) => r.script === "../vendor/maynae/hooks/hearsay-guard.mts"));
});

// ---- **受け口の道具選び**（2026-08-23）----
//   The entry's matches is read by import (the entry ends with process.exit only when it is the entry) /
//   受け口の matches を読み込んで呼ぶ（入口として走ったときだけ process.exit で終わる）
const dispMod = once(async () => await import(pathToFileURL(DISP).href) as { matches: (m: unknown, t: string) => boolean });
const wires = async () => {
  const { matches } = await dispMod();
  const pre = REG().PreToolUse ?? [];
  return { bash: pre.filter((r) => matches(r.matcher, "Bash")).map((r) => String(r.script)),
    write: pre.filter((r) => matches(r.matcher, "Write")).map((r) => String(r.script)) };
};
{
  //   The name holds the counts, so they are read before the test is named (as the f-string did) /
  //   名前が本数を持つので、試験に名前を付ける前に数える（f 文字列と同じ）
  const { matches } = await dispMod();
  const pre = REG().PreToolUse ?? [];
  const nb = pre.filter((r) => matches(r.matcher, "Bash")).length;
  const nw = pre.filter((r) => matches(r.matcher, "Write")).length;
  test(`**道具によって、呼ばれる本体が変わる**（Bash ${nb}本 / Write ${nw}本）`, async () => {
    const { bash, write } = await wires();
    assert.ok(bash.length && write.length && JSON.stringify(bash) !== JSON.stringify(write),
      `Bash=${[...bash].sort()} / Write=${[...write].sort()}。**同じなら、道具選びが効いていない**`);
  });
}
test("**書き込みの機構は、Bash では呼ばれない**", async () => {
  //   Per entry, not per gate: run-guard has a Bash entry too (abspath-guard, the old example, rests since 2026-12-03) /
  //   門ごとでなく項目ごとに見る。run-guard は Bash の項目も持つ（前の例の abspath-guard は 2026-12-03 から休み中）
  const { matches } = await dispMod();
  const wo = (REG().PreToolUse ?? []).filter((r) => r.matcher === "Write|Edit|NotebookEdit");
  assert.ok(wo.length >= 1 && wo.every((r) => matches(r.matcher, "Write") && !matches(r.matcher, "Bash")), "matcher を無視すると、`Write|Edit|NotebookEdit` が全 Bash で走る");
});

// ---- **受け口ごしの判定が、直接呼びと一致すること** ----
//   If this breaks, nine mechanisms vanish together. Each arm gets a fresh state. Strengthened: neither side may have crashed (a crash
//   closes on both sides, so a crash on both sides read as agreement) /
//   崩れると 9 本の機構がまとめて黙って消える。腕ごとにまっさらな状態。強めた: どちらの側も落ちていないこと（落ちると両側とも閉じ、一致に見えた）
const DIFF: [string, string, Row][] = [
  ["PreToolUse", "Agent", { tool_input: { subagent_type: "vicara:peer",
    prompt: "こちらの見立てでは A が原因です。そこを重点的に見てください。\n<<<TASK A TASK>>>" } }],
  ["PreToolUse", "Agent", { tool_input: { subagent_type: "vicara:peer", prompt: "見て" } }],
  ["PreToolUse", "Write", { tool_input: { file_path: join(PLUGIN, "skills/review-checklist/SKILL.md"), content: "例: /Users/taro/work/a.txt" } }],
  ["PreToolUse", "Read", { tool_input: { file_path: "/etc/hosts" } }],
  ["PostToolUse", "Bash", { tool_input: { command: "ls | head -3" }, tool_response: { stdout: "a\nb\nc" } }],
  ["Stop", "", {}],
  ["SubagentStop", "", { agent_id: "a1", agent_type: "vicara:peer" }],
  ["UserPromptSubmit", "", { prompt: "さっき合意した件で進めて" }],
  ["Notification", "", {}],
];
DIFF.forEach(([ev, tool, body], i) => {
  test(`**受け口ごしの判定が直接呼びと同じ** — ${ev}/${tool || "―"} #${i}`, () => {
    const p: Row = { ...body, hook_event_name: ev, session_id: `T-disp${i}`, transcript_path: "/dev/null", cwd: PLUGIN };
    if (tool) p.tool_name = tool;
    const t = String(p.tool_name ?? "");
    const sel = (REG()[ev] ?? []).filter((r) => [undefined, null, "", "*"].includes(r.matcher as string)
      || new RegExp(`^(?:${r.matcher})$`).test(t)).map((r) => String(r.script));
    const sa = tmp("wr-da-"), sb = tmp("wr-db-");
    const ea = isolated(sa), eb = isolated(sb);
    let want = false;
    for (const s of sel) if (stops(hook(join(HOOKS, s), p, ea).stdout)) { want = true; break; }   // any() と同じく、最初に止めた所で打ち切る
    const got = stops(hook(DISP, p, eb).stdout);
    const crashed = [...crashRows(rowsOf(ea.MAYNAE_GUARD_LOG as string)), ...crashRows(rowsOf(eb.MAYNAE_GUARD_LOG as string))];
    assert.ok(want === got && !crashed.length,
      `直接=${want} 受け口=${got} 落ちた行=${JSON.stringify(crashed).slice(0, 200)}。**受け口が拘束を落としている**`);
  });
});

// ---- **同時に止まったとき、理由を全部渡すこと** ----
//   Strengthened: neither gate may have crashed (two crashes print the same first line, which the entry passes on, and read as two reasons) /
//   強めた: どちらの門も落ちていないこと（2 本とも落ちると同じ頭の文が 2 つ並び、理由を 2 つ渡したように見えた）
test("**2本が同時に止めたら、理由を2つとも渡す**", () => {
  const pm = { hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-multi", transcript_path: "/dev/null", cwd: PLUGIN,
    tool_input: { subagent_type: "vicara:peer", prompt: "こちらの見立てでは A が原因です。そこを重点的に見てください。\n<<<TASK A TASK>>>" } };
  const ea = isolated(tmp("wr-ma-"));
  const each = ["../vendor/maynae/hooks/peer-guard.mts", "../vendor/maynae/hooks/payload-guard.mts"].map((s) => hook(join(HOOKS, s), pm, ea).stdout);
  const em = isolated(tmp("wr-mm-"));
  const rm = hook(DISP, pm, em).stdout;
  let both = 0;
  for (const o of each) {
    let j: Row;
    try { j = JSON.parse(o.trim() || "{}") as Row; } catch { continue; }
    const why = String(((j.hookSpecificOutput ?? {}) as Row).permissionDecisionReason || j.reason || "");
    if (why && rm.includes([...why.split("\n")[0]].slice(0, 30).join(""))) both += 1;
  }
  const crashed = [...crashRows(rowsOf(ea.MAYNAE_GUARD_LOG as string)), ...crashRows(rowsOf(em.MAYNAE_GUARD_LOG as string))];
  assert.ok(both === 2 && !crashed.length, `渡っているのは ${both}/2 ／ 落ちた行 ${crashed.length}。**片方を捨てると、塞いだ穴が黙って開く**`);
});

// ---- **門と土台は同期の子の呼び出しだけを使う**（全部の門の file を読む）----
//   The entry can kill the descendants at its exit only while the gates use synchronous children /
//   出口で子孫を殺せるのは、門が同期の子の呼び出しだけを使う間だけ
test("**門と土台は node:child_process から同期の呼び出しだけを読む**（受け口が出口で子孫を殺す前提）", () => {
  const names = new Set<string>();
  //   The gates taken in run inside the same entry, so they are held to it too / 取り込んだ門も同じ入口の中で走るので、同じく縛る
  const VLIB = join(HOOKS, "..", "vendor", "maynae", "hooks", "lib");
  const files = [...GF.gateFiles(HOOKS).map((f) => GF.gatePath(HOOKS, f)),
    ...readdirSync(join(HOOKS, "lib")).filter((f) => f.endsWith(".mts")).map((f) => join(HOOKS, "lib", f)),
    ...readdirSync(VLIB).filter((f) => f.endsWith(".mts")).map((f) => join(VLIB, f))].sort();
  for (const f of files) {
    const s = read(f);
    for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*"node:child_process"/g))
      for (const n of m[1].split(",")) if (n.trim()) names.add(n.trim().split(" as ")[0]);
    if (/import\s+\*\s+as\s+\w+\s+from\s*"node:child_process"|require\(["']node:child_process/.test(s)) names.add("*");
  }
  const bad = [...names].filter((n) => !["spawnSync", "execFileSync", "execSync", "type SpawnSyncReturns"].includes(n)).sort();
  assert.ok(names.size > 0 && !bad.length, `同期でない名前: ${bad}（読んだ名前 ${[...names].sort()}）。**時間切れの門が 1 本ある回に、背景の子まで殺される**`);
});

// ---- **山をセッションで分ける**（2026-08-21、qm 側が実測して報告）----
//   条3 once read the pile without the session and removed it: a false positive on the idle side, a false negative on the side whose pile
//   was removed. Strengthened: the stopping Stop is not a crash (a crash blocks too) /
//   条3 の判定が山をセッションで絞らずに見て消していた。強めた: 止めた Stop が落ちたのではないこと（落ちても block を出す）
const piles = once(() => {
  const ps = tmp("wr-ps-");
  const env = isolated(ps);
  const TASKX = "<<<TASK 同時走行の分離 TASK>>>";
  const launch = (session: string, who: string) => hook(GUARD, { hook_event_name: "PostToolUse", tool_name: "Agent", session_id: session,
    transcript_path: "/dev/null", cwd: PLUGIN, tool_input: { subagent_type: who, prompt: TASKX } }, env);
  const stopx = (session: string) => hook(GUARD, { hook_event_name: "Stop", session_id: session, transcript_path: "/dev/null", cwd: PLUGIN }, env);
  launch("T-sessA", "vicara:peer");
  launch("T-sessA", "vicara:peer");   // A が2体そろえる。B は何もしていない
  const rB = stopx("T-sessB");
  const rA = stopx("T-sessA");
  return { rA, rB, crashed: crashRows(rowsOf(env.MAYNAE_GUARD_LOG as string)) };
});
test("**他のセッションの山では止めない**（偽陽性。qm 側が実際に止められた）", () => {
  assert.ok(!piles().rB.stdout.includes("block"), "B は1体も起動していないのに止まった");
});
test("**山を積んだ本人は止まる**（偽陰性。B に消されると条3 が消える）", () => {
  const { rA, crashed } = piles();
  assert.ok(rA.stdout.includes("block") && !crashed.length, `**B の Stop が A の山を消したので、A では発火しなくなっていた** ／ 落ちた行 ${crashed.length}`);
});

// ---- **10本すべてが、落ちたら通さない**（2026-08-21）----
//   The way to close is held by lib/gate.mts (run and CLOSE_ON). First the table against the spec, then a copy with `throw` at the head of
//   main is run for five shapes / 閉じ方は lib/gate.mts の run と CLOSE_ON が持つ。表を仕様と照らし、main の頭に throw を足した写しで 5 つを見る
const FCS = tmp("wr-fc-");
const fce = stateOnly(FCS);
const WANT_CLOSE: Record<string, string> = { PreToolUse: "deny", Stop: "block", SubagentStop: "block", UserPromptSubmit: "block" };
const tsco = spawnSync("node", ["--input-type=module", "-e",
  "const m = await import(process.argv[1]); console.log(JSON.stringify(m.CLOSE_ON))", pathToFileURL(join(HOOKS, "lib", "gate.mts")).href],
{ env: fce, encoding: "utf-8", timeout: 60_000, input: "" });
let TS_CLOSE_ON: Record<string, string> | null = null;
try { TS_CLOSE_ON = JSON.parse(tsco.stdout); } catch { TS_CLOSE_ON = null; }
test("**閉じ方の表（hooks/lib/gate.mts の CLOSE_ON）が、閉じられる行事4つを過不足なく持ち、PreToolUse は拒否・ほかは差し戻す**", () => {
  assert.deepEqual(TS_CLOSE_ON, WANT_CLOSE, `stderr=${JSON.stringify((tsco.stderr ?? "").slice(0, 200))}。**減らすと、その行事で落ちた門が黙って通る**`);
});
const TSFC = join(FCS, "ts");
mkdirSync(join(TSFC, "hooks", "lib"), { recursive: true });
mkdirSync(join(TSFC, "data"), { recursive: true });
for (const sub of ["", "lib"])
  for (const f of readdirSync(join(HOOKS, sub)).sort()) if (f.endsWith(".mts")) copyFileSync(join(HOOKS, sub, f), join(TSFC, "hooks", sub, f));
copyFileSync(join(PLUGIN, "data", "gate_messages.json"), join(TSFC, "data", "gate_messages.json"));
const TSFC_V = join(FCS, "ts-vendor");
cpSync(join(PLUGIN, "vendor", "maynae"), TSFC_V, { recursive: true });
//   vicara's own gates import parts from maynae's files taken in (../vendor/maynae/) / vicara の門は取り込んだ maynae の部品を読み込む
cpSync(join(PLUGIN, "vendor", "maynae"), join(TSFC, "vendor", "maynae"), { recursive: true });
const TS_MAIN = /^(?:export )?(?:async )?function main\([^)]*\)[^{\n]*\{/m;
/** Crash a TS gate at the head of main; null when main is not found (the check turns red) / main の頭で落とす。main が無ければ null */
function tsCrashRun(script: string, payload: Row): Run | null {
  const src = read(GF.gatePath(HOOKS, script));
  const m = TS_MAIN.exec(src);
  if (!m) return null;
  //   A gate taken in is broken beside maynae's own parts (its imports are relative) / 取り込んだ門は maynae の部品の隣で壊す
  const p = join(GF.vendored(HOOKS)[script] ? TSFC_V : TSFC, "hooks", `broken_${script}`);
  const end = m.index + m[0].length;
  writeFileSync(p, src.slice(0, end) + '\n  throw new Error("mutation");' + src.slice(end));
  const r = spawnSync("node", [p], { env: fce, encoding: "utf-8", input: JSON.stringify(payload), timeout: 60_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
const tsGates = tsHooks();
test("**TS の門が 1 本以上ある**（下の落ちたら閉じる検査が空振りしない）", () => {
  assert.ok(tsGates.length > 0);
});
for (const g of tsGates) {
  test(`**${g} が落ちたら、Stop で差し戻す**`, () => {
    const r = tsCrashRun(g, { hook_event_name: "Stop", session_id: "T-fc", cwd: PLUGIN });
    assert.ok(r !== null && r.stdout.includes('"block"'), `落ちても素通りする。出力=${JSON.stringify((r?.stdout ?? "").slice(0, 60))} stderr=${JSON.stringify((r?.stderr ?? "").slice(0, 120))}`);
  });
  test(`**${g}: Stop の再入では止めない**（止めると終われなくなる）`, () => {
    const r = tsCrashRun(g, { hook_event_name: "Stop", stop_hook_active: true, session_id: "T-fc", cwd: PLUGIN });
    assert.ok(r !== null && r.status === 0 && !r.stdout.includes("block"));
  });
  for (const ev of Object.keys(TS_CLOSE_ON ?? WANT_CLOSE).sort()) {
    if (ev === "PreToolUse") continue;
    test(`**${g} が落ちたら、${ev} でも閉じる**`, () => {
      const r = tsCrashRun(g, { hook_event_name: ev, session_id: "T-fc", cwd: PLUGIN });
      assert.ok(r !== null && r.stdout.includes('"block"'), `落ちても素通りする。出力=${JSON.stringify((r?.stdout ?? "").slice(0, 60))}`);
    });
  }
  test(`**${g} が落ちたら、PreToolUse では拒否する**`, () => {
    const r = tsCrashRun(g, { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {}, session_id: "T-fc", cwd: PLUGIN });
    assert.ok(r !== null && r.stdout.includes('"deny"'), `出力=${JSON.stringify((r?.stdout ?? "").slice(0, 60))}`);
  });
}
//   A gate with its own crash text closes with it (review-recorder.crashed); an empty object stop_hook_active is not a re-entry /
//   自前の落ちた文を持つ門はその文で閉じる。空の object の stop_hook_active は再入ではない
test("**自前の落ちた文を持つ TS の門は、その文で閉じる**（review-recorder.crashed）", () => {
  const out = tsCrashRun("review-recorder.mts", { hook_event_name: "Stop", session_id: "T-fc", cwd: PLUGIN })?.stdout ?? "";
  assert.ok(out.includes('"block"') && (out.includes("数える層でも") || out.includes("Even a counting layer")), `出力=${JSON.stringify(out.slice(0, 120))}`);
});
test("**TS の門: 空の object の stop_hook_active は再入と読まない**（Python の bool() と同じく偽。落ちたら差し戻す）", () => {
  const out = tsCrashRun("review-recorder.mts", { hook_event_name: "Stop", stop_hook_active: {}, session_id: "T-fc", cwd: PLUGIN })?.stdout ?? "";
  assert.ok(out.includes('"block"'), `出力=${JSON.stringify(out.slice(0, 60))}`);
});
//   Read after every crash run above (the tests of one file run in order) / 上の落とす走行が全部済んでから読む（1 file の試験は順に走る）
test("**TS の門も、落ちたことを台帳に残す**（hook_crashed）", () => {
  const got = new Set(rowsOf(join(FCS, "ratchet", "guard.jsonl")).filter((r) => oldName(r) === "hook_crashed").map((r) => String(r.hook)));
  const missing = tsGates.map((f) => f.slice(0, -4)).filter((h) => !got.has(h)).sort();
  assert.deepEqual(missing, [], `残していない: ${missing}`);
});

// ---- pr-guard・peer-guard の道具の待ち（門をまたぐ）----
//   The wait of the round-counting tool is shorter than the seconds the entry cuts each gate at (a cut gate counts as not stopping) /
//   巡を数える道具の待ちは、受け口が本体ごとに切る秒より短いこと（切られた本体は止めない扱いになる）
test("**pr-guard・peer-guard: 巡を数える道具の待ちは、dispatch が本体ごとに切る秒より短い**", () => {
  const dm = read(DISP).match(/^export const PER_GUARD_TIMEOUT_MS = ([\d_]+)/m);
  const disp = dm ? Math.floor(Number(dm[1].replaceAll("_", "")) / 1000) : null;
  const body = (src: string, head: string) => { const i = src.indexOf(head); return src.slice(i, src.indexOf("\n}\n", i)); };
  const pgfn = body(read(join(HOOKS, "..", "vendor", "maynae", "hooks", "pr-guard.mts")), "export function roundInfo(");
  const prfn = body(read(join(HOOKS, "..", "vendor", "maynae", "hooks", "peer-guard.mts")), "export function reviewRound(");
  const waits: Record<string, number[]> = {
    "peer-guard": [...prfn.matchAll(/runText\(\["node", core[\s\S]*?\], (\d+)/g)].map((m) => Number(m[1])),
    "pr-guard": [...pgfn.matchAll(/spawnSync\("node"[\s\S]*?timeout: (\d+)/g)].map((m) => Number(m[1]) / 1000),
  };
  assert.ok(disp && Object.values(waits).every((w) => w.length && Math.max(...w) < disp), `dispatch=${disp} ／ 待ち=${JSON.stringify(waits)}`);
});

// ---- **分母を残す** —— 0 が「無い」か「見ていない」かを分ける（2026-08-21）----
//   Stop records only for blocks cannot say afterwards whether the mechanism works. Strengthened: none of the rows is a crash (a crash
//   writes a row too, so six crashes counted as the six denominators) /
//   止めた記録だけでは、機構が効いているかを後から言えない。強めた: 行に落ちた行が無いこと（落ちても行を書くので、6 本落ちても分母 6 に見えた）
//   recall-guard and verify-guard were deleted on 2026-12-16 / recall-guard と verify-guard は 2026-12-16 に削除
const STOP_GUARDS = ["hearsay-guard.mts", "track-guard.mts", "abspath-guard.mts", "fixit-guard.mts"];
const denRows = (cwd: string, sid: string): Row[] => {
  const st = tmp("wr-den-");
  const env = stateOnly(st);
  for (const g of STOP_GUARDS)
    hook(gatePath(HOOKS, g), { hook_event_name: "Stop", session_id: sid, cwd, last_assistant_message: "ふつうの文です。" }, env);
  return rowsOf(join(st, "ratchet", "guard.jsonl"));
};
const den = once(() => denRows(PLUGIN, "T-den"));
test(`**Stop で通したときも、${STOP_GUARDS.length}本すべてが台帳に残す**（分母）`, () => {
  const rows = den();
  assert.ok(rows.length >= STOP_GUARDS.length && !crashRows(rows).length,
    `${rows.length}本しか残していない（落ちた行 ${crashRows(rows).length}）。**「0件」が「無い」か「見ていない」か、後から言えない**`);
});
//   Strengthened: at least one row (no rows passed this check) / 強めた: 行が 1 つ以上（行が 0 でも通っていた）
test("**通したときの記録は、止めた記録と区別が付く**（deny_ で始まらない）", () => {
  const rows = den();
  assert.ok(rows.length > 0 && !rows.some((r) => String(oldName(r) ?? "").startsWith("deny")), JSON.stringify(rows.map(oldName)));
});

// ---- **宣言が在る側でも、Stop の門すべてが残す**（2026-08-25）----
//   At cwd=PLUGIN there is no .ratchet/track.md, so track-guard (and verify-guard, deleted 2026-12-16) took the sleeping branch. A folder with a declaration is
//   made and used as cwd / cwd=PLUGIN には宣言が無く、寝ている枝しか当たらない。宣言を持つ置き場を作って cwd にする
const dcl = once(() => {
  const d = tmp("wr-dcl-");
  mkdirSync(join(d, ".ratchet"));
  writeFileSync(join(d, ".ratchet", "track.md"), "# 宣言している仕事: 契約試験の当て\n\npaths:\n  .\n");
  return denRows(d, "T-dcl");
});
test(`**宣言が在るときも、${STOP_GUARDS.length}本すべてが台帳に残す**（分母）`, () => {
  const rows = dcl();
  assert.ok(rows.length >= STOP_GUARDS.length && !crashRows(rows).length,
    `${rows.length}本しか残していない: ${JSON.stringify(rows.map((r) => r.decision))}。**宣言を置いた人だけが踏む穴。CI では出ない**`);
});
test("**同じ記録を2回書かない**（分母が片側だけ膨らむ）", () => {
  const rows = dcl();
  assert.equal(new Set(rows.map((r) => JSON.stringify(oldName(r)))).size, rows.length, JSON.stringify(rows.map((r) => r.decision)));
});

// ---- **観測の旗の読み方**（入口と lib/gate.mts を突き合わせる）----
//   Both copies read the same values the same way (the entry does not import lib/gate.mts) / 2 つの写しが同じ値を同じに読む（入口は部品を読まない）
test("**観測の旗: 入口と lib/gate.mts が同じ値を同じに読む**（日付の無い「1」は 0.65 の版の間だけ数えるだけ）", () => {
  const cases: [string, string, string | null][] = [["", "2026-11-03", "0.65.1"], ["1", "2026-11-03", "0.65.1"], ["1", "2026-11-03", "0.66.0"], ["1", "2026-11-03", null],
    ["2026-11-03", "2026-11-03", "0.66.0"], ["2026-11-02", "2026-11-03", "0.65.1"], ["0", "2026-11-03", "0.65.1"], ["2026-1-3", "2026-11-03", "0.65.1"],
    //   全角とアラビアの数字（期限が来ずに止めない側へ倒れた。0.65.1 の査読の中 1）
    ["２０２６-１２-３１", "2026-11-03", "0.65.1"], ["٢٠٢٦-١٢-٣١", "2026-11-03", "0.65.1"]];
  const spec = ["off", "undated", "expired", "expired", "on", "expired", "off", "off", "off", "off"];
  const ask = (mod: string) => spawnSync("node", ["--input-type=module", "-e",
    "const g = await import(process.argv[1]); console.log(JSON.stringify(JSON.parse(process.argv[2]).map(([v, d, r]) => g.observeMode(v, d, r))))",
    pathToFileURL(mod).href, JSON.stringify(cases)], { env: isolated(tmp("wr-ob-")), encoding: "utf-8", timeout: 60_000, input: "" });
  const dp = ask(DISP), ts = ask(join(HOOKS, "lib", "gate.mts"));
  assert.ok(dp.stdout.trim() === JSON.stringify(spec) && ts.stdout.trim() === JSON.stringify(spec),
    `仕様=${spec} ／ 入口=${dp.stdout.trim()} ${dp.stderr.slice(0, 120)} ／ TS=${ts.stdout.trim()} ${ts.stderr.slice(0, 120)}`);
});

// ---- 族 K-30 —— **入口ではなく出口で止める**（2026-08-24。**指摘は qm**）----
//   `allow VM` at the entrance costs friction and leaves the defect; at the exit only the one who leaves something running pays /
//   入口の allow VM は摩擦だけ増えて欠陥が残る。出口なら払うのは「起こしたまま終わる人」だけ
const PGS = existsSync(GUARD) ? read(GUARD) : "";
test("**起こしたまま終わろうとしたら止める**（族 K-30）", () => {
  assert.ok(PGS.includes("export function vmCheck(") && srcHas(PGS, "peer-guard", "vm_left"));
});
test("**重い実行系の一覧が網羅でないと、器に書いてある**", () => {
  assert.ok(PGS.includes("HEAVY = [") && PGS.includes("網羅ではない"), "`HEAVY` に無いものは見えない");
});
test("**増えなかったことも台帳に残す**（0件の分母。I-23 と同じ）", () => {
  assert.ok(srcHas(PGS, "peer-guard", "vm_none"));
});
/** One Stop of peer-guard with a fake VM added (MAYNAE_VM_FAKE only adds names, so every machine looks the same); prev is the baseline
 *  (null: none). Whether it blocked, and the old names of the rows / 名前を足して環境に依存させない。prev は基準（null は無し）。止めたかと行の旧名 */
function vmCase(prev: unknown[] | null, msg = "", fake = "ratchet-test-vm"): { blocked: boolean; dec: unknown[]; crashed: number } {
  const d = tmp("wr-vm-");
  if (prev !== null) { mkdirSync(join(d, "vm"), { recursive: true }); writeFileSync(join(d, "vm", "T-vmT_.json"), JSON.stringify(prev)); }
  const lg = join(d, "g.jsonl");
  const r = hook(GUARD, { hook_event_name: "Stop", stop_hook_active: false, session_id: "T-vmT", cwd: ROOT_REPO, last_assistant_message: msg },
    { ...isolated(tmp("wr-vms-")), MAYNAE_STATE_DIR: d, MAYNAE_GUARD_LOG: lg, MAYNAE_VM_FAKE: fake });
  const rows = rowsOf(lg);
  return { blocked: r.stdout.includes("block"), dec: rows.map(oldName), crashed: crashRows(rows).length };
}
//   Strengthened: no crash on any of the three (a crash blocks too), and the stop and the pass leave the row they name /
//   強めた: 3 つとも落ちていないこと（落ちても block を出す）。止めた回と通した回は、その行を台帳に残していること
test("K-30: **最初のターンは基準を置くだけ**（止めない）", () => {
  const v = vmCase(null);
  assert.ok(!v.blocked && !v.crashed, JSON.stringify(v));
});
test("K-30: **始めに無かったものが走っていたら止める**", () => {
  const v = vmCase([]);
  assert.ok(v.blocked && !v.crashed && v.dec.includes("deny_vm_left"), JSON.stringify(v));
});
test("K-30: **`allow VM` と書けば通る**（台帳に残る）", () => {
  const v = vmCase([], "続けます。allow VM");
  assert.ok(!v.blocked && !v.crashed && v.dec.includes(oldName({ hook: "peer-guard", decision: "pass", rule: "allow_vm" })), JSON.stringify(v));
});
//   A leftover that was there from the start ran 2 h 47 m and was never shown; its name is written / 始めから在る残骸の名前を台帳に残す
test("K-30: **増えていなくても、走っている名前を台帳に残す**", () => {
  assert.ok(PGS.includes("running: heavyRunning()"), "「増えた」だけ見ると、**始めから在る残骸が永久に見えない**");
});
test("K-30: **試験用の口は足すだけで、実際に走っているものを隠せない**", () => {
  assert.ok(PGS.includes("found.add(x)") && !PGS.includes("found.discard") && PGS.includes("足すだけ"));
});

// ---- **在らない旗を、既定値で覆う**（2026-08-24。**起点は qm**）----
//   macOS's process finder has no -c, so `… -c … || echo 0` always printed 0 and was reported as "no process". The finder's name and the
//   null device are built from parts, as the contract test did / macOS の旗の無い呼び出しが常に 0 を出し「0 本」と報告された。道具の名前と捨て先は部品から組む（契約試験と同じ）
const RGS2 = read(join(HOOKS, "..", "vendor", "maynae", "hooks", "rc-guard.mts"));
test("**在らない旗を既定値で覆ったら止める**（「測れない」が「0」に化ける）", () => {
  assert.ok(srcHas(RGS2, "rc-guard", "missing_flag") && RGS2.includes("MISSING"));
});
const PG = "pg" + "rep";
const DN = "2>" + "/dev/" + "null";
const MF_BLOCKS = process.platform === "darwin";
if (process.platform === "darwin") {
  //   **Positive control**: the flag really is missing here / 陽性対照: その旗が本当に在らないことを走らせて確かめる
  test("**陽性対照: `pgrep -c` はこの実行系で実際に落ちる**（rc≠0）", () => {
    const r = spawnSync(PG, ["-c", "launchd"], { encoding: "utf-8" });
    assert.notEqual(r.status, 0, "**在るなら、この検査は何も主張していない**");
  });
}
//   On a runner whose finder has the flag (Linux), not stopping is right / 旗が在る実行系（Linux）では、止まらないのが正しい
//   Strengthened: a stop is not a crash (rc-guard denies when it crashes) / 強めた: 止めたのが落ちたのではないこと（落ちても deny を出す）
for (const [name, cmd, want] of [
  ["在らない旗 ＋ 既定値", `n=$(${PG} -cf '[O]rb' ${DN} || echo 0)`, MF_BLOCKS],
  ["在らない旗 ＋ xargs", `${PG} -c -f Chrom ${DN} | xa` + "rgs -I{} echo '{}'", MF_BLOCKS],
  ["在らない旗を素で打つ", `${PG} -c chrome`, false],
  ["旗に頼らず数える", `${PG} -f '[O]rb' | wc -l`, false],
  ["別の道具の既定値", `wc -c < f ${DN} || echo 0`, false],
  ["旗が無い ＋ 覆い", `${PG} -f x ${DN} || echo 0`, false],
] as [string, string, boolean][]) {
  test(`在らない旗: ${name} → ${want ? "止める" : "通す"}` + (MF_BLOCKS ? "" : "（**この実行系には旗が在るので通す**）"), () => {
    const d2 = tmp("wr-mf-");
    const env = { ...isolated(tmp("wr-mfs-")), MAYNAE_STATE_DIR: d2, MAYNAE_GUARD_LOG: join(d2, "g.jsonl") };
    const r = hook(join(HOOKS, "..", "vendor", "maynae", "hooks", "rc-guard.mts"), { hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-mf", cwd: ROOT_REPO,
      tool_input: { command: cmd } }, env);
    const crashed = crashRows(rowsOf(join(d2, "g.jsonl"))).length;
    assert.ok(r.stdout.includes("deny") === want && !crashed, `実際は ${r.stdout.includes("deny") ? "止めた" : "通した"} ／ 落ちた行 ${crashed}`);
  });
}

// ---- **落ちたときの出口は、1箇所で決まる**（2026-08-31。I-12）----
//   Before folding, the exits were split 20 ways and 13 shapes, with three real harms. Python gates are 0 since 2026-11-09 (_base.py was
//   removed), so ① and ③ read no file today; they turn red when a .py gate comes back without the base /
//   畳む前は 20 箇所・13 通りに割れていた。Python の門は 2026-11-09 から 0 本（_base.py を消した）ので、①と③は今は読む file が無い。
//   土台なしの .py の門が戻ったら赤になる
const SRCS = (f: string): string => read(GF.gatePath(HOOKS, f));
//   ① Strengthened: the base must exist too (importing a missing _base crashes the gate) / 強めた: 土台も在ること（無い _base を読むと門が落ちる）
test("**受け口を除く19本が、落ちたときの出口を土台と共有する**", () => {
  const noimp = pyHooks().filter((f) => f !== "dispatch.py" && !(SRCS(f).includes("import _base") && existsSync(join(HOOKS, "_base.py"))));
  assert.deepEqual(noimp, [], "**分岐が2つに割れる**");
});
//   ①' The TS gates share the exit and the ledger writer with lib/gate.mts and write their own name / TS の門は出口と台帳の書き手を部品と共有し、自分の名前を書く
test("**TS の門は、落ちたときの出口と台帳の書き手を部品（hooks/lib/gate.mts）と共有し、台帳に自分の名前を書く**", () => {
  const ng: string[] = [];
  for (const f of tsGates) {
    const s = SRCS(f);
    const miss = ['from "./lib/gate.mts"', "if (isEntry(import.meta.url)) await run(HOOK, main);", `const HOOK = "${f.slice(0, -4)}";`].filter((w) => !s.includes(w));
    //   The writer is made by recorder and exported as record; a wrapper over it passes too (hearsay-guard.mts) /
    //   書き手は recorder で作り record の名で出す。包みを被せる形も通す（hearsay-guard.mts）
    if (!/^(?:export )?const \w+ = recorder\(HOOK, DECISIONS, RULES\);/m.test(s)) miss.push("recorder(HOOK, DECISIONS, RULES)");
    if (!/^export (?:const record = recorder\(HOOK, DECISIONS, RULES\);|function record\()/m.test(s)) miss.push("export record");
    if (s.includes("CLOSE_ON") || s.includes("base.crashed_")) miss.push("自前の閉じ方");
    if (miss.length) ng.push(`${f}: ${miss}`);
  }
  assert.ok(tsGates.length > 0 && !ng.length, `TS の門 ${tsGates.length} 本 ／ 外れ: ${ng}。**写しで持つと、1 本だけ直した写しが残る**`);
});
//   ② Every array literal of the entry is read; the one with Stop and PreToolUse is the order (a constant or a literal) /
//   受け口の配列の直書きをすべて拾い、Stop と PreToolUse を含むものを並びと読む
test("**受け口が閉じる行事の並びが、土台の表と一致する**", () => {
  let ev = new Set<string>();
  for (const m of SRCS(ENTRY).matchAll(/\[([^[\]]*)\]/g)) {
    const vs = new Set([...m[1].matchAll(/"([A-Za-z]+)"/g)].map((x) => x[1]));
    if (vs.has("Stop") && vs.has("PreToolUse")) ev = vs;
  }
  assert.deepEqual([...ev].sort(), Object.keys(WANT_CLOSE).sort(), "受け口 ／ 土台（lib/gate.mts の CLOSE_ON の仕様）");
});
//   ③ The exit function of a .py gate (_fail_closed / _fc) calls the base's close and spells no event itself. The contract test read it
//   with ast; here the function's indented body is read as text /
//   .py の門の出口（_fail_closed / _fc）は土台の close を呼び、行事の綴りを自前で持たない。契約試験は ast で読んだ。ここは字下げした本文を字で読む
test("**出口は土台に委ね、行事の綴りを自前で持たない**（19本）", () => {
  const own: string[] = [];
  for (const f of pyHooks()) {
    if (f === "dispatch.py") continue;
    const lines = SRCS(f).split("\n");
    lines.forEach((l, i) => {
      const m = l.match(/^(\s*)def (_fail_closed|_fc)\(/);
      if (!m) return;
      const body = [l];
      for (let j = i + 1; j < lines.length && (!lines[j].trim() || lines[j].match(/^\s*/)![0].length > m[1].length); j++) body.push(lines[j]);
      const b = body.join("\n");
      const lit = Object.keys(WANT_CLOSE).filter((e) => b.includes(`"${e}"`) || b.includes(`'${e}'`));
      if (!b.includes("_base") || !b.includes("close") || lit.length) own.push(`${f}: ${lit.length ? lit.sort() : "close を呼んでいない"}`);
    });
  }
  assert.deepEqual(own, [], "**分岐が本に残ると、配線を足したとき枝を忘れる**");
});

// ---- the agents' definitions, hooks.json's commands, no ledger in the distributed folder (moved from the contract test, P4 段3-5,
//      2026-11-12) / 体の定義・hooks.json の command・配布物の中にログが無い（契約試験から移した。P4 段3-5、2026-11-12）----
//   No agent may hold these tools: they are taken away in the frontmatter, not by an instruction. Removing SendMessage also removes the
//   roster of the other agents (measured) / どの体にも持たせてはいけない道具。**指示ではなく frontmatter で外す**（SendMessage を外すと名簿も届かない。実測）
const FORBIDDEN = ["Write", "Edit", "NotebookEdit", "Agent", "Workflow", "SendMessage", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate"];
//   Each agent's tools, copied into the test: change the definition and this too. The gatekeeper only reads; the replicator needs Bash
//   to count; the peer lost Bash so that "the body that runs / the body that reads" is real. An agent with no tool cannot be made (the
//   platform refuses; an empty tools: gives all), so the blind reader and the drafter keep Read and a hook refuses every call /
//   体ごとの道具を試験に書き写す。定義を変えたらここも。門番は読むだけ・追試者は数えるために Bash・査読者は Bash を外した（走らせる体／読む体の軸を本物に）。
//   道具ゼロの体は作れない（tools: を空にすると全部持つ。実測）ので、目隠しの読み手と下書きの読み手は Read を書き、フックが全部の呼び出しを拒否する
const EXPECTED_TOOLS: Record<string, string[]> = {
  gatekeeper: ["Read", "Glob", "Grep"], replicator: ["Read", "Glob", "Grep", "Bash"], clusterer: ["Read"],
  "blind-reader": ["Read"], drafter: ["Read"], peer: ["Read", "Glob", "Grep"],
};
/** The contract test's frontmatter(): a strict "---\n…\n---\n" head, key: value lines not starting with a space, and the body after it /
 *  契約試験の frontmatter()。頭の --- の間の key: value（空白で始まらない行）と、その後ろの本文 */
function agentDef(path: string): { fm: Record<string, string> | null; body: string } {
  const text = read(path);
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return { fm: null, body: text };
  const fm: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    if (line.includes(":") && !line.startsWith(" ")) { const i = line.indexOf(":"); fm[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return { fm, body: text.slice(m.index! + m[0].length) };
}
const defs = readdirSync(AGENTS).filter((f) => f.endsWith(".md")).sort();
test(`agents/ に体がある（${defs.length}）`, () => { assert.ok(defs.length > 0); });
//   The bodies' source of truth is maynae (taken in under vendor/maynae/agents/). peer-guard and payload-guard read the plugin's own
//   agents/ folder at run time, so the bodies stay there as copies, and each copy must be the taken-in file byte for byte (2026-12-13) /
//   体の正本は maynae（vendor/maynae/agents/ に取り込む）。peer-guard と payload-guard は走るときに plugin の agents/ を読むので、
//   体はそこに写しとして置き、写しは取り込んだ file と 1 字も違わないこと（2026-12-13）
const VENDOR_AGENTS = join(PLUGIN, "vendor", "maynae", "agents");
const vendorDefs = existsSync(VENDOR_AGENTS) ? readdirSync(VENDOR_AGENTS).filter((f) => f.endsWith(".md")).sort() : [];
test(`**体の写しは maynae から取り込んだ物と 1 字も違わない**（${vendorDefs.length} 体。直すなら maynae を直して取り込み直す）`, () => {
  const bad = vendorDefs.filter((f) => !existsSync(join(AGENTS, f)) || !readFileSync(join(AGENTS, f)).equals(readFileSync(join(VENDOR_AGENTS, f))));
  assert.ok(vendorDefs.length > 0 && !bad.length, `取り込んだ体 ${vendorDefs.length} ／ 写しが違うか無い: ${bad.join(", ")}`);
});
for (const f of defs) {
  const { fm, body } = agentDef(join(AGENTS, f));
  test(`${f}: frontmatter が読める`, () => { assert.ok(fm !== null); });
  if (fm === null) continue;
  //   The cost is declared by the agent; the hook holds no list. Without it 条2 applies (fail closed), and even a cheap agent then waits
  //   for the gatekeeper / 費用は体の側が宣言する。フックは一覧を持たない。無いと条2 が課され、安い体まで門番を要求して止まる
  test(`${f}: **費用を宣言している**（cost_kt）`, () => {
    assert.ok("cost_kt" in fm, "無いと条2 が課され、安い体まで門番を要求して止まる");
  });
  for (const key of ["name", "description", "tools"]) {
    test(`${f}: frontmatter に ${key} がある`, () => { assert.ok(key in fm, JSON.stringify(Object.keys(fm).sort())); });
  }
  const tools = (fm.tools ?? "").split(",").map((t) => t.trim()).filter((t) => t);
  test(`${f}: tools が空でない`, () => { assert.ok(tools.length > 0); });
  test(`${f}: 禁止された道具を持たない`, () => {
    const bad = tools.filter((t) => FORBIDDEN.some((b) => t === b || t.startsWith(b + "(")));
    assert.deepEqual(bad, [], `持っている: ${bad}`);
  });
  const nm = fm.name || f.slice(0, -3);
  test(`${f}: **試験に道具が書き写してある**`, () => {
    assert.ok(nm in EXPECTED_TOOLS, `EXPECTED_TOOLS に ${nm} が無い。体を足したら試験にも書くこと`);
  });
  if (nm in EXPECTED_TOOLS) {
    test(`${f}: 道具が試験と一致する`, () => {
      assert.deepEqual([...new Set(tools)].sort(), [...EXPECTED_TOOLS[nm]].sort(), "定義 / 試験");
    });
  }
  //   An agent with Bash can write; no mechanism stops it, so the body must say it does not rewrite /
  //   Bash を持つ体は、書き換えないことを本文で明示する（機構では止められない）
  if (tools.includes("Bash")) {
    test(`${f}: Bash を持つので「書き換えない」を本文に明記している`, () => {
      assert.ok(body.includes("書き換え") || body.includes("Do not rewrite"), "Bash があると書けてしまう。機構で止められない以上、明示が要る");
    });
  }
  //   The pull side: an agent with Read can fetch the conversation history (measured: 1119 files under ~/.claude/projects globbed, one
  //   read). The body says not to; an agent that uses no tool at all says something stronger / pull 側。Read を持つ体は会話履歴を取りに行ける
  //   （実測: ~/.claude/projects 配下 1119 件を Glob し、1 件を Read できた）。会話履歴を読むなと明記する。道具を 1 つも使わない体は、より強い制約を書いているので免除
  test(`${f}: **会話履歴を読むな（または道具を使うな）と明記している**`, () => {
    const stronger = ["道具を1つも使わない", "道具を1つも使いません", "Do not use any tools"].some((w) => body.includes(w));
    assert.ok(body.includes(".claude/projects") || stronger, "tools の制限は push 側だけ。pull 側は Read で素通りする");
  });
}

test("hooks/hooks.json がある", () => { assert.ok(existsSync(HJ)); });
test("hooks/peer-guard.mts がある", () => { assert.ok(existsSync(GUARD)); });
//   The wiring moved to registry.json (the entry, 2026-08-21): watching hooks.json alone stays green when the real wiring is gone /
//   配線の在り処は registry.json へ移った（受け口の導入 2026-08-21）。hooks.json 側を見続けると、本当の配線が消えても緑のまま
test('PreToolUse が matcher "Agent" で登録されている（registry）', () => {
  assert.ok((REG().PreToolUse ?? []).some((r) => r.matcher === "Agent"), JSON.stringify(REG().PreToolUse));
});
test("**PostToolUse が登録されている**（門番の判定を記録する経路）", () => {
  assert.ok((REG().PostToolUse ?? []).some((r) => r.matcher === "Agent"), JSON.stringify(REG().PostToolUse));
});
/** The PreToolUse and PostToolUse entries of hooks.json, and their commands / hooks.json の PreToolUse と PostToolUse の項と command */
const hjEntries = (): Row[] => [...(hj2().PreToolUse ?? []), ...(hj2().PostToolUse ?? [])].flatMap((e) => (e.hooks as Row[] | undefined) ?? []);
const hjCmds = (): string[] => hjEntries().map((c) => String(c.command ?? ""));
test("command が ${CLAUDE_PLUGIN_ROOT} を使っている", () => {
  assert.ok(hjCmds().some((c) => c.includes("${CLAUDE_PLUGIN_ROOT}")), JSON.stringify(hjCmds()));
});
//   The fatal spot: with no quotes and no interpreter, the hook goes silently dead where the path has a space (measured 3 times) /
//   致命だった箇所。引用符もインタプリタも無いと、パスに空白が含まれる導入先でフックが黙って無効になる（実測 3 回）
test("**command がインタプリタを明示している**", () => {
  const ok = hjCmds().every((c) => ["python3 ", "python ", "sh ", "bash ", "node "].some((p) => c.trim().startsWith(p)));   // node: 受け口が TS（2026-11-07）
  assert.ok(ok, `shebang と実行権に頼ると、環境によっては起動しない: ${JSON.stringify(hjCmds())}`);
});
test("**command のパスが引用符で囲まれている**", () => {
  assert.ok(hjCmds().every((c) => c.includes('"${CLAUDE_PLUGIN_ROOT}')), `空白を含むパスで黙って無効になる: ${JSON.stringify(hjCmds())}`);
});
test("hooks に timeout がある", () => {
  assert.ok(hjEntries().every((c) => Number.isInteger(c.timeout)), "フックが吊ると全 Agent 呼び出しが止まる");
});
//   The whole hooks folder: no ledger is made inside what is distributed / hooks の folder 全体を見る。配布物の中にログが作られていない
test("配布物の中にログが無い", () => {
  const stray = readdirSync(HOOKS).filter((f) => f.endsWith(".jsonl"));
  assert.deepEqual(stray, []);
});

// ---- check_wiring (moved from the contract test, P4 stage 3-6, 2026-11-12) ／ check_wiring（契約試験から移した。P4 段3-6） ----
//   check_wiring.mts (moved from Python, P4 2026-11-16): the whole tool runs as a node child, NODE_TEST_CONTEXT taken out; its
//   functions are imported
//   check_wiring.mts（Python から移した。P4 2026-11-16）。道具の丸ごとは node の子で起こし、子の env から NODE_TEST_CONTEXT を外す。関数は import する
const CW = join(PLUGIN, "scripts", "check_wiring.mts");
const cwEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => {
  const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  return e;
};
//   Calls one function of check_wiring.mts (pick: pickInstall over the cases; present: the sorted names) /
//   check_wiring.mts の関数を 1 つ呼ぶ（pick: 見本ごとに pickInstall、present: 並べた名前）
type CwArg = { fn: "pick"; mk: unknown; has: string[]; cases: unknown[] } | { fn: "present"; root: string };
function cwCall(a: CwArg): unknown {
  if (a.fn === "pick") return a.cases.map((e) => CWM.pickInstall(a.mk, e, (loc) => a.has.includes(loc)));
  return [...CWM.present(a.root)].sort();
}

//   A stopped install left at the head of the list must not be read as the distributed copy. A fixed sample, not this machine's
//   settings. ci_local.mts's copy (pickInstall) is checked in test_ci_local.ts
//   止めた置き場が一覧の先頭に残ると、先頭から選ぶ形は古い写しを読む。固定の見本で縛る（台の設定に依らない）。ci_local.mts の写しは test_ci_local.ts が見る
test("**check_wiring の配布物の置き場は、有効になっている ratchet を選ぶ**（止めた置き場が先頭に残っても読まない。見本 4 通り）", () => {
  const mk = { old: { installLocation: "/x/old" }, new: { installLocation: "/x/new" }, other: { installLocation: "/x/o" } };
  const cases: [Record<string, boolean>, string | null][] = [
    [{ "vicara@old": false, "vicara@new": true }, "/x/new"],      // the enabled one, even with the stopped one first / 止めた方が先頭でも、有効な方
    [{ "vicara@old": true }, "/x/old"],
    [{ "vicara@old": false, "vicara@new": false }, null],         // marks but none enabled: do not fall to the head / 印は在るのに有効が無い → 先頭に落ちない
    [{}, "/x/old"],                                                 // no marks readable: the head, as before / 印が読めない → 前と同じく先頭
  ];
  const got = cwCall({ fn: "pick", mk, has: ["/x/old", "/x/new"], cases: cases.map(([e]) => e) }) as (string | null)[];
  const bad = cases.map(([e, w], i) => [e, w, got[i]] as const).filter(([, w, g]) => g !== w);
  assert.deepEqual(bad, [], `見本と合わないもの（有効の印, 期待, 実際）: ${JSON.stringify(bad)}`);
});

//   An install with 7 declared gates, and a ledger row made by the test (a CI machine has no ledger; without it the tool steps down
//   to "cannot measure" and claims nothing). Run once without git, then once after `git init` (its HEAD differs from origin/main)
//   実体に 7 本を宣言した置き場と、試験が作る台帳の 1 行（CI の機械には台帳が無い。無いと器は「測れない」で降り、何も主張しない）。
//   git でない置き場で 1 回、git init してから 1 回走らせる（その HEAD は origin/main と違う）
const cwNames = [..."abcdefg"].map((c) => `${c}${c}-guard`);
const cwRuns = once(() => {
  const root = tmp("cw-inst-");
  const h = join(root, "plugins", "vicara", "hooks");
  mkdirSync(h, { recursive: true });
  writeFileSync(join(h, "registry.json"), JSON.stringify({
    PreToolUse: cwNames.slice(0, -1).map((n) => ({ hooks: [{ command: `x/${n}.py` }] })),
    Stop: [{ hooks: [{ command: `x/${cwNames[cwNames.length - 1]}.py` }] }],
  }));
  for (const n of [...cwNames, "_base", "dispatch"]) writeFileSync(join(h, `${n}.py`), "#");
  const st = tmp("cw-state-");
  writeFileSync(join(st, "guard.jsonl"), JSON.stringify({ at: "2026-09-04T00:00:00+0900", hook: "aa-guard", decision: "skip", rule: "x" }) + "\n");
  const env = cwEnv({ MAYNAE_INSTALL_ROOT: root, MAYNAE_STATE_DIR: st });
  const run = (): string => spawnSync("node", [CW], { cwd: ROOT_REPO, encoding: "utf-8", env, timeout: 120_000 }).stdout ?? "";
  const plain = run();
  const genv = cwEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
  spawnSync("git", ["init", "-q", root], { env: genv });
  spawnSync("git", ["-C", root, "add", "-A"], { env: genv });
  spawnSync("git", ["-C", root, "-c", "commit.gpgsign=false", "commit", "-q", "-m", "inst"], { env: genv });
  return { root, plain, git: run() };
});
//   The branch's own count must differ from 7, or this check claims nothing / 枝の本数が 7 と同じなら、この検査は何も主張しない
const cwBranch = (): number => new Set([...read(join(HOOKS, "registry.json")).matchAll(/([a-z0-9-]+)\.py/g)].map((m) => m[1]).filter((n) => n !== "_base")).size;
test("**`check_wiring` は、走る実体の宣言を数える**（枝の宣言を読まない）", () => {
  const { plain } = cwRuns();
  assert.ok(plain.includes("/ 7本") && cwBranch() !== 7, `${plain.trim().slice(0, 200)}。**枝は ${cwBranch()}本、実体は 7本**（同じ数なら、この検査は何も主張しない）`);
});
//   `dispatch` is not a gate: it is the dispatcher itself, like `_base` / `dispatch` は器ではない。配り手そのもの（`_base` と同じ）
test("**`present()` は `_base` と `dispatch` を器に数えない**", () => {
  assert.deepEqual(cwCall({ fn: "present", root: cwRuns().root }), [...cwNames].sort());
});
//   Forgetting to follow leaves the install old and silently back (three times on 2026-09-03). Two shas compared directly
//   追随を忘れると、実体が古いまま静かに戻る（2026-09-03 に 3 回）。2 つの sha を直に比べる
test("**実体が `origin/main` からずれていたら言う**（追随忘れが静かに戻らない）", () => {
  const { git } = cwRuns();
  assert.ok(git.includes("origin/main と違う"), git.trim().slice(0, 200));
});
//   Positive control: say nothing when not drifted (a non-git install too) / 陽性対照: ずれていなければ言わない（git でない置き場でも黙る）
test("**ずれていなければ言わない**（`git` でない置き場でも黙る）", () => {
  const { plain } = cwRuns();
  assert.ok(!plain.includes("origin/main と違う"), plain.trim().slice(0, 120));
});

//   The gate ledger passed 512 MiB on 2026-12-20 and reading it as one string crashed check_wiring. textLines reads it a piece at a time and
//   must give the same lines as reading it whole, even when a piece ends inside a multi-byte character or a \r\n /
//   門の台帳が 2026-12-20 に 512 MiB を超え、丸ごと読むと check_wiring が落ちた。少しずつ読んでも、丸ごと読んだときと同じ行を返す
test("**配線の検査は門の台帳を少しずつ読み、丸ごと読んだときと同じ行を返す**（切れ目が多バイトの字や \\r\\n の中でも。2026-12-20、台帳が 512 MiB を超えた）", () => {
  const d = mkdtempSync(join(tmpdir(), "vicara-textlines-"));
  try {
    const p = join(d, "guard.jsonl");
    const body = '{"hook":"門","at":"2026-12-20T09:00"}\r\n{"hook":"b","at":"x"}\n\n漢字の行\rおわり';
    //   Also a file that ends with a newline (the real ledger's shape) and an empty file (査読 F6) / 改行で終わる file と空の file も
    for (const b of [body, body + "\n", ""]) {
      writeFileSync(p, b);
      const whole = b.replace(/\r\n?/g, "\n").split("\n");
      for (const n of [1, 2, 3, 5, 7, 64]) assert.deepEqual([...CWM.textLines(p, n)], whole, `chunk ${n} / ${JSON.stringify(b.slice(-3))}`);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
