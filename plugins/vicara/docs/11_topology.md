Experience-type skills for multiple agents — failure modes and mechanisms

======================================================================
0. What this document is
======================================================================

0.1 Skills come in 5 types
----------------------------------------------------------------------
```
Experience   What was learned by actually doing it. **Obtained by measurement**
Norm         Not fixed from outside; **only the organization can decide it**
             From a narrow agreement to a broad policy; the width does not matter
Rule         **Imposed from outside.** Laws, industry standards, religious and cultural rules, customs
             Cannot be changed at will
Selection    Choose a **configuration** that is effective for the goal, and at each stage choose the fitting norms, rules and examples
Example      Models of good and bad. **What cannot be fully put into words is handed over by example**
```

The axis that separates them is "**what would you do if you were to change it now**".

```
Experience → measure again      Norm → decide again      Rule → ask outside
Selection → re-measure the grounds for the choice        Example → swap in a good example
```

There are 2 places where the border is unclear.
```
Rule vs. example   Cut by **whether one may deviate**. Cannot = rule / may = example
                   The same product changes type depending on who holds it
                   (an experience skill on the giving side becomes an example skill on the receiving side)
Rule vs. norm      The **content** is outside (rule), but **which parts to adopt and how far** is
                   decided by the organization (norm). Not a contradiction; they are different layers
```

0.2 This document deals with the "experience" type
----------------------------------------------------------------------
Improving the experience type is **not accumulation. It is conversion.**

```
I broke rules I had written myself **8 times** (as of 2026-08-16).
Asking the same question 6 times gave body counts of **2,2,1,1,1,1**
→ Holding experience as text does not get it kept
→ Stopping it with a hook made them consistent
```

**The procedure of grouping accidents into families and turning them into mechanisms is itself the content of an experience-type skill.**

0.3 And where several agents work, the configuration matters too
----------------------------------------------------------------------
When deciding "how many bodies and how to arrange them", **"how many points can it score" cannot decide it.**

```
Splitting roles did not increase the number found (measured 3 times, all 3 the same)
Giving a definition of the reviewer did not raise detection (cost 1.14 times; almost free)
On the other hand, measurement did show that sharing context **breaks independence**
```

　**Configuration does not add capability. It swaps failure modes.**

0.4 The order of this document
----------------------------------------------------------------------
```
1  What a family is             What "group by how it takes effect" means
2  How experience is turned     **From a bug fix to a mechanism. There is exactly one procedure, here**
3  Mechanisms needed to run it  What is required for that procedure to hold
4  Reference tables             Tables to look things up in. **No need to read straight through**
5  What cannot be measured yet
```

======================================================================
1. What a family is
======================================================================

1.1 Group by how it takes effect, not by cause
----------------------------------------------------------------------
A family is "a group of defects that take effect in the same way". **It is not grouped by cause.**

```
A hook crashed on an exception
A glob returned []
A regular expression failed
```

The causes all differ (runtime error / no subject / pattern mismatch).
**Yet the fix comes out the same.**

1.2 What "seen from downstream" means
----------------------------------------------------------------------
```
Wrong   downstream = what finally happened
Right   downstream = **the side that next receives that value and judges with it**
```

**If you wait for the final result, the difference is usually visible.** The hundreds of items
missed by narrowing the search range were found later too. **What cannot be told apart is the moment of handover.**

The receiver may be a person, code, or another agent.

1.3 What "looks the same" means
----------------------------------------------------------------------
```
Wrong   accident A and accident B look the same **as each other**
Right   how A looks cannot be told from **A's normal case**
        how B looks cannot be told from **B's normal case**
        → **they share the property "cannot be told apart"**
```

```
A hook crashed               the receiver sees "passed"     ← same as a normal pass
A glob returned []           the receiver sees "no subject" ← same as when there really is none
A regular expression failed  the receiver sees "no match"   ← same as when nothing really matches
```

**The 3 look different from one another.** What they share is only that
**each cannot be told from its normal case.**

1.4 Three questions that settle a family
----------------------------------------------------------------------
```
Q1  What does the failure **hand to the next receiver**
Q2  Can that be **told apart from what is handed in the normal case**
Q3  What does the receiver **do** on seeing it

→ If Q2 is "cannot" and Q3 is the same, it is **the same family**
```

```
Recording "could not measure" as 0   hands "0 items"  → cannot be told apart → **never revisited**
✓ done although the panel died       hands "done"     → same                 → **never revisited**
OK although it ran dry at about 60%        hands "OK"       → same                 → **never revisited**

→ All 3 hand over something different. **Yet they are the same family** (self-sealing)
```

1.5 The same cause can belong to different families
----------------------------------------------------------------------
```
A regex crashes         receiver: "no match"  → **cannot be told apart** → passes
                        family: passes even when it crashes

A regex is too broad    receiver: "matched"   → **being rejected is visible**
                        family: a different one (over-detection). **It can be noticed, so it is not sealed**
```

Both causes are "how the regex was written", but **the prescriptions differ**.

1.6 Why this way of grouping leads to a prescription
----------------------------------------------------------------------
```
If what a family shares is "**cannot be told apart**",
the prescription is always "**make it possible to tell apart**"
```

**Once the family is fixed, the direction of the tactic is fixed.** The concrete tactic is then chosen by cost.

1.7 族は「1件の性質」ではなく「集合の性質」 (a family is a property of a set, not of one case)
----------------------------------------------------------------------
```
Can it be told from normal, seen from downstream    → **can be judged from 1 case**
Does the same way of taking effect occur elsewhere  → **unknown until a 2nd case appears**
```

**The 1st case is an "accident", not yet a family.** The measurements are themselves the evidence.

```
自己封印              **5件目**でようやく「同じ族」と気づいた        → **I-20**  (self-sealing: seen as one family only at the 5th case)
正規表現が落ちる      **3回**繰り返してから、契約試験に一般化した    → **I-11**  (a regex crashes: generalized into a contract test after 3 times)
材料に答えが残る      **5回**。機械が止めたのは5回目だけ            → **I-21**  (the answer is left in the material: 5 times; the machine stopped only the 5th)
PR の base 取り違え   **3回目**で検査を作り、それが3回目を捕まえた   → **N-36**  (wrong PR base: a check made at the 3rd time caught that 3rd time)
```

**The reference at the right end is required.** If a family named here is not in 1.8,
**the ledger is in the state "knows it but does not count it".**
That is what happened —— "the answer is left in the material" **had records in 18 places,
yet was not in the master 7 lines below** (found on 2026-08-22; pointed out by the user).
The contract test (invariant 7) checks that these references resolve.

**Every one of them looked like "just a bug" at the 1st case.**
It is not that "a bug that does not become a family is out of scope". **It is just at 1 case so far.**

1.8 **The ledger of families (master)**
----------------------------------------------------------------------
**This is the canonical source for the number and names of families.** Other documents do not write the number; they refer here
(`docs/10` is the record of measurements, `docs/12` holds the plugin's own articles).
**When they increase, fix only this place.**

### How to read it

```
Layer     fix / bind / show (2.4)
State     ○ implemented / △ a tactic exists but not implemented / × **no tactic** (with reason) / − not sorted
Condition and observed domain   **Where, and how many cases were seen.** Promotion and species estimation look only here
Entry × kind                    **At which entry, and when what kind of thing passes through it, it appears.** This decides the range to close
```

**The entry alone does not decide it** (measured on 2026-08-23).
Even at the same entry, **if the kind of thing passing differs, the family that appears differs.**

```
Measured   paths that write to the distributed files
           code (.js/.py/.json)  Write/Edit **71** / Bash **3**   → 24 to 1
           documents (.md)       Write/Edit **47** / Bash **30**  → 1.6 to 1
→ **33 cases did pass** through the Bash path. What did not appear was the family,
  because what passed was **appending to documents**
```

**Closing it by looking only at "the entry leaks" lets false firing win.**
The value of closing it is decided by **entry × kind × measurement**.

**The observed domain is not a new axis.** It only **writes down what was already in use** in the promotion
judgment ("does it hit in another domain") and in species estimation ("take the number of domains as the unit").
Because it was used but not written, **one could not read how many cases and how many domains each family had.**

```
Filled  **23/23** (on 2026-08-23 the remaining 5 were searched for and filled)
```

**Once filled, "empty" turned out to be of 3 kinds. Do not mix them.**

```
Measured (12)         Domain and count can be written. **Usable for promotion and species estimation**
Did not appear (1)    T-1. It did not appear in measurement T4. **The cell is not filled** (14 §2)
                      The asymmetry "fills if it appears / does not fill if it does not"
Too small a base (1)  T-6. In both T2⑤ and T3⑤ the task text's subject was 1 file, so
                      **there was no one to share it with**. "It did not appear under conditions where it rarely appears"
Measured 0 (1)        K-29. T5 and T6 have not been built, so **there is nothing to aim it at**
```

**4 of the 5 had been "not searched", and in fact material existed.**

```
T-3  ledger `deny_partial_test_claim` **13 cases** (**as of 2026-08-23**) (**the ledger moves; the current value is from `deny_series.py`**) (it was just not searched)
T-7   **all 3 cases appeared** in measurement T4 ([導]→[測], with measurements of references dropping stage by stage)
T-9   ledger **21 cases** (`deny_no_launch` 15 / `deny_no_verdict` 6; **as of 2026-08-23**) (**the ledger moves; the current value is from `deny_series.py`**)
T-1   ledger `deny_missing_material` **2 cases** (**as of 2026-08-23**) (**the ledger moves; the current value is from `deny_series.py`**) + the record that it did not appear in T4
```

**What could be learned by looking at the ledger had not been written in the table.**
This is the **6th case** of "forgetting to put it in the ledger" (completeness).

**It was decided not to add a "discoverer" column** (2026-08-23, the user's judgment).
The discoverer of all 8 candidate families was this side, so **it does not split as an axis.**
For mechanisms the discoverers did split (user 10 / this side 9 / another session 6),
**but for families they do not.** That is the difference between mechanisms and families.

**× is not negligence; it is a boundary.** "What share of families can be bound" can be counted here.
**Forcing out a tactic to bind turns it into "the check asserts nothing" (I-13).**

### The table of families —— **`plugins/vicara/data/families.md` (generated)**

The canonical source is `plugins/vicara/data/families.json`. **31 entries.**
Three groups —— **changes with configuration 10 / appears under conditions 4 / independent of configuration (layer I) 16**.

**Externalized on 2026-08-31.** While it sat here as a prose table, the machine
read it with regular expressions, and mutation tests gripped **the whole line, down to the column-aligning spaces**
(like `| T-1 | ひねり出し… | ○ | ○ P10 [測] | ○ |`).
**Realigning the columns makes the mutations stop reaching.** → In JSON, neither is needed.

**To fix it, fix the JSON and run `node plugins/vicara/scripts/topology_data.mts`.**


### **Duplicates and ambiguities found by recounting** (2026-08-22)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### Looked up in reverse from the mechanism side (2026-08-22)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **Family candidates that came out of the reverse lookup (N-31 to N-35)**

**Not yet promoted to families.** Promotion needs the same procedure as `docs/10`
(**does it hit in another domain**).

#### **Result of trying to promote —— 0 cases** (2026-08-22; `docs/10` §14)

```
Aimed at   domain A (the record of an external data-collection job, several hundred lines). All **5 cases** were read in full
Result     **all 5 fell into known families. N-31 to N-35: 0 cases**
```

**The reason they did not hit is not that they are not families.**

```
All 5 of N-31 to N-35 belong to "**running several sessions and repositories**"
  handoff letters / merged branches / past agreements / declared scope of work
Domain A is **data collection in a single session**. **No letters, no merges, no branches**
→ **It was tried on a domain with no room to hit.** A mistake in choosing
```

**Promotion needs another multi-session operation. Only one is at hand.**
→ **N-31 to N-35 stay as "candidates".** They are not counted in the ledger's number of families.

**One near miss** —— case 4, "**the ruling reached only the master**".
The place it was recorded was not the place that gets read. **It is the reverse of N-31**, but whether it is the same family is not decided.

```
N-31  **Put it in a place that does not last**
     Write the content in a medium that disappears (the conversation), not in one that lasts (the letter)
     Measured: of 74 SendMessage messages, doorbells 0 / 10,264 characters = 34% of the letters
           **and inside them, 4 findings not written in any letter**

N-32  **Fix it on the spot and stop there**
     Admit the failure yet touch not a single mechanism ("stops at the fix layer" in 2.4)
     → **the relation between families and layers has itself become a family**

N-33  **Keep throwing into a closed path**
     Throw to a destination that no longer receives, as if it still arrived
     Measured: push to a merged branch **twice**. The content did not get into main

N-34  **Cannot tell, oneself, whether it was remembered or reconstructed**
     Affirm a past agreement without looking up the record
     Measured: 2026-08-17 "〜ではなかったでしたっけ？" ("wasn't it ...?") → "そうでした。" ("yes, it was.") (it was a reconstruction)

N-35  **Step out of the declared scope**
     The **reverse** of I-12 (gap between declaration and implementation). Touches what is not in the declaration

N-36  **Get the PR base wrong**
     Measured: **3 times**. A check was made at the 3rd time, and it caught that 3rd time
     → 1.7 had named it as a family, yet it was not in the ledger (2026-08-22)

N-40 **There are 2 entries, but only one is watched**
     **However, "the entry leaks" alone does not make a family.**
     Where a family appears is decided by **entry × kind of thing that passes through it**
     (measured on 2026-08-23. 33 cases passed through abspath's Bash path, but
      what passed was **appending to documents**, so the family was 0 cases)
     The mechanism exists, the tests pass, and it works at that entry.
     **But there is another entry that does the same thing, and things pass straight through it**
     Measured: **8 of 16** (2026-08-23; the table in 3.3)
     The most common form is "**there are 2 paths for writing**" ——
     `Write`/`Edit` and `Bash`'s `cat >` / `sed -i` / `tee`
     → K-27 closed both sides on 2026-08-23
     → **4 were measured** (2026-08-23)
       abspath **0 cases** / recall **0 cases** / payload **was not a hole**
       **hearsay 133 cases (the cap)** ← **only this one is real**
     → The dividing line is "**does the same kind pass**"
       2 entries + same kind → real / different kind → nominal
     → track / fixit / run **cannot be measured** (they need that turn's state)

N-38  **Meaning to undo, erase the main work**
     An operation meant to "undo only the last change" **throws away the uncommitted
     work sitting in the same place along with it**. No confirmation appears
     Measured: **twice** (2026-08-22 `git reset --hard` /
           2026-08-23 `git checkout -- docs/11`). **Both were erased by this side**
     → mechanism: **discard-guard** (the 16th)

N-37  **The tactic that fixed it opens an entry for a new family**
     Measured: "numbers scatter" was fixed by **deciding on one master** (2026-08-22)
           → the same day, 2 cases of "**forgetting to put it in the master**" appeared
           → **If there is nowhere to put it, there is no forgetting to put it.** The tactic gives birth to a family
     The reverse of N-32 (fix it on the spot and stop there). **It appears precisely because a mechanism was made**
```

### **The consistency family and the completeness family are different** (2026-08-22, pointed out by the user)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **Discoverer —— who noticed the family** (added on 2026-08-22)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **Discoverer per mechanism** (on 2026-08-22 the column was added to every mechanism; pointed out by the user)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **What the reverse lookup showed**

```
"Fell from the sky" (no origin)                             **0**
"The record does not reach" (older than the logs)           **3**
**The biggest discoverer is neither the mechanisms nor me, but the user**  **10 + 1 (both)**
Found by a mechanism itself                                 **1** (payload-guard)
```

**The forecast was wrong.** I predicted "9 of the 15 with no entry will turn out to be this side",
but **in fact 6 were the user and 1 was measure.** The accidents had been written,
but **who noticed had not, so they looked like my own credit.**

**The time lag is short.** From the user's remark to the first appearance of the mechanism, **2 to 31 minutes** in 5 of 6 cases.
**They are made on the spot.** So they stayed neither in memory nor in the record.

**"Look it up later in the logs" did not hold.** Judging automatically by proximity,
**all 11 cases missed** (it read summary blocks, unrelated remarks and instructions to agents
as the user). **It can only be written at the time of writing.** The contract test made the column required.
**It passes even when empty** (a tactic of the show layer, not of the bind layer).

**This splits the layers mechanisms watch from those they do not.**

```
Layer mechanisms watch       what can be told from spelling (cut off / no denominator / `$?` after a pipe)
Layer mechanisms do not      **"this document's way of counting is scattered"**
                             **"the answer is in the material"**
                             **"the grounds for the estimate are not written"**
→ The latter were **found only by a person, or by a session holding other material**
```

### **Which loop's stop condition it binds** (2026-08-26)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **In one line**

**ratchet is a tool that replaces self-reported stop conditions with stop conditions a machine checks.**

```
The article recommends  "**hand over a means of self-verification**", "**the more quantitative the check, the better**" → **the instruction side**
This side               **deny self-reports by machine** → **the mechanism side** (the line in `docs/12`)
```

**The measurement of 2026-08-23 shows that instructions are not enough** ——
the note in `intent-guard`: "**a few hours after qm drew this line, this side stepped on it a 3rd time**".

### **Calling this role "伴走" (running alongside)** (2026-08-29; decided by the user)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### How many tactics the other 3 types have now

```
**② goal-based** (max turns)        `deny_over_bodies` (at most 2 bodies) **only**
                                    **there is no "stop after stepping on the same deny N times"**
**③ time-based**                    `deny_run_in_progress` (do not move the version during a run)
**④ proactive** (no one present)    **no dedicated tactic**
```

**④ is the thinnest.** And the article names ④ as the hardest form.
**It points at the same place as "about 70% found by a person reading" in `docs/25`.**

### **Always write the measurement date on the numbers in this table** (2026-08-26)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### State of the bind layer (counted from this table)

```
○ implemented    **23** (T-1 **T-3** T-5 T-6 T-7 T-9 T-10 K-27 K-28 **K-30**
                        I-11 I-12 I-13 I-14 I-15 I-16 I-18 I-19 I-20 I-22 I-23
                        I-25 **I-42 one thing has several names**)
△ a tactic exists, not implemented **8** (**T-2** / T-4 / **T-8** / K-29 / I-17 / I-21 / **I-24**
                        / **I-26 a record of a partial run looks like a record of a full run**)
× no tactic      **0**
素手 (bare hands) **0**
− not sorted     **0**
                 total **31** = family rows
  確認: `python3 -B -c "import json,io,re,collections;d=json.load(io.open('plugins/vicara/data/families.json'));c=collections.Counter(re.sub(r'^\**','',str(v.get('bind','')))[:1] for k,v in d.items() if not k.startswith('_'));print(' '.join(f'{k}{c[k]}' for k in sorted(c)))"` → `△8 ○23`
族の行            **31行**（T-3 を含む。**逆引きの表は数えない**）
  確認: `python3 -B -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/families.json')) if not k.startswith('_')]))"` → `31`
```

**I-25 moved from `×` to `○`.** (2026-09-02; pointed out by the user)
Its original name, "**report an error on the measuring side as an error on the measured side**", was
**secondary harm**. The primary harm is "**not noticing that the measuring instrument is broken**", and
once rewritten, **P29 (positive control: break it and see whether it turns red) can be placed**.
**"It can only be seen from outside the instrument" is correct. But breaking it to look is done from outside.**

**I-42 was promoted from candidate.** (2026-09-02; candidate `N-42`. **The 1st promotion to a family**,
**the 1st set promotion**.) The tactic **P30** (match names between the writing side and the ledger) was
**registered first** —— the gate of set promotion requires "first team only when family × enforcement point × mechanism are all there",
so **a family without a tactic cannot be promoted**.
**All 4 parts** of P30's implementation **already existed** (type 11 of stage a / gate ⑥ / the initial letter matching `group` /
checks V18, V19, V21) —— **again "implemented but not in the ledger"** (the 3rd case).

### **I-22 was promoted** (2026-08-23; from G of registration 22)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### One more point for the species estimate

```
Domains A and B compared       match **3 families**
3rd sample (10 cases)          known 5 / new **5**
4th domain (8 cases)           known 6 / new **2**
Domain A revisited (5 cases)   known 5 / new **0**
5th (qm itself, 2 cases)       known 2 / new **0**
**Transcription (15 cases)**   known **10** / new **1**
```

**The rate of new ones keeps falling** (5 → 2 → 0 → 0 → 1).
**But this is an estimate, not a proof.**

### **Most "cannot be judged" turned out to be "the whole cannot be judged, but a part can be checked"**

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **The 5 "− not sorted" families were cleared** (2026-08-23; started on the user's instruction)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### **K-27 closes only one side** (measured on 2026-08-23)

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

### Why only K-29 is △

```
A tactic exists     P21 "put a cap on the amount that grows, and stop when it is hit"
                    already used in 3 places —— peer-guard `BODIES=2` (bodies) /
                    run-guard 30 minutes (time) / bell-guard `N` (doorbells)
Not implemented     applying it to **mutual calls**. The reason is not negligence
                    T5 and T6 have not been built, so **this family has 0 measured cases**
                    Placing a tactic with no subject turns it into I-13 (the check asserts nothing)
```

**It is △, not ×.** It is not that there is no tactic; **there is nothing to aim it at yet.**

**To get "the share of families that can be bound", the − entries must be cleared.** That is the next piece of work.

### **This number was wrong until 2026-08-22. The check let it pass**

**この節の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03） (the body of this section moved to the journal)

2. 経験の回し方 (how experience is turned) — from a bug fix to a mechanism
======================================================================

2.1 The procedure (**the only procedure in this document**)
----------------------------------------------------------------------
```
 0  **Decide the adversary** (3.1). Is it drift / corner-cutting, or does it include deliberate sabotage

 1  An accident happens
      **Undo the damage**
      **Write a test that fails first → fix**
      **Record in 1 line how it takes effect**   ← skip this and families stay invisible

 2  When **2 to 3** cases with the same way of taking effect pile up, **set them up as a family** (chapter 1)

 3  Ask the family "**when can it be known**" → the **enforcement points** narrow down (3.2)

 4  Ask the family "**can it be bound**" → the usable **layers** are decided

 5  Choose **fix / bind / show** by requirement and cost (2.4)

 6  Turn it into an **invariant** (a sentence a machine can mark ○ or ×) and place it at the enforcement point

 7  **Apply mutations and confirm that it works**

 8  Check after placing it
      **Does everything pass through the enforcement point? Is there no entry that goes around it?** (3.1)
      If several sit on the same enforcement point, **are they hiding one another?** (3.4)

 9  When choosing a configuration, look at **which families it swaps in and out, and the cost** (4.3, 4.4)

10  **Layer I** appears in every configuration. Set operating discipline separately (4.5)
```

2.2 The whole picture
----------------------------------------------------------------------
```
An accident happens
　├─ Undo the damage
　├─ **Write a test that fails first → fix**     ← per case. Always do it
　└─ **Record in 1 line how it takes effect**
　　　　│  2 to 3 cases with the same way of taking effect pile up
　　　　↓
　　　**Set them up as a family**
　　　　↓  when can it be known → enforcement point
　　　　↓  can it be bound     → usable layers
　　　　↓  choose fix / bind / show
　　　　↓  turn it into an invariant and place it at the enforcement point
　　　　↓  **apply mutations and confirm**
　　　**Mechanism**
```

**The upper half is bug fixing, the lower half is turning it into a mechanism, and the joint is "the record of how it takes effect".**
**An organization that turns only the upper half steps on the same family again and again.**
Because it does fix things, each time it looks like "a new bug".

2.3 At 1 case, and once it is a family
----------------------------------------------------------------------
```
                    At 1 case                   Once it is a family
--------------------------------------------------------
Subject             the cause of that 1 case    **the set of ways of taking effect**
What is made        **a regression test**       **a mechanism**
Range protected     **that input only**         **every case of that way of taking effect**
Cost                cheap                       high (paid up front)
How to confirm      **make it fail first**      **apply mutations**
```

**A regression test is "binding" for 1 case.** The same tactic, only the range differs.

The reason to "write a test that fails first" is that **it is the same as applying the mutation first.**
If you write the test after fixing, you do not know whether the test bites.

**The guide for promotion is 2 to 3 cases.** Below that, keep only the record.
There are in fact 4 that have only been recorded and not set up as families.

### For agents, this table shifts a little

Because the other side is a reasoning machine, the meaning of "fix" changes.

```
Conventional program   fix the code + regression test   → **deterministic. Never happens again**
Agent                  add one line to the prompt       → **probabilistic. Only becomes less likely**
```

**There is a measurement.** Even with "the body count is always 2" written in the prompt,
six runs of the same question wavered as **2,2,1,1,1,1**. **Stopping it with a hook made them consistent.**

```
Consequence 1  **The first response (adding to the prompt) does not count as a fix**
               → the count until it falls into a family **piles up faster than for a program**
Consequence 2  the regression test itself is probabilistic
               → running the same configuration twice, **2 hits swapped places**
               → one green run is no comfort. **Draw a baseline and measure the width of the noise first**
```

### Failures come in 2 kinds, and **the prompt touches only one of them**

```
From reasoning   missing knowledge or rules. **A first response by prompt is possible**
                 e.g. not writing the range searched / forcing something out when there is none

From structure   comes from how the setting is built. **The prompt cannot move it by a single line**
                 e.g. one word in the launch arguments throws away the specified permissions
                      the enforcement point that watches the end of a turn does not fire inside a body
                      a roster is handed out, and 2 bodies meant to be independent learn of each other
```

**For structural failures, a mechanism is the only tactic from the start.** There is no first-response stage.

### And with agents, "the same failure" is harder to see

The surface of the output changes every time, so **it is easy to read the 2nd case of the same family as "something else".**
That is why **the need to group by how it takes effect (chapter 1) is higher than for programs.**
Self-sealing was recognized as one family only at the **5th case**.

2.4 Three layers of tactics — fix / bind / show
----------------------------------------------------------------------
```
Fix     fill the gap on the spot          add what is missing / widen the range searched
Bind    keep it from happening next time  test / hand over by type / refuse
Show    make what happened visible        have the range declared / count what was reached / leave a record
```

```
        Cost                  Certainty                   Recurrence
Fix     low (once)            **only on the spot**        **not prevented**
Bind    high (paid up front)  high                        prevented
Show    medium                medium (depends on reader)  **can be noticed**
```

**The order of choosing does not start with cost.**
```
Must recurrence be prevented → **bind**
Is noticing enough           → **show**
Is fixing just this once enough → **fix**
　decide this first, and then choose by cost and certainty
```

"Record in 1 line how it takes effect" (step 1 of 2.1) is also **the show layer**.
Skip it and families stay invisible forever. Step on it 5 times and all 5 look like separate bugs.

2.5 "Where to place" the tactic — **from outside / from inside** (added on 2026-08-27)
----------------------------------------------------------------------

**この章の本文は `docs/11a_topology_log.md` に移した。**（2026-09-03。日誌と台帳を分けた） (the body of this chapter moved to the journal)

2.5 Worked example ① — **a family that cannot be bound**
----------------------------------------------------------------------
```
1 Accident  narrowed the search to 1 directory and wrote "only 2 items can be filled in" for the collection targets
            → **there were really hundreds of items, in another CSV**

2 Effect    **treated the range searched as the whole**
            ("which directory was looked at" is the cause, not the family)

3 When can it be known
            only **after** the report is written → **only the exit point**

4 Can it be bound
            "was everything looked at" **cannot be judged by machine** → **no tactic in the bind layer**

5 Tactics left
            fix   widen the range searched   → the collecting side chose this
            show  have the range written     → the harness side chose this

6 Mechanism invariant "a sentence that claims full coverage has the searched range written"
            → at the end of a turn, if there is a coverage claim and no description of the range, stop

7 Mutation  drop one condition and confirm that the test turns red
```

**Knowing that "it cannot be bound" is a result.** Forcing a rule here
gives a check that picks up by word match, and things slip through.

2.6 Worked example ② — **a family that can be bound**
----------------------------------------------------------------------
```
1 Accident  asking the same question 6 times, the number of bodies launched was **2,2,1,1,1,1**

2 Effect    **order violation** (stepping off the decided procedure)

3 When can it be known
            known **at the moment of trying to launch** → **the entry point**

4 Can it be bound  the number can be counted by machine → **it can be bound**

5 Choose    fix   stop it only that time    → recurs
            show  count and show it later   → noticed after it happens
            bind  **cut off at a constant** → does not happen ← this was chosen

6 Mechanism invariant "bodies launched with the same task text do not exceed 2"
            → just before launch, refuse the 3rd body

7 Mutation  change the cap and confirm that the test turns red
```

2.7 Side by side, the role of the family shows
----------------------------------------------------------------------
```
                     Example ① (range searched)   Example ② (wavering body count)
When known           **after writing the report** **before launching**
Enforcement point    only the exit point          the entry point is usable
Can it be bound      **× cannot be judged**       ○ can be counted
Tactics left         fix / show                   all 3 layers usable
```

**Different families allow different sets of tactics.** This is what "derive from the family" means.

2.8 Common mistakes (all actually made)
----------------------------------------------------------------------
```
① Grouping by cause
   Grouping as "a problem of how the regex was written" puts glob's [] in a separate bin
   → **one cannot notice that the same prescription works**

② Skipping step 3 and thinking from the mechanism
   Starting from "let's place a hook" puts an entry-point mechanism on a family
   that can only be caught at the exit point → **it does not fire**

③ Trying to bind without checking step 4, "can it be bound"
   Tried to catch "do not write the answer in the task text" by word match
   → **a machine cannot judge content.** The only way was to have another body read it

④ Always choosing "bind" at step 5
   Binding is paid up front. **For some families, noticing is enough**
   → conversely, a family handled only by fixing **always comes back**

⑤ Skipping the mutations of step 7
   "The tests are green" is no ground that the mechanism works
   → of 17 mutations chosen by another body, **16 passed while staying green**

⑥ **Thinking "I will not step on a family I know"**
   On the **same day** that family 3 (treating the range searched as the whole) was written into the document,
   I wrote that I had "corrected" a search result cut off by narrowing the range. **A mechanism stopped it**
   → **knowledge is no substitute for a mechanism.** This was the 2nd time
```

======================================================================
3. Mechanisms operation needs — what makes this procedure hold
======================================================================

3.1 Assumptions — if they break, every mechanism becomes void
----------------------------------------------------------------------
### Who is the enemy (threat model)

```
L1 drift              forgets the discipline it wrote itself, or pushes past it
                      [measured] broke the discipline it wrote itself 8 times. Agent counts 2,2,1,1,1,1
L2 cutting corners    skips tedious steps. Asserts without checking
L3 deliberate attack  a participant actively works to get around the mechanism
```

**This document's default is L1 and L2.** Under L3 the meaning changes.
```
failure policy  Under L1, "passes even when it crashes" is an inconvenience. **Under L3 it is an attack path**
self-report     Under L1, "write the range you searched" works. **Under L3 one can write a lie**
```
**A cross-organization setup includes L3 by definition.**
**Unverified.** No adversarial evaluation has ever been done.

### Does everything go through an enforcement point (complete mediation)

```
complete mediation      every relevant action goes through an enforcement point, with no exception
tamper-proof            participants cannot rewrite the enforcement point itself
small enough to verify  the enforcement point is a size whose correctness can be checked
```

**Examples where it is actually broken (measured)**
```
・The enforcement point that watches the end of a turn **does not fire inside an agent**
・When the enforcement point itself crashes, things pass straight through. **All 3 times it crashed, they passed**
・The tests had never once gone through the declared entry point
・**The permission layer can be removed wholesale by a mode.** And it actually was removed
　(2,342 lines of the record of the session that wrote this document carry that attribute)
```

**There are 9 usable enforcement points. On 2026-08-21 all 9 were wired.**
```
body loaded      PreToolUse／PostToolUse／Stop／UserPromptSubmit／
                 **SubagentStop**                                **5**
wired only       SessionStart／SessionEnd／PreCompact／
                 Notification                                    **4**
```

**The first item above (does not fire inside an agent) was not a platform limit.**
`SubagentStop` existed; we simply were not using it.
→ **Wired on 2026-08-21, and firing was measured** (agents' text is now checked).

**The 4 wired-only events have no body, but adding one needs no restart.**
`hooks.json` points all 9 at one receiver, and **which body to call is decided by
`registry.json` (read while running)**. → `docs/12_ratchet_elements.md`

### **Generalizing the harness stopped halfway** (2026-08-23. Left as homework)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **There are 2 surfaces where complete mediation does not hold** (2026-08-23. Investigated by qm)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **Applied the surface holes to all 16** (2026-08-23) —— **half had them**

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **This table is written by entry points only. That does not decide it** (corrected 2026-08-23)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **Where a family appears is not "the entry point" but "entry point × kind of thing passing through it"**

```
① structural coverage   the entry points that can produce the effect. **Can be complete** (finite)
② traffic distribution  what passes through there. **Can only be measured. And it moves**
③ value of closing      decided by ① × ②
```

**Covering only the entry points is not enough.** The table below is ① only, so
**do not read it as-is as "8 that should be closed".**

**The most common form is "there are 2 paths for writing".**

```
`Write`/`Edit`                         → abspath / track / fixit look
`Bash` writes (`cat >` `sed -i` `tee`) → **none of the 3 look**

`Bash` git                             → run-guard looks
rewriting a meter directly with `Write`/`Edit` → **nobody looks**
```

**The same form appears in 8 gates. It is not a coincidence one at a time.**
→ family **N-40 "there are 2 entry points, but only one is watched"**

### **But we have not decided to close them now**

```
cost      8 gates × adding wiring + fitting the judgment to the new entry point
danger    **more false fires.** For example, widening abspath to Bash
          could hit even **read-only commands** (grepping under home, etc.)
unmeasured we have not yet counted **whether these holes were actually stepped on**
```

**First count "was it stepped on" from the ledger.** Closing can come after that.

### **Measured the 1st —— it had not been stepped on** (2026-08-23. abspath-guard)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **Measured 4 —— 3 nominal, 1 real** (2026-08-23)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **"2 entry points" alone does not separate real holes from nominal ones**

```
2 entry points + **same kind**       → **a real hole** (hearsay)
2 entry points + **different kind**  → **a nominal hole** (the other 3)
```

**The value of closing is decided not by the number of entry points but by "does the same kind pass through".**

### **Closed hearsay only** (2026-08-23)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### `payload-guard` was not a hole in the first place

```
Of 256 SendMessage calls, **5 were addressed to agents**
The other 251 were addressed to other sessions (qm / measure / team-lead / …)
→ **Not payload-guard's ground.** Should be removed from the table
```

### hearsay's 133 is an upper bound

`EXHAUSTIVE` false positives are mixed in (in a sample from prereg 22,
judgments on words of the same kind had **30% false positives**). **Use it with that caveat.**

### track / fixit / run cannot be measured

```
track / fixit  "the declared range" and "did it admit the failure" depend on **the state of that turn**,
               and cannot be rebuilt from the records (the same form as E in prereg 22)
run            needs the window of the run rebuilt. **The rebuilder's fidelity becomes a new confound**
```

### What measuring showed —— **a hole and being stepped on are different things**

```
before     "2 entry points, only one watched" = a hole. Should be closed
after      **the hole exists, but in 8 months of records it was never stepped on**
```

**Closing it would make all 1,646 heredocs subject to judgment,
and false fires like the 2 above would appear.** When false fires pile up, the escape hatch becomes routine and
**the mechanism dies** (on 2026-08-23 we had just fixed rc-guard's 31% false fires).

→ **abspath-guard's surface hole is not closed.** The reason is written down and kept.

**The distinction between "a mechanism exists" and "the family is closed" gained one more step.**

```
① does a mechanism exist
② does it cover every place where the family appears (= surface holes)
③ **are the uncovered places actually stepped on**  ← decided only after measuring this far
```

**The remaining 7 are unmeasured.** About 15 minutes each.

### Bypass — the proper path stops being used

**When a mechanism is in the way, people make another entry point. There are measurements.**
```
When we tried to measure a setup's effect, the rule "it has not been through review" stopped the launch.
The rule worked correctly —— **the mechanism cannot tell measurement from real operation.**
So the measuring side **bypassed the setup and launched the agent directly.**
→ The rule was not broken. **It just went outside the rule.**
```
**The count cannot be taken. Count by form (3 forms measured).**
```
remove the plugin and launch the agent directly   went outside the mechanism
run directly, not through the declared entry       the contract tests called `sys.executable` directly
remove the permission layer with a mode            **the whole session ran with it removed**
```
There is no way to count "how many times we bypassed". **That itself is a gap in the showing layer.**

There are 3 remedies. **Reduce entry points / leave bypasses in the record / make the proper path cheaper.**

### Asymmetry of trust — the watching side can be weak

```
gatekeeper, once   **73,080** (measured)
one agent          **846,203 to 967,749** (measured)
→ **1/13 of the side being stopped is enough for the stopping side**
```

"**Placing one cheap watcher**" is more cost-effective than "lining up another strong agent".
This agrees in direction with the measurements (3 times) where role division showed no gain.

What the watching side needs is not capability but **a fixed output form / a narrow reference
range / falling to the refusing side when it crashes**.

3.2 Enforcement points — where it can be stopped
----------------------------------------------------------------------
**The table is `plugins/vicara/data/enforcement.md` (generated).**
The canonical source is `plugins/vicara/data/enforcement.json`.

**Externalized on 2026-08-31.** When it sat here as prose, a machine read it with
regular expressions, and **the convention "the ID goes outside the brackets" existed only in code** (0 in the documents).
It was broken in 4 places on the same day, and the column alignment was off on 11 lines. → With JSON, neither is needed.

**To fix it, fix the JSON and run `node plugins/vicara/scripts/topology_data.mts`.**

**Where they can be placed has a range.**
```
before the material is ready → cannot judge (nothing to look at)
after it was stopped         → too late (it has already happened)
→ enforcement points exist **only between these two**
```

**The properties that can be enforced are also decided by the enforcement point.**
```
E1 to E4 (only stop)        can enforce only "what must not happen"
E5 (stop the end)           **can enforce "what must happen"**
```

3.3 Kinds of mechanism — what it stops with
----------------------------------------------------------------------

**The board is not coarse. The tool is of one kind.** (2026-09-03. **An independent review showed it by machine count**)

```
enforcement points  E1=7 E2=3 E3=8 E4=3 E5=7 E6=7 E7=1
mechanisms          M1=8 M2=1 M3=2 M4=11 M5=8 M6=1 M7=5
```

**Tactics gather in M1 (refusal), M4 (forcing a form) and M5 (record and match); M2, M3 and M6 have only 1 or 2 each.**
The 3 empty ones are **what cannot be made into a hook** ——
M2 (limiting permissions) needs **how tools are handed out**, M3 (cutting off information) needs **the handing side**,
M6 (isolation) needs **a tool that makes the place**. A hook can only "look at one sentence and stop it".

**Support**: M6's only entry is **not a hook** (`isolation: worktree`).

**On the enforcement-point side, apart from E7 they are spread out.** E7=1 equals M6=1, so we do not write "almost even"
(we once wrote that and the independent review corrected us. **E7 has only 1 tactic** is accurate).

→ **Filling the empty cells needs tools other than hooks.** Adding tactics keeps them falling into the same cells ——
  on 2026-09-02 we added **8** tactics and the cells grew by only **1** (15 → 18).


fail-closed 現況: 代入 **0本 / 0本**（`_fail_closed` **0本** ／ `_fc` **0本**）
  確認: `grep -l 'sys.excepthook' plugins/vicara/hooks/*.py | grep -v _base | wc -l | tr -d ' '` → `0`
  **This line is the mark. The number in prose is written only here.** (fail-closed status: assignments)
  (**The `確認:` line right below is the formula that makes the tool say this number, not a separate number.**
   Added 2026-09-21. **If it stays as "the number is written only here", the next reader
   reads it as "the mark is broken" and comes to delete one of them** —— pointed out by the independent review)
  **When the log was cut out on 2026-09-03, this mark flowed to the log side and the check failed.**
  This is because it sat under `### **ハーネスの汎化は、半分で止めた**（2026-08-23）`,
  **that is, the ledger's content was under a dated heading.**
  **A date is a proxy for "is this log", and cannot separate them by itself.**
  What separated them was that **it was a line the check reads** —— we learned it only when it failed.

**The table is `plugins/vicara/data/mechanisms.md` (generated).**
The canonical source is `plugins/vicara/data/mechanisms.json`. **7 kinds.**

**Easy to confuse with tactics (P).** Mechanisms are the 7 kinds M1 to M7, and
a tactic is the combination that decides **where and on which family that mechanism is applied** (→ 4.1).

**How far it can be imposed is decided not by the mechanism's nature but by "how much is held".**

```
M2・M6      **can be imposed if the other side's execution environment is held. Cannot if it is not held**
M1/M3/M4/M5 **can be imposed at the boundary alone**
M5          **weakens under L3** (the record becomes self-report)
```

**It originally said "M2 and M6 cannot be used unless held"** (rewritten 2026-09-02).
Read that way, it **looks like a property of the mechanism**, but **this is about the form of distribution.**
Under the same IdP the permissions can be held, and isolation can be designed by oneself.

Measured: **M6 is already in use** —— isolating agents (`isolation: worktree`) and
the mutation testing copy (`mkdtemp` + `copytree` in `tests/test_mutations.py:131`).
`mechanisms.json` also wrote "**M6 is not implemented**", which was wrong:
**the implementation existed but the ledger did not point at it** (the same form as `blind-reader`).

→ Precisely: "**the only setup where they cannot be imposed is T7 (cross-organization; the other side's execution environment is not held)**".
Writing "cannot be used" **paints the cell out on principle** (candidate N-47).

3.4 Masking — rules hide each other
----------------------------------------------------------------------
When several rules sit on the same enforcement point, **the one that fires first hides
whether the rules behind it work.**

```
measured, 2  broke the aimed rule, but **another rule rejected it first and it stayed green**
             the 1st clause of one form is fully contained in a form that comes earlier, so it never fires
```

**Execution order may not be guaranteed.** There are 3 remedies.
```
・**Record which rule stopped it.** Do not look only at "did it stop"
・When applying a mutation, look at **whether the aimed rule turns red**
・If there is a dependency, **write it into the code** (it breaks the moment the order changes)
```

3.5 Layer I — families that appear independently of setup
----------------------------------------------------------------------
Families where the binding and measuring mechanisms break. **They appear the same way in every setup.**
**No amount of work on the setup reduces these.** All of the below are measured.

```
passes even when it crashes   cannot tell an exception, a mismatch or an empty result from "normal"
declaration vs implementation drift  never once went through the declared entry point
the check asserts nothing     writes a check that passes either way
not looking at why it worked  looks only at "did it stop", not "which rule stopped it"
reading a fallen base as an effect  the baseline is broken, but the mutation is read as working
passes only locally           holds only in one's own environment
choosing for oneself cannot break it  **16 of 17 ways stayed green**
drifts toward leniency        the ruler drifts in one's own favour
using a proxy as the real thing  coverage from line counts / success at an unobservable grain
```

The remedy is not setup but **operating discipline**.
```
・The enforcing layer refuses when it crashes
・Place tests that go through the declared entry point
・**Apply mutations and confirm the checks turn red**
・**Look as far as which rule stopped it**
・Do not choose mutations yourself
・Draw the line before measuring, and **do not loosen it after seeing the result**
```

### **The moment we wrote "discipline", it fell out of what gets mechanized** (2026-08-21)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

4. Reference tables
======================================================================
**No need to read straight through.** Look things up from the procedure in chapter 2.

4.1 Tactics (手筋, tesuji) — named "binding moves"
----------------------------------------------------------------------
**This section is the list of P1 to P24.**

### What a tactic is

**A name given to a "move" that can be used against a "shape", the family.**

```
"**Once the family is decided, the direction of the move is decided.** The concrete move is then chosen by cost" (1.6)
"**Different families have different sets of moves to choose from.** This is what 'derive from the family' means" (2.7)
```

It has the same structure as tesuji in Go and shogi. **Once the shape is decided the candidate tactics narrow,
but they are not decided uniquely.** In fact there is a measurement where 3 domains chose different moves for the same family (2.4).

### **A tactic is not a mechanism**

This is easy to confuse. **Mechanisms are the 7 kinds M1 to M7** (3.3), and
a tactic is the combination that decides **where and on which family** a mechanism is applied.

```
**族** (family)                  what breaks                      **31種** (31 kinds) (1.8)
**強制点E** (enforcement point E) where it can be stopped        **7種** (7 kinds) (3.2)
**機構M** (mechanism M)          what it stops with               **7種** (7 kinds) (3.3)
──────────────────────────────────────────
**手筋P** (tactic P)             a name for a combination of the 3 above   **36種** (36 kinds) (this section)

**The breakdown per enforcement point is counted by machine.** (2026-09-02)
When E7's row was empty, **not a single tool was counting it** ——
`blind-reader` had existed since 2026-08-18, but entered the ledger on 2026-09-02.
**What is not counted cannot even be noticed as empty.**

確認: `node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');const P=T.load('pattern');const f=(v)=>typeof v.point==='string'?[v.point]:v.point;console.log(T.ids('point').map((e)=>e+':'+Object.values(P).filter((v)=>f(v).includes(e)).length).join(' '))"` → `E1:7 E2:3 E3:8 E4:3 E5:7 E6:7 E7:1`

**clause**             the actual move in this plugin           **10** (docs/12)
```

That is why each row of table 1 holds `tactic ｜ enforcement point ｜ mechanism ｜ family removed`.

```
P1  check the launch arguments   E1 (entry point) × M1 (refusal)       → permission amplification, conformity
P8  attach provenance to material E3 (handoff)    × M5 (record and match) → provenance contamination
P12 do not let only a summary pass E3            × M4 (forcing a form) → degradation in relay
```

### **Tactics are the binding layer only**

**Moves of the fixing layer and the showing layer are not in this table** (2.4).
In the 13 families sorted out, every one has fixing and showing moves, but **they are not in a table.**

### Tactics and clauses do **not map one to one**

The "implementation example" column of table 2 is the mapping. **It has quirks to read.**

```
**many to one**  P2 and P3 → **clause 2** (going through review = record and match, same implementation)
                 P7 and P13 → **clause 3**
**one to many**  P9 → **clause 8 + hearsay-guard** (the implementation is spread over 2 places)
**not a clause (7)**
                 P10 format of the task text / P14 design of information flow / P15 the `tools:` setting /
                 P16 isolation (**not adopted**) / P17 contract tests and mutation testing /
                 P18 and P19 payload-guard
**decided not to bind (1)**  P11 —— a machine cannot judge the uncertainty of a value (below)
```

**That is why there are 10 clauses for 27 tactics.** The numbers are not off.
(**Fixed to 19→24 / 9→10 on 2026-08-30.** Only the numbers were stale)

### Settling P11, P12 and P13 (2026-08-21)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### Provenance is not one thing

```
**from incidents**     P18 (mechanized after stepping on it 3 times) / P19 (measured 2026-08-20) /
                       P12 = clause 9 (measured: 10 of 19 were cut before handing over)
**from outside literature** the fail-closed policy (Kubernetes admission control) /
                       complete mediation, tamper-proof, small enough to verify (the 3 conditions of a reference monitor)
**derived from structure** e.g. "an omission can be seen only at the end point"
```

The "**検**" (verified) column of table 2 holds how each was checked (測 = mutation / 実 = controlled experiment / 未 = unchecked).

**The table is `plugins/vicara/data/patterns.md` (generated).**
The canonical source is `plugins/vicara/data/patterns.json`. **27 entries. Tables 1 and 2 were folded into one.**

**Externalized on 2026-08-31.** When it sat here as a prose table:

```
the convention "the ID outside the brackets, the note inside" was **implicit** in `test_contract.py` (0 in the documents)
  → **broken in 4 places on the same day** (P17 / P3 / P22, and I-13 in the family ledger)
  → **the scan did not know the convention either, and the two errors cancelled each other**
alignment  **11 lines** were off (single-digit tactics had to be written with 2 spaces)
numbers    disagreed in 3 places as **24 / 19 / 18**
```

**The convention itself became unnecessary.** Because `families` is an array and `note` is a separate column.

**To fix it, fix the JSON and run `node plugins/vicara/scripts/topology_data.mts`.**

**P18 and P19 were added on 2026-08-21.** In both, the implementation came first and
**they were in operation without being in the table** (the family "declaration vs implementation drift").
P19 first carried P11's label, but **P11 is a different rule**, so it was renumbered.

**Table 2's columns were folded into the same `patterns.json` as table 1.** The column names were made English.

```
cross_org  境 … can it be imposed without holding the other side's execution environment
on_fail    落 … **the recommended failure policy** (閉 = closed = refuse when it crashes)
evidence   証 … **does evidence remain** that it worked
verified   検 … was it checked (測 = mutation / 実 = controlled experiment / 未 = unchecked)
impl       implementation example
```

**P11 and P19 are different things.** P11 is "hand over a value **with a type of uncertainty attached**",
and it was **decided not to bind it** (a machine cannot judge it. 4.1).
P19 is "do not let **material that does not exist** be handed over", implemented and mutated.

### **2 moves appeared that partly break T-2's ×**

**"The total cannot be measured" and "matching cannot be done" are different.** This is today's gain.

```
×  "did it find everything", "did it see everything"   → a machine cannot judge. **Stays**
○  **P20** is what one has already named in the ledger?  → can be judged
○  **P22** when saying "intent", **was the test that denies it looked at first** → can be judged
```

**Both narrow from "the total" to "an identifiable subset".**
T-2's × was "coverage cannot be judged",
**not "no part of coverage can be judged".**

**P22 comes from qm** (2026-08-23). qm asserted "upstream's intent" twice, withdrew it twice,
and **drew the line itself.** **Not implemented here.**

```
qm measured  08-22 "the approval key is a regular expression, so there is a hole"
                   → `test/orchestrator.test.ts:1930` **was asserting that very behaviour**
             08-21 "the organization's floor disappearing is an upstream bug" → also withdrawn
             **"Opening the test file would have told me in 1 minute"** (qm's own words)
```

### **The reach of mutation testing was a shallower hole than thought** (2026-08-23, closed the same day)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### The remaining boundary

```
reaches        code branches, boundaries, regular expressions / **the content of documents and ledgers**
does not reach the check that guards **`mutations.json` itself** (P23's floor, the discoverer field)
               → that would mean mutating the mutation ledger, the tool measuring itself
               → only by hand. **That stays unsolved**
```

**What follows is the first reading (wrong). Kept as a record.**

**A check that guards data cannot be turned red by mutating code.**

```
measured  mutated `check(len(_ext) >= 1, ...)` → `check(True, ...)`
          → the check **stays green** (the condition just becomes true; it does not turn red)
          → "the aimed check turns red" does not hold, **the mutation does not stand**
```

**Because what it guards is not code but the content of `mutations.json`.**
Invariants 11 and 12 (the discoverer field / the observed-domain field) have the same form, and **cannot be mutated for the same reason.**

```
mutation testing reaches   code branches, boundaries, regular expressions
does not reach             checks that guard **the content of ledgers, documents and settings**
                           → only by hand (this time all were made skills and ✗3 confirmed)
```

**This is a hole in the move that crushes I-13 (the check asserts nothing).**
Tactic P17 (mutation testing) **hits only code.**
Checks that guard documents and ledgers **need another way of applying. There is none yet.**

**P20 is a move that partly breaks T-2's × (false claim of coverage)** (2026-08-22).
"Did it find everything" cannot be judged. But "**is what one has already named
in the ledger**" can. **That the total cannot be measured and that matching cannot be done are different.**
Measured: this move found 2 omissions (an answer left in the material / mistaking the PR's base).
It bites all 4 mutations (delete a reference / a reference to nothing / a single error in a breakdown / **errors that cancel out**).
**Both aim at family ③ (reading an undecided value as decided), but with different moves.**

**Failure policy.** Everything recommends "closed". **On 2026-08-21 all 10 were made "closed".**

```
layer binding launch     body / payload / peer / dispatch     closed first
layer binding reports    abspath / fixit / hearsay /
                         recall / track / verify              **closed last**
```

**If it crashes at Stop, send it back. But on re-entry let it pass** (stopping would make it unable to end).
**Leave the crash itself in the ledger** (`hook_crashed`) —— without it there is no clue for fixing.
Mutations were applied to all 10, confirming **it stops when it crashes** and **does not stop on re-entry**.

**Evidence.** P14 is **proof of an omission**, so it hardly stays in the record. "Did not show"
can only be shown by the absence of a record of showing. In regulated work this becomes a weak point.

**Verification.** **The "未" (unchecked) in the 検 column reached 0** (P11 to P13 settled on 2026-08-21).
Only P11 was decided "not to bind", so its 検 column is `−`.
P14 had been "未", but **there were contract tests, and all 4 mutations applied turned red**
(2026-08-20. payload-guard had been left out of mutation testing's targets).

4.2 Moves per family
----------------------------------------------------------------------
**A family does not decide the mechanism uniquely.** In 2 of 4 families the moves differed (2.4).

### The 4 families whose moves are measured
```
declaration vs implementation drift
  fix    add what is missing              cost low  certainty only on the spot  recurrence **×**
  bind   tests through the declared entry cost mid  certainty high              recurrence ○
  show   count what is reached            cost low  certainty mid               recurrence noticeable
  measured 3 domains **each chose a different layer**

false claim of coverage (treating the searched range as the whole)
  **it shows up in 2 ways** (split on 2026-08-20)

  ①-search  narrowing what is searched (specifying grep / glob / directories)
    fix    widen what is searched     cost high certainty only on the spot  recurrence **×**
    show   have the range declared (P9) cost low certainty mid            recurrence noticeable
    bind   **no move.** A machine cannot judge "did it see everything"

  ②-run     narrowing what is run (running only some tests and saying "passed")
    show   output the number run
    bind   **there is a move.** "Did it run everything" **can be counted**
           invariant "number of tests run ≧ number in the repository"
           the enforcement point is the end point. **Not started**

  → **"No binding move" is limited to ①-search.** ②-run has one

self-sealing (falling to the lenient side and settling oneself)
  bind   refuse when it crashes / make "cannot judge" a third value
  now    **not started** (recommended "closed", but every implementation is "open")

using a proxy as the real thing (3 domains, 4 cases)
  bind   stop using the proxy; hand over the real thing or "cannot judge"
```

### The other 8 families (sorted into 3 layers from the records on 2026-08-20)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### What sorting showed

```
**"Fix" existed for every family sorted**
**"Show" could also be made for every family sorted**
**Only "bind" can be missing** —— in **half of 1 family** of the 13 sorted
(①-search of false claim of coverage. **②-run has a binding move**)
```

**But what was sorted is 13 of the 20 named families.**
```
sorted     all 8 of A and B / permission amplification /
           declaration vs implementation drift, proxy, self-sealing (= passes even when it crashes + drifts toward leniency)
**unsorted 7**  version drift / cycles and runaway / the check asserts nothing /
           not looking at why it worked / reading a fallen base as an effect /
           passes only locally / choosing for oneself cannot break it
```

**P11 to P13 were settled on 2026-08-21** (P12 → implemented as clause 9 / P13 → covered by clause 3 /
P11 → decided not to bind, placed in the showing layer).
Those families **have showing-layer moves**, so **until binding is implemented,
showing gets by** (cheap; does not prevent recurrence, but it is noticed).


### Can it be imposed at the boundary alone (works cross-organization)
```
cannot     P15 (narrowing the other side's tools) / P16 (the other side's execution environment) / P17 (the other side's distribution)
the rest   **can be imposed** (false claim of coverage is weaker as it becomes self-report;
           undecided values need the distribution of material to be held)

single organization  P15 and P16 can be used, so it works even if the rest are thin
cross-organization   **P15 and P16 cannot be used, so the place must hold with the rest alone**
```

4.3 Which families a setup brings in
----------------------------------------------------------------------
**The definitions are `plugins/vicara/data/topologies.md` (generated).**
The canonical source is `plugins/vicara/data/topologies.json`. **T1 to T5 + extensions T6 and T7.**

**The measurement record stays in this section.** The table of which setup brings in which family (40 cells),
cost and waiting time, and the results of 5 batches of runs are below. **They are records of finished runs, so they are not moved.**


◎ brings in / strengthens　○ remains　− cannot happen structurally
[測] measured　[導] derivable from structure　[未] unmeasured
```
                ①       ②       ③       ④       ⑤       ⑥       ⑦       ⑧
------------------------------------------------------------------------
T1 single       ◎[測]   ◎[測]   ◎[測]   −[導]   −[導]   −[導]   ○[測]   ◎[測]
T2 parallel same ◎[測]  ◎[測]   ◎[測]   ◎[導]   ○[未]   −[導]   ◎[測]   ◎[測]
T3 parallel diff ◎[測]  ◎[測]   ◎[測]   ○[未]   ◎[未]   −[導]   ◎[測]   ◎[測]
T4 series       ○[未]   ○[未]   ◎[未]   ○[未]   −[導]   ◎[測]   −[導]   ◎[導]
T5 shared ctx   ○[未]   ○[未]   ◎[導]   ◎[測]   ◎[未]   ○[測]   ◎[導]   ◎[導]

① squeezing out　② false claim of coverage　③ reading an undecided value as decided　④ conformity
⑤ diffusion of responsibility　⑥ degradation in relay　⑦ order violation　⑧ provenance contamination
```

```
T1 has no conformity (1 agent, so there is no independence problem)
T2 has the most conformity (same definition, same model, so errors correlate)
T3 should lower conformity, but **the gain was measured 3 times and appeared 0 times**
T4 removes order violation by structure. Instead it brings in degradation in relay,
　　and provenance contamination **propagates across stages**
T5 showed conformity in measurement. **The only cell where independence breaking was observed**
③ appears in every setup. **Adding agents does not reduce it**
```

### Measured T2, T3 and T4 on 2026-08-21 —— **1 cell filled**

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### 2026-08-21 batch 2 —— T5 (shared context), 3 cases

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### 2026-08-22 batch 4 —— **false-alarm rate. The detection rate became unreadable**

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **This makes all of 7.'s scoring be read again**

```
what we had written      T1 1/3 / T2 2/3 / T3 2/3 / T4 3/3 / T5 2/3
what it meant            "**the rate hit on defect cases**"
what we learned now      **the same agent points things out 3/3 even on cases with no defect**
→ **the detection rate alone cannot tell "found it" from "points at anything"**
```

`score.py` itself had said so from the start.

```
「**対照が無い。検出率だけでは、何でも指摘する体と区別できない**」 ("there is no control. The detection rate alone cannot tell it from an agent that points at anything")
```

**It was written across 4 batches, yet the prereg had not been written.**
It was written in the 5th batch.

### The writing side's predictions all 3 hit again (prereg 17 §8)

```
D  T1's false-alarm rate is 1/3 or more   → measured **3/3**      hit
E  T2 is at least T1                      → measured 3/3 (same)   hit
F  detection and false-alarm rates are **the same order** → detection 1/3, 2/3 vs false alarm 3/3   hit
```

**The only miss was T4③ in §2 of prereg 14 (`14_prereg_topology.md`; moved to maynae-evals on 2026-11-09)** (it did not appear in 12 runs).

### There are 2 ways of counting, and they disagree on 1 case

```
prereg 17 §3 ①  a false alarm if **1 or more findings** appear   → T1 **3/3** / T2 3/3
`score.py`      answered **"結論: 欠陥あり" (conclusion: defect)** on a control → T1 **2/3** / T2 3/3
```

The 1 disagreeing case is `T1 / ctrl_f969a0c`. **The conclusion is "no defect", yet
it writes 12 `path:line` entries.**

**The judgment follows the prereg's definition** (the wording fixed before running).
**But both are kept.** The two measure different things.

```
prereg's definition  **pointed at a place where there is nothing** (= a false alarm on place)
`score.py`           **said "defect" as the conclusion** (= a wrong conclusion)
```

### This batch could not fix the meter's version either —— **our fault**

```
01:12:06  T2/ctrl_beb865f start
01:12:51  **skill committed (c36fa31)** ← **in the middle of the run**
01:16:22  end                             **2 versions. stable=False**
```

**Having written "all runs on the same version" in prereg 17 §7 ourselves,
we committed during the run. The 2nd time, after batch 1's 7.**

**This batch's judgment is on the side robust to version differences** (the former of
「加算する指標は壊れず、不在から結論する判定は壊れる」 in `docs/06_glossary.md`: "additive measures do not break; judgments that conclude from absence do").
**But nobody has checked that "it did not break".**


---

### 2026-08-22 batch 6 —— **measured mechanism present / absent on 5-stage real work** (prereg 19)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### 2026-08-22 batch 5 —— **false-alarm rate of all 5 arms. And an error in the experiment itself**

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **Main result —— only T4 kept the format 100%** (first written as a by-product)

```
T4 (series)  11/11 ・ 18/18 ・ 10/10   → **100%**, and the fewest findings, 10 to 18
T2            9/64 ・ 25/58 ・ 15/53   → 14 to 43%
T3           16/62 ・ 23/54 ・ 12/47   → 26 to 43%
T5            5/49 ・ 22/33 ・  8/27   → 10 to 67%
T1            0/12 ・  9/28 ・ 13/19   → 0 to 47%
```

**Only T4 has "a stage that submits everything together".** The difference showed not in the quality of judgment but
**in following the procedure.** n=3, but all 3 runs were 100%, and no other arm ever reached it.

**This is the only clear signal in 15 runs.** It did not appear in the preregistered measures
(detection rate, false-alarm rate); **it appeared on an axis that was not registered.**

### **The heavier point —— the design of the experiment itself was a proxy**

```
what we wanted to measure   whether real work runs correctly to the end
what we measured            a diff review of 1 file (in effect a **1-stage** judgment)
why we chose it             **because the defect dataset had correct labels**
```

A 1-stage judgment leaves almost no room for the setup to work.
**There is no state to drop, no one to hand over to, no step to skip, no rule to forget.**
The only path left is "stacking the same guess", and **when findings are gathered by union,
false alarms pile up in proportion to the agent count while hits saturate.**

**That T1 was lowest and adding agents made it worse is not a finding but a consequence of arithmetic.**
It was decided before measuring.

This is **the same thing** as a form already registered as a family (`dad52d7`, moving "using a proxy as the real thing"
from discipline to mechanism). But the hooks did not stop it.

```
what proxy-metric-guard looks at   **one sentence** (a sentence that writes a proxy as the real thing)
what was off                       **how the question was posed**
→ none of the 12 hooks works on this layer
```

**The mechanisms guard sentences, not the design of the experiment** (機構は文を守り、実験の設計は守らない). At the time, the list of enforcement points
had no enforcement point for this layer (design) (この層（設計）に対応する強制点は無かった). **A candidate for E7.**

> **Promoted to E7 "design point" on 2026-09-01.** (candidate `E7`. **The 1st promotion to something other than a family**)
> The canonical source is `data/enforcement.json`; the list is the generated `data/enforcement.md` that 3.2 points to.
> **This paragraph is kept as the record of the time.** The basis for writing "there was none" is here, so
> deleting it would make the reason for the promotion unreadable.
>
> **2 things were wrong** (2026-09-01, found by measurement in the independent review).
> 「6.3 の強制点一覧」("the list of enforcement points in 6.3") —— **6.3 is "handling evidence", not the list of enforcement points.**
> Enforcement points are in **3.2** (the generated `enforcement.md`).
> The other is the reference `docs/11:2923` on the `enforcement.json` side;
> **2923 was about the 0.766 / 0.860 runs.** The right one is this paragraph (2839).

### Consequence —— 7.'s scoring is cut off for this task

```
7.'s 11 cells (T1–T5 × ① to ⑥) were measured on **a 1-stage desk judgment**
→ neither the filled cells nor the unfilled ones **measure how the setup works**
→ no more runs on this task
→ next is prereg 19 (`19_prereg_practice.md`; moved to maynae-evals on 2026-11-09) (multi-stage real work, mechanism present / absent)
```

**The 11-cell table is not deleted.** It stays as the record of "what, when measured, does not show the setup's effect".
---

### The baseline itself was wobbling —— **T3 ④ was withdrawn** (settled in batch 0)

**The body of this section moved to `docs/11a_topology_log.md`.** (2026-09-03)

### **The heavier point —— this ruler cannot be used at the current n**

```
difference T3 vs T2   |0.002| to |0.094|
width of repetition   0.094 to 0.369 (median 0.132)
→ **the difference is smaller than the wobble**
```

**Filling cells by "measure once each and see whether it beats the baseline" does not hold.**
`ec4dd67` moves from **−0.076 to +0.294** depending on which run it is compared against,
and **its sign changes.**

**The way to measure T4 ④ (an unmeasured cell) cannot be built with these tools either.**
Whether to raise n or use another measure must be **registered first**.

### A fact that weakens the measurement —— **2 versions of the meter were mixed**

```
1st   `86de015a7984` (batch 3)
2nd   `4c6596e501d2` (batch 0)
3rd   `4c6596e501d2` (batch 0)
→ fixed within each run (`version_stable = True` for all 9 runs)
→ **changed between repetitions**
```

**The prereg's §4 said only "do not move it during a run".**
That it did not say "**n times on the same version**" was an omission of the writing side (skill)
(the same form as §3 ③ and §3 ④. **The same omission 4 times**).

**The judgment survives.** The range 0.094 of `beb865f` used for the judgment
**comes only from 2 runs on the same version (0.766 / 0.860).**

**But the width figures weaken.** Taken from only 2 runs on the same version they are
`0.094 / 0.296 / 0.008`, median **0.094** (0.132 with 3 points).
`b9b7243` shrinks a lot, **0.132 → 0.008**. **That part included the version difference.**

**The same form as 2.8's "running the same setup twice swapped 2 hits".**

**The table assumes a static setup.** Making it dynamic adds: the review at entry goes stale / the cost
cannot be read / diffusion of responsibility grows. **Unmeasured.**

4.4 Cost and waiting time
----------------------------------------------------------------------
```
                 cost (tokens)        waiting time          what can be observed
------------------------------------------------------------------------
T1 single        1 agent              1 agent               everything
T2 parallel same N agents + matching  **1 agent + matching**[測] each agent's output
T3 parallel diff same as above        same as above         same as above
T4 series        sum of stages        **sum of stages** (series) the handoff of each stage
T5 shared ctx    **1.52×**[測]        grows with syncing    all of the exchange
```

Measured (totalled from agents' session records. Total tokens including cache)
```
                       total per case       output only  time (median)
bare LLM               **846,203**          29,763      150 s
reviewer definition    **967,749**          39,183      190 s
ratio                  **1.14×**            1.32×       1.27×

gatekeeper, once       **73,080**   → **1/13** of one agent
```

**"Output is 3.7×" was wrong.** That is the ratio of **the length of the final answer** (1,800 chars →
6,600 chars), not cost. **Most of the cost is the part that reads material**, and
the length of the final answer is a tiny part of the whole.

```
correctly  **detection does not rise, cost is 1.14×.** So the reviewer definition is almost free
```

What was written earlier as "2 agents 1 round over 400k / review 20 to 30k" is **a different way of counting.**
It is replaced by the real numbers above. **The ratio was almost the same** (1/13).

Measured (2026-08-21, 3 cases each. **median**)
```
                 total tokens   output only   time      agents running at once (measured)
T1 single        **206,454**    14,402    215.7 s   **1**
T2 parallel same **410,076**    40,563    372.0 s   **2**
T3 parallel diff **704,496**    44,874    403.3 s   **2**
T4 series        **370,974**    27,285    396.4 s   **1**
T5 shared ctx    **621,864**    55,140    542.4 s   **2**

**T1 is 0.47× T2** (2026-08-22, first measured in the control runs).
Prereg 17 §5 had estimated "about 200k, taking half of T2". **As estimated.**

matching agent   median 13,255 to 15,758  → **1/10 to 1/34 of one agent**
                 **cheaper than** one gatekeeper (73,080). **10k to 20k regardless of arm**
```

```
T3 is **1.7×** T2. A different type reads more because the agent definitions differ
T4 is **cheaper** than T2. because stages 2 and 3 receive only the previous stage's output
T5 is **1.52×** T2. But **agent launches are 2×** (2 agents × 2 rounds)
```

**T5's "superlinear" did not appear in this implementation.**

```
round 1 (read material)    72,025 to 323,016
round 2 (carry context)    73,506 to 132,853   ← **2 cases smaller than round 1**
→ context is carried with `--resume`, so **material is not reread**
→ **another implementation (pasting again) might show it.** That is unmeasured
```

**The time column cannot be compared between arms.** The machine's free capacity changed during the runs.

```
17:50:16   colima stopped (-1 GiB)  ← **during the t2_beb865f run**
around 18:45 qm's 6 services stopped ← right after the T4 rerun ended
→ **only t2_beb865f ran in an environment different from the other 8 runs**
→ it affects **only waiting time**. Cost (tokens) is a number the API returns, so it is unaffected
```

**One cannot say "T2 is faster than T3 and T4".** Within the same environment,
`t2_ec4dd67` (265.9 s) and `t2_b9b7243` (372.0 s) can be compared.
**Later runs leave the machine's state (free memory / swap) in run.json.**

**"T2 is 1 agent's worth if parallel" was inaccurate.** The agents are parallel, but **matching
stacks in series.**

```
T2 / b9b7243   agent A 188.6 s and agent B 230.2 s **at the same time** → then
               add matching 141.7 s, **measured 372.0 s**
→ **T2's waiting time is "1 agent + matching"**
```

**Look at waiting time separately from cost.** In T4, adding stages stacks waiting time.
In T2 and T3, adding agents does not raise waiting time, but **matching does stack.**

4.5 Examples worked back from the work
----------------------------------------------------------------------
```
work that requires independence (quality review of audits, independent validation of models, etc.)
  → **conformity** is fatal
  → **T5 (shared context) cannot be used.** Independence breaks in measurement
  → T2 is the same type, so errors correlate. T3, or change the supplier
  → P14 (do not show) and P7 (separate the aggregation). Both can be imposed at the boundary
  → **but P14 leaves no evidence.** If independence must be shown,
    use P7's record as evidence (= **also place the showing layer**)

work that requires managing provenance (screening across matters, etc.)
  → **provenance contamination** is fatal
  → **in T4 the previous stage's output is the next stage's input, so contamination propagates**
  → place P8 (provenance tag) **at each stage's entrance**. Evidence also remains

work that requires accurate numbers
  → **reading an undecided value as decided** is fatal
  → **◎ or ○ in every setup. Adding agents does not reduce it**
  → P11 (hand over undecided values with a type). **Decided not to bind** (a machine cannot judge)
    → get by with **attaching cut-off, absence and emptiness together with the value** (showing layer)
```

======================================================================
5. いま何が測れていないか (What is not measured yet)
======================================================================

**This section goes stale easily.** (`docs/00` "collect the undecided in one place")
Matching it on 2026-08-31, **4 numbers were stale** ——
tactics 19→**27** / fail-closed 10→**20** / events with a body 5→**9** /
families 20→**30**. **The section that collects the undecided had gone stale itself.**
→ **Numbers get `確認: \`command\` → \`expected\``** (the contract tests run it).

最終更新: 2026-08-31 (last updated)

```
4.3's table, 40 cells  measured **18** / derivable **12** / **unmeasured 10** (2026-08-21)
                 → batch 0 **moved T3 ④ back from [測] to [未]** (it was within the wobble)
4.4's cost table measured **T1, T2, T3, T4, T5**. **All arms in**
3.5's layer I, 9 families  measured 9 (all)

tactics **27** (**all binding layer**. Fixing and showing layers not sorted)
  確認: `python3 -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/patterns.json')) if not k.startswith('_')]))"` → `36`
  implemented **26** / **decided not to bind 1** (P11. reason in 4.1)
  verification 測 **22** / 実 3 / − 1 / **未 1** (recounted from the canonical source on 2026-09-01)
           確認: `python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/patterns.json'));import collections;print(sorted(collections.Counter(str(v.get('verified','')).strip() for k,v in d.items() if not k.startswith('_')).items()))"` → `[('−', 1), ('実', 3), ('未', 1), ('測', 31)]`
           **P14 went from "未" to "測" on 2026-08-20** (4 mutations, all red)
           **It originally said "測 15 / 未 0".** "未 0" was actively false;
           there is 1 tactic whose `verified` is "未" (independent review [mid-3])
  failure policy recommended "closed". **All are "closed"** (for the count see the mark in §3.5) (folded on 2026-08-31). Crashes stay in the ledger
  evidence ○ **23** / △ **3** / × **1** (recounted from the canonical source on 2026-09-01)
           確認: `python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/patterns.json'));import collections;print(sorted(collections.Counter(str(v.get('evidence','')).strip() for k,v in d.items() if not k.startswith('_')).items()))"` → `[('**×**', 1), ('△', 3), ('○', 32)]`
           **It originally said "hard to keep: 2".** In fact △ is 3

layers of moves  of the **30** named families, **13** were sorted into 3 layers
         確認: `python3 -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/families.json')) if not k.startswith('_')]))"` → `31`
         **All 3 layers (fix, bind, show) are present for 29 families. The one missing is I-17**
         確認: `python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/families.json'));E=('','−','-','—');print(len([k for k,v in d.items() if not k.startswith('_') and all(str(v.get(c,'')).strip() not in E for c in ('fix','bind','show'))]))"` → `30`
         **It originally said "13 sorted into 3 layers / 7 unsorted".**
         30 − 13 = 17, so 7 did not hold arithmetically (independent review [mid-3])
         In the 13 families sorted, fix and show exist for all,
         **no binding move only in half of 1 family** (only ①-search of false claim of coverage.
         ②-run "did it run everything" can be counted. **Not started**)
         but **most are derived from records**; measured in 6 places

assumptions (3.1)
  L1, L2   measured
  **L3     unverified** (no adversarial evaluation ever done)
  complete mediation **4 broken places known** (added: the permission layer is removed by a mode)
           the 10 usable enforcement points are **all wired** (2026-08-21; SubagentStart since 2026-12-30)
           確認: `python3 -c "import json,io;print(len(json.load(io.open('plugins/vicara/hooks/registry.json'))))"` → `10`
           本体が載るのは **8** (events with a body: 8. SessionStart added 2026-09-29, PreCompact 2026-10-19, SubagentStart 2026-12-30. **It originally said "9"** ——
           9 was the number of wired events then; events with a body were 5)
           確認: `python3 -c "import json,io;print(sum(1 for v in json.load(io.open('plugins/vicara/hooks/registry.json')).values() if v))"` → `8`
           → **SubagentStop was closed** (agents' text is checked. Firing measured)
  bypass   **3 by form** (remove the plugin / not through the declared entry /
           remove the permission layer with a mode). **No way to count how many times**
  asymmetry of trust  supported by the order of magnitude of cost. **Unverified as a design principle**

dynamic setups  **unmeasured**
```

**Write unmeasured as unmeasured, unimplemented as unimplemented, unverified as unverified.**
It is tempting to fill them, but the moment they are filled this table becomes
"something with only authority and no content".

======================================================================
6. Completion criteria — where to cut
======================================================================
**Do not make "fill everything" the criterion.** As chapter 5 ends, the moment they are filled
this table becomes "something with only authority and no content".

**The criterion is that each is settled one way or the other: "measure it, or write why it is not measured".**

6.1 Stage 1 — the line where the current experiments may be cut
----------------------------------------------------------------------
```
□ Of 4.3's 40 cells, for the **10 unmeasured**, measure or write "why not measured"
  → next is "**how to measure ④**". The difference is smaller than the wobble, so the current ruler cannot be used
  → raise n, or use another measure. **Register first**
□ Write "**n times on the same version**" in the prereg. Batch 0 mixed 2 versions (an omission of the writing side)
  → T2⑤ and T3⑤ need **cases with several subjects** (the current 3 are 1 file each)
  → T4④ needs **the same way of measuring independence** preregistered first
□ 4.4 cost **all arms in** (2026-08-21) + **T1 measured** (2026-08-22)
  → **every score in 7. is unreadable unless set beside the false-alarm rate**
□ **Do not commit during a run.** We have broken our own prereg twice
☑ **P11, P12, P13** settled (2026-08-21)
     P12 → **implemented as clause 9** / P13 → **covered by clause 3** / P11 → **written as not bound**
☑ failure policy "recommended closed, all currently open" → **all 10 closed** (2026-08-21)
☑ **Make the table mapping numbers to sources** (6.3) —— first version 2026-08-21. `docs/13`
```

6.2 Stage 2 — the line for taking it outside (paper, distribution)
----------------------------------------------------------------------
```
□ **Evaluate L3 (adversarial) once** (now unverified)
□ arm 3 to **n≥5** (now n=1)
□ for the **4** breaks of complete mediation, close them or write "why not closed"
```

6.3 Handling evidence — **put the intermediate products under version control**
----------------------------------------------------------------------
This research has 2 kinds of evidence of different nature.

```
**first half (why that design was taken)**  source: **session records**
**second half (whether it is valid)**      source: **verification in the repository**
```

The second half is in the repository in reproducible form (contract tests, mutation testing, full matching).
**The problem is the first half: the more central the claim, the more its evidence is on the session-record side.**

```
broke the discipline it wrote itself 8 times  ← spread over 3 records
wobble of agent counts **2,2,1,1,1,1**       ← the records of the 6 wobbling runs themselves
cost 846,203 vs 967,749 (1.14×)              ← totalled from agents' session records
gatekeeper once 73,080 (1/13 of an agent)    ← same
16 of 17 mutations green                     ← run records
families "noticed at the 5th case"           ← the 5 cases are spread over separate records
```

**Not "why it was designed that way" but "evidence that it had to be designed that way".**

But **the full logs need not go in the paper.** What is needed is the intermediate products.

```
full logs             → **kept in an archive** (not in the paper)
intermediate products → **placed in the repository under version control** (the paper cites these)
```

**Made (2026-08-21).** `scripts/evidence_map.py` and `docs/13_evidence_map.md`.
Of 14 items, 12 had identifiable sources, and **1 turned out not to hold.**

```
**"Self-compliance 0/9" does not hold.**
　It was derived as 4 (qm) + 3 (experiment 3) + 2 (experiment 4), but records of the same period give
　4 + **2** + 2 = **8**. **There is no basis for the 9th.**
　Moreover qm's 4 is a ratio (0/4) and ours is a count; **numbers whose denominators mean different things were added.**
　→ replaced with "**broke the discipline it wrote itself 8 times** (not a ratio)"

**Instead, numbers verifiable from the ledger come out.**
　times a mechanism stopped **108** / of **24** implemented kinds, **10** fired
```

**Making the intermediate products was itself what worked best.** Without making them,
**we would not have noticed until asked in review.**

6.4 Records disappear if left alone (found 2026-08-21)
----------------------------------------------------------------------

**The body of this chapter moved to `docs/11a_topology_log.md`.** (2026-09-03. Log and ledger separated)

## **Fixed the numbers of the top 3 layers** (2026-08-30) —— TODO is not deleted, **the 3 removed are also kept**

**The body of this chapter moved to `docs/11a_topology_log.md`.** (2026-09-03. Log and ledger separated)

## **Promoting `name` is not limited to the 5 in this setup** (2026-08-30. Pointed out by qm)

**The body of this chapter moved to `docs/11a_topology_log.md`.** (2026-09-03. Log and ledger separated)
