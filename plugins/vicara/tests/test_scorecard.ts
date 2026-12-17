// The scorecard of the gates (scripts/scorecard.mts, Exit Zero 3, 2026-11-19) / 門の成績表の器の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isStop, sample, wilson, table, cards, main, named, type Draft } from "../scripts/scorecard.mts";

const row = (o: Record<string, unknown>) => JSON.stringify({ at: "2026-11-01T10:00:00+0900", decision: "deny", hook: "g", rule: "r", ...o });
//   60 stops of gate a, 10 of gate b, plus rows that are not stops / 門 a が 60 回、門 b が 10 回と、止めでない行
const LOG = [
  ...Array.from({ length: 60 }, (_, i) => row({ hook: "a", rule: i % 2 ? "x" : "y" })),
  ...Array.from({ length: 10 }, () => row({ hook: "b" })),
  row({ hook: "dispatch", by: "a" }),
  row({ hook: "a", observe: true }),
  row({ hook: "a", decision: "pass" }),
  row({ hook: "a", at: "2026-10-01T10:00:00+0900" }),
  row({ hook: "a", at: "2026-11-19T00:00:01+0900" }),
  "{broken",
];

test("scorecard: **dispatch の二重の行・observe の行・止めでない行は数えない**", () => {
  assert.equal(isStop({ decision: "deny", hook: "a" }), true);
  assert.equal(isStop({ decision: "deny", hook: "dispatch" }), false);
  assert.equal(isStop({ decision: "deny", hook: "a", observe: true }), false);
  assert.equal(isStop({ decision: "note", hook: "a" }), false);
  const r = sample(LOG, "2026-10-19", "2026-11-18", 30, 0, "s");
  assert.deepEqual(r.counts, { a: { x: 30, y: 30 }, b: { r: 10 } });
});
test("scorecard: **門ごとに n 件まで抜き、min 件より少ない門は抜かない**", () => {
  const r = sample(LOG, "2026-10-19", "2026-11-18", 30, 50, "s");
  assert.equal(r.picks.filter((p) => p.gate === "a").length, 30);
  assert.equal(r.picks.filter((p) => p.gate === "b").length, 0, "b は 10 回で min 50 に届かない");
  assert.equal(new Set(r.picks.map((p) => p.id)).size, 30, "同じ回を 2 度抜かない");
  const all = sample(LOG, "2026-10-19", "2026-11-18", 30, 0, "s");
  assert.equal(all.picks.filter((p) => p.gate === "b").length, 10, "n より少ない門は全部");
});
test("scorecard: **同じ種なら同じ回を抜き、種を変えれば別の回を抜く**", () => {
  const ids = (s: string) => sample(LOG, "2026-10-19", "2026-11-18", 10, 0, s).picks.map((p) => p.id).join(",");
  assert.equal(ids("s1"), ids("s1"));
  assert.notEqual(ids("s1"), ids("s2"));
});
test("scorecard: **95% の幅（ウィルソン）**: 0/30 の上端は約 11%、30/30 の下端は約 89%", () => {
  assert.equal(Math.round(wilson(0, 30)[1] * 100), 11);
  assert.equal(Math.round(wilson(30, 30)[0] * 100), 89);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  //   A middle value, where the p(1-p) term counts / p(1-p) の項が効く中ほどの値
  assert.deepEqual(wilson(22, 30).map((x) => Math.round(x * 1000)), [556, 858]);
});

const D = (gate: string, ...ds: string[]): Draft[] => ds.map((draft, i) => ({ id: `${gate}#${i}`, gate, draft }));
test("scorecard: **幅の下端が 70% を越えたときだけ「止めてよい」、上端が下回れば「直す候補」、またげば「幅が線をまたぐ」**", () => {
  const drafts = new Map([["m", [...D("hi", ...Array(30).fill("本物")), ...D("lo", ...Array(30).fill("空振り")),
    ...D("mid", ...Array(22).fill("本物"), ...Array(8).fill("空振り")), ...D("low", ...Array(18).fill("本物"), ...Array(12).fill("空振り"))]]]);
  const t = table(drafts, new Map(), new Map(), 0.7);
  assert.equal(t.find((l) => l.gate === "hi")!.verdict, "止めてよい");
  assert.equal(t.find((l) => l.gate === "lo")!.verdict, "直す候補");
  assert.equal(t.find((l) => l.gate === "mid")!.verdict, "幅が線をまたぐ", "22/30 は 73% でも下端は 70% を下回る");
  assert.equal(t.find((l) => l.gate === "low")!.verdict, "幅が線をまたぐ", "18/30 は 60% でも上端は 70% を越える");
});
test("scorecard: **「判じられない」は率の分母に入れない**", () => {
  const t = table(new Map([["m", D("g", "本物", "本物", "判じられない", "空振り")]]), new Map(), new Map(), 0.7);
  assert.equal(t[0].unknown, 1);
  assert.equal(t[0].precision, 2 / 3);
});
test("scorecard: **オーナーさんの判定は同じ id の下書きに勝ち、一致した数も数える**", () => {
  const drafts = new Map([["m", D("g", "空振り", "空振り", "本物")]]);
  const t = table(drafts, new Map(), new Map([["m:g#0", "本物"], ["m:g#2", "本物"]]), 0.7);
  assert.equal(t[0].real, 2);
  assert.equal(t[0].confirmed, 2);
  assert.equal(t[0].agree, 1);
});
test("scorecard: **機械ごとに分けて数え、止めた回と前回の率を添える**", () => {
  const drafts = new Map([["mac", D("g", "本物")], ["amate", D("g", "空振り")]]);
  const t = table(drafts, new Map([["mac", { g: { r1: 3, r2: 4 } }]]), new Map(), 0.7,
    [{ machine: "amate", gate: "g", precision: 0.5 } as never]);
  assert.equal(t.find((l) => l.machine === "mac")!.stops, 7);
  assert.equal(t.find((l) => l.machine === "amate")!.stops, null);
  assert.equal(t.find((l) => l.machine === "amate")!.prev, 0.5);
});
test("scorecard: **判定カードは機械と門ごとに per 枚、「判じられない」を先に出す**", () => {
  const cs = cards(new Map([["m", D("g", "本物", "空振り", "判じられない", "本物")]]), 2, "s");
  assert.equal(cs.length, 2);
  assert.equal(cs[0].confirm, "");
  //   1 of 10 under 10 seeds: an order by chance alone puts it first in all 10 with odds of 1 in 10^10 /
  //   10 件に 1 件を種 10 通りで。混ぜるだけの並びで 10 回とも先頭に来るのは 10^10 回に 1 回
  const ten = D("g", ...Array(4).fill("本物"), "判じられない", ...Array(5).fill("空振り"));
  for (let i = 0; i < 10; i++) assert.equal(cards(new Map([["m", ten]]), 1, `s${i}`)[0].key, "m:g#4", `種 s${i}`);
});
test("scorecard: **入口: sample → table が file を書き、--out が無ければ rc 2**", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-"));
  writeFileSync(join(dir, "g.jsonl"), LOG.join("\n") + "\n");
  assert.equal(main(["sample", "--log", join(dir, "g.jsonl"), "--from", "2026-10-19", "--to", "2026-11-18", "--min", "0", "--out", join(dir, "s")]), 0);
  const picks = readFileSync(join(dir, "s", "samples.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(picks.length, 40);
  writeFileSync(join(dir, "d.jsonl"), picks.map((p) => JSON.stringify({ id: p.id, gate: p.gate, draft: "本物" })).join("\n") + "\n");
  assert.equal(main(["table", "--drafts", `mac=${join(dir, "d.jsonl")}`, "--counts", `mac=${join(dir, "s", "counts.json")}`, "--out", join(dir, "t.json")]), 0);
  const t = JSON.parse(readFileSync(join(dir, "t.json"), "utf-8"));
  assert.equal(t.lines.find((l: { gate: string }) => l.gate === "a").stops, 60);
  assert.equal(main(["table", "--drafts", `mac=${join(dir, "d.jsonl")}`]), 2);
});
test("scorecard: **入口は、黙って数を変える引数を rc 2 で断り、当たらない判定は数を言う**", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-"));
  const d = join(dir, "d.jsonl"), o = join(dir, "t.json");
  writeFileSync(join(dir, "g.jsonl"), LOG.join("\n") + "\n");
  writeFileSync(d, JSON.stringify({ id: "a#1", gate: "a", draft: "本物" }) + "\n");
  const smp = (...x: string[]) => main(["sample", ...x, "--log", join(dir, "g.jsonl"), "--from", "2026-10-19", "--to", "2026-11-18", "--out", join(dir, "s")]);
  assert.equal(smp("--from", "2026-10-1"), 2, "0 埋めの無い日付");
  assert.equal(smp("--n", "abc"), 2);
  assert.equal(smp("--min", "-1"), 2);
  assert.equal(main(["table", "--drafts", `m=${d}`, "--bar", "70", "--out", o]), 2, "% のつもりの 70");
  assert.equal(main(["table", "--drafts", `m=${d}`, "--bar", "abc", "--out", o]), 2);
  assert.equal(main(["table", "--drafts", `m=${d}`, "--drafts", `m=${d}`, "--out", o]), 2, "同じ名前を 2 度");
  assert.equal(main(["table", "--drafts", d, "--drafts", d, "--out", o]), 2, "名前の無い道を 2 つ");
  assert.equal(main(["table", "--drafts", `m=${d}`, "--prev", join(dir, "none.json"), "--out", o]), 2);
  assert.equal(main(["tabel", "--out", o]), 2, "段の名前の打ち間違い");
  writeFileSync(join(dir, "bad.jsonl"), JSON.stringify({ id: "a#1", gate: "a", draft: "real" }) + "\n");
  assert.equal(main(["table", "--drafts", `m=${join(dir, "bad.jsonl")}`, "--out", o]), 2, "3 語のほかの下書き");
  writeFileSync(join(dir, "c.jsonl"), JSON.stringify({ key: "m:a#1", confirm: "real" }) + "\n");
  assert.equal(main(["table", "--drafts", `m=${d}`, "--confirm", join(dir, "c.jsonl"), "--out", o]), 2, "3 語のほかの判定");
  writeFileSync(join(dir, "c.jsonl"), [{ key: "M:a#1", confirm: "空振り" }, { key: "m:a#1", confirm: " 空振り " }].map((x) => JSON.stringify(x)).join("\n") + "\n");
  assert.equal(main(["table", "--drafts", `m=${d}`, "--confirm", join(dir, "c.jsonl"), "--out", o]), 0);
  const t = JSON.parse(readFileSync(o, "utf-8"));
  assert.deepEqual(t.lost, ["M:a#1"], "機械の名前の違う判定は当たらなかったと残す");
  assert.equal(t.lines[0].false_, 1, "前後の空白は外して当てる");
  assert.deepEqual(named(["--drafts", "x=/a=b"], "--drafts"), [["x", "/a=b"]]);
  assert.deepEqual(named(["--drafts", "/p/a=b"], "--drafts"), [["this", "/p/a=b"]], "名前の無い道の = を切れ目と読まない");
});

test("scorecard: モデルごとの抜き取り: **--by-model は止めた見本をモデルごと（本筋／子）に分けて抜く**。モデルは行の時刻に本筋の記録で使われていたもの（モデルごとの測り直しの PR 2）", () => {
  const dir = mkdtempSync(join(tmpdir(), "scorecard-model-"));
  const proj = join(dir, "projects", "p");
  mkdirSync(proj, { recursive: true });
  const say = (model: string, ts: string) => JSON.stringify({ type: "assistant", timestamp: ts, message: { model, content: [] } });
  //   s1 switches from opus-5 to fable-5-2 at 2026-11-01T03:00Z (= 12:00 +0900) / s1 は 11-01 12:00（日本時間）に opus-5 から fable-5-2 へ
  writeFileSync(join(proj, "s1.jsonl"), [say("claude-opus-5", "2026-11-01T00:00:00.000Z"), say("claude-fable-5-2", "2026-11-01T03:00:00.000Z")].join("\n") + "\n");
  writeFileSync(join(dir, "g.jsonl"), [
    ...Array.from({ length: 3 }, () => row({ hook: "a", session: "s1", at: "2026-11-01T10:00:00+0900" })),
    ...Array.from({ length: 2 }, () => row({ hook: "a", session: "s1", at: "2026-11-01T13:00:00+0900" })),
    row({ hook: "a", session: "s1", at: "2026-11-01T13:00:00+0900", agent_id: "x" }),
    row({ hook: "a", session: "nope", at: "2026-11-01T13:00:00+0900" }),
  ].join("\n") + "\n");
  assert.equal(main(["sample", "--log", join(dir, "g.jsonl"), "--from", "2026-10-19", "--to", "2026-11-18", "--min", "0", "--n", "20",
    "--by-model", "--projects", join(dir, "projects"), "--out", join(dir, "s")]), 0);
  //   a group that was not written reads as undefined, so a wrong grouping fails on the numbers, not on a missing file /
  //   書かれなかった組は undefined と読む（組み分けの誤りは file が無いことでなく数の違いで落ちる）
  const count = (g: string) => existsSync(join(dir, "s", g, "counts.json")) ? JSON.parse(readFileSync(join(dir, "s", g, "counts.json"), "utf-8")).a?.r : undefined;
  assert.deepEqual(["main.opus-5", "main.fable-5-2", "sub.unknown", "main.unknown"].map(count), [3, 2, 1, 1]);
  const picks = readFileSync(join(dir, "s", "main.fable-5-2", "samples.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(picks.map((p) => p.model), ["main.fable-5-2", "main.fable-5-2"]);
});

test("scorecard: 子の行のモデル: **agent_id のある行のモデルは、親でなく子の記録（subagents/agent-<id>.jsonl。workflow の下も）から引く**", () => {
  const dir = mkdtempSync(join(tmpdir(), "scorecard-sub-"));
  const s1 = join(dir, "projects", "p", "s1");
  mkdirSync(join(s1, "subagents", "workflows", "wf_ab12"), { recursive: true });
  const say = (model: string, ts: string) => JSON.stringify({ type: "assistant", timestamp: ts, message: { model, content: [] } });
  writeFileSync(join(dir, "projects", "p", "s1.jsonl"), say("claude-opus-5", "2026-11-01T00:00:00.000Z") + "\n");
  writeFileSync(join(s1, "subagents", "agent-x.jsonl"), say("claude-fable-5-2", "2026-11-01T03:00:00.000Z") + "\n");
  writeFileSync(join(s1, "subagents", "workflows", "wf_ab12", "agent-w.jsonl"), say("claude-sonnet-5", "2026-11-01T03:00:00.000Z") + "\n");
  writeFileSync(join(dir, "g.jsonl"), [
    row({ hook: "a", session: "s1", at: "2026-11-01T13:00:00+0900" }),
    ...Array.from({ length: 2 }, () => row({ hook: "a", session: "s1", at: "2026-11-01T13:00:00+0900", agent_id: "x" })),
    ...Array.from({ length: 3 }, () => row({ hook: "a", session: "s1", at: "2026-11-01T13:00:00+0900", agent_id: "w" })),
  ].join("\n") + "\n");
  assert.equal(main(["sample", "--log", join(dir, "g.jsonl"), "--from", "2026-10-19", "--to", "2026-11-18", "--min", "0", "--n", "20",
    "--by-model", "--projects", join(dir, "projects"), "--out", join(dir, "s")]), 0);
  const count = (g: string) => existsSync(join(dir, "s", g, "counts.json")) ? JSON.parse(readFileSync(join(dir, "s", g, "counts.json"), "utf-8")).a?.r : undefined;
  assert.deepEqual(["main.opus-5", "sub.fable-5-2", "sub.sonnet-5", "sub.opus-5"].map(count), [1, 2, 3, undefined]);
});
