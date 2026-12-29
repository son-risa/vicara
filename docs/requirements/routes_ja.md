# vicara の入口

[English](routes.md)

vicara の働きを動かす入口の一覧。命令（`cli`）・台本（`sh`）・workflow の job（`job`）・門（`hook`）・作法（`skill`）・体（`agent`）を並べる。入口ごとに何をするかは [data/rows.json](data/rows.json) に在る。ほかのコードが読むだけの file は、同じ file の `outside` に理由を付けて置く。一覧の元は [inventory.sh](inventory.sh) が命令で出す。試験を走らせるだけの道具（`tests/`）は載せない。maynae から取り込んだ門は、maynae の表に在る。

## 検査が見ない範囲

- **どの約束がどの行を守るか。** 要件詳細は部品ごとに 1 件なので、約束は部品には付くが、行までは言えない。約束がいちばん多い `behavior`（310 件）と `publish-guard`（62 件）だけは、[data/details.json](data/details.json) の `split` で組に分けた。約束の組は、その約束の `check` の頭で決まる。同じ試験の file に足した約束は、頭を足さなければ、その file 全部を受ける組に入る。1 つの組が複数の入口を持つことが在り、入口が 1 つの組でも、約束の足りない所が在るかは分からない。ほかの部品は分けていない。部品の中の抜けは、穴に数えない。
- **入口を通してだけ結んだ行。** 設定・外部システム・データ・手順の行は、それを使う入口に要件が在れば、結ばれていると数える。その設定や file そのものを言う約束が在る、という意味ではない。この種の行を直接指す要件詳細は、まだ 1 件も無い。
- **設定の試験が見る形。** 名を直に読む形（`process.env.名`・`env.名`・`env["名"]`・`env("名")`）だけを見る。ほかの形で読む名と、設定の file は、コードを読んで集めた物で、落ちても赤にならない。
- **画面の覧は無い。** vicara に画面が無いからである。外部の物×処理は `data/external.json` に、外部システムと一緒に置いた。
- **非機能要件**は、コードと workflow にもう在る値だけを書いた。外の基準との照らし合わせは、まだしていない。
- **目印が正しい行に在るか。** PR のたびに CI が、穴が `data/links.json` の `holesMax` を超えたとき・在処が無いとき・行番号が目印の今の行と違うときに赤にする。行番号で赤になったら、req-tools の `places.ts` を `--check` なしで 1 回走らせる。目印の字が file に 1 回だけ在っても、その行が、表の言うことをしているとは限らない。それは読まないと分からない。手順の表と、非機能要件の `verify` の在処は、この検査の外に在る。
- **やめる予定の道具 6 個。** 約束は無く、理由だけが [data/no_detail.json](data/no_detail.json) に在る。消すまでの間、これらの道具の動きを見る試験は無い。`check_js_syntax.mts` だけは、CI の 1 段としてまだ走っている。

| 入口 |
|---|
| `cli packages/core/bin/analogy-gate.ts` |
| `cli packages/core/bin/anchor-gate.ts` |
| `cli packages/core/bin/bindings.ts` |
| `cli packages/core/bin/compare-runs.ts` |
| `cli packages/core/bin/content-key.ts` |
| `cli packages/core/bin/deps-map.ts` |
| `cli packages/core/bin/draft-report.ts` |
| `cli packages/core/bin/gate-presearch.ts` |
| `cli packages/core/bin/judge-records.ts` |
| `cli packages/core/bin/ledger-fit.ts` |
| `cli packages/core/bin/mutation-due.ts` |
| `cli packages/core/bin/mutation-results.ts` |
| `cli packages/core/bin/plain-cards.ts` |
| `cli packages/core/bin/plain-check.ts` |
| `cli packages/core/bin/plain-replay.ts` |
| `cli packages/core/bin/promise-gate.ts` |
| `cli packages/core/bin/ratchet-grid.ts` |
| `cli packages/core/bin/ratchet-target.ts` |
| `cli packages/core/bin/report-promises.ts` |
| `cli packages/core/bin/requirements.ts` |
| `cli packages/core/bin/review-record.ts` |
| `cli packages/core/bin/review-rounds.ts` |
| `cli packages/core/bin/run-mutation.ts` |
| `cli packages/core/bin/system-drift.ts` |
| `cli packages/core/bin/usage-line.ts` |
| `cli plugins/vicara/evals/ledger_names.mts` |
| `cli plugins/vicara/evals/ledger_read.mts` |
| `cli plugins/vicara/evals/outcome_of.mts` |
| `cli plugins/vicara/scripts/adapters/claude_code_sessions.mts` |
| `cli plugins/vicara/scripts/adapters/claude_code.mts` |
| `cli plugins/vicara/scripts/analyze_weekly.mts` |
| `cli plugins/vicara/scripts/behavior_mutation.mts` |
| `cli plugins/vicara/scripts/boxes.mts` |
| `cli plugins/vicara/scripts/cc_logs.mts` |
| `cli plugins/vicara/scripts/check_consolidation.mts` |
| `cli plugins/vicara/scripts/check_js_syntax.mts` |
| `cli plugins/vicara/scripts/check_platforms.mts` |
| `cli plugins/vicara/scripts/check_prs.mts` |
| `cli plugins/vicara/scripts/check_skill.mts` |
| `cli plugins/vicara/scripts/check_wiring.mts` |
| `cli plugins/vicara/scripts/ci_local.mts` |
| `cli plugins/vicara/scripts/evidence_map.mts` |
| `cli plugins/vicara/scripts/failure_weekly.mts` |
| `cli plugins/vicara/scripts/fix_anchors.mts` |
| `cli plugins/vicara/scripts/gate_rate.mts` |
| `cli plugins/vicara/scripts/gate_replay_pre.mts` |
| `cli plugins/vicara/scripts/gate_replay.mts` |
| `cli plugins/vicara/scripts/handoff_loader.mts` |
| `cli plugins/vicara/scripts/handoff.mts` |
| `cli plugins/vicara/scripts/import_usage.mts` |
| `cli plugins/vicara/scripts/log_usage.mts` |
| `cli plugins/vicara/scripts/model_review.mts` |
| `cli plugins/vicara/scripts/mutation_auto.mts` |
| `cli plugins/vicara/scripts/mutation_idle.mts` |
| `cli plugins/vicara/scripts/new_skill.mts` |
| `cli plugins/vicara/scripts/precheck.mts` |
| `cli plugins/vicara/scripts/preflight.mts` |
| `cli plugins/vicara/scripts/scorecard.mts` |
| `cli plugins/vicara/scripts/split_log.mts` |
| `cli plugins/vicara/scripts/topology_data.mts` |
| `cli plugins/vicara/scripts/typed_count.mts` |
| `cli plugins/vicara/scripts/update_claude_md.mts` |
| `cli plugins/vicara/scripts/usage_plan.mts` |
| `cli plugins/vicara/scripts/usage_report.mts` |
| `cli plugins/vicara/scripts/weekly_parts.mts` |
| `cli vicara/oss/check_oss.mts` |
| `cli vicara/oss/export.mts` |
| `cli vicara/oss/maynae_pin.mts` |
| `cli vicara/oss/pre-push.mts` |
| `cli vicara/oss/publish-watch.mts` |
| `cli vicara/send/accept.mts` |
| `cli vicara/send/build_fields.mts` |
| `cli vicara/send/collect.mts` |
| `cli vicara/send/model_log.mts` |
| `sh vicara/oss/install-pre-push.sh` |
| `job check-skills.yml#test` |
| `job check-skills.yml#check` |
| `job mutation-auto.yml#shard` |
| `job mutation-auto.yml#merge` |
| `job mutation.yml#decide` |
| `job mutation.yml#stale` |
| `job mutation.yml#shard` |
| `job mutation.yml#merge` |
| `job mutation.yml#propose` |
| `hook plugins/vicara/hooks/analogy-guard.mts` |
| `hook plugins/vicara/hooks/anchor-guard.mts` |
| `hook plugins/vicara/hooks/defer-guard.mts` |
| `hook plugins/vicara/hooks/dispatch.mts` |
| `hook plugins/vicara/hooks/fixit-guard.mts` |
| `hook plugins/vicara/hooks/idle-note.mts` |
| `hook plugins/vicara/hooks/ledger-watch.mts` |
| `hook plugins/vicara/hooks/lib/progress-judge-child.mts` |
| `hook plugins/vicara/hooks/policy-guard.mts` |
| `hook plugins/vicara/hooks/progress-judge.mts` |
| `hook plugins/vicara/hooks/promise-guard.mts` |
| `hook plugins/vicara/hooks/promo-guard.mts` |
| `hook plugins/vicara/hooks/publish-guard.mts` |
| `hook plugins/vicara/hooks/run-guard.mts` |
| `hook plugins/vicara/hooks/shell-env.mts` |
| `hook plugins/vicara/hooks/usage-note.mts` |
| `agent blind-reader` |
| `agent clusterer` |
| `agent drafter` |
| `agent gatekeeper` |
| `agent peer` |
| `agent replicator` |
| `skill estimation-manners` |
| `skill git-manners` |
| `skill policy-manners` |
| `skill review-checklist` |
| `job pages.yml#deploy` |
