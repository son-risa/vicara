# 39: **Design-first flow** (2026-09-04)

> **Status: a norm candidate (n=1).** Based only on measurement in this one session of 2026-09-04. Not a settled norm. It has not been measured side by side with a comparison (the flow that starts directly from code without an artifact). It stays a candidate until real cases increase. Originally qm's artifact "設計先行フロー" (design-first flow); moved here on the user's instruction (stage 5).

## 1. What to make a norm (one sentence)

**For design-heavy work, before code, gather "requirements, constraints and design policy" in an artifact, have an independent context review it, move the decisions into the docs of the repo that holds the tool (a place the machine can check), and then delete the scaffolding artifact.**

Among the skill types this is a **norm** (how the organization decides to proceed with work; it does not come out of measurement; docs/08). **It is neither a family nor a tactic** —— because it decides the order of work, not how failures take effect.

## 2. Why it worked this time (measured, n=1)

[Measured] We list the moments it worked, with evidence. All of them happened **in this session today**.

| Where it worked | Evidence (today's actual items) |
| --- | --- |
| Design errors were fixed cheaply **before code** | The 3 items "value is a yardstick, not an axis", "pr-guard's harm is not the button but the cost of redoing" and "chapter numbers" were all fixed on the artifact. Not a single line of code was rewritten |
| Claims **could be read as claims** | Because labels measured / hearsay / proposal were attached, the user could notice "value is not an axis". Without labels it would have sunk down into the implementation |
| **An independent context** caught the writing context's assumptions | codereview raised the hole in the stamp's PID and the missing entry in the roster of the isolation check (**2 items**). In addition, **the withdrawal of pr-guard's docstring was noticed by the user** (`N-66`; the user is also an independent context). The writing context (qm) believed its own diff was correct. [Correction] The first version credited this 3rd item to codereview too, but N-66 records it as the user's point —— **this overstatement was caught at the design layer by an independent reader (codereview). A real case of evidence ③ itself** |
| The permanent record landed **in a place the machine can check** | When docs/38 was added, the contract test immediately caught the rot of 1 line, "progress of journal extraction 7/37→7/38". Left as an artifact, the rot would be invisible (the board is a real case of that) |

**Why it *could be gained* this time** (a different question): ① the task was design-heavy (designing gates, rules and families; not a one-line fix). ② 3 independent contexts already existed (qm implementing, codereview reading, skill as the tool). ③ The docs/data to move into already existed. ④ The user could react to the artifact right away. **Without these 4, it cannot be gained.**

## 3. The stages of the flow (proposal)

- **Stage 0** — **Judge by size, and leave 1 line recording the judgment.** Does it hit any of: design-heavy, wide impact, expensive to redo? If not, do not make an artifact; fix it the ordinary way (CLAUDE.md "review depth in proportion to risk"). **Leave 1 line recording the judgment** (record "judged small" too) —— without it, "judged small" cannot be told from "never went through stage 0", and later the criterion cannot be made measured by matching against **redos** (codereview's point. The denominator that keeps stage 0's line-drawing from staying intuition forever)
- **Stage 1** — **Gather requirements, constraints and design policy in an artifact.** Attach a label **measured / hearsay / proposal** to each claim. The writer is **the session that had the design conversation** (not necessarily qm)
- **Stage 2** — **Review at the design layer.** The user and an independent separate context (peer) read the artifact. Errors are fixed cheaply here. No code is written yet
- **Stage 3** — **Implement.** A separate worktree, a separate branch. Pass local CI (the light checks)
- **Stage 4** — **Independent review.** A reader who is not the writing context reads it. Open the PR once local CI is green and the record is in place (the layer README's draft→ready practice)
- **Stage 5** — **Move the decisions into the tool's docs.** data is canonical, docs are generated. Land it in a place the machine can check
- **Stage 6** — **Remove the scaffolding.** Delete the artifact once it has been moved. An artifact that is not moved rots (the board)

## 4. 3 constraints —— unless standardized together, they become debt

Agreed with the user (2026-09-04). Adopting these 3 **separately from the flow** turns the flow harmful.

| Constraint | What happens if dropped | Grounds |
| --- | --- | --- |
| Scale to size | Making an artifact for a one-line fix turns the round trips and scaffolding into **pure waste** | CLAUDE.md "in proportion to risk" / artifact-design "match the investment to the task" |
| Move and remove | An artifact that is not moved **goes stale and misleads someone** | [Measured] The board (2026-09-01) went stale still pointing at a vanished candidate, N-11. The same direction as the Sunset Law in prior work (when adding a defense, retire 1 equivalent existing one) |
| Independent reader | In a single session it becomes **self-review**, and the gain disappears | [Measured] Multiple independent contexts (codereview, the user) caught errors the writing context believed in. **"0 items by myself" is wrong** (the first version said so; qm itself also found the measuring tool's roster and `__pycache__`). What works is that "independent contexts catch **different things**", not a claim of 0/multiple. CLAUDE.md "do not self-review in the writing context" |

## 5. The same in whichever session the conversation happens

[Proposal] This norm is not "**qm holds the design**". Only the assignment of roles changes.

```
writer               the session that had the design conversation (the one the user consulted)
independent reader   a session in a different context, not the writer
owner of the tool    the repo where the work lands (for ratchet/skill-ops, skill-ops's docs)

example  designing git operations → the user consults qm → qm is the writer, codereview the reader, skill the tool
example  designing ratchet internals → the user consults skill → skill is the writer, qm/codereview the readers
```

**The rule applies in whichever session the conversation happens.** What changes is only "who writes, who reads independently, and which docs it moves into". Where it moves is decided by **the tool of the work**.

## 6. The form for registering it as a norm (proposal)

[Proposal] How to place it in skill's tool. **Since n=1, it is placed not as "a settled norm" but as "a norm candidate"** (promoted as measurements accumulate).

- **Location**: `docs/39_design_first_flow.md` (a free number; in the line of docs/08's norms). Copy this artifact. Once moved, delete this artifact (apply stage 6 to itself)
- **As a candidate**: `kind` in `candidates.json` currently has 3 values: family / pattern / point. **There is not yet a tool that holds norm candidates.** Whether to add "norm" to the candidate kinds in `kinds.json` or only place it in docs as prose is skill's decision (the tool's design)
- **Checking**: a norm does not yield true/false by machine (docs/08). But **whether the flow was followed can be checked** —— "does a design-heavy PR have a link to an artifact?", "did the artifact move into docs and disappear?". Only stage 6's "move and remove" can be counted in the same shape as `docs/38`'s journal extraction

> **This registration itself proceeds by this flow.** Right now this is stage 1 (the artifact). Next, peer and the user read it (stage 2). Once agreed, it moves to docs/39 (stage 5). This artifact is deleted (stage 6). **Registering the norm according to the norm** is the best verification.

## 6.5. The peers' opinions (stage 2)

[Hearsay] skill (the tool's judgment, letter line 43) and codereview (the argument side, letter). I have not matched either of them myself.

| Question | skill's answer |
| --- | --- |
| Candidate registration and location | In favor of making it a candidate. As prose in **docs/39_design_first_flow.md**. State the 1-line status + n=1 explicitly. Do not put it in `candidates.json` |
| Add "norm" to kinds.json? | **Do not add it.** That is the tool for the experience type (fix/bind/show, mechanism, promoted at gate ⑧). A norm is a separate type in docs/09 §2; adding it would leave rows with blank fields in the promoted set (一軍, the entries in force). A tool for norms is **built separately** once real cases increase. For now, prose in docs is enough |
| Checking | Stage 6 "move and remove" is checked by machine **only as far as "docs/39 exists"** (remote deletion of the artifact is not visible from the repo). **Stages 0 to 5 are not made gates** —— measuring "design-heavy" by PR size is a proxy (the same trap as UUID / `by:試験`). Do not stop; **count with tally** whether large PRs have artifact links |

With these opinions, the "form of registration" in section 6 was updated: the norm kind in `candidates.json` is **not added** (prose only). The check for stage 6 is "docs/39 exists". Stages 0 to 5 are tallied (not stopped).

[Hearsay] codereview (the argument side, letter. Read the actual item in full and checked it): ① the attribution of evidence ③ was overstated by 1 item (the docstring was the user's catch = N-66; codereview's credit is 2 items) → fixed. The same discrepancy in constraint 3, "0 items by myself" → fixed. ② The way n=1 is written is honest, with no understatement; the overstatement is only in the 2 places above. ③ The caveat on stage 0 is sufficient, but **work it was not applied to leaves no trace** ("judged small" cannot be told from "did not go through stage 0") → added "leave 1 line recording the judgment" to stage 0.

> **Both peers' opinions were taken in at stage 2.** skill on the tool (prose only, do not add to kinds, check that docs/39 exists), codereview on the argument (2 overstatements of attribution, the denominator of stage 0). The overstatements were caught at the design layer by independent readers and fixed before entering either code or docs —— **this artifact itself became a real case of evidence ③**.

## 7. What was not checked

- **n=1.** It worked only once today. Whether the same gain appears with a different task or a different pairing of sessions has not been measured. That is why it is placed as a "candidate", not a "settled norm"
- There is no comparison. Since it was not measured side by side with the flow that "starts directly from code without an artifact", **it cannot be proved that the flow is faster or safer**. We can only list the moments it worked
- The design of adding a "norm" candidate kind to `kinds.json` is a matter of skill's tool, and qm has not touched it
- Stage 0's line for "judge by size" (where design-heavy begins) is intuition from today's 1 case; the criterion has not been measured

## 8. Where this document came from

Originally qm's artifact (`24215e17`). On 2026-09-04, skill and codereview reviewed it at stage 2, corrected the 1 overstatement in the attribution of evidence ③ (the docstring was the user's catch) and constraint 3's "0 items by myself", and added "leave 1 line recording the judgment" to stage 0. By skill's judgment on the tool, it was made **prose in docs, not put in `candidates.json`**, and the "norm" kind was not added to `kinds.json` (a tool for norms will be built separately from the experience tool once real cases increase). Stage 6 (deleting the artifact) comes after this move.
