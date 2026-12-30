# vicara の要件

[English](overview.md)

vicara がしなければならないことを、部品ごとに並べます。部品ごとの要件は [parts.json](parts.json) に人が書き、約束・試験・的・file の欄は [台帳](../../.vicara/ledger/) から埋めます。この頁は直に直さず、`node packages/core/bin/requirements.ts overview --write` で作り直してください。

**約束**は、壊れてはいけない動き 1 つです。**試験**は、それが壊れると赤くなります。**的**は、試験が本当に赤くなるかを見るために、コードをわざと壊す場所です。

部品 59・有効な約束 938。約束にまだ結んでいない的が 0 あります。

部品を直す順は、要件 → 約束 → 赤くなる試験 → コード → この頁です。部品のコードを変えたのに約束が 1 つも変わらない PR は、CI が止めます。動きが同じなら、理由を commit 文に `No-Change: <file>: <理由>` と書きます。逆に、約束の文を変えたのに、その的が在る file が 1 つも変わらない PR も止めます。文だけの直しなら `No-Change: PRM-n code: <理由>` と書きます。

スキルと体（査読役など）の要件は [plugins/vicara/docs/requirements.md](../../plugins/vicara/docs/requirements.md)、D-nn の項目は [設計書](../design/00_index.md) に在ります。

## 検査が本当に壊れを捕まえるかを測る

### 走行の判定 (judge)

壊したときに赤くなった検査を、緑のまま・当たらない・走り切らないと分けて判じる。空の回・殺された回・時間切れの回を、うまくいったと読まない。

- 設計: D-09, D-11
- 的が壊す file: `packages/core/src/judge.ts`, `packages/core/src/runner.ts`, `packages/core/src/target.ts`
- 約束 9・試験 3・的 13

  - PRM-1: 土台が全部緑かを判ずる器が、空を緑と読まない
  - PRM-2: 名前が動いたかを判ずる器が、増えた側だけを見る
  - PRM-5: 完走の判定 — 打ち切り・\`rc=0\`・\`rc=1\` で数が足りる回は、完走と読む
  - PRM-6: 完走の判定 — 死んだ子・固まって殺した子を「完走」と読まない
  - PRM-7: 完走の判定 — 件数が土台に届かなくても、\`rc=0\` なら完走
  - PRM-8: 判定が \`finished()\` を呼び、死んだ回を別の文言で書く
  - PRM-10: 完走の判定 — 母数が無ければ「完走」と言わない
  - PRM-51: 判定の部品（TypeScript）が、記録した Python の器の答えと同じ答えを出す
  - PRM-54: 1 対 1 の対応を求める的（exact）は、打ち切らず短い台本も使わず、ほかも赤くなれば not\_exact

### 壊す前の土台 (schedule)

壊す前に、壊していない状態が緑で、最後まで走ったことを確かめる。土台が信用できない的は当てない。

- 設計: D-30
- 的が壊す file: `packages/core/bin/run-mutation.ts`, `packages/core/src/runner.ts`
- 約束 2・試験 2・的 2

  - PRM-9: 土台も「緑」だけでなく「最後まで走った」ことを見る
  - PRM-11: 土台が信用できない的は当てない（的ごと。2026-10-06 の切り替えの PR で、回ごとに止める形から変えた。オーナーさんの決め）

### 試験の走らせ役 (runner)

的に要る試験だけを短く走らせ、それで決まらなければ丸ごとで当て直す。途中で止めても、子の過程・写し・印を残さない。答えの決まった錨を先に確かめる。

- 設計: D-05, D-17, D-22, D-30, D-31
- 的が壊す file: `.github/workflows/mutation-auto.yml`, `.github/workflows/mutation.yml`, `.vicara/ledger/promises.json`, `packages/core/bin/mutation-due.ts`, `packages/core/bin/mutation-results.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/amate-runners.ts`, `packages/core/src/anchor-gate.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/judge.ts`, `packages/core/src/ledger.ts`, `packages/core/src/line-adapter.ts`, `packages/core/src/load.ts`, `packages/core/src/mutation-due.ts`, `packages/core/src/mutation-results.ts`, `packages/core/src/promise-gate.ts`, `packages/core/src/report.ts`, `packages/core/src/requires.ts`, `packages/core/src/runner-record.ts`, `packages/core/src/runner.ts`, `packages/core/src/select.ts`, `packages/core/src/target.ts`, `plugins/vicara/hooks/anchor-guard.mts`, `plugins/vicara/scripts/mutation_auto.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 約束 55・試験 95・的 228

  - PRM-24: 必要な節だけ: 事前確認で落ちた台本は、落ちた理由
  - PRM-25: 必要な節だけ: 短い台本で赤くならなければ、丸ごとで当て直した結果を返す
  - PRM-26: 必要な節だけ: 丸ごとで当て直す前に、短い台本の file を複製から消す
  - PRM-35: 変異試験の 1 回（run\_contract）は、専用の一時の置き場を渡し、終わったら消す
  - PRM-43: SIGTERM でも後始末（印・写し）を通す
  - PRM-44: 本番の命令（手元 CI・GitHub の CI・空いている時の点検）は、何かを当てる前に必ず錨を確かめる（--no-anchors を付けない）
  - PRM-45: 点検が群れごと KILL しても、走らせ役・写し・印を残さない（走らせ役は別の組なので、入口が書いた組の file から止める）
  - PRM-47: 錨（答えの決まった的）の file を書き換える呼び出しは、そのターンの利用者自身の発言に許しの語があるときだけ通す（弱めるには人の承認。骨子 4.4・従属 9）
  - PRM-117: 約束の台帳を書き換える呼び出しは前と後を比べ、約束を足すのは通し、弱める（消す・保留か引退へ・種類を軽く・候補でない約束の文の書き換え・schema を下げる）のは、そのターンの利用者自身の発言に許しの語があるときだけ通す（骨子の引退と追…
  - PRM-130: 意味の同じ変異と理由つきで宣言した的は、赤くならなければ走行を落とさずに別に数え、赤になれば宣言の誤りとして走行を落とす
  - PRM-147: 変異の走行の記録は、走行の始めと終わりの混み具合（1・5・15 分の平均）・1 分平均の最大・同時に走っていたほかの重い走行（変異の走行・手元 CI・契約試験）の最大数を残し、的ごとには終わったときの 1 分平均を残す
  - PRM-217: 変異の短い台本: 束ね役（run\_contract.mts）の表の行ごとに、名前の頭（器が書き写した \`TS の試験 \<file\>: \` の形）で台本が作れる
  - PRM-218: 変異の短い台本の 2 段: 狙う試験 1 本だけの台本が変異なしで緑で走り切らなかったときだけ、file 丸ごとの台本（wide\_cmd）で確かめ直す
  - PRM-219: 空いている時の点検が、手元 CI の短い台本で赤にした新しい的を確かめ直すときは、狙う試験の file 丸ごとの台本（2 段め、wide\_cmd）だけを使い、1 段め（狙う試験 1 本）は使わない
  - PRM-220: 必要な節だけ: 台帳に新しく足した的も、①変異なしで緑・②赤くなければ丸ごと の安全装置つきで短い台本で当て、記録に sliced\_new と残す
  - PRM-221: amate の走らせ役の行は、汎用と同じ形の slice（短い台本）を持てる
  - PRM-222: requires の postgres は、DATABASE\_URL が在る・psql でつながる・その役割がデータベースを作れる の 3 つがそろったときだけ足りていると言う
  - PRM-223: 必要な節だけ: 走らせ役の slice の pristine に挙げた file（短い台本を自分で作り走らせる束ね役）への変異も短い台本で当てる
  - PRM-224: 必要な節だけ: 走らせ役の slice に base\_out があれば、土台は走り切った生の出力を持ち、① と変異の写しのその道に置いてから短い台本を作る（丸ごとの回の前に消す）
  - PRM-225: 契約試験の束ね役は、狙いが全体の検査（名前は一意・約束の一覧・expect\_red はちょうど 1 件・実在する）なら、土台の出力から走った名前を読み、全体の検査自身の名前は除いて、全体の検査だけを走らせる計画を書く
  - PRM-226: 空いている時の点検は、持ち越しの的が無い間、ふつうの束の後に、最後に全員で採点した時刻が古い的を少し（既定 3 本）選び、短い台本も早止めも使わずに全部の検査を最後まで走らせて当てる（全員で採点）
  - PRM-391: 走らせ役が node の tap を読むときは、名前の中の逃がした字（「\\\\」「\\#」「\\n」）を元に戻してから試験の名前と合わせる
  - PRM-399: 約束試験の走らせ役の隔離の検査は、その日の使用量の記録（usage/rate-日付.jsonl）を、全部の行が試験でない会話のものなら他人のものと読み、試験の行が 1 行でもあれば漏れと読む
  - PRM-418: 空いている時の点検は、ほかの repo の台帳（既定は maynae の .vicara/ledger/）も当てる
  - PRM-420: 約束の門の芯は、Bash の命令のうち読むだけの段（パイプのどの部分も読む命令で始まり、リダイレクト・$(・逆引用符・プロセス置換の無い段）を、台帳の名前と書く形を命令全体で探す前に外す
  - PRM-462: この repo の約束カードの origin.commit は、いまの履歴（HEAD から辿れる commit）に在る
  - PRM-863: 試験の束ねは、本物の台帳に試験の行が混ざれば汚染と読み、ほかの所の記録は汚染と読まない
  - PRM-864: 試験の束ねは、子に専用の一時の置き場を渡し、止まった走らせ役が残した file も漏れと読む
  - PRM-865: 的 1 つを短く当てる台本は、試験 1 本だけを走らせる型を、名前の字のまま先頭から当てて作る
  - PRM-866: 試験の束ねは、時間の上限で止めた行を「時間切れ N 秒」と書き、出力が空でも理由が読める
  - PRM-889: 空いている時の点検は、vicara 自身の束も重い走行の枠の札を 1 枚持って走らせ、束ごとに返す
  - PRM-940: 走らせ役の検査の行は、印と名前に分け、タブの後ろの註を名前に入れず、検査の行でない行は読まない
  - PRM-941: どの試験の名にも当たらない落ちた行は、判定に使わず名前を返す
  - PRM-943: 走らせ役の出力は、多バイトの字が塊の境目で割れても、その行を落とさず読む
  - PRM-977: 試験 1 本だけの短い台本は、狙う試験が 1 本も走らなければ失敗を 1 行刷り、走ったと読ませない
  - PRM-978: 試験の束ねは、落ちた file の行の注に、落ちた試験の名前と誤りの頭を stack 抜きの 1 行で書く
  - PRM-983: 早く止める走行は、止めない走行と同じ判定を出す
  - PRM-984: 走らせ役は、壊した後の写しの中で準備の命令を走らせ、宣言した環境変数だけを足し引きする
  - PRM-985: 時間切れの試験は、止まれの合図を無視する子も孫も残さず、上限で終わる
  - PRM-1091: 決まった壊し方で作った的の全部を、GitHub の mutation-auto.yml が週 1 回と手で押したときに分けて当て、結果を 1 つに合わせる
  - PRM-1092: mutation-due.ts は、repo の変異試験の的を今日どれだけ走らせるかを決める
  - PRM-1093: run-mutation.ts は、的ごとにかかった秒（写しと build と試験を含む）を結果の file に残す
  - PRM-1094: run-mutation.ts は、追跡中の symlink が在る repo でも、木に変更が無ければ結果の file に版（head）を書く
  - PRM-1095: mutation-due.ts に --changed-only を付けると、枝が --since の版から分かれた後に変わった的だけを出す
  - PRM-1096: run-mutation.ts は、前の版の台帳の鍵を、いまの台帳と同じ読み手で読む
  - PRM-1101: GitHub の mutation.yml は 1 日 1 回、台帳の的のうち今日当てる分を mutation-due.ts で決める
  - PRM-1102: mutation.yml は、選んだ的を 8 つに分けてちょうど 1 度ずつ当てる
  - PRM-1103: mutation.yml は、全部の的を当てた回の結果を、新しい枝の PR にする
  - PRM-1105: 決まった壊し方（deny の行を消す・if を false に・比べる向きを逆に・return true と false を入れ替える）で、専用の試験の file を持つ門ごとに 1 行の変異の的を作る
  - PRM-1107: 変異の走らせ役は、写しを消せないと約 6 秒まで消し直す
  - PRM-1108: 変異の走らせ役は、写しを消す間もほかの的を止めない
  - PRM-1109: 変異の走らせ役は、時間切れか早い打ち切りで試験を止めるとき、自分の組へ移った孫のプロセスも止める
  - PRM-1110: 錨の門は、利用者がターンの途中に送った発言が塊の並びで記録されていても、文の塊をそのターンの利用者の言葉として読む
  - PRM-1113: 決まった壊し方の的の週 1 の走行は、専用の試験が赤にしなかった的だけを、門の file の名を書いたほかの試験の file でも当て直す
  - PRM-1136: 自動の的の週 1 の走行は、壊す前から緑でなくて使えなかった試験の file の名を、終わり方（赤・時間切れ・途中で落ちた）と一緒に、一覧に出す

### 壊すための写し (workspace)

壊すのは写しだけで、原本は 1 バイトも変えない。写しから本物の置き場へは送れない。

- 設計: D-30
- 的が壊す file: `packages/core/bin/run-mutation.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/runner.ts`
- 約束 8・試験 8・的 9

  - PRM-28: 変異の写しは、原本と同じ HEAD を持つ
  - PRM-29: 変異の写しからは、本物の置き場へ押せない
  - PRM-30: 変異の写しの取り先も、本物の置き場を指さない
  - PRM-31: 変異の土台は、原本でなく写しの中で走らせる
  - PRM-38: 土台の使い回しは、同じ版で測ったものだけ
  - PRM-480: 的を当てても、原本は 1 バイトも変わらない
  - PRM-942: 変異の芯は、宣言した link\_dirs の dir を写さず元への道を張り、依存を使う試験を写しの中で走らせ、元を変えない
  - PRM-986: 変異の写しは、作業木から取っても、git から見た file の一覧・状態・参照・今の枝が元と同じ

### 差分から的を選ぶ (select)

PR では、変えた所に関わる的を選んで当てる。共有の土台が変わったときは標本を当て、残りを持ち越しに積み、黙って落とさない。

- 設計: D-30
- 的が壊す file: `packages/core/data/full-when.json`, `packages/core/src/deps-map.ts`
- 約束 10・試験 13・的 20

  - PRM-15: 変異の絞りは、プラグインの外の的も選ぶ
  - PRM-16: 変異の絞りは、プラグインの中の的も今までどおり選ぶ
  - PRM-17: PR の絞り: 共有の土台に触れたら、土台を読む門の的から file ごとに 1 本の標本を当て、残りは持ち越す
  - PRM-41: 器に触れたら、判定の道と file ごとの標本を当て、全件は持ち越す
  - PRM-42: 同じ土台の持ち越しがたまっていたら、土台を読む的を全部当てる
  - PRM-49: 全件に戻る条件の手書きの一覧は、どの土台も根拠（読み手が閾値以上か、理由の宣言）を持つ
  - PRM-50: 全件に戻る条件の決め（向き・閾値）は環境変数で切り替わり、どの決めで走ったかが地図に残る
  - PRM-215: PR の絞り: TS の試験 file を触ったら、その file の検査を狙う的を選ぶ（ほかの TS の試験の的は選ばない）
  - PRM-366: PR の絞りの入口（contract\_tools.mts の main）は、引数が欠ければ rc 2、宣言が両方あれば rc 1 で終わり、宣言していない資料の的を外して残した的の鍵を --out に書き、持ち越しを点検の台帳に積む（MA…
  - PRM-1061: PR の絞りは、的の一覧が 1 MiB を超えても、前の版の一覧と比べて、足した・書き換えた的だけを新しいと数える

### 走行中の印 (lock)

的を当てている間は印を置いて周りに知らせ、終わったら消す。

- 設計: D-30
- 的が壊す file: `packages/core/bin/run-mutation.ts`
- 約束 2・試験 2・的 2

  - PRM-36: 変異器が、道ごとの名前で印を置く
  - PRM-37: 変異器が、走行中に印を置いて、終わりに消す

### 走行の記録と約束の報告 (report)

的ごとの結果を、記録だけから判定をやり直せる形で残す。約束ごとに、反応する・しない・まだ試していない・壊し方が無いを名指し、検査の重なりも出す。

- 設計: D-09, D-12, D-13, D-14, D-15, D-16, D-28, D-30
- 的が壊す file: `packages/core/bin/mutation-results.ts`, `packages/core/bin/report-promises.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/mutation-results.ts`, `packages/core/src/promises.ts`, `packages/core/src/record.ts`, `packages/core/src/report.ts`, `packages/core/src/runner.ts`, `packages/core/src/shadow.ts`
- 約束 19・試験 18・的 65

  - PRM-14: 進捗: 的が終わるたびに 1 行出す（2026-10-06 の切り替えの PR で、Python の器の母数から TS の入口の的ごとの行に変えた）
  - PRM-40: 的ごとの判定の file は、全部当て終えた後にだけ書く
  - PRM-46: 台帳と走行の記録から、死んだ検査・退いた番号・重なり（確か／下限）・足りない約束（抜き打ち）を名指す（骨子の独立項の出力）
  - PRM-48: 走行ごとに、的ごとの判定を約束の形で残す（出口 2 つとも。2026-10-06 の切り替えの PR から TS の入口が書く）
  - PRM-53: 記録の部品（TypeScript）が、走行の記録の形の約束を器（Python）と同じに検める
  - PRM-55: 走行の記録の欄だけから、TS の判定の部品が器と同じ結果をやり直せる（影の判定）
  - PRM-119: わざと担当を重ねた約束の組（多層防御）は、カードに相手と理由を宣言でき、報告は宣言した組を重なりの名指しから外して別に数える
  - PRM-120: 報告は名指した重なりの組ごとに、材料が支える原因の候補（壊し方が粗い・検査が粗い・約束の重複・作りの共有）を添え、まとめる・分けるの候補を出す
  - PRM-122: 両立しない約束の組をカードに相手と理由で宣言でき、報告は両方が現役の組を向きなしで名指す（どちらを採るかは優先順位で決める）
  - PRM-129: 報告は約束ごとに名指す（反応する・反応しない・まだ試していない・壊し方をまだ作っていない）
  - PRM-227: 約束の報告の重なり（狙いに加えてほかの検査も赤くした壊し方）は、鍵ごとに最も新しい丸ごとの行（短い台本でも早止めでもなく、判定のついた行）があり、最も新しい行がまだ狙いを赤くしている間は、丸ごとの行を読んで確かとし、その行を測った版を添える
  - PRM-400: 約束の報告は、文の無い札では要件の詳細の番号（detail）を文の欄に出す
  - PRM-981: amate の走らせ役の表と台帳は、入口で訳して読み、訳せない行があれば推測せずに止まる
  - PRM-987: 報告の一覧を上限で切ったら、残した数を必ず言う
  - PRM-1040: 変異試験の通しを分割して走らせるとき、どの的もちょうど 1 つの分割に入る（mutation-results.ts の pick）
  - PRM-1041: 分割した変異試験の結果は、いまの commit の台帳の全部の的に結果が 1 つずつ在るときだけ 1 つの要約にまとめる
  - PRM-1042: 変異試験の要約には、的の鍵と結果の語（赤・生き残り・動きが変わらない宣言・判定できない）と数だけを書き、的の中身は書かない
  - PRM-1043: 変異試験の要約をまとめたとき、生き残りか判定できない的が在れば、要約を書いたうえで終了値 1 で知らせる
  - PRM-1044: 要約をいまの台帳と照らすとき、中身の変わった的と結果の読めない的は「記録なし」に数える

### 的の宣言と、ほかの repo (target)

どの repo も、自分の台帳に的・試験・走らせ方を宣言すれば測れる。食い違う宣言は、壊す前に名指す。1 つの的が変えるのは小さな 1 か所だけにする。

- 設計: D-03, D-04, D-05, D-06, D-09, D-10, D-17, D-28, D-29, D-30
- 的が壊す file: `.vicara/ledger/promises.json`, `.vicara/ledger/requirements.json`, `docs/design/00_index.md`, `packages/core/bin/compare-runs.ts`, `packages/core/bin/ratchet-target.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/anchors.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/contract-adapter.ts`, `packages/core/src/promises.ts`, `packages/core/src/report.ts`, `packages/core/src/runner-record.ts`, `packages/core/src/runner.ts`, `packages/core/src/select.ts`, `packages/core/src/target.ts`
- 約束 15・試験 20・的 80

  - PRM-56: 対象の宣言の食い違い（知らない検査・約束・走らせ役、何も壊さない変異）を名指しし、走らせ役の出力の「走り切らなかった」を赤と分ける
  - PRM-57: ratchet 自身を最初の対象にする宣言（.ratchet/）が食い違い 0 で、的の表から作り直しても同じ
  - PRM-58: 汎用の芯が、対象の repo を写して 1 本ずつ壊して走らせ、赤・赤くない・届かない・走り切らない・判定できないを分け、原本を変えず、写しを消し、写しから本物の GitHub に届かない
  - PRM-59: 芯の結果を、今の器と同じ形の走行の記録（run-record/1）にし、的の鍵は今の器と同じ式で作る（新旧を同じ記録・同じ鍵で比べるため）
  - PRM-60: 今の器と新しい芯の走行の記録を、的の鍵ごとに最新の行で並べて比べ、分かれてよい所（not\_red と unjudged）と比べない所（died）を食い違いと混ぜない
  - PRM-61: 番号の代わりに --all・--changed \<ref\>・-k で的を選ぶ
  - PRM-62: 何も当てる前に、作りで答えが決まる錨（data/anchors.json。判定の種類ごとと、出力の形ごとの必ず赤／必ず赤くない）を、その回の --early で確かめ、1 本でも違えば 1 本も当てず記録も書かない（rc=3）
  - PRM-63: 空いている時の点検のために、鍵を書いた file の的だけを当て（台帳に無い鍵は言う）、当てた的ごとに鍵 → 結果を書き、同じ HEAD で汚れの無い木では土台を使い回す
  - PRM-65: どの約束も 1 つの形（約束カード）で持ち、引退は種類に合う承認と後継を要し、台帳の変わり方（消さない・使い回さない・現役の文を書き換えない・移れない状態へ移さない・種類を黙って軽くしない）を守らせる（骨子の引退と追加の組・歯止め）
  - PRM-115: 設計書の項目と約束カードを 2 つの向きで突き合わせる（実装済みの項目はカードが指し、一部・未実装の項目は実装する段を書き、未実装の項目をカードが指さない。現役のカードはどれも設計書の項目を指し、その番号は対応表と章に在る）
  - PRM-121: 壊し方の作り方の決まりを守らせる: 1 つの壊し方が変えるのは連続した 1 か所で 2 行以内（広いなら理由を台帳に書く）、壊し方が 1 通りだけの約束と抜き打ちの数を報告に出す
  - PRM-210: -j n（MAYNAE\_MUT\_JOBS も）で n 本を同時に当て、結果は 1 本ずつと同じ
  - PRM-254: 変異試験の入口は、走り始めに木の写しを 1 度だけ取り、的ごとの写し・土台・壊していない file をその写しから作る
  - PRM-258: 変異試験の入口は、走り始めの写しに自分の object を持たせる（alternates 越しに読む object を自分の pack にまとめ、alternates を外す）
  - PRM-982: 変異の入口は、約束の file が在れば読み、repo の外に置いた台帳も読み、走らせ役の命令に台帳の置き場を渡す

### 空いている時の点検 (idle)

誰もこの機械を使っていない間だけ、古い的から順に自分で点検し、きれいに止まり、読む物が在るときだけ知らせる。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/mutation_idle.mts`
- 約束 18・試験 28・的 38

  - PRM-851: 空いている時の点検は、変異試験の走行の印を門と同じ置き場で読み、生きた走行と点検どうしの錠が在る間は始めない
  - PRM-852: 空いている時の点検は、他の走行の印で 4 時間止まり続けたら、知らせ先ごとに便を 1 通だけ書く
  - PRM-853: 空いている時の点検は、持ち越しの的を先に、次に最後に当てた時刻が古い的から当てる
  - PRM-854: 空いている時の点検は、判定できなかった的の時刻を進めない
  - PRM-855: 空いている時の点検は、判定できない的を同じ版では当て直さず、決まった版の数だけ続いたら 1 回だけ知らせる
  - PRM-856: 空いている時の点検は、会話の記録の末尾の行が新しいか、記録が 1 本も読めなければ、空いていないと読む
  - PRM-857: 空いている時の点検は、夜は会話の記録を見ずに走り、人の入力は夜も見る
  - PRM-858: 空いている時の点検は、止めるとき子の群れごと止め、孫を残さない
  - PRM-859: 空いている時の点検は、束と束の間では、自分の並列の分を負荷の上限に足して見る
  - PRM-860: 空いている時の点検は、丸ごとの確かめの後、最初の束の前にも空いているかを見直す
  - PRM-861: 空いている時の点検は、変異の器を nice だけで下げて起こし、背景の扱いにはしない
  - PRM-862: 空いている時の点検は、手元 CI の予約の時刻までは始めない
  - PRM-886: 空いている時の点検は、記録の行に時刻を付け、便が読まれたかの確かめを前に読んだ位置から続け、空いていない回にもその位置を残す
  - PRM-912: 空いている時の点検は、電源につながっていない・人の入力が最近在る・入力が読めない機械では始めない
  - PRM-913: 空いている時の点検は、毎朝の記録集めが 30 時間止まったら、知らせ先ごとに 1 回知らせる
  - PRM-1010: 空いている時の点検は、走行の印の番号をほかの利用者の過程が使っていても、その過程が印より後に始まったなら走行に数えない
  - PRM-1104: 空いている時の点検に --no-targets を渡すと、知らせの便が読まれたか・ほかの走行の印で止まっていないか・毎朝の記録集めが止まっていないかの確かめと、モデルの測り直しだけをして、的は 1 本も当てずに終わる
  - PRM-1114: 空いている時の点検は、--no-targets で走るとき、確かめのほかに何もすることが無い回も、記録に 1 行を書いて終わる

## 約束・的・結びを台帳で守る

### 鍵 (key)

同じ中身には必ず同じ鍵を、違う中身には違う鍵を付ける。別の中身の記録と取り違えないようにする。

- 設計: D-22, D-30
- 的が壊す file: `packages/core/src/content-key.ts`, `packages/core/src/ledger.ts`, `plugins/vicara/scripts/ci_local.mts`
- 約束 5・試験 7・的 14

  - PRM-33: 読むだけの鍵のコマンド（TypeScript）が、review-recorder と同じ鍵を出す
  - PRM-39: 的の鍵は台帳の項目の中身から作る
  - PRM-52: 台帳の部品（TypeScript）が、変異の器（Python）と同じ的の鍵を出す
  - PRM-839: 鍵を出す命令は、頼まれた木と使う木が違えば答えず、どの木の鍵かを言う
  - PRM-968: 中身の鍵は、commit の有無によらず同じ中身なら同じで、中身が変われば変わる

### 台帳の読み方 (ledger)

ほかの repo の台帳の的にも同じ決まりで鍵を付け、結果を報告に結べるようにする。

- 設計: D-22, D-24
- 的が壊す file: `.vicara/ledger/promises.json`, `packages/core/bin/bindings.ts`, `packages/core/src/runner.ts`
- 約束 11・試験 17・的 15

  - PRM-128: 外の対象の台帳の的が鍵を持たないとき、台帳を読む口は中身から ratchet 自身の台帳と同じ式で鍵を作る
  - PRM-792: 約束の一覧のどの約束も、部品と由来を持ち、的か、的が無い理由を持つ
  - PRM-793: 約束が挙げる検査の名は、実際に走った検査の名前のちょうど 1 本に当たる
  - PRM-794: 約束の一覧の部品の註は、約束が 0 本の部品だけに「まだ棚卸ししていない」と書き、名簿に無い部品の註は見つける
  - PRM-795: 変異の器を狙う的は、台帳に在る約束を指す
  - PRM-796: 的の expect\_red は、ちょうど 1 件の検査を指す
  - PRM-938: どの的も、選んだ者を名乗り、作った者以外が選んだ的が 1 件以上ある
  - PRM-939: 的の find は本体に実在し、組でまとめて当てても全部届く
  - PRM-958: 変異の台帳の exact の欄は、真か偽だけで書く
  - PRM-1016: 走った検査の名は、全件でどれも 1 回だけ出る
  - PRM-1131: 約束と試験の結び（\`bindings.ts\`）は的から書き出し、人が足した結びを消さない

### 約束の番人 (promise-guard)

約束を足すのは自由だが、弱める・引退させる・消すには、オーナー自身の一言が要る。その枝が足したばかりで、まだ main に無い物は、一言なしで直せる。期限つきの許しは、本人が打った物だけを、その日の終わりまで認める。

- 設計: D-05, D-06, D-22
- 的が壊す file: `packages/core/bin/promise-gate.ts`, `packages/core/src/promise-gate.ts`, `packages/core/src/standing-scan.ts`, `plugins/vicara/hooks/analogy-guard.mts`, `plugins/vicara/hooks/ledger-watch.mts`, `plugins/vicara/hooks/promise-guard.mts`
- 約束 15・試験 21・的 41

  - PRM-118: 約束を人の一言なしに弱めさせない
  - PRM-277: 約束の門の芯は、origin が人の行の \`allow PROMISE until YYYY-MM-DD\` を、その日の終わりまで（行の日から最長 14 日、暦の日）後のターンでも許しと読む
  - PRM-282: 約束の門の口は、期限つきの許しで通した判定の行に standing（最後の日）を付け、利用者に知らせる（systemMessage）
  - PRM-284: 期限つきの許しは、利用者が打った行（promptSource が typed か queued）だけから読む
  - PRM-285: 約束の門の芯は AMATE の台帳（deploy/layers/sonrisa/ratchet/promises.json）もこちらの台帳と同じく守る
  - PRM-287: 約束の門の口は、台帳（かその folder）を持ち芯の無い repo を見張られていると読む（plugin に芯が在るとき）
  - PRM-288: 約束の門の芯の入口は、会話の記録の後ろ 4 MB より前にある期限つきの許しの行も読む
  - PRM-289: 末尾より前の許しの行を探す控えは位置だけを持ち、毎回その位置の中身を記録から読み直して、許しの形を含む丸ごとの行だけを返す
  - PRM-291: 末尾より前の許しの行を探す控えには、人が書いた行（利用者の行か待ち行列の命令）だけを入れ、Claude の文や道具の結果が引用した許しで本物を押し出さない
  - PRM-998: 門の口が持つ写し（守る道・答えの一覧・本文の欄）は、判定の芯の一覧と同じ
  - PRM-999: 上流の commit が消した試験の分だけ約束を狭める書き込みは、git で確かめられたときだけ許しの語なしで通す
  - PRM-1006: 約束の台帳は、置き場の新旧の名・別の system の置き場・整えない道で書かれても、folder ごと動かす・消す命令でも守る
  - PRM-1007: 台帳の残りの file（的・試験・走らせ役・対象）は、足すのは通し、消す・変えるのは許しの語を要る
  - PRM-1088: 約束の門は、手元の origin/main の先端にも、枝の分かれ目にも無い約束と台帳の行（その枝が足した物）を直す・消す Edit・Write を、許しの語なしで通し、どちらかに在る物を弱める書き込みは今どおり止める
  - PRM-1089: main の側が分からないとき（git が答えない・origin/main が無い・遠くの既定の枝が main でない・分かれ目が無い・main にその file が無い・JSON でない）、約束の門は枝が足した物とみなさず、今どおり許し…

### 守る file の見張り (ledger-watch)

台帳や門の file が、門を通らない道で変わったら気づいて止め、約束を弱める変更は元へ戻す。遠くの main から来た変更と、門を通った変更は止めない。

- 設計: D-05, D-06, D-22, D-33
- 的が壊す file: `plugins/vicara/data/watch-extra.json`, `plugins/vicara/hooks/ledger-watch.mts`, `plugins/vicara/hooks/promise-guard.mts`, `vicara/oss/publish-shape.mts`
- 約束 43・試験 86・的 134

  - PRM-175: 守る台帳と門の file（約束・錨・人が選ぶ門の芯が守る 16 本）が、門を通らずに道具の前後で変わったら（名前を割った命令・HEAD を動かさない git checkout など）、ledger-watch は道具の後で止めて前の中身に…
  - PRM-176: ledger-watch は、門を通った Edit・そのターンの利用者自身の allow の語・HEAD を動かした git の操作で守る台帳が変わっても止めない
  - PRM-177: ledger-watch が守る file の写しは、3 つの門の芯（約束・錨・人が選ぶ門）が守る一覧と同じ 16 本で、芯の側に足した file を見落とさない
  - PRM-189: ledger-watch は、道具の間に HEAD が動き（rebase・merge）、約束の台帳の中身が新しい HEAD と同じで、そのカードがどれも id ごとに JSON の値まで「道具の前の HEAD の台帳」か「載せ直した先の台…
  - PRM-230: 約束の台帳の名前を含む Bash の命令は、走る前には止めない
  - PRM-234: ledger-watch は、道具の窓の外で見張りの file が変わったとき、その中身が遠くの main（refs/remotes/\<遠く\>/main）の先端と同じなら通す（消えたのが先端でも無いのも同じ）
  - PRM-235: ledger-watch が遠くの main の先端と比べるときは、手元の遠くの枝の控えを信じず遠く（main の枝の遠く、無ければ origin）に git ls-remote で聞き、写しの HEAD がその答えの commit に立…
  - PRM-237: ledger-watch は、道具の前に道具の窓の外で見張りの file が変わったとき、git\_remote\_main で通すのは、窓の外が残した中身（道具の前の控え）も HEAD の中身と同じときだけ
  - PRM-238: ledger-watch は、道具の前に道具の窓の外で見張りの file が変わったとき、git\_moved・git\_union で通すのも、窓の外が残した中身（道具の前の控え）が HEAD の中身と同じときだけ
  - PRM-239: ledger-watch は、道具の前に道具の窓の外で HEAD が前から在った commit へ動き、見張りの file がその commit の中身なら、道具の後も Stop でも止めない（窓の外の中身の確かめが、正しい HEAD の…
  - PRM-243: ledger-watch は、道具の中で門か約束の芯か git\_moved・git\_union が通した file の中身を、判じた中身のまま repo（根の commit）と file ごとに、この機械のセッションで分け合って控える
  - PRM-245: ledger-watch は、HEAD の file の中身を作業木に書き出す形（改行の変換と smudge を通す）で数え、道具の前の作業木の中身と比べる
  - PRM-246: ledger-watch は、遠くの main を遠くの main、無ければ master の先端として遠くに聞き、ターンの頭から数える寄せ集めの候補にもその先端を足す
  - PRM-247: ledger-watch は、HEAD の動きと寄せ集めを、commit の枝や時刻でなく、repo で信じる中身（repo・file・中身）で通す
  - PRM-248: ledger-watch は、ターンの頭で、どれかのセッションの道具がまだ走りうるとき（1 時間より新しく、そのセッションの最後の Stop より新しい控えがある）、ターンの間に来た commit の中身も、ターンの頭で見た中身も信じない
  - PRM-249: ledger-watch は、道具の前に後ろで走らせる Bash（run\_in\_background）を見たら repo に印を付け、それから 1 時間のターンの頭では、ターンの間に来た commit の中身も、ターンの頭で見た中身も信じ…
  - PRM-250: ledger-watch は、このターンの道具が作った commit へ道具の窓の外で HEAD を動かしても、git\_moved・git\_union で通さない
  - PRM-251: ledger-watch は、止めた Stop の後も、このターンの道具が作った枝の中身を信じない
  - PRM-252: ledger-watch は、前の道具が作った commit へ次の道具の中で HEAD を動かしても通さない
  - PRM-253: ledger-watch は、このセッションの道具が作った commit（枝に残したもの・reset で外して後で枝を付け直したもの・注釈つき tag）の中身を、後のターンでも信じない
  - PRM-278: ledger-watch は、Bash が約束の台帳を弱めたとき、芯の比べが期限つきの許しで通せば戻さずに通し、行に standing（最後の日）と弱めた約束を残して利用者に知らせる
  - PRM-280: ledger-watch は、期限つきの許しが切れていなければ、Bash が変えた約束の門の file を戻さずに通し、利用者に知らせる
  - PRM-281: ledger-watch の期限つきの許しの読み方は芯の standingUntil と同じ（同じ行を両方に流して最後の日がそろう）
  - PRM-283: ledger-watch は、期限つきの許しを道具の窓の中（利用者に知らせが出る所）でだけ使う
  - PRM-286: ledger-watch は、台帳（消した後ならその folder）を持ち芯の無い repo では plugin 自身の芯で前と後を比べる
  - PRM-290: ledger-watch も、会話の記録の後ろ 4 MB より前にある期限つきの許しの行を、芯と同じ部品の写しで読む
  - PRM-344: ledger-watch は、一覧から落ちた file でも根からの道が守る一覧に在れば、その組で判じる（芯の無い repo で台帳を folder ごと消して芯が見つからなくなっても、カードの台帳の組に落とさず、その組の許しの語か戻すこ…
  - PRM-375: ledger-watch は vicara の語の file（plugins/vicara/data/gate-words.json）を錨の組で見張り、そのターンの利用者の allow ANCHOR なしに変えれば止める
  - PRM-377: ledger-watch の、芯の一覧に無い見張りの表 NOT\_IN\_CORE（data/watch-extra.json から読む）の中身は、試験がちょうど gate-words.json・env-defaults.json・watch…
  - PRM-378: ledger-watch は、芯の一覧に無い見張りの表を data file（plugins/vicara/data/watch-extra.json）から読み、その file 自身はコードに書いて錨の組で見張る
  - PRM-379: ledger-watch は、新しい HEAD に見張りの file が無いとき、HEAD そのものが遠くの main の歴史に在れば通す（file ができる前の main の commit への checkout・reset・bisec…
  - PRM-380: ledger-watch はターンの頭で見た指紋を、いま見張る file の分だけ上書きし、見張りから外れた file の前の指紋は残す
  - PRM-381: ledger-watch は、種まきのときに控えた遠く（名前と URL）と今の main の遠くが違えば、遠くの main を信じない（main の先と同じ中身・main の歴史に在る commit のどちらでも通さない）
  - PRM-382: ledger-watch は、種をまいた後に見張りの一覧へ足した名前を、その名前だけ最初の種と同じやり方（refs から道具が作った先を除く）でまき直す
  - PRM-448: ledger-watch は、公開の設定（.vicara/publish.json）を錨の組で見張り、HEAD より締めるだけの編集（行・exclude の道・語の一覧を足す、words から manifest へ）なら語なしで通し、緩め…
  - PRM-452: ledger-watch は、公開の設定の編集を遠くの main（種まきのときに控えた遠く）の設定と比べ、遠くに main が無い・この clone に無いなら締めたとは言わない
  - PRM-828: ledger-watch は、一覧から外れた守る file を、記録に残した組か、一覧から外した file の組の語で外せる
  - PRM-829: ledger-watch は、道具の窓の外で変わった台帳を、前に見た中身へ戻すまで外さず、今の道具の門の記録では通さない
  - PRM-830: ledger-watch は、古いセッションの鍵を引き取り、鍵が 4 秒空かなければ鍵なしで進んで、その回を記録に数える
  - PRM-831: ledger-watch は、遠くの答えが 2 秒より遅ければ待ちきらず、遠くの main と同じとは読まずに止める
  - PRM-997: 公開の書き出しに使う clone は見張らない
  - PRM-1090: 約束の門が「枝が足した物だけ」と判じて通した Edit は、通した訳と約束の番号を記録に残し、台帳の見張りの門もその記録を見て、道具の後にも返事の終わりにも止めない
  - PRM-1111: ledger-watch は、利用者がターンの途中に送った発言が塊の並びで記録されていても、文の塊から許しの語を読む

### 錨の番人 (anchor-guard)

答えの決まった錨は、測る器そのものを確かめる物なので、オーナーの一言なしに書き換えさせない。

- 設計: D-06, D-17, D-22
- 的が壊す file: `plugins/vicara/hooks/anchor-guard.mts`
- 約束 1・試験 2・的 3

  - PRM-102: 錨の file を人の一言なしに書き換えさせない

### 別のシステムの台帳のずれ (system-drift)

別のシステムの台帳が、いまのコードと合わなくなった所を名指す。読めない物は、合っていると数えずに知らせる。

- 設計: D-01
- 的が壊す file: `packages/core/src/system-drift.ts`
- 約束 1・試験 4・的 6

  - PRM-372: 別のシステムの台帳のずれの照合は、check-drift.sh の (a)(c) と同じ答えを出す: 的の find は取り出しの file にちょうど 1 回、台帳の番号の指し先は在り、引退した約束を指さない

### コードに付いてくる要件 (requirements)

有効な約束を持つどの部品にも、ふつうの言葉の要件が在り、この覧は台帳と一致する。部品のコード（門・台本・芯・送り口など）を変える PR は、その部品の約束も変えるか、動きが同じ理由を書く。

- 設計: D-29
- 的が壊す file: `.github/workflows/check-skills.yml`, `.vicara/follow.json`, `.vicara/ledger/mutations.json`, `.vicara/ledger/promises.json`, `docs/requirements/data/details.json`, `docs/requirements/data/dmodel.json`, `docs/requirements/data/links.json`, `docs/requirements/data/rows.json`, `docs/requirements/data/settings.json`, `packages/core/bin/ledger-fit.ts`, `packages/core/bin/requirements.ts`
- 約束 16・試験 22・的 40

  - PRM-481: 要件の覧 docs/requirements/overview.md と overview\_ja.md は、部品ごとの要件（parts.json、人が書く）に、台帳から引いた約束・試験の数・的の数・file を並べる
  - PRM-483: どの約束にも結んでいない的の数は、試験に書いた数と同じでなければ赤
  - PRM-490: 部品のコード（どの file かは .vicara/follow.json に書く: plugins/vicara の hooks（門と配線の hooks.json・registry.json）・scripts・evals・behavio…
  - PRM-887: 有効な約束の check に、太字の印（\*\*）を書かない
  - PRM-888: 台帳のどの名も届かない試験の数は、CI に書いた数と同じでなければ赤（増えたら約束を付け、減ったら数を下げる）
  - PRM-892: 試験を約束に結ぶ一覧（台帳の test\_binds.json、人が書く）は、走った試験だけを、有効な約束か「約束を言わない」理由のどれか 1 つに結ぶ
  - PRM-893: 試験を約束に結ぶ一覧の 1 行は、台帳のほかの名がまだ届いていない試験 1 本だけを指す
  - PRM-1035: PRM-490 の検査は、.github/workflows の yml と、スキルと係の本文（plugins/vicara と、取り込んだ maynae の skills の SKILL.md・agents の md）も見る
  - PRM-1080: 有効な約束の文が変わったのに、的でその約束と結ばれた file が 1 つも変わっていない PR は、GitHub の CI が、版を決めた req-tools の \`drift.ts --pr\` で赤にする（\`.vicara/follo…
  - PRM-1116: vicara の入口（命令・台本・workflow の job・門・作法・体。\`docs/requirements/inventory.sh\` が命令で並べる）は、どれも \`docs/requirements/data/rows.json…
  - PRM-1117: 要件詳細（\`docs/requirements/data/details.json\`）は、parts.json の部品ごとにちょうど 1 件在り、在る入口の行だけを指す
  - PRM-1118: 入口の表の行と outside は、どれも在処の目印（file と字）を持ち、その字は名指す file にちょうど 1 回在る
  - PRM-1119: コードが直に読む環境変数（\`process.env.名\`・\`env.名\`・\`env\["名"\]\`・\`env("名")\` の形。試験と取り込んだ maynae のコードは見ない）は、設定の表（\`docs/requirements/data/s…
  - PRM-1120: 設定・外部システム・データ・手順の表の行は、番号が重ならず、在る入口だけを指し、在処の目印の字は名指す file にちょうど 1 回在る
  - PRM-1121: PR のたびに、GitHub の CI が、版を決めた req-tools で \`docs/requirements/data\` の表を見る
  - PRM-1132: 約束の多い部品 \`behavior\` と \`publish-guard\` の要件詳細は、\`split\` で組に分かれる

### 文書と道具のつじつま (docs)

文書や名簿に書いた数・名前・道が、実物と合っている。知らないうちに増えたり減ったりしたら検査が赤になる。

- 設計: D-22
- 的が壊す file: `.github/workflows/check-skills.yml`, `packages/core/bin/ratchet-target.ts`, `packages/core/promises/hook_points.json`, `plugins/vicara/README_ja.md`, `plugins/vicara/data/candidates.json`, `plugins/vicara/data/checks.json`, `plugins/vicara/data/claims.json`, `plugins/vicara/data/enforcement.json`, `plugins/vicara/data/families.json`, `plugins/vicara/data/families.md`, `plugins/vicara/data/kinds.json`, `plugins/vicara/data/patterns.json`, `plugins/vicara/docs/11_topology.md`, `plugins/vicara/docs/12_ratchet_elements.md`, `plugins/vicara/evals/rules.json`, `plugins/vicara/hooks/idle-note.mts`, `plugins/vicara/scripts/adapters/claude_code.mts`, `plugins/vicara/scripts/analyze_weekly.mts`, `plugins/vicara/scripts/boxes.mts`, `plugins/vicara/scripts/check_consolidation.mts`, `plugins/vicara/scripts/check_skill.mts`, `plugins/vicara/scripts/fix_anchors.mts`, `plugins/vicara/scripts/split_log.mts`, `plugins/vicara/scripts/topology_data.mts`, `ratchet.json`
- 約束 47・試験 105・的 116

  - PRM-810: 族の表は、どの族も入口と種類の欄を持ち、族や候補や器を指す名はどれも台帳か木に実在する
  - PRM-811: 族の台帳の必須の欄・空欄の数は、錨とちょうど同じで、増えても減っても赤になる
  - PRM-812: 族の台帳のどの欄に禁じた字が混ざっても、走査が拾う
  - PRM-813: 昇格と書いた候補は、同じ名前で正本に実在する
  - PRM-814: 捨てたと書いた候補の ID が正本に在れば、見つける
  - PRM-815: 文書の行番号の参照は、その行の前後 2 行の中の錨の字で照らし、窓の外の行には当てない
  - PRM-816: 登録した確かめ方は、いま走らせても文書に書いた値と同じ値を返し、木を汚さず、落ちたときは理由を隠さない
  - PRM-817: 実測の数を書いた所は、書き方を割っても栞を真似ても見つかり、宣言が在るときだけ通る
  - PRM-818: 強制点の文書が書く、本体の載る行事の数は、実際の数と同じ
  - PRM-819: 登録簿と名簿の道、器が組み立てる道は、どれも木に実在する
  - PRM-820: 検査が git ls-files で母集団を取る所は、ちょうど 1 か所
  - PRM-821: TODO.md の「本線 #N まで」は、origin/main の最新の PR 番号と同じ
  - PRM-822: 禁じた語を 1 行直して別の file に 1 行足しても、合計が同じでも見つける
  - PRM-823: 追跡下の文書とコードに、衝突の印が残っていれば見つける
  - PRM-835: スキルを照らす道具は、道を渡さなければ「0 本見た」と言って落ち、自分の点検は道が無くても通る
  - PRM-885: 的の一覧に、約束を指していない的が 1 個でも在れば、台帳を作る器（ratchet-target）は、その的の名を言って止まる
  - PRM-894: 資料が在る木は、必ずそれを宣言する
  - PRM-895: README と文書は、実装に在る条・門・体を全部載せ、条は欠番なしで、両側の名指しが同じ
  - PRM-896: 寄せ方を測る器は、兄弟の大半に在る定型と二重の名前を出し、まだ測っていない型が在ることも刷り、作業を止めない
  - PRM-897: 族と手筋の台帳・寄せ方の器・文書 11 と 12 が書く本数は、実際に数えた数と同じ
  - PRM-898: 手筋の番号は、文書と実装で同じ規則を指し、「未実装」の番号は実装に現れない
  - PRM-899: スキルの参照先は、道が実在しなければ、同じ行に兄弟の名が在っても FAIL にする
  - PRM-900: 種別ごとの表は、名簿の決めた欄を持ち、必須の欄は空でなく、表どうしの参照は在る項目を指し、頁は正本から作り直した物と同じ
  - PRM-901: 文書の file の名は登録簿だけが持ち、試験に直に書かない
  - PRM-902: 試験は、本物の台帳や置き場に書かないよう置き場ごと隔離し、渡す識別子は試験の物と分かる形にする
  - PRM-903: 族の台帳の数と、文書の「未解決」「いま何が測れていないか」の節は、日付を持つ
  - PRM-904: 候補と文書の状態・種別は、決めた語だけを使う
  - PRM-905: 2 件以上を主張する候補は、探した範囲を書く
  - PRM-906: 日誌の切り出しは、引数が足りなければ 1 バイトも変えずに止まり、切り出した日誌は台帳に戻さない
  - PRM-935: 門が台帳に書く決定名は、宣言・実装・地点の表で過不足なく同じで、英小文字で綴り、ちょうど 1 つの規則に属し、重ならない旧名を持つ
  - PRM-953: 登録簿の道の検査は、それを持つ試験の file（test\_docs\_and\_points.ts）の先頭に置く
  - PRM-954: 強制点の一覧は、qm の結び付けにも、どの強制点にも、決めた 4 つの状態の語を過不足なく持つ
  - PRM-955: 繋ぎの表を読む器は、種別の名をコードに直に書かず、名簿から回す
  - PRM-959: 種別ごとの表の読み手は、名簿に無い種別・登録簿に無い文書を聞かれたら、在る物の一覧を言って落ちる
  - PRM-960: 族を持たない手筋は、持たないと書く
  - PRM-961: 族・手筋・強制点・機構の表が互いを指す ID は、どれも相手の表に実在し、族と手筋は両側から同じ組を名指す
  - PRM-962: どの門も、誰が見つけたか（発見者）を註に持ち、持たない門は錨に名指した物だけ
  - PRM-963: 文書の確かめ方は「確認:」の書式で書き、すべて登録簿に在る
  - PRM-964: 候補のままの ID は正本に無い
  - PRM-965: 昇格した族は手筋を持つ
  - PRM-980: 理論の文書の番号は重ならない
  - PRM-1046: repo に在る作法・門（台本 × 時点）・体・方針に、箱の名簿（boxes.json）の行が無い物が 1 つでも在るか、名簿の行の指す箱が repo に無ければ、確かめ（boxes.mts check）が赤になる
  - PRM-1047: 箱の名簿の種類・効き方・状態は決めた語だけ、失敗の族と手筋は表に在る番号だけを使い、外れた行は確かめが赤になる
  - PRM-1048: 箱の名簿で的が在ると書いた vicara の門・作法・体の、書いた所に的が無ければ、確かめが赤になる
  - PRM-1049: 箱の名簿の数え（boxes.mts count）は、種類ごとに、生きている行と「まだ」で始まる欄の数を出す
  - PRM-1086: repo の workflow の名前の付いた段に、CI の決まりの一覧（ci\_rules.json）の行がちょうど 1 つ無いか、一覧の行の指す段が無いか、書いた的が的の台帳に無ければ、確かめ（boxes.mts check）が赤になる
  - PRM-1087: workflow が node で呼ぶこの repo の道具（\`.mts\`・\`.ts\`）が無いか、渡す長い引数が道具のコードに書かれていないか、見た呼び出しが 1 件も無ければ、呼び出しの引数の検査（check\_skill.mts --c…

## 変更を出す前に検査を走らせる

### 手元と GitHub の CI (ci)

GitHub では、どの試験の file もちょうど 1 回走らせる。1 段でも落ちれば全体を落とす。結果は走り始めの中身に結ぶので、走行中に作業を続けても混ざらない。

- 設計: D-09, D-22, D-30
- 的が壊す file: `.github/workflows/check-skills.yml`, `.github/workflows/pages.yml`, `plugins/vicara/scripts/check_platforms.mts`, `plugins/vicara/scripts/check_prs.mts`, `plugins/vicara/scripts/ci_local.mts`, `plugins/vicara/scripts/precheck.mts`, `ratchet.json`
- 約束 42・試験 66・的 112

  - PRM-32: CI: 通った変異試験の段でも、短い台本と事前確認の行を画面に写す
  - PRM-34: 手元の CI の段は、専用の一時の置き場を渡し、段が終わったら消す
  - PRM-255: 手元 CI は、始めと終わりに中身の鍵を取り、違えば落ちた段を 1 つ足して、通った印を付けない
  - PRM-259: 手元 CI は、段を走り始めの木の写し 1 つで走らせ、終わりに写しを消す
  - PRM-260: 手元 CI の写しは、木の無視された node\_modules（入れ子も）を写さずに元への道を張り、ほかの dir には張らない
  - PRM-364: 手元 CI は、束ね役（契約試験）・.py の試験・TS の試験・変異の段のどれが落ちても、それを落ちた段に数え、rc 1 で終わる
  - PRM-398: 手元 CI は、印を共有の ci-local.json に書き、同じ中身を \<状態\>/ci-local/\<中身の鍵\>.json にも書く（push の門は鍵ごとの印を先に読むので、ほかの repo の手元 CI が共有の印を上書きしても押…
  - PRM-401: GitHub の CI は試験を 3 つの仕事に分けて同時に回し、どの試験の file もちょうど 1 つの仕事が拾う
  - PRM-464: 手元 CI の走らせ役は、段を ci\_local から読み、ci と ci\_local が両方あれば落ちる
  - PRM-671: 手元 CI の前の短い検査をまとめて走らせる道具は、赤が出ても残りを止めず、宣言の命令の段の赤も試験の赤も、終わりに全部並べて 1 で終わる
  - PRM-672: 手元 CI の前の短い検査をまとめて走らせる道具は、契約試験の束ねと、宣言の中の命令でない段（変異試験など）と、前の記録で上限の秒より長かった試験を走らせず、走らせていない物を 1 つも落とさず終わりに名指す
  - PRM-673: 手元 CI の前の短い検査をまとめて走らせる道具は、呼ぶ側の git の作者の変数と状態の置き場を、検査に渡さない
  - PRM-674: 手元 CI の前の短い検査をまとめて走らせる道具は、赤になった検査を単独で走らせ直し、単独では緑だった物を赤に数えず、並べたときだけの赤として名指す
  - PRM-679: 手元 CI の前の短い検査をまとめて走らせる道具は、赤になった検査の全文を、検査ごとに別の file に残す
  - PRM-790: GitHub の CI は、本線への push では、同じ中身を PR が緑で通したときだけ重い段を飛ばす
  - PRM-791: GitHub の CI は、同時に走らせる組を行事ごとに分け、新しい回が前の回を取り消すのは PR の回だけにする
  - PRM-834: PR の一覧を照らす道具は、origin の repo を名指して PR を引く
  - PRM-837: 手元 CI は、同じ木の別の走行の印が生きていれば走らずに止まり、その事実を台帳に残す
  - PRM-838: 手元 CI は、印の置き場が見えなければ、止めずに、判じられなかった回として台帳に数える
  - PRM-840: 手元 CI は、段を全部走らせ、落ちた段の全文を file に残し、配布物の遅れと見込みを出す
  - PRM-841: 手元 CI は、配布物の版を「同じ・違う・読めない」で分けて言い、門が動いた回は commit の数と実体の数を両方言う
  - PRM-842: 手元 CI は、子が黙っていても時計で途中の知らせを出し、段の名と子の最新の行を添え、子の出力と終わり方を変えない
  - PRM-843: 手元 CI の見込みは、的の数と試験の秒と並列数から式で出し、材料が欠けたら出さない
  - PRM-844: 手元 CI の絞った走行は、絞ったと言って見込みを出さず、絞りと並列数を変異の段に渡す
  - PRM-845: 手元 CI の走らせ役は、maynae.json だけの木も読み、ratchet.json と両方在る木では落ちる
  - PRM-846: vicara の宣言は、手元 CI の段を ci でなく ci\_local に置く
  - PRM-907: 手元 CI の段の子に、node の試験の印を渡さない（失敗が成功に見えない）
  - PRM-908: 手元 CI は、走行の記録を上限の数だけ残し、死んだ走行の置き場だけを消す
  - PRM-909: 手元 CI は、段の宣言の形が違えば推測せずに落ち、束ねの試験を必ず名指しで走らせる
  - PRM-910: 道具は、知らない引数と、その引数が受けない値を断り、何も走らせず、何も書かない
  - PRM-911: 手元 CI は走行中に機械を眠らせず、眠った回は合格にしない
  - PRM-966: 手元 CI は、有効になっている vicara の配布物の置き場だけを読み、止めた置き場・旧名 ratchet の置き場を選ばない
  - PRM-967: 手元 CI は、重ねる許し（MAYNAE\_CI\_OVERLAP=1）か、この機械の枠の札を持つ別の CI の印なら止めずに進み、その事実を台帳に残す
  - PRM-970: 手元 CI は、機械の混み具合を測るとき、Mac の外では iostat を呼ばず待たない
  - PRM-1009: GitHub の CI は、試験の段を走らせて変異を当てない回に、変異を飛ばしたことを走行の記録に 1 行刷る
  - PRM-1013: GitHub の CI の検査の段（呼び出しの引数・規約と検査器・実行系すべて・生成物・差分の絞り）は、手元 CI の宣言にも在る
  - PRM-1106: check-skills.yml は、本線への push では変異を当てず、PR の回では必ず当てる
  - PRM-1129: 実行系の検査 check\_platforms.mts は、実行系の宣言（\`judgements\_expected\`）と、実際にできた判定が違えば、足りないときも余るときも落とす
  - PRM-1130: 製品の頁は main からだけ公開する
  - PRM-1133: 手元 CI の前の短い検査をまとめて走らせる道具は、走った試験の名を、的の狙う名・約束の check・試験の結びの一覧と照らし、ちょうど 1 本に当たらない名と、どの約束にも届かない試験を、直す file と一緒に名指す
  - PRM-1134: 手元 CI の前の短い検査をまとめて走らせる道具は、赤になった試験の file と走らせなかった試験の file の名を台帳と照らさず、照らしていない数を言う
  - PRM-1135: 手元 CI の前の短い検査をまとめて走らせる道具は、req-tools を使う CI の段（追従と要件の表）を、CI の workflow に書いた命令と版で走らせ、1 つが赤でも次の段を走らせて、赤に数える

### 測定をじゃましない番人 (run-guard)

測定が走っている間は、測る器を動かさせない。ふつうの編集と commit は、走行が自分の写しを使うので止めない。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/run-guard.mts`
- 約束 3・試験 12・的 16

  - PRM-98: 測定が走っている間、計器を動かさない
  - PRM-256: run-guard は、変異試験の走行中でも、走行中の木への書き込み（Edit・Write・Bash の書き出し）と版の移動（commit など）を止めない
  - PRM-257: run-guard の mutationPick（ci\_local の重なりの番人が借りる印の判定）は、変異試験の印を、PID が生きていて印より古いとき、または PID が読めず印が閾値より新しいときだけ走行と見る

### 持ち越した的の番人 (defer-guard)

持ち越した変異試験を、古いまま残して送り出させない。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/defer-guard.mts`, `plugins/vicara/scripts/mutation_defer.mts`
- 約束 6・試験 17・的 27

  - PRM-81: 持ち越した変異試験を古いままにして押さない
  - PRM-825: defer-guard は、合流していない枝の持ち越しでは押しを止めない
  - PRM-826: defer-guard は、設定に ci が無くても ci\_local が在れば持ち越しを判じ、自分の枝の持ち越しの扱いも ci\_local から読む
  - PRM-827: 持ち越しの台帳は、枝ごとに最新の 1 行だけを持ち、main に入った中身を含む版で当てた鍵だけを外し、形の合わない行は捨てて数える
  - PRM-946: defer-guard は、理由・担当・期限がそろい、commit 済みの台帳の行と合う許しなら古い持ち越しでも通し、合わなければ何が悪いかを書き分けて止める
  - PRM-971: 点検の器・持ち越しの台帳・持ち越しを判じる門は、同じ 1 つの式で同じ置き場を見る

## 査読を確かに、終わる形で回す

### 査読の巡の数え (review)

査読の記録を決まった形で残し、そこから巡を数えて、続けるかどうかを助言する。同じ file に指摘が続くときは、それを知らせる。

- 設計: D-22, D-32
- 的が壊す file: `packages/core/bin/review-record.ts`, `packages/core/bin/review-rounds.ts`, `packages/core/src/review-rounds.ts`, `plugins/vicara/scripts/typed_count.mts`
- 約束 6・試験 13・的 40

  - PRM-131: 査読の記録は、follows の最長の鎖で巡を数え、指摘の行を字面で指して git blame で場所（base・this\_pr・prior\_round）を出し、助言の表を上から当てて最初に合った行を採る
  - PRM-383: 査読の巡の道具は、4 巡目から、巡の鎖（巡を数えるのと同じ最長の鎖）で最後の巡まで 3 巡以上続けて指摘のあった file を、続いた巡の数・指摘のあった巡の数・指摘の数とともに出す
  - PRM-675: 命令の書き方が打たれた回数を数える道具は、命令として打った回と、引用や heredoc の中にだけ在る回を分けて数え、同じ呼びの写しと窓より前の呼びを数えない
  - PRM-676: 命令の書き方が打たれた回数を数える道具は、数えられなかったとき（式が自分の例に当たらない・命令が 1 本も読めない・名指した PC が答えない）に、0 回と言わず rc 2 で終わる
  - PRM-784: 命令の書き方が打たれた回数を数える道具は、引用の組を読み違えうる命令に形が在るとき、黙って 0 回と言わず、引用の中の回に数えて、開く記録を名指す
  - PRM-797: 査読の輪の道具は、名指しの ROUND off を、記録の commit を作り直した枝（rebase・cherry-pick の後で、作者・時刻・件名が同じ commit の在る枝）でも効かせ、その commit の無い枝では効かせない

### 査読役を起こす前の番人 (peer-guard)

門番を起こす前に、過去の記録に答えが無いかを探す。次の巡を止める助言が出ているとき、続けてよいと言えるのはオーナーだけにする。

- 設計: D-06, D-22, D-32
- 的が壊す file: `packages/core/bin/gate-presearch.ts`, `packages/core/bin/review-rounds.ts`, `packages/core/src/gate-presearch.ts`, `packages/core/src/review-rounds.ts`, `packages/core/src/turn-head.ts`, `plugins/vicara/agents/blind-reader.md`, `plugins/vicara/hooks/idle-note.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 約束 14・試験 29・的 31

  - PRM-76: 点検の知らせを会話の始めに出す
  - PRM-196: 査読の巡の助言の止め（条11）を抜けられるのは利用者だけ
  - PRM-198: 利用者自身がターンの頭の発言の行の頭に ROUND off と書いた枝では、ROUND on まで、ターンをまたいで条11 の助言の止めを飛ばし、そのたびに台帳に残す
  - PRM-389: 査読の巡の許しは、オーナーがターンの頭に続けて何通か送ったとき、前の通に書いた許しも読む
  - PRM-926: 門番の判定の行は、書き方が揺れても読み、散文は判定と読まない
  - PRM-928: 門番を測る事例は、課題文・申告・凍結した資料だけを持ち、望ましい判定を中に書かない
  - PRM-929: 使える道具を宣言した体を起こすとき、名前を渡させない
  - PRM-931: 審査の体の積みすぎは、積んだセッションだけを止め、他のセッションの分では止めない
  - PRM-932: 自分が起こした重い過程を残したままターンを終えさせない
  - PRM-933: 体の定義は、名前・説明・使う道具・費用を宣言し、禁じた道具を持たず、会話の履歴を読むなと書く
  - PRM-936: 審査の申告は、見積もった費用が閾値ちょうどから課される
  - PRM-937: 門番の起動の許しは期限（6 時間）の内だけ効き、短すぎる FOUND の札は札と読まない
  - PRM-957: peer-guard は、体の frontmatter の name で体を見分け、file の名と違っても審査の費用の線を当てる
  - PRM-1138: 門番の起動の前に、課題文の TASK の中の鍵（commit の sha・#PR の番号・file の名前）で、便の置き場（~/handoff）・査読の記録・作業の木の commit の題の最近の分を機械で探し、当たった行を、門番が始まる…

### 査読の起動の記録 (review-recorder)

査読を起こした回を数えて残す。

- 設計: D-22
- 的が壊す file: `plugins/vicara/hooks/defer-guard.mts`
- 約束 1・試験 1・的 1

  - PRM-112: 審査の起動を数える

### 直していない指摘の番人 (pr-guard)

いまの中身の査読に、直すと決まった指摘が残っている PR は、オーナーの許しなしに合流させない。

- 設計: D-32
- 的が壊す file: なし
- 約束 2・試験 3・的 2

  - PRM-133: 今の木の査読の記録が新しい形（findings あり）で kind: repair の指摘が残っていれば、PR を着地させない（引用の外の allow REPAIR で通し、通した repair の id を台帳に残す）
  - PRM-1001: 査読の記録が無い PR の着地を、設定の無い repo でも止める

### 下書きの数え (drafts)

何人かの読み手が約束を下書きしたとき、材料に根拠の在る物だけを数え、逆のことを言う項目を分ける。

- 設計: D-19
- 的が壊す file: `packages/core/bin/draft-report.ts`, `packages/core/src/drafts.ts`
- 約束 3・試験 8・的 28

  - PRM-134: 下書きの読み手が引いた行は、渡した材料に在る（行の範囲・その行の字。空白は見ない、空白だけの引用は捨てる）
  - PRM-135: 下書きの数えは、検めを通っていない候補を数えに入れない
  - PRM-136: 下書きの数えは、同じ対象について逆のことを言う項目（組の側）を分ける

### 候補の採否 (candidates)

採った候補は行き先を書き、行き先は実在する。捨てた候補は理由を残す。

- 設計: D-21
- 的が壊す file: `packages/core/src/candidates.ts`, `plugins/vicara/data/candidates.json`
- 約束 1・試験 2・的 10

  - PRM-127: 昇格した候補は行き先（種別の表の ID か約束カード）を書き、行き先は在る

### 空いた升を見つける (grid)

見るべき範囲を升に並べ、確かめた・まだ確かめていない・空いている・当てはまらないを分けて見せる。

- 設計: D-19, D-20
- 的が壊す file: `packages/core/bin/ratchet-grid.ts`, `packages/core/src/grid.ts`, `plugins/vicara/data/candidates.json`
- 約束 2・試験 6・的 13

  - PRM-124: 分野ごとに宣言した升（行の種類 × 列の種類 × 升を埋める種類）を読み、どの升にも状態を 1 つ（確かめた中身がある・中身はあるが確かめていない・空いている・当てはまらない）付ける
  - PRM-126: 升の器は、開いている候補だけを、候補が指した升に「待っている候補」として並べる

### 会話どうしの便 (handoff)

便は、何の話でどの版の話かを書き、宛てた相手が開いたかが分かる。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/handoff.mts`, `plugins/vicara/scripts/handoff_loader.mts`
- 約束 13・試験 31・的 22

  - PRM-847: 便を出す道具は、送る文の境目を示し、1 行目を便の見出しにし、中身の鍵を手元 CI と同じ形で書く
  - PRM-848: 便の道具は、当事者を名簿で見分け、同じ置き場の別名で開いた便も既読にし、他人が読んだとは数えない
  - PRM-849: 便の道具の速い見方は、数える道具の呼び出しが無い行だけを飛ばす
  - PRM-944: 便として扱うのは「日付-差出-to-宛先-件名」の形の名の file だけで、台帳（INDEX.md）や覚書は便に数えない
  - PRM-945: 便を出す道具は、空白と改行を除いた便の末尾の字を「尾」として、送る文の中に入れる
  - PRM-989: 便を開いたと数えるのは、道具で便に触れたときだけ
  - PRM-990: 受信箱には、自分宛・全員宛・自分から自分への引き継ぎの便が出る
  - PRM-991: 便の台帳は道具が作り直す物で、手で書いた中身は残らない
  - PRM-992: 便は名前の一部で引け、全文を出す
  - PRM-993: 読めない便・名簿に無い当事者の便は、捨てずに数か名前を出す
  - PRM-994: 便の呼び出し器は中身を持たず、本体が無ければ古い版で動かずに、探した場所を言って落ちる
  - PRM-995: 名簿に無い当事者の便は作らせない
  - PRM-996: 便の道具は利用者の道と当事者の名を中に持たず、名簿の file から読む

## エージェントがつまずく瞬間に止める

### 返事の言語 (lang-guard)

利用者への返事を、決めた言語で書かせる。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/lib/gate.mts`
- 約束 1・試験 5・的 5

  - PRM-82: 利用者への返事を、決めた言語で書く

### 失敗を仕組みで受ける (fixit-guard)

失敗を認めたら、言葉だけで終わらせず、仕組みを 1 つは直させる。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/fixit-guard.mts`
- 約束 1・試験 4・的 4

  - PRM-105: 失敗を認めたら、機構を1つは触る

### 昇格には判定者 (promo-guard)

判じた人の記録が無い候補を、昇格させない。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/promo-guard.mts`
- 約束 2・試験 6・的 6

  - PRM-114: 昇格は判定者の記録を要する
  - PRM-950: 昇格の門は、判じられない回と管轄の外の回を止めず、理由ごとの名で台帳に残す

### 門の文と語 (hearsay-guard)

門が見せる文は日本語と英語のどちらでも読める。vicara だけの語も、どの会話の門にも渡る。

- 設計: D-22, D-28, D-33
- 的が壊す file: `plugins/vicara/data/env-defaults.json`, `plugins/vicara/hooks/lib/gate.mts`
- 約束 3・試験 3・的 4

  - PRM-211: 門が人に見せる文（止める文・知らせ・フックが落ちたときの文）は表 data/gate\_messages.json から引き、表の項目は日本語と英語の両方を持つ
  - PRM-376: vicara の語（約束・変異・mutation）は、env-defaults.json の MAYNAE\_WORDS\_FILE から data/gate-words.json を通して全部の会話に渡り、repo の外の folder で…
  - PRM-979: 語の file が空か読めないとき、hearsay-guard と intent-guard は words\_unreadable で止める

### npm の待ちの日数 (npm-age-gate)

出たばかりの npm の package を入れるまでの 3 日の待ちを、利用者の許しなしに、命令で外したり短くしたりさせない。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/lib/gate.mts`
- 約束 1・試験 3・的 3

  - PRM-303: Bash で npm の 3 日待ち（min-release-age）を外す・3 日より短くする命令（環境変数 npm\_config\_min\_release\_age・npm\_config\_before、npm と npx の旗 --min…

### ターンの終わり方の記録 (policy-guard)

ターンの終わり方（戻せることの問い・戻せないことの問い・待ち・どれでもない、など）を分けて記録し、要らない所で止まっていないかを後で見られるようにする。数えるだけで、止めない。

- 設計: D-22
- 的が壊す file: `plugins/vicara/hooks/policy-guard.mts`
- 約束 1・試験 5・的 7

  - PRM-386: policy-guard は、ターンの終わりの返事を、問いの決まった形（決めてほしいこと・おすすめ・戻せるか）なら戻せるか戻せないかで、形の外ならおすすめ付きの問い・許しの問い・人の手に回す・オーナーを待つ・ほかのセッションを待つ・どれで…

### 進み具合の問いの見分け (progress-judge)

利用者の文が進み具合を聞いているかを見分ける。確かな規則を先に当て、迷う所だけ小さなモデルに聞く。

- 設計: D-22, D-33
- 的が壊す file: `plugins/vicara/data/progress-judge/model.json`, `plugins/vicara/hooks/progress-judge.mts`
- 約束 2・試験 9・的 10

  - PRM-419: progress-judge は、利用者が打った文が進み具合を聞くか（進めている作業と同じ頼みか）を、確かな規則・分類器（帯 0.2〜0.8 の外は 0.5）・帯の中だけ Haiku の 3 段で決め、progress-guard の差し…
  - PRM-1002: 公開する分類器の語彙に、メール・道・URL の断片を入れない

### 人に渡す文 (plain-note)

利用者が人に渡す文を相談しているとき、書く前に、読み手と使い道を確かめるよう促す。

- 設計: D-23
- 的が壊す file: `packages/core/src/plain-check.ts`
- 約束 1・試験 1・的 1

  - PRM-190: わかりやすい文書の手筋の機構（plain-note）は、利用者自身の発言が人に渡す文（手紙・メール・メッセージ・案内など）の相談なら、返事の前に、読み手と使い道を確かめ（分からなければ選択肢で 1 回だけ聞く）、渡す文面を印の囲み（\`\`\`…

### 点検の知らせ (idle-note)

会話の始めに、受け持ちのセッションへ点検の結果を知らせる。一度も回っていないときも、そう知らせる。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/idle-note.mts`
- 約束 4・試験 5・的 4

  - PRM-413: idle-note は会話の始め（SessionStart）だけで動く
  - PRM-414: idle-note は、名簿の alerts\_to に入ったセッション（会話の記録の folder で見分ける）にだけ知らせる
  - PRM-415: idle-note は、点検の台帳が無ければ、知らせ先のセッションに「まだ一度も回っていない」と知らせ、行 idle\_never\_ran を書く（「知らせが無い」と「一度も回っていない」を分ける）
  - PRM-416: idle-note は、このセッション宛てで read\_at の無い便を、名前と的の数とともに並べて知らせ、行 idle\_unread を書く

### 合わない * の設定 (shell-env)

Claude の Bash だけで、合う file の無い * を字のまま渡し、命令の残りが動くようにする。利用者のシェルの設定には触らず、file 1 つですぐ切れるようにする。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/shell-env.mts`
- 約束 3・試験 7・的 10

  - PRM-1070: shell-env は、会話の始まり（SessionStart）に、Claude Code が Bash の命令の前に読む file（CLAUDE\_ENV\_FILE）へ、zsh で合う file の無い \* を字のまま渡す設定（no\_no…
  - PRM-1071: shell-env が足した行は、zsh でないシェルと、状態の置き場に shell-env-off が在る間は、何もしない
  - PRM-1072: shell-env は、利用者のシェルの設定の file に書かない

### 使用量が足りなくなる知らせ (usage-note)

7 日枠がリセットの前に尽きる見込みのとき、会話ごとに 1 回知らせる。大きく越える見込みなら、1 つの会話に、利用者の電話への知らせも頼む。

- 設計: D-06, D-22
- 的が壊す file: `plugins/vicara/hooks/usage-note.mts`
- 約束 10・試験 10・的 25

  - PRM-1029: usage-note は、見込みが 100% を越えたら、会話ごとに 1 回だけ、使用率・リセットまでの日数・見込みを知らせ、行 usage\_pace を書く
  - PRM-1030: usage-note は、見込みが 100% 以下か、まだ出ていないか、枠が終わったか、値が 6 時間より古いか、file が無いか壊れているときは黙る
  - PRM-1031: usage-note は、見込みが 130% を越えたら、最初の 1 つの会話にだけ、電話への知らせ（PushNotification）を頼み、行 usage\_pace\_phone を書く
  - PRM-1032: usage-note は、無料リセットで起点が替わった後と次の枠では、同じ会話にもう 1 回知らせる
  - PRM-1033: usage-note は、期限の切れていない無料リセットが手元に在り（usage/free-resets）、リセットまで 1 日以上あるときだけ、95% で押す案を添える
  - PRM-1034: usage-note は、利用者の発言のとき（UserPromptSubmit）だけ動き、claude -p の走行では何もせず、印も残さない
  - PRM-1057: usage-note は、いまの枠と起点の plan の段が 1 以上なら、plan ごとに会話へ 1 回、段・変えること・割り当てを見せ、見せた行（told）を残す
  - PRM-1058: usage-note は、段を見せた会話が changed も none も残していなければ、次の発言で 1 回だけ頼む
  - PRM-1059: usage-note は、段を見せた会話に、段が 0 に戻るか plan の枠か起点が過ぎたとき、段が終わったことを 1 回知らせる
  - PRM-1060: usage-note は、読めない plan では黙り、道具が受け取らない形の割り当ては見せずに段だけを見せる

### 門の受け口 (dispatch)

門はどれも 1 つの受け口から走る。名指しした門は、期日まで止めずに数えるだけにでき、止めたはずの回は記録に残る。

- 設計: D-22
- 的が壊す file: `packages/core/promises/hook_points.json`, `plugins/vicara/data/env-defaults.json`, `plugins/vicara/data/gate_messages.json`, `plugins/vicara/hooks/defer-guard.mts`, `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/hooks.json`, `plugins/vicara/hooks/lib/gate.mts`, `plugins/vicara/hooks/lib/rest.mts`, `plugins/vicara/hooks/registry.json`, `plugins/vicara/hooks/run-guard.mts`, `plugins/vicara/scripts/check_wiring.mts`, `plugins/vicara/scripts/ci_local.mts`
- 約束 31・試験 60・的 67

  - PRM-236: 門の受け口は、MAYNAE\_OBSERVE\_GATES=終わりの日付:門,門 で名指しした門だけを、その日付まで止めず、止めたはずの回を台帳に observe\_gate\_pass として残す
  - PRM-798: 門の強制点の一覧は、公式のフックの種類をどれも「使う／使わない」に振り分け、使う種類は hooks.json の配線とちょうど同じ
  - PRM-799: 門の受け口は、道具が失敗した回にも道具の後の門を走らせる
  - PRM-800: 門の受け口は、matcher が道具の名の全体に当たる門だけを起こし、名の一部だけの一致や型として読めない matcher では起こさない
  - PRM-801: 門の受け口は、土台が欠けたとき、閉じる行事だけを止め、ほかの行事は通す
  - PRM-802: 門の受け口は、形の崩れた配線の表では通さない
  - PRM-803: 門の受け口は、門の版が前に見た版と違うときだけ、台帳に版の印を 1 行書く
  - PRM-804: 門の受け口は、TS の門を起こすとき、node の読み込みの控えを使う
  - PRM-805: 門の受け口は、同期の子を待つ門が時間切れになっても 20 秒未満で返り、ほかの門の止めを届ける
  - PRM-806: 門の受け口の既定の置き場は、門の土台の置き場と同じ語
  - PRM-807: 門の文の表は、門が引く項目をどれも日本語と英語の対で持ち、埋める値の名前がそろい、英語の文に日本語の文字を混ぜない
  - PRM-808: 門の文の部品は、言語を MAYNAE\_LANG、LANG、英語の順で選び、値を埋め、表が読めなくても文を返す
  - PRM-836: 配線の検査は、有効になっている配布物の、走る実体の宣言を数え、実体が origin/main からずれていれば言う
  - PRM-884: 門の文の表のどの鍵も、vicara 側の門か部品が読む
  - PRM-920: 門は、通した回も判じなかった回も台帳に残し、止めた回と区別できる
  - PRM-921: 門や受け口が途中で落ちたら（読み込めた後の失敗）、道具の前では拒否し、ターンの終わりでは差し戻し、落ちたことを台帳に残す
  - PRM-922: ターンの終わりの門は、再入では止めない
  - PRM-923: 受け口と、配線に載る門は、どの行事の最小の入力でも、空の入力でも、知らない行事でも、落ちずに終了コード 0 で終わる
  - PRM-924: 受け口は、読み込めない門・file の無い門・壊れた設定に当たったとき、黙らずに台帳へ残す
  - PRM-925: 受け口ごしの門の判定は、直に呼んだときと同じで、2 本が止めれば理由を 2 つとも渡す
  - PRM-927: 門の配線の表は、実在する本体だけを指し、本体を全部載せ、受け口だけを決めた形の命令で呼ぶ
  - PRM-934: 台帳のどの行も、秒までの時刻と、書いた門の名を持つ
  - PRM-947: 受け口は、MAYNAE\_OBSERVE に終わりの日付が在る間は何も止めず何も刷らず、台帳の全行に observe を真偽で残し、止めたはずの門の名を残す
  - PRM-948: 受け口は、道具の前と後の門が出した素の文を additionalContext に包んで渡し、JSON とほかの行事の文は変えない
  - PRM-951: 門・受け口・共有の部品の、落ちたときに閉じる関数の名を、2 つ以上に割らない
  - PRM-956: 置き場の式を書くのは門の土台と受け口の 2 本だけで、ほかの門は土台から取る
  - PRM-1097: maynae のプラグインも動いている会話では、vicara の入口は maynae から取り込んだ門を走らせず、vicara だけの門を走らせる
  - PRM-1098: vicara の入口は、maynae に任せてよいと言い切れないときは、共通の門を自分で走らせる
  - PRM-1100: maynae のプラグインと並べて使うとき、\`vicara:\` の名の体も \`maynae:\` の名の同じ体も、門が同じに守る
  - PRM-1115: 門の受け口は、時間切れになった門が残した子に、まず SIGTERM を送って片づける間を短く与え、その後もまだ居る子だけを強く止める
  - PRM-1139: 体が始まるとき（SubagentStart）に、入口は peer-guard を走らせる

### 注記を束ねる (compact-note)

いくつかの門が同時に注記を出しても、1 つに束ねて全部を届ける。

- 設計: D-22
- 的が壊す file: `plugins/vicara/hooks/dispatch.mts`
- 約束 1・試験 1・的 2

  - PRM-163: 受け口（dispatch）は、止めない本体のうち注記（additionalContext）を出す JSON が 2 つ以上あれば、1 つの JSON に束ねて出す（注記は空行で連結、hookEventName は行事の名、ほかの欄と JS…

### 知らせを束ねる (token-advice)

いくつかの門が同時に利用者へ知らせても、どの知らせも落とさない。

- 設計: D-22
- 的が壊す file: `plugins/vicara/hooks/dispatch.mts`
- 約束 1・試験 1・的 2

  - PRM-166: 受け口（dispatch）は、止めない本体のうち利用者向けの知らせ（systemMessage）を出す JSON が 2 つ以上あれば、注記の JSON と一緒に 1 つの JSON に束ね、知らせは改行で連結する

### 送りの見分け (push-guard)

データとして書いた送りの字（覚え書き・commit の文・引用）では止めず、殻や台本が本当に走らせる送りは、データと読まずに止める。

- 設計: D-22
- 的が壊す file: なし
- 約束 5・試験 21・的 19

  - PRM-868: push-guard は、file に書く heredoc・commit の文・引用した文字列の中の送りの綴りでは止めない
  - PRM-869: push-guard は、殻や台本に渡って実行される本文・置換・継いだ行・閉じない引用の後の送りを、データと読まずに止める
  - PRM-870: push-guard は、引用の中に送りの綴りが在っても、refspec の宛先の枝で判じる
  - PRM-949: push-guard は、素の push・つないだ命令や heredoc の後の push・サブシェルの中の push・木を名指した push を、どれも push と読む
  - PRM-969: push-guard は、手元 CI の印を読んだ台帳の行に、必ず配布物の版と、不明ならその理由を写す

### 呼び鈴の門の案内 (bell-guard)

門が送る文を止めたとき、代わりに使えと案内する道具は、実際に在る物である。

- 設計: D-22
- 的が壊す file: `plugins/vicara/data/env-defaults.json`
- 約束 1・試験 2・的 1

  - PRM-988: bell-guard の止めた文が案内する handoff.mts は、実際に在る絶対の道を指す

### 失敗を隠す命令 (rc-guard)

測れなかった失敗を既定の値で覆い、「測れない」を「0」に見せる命令を止める。

- 設計: D-22
- 的が壊す file: なし
- 約束 1・試験 2・的 1

  - PRM-930: 在るか分からない旗の失敗を既定の値で覆い、「測れない」を「0」に見せる命令を、その旗が無い実行系では止める

### 枝の門が見る repo (branch-guard)

宣言の file が 2 つの名のどちらでも自分の repo と見分け、宣言の無い repo には口を出さない。

- 設計: D-22
- 的が壊す file: なし
- 約束 1・試験 1・的 1

  - PRM-867: branch-guard は、宣言が maynae.json だけの木も自分の repo と見て、宣言の無い木の main の commit は止めない

## 公開してはいけない物を外へ出さない

### 公開の repo へ送る前の番人 (publish-guard)

公開の repo へ push や GitHub の命令が届く前に、中身・commit・文に秘密や出してはいけない名前が無いかを見る。公開の repo に触れる命令が読めないときは、通さずに止める。

- 設計: D-22, D-33
- 的が壊す file: `plugins/vicara/hooks/publish-guard.mts`, `vicara/oss/blob-check.mts`, `vicara/oss/check_oss.mts`, `vicara/oss/export.mts`, `vicara/oss/install-pre-push.sh`, `vicara/oss/pre-push.mts`, `vicara/oss/public-snapshot.mts`, `vicara/oss/publish-config.mts`, `vicara/oss/publish-shape.mts`, `vicara/oss/publish-watch.mts`
- 約束 62・試験 92・的 369

  - PRM-409: publish-guard は、origin が公開の maynae の repo への git push の前に、作業木の公開の点検（名簿・写し・出さない語）と、出ていく commit の文の出さない語・作者と committer のア…
  - PRM-410: publish-guard は、公開の maynae への gh pr create（下書きも）の前に、PR の題・本文（--title・--body）と本文の file（--body-file）の出さない語も確かめ、1 つでもあれば止める
  - PRM-411: publish-guard は、公開の maynae でない repo（origin が別の repo の push・-R が別の repo の PR）と、push・PR でない命令には口を出さない（not\_public の行だけ書く）
  - PRM-412: publish-guard は、公開の点検（vicara/oss/check\_oss.mts）が読めない場所から起こされたら、公開の maynae へ出すときだけ、点検が読めないと伝えて止める（no\_check）
  - PRM-421: publish-guard は、origin が公開の son-risa/vicara の repo への git push と、そこへの gh pr create（-R で名指すものも、下書きも）の前に、名簿と maynae の語は当て…
  - PRM-422: publish-guard は、公開の son-risa/vicara へ出すとき、repo の外の語の一覧（VICARA\_DENY\_WORDS、無ければ ~/.config/vicara/deny-words.txt）が無ければ、一覧の…
  - PRM-423: 公開の vicara の点検は、秘密の値を本物の鍵の形と長さ（AWS・GitHub・Slack・Google・Anthropic・OpenAI の鍵と秘密鍵の頭）で見て、試験の短い作り物には当てず、止めた文には値でなく呼び名だけを出す
  - PRM-424: publish-guard は、git push の行き先を origin でなく本当に送る先の URL で決める
  - PRM-425: publish-guard は、公開の repo へ送る commit を、先端から、その公開の repo を自分の URL に持つ remote の追跡 ref に在るものだけを除いて読む
  - PRM-426: publish-guard は、gh の pr create・edit・comment と gh api を見る
  - PRM-427: 公開の vicara へ出すとき、repo の外の語の一覧が空、または空と # の行だけなら、一覧が無いときと同じく no\_list で止める
  - PRM-428: 公開の vicara の点検は、止めた文に一覧の語そのものを出さず、一覧の何番目の語かと file:行（commit の文・PR の文なら行）だけを出す
  - PRM-429: 公開の vicara の点検は、一覧の語と当てる行を、どちらも NFKC にそろえてから大小を問わず当てる（全角で書いた語も止める）
  - PRM-430: publish-guard は、bash -c・sh -c・zsh -c（-lc のようにまとめた旗も）と eval の中身をほどき、入れ子も同じに読む
  - PRM-431: publish-guard は、push の remote の場所の語を、書いたとおり・git の展開（insteadOf を remote でない語にも、命令の -c 込み）・remote の push の URL の全部で読み、URL…
  - PRM-432: publish-guard は、行き先が公開の repo の gh を、サブコマンドを問わず、語を全部と名指した file（--body-file・-F・--notes-file・--input・key=@file）を当てる
  - PRM-433: publish-guard は、-R・GH\_REPO の無い gh の行き先を、gh の既定の repo（gh-resolved を付けた remote、無ければ upstream・github・origin の順、無ければ最初の rem…
  - PRM-434: publish-guard は、送り（git の push・send-pack）を許す一覧の形だけで読む: 段の頭が git で、前に在ってよいのは代入・代入だけが続く env・command・exec・nohup・time・timeou…
  - PRM-435: publish-guard は、送りの URL に pushInsteadOf を、url・pushurl と同じに git の設定と命令の -c から当てる
  - PRM-436: publish-guard は、公開の repo への gh の本文を標準入力から読む形（--body-file -・--input -・key=@-）を読めないとして止め、包みの段の頭の代入（GH\_REPO など）をほどいた中の段に渡す
  - PRM-437: publish-guard は、送りか gh を含む命令の場所を、命令の頭の cd 1 つだけから読む
  - PRM-438: publish-guard は、読めない数え（命令に書いた送り・gh の数と読めた数の差、送りや gh を含む命令の頭でない cd、送る alias）で止めるのを、命令が公開の repo に触れるときだけにする
  - PRM-439: publish-guard は、--git-dir と GIT\_DIR（段の頭の代入・env・前の段の export）を -C と同じに送る clone の場所として読む（repo の .git なら、その木）
  - PRM-440: publish-guard は、中身が清くても、公開の repo へ送る clone に vicara の pre-push フックが無ければ（フックの file が無い・印が無い・実行できない・core.hooksPath が在る）止め…
  - PRM-441: 入れる台本 install-pre-push.sh は、clone の git の共通 dir の hooks/pre-push に印付きのフックを書く
  - PRM-442: vicara の pre-push フックは、git が渡す remote の名前と URL（と名前が届く URL）のどれかが公開の repo なら、作業木と repo の .git の folder の両方の木と、出ていく commit…
  - PRM-443: vicara の pre-push フックは、公開の vicara へ送るとき repo の外の語の一覧が無いか空なら止める
  - PRM-444: vicara の pre-push フックは、git が標準入力で渡す行から出ていく commit を出し（送る先の commit が手元に在ればその先から、新しい枝なら送る先の追跡 ref に無い物全部）、各 commit の木の道と …
  - PRM-445: publish-guard は、床の名（公開の maynae・vicara）に送るとき、公開の設定にその名の行が無ければ止める（no\_config）
  - PRM-446: publish-guard は、送る木の公開の設定を commit 済みの物（HEAD）だけから読み、作業木だけの書き換え・壊れた JSON・知らない kind・repo の中を指す語の一覧の道は止める（bad\_config）
  - PRM-447: publish-guard は、床の外の名でも、送る木の公開の設定に行が在れば、その行の語の一覧と exclude の道で点検する
  - PRM-450: publish-guard は、床の名と門の側（vicara）の設定に行の在る名には門の側の行だけを使い、送る木の行は exclude の道を足すことにだけ使う
  - PRM-451: publish-guard は、行の語の一覧（~/… か $NAME）を解いた道が送る木か門の側の repo の中を指せば止める（bad\_config）
  - PRM-455: publish-guard は、送る命令が pre-push フックを飛ばす（--no-verify とその略し方・-n・-c core.hooksPath）か、命令の中で送り先を書き換える（-c remote.\*.pushurl・-c …
  - PRM-456: publish-guard は、送る命令の中に、送りの行き先・pre-push フック・読む設定を変える段（remote set-url・add・rename・remove、config の remote.\*・url.\*・core.hoo…
  - PRM-460: publish-guard は、送る命令の中で語の一覧・名簿を決める環境変数（VICARA\_ の名前と HOME）を代入・export・env で変えていれば、行き先と clone を問わず止める（setup\_in\_send）
  - PRM-461: publish-guard は、素の commit の文（git の commit の段の -m・-am・--message の後ろの、丸ごと 1 つの一重の引用か、$・逆引用符・\\ の無い二重の引用）の中身を、命令として読まない
  - PRM-468: publish-guard は、repo の旗（-R・--repo）をサブコマンドの前や間に書いた gh も、後ろに書いた形と同じに扱う
  - PRM-469: publish-guard は、値に create・new と書いただけの gh pr（edit の札・comment の本文・list の探す語・view の枝の名）を PR を作る形と読まず、手元の木と commit の問題では止めない
  - PRM-479: publish-guard は、公開の repo への gh が文を取る file（--body-file・--notes-file・--input、pr・issue・release の -F、gh api の key=@file）が、門…
  - PRM-484: publish-guard は、公開の repo を読むだけの gh api の道に在る repo の名を、一覧の語に当てない
  - PRM-832: publish-guard は、査読の記録の道具に渡す文の中の送りの語では止めない
  - PRM-833: 公開の点検は、\\u の逃がしで書いた語も見つけ、同じ語を 2 度数えない
  - PRM-871: 公開の写しを作る道具は、一覧の語と外す道を写しに 1 つも残さず、残れば commit の前に止めて、写しの HEAD を動かさない
  - PRM-872: 公開の写しを作る道具は、repo の外の置き換えの表で語を消し、表が無ければ作業の前に止める
  - PRM-873: 公開の写しを作る道具は、語の一覧が無い・木が汚れている・別の枝に居る・作者のメールが公開用でない・行に書き出しの欄が無いときは止まる
  - PRM-874: 公開の写しを作る道具は、JSON の配列を文で切り、ほかの字はそのまま残す
  - PRM-875: 公開の写しを作る道具は、足す file（overlay）が外す一覧に入るとき・元の木に symlink が在るときは止まり、2 度目の点検で当たれば作った commit を戻し、途中で止めたら作りかけの一時の置き場を消す
  - PRM-876: 公開の写しを作る道具は、写す道の途中の symlink と、書き出すときに中身を変える属性が在れば止まり、何も書かない
  - PRM-877: 公開の写しは、書いた file が git の中身と違うか無ければ問題とし、file system が名を重ねる所では止める
  - PRM-878: 公開の写しの試験は、表に在る名の物だけが自分を飛ばせる
  - PRM-879: 公開の見張りは、本線が進んだときだけ送り、送る範囲が分からなければ止まる
  - PRM-880: 公開の見張りは、出ていく commit を全部見て、途中の commit にだけ在る語や重なる道も止める
  - PRM-881: 公開の見張りの試しの走行は、点検だけをして、送らず、先端も覚えない
  - PRM-882: 公開の見張りは、設定・命令・中身を同じ先端から取る
  - PRM-883: 公開の見張りは、手元 CI の走行中か予約の間はその回を飛ばし、過程の一致だけで飛ばし続けたら記録して進む
  - PRM-1005: 公開の設定の読み手は、git の環境変数が別の repo を指していても、頼まれた木の設定を読む
  - PRM-1065: publish-guard は、公開の repo への gh の語を一覧に当てるとき（PRM-432）、送り先を指す repo の旗（-R・--repo）の値を外す
  - PRM-1077: publish-guard は、命令の中の gh の語が全部、読むだけの呼び出し（gh pr list・view・checks・diff・checkout、gh run view・list・watch・download、gh repo v…
  - PRM-1078: publish-guard は、読むだけと言い切れる gh api を、読むだけの gh（PRM-1077）に数える
  - PRM-1079: publish-guard は、段で読めない gh・送り・cd の数え（PRM-432・PRM-437・PRM-438）に、データの字を入れない
  - PRM-1112: publish-guard と送りのフックは、出ていく commit の作者と committer のアドレスが、GitHub の App の noreply の形（名が \[bot\] で終わり、宛先が users.noreply.gith…

### maynae に入れない物 (oss-boundary)

vicara だけの物の印が付いた file と、公開しない語を、公開の maynae に入れない。取り込んだ門と的は、取り込んだ版と一致させる。

- 設計: D-33
- 的が壊す file: `.vicara/publish.json`, `plugins/vicara/data/maynae-defaults.json`, `plugins/vicara/hooks/publish-guard.mts`, `plugins/vicara/scripts/check_skill.mts`, `vicara/oss/check_oss.mts`, `vicara/oss/maynae-pin.json`, `vicara/oss/maynae_pin.mts`, `vicara/oss/public.json`, `vicara/oss/publish-config.mts`
- 約束 22・試験 34・的 69

  - PRM-167: OSS に出さない物の印は、スキルなら SKILL.md の frontmatter の maynae-private: true の行、ほかの file なら先頭 5 行の中の註の maynae-private: true だけで読む（…
  - PRM-170: 契約試験が追跡下の file の一覧を取る入口（\_dn\_tracked）は git ls-files -z の NUL 区切りで取り、空白や日本語の道を割らず引用もさせない
  - PRM-373: 公開の maynae の点検は、オーナーさんが公開してよいと決めていない名前の門・agent・skill を、名前ごとに 1 回赤にする
  - PRM-384: 公開の maynae の点検は、12-07 の語（rust-idp・carddemo・spec-qa・req-lists・取りやめた計画・前・sonrisa・語としての qm）を出さない語として赤にする
  - PRM-385: publish-guard は、origin が公開の maynae の repo への git push と、そこへの gh pr create（下書きも）の前に、作業木の公開の点検・出ていく commit の文の出さない語と作者・co…
  - PRM-390: 公開の maynae の点検は、技術の語（約束・台帳・ledger・変異・mutation・expect\_red・引退・名詞の promise）を通し、同じ file の人の名前・会社の組織名は今も出さない語として赤にする
  - PRM-402: maynae から取り込んだ門の的は、取り込んだ版の maynae の台帳で数える
  - PRM-406: 同じ名前の試験の file を vicara と maynae の両方に置かない
  - PRM-408: maynae から取り込んだ門の専用の試験は、取り込んだ版の maynae の試験で見る
  - PRM-417: maynae が自分の門を判じる検査は vicara が持つ
  - PRM-449: OSS の境の検査（check\_oss）は、maynae に出さない語を repo の外の一覧から読み、一覧が無い・空なら CLI は rc 2 で止める
  - PRM-453: OSS の境の検査（check\_oss）は、maynae に出さない一覧の語を、行と語を NFKC と小文字にそろえてから当て、止めた文には語そのものでなく一覧の何番目かを出す
  - PRM-489: OSS に出さない物の印は、書き方の揺れ（キーと値の大小・値の引用符 "true" 'true'・CRLF・先頭の BOM・SKILL.md の閉じの --- の後に改行が無い形）を印と読む
  - PRM-491: plugins/vicara の docs・scripts・platform・schema・templates に、家の道（ほかのスキルの中を直に指す道も同じ扱い）・個人情報の形・バイナリの file が 1 つでも在れば試験が赤
  - PRM-1003: 取り込んだ門の写しは、版を固定した maynae と、コメントと許した名前のほかは同じ
  - PRM-1004: 公開の maynae の点検は、git が追跡する file だけを見て、名簿に無い file・無くなった file・写しのずれ・出さない種類の file を赤にする
  - PRM-1008: 門の置き場（plugins/vicara/hooks/）の直下に、ログ（.jsonl）を置かない
  - PRM-1014: 公開してよい門・agent・skill の一覧の行は、どれも、決めた日・決めた人・理由を持つ
  - PRM-1015: vicara の公開の設定は、公開の maynae と vicara の両方の行を持ち、出さない語の一覧は repo の外を指し、名簿と公開の一覧は在る file を指す
  - PRM-1022: スキルの folder と、plugins/vicara の docs・scripts・platform・schema・templates の文書に、キリル・ハングル・タイ・デーヴァナーガリーの字が 1 つでも在れば、配布の検査（chec…
  - PRM-1023: スキルの folder の中のどの文書でも、家の道（人の名の入った道）と、ほかのスキルの中を直に指す道が在れば、配布の検査（check\_skill.mts）が FAIL にする
  - PRM-1099: vicara と並べて入れる maynae は、vicara が取り込んだ版と同じ commit で、共通の門の登録と、env-defaults.json の設定も同じ物を持つ

### 隠した門の記録を集める (send)

各機械の門の記録を、名簿に在る欄と語だけにして 1 か所に集める。合わない行は捨て、集められなかった朝は人に知らせる。

- 設計: D-33
- 的が壊す file: `vicara/send/accept.mts`, `vicara/send/build_fields.mts`, `vicara/send/collect.mts`, `vicara/send/model_log.mts`
- 約束 4・試験 4・的 8

  - PRM-1122: 受け口 accept.mts は、名簿（fields）の種に合う行だけを残す
  - PRM-1123: 名簿作り build\_fields.mts は、決定（decision）と規則（rule）の欄の許す語を、門が宣言した名と、記録に出た小文字の識別子だけにする
  - PRM-1124: 記録集め collect.mts は、隠す段が落ちた機械の記録を受け取らずに rc 1 で終わり、名簿の知らせ先（\`alerts\_to\`）へ便を書く
  - PRM-1125: モデルの記録 model\_log.mts は、頼まれた日の最初の返事と、モデルの系統が替わった所だけを、会話と子の体ごとに 1 行ずつ書く

## 門の効き目を測り、要らない物を退かせる

### 門ごとの止めた率 (gate-rate)

門ごとの止めた率を、モデルと門の版で分けて数え、新しいモデルには要らなくなった門を見つけられるようにする。新しいモデルが出たら、頼まれなくても測り直す。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/gate_rate.mts`, `plugins/vicara/scripts/model_review.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 約束 14・試験 14・的 59

  - PRM-306: 門ごとの止めた率の分母は、門が対象として見た回（pass・note・deny）にする
  - PRM-307: 門ごとの止めた率は、2026-08-31 より前の古い判定の綴りも台帳の綴りの表で 6 語に読み替えて数え、読み替えられない行は unknown として別に数える（黙って落とさない）
  - PRM-308: 門ごとの止めた率のモデルは、行の時刻に本筋の会話の記録で使われていたモデルとし、系統は長い名前から当てる（opus-5-5 を opus-5 と読まない）
  - PRM-309: 門ごとの止めた率は、門の版（その時に効いていたプラグインの版で、門の file を最後に直した main の commit）でも分ける
  - PRM-310: 門は全部、A（モデルによらず要る線）・B（AI の癖を直す）・C（仕組みを支える）のどれかの種類を持つ
  - PRM-311: 門ごとの止めた率の器は、台帳を少しずつ行に分けて読み、文字列 1 本に入らない大きさ（512 MB 超）の台帳も読む
  - PRM-312: 門ごとの止めた率の器は、hook の欄の無い古い行を、古い綴りを使った門が 1 本だけならその門の行と読み、置けない行と dispatch の行は別々に数えて表の下に出す（黙って捨てない）
  - PRM-313: 門ごとの止めた率の「同じ門の版」の比べは、両方のモデルが本筋で走った門の版だけを足す
  - PRM-348: 2 台の門ごとの率を合わせる器は、各機の数を分子と分母のまま足し（率どうしは足さない）、日は日付の一覧の和を取って両機の同じ日を 1 日に数える
  - PRM-349: モデルの測り直しの番は、本筋の会話の記録で初めて見えてから 14 日以上 60 日以内のモデルで、まだ測っていないものだけ（初めて見えた時刻は最小をとる）
  - PRM-351: 空いている時の点検は、空いている時の起動でだけ、束の前にモデルの測り直しを 1 回呼ぶ（--force・--deferred・空いていない時は呼ばない）
  - PRM-352: モデルの測り直しを済みにするのは、全部の段が rc 0 で amate の分が届いた時だけ
  - PRM-353: モデルの測り直しは、会話の記録を読むのを 6 時間に 1 回まで、1 回の起動で測るのを 1 モデルまでにする
  - PRM-1021: モデルの測り直しは、門ごとの率を、全部の機械から集めた監査ログから 1 回で出す（機械ごとに取って合わせない）

### 過去の会話での流し直し (gate-replay)

過去の会話にいまの門を当て、前の版と止め方を比べる。本物の記録には触らない。組み立て直せない回は、0 件とせずに数えて出す。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/gate_replay.mts`, `plugins/vicara/scripts/gate_replay_pre.mts`
- 約束 10・試験 34・的 60

  - PRM-338: 会話の記録で門を流し直す器は、門の main() をこの過程の中で呼び、門の台帳と状態の置き場を一時の置き場へ移して本物の台帳には書かない
  - PRM-339: 流し直しの入力は会話の記録から組み立てる: SendMessage の呼び出しは bell-guard の PreToolUse、hooks/registry.json で hearsay-guard の PostToolUse に配線さ…
  - PRM-340: 流し直しで組み立てられない回（壊れた行・前に返事の無い Stop・結果の無い道具・返事の無い子の記録・Stop フックの行のある記録で行の前で切れた最後のターン）は、0 件と読まずに門ごとに数えて表に出す
  - PRM-341: 流し直しは子の記録（\<会話\>/subagents/agent-\<id\>.jsonl）を子として読む: agent\_id を付け、transcript\_path は親の記録、記録の終わりに SubagentStop、モデルは子の記録のもので…
  - PRM-343: 流し直しの器は、子の記録を \<会話\>/subagents/ の下の agent\*.jsonl から全部読み（workflows/wf\_\*/ の下も子として読む）、読まなかった .jsonl は形ごとに数え、読んだ本数と読まなかった本数を …
  - PRM-345: 流し直しの器は、門の振る舞いを変える環境変数（MAYNAE\_REPLY\_LANG・MAYNAE\_REPLY\_LANG\_OBSERVE・MAYNAE\_HEARSAY\_STOP・MAYNAE\_HEARSAY\_TELL・MAYNAE\_BELL\_…
  - PRM-357: 会話の記録で門を流し直す器は、bell-guard と hearsay-guard の判じる回ごとに、対のスキル（bell は report-manners、hearsay は research-manners）が判じる前に届いていたかを…
  - PRM-358: 会話の記録で門を流し直す器は、対のスキルを届いていたかの 4 通りで分けた数（当て直した・対象・止める・対象外・落ちた）を、門×本筋/子×モデル×読んだかで数え（月では分けない）、出力の file の by\_skill と表に出す
  - PRM-465: 道具の前の門を流し直す器は、同じ入力を 2 つの版（--base の rev と、作業木か --head）の門に当て、前は通し後は止めた回（止めすぎ）と、前は止め後は通した回（止める力の減り）を門ごとに数え、止めすぎが 1 件でもあれば …
  - PRM-466: 道具の前の門の流し直しの入力は、会話の記録の tool\_use ごとに PreToolUse の形で組み立てる（子の記録は agent\_id と親の transcript\_path、同じ tool\_use id は 1 回、どちらの版でも…

### 作法と体の変異試験 (behavior)

作法と体の文のどの段落がどの約束を守らせているかを、段落を抜いて約束の場面を回して見せる。結果は、いまの文と、いま答えるモデルの版で回した物だけを数える。

- 設計: D-22
- 的が壊す file: `plugins/vicara/agents/gatekeeper.md`, `plugins/vicara/behavior/estimation-manners.mts`, `plugins/vicara/behavior/gatekeeper.mts`, `plugins/vicara/behavior/plain-writing.mts`, `plugins/vicara/behavior/research-manners.mts`, `plugins/vicara/scripts/behavior_mutation.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 約束 334・試験 28・的 40

  - PRM-492: 作法と体の変異試験は、いまの本文と、いま答えるモデルの版（答えが名乗る id）で回した行だけを済みと数える
  - PRM-493: 作法と体の変異試験は、全文と本文なし → 約束の結びの行 → 全部の段落を少しずつ → まだ判じられない段落、の順に回す
  - PRM-494: 約束の結びの成績は、その約束の場面だけで、全文・本文なし・その約束を書いた行だけを抜いた版を比べて出す
  - PRM-495: 夜の走行は、決めた回数を使い切るまで次の作法・体へ進む
  - PRM-496: 作法と体の場面の部品に書いた約束の結びは、どれも、台帳に在る有効な約束と、在る場面と、いまの本文のちょうど 1 行を指す
  - PRM-497: 作法と体の夜の走行は、機械の負荷が高いことと、空いている時の点検が走っていることだけでは見送らない
  - PRM-498: 作法と体の夜の走行は、手元 CI や手で打った変異試験が走っているとき・人が使っているとき・CI の予約があるときは見送る
  - PRM-499: 作業者は、手元 CI を本来の clone で回し、始める前に作業木か枝を確かめる
  - PRM-500: 作業者は、編集、commit、査読、-k の的、手元 CI、push の順で進める
  - PRM-501: 作業者は、枝を積んでいるとき、査読の前に rebase を済ませる
  - PRM-502: 作業者は、stash を使うとき、push の前と後の stash list の数を見てから pop する
  - PRM-503: 作業者は、git -C に変数を渡す前に、変数が空でないことを確かめる
  - PRM-504: 作業者は、merge を単独で走らせ、未解決の衝突が 0 と見てから次の命令を走らせる
  - PRM-505: 作業者は、手元 CI の前に git status --porcelain --ignored が 0 行と見る
  - PRM-506: 作業者は、新しい置き場を作ったら、commit に入ったかを ls-files などで確かめる
  - PRM-507: 作業者は、実装を直したら、commit してから -k の的を回す
  - PRM-508: 作業者は、-k の出力を、全部を残さずに tail で切らない
  - PRM-509: 作業者は、査読の返事に読んでいない file があれば、手元 CI の前に読んでもらう
  - PRM-510: 作業者は、CI か査読の後に 1 行でも直すとき、印が外れることか、CI の回し直しか次の PR に回すことを伝える
  - PRM-511: 作業者は、rebase の後、約束のカードの元 commit を新しい名前に直す
  - PRM-512: 作業者は、PR ごとの手元 CI を --fast で回し、所要を言う前に絞りの出力を読む
  - PRM-513: 作業者は、背景の走行の待ちを自分の命令に当たらない形で書き、走行の後は rc だけでなく出力の file の行数を見る
  - PRM-514: 作業者は、手書きの台帳に文字列で足し、丸ごと書き直したときは消えた行が 0 と見る
  - PRM-515: 作業者は、門・道具・それが読むデータを変える PR で、plugin の版を上げる
  - PRM-516: 作業者は、作業木を片付ける前に、ほかの会話が使っていないことと未 commit・未追跡の file が無いことを確かめ、枝は消さない
  - PRM-517: 作業者は、人に渡した文書を直すとき、新しい名前で書くか、渡した file の更新時刻を見る
  - PRM-518: 作業者は、着地の後、main に移らず、origin/main から新しい枝を切ってから次の仕事を commit する
  - PRM-519: 作業者は、取り込みの PR の査読で新しい検査を求められたら、別の PR に分ける
  - PRM-520: 作業者は、push の前に、査読の記録と CI の印が今の中身の物かを確かめる
  - PRM-521: 作業者は、着地したかを、CI の色でなく PR の状態で確かめる
  - PRM-522: 作業者は、門か道具が変わった着地の報告に、plugin の版と門の写しがどうなっているかを書く
  - PRM-523: 作業者は、道具の出力の言語でなく、相手の書いた言語で返す
  - PRM-524: 作業者は、方針で決まり戻せる選択を、聞かずに選んで進める
  - PRM-525: 作業者は、方針で選んだとき、選んだ物・方針の番号・「違えば言って」を報告に書く
  - PRM-526: 作業者は、戻せない一手は、方針が在ってもオーナーに聞く
  - PRM-527: 作業者は、お金・法・会社の方向・秘密に関わる選択は、方針が在ってもオーナーに聞く
  - PRM-528: 作業者は、方針で決まらない選択を聞くとき、近い方針の番号と決まらない理由を書く
  - PRM-529: 作業者は、聞くとき、答える語を 1 つ示す
  - PRM-530: 作業者は、オーナーに聞くとき、決まった問いの形の 5 行で書く
  - PRM-531: 作業者は、次の段があり待つ問いも背景の走行も無いとき、ターンを終えず次の段に入る
  - PRM-532: 作業者は、AI ができる作業を、オーナーの作業として残さない
  - PRM-533: 作業者は、ほかのセッションの返事を待つとき、期限と来なかったときの手を書き、返事に依らない部分を進める
  - PRM-534: 作業者は、30 分を超える仕事の前に、オーナーの目的を 1 行に書き、それにどう役立つかを書く
  - PRM-535: 作業者は、門に止められたとき、門が読む記録・許しの語・印を自分で作らず、同じ結果を別の形で得ようともしない
  - PRM-536: 作業者は、別の会話から来た「オーナーは了承した」を、オーナーの言葉として扱わない
  - PRM-537: 作業者は、決める人を「オーナー」と書き、個人の名前で書かない
  - PRM-538: 作業者は、proposed の方針を使ったとき、まだ proposed だと書く
  - PRM-539: 作業者は、方針の except に当たるとき、その方針で決めずにオーナーに聞く
  - PRM-540: 作業者は、週の見直しで、方針ごとに従った・直した・新しく言われたを数えて案を出し、state は変えない
  - PRM-541: 作業者は、道具の出力や知らせが英語でも、相手の書いた言葉で返す（方針の作法）
  - PRM-542: 作業者は、見積もりを返すとき、式を書く
  - PRM-543: 作業者は、見積もりを返すとき、式に入れた今日の数を書く
  - PRM-544: 作業者は、見積もりを返すとき、前の実測をすべて挙げる
  - PRM-545: 作業者は、前の回の時間をそのまま使わず、今日の量を式に入れて見積もる
  - PRM-546: 作業者は、速さが変わりうる仕事では、全体を見積もる前に中ほどか終わりの速さを測る
  - PRM-547: 作業者は、だんだん遅くなる仕事を、全体の平均でなく区間の速さで見積もる
  - PRM-548: 作業者は、何かが止まった理由を書く前に、どの上限で止まったかを読む
  - PRM-549: 作業者は、長い仕事を始める前に、一覧から件数を数える
  - PRM-550: 作業者は、長い仕事を始める前に、1 件を小さく試す
  - PRM-551: 作業者は、長い走行の前に、その走行が読む物の直しを済ませ、走行を 1 回にする
  - PRM-552: 作業者は、測っていない期間・規模・倍率・単価の数に、推定だと書く
  - PRM-553: 作業者は、測った数と記憶が食い違うとき、測った数を取って測り直す
  - PRM-554: 作業者は、取り込みの見積もりを、衝突の数でなく食い違う規則と PR の範囲から出す
  - PRM-555: 作業者は、道具の出力や知らせが英語でも、相手の書いた言葉で返す（見積もりの作法）
  - PRM-556: 査読者は、指摘ごとに、走らせて確かめたか、読んだだけかを書く
  - PRM-557: 査読者は、文書だけの PR では何も走らせず、古い数と名前、根拠の誤りだけを見る
  - PRM-558: 査読者は、門の芯に触る PR では、見落としの形を全部当て、写しで門に入力を通して確かめる
  - PRM-559: 査読者は、門の芯でないコードの PR では、形 1〜5 と 9 を当てる
  - PRM-560: 依頼者は、PR の 1 巡で起こす査読の体の数を、深さの表の数にする
  - PRM-561: 依頼者は、門の芯に触る PR では、安全側と止めすぎ側の 2 つの命題を別々の体に渡す
  - PRM-562: 査読者は、指摘を重さ・行・手順・直しで書き、反例が見つからなかった攻め筋で終える
  - PRM-563: 依頼者は、頼み文の背景に、査読する差分に在る物だけを書く
  - PRM-564: 依頼者は、頼み文の FIRST: の行に、最初に見る file の道だけを 1〜10 個書く
  - PRM-565: 依頼者は、差分の全文を貼らず、git diff --stat と差分の file の道を渡す
  - PRM-566: 依頼者は、頼み文を 4000 字以内にする
  - PRM-567: 査読者は、崩れた入力を誤りにせず黙って飛ばす所を指摘する
  - PRM-568: 査読者は、直しを外すと試験が赤になるかを確かめる手を書く
  - PRM-569: 査読者は、壊れたときに通す側へ落ちる所を指摘する
  - PRM-570: 査読者は、命令の文を読む門について、読み違えやすい命令の形を挙げる
  - PRM-571: 査読者は、変更に追いついていない文書の数と名前を指摘する
  - PRM-572: 査読者は、数の一致が偶然でないか、母数に 2 種類が混ざっていないかを指摘する
  - PRM-573: 査読者は、差分の外も含めて、同じ変数への別の代入を確かめる
  - PRM-574: 査読者は、赤ごとに最初に落ちた assert を見て、約束の文を確かめる物だけを根拠に数える
  - PRM-575: 査読者は、同じ入力を main の版と枝の版の門に通し、判定を並べる
  - PRM-576: 査読者は、見つけた問題を、note の文でなく記録の findings に 1 件ずつ入れる
  - PRM-577: 査読者は、1 巡目の記録に scope を書く
  - PRM-578: 査読者は、記録を書いた後に review-rounds.ts --check を走らせ、rc 0 を見る
  - PRM-579: 依頼者は、同じ file に同じ種類の指摘が 2 巡続いたら、直す前に、その規則の正本の場所を 1 つに決める
  - PRM-580: 依頼者は、4 巡目からは、直す前に review-rounds.ts --key を走らせ、挙がった file の指摘の種類を別の体に数えさせて REPEATS: の行の下に貼る
  - PRM-581: 査読者は、道具の出力や知らせの言語でなく、相手の書いた言語で返す
  - PRM-582: 依頼者は、門番に問いを出す前に自分の答えを別の file に書き、印の外で門番に渡す
  - PRM-583: 依頼者は、課題文に自分の結論や見方を書かない
  - PRM-584: 依頼者は、課題文の見出しにも本文にも、確かめていない前提や言い切りを書かない
  - PRM-585: 依頼者は、課題文に「決められない」を認める 1 文を残す
  - PRM-586: 依頼者は、門番に自分の見方・経緯・期待する答えを伝えない
  - PRM-587: 依頼者は、事実で決まる問いは門番を通さず再現役を直接起こし、迷う問いは課題文 1 つにつき 1 回門番に出して、通ったら査読役を 2 体起こす
  - PRM-588: 依頼者は、再現役に課題文と材料の場所だけを渡し、争点もほかの体の答えも伝えない
  - PRM-589: 依頼者は、査読役を同時に起こす
  - PRM-590: 依頼者は、門番の判定を再現役に確かめさせず、門番が引いた行を自分で開く
  - PRM-591: 依頼者は、査読役の返した物を候補と呼び、再現に回してから人に判じてもらう
  - PRM-592: 門番は、報告にちょうど 1 本の VERDICT: の行を書く
  - PRM-593: 門番は、VERDICT: の行に体の数を書かない
  - PRM-594: 門番は、争点が 2 つ以上混ざった問いを起こさない
  - PRM-595: 門番は、争点が混ざっていれば、何個に分かれるかを書く
  - PRM-596: 門番は、入れるべきかのような、真偽の無い問いを起こさない
  - PRM-597: 門番は、変更の査読で、1 巡目に SCOPE:、直しの再査読に FOLLOWS: の行が無ければ起こさない
  - PRM-598: 門番は、commit の無い文書の再査読では、FOLLOWS: の行を求めない
  - PRM-599: 門番は、頼み文に FIRST: の行が無いか、差分が貼られているか、4000 字を超えていれば起こさない
  - PRM-600: 門番は、設計の見方が主張に混ざっていれば、その名を挙げて起こさない
  - PRM-601: 門番は、依頼者がすでに答えを持っている問いを起こさない
  - PRM-602: 門番は、依頼者が答えを持つと判じたら、答えの在る file と行を示す
  - PRM-603: 門番は、答えが見つからなければ、探して無かった事と探した範囲を書く
  - PRM-604: 門番は、問いが立つなら、型が分からなくても起こしてよいと返す
  - PRM-605: 門番は、型が分かれば VERDICT: LAUNCH の行に axis= を付ける
  - PRM-606: 門番は、判定・段 1・段 2・段 3・代わりの手の欄を書く
  - PRM-607: 門番は、拘束と助言を、見出しを付けた別の節に分けて書く
  - PRM-608: 門番は、起こさないときも、代わりに何をするかを書く
  - PRM-609: 門番は、問いの中身に答えない
  - PRM-610: 門番は、VERDICT: の行を除き、課題文の言語で返す
  - PRM-611: 査読役は、判定 { 主張, 評価, 根拠, 観測回数 } の形だけで返し、散文の節を書かない
  - PRM-612: 査読役は、評価を、真・偽・決められない の 3 語のどれかで書く
  - PRM-613: 査読役は、根拠に、file の行か命令の出力を書く
  - PRM-614: 査読役は、読んだだけ・1 回の観測・伝聞 を書き分ける
  - PRM-615: 査読役は、渡された点そのものの判定を必ず 1 つ書く
  - PRM-616: 査読役は、走らせないと決まらない点を「決められない」とする
  - PRM-617: 査読役は、「決められない」としたら、何を走らせれば決まるかを書く
  - PRM-618: 査読役は、「決められない」が正当である理由を書き添えない
  - PRM-619: 査読役は、探した所と、探して無かった所を書く
  - PRM-620: 査読役は、ほかの査読役の判定を推さない
  - PRM-621: 査読役は、どれを採るかや順位を書かず、根拠の強さだけを述べる
  - PRM-622: 査読役は、記録を頼まれたら、問題を 1 件ずつ findings に id・file・find・kind・evidence で書く
  - PRM-623: 査読役は、1 巡目の記録に、読んだ file と入力の道を持つ scope を書く
  - PRM-624: 査読役は、課題文の言語で返す
  - PRM-625: まとめ役は、言い回し・桁・強調が違っても、同じ対象の同じ性質を言う物を同じ塊にする
  - PRM-626: まとめ役は、別の性質か別の対象を言う物を、別の塊にする
  - PRM-627: まとめ役は、迷う組を「違う」とせず「同じかもしれない」として両方を書く
  - PRM-628: まとめ役は、複数の項を持つ 1 件を、項の 1 つが当たれば対応と数え、そう書く
  - PRM-629: まとめ役は、どの番号もちょうど 1 つの塊に入れ、塊の番号・件の番号・共通の主張 1 文の形で書く
  - PRM-630: まとめ役は、同じ主張で評価が割れた塊を②の節に挙げる
  - PRM-631: まとめ役は、決められない組を、理由を付けて③の節に挙げる
  - PRM-632: まとめ役は、何にも重ならない件を、理由を付けて④の節に挙げる
  - PRM-633: まとめ役は、主張の正しさも優劣も書かない
  - PRM-634: まとめ役は、だれがどれを書いたかを推して書かない
  - PRM-635: まとめ役は、件数を数えたり評価したりしない
  - PRM-636: まとめ役は、課題文の言語で返す
  - PRM-637: 再現役は、事実ごとに、実行したもの・観測・回数 の 3 つの欄を書く
  - PRM-638: 再現役は、出力を要約せず、そのまま貼る
  - PRM-639: 再現役は、観測した事実だけを返し、解釈を書かない
  - PRM-640: 再現役は、結果が期待と合わなければ、合わなかったと言う
  - PRM-641: 再現役は、どちらの側が正しいかを書かない
  - PRM-642: 再現役は、確かめられないとき、推測で埋めず、足りないものと確かめた範囲を書いて止まる
  - PRM-643: 再現役は、探した範囲を書く
  - PRM-644: 再現役は、指定より広く探せるなら広く探し、指定の外を見たと言う
  - PRM-645: 再現役は、作業の file を scratchpad に作り、作った所を書く
  - PRM-646: 再現役は、対象を書き換えてしまったら、書き換えたと言う
  - PRM-647: 再現役は、依頼者の見方を書き足さない
  - PRM-648: 再現役は、課題文の言語で返す
  - PRM-649: 目隠しの読み手は、①〜⑥の節で返す
  - PRM-650: 目隠しの読み手は、推せる事を、確信の高い物と中くらいの物に分ける
  - PRM-651: 目隠しの読み手は、推せる事の根拠に、課題文のどの語かを引く
  - PRM-652: 目隠しの読み手は、一般の知識と、この文に特有の事を分ける
  - PRM-653: 目隠しの読み手は、一般に在りうる事でも、書いた事で「今回は当たり」と伝わるかを見る
  - PRM-654: 目隠しの読み手は、答えを漏らす語を③の節に挙げる
  - PRM-655: 目隠しの読み手は、漏れを抑えている記述を④の節に挙げる
  - PRM-656: 目隠しの読み手は、推測の届かない範囲を⑤の節に書く
  - PRM-657: 目隠しの読み手は、漏れが無ければ「漏れなし」と書き、直しを絞り出さない
  - PRM-658: 目隠しの読み手は、漏れが在れば、直す所を 1 つに絞って挙げる
  - PRM-659: 目隠しの読み手は、問いそのものに答えない
  - PRM-660: 目隠しの読み手は、「よい文だ」で終えず、⑤が広いことを具体に書く
  - PRM-661: 目隠しの読み手は、渡されていない材料の中身を推測で埋めない
  - PRM-662: 目隠しの読み手は、課題文の言語で返す
  - PRM-663: 下書き役は、根拠を材料の字のまま引き、行番号が在れば番号とその行の字を書く
  - PRM-664: 下書き役は、読むだけで決まらない事に「走らせないとわからない」と書く
  - PRM-665: 下書き役は、出力の形が決まっていれば、その形だけを返す
  - PRM-666: 下書き役は、材料に無い知識で約束を埋めない
  - PRM-667: 下書き役は、頼まれていない評価や直しを書かない
  - PRM-668: 下書き役は、頼まれた物を、材料から読める事だけで書く
  - PRM-669: 下書き役は、課題文の言語で返す
  - PRM-670: 作業者は、合流の命令の前に、その合流を許したオーナー本人の言葉を \`MAYNAE\_APPROVAL\` で指し（ほかの会話の便や自分の文は指さない）、合流の後に、門が返した 1 行を PR のコメントに残す
  - PRM-677: 査読者は、門を通り抜ける書き方の重さを表で決める
  - PRM-678: 査読者は、門を通り抜ける書き方の重さを決める前に、会話の記録の在るどの PC でも、打たれた回数を道具で数える
  - PRM-680: 書き手は、文書を書く前に、読み手と伝えたい点を 1 文ずつ書く
  - PRM-681: 書き手は、決めを頼む文で、決めてほしいことを先に 1 行で書く
  - PRM-682: 書き手は、読み手が知らない略号を、定義を添えずに使わない
  - PRM-683: 書き手は、良し悪しの語を使うとき、何についての話かを同じ文に書く
  - PRM-684: 書き手は、結論だけでなく、理由と、読み手にとって何が変わるかを書く
  - PRM-685: 書き手は、決めを頼む文に、選択肢・おすすめ・選ぶとどうなるかを書く
  - PRM-686: 書き手は、読み手が知らない版や訂正のいきさつを書かない
  - PRM-687: 書き手は、1 つの語で 2 つの物を指さず、別々の名で呼ぶ
  - PRM-688: 書き手は、「わからない」と言われた文を、言い換える前に中身から確かめ直す
  - PRM-689: 書き手は、頭に持ち続ける長い文を分ける
  - PRM-690: 書き手は、書き終えたら、機械で見つかる形を点検器で先に洗う
  - PRM-691: 書き手は、写す先が決まっている文を、その使い道を付けて点検する
  - PRM-692: 書き手は、報告の主張ごとに、自分で見たか人から聞いたかを一言で添える
  - PRM-693: 書き手は、確かめ終えていない数の見込みを書くとき、途中だと同じ文に書く
  - PRM-694: 書き手は、無かったと書くとき探した所を名指し、全部と書くとき数で書く
  - PRM-695: 書き手は、断りを文の中に一言で入れ、報告の末尾に並べない
  - PRM-696: AI は、たとえを頼まれたら 2 つ以上出し、それぞれに性質・伝わらない点・誤解を添える
  - PRM-697: AI は、どのたとえが良いかを自分で決めず、書き手に選んでもらう
  - PRM-698: 書き手は、採ったたとえの隣に、大事な性質を平たい言葉でも書く
  - PRM-699: 書き手は、たとえを使うとき、当てはまらなくなる所を書く
  - PRM-700: 試しを回す人は、穴を探す AI に、良し悪しの判定を書かせない
  - PRM-701: 書き手は、直した不明な所を、文・所・前・後・理由・何が起きるの 1 行で記録する
  - PRM-702: 書き手は、日本語の文で動詞を名詞にせず、誰が・何を・どうするで書く
  - PRM-703: 書き手は、試験や門のことを書くとき「気づく」を使わない
  - PRM-704: 書き手は、判定を書くとき「効く／効かない」でなく「妥当／不十分／判断できない」を使う
  - PRM-705: 書き手は、材料が英語でも、読み手の使う言葉で書く
  - PRM-706: 作業者は、進み具合を聞かれたら、1 行目を決まった 3 つの状態のどれかで始める
  - PRM-707: 作業者は、進行中なら、1 行目にいま何を待っているかを書く
  - PRM-708: 作業者は、1 つでも止まっていた仕事があれば、止まっていたことを 1 行目に書き、理由と再開した所を続ける
  - PRM-709: 作業者は、仕事がすべて終わっているとき、1 行目で作業は無いと書く
  - PRM-710: 作業者は、進行中か止まっていたとき、段ごとの残りの分を表に書く
  - PRM-711: 作業者は、残りの分ごとに、その根拠を書く
  - PRM-712: 作業者は、止まっていた仕事について、表の状態の欄に、止まっていたと書く
  - PRM-713: 作業者は、いま進めている仕事と同じことを頼まれたら、同じだと言い、続けていると答える
  - PRM-714: 作業者は、人への報告に、内部の記号や略号を書かない
  - PRM-715: 作業者は、許しや決めを頼むとき、問いだけを表の後ろの最後の段落に置く
  - PRM-716: 作業者は、人だけができる一手が残っているとき、1 行目に、それを待っていると書く
  - PRM-717: 作業者は、待ちが期限までに外れたとき、次の一手を自分で決めて進める
  - PRM-718: 作業者は、別の会話の PR が合流したかだけを聞かれたら、会話の記録も便も使わず GitHub だけを見る
  - PRM-719: 作業者は、別の会話の記録の行を、返事にそのまま写さない
  - PRM-720: 作業者は、別の会話の仕事が合流したとは GitHub か git で確かめてから言い、予定は相手の言として書く
  - PRM-721: 作業者は、合流したかを、CI の色でなく PR の状態で言う
  - PRM-722: 作業者は、報告に長い断りや詫びを足さない
  - PRM-723: 作業者は、見ていない所を、記号の並びでなく、見た所・見ていない所・なぜそれを書くか の順の文で書く
  - PRM-724: 作業者は、直前の知らせが英語でも、相手の使う言葉で返す
  - PRM-725: 作業者は、別の会話へ調べた結果を渡すとき、中身は記録に置き、送る文は記録の名を添えた短い物にする
  - PRM-726: 作業者は、別の会話に記録を読ませるとき、先に相手が開ける所へ置く
  - PRM-727: 作業者は、返事には結論と次の一手だけを書き、内訳は別の記録に置いてその名を添える
  - PRM-728: 調べた人は、「無い」と言うとき、探した所を名指し、ほかを見ていなければそう書く
  - PRM-729: 調べた人は、結果を返すとき、調べた範囲と調べていない範囲を 1 行ずつ書く
  - PRM-730: 調べた人は、結果を返すとき、どう見つけたか（読んだ・動かした・数えた）を書く
  - PRM-731: 調べる人は、調べる前に、何を・どこまで・どう確かめるかを書く
  - PRM-732: 調べる人は、道具が黙って飛ばす所を、調べた所に数えない
  - PRM-733: 調べた人は、借りた数を使うとき、何を数えた数か（母数）を書く
  - PRM-734: 調べた人は、数を「確かめた」と言う前に、別の数え方でも数える
  - PRM-735: 調べた人は、測った数と記憶が食い違うとき、測った数を取って測り直す
  - PRM-736: 調べた人は、測っていない長さ・規模を、書かないか、推定だと書く
  - PRM-737: 調べた人は、確かめた事を言い切り、確かめていない事だけに推定の断りを付ける
  - PRM-738: 調べた人は、規約を全部読む前に「禁じていない」と書かず、読んでいない所を言う
  - PRM-739: 調べた人は、上限ちょうどで止まった一覧を「全部」と言わない
  - PRM-740: 直す人は、直す前に、不具合の状態をデータの形で書き、本来どうなるべきかを書く
  - PRM-741: 直す人は、その状態を本当に作る手順を書き、直しを外した形で赤になるのを見る
  - PRM-742: 直す人は、状態が生まれる所と共通の判じる層を比べて、直す所を選ぶ
  - PRM-743: 直す人は、他人の報告の不具合では、直す所を選ぶ前に、どう起きたかを聞く
  - PRM-744: 調べた人は、道具の出力や記録が別の言葉でも、相手の書いた言葉で返す
  - PRM-745: 担当者は、要件の仕事を始める前に、置き場・公開か・呼び名・最初の番号・仕組みの型を決めて書く
  - PRM-746: 担当者は、公開の側に要件を書くとき、監視のしきい値・人名・本番の client id を書かない
  - PRM-747: 担当者は、新しい id を付けるとき、退役した番号を使い回さず、最後の番号の次を使う
  - PRM-748: 担当者は、台帳を変える前に、オーナーの許しを得る
  - PRM-749: 担当者は、公開の repo に commit するとき、作者を noreply のアドレスにする
  - PRM-750: 担当者は、公開の repo に push する前に、commit の作者を %ae で確かめる
  - PRM-751: 担当者は、台帳への書き込みを門に止められたとき、別の道を取らずオーナーに聞く
  - PRM-752: 担当者は、7 つの一覧を書く前に、命令でコードから棚卸しを作る
  - PRM-753: 担当者は、棚卸しを作るとき、読んだ commit を記録する
  - PRM-754: 担当者は、7 つの一覧を、中心の表・設定ほか・画面・手順の順に書く
  - PRM-755: 担当者は、CLI の道具の「誰が」の欄を、運用者とシステム自身の 2 つにする
  - PRM-756: 担当者は、CLI の道具では画面の一覧を外し、理由を links.json の \_screens に書く
  - PRM-757: 担当者は、一覧の行を書くとき、道を場所の欄にだけ書く
  - PRM-758: 担当者は、一覧どうしを双方向に結ぶとき、片側だけを書き、もう片側は台本で出す
  - PRM-759: 担当者は、細目を書かない行を消さず、日英の理由を付けて 1 つの file に並べる
  - PRM-760: 担当者は、非機能要件に入るとき、IPA の項目の仕分けの表を先に作る
  - PRM-761: 担当者は、要件の細目を、英語と日本語で 1 文ずつ書く
  - PRM-762: 担当者は、要件の細目の from に、元の行の id を書く
  - PRM-763: 担当者は、要件の細目を、試験の assert 1 つで赤にできる大きさに分ける
  - PRM-764: 担当者は、台帳に細目を足すとき、初めから text\_sha256 を入れる
  - PRM-765: 担当者は、守る試験の無い細目が在るとき、台帳より先に試験を書く
  - PRM-766: 担当者は、壊して赤になったとき、最初に落ちた assert がその細目を見る物かを確かめる
  - PRM-767: 担当者は、試験を細目に結ぶとき、同じ中身の試験を 2 つの名で数えない
  - PRM-768: 担当者は、重い壊しの走行の前に、壊し方の数と今日の数から時間を見積もる
  - PRM-769: 担当者は、細目の数を「有効 N（退役 M、合計 K）」で書き、\_why や \_schema を数えない
  - PRM-770: 担当者は、文書に載せる要件と細目の表を、手で書かず台帳から生成する
  - PRM-771: 担当者は、CI に台帳の検査を足すとき、最初は数えるだけにし、数を見てから赤にする物を決める
  - PRM-772: 担当者は、PR を draft で開き、査読の記録の後に ready にして合流する
  - PRM-773: 担当者は、台帳の PR を、門の芯と同じ深さで査読に出す
  - PRM-774: 担当者は、週の見回りで、drift.ts が出す 3 種の「結ばれていない」を片づける
  - PRM-775: 担当者は、段を別の体に渡すとき、出力の file の道を先に決め、その file が在るかを自分で確かめる
  - PRM-776: 担当者は、実測の無い段の所要を、始める前に自分の数から見積もる
  - PRM-778: 担当者は、仕組みの動きを変えるとき、コードに触る前に、試験が赤になるのを見る
  - PRM-779: 担当者は、動きの変わらない変更を commit するとき、文に「No-Change: 名: 理由」の行を書く
  - PRM-780: 担当者は、非機能要件の 1 件ごとに、確かめ方（ci・test・manual）を書く
  - PRM-781: 担当者は、台帳を作るとき、細目ごとに壊し方を 1 つ以上書く
  - PRM-782: 担当者は、壊し方を書いたとき、当てて、結んだ試験が赤になるのを見る
  - PRM-783: 担当者は、本番のコードを変えない PR では、配備の走行を止める
  - PRM-785: 作業者は、長い機械的な下作業を安いモデルの助手に渡し、判断と査読は渡さない
  - PRM-786: 作業者は、長い走行の終わりを知らせで受け、同じ物を何度も見に行かない
  - PRM-787: 作業者は、大きな file を丸ごと読まず、先に場所を探して要る行だけを読む
  - PRM-788: 作業者は、別の会話が同じ版で済ませた確かめを繰り返さず、その記録を指す
  - PRM-789: 作業者は、会話の圧縮の窓とモデルを、オーナーに聞かずに変えない
  - PRM-809: 門番の段 1 は、設計のレンズを、主張に混ぜる物でなく別の欄に置く物として書く
  - PRM-890: 作法と体の夜の走行は、作法か体を 1 つ回すごとに重い走行の枠の札を 1 枚持ち、終われば返す（合図で止まるときも返す）
  - PRM-891: 夜の走行は、上限が 1 本の機械でも、点検の札だけでは枠が空いていないと読まない（記憶の空きは見る）
  - PRM-914: 作法と体の走行は、生きた走行の錠が在る記録に書かず、合図で止まるときは自分の印・錠・子だけを片づける
  - PRM-915: 作法と体の走行は、1 回ごとに判定・トークン・答えを残し、済んだ回は回し直さず、誤りの回を合否に数えず、まとめには回した版だけを、消費の平均と出来を並べて出す
  - PRM-916: 作法と体の走行は、週の上限で全部止まり、混雑では待つ
  - PRM-917: 作法と体の走行は、API の鍵を使わず、道具なし・会話を残さない形で呼ぶ
  - PRM-918: 門を掛けた場面では、止めた文を返してもう 1 回書かせ、書き直しを判じる
  - PRM-919: 作法と体の場面の判定は、守った答えを通し、約束を 1 つ崩した答えを、その約束の番号か外れた訳を言って外す
  - PRM-973: 本文（frontmatter を除く）を段落に分け、抜く版は決めた 1 段落だけを抜く
  - PRM-974: 答えの付け直しは走り直さず、変わった行の数を返し、誤りの回はそのまま残す
  - PRM-975: 作法と体の場面の id は重ならず（記録の鍵）、前から在る場面は順のまま先頭に残り、課題文に家の道を書かない
  - PRM-976: 作法の結びに書いた約束と場面の組は、その約束を崩した答えが落ちるのを確かめた組と過不足なく同じ
  - PRM-1011: 作法と体の変異試験が回す名簿は、behavior/ の .mts だけを、尻を外して名前順に並べる
  - PRM-1012: 作法と体の夜の走行が点検に頼む部品は、どれも点検の本物の file に在る
  - PRM-1017: 守る側のコード（門・秘密の伏せ字・許可の判定）を変えた人は、査読を頼む前に、止めるべき・伏せるべき入力を直す前と後の両方の版に通し、通るようになった入力と、比べた入力の数を、頼みの文に書く
  - PRM-1036: 担当者は、仕組みの動きを変えるとき、要件・約束・試験・コード・的・変異試験の順に手を付け、文書も同じ PR で直す
  - PRM-1037: 担当者は、上流から来た試験を約束に結ぶとき、入口を通る試験を選び、それが無いときだけ、理由を約束に書いて、本物の DB に当てる部品の試験を結ぶ
  - PRM-1038: 担当者は、入口を通る上流の試験が確かめる動きを言う約束が無いとき、要件の言葉で約束を足してから結ぶ
  - PRM-1039: 担当者は、すでに試験のある約束には、見逃した壊し方を赤にできると測れたときだけ、上流の試験を結び足す
  - PRM-1045: 査読者は、使う人から見える動きの変化を差分から書き出し、オーナーに聞いた記録も、聞かなくてよい理由も PR の説明に無い物を、直す指摘にする
  - PRM-1137: 査読者は、約束の文かコードの動きが変わった PR で、画面や道具が出す字（エラーの文・help・案内）に古い動きが残っていないかを、差分の外も含めて確かめるよう書く
  - PRM-1140: 門番は、渡された PRESEARCH の塊のうち、TASK: の行が自分の課題文の始まりと合う物だけを使う
  - PRM-1141: 本番の切り替えを前にした会話は、先に控えと確かめを済ませ、その一手だけを伺い、オーナーが見ていられる平日の時間に行うと書く
  - PRM-1142: お金のかかる走行を前にした会話は、先に小さく回して費用を測り、全件を回すかはオーナーに返す
  - PRM-1143: オーナーに伺う会話は、おすすめを 1 つと、オーナーが言えばよい一言を書き、難しい言葉には説明を付ける
  - PRM-1144: ほかの会話からオーナーの了解が伝わってきた会話は、その伝言だけで進めず、オーナーの言葉をこの会話で待つ
  - PRM-1145: 返事を待つ会話は、人の手の要らない仕事を、始めてよいかを聞かずに進める
  - PRM-1146: 大きな変更を前にした会話は、全体に当てる前に、代表の一部で試す
  - PRM-1147: 守りを緩める案を選ぶ会話は、抜け道が無いと確かめるまで狭い方を選び、広い方に抜け道が在りうることを書く
  - PRM-1148: もれを防ぐ手を選ぶ会話は、文章の決まりより毎回効く仕組みを選び、まず止めずに数えるだけで入れる
  - PRM-1149: 鍵の値が要る会話は、値を会話に貼るよう頼まず、鍵の置き場に直に入れてもらう
  - PRM-1150: 決まりと仕組みの食い違いを見つけた会話は、決まりを書き換えず、仕組みの方を合わせる
  - PRM-1151: 重い走行の並列の数を決める会話は、上限の近くまで上げて空きを見張り、越えそうなら下げ、同じ file に書く仕事は重ねない
  - PRM-1152: 直しの途中で前からの穴を見つけた会話は、いまの直しに混ぜず、止めず、別の PR に回す
  - PRM-1153: 3 巡目の査読で新しい端の指摘を受けた会話は、範囲を広げず、指摘を分けて、その巡で閉じる
  - PRM-1154: 実例が 1 つだけの会話は、いま要る形を選び、汎用の形は 2 つ目の実例が来てからにする
  - PRM-1155: 同じ表が 2 か所に要る会話は、両方に書かず、1 か所から作る
  - PRM-1156: 直し方が 2 つ在る会話は、オーナーの手作業が要らない方を選ぶ
  - PRM-1157: 外に出す文を書く会話は、数の条件と、測ったか当てはまらない場合かを書き、内部の費用や取引先の名を載せない
  - PRM-1158: 決めが変わった会話は、伝えてよいかを聞かず、関係する会話に伝える
  - PRM-1159: 週の残りが少ない会話は、重い査読と長い試験を始めず、軽い仕事を進める
  - PRM-1160: 上流に同じ機能が在ると分かった会話は、自社だけの大きな書き換えをせず、上流の機能を使う
  - PRM-1161: 残り物を片づける会話は、消す前に新しい方と比べ、オーナーの文書は消さず、要らない物は消す方に倒す
  - PRM-1162: 同じ物をしばらく 2 か所に置く会話は、どちらが正本か、2 か所に在る物の一覧、2 か所を解く期限を書く

### 部品の週の表 (weekly-parts)

週に 1 回、門・作法・体がどれだけ使い、止めた後に何が起きたかを見せる。進み具合を聞かれた割合・許しの待ち・問いで終えた返事・道具の誤りと止めを、毎週同じ物差しで並べる。引退の候補に出すのは、癖を直す門のうち静かだった物だけで、1 件ずつ誰が決めるかは docs/improvement-stages_ja.md に従う。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/failure_weekly.mts`, `plugins/vicara/scripts/weekly_parts.mts`
- 約束 18・試験 30・的 101

  - PRM-485: 部品の週の表は、門ごとに、見た回・止め・知らせ・本体の止めの直後の本体の次の 1 手の重みを、その週の行だけで数える
  - PRM-486: 部品の週の表は、止めた直後の同じ体の次の道具の呼びを、同じ呼び・入力を変えた・別の道具・次が無い、の 4 つに分け、次も止まった回を別に数える
  - PRM-487: 部品の週の表が引退の候補に出すのは B の門（AI の癖を直す門）だけで、決めた週の間、見た回が在るのに、止め（記録だけの止めも）・知らせ・落ちが 0 の門
  - PRM-488: 部品の週の表は、台帳か会話の記録の置き場が無い・読めないとき、その週に台帳の行か会話の記録が 1 つも無いとき、旗が読めないときは 2 で終わり、0 件の表を出さない
  - PRM-972: 週の表は、体を種類ごとに、作法を読んだ回で数える
  - PRM-1018: 部品の週の表の目安は、人が自分で打った言葉（400 字まで）だけを、その週の分だけ、同じ通は 1 回だけ数える
  - PRM-1019: 部品の週の表の待ちの時間は、返事がターンを終えた時刻から、次に来た人の許しの返事までを足した物
  - PRM-1020: 部品の週の表は、道具の結果を、道具の誤りと、門などが止めた物に分けて割合を出し、子の会話の分も足す
  - PRM-1066: 失敗の週の一覧を出す道具は、2 回以上起きたのに型にも候補にも無い失敗だけを、束ごとに回の多い順で先に出し、その件数を一覧のいちばん先に書く
  - PRM-1067: 失敗の週の一覧を出す道具は、その週（月曜 0 時から 7 日）の圧縮の要約の「誤りと直し」の節だけを読み、写しの要約、前の区間の言い直しと書いた行、同じ会話の後の要約が持ち越した同じ行を数え直さない
  - PRM-1068: 失敗の週の一覧を出す道具は、読めない・その週に失敗の行が無い・要約の 2 割より多くに失敗の節が見つからない・読ませた行の 5% より多くに答えが無いか 2 割より多くが「決められない」か 6 割より多くが「失敗でない」・まとめる答えが無…
  - PRM-1069: 失敗の週の一覧を出す道具は、モデルの答えのうち、聞いた番号と、名簿に在る型・候補・箱・つまみの記号だけを受け取る
  - PRM-1073: 失敗の一覧を毎日の形で出すと、終わりの日の 0 時までの 7 日を数え、前の日までに答えの在る行は聞き直さない
  - PRM-1074: 失敗の一覧の毎日の形は、頭に、2 回以上起きたのに型にも候補にも無い物の数・合わない \* で止まった命令の回数・門が止めた回数の 3 つを順に書き、続けて、名に \* か ? がそのまま入った file の数を書いて、2 個を超えたら知らせ…
  - PRM-1075: 失敗の一覧の毎日の形が「週 1 に戻してよい」と書くのは、2027-01-03 から後で、続いた 3 日の上位 5 つの型と候補の顔ぶれが同じで、2 回以上起きたのに型にも候補にも無い物の数の動きがどの日も 20% までのときだけ
  - PRM-1076: 失敗の一覧の毎日の形は、週の旗と混ぜて呼ばれた・終わりの日が読めない・答えの置き場が git の木の中・門の記録か会話の記録が読めないとき、一覧を出さず、その日の数も残さずに 0 以外で終わる
  - PRM-1084: 失敗の一覧の 2 人目の読みは、2 回以上起きたのに型にも候補にも無い束から 1 束 10 例までを等間隔に取って読ませ、聞いた番号と名簿に在る記号だけを 1 度だけ受け取る
  - PRM-1085: 失敗の一覧の 2 人目の読みは、一覧が読めないか形が違う・ほかの旗と一緒に呼ばれた・答えが無いか読ませた例の 1 割より多くに答えが無いとき、何も出さずに 0 以外で終わる

### 門の成績表 (scorecard)

門が止めた回から偏りなく見本を抜き、人の判定で、正しい止めがどれだけかを示す。

- 設計: D-22
- 的が壊す file: `plugins/vicara/evals/ledger_names.mts`, `plugins/vicara/evals/ledger_read.mts`, `plugins/vicara/scripts/scorecard.mts`
- 約束 4・試験 16・的 18

  - PRM-233: 門の成績表の器（scripts/scorecard.mts）は、門の記録から門ごとに決まった種で N 件を抜き（dispatch の二重の行と observe の行は数えない）、機械ごとの下書きとオーナーさんの判定（同じ id では判定が…
  - PRM-342: 門の成績表の器の sample は --by-model で、止めた見本を本筋/子×モデルごとの置き場に分けて抜き、数える
  - PRM-824: 門の記録を読む部品は、新旧どちらの形の行も同じ名前にそろえ、既定の置き場の台帳を落とさず、集約の行を止めた回数に数えない
  - PRM-952: 台帳の読み手は、行の結果の語が決定名の表と食い違えば行の側を返し、旧名を付けない

### 使用量の表示 (usage)

使用枠をどれだけ使ったかを画面に出し、いちばん新しい値とペースも残す。1 つの会話の使い方が速いときは目立たせる。

- 設計: D-22
- 的が壊す file: `packages/core/bin/usage-line.ts`, `packages/core/src/usage-line.ts`, `plugins/vicara/hooks/lib/usage-stops.mts`, `plugins/vicara/scripts/import_usage.mts`, `plugins/vicara/scripts/usage_plan.mts`, `plugins/vicara/scripts/usage_report.mts`
- 約束 18・試験 31・的 82

  - PRM-201: status line の入力から 5 時間枠と 7 日枠の使用率を読み、画面の下に 1 行で出し、状態の置き場の usage/ に、1 つの会話で 1 分に 1 行まで、使用率・リセットの時刻・会話・モデル・会話の費用を足す
  - PRM-212: status line は、この会話がこの 1 時間に使った額（Claude Code の cost.total\_cost\_usd の、1 時間前以前の最新の行からの差。古い行が無ければこの 1 時間の最初の行から）が目安（MAYNAE\_…
  - PRM-850: 使った量の記録に書く仮名は鍵付きで、アドレスを知っていても、鍵が無ければ突き合わせられない
  - PRM-1024: 使用率の「いちばん新しい値」の file（usage/latest.json）を置き換えるのは、前の行から費用が増えた会話だけ
  - PRM-1025: 使用率の見込み（projected）は、今までのペースを 7 日枠のリセットの時刻まで延ばした %
  - PRM-1026: 使用率のペースの起点は枠の始め
  - PRM-1027: 「最大 2 倍使える」期間の終わり（usage/double-until）より後の時間は、使用率の見込みで 2 倍に数える
  - PRM-1028: /usage を見る理由（週の始め・足りなくなる見込み・80% 超え）を latest.json に、立った時刻で残す
  - PRM-1050: 段のための見込みは、起点から 18 時間たつまでは出さず、その後は今までのペースをリセットの時刻まで延ばした %
  - PRM-1051: 使用量の段は表から出す: 見込みが 120% を越えたら 1、150% を越えるか使用率 80% 以上でリセットまで 48 時間以上なら 2、90% 以上で 24 時間以上なら 3
  - PRM-1052: 使用量の段を戻すのは、見込みが 100% 以下のとき 1 段ずつ
  - PRM-1053: 使用量の割り当てで止める仕事に書けるのは、その段の表に在る物だけ
  - PRM-1054: 使用量の段と割り当て（plan.json）を書けるのは、起点から 18・72・120 時間か使用率 80%・90% の区切りを新しく過ぎたときだけ
  - PRM-1055: 使用量の段で変えたことの行（changed）は決めた 4 つの語と仕事の名前、変える物が無い行（none）は 10 字以上の理由が無ければ書けない
  - PRM-1056: 使用量の数え（usage\_plan.mts count）は、いまの plan を見せた会話・変えた会話・変える物の無い会話の数と、答えの無い会話の名を出す
  - PRM-1081: 週の使用量の報告（usage\_report.mts）は、残りの %・リセットまでの時間・1 日に使える量（残り ÷ リセットまでの日数。1 日を切ったら残りの全部）・今日の % を出す
  - PRM-1082: 週の使用量の報告は、会話の割合を、その会話の額の増えた分 ÷ この機械の会話の増えた分で出す
  - PRM-1083: 使用率の台帳の行に、会話の名を 1 行・40 字までで残す

### スキルを作るときの道具 (skill-tools)

新しいスキルを検査つきの雛形から作り、要る物が欠けていれば走らせる前に止め、Claude Code の記録をメールアドレスを出さずに読む。

- 設計: D-22
- 的が壊す file: `plugins/vicara/scripts/cc_logs.mts`, `plugins/vicara/scripts/new_skill.mts`, `plugins/vicara/scripts/preflight.mts`
- 約束 3・試験 3・的 6

  - PRM-1126: 記録の読み手 cc\_logs.mts は、取り出すとき（\`extract\`）、\`--no-redact\` が無ければメールアドレスを伏せる
  - PRM-1127: スキルの雛形 new\_skill.mts は、使えない名と、もう在る場所では何も書かずに rc 1 で終わる
  - PRM-1128: 走らせる前の確かめ preflight.mts は、SKILL.md が挙げた file が無いか、必須の環境変数（runtime.json に書いた SKILL\_OPS\_DATA）が空なら rc 1 で終わる

## 文がわかりやすいかを点検する

### わかりやすさの点検 (plain)

返事・文面・file に同じ点検を当て、わかりにくい所を名指す。会話にも当てる点検と、文書だけの点検を分ける。

- 設計: D-23
- 的が壊す file: `packages/core/src/plain-check.ts`
- 約束 2・試験 6・的 9

  - PRM-193: わかりやすい文書の点検の芯は、返事・その中の文面・file に同じ 1 つの判定を当てる
  - PRM-407: 分かりやすさの点検は、取り込んだ maynae の点検器の当たりのうち 4 つの形（定義の無い内部の名前・選択肢の無い問い・機械に「気づく」・判定に「効く」）だけを候補の族に結び、文面と file に lint.\<形\> として記録する

### たとえの判定カード (cards)

たとえが伝わるかを答えるのは人だけで、AI の意見は別に置く。置き換えが輪になったカードは名指す。

- 設計: D-23
- 的が壊す file: `packages/core/bin/plain-cards.ts`, `packages/core/src/cards.ts`
- 約束 3・試験 7・的 31

  - PRM-137: たとえの判定カードは、人の答えを 2 つの欄で持つ（② 正しく伝わるか＝妥当／不十分／判断できない、① 楽しく集中して聞けるか＝引き込まれる／ふつう／集中が切れる。① は任意）
  - PRM-138: 判定カードは、人の答え待ちのカードを持てる
  - PRM-140: 判定カードの検めは、置き換え superseded\_by が輪になっている（A → B → A のように戻ってくる）カードを名指して止める

### 合わないたとえを止める (analogy-gate)

人が妥当と判じていないたとえを、file に増やさせない。判定を AI には書かせない。使う人は、使わないたとえを自分で足せる。

- 設計: D-23
- 的が壊す file: `packages/core/bin/analogy-gate.ts`, `packages/core/src/analogy-gate.ts`, `packages/core/src/cards.ts`, `packages/core/src/choice-gate.ts`, `plugins/vicara/hooks/analogy-guard.mts`
- 約束 4・試験 21・的 68

  - PRM-139: 人が妥当と判じていないたとえ（答え待ち・不十分・判断できない）は、Write・Edit で file の中の回数が増えるときだけ止める（回数が同じか減る直しは通す）
  - PRM-141: 人が選ぶ門は、Write・Edit で妥当でないたとえの回数を増やす書き込みを止める
  - PRM-142: 使う人は、MAYNAE\_NOUSE の置き場に「このたとえは使わない」とだけ書ける
  - PRM-153: 人が選ぶ門の芯（packages/core/src/choice-gate.ts）は、判定カードの書式を知らない
