// The checks of documents, skills, enforcement points, gate messages and the OSS side, moved from the contract test (P4: the contract test
// into TypeScript, 2026-11-11): "the explanation matches the implementation" (README), "articles are numbered without gaps", the tool that
// measures what grew and stays grown (check_consolidation.mts), "drop the drift between documents and implementation before shipping"
// (docs/11 and docs/12), check_prs and its borrowed repo, the TODO.md anchor, check_skill (zero paths, dangling references), the promotion
// gate of pr-guard, the gate message table and its part lib/gate.mts, promise cards (origin.commit, the design documents), the enforcement
// points (hook_points.json, PostToolUseFailure, K-30 at SessionStart), the marks of what is not shipped to the OSS tree, and
// "every test sets sys.dont_write_bytecode". Stage 3-4 (2026-11-12) added the registry paths (the first three tests), the one entry to
// the tracked files and every scan that reads it (document file names held by .py, conflict marks, the old state place, git ls-files
// used once), the topology data in data/ and the deny-word gate.
// Left in the contract test: "the temporary place belongs to this test only" (it reads the contract test's own TMPDIR) and "a promise
// counted by its written name is, at the end, exactly one ran name" (it reads by_name, the names the contract test ran).
// check_consolidation.mts (moved from Python, P4 2026-11-16) and check_prs.mts run as node children.
// The contract test runs this file and counts it as "TS の試験 test_docs_and_points.ts: …".
// 文書・skill・強制点・門の文・OSS の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）:「説明が実装と一致すること」（README）・
// 「条は通番であること」・増えたものが増えたままを測る器（check_consolidation.mts）・「文書と実装のずれを、配る前に落とす」（docs/11 と docs/12）・
// check_prs とその一時の repo・TODO.md の錨・check_skill（道 0 本・宙に浮いた参照）・pr-guard の昇格の門・門の文の表と部品 lib/gate.mts・
// 約束カード（origin.commit・設計書）・強制点（hook_points.json・PostToolUseFailure・SessionStart の K-30）・OSS に出さない物の印・
// 「すべての試験が sys.dont_write_bytecode を立てている」。段3-4（2026-11-12）で、登録簿の道（最初の 3 本）、追跡下の file の一覧を取る入口と
// それを読む走査のすべて（文書のファイル名を綴りで持つ .py・衝突の印・旧い置き場・git ls-files は 1 箇所）、繋ぎの正本は data に在る、禁止語の門を足した。
// 契約試験に残していた 2 本は段3-6（2026-11-12）で片づいた:「一時の置き場は、この試験だけのもの」は束ね役 run_contract.mts へ移し、
// 「字面で数えた約束の検査は…ちょうど 1 本在る」は字面の元（子の契約試験）が無くなったので外した。
// check_consolidation.mts（Python から移した。P4 2026-11-16）と check_prs.mts は node の子で起こす。
// 契約試験はこの file を走らせ、「TS の試験 test_docs_and_points.ts: …」として数える。
//   Nothing is written into this repository or under the real HOME: every gate run gets its own state folder, ledger and HOME /
//   このリポジトリにも本物の HOME の下にも書かない。門を走らせるたびに状態の置き場・台帳・HOME を作る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync,
  rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as TD from "../scripts/topology_data.mts";
import { inSnapshot, skipInSnapshot } from "../../../vicara/oss/public-snapshot.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = join(HERE, "..");
const AGENTS = join(PLUGIN, "agents");
const HOOKS = join(PLUGIN, "hooks");
const ENTRY = "dispatch.mts";
const GUARD = join(HOOKS, "..", "vendor", "maynae", "hooks", "peer-guard.mts");
const REPO = resolve(PLUGIN, "..", "..");
const NOT_A_HOOK = ["_base.py"];
const TEST_SID = "T-";
//   The OSS tree's default place is under the caller's real home (the contract test kept the real HOME); read before HOME is moved /
//   OSS 側の木の既定の置き場は、呼んだ人の本物の HOME の下（契約試験は本物の HOME のまま）。HOME を差し替える前に読む
const OSS_DIR = process.env.MAYNAE_OSS_DIR || join(process.env.HOME || homedir(), "projects", "maynae-oss");

const wk = mkdtempSync(join(tmpdir(), "dp-wk-"));
const made: string[] = [wk];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
for (const k of ["MAYNAE_OBSERVE", "NODE_COMPILE_CACHE"]) delete process.env[k];
process.env.HOME = join(wk, "home");
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_HANDOFF_DIR = join(wk, "no-handoff");   // peer-guard の条13 が本物の便を読まない
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
mkdirSync(process.env.HOME, { recursive: true });

const tmp = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); made.push(d); return d; };
type Row = Record<string, unknown>;
const rowsOf = (log: string): Row[] =>
  existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Row]; } catch { return []; } }) : [];
const read = (p: string): string => readFileSync(p, "utf-8");
const readOr = (p: string): string => (existsSync(p) ? read(p) : "");
const once = <T>(f: () => T): (() => T) => { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; };
const write = (p: string, s: string): void => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s, "utf-8"); };
/** Python's int sort of digit strings / 数字の字を数で並べる（Python の key=int） */
const byInt = (a: string, b: string): number => Number(a) - Number(b);
/** The first n code points (Python's s[:n]; JS slices UTF-16 units) / 先頭 n 字（Python の s[:n]。JS の slice は UTF-16 の単位で切る） */
const head = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

//   The ledger's table, read the way evals/ledger_names.mts reads it (as test_wiring.ts does) / 台帳の表（test_wiring.ts と同じ読み方）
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
/** A crash row (hook_crashed; the decision crash alone is not one, as in test_wiring.ts) / 落ちた行（test_wiring.ts と同じ読み方） */
const crashRows = (rows: Row[]): Row[] => rows.filter((r) => r.rule === "hook_crashed" || oldName(r) === "hook_crashed");

/** The env of one run: a fresh state folder, gate folder, ledger and HOME under st / 1 回分の env。st の下に状態・門番の置き場・台帳・HOME */
function isolated(st: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  mkdirSync(join(st, "home"), { recursive: true });
  return { ...process.env, XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate"),
    MAYNAE_GUARD_LOG: join(st, "g.jsonl"), CLAUDE_PLUGIN_ROOT: PLUGIN, HOME: join(st, "home"), ...extra };
}
type Run = { stdout: string; stderr: string; status: number | null };
/** Start a gate (or the entry) as Claude Code does: the payload on stdin (the contract test's _hook) / 門（か受け口）を起こす（契約試験の _hook） */
function hook(script: string, payload: unknown, env: NodeJS.ProcessEnv): Run {
  const r = spawnSync("node", [script], { input: JSON.stringify(payload), encoding: "utf-8", env, timeout: 90_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
/** Run a TS tool as a child with node (P4, 2026-11-14: check_skill moved to .mts) / TS の道具を node の子で起こす（P4、2026-11-14: check_skill が .mts になった） */
function nd(args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number } = {}): Run {
  const r = spawnSync("node", [...args], { encoding: "utf-8", cwd: opts.cwd, env: opts.env ?? process.env, timeout: opts.timeout ?? 120_000 });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
}
const git = (cwd: string, args: string[], env?: NodeJS.ProcessEnv) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8", env: env ?? process.env });

/** The gates: hook_files() (.py, but the base) and ts_hook_files() (.mts, but the entry) / 門の一覧（契約試験の hook_files と ts_hook_files） */
const pyHooks = (): string[] => readdirSync(HOOKS).filter((f) => f.endsWith(".py") && !NOT_A_HOOK.includes(f)).sort();
const tsHooks = (): string[] => readdirSync(HOOKS).filter((f) => f.endsWith(".mts") && f !== ENTRY).sort();

//   The data tables (read as scripts/topology_data.mts does: kinds.json names each kind's file; keys starting with "_" are dropped) /
//   data の表（scripts/topology_data.mts と同じ読み方。kinds.json が種別ごとの file を名指し、"_" で始まる鍵は落とす）
const DATA = join(PLUGIN, "data");
const dropUnder = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
const KINDS = dropUnder(JSON.parse(read(join(DATA, "kinds.json")))) as Record<string, Row>;
const tdLoad = (kind: string): Record<string, Row> => dropUnder(JSON.parse(read(join(DATA, String(KINDS[kind].file))))) as Record<string, Row>;
const docKind = Object.keys(KINDS).find((k) => KINDS[k].role === "doc")!;
/** topology_data.doc_path(ident, REPO) / 登録簿から文書の道を引く */
const docPath = (ident: string): string => join(REPO, String(tdLoad(docKind)[ident].path));
//   Whether this tree declares the material (the contract test's _has: ratchet.json's corpus) / この木がその資料を持つか（契約試験の _has）
const CORPUS = ((): Row => { try { return (JSON.parse(read(join(REPO, "ratchet.json"))).corpus ?? {}) as Row; } catch { return {}; } })();
const has = (ident: string): boolean => { const c = tdLoad(docKind)[ident]?.corpus; return !c || String(c) in CORPUS; };
const hn = (ident: string, base = ""): string => base + (has(ident) ? "" : `**担当外**（${ident} の宣言が無い）`);

const PROMISES = JSON.parse(read(join(REPO, ".vicara", "ledger", "promises.json"))) as Record<string, unknown>;
const CARDS = Object.fromEntries(Object.entries(PROMISES).filter(([k]) => !k.startsWith("_"))) as Record<string, Row>;

// ---- 登録簿の道（the registry paths; moved from the contract test in P4 stage 3-4, 2026-11-12 / 契約試験から移した、P4 段3-4 後半）
//   All live paths in the registry (claims.json) exist, checked over the whole registry in one place (they were spread over 4 checks
//   that saw 4 of 7). Only "current" entries: retiring a document on purpose is not a failure. A material outside ratchet (`corpus`)
//   is this tree's only when ratchet.json declares it: declared and present → checked; declared and absent → red; present but not
//   declared → red (removing the declaration silently stops the check); neither → not this tree's.
//   登録簿の道が全部実在することを、登録簿を回して 1 箇所で見る（もとは 4 か所に散り、7 本のうち 4 本しか見ていなかった）。
//   state が current のものだけ（意図して廃止した文書を失敗にしない）。外の資料（corpus）は ratchet.json が宣言した木だけの担当:
//   宣言在り×実物在り→照合／宣言在り×実物無し→赤／宣言無し×実物在り→赤（宣言を消すと照合が黙って止まる）／宣言無し×実物無し→担当外
const CL_ALL = Object.entries(tdLoad(docKind)).filter(([, v]) => String(v.state ?? "current") === "current").map(([i]) => i);
const clLive = CL_ALL.filter((i) => has(i));
const clOut = CL_ALL.filter((i) => !has(i));
const clMissing = clLive.filter((i) => !existsSync(docPath(i))).sort();
const clStray = clOut.filter((i) => existsSync(docPath(i))).sort();
//   These three are the first tests of this file, and the third checks that (moving them down is red). In the contract test a cut
//   path killed the whole run before the check (stopped at line 658, about 150 checks never ran); here node:test runs the top-level
//   tests in the order of the source, so the order is read from the source.
//   この 3 本はこの file の最初の検査で、3 本目がそれを確かめる（下へ動かすと赤）。契約試験では道が切れると検査の前に試験ごと
//   死んだ（658 行で停止し、残り約 150 件が走らなかった）。node:test は頂上の test() を原文の順に走らせるので、順は原文から読む
test(`**生きている登録簿の道が、すべて実在する**（${clLive.length}本）`, () => {
  assert.deepEqual(clMissing, [], `消えている: ${JSON.stringify(clMissing)}。**道が切れると、下の検査が黙って空になる**`);
});
//   The name is the same on every tree (a check that exists on one branch only comes and goes with its name, N-100) /
//   名前はどの木でも同じ（片方の枝にだけ在る検査は、名前ごと現れたり消えたりする。N-100）
test("**資料が在る木は、必ず宣言する**（宣言を消して資料だけ残さない）", () => {
  assert.deepEqual(clStray, [], `\`ratchet.json\` の \`corpus\` に宣言が無いのに実物が在る: ${JSON.stringify(clStray)}。**宣言を消して資料を残すと、照合が黙って止まる**（族 \`I-11\`）`);
});
test("**登録簿の道の検査が、いちばん最初に走る**", () => {
  const tops = read(fileURLToPath(import.meta.url)).split("\n").filter((l) => l.startsWith("test("));
  const at = tops.findIndex((l) => l.includes("**登録簿の道の検査が、いちばん最初に走る**"));
  assert.ok(at >= 0 && at <= 2, `先に ${at} 件走っている。**道が切れると下の検査が黙って空になる**ので、ここより前に検査を置いてはいけない。**実測: 道を壊すと 658 行で停止し、残り約 150 件が一度も走らなかった**`);
});
if (clOut.length) console.log(`  — [登録簿] **この木が宣言していない資料 ${clOut.length}本は担当外**: ${JSON.stringify([...clOut].sort())}`);

// ---- 走査の入口（the one entry to the tracked files; P4 stage 3-4, 2026-11-12 / 追跡下の file の一覧を取る入口。ちょうど 1 箇所）
//   Every scan of the tree starts here (the contract test's _dn_tracked moved here with all its readers; the entry is not split between
//   Python and TS). git ls-files -z: the default output quotes Japanese paths and split() breaks paths with spaces (PRM-170). A copy
//   made by the mutation runner can have an empty index, so an empty list is walked instead of read as "clean" (family I-23).
//   木の走査はすべてここから始める（契約試験の _dn_tracked を、読む検査ごとここへ移した。入口を Python と TS に割らない）。
//   git ls-files -z: 既定の出力は日本語の道を引用し、split() は空白の道を割る（PRM-170）。変異の写しは index が空のことがあるので、
//   空なら歩いて数える（0 本を「きれい」と読まない。族 I-23）
const tracked = once((): string[] => {
  const t = (spawnSync("git", ["ls-files", "-z"], { cwd: REPO, encoding: "utf-8" }).stdout ?? "").split("\0").filter(Boolean);
  return t.length ? t : pvFiles(REPO).filter((p) => !p.split(sep).some((x) => x === "node_modules" || x === "__pycache__"));
});
//   The text of the tracked documents and code, read once (an unreadable file is dropped; the floor below sees what was read) /
//   追跡下の文書とコードの中身を 1 度だけ読む（読めない file は落とす。下の床は「読めたもの」を見る）
const TEXT_EXT = [".md", ".py", ".ts", ".mts", ".json", ".txt", ".yml", ".yaml", ".sh"];   // .mts: the gates and scripts moved to TS / 門と器が TS に移った分
const textOf = once((): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const f of tracked()) {
    if (!TEXT_EXT.some((e) => f.endsWith(e))) continue;
    try { out[f] = read(join(REPO, f)).replace(/\r\n?/g, "\n"); } catch { /* unreadable / 読めない */ }
  }
  return out;
});
const pyFiles = once((): string[] => tracked().filter((f) => f.endsWith(".py")));
//   Python's string constants, by its syntax tree, without docstrings (comments are not constants). Allowed only while what is read is
//   a .py (team-lead's decision 3, 2026-11-12): when the .py files are gone, rewrite this (TODO). Kept to these few lines.
//   Python の文字列の定数を構文木で取る（docstring を除く。註は定数でない）。読む相手が .py の間だけ（team-lead の決め 3、
//   2026-11-12）。.py が無くなるときに書き直す（TODO）。この数行に留める
const PY_STRS = [
  "import ast, json, sys",
  "out = {}",
  "for rel, src in json.load(sys.stdin).items():",
  "    try:",
  "        t = ast.parse(src)",
  "    except SyntaxError:",
  "        out[rel] = None",
  "        continue",
  "    def dn(kinds):",
  "        return [n.body[0].value for n in ast.walk(t) if isinstance(n, kinds) and n.body and isinstance(n.body[0], ast.Expr)",
  "                and isinstance(n.body[0].value, ast.Constant) and isinstance(n.body[0].value.value, str)]",
  "    ds = {id(x) for x in dn((ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}",
  "    cs = [n for n in ast.walk(t) if isinstance(n, ast.Constant) and isinstance(n.value, str)]",
  "    out[rel] = {'code': sorted({n.value for n in cs if id(n) not in ds}), 'all': sorted({n.value for n in cs}),",
  "                'doc3': sorted({x.value for x in dn((ast.Module, ast.FunctionDef, ast.ClassDef))})}",
  "json.dump(out, sys.stdout)",
].join("\n");
type PyStrs = { code: string[]; all: string[]; doc3: string[] } | null;
function pyStrings(srcs: Record<string, string>): Record<string, PyStrs> {
  const r = spawnSync("python3", ["-B", "-c", PY_STRS], { input: JSON.stringify(srcs), encoding: "utf-8", maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, `Python の構文木で文字列を取れなかった: ${r.stderr}`);
  return JSON.parse(r.stdout) as Record<string, PyStrs>;
}

// ---- 説明が実装と一致すること
//   The machine looks only at counts and fingerprints, not at the prose; so the prose falls behind while green /
//   機械は数と指紋を見るだけで、説明文は見ない。だから緑のまま通る
const README = docPath("D-README");
const rt = readOr(README);
const guardSrc = readOr(GUARD);
test("**実装に在る条が、すべて README に載っている**", () => {
  const arts = [...new Set([...guardSrc.matchAll(/条(\d+)/g)].map((m) => m[1]))].sort(byInt);
  const missing = arts.filter((a) => !rt.includes(`条${a}`));
  //   Strengthened: the gate's source must be read (an empty source had no article and was green) / 強めた: 門の原文が読めていること（空なら条 0 で緑だった）
  assert.ok(arts.length > 0 && missing.length === 0, `載っていない: ${JSON.stringify(missing.map((a) => "条" + a))}（実装の条 ${arts.length}）。機械は数と指紋しか見ないので、説明文の遅れは**緑のまま通る**`);
});

// ---- 条は通番であること
//   A gap is the trace of a withdrawn idea; every time someone asks where it went / 欠番は引っ込めた案の跡。毎回説明することになる
const artNums = [...new Set([...(guardSrc + rt).matchAll(/条(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
const artMax = artNums.length ? Math.max(...artNums) : 0;
test(`**条が通番になっている**（条1〜条${artMax}）`, () => {
  const gaps: number[] = [];
  for (let i = 1; i <= artMax; i++) if (!artNums.includes(i)) gaps.push(i);
  assert.ok(artNums.length > 0 && gaps.length === 0, `欠番: ${JSON.stringify(gaps.map((g) => "条" + g))}。引っ込めた案の跡なら、**残りを繰り上げること**`);
});

test("**すべてのフックが README に載っている**", () => {
  const hooks = [...pyHooks(), ...tsHooks(), ENTRY];
  const miss = hooks.filter((h) => !rt.includes(h.replace(/\.[^.]*$/, "")) && !rt.includes(h));
  assert.deepEqual(miss, [], `載っていない: ${JSON.stringify(miss)}`);
});

//   By the file name itself: a short word like "peer" matches elsewhere and stays green when removed /
//   ファイル名そのもので見る。peer のような短い語は別の所に当たり、消しても通る
test("**すべての体が README に載っている**", () => {
  const defs = readdirSync(AGENTS).filter((f) => f.endsWith(".md")).sort();
  const miss = defs.filter((f) => !rt.includes(f));
  assert.ok(defs.length > 0, "agents/*.md が 0 本");
  assert.deepEqual(miss, [], `載っていない: ${JSON.stringify(miss)}`);
});

// ---- **増えたものが、増えたまま**を測る器（族 N-39。2026-08-23）
//   It shows, it does not stop: whether to fold now depends on the cost and on whether the shape is settled /
//   止めない。いま寄せる価値があるかは費用と、形が固まっているかで決まる。ここは見せる層
const CONS = join(PLUGIN, "scripts", "check_consolidation.mts");
test("**寄せ方を測る器がある**（`check_consolidation.mts`）", () => {
  assert.ok(existsSync(CONS), "族 N-39。**宿題を黙って忘れられなくする**ためのもの");
});
//   It must bite: a planted tree hits, the control does not / 噛むこと。仕込んだツリーで当たり、対照で当たらないこと
const consCase = once(() => {
  const cd = tmp("cons-");
  const hd = join(cd, "dirty", "plugins", "vicara", "hooks");
  const cl = join(cd, "clean", "plugins", "vicara", "hooks");
  const body = (fc: string): string => 'import os, sys\n_state = os.environ.get("MAYNAE_STATE_DIR") or "x"\n'
    + 'LOG = os.environ.get("MAYNAE_GUARD_LOG", "y")\ndef record(d, decision): pass\n' + `def ${fc}(a, b, c): pass\n` + "d = sys.stdin.read()\n";
  for (let i = 0; i < 4; i++) write(join(hd, `g${i}.py`), body("_fail_closed"));
  write(join(hd, "g4.py"), body("_fc"));
  for (let i = 0; i < 5; i++) write(join(cl, `h${i}.py`), `def f${i}():\n    return ${i}\n`);
  return { dirty: nd([CONS, "--root", join(cd, "dirty")]), clean: nd([CONS, "--root", join(cd, "clean")]) };
});
test("**定型が兄弟の3分の2以上に在れば、出す**（型10）", () => {
  assert.ok(consCase().dirty.stdout.includes("土台を抜く"), `出力: ${JSON.stringify(consCase().dirty.stdout.slice(0, 120))}`);
});
test("**同じものが2つの名前で散っていれば、出す**（型5）", () => {
  assert.ok(consCase().dirty.stdout.includes("2つの名前に割れている"), "`_fail_closed` と `_fc` が18本に散っていた（2026-08-23 の実測）");
});
test("**ばらばらな兄弟では出さない**（偽陽性を出さない）", () => {
  const c = consCase().clean.stdout;
  assert.ok(c.includes("当たりなし") && !c.includes("土台を抜く"), `出力: ${JSON.stringify(c.slice(0, 120))}`);
});
//   Strengthened: the run that returns 0 must be the one that hit (a tool that found nothing also returns 0) /
//   強めた: 0 を返した走行が当たった走行であること（何も見つけない器も 0 を返す）
test("**当たっても、終了コードは 0**（見せる層。止めない）", () => {
  const d = consCase().dirty;
  assert.ok(d.status === 0 && d.stdout.includes("土台を抜く"), `rc=${d.status}。止めると、まだ形が固まっていないものを早すぎる軸で固めさせる`);
});
//   Count from the data, not from docs/11 with the same regex as the tool: when both share the error, the check asserts nothing /
//   data から数える。器と同じ docs/11 を同じ正規表現で数えると、同じ誤りを共有して何も主張しない
const consReal = once(() => nd([CONS, "--root", REPO]));
const famReal = Object.keys(tdLoad("family")).length;
const tesReal = Object.keys(tdLoad("pattern")).length;
test(`**寄せ方の器が出す数が、台帳の実数と合う**（族 ${famReal} / 手筋 ${tesReal}）`, () => {
  const m = consReal().stdout.match(/型7 対を揃える —— 族 (\d+) ／ 手筋 (\d+)/);
  assert.ok(m && Number(m[1]) === famReal && Number(m[2]) === tesReal,
    `器の出力: ${m ? m[0] : "（型7 の行が無い）"}。**数え方を1つ間違えると、寄せる判断そのものが狂う**`);
});
test("**引き金が決まっていない型を、理由つきで出す**（型2・6・8）", () => {
  assert.ok(consReal().stdout.includes("引き金が決まっていない型"), "**「実装した4種」だけ出すと、7種が未実装であることが読めない**");
});

// ---- **文書と実装のずれを、配る前に落とす**（2026-08-21）
//   docs/11_topology.md (theory) and docs/12_ratchet_elements.md (the concrete) had 13 drifts. Out of scope (no corpus "theory"), the
//   names still run and the claims pass / 理論と具体の文書に 13 件のずれが溜まっていた。担当外の木でも名前は出し、主張だけを止める
const topo = readOr(docPath("D-TOPO"));
const elem = readOr(docPath("D-ELEM"));
const pgSrc = read(join(HOOKS, "..", "vendor", "maynae", "hooks", "payload-guard.mts"));
const implP = new Set([...pgSrc.matchAll(/^\/\/ ---- P(\d+) —/gm)].map((m) => m[1]));
const tblP = new Set(Object.keys(tdLoad("pattern")).map((k) => k.slice(1)));
if (!(has("D-TOPO") && has("D-ELEM"))) console.log("  — [文書の数] **この木は理論の文書を宣言していない。数の突き合わせは担当外**");
//   Only the rule heading lines: the prose (renumbering history) names withdrawn numbers / 規則の見出し行だけを見る。本文の言及は撤回した番号を拾う
//   Strengthened: at least one P heading must be read (an empty read was green) / 強めた: P の見出しを 1 つ以上読めていること（読めなければ緑だった）
test("**実装に在る P番号が、すべて 11_topology の表に在る**", () => {
  const missing = [...implP].filter((p) => !tblP.has(p)).sort(byInt);
  assert.ok(implP.size > 0 && missing.length === 0, `表に無い: ${JSON.stringify(missing.map((x) => "P" + x))}（実装の P ${implP.size}）。**表に無いまま運用されていた**`);
});
//   The heading is two lines, English and Japanese (2026-11-02); either holding the table's name is the same rule /
//   見出しは英語と日本語の 2 行。どちらかに表の名前が含まれれば同じ規則
test("**同じ P番号が、文書と実装で同じ規則を指している**", () => {
  const pats = tdLoad("pattern");
  const pairs: [string, string, string, boolean][] = [];
  for (const num of [...implP].filter((p) => tblP.has(p)).sort(byInt)) {
    const row = pats[`P${num}`];
    const cmts = [...pgSrc.matchAll(new RegExp(`^// ---- P${num} — \\*\\*(.+?)\\*\\*`, "gm"))].map((m) => m[1]);
    if (row && cmts.length) {
      const nm = String(row.name ?? "");
      pairs.push([num, nm, cmts.join(" / "), cmts.some((c) => c.includes(head(nm, 4)))]);
    }
  }
  const clash = pairs.filter((p) => !p[3]).map((p) => p.slice(0, 3));
  //   Strengthened: at least one pair is compared / 強めた: 1 組以上を比べていること
  assert.ok(pairs.length > 0 && clash.length === 0, `食い違い: ${JSON.stringify(clash)}（比べた組 ${pairs.length}）。**同じ札で違うものを指すと、片方を直しても伝わらない**`);
});
test("**「未実装」と書かれた P は、実装に現れない**", () => {
  const unimpl = Object.entries(tdLoad("pattern")).filter(([, v]) => (String(v.note ?? "") + String(v.impl ?? "")).includes("未実装")).map(([k]) => k.slice(1));
  const ghost = unimpl.filter((p) => implP.has(p)).sort(byInt);
  assert.deepEqual(ghost.map((x) => "P" + x), [], `実装に在るのに未実装と書かれている: ${JSON.stringify(ghost.map((x) => "P" + x))}`);
});
const reg = JSON.parse(read(join(HOOKS, "registry.json"))) as Record<string, unknown>;
const withBody = Object.values(reg).filter((v) => Array.isArray(v) ? v.length > 0 : Boolean(v)).length;
const allEv = Object.keys(reg).length;
//   By the spelling "本体が載るのは **n**" (a bare **n** elsewhere matched) / 綴りで照合する（別の段落の **n** に当たって通っていた）
test(`**11_topology が、本体の載る行事の数（${withBody}）を正しく書いている**`, () => {
  assert.ok(topo.includes(`本体が載るのは **${withBody}**`) || !has("D-TOPO"), `配線 ${allEv}種 / 本体あり ${withBody}種 ${hn("D-TOPO")}`);
});
//   By the fixed form "{n}つの行事" (the bare number 9 appeared 20 times and was always true) / 決まった形で数を突き合わせる（裸の 9 は常に真だった）
const evSaid = [...elem.matchAll(/(\d+)つの行事/g)].map((m) => m[1]);
test(`**12_ratchet_elements が、行事の数（${allEv}）を正しく書いている**（${evSaid.length}箇所）`, () => {
  assert.ok((evSaid.length > 0 && evSaid.every((x) => Number(x) === allEv)) || !has("D-ELEM"),
    `書いてある: ${JSON.stringify(evSaid)} ／ 実装: ${allEv}。**registry.json を増やしたら、この行も直すこと** ${hn("D-ELEM")}`);
});
//   The mark line only: a partial match hit the history and the old value. The counts are of the Python gates' sys.excepthook (0 since
//   2026-11-09), as in the contract test / 印の 1 行だけを照合する（部分一致は履歴と古い値に当たった）。数えるのは契約試験と同じく Python の門の
//   sys.excepthook の代入（2026-11-09 から 0 本）
const fcAssigned = (f: string): string | null => { const m = read(join(HOOKS, f)).match(/^[ \t]*sys\.excepthook\s*=\s*(\w+)/m); return m ? m[1] : null; };
const fcCount = pyHooks().filter((f) => /^[ \t]*sys\.excepthook\s*=/m.test(read(join(HOOKS, f)))).length;
const fcNames = pyHooks().map(fcAssigned).filter((x): x is string => x !== null);
const FC_MARK = `fail-closed 現況: 代入 **${fcCount}本 / ${pyHooks().length}本**`
  + `（\`_fail_closed\` **${fcNames.filter((n) => n === "_fail_closed").length}本** ／ \`_fc\` **${fcNames.filter((n) => n === "_fc").length}本**）`;
test("**11_topology が、fail-closed の本数を印で書いている**", () => {
  assert.ok(topo.includes(FC_MARK) || !has("D-TOPO"), `この1行が要る: \`${FC_MARK}\`。**部分一致は履歴に当たる** ${hn("D-TOPO", `（${fcCount}/${pyHooks().length}）`)}`);
});
test("**12_ratchet_elements が、fail-closed の本数を印で書いている**", () => {
  assert.ok(elem.includes(FC_MARK) || !has("D-ELEM"), `この1行が要る: \`${FC_MARK}\` ${hn("D-ELEM", `（${fcCount}/${pyHooks().length}）`)}`);
});
const nh = pyHooks().length;
test(`**12_ratchet_elements が、フックの本数（${nh}）を正しく書いている**`, () => {
  assert.ok(elem.includes(`${nh}本あり`) || !has("D-ELEM"), `「8本あり」と書いたまま10本になっていた ${hn("D-ELEM")}`);
});
const nf = new Set([...read(join(HOOKS, "..", "vendor", "maynae", "hooks", "hearsay-guard.mts")).matchAll(/形(\d)/g)].map((m) => m[1])).size;
test(`**12_ratchet_elements が、hearsay の形の数（${nf}）を正しく書いている**`, () => {
  assert.ok(elem.includes(`${nf}つの形`) || !has("D-ELEM"), `「3つの形」と書いたまま4つになっていた ${hn("D-ELEM")}`);
});

// ---- **check_prs が借りる、マージ済みの枝の一時の repo**（2026-08-22）
//   A real git tree with a merged branch and a fake remote; the fake gh answers only when given the origin URL with --repo /
//   本物の git ツリー（マージした枝と偽の遠隔）。偽の gh は origin の URL を --repo で渡されたときだけ一覧を返し、ほかは落ちる
test("**check_prs は origin を `--repo` に渡して PR の一覧を引く**（渡さないと fork では上流の一覧を見る）", () => {
  const d = tmp("dp-prs-");
  const r = join(d, "repo");
  mkdirSync(r);
  const env = { ...process.env, GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@y", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@y" };
  const g = (...a: string[]) => git(r, a, env);
  g("init", "-q", "-b", "main");
  g("remote", "add", "origin", "https://github.com/son/x.git");
  write(join(r, "a.txt"), "a"); g("add", "-A"); g("commit", "-q", "-m", "base");
  g("switch", "-q", "-c", "done-branch");
  write(join(r, "b.txt"), "b"); g("add", "-A"); g("commit", "-q", "-m", "work");
  g("switch", "-q", "main");
  g("merge", "-q", "--no-ff", "done-branch", "-m", "Merge pull request #1 from owner/done-branch");
  g("update-ref", "refs/remotes/origin/main", "main");
  g("update-ref", "refs/remotes/origin/done-branch", "done-branch");
  g("switch", "-q", "-c", "live-branch");
  write(join(r, "c.txt"), "c"); g("add", "-A"); g("commit", "-q", "-m", "more");
  g("update-ref", "refs/remotes/origin/live-branch", "live-branch");
  const bin = join(d, "bin-cp");
  write(join(bin, "gh"), "#!/bin/sh\ncase \" $* \" in *\" --repo https://github.com/son/x.git \"*) echo '[]';; *) exit 1;; esac\n");
  chmodSync(join(bin, "gh"), 0o755);
  //   check_prs then runs `git fetch origin`; do not go out to the real GitHub / check_prs は続けて git fetch origin する。本物の GitHub へ出さない
  const cp = nd([join(PLUGIN, "skills", "ratchet-tools", "scripts", "check_prs.mts")],
    { cwd: r, env: { ...process.env, PATH: bin + ":" + (process.env.PATH ?? ""), GIT_ALLOW_PROTOCOL: "file", GIT_TERMINAL_PROMPT: "0" } });
  //   Strengthened: the tree was made (the merged branch is an ancestor of main) / 強めた: ツリーが作れていること（マージした枝が main の先祖）
  assert.equal(g("merge-base", "--is-ancestor", "done-branch", "main").status, 0, "一時の repo が作れていない");
  assert.equal(cp.status, 0, `rc=${cp.status}（0 = 取り残し無し、2 = 調べられなかった） ${cp.stderr.slice(-200)}`);
});

// ---- **文書の更新遅れを機構で止める**（2026-09-05。利用者「遅れが生じない仕組みが作れますか」）
//   TODO.md's "本線 #N まで" against the newest PR number of origin/main's first parents (squash "(#N)" and "Merge pull request #N").
//   On a branch the newest only; on main the newest or the one before. Not extractable is red /
//   TODO.md の「本線 #N まで」を origin/main の第一親の件名の最新 PR 番号と突き合わせる。枝の上は最新のみ、本線の上は最新かその 1 つ前。抽出できなければ赤
/** PR numbers from a list of subjects, both squash and Merge commit (the contract test's _om_pr_nums) / 件名の並びから PR 番号を拾う */
const omPrNums = (text: string): number[] =>
  [...(text || "").matchAll(/\(#(\d+)\)$|^Merge pull request #(\d+)/gm)].map((m) => Number(m[1] ?? m[2]));
/** Whether the anchor n matches the main line's PR numbers nums (newest first); red when the main line cannot be read /
 *  錨の番号 n が本線の PR 番号の並び nums（新しい順）と合っているか。本線が読めなければ赤（契約試験の _todo_anchor_ok） */
function todoAnchorOk(n: number | null, nums: number[], onMain: boolean, logOk = true): boolean {
  if (!logOk) return false;
  if (n === null) return false;
  if (!nums.length) return n === 0;
  if (onMain) return nums.slice(0, 2).includes(n) || (n === 0 && nums.length === 1);
  return nums[0] === n;
}
//   The squash subject is the contract test's sample with the collection's name replaced by a plain word (data/deny_words.txt) /
//   squash の件名は契約試験の見本の収集の名前を一般の語にしたもの（data/deny_words.txt）
//   A "(#N)" inside the subject names another repo's PR, not this one (#455 named maynae (#58) and the anchor looked stale on a branch) /
//   件名の途中の「(#N)」は別の repo の PR で、拾わない（#455 の件名に maynae の (#58) があり、枝の上で錨が古く見えた）
const omSample = "Merge pull request #334 from son-risa/layout-decision\n収集を止める (#333)\n門を数える側を maynae に任せる (#58)。PRM-408 (#332)\n枝の名前に #999 と書いただけの件名\n"
  + "Revert \"Merge pull request #900 from son-risa/x\"\n";
test("**着地の綴り 2 通りから PR 番号を拾う**（squash の `(#N)` と `Merge pull request #N`）", () => {
  assert.deepEqual(omPrNums(omSample), [334, 333, 332], `拾えた: ${JSON.stringify(omPrNums(omSample))}。**本文中の裸の #N と、件名の途中の (#N) は拾わない。\`Revert "Merge pull request #N"\` も拾わない**`);
});
test("**錨の判定は、始まりの状態（本線に PR が無く錨が #0）だけを新しく通す**（固定の見本 10 通り。本線が読めなければ赤）", () => {
  const cases: [[number | null, number[], boolean, boolean?], boolean][] = [[[0, [], false], true], [[0, [], true], true], [[5, [], false], false],
    [[0, [1], true], true], [[0, [1], false], false], [[0, [2, 1], true], false],
    [[345, [346, 345], true], true], [[null, [], false], false],
    [[0, [], false, false], false], [[0, [], true, false], false]];
  const bad = cases.filter(([c, want]) => todoAnchorOk(...c) !== want).map(([c]) => c);
  assert.deepEqual(bad, [], `見本と合わないもの: ${JSON.stringify(bad)}`);
});
test("TODO.md: **現在地の「本線 #N まで」が origin/main の最新 PR 番号と一致する**（遅れると赤。錨や番号が抽出できなくても赤）", (t) => {
  const todoS = readOr(join(REPO, "TODO.md"));
  const todoM = todoS.match(/^本線\s+#(\d+) まで/m);
  const omLog = spawnSync("git", ["log", "origin/main", "--first-parent", "--format=%s", "-n", "60"], { cwd: REPO, encoding: "utf-8" });
  const omNums = omPrNums(omLog.stdout ?? "");
  const omHead = (spawnSync("git", ["rev-parse", "HEAD", "origin/main"], { cwd: REPO, encoding: "utf-8" }).stdout ?? "").split(/\s+/).filter(Boolean);
  const onMain = omHead.length === 2 && omHead[0] === omHead[1];
  const ok = todoAnchorOk(todoM ? Number(todoM[1]) : null, omNums, onMain, omLog.status === 0);
  t.diagnostic(onMain ? "緩い側（本線の上。最新かその1つ前を許す）" : "厳しい側（枝の上。最新のみ）");
  assert.ok(ok, `現在地=${todoM ? todoM[1] : "錨なし"} 本線=${omNums.length ? Math.max(...omNums) : "番号なし"}`
    + `（origin/main 第一親 60件の件名から。本線の上=${onMain}。錨が先行して見えるなら origin/main が古い: fetch してから）`);
});
// check_skill: without a path it says "0本" and is non-zero (N-65) / 道を渡さなければ「0本見た」と言って非0
const CHECK_SKILL = join(REPO, "plugins", "vicara", "skills", "ratchet-tools", "scripts", "check_skill.mts");
test("check_skill: **道を渡さなければ「0本見た」と言って非0**（引数なしの 0本検査 rc=0 を「大丈夫」と2度読んだ。族 I-23）", () => {
  const r = nd([CHECK_SKILL], { timeout: 60_000 });
  assert.ok(r.status !== 0 && (r.stdout + r.stderr).includes("0本"), `rc=${r.status} out=${r.stdout.trim().slice(0, 60)}`);
});
test("check_skill: **`--self-check` は道が無くても通る**（0本の門は、道を要する検査にだけ掛かる）", () => {
  const r = nd([CHECK_SKILL, "--self-check"], { timeout: 120_000 });
  assert.equal(r.status, 0, `rc=${r.status} ${r.stderr.slice(-200)}`);
});

// ---- **check_skill: 兄弟の名前が同じ行に在るだけでは「他スキルの参照」にしない**（2026-09-08。独立レビュー）
//   A path of one's own skill that does not exist, on the same line as a sibling's name, used to fall to WARN (rc=3) under --all /
//   自分のスキルの存在しない道を兄弟の名前と同じ行に置くと、--all は WARN（rc=3）で通っていた
/** Two siblings (own, sib) in a temporary place; ref_line goes into own's SKILL.md. split puts them under different parents (a/own, b/sib) /
 *  兄弟 2 つの一時の場を作り、own の SKILL.md に ref_line を置いて当てる。split は親の違う置き方 */
function csCase(refLine: string, split = false): Run {
  const d = tmp("ratchet-cskill-");
  const at = split ? { own: join(d, "a", "own"), sib: join(d, "b", "sib") } : { own: join(d, "own"), sib: join(d, "sib") };
  for (const s of ["own", "sib"] as const) {
    mkdirSync(join(at[s], "scripts"), { recursive: true });
    writeFileSync(join(at[s], "SKILL.md"), `---\nname: ${s}\ndescription: t\ngoals: []\n---\n\n# ${s}\n\n本文。\n`);
  }
  writeFileSync(join(at.sib, "scripts", "real.py"), "x = 1\n");
  writeFileSync(join(at.own, "SKILL.md"), read(join(at.own, "SKILL.md")) + refLine + "\n");
  return nd([CHECK_SKILL, ...(split ? [at.own, at.sib] : ["--all", d])]);
}
//   The sample is minimal, so other findings (EGRESS_UNDECLARED etc.) come out too: look at which code came out, not at rc /
//   見本は最小なので他の指摘も出る。rc でなく、どちらの符牒が出たかで見る
test("check_skill: **兄弟の名前が同じ行に在っても、参照先が実在しなければ DANGLING_REF（FAIL）**（もとは行に名前が在るだけで CROSS_SKILL_REF（WARN）に落ち、`--all` の `ok:[0,3]` を通っていた）", () => {
  const r = csCase("- sib の `scripts/nowhere.py` を参照する");
  assert.ok(r.stdout.includes("DANGLING_REF") && !r.stdout.includes("CROSS_SKILL_REF"), `rc=${r.status} ${r.stdout.slice(-200)}`);
});
test("check_skill: **兄弟の中に実在する道は CROSS_SKILL_REF（WARN）のまま**（陰性対照。厳しくしすぎていない）", () => {
  const r = csCase("- sib の `scripts/real.py` を参照する");
  assert.ok(r.stdout.includes("CROSS_SKILL_REF") && !r.stdout.includes("DANGLING_REF"), `rc=${r.status} ${r.stdout.slice(-200)}`);
});
test("check_skill: **親が違う兄弟でも、実在する道は誤って FAIL にしない**（在り処は名前でなく道で解く）", () => {
  const r = csCase("- sib の `scripts/real.py` を参照する", true);
  assert.ok(r.stdout.includes("CROSS_SKILL_REF") && !r.stdout.includes("DANGLING_REF"), `rc=${r.status} ${r.stdout.slice(-260)}`);
});

// ---- **門の文の表: 門が引く項目はすべて表に在り、日本語と英語の対で、埋める値の名前がそろう**（2026-10-02、英語の併用 その 2c）
//   Every text("key", { name: value, … }) call of the TS gates: the key is in the table with ja and en, and the {{names}} of both equal the
//   names passed. The Python gates' _text( calls were read with Python's ast; with 0 Python gates (2026-11-09) that part read nothing, so a
//   .py gate here is now red itself (this file cannot read Python's ast) /
//   TS の門の text("項目", { 名前: 値, … }) をすべて読む。Python の門の _text( は Python の ast で読んでいたが、Python の門が 0 本になって（2026-11-09）
//   その部分は何も読んでいなかった。ここでは .py の門が在ればそれ自体を赤にする（この file は Python の ast を読めない）
const MSG_TABLE = JSON.parse(read(join(PLUGIN, "data", "gate_messages.json"))) as Record<string, unknown>;
//   maynae's table, which the gates taken in speak from (2026-12-05: the copies in vicara's table were removed) /
//   取り込んだ門が話す maynae の表（2026-12-05 に vicara の表の写しを消した）
const VEN_MSG_TABLE = JSON.parse(read(join(PLUGIN, "vendor", "maynae", "data", "gate_messages.json"))) as Record<string, unknown>;
const phs = (s: string): Set<string> => new Set([...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
const sameSet = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));
/** The names at the head of the value object starting at s[i] ("{"); null when one cannot be read (...x etc.) (the contract test's _mt_keys) /
 *  s[i]（"{"）から始まる値の object の頭の名前。読めない（...x など）ときは null */
function mtKeys(s: string, i: number): Set<string> | null {
  let d = 0, j = i, st = i + 1;
  const ps: string[] = [];
  let q: string | null = null;
  while (j < s.length) {
    const c = s[j];
    if (q) {
      if (c === "\\") j += 1;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'" || c === "`") q = c;
    else if ("([{".includes(c)) d += 1;
    else if (")]}".includes(c)) {
      d -= 1;
      if (d === 0) { ps.push(s.slice(st, j)); break; }
    } else if (c === "," && d === 1) { ps.push(s.slice(st, j)); st = j + 1; }
    j += 1;
  }
  const ks = new Set<string>();
  for (const p of ps) {
    if (p.trim()) {
      const m = p.match(/^\s*([A-Za-z_]\w*)\s*(?::|$)/);
      if (!m) return null;
      ks.add(m[1]);
    }
  }
  return ks;
}
test("**門の文の表: 門が引く項目はすべて表に在り、日本語と英語の対で、埋める値の名前がそろう**", () => {
  const bad: unknown[] = [];
  let calls = 0, ts = 0;
  for (const f of pyHooks()) bad.push([f, "Python の門（_text の呼び出しはこの試験では読めない）"]);
  //   The gates taken in from maynae (vendor/) speak from maynae's own data/gate_messages.json, so they are checked against it.
  //   maynae's public tests do not check this table (2026-12-03), so vicara does /
  //   取り込んだ門（vendor/）は maynae の data/gate_messages.json から話すので、その表と突き合わせる。maynae の公開の試験はこの表を見ていない（2026-12-03）ので vicara が見る
  const VEN = join(PLUGIN, "vendor", "maynae");
  const VEN_TABLE = JSON.parse(read(join(VEN, "data", "gate_messages.json"))) as Record<string, unknown>;
  const srcs: [string, string, Record<string, unknown>][] = [
    ...readdirSync(HOOKS).filter((x) => x.endsWith(".mts")).sort().map((f): [string, string, Record<string, unknown>] => [f, join(HOOKS, f), MSG_TABLE]),
    ...readdirSync(join(VEN, "hooks")).filter((x) => x.endsWith(".mts")).sort().map((f): [string, string, Record<string, unknown>] => ["vendor/" + f, join(VEN, "hooks", f), VEN_TABLE]),
  ];
  for (const [f, path, table] of srcs) {
    const s = read(path);
    for (const m of s.matchAll(/(?<![\w.$])text\(\s*"([^"]+)"\s*(,\s*\{|\))/g)) {
      const k = m[1];
      const kw = m[2] === ")" ? new Set<string>() : mtKeys(s, (m.index ?? 0) + m[0].length - 1);
      calls += 1; ts += 1;
      const e = table[k] as Row | undefined;
      if (!e || typeof e !== "object" || typeof e.ja !== "string" || typeof e.en !== "string") bad.push([f, k, "表に無いか、対がそろわない"]);
      else if (kw === null || !(sameSet(phs(e.ja), phs(e.en)) && sameSet(phs(e.ja), kw))) bad.push([f, k, [...(kw ?? [])].sort(), [...phs(e.ja)].sort(), [...phs(e.en)].sort()]);
    }
  }
  assert.ok(calls >= 6 && ts >= 20 && bad.length === 0, `呼び出し ${calls} か所（6 以上のはず）・うち TS ${ts} か所（20 以上のはず）／ 食い違い: ${JSON.stringify(bad)}`);
});

// ---- **門の文の表: 門が引く項目は日本語と英語の対で、英語なら英語の文を出し、落ちたときの文も表を通す**（表の部品が無い写しでも、落ちたときは元の日本語で閉じる）（2026-10-25、多言語化の段 1）
//   The crash wording comes from close() of lib/gate.mts: import it in a child and call close for PreToolUse and Stop /
//   落ちたときの文は lib/gate.mts の close が出す。子で読み込んで PreToolUse と Stop で呼ぶ
const CR_CODE = "const g = await import(process.argv[1]); const out = [];"
  + " const w = process.stdout.write.bind(process.stdout);"
  + " process.stdout.write = (x) => { out.push(JSON.parse(String(x))); return true; };"
  + " g.close(\"PreToolUse\", \"TAIL\", \"\", false); g.close(\"Stop\", \"TAIL\", \"\", false); process.stdout.write = w;"
  + " console.log(JSON.stringify([out[0].hookSpecificOutput.permissionDecisionReason, out[1].reason]));";
const LANG_KEYS = ["MAYNAE_LANG", "LC_ALL", "LC_MESSAGES", "LANG"];
function nodeGate(code: string, env: Record<string, string>, lib = join(HOOKS, "lib")): string[] {
  const e: NodeJS.ProcessEnv = { ...process.env };
  for (const k of LANG_KEYS) delete e[k];
  Object.assign(e, env);
  const r = spawnSync("node", ["--input-type=module", "-e", code, pathToFileURL(join(lib, "gate.mts")).href],
    { env: e, encoding: "utf-8", timeout: 60_000, input: "" });
  try { return JSON.parse(r.stdout ?? "") as string[]; } catch { return ["crash", (r.stderr ?? "").slice(-200)]; }
}
/** A copy of lib/gate.mts without the table (table === null) or with a broken table / 表の無い写し（null）か、壊れた表の写し */
function gateCopy(table: string | null): string {
  const d = tmp("ratchet-cr-");
  mkdirSync(join(d, "hooks", "lib"), { recursive: true });
  copyFileSync(join(HOOKS, "lib", "gate.mts"), join(d, "hooks", "lib", "gate.mts"));
  if (table !== null) write(join(d, "data", "gate_messages.json"), table);
  return join(d, "hooks", "lib");
}
test("**門の文の表: 門が引く項目は日本語と英語の対で、英語なら英語の文を出し、落ちたときの文も表を通す**（表の部品が無い写しでも、落ちたときは元の日本語で閉じる）", () => {
  const en = nodeGate(CR_CODE, { MAYNAE_LANG: "en" });
  const ja = nodeGate(CR_CODE, { MAYNAE_LANG: "ja" });
  const bare = nodeGate(CR_CODE, { MAYNAE_LANG: "en" }, gateCopy(null));
  const broken = nodeGate(CR_CODE, { MAYNAE_LANG: "en" }, gateCopy("{"));
  assert.ok(en[0].startsWith("**A hook in this layer crashed.**") && en[0].includes("TAIL") && en[1].includes("TAIL") && en[0] !== en[1]
    && ja[0].startsWith("**この層のフックが落ちた。**") && ja[0].includes("拒否する") && ja[1].includes("差し戻す")
    && bare[0].includes("拒否する") && bare[0].includes("TAIL") && bare[1].includes("差し戻す")
    && broken[0].includes("拒否する") && broken[0].includes("TAIL") && broken[1].includes("差し戻す"),
  `英語=${JSON.stringify(en)} ／ 日本語=${JSON.stringify(ja)} ／ 部品なし=${JSON.stringify(bare)} ／ 表が壊れた=${JSON.stringify(broken)}`);
});

// ---- **門の文の部品: 言語を MAYNAE_LANG → LANG → 英語で選び、値を埋め、表が読めなくても文を返す**（2026-10-02）
const MS_CODE = "const g = await import(process.argv[1]);"
  + " console.log(JSON.stringify([g.lang(), g.text(\"anchor-guard.anchor_edit\", { file: \"FILE\" })]));";
test("**門の文の部品: 言語を MAYNAE_LANG → LANG → 英語で選び、値を埋め、表が読めなくても文を返す**", () => {
  const got: Record<string, string[]> = {
    "ja-wins": nodeGate(MS_CODE, { MAYNAE_LANG: "ja", LANG: "en_US.UTF-8" }),
    "en-wins": nodeGate(MS_CODE, { MAYNAE_LANG: "en", LANG: "ja_JP.UTF-8" }),
    lang: nodeGate(MS_CODE, { LANG: "ja_JP.UTF-8" }),
    "lc-all": nodeGate(MS_CODE, { LC_ALL: "C", LANG: "ja_JP.UTF-8" }),
    none: nodeGate(MS_CODE, {}),
    "no-table": nodeGate(MS_CODE, { MAYNAE_LANG: "ja" }, gateCopy(null)),
  };
  const want: Record<string, string> = { "ja-wins": "ja", "en-wins": "en", lang: "ja", "lc-all": "en", none: "en", "no-table": "ja" };
  const ng = Object.keys(want).filter((k) => got[k][0] !== want[k]);
  const msJa = got["ja-wins"][1] ?? "", msEn = got["en-wins"][1] ?? "", msNt = got["no-table"][1] ?? "";
  assert.ok(ng.length === 0 && msJa.includes("FILE") && msEn.includes("FILE") && !(msJa + msEn).includes("{{")
    && msJa.startsWith("**錨の file") && msEn.startsWith("**You are about")
    && msNt.includes("data/gate_messages.json") && msNt.includes("anchor-guard.anchor_edit"),
  `言語の食い違い: ${JSON.stringify(ng)} ／ 日本語の頭: ${JSON.stringify(msJa.slice(0, 40))} ／ 英語の頭: ${JSON.stringify(msEn.slice(0, 40))} ／ 表なし: ${JSON.stringify(msNt.slice(0, 80))}`);
});

// ---- **門の文の表: vicara の表の鍵は、どれも vicara 側の門と部品が読む**（2026-12-05）
//   The gates taken in speak from maynae's table, so a copy of their keys left here is read by no one and goes stale unseen
//   (142 such keys were removed on 2026-12-05). A key counts as read when vicara's hooks/*.mts or hooks/lib/*.mts writes it in
//   quotes, or builds it as text(`prefix${...}`). Not read: scripts outside hooks/ (none read this table on 12-05) /
//   取り込んだ門は maynae の表から話すので、その鍵の写しをここに残すと誰も読まないまま古くなる（2026-12-05 に 142 個を消した）。
//   vicara の hooks/*.mts・hooks/lib/*.mts が引用符で書くか、text(`頭${…}`) で組み立てれば「読む」に数える。hooks/ の外は見ない（12-05 に読む物は無かった）
test("**門の文の表: vicara の表の鍵は、どれも vicara 側の門と部品が読む**（取り込んだ門の写しを残さない）", () => {
  const src = [HOOKS, join(HOOKS, "lib")].flatMap((d) => readdirSync(d).filter((x) => x.endsWith(".mts")).map((f) => read(join(d, f)))).join("\n");
  const heads = [...src.matchAll(/(?<![\w.$])text\(\s*`([^`$]+)\$\{/g)].map((m) => m[1]);
  const keys = Object.keys(MSG_TABLE).filter((k) => !k.startsWith("_"));
  const unread = keys.filter((k) => !src.includes(`"${k}"`) && !heads.some((h) => k.startsWith(h)));
  assert.ok(keys.length >= 20 && heads.length >= 1 && unread.length === 0, `鍵 ${keys.length} 個・組み立ての頭 ${heads.length} 個 ／ 誰も読まない鍵: ${JSON.stringify(unread)}`);
});

// ---- **門の文の表: 英語の文に、日本語の文字が混ざっていない**（2026-10-02、英語の併用 その 2c-2）
//   Scope: the table's texts only; the values a gate builds and passes are not read (TODO 2c-5) / 範囲は表の文だけ。門のコードが組み立てて渡す値は見ていない
test("**門の文の表: 英語の文に、日本語の文字が混ざっていない**", () => {
  const jp = /[　-〿぀-ヿ㐀-鿿！-～]/g;
  const ens: [string, string][] = [];
  for (const [k, e] of [...Object.entries(MSG_TABLE), ...Object.entries(VEN_MSG_TABLE)]) {
    if (k.startsWith("_") || !e || typeof e !== "object" || Array.isArray(e)) continue;
    const v = (e as Row).en;
    if (typeof v === "string") ens.push([k, v]);
    else for (const x of Object.values((v as Row) ?? {})) if (typeof x === "string") ens.push([k, x]);
  }
  const bad = ens.filter(([, v]) => (v.match(jp) ?? []).length).map(([k, v]) => [k, (v.match(jp) ?? []).slice(0, 4)]);
  assert.ok(ens.length >= 20 && bad.length === 0, `英語の文 ${ens.length} 本（20 本以上のはず）／ 日本語の文字が入っている: ${JSON.stringify(bad)}`);
});

// ---- **門の文の表: 埋める値の名前に key を使わない（手伝いの引数とぶつかって門が落ちる）**（2026-10-02、英語の併用 その 2c-3）
//   Python's _text(key, **vals) took a value named key as a second "key" (TypeError, and a crash closes). The contract test read only the
//   Python gates; with 0 of them since 2026-11-09 it read nothing and was always green. Now: a Python gate passing key= is still red (by
//   its spelling), and the TS part must keep the values in their own object (text(key, vals)), the form in which a value named key cannot
//   collide with the key argument / Python の _text(key, **vals) は key という名の値で TypeError になり門が落ちた。契約試験は Python の門だけを読み、
//   2026-11-09 から 0 本で何も読まずにいつも緑だった。いまは: Python の門が key= を渡せば（綴りで）赤、TS の部品は値を別の object で受け取る形
//   （text(key, vals)）を保つこと。この形なら key という名の値が引数とぶつからない
test("**門の文の表: 埋める値の名前に key を使わない（手伝いの引数とぶつかって門が落ちる）**", () => {
  const bad: string[] = [];
  for (const f of pyHooks()) {
    const s = read(join(HOOKS, f));
    for (const m of s.matchAll(/(?<![\w.])_text\(([^()]*)\)/g)) if (/(?:^|,)\s*key\s*=/.test(m[1])) bad.push(`${f}:${s.slice(0, m.index).split("\n").length}`);
  }
  const gate = read(join(HOOKS, "lib", "gate.mts"));
  assert.ok(/export function text\(key: string, vals: Record<string, unknown> = \{\}\)/.test(gate), "lib/gate.mts の text が値を別の object で受け取っていない");
  assert.deepEqual(bad, [], `key を渡している呼び出し: ${JSON.stringify(bad)}`);
});

// ---- **約束カードの origin.commit は、いまの履歴に在る**（2026-10-15、オーナーさんの allow PROMISE で 16 枚を直した）
//   A rebase renames commits and leaves a card's origin pointing at a commit not in history (16 cards from 10-08 to 10-15). Only the cards
//   of this repo (repo "ratchet") / 載せ直しで commit の名前が変わると、カードの origin が履歴に無い commit を指したまま本線に入る。この repo のカードだけ
//   The public snapshot carries no history; the cards' commits live in the private repo (2026-12-16) / 公開の写しは履歴を持たない。カードの commit は非公開の repo に在る
test("**約束カードの origin.commit は、いまの履歴に在る**（載せ直しで commit の名前が変わったら、カードの origin も直す）", (t) => {
  if (skipInSnapshot(t, REPO)) return;
  const hist = git(REPO, ["rev-list", "HEAD"]);
  const all = hist.status === 0 ? (hist.stdout ?? "").split(/\s+/).filter(Boolean) : [];
  const bad = Object.entries(PROMISES).filter(([k, v]) => k.startsWith("PRM-") && v && typeof v === "object"
    && ((v as Row).origin as Row | undefined)?.repo === "ratchet"
    && !all.some((h) => h.startsWith(String(((v as Row).origin as Row)?.commit || "-")))).map(([k]) => k).sort();
  assert.ok(all.length > 0 && bad.length === 0, `履歴=${all.length} 本 ／ 履歴に無い origin=${JSON.stringify(bad.slice(0, 10))}${bad.length > 10 ? "…" : ""}`);
});

// ---- **設計書と約束カードがつながっている**（2026-10-08、S4）
//   Two directions. (1) design → cards: a ○ item is pointed to by an active card; △ and × items name the step that implements them; a ×
//   item pointed to by an active card has a stale state. (2) cards → design: every active card has spec, the numbers are in the table and
//   each item has a section heading (### 〔D-xx〕) in its chapter / 2 つの向き。① 設計書 → カード ② カード → 設計書。節は見出しの行で数える
const DS_DIR = join(REPO, "docs", "design");
const dsIdx = read(join(DS_DIR, "00_index.md"));
const dsRows = new Map([...dsIdx.matchAll(/^\| (D-\d+) \| [^|\n]+ \| (\d\d) \| [^|\n]+ \| ([○△×])[^|\n]* \| ([^|\n]*) \|$/gm)]
  .map((m) => [m[1], { ch: m[2], st: m[3], step: m[4].trim() }] as const));
const dsLines = [...dsIdx.matchAll(/^\| D-\d+ \|/gm)].length;
const activeCards = Object.entries(CARDS).filter(([, v]) => v.state === "active");
test("**設計書と約束カード: 実装済み（○）の項目は現役の約束カードが指し、一部（△）・未実装（×）の項目は実装する段を書く**（× なのにカードが指せば、状態の欄が古い）", () => {
  const by = new Map<string, string[]>();
  for (const [k, v] of activeCards) for (const x of (v.spec as string[] | undefined) ?? []) by.set(x, [...(by.get(x) ?? []), k]);
  const gap = [...dsRows].filter(([d, r]) => (r.st === "○" && !by.get(d)?.length) || (r.st !== "○" && ["", "―"].includes(r.step))
    || (r.st === "×" && by.get(d)?.length)).map(([d, r]) => `${d}（${r.st}）`).sort();
  assert.ok(dsRows.size > 0 && dsRows.size === dsLines && gap.length === 0,
    `対応表の行 ${dsLines} ／ 読めた行 ${dsRows.size} ／ 食い違う項目（○ でカードが無い・△× で段が無い・× でカードが指す）=${JSON.stringify(gap)}`);
});
test("**設計書と約束カード: 現役の約束カードはどれも設計書の項目（spec）を指し、指す番号は対応表に在り、項目は章に節を持つ**（設計書に無い約束を実装が持たない）", () => {
  const files = new Map<string, string>();
  for (const f of readdirSync(DS_DIR).sort()) if (/^\d\d_[^/]+\.md$/.test(f)) files.set(f.slice(0, 2), f);
  const nosec = [...dsRows].filter(([d, r]) => !files.has(r.ch)
    || !new RegExp(`^#{2,4} 〔${d}〕`, "m").test(read(join(DS_DIR, files.get(r.ch)!)))).map(([d]) => d).sort();
  const nospec = activeCards.filter(([, v]) => !((v.spec as unknown[] | undefined)?.length)).map(([k]) => k).sort();
  const unknown = Object.entries(CARDS).flatMap(([k, v]) => ((v.spec as string[] | undefined) ?? []).filter((x) => !dsRows.has(x)).map((x) => `${k}→${x}`)).sort();
  assert.ok(dsRows.size > 0 && !nospec.length && !unknown.length && !nosec.length,
    `spec の無い現役のカード=${JSON.stringify(nospec.slice(0, 5))} ／ 対応表に無い番号=${JSON.stringify(unknown.slice(0, 5))} ／ 章に節の無い項目=${JSON.stringify(nosec)}`);
});
//   The text of the requirements the cards point to sits beside the ledger (2026-12-15: requirement and promise texts live in each repo).
//   It holds exactly the numbers some card names, each with text, ja and source / カードが指す要件の本文を台帳の隣に置く（2026-12-15、
//   要件・約束の文は各 repo）。どれかのカードが指す番号をちょうど持ち、どれも text・ja・source を持つ
test("**要件の本文: requirements.json は約束カードが指す番号をちょうど持ち、どれも英語・日本語・出どころを持つ**（番号だけで本文の無い要件を残さない）", () => {
  const req = JSON.parse(read(join(REPO, ".vicara", "ledger", "requirements.json"))) as Record<string, Row>;
  const used = [...new Set(Object.values(CARDS).flatMap((v) => (v.spec as string[] | undefined) ?? []))].sort();
  const have = Object.keys(req).sort();
  const empty = have.filter((d) => ["text", "ja", "source"].some((f) => !String(req[d]?.[f] ?? "").trim()));
  const notInTable = have.filter((d) => !dsRows.has(d));
  assert.ok(used.length > 0 && JSON.stringify(used) === JSON.stringify(have) && !empty.length && !notInTable.length,
    `本文の無い番号=${JSON.stringify(used.filter((d) => !req[d]))} ／ どのカードも指さない番号=${JSON.stringify(have.filter((d) => !used.includes(d)))} ／ 欄の欠けた番号=${JSON.stringify(empty)} ／ 対応表に無い番号=${JSON.stringify(notInTable)}`);
});

// ---- **強制点の一覧（ratchet の言葉の点 ＋ 製品ごとの結び付け）が、配線・実装とそろっている**（2026-09-29）
//   PostToolUseFailure was not wired, so no after-tool gate ran on a failed command. The list is promise data: every kind is "use / do not use
//   (why)" / PostToolUseFailure を配線しておらず、失敗した命令に道具の後の門が 1 本も掛かっていなかった。一覧を約束のデータにし、どの種類も振り分ける
const HP = JSON.parse(read(join(REPO, "packages", "core", "promises", "hook_points.json"))) as Row;
const hpPts = new Set(((HP.points as Row[] | undefined) ?? []).map((x) => String(x.id)));
const hpCc = (((HP.bindings as Row | undefined) ?? {}).claude_code as Row[] | undefined) ?? [];
const HP_USE = ["使う（今）", "使う（足す）"];
test("**強制点の一覧: 公式のフックの種類は、どれも「使う／使わない」に振り分けてあり、使わないものは理由、足したものは証拠を持つ**", () => {
  const bad = hpCc.filter((x) => ![...HP_USE, "使わない"].includes(String(x.state))
    || (x.state === "使わない" && !String(x.why ?? "").trim())
    || (x.state === "使う（足す）" && ["", "—"].includes(String(x.evidence || "—")))
    || (HP_USE.includes(String(x.state)) && !hpPts.has(String(x.point)))).map((x) => x.event);
  assert.ok(hpCc.length >= 30 && bad.length === 0 && new Set(hpCc.map((x) => x.event)).size === hpCc.length, `種類 ${hpCc.length} ／ 形の欠けた種類=${JSON.stringify(bad)}`);
});
test("**強制点の一覧: 「使う」種類はすべて配線されていて、配線した種類はすべて一覧に載っている**（一覧と hooks.json が食い違わない）", () => {
  const wired = new Set(Object.keys((JSON.parse(read(join(HOOKS, "hooks.json"))).hooks ?? {}) as Row));
  const used = hpCc.filter((x) => HP_USE.includes(String(x.state))).map((x) => String(x.event));
  const known = new Set(hpCc.map((x) => String(x.event)));
  const noWire = used.filter((e) => !wired.has(e)).sort();
  const unlisted = [...wired].filter((e) => !known.has(e)).sort();
  assert.ok(noWire.length === 0 && unlisted.length === 0, `使うのに配線が無い=${JSON.stringify(noWire)} ／ 一覧に無い配線=${JSON.stringify(unlisted)}`);
});
test("**強制点の一覧: qm の結び付けは、どの点にも状態（ある／口を足せば可能／要調査／実現できない）を持つ**（qm でも実装できるかを点ごとに言う）", () => {
  const qm = new Map((((HP.bindings as Row | undefined) ?? {}).qm as Row[] | undefined ?? []).map((x) => [String(x.point), String(x.state)] as const));
  const noState = [...hpPts].filter((p) => !qm.has(p)).sort();
  const extra = [...qm.keys()].filter((p) => !hpPts.has(p)).sort();
  assert.ok(noState.length === 0 && extra.length === 0 && [...qm.values()].every((v) => ["ある", "口を足せば可能", "要調査", "実現できない"].includes(v)),
    `状態の無い点=${JSON.stringify(noState)} ／ 点に無い結び付け=${JSON.stringify(extra)}`);
});
//   The translation at work: a PostToolUseFailure of the shape taken in the experiment, given to the entry, runs the after-tool gate
//   (cut-note); the note comes back under PostToolUseFailure and the ledger keeps the original event and "translated". Then a failed Agent:
//   only gates marked on_failure run (peer-guard would count the unread result as reconciled) /
//   実験で取った形の PostToolUseFailure を入口に渡すと、道具の後の門（切る道具の注記）が走り、注記が PostToolUseFailure の名前で返り、台帳には元の出来事の
//   名前と translated が残る。続けて突き合わせ役（Agent）の失敗を渡し、印（on_failure）の無い門の行が増えないこと
const hpProbe = once(() => {
  const d = tmp("ratchet-hp-");
  const lg = join(d, "g.jsonl");
  const env = isolated(tmp("ratchet-hps-"), { MAYNAE_STATE_DIR: d, MAYNAE_GUARD_LOG: lg });
  const r = hook(join(HOOKS, ENTRY), { hook_event_name: "PostToolUseFailure", tool_name: "Bash", session_id: TEST_SID + "hp-probe", cwd: d,
    tool_input: { command: "ls zz_missing_qq | cut -c1-5", description: "probe" },
    error: "Exit code 1\nls: zz_missing_qq: No such file or directory", is_interrupt: false }, env);
  let o: Row = {};
  try { o = ((JSON.parse(r.stdout || "{}") as Row).hookSpecificOutput ?? {}) as Row; } catch { o = {}; }
  const first = rowsOf(lg);
  const r2 = hook(join(HOOKS, ENTRY), { hook_event_name: "PostToolUseFailure", tool_name: "Agent", session_id: TEST_SID + "hp-probe", cwd: d,
    tool_input: { subagent_type: "clusterer", prompt: "<<<TASK x TASK>>>" }, error: "Agent failed", is_interrupt: false }, env);
  const afterRows = rowsOf(lg).slice(first.length);
  return { r, o, first, r2, afterRows };
});
//   Strengthened: the second call ran (rc 0 and the entry wrote its row) and nothing crashed; an entry that did not run left no row and was
//   green / 強めた: 2 回目が走ったこと（終了値 0 で入口が行を書いた）と、どちらも落ちていないこと（走らなかった入口は行を残さず緑だった）
test("**強制点: 道具が失敗した回は、「失敗にも当てる」印の付いた門にしか配らない**（成功を前提にした門に失敗を渡さない）", () => {
  const p = hpProbe();
  const leak = [...new Set(p.afterRows.map((x) => String(x.hook)))].filter((h) => !["dispatch", "cut-note", "ledger-watch"].includes(h)).sort();
  assert.ok(leak.length === 0 && p.r2.status === 0 && p.afterRows.some((x) => x.hook === "dispatch") && crashRows([...p.first, ...p.afterRows]).length === 0,
    `失敗の回に走った印の無い門=${JSON.stringify(leak)} ／ rc=${p.r2.status} ／ 2 回目の行=${JSON.stringify(p.afterRows.map((x) => [x.hook, x.rule]))}`);
});
test("**強制点: 道具が失敗した（PostToolUseFailure）ときも、道具の後の門が走り、注記が元の出来事の名前で返る**", () => {
  const p = hpProbe();
  const disp = p.first.filter((x) => x.hook === "dispatch");
  const cut = p.first.filter((x) => x.hook === "cut-note");
  assert.ok(p.r.status === 0 && p.o.hookEventName === "PostToolUseFailure" && String(p.o.additionalContext ?? "").trim()
    && disp.some((x) => x.event === "PostToolUseFailure" && x.rule === "translated")
    && cut.length > 0 && cut.every((x) => x.event === "PostToolUseFailure"),
  `rc=${p.r.status} ／ 出力=${p.r.stdout.slice(0, 160)} ／ 入口の台帳=${JSON.stringify(disp.map((x) => [x.event, x.rule]))} ／ cut-note の台帳の出来事=${JSON.stringify(cut.map((x) => x.event))}`);
});

// ---- **強制点: SessionStart に条10 の基準を置く**（2026-09-29。条10 の本体の検査は test_wiring.ts の K-30）
/** The baseline is set at SessionStart: at_start runs at the start and at_stop at the end of the turn; does Stop block? prev is a baseline
 *  from before the start (null: none) (the contract test's _vm_start) / 会話の始めに基準を置く。始めに at_start、ターンの終わりに at_stop が走っていたとして、
 *  Stop が止めるかを返す。prev は始めより前から在る基準（null は無し） */
function vmStart(source: string, prev: unknown[] | null, atStart: string, atStop: string) {
  const d = tmp("ratchet-vm-");
  const p = join(d, "vm", "T-vmS_.json");
  if (prev !== null) write(p, JSON.stringify(prev));
  const lg = join(d, "g.jsonl");
  const env = isolated(tmp("ratchet-vms-"), { MAYNAE_STATE_DIR: d, MAYNAE_GUARD_LOG: lg });
  const r0 = hook(GUARD, { hook_event_name: "SessionStart", source, session_id: "T-vmS", cwd: REPO }, { ...env, MAYNAE_VM_FAKE: atStart });
  const placed = existsSync(p);
  const r = hook(GUARD, { hook_event_name: "Stop", stop_hook_active: false, session_id: "T-vmS", cwd: REPO, last_assistant_message: "" },
    { ...env, MAYNAE_VM_FAKE: atStop });
  const rows = rowsOf(lg);
  return { blocked: r.stdout.includes("block"), dec: rows.map(oldName), startOut: r0.stdout + r0.stderr, placed, crashed: crashRows(rows).length };
}
//   The first turn is seen too: when the baseline was set at the first Stop, what the first turn started went into the baseline /
//   最初のターンも見る。基準を最初の Stop で置いていた頃は、最初のターンで起こしたものが基準に入り、見えなかった
const vsFirst = once(() => vmStart("startup", null, "ratchet-test-a", "ratchet-test-a,ratchet-test-b"));
//   Strengthened (all five): no crash row (a crash at Stop blocks too) / 強めた（5 本とも）: 落ちた行が無いこと（Stop で落ちても block を出す）
test("K-30: **会話の始めに基準を置くので、最初のターンで起こしたものも止める**", () => {
  const v = vsFirst();
  assert.ok(v.blocked && v.dec.includes("vm_baseline") && !v.crashed, `止めた=${v.blocked} 台帳=${JSON.stringify(v.dec)}`);
});
test("K-30: **始めから走っていたものだけなら、最初のターンでも止めない**", () => {
  const v = vmStart("startup", null, "ratchet-test-a", "ratchet-test-a");
  assert.ok(!v.blocked && !v.crashed, JSON.stringify(v));
});
//   Strengthened: SessionStart did place the baseline file (it said nothing and wrote nothing, and was green) /
//   強めた: SessionStart が基準の file を置いたこと（何も出さず何も書かなくても緑だった）
test("K-30: **会話の始めでは何も出さない**（止めない。基準を置くだけ）", () => {
  const v = vsFirst();
  assert.ok(!v.startOut.trim() && v.placed && !v.crashed, `出力=${JSON.stringify(v.startOut.slice(0, 200))} 基準を置いた=${v.placed}`);
});
//   At compact the baseline is kept (compact happens mid-turn); at startup and resume it is set again /
//   要約の回は在る基準を残す（要約はターンの途中でも起きる）。起動・再開の回は上書きする
test("K-30: **要約の回は在る基準を残す**（ターンの途中で起こしたものを基準に入れない）", () => {
  const v = vmStart("compact", [], "ratchet-test-a", "ratchet-test-a");
  assert.ok(v.blocked && !v.crashed, JSON.stringify(v));
});
test("K-30: **再開の回は基準を置き直す**（会話の外で起こしたものを、次の Stop で咎めない）", () => {
  const v = vmStart("resume", [], "ratchet-test-a", "ratchet-test-a");
  assert.ok(!v.blocked && !v.crashed, JSON.stringify(v));
});

// ---- **OSS に出さない物の印と、OSS 側の木に混ざらない検査**（2026-10-19）
//   The mark: in SKILL.md a frontmatter line, in other files a note within the first 5 lines (in JSON the value of "_note"). How to write it:
//   skill-ops docs/04_distribution_hygiene.md ⑦. The mark's word is built from two pieces here, so this file does not carry it whole /
//   印: スキルは SKILL.md の frontmatter の行、ほかの file は先頭 5 行の中の註。書き方は skill-ops の docs/04_distribution_hygiene.md の ⑦。
//   印の字はここでは 2 つに分けて組み立てる（この file が印の字をそのまま持たないように）
const PV_MARK = "maynae-" + "private";
const PV_FM = new RegExp(`^[ \\t]*${PV_MARK}[ \\t]*:[ \\t]*(["']?)true\\1[ \\t]*$`, "mi");
const PV_NOTE = new RegExp(`^\\s*(?:#|//|/\\*|\\*|<!--|--|;|"[^"]*"\\s*:\\s*")\\s*${PV_MARK}\\s*:\\s*(?:\\\\?["']?)true\\b`, "i");
const PV_FMRE = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
/** The head 64KiB before reading the mark: leading BOMs off, CRLF and CR to LF; null when unreadable (the contract test's _pv_text) /
 *  印を読む前の頭の 64KiB。先頭の BOM を外し、CRLF と CR を LF にそろえる。読めなければ null */
function pvText(path: string): string | null {
  let t: string;
  try {
    const fd = openSync(path, "r");
    try { const b = Buffer.alloc(65536); const n = readSync(fd, b, 0, 65536, 0); t = b.subarray(0, n).toString("utf-8"); } finally { closeSync(fd); }
  } catch { return null; }
  t = t.replace(/^﻿+/, "");
  return t.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}
/** Whether the file carries the mark: SKILL.md reads only its frontmatter lines, others only the notes of the first 5 lines /
 *  印が付いているか。SKILL.md は frontmatter の行だけ、ほかは先頭 5 行の中の註だけを読む（本文の言及は印でない） */
function privateMark(path: string): boolean {
  const h = pvText(path);
  if (h === null) return false;
  if (basename(path) === "SKILL.md") {
    const m = h.match(PV_FMRE);
    return Boolean(m && PV_FM.test(m[1]));
  }
  return h.split("\n").slice(0, 5).some((l) => PV_NOTE.test(l));
}
/** A drift of the mark: the reading area holds the word (any case) but privateMark is false; the writer meant a mark, so it is not silently
 *  "no mark" (the contract test's _pv_drift) / 印の揺れ: 印を読む範囲に印の字を含むのに privateMark が偽。書いた人は印のつもりなので、黙って「印なし」にしない */
function pvDrift(path: string): boolean {
  const h = pvText(path);
  if (h === null || privateMark(path)) return false;
  const m = basename(path) === "SKILL.md" ? h.match(PV_FMRE) : null;
  const area = m ? m[1] : h.split("\n").slice(0, 5).join("\n");
  return area.toLowerCase().includes(PV_MARK);
}
//   Files whose job is to talk about the mark at their head (the canonical how-to) are out of the drift check /
//   印に触れる文章を先頭に持つのが仕事の file は揺れの検査から外す
const PV_DRIFT_SKIP = ["plugins/vicara/skills/skill-ops/docs/04_distribution_hygiene.md"];
/** Every file under a made-up tree (the negative controls), .git left out / 作り物の木の file の一覧（.git を外す） */
function pvFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === ".git") continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p); else out.push(relative(root, p));
    }
  };
  walk(root);
  return out.sort();
}
//   A folder shipped as a whole to nobody (2026-11-09): under it, a file without a mark is still not shipped; red when the OSS side has a
//   folder of that name or a file of the same content. File names are not compared (README.md is on both sides) /
//   置き場ごと出さない dir: この dir の下は印が無くても出さない物と読む。OSS 側に同じ名の dir が在るか・中身が同じ file が在れば赤。file 名では突き合わせない
const PV_DIRS = ["vicara"];
const pvPlaced = (p: string): boolean => PV_DIRS.includes(p.split(sep).join("/").split("/", 1)[0]);
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
/** The contract test's frontmatter(): a strict "---\n…\n---\n" head, key: value lines not starting with a space / 契約試験の frontmatter() */
function frontmatter(path: string): Record<string, string> | null {
  const m = read(path).match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const fm: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    if (line.includes(":") && !line.startsWith(" ")) { const i = line.indexOf(":"); fm[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return fm;
}
const pyStrip = (s: string): string => s.replace(/^\s+|\s+$/g, "");
type Verdict = { ok: boolean; seen: boolean; marked: string[]; leaks: [string, string][] };
/** (green, seen, files not shipped, leaks): files not shipped = marked files + files under PV_DIRS; leaks = (kind, OSS path). Without an
 *  OSS tree it is green but "not seen" (the contract test's _pv_verdict) / (緑か, 見たか, 出さない file, 写り込み)。OSS 側の木が無ければ緑だが「見ていない」 */
function pvVerdict(dev: string, oss: string, files: string[] | null = null): Verdict {
  const all = files ?? pvFiles(dev);
  const placed = all.filter(pvPlaced);
  const marked = all.filter((p) => !pvPlaced(p) && privateMark(join(dev, p)));
  if (!(existsSync(oss) && statSync(oss).isDirectory())) return { ok: true, seen: false, marked: [...marked, ...placed].sort(), leaks: [] };
  const dirs = new Set<string>(), names = new Set<string>(), fmn = new Set<string>(), shas = new Set<string>();
  for (const p of placed) {
    //   The public overlay is decided public (its LICENSE is the same MIT text as maynae's; site/requirements.txt has the same bytes as
    //   maynae's site). Narrowing this to LICENSE alone (second review S3) turned it red on site/requirements.txt, so the whole overlay stays /
    //   公開の上書きの file は公開と決めた物（LICENSE は maynae と同じ MIT の文。site/requirements.txt は maynae の site と同じ中身）。LICENSE だけに
    //   絞る（2 巡目の査読 S3）と site/requirements.txt で赤になったので、置き場全体のまま
    if (p.split(sep).join("/").startsWith("vicara/oss/public-overlay/")) continue;
    const full = join(dev, p);
    try { if (statSync(full).isFile()) shas.add(sha(readFileSync(full))); } catch { /* not a file */ }
  }
  for (const p of marked) {
    const full = join(dev, p);
    if (basename(p) === "SKILL.md") {
      dirs.add(basename(dirname(p)));
      const fm = frontmatter(full);
      if (fm && fm.name) fmn.add(fm.name);
    } else names.add(basename(p));
    shas.add(sha(readFileSync(full)));
  }
  const leaks: [string, string][] = PV_DIRS.filter((x) => existsSync(join(oss, x))).map((x) => ["置き場", x]);
  const walk = (d: string): void => {
    const rel = relative(oss, d);
    const ents = readdirSync(d, { withFileTypes: true }).filter((e) => e.name !== ".git");
    const isDir = (e: { name: string; isDirectory(): boolean; isSymbolicLink(): boolean }): boolean => {
      if (e.isDirectory()) return true;
      if (e.isSymbolicLink()) { try { return statSync(join(d, e.name)).isDirectory(); } catch { return false; } }
      return false;
    };
    const ds = ents.filter(isDir), fs = ents.filter((e) => !isDir(e));
    for (const e of ds) if (dirs.has(e.name)) leaks.push(["名前", normalize(join(rel, e.name))]);
    for (const e of fs) {
      const r = normalize(join(rel, e.name));
      let b: Buffer;
      try { b = readFileSync(join(d, e.name)); } catch { continue; }
      if (names.has(e.name)) leaks.push(["名前", r]);
      if (shas.has(sha(b))) leaks.push(["中身", r]);
      if (b.includes(Buffer.from(PV_MARK))) leaks.push(["印の字", r]);
      if (e.name === "SKILL.md" && fmn.size) {
        const m = b.toString("utf-8").replace(/^﻿+/, "").replace(/\r\n/g, "\n").match(PV_FMRE);
        if (m && [...fmn].some((n) => m[1].split("\n").some((l) => new RegExp(`^name:\\s*${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`).test(l)))) leaks.push(["name", r]);
      }
    }
    for (const e of ds) if (!e.isSymbolicLink()) walk(join(d, e.name));
  };
  walk(oss);
  return { ok: leaks.length === 0, seen: true, marked: [...marked, ...placed].sort(), leaks };
}
//   The real dev side: the tracked files, from the one entry tracked() near the top /
//   本物の dev 側は追跡 file（頭の近くの入口 tracked() から取る）
//   The name runs on every tree (green without an OSS tree; "not seen" goes to the diagnostic, N-100) /
//   名前はどの木でも出す（木が無い機械でも同じ名前で緑。見ていないことは添え物で言う。N-100 を避ける）
test("**出願前の印: 印の付いた file が OSS 側の木に写っていない**（スキルの dir 名・file 名・frontmatter の name・sha256 のどれも無く、印の字そのものも無い）", (t) => {
  const v = pvVerdict(REPO, OSS_DIR, tracked());
  if (!v.seen) console.log(`  — [OSS] **OSS 側の木 ${OSS_DIR} が無い。出願前の物の写り込みは見ていない**（MAYNAE_OSS_DIR で差し替える）`);
  t.diagnostic(`印の付いた file ${v.marked.length} 本` + (v.seen ? "" : "・OSS 側の木が無いので見ていない"));
  assert.ok(v.ok, `写り込み: ${JSON.stringify(v.leaks.slice(0, 20))}。**出願前の物は OSS に出さない。OSS 側から消してから版を出す**`);
});
test(`**出願前の印の揺れ: 印を読む範囲に ${PV_MARK} を含むのに、印と読めない file が無い**（SKILL.md は frontmatter、ほかは先頭 5 行。大小は無視）`, (t) => {
  const drifts = tracked().filter((p) => !PV_DRIFT_SKIP.includes(p.split(sep).join("/")) && pvDrift(join(REPO, p)));
  t.diagnostic(`見た file ${tracked().length} 本`);
  //   Strengthened: the tracked list is not empty (an empty list was green) / 強めた: 追跡の一覧が空でないこと（空なら緑だった）
  assert.ok(tracked().length > 0 && drifts.length === 0, `揺れ: ${JSON.stringify(drifts.slice(0, 20))}。**値を true にするか（印のつもりなら）、先頭の言及を 6 行目より後ろへ移す**`);
});
//   Negative controls: a made-up dev side and OSS sides; each kind of leak is red, no leak is green, no tree is "not seen" /
//   陰性対照: 作り物の dev 側と OSS 側。写り込みの種類ごとに赤、写っていなければ緑、木が無ければ「見ていない」
test("**出願前の印（陰性対照）: 作り物の写り込みは種類ごとに赤、写っていなければ緑、OSS 側の木が無ければ緑だが見ていないと返す**（印は SKILL.md の frontmatter と先頭 5 行の註だけ。CRLF・BOM・引用符・大小の揺れは印と読み、読めない揺れは揺れとして挙げる）", () => {
  const T = tmp("private-mark-");
  const dev = join(T, "dev");
  const M = PV_MARK, MU = PV_MARK.toUpperCase(), MC = "Maynae-" + "Private";
  write(join(dev, "skills/mig-tactics/SKILL.md"), `---\nname: mig-tactics\ndescription: x\n${M}: true\n---\n本文\n`);
  write(join(dev, "core/tactic_core.py"), `#!/usr/bin/env python3\n# ${M}: true\nX = 1\n`);
  write(join(dev, "data/tactics.json"), `{\n "_note": "${M}: true",\n "a": 1\n}\n`);
  write(join(dev, "skills/open-skill/SKILL.md"), `---\nname: open-skill\ndescription: x\n---\n${M}: true\n`);   // a body line is not a mark
  write(join(dev, "core/late.py"), `1\n2\n3\n4\n5\n# ${M}: true\n`);                                          // line 6 is not a mark
  write(join(dev, "skills/crlf-skill/SKILL.md"), `---\r\nname: crlf-skill\r\n${MC}: "true"\r\n---\r\n本文\r\n`);
  write(join(dev, "skills/eof-skill/SKILL.md"), `---\nname: eof-skill\n${M}: True\n---`);
  write(join(dev, "core/bom_core.py"), `﻿# ${MU}: true\nX = 1\n`);
  //   A BOM before a SKILL.md's frontmatter: JS's \s matches U+FEFF, so a note line reads the mark with or without pvText's BOM strip;
  //   only the frontmatter's ^--- needs the strip (without this case the mutation that drops the strip stayed green) /
  //   SKILL.md の frontmatter の前の BOM: JS の \s は U+FEFF に当たるので、註の行は BOM を外さなくても印を読む。外すのが効くのは frontmatter の ^--- だけ
  //   （この場合が無いと、外す行を消す変異が緑のままだった）
  write(join(dev, "skills/bom-skill/SKILL.md"), `﻿---\nname: bom-skill\n${M}: true\n---\n本文\n`);
  write(join(dev, "core/yes_core.py"), `# ${MC}: yes\nX = 1\n`);
  write(join(dev, "docs/bare.md"), `# 題\n<!-- ${M} -->\n`);
  write(join(dev, "skills/no-skill/SKILL.md"), `---\nname: no-skill\n${M}: false\n---\n`);
  write(join(dev, "vicara/send/fields.json"), '{"fields": ["tool", "decision"]}\n');   // no mark; not shipped by its folder
  write(join(dev, "vicara/README.md"), "# 受け取り\n");                                 // only the name is the same as OSS
  const cases: Record<string, [Record<string, string>, string[]]> = {
    place: [{ "vicara/x.txt": "z\n" }, ["置き場"]],
    pcopy: [{ "lib/fields.json": '{"fields": ["tool", "decision"]}\n', "README.md": "other\n" }, ["中身"]],
    none: [{ "README.md": "hello\n", "skills/open-skill/SKILL.md": "---\nname: open-skill\n---\n" }, []],
    dir: [{ "skills/mig-tactics/SKILL.md": "---\nname: other\n---\n" }, ["名前"]],
    fm: [{ "skills/renamed/SKILL.md": "---\nname: mig-tactics\n---\n" }, ["name"]],
    base: [{ "lib/tactic_core.py": "Y = 2\n" }, ["名前"]],
    copy: [{ "x/other.json": `{\n "_note": "${M}: true",\n "a": 1\n}\n` }, ["中身", "印の字"]],
    mark: [{ "docs/note.md": `${M} の話\n` }, ["印の字"]],
  };
  const bad: unknown[] = [];
  for (const [k, [files, want]] of Object.entries(cases)) {
    const oss = join(T, "oss-" + k);
    for (const [rel, txt] of Object.entries(files)) write(join(oss, rel), txt);
    const v = pvVerdict(dev, oss);
    const kinds = new Set(v.leaks.map((x) => x[0]));
    if (!sameSet(kinds, new Set(want)) || v.ok !== (want.length === 0) || !v.seen) bad.push([k, v.ok, v.leaks]);
  }
  const mk = pvVerdict(dev, join(T, "oss-none")).marked.sort();
  if (JSON.stringify(mk) !== JSON.stringify(["core/bom_core.py", "core/tactic_core.py", "data/tactics.json", "skills/bom-skill/SKILL.md", "skills/crlf-skill/SKILL.md",
    "skills/eof-skill/SKILL.md", "skills/mig-tactics/SKILL.md", "vicara/README.md", "vicara/send/fields.json"])) bad.push(["印の読み方", mk]);
  const dr = pvFiles(dev).filter((p) => pvDrift(join(dev, p))).sort();
  if (JSON.stringify(dr) !== JSON.stringify(["core/yes_core.py", "docs/bare.md", "skills/no-skill/SKILL.md"])) bad.push(["印の揺れ", dr]);
  const gone = pvVerdict(dev, join(T, "oss-absent"));
  if (!(gone.ok === true && gone.seen === false)) bad.push(["木が無い", [gone.ok, gone.seen]]);
  assert.deepEqual(bad, [], `食い違い（場合, 緑か, 写り込み）: ${JSON.stringify(bad)}`);
});

// ---- **試験は配布物に `__pycache__` を残さない**（2026-08-31）
//   CI's "generated files" step fails on one __pycache__ but cannot say which test left it. The importer has to set it, so every test must /
//   CI の「生成物」の段は __pycache__ が 1 つでも残れば落ちるが、どの試験が残したかは判らない。読み込む側が立てるので、全部の試験に義務づける
/** The test_*.py files in the folders that lack dont_write_bytecode (the real check and its positive control call the same function; the
 *  contract test's control repeated the scan as a copy, so a change to the real scan was not seen by the control) /
 *  dont_write_bytecode を立てていない test_*.py。本物の検査と陽性対照が同じ関数を呼ぶ（契約試験の対照は走査の写しを持ち、本物の走査を変えても対照に映らなかった） */
function noBytecodeFlag(dirs: string[], root: string): string[] {
  const out: string[] = [];
  for (const d of dirs) {
    if (!(existsSync(d) && statSync(d).isDirectory())) continue;
    for (const f of readdirSync(d).sort()) {
      if (!(f.startsWith("test_") && f.endsWith(".py"))) continue;
      if (!read(join(d, f)).includes("dont_write_bytecode")) out.push(relative(root, join(d, f)));
    }
  }
  return out;
}
test("**すべての試験が `sys.dont_write_bytecode` を立てている**（__pycache__ を残さない）", () => {
  const nobc = noBytecodeFlag([HERE, join(REPO, "ops", "skill-ops", "tests")], REPO);
  assert.deepEqual(nobc, [], `立てていない: ${JSON.stringify(nobc)}。**CI の「生成物」の段が落ちるが、どの試験が残したかは判らない**`);
});
test("**立てていない試験を置くと、この検査が見つける**（陽性対照）", () => {
  const d = tmp("ratchet-bc-");
  writeFileSync(join(d, "test_zz_fake.py"), "import sys\nprint(sys.version)\n");
  writeFileSync(join(d, "test_zz_ok.py"), "import sys\nsys.dont_write_bytecode = True\n");
  assert.deepEqual(noBytecodeFlag([d], d), ["test_zz_fake.py"]);
});

// ---- 繋ぎの正本は data に在る（the topology data lives in data/; moved from the contract test in P4 stage 3-4, 2026-11-12 /
//   契約試験から移した、P4 段3-4 後半）
//   The five kinds (families, enforcement points, mechanisms, patterns, composition) were prose in docs/11 read by regular expressions;
//   the convention "ids outside brackets" was implicit and broken in 4 places on one day. They moved to JSON. The kind names are not
//   written here: kinds.json is the roster and is walked, so a new kind needs no change to this test.
//   繋ぎの正本 5 種（族・強制点・機構・手筋・構成）は docs/11 の散文に在り、正規表現で読んでいた（「ID は括弧の外」の規約が暗黙で、
//   同じ日に 4 か所で破った）。JSON に外部化した。種別名はここに書かない。kinds.json が名簿で、そこを回す
const tdKinds = TD.kinds() as Record<string, Row>;
const tdOut = TD.missing();
const tdHave = Object.keys(tdKinds).filter((k) => !tdOut.includes(k));
test(`**種別の名簿が在る**（\`kinds.json\`。${Object.keys(tdKinds).length}種）`, () => {
  assert.ok(Object.keys(tdKinds).length > 0, "名簿が無いと、種別を足すたびに器と検査を直すことになる");
});
//   A kind not yet written out is not skipped silently: print how many / 出していない種別は黙って飛ばさない。数を出す
if (tdOut.length) console.log(`  [段1] **まだ出していない ${tdOut.length}種**: ${tdOut.map((k) => tdKinds[k].label).join("・")}`);
for (const k of tdHave) {
  const lbl = String(tdKinds[k].label);
  //   ① Numbered without gaps (only kinds with a prefix) / 通番で欠番なし（接頭辞を持つ種別だけ）
  test(`**${lbl}が通番でそろっている**（${Object.keys(TD.load(k)).length}種）`, () => {
    assert.deepEqual(TD.gaps(k), [], `欠番: ${JSON.stringify(TD.gaps(k))}`);
  });
  //   ② Every entry has the columns the roster names / すべての項目が、名簿の書いた欄を持つ
  test(`**${lbl}の全項目が、名簿の欄を持つ**`, () => {
    const items = TD.load(k);
    const miss = Object.keys(items).flatMap((i) => (tdKinds[k].columns as string[]).filter((c) => !(c in items[i])).map((c) => `${i}:${c}`)).sort();
    assert.deepEqual(miss, [], `欠けている: ${JSON.stringify(miss)}`);
  });
  //   ③ The generated .md equals the data (a hand edit is red) / 生成物が正本と一致する（手で書き換えたら赤）
  test(`**${lbl}の生成物が、正本と一致する**（手で書き換えたら落ちる）`, () => {
    const mdp = join(DATA, String(tdKinds[k].file).slice(0, -5) + ".md");
    assert.ok(readOr(mdp) === TD.render(k), `${relative(REPO, mdp)} を \`node plugins/vicara/scripts/topology_data.mts\` で作り直すこと`);
  });
}
//   ④ The reader has no kind name written in its code (the roster works). Comments are left out: the reader keeps the record of why
//   it does not write so. It reads topology_data.mts with tsLex (comments blanked; a string literal equal to a kind name is a hard-coded
//   kind). Until 2026-11-14 this read topology_data.py by Python's syntax tree.
//   器のコードに種別名が直書きされていない（名簿が効いている証拠）。註は除く（器は「なぜそう書かないか」を註に残す。記録を消させる
//   検査にしない）。topology_data.mts を tsLex で読む（註を空白にし、種別名と同じ字の文字列を直書きと見る）。2026-11-14 までは
//   topology_data.py を Python の構文木で読んでいた
test("**器のコードに種別名が直書きされていない**（名簿から回している）", () => {
  const { strs } = tsLex(read(join(PLUGIN, "scripts", "topology_data.mts")));
  //   Not vacuous: the lexer found the reader's strings / 空振りでない: 字句の器が器の文字列を拾った
  assert.ok(strs.length >= 20, `topology_data.mts の文字列が ${strs.length} 個だけ`);
  const vals = new Set(strs.map((x) => x.value));
  const hard = Object.keys(tdKinds).filter((x) => vals.has(x)).sort();
  assert.deepEqual(hard, [], `直書き: ${JSON.stringify(hard)}。**種別を足すたびに器を直すことになる**`);
});

//   ⑤ No .py holds a document's file name as a spelling (2026-09-15, the goal of stage 6: renumbering or retitling must not break
//   tests). The spellings come from the registry, not from here. A name that is unique in the tree is also matched alone; a name the
//   tree holds several times (README.md) only as a path (the lower bound of spellings). One predicate for the check and the controls
//   (family I-13: a control that copies the predicate does not test it).
//   ⑤ どの .py も、文書のファイル名を綴りで持っていない（2026-09-15、段6 の完了条件。採番やタイトルを変えても試験が壊れない）。
//   綴りは登録簿から起こし、ここに名前を書かない。木に 1 本だけの名前は名前だけでも見る。何本も在る名前（README.md）は道でだけ見る
//   （綴りの下限）。述語は 1 つで、本体も対照もこれを呼ぶ（族 I-13: 対照が述語を写すと器を試していない）
const dnDocs = TD.docs() as Record<string, Row>;
function dnHits(srcs: Record<string, string>, docs: Record<string, Row>, files: string[]): [string, string][] {
  const bc = new Map<string, number>();
  for (const f of files) bc.set(basename(f), (bc.get(basename(f)) ?? 0) + 1);
  const tg = Object.entries(docs).map(([id, v]): [string, string[]] => {
    const p = String(v.path);
    const t = [p];
    if (bc.get(basename(p)) === 1) t.push(basename(p));
    return [id, t];
  });
  const out = new Set<string>();
  for (const [rel, s] of Object.entries(pyStrings(srcs))) {
    if (!s) continue;   // a syntax error is not read / 構文の誤りは読まない
    for (const x of s.code) for (const [id, t] of tg) if (t.some((y) => x.includes(y))) { out.add(JSON.stringify([rel, id])); break; }
  }
  return [...out].sort().map((x) => JSON.parse(x) as [string, string]);
}
const dnSrcs = once((): Record<string, string> => Object.fromEntries(Object.entries(textOf()).filter(([f]) => f.endsWith(".py"))));
const dnRaw = once(() => dnHits(dnSrcs(), dnDocs, tracked()));
//   Who may name a document is in the registry (named_by); no hand-written exclusions / 名乗ってよい器は名簿が持つ。手書きの除外表を作らない
const dnOk = new Set(Object.entries(dnDocs).flatMap(([i, v]) => Object.keys((v.named_by as Row) ?? {}).map((r) => JSON.stringify([r, i]))));
//   The floor: this very file is among what was read (a count as the floor rots). It looks at what was read, not at the list: with
//   the list as the floor, every read failing was still green. PRM-170.
//   床: この file 自身が読めたものの中に在る（数で書いた床は腐る）。一覧でなく読めたものを見る（一覧を床にすると、全部の読みが
//   落ちても緑だった）。PRM-170
//   The .py scan has its own floor (review of stage 3-4, 2026-11-12): with the .py filter broken, the scan read 0 files and stayed green.
//   Every tracked .py is read (a .py missing from the working tree is red). Until 2026-11-17 one named .py had to be among them (last
//   vicara/send/collect.py); P2's last step moved vicara/send to TS and no .py is left, so that half was dropped as planned. Now 0 is
//   green only while the Python budget's last row (.ratchet-ledger/python-budget.json) is 0 files too, and test_python_budget.ts holds
//   the tree to that row: a .py coming back without a budget row is red there, and with one, 0 read here is red.
//   .py の走査にも床を置く（段3-4 の査読、2026-11-12。.py の絞りを壊すと 0 本を読んで緑のままだった）。追跡下の .py は全部読めて
//   （作業木に無い .py は赤）。2026-11-17 までは名指しの 1 本（最後は vicara/send/collect.py）がその中に在ることも見ていた。P2 の最後で
//   vicara/send を TS に移して .py が 0 本になったので、予定どおりその半分を外した。いまは、0 本が緑なのは Python の予算の最後の行も
//   0 file のときだけ。木をその行に縛るのは test_python_budget.ts（予算の行なしに .py が戻れば向こうが赤、行を足せばここの 0 本が赤）
const SELF = basename(fileURLToPath(import.meta.url));
const pyBudgetFiles = once((): number => {
  const h = (JSON.parse(read(join(REPO, ".vicara", "ledger", "python-budget.json"))) as { history: { files: number }[] }).history;
  return h[h.length - 1].files;
});
test("**走査が、この試験自身を数えている**（0 本を「きれい」と読まないための床）", () => {
  const nPy = Object.keys(dnSrcs()).length;
  assert.ok(Object.keys(textOf()).some((f) => f.endsWith(SELF)) && nPy === pyFiles().length && (pyBudgetFiles() === 0 ? nPy === 0 : nPy > 0),
    `一覧 ${tracked().length} 本 / 読めた ${Object.keys(textOf()).length} 本 / .py の一覧 ${pyFiles().length} 本・読めた ${nPy} 本・予算の .py ${pyBudgetFiles()} 本。**空なら、下の検査は何も主張していない**`);
});
//   Conflict marks are not merged (2026-10-20: a rebase left TODO.md's marks unresolved and #181 put them on main) /
//   衝突の印を残したまま合流しない（2026-10-20。載せ直しで TODO.md の印を解かずに git add -A し、#181 で本線に入った）
const CM_RX = /^(?:<{7}|>{7})(?: |$)/m;
test("**追跡下の文書とコードに、衝突の印（行頭の `<<<<<<<`・`>>>>>>>`）が残っていない**（印を見分けられること・TODO.md を見ていることも確かめる）", () => {
  const bad = Object.entries(textOf()).filter(([, s]) => CM_RX.test(s)).map(([f]) => f);
  const probe = "一\n" + "<".repeat(7) + " HEAD\n二\n" + "=".repeat(7) + "\n三\n" + ">".repeat(7) + " abc\n";
  assert.ok(bad.length === 0 && CM_RX.test(probe) && "TODO.md" in textOf(), `残っている file: ${JSON.stringify(bad.slice(0, 5))}`);
});
//   The reach is in the name, so that 0 is not read as "all clean"; measured values go to the diagnostic (a value in a name moves under
//   a mutation and expect_red no longer points at it) / 射程を名前に書く（0 件を「全数きれい」と読ませない）。測った値は添え物へ
test("**文書のファイル名を綴りで持つ `.py` が無い**（**見分けのつく名前は名前でも、弱い名前は道でのみ**。註と docstring を除く。名乗ってよい器は `claims.json` の `named_by`）", (t) => {
  const bad = dnRaw().filter((x) => !dnOk.has(JSON.stringify(x)));
  t.diagnostic(`走査 ${pyFiles().length} 本`);
  assert.deepEqual(bad, [], `走査 ${pyFiles().length} 本。掴んでいる: ${JSON.stringify(bad)}。**採番やタイトルを変えると壊れる**`);
});
//   The anchor: the number of names taken out of named_by equals the roster's anchor (a rewrite that can no longer be taken out is
//   not read as "none") / 錨: named_by から抽出した名の総数が名簿の錨と一致する（抽出できなくなった書き換えを「無い」と読まない）
const NBN = /`([A-Za-z_][A-Za-z0-9_]*)\(\)`/g;
test("**`named_by` から抽出した名の総数が、名簿の錨と一致する**（抽出できなくなった書き換えを「無い」と読まない）", () => {
  const pairs = Object.values(dnDocs).flatMap((v) => Object.values((v.named_by as Row) ?? {}).flatMap((why) => [...String(why).matchAll(NBN)]));
  const anchor = ((tdKinds.claim?.name_anchor as Row | undefined) ?? {}).named_by;
  assert.ok(anchor !== undefined && anchor !== null && pairs.length === anchor, `抽出 ${pairs.length} ／ 錨 ${anchor}`);
});
//   No dead exemption: listed but not naming it any more / 免除の死骸を残さない（載っているのに名乗っていない行）
test("**`named_by` に死んだ行が無い**（載っているのに、実際には名乗っていない器）", () => {
  const raw = new Set(dnRaw().map((x) => JSON.stringify(x)));
  const stale = [...dnOk].filter((x) => !raw.has(x)).sort();
  assert.deepEqual(stale, [], `死んでいる: ${stale}。**免除は、効いている間だけ置く**`);
});
//   Controls, through the same dnHits. ① a name unique in the tree, its spelling taken from the registry /
//   対照。述語は同じ dnHits。①見分けのつく名前を 1 つ選ぶ（綴りは名簿から起こす）
const nOf = (p: string): number => tracked().filter((f) => basename(f) === basename(p)).length;
const dnPick = once(() => Object.values(dnDocs).map((v) => String(v.path)).find((p) => nOf(p) === 1));
const dnWeak = once(() => Object.values(dnDocs).map((v) => String(v.path)).find((p) => nOf(p) > 1));
const pyRepr = (s: string): string => JSON.stringify(s);   // plain paths only (no quote or backslash) / 道だけ（引用符も \ も無い）
test("**見分けのつく名前の文書が、登録簿に在る**（対照の材料）", () => {
  assert.ok(dnPick() !== undefined, "全部が弱い名前だと、この検査は道でしか見られない");
});
test("**陽性対照: 道を綴りで書いた `.py` は当たる**", () => {
  const c = dnPick() ? dnHits({ "z.py": `P = ${pyRepr(dnPick()!)}` }, dnDocs, tracked()) : [];
  assert.equal(c.length, 1, `当たり: ${JSON.stringify(c)}`);
});
test("**陽性対照: 見分けのつく名前だけでも当たる**（道を書かずに逃げられない）", () => {
  const c = dnPick() ? dnHits({ "z.py": `P = ${pyRepr(basename(dnPick()!))}` }, dnDocs, tracked()) : [];
  assert.equal(c.length, 1, `当たり: ${JSON.stringify(c)}`);
});
test("**陰性対照: docstring の中の名前は当たらない**（記録を消させない）", () => {
  const c = dnPick() ? dnHits({ "z.py": `"""${dnPick()}"""\nX = 1` }, dnDocs, tracked()) : [];
  assert.deepEqual(c, [], `当たり: ${JSON.stringify(c)}`);
});
//   ② A name the tree holds several times is not matched by the name alone: the lower bound works. It has its own floor (pairs get
//   floors in pairs): without such a document, c4 and c5 would vanish quietly, and c4 is the only control of the lower bound.
//   ②木に何本も在る名前は、名前だけでは当たらない（綴りの下限が効いている証拠）。こちらにも床を置く（対で作ったものは対で床を置く）。
//   材料が無いと c4・c5 が黙って消え、c4 は下限の唯一の対照
test("**木に何本も在る名前の文書が、登録簿に在る**（綴りの下限の対照の材料）", () => {
  assert.ok(dnWeak() !== undefined, "全部が強い名前だと、**下限が効いているかを見る腕が 0 になる**（c4・c5 が消える）");
});
test("**陰性対照: 木に何本も在る名前は、名前だけでは当たらない**（綴りの下限）", () => {
  const c = dnWeak() ? dnHits({ "z.py": `P = ${pyRepr(basename(dnWeak()!))}` }, dnDocs, tracked()) : [];
  assert.deepEqual(c, [], `当たり: ${JSON.stringify(c)}。**\`README.md\` で全部止まる**`);
});
test("**陽性対照: 弱い名前でも、道で書けば当たる**", () => {
  const c = dnWeak() ? dnHits({ "z.py": `P = ${pyRepr(dnWeak()!)}` }, dnDocs, tracked()) : [];
  assert.equal(c.length, 1, `当たり: ${JSON.stringify(c)}`);
});

// ---- **試験が、文書のファイル名を持たないこと**（2026-08-31。段6。契約試験から移した、P4 段3-5、2026-11-12）
//   Fixing a document broke the tests: 15 places opened the theory and rule documents in docs/ by name; renumbering or retitling broke
//   them. claims.json holds the paths and topology_data's docPath() is the one entry. Only a name used as a path counts: an argument of
//   a join() call. A value given as file_path is a hook's input, not a path (it does not open the document), and comments and
//   docstrings are left out (a check must not make anyone delete a record). Moved from the contract test, where it read only the
//   contract test's own syntax tree; it now reads the TS tests under tests/ (no parser: comments and strings are walked by hand, and a
//   join call spread over lines counts). test_contract.py was read through Python's ast until it was removed (stage 3-6).
//   文書を直すと試験が壊れていた（docs/ の理論・規約を名前で開く所が 15 箇所。採番やタイトルを変えると壊れる）。claims.json が道を持ち、
//   topology_data の docPath() が唯一の入口。道として使う所（join の引数）だけを見る。file_path に渡す値はフックへの入力で道ではない。
//   註と docstring は除く（記録を消させる検査にしない）。契約試験は自分自身の構文木だけを見ていた。いまは tests/ 直下の TS の試験を
//   見る（構文の器は使わず、註と文字列を手で歩く。行をまたいだ join も数える）。test_contract.py は消すまで Python の ast で見ていた（段3-6）
const dnNames = once((): string[] => [...new Set(Object.values(dnDocs).map((v) => basename(String(v.path))))].sort());
/** The source with comments blanked, and the string literals with their offsets (template literals count as one literal) /
 *  註を空白にした原文と、文字列の字とその位置（テンプレートは 1 つの字として数える） */
function tsLex(src: string): { code: string; strs: { at: number; end: number; value: string }[] } {
  let code = "", i = 0;
  const strs: { at: number; end: number; value: string }[] = [];
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { const e = src.indexOf("\n", i); const j = e < 0 ? src.length : e; code += " ".repeat(j - i); i = j; continue; }
    if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); const j = e < 0 ? src.length : e + 2; code += src.slice(i, j).replace(/[^\n]/g, " "); i = j; continue; }
    //   A regex literal (a quote inside it must not open a string): a slash where a value starts / 正規表現の字（中の引用符で文字列を始めない）
    if (c === "/" && /(^|[(,=:[!&|?{};+\-*%<>~^]|\breturn|\btypeof)\s*$/.test(code.slice(Math.max(0, code.length - 12)))) {
      let j = i + 1, cls = false;
      while (j < src.length && src[j] !== "\n") {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "[") cls = true;
        else if (src[j] === "]") cls = false;
        else if (src[j] === "/" && !cls) break;
        j++;
      }
      code += src.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1, depth = 0, value = "";
      while (j < src.length) {
        const d = src[j];
        if (d === "\\") { value += src[j + 1] ?? ""; j += 2; continue; }
        if (c === "`" && d === "$" && src[j + 1] === "{") depth++;
        else if (c === "`" && d === "}" && depth > 0) depth--;
        else if (d === c && depth === 0) break;
        value += d; j++;
      }
      strs.push({ at: code.length, end: j + 1, value });
      code += src.slice(i, j + 1); i = j + 1; continue;
    }
    code += c; i++;
  }
  return { code, strs };
}
/** Document file names given as arguments of join(...) calls, not under a file_path key / join(...) の引数に在る文書のファイル名（file_path の値は除く） */
function dnJoinHits(src: string, names: string[]): string[] {
  const { code, strs } = tsLex(src);
  const out = new Set<string>();
  const endAt = new Map(strs.map((s) => [s.at, s.end]));
  for (const m of code.matchAll(/\bjoin\s*\(/g)) {
    if (/["']?file_path["']?\s*:\s*$/.test(code.slice(Math.max(0, m.index - 40), m.index))) continue;
    //   Walk to the matching paren, skipping strings / 対の括弧まで歩く（文字列は飛ばす）
    const from = m.index + m[0].length;
    let k = from, depth = 1;
    while (k < code.length && depth > 0) {
      const e = endAt.get(k);
      if (e !== undefined) { k = e; continue; }
      if (code[k] === "(") depth++;
      else if (code[k] === ")") depth--;
      k++;
    }
    for (const s of strs) if (s.at >= from && s.at < k && names.includes(s.value)) out.add(s.value);
  }
  return [...out].sort();
}
const TESTS_DIR = "plugins/vicara/tests/";
const dnTsFiles = once((): string[] => tracked().filter((f) => f.startsWith(TESTS_DIR) && !f.slice(TESTS_DIR.length).includes("/") && /\.m?ts$/.test(f)));
test(`**試験が、文書のファイル名を持たない**（${dnNames().length}本を照合。tests/ 直下の TS の試験）`, () => {
  const hits: string[] = [];
  for (const f of dnTsFiles()) for (const h of dnJoinHits(read(join(REPO, f)), dnNames())) hits.push(`${basename(f)}: ${h}`);
  //   The floor: the scan saw TS tests, this file among them / 床: 走査が TS の試験を見ていて、この file も入っている
  const ok = !hits.length && dnTsFiles().some((f) => f.endsWith(SELF));
  assert.ok(ok, `直書き: ${JSON.stringify(hits)}・見た TS ${dnTsFiles().length} 本。**採番やタイトルを変えると壊れる。**\`TD.docPath(<ID>)\` を使うこと`);
});
//   The control: with no document that has a path, the check above claims nothing / 陽性対照: 道を持つ文書が 0 本なら、上の検査は何も主張していない
test(`**\`claims.json\` が道を持っている**（${dnNames().length}本）`, () => {
  assert.ok(dnNames().length >= 5, "**0本なら、上の検査は何も主張していない**");
});
test("**陽性対照: join の引数の名前は、行をまたいでも当たり、file_path の値と註の中は当たらない**", () => {
  const n = dnNames()[0] ?? "";
  const src = `const a = join(\n  PLUGIN,\n  "${n}",\n);\n`
    + `const b = { file_path: join(R, "${n}") };\n// join(X, "${n}")\n/** join(Y, "${n}") */\n`;
  assert.deepEqual(dnJoinHits(src, dnNames()), [n], `当たり: ${JSON.stringify(dnJoinHits(src, dnNames()))}`);
  assert.deepEqual(dnJoinHits(src.slice(src.indexOf("const b")), dnNames()), [], "file_path の値か註を数えた");
});

// ---- 母集団の入口と旧い置き場（the entry is one; moved from the contract test in P4 stage 3-4 / 契約試験から移した）
//   The hole hit three times was one: git ls-files returns nothing in a copy. The one entry already walks when empty, so keep the entry
//   one instead of giving every scan its own floor. Counted over every tracked TS test file under plugins/vicara/tests/ (the scans of
//   the tree are spread over them now; team-lead's decision, 2026-11-12). Comment lines dropped, then the
//   lines joined, so a call written over two lines counts. (The contract test was counted through Python's syntax tree until it was
//   removed in stage 3-6.) Named exceptions: test_gate_pr_vicara.ts (it lists a made-up repository, not this tree) and
//   test_python_budget.ts (its population is the tracked .py, and the budget is its own check). packages/core/test is not counted
//   (test_runner.ts lists made-up copies).
//   3 度踏んだ穴の正体は 1 つ（git ls-files が写しで空を返す）。入口には「空なら歩いて数える」が入っているので、走査ごとに床を
//   配るのではなく入口を 1 つに保つ。数えるのは plugins/vicara/tests/ の追跡下の TS の試験 file すべて（木の走査が散ったので。
//   team-lead の決め、2026-11-12）。註の行を落としてから行をつなげて当てる（2 行に割った呼び出しも数える）。契約試験は消すまで
//   Python の構文木で数えていた（段3-6）。名指しの例外: test_gate_pr_vicara.ts（作り物の repo を
//   読む。この木ではない）と test_python_budget.ts（母集団は追跡下の .py で、予算そのものが検査）。packages/core/test は数えない
//   （test_runner.ts は作り物の写しを読む）
const LSF_RX = /[[,(]\s*(["'])ls-files\1/g;
//   P4 bundle 9 (2026-11-16) added two that moved from .py (the Python versions were not counted): test_python_floor.ts (its population is
//   its own walk; ls-files only checks that no tracked .py is missed) and test_ci_declaration.ts (tracked test files against the runner's
//   pick; an empty list falls below floors.tests and is red, not clean) /
//   P4 束 9（2026-11-16）で .py から移った 2 本を足した（Python 版は数えていなかった）: test_python_floor.ts（母集団は自分で歩いた一覧。ls-files は
//   追跡下の .py を取りこぼしていないかを見るだけ）・test_ci_declaration.ts（追跡下の試験 file と走らせ役の拾う一覧を比べる。空なら floors.tests を下回って赤）
const LSF_SKIP = ["test_gate_pr_vicara.ts", "test_python_budget.ts", "test_python_floor.ts", "test_ci_declaration.ts"];
const lsfTs = (src: string): number =>
  [...src.split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n").matchAll(LSF_RX)].length;
test("**`git ls-files` を母集団に使うのは、ちょうど 1 箇所**（入口を増やさない）", () => {
  const T = "plugins/vicara/tests/";
  const files = tracked().filter((f) => f.startsWith(T) && !f.slice(T.length).includes("/") && /\.m?ts$/.test(f) && !LSF_SKIP.includes(basename(f)));
  const per = Object.fromEntries(files.map((f): [string, number] => [f.slice(T.length), lsfTs(read(join(REPO, f)))]).filter(([, n]) => n));
  const ok = JSON.stringify(per) === JSON.stringify({ [SELF]: 1 }) && files.some((f) => f.endsWith(SELF));
  assert.ok(ok, `見た TS ${files.length} 本・呼ぶ所 ${JSON.stringify(per)}（${SELF} の 1 箇所だけのはず）。**複製の中では 0 本を返す。入口が増えると、また黙って素通りする**`);
});
//   No script looks only at the old state place (2026-09-16). A net named after one variable misses scripts that never write it, and
//   "the old spelling is present" is not the fault (scripts that look at both are right). The fault is a script that spells the old
//   place and nowhere spells the new one, judged per script (a path is split over lines). Lines are split as Python's splitlines() does.
//   旧い置き場だけを見る本が、無い（2026-09-16）。1 つの変数の名前で網を張ると、その名前を書かない本は掛からない。「旧い綴りが在る」は
//   欠陥ではない（両方を見る本は正しい）。危ないのは、旧い置き場を綴り、新しい置き場をどこにも綴らない本。道は行をまたぐので本単位で
//   見る。行は Python の splitlines() と同じ字で割る
const PY_LINES = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;
test("**旧い置き場だけを見る本が、無い**（両方を見るのは正しい形）", (t) => {
  const old: string[] = [];
  for (const f of pyFiles()) {
    const live = read(join(REPO, f)).split(PY_LINES).filter((l) => !l.trimStart().startsWith("#"));
    const o = live.filter((l) => l.includes("peer-review"));
    if (!o.length || !live.some((l) => l.includes(".local") && l.includes("state"))) continue;
    if (!live.some((l) => l.includes("ratchet"))) old.push(`${f}: ${Array.from(o[0].trim()).slice(0, 50).join("")}`);
  }
  t.diagnostic(`見た本 ${pyFiles().length}`);
  assert.deepEqual(old, [], `${JSON.stringify(old)}。**env を外した瞬間に、その本だけが旧い置き場を指す**`);
});
//   2026-11-17: no .py is left, so 0 is green only while the Python budget is 0 files too (see the floor above) /
//   .py が 0 本になったので、0 本が緑なのは Python の予算も 0 file のときだけ（上の床と同じ）
test("**旧い置き場の走査が、1 本以上の本を見ている**（0 本で緑にならない。Python の予算が 0 file のときだけ 0 本で緑）", () => {
  assert.ok(pyBudgetFiles() === 0 ? pyFiles().length === 0 : pyFiles().length > 0, `見た本 ${pyFiles().length}・予算の .py ${pyBudgetFiles()} 本。**0 本の緑は、何も主張していない**`);
});

// ---- 禁止語の門（the deny-word gate; moved from the contract test in P4 stage 3-4 / 契約試験から移した）
//   The new repository starts as one commit without history, so a clean tree can go public; while private, stop talk of the collection
//   work and of customers from coming back. Private: the same number as the ceiling, per file (data/deny_words.txt). Before going
//   public: 0. Only tracked files are read (no machine state). Files .gitignore ignores are left out: a mutation copy has an empty
//   index, the entry walks, and the ignored tests/out/ would be counted.
//   新しい repo は履歴なしの 1 commit で始まるので、木さえきれいなら公開できる。非公開の間に外部の仕事や顧客の話が混ざるのを止める。
//   非公開は天井と同じ数（file ごと。data/deny_words.txt）、公開前は 0。追跡 file だけを読む（機械の状態に依らない）。.gitignore が
//   無視する file は外す（変異の写しは index が空で入口が歩いて数え、無視される tests/out/ まで数えてしまう）
//   The public snapshot does not carry the list (the export leaves it out and checks the owner's list before every push): the three
//   tests below skip there and say so (2026-12-16) / 公開の写しは一覧を持たない（台本が外し、push の前に毎回オーナーの一覧で確かめる）。
//   下の 3 本はそこでは理由を言って飛ぶ（2026-12-16）
const DW_SRC = inSnapshot(REPO) ? [] : read(join(DATA, "deny_words.txt")).split("\n");
const dwNorm = (x: string): string => x.normalize("NFKC").toLowerCase();
const DW_WORDS = DW_SRC.filter((l) => l.trim() && !l.trimStart().startsWith("#")).map((l) => dwNorm(l.trim()));
const DW_BOOK: Record<string, number> = Object.fromEntries(DW_SRC.flatMap((l) => { const m = l.match(/^#\s*内訳\s+(\S+)\s*=\s*(\d+)\s*$/); return m ? [[m[1], Number(m[2])]] : []; }));
const DW_CEIL = DW_SRC.flatMap((l) => { const m = l.match(/^#\s*天井\s*=\s*(\d+)/); return m ? [Number(m[1])] : []; });
const DW_STAGE = DW_SRC.flatMap((l) => { const m = l.match(/^#\s*段階\s*=\s*(\S+)/); return m ? [m[1]] : []; });
const RP = "plugins/vicara/";
const dwCount = (s: string): number => s.split("\n").filter((l) => DW_WORDS.some((w) => dwNorm(l).includes(w))).length;
const dwScan = once(() => {
  const cand = tracked().filter((f) => f.startsWith(RP) && f !== RP + "data/deny_words.txt");
  const ign = new Set((spawnSync("git", ["check-ignore", "--stdin"], { cwd: REPO, input: cand.join("\n"), encoding: "utf-8" }).stdout ?? "").split("\n"));
  const files = cand.filter((f) => !ign.has(f));
  const hits: Record<string, number> = {};
  let nread = 0;
  for (const f of files) {
    let s: string;
    try { s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(join(REPO, f))).replace(/\r\n?/g, "\n"); } catch { continue; }
    nread += 1;
    const n = dwCount(s);
    if (n) hits[f.slice(RP.length)] = n;
  }
  ign.delete("");
  return { files, hits, nread, nign: ign.size };
});
//   Per file, not the sum: the sum does not tell a swap (fix one line, add one elsewhere) / 合計でなく file ごとに比べる（合計は入れ替えに答えない）
const dwDiff = (have: Record<string, number>, want: Record<string, number>): [string, number, number][] =>
  [...new Set([...Object.keys(have), ...Object.keys(want)])].filter((k) => (have[k] ?? 0) !== (want[k] ?? 0)).sort().map((k) => [k, have[k] ?? 0, want[k] ?? 0]);
test("**禁止語を含む行が、天井と同じ数**（新しい repo に 地図の収集 と顧客の話を増やさない）", (t) => {
  if (skipInSnapshot(t, REPO)) return;
  const { hits, nread, nign } = dwScan();
  const pub = DW_STAGE.length === 1 && DW_STAGE[0] === "公開前";
  const bad = pub ? Object.entries(hits).sort() : dwDiff(hits, DW_BOOK);
  const sumBook = Object.values(DW_BOOK).reduce((a, b) => a + b, 0);
  const sumOk = pub || (DW_CEIL.length === 1 && sumBook === DW_CEIL[0]);
  const total = Object.values(hits).reduce((a, b) => a + b, 0);
  assert.ok(DW_WORDS.length > 0 && nread >= 100 && DW_STAGE.length === 1 && ["非公開", "公開前"].includes(DW_STAGE[0]) && sumOk && bad.length === 0,
    `段階 ${JSON.stringify(DW_STAGE)} ／ 数えた行 **${total}** ／ 天井 ${JSON.stringify(DW_CEIL)} ／ 内訳の合計 ${sumBook}（天井と同じのはず）／ 読んだ file ${nread}（100 本以上のはず）／ 語 ${DW_WORDS.length}。` +
    ` ★ **食い違う file（道, 数えた, 内訳）: ${JSON.stringify(bad.slice(0, 6))}** —— 増えた file は書き方を変える（内訳は上げない）。減った file は内訳と天井を下げる。 無視して外した ${nign}`);
});
//   Gate messages shown on screen: 0, not the ceiling (people outside see them even while private) /
//   門が画面に出す文は天井でなく 0（非公開の間でも外の人が目にする）。範囲は data/gate_messages.json の文だけ
test("**門が画面に出す文に、禁止語が 0**（非公開の間でも）", (t) => {
  if (skipInSnapshot(t, REPO)) return;
  const all = { ...VEN_MSG_TABLE, ...JSON.parse(read(join(DATA, "gate_messages.json"))) } as Record<string, unknown>;
  const txt = [...Object.entries(VEN_MSG_TABLE), ...Object.entries(all)].filter(([k, e]) => !k.startsWith("_") && e !== null && typeof e === "object" && !Array.isArray(e))
    .flatMap(([, e]) => Object.values(e as Row).filter((v): v is string => typeof v === "string"));
  const bad = [...new Set(txt.flatMap((x) => DW_WORDS.filter((w) => dwNorm(x).includes(w)).map((w) => JSON.stringify([Array.from(x).slice(0, 24).join(""), w]))))].sort();
  assert.ok(txt.length >= 8 && bad.length === 0, `文 ${txt.length} 本（8 本以上のはず）／ 禁止語が入っている文: ${bad.join(", ")}`);
});
//   Skills shipped (under skills/): 0, they go to the production install. JSON is counted after decoding \uXXXX (the default writer
//   puts Japanese as numbers, which would hide Japanese words). Limit: only .json is decoded.
//   配るスキル（skills/ の下）は 0（本番の配り先に載る）。JSON は文字の番号（\uXXXX）を戻してから数える（既定の書き出しは日本語を
//   番号で書き、行のまま照合すると日本語の禁止語が隠れる）。限界: 番号を解くのは .json だけ
test("**配るスキル（skills/ の下）に、禁止語が 0**（本番の配り先に載る。非公開の間でも）", (t) => {
  if (skipInSnapshot(t, REPO)) return;
  const { files, hits } = dwScan();
  const js: Record<string, number> = {};
  for (const f of files) {
    if (!(f.startsWith(RP + "skills/") && f.endsWith(".json"))) continue;
    let s: string;
    try { s = JSON.stringify(JSON.parse(read(join(REPO, f))), null, 1); } catch { continue; }
    const n = dwCount(s);
    if (n) js[f.slice(RP.length)] = n;
  }
  const sk = [...new Set([...Object.keys(hits), ...Object.keys(js)])].sort()
    .map((k): [string, number] => [k, Math.max(hits[k] ?? 0, js[k] ?? 0)]).filter(([k, n]) => k.startsWith("skills/") && n);
  const skRead = files.filter((f) => f.startsWith(RP + "skills/")).length;
  assert.ok(sk.length === 0 && skRead >= 40, `禁止語を含む file（道, 行）: ${JSON.stringify(sk.slice(0, 6))} ／ skills/ の下を読んだ file ${skRead}（40 本以上のはず。0 本を「きれい」と読まない）`);
});
//   A swap is red on made-up before/after: the sum stays 1, two files differ / 入れ替えを合成した前後で確かめる（合計は 1 のまま、食い違いは 2 file）
test("**禁止語の入れ替え（1 行直して別の file に 1 行足す）を、合計が同じでも見つける**", () => {
  const same = dwDiff({ "docs/a.md": 1 }, { "docs/a.md": 1 });
  const swap = dwDiff({ "evals/b.py": 1 }, { "docs/a.md": 1 });
  assert.ok(same.length === 0 && swap.length === 2 && swap.reduce((a, [, v]) => a + v, 0) === swap.reduce((a, [, , w]) => a + w, 0),
    `同じ内訳の食い違い ${JSON.stringify(same)}（空のはず）／ 入れ替えの食い違い ${JSON.stringify(swap)}（2 file のはず）。**合計だけ比べると、この形は緑になる**`);
});

// ---- The tests' own sources keep the marks the bundler's someoneElse relies on (P4 段3-5, 2026-11-12, from test_contract.py) ----
//   The bundler (run_contract.mts) names a leak positively: a record a test writes carries `by: 試験`, a session_id a test passes
//   starts with T-, an agent_id a test passes never has a real subagent's shape. These hold only while every test writes them so;
//   one stray spelling falls to "someone else" and a leak passes silently. So the sources of the TS tests are bound here
//   (decision 5: the bind stayed when the contract test went, stage 3-6)
//   束ね役の someoneElse は肯定で漏れを名指す（試験の記録は `by: 試験`・session_id は T-・agent_id は本物の形でない）。
//   1 つでも外れると「他人」に落ちて漏れが黙って通るので、TS の試験の原文を縛る（決め 5: 契約試験を消しても縛りは残す。段3-6）
const testSrcs = once((): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const f of readdirSync(HERE).filter((x) => x.endsWith(".ts")).sort()) out[f] = read(join(HERE, f));
  return out;
});
const BODY_MARK = /^a(?:[\p{L}\p{N}_-]*-)?[0-9a-f]{16}\.done$/u;   // the same shape as run_contract.mts BODY_MARK / 束ね役と同じ形

test("**試験が渡す agent_id は、全数が本物の子の体の id の形でない**（本物の形を渡すと、隔離が破れて漏れた印が他人に見える）", () => {
  const ids: string[] = [];
  for (const t of Object.values(testSrcs())) {
    for (const m of t.matchAll(/['"]?agent_id['"]?\s*:\s*['"]([^'"]*)['"]/g)) ids.push(m[1]);
    for (const m of t.matchAll(/_bc_call\(['"]([^'"]*)['"]/g)) ids.push(m[1]);
  }
  const bad = [...new Set(ids.filter((x) => BODY_MARK.test(basename(x) + ".done")))].sort();
  //   床 8（2026-12-12、実測 8）: maynae の写しだった門の試験 24 file を外して 20 から下げた（門だけの試験は maynae にある）
  assert.ok(ids.length >= 8 && !bad.length, `${ids.length} 箇所 ／ 本物の形のもの: ${JSON.stringify(bad)}`);
});

//   The records test_gate_pr_vicara.ts writes to its review folder (RV): on that line or the 2 before it the mark, or one of the 2
//   intended exceptions (the broken record, the reviewers' array), which someoneElse reads as ours because they are unreadable / not a dict
//   test_gate_pr_vicara.ts が RV に置く記録は、その行か前 2 行に印が在るか、意図した例外 2 つ（壊れた記録・査読者の配列）
test("**試験が `_rv` に置く記録は、全数が印（`by: 試験`）を持つか、意図した例外2つ**（印の無い書き込みを足すと、隔離が破れたとき他人に見える）", () => {
  const lines = read(join(HERE, "test_gate_pr_vicara.ts")).split("\n");
  let sites = 0;
  const bad: number[] = [];
  lines.forEach((l, i) => {
    if (!(l.includes("putRec(RV,") || (l.includes("writeFileSync(") && l.includes("join(RV,")))) return;
    sites++;
    const prv = lines.slice(Math.max(0, i - 2), i + 1).join("\n");
    if (prv.includes('by: "試験"') || l.includes("こわれている") || l.includes("[{ sha")) return;
    bad.push(i + 1);
  });
  //   床 1（2026-12-12、実測 1）: test_gate_pr.ts の門だけの試験を maynae に任せ、vicara の設定の試験だけ残したので 10 から下げた
  assert.ok(sites >= 1 && !bad.length, `test_gate_pr_vicara.ts の書き込み ${sites} 箇所 ／ 印の無い行: ${JSON.stringify(bad)}`);
});

//   session_id given through a name: the same file's `NAME = "…"` (const or a parameter's default) and, for a function's parameter,
//   every call's argument at that position when it is a plain string / 名前で渡す session_id: 同じ file の `名前 = "…"`（const と引数の既定値）と、
//   関数の引数なら、呼び出しのその位置の字（素の文字列だけ）
function splitTop(s: string): string[] {
  const out: string[] = []; let d = 0, q = "", cur = "", prev = "";
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q && prev !== "\\") q = ""; prev = ch; continue; }
    if (ch === '"' || ch === "'" || ch === "`") q = ch;
    else if ("([{<".includes(ch)) d++;
    else if (")]}".includes(ch) || (ch === ">" && prev !== "=")) d--;
    if (ch === "," && d === 0) { out.push(cur); cur = ""; } else cur += ch;
    prev = ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
/** The text between the paren at `open` and its match / `open` の括弧から対の括弧までの中身 */
function inParens(s: string, open: number): string | null {
  let d = 0, q = "";
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === q && s[i - 1] !== "\\") q = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; continue; }
    if (ch === "(") d++;
    else if (ch === ")" && --d === 0) return s.slice(open + 1, i);
  }
  return null;
}
const esc = (s: string): string => s.replace(/\$/g, "\\$");
const LIT = /^\s*(["'`])((?:(?!\1)[^\n])*)\1\s*$/;
/** [values found, names not traced] / [拾えた値, たどれなかった名前] */
function sidByName(s: string, skip: Set<string>): [string[], string[]] {
  const vals: string[] = []; const lost: string[] = [];
  const ids = new Set([...s.matchAll(/\bsession_id["']?\s*:\s*([A-Za-z_$][\w$]*)\b(?!\s*[+.(\[])/g)].map((m) => m[1]).filter((x) => !skip.has(x)));
  for (const id of ids) {
    let hit = false;
    for (const c of s.matchAll(new RegExp(`(?<![\\w$.])${esc(id)}\\s*(?::\\s*string\\s*)?=\\s*(["'\`])((?:(?!\\1)[^\\n])*)\\1`, "g"))) { vals.push(c[2]); hit = true; }
    for (const fn of s.matchAll(/(?:function\s+([\w$]+)\s*|(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?)(?=\()/g)) {
      const name = fn[1] ?? fn[2];
      const params = inParens(s, fn.index! + fn[0].length);
      if (params === null) continue;
      const pos = splitTop(params).findIndex((p) => new RegExp(`^\\s*${esc(id)}\\b`).test(p));
      if (pos < 0) continue;
      hit = true;
      for (const c of s.matchAll(new RegExp(`(?<![\\w$.])${esc(name)}\\(`, "g"))) {
        if (c.index === fn.index! + fn[0].length - name.length - 1) continue;
        const args = inParens(s, c.index! + c[0].length - 1);
        if (args === null) continue;
        const a = splitTop(args)[pos];
        const m = a === undefined ? null : LIT.exec(a);
        if (m && !m[2].includes("${")) vals.push(m[2]);
      }
    }
    if (!hit) lost.push(id);
  }
  return [vals, lost];
}

//   Comment lines are not code; in the contract test the scanning lines (re.findall) are skipped too (they carry the same spelling)
//   註の行は数えない。契約試験では走査の行（re.findall）も数えない（同じ綴りを持つ）
test("**試験が渡す `session_id` は、全数が試験の接頭辞で始まる**（外れた 1 つは「他人」に落ちて、漏れが黙って通る）", () => {
  const lits: string[] = [];
  const lost: string[] = [];
  let byName = 0;
  for (const [f, t] of Object.entries(testSrcs())) {
    if (f.endsWith(".py")) {
      const s = t.split("\n").filter((l) => !l.includes("re.findall(") && !l.trimStart().startsWith("#")).join("\n");
      for (const m of s.matchAll(/['"]session_id['"]:\s*'([^']*)'/g)) lits.push(m[1]);
      for (const m of s.matchAll(/session_id='([^']*)'/g)) lits.push(m[1]);
    } else {
      const s = t.split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
      for (const m of s.matchAll(/\bsession_id["']?\s*:\s*(["'`])((?:(?!\1)[^\n])*)\1/g)) lits.push(m[2]);
      const [v, l] = sidByName(s, new Set(["TEST_SID"]));
      lits.push(...v); byName += v.length; lost.push(...l.map((x) => `${f}:${x}`));
    }
  }
  const bad = [...new Set(lits.filter((v) => !v.startsWith(TEST_SID)))].sort();
  //   下限 95（実測 98: TS の試験 96・契約試験 2）。旧は契約試験だけで 4。段3-5 の 3 つめで TS の試験へ広げ、外れた 3 つ（"S" 2・"tg1"・`disp${i}`）を T- に直した。
  //   名前で渡す所（下限 75、実測 79）は段3-5 の 3 つめの査読で足し、外れた 7 つ（s-same・S1/S2・vgs1〜3・sessA/sessB）を T- に直した。
  //   たどれない名前（同じ file に `名前 = "…"` も、その名前を引数に持つ関数も無い）は赤にする（黙って数えずに済ませない）
  //   2026-12-12: 下限を 80・15 に下げた（実測 84・15）。maynae の写しだった門の試験 24 file を外した（門だけの試験は maynae にある）
  assert.ok(lits.length >= 80 && byName >= 15 && !bad.length && !lost.length,
    `${lits.length} 箇所（名前で ${byName}） ／ 接頭辞でないもの: ${JSON.stringify(bad)} ／ たどれない名前: ${JSON.stringify(lost)}`);
});

test("**名前で渡す session_id を、const・引数の既定値・呼び出しの位置の字まで拾う**（上の検査の式の対照。拾えなければ上の全数が名ばかりになる）", () => {
  //   The key is joined so that the scan above does not read this sample as this file's own code / 上の走査がこの見本を自分の code と読まないよう、鍵を字のつなぎで書く
  const K = "session" + "_id";
  const src = [
    `function f(a: string, sid: string, x = {}) { h({ ${K}: sid }); }`,
    'f("p", "pos2", {}); f("q", `t${1}`);',
    `const S = "byConst"; h({ ${K}: S });`,
    `const g = (cwd: string, s2 = "byDefault") => ({ ${K}: s2 }); g("c");`,
    `h({ ${K}: nowhere });`,
  ].join("\n");
  const [v, l] = sidByName(src, new Set());
  assert.deepEqual([...v].sort(), ["byConst", "byDefault", "pos2"]);
  assert.deepEqual(l, ["nowhere"]);
});

//   Where the TS tests start a process: is every start of a hook isolated with its whole state folder? (P4 stage 3-6, 2026-11-13:
//   turned from test_contract.py, read through Python's syntax tree, to the TS tests' own spawnSync; team-lead's decision 5, the bind
//   stays when the contract test goes.) No parser: comments are blanked and strings skipped by tsLex, calls are split by hand.
//   The TS tests isolate per file: the head of the file puts the state folder on process.env (a line starting with
//   `process.env.XDG_STATE_HOME = `, MAYNAE_STATE_DIR or MAYNAE_GATE_DIR) and every child inherits it. So a start is isolated when
//     ① its `env` itself reaches one of the three keys (written there, or through a name or a helper defined in the same file), or
//     ② it has no `env`, or its `env` reaches process.env, **and** the file's head sets one of the three keys.
//   The starts looked at are those of files that name the hooks folder; a start whose command is the literal "git", "python3",
//   "bash", "sh", "/bin/sh" or "true" is not a gate. Anything else (the literal "node", process.execPath, a name) counts as one.
//   TS の試験が過程を起こす所で、hooks を起こす所が全数、置き場ごと隔離しているか（段3-6、2026-11-13。相手を test_contract.py（Python の
//   構文木）から TS の試験の spawnSync へ向け直した。決め 5: 契約試験が消えても縛りを残す）。構文の器は使わない（註と文字列は tsLex、呼び出しは手で割る）。
//   TS の試験は file ごとに隔離する: 頭で置き場を process.env に置き（行頭の `process.env.XDG_STATE_HOME = ` など 3 つの鍵のどれか）、子はそれを受け継ぐ。
//   起こす所が「隔離している」とは ① `env` 自身が 3 つの鍵のどれかに辿り着く（直書き、または同じ file の名前・手伝いの関数をたどって）か、
//   ② `env` が無いか process.env に辿り着き、**かつ** file の頭が鍵を置いている、のどちらか。見るのは hooks の置き場を名指す file の起こす所。
//   命令が字の "git"・"python3"・"bash"・"sh"・"/bin/sh"・"true" なら門ではない。それ以外（字の "node"・process.execPath・名前）は門を起こしうる側に数える
const ISO_KEYS = ["XDG_STATE_HOME", "MAYNAE_STATE_DIR", "MAYNAE_GATE_DIR"];
const ISO_NOT_GATE = ['"git"', '"python3"', '"bash"', '"sh"', '"/bin/sh"', '"true"'];
interface IsoStart { line: number; fn: string; kind: "git" | "node" | "other"; arr: boolean; shell: boolean; env: string | null }
interface IsoFile { starts: IsoStart[]; top: boolean; hooks: boolean; code: string; skip: (k: number) => number | undefined }
/** From `from` (just inside an opening bracket) to its closing bracket, split at the top-level commas (strings skipped) /
 *  開き括弧の直後から対の括弧までを、頭の階のカンマで割る（文字列は飛ばす） */
function isoParts(code: string, from: number, skip: (k: number) => number | undefined): string[] {
  const parts: string[] = [];
  let k = from, depth = 1, at = from;
  while (k < code.length) {
    const e = skip(k);
    if (e !== undefined) { k = e; continue; }
    const c = code[k];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) { depth--; if (!depth) break; }
    else if (c === "," && depth === 1) { parts.push(code.slice(at, k)); at = k + 1; }
    k++;
  }
  if (code.slice(at, k).trim()) parts.push(code.slice(at, k));
  return parts;
}
function isoRead(src: string): IsoFile {
  const { code, strs } = tsLex(src);
  const endAt = new Map(strs.map((s) => [s.at, s.end]));
  const skip = (k: number): number | undefined => endAt.get(k);
  const inStr = (k: number): boolean => strs.some((s) => s.at < k && k < s.end);
  const starts: IsoStart[] = [];
  //   A bare call only: `.exec(` is RegExp's, `function spawn(` a definition / 素の呼び出しだけ（`.exec(` は正規表現、`function spawn(` は定義）
  for (const m of code.matchAll(/(?<![.\w$])(spawnSync|spawn|execFileSync|execSync|exec|fork)\s*\(/g)) {
    if (inStr(m.index) || /\bfunction\s+$/.test(code.slice(Math.max(0, m.index - 12), m.index))) continue;
    const from = m.index + m[0].length;
    const parts = isoParts(code, from, skip);
    const a0 = (parts[0] ?? "").trim();
    //   The options: the last argument when it is an object literal; its own top-level properties / 最後の引数が波括弧の字なら、その頭の階の欄
    let props: string[] = [];
    if (parts.length > 1) {
      const last = parts[parts.length - 1];
      const at = from + parts.slice(0, -1).reduce((a, p) => a + p.length + 1, 0) + (last.length - last.trimStart().length);
      if (code[at] === "{") props = isoParts(code, at + 1, skip).map((p) => p.trim());
    }
    const envP = props.find((p) => /^env\s*:/.test(p) || p === "env");
    starts.push({ line: code.slice(0, m.index).split("\n").length, fn: m[1],
      kind: a0 === '"git"' ? "git" : ISO_NOT_GATE.includes(a0) ? "other" : "node",
      arr: (parts[1] ?? "").trim().startsWith("["),
      shell: m[1] === "exec" || m[1] === "execSync" || props.some((p) => /^shell\b/.test(p)),
      env: envP === undefined ? null : envP === "env" ? "env" : envP.replace(/^env\s*:\s*/, "") });
  }
  return { starts, code, skip,
    top: new RegExp(`^process\\.env\\.(?:${ISO_KEYS.join("|")}) = `, "m").test(code),
    hooks: /\bHOOKS\b|["'`]hooks["'`]|\/hooks\//.test(code) };
}
/** The text a name is bound to in the file: `const|let NAME … = <until the statement ends>` and `function NAME(…) {…}`, all of them /
 *  名前が束ねる字: `const|let 名前 … = 文の終わりまで` と `function 名前(…) {…}`（同じ名前は全部） */
function isoDefs(f: IsoFile, name: string): string[] {
  const out: string[] = [];
  const stmt = (from: number): string => {
    let k = from, depth = 0;
    while (k < f.code.length) {
      const e = f.skip(k);
      if (e !== undefined) { k = e; continue; }
      const c = f.code[k];
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) { if (!depth) break; depth--; }
      else if ((c === ";" || c === "\n") && !depth && f.code.slice(from, k).trim()) break;
      k++;
    }
    return f.code.slice(from, k);
  };
  const nm = name.replace(/\$/g, "\\$");
  for (const m of f.code.matchAll(new RegExp(`\\b(?:const|let|var)\\s+${nm}\\b[^=;\\n]*=(?!=)`, "g"))) out.push(stmt(m.index + m[0].length));
  for (const m of f.code.matchAll(new RegExp(`\\bfunction\\s+${nm}\\s*\\(`, "g"))) out.push(stmt(m.index + m[0].length - 1));
  return out;
}
/** Whether an expression reaches a word of `words`, itself or through names defined in the file (3 steps, as the Python version) /
 *  式が words の語に辿り着くか（自身、または同じ file で定義した名前をたどって 3 段まで。Python 版と同じ深さ） */
function isoReach(f: IsoFile, expr: string, words: string[], depth = 0): boolean {
  if (depth > 3 || !expr) return false;
  if (words.some((w) => expr.includes(w))) return true;
  //   Names followed: the expression itself, a function called, a name spread. Not arguments or property values (a common name
  //   like `d` or `st` would reach some unrelated definition) / たどる名前は、式そのもの・呼ぶ関数・`...` で広げる名前だけ（引数や欄の値はたどらない）
  const e = expr.trim();
  const names = new Set([...(/^[A-Za-z_$][\w$]*$/.test(e) ? [e] : []), ...[...e.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]),
    ...[...e.matchAll(/\.\.\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1])]);
  return [...names].some((nm) => isoDefs(f, nm).some((d) => isoReach(f, d, words, depth + 1)));
}
/** The starts of a gate that are not isolated (lines) / 門を起こす所のうち、隔離していない所（行） */
function isoBad(f: IsoFile): number[] {
  if (!f.hooks) return [];
  return f.starts.filter((s) => s.kind === "node").filter((s) => {
    if (s.env !== null && isoReach(f, s.env, ISO_KEYS)) return false;
    return !(f.top && (s.env === null || isoReach(f, s.env, ["process.env"])));
  }).map((s) => s.line);
}
const isoFiles = once((): Record<string, IsoFile> =>
  Object.fromEntries(readdirSync(HERE).filter((x) => /^test_.*\.ts$/.test(x)).sort().map((x) => [x, isoRead(read(join(HERE, x)))])));
const isoAll = (): [string, IsoStart][] => Object.entries(isoFiles()).flatMap(([f, v]) => v.starts.map((s): [string, IsoStart] => [f, s]));
const ISO_FLOOR = { node: 70, git: 34, gateFiles: 28 };   // 実測 73・36・39（2026-11-13）。gateFiles は 2026-12-12 に 30（実測 31）: maynae の写しだった門の試験 24 file を外した。2026-12-16 に 28（実測 29）: recall-guard・verify-guard を消し、その試験 2 file も消えた
//   Starts in a file naming the hooks folder that are not isolated because they start no gate: the count per file, and why /
//   hooks の置き場を名指す file の中で、門を起こさないので隔離していない所。file ごとの数と理由（増やすなら理由を書いて数を上げる）
const ISO_NOT_A_GATE: Record<string, [number, string]> = {
  "test_contract_parts.ts": [7, "死んだ PID を作る空の node・ci_local.mts --key・content-key.ts・deps-map.ts・packages/core の試験 3 本と ratchet-target.ts --check（どれも門でない。門を読み込む所は isolatedEnv を渡している）。deps-map.ts は標準入力から地図を作るだけで書かない。P4 束 9（2026-11-16）までは、消した部品の検査の `const e = isolatedEnv(…)` を同じ名前でたどって隔離に見えていた"],
  "test_defer_and_record.ts": [1, "push-guard.mts の idleStateDir() を読み込んで呼ぶだけ（置き場に書かない。HOME は一時の置き場）"],
  "test_reachability.ts": [1, "束ね役 run_contract.mts を丸ごと起こす（隔離は束ね役と各 file がする）"],
};
const ISO_NO_ARRAY = ["test_ci_declaration.ts", "test_mutation_harness.ts"];   // 走らせ役を起こす手伝い node(args)（P4 束 9、2026-11-16）・口を選んで起こす手伝い（cmd, args）・hooks.json の宣言の命令をそのまま起こす所
const ISO_SHELL = ["test_mutation_harness.ts"];   // hooks.json の宣言の命令をそのまま起こす（isolated(…) を渡す）

test("**過程を起こす所を、命令の形で分けている**（TS の試験の spawnSync など。0 本を「きれい」と読まないための床）", () => {
  const all = isoAll();
  const n = (k: string): number => all.filter(([, s]) => s.kind === k).length;
  const gateFiles = Object.values(isoFiles()).filter((f) => f.hooks && f.starts.some((s) => s.kind === "node")).length;
  const self = isoFiles()[SELF]?.starts.length ?? 0;
  //   床は、読めた呼び出しそのものの数（測っている当のものを見る）。移した・消したときは理由を書いて下げる
  assert.ok(n("node") >= ISO_FLOOR.node && n("git") >= ISO_FLOOR.git && gateFiles >= ISO_FLOOR.gateFiles && self > 0,
    `node ${n("node")}（床 ${ISO_FLOOR.node}）/ git ${n("git")}（床 ${ISO_FLOOR.git}）/ その他 ${n("other")} / hooks を名指して起こす file ${gateFiles}（床 ${ISO_FLOOR.gateFiles}）/ この file ${self}`);
});
test("**hooks を起こす所は、全数、置き場ごと隔離している**（台帳だけ隔離して `gate/` を本物に書く形を塞ぐ）", () => {
  const bad = Object.entries(isoFiles()).map(([f, v]): [string, number[]] => [f, isoBad(v)]).filter(([, l]) => l.length);
  //   名指しの所は file ごとの数で持つ（行の番号は腐る）。数が合わなければ、行を出して赤にする
  assert.deepEqual(Object.fromEntries(bad.map(([f, l]) => [f, l.length])), Object.fromEntries(Object.entries(ISO_NOT_A_GATE).map(([f, v]) => [f, v[0]])),
    `隔離に辿り着かない所（行）: ${JSON.stringify(bad)}。file の頭で \`process.env.XDG_STATE_HOME = …\` などを置くか、env に鍵を書く。門でないなら ISO_NOT_A_GATE に理由と数を書く`);
});
test("**引数を配列の字で書かずにフックを起こす所は、名指しの所だけ**（この形は引数が読みにくい。増やすなら、ここに名指しで足す）", () => {
  const got = Object.entries(isoFiles()).filter(([, v]) => v.hooks).flatMap(([f, v]) => v.starts.filter((s) => s.kind === "node" && !s.arr).map(() => f));
  assert.deepEqual(got, ISO_NO_ARRAY);
});
test("**`shell: true` でフックを起こす所は、名指しの所だけ**（命令が変数の中に在るので、引数からは読めない。**足すなら、名指しで隔離の形を書き、この数を上げること**）", () => {
  const sh = isoAll().filter(([, s]) => s.shell && s.kind === "node");
  assert.deepEqual(sh.map(([f]) => f), ISO_SHELL);
  //   名指しの所も、env 自身が鍵に辿り着く（頭の process.env 任せにしない）
  for (const [f, s] of sh) assert.ok(s.env !== null && isoReach(isoFiles()[f], s.env, ISO_KEYS), `${f}:${s.line}`);
});
const ISO_SAMPLE_HEAD = 'const HOOKS = "x";\n';
test("**隔離を持たない env を、式が拾う**（陽性対照。拾えないなら上の 0 件は何も言っていない）", () => {
  const bad = (body: string, top = false): number => isoBad(isoRead(ISO_SAMPLE_HEAD + (top ? "process.env.MAYNAE_STATE_DIR = d;\n" : "") + body)).length;
  //   頭が鍵を置かない file: env 無し・process.env の写し・台帳だけ隔離・たどれない名前
  assert.equal(bad('spawnSync("node", [GATE]);\nspawnSync("node", [GATE], { env: { ...process.env } });\n'
    + 'spawnSync("node", [GATE], { env: { ...process.env, MAYNAE_GUARD_LOG: l } });\nspawnSync(process.execPath, [g], { input, env });\n'), 4);
  //   頭が鍵を置く file でも、process.env を受け継がない env は拾う
  assert.equal(bad('const e = { FOO: "1" };\nspawnSync("node", [GATE], { env: e });\nspawnSync(cmd, args, { env: { HOME: h } });\n', true), 2);
  //   行をまたいだ呼び出しも数える
  assert.equal(bad('const r = spawnSync("node", [GATE], {\n  input: "x",\n  env: { ...process.env,\n    A: "1" },\n});\n'), 1);
});
test("**正しい形（頭で置き場を置く・env に直書き・手伝いの関数）は通す**（偽陽性を出さない）", () => {
  const f = (body: string, top = false) => isoRead(ISO_SAMPLE_HEAD + (top ? "process.env.XDG_STATE_HOME = d;\n" : "") + body);
  const a = f('spawnSync("node", [GATE]);\nspawnSync("node", [GATE], { input: "{}", env: { ...process.env, A: "1" } });\nconst e2 = { ...process.env };\nspawnSync(cmd, args, { env: e2 });\n', true);
  const b = f('const iso = (st: string) => ({ ...process.env, MAYNAE_GATE_DIR: st });\nfunction mk(st: string) { return { HOME: st, MAYNAE_STATE_DIR: st }; }\n'
    + 'const env = iso(d);\nspawnSync("node", [GATE], { env });\nspawnSync("node", [GATE], { env: mk(d) });\nspawnSync("node", [GATE], { env: { XDG_STATE_HOME: d } });\n');
  //   門でない命令と、文字列・註の中の呼び出しは数えない
  const c = f('spawnSync("git", ["init"]);\nspawnSync("bash", ["-c", c]);\nconst s = \'spawnSync("node", [GATE]);\';\n// spawnSync("node", [GATE]);\nconst m = /x/.exec(l);\n');
  assert.deepEqual([a.starts.length, isoBad(a), b.starts.length, isoBad(b), c.starts.map((s) => s.kind), isoBad(c)], [3, [], 3, [], ["git", "other"], []]);
});

//   ---- Moved from the contract test (P4 段3-5, 2026-11-12): the skill-ops name, the plain-writing table, and the section "母集団の入口と
//   置き場の式" (the state-place formula in 2 files only, the entry's default word, the built paths exist, the two lists exist) ----
//   ---- 契約試験から移した（P4 段3-5、2026-11-12）: skill-ops の名前・plain-writing の表・節「母集団の入口と置き場の式」 ----

//   ★★ **The skill-ops name stays "skill-ops"** (qm's core writes its usage log only for a skill whose manifest `name` is skill-ops:
//   qm's src/skills/usage-log.ts SKILL_USAGE_READER, by qm's letter of 2026-09-25; this side has not read qm's tree). Renaming it makes
//   qm stop writing without an error (family I-23).
//   ★★ **skill-ops の名前は「skill-ops」のまま。**qm の core は manifest の `name` が skill-ops のスキルにだけ使用記録を書く（qm の
//   src/skills/usage-log.ts の SKILL_USAGE_READER。qm の便 2026-09-25 による。こちらは qm の木を見ていない）。変えると qm は黙って書かなくなる（族 I-23）
test("**skill-ops の manifest の名前が「skill-ops」のまま**（qm の core がこの名前でだけ使用記録を書く）", () => {
  const md = join(PLUGIN, "skills", "skill-ops", "SKILL.md");
  const src = existsSync(md) ? read(md) : "";
  const fm = src.startsWith("---") && src.split("---").length >= 3 ? src.split("---")[1] : "";
  const names = [...fm.matchAll(/^name:[ \t]*(\S+)[ \t]*$/gm)].map((m) => m[1]);
  assert.deepEqual(names, ["skill-ops"], `見つけた名前 ${JSON.stringify(names)}。**変えるなら、qm の SKILL_USAGE_READER を同時に変える**`);
});

//   **Only the base and the entry write the state-place formula themselves** (2026-09-16, ②2d). The default had split in two (17 files
//   `ratchet`, 3 `peer-review`) and MAYNAE_STATE_DIR hid it: the review record fell where the gate does not look. The entry is exempt (it
//   checks whether the base exists, so it cannot import it); instead its default word must equal the base's. TS gates are read too.
//   **置き場の式を自分で書いている本は、土台と受け口の 2 本だけ。**（2026-09-16、②2d）既定が 2 つに割れ（17 本が ratchet、3 本が peer-review）、
//   MAYNAE_STATE_DIR が隠していた（読みの記録が門の見ない場所に落ちる）。受け口は免除（土台が在るかを確かめる側なので土台を取り込めない）。
//   代わりに受け口の既定が土台と同じ語であることを見る。TS の門も見る
const SD_EXEMPT = [ENTRY, "lib/gate.mts"];
test("**置き場の式を自分で書いている本が、土台と受け口の 2 本だけ**（既定が割れない）", () => {
  const own: string[] = [];
  //   hooks/ only: how maynae's files taken in (vendor/) name their places is maynae's rule, checked by maynae's CI /
  //   hooks/ だけ。取り込んだ maynae の file（vendor/）の置き場の書き方は maynae の決まりで、maynae の CI が見る
  const files = [...readdirSync(HOOKS).sort(), ...readdirSync(join(HOOKS, "lib")).sort().map((x) => "lib/" + x)];
  for (const f of files) {
    if (!/\.(py|mts)$/.test(f) || SD_EXEMPT.includes(f)) continue;
    for (const ln of read(join(HOOKS, f)).split("\n")) {
      const t = ln.trimStart();
      if (ln.includes("MAYNAE_STATE_DIR") && !["#", "//", "*", "/*"].some((p) => t.startsWith(p))) own.push(`${f}: ${ln.trim().slice(0, 60)}`);
    }
  }
  assert.deepEqual(own, [], `${JSON.stringify(own)}。**割れると、書く側と読む側が別の場所を見て、門が黙って止める**（免除 ${JSON.stringify(SD_EXEMPT)}）`);
});
test("**受け口の既定の置き場が、土台と同じ語**（免除した本が、別の場所へ落ちない）", () => {
  const words = (s: string) => [...s.matchAll(/"(ratchet|peer-review)"\)/g)].map((m) => m[1]);
  const base = words(read(join(HOOKS, "lib", "gate.mts")));
  const disp = words(read(join(HOOKS, ENTRY)));
  assert.ok(base.length > 0 && disp.length > 0 && [...new Set(base)].sort().join() === [...new Set(disp)].sort().join(),
    `土台 ${JSON.stringify(base)} ／ 受け口 ${JSON.stringify(disp)}。**免除は「見ない」ではなく「見る先を変える」**`);
});

//   **The paths a tool builds into this tree exist** (2026-09-15, ②2b-1). A path built with os.path.join(HERE, '..', …) or
//   Path(__file__).parent does not show in grep; moving the tools one level down broke two silently. The tools are not imported (their
//   heads make marks and folders): Python's ast picks the assignments that build a path from __file__ out of allowed parts only and
//   evaluates just those expressions with __file__ set (decision 3: the targets are .py, so python3 -c with ast). Only absolute paths
//   count; paths are compared by their real path (macOS /tmp is a symlink), and the ones that fall outside are counted, not dropped.
//   **器が組み立てた、木の中を指す道が実在する。**（2026-09-15、②2b-1）`os.path.join(HERE, '..', …)` や `Path(__file__).parent` で組み立てる道は
//   grep に映らず、器を 1 階層深く移したとき 2 本が黙って壊れた。本は読み込まない（頭が印や置き場を作る）。Python の ast で、許した部品だけで
//   __file__ から道を組み立てる代入を拾い、その式だけを __file__ を本物にして評価する（決め 3: 相手が .py なので python3 -c の ast）。
//   絶対の道だけを見る。実体で比べ（macOS の /tmp は symlink）、範囲の外に落ちた数も出す
const BP_DIRS = ["plugins/vicara/skills/ratchet-tools/scripts", "plugins/vicara/skills/ratchet-tools/scripts/adapters",
  "plugins/vicara/scripts", "plugins/vicara/hooks"];
//   The allowed callees; anything else in the expression is not evaluated / 許す部品。これ以外が式に出たら評価しない
const BP_FUNCS = ["os.path.join", "os.path.dirname", "os.path.abspath", "os.path.realpath", "os.path.normpath", "Path"];
const BP_PY = String.raw`
import ast, json, os, pathlib, sys
repo, dirs, funcs = sys.argv[1], json.loads(sys.argv[2]), set(json.loads(sys.argv[3]))
OK = (ast.Expression, ast.Call, ast.Attribute, ast.Name, ast.Load, ast.Constant, ast.BinOp, ast.Div, ast.Tuple, ast.Starred)
def dotted(n):
    parts = []
    while isinstance(n, ast.Attribute):
        parts.append(n.attr); n = n.value
    if not isinstance(n, ast.Name):
        return None
    parts.append(n.id)
    return '.'.join(reversed(parts))
def safe(node, env):
    for x in ast.walk(node):
        if isinstance(x, ast.Name):
            if x.id not in env and x.id not in ('os', 'Path', '__file__'):
                return False
        elif isinstance(x, ast.Call):
            f = dotted(x.func)
            if f is None and not (isinstance(x.func, ast.Attribute) and x.func.attr in ('resolve', 'joinpath')):
                return False
            if f is not None and f not in funcs:
                return False
        elif isinstance(x, ast.Attribute):
            if x.attr not in ('parent', 'parents', 'path', 'resolve', 'joinpath', 'dirname', 'abspath', 'realpath', 'normpath', 'join'):
                return False
        elif not isinstance(x, OK):
            return False
    return True
root = os.path.realpath(repo)
bad, hits, skip, files, out = [], 0, [], 0, 0
for d in dirs:
    dd = os.path.join(repo, d)
    if not os.path.isdir(dd):
        skip.append(d + ': 置き場が無い'); continue
    for f in sorted(os.listdir(dd)):
        if not f.endswith('.py'):
            continue
        m = os.path.join(dd, f); files += 1
        try:
            tree = ast.parse(open(m, encoding='utf-8').read())
        except SyntaxError:
            skip.append(d + '/' + f + ': SyntaxError'); continue
        env = {}
        for n in tree.body:
            if not (isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name)):
                continue
            if not safe(n.value, env):
                continue
            try:
                v = eval(compile(ast.Expression(n.value), '<bp>', 'eval'), {'os': os, 'Path': pathlib.Path, '__builtins__': {}}, dict(env, __file__=m))
            except Exception as e:
                skip.append(d + '/' + f + ':' + n.targets[0].id + ': ' + type(e).__name__); continue
            if not isinstance(v, (str, pathlib.Path)):
                continue
            env[n.targets[0].id] = v
            raw = str(v)
            if not os.path.isabs(raw):
                continue
            v = os.path.realpath(raw)
            if not v.startswith(root + os.sep):
                out += 1; continue
            hits += 1
            if not os.path.exists(v):
                bad.append(d + '/' + f + ':' + n.targets[0].id + ' → ' + os.path.relpath(v, root))
print(json.dumps({'bad': bad, 'hits': hits, 'skip': skip, 'files': files, 'out': out}, ensure_ascii=False))
`;
type BpResult = { bad: string[]; hits: number; skip: string[]; files: number; out: number; pyHits?: number; tsHits?: number; pyFiles?: number };
//   **The same check for .mts** (P4, 2026-11-14). The scan above reads only .py, so each bundle that removed a .py shrank it in silence:
//   by bundle 6 the two ratchet-tools folders had 0 .py and 44 path-building lines in .mts were read by nobody. A one-line top-level
//   `const NAME = …;` made only of the allowed parts below, string literals and names found earlier is evaluated with import.meta.url set
//   to the file's own URL. Anything else in the line (arrows, ?:, ||, process.env) is not evaluated
//   **.mts にも同じ確かめ。**（P4、2026-11-14）上の走査は .py だけを読むので、.py を消す束ごとに黙って縮んでいた。束 6 で ratchet-tools の
//   2 つの置き場の .py が 0 本になり、.mts の道を組み立てる 44 行は誰も読んでいなかった。許した部品・字面・先に見つけた名前だけでできた
//   1 行の `const 名前 = …;` を、import.meta.url をその file の本物の URL にして評価する。ほかの字（=>・?:・||・process.env）が在れば評価しない
const realOr = (p: string): string => { try { return realpathSync(p); } catch { return resolve(p); } };   // os.path.realpath と同じく、無くても投げない
const BP_TS_FUNCS: Record<string, (...a: string[]) => string> = {
  join, pyJoin: join, dirname, pyDirname: dirname, resolve, realpathSync: realOr, fileURLToPath: (u: string) => fileURLToPath(u),
};
function bpTs(): BpResult {
  const root = realpathSync(REPO);
  const r: BpResult = { bad: [], hits: 0, skip: [], files: 0, out: 0 };
  for (const d of BP_DIRS) {
    const dd = join(REPO, d);
    if (!existsSync(dd)) continue;   //   置き場が無いことは Python の側が数える
    for (const f of readdirSync(dd).filter((x) => x.endsWith(".mts")).sort()) {
      const m = join(dd, f); r.files++;
      const env: Record<string, string> = {};
      for (const line of read(m).split("\n")) {
        const a = line.match(/^(?:export )?const ([A-Za-z_]\w*)\s*=\s*(.+?);\s*(?:\/\/.*)?$/);
        if (!a) continue;
        const expr = a[2].replaceAll("import.meta.url", "__url");
        const toks = expr.match(/"[^"\\$`]*"|[A-Za-z_]\w*|\s+|./g) ?? [];
        const ok = (t: string): boolean => /^\s+$/.test(t) || /^"[^"\\$`]*"$/.test(t) || t === "(" || t === ")" || t === ","
          || t === "__url" || Object.hasOwn(BP_TS_FUNCS, t) || Object.hasOwn(env, t);
        if (!toks.every(ok) || !toks.some((t) => t === "__url" || Object.hasOwn(env, t))) continue;
        let v: unknown;
        try {
          const names = [...Object.keys(BP_TS_FUNCS), ...Object.keys(env)];
          v = new Function("__url", ...names, `return (${expr});`)(pathToFileURL(m).href, ...Object.values(BP_TS_FUNCS), ...Object.values(env));
        } catch (e) {
          r.skip.push(`${d}/${f}:${a[1]}: ${(e as Error).name}`); continue;
        }
        if (typeof v !== "string") continue;
        env[a[1]] = v;
        if (!isAbsolute(v)) continue;
        const real = realOr(v);
        if (!real.startsWith(root + sep)) { r.out++; continue; }
        r.hits++;
        if (!existsSync(real)) r.bad.push(`${d}/${f}:${a[1]} → ${relative(root, real)}`);
      }
    }
  }
  return r;
}
let bpMemo: BpResult | null = null;
function bp() {
  if (bpMemo) return bpMemo;
  const r = spawnSync("python3", ["-B", "-c", BP_PY, REPO, JSON.stringify(BP_DIRS), JSON.stringify(BP_FUNCS)], { encoding: "utf-8" });
  assert.equal(r.status, 0, `構文木の走査が落ちた: ${(r.stderr ?? "").slice(-300)}`);
  const py: BpResult = JSON.parse(r.stdout), ts = bpTs();
  bpMemo = { bad: [...py.bad, ...ts.bad], hits: py.hits + ts.hits, skip: [...py.skip, ...ts.skip], files: py.files + ts.files, out: py.out + ts.out,
    pyHits: py.hits, tsHits: ts.hits, pyFiles: py.files };
  return bpMemo;
}
test("**器が組み立てた、木の中を指す道が実在する**（`grep` に映らない形）", () => {
  const b = bp();
  assert.deepEqual(b.bad, [], `${JSON.stringify(b.bad)}。**組み立てる道は、走らせるまで壊れたと分からない**`
    + `（本 ${b.files} ／ 道 ${b.hits} ／ 外 ${b.out} ／ 評価できなかった式 ${b.skip.length}）`);
});
//   **Floor ①: not green when no path was seen.** It was once green with 0 paths (the allowance too strict; family C-3)
//   **床①: 1 本も見ていないなら、緑にしない。**許可が厳しすぎて道 0 件で緑だったことがある（族 C-3）
test("**組み立てた道を、1 本以上は見ている**（0 件で緑にならない）", () => {
  //   Per scanner (2026-11-14, P4 bundle 6): with one sum, the .mts paths kept it green when the Python side saw none
  //   走査ごとに見る（2026-11-14、P4 束 6）。和で見ると、Python 側が 0 件でも .mts 側の道で緑のままだった
  //   P4 bundle 8 (2026-11-16): check_wiring.py was the last .py with a built path, so the Python side sees 0 paths. Its floor is now that
  //   it read every tracked .py in the listed folders (a broken .py filter reads none); the .mts side still needs 1 path or more
  //   P4 束 8（2026-11-16）: 道を組み立てる最後の .py が check_wiring.py で、Python 側の道は 0 件になった。Python 側の床は「名簿の置き場の
  //   追跡下の .py を全部読んだ」に替える（.py の絞りを壊すと 1 本も読まない）。.mts 側は今までどおり 1 件以上
  const b = bp();
  //   P4 bundle 9 (2026-11-16): the last .py in the listed folders (mutation_defer.py) is gone, so the Python half read 0 of 0 and could
  //   not go red (target 169 stayed green in the local CI). That half is dropped; while no .py is listed there, the Python side must read
  //   none. A .py added back to those folders turns this red, so the floor is put back when it is needed /
  //   P4 束 9（2026-11-16）: 名簿の置き場の最後の .py（mutation_defer.py）が消え、Python 側は「0 本中 0 本」で赤になれなかった（手元 CI で
  //   的 169 が緑のまま）。その半分を外す。置き場に .py が 1 本も無い間は、Python 側は何も読まないこと。.py が戻れば赤になり、床を戻す合図になる
  const pyListed = pyFiles().filter((f) => BP_DIRS.includes(dirname(f))).length;
  assert.ok(pyListed === 0 && b.pyFiles === 0 && b.tsHits! > 0, `名簿の置き場の .py 追跡下 ${pyListed} 本・読んだ ${b.pyFiles} 本 ／ 道 Python ${b.pyHits} 件 ／ .mts ${b.tsHits} 件。**0 件の緑は、何も主張していない**`);
});
//   **Floor ②: the list rings when it shrinks.** A folder that disappears is otherwise only skipped, silently
//   **床②: 名簿が縮んだら鳴る。**消えた置き場は、これが無いと黙って走査から落ちる
test("**名簿の置き場が、全部実在する**（縮んだら鳴る）", () => {
  const gone = bp().skip.filter((s) => s.includes("置き場が無い"));
  assert.deepEqual(gone, [], `${JSON.stringify(gone)}。**消えた置き場は黙って走査から落ちる。BP_DIRS を直すこと**`);
});
//   **The same floor for check_consolidation.mts's SCAN_DIRS** (2026-09-16, finding 2: two tools held a list and only one had the floor).
//   The tool is not imported; its SCAN_DIRS is read from the source (the array literal of `export const SCAN_DIRS = [...]`, strings only)
//   **兄弟を寄せる器（check_consolidation.mts）の SCAN_DIRS にも同じ床。**（2026-09-16、所見 2）器は読み込まず、
//   source から名簿だけ取る（`export const SCAN_DIRS = [...]` の並び。綴りだけ）
function scanDirsOf(src: string): { dirs: string[]; why: string | null } {
  const m = /^export const SCAN_DIRS = \[([^\]]*)\]/mu.exec(src);
  if (!m) return { dirs: [], why: "SCAN_DIRS が見つからない" };
  const body = m[1].replace(/\/\/[^\n]*/gu, "");
  const items = [...body.matchAll(/"((?:[^"\\]|\\.)*)"/gu)].map((x) => JSON.parse(`"${x[1]}"`) as string);
  return body.replace(/"((?:[^"\\]|\\.)*)"/gu, "").replace(/[\s,]/gu, "") ? { dirs: [], why: "SCAN_DIRS が綴りの並びでない" } : { dirs: items, why: null };
}
test("**兄弟を寄せる器の名簿も、全部実在する**（名簿が 2 つ在るなら床も 2 つ）", () => {
  const { dirs, why } = scanDirsOf(read(join(PLUGIN, "scripts", "check_consolidation.mts")));
  const gone = dirs.filter((d) => !existsSync(join(REPO, d)) || !statSync(join(REPO, d)).isDirectory());
  assert.ok(dirs.length > 0 && !gone.length && !why, `${why ?? JSON.stringify(gone)}。**片方にだけ床を置くと、もう片方が黙って縮む**（置き場 ${dirs.length}）`);
});
