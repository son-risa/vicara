# maynae

Formerly named ratchet (renamed to maynae on 2026-10-11). The plugin and marketplace names, environment variables and file names still say ratchet; they change before publication.

**Review is expensive. Stop the questions that are not worth reviewing before you pay for them.**

日本語（全文・経緯と実測を含む）: [README_ja.md](README_ja.md). The Japanese README is the full version and is also read by machines (checks, evaluation arms, mutation targets); this English README is the overview.

## What maynae is

maynae watches an AI coding agent (Claude Code) at the **start and end of its actions** — receiving a request, finishing a reply, before and after each tool call, starting and stopping sub-agents — and runs small, deterministic programs (**gates**) there. Each gate implements one **promise**: a rule the work must keep. A gate can stop the action, add a note, or simply record what happened.

Gates are born from failures. When the same kind of failure happens a second time, it becomes a **family**, and a gate is designed for it. maynae then checks that the gate really works with **mutation testing**: it deliberately breaks the gate's code and confirms that the test guarding that promise turns red — and, for targets marked `"exact"`, that **only** that test turns red (a one-to-one correspondence between ways of breaking and promises).

## What is inside

```
agents/        Evaluation bodies (6): gatekeeper, peer reviewer, replicator, clusterer, blind reader, drafter
hooks/         Gates (21) behind a single dispatcher (dispatch.mts + registry.json)
tests/         Contract tests (run_contract.mts runs the test_*.ts files), mutation testing (test_mutations.py + mutations.json),
               and other tests (reachability, letters, ...)
data/          Canonical ledgers: families, patterns, enforcement points, mechanisms, topologies,
               candidates, checks, knobs, boxes
scripts/       Local CI (ci_local.mts), idle-time checking (mutation_idle.mts), deferred targets
               (mutation_defer.mts), what the roster of boxes misses (boxes.mts), and more
evals/         Ledger readers the tests use (ledger_names.mts, ledger_read.mts, rules.json).
               The evaluation tools and pre-registrations moved to son-risa/maynae-evals (private) on 2026-11-09
docs/          Authoring rules, theory and operations (docs/README.md is the index), incident map, plan, requirements
platform/, schema/, templates/   Runtime profiles, the output contract and templates the scripts read
skills/        Manners and the review checklist
```

TypeScript parts live in `packages/core/` at the repository root. For now they run side by side with the Python harness, and tests compare that both give the same answers.

## Bodies and their tools

```
gatekeeper    Read, Glob, Grep         Decides whether a review may start. Does not run anything
peer          Read, Glob, Grep         Reads and judges
replicator    Read, Glob, Grep, Bash   Brings back facts; needs Bash to count
clusterer     Read                     Groups the same claims without knowing their source
blind-reader  Read                     Uses no tools at all (a hook refuses every call)
drafter       Read                     Drafts candidates from material embedded in the task text; no tools (a hook refuses every call)
```

Never pass `name` to these bodies when launching them. In Claude Code 2.1.286 (re-checked 2026-10-01), a call with `name` launches a teammate whose tools differ from the definition's `tools:` (Write, Edit and Agent appear). The official documentation says a teammate is limited to the definition's tools, so this looks like a defect. A gate refuses `name` for these six bodies.

## Wiring once, rules as data

```
hooks/hooks.json     All 11 events → dispatch.mts (rarely touched)
hooks/registry.json  Which event and tool call which gate (add mechanisms here)
```

The dispatcher is a single point of failure for every gate, so contract tests check that a call through the dispatcher gives the same decision as calling the gate directly, and that when two gates block, both reasons are passed on.

## How verification runs

```
Local CI          node plugins/vicara/scripts/ci_local.mts --fast
                  Stages are declared under ci_local in ratchet.json. Push and merge pass by GitHub's
                  check `check` (tests and the diff's mutations on every PR); push-guard does not ask
                  for the local CI's stamp
Narrowing         --fast only runs targets related to the diff against main. When a shared base or the
                  harness changes, it runs a sample of the targets that read it and defers the rest
Idle-time checks  scripts/mutation_idle.mts (launchd, every 10 minutes). When the machine is idle (power,
                  human input, conversation logs, load, other runs), it re-runs all targets oldest first,
                  settles deferred targets, and sends a letter for targets that no longer turn red. With
                  --no-targets it breaks nothing and only checks that letters were read and the morning
                  collection still runs, and measures the gates again for a new model
Ledger targets    .github/workflows/mutation.yml (every day, and when started by hand). The daily run breaks
                  the targets changed since the last green daily run. When 10% or more changed since the last
                  full run, or 7 days passed and one changed, it breaks them all and opens a pull request
                  with the results. Its checks start when someone presses "Approve workflows to run".
                  The tools come from mutation/ of the public req-tools at a fixed commit
Shadow judge      The TypeScript judge re-derives each result from the run record and counts
                  disagreements with the Python harness: node packages/core/bin/judge-records.ts
Contract test count
                  It changes with every PR, so it is not written here:
                  node plugins/vicara/tests/run_contract.mts | grep ' 件 ('
```

## Install

```
claude plugin marketplace add son-risa/vicara   # or the path of a local clone
claude plugin install vicara@vicara
```

Sessions that were already running before installation will not see the bodies; start a new session.

## Languages

Documentation defaults to English, with Japanese in `*_ja.md`.

Gate messages are selected by one setting: `MAYNAE_LANG`, then the locale (`LC_ALL`, `LC_MESSAGES`, `LANG`), then English. So far the scope gate (hearsay-guard) uses it; the other gates' messages are being moved into `data/gate_messages.json` (see `TODO.md`). The scope gate also reads English claims ("none", "nothing", "not found", ...) and English scope notes ("did not look at the documents").

This is separate from `MAYNAE_REPLY_LANG`, which makes lang-guard require replies to the user in a given language.

Tests run with Japanese gate messages (local CI, idle-time checks and GitHub CI pass `MAYNAE_LANG=ja` by default). Test names are not translated, because mutation targets use them as anchors.
