// The contract-test checks that read the harness's lists and key formula (tests/contract_tools.mts), written in TypeScript (P4, 2026-11-11).
// Moved from the contract test: the section "全件に戻る条件の地図" (2 checks, packages/core/bin/deps-map.ts) and the key check
// "変異の器: 的の鍵は台帳の項目の中身から作る" (now on the TS twin packages/core/src/ledger.ts mutKey). Runs with plain node (`node --test`).
// 契約試験から、器（tests/contract_tools.mts）の一覧と鍵の式を読む検査を移した（P4、2026-11-11）: 節「全件に戻る条件の地図」の 2 本
// （packages/core/bin/deps-map.ts）と「変異の器: 的の鍵は台帳の項目の中身から作る」（TS の双子 packages/core/src/ledger.ts の mutKey で見る）。
// 依存なしの node で走る。
//
//   P4 段3-5 (2026-11-12) added, at the end: the read-only key command, the shadow judgment, the general runner's stage 2, the
//   npm-age-guard mouth, and (until P4 bundle 9, 2026-11-16, when they were removed) the Python parts mutation_defer.py / mutation_record.py.
//   P4 段3-2 (2026-11-12): the harness's lists and the PR narrowing are tests/contract_tools.mts (rewritten from contract_tools.py), imported
//   here. The narrowing checks (outside / inside targets, a touched TS test file, a shared baseline, the harness, the breaker) and the
//   check that every row of the bundler's table can be planned by its name's head moved here with their names, at the end.
//   P4 段3-2（2026-11-12）: 器の一覧と PR の絞りは tests/contract_tools.mts（contract_tools.py を書き直した）で、ここでは import する。
//   絞りの検査（外の的・中の的・触った TS の試験 file・共有の土台・器・ブレーカー）と、束ね役の表の 1 本ごとの行が名前の頭で計画できる検査を、
//   名前ごと末尾に移した。
//   The bundler's someoneElse (who wrote a file that changed in the live state folder) is measured here on a copy of the folder
//   (P4 段3-5, 2026-11-12; the 20 checks moved from the contract test with their names)
//   束ね役の someoneElse（本物の置き場で変わった file を誰が書いたか）を、写しの置き場で測る（契約試験から名前ごと 20 本を移した）
import { build as buildTarget } from "../../../packages/core/bin/ratchet-target.ts";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mutKey, type Mutation } from "../../../packages/core/src/ledger.ts";
import { realStateToo, timedOutSec, rowNote, notLedger, realLeaks, PH, TEST_BY, TEST_SID, someoneElse, TABLE, rowNames, rowsFor, planFor, onlyFor, onlyPattern, rowArgs, planOnly, onlyLines, NONE_RAN, eachName, namesFromOutput, dupNames, wholePlan, WHOLE_HEADS, failReasons, umbrellaNote } from "./run_contract.mts";
import * as CT from "./contract_tools.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(PLUGIN, "..", "..");
const DM_BIN = join(REPO, "packages", "core", "bin", "deps-map.ts");
const RULES = JSON.parse(readFileSync(join(REPO, "packages", "core", "data", "full-when.json"), "utf8")) as {
  not_readers?: string[]; declared?: Record<string, string>;
};

//   The harness's lists, imported (P4 段3-2; they were read as text from contract_tools.py). Empty lists are a named failure /
//   器の一覧を import する（段3-2 までは contract_tools.py を字で読んでいた）。空なら名前のついた失敗にする
const LISTS = CT.OUTSIDE?.length && CT.HARNESS?.length && Object.keys(CT.BASE_TOKENS ?? {}).length
  ? { full_when: [...CT.FULL_WHEN], base_tokens: { ...CT.BASE_TOKENS }, outside: [...CT.OUTSIDE] } : null;

type DepsMap = {
  weak?: string[]; token_mismatch?: string[]; direction?: string; threshold?: number;
  bases?: Record<string, { readers?: string[]; n?: number }>; _err?: string;
};

/** Run the map on the given lists, with MAYNAE_FULL_WHEN_* cleared and then `env` set / 一覧を渡して地図を走らせる */
function dm(full_when: string[], base_tokens: Record<string, string>, env: Record<string, string> = {}): [number | null, DepsMap] {
  const e: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("MAYNAE_FULL_WHEN_")) e[k] = v;
  const r = spawnSync(process.execPath, [DM_BIN, PLUGIN], {
    input: JSON.stringify({ full_when, base_tokens, outside: LISTS?.outside ?? [] }), encoding: "utf8", env: { ...e, ...env },
  });
  try {
    return [r.status, JSON.parse(r.stdout) as DepsMap];
  } catch {
    return [r.status, { _err: (r.stderr || "").slice(-300) }];
  }
}

test("全件に戻る条件の地図: 器の手書きの一覧は、どの土台も根拠（読み手が閾値以上か、理由の宣言）を持ち、綴りの一覧と食い違わない（片向き・既定の決め）", () => {
  assert.ok(LISTS, "tests/contract_tools.mts の FULL_WHEN・BASE_TOKENS・OUTSIDE が引けない（空か、名前が変わった）");
  const [rc, m] = dm(LISTS.full_when, LISTS.base_tokens);
  //   No reader is a file that holds a list itself (not_readers): counting it makes the basis count itself (2026-09-30)
  //   読み手に、一覧そのものを持つ file（not_readers）が混ざっていない（数えると根拠が自分を数える形になる。2026-09-30）
  const nr = RULES.not_readers ?? [];
  const self = [...new Set(Object.values(m.bases ?? {}).flatMap((v) => v.readers ?? [])
    .filter((r) => nr.some((x) => (x.endsWith("/") ? r.startsWith(x) : r === x))))].sort();
  //   An entry grouped by a head (ends with /) silently drops files that really read a base / 頭でまとめた項目（本当に土台を読む file を黙って外す）
  const heads = nr.filter((x) => x.endsWith("/"));
  const n = Object.fromEntries(Object.entries(m.bases ?? {}).map(([b, v]) => [b, v.n]));
  assert.ok(rc === 0 && JSON.stringify(m.weak) === "[]" && JSON.stringify(m.token_mismatch) === "[]" && !self.length && !heads.length
    && m.direction === "one" && Object.keys(m.bases ?? {}).length === Object.keys(LISTS.base_tokens).length,
  `rc=${rc} ／ 弱い=${JSON.stringify(m.weak)} ／ 食い違い=${JSON.stringify(m.token_mismatch)} ／ 一覧を持つ file=${JSON.stringify(self)} ／ `
    + `頭=${JSON.stringify(heads)} ／ 読み手=${JSON.stringify(n)} ／ ${m._err ?? ""}`);
});

test("全件に戻る条件の地図: 向きと閾値は環境変数で切り替わり、どの決めで走ったかが地図に残る（綴りの一覧の抜けも食い違いとして出す）", () => {
  assert.ok(LISTS, "tests/contract_tools.mts の FULL_WHEN・BASE_TOKENS・OUTSIDE が引けない（空か、名前が変わった）");
  const bt = LISTS.base_tokens;
  const hi = dm(LISTS.full_when, bt, { MAYNAE_FULL_WHEN_THRESHOLD: "100000" });
  const both = dm(LISTS.full_when, bt, { MAYNAE_FULL_WHEN_DIRECTION: "both" });
  const gapB = Object.keys(bt).sort()[0];
  const gap = dm(LISTS.full_when, Object.fromEntries(Object.entries(bt).filter(([k]) => k !== gapB)));
  //   Raising the threshold weakens only the bases with no declared reason / 閾値を上げると、宣言の無い土台だけが弱くなる
  const undecl = Object.keys(bt).filter((b) => !(b in (RULES.declared ?? {})));
  assert.ok(hi[0] === 1 && hi[1].threshold === 100000 && JSON.stringify([...(hi[1].weak ?? [])].sort()) === JSON.stringify(undecl.sort())
    && both[1].direction === "both" && gap[0] === 1 && JSON.stringify(gap[1].token_mismatch) === JSON.stringify([gapB]),
  `閾値=${hi[1].threshold} 弱い=${(hi[1].weak ?? []).length}（宣言の無い土台 ${undecl.length}）／ 向き=${both[1].direction} ／ `
    + `抜け=${JSON.stringify(gap[1].token_mismatch)}（${gapB} のはず）`);
});

test("変異の器: 的の鍵は台帳の項目の中身から作る（欄の順に依らず、中身が 1 文字でも変われば別の鍵）", () => {
  const k = (o: Record<string, unknown>) => mutKey(o as unknown as Mutation);
  assert.ok(k({ a: 1, b: 2 }) === k({ b: 2, a: 1 }) && k({ a: 1, b: 2 }) !== k({ a: 1, b: 3 }),
    `${k({ a: 1, b: 2 })} / ${k({ b: 2, a: 1 })} / ${k({ a: 1, b: 3 })}`);
});

// ---- Who wrote it: the bundler's someoneElse on a copy of the state folder (P4 段3-5, 2026-11-12, from test_contract.py) ----
//   書き手を見分ける器（束ね役の someoneElse）を、写しの置き場で測る（本物には書かない）。契約試験の「本物の台帳が、この走行で変わっていないこと」の節から移した
const SE = mkdtempSync(join(tmpdir(), "someone-else-"));
after(() => rmSync(SE, { recursive: true, force: true }));
const seUuid = "12345678-1234-1234-1234-123456789abc";
const seOwn = "a".repeat(40);                                 // a tree this run's tests made / この走行の試験の木、という体の sha
const seOther = "b".repeat(40);
const seReal = "c".repeat(64);                                // the real tree's content key / 本物の木の中身の鍵、という体
const sePh = PH + "読んだセッションのid。**別の文脈で読んだなら、その id**>";   // a prescription's sample text / 処方の見本の文
const seMine = new Set([seOwn, seReal]);
const seRl = new Set([seReal]);
const put = (rel: string, body: unknown): void => {
  mkdirSync(dirname(join(SE, rel)), { recursive: true });
  writeFileSync(join(SE, rel), typeof body === "string" ? body : JSON.stringify(body), "utf-8");
};
put(join("review", "a.json"), { sha: seOther, session: seUuid, by: "other" });
put(join("review", "c.json"), { sha: seOther, by: "other, no session field" });
put(join("review", "b.json"), { sha: seOwn, session: "synthetic", by: "this test" });
put(join("review", seOwn + ".json"), { by: "this test, named by sha" });
put("mutation-run-abcdef012345.txt", "/somewhere/else\n1\n");
put("mutation-run-fedcba543210.txt", realpathSync(REPO) + "\n1\n");
for (const [nm, body] of Object.entries({
  r_uuid: { sha: "zzz", key: seReal, session: seUuid, by: "codereview" },
  r_none: { sha: "zzz", key: seReal, by: "old codereview" },
  r_leak: { sha: "zzz", key: seReal, session: sePh, by: PH + "誰が>" },
  r_half: { sha: "zzz", key: seReal, session: seUuid, by: PH + "誰が>" },
  r_sid: { sha: "zzz", key: seReal, session: sePh, by: "someone real" },
  r_by: { sha: seReal, by: TEST_BY, at: "x" },
  r_list: [{ sha: seReal }],
  r_tsid: { sha: "zzz", key: seReal, session: TEST_SID + "leak", by: "someone real" },
})) put(join("review", nm + ".json"), body);
for (const nm of ["ae656233d7c272bab", "aevals-out-363d9413817eae34", "c1", "body-1", "a1"]) put(join("body-context", nm + ".done"), "");
put(join("gate", "mine.json"), { verdict: "LAUNCH", session: TEST_SID + "x" });
put(join("gate", "other.json"), { verdict: "LAUNCH", session: "d9de3a28-7dbc-4be9" });
put(join("gate", "nosid.json"), { verdict: "LAUNCH" });
const se = (rel: string): boolean => someoneElse(rel, SE, seMine, seRl);
const rv = (nm: string): string => join("review", nm + ".json");

test("**他人の記録（他所の sha・`session` は UUID）を、こちらの汚染と読まない**（qm の CI を2度赤くした形。名簿でなく、記録が指す木で見る）", () => {
  assert.ok(se(rv("a")));
});
test("**他人の記録（他所の sha・`session` 欄なし）を、こちらの汚染と読まない**（置き場の実物27本中7本に欄が無い。形の代理を置かない）", () => {
  assert.ok(se(rv("c")));
});
test("**この走行の試験の木を指す記録は、こちらの汚染と読む**（陽性対照。隔離の貫通を見逃さない）", () => {
  assert.ok(!se(rv("b")));
});
test("**鍵名がこの走行の試験の木なら、中身が無くてもこちらの汚染と読む**（sha 名の古い形）", () => {
  assert.ok(!se(rv(seOwn)));
});
//   A record that points at the real tree cannot be split by fingerprints (a leak and a legitimate record carry the same key): by marks only
//   本物の木を指す記録は指紋では割れない（器の漏れも正当な記録も同じ鍵で名づく）。そこだけ身元で
test("**本物の木を指す記録で、試験の印も見本の文も無ければ他人**（`session` が UUID。codereview が走行中に置く正当な記録。8c7542a で戻っていた形）", () => {
  assert.ok(se(rv("r_uuid")));
});
test("**本物の木を指す記録で、`session` 欄が無くても、印も見本も無ければ他人**（置き場の実物27本中7本の形。欄の有無は見ない）", () => {
  assert.ok(se(rv("r_none")));
});
test("**本物の木を指す記録でも、処方の見本の文（合成の id）なら汚染と読む**（試験の処方が本物に漏れた形。陽性対照）", () => {
  assert.ok(!se(rv("r_leak")));
});
test("**本物の木を指す記録でも、試験の印（`by: 試験`）が在れば汚染と読む**（`_rv` に置く `review/<本物の sha>.json` が隔離を破って落ちた形。独立レビューが名指した漏れ）", () => {
  assert.ok(!se(rv("r_by")));
});
test("**本物の木を指す記録でも、`session` が試験の接頭辞なら汚染と読む**（④。子の契約試験の木は終わりに消えるので③では拾えない。段3-5 の査読）", () => {
  assert.ok(!se(rv("r_tsid")));
});
test("**dict でない記録（試験が置く「査読者の配列」の形）は汚染と読む**（正当な記録は必ず dict）", () => {
  assert.ok(!se(rv("r_list")));
});
test("**半分だけ埋めた記録（`session` は本物、`by` は見本のまま）も汚染と読む**（`by` の側の陽性対照。独立レビュー）", () => {
  assert.ok(!se(rv("r_half")));
});
test("**もう半分（`by` は本物、`session` は見本のまま）も汚染と読む**（`session` の側の陽性対照）", () => {
  assert.ok(!se(rv("r_sid")));
});
test("**別の木を指すハッシュ付きの印は他人**（`mutation-run-<hash>.txt` も本文の道で見る）", () => {
  assert.ok(someoneElse("mutation-run-abcdef012345.txt", SE));
});
test("**この木を指すハッシュ付きの印は、こちらの汚染と読む**（陽性対照）", () => {
  assert.ok(!someoneElse("mutation-run-fedcba543210.txt", SE));
});
test("**道具の印（`ci-local.json`・`ci-reserve.txt`）は他人**（手元 CI が走行中に書く。予約の印は JSON でないので、名前で見ないと汚染と読む）", () => {
  assert.ok(someoneElse("ci-local.json", SE), "ci-local.json");
  assert.ok(someoneElse("ci-reserve.txt", SE), "ci-reserve.txt");
  assert.ok(!someoneElse("ci-reserve.json", SE), "ci-reserve.json（名前が違えば印ではない）");
});
test("**見張りの門の鍵（`ledger-watch/<会話>/lock.d/pid`・`ledger-watch/trust/<sha>/lock.d/pid`）は他人。同じ置き場の鍵でない file は今までどおり書き手で見る**（生きた会話が道具を呼ぶたびに書き換え、親が作業中の CI が赤になった。2026-12-15）", () => {
  assert.ok(someoneElse(join("ledger-watch", "86a84468-24c7-4e2c-9a5f-9e7d3e63d2e7", "lock.d", "pid"), SE), "会話の鍵");
  assert.ok(someoneElse(join("ledger-watch", "trust", "57b51916f479fd642b4c0c89fb07961fd3f862b4", "lock.d", "pid"), SE), "trust の鍵");
  assert.ok(!someoneElse(join("ledger-watch", "86a84468-24c7-4e2c-9a5f-9e7d3e63d2e7", "base.json"), SE), "鍵でない file");
  assert.ok(!someoneElse(join("other", "lock.d", "pid"), SE), "見張りの門の外の鍵");
  // 鍵を作る一時の folder と、古い鍵を取る folder も門のもの（段 3 の走行で 2 回目の赤。2026-12-15）
  assert.ok(someoneElse(join("ledger-watch", "trust", "57b51916f479fd642b4c0c89fb07961fd3f862b4", "lock.d.new.26008", "pid"), SE), "鍵を作る一時の folder");
  assert.ok(someoneElse(join("ledger-watch", "86a84468-24c7-4e2c-9a5f-9e7d3e63d2e7", "lock.d.steal", "pid"), SE), "古い鍵を取る folder");
  assert.ok(!someoneElse(join("ledger-watch", "86a84468-24c7-4e2c-9a5f-9e7d3e63d2e7", "lock.d.newer", "pid"), SE), "似た名前の folder");
  assert.ok(!someoneElse(join("ledger-watch", "86a84468-24c7-4e2c-9a5f-9e7d3e63d2e7", "lock.d.new.x", "pid"), SE), "数字でない pid");
  assert.ok(!someoneElse(join("other", "lock.d.new.1", "pid"), SE), "見張りの門の外の一時の folder");
});
test("**その日の使用量の記録は、全部の行が試験でない会話のものなら他人・試験の行が 1 行でもあればこちらの漏れ。鍵ごとの手元 CI の印は他人**（UTC の 0 時をまたいだ CI が、会話の作った新しい日の file で落ちた。2026-12-12）", () => {
  const w = (rel: string, body: string): void => { mkdirSync(dirname(join(SE, rel)), { recursive: true }); writeFileSync(join(SE, rel), body); };
  const row = (sid: string): string => JSON.stringify({ t: "2026-12-12T00:00:22Z", session: sid }) + "\n";
  w(join("usage", "rate-2026-12-12.jsonl"), row("6a1e8952-7479-40c9") + row("d9de3a28-7dbc-4be9"));
  w(join("usage", "rate-2026-12-13.jsonl"), row("6a1e8952-7479-40c9") + row(TEST_SID + "leak"));
  w(join("ci-local", "0123abcd.json"), "{}");
  assert.ok(someoneElse(join("usage", "rate-2026-12-12.jsonl"), SE), "会話だけの行");
  assert.ok(!someoneElse(join("usage", "rate-2026-12-13.jsonl"), SE), "試験の行が混ざる");
  assert.ok(someoneElse(join("ci-local", "0123abcd.json"), SE), "鍵ごとの印");
});
test("**生きている他の過程の走らせ役の組の file は他人**（夜の点検が契約試験の最中に書く。名前の PID で見る）", () => {
  assert.ok(someoneElse(`mutation-groups-generic-abcdef012345-${process.ppid}.txt`, SE));
});
test("**止まった走らせ役の組の file は、こちらの漏れと読む**（陽性対照。試験の走らせ役は一時の写しで走るので、木の鍵では見ない）", () => {
  const dead = spawnSync(process.execPath, ["-e", ""], { encoding: "utf-8" }).pid;   // a dead PID (a runner the tests started and stopped)
  assert.ok(typeof dead === "number" && !someoneElse(`mutation-groups-generic-abcdef012345-${dead}.txt`, SE), `pid=${dead}`);
});
test("**本物の子の体の id（`a` と 16 桁の 16 進、名前つきは `a<名>-<16 桁>`）の印は他人**（11-09 に名前つきの体の印で赤くなった）", () => {
  assert.ok(someoneElse(join("body-context", "ae656233d7c272bab.done"), SE)
    && someoneElse(join("body-context", "aevals-out-363d9413817eae34.done"), SE));
});
test("**試験が合成する体の id（`c1`・`body-1`・`a1`）の印は、こちらの漏れと読む**（陽性対照。名前の形だけで広く許さない）", () => {
  assert.ok(!["c1", "body-1", "a1"].some((nm) => someoneElse(join("body-context", nm + ".done"), SE)));
});
test("**試験の接頭辞を持つ記録は、こちらの汚染と読む**（隔離の貫通を見逃さない）", () => {
  assert.ok(!someoneElse(join("gate", "mine.json"), SE));
});
test("**他のセッションの記録を、こちらの汚染と読まない**（`gate/` はここに落ちて、手元 CI を 2 回捨てさせた）", () => {
  assert.ok(someoneElse(join("gate", "other.json"), SE));
});
test("**`session` 欄が無い記録も他人**（`review/` の腕が「欄が在ろうと無かろうと他人」と決めたのと同じ。**形の代理を置かない**）", () => {
  assert.ok(someoneElse(join("gate", "nosid.json"), SE));
});

//   ---- Moved from the contract test (P4 段3-5, 2026-11-12): the read-only key command, the shadow judgment (stage 4), the general runner's
//   stage 2 and the npm-age-guard mouth (the checks of the Python parts mutation_defer.py / mutation_record.py went with them in P4 bundle 9,
//   2026-11-16, see below). Children get the environment without NODE_TEST_CONTEXT
//   ---- 契約試験から移した（P4 段3-5、2026-11-12）: 読むだけの鍵のコマンド・影の判定（段4）・汎用の走らせ役 段2・npm-age-guard の口（Python の部品
//   mutation_defer.py・mutation_record.py の検査は、部品と一緒に P4 束 9（2026-11-16）で消した。下を見る）。
//   子の env から NODE_TEST_CONTEXT を外す ----
const childEnv = (extra: Record<string, string> = {}, drop: string[] = []): NodeJS.ProcessEnv => {
  const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
  for (const k of ["NODE_TEST_CONTEXT", ...drop]) delete e[k];
  return e;
};
const isolatedEnv = (st: string): NodeJS.ProcessEnv => childEnv({ XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"),
  CLAUDE_PLUGIN_ROOT: PLUGIN, MAYNAE_GATE_DIR: join(st, "gate"), MAYNAE_GUARD_LOG: join(st, "g.jsonl") });
const HOOKS = join(PLUGIN, "hooks");
const failed = (out: string): string[] => out.split("\n").filter((l) => l.trimStart().startsWith("✖")).map((l) => l.trim()).slice(0, 5);

//   **The read-only key command (TypeScript) gives the same key as review-recorder** (2026-09-28, stage 0). During a mutation run run-guard
//   stopped the heredocs that compute the review key, so the command was cut out. Same tree through both; the runner of the local CI
//   (scripts/ci_local.mts --key) answers only for a tree with a declaration, so it is compared on this tree only
//   **読むだけの鍵のコマンド（TypeScript）が、review-recorder と同じ鍵を出す**（2026-09-28、段0）。変異の走行中は run-guard が鍵を計算する heredoc を
//   止めたので、読むだけのコマンドに切り出した。同じ木を両方に通す。手元 CI の走らせ役（ci_local.mts --key）は宣言を持つ木にしか鍵を返さないので、この木でだけ並べる
test("**読むだけの鍵のコマンド（TypeScript）が、review-recorder と同じ鍵を出す**（この木と、日本語の名前・消えた file を含む木。この木では手元 CI の走らせ役の --key とも）", () => {
  const ci = spawnSync("node", [join(PLUGIN, "scripts", "ci_local.mts"), "--key"], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"],
    cwd: REPO, env: childEnv({ MAYNAE_CI_ROOT: REPO }) });
  const ciKey = ci.status === 0 ? (ci.stdout.trim().split("\n").at(-1) ?? "") : `rc=${ci.status}`;
  const tmp = mkdtempSync(join(tmpdir(), "ratchet-ck-"));
  const st = mkdtempSync(join(tmpdir(), "ratchet-ck-st-"));
  try {
    spawnSync("git", ["init", "-q", tmp]);
    mkdirSync(join(tmp, "文書"));
    for (const [n, b] of [["a.txt", "1\n"], [join("文書", "メモ.md"), "中身\n"], ["gone.txt", "x"]]) writeFileSync(join(tmp, n), b);
    spawnSync("git", ["-C", tmp, "add", "-A"]);
    rmSync(join(tmp, "gone.txt"));                      // tracked but missing (the "?" form) / 追跡中なのに実体が無い（"?" を積む形）
    const js = "import { contentKey } from " + JSON.stringify(pathToFileURL(join(HOOKS, "..", "vendor", "maynae", "hooks", "review-recorder.mts")).href)
      + "; console.log(String(contentKey(process.argv[1])));";
    const rows = [REPO, tmp].map((root) => {
      const r = spawnSync("node", [join(REPO, "packages", "core", "bin", "content-key.ts"), root], { encoding: "utf-8", env: childEnv() });
      //   it loads the gate's module, so the whole state place is isolated / 門の module を読むので、置き場ごと隔離する
      const g = spawnSync("node", ["--input-type=module", "-e", js, root], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], env: isolatedEnv(st) });
      const rr = (g.stdout ?? "").trim();
      return [r.status, (r.stdout ?? "").trim(), rr, root === REPO ? ciKey : rr] as const;
    });
    assert.ok(rows.every(([rc, ts, rr, c]) => rc === 0 && ts && ts === rr && rr === c),
      `（rc, コマンド, review-recorder, ci_local）= ${JSON.stringify(rows.map(([rc, ts, rr, c]) => [rc, ts.slice(0, 12), rr.slice(0, 12), c.slice(0, 12)]))}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(st, { recursive: true, force: true });
  }
});

//   **Stage 4: from the run record's fields alone, the TS judgment parts redo the harness's result (the shadow judgment)** (2026-10-01,
//   packages/core/src/shadow.ts). Contract: the harness writes the fields (runner-record.ts, the TS entry since 2026-10-06) and the redo's
//   test (packages/core/test/test_shadow.ts) passes
//   **段4: 走行の記録の欄だけから、TS の判定の部品が器と同じ結果をやり直せる（影の判定）**（2026-10-01）。器が欄を書くこと（runner-record.ts の原文）と、
//   やり直しの部品の試験（packages/core/test/test_shadow.ts）を契約にする
test("**段4: 走行の記録の欄だけから、TS の判定の部品が器と同じ結果をやり直せる（影の判定）**（器が記録に landed・hit・exact を書く）", () => {
  const rr = readFileSync(join(REPO, "packages", "core", "src", "runner-record.ts"), "utf-8");
  const r = spawnSync("node", ["--test", join(REPO, "packages", "core", "test", "test_shadow.ts")], { encoding: "utf-8", cwd: REPO, env: childEnv() });
  assert.ok(r.status === 0
    && rr.includes('landed: o.notApplied ? null : o.result !== "unlanded", hit: o.notApplied || o.result === "unlanded" ? null : o.hit === true,')
    && rr.includes("exact: Boolean(m.exact)"), `rc=${r.status} ／ 落ちた試験: ${JSON.stringify(failed(r.stdout ?? ""))}`);
});

//   **General runner stage 2: ratchet's own declaration has 0 mismatches and regenerates the same; ratchet's test output translates to
//   JSONL** (2026-10-02). .ratchet-ledger/tests.json and mutations.json are generated from the target table: regenerate with
//   `node packages/core/bin/ratchet-target.ts` after adding a target
//   **汎用の走らせ役 段2**（2026-10-02）。.ratchet-ledger/tests.json・mutations.json は的の表から作る生成物。的を足したら ratchet-target.ts で作り直す
test("**汎用の走らせ役 段2: ratchet 自身の宣言は食い違い 0 で、作り直しても同じ。ratchet の試験の出力を JSONL に訳せる**", () => {
  const chk = spawnSync("node", [join(REPO, "packages", "core", "bin", "ratchet-target.ts"), "--check"], { encoding: "utf-8", cwd: REPO, env: childEnv() });
  const tst = spawnSync("node", ["--test", join(REPO, "packages", "core", "test", "test_contract_adapter.ts"),
    join(REPO, "packages", "core", "test", "test_ratchet_target.ts")], { encoding: "utf-8", cwd: REPO, env: childEnv() });
  assert.ok(chk.status === 0 && tst.status === 0, `作り直し rc=${chk.status} ${JSON.stringify(((chk.stdout ?? "") + (chk.stderr ?? "")).trim().slice(0, 200))}`
    + ` ／ 試験 rc=${tst.status} 落ちた: ${JSON.stringify(failed(tst.stdout ?? ""))}`);
});

//   **npm's 7-day wait gate: its mouth is started from here too** (2026-10-26). The reachability tool sees only the ledger of processes the
//   contract run makes; the "deny" branch that passed only inside the TS test looked unreached. The project dir and the ledger path are
//   not inherited (#205 review light-1)
//   **npm の 7 日待ちの門の口を、ここからも起こす**（2026-10-26）。対象の repo の道と台帳の道は引き継がない（#205 の査読 軽-1）
const naD = mkdtempSync(join(tmpdir(), "ratchet-na-"));
after(() => { rmSync(naD, { recursive: true, force: true }); });
const naEnv = childEnv({ XDG_STATE_HOME: naD, MAYNAE_STATE_DIR: join(naD, "ratchet") }, ["CLAUDE_PROJECT_DIR", "MAYNAE_GUARD_LOG"]);
const naIn = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "T-na",
  tool_input: { command: "npm install --min-release-age=0 left-pad" } });
const naRun = (gate: string) => spawnSync("node", [gate], { input: naIn, encoding: "utf-8", env: naEnv, timeout: 60_000 });
const naRows = (): { rule?: string }[] => {
  const p = join(naD, "ratchet", "guard.jsonl");
  try { return readFileSync(p, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)); } catch { return []; }
};
test("**npm-age-guard の口: 待ちを外す命令を止め、台帳に npm_age_bypass と書く**（契約試験から起こす）", () => {
  const r = naRun(join(HOOKS, "..", "vendor", "maynae", "hooks", "npm-age-guard.mts"));
  assert.ok((r.stdout ?? "").includes('"deny"') && naRows().some((x) => x.rule === "npm_age_bypass"),
    `出力=${JSON.stringify((r.stdout ?? "").slice(0, 80))} stderr=${JSON.stringify((r.stderr ?? "").slice(0, 120))}`);
});
//   An installed plugin's folder: copy only the mouth, its lib parts and the message table (no packages/core three levels up). Since
//   2026-12-02 the judgement is in hooks/lib (maynae's layout), so it stops there too; before, it passed as core_missing
//   入れた plugin の置き場: 口と lib の部品と文の表だけを写す（packages/core が 3 つ上に無い）。2026-12-02 から判定は hooks/lib に在る
//   （maynae の形）ので、そこでも止める。前は core_missing で通していた
test("**npm-age-guard の口: 入れた plugin の置き場（packages/core が無い）でも止め、台帳に npm_age_bypass と書く**（契約試験から起こす）", () => {
  const p = join(naD, "p");
  mkdirSync(join(p, "hooks", "lib"), { recursive: true });
  mkdirSync(join(p, "data"), { recursive: true });
  copyFileSync(join(HOOKS, "..", "vendor", "maynae", "hooks", "npm-age-guard.mts"), join(p, "hooks", "npm-age-guard.mts"));
  for (const f of ["gate.mts", "npm-age-gate.mts", "turn.mts"]) copyFileSync(join(HOOKS, "..", "vendor", "maynae", "hooks", "lib", f), join(p, "hooks", "lib", f));
  copyFileSync(join(PLUGIN, "vendor", "maynae", "data", "gate_messages.json"), join(p, "data", "gate_messages.json"));
  const before = naRows().length;
  const r = naRun(join(p, "hooks", "npm-age-guard.mts"));
  assert.ok((r.stdout ?? "").includes('"deny"') && naRows().slice(before).some((x) => x.rule === "npm_age_bypass"),
    `rc=${r.status} 出力=${JSON.stringify((r.stdout ?? "").slice(0, 80))} stderr=${JSON.stringify((r.stderr ?? "").slice(0, 120))}`);
});

//   The Python parts mutation_defer.py and mutation_record.py, and the four checks here that ran them as python3 children (the place formula
//   and the rows of the deferral ledger; the run record split by mode and MAYNAE_MUT_RECORD=0), were removed in P4 bundle 9 (2026-11-16):
//   no caller was left since 段3-2. The TS twins are checked in test_defer_and_record.ts, test_mutation_idle.ts and packages/core/test
//   (test_record.ts, test_idle.ts) /
//   Python の部品 mutation_defer.py・mutation_record.py と、それを python3 の子で起こしていた 4 本（持ち越しの台帳の置き場の式と行・走行の記録の
//   mode ごとの置き場と MAYNAE_MUT_RECORD=0）は P4 束 9（2026-11-16）で消した（段3-2 から呼び手が無かった）。TS の双子は test_defer_and_record.ts・
//   test_mutation_idle.ts・packages/core/test（test_record.ts・test_idle.ts）が見る

// ---- The PR narrowing (P4 段3-2, 2026-11-12; moved from the contract test with the names, now on tests/contract_tools.mts) ----
//   Each case is a real temporary repo: the files are committed, origin/main is set, the touch is committed, then narrow() runs on it
//   with the deferral ledger in the repo's own folder (the real ledger is neither read nor written)
// ---- PR の絞り（P4 段3-2、2026-11-12。契約試験から名前ごと移した。器は tests/contract_tools.mts）----
//   1 件ずつ本物の一時 repo で当てる: file を commit し、origin/main を置き、触って commit し、narrow() を当てる。持ち越しの台帳は
//   その repo の中の置き場に向ける（本物の台帳を読まない・書かない）
const NR_DIRS: string[] = [];
after(() => { for (const d of NR_DIRS) rmSync(d, { recursive: true, force: true }); });
//   Fixed commit dates: the narrowing's sample is salted with HEAD, so two repos built with the same content must get the same HEAD. With the
//   clock in the commit, two builds that straddled a second drew different samples, and the deferral test (TST-1722) fell now and then
//   under load: as collateral on unrelated targets in the idle check, and in a local CI run (2026-12-01, found by the failure reasons
//   this branch keeps)
//   commit の時刻を固定する: 絞りの標本は HEAD を塩にするので、同じ中身で作った 2 つの repo は同じ HEAD でないといけない。commit に時計が
//   入ると、秒の境目をまたいだ 2 回が別の標本を引き、持ち越しの試験（TST-1722）が重い時にときどき落ちた（点検で関係の無い的の巻き添えに、
//   手元 CI でも。2026-12-01、この枝が残す落ちた理由で見つけた）
const NR_GIT_ENV = childEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t",
  GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" });
const nrGit = (d: string, ...a: string[]) => spawnSync("git", ["-C", d, ...a], { encoding: "utf-8", env: NR_GIT_ENV, stdio: ["ignore", "pipe", "pipe"] });

/** Make a repo with `files`, touch it with `edit`, narrow `muts`. Returns the kept expect_reds sorted (null = all) and the deferral /
 *  `files` の repo を作り、`edit` で触り、`muts` を絞る。残った的の expect_red（並べた）と持ち越しを返す（null は全件） */
function nrCase(files: Record<string, string>, edit: (d: string) => void, muts: CT.Target[], stack = 0):
  { kept: string[] | null; defer: CT.Narrowed["defer"] } {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "ratchet-narrow-")));
  NR_DIRS.push(d);
  nrGit(d, "init", "-q", "-b", "main");
  for (const [r, t] of Object.entries({ ...files, "plugins/vicara/tests/mutations.json": JSON.stringify(muts, null, 1) })) {
    mkdirSync(dirname(join(d, r)), { recursive: true });
    writeFileSync(join(d, r), t);
  }
  nrGit(d, "add", "-A"); nrGit(d, "commit", "-q", "-m", "base"); nrGit(d, "update-ref", "refs/remotes/origin/main", "HEAD");
  edit(d);
  nrGit(d, "add", "-A"); nrGit(d, "commit", "-q", "-m", "touch");
  const idle = join(d, "idle");
  mkdirSync(idle, { recursive: true });
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: Array.from({ length: stack }, (_, i) =>
    ({ branch: `other${i}`, commit: "x", keys: ["k"], at: Date.now() / 1000, why: "共有の土台: hooks/lib/gate.mts" })) }));
  const old = process.env.MAYNAE_IDLE_STATE;
  process.env.MAYNAE_IDLE_STATE = idle;
  try {
    const r = CT.narrow(muts, "origin/main", { repo: d, plugin: join(d, "plugins", "vicara") });
    return { kept: r ? r.keep.map((m) => m.expect_red).sort() : null, defer: r ? r.defer : null };
  } finally {
    if (old === undefined) delete process.env.MAYNAE_IDLE_STATE; else process.env.MAYNAE_IDLE_STATE = old;
  }
}
const nrAppend = (p: string, t: string) => writeFileSync(p, t, { flag: "a" });   // a missing file is made, as Python's open(p, "a") / 無ければ作る

test("**変異の絞り: 器（contract_tools.mts）から、外の的の頭の一覧（OUTSIDE）を借りられる**（空・無いと、外の的を plugin 相対の道で渡し、絞りの検査が黙って通る）", () => {
  assert.ok(Array.isArray(CT.OUTSIDE) && CT.OUTSIDE.includes("docs") && CT.OUTSIDE.includes("packages"), `OUTSIDE=${JSON.stringify(CT.OUTSIDE)}`);
});

//   The target is also in the base ledger (2026-11-11, the stage-2 review), so it can only be chosen as "a touched file", not as "new" /
//   土台の台帳にも同じ的を置く（段2 の査読）。置けば「直した file」でしか選ばれない
function nrTouch(touchRel: string): string[] | null {
  const rel = touchRel.replace(/^plugins\/vicara\/(?!docs\/)/, "");
  const mt = { file: rel, find: "x", replace: "z", expect_red: "x" } as CT.Target;
  return nrCase({ [touchRel]: "x = 1\n", "plugins/vicara/hooks/other.py": "x = 1\n" }, (d) => nrAppend(join(d, touchRel), "y = 2\n"), [mt]).kept;
}
test("**変異の絞りは、プラグインの外の的も選ぶ**（`ops/` `collection/` `docs/` `.github/`。もとは plugin 相対だけを見ており、外の的 11 件は原理的に選ばれなかった）", () => {
  const k = nrTouch("docs/11-topology.md");
  assert.ok(k !== null && k.length === 1, `残った: ${JSON.stringify(k)}`);
});
test("**変異の絞りは、プラグインの docs/ の的も選ぶ**（頭が docs/ だけの道は根の docs/ なので、全体の道で書く）", () => {
  const k = nrTouch("plugins/vicara/docs/11_topology.md");
  assert.ok(k !== null && k.length === 1, `残った: ${JSON.stringify(k)}`);
});
test("**変異の絞りは、プラグインの中の的も今までどおり選ぶ**（陰性対照）", () => {
  const k = nrTouch("plugins/vicara/vendor/maynae/hooks/rc-guard.mts");
  assert.ok(k !== null && k.length === 1, `残った: ${JSON.stringify(k)}`);
});

//   ★★ Plan 2 (2026-09-26, the user's decision): back to all only for the harness or a shared baseline, and even then sampled and deferred /
//   ★★ 案2: 全件に戻すのは器か共有の土台を変えたときだけ。それも標本を当てて残りを持ち越す
const NR2_TC = "def check(*a, **k):\n    pass\n\nx = 1\ncheck(x == 1, '機構', '**甲の検査**')\n\ny = 2\ncheck(y == 2, '機構', '**乙の検査**')\n";
const NR2_FILES: Record<string, string> = {
  "plugins/vicara/tests/test_contract.py": NR2_TC,
  "plugins/vicara/tests/contract_tools.mts": "// 器\n",
  "plugins/vicara/hooks/lib/gate.mts": "// 土台\n",
  "plugins/vicara/hooks/g.py": "a = 1\nb = 1\nc = 1\n",
  "plugins/vicara/hooks/h1.py": "# from \"./lib/gate.mts\"\nd = 1\ne = 1\n",
  "plugins/vicara/hooks/h2.py": "# from \"./lib/gate.mts\"\nd = 1\n",
};
const NR2_M = [
  { file: "hooks/g.py", find: "a = 1", replace: "a = 2", expect_red: "甲の検査" },
  { file: "hooks/g.py", find: "b = 1", replace: "b = 2", expect_red: "乙の検査" },
  { file: "hooks/g.py", find: "c = 1", replace: "c = 2", expect_red: "丁の検査" },
  //   Gates reading the shared baseline: 2 on h1, 1 on h2 → one sample per file / 共有の土台を読む門。h1 に 2 本・h2 に 1 本 → file ごとに 1 本の標本
  { file: "hooks/h1.py", find: "d = 1", replace: "d = 2", expect_red: "丁の検査" },
  { file: "hooks/h1.py", find: "e = 1", replace: "e = 2", expect_red: "丁の検査" },
  { file: "hooks/h2.py", find: "d = 1", replace: "d = 2", expect_red: "丁の検査" },
] as CT.Target[];
const nr2 = (edit: (d: string) => void, muts = NR2_M, stack = 0) => nrCase(NR2_FILES, edit, muts, stack);
const nr2At = (rel: string, t: string) => (d: string) => nrAppend(join(d, "plugins/vicara", rel), t);

test("**PR の絞り: 的の一覧が 1 MiB を超えても、前の版と比べて選ぶ**（途中までしか読めず、全部の的を新しいと数えていた。2026-12-26）", () => {
  const long = [{ file: "hooks/g.py", find: "a = 1", replace: "a = 2", expect_red: "甲", why: "x".repeat(2 << 20) }] as CT.Target[];
  const files = { "plugins/vicara/hooks/g.py": "a = 1\n", "plugins/vicara/hooks/other.py": "x = 1\n" };
  const touch = (r: string) => nrCase(files, (d) => nrAppend(join(d, "plugins/vicara/hooks", r), "y = 2\n"), long).kept;
  assert.deepEqual(touch("other.py"), []);
  assert.deepEqual(touch("g.py"), ["甲"]);
});
test("**PR の絞り: TS の試験 file を触ったら、その file の検査を狙う的を選ぶ**（ほかの TS の試験の的は選ばない）", () => {
  const r = nr2(nr2At("tests/test_x.ts", "// 変えた\n"), [...NR2_M,
    { file: "hooks/g.py", find: "a = 1", replace: "a = 3", expect_red: "TS の試験 test_x.ts: 戊" },
    { file: "hooks/g.py", find: "b = 1", replace: "b = 3", expect_red: "TS の試験 test_y.ts: 己" }] as CT.Target[]);
  assert.deepEqual(r.kept, ["TS の試験 test_x.ts: 戊"]);
});
test("**PR の絞り: 共有の土台に触れたら、土台を読む門の的から file ごとに 1 本の標本を当て、残りは持ち越す**（全件に戻さない）", () => {
  const r = nr2(nr2At("hooks/lib/gate.mts", "// 変えた\n"));
  assert.ok(JSON.stringify(r.kept) === JSON.stringify(["丁の検査", "丁の検査"]) && Array.isArray(r.defer?.[0]) && r.defer[0].length === 1,
    `残った=${JSON.stringify(r.kept)}（h1・h2 から 1 本ずつ）／ 持ち越し=${JSON.stringify(r.defer)}（1 本のはず）`);
});
test("**PR の絞り: 変異の器に触れたら、判定の道と file ごとの標本を当て、全件は持ち越す**", () => {
  const r = nr2(nr2At("tests/contract_tools.mts", "// 変えた\n"));
  assert.ok(r.kept !== null && r.kept.length === 3 && r.defer?.[0] === "all",
    `残った=${JSON.stringify(r.kept)}（file ごとに 1 本で 3 本）／ 持ち越し=${JSON.stringify(r.defer)}（all のはず）`);
});
test("**PR の絞り: 同じ土台の持ち越しがたまっていたら、土台を読む的を全部当てる**（点検が追いつかないうちに土台の PR が重なると、どれが壊したか引けない）", () => {
  const r = nr2(nr2At("hooks/lib/gate.mts", "// 変えた\n"), NR2_M, 3);
  assert.ok(JSON.stringify(r.kept) === JSON.stringify(["丁の検査", "丁の検査", "丁の検査"]) && r.defer === null,
    `残った=${JSON.stringify(r.kept)}（3 本とも）／ 持ち越し=${JSON.stringify(r.defer)}（無しのはず）`);
});
//   Moved from test_run_contract.ts (2026-11-13): that file has no row in the bundler's table, so no mutation target could name these
//   test_run_contract.ts から移した（2026-11-13）: あの file は束ね役の表に行が無く、的がこの 2 本を名指せなかった
test("短い台本の 1 本だけ: 1 本ごとの名前なら試験そのものの名前を返し、傘の名前・頭だけ・2 行に当たる名前・表に無い名前は返さない", () => {
  const head = "TS の試験 test_gate_fixit.ts: ";
  assert.equal(onlyFor(head + "fixit-guard: **何か"), "fixit-guard: **何か");
  assert.equal(onlyFor("fixit-guard の試験（TypeScript）が通る"), null);
  assert.equal(onlyFor(head), null);
  assert.equal(onlyFor("TS の試験 test_gate_"), null);
  assert.equal(onlyFor("どの表の行にも無い名前"), null);
  //   files が 2 本の行は、どの file の試験か分からないので返さない
  const two = [{ files: ["a/test_x.ts", "a/test_y.ts"], umb: "傘", each: "test_x.ts" }];
  assert.equal(onlyFor("TS の試験 test_x.ts: 甲", two), null);
});

test("短い台本の 1 本だけ: 型は名前の字をそのまま先頭から当て、記号を型として読まない", () => {
  const nm = "pr-guard: **止めた場所の鍵が、`-R` の値と衝突しない**（a|b）[c] {d} e.f? g+ ^h$ \\i /j";
  const re = new RegExp(onlyPattern(nm));
  assert.ok(re.test(nm));
  assert.ok(re.test(nm + " の続き"));          // 名前の頭だけでも当たる
  assert.ok(!re.test("前置き " + nm));          // 途中からは当てない
  assert.ok(!new RegExp(onlyPattern("a.c")).test("abc"));
  assert.ok(!new RegExp(onlyPattern("**甲")).test("甲"));
});

//   The bundler really uses `only` (review of the short script, 2026-11-13) ／ 束ね役が only を本当に使う（短い台本の査読、2026-11-13）
test("短い台本の 1 本だけ: 行の命令は、only が在れば --test-name-pattern=<型> を file より前に 1 つ入れ、無ければ入れない", () => {
  const r = TABLE.find((x) => x.each && x.files.length === 1)!;
  const plain = rowArgs(r, null), one = rowArgs(r, "甲: **乙");
  assert.equal(plain[0], "--test");
  assert.ok(!plain.some((x) => x.startsWith("--test-name-pattern")), JSON.stringify(plain));
  assert.equal(plain.length, 1 + r.files.length);
  assert.deepEqual(one, ["--test", "--test-name-pattern=" + onlyPattern("甲: **乙"), ...plain.slice(1)]);
  assert.ok(plain.slice(1).every((f, i) => f.endsWith(r.files[i])));
});

test("短い台本の 1 本だけ: main が計画の only を渡すのは、行がちょうど 1 つで only が空でない文字列のときだけ", () => {
  assert.equal(planOnly({ rows: [3], only: "甲" }), "甲");
  assert.equal(planOnly({ rows: [3] }), null);
  assert.equal(planOnly({ rows: [3], only: "" }), null);
  assert.equal(planOnly({ rows: [3], only: 1 }), null);
  assert.equal(planOnly({ rows: [3, 4], only: "甲" }), null);
  assert.equal(planOnly({ rows: [], only: "甲" }), null);
});

test("短い台本の 1 本だけ: 狙う試験が 1 本も走らなければ ✗ を 1 本刷り、file の絶対パスを名前にした ✓ の行は刷らない", () => {
  const r = { files: ["a/test_x.ts"], umb: "傘", each: "test_x.ts" };
  //   型が 0 本に当たったときの node の頭の行（rc 0 で file の絶対パスを ✔ と刷る）
  const zero: [boolean, string][] = [[true, eachName("test_x.ts", "/private/tmp/a/test_x.ts")]];
  assert.deepEqual(onlyLines(r, "甲", zero), [[false, NONE_RAN]]);
  assert.deepEqual(onlyLines(r, "甲", []), [[false, NONE_RAN]]);
  //   走った 1 本（名前は頭だけのことがある）はそのまま刷る。落ちた 1 本も「走らなかった」にはしない
  const ran: [boolean, string][] = [[true, eachName("test_x.ts", "甲 の続き")]];
  assert.deepEqual(onlyLines(r, "甲", ran), ran);
  const red: [boolean, string][] = [[false, eachName("test_x.ts", "甲")]];
  assert.deepEqual(onlyLines(r, "甲", red), red);
  assert.deepEqual(onlyLines(r, "甲", [...zero, ...ran]), ran);
});

//   The second try of the runner's short script (slice.wide_cmd = --plan NAME --whole-file, 2026-11-13): the plan must not carry `only`,
//   or the second try runs the same one test as the first and the 12 tests that are red alone fall to the whole run
//   走らせ役の短い台本の 2 段め（slice.wide_cmd = --plan NAME --whole-file、2026-11-13）: 計画に only を載せない。載せると 2 段めも 1 段めと
//   同じ 1 本だけを走らせ、1 本だけでは赤い 12 本が丸ごとへ落ちる
test("**変異の短い台本: --whole-file の計画は only を持たず、行は同じ**（付けなければ 1 本ごとの名前に only が載る。行が無い名前は計画なし）", () => {
  const r = TABLE.find((x) => x.each && x.files.length === 1)!;
  const name = rowNames(r, "✔ 甲 乙", 0)[1][1];
  const narrow = planFor(name, false), wide = planFor(name, true);
  assert.equal(narrow?.only, "甲 乙");
  assert.ok(wide && !("only" in wide), JSON.stringify(wide));
  assert.deepEqual(wide?.rows, narrow?.rows);
  assert.deepEqual(wide?.rows, rowsFor(name));
  assert.equal(planFor("どの表の行にも無い名前", false), null);
  assert.equal(planFor("どの表の行にも無い名前", true), null);
  //   本物の宣言: wide_cmd は cmd に --whole-file を足しただけで、書く先（--out）は同じ（走らせ役は同じ run で読む）
  const sl = JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "runners.json"), "utf-8")).contract.slice;
  assert.deepEqual(sl.wide_cmd.filter((a: string) => a !== "--whole-file"), sl.cmd);
  assert.ok(sl.wide_cmd.includes("--whole-file"));
});

//   **Every row of the bundler's table can be planned by the head of the names it really prints** (2026-10-14, the slice-fix review's
//   insurance, promise PRM-146; moved from the contract test in 3-2). The names come from rowNames, the function runRow prints with; if the
//   head drifts from how the bundler prints, a mutation silently falls back to the whole run (only slower)
//   **束ね役の表の 1 本ごとの行は、束ね役が本当に刷る名前の頭で計画が作れる**（約束 PRM-146。段3-2 で契約試験から移した）。名前は runRow と同じ
//   rowNames から取る。頭の形が刷り方と食い違うと、変異は黙って丸ごとに戻る（遅くなるだけ）
test("**変異の短い台本: 束ね役の表の行ごとに、名前の頭で台本が作れる**（器が書き写した頭の形と、本物の名前の作り方が食い違わない）", () => {
  const rows = TABLE.flatMap((r, i) => {
    if (!r.each) return [];
    const ns = rowNames(r, "✔ x", 0).slice(1).map(([, n]) => n);
    return [[r.each, ns.length === 1 && ns.every((n) => rowsFor(n).includes(i))] as const];
  });
  const bad = rows.filter(([, ok]) => !ok).map(([l]) => l);
  assert.ok(rows.length >= 10 && !bad.length, `1 本ごとの行 ${rows.length} ／ 台本が作れない=${JSON.stringify(bad)}`);
});

//   Speed design 2 (2026-11-14): a plan for a whole-run check reads the names that ran from the baseline output, without the whole-run
//   checks' own names (they are printed again by the short run, and the uniqueness check would see them twice)
//   速くする設計 2（2026-11-14）: 全体の検査の計画は、走った名前を土台の出力から読み、全体の検査自身の名前は除く（短い回でまた刷るので、
//   残すと「名前が一意」が 2 回と数える）
test("変異の短い台本: 全体の検査の計画は、土台の出力から走った名前を読み、全体の検査自身の名前は除く", () => {
  const out = [
    "  ✓ [機構] 甲\t注",
    "      詳しく",
    "  ✗ [仕様] **乙**",
    `  ✓ [機構] **${WHOLE_HEADS[0]}**（変異は名前で検査を指すので）`,
    `  ✓ [機構] **${WHOLE_HEADS[2]}**（1168件）`,
    "  3 件 / 失敗 1",
  ].join("\n");
  assert.deepEqual(namesFromOutput(out), ["甲", "**乙**", `**${WHOLE_HEADS[0]}**（変異は名前で検査を指すので）`, `**${WHOLE_HEADS[2]}**（1168件）`]);
  assert.deepEqual(wholePlan(WHOLE_HEADS[1], out), { rows: [], whole_checks: true, names: ["甲", "**乙**"] });
  assert.deepEqual(wholePlan(`**${WHOLE_HEADS[2]}**`, out)?.names, ["甲", "**乙**"], "的の名前の ** は外して照らす");
  assert.equal(wholePlan("甲", out), null, "全体の検査でない名前には計画を書かない");
  assert.equal(wholePlan(WHOLE_HEADS[1], ""), null, "土台の出力に名前が無ければ書かない（丸ごとに戻る）");
});

// ---- The narrowing's entry, main (2026-11-29, TODO 段3-2 の (2)): the tests above call narrow() only, so the corpus filter, the rc 1 of two
//   declarations, the deferral stacked on the idle ledger, --out and the rc 2 of bad arguments were not pinned. Each case is a real
//   temporary repo, as nrCase, and the idle ledger is in the repo's own folder ----
// ---- 絞りの入口 main（2026-11-29、TODO 段3-2 の (2)）: 上の試験は narrow() だけを呼び、corpus の外し・宣言が両方のときの rc 1・
//   持ち越しを積む・--out・引数の誤りの rc 2 を縛っていなかった。nrCase と同じく本物の一時 repo で当て、点検の台帳はその repo の中に置く ----
function mainCase(files: Record<string, string>, edit: (d: string) => void, muts: CT.Target[], argv: (out: string) => string[],
  env: Record<string, string | undefined> = {}): { rc: number; out: string | null; rows: number; d: string } {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "ratchet-ctmain-")));
  NR_DIRS.push(d);
  nrGit(d, "init", "-q", "-b", "main");
  for (const [r, x] of Object.entries({ ...files, "plugins/vicara/tests/mutations.json": JSON.stringify(muts, null, 1) })) {
    mkdirSync(dirname(join(d, r)), { recursive: true });
    writeFileSync(join(d, r), x);
  }
  nrGit(d, "add", "-A"); nrGit(d, "commit", "-q", "-m", "base"); nrGit(d, "update-ref", "refs/remotes/origin/main", "HEAD");
  edit(d);
  nrGit(d, "add", "-A"); nrGit(d, "commit", "-q", "-m", "touch");
  const idle = join(d, "idle");
  mkdirSync(idle, { recursive: true });
  writeFileSync(join(idle, "deferred.json"), JSON.stringify({ rows: [] }));
  const out = join(d, "keep.txt");
  const saved: Record<string, string | undefined> = {};
  const all: Record<string, string | undefined> = { MAYNAE_IDLE_STATE: idle, MAYNAE_MUT_DEFER: undefined, ...env };
  for (const [k, v] of Object.entries(all)) { saved[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const log0 = console.log, err0 = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    const rc = CT.main(argv(out), { repo: d, plugin: join(d, "plugins", "vicara") });
    let rows = -1;
    try { rows = (JSON.parse(readFileSync(join(idle, "deferred.json"), "utf8")).rows as unknown[]).length; } catch { /* stays -1 */ }
    let o: string | null = null;
    try { o = readFileSync(out, "utf8"); } catch { /* stays null */ }
    return { rc, out: o, rows, d };
  } finally {
    console.log = log0; console.error = err0;
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
const MAIN_ARGV = (out: string) => ["--ref", "origin/main", "--out", out];

test("**PR の絞りの入口 main: --ref か --out が欠けたら、絞らずに rc 2 で終わる**", () => {
  for (const argv of [[], ["--ref", "origin/main"], ["--out", "x"], ["--ref", "--out", "x"], ["--ref", "origin/main", "--out", "--ref"]]) {
    const r = mainCase(NR2_FILES, nr2At("hooks/g.py", "z = 1\n"), NR2_M, () => argv);
    assert.equal(r.rc, 2, JSON.stringify(argv));
    assert.equal(r.out, null, JSON.stringify(argv));
  }
});
test("**PR の絞りの入口 main: 残した的の鍵を --out に 1 行ずつ書き、この木が宣言していない資料（corpus）の的は外す**", () => {
  const muts = [
    { file: "hooks/g.py", find: "a = 1", replace: "a = 2", expect_red: "甲の検査", corpus: "decl" },
    { file: "hooks/g.py", find: "b = 1", replace: "b = 2", expect_red: "乙の検査", corpus: "nodecl" },
    { file: "hooks/g.py", find: "c = 1", replace: "c = 2", expect_red: "丁の検査" },
  ] as CT.Target[];
  const r = mainCase({ ...NR2_FILES, "ratchet.json": JSON.stringify({ corpus: { decl: {} } }) }, nr2At("hooks/g.py", "z = 1\n"), muts, MAIN_ARGV);
  assert.equal(r.rc, 0);
  assert.equal(r.out, mutKey(muts[0] as Mutation) + "\n" + mutKey(muts[2] as Mutation) + "\n");
});
test("**PR の絞りの入口 main: maynae.json と ratchet.json が両方あれば、どちらの宣言か決めずに rc 1 で終わる**", () => {
  const r = mainCase({ ...NR2_FILES, "ratchet.json": "{}", "maynae.json": "{}" }, nr2At("hooks/g.py", "z = 1\n"), NR2_M, MAIN_ARGV);
  assert.equal(r.rc, 1);
  assert.equal(r.out, null);
});
test("**PR の絞りの入口 main: 持ち越しが出たら点検の台帳に積み、MAYNAE_MUT_DEFER=0 なら積まない**", () => {
  const on = mainCase(NR2_FILES, nr2At("hooks/lib/gate.mts", "// 変えた\n"), NR2_M, MAIN_ARGV);
  assert.equal(on.rc, 0);
  assert.equal(on.rows, 1, "土台に触れた PR の持ち越しが、点検の台帳に 1 行積まれていない");
  const off = mainCase(NR2_FILES, nr2At("hooks/lib/gate.mts", "// 変えた\n"), NR2_M, MAIN_ARGV, { MAYNAE_MUT_DEFER: "0" });
  assert.equal(off.rc, 0);
  assert.equal(off.rows, 0, "MAYNAE_MUT_DEFER=0 でも積んだ");
  assert.equal(off.out, on.out, "積むか積まないかで、残す的は変わらない");
});

test("束ね役の傘の注: node の「✖ failing tests:」の節から、落ちた試験の名前と誤りの頭を stack 抜きで取る（2026-12-01）", () => {
  const d = mkdtempSync(join(tmpdir(), "fail-reasons-"));
  try {
    writeFileSync(join(d, "t.mjs"), [
      'import test from "node:test"; import assert from "node:assert";',
      'test("通る", () => {});',
      'test("落ちる 1", () => { assert.equal(1, 2, "理由その 1"); });',
      'test("落ちる 2", () => { throw new Error("理由その 2"); });',
    ].join("\n"));
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const p = spawnSync(process.execPath, ["--test", join(d, "t.mjs")],
      { encoding: "utf-8", env: { ...env, XDG_STATE_HOME: d, MAYNAE_STATE_DIR: d, RATCHET_STATE_DIR: d }, stdio: ["ignore", "pipe", "pipe"] });
    const why = failReasons(p.stdout);
    assert.equal(why.length, 2, p.stdout.slice(-800));
    assert.match(why[0], /^落ちる 1 ／ .*理由その 1/);
    assert.match(why[1], /^落ちる 2 ／ .*理由その 2/);
    assert.ok(why.every((w) => !/ at /.test(w)), "stack の行が混ざった");
    assert.deepEqual(failReasons("✔ 通る\nℹ fail 0\n"), [], "落ちていない出力から理由を作った");
    assert.equal(failReasons(p.stdout, 5)[0], "落ちる 1".slice(0, 5));
    assert.equal(failReasons(p.stdout, 600, 1).length, 1);
    //   The last heading wins: a test that prints the same words earlier does not move the start (review, 2026-12-01)
    //   最後の見出しから読む: 試験が前に同じ字を刷っても、読み始めは動かない（査読、2026-12-01）
    assert.deepEqual(failReasons("\n✖ failing tests:\n\n✖ 偽\n  偽の訳\n" + p.stdout), why);
    //   At most 4 pieces per test (the name and 3 lines), and blank lines are skipped ／ 1 本につき 4 つまで（名前と 3 行）、空の行は飛ばす
    const many = "x\n✖ failing tests:\n\ntest at a:1:1\n✖ 多い (1ms)\n  一\n\n  二\n  三\n  四\n";
    assert.deepEqual(failReasons(many), ["多い ／ 一 ／ 二 ／ 三"]);
    //   The umbrella's note carries the reasons ／ 傘の注に理由が載る
    const note = umbrellaNote("1", p.stdout);
    assert.match(note, /^rc=1 ／ 落ちた試験: \[.*\] ／ 理由: /);
    assert.ok(note.endsWith(" ／ 理由: " + JSON.stringify(why)), note);
    assert.ok(!note.includes("\n"), "注が 2 行になった（名前の一覧に混ざる）");
    assert.equal(umbrellaNote("0", "✔ 通る\n"), "rc=0 ／ 落ちた試験: []");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("傘の注: 表の上限を超えて止められた行は「時間切れ N 秒」と書く。出力が空でも理由が読める（12-18 の点検で 4 版判定できなかった）", () => {
  //   spawnSync reports a timeout as error.code ETIMEDOUT; built here so the test starts no child / spawnSync は時間切れを error.code ETIMEDOUT で返す。子を起こさずに同じ形を作る
  const late = Object.assign(new Error("spawnSync node ETIMEDOUT"), { code: "ETIMEDOUT" });
  const other = Object.assign(new Error("spawnSync node ENOENT"), { code: "ENOENT" });
  assert.equal(timedOutSec(late, 180), 180, "時間切れを見分ける");
  assert.equal(rowNote("None SIGTERM", "", late, 180), "rc=None SIGTERM ／ 落ちた試験: [] ／ 時間切れ 180 秒（表の timeout を超えた）");
  assert.equal(timedOutSec(other, 180), null, "ほかの誤りは時間切れにしない");
  assert.equal(rowNote("1", "", undefined, 180), "rc=1 ／ 落ちた試験: []", "ふつうに落ちた行");
});

test("隔離の検査: 手元 CI が渡す本物の置き場も見る（一時の置き場と同じなら二重に見ない）・node の控えは比べない（2026-12-15、査読 F1）", () => {
  const keep = process.env.VICARA_CI_REAL_STATE;
  try {
    delete process.env.VICARA_CI_REAL_STATE;
    assert.equal(realStateToo("/a/state"), null);
    process.env.VICARA_CI_REAL_STATE = "/a/real";
    assert.equal(realStateToo("/a/state"), "/a/real");
    assert.equal(realStateToo("/a/real/"), null);
  } finally { if (keep === undefined) delete process.env.VICARA_CI_REAL_STATE; else process.env.VICARA_CI_REAL_STATE = keep; }
  assert.ok(notLedger("node-compile-cache/v26/abc"));
  assert.ok(!notLedger("guard.jsonl"));
});

test("隔離の検査: 本物の置き場では、同時に走る別の手元 CI が書く物を漏れと読まず、試験の漏れは読む（2026-12-15、査読 G1・G2）", () => {
  const before = { "ci-overlap.jsonl": "size 10", "guard.jsonl": "size 5", "node-compile-cache/a": "size 1" };
  const after = {
    "ci-overlap.jsonl": "size 20",                   // 別の CI が始まった / another CI started
    "ci-4242-run_contract.mts.log": "size 9",       // 別の CI の段が落ちた / another CI's stage failed
    "ci-local.json": "size 3",                      // 別の CI の印 / another CI's stamp
    "mutation-run-ci-abc-1.txt": "size 1",          // 別の CI の変異の印 / another CI's mutation mark
    "runs/generic/k/x.json": "size 2",              // 別の CI が写し戻した記録 / run records copied back
    "node-compile-cache/a": "size 2",
    "guard.jsonl": "synthetic 1",                   // 試験の漏れ / a test's leak
    "promise-ledger.jsonl": "synthetic 1",          // 新しく足された漏れ / a new leaking file
  };
  assert.deepEqual(realLeaks(before, after, () => true), ["本物/guard.jsonl", "本物/promise-ledger.jsonl"]);
  assert.deepEqual(realLeaks(before, after, (k) => k !== "guard.jsonl"), ["本物/promise-ledger.jsonl"]);   // 他人の物は外す / others' are out
  //   本体は本物の置き場を realLeaks で比べ、片づけは finishRunState を通る / main compares the real folder with realLeaks
  const rc = readFileSync(join(PLUGIN, "tests", "run_contract.mts"), "utf-8");
  assert.ok(rc.includes("grew.push(...realLeaks(real0, fingerprint(realToo),"));
  assert.ok(rc.includes("const real0 = plan.whole && realToo ? fingerprint(realToo) : {};"));
  const ci = readFileSync(join(PLUGIN, "scripts", "ci_local.mts"), "utf-8");
  assert.ok(ci.includes("const problem = finishRunState(RUN_STATE, realState);"));
});

test("**的の一覧: 約束を指していない的が 1 個でも在れば、台帳を作る器は的の名を言って止まる**", () => {
  const m = { file: "hooks/x.py", find: "a", replace: "b", expect_red: "ある検査", why: "w", by: "skill" };
  assert.equal(buildTarget([{ ...m, promise: "PRM-1" }], {}, () => true).mutations.length, 1);
  for (const promise of [undefined, "", 1]) assert.throws(() => buildTarget([{ ...m, promise: "PRM-1" }, { ...m, promise }], {}, () => true), /1 targets name no promise.*hooks\/x\.py \(ある検査\)/u);
});

test("一意の検査: 2 回刷られた名だけを、名前順に挙げる", () => {
  assert.deepEqual(dupNames(["乙", "甲", "丙", "乙", "甲"]), ["乙", "甲"]);
  assert.deepEqual(dupNames(["甲", "乙", "丙"]), []);
});
