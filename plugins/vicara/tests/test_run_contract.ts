// The contract-test bundler's own pieces (P4 stage 3-1, 2026-11-11): the table, how a check name finds its row (mutation slice),
// how node --test lines are read, and the live-ledger fingerprint. The whole-run checks need a whole run and are not here.
// 契約試験の束ね役の部品の試験（P4 段3-1、2026-11-11）: 表・名前から行を引く（変異の短い台本）・node --test の行の読み方・本物の台帳の指紋。
// 走った全部の名前が要る検査は丸ごとの走りでしか見られないので、ここには無い
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TABLE, rowsFor, tsEach, parseCheck, fingerprint, expectRedFindings, eachName, rowNames } from "./run_contract.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");

test("束ね役の表: 試験の file は実在し、傘の名前は一意で、1 本ごとの名前の頭は最初の file の名", () => {
  assert.ok(TABLE.length >= 60, `表の行 ${TABLE.length}`);
  for (const r of TABLE) {
    for (const f of r.files) assert.ok(existsSync(join(REPO, f)), f);
    if (r.each) assert.equal(r.each, basename(r.files[0]));
  }
  const umb = TABLE.map((r) => r.umb);
  assert.equal(new Set(umb).size, umb.length);
});

test("束ね役の表: 傘の名前は run_contract.mts の原文にちょうど 1 回だけ書かれている（表の外で同じ名前を刷ると名前が重なる）", () => {
  //   Was "no umbrella name is left in test_contract.py" until that file was removed (P4 stage 3-6, 2026-11-13): the claim moved to
  //   the table's own file. Notes count too (a name in a note is the first step to a second print) /
  //   もとは「test_contract.py に字のまま残っていない」。その file を消したので、主張を表の在る file の側に置き直した。註の中も数える
  const src = readFileSync(join(HERE, "run_contract.mts"), "utf-8");
  const off = TABLE.map((r) => [r.umb.slice(0, 40), src.split(r.umb).length - 1]).filter(([, n]) => n !== 1);
  assert.deepEqual(off, []);
});

test("名前から行を引く: 1 本ごとの名前は頭で、傘の名前は部分一致で引き、表に無い名前は空", () => {
  const i = TABLE.findIndex((r) => r.each === "test_gate_fixit.ts");
  assert.ok(i >= 0);
  assert.deepEqual(rowsFor("TS の試験 test_gate_fixit.ts: 何かの試験"), [i]);
  assert.deepEqual(rowsFor("fixit-guard の試験（TypeScript）が通る"), [i]);
  assert.deepEqual(rowsFor("どの表の行にも無い名前"), []);
  //   頭の形が 1 字でも違えば引かない（台本が作れないので丸ごとに戻る。黙って別の行を走らせない）
  assert.deepEqual(rowsFor("TS の試験 test_gate_fixit.ts:何か"), []);
});

//   The tests of onlyFor・onlyPattern live in test_contract_parts.ts (a file with a row in the table, so mutation targets can name them)
//   onlyFor・onlyPattern の試験は test_contract_parts.ts に在る（表に行の在る file。変異の的が名指せる）

test("node --test の行: 字下げの無い ✔／✖ だけを読み、時間と註を名前から外し、集計の行で止める", () => {
  const out = ["✔ 甲 (1.2ms)", "  ✔ 子の試験", "✖ 乙 (3s) # SKIP", "﹣ 丙", "ℹ tests 3", "✔ 集計の後"].join("\n");
  assert.deepEqual(tsEach(out), [[true, "甲"], [false, "乙"], [false, "丙"]]);
});

test("検査の行: タブの後ろ（note）は名前に入れない・検査の行でなければ null", () => {
  assert.deepEqual(parseCheck("  ✓ [機構] 名前\t当てる 3"), { ok: true, src: "機構", name: "名前" });
  assert.deepEqual(parseCheck("  ✗ [仕様] 名前 2"), { ok: false, src: "仕様", name: "名前 2" });
  assert.equal(parseCheck("      詳細の行"), null);
});

test("本物の台帳の指紋: 合成のセッションの行だけを数え、名前に UUID を含む file は見ない", () => {
  const d = mkdtempSync(join(tmpdir(), "ratchet-rc-fp-"));
  try {
    const live = "0f8fad5b-d9cb-469f-a165-70867728950e";
    mkdirSync(join(d, "sub"));
    writeFileSync(join(d, "guard.jsonl"), [JSON.stringify({ session: live }), JSON.stringify({ session: "T-1" }), "壊れた行", ""].join("\n"));
    writeFileSync(join(d, "sub", `${live}.jsonl`), JSON.stringify({ session: "T-2" }) + "\n");
    writeFileSync(join(d, "sub", "note.txt"), "abc");
    assert.deepEqual(fingerprint(d), { "guard.jsonl": "synthetic 1", [join("sub", "note.txt")]: "size 3" });
    assert.deepEqual(fingerprint(join(d, "無い")), {});
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("expect_red の照合: 「ちょうど 1 件」の検査を狙う的は、その検査を刷った後で名前を取り直して見るので「無い」にしない", () => {
  const AMBIG = "**`expect_red` が、ちょうど 1 件の検査を指している**（2件）";
  const muts = [{ expect_red: "**`expect_red` が、ちょうど 1 件の検査を指している**" }, { expect_red: "甲" }, { expect_red: "乙", test: "test_x.py" }];
  const run = (push: boolean): string[] => {
    const names = ["甲 の検査"];
    return expectRedFindings(muts, names, () => new Set(["乙 の検査"]), () => true, (amb) => {
      assert.deepEqual(amb, []);
      if (push) names.push(AMBIG);
    }).ghost;
  };
  assert.deepEqual(run(true), []);
  //   陰性対照: 刷った名前が積まれなければ、その的は「無い」に入る（取り直しが効いているのはここで分かる）
  assert.deepEqual(run(false), ["**`expect_red` が、ちょうど 1 件の検査を指している**"]);
});

test("1 行が刷る名前: 傘、次に TS の試験 1 本ごと（名前は eachName で作り、rowsFor がその行を引く）", () => {
  const i = TABLE.findIndex((r) => r.each === "test_gate_fixit.ts");
  const ns = rowNames(TABLE[i], "✔ 甲\n✖ 乙\nℹ tests 2", 1);
  assert.deepEqual(ns, [[false, TABLE[i].umb], [true, eachName("test_gate_fixit.ts", "甲")], [false, eachName("test_gate_fixit.ts", "乙")]]);
  for (const [, n] of ns) assert.ok(rowsFor(n).includes(i), n);
});
