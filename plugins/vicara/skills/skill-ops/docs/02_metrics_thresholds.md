# 02: Metrics and thresholds

## Main metrics

| Metric | Calculation | Meaning |
|---|---|---|
| Use count (7d/30d/90d) | count(usage.jsonl) group by skill | Demand |
| Success rate | completed / (completed + failed) | Quality |
| Mean processing time | mean(elapsed_sec) | Efficiency |
| sub_md load rate | read count of each sub_md / skill invocation count | Usefulness of the chapter |
| co-occurrence | rate at which skill_a and skill_b are used in the same conversation | Merge candidate |
| Last used date | max(ts) group by skill | Liveness check |

## Thresholds and judgments

### dead skill
- Uses in the last 30 days = 0 and uses in the last 90 days <= 2 → archive candidate
- However, seasonal skills (annual accounting, etc.) are protected by an exclusion list

### Merge candidates
- co-occurrence of 2 skills > 80% (called together at least 24 of the last 30 times)
- → proposal "should be merged into 1 super-skill"

### Split candidates
- Only a particular sub_md of a skill is loaded 90% or more of the time, and the others 20% or less
- → proposal "make that sub_md a skill of its own"

### Improvement targets
- Success rate < 70% → debug target
- Mean processing time > 60 seconds → consider speeding up
- Extract common patterns from failure logs → append to docs/03_failure_patterns.md

## Judge conservatively

- New skills (created within 2 weeks) are excluded from judgment
- Skills the user has explicitly flagged are protected

---

## Do not perform a judgment unless the items it needs are all present

Which items can be taken differs by runtime. **If what cannot be taken is passed as "there was none",
a blank success rate is read as "no failures".**

| Judgment | Items needed | Claude Code | qm |
|---|---|---|---|
| dead skill (0 for 4 weeks in a row) | `skill` `last_used_at` | can be performed | can be performed |
| failure rate > 30% | `outcome` | **cannot be produced** | can be performed |
| co-occurrence > 80% | `session` | **cannot be produced** | can be performed |
| load time > 5s | `elapsed_ms` | **cannot be produced** | can be performed |
| cost | `tokens` | **cannot be produced** | can be performed |

The items that can be taken are in `usage_log.available` / `unavailable` of `platform/*.json`.
The judging side looks there, and if the items are not all present, **it reports "not performed"**.

```
dead skill judgment       performed. 3 match
failure rate judgment     not performed (input has no outcome — platform=claude-code)
co-occurrence judgment    not performed (input has no session — platform=claude-code)
```

With Claude Code's input, only 1 of the 5 can be judged.
Reporting this silently as "no matches" would itself violate docs/00, "distinguish not performing it from
performing it and finding no problem".

## Which side to put the converter on

The usage_log format is shared, but **who puts the data into that shape** depends on the runtime.

| Where the logs are | Where the conversion goes | Example |
|---|---|---|
| Local files | skill-ops `scripts/adapters/` | Claude Code (`~/.claude.json`, session logs) |
| Behind permissions (DB, API) | **the runtime side outputs it** | qm (Postgres, admin rights) |

The criterion is **who holds the credentials**.
If we go and fetch the data, we end up handing DB credentials to a skill that runs in a sandbox.
**Do not have the skill go and fetch it; have the data handed out.**

If `usage_log.adapter` in `platform/*.json` is `null`, it is the former;
if a path is written there, the converter is on the skill-ops side.

Also, when the runtime side's output is realized by a patch on a fork,
write it in `usage_log.requires`. In an environment where the patch is not applied,
**a different shape may come back instead of an error**, so the shape needs checking.

## Some judgments cannot be answered from supply records

On some runtimes, **every skill usable in that turn is supplied every time**.
Judging from supply records alone gives this.

| Judgment | Computed from supply data | Why |
|---|---|---|
| co-occurrence | Every combination is 100%. It always exceeds the 80% threshold | Everything is supplied together every time |
| dead skill | Zero cases forever | Every skill gets the same count |

Both **ask "was it used?"**, yet supply **only says "could it be used?"**.

Attach a kind at import time, and perform the judgment only when there are use records.

```
record_type = use      the skill's own report (has trigger or outcome)
record_type = supply   the supply record the runtime outputs
```

Supply and use complement each other. **Supply is the denominator, use the numerator.**
To say "it was supplied but shows no sign of use", both are needed.
Judging from only one gives a number, but the number means nothing.

## A threshold carries a condition on the observation period

"0 uses for 4 weeks in a row means dead" **can only be said once there are 4 weeks of observation.**
Being 0 over a few hours of records does not mean it is unused.

```
observation period < 28 days   report dead skill as not performed
observation period >= 28 days  judge
```

We actually stepped on this on 2026-08-14. Analyzing on the very day use observation began,
there were only a few hours of records, and 13 of the 14 supplied skills looked like "0 uses".
**Looking only at the threshold and not at the period is the same as treating what was not measured as measured.**

The other thresholds likewise carry the conditions they need to hold.

| Judgment | Items needed | Period needed |
|---|---|---|
| dead skill | use records | 28 days |
| co-occurrence | use records + session | (not specified) |
| per-skill failure rate | outcome (per skill) | (not specified) |
| turn failure rate | turn_outcome | (not specified) |

### Whether truncation is on the safe side depends on the kind of judgment

When records are dropped from the oldest end, the way things break differs by judgment.

```
judgment that concludes from absence   dead skill               the window looks short → falls to not performed   safe
additive measure                        cost, failure rate      comes out smaller by what was dropped              dangerous
```

**The latter is an error in the "looks cheap" direction.** It must not be allowed to hold silently.
Perform it only when the reported truncation count (the `meta` line) is 0.

The same distinction applies to mixed instruments. A sum does not break when mixed,
but absence of use cannot be used as grounds. **It is not "stop everything once they are mixed".**


## The use signal has false negatives

`used` is decided by matching the command string. **Depending on how it is written, it misses.**
In a measurement (2026-08-14), 2 forms leaked.

```
skills/x/scripts/…                      detected
/root/workspace/skills/x/scripts/…      leaked (fixed)
cd /root/workspace/skills && x/scripts/… leaked
```

As long as the method is to add patterns, **it will leak every time a new way of writing appears.**

### When the detection method changes, the direction of the error changes

On 2026-08-14 the runtime side's detection changed. **Even the same field, `used`,
has changed meaning.**

```
old  match the shape of the path          leaks if the shape does not match    mainly false negatives
new  whether the name appears as a word   picks up even a mere mention         mainly false positives
```

The effect on judgments is **opposite for each judgment**.

| Judgment | When false negatives dominate | When false positives dominate |
|---|---|---|
| dead skill | dangerous (culls one in use) | **safe side** (it just is not culled) |
| co-occurrence | comes out too low | **dangerous** (a pair whose mentions merely overlapped becomes a merge candidate) |

**A change that makes one side safe makes the other dangerous.** When the detection method changes,
review, judgment by judgment, how it affects each one.

### While instruments are mixed, absence of use cannot be used as grounds

When the detection method changes, the meaning of the same field changes. On 2026-08-14 the runtime side
began to output `detector`. **It was not stamped retroactively on past lines** —
that would claim the old detector's output was measured with the new version.

```
detector present   observed with name-word-v2
detector absent    observed with the old version (treated as unknown)
```

The old version missed 13/15 of references. **`used=false` from that period is not
evidence of "not used".**

So dead skill is judged **only when everything is from a single known instrument**.

```
instruments mixed / includes unknown   not performed (with a reason)
a single known instrument              judge
```

**As a consequence, changing the instrument resets the dead skill clock to zero.**
It cannot be judged until 28 days have accumulated on the new instrument. This is correctness, not a constraint:
the condition that keeps a period observed with a version that misses from counting as "not used".

### Consequence: the dead judgment stops at a proposal

```
false positive (shown as used though not used)   harm is small. It just is not archived
false negative (shown as unused though used)     **a skill in use gets archived**
```

**It is asymmetric.** False negatives cost more, so

```
do not archive automatically             a person always confirms
detection may favor recall               pick up more rather than miss
show observed_30d / count_30d            show the material for the decision as it is
```

Read it not as "not used" but as "**no trace of use was observed**".

---

## The overall average is diluted by saturated strata and does not move

Improvement happens **only in strata that are not yet saturated**. Watching the overall average,
strata that do not move sit in the denominator and hide the real change.

### Real case (2026-08-16, re-measuring a collection skill)

"Items fetched / items declared" had moved 10.5% → 99.9%, and we judged it had
improved dramatically in 3 days. **Most of it was not improvement.** A fetch cap was in place at the time, and the low values were
the behavior as configured. We were reading the step from removing the cap as a gain in ability.

Stratifying by the difficulty of the target shows what really happened.

```
band        day 1 …  D+5   D+6   D+7   D+8
  <100      100% … 100%  100%  100%  100%   saturated. Nothing moves it
 100-499     42% …  41%  100%  100%  100%   only the step from removing the cap
 500-999     17% …  17%  100%  100%  100%   same as above
1000+         8% …   8%   71%   68%  100%   ← only this is real
```

The real improvement was only 71% → 100% in the hardest band. In the average it was diluted by the saturated strata,
**and the worsening along the way (71% → 68%) had also become invisible.**

### Rules

```
1  stratify measures by difficulty band
2  remove saturated bands from the denominator. **Measuring them does not move them**
3  when the target (cap, scope) changes, do not compare across bands
4  stamp onto the deliverable what the target was at the time (stamped)
```

Without 4 it cannot be reconstructed later. When doing the stratification above, the cap at the time had not been
recorded, so we worked it out backwards from "whether fetched counts cluster on round values".
**The same number can be normal or a serious failure, depending on the target.**

---

## Do not make types from a few samples. **Take the base rate**

When you find "a property common to the failures", always count **how common that property is
in the whole**. Without the base rate, you grab a property that is merely frequent
as the cause.

### Real case (2026-08-16, within the same re-measurement)

Looking at only the top 8 names of the 83 failures, we concluded "all the same type (tenant shops)".
Counting gave this.

```
of the 83 failures, those with that property   28 = 34%
base rate in the population of 6,084           1,031 = 17%
                                        → denser (1.99x), but not "all"
```

Moreover, there was a stronger explanation elsewhere.

```
84% of the failures concentrated in 2 particular days
the failures **cluster at the start of a run** (in one run, the first 8 failed in a row)
→ not a property of the targets, but **a symptom of the period when initialization was not implemented**
```

**The more you feel a property has explained it, the more you should suspect time and order.** Targets are
processed in the order they were chosen, so a skew in time turns into a skew in the targets' properties.

### Procedure

```
1  count the share of the property among the failures
2  count the share of the same property in the population (the base rate)
3  take the ratio. About 2x means "denser", not "all"
4  before the property, rule out explanations by time, run order and implementation version
```

This is an error of the same family as "2 small samples agreed, so I am confident":
**agreement and common points do not increase the sample size.**
For the mechanism by which they go wrong together, see
"②b skepticism becomes asymmetric" (「②b 懐疑が非対称になる」) in [07_operation_flow](07_operation_flow.md).
