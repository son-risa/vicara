# 38: **git operations for skill-improvement tasks**(2026-09-04)

git operations for qm and the old skills repo —— the order of review, local CI, Actions and PR, and how to fix the tools' clauses. 2026-09-04.

**This document was written on the qm side (qm is an internal system).** The `#NN` in the text are qm PR numbers and do not exist in this tree. The old skills repo PRs are written as `#25N` to keep them apart. The original was the qm artifact 「スキル改善タスクでの git 運用」 ("git operations for skill-improvement tasks"), placed here on the user's instruction (2026-09-04).

## 1. First: the tool was the one that was wrong

> I remember that "stop PRs of things that have not been reviewed" was to prevent re-runs: CI on a PR takes time, and running it at the same time as the review means running it again.

[Measured] At first this section copied pr-guard's docstring and said "the reason is the merge button. The CI cost belongs to push-guard. The memory is mixed up." **That was wrong; the memory was more correct than the tool.** On the user's pointer, I re-read the records of that time.

```
#18 (08-27)   "Fixing the **12** found by an after-the-fact review of PR #17. All 5 were made by PR #17"
#20 (08-28)   An independent review of #19's subject (credential broker), **10 rounds**. 1 of them security
              (a request without permission could write a line into someone else's record)
#22 (08-30)   The operating-rule PR. **"The original wording was wrong.** 'When CI turns green the button appears and is pressed'
              holds for **only 1 of 4**. 2 were pressed without waiting for green (**37 seconds before** / **151 minutes before, FAILURE**)"
              → rule: "A draft PR as soon as the branch is pushed. Ready only after the review converges and **the checks finish**"
pr-guard.py   the docstring **still says the button**. The words "redo" and "cost": 0 hits
```

The harm is **the cost of redoing**. If an after-the-fact review is run on content that landed before review, fix → review → (contract, mutation) → CI has to be run **once more after landing**. #18 and #20 are real cases of this, and #19 additionally created **a stretch of time when a security hole was on the mainline**. The button is **only one** of the paths that cause that harm, and #22 measured this at the time and withdrew it.

So **the family's name is not "press when the button appears" but 「後の門が、前の門の完了を待たずに動く」 ("a later gate runs without waiting for an earlier gate to finish")**, and the harm is the cost of redoing (and what rides on the mainline in the meantime). **pr-guard's docstring kept, for 4 days, the diagnosis that the rule PR had withdrawn** —— a real case of the family the layer README named 「取り下げた主張が本文に生き残る」 ("a withdrawn claim survives in the text"), found not in a PR body but in **a tool's clause**. I add it as the 8th row of the table in section 9.

[Measured] push-guard's "CI piles up" (line 183: 6 pushes, 6 runs / line 416: 5–6 minutes) is **a different path in a different tool**. It watches the same harm (machine time) from the push side. Keeping them separate does not change, but **the axis that separates them is not "human behavior vs machine cost" but "which gate waits for which gate"** (I fixed section 5).

[Measured] One more. "Contract and mutation tests are not run in Actions" is also wrong. The old skills repo's `check-skills.yml` **runs the contract tests in Actions on every PR.** Only mutation testing is skipped, and even that hits everything on the nightly cron, a push to main, and `workflow_dispatch` with `mutations: true`.

## 2. The gates that exist now, and their order

[Measured] There are 4 tools, each looking at a different condition at a different point.

| Tool         | When              | Condition to stop                                          | Reason (the tool's own description) |
|---|---|---|---|
| branch-guard | before push       | piling onto and pushing a merged branch                    | fixes after the merge do not reach main (3 of 100 branches) |
| push-guard   | before push       | local CI not performed / merged branch / CI running        | CI piles up (6 runs × 5–6 minutes). Each failure makes the user wait |
| pr-guard     | before PR         | no **review record** for that content                      | landing before review and **redoing afterwards** (#18: 12 items, #20: 10 rounds) |
| run-guard    | while measuring   | moving the instrument's tree while a measurement runs      | ✗2 from edits during a run (2026-08-23) |

Lined up, **the current flow is this** (a skeleton shared by both repos; the difference is the content and cost of CI).

```
local CI (ci_local / check-all) → record → **review** → record → push (branch/push-guard)
  → PR (pr-guard) → **Actions runs on pull_request** → green → a person merges
```

### Cost (per run)

| What                                   | Where     | Cost                                       | Source |
|---|---|---|---|
| qm CI (16 jobs)                        | Actions   | **73 runner minutes** / 10 minutes wall clock | [Measured] the run of #52 |
| The old skills repo CI (no mutation)          | Actions   | about 5 minutes                            | [Hearsay] push-guard's description |
| The old skills repo mutation, 106–119 items   | local     | 27 minutes (1,623 seconds) – 1.5 hours     | [Hearsay] what skill / codereview reported |
| same, mutation in Actions              | Actions   | 16 min 53 s (whole run 17 min 09 s)        | [Hearsay] note in the yml (2026-08-27) |
| qm's layer gates only                  | Actions   | 77 seconds – 2 min 12 s                    | [Measured] #52 |

> Actions minutes are billed for private repos (the part over the monthly free allowance; the allowance depends on the plan). This is outside knowledge; I **did not look at** this repo's remaining allowance.

## 3. What mutation testing targets —— your understanding is right

> Contract and mutation tests are for the tactics of ratchet / skill-ops, not for qm's source. Is it right that mutation testing over a whole large codebase is not worth the cost?

[Measured] The targets in `mutations.json` are **123 items in 32 files** (full count at 707a6d7; by top folder: hooks/ 81, evals/ 12, ops/skill-ops data/scripts/docs 15, tests 13, check_wiring 2). **Not one is qm source.** "Not applied to a whole large codebase" is exactly right. But it is not "all guards / hooks": **ledgers (`data/*.json`), `docs/11` and the contract tests are targets too** —— all inside the old skills repo, 0 in qm.

The reason is also right, but it is not only cost. **Mutation testing is a tool that measures "whether the tests work as tests".** A tool (guard) outputs 1 bit, "stop / pass", so for each mutation "does the test that should turn red turn red" can be defined clearly. With drawing code like qm's web-ui, many mutations do not reduce to 1 bit of "right / wrong" in a test; **before cost, the way targets are set is different.**

What does the same job on the qm side is the manual mutation done many times in today's PRs: **"undo one fix and watch the gate fail"** (3 paths in #47, 4 faces in #49, 4 faces in #51, a negative control in #52). [Proposal] It is worth mechanizing this **only for the layer gates** (the 49 layer tests are tests of tools, so targets can be set). It is not extended to the whole qm codebase.

## 4. Can contract and mutation tests run in Actions?

[Measured] **The contract tests already run.** Mutation testing can run, with conditions. The constraints readable from the notes in the yml:

- **Time**: mutation is 98% of the whole (16 min 53 s / 17 min 09 s). Running it on every PR makes each run 17 minutes.
- **Narrowing to the diff** (`MAYNAE_MUT_SINCE`) exists, but **a PR that touches the checking machinery falls back to all items** (that actually happened in #232). The more a PR fixes the tools, the less the narrowing helps.
- **Difference between local and Actions**: CI can fail even when all 20 stages of ci_local are green (2026-08-24). Conversely, as with today's `__pycache__` case, **a local run gets dirtied by another session's import**. The Actions runner is fresh each time, so it has no such dirt.
- **trigger**: `pull_request` needs a PR. pr-guard stops PRs before review, so **if you want to check in Actions before review, `workflow_dispatch` is the only way** (used today in #52).

Conclusion: **it can run. But the right place is not "every PR" but "nightly, main, and explicit dispatch", and that is already how it is.** If anything changes, it is the next section's "who can trigger a dispatch, and when".

## 5. Redesign —— lining up the 4 gates with 3 questions

[Proposal] The current tools were born in the form "one per accident that happened" (which is itself a right way to be born). Rearranged, **what we want to protect folds into 3**.

- **Question A** — **order** —— are later gates (PR, Actions, merge) being moved before the review converges? (pr-guard)
- **Question B** — **machine cost** —— before triggering Actions once, was the same thing passed locally? (push-guard's `unchecked`)
- **Question C** — **consistency of history** —— is the branch being pushed to or piled onto alive? (branch-guard, push-guard's `merged_branch`)

run-guard is "do not move the instrument while measuring", an axis separate from these 3 (mutual exclusion in time). It stays as is.

### The proposed flow

```
① local CI      ci_local (contract, mutation on the diff) / check-all (layer gates)   ← record for question B
② review        a body in another context reads it and leaves a record                 ← record for question A
③ push          branch-guard + push-guard (record ①, live branch)                       ← questions B, C
④ **Actions**      **once on pull_request**. dispatch only for "changes that can be checked only in Actions"
⑤ PR           pr-guard (record ②). **Design it so the button does not appear before ④ is green**
⑥ merge         a person. **Make ④'s check required with branch protection**
```

What differs from the current flow is **the relation between ④ and ⑤**.

> **Use Actions only on "content whose review is finished".** One pull_request run, that is all. dispatch is the exception, and **dispatch also gets the same "is there a review record" as pr-guard.** Today in #52 I ran dispatch twice, which was justified because the PR changed the CI workflow itself, but **no tool stops that now, and it can be triggered at 73 runner minutes × as many times as you like.**

With this, "do not run CI blindly" is guaranteed by a tool. The cost ceiling is **1 Actions run per PR (+ 1 per fix)**, and the number of fixes is held down by push-guard's `unchecked` (pass locally before pushing).

### The shape of 「レビューを通さないと CI は実施しない」 ("no CI without passing review")

This is your proposal itself. But **split it into 2 tiers.**

- **Local CI** comes **before** review, to hand the reviewing body "content that passes". It is free, so no gate is needed here.
- **Actions** comes **after** review. The reasons are cost, and **if the review produces fixes, the Actions run is wasted** (the reason in your memory belongs **here**, not on pr-guard).

The current pr-guard looks at this at the point of "opening the PR". As long as Actions is started by pull_request, pr-guard doubles as the gate that "triggers Actions only after review".

**This section's original conclusion, "the only thing missing is the `workflow_dispatch` path", was overwritten by the two-tier decision in section 7** (it is a real case of the family this document itself deals with, 「取り下げた設計が同じ文書に残る」 ("a withdrawn design stays in the same document"), so it is kept as a correction, not deleted). In the two-tier setup we want light jobs to run on draft PRs, so **`gh pr create --draft` must pass without a record**. So the gate moves from "the time of creation" to **the time of ready / merge** (section 7), and the record gate for `workflow_dispatch` is needed **in addition**. The form that looks only at create is not taken.

## 6. The wording of the tools' clauses —— what changes where

[Proposal] 4 places change. **1 re-attached reason, 1 addition, 1 number update, 1 setting.**

| Tool                    | Now                                      | Change |
|---|---|---|
| pr-guard                | reason: the button (a diagnosis #22 **withdrew**) | Align the docstring's "why it is needed" with #22's rule: the harm is **the cost of redoing**, the mechanism is "a later gate does not wait for an earlier gate to finish", and the button is one of its paths. **It is a skill tool, so it is skill's job**. No hurry |
| pr-guard (a new branch) | looks only at `gh pr create`             | **Also look at `gh workflow run` with the same record** (deny `dispatch_unreviewed`). The escape hatch is spelled the same as `allow NOREVIEW`, and `dispatch` is left in the ledger |
| push-guard              | "CI is 5–6 minutes" (the old skills repo's number) | Hold a number per repo. qm is **73 runner minutes / 10 minutes**. **Do not make the number a constant; take it from recent runs** (the layer README's "a sentence that never moves stops being read") |
| branch protection       | none on the v1 branch (404)                 | Not a tool but **a setting**. Make Layer gates and Core required. Without it, it stays "a gate that does not stop even when it fails" |

Not changed: branch-guard, run-guard, where the old skills repo's mutation lives (nightly). [2026-09-09 update] **Where mutation lives changed to "a weekly cron and explicit manual runs"** (also removed from `push`). Because the allowance ran out. The user's decision.

### discard-guard, and the outside of the tools

[Measured] Today, measuring 4 ways, I found the hole that **it goes silent when cd / -C points at another tree**, and it went on skill's TODO. This is none of the 3 questions above but **the family 「器が違う場所を見る」 ("the tool looks at a different place")** (the same as `fix-shell-forms`, which skill is fixing today). It is a hole in the tool, not a change in a clause's wording. Handled separately.

## 7. The agreed rule (09-04 afternoon), and the gates it makes us fix

[Measured] Actions up to September 4: qm **82 runs / 3,314 runner minutes** (40 minutes per run; 73 minutes if all 16 jobs), the old skills repo 16 runs / 376 minutes. The Budget is **$40/month, Stop usage = Yes, $8.33 spent** (in 4 days; at this pace it stops around the 19th). The late-August "does not start" was the shape when the budget was $0 [2026-09-09 measured] **forecast around the 19th → actually stopped at 09-09 13:08 JST** (PR #298's jobs did not start). **5 days early** —— because 38 `push` (merge) runs happened after 09-04, at 86 minutes each. The user raised the Budget from $40 → $60 and it recovered.

**Rule (agreed with the user)**: locally, only "affected tests + lint". Actions does the full count and mutation. Actions is narrowed —— draft PRs get only light jobs, ready gets everything / old runs on the same branch are cancelled / mutation on PRs is diff-only, full count nightly. [2026-09-09 measured] **2 of the 3 narrowings have no implementation** —— `check-skills.yml` has **0 lines** of `concurrency:`, **0 lines** of `draft`, **0 lines** of `if:` (matched over the whole file; pointed out by an independent review). **The rule stayed as text that reads as "it is so".** The effect is small (a PR run is 1.4 minutes), but the shape is N-84. [2026-09-09 update] **The full count is only "a weekly cron (`0 18 * * 0`) and manual runs with `mutations: true`".** **It was also removed from `push` (merges to main)** —— measured, `push` took 85% of Actions (3,306 minutes in 6 days), and **the allowance ran out and jobs stopped starting** (09-09 13:08 JST). The local `ci_local.py` takes the same content over all items, so it was a re-take.

> **The rule changed, so the gates get fixed.** This is a real case of section 8: "the moment an interpretation changes, there are several clauses that hold it". List them in full.

| Clause                   | Whose                          | Fix |
|---|---|---|
| push-guard `unchecked`   | skill                          | Change the meaning of "local CI not performed" to "were the light checks (affected tests + lint) run". The "5–6 minutes" number comes from each repo's runs |
| pr-guard                 | skill                          | Move the gate from `gh pr create` → `gh pr ready` (and merge). `--draft` passes without a record, with `pass draft` in the ledger. ready / merge use **the key of the head at that time**. A record gate on `gh workflow run` too (skill's next branch) |
| cicd.yml                 | qm (core → patch)              | `if: github.event.pull_request.draft == false` on the heavy jobs, cancel old runs with `concurrency` |
| check-skills.yml         | skill                          | No draft narrowing (0 hits of `draft` / `ready_for_review` in `.github`). Mutation is already skipped on PRs, so drafts would not get heavy, but when `gh pr create --draft` lands, all jobs run on drafts. Whether to add the same `draft == false` as qm's `cicd.yml`, or whether today's form of skipping mutation is enough, skill needs to check |
| layer README (#22)       | qm                             | Change "drafts run all checks" to "drafts get light jobs, ready gets everything". #22's aim (CI and a URL during review) is kept with the light jobs |
| check-all.sh             | qm                             | Make the range of the local gates match "the light checks" (a continuation of "narrow the gates to the face") |
| branch protection        | the user (setting is qm's)     | The tools cannot see the web button, so put required checks / review on the `v1` branch |

## 8. When a rule changes, clauses change —— the flow of that

> With rule improvements like DX, the interpretation of a family changes, and the wording of a mechanism's clause changes. I want to think through a flow that takes this into account.

I counted **how many times that actually happened** in today alone.

| When            | The rule / interpretation that moved                                  | The clause that moved (or should move) |
|---|---|---|
| 09-03 evening   | added "narrow the gates to the face" (#47)                            | folded the `.patch` basis into check-all.sh's skip_reason. From a review comment |
| 09-04 morning   | "the side that wrote first wins" → "the tool does not hold how many bodies read it" | option 3 (stop if it already exists) goes to skill's next branch. codereview prevented it first by **procedure** |
| 09-04 morning   | "slips through with a prefix" → "stages disagree inside the same tool" | command_hit moved to shlex (#258). **discard-guard on a separate branch** |
| 08-30           | #22 withdrew the "button" diagnosis and set the rule to "ready after the checks finish" | **pr-guard's docstring did not move** (found 09-04; 4 days) |
| 09-04 midday    | this document copied the docstring and misdiagnosed the memory as "mixed up" | rewrote section 1 on the user's pointer. The clause (docstring) is skill's job |

The 5 share a shape. **The moment an interpretation changes, the clauses that hold it are not "one somewhere" but several, and unless they all move in the same round, the clause that did not move comes back the next day as "an old memory".** Section 1 is exactly the trace of that happening —— **the rule PR withdrew it in its text, but it did not reach the tool's clause, and 4 days later I used that clause as grounds to call a person's memory "wrong".**

### The proposed flow

- **1 Notice** — someone says the interpretation of a family changed (today, your question was that)
- **2 Count** — **list in full every clause that holds that interpretation** —— docstrings, docs, families.md, TODO, memory. `git grep` with `-F` (`\b` silently returns 0)
- **3 Move** — fix them all on the same branch. Leave even one and it comes back the next day
- **4 Fix in place** — add "the clause cites the convention" to the contract tests. `check_skill.py --self-check` (drift between convention ↔ checks) **already exists**, so add "is the rule the docstring cites still alive" there
- **5 Record** — in families.md, "old interpretation → new interpretation, date, what was measured to change it". **Write numbers with their conditions** (yesterday they rotted 3 times: 294 s → 160 s → 128 s)

These 5 stages are almost the same as the procedure skill is actually following today with `fix-shell-forms` (it created TODO.md, put the family in its notes, and fixed it in place with contract tests). **What is missing is the "full count" of 2 and the "self-check" of 4**, and both can be done by machine.

> **A change in a family's interpretation goes on the same branch as the code change and through the same review.** Changing only the interpretation first and leaving the clauses for later puts the tool in the state of "stopping correctly for an old reason", and that is exactly today's section 1.

## 9. Promotion from family to tactic was missing a design stage

> Even when a tactic is made to catch and handle a family, new families are born from that tactic too. Aren't there 2 cases: a truly new family, and a recurrence caused by a flaw in the tactic's design?

I think the intuition is right. **I sorted today's and yesterday's families into those 2 cases.**

| Family found (見つかった族)                                          | Tactic that existed before                                  | Judgment      | Why |
|---|---|---|---|
| the earlier gate `PR_CREATE` slips through with a prefix             | "unwrap before reading (shlex)" on `repo_flags`             | [Recurrence]  | the tactic was applied **to only 1 stage**. The same family remained 1 stage earlier in the same tool |
| `discard-guard` goes silent when pointed at another tree             | "look at X of `cd X &&` first" on pr-guard                  | [Recurrence]  | the tactic was held **per tool**, not **per family**. It did not reach the neighboring tool |
| 2 people write to the same key, and the later record erases the earlier | the morning's "the side that wrote first wins → reconcile" | [Recurrence]  | the tactic was a **procedure** (a person reads), not **a tool**. It recurred the same day in reverse |
| the flag does not catch `assert.ok(ja[k])`                           | "`noUncheckedIndexedAccess` on 4 faces"                     | [Recurrence]  | the tactic's **target was the symptom** (the index is undefined), not the family's **mechanism** (walking the prototype). What closed it was `Object.create(null)` |
| another session's import writes `__pycache__`, and the irr stage turns red | "scripts with `-B`"                                    | [Recurrence]  | the tactic assumed "scripts" and did not assume **an ad-hoc `python3 -c`** |
| PreToolUse sees the tree **before** the command runs                 | (none)                                                      | [New]         | a property of the hook mechanism. It was in no tactic's mechanism |
| `git grep -E` does not understand `\b` and silently returns 0        | "back up a 0 with a control"                                | [New]         | a property of the tool. The tactic said "back it up", but **not doing it** was a flaw in execution, not in the tactic |
| Recurrence                                                           | a withdrawn diagnosis remains in a tool's docstring (section 1) | the tactic "remove a withdrawal from the text" reached **only the PR body**, not the tool's clause | partial application |
| Recurrence                                                           | a mutation mark is abandoned after 30 minutes while the run is still alive | the tactic "protect the tree with a mark" assumed **runs under 30 minutes**. Today's runs were 40–60 minutes and it was open **every time** | narrow assumption |
| Recurrence                                                           | "the run is alive if the PID is alive" does not see PID reuse after a reboot | **a tactic I proposed** created the next blind spot (a mark that can never be released). codereview read it **before landing** and found it | narrow assumption |

**8 of 10 were recurrences, and the recurrences split into 4 types.** The 8th was stepped on the same day by me, the writer of this document. The 9th is in skill's mark tool, and skill confirmed it "was open every time". The 10th is a blind spot made by **my own proposed fix for the 9th**, caught by review before landing —— a same-day real case of 「手筋は盲点を消さず移す」 ("a tactic does not remove a blind spot, it moves it").

- **部分適用 (partial application)** — the tactic is applied to only 1 tool or 1 stage, and does not reach other places in the same family (`PR_CREATE`, discard-guard)
- **手順止まり (stuck at procedure)** — the tactic is "a person does this", and no tool holds it. It comes back when people change, hurry or forget (reconciling records)
- **的の取り違え (wrong target)** — the tactic blocks the symptom, not the mechanism. It recurs as another face of the symptom (the flag and prototype)
- **想定の狭さ (narrow assumption)** — the tactic assumes "the typical case" and not other forms of the same mechanism (`-B` and `python3 -c`)

### A tactic makes the next blind spot

There is one more real case where **the tactic itself decides the shape of the next family**. The family of leftover processes was found 4 times in these 2 weeks, and **3 times, after narrowing was fixed, the next one came from outside it.**

```
1st   podman 12h                 → tactic "if you start a VM, stop it"
2nd   node 9h43m (my own)        → tactic "including what I started. No notification arriving is itself a sign"
3rd   gh watch 1d1h33m           → CPU 0.0%, so it does not show up as "heavy"
                                 → tactic "**regardless of CPU, my own children with long elapsed time**"
4th   launchd restart loop       → parent is PID 1 (not my child), PID changes every few seconds (**short elapsed time**)
                                 → **the 3rd tactic made the 4th look lightest**
```

The 3rd tactic, "things with long elapsed time", had a shape that **classified the 4th (a loop whose elapsed time is always short) as on the safe side**. A tactic does not remove a blind spot; it **moves it**. What you call "the rule decides whether the next experience is good or bad" has a real case here.

### How to tell new from recurrence

[Proposal] The question to tell them apart is one: **"Did the tactic that existed before name the family's mechanism?"**

- It named it, and it still happened → **recurrence**. Put it into one of the 4 types above (partial application / stuck at procedure / wrong target / narrow assumption). **Fix the tactic.**
- It did not name it → **new**. **Add a tactic.**
- It named it but was not carried out → a flaw in execution, not in the tactic. **Give it to a tool** (merges with stuck at procedure).

For this question to stand, **the tactic must describe the "mechanism", not the "symptom"**. "Slips through with a prefix" is a symptom; "there are 2 gates in the same tool, one that looks at the spelling and one that looks after unwrapping" is the mechanism. A tactic written in the former does not hit another symptom with the same mechanism (prose in a heredoc).

### The 1 stage to add to promotion —— design

[Proposal] Promotion now is `候補 → 族 → 手筋` (candidate → family → tactic), and the moment a family is named, the tactic sets in "the shape of the first case found". Put **design** in between.

- **1 Write the mechanism** — not the symptom but why it happens. In the form "~ does not look at ~"
- **2 List in full** — line up **every** place holding that mechanism, regardless of tool, stage or instrument (prevents partial application; the tactic version of CLAUDE.md's "Fix every instance")
- **3 Give it to a tool** — do not settle for a procedure. A tactic a person has to keep is recurrence type ③ (stuck at procedure)
- **4 Write the blind spot** — write in the tactic itself **what this tactic ends up classifying as "on the safe side"**. The next family comes from there
- **5 Have controls** — both positive (catches) and negative (does not catch). The same as today's #52

4 is the new proposal. When the leftover-process tactic said "things with long elapsed time", **if one line had been added, "things that look short in elapsed time are not seen"**, the 4th would have come not from outside the tactic but **from the place the tactic warned about**, and recurrence and new could be told apart. **Making a tactic write its blind spot is giving the tactic itself a way to doubt the tactic.**

> **Family → tactic is not a promotion but a design.** Skip the design and the tactic overfits the first case and classifies the next one as on the safe side. Today's 8 recurrences all had that shape.

## 10. skill's opinion (letter, 79 lines; the artifact unread, on the letter's summary)

[Hearsay] What skill answered against its own ledgers (`kinds.json`, the candidates' `_why`, today's 2 branches). **I have not reconciled it yet.**

| Question                            | Answer |
|---|---|
| Are there columns for mechanism and blind spot | "Mechanism" is **half** there —— a tactic's `mechanism` is the kind on **the stopping side**, and a family's `fix/bind/show` is how it works. **The mechanism on the breaking side and "what it tips to the safe side" are in no kind.** The 5 recurrences passed because the promotion gate looks at **whether the columns are filled and the count**, not whether the columns' content matches the world (whether it is the full count) |
| Where to add                        | a `blind` column (required) on tactics in `kinds.json` / change `impl` from "kind" to **the full count of places** / a contract test greps "everything is in the places it should be" / on the promotion gate, "not promoted until mechanism, full count, blind spot and positive/negative controls are filled" |
| Where to draw the line from procedure to tool | ① things that **leave no trace in a ledger** when broken become tools ② procedures that depend on **other people, time or order** become tools; procedures complete within one's own hands are procedure + detection ③ tools start **from "detect"** rather than "stop". The question: **「破った人は、破ったことに自分で気づけるか」 ("can the person who broke it notice by themselves that they broke it?")** |
| The dispatch gate, push-guard's number | both TODO (after `fix-shell-forms`). dispatch is small since `reviewed()` can be used as is. The number's source would be the GitHub API, so register how to check it first |
| Where it lives                      | the skill side, pulled from qm. But **for columns a machine reads, data is the canonical source**; the history is one ledger in docs |
| Additional proposal                 | putting `prior_pattern` (the ID of the tactic that existed before) on candidates **gives the recurrence rate as a ratio** —— for the first time it can be read whether "adding tactics" or "fixing tactics" is working |

skill had also stepped on a real case of ④ the same day: it attached only 1 negative control and missed a regression in 12 forms with a substitution before `-R`. **「盲点の欄は、対照を選ぶときの指示になる」 ("the blind-spot column becomes the instruction for choosing controls")** —— this works best, it said. My 8th case (the docstring) is exactly the shape that skill's grep for "everything is in the places it should be" would catch.

Tail (what skill itself has not checked): whether the 36 existing tactics can be filled when the `blind` column is added. Rows that cannot be filled remain in the first string, so the same gate as stage 0.5 is needed.

## 11. What I would like you to decide now

> **Decided (2026-09-04 afternoon, the user).** ① put branch protection on the `v1` branch → done (required checks = CI's 11 jobs: Core typecheck, Lint, Layer gates, Co-author trailers, Core, CLI, Core Postgres tests, Admin/Web UI/Auth/Portal plugin. enforce_admins = true, force push and deletion not allowed, no up-to-date enforcement (to avoid re-running every time), no required review (there is 1 person, so no approver can be set; the web button is accepted on green checks). Set via API, read back and matched). ② the dispatch gate adds `gh workflow run` to pr-guard (skill's tool). ③ push-guard's number is taken from each repo's runs (skill's tool). ④ this document lives in the skill side's docs (qm copies it into markdown and opens a PR).

- **branch protection** (section 5 ⑥): put it on the v1 branch? If so, "does not stop even when it fails" goes away. I can set it with `gh api`.
- **The dispatch gate** (section 6, row 2): add `gh workflow run` to pr-guard? It is skill's tool, so I hand it to skill in a letter.
- **push-guard's number** (section 6, row 3): take it from each repo's runs? Also skill's tool.
- **Where this document lives**: qm's layer folder or the old skills repo's `ops/skill-ops/docs/`? It concerns tools on both sides, so I think the right course is **to put it in the skill side's docs and cite it from qm's README**.

> **Not checked**: Actions' remaining allowance and unit price / a run where the old skills repo's nightly cron actually went through mutation (I read the yml but did not look at the runs) / whether push-guard's `unchecked` fires on qm too (when I pushed on qm today it did not stop. I read it as outside its territory because qm has no `ci_local.py`, but **I have not measured it**).
