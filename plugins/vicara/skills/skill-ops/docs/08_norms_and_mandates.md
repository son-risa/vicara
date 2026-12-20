# 08: Norms and rules — how to operate skills that cannot be obtained by measurement

`docs/07` assumes skills of the **experience** type: the form where what was learned by actually doing it
is turned into expectations that can fail.

But many skills in the field are not obtained that way.

```
Experience   "About 15% of cold starts kill the panel"     becomes true by observation
Norm         "Use the Repository pattern"                  becomes true by decision
Rule         "Do not write payment information to logs"    becomes true by outside authority
```

**These 3 differ in how they change, how they rot, and how they are removed.** Put them together in 1 md,
and an improvement meant to fix bloat **cuts first from what most needs protecting.**

---

## 1. The axis of distinction is "what would you do to change it now"

**Not the origin.** Get this wrong and the classification goes off.

> **The 3 classes in this chapter later grew by 2.** Choice / example were added, and there are now 5 classes
> in the organization. The axis of distinction (what would you do to change it now) still applies as is.
> The overall map is in [09_skill_types_and_coverage](09_skill_types_and_coverage.md)
> (**an unsettled memo**).

`docs/00` of `skill-ops` is a collection of norms, but **almost all of them were born from accidents.**

```
"Do not write absolute paths"                    could not be resolved once distributed
"Do not read what was not measured as 0"         the absence of used was counted as "used"
"Do not share exit codes with the tools"         argparse's 2 was treated as WARN, and CI let it through
```

Their origin is experience. They are **norms now** because what you do to overturn them is different.
To overturn "do not write absolute paths", you do not measure again; you **decide** "we always ship them bundled,
so it does not matter".

```
Experience   to change it, **measure again**   owner: reality
Norm         to change it, **decide**          owner: the team
Rule         **cannot be changed**             owner: law, contracts, ToS, regulation
```

**Experience hardens into norms.** That is how a skill matures;
it is not that experience-type skills and norm-type skills are different creatures.

## 1b. A mature skill has 3 layers. And the layers must be linked

```
Fact (measured)      "About 15% of cold starts become non-interactive"
   ↓ decide the policy for handling it
Norm (decided)       "Discard a browser whose warmup failed"
   ↓ enforce it
Check (can fail)     warmupOrReplace / isPanelDead
```

The check enforces the norm, and the norm rests on the fact.

**If they are not linked, the fact alone rots on its own.** A real case from 2026-08-14.

```
docs/13         held the fact ("deep pages stop finishing")
Detector        enforced the norm (warmup, panel)
Between them    **nothing was connected**
```

When that fact was overturned by measurement, **only the document stayed the opposite of the fact for 2 days.**
The check kept running normally, so nobody noticed. Had they been linked, we could have traced "which checks depend
on this fact".

That is why each item in the goals ledger **carries the observation it rests on (`basis`).**

## 1c. Who can change it

```
Experience   changing it requires measuring again          owner: reality
Norm         changing it requires a team decision          owner: the team
Rule         **the team has no authority to change it**    owner: law, contracts, ToS, regulation
```

A norm cannot be falsified. "Use Repository" is not right or wrong;
it is **whether it was decided**.

---

## 2. Even for norms, do not give up "can it fail". What it is aimed at changes

The norm itself cannot be falsified, but around it there are 3 propositions that can.

```
Does this code follow the norm       can be made to fail with static analysis and architecture tests
Is this norm being read              can be measured with usage records
Is this norm still a decision        a person reviews it with a deadline
```

> **Make compliance, not the norm itself, able to fail.**

`skill-ops` itself has this shape (as in §1, its origin is experience).
The norms of `docs/00` themselves cannot be falsified. Instead, each norm has a finding code,
and `--self-check` checks the correspondence.

```
In the convention, but no code   only written down; nobody looks at whether it was kept
In the code, but no convention   checked, but why it is bad is not written
```

This check really does fail. On 2026-08-14 it failed 2 times, when a new code was added and we forgot to write it
in the convention. **A norm does not fail, but the correspondence between norm and implementation does.**

---

## 3. Rules are handled differently in 5 points

```
                         Experience           Norm                     Rule
Grounds for being true   observation          decision                 outside authority
When the check fails     investigate          fix                      **stop at once (fail closed)**
Who can exempt           measuring again      the team                 **an outside approver**
When not enforced        declare unmeasured   allowed (must declare)   **escalate as a risk**
When not used            archive candidate    review candidate         **not retired**
```

**"Fold it because it is not used" does not apply to rules.** Even if it is not written in a skill,
the law still applies. Apply the dead-skill verdict to rules, and **what most needs protecting
is the first to disappear.**

> **For a norm, "not enforced" is covered by a declaration. For a rule, "not enforced" means opening an issue ticket.**

### Real case (2026-08-14)

The constraints of a collector in an external data-collection job look like this.

```yaml
- what: CAPTCHA / 429 / 403 の連発、DOM 崩壊で即停止
  source: docs/00 §7 (ToS)
- what: 画像の実体は取得しない（投稿者の著作物）
  source: 仕事の方針。検出なし、人の運用
```

On the same day, an accident happened with a 3rd rule.

```
"Leave no personal information in aggregated results"   was a rule in prose. Not enforced
                                                        → a raw principal was written into usage.jsonl
                                                        → only after a check was put at the write boundary did it start to fail
```

**For a rule, "not enforced" is an accident that has not happened yet.** It actually happened.

---

## 3b. What counts as a "production test" differs by kind

The cycle in `docs/07` §D12 (organize → try in production → distribute → improve in operation)
was written with the experience type in mind. **The content of step 2 changes by kind.**

```
Experience   run it at production scale            "About 15% die" only shows up in real operation
Norm         **decide, and turn it into enforcement**  running it gives no answer. A decision and a linter
Rule         **confirm the source, put enforcement in place**  not something to confirm by running.
                                                   If there is no enforcement, open an issue ticket and distribute
```

Apply "do not distribute until the production test is done" to a norm-type skill, and
**it can never be distributed**, because a decision cannot be verified by running it.

So the gate for distribution is, by kind:

```
Experience   the checks pass (goals may be empty)
Norm         for each rule, source / enforcement / expiry are written (enforcement may be "none")
Rule         the same. But **enforcement "none" is distributed with an issue ticket**
```

**For every kind, the gate is not "maturity" but "the declarations are complete".**
Maturity only advances through operation.

## 4. The answer on tokens

> **Do not also write in prose a rule that a machine enforces.**

```
Raw SQL that a linter forbids      no need to write it in prose in the md. **It is billed every turn**
"Why Repository"                   cannot be expressed by a machine. **Worth keeping in the md**
```

A linter does not use up context. Prose uses it every time. **The amount by which enforced rules are duplicated
in prose is wasted tokens, as it is.**

This can be measured. List whether each rule has an automatic check, and the amount that can be cut comes out.

---

## 5. The answer on bloat — dead rules, but a person removes them

```
Enforced + violations occurring          active. No prose needed (the linter speaks)
Enforced + zero violations for long      evidence that the rule worked. **Keep it** (it has a denominator)
Not enforced + being read                a norm for judgment. **Keep it in prose**
Not enforced + not read + no accidents   → **a candidate for a person to review** (a machine does not remove it)
```

**Cannot be enforced ≠ may be removed.** Some norms, such as naming or how to split layers, are high-value
yet hard to automate. Be too strict about "can it fail", and **only the measurable rules survive,
and the norms that need judgment disappear.**

The purpose of the improvement script changes too.

```
Bad    make the md shorter              → cuts start from "the norms for judgment", which look safest
Good   **find rules that can be moved into enforcement**
```

---

## 6. Rules need an audit trail

Norms do not need one, but rules do. What gets asked later is not "how was it decided" but
**"what happened when"**.

A real case from 2026-08-14. When counting firings of the stop criteria in the collection logs, `403` gave 87
hits. Looking at them, **all were false detections** (digit strings in `cid`, `menu=403ms`,
times in file names).

```
CAPTCHA 0 times / 429・403 responses 0 / delivery stops 0
```

**To say "we are complying", it must be countable.** Counting the presence of a string as a firing
was caught just before the report.

---

## 7. Keep them in separate places

```
findings/   experience. Changes only by measuring again. Has firings and a denominator
rules/      norms. Can be moved into enforcement. Reviewed if not read
mandates/   rules. **Do not cut. Escalate if not enforced. Keep an audit trail**
```

The reason not to mix them is that an improvement fixing bloat **cuts them with the same weight**.
Only norms may be cut.

In the `SKILL.md` frontmatter they are already separated into `goals` (experience, norms) and
`constraints` (rules). The `source` of `constraints` is required because
**for a rule with no source, nobody can later judge whether it may be loosened**
(`docs/00` `CONSTRAINT_INCOMPLETE`).

---

## 8. What each rule needs

```
Source        who decided it and when / which law, contract or terms
Enforcement   what confirms compliance (linter / test / review item / **none**)
Expiry        when to review it. When the framework version goes up, the premises change
```

**Make people write "enforcement: none".** Not writing it cannot be told apart from "there is none"
(the principle of `docs/00` applied as is). If a rule says "none", that is an issue.
