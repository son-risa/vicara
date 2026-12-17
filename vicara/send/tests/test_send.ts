// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Tests for the field list vicara accepts (plain node, no dependencies).
// vicara が受け取る欄の名簿の試験（依存なしの node）。
//
//     node --test send/tests/test_send.ts
//
// Needs OSS maynae for the masking tool: $MAYNAE_OSS (default ~/projects/maynae-oss).
// The checks that read this machine's gate log or the maynae-dev hooks are skipped
// when those are not here, and say so.
// 隠す道具は OSS maynae のものを使う。門の台帳や maynae-dev の門が無い機械では、その検査を飛ばし、飛ばしたと書く。
//
// Moved from test_send.py (P2's last step, 2026-11-17), the same five checks. The masking tool is OSS maynae's
// mask_log.ts, run with the same node.
// test_send.py から移した（P2 の最後、2026-11-17）。検査は同じ 5 つ。隠す道具は OSS maynae の mask_log.ts を同じ node で走らせる
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { loads, NotJson, textLines } from "../pycompat.mts";
import type { TestContext } from "node:test";

const HOME = process.env.HOME ?? homedir();
const HERE = dirname(dirname(fileURLToPath(import.meta.url)));   // send/（この試験は send/tests/ に置く）
const FIELDS = join(HERE, "fields-maynae-dev.json");
const OSS = process.env.MAYNAE_OSS || join(HOME, "projects", "maynae-oss");
const MASK = join(OSS, "dist", "claude-code", "send", "mask_log.ts");   // maynae's built plugin (2026-12-08; was plugins/maynae) / maynae の組み立てた plugin（12-08 まで plugins/maynae）
const LOG = process.env.VICARA_DEV_LOG || join(HOME, ".local", "state", "peer-review", "guard.jsonl");
const HOOKS = normalize(join(HERE, "..", "..", "plugins", "vicara", "hooks"));   // the gates in this repo / この repo の門
const ACCEPT = join(HERE, "accept.mts");
const IDENT = /^[A-Za-z0-9_(][A-Za-z0-9_:/.()\-]{0,63}\n?$|^$/;
const SECRETS = ["taro.yamada@example.com", "090-1234-5678", "/Users/yamadataro/projects/x",
  "sk-ant-api03-FAKEKEYFAKEKEY0000", "son-risa/vicara#1234", "#4321", "山田太郎",
  "mcp__mail__send_to_customer", "r31-round9"];

type Spec = { kind: string; values?: string[] };
const fields = (): Record<string, Spec> => (JSON.parse(readFileSync(FIELDS, "utf-8")) as { fields: Record<string, Spec> }).fields;
//   GitHub's CI has no OSS tree; with MAYNAE_OSS set it is required / GitHub の CI に木は無い。MAYNAE_OSS を書けば必須
//   Skipped only when there is no clone at all: a clone without the tool at MASK (the 2026-12-08 move left the old path empty) is red,
//   not a silent skip / 飛ばすのは clone がまったく無いときだけ。clone は在るのに MASK に道具が無い（12-08 の移しで古い道が空になった）なら赤
const noOss = (): boolean => !existsSync(OSS) && !process.env.MAYNAE_OSS;
const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
function withTmp(f: (s: string) => void): void {
  const s = mkdtempSync(join(tmpdir(), "vicara-send-"));
  try { f(s); } finally { rmSync(s, { recursive: true, force: true }); }
}

test("(a) every allowed word is identifier-shaped / 許す語はすべて識別子の形", () => {
  const bad = Object.entries(fields()).filter(([, s]) => s.kind === "A").flatMap(([k, s]) => s.values!.filter((v) => !IDENT.test(v)).map((v) => [k, v]));
  assert.deepEqual(bad.slice(0, 5), []);
});

test("(b) fake secrets in every listed field and an unlisted one never reach the output / 名簿の全ての欄と名簿に無い欄に偽の秘密を入れても、出力にも表示にも出ない", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  assert.ok(existsSync(MASK), `OSS maynae not found: ${MASK}`);
  const f = fields();
  withTmp((s) => {
    const src = join(s, "in.jsonl"), dst = join(s, "out.jsonl");
    writeFileSync(src, SECRETS.map((x) => {
      const row: Record<string, unknown> = Object.fromEntries(Object.keys(f).map((k) => [k, x]));
      row.by = [x];
      row["brand_new_" + Array.from(x).slice(0, 4).join("")] = x;
      return JSON.stringify(row) + "\n";
    }).join(""), "utf-8");
    const env = { ...process.env, MAYNAE_STATE_DIR: s, MAYNAE_SEND_CONFIG: join(s, "none.json") };
    const r = spawnSync(process.execPath, [MASK, src, dst, "--fields", FIELDS], { encoding: "utf-8", env, timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    const out = readFileSync(dst, "utf-8"), said = r.stdout + r.stderr;
    const salt = readFileSync(join(s, "send-salt"), "utf-8");
    assert.equal(out.split("\n").filter((l, i, a) => i < a.length - 1 || l).length, SECRETS.length);
    for (const x of [...SECRETS, salt]) assert.ok(!out.includes(x) && !said.includes(x), x);
  });
});

test("(e) the receiver keeps what mask_log wrote and refuses rows that do not fit / 受ける側は、送る側が隠した行を残し、合わない行（生の識別子・名簿に無い欄・D の欄・決まっていない語・時刻でない値）を断る", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const [src, msk, out] = ["in.jsonl", "masked.jsonl", "out.jsonl"].map((x) => join(s, x));
    const rows = [{ at: "2026-10-18T08:00:00+0900", event: "Stop", hook: "hearsay-guard", decision: "deny",
      rule: "scope_unstated", session: "abc", msg_len: 12, cmd: "secret", tool: "Bash" }];
    writeFileSync(src, rows.map((r) => JSON.stringify(r) + "\n").join(""), "utf-8");
    const env = { ...process.env, MAYNAE_STATE_DIR: s, MAYNAE_SEND_CONFIG: join(s, "none.json") };
    let r = spawnSync(process.execPath, [MASK, src, msk, "--fields", FIELDS], { encoding: "utf-8", env });
    assert.equal(r.status, 0, r.stderr);
    const good = JSON.parse(readFileSync(msk, "utf-8")) as Record<string, unknown>;
    const bad = [{ ...good, session: "abc" }, { ...good, brand_new: 1 }, { ...good, cmd: "secret" },
      { ...good, rule: "taro.yamada@example.com" }, { ...good, at: "090-1234-5678" }, { ...good, msg_len: "12" }];
    appendFileSync(msk, bad.map((b) => JSON.stringify(b) + "\n").join(""), "utf-8");
    r = spawnSync(process.execPath, [ACCEPT, msk, out, "--fields", FIELDS], { encoding: "utf-8" });
    const said = JSON.parse(r.stdout) as { kept: number; refused: number };
    const kept = readFileSync(out, "utf-8").split("\n").filter(Boolean);
    assert.ok(r.status === 0 && said.kept === 1 && said.refused === bad.length, JSON.stringify(said));
    assert.deepEqual(JSON.parse(kept[0]), good);
    for (const x of ["abc", "secret", "taro.yamada@example.com", "090-1234-5678"]) assert.ok(!r.stdout.includes(x), x);
  });
});

//   2026-12-15: the gate version (gate_version's version and prev) goes raw since vicara went public (the owner's decision). The receiver
//   takes only a commit's lowercase hex (7 to 40) or "v" + major.minor.patch; anything else is refused /
//   2026-12-15: 門の版は vicara の公開の後は生のまま送る（オーナーの決め）。受け口は commit の頭か "v0.65.134" の形だけを受け取り、ほかは断る
const VER_GOOD = ["0123456789ab", "abc1234", "0123456789abcdef0123456789abcdef01234567", "v0.65.134", "v10.200.3000"];
const VER_BAD: unknown[] = ["0123456789AB", "abc123", "0123456789abcdef0123456789abcdef012345678", "v0.65", "0.65.134", "v0.65.134\n",
  "0123456789ab\n", "v0.65.134-rc1", "V0.65.134", "abc1234 ", "v０.65.134", "v0.65.1３4", 123, true, ["abc1234"], ...SECRETS];
test("(v) the gate version is accepted raw in its two shapes, and nothing else / 門の版は 2 つの形だけ生のまま受け取り、ほかは断る", async () => {
  const { whyNot } = await import("../accept.mts");
  const f = fields();
  for (const k of ["version", "prev"]) assert.equal(f[k]?.kind, "ver", k);
  for (const v of [...VER_GOOD, null]) assert.equal(whyNot(v, f.version), null, String(v));
  for (const v of VER_BAD) assert.equal(whyNot(v as never, f.version), "not_version", JSON.stringify(v));
});

test("(v2) a gate_version row goes through mask_log raw and the receiver keeps it; other shapes do not arrive / 送る側も版を生のまま書き、受け口が残す", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const [src, msk, out] = ["in.jsonl", "masked.jsonl", "out.jsonl"].map((x) => join(s, x));
    const rows = [...VER_GOOD.map((v, i) => ({ event: "note", decision: "gate_version", version: v, prev: i ? VER_GOOD[i - 1] : null })),
      ...VER_BAD.map((v) => ({ event: "note", decision: "gate_version", version: v, prev: v }))];
    writeFileSync(src, rows.map((r) => JSON.stringify(r) + "\n").join(""), "utf-8");
    const env = { ...process.env, MAYNAE_STATE_DIR: s, MAYNAE_SEND_CONFIG: join(s, "none.json") };
    let r = spawnSync(process.execPath, [MASK, src, msk, "--fields", FIELDS], { encoding: "utf-8", env });
    assert.equal(r.status, 0, r.stderr);
    for (const x of SECRETS) assert.ok(!readFileSync(msk, "utf-8").includes(x), x);
    r = spawnSync(process.execPath, [ACCEPT, msk, out, "--fields", FIELDS], { encoding: "utf-8" });
    const said = JSON.parse(r.stdout) as { kept: number; refused: number };
    assert.ok(r.status === 0 && said.kept === rows.length && said.refused === 0, JSON.stringify(said));
    const kept = readFileSync(out, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    assert.deepEqual(kept.slice(0, VER_GOOD.length).map((k) => [k.version, k.prev]), VER_GOOD.map((v, i) => [v, i ? VER_GOOD[i - 1] : null]));
    //   The sender drops a value of another shape; the row arrives without it / 送る側はほかの形を欄ごと落とす。行は欄なしで届く
    for (const k of kept.slice(VER_GOOD.length)) assert.ok(!("version" in k) && !("prev" in k), JSON.stringify(k));
    //   A raw value written by a broken sender is refused here (the second wall) / 送る側が壊れて書いた生の値は、ここで断る
    appendFileSync(msk, VER_BAD.map((v) => JSON.stringify({ event: "note", version: v }) + "\n").join(""), "utf-8");
    r = spawnSync(process.execPath, [ACCEPT, msk, out, "--fields", FIELDS], { encoding: "utf-8" });
    const said2 = JSON.parse(r.stdout) as { refused: number; why: Record<string, number> };
    assert.ok(said2.refused === VER_BAD.length && said2.why["version:not_version"] === VER_BAD.length, JSON.stringify(said2));
  });
});

//   2026-12-16: progress-guard (maynae 0.34.0) writes who decided (judge_by) and the word mark's answer (word_asked) / どちらで決めたかと語の印の答え
test("(j) progress-guard's judge_by and word_asked go through mask_log and the receiver keeps them / progress-guard の judge_by と word_asked が送る側を通り、受け口に届く", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const [src, msk, out] = ["in.jsonl", "masked.jsonl", "out.jsonl"].map((x) => join(s, x));
    const rows = [
      { event: "Stop", hook: "progress-guard", decision: "block", judge_by: "haiku", word_asked: false },
      { event: "Stop", hook: "progress-guard", decision: "idle", judge_by: "word", word_asked: true },
    ];
    writeFileSync(src, rows.map((r) => JSON.stringify(r) + "\n").join(""), "utf-8");
    const env = { ...process.env, MAYNAE_STATE_DIR: s, MAYNAE_SEND_CONFIG: join(s, "none.json") };
    let r = spawnSync(process.execPath, [MASK, src, msk, "--fields", FIELDS], { encoding: "utf-8", env });
    assert.equal(r.status, 0, r.stderr);
    r = spawnSync(process.execPath, [ACCEPT, msk, out, "--fields", FIELDS], { encoding: "utf-8" });
    const said = JSON.parse(r.stdout) as { kept: number; refused: number };
    assert.ok(r.status === 0 && said.kept === rows.length && said.refused === 0, JSON.stringify(said));
    const kept = readFileSync(out, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    assert.deepEqual(kept.map((k) => [k.judge_by, k.word_asked]), [["haiku", false], ["word", true]]);
  });
});

//   The lines are read in chunks (the live log is larger than a JS string can hold). Small chunks split Japanese letters, \r\n, a bad
//   byte and the BOM across the chunk edge; the lines must equal Python's open(p, encoding="utf-8", errors="replace") line by line
//   (blank lines included: accept and build_fields skip them, so their outputs alone would not show a lost \r\n join)
//   行は塊で読む（生きた台帳は JS の文字列に収まらない大きさになる）。小さな塊で、日本語の字・\r\n・壊れた byte・BOM を塊の境で割り、
//   Python の open(p, encoding="utf-8", errors="replace") の行と 1 行ずつ同じであること（空行も。accept と build_fields は空行を飛ばすので、
//   その出力だけでは \r\n の継ぎ損ないが見えない）
const CHUNK_INPUTS: Buffer[] = [
  Buffer.from("{\"段\": 1}\r\n{\"配布\": \"日本語\"}\r\r\n\r\n\n\r最後は改行なし日本", "utf-8"),
  Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("あ\r"), Buffer.from([0xe3, 0x81]), Buffer.from("\r\nい\xff\n", "latin1"), Buffer.from("\r")]),
  Buffer.from(""),
  Buffer.from("\r\n\r\n漢\r", "utf-8"),
];
test("textLines reads in chunks and gives Python's lines at any chunk size / 塊で読んでも、塊の大きさによらず Python と同じ行", (t: TestContext) => {
  const py = spawnSync("python3", ["--version"], { encoding: "utf-8" });
  if (py.status !== 0) { t.skip("no python3 to compare with"); return; }
  withTmp((s) => {
    CHUNK_INPUTS.forEach((b, k) => {
      const p = join(s, `in${k}.txt`);
      writeFileSync(p, b);
      const r = spawnSync("python3", ["-I", "-c", "import io,json,sys; print(json.dumps(list(io.open(sys.argv[1], encoding='utf-8', errors='replace'))))", p], { encoding: "utf-8" });
      assert.equal(r.status, 0, r.stderr);
      const want = JSON.parse(r.stdout) as string[];
      for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 1 << 20]) assert.deepEqual(Array.from(textLines(p, n)), want, `input ${k}, chunk ${n}`);
    });
  });
});

test("(c) every field in this machine's gate log is on the list (D counts as listed) / この機械の門の台帳の欄は、全部名簿に載っている（新しい欄に気づくため）", (t) => {
  if (!existsSync(LOG)) { t.skip("no log at " + LOG); return; }
  const keys = new Set<string>();
  for (const line of textLines(LOG)) {
    let row;
    try { row = loads(line); } catch (e) { if (e instanceof NotJson) continue; throw e; }
    //   set(row): the keys of an object, the items of a list, the letters of a string / dict は鍵、list は要素、str は字
    if (row instanceof Map) for (const k of row.keys()) keys.add(k);
    else if (typeof row === "string") for (const c of row) keys.add(c);
    else if (Array.isArray(row)) for (const x of row) keys.add(String(x));
    else throw new Error("TypeError: a log row that is not iterable");
  }
  const f = fields();
  const missing = [...keys].filter((k) => !Object.hasOwn(f, k)).sort();
  assert.deepEqual(missing, [], `not on the list (rebuild with send/build_fields.mts): ${JSON.stringify(missing)}`);
});

test("(d) the committed list equals a fresh build / 名簿が作り直したものと同じ", (t) => {
  if (!(existsSync(LOG) && isDir(HOOKS))) { t.skip("needs the maynae-dev hooks and the gate log"); return; }
  const r = spawnSync(process.execPath, [join(HERE, "build_fields.mts")], { encoding: "utf-8", timeout: 300_000, maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), JSON.parse(readFileSync(FIELDS, "utf-8")),
    "fields-maynae-dev.json is stale: node send/build_fields.mts > send/fields-maynae-dev.json");
});

//   2026-12-01: each machine also has the OSS maynae plugin's log. It is masked and accepted with OSS maynae's own field list,
//   into <machine>-maynae; the vicara list would turn its words (list-guard, unlisted) into other or refuse them
//   2026-12-01: 機械ごとに OSS maynae の plugin の台帳もある。OSS maynae の名簿で隠して受け取り、<機械>-maynae に置く
test("(f) the OSS maynae log is collected with OSS maynae's field list, into <machine>-maynae / OSS maynae の台帳は OSS maynae の名簿で集め、<機械>-maynae に置く", async (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  const { SOURCES } = await import("../collect.mts");
  const oss = SOURCES.find((x) => x.tag === "-maynae");
  assert.ok(oss && oss.optional, "a -maynae source that is skipped when the machine has no log");
  assert.equal(oss.fields, join(dirname(MASK), "fields.json"));
  assert.match(oss.here, /[/\\]maynae[/\\]guard\.jsonl$/u);
  assert.equal(SOURCES.filter((x) => !x.optional).length, 1, "the vicara gates' log stays required");
  withTmp((s) => {
    const [src, msk, out] = ["in.jsonl", "masked.jsonl", "out.jsonl"].map((x) => join(s, x));
    const row = { at: "2026-12-01T08:00:00+0900", event: "PreToolUse", hook: "list-guard", decision: "deny",
      rule: "unlisted", session: "abc", cmd: "secret" };
    writeFileSync(src, JSON.stringify(row) + "\n", "utf-8");
    const env = { ...process.env, MAYNAE_STATE_DIR: s, MAYNAE_SEND_CONFIG: join(s, "none.json") };
    let r = spawnSync(process.execPath, [MASK, src, msk, "--fields", oss.fields], { encoding: "utf-8", env });
    assert.equal(r.status, 0, r.stderr);
    r = spawnSync(process.execPath, [ACCEPT, msk, out, "--fields", oss.fields], { encoding: "utf-8" });
    const said = JSON.parse(r.stdout) as { kept: number; refused: number };
    assert.ok(r.status === 0 && said.kept === 1 && said.refused === 0, JSON.stringify(said));
    const got = JSON.parse(readFileSync(out, "utf-8")) as Record<string, unknown>;
    assert.equal(got.hook, "list-guard");
    assert.equal(got.rule, "unlisted");
    assert.ok(!("cmd" in got) && got.session !== "abc", JSON.stringify(got));
  });
});

//   The whole day on this machine (`maynae`, no ssh): two logs into two folders, a second run skips both, a machine without the
//   OSS maynae log is skipped and stays green. The ssh path (maskThere, hasLog on another machine) is not run here
//   この機械（maynae、ssh なし）で 1 日を通す: 台帳 2 つが置き場 2 つへ、2 回目は両方飛ばす、OSS maynae の台帳が無ければ飛ばして緑。
//   ssh の道（maskThere、別の機械の hasLog）はここでは走らせない
test("(g) collect.mts on this machine puts each log in its own folder and skips what is done or missing / この機械で、台帳ごとに置き場を分け、済んだ日と無い台帳を飛ばす", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const state = join(s, "state"), data = join(s, "data");
    //   VICARA_PROJECTS: no conversation records here, so the -model box is skipped (the real records are never read by a test) /
    //   会話の記録の無い置き場にして -model を飛ばす（試験で本物の記録を読まない）
    const env: NodeJS.ProcessEnv = { ...process.env, XDG_STATE_HOME: state, VICARA_DATA: data, MAYNAE_SEND_CONFIG: join(s, "none.json"),
      HANDOFF_DIR: join(s, "ho"), HANDOFF_ROSTER: join(s, "ho", "parties.json"), VICARA_PROJECTS: join(s, "no-records") };
    delete env.MAYNAE_STATE_DIR;
    const put = (dir: string, row: object): void => {
      mkdirSync(join(state, dir), { recursive: true });
      appendFileSync(join(state, dir, "guard.jsonl"), JSON.stringify(row) + "\n", "utf-8");
    };
    const at = "2026-12-01T08:00:00+0900";
    put("peer-review", { at, event: "Stop", hook: "hearsay-guard", decision: "deny", rule: "scope_unstated", session: "abc" });
    put("maynae", { at, event: "PreToolUse", hook: "list-guard", decision: "deny", rule: "unlisted", session: "abc", cmd: "secret" });
    const go = (day: string) => spawnSync(process.execPath, [join(HERE, "collect.mts"), "--day", day, "--machines", "maynae"],
      { encoding: "utf-8", env, timeout: 120_000 });
    let r = go("2026-12-01");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const got = (box: string) => JSON.parse(readFileSync(join(data, "accepted", box, "2026-12-01.jsonl"), "utf-8")) as Record<string, unknown>;
    assert.equal(got("maynae").hook, "hearsay-guard");
    const oss = got("maynae-maynae");
    assert.ok(oss.hook === "list-guard" && oss.rule === "unlisted" && !("cmd" in oss) && oss.session !== "abc", JSON.stringify(oss));
    r = go("2026-12-01");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(r.stdout.split("\n").filter((l) => l.includes('"already accepted"')).length, 2, r.stdout);
    rmSync(join(state, "maynae", "guard.jsonl"));
    r = go("2026-11-30");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.includes('"maynae-maynae"') && r.stdout.includes('"no log"'), r.stdout);
    assert.ok(!r.stdout.includes("secret") && !r.stdout.includes("abc"), r.stdout);
  });
});

test("(h) a failed day and a quiet idle check go into one letter per alert address; a good day with a live idle check writes none / 落ちた日と黙った点検の器は知らせ先ごとに便 1 通。落ちず点検も動いていれば書かない", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const state = join(s, "state"), data = join(s, "data"), ho = join(s, "ho"), idle = join(s, "idle");
    mkdirSync(ho, { recursive: true });
    mkdirSync(idle, { recursive: true });
    writeFileSync(join(ho, "parties.json"), JSON.stringify({ parties: ["maynae", "collect"], alerts_to: ["maynae"] }));
    writeFileSync(join(idle, "launchd.log"), "12-05 15:20 空いていないので走らない\n");
    //   A stand-in sysctl that says this machine never slept (2026-12-13): with the real one, a machine woken less than 3 hours ago
    //   excuses the quiet log and the letter below is not written (red on the new Mac right after setup) /
    //   眠っていないと答える偽の sysctl（2026-12-13）。本物だと、目覚めて 3 時間未満の機械では黙った記録が許され、下の便が書かれない
    //   （新しい Mac の設定の直後に赤だった）
    const bin = join(s, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "sysctl"), "#!/bin/sh\necho '{ sec = 0, usec = 0 }'\n", { mode: 0o755 });
    const env: NodeJS.ProcessEnv = { ...process.env, XDG_STATE_HOME: state, VICARA_DATA: data, MAYNAE_SEND_CONFIG: join(s, "none.json"),
      HANDOFF_DIR: ho, HANDOFF_ROSTER: join(ho, "parties.json"), MAYNAE_IDLE_STATE: idle, PATH: bin + ":" + (process.env.PATH ?? ""),
      VICARA_PROJECTS: join(s, "no-records") };
    delete env.MAYNAE_STATE_DIR;
    mkdirSync(join(state, "peer-review"), { recursive: true });
    writeFileSync(join(state, "peer-review", "guard.jsonl"), JSON.stringify({ at: "2026-12-01T08:00:00+0900", event: "Stop", hook: "hearsay-guard", decision: "deny", rule: "scope_unstated", session: "abc" }) + "\n");
    const go = (day: string, more: NodeJS.ProcessEnv = {}) => spawnSync(process.execPath, [join(HERE, "collect.mts"), "--day", day, "--machines", "maynae"],
      { encoding: "utf-8", env: { ...env, ...more }, timeout: 120_000 });
    const letters = () => readdirSync(ho).filter((x) => x.endsWith(".md"));
    let r = go("2026-12-01");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(letters(), [], "落ちず、点検の器も動いていれば便は無い");
    //   the masking tool missing, as on 12-04 / 12-04 と同じく隠す道具が無い
    r = go("2026-11-30", { MAYNAE_OSS: join(s, "no-oss") });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    let got = letters();
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.ok(got[0].includes("-collect-to-maynae-毎朝の記録集めで落ちたもの-1件-"), got[0]);
    const body = readFileSync(join(ho, got[0]), "utf-8");
    assert.ok(body.includes("maynae 2026-11-30: 隠す段で落ちた"), body);
    assert.ok(!body.includes("abc"), body);
    //   the idle check's log gone quiet (4 hours old) / 点検の器の記録が 4 時間前のまま
    const old = Date.now() / 1000 - 4 * 3600;
    utimesSync(join(idle, "launchd.log"), old, old);
    rmSync(join(ho, got[0]));
    r = go("2026-12-01");
    got = letters();
    assert.equal(got.length, 1, JSON.stringify(got) + r.stdout);
    assert.ok(readFileSync(join(ho, got[0]), "utf-8").includes("点検の器の記録が 4 時間書かれていない"), got[0]);
  });
});

test("(i) a quiet idle check is not reported when this machine woke less than the quiet time ago / 起きてから間もない機械では、点検の器の黙りを知らせない", async () => {
  const { idleQuiet, IDLE_QUIET_SEC } = await import("../collect.mts");
  withTmp((s) => {
    const log = join(s, "launchd.log");
    writeFileSync(log, "x\n");
    const t = statSync(log).mtimeMs / 1000 + IDLE_QUIET_SEC + 600;
    assert.match(String(idleQuiet(log, t, null)), /時間書かれていない/u, "眠らない機械");
    assert.equal(idleQuiet(log, t, IDLE_QUIET_SEC - 60), null, "起きて間もない");
    assert.match(String(idleQuiet(log, t, IDLE_QUIET_SEC + 60)), /時間書かれていない/u);
    assert.equal(idleQuiet(log, t - 1200, null), null, "まだ黙っていない");
    assert.match(String(idleQuiet(join(s, "none.log"), t, null)), /記録が無い/u);
  });
});

//   2026-12-15 (step 5 of the 12-14 repair list): which model each conversation ran on goes out as <machine>-model, masked with the same
//   tool and salt, so the session pseudonym matches the gate row's. The records here are made up / 会話ごとのモデルを <機械>-model で送る。
//   同じ道具・同じ塩で隠すので、会話の仮名は門の行の仮名と一致する。記録は作り物
test("(i) collect.mts sends each conversation's and subagent's model as <machine>-model; the pseudonyms match the gate rows' / 会話と子の体のモデルを <機械>-model で送り、仮名は門の行と一致する", (t) => {
  if (noOss()) { t.skip("no OSS maynae at " + MASK); return; }
  withTmp((s) => {
    const state = join(s, "state"), data = join(s, "data"), rec = join(s, "records");
    const env: NodeJS.ProcessEnv = { ...process.env, XDG_STATE_HOME: state, VICARA_DATA: data, MAYNAE_SEND_CONFIG: join(s, "none.json"),
      HANDOFF_DIR: join(s, "ho"), HANDOFF_ROSTER: join(s, "ho", "parties.json"), VICARA_PROJECTS: rec, TZ: "Asia/Tokyo" };
    delete env.MAYNAE_STATE_DIR;
    mkdirSync(join(state, "peer-review"), { recursive: true });
    writeFileSync(join(state, "peer-review", "guard.jsonl"), [
      { at: "2026-12-01T08:00:00+0900", event: "Stop", hook: "hearsay-guard", decision: "deny", rule: "scope_unstated", session: "sess-1" },
      { at: "2026-12-01T08:01:00+0900", event: "PreToolUse", hook: "bell-guard", decision: "pass", rule: "bell_ok", session: "sess-1", agent_id: "ag1" },
    ].map((r) => JSON.stringify(r) + "\n").join(""));
    const reply = (ts: string, m: string) => JSON.stringify({ type: "assistant", timestamp: ts, message: { model: m, content: [{ type: "text", text: "secret text" }] } }) + "\n";
    mkdirSync(join(rec, "-proj", "sess-1", "subagents"), { recursive: true });
    //   main: opus-5 then opus-5-5 on 12-01 (JST), and a reply of 11-30 that is not this day's / 本筋は 12-01 に 2 系統。11-30 の返事は入れない
    writeFileSync(join(rec, "-proj", "sess-1.jsonl"), reply("2026-11-30T10:00:00.000Z", "claude-haiku-4") + reply("2026-11-30T22:59:00.000Z", "claude-opus-5")
      + reply("2026-11-30T23:10:00.000Z", "claude-opus-5") + reply("2026-12-01T01:00:00.000Z", "claude-opus-5-5"));
    writeFileSync(join(rec, "-proj", "sess-1", "subagents", "agent-ag1.jsonl"), reply("2026-11-30T23:00:30.000Z", "claude-haiku-5-5"));
    const r = spawnSync(process.execPath, [join(HERE, "collect.mts"), "--day", "2026-12-01", "--machines", "maynae"], { encoding: "utf-8", env, timeout: 120_000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(!r.stdout.includes("secret") && !r.stdout.includes("sess-1"), r.stdout);
    const read = (box: string) => readFileSync(join(data, "accepted", box, "2026-12-01.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    const gates = read("maynae"), models = read("maynae-model");
    models.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    assert.deepEqual(models.map((m) => [m.at, m.model, m.agent_id === null]),
      [["2026-12-01T07:59", "opus-5", true], ["2026-12-01T08:00", "haiku", false], ["2026-12-01T10:00", "opus-5-5", true]]);
    assert.ok(models.every((m) => m.session === gates[0].session && m.session !== "sess-1"), "会話の仮名は門の行と同じ");
    assert.equal(models[1].agent_id, gates[1].agent_id, "子の体の仮名も門の行と同じ");
    assert.ok(!existsSync(join(data, "masked", "maynae-model", "2026-12-01.jsonl.raw")), "生のモデルの行は残さない");
    assert.ok(!readFileSync(join(data, "accepted", "maynae-model", "2026-12-01.jsonl"), "utf-8").includes("secret"));
  });
});
