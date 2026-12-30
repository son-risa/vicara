# @ratchet/core

[English](README.md)

maynae（旧名 ratchet。package の名前は公開まで変えない）の TypeScript の芯です。約束カード、台帳と走行の記録から作る報告、門が読む部品を持ちます。変異の走らせ役と、その鍵・宣言・走行の記録は、公開の repo [req-tools](https://github.com/son-risa/req-tools)（`mutation/`）にだけ在ります。

## 要るもの

- **走らせるとき**: Node.js **23.6 以上**。依存は要りません。`.ts` を直に走らせ、型は node が落とします。
- **開発のときだけ**: 型の検査器（`typescript`）と node の組み込みの型（`@types/node`）。`devDependencies` に版を固定しています。

```sh
npm ci --prefix packages/core      # 型の検査のために 1 度だけ
npm --prefix packages/core run typecheck
npm --prefix packages/core test    # node --test test/test_*.ts
```

手元 CI（`plugins/vicara/scripts/ci_local.mts`）と GitHub の CI が、同じ型の検査を段「型の検査（TypeScript）」として回します。

## 置き場

| 道 | 役目 |
|---|---|
| `src/mutation-parts.ts` | 変異試験の道具の部品（鍵・宣言・写し・走行の記録）を、`mutation.yml` が名指す版の req-tools から読む。vicara は写しを持たない |
| `src/judge.ts`・`src/shadow.ts` | 判定の部品と、Python の器との影の比べ |
| `src/deps-map.ts`・`src/content-key.ts` | 絞りのための依存の地図、作業木の指紋 |
| `bin/` | 入口（下） |
| `test/` | 部品ごとの試験（`node --test`） |

## 台帳（対象の repo の中）

この形は req-tools の変異試験の道具が読みます。既定の置き場は、対象の repo の根の `.ratchet-ledger/` です（`--ledger` で変えられます）。

| file | 書き手 | 中身 |
|---|---|---|
| `target.json` | 手 | `name`、`link_dirs`（`node_modules` など、写さずに元を指す dir） |
| `runners.json` | 手 | 走らせ役ごとに `cmd`・`timeout_s`・`output`（`jsonl`／`ratchet-contract`／`tap`／`marks`）、任意で `cwd`・`env`・`unset_env`・`check_line`・`done_line`・`absent: "pass"`・`setup`・`requires` |
| `tests.json` | 生成か手 | 検査の id → `{ name, runner }`（`name` の無い検査は試験の file 1 本が丸ごと 1 つ: `script`） |
| `mutations.json` | 生成か手 | `[{ key, file, find, replace, expect_red: [検査の id], exact?, requires?, why, by }]` |
| `promises.json` | 任意 | 検査が指す約束 |

ratchet 自身の `tests.json` と `mutations.json` は、`bin/ratchet-target.ts` が `plugins/vicara/tests/mutations.json` から作る生成物です。手で書かないでください。`test_binds.json` は人が書きます。的が狙わない試験を約束に結ぶか、約束を言わない理由を書く一覧です。`bin/ledger-fit.ts` が丸ごとの走行の出力と一緒に読み、走らなかった試験を指す行が在れば失敗にします。

**amate の台帳**（`runners.json` が行の並びで `target.json` が無い置き場。例 `deploy/layers/sonrisa/ratchet`）は、入口で訳して読みます。変異は 1 本も落とさないので、番号は amate の表の並びのままです。

`requires` の名前と確かめ方: `python3-http-server`、`gnu-coreutils`（req-tools の `mutation/src/requires.ts`）。足りなければ変異は走らせず、`unjudged` とし、理由を `unrunnable` に残します。

## 入口

```sh
# Python の器の走行の記録と芯の記録を、的の鍵で比べる
node packages/core/bin/compare-runs.ts            # 比べて違いを出す
node packages/core/bin/compare-runs.ts --select N # 走らせ役と結果の語に散らして N 本選ぶ

# maynae 自身の宣言（tests.json・mutations.json）を作り直す。--check は違えば rc=1
node packages/core/bin/ratchet-target.ts [--check]

node packages/core/bin/deps-map.ts        # 絞りのための依存の地図（標準入力に FULL_WHEN など）
node packages/core/bin/content-key.ts     # 作業木の指紋
node packages/core/bin/judge-records.ts   # Python の器の記録を TS の部品で判定し直す
```

変異を当てる・分けて走らせる・束ねる・今日走らせる分を決める道具は、公開の repo [req-tools](https://github.com/son-risa/req-tools)（`mutation/`）に在ります。vicara が使う版は `.github/workflows/mutation.yml` の `REQ_TOOLS` が 1 つだけ名指します。手元で走らせるときは、`req_tools.mts` がその版を 1 度だけ取ってきて在りかを刷ります。

```sh
node "$(node plugins/vicara/scripts/req_tools.mts)/mutation/bin/run-mutation.ts" --repo . -k <文字列>
```

## 結果

変異 1 本ごとに JSON を 1 行出し、走行の記録を `<state>/runs/generic/` に書きます（`<state>` は `MAYNAE_STATE_DIR`、無ければ `XDG_STATE_HOME` の下の `ratchet`、無ければ `~/.local/state/ratchet`）。走行中の印 `mutation-run-generic-<key>.txt` で、ほかの走行や手元 CI と重ならないようにします。

| 結果 | 意味 |
|---|---|
| `red` | 狙った検査が落ちた（`exact` の的は、ほかの検査が落ちないことまで） |
| `not_red` | 狙った検査が通った: 変異が捕まらなかった |
| `not_exact` | 狙った検査は落ちたが、ほかの検査も落ちた（重なり） |
| `died` | 走らせ役が最後まで走らなかった（時間切れ・落ちた） |
| `unlanded` | `find` がちょうど 1 回見つからなかった: 変異を当てられなかった |
| `unjudged` | 狙った検査が出力に無い、または走らせ役を走らせられなかった |

終了値 2 は入力の誤り（範囲外の番号・読めない台帳）です。

## 言語

註は英語を先、日本語を後に書きます。人に見せる文は `src/messages.ts` の表から引き、`MAYNAE_LANG` → `LC_ALL`・`LC_MESSAGES`・`LANG` → 英語の順で言語を決めます（門と同じ規則）。機械が読む値は英語のままです: 結果の語と、人に見せる `unrunnable` の文の横に置く理由の鍵 `unrunnable_code`（`requires_missing`・`setup_failed`・`baseline_incomplete`・`baseline_not_pass`）。試験は言い回しでなく、文の鍵と理由の鍵で確かめます。まだ日本語だけの所（TODO）: 宣言の食い違い（`problems()`）、走行の記録の形の確かめ、amate の表の訳しの問題、setup の失敗の文。
