ratchet — elements, structure, mechanisms

(Formerly peer-review. Renamed on 2026-08-21.
 How the name was moved from the "goal" to the "transformation" is in `docs/10_families…` §33)

======================================================================
0. Why this structure is needed
======================================================================
A long-running agent (the leader) does not keep the discipline it wrote itself. Measured:
it **broke its own written discipline 8 times** (as of 2026-08-16; `docs/13_evidence_map.md`).
Asked the same question 6 times, the number of subagents it launched varied as 2,2,1,1,1,1.
Writing "always 2 subagents" in the prompt did not make them match.

Once a hook stopped it, they matched.

　Instruction: only moves probabilities. Skipping, forgetting and pushing through happen
　Mechanism: removes the possibility. It can only act as instructed

This document is the list of those mechanisms. In order: terms (1, 2), the classification of mechanisms (3),
the hooks that implement them (4), how defects are grouped (5), details and limits (6, 7),
and another cut of the same material (8).

======================================================================
1. Elements — who is there
======================================================================
Leader: the top agent that holds the long conversation history and decides the next move.
Subagent (体): a subagent.
Gatekeeper: gatekeeper. The subagent that examines whether a review may be launched.
Reviewer: peer. A subagent that reads (no Bash).
Replicator: replicator. A subagent that runs things.
Clusterer: clusterer. A subagent that groups judgments with their sources hidden.
Blind reader: blind-reader. A subagent that looks only at the task text and checks for leaks.

**Measure the subagents' judgment; bind what surrounds them.** (2026-09-04. Written down as a design guideline)
　The **judgment itself** of a subagent (gatekeeper, reviewer, replicator, clusterer, blind reader) **is probabilistic**, so it is
　**not** made a subject of contract tests or mutation tests (a ✓/✗ check cannot be applied to something that does not return the same output for the same input).
　Instead, **bind the surroundings with mechanisms** —— do not give tools (`tools:`, body-guard), decide the conditions for launching with a gate (peer-guard),
　and protect the tool that launches and counts (`evals/arms`) with contract tests and mutation tests.
　**The judgment itself is measured with pre-registered evaluations** (`docs/14`, `docs/21`, `plugins/vicara/evals/`).
　Those evaluations **always come with a positive control** —— put in a deliberately wrong answer (or a task text with the answer leaked) and first show that the tool can reject it.
　"It worked", measured with a tool that cannot reject, claims nothing (the evaluation version of family I-13).
　**Whether the evaluation tool itself is correct** is watched by a contract test ("登録21: 器が正しさを測っているか" (registration 21: is the tool measuring correctness). It came from qm finding, on 2026-08-23,
　that the tool's expected answer was wrong).

======================================================================
2. Terms
======================================================================
Instruction: something written in prose as "do not ...". It gets skipped, forgotten,
　or pushed through.
Mechanism: a device that can only act as instructed. → 3
Family: a group of defects of the same shape. Grouped by "how it takes effect", not by cause. → 5
Rule (条): the number of an individual rule a hook holds. Numbered in sequence, rule 1 to **rule 10** (条1〜**条10**) (no gaps). → 4.2
　　**Fixed from 9 to 10 on 2026-08-30.** Rule 10 (do not end without stopping an execution you started) has
　　its implementation in `peer-guard:842` and its rule in `rules.json`. **Only the count was stale.**
　　(**Pointed out by an independent review**)
　　**5 places disagreed.** 3 in this document (:41「条1〜条9」 / :174「条1〜条8」 /
　　:187「条1〜条8」), and `_why` in `rules.json` said「条1〜条9」.
　　**Only `docs/26:111` had already written「条1〜条10」correctly.**
　　→ **Three different counts coexisted in the same document.** "It is safe because there is a table and tests" did not
　　work here (next to family I-23. **With three counts, you cannot even tell which one is 0**).
Axis: whom to send out together. "A subagent that runs / a subagent that reads", and so on.
Stage 1, stage 2, stage 3: the stages of the gatekeeper's examination (form → already answered → type).
Cut-off: dropping a question not worth launching on, before launching.
Containment: which stage a defect was caught at.
Prompt: the words of an instruction to an agent. Made of the location of the materials / the requester's statement / the format
　specification / the task text.
Task text: the "question" itself put to review. Enclosed in <<<TASK … TASK>>>; the hook
　hashes the contents and matches them. Not the whole prompt.

======================================================================
3. Mechanisms — what binds
======================================================================

3.1 The shapes of mechanisms —— **6 from outside / 1 from inside**

**The "from outside / from inside" axis was added on 2026-08-27.** (→ `docs/11` §2.5)
**Until then, not a single shape from inside had been named.**

**From outside** (this structure holds them. **A row stays in the ledger**)
----------------------------------------------------------------------
1. Return deny from a hook: do not let it launch. → 4
2. The "tools:" setting: a tool not held cannot be called. Checked for the 6 of Read / Glob /
   Grep / Bash / SendMessage / Agent (not exhaustive).
3. The permission layer: writes do not go through when non-interactive.
4. Contract tests: fail unless the conditions are met.
5. An empty cwd (jail): do not set the launch directory, and ignore auto-memory.
   Only measured; not put into the implementation.
6. isolation: rewrites do not reach the main tree. Only measured; not put into the implementation.
   → 6

**From inside** (**put into the product's code itself**. **No row stays** in the ledger)
----------------------------------------------------------------------
7. **Make that failure impossible on the code's side**: call a warm-up / keep a 2-stage fall-
　back / grab again / drop the non-interactive browser / split the process.
　This fits the definition (§0 "Mechanism: removes the possibility") as is.

　**The tools that measure ⑤ (`tally5` `deny_series` `latency`) all count the ledger.**
　**So 7 had never been counted, not even once.**

　**In exchange, only 7 can produce a denominator.**
　For a mechanism from outside, the records after the mechanism are a **population already treated**, so no before/after can be taken.
　For 7, the product's records (`meta.json`) **also keep the passes**, so before/after splits by generation.

　Measured (2026-08-27): over the same **2,000 or so targets** before and after, **about 90 fixed / 1 worse**,
　**McNemar two-sided p far below 0.001**.
　**Which countermeasure worked cannot be separated** (4 or more went in at the same time on 08-13).
　Details and caveats in `docs/11` §2.5.

3.2 Write in 4 columns — definition / firing / who it acts on / conditions under which it stops working
----------------------------------------------------------------------
"What it does" alone is not enough. Only when the 4 — where it is defined, when it fires, whom it acts on,
and under what conditions it stops working — are all present can you notice that it is not working. Nearly every defect
actually hit was in the 4th column.

Instruction
　Definition: the prompt body, the body of the subagent's definition file
　Firing: none (it is only read)
　Acts on: the subagent that read it
　Stops working when: skipped, forgotten, pushed through. There is a measurement where the subagent count varied
　　as 2,2,1,1,1,1

The "tools:" setting
　Definition: the frontmatter of agents/<subagent>.md
　Firing: when the subagent launches (the set of tools handed over is decided)
　Acts on: that subagent only
　Stops working when: passing name makes it fully ignored and replaced by the default set (Bash / Write /
　　Agent / SendMessage). A misspelled name is not rejected but silently
　　ignored. Leaving it empty means the opposite: it holds everything

Hooks
　Definition: **hooks.json only points one entry at the 10 events (10つの行事)** (read only
　　at launch). **Which body to call is registry.json** (read every time it is called).
　　Not written per subagent
　Firing: **wired to all 10 usable events (10つの行事)** (2026-08-21; SubagentStart since 2026-12-30).
　　PreToolUse (just before a tool call) / PostToolUse (just after) / Stop (the end of
　　the turn) / UserPromptSubmit (at input) / **SubagentStop (when a subagent ends)**
　　/ **SessionStart (the start of a conversation. Sets the baseline for rule 10, 2026-09-29)**
　　carry bodies. SessionEnd / PreCompact / Notification are
　　wired only (bodies not started)
　Acts on: PreToolUse and PostToolUse fire for the leader and for subagents. matcher
　　narrows the tools, and the presence of agent_id tells the main thread from a subagent. Stop fires only at the end of the leader's
　　turn, but **the end of a subagent is seen by SubagentStop** (wired on 2026-08-21
　　and firing measured)
　Stops working when: if the hook itself crashes, things pass through (fail-open). Putting
　　markdown emphasis into a regular expression crashed it 3 times. So "does it not crash" is
　　checked by contract tests. **On 2026-08-21, all 10 were made fail-closed** (on 2026-08-22 run-guard and bell-guard were added, making **12**).

fail-closed 現況: 代入 **0本 / 0本**（`_fail_closed` **0本** ／ `_fc` **0本**）
　　**This line is the mark.** (2026-09-02) The sentence above is **history**, not the current state.
　　The tool does not fix the names (`_fail_closed` / `_fc`); it counts **assignments at line start**.
　　If it crashes at Stop, send back; **on re-entry, allow** (stopping would make it impossible to end).
　　**Leave the crash itself in the ledger** (`hook_crashed`)

Permission layer
　Definition: the run mode and settings (--permission-mode and so on)
　Firing: when a tool is called
　Acts on: the whole session
　Stops working when: approving interactively lets it through. Writes not going through when non-interactive is because
　　there is no one to approve

Contract tests
　Definition: tests/test_*.py
　Firing: local runs and CI (before distributing)
　Acts on: the distributed product itself
　Stops working when: not run, they do nothing. Even when run, if the check does not bite, they do
　　nothing (confirm it turns red by applying a mutation)

Empty cwd (jail) / isolation
　Definition: the cwd at session launch / a parameter of the Agent call
　Firing: at session start / when the subagent launches
　Acts on: that session / that subagent
　Stops working when: isolation cannot be used unless the caller's cwd is a git repository.
　　Neither is adopted this time → 6

3.3 Steps when adding a mechanism —— **the 3-point set** (2026-08-31)
----------------------------------------------------------------------
**Only the cheap move gets done; the expensive move is left over.** This is the asymmetry confirmed by measurement.

```
The current flow  a problem occurs → make a mechanism → write it in the "bind" column of the family ledger (**the end**)
                                        ↑ a 1-line addition. Cheap

Not written       the tactic tables (`docs/11` table 1, table 2)
                  → needs the judgment that decides enforcement point E and mechanism M. **Expensive**
```

**What was left over** (measured on 2026-08-31 by matching from both sides)

```
① The ledger points to a tactic, but the tactic does not name that family      **4**
   (T-8→P22 / T-9→P6 / I-13→P17 / K-27→P21)
② A tactic points to a family, but the ledger does not name that tactic      **9**
③ Families that are bound but have no tactic                                   **11 kinds** (concentrated in layer I)
④ **Not mapping a measurement to an existing family, and making a new family name**
```

**④ is the worst.** Without mapping to a family, the chance to judge "**could an improvement of an existing mechanism
have prevented it**" is lost each time.

　Real case (2026-08-31, this side): used the family name "**判定が判定の材料を潰す**" (a judgment crushes the material for judgment) twice.
　**0 in the ledger.** It was exactly the existing **I-24「表を、中身の代わりに読む（表が自足して見える）」** (reading the table in place of the contents; the table looks self-sufficient).
　Had it been mapped, we could have started from "`rc-guard` already stops part of it".

### Steps

```
a  **First look for whether it fits an existing family**
   If it fits → consider **improving the existing mechanism** first. Do not make a new mechanism
   If it does not → **do not make it a family on the spot.**
     Put it in `plugins/vicara/docs/incident-map.md` §5.5 "**族の候補**" (family candidates).
     **Make it a family when it is hit a second time.** Grouping on 1 case thins the family and
     gets close to "**squeezing out a way to bind by force**" (I-13).
     **Write the range searched** —— without saying which ledger rows were checked,
     the reader cannot tell it apart from "just did not look"

b  **Write it in both**
   the "bind" column of the family ledger (`docs/11` §1.8)  … family → tactic, implementation
   the tactic tables (`docs/11` table 1, table 2)          … tactic → enforcement point E × mechanism M × families removed
   **Writing only one side adds 1 to ① or ②**

c  **Add a check**
   Confirm with a mutation that it turns red.
   **A check that "is only written and claims nothing" is the same as none** (family I-13)
```

### **That a works is shown by measurement**

In the single day of 2026-08-31, with **0 new hooks and 0 new families**,
**3 holes were closed by improving existing mechanisms alone**.

```
peer-guard        does not close when it crashes at SubagentStop
recall-guard      UserPromptSubmit (deleted on 2026-12-16)
review-recorder   same as above
   → all 3 are **the existing family I-11 "落ちても通る"** (passes even when it crashes)
   → the fix folded "the exit on a crash" into one table. **No new mechanism was needed**
```

### Overview of the counts (2026-08-31)

```
Families    **30 kinds**. Unchanged for 5 days since 08-26 —— **converging**
Record points  47 →  **168 places**. The increase **slowed from 35/day to 2/day**
Hooks       0 (**entry 0 + bodies 0 + base 0**. Python files only. The entry moved to TS on 2026-11-07 and the base on 2026-11-09 (`lib/gate.mts`). The TS gates `*.mts` are counted separately by the contract tests)
            確認: `find plugins/vicara/hooks -maxdepth 1 -name '*.py' | wc -l | tr -d ' '` → `0`（2026-11-09 に `_base.py` も消した）
            確認: `grep -l '^import _base' plugins/vicara/hooks/*.py | wc -l | tr -d ' '` → `0`
            **`_base.py` is not a body** —— `NOT_A_HOOK` in `test_contract.py`
            declared so, and "20 bodies" disagreed with it ([medium-7])
```

**What is growing is neither families nor mechanisms but places not linked to anything.**

======================================================================
4. Hooks — what the mechanisms contain
======================================================================

4.1 0本あり (0 Python bodies; the entry also moved to TS on 2026-11-07. The TS gates `*.mts` are counted separately by the contract tests), split into 2 layers + the entry (**the counting tool** review-recorder is TS since 2026-10-31)
----------------------------------------------------------------------
How it is plugged in: **hooks.json names the entry only once** (all 10 events, 10つの行事).
It is not handed out per subagent. PreToolUse and PostToolUse fire inside subagents too, so
one hook sees the leader's calls and every subagent's calls, and sorts them by agent_id and
agent_type.

Limit: Stop fires only at the end of the leader's turn. **Text written by a subagent is
seen by SubagentStop** (wired on 2026-08-21).

The entry (1)
　dispatch.mts: **the only thing hooks.json calls.** Reads registry.json every time to
　　choose bodies, and if several stop, returns the reasons together. **Adding a mechanism no longer
　　needs a restart** (because it only means adding data, without touching the wiring)

The layer that binds launches (stops before a subagent moves)
　peer-guard: stops a subagent's launch on the calling side. Holds rules 1 to 13 → 4.2
　payload-guard: checks what is handed over at launch. Rejects "things whose handing over makes the role
　　vanish", such as the desired verdict
　body-guard: binds how each subagent uses tools → 4.4

The layer that binds reports (sends back at the end of the turn. Fires at Stop)
　track-guard (deleted on 2026-12-25): stops when something outside the declared work is touched
　fixit-guard: stops when you admitted your own failure but touched not a single mechanism
　verify-guard (deleted on 2026-12-16): stops when you fixed code and wrote "it works" but never once ran
　　it
　recall-guard (deleted on 2026-12-16): stops when you affirm a past agreement without pulling the record
　hearsay-guard: stops when you assert on an unconfirmed basis → 4.3
　lang-guard: stops when the reply to the user is not in the decided language (`MAYNAE_REPLY_LANG`. 2026-09-30). If a tool's description or the text between tools is in English, it notifies without stopping (2026-11-03)

4.2 peer-guard rules 1 to 13 (条1〜条13)
----------------------------------------------------------------------
Rule 1. Do not let name be passed
　Even with SendMessage removed from "tools:", launching with name gives it back.
　A heavier reason: once promoted, the output does not return to the caller (the answer is generated
　but does not arrive). For the gatekeeper the verdict itself is the product, so the function vanishes.

Rule 2. Expensive subagents go through the gatekeeper
　Record the verdict at PostToolUse and match it at PreToolUse. Cut by cost, not identity;
　subagents whose cost_kt is under the threshold (default 100k) are exempt.

Rule 3. Do not do the clustering yourself
　At PostToolUse, count completions per hash of the same task text, and when the clusterer subagent completes,
　clear that pile. At Stop, if 2 or more are unprocessed, stop the turn. The gatekeeper, the blind
　reader and the clusterer are not counted.

Rule 4. The subagent count is always 2
　Cut launching off at 2 subagents. A constant; it depends on neither the type nor the axis nor the gatekeeper's verdict.
　To recount, put it to the gatekeeper again (do not make a separate way to push through).

Rule 5. Pass the gatekeeper twice before launching
　Allow only when both runs on the same task text say LAUNCH. A single NO_LAUNCH stops it.
　Verdicts vary; there is a measurement where cases that should be dropped passed 2/5. **One gatekeeper run is 73,080
　against 846,203 to 967,749 for one subagent (about 13 times)**, so it pays. Agreement on the axis is not
　required (if they split, fall back to the default and only record it).
　**What was written here before, "20 to 30k / over 400k", was a different way of counting, and was withdrawn**
　(`docs/11_topology.md` 4.4).

Rule 6. Do not let stale verdicts be used
　Rule 2 sees only changes in the task text, but the task text stays the same even when the materials change. Put a
　TTL (default 6 hours) on verdicts, and stop launches on stale verdicts.

Rule 7. Do not let materials of mismatched origin be handed over
　Have materials carry the tag "<<<FOUND hash=… >>>", bound to the task text's hash, and
　match them. Materials whose tag does not match cannot be handed over.

Rule 8. Match the statement against the record
　Record at PostToolUse, stop at Stop. Drop turns that write "observed N times" without calling
　a tool.

Rule 9. Do not let only a summary be handed over (P12)
　The clusterer subagent groups **the verdicts themselves**. If a summary is handed over, what is grouped is
　the summary, not the verdicts. **And the grouped result comes back in the same shape either way.**
　At PostToolUse keep the **tail** of the text the subagent returned (the last 60 characters, whitespace removed),
　and when the clusterer launches, check whether that tail is in the text handed over.
　Measured (2026-08-21): 10 of 19 were cut with `[:70]` and handed over.
　**It was the clusterer subagent that noticed.**

Rule 11. Do not let review rounds continue without looking at the advice (2026-10-11, D-32)
　If the task text that launches the gatekeeper has "FOLLOWS: the key of the previous round's review record", pass that record
　to the tool that counts rounds, and stop the launch unless the advice is "may continue".
　There are two ways past the advice. A line "ANOTHER ROUND: why one more round is needed" in the task text allows it, leaves the
　reason in the ledger and tells the user (from 2026-12-31). The user's own words in that turn, "allow ROUND", also allow it, with
　the text after it left as the reason (from 2026-10-22. "allow ROUND" written in the task text does not count).
　If the user writes "ROUND off (a branch name or #PR)" at the head of a line, it allows across turns until "ROUND on". The gatekeeper is a cheap subagent, so
　this is checked before the cost exit. It came after a review on AMATE's PR #274 took 7 rounds.

Rule 12. Make the task text of a change review name the file to look at first, not paste the diff, and stay short (2026-10-22)
　If the task text has a "SCOPE:" or "FOLLOWS:" line, check 3 things before launching the gatekeeper and the subagent.
　Stop if any of these holds: the "FIRST:" line does not have 1 to 10 files to look at first, a block of diff is pasted,
　or it exceeds 4000 characters. There is no allow escape. It came after subagents on amate used
　57% of the whole (83K of context per subagent), most of it the diff handed over and the files
　read on the strength of it.

Rule 13. Before the gatekeeper wakes, search the records by machine and attach them to the task text (2026-10-24)
　A rule that does not stop. With the keys inside the TASK of the gatekeeper's task text (commit sha, #PR number,
　file name), search the handoff letters' location, the review records, and recent commit subjects, and
　add the matching lines outside the TASK. What is listed are candidates; the gatekeeper judges.
　Added lines are broken into a shape that cannot form the marks (<<< and >>>), and the conversation records' location is not read.
　When there is no key or it crashes, allow without rewriting and leave it in the ledger. It came after amate's tally showed
　309 gatekeepers had run Grep, Glob and Read 3,966 times.

4.3 The 5 forms of hearsay-guard (5つの形)
----------------------------------------------------------------------
What it stops: asserting on an unconfirmed basis. It binds not a subagent's launch but the leader's
own writing.
When it runs: at PostToolUse (matcher Bash) it stores "what was run in that turn",
and at Stop matches it against the text written.

Form 1 Use outside hearsay without confirming it
　Cites another session's name or "arrived", "pointed out", "advice", yet called a tool not once
　in that turn. Decision name deny_unverified_hearsay.

Form 2 Read cut output as the whole
　Used a tool that cuts output in that turn (| head, -m, --max-count and so on) and then
　claims completeness. Decision name deny_truncated_claim.

Form 3 Say "there is none" after searching, without writing where you searched
　Even without a cutting tool, the search range itself can be narrow.
　Decision name deny_scope_unstated.

Form 5 Use a proxy metric as the real thing (family D9)
　Binds only the form that **asserts a pass, with emphasis, without a denominator**.
　"Everything passed" without **how many out of how many** leaves the reader unable to tell
　"passed" from "**not looked at**".
　Decision name deny_proxy_metric.

　Real case (this side, 2026-08-21): the checker had **rc=3** (with WARN), yet
　wrote "**checker: all skills PASS**". **Looked only at the grep lines, not at rc.**
　Real case (qm, 2026-08-21): `mcp.list` was **all green, 943**, but
　it was **a metric that does not pass through the gate**. It showed up not as a rejection but as "**nothing**".

　**Built by applying it to that day's 396 utterances** (not built from made-up cases).
　　all/every + pass words only  16 (4%) —— rejects even "全部緑です" (all green). **Heavy**
　　+ limited to emphasis         3
　　+ excluding corrections and quotes  **1** ← only the actual error remained
　Taken widely it stops even connecting sentences; too narrow and it becomes **a check that claims nothing**.

Escape: writing a caveat lets it pass. For form 2, "the output was cut so I cannot say for certain";
for form 3, write where you searched. **For form 5, add the count**. It stops only when you assert silently.

Real cases (all ones I hit myself): narrowed a search to 1 directory and wrote "only 2 can be
filled in", but hundreds were in another CSV. Looked at only 1 session's record and
wrote "there is no measurement", but it was in another session.

Why form 3 is needed: form 2 looks only at "was a cutting tool used". A search with a narrowed range
(grep -r X on a specific directory) does not show in the shape of the tool, so form 2 cannot catch it.
Note that the 1st item of form 3 (no cutting tool used) currently does not fire because form 2
comes first. It starts working the moment the order is swapped, so it is kept, not deleted.

4.4 How body-guard is implemented
----------------------------------------------------------------------
Event: PreToolUse with matcher "*"
What it looks at: agent_id (present means a subagent, absent means the main thread), agent_type (which subagent),
　the tool name and its arguments (paths, patterns, commands)
　　Do not judge by agent_type alone. The main thread of a session started with "claude --agent …"
　　also carries agent_type, so it would bind main. So look at the presence of agent_id first
　　(the type definition also says explicitly "Use this field
　　(not agent_type)").
What it returns: JSON of the form {"permissionDecision": "deny", reason}

The blind reader is made here. Leaving "tools:" empty means the opposite, holding everything, so tools
are written and body-guard returns deny on every call, forbidding even reading.

======================================================================
5. Families — grouping by how they take effect
======================================================================
A family is "a group of defects of the same shape", but it is classified not by cause but by how the failure
takes effect. This is to help plan defect fixes.

For example, the causes in the "落ちても通る" (passes even when it crashes) family differ: ignored when glob is [] / ignored when a regular expression fails /
ignored on an exception. But the way it takes effect, "ignored", is the same, and the hook cannot be told apart from
normal. So the point of the fix is the same too, and the prospects of improvement become clear.
It is organized in this unit.

======================================================================
6. With or without isolation
======================================================================
isolation is an independent parameter when launching a subagent; it is neither name nor subagent_type.
Where things run changes with it.

Without isolation: the subagent runs in the same working tree as the main thread. One subagent may read a
　file that someone else is in the middle of rewriting
With isolation: the subagent runs in <repo>/.claude/worktrees/agent-<id>, and rewrites do not
　reach the main tree

There are 4 side effects (all measured).
　① "?? .claude/" appears in the main tree's git status (blocked with .gitignore)
　② If there are changes, the worktree stays
　③ It cannot be used unless the caller's cwd is a git repository
　④ The base sometimes does not match HEAD at call time. A subagent with narrowed tools
　　(tools: Read) cannot run git worktree add and cannot recover, so this setup
　　hits it first

The effect could be measured, but ④ is heavy, so it is not adopted in this implementation.

======================================================================
7. Not adopted, not possible, not started
======================================================================

Possible but not implemented
　Constraints of time, count, inserting an approval, signatures.

Known to be possible, but not applied
　Making a subagent always be called can itself be a mechanism. The Stop hook fires every turn, so
　"not called" is visible, and rule 3 actually stops on it. But applying it every turn
　costs money. Not making the blind reader mandatory and calling it "only for questions where the answer
　is easy to hold" was not because it is impossible but because that was the judgment.

Truly impossible
　Judging the content. "Do not write the answer in the task text" cannot be caught by word matching. Calling the blind
　reader can check it, but if it is not called it does not work.

Not started (as of 2026-08-19)
　① **Done (2026-08-21).** All 10 were made fail-closed (on 2026-08-22 run-guard and bell-guard were added, making 12).
　　Kubernetes admission control says "the side that rewrites may be fail-open, but
　　the side that enforces should be fail-closed".
　　**The layer that binds reports also enforces at the end point, so it was treated the same.**
　② Order dependence between hooks is unconfirmed
　　**4** are on PreToolUse (peer / body / payload / abspath).
　　Whether they depend on order has not been checked. Kubernetes states explicitly
　　"the order of webhooks is not guaranteed".
　　**The entry runs these 4 in parallel**, so order is not guaranteed from the start.
　　When several stop, the reasons are returned together, but **whether they hide each other** is unverified
　　(shadowing in `docs/11_topology.md` 3.4).

======================================================================
8. Another cut — 9 techniques that make order certain
======================================================================
The same material as chapter 4, cut again by technique instead of rule number.

1. Record the premise and match it next: included in rule 2. The hook itself writes the gatekeeper's verdict and
　matches it when the subagent launches.
2. Cut by cost: included in rule 2. The subagent declares cost_kt and is cut by a threshold.
3. Remove tools: remove SendMessage and also do not use name, so that messages
　cannot be sent.
4. A machine reads the shape of the output: parse only the line "VERDICT: LAUNCH axis=…".
　Prose is not read, so a vague agreement cannot form.
5. Decide the count from the structure: the subagent count is the constant 2. It depends on neither the type nor the axis nor the gatekeeper's verdict,
　and is not left to judgment in prose.
6. Send back per turn: make the Stop hook fire every turn so it can stop.
　Used by rule 3, rule 8 and hearsay-guard.
7. Tag the materials: included in rule 7. "<<<FOUND hash=… >>>", so that input of mismatched
　origin is not accepted.
8. Isolate: isolation and an empty cwd (jail) can prevent side effects caused by loading unexpected
　memory or skills. The effect was measured, but the side effects are heavy, so it is not
　adopted this time.
9. Drop before distributing: run contract tests, CI and mutation tests, and stop it before it gets in.

## Why mechanisms can be written strictly —— look at artifacts, not meaning (2026-09-04. The user's question 「エージェントの上の曖昧に見える機構が、厳格なプログラムとして組めるのが不思議」 (it is strange that mechanisms on top of agents, which look vague, can be built as strict programs))

**That feeling is right. It is the central tension of this design.** There are 3 ways out, and all come down to "**a mechanism does not judge meaning**".

**① Replace a vague act with an artifact a machine can look at.**

```
"Did the review finish"          cannot judge → look at "is there a record file keyed by this content's fingerprint,
                                                placed by another session" (pr-guard)
"Is it really not needed"        cannot judge → look at whether the command spells `allow NOREVIEW`, and leave the fact of the spelling in the ledger
"Is the run alive"               not by meaning → whether the PID is alive, and the mark's time (run-guard)
"Did you write the range searched"  not by meaning → whether a range word is near the word "none" (the Stop tool. ③ below)
```

What mechanisms look at are spellings, the presence and contents of files, PIDs, times, ledger rows, JSON keys.
All return a fixed output for a fixed input (**deterministic**). **There is not a single place that calls a model inside the contract tests (the TS tests that `tests/run_contract.mts` runs) or the mutation tests (`tests/mutations.json`)** (the counts are not given —— they change each time they are measured. Read them from the total line of `node tests/run_contract.mts` and the number of items in `mutations.json`. Family N-60).
So the same test returns the same result every time —— what is probabilistic is the model, not the mechanism.
What the mechanism protects is the model's output, and even when the output varies, it **looks with the same rule**.
The only element that varies is time (PID, mtime, how busy the machine is), which is why "targets that depend on seconds rot" and "stacking runs gives false reds"
become problems (`docs/11a_topology_log.md` 「変異試験の周辺で起きた4つの型」 (the 4 types seen around mutation testing) D).

**② When it cannot judge, count without stopping. When it crashes, close.**

```
judged             pass / deny
cannot judge       note (only counts. Leave a row so it can be told apart from "did not happen")
mechanism crashed  crash → close (a crashed hook cannot be told apart from a hook that allowed)
```

Choosing to "count" is so that the mechanism is not made to judge vagueness. Once counted, a person (or a model) can read it later.
It avoids 0 being readable two ways, as "did not happen" and "was not looked at" (family I-23).

**③ A tool that only rings may be coarse. A tool that stops must be precise.**

The tool that says "write the range searched" at Stop is a **heuristic rule** that looks at habits in strings, and can ring by mistake
(it rang even when the range of my own list was shown). That is fine —— if it only rings, the cost is rereading one line,
cheaper than missing it. On the other hand, the gate that stops landing (pr-guard) and the gate that stops runs (run-guard),
if they stop by mistake, stop people's work (family N-78「正しく働く門が、その門が守る物を直す費用を上げる」, a gate that works correctly raises the cost of fixing the thing that gate protects), so
the material for judging is limited to artifacts, and the control (do not stop when it should not stop) is put in the contract tests.

**Where they can be placed** is handled by the theory of enforcement points (`docs/11` §3.2, `_why` in `data/enforcement.json`)
—— before the material is in place it cannot judge, and once it is past the point where it can be stopped it is too late. Enforcement points exist only in between.

**Checks that involve a model** (the blind reader, reviewer subagents) are handled differently from the mechanisms in this document.
The surrounding tools (body-guard that stops tools, `evals/arms` that launches and counts subagents) are protected by contract tests and mutation tests, but
**the subagents' judgment itself is probabilistic, so it is measured with pre-registered evaluations and positive controls** (the contract test "登録21: 器が正しさを測っているか" (registration 21: is the tool measuring correctness)
is the check that looks at that evaluation tool itself).
