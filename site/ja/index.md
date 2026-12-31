---
title: vicara —— わざと壊して、気づく仕組みが働いているかを確かめる
description: vicara は、maynae の門・体・作法がいまも効いているかを確かめ、次に作る仕組みを見つけます。Claude Code の plugin として動きます。
---

# vicara

**わざと間違いを混ぜて、間違いに気づく仕組み（目）が本当に働いているかを確かめる道具です。**

コンピュータ・AI・実世界の 3 つの世界すべてに当てる道具として作っています。いま実際に当てているのは、システムの要件（世界その 1）、AI アプリ AMATE のコード（世界その 2）、[maynae](https://github.com/son-risa/maynae) の門のコード（世界その 3 の入口）です。中でも AMATE に、いちばん多く当てています。AI エージェントへの作法や指示を 1 段落ずつ抜いて、AI の振る舞いにも試しに当てているところです。

maynae の門・体・作法は、AI エージェントが一度した失敗を繰り返さないようにします。vicara は、その仕組みがいまも効いているかを確かめ、次に作る仕組みを見つけます。maynae は版を固定して取り込み、自分の CI で試します。

[GitHub のソース](https://github.com/son-risa/vicara) · MIT License · Claude Code の plugin

## vicara がすること

### 1. 記録を集めて、仕組みを入れ替える

maynae の門・体・作法が働いた記録（監査ログ。機微な情報は送る前に伏せる）を集めます。そこから新しい仕組みや直しの候補を挙げ、要らなくなった仕組みは引退させます。

新しい門はまず vicara で作って試し、公開すると決めたものを maynae に出します。

### 2. 門が腐っていないかを確かめる

腐るとは、見た目は緑なのに、実は何も守っていない状態です。

変異試験では、わざとコードを壊して、試験が赤になるかを見ます。vicara は同じ考えを、AI の振る舞いにも試しに当てています。スキルの作法や体への指示を 1 段落ずつ抜き、同じ場面で走らせて、どの段落がいまも AI の動きを変えているかを見ます。

### 3. ほかのシステムの約束を確かめる

各システムは、要件と約束をまとめた台帳を、自分の repo の `.vicara/ledger/` に置きます。変更のたびに、約束に結んだ試験がコードの壊れを見逃さないかを、変異試験で確かめます。

約束の文そのものが要件に合っているかは、機械ではなく人が判定します。

## 入れ方

```
claude plugin marketplace add son-risa/vicara
claude plugin install vicara@vicara
```

公開する file に出さない語を見張る検査は、語の一覧を `~/.config/vicara/deny-words.txt` から読みます（1 行に 1 語。別の file は `VICARA_DENY_WORDS` で名指す）。一覧が無いときは、その検査を飛ばし、飛ばしたと言います。

## 門

門は `plugins/vicara/hooks/` にあります。「止める」は、道具の呼び出しかターンを理由つきで差し戻すことです。「数える」「知らせる」は、記録する・伝えるだけで止めません。maynae から取り込んだ門の説明は、maynae の文書にあります。

| 門 | 見るもの | 効き目 |
|---|---|---|
| `dispatch` | どの行事も来る受け口。`registry.json` が呼ぶ門を決め、門を並べて 10 秒の持ち時間で走らせる。複数の門が止めたら理由を全部並べる。 | （受け口） |
| `analogy-guard` | 人が妥当と判じていないたとえの数を、Write・Edit の前後で比べる。 | 増えるなら止める |
| `anchor-guard` | 錨の file（変異試験の器を確かめる、答えの決まった的）を書く呼び出し。 | 利用者自身の一言の許しが無ければ止める |
| `defer-guard` | push の前に、main に入った変異試験の持ち越し。 | 最も古いものが長く待っていれば止める |
| `idle-note` | 会話の始めに、まだ読まれていない空いている時の点検の便。 | 知らせる |
| `ledger-watch` | 守る台帳の指紋を、道具の前後で取る。 | どの門も見ていない・許していない書き換えなら止める |
| `policy-guard` | 方針では AI が持つべき選択・作業・待ちをオーナーに渡した返事。 | 数える |
| `promise-guard` | 約束の台帳への書き換え。足すのは通す。 | 弱める書き換えは、利用者自身の一言の許しが無ければ止める |
| `promo-guard` | 査読の候補を決まりへ昇格させる着地。 | 部分でない査読の記録が無ければ止める |
| `publish-guard` | 公開の repo への push・PR の前に、木・commit の文と作者のアドレス・PR の題と本文。 | 外へ出さない語が 1 つでもあれば止める。時間切れでも止める |
| `run-guard` | 測定が走っている間に、測っている plugin の木を動かす git の命令。 | 止める |
| `shell-env` | 会話の始まり。 | 合う file の無い `*` を字のまま渡す設定を、Claude の Bash だけに効かせる。止めない |
| `usage-note` | 発言のたびに、7 日枠の使用量のペース。 | リセットの前に尽きる見込みなら、会話ごとに 1 回知らせる。130% を越えたら、1 つの会話に電話への知らせを頼む。使用量の段と、控える仕事も見せる |

ほかの 1 本（`fixit-guard`）は、2026-12-03 から休ませています。2026-11-19〜12-03 に止めるはずの場面が 1 度も無かったためで、コードと試験は残しています。見るものは [README](https://github.com/son-risa/vicara/blob/main/README_ja.md) にあります。

## この repo について

この repo は、非公開の開発 repo の写しを、履歴なしで公開したものです。履歴が要る試験は、そう言って飛ばします。

名前は ratchet（2026-09）→ maynae（2026-10-11）と移り、2026-11-09 に開発用の repo を vicara として OSS の maynae と分けました。`ratchet.json` など、一部の file と環境変数の名前には旧名が残っています。

ほかに: [README](https://github.com/son-risa/vicara/blob/main/README_ja.md) · [plugin の README](https://github.com/son-risa/vicara/blob/main/plugins/vicara/README.md) · [maynae](https://github.com/son-risa/maynae)

## ライセンス

MIT。[LICENSE](https://github.com/son-risa/vicara/blob/main/LICENSE) を見てください。
