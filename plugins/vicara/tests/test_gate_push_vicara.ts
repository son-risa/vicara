// push-guard (the vendored maynae gate): how the command is read before the push judgement. 2026-12-16: a Bash command that only wrote a
// test fragment with a heredoc (`cat > f <<'EOF'` … `EOF`) and ran it was stopped as a push, because the body held the test input
// `git -C <d> push public b`. The gate now drops heredoc bodies and quoted strings before it looks for the spelling of a push, except a
// string handed to `bash -c` / `sh -c` / `eval` and a body handed to a shell. Real pushes stay stopped: a bare push, one after `&&` or `;`,
// one wrapped in `bash -c`, one in a subshell and `git -C dir push`.
// Only pushTargets is called (it is exported for defer-guard and publish-guard). Its targets are null when the command is not a push.
// Nothing is written into this repository; the working folder is a temporary git repository.
// push-guard（取り込んだ maynae の門）: push を判じる前の命令の読み方。2026-12-16、heredoc（`cat > f <<'EOF'` … `EOF`）で試験の断片を書いて
// 走らせるだけの Bash の命令が、本文の試験の入力 `git -C <d> push public b` のせいで push として止まった。門は push の綴りを探す前に、
// heredoc の本文と引用符の中の文字列を外す。ただし `bash -c`・`sh -c`・`eval` に渡る文字列と、殻に渡る本文は外さない。本物の push は止まったまま:
// 素の push・`&&` や `;` の後の push・`bash -c` で包んだ push・サブシェルの中の push・`git -C dir push`。
// 呼ぶのは pushTargets だけ（defer-guard と publish-guard のために外へ出してある）。push でない命令では targets が null になる。
// このリポジトリには何も書かない。作業の folder は一時の git の repo。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "vendor", "maynae", "hooks", "push-guard.mts");
const { pushTargets } = await import(pathToFileURL(GATE).href);

const wk = realpathSync(mkdtempSync(join(tmpdir(), "pushg-wk-")));
after(() => rmSync(wk, { recursive: true, force: true }));
spawnSync("git", ["init", "-q", "-b", "work", wk]);

const P = "push";   // the word is kept apart so that this file's own text is not read as a push / この file の文が push と読まれないように語を分ける
const isPush = (cmd: string): boolean => pushTargets(cmd, wk).targets !== null;

// ---- Not a push: the words stand only as data / push でない: 語はデータとしてだけ在る ----
const DATA: [string, string][] = [
  ["heredoc の本文の文字列（12-16 に止まった形）",
    `cat > ${wk}/t.test.ts <<'EOF'\nconst cmd = "git -C /x ${P} public b";\nEOF\nnode --test ${wk}/t.test.ts`],
  ["heredoc の本文の素の行", `cat > ${wk}/note.md <<'EOF'\ngit ${P} origin main\nEOF`],
  ["heredoc の本文の -C の行（引用なし）", `cat > ${wk}/note.md <<EOF\ngit -C /x ${P} public b\nEOF\necho done`],
  ["cat <<EOF > f の形", `cat <<'EOF' > ${wk}/note.md\ngit -C /x ${P} public b\nEOF`],
  ["tee f <<EOF の形", `tee ${wk}/note.md <<'EOF'\ngit -C /x ${P} public b\nEOF`],
  ["tee -a f <<EOF の形", `tee -a ${wk}/note.md <<'EOF'\ngit -C /x ${P} public b\nEOF`],
  ["cat >> f <<EOF の形", `cat >> ${wk}/note.md <<'EOF'\ngit -C /x ${P} public b\nEOF`],
  ["git commit -F - の本文", `git commit -q -F - <<'EOF'\nfix: git -C /x ${P} public b was read\nEOF`],
  ["二重引用の中の文字列", `echo "git -C /x ${P} public b"`],
  ["一重引用の中の文字列", `grep -n 'git ${P}' ${wk}/note.md`],
  ["引用の中の区切りの後", `printf '%s\\n' "ok; git -C /x ${P} public b"`],
  ["commit の文の中", `git commit -q -m "fix: the gate read git ${P} in a heredoc"`],
];
for (const [name, cmd] of DATA) {
  test(`push-guard: **データの中の綴りは push でない**: ${name}`, () => {
    assert.equal(isPush(cmd), false, cmd);
  });
}

// ---- Real pushes stay stopped / 本物の push は止まったまま ----
const REAL: [string, string][] = [
  ["素の push", `git ${P} origin work`],
  ["&& の後", `echo ok && git ${P} origin work`],
  ["; の後", `echo ok; git ${P} origin work`],
  ["bash -c で包む", `bash -c 'git ${P} origin work'`],
  ["sh -c で包む（二重引用）", `sh -c "git ${P} origin work"`],
  ["前に命令が付いた bash -c", `timeout 9 bash -c 'git ${P} origin work'`],
  ["eval", `eval "git ${P} origin work"`],
  ["前に命令が付いた eval", `command eval "git ${P} origin work"`],
  ["閉じない引用の後", `echo don't && git ${P} origin work`],
  ["サブシェルの中", `(git ${P} origin work)`],
  ["git -C dir", `git -C ${wk} ${P} origin work`],
  ["heredoc を書いた後の push", `cat > ${wk}/n.md <<'EOF'\nhello\nEOF\ngit ${P} origin work`],
  ["殻に渡す heredoc の本文", `bash <<'EOF'\ngit ${P} origin work\nEOF`],
  ["cat の本文を道つきの殻へパイプ", `cat <<'EOF' | /bin/bash\ngit ${P} origin work\nEOF`],
  ["source /dev/stdin の本文", `source /dev/stdin <<'EOF'\ngit ${P} origin work\nEOF`],
  [". /dev/stdin の本文", `. /dev/stdin <<'EOF'\ngit ${P} origin work\nEOF`],
  ["python3 - の本文（os.system）", `python3 - <<'EOF'\nimport os\nos.system("git ${P} origin work")\nEOF`],
  ["cat の本文をプロセス置換の殻へ", `cat <<'EOF' > >(sh)\ngit ${P} origin work\nEOF`],
  ["tee の本文をプロセス置換の殻へ", `tee ${wk}/n.md <<'EOF' >(bash)\ngit ${P} origin work\nEOF`],
  ["行を継いだ次の行のプロセス置換（3 巡目の査読）", `cat <<'EOF' >\\\n>(sh)\ngit ${P} origin work\nEOF`],
  ["前の行から継いだ cat", `echo x | \\\ncat > ${wk}/n.md <<'EOF'\ngit ${P} origin work\nEOF`],
  ["file の名に $ を含む cat", `cat > $(echo ${wk}/n.md) <<'EOF'\ngit ${P} origin work\nEOF`],
  ["file に書かない cat の本文", `cat <<'EOF'\ngit ${P} origin work\nEOF`],
  ["file に書いて続けて走らせる cat", `cat > ${wk}/r.sh <<'EOF' && bash ${wk}/r.sh\ngit ${P} origin work\nEOF`],
  ["二重引用の中の $(…)", `echo "$(git ${P} origin work)"`],
  //   Only this form reaches the masking of a double-quoted `$(`: the steps do not read a push after `cd … &&` inside it (2026-12-21) /
  //   二重引用の `$(` を伏せない句に届くのはこの形だけ: 中の `cd … &&` の後の push は段が読まない（2026-12-21）
  ["二重引用の中の $(cd … && …)", `echo "$(cd ${wk} && git ${P} origin work)"`],
];
for (const [name, cmd] of REAL) {
  test(`push-guard: **本物の push は止まったまま**: ${name}`, () => {
    assert.equal(isPush(cmd), true, cmd);
  });
}

// ---- A string in quotes does not make the push unreadable: the branch named by the refspec is still judged (not the one checked out) /
//   引用の中の文字列で push が読めなくならない: refspec が名指す枝で判じる（今いる枝でなく）----
test("push-guard: **引用の中の綴りがあっても、refspec の宛先の枝で判じる**", () => {
  const cmd = `git ${P} origin work:rel; echo "git ${P} x"`;
  assert.deepEqual(pushTargets(cmd, wk).targets, [[wk, "rel"]], cmd);
});
