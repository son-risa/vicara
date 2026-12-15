# 03: Refactoring Playbook

## Decision flow

```
[Weekly analysis results]
   ↓
[one of: dead / merge / split / improve]
   ↓
[Risk assessment]
   ├─ Low risk (typo, stale info, move to archive) → generate dry-run → apply automatically
   ├─ Medium risk (split, make a sub_md independent) → proposal document → user approval, 1 week
   └─ High risk (merge, delete, rename) → always requires user approval
```

## Details per action

### archive
```bash
mv skills/dead-skill/ skills/archive/
git commit -m "archive: dead-skill (30日以上未使用)"
```

### Split (example: make 07_pii_masking.md independent of review-collector)
```bash
mkdir skills/pii-masking-generic/
mv skills/review-collector/docs/07_pii_masking.md skills/pii-masking-generic/SKILL.md
# SKILL.md にフロントマター追記
```

### Merge (2 skills into 1)
- Merge the contents of the 2 SKILL.md files
- Merge docs/ (renumber the chapters)
- Put a redirect stub in place of the old SKILL.md
- Delete the old one after a waiting period

## History

In `skills/CHANGELOG.md`:
```markdown
## 2026-09-01
- archive: niche-old-skill (30日以上未使用)
- split: review-collector/07 → pii-masking-generic
- merge: proposal / draft (co-occurrence 92%)
```

---

## The cost of replication — write the conclusion back into your own records

Replication improves quality. But **the data on why things got better is not kept.**
The substance of the judgment sits in the other side's records; on our side only a reference remains.

```
What remains        "There was a finding, so we fixed it"
What does not remain **why that way of fixing was chosen**
```

A real case from 2026-08-14. A review in another session found a leak of personal information.
The result was large, but the reasoning is in that session and cannot be read. What remained,
remained **because a person copied the text over**, not because of any mechanism.

```
Convention   Write the conclusion of a replication back into your own records, with its basis. Do not leave only a reference
```

If this is not kept, the history of improvements becomes a list of "an outside finding came in",
and the skill-improvement job (`docs/07` §D5) can no longer cite a basis.

## Verify an improvement proposal by "replication", not "discussion"

There is a plan to have 2 agents examine an improvement proposal. **Decide the names first,
because the names decide the implementation.**

### Names not to use

| Name | The implementation it invites | Why it is bad |
|---|---|---|
| main / sub | a conversation | Instances of the same model make correlated errors, and criticism degrades into confirmation |
| reviewer | reading the claims | Reading the other side's reasoning passes on the same errors |
| judge | ranking which is better | An LLM judge picks a persuasive error with high confidence |

### The name adopted: replication

```
Proposal side      submits the claim and a **falsifier** (the conditions under which it breaks, in a runnable form)
Replication side   does not read the proposal side's reasoning. Receives only the data and the falsifier, and runs it
                   What it returns is not an opinion but the result of running it
```

It has the same structure as replication in science, and **independence is the source of its value.**
In short form it is **proposal/replication** (提案/追試). In code it is **`prop` / `test`** (decided 2026-08-14).
The deliverable from the proposal side is the `falsifier` (the falsification procedure).

```
提案/追試 (proposal/replication)   adopted
prop/test                          the name in code. Adopted
```

Considered and not adopted:

```
main/sub                           makes a conversation
主張/再現 (claim/reproduction)      the general form, not limited to improvement proposals. Not adopted, since this time it is limited to improvement proposals
証明/検証 (proof/verification)      the concept is close, but "proof" is too strong for an empirical claim
```

**Do not call either side "evaluation", "judgment" or "review".** The moment the second word carries a judgment,
the implementation goes and reads the other side's claims. Replication does not read them.

### Why this shape

In the record of 2026-08-14, 9 corrections arose between the 2 sessions.
Counting where they came from, **all 9 came from "one side ran or referred to something the other side did not have"**.
Not 1 came from discussion alone.

```
Source of value   asymmetry of access, not diversity of opinion
```

If both are given the same context and made to discuss, this asymmetry disappears. **Narrowing what is passed
is the core of the mechanism.**

### Order of application

Running a falsifier is cheap. It can be required of every proposal.
Setting up a separate replication side is expensive. Apply it only to proposals that passed the cheap step.
