# つまみ —— **生成物。手で書かない**

正本は `plugins/vicara/data/knobs.json`。
直すときは JSON を直し、`node plugins/vicara/scripts/topology_data.mts` を走らせる。
**桁も並びも、器がそろえる。**

比べるために値を変える**設定の種類**。ここに無い種類を比べる対象に足すときは、オーナーに聞く（`docs/improvement-stages.md`）

**つまみ —— 比べるために値を変える設定の種類。**（2026-12-26）

**何に使うか。** `docs/improvement-stages.md` の「オーナーに聞くとき」の 4 は「新しい種類の設定を、比べる対象に加える」とき。
  **ここに行が在る種類は「新しい」に当たらない。** 値を変えるだけなら、ほかの 3 つに当たるかを見る。
  **行が無い種類を比べたいときは、オーナーに聞く。** 許しが出たら、同じ PR でここに 1 行足す。

**行が在ることは、変えてよいことではない。** モデル・圧縮の窓・許しの形は、値を変えるときもオーナーが決める。
  オーナーに聞く使用量の線と、直し始める件数は、段の表の中の数なので、変えるには idp の了承が要る（段の表の冒頭）。

**ここは設定の種類だけの名簿。** 新しい種類の**仕組み**を比べる対象に加えるときは、近い行（置き場など）が在ってもオーナーに聞く。

**`value` は `since` か 2026-12-26 に見た値。** 正本は `where` に書いた所で、食い違ったら `where` が正しい。
  値を変えた PR で、ここも直す。利用者の設定に在る値は repo から見えないので、変えた人が直す。

**「トークンの配分」は 1 行にしない。** モデル・考える深さ・圧縮の窓・査読の深さ・渡す文脈を組み合わせた結果なので、その 5 行で持つ。

**門の 1 つずつの閾値や、試験の秒は載せない。** 種類の名簿であって、設定の一覧ではない。

### K1 — モデルの使い分け

- **turns** … 本体の会話、体（サブエージェント）、門が判じに使うモデルを、それぞれどれにするか
- **value** … vicara では、本体は Opus。体は clusterer だけ Sonnet、ほかは本体と同じ（inherit）。査読も Opus のまま（4 巡目から指摘の種類を数える係だけ Fable）。利用者の発言が進み具合を聞く物かを判じる門は、分類器で迷うときだけ Haiku。ほかの repo では違ってよい
- **where** … 体は `plugins/vicara/agents/*.md` の `model:`。数える係は `plugins/vicara/skills/review-checklist/SKILL.md` の 3 節。門は `plugins/vicara/hooks/progress-judge.mts`。本体は利用者の設定の `model`
- **since** … 2026-12-24（clusterer を Sonnet に）

### K2 — 考える深さ（effort）

- **turns** … 同じモデルに、どれだけ考えさせるか
- **value** … この開発機の本体は xhigh。体ごとの指定は無い
- **where** … 利用者の設定の `effortLevel`
- **since** … 体ごとには決めていない。2026-12-23 に門番と束ね係で「低」と「中」を比べ、消費に差が見えなかった

### K3 — 圧縮の窓

- **turns** … 会話がどれだけ長くなったら要約に縮めるか
- **value** … ふつう 15 万トークン。amate と vicara の作業 folder は 25 万
- **where** … 利用者の設定の env `CLAUDE_CODE_AUTO_COMPACT_WINDOW`（folder ごとの設定が勝つ）
- **since** … 2026-12-23（vicara を 25 万に）

### K4 — 許しの形

- **turns** … 道具を使う前に人の確かめを挟むか
- **value** … 会話ごとに選ぶ（確かめあり・自動の判定・確かめなし）。既定は自動の判定
- **where** … 利用者の設定の `permissions.defaultMode` と、会話を開くときの指定
- **since** … 日付の記録は見つけていない

### K5 — 査読の深さと巡数

- **turns** … PR の触る物の危なさで、当てる形の数と査読係の数を変える。何巡目から扱いを変えるかも決める
- **value** … 門の芯は全部の形・2〜3 件、ほかの code は形を絞って 1 件、文書だけは軽く 1 件。4 巡目からは直す前に指摘の種類を数える。巡数に数の上限は無い。続けるかは前の巡の指摘への助言で決まり、門番を起こすときに門が止める。止めを抜けるのは、利用者が許したときか、起動の文に理由の行を書いたとき（理由は記録に残り、利用者に知らせる。2026-12-31 から）。CI の赤から始まった巡は別
- **where** … `plugins/vicara/skills/review-checklist/SKILL.md` の 1 節の表（深さと係の数）と 3 節（巡数）。続けるかの助言は `packages/core/src/review-rounds.ts`、止める門は `plugins/vicara/vendor/maynae/hooks/peer-guard.mts` の条 11
- **since** … 2026-10-22（係の数）

### K6 — 重い処理の同時の本数

- **turns** … 重い試験や CI を、1 台の機械で同時に何本まで走らせるか
- **value** … この開発機は 2 本。設定の file が無い機械は 1 本
- **where** … 機械ごとの `slots.json` の `max`（読む器は `plugins/vicara/vendor/maynae/slot/slot.ts`）
- **since** … 2026-12-24（2 本に）

### K7 — 変更の追随の検査の強さ

- **turns** … code だけ変えて約束や頁を変えていない PR と、約束の文だけ変えて code を変えていない PR を、挙げるだけにするか、赤にするか
- **value** … 赤にする（fail）
- **where** … `.vicara/follow.json` の `mode`（list／fail）と `textNeedsCode`（true／false）
- **since** … 2026-12-24

### K8 — オーナーに聞く使用量の線

- **turns** … 週の使用量が何 % 以上増える直しで、オーナーに聞くか
- **value** … 仮に 1%
- **where** … `docs/improvement-stages.md` の「オーナーに聞くとき」の 3
- **since** … 2026-12-26

### K9 — 直し始める件数

- **turns** … 同じ種類の失敗が何件たまったら、直しや昇格を始めるか
- **value** … 2 件。戻せない失敗は 1 件
- **where** … `docs/improvement-stages.md` の段 3。候補の昇格は `plugins/vicara/data/candidates.json` の昇格の規則
- **since** … 2026-12-26（段の表）。候補の昇格の 2 件は 2026-08-23 から

### K10 — 置き場

- **turns** … 1 つの決まりを、作法の文で頼むか、門で止めるか、体に分けるか、repo の CI で見るか。決まり 1 つの置き方の選び方で、新しい門の種類のことではない
- **value** … 決まりごとに違う
- **where** … 作法・門・体のどれにするかは `docs/improvement-stages.md` の段 3 で決める。repo の CI か plugin かは `plugins/vicara/docs/gate-placement.md`
- **since** … 2026-12-02（置き場の決まり）

### K11 — 効かせる時点

- **turns** … 1 つの決まりを、聞かれた時・道具の前・道具の後・返事の終わりのどこで効かせるか。決まり 1 つの置き方の選び方で、新しい門の種類のことではない
- **value** … 決まりごとに違う
- **where** … `plugins/vicara/hooks/registry.json`（行事ごとに、どの門を呼ぶか）。強制点の説明は `plugins/vicara/data/enforcement.json`
- **since** … 決まりごと。例: 返事の言語の門を道具の前にも当てた（2026-11-04）

### K12 — 読む物

- **turns** … 門が判じる材料を、命令の字・実行される段・書いた後の中身のどれにするか。決まり 1 つの置き方の選び方で、新しい門の種類のことではない
- **value** … 決まりごとに違う。命令を読む門は、実行される段だけを読む形に寄せている
- **where** … 門ごとの code。`plugins/vicara/data/enforcement.json` の `material`
- **since** … 2026-12-20（実行される段だけを読む決め）

### K13 — 強さ

- **turns** … 破られたとき、数えるだけか、知らせを添えるか、1 回止めるか、必ず止めるか。決まり 1 つの置き方の選び方で、新しい門の種類のことではない
- **value** … 決まりごとに違う。新しい規則は先に数えるだけで走らせる
- **where** … 門ごとの code。環境変数 `MAYNAE_OBSERVE`・`MAYNAE_OBSERVE_GATES` で、門を数えるだけにできる（`plugins/vicara/hooks/dispatch.mts`）
- **since** … 決まりごと

### K14 — 渡す文脈

- **turns** … 体に、会話や決まりの文書をどこまで渡すか
- **value** … 体ごとに違う
- **where** … `plugins/vicara/agents/*.md` の頭の欄と、起こすときの課題文
- **since** … 2026-12-23（査読役に CLAUDE.md を渡さない）

### K15 — 使用量の段の線

- **turns** … 7 日枠が足りなくなる見込みのとき、どこで重い仕事を止め、係を減らし、新しい仕事を止めるか
- **value** … 段 1 は見込み 120% 超／段 2 は 150% 超か、80% でリセットまで 48 時間以上／段 3 は 90% で 24 時間以上
- **where** … `plugins/vicara/scripts/usage_plan.mts` の `stageOf`
- **since** … 2026-12-26（過去 9 週の使用率に当てはめて選んだ。次の週でも合うかは確かめていない）

### K16 — Claude のシェルの設定

- **turns** … AI が打つ命令を、シェルがどう読むか
- **value** … zsh で、合う file の無い `*` を字のまま渡す（`no_nomatch`）。ほかは利用者の設定のまま
- **where** … `plugins/vicara/hooks/shell-env.mts`。状態の置き場に `shell-env-off` を作ると切れる
- **since** … 2026-12-27（オーナーが試しを許した。合わない `*` の失敗が、12-21 から 12-27 10:48 までに 1,029 回、Bash の約 3.1% あった）
