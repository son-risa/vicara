# 23: A dictionary of ways to consolidate —— **along which axis to consolidate what has grown** (2026-08-23)

## Why this is written

The user made the same-shaped remark **12 times in 14 days**.

```
Range searched       logs under `~/.claude/projects`, **all 2,372 of them**
First pass (words)   286 → second pass (structural words) 29 → **the user personally: 12**
→ **Narrowed by words, so this is a lower bound.** The same remark made in other words is not picked up
```

**All of them have the same shape.**

> **What has piled up has a regularity that does not have a name yet.
> Can it be named and consolidated?**

And **the trigger was shared —— something had just "grown".**

```
Families grew      → mechanisms and articles did not follow     (08-19)
Documents grew     → the same numbers scattered                 (08-22)
Mechanisms grew    → origins stopped being written              (08-22)
Hooks grew         → 12% boilerplate piled up                   (08-22)
```

Family **N-39 「増えたものが、増えたまま」 ("what grew stays grown")**.
**Each piece is correct, the tests pass, and nothing is broken anywhere.**
So not a single existing mechanism fires. **That is why it rots slowly.**

---

## 1. The axes drawn from the 12 remarks —— **10 kinds**

| # | Axis | Remark (date) | **Trigger (can it be measured)** |
| --- | --- | --- | --- |
| 1 | **正を1つ決める (decide one canonical source)** | 08-09 master / 08-22 consolidate the numbers | The same number or fact is in **2 or more documents** → **implemented** (invariants 7, 9, 12) |
| 2 | **原本から生成する (generate from the original)** | 08-12 the skill is canonical, the image is a copy | A **copy written by hand** exists (though it could be derived) → not implemented |
| 3 | **効果の種類で切る (cut by kind of effect)** | 08-13 "list the operations that go outside" | A table of 6 or more rows **without a classification column** → **implemented** (16 now) |
| 4 | **本質と事情を分ける (separate the essence from the circumstances)** | 08-14 essence only + generalization | Documents containing environment-dependent words → **implemented** (9/24 now) |
| 5 | **語を先に決める (fix the words first)** | 08-19 systematize the terms | The same thing appears under **2 or more names** → **implemented** |
| 6 | **一段上げる (go up one level)** | 08-19 review type → multi-agent in general | The title is a general name, yet the rows are a subset → not implemented |
| 7 | **対を揃える (keep pairs matched)** | 08-19 when families grow, mechanisms too | Put the counts of families and tactics side by side → **implemented** (24 / 24 now) |
| 8 | **範囲を広げる (widen the scope)** | 08-22 families do not depend on the domain | What was measured is wider than the declared scope → not implemented |
| 9 | **逆向きも張る (link the reverse direction too)** | 08-22 reverse lookup from tactics | Both family→tactic and mechanism→family exist → **implemented** (24 / 16) |
| 10 | **土台を抜く (extract the base)** | 08-22 one per mechanism | **Duplication rate of boilerplate** across N sibling files → **implemented** |
| — | **分類に当ててから足す (classify before adding)** | 08-23 isn't this a kind of family | The classification field of a new item is empty → **implemented** (invariant 12) |

**Implemented: 8 kinds / not implemented: 3 kinds.**

---

## 2. The level of abstraction rises steadily

**Over the 14 days, what is being consolidated keeps moving up.**

```
08-09  canonical data          decide the master
08-12  canonical image         make the skill canonical
08-14  canonical document      keep only the essence and generalize
08-19  canonical concept       multi-agent in general, not the review type
08-22  canonical number        consolidate into the master
08-22  canonical origin        reverse lookup from tactics
08-22  canonical code          one per mechanism
08-23  canonical family        isn't this a kind of family too
```

**It has now reached "the classification of families itself".**
There may be a rule there, but **it cannot be seen yet.**

---

## 3. What can and cannot be automated

```
Can be automated      **measure the triggers and print which type applies**
                      there are only 10 types, so it becomes a dictionary lookup
Cannot be automated   **whether it is worth consolidating now**
                      the cost, and whether the shape has settled. **Generalizing too early
                      fixes things along the wrong axis**
```

**At first I wrote "the axis cannot be automated; that is the user's very contribution". That was wrong.**
The user's remark (2026-08-23) —— "modularizing once the implementation has progressed to some degree
is one of the improvement patterns anyone can think of, a kind of skill pattern".
**Exactly so: the axes had types.** What remains is only the judgment of timing.

---

## 4. The tool

```
`plugins/vicara/scripts/check_consolidation.mts` (run with node; check_consolidation.py until 2026-11-16)
  measures and prints the triggers of types 1, 5 and 10. **The exit code is always 0**
  **It does not stop anything.** It is a layer that shows
```

**The first measurement (2026-08-23)**

```
plugins/vicara/hooks        17 siblings / 5,293 lines
  Type 10  **5 kinds** of boilerplate are in 2/3 or more of the files
           置き場の解決 (state dir) 17/17 / 台帳の道 (ledger path) 17/17 / 台帳に書く (record) 17/17 /
           落ちたら閉じる (fail closed) 13/17 / stdin 読み (stdin) 13/17
  Type 5   「落ちたら閉じる」 ("fail closed") is **split across 2 names**
           `_fail_closed` 9 files / `_fc` 8 files
plugins/vicara/evals/arms   8 siblings / 3,605 lines    **no hits**
ops/skill-ops/scripts        14 siblings / 3,761 lines   **no hits**
plugins/vicara/tests        8 siblings / 5,592 lines    **no hits**
```

**That the arms show no hits agrees with the conclusion measured by hand** ——
what 4 or more of them share is only 4 lines of boilerplate; **what they measure differs.**

---

## 5. Homework

**The generalization of the harness was stopped halfway** (the reason is written in `docs/11`).

```
Done       the `hook` column of the ledger (8 → all 17). **The denominator became readable**
           suppression of generated files (8). Closed before it surfaced
Not done   hooks that use `_base.py`: **0**. **Not 1 line of the 674 lines (12%) of boilerplate is gone**
           the split between `_fail_closed` / `_fc` also remains
```

**This tool prints it every time, so it cannot be quietly forgotten.**

---

## 6. The 3 kinds whose trigger cannot be decided —— **leave them with the reason written** (2026-08-23)

```
Type 2 原本から生成する (generate from the original)   **A machine cannot tell** "a copy written by hand".
                                                       Whether it can be derived **is known only once a deriver exists**
Type 6 一段上げる (go up one level)                    "The title is a general name, yet the rows are a subset" is a judgment of **meaning**.
                                                       Spelling does not decide it
Type 8 範囲を広げる (widen the scope)                  "What was measured is wider than the declared scope":
                                                       **where the declaration is** is decided by a person
```

**The tool prints these 3 kinds as "not implemented" every time.**
Print only "the 8 kinds implemented", and **it cannot be read that 3 kinds are not implemented.**

## 7. The tool's numbers were bound to the real counts in the ledger

**During implementation, the way of counting went wrong twice.**

```
① Counting tactics by **row**, 24 kinds looked like **35** (the same P appears in several tables)
② Counting with `^P\d+ \S`, **the 9 kinds P1–P9 were missed**
   (single digits are written with **2 spaces** to align the digits)
```

**Get the way of counting wrong once, and the judgment of what to consolidate itself goes off.**
→ A contract check binds "**the numbers the tool prints match the real counts in the ledger**".
