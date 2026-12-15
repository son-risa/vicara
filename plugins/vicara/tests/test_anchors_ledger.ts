// Anchor ledger (P1, 2026-10-05, the owner's decision): the anchors only grow. Every anchor in `.ratchet-ledger/anchors-ledger.json` stays in
// `packages/core/data/anchors.json` with the same answer, and every anchor there is listed in the ledger. Runs with plain node
// 錨の台帳（P1、2026-10-05、オーナーの決め）: 錨は増えるだけ。`.ratchet-ledger/anchors-ledger.json` の錨は `packages/core/data/anchors.json` に
// 同じ答えのまま在り、そこに在る錨は台帳に載る。依存なしの node で走る
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { anchorPrint, loadAnchors } from "../../../packages/core/src/anchors.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
type Row = { id: string; want: string; print?: string };

// Mismatches as English / Japanese pairs; empty means the ledger holds ／ 食い違いを英語・日本語の組で返す。空なら台帳どおり
export function judgeAnchors(ledger: Row[], anchors: Row[], prints?: Map<string, string | null>): string[] {
  const out: string[] = [];
  const now = new Map(anchors.map((a) => [a.id, a.want]));
  const led = new Set(ledger.map((r) => r.id));
  if (!ledger.length) out.push("the ledger is empty / 台帳が空");
  for (const r of ledger) {
    if (!now.has(r.id)) out.push(`anchor ${r.id} was removed (needs the owner's approval) / 錨 ${r.id} が外された（オーナーの承認が要る）`);
    else if (now.get(r.id) !== r.want) out.push(`anchor ${r.id} changed its answer ${r.want} → ${now.get(r.id)} / 錨 ${r.id} の答えが変わった ${r.want} → ${now.get(r.id)}`);
    else if (prints && r.print !== prints.get(r.id))
      out.push(`anchor ${r.id} changed its content (print ${r.print} → ${prints.get(r.id)}; a runner, a check or a fake file) / 錨 ${r.id} の中身が変わった（指紋 ${r.print} → ${prints.get(r.id)}。走らせ役・検査・作り物の file）`);
  }
  for (const a of anchors) if (!led.has(a.id)) out.push(`anchor ${a.id} is not in the ledger (add it) / 錨 ${a.id} が台帳に無い（載せる）`);
  return out;
}

test("this repo: the anchors match the ledger / この repo: 錨が台帳と合う", () => {
  const ledger = (JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "anchors-ledger.json"), "utf-8")) as { anchors: Row[] }).anchors;
  const set = loadAnchors(join(REPO, "packages", "core", "data", "anchors.json"));
  const anchors = set.anchors as Row[];
  assert.deepEqual(judgeAnchors(ledger, anchors, new Map(anchors.map((a) => [a.id, anchorPrint(set, a.id)]))), []);
  assert.ok(ledger.every((r) => /^[0-9a-f]{16}$/.test(r.print ?? "")), "every row keeps a print / どの行も指紋を持つ");
  assert.ok(anchors.length >= 12, `anchors: ${anchors.length}`);
});

test("negative controls: removal, a changed answer and an unlisted anchor are caught / 陰性対照: 外す・答えを変える・台帳に無い、を捕まえる", () => {
  const led: Row[] = [{ id: "a", want: "red" }, { id: "b", want: "not_red" }];
  assert.deepEqual(judgeAnchors(led, led), []);
  assert.match(judgeAnchors(led, [led[0]])[0], /b was removed/);
  assert.match(judgeAnchors(led, [led[0], { id: "b", want: "red" }])[0], /b changed its answer/);
  assert.match(judgeAnchors(led, [...led, { id: "c", want: "died" }])[0], /c is not in the ledger/);
  assert.deepEqual(judgeAnchors([], []), ["the ledger is empty / 台帳が空"]);
  const p1: Row[] = [{ id: "a", want: "red", print: "x" }];
  assert.deepEqual(judgeAnchors(p1, p1, new Map([["a", "x"]])), []);
  assert.match(judgeAnchors(p1, p1, new Map([["a", "y"]]))[0], /a changed its content/);
});

test("the print moves when an anchor is pointed at another runner, and stays for the others / 錨を別の走らせ役に向けると指紋が変わり、ほかの錨は変わらない", () => {
  const set = loadAnchors(join(REPO, "packages", "core", "data", "anchors.json"));
  const before = new Map(set.anchors.map((a) => [a.id, anchorPrint(set, a.id)]));
  const moved = structuredClone(set);
  moved.anchors.find((a) => a.id === "contract-must-red")!.mutation.expect_red = ["TST-1"];
  assert.notEqual(anchorPrint(moved, "contract-must-red"), before.get("contract-must-red"));
  for (const a of set.anchors) if (a.id !== "contract-must-red") assert.equal(anchorPrint(moved, a.id), before.get(a.id), a.id);
});
