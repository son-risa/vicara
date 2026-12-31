# The stages of an improvement

The only copy of this table (decided by the owner, 2026-12-26). Other documents point here instead of repeating it.
Japanese: [improvement-stages_ja.md](improvement-stages_ja.md), a translation; this file is the original.

It covers every change to anything that guides or stops an AI here. Gates, manners (skills), subagents, settings and the shape of a tool are examples, not the full list.
"idp" and "vicara" below are two AI conversations that work for the owner: idp is responsible for the whole flow, and vicara does the work.
If you come from outside, open an issue or a pull request; you do not need to pick one of them. Changing this table needs idp's agreement.

## The nine stages

| stage | starts when | passed on when | decided by |
|---|---|---|---|
| 1 Record | a failure happens | three things are written: what was asked, what happened, and what it should have been | – |
| 2 Sort | once a week | the kind and the count are known, and whether something already stops this failure | vicara |
| 3 Choose where to fix | the same kind has come up twice; a failure that cannot be undone starts at one | there is one place and a one-line reason, and the six lines of the ticket are filled in | vicara |
| 4 Try it small | the ticket is filled in; where the owner is asked first ("When to ask" below), the owner has agreed to the trial | there are numbers compared with doing nothing | vicara |
| 5 Check with other eyes | the numbers of stage 4 are in | someone other than the maker wrote what got better, what got worse, and the tokens per job | another agent of vicara |
| 6 Adopt or not | stage 5 is done | adopt or drop is written, with the reason | idp; the owner if any of conditions 1 to 3 below applies |
| 7 Ship | it is adopted | the ticket has the date, the version and the review date, and the same pull request changed the requirements, promises and documents involved | vicara |
| 8 Review | the review date on the ticket | keep, fix, or candidate for removal is written | idp |
| 9 Remove | stage 8 made it a candidate, or the model changed | there is a comparison with it removed; its promises are marked retired, not deleted, and the same pull request changed the documents | idp; the owner if any of conditions 1 to 3 below applies |

## When to ask the owner

Only when one of these applies. The kind of mechanism does not matter.

1. It weakens or removes a guard on an operation that cannot be undone.
2. It widens what an AI may do without permission.
3. It costs more money, visibly raises the weekly usage (1% or more, for now), or sends something outside.
4. It adds a new kind of mechanism, or a new kind of setting to vary, to what we compare. The kinds of setting we already vary are listed in [knobs.md](../plugins/vicara/data/knobs.md); a kind not listed there is new.

If none applies, idp decides and tells the owner once a week, all together.

When to ask:

- Conditions 1 to 3: when adopting or removing is decided (stages 6 and 9).
- If the trial itself meets any of conditions 1 to 3 (it really turns a guard off, widens permission, costs that much money or usage, or sends something outside), ask before the trial too. The same holds for the comparison before a removal (stage 9).
- Condition 4: before the small trial (before stage 4), because asking later wastes the trial if the answer is no. If it turns out during a trial that the kind is new, stop there and ask.
- A yes before a trial allows the trial, not the adoption. Adoption is decided at stage 6: by the owner if any of conditions 1 to 3 applies, by idp if only condition 4 does, and idp puts the result in the weekly report to the owner.
- If the answer is no, write the reason on the ticket and close it. A no to a removal leaves the thing in place.

This table decides who chooses. It does not switch off a gate: where a gate, a skill or a repository rule leaves something to the owner
(the promise ledger, a merge, the model or the compaction window of a conversation, law, secrets), it is still the owner's until that rule is changed.
Whether adding or removing a gate goes to the owner is decided by the four conditions above. That is about who chooses:
even when none of the four applies, retiring its promises and merging still need the owner's words, as the rules stand now. The next section is the only exception.

### Exception: retiring or rewriting a promise is reported afterwards (a trial)

Decided by the owner on 2026-12-31. It starts on 2026-12-31 and is reviewed on 2027-01-02, by replaying four weeks of records and looking at the two days of use.
**If the owner takes back even one of these changes, we go back to asking first.**

When all five of these hold, go ahead without asking and report afterwards. If one is missing, ask first.

1. The promise being retired or weakened has another promise that turns red on the same failure, or a reason why none is needed.
2. A reviewer other than the author found nothing to fix, and that reviewer broke the replacing test to see it turn red.
3. The checks on GitHub are green.
4. The numbers of the weakened promises are in the gate's record.
5. That day's list of what the AI decided by itself has a line saying what was changed, why, and how to undo it.

A promise that guards secrets, publishing, discarding changes, production, money or personal data is still asked about first, even when all five hold. So is a change to a gate's own files, and any change that meets one of conditions 1 to 4 under "When to ask the owner". The rules for merging are not changed by this exception.

The word that the promise gate reads (`allow PROMISE`) has not changed. This exception only changes whether the AI asks the owner for it: passing the gate still takes a word of permission that has not expired.

## The ticket

Every fix that is added carries this ticket. Open a draft pull request at stage 3 and write the ticket in its description.
A fix that does not change the meaning, such as a typo, needs no ticket: give the reason in one line of the pull request, and the reviewing agent checks that it holds. When in doubt, write the ticket, because a rewording alone can change what an AI does.

| line | what to write |
|---|---|
| 1 The failure to stop | who, when, and what happens to them |
| 2 The number to watch | how it is counted, its value now, and out of how many |
| 3 The number that must not get worse | only one |
| 4 The review date and the passing line | the date, and the value at which it stays |
| 5 How to check | one of the three ways below |
| 6 Tokens | the expected change per job, and at least one way to reduce it |

- An empty line stops the merge; until there is an automatic check, a person or the reviewing agent looks for it. A number not measured yet passes if the line says "not measured" and the day it will be measured.
- The gates that were already here do not all have to get a ticket at once. Start with the ones being changed next and the ones that cost the most.

## Three ways to check (line 5)

1. A failure that happens often (about 20 a week or more): compare the real numbers before and after.
2. A failure that happens rarely: replay past logs and compare on prepared scenes. Do not wait for a week of real numbers.
3. A failure that cannot be undone: see whether it is stopped, with past accidents and mutation testing (break the code on purpose and see whether a test fails).

## Reviews come three days after shipping

The review date is three days after shipping unless there is a reason for another. Count with a script first; another agent reads only what
missed the passing line. If there are too few cases, write "cannot tell yet" and first replay past logs (the second way); if that does not
settle it, set the next date. Do not write "it got better" while the cases are too few. Dates set before 2026-12-28 stay as they are.

Three numbers here are provisional and looked at every week: "twice" in stage 3, "1% or more", and "20 a week or more".

Once a week idp looks at three things: what is stuck because it does not meet the condition to be passed on, how many days the oldest
one has waited, and what is past its review date.
