// Whether each branch of the gates was passed at least once (2026-09-13; moved from test_reachability.py in P4 stage 3-6, 2026-11-13).
// A branch is a `record()` call site: the place where the implementation itself says "I passed here". The whole contract run
// (run_contract.mts) is started once with a collector (`NODE_OPTIONS=--import probe/tee.mjs`) that copies every ledger line with its
// writer; branches never passed are compared with the exemptions in data/unreached.json (unreached / state / env).
// The implementation is not touched. Cost: one whole contract run.
// 門の枝が、一度でも通ったか（2026-09-13。P4 段3-6 で test_reachability.py から移した）。
// 枝の定義は `record()` の呼び出し地点（実装が「ここを通った」と自分で名乗る場所）。束ね役（run_contract.mts）を収集器つきで 1 回走らせ、
// 台帳への追記を書き手つきで写して、一度も通らない枝を data/unreached.json の免除（unreached・state・env）と照らす。
//   - 書き手で絞る理由（族 N-104）: 台帳には、試験が record() を直に呼んで書いた行が混ざる。呼び出し地点を通っていないので、通った側に数えない
//   - 門は全部 .mts なので字面で読む（.py の門は 0 本。在れば下の検査が言う）。形は `record(d, "<結果>", "<枝>"`、
//     受け口 dispatch.mts だけは `record("<結果>", "<枝>"` で d を取らない。ここで畳まない（畳むと、並びが変わったときに黙って外れる）
//   - 費用: 束ね役の丸ごと 1 回ぶん。変異の的は 1 件も増やさない
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as GF from "../scripts/gate_files.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = resolve(HERE, "..");
const REPO = resolve(PLUGIN, "..", "..");
const HOOKS = join(PLUGIN, "hooks");
const PROBE = join(HERE, "probe");
const BUNDLER = join(HERE, "run_contract.mts");
const LEDGER = join(PLUGIN, "data", "unreached.json");

type Branch = [file: string, decision: string, rule: string];
const key = (b: readonly string[]): string => b.slice(0, 3).join("\t");
//   The gates taken in from maynae (vendor/, 2026-12-03) are read too; scripts/gate_files.mts knows where / 取り込んだ門も読む
//   (2026-12-13 to 12-15 maynae counted them itself; back here since maynae does not judge its own gates, owner 2026-12-14) /
//   （12-13〜12-15 は maynae が自分で数えた。maynae は自分の門を判じないので戻した。2026-12-14 オーナー）
const gateFiles = (): string[] => GF.gateFiles(HOOKS);
const read = (f: string): string => readFileSync(GF.gatePath(HOOKS, f), "utf-8");

// ---- ① The branches: `record()` call sites ／ 枝を数える ----
/** `[門, decision, rule, 行]` の一覧と、引数がリテラルでない呼び出し。定義の行（function record(）は数えない */
export function callSites(files: string[] = gateFiles(), src: (f: string) => string = read): { named: [string, string, string, number][]; opaque: [string, number, string][] } {
  const named: [string, string, string, number][] = [], opaque: [string, number, string][] = [];
  for (const f of files) {
    const s = src(f);
    const pat = f === "dispatch.mts" ? /(?<!function )\brecord\(([^,()]+), ([^,()]+)[,)]/g : /record\(d, ([^,()]+), ([^,()]+)[,)]/g;
    for (const m of s.matchAll(pat)) {
      const [d, r] = [m[1], m[2]].map((x) => /^"([a-z_0-9]+)"$/.exec(x.trim()));
      const line = s.slice(0, m.index).split("\n").length;
      if (d && r) named.push([f, d[1], r[1], line]);
      else opaque.push([f, line, m[0].slice(0, 60)]);
    }
  }
  return { named, opaque };
}

//   The one readable form in which a TS gate splits on the platform ／ TS の門で platform を分ける、字面で読める唯一の形
const PLATFORM_IF = /if \(process\.platform === "[a-z0-9]+"\) \{/g;

/** 実装が platform で囲んでいる record() の地点（2026-09-13: rc-guard の missing_flag は darwin の中に在り、ubuntu では通らない。名簿に
 *  無かったので GitHub の CI が赤になって初めて分かった）。塊の終わりは波括弧を数えて決める（else の側は塊の外なので囲まれていない）。
 *  塊の中の文字列や註に波括弧が在ると数え違える（いまの 1 か所には無い） */
export function platformGuarded(files: string[] = gateFiles(), src: (f: string) => string = read): Branch[] {
  const out = new Map<string, Branch>();
  for (const f of files) {
    const s = src(f);
    for (const m of s.matchAll(PLATFORM_IF)) {
      let depth = 1, i = m.index + m[0].length;
      while (depth && i < s.length) {
        depth += s[i] === "{" ? 1 : s[i] === "}" ? -1 : 0;
        i++;
      }
      for (const r of s.slice(m.index + m[0].length, i).matchAll(/record\(d, "([a-z_0-9]+)", "([a-z_0-9]+)"/g)) out.set(key([f, r[1], r[2]]), [f, r[1], r[2]]);
    }
  }
  return [...out.keys()].sort().map((k) => out.get(k)!);
}

/** TS の門で、決まった形の外で platform を見ている所（file, 数）。0 件であること（2026-10-30、査読: `if (isDarwin(process.platform)) {`
 *  や空白の無い形を拾い落とすと、ubuntu の CI で初めて赤になる形に戻る）。行ごとの註は見ない */
export function platformLoose(files: string[] = gateFiles(), src: (f: string) => string = read): [string, number][] {
  const out: [string, number][] = [];
  for (const f of files) {
    const s = src(f).replace(/^\s*\/\/.*$/gm, "");
    const n = (s.match(/\bplatform\b/g) ?? []).length - (s.match(PLATFORM_IF) ?? []).length;
    if (n) out.push([f, n]);
  }
  return out;
}

// ---- ② Run, and copy the ledger lines with their writer ／ 走らせて、台帳を書き手つきで写す ----
/** 束ね役を丸ごと 1 回、収集器つきで走らせる。node の子過程は NODE_OPTIONS で写す（probe/tee.mjs）。門でない子（check_wiring.mts など。2026-11-16 までは Python の check_wiring.py）は
 *  台帳を書かないので、写しても行は増えない。NODE_TEST_CONTEXT は外す（受け継ぐと、中の node --test が落ちても rc 0 を返す） */
function collect(tee: string): { status: number | null; stdout: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, RULE_TEE: tee, PYTHONDONTWRITEBYTECODE: "1",
    NODE_OPTIONS: ((process.env.NODE_OPTIONS ?? "") + " --import=" + join(PROBE, "tee.mjs")).trim() };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync("node", [BUNDLER], { cwd: REPO, env, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1024 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout ?? "" };
}

/** 束ね役の出力から、落ちた検査を 1 件 1 文字列で返す。名前の下の詳細の行（6 字下げ）も ／ でつなぐ（2026-11-09。名前だけを刷っていて、
 *  「足された: … ／ 変わった: …」を見るのに契約試験を回し直した）。詳細は 1 件 600 字で切る */
export function failedLines(out: string): string[] {
  const got: string[] = [];
  let cur = false;                       // 直前の検査の行が ✗ だったか（✓ の後の字下げは詳細ではない）
  for (const l of out.split("\n")) {
    const head = l.trimStart();
    if (head.startsWith("✓") || head.startsWith("✗")) {
      cur = head.startsWith("✗");
      if (cur) got.push(l.trim());
    } else if (cur && l.startsWith("      ") && head) {
      got[got.length - 1] = Array.from(got[got.length - 1] + " ／ " + head).slice(0, 600).join("");
    } else cur = false;
  }
  return got;
}

type Pair = [who: string, row: Record<string, unknown>];
/** 写した行を [書き手, 台帳の行] で返す。壊れた行は落とすが、数える */
export function rows(tee: string): { good: Pair[]; broken: number } {
  const good: Pair[] = [];
  let broken = 0;
  if (!existsSync(tee)) return { good, broken };
  for (const raw of readFileSync(tee, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    try {
      const w = JSON.parse(line);
      const row = JSON.parse(w.line);
      if (typeof row !== "object" || row === null) throw new Error("not a row");
      good.push([String(w.argv0 ?? "?"), row]);
    } catch { broken++; }
  }
  return { good, broken };
}

/** 通った (門, decision, rule)。byWriter を落とすと合成の書き手が混ざる（陰性対照で使う）。書き手は門の file（`<門>.mts`）、
 *  壊した門の写し（`broken_<門>.mts`）、門を同じ process の中で呼ぶ TS の試験（`test_gate_<門の名から -guard を外す>.ts`）のどれか */
export function reached(pairs: Pair[], byWriter = true): Set<string> {
  const out = new Set<string>();
  for (const [who, row] of pairs) {
    const [h, d, r] = [row.hook, row.decision, row.rule];
    if (!(typeof h === "string" && h && typeof d === "string" && d && typeof r === "string" && r)) continue;
    const f = h + ".mts";
    if (byWriter && ![f, "broken_" + f, "test_gate_" + h.replace(/-guard$/, "") + ".ts"].includes(who)) continue;
    out.add(key([f, d, r]));
  }
  return out;
}

// ---- The checks that need no run ／ 走らせずに見る検査 ----
const { named, opaque } = callSites();
const branches = new Map(named.map(([f, d, r]) => [key([f, d, r]), [f, d, r] as Branch]));

test("落ちた検査は、詳細の行（足された・変わった）も一緒に刷る（2026-11-09。名前だけで原因を探すのに時間がかかった）", () => {
  //   落ちた検査の見本（束ね役の check() と同じ刷り方: 名前の行、その下に 6 字下げの詳細の行）
  const fs = failedLines("  ✓ [機構] 甲\n  ✗ [機構] **試験が本物の台帳に触っていない**\n      足された: ['body-context/x.done'] ／ 変わった: []\n  ✗ [機構] 乙\tnote\n  ✓ [機構] 丙\n");
  assert.equal(fs.length, 2, JSON.stringify(fs));
  assert.ok(fs[0].includes("body-context/x.done"), fs[0]);
  assert.ok(fs[1].startsWith("✗ [機構] 乙"), fs[1]);
});

test("枝の読み方: 門は `record(d, \"結果\", \"枝\"`、受け口は d を取らず定義の行は数えず、リテラルでない引数は読めない側に数える", () => {
  const src: Record<string, string> = {
    "x-guard.mts": '// 門\nrecord(d, "deny", "a_b");\n  record(d, kind, "c");\nrecord(d, "pass", "no_target", { n: 1 });\n',
    "dispatch.mts": 'function record(decision, rule) {}\nrecord("pass", "base_missing");\n',
  };
  const got = callSites(Object.keys(src).sort(), (f) => src[f]);
  assert.deepEqual(got.named, [["dispatch.mts", "pass", "base_missing", 2], ["x-guard.mts", "deny", "a_b", 2], ["x-guard.mts", "pass", "no_target", 4]]);
  assert.deepEqual(got.opaque.map(([f, l]) => [f, l]), [["x-guard.mts", 3]]);
});

test("platform で囲まれた枝の読み方: 決まった形の塊の中だけを拾い、else の側は拾わず、決まった形の外で platform を見る所は数に出す", () => {
  const src: Record<string, string> = {
    "x-guard.mts": 'if (process.platform === "darwin") {\n  if (a) { record(d, "deny", "in_mac"); }\n} else {\n  record(d, "deny", "elsewhere");\n}\n// platform の註は見ない\n',
    "y-guard.mts": 'if (isDarwin(process.platform)) { record(d, "deny", "loose"); }\n',
  };
  const files = Object.keys(src).sort();
  assert.deepEqual(platformGuarded(files, (f) => src[f]), [["x-guard.mts", "deny", "in_mac"]]);
  assert.deepEqual(platformLoose(files, (f) => src[f]), [["y-guard.mts", 1]]);
});

test("通った枝の数え方: 書き手が門・壊した門の写し・その門の TS の試験のときだけ数え、試験が record() を直に呼んだ行は数えない", () => {
  const row = (rule: string) => ({ hook: "x-guard", decision: "deny", rule });
  const pairs: Pair[] = [["x-guard.mts", row("a")], ["broken_x-guard.mts", row("b")], ["test_gate_x.ts", row("c")], ["drv.mts", row("z")], ["x-guard.mts", { hook: "x-guard" }]];
  assert.deepEqual([...reached(pairs)].sort(), ["a", "b", "c"].map((r) => key(["x-guard.mts", "deny", r])));
  assert.equal(reached(pairs, false).size, 4);
});

test("門に .py は無い（枝は .mts を字面で読む。.py の門が在ると、その枝を黙って数えない）", () => {
  assert.deepEqual(readdirSync(HOOKS).filter((x) => x.endsWith(".py")), []);
});

// **床。** 列挙が壊れて 0 件になると、下の検査は全部緑になる（族 I-13）
const gates = new Set(GF.gateFiles(HOOKS).filter((f) => f.endsWith("-guard.mts") || f === "dispatch.mts" || f === "review-recorder.mts"));
test("門はすべて、台帳に名乗る地点を持つ（リテラルでない呼び出しも「名乗っている」に数える）", () => {
  const speaks = new Set([...named.map(([f]) => f), ...opaque.map(([f]) => f)]);
  assert.ok(gates.size >= 20, `門 ${gates.size} 本`);
  assert.deepEqual([...gates].filter((f) => !speaks.has(f)).sort(), [], "名乗らない門");
});

test("綴りが読めない門は 1 本まで（増えると、この段が見る枝が黙って減る）", () => {
  const lit = new Set(named.map(([f]) => f));
  const only = [...gates].filter((f) => !lit.has(f)).sort();
  assert.ok(only.length <= 1, `${only.length} 本が読めない: ${JSON.stringify(only)}`);
});

test("枝の列挙が生きている（100 を下回ったら列挙を疑う）", (t) => {
  t.diagnostic(`呼び出し地点 ${named.length + opaque.length} ／ 枝（門,decision,rule）${branches.size} ／ 引数がリテラルでない ${opaque.length}`);
  assert.ok(branches.size >= 100, `枝 ${branches.size} 件。record() の書き方が変わった可能性`);
});

// ---- The exemptions (data/unreached.json) ／ 名簿 ----
//   欄は 3 つ。分ける軸は「試験で作れるか」（2026-09-13、独立レビューの指摘）: `unreached`（どこでも通らない。両方向に鳴る）・
//   `state`（作れる。空にするのが仕事）・`env`（作れない。実装が platform で囲んでいる）。経緯は unreached.json の `_why`
interface Item { file?: string; decision?: string; rule?: string; kind?: string; why?: string }
const want = JSON.parse(readFileSync(LEDGER, "utf-8")) as Record<string, unknown>;
const items = (k: string): Item[] => (Array.isArray(want[k]) ? (want[k] as Item[]) : []);
const trip = (k: string): Set<string> => new Set(items(k).map((x) => key([String(x.file), String(x.decision), String(x.rule)])));
const listed = trip("unreached"), stated = trip("state"), envd = trip("env");
const exempt = new Set([...stated, ...envd]);   // 免除は両方合わせて数える。どちらに置いても「鳴らない」ことに変わりはない
const KIND: Record<string, string> = { state: "作業の状態に依る", env: "実装が platform で分岐している" };

test("免除の `kind` が、欄ごとの 1 語と合っている（`state`→作業の状態に依る ／ `env`→実装が platform で分岐している）", () => {
  const bad = Object.entries(KIND).flatMap(([k, w]) => items(k).filter((x) => x.kind !== w).map((x) => [k, x.file, x.rule, x.kind]));
  assert.deepEqual(bad, []);
});

for (const [k, capk] of [["state", "state_max"], ["env", "env_max"]] as const) {
  test(`\`${k}\` が上限を超えていない（上限も名簿が持つ。上げるなら、上げる理由を \`_why\` に書く）`, (t) => {
    const n = items(k).length, cap = want[capk];
    t.diagnostic(`${k}: いま ${n} / 上限 ${cap}`);
    assert.ok(typeof cap === "number" && n <= cap, `${k} が ${n} 件で上限 ${cap} を超えた`);
  });
}

test("名簿の全項が `why` を持つ（言い訳の置き場にしない）", () => {
  const all = ["unreached", "state", "env"].flatMap((k) => items(k));
  assert.ok(all.length >= 1, "名簿が 1 項も読めていない");
  assert.deepEqual(all.filter((x) => !(x.why ?? "").trim()).map((x) => [x.file, x.rule]), []);
});

test("platform で囲まれた枝は、`env` に在る（実装が環境で分岐しているので、他の台では通らない。CI に教わる前に名簿が言う）", (t) => {
  const pg = platformGuarded();
  t.diagnostic(`囲まれた地点 ${pg.length} 件`);
  assert.deepEqual(pg.filter((b) => !envd.has(key(b))), [], "`env` に足して `kind` に理由を書くこと");
});

test("TS の門は platform を決まった形でだけ分ける（`if (process.platform === \"…\") {`。ほかの形は囲まれた枝を字面で拾えない）", () => {
  assert.deepEqual(platformLoose(), []);
});

test("`env` の枝は、すべて実装が platform で囲んでいる（逆側。試験で作れるなら `state` へ）", () => {
  const pg = new Set(platformGuarded().map(key));
  assert.deepEqual([...envd].filter((k) => !pg.has(k)).sort(), []);
});

test("名簿の枝が、すべて実装に在る（腐り止め。無ければ消すか、書き直す）", (t) => {
  t.diagnostic(`名簿 ${listed.size}＋免除 ${exempt.size} 件`);
  assert.deepEqual([...listed, ...exempt].filter((k) => !branches.has(k)).sort(), []);
});

// ---- The checks that need the whole run (once, shared) ／ 丸ごとの走りが要る検査（1 回だけ走らせて使い回す） ----
const td = mkdtempSync(join(tmpdir(), "reach-"));
after(() => rmSync(td, { recursive: true, force: true }));
interface Run { status: number | null; stdout: string; pairs: Pair[]; broken: number; got: Set<string>; loose: Set<string> }
let memo: Run | null = null;
function theRun(): Run {
  if (!memo) {
    const tee = join(td, "tee.jsonl");
    const r = collect(tee);
    const { good, broken } = rows(tee);
    memo = { ...r, pairs: good, broken, got: reached(good), loose: reached(good, false) };
    console.log(`  到達: 写した行 ${good.length}、壊れた行 ${broken} ／ 通った枝 ${memo.got.size}（書き手で絞らないと ${memo.loose.size}）`);
  }
  return memo;
}

test("契約試験が緑のまま（収集器が試験を歪めていない）", () => {
  const r = theRun();
  //   落ちた検査の名前を出す（2026-09-25、codereview: 最終行だけだと、どの検査が落ちても同じ定数の 1 行になる）
  const ng = failedLines(r.stdout);
  assert.equal(r.status, 0, `rc=${r.status}。落ちた検査 ${ng.length} 件: ${JSON.stringify(ng.slice(0, 5))}`
    + (ng.length ? "" : `。✗ が 1 行も無い。末尾: ${JSON.stringify(r.stdout.trim().split("\n").slice(-1))}`));
});

test("収集器が効いている（写した行が 500 を超える）", () => {
  const r = theRun();
  assert.ok(r.pairs.length > 500, `${r.pairs.length} 行しか写せていない（壊れた行 ${r.broken}）。NODE_OPTIONS か RULE_TEE を疑う`);
});

test("書き手の選り分けが効いている（陰性対照: 絞ると数が減る。絞っても同じなら、合成の書き手を落とせていない）", () => {
  const r = theRun();
  assert.ok([...r.loose].some((k) => !r.got.has(k)), `絞ると ${r.loose.size} → ${r.got.size}`);
});

//   **The taken-in gates' branches that maynae's own tests reach** (2026-12-12): vicara took out its copies of the gate-only tests, and the
//   pin records, per taken-in gate, the branches maynae's tests reach at the vendor commit (the local CI's clone check runs them again and
//   is red when the list differs). They count as reached here /
//   **取り込んだ門の枝のうち、maynae 自身の試験が通すもの**（2026-12-12）: vicara は門だけを試す写しの試験を外した。取り込みの記録が、
//   取り込んだ版の maynae の試験が通す枝を門ごとに持つ（手元 CI の clone の段が走らせ直し、違えば赤）。ここでは通ったに数える
const PIN = join(REPO, "vicara", "oss", "maynae-pin.json");
const byMaynae = new Set(Object.entries((JSON.parse(readFileSync(PIN, "utf-8")) as { vendor?: { reached?: Record<string, string[]> } }).vendor?.reached ?? {})
  .flatMap(([rel, ds]) => ds.map((x) => key([rel.split("/").pop() ?? rel, ...x.split("/")]))));
test("取り込んだ門の枝のうち maynae の試験が通すものを、取り込みの記録から読めている（0 なら記録の形を疑う）", (t) => {
  t.diagnostic(`maynae の試験が通す枝 ${byMaynae.size} 件（うち実装に在る ${[...byMaynae].filter((k) => branches.has(k)).length} 件）`);
  assert.ok([...byMaynae].filter((k) => branches.has(k)).length >= 100, `${byMaynae.size} 件`);
});

//   **本体。** 両方向を別々に言う（「違う」だけでは直し方が逆を踏む）
test("名簿に無い枝が、新しく通らなくなっていない（試験を足すか、名簿に足して理由を書く）", () => {
  const r = theRun();
  const newly = [...branches.keys()].filter((k) => !r.got.has(k) && !byMaynae.has(k) && !listed.has(k) && !exempt.has(k)).sort();
  assert.deepEqual(newly.slice(0, 5).map((k) => k.split("\t")), [], `${newly.length} 件`);
});

test("名簿の枝が、通るようになっていたら外す（名簿は縮む一方）", () => {
  const r = theRun();
  const gone = [...listed].filter((k) => r.got.has(k) || byMaynae.has(k)).sort();
  assert.deepEqual(gone.slice(0, 5).map((k) => k.split("\t")), [], `${gone.length} 件が通った。名簿から消すこと`);
});
