// scripts/topology_data.mts (P4, 2026-11-11). Until 2026-11-14 this test ran the Python topology_data.py side by side; the Python one
// was then deleted, and what it wrote on the made-up data below was kept in tests/topology_data_py/ as the answer.
// scripts/topology_data.mts の試験（P4、2026-11-11）。2026-11-14 までは Python の topology_data.py と並べて走らせていた。Python 版を
// 消したとき、下の作り物の data で Python 版が書いたものを tests/topology_data_py/ に写して正解にした。
// One line was changed by hand afterwards: the header of each .md now says to run `node …/topology_data.mts` (the CLI writes it so).
// 写した後に手で変えたのは 1 行だけ: 各 .md の冒頭の「走らせる」の器を `node …/topology_data.mts` にした（CLI がそう書くため）。
//
//   **What the CLI is held to.** On a copy of the repository's data/ it must write exactly the committed data/<file>.md. On the small
//   made-up data/ that reaches the corners (E2 before E10, a list cell measured as Python's repr, a dict cell, a missing kind file,
//   wide characters) its printed lines and written files must equal what Python wrote there.
//   **CLI に求めるもの。** repo の data/ の写しでは、commit した data/<file>.md をそのまま書く。隅に届く小さな作り物の data/（E2 が
//   E10 の前・list の欄を Python の repr で測る幅・辞書の欄・file の無い種別・全角）では、印字と書いた file が Python 版の書いたものと同じ。
//
//   **The rest** (gaps, holes, cross, docs / doc_rel / doc_path, get, why, the error words and _CACHE) are unit tests on the made-up
//   data, with the answers written by hand.
//   **残り**（gaps・holes・cross・docs／doc_rel／doc_path・get・why・誤りの文面・_CACHE）は、作り物の data で答えを手で書いた単体の試験。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as TD from "../scripts/topology_data.mts";

const RATCHET = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = join(RATCHET, "scripts");
const DATA = join(RATCHET, "data");

const TMP = mkdtempSync(join(tmpdir(), "td-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));

/** A tree root/{scripts/<module>, data/<json files>} / root/{scripts/<器>, data/<JSON>} の木を作る */
function tree(name: string, module: string, data: Record<string, string>): string {
  const root = join(TMP, name);
  mkdirSync(join(root, "scripts"), { recursive: true });
  mkdirSync(join(root, "data"), { recursive: true });
  copyFileSync(join(SCRIPTS, module), join(root, "scripts", module));
  for (const [f, body] of Object.entries(data)) writeFileSync(join(root, "data", f), body, "utf-8");
  return root;
}

type Run = { out: string; files: Record<string, string> };
/** Run a CLI in its tree; return what it printed and every .md it wrote / 木の中で CLI を走らせ、印字と書いた .md を全部返す */
function run(root: string, cmd: string, args: string[]): Run {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf-8" });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")} failed / 失敗: ${r.stderr}`);
  const files: Record<string, string> = {};
  for (const f of readdirSync(join(root, "data")).sort()) if (f.endsWith(".md")) files[f] = readFileSync(join(root, "data", f), "utf-8");
  return { out: r.stdout, files };
}

const runTs = (name: string, data: Record<string, string>): Run =>
  run(tree(name, "topology_data.mts", data), process.execPath, ["scripts/topology_data.mts"]);

/** What the Python CLI wrote on the made-up data (2026-11-14) / 作り物の data で Python 版の CLI が書いたもの（2026-11-14） */
const PY_DIR = join(RATCHET, "tests", "topology_data_py");
const pyFix = (): Run => {
  const files: Record<string, string> = {};
  for (const f of readdirSync(PY_DIR).sort()) if (f.endsWith(".md")) files[f] = readFileSync(join(PY_DIR, f), "utf-8");
  return { out: readFileSync(join(PY_DIR, "stdout.txt"), "utf-8"), files };
};

const repoData = (): Record<string, string> =>
  Object.fromEntries(readdirSync(DATA).filter((f) => f.endsWith(".json")).map((f) => [f, readFileSync(join(DATA, f), "utf-8")]));

// ---- the made-up data: small, and reaching the corners / 作り物の data: 小さく、隅に届く ----
const J = (v: unknown): string => JSON.stringify(v, null, 1);
//   Characters Python's repr escapes, built from code points so no editor turns them into the bare characters
//   Python の repr が逃がす字。編集器が素の字に変えないよう、code point から作る
const BS = "\\";
const ZW9 = "Z" + String.fromCodePoint(0x200b) + "9";            // Z, ZERO WIDTH SPACE (Cf), 9
const ZW9_REPR = "'Z" + BS + "u200b9'";                            // Python: repr(ZW9)
const FIX: Record<string, string> = {
  "kinds.json": J({
    _why: ["名簿"],
    alpha: { label: "甲", prefix: "E", file: "alpha.json", columns: ["name", "when", "refs", "n"], layout: "table",
      required: ["name", "when"], doc: "甲の説明\n二行目" },
    beta: { label: "乙", prefix: "", file: "beta.json", columns: ["name", "note", "by", "count", "tags"], layout: "list",
      required: ["name", "note"], role: "doc", doc: "乙" },
    gamma: { label: "丙", prefix: "G", file: "gamma.json", columns: ["name"], doc: "丙" },
  }),
  "alpha.json": J({
    _why: ["甲の why", "**二**"],
    E10: { name: "十番", when: "x", refs: ["T-1", ZW9], n: 3 },
    E2: { name: "two 'quoted'", when: "—", refs: [], n: 0 },
    E1: { name: "a\"b'c", when: "−", refs: ["T-2", "a\\b"], n: 12 },
    E4: { name: "全角ＡＢ😀", when: " - ", refs: "T-1", n: 7 },
    E2b: { name: "二の b", when: "y", refs: ["T-1"] },
  }),
  "beta.json": J({
    "T-1": { name: "族一", note: "", by: { "x.py": "理由", y: "二" }, count: 2, tags: ["a", "b"], path: "docs/a.md" },
    "T-2": { name: "族二", note: "n", by: {}, count: 0, path: "/abs/b.md" },
    "I-10": { name: "I十", note: "-", path: "docs/c.md" },
    "I-9": { name: "I九", note: "ok", tags: [], path: "docs/d.md" },
  }),
};

test("the CLI writes the committed .md files, on a copy of the repository's data / repo の data の写しで、CLI が commit した .md を書く", () => {
  const ts = runTs("repo", repoData());
  //   Not vacuous: every kind of the roster wrote a file / 空振りでない: 名簿の全種別が file を書いた
  assert.equal(Object.keys(ts.files).length, Object.keys(TD.kinds()).length - TD.missing().length);
  assert.ok(Object.keys(ts.files).length >= 8, `only ${Object.keys(ts.files).length} files / file が ${Object.keys(ts.files).length} 本だけ`);
  for (const [f, body] of Object.entries(ts.files)) assert.equal(body, readFileSync(join(DATA, f), "utf-8"), `${f} differs / ${f} が違う`);
  assert.match(ts.out, new RegExp(`${Object.keys(ts.files).length} 種を書き出した`));
});

test("the CLI matches what Python wrote on the made-up data that reaches the corners / 隅に届く作り物の data で、CLI が Python 版の書いたものと一致する", () => {
  const ts = runTs("fix", FIX);
  const py = pyFix();
  assert.equal(ts.out, py.out, "the printed lines differ / 印字が違う");
  assert.deepEqual(Object.keys(ts.files), Object.keys(py.files), "the written files differ / 書いた file が違う");
  for (const f of Object.keys(py.files)) assert.equal(ts.files[f], py.files[f], `${f} differs / ${f} が違う`);
  assert.deepEqual(Object.keys(ts.files), ["alpha.md", "beta.md"]);
  assert.match(ts.out, /まだ出していない 1種\*\*: 丙（`gamma.json`）/);
  //   The corners were reached: E2 before E10, and the refs column is as wide as Python's repr of the longest list
  //   隅に届いた: E2 が E10 の前、refs の欄の幅は最長の list の Python の repr と同じ
  const a = ts.files["alpha.md"];
  assert.ok(a.indexOf("\nE2 ") < a.indexOf("\nE10 "), "E2 must come before E10 / E2 が E10 の前");
  //   Python's str(["T-1", ZW9]) is ['T-1', 'Z​9'], 19 characters / Python の str(["T-1", ZW9]) は 19 字
  assert.ok(a.includes("refs" + " ".repeat(19 - 4) + "  n"), "refs width / refs の幅");
  assert.ok(ts.files["beta.md"].includes("- **by** … `x.py` 理由 ／ `y` 二"), "dict cell / 辞書の欄");
});

test("render() equals the .md files in the repository / render() が repo の .md と一致する", () => {
  let n = 0;
  for (const [k, v] of Object.entries(TD.kinds())) {
    if (TD.missing().includes(k)) continue;
    assert.equal(TD.render(k), readFileSync(join(DATA, v.file.slice(0, -5) + ".md"), "utf-8"), `${k} の生成物`);
    n++;
  }
  assert.ok(n >= 8);
});

test("the repository's data has none of the shapes where JS and Python read JSON differently / repo の data に、JS と Python で読みが分かれる形が無い", () => {
  //   JSON.parse puts integer-like keys first; a non-integer number prints differently (1.0 / 1) / JSON.parse は整数のような鍵を先頭に
  //   並べ替える。整数でない数は印字が違う（1.0 と 1）
  const bad: string[] = [];
  const walk = (v: unknown, at: string): void => {
    if (typeof v === "number" && !Number.isSafeInteger(v)) bad.push(`${at}: ${v}`);
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
      if (!Array.isArray(v) && /^(0|[1-9]\d*)$/.test(k)) bad.push(`${at}: key ${k}`);
      walk(x, `${at}/${k}`);
    }
  };
  for (const [f, body] of Object.entries(repoData())) {
    walk(JSON.parse(body), f);
    //   1.0 and 1e3 are integers once read; look at the text too / 1.0・1e3 は読むと整数になるので字面も見る
    for (const m of body.matchAll(/:\s*(-?\d+(?:\.\d+|[eE][+-]?\d+)[^,}\]\s]*)/g)) bad.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test("the repository's data: every sequence number is whole and no required column is empty / repo の data: 通番に欠番なし、必須の欄に空なし", () => {
  for (const k of Object.keys(TD.kinds())) {
    if (TD.missing().includes(k)) continue;
    assert.deepEqual(TD.gaps(k), [], `${k} gaps`);
    assert.deepEqual(TD.holes(k), [], `${k} holes`);
    assert.equal(TD.ids(k).length, Object.keys(TD.load(k)).length);
  }
});

// ---- unit tests on the made-up data (not reachable through the CLI) / 作り物の data の単体の試験（CLI では届かない）----
const fixTree = tree("unit", "topology_data.mts", FIX);
const F: typeof TD = await import(pathToFileURL(join(fixTree, "scripts", "topology_data.mts")).href);

test("kinds / load / why / get / missing", () => {
  assert.deepEqual(Object.keys(F.kinds()), ["alpha", "beta", "gamma"]);
  assert.deepEqual(Object.keys(F.load("alpha")), ["E10", "E2", "E1", "E4", "E2b"]);
  assert.deepEqual(F.why("alpha"), ["甲の why", "**二**"]);
  assert.deepEqual(F.why("beta"), []);
  assert.equal(F.get("alpha", "E1")?.name, "a\"b'c");
  assert.equal(F.get("alpha", "E99"), null);
  assert.deepEqual(F.missing(), ["gamma"]);
  assert.throws(() => F.load("zzz"), /名簿に無い種別: zzz（在るのは \['alpha', 'beta', 'gamma'\]）/);
});

test("ids: number order, prefix dropped for the key / ids: 番号の順、鍵では接頭辞を外す", () => {
  assert.deepEqual(F.ids("alpha"), ["E1", "E2", "E2b", "E4", "E10"]);
  assert.deepEqual(F.ids("beta"), ["I-9", "I-10", "T-1", "T-2"]);
});

test("gaps: only for a kind with a prefix / gaps: 接頭辞を持つ種別だけ", () => {
  assert.deepEqual(F.gaps("alpha"), [3, 5, 6, 7, 8, 9]);
  assert.deepEqual(F.gaps("beta"), []);
});

test("holes: '', — and - are empty after strip; − (U+2212) passes / holes: 外側の空白を除いて ''・—・- は空、−（U+2212）は通る", () => {
  assert.deepEqual(F.holes("alpha"), [["E2", "when"], ["E4", "when"]]);
  assert.deepEqual(F.holes("beta"), [["I-10", "note"], ["T-1", "note"]]);
});

test("cross: a string or a list, sorted like Python tuples / cross: 文字列でも list でも、Python の tuple の順", () => {
  assert.deepEqual(F.cross("alpha", "beta", "refs"), [["E1", "a\\b"], ["E10", ZW9]]);
  assert.deepEqual(F.cross("alpha", "beta", "nothing"), []);
});

test("docs / doc_rel / doc_path", () => {
  assert.deepEqual(Object.keys(F.docs()), ["T-1", "T-2", "I-10", "I-9"]);
  assert.equal(F.doc_rel("T-1"), "docs/a.md");
  assert.equal(F.docRel, F.doc_rel);
  assert.equal(F.doc_path("T-1", "/r"), "/r/docs/a.md");
  assert.equal(F.doc_path("T-1", "/r/"), "/r/docs/a.md");
  assert.equal(F.doc_path("T-2", "/r"), "/abs/b.md");
  //   Three folders above scripts/ of the copy. node gives the module's real path (/var → /private/var); Python's abspath keeps links
  //   写しの scripts/ の 3 つ上。node は module の実の道を渡す（/var → /private/var）。Python の abspath は link を解かない
  assert.equal(F.doc_path("T-1"), join(dirname(dirname(realpathSync(fixTree))), "docs/a.md"));
  assert.equal(F.doc_path("T-1", ""), F.doc_path("T-1"));
  assert.throws(() => F.doc_rel("nope"), /登録簿に無い: nope（在るのは \['I-10', 'I-9', 'T-1', 'T-2'\]）/);
  //   The repository's register: the root is three folders above scripts/ / repo の登録簿: 根は scripts/ の 3 つ上
  const first = Object.keys(TD.docs())[0];
  assert.equal(TD.doc_path(first), join(RATCHET, "..", "..", TD.doc_rel(first)));
});

test("_CACHE: a fake put in place of a file is read, and taking it out reads the file again / _CACHE: 偽物を置けば読み、外せば file を読み直す", () => {
  const orig = F._CACHE.get("alpha.json") ?? F._read("alpha.json");
  const fake = structuredClone(orig);
  fake.E1.name = "";
  F._CACHE.set("alpha.json", fake);
  try { assert.deepEqual(F.holes("alpha")[0], ["E1", "name"]); }
  finally { F._CACHE.delete("alpha.json"); }
  assert.deepEqual(F.holes("alpha"), [["E2", "when"], ["E4", "when"]]);
});

test("pyStr / pyRepr give Python's str() and repr() / pyStr・pyRepr は Python の str()・repr() と同じ", () => {
  //   The answers were taken from Python 3.14 once and written here / 答えは Python 3.14 から一度取ってここに書いた
  assert.equal(F.pyRepr("a\"b'c"), String.raw`'a"b\'c'`);
  assert.equal(F.pyRepr("two 'quoted'"), `"two 'quoted'"`);
  assert.equal(F.pyRepr(ZW9), ZW9_REPR);
  assert.equal(F.pyStr(["T-1", ZW9]), "['T-1', " + ZW9_REPR + "]");
  assert.equal(F.pyStr(["T-2", "a\\b"]), String.raw`['T-2', 'a\\b']`);
  assert.equal(F.pyStr([]), "[]");
  assert.equal(F.pyStr({ "x.py": "理由", n: 3, t: true, z: null }), "{'x.py': '理由', 'n': 3, 't': True, 'z': None}");
  //   tab, newline, DEL, NO-BREAK SPACE, IDEOGRAPHIC SPACE (Zs), an emoji (printable), LANGUAGE TAG (Cf)
  const odd = "tab" + String.fromCodePoint(9) + "nl" + String.fromCodePoint(10, 0x7f, 0xa0, 0x3000, 0x1f600, 0xe0001);
  const oddRepr = "'tab" + BS + "tnl" + BS + "n" + BS + "x7f" + BS + "xa0" + BS + "u3000" + String.fromCodePoint(0x1f600) + BS + "U000e0001'";
  assert.equal(F.pyRepr(odd), oddRepr);
  assert.equal(F._w("全角ＡＢ😀a"), 11);
  assert.equal(F._cell(["a", "b"]), "a・b");
  assert.throws(() => F._cell(["a", 1]), /expected str instance/);
});
