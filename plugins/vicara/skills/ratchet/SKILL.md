---
name: ratchet
description: "The procedure before putting a question to the review agents. Have the gatekeeper examine it and launch only what passes. Review is expensive (one round has been recorded at over 400k), so drop questions not worth putting first."
disable-model-invocation: true
egress: none   # nothing leaves; reads only local materials and the agents' verdicts
purpose: drop questions not worth putting to review before putting them
goals:
  # **Every one of these came from measurements on 2026-08-16 to 17.** None is a hypothesis
  - drop questions not worth putting
      # Today the gatekeeper rejected questions we put 4 times. 2 of them were serious questions, and
      # **both times it showed "the requester already has the answer" by file:line**
      # 20–30k per question. Going as far as 2 reviewers costs **over 400k** (the record of experiment 4)
  - keep the launch order and agent count by mechanism, not by rules
      # Rule 2 (passed the gatekeeper?) rule 3 (do not cluster yourself) rule 4 (agent count)
      # **Writing it in the rules does not get it kept.** A leader that ran long broke
      # the discipline it wrote itself **8 times** (as of 2026-08-16; docs/13)
  - do not hand the examining agent the desired verdict
      # 5 accidents of mixing the answer into the task text. **The machine stopped only 1**
      # The 4th was pointed out by the gatekeeper itself; deleting that line **flipped the verdict**
  - keep agents from fetching the conversation history
      # `tools:` only blocks the push side. An agent with Read
      # **Globbed 1119 items** under `~/.claude/projects` **and could Read 1** (measured)
constraints:
  # **Imposed from outside. Do not mix with those that come from the goals**
  - cannot pass `name` to an agent
      # A property of the platform. With `name`, `tools:` is **completely ignored**
      # and replaced by the default set (Bash / Write / Agent / SendMessage).
      # Flipped in a controlled experiment. **The difference between declared and default flips** (7 items in these 5). **The path for returning results is also cut**
  - cannot make an agent with zero tools
      # An empty `tools:` gives it **everything** instead.
      # **Correction (2026-08-18)**: we had written "naming a nonexistent tool makes it refuse to launch",
      #   but measured, it is **not refused. It is silently ignored**
      #   (`Read, Glob, Grep, Zzz9Bogus` → it got Read/Glob/Grep)
      # → the blind reader lists tools, and **a hook refuses every call**
  - the `Bash` of replicators and reviewers cannot be stopped from rewriting by mechanism
      # A tool needed for counting, so it cannot be removed. **We rely on instructions and self-report**
  - cannot regression-test stage 2
      # The gatekeeper is right to search beyond the scope, and **a case dies the moment its answer is recorded**
allowed-tools:
  - Read
  - Glob
  - Grep
  - Write
  - AskUserQuestion
  - Agent(vicara:gatekeeper)
---

# Putting a question to review

Reply in the language the person writes in, not the language of tool output or notices.

## 0-0. First, state what work you are doing now

Write a declaration in `.ratchet/track.md`. **With it in place, `track-guard` starts and
stops a turn that touches anything outside the declaration.** Without it, nothing happens.
Keep the heading `宣言している仕事` in Japanese: `track-guard` reads it by that word.

```
# 宣言している仕事: <one sentence>

paths:
  <places you may touch>
```

**This is a mechanism separate from review.** It works even on days without review.
Mixing up tracks happened 3 times in one day, and the user caught it all 3 times.

**Do not skip this procedure.** There is a real record of launching after skipping it
(that time, a question whose answer we had written ourselves an hour earlier went to 2 reviewers and used 432k).

## 0. First, seal your own answer

After writing the task text, **write your own answer to the question in a separate file.**

```
Write it even if you think "I don't have one". **If you could write it, you have one**
If you cannot, write "cannot write"
```

Pass this to the gatekeeper. **Without it, the gatekeeper cannot examine stage 2.**

## 1. Prepare the task text and **wrap it in markers**

Wrap the body of the task text in these markers. **Pass the same block with the same markers
to the gatekeeper, the reviewers and the replicator.**

```
<<<TASK
(the body of the task text)
TASK>>>
```

**The hook checks by this block's hash whether it passed the gatekeeper.** If it is not wrapped,
it cannot be checked, so the launch is stopped. Write the frame passed to the gatekeeper (the sealed answer, etc.)
outside the markers. It does not go into the hash.


If a question was passed in `$ARGUMENTS`, use it as the skeleton of the task text.
If not, ask the user for the question (AskUserQuestion, once).

There are things **you must not put in** the task text. They were found in 3 past leak checks.

```
Do not put   your own conclusion, asserted in the narrative
             (e.g. "doing X changes the premise" ← affirms the proposition's consequence outside the proposition)
Do not put   only part of the answer space up front in the body
             (e.g. "if a new name is needed, say so" ← the three choices are no longer equal)
Do not put   premises in section headings
             (e.g. "Why it needs deciding" ← presumes it is worth deciding at all)
Do not put   unverified assertions
             (e.g. "these cannot be judged" ← answers a sub-question first)

**Keep**     one sentence accepting "cannot decide" as a legitimate verdict (no reason attached)
**Keep**     the names of downstream processing (the cost of inventing new vocabulary becomes visible, acting as back-pressure)
```

## 1-2. When passing materials, **attach a tag**

When passing materials to the gatekeeper (search results the replicator fetched, etc.), wrap them like this.

```
<<<FOUND hash=<hash of the task text> …materials… FOUND>>>
```

**The hook rejects materials whose tag does not match the task text.**

Why it is needed: cheap agents (replicator, clusterer, blind reader) **can be launched without passing the gatekeeper**
(cut by cost). In exchange, **what the materials were fetched for
can be known only from the tag.**

```
What can happen   using search results fetched for another question as material for this verdict
                  → **the record exists, but what it was fetched for is unknown**
```

The hook records the hash when the gatekeeper is passed. Verdicts are stored under `ratchet/gate/`
in `$XDG_STATE_HOME` (the OS default if unset), and
**the file name is the hash itself**.

## 2. Have the gatekeeper examine it

**Launch `vicara:gatekeeper` with Agent. Do not pass `name`**
(the hook rejects it; the reason is written there).

Pass:

```
the **full** task text   do not summarize. **Summarizing brings in the leader's frame**
your sealed answer       written in step 0
where the materials are  where to look
```

**Do not pass:**

```
your own view / the history / why you chose the question / what you expect
```

## 3. Follow the gatekeeper's verdict

```
Do not launch            → **do not launch.** Fix the question, or use another means
1 agent is enough        → 1 agent. Do not set up 2 reviewers
1 replicator is enough   → a replicator. **No review needed**
2 reviewers              → only now, 2 agents
```

**You cannot force it through.** Rule 2 of the hook stops it.

```
did not pass the gatekeeper            → rejected
the gatekeeper's verdict is NO_LAUNCH  → rejected
no verdict line                        → rejected
**edited even one character of the task text after passing** → the hash changes, so rejected again
```

If you do not accept the verdict, **fix the question and put it to the gatekeeper again.**
Launching without passing the gatekeeper is not an option.

## 3-2. **If 1 agent is enough, do not put it to the gatekeeper**

When the gatekeeper returns LAUNCH, the agent count is **always 2**. **There is no 1-agent option.**

```
until 2026-08-18   there was a path where the gatekeeper said "1 replicator is enough"
now                **that branch was removed** (the requester's decision; thoroughness chosen over cost)
```

**The 1-agent path did not disappear. It moved outside the gatekeeper.**

```
you know 1 agent is enough   → **do not put it to the gatekeeper; call the replicator directly**
                               the replicator is cheap, so rule 2 does not apply (it passes)
you are unsure               → put it to the gatekeeper. **If it passes, 2 agents**
```

**If you know "checking will settle it", no review is needed.** The gatekeeper is the agent that
judges that, and judging costs 25kt. **If the answer is visible, even those 25kt are unnecessary.**

### Why "every time when unsure" — **the numbers decide it**

```
one review round     **over 400k** (record)
one gatekeeper run   **18–32k** (measured; declared 25kt)
gatekeeper stop rate **62%** (165 / 267; all of the 1037 lines of `guard.jsonl`)

expected waste when skipping the gatekeeper   0.62 × 400k = **248k**
cost of the gatekeeper                        **25k**
→ **about 10×**. Once you are unsure, putting it is always cheaper
```

**Not "every turn".** Rule 2 requires **once per task-text hash**.

```
call       before launching reviewers or a replicator, **once per task text**
do not     everything else (ordinary work, research, implementation, checks where 1 agent is enough)
```

Changing one character of the task text changes the hash, and **you will call it again** (a by-product of rule 2).

### The gatekeeper's output has **two parts: binding and advisory**

```
**Binding**   the `VERDICT:` line. **The machine reads it and stops the launch**
              measured: **15** attempts to launch after NO_LAUNCH, all rejected
              → **downgraded to advisory, these 15 would have passed**

**Advisory**  "consequence — what to do instead". **The machine does not read it**
              the leader decides whether to follow it
```

**The advisory part sometimes leads straight to implementation.** On 2026-08-21, in the round that stopped a measurement design 3 times,
**4 concrete proposals were adopted as they were.**

## 4. Launch

Launch according to the gatekeeper's verdict. **Pass the marked block exactly as passed to the gatekeeper**
(if it differs, the hash changes and it is rejected).

```
1 replicator    vicara:replicator
2 reviewers     (not yet in the distribution)
```

Give each agent **only the task text and where the materials are**.

```
do not pass   what other agents said
do not pass   what the point of contention is (**especially** not to the replicator)
do not pass   your own view
```

**Launch them at the same time.** Starting the next after seeing one result makes them no longer independent.

## 4-2. Do not have the replicator check the gatekeeper's verdict

The gatekeeper shows line numbers: "the answer is at `<file>:<line>`". **It is a checkable claim, so
you will want to pass it to the replicator. Do not.**

```
may do       the gatekeeper judged "1 replicator is enough" → put the **original question** to the replicator (routing)
do not       have the replicator check the gatekeeper's **verdict itself** (verification)
```

**A line number can be checked by eye.** It is no reason to add an agent.
We once nearly designed these two mixed (carrying the predecessor's "the output is a candidate, so send it to replication"
straight into a gatekeeper that returns a single verdict).

## 5. Do not cluster yourself

When several agents return, **strip the source labels, mix them, and give them to another agent with only "group the same claims together".**

```
Reason   counting it yourself weights things by the order you read them
         in fact, there was a round where one point of contention was counted as two, distorting the record
```

Count the tallies **mechanically** from those clusters.

## 6. What comes out is a "candidate", not a "finding"

```
silence does not measure quality   even a cleanly written document gets findings (measured 7–11)
what can be measured               **the rate that stands up when replicated**
```

**Send them to replication, then let a person judge.**

---

## Records of this procedure being broken

```
Recorded lapse                                  Stopped now by
──────────────────────────────────────────────────────────────
launched with a name                            **rule 1 of the hook**
skipped the gatekeeper (once)                   **rule 2 of the hook**
forced through the gatekeeper's verdict         **rule 2 of the hook**
set a question while holding the answer (2×)    **stage 2 of the gatekeeper**
forgot to pass primary materials (once)         the gatekeeper (it has a field for what to pass)
own conclusion in the task text (3×)            **P18** (mechanized 2026-08-21)
clustered it ourselves (2×)                     **rule 3 of the hook** (mechanized 2026-08-17)
```

**The last one was "not stopped" when this table was written.**
It is a discipline for **after** running, so neither the gatekeeper (before launch) nor the hook (at launch) reaches it.

It was solved by **making "the moment it tries to finish" the detection point.**

```
PostToolUse  each time an agent completes with the same task-text hash, count 1
             **when the clustering agent completes, clear that pile**
Stop         if **2 or more** agents with the same hash are unprocessed, stop the turn
```

**An omission is invisible as an action.** `Stop` is the **action** of "ending the turn", so
only there can "what was not done" be seen.

Measured (all of the 1029 lines of `guard.jsonl`): `deny_unmerged` fired **3 times**.

**All of these are disciplines the leader wrote itself.** So instead of a procedure,
wherever possible they are mechanisms (`hooks/`, `tools:`).
The rest is written here. **This only works if it is read again.**
