// Tests of scripts/accepted_log.mts and the judging tools' default on the collected audit logs (2026-12-15, step 5 of the 12-14 repair list).
// The folders are made up in a temporary place; no real audit log is read.
// scripts/accepted_log.mts と、判定の道具が集めた監査ログを既定で読む形の試験（2026-12-15、12-14 の直す作業の 5）。
// 置き場は一時の場所に作り物で作る。本物の監査ログは読まない。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { boxes, modelOf, modelTimelines } from "../scripts/accepted_log.mts";
import { acceptedVersion, fromAccepted } from "../scripts/gate_rate.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE_RATE = join(HERE, "..", "scripts", "gate_rate.mts");
const SCORECARD = join(HERE, "..", "scripts", "scorecard.mts");

/** Rows as the masking leaves them: the time cut to the minute, session and agent_id 16 hex / 隠した後の形: 時刻は分まで、仮名は 16 字 */
const S1 = "aaaaaaaaaaaaaaaa", S2 = "bbbbbbbbbbbbbbbb", A1 = "cccccccccccccccc";
const gate = (o: Record<string, unknown>) => JSON.stringify({ at: "2026-12-10T10:05", event: "PreToolUse", session: S1, hook: "bell-guard",
  decision: "pass", rule: "r", observe: false, ...o });
const model = (o: Record<string, unknown>) => JSON.stringify({ at: "2026-12-10T10:00", event: "model", session: S1, agent_id: null,
  hook: "model-timeline", decision: "model", model: "opus-5", ...o });

function withAccepted(files: Record<string, string[]>, fn: (dir: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "accepted-test-"));
  try {
    const dir = join(root, "accepted");
    for (const [rel, rows] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), rows.map((r) => r + "\n").join(""));
    }
    fn(dir);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("accepted_log: 置き場は <pc>・<pc>-maynae が門、<pc>-model がモデル。--machines は PC の名で絞る", () => {
  withAccepted({ "amate/2026-12-10.jsonl": [], "amate-maynae/2026-12-10.jsonl": [], "amate-model/2026-12-10.jsonl": [], "maynae/2026-12-10.jsonl": [] }, (dir) => {
    assert.deepEqual(boxes(dir).map((b) => `${b.box}:${b.pc}:${b.kind}`),
      ["amate:amate:gates", "amate-maynae:amate:gates", "amate-model:amate:model", "maynae:maynae:gates"]);
    assert.deepEqual(boxes(dir, ["maynae"]).map((b) => b.box), ["maynae"]);
  });
  assert.throws(() => boxes(join(tmpdir(), "no-such-accepted-dir-1215")), /集めた監査ログの置き場が無い/u);
});

test("accepted_log: モデルは同じ PC の <pc>-model から引く。子の行は子のモデル、最初の行より前は最初のモデル、日をまたいでも移りを保つ。別の PC の同じ仮名とは結ばない", () => {
  withAccepted({
    "amate-model/2026-12-10.jsonl": [model({}), model({ at: "2026-12-10T12:00", model: "opus-5-5" }), model({ agent_id: A1, model: "haiku" })],
    //   the next day's first row repeats the model; the timeline keeps one change / 翌日の最初の行は同じモデルの繰り返し。移りは 1 つのまま
    "amate-model/2026-12-11.jsonl": [model({ at: "2026-12-11T09:00", model: "opus-5-5" })],
    "maynae-model/2026-12-10.jsonl": [model({ model: "fable-5-2" })],
  }, (dir) => {
    const tls = modelTimelines(dir);
    assert.equal(tls.get(`amate|${S1}`)?.length, 2);
    const of = (pc: string, o: Record<string, unknown>) => modelOf(tls, pc, JSON.parse(gate(o)));
    assert.equal(of("amate", { at: "2026-12-10T09:00" }), "opus-5", "最初の行より前は最初のモデル");
    assert.equal(of("amate", { at: "2026-12-10T11:00" }), "opus-5");
    assert.equal(of("amate", { at: "2026-12-11T15:00" }), "opus-5-5");
    assert.equal(of("amate", { at: "2026-12-10T13:00", agent_id: A1 }), "haiku", "子の行は子のモデル");
    assert.equal(of("maynae", { at: "2026-12-10T11:00" }), "fable-5-2", "同じ仮名でも PC ごと");
    assert.equal(of("amate", { session: S2 }), "unknown");
  });
});

test("gate_rate: 集めた監査ログが既定。門の置き場ごとに数えて足し、日は和、モデルは <pc>-model から、門の版はプラグインの版の仮名", () => {
  withAccepted({
    "amate/2026-12-10.jsonl": [
      gate({ hook: "dispatch", decision: "note", rule: "gate_version", version: "1234567890abcdef", at: "2026-12-10T08:00" }),
      gate({ decision: "deny" }), gate({ decision: "pass" }), gate({ decision: "skip" }),
      gate({ decision: "deny", agent_id: A1 }),
    ],
    "amate/2026-12-11.jsonl": [gate({ at: "2026-12-11T10:00", decision: "pass" })],
    "amate-maynae/2026-12-10.jsonl": [gate({ decision: "deny" })],
    "amate-model/2026-12-10.jsonl": [model({}), model({ agent_id: A1, model: "haiku" })],
    "maynae/2026-12-10.jsonl": [gate({ decision: "deny", at: "2026-12-10T10:00" })],
  }, (dir) => {
    const r = fromAccepted(dir);
    assert.deepEqual(r.names, ["amate", "maynae"]);
    //   amate's vicara box (2 deny + pass + pass of 12-11 under plugin p:12345678) and its OSS maynae box (no gate_version: "-") /
    //   amate の vicara の置き場と OSS maynae の置き場
    const main = r.cells.get("bell-guard|main|opus-5|p:12345678")!;
    assert.deepEqual([main.target, main.deny, main.outside, [...main.days].sort()], [3, 1, 1, ["2026-12-10", "2026-12-11"]]);
    assert.deepEqual([r.cells.get("bell-guard|main|opus-5|-")!.deny], [1], "OSS maynae の置き場の行も同じ PC の分");
    assert.equal(r.cells.get("bell-guard|sub|haiku|p:12345678")?.deny, 1, "子の行は子のモデル");
    assert.equal(r.cells.get("bell-guard|main|unknown|-")?.deny, 1, "モデルの行の無い PC は unknown");
    assert.deepEqual([...r.seen.get("bell-guard|main|opus-5")!].sort(), ["amate"]);
    assert.equal(r.dropped.amate.dispatch, 1);
    //   the CLI: the default reads --accepted, writes the merged form; --machines narrows / 既定は集めた監査ログ。--machines で絞る
    const out = join(dirname(dir), "out.json");
    const p = spawnSync(process.execPath, [GATE_RATE, "--accepted", dir, "--machines", "amate", "--out", out], { encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /集めた監査ログ/u);
    const j = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(j.machines, ["amate"]);
    assert.ok(j.rows.every((x: unknown[]) => x[2] !== "unknown"), "maynae の置き場は読んでいない");
  });
});

test("gate_rate: 生で届いた版は切らずに全部を使う。末尾だけ違う 2 つの vX.Y.Z は別の版、12 字の commit の頭もそのまま、16 字の仮名の古い行は p: と 8 字", () => {
  //   2026-12-15: the version goes raw (kind ver). Cutting to 8 made v0.65.134 and v0.65.137 one "p:v0.65.13" (review-ver2) /
  //   版は生で届く。8 字に切ると v0.65.134 と v0.65.137 が同じ p:v0.65.13 に潰れた（review-ver2）
  const ver = (version: string, at: string) => gate({ hook: "dispatch", decision: "note", rule: "gate_version", version, at });
  withAccepted({
    "amate/2026-12-14.jsonl": [ver("1234567890abcdef", "2026-12-14T08:00"), gate({ at: "2026-12-14T10:00", decision: "deny" })],
    "amate/2026-12-15.jsonl": [ver("v0.65.134", "2026-12-15T08:00"), gate({ at: "2026-12-15T10:00", decision: "deny" }),
      ver("v0.65.137", "2026-12-15T11:00"), gate({ at: "2026-12-15T12:00", decision: "deny" }), gate({ at: "2026-12-15T12:05", decision: "pass" })],
    "amate/2026-12-16.jsonl": [ver("0123456789ab", "2026-12-16T08:00"), gate({ at: "2026-12-16T10:00", decision: "deny" })],
    "amate-model/2026-12-14.jsonl": [model({ at: "2026-12-14T07:00" })],
  }, (dir) => {
    const r = fromAccepted(dir);
    const vers = [...r.cells.keys()].filter((k) => k.startsWith("bell-guard|main|opus-5|")).map((k) => k.split("|")[3]).sort();
    assert.deepEqual(vers, ["0123456789ab", "p:12345678", "v0.65.134", "v0.65.137"]);
    assert.deepEqual([r.cells.get("bell-guard|main|opus-5|v0.65.134")!.deny, r.cells.get("bell-guard|main|opus-5|v0.65.134")!.target], [1, 1]);
    assert.deepEqual([r.cells.get("bell-guard|main|opus-5|v0.65.137")!.deny, r.cells.get("bell-guard|main|opus-5|v0.65.137")!.target], [1, 2]);
  });
  assert.deepEqual(["-", "v0.65.134", "abc1234", "1234567890abcdef"].map(acceptedVersion), ["-", "v0.65.134", "abc1234", "p:12345678"]);
});

test("gate_rate: モデルの行が無いときは、全部 unknown になると知らせる（黙って 0 にしない）", () => {
  withAccepted({ "amate/2026-12-10.jsonl": [gate({ decision: "deny" })] }, (dir) => {
    const p = spawnSync(process.execPath, [GATE_RATE, "--accepted", dir], { encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /モデルの行が無い/u);
  });
});

test("scorecard sample: --log が無ければ集めた監査ログの門の置き場ごとに <out>/<置き場>/ へ抜き、source に置き場・日・行を書く。--by-model は同じ PC の <pc>-model から", () => {
  const denies = (n: number, o: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => gate({ decision: "deny", rule: `r${i % 2}`, ...o }));
  withAccepted({
    "amate/2026-12-10.jsonl": denies(3),
    "amate/2026-12-11.jsonl": denies(2, { at: "2026-12-11T10:00" }),
    "amate/2026-12-20.jsonl": denies(2, { at: "2026-12-20T10:00" }),
    "amate-model/2026-12-10.jsonl": [model({})],
    "maynae/2026-12-10.jsonl": denies(1),
  }, (dir) => {
    const out = join(dirname(dir), "sc");
    let p = spawnSync(process.execPath, [SCORECARD, "sample", "--accepted", dir, "--from", "2026-12-10", "--to", "2026-12-11", "--n", "10", "--min", "1", "--out", out], { encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr);
    assert.deepEqual(readdirSync(out).sort(), ["amate", "maynae"]);
    const picks = readFileSync(join(out, "amate", "samples.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(picks.length, 5, "期間の外の日（12-20）は抜かない");
    assert.deepEqual(picks.map((x) => x.source), ["amate/2026-12-10.jsonl:1", "amate/2026-12-10.jsonl:2", "amate/2026-12-10.jsonl:3",
      "amate/2026-12-11.jsonl:1", "amate/2026-12-11.jsonl:2"]);
    assert.deepEqual(JSON.parse(readFileSync(join(out, "amate", "counts.json"), "utf8")), { "bell-guard": { r0: 3, r1: 2 } });
    const by = join(dirname(dir), "by");
    p = spawnSync(process.execPath, [SCORECARD, "sample", "--accepted", dir, "--machines", "amate", "--by-model", "--from", "2026-12-10", "--to", "2026-12-11",
      "--n", "10", "--min", "1", "--out", by], { encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr);
    assert.deepEqual(readdirSync(join(by, "amate")), ["main.opus-5"]);
  });
});
