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
| `src/record.ts` | Read and validate run records (`run-record/1`, same shape as the Python harness) |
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
# Compare the Python harness's run records with the core's, by target key
node packages/core/bin/compare-runs.ts            # compare and print differences
node packages/core/bin/compare-runs.ts --select N # pick N targets spread across runner and result

# Rebuild maynae's own declarations (tests.json / mutations.json); --check exits 1 if they differ
node packages/core/bin/ratchet-target.ts [--check]

node packages/core/bin/deps-map.ts        # dependency map for narrowing (stdin: FULL_WHEN etc.)
node packages/core/bin/content-key.ts     # working-tree fingerprint
node packages/core/bin/judge-records.ts   # re-judge the Python harness's records with the TS parts
```

The tools that apply mutations, split and merge a run, and decide what to run today are in the public repo [req-tools](https://github.com/son-risa/req-tools) (`mutation/`). `REQ_TOOLS` in `.github/workflows/mutation.yml` names the one version vicara uses. To run it by hand, `req_tools.mts` fetches that version once and prints its folder:

```sh
node "$(node plugins/vicara/scripts/req_tools.mts)/mutation/bin/run-mutation.ts" --repo . -k <text>
```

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

## Language

Comments are written in English first, then Japanese. Messages for people come from the table in `src/messages.ts` and follow `MAYNAE_LANG` → `LC_ALL`・`LC_MESSAGES`・`LANG` → English (the same rule as the gates). Values machines read stay English: result words, and the reason code `unrunnable_code` (`requires_missing`, `setup_failed`, `baseline_incomplete`, `baseline_not_pass`) next to the human text in `unrunnable`. Tests check message keys and reason codes, not wording. Still Japanese only (on the TODO): declaration problems (`problems()`), run-record validation, amate table translation problems, and setup failure texts.
