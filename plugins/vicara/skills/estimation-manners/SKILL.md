---
name: estimation-manners
description: >-
  Steps for giving people an estimate of time, count or cost, and for the moment before starting a long job.
  Derive the estimate from a formula and today's numbers, and check it against the 11 NG items before replying.
  Use before saying "it will take N minutes" or "there are N items", and before starting a long run or collection.
egress: none   # nothing leaves; reads only the job being estimated and this skill
purpose: return an estimate in a form that shows what it came from (the formula and today's numbers put into it)
goals:
  - derive the estimate from a formula with today's numbers, not from the previous result
  - before a long job, check the count and the order
  - check against the 11 NG items before replying
constraints: []   # no constraints imposed from outside (laws, terms, customer rules are outside this skill)
---

# Estimation manners

This skill is the procedure for returning an estimate of time, count or cost in a form that shows what it came from.
If research-manners is "how to look things up", this one is "how to make an estimate".

Reply in the language the person writes in, not the language of tool output or notices.

## 1. Decide before estimating
1. Write the **formula** (e.g. time ≈ count × seconds per item ÷ parallelism).
2. **Measure today's numbers** that go into the formula (count the items; use today's seconds per item).
3. List **all previous measured runs** (do not pick just one).

## 2. Check before replying (11 NG items)
If one applies, fix it as shown on the right before replying.

| # | NG (do not) | Example | Fix |
|---|---|---|---|
| 1 | Reuse the previous run's time as is | Last time took 38 min so you said 38 min; the amount had grown and it took 80 min | Put today's numbers into the formula. Show previous results together with their conditions (amount, speed, parallelism) |
| 2 | Drop an inconvenient result and quote a range | From 5 runs of 32–66 min you dropped the 66 and said "32–39 min" | List every measured run. If you drop one, say which and why |
| 3 | Extrapolate the whole job from the starting speed | Computing a marathon time from the speed of the first km | Measure whether the speed changes, at the start, middle and end, before estimating |
| 4 | Use an average speed for something that slows down | You used the 34 s average per item, but later items took 42 s | For things whose speed changes, estimate per segment |
| 5 | Decide why something stopped without checking | You thought it stopped at the item cap; it stopped at the round cap | Read where it stopped (which limit it hit) before writing |
| 6 | Start a long job without counting | A one-line fix grew to 332 test targets and a 2.5-hour estimate | Before starting, count the items from a listing |
| 7 | Ignore orderings that force a redo | You edited a document after the test, so the test (45 min) ran again | Finish the edits first, then run the long job once |
| 8 | Skip a 2-minute check and check inside the long job | You skipped the check and found the mistake after a 29-minute job | Before a long job, try one item small |
| 9 | Write a length or size you did not measure | You wrote "a year" but it measured 32 days | Measure periods, sizes and ratios before writing them. If you cannot, label them as an estimate |
| 10 | Trust a remembered rule of thumb over a measured number | Right after measuring 9.9×, you overrode it from memory and started a 12-hour job | When a measurement and a belief disagree, take the measurement and measure again |
| 11 | Estimate an import or large merge from the number of conflicts | An estimate for a second upstream import listed conflict counts (82, 12, 90) as its basis, but the import with only 12 conflicts had taken 2.5 days (2026-12-02) | Estimate from how many rules disagree between the two sides, and whether the PR's scope can be held (see git-manners item 15) |

Items 9 and 10 are the same as items 6 and 5 of research-manners.

## 3. How to reply
- With the estimate, write one line each for the **formula**, **today's numbers you put in**, and **all previous measured runs**.
- Label numbers you did not measure as "estimate". Follow the reporting rules of skill plain-writing.
