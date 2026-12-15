// Tests of scripts/gate_rate.mts, the per-model gate rate (2026-11-24, PR 1 of the per-model review).
// scripts/gate_rate.mts（門ごとの止めた率をモデルごとに数える器）の試験（2026-11-24、モデルごとの測り直しの PR 1）。
import { test } from "node:test";
import { gateName } from "../scripts/gate_files.mts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  at, epoch, family, gateHistory, gateVersionAt, kinds, lines, mergeOuts, modelTimeline, sameVersion, pluginTimeline, readTimelines, rollup, status, tally,
} from "../scripts/gate_rate.mts";
import { table } from "../evals/ledger_names.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const row = (o: Record<string, unknown>) => JSON.stringify({ at: "2026-11-01T10:00:00+0900", session: "s1", rule: "r", observe: false, ...o });
const one = () => "opus-5-5";
const nover = () => "v1";

test("gate_rate: 分母は門の対象の回（pass・note・deny）で、skip と idle は数えない。記録だけの行と dispatch の行は除き、子の体の行は別の列", () => {
  const lines = [
    row({ hook: "bell-guard", decision: "deny" }),
    row({ hook: "bell-guard", decision: "pass" }),
    row({ hook: "bell-guard", decision: "note" }),
    row({ hook: "bell-guard", decision: "skip" }),
    row({ hook: "bell-guard", decision: "idle" }),
    row({ hook: "bell-guard", decision: "deny", observe: true }),
    row({ hook: "dispatch", decision: "note", rule: "gate_version", version: "abc" }),
    row({ hook: "bell-guard", decision: "deny", agent_id: "a1" }),
    row({ hook: "bell-guard", decision: "crash" }),
  ];
  const { cells, dropped } = tally(lines, one, nover);
  const m = cells.get("bell-guard|main|opus-5-5|v1")!;
  assert.deepEqual([m.target, m.deny, m.note, m.outside, m.crash], [3, 1, 1, 2, 1]);
  const s = cells.get("bell-guard|sub|opus-5-5|v1")!;
  assert.deepEqual([s.target, s.deny], [1, 1]);
  assert.equal(dropped.observe, 1);
  assert.equal(dropped.dispatch, 1);
});

test("gate_rate: 古い綴りの判定を台帳の綴りの表で 6 語に読み替え、置けない行は unknown に数える", () => {
  const [pt] = table();
  const [key, e] = Object.entries(pt).find(([, v]) => v.decision === "deny" && typeof v["旧名"] === "string" && v["旧名"] !== "deny")!;
  const [hook, rule] = [key.split("/")[0], key.split("/").slice(1).join("/")];
  const lines = [row({ hook, rule, decision: e["旧名"] }), row({ hook, rule, decision: "no_such_word_xyz" })];
  const c = tally(lines, one, nover).cells.get(`${hook}|main|opus-5-5|v1`)!;
  assert.deepEqual([c.target, c.deny, c.unknown], [1, 1, 1]);
});

test("gate_rate: モデルは本筋の会話の記録から行の時刻で引き、opus-5-5 を opus-5 と読まない。子の記録（1 段深い）は読まない", () => {
  assert.equal(family("claude-opus-5-5"), "opus-5-5");
  assert.equal(family("claude-opus-5"), "opus-5");
  assert.equal(family("claude-fable-5-2"), "fable-5-2");
  const a = (t: string, m: string) => JSON.stringify({ type: "assistant", timestamp: t, message: { model: m } });
  const text = [a("2026-11-01T00:00:00.000Z", "claude-opus-5"), a("2026-11-01T02:00:00.000Z", "claude-opus-5"), a("2026-11-01T03:00:00.000Z", "claude-opus-5-5")].join("\n");
  const tl = modelTimeline(text);
  assert.deepEqual(tl.map((x) => x[1]), ["opus-5", "opus-5-5"]);
  assert.equal(at(tl, epoch("2026-11-01T11:30:00+0900"), "x"), "opus-5");   // 02:30Z
  assert.equal(at(tl, epoch("2026-11-01T12:30:00+0900"), "x"), "opus-5-5");
  assert.equal(at(tl, epoch("2026-10-31T00:00:00+0900"), "x"), "x");
  const dir = mkdtempSync(join(tmpdir(), "gate-rate-"));
  try {
    mkdirSync(join(dir, "p", "s1", "subagents"), { recursive: true });
    writeFileSync(join(dir, "p", "s1.jsonl"), text);
    writeFileSync(join(dir, "p", "s1", "subagents", "agent-x.jsonl"), text);
    const m = readTimelines(dir);
    assert.deepEqual([...m.keys()], ["s1"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_rate: 門の版は、効いていたプラグインの版の時点で門の file を最後に直した main の commit。main に無い版は ?、版の行より前は -", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-rate-git-"));
  const git = (...a: string[]) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" }).stdout.trim();
  try {
    git("init", "-q"); git("config", "user.email", "t@example.invalid"); git("config", "user.name", "t");
    mkdirSync(join(dir, "plugins", "vicara", "hooks"), { recursive: true });
    const commit = (f: string, s: string) => { writeFileSync(join(dir, f), s); git("add", "-A"); git("commit", "-qm", s); return git("rev-parse", "HEAD"); };
    const c1 = commit("plugins/vicara/hooks/bell_guard.py", "1");
    const c2 = commit("README", "2");
    const c3 = commit("plugins/vicara/hooks/bell-guard.mts", "3");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    const h = gateHistory(dir);
    assert.equal(gateVersionAt("bell-guard", c2.slice(0, 12), h), c1.slice(0, 9));   // the .py name is the same gate / .py の名も同じ門
    assert.equal(gateVersionAt("bell-guard", c3.slice(0, 12), h), c3.slice(0, 9));
    assert.equal(gateVersionAt("push-guard", c3.slice(0, 12), h), "-");
    assert.equal(gateVersionAt("bell-guard", "0123456789ab", h), "?");
    assert.equal(gateVersionAt("bell-guard", "-", h), "-");
    const ptl = pluginTimeline([
      row({ hook: "dispatch", rule: "gate_version", decision: "note", version: c1.slice(0, 12), at: "2026-11-01T10:00:00+0900" }),
      row({ hook: "bell-guard", decision: "pass" }),
    ]);
    assert.equal(ptl.length, 1);
    assert.equal(at(ptl, epoch("2026-11-01T09:00:00+0900"), "-"), "-");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_rate: 門の一覧（registry.json）の門は全部、gate_kinds.json で A・B・C のどれかを持つ。B だけが数で「数が足りない／比べられる」になる", () => {
  const reg = JSON.parse(readFileSync(join(HERE, "..", "hooks", "registry.json"), "utf8"));
  const names = new Set<string>();
  for (const v of Object.values(reg)) if (Array.isArray(v)) for (const e of v as { script: string }[]) names.add(gateName(e.script));   // a gate taken in from maynae is registered by its path / 取り込んだ門は道で載る
  const K = kinds();
  for (const n of names) assert.ok(["A", "B", "C"].includes(K[n]?.kind), `${n} に種類が無い`);
  const c = { target: 300, deny: 0, note: 0, outside: 0, crash: 0, unknown: 0, days: new Set(Array.from({ length: 14 }, (_, i) => String(i))) };
  assert.equal(status("B", c, 300, 14), "比べられる");
  assert.equal(status("B", { ...c, target: 299 }, 300, 14), "数が足りない");
  assert.equal(status("B", { ...c, days: new Set(["a"]) }, 300, 14), "数が足りない");
  assert.equal(status("B", undefined, 300, 14), "数が足りない");
  assert.match(status("A", c, 300, 14), /^A/);
  const r = rollup(new Map([["bell-guard|main|opus-5|v1", c], ["bell-guard|main|opus-5|v2", { ...c, target: 5 }]]), () => true);
  assert.equal(r.get("bell-guard|main|opus-5")!.target, 305);
});

test("gate_rate: 台帳は少しずつ行に分けて読み、8 MB の切れ目をまたぐ行も、末尾に改行の無い行も 1 行として返す", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-rate-lines-"));
  try {
    const long = "x".repeat((8 << 20) - 3);
    writeFileSync(join(dir, "l"), ["a", long + "yz", "日本語", "last"].join("\n"));
    const got = [...lines(join(dir, "l"))];
    assert.deepEqual(got.map((x) => x.length), [1, long.length + 2, 3, 4]);
    assert.equal(got[2], "日本語");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_rate: 査読の直し（11-24）: hook の欄の無い古い行は、古い綴りを使った門が 1 本だけならその門に数え、rule の無い古い行も綴りで読み替える。dispatch の行と置けない行は別々に数える", () => {
  const [pt] = table();
  const hooksOf = new Map<string, Set<string>>();
  for (const [k, e] of Object.entries(pt)) { const s = hooksOf.get(String(e["旧名"])) ?? new Set(); s.add(k.split("/")[0]); hooksOf.set(String(e["旧名"]), s); }
  const [key, e] = Object.entries(pt).find(([, v]) => v.decision === "deny" && v["旧名"] !== "deny" && hooksOf.get(String(v["旧名"]))!.size === 1)!;
  const hook = key.split("/")[0];
  const base = (o: Record<string, unknown>) => JSON.stringify({ at: "2026-09-01T10:00:00+0900", session: "s1", ...o });
  const { cells, dropped } = tally([
    base({ decision: e["旧名"] }),
    base({ hook, decision: e["旧名"] }),
    base({ decision: "no_such_word_xyz" }),
    base({ hook: "dispatch", decision: "note", rule: "gate_version" }),
  ], one, nover);
  const c = cells.get(`${hook}|main|opus-5-5|v1`)!;
  assert.deepEqual([c.target, c.deny, c.unknown], [2, 2, 0]);
  assert.equal(dropped.no_hook, 1);
  assert.equal(dropped.dispatch, 1);
});

test("gate_rate: 査読の直し（11-24）: 同じ門の版の比べは、両方のモデルが走った版だけを足す。門の芯 packages/core/src/<名>-gate.ts の直しも門の版に数える。止めない促しは「促し」", () => {
  const c = (target: number, deny: number) => ({ target, deny, note: 0, outside: 0, crash: 0, unknown: 0, days: new Set(["d"]) });
  const cells = new Map([
    ["bell-guard|main|opus-5|v1", c(10, 2)], ["bell-guard|main|opus-5-5|v1", c(20, 1)],
    ["bell-guard|main|opus-5|v0", c(100, 50)], ["bell-guard|main|opus-5-5|v2", c(100, 0)],
    ["bell-guard|sub|opus-5|v1", c(5, 5)], ["rc-guard|main|opus-5|v1", c(3, 1)], ["rc-guard|sub|opus-5-5|v1", c(4, 0)],
  ]);
  const s = sameVersion(cells, "opus-5", "opus-5-5");
  assert.deepEqual([s.get("bell-guard|main|opus-5")!.target, s.get("bell-guard|main|opus-5")!.deny], [10, 2]);
  assert.equal(s.get("bell-guard|main|opus-5-5")!.target, 20);
  assert.equal(s.get("rc-guard|main|opus-5"), undefined);
  assert.equal(s.get("bell-guard|sub|opus-5"), undefined);
  const dir = mkdtempSync(join(tmpdir(), "gate-rate-core-"));
  const git = (...a: string[]) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" }).stdout.trim();
  try {
    git("init", "-q"); git("config", "user.email", "t@example.invalid"); git("config", "user.name", "t");
    mkdirSync(join(dir, "plugins", "vicara", "hooks", "lib"), { recursive: true }); mkdirSync(join(dir, "plugins", "vicara", "vendor", "maynae", "hooks", "lib"), { recursive: true }); mkdirSync(join(dir, "packages", "core", "src"), { recursive: true });
    const commit = (f: string, x: string) => { writeFileSync(join(dir, f), x); git("add", "-A"); git("commit", "-qm", x); return git("rev-parse", "HEAD"); };
    commit("plugins/vicara/vendor/maynae/hooks/npm-age-guard.mts", "1");
    const c2 = commit("packages/core/src/npm-age-gate.ts", "2");
    const c3 = commit("plugins/vicara/vendor/maynae/hooks/lib/npm-age-gate.mts", "3");   // the judgement's place since 2026-12-02 / 2026-12-02 からの判定の置き場
    commit("plugins/vicara/hooks/lib/gate.mts", "4");                      // the shared part is no gate's / 共通の部品はどの門のものでもない
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    const h = gateHistory(dir);
    assert.equal(gateVersionAt("npm-age-guard", c2.slice(0, 12), h), c2.slice(0, 9));
    assert.equal(gateVersionAt("npm-age-guard", c3.slice(0, 12), h), c3.slice(0, 9));
    assert.equal(h.changes.has("gate"), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const big = { ...c(1000, 0), days: new Set(Array.from({ length: 30 }, (_, i) => String(i))) };
  assert.equal(status("B", big, 300, 14, true), "促し（対になる門で見る）");
  assert.equal(kinds()["plain-note"].nudge, true);
  assert.equal(kinds()["progress-note"].nudge, true);
});

test("gate_rate: 2 台の合算: --merge は各機の --out の分子と分母のまま足し、日は日付の一覧の和（両機の同じ日は 1 日）。B 種は、比べる 2 つのモデルのどちらかで門が走っていない機があれば比べない", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-rate-merge-"));
  try {
    const cols = ["hook", "actor", "model", "gatever", "target", "deny", "note", "outside", "crash", "unknown", "days"];
    const days = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => `2026-11-${String(a + i).padStart(2, "0")}`);
    const put = (name: string, rows: unknown[][], extra = {}) => { const p = join(dir, name); writeFileSync(p, JSON.stringify({ columns: cols, rows, dropped: {}, ...extra })); return p; };
    const mac = put("mac.json", [
      ["bell-guard", "main", "opus-5", "v1", 100, 10, 0, 0, 0, 0, days(1, 3)],
      ["bell-guard", "main", "opus-5-5", "v1", 200, 6, 2, 0, 0, 0, days(1, 11)],
      ["lang-guard", "main", "opus-5", "v1", 50, 1, 0, 0, 0, 0, days(1, 3)],
      ["lang-guard", "main", "opus-5-5", "v1", 400, 4, 0, 0, 0, 0, days(1, 20)],
    ]);
    const amate = put("amate.json", [
      ["bell-guard", "main", "opus-5", "v1", 80, 4, 0, 0, 0, 0, days(1, 2)],
      ["bell-guard", "main", "opus-5-5", "v1", 150, 3, 5, 0, 0, 0, days(6, 16)],
      ["lang-guard", "main", "opus-5-5", "v1", 0, 0, 0, 0, 0, 0, []],
    ]);
    const { cells, seen } = mergeOuts([["mac", mac], ["amate", amate]]);
    const b = rollup(cells, () => true).get("bell-guard|main|opus-5-5")!;
    //   rates are not averaged: 9/350, not (3% + 2%) / 2; every count is summed / 率どうしは足さない。どの数も足す
    assert.deepEqual([b.target, b.deny, b.note, b.days.size], [350, 9, 7, 15]);
    assert.deepEqual([...seen.get("lang-guard|main|opus-5-5")!], ["mac"]);
    assert.equal(status("B", b, 300, 14, false, []), "比べられる");
    assert.equal(status("B", b, 300, 14, false, ["amate の opus-5-5"]), "走っていない: amate の opus-5-5");
    //   the CLI: a column counted on fewer machines is not compared, and --out writes the dates and the machines / 機の欠けた列は比べず、--out は日付と機を書く
    const cli = (...a: string[]) => spawnSync(process.execPath, [join(HERE, "..", "scripts", "gate_rate.mts"), ...a, "--compare", "opus-5,opus-5-5"],
      { encoding: "utf8", env: { ...process.env, XDG_STATE_HOME: join(dir, "state"), HOME: dir } });
    const out = join(dir, "both.json");
    const r = cli("--merge", "mac=" + mac, "--merge", "amate=" + amate, "--out", out);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^lang-guard \| B \|.*\| 走っていない: amate の opus-5・amate の opus-5-5$/m);
    assert.match(r.stdout, /^bell-guard \| B \| 14\/180 \| 7.78% \| 9\/350 \|.*\| 比べられる$/m);
    assert.match(r.stdout, /合わせた機 \/ machines: mac・amate/);
    const w = JSON.parse(readFileSync(out, "utf8"));
    assert.deepEqual(w.machines, ["mac", "amate"]);
    assert.deepEqual(w.rows.find((x: unknown[]) => x[0] === "bell-guard" && x[2] === "opus-5-5")[10], days(1, 16));
    //   refused: a file whose days are a count, the same machine or file twice, a merged file, a count that is not one, --ledger with --merge
    //   断る: 日が数の file・同じ機か同じ file の 2 回・合わせた file・数でない数・--merge と --ledger
    const old = put("old.json", [["bell-guard", "main", "opus-5-5", "v1", 1, 0, 0, 0, 0, 0, 3]]);
    assert.throws(() => mergeOuts([["old", old]]), /days is a count/);
    assert.throws(() => mergeOuts([["mac", mac], ["mac2", mac]]), /given twice/);
    assert.throws(() => mergeOuts([["mac", mac], ["mac", amate]]), /given twice/);
    assert.throws(() => mergeOuts([["both", out]]), /a merged file/);
    const str = put("str.json", [["bell-guard", "main", "opus-5-5", "v1", "5", 0, 0, 0, 0, 0, []]]);
    assert.throws(() => mergeOuts([["s", str]]), /not a count/);
    const l = cli("--merge", "mac=" + mac, "--ledger", join(dir, "none.jsonl"));
    assert.notEqual(l.status, 0);
    assert.match(l.stderr, /not read with it/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
