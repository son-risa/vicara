---
name: ratchet-tools
description: >-
  Tools that check whether a skill is in a distributable state (binaries mixed in, leftover personal information or
  case-specific names, references in SKILL.md that do not match the files), confirm that analysis passes on every declared
  runtime, and import usage logs and aggregate them weekly.
  Use when adding or revising a skill, before taking one to another environment, when adding a runtime,
  and when you want to measure usage.
  **The rules and know-how documents belong to `skill-ops`. This skill holds only the tools.**
egress: none   # nothing leaves; reads only local skills and usage records
purpose: measure skills and check that they are in a distributable state
goals:
  # **Every one of these detections came from a real accident on 2026-08-13 to 14.** None is a hypothesis.
  # **Moved here from `skill-ops` on 2026-09-15 (②2b)** — the tools came here, so the declarations came too.
  # **If the declarations stay while the tools leave, `counted_by` stops working.**
  - clause: measure skills
    detect: dropped          # do not silently drop unknown fields
    basis: on 2026-08-13 a rename to turn_outcome silently dropped a field, and the judgment went unperformed
    counted_by: scripts/check_skill.mts --counts   # **do not write numbers by hand**
    denom: field
    records_pass: true       # appears in the check line every time
  - clause: measure skills
    detect: validate         # close the third state of "measured and null"
    basis: on 2026-08-13 a third state of "measured and null" appeared in 3 judgments
    counted_by: scripts/check_skill.mts --counts   # **do not write numbers by hand**
    denom: judgment
    records_pass: true       # appears in the check line every time
  - clause: measure skills
    detect: field_valid_from # leave out rows outside the period in which the value can be trusted
    basis: on 2026-08-14 `via` was a fixed value exec before it was introduced, and did not reflect reality
    counted_by: scripts/check_skill.mts --counts   # **do not write numbers by hand**
    denom: row
    records_pass: true       # appears in the check line every time (with the count of out-of-scope rows)
  - clause: check that they are in a distributable state
    detect: judgements_expected  # whether the declared judgments were performed
    basis: on 2026-08-14 breaking the snapshot support only gave 0/6 and stayed PASS
    counted_by: scripts/check_skill.mts --counts   # **do not write numbers by hand**
    denom: runtime
    records_pass: true       # prints PASS every time
  - clause: check that they are in a distributable state
    detect: self_check       # whether the mapping between rules and checker is intact
    basis: items written only in the rules with no check, and items checked with no rule, actually existed
    counted_by: scripts/check_skill.mts --counts   # **do not write numbers by hand**
    denom: finding code
    records_pass: true       # prints the match every time
constraints:
  - what: do not archive automatically. A person always confirms
    source: a false negative deletes a skill in use
  - what: do not build automatic generation of improvement proposals until real data has accumulated
    source: the decision of 2026-08-13 (0bd2c70)
---

# ratchet-tools

**Tools that measure skills and check that they are in a distributable state.**
**The rules and know-how documents belong to `skill-ops`; the tools live here.**

Reply in the language the person writes in, not the language of tool output or notices.

## MUST DO FIRST (every time)

1. **After adding or revising a skill, check that it is distributable**
   ```
   node scripts/check_skill.mts --all <skills_root>
   node scripts/check_skill.mts --self-check     # check the mapping between rules and checker
   ```
2. **After adding a runtime, confirm that analysis passes on every one**
   ```
   node scripts/check_platforms.mts
   ```

## Tools

| Tool | Role |
|---|---|
| `scripts/check_skill.mts` | **Distributability check** (binaries, personal information, reference consistency). `--platform <name>` adds runtime-specific findings |
| `scripts/check_platforms.mts` | **Whether analysis passes on every declared runtime**. Checks by running through `analyze_weekly` |
| `scripts/analyze_weekly.mts` | **Weekly aggregation** (usage log → summary) |
| `scripts/import_usage.mts` | Imports usage records taken out of a runtime |
| `scripts/preflight.mts` | Before running, checks that the declared environment variables are all set |
| `scripts/check_prs.mts` | Finds PRs shown as "merged" that are not actually in main |

**The 6 that moved here in ②2b-2 (2026-09-16).** With this, `skill-ops` has 0 tools.

| Tool | What it does |
|---|---|
| `scripts/log_usage.mts` | **Appends to the self-reported log** (jsonl). Does not write without `SKILL_OPS_DATA`, but **prints one line saying it did not write** |
| `scripts/cc_logs.mts` | **Measures and extracts the records Claude Code leaves, per location** (survey / fields / extract / skills). **Measure "what is where" before the extractor** |
| `scripts/update_claude_md.mts` | Replaces the `SKILL_STATS` section of `CLAUDE.md` |
| `scripts/new_skill.mts` | **Expands the template and checks it on the spot** (uses `templates/skill/`, then runs `check_skill.mts`) |
| `scripts/adapters/claude_code.mts` | Converts Claude Code usage records to the `usage_log` format. **Also reports the items it cannot produce**. Reads `platform/claude-code.json` from **next to it** |
| `scripts/adapters/claude_code_sessions.mts` | [Claude Code only] Detailed extraction from session logs |

## Templates

| Location | Contents |
|---|---|
| `templates/skill/SKILL.md.tpl` | The template for a new skill. **Not stored under the name `SKILL.md`** (it would be picked up as a nested skill; `docs/00`) |
| `templates/weekly_report.md.tpl` | The weekly report template |
| `templates/scheduled_task.json` | The template for `scheduled_task` settings |

## Data

| Location | Contents |
|---|---|
| `platform/*.json` | **Properties per runtime** (`claude-code` / `qm`). **Kept as data. Do not write branches into the tools** |
| `schema/summary.schema.json` | **The shape of the analysis output**. A contract with the display side. `analyze_weekly` validates against it before writing |

## Exit codes of the checks

```
0  no WARN and no FAIL
1  there is a FAIL
2  argument error (**not a check result**)
3  WARN only
```

**Do not mix `2` with check results.** `tests/test_exit_codes.ts` fixes this contract.

## The rules and know-how are not here

**How to make skills, distribution hygiene, and the contract for executable skills: the `skill-ops` documents are the canonical source.**
**Do not point to them by path from the tools' side** (skills are distributed independently, so the path cannot be resolved).
