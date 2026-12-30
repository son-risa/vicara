# vicara と maynae の 2 か所にある物（方針 P29 の対の一覧）

方針 P29: 同じ物を 2 か所に置くと決めたら、同じ commit で、どちらが正本か・対の一覧・2 か所を解く期限を書く。
いま 2 か所に在る file の対・正本・期限は `plugins/vicara/data/copies.json` に在り、CI が照らす（PRM-1166、2026-12-30）。この文書は、maynae を分けたときの経緯を残す。
この文書は 2026-12-12 に書いた。maynae #54 で、約束 114 枚と的 474 本を maynae の台帳に写した（正本は maynae）。

## 正本

| 物 | 正本 | もう 1 か所 | 2 か所にある理由 |
|---|---|---|---|
| 門のコード（hooks・data） | maynae の `packages/core/` | vicara の `plugins/vicara/vendor/maynae/`（版を固定した写し） | vicara は門を取り込んで自分の CI で試す（11-29 の決め） |
| 門だけを試す試験 | maynae の `tests/` | **2026-12-12 に解いた**。vicara の 24 組の file を消し、vicara の設定や道具と一緒に試す 15 本だけを `test_gate_<門>_vicara.ts`（7 file）に残した。取り込みの記録の `vendor.tests` に、取り込んだ版での門ごとの maynae の専用の試験の file が残る | 配線の試験が、取り込んだ門の専用の試験をこの一覧で数える（PRM-405）。`vendor.reached` には、取り込んだ版の maynae の試験が通す門の枝が残り、到達の試験はそれを通ったに数える。どちらの一覧も maynae と違えば `maynae_pin.mts --local` が赤（--local は maynae の試験を走らせ直す。約 1 分） |
| 約束 114 枚とその的 474 本 | maynae の `.vicara/ledger/` | **2026-12-12 に解いた**。vicara の 114 枚は引退（同じ番号のまま「正本は maynae」と書いた）、的 474 本は外した。vicara には、取り込みの記録 `vicara/oss/maynae-pin.json` の `vendor.targets` に、取り込んだ版での file ごとの maynae の的の数だけが残る | 配線の試験が、取り込んだ門の的をこの数で数える（PRM-402）。数が maynae の台帳と違えば `maynae_pin.mts --local` が赤 |
| 約束 30 枚（maynae #55・#56 で写した） | maynae の `.vicara/ledger/` | **2026-12-12 に 20 枚を引退にした**（vicara の的は取り込んだ木の上の写しで、maynae に同じ書き換えがあった）。残る 10 枚（PRM-82・112・133・190・196・198・200〔12-30 に引退、いまは 1138〕・211・236・303）は vicara にも置く | 10 枚は vicara 自身のコード（受け口 dispatch と lib/gate.mts の写し・review-rounds・presearch・plain-check・defer-guard）にも的がある。そのコードが約束を守っているので、両方の repo が持つ。dispatch と gate.mts を取り込みに替えたら、vicara の側を見直す |
| 分かりやすさの点検器（plain-lint）とその試験 `test_plain_lint.ts` | maynae の `packages/manners/bin/plain-lint.mjs` と `tests/test_plain_lint.ts` | **2026-12-13 に解いた**。vicara の点検器（TS）・試験・的 11 本を外し、約束 2 枚（PRM-123・125）は maynae の同じ番号へ移した。vicara は `dist/claude-code/bin/` を `plugins/vicara/vendor/maynae/bin/` に取り込み、plain-check が 4 つの形だけを族に結んで呼ぶ（PRM-407） | 族の表（`data/candidates.json`）は vicara の物なので、形と族の結びは vicara の plain-check に置く |

vicara に残る約束 21 枚（的 38 本）は、vicara にしか無い道具（review-rounds・取り込みの設定・配線・文書）と一緒に門を試す試験に当たるので、vicara が正本のまま。

## 対の一覧（試験の file、24 組）

| vicara | maynae |
|---|---|
| test_gate_bell.ts | test_gate_bell.ts |
| test_gate_body.ts | test_gate_body.ts |
| test_gate_branch.ts | test_gate_branch.ts |
| test_gate_compact-note.ts | test_gate_compact-note.ts |
| test_gate_cut-note.ts | test_gate_cut-note.ts |
| test_gate_discard.ts | test_gate_discard.ts |
| test_gate_hearsay.ts | test_gate_hearsay.ts |
| test_gate_heavy.ts | test_gate_heavy.ts |
| test_gate_intent.ts | test_gate_intent.ts |
| test_gate_lang.ts | test_gate_lang.ts |
| test_gate_payload.ts | test_gate_payload.ts |
| test_gate_peer.ts | test_gate_peer.ts |
| test_gate_plain-note.ts | test_gate_plain-note.ts |
| test_gate_pr.ts | test_gate_pr.ts |
| test_gate_progress-note.ts | test_gate_progress-note.ts |
| test_gate_progress.ts | test_gate_progress.ts |
| test_gate_push.ts | test_gate_push.ts |
| test_gate_rc.ts | test_gate_rc.ts |
| test_gate_review-recorder.ts | test_gate_review-recorder.ts |
| test_gate_secret.ts | test_gate_secret.ts |
| test_gate_stall-watch.ts | test_gate_stall.ts |
| test_gate_token-advice.ts | test_gate_token-advice.ts |
| test_gate_transcript.ts | test_gate_transcript.ts |
| test_npm_age_gate.ts | test_gate_npm_age.ts |

## 解き方と期限

- **期限: 2026-12-18**（試験の file の 24 組も、約束と的も）。
- 約束と的の解き方: 空いている時の点検が maynae の台帳も回すようにした（PRM-392。2026-12-30 に外した。いまは maynae の mutation.yml が GitHub で毎日当てる）。2026-12-12 の一巡で 474 本は全部赤だった。その後の PR で、vicara の 114 枚を引退にし（後継は置かず、同じ番号のまま maynae が正本と書いた）、474 本の的を外した。配線の試験の「名簿の門はどれも的を持つ」は、取り込んだ門については maynae の台帳の的の数（取り込みの記録の `vendor.targets`）も足して数える。
- 114 枚の文と的を直すときは maynae だけを直す。vicara は取り込みの版を進めるときに `--vendor` が数を書き直す。
- 試験の解き方（2026-12-12 に済み）: vicara の 24 組の試験 1,279 本のうち、maynae の同じ組の file に同じ名前の試験がある 1,188 本と、名前の言い換え（台帳→判定の記録など）だけの約 80 本を消した。vicara の設定（査読の記録を既定で求める・取り込んだ木の版）や vicara の道具（review-rounds・便の器・受け口の写し）と一緒に試す 15 本は `test_gate_<門>_vicara.ts` に残した。古い名前（ratchet: の接頭辞・peer-review:peer）を試す表の 3 行は残さなかった。的は、24 組の試験を当てにした 212 本のうち maynae に同じ書き換えがある 200 本と、取り込んだ木の上で maynae に移した 20 本を外した。
- 同じ名前の試験の file を vicara と maynae の両方に置かない検査を足した（2026-12-13、PRM-406。`maynae_pin.mts --local` が見る）。両方に在るのは `test_plain_lint.ts` だけで、上の表の未解決の行。
- 残り: 到達の検査（試験が門の枝を通すか）は vicara にしか無い。maynae の試験が通す枝は vicara の手元 CI が数えている。maynae 自身に到達の検査を持たせるのは、まだしていない。
- 解くまでの間、門の試験を足すときは maynae に足す。vicara の同じ名前の file に門だけの試験を足さない。
