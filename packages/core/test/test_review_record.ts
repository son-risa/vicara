// review-record.ts: the record is written in one command, its fields checked first, and the round printed after.
// review-record.ts: 記録を 1 命令で書く。先に欄を確かめ、後で巡を出す。
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contentKey } from "../src/content-key.ts";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "review-record.ts");

test("記録を 1 命令で: --findings か --none の片方が要る・汚れた木は断る・書いた鍵は中身の鍵・同じ鍵は --replace なしで上書きしない・誤った指摘は書かない・follows で 2 巡目", () => {
  const d = mkdtempSync(join(tmpdir(), "vicara-rec-"));
  try {
    const g = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
    execFileSync("git", ["init", "-q", "-b", "main", d]);
    writeFileSync(join(d, "a.ts"), "export const a = 1;\n"); g("add", "-A"); g("commit", "-q", "-m", "base");
    g("checkout", "-q", "-b", "fix");
    writeFileSync(join(d, "a.ts"), "export const a = 1;\nexport const b = 2;\n"); g("commit", "-qam", "add b");
    const rd = join(d, ".rec");
    const env = { ...process.env, MAYNAE_REVIEW_DIR: rd, MAYNAE_LANG: "en" };
    const run = (...a: string[]) => spawnSync(process.execPath, [BIN, "--repo", d, "--base", "main", "--by", "t", ...a], { encoding: "utf8", env });

    const neither = run("--inputs", "the diff");
    assert.equal(neither.status, 1);
    assert.match(neither.stderr, /exactly one of --findings/);
    assert.equal(run("--inputs", "the diff", "--none", "--findings", "x.json").status, 1);
    assert.equal(run("--none").status, 1, "--inputs is required");

    writeFileSync(join(d, "a.ts"), "dirty\n");
    const dirty = run("--inputs", "the diff", "--none");
    assert.equal(dirty.status, 1);
    assert.match(dirty.stderr, /uncommitted/);
    g("checkout", "--", "a.ts");

    const key = contentKey(d)!;
    const one = run("--inputs", "the diff", "--none", "--session", "s1");
    assert.equal(one.status, 0, one.stderr);
    const rec = JSON.parse(readFileSync(join(rd, `${key}.json`), "utf8"));
    assert.deepEqual([rec.key, rec.sha, rec.scope.files, rec.findings, rec.by, rec.session], [key, g("rev-parse", "HEAD"), ["a.ts"], [], "t", "s1"]);
    assert.equal(rec.base, g("merge-base", "main", "HEAD"));
    assert.match(one.stdout, /round 1 \/ findings 0/);

    const again = run("--inputs", "the diff", "--none");
    assert.equal(again.status, 1);
    assert.match(again.stderr, /already sits/);

    const bad = join(d, "..", `bad-${Date.now()}.json`);
    writeFileSync(bad, JSON.stringify([{ id: "f1", file: "a.ts", find: "nowhere", kind: "repair", evidence: "x" }]));
    const wrong = run("--inputs", "the diff", "--findings", bad, "--replace");
    assert.equal(wrong.status, 1);
    assert.match(wrong.stdout + wrong.stderr, /exactly 1 line/);
    assert.deepEqual(JSON.parse(readFileSync(join(rd, `${key}.json`), "utf8")).findings, [], "a wrong record is not written over the old one");

    const good = join(d, "..", `good-${Date.now()}.json`);
    writeFileSync(good, JSON.stringify([{ id: "f1", file: "a.ts", find: "export const b = 2;", kind: "unpinned", evidence: "no test reads b" }]));
    assert.equal(run("--inputs", "the diff", "--findings", good, "--replace").status, 0);

    writeFileSync(join(d, "a.ts"), "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n"); g("commit", "-qam", "pin b");
    const two = run("--inputs", "the fix", "--none", "--follows", `${key}:f1`);
    assert.equal(two.status, 0, two.stderr);
    assert.match(two.stdout, /round 2/);
    const k2 = contentKey(d)!;
    assert.deepEqual(JSON.parse(readFileSync(join(rd, `${k2}.json`), "utf8")).follows, [{ key, finding: "f1" }]);
    assert.equal(run("--inputs", "the fix", "--none", "--follows", "nokey:f1", "--replace").status, 1, "a follow to no record is refused");
    assert.ok(existsSync(join(rd, `${k2}.json`)));
    rmSync(bad); rmSync(good);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
