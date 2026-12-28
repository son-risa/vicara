# @ratchet/core

[日本語](README_ja.md)

The TypeScript core of maynae (formerly ratchet; the package name is unchanged until publication): a **generic mutation runner** and the parts it uses (judging, ledger keys, run records). It applies mutations from a target repository's ledger one by one in a throwaway copy, runs the target's own tests, and records whether the targeted check turned red.

## Requirements

- **Running**: Node.js **23.6 or later**. No dependencies. `.ts` files are run directly; Node strips the types.
- **Development only**: a type checker (`typescript`) and Node's built-in types (`@types/node`), pinned in `devDependencies`.

```sh
npm ci --prefix packages/core      # once, for type checking only
npm --prefix packages/core run typecheck
npm --prefix packages/core test    # node --test test/test_*.ts
```

The local CI (`plugins/vicara/scripts/ci_local.mts`) and GitHub CI run the same type check as the stage "型の検査（TypeScript）".

## Layout

| Path | Role |
|---|---|
| `src/runner.ts` | Copy the repo, apply one mutation, run the runner, judge. The copy is always removed |
| `src/target.ts` | Ledger declarations (target / runners / tests / mutations) and how runner output is read; the verdict |
| `src/line-adapter.ts` | Read line-oriented test output (TAP, ✓/✗ marks) into results |
| `src/contract-adapter.ts` | Read maynae's contract-test output into results |
| `src/amate-runners.ts` | Translate amate's ledger (runner table as a list of rows) into generic declarations |
| `src/requires.ts` | Check what a runner needs on this machine (`requires`) before running |
| `src/runner-record.ts`, `src/record.ts` | Write and validate run records (`run-record/1`, same shape as the Python harness) |
| `src/ledger.ts` | Target keys (same formula as the Python harness) and "new since the previous version" |
| `src/judge.ts`, `src/shadow.ts` | Judging parts and the shadow comparison with the Python harness |
| `src/deps-map.ts`, `src/content-key.ts` | Dependency map for narrowing; working-tree fingerprint |
| `bin/` | Entry points (below) |
| `test/` | One test file per part (`node --test`) |

## The ledger (in the target repository)

Default location: `.ratchet-ledger/` at the target repository's root (`--ledger` to change).

| File | Written by | Contents |
|---|---|---|
| `target.json` | hand | `name`, `link_dirs` (directories such as `node_modules` that are linked into the copy instead of copied) |
| `runners.json` | hand | Per runner: `cmd`, `timeout_s`, `output` (`jsonl` / `ratchet-contract` / `tap` / `marks`), optional `cwd`, `env`, `unset_env`, `check_line`, `done_line`, `absent: "pass"`, `setup`, `requires` |
| `tests.json` | generated or hand | Check ids → `{ name, runner }` (a check without `name` is a whole test file: `script`) |
| `mutations.json` | generated or hand | `[{ key, file, find, replace, expect_red: [check ids], exact?, requires?, why, by }]` |
| `promises.json` | optional | Promises the checks point at |

For ratchet itself, `tests.json` and `mutations.json` are generated from `plugins/vicara/tests/mutations.json` by `bin/ratchet-target.ts`; do not edit them by hand. `test_binds.json` is written by hand: it ties tests that no target aims at to a promise, or says why they state none. `bin/ledger-fit.ts` reads it with the output of a whole run and fails on a line that points to a test that did not run.

**amate's ledger** (`runners.json` is a list of rows and there is no `target.json`, e.g. `deploy/layers/sonrisa/ratchet`) is translated at the entry point. No mutation is dropped, so indices match amate's table.

`requires` names and their checks: `python3-http-server`, `gnu-coreutils` (see `src/requires.ts`). If something is missing, the mutation is not run and is recorded as `unjudged` with the reason in `unrunnable`.

## Entry points

```sh
# Apply mutations (indices into the ledger's mutations.json, from 0)
node packages/core/bin/run-mutation.ts [--repo <path>] [--ledger <dir>] [--early] [--baseline] <index> [<index> …]
# … or choose targets instead of indices
node packages/core/bin/run-mutation.ts [--repo <path>] [--ledger <dir>] (--all | --changed <ref> | -k <text>) [--list] [--early] [--baseline]

# Compare the Python harness's run records with the core's, by target key
node packages/core/bin/compare-runs.ts            # compare and print differences
node packages/core/bin/compare-runs.ts --select N # pick N targets spread across runner and result

# Rebuild maynae's own declarations (tests.json / mutations.json); --check exits 1 if they differ
node packages/core/bin/ratchet-target.ts [--check]

node packages/core/bin/deps-map.ts        # dependency map for narrowing (stdin: FULL_WHEN etc.)
node packages/core/bin/content-key.ts     # working-tree fingerprint
node packages/core/bin/judge-records.ts   # re-judge the Python harness's records with the TS parts

# Keep the last result of every target in the ledger's folder (mutation_results.json): split a full run, put the shards together, compare with the ledger
node packages/core/bin/mutation-results.ts pick --shard <i>/<n> --out <keys>     # then: run-mutation.ts --only-keys <keys> --result-json <shard.json>
node packages/core/bin/mutation-results.ts merge --out <file> --tool <commit> --run <url> <shard.json> …
node packages/core/bin/mutation-results.ts check

# Decide whether the targets need a run today: all, the changed ones, or none
node packages/core/bin/mutation-due.ts --out <keys> [--repo <path>] [--since <commit>] [--results <file>]
# For a pull request: only the targets that changed since it left <commit>
node packages/core/bin/mutation-due.ts --out <keys> --changed-only --since <commit> [--repo <path>]
```

`run-mutation.ts` options:

- `--early`: stop a runner as soon as the targeted check turns red (not used for `exact` targets, which must run to completion).
- `--baseline`: before applying, run each runner once without a mutation. Targets whose checks are not `pass` there are not applied (`unjudged`, reason in `unrunnable`). The summary line also shows lines that failed under names no check declares.
- `--all`: every target. `-k <text>`: targets whose file or targeted check name contains the text.
- `--changed <ref>`: targets related to the diff `ref...HEAD`. If the target declares `narrow` in `target.json` (a command that writes the related keys, one per line, to `{{out}}`), its keys are used; otherwise the generic layer picks targets on touched files and targets new since the ledger at `ref`. If the diff, the command or its keys cannot be used, every target is applied and the reason is printed. The number of targets not applied is always printed.
- `--list`: print the chosen targets (one JSON line each) and stop without applying.
- Before applying anything, the anchors in `data/anchors.json` are checked with the run's own `--early`: known-answer targets for every verdict (red, not_red, unlanded, died, unjudged, not_exact) and a must-red / never-red pair for every output form (jsonl, ratchet-contract, tap, marks). If the harness gets one wrong, nothing is applied and no record is written (exit code 3). `--no-anchors` skips them, for tests only.
- `-j <n>` (or `MAYNAE_MUT_JOBS`): apply n targets at once. Each result line is printed as its target finishes; the run record is in index order. Stopping the entry point stops every runner group and removes every copy. Default 1.
- For the idle check: `--only-keys <file>` (targets whose key is listed, one per line; unknown keys are reported), `--result-json <file>` (key → result, and key → seconds, copy and build included), `--base-cache <file>` (measure the baseline, implying `--baseline`, and reuse it while HEAD is the same and the tree is clean; a baseline that is not all pass is never saved).
- `-k` matches the file (a path from the repo root, so a leading word such as `plugins` matches nearly everything), the targeted check name, or a targeted check id exactly.

## Results

One JSON line per mutation, and a run record in `<state>/runs/generic/` (`<state>` = `MAYNAE_STATE_DIR`, else `ratchet` under `XDG_STATE_HOME`, else `~/.local/state/ratchet`). A running mark `mutation-run-generic-<key>.txt` keeps other runs and local CI from overlapping.

| Result | Meaning |
|---|---|
| `red` | The targeted check failed (for `exact` targets: and no other check failed) |
| `not_red` | The targeted check passed: the mutation was not caught |
| `not_exact` | The targeted check failed, but other checks failed too (overlap) |
| `died` | The runner did not run to completion (timeout, crash) |
| `unlanded` | `find` was not found exactly once: the mutation could not be applied |
| `unjudged` | The targeted check was not in the output, or the runner could not be run |

Exit code 2 means bad input (unknown index, unreadable ledger).

`mutation-results.ts merge` writes only when the shards are one full run of the ledger at HEAD (same commit, every target exactly once); otherwise it says why and writes nothing (exit code 2). Exit code 1 means it wrote the summary and some target survived, could not be judged, or turned red though declared equivalent. Keep the key files, the results and this tool outside the target repository; a file added inside is an uncommitted change, and `merge` then refuses the results. The summary holds the counts, the commit and, for each target, a key made from its content and `red`, `survived`, `equivalent` (declared not to change the output) or `not_judged:<result>`. It holds no code and no test name. A target whose content changed has a new key, so `check` counts it as having no result. Whether a target is `equivalent` is read from today's ledger. `seconds` holds how long each target took, under the same keys; add up the chosen targets and divide by the number running at once to estimate a run.

`mutation-due.ts` is for a daily job. It runs every target when 10% or more changed since the last full run, when 7 days have passed and at least one changed, or when there is no full run to compare with. Otherwise it runs only the targets that changed since `--since`, the version the last successful check judged; without it, since the last full run. A target changed when its file changed, when the file of a test it names changed, or when it is new. If a test's file is not found, a change to any test file counts. It writes the keys to `--out` and, under GitHub Actions, `mode` (`full`, `partial` or `none`) and `count` to `GITHUB_OUTPUT`. Exit code 2 means it could not decide and wrote nothing. The clone needs its history (`fetch-depth: 0`): when the commit of the last full run is missing, every target runs.

With `--changed-only`, for a pull request, it gives only the targets that changed since the branch left `--since`, however many, and does not look at the last full run. A change only to the test rows (`tests.json`) or the runners (`runners.json`) does not count as a changed target. If this clone does not have that commit, the exit code is 2.

## Language

Comments are written in English first, then Japanese. Messages for people come from the table in `src/messages.ts` and follow `MAYNAE_LANG` → `LC_ALL`・`LC_MESSAGES`・`LANG` → English (the same rule as the gates). Values machines read stay English: result words, and the reason code `unrunnable_code` (`requires_missing`, `setup_failed`, `baseline_incomplete`, `baseline_not_pass`) next to the human text in `unrunnable`. Tests check message keys and reason codes, not wording. Still Japanese only (on the TODO): declaration problems (`problems()`), run-record validation, amate table translation problems, and setup failure texts.
