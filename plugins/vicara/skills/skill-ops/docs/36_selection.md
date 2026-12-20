# 36 What is needed when what can happen —— a selection table of mechanisms

**2026-08-29. The question changed.**

```
**Before**  Is there evidence that mechanisms can replace a person's pushback?
            → **The answer is in. 1 of 19 (5%)** (a 1-week check)
**After**   For automatic skill improvement, "**what is needed when what can happen**"
            = **what to choose** from a prepared set of mechanisms
```

**This document is a table for choosing. The numbers come from `evals/guard_inventory.py`. They are not fixed here.**

---

## 1. The cost of stacking everything has been measured

```
Ledger **73,534 lines**
  **Stood down (not its turn)  69,464 times (94.5%)**
  Its turn came                 4,224 times (5.7%)
  **Of which stopped              559 times (0.76%)**
```

**94.5% of the runs exist only to say "it is not my turn".**

**How many times the 3 that never stopped stood down:**

```
`verify-guard`   `verify_asleep`     **11,736 times**  stopped **0**
`body-guard`     `body_main_thread`   **5,704 times**  stopped **0**
`fixit-guard`    `fixit_asleep`       **1,808 times**  stopped **0**
──────────────────────────────────────
                             **Total 19,248 times / stopped 0**
```

**This is the cost of "stacking everything".** Heavier than the load of running them is **the instructions taking up the context**.

---

## 2. Defects fall into 3 types (from today's 19)

```
**Type A value defects**     The code runs correctly; the **written value** is wrong
                             Example: the estimate 3000 went into the declared-value field for a few dozen targets
                             **Hooks do not fire. CI and the contract test pass**
                             → **What is needed is "a tool that opens the deliverable and inspects the values"** (at the exit of a run)

**Type B premise defects**   The reasoning is right; the **fact used as the base** is wrong
                             Example: "a distribution field is evidence of completeness" → in fact it always matches collected
                             → **What is needed is `intent-guard` (precision 22%) and a second observer**

**Type C side-effect defects** The goal was reached, but it **touched something unrelated / opened a window**
                             Example: the collector was writing back to its input CSV
                             → **What is needed is `run-guard`. But it stands down outside its own territory (87%)**
```

**Of the 19, the mechanisms caught 1 (type B, `intent-guard`).**

---

## 2.5 **The dividing line is "was it matched against an independently made second standard"** (2026-08-29)

**この章の本文は `docs/36a_selection_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## 3. Selection table —— **decided by the kind of work**

| Work | Mechanisms needed | Measured (times fired / days) |
|---|---|---|
| **Writing claims** (reports, documents) | `hearsay-guard` `intent-guard` | **336 / 10 days**, 23 / 5 days |
| **Sending a letter** | `bell-guard` | 54 / 7 days |
| **Using the shell** | `rc-guard` | 47 / 7 days |
| **Pushing, merging** | `push-guard` `branch-guard` | 23, 1 |
| **Deleting** | `discard-guard` `secret-guard` | 12, 2 |
| **While running** | `run-guard` | 16 (**stands down 7,534 times on not_git**) |
| **Reviewing** | `peer-guard` (13 verdicts) | **32 / 2 days. 31 of them on 1 day, 08-18** |
| **Making a deliverable** | **a cross-checker at the exit of a run** | New (2026-08-29) |

```
**Always stacked**  `hearsay` `bell` `rc` (950 lines) → **437 of 559 = 78%**
**Added by situation** `peer` (1,034 lines) → **only on review days**
                    `push` `branch` `discard` `secret` → only on days with that operation
**Candidates to remove** `body` `fixit` `verify` (871 lines) → **stood down 19,248 times, stopped 0 times**
```

---

## 4. Cautions for reading

```
**0 times does not mean "broken".** It means that situation does not occur in this work
  → An earlier check confirmed that **11 kinds** of verdicts that have not fired **are alive**
**The number of times fired is not the number of times it worked.**
  `intent-guard` produced a withdrawal in only 2 of 9 (22%) (measured by qm)
  → **Whether it worked can only be known by reading the records one by one**
```

---

## 5. Unresolved

```
**`hearsay-guard` went from 113 times (08-21) → 4 times (08-29)**
  **We have not separated** whether this is the result of it working, or the work changed
  → Could splitting qm's past logs tell them apart? (requested)

**No cheap mechanism that works on type B has been found**
  The idea of adding vocabulary and the idea of excluding quotations were **both measured and rejected by qm**

**The selection rule itself is not yet a mechanism**
  This table is a document = an instruction. **Nothing stops a forgotten choice**
```

---

## 6. **The template's target was not "text read all the time"** (2026-08-29)

**この章の本文は `docs/36a_selection_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)
