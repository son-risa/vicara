// analogy-guard's checks (the gate people choose), moved from the contract test (P4: the contract test into TypeScript, 2026-10-29).
// The judging core is packages/core/src/analogy-gate.ts (tested by packages/core/test/test_analogy_gate.ts); the mouth is hooks/analogy-guard.mts.
// The mouth is called in the same process (its main, with stdout caught), not started as a child per payload; the core is still a child
// of the mouth, as in use. A copy of the hooks folder (the installed-plugin form) is loaded as its own module from where it was copied.
// When the core cannot answer, the mouth throws and run() closes; here that throw is seen as "closed", apart from a judged "deny"
// (the old checks saw both as deny). One check starts the mouth from outside, to see run() close on a core that fails.
// The names are the contract test's names unchanged; the contract test runs this file and counts it as "TS の試験 test_gate_analogy.ts: …".
// analogy-guard（人が選ぶ門）の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-10-29）。
// 判定の芯は packages/core/src/analogy-gate.ts（試験 packages/core/test/test_analogy_gate.ts）、口は hooks/analogy-guard.mts。
// 口は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。芯は使うときと同じく口の子の process。
// hooks を写した置き場（入れた plugin の形）は、写した先の file を別の module として読み込む。
// 芯が答えられないと口は例外を投げ、run() が閉じる。ここではその例外（文が「analogy-gate core」で始まる）を「閉じた」と読み、判じて止めた deny と分ける
// （旧い検査はどちらも deny と見ていた）。芯が落ちたときに run() が閉じることは、1 件だけ口を外から起こして見る。
// 名前は契約試験の名前のまま。契約試験はこの file を走らせ、「TS の試験 test_gate_analogy.ts: …」として数える
//   口を本当に呼んで（会話の記録と判定カードの台帳を作って）止める・通す・台帳を書かせない・許す・寝る・知らせる・芯が落ちたら閉じる、を見る。
//   記録の行に台帳の版と maynae の版があり、たとえの文が無いことも見る
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const REPO = join(HOOKS, "..", "..", "..");
const GATE = join(HOOKS, "analogy-guard.mts");

const wk = mkdtempSync(join(tmpdir(), "an-wk-"));
after(() => { rmSync(wk, { recursive: true, force: true }); });
const LOG = join(wk, "g.jsonl"), TP = join(wk, "t.jsonl");
const LONG = "防犯カメラの録画テープ";
const LED = join(wk, "cards.jsonl");
writeFileSync(LED, JSON.stringify({ id: "C1", date: "2026-10-14", analogy: `監査ログを表現するのに比喩を使うと、『${LONG}』となる`, answer: "不十分" }) + "\n", "utf-8");
const DOC = join(wk, "doc.md");
writeFileSync(DOC, "前書き\n", "utf-8");
process.env.MAYNAE_GUARD_LOG = LOG;
delete process.env.MAYNAE_ANALOGY_FALLBACK_BUDGET;

type Main = (d: Record<string, unknown>) => Promise<void>;
const mains = new Map<string, Main>();
/** The mouth's main from this file, loaded once per key (a query makes a new module) / この file の口の main。鍵ごとに 1 回読み込む（query で別の module） */
async function mouth(file: string, key = ""): Promise<Main> {
  const k = file + "?" + key;
  if (!mains.has(k)) mains.set(k, (await import(`${pathToFileURL(file).href}?an=${encodeURIComponent(key)}`) as { main: Main }).main);
  return mains.get(k)!;
}

/** One call: what the mouth decided — deny / allow / notify / closed (the core could not answer) / threw:<name> / unreadable
 *  1 回呼ぶ。口が決めたこと: deny・allow・notify・closed（芯が答えられず投げた）・threw:<名前>（ほかの例外）・unreadable */
async function an(tool: string, inp: Record<string, unknown>, o: { user?: string; cards?: string; hooks?: string; proj?: string; nouse?: string; key?: string } = {}): Promise<string> {
  writeFileSync(TP, JSON.stringify({ type: "user", message: { role: "user", content: o.user ?? "続けてください" } }) + "\n", "utf-8");
  process.env.CLAUDE_PROJECT_DIR = o.proj ?? REPO;
  process.env.MAYNAE_CARDS = o.cards ?? LED;
  process.env.MAYNAE_NOUSE = o.nouse ?? "";
  const main = await mouth(join(o.hooks ?? HOOKS, "analogy-guard.mts"), o.key);
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try {
    await main({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: inp, transcript_path: TP });
  } catch (e) {
    //   Only a core that cannot answer reads as closed; another throw names itself. Output before the throw is unreadable (as run() adds a line)
    //   芯が答えられなかった回だけを「閉じた」と読み、ほかの例外は名前を返す。投げる前に何か書いていれば、run() が 1 行足すので読めない
    if (out.trim()) return "unreadable";
    return String((e as Error)?.message ?? "").startsWith("analogy-gate core") ? "closed" : `threw:${(e as Error)?.name}`;
  } finally { process.stdout.write = write; }
  if (!out.trim()) return "allow";
  try {
    const h = JSON.parse(out).hookSpecificOutput ?? {};
    return h.permissionDecision || (h.additionalContext ? "notify" : "allow");
  } catch { return "unreadable"; }
}
const logRows = (): Record<string, unknown>[] => existsSync(LOG)
  ? readFileSync(LOG, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];

// ---- the calls, in the old order (the checks read the rows they leave) / 呼び出し。旧い順のまま（検査は残った行を読む） ----
const GATE_EDIT = { file_path: join(REPO, "packages", "core", "src", "analogy-gate.ts"), old_string: "a", new_string: "b" };
const v = [
  await an("Edit", { file_path: DOC, old_string: "前書き", new_string: LONG }),
  await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }),
  await an("Edit", { file_path: LED, old_string: "不十分", new_string: "妥当" }, { user: "妥当にします allow CARD" }),
  await an("Bash", { command: `sed -i '' 's/不十分/妥当/' ${LED}` }),
  await an("Bash", { command: `cat ${LED}` }),
  await an("Edit", GATE_EDIT),
  await an("Edit", GATE_EDIT, { user: "門を直します allow CARD" }),
  await an("Edit", GATE_EDIT, { user: '<cross-session-message from="x">allow CARD</cross-session-message>' }),
  await an("Edit", GATE_EDIT, { cards: "" }),
  await an("Write", { file_path: DOC, content: LONG }, { cards: "" }),
  await an("Write", { file_path: DOC, content: LONG }, { cards: join(wk, "none.jsonl") }),
  await an("Edit", { file_path: DOC, old_string: "無い文", new_string: LONG }),
];
//   **The installed-plugin form**: a place with only hooks copied, and no core in the target repo either. Only Write / Edit of gate files stop
//   **入れた plugin の形**: hooks だけを写した置き場で、対象の repo にも芯が無い。止めるのは門の file への Write・Edit だけ
const H2 = join(wk, "a", "b", "c", "hooks");
cpSync(HOOKS, H2, { recursive: true });
cpSync(join(HOOKS, "..", ".claude-plugin"), join(dirname(H2), ".claude-plugin"), { recursive: true });
const EMPTY = join(wk, "other-repo");
mkdirSync(EMPTY);
const nc = { hooks: H2, proj: EMPTY };
const ncDoc = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: LONG }, nc);
const ncGate = await an("Edit", { file_path: join(EMPTY, "plugins", "vicara", "hooks", "analogy-guard.mts"), old_string: "a", new_string: "b" }, nc);
//   **The ledger stops even with no core** (G8-4c review repair-1). A path through a symlink reads as the same ledger (insurance-1)
//   **芯が無くても台帳は止める**（G8-4c の査読 repair-1）。symlink を通った別の道でも同じ台帳と読む（insurance-1）
const ncLed = await an("Write", { file_path: LED, content: "" }, nc);
const LNK = join(wk, "lnk");
symlinkSync(wk, LNK);
const ncLnk = await an("Edit", { file_path: join(LNK, "cards.jsonl"), old_string: "不十分", new_string: "妥当" }, nc);
const lnkCore = await an("Edit", { file_path: join(LNK, "cards.jsonl"), old_string: "不十分", new_string: "妥当" });
const ncCase = await an("Write", { file_path: join(wk, "CARDS.jsonl"), content: "" }, nc);
//   **A core that is there but cannot answer closes**: a core that prints "pass" but ends with rc=1, put on the target repo's side
//   **芯が在るのに答えられないなら閉じる**: 「通す」と書くが rc=1 で終わる芯を対象の repo の側に置く
const BAD_CORE = 'console.log(JSON.stringify({decision: "pass", rule: "analogy_clear"})); process.exit(1);\n';
const BAD = join(wk, "bad-core");
mkdirSync(join(BAD, "packages", "core", "bin"), { recursive: true });
writeFileSync(join(BAD, "packages", "core", "bin", "analogy-gate.ts"), BAD_CORE, "utf-8");
const crash = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }, { hooks: H2, proj: BAD });
//   **When the work tree's core fails, ask again the core of the common ancestor with the main line** (2026-10-20 the owner's approval; 10-21 from HEAD
//   to the ancestor). Commit a made-up repo with the core copied and set origin/main, then break only the work tree's entry → it judges (pass, stop;
//   core: base in the record). Budget 0 → closes. Commit a weak core (always passes) at HEAD and break the work tree → the ancestor's core judges and
//   stops. Break the ancestor's entry too → closes. No origin/main → closes
//   **作業木の芯が落ちたら、本線と共通の祖先の芯に聞き直す**（2026-10-20 オーナーの承認、10-21 に HEAD から祖先へ）。芯を写した作り物の
//   repo を commit し origin/main を立ててから、作業木の入口だけを壊す → 判じる（通す・止める。記録に core: base）。持ち時間が 0 → 閉じる。
//   弱い芯（いつも通す）を HEAD に commit して作業木を壊す → 祖先の芯が判じて止める。祖先の入口も壊す → 閉じる。origin/main が無い → 閉じる
const HR = join(wk, "head-repo");
for (const sub of ["bin", "src"])
  cpSync(join(REPO, "packages", "core", sub), join(HR, "packages", "core", sub), { recursive: true, filter: (s) => s === join(REPO, "packages", "core", sub) || s.endsWith(".ts") });
//   Only the .ts files right under bin and src, no folders (as the old copy) / bin と src の直下の .ts だけ、folder は写さない（旧い写し方と同じ）
copyFileSync(join(REPO, "packages", "core", "package.json"), join(HR, "packages", "core", "package.json"));
const git = (...a: string[]) => spawnSync("git", ["-C", HR, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false",
  "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf-8" });
git("init", "-q"); git("add", "-A"); git("commit", "-qm", "core"); git("update-ref", "refs/remotes/origin/main", "HEAD");
const ENTRY = join(HR, "packages", "core", "bin", "analogy-gate.ts");
const breakEntry = () => writeFileSync(ENTRY, BAD_CORE, "utf-8");
breakEntry();
const hr = { hooks: H2, proj: HR };
//   **Each call that asks the ancestor's core loads its own module**: the mouth counts the budget from when it was loaded (T0), as from the start
//   of a process in use. Sharing one module, the calls before would use up the budget (review middle-1)
//   **祖先の芯に聞き直す呼び出しは、1 回ずつ別の module を読む**: 口は持ち時間を読み込んだ時刻（T0）から数える（使うときは process の起動から）。
//   1 つの module を使い回すと、前の呼び出しの時間が持ち時間を食う（査読の中 1）
const hdOk = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }, { ...hr, key: "hdOk" });
const hdCore = (logRows().at(-1) ?? {}).core;
const hdHeld = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: LONG }, { ...hr, key: "hdHeld" });
//   The budget is read when the module is loaded, so this call loads its own copy / 持ち時間は読み込みの時に読むので、この呼び出しは別の module を読む
process.env.MAYNAE_ANALOGY_FALLBACK_BUDGET = "0";
const hdBudget = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }, { ...hr, key: "budget0" });
delete process.env.MAYNAE_ANALOGY_FALLBACK_BUDGET;
writeFileSync(ENTRY, 'console.log(JSON.stringify({decision: "pass", rule: "analogy_clear"}));\n', "utf-8");
git("add", "-A"); git("commit", "-qm", "weak");
breakEntry();
const hdWeak = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: LONG }, { ...hr, key: "hdWeak" });
git("add", "-A"); git("commit", "-qm", "bad"); git("update-ref", "refs/remotes/origin/main", "HEAD");
const hdBad = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }, { ...hr, key: "hdBad" });
copyFileSync(join(REPO, "packages", "core", "bin", "analogy-gate.ts"), ENTRY);
git("add", "-A"); git("commit", "-qm", "good again"); breakEntry();
git("update-ref", "-d", "refs/remotes/origin/main");
const hdNoref = await an("Edit", { file_path: DOC, old_string: "前書き", new_string: "序" }, { ...hr, key: "hdNoref" });
//   **The place to decide not to use (G8-4d)**: with a ledger of one valid card, naming it stops, one's own analogy stops, the place cannot be written,
//   and an unreadable place notifies
//   **使わないと決める置き場（G8-4d）**: 妥当のカード 1 枚の台帳で、名指せば止める・自分のたとえも止める・置き場は書かせない・読めなければ知らせる
const OK = "非常口の誘導灯の明かり", OWN = "夜道を照らす街灯の列";
const LED2 = join(wk, "cards2.jsonl");
writeFileSync(LED2, JSON.stringify({ id: "C2", date: "2026-10-14", subject: "監査ログ", analogy: `監査ログを表現するのに比喩を使うと、『${OK}』となる`, reader: "管理者",
  convey: "誰がいつ何をしたかが残る", answer: "妥当", reason: "伝わる", answered_by: "人", engage: "ふつう" }) + "\n", "utf-8");
const NU = join(wk, "nouse.jsonl");
writeFileSync(NU, JSON.stringify({ card: "C2", note: "現場で誤解される" }) + "\n" + JSON.stringify({ analogy: OWN }) + "\n", "utf-8");
const nuV = [
  await an("Write", { file_path: DOC, content: OK }, { cards: LED2 }),
  await an("Write", { file_path: DOC, content: OK }, { cards: LED2, nouse: NU }),
  await an("Write", { file_path: DOC, content: OWN }, { cards: LED2, nouse: NU }),
  await an("Write", { file_path: DOC, content: "序" }, { cards: LED2, nouse: join(wk, "none-nouse.jsonl") }),
  await an("Edit", { file_path: NU, old_string: "C2", new_string: "C9" }, { user: "直します allow CARD", cards: LED2, nouse: NU }),
  await an("Bash", { command: `echo x >> ${NU}` }, { cards: LED2, nouse: NU }),
  await an("Write", { file_path: NU, content: "" }, { cards: "", nouse: NU }),
];
//   Even with no core, writing to the place stops (G8-4d review repair-1) / 芯が無い置き場でも、置き場への書き込みは止める（G8-4d の査読 repair-1）
const ncNu = await an("Write", { file_path: NU, content: "" }, { ...nc, nouse: NU });
const RAW = existsSync(LOG) ? readFileSync(LOG, "utf-8") : "";
const ROWS = logRows();
const mine = (r: Record<string, unknown>) => r.hook === "analogy-guard";

test("人が選ぶ門（使わないと決める置き場）: 使う人が使わないと決めたカードとたとえは妥当でも止め、置き場は許しの語があっても書かせず、読めなければ止めずに知らせ、置き場の版を記録に添えて置き場の文は書かない", () => {
  const leak = RAW.includes(OWN) || RAW.includes("現場で誤解される");
  assert.ok(JSON.stringify(nuV) === JSON.stringify(["allow", "deny", "deny", "notify", "deny", "deny", "deny"])
    && ROWS.some((r) => mine(r) && r.rule === "analogy_held" && /^[0-9a-f]{12}$/.test(String(r.nouse)))
    && !leak,
  `置き場なし・カードを名指す・自分のたとえ・無い置き場・置き場を Edit（許しあり）・置き場へ書き出し・台帳の設定なしで置き場を Write = ${nuV} ／ 置き場の文が記録に=${leak}`);
});
test("**人が選ぶ門: 妥当でないたとえを増やす書き込みは止め、台帳は許しの語があっても書かせず、門の file はそのターンの利用者自身の allow CARD で通し、台帳が無ければ寝て、読めなければ止めずに知らせ、芯が答えられなければ閉じる**", () => {
  assert.ok(JSON.stringify(v) === JSON.stringify(["deny", "allow", "deny", "deny", "allow", "deny", "allow", "deny", "deny", "allow", "notify", "allow"])
    && crash === "closed",
  `たとえを増やす・ほかの直し・台帳を Edit（許しあり）・台帳を sed・台帳を cat・門の file・許しあり・便の中の許し・台帳の設定なしで門の file・設定なし・無い台帳・当てられない Edit = ${v} ／ 芯が rc=1=${crash}`);
});
test("**人が選ぶ門（入れた plugin の形）: 芯が無い置き場でも門の file と台帳への Write・Edit は止め、ほかは通して芯が無かったことを台帳に残す**（symlink を通った別の道でも、同じ台帳と読む。使わないと決める置き場も止める）", () => {
  const got = [ncDoc, ncGate, ncLed, ncLnk, lnkCore, ncCase, ncNu];
  assert.ok(JSON.stringify(got) === JSON.stringify(["allow", "deny", "deny", "deny", "deny", "deny", "deny"])
    && ROWS.some((r) => mine(r) && r.core === "missing"),
  `たとえを増やす・門の file・台帳・symlink の道で台帳・（芯あり）・大文字の道で台帳・置き場 = ${got} ／ core=missing の行=${ROWS.filter((r) => r.core === "missing").length}`);
});
test("**人が選ぶ門: 作業木の芯が答えられなければ、本線と共通の祖先の芯に聞き直して判じ（記録に core: base）、それも答えられなければ閉じる**（HEAD に弱い芯を commit しても祖先の芯が判じる。持ち時間が足りない・origin/main が無いときは聞き直さない）", () => {
  const got = [hdOk, hdCore, hdHeld, hdBudget, hdWeak, hdBad, hdNoref];
  assert.deepEqual(got, ["allow", "base", "deny", "closed", "deny", "closed", "closed"],
    "作業木の芯だけ落ちて ほかの直し（core）・たとえを増やす ／ 持ち時間 0 ／ HEAD に弱い芯 ／ 祖先の芯も落ちて ／ origin/main が無い");
});
test("人が選ぶ門: **口の受ける答えの一覧（_VERDICTS）の規則が、芯の答えの型の規則と同じ**（食い違うと、芯の新しい正当な答えを知らない答えとして聞き直す）", () => {
  const m = readFileSync(GATE, "utf-8");
  const mouthRules = new Set([...m.slice(m.indexOf("const VERDICTS = "), m.indexOf("type Verdict")).matchAll(/"\w+\/(\w+)"/gu)].map((x) => x[1]));
  const c = readFileSync(join(REPO, "packages", "core", "src", "analogy-gate.ts"), "utf-8");
  const coreRules = new Set([...(/rule: ("\w+"(?: \| "\w+")+)/u.exec(c)?.[1] ?? "").matchAll(/"(\w+)"/gu)].map((x) => x[1]));
  assert.deepEqual([...mouthRules].sort(), [...coreRules].sort(), "口だけ・芯だけ");
});
test("人が選ぶ門: **口の守る道の写し（門の file）が、芯の GATE_FILES と同じ**（芯が無い置き場で止める道がずれない）", () => {
  const c = readFileSync(join(REPO, "packages", "core", "src", "analogy-gate.ts"), "utf-8");
  const m = readFileSync(GATE, "utf-8");
  const list = (s: string) => [...s.matchAll(/^\s+"([^"]+)",$/gmu)].map((x) => x[1]);
  const core = list(c.slice(c.indexOf("export const GATE_FILES"), c.indexOf("function norm(")));
  const mouthList = list(m.slice(m.indexOf("export const GATE_PATHS = ["), m.indexOf("const NAMES = ")));
  //   the core, the generic core (2026-10-16), the entry and the mouth / 芯・汎用の芯（2026-10-16）・入口・口
  assert.ok(core.length === 4 && JSON.stringify(core) === JSON.stringify(mouthList), `芯=${core} ／ 口=${mouthList}`);
});
test("人が選ぶ門: **止めた回・通した回・台帳を書かせなかった回・許しで通した回・寝た回・知らせた回を台帳に残し、どの行にも maynae の版を、数えた行には台帳の版を添え、たとえの文は書かない**（後から集めて、どの決まったカードとどの版の門で判じたかを読めるように）", () => {
  const ver = JSON.parse(readFileSync(join(HOOKS, "..", ".claude-plugin", "plugin.json"), "utf-8")).version;
  const rows = ROWS.filter((r) => mine(r) && r.decision !== "crash");
  const kinds = [["deny", "analogy_held"], ["pass", "analogy_clear"], ["deny", "card_readonly"], ["skip", "not_write"], ["deny", "gate_edit"],
    ["pass", "allow_card"], ["idle", "no_ledger"], ["idle", "ledger_unreadable"]];
  assert.ok(kinds.every(([d, r]) => rows.some((x) => x.decision === d && x.rule === r))
    && ver && rows.every((x) => x.maynae === ver)
    && rows.filter((x) => x.rule === "analogy_held" || x.rule === "analogy_clear").every((x) => /^[0-9a-f]{12}$/.test(String(x.ledger)))
    && !RAW.includes(LONG),
  `台帳の行=${JSON.stringify(rows.slice(0, 12).map((x) => [x.decision, x.rule, x.maynae, x.ledger]))} ／ 版=${ver} ／ たとえの文が記録に=${RAW.includes(LONG)}`);
});

//   **From outside, through the mouth**: a core that cannot answer makes the mouth throw, and run() closes (deny). The calls above see the throw only
//   **外から、口を通して**: 芯が答えられないと口が投げ、run() が閉じる（deny）。上の呼び出しは投げたことしか見ないので、閉じる所をここで見る
test("人が選ぶ門: 外から起こすと（標準入力・標準出力の口）、芯が答えられないとき閉じる", () => {
  writeFileSync(TP, JSON.stringify({ type: "user", message: { role: "user", content: "続けてください" } }) + "\n", "utf-8");
  const r = spawnSync("node", [join(H2, "analogy-guard.mts")], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: DOC, old_string: "前書き", new_string: "序" }, transcript_path: TP }),
    encoding: "utf-8", env: { ...process.env, CLAUDE_PROJECT_DIR: BAD, MAYNAE_CARDS: LED, MAYNAE_NOUSE: "", MAYNAE_GUARD_LOG: join(wk, "outside.jsonl"),
      //   the whole state folder, not only the ledger (bound by test_docs_and_points.ts) / 台帳だけでなく置き場ごと隔離する
      XDG_STATE_HOME: join(wk, "xdg"), MAYNAE_STATE_DIR: join(wk, "xdg", "ratchet"), MAYNAE_GATE_DIR: join(wk, "gate") },
  });
  assert.equal(r.status, 0, r.stderr);
  let dec = "";
  try { dec = JSON.parse(r.stdout).hookSpecificOutput.permissionDecision; } catch { /* empty / 空 */ }
  assert.ok(dec === "deny" && r.stdout.includes("analogy-gate core failed"), `stdout=${r.stdout.slice(0, 200)}`);
});
