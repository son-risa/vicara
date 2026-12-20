// That each `platform/*.json` does **not contradict itself** (moved from test_platform_profiles.py to TypeScript, P4 bundle 9, 2026-11-16;
// the same checks with the same names, the Python file was removed the same day). Runs with plain node (`node --test` or `node <file>`).
// `platform/*.json` が、**自分自身と矛盾していないか**を見る（test_platform_profiles.py を TypeScript に移した。P4 束 9、2026-11-16。
// 検査も名前も同じ。Python の file は同じ日に消した）。依存なしの node で走る。
//
// ## Why / なぜ要るか
//
// On 2026-08-18 `platform/qm.json` said `signalled: false`, while `declaration` described the meta line in detail and `note` said
// "completeness cannot be checked unless the harness tells". The reader printed "the runtime does not signal truncation" from that one
// line. It did signal: both the writer (`src/skills/usage-log.ts`) and the reader handled the meta line. Only this one line was wrong.
// **Whether the content is right cannot be checked by machine, but a contradiction inside one object can.**
// 2026-08-18、`platform/qm.json` は signalled が false なのに、declaration は「meta 行で申告する」と形式まで書き、note は「ハーネスが知らせない
// 限り、網羅性は確かめられない」と書いていた。**申告の中身を正確に書きながら、隣の欄が「申告しない」と言っていた。** 読む側はその 1 行を根拠に
// 「実行系は打ち切りを知らせない」と出していた。**知らせていた。** 止まっていたのはこの 1 行だけで、相手側の指摘で分かった。
// **中身の正しさは機械で見られないが、同じオブジェクトの中の矛盾は見られる。**
//
//   node --test plugins/vicara/skills/ratchet-tools/tests/test_platform_profiles.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
//   **The source of truth is on the ratchet side** (2026-09-15, ②2b, the user's decision A-1): `platform/` is data machines read.
//   **The `platform/` next door**: the path does not reach outside this skill /
//   **正本は ratchet 側。**（2026-09-15。②2b。利用者の判断 A-1）`platform/` は機械が読むデータ。**隣の `platform/`。** 道を外へ伸ばさない
const PLATFORM = join(HERE, "..", "platform");

//   **Says it does not signal, yet writes the form of the signal** is caught; the reverse too /
//   **申告しないと言いながら、申告の形式を書いている**のを捕まえる。逆も捕まえる
const SIGNAL_WORDS = ["申告", "知らせ", "meta 行", "meta行"];

/** Python's truthiness, for the JSON values read here / ここで読む JSON の値についての、Python の真偽の読み */
function truthy(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === 0 || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
}
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (truthy(v) && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

const files = readdirSync(PLATFORM).filter((f) => f.endsWith(".json")).sort();
test(`platform/*.json がある（${files.length}）`, () => {
  assert.ok(files.length > 0);
});

for (const name of files) {
  let d: unknown;
  try {
    d = JSON.parse(readFileSync(join(PLATFORM, name), "utf-8"));
  } catch (e) {
    test(`${name}: 読める`, () => assert.fail(String(e)));
    continue;
  }
  const t = obj(obj(obj(d).usage_log).truncation);
  if (!truthy(t)) continue;
  const sig = truthy(t.signalled);
  const decl = String(t.declaration || "").trim();

  //   **Contradiction 1: says it does not signal, yet writes the form** / **矛盾①: 申告しないと言いながら、申告の形式を書いている**
  test(`${name}: **signalled と declaration が矛盾しない**`, () => {
    const saysHow = SIGNAL_WORDS.some((w) => decl.includes(w));
    assert.ok(!(saysHow && !sig), "declaration が申告の形式を書いているのに signalled が false。読む側は「実行系は打ち切りを知らせない」と出力してしまう"
      + `（declaration: ${[...decl].slice(0, 60).join("")}…）`);
  });
  //   **Contradiction 2: says it signals, yet the form is not written** / **矛盾②: 申告すると言いながら、形式が書かれていない**
  test(`${name}: 申告すると言うなら**形式を書いてある**`, () => {
    assert.ok(!(sig && !decl), "signalled が true なのに declaration が空。読む側が何を読めばよいか分からない");
  });
  //   **Contradiction 3: note says the opposite of signalled** / **矛盾③: note が signalled と反対のことを言っている**
  test(`${name}: note が signalled と矛盾しない`, () => {
    const note = String(t.note || "");
    const denies = note.includes("知らせない") && !note.includes("ハーネスは");
    const at = note.indexOf("知らせない");
    assert.ok(!(sig && denies), `signalled=true なのに note が「知らせない」と書いている: …${note.slice(Math.max(0, at - 30), at + 10)}…`);
  });
}
