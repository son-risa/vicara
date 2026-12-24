# vicara (private)

The side that receives maynae's gate records and finds tactics in them. The sending side (the tool that masks records) is in the OSS maynae at `packages/send/` (the plugin carries it in `dist/claude-code/send/`).

## send/
- `fields-maynae-dev.json`: the list of fields received from maynae-dev's gate records. Passed to the sending side's `mask_log.ts --fields`. Made by `build_fields.mts` (do not edit by hand).
- `collect.mts`: for each machine, masks one day's records on that machine (`mask_log.ts --day`, run with node) and brings them back, checks them again with `accept.mts`, and puts them in `~/vicara-data/accepted/<machine>/<day>.jsonl`. Raw records never leave the machine. Days already received are not collected again without `--force`. Each machine also has the OSS maynae plugin's log (`<state>/maynae/guard.jsonl`); it is masked and checked with OSS maynae's own field list (`dist/claude-code/send/fields.json`) and put in `~/vicara-data/accepted/<machine>-maynae/<day>.jsonl`. A machine without that log is skipped for it (2026-12-01). Only two files are copied to the other machine, `mask_log.ts` and the field list, and they are run with `/opt/homebrew/bin/node` (amate's ssh has no node on its PATH).
- `accept.mts`: the receiving side's second wall. It keeps only fields that are on the list and not D, and only rows whose values fit their kind's shape.
- `pycompat.mts`: Python's json (writes `1.0` back as a decimal, dict order, NaN), str.strip, sorted, and how text files are read. A part that makes the output of the three tools above identical, character for character, to the Python version.
- `tests/test_send.ts`: tests for the field list. Puts fake secrets into every field and checks that they appear neither in the output nor on screen (a negative control). Also checks that every field in this machine's ledger is on the list, and that the list matches a freshly built one.

    node --test send/tests/test_send.ts          # the OSS maynae is $MAYNAE_OSS (default ~/projects/maynae-oss)
    node send/build_fields.mts > send/fields-maynae-dev.json
    node send/collect.mts --day 2026-10-17     # default: days in the past 7 not yet received, machines maynae,amate

On 2026-11-17 the four Python files (collect.py, accept.py, build_fields.py, tests/test_send.py) were rewritten in TS and deleted (the end of P2; on made-up input, the output was checked to be identical, character for character, to the Python version).

## Placed inside the development repo (2026-11-09, stage 4)
- Originally son-risa/vicara-recv (34f3ecc). The history was not copied, only the contents of HEAD.
- Nothing under `vicara/` is copied into the OSS maynae (mode ②). Python files carry the marker `maynae-private: true` at the top, and the contract tests' "pre-filing marker" check watches for leaks into the OSS tree.
- `launchd/com.vicara.collect.plist` is a template. Replace `@REPO@` and `@HOME@` and put it in `~/Library/LaunchAgents/`. The live one points at `vicara/send/collect.mts` in `~/projects/vicara` (another clone of the same repo son-risa/vicara; nobody touches it and it stays on main) (switched from .py on 2026-11-17; the home plist is rewritten only after asking). That clone is the source of truth for collection (2026-11-11, owner's decision: the development clone changes branch with every CI run, so at 5:30 in the morning it could run a branch in the middle of a trial). After merging a PR that changes `vicara/`, bring that clone up to date with `git pull --ff-only` too.
- `launchd/com.vicara.behavior-night.plist` is a template too. Replace `@REPO@` with the plugin copy (`~/.claude/plugins/local/vicara`, which follows main after each merge, not the development clone) and `@HOME@`, and put it in `~/Library/LaunchAgents/`. At night it runs `behavior_mutation.mts night` a few times: when the machine is free (the idle check's test without the load and without the idle check's own marks: these runs only call `claude -p`, and that line turned night away 7 times out of 7), up to `--max` runs, stage by stage over all manners and bodies (first the whole text and no text, then the lines tied to a promise, then every paragraph). A run counts only for the current text and the model version that answers now, so a new version is measured again by itself (2026-12-24). The owner decides the runs per night: a few hundred at a time (2026-12-19), up to 3,000 a night (2026-12-24). Its mark `mutation-run-behavior-<pid>.txt` keeps local CI and the idle check from starting on top of it.

## oss/ (2026-11-17, C5 of rebuilding the OSS)
- `manifest.json`: every file allowed into the OSS maynae and where it comes from. `own` = written for the OSS / `copied from <vicara path>` = a vicara file copied as is. Made with `--init` from the OSS at 10e0f01 (21 files; one copy: `plugins/maynae/hooks/hooks.json` ← `plugins/vicara/hooks/hooks.json`). On 2026-12-08 maynae's plugin moved to `packages/`, `adapters/claude-code/` and the built `dist/claude-code/`; both `hooks.json` there are still that copy.
- `check_oss.mts`: checks the OSS clone's `git ls-files` against the list. It goes red on: a file not on the list, a listed file that is missing, a copy that differs from its source, a forbidden word (case-insensitive; the only exception is `son-risa/maynae` in README.md and README_ja.md), or a tracked .py. Hits show only file:line and the word. The forbidden-word list contains internal names, so it lives only here.
- `tests/test_oss_check.ts`: checks the 6 red cases and the green case on a small OSS repo made in a temporary dir.

    node vicara/oss/check_oss.mts ~/projects/maynae-oss            # check (rc 1 when red)
    node vicara/oss/check_oss.mts ~/projects/maynae-oss --write    # copy from vicara into the OSS worktree, then check (no commit)
    node --test vicara/oss/tests/test_oss_check.ts
