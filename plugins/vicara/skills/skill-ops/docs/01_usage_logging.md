# 01: Usage Logging

## jsonl schema

`$SKILL_OPS_DATA/usage.jsonl` (append-only):

```jsonl
{"ts":"2026-08-09T10:30:00Z","skill":"review-collector","trigger":"公開レビューからの評判収集","args_summary":"chain=チェーン店D,max=100","elapsed_sec":null,"outcome":"started"}
{"ts":"2026-08-09T10:35:12Z","skill":"review-collector","trigger":"公開レビューからの評判収集","args_summary":"chain=チェーン店D,max=100","elapsed_sec":312,"outcome":"completed","sub_docs_read":["00_ToS_compliance.md","04_performance.md"]}
```

## Fields

| Field | Required | Content |
|---|---|---|
| ts | ✓ | ISO 8601 UTC |
| skill | ✓ | Skill name |
| trigger | ✓ | Reason for the call (user utterance, keywords) |
| args_summary | | Summary of the main arguments |
| elapsed_sec | | Processing time (on completion only) |
| outcome | ✓ | started / completed / failed / partial |
| sub_docs_read | | List of the sub_md files loaded |
| notes | | Notes |

## How to append

At the top of each skill's SKILL.md:

```markdown
## MUST DO FIRST
1. `node $SKILL_OPS_DATA/log_usage.mts <skill_name> <trigger>` を実行
```

CC runs it through Bash → it is appended to the jsonl.

## Log on completion

When the work is complete:
```bash
node $SKILL_OPS_DATA/log_usage.mts <skill_name> --complete --elapsed <sec> --outcome completed
```

---

## Importing records taken out of the runtime

Apart from the self-reported log (`log_usage.mts`), there are records that the runtime itself emits.
**Do not put them into `usage.jsonl` as they are.**

Measured (2026-08-13): qm's usage-log has `ts` as a number in epoch milliseconds,
while the weekly analysis expects ISO strings. The moment it was put in, the whole analysis fell over.

```bash
node scripts/import_usage.mts <ダウンロードしたファイル> --platform qm --dry-run
node scripts/import_usage.mts <ダウンロードしたファイル> --platform qm
```

What the importer does.

```
Fix the format         epoch milliseconds → ISO 8601
Keep the granularity   outcome → turn_outcome   (it is not the skill's success or failure)
                       elapsed_ms as is         (not reduced to elapsed_sec)
Remove duplicates      rows with the same (session, turn, skill, ts) are not counted
                       taking out overlapping windows does not increase the count
Report                 items that are declared but not present
                       exactly 10000 rows may mean it was cut off at the limit
```

### Do not mix granularities

There are 2 things with the same name `outcome` and different meanings.

| Column | Meaning | Where it comes from |
|---|---|---|
| `outcome` | Success or failure of **that skill** | `log_usage.mts` (the skill's own report) |
| `turn_outcome` | Success or failure of **that turn** | The supply record (runtime) |

When a turn in which 14 skills were supplied fails, `turn_outcome` is a failure on all 14 rows.
Compute a per-skill failure rate from this, and **the more often a skill is supplied, the higher its failure rate looks.**
