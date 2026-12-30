# vicara's requirements

[日本語](overview_ja.md)

What vicara must do, part by part. The requirement of each part is written by a person in [parts.json](parts.json); the promises, tests, targets and files come from [the ledger](../../.vicara/ledger/). Do not edit this page: run `node packages/core/bin/requirements.ts overview --write`.

A **promise** is one behaviour that must not break. A **test** turns red when it breaks. A **target** breaks the code on purpose, to see that the test really turns red.

59 parts, 938 active promises. 0 targets are not tied to a promise yet.

To change a part: its requirement, its promise, a test that turns red, the code, then this page. CI stops a pull request that changes a part's code and none of its promises; if the behaviour stays the same, say why in a commit message: `No-Change: <file>: <reason>`. It also stops one that rewords a promise and changes no file its targets are in; if only the words change, write `No-Change: PRM-n code: <reason>`.

The requirements of the skills and of the bodies (reviewers) are in [plugins/vicara/docs/requirements.md](../../plugins/vicara/docs/requirements.md). The items D-nn are in [the design document](../design/00_index.md).

## Measure whether a check really catches a break

### Judging a run (judge)

Tell a check that turned red from one that stayed green, never landed, or did not finish. An empty, killed or timed-out run is never read as a success.

- Design: D-09, D-11
- Files the targets break: `packages/core/src/judge.ts`, `packages/core/src/runner.ts`, `packages/core/src/target.ts`
- 9 promises, 3 tests, 13 targets
- Promises: PRM-1, PRM-2, PRM-5, PRM-6, PRM-7, PRM-8, PRM-10, PRM-51, PRM-54

### The baseline before breaking (schedule)

Before breaking anything, confirm that the unbroken baseline is green and ran to the end. A target whose baseline cannot be trusted is not applied.

- Design: D-30
- Files the targets break: `packages/core/bin/run-mutation.ts`, `packages/core/src/runner.ts`
- 2 promises, 2 tests, 2 targets
- Promises: PRM-9, PRM-11

### Running the tests (runner)

Run only the tests a target needs, and fall back to the whole suite when the short run cannot decide. A run stopped midway leaves no process, copy or mark behind, and anchors with known answers are confirmed first.

- Design: D-05, D-17, D-22, D-30, D-31
- Files the targets break: `.github/workflows/mutation-auto.yml`, `.github/workflows/mutation.yml`, `.vicara/ledger/promises.json`, `packages/core/bin/mutation-due.ts`, `packages/core/bin/mutation-results.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/amate-runners.ts`, `packages/core/src/anchor-gate.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/judge.ts`, `packages/core/src/ledger.ts`, `packages/core/src/line-adapter.ts`, `packages/core/src/load.ts`, `packages/core/src/mutation-due.ts`, `packages/core/src/mutation-results.ts`, `packages/core/src/promise-gate.ts`, `packages/core/src/report.ts`, `packages/core/src/requires.ts`, `packages/core/src/runner-record.ts`, `packages/core/src/runner.ts`, `packages/core/src/select.ts`, `packages/core/src/target.ts`, `plugins/vicara/hooks/anchor-guard.mts`, `plugins/vicara/scripts/mutation_auto.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 55 promises, 95 tests, 228 targets
- Promises: PRM-24, PRM-25, PRM-26, PRM-35, PRM-43, PRM-44, PRM-45, PRM-47, PRM-117, PRM-130, PRM-147, PRM-217, PRM-218, PRM-219, PRM-220, PRM-221, PRM-222, PRM-223, PRM-224, PRM-225, PRM-226, PRM-391, PRM-399, PRM-418, PRM-420, PRM-462, PRM-863, PRM-864, PRM-865, PRM-866, PRM-889, PRM-940, PRM-941, PRM-943, PRM-977, PRM-978, PRM-983, PRM-984, PRM-985, PRM-1091, PRM-1092, PRM-1093, PRM-1094, PRM-1095, PRM-1096, PRM-1101, PRM-1102, PRM-1103, PRM-1105, PRM-1107, PRM-1108, PRM-1109, PRM-1110, PRM-1113, PRM-1136

### The working copy (workspace)

Break only a copy; the original does not change by one byte. The copy cannot push to the real repository.

- Design: D-30
- Files the targets break: `packages/core/bin/run-mutation.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/runner.ts`
- 8 promises, 8 tests, 9 targets
- Promises: PRM-28, PRM-29, PRM-30, PRM-31, PRM-38, PRM-480, PRM-942, PRM-986

### Choosing the targets for a change (select)

For a pull request, apply the targets its changes can affect. When shared ground changes, apply a sample and carry the rest over, so nothing is dropped silently.

- Design: D-30
- Files the targets break: `packages/core/data/full-when.json`, `packages/core/src/deps-map.ts`
- 10 promises, 13 tests, 20 targets
- Promises: PRM-15, PRM-16, PRM-17, PRM-41, PRM-42, PRM-49, PRM-50, PRM-215, PRM-366, PRM-1061

### The running mark (lock)

While targets are being applied, a mark says so, and it is removed at the end.

- Design: D-30
- Files the targets break: `packages/core/bin/run-mutation.ts`
- 2 promises, 2 tests, 2 targets
- Promises: PRM-36, PRM-37

### The run record and the promise report (report)

Keep the result of every target so the judgment can be redone from the record alone. For each promise, name whether it reacts, does not react, is untried or has no target, and where checks overlap.

- Design: D-09, D-12, D-13, D-14, D-15, D-16, D-28, D-30
- Files the targets break: `packages/core/bin/mutation-results.ts`, `packages/core/bin/report-promises.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/mutation-results.ts`, `packages/core/src/promises.ts`, `packages/core/src/record.ts`, `packages/core/src/report.ts`, `packages/core/src/runner.ts`, `packages/core/src/shadow.ts`
- 19 promises, 18 tests, 65 targets
- Promises: PRM-14, PRM-40, PRM-46, PRM-48, PRM-53, PRM-55, PRM-119, PRM-120, PRM-122, PRM-129, PRM-227, PRM-400, PRM-981, PRM-987, PRM-1040, PRM-1041, PRM-1042, PRM-1043, PRM-1044

### Targets and other repositories (target)

Any repository can be measured by declaring its targets, tests and runners in its own ledger. A declaration that contradicts itself is named before anything is broken, and one target makes one small change.

- Design: D-03, D-04, D-05, D-06, D-09, D-10, D-17, D-28, D-29, D-30
- Files the targets break: `.vicara/ledger/promises.json`, `.vicara/ledger/requirements.json`, `docs/design/00_index.md`, `packages/core/bin/compare-runs.ts`, `packages/core/bin/ratchet-target.ts`, `packages/core/bin/run-mutation.ts`, `packages/core/src/anchors.ts`, `packages/core/src/base-cache.ts`, `packages/core/src/contract-adapter.ts`, `packages/core/src/promises.ts`, `packages/core/src/report.ts`, `packages/core/src/runner-record.ts`, `packages/core/src/runner.ts`, `packages/core/src/select.ts`, `packages/core/src/target.ts`
- 15 promises, 20 tests, 80 targets
- Promises: PRM-56, PRM-57, PRM-58, PRM-59, PRM-60, PRM-61, PRM-62, PRM-63, PRM-65, PRM-115, PRM-121, PRM-210, PRM-254, PRM-258, PRM-982

### Checks while the computer is idle (idle)

Break tests run by themselves only while nobody uses the computer, oldest first, stop cleanly, and tell a person only when there is something to read.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/mutation_idle.mts`
- 18 promises, 28 tests, 38 targets
- Promises: PRM-851, PRM-852, PRM-853, PRM-854, PRM-855, PRM-856, PRM-857, PRM-858, PRM-859, PRM-860, PRM-861, PRM-862, PRM-886, PRM-912, PRM-913, PRM-1010, PRM-1104, PRM-1114

## Keep promises, targets and their ties

### Keys (key)

The same content always gets the same key, and other content gets another, so a record made for one content cannot be taken for another's.

- Design: D-22, D-30
- Files the targets break: `packages/core/src/content-key.ts`, `packages/core/src/ledger.ts`, `plugins/vicara/scripts/ci_local.mts`
- 5 promises, 7 tests, 14 targets
- Promises: PRM-33, PRM-39, PRM-52, PRM-839, PRM-968

### Reading a ledger (ledger)

Targets from another repository's ledger get a key by the same rule, so their results can be tied to the report.

- Design: D-22, D-24
- Files the targets break: `.vicara/ledger/promises.json`, `packages/core/bin/bindings.ts`, `packages/core/src/runner.ts`
- 11 promises, 17 tests, 15 targets
- Promises: PRM-128, PRM-792, PRM-793, PRM-794, PRM-795, PRM-796, PRM-938, PRM-939, PRM-958, PRM-1016, PRM-1131

### Guarding the promises (promise-guard)

A promise can be added freely, but not weakened, retired or removed without the owner's own word. What the branch has just added, not in main yet, can be edited without it. A dated permission works until its last day and only when the owner typed it.

- Design: D-05, D-06, D-22
- Files the targets break: `packages/core/bin/promise-gate.ts`, `packages/core/src/promise-gate.ts`, `packages/core/src/standing-scan.ts`, `plugins/vicara/hooks/analogy-guard.mts`, `plugins/vicara/hooks/ledger-watch.mts`, `plugins/vicara/hooks/promise-guard.mts`
- 15 promises, 21 tests, 41 targets
- Promises: PRM-118, PRM-277, PRM-282, PRM-284, PRM-285, PRM-287, PRM-288, PRM-289, PRM-291, PRM-998, PRM-999, PRM-1006, PRM-1007, PRM-1088, PRM-1089

### Watching the guarded files (ledger-watch)

If the ledger or a gate file changes by a route that skipped the gates, notice it and stop, or put it back when the change weakens a promise. Changes that came from the remote main or through a gate are not stopped.

- Design: D-05, D-06, D-22, D-33
- Files the targets break: `plugins/vicara/data/watch-extra.json`, `plugins/vicara/hooks/ledger-watch.mts`, `plugins/vicara/hooks/promise-guard.mts`, `vicara/oss/publish-shape.mts`
- 43 promises, 86 tests, 134 targets
- Promises: PRM-175, PRM-176, PRM-177, PRM-189, PRM-230, PRM-234, PRM-235, PRM-237, PRM-238, PRM-239, PRM-243, PRM-245, PRM-246, PRM-247, PRM-248, PRM-249, PRM-250, PRM-251, PRM-252, PRM-253, PRM-278, PRM-280, PRM-281, PRM-283, PRM-286, PRM-290, PRM-344, PRM-375, PRM-377, PRM-378, PRM-379, PRM-380, PRM-381, PRM-382, PRM-448, PRM-452, PRM-828, PRM-829, PRM-830, PRM-831, PRM-997, PRM-1090, PRM-1111

### Guarding the anchors (anchor-guard)

Anchors, the targets whose answers are fixed, are not rewritten without the owner's word: they are how the measuring tool itself is checked.

- Design: D-06, D-17, D-22
- Files the targets break: `plugins/vicara/hooks/anchor-guard.mts`
- 1 promises, 2 tests, 3 targets
- Promises: PRM-102

### Comparing another system's ledger (system-drift)

Name the places where another system's ledger no longer matches its code. What cannot be read is reported, not counted as matching.

- Design: D-01
- Files the targets break: `packages/core/src/system-drift.ts`
- 1 promises, 4 tests, 6 targets
- Promises: PRM-372

### Requirements that follow the code (requirements)

Every part with an active promise has a requirement in plain words, and this overview matches the ledger. A pull request that changes a part's code (hooks, scripts, the core, the sending side) also changes one of its promises, or says why the behaviour is the same.

- Design: D-29
- Files the targets break: `.github/workflows/check-skills.yml`, `.vicara/follow.json`, `.vicara/ledger/mutations.json`, `.vicara/ledger/promises.json`, `docs/requirements/data/details.json`, `docs/requirements/data/dmodel.json`, `docs/requirements/data/links.json`, `docs/requirements/data/rows.json`, `docs/requirements/data/settings.json`, `packages/core/bin/ledger-fit.ts`, `packages/core/bin/requirements.ts`
- 16 promises, 22 tests, 40 targets
- Promises: PRM-481, PRM-483, PRM-490, PRM-887, PRM-888, PRM-892, PRM-893, PRM-1035, PRM-1080, PRM-1116, PRM-1117, PRM-1118, PRM-1119, PRM-1120, PRM-1121, PRM-1132

### Documents that agree with the tools (docs)

Numbers, names and paths written in documents and lists match what is really there. A list that shrinks or grows without notice turns a check red.

- Design: D-22
- Files the targets break: `.github/workflows/check-skills.yml`, `packages/core/bin/ratchet-target.ts`, `packages/core/promises/hook_points.json`, `plugins/vicara/README_ja.md`, `plugins/vicara/data/candidates.json`, `plugins/vicara/data/checks.json`, `plugins/vicara/data/claims.json`, `plugins/vicara/data/enforcement.json`, `plugins/vicara/data/families.json`, `plugins/vicara/data/families.md`, `plugins/vicara/data/kinds.json`, `plugins/vicara/data/patterns.json`, `plugins/vicara/docs/11_topology.md`, `plugins/vicara/docs/12_ratchet_elements.md`, `plugins/vicara/evals/rules.json`, `plugins/vicara/hooks/idle-note.mts`, `plugins/vicara/scripts/adapters/claude_code.mts`, `plugins/vicara/scripts/analyze_weekly.mts`, `plugins/vicara/scripts/boxes.mts`, `plugins/vicara/scripts/check_consolidation.mts`, `plugins/vicara/scripts/check_skill.mts`, `plugins/vicara/scripts/fix_anchors.mts`, `plugins/vicara/scripts/split_log.mts`, `plugins/vicara/scripts/topology_data.mts`, `ratchet.json`
- 47 promises, 105 tests, 116 targets
- Promises: PRM-810, PRM-811, PRM-812, PRM-813, PRM-814, PRM-815, PRM-816, PRM-817, PRM-818, PRM-819, PRM-820, PRM-821, PRM-822, PRM-823, PRM-835, PRM-885, PRM-894, PRM-895, PRM-896, PRM-897, PRM-898, PRM-899, PRM-900, PRM-901, PRM-902, PRM-903, PRM-904, PRM-905, PRM-906, PRM-935, PRM-953, PRM-954, PRM-955, PRM-959, PRM-960, PRM-961, PRM-962, PRM-963, PRM-964, PRM-965, PRM-980, PRM-1046, PRM-1047, PRM-1048, PRM-1049, PRM-1086, PRM-1087

## Run the checks before a change goes out

### Local and GitHub CI (ci)

On GitHub every test file is run exactly once. Any failing stage fails the whole run. The result is tied to the content at the start, so work can go on during the run without spoiling it.

- Design: D-09, D-22, D-30
- Files the targets break: `.github/workflows/check-skills.yml`, `.github/workflows/pages.yml`, `plugins/vicara/scripts/check_platforms.mts`, `plugins/vicara/scripts/check_prs.mts`, `plugins/vicara/scripts/ci_local.mts`, `plugins/vicara/scripts/precheck.mts`, `ratchet.json`
- 42 promises, 66 tests, 112 targets
- Promises: PRM-32, PRM-34, PRM-255, PRM-259, PRM-260, PRM-364, PRM-398, PRM-401, PRM-464, PRM-671, PRM-672, PRM-673, PRM-674, PRM-679, PRM-790, PRM-791, PRM-834, PRM-837, PRM-838, PRM-840, PRM-841, PRM-842, PRM-843, PRM-844, PRM-845, PRM-846, PRM-907, PRM-908, PRM-909, PRM-910, PRM-911, PRM-966, PRM-967, PRM-970, PRM-1009, PRM-1013, PRM-1106, PRM-1129, PRM-1130, PRM-1133, PRM-1134, PRM-1135

### Not disturbing a measurement (run-guard)

While a measurement runs, keep its instruments still. Ordinary edits and commits are not stopped, because the run uses its own copy.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/run-guard.mts`
- 3 promises, 12 tests, 16 targets
- Promises: PRM-98, PRM-256, PRM-257

### Carried-over targets (defer-guard)

Do not push while the carried-over mutation tests are left stale.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/defer-guard.mts`, `plugins/vicara/scripts/mutation_defer.mts`
- 6 promises, 17 tests, 27 targets
- Promises: PRM-81, PRM-825, PRM-826, PRM-827, PRM-946, PRM-971

## Keep reviews honest and finite

### Counting review rounds (review)

Keep review records in one shape, count the rounds from them, and advise whether to go on. When findings keep coming in the same file, say so.

- Design: D-22, D-32
- Files the targets break: `packages/core/bin/review-record.ts`, `packages/core/bin/review-rounds.ts`, `packages/core/src/review-rounds.ts`, `plugins/vicara/scripts/typed_count.mts`
- 6 promises, 13 tests, 40 targets
- Promises: PRM-131, PRM-383, PRM-675, PRM-676, PRM-784, PRM-797

### Limits on starting reviewers (peer-guard)

Before a gatekeeper starts, look in past records for an existing answer. When the advice is to stop another round, only the owner can let it go on.

- Design: D-06, D-22, D-32
- Files the targets break: `packages/core/bin/gate-presearch.ts`, `packages/core/bin/review-rounds.ts`, `packages/core/src/gate-presearch.ts`, `packages/core/src/review-rounds.ts`, `packages/core/src/turn-head.ts`, `plugins/vicara/agents/blind-reader.md`, `plugins/vicara/hooks/idle-note.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 14 promises, 29 tests, 31 targets
- Promises: PRM-76, PRM-196, PRM-198, PRM-389, PRM-926, PRM-928, PRM-929, PRM-931, PRM-932, PRM-933, PRM-936, PRM-937, PRM-957, PRM-1138

### Recording reviews (review-recorder)

Count the reviews that were started.

- Design: D-22
- Files the targets break: `plugins/vicara/hooks/defer-guard.mts`
- 1 promises, 1 tests, 1 targets
- Promises: PRM-112

### Merging with open findings (pr-guard)

Do not let a pull request land while the review of its current content still has a finding that must be repaired, unless the owner allows it.

- Design: D-32
- Files the targets break: none
- 2 promises, 3 tests, 2 targets
- Promises: PRM-133, PRM-1001

### Counting drafts (drafts)

When several readers draft promises, count only what the material supports, and keep opposite claims apart.

- Design: D-19
- Files the targets break: `packages/core/bin/draft-report.ts`, `packages/core/src/drafts.ts`
- 3 promises, 8 tests, 28 targets
- Promises: PRM-134, PRM-135, PRM-136

### Adopting candidates (candidates)

A candidate that is adopted names where it went, and that place exists. A candidate that is dropped keeps its reason.

- Design: D-21
- Files the targets break: `packages/core/src/candidates.ts`, `plugins/vicara/data/candidates.json`
- 1 promises, 2 tests, 10 targets
- Promises: PRM-127

### Finding empty cells (grid)

Lay out what should be covered as cells, and show which are confirmed, unconfirmed, empty or not applicable.

- Design: D-19, D-20
- Files the targets break: `packages/core/bin/ratchet-grid.ts`, `packages/core/src/grid.ts`, `plugins/vicara/data/candidates.json`
- 2 promises, 6 tests, 13 targets
- Promises: PRM-124, PRM-126

### Letters between conversations (handoff)

A letter names what it is about and which version it speaks of, and shows whether the person it was sent to has opened it.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/handoff.mts`, `plugins/vicara/scripts/handoff_loader.mts`
- 13 promises, 31 tests, 22 targets
- Promises: PRM-847, PRM-848, PRM-849, PRM-944, PRM-945, PRM-989, PRM-990, PRM-991, PRM-992, PRM-993, PRM-994, PRM-995, PRM-996

## Stop an agent at the moment it slips

### Language of replies (lang-guard)

Replies to the user are written in the chosen language.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/lib/gate.mts`
- 1 promises, 5 tests, 5 targets
- Promises: PRM-82

### A failure ends in a mechanism (fixit-guard)

When a failure is admitted, at least one mechanism is changed, not only words.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/fixit-guard.mts`
- 1 promises, 4 tests, 4 targets
- Promises: PRM-105

### Promotion needs a judge (promo-guard)

A candidate is not promoted without the record of someone who judged it.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/promo-guard.mts`
- 2 promises, 6 tests, 6 targets
- Promises: PRM-114, PRM-950

### Words shown by the gates (hearsay-guard)

What a gate shows can be read in Japanese and in English, and words specific to vicara reach every conversation.

- Design: D-22, D-28, D-33
- Files the targets break: `plugins/vicara/data/env-defaults.json`, `plugins/vicara/hooks/lib/gate.mts`
- 3 promises, 3 tests, 4 targets
- Promises: PRM-211, PRM-376, PRM-979

### The waiting period for npm (npm-age-gate)

Unless the user allows it, a command may not shorten or remove the three-day wait before a newly published npm package is installed.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/lib/gate.mts`
- 1 promises, 3 tests, 3 targets
- Promises: PRM-303

### How each turn ends (policy-guard)

Record in what form each turn ends: a question that can be undone, one that cannot, waiting, or none. It only counts and stops nothing, so needless stops can be found later.

- Design: D-22
- Files the targets break: `plugins/vicara/hooks/policy-guard.mts`
- 1 promises, 5 tests, 7 targets
- Promises: PRM-386

### Recognising a progress question (progress-judge)

Tell whether the user is asking how the work is going, with fixed rules first and a small model only for the unclear cases.

- Design: D-22, D-33
- Files the targets break: `plugins/vicara/data/progress-judge/model.json`, `plugins/vicara/hooks/progress-judge.mts`
- 2 promises, 9 tests, 10 targets
- Promises: PRM-419, PRM-1002

### Text for other people (plain-note)

When the user is preparing text for someone else, remind Claude to confirm the reader and the purpose before writing.

- Design: D-23
- Files the targets break: `packages/core/src/plain-check.ts`
- 1 promises, 1 tests, 1 targets
- Promises: PRM-190

### News from the idle checks (idle-note)

At the start of a conversation, tell the session in charge what the idle checks found, and also when they have never run.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/idle-note.mts`
- 4 promises, 5 tests, 4 targets
- Promises: PRM-413, PRM-414, PRM-415, PRM-416

### Shell setting for unmatched globs (shell-env)

In Claude's own shell only, pass a * that matches no file as it is, so the rest of the command still runs. Leave the user's shell files alone, and let one file turn it off at once.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/shell-env.mts`
- 3 promises, 7 tests, 10 targets
- Promises: PRM-1070, PRM-1071, PRM-1072

### News that usage will run short (usage-note)

When the 7-day usage is set to run out before its reset, tell each conversation once, and ask one of them to notify the user's phone when it is far over.

- Design: D-06, D-22
- Files the targets break: `plugins/vicara/hooks/usage-note.mts`
- 10 promises, 10 tests, 25 targets
- Promises: PRM-1029, PRM-1030, PRM-1031, PRM-1032, PRM-1033, PRM-1034, PRM-1057, PRM-1058, PRM-1059, PRM-1060

### One entrance for the gates (dispatch)

All gates run through one entrance. A named gate can be put on observation until a date: it stops nothing, and what it would have stopped is kept.

- Design: D-22
- Files the targets break: `packages/core/promises/hook_points.json`, `plugins/vicara/data/env-defaults.json`, `plugins/vicara/data/gate_messages.json`, `plugins/vicara/hooks/defer-guard.mts`, `plugins/vicara/hooks/dispatch.mts`, `plugins/vicara/hooks/hooks.json`, `plugins/vicara/hooks/lib/gate.mts`, `plugins/vicara/hooks/lib/rest.mts`, `plugins/vicara/hooks/registry.json`, `plugins/vicara/hooks/run-guard.mts`, `plugins/vicara/scripts/check_wiring.mts`, `plugins/vicara/scripts/ci_local.mts`
- 31 promises, 60 tests, 67 targets
- Promises: PRM-236, PRM-798, PRM-799, PRM-800, PRM-801, PRM-802, PRM-803, PRM-804, PRM-805, PRM-806, PRM-807, PRM-808, PRM-836, PRM-884, PRM-920, PRM-921, PRM-922, PRM-923, PRM-924, PRM-925, PRM-927, PRM-934, PRM-947, PRM-948, PRM-951, PRM-956, PRM-1097, PRM-1098, PRM-1100, PRM-1115, PRM-1139

### Combining notes (compact-note)

When several gates add a note at once, all of them reach the agent as one.

- Design: D-22
- Files the targets break: `plugins/vicara/hooks/dispatch.mts`
- 1 promises, 1 tests, 2 targets
- Promises: PRM-163

### Combining notices (token-advice)

When several gates notify the user at once, no notice is lost.

- Design: D-22
- Files the targets break: `plugins/vicara/hooks/dispatch.mts`
- 1 promises, 1 tests, 2 targets
- Promises: PRM-166

### Reading what a push really is (push-guard)

A push written as data (a note, a commit message, a quoted string) does not stop the work, and a push that a shell or a script will really run is not taken for data.

- Design: D-22
- Files the targets break: none
- 5 promises, 21 tests, 19 targets
- Promises: PRM-868, PRM-869, PRM-870, PRM-949, PRM-969

### The bell gate's advice (bell-guard)

When the gate stops a message, the tool its text points to is one that exists.

- Design: D-22
- Files the targets break: `plugins/vicara/data/env-defaults.json`
- 1 promises, 2 tests, 1 targets
- Promises: PRM-988

### Commands that hide a failure (rc-guard)

A command that covers a failed measurement with a default value, so that 'could not measure' looks like 0, is stopped.

- Design: D-22
- Files the targets break: none
- 1 promises, 2 tests, 1 targets
- Promises: PRM-930

### Which repos the branch gate watches (branch-guard)

The gate knows its own repos by their declaration file, whichever of the two names it has, and leaves other repos alone.

- Design: D-22
- Files the targets break: none
- 1 promises, 1 tests, 1 targets
- Promises: PRM-867

## Keep private things out of public repos

### Before sending to a public repository (publish-guard)

Before a push or a GitHub command reaches a public repository, check the content, the commits and the text for secrets and private names. A command that touches a public repository and cannot be read is stopped, not passed.

- Design: D-22, D-33
- Files the targets break: `plugins/vicara/hooks/publish-guard.mts`, `vicara/oss/blob-check.mts`, `vicara/oss/check_oss.mts`, `vicara/oss/export.mts`, `vicara/oss/install-pre-push.sh`, `vicara/oss/pre-push.mts`, `vicara/oss/public-snapshot.mts`, `vicara/oss/publish-config.mts`, `vicara/oss/publish-shape.mts`, `vicara/oss/publish-watch.mts`
- 62 promises, 92 tests, 369 targets
- Promises: PRM-409, PRM-410, PRM-411, PRM-412, PRM-421, PRM-422, PRM-423, PRM-424, PRM-425, PRM-426, PRM-427, PRM-428, PRM-429, PRM-430, PRM-431, PRM-432, PRM-433, PRM-434, PRM-435, PRM-436, PRM-437, PRM-438, PRM-439, PRM-440, PRM-441, PRM-442, PRM-443, PRM-444, PRM-445, PRM-446, PRM-447, PRM-450, PRM-451, PRM-455, PRM-456, PRM-460, PRM-461, PRM-468, PRM-469, PRM-479, PRM-484, PRM-832, PRM-833, PRM-871, PRM-872, PRM-873, PRM-874, PRM-875, PRM-876, PRM-877, PRM-878, PRM-879, PRM-880, PRM-881, PRM-882, PRM-883, PRM-1005, PRM-1065, PRM-1077, PRM-1078, PRM-1079, PRM-1112

### What does not go into maynae (oss-boundary)

Things marked as private to vicara and words that are not public do not appear in the public maynae. Taken-in gates and their targets match the version they were taken from.

- Design: D-33
- Files the targets break: `.vicara/publish.json`, `plugins/vicara/data/maynae-defaults.json`, `plugins/vicara/hooks/publish-guard.mts`, `plugins/vicara/scripts/check_skill.mts`, `vicara/oss/check_oss.mts`, `vicara/oss/maynae-pin.json`, `vicara/oss/maynae_pin.mts`, `vicara/oss/public.json`, `vicara/oss/publish-config.mts`
- 22 promises, 34 tests, 69 targets
- Promises: PRM-167, PRM-170, PRM-373, PRM-384, PRM-385, PRM-390, PRM-402, PRM-406, PRM-408, PRM-417, PRM-449, PRM-453, PRM-489, PRM-491, PRM-1003, PRM-1004, PRM-1008, PRM-1014, PRM-1015, PRM-1022, PRM-1023, PRM-1099

### Collecting masked gate logs (send)

Gather each machine's gate records into one place with only listed fields and words, drop any row that does not fit, and tell a person when a morning fails.

- Design: D-33
- Files the targets break: `vicara/send/accept.mts`, `vicara/send/build_fields.mts`, `vicara/send/collect.mts`, `vicara/send/model_log.mts`
- 4 promises, 4 tests, 8 targets
- Promises: PRM-1122, PRM-1123, PRM-1124, PRM-1125

## Measure the gates and retire what no longer helps

### How often each gate stops (gate-rate)

Count how often each gate stops, split by model and gate version, so a gate that a newer model no longer needs can be found. New models are measured again without being asked.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/gate_rate.mts`, `plugins/vicara/scripts/model_review.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 14 promises, 14 tests, 59 targets
- Promises: PRM-306, PRM-307, PRM-308, PRM-309, PRM-310, PRM-311, PRM-312, PRM-313, PRM-348, PRM-349, PRM-351, PRM-352, PRM-353, PRM-1021

### Replaying past conversations (gate-replay)

Run today's gates over past conversations and compare what they stop with an earlier version, without touching the real logs. What cannot be rebuilt is counted, not taken as zero.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/gate_replay.mts`, `plugins/vicara/scripts/gate_replay_pre.mts`
- 10 promises, 34 tests, 60 targets
- Promises: PRM-338, PRM-339, PRM-340, PRM-341, PRM-343, PRM-345, PRM-357, PRM-358, PRM-465, PRM-466

### Mutation tests for manners and bodies (behavior)

Show which promise each paragraph of a manner or body keeps, by taking the paragraph out and running the promise's scenes. A result counts only for the current text and the model version that answers now.

- Design: D-22
- Files the targets break: `plugins/vicara/agents/gatekeeper.md`, `plugins/vicara/behavior/estimation-manners.mts`, `plugins/vicara/behavior/gatekeeper.mts`, `plugins/vicara/behavior/plain-writing.mts`, `plugins/vicara/behavior/research-manners.mts`, `plugins/vicara/scripts/behavior_mutation.mts`, `plugins/vicara/scripts/mutation_idle.mts`
- 334 promises, 28 tests, 40 targets
- Promises: PRM-492, PRM-493, PRM-494, PRM-495, PRM-496, PRM-497, PRM-498, PRM-499, PRM-500, PRM-501, PRM-502, PRM-503, PRM-504, PRM-505, PRM-506, PRM-507, PRM-508, PRM-509, PRM-510, PRM-511, PRM-512, PRM-513, PRM-514, PRM-515, PRM-516, PRM-517, PRM-518, PRM-519, PRM-520, PRM-521, PRM-522, PRM-523, PRM-524, PRM-525, PRM-526, PRM-527, PRM-528, PRM-529, PRM-530, PRM-531, PRM-532, PRM-533, PRM-534, PRM-535, PRM-536, PRM-537, PRM-538, PRM-539, PRM-540, PRM-541, PRM-542, PRM-543, PRM-544, PRM-545, PRM-546, PRM-547, PRM-548, PRM-549, PRM-550, PRM-551, PRM-552, PRM-553, PRM-554, PRM-555, PRM-556, PRM-557, PRM-558, PRM-559, PRM-560, PRM-561, PRM-562, PRM-563, PRM-564, PRM-565, PRM-566, PRM-567, PRM-568, PRM-569, PRM-570, PRM-571, PRM-572, PRM-573, PRM-574, PRM-575, PRM-576, PRM-577, PRM-578, PRM-579, PRM-580, PRM-581, PRM-582, PRM-583, PRM-584, PRM-585, PRM-586, PRM-587, PRM-588, PRM-589, PRM-590, PRM-591, PRM-592, PRM-593, PRM-594, PRM-595, PRM-596, PRM-597, PRM-598, PRM-599, PRM-600, PRM-601, PRM-602, PRM-603, PRM-604, PRM-605, PRM-606, PRM-607, PRM-608, PRM-609, PRM-610, PRM-611, PRM-612, PRM-613, PRM-614, PRM-615, PRM-616, PRM-617, PRM-618, PRM-619, PRM-620, PRM-621, PRM-622, PRM-623, PRM-624, PRM-625, PRM-626, PRM-627, PRM-628, PRM-629, PRM-630, PRM-631, PRM-632, PRM-633, PRM-634, PRM-635, PRM-636, PRM-637, PRM-638, PRM-639, PRM-640, PRM-641, PRM-642, PRM-643, PRM-644, PRM-645, PRM-646, PRM-647, PRM-648, PRM-649, PRM-650, PRM-651, PRM-652, PRM-653, PRM-654, PRM-655, PRM-656, PRM-657, PRM-658, PRM-659, PRM-660, PRM-661, PRM-662, PRM-663, PRM-664, PRM-665, PRM-666, PRM-667, PRM-668, PRM-669, PRM-670, PRM-677, PRM-678, PRM-680, PRM-681, PRM-682, PRM-683, PRM-684, PRM-685, PRM-686, PRM-687, PRM-688, PRM-689, PRM-690, PRM-691, PRM-692, PRM-693, PRM-694, PRM-695, PRM-696, PRM-697, PRM-698, PRM-699, PRM-700, PRM-701, PRM-702, PRM-703, PRM-704, PRM-705, PRM-706, PRM-707, PRM-708, PRM-709, PRM-710, PRM-711, PRM-712, PRM-713, PRM-714, PRM-715, PRM-716, PRM-717, PRM-718, PRM-719, PRM-720, PRM-721, PRM-722, PRM-723, PRM-724, PRM-725, PRM-726, PRM-727, PRM-728, PRM-729, PRM-730, PRM-731, PRM-732, PRM-733, PRM-734, PRM-735, PRM-736, PRM-737, PRM-738, PRM-739, PRM-740, PRM-741, PRM-742, PRM-743, PRM-744, PRM-745, PRM-746, PRM-747, PRM-748, PRM-749, PRM-750, PRM-751, PRM-752, PRM-753, PRM-754, PRM-755, PRM-756, PRM-757, PRM-758, PRM-759, PRM-760, PRM-761, PRM-762, PRM-763, PRM-764, PRM-765, PRM-766, PRM-767, PRM-768, PRM-769, PRM-770, PRM-771, PRM-772, PRM-773, PRM-774, PRM-775, PRM-776, PRM-778, PRM-779, PRM-780, PRM-781, PRM-782, PRM-783, PRM-785, PRM-786, PRM-787, PRM-788, PRM-789, PRM-809, PRM-890, PRM-891, PRM-914, PRM-915, PRM-916, PRM-917, PRM-918, PRM-919, PRM-973, PRM-974, PRM-975, PRM-976, PRM-1011, PRM-1012, PRM-1017, PRM-1036, PRM-1037, PRM-1038, PRM-1039, PRM-1045, PRM-1137, PRM-1140, PRM-1141, PRM-1142, PRM-1143, PRM-1144, PRM-1145, PRM-1146, PRM-1147, PRM-1148, PRM-1149, PRM-1150, PRM-1151, PRM-1152, PRM-1153, PRM-1154, PRM-1155, PRM-1156, PRM-1157, PRM-1158, PRM-1159, PRM-1160, PRM-1161, PRM-1162

### The weekly table of the parts (weekly-parts)

Once a week, show what each gate, manner and body cost and what happened right after each stop, and measure the same signals every week (progress asked, permission waited for, replies ending in a question, tool errors and stops). List as retirement candidates only gates that correct a habit and stayed quiet; who decides on each one follows docs/improvement-stages.md.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/failure_weekly.mts`, `plugins/vicara/scripts/weekly_parts.mts`
- 18 promises, 30 tests, 101 targets
- Promises: PRM-485, PRM-486, PRM-487, PRM-488, PRM-972, PRM-1018, PRM-1019, PRM-1020, PRM-1066, PRM-1067, PRM-1068, PRM-1069, PRM-1073, PRM-1074, PRM-1075, PRM-1076, PRM-1084, PRM-1085

### The scorecard of the gates (scorecard)

Draw a fair sample of what each gate stopped, and show how much of it was right by people's judgment.

- Design: D-22
- Files the targets break: `plugins/vicara/evals/ledger_names.mts`, `plugins/vicara/evals/ledger_read.mts`, `plugins/vicara/scripts/scorecard.mts`
- 4 promises, 16 tests, 18 targets
- Promises: PRM-233, PRM-342, PRM-824, PRM-952

### Usage limits (usage)

Show how much of the usage limits is spent, keep it over time with the newest value and its pace, and warn when one conversation spends fast.

- Design: D-22
- Files the targets break: `packages/core/bin/usage-line.ts`, `packages/core/src/usage-line.ts`, `plugins/vicara/hooks/lib/usage-stops.mts`, `plugins/vicara/scripts/import_usage.mts`, `plugins/vicara/scripts/usage_plan.mts`, `plugins/vicara/scripts/usage_report.mts`
- 18 promises, 31 tests, 82 targets
- Promises: PRM-201, PRM-212, PRM-850, PRM-1024, PRM-1025, PRM-1026, PRM-1027, PRM-1028, PRM-1050, PRM-1051, PRM-1052, PRM-1053, PRM-1054, PRM-1055, PRM-1056, PRM-1081, PRM-1082, PRM-1083

### Tools for writing skills (skill-tools)

Create a new skill from a checked template, stop before a run when something it needs is missing, and read the records Claude Code keeps without showing mail addresses.

- Design: D-22
- Files the targets break: `plugins/vicara/scripts/cc_logs.mts`, `plugins/vicara/scripts/new_skill.mts`, `plugins/vicara/scripts/preflight.mts`
- 3 promises, 3 tests, 6 targets
- Promises: PRM-1126, PRM-1127, PRM-1128

## Check whether text is easy to understand

### The plain-text check (plain)

Apply one and the same check to replies, letters and files, and name the parts that are hard to follow. General checks and checks for documents are kept apart.

- Design: D-23
- Files the targets break: `packages/core/src/plain-check.ts`
- 2 promises, 6 tests, 9 targets
- Promises: PRM-193, PRM-407

### Cards for judging analogies (cards)

Whether an analogy is fit is answered by people only, and an AI's opinion is kept apart. Cards that replace each other in a circle are named.

- Design: D-23
- Files the targets break: `packages/core/bin/plain-cards.ts`, `packages/core/src/cards.ts`
- 3 promises, 7 tests, 31 targets
- Promises: PRM-137, PRM-138, PRM-140

### Stopping unfit analogies (analogy-gate)

An analogy that people have not judged fit cannot be added to a file, and the AI cannot write the judgments. A user can name analogies not to use.

- Design: D-23
- Files the targets break: `packages/core/bin/analogy-gate.ts`, `packages/core/src/analogy-gate.ts`, `packages/core/src/cards.ts`, `packages/core/src/choice-gate.ts`, `plugins/vicara/hooks/analogy-guard.mts`
- 4 promises, 21 tests, 68 targets
- Promises: PRM-139, PRM-141, PRM-142, PRM-153
