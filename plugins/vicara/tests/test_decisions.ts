// The checks of decision names and the ledger's vocabulary, moved from the contract test (P4: the contract test into TypeScript,
// 2026-11-11). The old checks sat in six sections: "the ledger's reserved words", "who wrote the row can be read from the ledger"
// (the base, no Python gates, every gate writes its name, no bytecode, one name for the crash exit), "every ledger row has a time to the
// second", "a judging wiring always writes its denominator to the ledger", "the outcome of a decision name can be measured from the code"
// (the measuring tool and its self-test, every record() writes "hook") and "decision names fold into outcome x rule" (the parts that read
// rules.json alone).
// Moved on 2026-11-12 (P4 stage 3-3): the checks that read every gate's declaration (DECISIONS declared, the drift, the probe with a gate
// without a declaration, the record() drivers of every gate), "a decision name belongs to exactly one rule" with its reverse and probes,
// and the checks of the measured outcome and of the table against the declarations (evals/outcome_of.py was rewritten as outcome_of.mts).
// Moved on 2026-11-12 (P4 stage 3-4), with evals/ledger_names.py and ledger_read.py rewritten as .mts: the checks that call the ledger's
// readers (MAYNAE_STATE_DIR keeps the default ledgers, the block row, the old form, the stop points, the reader knows every name, old and
// new rows align to one name, a row that disagrees with the table keeps its own side and gets no old name).
// The bundler run_contract.mts runs this file and counts it as "TS の試験 test_decisions.ts: …".
// 決定名と台帳の語彙の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）。旧い検査は 6 つの節にあった:
// 「台帳の予約語」「どの機構が書いたか、台帳から引ける」（土台・Python の門は 0 本・全部の門が名前を書く・生成物を残さない・落ちたときの閉じ方の名前）
// 「台帳の全行が、秒までの時刻を持つ」「判定の配線は、必ず分母を台帳に書く」「決定名の『結果』を、実装から測れる」（測る器と検算・record() が hook 欄を書く）
// 「決定名を『結果 × 規則』に畳める」（rules.json だけを読む所）。
// 2026-11-12（P4 段3-3）に移したもの: 全部の門の宣言を読む検査（DECISIONS の宣言・宣言に無い名前・宣言を持たない本を混ぜた陽性対照・全部の門への
// record() の払い出し）、「決定名は、属する規則がちょうど1つ」とその逆向きと陽性対照、測った結果と表と宣言の検査（evals/outcome_of.py は outcome_of.mts に書き直した）。
// 2026-11-12（P4 段3-4）に移したもの（evals/ledger_names.py・ledger_read.py は .mts に書き直した）: 台帳の読み手を呼ぶ検査（MAYNAE_STATE_DIR でも
// 既定の台帳を落とさない・block の集約行・旧い形・止める地点・読む側が全部の名前を認識する・新旧の行が 1 つの名前に揃う・表と食い違う行は行の側を返し旧名を与えない）。
// 束ね役 run_contract.mts がこの file を走らせ、「TS の試験 test_decisions.ts: …」として数える。
//   Nothing is written into this repository or under the real HOME: every gate run gets its own state folder, ledger and HOME /
//   このリポジトリにも本物の HOME の下にも書かない。門を走らせるたびに状態の置き場・台帳・HOME を作る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scan as scanOutcomes, scanSource } from "../evals/outcome_of.mts";
import { align, oldName as lnOldName, pointOf, table } from "../evals/ledger_names.mts";
import * as LR from "../evals/ledger_read.mts";
import * as GF from "../scripts/gate_files.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const EVALS = join(PLUGIN, "evals");
const ENTRY = "dispatch.mts";
const NOT_A_HOOK = ["_base.py"];

const wk = mkdtempSync(join(tmpdir(), "dc-wk-"));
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

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];
const read = (p: string): string => readFileSync(p, "utf-8");
const lineOf = (src: string, i: number): number => src.slice(0, i).split("\n").length;
/** Python's repr of a list of strings, so a name keeps the characters of the old f-string / 文字列の list の Python の repr（名前を元の f 文字列と同じ字に） */
const pyList = (xs: string[]): string => `[${xs.map((x) => `'${x}'`).join(", ")}]`;

/** The Python gates (hook_files() of the contract test) and the TS gates with the entry / Python の門（契約試験の hook_files()）と、TS の門と受け口 */
const pyHooks = (): string[] => readdirSync(HOOKS).filter((f) => f.endsWith(".py") && !NOT_A_HOOK.includes(f)).sort();
//   With the gates taken in from maynae (vendor/, 2026-12-03): scripts/gate_files.mts / 取り込んだ門も入れる
const tsGates = (): string[] => GF.gateFiles(HOOKS, (f) => f.endsWith(".mts") && f !== ENTRY);

/** The env of one run: a fresh state folder, ledger and HOME. The caller's observe flag and compile cache are not passed /
 *  1 回分の env: まっさらな状態の置き場・台帳・HOME。呼び手の観測の旗と読み込みの控えは渡さない */
function isolated(st: string, log: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    MAYNAE_GUARD_LOG: log, CLAUDE_PLUGIN_ROOT: PLUGIN, HOME: join(st, "home") };
  for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete env[k];
  mkdirSync(join(st, "home"), { recursive: true });
  return env;
}
const runGate = (script: string, env: NodeJS.ProcessEnv, payload: Row, timeout: number) =>
  spawnSync(script.endsWith(".mts") ? "node" : "python3", [script], { env, input: JSON.stringify(payload), encoding: "utf-8", timeout });

// ---- 台帳の予約語（**行の時刻を上書きさせない**）（2026-08-29）
//   record() puts the row's own keys first and the extra after them, so an "at" in the extra overwrote the row's time (all 78 push_checked
//   rows were older than the row before them). The contract test read only the Python gates' record() calls; since the Python gates are 0
//   (2026-11-09) it read nothing and was always green. Now the TS gates are read too (dispatch.mts's own record() still spreads the extra
//   after "at"), the keys may be unquoted, and at least 100 calls must be read, so an empty scan is red /
//   record() は行の欄を先に置いて extra を後から重ねるので、extra の "at" が行の時刻を上書きした（push_checked 78 行がすべて直前の行より古かった）。
//   契約試験は Python の門の record() だけを読んでいて、Python の門が 0 本になった 2026-11-09 から何も読まずにいつも緑だった。TS の門も読み
//   （dispatch.mts の自前の record() はいまも extra を "at" の後に重ねる）、引用符の無い鍵も拾い、読んだ呼び出しが 100 未満なら赤にする
test("**台帳の予約語を `extra` で上書きしていない**（行の時刻が狂う。**19本を全数で見る**）", () => {
  const RESERVED = ["at", "event", "session", "hook", "decision", "observe"];
  const hits: string[] = [];
  let seen = 0;
  for (const f of GF.gateFiles(HOOKS, (x) => x.endsWith(".py") || x.endsWith(".mts"))) {
    const src = read(GF.gatePath(HOOKS, f));
    const keyRe = f.endsWith(".py") ? /["'](\w+)["']\s*:/g : /(?:["'](\w+)["']|(?<![\w.?"'$])([A-Za-z_]\w*))\s*:(?!:)/g;
    for (const m of src.matchAll(/record\([^)]*?\{([^{}]*)\}/g)) {
      seen += 1;
      const keys = new Set([...m[1].matchAll(keyRe)].map((k) => k[1] ?? k[2]));
      const bad = RESERVED.filter((k) => keys.has(k)).sort();
      if (bad.length) hits.push(`${f}:${lineOf(src, m.index ?? 0)} ${pyList(bad)}`);
    }
  }
  assert.deepEqual(hits, [], `当たった箇所=${JSON.stringify(hits)}`);
  assert.ok(seen >= 100, `record( の呼び出しを ${seen} 件しか読んでいない（門の record の形が変わり、走査が空振りしている）`);
});

// ---- **どの機構が書いたか、台帳から引ける**（2026-08-23）
//   The base is the TS part lib/gate.mts (2026-11-09: no Python gate is left, _base.py and lib/_msg.py were removed) /
//   土台は TS の部品 lib/gate.mts（2026-11-09、Python の門が 0 本になり _base.py・lib/_msg.py を消した）
test("**機構の土台がある**（`lib/gate.mts`。Python の土台 `_base.py` は無い）", () => {
  assert.ok(existsSync(join(HOOKS, "lib", "gate.mts")) && !existsSync(join(HOOKS, "_base.py")), "置き場・台帳・落ちたときの閉じ方を1つにする");
});

test("**Python の門は 0 本**（hooks/*.py が無い。門は hooks/*.mts）", () => {
  assert.deepEqual(pyHooks(), [], pyList(pyHooks()));
});

//   The old check read only the Python gates (0 since 2026-11-09). It now also reads that every TS gate passes its own name (const HOOK =
//   "<file name>") to the base's recorder, that the base's row and crash row carry "hook", and that the entry's own record() writes
//   hook: "dispatch" / 旧い検査は Python の門だけを読んでいた（2026-11-09 から 0 本）。TS の門が自分の名前（const HOOK = "<file の名前>"）を土台の
//   書き手に渡すこと、土台の行と落ちたときの行が "hook" を持つこと、受け口の自前の record() が hook: "dispatch" を書くことも見る
test(`**すべての機構が、台帳に自分の名前を書く**（TS の門 ${tsGates().length}本・受け口・土台）`, () => {
  const nohook: string[] = [];
  for (const f of readdirSync(HOOKS).filter((x) => x.endsWith(".py") && x !== "_base.py").sort()) {
    const src = read(join(HOOKS, f));
    const i = src.indexOf("def record(");
    if (i < 0) { nohook.push(`${f}（record が無い）`); continue; }
    if (!src.slice(i, i + 1400).includes('"hook"')) nohook.push(f);
  }
  for (const f of tsGates()) {
    const src = read(GF.gatePath(HOOKS, f));
    const name = f.replace(/\.mts$/, "");
    if (!src.includes(`const HOOK = "${name}"`) || !/\brecorder\(HOOK\b/.test(src)) nohook.push(f);
  }
  const base = read(join(HOOKS, "lib", "gate.mts"));
  //   Since maynae 0.25.8 (2026-12-08) the rows go through the state store, state().log({...}), not appendJsonl(logPath(), {...}) /
  //   maynae 0.25.8（2026-12-08）から、行は appendJsonl(logPath(), {...}) でなく置き場の口 state().log({...}) を通る
  const rowsWithHook = [...base.matchAll(/(?:appendJsonl\(logPath\(\), |state\(\)\.log\()\{([^}]*)\}/g)].filter((m) => /\bhook\b/.test(m[1])).length;
  if (rowsWithHook < 2) nohook.push(`lib/gate.mts（hook を持つ行 ${rowsWithHook}）`);
  if (!/const row: Obj = \{[^}]*\bhook: "dispatch"/.test(read(join(HOOKS, ENTRY)))) nohook.push(ENTRY);
  assert.deepEqual(nohook, [], `書かない: ${JSON.stringify(nohook)}。**機構ごとの分母が取れなくなる**`);
});

//   Only the Python gates can leave bytecode; with 0 of them this reads nothing, and "Python の門は 0 本" above turns red first if one comes
//   back / 生成物を残しうるのは Python の門だけ。0 本の間は何も読まない（1 本でも戻れば上の「Python の門は 0 本」が先に赤になる）
test(`**すべての機構が、生成物を残さない設定を持つ**（${pyHooks().length}本）`, () => {
  const nobc = pyHooks().filter((f) => !read(join(HOOKS, f)).includes("dont_write_bytecode"));
  assert.deepEqual(nobc, [], `持たない: ${JSON.stringify(nobc)}。**\`_base\` を読んだ瞬間に \`__pycache__\` ができる**`);
});

//   The old check was `len(names) <= 1 or _BASE`, and _BASE (a path string) is always true. Now the names of the crash exits are gathered
//   from the Python gates and from the TS gates, the entry and lib/ (`function failClosed|_fail_closed|_fc(`), and more than one name is red.
//   The name lists where it reads (the old f-string showed only the Python gates' names) /
//   旧い検査は `len(names) <= 1 or _BASE` で、_BASE（道の文字列）はいつも真だった。Python の門と、TS の門・受け口・lib/ の落ちたときの出口の名前
//   （`function failClosed|_fail_closed|_fc(`）を集め、2 つ以上なら赤にする。名前には読む所を書く（元の f 文字列は Python の門の名前だけを出していた）
const pyFc = (): string[] => [...new Set(readdirSync(HOOKS).filter((f) => f.endsWith(".py"))
  .flatMap((f) => [...read(join(HOOKS, f)).matchAll(/def (_fail_closed|_fc)\(/g)].map((m) => m[1])))].sort();
test("**落ちたときの閉じ方の名前が、増えていない**（Python の門・TS の門・受け口・lib/）", () => {
  const ts = [...GF.gateFiles(HOOKS).map((f) => GF.gatePath(HOOKS, f)),
    ...readdirSync(join(HOOKS, "lib")).filter((f) => f.endsWith(".mts")).map((f) => join(HOOKS, "lib", f))];
  const names = new Set(pyFc());
  for (const p of ts) for (const m of read(p).matchAll(/function (failClosed|_fail_closed|_fc)\(/g)) names.add(m[1]);
  assert.ok(names.size <= 1, `いま ${pyList([...names].sort())}。\`_fail_closed\` 10本 ／ \`_fc\` 8本 に割れていた（うち1本は両方持っていた）。`
    + "**同じことをする関数が2つの名前で散ると、片方だけ直す事故になる**");
});

// ---- **台帳の全行が、秒までの時刻を持つ**（2026-08-26）
//   Every gate (the entry too) is run with PreToolUse (Bash "echo hi") and with Stop, all into one ledger. The old run left HOME alone; now
//   HOME is a temporary folder as well. Each of the three checks also needs at least one row (an empty ledger was green for two of them) /
//   全部の門（受け口も）に PreToolUse（Bash の echo hi）と Stop を当て、1 本の台帳に書かせる。旧い走行は HOME を本物のままにしていた。HOME も一時の
//   folder に向ける。3 つの検査とも行が 1 本以上あることも見る（空の台帳で 2 つは緑だった）
let atRows: Row[] | null = null;
function atRun(): Row[] {
  if (atRows) return atRows;
  const st = tmp("dc-at-");
  const log = join(st, "g.jsonl");
  const env = isolated(st, log);
  for (const [ev, ti] of [["PreToolUse", { command: "echo hi" }], ["Stop", null]] as const) {
    for (const f of GF.gateFiles(HOOKS, (x) => (x.endsWith(".py") && x !== "_base.py") || x.endsWith(".mts"))) {
      const pl: Row = { hook_event_name: ev, tool_name: "Bash", session_id: "T-t", cwd: PLUGIN, agent_id: "main",
        last_assistant_message: "ふつうの文です。" };
      if (ti) pl.tool_input = ti;
      runGate(GF.gatePath(HOOKS, f), env, pl, 90_000);
    }
  }
  atRows = rowsOf(log);
  return atRows;
}
//   The old count took any row with "hook", the crash row too. Now only rows that are not a crash or an undeclared name count, so a gate
//   that falls over on every input is not counted as writing / 旧い数は "hook" を持つ行なら落ちたときの行も数えた。落ちた行と宣言に無い名前の行を
//   数えない（どの入力でも落ちる門を「書いた」と数えない）
test("**陽性対照: 2行事を当てると、14本以上が台帳に行を出す**（1行でも通る形にしない）", () => {
  const rows = atRun();
  const hooks = new Set(rows.filter((r) => r.hook && r.decision !== "crash" && r.decision !== "decision_undeclared").map((r) => String(r.hook)));
  const crashed = [...new Set(rows.filter((r) => r.decision === "crash").map((r) => String(r.hook)))].sort();
  assert.ok(hooks.size >= 14, `${hooks.size}本しか出していない: ${pyList([...hooks].sort())} ／ 落ちた門: ${pyList(crashed)}`);
});
test("**台帳の全行が `at` を持つ**（観測腕の突き合わせに要る）", () => {
  const rows = atRun();
  const noat = [...new Set(rows.filter((r) => !("at" in r)).map((r) => String(r.hook || "(欄なし)")))].sort();
  assert.ok(rows.length > 0, "台帳に 1 行も無い（門を走らせられていない）");
  assert.deepEqual(noat, [], `持っていない: ${pyList(noat)}`);
});
test("**時刻は秒まで在る**（分までだと突き合わせがぼやける）", () => {
  const rows = atRun();
  const bad = rows.filter((r) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(r.at ?? "")));
  assert.ok(rows.length > 0, "台帳に 1 行も無い（門を走らせられていない）");
  assert.deepEqual(bad.map((r) => String(r.at).slice(0, 20)).slice(0, 3), []);
});

// ---- **判定の配線は、必ず分母を台帳に書く**（2026-08-23）
//   Only the judging wirings must write a row for a pass too ("溜める" wirings would fill the ledger, "数える" only records what happened) /
//   通した段も行を書くのは判定の配線だけ（溜める配線は台帳を埋める。数える配線は起こったことを残すだけ）
type Wire = { matcher?: string; script: string; role?: string };
const REG = JSON.parse(read(join(HOOKS, "registry.json"))) as Record<string, Wire[]>;
const roles: [string, string, string, string | undefined][] = Object.entries(REG).flatMap(([ev, ws]) =>
  ws.map((w) => [ev, w.matcher ?? "*", w.script, w.role] as [string, string, string, string | undefined]));
test(`**全配線に \`role\` が在る**（判定 / 溜める / 数える）`, () => {
  const norole = roles.filter((r) => !["判定", "溜める", "数える"].includes(r[3] ?? ""));
  assert.deepEqual(norole, []);
});

const TOOLIN: Record<string, Row> = {
  Bash: { command: "echo hi" },
  Write: { file_path: "/tmp/x.txt", content: "x" },
  Edit: { file_path: "/tmp/x.txt", old_string: "a", new_string: "b" },
  //   A payload inside the gate's charge: for general-purpose there is nothing to record, which is not a hole in the denominator /
  //   管轄内の payload を投げる。管轄外（general-purpose）だと記録が無くて当然で、分母の穴ではない
  Agent: { prompt: "x", subagent_type: "vicara:peer" },
  SendMessage: { to: "x", message: "y" },
  Read: { file_path: "/tmp/x.txt" },
};
//   The old run counted any non-empty ledger, the crash row too, and left HOME, XDG_STATE_HOME and MAYNAE_GATE_DIR real. Now the run is
//   fully isolated and the ledger must hold a row of that gate that is not a crash or an undeclared name /
//   旧い走行は空でない台帳なら落ちた行でも数え、HOME・XDG_STATE_HOME・MAYNAE_GATE_DIR を本物のままにしていた。走行を隔離し、その門の行で、落ちた行でも
//   宣言に無い名前でもないものを求める
test(`**判定の配線は全部、通した段も台帳に書く**（配線ごとに payload を投げる）`, () => {
  const nodenom: string[] = [];
  for (const [ev, m, sc, role] of roles) {
    if (role !== "判定") continue;
    const tool = ev === "PreToolUse" || ev === "PostToolUse" ? (m === "*" || m === "" ? "Bash" : m.split("|")[0]) : null;
    const wd = tmp("dc-denom-");
    const log = join(wd, "g.jsonl");
    const pl: Row = { hook_event_name: ev, session_id: "T-denom1", cwd: wd, transcript_path: join(wd, "t.jsonl") };
    if (tool) { pl.tool_name = tool; pl.tool_input = TOOLIN[tool] ?? {}; }
    if (ev === "Stop" || ev === "SubagentStop") { pl.last_assistant_message = "ふつうの文です。"; pl.stop_hook_active = false; }
    if (ev === "UserPromptSubmit") pl.prompt = "こんにちは";
    if (ev === "PostToolUse") pl.tool_response = { ok: true };
    writeFileSync(join(wd, "t.jsonl"), "");
    runGate(join(HOOKS, sc), isolated(wd, log), pl, 30_000);
    const own = GF.gateName(sc);
    const rows = rowsOf(log).filter((r) => r.hook === own && r.decision !== "crash" && r.decision !== "decision_undeclared");
    if (!rows.length) nodenom.push(`${sc} (${ev}, ${m})`);
    rmSync(wd, { recursive: true, force: true });
  }
  assert.deepEqual(nodenom, [], `分母を書かない配線: ${pyList(nodenom)}。**「0件」が読めなくなる**`);
});

// ---- **決定名の「結果」を、実装から測れる**（2026-08-31。段5 の土台）
//   evals/outcome_of.mts (the TS rewrite of outcome_of.py, P4 stage 3-3, 2026-11-12). Its self-test is started as a child, as the contract
//   test did, so the command line is tested too; NODE_TEST_CONTEXT is taken out of the child's env (a nested node would report to this run)
//   evals/outcome_of.mts（outcome_of.py を TS に書き直した。P4 段3-3、2026-11-12）。検算は契約試験と同じく子で起こし、命令の口も試す。
//   子の env から NODE_TEST_CONTEXT を外す（入れ子の node がこの走行へ報告しないように）
const OC = join(EVALS, "outcome_of.mts");
test("**決定名の結果を測る器が在る**", () => {
  assert.ok(existsSync(OC), OC);
});
test("**手で読んだ12件と、測った結果が一致する**（器の検算）", () => {
  const st = tmp("dc-oc-");
  const env = isolated(st, join(st, "g.jsonl"));
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync("node", [OC, "--selftest"], { env, encoding: "utf-8", timeout: 120_000 });
  assert.equal(r.status, 0, (r.stdout || r.stderr || String(r.error)).slice(-400));
  assert.match(r.stdout, /→ 外れ 0件/);
});

// ---- **すべてのフックが、台帳に `hook` 欄を書く**（2026-08-31）
//   The old check parsed the Python gates' record() (0 since 2026-11-09) and read nothing. Now it also reads the TS writers: every row the
//   base writes (the recorder's row and the crash row) and the entry's own row carry "hook" /
//   旧い検査は Python の門の record() を構文木で読み（2026-11-09 から 0 本）何も読んでいなかった。TS の書き手も読む: 土台が書く行（書き手の行と落ちた
//   ときの行）と受け口の自前の行が "hook" を持つ
test("**すべてのフックの `record()` が `hook` 欄を書く**（空だと、どの機構の行か引けない）", () => {
  const nohook: string[] = [];
  for (const f of readdirSync(HOOKS).filter((x) => x.endsWith(".py")).sort()) {
    const src = read(join(HOOKS, f));
    if (src.includes("def record(") && !/["']hook["']/.test(src)) nohook.push(f);
  }
  const base = read(join(HOOKS, "lib", "gate.mts"));
  //   state().log({...}) since maynae 0.25.8 (2026-12-08) / maynae 0.25.8 から置き場の口 state().log({...})
  const rows = [...base.matchAll(/(?:appendJsonl\(logPath\(\), |state\(\)\.log\()\{([^}]*)\}/g)];
  if (rows.length < 2 || rows.some((m) => !/\bhook\b/.test(m[1]))) nohook.push(`lib/gate.mts（行 ${rows.length}）`);
  const disp = read(join(HOOKS, ENTRY)).match(/function record\([^)]*\)[^{]*\{[\s\S]*?\n\}/);
  if (!disp || !/\{ at: [^}]*\bhook: "dispatch"/.test(disp[0])) nohook.push(ENTRY);
  for (const f of ["hearsay-guard.mts", "peer-guard.mts"]) {
    //   Their own record() hands the row to the base's recorder (write / rec), which writes "hook" / 自前の record() は土台の書き手（write・rec）に渡す
    const src = read(GF.gatePath(HOOKS, f));
    const body = src.match(/export function record\([\s\S]*?\n\}/);
    const via = src.match(/const (\w+) = recorder\(HOOK\b/);
    if (!body || !via || !body[0].includes(`${via[1]}(`)) nohook.push(f);
  }
  assert.deepEqual(nohook, [], `書いていない: ${pyList(nohook)}。**実測で 7,136行がこれで空になった**`);
});

// ---- **決定名を「結果 × 規則」に畳める**（2026-08-31。段5 の前提）。rules.json だけを読む検査
const RJ = JSON.parse(read(join(EVALS, "rules.json"))) as Record<string, any>;
//   Also: the table of points is not empty and its keys are hook/rule / 地点の表が空でなく、鍵が hook/rule の形であることも見る
test("**台帳の地点の表が在る**（鍵は `hook/rule`）", () => {
  const sp = RJ["_綴り"];
  assert.ok(sp && typeof sp === "object" && "地点" in sp && "横断" in sp);
  const keys = Object.keys(sp["地点"] ?? {});
  assert.ok(keys.length > 0 && keys.every((k) => /^[^/]+\/[^/]+$/.test(k)), `地点の鍵: ${keys.filter((k) => !/^[^/]+\/[^/]+$/.test(k)).slice(0, 3)}`);
});
test("**「フック全体に属する名前」の置き場が在る**（規則1つに帰属させると嘘になるもの）", () => {
  assert.ok("全体" in RJ);
});
//   Also: the out-of-charge list is not empty (an empty list was green) / 管轄外の一覧が空でないことも見る（空の一覧で緑だった）
test("**「判定して通した」名前が、管轄外に紛れていない**", () => {
  const names = (RJ["管轄外"]?.names ?? []) as string[];
  const ng = names.filter((n) => n.endsWith("_ok") || n.endsWith("_ok_at_stop") || n.endsWith("_hedged")).sort();
  assert.ok(names.length > 0, "管轄外の一覧が空");
  assert.deepEqual(ng, [], `紛れている: ${pyList(ng)}。**0件が「無い」か「見ていない」か区別できなくなる**`);
});

// ---- **決定名は宣言する**（2026-08-30。契約試験から移した: P4 段3-3、2026-11-12）
//   A name passed through a variable or a conditional is invisible to a scan of the call (stepped on three times: gate_recorded /
//   gate_unparsed in a conditional, intent_* / review_* through record(d, kind, row), gate_sub_noted caught by this check itself). So every
//   gate declares RULES and record() checks the name against it; a name outside the declaration is kept as decision_undeclared.
//   The gates are TS (`export const RULES = [ ... ] as const`). A .py file under hooks has no TS declaration and is named as one without
//   (the Python gates are 0 since 2026-11-09; the "Python の門は 0 本" test above holds that).
//   名前が変数や三項演算子で渡されると、呼び出しの走査から見えない（3 度踏んだ）。だから各門が RULES を宣言し、record() が照合する。宣言に無い名前は
//   decision_undeclared として残す。門は TS。hooks の .py は TS の宣言を持たないので「宣言が無い」として名指しされる（Python の門は 2026-11-09 から
//   0 本。上の「Python の門は 0 本」がそれを縛る）
const SP = RJ["_綴り"] as { 地点: Record<string, Record<string, string>>; 横断: Record<string, Record<string, string>> };
const OUTCOME_WORDS = new Set(["crash", "deny", "idle", "note", "pass", "skip", "undeclared"]);
//   A gate taken in from maynae (plan B, 2026-12-03) lives under vendor/ and is called by its path from registry.json; it is read by its name /
//   maynae から取り込んだ門（案 B）は vendor/ に在り、registry.json が道で呼ぶ。名前で読む
const gateFiles = (): string[] => GF.gateFiles(HOOKS, (f) => (f.endsWith(".py") || f.endsWith(".mts")) && !NOT_A_HOOK.includes(f));
const SRCS: Record<string, string> = Object.fromEntries(gateFiles().map((f) => [f, read(GF.gatePath(HOOKS, f))]));

/** The branches a gate declares, or null. Never throws: a gate without a declaration is named by the caller, it does not kill the scan /
 *  門が宣言する枝。無ければ null。例外を投げない（宣言の無い本は呼び手が名指しで落とす。走査を殺さない） */
function declOf(src: string): Set<string> | null {
  if (!src.includes("export const RULES = [")) return null;
  const out = new Set([...src.split("export const RULES = [")[1].split("] as const")[0].replace(/(^|\s)\/\/.*$/gmu, "$1").matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  out.delete("undeclared");
  return out;
}
/** The declarations, the drift and every declared name (old names): the probe below mixes in a gate without a declaration /
 *  宣言・実装・食い違いを一度に返す（下の陽性対照が宣言の無い本を混ぜる） */
function scanDecls(srcs: Record<string, string>): { nodecl: string[]; drift: string[]; all: Set<string> } {
  const nodecl: string[] = [], drift: string[] = [], all = new Set<string>();
  for (const f of Object.keys(srcs).sort()) {
    const h = f.replace(/\.[^.]+$/, "");
    const d = declOf(srcs[f]);
    if (!d) { nodecl.push(f); continue; }
    //   Back to the old names: the checks below are written with them / 旧名に戻して返す（下の検査は旧名で書かれている）
    for (const x of d) all.add(pointOf(h, x)?.["旧名"] ?? x);
    //   The literal record(d, "<outcome>", "<branch>" (the entry dispatch.mts takes no d) and a direct "rule": "<branch>" (a reply carries
    //   "reason", so a dict with it is not a row) / 字面の record(d, "<結果>", "<枝>"（受け口は d を取らない）と、直書きの "rule": "<枝>"（"reason" を持つ辞書は返答）
    const found = new Set([...srcs[f].matchAll(/(?<!function )\brecord\((?:d, )?"[a-z_]+", "([a-z_]+)"/g)].map((m) => m[1]));
    for (const m of srcs[f].matchAll(/"?rule"?:\s*"([a-z_]+)"(?![^{}]*"reason")/g)) found.add(m[1]);
    const miss = [...found].filter((x) => !OUTCOME_WORDS.has(x) && !d.has(x)).sort();
    if (miss.length) drift.push(`${h}: ${pyList(miss)}`);
  }
  return { nodecl, drift, all };
}
const DECL = scanDecls(SRCS);
test(`**全フック（${gateFiles().length}本）が \`DECISIONS\` を宣言している**`, () => {
  assert.deepEqual(DECL.nodecl, [], `宣言が無い: ${pyList(DECL.nodecl)}`);
});
test("**実装が出す名前が、すべて `DECISIONS` に在る**（三項演算子の中も見る）", () => {
  assert.deepEqual(DECL.drift, [], `宣言に無い: ${pyList(DECL.drift)}`);
});

//   **The positive control: a gate in the merged shape** (record() but no declaration) mixed in. The scan must not die and must name it /
//   **陽性対照 —— 合流の形をそのまま入れる**（record() は在るが宣言が無い本）を 1 本混ぜて、走査が死なずに名指しで落とすこと
const PRLIKE = 'export function record(d: object, decision: string, rule: string, extra = {}): void {}\nrecord({}, "deny", "pr_unreviewed");\n';
let probe: ReturnType<typeof scanDecls> | null = null;
let died: string | null = null;
try { probe = scanDecls({ ...SRCS, "pr-guard.mts": PRLIKE }); } catch (e) { died = String(e); }
test("**宣言を持たないフックが1本混ざっても、走査は死なない**（合流の形）", () => {
  assert.equal(died, null, `落ちた: ${died}。**死ぬと以降の検査が丸ごと失われる**`);
});
test("**そのフックは、黙って飛ばさずに名指しで落とす**", () => {
  assert.ok(probe?.nodecl.includes("pr-guard.mts"), `${pyList(probe?.nodecl ?? [])}。飛ばすだけなら、宣言が消えたことに誰も気づかない`);
});

//   **Every gate gets the driver** (2026-08-30, an independent review: driving only secret-guard left the others green with the check
//   removed). The driver imports the gate (not the entry, so its body does not run) and calls its record() with a name; it is always given
//   stdin and a timeout (a gate that reads stdin at the top would wait). NODE_TEST_CONTEXT is taken out of the child's env.
//   **全部の門に払い出す**（2026-08-30、独立レビュー: secret-guard 1 本だけだと、他の本は照合を消しても緑だった）。払い出しは門を import し
//   （入口でないので本体は走らない）record() に名前を渡す。必ず stdin と時間切れを与える。子の env から NODE_TEST_CONTEXT を外す
const DRV = join(tmp("dc-drv-"), "drv.mts");
writeFileSync(DRV, 'import { pathToFileURL } from "node:url";\n'
  + "const m = await import(pathToFileURL(process.env.HOOK_PATH!).href);\n"
  + "//   the entry dispatch.mts takes no d / 受け口 dispatch.mts の record は d を取らない\n"
  + 'if (process.env.HOOK_PATH!.endsWith("dispatch.mts")) m.record("pass", process.env.DECISION_NAME, { x: 1 });\n'
  + 'else m.record({}, "pass", process.env.DECISION_NAME, { x: 1 });\n');
/** The row's old name (evals/ledger_names.mts): a row that disagrees with the table keeps its own decision / 行の旧名。表と食い違う行は行の decision を返す */
const oldName = (row: Row): unknown => lnOldName(row);
const undeclNg: string[] = [], declNg: string[] = [];
let driven = 0;
for (const f of gateFiles()) {
  const d = declOf(SRCS[f]);
  if (!d || !f.endsWith(".mts")) continue;
  driven += 1;
  const st = tmp("dc-dd-");
  const log = join(st, "g.jsonl");
  const drive = (name: string): Row[] => {
    writeFileSync(log, "");
    const env = { ...isolated(st, log), HOOK_PATH: GF.gatePath(HOOKS, f), DECISION_NAME: name };
    delete env.NODE_TEST_CONTEXT;
    spawnSync("node", [DRV], { env, input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {} }), encoding: "utf-8", timeout: 30_000 });
    return rowsOf(log);
  };
  const rows = drive("この名前は宣言に無い");
  //   The masked one is the branch, so undeclared_rule is looked at / 伏せたのは枝なので undeclared_rule を見る
  if (!rows.some((x) => oldName(x) === "decision_undeclared" && x.undeclared_rule === "この名前は宣言に無い")) undeclNg.push(`${f}: ${pyList(rows.map((x) => String(x.decision)))}`);
  //   No false positive: a declared name comes out as it is / 偽陽性を出さない: 宣言に在る名前はそのまま出る
  const ok = [...d].filter((x) => x !== "decision_undeclared" && x !== "hook_crashed").sort()[0];
  if (!drive(ok).some((x) => x.rule === ok)) declNg.push(`${f}: ${ok}`);
}
test(`**19本すべてで、宣言に無い名前が \`decision_undeclared\` になる**（払い出した ${driven}本）`, () => {
  assert.ok(driven > 0, "1 本も払い出していない");
  assert.deepEqual(undeclNg, [], `照合が効いていない: ${pyList(undeclNg)}。**1本だけ払い出すと、他の本は照合を消しても緑のままになる**`);
});
test("**19本すべてで、宣言に在る名前はそのまま出る**（偽陽性を出さない）", () => {
  assert.deepEqual(declNg, [], pyList(declNg));
});

// ---- **決定名は、属する規則がちょうど1つ**（2026-08-30）と **逆向き**（2026-08-30。指摘は独立レビュー）
//   Rules and names are not one to one, so the invariant is no gap and no duplicate. The reverse: a name placed in a rule with no code
//   behind it stayed green (seven pr-guard names lived in the table on a branch without pr-guard).
//   規則と決定名は 1 対 1 にならないので、置く不変条件は漏れ 0・重複 0。逆向き: 実装の無い名前を規則に書いても緑だった（pr-guard の 7 名前）
const placedOf = (rules: Record<string, string[]>): Map<string, number> => {
  const c = new Map<string, number>();
  const add = (xs: string[]) => { for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); };
  for (const v of Object.values(rules)) add(v);
  for (const v of Object.values(RJ["横断"] as Record<string, string[]>)) add(v);
  //   The names that belong to a whole gate count as placed too (2026-08-31) / 「フック全体に属する名前」も帰属である
  for (const [k, v] of Object.entries((RJ["全体"] ?? {}) as Record<string, string[]>)) if (!k.startsWith("_")) add(v);
  add(RJ["管轄外"].names as string[]);
  return c;
};
const PLACED = placedOf(RJ["規則"]);
test("**2つ以上の規則に属する決定名が無い**（重複 0）", () => {
  assert.deepEqual([...PLACED].filter(([, n]) => n > 1).map(([k]) => k).sort(), []);
});
test("**宣言された決定名は、すべてどれか1つに属する**（漏れ 0）", () => {
  const unplaced = [...DECL.all].filter((x) => !PLACED.has(x)).sort();
  assert.deepEqual(unplaced, [], `置いていない: ${pyList(unplaced)}`);
});
test("**規則に帰属している決定名は、すべて実装が宣言している**（死んだ名前 0）", () => {
  const dead = [...PLACED.keys()].filter((x) => !DECL.all.has(x)).sort();
  assert.deepEqual(dead, [], `実装が無い: ${pyList(dead)}。**フックと規則は同じ枝で一緒に動かすこと**`);
});
test("**表に実装の無い名前を足すと、死んだ名前として出る**（この検査が噛んでいる）", () => {
  const p3 = new Map(PLACED).set("この名前を出す実装は無い", 1);
  assert.deepEqual([...p3.keys()].filter((x) => !DECL.all.has(x)).sort(), ["この名前を出す実装は無い"]);
});
test("**表から規則を1つ空にすると、漏れとして出る**（この検査が噛んでいる）", () => {
  const k0 = Object.keys(RJ["規則"]).sort()[0];
  const p2 = placedOf({ ...RJ["規則"], [k0]: [] });
  assert.ok([...DECL.all].some((x) => !p2.has(x)), `${k0} を空にしても漏れが出なかった`);
});

// ---- **決定名の「結果」を、実装から測れる**（2026-08-31。段5 の土台）: evals/outcome_of.mts
//   The crash sites are left out: the exit when a gate falls closes by event (deny / block / nothing), so it is not an unconditional exit /
//   crash の地点は除く（落ちたときの出口は行事で閉じ方が変わり、条件のつかない出口ではない）
const OUT = scanOutcomes(HOOKS);
const STOP_PAIRS = new Set([...OUT.res].filter(([, v]) => v === "止めた").map(([k]) => k));
test("**同じ枝が、止める地点と止めない地点に分かれていない**", () => {
  assert.ok(OUT.res.size > 0, "測った地点が 0");
  const both = [...OUT.res].filter(([, v]) => v === "両方").map(([k]) => k).sort();
  assert.deepEqual(both, [], `割れている: ${pyList(both)}`);
});
test("決定名の結果: 既定で数えるだけの枝は「止めない」と測り、設定で止める後ろの deny は同じ枝のときだけ外す", () => {
  const measure = (cond: string, rule: string): Array<[string, string[], string | undefined]> => {
    const src = `export const RULES = ["told", "other"] as const;\nfunction f() {\n  if (${cond}) { record(d, "note", "told", { n: 0, tell_only: true }); return; }\n`
      + `  record(d, "deny", "${rule}", { n: 0 });\n  block("x");\n}\n`;
    const out = new Map<string, Set<"止めた" | "止めない" | "両方">>(), where = new Map<string, string>();
    scanSource("g", src, out, where, new Map());
    return [...out].map(([k, v]) => [k, [...v].sort(), where.get(k)]);
  };
  const ON = 'process.env.MAYNAE_X_STOP !== "1"';
  assert.deepEqual(measure(ON, "told"), [["g/told", ["止めない"], "note"]]);
  //   a deny of another rule, and a condition that is not the switch, are still counted as stops / ほかの枝の deny と、設定でない条件は、今までどおり止めると数える
  assert.deepEqual(measure(ON, "other"), [["g/told", ["止めない"], "note"], ["g/other", ["止めた"], "deny"]]);
  assert.deepEqual(measure("soft", "told"), [["g/told", ["止めた", "止めない"], "deny"]]);
});
test("**`deny` と書いた地点は止め、それ以外は止めない**（実装と突き合わせ。`crash` は行事で閉じ方が変わるので除く）", () => {
  const mis = [...OUT.res].filter(([k, v]) => OUT.where.get(k) !== "crash" && (OUT.where.get(k) === "deny") !== (v === "止めた"))
    .map(([k, v]) => `${k} ${OUT.where.get(k)} ${v}`).sort();
  assert.deepEqual(mis, [], `食い違い: ${JSON.stringify(mis)}`);
});

// ---- **決定名を「結果 × 規則」に畳める**（2026-08-31。段5 の前提）: the table against the declarations / 表と宣言
const PT = SP["地点"], CR = SP["横断"];
test("**表の地点は、実装の宣言と過不足なく一致する**", () => {
  const impl = new Set<string>();
  for (const [f, src] of Object.entries(SRCS)) for (const x of declOf(src) ?? []) if (!(x in CR)) impl.add(`${f.replace(/\.[^.]+$/, "")}/${x}`);
  const miss = [...impl].filter((k) => !(k in PT)).sort(), dead = Object.keys(PT).filter((k) => !impl.has(k)).sort();
  assert.ok(miss.length === 0 && dead.length === 0, `表に無い: ${pyList(miss)} ／ 実装に無い: ${pyList(dead)}`);
});
test("**横断する枝は、全フックが宣言している**（代表1本だけだと、他の本で記録が化ける）", () => {
  const ng = Object.entries(SRCS).filter(([, src]) => { const d = declOf(src); return d !== null && !Object.keys(CR).every((r) => d.has(r)); }).map(([f]) => f).sort();
  assert.deepEqual(ng, [], `足りない: ${pyList(ng)}`);
});
test("**`decision` は6語だけ**（deny/pass/skip/note/idle/crash）", () => {
  const words = new Set(["deny", "pass", "skip", "note", "idle", "crash"]);
  const bad = [...new Set([...Object.values(PT), ...Object.values(CR)].map((v) => v.decision))].filter((w) => !words.has(w)).sort();
  assert.deepEqual(bad, []);
});
test("**表が `deny` と書く地点は、実装が実際に止める**（逆も）", () => {
  const say = new Set(Object.entries(PT).filter(([, v]) => v.decision === "deny").map(([k]) => k));
  const onlyTable = [...say].filter((k) => !STOP_PAIRS.has(k)).sort(), onlyCode = [...STOP_PAIRS].filter((k) => !say.has(k)).sort();
  assert.ok(say.size > 0 && onlyTable.length === 0 && onlyCode.length === 0, `表だけ: ${pyList(onlyTable)} ／ 実装だけ: ${pyList(onlyCode)}`);
});
test("**旧名は一意**（過去の台帳を畳むときの鍵）", () => {
  const seen = new Map<string, number>();
  for (const v of [...Object.values(PT), ...Object.values(CR)]) seen.set(v["旧名"], (seen.get(v["旧名"]) ?? 0) + 1);
  assert.deepEqual([...seen].filter(([, n]) => n > 1).map(([k]) => k).sort(), []);
});
test("**綴りは英小文字・数字・下線だけ**（台帳の欄に日本語を入れない）", () => {
  const ja = [...new Set([...Object.keys(PT).map((k) => k.split("/").slice(1).join("/")), ...Object.keys(CR)])].filter((x) => !/^[a-z0-9_]+$/.test(x)).sort();
  assert.deepEqual(ja, []);
});

// ---- the ledger's readers (evals/ledger_read.mts, evals/ledger_names.mts; moved from the contract test, P4 stage 3-4, 2026-11-12) ----
// ---- 台帳の読み手（evals/ledger_read.mts・evals/ledger_names.mts。契約試験から移した、P4 段3-4、2026-11-12）----
//   ① **No default ledger is dropped** with MAYNAE_STATE_DIR set (dropping them makes only the machines with the variable count less).
//     The test makes its own ledgers (2026-09-25, failed on CI: the runner has no ~/.local/state/…/guard.jsonl, and "at least one ledger"
//     was a condition on the machine): the two defaults are replaced by temp ledgers, and the claim is "the variable adds one, the defaults
//     all stay". MAYNAE_STATE_DIR is put back afterwards.
//   ① 環境変数を立てても既定の台帳を落とさない（落とすと、環境変数を立てた機械だけ数が減る）。検査が台帳を自分で作る（2026-09-25、CI で落ちて直した:
//     runner には ~/.local/state/…/guard.jsonl が無く、「台帳が 1 本以上在る」は機械の状態を条件にしていた）。既定の 2 つを temp の台帳に差し替え、
//     「環境変数の分だけ増え、既定は 1 本も落ちない」を見る。MAYNAE_STATE_DIR は後で戻す
test("**`MAYNAE_STATE_DIR` を立てても、既定の台帳を 1 本も落とさない**", () => {
  const sd = tmp("dc-sd-");
  const paths = ["d1", "d2", "sd"].map((n) => join(sd, n, "guard.jsonl"));
  for (const p of paths) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, '{"decision": "pass", "hook": "t", "rule": "t"}\n'); }
  const env0 = process.env.MAYNAE_STATE_DIR;
  let withSd: string[] = [], without: string[] = [];
  try {
    process.env.MAYNAE_STATE_DIR = dirname(paths[2]);
    withSd = LR.ledgers([], paths.slice(0, 2));
    delete process.env.MAYNAE_STATE_DIR;
    without = LR.ledgers([], paths.slice(0, 2));
  } finally {
    if (env0 === undefined) delete process.env.MAYNAE_STATE_DIR; else process.env.MAYNAE_STATE_DIR = env0;
  }
  const exp = paths.slice(0, 2).map((p) => realpathSync(p));
  assert.deepEqual({ withSd, without }, { withSd: [realpathSync(paths[2]), ...exp], without: exp },
    "★ 既定の台帳を落とすと、環境変数を立てた機械だけ数が減る —— 実測では deny_series が 586,492 行 → 1 行になり、どちらも rc=0 だった");
});

//   ② **No double count**: one refusal is two rows (the gate's and the entry's block row); counting both doubled the number (3,574, 3.5 times).
//   ② 二重を畳む。1 回の拒否は台帳で 2 行（ガードの行 ＋ dispatch の block の行）。数えると 2 倍になる（最初の申告 3,574（3.5 倍）がこの二重）
test("**`block` の集約行を、止めた回数に数えない**（1 回の拒否は台帳で 2 行）", () => {
  const guard = { decision: "deny", hook: "bell-guard", rule: "no_letter" };
  const block = { decision: "deny", rule: "block", by: ["bell-guard.py"] };
  const pass = { decision: "pass", hook: "bell-guard", rule: "ok" };
  assert.ok(LR.isStopped(guard) && !LR.isStopped(block) && !LR.isStopped(pass) && LR.isAggregate(block),
    `ガードの行=${LR.isStopped(guard)} / block の行=${LR.isStopped(block)}（false のはず） / 通した行=${LR.isStopped(pass)}。数えると、止めた回数がちょうど 2 倍になる`);
});

//   ②' **The old form counts too** (codereview, 2026-09-25): passing only decision == "deny" drops 1,032 old rows (41%). The old aggregate
//     row is dispatch_block and does not start with deny, so it is not counted; that one point is bound here. A third term
//     (not isAggregate(old)) is not put: over both targets it was always true, and the first term catches the same break.
//   ②' 旧い形も数える（指摘は codereview）。deny ちょうどだけだと旧い形 1,032 行（41%）が落ちる。旧い形の集約行は dispatch_block で deny で始まらない
//     ので数えない。その一点をここで縛る。第 3 項（集約行か(旧い形) でない）は置かない（的 2 本の総当たりで常に真で、同じ壊れを第 1 項が拾う）
test("**旧い形（`decision` に名前ごと入る）も、止めた回数に数える**", () => {
  const old = { decision: "deny_truncated_claim", hook: "hearsay-guard" };
  const oldAgg = { decision: "dispatch_block", by: ["hearsay-guard.py"] };
  assert.ok(LR.isStopped(old) && !LR.isStopped(oldAgg),
    `旧い形のガードの行=${LR.isStopped(old)} / 旧い形の集約行（dispatch_block）=${LR.isStopped(oldAgg)}（false のはず）。落とすと 41%（1,032 行）静かに減る`);
});

//   ③ **The reading side knows every name the writing side declared** (the body of S1: one check binds the four readers' ways of naming).
//   ④ **The stop points are resolved from the table, not the spelling** (another function: stopPoints() reads record(d, "deny", "<rule>"
//     from the gates and turns it into the old name with the table; built as "deny_" + rule, a renamed point becomes another name. Measured
//     2026-09-25: 47 kinds through the table, 46 by spelling, 23 names differ, 11 not in the table at all).
//   ③ 読む側が、書く側の名前を全部認識する（S1 の本体。これ 1 本で 4 本ぶんの名前の取り方を縛る）。
//   ④ 止める地点も、綴りでなく表から解く（別の関数: stopPoints() は門の原文から record(d, "deny", "<rule>" を拾い表で旧名に直す。"deny_" + rule で組むと
//     改名した地点が別名になる。2026-09-25 の実測: 表に繋ぐと 47 種、綴りで組むと 46 種、食い違う名前 23 件、うち 11 件は表の旧名に 1 つも無い）
const [LPT] = table();
const LOLD = new Set(Object.values(LPT).map((e) => e["旧名"]).filter(Boolean));
test("**止める地点が、綴りでなく表から解かれる**（返す名が全部、表の旧名に在る）", () => {
  const sp = LR.stopPoints();
  const ghost = sp.filter((n) => !LOLD.has(n));
  assert.ok(sp.length > 0 && ghost.length === 0,
    `表に無い名前 ${ghost.length} 件: ${pyList(ghost.slice(0, 4))}（地点 ${sp.length}）。★ 表を引かずに "deny_" + rule で組むと、改名した地点が別名になる —— 実測で 11 件が表に 1 つも無い名前になった`);
});
test("**読む側が、書く側の宣言した名前を全部認識する**（`ledger_names` の表の全数）", () => {
  const miss = Object.entries(LPT).filter(([k, e]) => {
    const [h, ...r] = k.split("/");
    return !LR.oldName({ decision: e.decision || "deny", hook: h, rule: r.join("/") });
  }).map(([k]) => k);
  assert.ok(Object.keys(LPT).length > 0 && miss.length === 0,
    `認識できない: ${pyList(miss.slice(0, 5))}（計 ${miss.length} 件）。★ 認識できない名前は、集計から静かに落ちる —— guard_inventory は「コードに在る 1 種 / 台帳に 33 種」と出していた`);
});

//   ⑤ **align() brings old and new rows to one name**, and ⑥ **a row that disagrees with the table keeps its own side** (the reader does
//     not squash the material the row carries). The analysers (tally5 and others) moved to maynae-evals on 2026-11-09; the table stays.
//   ⑤ align() が新旧を 1 つに揃える、⑥ 表と食い違う行は行の側を返す（判定が判定の材料を潰さない）。分析器は 2026-11-09 に maynae-evals へ移した。表は残る
test("**新旧どちらの行も、同じ名前に揃う**", () => {
  const nw = align({ hook: "rc-guard", rule: "after_pipe", decision: "deny" }) as Row;
  const od = align({ hook: "rc-guard", decision: "deny_rc_after_pipe" }) as Row;
  assert.ok(nw.decision === od.decision && od.decision === "deny_rc_after_pipe", `新 ${String(nw.decision)} ／ 旧 ${String(od.decision)}`);
});
test("**表と食い違う行は、行の側を返す**（判定が判定の材料を潰さない）", () => {
  const x = align({ hook: "rc-guard", rule: "after_pipe", decision: "pass" }) as Row;
  assert.equal(x.decision, "pass", "結果の語を倒す変異が見えなくなる");
});

//   ⑦ **The reader keeps the row's outcome word** (2026-08-31): reading only (hook, rule) gave the same name to a row with another word, and
//     a mutation flipping deny to pass went unseen by the 56 checks through this reader (the mutation test's 条8: the only one of 60 not red).
//   ⑦ 読み手は、行の結果の語を捨てない（2026-08-31）。(hook, rule) だけで引くと別の語の行にも同じ名前が付き、deny を pass に倒す変異が、この読み手を通る
//     56 箇所の検査すべてから見えなかった（変異試験の条8 が実測。60 件中この 1 件だけが赤くならず）
test("**表と食い違う行に、旧名を与えない**（結果の語を倒す変異が見える）", () => {
  const k = Object.keys(LPT).sort()[0];
  const [h, r] = k.split("/");
  const ok = LPT[k].decision;
  const ng = ["deny", "pass", "skip"].find((w) => w !== ok)!;
  const got = lnOldName({ hook: h, rule: r, decision: ng });
  assert.ok(lnOldName({ hook: h, rule: r, decision: ok }) === LPT[k]["旧名"] && got === ng, `${k}: 表は ${ok}。${ng} を渡すと ${String(got)}`);
});
