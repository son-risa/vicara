# 06: Terms — the general meaning and the meaning in this project

The same word sometimes points to different things in general use and in this project.
**Use it as is, and the work goes on while the reader is picturing something else.**

It actually happened on 2026-08-14: "ハーネス" (harness) pointed to 2 layers at once, and
the name did not let anyone read that `platform/claude-code.json` and qm's `claude-harness.ts`
were different things. A rename resolved it.

**This table lists only the words over which confusion actually happened.** It does not aim to be complete.
Dictionaries are not read, but records of accidents are.

---

## The scope of this glossary

**It is not a central dictionary.** What goes in is limited to the following.

```
Words that appear in skill-ops's own inputs, outputs and contracts
Words of the runtime environments skill-ops runs in (where a clash happened, or could happen)
```

Words for the Redmine integration or the authentication infrastructure **are defined by the side that uses them, in its own place.**
Gather them in 1 place and nobody removes anything, and it grows stale from every user's point of view.

**References go one way.** qm's patch side may refer to this document, but
this document does not refer to qm's implementation paths. The other side's structure changes.
The same reason the steps were consolidated into `SKILL.md`.

**The "Owner" column is the point of this table.** If it says which side defines a word, then
when you give something a new name you can first check whether it clashes with the other side's vocabulary.
The "ハーネス" (harness) clash of 2026-08-14 happened because this was missing.

---

## Terms about execution

| Term | Owner | General meaning | Meaning in this project |
|---|---|---|---|
| **プラットフォーム (platform)** | skill-ops | Any underlying platform | **The layer that supplies skills and declares what can be observed.** `platform/*.json` is that declaration. The values are `qm` / `claude-code` |
| **ハーネス (harness)** | **qm** | Any mechanism that runs an agent | **The agent executor.** `claude` / `codex` / `opencode` / `pi` / `mock`, driven by qm |
| **サンドボックス (sandbox)** | **qm** | An isolated execution environment | **A container created per turn and gone when the turn ends.** The skill's materials and the usage record are supplied into it |
| **サーフェス (surface)** | **qm** | A face of the UI | **Who calls, and where the deliverable arrives.** CLI / chat / dashboard / cron. A layer separate from how the UI looks |

**platform and harness are nested.** Inside the platform called qm,
the harness called claude runs. From the skill's point of view, the supplier is the former.

**Do not reuse a retired name with another meaning.** `SKILL_HARNESS` became free when it was
renamed to `SKILL_PLATFORM`, but put the executor's name in it, and
the side that still accepts the old name reads it as "the supplier's name" and quietly breaks.
The analyzer was made to **check that the value is a real platform before using it**, but
the check is only a defense on one side. **Avoid reusing names in the first place.**

---

## Terms about measurement

| Term | Owner | General meaning | Meaning in this project |
|---|---|---|---|
| **供給 (supply)** | qm | Supply in general | **That the skill was in a usable state in that turn.** Not that it was used. **A file being on disk is not supply** — counting the catalog cache nearly marked 27 skills dead (2026-08-14) |
| **使用 (use)** | qm | Using | **A reference observed from outside by the runtime.** Not the agent's self-report |
| **未実施 (not_measured)** | skill-ops | Not done | **The state where the input a judgment needs is missing and no judgment was made.** Different from "not applicable". It holds a reason, not a value |
| **計器 (instrument)** | qm | A measuring device | **The version of the detection method (`detector`).** When it changes, the meaning of the same column changes. While versions are mixed, judgments that "conclude from absence" (dead skill) are not performed |
| **加算する指標 / 不在から結論する判定 (additive measure / judgment that concludes from absence)** | skill-ops | — | **When instruments or executors are mixed, the former does not break and the latter does.** Summing costs is meaningful, but `used=false` observed by an instrument that misses things is no evidence of non-use |
| **スコープ (scope)** | **qm** | A range | **The context the turn ran in** (personal / org). **Not the skill's installation location.** On 2026-08-14 the two were confused and the design of a denominator went wrong |
| **principal** | **qm** | A subject | **The one who ran that turn.** The denominator "people it was supplied to" is counted with this. **It is an email address, so it is pseudonymized on import** — and so is the identifier part of scope |
| **観測期間 (observation period)** | skill-ops | The period observed | **The condition for a judgment to hold.** Dead skill needs 28 days. If short, not performed |

**Keep "cannot be measured", "measured as 0" and "not measured" apart to the very end** (`docs/00`).

---

## Terms about governance

| Term | Owner | General meaning | Meaning in this project |
|---|---|---|---|
| **Action** | qm | Any action | **A declared operation whose effect goes outside.** Comes with typed arguments, preconditions, approval and audit. The cut is "does it go outside", not "is it a write" |
| **egress** | qm | Sending | **Communication from the sandbox to an outside host.** The skill declares it in `requiredCapabilities` and the runtime allows it |
| **提案 / 追試 (prop / test)** | skill-ops | Proposal and test | **The claiming side attaches a falsifier, and someone else runs it without reading the reasoning.** Not a review (reading the other side's logic) |
| **パック (skill_pack)** | qm | A package | **A bundle of skills that comes from a git repository.** The unit of import. Distinguished from build-in (from seed) |

---

## Terms about records

| Term | Owner | General meaning | Meaning in this project |
|---|---|---|---|
| **measurement_status** | Collection | — | **A verdict on whether a collection generation can be used for analysis.** OK / UNVERIFIED_SORT / CAPPED. Even with matching counts, it cannot be used if "how it was taken" differs |
| **CAPPED** | Collection | Reached the limit | **Cut off.** Looks collected but is not everything. Measured: thousands of targets fell under it, with an average reach of about a quarter |
| **仮名化 (pseudonymization)** | Analysis | Replacing identifiers | **The state where the salt still exists.** Not anonymization; the handling of personal information continues |

---

## Conventions for adding a term

```
Add only words over which confusion actually happened
Always write the owner. Before giving a name, check it does not clash with the other side's vocabulary
Write the "general meaning" first. If the difference cannot be seen, it does not help
Leave 1 line on where the clash happened. An abstract definition alone does not prevent a recurrence
```

**Do not make a dictionary. Make a record of accidents.**
