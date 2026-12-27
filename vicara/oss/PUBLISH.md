# 公開の写しを自動で新しくする（書き出しと見張り）

2026-12-16 に作った。公開の写し（今は son-risa/vicara）を、元の main が進むたびに作り直し、門と同じ点検を当ててから push する仕組みの入れ方を書く。

## 部品

| file | 役目 |
|---|---|
| `.vicara/publish.json` | 元の repo の設定。公開先ごとに 1 行。`export` 欄が在る行だけを見張りが扱う |
| `vicara/oss/export.mts` | 書き出しの台本。写しを clone に作り、点検し、commit する。push はしない |
| `vicara/oss/publish-watch.mts` | 見張り。main が進んでいれば台本を走らせ、もう一度点検し、push する |
| `vicara/oss/blob-check.mts` | 点検の読み方。commit（または index）の中身を blob から読み、一時 folder に書いて `checkTarget` に渡す。作業木の file は読まない。`.gitattributes` が変換を求める木・symlink・submodule・大文字小文字や正規化で重なる道は止める。一時 folder には file も folder も排他で作り（file system が 2 つの名を重ねれば止める）、書いた後に blob と 1 対 1 で読み比べる |
| `vicara/oss/public-snapshot.mts` | 写しの印と、写しでは飛ばす試験の表 |
| `vicara/oss/public-overlay/` | 写しで置き換える file（公開版の README・LICENSE・TODO.md）。写しには入らない |
| `vicara/launchd/com.vicara.publish.plist` | 見張りを 10 分ごとに起こす launchd の雛形 |

点検は門（publish-guard）と同じ `checkTarget`（`vicara/oss/publish-config.mts`）を使う。台本は commit の前と後に、見張りは push の前に、それぞれ当てる。見張りは、設定・台本・中身を、同じ先端の commit から取る（設定は `git show <先端>:.vicara/publish.json`、台本は先端の一時の作業木で走らせる）。push の前には、公開先の枝から出ていく commit を全部、1 つずつ木ごと点検する。出ていく範囲が分からなければ止める。見張りは Claude の外で走るので、フックの門は効かない。そのため点検を自分で呼ぶ。

## 門が gh を読むとき

門（publish-guard）は、公開の repo に触れる命令の gh を 1 つずつ段で読み、出ていく文を点検する。輪・`$( )`・2 つ目の `cd` の中の gh は段で読めないので、止める。

ただし、読むだけの gh は文を送らないので、読めなくても止めない（PRM-1077、2026-12-27 に 2 度広げた）。

- 読むだけと数える形: `gh pr` の `list`・`view`・`checks`・`diff`・`checkout`、`gh run` の `view`・`list`・`watch`・`download`、`gh repo` の `view`・`list`・`clone`、`gh issue` の `list`・`view`、`gh release` の `list`・`view`・`download`、`gh workflow` の `list`・`view`、`gh auth status`。副命令を素の字で、`gh` か、`gh` と repo の旗のすぐ後に書いたもの。
- 読むだけの `gh api` も同じに数える（PRM-1078）。命令の頭に在り、`repos/`（二重引用の中なら `search/` も）で始まる道が 1 つで、ほかの語が `--paginate`・`--slurp`・`--silent`・`--jq`（`-q`）・`Accept` だけの見出し（`-H 'Accept: …'`）と出力先だけの形。方法（`-X`）・欄（`-f`・`-F`）・入力・ほかの見出しの旗が在れば止める。
  - 道の中の変数は、二重引用の中（`"repos/$r/pulls"`）か、`for n in 1 2 3` のように素の語を回す変数か、段の頭で 1 回だけ素の語に決めた変数（`R=o/r; gh api repos/$R/pulls`）だけ。ほかの裸の変数と、命令に `IFS` が在るときの裸の変数は、殻が 2 語以上に割りうるので止める。
  - `xargs`・`eval`・`source`・`sh -c` などか、配列の代入（`a=(…)`。後ろで欄を足せる）が命令のどこかに在れば、読むだけと言わない。
- 命令の中の gh が全部この形のときだけ通す。`gh pr create`・`merge`・`edit`・`comment`・書く `gh api`・変数の副命令が 1 つでも混ざれば、前と同じに止める。
- repo の旗（`-R`・`--repo`）は、サブコマンドの前や間に書いても、後ろに書いた形と同じに読む（PRM-468、2026-12-24）。輪の中なら数えて止め、読むだけの形なら通す。PR を作る形（別名の `new` も）では、出ていく木と commit も確かめる。
- 数えない形（限界）: 輪・`$( )` の中で、repo の旗を引用で囲む（`gh "-R" …`）、`gh` の後で改行してから旗を書く、repo 以外の旗を先に書く（`gh --title t pr create`）。輪の外の素の形なら、どれも段で読んで確かめる。
- 輪の外でも、出ていく木と commit を確かめない形（限界）: `pr` と `create` の間に旗でない語が入る（`gh pr 2>/dev/null create`、空の変数を挟む `gh pr $x create`）、同じ物が `gh` のすぐ後に入る（`gh 2>/dev/null pr create`、`gh $x pr create`）、旗の値が `pr`（`gh --title pr pr create`）。この 3 つでも、命令に書いた語と読めた本文は見る。
- 同じ命令の輪の外に `gh --version` などを書くと、読めた gh の数が埋まり、輪の中の `gh pr create` は止まらない。この形では、木と commit だけでなく題と本文の語も見ない（限界）。
- 逆に `gh pr --add-label new edit 1` のように、ほかの旗が `pr` のすぐ後に立つと、値の `create`・`new` も PR を作る形と数える。
- `git push` の読み方は変わらない。

gh・`git push`・`cd` の字は命令の全体から数えるが、データの字は数えない（PRM-1079、2026-12-27 に 2 度広げた）。

- データと読む形は 4 つだけ。どれも命令の全体を見て決める。
  1. 段が全部読むだけの命令の、検索（`grep`・`rg`・`git grep`・`jq`）に渡す、丸ごと 1 つの一重引用の語。`/dev/null` のほかへ書く命令と、`$( )`・丸括弧・注釈・代入の在る命令は含まない。
  2. file を 1 つ書いて、そこで終わる命令の本文（`cat > 名 <<'EOF'` と `tee 名 <<'EOF'`。前に置けるのは素の `cd` と `mkdir` だけ）。`git` の hooks や設定の file へ書く形と、そこへ `cd` してから書く形は含まない（前の命令で移っていた場合は見つけられない。限界）。
  3. 控えの file を 1 つ以上書き、ほかの段が全部読むだけの命令の、同じ形の本文。書く先の頭には、同じ命令で素の道に決めた大文字 1 字の変数を置ける（`S=/tmp/x; cat > $S/a.md <<'E'`）。書く先が `git` の hooks や設定の場所なら含まない。
  4. 段の頭が全部、門の名簿に在る道具（`cat`・`git`・`node`・`python3`・`cp` など）の命令の、命令を起こせないと言い切れる字。区切りを引用した heredoc の本文（データの file・commit の文・台本へ行く物）と、検索・`echo`・`python3 -c`・`node -e` へ渡す丸ごとの引用。`python` か `node` が走らせうる字は、命令を起こさない部品（`json`・`re`・`node:fs` など）だけを取り込み、起こす書き方（`subprocess`・`os.system`・`child_process`・`eval` など）が 1 つも無い物に限る。殻・`xargs`・`ssh`・`make` などの段が在れば含まない。
     - 区切りを引用しない heredoc は、本文に殻が開く字（`$`・逆引用符・`\`）が無いときだけ、同じに読む。
     - 走らせる台本は、次の 3 つだけを通す。(a) その段の heredoc か、`-c`／`-e` の丸ごとの引用。(b) 同じ命令が `cat > f <<'E'` だけで丸ごと書き、同じ書き方の道で走らせる台本。(c) repo の台帳の道具（`packages/core/bin/` の 5 つ・`build.mjs`・`check_oss.mts` など）と試験の file。
     - 先に在ったほかの台本は、門は中身を読まず、いつも含まない（読んだ後で替わりうるため）。書く命令と走らせる命令を分ければ通る。
     - (b) と (c) も、同じ命令に file を替えうる段（`cp`・`mv`・`ln`・`tar`・`sed -i`・`git checkout`・`git restore`・`gh pr checkout` など）が在れば含まない。(b) は、`if`・輪・`||` の中で書く形と、ほかの段もその台本へ書く形を含まない。(c) は、(b) でない書き方で台本を書く段が前に在れば含まない。
     - 書き先は、`>`・`>>`（前後に空白が無くても、段の頭に在ってもよい）と、`tee`・`cp` などの引数だけを読む。`>|`・`>!`・`>&名`・`<>`・`>(…)`、引用の中の `$( )` での `/dev/null` 以外の書き先、`--output`・`-fprint` のように書き先を受ける旗、型や `\` の在る書き先は読まずに含まない。
     - `awk` の段が在る命令は含まない。`sed` は 2 つの形だけ: 番号で行を出す `sed -n '2,5p' 名` と、素の置き換えの `sed -i '' 's/…/…/' 名`（書く先は `tee` と同じに調べる）。後ろに別の旗や heredoc が在れば含まない。
     - `tar`・`less`・`more`・`base64`・`xxd` の段が在る命令は含まない。
     - 限界: `sed -n 1p $A 名` のように、名の所の変数や `{…}` が旗に開く形は見ない（後ろの旗を読む GNU の sed だけの話）。
     - 限界: `docs/git-hooks/a.md` のように名が git の hooks の置き場に似た道へ書く形は、害が無くても含まない。
     - 限界: (b) の書く段が、`( )` の中・移れなかった `cd` の後・`set -C` の後・`&` の付いた段で、実際には書かなかった形は見ない。(c) は道の終わりの字で見分けるので、よその repo の `tests/test_….ts` も通す。
     - 限界: 判じ終えた python や node の本文が、file を写す部品で (b) の台本を置き替える形は見ない。
     - 限界: 輪の中で (b) の台本を走らせた後に、変数の在る名へ台本を書く段が在り、次の周でその台本が替わって走る形は見ない。
     - 自分の file を取り込む台本は、起こしうる物に数える。命令の字に送りや gh が無い形は、台本が何をしても前から通る（限界）。
- `git stash push`・`git help push` と、`push` で始まる file 名（`hooks/push-guard.mts`）の `push` は、送りと数えない。
- 4 つのどれでもなく、書いた後に、読むだけと言い切れない段が 1 つでも続けば、前と同じに数える。書いた file を同じ命令で走らせる形や、PR の文として出す形を見落とさないため。書く命令と、その後の命令を分ければ通る。
- 公開の repo への gh では、送り先を指す `-R` の値と、文を出さない呼び出し（`gh pr list`・`view`・`checks`、`gh run list`・`view`・`watch`、`gh repo view`・`list`）を、一覧の語に当てない（PRM-1065）。
- 読むだけの `gh api`（`gh api repos/<owner>/<repo>/…`。GET で、欄も入力も見出しも無い形）では、道の repo の名を一覧の語に当てない。道の残りと、`--jq` などの語は当てる。送る形と、見分けられない形（`$` や、引用の外に英数字とよくある記号のほかの字が、命令のどこかに在る形など）は、前と同じに全部の語を当てる（PRM-484、2026-12-24）。
- 文の file（`--body-file` など）がまだ無いか、同じ命令の前の段が書くなら止める（PRM-479）。`-F` は、`gh api`・`gh workflow` のほかでは file と読む。file を書く命令と gh の命令を分ける。段に名前の出ない書き手（中で file を開く台本など）と、gh と同じ段の `$(…)` の中で書く形と、`&` で裏に回した gh の後ろで書く形は見つけられない（限界）。
- 二重引用の検索の型は、4 の形の命令でだけデータと読む。中に `$( )` が在れば読まない。

## 書き出しで写しに起きること

1. 元の `origin/main`（見張りからは、見張りが読んだ先端）を `git archive` で撮る。追跡下の file だけが入る。
2. 行の `exclude` の道と、overlay の置き場を外す。overlay の file を写しの上に重ねる。
3. 行の `export.replace`（repo の外の表。1 行に「元の語、タブ、置き換える語」）を、文字の file に当てる。**表は必須**: 欄が無い・道の file が無い・空なら、語の一覧が無いときと同じく止める。道は語の一覧と同じく `~/…` か `$NAME`。symlink が在れば写さずに止める。
4. 写しで赤にならない変異の的を外す。外すのは、file が無い・`find` の文が無い・写しで飛ぶ試験を狙う的。そのあと写しの `ratchet-target.ts` で的の台帳を作り直す。
5. 印 `.vicara/public-snapshot` と、この行だけの `.vicara/publish.json` を書く。
6. clone の追跡下の file を写しに置き換え、写しの file だけを add する。
7. 点検に 1 件でも当たれば、commit せずに止める。add した写しは、人が見られるように clone に残る。

## 入れ方

`~/projects/vicara-publish` を、見張り専用の clone の例として書く。作業用の clone は枝が替わるので使わない（朝の収集と同じ考え方）。

1. 元の clone を置く。
   ```
   git clone <非公開の元の URL> ~/projects/vicara-publish
   ```
2. 写しの clone を、設定の `export.clone` の道に置く（例: `~/projects/vicara-public`）。origin は公開の repo、枝は `export.branch`。
3. 写しの clone の `user.email` を GitHub の noreply のアドレスにする。noreply でなければ台本は止まる。
4. 語の一覧を、行の `words` の道（repo の外）に置く。無い・空なら台本も見張りも止まる。置き換えの表も、行の `export.replace` の道に必ず置く（無ければ台本も見張りも止まる）。
5. 1 回だけ手で走らせ、push しない形で確かめる。
   ```
   node ~/projects/vicara-publish/vicara/oss/publish-watch.mts --repo ~/projects/vicara-publish --dry
   ```
   `checked` の行が出れば、点検まで通っている。`stopped` なら、`~/vicara-data/publish.log` に理由がある。
6. 雛形の `@REPO@` と `@HOME@` を置き換えて置き、launchd に読ませる。
   ```
   sed -e "s|@REPO@|$HOME/projects/vicara-publish|g" -e "s|@HOME@|$HOME|g" \
     ~/projects/vicara-publish/vicara/launchd/com.vicara.publish.plist > ~/Library/LaunchAgents/com.vicara.publish.plist
   launchctl load ~/Library/LaunchAgents/com.vicara.publish.plist
   ```

## 動いているかを見る

- `~/vicara-data/publish.log`: 行ごとの結果（`pushed`・`checked`・`stopped`）。
- 止めたときは、門の判定の記録にも 1 行入る（`hook` は publish-guard、`x_gate` は watch）。オーナーへの朝の 1 通に載る。
- 覚えた先端: `~/.local/state/vicara/publish/<owner>_<name>.sha`。止めた先端も覚えるので、同じ先端を 10 分ごとにやり直さない。次の合流でやり直す。手でやり直すときは、この file を消す。
- 手元 CI の間は、その回を飛ばす（2026-12-19）。CI の横で node を回すと、CI の隔離の検査が赤になることがあるため。手元 CI の間とは、予約の印 `~/.local/state/peer-review/ci-reserve.txt`（終わりの UNIX 秒。今より先で 24 時間以内）があるときと、最初の語が node で ci_local.mts を走らせている過程があるとき。飛ばした回は `~/vicara-data/publish-watch.out` に `skipped:` の 1 行が出る。
- 予約の印による飛ばしは、印の終わりまで（最大 24 時間）続き、記録には何も残らない。CI が早く終わったのに公開が止まって見えたら、`ci-reserve.txt` を見て、終わりの時刻を消すか縮める。
- 過程の一致による飛ばしが 2 時間を超えたら、取り違えと読み、`publish.log` に `went on:` の 1 行を書いてから進む。公開が止まって見えたら、この 2 つの記録を見る。飛ばし始めの時刻は `~/.local/state/vicara/publish/ci-skip-since.sha` にある。

## 止める・外す

```
launchctl unload ~/Library/LaunchAgents/com.vicara.publish.plist
```

見張りを止めても、公開の写しが古いまま残るだけで、何も漏れない。

## ほかの repo（amate など）で使う

見張りは汎用で、repo ごとの違いは設定の `export.command` だけ。amate は、自分の repo に `.vicara/publish.json` を置き、雛形の `@REPO@` を amate の clone に置き換えて、amate の PC に置く。台本が amate の物でも、push の前の点検は vicara の `checkTarget` が当たる。
