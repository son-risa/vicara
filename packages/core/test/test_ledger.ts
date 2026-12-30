// The keys of vicara's own targets, compared with a second formula written in Python. The part that makes the key is in req-tools (2026-12-30:
// its copy here was removed), and its own test there looks at the escaping and at the fields left out; what is looked at here is this repo's
// ledger, with the tool version mutation.yml names. The idle-time check looks up its own ledger with this key: one character off, and the same
// target is read as a different one. The two Python lines are kept word for word from tests/contract_tools.py (P4 stage 3-2 deleted that file).
// vicara の的の鍵を、Python で書いた 2 つ目の式と比べる。鍵を作る部品は req-tools に在り（2026-12-30: ここの写しは消した）、字の逃がし方と、鍵に入れない欄は
// 向こうの試験が見る。ここで見るのは、この repo の台帳と、mutation.yml が名指す版の道具の組。空いている時の点検は、この鍵で自分の台帳を引く。1 字でも
// ずれると、同じ的を別の的と読む。Python の 2 行は tests/contract_tools.py（P4 段3-2 で消した）の字のまま。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runPy } from "./py.ts";
import { part } from "../src/mutation-parts.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const MANIFEST = join(REPO, "plugins", "vicara", "tests", "mutations.json");

function pyKeys(items: unknown[]): string[] {
  const code = [
    "import hashlib,sys,json",
    "_mkey=lambda m: json.dumps({k: v for k, v in m.items() if k not in ('promise', 'wide', 'equivalent')}, sort_keys=True, ensure_ascii=False)",
    "mut_key=lambda m: hashlib.sha256(_mkey(m).encode('utf-8')).hexdigest()[:16]",
    "ms=json.load(open(sys.argv[2], encoding='utf-8'))",
    "print(json.dumps([mut_key(m) for m in ms]))",
  ].join("\n");
  return JSON.parse(runPy(code, REPO, items));
}

test("新旧の比較: 本物の台帳の全項目で、鍵が器と一致する", () => {
  const muts: Record<string, unknown>[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  assert.ok(muts.length > 100, `台帳が読めていない（${muts.length} 本）`);
  const py = pyKeys(muts);
  const ts = muts.map((m) => part("ledger").mutKey(m));
  const diff = ts.flatMap((k, i) => (k === py[i] ? [] : [`${i}: ${muts[i].file}`]));
  assert.deepEqual(diff, [], `鍵が食い違う的: ${diff.slice(0, 5).join(" ／ ")}`);
  assert.equal(new Set(ts).size, ts.length, "鍵が重なる的がある");
});

// ★ The key in the declaration ledger (.ratchet-ledger/mutations.json) is not looked at in the rebuild comparison (ratchet-target --check) (10-04, mutation 431).
// Here it is compared directly with **the harness's (Python) formula**. Comparing with the TS formula (mutKey) would miss a broken formula because both would drift
// ★ 宣言の台帳（.ratchet-ledger/mutations.json）の key は、作り直しの比べ（ratchet-target --check）では見ない（10-04、変異 431）。
//   ここで**器（Python）の式**と直接比べる。TS の式（mutKey）と比べると、式を壊したときに両方がずれて見逃す
test("宣言の台帳の key が、器の式で作った鍵と全項目で一致する（並びは元の的と同じ）", () => {
  const muts: Record<string, unknown>[] = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const decl: { key?: string }[] = JSON.parse(readFileSync(join(REPO, ".vicara", "ledger", "mutations.json"), "utf8"));
  assert.equal(decl.length, muts.length, `宣言の台帳 ${decl.length} 本 ／ 元の的 ${muts.length} 本`);
  const py = pyKeys(muts);
  const diff = decl.flatMap((d, i) => (d.key === py[i] ? [] : [`${i}: ${muts[i].file}`]));
  assert.deepEqual(diff, [], `key が器と食い違う宣言: ${diff.slice(0, 5).join(" ／ ")}`);
});
