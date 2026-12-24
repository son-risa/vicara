// Tests of scripts/typed_count.mts: how often a form of command was typed / 命令の書き方が打たれた回数を数える道具の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = join(dirname(dirname(fileURLToPath(import.meta.url))), "scripts", "typed_count.mts");
const FORM = { name: "xargs sed", re: "xargs[^\\n;|]*sed -i", example: "ls | xargs sed -i s/a/b/ f" };
const call = (id: string, command: string, ageDays = 1): string => JSON.stringify({ timestamp: new Date(Date.now() - ageDays * 86400_000).toISOString(),
  message: { content: [{ type: "tool_use", id, name: "Bash", input: { command } }] } });

/** Runs the tool on made records. `far` = the records of the machine that the stand-in ssh reaches; null = it does not answer /
 *  作った記録に道具を当てる。`far` は代わりの ssh が届く PC の記録。null なら答えない */
function go(talks: Record<string, string[]>, forms: unknown = [FORM], args: string[] = [], far?: Record<string, string[]> | null): { rc: number | null; out: string } {
  const d = mkdtempSync(join(tmpdir(), "typed-test-"));
  const put = (dir: string, t: Record<string, string[]>): void => { mkdirSync(dir, { recursive: true }); for (const [n, rows] of Object.entries(t)) writeFileSync(join(dir, n), rows.join("\n") + "\n"); };
  try {
    put(join(d, "near", "p"), talks);
    if (far) put(join(d, "far", ".claude", "projects", "p"), far);
    mkdirSync(join(d, "bin"));
    writeFileSync(join(d, "bin", "ssh"), far ? `#!/bin/sh\nHOME='${join(d, "far")}' exec '${process.execPath}' --input-type=module-typescript -\n` : "#!/bin/sh\necho 'no route' >&2\nexit 255\n");
    chmodSync(join(d, "bin", "ssh"), 0o755);
    writeFileSync(join(d, "forms.json"), JSON.stringify(forms));
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: join(d, "bin") + delimiter + process.env.PATH };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, [TOOL, join(d, "forms.json"), "--projects", join(d, "near"), ...args], { env, encoding: "utf-8" });
    return { rc: r.status, out: r.stdout + r.stderr };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
const T = "ls | xargs sed -i s/a/b/ f";

test("typed_count: 打った回と、引用や heredoc の中だけの回を分けて数え、同じ呼びの写しと窓より前の呼びは数えない", () => {
  const r = go({ "a.jsonl": [call("1", T), call("2", `echo '${T}'`), call("3", `cat > f <<'EOF'\n${T} \\\nEOF`), call("4", "ls"), call("5", T, 40)], "b.jsonl": [call("1", T), call("6", `cd x && ${T}`)] });
  assert.equal(r.rc, 0, r.out);
  assert.ok(r.out.includes("| xargs sed | 2 | 2 | 2 |"), r.out);
  assert.ok(r.out.includes("命令 5 本"), r.out);
});

test("typed_count: 打った回が 0 で引用の中に在れば、開く記録を名指し、命令の文は出さない", () => {
  const r = go({ "a.jsonl": [...["5", "6", "7", "8"].map((n) => call(`call-${n}`, `echo '${T}'`)), call("call-9", `bash -c "${T}"`)] });
  assert.ok(r.out.includes("| xargs sed | 0 | 0 | 5 |"), r.out);
  for (const n of ["5", "6", "7", "8", "9"]) assert.ok(r.out.includes(`a.jsonl call-${n}`), r.out);
  assert.ok(!r.out.includes("s/a/b/"), r.out);
});

test("typed_count: 行を継いだ命令と、引数だけを引用で囲んだ命令も、打った回に数える", () => {
  const r = go({ "a.jsonl": [call("1", "ls | xargs \\\nsed -i s/a/b/ f"), call("2", "ls | xargs sed \\\n    -i s/a/b/ f"), call("3", 'cp /tmp/a "$PWD/TODO.md"'), call("4", "echo 'cp a TODO.md'")] },
    [FORM, { name: "cp TODO", re: "\\bcp [^\\n;|]*TODO\\.md", example: "cp a TODO.md" }]);
  assert.ok(r.out.includes("| xargs sed | 2 | 1 | 0 |"), r.out);
  assert.ok(r.out.includes("| cp TODO | 1 | 1 | 1 |"), r.out);
});

test("typed_count: 継ぎそのものの形と、引用の中に区切りの字が在る命令も、打った回に数える", () => {
  const r = go({ "a.jsonl": [call("1", "rm \\\n -rf d"), call("2", `sed -i '' 's|a|b|' "$PWD/TODO.md"`), call("3", `python3 -c 'a\nb' "$PWD/TODO.md"`)] },
    [{ name: "split rm", re: "\\brm\\s*\\\\\\n\\s*-rf", example: "rm \\\n -rf d" }, { name: "sed TODO", re: "\\bsed -i[^\\n;|]*TODO\\.md", example: "sed -i '' s/a/b/ TODO.md" },
      { name: "py TODO", re: "\\bpython3 -c[^\\n;|]*TODO\\.md", example: "python3 -c 1 TODO.md" }]);
  for (const n of ["split rm", "sed TODO", "py TODO"]) assert.ok(r.out.includes(`| ${n} | 1 | 1 | 0 |`), r.out);
});

test("typed_count: 註の中や、逃がし字の後ろの引用符は、引用を開かない", () => {
  const r = go({ "a.jsonl": [call("1", `# don't\n${T}\necho 'z'`), call("2", `echo it\\'s; ${T}; echo 'z'`), call("3", `echo $'it\\'s'; ${T}; echo 'z'`), call("4", `ls # ${T}`), call("5", `pwd # ${T}`)] });
  assert.ok(r.out.includes("| xargs sed | 3 | 1 | 2 |"), r.out);
});

test("typed_count: 引用の組を読み違えうる命令は、黙って 0 回と言わず、開く記録を名指す", () => {
  const forms = [{ name: "sed odd", re: "\\bsed -i[^\\n;|<>()]*TODO\\.md", example: "sed -i '' s/a/b/ TODO.md" }];
  const odd = go({ "a.jsonl": [call("odd-1", `echo "$(echo "a'b")"; echo "\nsed -i s/a/b/ <(echo) TODO.md`)] }, forms);
  assert.ok(odd.out.includes("| sed odd | 0 | 0 | 1 |") && odd.out.includes("a.jsonl odd-1"), odd.out);       // 0 is never said silently / 黙って 0 回と言わない
  //   Words of separate commands do not join when every quote has its pair / 引用符に余りが無ければ、別々の命令の語はつながない
  const even = go({ "a.jsonl": [call("even-1", "sed -i s/a/b/ f; git status; cat TODO.md"), call("even-2", "sed -i 's/a/b/' f; cat TODO.md")] }, forms);
  assert.ok(even.out.includes("| sed odd | 0 | 0 | 0 |"), even.out);
});

test("typed_count: 別の PC の分も足す", () => {
  const r = go({ "a.jsonl": [call("1", "ls")] }, [FORM], ["--host", "other"], { "c.jsonl": [call("7", T)] });
  assert.equal(r.rc, 0, r.out);
  assert.ok(r.out.includes("| xargs sed | 1 | 1 | 0 |"), r.out);
  assert.ok(r.out.includes("other: "), r.out);
});

test("typed_count: 数えられなかったときは、0 回と言わずに rc 2 で終わる", () => {
  const some = { "a.jsonl": [call("1", "ls")] };
  for (const [why, r] of [
    ["自分の例に当たらない", go(some, [{ ...FORM, re: "xargz" }])],
    ["example のどれかが無い", go(some, [{ name: "x", re: "x" }])],
    ["形が 1 つも無い", go(some, [])],
    ["命令が 1 本も読めない", go({ "a.jsonl": ["{}"] })],
    ["other で数えられない", go(some, [FORM], ["--host", "other"], null)],
    ["other で命令が 1 本も読めない", go(some, [FORM], ["--host", "other"], { "c.jsonl": ["{}"] })],
  ] as const) {
    assert.equal(r.rc, 2, `${why}: ${r.out}`);
    assert.ok(r.out.includes(why), r.out);
    assert.ok(!r.out.includes("| 打った |"), r.out);
  }
});
