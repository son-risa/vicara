# 07: Requirements of the operation flow

We start from the premise that **skills are not written; they are born from work.**
The user's work logs are the source: each week pick up candidates, turn them into skills, have them used,
improve them again each week, and split them when they grow fat. This document sets the requirements of that cycle.

**Write it in a form that does not depend on the runtime.** What can be observed in qm and in Claude Code
differs, but that is absorbed by the declarations in `platform/*.json` (§C).

---

## The overall picture

```
1  The user enters "what they want to do"
2  If there is no skill, the model does the work on the spot
3  By trial and error it either gets there or breaks off
4  Pick up candidates from the logs                ← **this is the core**
5  Each week present the candidates and ask what is wanted
6  Write the initial purpose from the template and register it in git
7  The runtime imports it and use begins
8  Each week an improvement job runs
9  Make the purpose concrete, improve docs and scripts, and open a PR
10 The skill manager decides whether to merge
11 Propose separating a skill that has grown fat (the final decision is a person's)
12 Manage the scope of supply per organization unit
```

**Only 4 is different in nature.** The others work once built, but for 4 we do not know whether the precision will be there.
So before building 5 onward, measure 4 on real data (§E).

---

## A. Functional requirements

| # | Requirement | State（状態） | Basis / location |
|---|---|---|---|
| A1 | Cut **units** out of the work logs | **None** | §D2. This is the core |
| A2 | **Order units by how candidate-like they are** (not classification) | There is a signal | §D2m. At 30% precision this is not automatic classification. Build an order for people to look through |
| A3 | Present candidates with evidence, and collect what is wanted | **None** | §D4 |
| A4 | Create a new skill from the template | Exists | `scripts/new_skill.mts`, `purpose` / `goals: []` already made required |
| A5 | Check distributability | Exists | `check_skill.py` (36 finding codes) |
| A6 | Measure use | Exists | `analyze_weekly.mts` (6 judgments, not-performed with reasons) |
| A7 | Fail when the link between purpose and implementation breaks | Exists | `TARGET_UNMEASURED` and others (`docs/00`) |
| A8 | Propose improvements and make them PRs | **None** | §D5. **Deliberately not started** (waiting for real data) |
| A9 | Propose separation | There is a signal | `TARGET_UNTRACED`. A person decides (§D6) |
| A10 | Propose retirement | There is a judgment | `dead skill`. Not connected to the job (§D10) |
| A11 | The runtime imports skills | **None** | A feature of the runtime side |
| A12 | Manage the scope of supply | **Not to be built** | §D8. Only the record field is kept |
| A13 | **Check that the right skill is chosen** | **None** | §D2n. Needed once there are more than 10 skills, or at separation |

---

## B. Non-functional requirements

```
Precision      If 4 has many false positives, 5 fills with noise and stops being read from week 2
               → Declare a threshold, and in weeks that do not meet it, put out no candidates
Review load    Have upper limits on PRs and candidates per week. If exceeded, do not put them out; carry them over
Frequency      5 and 8 are on the same scheduler. Weekly is the default
Failure default **Put out nothing.** In a week with nothing to put out, say flatly "none"
Personal info  Leave no raw values in aggregates. The number of people is enough for the denominator (§D9)
Reproducibility Output becomes something else when rebuilt. **Keep past output**
```

The last 1 of these is based on measurement. The analyzer changes by the day, and passing the same input
through today's analyzer does not reproduce the output of that time.

---

## C. Observation requirements (requirements on the runtime)

Not features of skill-ops, but **what the runtime must be recording**.
Declare it in `platform/*.json`, and do not perform judgments that depend on missing items.

| Record | Use | qm | Claude Code |
|---|---|---|---|
| Supply (could be used in that turn) | denominator | Yes | No |
| Use (reference observed from outside) | numerator | Yes | Count only |
| `principal` | **denominator of the people supplied** | Yes | No |
| `scope` | execution context (personal / org) | Yes | No |
| `detector` | version of the instrument | Yes | — |
| `session` / `turn` | co-occurrence, cutting out units | Yes | In the transcript |
| `tokens` | cost | Yes | In the transcript |
| Cut-off report | condition for additive measures to hold | Yes | Not applicable |
| Conversation text | **cutting out units and classifying candidates** | To be confirmed | In the transcript |

**The bottom row is the premise of 4.** If the conversation text cannot be read, units cannot be cut.
Claude Code has transcripts. Whether qm can is unconfirmed.

#### The "No"s in this table were wrong (measured 2026-08-15)

The table above compared **only qm's supply log and cc's `skillUsage`**.
Compared with cc's records as a whole, it is the other way round.

```
                qm's supply log         cc
tokens          3 kinds                 **10 kinds** (cache_creation / service_tier / speed …)
Conversation text None                  **Present** (2,164 files, 239MB)
Per 1 tool call None (counts only)      **Present** (tool_use / tool_result.is_error)
Before/after edits None                 **Present** (file-history 16.5MB)
Execution context scope                 cwd / gitBranch / version / entrypoint
Duration        elapsed_ms (per turn)   durationMs (**per call**)
```

What only qm has is `principal` / `scope` (the denominator of multiple people), `used` / `via`,
`detector`, and the cut-off report.

```
qm    **Declared observation**   Fewer, but the meaning is defined and does not mix
cc    **Raw records**            More, but the reader decides the meaning
```

**Not "qm has more" but "qm is better organized".**

#### And cc has no items for improvement

Of the 83 keys in `~/.claude.json`, most are UI state and experiment delivery; the only ones about skills are
`skillUsage` (count and last-used date) and `agentLastUsed`. There are zero fields for quality,
success or failure, or points to improve. Nor is there anything under `.claude` that looks like derived analysis results.

> **Having a record and measuring are different things.**

What to do is not "start taking new logs" but **"build consumers for the logs that already exist"**.

---

## D. Constraints

### D1. Do not make a state out of what cannot be observed

```
Reached       Ended with verification passing
Broken off    Did not get to verification; the purpose changed
Ongoing       Still running
Undecidable   No evidence for either    ← **always have this**
```

If you want "up to release" as the point of arrival, **first check whether release shows up in the logs.**
If it does not, that boundary cannot be chosen now.

The boundary itself is declared in `purpose`. Success and failure change with where you draw
the line of the job, so it may differ per skill.

### D2. Cut a unit "where a verification that can fail has ended"

```
Start    a user instruction bringing in a new purpose
End      verification passed, or the purpose changed
Inside   all the trial and error is included
```

**Do not cut out digressions.** Even if the topic strays, if the work after it changed, it is
part of the cause. There is a real example — the discussions of Agent Plugins and Palantir were digressions
from the point of view of the collection work, but naming and design policy came out of them and the implementation changed.

Instead, put marks inside the unit.

```
contributing / non-contributing / undecidable     The judgment is not about the topic but "did the work after it change"
```

**Do not classify in the 1st version.** Stacking a classifier on a splitter whose precision is unknown
multiplies the errors. Make every turn "unclassified" and only prepare the field.

### D2b. The splitting measure has no coverage (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2c. Word continuity can cover 92% (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2d. The label is "the purpose in a word", not S/D (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2e. Keep a unit whose record is elsewhere as undecidable

The 1 case that could not be decided did not have 2 purposes; **its substance was not in this
record.** The utterance was only "look at the log of another session", and the substance of the judgment
is over there.

```
reached / broken off / ongoing / undecidable (no evidence)
                                 undecidable (**substance is elsewhere**)  ← added
```

This is not a state of §D1 but **a property of the record**. Count it separately.

**Replication (verification by another agent) raises quality, but at a price:
"why it got better" is not left in the record.**

A real example. The review of 2026-08-14 found a raw value of `principal` leaking.
The result was large, but its reasoning is in the cloud session, which cannot be
read from here (403). **It remained only because a person transcribed the text.** Without that transcription,
only "it was pointed out, so we fixed it" would remain, and why the check was placed at the
write boundary could not be reconstructed later.

```
Convention   Write the conclusion of a replication **back into your own record.** Do not leave only a reference
```

### D2f. Do not choose what to label from "places where opinions split" (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2g. "The substance is elsewhere" is a property of a turn

In §D2e it was written as a property of each unit, but the actual label was this.

```
"The purpose is to create a skill that uses Actions, **but** having noticed
  that qm has a mechanism for it, it is replicating on qm"
```

**It moves elsewhere partway through the unit.** So keep "elsewhere" not as a property of the whole unit but
**as a property of that turn**. To the per-turn marks prepared in §D2 (contributing /
non-contributing / undecidable), add **elsewhere**.

```
contributing / non-contributing / undecidable / **elsewhere (the substance is not in this record)**
```

Even if the unit as a whole reached its goal, turns whose basis is not in the record can be mixed in.
Put such a mixed unit forward as a candidate under "reached", and when the purpose is written in step 6
**you end up writing a summary with no basis.**

### D2h. There are 3 kinds of unit. 2 become candidates, 0 may be thrown away (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2i. A checking-type unit leaves facts, not procedures

Looking at the labels of self-contained units, there were 2 types of purpose.

```
Making type    "collect with an upper limit of 100", "sort out the analysis axes and tidy the skill"
Checking type  "confirm that warmup is needed", "confirm it completes even past 1000 items"
               "understand that main cannot be protected on Free"
```

The checking type produces no deliverable, but it produces **facts**. Only the destination differs; it is a candidate.

```
Making type   → compress the procedure (scripts, procedures in docs)
Checking type → write back the **facts** (constraints, thresholds, premises)
```

The definition of reaching changes too.

```
Making type    verification passed
Checking type  **an observation that could be refuted was made, and a fact was established**
Broken off     a question was raised, but it ended without measuring
```

**A real example (2026-08-14).** "It completes even past 1,000 items" was measured
(1,877 items in 23 minutes, stall=0, speed 4.1→1.6 items/second). But
the collector's `docs/13` still said "it stops finishing within a practical time",
and `docs/14` still had "targets of more than 1,000 items are not measured".
**It reached the goal, but there is no product.**

This can be picked up by machine.

```
Candidate condition   a unit with an observation but no edit after it
```

To tell it apart from a one-off status check ("has the collection finished?"), use §D2's
"did the work after it change". **What should have changed but did not**
is what this miss amounts to.

### D2j. The starting point that produces a deliverable is "a problem" (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2j'. "Just pick up problems" was wrong (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2j''. What rots and what does not

Line up what survived and what broke on the same day, and the difference is clear.

```
Rotted        docs/13 "it stops finishing within a practical time"  opposite to the facts for 2 days
              docs/14 "more than 1,000 items not measured"          stayed old though it was measured
              → **nobody noticed either of them**

Did not rot   warmupOrReplace / isPanelDead / verifyIdentity / NO_CARDS_STOP
              check_skill's finding codes / judgements_expected / --self-check
              → They fire. They have a denominator. If they break, they fail
```

The difference is not "document or implementation" but **whether it can fail**.

> **Improving a skill means turning experience into "expectations that can fail".**

A document records "this is what we believe", and a check records "it must be like this".
The former rots silently; the latter fails when it rots.

And that conversion happens **when it hits something that can say no**
(the actual page, hundreds of targets, CI, a reviewer, the user). That is why it cannot be predicted
from 1 utterance. The moment is not in the utterance but **where the claim collided with reality**.

### D2k. Context compaction erases the starting point

In 1 of the 15, the starting point was a context-compaction summary. It was the largest chunk,
8 files written in 28 minutes, and **the original conversation is not in this record.**

```
All 1,035 sessions     12 traces of compaction
This session alone     5
```

Rare overall, but **concentrated in long sessions.** And skills are made in
long sessions, so it cannot be ignored.

The same structure as §D2e's "the substance is elsewhere" **happens even within one session.**
What is more, a summary is irreversible, and the reasons for a judgment may not remain.

```
Reason for undecidable   the substance is elsewhere (another session)
                         **the starting point was lost to compaction** (within the same session)
```

### D2m. Candidates are "ordered", not "classified" (measured 2026-08-15)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2n. "Correctness of selection" was missing (2026-08-15)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2o. Keep tests. Right now they are thrown away (2026-08-15)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D2p. The router is the 3rd "match between declaration and implementation"

What happens to loose coupling once selection (§D2n) is brought in? **Skills stay loosely coupled with each other,
and the coupling gathers in the router.**

```
Until now                Skills do not know each other (CROSS_SKILL_PATH is FAIL)
Selection brought in     **The router knows every skill**
```

And that is where it rots. gbrain's `RESOLVER.md` is 15KB, and **a skill for compressing
the router** (`functional-area-resolver`) exists separately. They have already
run into that problem.

**But they do not measure compression by "readability".**

```
Step 6 (MANDATORY): Verify routing accuracy
A/B eval: the dispatcher pattern beats compressing a plain table
+35.4pp retrieval improvement / 49.2% token reduction
```

**Compression is free. But if selection accuracy drops, it fails.** This is the key point;
instructions like "keep it under xx lines" or "split it into xx and xx" alone
**cannot say that nothing was broken.**

So the convention becomes this.

```
Do not maintain the router by hand. Generate it from the skills' declarations
Check for drift between the generated output and the declarations
**Decide whether compression is acceptable by selection accuracy. Not by line count or readability**
```

After `--self-check` (convention ↔ checker) and `--check-invocations` (CI ↔ scripts),
this becomes **the 3rd match**.

#### Culling is needed

Line things up in the metaphor of evolution, and you can see what is missing.

```
Variation    generating splits and compression    gbrain ✅ (skillopt)
Fitness      **a measurable goal**                gbrain ✅ (routing-eval)
Culling      folding what is not used             gbrain **not found**. 70 skills, only ever growing
```

**With only variation and fitness, it keeps growing.** §D10's retirement (`dead skill`, with a denominator) becomes
more important after a culling mechanism is brought in.

### D3. "Reached" and "broken off" are different kinds of candidate

```
Reached      the procedure already exists → **compress** it and it becomes a skill
Broken off   there is only a purpose      → nothing to do but create one anew. There is nothing to compress from
```

The latter can only write `purpose` and ends up with `goals: []`. That is the right state.

### D4. The survey shows evidence. Declare a threshold

```
Bad    "Do you want to turn this into a skill?"
Good   "4 times this week, 28 minutes contributing (12 minutes excluded). As a skill, next time it would go like this"
```

The default is "no". "Yes" in 1 click. **Send inflated evidence and you lose trust
after 1 time**, so always state the excluded part alongside.

Declare the threshold in the same form as `docs/02`, with the conditions for it to hold. In weeks that do not meet it,
put out no candidates.

### D5. The improvement job can put out "nothing"

Make it a mechanism that puts out a PR every week, and **putting out a PR becomes the goal in itself.**

```
A week with no accidents   say flatly "nothing to improve this week"
A week with a PR           **always quote the logs that were the basis**
```

A PR without a quote is failed mechanically. It is the only way to prevent mass-produced plausible improvements.

### D6. The signal for separation is mechanical; the decision is a person's

`TARGET_UNTRACED` (a detection not tied to any phrase of the purpose) is the candidate signal.
**Whether to split is a bet on future reuse, so measurement gives no answer.**
Nor is it a survey. It is a design decision, so the skill manager decides.

**But 1 person alone is not control (§D11a).** If there is only 1 manager, name
a 2nd person. If you cannot name one, this line is a placeholder.

### D7. Ensure loose coupling not with a schema but with "a declaration of needed fields + not performed"

```
Bad    The consuming side knows the whole output format of the producing side. Fails on missing data
Good   The consuming side declares the fields it needs **per analysis**, and if they are missing, only that analysis is
       "not performed (missing fields: …)"
```

Use the form of `judgements_expected` and `not_measured` as is. **It does not fail on missing data,
and does not let missing data be misread as 0.** No schema negotiation or maintenance is needed.

Skills do not know each other's names. `CROSS_SKILL_PATH` is FAIL.
Whether to combine them is decided by the user's instruction.

### D8. The denominator is `principal`. Not the installation location

```
Count by installation location   50 people in the org → even if only 45 worked this week, the denominator is 50
Count by principal               people who appeared in the supply records = people actually supplied that week
```

A specialist skill handled by 1 person correctly comes out as `1/1 = 100%`. **Specialized is not dead.**

`scope` is **the context that turn ran in**, not the installation location. Mix them up and you
get the denominator wrong. Installation scope is not required.

### D9. Leave no raw values in aggregates

`principal` is an email address, and it also gets into the identifier part of `scope`.
Pseudonymize at the time of import, and do not store raw values. **It is not anonymization** —
the same person gets the same id. That is needed for counting.

Check with the contract test that no email address is mixed into the output.

### D10. Have a path to retirement

There is adding (5–7) and splitting (11), but **folding** tends to be missing.
The `dead skill` judgment already exists, so include an archive proposal in the improvement job's output.
Who decides a removal, and what must be compared first, is in [the stages of an improvement](../../../docs/improvement-stages.md) (stages 8 and 9). In this repository, step 10 follows that table too (stage 6).
If the scope of supply is divided, "dead in A, alive in B" becomes a normal state.

### D12. The place of making and the place of using are different (measured 2026-08-14)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D11a. "A person decides" only becomes control with 2 parties (measured 2026-08-15)

**この節の本文は `docs/07a_operation_flow_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### D11. Bring in HITL only after declaring the condition for stepping down

At first, put a person into the judgment of 4. **The person's labels become the answer, and the detector's precision can be measured.**

```
When bringing it in   write at the same time "once precision passes X% over N labels, switch to sampled checks"
```

If you do not write it, it either stays forever or one day comes off for no clear reason.

**And if only 1 person labels, that person's bias becomes the answer as is**
(§D11a). There is a real example — the same 5 cases, labeled 2 times with different information shown,
**changed answers in 4 cases, and 1 was reversed** (§D2d). If 1 person's 1st pass had been
treated as the answer, a wrong label would have become the standard.

---

## E. How to proceed

```
Step 1  this document                                       ← we are here
Step 2  decide the contract of a candidate record (what 1 record holds)
Step 3a **build the splitter, and match it against commit boundaries**  ← one round done (§D2b)
        A commit is an independent answer, where a person judged "one break".
        But it exists only for work that succeeded, so the broken-off side needs a person's labels.
        **Measurement showed this measure covers only 6% of the boundaries (§D2b).**
        Next, add variants to make opinions split, and have a person label the boundaries where they split
Step 3a' **trace back from the deliverables** (§D2h). The times at which 14 documents and 27 scripts were written
        remain in the transcripts (confirmed by measurement).
        The deliverable itself is the answer, so there is no need to ask a person about boundaries.
        But it covers only 16% of generation and improvement
Step 3a'' **aggregate units of only running and observing as records of success** (74%)
        They become the ledger's denominator, the survey's evidence (§D4), and the input of dead skill
Step 3b measure the precision of candidate judgment on the split units. ← **one round done (§D2m)**
        Features of the course of work help (withdrawal 4.4 times), but the best precision is 30%.
        **Give up automatic classification, and make it ordering.**
        Broken-off work appears in neither, so make up for it with a person's labels
Step 4  if the precision is there, build 5, 7 and 8. If not, rebuild the splitter
```

**3a comes first.** If the units are not right, the precision on top of them means nothing.

---

## F. Undecided

```
Whether the conversation text can be observed on the qm side (§C bottom row)
The contract of a candidate record (Step 2)
Upper limits on candidates and PRs per week (§B)
The threshold for stepping down from HITL (§D11)
When to build management per organization unit (§D8. The field is already kept)
```
