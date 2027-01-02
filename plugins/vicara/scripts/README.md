# ratchet/scripts

The tools ratchet reads at run time that are not hooks. **Moved here from skill-ops on 2026-09-08** (the first step of the user's decision "move everything about ratchet into ratchet").

- `handoff.mts` — writes letters (`~/handoff/*.md`), builds the doorbell text, and works out whether a letter was read. bell-guard asks for "a tail you cannot write without reading the letter" from this tool. Started with `node` (moved from the Python `handoff.py` on 2026-11-16, P4 batch 7). Tests: `../tests/test_handoff_letters.ts`
- `ci_local.mts` — the runner that runs the same stages as CI locally before a push and sets the stamp (`ci-local.json`) (started with `node`; moved from the Python `ci_local.py` on 2026-11-11). **The stages are defined in `ratchet.json` at the repo root** (`--list` shows them).
- `handoff_loader.mts` — a caller. It is handed out to the letters folder under the name `handoff.mts`. It only looks for the real tool (`handoff.mts`) in the three places below (installed plugin → development copy → its worktrees) and runs it. If it finds none, it fails with rc=2 (it does not run an old copy). The old target `handoff.py`, handed out until 2026-11-16, now fails with "real tool not found", because the real .py is gone

## Environment variables read (declarations moved from skill-ops' runtime.json)

- `HANDOFF_DIR` — where the three sessions put letters (md) (`scripts/handoff.mts`). **Default: `handoff/` under the user's home.** Replace it on another machine or in tests
- `HANDOFF_LOGS` — where session records are kept. `handoff.mts` scans it **to work out whether a letter was read**. **Default: `.claude/projects/`.** Read only
- `HANDOFF_DATE` — the date `handoff.mts new` uses in a letter's name. **Default: today.** It exists only to fix the date in tests
- `MAYNAE_PLUGIN_DIR` / `MAYNAE_REPO_DIR` / `MAYNAE_WT_DIR` — **where `scripts/handoff_loader.mts` looks for the real tool**. **Default, under the user's home: `.claude/plugins/local/vicara` → `projects/vicara` → `projects/vicara-wt/*`.** (Moved from private-skills on 2026-09-26. The old `AMATE_SKILLS_DIR` and the like are **no longer read**.) Replace them when the install location differs — **so that no fixed path is written** (`check_skill`'s ABS_PATH caught one, 2026-08-30). If nothing is found, it **does not quietly run an old version; it fails with rc=2**
- `MAYNAE_STATE_DIR` / `XDG_STATE_HOME` — where the stamp (`ci-local.json`) and ledgers are kept.
- `MAYNAE_CI_ROOT` — where the runner starts looking for `ratchet.json` (default: upward from cwd; if none, above the tool)

## Tools for growing ratchet (moved from skill-ops on 2026-09-08, step 4 of the move)

The descriptions were copied as they were in skill-ops' SKILL.md (only the paths changed to `plugins/vicara/scripts/`).
- The pre-registration conformance tool `check_prereg_conformance.py` moved, with the pre-registration documents, to son-risa/maynae-evals (private) on 2026-11-09
- `plugins/vicara/scripts/check_consolidation.mts` (started with `node`; moved from the Python `.py` on 2026-11-16, P4 batch 8) — **measures whether things that multiplied have stayed multiplied** (family N-39). It reports duplicated boilerplate between siblings and the same thing scattered under two or more names. **It does not stop anything. Its exit code is always 0** — "is it worth merging now" depends on cost and on whether the shape has settled, and **generalizing too early fixes things along the wrong axis**. → `docs/23`
- `plugins/vicara/scripts/fix_anchors.mts` (rewritten from .py on 2026-11-14) — **a tool that looks line numbers up again from anchors.** `data/*.json` cites documents in the form `docs/11:2857「機構は文を守り」`. **The anchor does not move, but the line number moves every time the document is edited** — on 2026-09-02 alone they slipped **3 times**, and each time a person recounted them. The contract tests check that "it can be matched by the anchor", but **fixing it is the machine's job**. `--check` only counts. **It stops when an anchor hits 0 lines or 2 or more lines** (the line cannot be decided). **It also stops when it has seen no reference at all** (family I-23, "0 can be read two ways"; **we actually hit this by writing the root as two levels up**). → `docs/11`
- `renumber_families.py` (a one-time migration tool that renumbered family IDs to the `group` initial plus a permanent number; on 2026-09-02 it replaced 1,077 places in 84 files) was deleted on 2026-11-14. With today's ledger it stops at "a new name collides with an old name" and can no longer run. Its contents are in the git history
- `plugins/vicara/scripts/scorecard.mts` — (2026-11-19, Exit Zero 3) **the gates' scorecard.** `sample` draws N rows per gate from the gate records with a seed fixed per gate (it does not count dispatch's duplicate rows or observe rows), `cards` makes judgment cards for owner, and `table` uses each machine's drafts and the judgments to give each gate's real-stop rate and 95% interval and compares them with the 70% line. `sample` runs on the machine that has the records; `table` runs anywhere the drafts are (so that judging can later happen where the records are collected).
- `plugins/vicara/scripts/behavior_mutation.mts` — **the mutation tests for manners and bodies.** It takes one paragraph out of the text, runs the scenes in `plugins/vicara/behavior/` through `claude -p` on the subscription login, and compares pass rates. `ties` in a spec bind a promise to its scenes and to the lines that state it; `summary <spec>` says for each promise whether taking those lines out turns its scenes red, or that this has not been measured for the current text and model version (2026-12-24). When promises share a scene, a tie can name the judge's `label` for its own promise; then only failures with that label count, so one promise that always fails does not hide the others (2027-01-01). A promise whose lines made no difference keeps its place in the ledger and gets a `line_effect` mark: a candidate for removal, not leave to remove it — measure again with more runs and ask the owner first. The model is asked for by its full id, not the alias, and recorded runs are matched by the id that answered, whichever name called it (2027-01-02). `night` takes the text that changed last first (by its newest commit), because a small nightly cap takes weeks to go round and a changed text has no record yet (2027-01-02). It uses tokens, so CI does not run it; CI checks only that each tie reaches its scene and its lines
- `plugins/vicara/scripts/precheck.mts` — (2026-12-24) **the short checks before the local CI, every red at once.** It runs the command stages of `ratchet.json` and every `test_*` file side by side, does not stop at the first red, and lists all of them at the end. A red is run again alone; one that is green alone is named, not counted. The contract run, the stages that are not a command (the mutation test and others) and files slower than `--max-sec` in the last record are not run and are named, so a green here is not a green CI. (2026-12-29) It also runs the CI steps that use req-tools (does the ledger follow the code, are the requirement tables whole), read from the workflow, so commit first. It also holds the names the tests printed against the targets, the promises and `test_binds.json`, and lists what does not match; (2027-01-02) a name that does not match, or a ledger it could not read, is red. Run it before `ci_local.mts`; it writes no stamp
- `plugins/vicara/scripts/typed_count.mts` — (2026-12-25) **how often a form of command was typed.** A reviewer who finds a way around a gate counts it here before weighing it: `node typed_count.mts <forms.json> --host <ssh name>`. It counts the Bash calls of the last 28 days in the conversation records, on this machine and on the ones named with `--host`, and tells a typed command from one that is only inside quotes or a heredoc. When it could not count, it ends with rc 2 instead of saying 0. It writes nothing to the records and never prints a command
- `plugins/vicara/scripts/weekly_parts.mts` — (2026-12-24) **the weekly table of the parts.** From the gate ledger and the conversation records on this machine it counts what each gate, manner and body cost in a week and what the same body did right after each stop. Since 2026-12-25 it opens with signals measured the same way every week: how often the person asked how it was going, how often their word was a permission and how long it had been waited for, how often a reply ended in a question, and how often a tool gave an error or was stopped. Those are matched by words, so read the direction, not the size; what was found after a merge is not counted yet. It lists retirement candidates only among the gates that correct a habit (kind B in `data/gate_kinds.json`); gates that guard a step that cannot be undone wait for a replay of past accidents. It calls no model and decides nothing. `node plugins/vicara/scripts/weekly_parts.mts` counts the last full week
- `plugins/vicara/scripts/failure_weekly.mts` — (2026-12-27) **the weekly list of failures.** It picks up the "Errors and fixes" lines of a week's compaction summaries on this machine, has a light model sort them into the families and the candidates, and lists what came up twice or more with no place in either, with the boxes and knobs to look at. The model only names; the script counts. When answers are missing it prints no list and exits non-zero. `--dry 1` counts the lines without calling a model. `--daily <folder>` makes the list every day for the last 7 days: answers are kept in the folder and only new lines are asked for, the commands stopped by an unmatched `*`, the stops by all gates and the files named with a literal `*` or `?` come first, and the list says when it has settled enough to go back to once a week. The list stays on the machine and decides nothing. `--second <the --json file>` is the second reading: it has the model read up to 10 lines of each group that came up twice or more with no place, says which fit a name after all, and proposes only the new forms seen 4 times or more; it changes no roster, and adding a candidate stays a pull request.
- `plugins/vicara/scripts/split_log.mts` — (rewritten from `split_log.py` to TypeScript on 2026-11-12; run with `node`) **a tool that cuts the journal out of the ledger documents.** It looks at **two levels: chapters (`## ` and underlined numbered chapters) and sections (`### `)**, and moves **only the body** of those whose heading has a date or a letter into `NNa_..._log.md`. **The heading stays in the original** — so references to section numbers such as `§2.5` stay alive (references naming a document and a section together: **95** across the 164 files scanned).
  **Before using it, check the full count of chapters it picked up against the table of contents.** On 2026-09-03 we used it without checking, it failed to see `2. 経験の回し方` (**a full stop after the number**) as a chapter, and **swallowed the whole chapter as body text of the chapter before** (found when the contract tests failed).
  **The date is a stand-in for "is this journal".** On the same day, **two pieces of ledger content** placed under dated sections **were carried away** and checks failed (the markers `族の行 **31行**` and `fail-closed 現況:`). **We noticed only because the checks read those lines.** → **After cutting, always run the contract tests.**
- `plugins/vicara/scripts/check_wiring.mts` (started with `node`; moved from the Python `.py` on 2026-11-16, P4 batch 8) — **does each declared tool actually write rows to the ledger?** **Found by an independent review** (2026-09-03) — `pr-guard` (the review gate) **had not run for 3 days, the last time being 2026-08-31T08:24**. The running copy (`installLocation`) **pointed at the repository's worktree itself**, and **a `git checkout` there rewrites the live wiring**. That tree was on a branch from before `pr-guard.py` went in. **Meanwhile PR #257 was created and merged without passing the gate** — **the record was there, but the gate did not read it**.
  **Silence can be read two ways** (family I-23), so **tell them apart by whether the file exists** — in practice, of the 3 silent ones **only `pr-guard` was missing from the wiring**; `payload-guard` and `review-recorder` **were there but wrote nothing** (their events did not happen).
  **Limit**: it can only see "**is the wiring right now**"; **it cannot see whether it was off in the past**. Run right after a fix, it reports "0". **An accident can only be read from the ledger's "day it stopped".**
- Registration 22's tool `replay_transcripts.py` also moved to maynae-evals on the same day
- `plugins/vicara/scripts/evidence_map.mts` — **builds the table of numbers and their sources** (docs/13). Rewritten from .py on 2026-11-14 (P4)

## Tools that check and measure skills (the skill `ratchet-tools` until 2026-12-24)

After adding or revising a skill, run `node plugins/vicara/scripts/check_skill.mts --all <skills_root>` and `--self-check` (the mapping between the rules and the checker). After adding a runtime, run `node plugins/vicara/scripts/check_platforms.mts`. The rules are in `plugins/vicara/docs/00_authoring.md`.

### Tools

| Tool | Role |
|---|---|
| `check_skill.mts` | **Distributability check** (binaries, personal information, reference consistency). `--platform <name>` adds runtime-specific findings |
| `check_platforms.mts` | **Whether analysis passes on every declared runtime**. Checks by running through `analyze_weekly` |
| `analyze_weekly.mts` | **Weekly aggregation** (usage log → summary) |
| `import_usage.mts` | Imports usage records taken out of a runtime |
| `preflight.mts` | Before running, checks that the declared environment variables are all set |
| `check_prs.mts` | Finds PRs shown as "merged" that are not actually in main |


| Tool | What it does |
|---|---|
| `log_usage.mts` | **Appends to the self-reported log** (jsonl). Does not write without `SKILL_OPS_DATA`, but **prints one line saying it did not write** |
| `cc_logs.mts` | **Measures and extracts the records Claude Code leaves, per location** (survey / fields / extract / skills). **Measure "what is where" before the extractor** |
| `update_claude_md.mts` | Replaces the `SKILL_STATS` section of `CLAUDE.md` |
| `new_skill.mts` | **Expands the template and checks it on the spot** (uses `../templates/skill/`, then runs `check_skill.mts`) |
| `adapters/claude_code.mts` | Converts Claude Code usage records to the `usage_log` format. **Also reports the items it cannot produce**. Reads `../platform/claude-code.json` from the plugin |
| `adapters/claude_code_sessions.mts` | [Claude Code only] Detailed extraction from session logs |

### Templates

| Location | Contents |
|---|---|
| `../templates/skill/SKILL.md.tpl` | The template for a new skill. **Not stored under the name `SKILL.md`** (it would be picked up as a nested skill; `docs/00`) |
| `../templates/weekly_report.md.tpl` | The weekly report template |
| `../templates/scheduled_task.json` | The template for `scheduled_task` settings |

### Data

| Location | Contents |
|---|---|
| `../platform/*.json` | **Properties per runtime** (`claude-code` / `qm`). **Kept as data. Do not write branches into the tools** |
| `../schema/summary.schema.json` | **The shape of the analysis output**. A contract with the display side. `analyze_weekly` validates against it before writing |

### Exit codes of the checks

```
0  no WARN and no FAIL
1  there is a FAIL
2  argument error (**not a check result**)
3  WARN only
```

**Do not mix `2` with check results.** `../tests/test_exit_codes.ts` fixes this contract.
