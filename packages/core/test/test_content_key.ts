// That the key computation gives the same answer as the other copies (review-recorder's, in TS since 2026-10-31; ci_local's, in TS since 2026-11-11).
// Pass the same input through both and check they match. If only one is fixed, review records are stored under a different key and the gate stops passing.
// 鍵の計算が、ほかの写し（review-recorder の写し。2026-10-31 から TS／ci_local の写し。2026-11-11 から TS）と同じ答えを出すこと。
// 同じ入力を両方に通して一致を見る。片方だけ直すと、査読の記録が別の鍵で置かれて門が通らなくなる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contentKey } from "../src/content-key.ts";
import { msg } from "../src/messages.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const BIN = join(HERE, "..", "bin", "content-key.ts");
const GATE = join(REPO, "plugins", "vicara", "vendor", "maynae", "hooks", "review-recorder.mts");

// Compute the key of the same tree with the other copies: review-recorder's and ci_local's (both TS, each in a child process, as they
// run). null is written "null"
// ほかの写しで同じ木の鍵を計算する: review-recorder の写しと ci_local の写し（どちらも TS。走るときと同じく子の process で）。
// null は "null" と書く
function otherKeys(root: string): string[] {
  const js = `import { contentKey } from ${JSON.stringify(pathToFileURL(GATE).href)}; console.log(String(contentKey(process.argv[1])));`;
  const g = spawnSync("node", ["--input-type=module", "-e", js, root], { encoding: "utf8" });
  assert.equal(g.status, 0, g.stderr);
  const CI = join(REPO, "plugins", "vicara", "scripts", "ci_local.mts");
  const cj = `import { contentKey } from ${JSON.stringify(pathToFileURL(CI).href)}; console.log(String(contentKey(process.argv[1])));`;
  const r = spawnSync("node", ["--input-type=module", "-e", cj, root], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.equal(r.status, 0, r.stderr);
  return [g.stdout.trim(), r.stdout.trim()];
}

function gitTree(files: Record<string, string>): string {
  const d = mkdtempSync(join(tmpdir(), "ratchet-ck-"));
  execFileSync("git", ["init", "-q", d]);
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(d, name)), { recursive: true });
    writeFileSync(join(d, name), body);
  }
  if (Object.keys(files).length) execFileSync("git", ["-C", d, "add", "-A"]);
  return d;
}

test("鍵の計算: 日本語の名前・入れ子・追跡中なのに消えた file を含む木で、ほかの写し 2 つと同じ鍵", () => {
  const d = gitTree({ "a.txt": "1\n", "文書/メモ.md": "中身\n", "gone.txt": "x" });
  try {
    rmSync(join(d, "gone.txt"));                      // tracked but no file on disk → push "?" ／ 追跡中なのに実体が無い → "?" を積む
    const ts = contentKey(d);
    assert.ok(ts && /^[0-9a-f]{64}$/.test(ts), String(ts));
    assert.deepEqual(otherKeys(d), [ts, ts]);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("鍵の計算: ratchet の木そのもので、ほかの写し 2 つと同じ鍵", () => {
  const ts = contentKey(REPO);
  assert.ok(ts);
  assert.deepEqual(otherKeys(REPO), [ts, ts]);
});

// The Python copy of ci_local (until 2026-11-11) lacked the one line "None if there are 0 tracked files" and gave the empty sha256 for an
// empty tree (found by this comparison, 2026-09-28). The TS ci_local calls this contentKey, so all three give null now
// Python の ci_local の写し（2026-11-11 まで）には「追跡下の file が 0 なら None」の 1 行が無く、空の木でも空の sha256 を出していた
// （2026-09-28、この比較で見つけた）。TS の ci_local はこの contentKey を呼ぶので、いまは 3 つとも null
test("鍵の計算: 追跡下の file が 0 の木と、git でない置き場では null（review-recorder も ci_local も null）", () => {
  const empty = gitTree({});
  const plain = mkdtempSync(join(tmpdir(), "ratchet-ck-plain-"));
  try {
    assert.equal(contentKey(empty), null);
    assert.equal(contentKey(plain), null);
    assert.deepEqual(otherKeys(empty), ["null", "null"]);
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(plain, { recursive: true, force: true });
  }
});

test("鍵のコマンド: 鍵を 1 行で出して rc 0、取れなければ rc 1 と理由", () => {
  const ok = spawnSync("node", [BIN, REPO], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, contentKey(REPO) + "\n");
  const plain = mkdtempSync(join(tmpdir(), "ratchet-ck-plain-"));
  try {
    const ng = spawnSync("node", [BIN, plain], { encoding: "utf8" });
    assert.equal(ng.status, 1);
    assert.equal(ng.stdout, "");
    assert.ok(ng.stderr.includes(msg("content_key.unavailable", { root: plain })), ng.stderr);
  } finally {
    rmSync(plain, { recursive: true, force: true });
  }
});

// Non-utf8 names: if the contents change, the key changes too (open the name as raw bytes; codereview review).
// macOS file systems cannot create a file with this name (EILSEQ), so this is checked only on platforms that can (Linux CI, etc.)
// utf8 でない名前: 中身が変われば鍵も変わること（名前を bytes のまま開く。codereview の査読）。
// macOS のファイルシステムはこの名前の file を作れない（EILSEQ）ので、作れる台（Linux の CI など）だけで確かめる
test("鍵の計算: utf8 でない名前の file でも、中身が変われば鍵が変わる（作れない台では飛ばす）", (t) => {
  const d = gitTree({});
  try {
    const bad = Buffer.concat([Buffer.from(join(d, "/")), Buffer.from([0x62, 0x61, 0x64, 0xff, 0x2e, 0x74])]);
    try {
      writeFileSync(bad, "one");
    } catch (e) {
      t.skip(`この台では utf8 でない名前を作れない（${(e as NodeJS.ErrnoException).code}）`);
      return;
    }
    execFileSync("git", ["-C", d, "add", "-A"]);
    const a = contentKey(d);
    writeFileSync(bad, "two");
    const b = contentKey(d);
    assert.ok(a && b && a !== b, `${a} / ${b}`);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
