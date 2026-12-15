# 10: Families that cross domains — **the same way of acting showed up in 2 unrelated domains**

**Like `docs/09`, this chapter is a memo. It is not a rule.**

There is one reason to write it down: **if this is not chance, it becomes
grounds for the very way of grouping into families.**

---

## 0. Scope (適用範囲) — **not a classification that works on any defect** (settled on 2026-08-20)

```
What this list fits is defects that come up in **work that measures, records and judges**
　　e.g. collectors / checkers / harness mechanisms / evaluation yardsticks

What it does not fit (measured)
　　performance improvements / screen rendering / missed permission grants / mixed-up settings
```

**The grounds are the measurement in §14.**

```
8 cases **chosen** because they looked family-shaped   → a family was attached to **6/8**
8 cases taken **mechanically** in list order          → a family was attached to **2 to 3/8**
　→ the coverage **drops from 6/8 to 2 to 3/8 depending on how cases are chosen**
```

And the 3 domains that were crossed (collection / harness / skill-ops) were **all
work that "measures, records and judges"**. It is reasonable to read it as: **because the work is of the same kind,
the same way of acting showed up.**

**We do not write "a classification that works on any defect".** §15 holds
the numbers read again within this scope.

---

**This chapter is ledger (この章は台帳である).** (2026-09-03) The dates are "**the day it was decided**", not reports of a measurement.
It was once moved to `10a`, then moved back. **A date is only a proxy for "whether it is journal"** ——
`§2.5「…（2026-08-27 に足した）」` ("… (added on 2026-08-27)") was a 400-line measurement record, and could not be told apart by how its sentences end.
**Definitions, scope and rules are ledger. Reports of measurements are journal.** The only way is to read and decide.

## 1. What was compared

```
Domain A  collecting reputation from public reviews
          `COLLECTION_FINDINGS.md` in the review-collection workspace (2026-08-16)
          browser automation in Node.js. 5,760 shops, 1.48 million items

Domain B  the mechanisms of an agent harness
          `plugins/vicara/` (2026-08-17 to 19)
          hooks and contract tests in Python
```

**Not a single line of code is shared.** The language, the subject and the time of writing all differ.
What they share is **only the writer** (that has to be discounted when reading).

---

## 2. The families that matched — 3

### Family 1 — Self-sealing. **The error preserves itself**

```
Domain A (collection)  "a judgment fixes itself and stops the revisit" **5 cases. All the same family**
  writing back        records what could not be measured as 0   → skipped, self-sealed
  false success       ✓ done while the panel is dead            → not revisited (2 shops)
  wrong denominator   manufactures attainment                   → left out of re-collection (514 shops)
  ignoring stall      OK although it dried up at 64%            → left out of re-collection
  skipping inclusion  identity=ok for a home centre             → enters as "matched" (1,560 items)

Domain B (harness)
  a hook crashes → it allows                                    → the crash leaves no trace
  the scorer drifts in the lenient direction                    → it said 3/4, it was really 1/4
  the subject file is missing → read as "no defect"             → absence is sealed in as normal
```

**The way of acting is the same.** When a judgment falls in the lenient direction, **that judgment itself stops re-measurement.**

### Family 2 — Gap between declaration and implementation. **Written, but never once run through**

```
Domain A  the C2/C3 checks had **never once run** in this case
          `collector.json` was missing, so `BRAND=None`. Running it would raise AttributeError
          → "a check that was written but never run"

Domain B  the contract tests had never once gone through the launch method `hooks.json` declared
          (the same report came from the other side: they had been fixing a function with no real caller)
```

**The way of acting is the same.** It exists but is never reached. **Existing and working are separate.**

### Family 3 — Treating the searched range as the whole

```
Domain A  range searched   the generation for that subject inside reviews_out
          actual place     the master CSV (the extract outlived the original)
          → **narrowed the search range on its own, and wrote the narrowing as the conclusion**
          → "only 2 can be filled in" among the subjects to collect reputation for → **there were really 353, in another CSV**

Domain B  looked at only 1 session record and said "there is no measurement" → it was in another session
          → form 3 of hearsay-guard was made from this accident
```

**The way of acting is the same.** The fact that the range was cut is not itself written in the report.

---

## 3. There is causation between families

Found while lining up the matches: **families are not independent.**

```
record the undetermined as determined (write "could not be measured" as 0)
　↓
the value is read as "done"
　↓
**self-sealing** (it drops out of the things to re-measure)
```

So the reason "experience = accumulation of facts" in `docs/09` breaks is that
**the accumulated facts themselves are wrongly determined values.**

**The list of families is not a set of flat boxes but a chain.** This part is not yet sorted out.

---

## 4. What this means

If families had been **grouped by cause, this match would not appear.**

```
group by cause          a browser scroll stall and a Python exception are different things
group by how it acts    **both "fall in the lenient direction and fix themselves"**
```

This is **after-the-fact evidence that the very choice of grouping by how it acts was right.**

And the "list of families" may be not just a memo for this case,
but **something that can be carried out to other domains.**

---

## 5. Points to discount

```
① the same writer
   the habit of one person (one agent) may simply have shown up in both
   → **whether the same families appear in third-party code is unverified**

② grouped after the fact
   we went looking for matches and found them. **We did not predict them in advance and hit**
   → we need to pre-register and aim at the next domain

③ small numbers
   3 families matched. **We have not counted how many do not match**
   → we need a list of families found only in domain A and only in domain B
```

**② is the heaviest.** Unless, in the next domain (for example another implementation or someone else's repository),
we **declare the families first and then search**, this is hindsight.

---

## 6. We took the denominator — **the list of families covers only half**

The 3 matches in §2 had no denominator. "3 out of 30 families" would be chance. So
we aimed at it with **a third sample**.

### How the sample was chosen — labels attached before the hypothesis

The 10 cases in the evaluation set (`plugins/vicara/evals/cases.json`) each carry a
family name called `kind`. **It was assigned before this talk of crossing domains came up.**

```
the hypothesis came up   2026-08-19
kind was attached        the same day but **before that**. While building the evaluation set,
                         we just wrote "what defect is this" for each case
→ **it was not attached to fit the list of families.** It is not full pre-registration, but
　 at least it was attached **independently of the hypothesis**
```

The breakdown is 9 from skill-ops and 1 from collection. **A sample separate from domain B.**

### Result — only 5 of 10 hit

```
hit an existing family (5)
  fail_open              → allows even when it crashes (layer I) / self-sealing
  truncated_as_exact     → ③ reading an undetermined value as determined
  absent_as_zero         → ③ (**identical** to "record what could not be measured as 0" on the collection side)
  absent_as_used         → ③
  silent_drop            → ③ (the side where absence cannot be observed)

did not hit (5)
  own_rule_broken_below     its own rule is **broken one level below**
  raw_identifier_written    what must not come out **comes out** in the record
  no_circuit_breaker        it **does not stop** even as failures pile up
  inference_from_wrong_basis judged completeness **from line counts**
  wrong_attribution         **pretends to be able to** at a granularity it cannot observe
```

**Only half hit.** "3 families crossed domains" in §2
**gives a different impression once the denominator is taken.**

### 4 candidates come out of the 5 that did not hit

```
N1 using a proxy as the real thing
   inference_from_wrong_basis (completeness by line count) / wrong_attribution (false granularity)
   "the inclusion score crushes the name mismatch" on the collection side is **here** too
   → **3 cases. It crosses domains.** It may be promoted to a family

N2 what must not come out comes out (leakage)
   raw_identifier_written
   → 1 case. **The flip side of getting mixed into the input (⑧, mixing via origin)**, but in the opposite direction

N3 the discipline does not reach below itself
   own_rule_broken_below
   → 1 case. Its own rule "tell omission from absence" was broken one level below

N4 not watching the accumulation (does not stop)
   no_circuit_breaker
   → 1 case. A relative of **loops and runaways**, but it does not stop on its own, not through mutual calls
```

**N1 has 3 cases and spans 2 domains.** It seems it should be added to the existing families.
N2 to N4 have 1 case each, **not yet enough to be called families.**

## 7. Different mechanisms hit the same family in each domain

For the 3 matched families, we lined up what each domain put in place.

```
Family 1 self-sealing
  collection  changed the judgment's denominator from the DB to meta.json / no OK on stall /
              detect skipped inclusion
  harness     put the existence of the subject into the contract tests / narrowed the scoring window /
              (**fail-closed is done.** 2026-08-31. The same day, **all 20** were
                folded into the single call `_base.close()` (the base `_base.py` is not counted)
            確認: `grep -l 'sys.excepthook' plugins/vicara/hooks/*.py | grep -v _base | wc -l | tr -d ' '` → `0`）
  common form **hold "cannot judge" as a third value** (neither 0 nor success)

Family 2 gap between declaration and implementation
  collection  placed `collector.json` and made `BRAND` exist
  harness     added a contract test that goes through the declared entry
  common form **a test that actually goes through the declared path once**

Family 3 treating the searched range as the whole
  collection  **widened the search range** (also look at the master CSV; added recovery)
  harness     **made it write the range** (form 3 of hearsay)
  common form **none**
```

**Only family 3 had no common form.** Collection **widened the range**, the harness
**made the range be declared**. The directions differ.

```
widening            right on the spot, but **you cannot tell where it will miss next**
making it declare   misses do not go down, but **the reader can notice**
```

**Mechanisms of different natures can hit the same family.** It follows that the family does not
uniquely decide the mechanism.

## 8. What to do next

```
1  promote N1 (using a proxy as the real thing) to a family, and recount the cases in both domains
2  **declare the list of families first**, then aim at a fourth domain
   (this time we only got as far as "independent of the hypothesis"; **it is not pre-registration**)
3  look for more cases like family 3, where no common form comes out
   **if family → mechanism is not one-to-one**, we can write where the room for choice lies
```

**3 seems the most interesting.** The table of composition × family × cost (outside the repository)
writes "the mechanism that removes each family" one-to-one, but **family 3 does not fit that.**

---

## 9. Took the 3 items of §8 forward (2026-08-19)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 10. What to do next (updated)

```
1  aim with **a source that has not seen our vocabulary**
   collect defects from fix commits in other people's repositories without attaching families,
   and fit them to the list of families **afterwards**. The way `evals/build_cases.py` was built can be used
2  for families with no common form, write **the trade between cost and certainty**
   (add / try / count all work on the same family, but the price differs)
3  see whether N5 (inheriting the defects of a borrowed implementation) shows up a second time
```

---

## 11. A fourth domain — **tried on another organization's code** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 12. Measured agreement between raters — **38%. And I was the outlier** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 13. Rewrote the definitions as judging conditions, and agreement went from 62% → 100% (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 14. Measured again with 8 new cases — **the procedure did not hold. And the coverage collapsed** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 15. Limited the scope and read §14 again — **coverage comes back. Agreement does not** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 16. Added 2 distinctions — **they held on new cases too** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 17. Measured again without cutting — **did not reach the line. And the measuring tool was broken** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 18. Doubted the premise — **agreement of name tags was not the quantity we wanted to measure** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 19. Tried to stack the split pairs and could not — **and a missing entry to step 0 was found** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 20. Measured with an established defect dataset — **the main metric held, and the premise's error was confirmed** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 21. Brought the list of families down to a scaffold — **agreement on enforcement points reached 94%** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 22. 94% in Python too. And step 0 **was working on an axis other than the one expected** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 23. The hypothesis of step 0 **could not be tested** — no ground truth could be made (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 24. Measured again with the "addition only" defects we had dropped — **more than half cannot be pointed to** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 25. Widening the window made them pointable — **it was not the nature of the defects but how the material was made** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 26. Filled in the rest too — **pointed to 8/8** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 27. Separated window width from amount of information — **what worked was only "a place that can be named"** (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 28. **Putting the hypothesis of step 0 on hold** — both times it stopped on the material side (2026-08-20)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 29. Confirmed that SubagentStop fires — **the subagent stops, the parent does not** (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 30. When stage 4 started, the gatekeeper pointed out **a defect in the measurement itself** (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 31. When we tried to measure stage 4, **the plugin itself refused the measurement** (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 32. Finish the wiring in one go — **took "a restart is needed" out of the mechanism** (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 33. Renamed it after the "transformation" rather than the "goal" —— peer-review → ratchet (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 34. Drop gaps between documents and implementation before distributing (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 35. Failure policy from "open" to "closed" —— all 10 (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 36. The name "tactic", and the settlement of P11 to P13 (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 37. Keep the denominator —— following one day of measurement from qm (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 38. "The tests pass" and "the hook works" were different things (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 39. "The check asserts nothing": from discipline to mechanism (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 40. "Using a proxy as the real thing": from discipline to mechanism (2026-08-21)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## Why we stopped showing family symbols

```
What was measured (§18, §20; the judge answered "different" on swaps 9/9)
　pairs whose name tags split, same mechanism      **4/6 = 67%**
　pairs whose name tags matched, same mechanism    **14/18 = 78%**
　→ **a gap of 11 points. Name tags hardly predict the mechanism**

a mechanism comes out even with no name tag     eabe3d7 (no family fits, enforcement point visibleFor)
no mechanism comes out even with a name tag     6827a68 (family D4, enforcement point outside the material)
　→ **name tags and mechanisms drift independently, in both directions**

the route of adding distinctions did not converge
　A2/A3 → D1/D2 → A3/D1 and C1/D10: each addition brought out the next gap
　"asking about the mechanism raises agreement" was also **refuted at −3 points**
```

**Completing the list of families was not the goal.**

## What became of the distinctions (A2/A3, D1/D2)

**They are kept, but the occasions to use them narrowed.**
Since there is no longer a need to settle on one name tag, **it is fine to move on while still unsure.**
If an invariant can be written, it does not matter which family it looks like.

```
old step 3-a  distinguishing A2 from A3 —— is it a claim about a set, or about an individual value
old step 3-b  distinguishing D1 from D2 —— was the mechanism called
　→ **both are kept as a guide to "which description to borrow as a scaffold"**
```

## Why keep it in one place

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## Where it was tried

```
Domain A   collecting reputation from public reviews
           `COLLECTION_FINDINGS.md` in the review-collection workspace (**685 lines**. Read only)
why it was chosen
  ・**it is not where the families came from** (domain B, the harness, is the source. Trying there would be circular)
  ・**it does not overlap the material of registration 22** (22 uses qm's transcripts. Do not contaminate the held-out set)
```

**The procedure is the same as §11.** Take the cases first, **fit them to families afterwards.**

```
cases (headings with `【】`)  **5** (all of them; none were cut)
```

## Result —— **all 5 fell into known families. 0 for N-31 to N-35**

```
1  denominator from the DB to meta.json    **I-20 self-sealing** (the text says "3rd example" explicitly)
2  OK even when stopped by stall           **I-20** ("4th case", stated explicitly)
                                           + **I-12 gap between declaration and implementation** (`docs/13` and the measurement differ)
3  re-measuring data quality               **T-4 undetermined value** (`identity=None` made "cannot judge")
                                           + **I-19 proxy** (`best` cannot be used for analysis)
4  the axis of selection                   **I-20** ("5th case". Inclusion overwrites the score)
                                           + **I-13 the check asserts nothing**
                                              (C2/C3 were "checks that were written but never once run")
5  the name was left in another place      **T-2 false claim of completeness ①-search**
                                           + **T-10 mixing via origin** ("the 5th time of the same type", stated explicitly)

known **5/5** / new **0/5**
```

## **N-31 to N-35 are not promoted.** But that is not "they are not families"

```
N-31 putting it where it does not last          letters, messages
N-32 fixing it on the spot and stopping there   getting by without touching the mechanism
N-33 keeping on throwing at a closed path       pushing to a merged branch
N-34 remembered or reconstructed                affirming a past agreement
N-35 going outside the declared range           declaration and scope of work
```

**All 5 belong to "operating multiple sessions and repositories".**
Domain A is **data collection in a single session**, with no letters, merges or branches.
**They did not hit because that mechanism does not exist in the domain.**

→ **We tested "does it hit in another domain" in a domain with no room to hit.** The domain was chosen wrongly.
→ Promotion needs **another multi-session operation**. **We have only 1 at hand.**

## The near miss (1)

```
Case 4 "**the ruling reached only the master**"
  in chain A's top-up record, 009315 was ruled "not listed" (the names of the values are on the review-collection workspace's side)
  yet the 1,560 items already collected remain as they are
→ **where it was recorded was not where it is read**
→ the **flip side** of N-31 (putting it where it does not last): "it lasts, but does not reach"
→ **whether it is the same family is not decided**
```

## One more saturation point (to H of registration 22)

```
matching domains A and B      **3 families** matched
third sample (10 cases)       known 5 / **new 5**
fourth domain (8 cases)       known 6 / **new 2**
**domain A revisited (5)**    known **5** / **new 0**   ← this section
```

**Rereading the same domain brings no new ones.** New ones **appear when the domain changes.**
If it is used for species-richness estimation, **the unit should be "number of domains", not "number of cases".**

## 41. Two cases from qm —— **a fifth domain (qm's own code)** (2026-08-23)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-03; the body moved to the journal when the journal and the ledger were split)

## 42. `I-23` showed up outside qm's gatekeeper —— **a sixth domain (the gates of qm's layers)** (2026-09-14)

**この章の本文は `docs/10a_families_log.md` に移した。** (2026-09-14; the body moved to the journal by the rule that splits the journal from the ledger)
