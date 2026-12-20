// The record of taking or dropping a candidate (src/candidates.ts): a promoted candidate names an existing place, a promise card it went into is active and has a target, and a dropped candidate says why (G4-3, 2026-10-10)
// 候補の採否の記録（src/candidates.ts）: 昇格した候補は在る行き先を書き、行き先の約束カードは現役で的を持ち、破棄した候補は理由を書く（G4-3、2026-10-10）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkResolutions, type Ledgers } from "../src/candidates.ts";

const led = (over: Partial<Ledgers> = {}): Ledgers => ({
  tables: { family: { "I-1": {} }, point: { E7: {} }, candidate: { "N-1": {}, "N-2": {}, E7: {} } },
  promises: { "PRM-1": { state: "active" }, "PRM-2": { state: "retired" }, "PRM-3": { state: "active" } },
  targeted: new Set(["PRM-1"]),
  ...over,
});

test("採否（G4-3）: 昇格は行き先を書き、行き先は在る。候補の表の自分の ID は行き先に数えない（E7 は同じ ID で強制点になった）", () => {
  assert.deepEqual(checkResolutions({ E7: { state: "promoted", resolved_to: "E7" } } as never, led()), [], "強制点 E7 へ");
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: ["I-1", "E7"] } } as never, led()), [], "並びで複数へ");
  assert.deepEqual(checkResolutions({ X: { state: "promoted" } } as never, led()), ["X: promoted without resolved_to"]);
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: "I-9" } } as never, led()), ["X: resolved_to I-9 (not found)"]);
  assert.deepEqual(checkResolutions({ "N-1": { state: "promoted", resolved_to: "N-2" } } as never, led()), ["N-1: promoted into the candidate N-2"], "別の候補へ移るのは畳むことで昇格ではない");
  const onlySelf = led({ tables: { candidate: { E7: {} } } });
  assert.deepEqual(checkResolutions({ E7: { state: "promoted", resolved_to: "E7" } } as never, onlySelf), ["E7: resolved_to E7 (not found)"], "候補の表にしか無い自分の ID は行き先にならない");
});

test("採否（G4-3 の続き）: 行き先は表が自分で持つ ID だけ。constructor・toString のような、どの表にも引き継がれて在る名前は在ると読まない", () => {
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: "constructor" } } as never, led()), ["X: resolved_to constructor (not found)"]);
  assert.deepEqual(checkResolutions({ X: { state: "dropped", why: "x", resolved_to: "toString" } } as never, led()), ["X: resolved_to toString (not found)"]);
});

test("採否（G4-3）: 約束カードへの昇格は、カードが現役で、変異の台帳に的を持つときだけ", () => {
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: "PRM-1" } } as never, led()), []);
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: "PRM-2" } } as never, led()), ["X: PRM-2 is not active"]);
  assert.deepEqual(checkResolutions({ X: { state: "promoted", resolved_to: "PRM-3" } } as never, led()), ["X: PRM-3 has no target"], "書いただけで測っていないカード");
});

test("採否（G4-3）: 破棄は理由を 1 行書く。落ちた先（既存の項目・ほかの候補）は書いてもよいが、書くなら在ること。開いた候補と保管は見ない", () => {
  assert.deepEqual(checkResolutions({ X: { state: "dropped", why: "I-1 に当たる", resolved_to: "I-1" } } as never, led()), []);
  assert.deepEqual(checkResolutions({ X: { state: "dropped", why: "N-2 に畳む", resolved_to: "N-2" } } as never, led()), []);
  assert.deepEqual(checkResolutions({ X: { state: "dropped", why: " " } } as never, led()), ["X: dropped without why"]);
  assert.deepEqual(checkResolutions({ X: { state: "dropped", why: "x", resolved_to: "Z-1" } } as never, led()), ["X: resolved_to Z-1 (not found)"]);
  assert.deepEqual(checkResolutions({ X: { state: "candidate" }, Y: { state: "archived" } } as never, led()), []);
});

test("採否（G4-3）: 本物の台帳で、昇格と破棄の済んだ候補の記録に食い違いが無い", () => {
  const repo = join(import.meta.dirname, "..", "..", "..");
  const data = join(repo, "plugins", "vicara", "data");
  const read = (p: string) => JSON.parse(readFileSync(p, "utf-8"));
  const kinds = read(join(data, "kinds.json")) as Record<string, { file?: string }>;
  const tables: Ledgers["tables"] = {};
  for (const [k, v] of Object.entries(kinds)) if (!k.startsWith("_") && v.file) tables[k] = read(join(data, v.file));
  const promises = read(join(repo, ".vicara", "ledger", "promises.json"));
  const muts = read(join(repo, "plugins", "vicara", "tests", "mutations.json")) as { promise?: string }[];
  const targeted = new Set(muts.map((m) => m.promise).filter((p): p is string => !!p));
  const cands = tables.candidate;
  assert.ok(Object.values(cands).filter((c) => c.state === "promoted" || c.state === "dropped").length >= 5, "昇格と破棄の済んだ候補が在る（試験が空振りしていない）");
  assert.deepEqual(checkResolutions(cands, { tables, promises, targeted }), []);
});
