---
name: review-checklist
description: >-
  A checklist for reviewing a PR as a fresh subagent: the 13 most-missed forms from past review records, each with what to look for, a real case and a quick check, plus choosing depth by risk. Use before starting a review and before writing a review request.
egress: none   # nothing leaves; reads the diff under review, this skill and, for a way around a gate, the conversation records on the owner's own machines
purpose: pass the forms of oversight that a long-running reviewer remembered on to reviewers that start fresh every time
goals:
  - for a PR touching a gate's core, apply all 13 forms and check by actually running them in a copy
  - for a documents-only PR, do a light check and spend little
  - for each finding, write how it was checked (ran it / only read it)
constraints: []   # no constraints imposed from outside
---

# Review checklist

This skill is the checklist the reviewing agent reads every time.
A long-running reviewer session used to remember the forms of oversight, but subagents start fresh every time.
So the forms that came up again and again in the review records are written out here.

How it was counted: of `~/.local/state/peer-review/review/*.json` on this Mac and on amate, the 323 records from 2026-10-06 on were read,
and the 244 `findings` were sorted, one category each (sorted by one person; not cross-checked with another reader).
The `note` of records without a `findings` field is not counted. Reviews of PRs in other repos are included.

Reply in the language the person writes in, not the language of tool output or notices.

## 1. Choose the depth by risk

| What the PR touches | Depth | Reviewing agents (per PR round) |
|---|---|---|
| A gate's core: `plugins/vicara/hooks/*.py`, `plugins/vicara/hooks/lib/*`, `packages/core/src/*-gate.ts`, the promise, anchor and analogy ledgers | Apply **all forms**. In a copy (a clone in scratchpad), actually pass the forms that should stop and the forms that should pass to the gate | 2–3 |
| Code that is not a gate's core (tools, utilities, tests only) | Apply 1–5 and 9. Run in a copy only where it looks suspicious | 1 |
| Documents only (README, TODO, design docs, SKILL.md) | Light: only 9 (stale numbers and names) and 10 (mistaken basis). Do not run anything | 1 |

Each finding must say whether it was checked by running or only by reading.

The agent count is the number of review tasks started in one PR round (2026-10-22, requested by amate and approved by the user).
When started as a gatekeeper-and-reviewer pair (peer), each task still gets 2 agents as now, so count this number as lenses (viewpoints) or assigned scopes.
If you want a second task for a PR that does not touch a gate's core, narrow the files assigned, or carry only the places with findings to the next round.

### Split a gate's review by direction

For a PR that touches a gate's core, give 2 of its agents one proposition each, in two directions (2026-11-20).
These are plain reviewing agents started on their own, not a gatekeeper-and-reviewer pair. If a third agent is started, give it another lens or scope.

- **Safety**: "after this change, no sequence of inputs lets through what the gate should stop". The agent looks for a counterexample with its steps.
- **Overstopping**: "no legitimate operation that passed before this change (the user's, another session's, the everyday flow of merge, pull, checkout and rebase) stops after it". The agent looks for one with its steps, and says why each rescuing branch does not apply.

Each agent writes its findings with severity, lines, steps and a fix, and ends with the lines of attack where it found no counterexample, even when other lines did find one (for example: "Tried, no counterexample: a commit after `cd` into a path with a space"). Without that list, the reader cannot tell what was tried from what was missed.
Known limits written in the code's comments are outside the proposition; say so in the request.
In the background of the request, describe only what is in the diff under review, not later commits (an agent then reports the mismatch instead of reviewing).

Why (one diff, each flow run once; a first measurement, not yet a general rule): on the same diff, amate's flow (15 agents: 8 gatekeepers, 4 peers, 3 clusterers; about 710k tokens) found 2 holes, one per direction.
Two agents split by direction (about 174k tokens) found both of them and one more on the safety side. One agent without the split (about 78k tokens) found one of them.
On the next PR, the overstopping agent found that the first fix stopped the everyday pull after a merge.

### Weigh a way around a gate by whether it was typed

For a finding that a gate lets a form of command through, set its `kind` from the count, not from how clever the form is (added 2026-12-25, the owner's decision).

- **Count before you weigh**: put the form in a file (`name`, `re`, `example`) and run `node plugins/vicara/scripts/typed_count.mts <forms.json> --host <the other machine's ssh name>` for every machine that keeps conversation records. Write the count, the days and the machines in `evidence`.
- **Set the kind by this table**; the first row that fits decides.

| The form that gets through | `kind` |
|---|---|
| It was typed at least once | `repair`: not merged until fixed |
| Never typed, but the step cannot be undone (a forced merge into the main line, deleting records, sending a secret or something private outside) | `repair` |
| Not counted, or the count ended with rc 2 | `repair` |
| Never typed, and the step can be redone | `insurance`: kept in the record; fixing it is optional and does not hold the merge |

- A form found only inside quotes is not yet "never typed": open every record the tool names. If it was handed to a shell as a command (`bash -c`, `eval`, ssh, a heredoc into `bash`) or was itself run with a part of it quoted, it was typed. If any of the records was not opened, it is "not counted".
- The table is only for ways through. A legitimate operation that a gate stops, and a defect that is not a form of command, are weighed as before.

Why: of 18 forms that past reviews had found, 13 were never typed in 28 days on this Mac (69,547 commands). A count from one machine is not enough: a forced merge had 0 there and 2 on the other machine.

### The form of the request

The form the writer of the request follows. For reviews of changes started as a gatekeeper-and-reviewer pair (peer), rule 12 of peer-guard enforces it by machine.

- On a `FIRST: <file>, <file>` line, write 1–10 files the agent looks at first, as paths only.
- Do not paste the whole diff. Pass `git diff --stat` and the path of a file the diff was written to.
- Keep the request within 4000 characters. Put materials in files and write their paths.

Before putting a question to the gatekeeper and reviewers:

- **If checking a fact settles the question, call the replicator directly**, not the gatekeeper. If you are unsure, put it to the gatekeeper once per task text; when it passes, launch 2 reviewers.
- **Write your own answer to the question in a separate file first**, and pass it to the gatekeeper outside the markers. If you cannot answer, write "cannot write".
- Pass the gatekeeper the full task text, not a summary. Do not tell it your view, the history, or the answer you expect.
- Keep these out of the task text: your conclusion stated in the narrative, only some of the possible answers, a premise in a heading ("Why it needs deciding"), and claims you did not check.
- Keep one sentence saying that "cannot decide" is an accepted verdict.
- Give each reviewer and the replicator only the task text and where the materials are, not what others said or your view. Do not tell the replicator what the dispute is.
- Launch the reviewers at the same time. One started after you have read the other's result is no longer independent.
- Do not have the replicator check the gatekeeper's verdict. Open the line it cites yourself.
- What the reviewers return are candidates, and the report to a person calls them that ("3 candidates, not reproduced yet"), not confirmed problems. Have them reproduced, then let a person judge.

### Before asking for the review of a guard

For a PR that changes code that stops, hides or allows something (a gate, the masking of secrets, the decision whether a command may run), the writer of the PR does this before asking for the review (added 2026-12-25, the owner's decision).

- **Compare the two versions first**: pass the same inputs that should be stopped or masked to the version before the change (main) and to the branch. Take them from the tests, the past findings and the forms the change touches.
- **List what now gets through**: write in the request every input that was stopped or masked before and is not any more, with the reason if it is meant. Fix the ones that are not meant before asking.
- **Write how many inputs were compared**, also when nothing changed. "No difference" without a count does not say whether anything was compared.

Why: of 19 findings of the week to 2026-12-24 about a fix that opened a new defect, 13 were a guard that let through what it used to stop or mask. Reviewers found most of them by comparing the two versions, one round later than the writer could have.

## 2. Checklist (most frequent first)

### 1. Silently skipping errors (46)
- **Look for**: places that return `continue`, `[]`, 0 items or green, instead of an error, for ill-formed input, missing fields or unknown values.
- **Real case**: `plain-cards.ts` silently skipped a judgment whose `answer` was misspelled `anwser`, giving rc 0 and correct 0/0.
- **Check**: pass a misspelled field, `null`, an array instead of a string, and empty, one at a time, and see whether the exit code and counts say "error".

### 2. Tests stay green with the fix removed (32)
- **Look for**: places where removing an added condition or field turns neither the contract tests nor the targets red; test material so skewed it never goes through the fix's branch.
- **Real case**: removing `r.returncode != 0 or` from `peer-guard.py` still gave contract tests 1861/0 (the core whose test fails had empty stdout and was caught by another condition).
- **Check**: in a copy, remove the fixed lines one at a time (`if False:` etc.), run the contract tests or the related tests, and see whether they go red.

### 3. Missed checks of permission and scope (30)
- **Look for**: places that pass without checking whose token it is, whether that person is still there, or which scope the resource is in; places where the reading entry and writing entry check differently.
- **Real case**: even after sharing was revoked, a public space fell back to "anyone can read" and the push went through.
- **Check**: hit the same entry once each as a person without permission, a person who left, and with an id from another scope.

### 4. Falling to the passing side when broken (29)
- **Look for**: places that pass (rc 0, green) instead of stopping when the core is missing, times out, crashes, is unreadable or empty.
- **Real case**: `pr-guard.py` waited 20 seconds while `dispatch.py` cut it at 10 seconds and treated it as "do not stop", so with a slow core a merge that should have stopped went through.
- **Check**: make copies where the core is deleted, delayed or exits with rc 1, and see whether the gate stops (and what is left in the ledger).

### 5. Races between checking and writing (24)
- **Look for**: reading outside the lock and writing inside it; the other side can change between check and write; deadlines counted by the wall clock.
- **Real case**: the GET that checked a schedule and the PATCH that fixed it were separate requests, and the PATCH had no `If-Match`.
- **Check**: write one sequence of "change the other side right after checking", and see whether a lock and version check closes it.

### 6. Misreading shell commands (18)
- **Look for**: in gates that read command strings, misreading `cd -`, `( … )`, `\'`, `$'…'`, heredoc bodies, `env -u X bash`, variables or symlinks.
- **Real case**: `branch-guard.py` read the `\'` in `echo it\'s; cd M && git commit` as the start of a quote, and let a commit to main through.
- **Check**: pass each of the forms above to both the main and branch versions of the gate, and line up the verdicts (see whether it got worse than main).

### 7. Gaps in word lists and regular expressions (18)
- **Look for**: places that pick commands or words from a list of names; regular expressions not anchored to the line start, or anchored too tightly; words that contain other words (e.g. Japanese 見込み "estimate" inside 見込み違い "misjudgment").
- **Real case**: the list of search commands in `hearsay-guard.py` lacked `ps`, `git rev-list` and `gh api`, so asserting "0 items" over cut output went through.
- **Check**: make 3 rewordings not in the list and pass them. For regular expressions, try matching and non-matching forms with `node -e` or `python3 -c`.

### 8. Other paths to the same thing (16)
- **Look for**: places that compare paths or names as strings: symlinks, `/tmp` vs `/private/tmp`, case, `..`, guessing short ref names, pathspec globs.
- **Real case**: `analogy-gate.ts` let a write through when the ledger was written via a `/private/tmp/…` path, not recognizing it as the ledger (it was registered as `/tmp/…`).
- **Check**: read whether the path is resolved to the real path before comparing. In a copy, write to the same file via another path.

### 9. Stale documents and numbers (17)
- **Look for**: agent counts, budget line counts, promise texts, comments and README tables that have not caught up with the code change; conflict markers left by a rebase.
- **Look for, in text people see**: a promise's text or the code's behavior changed, but the words a screen or a tool shows (error messages, `--help`, guidance) still state the old behavior.
- **Real case**: the agents were made 6, but `plugin.json` and the README still said "5 agents".
- **Check**: pull every changed name and number with `git grep -n`. Look for conflict markers with `git grep -n '^<<<<<<<\|^>>>>>>>'`.
- **Check, in text people see**: for each promise whose text changed in the diff (or each behavior that changed), pull the user-visible words in that area with `git grep -n`, outside the diff too, and read whether they match the new behavior. No machine check sees this: nothing ties the words to the promise.

### 10. Mistaken basis (7)
- **Look for**: whether a matching value is a coincidence, whether the denominator mixes two kinds, whether the source shows through.
- **Real case**: exit code 231 was not ABCODE 999 but the low 8 bits of the 999 returned by a local stand-in part (the values matching was a coincidence).
- **Check**: trace one number back to which file and which line it came from.

### 11. Behavior that changes with the environment (4)
- **Look for**: places whose result changes with git hooks, `GIT_*` environment variables, or the bash version (3.2 on macOS vs 5.x in CI).
- **Real case**: in an empty location, macOS bash 3.2 gave rc 0 and CI bash 5.2 gave rc 1.
- **Check**: write out the local and CI versions, and read the lines where the difference matters (`set -u`, trap, pathspec).

### 12. One name used for two roles (1, missed today)
- **Look for**: places within one function where the same variable name is reassigned with a different meaning.
- **Real case**: the write-target part used `sub` both for a subshell stack (a list) and for a git subcommand name (a string), and `git … && (…)` raised AttributeError. run-guard stopped every command as "crashed" (found after the merge, fixed in 805dbd6).
- **Check**: in the changed function, pull `grep -n '\b<name> *=' <file>` per variable and see whether the assigned types agree. Include lines outside the diff.

### 13. A red from outside the promise's clause (8, added 2026-11-06)
- **Look for**: a mutation (or a "fails without the fix" claim) whose red test fails at a setup step, a precondition assert, a crash such as a TypeError, or an assert that checks a different promise, instead of at the assert that checks the clause the promise states. Also tests listed in `expect_red` that turn red only because a shared helper broke.
- **Real case**: in amate #391, 6 of 31 mutations were red for the wrong reason: setup got 403 and `reg.pack.id` threw a TypeError before the import assert ran; one test failed at a PUT 200 precondition one line before the clause's assert; two were red at asserts belonging to other promises. Closing it took 3 review rounds.
- **Check**: for each red, open the TAP block (or the contract test's ✗ line) and find the first failing assert. Ask whether that line checks the sentence of the promise the mutation names. If it fails earlier (setup, precondition, crash) or checks another promise, do not count it as red for that promise.
- How it was counted: amate #391's 6 findings (rounds 1 and 2), plus 2 found on this Mac by searching the 996 review records for wordings ("別の理由で", "巻き添えで赤"; 2026-09-13 and 09-15). Not counted with the method of the other 12 (one category per finding over 323 records); records worded differently were not found by this search.

## 3. Checks common to every form
- Pass the same input to both the main and branch versions of the gate, and line up the verdicts (where it got worse than main is the center of a finding).
- Make the copy as a clone in scratchpad. Do not rewrite a tree during a run.
- Write "only read" for findings not checked by actually running.
- **Was the owner asked?** List from the diff every change that a person using the system can see (a screen, a message, a price, a default, an API's answer). For each one, look in the PR's description for the day the owner was asked and the answer, or for the reason it did not need asking (such as a typo fixed with the meaning unchanged). If neither is there, write a finding of kind `repair` (added 2026-12-26: no machine enforces the order of the steps, so the review looks at it).
- Put every problem in the record's `findings`, one entry each (id, file, find, kind, evidence), not in the sentence of `note`. The round counter reads only `findings`; a problem left in `note` counts as "0 findings" and the loop closes with it unfixed (added 2026-12-04: amate #488's round 1 had 4 problems in `note` only).
- Round 1 needs `scope` (the files read, and who can make the input by what path). After writing, run `node packages/core/bin/review-rounds.ts --check <record>` and see rc 0 (added 2026-12-04: the same record had no `scope`, so round 2 could not start).
- If the same file gets the same kind of finding from different lenses in two rounds in a row, decide first where the one canonical place for that rule is, and write it in the task text, before fixing (added 2026-12-02: in another repository, findings in rounds 2 to 5 were all "where to write the condition for an exception"; once the place was decided as one, round 6 closed).
- From round 4, before fixing, run `node packages/core/bin/review-rounds.ts --key <the last round's record key>`. If it lists files that kept drawing findings, have an agent launched with `model: "fable"` count the kinds of findings in those files across the rounds, and paste its table into the gatekeeper's task text under a line `REPEATS:` (added 2026-12-07, amate's request: AMATE #502 went 9 rounds and one family of findings was in every round; nobody stopped to ask whether the approach was wrong. The table comes from the records, not from the author, so it works even when the author does not admit the approach is wrong. For one week only counted from the transcripts, not stopped).
