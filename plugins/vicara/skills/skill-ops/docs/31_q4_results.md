# 31: **The results of ④** —— what the mechanisms caused after they stopped something (2026-08-25)

**Not adjusted. The numbers are given as they are.**
**Registration 30 is not made.**

---

## 0. What ④ is

The 4th of the **four-step judgment** ——
① does a mechanism exist ② does it cover every item ③ what gets through **④ did it actually get stepped on**.

`docs/19`, `docs/21` and `対照3` (control 3) built tasks and got **n=0** for ④ (about $18).
**This registration measures with records of real work that already exist. It launched not a single body (subagent).**

```
Ledger denies grouped into episodes  **387**  (5 lines excluded for lacking the `at` field)
Matching against records             **387 / 387 held**  (0 without a record)
Cost                                 **aggregation only. A few seconds**
```

---

## 1. **Main result —— 5 verdict kinds have a negative sign**

**Someone else's "after" matches better than its own "after". The rule points opposite to the intent.**

| Verdict | n | Live | Shifted | Difference |
| --- | --- | --- | --- | --- |
| `deny_over_bodies` | 7 | 14% | **85%** | **-71** |
| `deny_payload` | 2 | 0% | 50% | **-50** |
| `deny_missing_material` | 2 | 0% | 50% | **-50** |
| `deny_name` | 2 | 50% | 100% | **-50** |
| `deny_unverified_hearsay` | 8 | 87% | 100% | **-13** |

### There are 2 causes. **4 of the kinds share the same cause** (all cases confirmed in a follow-up)

```
**Defect 1  The "after" window includes the very call that was stopped**
  The time difference is **+0.3 to 0.7 seconds**. **Not a retry, but the stopped call itself**
  Right after the mechanism writes to the ledger, that call is recorded

  Event         Count  Call within 2 s   That result was a refusal
  Stop           269       **0**              0
  PreToolUse      99      **60**           **60**
  SubagentStop     9         0                0
  → **63 / 381 = 16%. Limited to PreToolUse, 61%**

**Defect 2  `tool_use` alone cannot tell a refusal from a success**
  A refused call is also left as `tool_use`
  What tells them apart is **`is_error` in `tool_result`**
```

```
`deny_over_bodies` **7/7** / `deny_payload` **2/2** /
`deny_missing_material` **2/2** / `deny_name` **2/2**   → total **13/13**

`deny_unverified_hearsay`  **1/8**  ← **Different. It is a Stop-type verdict, so the window is not contaminated**
                                       Its -13 is at n=8, for a different reason: **the rule is loose**
```

**`outside_digest()` in `track-guard.py` already says this ——
"look at the result, not the tool". We were not keeping our own principle on the side of the measuring instrument.**

**This is not an opportunity to adjust.** Fix it and measure again, and **the finding disappears, leaving only adjusted numbers.**

---

## 2. Numbers (**as they are**)

### 2.1 The loose rule (registration 28)

```
Met 329 / not met 50 / evaded 8 / unrecorded 0 / unknown 0
**Live P = 85% / shifted Q = 76% / difference 9 points**
```

**85% is noise.** The control that should miss (**shifting**) also gave 76%.

### 2.2 The tightened rule (registration 29)

```
Met 220 / not met 159 / evaded 8 / unrecorded 0 / unknown 0
**Live P = 56% / shifted Q = 38% / difference 18 points**
```

### 2.3 Verdicts where the rule bites (difference +20 or more)

| Verdict | n | Live | Shifted | Difference |
| --- | --- | --- | --- | --- |
| `deny_unmerged` | 4 | 100% | 25% | +75 |
| `deny_rc_after_pipe` | 22 | 77% | 18% | +59 |
| `deny_partial_test_claim` | 12 | 100% | 50% | +50 |
| `deny_push_held` | 4 | 50% | 0% | +50 |
| `deny_push_unchecked` | 2 | 50% | 0% | +50 |
| `deny_no_verdict` | 6 | 100% | 66% | +34 |
| `deny_push_ci_running` | 4 | 25% | 0% | +25 |
| `deny_truncated_claim` | 191 | 65% | 44% | +21 |
| `deny_bell_no_letter` | 38 | 44% | 23% | +21 |

---

## 3. **The tool that worked hardest was "shifting"**

```
Apply each episode's rule to **the "after" of the episode shifted by 1**
If the difference is small, the rule is picking up noise
```

**Without the control, we would have written "85% meet the demand".**
**The 5 kinds with a negative sign would not have been visible either.**

**A control has value only when it goes against expectations. This time it did.**

We could place this control in §3 **in advance** because both we and the other side (qm) had **made rules just before
and sunk in noise** (of 4,193 pairs, **82% false detections** / of 692 cases, **precision near zero**).
**The failure became the design of the control as it was.**

---

## 4. All 3 times hit a withdrawal condition, for different reasons

```
**Registration 27**  could not classify              (other 55% > 50%)
**Registration 28**  classified, but noise           (shifted 76%, difference 9 < 20)
**Registration 29**  tightened, and one side vanished (difference 18 < 20, `scope_unstated` 8% < 20)
```

**Not the same wall 3 times. Each one was crushed and the next came out.**

## 4.1 **A 4th is not written**

The difference is 18, 2 short. There was a prospect of reaching it by making the 2 kinds separate rules. **We do not write it.**

```
① The rule change arises **after seeing the numbers**
② The change points **in exactly the direction that fills the missing difference**
③ **The same operation was not considered in the opposite direction**
   If we loosen after seeing 8%, then **tightening after seeing 85%** should rest on the same grounds
```

**We had not noticed ③ ourselves** (the other side pointed it out).
**Moving only one side is not improving the rule but approaching the target.**

**Measuring again on the same material is post-hoc fitting.** The 387 episodes are used up.

---

## 5. **What cannot be said**

```
"The mechanisms fixed it"           **Cannot be said. There is no control** (different period, different work)
"387 are 387 independent trials"    **Cannot be said. Later runs were trained by earlier denies**
"Demand met = correct"              **Cannot be said.** The other side measured it —— the rewrite met the demand,
                                    but **the original claim itself was wrong** (08-24 17:22:47)
"This is about the whole"           **Cannot be said. 310 of the 387 (80%) are from 2 sessions**
```

### 5.1 **What ④ measures is "regression prevention", not "prevention"**

A post-hoc audit in an outside study of the same shape (a production agent runtime, 8 weeks, 22 incidents):

```
**Prevented in advance 0/15 = 0%** / **stopped recurrence 13/15 = 87%**
(**The abstract's original text**: "a retrospective audit of **15 incidents** found **0%** ex-ante prevention but **87%** regression blocking". **The denominator 15 is also in the abstract.** That we once wrote "from the body text, not re-checked" was **our error**; **it happened because we corrected it before fetching the full abstract**. `arXiv 2606.14589`, reachability confirmed on 2026-08-26)
**80%** of the misses were "a dimension that no invariant had ever anticipated"
The authors: "**0% is not an indictment of the audit. That is the audit's job description.**"
```

**Write "stops the recurrence of shapes already seen", not "prevents new shapes".**

---

## 6. A break here

```
**④ was measured.** Demand met was lower than expected, and **5 kinds had a negative sign**
**It is not "could not be measured"**
```

**⑤ (contribution) has not been reached.** The reason is in `docs/30` ——
"a family occurred" cannot be told from the records. **34/44 (77%) can be filled.**

**Next is arm S (`docs/30` §5.2).** The 6 runs of `docs/26` back up the need for it
(whether **0 denies** meant "there was no chance" or "the mechanism did not look" cannot be separated now).
