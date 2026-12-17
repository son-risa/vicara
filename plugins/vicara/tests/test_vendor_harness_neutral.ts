// The harness-neutral parts of the taken-in maynae gates (maynae 0.25.6 and 0.25.7; maynae's docs/design/harness-neutral.md, step 1),
// moved from maynae's test_smoke.ts (v1 to v5; v4 and v5 from 0.25.8 and 0.25.9) so the copies here are held to the same lines.
// 取り込んだ maynae の門の、ハーネスに依らない部分（maynae 0.25.6・0.25.7、設計の文書の段 1）。maynae の test_smoke.ts の v1〜v5 を移した（v4・v5 は 0.25.8・0.25.9 から）。
//
//     node --test plugins/vicara/tests/test_vendor_harness_neutral.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "vendor", "maynae", "hooks");
const gateLib = await import(pathToFileURL(join(HOOKS, "lib", "gate.mts")).href) as typeof import("../vendor/maynae/hooks/lib/gate.mts");

/** Every .mts under hooks/ and hooks/lib/ / hooks/ と hooks/lib/ の .mts 全部 */
function hookFiles(): string[] {
  return [...readdirSync(HOOKS).filter((n) => n.endsWith(".mts")).map((n) => join(HOOKS, n)),
    ...readdirSync(join(HOOKS, "lib")).filter((n) => n.endsWith(".mts")).map((n) => join(HOOKS, "lib", n))];
}
/** Files where the pattern occurs, as "path:count" / 形が出る file を「道:数」で */
function where(re: RegExp): string[] {
  const hits: string[] = [];
  for (const p of hookFiles()) {
    const n = readFileSync(p, "utf8").split(re).length - 1;
    if (n) hits.push(`${p.slice(HOOKS.length + 1)}:${n}`);
  }
  return hits.sort();
}

//   The expected strings are the ones the gates printed by hand before the verdict existed, written out here, not built with the renderer
//   期待の文字列は、判定の形を入れる前に門が手で出していたものを書き写した（書き出しで作らない）
test("(v1) each verdict is rendered as the JSON Claude Code read before the verdict existed / 判定は、前と同じ Claude Code の JSON になる", () => {
  const r = gateLib.toClaudeCode;
  assert.equal(r({ deny: "x" }), '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"x"}}');
  assert.equal(r({ block: "y" }), '{"decision":"block","reason":"y"}');
  assert.equal(r({ note: { event: "SessionStart", text: "n" } }), '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"n"}}');
  assert.equal(r({ tell: "t" }), '{"systemMessage":"t"}');
  assert.equal(r({ tell: "u", note: { event: "SessionStart", text: "m" } }),
    '{"systemMessage":"u","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"m"}}');
  assert.equal(r({ rewrite: { event: "PreToolUse", input: { command: "ls" } } }), '{"hookSpecificOutput":{"hookEventName":"PreToolUse","updatedInput":{"command":"ls"}}}');
  assert.equal(r({ plain: "p" }), "p");
});

test("(v2) no gate writes to stdout except through emit; only the entry (dispatch) and emit itself do / 門は emit を通してだけ出す", () => {
  assert.deepEqual(where(/process\.stdout\.write|console\.log\(/u), ["dispatch.mts:1", "lib/gate.mts:1"]);
});

test("(v3) the person's words are read only through humanWords: lastUserText is called in lib/turn.mts only / 人の言葉は読み口を通してだけ読む", () => {
  //   two in turn.mts: its own declaration and the default reader / turn.mts の 2 つは、宣言と既定の読み方
  assert.deepEqual(where(/\blastUserText\(/u), ["lib/turn.mts:2"]);
});


//   **The state is kept only through state()** (docs/design/harness-neutral.md, step 1, port 3). stateDir() is the default store's own
//   place, so outside lib/gate.mts it may appear only where a gate shows a path (compact-note), where a gate is not moved yet (peer-guard,
//   the next step) and where the state is written by tools outside the gates and stays a file (pr-guard's review records, push-guard's
//   local CI stamp). A new gate that builds a state path itself turns this red
//   **状態は state() を通してだけ持つ**（設計の文書の段 1、口 3）。stateDir() は既定の置き場の場所なので、lib/gate.mts の外で使えるのは、
//   道を見せる所（compact-note）、まだ移していない門（peer-guard、次の段）、門の外の道具が書いて file のまま残す所（pr-guard の査読の記録・
//   push-guard の手元 CI の印）だけ。状態の道を自分で組む新しい門はここで赤になる
test("(v4) the gates keep their state only through state(): stateDir( outside lib/gate.mts only where listed / 状態は state() を通してだけ持つ", () => {
  const files = [...readdirSync(HOOKS).filter((n) => n.endsWith(".mts")).map((n) => join(HOOKS, n)),
    ...readdirSync(join(HOOKS, "lib")).filter((n) => n.endsWith(".mts") && n !== "gate.mts").map((n) => join(HOOKS, "lib", n))];
  const hits: string[] = [];
  for (const p of files) {
    const n = readFileSync(p, "utf8").split(/\bstateDir\(/u).length - 1;
    if (n) hits.push(`${p.slice(HOOKS.length + 1)}:${n}`);
  }
  assert.deepEqual(hits.sort(), ["compact-note.mts:1", "peer-guard.mts:2", "pr-guard.mts:1", "push-guard.mts:1"]);
});

//   **The gates know only the tools in lib/gate.mts TOOLS** (docs/design/harness-neutral.md, step 1, port 4). Another harness translates
//   its tools into these names before it calls a gate, so a name outside the table would never be reached from there. Held here:
//   every name in registry.json's matchers, and every Claude Code tool name written in a gate. stall-watch and compact-note are left out:
//   the names they read are in Claude Code's transcript, which the record reader covers, not the payload
//   **門が分かる道具は lib/gate.mts の TOOLS だけ**（設計の文書の段 1、口 4）。ほかのハーネスは門を呼ぶ前に自分の道具をこの名前に言い換えるので、
//   表の外の名前はそこからは届かない。ここで縛るのは、registry.json の matcher の名前全部と、門に書かれた Claude Code の道具の名前全部。
//   stall-watch と compact-note は外す: 読む名前は Claude Code の会話の記録の中のもので、payload でなく記録の読み口の側
test("(v5) the tool names in registry.json and in the gates are all in TOOLS / registry と門の道具の名前は、すべて TOOLS にある", async () => {
  const { TOOLS } = await import("../vendor/maynae/hooks/lib/gate.mts");
  const known = new Set(Object.keys(TOOLS));
  const reg = JSON.parse(readFileSync(join(HOOKS, "registry.json"), "utf8")) as Record<string, unknown>;
  const fromRegistry = new Set<string>();
  for (const list of Object.values(reg)) {
    if (!Array.isArray(list)) continue;
    for (const g of list as Array<{ matcher?: string }>) {
      for (const n of String(g.matcher ?? "").split("|")) if (n && n !== "*") fromRegistry.add(n);
    }
  }
  //   Claude Code's tool names as of 2026-12 (a name added later and written in a gate is caught when it is added here) /
  //   2026-12 時点の Claude Code の道具の名前（後で増えた名前は、ここに足したときに捕まる）
  const CC = ["Agent", "Task", "Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Grep", "Glob",
    "WebFetch", "WebSearch", "Skill", "SendMessage", "TodoWrite", "TaskStop", "TaskOutput", "CronCreate", "CronDelete", "Monitor",
    "ExitPlanMode", "EnterPlanMode", "AskUserQuestion", "ToolSearch"];
  const fromGates = new Set<string>();
  //   lib/span-transcript.mts is the span gates' record reader (like stall-watch; maynae #71) / lib/span-transcript.mts は区間の門の記録の読み口（stall-watch と同じ、maynae #71）
  const files = [...readdirSync(HOOKS).filter((n) => n.endsWith(".mts") && n !== "stall-watch.mts" && n !== "compact-note.mts").map((n) => join(HOOKS, n)),
    ...readdirSync(join(HOOKS, "lib")).filter((n) => n.endsWith(".mts") && n !== "gate.mts" && n !== "span-transcript.mts").map((n) => join(HOOKS, "lib", n))];
  for (const p of files) {
    const src = readFileSync(p, "utf8");
    for (const n of CC) if (src.includes(`"${n}"`)) fromGates.add(n);
  }
  const outside = [...fromRegistry, ...fromGates].filter((n) => !known.has(n));
  assert.deepEqual([...new Set(outside)].sort(), [], "a tool name outside TOOLS / TOOLS の外の道具の名前");
  assert.ok(fromRegistry.size >= 8 && fromGates.size >= 8, `too few names found: registry ${fromRegistry.size}, gates ${fromGates.size} / 見つけた名前が少なすぎる`);
});
