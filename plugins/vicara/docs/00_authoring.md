# 00: Rules for writing skills

Rules that hold on any harness (Claude Code, the various agent harnesses, CI).
**Matters of a particular harness are not written here** — things specific to a harness are in `platform/*.json` and
`docs/04`.

Each rule is listed together with the **finding code** the checker emits.

```
rule with no code    it is only written; nobody looks at whether it was kept
code with no rule    it is checked, but nothing says why it is bad
```

Both always happen as time passes. **The correspondence cannot be guaranteed, so we make it detectable.**
`node plugins/vicara/scripts/check_skill.mts --self-check` matches this document against the checker's
finding codes.

What a check can catch is only declared briefly; **the space goes to the judgments a check cannot catch.**

---

## Required

Whether these are kept does not depend on anyone's memory. The checker looks at all of them.

### Write `name:` — `NO_FRONTMATTER` `FRONTMATTER` `NAME_CHARSET` `NAME_MISMATCH`

Always write `name:` in the frontmatter of `SKILL.md`. Lowercase English letters, digits and hyphens only.

A skill is **called by its name**. Some harnesses do not keep the directory hierarchy;
where it is unpacked, only the names lie flat side by side. If `name:` is left out, the directory name becomes the name, and

- the moment the hierarchy is tidied, it collides with another skill
- if two skills have the same leaf directory name, one of them is lost

In both cases it is not the writer but **the person who later changes the layout who steps on it**. When they step on it,
it is hard to notice that the cause is the missing `name:`.

With `name:` written, the directories can be rearranged freely at any time.

### Write `description:` — `FRONTMATTER`

Which skill to use is decided from the description. Say in 1 or 2 sentences what the skill does.
Not "a skill for ~", but a sentence that shows **in what situation to use it**.

### Do not write absolute paths — `ABS_PATH`

<!-- 規約を説明するために禁止例そのものを載せている。 skills-check: allow ABS_PATH -->

Do not write `/Users/...` or `/home/...`. **They name a particular person**, so
they always break where the skill is distributed. And they break quietly,
leaving a state of "thinking the step was run when it could not run".

**`~/...` was taken out on 2026-09-02.** (pointed out by the user)

```
`~/` **does not name the user** —— on any machine it resolves to "that user's home".
**If the harness decides the placement rules, the tilde absorbs them.**
The rule itself already excluded `~/.claude` as "the harness's standard location",
**so the principle had already been accepted.** It was a question of where to draw the line.
```

**Measured** (scanned range = all 4 directories that have a `SKILL.md`. 2026-09-02) ——
there were **only 2 hits**, and both were **places that showed a violation to explain the rule**.
They were let through with `allow ABS_PATH`. **Times it stopped a legitimate use: 0.**

**And we cannot answer "how many times it worked".**
The ledger (195,400 lines) does not record which of the 3 kinds it stopped.
`abspath-guard`'s "stepped on 13 times" has no breakdown either.
**What is not counted cannot be judged as needed or not.**

**What breaks with `~/<something>` is "whether that place exists"**,
and that is a matter of **declaring runtime requirements** (→ "If it has executable code, declare its requirements").

### Do not let letters of another writing system slip in — `FOREIGN_SCRIPT`

Cyrillic, Hangul, Thai or Devanagari letters in a distributed text are almost always a slip of the writer:
a word replaced by its synonym in another language, or a Latin letter replaced by one that looks the same.
Nobody sees it by reading, and a search for the word misses it. When the text needs them, write `skills-check: allow ALLOW_SCRIPT` in the file.

### Do not call other skills at run time — `CROSS_SKILL_PATH` `CROSS_SKILL_IN_MUST` `CROSS_SKILL_REF`

Do not refer to another skill's files by path. There is no guarantee that skill is distributed at the same time.

**Mentioning** a related skill is fine. It does not break, and it helps the user.
Only run-time dependence is forbidden.

### Do not write credentials — `PII` `DENY_WORD`

Do not include API keys, tokens or passwords. Read them from a settings file or environment variables.
Personal names and case-specific names are treated the same way.

### Do not put binaries in — `BINARY` `BINARY_EXT` `JUNK_DIR` `JUNK_FILE`

Do not put images, videos, archives or `.pyc` in a skill directory.

The reason is that **neither people nor models can review them**. They cannot be read, cannot be diffed,
and what is inside cannot be verified. An executable might do anything,
and an image might have anything embedded without anyone noticing.

A skill is something distributed, and what is distributed must be reviewable by the receiver.
The moment something unreviewable is mixed in, the whole skill becomes unverifiable.

How it is judged, real cases of things mixed in, and the effect on each importing side are in `docs/04`.
If a figure is needed, use SVG or Mermaid. Both are text.

### Do not nest skills — `NESTED_SKILL`

Do not make a directory with a `SKILL.md` inside a skill.
Both the checker and the importing side judge "a `SKILL.md` means a skill", so
a nested one is picked up as a separate skill, or dropped whole.

**To bundle a template, change the extension** (`SKILL.md.tpl`).
`templates/skill/SKILL.md.tpl` is that form.

### Do not break references — `DANGLING_REF` `UNLISTED`

Files that `SKILL.md` names must exist, and files that exist must be reachable from `SKILL.md`.
A file that cannot be reached grows stale without being read.

### If it has executable code, declare its requirements — `NO_RUNTIME_CONTRACT` `NO_ENV_CONTRACT` `NO_PREFLIGHT` `BAD_RUNTIME_JSON` `PINNED_VERSION`

Write what is needed (language, dependencies, external programs) in `runtime.json`,
and verify it before running with `preflight`. Versions are **lower bounds only**.

**preflight also checks "am I all here".** On some harnesses
only `SKILL.md` is placed first, and `scripts/` and `docs/` are unpacked later.
If the unpacking does not happen, **SKILL.md can be read but the contents are missing**,
and to the reader it looks like "the skill is broken". It does not look like "not unpacked yet",
so the reader starts a substitute on its own (this actually happened on 2026-08-14).
Check that the files `SKILL.md` names exist, and if they do not, say so plainly.
**Environment variables are requirements too.** If you read one, write it in `env`. If not, when it is unset
the reader cannot tell whether it fails or silently looks somewhere else.
Fixing an upper bound makes it stop working at every environment update. Details in `docs/05`.

### Do not make it too large — `LARGE_FILE` `LARGE_SKILL`

The entry `SKILL.md` is read every time. Put details in `docs/` and have them read only when needed.

---

## Matters that need judgment

From here on, nothing can be checked by machine. Read it as design guidance.

### Make a skill self-contained

A skill is a unit that is distributed alone and runs alone.

The distributing side often picks only some to distribute. A skill written assuming everything is there
breaks when it is picked. "It is in the same repository, so it can be used" does not hold.

The test for self-containment is simple: think about **whether it runs when only that directory is handed over**.

### Do not duplicate shared rules

Rules, terms and coding conventions shared by several skills are put in one place, not copied into each skill.

If duplicated, one copy inevitably gets updated without the other, and nobody can tell which is right.
Having two sets of rules is worse than having none.

Many harnesses have a way to distribute shared files outside the skill directory.
Even where they do not, deciding on one place to refer to is better than duplicating.

### Tell "not carried out" apart from "carried out, no problem"

When writing steps for a check or verification, if the conditions were not met and it could not be carried out,
**do not let it pass silently; output that it was not carried out**.

If it passes silently, nobody can tell whether the check ran and found no problem, or never ran at all.
These two are completely different information, and the latter is often a bug.

The same principle applies to input. **Some harnesses cannot provide some items.**
Treating what cannot be obtained as "there was none" reads a success rate of 0 as "no failures".
`usage_log.unavailable` in `platform/*.json` is that declaration, and
when a needed item is missing, the judging side **outputs "not carried out"**.

### Manage candidates by number and state

**Only "families" had a way to be promoted.** (measured on 2026-08-31)

```
family      candidate → ledger, "promoted on the 2nd case". Real case **I-22** (2026-08-23)
enforcement point  **candidates for E7** scattered in 2 places (`docs/11:2840` `docs/19:350`). **No path to promotion**
mechanism, tactic  not even a place for candidates
```

→ Gather them in `plugins/vicara/data/candidates.json` and **send all 5 kinds down the same path.**

```
**Promote on the 2nd case.** Grouping on 1 case thins out the family,
                  and moves toward "**squeezing out a tactic to force a binding**" (I-13)
**Write the range searched.** Without what was checked in full,
                      the reader cannot tell it apart from "just did not look"

States are 4 words (the same form as the 6 words of `decision`; **do not add more**)
  `candidate`  a candidate. Not promoted yet
  `promoted`   promoted. **It is in the canonical source**
  `dropped`    dropped. Found to match an existing one
  `archived`   archived. No longer needed, but kept as a record

**Do not delete rows.** Deleting one means **the same question comes up again**
```

**Promotion becomes just "move one row from the candidate JSON to the canonical JSON".**
The `kind` field is a key of `kinds.json`, so **if "agents" are added in future, they go in the same way.**

**A landing that includes a promotion needs a record that counts as a judge.** (2026-09-05. Tool: `pr-guard`'s promotion gate)
Inserting a candidate may pass with a `partial: true` record (by the writer / only the insertion was checked), but promotion is a judgment of substance, so
if any row's `state` has become `promoted` compared with `origin/main`, the landing is stopped unless the records (including `notes`) contain one with `partial: false` (`deny_promotion_unreviewed`).
When it cannot be judged (origin/main cannot be read), it is not stopped and is counted with `note_promotion_unjudged`.

### Choose names by "when they will be looked up"

**Write a family's name so that the person on the spot can judge "does this apply to me".**
**Because a family's record is there to be looked up when the same thing happens again.**

**This only restates "group by how it acts, not by cause" (`kinds.json`)** ——
how it acts can be observed; the cause is known only afterwards.

Real cases (2026-09-02. **Both were fixed**).

```
wrote the fix        "Put a check that depends on order where its dependencies are ready" (N-46)
                     → **a prescription.** Someone in the middle of stepping on it cannot judge whether it applies
wrote hindsight      "Write that something not yet done cannot be done in principle" (N-47)
                     → "not yet done" can only be said **afterwards**
                       the writer thinks "it cannot be done"
```

**No more rules than this.** (2026-09-02. pointed out by the user)
I once went as far as "do not name a family after a mix-up", but **the only basis was 2 of my own cases from the same day**,
and **adding rules is the bigger bias.** The one sentence above and the 2 real cases are enough.

### Gather open items in one place

**Do not chase words.** Counted on 2026-08-31 ——
the 5 words `未測定|未着手|残件|TODO|宿題` gave **79 lines**.
Adding `未実装|未検証|未確認|保留|後で` gave **175 lines**. **More than twice as many had been missed.**

And `docs/11:3165` itself says ——
"**write unmeasured as unmeasured, unimplemented as unimplemented, unverified as unverified**".
**The document lists 3 words, yet only 1 was counted.**

**When the same thing is scattered, only one copy gets fixed.** The same shape was stepped on many times in one day
(the `RULES` collision / the overwrite of `_dn` / 8 names for the repository root).
→ **Instead of chasing scattered words, decide the place to gather them.**

```
Each document gathers its open items into **one section**
  section name   "Unresolved", "What cannot be measured now" and so on. **One per document**
  last updated   **write the date** (the precedent of `README_ja.md`: "when you fix it, write the date")
  categories     not expected to be resolved / no lead / weak basis /
                 incomplete fix / not started / **resolved (record)**
```

**There are 3 precedents.** `plugins/vicara/README_ja.md` "Unresolved" (6 categories, with last updated),
`docs/11` §5 "What cannot be measured now", `plugins/vicara/docs/PLAN.md`.
**The README's form is the most complete.**

**Keeping "resolved (record)" is the key.** If it is deleted,
**the same question comes up again** (the same reason `docs/11` gives: "the moment it is filled, it becomes something with
authority and no content").

### Write "a way to check" for each open item

**Do not check by whether a word is present.** (2026-09-01. Independent review [medium-1])

```
×  grep -c "counts" claims.json → 0     **just writing "counts was abolished" in a description
                                          makes it return 2. The real count is 0**
○  python3 -c "… count of 'counts' in v"   **count by structure. Not affected by descriptions**
```

**The format is `確認:` only.** (`確かめ方:` is not picked up by the runner)
And **put it in the register `plugins/vicara/data/checks.json`** —— only what is in the register runs;
something only written in a document turns red as "not registered" (**do not let it rot silently**).

**They remain after being settled.** On 2026-08-31 all `.md` were scanned and counted ——
lines that wrote an open item: **71 lines** (**51 lines** excluding legends and terms),
and of those, **the 5 that could be matched by machine had all 5 already been settled.**

```
25_summary       "the tool for registration 26 is **not started**"   → the tool existed at 12,376 bytes
27 / 26_prereg   "the matcher's remaining items become 1"            → all 13 had **0 remaining**
10_families      "fail-closed is **not started**"                    → **all 19** had it
                 (corrected 2026-09-01. `_base.py` and `dispatch.py` are not gates themselves)
results.md       "SubagentStop is **not started**"                   → **4** were on it
```

**The document itself had recorded this accident first** ——
`plugins/vicara/README_ja.md`: "this section goes stale easily. In fact, even after measuring clause 3 and promotion,
it still said 'there is no mechanism' and 'unverified' (**noticed through the user's question**)".
**Nobody notices until a person asks.**

**Split the way of writing in two.**

```
can be checked by machine   write **確認: `<command>`**. **Make it a form that can be run and judged**
                     ○  not started (確認: `ls plugins/vicara/evals/arms/handoff.py`)
                     ✗  not started (確認: 4 in `registry.json`)   ← **prose. It does not run**

cannot be checked    state plainly **not known until measured**
                     e.g. "of the 40 cells of the table in 4.3, **10 unmeasured**. **Not known until measured**"
```

**Do not force a command.** Forcing one where none can be written produces
**a check that only looks at "there is a 確認:"**, which asserts nothing (family I-13).

### Keep failure cases concrete

Keep past failures with their numbers and situation, without abstracting.
"Omissions of about 900 items from 20 targets were recorded as 0 items" changes the reader's behavior
more than "watch out for omissions".

Remove proper nouns that identify a case (customer names, product names, internal system names).
**Keep the lesson, remove the attribution.** Both can be done at once.

### Say plainly when knowledge is specific to an environment — `ENV_SCOPE`

Write which environment it is about, such as "only when run locally on macOS" or "only when run in a container".
If not, a model or person reading it in an unrelated environment
takes a workaround they do not need.

**Do not branch on the harness name.** The moment you write `if harness == 'qm'`,
the skill has to be fixed every time a new harness is added.
Hold the harness's properties as values in `platform/*.json`, and branch on the values.

### Do not make fixed values the default

Do not embed subject names, file names or counts as defaults. If there is no setting, **fail**.

With a default, running it on another subject silently looks at the wrong subject.
Stopping with an error is far better than producing a wrong result.

### Keep the tests. And write where they came from

**Do not write a negative test on the spot and throw it away.** We kept writing a test to confirm a fix
and deleting it once confirmed (we actually did this until 2026-08-15).
From the moment it is deleted, nobody notices the next time the same place breaks.

For each case write its **source**. If not, observed facts and design expectations get mixed,
and later nobody can tell "did this really happen".

```
measured   actually came out on real data. Add when and how many observations
spec       a design expectation that it should behave this way. Not observed
```

**Writing tests produces findings the moment they are written.** On 2026-08-15, writing
7 tests for the matching judgment found 2 problems on the spot.

```
① A function thought to be pure was reading a normalization table from an environment variable
   Without passing it, real-data cases fail. The test passes the same table as production explicitly

② The document said "all false positives are a form where one contains the other" and gave 2 examples,
   but the 2nd did not contain the other. **The implementation was right; the document was wrong**
   Without the test, the implementation would have been broken to match the document
```

The direction of ② matters: **tests check not only the implementation but also the documents**. Documents
rot more easily, so when they disagree, the implementation is not necessarily the one to doubt.

### Put numbers only inside marks

**The line is drawn not by "claim or history" but by "can it be derived from the current tree".**
(2026-09-02. Independent review. **It is a judgment of fact, not of intent**, so anyone gets the same answer)

```
derivable      → **bound by machine, without exception** (if not bound, it always goes stale the day the tree moves)
not derivable  → **history. Not bound. Add a date instead** (it cannot go stale)
```

The judgment is only to try "**can a formula producing this number be written**".

**Whether to bind and how to bind are separate axes.**

```
whether to bind   if derivable, bind without exception
how to bind       decided by **the risk of the spelling colliding**
                  short and may appear elsewhere (`20本`)       → **a mark** (fix one line and match it)
                  long and unique (`1,077箇所 / 84ファイル`)     → existing checks are enough
```

**If you place a mark, put every number of that section inside the mark, and write no numbers in the prose outside it.**
Then "the mark matches" and "the numbers are current" become **the same statement**.

**Real cases (2026-09-02. Stepped on twice in one day)**

```
① A partial match was hitting an old value and history
   Invariant 5 matched with `'10本' in document`. The measured count is 20.
   That "10本" was hitting **the old value** in `docs/11`'s "fail-closed **10** → 20", and
   the **history** in `docs/12`'s "on 2026-08-21, all 10 …".
   **It was green because it hit leftovers, not the claim.**

② The same hole sat three lines above the fixed mark
   The mark was only the 2 numbers `20本 / 20本`, and the "`_fail_closed` 9 ／ `_fc` 11" three lines above
   had **0 checks matching it**. Rename one `_fc` and **the mark stays green while only the outside goes stale**.
   → **Do not add another mark; reduce the numbers outside the mark.**
```

**A mark also says what it is counting.**
In `fail-closed 現況: **代入** 20本 / 20本`, "代入" (assignment) is that, and what the tool counts is
**whether the assignment is there** ("closing when it fails" itself is guaranteed by another tool).
If not written, **the mark silently becomes a lie on the day the counting is narrowed.**

□ **Applying this to existing numbers is not started.** `docs/11` has many derivable numbers, such as the number of family rows,
  the breakdown of binding layers and the cells of the board, and `V3` `V5` `V12` `V13` `V20` and others **already bind them**
  (not as marks, but by deriving and matching). **Decide whether to make a mark by the risk of the spelling colliding.**

### What runs is not the branch

**What a plugin runs is the contents of the path `installLocation` points to.**
If that is **a working tree of the repository**, **`git checkout` rewrites the live wiring.**

**Real harm** (2026-09-03. Found by independent review) —— `pr-guard` (the review gate)
**had not run for 3 days since 2026-08-31T08:24**. That tree was on a branch from before
`pr-guard.py` came in, and **meanwhile PR #257 was created and merged without passing the gate**.
**The record was there, but the gate did not read it** —— a record existing and a gate working are different things.

**Why it went unnoticed for 3 days**: `pr-guard`'s silence **looks the same** as "no PR was opened".
**Exactly family I-23, "0 can be read two ways".**

→ **Point `installLocation` at a place that does not move.**
  On 2026-09-03 it was moved to `~/.claude/plugins/local/private-skills` (a detached worktree fixed at
  `origin/main`). **Make it follow on every merge**:

```
git -C ~/.claude/plugins/local/private-skills fetch origin
git -C ~/.claude/plugins/local/private-skills checkout --detach origin/main
```

**Settings are read at session start.** After changing them, **a restart is needed** (measured: after the change,
the same conversation kept the old wiring; in the last 10 minutes 8 kinds had 6 lines each, and `pr-guard` had 0).

確認: `node plugins/vicara/scripts/check_wiring.mts | grep -c '^配線が外れた器: 0本\|^配線が外れた器: 測れない'` → `1`
(**on a machine with no ledger it returns `測れない` (cannot measure)** —— CI has no ledger because no hooks have run. **Putting the count in the expected value makes it a lie depending on the machine**)
(**The number of silent ones moves day by day**, so it is not in the expected value. **The cut is intended: it only looks at the number that came off.**)

**This tool's limit**: it can only see "**whether the wiring is right now**",
**not whether it came off in the past**. Run right after a fix, it says "0".
**The accident can only be read from "the day it stopped" in the ledger. The machine has not been made to stop it.**

### Do not write a journal in a ledger document

**Put "what is true now" and "how we came to know it" in separate files.**
(2026-09-03. From the user's question "**why do skill-ops documents need a journal?**")

Measured: of `docs/*.md`, **37 files / 22,524 lines, 40% (9,109 lines) was journal**.
**The basis was duplicated in 3 places** —— git commit bodies ／ the docs' journals ／ the ledger's `observed`.
The ledger's design is "**write the basis in `observed`**", and the docs' journals look like
**just the leftover place from before the canonical source was moved out to `data/*.json`**.

```
ledger    `NN_*.md`       what is true now. **Numbers only inside marks**
journal   `NNa_*_log.md`  how we came to know it. **Old numbers remain as they were**
```

**The tool is `scripts/split_log.mts` (`node scripts/split_log.mts <source> <destination> <title> <bookmark path>`; rewritten from .py on 2026-11-12). Headings and chapter numbers stay in the source** (section-number references stay alive).
**It only moves. The judgment (whether to delete) is separate.** If it only moves, no basis is lost.

日誌の切り出し: **7本 / 39本**（未着手 **32本**）

> **★ This mark does not have an owner decided yet.** (2026-09-21, noticed in R1-2)
> **What it counts is the 41 files in `ops/skill-ops/docs/`. The mark is in this document (ratchet).**
> **In a tree with only ratchet taken out, there is nothing for it to count.**
> (Since this document moved to ratchet, **the denominator went from 42 to 41**.
>  **It went down because this document itself left the count.** **The check caught that.**)
> → **The owner is decided in R1-3** (the same question as §1.7: **which side is in charge of a check that crosses the boundary**).
  **This line is the mark.** (the number of ledgers that have a `docs/NNa_*_log.md`; 日誌の切り出し = journals cut out, 未着手 = not started)
  **Do not reduce it silently** —— the mark holds the count not yet started, and the contract tests bind it.

**Pre-registrations (prereg) are not cut out.** The property "**written before measuring**" is itself
the value, and showing it later by digging through git is an after-the-fact claim. **Being frozen shows it.**

**A date is a proxy.** "Definitions, scope and rules are ledger; reports of measurements are journal", and
**they cannot be told apart by the wording at the end** (`§2.5 "… (added on 2026-08-27)"` is a 400-line measurement record,
`§0 "scope … (settled on 2026-08-20)"` is ledger). **Read and decide.**
When it has a date but is ledger, **write `この章は台帳である`** (this chapter is ledger).

□ **False negatives are not covered.** It can only catch the side "has a date but is ledger";
  **"journal with no date" has no control at all** (2026-09-03. Independent review).
  This rule does not require "write a date in a journal". **It guards one side only.**

### Write scope by how it acts, not by the name of a mechanism

**A family "groups by how it acts", so write `scope` by how it acts too.**
Written by the name of a mechanism, **it cannot be applied when the same way of acting appears in another domain.**
(2026-09-02. The 3rd round of independent review showed it with a real case)

```
I-18  "judging absence as 0"      **the shape of a defect** → crosses over when the domain changes
I-11  "exception in a hook"       **the name of a mechanism** → does not cross
```

In domain A (review collection), "✓ done while the panel is dead" **acts the same as I-11**, but
**it is not an exception in a hook**, so it could not be applied.

**Writing at that time "it cannot be judged from the records" was wrong.** (pointed out by the user)
**The cause is known** —— the panel died and it was recorded as success.
What was not known was **that no family applied**, and **I had written something else in its place**.

**And in the same turn I wrote this section, I did not fix I-11's `scope`.**
**I diagnosed it and, without fixing it, wrote "cannot be judged".**
→ I rewrote `scope` as "**a place that can fail × the fact of failing is not kept, and it is recorded as passed or succeeded**",
and attributed ② to I-11.

**When you write a rule, fix the violations on the spot.** Writing alone lets the next reader fall into the same hole.

**Whether a family can cross domains is decided by how `scope` is written.**
"It crossed domains" is the basis of this ledger (`docs/10`), so here write it by how it acts.

### Stop review rounds by "does it make a claim in the handoff letter false"

**On 2026-09-13, two parties asked the same thing on the same day** —— "where do we stop the review rounds".
**Neither had a criterion.** Searching the whole tree for `巡を止める` `止める基準` `何巡`
`読みを終える` `指摘が0` gave **0 hits for all** (only `巡目` had 11).

**It does not stop by count. Measured:**

```
skill side  the number of ★ (strong findings) in **all 18** codereview→skill letters of that day
            1 / 0 / 0 / 2 / 1 / 1 / 1 / **5** / 3 / **5** / 1 / 3 / **4** / 3 / 3 / 2 / 2 / **4**
            → **it does not converge.** And **the ★4 at 19:11 came after being told "that is correct"
              at 18:16** (**the reviewer itself changed direction**)
qm side     `#94` 3→3→3→2 ／ `#96` 2→1→**4**→2 → **likewise does not converge**
```

→ **"Until ★ reaches 0" never stops.** Because ★ comes after green.

#### The scale

```
**Does that finding make a claim written in the handoff letter "false"**
  makes it false         → **one more round** (landing it would put a lie into the tree)
  does not make it false → **land, and make it an item for the next branch** ("could be better" can wait)
```

**Do not split by "is it about the main subject".** The main subject needs judgment, and **is the entrance to the family of choosing the denominator by judgment**
(the same day, qm tried to cut with the idea "send the tools of the tools to another PR", and **nearly dropped the finding that
of 119 historical merges, 21 merges (111 paths counted with repeats) were outside the guard**).
**"Does it make it false" can point at a sentence written in the letter**, so two parties can check it.

**Real cases from the same day (3 applied on the skill side; 1 of them was judged wrong):**

```
"`env` is a shelf with no exit"                 makes `_why`'s "**the roster only shrinks**" false → **one more round was right**
"the collector does not distort — drifted"      **the check's name itself is false** → **really one more round. Sending it to the next branch was wrong**
"show strictness even when green"               the letter's claims do not become false (could be better) → **the next branch is fine**
```

#### The hole in this scale

**If no claim is written in the letter, no sentence can become false.** → It creates an incentive: **the vaguer you write, the sooner it ends**.
**This is another entrance to the family "choosing the denominator by judgment".**

**How to close it**: letters already must write "what was run / what was not run", so
**make a letter red when that part has no number at all** (the side a machine can do). **Not put in yet.**

#### Do not leave the stopping point to the other party

**The skill side's actual criterion was "when codereview says `partial:false` and 'there is no reason to stop'".**
**It had no scale of its own, and left the stopping point to the other party.**
**If both do that, both wait for the other and it never stops.**

### If you check a document, do not write it as "is the word there"

As in ② above, checking documents is fine. **But limit how it is written.**

```
① Re-measure from the implementation or the canonical source, and match it against the document's claim
② Match both sides (output what is written on only one side)
If neither can be written, **do not make it a check. Drop it to an open item**
```

**"Is the word in the body" is neither ① nor ②.**
Even if the whole section is rewritten, it passes as long as the word remains. Family I-13 (the check asserts nothing).

**Measured (2026-09-01).** The contract tests had **20** word-presence checks.

```
docs/11        手筋 / 手筋は機構ではない / 多対一 / 条にならない       4
docs/12        機構を足すときの手順 / 既存の族に当たるか、先に探す /
               両方に書く / 検査を足す / 新しい族名を作る /
               incident-map.md / 2度目を踏んだら族にする              7
docs/14        測る者と、書く者を分ける / この測定は非対称である /
               走らせる前に決める / 中身を見ずに /
               11_topology を編集しない                              5
others         ID は括弧の外 / 族の候補 / 手順の書き込み先 /
               §1.8 が族の台帳を名乗っている                          4
```

**All 20 were removed.** What they were supposed to guard already had strong checks on the canonical source's side.

```
両方に書く      → `cross()` reports one-sided links as 0
既存の族に…     → checks that a candidate has `searched` (the range searched)
族の台帳        → if the section disappears `_reg` becomes empty, and **the row-count check fails**
```

**At the same time, the `claims` and `counts` fields of `claims.json` were abolished.**
`counts` registered 2 formulas to measure, but **there was not a single tool that ran them** ——
and yet they appeared in the generated `claims.md`, so **to readers they looked like they worked**.

The 4 scattered "the file exists" checks were also replaced by **one check that walks the register and looks at
all 7**. Before, only 4 of the 7 were looked at, and **nobody would have noticed the other 3
losing their paths**.

---

## Making a new skill

```bash
node scripts/new_skill.mts <output directory> --name <name> --description "<when to use it>"
```

It unpacks the template and runs the checker on it right away. **Rule violations show up right after making it.**
If it has executable code, `--runtime` also adds a template of `runtime.json`.

To make it by hand, copy `templates/skill/SKILL.md.tpl` to `SKILL.md`.

---

## Declare where it goes out — `EGRESS_UNDECLARED` / `EGRESS_UNDECLARED_HOST` / `EGRESS_STALE` / `EGRESS_UNPROVABLE`

The boundary is not "read or write" but **whether the effect stays in the sandbox**.
If free reading has one outward path, taking things out is possible.

Write it in the frontmatter of `SKILL.md`.

```yaml
egress: none            # does not go out
egress:
  - www.google.com      # add what it is used for
```

**Do not read what is not written as "does not go out".** The same as not reading what was not measured as 0.
If it does not go out, write `none` explicitly.

The check matches it against the implementation.

```
no declaration                     EGRESS_UNDECLARED        FAIL
in the implementation, not declared   EGRESS_UNDECLARED_HOST   FAIL
declared, not in the implementation   EGRESS_STALE             WARN  permission is opened too wide
destination is not a literal       EGRESS_UNPROVABLE        WARN  coverage cannot be proved
```

The last one is the point. When the destination is a variable, as in `page.goto(url)`, **whether the declaration
covers it cannot be checked by machine**. An external collection job had 5 such places.

> A declaration alone protects nothing. **It works only when the harness denies by default.**

Until then this declaration is a list of requests to hand to the harness, not enforcement.

## Declare the purpose and the goals — `NO_PURPOSE` / `NO_TARGET` / `NO_CONSTRAINT` / `CONSTRAINT_INCOMPLETE` / `TARGET_UNMEASURED` / `TARGET_NO_DENOM` / `TARGET_NO_BASIS` / `TARGET_SILENT` / `TARGET_UNTRACED`

**The purpose is there from the start.** "Find the targets on a public listing site and collect their basic
information" — without this one sentence, deviation cannot even be defined.

What is empty at first is not the purpose but the **conditions for achieving it** (the `goals`), and they grow one by one with each accident.
Working in a sandbox and making the purpose concrete is improving a skill, and
**the work of finding the concrete detections is itself making the skill**.

```yaml
purpose: 公開の一覧のサイトで対象を見つけ、その基本情報を集める
goals:
  - clause: 対象を見つけ           # which phrase of purpose it guards
    detect: verifyIdentity          # which code catches it
    basis: docs/03 §2 の実測         # **from which observation this check was born**
    denom: 対象                     # how many times out of how many
    records_pass: false             # whether passes are recorded too
constraints:                        # things not derived from the goals
  - what: CAPTCHA / 429 / 403 の連発で停止
    source: docs/00 §7 (ToS)
```

**Even when empty, write `goals: []`.** Leaving it out cannot be told apart from "none yet".
The same as not reading what was not measured as 0.

`denom` is needed **because 0 firings can be read two ways**. Is there no problem,
or is the detector not running? Without a denominator they cannot be told apart.

`counted_by` is needed **because hand-written numbers actually were wrong**.
The ledger of an external collection job said "measured 3/21 browsers = 14%", but counting again by machine from the logs
gave **13/166 = 7.8%** (2026-08-15). It was a value from looking only at part of the time just after start,
and the report that it matched `docs/13`'s "about 15%" was a coincidence too.

**The ledger holds the way of counting, not the numbers.**

```
bad    denom: 3 times in 21 browsers    rots the moment it is written
good   denom: browser
       counted_by: scripts/ledger_counts.py
```

If there is nothing to count from, start **by keeping a record**. skill-ops only printed its own checks
and kept nothing, so no denominator could be made. We added a record of one line per run
so it can be counted with `--counts`. **Write the times it did not fire too** —
that becomes the denominator.

### Some fields may be cut by ts, others may not

A field has "from when it can be trusted", but **what decides that depends on the field.**

```
stamped     governed by the row's ts. Baked into the record at write time
            → an old row's value really is the product of an old instrument. **May be cut by ts**
generated   **governed by the generator's version.** Everything is recomputed at each generation
            → the row's ts is irrelevant. **Cutting by ts drops correct rows**
```

On 2026-08-14 a ts blade was put on `used` (generated). Copies taken after the fix
had the whole period computed correctly whatever the ts, yet **`used` was removed from rows with
an old ts**. Meant to err on the safe side, it was on the side of breaking data.

The distinction is not "derived or not". It is **what governs it**.
The harness outputs the classification in the meta row, so **it does not let a ts blade be put on a generated field**.

```
a generated field in field_valid_from → **fail as a settings error** (rc=1)
```

Then how is generated cut? **By version. Not by time.**

```
generated_valid_from {"used": 1}
  → "used may be trusted only in copies with meta_version 1 or above"
```

Holding it by time would need "when this copy was generated". The meta row does not have that, so
it would have to come from outside (the file name and so on), **confusing the row's ts with the copy's time**,
which reintroduces the very mistake just fixed.

**If the version governs, judge by the version. The copy holds its own answer.**

```
detector               the version of the detection method. Stop if mixed
generated_valid_from   the version where the generation method changed. Do not trust copies below it
```

Write honestly what stops and what does not.

```
added a generated field and forgot to write the lower bound of the version  → stops (test on the supplying side)
changed the generation method and forgot to raise the lower bound           → **does not stop (a person's judgment)**
```

To make the latter mechanical, the machine would need to know "the generation method changed", and
that means looking at the identity of the generator's code. **Too much.**

### The denominator must not depend on the harness

Because the location was decided only by an environment variable, **on cc nothing was left, silently**
(2026-08-15). Showing `✓ PASS` when it was "not measured" is the hardest form
to notice.

That collection job had the right form. The collector contained no output destination at all;
**the caller decides it with arguments and redirection.** So it is kept the same way
on cc and on qm.

```
bad    the skill decides by environment variable    disappears when the harness changes
bad    the skill has a default                      written somewhere unknown
good   **the caller decides**                       if none, do not write. **Say that it did not write**
```

### Count from structured data, not from the wording of logs

The first version of `ledger_counts.py` parsed logs with regular expressions. There are 2 problems.

```
if the wording changes, the numbers change
a detector whose "pass" does not appear in the log cannot give a denominator
```

That collection job kept the detector's results structured in `meta.json`, and **passes were
in it too** (`identity.status = "ok"`). For 2 days we kept saying "passes are not recorded", but
**we were looking in the wrong place.**

Some things cannot be obtained. `isPanelDead` is an event per browser and is not kept in the
per-collection file. **Write `counted_by: none` to state plainly that it cannot be obtained.**

`basis` is needed **because if facts and checks are not linked, the facts rot on their own**.
On 2026-08-14, `docs/13` stayed the opposite of the measurement for 2 days. The check kept working
normally, so nobody noticed. If they are linked, "which checks depend on this fact"
can be traced (`docs/08` §1b).

`constraints` are kept separate **because they are not things that may be loosened once achieved**.
Put in the same table as the goals, they would be read as "it went well, so we may loosen it".

Always write `source` for a constraint too. **For a constraint with no source, nobody can later judge
whether it may be loosened.** Whether it comes from the ToS or from a case's policy changes how it is handled.

Like `goals`, if there are no `constraints`, write `[]` explicitly.
Allowing only one of them to be left out means **the rule that "'left out' must not be confused with 'none yet'"
breaks one level down** (pointed out in review, 2026-08-14).

```
NO_PURPOSE          no purpose                                  FAIL
NO_TARGET           no goals (if empty, write [] explicitly)    FAIL
NO_CONSTRAINT       no constraints (if empty, write [])         FAIL
CONSTRAINT_INCOMPLETE  a constraint has no what / source        FAIL
TARGET_UNMEASURED   detect is not found in the implementation   FAIL
TARGET_NO_DENOM     no denominator                              FAIL
TARGET_NO_BASIS     no observation as its basis                 WARN
TARGET_SILENT       passes are not recorded                     WARN
TARGET_UNTRACED     tied to no phrase of purpose                WARN  candidate for splitting
```

The last one becomes **the signal to split**. If detections tied to no phrase of the purpose grow,
the skill has started carrying another job. **The machine gives the candidates and the basis,
and a person decides whether to split** — it is a bet on future reuse, so measurement gives no answer.

## Check the caller's arguments — `INVOKE_BAD_FLAG` / `INVOKE_MISSING` / `INVOKE_NONE`

Check that the side being called accepts the arguments CI and operations scripts pass.

```
node plugins/vicara/scripts/check_skill.mts --check-invocations .github/workflows
```

**The same idea as the correspondence of rules and checker (`--self-check`).** Find the places where
declaration and implementation drift, by machine instead of by people's memory.

It actually happened (2026-08-14). When `--harness` was renamed to `--platform`,
CI was not fixed, and **4 PRs were merged while the checker never started.**

```
INVOKE_BAD_FLAG   the tool does not know a long option the caller passes     FAIL
INVOKE_MISSING    the script being called does not exist                     FAIL
INVOKE_NONE       not one call was found, so nothing was checked             FAIL
```

**Do not go looking for the arguments' place from the skill's side.** The caller's place is received
as an argument. A skill is distributed alone, so it cannot assume the repository's structure.

### Do not share exit codes with the tools

The cause of this accident was not the flag name but **a collision of exit codes**.

```
0  pass
1  FAIL
3  WARN only
2  **the number argparse returns for an argument error. Do not use it for your own meaning**
```

Because 2 had been "WARN only", a failed start went through as a pass.
**Do not add numbers; give up the numbers the tools use.**

## Running the check

```bash
node plugins/vicara/scripts/check_skill.mts --all <skills_root>
node plugins/vicara/scripts/check_skill.mts --self-check          # look at the correspondence of rules and checker
```

Details of use, additions for each importing side, and how to give case-specific words a machine cannot tell apart are in
`docs/04`.

Run it in CI and pre-commit.

**Do not build it into a skill's run steps.** The checker is a development tool;
making it a run-time dependency of a skill violates, by itself, "Do not call other skills at run time" above.
