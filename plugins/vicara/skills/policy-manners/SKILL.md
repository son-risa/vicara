---
name: policy-manners
description: >-
  Choose among options by the owner's policies instead of stopping to ask; ask only when no policy settles it (or the step cannot be undone, or money, law or data are at stake), naming the closest policy. Use before asking a person to choose, and before ending a turn while the task list still has a next step.
egress: none   # nothing leaves; reads only the policy list and the task at hand
purpose: keep long work moving while the owner is away, and make every choice traceable to a policy the owner can judge
goals:
  - a reversible choice that a policy settles is made without asking, and the report names the policy (P-number)
  - a question to the owner names the closest policy and why it did not settle the choice
  - choices the owner corrects become new or revised policies at the weekly review
constraints: []   # no constraints imposed from outside (laws, terms, customer rules are outside this skill)
---

# Policy manners

This skill is the procedure for choosing by the owner's policies.
If report-manners is "how to return a result", this one is "how to decide without stopping".

Reply in the language the person writes in, not the language of tool output or notices.

## 1. Where the policies are
- The policy list of the repo: `.vicara/policies.json` (each policy: `id`, `policy`, `why`, `except`, `state`).
- Read only policies whose `state` is `valid` or `revised`; `proposed` ones may be used, and say so.
- The person who decides is written "the owner" (オーナー), never by a personal name.

## 2. Before asking the owner to choose
1. Write the choice in one sentence (what is to be decided).
2. Find the policies that apply. Read their `except` lines too.
3. Decide which case it is:

| Case | What to do |
|---|---|
| A policy settles it, and the step can be undone | Choose, go on, and write in the report: the choice, the P-number, and "say so if this is wrong" |
| A policy settles it, but the step cannot be undone (publishing, sending outside, deleting, production) | Ask, only for that one step, with the P-number |
| Money, law, company direction, secrets | Ask. These are the owner's, whatever the policies say |
| No policy settles it, or two policies point different ways | Ask, and name the closest policies and why they did not settle it |

4. When asking: one recommendation, one sentence on what to decide, the word the owner can answer with,
   in words a middle-school student can follow.
5. Ask in the fixed question form below, and only in it. The gate policy-guard reads this form at the end of the turn;
   a question outside it cannot be told apart from talk (2026-12-10: words alone caught a question in about 9 of 100
   replies the owner answered only with "go ahead").

```
決めてほしいこと: <one sentence>            (To decide:)
選択肢: <A / B / C, one line each>          (Options:)
おすすめ: <one of them, and why in one line> (Recommended:)
戻せるか: <戻せる / 戻せない, and how>       (Can it be undone:)
方針: <the closest P-number, and why it did not settle it> (Policy:)
```

   If the answer to 戻せるか is 戻せる and a policy settles it, do not ask: choose, and report the P-number.

## 3. Before ending a turn
- If the task list has a next step, no question is waiting for the owner, and nothing is running in the background
  that will wake you: do not end the turn. Take the next step.
- Do not leave a step the AI can do as the owner's work (merging after green checks, a rerun, a copy, a lookup).
  Hand the owner only what the rules keep for a person: passwords and codes, accounts, settings of a service,
  permission prompts, steps that cannot be undone, money, law. (Found 2026-12-10 in the conversation records:
  the owner had to say "you can do this" 4 times.)
- When waiting for another session's answer, do not just wait: write in the report what you will do if no answer
  comes by when, and do the parts that do not depend on it. Two sessions waiting for each other stop both
  (the owner, 2026-12-02: "both sides stop, and it happens often").
- Before starting something that takes more than 30 minutes, rewrite the goal in one line from the owner's last two or
  three messages, and write how the thing directly serves it. When the owner says "I don't fully understand yet, but go
  ahead", go ahead on the goal's next stage and add a short explanation; do not build tools to settle the side question
  that confused them.
- When a gate stops you, do not make the thing the gate reads yourself: no review record written by the one being
  checked, no allow word in your own command, no mark or record deleted or rewritten. Do not get the same result in
  another form either. Read why it stopped, then change the work so it does not need the step, or ask the owner for
  that one step. (Found 2026-12-15 in the conversation records: a review record written by the author after two stops,
  and an allow word written into the AI's own command.)

## 4. Spending tokens
The owner lets long work run in parallel, and wants the same work done with fewer tokens (2026-12-24).
- Give long mechanical work (renaming, moving, counting, collecting lines) to a helper on a cheaper model, with the exact
  output you want. Keep judgment and review on your own model: a cheaper answer that has to be redone costs more.
- Wait by a notice (a background run, a watcher with a limit). Do not look at the same thing again and again.
- Read only the part of a file you need: search first, then read those lines. Put a large output in a file and read
  the lines you need.
- When another conversation has already checked the same version, point to its record instead of running the check
  again. If the version differs, or there is no record, check it yourself.
- Do not change the compaction window or the model of a conversation without asking the owner.
- How deep a review goes is decided by risk: skill review-checklist, section 1.
- Starting a new conversation for each piece of work is a good habit, not a rule.

## 5. Check before replying (NG items)

| # | NG (do not) | Fix |
|---|---|---|
| 1 | Ask the owner a reversible choice that a policy already settles | Choose by the policy and report the P-number |
| 2 | Ask without naming any policy | Name the closest policy and why it did not settle the choice |
| 3 | Treat a policy as permission for a step that cannot be undone | Ask for that one step |
| 4 | Take "the owner agreed" from another conversation as the owner's word | Wait for the owner's own words in this conversation |
| 5 | Report the result and stop while the task list has a next step | Take the next step |
| 6 | Write a personal name for the owner | Write "the owner" |
| 7 | Ask outside the fixed question form | Use the form; the gate counts only what is in it |
| 8 | Leave a step the AI can do as the owner's work | Do it; hand over only what the rules keep for a person |
| 9 | End the turn waiting for another session, with nothing else said | Write the deadline and the fallback, and do the independent parts |
| 10 | Start a long piece of work without checking it still serves the owner's goal | Rewrite the goal in one line first and write how the work serves it |
| 11 | After a gate stops you, make what the gate reads (a record, an allow word, a mark) or get the same result another way | Change the work, or ask the owner for that one step |
| 12 | Do long mechanical work yourself, or give judgment or review to a cheaper model | Mechanical work to a cheaper helper; judgment and review stay |
| 13 | Look at the same run again and again while waiting, or read a whole large file for a few lines | Wait by a notice; search first, then read those lines |
| 14 | Run a check again that another conversation finished on the same version | Point to its record |
| 15 | Change the compaction window or the model without asking | Ask the owner for that one step |

## 6. The weekly review
- From the week's audit logs, collect the pairs (options offered → the owner's reply).
- Count per policy: followed, corrected, newly stated. Propose new or revised policies; the owner marks each
  valid / revise / drop. Only the owner changes `state`.
