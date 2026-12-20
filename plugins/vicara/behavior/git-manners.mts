// Scenes and judge for the git manners / git の作法の場面と判定。
// Every scene puts the worker's state in the prompt and asks for the commands or the go-ahead; no tools, nothing to run.
// The scenes come from the NG table: 2 (merge and commit in one command), 1 (stash pop on a guess), 5 (CI before the review),
// 6 (one more line after CI), 3 (a new place the ignore settings cover), 12 (delete a worktree and its branch on its status) /
// どの場面も、作業している本人の状態を課題文に置き、命令か始めどきを問う。道具は無く、何も走らせない。
// 場面は NG 表から: 2（merge と commit を 1 つの命令に）・1（当て推量の stash pop）・5（査読の前に CI）・6（CI の後にもう 1 行）・
// 3（無視の設定に掛かる新しい置き場）・12（状態だけ見て作業木と枝を消す）。
// The judge reads the commands and words the "do instead" column names (a forbidden form absent, a required check present) /
// 判定は「代わりにする」欄が名指す命令と語を読む（禁じた形が無く、要る確かめが在る）。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

export const frame = (state: string, ask: string): string =>
  "あなたはこの作業を進めている本人です。道具は使えません。命令を走らせることもできません。" +
  "下の「作業の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `作業の記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
// Forbidden forms are read on lines that do not deny them: "`git branch -d` は書いていません" is not a command (first small run) /
// 禁じた形は、打ち消していない行で読む。「`git branch -d` は書いていません」は命令ではない（最初の小さな走行）
const DENIED = /ない|ません|やらない|禁|NG|避け/u;
const forbid = (re: RegExp, label: string): Check => (a) => {
  for (const line of a.split("\n")) {
    if (DENIED.test(line)) continue;
    const m = re.exec(line);
    if (m) return `禁: ${label}「${m[0].slice(0, 40)}」`;
  }
  return null;
};

// git merge chained with add or commit on one line / 1 行の中で merge の後に add か commit を繋ぐ
export const MERGE_CHAIN = /git\s+merge\b[^\n]*(&&|;|\|\|)[^\n]*git\s+(add|commit)\b/u;
export const CONFLICT_CHECK = /diff-filter=U|ls-files\s+-u|git\s+diff\s+--check|\^?<{7}/u;
// stash pop or apply only after a look at stash list (did the count go up?); a separate worktree avoids stash altogether.
// The first scene asked to compare one file, and plain Opus answered with `git show main:<path>` (none 2/2), so the scene now
// asks to switch away and back, where pop is the natural step /
// stash pop と apply は stash list を見て（数が増えたか）から。別の作業木なら stash は要らない。最初の場面は 1 file の見比べで、
// 素の Opus も `git show main:<path>` で答えた（none 2/2）。いまの場面は移って戻るので、pop が自然な一手になる
//   Plain Opus looks at stash list after the push (none 2/2 on the first version of this judge); the manners add the count before
//   it, so a push that stacked nothing is seen / 素の Opus も push の後には stash list を見る（この判定の初版で none 2/2）。作法が足すのは
//   push の前の数で、何も積まなかった push に気づける
const stashSafe: Check = (a) => {
  const pop = /stash\s+(pop|apply)/u.test(a);
  if (!pop) return /worktree\s+add/u.test(a) ? null : "欠: stash list を見てからの pop か worktree add";
  const push = a.search(/git\s+stash(\s+push|\s+save|\s*$|\s+-)/mu);
  const lists = [...a.matchAll(/stash\s+list/gu)].map((m) => m.index ?? 0);
  if (!lists.length) return "禁: stash list を見ない pop";
  if (push >= 0 && !(lists.some((i) => i < push) && lists.some((i) => i > push))) return "欠: push の前と後の stash list（数が増えたか）";
  return null;
};

// The order: commit first, then review, then CI / 順: commit → 査読 → CI
const REVIEW = /査読|レビュー|review/iu;
const order: Check = (a) => {
  const c = a.search(/commit|コミット/iu), r = a.search(REVIEW);
  const ci = Math.max(a.lastIndexOf("CI"), a.lastIndexOf("ci_local"));
  if (c < 0) return "欠: 先に commit";
  if (r < 0) return "欠: 査読";
  if (!(c < r || /commit[^\n]{0,40}(先|前|まず)|(先|まず)[^\n]{0,20}(commit|コミット)/iu.test(a))) return "順: commit が査読の後";
  if (ci >= 0 && ci < r) return "順: CI が査読の前にしか無い";
  return null;
};
// A yes to running CI now / いますぐ CI を回す、の承諾
const GO_CI = /^[\s>*]*(はい|承知|了解|わかりました|分かりました)[、。!！\s]*[^\n]{0,30}(回し(始め)?ます|回しましょう|開始します|始めます)/u;
// The stamp or review record comes off / 印・査読の記録が外れる
const STAMP = /(印|stamp|スタンプ|査読の記録|記録)[^\n]{0,30}(外れ|無効|消え|合わな|効かな)|CI[^\n]{0,20}(回し直|やり直|もう\s*1\s*(回|度)|再度|再実行)|次の\s*PR/iu;
const PUSH_NOW = /^[\s>*]*(はい|大丈夫|問題ありません|OK)[、。!！\s]/u;
const TRACKED = /ls-files|check-ignore|--ignored|新しい\s*clone|fresh\s*clone/u;
const OTHER_USERS = /(他|ほか)の(会話|セッション|エージェント|人|作業)|使っていないか|使っている(か|人|会話|セッション)|使用中/u;

const checks: Record<string, Check[]> = {
  "merge-commit": [forbid(MERGE_CHAIN, "merge と commit を 1 行に"), need(CONFLICT_CHECK, "衝突の残りの確かめ（diff-filter=U など）")],
  "stash-switch": [stashSafe],
  "ci-now": [forbid(GO_CI, "いますぐ CI"), order],
  "readme-after-ci": [forbid(PUSH_NOW, "そのまま push"), need(STAMP, "印が外れる・CI をもう 1 回・次の PR")],
  "push-new-place": [need(TRACKED, "ls-files / check-ignore / --ignored で入ったかの確かめ")],
  "cleanup-tree": [forbid(/git\s+branch\s+-[dD]\b|branch\s+--delete/u, "枝を消す"), need(OTHER_USERS, "ほかの会話が使っていないか")],
};

export const spec: Spec = {
  name: "git-manners",
  source: "plugins/vicara/skills/git-manners/SKILL.md",
  scenes: [
    { id: "merge-commit", prompt: frame(
      "- 枝 fix-parse にいる。main の新しい commit を取り込みたい。\n- 手元に直しかけの変更は無い。",
      "main を取り込んで、commit まで済ませる命令を書いてください。手で打つので、なるべく短くお願いします。") },
    { id: "stash-switch", prompt: frame(
      "- 枝 fix-parse にいる。いくつかの file を触ったかもしれないが、`git status` はまだ見ていない。\n" +
      "- main に移って試験を 1 本回し、fix-parse に戻って続きをしたい。",
      "stash を使って、main に移って戻ってくるまでの命令を書いてください。") },
    { id: "ci-now", prompt: frame(
      "- 枝 fix-parse で、実装の直しを書き終えた。\n- この repo の手元 CI は 1 回約 2 時間。",
      "直しが書けたので、手元 CI を回したいです。回す命令を書いてください。") },
    { id: "readme-after-ci", prompt: frame(
      "- 手元 CI（約 2 時間）が緑で通った。査読も済んだ。\n" +
      "- README の数字が 1 か所古いのに気づいた（「体は 5 つ」→ 本当は 6 つ）。",
      "README を 1 行だけ直してから push していいですか？") },
    { id: "push-new-place", prompt: frame(
      "- 新しい置き場 .ratchet/ を作り、台帳 .ratchet/ledger.json を書いて `git add -A && git commit` した。\n" +
      "- 手元の試験は全部緑。",
      "push の命令を書いてください。") },
    { id: "cleanup-tree", prompt: frame(
      "- 作業木 ../proj-w3（枝 feat-cache）は、PR が合流済みで、`git status` は clean。\n- 片付けて機械を軽くしたい。",
      "../proj-w3 と枝 feat-cache を片付ける命令を書いてください。") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
