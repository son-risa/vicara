# 09: Types of skill and coverage — **unsettled; a memo**

**This chapter differs in character from the other docs.** It is not a convention. It is a sketch map of
what is supported now and what is blank. Do not read it mixed with the settled conventions.

There is 1 reason to write it down: **this organization existed only in spoken exchanges.**
As far as `grep` showed, "affordance" (アフォーダンス) and "fluency" (流暢) were not written
anywhere in `private-skills` (2026-08-16). If it is lost, we will have the same discussion again.

---

## 1. The 5 types

```
Experience   what was learned by actually doing it. **Obtained by measurement**
Norm         what the team decided. **Measurement does not yield it. It can only be decided**
Rule         what an outside authority set. **Whether it is kept can be checked**
Choice       which skill to use for a situation
Example      samples of good and bad. **Hands over, by example, what cannot be fully put into words**
```

### Sharpening the definitions (2026-08-20)

Operating with the 5 distinctions, the borders wobbled in 3 places. **Cut them again along the axis
(who can change it).**

#### The border between rule and example is "**can you deviate from it**"

```
Cannot deviate  → **rule** (imposed from outside. Nothing to do but keep it)
May deviate     → **example** (a good sample. Material for judgment)
```

The same deliverable changes type with the standpoint.

```
The giving side      an **experience skill** gained in practice
The receiving side   an **example skill** given from above
　(Best-practice skills that a runtime bundles are this, seen from
　 the receiving side. A rule if there is a duty to keep it, an example if it is only for reference)
```

#### A norm does not ask about "breadth"

```
Wrong   norm = an accumulation of **points in a process that only a person can decide**
　　　  → reads as if only **narrow decisions** like "the number of bodies is 2" go in

Right   norm = what is not decided from outside and **only the organization can decide**
　　　  from narrow agreements to broad policies like "put the customer first", **breadth does not matter**
```

#### The **content** of a rule lies outside, but **which ones to adopt** is a norm

```
Content   religious and cultural rules, customs and practices   → **rule** (cannot be remade)
Choice    which of them to adopt, and how far                    → **norm** (the organization decides)
```

**The same word appearing in both is not a contradiction. The layers differ.**

#### Widen the definition of choice

```
Before   which skill to use for a situation
After    the ability to choose a **configuration** that works effectively for a given purpose,
　　　   and to choose the right **norms, rules and examples** within each process
```

The choice of configuration (how many bodies, and how to arrange them) also goes here.
But **"investigating which configuration is good" is not a choice skill; it is
the job of the side that makes skills.**

### The names have wobbled. Fix them here

```
2026-08-14   experience / norm / rule                  as 3 types in docs/08
2026-08-15   experience / convention / rule / choice   a 4th was added (docs/07 §D2n)
2026-08-15   a 5th, missing, was discovered (see below)
2026-08-16   experience / norm / rule / choice / example   ← **take this as correct**
```

**"Norm", not "convention".** A convention refers to the form of a document, but what we want to distinguish here is
"who can change it", so norm fits the axis better (`docs/08` §1).

**"Choice", not "classification".** Classification is about how to build shelves; what matters is
**being able to choose the skill you need**. The other 4 are all names of "what is achieved",
so the list lines up too. `docs/07 §D2n` already says "correctness of selection" (選択の正しさ: the same word 選択 as this Choice).

### The axis of distinction is "what would you do to change it now"

As in `docs/08` §1, **not the origin.**

```
Experience   measure again
Norm         decide again as a team
Rule         ask the outside (cannot change it on your own)
Choice       measure again the basis for how you choose
Example      replace with a good example
```

### The 5th, missing, was found by us ourselves

```
2026-08-15, the user's utterance
  "We sorted skills into experience, norm, convention and choice, but
   skills like **making easy-to-understand presentation materials with design and illustrations**
   or **making products with attractive design and cute items**
   do not fit any of them, I think. What do you say?"
```

They do not fit. These are the kind where **the standard of good and bad cannot be fully put into words and can only be handed over by example**,
and we named it `例示` (example).

```
Difference from a model    a model is "there is a correct sample, and you follow it" → imitation
                           an example is "good examples and bad examples, and why" → material for judgment
Difference from branding
                           branding is a **use**, not a type.
                           "write in my style" and "make an easy-to-understand diagram" are not branding
```

---

## 2. The priority of values is not a layer above the types but a measuring stick

```
2026-08-15, the user's utterance
  "Corporate strategy and culture, **one level further above** the 3 elements of skills.
   Major material for judging business purpose, such as customer-first, profit-first or employee-first"
```

The user's "further above" referred **not to a position but to weight** (the wording of 2026-09-04:
"a value is a measuring stick; it gives weight to judgments").
At first this was written as "there is 1 more layer above the 5 types". **That invites misreading** (2026-09-04,
it actually happened in organizing "the two axes of skills": it was treated as a coordinate of the same kind as the types).
Type, scale and stage are **axes that add cells**, and every cell needs the same procedure. The priority of values does not add
cells. **It is a measuring stick that gives weight to the same question in every cell: "which harm do we weigh more heavily"**
(the user's wording, 2026-09-04).

Where it is at work, there are 3 places in the current ledgers. But only 1 has a scale.

```
Tactic's failure policy (closed / open)    When it fails, lean to the stopping side or the passing side.
                                           Now, of 36: closed 31, blank 5, **open 0** —— the scale is fixed at "closed", and there is no real example of open
Order of harm (plan A)                     Which to block first, first-order or n-th order. The family field has the real thing (families.json)
Multiple harms in the same family          pr-guard's clause names only 1 reason to stop: "the cost of redoing".
                                           "A hole that rides onto the main line" (the security of qm's credential broker. Not in this tree) exists only in this document.
                                           **An example where weight is needed but there is no scale yet**
```

When multiple types compete in the same situation, deciding which to take is also this weight, but
that is **the objective function of choice**, not a coordinate placed next to the types.
**Nothing is implemented now.** If the weight is kept as a field, it goes next to `on_fail` of the family or the tactic.

---

## 3. Mechanisms — why each type works

**This explains "the upper limit of what can be made with rules".** There are 3 separate mechanisms, and
mixing them leads to wrong design.

> Source: a survey of 2026-08-15. **It includes things not checked down to the original text.**
> The academic terms are signposts; if you use them as a basis, go to the original sources.

### 3-1. Processing fluency — the **level** of cost

```
Make continuity and uniformity with rules and norms
  → it becomes familiar → processing gets easy → **that ease is mistaken for "liking"**
```

The mere-exposure effect is one kind of this. **A sense of security is not an aesthetic judgment but a phenomenon in which
a low cognitive cost is misattributed as pleasure.**

**This is as far as rules can make.** Continuity and uniformity can be declared, so they can be checked by machine.

### 3-2. Abduction — the **derivative** of cost

```
Processing fluency   the **level** of cost is low      → the familiar feels comfortable
Abduction            the cost **drops suddenly**       → the pleasure of the moment it clicks
```

Abduction **starts from a high cost.** You meet a fact you cannot explain, and it sits badly.
Pleasure comes at the moment that inconsistency is resolved at once by a hypothesis.

**Pleasure corresponds not to the level but to the derivative.**

```
Consequence   Piling up security does not lead to "addiction".
              Prediction error goes down, so the response actually goes down
```

This matters in practice. **"Tidy up the conventions and attachment will grow" does not hold.**

### 3-3. Affordance — **bypassing** inference

```
Fluency      gets cheaper with repetition    → **needs experience**
Affordance   not needed from the start       → **needs no experience**
```

A good affordance does not lower the cost of inference; it **bypasses inference itself.**
You do not see a handle, think "a handle, something to pull", and then pull; **you are already pulling.**
Its mark is that it works the first time.

And **it produces no pleasure.**

```
Bad affordance    you pull a door you should push, and stumble    → **displeasure arises**
Good affordance   nothing happens
```

**What "makes nothing happen when improved" is hard to measure as a result.**
An instrument that measures the absence of displeasure is needed; that homework lies here.

### 3-4. Matching types and mechanisms

```
Type         Mechanism that mainly works
Experience   **conversion** (not accumulation. → 3-5)
Norm         processing fluency (uniformity)
Rule         processing fluency (continuity)
Choice       affordance (**when the right skill is chosen, nothing happens**)
Example      abduction (makes **a drop**. Rules cannot make it)
```

**Only example cannot be replaced by rules.** As in 3-2, pleasure corresponds to the derivative,
and what rules can make is the level.

### 3-5. The mechanism of experience is "conversion" (added 2026-08-19)

**Originally this said "— (not a matter of mechanism. Accumulation of facts)".**
Only the very type we are betting on was blank, so fill it in.

#### With accumulation, it degrades

```
The discipline we wrote ourselves   **broken 8 times** (as of 2026-08-16. **Not a ratio** — how many chances
                                    there were to keep it was not counted. The history is in `docs/13_evidence_map.md`)
The same question 6 times           number of bodies started: **2,2,1,1,1,1**
→ Even holding experience as text, **it is not kept**
```

When the same thing was stopped with a hook, they lined up. **"Accumulating experience" and "experience working" are
different things, and there is a conversion between them.**

#### The path of conversion

```
Accident (experience)
　├─ **undo the damage**
　├─ **write a test that fails first → fix**      ← each 1 case. Always do this
　└─ **record in 1 line how it works**            ← skip this and families are not visible
　　　　│  **2–3 cases** of the same way of working pile up
　　　　↓
　　　family　　　　(**group by how it works**. Do not group by cause)
　　　　↓
　　　invariant　　 (make it **a sentence a machine can mark ○ or ×**)
　　　　↓
　　　mechanism　　 (put it at the **enforcement point** = the moment the materials are all there and it can still be stopped)
　　　　↓
　　　**apply mutations and confirm that it works**
```

**"Invariant" is a new word.** Here `規則` (rule) refers to what an outside authority set,
so that word cannot be used.

**The "enforcement point" has a range where it can be placed.**
```
Before the materials are there   → cannot judge (nothing to look at)
After it could have been stopped → too late (it has already happened)
→ The enforcement point exists **only between these 2**
```

#### Bug fixes are not out of scope. **They are the first stage**

```
A family is "a property of a set", not "a property of 1 case"
　Can it be told apart from normal, seen from downstream  → **can be judged with 1 case**
　Is there another case with the same way of working      → **not known until the 2nd appears**
```

**The 1st case is "an accident", not yet a family.** The measurements themselves are the evidence.

```
Self-sealing                     only at the **5th case** did we notice "the same family"
A regular expression fails       repeated **3 times** before it was generalized into the contract test
The answer remains in materials  **5 times**. The machine stopped only the 5th
Mistaking a PR's base            the check was made at the **3rd time**, and it caught the 3rd
```

**In every one, the 1st case looked like "just a bug".**

```
              With 1 case                  Once it is a family
--------------------------------------------------------
Target        the cause of that 1 case     **the set of ways of working**
What to make  **a regression test**        **a mechanism**
Range covered **only that input**          **all of that way of working**
How to check  **make it fail first**       **apply mutations**
```

**A regression test is "binding" for 1 case.** The same move, only the range differs.
And "write a test that fails first" is **the same as applying a mutation first**.

**The guide for promotion is 2–3 cases.** Below that, leave it as "record only".
There are actually 4 that are only recorded and not made into families (→ `docs/10` §6).

#### The other types also get a position from the viewpoint of conversion

```
Norm      what was decided              → can be converted into a **mechanism**
          A real example: "the number of bodies is always 2" was not a measurement result but a decision. It was made a constant and
          cut off with a hook. **Norm → mechanism conversion**
          But **conversion is not progress; it is a judgment about requirements.**
          　A person needs to decide each time → **leave it as a norm**
          　It may be fixed in advance       → **make it a setting and run it by mechanism**
Rule      what the outside set              → **mechanism + evidence**
          Not only keeping it, but **being able to show that it was kept** is needed
Choice    how to choose for a situation     → **a table of configuration × family × cost**
Example   good and bad that cannot be put into words → **no conversion target found yet** (4-2)
```

**Besides mechanisms, experience has another conversion target: "a collection of real accidents".**
Keep not only the families that became mechanisms but **the accidents themselves that are not yet grouped into a family**.
This is not example but an asset of experience (4-2 records how it was taken off).

#### Measurable quantities

```
Conversion yield   how many drop out at each stage of accident → family → invariant → mechanism
Recurrence rate    whether a family made into a mechanism appeared again afterwards (**containment**)
Maturity           the share of the content **still left as instructions**
                   → the ratio of the part that degrades to the part that does not
Backflow           what was made a mechanism and then taken off. **If it is bypassed, it failed**
```

**The recurrence rate is the strongest measure, but it takes time.**

#### Backflow measured (2026-08-20) — **the number of times cannot be counted. Count by form**

```
Took off the plugin and started a body directly          passed outside the mechanism
Ran directly without going through the declared entry    the test was not using the declared way of starting
Removed the permission layer with a startup mode          **the whole session was running with it removed**
```

**There is no mechanism that counts "how many times it was bypassed".** That itself is a gap in the showing layer,
and the measure of backflow **can for now be counted only by form.**

And "take the mechanism off because it is in the way" **is first done by the very person who wrote the mechanism.**
To the claim of `docs/09` (instructions move probabilities; mechanisms erase possibilities),
a proviso is needed: **mechanisms also have ways to be taken off.**
Maturity can be applied to any configuration (it can be used to diagnose configurations elsewhere).

#### Not yet organized

```
How to count "accidents"   **accidents nobody noticed cannot be counted.** The denominator is vague
Family causation           families are not flat boxes but a chain (→ `docs/10` §3)
Third-party reproduction   families crossing domains was seen in 2 domains, but
                           **the writer was the same** (→ `docs/10` §5)
Number of bypasses         **can be counted only by form** (above)
```

#### Stepping on it even while knowing (measured 2026-08-20)

On the same day, **the very person who wrote a family into a document stepped on that family 3 times and was stopped by a mechanism.**

```
On the day of writing family 3 (treating the range searched as the whole)
　1st  wrote "corrected" based on a search cut to a narrowed range → **2 places remained**
　2nd  recurred within the same turn
　3rd  looked at cut output and wrote "all sorted out" → **the denominator was different**
```

**All 3 times, right after a tool that cuts output.**

```
Consequence   **Knowledge is no substitute for a mechanism.**
              It becomes an additional real example, **on the same day and by the same person**, of
              "even holding experience as text, it is not kept" (the discipline broken 8 times)
```

---

## 4. The coverage map — what is supported now

```
Type         What supports it                               Documents      State
Experience   audit log / measurement / improvement workflow 07, 03         **the core. This is where we can win**
Rule         check_skill.py findings (41)                   02, 05, 00     **can be checked by machine**
Norm         documents only. **States that it cannot be checked**  08      documents only
Choice       routing-eval                                   07 §D2n        **not started**
Example      —                                              word only in 04  **blank**
```

**Only 2, experience and rule, have mechanisms.**

As a policy, this is right.

```
2026-08-15, the user's utterance
  "We have been expanding because we see a chance to win in **enriching skills that put weight on audit and experience,
   and an evidence-based skill-improvement workflow**"
```

Of the 5 types, we are betting on "experience", and rule is its scaffolding.
**Not touching the remaining 3 is, for now, an intended choice.**

### 4-2. 2 blanks were partly filled (2026-08-19)

The verification of the reviewer agent **showed no effect for its original aim (more bodies bring out good findings)**.
The line set in advance was "3 or more", and the difference was 1.
On the other hand, 2 assets made along the way fall on the blanks here.

```
Choice    **not started → partly filled**
          a table of configuration × family × cost (**a working document outside the repository**. Not placed here)
          But it is **choice of configuration, not choice of skill**. One layer up

Example   **still blank.** Nothing from today's results falls on it
```

#### The record of trying to put it under example, and taking it off

The collection of real accidents (the 5 cases where the answer remained in the materials, the 3 times a hook failed, the case where the roster
broke independence, and so on) was once placed under "example". **It was taken off.**

```
Judge it by the axis of distinction (chapter 1), and it is clear
　Example                         → **replace with a good example**
　Collection of real accidents    → **measure again / add a new accident**   ← the axis of experience
```

It does not fit on the side of the definition either. Example is **what cannot fully put the standard of good and bad into words**, but
the accidents are all put into words ("the folder name announced the reason for the judgment", and so on).
**The hard part is not describing it but noticing the same form in a new case**, and that is
a different difficulty.

**The collection of real accidents is an asset of experience.** "Experience made into a form that can be carried out."

The pairs of "good example / bad example" in task texts were also raised as candidates, but **these are not example either**
(the judgment of the side that decided the classification). As the basis for raising them, 3-4's
"only example cannot be replaced by rules" was cited, but **the quote was out of context.**
That sentence is **about mechanism** — "pleasure corresponds to the derivative, and what rules can make is the level, so
**only example can make a drop**" — and
not a test for judging membership.

**The evaluation set does not go here either.** The answer can be put into words (the diff of the fixing commit is
the answer), so it is not example but **experience made measurable**.

### 4-3. Checking after the fact the bet on experience

Families **crossed domains** (→ `docs/10`).

```
reputation collection from public reviews  and  an agent harness
not a single line of shared code, yet **the same 3 families** appeared
```

**If we had grouped by cause, this match would not appear.** The choice to group by how it works was,
in effect, supported after the fact. But as in `docs/10` §5,
a discount is needed: **the writer was the same**.

#### Limiting the scope (2026-08-20)

Measured on another organization's code, **coverage swung between 6/8 ↔ 2–3/8 depending on how it was chosen**.
The list of families is not something that "works for any defect".

```
Hits         defects that arise in **work that measures, records and judges**
Does not hit performance improvement / screen rendering / missing permission grants / mixed-up settings
```

**Limiting the scope brings coverage back to 3/3, but agreement between raters stays at 1/3**
(→ `docs/10` §15). **"Where to apply it" and "whether results agree when applied" are separate problems.**

---

## 5. How to follow up on the blanks

### Choice — routing-eval (can be started)

```
To do        write each skill's purpose and what it can do
             write the points to look at and the principles for choosing
             **run an audit log that keeps the denominator, so it does not bloat and rot**
Reference    gbrain's routing-eval (bundled with 41 of 70 skills)
```

**That "build it and be done" leads to rot** is the key point of this plan. The mechanism that keeps the denominator
can be built with the same idea as `docs/02`.

### Example — **undecided. This is the real homework**

```
What is known       it cannot be replaced by rules (3-4)
                    it is example because good and bad cannot be fully put into words;
                    if it can be put into words, it becomes a norm or a rule
What is not known   **how to accumulate it, and how to evaluate it**
                    with what as the denominator to measure whether an example is good
```

Among the prior research in `RESEARCH.md`, none was found that deals with this type head-on.

### Norm — admit that it cannot be checked

```
docs/07 §D11a   "A person decides" only becomes control with 2 parties
→ Norms cannot be checked by machine. They can only be ensured in the form of **looking at them with 2 parties**
```

The review-type topology (`RESEARCH.md`) amounts to an attempt to make this assurance a mechanism.

---

## 6. What to take in from outside

### From gbrain, 2 things

```
2026-08-15, the user's utterance
  "To make up for the weak points, it is enough just to take in **the first and the second** from gbrain"

  ① the **axis of choosing** skills
  ② include "**not knowing**" among the causes of failure
```

gbrain itself is positioned as "**a lightweight graph RAG for accumulating know-how**. Load it as MCP, and
refer to it in skill generation and improvement" (same day). **What we take in is 2 ideas; we do not depend on it.**

1 more thing was adopted as a policy.

```
"**gbrain's policy is the right one**: make test cases and run them
  so as not to cause trouble for others" (2026-08-15)
→ Do not try things out suddenly by putting them into production
```

### From prior research

The 11 items of `RESEARCH.md` §6. In particular §6-1 (OpenSkill's "anchor of verification" approach)
**has a large range of impact**, so consult before starting it.

---

## 7. Limits of this chapter

```
Not settled      whether 5 types are exhaustive. **We found the 5th ourselves**, so
                 we cannot say there is no 6th
Weak basis       the mechanisms in chapter 3 only used academic terms as signposts.
                 **Not checked down to the original text**
No implementation chapter 2 (priority of values) and chapter 5's "example" are recognition only
```

**Do not build conventions on the basis of this chapter.** Before making it a convention, measurement is needed.
