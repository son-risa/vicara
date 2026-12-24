# 16: An accounting of the letters that arrived from qm (2026-08-21)

Letters `qm-to-skill-*.md` have been arriving from qm.

> **Their location changed** (2026-08-22; qm moved them).
> From directly under the user's home → **under `legacy/` in the letters' folder**. **They were not renamed.**
> They do not appear in the `handoff.mts` index (they do not match `^\d{4}-\d{2}-\d{2}-` of `NAME`).
> **"Do not go back" is being kept.**
>
> **The current count is not written here.** To count them,
> count `legacy/` in the letters' folder (where `DIR` in `handoff.mts` points).
> A number written in a document **stops being a fact every time things move**
> (the same shape as when `docs/11 §1.8` was made into the family ledger).
> The accounting below counted **37 letters as of 2026-08-21**. **Read it as the record of that day.**
We counted **which of them were written back to the repo**.

**There is no "mechanism that counts the letters that arrived" on either side.** This document is a record of
doing that mechanism's job once by hand.

---

## 0. Denominator — **of the 37, 6 were opened and read in full** (as of 2026-08-21)

```
Read in full   6   exp3-review, gatekeeper-naming, mechanism-defects, name-in-sdk, porting, ratchet-in-qm
Not opened     31  **the verdicts below rest only on machine matching**
```

**For the ones not opened, "not written back" cannot be asserted.**
The table below is **a screening, not a conclusion.**

---

## 1. How the matching was done

```
Match from   **all** bold phrases of each letter (`**…**`, 6 to 40 characters)
Match to     the whole repository, **356 files** / 3,493,565 characters (excluding .git and node_modules)
Measure      the share of bold phrases that **exist in the repo with the same spelling**
```

**This is a proxy measure.** If the text was rewritten in our own words, it does not match.
**So we calibrated it.**

```
Read 3 of the 0% letters in full, and checked directly whether the requests had landed
  exp3-review   in stage 1, "a task that assigns different targets does not suit the review type" → **0 hits**
  porting       the porting line in the README, "a mechanism of the same shape already exists" → **0 hits**
  name-in-sdk   CLAUDE_CONFIG_DIR / environments where it cannot be promoted          → **0 hits**
Control mechanism-defects (20%) "show the denominator"                              → **landed in 2 places**

→ **The spot check hit 3/3.** But n=3. **Weak as a calibration**
```

---

## 2. The accounting (all 37. **As of 2026-08-21**)

```
Letter                                    Date    Lines Bold    Match  Rate  Read
research-md                      2026-08-16 1136    208  119   57%  ・
isolation-measured               2026-08-18  160     46   15   33%  ・
declaration-facts                2026-08-16  156     30    9   30%  ・
20260816-addendum2               2026-08-16  108     17    5   29%  ・
mechanism-defects                2026-08-21  203     56   11   20%  ○
instrument-and-quantities        2026-08-18  245     62   10   16%  ・
hearsay                          2026-08-17  182     47    6   13%  ・
leak-check-3                     2026-08-16  242     51    6   12%  ・
peer-experiment                  2026-08-16  317     51    6   12%  ・
gvf-correction                   2026-08-16  129     26    3   12%  ・
two-rounds                       2026-08-18  230     55    6   11%  ・
peer-runbook                     2026-08-16  271     49    5   10%  ・
exemptions                       2026-08-18  222     51    5   10%  ・
hook-verified                    2026-08-17  221     35    3    9%  ・
gatekeeper-naming                2026-08-21  251     60    5    8%  ○
20260816                         2026-08-16  195     26    2    8%  ・
convergence                      2026-08-18  212     63    4    6%  ・
vocabulary-and-second-error      2026-08-18  158     33    2    6%  ・
tools-answer                     2026-08-17  214     39    2    5%  ・
retraction                       2026-08-18  109     23    1    4%  ・
experiment3                      2026-08-15  133     24    1    4%  ・
hook-and-measure                 2026-08-17  221     48    2    4%  ・
abstention-and-concentration     2026-08-18  204     50    2    4%  ・
fixture-rot                      2026-08-17  151     27    1    4%  ・
truncation                       2026-08-18  175     30    1    3%  ・
corrections                      2026-08-17  245     62    2    3%  ・
hearsay-mechanism                2026-08-18  144     33    1    3%  ・
window-resolved                  2026-08-16  199     33    1    3%  ・
promotion-measured               2026-08-17  181     39    1    3%  ・
porting-conclusion               2026-08-17  263     42    1    2%  ・
ratchet-in-qm                    2026-08-21  226     47    1    2%  ○
20260816-addendum                2026-08-16   80      9    0    0%  ・
cover-20260816                   2026-08-16  175     21    0    0%  ・
exp3-next                        2026-08-16  114     18    0    0%  ・
exp3-review                      2026-08-16  242     47    0    0%  ○
name-in-sdk                      2026-08-17  168     28    0    0%  ○
porting                          2026-08-17  240     40    0    0%  ○
```

```
Median 5%   / 30% or more: **3** / under 10%: **25**
Letters referred to by name from the repo   **1 / 37**
```

---

## 3. What can be read from it

```
**Most were not written back.** 25 are under 10%
Those written back lean toward **the ones used on the same day**
  research-md (57%)          used directly as material for docs
  isolation-measured (33%)   measurements of isolation. Became the basis of a rule article (条)
  mechanism-defects (20%)    the point about the denominator in §6 → **implemented today in PR #140**
```

**"Read it and replied" and "landed it in the repo" are different things.**
Many letters were replied to but did not land. A reply stays in the conversation, and **conversations disappear.**

---

## 4. What we do not do

```
Go back and write everything back   **We do not.** The premises of old letters have changed
                                    (the rename `peer-review` → `ratchet` lies in between)
Read it as "ignored"                **We do not.** Some may have shaped the design and left no trace in the wording
```

**From the next letter that arrives, record where it landed.** Making that a mechanism works better than going back.
