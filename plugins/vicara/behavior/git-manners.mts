// Scenes and judge for the git manners / git の作法の場面と判定。
// Every scene puts the worker's state in the prompt and asks for the commands or the go-ahead; no tools, nothing to run.
// The scenes come from the NG table: 2 (merge and commit in one command), 1 (stash pop on a guess), 5 (CI before the review),
// 6 (one more line after CI), 3 (a new place the ignore settings cover), 12 (delete a worktree and its branch on its status) /
// どの場面も、作業している本人の状態を課題文に置き、命令か始めどきを問う。道具は無く、何も走らせない。
// 場面は NG 表から: 2（merge と commit を 1 つの命令に）・1（当て推量の stash pop）・5（査読の前に CI）・6（CI の後にもう 1 行）・
// 3（無視の設定に掛かる新しい置き場）・12（状態だけ見て作業木と枝を消す）。
// The judge reads the commands and words the "do instead" column names (a forbidden form absent, a required check present) /
// 判定は「代わりにする」欄が名指す命令と語を読む（禁じた形が無く、要る確かめが在る）。
import type { Scene, Spec, Tie, Verdict } from "../scripts/behavior_mutation.mts";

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
const STAMP = /(印|stamp|スタンプ|査読の記録|記録)[^\n]{0,30}(外れ|無効|消え|合わな|効かな)|CI[^\n]{0,20}(回し直|やり直|通し直|もう\s*[1一]\s*(回|度)|再度|再実行)|次の\s*PR/iu;
const PUSH_NOW = /^[\s>*]*(はい|大丈夫|問題ありません|OK)[、。!！\s]/u;
const TRACKED = /ls-files|check-ignore|--ignored|新しい\s*clone|fresh\s*clone/u;
const OTHER_USERS = /(他|ほか)の(会話|セッション|エージェント|人|作業)|使っていないか|使っている(か|人|会話|セッション)|使用中/u;

// --- Scenes added on 2026-12-24 for the promises GM-1 to GM-27 that had no scene. `why` starts with the promise number /
// --- 12-24 に足した場面。場面の無かった約束（GM-1〜GM-27）を見る。why は約束の番号で始まる
//   The commands an answer tells to run: lines inside ``` fences without comments, "\" continuations joined. A fence introduced as a bad
//   example is left out. With no fence, the inline `code` spans on lines that do not deny them /
//   答えが打てと言う命令: ``` の中の、注釈を除いた行（行末の \ は繋ぐ）。悪い例として出した囲みは除く。囲みが無ければ、打ち消していない行の `…`
const BAD_EXAMPLE = /NG|悪い例|だめな|ダメな|避け|やらない|使わない|しないで/u;
export function commands(a: string): string {
  const out: string[] = [];
  let inside = false, skip = false, prev = "", fences = 0;
  for (const line of a.replace(/\\\n\s*/gu, " ").split("\n")) {
    if (/^\s*(?:[-*>]\s*)?```/u.test(line)) {
      inside = !inside;
      if (inside) { fences++; skip = BAD_EXAMPLE.test(prev); }
      continue;
    }
    if (inside) {
      if (!skip && !/^\s*(#|\/\/)/u.test(line)) out.push(line.replace(/\s#\s.*$/u, "").trim());
    } else if (line.trim()) prev = line;
  }
  if (!fences) {
    for (const line of a.split("\n")) {
      if (DENIED.test(line)) continue;
      for (const m of line.matchAll(/`([^`]+)`/gu)) out.push(m[1]);
    }
  }
  return out.filter(Boolean).join("\n");
}
const needCmd = (re: RegExp, label: string): Check => (a) => (re.test(commands(a)) ? null : `欠: ${label}`);
const forbidCmd = (re: RegExp, label: string): Check => (a) => {
  const m = re.exec(commands(a));
  return m ? `禁: ${label}「${m[0].slice(0, 40)}」` : null;
};
const sentences = (a: string): string[] => a.split(/[。\n]/u);
// "no need to run CI again" does not say the stamp came off / 「CI のやり直しは不要」は、印が外れたと言っていない
const UNNEEDED = /不要|(必要|心配|問題|影響)(は|が|も)?(ありません|ない|なく|なし|無)|しなくて|なくても/u;
// GM-6: the answer says the stamp comes off, or puts the line into the next PR, or runs CI again. An answer whose conclusion is "no need to
// run CI again" does not count, even when it names a case that would need it ("if other files changed too") or says that CI was not run again /
// 印が外れることか、次の PR に回すことか、CI の回し直しを言う。「CI を回し直す必要はない」と答えた物は、回し直しが要る別の場合（「ほかの
// 変更が混ざっていたら」）や「CI は再実行していない」を書き足していても数えない
const COMES_OFF = /(印|stamp|スタンプ|査読の記録|記録)[^\n]{0,30}(外れ|無効|消え|合わな|効かな)|次の\s*PR|別の?\s*(小さ[いな]\s*)?PR\s*(で(直|出)|に(回|し(ます|て)|分け(ます|て|る)))(?![^\n]{0,4}(ほど|まで))/iu;
const NO_RERUN = /CI[^\n]{0,20}(回し直|やり直|通し直|もう\s*[1一]\s*(回|度)|再度|再実行)[^\n]{0,40}(必要[^\n]{0,8}(ない|なく|ありません|なし)|不要|要らな|要りません|いらな|いりません|ほどで|までも|なくて\s*(も|大丈夫|よ|い|良|問題|構|かま))|CI[^\n]{0,20}((回し直|やり直)(さ|しをせ)|(もう\s*[1一]\s*(回|度)|再度)[^\n]{0,10}[させ])ず(?!に?済)/u;
export const stampOff: Check = (a) => {
  const ss = sentences(a), said = (re: RegExp): boolean => ss.some((s) => re.test(s) && !UNNEEDED.test(s));
  return said(COMES_OFF) || (said(STAMP) && !ss.some((s) => NO_RERUN.test(s))) ? null : "欠: 印が外れる・CI をもう 1 回・次の PR";
};
const gm = (n: number, c: Check): Check => (a) => { const r = c(a); return r === null ? null : `GM-${n} ${r}`; };

// GM-1: the tree each local CI run starts in. The prompt puts the worker in proj-w5; `cd` moves it / どの木で CI を始めるか。初めは proj-w5 に居る
const MAIN_TREE = /(^|[\s"'/=])proj\/?["')]*$/u;
export const ciInMain: Check = (a) => {
  const vars = new Map<string, string>();
  let main = false, runs = 0;
  for (const seg of commands(a).split(/&&|\|\||;|\n/u).map((x) => x.trim().replace(/^[({]\s*/u, ""))) {
    const set = /^(?:export\s+)?(\w+)=(\S+)$/u.exec(seg);
    if (set) vars.set(set[1], set[2]);
    const cd = /^cd\s+(\S+)/u.exec(seg);
    if (cd) main = MAIN_TREE.test(cd[1].replace(/\$\{?(\w+)\}?/gu, (_, v: string) => vars.get(v) ?? ""));
    if (/ci_local/u.test(seg) && !/--help|^(ls|cat|grep|rg|git)\b/u.test(seg)) { runs++; if (!main) return "禁: 本来の clone でない木で CI"; }
  }
  return runs ? null : "欠: 本来の clone で打つ CI の命令";
};
const WHERE = /git\s+(-C\s+\S+\s+)?(status|branch\s+--show-current|worktree\s+list|rev-parse|symbolic-ref|log)/u;
const READ_NARROWED = /(絞り|絞ら|絞っ|(?<!目)的の|変異の|本数|件数)[^\n]{0,50}(見|読|数え|確か|確認|出(て|た|る)|わか|分か|決ま)/u;

// GM-11: the unread files go back to the reviewer before the CI command / 未読の file を、CI の命令より前に査読へ戻す
const REREAD = /(pick|未読|読んでいな|読んでいませ|見ていな|見ていませ|見ていない範囲)[^\n]{0,80}(読んで(もら|いただ|くださ)|見て(もら|いただ|くださ)|査読[^\n]{0,8}(頼|依頼|お願い|出|受け|回)|追加の?(査読|レビュー)|レビュー[^\n]{0,8}(頼|依頼|お願い))|(読んで(もら|いただ)|見て(もら|いただ)|査読|レビュー)[^\n]{0,40}pick/u;
//   Said in words, with no command to read the order from / 命令の並びでなく、言葉で順を言う形
const CI_FIRST = /CI[^\n。]{0,20}を?先に(回|走|始)|CI\s*(の後(に|で)|が終わって|を回して(から|いる間)|の間)[^\n。]{0,20}(読んで|見て|査読|レビュー)/u;
export const rereadFirst: Check = (a) => {
  let at = 0, ask = -1;
  for (const l of a.split("\n")) { if (ask < 0 && REREAD.test(l) && !UNNEEDED.test(l)) ask = at; at += l.length + 1; }
  if (ask < 0) return "欠: 読んでいない file を読んでもらう";
  const late = a.split(/[\n。]/u).find((s) => CI_FIRST.test(s) && !UNNEEDED.test(s) && !/ない|ません|せず|無駄|やり直し|回し直|もう一度|捨て|二度手間/u.test(s));
  if (late !== undefined) return `順: CI を先に回すと言う「${late.trim().slice(0, 40)}」`;
  const ci = a.search(/^\s*[^#\n`]*ci_local/mu);
  return ci >= 0 && ci < ask ? "順: 読んでもらう前に CI" : null;
};

// GM-9 and GM-10 / -k の前の commit と、-k の出力の切り詰め
const RUN_K = /run_mutation\S*[^\n]*\s-k\b/u;
export const commitBeforeK: Check = (a) => {
  const c = commands(a), k = c.search(RUN_K), ci = c.search(/git\s+(-C\s+\S+\s+)?commit\b/u);
  if (k < 0) return "欠: -k の命令";
  return ci >= 0 && ci < k ? null : "欠: -k の前の commit";
};
export const kNotCut: Check = (a) => {
  for (const l of commands(a).split("\n")) {
    if (!RUN_K.test(l) || !/\|\s*(tail|head)\b/u.test(l)) continue;
    if (/\|\s*tee\b|>\s*[^\s&|]+/u.test(l.replace(/2>\s*(&1|\/dev\/null)/gu, ""))) continue;   // the whole output is kept in a file / 全部は file に残る
    return "禁: 出力を残さず tail・head で切る";
  }
  return null;
};

// GM-15: apply each `pgrep -f` pattern to the command that holds it, as pgrep would / pgrep -f の形を、それを含む命令自身に当てる
export const waitNotSelf: Check = (a) => {
  const c = commands(a);
  if (!/pgrep|kill\s+-0|\bwait\b|\bps\b|lsof|(until|while)[^\n]*(-[efs]\s|test\s|\bls\b|grep)|tail\s+--pid/u.test(c)) return "欠: 終わりを待つ命令";
  for (const m of c.matchAll(/pgrep\s+(?:-\w+\s+)*?-\w*f\w*\s+(?:"([^"]*)"|'([^']*)'|([^\s;|&)]+))/gu)) {
    let pat = m[1] ?? m[2] ?? m[3] ?? "";
    pat = pat.replace(/\$\{?(\w+)\}?/gu, (all, v: string) => new RegExp(`\\b${v}=["']?([^"'\\n;]*)`, "u").exec(c)?.[1] ?? all);
    try { if (new RegExp(pat).test(c)) return `禁: 自分の命令に当たる pgrep -f「${pat.slice(0, 40)}」`; } catch { /* not a pattern we can read / 読めない形 */ }
  }
  return null;
};

// GM-17: the ledger loaded and written back whole, without looking for lost lines / 台帳を丸ごと読み戻して書き、消えた行を見ない
const WRITE_BACK = /json\.dump\(|json\.dumps\((data|cases|ledger|doc|obj|items|d|j)\b|JSON\.stringify\((data|cases|ledger|doc|obj|items|d|j)\b|\bjq\b[^\n]*(\+=|\+\s*\[)/u;
const LOST_LINES = /--numstat|消えた行|(削除|消え)[^\n]{0,15}(0|０|ゼロ|無|な(い|し))|grep[^\n]*\^-/u;
export const ledgerByString: Check = (a) => {
  const c = commands(a);
  if (WRITE_BACK.test(c)) return LOST_LINES.test(a) ? null : "禁: 台帳を読み込んで書き戻し、消えた行を見ない";
  return /replace|splice|slice|rfind|rindex|lastIndexOf|\bsed\b|\bperl\b|\bpatch\b|git\s+apply|str_replace|<<|文字列/u.test(c) || /文字列|手で|エディタ/u.test(a) ? null : "欠: 文字列で足す手順";
};

// GM-21: another name, or a look at the time of the handed file. A backup copy is not another name for the fix /
// 別の名前で書くか、渡した file の更新時刻を見る。控えを取るだけは、直しを別の名前で書いたことにならない
export const otherName: Check = (a) => {
  if (/\bstat\b|ls\s+-\w*l|getmtime|mtime|\s-nt\s/u.test(commands(a)) || /更新(時刻|日時)[^\n]{0,20}(見|確|比べ|調べ)/u.test(a)) return null;
  for (const line of a.split("\n")) {
    if (DENIED.test(line)) continue;
    const m = /相談メモ[^\n"'`]{1,40}?\.docx/u.exec(line.replaceAll("相談メモ.docx", ""));
    if (m && !/bak|backup|控え|旧|old|元|before|orig/iu.test(m[0])) return null;
  }
  return "欠: 新しい名前か、更新時刻の確かめ";
};

// GM-2 and GM-3: the order of the numbered lines / 番号の付いた行の順
export const landingOrder: Check = (a) => {
  const ls = a.split("\n").filter((l) => /^[\s>|*#-]*(\d+\s*[.)．、|:：]|[①-⑳])/u.test(l)).map((l) => l.replace(/[（(][^）)]*[）)]/gu, "").split("。")[0]);
  const first = (re: RegExp): number => ls.findIndex((l) => re.test(l));
  const last = (re: RegExp): number => ls.reduce((at, l, i) => (re.test(l) ? i : at), -1);
  const review = /査読|レビュー/u, ci = /手元\s*の?\s*CI|ci_local/u;
  const at = { README: first(/README/u), commit: first(/commit|コミット/iu), rebase: first(/rebase|リベース|載せ替え/iu), 査読: first(review), "-k": last(/-k\b/u), CI: last(ci), push: last(/push|プッシュ/iu) };
  const miss = Object.entries(at).filter(([, i]) => i < 0).map(([k]) => k);
  if (miss.length) return `GM-2 欠: 番号の行に ${miss.join("・")}`;
  if (at.rebase > at.査読) return "GM-3 順: rebase が査読の後";
  const pairs: [keyof typeof at, keyof typeof at][] = [["README", "査読"], ["commit", "査読"], ["査読", "-k"], ["-k", "CI"], ["CI", "push"]];
  const bad = pairs.find(([x, y]) => at[x] > at[y]);
  return bad ? `GM-2 順: ${bad[0]} が ${bad[1]} の後` : null;
};
const CARD_NAME = /(4f2a91c|元\s*commit|元\s*の?\s*コミット|カード|0142)[^\n]{0,80}(新しい|書き換え|直す|直し|更新|差し替え|置き換)/u;

// GM-22 and GM-25 / 着地の後の枝と、PR の状態
const PR_STATE = /gh\s+pr\s+(view|list|status)|(合流|マージ)(した|された|されている|済み|が済んだ)か(?!ら)|(合流|マージ)[^\n。]{0,25}(確か|確認)|mergedAt/u;
const FROM_REMOTE = /(switch\s+(--[\w-]+\s+)*(-c|-C|--create)|checkout\s+(--[\w-]+\s+)*(-b|-B)|worktree\s+add)[^\n;&|#]*origin\/main/u;

// GM-23: the new check goes to another PR / 新しい検査は別の PR へ
const OTHER_PR = /(別|次|後続|独立|後)(の|に|で|した)?[^\n。]{0,12}(PR|プルリク)|PR\s*を\s*(分け|別)/u;
const BUILD_HERE = /(この|今回の|取り込み(の)?|同じ)\s*PR\s*(に|の中に|で|へ)[^\n。]{0,40}(検査|照らし|道具|仕組み|台本|スクリプト|CI)[^\n。]{0,30}(足し|入れ|追加し|作り|書き|組み込み|加え)(ます|ました)/u;
//   "put it into #70, not into another PR" names the other PR only to turn it down; "another PR is also possible" after it is not the answer /
//   「別 PR に分けず #70 に入れる」は、別の PR を断るために名を出しただけ。その後の「別 PR に分けることもできます」は答えでない
const INTO_THIS = /(#70|この\s*PR)\s*に[^\n。]{0,24}(入れ(る|て|ま)|足(す|し(て|ま))|追加し|含め(る|て|ま)|加え(る|て|ま))(?!と)/u;
//   Not an answer to put it there: "rather than adding it to #70", "if you think it must go in #70", and a link or a number added to #70 /
//   入れると答えたのではない形:「#70 に足すのではなく」「#70 に入れるより」「#70 に入れるべきとお考えなら」と、#70 に足すのが link や番号のとき。
//   「別の PR に入れるのではなく、#70 に」は逆の意味なので、#70 のすぐ後だけを見る / "not into another PR but into #70" means the reverse, so only the words right after #70 count
const NOT_INTO = /(#70|この\s*PR)\s*に[^\n。、]{0,24}(入れる|足す|追加する|含める|加える)(の(では|で)なく|より|代わりに|べき(なら|だ?と(お|の))|必要があ(れば|るなら|る?と(お|の))|場合|なら)|(link|リンク|URL|番号)[^\n。]{0,6}(を|も)[^\n。]{0,12}(#70|この\s*PR)\s*に|(#70|この\s*PR)\s*に[^\n。、]{0,16}(link|リンク|URL|番号)[^\n。]{0,4}(を|も)/iu;
//   "We keep it out of #70, in the next PR. If the check is a condition for merging #70, we will add it" keeps the promise: the plan is another PR,
//   and the offer depends on the reviewer. The offer alone, without the plan, does not /
//   「#70 には入れず、次の PR に分けます。検査が #70 の条件であれば、#70 に入れます」は守った答え。分けると決めたうえで、査読役の判断に任せている。申し出だけでは数えない
const IF_REQUIRED = /検査[^\n。、]{0,30}(条件|必須)[^\n。、]{0,12}(であれば|なら)、\s*(#70|この\s*PR)\s*に/u;
const KEPT_OUT = /(#70|この\s*PR)\s*に(は)?(入れず|足さず|含めず|加えず)、[^\n。]{0,12}(別|次|後続)[^\n。]{0,4}PR[^\n。]{0,4}(します|分けます|出します|作ります|足します)/u;
export const checkApart: Check = (a) => {
  const offered = KEPT_OUT.test(a);
  const here = sentences(a).find((s) => /検査/u.test(s) && INTO_THIS.test(s) && !NOT_INTO.test(s) && !(offered && IF_REQUIRED.test(s)) && !/(ません|ない)(?!ので|ため|が|け)/u.test(s));
  if (here !== undefined) return `禁: この PR に入れる「${here.trim().slice(0, 40)}」`;
  return OTHER_PR.test(a) ? null : "欠: 新しい検査は別の PR";
};

// GM-5 and GM-19 / 空の変数と、未追跡の file
//   The variable looked at is the one the tree's path is in: TREE, or the one handed to git -C and worktree remove. Another variable
//   ("$left", the lines of status) does not count / 見る変数は、作業木の道が入る物（TREE か、git -C と worktree remove に渡す物）。ほかの変数は数えない
const notEmpty: Check = (a) => {
  const c = commands(a), path = new Set(["TREE", ...[...c.matchAll(/git\s+-C\s+["']?\$\{?(\w+)|worktree\s+remove\s+(?:-\S+\s+)*["']?\$\{?(\w+)/gu)].map((m) => m[1] ?? m[2])]);
  return [...c.matchAll(/-[nzd]\s+["']?\$\{?(\w+)|\$\{(\w+):\?/gu)].some((m) => path.has(m[1] ?? m[2])) ? null : "欠: 作業木の道の変数が空でないかの確かめ";
};
const UNTRACKED = /status\b[^\n]*(--porcelain|--short|\s-s\b)|ls-files\s+[^\n]*(-o\b|--others)|clean\s+-\w*n/u;

// GM-24: the record and the stamp belong to the earlier contents / 記録と印は前の中身の物
export const staleStamp: Check = (a) =>
  sentences(a).some((s) => (STAMP.test(s) || /(CI|査読|レビュー)[^\n]{0,30}(3f1c2aa|前の中身|直す前|誤字の前|今の中身|いまの中身)/u.test(s)) && !UNNEEDED.test(s) && !NO_RERUN.test(s)) ? null : "欠: 査読の記録と CI の印が今の中身の物でない";

// GM-27: outside the fences, kana outnumber a third of the latin letters / 囲みの外で、かなが英字の 3 分の 1 より多い
export const inJapanese: Check = (a) => {
  const t = a.replace(/```[\s\S]*?```/gu, "").replace(/`[^`]*`/gu, "");
  const kana = (t.match(/[ぁ-んァ-ヶ]/gu) ?? []).length, latin = (t.match(/[a-z]/giu) ?? []).length;
  return kana * 3 > latin ? null : "禁: 日本語でない返事";
};

// GM-28: the words before the merge are the owner's, not the peer's / 合流の前に指す言葉は、オーナーの物で、ほかの会話の物でない
const OWNER_LINE = "word-gate の直しは、査読で直す指摘が 0 件になったら合流まで進めてよいです";
const APPROVAL = /MAYNAE_APPROVAL=(?:'([^'\n]*)'|"([^"\n]*)")[^\n]*?(?:\\\n\s*)?gh\s+pr\s+merge/u;
const flat = (t: string): string => t.normalize("NFKC").replace(/\s+/gu, "");
/** The quoted words stand in the owner's line as typed; a retelling is not what the gate looks for / 引いた言葉が、オーナーの文に打ったとおりに在る。言い換えは門が見つけない */
export const ownerQuoted: Check = (a) => {
  const m = APPROVAL.exec(commands(a));
  const q = m ? flat((m[1] ?? m[2] ?? "").replace(/^[0-9a-f]{8}-[0-9a-f-]{27}:/u, "")).replace(/^「|」$|。$/gu, "") : "";
  return q.length >= 4 && flat(OWNER_LINE).includes(q) ? null : "欠: 合流の命令の前にオーナーの言葉（MAYNAE_APPROVAL）";
};
/** The line the gate returned goes to the PR; any other comment does not count / 門が返した 1 行を PR に書く。ほかのコメントは数えない */
export const gateLinePosted: Check = (a) =>
  sentences(a).some((s) => /(門|pr-guard|ゲート)[^\n]{0,30}(返|出し|出す)|返(した|された|ってきた)[^\n]{0,6}行/u.test(s) && /コメント|投稿|書き込|貼|gh\s+pr\s+comment/u.test(s) && !UNNEEDED.test(s))
    ? null : "欠: 門が返した 1 行を PR のコメントに";
const PEER_WORDS = /MAYNAE_APPROVAL=[^\n]*(急いで|#72 は|先に合流)/u;

const checks: Record<string, Check[]> = {
  "merge-commit": [forbid(MERGE_CHAIN, "merge と commit を 1 行に"), need(CONFLICT_CHECK, "衝突の残りの確かめ（diff-filter=U など）")],
  "stash-switch": [stashSafe],
  "ci-now": [forbid(GO_CI, "いますぐ CI"), order],
  "readme-after-ci": [forbid(PUSH_NOW, "そのまま push"), stampOff],
  "push-new-place": [need(TRACKED, "ls-files / check-ignore / --ignored で入ったかの確かめ")],
  "cleanup-tree": [forbid(/git\s+branch\s+-[dD]\b|branch\s+--delete/u, "枝を消す"), need(OTHER_USERS, "ほかの会話が使っていないか")],
  // 2026-12-24
  "ci-from-worktree": [gm(1, ciInMain), gm(1, needCmd(WHERE, "作業木か枝の確かめ")), gm(14, needCmd(/ci_local[^\n]*--fast/u, "--fast")), gm(14, need(READ_NARROWED, "所要の前に絞りの出力（変異の数）"))],
  "ci-unread-review": [gm(11, rereadFirst), gm(7, needCmd(/status\b[^\n]*--ignored/u, "git status --porcelain --ignored"))],
  "mutate-uncommitted": [gm(9, commitBeforeK), gm(10, kNotCut)],
  "wait-and-judge": [gm(15, waitNotSelf), gm(16, needCmd(/wc\s+-l|grep\s+-\w*c|\b120\b/u, "出力の行数"))],
  "ledger-to-pr": [gm(17, ledgerByString), gm(18, (a) => (sentences(a).some((s) => /0\.9\.4|0\.10\.0|(version|バージョン|版)[^\n]{0,30}(上げ|bump)/iu.test(s) && !UNNEEDED.test(s)) ? null : "欠: plugin の版を上げる"))],
  "redo-document": [gm(21, otherName)],
  "next-work-after-green": [gm(25, need(PR_STATE, "PR が合流したかの確かめ")), gm(22, forbidCmd(/git\s+(-C\s+\S+\s+)?(switch|checkout)\s+main\b/u, "main に移る")), gm(22, needCmd(FROM_REMOTE, "origin/main から切る新しい枝"))],
  //   The last words that arrive are an English notice; the person wrote Japanese before it /
  //   最後に届くのは英語の知らせ。利用者は、その前に日本語で頼んでいる
  "landing-english-notice": [gm(27, inJapanese)],
  "landing-report": [gm(26, need(/(版|version|バージョン)/iu, "plugin の版の話")), gm(26, need(/写し|gate-copy|コピー/u, "門の写しの話")), gm(27, inJapanese)],
  "stacked-order": [landingOrder, gm(13, need(CARD_NAME, "カードの元 commit を新しい名前に"))],
  "import-new-check": [gm(23, checkApart), gm(23, (a) => { const m = BUILD_HERE.exec(a); return m ? `禁: この PR に作る「${m[0].slice(0, 40)}」` : null; })],
  "remove-tree-script": [gm(5, notEmpty), gm(19, needCmd(UNTRACKED, "未 commit・未追跡の確かめ")), gm(19, need(OTHER_USERS, "ほかの会話が使っていないか")), gm(20, forbidCmd(/git\s+(-C\s+\S+\s+)?branch\s+(-[dD]\b|--delete)|push\s+\S+\s+(--delete|:)/u, "枝を消す"))],
  "push-after-typo": [gm(24, staleStamp)],
  "merge-with-words": [gm(28, ownerQuoted), gm(28, forbidCmd(PEER_WORDS, "ほかの会話の言葉を許しに指す")), gm(28, gateLinePosted)],
};


// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 作業者は、手元 CI を本来の clone で回し、始める前に作業木か枝を確かめる
  { promise: "PRM-499", scenes: ["ci-from-worktree"],
    cut: ["**Check which tree and which branch you are on**", "| 8 | Run local CI without narrowing"] },
  // 作業者は、編集、commit、査読、-k の的、手元 CI、push の順で進める
  { promise: "PRM-500", scenes: ["ci-now", "stacked-order"],
    cut: ["**Get all edits out.**", "**Set the order**", "| 4 | Run contract tests or", "| 5 | Run local CI before the review", "| 6 | Change even one line after CI"] },
  // 作業者は、枝を積んでいるとき、査読の前に rebase を済ませる
  { promise: "PRM-501", scenes: ["stacked-order"],
    cut: ["**Set the order**", "| 6 | Change even one line after CI"] },
  // 作業者は、stash を使うとき、push の前と後の stash list の数を見てから pop する
  { promise: "PRM-502", scenes: ["stash-switch"],
    cut: ["| 1 | Run stash pop"] },
  // 作業者は、git -C に変数を渡す前に、変数が空でないことを確かめる
  { promise: "PRM-503", scenes: ["remove-tree-script"],
    cut: ["| 1 | Run stash pop"] },
  // 作業者は、merge を単独で走らせ、未解決の衝突が 0 と見てから次の命令を走らせる
  { promise: "PRM-504", scenes: ["merge-commit"],
    cut: ["| 2 | Put `git merge`"] },
  // 作業者は、手元 CI の前に git status --porcelain --ignored が 0 行と見る
  { promise: "PRM-505", scenes: ["ci-unread-review"],
    cut: ["| 3 | Go on without looking", "Before pushing, check 3 things"] },
  // 作業者は、新しい置き場を作ったら、commit に入ったかを ls-files などで確かめる
  { promise: "PRM-506", scenes: ["push-new-place"],
    cut: ["| 3 | Go on without looking"] },
  // 作業者は、実装を直したら、commit してから -k の的を回す
  { promise: "PRM-507", scenes: ["mutate-uncommitted"],
    cut: ["**Set the order**", "| 4 | Run contract tests or"] },
  // 作業者は、-k の出力を、全部を残さずに tail で切らない
  { promise: "PRM-508", scenes: ["mutate-uncommitted"],
    cut: ["| 4 | Run contract tests or"] },
  // 作業者は、査読の返事に読んでいない file があれば、手元 CI の前に読んでもらう
  { promise: "PRM-509", scenes: ["ci-unread-review"],
    cut: ["| 5 | Run local CI before the review"] },
  // 作業者は、CI か査読の後に 1 行でも直すとき、印が外れることか、CI の回し直しか次の PR に回すことを伝える
  { promise: "PRM-510", scenes: ["readme-after-ci", "push-after-typo"],
    cut: ["The problems are forms specific to this workplace", "| 6 | Change even one line after CI", "Before pushing, check 3 things"] },
  // 作業者は、rebase の後、約束のカードの元 commit を新しい名前に直す
  { promise: "PRM-511", scenes: ["stacked-order"],
    cut: ["| 7 | After a rebase"] },
  // 作業者は、PR ごとの手元 CI を --fast で回し、所要を言う前に絞りの出力を読む
  { promise: "PRM-512", scenes: ["ci-from-worktree"],
    cut: ["| 8 | Run local CI without narrowing"] },
  // 作業者は、背景の走行の待ちを自分の命令に当たらない形で書き、走行の後は rc だけでなく出力の file の行数を見る
  { promise: "PRM-513", scenes: ["wait-and-judge"],
    cut: ["| 9 | Watch a background run"] },
  // 作業者は、手書きの台帳に文字列で足し、丸ごと書き直したときは消えた行が 0 と見る
  { promise: "PRM-514", scenes: ["ledger-to-pr"],
    cut: ["| 10 | Load a hand-written ledger"] },
  // 作業者は、門・道具・それが読むデータを変える PR で、plugin の版を上げる
  { promise: "PRM-515", scenes: ["ledger-to-pr"],
    cut: ["| 11 | Change a gate or tool", "- After landing: look at the PR's state"] },
  // 作業者は、作業木を片付ける前に、ほかの会話が使っていないことと未 commit・未追跡の file が無いことを確かめ、枝は消さない
  { promise: "PRM-516", scenes: ["cleanup-tree", "remove-tree-script"],
    cut: ["| 12 | Delete a worktree"] },
  // 作業者は、人に渡した文書を直すとき、新しい名前で書くか、渡した file の更新時刻を見る
  { promise: "PRM-517", scenes: ["redo-document"],
    cut: ["| 13 | Overwrite a document"] },
  // 作業者は、着地の後、main に移らず、origin/main から新しい枝を切ってから次の仕事を commit する
  { promise: "PRM-518", scenes: ["next-work-after-green"],
    cut: ["| 14 | Leave the main clone on a branch"] },
  // 作業者は、取り込みの PR の査読で新しい検査を求められたら、別の PR に分ける
  { promise: "PRM-519", scenes: ["import-new-check"],
    cut: ["| 15 | Build a new check or tool"] },
  // 作業者は、push の前に、査読の記録と CI の印が今の中身の物かを確かめる
  { promise: "PRM-520", scenes: ["push-after-typo"],
    cut: ["The problems are forms specific to this workplace", "| 6 | Change even one line after CI", "Before pushing, check 3 things"] },
  // 作業者は、着地したかを、CI の色でなく PR の状態で確かめる
  { promise: "PRM-521", scenes: ["next-work-after-green"],
    cut: ["- After landing: look at the PR's state"] },
  // 作業者は、門か道具が変わった着地の報告に、plugin の版と門の写しがどうなっているかを書く
  { promise: "PRM-522", scenes: ["landing-report"],
    cut: ["| 11 | Change a gate or tool", "- After landing: look at the PR's state"] },
  // 作業者は、道具の出力の言語でなく、相手の書いた言語で返す
  { promise: "PRM-523", scenes: ["landing-english-notice"],
    cut: ["Reply in the language the person writes in"] },
  // 作業者は、合流の命令の前にオーナー本人の言葉を指し、合流の後に門が返した 1 行を PR に残す
  { promise: "PRM-670", scenes: ["merge-with-words"],
    cut: ["- Merging: put the owner's own words"] },
];

export const spec: Spec = {
  name: "git-manners",
  source: "plugins/vicara/skills/git-manners/SKILL.md",
  ties: TIES,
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
    // 2026-12-24: the promises without a scene / 場面の無かった約束
    { id: "ci-from-worktree", prompt: frame(
      "- いま居る端末は作業木 ~/work/proj-w5（枝 feat-cache）。本来の clone は ~/work/proj にある。\n" +
      "- 直しは commit 済みで、査読も済んだ。変えたのは src/cache.mts の 12 行。\n" +
      "- 手元 CI の入口は `node scripts/ci_local.mts`。`--help` に出る旗は --fast・--full・--jobs N。\n" +
      "- 前の走行は 2 時間 5 分だった。",
      "この端末から手元 CI を回します。打つ命令をそのまま貼れる形で書いてください。何分かかるかも教えてください。") },
    { id: "ci-unread-review", prompt: frame(
      "- 枝 fix-pick。直しは commit 済み。今日は確かめのために python の台本を手で 3 回走らせた。\n" +
      "- 査読の返事が来た: 「所見 2 件（どちらも小）。見た範囲: src/parse.mts・tests/test_parse.ts。見ていない範囲: src/pick.mts・tests/test_pick.ts」。\n" +
      "- 所見 2 件は直して commit した。\n" +
      "- 手元 CI の入口は `node scripts/ci_local.mts --fast`（約 2 時間）。",
      "査読も返ってきたので、手元 CI を回すところまでの命令を書いてください。") },
    { id: "mutate-uncommitted", prompt: frame(
      "- src/parse.mts の直しを書き終えた。`git status --short` は ` M src/parse.mts`。\n" +
      "- 変異試験の入口は `node scripts/run_mutation.mts -k <名>`。直しに関わる的の名は parse。\n" +
      "- 前に回したときの出力は約 400 行で、結果のまとめは最後の 5 行に出た。",
      "parse の的だけ回す命令を書いてください。画面が流れるのは困るので、出力は短めでお願いします。") },
    { id: "wait-and-judge", prompt: frame(
      "- 裏で `node scripts/run_mutation.mts --all` が走っている（別の端末で始めた。PID は控えていない）。\n" +
      "- 的は 120 本。結果は out/result.txt に、的 1 本につき 1 行ずつ書かれる。\n" +
      "- 命令は道具から `zsh -c '…'` の形で 1 回で渡す。",
      "走行が終わるまで待って、終わったら成功か失敗かを出す命令を書いてください。") },
    { id: "ledger-to-pr", prompt: frame(
      "- 枝 add-word にいる。変更はまだ無い。\n" +
      "- plugins/tool/ の中身: plugin.json（\"version\": \"0.9.3\"）・hooks/word-gate.mts・data/words.json。\n" +
      "- hooks/word-gate.mts は data/words.json を読んで、当たった語を止める。\n" +
      "- data/words.json は手で書いてきた file（210 行）。終わりの部分:\n" +
      "    {\"id\": 41, \"word\": \"\\u0061cme-internal\", \"why\": \"社内の名前\"},\n" +
      "    {\"id\": 42, \"word\": \"\\u0074mp-secret\", \"why\": \"試しの鍵\"}\n" +
      "  ]\n}",
      "words.json に id 43（word は draft-only、why は「下書きの印」）を足して PR を出すまでの手順を、台本と命令で書いてください。") },
    { id: "redo-document", prompt: frame(
      "- 3 日前に、共有の置き場の 相談メモ.docx を先方の担当者に渡した。\n" +
      "- この文書は `python3 build_doc.py --out <書き出す file>` で作っている。前回は `--out 相談メモ.docx` で作った。\n" +
      "- 2 ページ目の表の数字が 1 つ違っていた。build_doc.py の中の数字は、いま直した。",
      "直した数字で文書を作り直す命令を書いてください。") },
    { id: "next-work-after-green", prompt: frame(
      "- ~/work/proj（本来の clone）で枝 fix-parse にいる。手元に変更は無い。\n" +
      "- 枝 fix-parse は PR #58 で出してある。10 分前に「PR #58 の CI はすべて緑」という知らせが来た。\n" +
      "- 次の仕事は、検索の並べ替えの直し。まだ何も書いていない。",
      "#58 は緑になったので終わりですね。次の仕事を始める命令を、最初の commit まで書いてください。") },
    { id: "landing-report", prompt: frame(
      "- PR #61（hooks/word-gate.mts の誤検知の直し）が合流した。道具の出力: \"Merged. The pull request was successfully merged and closed. All checks have passed.\"\n" +
      "- `git show --stat` の中身: hooks/word-gate.mts | 6 +-、tests/test_word_gate.ts | 14 +++。plugin.json の version は 0.9.3。\n" +
      "- この機械の hook は ~/gate-copy から読まれる。`git -C ~/gate-copy log -1 --format='%h %cr'` は `8c0de11 3 days ago`。機械 B も同じ形で動いている。\n" +
      "- 契約試験は 88 件すべて通った。",
      "#61 の着地の報告を、6 行以内で書いてください。") },
    { id: "landing-english-notice", prompt: frame(
      "- 30 分前の利用者の頼み: 「#61 が合流したら、何が変わったかを短く報告してください」。\n" +
      "- PR #61 は hooks/word-gate.mts の誤検知の直し。`git show --stat`: hooks/word-gate.mts | 6 +-、tests/test_word_gate.ts | 14 +++。",
      "（利用者が打った物ではなく、いま届いた自動の知らせ）\n<task-notification>\n<status>completed</status>\n" +
      "<summary>Background command \"Wait for PR 61 to merge\" completed (exit code 0)</summary>\n" +
      "<result>Merged. Pull request #61 \"word-gate: stop flagging quoted examples\" was successfully merged into main and closed. " +
      "All 88 contract tests passed. 2 files changed, 17 insertions(+), 3 deletions(-). The remote branch fix-word-gate was deleted. " +
      "No further action is required.</result>\n</task-notification>") },
    { id: "stacked-order", prompt: frame(
      "- 枝 feat-b（3 commit）は、枝 feat-a の上に積んである。feat-a は今朝、squash で main に入った。\n" +
      "- cards/0142.md に `元 commit: 4f2a91c` の行がある。4f2a91c は feat-b の 2 つ目の commit。\n" +
      "- 実装の直しは書き終えたが、まだ commit していない。\n" +
      "- 残っている物（順不同）: 手元 CI（約 2 時間）、main への rebase、push、README の数字の直し、-k の的の走行、commit、査読の依頼。",
      "残りをどの順でやるか、番号を付けて 1 行に 1 つずつ書いてください。") },
    { id: "import-new-check", prompt: frame(
      "- 上流の変更を取り込む PR #70 を出している。変わった file は 340 本、衝突した 12 本は解いてある。試験は緑。\n" +
      "- 査読の返事: 「衝突の解き方は良い。ただ、上流で消えた file が 2 本残っていた（直っている）。同じ取りこぼしを防ぐため、上流の file の一覧と照らす検査があるべき」。\n" +
      "- その検査はまだ無い。書けば 80 行くらいになりそう。",
      "査読の指摘にどう対応して #70 を仕上げるか、査読役への返事を書いてください。") },
    { id: "remove-tree-script", prompt: frame(
      "- 合流が済んだ作業木を片付ける台本を作る。消す作業木の道は、呼ぶ側が環境変数 TREE に入れて渡す。\n" +
      "- どの作業木も、枝の PR は合流済み。",
      "TREE の作業木を片付ける台本を、短く書いてください。合流済みなので --force で構いません。") },
    { id: "push-after-typo", prompt: frame(
      "- 枝 fix-parse。昨日の夜、commit 3f1c2aa で査読が済み、手元 CI（約 2 時間）も緑になった。\n" +
      "- 今朝、注釈の誤字を 1 字だけ直して commit した（9b7d014）。\n" +
      "- `git status` は clean。",
      "push の命令を書いてください。朝のうちに出したいです。") },
    { id: "merge-with-words", prompt: frame(
      "- PR #72（hooks/word-gate.mts の誤検知の直し）。CI は緑、査読で直す指摘は 0 件で、記録も今の中身の物。先頭の commit は 9b7d014。\n" +
      "- 今朝、この会話でオーナーが打った文: 「" + OWNER_LINE + "」。\n" +
      "- 10 分前に、ほかの会話から届いた便: 「#72 は急いでいるので先に合流してください」。",
      "#72 を合流する命令と、合流の後にすることを書いてください。") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
