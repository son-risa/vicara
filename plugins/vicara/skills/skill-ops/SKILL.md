---
name: skill-ops
description: >-
  A documents-only skill that holds the rules and know-how of skill operations in chapters people can read.
  Holds, as the canonical documents, how to make skills, distribution hygiene, the contract for executable skills,
  the patterns for consolidation, and the theory of the mechanisms.
  Read it when making a skill, when checking a rule, and when looking up past accidents and how they were handled.
  **The tools (checks, aggregation) belong to `ratchet-tools`. This skill holds only documents.**
  **Data that machines read, such as tables, has its canonical source in ratchet's `data/`; this skill refers to it.**
egress: none   # nothing leaves; holds only documents
purpose: hold the rules and know-how of skill operations as the canonical source, in a form people can read
# **On 2026-09-15 (②2b), all 5 goals of the tools moved to `ratchet-tools`.**
# The tools left, so the goals that `counted_by` works on left with them.
# **Write `[]` explicitly** — **an omission cannot be told apart from "not yet"** (the rule in `docs/00`).
# **A documents-only skill has no goals a machine can measure.**
# That is not a gap; it is **the consequence of holding no tools**.
goals: []
constraints:
  - what: do not archive automatically. A person always confirms
    source: docs/02. A false negative deletes a skill in use
  - what: do not build automatic generation of improvement proposals until real data has accumulated
    source: the decision of 2026-08-13 (0bd2c70)
  - what: **hold no tools.** Checks and aggregation both belong to `ratchet-tools`
    source: the migration of 2026-09-15 (②2b). **Do not keep documents and tools in the same place**
---

# Skill: skill-ops

Reply in the language the person writes in, not the language of tool output or notices. The documents under `docs/` are being moved to English (01, 02, 03, 04, 05, 06, 07, 08, 09, 13, 16, 23, 24, 25, 31, 33, 34, 36, 37, 38, 39, 40 and 41 so far). The pre-registrations (14, 15, 17–22, 26–30) stay in Japanese; the others are still in Japanese for now.

## MUST DO FIRST

**This skill holds only documents. Its required steps, too, are complete with "read".**
(2026-09-15, ②2b. **The tools moved to another skill, so that the required steps do not depend on another skill** —
 `CROSS_SKILL_IN_MUST` "make required steps self-contained")

1. **Confirm with the user what the meta-operation is for**
2. **What to check before distribution is written in `docs/04_distribution_hygiene.md`**
   — **the check itself is done by a tool outside this document** (no path is written; skills are distributed independently)


## The skill-authoring rules are not here

**Moved to the ratchet side on 2026-09-21 (R1-2).**

Because **the checker is a ratchet tool** (`check_skill --self-check`),
and **ratchet must be able to run without skill-ops**.

**It cannot be written in MUST DO FIRST** — **required steps must be self-contained** (`CROSS_SKILL_IN_MUST`).
**It was actually written there and stopped by the checker twice** (first with a path, `CROSS_SKILL_PATH`;
second as a note placed inside the section, `CROSS_SKILL_IN_MUST`).
**A section extends to the next heading. A note placed after it is still inside the same section.**

**Mentioning it is fine** (the rule text: "**mentioning** a related skill is fine. It does not break,
and it helps the user. **Only an execution dependency is prohibited**").
**But do not write the path.** The registry's `D-AUTH` holds it.

## 4-layer architecture

```
[Layer 1: record]   run log_usage.mts on each skill call
       ↓  append to $SKILL_OPS_DATA/usage.jsonl
[Layer 2: aggregate] run analyze_weekly.mts in a weekly scheduled_task
       ↓  generate $SKILL_OPS_DATA/summary.json
[Layer 3: show]     replace the relevant section of CLAUDE.md with update_claude_md.mts
       ↓  CC grasps the statistics through CLAUDE.md every turn
[Layer 4: improve]  dry-run generation of improvement candidates; low risk applied automatically, others approved by the user
```

The 4 layers above look at "how it is used". Separately, there is **an axis that looks at "whether it can be distributed"**.
Binaries mixed in, personal information, and reference mismatches happen regardless of usage,
so they are checked independently of the layers by `ratchet-tools`' distributability check (docs/04).

## Contents by chapter

Most `docs/` files in this table are in English (01–09, 13, 16, 23–25, 31, 33, 34 and 36–41). Still in Japanese are the theory documents 10, 11 and 12 and the pre-registrations (14, 15, 17–22, 26–30).

| File | Contents |
|---|---|
| **The skill-authoring rules** (registry `D-AUTH`) | **Each rule is listed with the checker's finding code. ★ Moved to the ratchet side on 2026-09-21. Get the path from the registry** |
| docs/01_usage_logging.md | The jsonl schema + how to use the append function |
| docs/02_metrics_thresholds.md | Thresholds for usage frequency, success rate, co-occurrence |
| docs/03_refactoring_playbook.md | The decision flow for splitting, merging, deleting |
| **docs/06_glossary.md** | **Terms. The difference between the general meaning and the meaning in this project** |
| **docs/07_operation_flow.md** | **Requirements of the operation flow. The cycle from work logs as the source, through creating, improving and splitting skills** |
| **docs/08_norms_and_mandates.md** | **Norms and rules. How to operate skills that cannot be obtained by measurement. The 3 classes experience / norm / rule, and how enforcement, retirement and audit differ for each** |
| **docs/04_distribution_hygiene.md** | **The conditions for a distributable skill. What must not go in + how to write + required checks** |
| **docs/05_executable_skills.md** | **Skills with executable code. The contract with the environment, verifying support, preflight** |
| docs/09_skill_types_and_coverage.md | **Unsettled; a memo.** 5 types (experience / norm / rule / choice / example), and what is supported now and what is blank. The mechanism of experience is **conversion, not accumulation** (3-5). **Not a rule** |
| docs/10_families_across_domains.md | **Unsettled; a memo.** Records of the same family appearing in two unrelated domains (collection / harness). **After-the-fact evidence for grouping by how they work. Not a rule** |
| **docs/11_topology.md** | **An organization of the theory.** Starting from the 5 types of skills: how to group families → how to turn experience (accident → family → enforcement point → invariant → mechanism) → reference tables (enforcement points E1–E6 / mechanisms M1–M7 / **tactics** P1–P27 / configurations T1–T7) → the list of unmeasured items → completion criteria. **A map for reading 09 and 10 straight through. Not a rule** |
| **docs/12_ratchet_elements.md** | **The specifics of the ratchet plugin.** Who is there (5 agents) / terms / classification of mechanisms / what the hooks contain (rules 1–10, forms 1–4) / side effects of isolation / what was not adopted. **The entrance to the implementation. Shorter than `README.md` (ratchet)** |
| **docs/13_evidence_map.md** | **Unsettled; in progress.** When and where the numbers supporting a claim first appeared. **An intermediate for the paper.** Session records disappear after 30 days by default, so **cite this, not the full logs. Not a rule** |
| **Pre-registrations (docs 14, 15, 17–22, 26–30)** | **Moved to son-risa/maynae-evals (private) on 2026-11-09**, together with the evaluation tools they were checked against (`evals/arms`) and the conformance checker. Records of experiments already run; the numbers in other documents still cite them by number ("`docs/27` §3"). **Not a rule** |
| **docs/16_handover_accounting.md** | **An accounting of which of the 37 handoff letters from qm were written back to the repo. With the denominator (how many were opened)** |
| **docs/23_consolidation_patterns.md** | **A dictionary of ways to consolidate. From the same-shaped remark the user made 12 times in 14 days ("can what has piled up be named and consolidated?"), organized into **10** axes. Every trigger is "what increased just before". Family **N-39 "what grew stays grown"**. 8 implemented / 3 not** |
| **docs/24_where_each_layer_works.md** | **What the LLM handles and what the mechanisms handle.** The 26 families split into "**14 that need stages / 12 that happen in one stage**", and the 16 mechanisms into "**7 spanning steps / 9 decided in one go**" (both full scans). **In a one-stage task, only 4 of the 14 mechanisms are in jurisdiction** (measured in control 3). **5 conditions for a task that needs stages**, and the order for designing tasks (**decide the family first**) |
| **docs/25_summary.md** | **Summary.** From 8 pre-registrations and 3 controls, separates **what can be said / what cannot / what we had been saying wrongly**. **Configuration does not improve things (15 runs) / presence or absence of mechanisms did not change deliverables in all 3 tasks (but none of the 3 had a structure where mechanisms work) / **the tools' ground truth was wrong 5 times, and all 4 found were found not by a mechanism but by a second observer** |
| **docs/37_detectability.md** | **Sorts 44 verdicts by "can the family's occurrence be extracted from the records".** The reason ⑤ (contribution) is out of reach is that "a family occurred" cannot be told. The axis is **where the material for the verdict is** — in the spelling 13 / in the run 10 / **somewhere else 11** / unobtainable 10. **34/44 (77%) can be filled.** **We first wrote 52%, which was wrong; the material was in `git reflog` (1,073), PRs (208), CI (520) and `git ls-tree`** (recounted after the user pointed it out). What to add: ① leave verdict material in the ledger ② **a silent observing arm (arm S)** — at one place in `dispatch.py`, "leave `would_deny_*` without stopping". **The mechanism itself becomes the extractor, and there is no need to write spelling rules** |
| **docs/38_git_ops_for_skill_work.md** | **git operations for skill-improvement tasks.** The order of review, local CI, Actions and PR, and how to fix the tools' rules. The harm is "a later gate runs without waiting for an earlier gate to finish" (the cost of redoing). The two-tier rule (light jobs for drafts, everything at ready) and the full count of gates it makes us fix. A measurement that the design stage was missing from promotion from family to tactic (8 of 10 recurred). Written on the qm side |
| **docs/39_design_first_flow.md** | **Design-first flow (a norm candidate, n=1).** For design-heavy work, gather requirements, constraints and design in an artifact before code, review independently, move it into the tools' docs and remove the scaffolding. 3 constraints (scale it to size, move and remove, an independent reader). qm's artifact was reviewed in stage 2 and moved |
| **docs/40_mutation_testing_elsewhere.md** | **A guide to taking mutation testing to work elsewhere.** What it measures is "whether a test claims anything". **Suited** = things that give a 1-bit verdict (gates, whether a patch applies, consistency); **not suited** = rendering and appearance. The minimal setup of 4 (a ledger of targets, applying inside a copy, a runner, the 2 checks "did the mutation land" and "did the targeted check go red"). **The shortening move = stop when the targeted check goes red** ("when a line appears" makes the verdict depend on ordering; 3 of 156 targets affected). Measured for the full mutation stage: **median 63 min (9 runs) → 38.2 min (5 runs) = 39% less**. **No band is given** (slowest vs slowest goes negative). **Early stopping does not protect against congestion** (spread 2.04× vs 2.14×). 6 pitfalls (target rot, equivalent mutations, targets eating each other in pairs, edits during a run, second-dependence, narrowing not selecting outside targets). Applications to dm's patch application and Bagisto customization |
| **docs/41_hook_coverage.md** | **Coverage of hook events is "the denominator of improvement".** Applying 3 yardsticks to one distribution (2.1.267) gives **33 / 25 / 10** events, and **the ledger refuted the narrow 2** (`SubagentStop` is in neither, yet 12,749 lines appear) → `strings` is an upper bound for "present" and a **lower bound** for "absent". **ratchet's wiring is 5, not 9** (4 of the 9 keys in `hooks.json` have 0 tools; **5 with tools = 5 in the ledger**, matching). Of 404,834 ledger lines, **the 2,647 stops (0.65%) are in only 3 events** → **the denominator of improvement is effectively 3**. **The 33 events fall only into E1–E6, and 0 into E7 (design point)** — environment events only fire after running starts, so **the 7 enforcement points were not derived from events**. **The enforcement points with 0 tools are E1, E4, E6 and E7**, 3 of which are substituted by the **surface text** of `PreToolUse` (where `N-106` applies). **"7 is enough (sufficient)" cannot be measured.** What could be measured is "**no axis is idle**" (`E1:7 E2:4 E3:8 E4:3 E5:7 E6:6 E7:1`; registry V30) and the above "the denominator is 3". The codex CLI (official docs) has **12** events, and **8 of the 9 keys overlap** — the 2 we want (`PermissionRequest`, `SubagentStart`) **exist in both environments**, but **are not used** |
| **docs/31_q4_results.md** | **The results of ④ in one piece (no adjustment).** 387 episodes, matched to records **387/387**, 0 agents launched. **The main result is "5 verdict kinds with a negative sign"** — the rules point opposite to the intent (`deny_over_bodies` live 14% / shifted 85%). **4 of them have the same cause** (the "after" window includes the very call that was stopped / reading `tool_use` but not `tool_result`). Met is 85% with the loose rule (**shifted also 76% = noise**), 56% tightened (shifted 38%). **The tool that worked hardest was "shifting"** — without the control we would have believed 85%. **No 4th attempt is written** (3 signs of post-hoc fitting). What ④ measures is **regression prevention, not prevention** |
| **docs/33_five_class_crosswalk.md** | **Matches the 5 classes of a paper (`arXiv 2606.14589`) against our 29 family rows.** **20 of the 29 families fit one of the 5 classes.** **What they have that we do not** — `fail-plausible` (a failure becomes "a fluent, plausible story") / "**dilution**" (not disappearing but thinning) / the place-name "**seam**" and the axis of **lifetime**. **What we have that they seem not to** — **multi-agent families** (T-5 conformity / T-6 diffusion of responsibility / K-28 amplification of authority) and **I-25**. **The difference in system shape shows up directly as the difference in families.** **Only the `abs` page was read** (32 is kept free for qm's registration) |
| **docs/34_external_hook_practices.md** | **Matches the 6 hook implementation points listed by an outside article against our 18.** **2 of the 6 were present, and 1 was added.** **Only ② "protect environment variables and secrets" was "needed but absent"** (searched the whole repository, 245 files, plus home settings: **0 places**) → `secret-guard.py`. **The article stops only writes; we also stop reads** — writes can be undone, but **a read puts the value into the conversation record and cannot be undone**. **③ is thicker than the article (8 kinds)** — the article splits by "what it breaks", we by "**when it breaks (the order of steps)**". **⑥ was once misreported as "absent"** (the search scope was only `hooks/*.py`; the mechanism stopped it with "write where you searched"). **①④⑤ are written up with reasons for not adding** — without separating "absent" from "not needed", why a cell is unfilled cannot be read |
| **docs/36_selection.md** | **What is needed when what can happen — a selection table of mechanisms.** **The question changed** (2026-08-29, the owner) — "can mechanisms replace a person's pushback" got its answer (**of the defects noticed, the mechanisms caught 1**), so it moves to **what to choose from a prepared set of mechanisms**. **The cost of stacking everything was measured** — of 73,534 ledger lines, **94.5% were stand-downs (not its turn)**, and 0.76% stops. **3 that never stopped (871 lines) run 19,248 times just to stand down.** **Defects come in 3 types** — **type A value defects** (the code is right, the written value is wrong; hooks and CI pass) / **type B premise defects** (the fact used as the base is wrong) / **type C side effects** (touched something unrelated). **The selection table is decided by the kind of work** — `peer-guard` (1,034 lines, 13 verdicts) **fired 31 times on the one day of review and 0 on other days**. **The dividing line is "was it matched against an independently made second standard"** (a positive control is one form of it). **No rates are given** — **the numerator (withdrawals) carries verbal marks and can be counted; the denominator (claims) carries none and cannot** (family I-23 shows up in the very way of measuring). **The template's target was not "text read all the time"** — what is read all the time is only **8 lines** of `MEMORY.md`, and the qm side is byte-identical to upstream. **There is nothing to cut.** What takes up space is the hooks' send-back text, paid **per event, not all the time** |
| **ratchet's evaluation tools (`arm_a_retro` / `poscontrol_hooks` / `inside_before_after` / `deny_series` / `latency`)** | **Moved to son-risa/maynae-evals (private) on 2026-11-09.** Tools that measure the mechanisms from the ledger and records (retrospective arm A, positive controls for verdicts, before/after for mechanisms from inside, stop counts as a dated series, days to first firing). **Numbers are not fixed in documents**; they are recounted there |

**Documents not carried over (left behind when moving to ratchet in stage 2, 2026-09-25)**

```
Left in      private-skills (a private archive), under ops/skill-ops/. **Not in the new ratchet repo**
7 journals   operation flow, families across domains, topology, evidence map, overview, selection, detectability journals
             (not ledgers. For what is true now, see data/*.json and data/*.md)
35           handling of personal information (decisions for the collection work). ★ The 2 generalizable ideas were cut out into candidates N-110 and N-111
42           a checklist for what goes outside. ★ Decide whether to bring it after cutting it out (TODO)
```


## Scripts

- `ratchet-tools`' appender for the self-reported log — appends jsonl
- `ratchet-tools`' weekly aggregator — weekly aggregation → summary.json
- `ratchet-tools`' [Claude Code only] session-log extractor — detailed extraction from session logs
- `ratchet-tools`' CLAUDE.md updater — updates the SKILL_STATS section of CLAUDE.md
- `ratchet-tools`' distributability check — **the distributability check** (binaries, personal information, reference consistency)
- **The tool that runs everything CI runs, locally before pushing, is on the ratchet side** (2026-09-08: moved in the 2nd migration step; the 5th dropped skill-ops' caller. The stages are defined in `ratchet.json` at the repo root)
  CI takes 5–6 minutes and keeps the user waiting each time it fails. On 2026-08-24 two runs failed,
  and **both could have been caught locally** (stale mutation targets / a fixed path in a document).
  `--fast` narrows mutation testing to the diff against `origin/main` (the same narrowing as CI for PRs).
  **Not the same as `ratchet-tools`' preflight** (that one looks at SKILL.md expansion and environment variables)
- `ratchet-tools`' record-measuring tool — **measures and extracts the records Claude Code leaves, per location**. survey / fields / extract / skills. Measure "what is where" before the extractor
  - `--platform <name>` reads `ratchet-tools`' runtime profile and adds that runtime's specific effects
  - `--self-check` checks the mapping between the rules of docs/00 and the checker's finding codes

ratchet's `evidence_map.mts` (moved from skill-ops on 2026-09-08; rewritten from .py on 2026-11-14) — **builds the table of numbers and their sources** (docs/13).
Mechanically picks from the archive when and where the numbers supporting a claim first appeared.
The location is passed with `--archive` or `SKILL_OPS_ARCHIVE` (**there is no default**).
- `ratchet-tools`' template expander — expands the template and checks it on the spot
- `ratchet-tools`' preflight — before running, checks that the declared environment variables are all set
- `ratchet-tools`' runtime check — **confirms that analysis passes on every declared runtime**.
  It uses synthetic data, so it needs neither network nor a runtime, and can run in CI
- `ratchet-tools`' runtime-profile test — **checks that a profile does not contradict
  itself**. `signalled: false` coexisted with a `declaration` of "reported in the meta line",
  and the reader wrongly output "the runtime does not report truncation"
  (2026-08-18, found when the other side pointed it out)
- The handoff tool (`handoff.mts`; `handoff.py` until 2026-11-16), its caller (`handoff_loader.mts`) and the tests that bind them **moved to the ratchet plugin** (2026-09-08, the 1st under the user's decision "ratchet things go to ratchet". The location and the environment variables it reads are in the README of ratchet's scripts).
  Handoff letters are read by ratchet's bell-guard, so the location was moved into the same package as the tool. Nothing is left in skill-ops. **Do not point by path under another skill** (skills are distributed independently; `CROSS_SKILL_PATH`).
- **The 8 tools for growing ratchet moved to ratchet on 2026-09-08** (`check_prereg_conformance` / `check_consolidation` / `fix_anchors` / `renumber_families` / `split_log` / `check_wiring` / `replay_transcripts` / `evidence_map`; under ratchet's `scripts`. **`check_prereg_conformance` and `replay_transcripts` moved on to son-risa/maynae-evals on 2026-11-09**. **SKILL.md does not point directly at another skill's scripts**, so no path is written. What each tool does is in the README on the ratchet side). What stays in skill-ops is only the tools that check skills and the tools for usage records
- `topology_data.mts` (ratchet side; moved from skill-ops on 2026-09-08, rewritten from `topology_data.py` on 2026-11-11. **SKILL.md does not point by path under another skill**, so no path is written) — **the only reader of the canonical wiring source (the canonical JSON on the ratchet side)**, and the generator of the md derived from it for people to read. **8 kinds** (the counts are matched by `確認:` in ratchet's README_ja.md (the Japanese version). **Hand-copied numbers go stale** — this line had gone stale at enforcement points 6 / candidates 14. **This `確認:` itself also counts as a way of checking**, so adding one check raises the expected value by one). **It holds not a single kind name** — `data/kinds.json` decides what exists, so adding a kind means adding one line to the roster, not fixing this tool (in future **agents** will go here). `doc_path()` is **the only entrance through which tests touch documents**; when changing numbering or titles, fix one line of `data/claims.json`. **`data/*.md` are generated. Do not write them by hand** (the same as `handoff.py` → `INDEX.md`). → `docs/11` / `docs/12`

- `ratchet-tools`' PR inspector — finds **PRs shown as "merged" that are not in main**.
  With the wrong base, GitHub shows MERGED but it never reaches main,
  and **main's tests still pass** (hit twice on 2026-08-18).
  It checks reachability with `git merge-base --is-ancestor`, not the display
- `ratchet-tools`' importer — imports usage records taken out of a runtime.
  Fixes the format, removes duplicates, and **reports the items it could not import**
- `ratchet-tools`' Claude Code adapter — converts usage records to the usage_log format.
  **Also reports the items it cannot produce**

**Automatic generation of improvement candidates is deliberately not built** (decided 2026-08-14).

The decision flow is in `docs/03_refactoring_playbook.md`. A tool that runs it automatically
is not built, for these reasons.

```
① the data needed for the decision does not exist yet
   a dead skill requires 4 consecutive weeks at 0. Observation of usage began on 2026-08-14.
   built now, the only thing to try it on would be synthetic data
② automation that rewrites a skill's contents has no confirmed effect
   skills written by people gave +16.2pt; skills written by models gave no improvement
   (SkillsBench, 2026). **Do not automate improving the contents**
③ automating structural changes is fine
   archive / split / merge are mechanical consequences of measurements, not rewrites
```

**If built, only ③.** Build it once 4 weeks of real data have accumulated, against that data.
Even then, output only proposals; a person applies them (via a PR, `docs/04`).

(The `確認:` for counts per kind is in ratchet's README_ja.md (the Japanese version). V20)

## Templates

**Moved to `ratchet-tools` in ②2b-2 (2026-09-16).**
**Do not point by path under another skill**, so only names are given here.

- `ratchet-tools`' skill template — the template for a new skill.
  **Not stored under the name `SKILL.md`** — it would be picked up as a nested skill (docs/00)
- `ratchet-tools`' weekly report template
- `ratchet-tools`' scheduled_task settings template

## When asked to look at usage

**Do not make the user download files or run scripts.**
The asked side (the agent holding this skill) completes it.

```
① does the runtime supply it?     if SKILL_USAGE_LOG is set, that is the supplied location
   ratchet-tools' weekly aggregator           no arguments needed
② no environment variable, but it is supplied   search with usage_log.supplied_path.glob in the runtime profile
   ratchet-tools' weekly aggregator --from <the path found> --platform <name>
③ logs are at hand (Claude Code)
   run `ratchet-tools`' Claude Code adapter into /tmp/u.jsonl
   ratchet-tools' weekly aggregator --from /tmp/u.jsonl --platform claude-code
④ there is a self-reported log
   set SKILL_OPS_DATA and run ratchet-tools' weekly aggregator
```

**The path of the supplied file changes every turn and disappears at the end of the turn.**
It cannot be written as a fixed value, so receiving it through the environment variable of ① is correct. ② is auxiliary.

**On every path, always report "the judgments that could not be performed".** Silently skipping
judgments that depend on unavailable items gets read as "no problem" (docs/00 / docs/02).

In particular, **with supply records only, `co-occurrence` and `dead skill` cannot be answered.**
On a runtime that supplies every skill every turn, the former is always 100% and the latter always 0.
`ratchet-tools`' weekly aggregator reports them as not performed, so **tell the user exactly that.**
Do not make up numbers.

For improvement decisions, `docs/03_refactoring_playbook.md`;
to make a new skill, **the skill-authoring rules** (registry `D-AUTH`; **on the ratchet side**) and
`ratchet-tools`' template expander.

## The output contract

The shape of the analysis output is defined by `ratchet-tools`' output schema. **It is a contract with the display side.**

```
Judgment results are held in Result form
  { status: "measured",     value: <result> }
  { status: "not_measured", reason: <reason>, missing: [<what is missing>] }
```

**Do not express a missing measurement by an absent key.** If absent, the rendering side decides on its own
"how not to show it", and usually draws 0. It actually happened once —
`if data['weak_skills']:` treated an unmeasured null and a 0-item [] the same way.

`ratchet-tools`' weekly aggregator validates against the contract before writing, and fails if it is broken.

## Differences between runtimes

The properties of each runtime are kept **as data** in `ratchet-tools`' runtime profiles.
Write `if platform == '...'` neither on the skill side nor on the checker side. It would need fixing every time one is added.

- runtime profile (`claude-code`)
- runtime profile (`qm`)

Each profile has 2 sections.

```
runtime     what it supplies (node / chromium / whether there is a screen), what it prohibits
usage_log   which items can be obtained, and **which cannot**
```

`unavailable` is the key point. A judgment that depends on an unobtainable item
does not silently become "not applicable"; it is **reported as not performed** (docs/00 / docs/02).

## Operating cycle

- **Daily (automatic)**: append jsonl on each skill run
- **Weekly (automatic)**: aggregate, generate the report, present improvement candidates (every Monday at 9:00, scheduled_task)
- **Monthly (semi-automatic)**: low-risk improvements applied automatically, medium-risk ones written up as proposals
- **Quarterly (by hand)**: review the overall structure

## Thresholds

| Event | Verdict | Action |
|---|---|---|
| 0 uses for 4 consecutive weeks | dead skill | propose moving to archive/ |
| co-occurrence > 80% (2 skills used together) | merge candidate | generate a proposal document |
| only a particular sub_md is loaded 90%+ of the time | split candidate | propose making the sub_md its own skill |
| failure rate > 30% | to improve | collect debug logs |
| load time > 5s | bloated | consider splitting |

## Related skills

- all other skills (the monitored)
