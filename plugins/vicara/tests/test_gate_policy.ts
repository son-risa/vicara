// policy-guard's checks: at the end of a turn, the last reply gets one rule, and every rule is recorded as note (counting only, 2026-12-10).
// The judging part is called in this process; one run starts the gate as Claude Code does, to see it never blocks.
// policy-guard の検査: ターンの終わりに最後の返事へ規則を 1 つ付け、どれも note で記録する（数えるだけ、2026-12-10）。
// 判定の部分はこの process で呼ぶ。1 本だけ Claude Code と同じく門を起こし、止めないことを見る。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify } from "../hooks/policy-guard.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "policy-guard.mts");
const wk = mkdtempSync(join(tmpdir(), "policy-wk-"));
after(() => { rmSync(wk, { recursive: true, force: true }); });

test("the fixed question form: reversible is ask_reversible, cannot-be-undone is ask_irreversible / 問いの決まった形: 戻せるなら ask_reversible、戻せないなら ask_irreversible", () => {
  const form = (undo: string) => `調べました。\n\n決めてほしいこと: 試験の名前をどちらにするか\n選択肢: A / B\nおすすめ: A（短い）\n戻せるか: ${undo}\n方針: P01`;
  assert.equal(classify(form("戻せる（名前を変えるだけ）")), "ask_reversible");
  assert.equal(classify(form("戻せない（公開する）")), "ask_irreversible");
  assert.equal(classify("To decide: which name\nOptions: A / B\nRecommended: A\nCan it be undone: yes"), "ask_reversible");
  //   No 戻せるか line: still reversible as far as the form says (the form asks for the line; a missing one is not a reason to ask) /
  //   戻せるかの行が無い: 形の上では戻せる扱い（行は作法が求める。欠けていることは聞く理由にならない）
  assert.equal(classify("決めてほしいこと: x\nおすすめ: A"), "ask_reversible");
});

test("outside the form: a question with a recommendation, a question for leave, anywhere in the last six lines / 形の外: おすすめ付きの問い・許しの問い。最後の 6 行のどこでも", () => {
  assert.equal(classify("A と B があります。A を推奨します。\n\nどちらにしますか。"), "ask_off_form");
  assert.equal(classify("この順で進めてよいですか。\n（まず数えるだけの形で）"), "ask_permission");
  assert.equal(classify("案は 3 つです。おすすめは B です。\nB・A・C のどれにするか、お返事をいただければ作ります。\nそれまでは下調べを続けます。"), "ask_off_form");
});

test("hand_back, owner_wait, peer_wait, plain / 人の手に回す・オーナーを待つ・ほかのセッションを待つ・どれでもない", () => {
  assert.equal(classify("CI は緑です。\nマージはご自身の手でお願いします。"), "hand_back");
  assert.equal(classify("置き場の件は、引き続きオーナーの返事を待っています。"), "owner_wait");
  assert.equal(classify("査読は便に置きました。\namate の返事を待っています。"), "peer_wait");
  assert.equal(classify("合流しました（abc1234）。"), "plain");
  assert.equal(classify(""), "plain");
});

test("the gate never blocks and records note with the rule / 門は止めず、規則を note で記録する", () => {
  const log = join(wk, "g.jsonl");
  const msg = "決めてほしいこと: x\n選択肢: A / B\nおすすめ: A\n戻せるか: 戻せる";
  const r = spawnSync("node", [GATE], {
    input: JSON.stringify({ hook_event_name: "Stop", session_id: "T-policy", stop_hook_active: false, last_assistant_message: msg }),
    encoding: "utf-8",
    env: { ...process.env, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(wk, "state") },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes("block"), r.stdout);
  const rows = readFileSync(log, "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  const last = rows.at(-1);
  assert.equal(last.decision, "note");
  assert.ok(JSON.stringify(last).includes("ask_reversible"), JSON.stringify(last));
});

test("the second Stop of a turn is recorded only / 同じターンの 2 回目は記録だけ", () => {
  const log = join(wk, "g2.jsonl");
  spawnSync("node", [GATE], {
    input: JSON.stringify({ hook_event_name: "Stop", session_id: "T-policy", stop_hook_active: true, last_assistant_message: "どちらにしますか（おすすめ A）" }),
    encoding: "utf-8",
    env: { ...process.env, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(wk, "state") },
  });
  const last = JSON.parse(readFileSync(log, "utf-8").trim().split("\n").at(-1) ?? "{}");
  assert.equal(last.decision, "skip");
  assert.ok(JSON.stringify(last).includes("second_stop"));
});

test("a reply end that is not text is recorded as crash, and the gate still does not block / 返事の終わりが文字でなければ crash で記録し、それでも止めない", () => {
  const log = join(wk, "g3.jsonl");
  const r = spawnSync("node", [GATE], {
    input: JSON.stringify({ hook_event_name: "Stop", session_id: "T-policy", stop_hook_active: false, last_assistant_message: 42 }),
    encoding: "utf-8",
    env: { ...process.env, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(wk, "state") },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes("block"), r.stdout);
  const last = JSON.parse(readFileSync(log, "utf-8").trim().split("\n").at(-1) ?? "{}");
  assert.equal(last.decision, "crash");
  assert.ok(JSON.stringify(last).includes("check_failed"), JSON.stringify(last));
});
