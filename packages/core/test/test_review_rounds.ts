// The review loop's records (D-32): rounds follow `follows`, a finding points at a line by its text, and the advice table takes the first row that matches.
// 査読の輪の記録（D-32）: 巡は `follows` をたどる・指摘は行を字面で指す・助言の表は最初に合った行を採る。
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  linesOf, checkRecord, roundOf, chainOf, repeats, placeOf, newest, advise, ownerAllow, ownerModes, modeFor, type RoundRecord, type Placed,
} from "../src/review-rounds.ts";

const book = (...rs: RoundRecord[]) => (k: string) => rs.find((r) => r.key === k) ?? null;

test("字面の行: 在る行を全部返す（ちょうど 1 か所かは checkRecord が見る）", () => {
  assert.deepEqual(linesOf("a\nmiss = misses(res, x)\nb\n", "misses(res"), [2]);
  assert.deepEqual(linesOf("x\nx\n", "x"), [1, 2]);
  assert.deepEqual(linesOf("a\n", "z"), []);
});

test("記録の検め: 字面が 0 か所・2 か所・file が無い・kind の誤り・空の証拠・1 巡目の範囲なし・follows の先が無い", () => {
  const tree: Record<string, string> = { "m.py": "def equivalent_keys(t):\n    pass\nmiss = misses(res, equivalent_keys(TREE))\nx\nx\n" };
  const show = (f: string) => tree[f] ?? null;
  const ok: RoundRecord = {
    sha: "489bb09", key: "k2", base: "ba82da2", follows: [{ key: "k1", finding: "light-3" }],
    findings: [{ id: "light-1", file: "m.py", find: ["def equivalent_keys(", "miss = misses(res, equivalent_keys(TREE))"], kind: "unpinned", evidence: "呼び出しを set() にしても契約試験は緑" }],
  };
  const prior: RoundRecord = { sha: "dd6531a", key: "k1", scope: { files: ["m.py"], inputs: "台帳を書く人" }, findings: [{ id: "light-3", file: "m.py", find: "x = 1", kind: "insurance", evidence: "e" }] };
  assert.deepEqual(checkRecord(ok, show, book(prior)), []);
  const keys = (r: RoundRecord) => checkRecord(r, show, book(prior)).map((p) => p.key);
  const one = (patch: object) => keys({ ...ok, findings: [{ ...ok.findings![0], ...patch }] });
  assert.deepEqual(one({ find: "nothing here" }), ["rounds.find_not_one"]);
  assert.deepEqual(one({ find: "x" }), ["rounds.find_not_one"]);                   // 2 lines ／ 2 か所
  assert.deepEqual(one({ find: "" }), ["rounds.find_not_one"]);                    // empty text points at nothing ／ 空の字面は何も指さない
  assert.deepEqual(one({ find: [] }), ["rounds.find_empty"]);
  assert.deepEqual(one({ file: "gone.py" }), ["rounds.file_missing"]);
  assert.deepEqual(one({ kind: "maybe" }), ["rounds.kind_bad"]);
  assert.deepEqual(one({ evidence: " " }), ["rounds.evidence_empty"]);
  assert.deepEqual(keys({ ...ok, findings: [ok.findings![0], ok.findings![0]] }), ["rounds.id_bad"]);
  assert.deepEqual(keys({ ...ok, follows: [] }), ["rounds.scope_missing"]);          // round 1 needs scope ／ 1 巡目は範囲が要る
  assert.deepEqual(keys({ ...ok, follows: [], scope: { files: ["m.py"], inputs: "台帳を書く人" } }), []);
  assert.deepEqual(keys({ ...ok, base: undefined }), ["rounds.base_missing"]);     // the advice would change after landing ／ 合流の後に助言が変わる
  assert.deepEqual(keys({ ...ok, base: "main" }), ["rounds.base_missing"]);
  assert.deepEqual(keys({ ...ok, base: undefined, findings: [] }), []);              // no findings, nothing to place ／ 指摘が無ければ場所も要らない
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k9", finding: "a" }] }), ["rounds.follows_missing"]);
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k1", finding: "nope" }] }), ["rounds.follows_no_finding"]);
  //   a round started by CI going red names the cause, not a finding (amate PR #499, 2026-12-05) / CI の赤から始まった巡は、指摘でなく理由を名指す
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k1", cause: "ci" }] }), []);
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k1", cause: "ci", finding: "f0" }] }), ["rounds.follows_cause_bad"]);
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k1", cause: "later" as never }] }), ["rounds.follows_cause_bad"]);
  assert.deepEqual(keys({ ...ok, follows: [{ key: "k9", cause: "ci" }] }), ["rounds.follows_missing"]);
  assert.deepEqual(keys({ ...ok, findings: { id: "f0" } as never }), ["rounds.findings_not_list"]);  // a dict, not a crash ／ dict でも落ちない
  assert.deepEqual(keys({ ...ok, findings: "repair" as never }), ["rounds.findings_not_list"]);
});

test("巡: follows の最長の鎖。輪で止まる", () => {
  const r1: RoundRecord = { sha: "a", key: "1" };
  const r2: RoundRecord = { sha: "b", key: "2", follows: [{ key: "1", finding: "f" }] };
  const r3: RoundRecord = { sha: "c", key: "3", follows: [{ key: "2", finding: "f" }, { key: "1", finding: "f" }] };
  const k = book(r1, r2, r3);
  assert.equal(roundOf(r1, k), 1);
  assert.equal(roundOf(r3, k), 3);
  //   a cause-ci follow keeps the chain: the round after it is counted on / cause ci の follow でも鎖は続き、巡は数え続ける
  const r4: RoundRecord = { sha: "d", key: "4", follows: [{ key: "3", cause: "ci" }] };
  assert.equal(roundOf(r4, book(r1, r2, r3, r4)), 4);
  const loopA: RoundRecord = { sha: "x", key: "A", follows: [{ key: "B", finding: "f" }] };
  const loopB: RoundRecord = { sha: "y", key: "B", follows: [{ key: "A", finding: "f" }] };
  assert.equal(roundOf(loopA, book(loopA, loopB)), 2);
});

test("巡: 同じ鍵を指す follows は 1 回だけたどる（指摘 3 件ずつ受けた 12 巡で、読むのは 11 本）", () => {
  //   follows has one entry per finding; without the dedupe the walk read 3^round records (round 9 took 10 s on amate, 2026-10-28)
  //   follows は指摘ごとに 1 項目。重ねずにたどらないと 3^巡 本を読んだ（amate で巡 9 が 10 秒、2026-10-28）
  const chain: RoundRecord[] = [{ sha: "s", key: "r1" }];
  for (let i = 2; i <= 12; i++)
    chain.push({ sha: "s", key: `r${i}`, follows: ["a", "b", "c"].map((f) => ({ key: `r${i - 1}`, finding: f })) });
  const k = book(...chain);
  let reads = 0;
  assert.equal(roundOf(chain[11], (key) => { reads++; return k(key); }), 12);
  assert.equal(reads, 11);
});

test("鎖: roundOf と同じ最長の鎖を古い順に返す。輪で止まる", () => {
  const r1: RoundRecord = { sha: "a", key: "1" };
  const r2: RoundRecord = { sha: "b", key: "2", follows: [{ key: "1", finding: "f" }] };
  //   The longer chain is named first, so taking the last one read would be wrong / 長い鎖を先に名指す（最後に読んだ鎖を採ると誤る）
  const r3: RoundRecord = { sha: "c", key: "3", follows: [{ key: "2", finding: "f" }, { key: "1", finding: "f" }] };
  const k = book(r1, r2, r3);
  assert.deepEqual(chainOf(r3, k).map((r) => r.key), ["1", "2", "3"]);
  assert.equal(chainOf(r3, k).length, roundOf(r3, k));
  const loopA: RoundRecord = { sha: "x", key: "A", follows: [{ key: "B", finding: "f" }] };
  const loopB: RoundRecord = { sha: "y", key: "B", follows: [{ key: "A", finding: "f" }] };
  assert.deepEqual(chainOf(loopA, book(loopA, loopB)).map((r) => r.key), ["B", "A"]);
});

test("続いた file: AMATE の PR #502 の 1〜5 巡の形。3 巡目までは出さず、4 巡目から 3 巡以上続けて指摘のあった file だけを出す", () => {
  //   The files per round are #502's (2026-12-06; amate's request "count the kinds before fixing"). The tool counts them, not the author /
  //   巡ごとの file は #502 のもの（2026-12-06、amate の依頼「直す前に種類を数える」）。数えるのは書き手でなく器
  const files = [
    ["mutations.json", "app-published-apps.ts", "project-store.ts"],
    ["mutations.json", "app-helpers.ts", "app-sessions.ts", "project-store.ts", "group-mention.test.ts"],
    ["app-sessions.ts", "project-store.ts", "group-mention.test.ts", "group-mention.test.ts"],
    ["project-store.ts", "project-store.ts", "group-mention.test.ts", "group-mention.test.ts", "group-mention.test.ts", "group-mention.test.ts"],
    ["app-helpers.ts", "project-store.ts", "project-store.ts", "group-mention.test.ts"],
  ];
  const chain: RoundRecord[] = files.map((fs, i) => ({
    sha: "s", key: `r${i + 1}`, ...(i ? { follows: [{ key: `r${i}`, finding: "f0" }] } : {}),
    findings: fs.map((file, j) => ({ id: `f${j}`, file, find: "x", kind: "repair" as const, evidence: "e" })),
  }));
  assert.deepEqual(repeats(chain.slice(0, 3)), []);
  assert.deepEqual(repeats(chain.slice(0, 4)), [
    { file: "project-store.ts", run: 4, rounds: 4, findings: 5 },
    { file: "group-mention.test.ts", run: 3, rounds: 3, findings: 7 },
  ]);
  //   app-sessions.ts had findings in rounds 2 and 3 only: not in a row up to round 5, so not shown /
  //   app-sessions.ts は 2・3 巡目だけ: 5 巡目まで続いていないので出さない
  assert.deepEqual(repeats(chain).map((x) => [x.file, x.run, x.findings]), [["project-store.ts", 5, 7], ["group-mention.test.ts", 4, 8]]);
  //   The same chain read from the last record gives the same answer / 最後の記録から鎖をたどっても同じ答え
  assert.deepEqual(repeats(chainOf(chain[4], book(...chain))), repeats(chain));
  //   A findings field that is not a list is skipped, not a crash / findings が配列でなくても落ちない
  const bad = [...chain.slice(0, 4), { sha: "s", key: "r5", follows: [{ key: "r4", finding: "f0" }], findings: "x" } as unknown as RoundRecord];
  assert.deepEqual(repeats(bad), []);
});

test("場所: prior_round を this_pr より先に採る・複数の行はいちばん新しい場所", () => {
  const prior = new Set(["3f4e6c0"]), pr = new Set(["3f4e6c0", "489bb09"]);
  assert.equal(placeOf("3f4e6c0", prior, pr), "prior_round");
  assert.equal(placeOf("489bb09", prior, pr), "this_pr");
  assert.equal(placeOf("2165be8", prior, pr), "base");
  // another PR that landed on the main line between the rounds is in the range, but not in this PR ／ 巡の間に本線へ入った別の PR は範囲に在るが、この PR に無い
  assert.equal(placeOf("d31923d", new Set(["d31923d", "3f4e6c0"]), pr), "base");
  assert.equal(newest(["base", "prior_round", "this_pr"]), "prior_round");
  assert.equal(newest([]), "base");
});

const P = (kind: Placed["kind"], place: Placed["place"]): Placed => ({ id: `${kind}-${place}`, kind, place });

test("助言の表: 上から順に当てる。どこにも当たらない組は止める", () => {
  assert.equal(advise([]), "closed");
  assert.equal(advise([P("repair", "prior_round"), P("insurance", "base")]), "continue");
  assert.equal(advise([P("unpinned", "this_pr")]), "continue");
  assert.equal(advise([P("unpinned", "prior_round")]), "stop_stocktake");        // the eq-fixes light-1 ／ eq-fixes の軽 1
  assert.equal(advise([P("insurance", "this_pr"), P("insurance", "prior_round")]), "stop_separate_pr");
  assert.equal(advise([P("insurance", "prior_round"), P("unpinned", "prior_round")]), "shrink");
  assert.equal(advise([P("unpinned", "base")]), "stop");                          // no row matches ／ どの行にも当たらない
  assert.equal(advise([P("insurance", "this_pr"), P("unpinned", "prior_round")]), "stop");
});

test("例: AMATE の PR #274 の 2〜6 巡は、範囲の外の細工が保険になり、どの巡も続けない", () => {
  // Rounds 2-6 found local tampering and name tampering. With the scope "changes writable as a commit", none of them is a repair.
  // 2〜6 巡は手元の細工と名前の細工。範囲「commit として書ける変更」の下では、どれも repair でない。
  const r2 = [P("insurance", "prior_round"), P("insurance", "prior_round"), P("insurance", "this_pr")];
  const r3 = [P("insurance", "prior_round"), P("insurance", "prior_round"), P("insurance", "prior_round")];
  const r5 = [P("insurance", "prior_round")];
  for (const r of [r2, r3, r5]) assert.notEqual(advise(r), "continue");
  assert.equal(advise(r2), "stop_separate_pr");
});

test("利用者の許し: allow ROUND の後ろの文を理由に返す。無ければ null。後ろが空でも許し", () => {
  assert.equal(ownerAllow("進めてください。allow ROUND 棚卸しは来週"), "棚卸しは来週");
  assert.equal(ownerAllow("allow ROUND: 急ぐ"), "急ぐ");
  assert.equal(ownerAllow("また、allow ROUND"), "");
  assert.equal(ownerAllow("allow PROMISE"), null);
  assert.equal(ownerAllow("allow ROUNDS"), null);
  assert.equal(ownerAllow(""), null);
  assert.equal(ownerAllow("`allow ROUND` って何？"), null);
  assert.equal(ownerAllow("allow ROUND: <理由>"), null);
});

test("利用者の入り切り: 行の頭の ROUND off／on を順に読む。この枝に最後に効くものが off のときだけ返す。他の枝・分からない PR は効かない", () => {
  assert.deepEqual(ownerModes("ROUND off\nほか\n  ROUND on feat-x"), [{ mode: "off", target: null }, { mode: "on", target: "feat-x" }]);
  assert.deepEqual(ownerModes("止めの文に ROUND off と書いてあった"), []);
  assert.deepEqual(ownerModes("ROUND offline"), []);
  assert.deepEqual(ownerModes("ROUND on。\nROUND on してください\nROUND off feat-x。"), [{ mode: "on", target: null }, { mode: "on", target: null }, { mode: "off", target: "feat-x" }]);
  assert.deepEqual(ownerModes("ROUND off にはしないでください\nROUND off　other\nROUND off-topic\nROUND off feat-x。急ぎ"), [{ mode: "off", target: "feat-x" }]);
  const hits = (t: string) => t === "feat-x" || t === "#342";
  assert.deepEqual(modeFor([{ mode: "off", target: null }], hits), { mode: "off", target: null });
  assert.equal(modeFor([{ mode: "off", target: null }, { mode: "on", target: null }], hits), null);
  assert.deepEqual(modeFor([{ mode: "off", target: "#342" }], hits), { mode: "off", target: "#342" });
  assert.equal(modeFor([{ mode: "off", target: "#343" }], hits), null);
  assert.equal(modeFor([{ mode: "off", target: "other" }], hits), null);
  assert.deepEqual(modeFor([{ mode: "off", target: "feat-x" }, { mode: "on", target: "other" }], hits), { mode: "off", target: "feat-x" });
  assert.equal(modeFor([{ mode: "off", target: "feat-x" }, ...ownerModes("ROUND on。")], hits), null);
});

// The tool end to end on a small repo. Round 1 lands, another PR lands on the main line, round 2 is cut from the main line and follows round 1.
// Then round 2 lands too, and the advice is read again.
// 小さな置き場で道具を通す。1 巡目が合流し、別の PR が本線に入り、2 巡目は本線から切って 1 巡目を follows する。そのあと 2 巡目も合流させ、助言を引き直す。
const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "review-rounds.ts");
test("道具: 間に入った別の PR の行は base・前の巡の直しの unpinned は prior_round。合流の後も記録の base で同じ助言。--check は誤りで rc 1", () => {
  const d = mkdtempSync(join(tmpdir(), "ratchet-rr-"));
  try {
    const g = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
    execFileSync("git", ["init", "-q", "-b", "main", d]);
    writeFileSync(join(d, "a.py"), "old = 1\n"); writeFileSync(join(d, "b.py"), "b = 0\n"); g("add", "-A"); g("commit", "-q", "-m", "base");
    const b1 = g("rev-parse", "HEAD");
    g("checkout", "-q", "-b", "fix");
    writeFileSync(join(d, "a.py"), "old = 1\nnew = 2\n"); g("commit", "-qam", "round 1");
    const s1 = g("rev-parse", "HEAD");
    g("checkout", "-q", "main"); g("merge", "-q", "--no-ff", "-m", "land round 1", "fix");
    writeFileSync(join(d, "b.py"), "b = 0\nother = 9\n"); g("commit", "-qam", "another PR");
    const b2 = g("rev-parse", "HEAD");
    g("checkout", "-q", "-b", "fix2");
    writeFileSync(join(d, "a.py"), "old = 1\nnew = 2\nguard = 3\n"); g("commit", "-qam", "round 2");
    const s2 = g("rev-parse", "HEAD");
    const rd = join(d, ".rec"); mkdirSync(rd);
    writeFileSync(join(rd, "k1.json"), JSON.stringify({ sha: s1, key: "k1", base: b1, scope: { files: ["a.py"], inputs: "commit を書く人" },
      findings: [{ id: "f1", file: "a.py", find: "new = 2", kind: "unpinned", evidence: "消しても赤くならない" }] }));
    const r2 = { sha: s2, key: "k2", base: b2, follows: [{ key: "k1", finding: "f1" }],
      findings: [{ id: "f2", file: "a.py", find: "guard = 3", kind: "unpinned", evidence: "消しても赤くならない" }] };
    writeFileSync(join(rd, "k2.json"), JSON.stringify(r2));
    writeFileSync(join(rd, "k3.json"), JSON.stringify({ ...r2, key: "k3",
      findings: [...r2.findings, { id: "f3", file: "b.py", find: "other = 9", kind: "insurance", evidence: "別の PR の行" }] }));
    const env = { ...process.env, MAYNAE_REVIEW_DIR: rd, MAYNAE_LANG: "en" };
    const run = (...a: string[]) => spawnSync("node", [BIN, "--repo", d, "--base", "main", ...a], { encoding: "utf8", env });
    const json = (k: string) => JSON.parse(run("--key", k, "--json").stdout);
    const one = json("k1");
    assert.deepEqual([one.round, one.findings[0].place, one.advice], [1, "this_pr", "continue"]);
    const two = json("k2");
    assert.deepEqual([two.round, two.findings[0].place, two.advice], [2, "prior_round", "stop_stocktake"]);
    const three = json("k3");
    assert.deepEqual([three.findings.map((f: { place: string }) => f.place), three.advice], [["prior_round", "base"], "stop"]);
    g("checkout", "-q", "main"); g("merge", "-q", "--no-ff", "-m", "land round 2", "fix2");
    assert.deepEqual(json("k2").advice, "stop_stocktake");                    // same after landing ／ 合流の後も同じ
    writeFileSync(join(d, "bad.json"), JSON.stringify({ ...r2, findings: [{ ...r2.findings[0], find: "nowhere" }] }));
    assert.equal(run("--check", join(d, "bad.json")).status, 1);
    assert.equal(run("--check", join(rd, "k2.json")).status, 0);
    assert.equal(run().status, 1);
    // --transcript: only the user's own words at the head of the turn ／ ターンの頭の利用者自身の発言だけ
    const tp = (o: object) => { const f = join(d, `tp-${Math.random()}.jsonl`); writeFileSync(f, JSON.stringify(o) + "\n"); return f; };
    const own = (o: object) => JSON.parse(run("--key", "k2", "--json", "--transcript", tp(o)).stdout).owner_allow;
    assert.equal(own({ type: "user", message: { content: "allow ROUND 急ぐ" }, origin: { kind: "human" } }), "急ぐ");
    assert.equal(own({ type: "user", message: { content: "allow ROUND 急ぐ" }, origin: { kind: "peer" } }), null);
    assert.equal(json("k2").owner_allow, null);
    // owner_mode: the user's own ROUND off lasts across turns; ROUND on, or a head not by the user, does not switch ／ ターンをまたいで効く
    const tpm = (...o: object[]) => { const f = join(d, `tp-${Math.random()}.jsonl`); writeFileSync(f, o.map((x) => JSON.stringify(x)).join("\n") + "\n"); return f; };
    const h = (s: string, kind = "human") => ({ type: "user", message: { content: s }, origin: { kind } });
    const mode = (...o: object[]) => JSON.parse(run("--key", "k2", "--json", "--transcript", tpm(...o)).stdout).owner_mode;
    assert.deepEqual(mode(h("ROUND off"), h("次へ進めてください")), { mode: "off", target: null });
    assert.equal(mode(h("ROUND off", "peer")), null);
    assert.equal(mode(h("ROUND off"), h("ROUND on")), null);
    assert.equal(json("k2").owner_mode, null);
    // Only the lines that hold ROUND are cut out of 4 MB pieces (2026-12-04): a ROUND split by a piece's edge, a line longer than a
    // piece, and an off followed in a later piece by an on are all still read
    // 4 MB の塊から ROUND を含む行だけを切り出す（2026-12-04）: 塊の境で割れた ROUND・塊より長い行・後の塊の on も読む
    const PIECE = 1 << 22;
    const at = (o: object, cut: number) => {   // a filler line so that the piece edge falls `cut` bytes into "ROUND" ／ 塊の境が ROUND の cut 字目に来る詰め物
      const s = JSON.stringify(o), f = join(d, `tp-${Math.random()}.jsonl`);
      writeFileSync(f, "#".repeat(PIECE - 1 - s.indexOf("ROUND") - cut) + "\n" + s + "\n");
      return JSON.parse(run("--key", "k2", "--json", "--transcript", f).stdout).owner_mode;
    };
    for (const cut of [0, 1, 2, 4, 5]) assert.deepEqual(at(h("ROUND off"), cut), { mode: "off", target: null }, `境 ${cut}`);
    assert.deepEqual(mode(h("ROUND off\n" + "y".repeat(PIECE + 10))), { mode: "off", target: null });
    assert.equal(mode(h("ROUND off"), h("z".repeat(PIECE + 10)), h("ROUND on")), null);
    // The note: the next call reads only what was added, and still sees an on added after an off; another file under the same path is
    // read from 0; a call that runs out of time gives no switch, and the next call goes on from where it stopped (2026-12-04, amate)
    // 控え: 次の呼び出しは増えた分だけ読み、off の後に足された on も読む。同じ道の別の file は 0 から。時間切れの回は入り切りを返さず、次が続きを読む
    const grow = join(d, "grow.jsonl");
    const modeOf = (f: string, e: Record<string, string> = {}) =>
      JSON.parse(spawnSync("node", [BIN, "--repo", d, "--base", "main", "--key", "k2", "--json", "--transcript", f], { encoding: "utf8", env: { ...env, ...e } }).stdout).owner_mode;
    writeFileSync(grow, JSON.stringify(h("ROUND off")) + "\n");
    assert.deepEqual(modeOf(grow), { mode: "off", target: null });
    appendFileSync(grow, JSON.stringify(h("次へ")) + "\n");
    assert.deepEqual(modeOf(grow), { mode: "off", target: null });          // the off from the note lasts ／ 控えの off が続く
    appendFileSync(grow, JSON.stringify(h("ROUND on")) + "\n");
    assert.equal(modeOf(grow), null);                                       // the added on is read ／ 足された on を読む
    rmSync(grow); writeFileSync(grow, JSON.stringify(h("ROUND off")) + "\n" + JSON.stringify(h("x".repeat(5000))) + "\n");
    assert.deepEqual(modeOf(grow), { mode: "off", target: null });          // a new file: from 0 ／ 新しい file は 0 から
    const slow = join(d, "slow.jsonl");
    writeFileSync(slow, [h("ROUND off"), h("y".repeat(PIECE / 2)), h("z".repeat(PIECE / 2))].map((x) => JSON.stringify(x)).join("\n") + "\n");
    assert.equal(modeOf(slow, { MAYNAE_ROUNDS_BUDGET_MS: "-1" }), null);    // out of time: no switch ／ 時間切れは入り切り無し
    assert.deepEqual(modeOf(slow, { MAYNAE_ROUNDS_BUDGET_MS: "-1" }), { mode: "off", target: null });   // went on to the end ／ 続きを読み終えた
    // A branch rebuilt by cherry-pick (or rebase) holds the record's commit under a new sha: naming it still switches; a branch
    // without that commit (same base, other work) does not (amate, 2026-11-16)
    // cherry-pick（や rebase）で作り直した枝は、記録の commit を新しい sha で持つ。名指せば切り替わる。その commit を持たない枝
    // （同じ土台・別の仕事）では切り替わらない（amate、2026-11-16）
    g("checkout", "-q", "-b", "rebuilt", b2);
    writeFileSync(join(d, "c.py"), "c = 1\n"); g("add", "c.py"); g("commit", "-qm", "main moved on");
    g("cherry-pick", s2);
    assert.notEqual(g("rev-parse", "HEAD"), s2);
    g("checkout", "-q", "-b", "elsewhere", b2);
    writeFileSync(join(d, "a.py"), "old = 1\nnew = 2\nguard = 4\n"); g("commit", "-qam", "other work");
    g("checkout", "-q", "main");
    assert.deepEqual(mode(h("ROUND off rebuilt")), { mode: "off", target: "rebuilt" });
    assert.equal(mode(h("ROUND off elsewhere")), null);
    assert.equal(mode(h("ROUND off no-such-branch")), null);
    // `ROUND off #N` asks gh for the PR's head with origin as --repo; without it a fork's gh reads upstream's #N (amate, 10-29).
    // The fake gh answers the branch only for origin's --repo; no origin → gh is not asked and nothing switches
    // `ROUND off #N` は origin を --repo に渡して gh に PR の頭を聞く。渡さないと fork の gh は上流の #N を引く（amate、10-29）。
    // 偽の gh は origin の --repo のときだけ枝を答える。origin が無ければ gh に聞かず、切り替わらない
    const bin = join(d, ".bin"); mkdirSync(bin);
    const called = join(d, ".gh-called");
    writeFileSync(join(bin, "gh"), `#!/bin/sh\n: > '${called}'\ncase " $* " in *" --repo https://github.com/son/x.git "*) echo fix2;; *) echo upstream-head;; esac\n`, { mode: 0o755 });
    const viaGh = (...o: object[]) => JSON.parse(spawnSync("node", [BIN, "--repo", d, "--base", "main", "--key", "k2", "--json", "--transcript", tpm(...o)],
      { encoding: "utf8", env: { ...env, PATH: `${bin}:${process.env.PATH}` } }).stdout).owner_mode;
    assert.equal(viaGh(h("ROUND off #7")), null);   // no origin yet ／ まだ origin が無い
    assert.equal(existsSync(called), false);       // and gh was not asked ／ gh にも聞いていない
    // user:token in the URL is dropped before it reaches gh's arguments ／ URL の user:token は gh の引数に載せる前に落とす
    g("remote", "add", "origin", "https://u:tok@github.com/son/x.git");
    assert.deepEqual(viaGh(h("ROUND off #7")), { mode: "off", target: "#7" });
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// The gate waits 5 s in all, and one git blame per finding took 1.7 s for 9 findings in a long ledger.
// 門の待ちは全体で 5 秒。指摘ごとに git blame を呼ぶと、長い台帳の指摘 9 件で 1.7 秒かかった。
test("道具: 行の由来は file ごとに 1 回でまとめて引き、指摘ごとの場所は変わらない", () => {
  const d = mkdtempSync(join(tmpdir(), "ratchet-rb-"));
  try {
    const g = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
    execFileSync("git", ["init", "-q", "-b", "main", d]);
    writeFileSync(join(d, "a.py"), "old = 1\nkeep = 2\n"); writeFileSync(join(d, "b.py"), "b = 0\n"); g("add", "-A"); g("commit", "-q", "-m", "base");
    const base = g("rev-parse", "HEAD");
    writeFileSync(join(d, "a.py"), "top = 0\nold = 1\nkeep = 2\nend = 3\n"); g("commit", "-qam", "this PR");
    const sha = g("rev-parse", "HEAD");
    const rd = join(d, ".rec"); mkdirSync(rd);
    const at = (id: string, file: string, find: string | string[]) => ({ id, file, find, kind: "unpinned", evidence: "消しても赤くならない" });
    writeFileSync(join(rd, "k.json"), JSON.stringify({ sha, key: "k", base, scope: { files: ["a.py"], inputs: "commit を書く人" },
      findings: [at("f1", "a.py", "old = 1"), at("f2", "a.py", "top = 0"), at("f3", "a.py", ["keep = 2", "end = 3"]), at("f4", "b.py", "b = 0")] }));
    const trace = join(d, "trace");
    const out = spawnSync("node", [BIN, "--repo", d, "--base", "main", "--key", "k", "--json"],
      { encoding: "utf8", env: { ...process.env, MAYNAE_REVIEW_DIR: rd, GIT_TRACE: trace } }).stdout;
    assert.deepEqual(JSON.parse(out).findings.map((f: { place: string }) => f.place), ["base", "this_pr", "this_pr", "base"]);
    assert.equal(readFileSync(trace, "utf8").split("\n").filter((l) => /built-in: git blame /.test(l)).length, 2);   // a.py, b.py
  } finally { rmSync(d, { recursive: true, force: true }); }
});
