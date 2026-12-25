// abspath-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-09). Three old sections:
// "abspath-guard: no path in what is handed out that works only on this machine" (before writing), "stop absolute paths at the end point,
// however they were written" (Stop) and "the end point's net sees from outside the repository" (the home, ownRepo).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload; the helpers of the last
// section are imported and called (the old section imported them in a node of its own). One check still starts the gate from outside, for
// the stdin / stdout mouth, and reads the reason: a crash also denies on PreToolUse.
// The names are the contract test's names with "abspath-guard: " put in front; the contract test runs this file and counts it as
// "TS の試験 test_gate_abspath.ts: abspath-guard: …".
// abspath-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-09）。旧い節は 3 つ: 「abspath-guard: 配布物に、この機械でしか
// 通らないパスを書かせない」（書く前）、「書き方によらず、絶対パスを終了点で止める」（Stop）、「終了点の網が、リポジトリの外からでも見える」（家・ownRepo）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。最後の節の関数は読み込んで呼ぶ（旧い節は別の
// node で読み込んでいた）。標準入力・標準出力の口のために 1 件だけ外から起こし、止めた理由の文面まで見る（落ちても PreToolUse では拒否するので）。
// 名前は契約試験の名前の頭に「abspath-guard: 」を足したもの。契約試験はこの file を走らせ、「TS の試験 test_gate_abspath.ts: abspath-guard: …」として数える。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const GATE = join(HOOKS, "abspath-guard.mts");
//   abspath-guard rested in hooks/resting.json from 2026-12-03 and went back to the registry on 2026-12-16 /
//   2026-12-03 から hooks/resting.json で休み、2026-12-16 に名簿へ戻した
const REG = JSON.parse(readFileSync(join(HOOKS, "registry.json"), "utf-8")) as Record<string, { script: string; role?: string }[]>;

//   A folder of our own for the state and the ledger. The gate reads them on each call, so set them first
//   状態と台帳の、自分だけの置き場。門は呼ぶたびに読むので、先に置く
const wk = mkdtempSync(join(tmpdir(), "ap-wk-"));
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_LANG = "ja";
process.env.HOME = join(wk, "home");
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(wk, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => void;
const gate = await import(pathToFileURL(GATE).href) as {
  main: Main; repoAbove(o: string): string | null; ownRepo(): string | null; changedSkillFiles(o: string, own: boolean): string[];
};

/** Call the gate in this process; what it printed. A throw fails the test (a throw is not a decision) /
 *  門をこの process で呼ぶ。刷った文。投げたら試験が落ちる（投げたのは判定ではない） */
function ap(d: Record<string, unknown>): string {
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { gate.main(d); } finally { process.stdout.write = write; }
  return out;
}

// ---- abspath-guard: no path in what is handed out that works only on this machine / 配布物に、この機械でしか通らないパスを書かせない ----
//   `check_skill`'s ABS_PATH fails **after** writing; nothing stops it before. Stepped on **13 times** in the session records (36,484 lines;
//   5 on 08-20 alone), **the most of the recorded slips**, well over P18's bar (3).
//   **The scope is the checker's**: only under a folder holding `SKILL.md`. Otherwise **we would refuse what the checker passes**.
//   **The path in scope is taken inside the tree** (2026-09-21, R1-4): it used to be built as `ops/skill-ops/docs/_probe.md`; **a tree of
//   ratchet alone has no skill-ops, no ancestor with `SKILL.md` was found, it was read as out of scope and 3 positive controls failed**
//   (measured). `plugins/vicara/skills/review-checklist/` **holds `SKILL.md`**, so it is in scope in any tree; `NS` stays the contrast
//   (`plugins/vicara/hooks/` has no `SKILL.md`)
//   `check_skill` の ABS_PATH は**書いたあと**に落ちる。書く前には止まらない。セッションの記録（全 36,484 行）で **13 回**踏んでいる（08-20 だけで 5 回）。
//   **記録された失念の中で最多。** P18（3 回）の基準を大きく超える。**範囲を検査器と揃える。** `SKILL.md` を持つ配下だけが対象。揃えないと、
//   **検査器が通すものをこちらが弾く**ことになる。**範囲の中の道は、木の中で取る。**（2026-09-21、R1-4）もとは `ops/skill-ops/docs/_probe.md` と
//   **組み立てて**いた。**ratchet だけの木では skill-ops が無く、`SKILL.md` を持つ祖先が見つからないので範囲外と判定され、陽性対照 3 件が落ちた**（実測）。
//   `plugins/vicara/skills/review-checklist/` は **`SKILL.md` を持つ**ので、**どの木でも範囲の中**である。**`NS` との対照は保たれる** ——
//   `plugins/vicara/hooks/` に `SKILL.md` は無い
const SK = join(PLUGIN, "skills", "review-checklist", "_probe.md");
const NS = join(HOOKS, "_probe.json");   // under plugins/, outside the checker's scope / plugins/ 配下＝検査器の対象外
const write = (path: string, content: string) =>
  ({ hook_event_name: "PreToolUse", session_id: "T-ap", tool_name: "Write", tool_input: { file_path: path, content } });
const denied = (path: string, content: string) => ap(write(path, content)).includes("deny");

//   **From outside, through the mouth** (stdin in, stdout out, started by node as Claude Code starts them). The reason is read: a crash
//   also denies on PreToolUse
//   **外から、口を通して**（標準入力から入れ、標準出力から出す。Claude Code と同じく node で起こす）。落ちても PreToolUse では拒否するので、理由を読む
test("abspath-guard: **abspath: 絶対パスを、書く前に弾く**（13回踏んだ）", () => {
  const r = spawnSync("node", [GATE], { input: JSON.stringify(write(SK, "例: /Users/taro/work/a.txt")), encoding: "utf-8", env: { ...process.env } });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout || "{}");
  assert.ok(o.hookSpecificOutput?.permissionDecision === "deny"
    && String(o.hookSpecificOutput?.permissionDecisionReason ?? "").includes("この機械でしか通らないパスを書こうとしている"), `stdout=${r.stdout.slice(0, 160)}`);
});
//   **`~/` left the rule on 2026-09-02** (the user's point), and this check turned from "refuse" to **"pass"**, to pin it out; putting it
//   back means putting this check back too. Why: `~/` **names no user**. Measured over the 4 folders with `SKILL.md`: **2 hits only**, both
//   examples of a violation in a rule's explanation, passed with `allow ABS_PATH`. **0 legitimate uses stopped.**
//   **`~/` は 2026-09-02 に規則から外した**（利用者の指摘）。検査も「弾く」から「**通す**」に反転させる —— 外したことを、**外れたまま固定する**ため。
//   戻すなら、この検査も一緒に戻すことになる。理由: `~/` は**利用者を名指ししない**。実測（`SKILL.md` を持つ 4 ディレクトリを全数）で当たっていたのは
//   **2 件だけ**、どちらも規約の説明のための違反例で `allow ABS_PATH` で通していた。**正当な用途を止めた実績 0 件。**
test("abspath-guard: **abspath: `~/` は通す**（2026-09-02 に規則から外した）", () => {
  assert.ok(!denied(SK, "置き場は ~/Desktop/memo.txt"));
});
//   **Positive controls**: the two kept still refuse (the turn did not loosen too far) / **陽性対照** —— 残した 2 つが、いまも弾くこと（この反転で緩みすぎていない）
test("abspath-guard: **abspath: `/home/<誰か>/` は、いまも弾く**（陽性対照）", () => {
  assert.ok(denied(SK, "例: /home/taro/work/a.txt"));
});
test("abspath-guard: abspath: 他スキルへの参照も弾く", () => {
  assert.ok(denied(SK, ".claude/skills/other を見る"));
});
test("abspath-guard: **abspath: 伏せ字は通す**（偽陽性を避ける）", () => {
  assert.ok(!denied(SK, "例: /<ホーム>/work/a.txt"));
});
test("abspath-guard: **abspath: `~/.claude` は通す**（実行系の標準位置。検査器と同じ）", () => {
  assert.ok(!denied(SK, "記録は ~/.claude/projects に在る"));
});
test("abspath-guard: **abspath: 検査器の対象外は弾かない**（範囲を揃える）", () => {
  assert.ok(!denied(NS, "例: /Users/taro/work/a.txt"));
});
test("abspath-guard: abspath: `allow ABS_PATH` は通す（検査器と同じ逃げ道）", () => {
  assert.ok(!denied(SK, "例: /Users/taro/a.txt\n<!-- allow ABS_PATH -->"));
});

// ---- **Stop absolute paths at the end point, however they were written** (2026-08-21) / **書き方によらず、絶対パスを終了点で止める**（2026-08-21） ----
//   The layer that stops before writing sees only Write / Edit / NotebookEdit. **A Bash heredoc (`cat >> doc.md <<EOF`) and `sed -i` go
//   through.** Stepped on **3 times** that way on the day the mechanism went in. Closing tools one by one never ends, so **the end point
//   looks at what changed in the working tree**. The probe files that hold an absolute path go into
//   a repository of our own: in this tree, `check_skill --all` running beside them read one and turned test_exit_codes red (2026-12-25)
//   書く前に止める層は Write / Edit / NotebookEdit しか見ない。**Bash のヒアドキュメント（`cat >> doc.md <<EOF`）も `sed -i` も通り抜ける。**
//   機構を入れた当日に、それで**3 回**踏んだ。道具を 1 つずつ塞ぐと足し算が終わらないので、**終了点で、作業ツリーの変化を見る**形にした。
//   絶対パス入りの探りの file は、自分だけの repo に置く。この木に置くと、並んで走る `check_skill --all` がそれを読み、test_exit_codes が赤くなった（2026-12-25）
test("abspath-guard: **abspath-guard の配線に Stop も在る**（書き方によらず止める）", () => {
  assert.ok((REG.Stop ?? []).some((r) => r.script === "abspath-guard.mts"));
});
const TREE = join(wk, "tree");
mkdirSync(join(TREE, "skills", "s"), { recursive: true });
mkdirSync(join(TREE, "hooks"));
writeFileSync(join(TREE, "skills", "s", "SKILL.md"), "# s\n");
writeFileSync(join(TREE, "hooks", "a.txt"), "a\n");
//   Committed, so that git names a new file and not its whole folder / commit しておく。しないと git は file でなく置き場ごと名指す
for (const a of [["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "t"]])
  assert.equal(spawnSync("git", ["-C", TREE, ...a]).status, 0, a.join(" "));
const stopOut = (extra: Record<string, unknown> = {}) => ap({ hook_event_name: "Stop", session_id: "T-absstop", cwd: TREE, ...extra });
function withProbe<T>(path: string, body: string, f: () => T): T {
  writeFileSync(path, body);
  try { return f(); } finally { rmSync(path, { force: true }); }
}
//   **What is put outside a skill is not looked at** (the scope agrees) / **スキルの外に置いたものは見ない**（範囲を揃える）
test("abspath-guard: **終了点: 検査器の対象外は止めない**（範囲を揃える）", () => {
  assert.ok(!withProbe(join(TREE, "hooks", "_probe_stop.md"), "例: /Users/taro/work/a.txt\n", () => stopOut()).includes("block"));
});
//   **Inside a skill, it stops** / **スキルの中に在れば止める**
const PROBE_IN = join(TREE, "skills", "s", "_probe_stop.md");
test("abspath-guard: **終了点: 書き方によらず、絶対パスを止める**（3回踏んだ抜け穴）", () => {
  const out = withProbe(PROBE_IN, "例: /Users/taro/work/a.txt\n", () => stopOut());
  assert.ok(out.includes("block"), "ヒアドキュメントや sed -i で書かれたものが素通りする");
});
//   **The way out is the same as the layer before writing** / **逃げ道は書く前の層と同じ**
test("abspath-guard: **終了点: `allow ABS_PATH` は通す**（書く前の層と同じ逃げ道）", () => {
  assert.ok(!withProbe(PROBE_IN, "例: /Users/taro/work/a.txt\n<!-- allow ABS_PATH -->\n", () => stopOut()).includes("block"));
});
//   **Not stopped on a Stop re-entry** (stopping would leave the turn unable to end) / **Stop の再入では止めない**（止めると終われなくなる）
test("abspath-guard: **終了点: Stop の再入では止めない**", () => {
  //   With a probe that a first Stop does block: on a clean tree nothing would be stopped anyway /
  //   1 回目の Stop なら止める探りの file を置く（きれいな木では、もともと止める物が無い）
  assert.ok(!withProbe(PROBE_IN, "例: /Users/taro/work/a.txt\n", () => stopOut({ stop_hook_active: true })).includes("block"));
});

// ---- **The end point's net sees from outside the repository** (2026-08-24) / **終了点の網が、リポジトリの外からでも見える**（2026-08-24） ----
//   Stepped on: `<ホーム>/.local` went into a document and **CI failed**. The wire before writing sees only Write / Edit (by design: the end
//   point closes it); the end point walked up for `.git` **from cwd**, and this session's cwd was `<ホーム>/Desktop`, **not a repository**
//   → **it looked at 0 and passed**; the ledger kept `abspath_ok_at_stop {files: 0}` → **"looked at 0" was written; the denominator made it
//   readable.** **What is checked is what is handed out, and that lives in the repository this mechanism lives in**, so wherever cwd is,
//   **its own home is always looked at**
//   踏んだ。文書に `<ホーム>/.local` と書いてしまい、**CI で落ちた。**
//     手前の配線   Write / Edit しか見ない（設計どおり。終了点で塞ぐ約束）
//     終了点     `.git` を **cwd から**遡る。このセッションの cwd は `<ホーム>/Desktop` で**リポジトリではない** → **0 本見て通した**
//     台帳       `abspath_ok_at_stop {files: 0}` と残っていた → **「0 本見た」と書いてある。分母を足しておいたので読めた**
//   **検査の対象は配布物で、配布物はこの機構が住むリポジトリに在る。** だから cwd がどこであろうと、**自分の家は必ず見る。**
test("abspath-guard: **終了点の網が、自分の家を持っている**（`own_repo`）", () => {
  assert.ok(readFileSync(GATE, "utf-8").includes("export function ownRepo("), "cwd の上にリポジトリが無いと 0本見て通す");
});
//   Its text holds no path, so a checker walking this tree beside it stays green / 中身に道は無いので、並んで木を歩く検査器は緑のまま
const PROBE_HOME = join(PLUGIN, "skills", "review-checklist", "_probe_stop.md");
const outside = mkdtempSync(join(tmpdir(), "ratchet-outside-"));   // **outside the repository** / **リポジトリの外**
after(() => { rmSync(outside, { recursive: true, force: true }); });
test("abspath-guard: **その置き場は、本当にリポジトリの外**（検査の前提）", () => {
  assert.equal(gate.repoAbove(outside), null, outside);
});
test("abspath-guard: **自分の家が、リポジトリとして見つかる**", () => {
  const own = gate.ownRepo();
  assert.ok(own && existsSync(join(own, ".git")), String(own));
});
//   **Judged by behaviour**: called from outside, it picks up the documents inside the home / **振る舞いで当てる。** 外から呼んで、家の中の文書を拾えること
test("abspath-guard: **リポジトリの外から呼んでも、家の中で変わった文書を全部見る**", () => {
  //   A probe makes sure the home holds one changed document / 探りの file で、変わった文書が家に必ず 1 本は在るようにする
  const [seen, here] = withProbe(PROBE_HOME, "探り\n", () => [gate.changedSkillFiles(outside, true), gate.changedSkillFiles(gate.ownRepo() as string, true)]);
  assert.ok(here.some((f) => f.endsWith("/_probe_stop.md")) && here.every((f) => seen.includes(f)),
    `外から ${seen.length}本 / 家から ${here.length}本。**0本見て通すと、Bash で書いた分が丸ごと抜ける**`);
});
//   **But not unconditionally** (2026-08-24, a hole made by the fix): looking at `own_repo()` every time makes **an evaluation body's Stop
//   look at this repository's uncommitted state**, and the body is stopped for what is not its doing (**a structural false positive**).
//   **Only when the turn touched the home**
//   **ただし無条件に見てはいけない。**（2026-08-24。直した側で作った穴）`own_repo()` を毎回見ると、**評価の体の Stop 判定が、こちらの
//   リポジトリの未コミット状態を見る。** 体が自分のせいでないことで止められる（**構造上の偽陽性**）。**そのターンで家を触ったときだけ**見る
test("abspath-guard: **家を触っていないターンでは、家を見ない**（評価の体を巻き込まない）", () => {
  assert.deepEqual(withProbe(PROBE_HOME, "探り\n", () => gate.changedSkillFiles(outside, false)), []);
});
test("abspath-guard: **触ったかを溜める配線が在る**（PostToolUse / 溜める）", () => {
  const post = (REG.PostToolUse ?? []).filter((x) => x.script === "abspath-guard.mts");
  assert.ok(post.length === 1 && post[0].role === "溜める", JSON.stringify(post));
});

// ---- abspath-guard: a foreign script in what is handed out / 配布物に、別の文字体系が混ざらない ----
//   This branch used to be reached only by the positive controls of evals (poscontrol_hooks.py), which moved to maynae-evals (2026-11-10,
//   evals-out: the reachability test read the branch as newly unreached). **Only under a folder holding `SKILL.md`**, so the folder is our own
//   この枝は evals の陽性対照（poscontrol_hooks.py）だけが通していた。maynae-evals へ移したので、到達の試験が「新しく通らなくなった」と読んだ
//   （2026-11-10、evals-out）。**`SKILL.md` を持つ dir の下でしか届かない**ので、自分の dir を作る
test("abspath-guard: **配布物に、別の文字体系の字（ラテン文字の p に似たキリル文字）が混ざれば止める**（foreign_script）", () => {
  const d = mkdtempSync(join(tmpdir(), "ap-foreign-"));
  try {
    writeFileSync(join(d, "SKILL.md"), "# 陽性対照\n");
    const out = ap({ hook_event_name: "PreToolUse", tool_name: "Write", cwd: d,
      tool_input: { file_path: join(d, "note.md"), content: "説明: \u0440assword を入れる" } });
    assert.ok(out.includes('"deny"'), out.slice(0, 200));
    const rows = readFileSync(process.env.MAYNAE_GUARD_LOG as string, "utf-8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(rows.some((r) => r.hook === "abspath-guard" && r.rule === "foreign_script"), JSON.stringify(rows.slice(-2)));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
//   The negative control: the same Latin word passes / 陰性対照: 同じ語をラテン文字で書けば通す
test("abspath-guard: **同じ語をラテン文字だけで書けば、止めない**（foreign_script の陰性対照）", () => {
  const d = mkdtempSync(join(tmpdir(), "ap-foreign-"));
  try {
    writeFileSync(join(d, "SKILL.md"), "# 陰性対照\n");
    const out = ap({ hook_event_name: "PreToolUse", tool_name: "Write", cwd: d,
      tool_input: { file_path: join(d, "note.md"), content: "説明: password を入れる" } });
    assert.ok(!out.includes('"deny"'), out.slice(0, 200));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
