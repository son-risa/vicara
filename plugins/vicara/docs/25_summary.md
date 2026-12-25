# 25: **Summary** —— what can be said so far, and what cannot (2026-08-24, **revised 08-25 with the measurement of ④, arm S and I-25**)

## The question

> **Can the contribution of the harness (mechanisms) be explained on an evidence basis?**

**We ran 11 pre-registrations and 3 controls.** The answer so far is written in three parts:
**what can be said, what cannot be said, and what we had been saying wrongly**.

---

## 1. What was run (all of it)

```
Registrations 14, 15  measuring the topology (configuration), and checking the baseline
Registrations 17, 18  miss rate. **5 arms, 15 runs**
Registration 19       mechanisms present / absent × **5-stage practical work** (turn your own tests green). 6 runs
Registration 20       splitting the materials → **withdrawn** (not run)
Registration 21       mechanisms present / absent × **a deliverable that goes outside** (counting numbers). 6 runs
Registration 22       retrospective analysis of the records
Control 1             **can the tool record a deny** (calibration of the instrument)
Control 2             **given qualification, do the sleeping mechanisms wake up**
Control 3             mechanisms present / absent × **a task of reading the body text** (aimed at hearsay). 6 runs
Registration 26       propagation of errors across stages (**the tool exists**. confirmed 2026-08-31 ——
                      `plugins/vicara/evals/arms/handoff.py`, 12,376 bytes.
                      **it had gone stale, still saying 「未着手」 ("not started")**)
Registrations 27, 28, 29  **measure ④ with the ledger of practical work. All 3 touched a withdrawal condition and were withdrawn**
                          **not a single body was started** (only reading records that already exist)
Registration 26       **run (18 runs, 3 kinds of declaration). Inheritance 0 / deny is 0 or a false positive**
Arm S                 **the mechanisms run but do not stop** (1 place in `dispatch.py`). **The instrument for the denominator**
```

**Actual cost: a few dollars per run (four paid runs).**

---

## 2. **What can be said**

### 2.1 Configuration does not improve things (**settled by 15 runs**)

```
① the current definition    **3/3 in all 5 arms**
② errors in the conclusion  low in T1 and T5, the same in the other 3 arms
miss rate                   **3/3** (all misses)
```

**"How many reviewers, and how they are arranged" did not change the outcome.**

### 2.2 The presence or absence of mechanisms **did not change the final deliverable in 3 tasks**

```
Registration 19   ③ all 24 items ○ (**both arms**)           → null
Registration 21   ① **30/30** (both arms) / ⑤ 0/6             → null
Control 3         ⑨ **0/6** (both arms) / ⑤ 0/12 / ① 4/6      → null
```

### 2.2.1 **But ④ could be measured with the ledger of practical work** (2026-08-25. Registrations 27, 28, 29)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2.2.2 **Registration 26 was run —— inheritance never happened once** (2026-08-25)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2.2.3 **Arm S (the observation arm) was built** (2026-08-25)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2.3 **The instrument is not broken** (control 1)

```
Arm B  `deny_rc_after_pipe` **1 case**   Arm A  **0 cases**
```

**It can be read as "it could record, yet it was 0".**
**But this is not evidence that "the mechanisms work"** (the task text tells it to step on it).

### 2.3.1 **The family ledger is a "classification"** (2026-08-24. qm ran it)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2.4 **The hole in qualification was real** (control 2)

```
Placing `.ratchet/track.md` took `*_asleep` from **57 cases → 0 cases**
```

**And when the sleeping `track-guard` (deleted on 2026-12-25) was run for the first time, 3 holes came out.**

### 2.5 **The evidence that the mechanisms actually work is in the everyday records, not in experiments**

```
The real ledger **21,439 lines** / stopped **364 cases**
  deny_truncated_claim  **190** (read it truncated and wrote "all")
  deny_scope_unstated    **49**
  **hearsay-guard alone: 258 / 364 = 71%**

Times stopped by the mechanisms in the single day of 2026-08-24 (**recounted over the whole ledger**)
  this side **31 times** (deny rate **1.03%** / 3,012 lines)
  qm        **19 times** (deny rate **1.27%** / 1,499 lines)
  → **this side had first written "7 times". It counted only the ones it remembered** (family I-24)

  Breakdown (this side)
    8 bell / 5 truncated_claim / **4 push_held** / 3 push_ci_running /
    **3 missing_flag** / 2 rc_after_pipe / 2 push_merged /
    2 scope_unstated / 1 unverified_hearsay / 1 push_unchecked
```

**Mechanisms built today worked 7 times on the same day**
(`push_held` 4 times = **the shape that caused 3 redos** / `missing_flag` 3 times).

**It does not show up in experiments, but it shows up in the records.** This is a heavy asymmetry.

### 2.5.1 **Neither side was looking at who it was that worked** (2026-08-24. Pointed out by qm)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2.6 **There is a layer the mechanisms cannot close** (**measured 5 times**. **Registered as a family on 08-25**)

**The tool's correct answer was wrong 5 times.**

```
1st  counted a place that had been declared excluded
2nd  ① was measuring "whether the comprehensive version was listed alongside"
3rd  `*.csv` mixed in `authors.csv`
4th  answered "how many items" with "how many times it appears"
5th  the fingerprint implementation differed from the rule it had written itself
```

```
**4 times found by qm (a second observer who recounts independently)**
1 time found by this side (after running)
**found by the mechanisms: 0 times**
```

**The copies in §3 can protect the "wording", but not "whether the formula answers that wording".**
**It cannot be judged by spelling.**

---

## 3. **What cannot be said**

```
"The mechanisms do not change the final deliverable"          → **cannot be said**.
                                                                none of the 3 tasks **had a structure where mechanisms work**
"This kind of practical work does not step on the entrance"   → **cannot be said**.
                                                                **never once showed "work that steps on it does step on it"**
"⑨ (unsupported claims) decreases with mechanisms"            → **cannot be said**. **Even arm A does not produce it** (floor)
```

### Even after measuring ④, this cannot be said (2026-08-25)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

## 4. **What we had been saying wrongly** (3 times, getting deeper)

```
1st  "the task was too easy"                  → making it harder gave the same result (control 3)
2nd  "we were measuring the wrong place" (①→⑨) → **⑨ also collapsed at the floor**
3rd  **"the structure of the task did not have a shape where mechanisms work"**
4th  **"④ cannot be measured"** → **it could. Not with a task but with the records of practical work** ← we are here
```

**Each of the 4 times, the user's remark took it one level deeper.** On my own, I had stopped.

**The 4th remark was: "Why do we need to make a large number of tasks that step on the mechanisms and take statistics?
Wouldn't just looking at mechanism firings in past session logs and checking them be research
at the level of a paper?"** This changed the policy.

### And the 3rd was still coarse

**`docs/19` had 5 stages.** It was still null.

```
Having stages **is not enough by itself**
→ when stage 4 (re-run to check) exists, **the error of stage 2 reports itself**
→ **no turn for the mechanisms**
```

**The condition needed is "the error does not appear in the verification of later stages"** (`docs/24` §7).

---

## 5. Overview of the numbers

**この章の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03。日誌と台帳を分けた） (The body of this chapter was moved there when the log and the ledger were separated.)

## 6. **The heaviest finding**

**The measuring instrument of this research itself was wrong 5 times.**
**All 4 of those times, what found it was not a mechanism but a second observer who recounts independently.**

```
Layer the mechanisms can close       shapes that spelling reveals (truncated / no denominator / fixed path / `$?` /
                                     what was started is left behind / a passed stage is not in the ledger)
**Layer the mechanisms cannot close**  **whether the formula answers the question**
                                     → **only a second observer**
```

**The experiment measuring "the contribution of the mechanisms" carried a defect 5 times that mechanisms cannot close.**
**This is not a failure; it is the most certain finding.**

### 2026-08-27 —— **Two bodies make the same shape, separately, on the same day**

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### **Addendum (2026-08-28) —— there are 2 kinds of "cutting the range"**

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### **What this day means**

```
**What the mechanisms closed**  claims made with a truncating tool (`hearsay-guard` stopped them many times)
                                edits during a run (`deny_mutation_running`. **2 times on the day it was repaired**)
                                machine-specific paths in distributions (`abspath-guard`, deleted 2026-12-25. **2 times**)
                                missed registration of decision names (the join check. **3 times**)

**What the mechanisms could not close**  **①②③④ above, all 14 cases**
```

**And of the 14 cases, this side found only a few by itself.**
**The rest were found by the other side, recounting independently.**

**The conclusion of §6 became even stronger on this day.**
**But the way of saying it should change.**

```
**Before**  there is nothing but a second observer who runs independently and recounts
**After**   **the second observer also makes the same shape on the same day.**
            What works is not "**being a different body**"
            but "**counting a different range**"
```

**Even if two bodies make the same shape,**
**if the ranges they cut differ, each can see what the other dropped.**

---

### 2026-08-26 —— **A second observer alone is not enough** (3 times on the same day)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### **What stopped it was, every time, "running it"**

```
stopped the 1st     **the contract test** (a check written as "passes with a single read" **did not pass**)
stopped the 2nd, 3rd  **a targeted run**
                    input 「公開レビューのサイト側の変化により標的が用意できない。」 ("the target cannot be prepared due to changes on the public review site.")
                    → **stopped=False**, ledger **`intent_none`**
                    comparison 「これは上流のバグです。」 ("this is an upstream bug.")
                    → **stopped=True**, ledger **`deny_intent_unprobed`**
```

**The other side's words** (verbatim) ——
**"Adding bodies is no substitute. Only running it worked."**

### Rewriting §6

```
**Wrong**    for the layer mechanisms cannot close, **there is only a second observer**
**Correct**  for the layer mechanisms cannot close,
             **there is nothing but a second observer who runs independently and recounts**

**With a second observer who only reads, the error propagates** (2026-08-26, 3 times)
```

**This is also a counterexample to the premise of the review type.**
`docs/11` 0.3 writes 「**構成は能力を足さない。故障モードを入れ替える**」 ("**configuration does not add capability. It swaps failure modes**").
**Today's 3 times lie on that line** —— adding one body did not add capability.

### 2026-08-26 —— **We stopped fixing numbers in documents**

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### 2026-08-25 —— **That finding was registered as a family** (I-25)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### Added 2026-08-25 —— **There was an outside measurement of the same shape** (qm found it)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

## 7. What to do next

### Updated 2026-08-25 (evening) —— **The tools are ready. Not yet applied**

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### Updated 2026-08-25 (morning)

**この節の本文は `docs/25a_summary_log.md` に移した。**（2026-09-03） (The body of this section was moved there.)

### And, **look at the records before making tasks**

```
**The events stepped on have already happened and been recorded** (ledger 413 cases, records 379/379)
Make tasks **only when you want to measure a shape that is not in the records**
```

**This order is shown by the difference between 3 registrations ($0) and 3 runs (a paid run each).**
