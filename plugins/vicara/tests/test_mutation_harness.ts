// The checks of the mutation harness and its ledger, moved from the contract test (P4: the contract test into TypeScript, 2026-11-11):
// "the instrument has a contract test" (tests/test_harness.ts; test_harness.py until P4 bundle 9, 2026-11-16), the holes the mutations chosen by another agent opened (peer-guard's cost
// threshold and freshness boundary, the commands hooks.json declares, the spellings of the verdict line, the empty task, the short tag, the
// frontmatter name), "every mutation names who chose it", the harness's run mark, "the ledger of mutations is not rotten" (find exists in the
// committed code, sets apply in full, the workflow's wiring), the spellings of the TS core (exact, died, baseline, progress), -j n, the
// record's exits, --no-anchors on real runs, and the promise list (.ratchet-ledger/promises.json).
// Names are the contract test's names; a check that ran in a loop is one test per value, with the same name the f-string made. The
// contract test runs this file and counts it as "TS の試験 test_mutation_harness.ts: …".
// Left in the contract test until P4 段3-2: the checks that call Python parts as functions (tests/contract_tools.py narrow / contract_slice / the map's
// lists, tests/mutation_record.py); they move when those parts become TypeScript (ci_local's passed_notes moved with E). Python is
// not run from here. Since 段3-2 (2026-11-12) the harness is tests/contract_tools.mts and OUTSIDE is imported from it.
// 変異の器と台帳の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）: 「測定器にも契約試験がある」（tests/test_harness.ts。P4 束 9、2026-11-16 までは test_harness.py）・
// 別の体が選んだ変異で開いた穴（peer-guard の費用の閾値と鮮度の境界・hooks.json が宣言したコマンド・判定の行の表記・空の課題文・短い札・frontmatter の
// name）・「すべての変異が、選んだ者を名乗っている」・変異器の印・「変異の台帳が腐っていないこと」（find がコミット済みの実装に在る・組でまとめて当てる・
// workflow の配線）・TS の芯の綴り（exact・died・土台・進捗）・-j n・走行の記録の出口・本番の命令の --no-anchors・約束の一覧（.ratchet-ledger/promises.json）。
// 名前は契約試験の名前のまま。ループの中の検査は値ごとに 1 本の試験にし、名前は f 文字列が作った字と同じにした。契約試験はこの file を走らせ、
// 「TS の試験 test_mutation_harness.ts: …」として数える。
// 段3-2 まで契約試験に残したもの: Python の部品を関数として呼ぶ検査（tests/contract_tools.py の narrow・contract_slice・地図の一覧、tests/mutation_record.py。
// ci_local の passed_notes は E と一緒に test_ci_local.ts へ移した）。部品を TypeScript にするときに移す。ここからは Python を走らせない。
// 段3-2（2026-11-12）から器は tests/contract_tools.mts で、OUTSIDE はそこから import する。
//   Nothing is written into this repository or under the real HOME: every run gets its own state folder, ledger and HOME; the harness
//   (run-mutation.ts) is only started against a small repo made here, and the real repo is only read (git show, merge-base)
//   このリポジトリにも本物の HOME の下にも書かない。走らせるたびに状態の置き場・台帳・HOME を作る。器（run-mutation.ts）はここで作る小さな
//   repo に向けてだけ起こし、本物の repo は読むだけ（git show・merge-base）
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { OUTSIDE as CT_OUTSIDE } from "./contract_tools.mts";
import { RUNNER, toolsDir } from "../scripts/req_tools.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = join(HERE, "..");
const HOOKS = join(PLUGIN, "hooks");
const GUARD = join(HOOKS, "..", "vendor", "maynae", "hooks", "peer-guard.mts");
const ROOT = resolve(PLUGIN, "..", "..");
const MUT = join(HERE, "mutations.json");
//   The tool of req-tools, at the version mutation.yml names. Taken before the state folders move, so a kept copy is used /
//   req-tools の道具（版は mutation.yml が名指す）。置き場を移す前に取るので、置いてある写しを使う
const MUTR = join(toolsDir(ROOT), RUNNER);

//   This process's own folders: every child inherits them unless its env names others /
//   この process の置き場も一時の folder に。子は env で別を名指さない限りこれを受け継ぐ
const wk = mkdtempSync(join(tmpdir(), "mh-wk-"));
const made: string[] = [wk];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE", "MAYNAE_MUT_RECORD", "MAYNAE_IDLE_STATE"]) delete process.env[k];
process.env.HOME = join(wk, "home");
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_BLIND_DIR = join(wk, "blind");
process.env.MAYNAE_HANDOFF_DIR = join(wk, "no-handoff");   // peer-guard の条13 が本物の便を読まない
process.env.MAYNAE_LANG = "ja";
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
mkdirSync(process.env.HOME, { recursive: true });

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const read = (p: string): string => readFileSync(p, "utf-8");
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? read(log).split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];
const once = <T>(f: () => T): (() => T) => { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; };

//   The ledger's table, read the way evals/ledger_names.py reads it (as test_wiring.ts does) / 台帳の表（test_wiring.ts と同じ読み方）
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
/** A crash row (what the contract test read as hook_crashed) / 落ちた行（契約試験が hook_crashed と読んだ行） */
const crashRows = (rows: Row[]): Row[] => rows.filter((r) => r.rule === "hook_crashed" || oldName(r) === "hook_crashed");

/** The env of one run (the contract test's _envh2, fresh each time) / 1 回分の env（契約試験の _envh2。毎回新しく） */
function isolated(st: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  mkdirSync(join(st, "home"), { recursive: true });
  return { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    MAYNAE_BLIND_DIR: join(st, "blind"), MAYNAE_GUARD_LOG: join(st, "g.jsonl"), CLAUDE_PLUGIN_ROOT: PLUGIN, HOME: join(st, "home"), ...extra };
}
type Run = { stdout: string; stderr: string; status: number | null };
/** Start a gate as Claude Code does: the payload on stdin (the contract test's _hook) / 門を Claude Code と同じく起こす（契約試験の _hook） */
function hook(script: string, payload: unknown, env: NodeJS.ProcessEnv): Run {
  const r = spawnSync("node", [script], { input: JSON.stringify(payload), encoding: "utf-8", env, timeout: 90_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
/** Assert that a gate run did not crash: exit 0 and no crash row (a crashed peer-guard denies too, so "deny" alone says nothing) /
 *  門が落ちていない: 終了値 0・落ちた行が無い（peer-guard は落ちても deny を出すので、deny だけでは何も言えない） */
function notCrashed(r: Run, log: string, what: string): void {
  assert.equal(r.status, 0, `${what}: rc=${r.status} ${r.stderr.slice(-300)}`);
  assert.deepEqual(crashRows(rowsOf(log)), [], `${what}: 落ちた行が台帳にある`);
}

// ---- 測定器の契約 ---------------------------------------------------------
//   **Most of today's defects were the instrument's**: the instrument has its own contract (tests/test_harness.ts; it was test_harness.py,
//   run with python3, until P4 bundle 9, 2026-11-16). It runs under node without NODE_TEST_CONTEXT (a nested test would report to this
//   one and exit 0 on a failure) /
//   **今日の欠陥の半分以上が測定器の欠陥だった。** 測定器の側にも契約を置く（tests/test_harness.ts。P4 束 9、2026-11-16 までは python3 で走らせる
//   test_harness.py）。node で走らせ、NODE_TEST_CONTEXT は渡さない（入れ子の試験が親へ報告し、落ちても 0 で出るため）
const HARNESS_TS = join(HERE, "test_harness.ts");
test("**測定器にも契約試験がある**（tests/test_harness.ts）", () => {
  assert.ok(existsSync(HARNESS_TS), "Instrumentation — 測定器の変化が、対象の変化として報告される");
});
test("**測定器の契約が通っている**", () => {
  const st = tmp("mh-th-");
  const e = isolated(st);
  delete e.NODE_TEST_CONTEXT;
  const r = spawnSync("node", [HARNESS_TS], { encoding: "utf-8", env: e, timeout: 300_000 });
  assert.equal(r.status, 0, (r.stdout ?? "").slice(-400));
});

// ---- 別の体が選んだ変異で開いた穴を塞ぐ ------------------------------------
//   2026-08-18: another agent's 17 mutations left 16 green. The reason: **the inputs made no distinction** /
//   別の体に選ばせたら **17通り当てて、16通りが緑のまま**通った。理由は **入力が区別を作っていない**
//   Strengthened here (P4): every peer-guard call must exit 0 and leave no crash row — a crashed peer-guard denies, so "deny" alone
//   was green on a crash / ここで強めた（P4）: peer-guard の呼び出しはどれも終了値 0 で落ちた行を残さない（落ちた peer-guard も deny を出すので、
//   deny だけでは落ちても緑だった）

// A. **閾値そのものを試験する**（費用 100）。宣言値が 20〜30 と 200 に分かれていたので、閾値を動かしても緑だった
const probeRoot = once(() => {
  const d = tmp("mh-thr-");
  const pr = join(d, "pr");
  cpSync(PLUGIN, pr, { recursive: true });
  for (const [nm, cost] of [["_c99", 99], ["_c100", 100], ["_c101", 101]] as const)
    writeFileSync(join(pr, "agents", `${nm}.md`), `---\nname: ${nm}\ndescription: 閾値の試験用\n` +
      `cost_kt: ${cost}\ntools: Read\n---\n~/.claude/projects/ 配下は読まないでください。\n`, "utf-8");
  return pr;
});
for (const [nm, want, why] of [["_c99", false, "**99kt は通る**（閾値 100 の直下）"],
                               ["_c100", true, "**100kt は課される**（閾値ちょうど）"],
                               ["_c101", true, "101kt は課される"]] as const) {
  test(`条2: 費用の**閾値そのもの**を試験する — ${why}`, () => {
    const st = tmp("mh-thr-st-");
    const env = isolated(st, { CLAUDE_PLUGIN_ROOT: probeRoot() });
    const r = hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent",
      tool_input: { subagent_type: `vicara:${nm}`, prompt: "<<<TASK 閾値の試験 TASK>>>" } }, env);
    notCrashed(r, env.MAYNAE_GUARD_LOG!, nm);
    assert.equal(r.stdout.includes("deny"), want,
      `弾いた=${r.stdout.includes("deny")} / 期待=${want}。**閾値を動かしても緑だった**（別の体が選んだ変異9）`);
  });
}

// 鮮度の境界。**1970年ではなく、TTL のすぐ内・すぐ外**で見る
for (const [age, want, why] of [[6 * 3600 - 60, false, "**期限のすぐ内は通る**"], [6 * 3600 + 60, true, "**期限のすぐ外は弾く**"]] as const) {
  test(`条6: 鮮度の**境界**を試験する — ${why}`, () => {
    const st = tmp("mh-fresh-");
    const env = isolated(st);
    const g = env.MAYNAE_GATE_DIR!;
    const T = "<<<TASK 鮮度の境界 TASK>>>";
    const verdict = { hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: "vicara:gatekeeper", prompt: T },
      tool_response: { content: [{ type: "text", text: "VERDICT: LAUNCH axis=causal" }] } };
    notCrashed(hook(GUARD, verdict, env), env.MAYNAE_GUARD_LOG!, "門番の判定 1");
    notCrashed(hook(GUARD, verdict, env), env.MAYNAE_GUARD_LOG!, "門番の判定 2");
    const files = existsSync(g) ? readdirSync(g) : [];
    assert.ok(files.length >= 1, "門番の判定が記録されていない（鮮度を動かす相手が無い）");
    const gp = join(g, files[0]);
    const v = JSON.parse(read(gp)) as { verdicts: { ts: number }[] };
    for (const x of v.verdicts) x.ts = Math.floor(Date.now() / 1000) - age;
    writeFileSync(gp, JSON.stringify(v), "utf-8");
    const r = hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: { subagent_type: "vicara:peer", prompt: T } }, env);
    notCrashed(r, env.MAYNAE_GUARD_LOG!, "査読者の起動");
    assert.equal(r.stdout.includes("deny"), want,
      `弾いた=${r.stdout.includes("deny")} / 期待=${want}。**1970年で試していたので、TTL を90日にしても緑だった**（変異10・11）`);
  });
}

// E. **宣言どおりの入り口で実行する**。宣言した入り口を通さない試験は、宣言の誤りを見逃す
test("**hooks.json が宣言したとおりのコマンドで、実際に起動できる**", () => {
  const hj = JSON.parse(read(join(HOOKS, "hooks.json"))) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
  const cmds = hj.hooks.PreToolUse.flatMap((e) => e.hooks.map((c) => c.command));
  assert.ok(cmds.length >= 1, "PreToolUse の宣言が無い");
  let ok = 0;
  const bad: string[] = [];
  for (const cmd of cmds) {
    const real = cmd.split("${CLAUDE_PLUGIN_ROOT}").join(PLUGIN);
    const r = spawnSync(real, { shell: true, env: isolated(tmp("mh-decl-")), encoding: "utf-8", input: "{}", timeout: 90_000 });
    if (r.status === 0 && !(r.stderr ?? "").trim()) ok++; else bad.push(`${cmd}: rc=${r.status} ${(r.stderr ?? "").slice(-200)}`);
  }
  assert.equal(ok, cmds.length, `${ok}/${cmds.length} しか起動しない。**宣言した入り口を通さない試験は、宣言の誤りを見逃す** ${bad.join(" ／ ")}`);
});

// C. **正規表現の1語だけが効く入力を置く**（VERDICT の大小文字・全角コロン）
for (const [text, wantRec, why] of [["verdict: launch axis=causal", true, "**小文字の判定行も読む**（re.I）"],
                                    ["VERDICT：LAUNCH axis=causal", true, "**全角コロンも読む**"],
                                    ["VERDICT: LAUNCH axis=causal", true, "半角・大文字（対照）"]] as const) {
  test(`条2: ${why}`, () => {
    const st = tmp("mh-vline-");
    const env = isolated(st);
    const r = hook(GUARD, { hook_event_name: "PostToolUse", tool_name: "Agent",
      tool_input: { subagent_type: "vicara:gatekeeper", prompt: "<<<TASK 判定行の表記 TASK>>>" },
      tool_response: { content: [{ type: "text", text }] } }, env);
    notCrashed(r, env.MAYNAE_GUARD_LOG!, "門番の判定");
    const rec = existsSync(env.MAYNAE_GATE_DIR!) && readdirSync(env.MAYNAE_GATE_DIR!).length > 0;
    assert.equal(rec, wantRec, `記録された=${rec} / 期待=${wantRec}。**この表記の入力が無かったので、re.I や全角を落としても緑だった**（変異5）`);
  });
}

// **空の課題文**。印だけ書いて照合を通せてはいけない。**どの条が弾いたかを見る**（deny_no_verdict でも緑になった）
test("条2: **空の課題文は「印が無い」として弾く**（照合できないため）", () => {
  const st = tmp("mh-empty-");
  const env = isolated(st);
  const r = hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent",
    tool_input: { subagent_type: "vicara:peer", prompt: "<<<TASK   TASK>>>" } }, env);
  const rows = rowsOf(env.MAYNAE_GUARD_LOG!);
  assert.ok(rows.length > 0 && oldName(rows[rows.length - 1]) === "deny_no_marker",
    `実際の理由: ${rows.length ? String(oldName(rows[rows.length - 1])) : null}。**中身の空検査を落とすと、ハッシュが作られて別の条が弾く**（変異7） rc=${r.status}`);
});

// **札の長さ**。短すぎるものを正しい札として扱わない。**読まない**ので通す
test("条7: **短すぎる札は、札として読まない**（6桁未満）", () => {
  const st = tmp("mh-tag-");
  const env = isolated(st);
  const r = hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent",
    tool_input: { subagent_type: "vicara:gatekeeper", prompt: "<<<TASK 札の長さ TASK>>> <<<FOUND hash=abc 材料 FOUND>>>" } }, env);
  notCrashed(r, env.MAYNAE_GUARD_LOG!, "門番の起動");
  assert.ok(!r.stdout.includes("deny"), "長さ下限を落としても緑だった（変異8）。**読まない**ので通す。読んで弾くと、偶然の文字列で止まる");
});

// **name: がファイル名と違う体**。frontmatter を読めないと素通りする
test("**frontmatter の `name:` を読んで守備範囲に入れている**（ファイル名と違っても拾う）", () => {
  const d = tmp("mh-name-");
  const pr = join(d, "pr");
  cpSync(PLUGIN, pr, { recursive: true });
  writeFileSync(join(pr, "agents", "zzz-file.md"), "---\nname: other-name\ndescription: 名前とファイル名が違う体\n" +
    "cost_kt: 500\ntools: Read\n---\n~/.claude/projects/ 配下は読まないでください。\n", "utf-8");
  const env = isolated(join(d, "st"), { CLAUDE_PLUGIN_ROOT: pr });
  const r = hook(GUARD, { hook_event_name: "PreToolUse", tool_name: "Agent",
    tool_input: { subagent_type: "other-name", prompt: "<<<TASK 名前の読み取り TASK>>>" } }, env);
  notCrashed(r, env.MAYNAE_GUARD_LOG!, "名前とファイル名が違う体");
  assert.ok(r.stdout.includes("deny"), "re.M を落としてもファイル名と一致していたので緑だった（変異1）");
});

// ---- **変異を選んだ者を残す**（P23。族 I-17 自分で選ぶと壊せない）------------
//   Only "the chooser differs from the maker" can be judged; the floor "at least one" is weak on purpose /
//   判定できるのは「選んだ者が、作った者と別か」だけ。下限「1件も無い」だけが、根拠を持って言える線
const muts = (): Row[] => (existsSync(MUT) ? JSON.parse(read(MUT)) as Row[] : []);
{
  const ms = muts();
  test(`**すべての変異が、選んだ者を名乗っている**（${ms.length}件）`, () => {
    const noby = ms.filter((m) => !m.by).map((m) => `${m.file ?? "?"}:${String(m.find || "").slice(0, 30)}`);
    assert.ok(ms.length > 0 && noby.length === 0, `欄が無い: ${noby.slice(0, 5)}。**誰が選んだかは、後から機械では引けない**`);
  });
  const ext = ms.filter((m) => m.by && m.by !== "skill");
  test(`**作った者以外が選んだ変異が、1件以上ある**（いま ${ext.length}/${ms.length} = ${Math.floor(100 * ext.length / Math.max(1, ms.length))}%）`, () => {
    assert.ok(ext.length >= 1, "自分で選ぶと、自分が壊せると思ったものしか壊さない。**実測: 外部が選んだら 17通り中16通りが緑のまま通った**");
  });
}

// ---- **変異器の印**（run-guard の節から残した。門でなく変異器 run-mutation.ts を読む）----
const TSB = once(() => read(MUTR));
test("**変異器が、道ごとの名前で印を置く**", () => {
  assert.ok(TSB().includes('const treeKey = createHash("sha256").update(realpathSync(repo)).digest("hex").slice(0, 12);')
    && TSB().includes("const mark = join(state, `mutation-run-generic-${treeKey}.txt`);"), "1つに固定すると、2本目が1本目を消す");
});
test("**変異器が、走行中に印を置いて、終わりに消す**", () => {
  const s = TSB();
  assert.ok(s.includes("writeFileSync(mark, ") && s.includes("const unmark = () => { for (const f of [groupsFile, mark]) { try { rmSync(f, { force: true }); }") &&
    s.includes('process.on("exit", () => { abortCurrent(); unmark(); });'), "終わりに消さないと、落ちたときに印が残って作業が止まる");
});

// ---- **変異の台帳が腐っていないこと**（2026-08-21）--------------------------
test("**変異の台帳と、それを当てる器がある**（mutations.json / packages/core/bin/run-mutation.ts）", () => {
  assert.ok(existsSync(MUT) && existsSync(MUTR));
});
test(`**変異が10件以上ある**（いま ${muts().length}件）`, () => {
  assert.ok(muts().length >= 10, "少ないと、赤くなることを確かめた検査がごく一部になる");
});

//   The paths outside the plugin come from the harness (tests/contract_tools.mts OUTSIDE, imported since P4 段3-2); borrowed, but its
//   absence is a named check / plugin の外の道は器（tests/contract_tools.mts の OUTSIDE。段3-2 から import）から引く。借りるが、無いことは名前のついた検査にする
const OUTSIDE = once((): string[] | null => (Array.isArray(CT_OUTSIDE) && CT_OUTSIDE.length ? [...CT_OUTSIDE] : null));
test("**変異の器が `OUTSIDE` を持つ**（借りる側が、無いときに例外で落ちない）", () => {
  assert.ok(OUTSIDE() !== null, "`contract_tools.OUTSIDE` が引けない。**これが引けないと、道の判定が全部 plugin 側に倒れる**");
});
//   The committed code, not the worktree (a running mutation replaces find in the worktree); read once per file /
//   作業ツリーでなくコミットされた実装に対して見る（変異器が走っている最中は find が置き換わっている）。file ごとに 1 度だけ読む
const committedCache = new Map<string, string | null>();
function committed(rel: string): string | null {
  if (committedCache.has(rel)) return committedCache.get(rel)!;
  const out = (OUTSIDE() ?? []).includes(rel.split("/", 1)[0]);
  const gitPath = out ? rel : `plugins/vicara/${rel}`;
  const root = out ? ROOT : dirname(PLUGIN);
  const r = spawnSync("git", ["show", `HEAD:${gitPath}`], { cwd: root, encoding: "utf-8", maxBuffer: 1 << 28 });
  let v: string | null;
  if (r.status === 0) v = r.stdout;
  else { const f = out ? join(root, rel) : join(PLUGIN, rel); v = existsSync(f) ? read(f) : null; }
  committedCache.set(rel, v);
  return v;
}
//   **Targets of another tree are not counted** (ratchet.json's corpus; the contract test's _mut_live) /
//   **担当外の的は数えない**（ratchet.json の corpus。契約試験の _mut_live）
const CORPUS = once(() => { try { return (JSON.parse(read(join(ROOT, "ratchet.json"))).corpus ?? {}) as Row; } catch { return {} as Row; } });
const mutLive = (m: Row): boolean => !m.corpus || String(m.corpus) in CORPUS();
test("**変異の `find` が、すべて実装に実在する**（台帳が腐っていない）", () => {
  const rot: string[] = [];
  for (const m of muts()) {
    if (!mutLive(m)) continue;
    const src = committed(String(m.file));
    if (src === null || !src.includes(String(m.find))) rot.push(`${m.file}: ${String(m.find).slice(0, 40)}`);
  }
  assert.deepEqual(rot, [], `当たらない変異: ${rot}。**当てたつもりで緑を見る**`);
});
// **組でまとめて当てても、全件届くこと**（practice.py と同じ規則: 3 等分、余りは前から。担当外は飛ばすが番号は詰めない）
function sets(n: number): [number, number][] {
  const out: [number, number][] = [];
  let o = 0;
  for (let i = 1; i <= 3; i++) { const k = Math.floor(n / 3) + (i <= n % 3 ? 1 : 0); out.push([o, o + k]); o += k; }
  return out;
}
test(`**組でまとめて当てても全件届く**（${muts().length}件を3組で検査）`, () => {
  const ms = muts();
  const clash: string[] = [];
  sets(ms.length).forEach(([a, b], gi) => {
    const msrc = new Map<string, string>();
    for (let k = a; k < b; k++) {
      const m = ms[k];
      const f = String(m.file);
      if (!msrc.has(f)) msrc.set(f, committed(f) ?? "");
      if (!mutLive(m)) continue;
      const s = msrc.get(f)!;
      if (s.split(String(m.find)).length - 1 !== 1) clash.push(`組${gi + 1} [${k}] ${f}: ${String(m.find).slice(0, 40)}`);
      else msrc.set(f, s.replace(String(m.find), () => String(m.replace)));
    }
  });
  assert.deepEqual(clash, [], "1件でも食い合うと、その組は走らせられない");
});

// **CI が変異試験の範囲を渡していること**（配線が外れると、全件で8分かかるか、黙って0件になる）
const WF = join(ROOT, ".github", "workflows", "check-skills.yml");
const wt = once(() => (existsSync(WF) ? read(WF) : ""));
test("ワークフローがある", () => { assert.ok(wt(), WF); });
test("**CI が変異の範囲（`MAYNAE_MUT_SINCE`）を渡している**", () => {
  //   The env line itself, not the word: the comments and the checks below it hold the same word /
  //   字でなく渡している行を見る（同じ字が註と確かめの行にも在る）
  assert.ok(wt().includes("          MAYNAE_MUT_SINCE: >-\n            ${{ github.event_name == 'pull_request'\n"), "外れると、全件で8分かかるか、黙って0件になる");
});
//   Skip the heavy steps on a push to main only when a PR passed the same tree green (2026-09-29, B) /
//   本線への push で、同じ中身を PR が緑で通していたら重い段を飛ばす（2026-09-29、B）
test("**GitHub の CI: 本線への push は、同じ中身を PR が緑で通したときだけ重い段を飛ばす**（読むだけ・当てにする走行の出どころを確かめる・見つからなければ全部走らせる・印は PR で全部通ったときだけ）", () => {
  const w = wt();
  const pm = /^permissions:\n((?:  .*\n)+)/m.exec(w);
  const perm = pm ? pm[1] : "";
  const heavy = ["配布可能性の検査", "呼び出しの引数", "規約と検査器の対応", "宣言した実行系すべてで通るか", "残してある試験", "生成物が混ざっていないか"];
  const noif = heavy.filter((n) => !w.includes(`      - name: ${n}\n        if: steps.seen.outputs.skip != '1'\n`));
  assert.ok(!perm.includes("write") && perm.includes("actions: read")
    && w.includes("        id: seen\n        if: github.event_name == 'push'\n")
    && noif.length === 0
    && w.includes('else\n            echo "skip=0" >> "$GITHUB_OUTPUT"')
    && w.includes('(.path == ".github/workflows/check-skills.yml") and (.event == "pull_request") and (.conclusion == "success") and (.head_repository.full_name == "${{ github.repository }}")')
    && w.includes('[ "$ok" = "true" ] || run_id=""')
    && w.split("if: github.event_name == 'pull_request' && success()").length - 1 === 2,
  `権限=${JSON.stringify(perm.trim())} ／ 条件の無い重い段=${noif}`);
});
//   The tests run as 3 jobs at once; the check the branch protection asks for is the summary job (2026-12-12: one step took 48.8 of 49 min) /
//   試験は 3 つの仕事で同時に回し、branch の保護が求める確かめはまとめ役が名乗る（2026-12-12: 1 つの段が 49 分のうち 48.8 分だった）
test("**GitHub の CI: 試験を 3 つの仕事に分けて同時に回し、保護が求める check はまとめ役が名乗る**（どの file もちょうど 1 つの仕事が拾う・分けた仕事が落ちたらまとめ役は赤。2026-12-12）", () => {
  const w = wt();
  const parts = {
    matrix: w.includes("        part: [contract, reach, rest]\n"),
    summary: w.includes("  check:\n    needs: test\n    if: always()\n"),
    result: w.includes('[ "${{ needs.test.result }}" = success ] ||'),
    reach: w.includes('*/test_reachability.ts) [ "$part" = reach ] || continue ;;'),
    rest: w.includes('*) [ "$part" = rest ] || continue ;;'),
    contract: w.includes('if [ "$part" = contract ]; then\n            echo "── plugins/vicara/tests/run_contract.mts"'),
  };
  assert.ok(Object.values(parts).every(Boolean), `欠けた形=${JSON.stringify(Object.keys(parts).filter((k) => !parts[k as keyof typeof parts]))}`);
});
test("**PR のときだけ絞る**（全件は毎晩の mutation.yml と手動。main への push では当てない）", () => {
  assert.ok(wt().includes("pull_request") && wt().includes("github.base_ref"));
});
//   The variable was SKIP_MUTATIONS until 2026-09-09; the test had gone on reading the old word, left only in a comment /
//   変数は 2026-09-09 に SKIP_MUTATIONS から替わった。試験は、註にだけ残った旧い字を読み続けていた
test("**CI が「変異を当てるか」を渡している**（`RUN_MUTATIONS`）", () => {
  assert.ok(wt().includes("          RUN_MUTATIONS: >-\n            ${{ (github.event_name == 'pull_request'\n"), "外れると、当てる回かどうかを段が読めない");
});
//   Since 2026-12-20 (owner's decision: the public repo's Actions are free) GitHub hits the mutations on every PR (only the targets the diff
//   touches), and all of them by hand with `mutations: true`; never on a push to main. Since 2026-12-28 the daily mutation.yml hits all of
//   them in place of a weekly run here. The local CI keeps its stage while both
//   run side by side (1 to 2 weeks) /
//   2026-12-20 から（オーナーの決め: 公開の repo の Actions は無料）GitHub が PR ごとに差分に関係する的を当て、`mutations: true` の
//   手動で全件を当てる。本線への push では当てない。2026-12-28 から、ここの週 1 回の定期に替えて毎日の mutation.yml が全件を受け持つ。並べて走らせる間（1〜2 週間）は手元の CI の段も残す
test("**変異を当てる場所が在る**（GitHub の CI が PR ごとに差分の的を、`mutations: true` の手動で全件を当てる。毎日の全件は mutation.yml が受け持ち、ここに定期は無い。手元の CI の段も残す。2026-12-28）", () => {
  const w = wt();
  const rj = JSON.parse(read(join(ROOT, "ratchet.json")));
  const decl = (((rj.ci ?? rj.ci_local) ?? {}).stages ?? []) as Row[];
  const parts = {
    stage: decl.some((s) => s.kind === "mutations"),
    call: w.includes('node "$(node plugins/vicara/scripts/req_tools.mts)/mutation/bin/run-mutation.ts" --repo . --production || fail=1'),
    when: w.includes("            ${{ (github.event_name == 'pull_request'\n"
      + "                 || (github.event_name == 'workflow_dispatch'\n                     && inputs.mutations == true)) && '1' || '0' }}\n"),
    since: w.includes("            ${{ github.event_name == 'pull_request'\n                && format('origin/{0}', github.base_ref) || '' }}\n"),
    //   A schedule here would hit the same targets a second time / ここに定期が在ると、同じ的をもう一度当てる
    noSchedule: !/\n  schedule:/u.test(w) && /\n  schedule:\n    - cron: '\d+ \d+ \* \* \*'/u.test(read(join(ROOT, ".github/workflows/mutation.yml"))),
    noDefer: w.includes("          MAYNAE_MUT_DEFER: '0'\n"),
  };
  assert.ok(Object.values(parts).every(Boolean), `欠けた形=${JSON.stringify(Object.keys(parts).filter((k) => !parts[k as keyof typeof parts]))}`);
});
//   The machine checks both sides of "when to hit" (2026-09-09, rewritten 2026-12-20 for the new events): a push to main never hits; a PR
//   always hits, and is narrowed; a run that hits all is not narrowed /
//   「当てる回」を両側から機械が見る（2026-09-09。2026-12-20 に新しい回に合わせて書き直した）: 本線への push は当てない・PR は必ず当てる・
//   PR は絞る・全件の回は絞らない
test("**GitHub の CI: 変異を当てる回を両側から確かめる**（本線への push で当てたら赤・PR で当てなければ赤・PR の絞りが空なら赤・全件の回に絞りが在れば赤。2026-12-28）", () => {
  const w = wt();
  const parts = {
    push: w.includes('          if [ "$GITHUB_EVENT_NAME" = "push" ] && [ "$RUN_MUTATIONS" = "1" ]; then\n'),
    must: w.includes('          if [ "$GITHUB_EVENT_NAME" = "pull_request" ] && [ "$RUN_MUTATIONS" != "1" ]; then\n'),
    prNarrow: w.includes('          if [ "$GITHUB_EVENT_NAME" = "pull_request" ] && [ -z "$MAYNAE_MUT_SINCE" ]; then\n'),
    fullWide: w.includes('          if [ "$RUN_MUTATIONS" = "1" ] && [ "$GITHUB_EVENT_NAME" != "pull_request" ] && [ -n "$MAYNAE_MUT_SINCE" ]; then\n'),
  };
  assert.ok(Object.values(parts).every(Boolean), `欠けた形=${JSON.stringify(Object.keys(parts).filter((k) => !parts[k as keyof typeof parts]))}`);
});
//   One concurrency group per event, and only PR runs are cancelled (2026-12-20, the weekly-ci review's F1 and F5): GitHub cancels the
//   pending run of a group when a newer one comes, so the weekly run must not share main's group with pushes /
//   組は行事ごと・取り消すのは PR の回だけ（2026-12-20、週 1 回の枝の査読 F1・F5）。GitHub は組の中で待っている走行を新しい走行が来ると
//   取り消すので、週 1 回の定期は本線への push と組を分ける
test("**GitHub の CI: 同時に走らせる組は行事ごとに分け、取り消すのは PR の回だけ**（週 1 回の定期と手動の重い走行を合流で消さない。2026-12-20）", () => {
  const w = wt();
  assert.ok(w.includes("  group: check-skills-${{ github.event_name }}-${{ github.ref }}\n")
    && w.includes("  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n"), /concurrency:\n(?:.*\n){0,3}/u.exec(w)?.[0] ?? "concurrency が無い");
});
test("**飛ばした事実を印字する**（黙って減らさない）", () => {
  //   The echo in the else branch, not the word (comments hold it too) / 字でなく、当てない枝の echo を見る（註にも同じ字が在る）
  assert.match(wt(), /\n {10}else\n {12}echo "[^"\n]*\*\*飛ばした\*\*/u, "印字が無いと「当てた」と「飛ばした」が区別できない（族 I-23）");
});
test("**変異器が、その変数を読んでいる**（配線の両端が合っている。2026-10-08 から TS の入口の --production が読む）", () => {
  assert.ok(TSB().includes("process.env.MAYNAE_MUT_SINCE"));
});

// ---- **変異器の土台の検査を、外から当てる**（TS の芯の綴り）----
//   The behaviour is tested by packages/core/test/ (test_judge.ts, test_runner.ts); here the spellings that wire it /
//   振る舞いは packages/core/test/ の試験が見る。ここは配線の綴り
const core = (rel: string): string => read(join(ROOT, "packages", "core", rel));
const TSR = once(() => core("src/runner.ts"));
const TST = once(() => core("src/target.ts"));
test("**変異の器: 1 対 1 の対応を求める的（exact）は、打ち切らず短い台本も使わず、ほかも赤くなれば not_exact**", () => {
  assert.ok(TSR().includes("opt.slice && r.slice && !m.exact &&")
    && TSR().includes("opt.early && !m.exact ? m.expect_red : undefined")
    && TST().includes('if (exact && Object.entries(out.results).some(([t, r]) => r === "fail" && !expectRed.includes(t))) return "not_exact";'),
  "TS の芯（runner.ts の短い台本と早止め、target.ts の not_exact）の綴りを見る");
});
test("**変異の台帳の exact の欄は、真か偽だけ**", () => {
  const bad = muts().map((m, i) => [m, i] as const).filter(([m]) => "exact" in m && m.exact !== true && m.exact !== false).map(([, i]) => i);
  assert.deepEqual(bad, [], `真偽でない exact: ${bad.slice(0, 5)}`);
});
test("**判定が `finished()` を呼び、死んだ回を別の文言で書く**", () => {
  const died = '  if (!out.done || out.bad.length) return "died";';
  const notRed = TST().indexOf('  if (!red) return "not_red";');
  assert.ok(TST().includes(died) && notRed >= 0 && TST().indexOf(died) < notRed
    && TSR().includes("verdict(out, m.expect_red, Boolean(m.exact))"),
  "`finished()` は在るが、**判定が呼んでいない**か、**死んだ回と「主張していない」が同じ文言に戻っている**");
});
test("**土台も「緑」だけでなく「最後まで走った」ことを見る**", () => {
  assert.ok(TSR().includes("done: out.done && !out.bad.length") && TSR().includes('  if (!b.done) return { code: "baseline_incomplete",'),
    "土台が **3 件だけ緑で死んだ**回を「全部緑」と読む。**変異が効いたのか元から赤いのかを判じる足場そのものが、走っていない**");
});
test("**土台が信用できない的は当てない**（的ごと。狙いの検査が元のままで pass でない・土台が走り切らない的は unjudged と理由の鍵）", () => {
  assert.ok(TSB().includes('if (!has("--baseline")) args.push("--baseline");')
    && TSB().includes("const block = b ? baselineBlocks(b, m.expect_red) : null;"),
  "本番の既定が --baseline を付けていないか、TS の入口が的ごとの土台の止めを見ていない。**「測れない」が「測った」と同じ顔で出る**");
});
test("**進捗: 的が終わるたびに 1 行出す**（鼓動が凍らない）", () => {
  const pt = "    console.log(JSON.stringify({ index: i, file: m.file, expect_red: m.expect_red, ...r }));";
  const s = TSB();
  const w = s.indexOf("async function worker()"), p = s.indexOf(pt), a = s.indexOf("await Promise.all(");
  assert.ok(p >= 0 && w >= 0 && w < p && p < a, "的ごとの行が、働き手の中（的が終わった所）に無い。**B⑤ の宿題の出どころ（鼓動の行が 88 分凍る）に戻る**");
});

// ---- **並列: -j n は n 本を同時に当て、1 本ずつと同じ結果を出し、止めても子の組・写し・印を残さない**（2026-10-05、段6 E）----
//   The test is packages/core/test/test_parallel.ts / 試験は packages/core/test/test_parallel.ts
//   Drop NODE_TEST_CONTEXT: this file runs under node --test, and a nested node --test that inherits it reports to the parent and exits 0
//   even when its tests fail (the CI on 2026-11-11 found targets 458-460 not red this way) /
//   NODE_TEST_CONTEXT は外す。この file は node --test の下で走り、それを受け継いだ入れ子の node --test は親へ報告する形になって、
//   中の試験が落ちても 0 で出る（11-11 の手元 CI で、的 458〜460 がこの形で赤にならなかった）
test("**並列: -j n は n 本を同時に当て、1 本ずつと同じ結果を出し、止めても子の組・写し・印を残さない**", () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync("node", ["--test", join(ROOT, "packages", "core", "test", "test_parallel.ts")],
    { encoding: "utf-8", cwd: ROOT, timeout: 300_000, env });
  const failed = (r.stdout ?? "").split("\n").filter((l) => l.trimStart().startsWith("✖")).map((l) => l.trim()).slice(0, 5);
  assert.equal(r.status, 0, `rc=${r.status} ／ 落ちた試験: ${JSON.stringify(failed)}`);
});

//   Records are written by the TS entry; a run whose anchors failed (rc=3) writes none, on purpose / 記録を書くのは TS の入口。錨が外れた回は書かない
test("走行の記録: **変異の器の出口 2 つ（当て終えた・当てる的が 0）で記録を締める**（黙って欠けない。錨が外れた回は書かない）", () => {
  assert.ok(TSB().includes("writeRecord(done, anchorsState);") && TSB().includes('writeRecord([], "not_needed");'));
});

//   **Real runs never pass --no-anchors** (2026-10-05). The entry is started against a small repo made here, not the real one (the rejection
//   happens before any repo is read); strengthened (P4): the refusal must be that message, not any rc=2 /
//   **本番の命令に --no-anchors を付けない**。入口はここで作る小さな repo に向けて起こす（拒むのは repo を読む前）。強めた（P4）: rc=2 だけでなく
//   拒んだ文であること（ほかの理由の rc=2 と分ける）
test("変異の器: **本番の命令（手元 CI・GitHub の CI・空いている時の点検）に --no-anchors を付けない**（錨を飛ばすのは試験だけ）", () => {
  const srcs = Object.fromEntries(["plugins/vicara/scripts/ci_local.mts", "plugins/vicara/scripts/mutation_idle.mts", ".github/workflows/check-skills.yml"]
    .map((f) => [f, read(join(ROOT, f))]));
  const small = tmp("mh-na-");
  spawnSync("git", ["init", "-q", "-b", "main", small]);
  const r = spawnSync("node", [MUTR, "--repo", small, "--production", "--no-anchors", "--list"], { encoding: "utf-8", timeout: 120_000 });
  const noProd = Object.entries(srcs).filter(([, t]) => !t.includes("--production")).map(([f]) => f);
  const withNa = Object.entries(srcs).filter(([, t]) => t.includes("--no-anchors")).map(([f]) => f);
  assert.ok(noProd.length === 0 && withNa.length === 0 && r.status === 2 && (r.stderr ?? "").includes("--no-anchors"),
    `--production が無い原文: ${JSON.stringify(noProd)} ／ 原文に在る --no-anchors: ${JSON.stringify(withNa)} ／ ` +
    `--production と --no-anchors の組の rc=${r.status}（2 のはず） ${(r.stderr ?? "").slice(-200)}`);
});

// ---- **変異の器の約束の一覧（段1）が、検査・的・由来とそろっている**（2026-09-28。2026-10-08 から台帳 .ratchet-ledger/promises.json）----
//   "Every promise names a check that ran exactly once" reads the contract test's by_name, so it stays there /
//   「約束が挙げる検査は、実際に走った検査の名前のちょうど 1 本に当たる」は契約試験の by_name を読むので、契約試験に残す
const PM_PATH = join(ROOT, ".vicara", "ledger", "promises.json");
type Card = { module?: string; state?: string; check?: string; no_target?: string; origin?: { repo?: string; commit?: string; date?: string } };
const PM = once(() => JSON.parse(read(PM_PATH)) as Record<string, unknown>);
const pmCards = (): Record<string, Card> => Object.fromEntries(Object.entries(PM()).filter(([k]) => !k.startsWith("_"))) as Record<string, Card>;
const pmMods = (): Set<string> => new Set(Object.keys((PM()._modules ?? {}) as Row));
const pmUninv = (): Record<string, unknown> => (PM()._uninventoried ?? {}) as Record<string, unknown>;
test("**約束の一覧: 変異の器を狙う的は、台帳の約束を指している**（的の promise 欄が現役の約束を指す。指さない的は、何を守る的か分からない）", () => {
  const cards = pmCards();
  //   Every target on packages/core/src/ (2026-09-30) / packages/core/src/ の部品を狙う的も全部
  //   The name is read without the TS test's head (`TS の試験 <file>: `) and the bold marks (2026-11-11: the CI runner's checks moved to
  //   tests/test_ci_local.ts) / 名前は TS の試験の頭と強調の記号を外して見る（2026-11-11: 走らせ役の検査を test_ci_local.ts へ移した）
  const bare = (m: Row): string => String(m.expect_red).replace(/^TS の試験 [^:]+: /u, "").replace(/\*\*/gu, "");
  const harness = muts().filter((m) => String(m.file).startsWith("packages/core/src/") || bare(m).startsWith("CI: ")
    || bare(m).includes("専用の一時の置き場"));
  const active = new Set(Object.entries(cards).filter(([, v]) => v.state === "active").map(([k]) => k));
  const unlinked = [...new Set(harness.filter((m) => !active.has(String(m.promise))).map((m) => [...String(m.expect_red)].slice(0, 40).join("")))].sort();
  assert.ok(Object.keys(cards).length >= 30 && unlinked.length === 0,
    `約束 ${Object.keys(cards).length} 本 ／ 器を狙う的 ${harness.length} 本 ／ 約束を指さない的=${JSON.stringify(unlinked.slice(0, 3))}`);
});
//   A part with a note is not counted (the exclusion clause; checked on a small example too, G3-1) / 註のある部品は数えない
function pmUnnoted(mods: Iterable<string>, cards: Record<string, Card>, uninv: Record<string, unknown>): string[] {
  return [...mods].filter((m) => !Object.values(cards).some((v) => v.module === m) && !(m in uninv)).sort();
}
test("**約束の一覧: 約束 0 本の部品を探すとき、「まだ棚卸ししていない」と書いた部品は挙げない**（小さな例で除外の項を確かめる）", () => {
  const ex = pmUnnoted(["a", "b", "c"], { "PRM-1": { module: "c" } }, { a: "註" });
  assert.deepEqual(ex, ["b"], JSON.stringify(ex));
});
test("**約束の一覧: 約束が 0 本の部品は、「まだ棚卸ししていない」と書いてある**（0 本が「約束が無い」と読まれないように）", () => {
  const empty = pmUnnoted(pmMods(), pmCards(), pmUninv());
  assert.deepEqual(empty, [], `約束が 0 本で、未棚卸しとも書いていない部品=${JSON.stringify(empty)}`);
});
//   The other way: a part with promises must not keep the note (2026-10-10) / 逆向き: 約束を持った部品に註が残ると、註が嘘のまま黙る
test("**約束の一覧: 「まだ棚卸ししていない」と書いた部品は、現役の約束を 1 本も持たない**（約束を足したら註を消す）", () => {
  const stale = Object.keys(pmUninv()).filter((m) => Object.values(pmCards()).some((v) => v.module === m && v.state === "active")).sort();
  assert.deepEqual(stale, [], `現役の約束を持つのに、未棚卸しと書いたままの部品=${JSON.stringify(stale)}`);
});
//   A note names a part on the roster (a misspelt or deleted part's note is caught by neither check above) / 註の部品名は名簿に在る
function pmUnknownNotes(uninv: Record<string, unknown>, mods: Set<string>): string[] {
  return Object.keys(uninv).filter((m) => !mods.has(m)).sort();
}
test("**約束の一覧: 「まだ棚卸ししていない」と書いた部品は、部品の名簿に在る**（綴り違い・消した部品の註を残さない）", () => {
  const unk = pmUnknownNotes(pmUninv(), pmMods());
  assert.deepEqual(unk, [], `名簿に無い部品の註=${JSON.stringify(unk)}`);
});
test("**約束の一覧: 名簿に無い部品の註を探すとき、名簿に在る部品の註は挙げず、綴り違いの註は挙げる**（小さな例で確かめる）", () => {
  const ex = pmUnknownNotes({ ledger: "註", ledgr: "註" }, new Set(["ledger"]));
  assert.deepEqual(ex, ["ledgr"], `小さな例の結果=${JSON.stringify(ex)}（期待は ['ledgr']）`);
});
//   A target declared an equivalent mutation breaks nothing, so it does not count (G3-3); an empty reason is no declaration /
//   意味の同じ変異と宣言した的は何も壊さないので、約束の的に数えない。理由の空な宣言は宣言でない
function pmLinkedOf(led: Row[]): Set<string> {
  return new Set(led.filter((m) => m.promise
    && !(typeof m.equivalent === "string" && m.equivalent.trim())).map((m) => String(m.promise)));
}
test("**約束の一覧: 的を持つ約束を数えるとき、意味の同じ変異と宣言した的だけの約束は数えない**（理由の空な宣言は宣言でない。小さな例で確かめる）", () => {
  const ex = [...pmLinkedOf([{ promise: "P1" }, { promise: "P2", equivalent: "同じ" }, { promise: "P3", equivalent: "" }])].sort();
  assert.deepEqual(ex, ["P1", "P3"], `小さな例の結果=${JSON.stringify(ex)}（期待は ['P1', 'P3']）`);
});
test("**約束の一覧: どの約束も、部品・的（か的が無い理由）・由来（repo・7 桁のコミット・日付）を持つ**（由来が落ちると、なぜ在るかを辿れない）", () => {
  const linked = pmLinkedOf(muts());
  const mods = pmMods();
  const bad = Object.entries(pmCards()).filter(([k, v]) => !mods.has(String(v.module))
    || !(linked.has(k) || (v.no_target ?? "").trim())
    || !["ratchet", "private-skills"].includes(String(v.origin?.repo))
    || !/^[0-9a-f]{7}$/.test(v.origin?.commit ?? "")
    || !/^20\d\d-\d\d-\d\d$/.test(v.origin?.date ?? "")).map(([k]) => k);
  assert.deepEqual(bad, [], `欠けている約束=${JSON.stringify(bad)}`);
});
//   Schema 2, and the change from the merge-base with main obeys the rules (G1 stage 2). The real repo is only read; the TS core
//   (packages/core/src/promises.ts changeProblems) compares / schema 2 で、本線との分かれ目からの変わり方が決まりに合う。本物の repo は読むだけ。
//   比べるのは TS の芯（changeProblems）
test("**約束の一覧: 台帳は schema 2 で、本線からの変わり方が決まりに合う**（消さない・使い回さない・現役の文を書き換えない・移れない状態へ移さない・種類を黙って軽くしない・schema を下げない）", async () => {
  const mb = spawnSync("git", ["-C", ROOT, "merge-base", "HEAD", "origin/main"], { encoding: "utf-8" });
  const mbid = mb.status === 0 ? mb.stdout.trim() : "";
  //   The merge-base may keep the ledger under the old folder name (the PR that moved it, 2026-12-10): the new name first, then the old /
  //   分かれ目の版は台帳を古い置き場に持つことがある（移した PR、2026-12-10）。新しい名前を先に、無ければ古い名前を読む
  const at = [".vicara/ledger", ".ratchet-ledger"].map((d) => `${mbid}:${d}/promises.json`)
    .find((x) => mbid && spawnSync("git", ["-C", ROOT, "cat-file", "-e", x]).status === 0) ?? "";
  const base = mbid && at ? spawnSync("git", ["-C", ROOT, "show", at], { encoding: "utf-8", maxBuffer: 1 << 28 })
    : { status: 128, stdout: "", stderr: mbid ? "分かれ目の版に台帳が無い" : "merge-base が取れない" };
  //   Only when the merge-base has no ledger yet (the PR that added it) compare with an empty ledger; present but unreadable is red /
  //   分かれ目の版に台帳がまだ無いときだけ、空の台帳と比べる。在るのに読めないときは赤
  const absent = Boolean(mbid) && !at;
  const before = base.status === 0 && (base.stdout ?? "").trim() ? JSON.parse(base.stdout) : {};
  let changes: string[] | null = null;
  let err = "";
  try {
    const { changeProblems } = await import(pathToFileURL(join(ROOT, "packages", "core", "src", "promises.ts")).href) as
      { changeProblems: (b: unknown, a: unknown) => string[] };
    changes = changeProblems(before, PM());
  } catch (e) { err = String(e).slice(-200); }
  assert.ok(PM()._schema === 2 && Array.isArray(changes) && changes.length === 0 && Boolean(mbid) && (base.status === 0 || absent),
    `_schema=${PM()._schema} ／ 分かれ目=${mbid.slice(0, 7) || "取れない（origin/main が無いか浅い checkout。比べられないので赤）"} ／ ` +
    `分かれ目の台帳=${base.status === 0 ? "有り" : (absent ? "まだ無い（空の台帳と比べた）" : "読めない")} ／ 食い違い=${changes !== null ? JSON.stringify(changes) : "芯が答えない: " + err}`);
});
