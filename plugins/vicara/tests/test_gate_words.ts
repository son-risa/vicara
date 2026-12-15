// vicara's words for two gates taken in from maynae (2026-12-06, decision E). maynae 0.23 took the product words (約束, 変異, mutation)
// out of intent-guard's and hearsay-guard's lists; vicara hands them back to every conversation through data/gate-words.json, named by
// MAYNAE_WORDS_FILE in data/env-defaults.json. The gates run in every folder, so this is checked **outside any repo**, through the real
// entry (hooks/dispatch.mts) and **without setting MAYNAE_WORDS_FILE here**: the path from env-defaults.json is part of what is checked
// (rust-idp's condition). CLAUDE_PLUGIN_ROOT is set, as Claude Code sets it for a plugin's hooks.
// maynae から取り込んだ 2 つの門に vicara が足す語（2026-12-06、決め E）。maynae 0.23 は製品の語（約束・変異・mutation）を intent-guard と
// hearsay-guard の一覧から外した。vicara は data/gate-words.json を data/env-defaults.json の MAYNAE_WORDS_FILE で指し、全部の会話に渡す。
// 門はどの folder でも動くので、**repo の外の folder** で、本物の入口（hooks/dispatch.mts）を通し、**ここでは MAYNAE_WORDS_FILE を置かずに**
// 確かめる。env-defaults.json から入る道も確かめる対象（rust-idp の条件）。CLAUDE_PLUGIN_ROOT は、Claude Code が plugin の門に置くとおりに置く。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const DISP = join(PLUGIN, "hooks", "dispatch.mts");
const TMP = mkdtempSync(join(tmpdir(), "vc-words-"));
after(() => { rmSync(TMP, { recursive: true, force: true }); });
//   A folder outside any repo (no settings file, no .git above it in the temp folder) / どの repo の外でもない folder
const OUT = join(TMP, "outside", "work");
mkdirSync(OUT, { recursive: true });

type Row = Record<string, unknown>;
let n = 0;
/** A clean environment: none of the session's MAYNAE_* / CLAUDE_* knobs; MAYNAE_WORDS_FILE comes only from env-defaults.json /
 *  きれいな環境: 会話の MAYNAE_*・CLAUDE_* を持ち込まない。MAYNAE_WORDS_FILE は env-defaults.json からだけ入る */
function session(root: boolean = true, extra: Record<string, string> = {}): { run: (event: string, kw: Row) => [string, Row[]] } {
  n += 1;
  const st = join(TMP, `st${n}`);
  mkdirSync(join(st, "home"), { recursive: true });
  const log = join(st, "guard.jsonl");
  const base = Object.fromEntries(Object.entries(process.env)
    .filter(([k]) => !k.startsWith("MAYNAE_") && !k.startsWith("CLAUDE_") && k !== "NODE_TEST_CONTEXT"));
  const env: NodeJS.ProcessEnv = { ...base, MAYNAE_STATE_DIR: join(st, "state"), XDG_STATE_HOME: st, MAYNAE_GUARD_LOG: log,
    HOME: join(st, "home"), MAYNAE_LANG: "ja", MAYNAE_HEARSAY_STOP: "1" };
  if (root) env.CLAUDE_PLUGIN_ROOT = PLUGIN;
  Object.assign(env, extra);
  const sid = `T-words-${n}`;
  return {
    run(event, kw) {
      const d = { hook_event_name: event, session_id: sid, cwd: OUT, transcript_path: join(st, "t.jsonl"), stop_hook_active: false, ...kw };
      const r = spawnSync("node", [DISP], { input: JSON.stringify(d), encoding: "utf-8", env, cwd: OUT, timeout: 90_000 });
      const rows = existsSync(log) ? readFileSync(log, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row) : [];
      return [r.stdout ?? "", rows];
    },
  };
}
const lastOf = (rows: Row[], hook: string): Row | undefined => rows.filter((r) => r.hook === hook && r.event === "Stop").at(-1);

test("words: env-defaults.json names vicara's words file / env-defaults.json が vicara の語の file を指す", () => {
  const env = JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf-8")) as Row;
  const words = JSON.parse(readFileSync(join(PLUGIN, String(env.MAYNAE_WORDS_FILE)), "utf-8")) as Record<string, string[]>;
  assert.deepEqual(words.count_nouns, ["約束", "変異"]);
  assert.deepEqual(words.intent_control, ["変異", "mutation", "mutatİon", "mutatıon"]);
});

test("words: outside any repo, \"N 本の約束がすべて\" after a cut is a stated whole; the same form with another noun is not / repo の外で、切った後の「N 本の約束がすべて」は分母を書いた形。ほかの名詞なら分母でない", () => {
  const verdict = (msg: string): Row | undefined => {
    const s = session();
    s.run("PostToolUse", { tool_name: "Bash", tool_input: { command: "grep -rn x src/ | head -40" }, tool_response: { stdout: "a\n".repeat(40) } });
    return lastOf(s.run("Stop", { last_assistant_message: msg })[1], "hearsay-guard");
  };
  const ok = verdict("12 本の約束がすべて通りました。"), ok2 = verdict("12 本の変異がすべて通りました。"), ng = verdict("12 本のほげがすべて通りました。");
  assert.notEqual(ok?.decision, "deny", JSON.stringify(ok));
  assert.notEqual(ok2?.decision, "deny", JSON.stringify(ok2));
  assert.equal(ng?.decision, "deny", JSON.stringify(ng));
});

test("words: outside any repo, a search for 変異 or mutation counts as looking at the denying side; another word does not / repo の外で、変異・mutation を探せば否定する側を見たと数える。ほかの語は数えない", () => {
  const verdict = (pattern: string): Row | undefined => {
    const s = session();
    s.run("PostToolUse", { tool_name: "Grep", tool_input: { pattern } });
    return lastOf(s.run("Stop", { last_assistant_message: "これは設計どおりの動きです。" })[1], "intent-guard");
  };
  assert.equal(verdict("変異の出力")?.rule, "probed");
  assert.equal(verdict("MUTATION log")?.rule, "probed");
  assert.equal(verdict("ほげの出力")?.rule, "unprobed");
});


//   An empty MAYNAE_WORDS_FILE (a settings.json env written as "") is not "no words": env-defaults.json fills only an unset name, so the
//   gates see "" and stop with words_unreadable (2026-12-06, rust-idp: lean to stopping; maynae 0.24.0) /
//   空の MAYNAE_WORDS_FILE（settings.json の env に "" と書いた形）は「語なし」でない: env-defaults.json は置かれていない名前だけを埋めるので、
//   門は "" を見て words_unreadable で止める（2026-12-06、rust-idp: 止める側に倒す。maynae 0.24.0）
test("words: an empty MAYNAE_WORDS_FILE stops both gates with words_unreadable / 空の MAYNAE_WORDS_FILE は 2 つの門を words_unreadable で止める", () => {
  const s = session(true, { MAYNAE_WORDS_FILE: "" });
  s.run("PostToolUse", { tool_name: "Grep", tool_input: { pattern: "変異の出力" } });
  const [, rows] = s.run("Stop", { last_assistant_message: "これは設計どおりの動きです。" });
  assert.equal(lastOf(rows, "hearsay-guard")?.rule, "words_unreadable", JSON.stringify(lastOf(rows, "hearsay-guard")));
  assert.equal(lastOf(rows, "intent-guard")?.rule, "words_unreadable", JSON.stringify(lastOf(rows, "intent-guard")));
});
