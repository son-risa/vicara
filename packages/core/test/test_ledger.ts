// That the ledger parts give the same keys as the Python harness's key formula (old/new comparison). The formula was tests/contract_tools.py's
// _mkey / mut_key (moved out of test_mutations.py, which P3 deleted); P4 stage 3-2 (2026-11-12) deleted that file, so its two lines are kept
// below as the Python side, word for word.
// The idle-time check looks up its own ledger with this key. If it is off by even one character, the same target is read as a different target.
// So compare with **every entry of the real ledger** and with samples containing characters whose escaping tends to diverge.
// 台帳の部品が、Python の器の鍵の式と同じ鍵を出すこと（新旧の比較）。式は tests/contract_tools.py の _mkey・mut_key（P3 で消した
// test_mutations.py から移した）だった。P4 段3-2（2026-11-12）でその file を消したので、2 行を字のまま下の Python の側に置く。
// 空いている時の点検は、この鍵で自分の台帳を引く。1 字でもずれると、同じ的を別の的と読む。
// だから**本物の台帳の全項目**と、逃がし方が分かれやすい字を含む見本で比べる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runPy } from "./py.ts";
import { equivalentBroke, mutKey, mkey, newInLedger, pyJsonDumps, type Mutation } from "../src/ledger.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const MANIFEST = join(REPO, "plugins", "vicara", "tests", "mutations.json");

// Samples whose escaping and ordering tend to diverge (newline, tab, quotes, backslash, control characters, supplementary-plane characters, full-width, field order, arrays, booleans)
// 逃がし方・並べ方が分かれやすい見本（改行・タブ・引用符・逆斜線・制御文字・補助面の字・全角・欄の順・配列・真偽）
const SAMPLES: Mutation[] = [
  { file: "a.py", find: "x = \"y\"\n\tz\\w", replace: "", expect_red: "狙い", why: "★ 𠮷と全角Ａ", by: "skill" },
  { file: "b.py", find: "\u0001\u001f\b\f\r", replace: "  ", expect_red: "x", zeta: true, alpha: [1, "二", null] },
  { file: "c.py", find: "f", replace: "r", expect_red: "e", Ｚ: "全角の鍵", a: "半角の鍵", "𠮷": "補助面の鍵" },
];

function pyKeys(items: unknown[]): { keys: string[]; dumps: string[] } {
  const code = [
    "import hashlib,sys,json",
    "_mkey=lambda m: json.dumps({k: v for k, v in m.items() if k not in ('promise', 'wide', 'equivalent')}, sort_keys=True, ensure_ascii=False)",
    "mut_key=lambda m: hashlib.sha256(_mkey(m).encode('utf-8')).hexdigest()[:16]",
    "ms=json.load(open(sys.argv[2], encoding='utf-8'))",
    "print(json.dumps({'keys':[mut_key(m) for m in ms],'dumps':[_mkey(m) for m in ms]}, ensure_ascii=False))",
  ].join("\n");
  return JSON.parse(runPy(code, REPO, items));
}

test("新旧の比較: 逃がし方・並べ方が分かれやすい見本で、比べの文字列と鍵が器と一致する", () => {
  const py = pyKeys(SAMPLES);
  assert.deepEqual(SAMPLES.map(mkey), py.dumps);
  assert.deepEqual(SAMPLES.map(mutKey), py.keys);
});

// ★ **How the roles are split** (ratchetreview review): the real ledger's values are currently all strings, and the only special character is newline.
// So what this comparison binds is **up to field ordering and newlines**. **Most of the character escaping is carried by the 3 samples above** (take care when reducing the samples)
// ★ **役目の分け方**（ratchetreview の査読）: 本物の台帳の値は、いまはすべて文字列で、特別な字は改行だけ。
//   だからこの比較が縛るのは**欄の並べ方と改行**まで。**字の逃がし方の大半は上の見本 3 つが担う**（見本を減らすときは注意）
test("新旧の比較: 本物の台帳の全項目で、鍵が器と一致する", () => {
  const muts: Mutation[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  assert.ok(muts.length > 100, `台帳が読めていない（${muts.length} 本）`);
  const py = pyKeys(muts);
  const ts = muts.map(mutKey);
  const diff = ts.flatMap((k, i) => (k === py.keys[i] ? [] : [`${i}: ${muts[i].file}`]));
  assert.deepEqual(diff, [], `鍵が食い違う的: ${diff.slice(0, 5).join(" ／ ")}`);
  assert.equal(new Set(ts).size, ts.length, "鍵が重なる的がある");
});

// ★ The key in the declaration ledger (.ratchet-ledger/mutations.json) is not looked at in the rebuild comparison (ratchet-target --check) (10-04, mutation 431).
// Here it is compared directly with **the harness's (Python) formula**. Comparing with the TS formula (mutKey) would miss a broken formula because both would drift
// ★ 宣言の台帳（.ratchet-ledger/mutations.json）の key は、作り直しの比べ（ratchet-target --check）では見ない（10-04、変異 431）。
//   ここで**器（Python）の式**と直接比べる。TS の式（mutKey）と比べると、式を壊したときに両方がずれて見逃す
test("宣言の台帳の key が、器の式で作った鍵と全項目で一致する（並びは元の的と同じ）", () => {
  const muts: Mutation[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const decl: { key?: string }[] = JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "mutations.json"), "utf8"));
  assert.equal(decl.length, muts.length, `宣言の台帳 ${decl.length} 本 ／ 元の的 ${muts.length} 本`);
  const py = pyKeys(muts);
  const diff = decl.flatMap((d, i) => (d.key === py.keys[i] ? [] : [`${i}: ${muts[i].file}`]));
  assert.deepEqual(diff, [], `key が器と食い違う宣言: ${diff.slice(0, 5).join(" ／ ")}`);
});

test("約束 key-2: 鍵は項目の中身から作る（1 字変われば別の鍵・欄の順では変わらない）", () => {
  const m: Mutation = { file: "a.py", find: "f", replace: "r", expect_red: "e" };
  assert.notEqual(mutKey(m), mutKey({ ...m, why: "x" }));
  assert.notEqual(mutKey(m), mutKey({ ...m, find: "f " }));
  assert.equal(mutKey(m), mutKey({ expect_red: "e", replace: "r", find: "f", file: "a.py" }));
});

test("鍵に入れない欄: 約束へのつなぎ（promise）と広く変える理由（wide）は説明なので、足しても鍵は変わらない", () => {
  const m: Mutation = { file: "a.py", find: "f", replace: "r", expect_red: "e" };
  assert.equal(mutKey(m), mutKey({ ...m, promise: "PRM-1" } as Mutation));
  assert.equal(mutKey(m), mutKey({ ...m, wide: "分岐 1 つを消す" } as Mutation));
  assert.deepEqual(pyKeys([{ ...m, wide: "分岐 1 つを消す" } as Mutation]).keys, [mutKey(m)], "器（Python）の式も wide を外す");
  //   equivalent（G3-3）: 数え方を変える欄で、理由を直しても記録が続くように外す（2026-10-11、ratchetreview の査読）
  assert.equal(mutKey(m), mutKey({ ...m, equivalent: "0 はどちらに足しても同じ" } as Mutation));
  assert.deepEqual(pyKeys([{ ...m, equivalent: "0 はどちらに足しても同じ" } as Mutation]).keys, [mutKey(m)], "器（Python）の式も equivalent を外す");
});

test("意味の同じ的の赤（G3-3）: 宣言した的が red か not_exact なら宣言の誤り。宣言の無い的・赤でない結果は誤りでない", () => {
  const e = { equivalent: "同じ" };
  assert.deepEqual(["red", "not_exact", "not_red", "died", undefined].map((r) => equivalentBroke(e, r)), [true, true, false, false, false]);
  assert.equal(equivalentBroke({}, "red"), false, "宣言の無い的の赤はふつうの赤");
});

test("前の版との差: 同じ形の的は古い、変わった的は新しい、前の版が読めなければ全部新しい", () => {
  const a: Mutation = { file: "a.py", find: "f", replace: "r", expect_red: "e" };
  const b: Mutation = { ...a, find: "g" };
  assert.deepEqual([...newInLedger([a, b], [a])], [mkey(b)]);
  assert.equal(newInLedger([a, b], null).size, 2);
  assert.throws(() => pyJsonDumps(1.5));
});

//   G1 step 2 (2026-10-08): a target's promise field (which promise it guards) is not part of its key, in both formulas
//   G1 段2（2026-10-08）: 的の promise 欄（どの約束を守るか）は、どちらの式でも鍵に入れない
test("鍵: 的の promise 欄は鍵に入れない（約束へのつなぎを足しても直しても、同じ的のまま）。TS と器の式で同じ", () => {
  const base = SAMPLES[0];
  const linked = { ...base, promise: "PRM-1" } as Mutation;
  assert.equal(mutKey(linked), mutKey(base));
  assert.equal(mkey(linked), mkey(base));
  const py = pyKeys([base, linked]);
  assert.equal(py.keys[0], py.keys[1], "器の式でも同じ鍵");
  assert.equal(py.keys[1], mutKey(linked));
  assert.notEqual(mutKey({ ...base, why: base.why + "x" } as Mutation), mutKey(base), "ほかの欄は今までどおり鍵に入る");
});

