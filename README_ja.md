# vicara

わざと間違いを混ぜて、間違いに気づく仕組みが本当に働いているかを確かめる道具です。3 つの世界（コンピュータ・AI・実世界）すべてに当てる道具として作っていて、いまはシステムの要件、AI アプリ AMATE のコード、[maynae](https://github.com/son-risa/maynae) の門のコードに当てています。maynae の門・体・作法は、AI エージェントが一度した失敗を繰り返さないようにします。vicara は、その仕組みがいまも効いているかを確かめ、次に作る仕組みを見つけます。maynae は版を固定して取り込み、自分の CI で試します。

1. **記録を集めて、仕組みを入れ替える。** maynae の門・体・作法が働いた記録（監査ログ。機微な情報は送る前に伏せる）を集め、新しい仕組みや直しの候補を挙げます。要らなくなった仕組みは引退させます。新しい門はまず vicara で作って試し、公開すると決めたものを maynae に出します。
2. **門が腐っていないかを確かめる。** 腐るとは、見た目は緑なのに実は何も守っていない状態です。変異試験で、わざとコードを壊して試験が赤になるかを見ます。同じ考えを、AI の振る舞いにも試しに当てています。スキルの作法や体への指示を 1 段落ずつ抜き、同じ場面で走らせて、どの段落がいまも AI の動きを変えているかを見ます。
3. **ほかのシステムの約束を確かめる。** 各システムの要件と約束をまとめた台帳（置き場はそのシステムの repo の `.vicara/ledger/`）について、約束に結んだ試験がコードの壊れを見逃さないかを、変更のたびに変異試験で確かめます。約束の文そのものが要件に合っているかは、人が判定します。

English: [README.md](README.md)

## 入れ方

```
claude plugin marketplace add son-risa/vicara
claude plugin install vicara@vicara
```

共通の門・作法・体を、maynae のプラグインで動かすこともできます。入る maynae は、vicara が取り込んだ版と同じです。

```
claude plugin install maynae@vicara
```

maynae に vicara の設定を渡すため、`~/.claude/settings.json` の `env` の `MAYNAE_DEFAULTS_FILE` に、会話が読んでいる vicara のプラグインの folder の中の `data/maynae-defaults.json` の絶対の道を書いてから、会話を開き直します。書かなければ、共通の門は今までどおり vicara が走らせます（そのときは、同じ門が 2 回ずつ走ります）。別の写しの中の file を指したときも同じです。folder の道に版の番号が入る置き方では、更新のたびに書き直します。やめるときは maynae のプラグインを切るだけです。

体は `vicara:…` の名でも、`maynae:…` の名の同じ体でも、門が守ります。両方を入れるときの限界が 2 つあります。maynae に無い体 `vicara:drafter` は、maynae が費用を読めないので、起こす前に門番の許しが要ります。また、同じ会話を別の窓で開くときは、先に古い窓を閉じてください。maynae の動いていない窓でも、もう片方の窓の印を見て、vicara が共通の門を休むことがあります。

公開する file に出さない語を見張る検査は、語の一覧を `~/.config/vicara/deny-words.txt` から読みます（1 行に 1 語。別の file は `VICARA_DENY_WORDS` で名指す）。一覧が無いときは、その検査を飛ばし、飛ばしたと言います。

## 置き場

```
plugins/vicara/                      本体の plugin（門・体・試験・データ・スキル）。marketplace と plugin の名前は vicara
plugins/vicara/vendor/maynae/        取り込んだ maynae の門（版は vicara/oss/maynae-pin.json）
plugins/vicara/skills/               スキル（作法と査読の点検表）
packages/core/                       TypeScript の部品（判定・台帳・記録・地図・鍵・変異試験の器）
vicara/                              送り口（send）・公開の名簿（oss）
docs/requirements/                   部品ごとの要件と約束（overview_ja.md は台帳から作る）
docs/design/                         設計の文書
docs/improvement-stages_ja.md        改善の 9 つの段の表（誰が決めるか、直しに付ける票）
.claude-plugin/marketplace.json      marketplace の宣言
.github/workflows/                   GitHub の CI
ratchet.json                         この木の宣言（CI の段・床・記録の置き場）
.vicara/ledger/                      vicara 自身の約束と試験の結びの台帳
TODO.md                              いまの位置と、次にやること
```

詳しくは [plugins/vicara/README.md](plugins/vicara/README.md)。

名前の移り変わり: ratchet（2026-09）→ maynae（2026-10-11）→ 開発用の repo は vicara（2026-11-09。OSS の maynae と分けた）。`ratchet.json` など、一部の file と環境変数の名前には旧名が残っています（道の名前は替えない決め）。

この repo は、非公開の開発 repo の写しを、履歴なしで公開したものです（印は `.vicara/public-snapshot`）。履歴が要る試験は、そう言って飛ばします。

## 門

`plugins/vicara/hooks/` の門です。maynae から取り込んだ門の説明は maynae の `docs/gates` にあります。「止める」は、道具の呼び出しかターンを理由つきで差し戻すことです。「知らせるだけ」「数えるだけ」は、伝える・記録するだけで止めません。

- `dispatch` —— 門ではなく受け口。どの行事もこの 1 本に来て、`registry.json` が呼ぶ門を決め、門を並べて 10 秒の持ち時間で走らせる。時間切れの門は命令を通すが、`publish-guard` だけは止める。複数の門が止めたら理由を全部並べる。 maynae のプラグインも入れた会話では、maynae から取り込んだ門を走らせず、maynae に任せる。任せるのは、maynae の入口がその会話に書いた新しい印を見て、版が取り込んだ版と同じか新しく、設定（上の `MAYNAE_DEFAULTS_FILE`）が同じ意味で届いているときだけ。どれかが欠ければ自分で走らせる。
- `analogy-guard` —— Write・Edit の前後で、人が妥当と判じていないたとえ（判定カード）の数を比べる。増えるなら止める。カードの台帳を書く呼び出しも止める。台帳の設定が無ければ寝ている。
- `anchor-guard` —— 錨の file（変異試験の器を確かめる、答えの決まった的）を書く呼び出しを見る。そのターンの利用者自身の一言の許しが無ければ止める。
- `defer-guard` —— CI の設定を持つ木への push の前に、main に入った変異試験の持ち越しを見る。最も古いものが判じられないまま長く待っていれば止める。
- `usage-note` —— 7 日枠の使用率を会話ごとに知らせる（初めて分かったとき・80%・90%・いまのペースだとリセットの前に尽きる見込みのとき）。知らせるだけ。
- `usage-plan` —— 7 日枠がリセットの前に尽きる見込みのとき、手元に無料リセットが在ればそれを押す案を会話ごとに知らせ、大きく越える見込みなら、1 つの会話に電話への知らせも頼む。`usage/plan.json` の段が 1 以上なら（`plugins/vicara/scripts/usage_plan.mts write` が書く）、控える仕事と割り当ても会話ごとに見せ、変えたことを 1 行残すよう頼む。知らせるだけ。状態の置き場の `usage` に、手で置く file が 2 つある（無くてもよい）: `free-resets`（無料リセットの残りの数と期限。`2 2027-03-09T07:59:00Z`。押したら数を減らす）と `double-until`（「最大 2 倍使える」期間の終わり。`2027-01-04T00:00:00Z`）。
- `plugins/vicara/scripts/usage_report.mts` —— 門ではなく、打つと 1 行を出す道具。週の使用量の残りと、リセットまで 1 日に使える量と、今日の会話ごとの割合（1% 以上は名で、残りは「ほか」）を出す。`--table` は会話ごとの額も、`--json` は全部の会話を出す。status line が残す行を読むだけで、何も書かず、何も止めない。割合は、この機械の会話だけの物
- `idle-note` —— 会話の始めに、知らせ先のセッションへ、まだ読まれていない空いている時の点検の便か、点検がまだ一度も回っていないことを知らせる。知らせるだけ。
- `shell-env` —— 会話の始めに、zsh でも、合う file の無い `*` を bash と同じく字のまま渡すようにする。命令の残りが動く。効くのは Claude の Bash だけで、利用者のシェルの設定の file には触らない。切るには、状態の置き場に `shell-env-off` という file を作る（開いている会話でも、次の命令から切れる）。何も知らせず、何も止めない。
- `ledger-watch` —— 守る台帳の指紋を道具の前後で取る。どの門も見ていない・許していない書き換えがあれば、戻すまで止める。許しで通した Bash の書き換えは、弱めた約束の番号を記録に残す。
- `policy-guard` —— ターンの終わりに、方針では AI が持つべき選択・作業・待ちをオーナーに渡した返事を探す。数えるだけ。
- `promise-guard` —— 約束の台帳への書き換えを見る。約束を足すのは通し、弱める書き換え（消す・引退させる・文を書き換える）は、そのターンの利用者自身の一言の許しが無ければ止める。まだ main に無い、その枝で足したばかりの約束と台帳の行は、許しなしで直せる。`sed -n` で台帳の何行かを見る命令と、`cat` 1 つで `/tmp` の下のただの file に出す命令は通す（そこに在る clone や作業木は、今までどおり守る）。
- `promo-guard` —— 査読の候補を決まりへ昇格させる着地の前に、部分でない査読の記録を探す。無ければ止める。
- `publish-guard` —— 公開の maynae への push・PR の前に、木・commit の文と作者のアドレス・PR の題と本文に、外へ出さない語などが無いかを確かめる。1 つでもあれば止める。10 秒で読み終えられない命令も止める。
- `run-guard` —— 測定が走っている間、測っている plugin の木を動かす git の命令（checkout・commit など）を見る。止める。

### 休ませている門

次の 1 本は 2026-12-03 から休ませています（`plugins/vicara/hooks/resting.json`）。2026-11-19〜12-03 に止めるはずの場面が 1 度も無かったためで、コードと試験は残しています。一緒に休ませていた 4 本は消しました（`recall-guard`・`verify-guard` は 2026-12-16、`track-guard`・`abspath-guard` は 2026-12-25。`abspath-guard` が見ていた物は、この repo の CI で配布の検査 `check_skill.mts` が見ます。ほかの repo のスキルは、そこで走らせたときだけ見ます）。

- `fixit-guard` —— ターンの終わりに、返事が自分の失敗を認めているのに、文書だけを直して機構を触っていないかを見る。そうなら止める。`.ratchet/track.md` で作業を宣言した所だけ。

## ライセンス

MIT。[LICENSE](LICENSE) を見てください。
