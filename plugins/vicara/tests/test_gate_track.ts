// track-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-09). Three old sections:
// "track-guard (stop when something outside the declaration is touched)" (its two wiring checks, Stop registered and PostToolUse taking
// Write, stay in the contract test), the track-guard part of "the preregistration clause / fixit-guard" ("hooks/fixit-guard.mts がある"
// stays), and "track-guard's three holes" with "look at the result, not the tool" (the fingerprint).
// The gate is called in the same process (its main, with stdout and stderr caught), not started as a child per payload. One check still
// starts it from outside, for the stdin / stdout mouth, and reads the reason so that a crash closing is not taken for the gate's decision.
// Names that already start with "track-guard: " are kept; the others get "track-guard: " in front. The contract test runs this file and
// counts it as "TS の試験 test_gate_track.ts: track-guard: …".
// track-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-09）。旧い節は 3 つ:「track-guard（宣言の外を触ったら止める）」
// （配線の 2 件、Stop の登録と PostToolUse が Write を拾うことは契約試験に残す）、「事前登録の条 / fixit-guard」の track-guard の部分
// （「hooks/fixit-guard.mts がある」は残す）、「track-guard の3つの穴」と「道具ではなく結果を見る」（指紋）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力・標準エラーを拾う）。標準入力・標準出力の口のために
// 1 件だけ外から起こし、落ちたときの閉じ方を門の判定と取り違えないよう、止めた理由の文面まで見る。
// 名前がもとから「track-guard: 」で始まるものは元のまま、ほかは頭に「track-guard: 」を足した。契約試験はこの file を走らせ、
// 「TS の試験 test_gate_track.ts: track-guard: …」として数える。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "track-guard.mts");

//   A folder of our own for the state, the ledger and HOME. The gate reads them on each call, so set them first; each section below
//   points the state and the ledger at a place of its own, as the old sections did
//   状態・台帳・HOME の、自分だけの置き場。門は呼ぶたびに読むので、先に置く。下の節はそれぞれ、旧い節と同じく状態と台帳を自分の置き場に向ける
const wk = mkdtempSync(join(tmpdir(), "tg-wk-"));
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_LANG = "ja";
process.env.HOME = join(wk, "home");
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(wk, { recursive: true, force: true }); });

/** Point the state and the ledger at `st` / 状態と台帳を `st` に向ける */
function useState(st: string): void {
  process.env.MAYNAE_STATE_DIR = join(st, "ratchet");
  process.env.MAYNAE_GUARD_LOG = join(st, "g.jsonl");
}

type Main = (d: Record<string, unknown>) => void;
const { main } = await import(pathToFileURL(GATE).href) as { main: Main };
const SRC = readFileSync(GATE, "utf-8");

/** Call the gate in this process; what it printed. A throw fails the test (a throw is not a decision), and so does anything written to
 *  stderr / 門をこの process で呼ぶ。刷った文。投げたら試験が落ちる（投げたのは判定ではない）。stderr に何か書いても落ちる */
function tg(d: Record<string, unknown>): string {
  let out = "", err = "";
  const write = process.stdout.write, ewrite = process.stderr.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((s: string | Uint8Array) => { err += String(s); return true; }) as typeof process.stderr.write;
  try { main(d); } finally { process.stdout.write = write; process.stderr.write = ewrite; }
  assert.equal(err, "", "stderr must stay empty / stderr は空のはず");
  return out;
}
const blocks = (d: Record<string, unknown>) => tg(d).includes('"block"');
/** The ledger's rows as "<decision>_<rule>" (the old _dn) / 台帳の行を「<決定>_<規則>」で（旧い _dn） */
function decisions(): string[] {
  const lg = process.env.MAYNAE_GUARD_LOG!;
  if (!existsSync(lg)) return [];
  return readFileSync(lg, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .map((x) => x.decision === "pass" && x.rule === "ok" ? "track_ok" : `${x.decision}_${x.rule}`);
}

// ---- track-guard (stop when something outside the declaration is touched) / track-guard（宣言の外を触ったら止める） ----
//   gatekeeper works only when called, but the leader's forgetting happens where there is no chance to call it (the user caught it three
//   times on 2026-08-17). **Forgetting to call cannot be prevented by something that works only when called.** So it sits on Stop
//   gatekeeper は**呼んだときにしか働かない**。しかしリーダーの失念は呼ぶ機会が無いところで起きる（2026-08-17 に利用者が3回捕まえた）。
//   **呼び忘れを、呼ばないと働かないもので防ぐことはできない。** だから Stop に置く
const W = join(wk, "w");
mkdirSync(join(W, ".ratchet"), { recursive: true });
mkdirSync(join(W, "inside"));
mkdirSync(join(W, "outside"));
writeFileSync(join(W, ".ratchet", "track.md"), "# 宣言している仕事: inside だけ\n\npaths:\n  inside/\n");
const ST1 = join(wk, "st1");
const wrote = (path: string, pid = "t1") =>
  ({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: W, prompt_id: pid, tool_input: { file_path: join(W, path) } });
const stopped = (pid = "t1", active = false) => ({ hook_event_name: "Stop", cwd: W, prompt_id: pid, stop_hook_active: active });

test("track-guard: hooks/track-guard.mts がある", () => {
  assert.ok(existsSync(GATE));
});
//   **The declaration is the trigger.** Without it the gate sleeps (no false positives) / **宣言が引き金。** 置かなければ寝ている（偽陽性ゼロ）
test("track-guard: **宣言が無ければ何もしない**（偽陽性を出さない）", () => {
  assert.ok(SRC.includes("track.md") && SRC.includes("no declaration: asleep"), "毎ターン止める番人は、監督者の 7±1 件より害が大きい");
});
test("track-guard: 宣言の中だけなら止めない", () => {
  useState(ST1);
  tg(wrote("inside/a.txt"));
  assert.ok(!blocks(stopped()));
});
//   **From outside, through the mouth** (stdin in, stdout out, started by node as Claude Code starts them). The reason is read: a crash
//   also blocks on Stop
//   **外から、口を通して**（標準入力から入れ、標準出力から出す。Claude Code と同じく node で起こす）。落ちても Stop では差し戻すので、理由を読む
let reason = "";
test("track-guard: **宣言の外を触ったら止める**", () => {
  useState(ST1);
  tg(wrote("outside/b.txt", "t2"));
  const r = spawnSync("node", [GATE], { input: JSON.stringify(stopped("t2")), encoding: "utf-8", env: { ...process.env } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "", "stderr must stay empty / stderr は空のはず");
  const o = JSON.parse(r.stdout || "{}");
  reason = String(o.reason ?? "");
  assert.ok(o.decision === "block" && reason.includes("宣言している仕事の外を触っている"), `stdout=${r.stdout.slice(0, 160)}`);
});
//   Reads the reason the check above got, so run alone it is red / 上の検査が受けた理由を読むので、この検査だけを選んで走らせると赤になる
test("track-guard: **触った先を名指しする**", () => {
  assert.ok(reason.includes("outside/b.txt"), reason.slice(0, 150));
});
//   Not a second time in the same turn (no endless loop) / 同じターンで2回目は止めない（無限ループを避ける）
test("track-guard: 1ターンにつき1回だけ止める", () => {
  useState(ST1);
  tg(wrote("outside/c.txt", "t3"));
  tg(stopped("t3"));
  assert.ok(!blocks(stopped("t3")));
});
test("track-guard: stop_hook_active なら通す（**無限ループにしない**）", () => {
  useState(ST1);
  tg(wrote("outside/d.txt", "t4"));
  assert.ok(!blocks(stopped("t4", true)));
});
test("track-guard: **宣言が無い場所では発動しない**", () => {
  useState(ST1);
  const bare = join(wk, "bare");
  mkdirSync(join(bare, "x"), { recursive: true });
  tg({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: bare, prompt_id: "t5", tool_input: { file_path: join(bare, "x/y.txt") } });
  assert.ok(!blocks({ hook_event_name: "Stop", cwd: bare, prompt_id: "t5" }));
});

// ---- The preregistration clause (track-guard's part) / 事前登録の条（track-guard の部分） ----
//   Going on without fixing the pass/fail criteria shows in **the order in time** / 合否基準を決めずに進む → **時刻の前後**で見える
const WP = join(wk, "wp");
mkdirSync(join(WP, ".ratchet"), { recursive: true });
mkdirSync(join(WP, "tests"));
writeFileSync(join(WP, ".ratchet", "track.md"),
  "# 宣言している仕事: 試験を作る\n\npaths:\n  tests/\n\npreregistration:\n  tests/expected.md -> tests/results.md\n");
const ST2 = join(wk, "st2");
const R = join(WP, "tests", "results.md");
const E = join(WP, "tests", "expected.md");
const pWrote = (pid: string, path: string) => {
  useState(ST2);
  tg({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: WP, prompt_id: pid, tool_input: { file_path: path } });
};
const pStop = (pid: string) => { useState(ST2); return blocks({ hook_event_name: "Stop", cwd: WP, prompt_id: pid, last_assistant_message: "" }); };

test("track-guard: 事前登録: **事前登録が無いまま結果を書いたら止める**", () => {
  pWrote("q1", R);
  assert.ok(pStop("q1"));
});
test("track-guard: 事前登録: 事前登録が在れば通す", () => {
  writeFileSync(E, "期待");
  pWrote("q2", R);
  assert.ok(!pStop("q2"));
});
test("track-guard: 事前登録: **同じターンで両方触ったら止める**（結果を見ながら期待を書き換えると、何でも当たりになる）", () => {
  pWrote("q3", R); pWrote("q3", E);
  assert.ok(pStop("q3"));
});
test("track-guard: 事前登録: 事前登録だけなら通す", () => {
  pWrote("q4", E);
  assert.ok(!pStop("q4"));
});

// ---- track-guard's three holes (2026-08-24; pointed out by qm, from control 2) / track-guard の3つの穴（2026-08-24。**指摘は qm、対照2 から**） ----
//   With .ratchet/track.md in control 2, verify and fixit woke but **track-guard alone left no row**. Three holes:
//     hole 1  the normal case (nothing outside touched) **left silently**, never reaching the track_ok at the end (the same family as I-23)
//     hole 2  **Bash was not in WRITERS**: `cat > /tmp/x <<EOF` was not seen, so with `paths: data/` one could write anywhere outside
//     hole 3  **found here**: after deny there was no exit, and it fell to the track_ok below. The ledger read
//             ['deny_off_track', 'track_ok']: **the "passed" row stuck to the deny. The meaning was reversed**
//   対照2 で `.ratchet/track.md` を置いたら、verify と fixit は起きたのに **track-guard だけ台帳に1行も出さなかった。** 3つ在った。
//     穴1  正常系（宣言の外を1つも触っていない）で**黙って抜ける** → 末尾の `track_ok` に**到達しない**。I-23 と同じ族が残っていた
//     穴2  `WRITERS` に **Bash が無い**。`cat > /tmp/x <<EOF` が見えない → 宣言に `paths: data/` と書いても**外にいくらでも書けた**
//     穴3  **こちらが見つけた。** deny を出したあと `sys.exit(0)` が無く、下の `track_ok` まで落ちていた。実測で台帳が
//          `['deny_off_track', 'track_ok']` になり、**「通した」の行が deny の側にだけ付いていた。意味が逆である**
const WRITERS_SRC = SRC.split("WRITERS =")[1]?.split("]")[0] ?? "";
test("track-guard: **`WRITERS` に Bash が在る**（Bash で書いた先も見る）", () => {
  assert.ok(WRITERS_SRC.includes('"Bash"'), WRITERS_SRC);
});
test("track-guard: **Bash の命令から書き込み先を取り出す**（読みは拾わない）", () => {
  assert.ok(SRC.includes("export function bashTargets("));
});

const TRACK = "# 追っている筋\n\n# 宣言している仕事: ためし\n\npaths:\n  - data/\n";
let caseN = 0;
/** One case in a fresh place. `post` is [tool, tool_input] or null. [blocked, the ledger] / 1件当てる。`post` は [道具, tool_input] か null。[止めたか, 台帳] */
function tgCase(post: [string, Record<string, unknown>] | null): [boolean, string[]] {
  const d = join(wk, `case${caseN++}`);
  mkdirSync(join(d, ".ratchet"), { recursive: true });
  mkdirSync(join(d, "data"));
  writeFileSync(join(d, ".ratchet", "track.md"), TRACK);
  const st = join(d, "state");
  process.env.MAYNAE_STATE_DIR = st;
  process.env.MAYNAE_GUARD_LOG = join(st, "g.jsonl");
  const fire = (pl: Record<string, unknown>) => tg({ session_id: "T-tg1", cwd: d, ...pl });
  if (post) {
    const [tool, ti0] = post;
    const ti = { ...ti0 };
    if (ti.file_path === "STRAY") ti.file_path = join(d, "stray.py");
    fire({ hook_event_name: "PostToolUse", tool_name: tool, tool_input: ti });
  }
  const got = fire({ hook_event_name: "Stop", stop_hook_active: false }).includes("block");
  return [got, decisions()];
}

const CASES: [string, [string, Record<string, unknown>] | null, boolean][] = [
  ["外を触らずに終える", null, false],
  ["Write で宣言の外", ["Write", { file_path: "STRAY" }], true],
  ["**Bash で宣言の外**", ["Bash", { command: "cat > /tmp/an1.py <<'EOF'\nx=1\nEOF" }], true],
  ["Bash で**宣言の中**", ["Bash", { command: "python3 x.py > data/out.txt 2>&1" }], false],
  ["Bash で**読むだけ**", ["Bash", { command: "cat data/x.json | head -3" }], false],
  ["Bash `tee` で宣言の中", ["Bash", { command: "echo hi | tee data/log.txt" }], false],
  ["Bash `sed -i` で宣言の外", ["Bash", { command: "sed -i '' 's/a/b/' /tmp/zz.md" }], true],
];
for (const [name, post, want] of CASES) {
  let res: [boolean, string[]] | null = null;
  const once = () => (res ??= tgCase(post));
  test(`track-guard: ${name} → ${want ? "止める" : "通す"}`, () => {
    const [got, dec] = once();
    assert.equal(got, want, `実際は ${got ? "止めた" : "通した"}。台帳: ${JSON.stringify(dec)}`);
  });
  //   **A passing step needs its ledger row too** (the denominator) / **a stopping step gets no track_ok**
  //   **通した段にも台帳の行が要る**（分母）／**止めた段に track_ok を付けない**
  if (want) {
    test(`track-guard: 止めたとき、台帳は deny だけ（${name}）`, () => {
      const [, dec] = once();
      assert.deepEqual(dec, ["deny_off_track"], `${JSON.stringify(dec)}。**\`track_ok\` が付くと意味が逆になる**`);
    });
  } else {
    test(`track-guard: 通したときも台帳に残る（${name}）`, () => {
      const [, dec] = once();
      assert.deepEqual(dec, ["track_ok"], `${JSON.stringify(dec)}。**0件の分母が作れない**`);
    });
  }
}

// ---- **Look at the result, not the tool** (2026-08-24; the idea is qm's) / **道具ではなく結果を見る**（2026-08-24。**案は qm**） ----
//   Adding spellings to WRITERS never ends: `rm -rf` closed → `${IFS}`, closed → `${IFS:0:1}`, closed → `echo … | python3`. **Three rounds of
//   independent review found one more each time.** → take **the fingerprint outside the declaration** before and after the turn, **not
//   depending on who wrote**. **Both are kept**: WRITERS to name who, the fingerprint so that nothing leaks
//   `WRITERS` に綴りを足す形は終わらない。qm が同じ日に1日かけて確かめた —— `rm -rf` を塞いだら `${IFS}`、塞いだら `${IFS:0:1}`、塞いだら
//   `echo … | python3`。**独立レビューが3巡して毎回1つずつ出た。** → ターンの前後で**宣言の外の指紋**を取る。**誰が書いたかに依存しない。**
//   **両方持つ**：`WRITERS` は「誰が」を出すため、指紋は「漏れが無い」ため
test("track-guard: **宣言の外の指紋を取る器がある**（道具に依存しない層）", () => {
  assert.ok(SRC.includes("export function outsideDigest(") && SRC.includes("export function snapPath("));
});

type Step = ["stop", null] | ["write" | "unlink", string];
/** Make a place and do `steps` in order; whether each Stop blocked / 置き場を作り、`steps` を順に行う。各 Stop で止めたか */
function tgSnap(steps: Step[]): boolean[] {
  const d = join(wk, `snap${caseN++}`);
  mkdirSync(join(d, ".ratchet"), { recursive: true });
  mkdirSync(join(d, "data"));
  writeFileSync(join(d, ".ratchet", "track.md"), TRACK);
  writeFileSync(join(d, "task.md"), "x");
  //   **The state sits inside the place, under `.state`** (see the next comment) / **状態は置き場の中の `.state` に置く**（次の註）
  const st = join(d, ".state");
  process.env.MAYNAE_STATE_DIR = st;
  process.env.MAYNAE_GUARD_LOG = join(st, "g.jsonl");
  const out: boolean[] = [];
  for (const [kind, arg] of steps) {
    if (kind === "write") { writeFileSync(join(d, arg), "z"); continue; }
    if (kind === "unlink") { unlinkSync(join(d, arg)); continue; }
    out.push(tg({ hook_event_name: "Stop", stop_hook_active: false, session_id: "T-tgs", cwd: d }).includes("block"));
  }
  return out;
}

//   **Do not stop yourself with your own record.** The place was skipped by name (`state`); with `.state` it slipped through and **every
//   growth of the ledger stopped the turn** (measured; all four forms false positives). It must be skipped **by path**
//   **自分の記録で自分を止めない。** 置き場を名前（`state`）で飛ばしていて、`.state` のときに素通りし、**台帳が増えるたびに全部止めた**（実測、
//   4形すべてが偽陽性）。**道で飛ばす**ようになっていること
test("track-guard: **何もしていないターンは止めない**（自分の台帳で自分を止めない）", () => {
  assert.deepEqual(tgSnap([["stop", null], ["stop", null]]), [false, false]);
});
//   **A form spelling cannot follow** (like `python3 -c "open(p,'w')"`) is caught by the fingerprint. There is no tool record at all
//   **綴りでは追えない形**（`python3 -c "open(p,'w')"` 相当）を、指紋が捉えること。道具の記録は 1件も無い
test("track-guard: **道具の記録に無くても、宣言の外が変われば止める**（`python3 -c` / `perl` / `dd` などに一度に効く）", () => {
  assert.deepEqual(tgSnap([["stop", null], ["write", "sneak.py"], ["stop", null]]), [false, true]);
});
test("track-guard: **宣言の中の書き込みでは止めない**（偽陽性を出さない）", () => {
  assert.deepEqual(tgSnap([["stop", null], ["write", "data/inside.txt"], ["stop", null]]), [false, false]);
});
test("track-guard: **宣言の外を消したことも見える**（書き込みだけではない）", () => {
  assert.deepEqual(tgSnap([["stop", null], ["write", "gone.txt"], ["stop", null], ["unlink", "gone.txt"], ["stop", null]]), [false, true, true]);
});
//   **Not cut off silently** (family: the invisible cap). The TS gate (2026-11-02) writes the ledger field as the short form `{ …, capped }`
//   **黙って打ち切らない**（族: 見えない上限）。TS の門（2026-11-02）: 台帳の欄は `{ …, capped }` の省略形で書く
test("track-guard: **指紋の上限を超えたら、台帳に残す**（黙って打ち切らない）", () => {
  assert.ok(SRC.includes("SNAP_CAP") && /record\(d, "(?:pass|deny)", "[a-z_]+", \{[^}]*\bcapped\b/.test(SRC));
});
