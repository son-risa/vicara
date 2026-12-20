// bell-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-10-29).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload.
// It reads the letters' folder (HANDOFF_DIR) once, when loaded, so each folder gets its own copy of the module (the same file, a query added).
// Two checks still start it from outside: the stdin / stdout mouth, and closing on a crash (run() does that, not main).
// The names are the contract test's names with "bell-guard: " put in front (the old section had no gate name in them); the contract test
// runs this file and counts it as "TS の試験 test_gate_bell.ts: bell-guard: …".
// bell-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-10-29）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。
// 門は便の置き場（HANDOFF_DIR）を読み込みの時に 1 回だけ読むので、置き場ごとに別の module として読み込む（同じ file に query を付ける）。
// 2 件は外から起こす: 標準入力・標準出力の口と、落ちたときに閉じること（閉じるのは run() で、main ではない）。
// 名前は契約試験の名前の頭に「bell-guard: 」を足したもの（旧い節の名前には門の名が無かった）。契約試験はこの file を走らせ、「TS の試験 test_gate_bell.ts: bell-guard: …」として数える
//   3 セッションは中身を SendMessage 本文で送っていた（SendMessage 74 通・呼び鈴 0 通、2026-08-22）。**会話は消える。便は残る。**
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "vendor", "maynae", "hooks", "bell-guard.mts");

//   A folder of our own for the letters and the state. The gate reads the state folder on each call, the letters' folder when loaded
//   便と状態の、自分だけの置き場。門は状態の置き場を呼ぶたびに、便の置き場を読み込みの時に読む
const wk = mkdtempSync(join(tmpdir(), "bg-wk-"));
const HD = join(wk, "handoff");
mkdirSync(HD);
const LETTER = join(HD, "2026-08-22-skill-to-qm-x.md");
writeFileSync(LETTER, "# 見本\n\n本文\n\n**おわり**\n", "utf-8");
const TAIL = [...readFileSync(LETTER, "utf-8").replace(/\s+/gu, "")].slice(-60).join("");
const LOG = join(wk, "state", "guard.jsonl");
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
// The entry puts data/env-defaults.json in the environment before a gate runs; these tests call the gate directly, so they do the same /
// 入口は門の前に data/env-defaults.json を環境に置く。この試験は門を直に呼ぶので同じことをする
for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf8")) as Record<string, unknown>)) if (k.startsWith("MAYNAE_") && typeof v === "string" && process.env[k] === undefined) process.env[k] = v;
process.env.MAYNAE_STATE_DIR = join(wk, "state");
delete process.env.MAYNAE_GUARD_LOG;
after(() => { rmSync(wk, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => void;
const mains = new Map<string, Main>();
/** The gate's main, loaded with this letters' folder / この便の置き場で読み込んだ門の main */
async function gateFor(dir: string): Promise<Main> {
  if (!mains.has(dir)) {
    process.env.HANDOFF_DIR = dir;
    mains.set(dir, (await import(`${pathToFileURL(GATE).href}?dir=${encodeURIComponent(dir)}`) as { main: Main }).main);
  }
  return mains.get(dir)!;
}

/** Call the gate in this process; what it printed / 門をこの process で呼ぶ。刷った文 */
function call(main: Main, d: Record<string, unknown>): string {
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally { process.stdout.write = write; }
  return out;
}
const payload = (message: unknown) => ({ hook_event_name: "PreToolUse", tool_name: "SendMessage", session_id: "T-bg", tool_input: { message } });
//   HANDOFF_DIR is set again before each call too, so a gate that one day reads it per call still sees this call's folder
//   呼ぶ前にも毎回 HANDOFF_DIR を合わせる（門がいつか呼ぶたびに読む形になっても、この呼び出しの置き場を読む）
const bell = async (msg: unknown, dir = HD) => {
  const main = await gateFor(dir);
  process.env.HANDOFF_DIR = dir;
  return call(main, payload(msg));
};

//   The handoff.mts the stopping text points to is the real path where the plugin sits (2026-10-03: in amate's work tree the in-repo path
//   plugins/vicara/scripts/handoff.py did not exist, and the instructions could not be followed. .mts run with node since 2026-11-16)
//   止めた文が案内する handoff.mts は、plugin の置き場の実際の道（2026-10-03、amate の作業木では
//   repo の中の道 plugins/vicara/scripts/handoff.py が在らず、案内どおりに組み立てられなかった。2026-11-16 から .mts を node で）
test("bell-guard: **止めた文が案内する handoff.mts は、実際に在る絶対の道**（repo の外の作業木でも組み立てられる）", async () => {
  let why = "";
  try { why = JSON.parse(await bell("あ".repeat(1500))).hookSpecificOutput.permissionDecisionReason; } catch { /* empty / 空 */ }
  const hp = [...new Set([...why.matchAll(/node (\S+handoff\.mts) /gu)].map((m) => m[1]))].sort();
  assert.ok(hp.length === 1 && isAbsolute(hp[0]) && existsSync(hp[0]) && statSync(hp[0]).isFile(), JSON.stringify(hp));
});
//   **A subagent's report to its parent passes** (2026-11-25, the blind judgment of 61 stops: 12 of the 19 false stops were a subagent writing
//   to team-lead; the report is also its final result and reaches the parent). Only agent_id together with the parent's name: the main thread
//   writing to team-lead, and a subagent writing to another session, keep the rule (the deny text names handoff.mts: judged, not crashed)
//   **子の体から親への報告は通す**（2026-11-25、止めた 61 件の目隠しの判定: 空振り 19 件のうち 12 件が子の体から team-lead へ。報告は子の体の
//   結果としても親に届く）。agent_id と親の名の両方があるときだけ: 親のスレッドから team-lead へ、子の体から別のセッションへは規則を当てる
//   （止めた文に handoff.mts が入る: 落ちたのではなく判定した）
const lastRule = (): string => {
  const rows = readFileSync(LOG, "utf-8").split("\n").filter(Boolean);
  try { return JSON.parse(rows[rows.length - 1]).rule; } catch { return ""; }
};
const send = async (extra: Record<string, unknown>, to: string, msg: string, dir = HD) => {
  const main = await gateFor(dir);
  process.env.HANDOFF_DIR = dir;
  return call(main, { ...payload(msg), ...extra, tool_input: { to, message: msg } });
};
//   **A tail read loosely passes, for a letter the body names** (2026-11-25, the same judgment: 2 false stops pasted the letter's last line
//   only, or lost "**" and "`" of the tail). Spaces, markdown marks and full / half width are not looked at; the tail is the 60 characters
//   or the last lines up to 20 characters. A bare name, a name of no letter, and a proof under 20 characters keep stopping
//   **本文が名を書いた便なら、ゆるく読んだ尾で通す**（2026-11-25、同じ判定: 空振り 2 件は便の最後の行だけを貼った・尾の "**" と "`" が落ちた）。
//   空白・markdown の記号・全角半角は見ない。尾は 60 字か、20 字に届くまでの最後の行。名だけ・無い便の名・20 字に足りない証しは止め続ける
const HL = join(wk, "handoff-loose");
mkdirSync(HL);
writeFileSync(join(HL, "2026-11-20-x-to-y-loose-a.md"),
  "# 見本 A\n\n本文の一行目。ここは尾に入らないくらい前にある。\n前の行は六十字の尾に入る長さで、最後の行だけを貼ると尾に足りない。\n最後の行は、二十字を超える長さの文で終わる。\n", "utf-8");
writeFileSync(join(HL, "2026-11-20-x-to-y-loose-b.md"),
  "# 見本 B\n\n本文の一行目。ここは尾に入らないくらい前にある。\n\n**`data.json` を 1 byte も変えていません。写しも作っていません**\n**元の表と鍵には触れていません**\n", "utf-8");
writeFileSync(join(HL, "2026-11-20-x-to-y-loose-c.md"),
  "# 見本 C\n\n本文の一行目。ここは尾に入らないくらい前にある。前の行は六十字の尾に入る長さ。\nＡＢＣの結果は１２３件で、すべて確かめ終えました。\n", "utf-8");
writeFileSync(join(HL, "2026-11-20-x-to-y-loose-d.md"), "# 小\n\n**おわり**\n", "utf-8");
const BODY = "あ".repeat(900);
const loose = async (msg: string) => {
  const out = await bell(msg, HL);
  return { out, rule: lastRule() };
};
//   **Review of the loose reading** (2026-11-26). High: a closing line many letters share is no proof of reading the named one (over 400
//   letters in ~/handoff end with the same line), so the last lines count only when no other letter ends the same way. Middle: the
//   60-character tail with its marks lost passes on its own (the last lines are longer than the paste). Low: the name stands alone
//   (…-24 is not …-241), INDEX.md is not a letter, and a name that is empty when read loosely names nothing
//   **ゆるい読みの査読**（2026-11-26）。高: 多くの便が同じ結びの行で終わる（~/handoff の 400 本超）ので、その行は名を書いた便を読んだ証しにならない。
//   最後の行は、ほかの便の末尾と一致しないときだけ使う。中: 記号の落ちた 60 字の尾だけで通る（最後の行は貼った分より長い）。
//   低: 名は区切られていること（…-24 は …-241 でない）、INDEX.md は便でない、ゆるく読んで空になる名は何も名指さない
const CLOSING = "以上、確かめたことと確かめていないことは本文に書きました。";
writeFileSync(join(HL, "2026-11-20-x-to-y-same-1.md"), `# 一\n\n一つ目の便の本文。ここは尾に入らないくらい前にある。前の行も六十字の尾に入る長さ。\n${CLOSING}\n`, "utf-8");
writeFileSync(join(HL, "2026-11-20-x-to-y-same-2.md"), `# 二\n\n二つ目の便の本文で、一つ目とは違うことを書いた。前の行も六十字の尾に入る長さ。\n${CLOSING}\n`, "utf-8");
const LONG = "**本文の最後の段落は六十字を超える長さで、`code` の印と **太字** を中に含み、尾を貼るときに記号が落ちやすい形にした。`end` で終わる**";
writeFileSync(join(HL, "2026-11-20-x-to-y-long-g.md"), `# 見本 G\n\n${LONG}\n`, "utf-8");
writeFileSync(join(HL, "2026-11-20-x-to-y-n-24.md"), "# 見本 24\n\n二十四番の便の最後の行は、ほかのどの便とも違う文で終わる。\n", "utf-8");
writeFileSync(join(HL, "INDEX.md"), "# 台帳\n\n台帳の最後の行は、ほかのどの便とも違う文で終わっている。\n", "utf-8");
writeFileSync(join(HL, "**.md"), "# 記号だけの名\n\n記号だけの名の便の最後の行は、ほかのどの便とも違う。\n", "utf-8");
//   **Started from outside**: closing on a crash is run()'s work, not main's, so it is seen through the mouth.
//   A tool_input that is not an object crashes and closes (read as empty, it would pass an input that was closed)
//   **外から起こす**: 落ちたときに閉じるのは run() の仕事で main ではないので、口を通して見る。
//   tool_input が object でなければ落ちて閉じる（空として読むと、閉じていた入力を通す）
const outside = (d: Record<string, unknown>) =>
  spawnSync("node", [GATE], { input: JSON.stringify(d), encoding: "utf-8", env: { ...process.env, HANDOFF_DIR: HD } });