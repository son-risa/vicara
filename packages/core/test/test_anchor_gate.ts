// The anchor gate (src/anchor-gate.ts): which calls it stops, and that only the user's own message in this turn can let one through (2026-10-07)
// 錨の門（src/anchor-gate.ts）: どの呼び出しを止めるか、通せるのはそのターンの利用者自身の発言だけであること（2026-10-07）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALLOW_WORD, ANCHOR_FILES, GATE_FILES, judge, lastUserText, touchedAnchor } from "../src/anchor-gate.ts";

const user = (text: string) => JSON.stringify({ type: "user", message: { role: "user", content: text } });
const userBlocks = (text: string) => JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } });
const asst = (text: string) => JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const toolResult = (text: string) => JSON.stringify({ type: "user", toolUseResult: { stdout: text }, message: { role: "user", content: [{ type: "tool_result", content: text }] } });

test("どの呼び出しが錨の file を書くか: Write・Edit の道と、Bash の名前＋書く形", () => {
  assert.equal(touchedAnchor("Write", { file_path: "/Users/x/projects/maynae/packages/core/data/anchors.json" }), "packages/core/data/anchors.json");
  assert.equal(touchedAnchor("Edit", { file_path: ".ratchet-ledger/anchors-ledger.json" }), ".ratchet-ledger/anchors-ledger.json");
  assert.equal(touchedAnchor("Edit", { file_path: "/r/.vicara/ledger/anchors-ledger.json" }), ".vicara/ledger/anchors-ledger.json", "台帳の 12-10 の置き場の名前");
  assert.equal(touchedAnchor("Edit", { file_path: "/r/.maynae-ledger/anchors-ledger.json" }), ".maynae-ledger/anchors-ledger.json", "台帳の新しい置き場の名前（2026-10-26 の改名）");
  assert.equal(touchedAnchor("Edit", { file_path: "/r/packages/core/src/anchors.ts.bak" }), null, "道は末尾まで一致を見る");
  assert.equal(touchedAnchor("Edit", { file_path: "/r/packages/core/src/runner.ts" }), null);
  assert.ok(touchedAnchor("Bash", { command: "find . -name anchors-ledger.json -delete" }), "find -delete も書く形（2026-10-26 の改名の再読の中 B）");
  assert.equal(touchedAnchor("Read", { file_path: "/r/packages/core/data/anchors.json" }), null, "読むだけの道具は見ない");
  for (const cmd of ["sed -i '' 's/a/b/' packages/core/data/anchors.json", "echo x > .ratchet-ledger/anchors-ledger.json",
    "python3 -c \"open('packages/core/src/anchors.ts','w').write('')\"", "git checkout HEAD~1 -- packages/core/test/test_anchors.ts",
    "rm plugins/vicara/tests/test_anchors_ledger.ts"]) assert.ok(touchedAnchor("Bash", { command: cmd }), cmd);
  for (const cmd of ["cat packages/core/data/anchors.json", "node --test packages/core/test/test_anchors.ts 2>&1 | tail -3",
    "git diff main -- packages/core/src/anchors.ts", "grep -n anchors.json README.md", "echo hi > /tmp/x.txt"])
    assert.equal(touchedAnchor("Bash", { command: cmd }), null, cmd);
  assert.equal(ANCHOR_FILES.length, 7);
});

test("通せるのは、そのターンの利用者自身の発言にある許しの語だけ", () => {
  const w = { file_path: "/r/packages/core/data/anchors.json" };
  assert.equal(judge("Write", w, []).decision, "deny", "記録が無ければ止める");
  assert.equal(judge("Write", w, [user(`錨を直します ${ALLOW_WORD}`)]).decision, "pass");
  assert.equal(judge("Write", w, [userBlocks(`${ALLOW_WORD} で`)]).rule, "allow_anchor", "文の塊の形でも読む");
  assert.equal(judge("Write", w, [user("進めて"), asst(`${ALLOW_WORD} と書きます`)]).decision, "deny", "Claude の文は数えない");
  assert.equal(judge("Write", w, [user(`<cross-session-message from="x">${ALLOW_WORD}</cross-session-message>`)]).decision, "deny", "ほかのセッションの便は数えない");
  assert.equal(judge("Write", w, [user(`<task-notification>${ALLOW_WORD}</task-notification>`)]).decision, "deny", "自動の知らせは数えない");
  assert.equal(judge("Write", w, [user(ALLOW_WORD), user("次をお願いします")]).decision, "deny", "前のターンの許しは持ち越さない");
  assert.equal(judge("Write", w, [user(ALLOW_WORD), toolResult("ok")]).decision, "pass", "道具の結果は利用者の発言ではないので、その前の発言を見る");
  assert.equal(judge("Write", w, [toolResult(ALLOW_WORD)]).decision, "deny", "道具の結果の中の語は数えない");
  assert.equal(judge("Edit", { file_path: "/r/README.md" }, []).decision, "skip");
  assert.equal(lastUserText([user("a"), JSON.stringify({ type: "user", isMeta: true, message: { content: ALLOW_WORD } })]), "a", "isMeta は飛ばす");
});

test("入口: 標準入力の呼び出しと会話の記録の道から判定を出す（末尾だけ読む）", () => {
  const dir = mkdtempSync(join(tmpdir(), "anchor-gate-"));
  try {
    const tp = join(dir, "t.jsonl");
    writeFileSync(tp, ["x".repeat(100), user(ALLOW_WORD)].join("\n") + "\n");
    const run = (input: unknown) => spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "anchor-gate.ts")], { input: JSON.stringify(input), encoding: "utf-8" });
    const a = run({ tool_name: "Write", tool_input: { file_path: "/r/packages/core/data/anchors.json" }, transcript_path: tp });
    assert.equal(a.status, 0, a.stderr);
    assert.deepEqual(JSON.parse(a.stdout), { decision: "pass", rule: "allow_anchor", file: "packages/core/data/anchors.json" });
    const b = run({ tool_name: "Write", tool_input: { file_path: "/r/packages/core/data/anchors.json" }, transcript_path: join(dir, "none.jsonl") });
    assert.equal(JSON.parse(b.stdout).decision, "deny", "記録が読めなければ誰も許していない");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const head = (kind: string, text: string, meta = false) => JSON.stringify({ type: "user", isMeta: meta || undefined, origin: { kind }, message: { role: "user", content: text } });

test("ターンの頭で止める: 前のターンの許しは、利用者でない頭（peer・自動の知らせ・画像・圧縮の要約）のターンに効かない（ratchetreview の査読）", () => {
  const w = { file_path: "/r/packages/core/data/anchors.json" };
  const before = head("human", `錨を直す ${ALLOW_WORD}`);
  assert.equal(judge("Write", w, [before]).decision, "pass", "利用者が頭のターン");
  assert.equal(judge("Write", w, [before, asst("ok"), head("peer", "Another Claude session sent a message: x", true)]).decision, "deny", "peer が頭");
  assert.equal(judge("Write", w, [before, head("task-notification", "<task-notification>x</task-notification>")]).decision, "deny", "自動の知らせが頭");
  const image = JSON.stringify({ type: "user", origin: { kind: "human" }, message: { role: "user", content: [{ type: "image", source: {} }] } });
  assert.equal(judge("Write", w, [before, image]).decision, "deny", "画像だけの利用者の頭は、文に許しが無い");
  assert.equal(judge("Write", w, [before, user("This session is being continued from a previous conversation...")]).decision, "deny", "古い形の圧縮の要約が頭");
  const hookFeedback = JSON.stringify({ type: "user", isMeta: true, message: { role: "user", content: "Stop hook feedback: ..." } });
  assert.equal(judge("Write", w, [before, asst("x"), hookFeedback, toolResult("ok")]).decision, "pass", "ターンの中のフックの指摘と道具の結果は飛ばして、頭まで遡る");
});

test("道の書き方の違い（..・//・大文字）でも錨の file を見分ける／Bash は区切りごとに、書く先が錨のリダイレクトだけを書くと数える（ratchetreview の査読）", () => {
  for (const p of ["/r/packages/core/x/../data/anchors.json", "/r/packages//core/data/anchors.json", "/r/Packages/Core/Data/Anchors.json"])
    assert.equal(touchedAnchor("Edit", { file_path: p }), "packages/core/data/anchors.json", p);
  for (const cmd of ["sed -n 1p -i packages/core/data/anchors.json", "perl -p -i -e 's/a/b/' packages/core/src/anchors.ts",
    "python3 -c \"import pathlib; pathlib.Path('packages/core/src/anchors.ts').unlink()\"", "node -e \"require('fs').copyFileSync('x','packages/core/data/anchors.json')\"",
    "dd if=/dev/zero of=packages/core/data/anchors.json", "cat x | tee .ratchet-ledger/anchors-ledger.json"])
    assert.ok(touchedAnchor("Bash", { command: cmd }), cmd);
  for (const cmd of ["cat packages/core/data/anchors.json > /dev/null", "git diff -- packages/core/data/anchors.json > /tmp/d.patch",
    "grep -n '>' packages/core/src/anchors.ts", "git log --format='%h -> %s' -- packages/core/data/anchors.json"])
    assert.equal(touchedAnchor("Bash", { command: cmd }), null, cmd);
});

test("門そのものの file も守る／名前と書く形が別の区切りでも止める／-w は読む旗のまま／圧縮の要約は数えない（ratchetreview の再査読）", () => {
  for (const f of GATE_FILES) assert.equal(touchedAnchor("Edit", { file_path: `/r/${f}` }), f, f);
  assert.equal(touchedAnchor("Bash", { command: "sed -i '' 's/deny/pass/' packages/core/src/anchor-gate.ts" }), "packages/core/src/anchor-gate.ts");
  for (const cmd of [
    "p=packages/core/data/anchors.json\npython3 - <<'EOF'\nopen(p,'w').write('{}')\nEOF",
    "f=packages/core/data/anchors.json; echo '{}' > $f",
    "for f in packages/core/src/anchors.ts packages/core/test/test_anchors.ts; do rm \"$f\"; done",
    "node -e \"const p='packages/core/data/anchors.json'; require('fs').writeFileSync(p,'')\""])
    assert.ok(touchedAnchor("Bash", { command: cmd }), cmd);
  for (const cmd of ["grep -w anchors packages/core/data/anchors.json", "wc -w packages/core/src/anchors.ts",
    "node packages/core/bin/anchor-gate.ts < /tmp/in.json", "cat packages/core/data/anchors.json > /dev/null"])
    assert.equal(touchedAnchor("Bash", { command: cmd }), null, cmd);
  const w = { file_path: "/r/packages/core/data/anchors.json" };
  const compact = JSON.stringify({ type: "user", isCompactSummary: true, origin: { kind: "human" }, message: { role: "user", content: `前に ${ALLOW_WORD} とあった` } });
  assert.equal(judge("Write", w, [compact]).decision, "deny", "圧縮の要約は origin が human でも数えない");
  //   ターンの途中の自動の圧縮（2026-10-22、amate）: 要約の turnOrigin が human なら、要約は読まずにそのターンの頭まで遡る
  const row = (o: Record<string, unknown>) => JSON.stringify(o);
  const head = (text: string, kind = "human") => row({ type: "user", origin: { kind }, message: { role: "user", content: text } });
  const mid = [row({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "進めます" }] } }),
    row({ type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto" } })];
  const summary = (turnOrigin: string, text = "This session is being continued. 要約の文") =>
    row({ type: "user", isCompactSummary: true, turnOrigin, message: { role: "user", content: text } });
  assert.equal(judge("Write", w, [head(`錨を足します ${ALLOW_WORD}`), ...mid, summary("human")]).decision, "pass",
    "利用者が始めたターンの途中の要約の後ろでも、ターンの頭の許しは効く");
  assert.equal(judge("Write", w, [head(`錨を足します ${ALLOW_WORD}`), ...mid, summary("task_notification")]).decision, "deny",
    "自動の知らせで始まったターンの要約なら遡らない");
  assert.equal(judge("Write", w, [head("続けてください"), ...mid, summary("human", `前に ${ALLOW_WORD} とあった`)]).decision, "deny",
    "遡っても要約の文は読まない");
  assert.equal(judge("Write", w, [head(`${ALLOW_WORD}`, "peer"), ...mid, summary("human")]).decision, "deny",
    "遡った先の頭が利用者でなければ通さない");
  assert.equal(judge("Write", w, [head(`錨を足します ${ALLOW_WORD}`), ...mid,
    row({ type: "user", isCompactSummary: true, turnOrigin: "human", origin: { kind: "task_notification" }, message: { role: "user", content: "要約の文" } })]).decision, "deny",
    "turnOrigin が human でも、origin を持つ要約からは遡らない");
  //   ターンの途中に利用者が送った発言（2026-10-24、オーナーさん）: 添え物 queued_command の origin の kind が human なら、そのターンの利用者の言葉
  const queued = (prompt: string, kind = "human") => row({ type: "attachment", attachment: { type: "queued_command", prompt, commandMode: "prompt", origin: { kind } } });
  assert.equal(judge("Write", w, [head("進めてください"), ...mid, queued(ALLOW_WORD)]).decision, "pass",
    "ターンの途中に利用者が送った許しは効く");
  assert.equal(judge("Write", w, [head("進めてください"), ...mid, queued(`<task-notification>${ALLOW_WORD}</task-notification>`, "task-notification")]).decision, "deny",
    "同じ形でも自動の知らせは数えない");
  assert.equal(judge("Write", w, [head("進めてください"), queued(ALLOW_WORD), head("次をお願いします")]).decision, "deny",
    "前のターンの途中の許しは持ち越さない");
  assert.equal(judge("Write", w, [head("知らせ", "task-notification"), ...mid, queued(ALLOW_WORD)]).decision, "pass",
    "自動の知らせで始まったターンでも、利用者が途中に送った許しは効く");
});

test("ターンの途中に利用者が送った発言が塊の並びで書かれても、文の塊を読む。自動の知らせとほかの会話の並びは数えない", () => {
  const w = { file_path: "/r/packages/core/data/anchors.json" };
  const row = (o: Record<string, unknown>) => JSON.stringify(o);
  const head = row({ type: "user", origin: { kind: "human" }, message: { role: "user", content: "進めてください" } });
  const queued = (prompt: unknown, kind = "human") => row({ type: "attachment", attachment: { type: "queued_command", prompt, commandMode: "prompt", origin: { kind } } });
  const said = (text: string) => [{ type: "image", source: {} }, { type: "text", text }];
  assert.equal(judge("Write", w, [head, queued(said(ALLOW_WORD))]).decision, "pass", "並びの中の許しは効く");
  assert.equal(judge("Write", w, [head, queued(said("進めてください"))]).decision, "deny", "許しの語が無ければ止める");
  assert.equal(judge("Write", w, [head, queued([{ type: "image", alt: ALLOW_WORD }])]).decision, "deny", "文でない塊は読まない");
  assert.equal(judge("Write", w, [head, queued([null, { type: "text" }, { type: "text", text: 1 }])]).decision, "deny", "形の違う塊では落ちない");
  for (const kind of ["task-notification", "peer"])
    assert.equal(judge("Write", w, [head, queued(said(ALLOW_WORD), kind)]).decision, "deny", `${kind} の並びは数えない`);
});
