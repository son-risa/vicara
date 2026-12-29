# Ways in to vicara

[日本語](routes_ja.md)

Every way in that makes vicara do something: a command (`cli`), a script (`sh`), a workflow job (`job`), a gate (`hook`), a skill (`skill`) and a body (`agent`). What each one does is in [data/rows.json](data/rows.json). Files that only other code reads are in its `outside` list, each with the reason. [inventory.sh](inventory.sh) prints the source of this list. Tools that only run the tests (`tests/`) are left out. The gates taken in from maynae are listed in maynae's own tables.

## What the checks do not see

- **Which promise keeps which row.** There is one requirement detail per part, so a promise is tied to a part, not to a row. Only the two parts with the most promises, `behavior` (310) and `publish-guard` (62), are divided into groups, in `split` of [data/details.json](data/details.json): the start of a promise's `check` decides its group. A promise added to the same test file falls in the group that takes the whole file, unless a longer start is added for it. A group can still hold several ways in, and a group with one way in can still lack a promise it needs. The other parts are not divided. A gap inside a part is not counted as a hole.
- **A row reached only through a way in.** A setting, an external system, a data file or a step counts as covered when a way in that uses it has a requirement. That does not mean a promise speaks of that setting or file itself. No detail points at such a row directly yet.
- **What the settings test looks for.** It reads the names in the direct forms `process.env.NAME`, `env.NAME`, `env["NAME"]` and `env("NAME")`. A name read in another way, and the settings files, were gathered by reading the code, and nothing turns red when one is missing.
- **There is no list of screens**, because vicara has none. What is done with each external system is kept beside the systems, in `data/external.json`.
- **Non-functional requirements** hold only values that are already in the code or the workflows. They have not been compared with an outside standard.
- **Whether a mark is on the right line.** On every pull request, CI turns red when there are more holes than `holesMax` in `data/links.json`, when a place does not exist, or when a line number is not the one its mark is on. If line numbers are what turned it red, run req-tools' `places.ts` once without `--check`. A mark that is in its file exactly once can still be on a line that does not do what the row says; only reading finds that. The steps table and the `verify` places of the non-functional requirements are not part of this check.
- **The six tools planned for removal.** They have no promise, only a reason in [data/no_detail.json](data/no_detail.json). Until they are removed, no test looks at what they do. Only `check_js_syntax.mts` still runs, as one step of CI.

| Way in |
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
