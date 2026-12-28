# @ratchet/core

[English](README.md)

maynae（旧名 ratchet。package の名前は公開まで変えない）の TypeScript の芯です。**汎用の変異の走らせ役**と、それが使う部品（判定・台帳の鍵・走行の記録）を持ちます。対象の repo の台帳にある変異を、使い捨ての写しの中で 1 本ずつ当て、対象自身の試験を走らせて、狙った検査が赤くなったかを記録します。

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
| `src/runner.ts` | repo を写し、変異を 1 本当て、走らせ役を走らせ、判定する。写しは必ず消す |
| `src/target.ts` | 台帳の宣言（target・runners・tests・mutations）と、走らせ役の出力の読み方、判定 |
| `src/line-adapter.ts` | 行で結果を出す試験（TAP・✓／✗ の印）の出力を結果に訳す |
| `src/contract-adapter.ts` | maynae の契約試験の出力を結果に訳す |
| `src/amate-runners.ts` | amate の台帳（走らせ役の表が行の並び）を汎用の宣言に訳す |
| `src/requires.ts` | 走らせる前に、走らせ役がこの機械に要るもの（`requires`）を確かめる |
| `src/runner-record.ts`・`src/record.ts` | 走行の記録（`run-record/1`、Python の器と同じ形）を書き、形を確かめる |
| `src/ledger.ts` | 的の鍵（Python の器と同じ式）と、前の版との差 |
| `src/judge.ts`・`src/shadow.ts` | 判定の部品と、Python の器との影の比べ |
| `src/deps-map.ts`・`src/content-key.ts` | 絞りのための依存の地図、作業木の指紋 |
| `bin/` | 入口（下） |
| `test/` | 部品ごとの試験（`node --test`） |

## 台帳（対象の repo の中）

既定の置き場は、対象の repo の根の `.ratchet-ledger/` です（`--ledger` で変えられます）。

| file | 書き手 | 中身 |
|---|---|---|
| `target.json` | 手 | `name`、`link_dirs`（`node_modules` など、写さずに元を指す dir） |
| `runners.json` | 手 | 走らせ役ごとに `cmd`・`timeout_s`・`output`（`jsonl`／`ratchet-contract`／`tap`／`marks`）、任意で `cwd`・`env`・`unset_env`・`check_line`・`done_line`・`absent: "pass"`・`setup`・`requires` |
| `tests.json` | 生成か手 | 検査の id → `{ name, runner }`（`name` の無い検査は試験の file 1 本が丸ごと 1 つ: `script`） |
| `mutations.json` | 生成か手 | `[{ key, file, find, replace, expect_red: [検査の id], exact?, requires?, why, by }]` |
| `promises.json` | 任意 | 検査が指す約束 |

ratchet 自身の `tests.json` と `mutations.json` は、`bin/ratchet-target.ts` が `plugins/vicara/tests/mutations.json` から作る生成物です。手で書かないでください。`test_binds.json` は人が書きます。的が狙わない試験を約束に結ぶか、約束を言わない理由を書く一覧です。`bin/ledger-fit.ts` が丸ごとの走行の出力と一緒に読み、走らなかった試験を指す行が在れば失敗にします。

**amate の台帳**（`runners.json` が行の並びで `target.json` が無い置き場。例 `deploy/layers/sonrisa/ratchet`）は、入口で訳して読みます。変異は 1 本も落とさないので、番号は amate の表の並びのままです。

`requires` の名前と確かめ方: `python3-http-server`、`gnu-coreutils`（`src/requires.ts`）。足りなければ変異は走らせず、`unjudged` とし、理由を `unrunnable` に残します。

## 入口

```sh
# 変異を当てる（台帳の mutations.json の番号、0 から）
node packages/core/bin/run-mutation.ts [--repo <道>] [--ledger <置き場>] [--early] [--baseline] <番号> [<番号> …]
# … 番号の代わりに選び方を渡す
node packages/core/bin/run-mutation.ts [--repo <道>] [--ledger <置き場>] (--all | --changed <ref> | -k <文字列>) [--list] [--early] [--baseline]

# Python の器の走行の記録と芯の記録を、的の鍵で比べる
node packages/core/bin/compare-runs.ts            # 比べて違いを出す
node packages/core/bin/compare-runs.ts --select N # 走らせ役と結果の語に散らして N 本選ぶ

# maynae 自身の宣言（tests.json・mutations.json）を作り直す。--check は違えば rc=1
node packages/core/bin/ratchet-target.ts [--check]

node packages/core/bin/deps-map.ts        # 絞りのための依存の地図（標準入力に FULL_WHEN など）
node packages/core/bin/content-key.ts     # 作業木の指紋
node packages/core/bin/judge-records.ts   # Python の器の記録を TS の部品で判定し直す

# 的ごとの最後の結果を台帳の folder（mutation_results.json）に残す: 通しを分ける・分割した結果をまとめる・台帳と照らす
node packages/core/bin/mutation-results.ts pick --shard <i>/<n> --out <鍵の file>     # 続けて run-mutation.ts --only-keys <鍵の file> --result-json <分割.json>
node packages/core/bin/mutation-results.ts merge --out <file> --tool <commit> --run <url> <分割.json> …
node packages/core/bin/mutation-results.ts check

# 的を今日走らせるかを決める: 全部・変わった的だけ・走らせない
node packages/core/bin/mutation-due.ts --out <鍵の file> [--repo <path>] [--since <commit>] [--results <file>]
# PR のため: <commit> から分かれた後に変わった的だけ
node packages/core/bin/mutation-due.ts --out <鍵の file> --changed-only --since <commit> [--repo <path>]
```

`run-mutation.ts` の選び方:

- `--early`: 狙った検査が赤くなった所で走らせ役を止める（`exact` の的は最後まで走らせるので使わない）。
- `--baseline`: 当てる前に、走らせ役ごとに変異なしで 1 回走らせる。そこで狙いの検査が `pass` でない的は当てない（`unjudged`、理由は `unrunnable`）。要約の行には、宣言のどの名前にも当たらない落ちた行の数も出る。
- `--all`: 全部の的。`-k <文字列>`: file か狙いの検査の名前に文字列を含む的。
- `--changed <ref>`: 差分 `ref...HEAD` に関係する的。対象が `target.json` に `narrow`（関係する鍵を 1 行 1 つ `{{out}}` に書く命令）を宣言していればその鍵を使い、無ければ汎用の層が、触った file を狙う的と `ref` の版の台帳に無い的を選ぶ。差分・命令・鍵のどれかが使えなければ、理由を出して全件を当てる。当てなかった数はいつも出す。
- `--list`: 選んだ的を出して（1 本 1 行の JSON）、当てずに止まる。
- 何かを当てる前に、`data/anchors.json` の錨を、その回の `--early` で確かめる。判定の種類ごと（red・not_red・unlanded・died・unjudged・not_exact）の答えの決まった的と、出力の形ごと（jsonl・ratchet-contract・tap・marks）の必ず赤／必ず赤くないの組。器が 1 本でも間違えれば、1 本も当てず記録も書かない（終了値 3）。`--no-anchors` で飛ばす（試験のためだけ）。
- `-j <n>`（か `MAYNAE_MUT_JOBS`）: n 本を同時に当てる。結果の行は的が終わった順に出し、走行の記録は番号の順。入口を止めると、どの走らせ役の組も止め、どの写しも消す。既定は 1。
- 空いている時の点検のため: `--only-keys <file>`（鍵を 1 行 1 つ書いた的だけ。台帳に無い鍵は言う）、`--result-json <file>`（鍵 → 結果と、鍵 → 秒。写しと build を含む）、`--base-cache <file>`（土台を測り — `--baseline` を含む — HEAD が同じで木に汚れが無い間は使い回す。全部 pass でない土台は書かない）。
- `-k` は file（repo の根からの道なので、`plugins` のような頭の語はほぼ全部に当たる）、狙いの検査の名前、狙いの検査の id（ちょうど同じとき）に当てる。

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

`mutation-results.ts merge` は、分割した結果が HEAD の台帳の 1 回の通しのとき（同じ commit で、どの的にも結果がちょうど 1 つ）だけ書きます。違えば理由を言い、何も書きません（終了値 2）。終了値 1 は、要約を書いたうえで、生き残りか、判定できない的か、動きが変わらないと宣言したのに赤い的が在ることを表します。鍵の file・結果・この道具は、対象の repo の外に置きます。中に置くと「commit していない変更」になり、`merge` がその結果を断ります。要約に書くのは、数と commit と、的ごとの鍵（中身から作る）と `red`・`survived`・`equivalent`（動きが変わらないと宣言した的）・`not_judged:<結果の語>` です。コードと試験の名は書きません。中身の変わった的は鍵が変わるので、`check` は「記録なし」に数えます。`equivalent` かどうかは、いまの台帳の宣言で決めます。`seconds` には、同じ鍵で的ごとの秒を残します。選んだ的の秒を足して、同時に走る数で割ると、走行の所要を見積もれます。

`mutation-due.ts` は、毎日の job のための道具です。全部の的を走らせるのは、最後の通しの走行から 10% 以上が変わったとき、7 日以上たって 1 本でも変わっているとき、比べる通しの走行が無いときです。それ以外は、`--since`（最後にうまくいった判定が見た版。渡さなければ最後の通しの走行）から変わった的だけを走らせます。変わったと数えるのは、的の file が変わったとき、的が名指す試験の file が変わったとき、的が新しいときです。試験の file が見つからなければ、試験の file がどれか 1 つ変わっただけで数えます。鍵を `--out` に書き、GitHub Actions では `mode`（`full`・`partial`・`none`）と `count` を `GITHUB_OUTPUT` に足します。終了値 2 は、決められず、何も書かなかったことを表します。clone には履歴が要ります（`fetch-depth: 0`）。最後の通しの commit が無ければ、全部の的を走らせます。

PR のときは `--changed-only` を付けます。枝が `--since` から分かれた後に変わった的だけを、何本でもそのまま出し、最後の通しの走行は見ません。的が名指す試験の行（`tests.json`）や走らせ方（`runners.json`）だけの変更は、的の変更に数えません。その commit がこの clone に無ければ、終了値 2 です。

## 言語

註は英語を先、日本語を後に書きます。人に見せる文は `src/messages.ts` の表から引き、`MAYNAE_LANG` → `LC_ALL`・`LC_MESSAGES`・`LANG` → 英語の順で言語を決めます（門と同じ規則）。機械が読む値は英語のままです: 結果の語と、人に見せる `unrunnable` の文の横に置く理由の鍵 `unrunnable_code`（`requires_missing`・`setup_failed`・`baseline_incomplete`・`baseline_not_pass`）。試験は言い回しでなく、文の鍵と理由の鍵で確かめます。まだ日本語だけの所（TODO）: 宣言の食い違い（`problems()`）、走行の記録の形の確かめ、amate の表の訳しの問題、setup の失敗の文。
