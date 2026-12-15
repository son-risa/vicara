// Finds **syntax that passes only here** before pushing (moved from test_python_floor.py to TypeScript, P4 bundle 9, 2026-11-16; the same
// checks with the same names, the Python file was removed the same day). Runs with plain node; the syntax itself is still checked by the
// real Python 3.11, started as a child, as long as the tree has .py files.
// **手元だけ通る構文**を、押す前に見つける（test_python_floor.py を TypeScript に移した。P4 束 9、2026-11-16。検査も名前も同じ。Python の file は
// 同じ日に消した）。依存なしの node で走る。構文そのものは、木に .py が在る間は、本物の Python 3.11 を子で起こして通す。
//
// ## What happened (2026-08-18) / 何が起きたか
//
//   here   Python 3.14   passes / 手元 通る
//   CI     Python 3.11   **SyntaxError**
//
// Quotes of the same kind were nested inside an f-string with a line break: **PEP 701 (Python 3.12)** syntax, an error in 3.11.
// **CI caught it, but CI catches it after the push.**
// f-string の中で同じ引用符を入れ子にし、途中で改行していた。これは **PEP 701（Python 3.12）** の書き方で、3.11 では構文エラーになる。
// **CI が捕まえたが、CI が捕まえるのは押した後である。**
//
// ## What did not work / 効かなかった手
//
// `ast.parse(..., feature_version=(3, 11))` **passed it**: feature_version looks at only some features. **"0 found" meant nothing.**
// → **a check that is not shown to bite is not a check.**
// `ast.parse(..., feature_version=(3, 11))` を試したが、**通ってしまった。** **「0件」と出たが無意味だった。** → **噛むことを確かめないと、検査は検査にならない**
//
// ## What works / いま効く手
//
// **Run the syntax through the real 3.11.** Without `python3.11`, **fail**: skipping silently turns "fails" into "passes".
// **本物の 3.11 で構文を通す。** `python3.11` が無ければ**落とす。** 黙って飛ばすと「落ちたら通す」になる。
//
//   node --test plugins/vicara/tests/test_python_floor.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

//   The version CI uses; keep it equal to python-version in `.github/workflows/check-skills.yml` /
//   CI が使う版。`.github/workflows/check-skills.yml` の python-version と揃える
const FLOOR = "3.11";

//   **Find the root by its mark** (2026-09-16, when this test moved into ratchet in ②2b-2). `../../..` happens to be the root from both
//   `ops/skill-ops/tests/` and `plugins/vicara/tests/`; **the next move would silently sweep another place**. This test sweeps the
//   whole repository, so a wrong root silently changes the population /
//   **根は目印で探す。**（2026-09-16。②2b-2 でこの試験が ratchet へ移った）`../../..` は `ops/skill-ops/tests/` でも `plugins/vicara/tests/` でも
//   **たまたま**根になる。**次に動かしたら黙って別の場所を掃く。** この試験は**リポジトリ全体**を掃くので、根を外すと母集団が静かに変わる。
function repoRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(d, "ratchet.json"))) return d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  throw new Error("リポジトリの根が見つからない（`ratchet.json` が上に無い）");
}
const ROOT = repoRoot(dirname(fileURLToPath(import.meta.url)));

const floor = FLOOR.split(".").map(Number);
/** The Python to use: `python3` when it is the floor version or older (on CI it is the floor itself; asking for a named `python3.11`
 *  would not find it there), else `python3.11` on PATH, else "" /
 *  使う Python: `python3` が基準版以下ならそれ（**CI では基準版そのもので走っている**。名前つきの `python3.11` を要求すると CI 側で見つからず落ちる）、
 *  でなければ PATH の `python3.11`、無ければ "" */
function pickPython(): string {
  const v = spawnSync("python3", ["-c", "import sys; print('%d.%d' % sys.version_info[:2])"], { encoding: "utf-8" });
  if (v.status === 0) {
    const [a, b] = v.stdout.trim().split(".").map(Number);
    if (a < floor[0] || (a === floor[0] && b <= floor[1])) return "python3";
  }
  return spawnSync("sh", ["-c", `command -v python${FLOOR}`], { encoding: "utf-8" }).stdout.trim();
}
const have = pickPython();

test(`[移植] **Python ${FLOOR} で構文を通せる**（走っている版が ${FLOOR} 以下か、\`python${FLOOR}\` が在る）`, () => {
  assert.ok(have, `\`brew install python@${FLOOR}\` などで入れること。**黙って飛ばさない。** 飛ばすと「落ちたら通す」になる`);
});

//   Every *.py under the root, the way Python's glob('**/*.py', recursive=True) walked it: names starting with "." are not entered
//   (.git and the like), and node_modules / __pycache__ are left out /
//   根の下の *.py を全部。Python の glob('**/*.py', recursive=True) と同じ歩き方（"." で始まる名前には入らない）。node_modules・__pycache__ は外す
function pyFiles(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      if (n.startsWith(".")) continue;
      const p = join(d, n);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (n !== "node_modules" && n !== "__pycache__") walk(p); }
      else if (n.endsWith(".py")) out.push(p);
    }
  };
  walk(ROOT);
  return out.sort();
}

//   The compile script: py_compile each path, print "<path>: <last line of the error>" for each that fails /
//   構文を通す台本: 道ごとに py_compile し、落ちたものだけ「<道>: <誤りの最後の行>」を刷る
const SRC = [
  "import py_compile, sys, tempfile",
  "bad = []",
  "for p in sys.argv[1:]:",
  "    try:",
  "        py_compile.compile(p, cfile=tempfile.mktemp(), doraise=True)",
  "    except py_compile.PyCompileError as e:",
  "        bad.append(p + \": \" + str(e).splitlines()[-1][:90])",
  "print(\"\\n\".join(bad))",
  "",
].join("\n");

if (have) {
  const files = pyFiles();
  //   The floor of the population (2026-11-16, P4 bundle 9: it was "10 files or more"; the tree went down to 7 tracked .py files as
  //   Python is retired, so a count would only be lowered each time). Now: the walk is not empty, and every tracked .py
  //   (`git ls-files '*.py'`) is among the files walked. A broken walk that reads 0 or misses a tracked file is red /
  //   母集団の床（2026-11-16、P4 束 9: もとは「10 ファイル以上」。Python を退かせて追跡下の .py が 7 本になり、数の床は下げ続けるだけになる）。
  //   いまは: 走査が空でなく、追跡下の .py（`git ls-files '*.py'`）が全部、走査した中に在る。0 本を読む・追跡下を取りこぼす壊れ方は赤
  test(`[移植] 走査する対象がある（${files.length} ファイル）`, () => {
    const tracked = spawnSync("git", ["ls-files", "-z", "*.py"], { cwd: ROOT, encoding: "utf-8" });
    assert.equal(tracked.status, 0, "git ls-files が使えない（測れない）");
    const want = tracked.stdout.split("\0").filter(Boolean).map((f) => join(ROOT, f));
    const missing = want.filter((f) => !files.includes(f));
    //   2026-11-17 (P2's last step): vicara/send moved to TS and no tracked .py is left, so 0 walked is green only while git tracks 0
    //   too (test_python_budget.ts holds the tree to the budget's 0 row); the negative control below still shows the syntax check bites /
    //   vicara/send を TS に移して追跡下の .py が 0 本になった。走査 0 本が緑なのは追跡下も 0 本のときだけ（木を予算の 0 行に縛るのは
    //   test_python_budget.ts）。構文の検査が噛むことは下の陰性対照が今も見る
    assert.ok((want.length === 0 || files.length >= 1) && missing.length === 0, `走査 ${files.length} 本・追跡下 ${want.length} 本・取りこぼした追跡下の .py: ${JSON.stringify(missing.slice(0, 5))}`);
  });

  test(`[移植] **すべての .py が Python ${FLOOR} で構文を通る**`, () => {
    const r = spawnSync(have, ["-B", "-c", SRC, ...files], { encoding: "utf-8" });
    const bad = (r.stdout ?? "").trim().split("\n").filter(Boolean);
    assert.ok(r.status === 0 && bad.length === 0, bad.slice(0, 3).map((b) => b.replace(ROOT + "/", "")).join("; ") || (r.stderr ?? "").slice(-200));
  });

  //   **Confirm on the spot that this check bites.** The `feature_version` version did not bite / **この検査が噛むことを、その場で確かめる。**
  test("[移植] **この検査は、実際に 3.12 以降の構文を捕まえる**（f-string の入れ子引用符 + 改行）", () => {
    const d = mkdtempSync(join(tmpdir(), "ratchet-pyfloor-"));
    try {
      const probe = join(d, "probe.py");
      writeFileSync(probe, 'x = {"a": [1]}\nt = f"{\',\'.join(str(v)\n                for v in x["a"])}"\n', "utf-8");
      const r2 = spawnSync(have, ["-B", "-c", SRC, probe], { encoding: "utf-8" });
      assert.ok((r2.stdout ?? "").trim(), `捕まえられなかった。**検査が検査になっていない**（${relative(d, probe)}）`);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
}
