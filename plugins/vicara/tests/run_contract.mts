// The contract-test bundler (P4 stage 3-1, 2026-11-11). Runs the TS test files that test_contract.py used to run one by one (stage 3-6,
// 2026-11-12: test_contract.py's last checks moved to TS tests and it is no longer run as a child), and keeps the checks that need
// **every** name that ran (names are unique,
// each `expect_red` hits exactly one check, each promise card hits exactly one check). The runner id stays `contract`
// (.ratchet-ledger/runners.json); the lines have the same shape as before, so contract-adapter.ts and the `expect_red` strings are unchanged.
// 契約試験の束ね役（P4 段3-1、2026-11-11）。test_contract.py が 1 本ずつ走らせていた TS の試験 file を走らせ（段3-6 で test_contract.py に
// 残った検査も TS の試験へ移し、子で走らせるのをやめた）、**走った全部の名前**が要る検査（名前は一意・expect_red はちょうど 1 件・約束はちょうど 1 本）を持つ。
// 走らせ役の id は `contract` のまま。行の形は今までと同じなので、contract-adapter.ts と expect_red の字は変えない。
//
// Usage / 使い方:
//   node plugins/vicara/tests/run_contract.mts                       everything / 丸ごと
//   node plugins/vicara/tests/run_contract.mts --plan NAME --out P   write a short plan for the check NAME (mutation slice) / 短い台本の計画を書く
//       --whole-file: the plan runs the row's file whole (no `only`), the runner's second try / 行の file を丸ごと走らせる計画（走らせ役の 2 段め）
//       --base B: when NAME is a whole-run check, read the names that ran from the baseline output B (wholePlan) / 全体の検査なら土台の出力 B から名前を読む
//   node plugins/vicara/tests/run_contract.mts --from P              run a plan (its rows only; no whole-run checks, unless the plan is a wholePlan)
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TESTS = join(REPO, "plugins", "vicara", "tests");
const PROMISES = join(REPO, ".vicara", "ledger", "promises" + ".json");

export interface Row { files: string[]; umb: string; each?: string; timeout?: number }
//   The table: one row per former section of test_contract.py (2026-11-11, moved in order). `umb` is the umbrella check
//   "<file> が通る" (kept word for word: targets and promise cards point at it). `each` makes one check per TS test
//   ("TS の試験 <each>: <name>"). `timeout` in seconds, as the old subprocess.run had it.
//   表: もとの test_contract.py の節ごとに 1 行（2026-11-11、順のまま移した）。umb は傘の検査（字のまま。的と約束カードが指す）。
//   each があれば TS の試験 1 本ごとに検査を 1 本出す。timeout は秒（もとの subprocess.run のまま）
export const TABLE: Row[] = [
  {"files": ["packages/core/test/test_judge.ts"], "umb": "**判定の部品（TypeScript）が、記録した Python の器の答えと同じ答えを出す**（新旧の比較と、約束 judge-1〜7 の形）", "each": "test_judge.ts"},
  {"files": ["packages/core/test/test_ledger.ts"], "umb": "**台帳の部品（TypeScript）が、変異の器（Python）と同じ的の鍵を出す**（本物の台帳の全項目と、逃がし方が分かれやすい見本）"},
  {"files": ["packages/core/test/test_record.ts"], "umb": "**記録の部品（TypeScript）が、走行の記録の形の約束を器（Python）と同じに検める**（合成した記録で全部の枝と、名前・残す本数）"},
  {"files": ["packages/core/test/test_target.ts"], "umb": "**汎用の走らせ役の宣言と出力の読み方（TypeScript）: 食い違いを名指しし、走り切らなかった回を赤と分ける**"},
  {"files": ["packages/core/test/test_line_adapter.ts"], "umb": "**行の読み手（TypeScript）: 走らせ役の出力（tap など）を 1 行ずつ読み、検査の名前と結果を取る**（名前の中の逃がした字を戻す）", "each": "test_line_adapter.ts"},
  {"files": ["packages/core/test/test_runner.ts"], "umb": "**汎用の走らせ役 段3: 芯が写して壊して走らせ、赤・赤くない・届かない・走り切らない・判定できないを分け、原本を変えない**", "each": "test_runner.ts", "timeout": 300},
  {"files": ["packages/core/test/test_promises.ts"], "umb": "**約束カード（TypeScript）: 状態ごとの欄・種類が要る承認・台帳の変わり方の決まり**", "each": "test_promises.ts", "timeout": 300},
  {"files": ["packages/core/test/test_runner_record.ts", "packages/core/test/test_ratchet_target.ts"], "umb": "**汎用の走らせ役 段4: 芯の結果を今の器と同じ形の走行の記録にし、的の鍵は今の器と同じ**", "timeout": 300},
  {"files": ["packages/core/test/test_compare_runs.ts", "packages/core/test/test_run_mutation_signal.ts"], "umb": "**汎用の走らせ役 段4: 今の器と新しい芯の走行の記録を的の鍵で比べ、分かれてよい所と比べない所を分ける**", "timeout": 300},
  {"files": ["packages/core/test/test_run_mutation_snapshot.ts"], "umb": "**変異試験の入口: 走り始めに木の写しを 1 度だけ取り、走行中の木の書き換えも元の gc も走行に混ぜない**", "each": "test_run_mutation_snapshot.ts", "timeout": 300},
  {"files": ["packages/core/test/test_select.ts"], "umb": "**的の選び方: 差分・鍵・名前で選び、絞れないときは言ったうえで全件に戻る**", "timeout": 300},
  {"files": ["packages/core/test/test_anchors.ts"], "umb": "**錨: 当てる前に答えの決まった的を確かめ、いつも同じ答えを言う器を捕まえる**", "timeout": 300},
  {"files": ["packages/core/test/test_idle.ts"], "umb": "**空いている時の点検の口: 鍵で選び、鍵ごとの結果を書き、同じ版の土台を使い回す（赤い土台は使い回さない）**", "each": "test_idle.ts", "timeout": 300},
  {"files": ["packages/core/test/test_requirements.ts"], "umb": "**要件: 覧の頁が台帳と同じ・PR の検査が CI で走る・約束の無い的が増えない**", "each": "test_requirements.ts"},
  {"files": ["packages/core/test/test_ledger_fit.ts"], "umb": "**約束に結ばない試験: 台帳のどの名も届かない試験を、走った一覧から数える**", "each": "test_ledger_fit.ts"},
  {"files": ["packages/core/test/test_report.ts"], "umb": "**約束の報告: 台帳と走行の記録から、死んだ検査・退いた番号・重なり（確か／下限）・足りない約束（抜き打ち）を名指す**", "each": "test_report.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_fixit.ts"], "umb": "**fixit-guard の試験（TypeScript）が通る**（失敗を認めたのに文書しか直していないターンを止める門）", "each": "test_gate_fixit.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_bell_vicara.ts"], "umb": "**bell-guard の試験（TypeScript）が通る**（長い中身を、便の置き場を示さずに送ったら止める門）", "each": "test_gate_bell_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_handoff_letters.ts"], "umb": "**便の器（handoff.mts）の試験（TypeScript）が通る**（便を書く・送る文を組む・読了を導出する・呼び出し器）", "each": "test_handoff_letters.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_defer.ts"], "umb": "**defer-guard の試験（TypeScript）が通る**（持ち越した変異試験が古いままの押しを止める門。2026-12-04 に push-guard から切り出した）", "each": "test_gate_defer.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_run.ts"], "umb": "**run-guard の試験（TypeScript）が通る**（測定の走行中は計器の版を動かさせない門。変異試験の走行中の書き込みは止めず、印の判定は ci_local のために残す）", "each": "test_gate_run.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_dispatch.ts"], "umb": "**dispatch の試験（TypeScript）が通る**（受け口が閉じる行事だけを止め、落ちたら通さず、道具ごとに門を選び、門の出力を 1 つの JSON に束ね、観測の旗と事故を台帳に残す）", "each": "test_gate_dispatch.ts", "timeout": 300},
  //   900 s, not 300 (2026-11-28): the file grew from 20 tests (11-15) to 79 (11-26), most of them calling git several times. Under the
  //   idle check's launchd ProcessType Background it took 372 s, so the row was cut at 300 s with no output at all, and every
  //   ledger-watch target was unjudged (baseline_not_pass) from 11-25 on
  //   300 秒でなく 900 秒（2026-11-28）: 試験が 20 本（11-15）から 79 本（11-26）に増え、多くが git を何度も呼ぶ。点検の launchd の
  //   ProcessType Background の下では 372 秒かかり、300 秒で切られると出力が 1 行も残らず、11-25 から ledger-watch の的が全部判定できなかった
  {"files": ["plugins/vicara/tests/test_gate_ledger-watch.ts"], "umb": "**ledger-watch の試験（TypeScript）が通る**（守る台帳が門を通らずに変わったら、道具の後と Stop で止め、戻すか許しの語で外す見張り）", "each": "test_gate_ledger-watch.ts", "timeout": 900},
  {"files": ["plugins/vicara/tests/test_gate_promise.ts"], "umb": "**promise-guard の試験（TypeScript）が通る**（約束を弱める書き換えを、そのターンの利用者自身の発言に allow PROMISE があるときだけ通し、芯が答えられなければ閉じる門）", "each": "test_gate_promise.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_plain-note_vicara.ts"], "umb": "**plain-note の試験（TypeScript）が通る**（わかりやすい文書の手筋を 3 か所で促し・確かめて記録する知らせ）", "each": "test_gate_plain-note_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_rate.ts"], "umb": "**門ごとの止めた率の器の試験（TypeScript）が通る**（モデルと門の版で分け、分母は門の対象の回）", "each": "test_gate_rate.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_model_review.ts"], "umb": "**新しいモデルの門の測り直しの器の試験（TypeScript）が通る**（14 日たったモデルを 1 回、2 台で測る）", "each": "test_model_review.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_replay.ts"], "umb": "**会話の記録で門を流し直す器の試験（TypeScript）が通る**（いまの門に当て、モデルで分け、組み立てられない回を数え、本物の台帳に書かない）", "each": "test_gate_replay.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_replay_pre.ts"], "umb": "**道具の前の門を 2 つの版に流し直して比べる器の試験（TypeScript）が通る**（止めすぎが増えたら rc 1・止める力の減りを数える・main の門も worker の門も・本物の台帳に書かない）", "each": "test_gate_replay_pre.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_branch_vicara.ts"], "umb": "**branch-guard の試験（TypeScript）が通る**（マージ済みの枝に押す・本流の上で commit するのを止める門）", "each": "test_gate_branch_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_anchor.ts"], "umb": "**anchor-guard の試験（TypeScript）が通る**（錨の file を書く呼び出しを、そのターンの利用者自身の発言に allow ANCHOR があるときだけ通す門の口）", "each": "test_gate_anchor.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_lang_vicara.ts"], "umb": "**lang-guard の試験（TypeScript）が通る**（MAYNAE_REPLY_LANG=ja のとき、英語ばかりの返事を止める門）", "each": "test_gate_lang_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_push_vicara.ts"], "umb": "**push-guard の命令の読み方の試験（TypeScript）が通る**（heredoc の本文と引用の中の文字列は push と読まず、本物の push は止まったまま。門は取り込んだ maynae の file）", "each": "test_gate_push_vicara.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_pr_vicara.ts"], "umb": "**test_gate_pr.ts が通る**（PR を作る前に、HEAD の査読の記録を確かめる門。門は取り込んだ maynae の file）", "each": "test_gate_pr_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_promo.ts"], "umb": "**promo-guard の試験（TypeScript）が通る**（候補を昇格させる着地に、判定者の査読の記録を求める門。2026-12-05 に pr-guard から切り出した）", "each": "test_gate_promo.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_publish.ts"], "umb": "**publish-guard の試験（TypeScript）が通る**（公開の maynae への push・PR の前に、木・commit の文と作者・PR の文を点検して止める）", "each": "test_gate_publish.ts", "timeout": 600},
  {"files": ["plugins/vicara/tests/test_gate_usage-note.ts"], "umb": "**usage-note の試験（TypeScript）が通る**（今までのペースだと 7 日枠がリセットの前に尽きる見込みのとき、会話ごとに 1 回だけ知らせる門。止めない）", "each": "test_gate_usage-note.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_shell-env.ts"], "umb": "**shell-env の試験（TypeScript）が通る**（合う file の無い `*` を字のまま渡す設定を、会話の始めに Claude の Bash だけへ効かせる門。止めない）", "each": "test_gate_shell-env.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_idle-note.ts"], "umb": "**idle-note の試験（TypeScript）が通る**（会話の始めに、知らせ先のセッションへ、まだ読まれていない空いている時の点検の便を知らせる門。止めない）", "each": "test_gate_idle-note.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_policy.ts"], "umb": "**policy-guard の試験（TypeScript）が通る**（返事の終わりに、方針で AI が進めるはずの選択・作業・待ちをオーナーに渡したかを数える門。止めない）", "each": "test_gate_policy.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_progress-judge.ts"], "umb": "**progress-judge の試験（TypeScript）が通る**（進み具合の問いを規則・分類器・Haiku の 3 段で見分け、progress-guard の差し込み口に書く門。止めない）", "each": "test_gate_progress-judge.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_peer_vicara.ts"], "umb": "**test_gate_peer.ts が通る**（査読役の起動を、門番の判定に結ぶ門）", "each": "test_gate_peer_vicara.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_wiring.ts"], "umb": "**配線・受け口・フック全般の試験（TypeScript）が通る**（門を横断する配線と、すべての門が落ちずに動き、落ちたら閉じること）", "each": "test_wiring.ts", "timeout": 600},
  {"files": ["plugins/vicara/tests/test_decisions.ts"], "umb": "**決定名と台帳の語彙の試験（TypeScript）が通る**（台帳の行が時刻・hook 欄・決定名の約束を守ること）", "each": "test_decisions.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_docs_and_points.ts"], "umb": "**文書・skill・強制点・門の文・OSS の試験（TypeScript）が通る**（文書と実装がずれず、門の文が表を通り、出さない物が OSS 側に混ざらないこと）", "each": "test_docs_and_points.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_mutation_harness.ts"], "umb": "**変異の器と台帳の試験（TypeScript）が通る**（台帳が腐らず、器の綴り・出口・約束の一覧がそろうこと）", "each": "test_mutation_harness.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_topology_data.ts"], "umb": "**繋ぎの正本の器の TS 版の試験（TypeScript）が通る**（同じ data で Python 版と同じ印字と .md を出すこと）", "each": "test_topology_data.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_boxes.ts"], "umb": "**箱の名簿と、もれの確かめの試験（TypeScript）が通る**", "each": "test_boxes.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_usage_plan.ts"], "umb": "**使用量の段の試験（TypeScript）が通る**（段の線・戻す線・割り当て・変えたことの行）", "each": "test_usage_plan.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_usage_report.ts"], "umb": "**使用量の報告の試験（TypeScript）が通る**（週の残り・1 日に使える量・会話ごとの割合。読むだけ）", "each": "test_usage_report.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_topology_families.ts"], "umb": "**族・手筋・軸2 の試験（TypeScript）が通る**（繋ぎの正本が両側から食い違わず、一軍の欄が埋まっていること）", "each": "test_topology_families.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_topology_candidates.ts"], "umb": "**候補・未決・文書の番号の試験（TypeScript）が通る**（登録した確かめ方がいまも同じ値を返し、候補の昇格が両側で食い違わないこと）", "each": "test_topology_candidates.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_ci_local.ts"], "umb": "**手元 CI の走らせ役の試験（TypeScript）が通る**（印・配布物の版・重なりの番人・段の一時の置き場が、走らせ役の振る舞いのまま保たれること）", "each": "test_ci_local.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_precheck.ts"], "umb": "**手元 CI の前の短い検査をまとめて走らせる道具の試験（TypeScript）が通る**（赤を全部並べ、走らせていない物を名指すこと）", "each": "test_precheck.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_typed_count.ts"], "umb": "**命令の書き方が打たれた回数を数える道具の試験（TypeScript）が通る**（打った回と引用の中だけの回を分け、数えられなかったときに 0 回と言わないこと）", "each": "test_typed_count.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_mutation_idle.ts"], "umb": "**空いている時の点検の試験（TypeScript）が通る**（点検の器が的の選び方・止め方・組の片づけを保つこと）", "each": "test_mutation_idle.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_mutation_auto.ts"], "umb": "**決まった壊し方の的の試験（TypeScript）が通る**（自動の的の作り方・当て方・戻し方と、点検が当てる条件を保つこと）", "each": "test_mutation_auto.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_weekly_parts.ts"], "umb": "**部品の週の表の試験（TypeScript）が通る**（門・作法・体の費用と、止めた後の動きを数え、引退の候補を癖を直す門に限ること）", "each": "test_weekly_parts.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_failure_weekly.ts"], "umb": "**失敗の週の一覧の試験（TypeScript）が通る**（その週の失敗を 1 回ずつ拾い、2 回以上起きた型の無い物を先に出し、答えが足りないときに一覧を出さないこと）", "each": "test_failure_weekly.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_behavior_mutation.ts"], "umb": "**作法と体の変異試験の器の試験（TypeScript）が通る**（いまの本文といまのモデルの版で回した分だけを数え、約束の結びごとに、その行を抜いた効き目を言うこと）", "each": "test_behavior_mutation.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_behavior_scenes_manners.ts"], "umb": "**作法の場面の判定の試験（TypeScript）が通る**（約束どおりの答えを通し、外れた答えを落とすこと）", "each": "test_behavior_scenes_manners.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_behavior_scenes_bodies.ts"], "umb": "**体と査読の手引きの場面の判定の試験（TypeScript）が通る**（約束どおりの答えを通し、外れた答えを落とすこと）", "each": "test_behavior_scenes_bodies.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_behavior_scenes_writing.ts"], "umb": "**書き方と報告の作法の場面の判定の試験（TypeScript）が通る**（約束どおりの答えを通し、外れた答えを落とすこと）", "each": "test_behavior_scenes_writing.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_behavior_scenes_research.ts"], "umb": "**調べ方と要件の作法の場面の判定の試験（TypeScript）が通る**（約束どおりの答えを通し、外れた答えを落とすこと）", "each": "test_behavior_scenes_research.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_behavior_scenes_policies.ts"], "umb": "**オーナーの方針の場面の判定の試験（TypeScript）が通る**（方針に従った答えを通し、外れた答えを落とすこと）", "each": "test_behavior_scenes_policies.ts", "timeout": 60},
  {"files": ["plugins/vicara/tests/test_scorecard.ts"], "umb": "**門の成績表の器の試験（TypeScript）が通る**（門ごとに決まった種で抜き、本物の率を 95% の幅の下端で 70% の線と比べること）", "each": "test_scorecard.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_contract_parts.ts"], "umb": "**契約試験の部品の試験（TypeScript）が通る**（全件に戻る条件の地図と、的の鍵の作り方が保たれること）", "each": "test_contract_parts.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_defer_and_record.ts"], "umb": "**持ち越しの台帳と走行の記録の試験（TypeScript）が通る**（mutation_defer.mts・record.ts が台帳と記録の約束を保つこと）", "each": "test_defer_and_record.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_analogy.ts"], "umb": "**analogy-guard の試験（TypeScript）が通る**（人が妥当と判じていないたとえを、回数が増えるときだけ止める門）", "each": "test_gate_analogy.ts", "timeout": 300},
  {"files": ["packages/core/test/test_plain_check.ts"], "umb": "**わかりやすい文書の点検（TypeScript）: 返事・文面・file に同じ 1 つの判定を当て、文面には使い道の手筋も当てる**", "each": "test_plain_check.ts", "timeout": 300},
  {"files": ["packages/core/test/test_grid.ts"], "umb": "**升の器（TypeScript）: 分野ごとの升の宣言を読み、升ごとの状態と、データの食い違いを分けて挙げる**", "each": "test_grid.ts", "timeout": 300},
  {"files": ["packages/core/test/test_candidates.ts"], "umb": "**候補の採否の記録（TypeScript）: 昇格は在る行き先を書き、約束カードへなら現役で的を持つ。破棄は理由を書く**", "each": "test_candidates.ts", "timeout": 300},
  {"files": ["packages/core/test/test_drafts.ts"], "umb": "下書きの数え（TypeScript）: 引用は材料に在り、組は出所で数え、2 つの分け方は共通の対で比べる", "each": "test_drafts.ts", "timeout": 300},
  {"files": ["packages/core/test/test_cards.ts"], "umb": "判定カード（TypeScript）: 人の答えは 2 つの欄で持ち、AI の答えは別に置き、一致は欄ごとに数える", "each": "test_cards.ts", "timeout": 300},
  {"files": ["packages/core/test/test_load.ts"], "umb": "変異の走行のまわりの負荷: 始めと終わりの混み具合と、同時に走っていたほかの重い走行の最大数を記録に残す", "each": "test_load.ts", "timeout": 300},
  {"files": ["packages/core/test/test_analogy_gate.ts"], "umb": "人が選ぶ門の芯（TypeScript）: 妥当と判じられていないたとえは、回数が増えるときだけ止める", "each": "test_analogy_gate.ts", "timeout": 300},
  {"files": ["packages/core/test/test_choice_gate.ts"], "umb": "人が選ぶ門の汎用の芯（TypeScript）: 項目だけで、止める文が増えるときだけ止める", "each": "test_choice_gate.ts", "timeout": 300},
  {"files": ["packages/core/test/test_turn_head.ts"], "umb": "**ターンの頭のオーナー自身の言葉（TypeScript）: 続けて送った何通かも読み、アシスタント・peer・知らせの行で止める**", "each": "test_turn_head.ts", "timeout": 120},
  {"files": ["packages/core/test/test_review_rounds.ts"], "umb": "**査読の輪の記録（TypeScript）: 巡は follows をたどり、指摘は行を字面で指し、助言の表は最初に合った行を採る**", "each": "test_review_rounds.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_import_pseudonym.ts"], "umb": "**取り込みの仮名は鍵付きの HMAC（TypeScript）: アドレスを知っていても鍵なしでは突き合わせられない**", "each": "test_import_pseudonym.ts", "timeout": 300},
  {"files": ["packages/core/test/test_review_record.ts"], "umb": "**査読の記録を 1 命令で（TypeScript）: 鍵・sha・変えた file は git から取り、書く前に欄を確かめ、指摘か「なし」を必ず聞く**", "each": "test_review_record.ts", "timeout": 300},
  {"files": ["packages/core/test/test_gate_presearch.ts"], "umb": "**門番の前の記録探し（TypeScript）: 鍵は TASK の中から拾い、語として当て、上限を守り、印を作らせない**", "each": "test_gate_presearch.ts", "timeout": 300},
  {"files": ["packages/core/test/test_usage_line.ts"], "umb": "**使用率の status line（TypeScript）: 2 つの枠を読み、1 行を出し、1 つの会話で 1 分に 1 行だけ足し、決して落ちない**", "each": "test_usage_line.ts", "timeout": 300},
  {"files": ["packages/core/test/test_mutation_results.ts"], "umb": "**変異試験の的ごとの最後の結果を残す道具: 台帳を分け、1 回の通しのときだけまとめ、いまの台帳と照らす**", "each": "test_mutation_results.ts", "timeout": 300},
  {"files": ["packages/core/test/test_mutation_due.ts"], "umb": "**変異試験の的を今日走らせるかの判定: 全部・変わった的だけ・走らせない を、台帳と残した結果と git から決める**", "each": "test_mutation_due.ts", "timeout": 300},
  {"files": ["packages/core/test/test_system_drift.ts"], "umb": "**別のシステムの台帳のずれの照合（TypeScript）: check-drift.sh の (a) 的の find と (c) 台帳の指し先を同じ答えで照らし、読めないものは通さない**", "each": "test_system_drift.ts", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_gate_words.ts"], "umb": "**vicara の語の file: env-defaults.json の MAYNAE_WORDS_FILE から入り、repo の外でも約束・変異・mutation を 2 つの門の語に数える（入口 dispatch.mts を通す）**", "each": "test_gate_words.ts", "timeout": 300},
  {"files": ["vicara/oss/tests/test_oss_check.ts"], "umb": "**公開の maynae の点検: 名簿・写し・出さない語に加え、公開を決めていない名前の門・agent・skill を赤にする**", "each": "test_oss_check.ts", "timeout": 120},
  {"files": ["vicara/oss/tests/test_export.ts"], "umb": "**公開の写しの書き出しと見張り: 写しに一覧の語と外す道を入れず、門と同じ点検を commit の前と push の前に当て、当たれば止める**", "each": "test_export.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_gate_npm_age_vicara.ts"], "umb": "**npm の 7 日待ちの門（TypeScript、口も TS）: 待ちを外す・短くする形を止め、利用者の allow NPM だけで通し、振り分け役が .mts の門を node で起こす**", "each": "test_gate_npm_age_vicara.ts", "timeout": 300},
  {"files": ["packages/core/test/test_bindings.ts"], "umb": "**約束と試験の結びの試験（TypeScript）が通る**: 的から結びを書き出し、台帳に無い試験・引退した約束・結びに無い的を誤りにする", "timeout": 120},
  {"files": ["plugins/vicara/tests/test_ways_in.ts"], "umb": "**人か予定の仕事が起こす道具の試験（TypeScript）が通る**（記録の送り側・記録の読み手・スキルの雛形・走らせる前の確かめ・実行系の検査・頁の公開）", "each": "test_ways_in.ts", "timeout": 300},
  {"files": ["plugins/vicara/tests/test_req_tools.ts"], "umb": "**変異試験の道具を req-tools から取る部品の試験（TypeScript）が通る**（mutation.yml が名指す版だけを取る・取れなければ止まる）", "each": "test_req_tools.ts", "timeout": 300},
  {"files": ["packages/core/test/test_anchor_gate.ts"], "umb": "**錨の門の芯: 錨の file を書く呼び出しを見分け、通せるのはそのターンの利用者自身の発言の許しの語だけ**", "timeout": 300},
  {"files": ["packages/core/test/test_promise_gate.ts"], "umb": "**約束の門の芯: 約束の台帳を弱める書き換えを見分け、通せるのはそのターンの利用者自身の発言の許しの語だけ**", "each": "test_promise_gate.ts", "timeout": 300},
  {"files": ["packages/core/test/test_standing_scan.ts"], "umb": "**期限つきの許しの読み残し: 記録の末尾より前の許しの行を、位置だけの控えと毎回の読み直しで拾う**", "each": "test_standing_scan.ts", "timeout": 300},
];

export interface Line { ok: boolean; src: string; name: string }
const CHECK_RE = /^ {2}([✓✗]) \[([^\]]+)\] (.*?)(?:\t.*)?$/;
export function parseCheck(l: string): Line | null {
  const m = CHECK_RE.exec(l);
  return m ? { ok: m[1] === "✓", src: m[2], name: m[3] } : null;
}

//   Same reading as the old `_ts_each`: only the top-level ✔／✖ lines, stop at the summary (ℹ tests)
//   もとの `_ts_each` と同じ読み方: 頭の行（字下げの無い ✔／✖）だけを読み、集計（ℹ tests）で止める
export function tsEach(stdout: string): [boolean, string][] {
  const seen: [boolean, string][] = [];
  for (const l of (stdout || "").split("\n")) {
    if (l.startsWith("ℹ tests")) break;
    const m = /^([✔✖﹣]) (.*?)(?: \([0-9.]+m?s\))?(?: # .*)?$/.exec(l);
    if (m) seen.push([m[1] === "✔", m[2]]);
  }
  return seen;
}

//   Why each test failed, from node's closing "✖ failing tests:" section: the test's name and the first lines of its error, without the
//   stack. The umbrella's detail line carries them, so a run's record can say why a check fell (2026-12-01: 8 exact targets went
//   not_exact in the idle check on 4 collateral checks that 3 local reruns never reproduced, and nothing kept the reason)
//   それぞれの試験が落ちた理由を、node の終わりの「✖ failing tests:」の節から取る: 試験の名前と、誤りの頭の数行（stack は除く）。傘の注の行に
//   載せ、走行の記録が検査の落ちた理由を言えるようにする（2026-12-01: 点検で exact の的 8 本が巻き添え 4 本で not_exact になり、手元で 3 通り
//   走らせても再現せず、理由がどこにも残っていなかった）
export function failReasons(stdout: string, each = 600, most = 5): string[] {
  //   The last such heading: node prints it once at the end, and a test may print the same words earlier (review, 2026-12-01)
  //   最後の見出しから: node は終わりに 1 度だけ刷り、試験が同じ字を前に刷ることがある（査読、2026-12-01）
  //   Limits: a subtest shows only its own name, a file that fails to load says only 'test failed', and a deepEqual keeps only the first
  //   lines of its diff (the 4-line cap) / 限界: 入れ子の試験は自分の名前だけ・読み込みで落ちた file は 'test failed' だけ・deepEqual は差の頭の数行だけ
  const at = (stdout || "").lastIndexOf("\n✖ failing tests:");
  if (at < 0) return [];
  const got: string[] = [];
  let cur: string[] | null = null;
  const close = () => { if (cur) got.push(cur.join(" ／ ").slice(0, each)); cur = null; };
  for (const l of stdout.slice(at).split("\n").slice(2)) {
    const m = /^✖ (.*?)(?: \([0-9.]+m?s\))?$/.exec(l);
    if (m) { close(); cur = [m[1]]; continue; }
    if (!cur || !l.trim() || /^\s+at /.test(l) || l.startsWith("test at ")) continue;
    if (cur.length < 4) cur.push(l.trim());
  }
  close();
  return got.slice(0, most);
}

//   The one place a per-test check name is made (runRow prints it, rowsFor reads its head; PRM-146's check sees they agree)
//   TS の試験 1 本ごとの検査の名前を作る所は 1 つ（runRow が刷り、rowsFor が頭を読む。PRM-146 の検査が両者の一致を見る）
export function eachName(each: string, nm: string): string {
  return `TS の試験 ${each}: ${nm}`;
}

//   Rows a check name can come from: the umbrella contains it, or it is (part of) the "TS の試験 <each>: " head
//   その名前を出しうる行: 傘の名がそれを含む、または「TS の試験 <each>: 」の頭（かその一部）
export function rowsFor(needle: string, table: Row[] = TABLE): number[] {
  const out: number[] = [];
  table.forEach((r, i) => {
    const head = r.each ? eachName(r.each, "") : null;
    if (r.umb.includes(needle) || (head && (needle.startsWith(head) || head.includes(needle)))) out.push(i);
  });
  return out;
}

//   The one test a short plan runs (mutation speed, 2026-11-13): when the name is a per-test name of exactly one row, the plan
//   carries the test's own name (what follows the "TS の試験 <each>: " head) and the row runs with --test-name-pattern, so the other
//   tests of the file do not run (test_gate_hearsay.ts: 26 s whole, 0.7 s for one test). The name may be a head of the full name
//   (expect_red is matched by head), so the pattern is anchored at the start only. An umbrella name, or a name that fits two
//   rows, gets no `only` and the rows run whole as before. Safety is the runner's (sliceOk): the same plan must be green on the
//   unmutated tree and print the target, else the short plan is not used
//   短い台本が走らせる試験 1 本（変異の速さ、2026-11-13）: 名前がちょうど 1 行の「1 本ごとの名前」なら、計画に試験そのものの名前
//   （「TS の試験 <each>: 」の頭の後ろ）を載せ、その行を --test-name-pattern で走らせる（file のほかの試験は走らない）。名前は頭だけの
//   ことがあるので、型は先頭だけを留める。傘の名前・2 行に当たる名前は only を持たず、今までどおり行を丸ごと走らせる
export function onlyFor(needle: string, table: Row[] = TABLE): string | null {
  const rows = rowsFor(needle, table);
  if (rows.length !== 1) return null;
  const r = table[rows[0]];
  const head = r.each ? eachName(r.each, "") : null;
  if (!head || !needle.startsWith(head) || needle.length === head.length || r.files.length !== 1) return null;
  return needle.slice(head.length);
}
//   The plan --plan writes. With wholeFile the plan carries no `only`, so --from runs the row's file whole: the runner's second
//   try (slice.wide_cmd) for a test that is red alone because it leans on what an earlier test of the same file left (12 of 332
//   target names on the unmutated tree, 2026-11-13). null when no row prints the name (no plan; the runner runs everything)
//   --plan が書く計画。wholeFile なら only を載せず、--from は行の file を丸ごと走らせる: 同じ file の前の試験が残した物に頼り、1 本だけでは
//   赤い試験のための、走らせ役の 2 段め（slice.wide_cmd。変異なしの木で的の名前 332 本中 12 本、2026-11-13）。名前を刷る行が無ければ null
export function planFor(needle: string, wholeFile: boolean, table: Row[] = TABLE): { rows: number[]; only?: string } | null {
  const rows = rowsFor(needle, table);
  if (!rows.length) return null;
  const only = wholeFile ? null : onlyFor(needle, table);
  return { rows, ...(only ? { only } : {}) };
}
//   The whole-run checks (wholeRunChecks), without the `**` marks and the varying tail. A plan for one of them needs every name that ran
//   全体の検査（wholeRunChecks）の名前。`**` と変わる尻尾は除く。これらの計画には、走った全部の名前が要る
export const WHOLE_HEADS = [
  "検査の名前が、走った全件で一意である",
  "約束の一覧: 約束が挙げる検査は、実際に走った検査の名前のちょうど 1 本に当たる",
  "`expect_red` が、ちょうど 1 件の検査を指している",
  "`expect_red` が、実在する検査を指している",
];
const isWhole = (name: string): boolean => { const s = name.replaceAll("**", ""); return WHOLE_HEADS.some((h) => s.includes(h)); };
//   The check names in a run's output (the lines check() prints: "  ✓ [src] why" or "  ✗ [src] why", a note after a tab), in order
//   走った出力の検査の名前（check() が刷る行「  ✓ [src] why」「  ✗ [src] why」。注は tab の後）を順に
export function namesFromOutput(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const m = /^  [✓✗] \[[^\]]*\] (.*)$/u.exec(line);
    if (m) out.push(m[1].split("\t")[0]);
  }
  return out;
}
//   The plan for a whole-run check (2026-11-14, speed design 2): no rows; the names that ran come from the baseline's output (the runner
//   puts it at slice.base_out), without the whole-run checks' own names (they are printed again by this run). null when the needle is not a
//   whole-run check, or the baseline output has no names. A mutation of a ledger file then costs only the whole-run checks, not every test.
//   The names are the baseline's: a mutation that would change a name some test prints is not seen here, which is why the runner applies the
//   whole run again when the short script is not red (②), and ① runs this plan on the unmutated tree first
//   全体の検査の計画（2026-11-14、速くする設計 2）: 行は走らせない。走った名前は土台の出力（走らせ役が slice.base_out に置く）から取り、
//   全体の検査自身の名前は除く（この回にまた刷る）。狙いが全体の検査でない・土台の出力に名前が無ければ null。台帳の file への変異は、
//   全部の試験でなく全体の検査だけで当たる。名前は土台のもの: ある試験が刷る名前を変える変異はここでは見えないので、台本で赤くなければ
//   走らせ役が丸ごとで当て直す（②）。① は変異なしの木でこの計画を先に走らせる
export function wholePlan(needle: string, baseText: string): { rows: number[]; whole_checks: true; names: string[] } | null {
  const n = needle.replaceAll("**", "");
  if (!n || !WHOLE_HEADS.some((h) => h.includes(n))) return null;
  const names = namesFromOutput(baseText).filter((x) => !isWhole(x));
  return names.length ? { rows: [], whole_checks: true, names } : null;
}
export function onlyPattern(only: string): string {
  return "^" + only.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
}

const names: string[] = [];
const bySrc: Record<string, number> = {};
let ng = 0;
function check(ok: boolean, src: string, why: string, detail = "", note = ""): void {
  if (!ok) ng++;
  names.push(why);
  bySrc[src] = (bySrc[src] ?? 0) + 1;
  console.log(`  ${ok ? "✓" : "✗"} [${src}] ${why}` + (note ? `\t${note}` : ""));
  if (!ok && detail) console.log(`      ${detail}`);
}

function envFor(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  //   A nested node --test inherits NODE_TEST_CONTEXT and then reports rc 0 even when its tests fail
  //   入れ子の node --test は NODE_TEST_CONTEXT を受け継ぐと、中の試験が落ちても rc 0 を返す
  const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  //   The observe flag for named gates set for real use (settings env) must not reach the tests: a named gate would stop nothing and a
  //   test expecting it to stop would go red, or a target live (2026-11-19 review, medium 3) /
  //   本番の名指しの観測の旗（settings の env）を試験に渡さない。名指しの門が止めず、止めると見込む試験が赤に、的が偽って生きる（2026-11-19 の査読 中3）
  if (!Object.hasOwn(extra, "MAYNAE_OBSERVE_GATES")) delete e.MAYNAE_OBSERVE_GATES;
  return e;
}

//   The names (and results) one row prints, in order: the umbrella, then one per TS test. runRow prints exactly these
//   1 行が刷る名前（と結果）を順に: 傘、次に TS の試験 1 本ごと。runRow はこれをそのまま刷る
export function rowNames(r: Row, stdout: string, status: number | null): [boolean, string][] {
  const out: [boolean, string][] = [[status === 0, r.umb]];
  if (r.each) for (const [ok, nm] of tsEach(stdout)) out.push([ok, eachName(r.each, nm)]);
  return out;
}

//   The pieces of a short plan's one-test run, cut out so a test in a table row can see them (review of the short script, 2026-11-13:
//   dropping the pattern, or never passing `only`, left every test green and only the speed silently went)
//   短い台本の「1 本だけ」の部品。表に行の在る試験から見えるように切り出した（短い台本の査読、2026-11-13: 型を落としても、only を渡さなくても、
//   どの試験も緑のままで、速さだけが黙って消えた）
/** node's arguments for one row: with `only`, the name pattern comes before the files ／ 1 行ぶんの node の引数。only が在れば、型を file より前に置く */
export function rowArgs(r: Row, only: string | null): string[] {
  return ["--test", ...(only ? ["--test-name-pattern=" + onlyPattern(only)] : []), ...r.files.map((f) => join(REPO, f))];
}
/** The `only` main hands to runRow: the plan has exactly one row and a non-empty string ／ main が runRow に渡す only: 計画の行がちょうど 1 つで、空でない文字列 */
export function planOnly(plan: { rows: number[]; only?: unknown }): string | null {
  return plan.rows.length === 1 && typeof plan.only === "string" && plan.only ? plan.only : null;
}
/** What a one-test run prints after the umbrella: only the per-test lines of the targeted name. When the pattern matched no test,
 *  node exits 0 and prints `✔ <absolute path of the file>`; that line is not printed, and one ✗ says nothing ran (so the run is not
 *  green with 0 tests). Never printed on a whole run, so the list of names and the reach counts do not change
 *  1 本だけの走りが傘の後ろに刷る行: 狙った名前の 1 本ごとの行だけ。型が 0 本に当たると node は rc 0 で `✔ <file の絶対パス>` を刷る。
 *  その行は刷らず、✗ を 1 本刷って「何も走らなかった」と言う（0 本で緑にしない）。丸ごとの走りでは刷らない（名前の一覧・到達の数は変わらない） */
export const NONE_RAN = "短い台本: 狙う試験が 1 本も走らなかった";
export function onlyLines(r: Row, only: string, each: [boolean, string][]): [boolean, string][] {
  const head = r.each ? eachName(r.each, only) : null;
  const mine = head ? each.filter(([, nm]) => nm.startsWith(head)) : [];
  return mine.length ? mine : [[false, NONE_RAN]];
}

/** The note under a row's umbrella: rc, the failed tests' lines, and why they failed (failReasons) ／ 傘の下の注: rc・落ちた試験の行・落ちた理由 */
export function umbrellaNote(rc: string, out: string, timedOutSec: number | null = null): string {
  const failed = out.split("\n").filter((l) => l.trimStart().startsWith("✖")).map((l) => l.trim()).slice(0, 5);
  const why = failReasons(out);
  //   A timeout leaves no output at all; say so, or the note reads as "failed, but nothing failed" (idle 12-18: 4 versions unjudged) /
  //   時間切れは出力を 1 行も残さない。言わないと「落ちたのに落ちた試験が無い」と読める（12-18 の点検で 4 版判定できなかった）
  const late = timedOutSec !== null ? ` ／ 時間切れ ${timedOutSec} 秒（表の timeout を超えた）` : "";
  return `rc=${rc} ／ 落ちた試験: ${JSON.stringify(failed)}` + (why.length ? ` ／ 理由: ${JSON.stringify(why)}` : "") + late;
}

//   The row's limit in seconds when spawnSync stopped the child for running past it, else null /
//   spawnSync が上限を超えた子を止めたときは表の秒、そうでなければ null
export function timedOutSec(err: Error | undefined, limit: number | undefined): number | null {
  return (err as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT" ? (limit ?? null) : null;
}

//   The umbrella's note for one row's run, a timeout included (what runRow writes) / 1 行の走りの傘の注。時間切れも含む（runRow が書く物）
export function rowNote(rc: string, out: string, err: Error | undefined, limit: number | undefined): string {
  return umbrellaNote(rc, out, timedOutSec(err, limit));
}

function runRow(r: Row, env: NodeJS.ProcessEnv, only: string | null = null): void {
  const p = spawnSync("node", rowArgs(r, only), {
    cwd: REPO, env, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024,
    ...(r.timeout ? { timeout: r.timeout * 1000 } : {}),
  });
  const out = p.stdout ?? "";
  const rc = p.status === null ? `None${p.signal ? " " + p.signal : ""}` : String(p.status);
  const [umb, ...each] = rowNames(r, out, p.status);
  check(umb[0], "機構", umb[1], rowNote(rc, out, p.error, r.timeout));
  for (const [ok, nm] of only ? onlyLines(r, only, each) : each) check(ok, "機構", nm);
}

//   The live ledger fingerprint (port of test_contract.py's `_fingerprint`): rows written by synthetic (non-UUID) sessions in
//   .jsonl files, sizes of other files; files with a UUID in the name belong to live sessions and are skipped. Taken
//   before and after the whole run (the child contract test that checked its own span is gone, P4 stage 3-6)
//   本物の台帳の指紋（もとの test_contract.py の `_fingerprint` の写し）。丸ごとの走りの頭と終わりで取る（自分の走りの間を見ていた子の契約試験は段3-6 で消えた）
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const UUID_FULL = new RegExp(`^${UUID.source}$`);
export function fingerprint(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    let ents: string[] = [];
    try { ents = readdirSync(d); } catch { return; }
    for (const fn of ents) {
      const f = join(d, fn);
      let st;
      try { st = statSync(f); } catch { continue; }
      if (st.isDirectory()) { walk(f); continue; }
      if (UUID.test(fn)) continue;
      const rel = relative(root, f);
      if (fn.endsWith(".jsonl")) {
        let bad = 0;
        try {
          for (const line of readFileSync(f, "utf-8").split("\n")) {
            let sid: string;
            try { sid = String(JSON.parse(line)?.session ?? ""); } catch { continue; }
            if (!UUID_FULL.test(sid)) bad++;
          }
        } catch { /* unreadable: counted as 0, as the Python version did */ }
        out[rel] = `synthetic ${bad}`;
      } else out[rel] = `size ${st.size}`;
    }
  };
  walk(root);
  return out;
}
function liveState(): string {
  return process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet");
}
/** 手元 CI が段に渡す、大元の本物の置き場（一時の置き場と違うときだけ）。env を読まずに本物へ直に書く漏れも見る（2026-12-15、査読 F1）/
 *  the real state folder local CI passes down, when it differs from the per-run one */
export function realStateToo(live: string): string | null {
  const r = process.env.VICARA_CI_REAL_STATE;
  return r && resolve(r) !== resolve(live) ? r : null;
}
/** 本物の置き場で比べない物 / not compared in the real folder:
 *  node の控え（別のセッションの node が書く。12-10 に赤にした物）と、同時に走る別の手元 CI が自分で書く物
 *  （重なりの台帳 ci-overlap.jsonl・段の全文のログ ci-*.log・印 ci-local*・変異の印 mutation-run-ci-*・写し戻した走行の記録 runs/）。
 *  同時の CI を許したので、これらを数えると別の CI が始まる・落ちるだけでこちらが「貫通」で赤になる（2026-12-15、査読 G1）/
 *  node's compile cache, and what another local CI running at the same time writes for itself */
export const notLedger = (k: string): boolean =>
  /^(node-compile-cache|runs)(\/|$)/.test(k) || /^ci-/.test(k) || /^mutation-run-ci-/.test(k);
/** 本物の置き場の頭と尻の指紋から、こちらの漏れと読む file を返す（比べない物と他人の物は外す）/ leaks in the real folder */
export function realLeaks(before: Record<string, string>, after: Record<string, string>, mine: (k: string) => boolean): string[] {
  const ok = (k: string): boolean => !notLedger(k) && mine(k);
  return Object.keys(after).filter((k) => before[k] !== after[k] && ok(k)).sort().map((k) => `本物/${k}`);
}

//   Who wrote a file that appeared or changed in the live state folder during the run (port of test_contract.py's `_someone_else`,
//   P4 段3-5, 2026-11-12). Other sessions share the folder, so a change alone does not say the tests leaked: name ourselves
//   positively, default to "someone else". The unit checks are in test_contract_parts.ts; the static checks that keep the marks
//   true (every record a test writes carries `by: 試験`, every session_id starts with T-) are in test_docs_and_points.ts
//   走行中に本物の置き場に現れた・変わった file を誰が書いたか（test_contract.py の `_someone_else` の写し）。肯定で自分を名指し、既定は他人
export const TEST_BY = "試験";   // the mark a test puts on the records it writes / 試験が置く記録の `by`
export const PH = "<";           // the head of a prescription's sample text / 処方の見本の文の頭
export const TEST_SID = "T-";    // the prefix of every session_id a test passes / 試験が渡す session_id の接頭辞
//   A real subagent's id: `a` + 16 hex digits, named ones `a<name>-` + 16 hex (Python's \w is Unicode, so \p{L}\p{N} here)
//   本物の子の体の id（名前つきは `a<名>-` ＋ 16 桁）
export const BODY_MARK = /^a(?:[\p{L}\p{N}_-]*-)?[0-9a-f]{16}\.done$/u;
const ROOT_REAL = (() => { try { return realpathSync(REPO); } catch { return REPO; } })();
export function someoneElse(name: string, rootDir: string, own: Set<string> = new Set(), real: Set<string> = new Set()): boolean {
  const base = basename(name);
  const readJson = (): { ok: boolean; v: unknown } => {
    try { return { ok: true, v: JSON.parse(readFileSync(join(rootDir, name), "utf-8")) }; } catch { return { ok: false, v: null }; }
  };
  const isDict = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  //   ci-reserve.txt: local CI's reservation (an epoch, not JSON), written by the CI wrapper while this run may be going (2026-11-12)
  //   ci-reserve.txt は手元 CI の予約の印（JSON でない秒の数）。走行中に CI の入口が書く（2026-11-12、段3-5 で比べが丸ごとに広がった）
  if (name === "ci-local.json" || name === "ci-reserve.txt") return true;       // a tool's mark, not a ledger / 道具の印
  //   ledger-watch's lock (2026-12-15): every live session's ledger-watch rewrites <session or trust/sha>/lock.d/pid on each tool call,
  //   and a CI run while the parent worked read it as the tests' leak (case A's run). A lock holds a pid, not a ledger row /
  //   見張りの門の鍵（2026-12-15）: 生きた会話の見張りの門は道具を呼ぶたびに lock.d/pid を書き換え、親が作業中の CI がそれを試験の漏れと読んだ
  //   （案 A の走行）。鍵は PID を持つだけで台帳の行ではない
  //   The second red (2026-12-15, stage 3's run): the gate makes the lock in a temporary folder lock.d.new.<pid> and takes a stale one
  //   through lock.d.steal (ledger-watch.mts), and those two were read as the tests' leak. Any of the three folders holding pid is the gate's /
  //   2 回目の赤（2026-12-15、段 3 の走行）: 門は鍵を一時の folder lock.d.new.<pid> で作り、古い鍵は lock.d.steal を通して取る
  //   （ledger-watch.mts）。この 2 つも試験の漏れと読んだ。3 つのどれかの下の pid なら門のもの
  if (name.startsWith("ledger-watch" + sep) && /[\\/]lock\.d(?:\.new\.\d+|\.steal)?[\\/]pid$/u.test(name)) return true;
  //   The day's usage file (2026-12-12): the running session writes a new one at 00:00 UTC, and a CI that crossed it failed for it.
  //   Someone else's only when every row names a session that is not a test's / その日の使用量の記録（2026-12-12）: 走っている会話が
  //   UTC の 0 時に新しい file を作り、そこをまたいだ CI が落ちた。全部の行が試験でないセッションを名指すときだけ他人のもの
  if (name.startsWith("usage" + sep) && /^rate-\d{4}-\d{2}-\d{2}\.jsonl$/u.test(base)) {
    let rows: unknown[];
    try { rows = readFileSync(join(rootDir, name), "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return false; }
    return rows.length > 0 && rows.every((r) => isDict(r) && typeof r.session === "string" && r.session !== ""
      && !r.session.startsWith(TEST_SID) && !r.session.startsWith(PH));
  }
  if (name.startsWith("body-context" + sep)) return BODY_MARK.test(base);       // empty files: only the name tells / 中身は空
  if (name.startsWith("review" + sep) && name.endsWith(".json")) {
    const { ok, v } = readJson();
    if (!ok || !isDict(v)) return false;                                         // unreadable or not a dict: ours (the stopping side)
    const by = String(v.by ?? "");
    const sid = String(v.session ?? "");
    //   ① the test's mark ② a prescription's sample text left in `session` or `by`, one line each (a target per arm)
    //   ①試験の印 ②処方の見本の文（`session` と `by`）。腕ごとに 1 行（的を 1 本ずつ当てる）
    if (by === TEST_BY) return false;
    if (sid.startsWith(PH)) return false;
    if (by.startsWith(PH)) return false;
    //   ④ the test prefix in `session` (every session_id a test passes starts with it; bound in test_docs_and_points.ts). Added after the
    //   p4-s3h review: ③ cannot see the trees a test already removed (the child contract test of that time removed its temp dir at exit) / ④`session` が試験の接頭辞
    //   （試験が渡す session_id は全数が T- で始まる）。段3-5 の査読で足した: ③は試験がもう消した木を見られない（当時の子の契約試験は終わりに一時の置き場ごと消していた）
    if (sid.startsWith(TEST_SID)) return false;
    //   ③ a record that points at a tree this run's tests made (and not the real one) / ③この走行の試験の木（本物でない）を指す
    const refs = new Set([base.replace(/\.[^.]*$/, "")]);
    for (const k of ["sha", "key"]) if (typeof v[k] === "string" && v[k]) refs.add(v[k] as string);
    return ![...refs].some((r) => own.has(r) && !real.has(r));
  }
  if (base.startsWith("mutation-groups-") && base.endsWith(".txt")) {
    //   A runner's group file, by the PID at the end of its name: alive and not this process → someone else
    //   走らせ役の組の file は名前の末尾の PID で見る。生きていてこの過程でなければ他人
    const tail = base.replace(/\.[^.]*$/, "").split("-").pop() ?? "";
    if (!/^\d+$/.test(tail) || Number(tail) === process.pid) return false;
    try { process.kill(Number(tail), 0); } catch (e) { return (e as NodeJS.ErrnoException).code !== "ESRCH"; }   // dead: ours; EPERM: another user's
    return true;
  }
  if (!(base.startsWith("mutation-run") && base.endsWith(".txt"))) {
    //   Anything else is judged by its writer: a record whose session starts with the test prefix is ours / それ以外は書き手で裁く
    const { ok, v } = readJson();
    if (!ok || !isDict(v)) return false;
    return !String(v.session ?? "").startsWith(TEST_SID);
  }
  let body: string;
  try { body = readFileSync(join(rootDir, name), "utf-8"); } catch { return false; }
  return !body.includes(ROOT_REAL);                                              // a mutation mark naming this clone is ours
}

//   Fingerprints of trees this run's tests made (40-hex shas): the git trees left under the run's private temp dir. Trees a test
//   already removed are not seen (the Python version saw the shas the child held in its globals; the TS rows were outside it)
//   この走行の試験が作った木の指紋（試験だけの一時の置き場に残る git の木の sha）。消された木は見えない
export function ownFingerprints(root: string, depth = 4): Set<string> {
  const out = new Set<string>();
  const walk = (d: string, n: number): void => {
    let ents: string[] = [];
    try { ents = readdirSync(d); } catch { return; }
    if (ents.includes(".git")) {
      const r = spawnSync("git", ["-C", d, "rev-list", "--all"], { encoding: "utf-8" });
      for (const s of (r.stdout ?? "").split("\n")) if (/^[0-9a-f]{40}$/.test(s)) out.add(s);
    }
    if (n <= 0) return;
    for (const e of ents) {
      if (e === ".git" || e === "node_modules") continue;
      try { if (statSync(join(d, e)).isDirectory()) walk(join(d, e), n - 1); } catch { /* gone */ }
    }
  };
  walk(root, depth);
  return out;
}

//   The real tree's content key (the gate's contentKey, run in a throwaway state folder) and HEAD; computed at the head and the tail
//   本物の木の中身の鍵（門の contentKey を捨てる置き場で）と HEAD。走行の頭と尻で計算する
export function realKey(): [string, string] {
  const st = mkdtempSync(join(tmpdir(), "ratchet-rk-"));
  try {
    const r = spawnSync("node", ["-e", "const [,p,r]=process.argv.slice(1);import(require('node:url').pathToFileURL(p).href)"
      + ".then((m)=>console.log(JSON.stringify(m.contentKey(r))))", "-", join(REPO, "plugins", "vicara", "vendor", "maynae", "hooks", "push-guard.mts"), REPO],
    { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"],
      env: envFor({ XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), MAYNAE_GATE_DIR: join(st, "gate") }) });
    if (r.status !== 0) return ["", `rc=${r.status}: ${(r.stderr ?? "").slice(-160)}`];
    return [String(JSON.parse(r.stdout) ?? ""), ""];
  } catch (e) {
    return ["", String(e).slice(0, 160)];
  } finally {
    rmSync(st, { recursive: true, force: true });
  }
}
const realSha = (): string => {
  const r = spawnSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf-8" });
  return r.status === 0 ? r.stdout.trim() : "";
};

export interface Target { test?: string; expect_red: string; corpus?: string }
//   The two expect_red findings, as before: "exactly one" over the names so far, then that check is printed (emitAmbig pushes its
//   name), and **the names are taken again** before "exists" — otherwise the target that points at the "exactly one" check itself
//   looks like a ghost (the old file rebuilt `_names` there for the same reason). Targets of another file use `other`
//   expect_red の 2 本（もとと同じ）: 「ちょうど 1 件」をそこまでの名前で見て刷り（emitAmbig が名前を積む）、**名前を取り直してから**
//   「実在する」を見る。取り直さないと「ちょうど 1 件」の検査を狙う的が「無い」に見える（旧も同じ理由で `_names` を作り直していた）
export function expectRedFindings(muts: Target[], names: string[], other: (test: string) => Set<string>, live: (m: Target) => boolean,
  emitAmbig: (ambig: (readonly [string, number])[]) => void): { ghost: string[]; outside: Target[] } {
  const hitsOf = (own: Set<string>): string[][] =>
    muts.map((m) => [...(!m.test || m.test === "test_contract.py" ? own : other(m.test))].filter((n) => n.includes(m.expect_red)));
  const h1 = hitsOf(new Set(names));
  emitAmbig(muts.map((m, i) => [m.expect_red, h1[i].length] as const).filter(([, n]) => n > 1).sort());
  const h2 = hitsOf(new Set(names));
  return { ghost: muts.filter((m, i) => !h2[i].length && live(m)).map((m) => m.expect_red), outside: muts.filter((m) => !live(m)) };
}

/** The names printed twice or more / 2 回以上刷られた名 */
export function dupNames(names: string[]): string[] {
  const cnt = new Map<string, number>();
  for (const n of names) cnt.set(n, (cnt.get(n) ?? 0) + 1);
  return [...cnt].filter(([, c]) => c > 1).map(([n]) => n).sort();
}

function wholeRunChecks(): void {
  //   ---- Names are unique over the whole run (mutation picks checks by name) ／ 検査の名前が、走った全件で一意である ----
  const dup = dupNames(names);
  check(!dup.length, "機構", "**検査の名前が、走った全件で一意である**（変異は名前で検査を指すので、重複すると「どちらが赤いのか」が決まらない）",
    `2 回以上出た名前: ${JSON.stringify(dup)}`);

  //   ---- Promise cards: each active card's check hits exactly one name that ran ／ 約束の一覧 ----
  //   Counted over the names that ran (P4 stage 3-6: the fallback to names written in test_contract.py went with the file)
  //   走った名前で数える（段3-6: test_contract.py に字面で書かれた名前で数える逃げ道は、その file と一緒に消した）
  const pm = JSON.parse(readFileSync(PROMISES, "utf-8")) as Record<string, { state?: string; check?: string }>;
  const active = Object.entries(pm).filter(([k, v]) => !k.startsWith("_") && v.state === "active");
  //   A whole-run check is counted by its head: it is printed after this count, so a promise on it would match nothing (2026-12-25)
  //   全体の検査は頭の名で数える。刷るのがこの照らしの後なので、それを指す約束がどれにも当たらない（2026-12-25）
  const rt = [...names.filter((n) => !isWhole(n)).map((n) => n.replaceAll("**", "")), ...WHOLE_HEADS];
  const count = (c: string): number => rt.filter((n) => n.includes(c)).length;
  const missing = active.map(([k, v]) => [k, v.check ? count(v.check) : 0] as const).filter(([, n]) => n !== 1).sort();
  check(!missing.length, "機構", "**約束の一覧: 約束が挙げる検査は、実際に走った検査の名前のちょうど 1 本に当たる**（一覧だけ残って試験が消えるのを止める）",
    `ちょうど 1 本に当たらない約束（当たった数）=${JSON.stringify(missing)}`);

  //   ---- `expect_red` hits exactly one existing check ／ expect_red が、ちょうど 1 件の・実在する検査を指している ----
  //   Targets whose `test` names another file are matched against the check names written in that file (as before)
  const muts = JSON.parse(readFileSync(join(TESTS, "mutations.json"), "utf-8")) as Target[];
  const rj = (() => { try { return JSON.parse(readFileSync(join(REPO, "ratchet.json"), "utf-8")); } catch { return {}; } })();
  const corpus = rj.corpus || {};
  const live = (m: Target): boolean => !m.corpus || m.corpus in corpus;
  //   No target names another file since P4 bundle 7 (2026-11-16: test_handoff_letters.py became a TS test that runs here). A target
  //   that still does matches nothing and shows as a ghost below, instead of starting python3 to read that file's names
  //   P4 束 7（2026-11-16）から、別の file を名指す的は無い（test_handoff_letters.py はここで走る TS の試験になった）。残っていれば
  //   何にも当たらず、下の「実在する」で名指される（python3 を起こしてその file の名前を読むことはしない）
  const { ghost, outside } = expectRedFindings(muts, names, () => new Set<string>(), live, (ambig) => check(!ambig.length, "機構", `**\`expect_red\` が、ちょうど 1 件の検査を指している**（${muts.length}件）`,
    `2 件以上に当たる: ${JSON.stringify(ambig)}。**部分一致なので、狙いが緑でも別の 1 件が赤なら「殺された」と数える**`));
  check(!ghost.length, "機構", "**`expect_red` が、実在する検査を指している**",
    `その名前の検査が無い: ${JSON.stringify(ghost)}。**指す先が無い変異は、何も確かめていない**`,
    `当てる ${muts.length - outside.length} / 全 ${muts.length}` + (outside.length ? `（担当外 ${outside.length}）` : ""));
}

async function main(argv: string[]): Promise<number> {
  const at = (k: string): string | undefined => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  //   A flag given without its value must not fall through to the whole run (段3-4: `--plan` alone started the whole bundle) /
  //   値の無い口は丸ごとに落とさず止める（段3-4 で `--plan` だけを渡すと丸ごとが走り始めた）
  for (const k of ["--plan", "--out", "--from", "--base"]) {
    const v = argv.includes(k) ? at(k) : "";
    if (v === undefined || v.startsWith("--")) { console.error(`${k} needs a value`); return 2; }
  }
  const planName = at("--plan");
  if (planName !== undefined) {
    const outP = at("--out");
    if (!outP) { console.error("--plan needs --out"); return 2; }
    const baseP = at("--base");
    const plan = planFor(planName, argv.includes("--whole-file"))
      ?? (baseP && existsSync(resolve(REPO, baseP)) ? wholePlan(planName, readFileSync(resolve(REPO, baseP), "utf-8")) : null);
    if (plan) { writeFileSync(resolve(REPO, outP), JSON.stringify(plan) + "\n"); return 0; }
    //   Not a TS row: no plan (the runner then runs everything). Since stage 3-6 every check is in a TS row or is a whole-run check here
    //   TS の行でなければ計画を書かない（走らせ役が丸ごとに戻る）。段3-6 から、検査は TS の行か、ここの丸ごとの検査のどちらか
    console.error(`no TS row for: ${planName}`);
    return 1;
  }
  const fromP = at("--from");
  const plan: { rows: number[]; whole: boolean; only?: string; whole_checks?: boolean; names?: string[] } = fromP
    ? { ...JSON.parse(readFileSync(resolve(REPO, fromP), "utf-8")), whole: false }
    : { rows: TABLE.map((_, i) => i), whole: true };

  //   A private temp dir for the TS rows, as the child process gave them before (TMPDIR), and an empty handoff dir
  //   TS の行にも、もとの子の process と同じく試験だけの一時の置き場（TMPDIR）と空の便の置き場を渡す
  const priv = mkdtempSync(join(tmpdir(), "ratchet-contract-"));
  try {
    //   The whole run's span over the live state folder (P4 段3-5, 2026-11-12; moved from test_contract.py, whose span held only
    //   itself, so the TS rows were outside it): the folder's fingerprint, the real tree's content key and HEAD, at the head
    //   丸ごとの走りの間の本物の置き場（契約試験から移した。もとは子の走りの間だけで、TS の行は外にあった）: 指紋と本物の木の鍵と HEAD を頭で取る
    const live = liveState();
    const realToo = realStateToo(live);
    const whole0 = plan.whole ? fingerprint(live) : {};
    const real0 = plan.whole && realToo ? fingerprint(realToo) : {};
    const [key0, keyErr0] = plan.whole ? realKey() : ["", ""];
    const sha0 = plan.whole ? realSha() : "";
    //   A probe tree under the private dir: if ownFingerprints cannot see it, "ours" is empty and every leak reads as someone else
    //   一時の置き場に試しの木を 1 つ作る。自分の指紋が拾えないと、漏れが全部「他人」に見える
    const probe = join(priv, "fp-probe");
    let probeSha = "";
    if (plan.whole) {
      const g = (...a: string[]) => spawnSync("git", ["-C", probe, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { encoding: "utf-8" });
      spawnSync("git", ["init", "-q", probe]);
      g("commit", "-q", "--allow-empty", "-m", "x");
      probeSha = g("rev-parse", "HEAD").stdout.trim();
    }
    const env = envFor({ TMPDIR: priv, MAYNAE_HANDOFF_DIR: join(priv, "no-handoff") });
    //   The temp dir is this run's own (2026-10-03: the shared $TMPDIR had 12,317 dirs / 349MB from tests that did not clean up). Moved from
    //   test_contract.py, which checked its own process (P4 stage 3-6); here it checks the env every TS row gets. Before the rows and
    //   before the expect_red checks, so a target on it is not read as a ghost
    //   一時の置き場は、この走行だけのもの（2026-10-03: 片づけない試験で共有の $TMPDIR に 12,317 個・349MB 溜まっていた）。契約試験は自分の process を
    //   見ていた（段3-6 で移した）。ここは TS の行に渡す env を見る。行と expect_red の照合より前に置く（後ろだと、それを狙う的が「無い」に見える）
    if (plan.whole) {
      check(basename(priv).startsWith("ratchet-contract-") && env.TMPDIR === priv && existsSync(priv), "機構",
        "**一時の置き場は、この試験だけのもの**（子の過程にも TMPDIR で渡し、終わったらまとめて消す）", `priv=${priv} TMPDIR=${env.TMPDIR}`);
    }
    const before = plan.whole ? fingerprint(live) : {};
    for (const i of plan.rows) runRow(TABLE[i], env, planOnly(plan));
    if (plan.whole) {
      const after = fingerprint(live);
      const moved = Object.keys({ ...before, ...after })
        .filter((k) => before[k] !== after[k] && (after[k] ?? "").startsWith("synthetic") && after[k] !== "synthetic 0").sort();
      check(!moved.length, "機構", "**束ね役が走らせた TS の試験が、本物の台帳に合成のセッションの行を書かない**（丸ごとの走りの頭と終わりで比べる）",
        `行が増えた file: ${JSON.stringify(moved.map((k) => `${k}: ${before[k] ?? "無し"} → ${after[k]}`))}`);
      const own = ownFingerprints(priv);
      const [key1, keyErr1] = realKey();
      const real = new Set([key0, key1, sha0, realSha()].filter(Boolean));
      check(probeSha.length === 40 && own.has(probeSha), "機構",
        "**この走行の試験の木の指紋が、自分で拾えている**（`ownFingerprints` が空だと隔離の貫通が見えない）",
        `試しの木の sha=${JSON.stringify(probeSha.slice(0, 12))} ／ 拾えた数: ${own.size}`);
      check(Boolean(key0) && Boolean(key1) && real.has(key0) && real.has(key1), "機構",
        "**本物の木の中身の鍵（走行の頭と尻）が指紋に入っている**（試験は本物の木を cwd に器を走らせる。そこで漏れた記録は本物の鍵で名づく）",
        `頭=${key0.slice(0, 12)} 尻=${key1.slice(0, 12)}` + (key0 === key1 ? "" : "（**走行中に木が動いた**）")
        + (keyErr0 || keyErr1 ? ` 計算の失敗: ${[keyErr0, keyErr1].filter(Boolean).join(" ／ ")}` : ""));
      const whole1 = fingerprint(live);
      const mine = (k: string): boolean => !someoneElse(k, live, own, real);
      const added = Object.keys(whole1).filter((k) => !(k in whole0) && mine(k)).sort();
      const grew = Object.keys(whole1).filter((k) => k in whole0 && whole0[k] !== whole1[k] && mine(k)).sort();
      if (realToo) {
        grew.push(...realLeaks(real0, fingerprint(realToo), (k) => !someoneElse(k, realToo, own, real)));
      }
      check(!added.length && !grew.length, "機構", "**試験が本物の台帳に触っていない**",
        `足された: ${JSON.stringify(added.slice(0, 5))} / 変わった: ${JSON.stringify(grew.slice(0, 5))}。置き場=${live}${realToo ? `・本物=${realToo}` : ""}。**隔離が貫通している**`);
      wholeRunChecks();
    } else if (plan.whole_checks) {
      //   The baseline's names stand in for the rows that were not run (not printed: they are not checks of this run)
      //   走らせなかった行の代わりに土台の名前を積む（刷らない: この回の検査ではない）
      names.push(...(plan.names ?? []));
      wholeRunChecks();
    }
    const total = Object.values(bySrc).reduce((a, b) => a + b, 0);
    const parts = Object.entries(bySrc).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k} ${v}`).join(" / ");
    console.log(`\n  ${total} 件 (${parts}) / 失敗 ${ng}`);
    if (ng) console.log("  **機構の項が落ちたら、指示で頼む形に戻っている**");
    return ng ? 1 : 0;
  } finally {
    rmSync(priv, { recursive: true, force: true });
  }
}

//   Compare real paths, as lib/gate.mts isEntry does (a symlinked path would otherwise run nothing and exit 0; 段3-3 の査読の教え) /
//   実の道で比べる（link を通る道で何もせず rc 0 で終わらないように。lib/gate.mts の isEntry と同じ）
const isEntry = (() => { try { return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isEntry) process.exitCode = await main(process.argv.slice(2));
