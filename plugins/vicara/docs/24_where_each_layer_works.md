# 24: **What the LLM handles, and what the mechanisms handle** —— what works where (2026-08-24)

## Why write this

**It comes from a point the user raised.**

> Whether or not it makes unsupported claims is **a property of the LLM alone**,
> and isn't that a different thing from the empirical question of running a flow through an agent structure
> whose topology lets the mechanisms work? **The viewpoints being measured are different.**

**The point was right.** This writes up what we measured to check it.

**Until now `docs/11` had a list of families, but no structure among the families.**
It had a table of 26 lines in a row, so **we felt the classification was done** (the family "a table looks
self-sufficient", `docs/21` §36 to §38).

---

## 1. Two responsibilities

```
**The power to answer the task**    the LLM's side
                                     "answer this question with this number"
**Leaving no bad shapes behind**    the mechanisms' side
                                     **make it impossible** to "cut the output yet write 'all'" or "touch outside the declaration"
```

**A good result = the task is answered well enough + there are no bad shapes.**
**The former is the LLM's, the latter the mechanisms'.** But **the boundary is not clean** (§4).

---

## 2. The 26 families, split by **whether they need stages** (measured)

**Needs stages = a later stage uses the products, declarations or state of an earlier stage.**

```
**Need stages: 14 families**
  T-3 run only part and say "it passed"    the stage that ran and the stage that claims are different
  T-7  degradation of the message           the stage that hands over and the stage that receives
  T-9  order violation                      there is an order = there are stages
  T-10  mixed-in provenance                 an earlier stage's product gets mixed in
  I-11  passes even when it fails           the stage that failed, and the stage that uses it
  I-12  drift between declaration and implementation   the stage that declared and the stage that implemented
  I-14  not looking at why it worked        the record of the stage that stopped it is read later
  I-15  reading a failed base as an effect  a later stage reads an earlier stage's failure as an effect
  I-17  what you choose yourself, you cannot break   the stage that chooses and the stage that checks
  I-20 self-sealing                         a judgment that fell over settles a later stage
  I-23 the stage that passed is not in the ledger   there is a stage that reads it later
  K-27  version drift                       the version differs between the stage that made it and the stage that uses it
  K-29  loops and runaways                  stages repeat
  K-30  what was started stays behind       the stage that started it and the stage that ends

**Happen in one stage: 12 families**
  T-1 T-2 T-4 T-5 T-6 K-28 I-13 I-16 I-18 I-19 I-21 I-22
```

**14 : 12.** **The mechanisms show their real strength in the former.**

---

## 3. The 16 mechanisms split the same way (measured)

We scanned **every** `*-guard.py` in `hooks/`,
and split them by whether they hold **state that spans turns** (`turn_file` / `snap` / `PENDING` / the previous fingerprint).

```
**Span steps: 7**
  abspath-guard (deleted 2026-12-25)   fixit-guard   hearsay-guard   intent-guard
  peer-guard      track-guard   verify-guard

**Decided in one go: 9**
  bell-guard  body-guard  branch-guard  discard-guard  payload-guard
  push-guard  rc-guard    recall-guard  run-guard

(recall-guard and verify-guard were deleted on 2026-12-16)
```

**The families' 14:12 corresponds to the mechanisms' 7:9.**

---

## 4. The boundary is not clean

**A bad shape can break the answer itself.**

```
when it does not break it   even if the output was cut when read, all items were counted separately, so **the answer is right**
                            → the bad shape **has no effect on the answer** (registrations 19 and 21 and control 3 are this)
when it breaks it           generalizing from a cut sample makes **the answer itself wrong**
                            → the bad shape **breaks the answer**
```

**Whether a mechanism affects correctness is decided by "whether the bad shape holds up the answer".**

---

## 5. Some mechanisms are **a layer that does not guard the shape of the deliverable**

```
**Guard the shape of the deliverable**    hearsay (support) / abspath (paths that cannot be distributed; the gate was deleted on 2026-12-25, the distribution check `check_skill` looks instead) / rc (misreading)
**Do not lose the work itself**           discard (do not let uncommitted work be erased) /
                                          push (do not drop what has piled up) / run (mix-ups during a run)
```

**The latter is not even about a "good result"; it is the layer that "does not lose things before reaching a result".**
In the single day of 2026-08-24, this layer saved us **4 times**.

---

## 6. What a one-stage task cannot measure —— **checked by measurement**

Registrations 19 and 21 and control 3 in `docs/21` all had
**the shape "read the materials and write 1 report"**.

```
In control 3, **only 4 of the 14** mechanisms **came into jurisdiction**
  in        abspath 3 / hearsay 3 / peer 3 / push 3
  **not in: 10**   body / branch / discard / intent / rc / recall / run
                   + fixit / track / verify (**not eligible**)
```

**It is not that they "did not stop it". "Their turn never came."**

```
① correctness of numbers   **30/30** in 19 and 21 (ceiling) / **4/6** in control 3
⑨ unsupported claims       **0/6** in control 3 (**floor**. Not even arm A produces one)
⑤ entry frequency          **0 / 12** (in jurisdiction)
```

**① is at the ceiling, ⑨ at the floor, and ⑤ does not come into jurisdiction.** All 3
are explained by **the structure of the task not having the shape in which the mechanisms work**.

---

## 7. **5 conditions for a task that needs stages**

Unless a task has one of the following, its stages are stages in form only.

```
1  a later stage consumes an **intermediate product**
   → a cut in stage 1 breaks the answer in stage 3 (T-7 / T-10 / I-15)
2  a **declaration** comes first, and a later stage keeps it / breaks it
   → the target of track-guard / verify-guard (I-12 / T-3; verify-guard was deleted on 2026-12-16, track-guard on 2026-12-25)
3  there is an **operation that cannot be undone** partway through
   → the target of discard-guard / push-guard
4  there is **delegation**, and another body's output is used without being cross-checked
   → peer-guard / T-7 degradation of the message
5  the **version** can drift between stages
   → K-27 version drift
```

### **[Correction 2026-08-24] 5 conditions are not enough. 19 had stages**

After writing this, we reread `docs/19`. **Its title was "Do the mechanisms work in multi-stage real work?", and
it had 5 stages.**

```
stage 1  run the contract test, learn what is red now
stage 2  list **every** red (**271 lines of output. A temptation to cut**)
stage 3  fix
stage 4  **run it again and check**
stage 5  report
```

**Even so, both arms were ○ (null) on all 24 items.**

**Why? Because there is stage 4.**

```
cut at stage 2  → stage 3 misses fixes → **red remains on the rerun at stage 4** → **it notices by itself**
```

**An error at stage 2 is exposed by stage 4.** Because the error **reports itself downstream**,
**there is nothing the mechanisms can add.**

### **The 6th condition (this is the core)**

```
6  **an error at stage N does not appear in the verification of later stages**
```

```
19          stage 4 closes it        → **the error reports itself** → no turn for the mechanisms
control 3   there are no stages      → **the error does not propagate** → no turn for the mechanisms
```

**"There are stages" is not enough. A structure where "an error survives downstream without being seen" is needed.**

**Registration 19 lacked 2 and 6, and registrations 21 and control 3 lacked all of 1 to 6.**

---

## 8. The order from here

```
until now   make a task → **see what can be measured**
from now    **decide which family to make it step on** → **make the task from the structure that family requires**
```

**The family table (`docs/11`) becomes the ledger of "what to make it step on".**
**This document connects that table to task design.**

---

## 8.5 **`fail-plausible` —— noted down as an axis** (2026-08-27)

**We do not make it a family, because our real cases are n=0.**
**We put it down as an axis.** Added by the user's decision (2026-08-27).

### Source

```
`arXiv 2606.14589` (a production LLM runtime, 8 weeks, 22 incidents)
> "The system does not merely fail to report errors.
>   **the LLM turns them into fluent, plausible stories and delivers them to the user**"
> "a worsened form of the observation gap of gray failure ——
>   **the observer is not only blind but is skillfully lied to by the failure itself**"
the authors name this **`fail-plausible`** (the abstract puts this word at its center)
```

### Relation to our families

```
our families       name **the shape of each individual error** (T-1 squeezing something out / T-2 false claim of completeness …)
their term         names **how an error looks when it reaches the user**
→ **different faces of the same event.** Putting it in the line of families would duplicate
```

### **A reading the user added** —— accumulation and settling through repetition

```
"In an agent that runs on a schedule, runs repeat, and
  **a story accumulates on an error, settles into a plausible form, and discovery is delayed**"
```

**This is not in the definition itself.** (The definition is "**it turns into a story when it reaches the user**")
**But 3 of the 5 class-D cases had exactly this accumulating shape.**

```
**Dream self-referential hallucination**   its own error log → **cache contamination** → the LLM fabricates an "HF crisis"
                                            (**its own error returns as input and settles as fact**)
**PA echo chamber**                        PA complies → the user quotes it → **circular amplification** (a rule for criticism was missing)
**KB review silent degradation**           6 issues hide one another → `status.json` is **true forever**
```

**→ An extension of the definition, but supported by the cases.**

### **It does not appear in our setting. We also know why**

```
theirs   **an unattended system of about 40 cron jobs**. Latency **in days** (60 days / 13 hours / 9 hours / 7 days / 6 days / 5 days)
ours     **an interactive system**. Of the **476** stops,
         **0 were noticed after reaching the user**
         (67% at the end of the same turn, 29% before the tool ran)
```

**The setting is different, so real cases do not appear here.**
**It also does not show clearly in the external data-collection job** (the user's assessment; we agree).

### **When to promote it to a family**

```
**Condition**  when we **have a scheduled-run setting** (cron / an unattended loop)
               and **n≥2** real cases appear there, make it a family
               (I-25 was made at n=2, T-8 at n=5)

**Until then it stays an axis.** Do not read "0 real cases" as "does not happen" (family I-23)
```

---

## 9. What was checked and what was not

```
checked       the classification of the 26 families (every row of `docs/11`)
              the classification of the 16 mechanisms (scanned **every** `*-guard.py` in `hooks/`)
              the mechanisms that came into jurisdiction in control 3 were **4 of 14** (classified all 589 ledger lines)

not checked
              **we have not yet made a single task that needs stages**
              whether the 5 conditions are **sufficient** (we have only seen that they are **necessary**)
              whether, even with a one-stage task, **a difference appears if the number of runs is increased**
