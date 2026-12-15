// The pseudonym that import_usage puts in place of a person's address is a keyed HMAC (2026-12-10, rust-idp's report and the owner's OK).
// Before, it was an unkeyed sha256: anyone holding a list of candidate addresses could compute it and find whose row it was.
// 取り込みの道具が人のアドレスの代わりに置く仮名は、鍵付きの HMAC（2026-12-10、rust-idp の指摘とオーナーの了承）。
// それまでは鍵なしの sha256 で、アドレスの候補の一覧を持つ人なら同じ計算で誰の行かが分かった。
//
//   node --test plugins/vicara/tests/test_import_pseudonym.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = join(import.meta.dirname, "..", "skills", "ratchet-tools", "scripts", "import_usage.mts");

/** Pseudonymize `value` in a child process with MAYNAE_STATE_DIR = `state` (the key is cached per process) / 子の過程で仮名にする */
function pseudo(state: string, value: string): string {
  const code = `import(${JSON.stringify("file://" + SCRIPT)}).then((m) => console.log(m.pseudonymize(process.argv[1])))`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code, value], { encoding: "utf-8", env: { ...process.env, MAYNAE_STATE_DIR: state } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test("**仮名は鍵付き: アドレスを知っていても、鍵なしの sha256 では突き合わせられない**。同じ鍵なら同じ人は同じ仮名（数えられる）", () => {
  const s = mkdtempSync(join(tmpdir(), "pseudo-"));
  try {
    const addr = "someone@example.com";
    const a = pseudo(s, addr);
    assert.match(a, /^p_[0-9a-f]{12}$/);
    const unkeyed = "p_" + createHash("sha256").update(addr, "utf-8").digest("hex").slice(0, 12);
    assert.notEqual(a, unkeyed, "鍵なしの sha256 と同じなら、候補の一覧から元の人に戻せる");
    assert.equal(pseudo(s, addr), a, "同じ鍵なら同じ人は同じ仮名");
    assert.notEqual(pseudo(s, "other@example.com"), a, "別の人は別の仮名");
    const key = join(s, "send-salt");
    assert.equal(statSync(key).mode & 0o777, 0o600, "初回に作る鍵は本人だけが読める");
    assert.match(readFileSync(key, "utf-8"), /^[0-9a-f]{64}$/, "32 byte の乱数を hex で");
    const t = mkdtempSync(join(tmpdir(), "pseudo-"));
    try {
      writeFileSync(join(t, "send-salt"), "f".repeat(64));
      const b = pseudo(t, addr);
      assert.notEqual(b, a, "鍵が違えば仮名も違う（鍵を持たない人は計算できない）");
      const h = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v, "utf-8").digest();
      assert.notEqual(b, "p_" + h("f".repeat(64), addr).toString("hex").slice(0, 12), "塩をそのまま鍵にしない（監査ログの側と同じ鍵で計算しない）");
      const sub = h("f".repeat(64), "maynae/import_usage/pseudonym/v1");
      assert.equal(b, "p_" + h(sub, addr).toString("hex").slice(0, 12), "塩と目的の名前から作った子の鍵で計算する");
    } finally { rmSync(t, { recursive: true, force: true }); }
  } finally { rmSync(s, { recursive: true, force: true }); }
});
