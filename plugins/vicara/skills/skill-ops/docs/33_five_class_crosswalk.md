# 33: **5 classes × 29 families, matched against each other** (2026-08-26)

## Why this is written

**`arXiv 2606.14589` (Wei Wu, 2026-06-12) has a classification into 5 classes.**
**We have a ledger of 29 family rows.**

```
theirs  a system where a **personal assistant agent** has run since March 2026. **22 incidents in 8 weeks**
ours    practice **since 2026-08-12**. **455 stops** (as of 2026-08-26)
```

**The shapes of the two systems are much alike.** Matching them is worth doing.

**This is the same shape as what qm did with Hermes** ——
**holding our ledger up against a third party's classification.**

---

## 0. **The range checked** (written first)

```
What was read        **the `abs` page only** (2026-08-26)
                     **the body, the appendices and the published defense framework were not looked at**
Source of 5 classes  **one sentence in the abstract** (fetched with `WebFetch`; verbatim)

  "We derive a five-class, mechanism-oriented taxonomy:
    (A) environment and platform quirks,
    (B) design-assumption mismatches,
    (C) error swallowing and dilution,
    (D) chained hallucination and fabrication,
    (E) operational omission and forensic blind spots."
```

**The 5 classes have no names. They are referred to by the letters A–E.**

**The mapping below is the skill's interpretation.**

```
**The renderings on the right follow the abstract's words literally**
  (A) environment and platform quirks     → quirks of the environment and the runtime
  (B) design-assumption mismatches        → mismatches in design assumptions
  ...
**"design" is the paper's word; it is not a claim on our side about anyone's design.**

**And the mapping itself has not been checked.**
  **the body was not read** / **the author was not asked**
  → **we cannot say "their (B) is the same as our T-8". Only that they look alike**
```

**This caveat is placed right before the table.** The table lists **candidate** correspondences, not settled ones.

---

## 1. Correspondence table

| Their class | Our families (こちらの族) |
| --- | --- |
| **(A)** quirks of the environment and the runtime | **I-16** passes only locally / **K-27** version drift / **K-30** something started is left running and never stops / **I-22** a written word is replaced by a synonym in another language |
| **(B)** mismatches in design assumptions | **T-8** putting the cause outside yourself without looking for the side that refutes it / **I-12** drift between declaration and implementation / **T-4** reading an unsettled value as a settled one |
| **(C)** swallowing and dilution of errors | **I-11** passes even when it fails / **I-18** drifts toward the lenient side / **I-23** the stage that passed is not in the ledger / **I-15** reading a failed base as an effect |
| **(D)** chained hallucination and fabrication | **T-1** squeezing something out / **T-7** degradation of the message / **T-10** mixed-in provenance / **T-2 / T-3** false claim of completeness |
| **(E)** operational omission and blind spots in after-the-fact tracing | **I-13** the check asserts nothing / **I-23** (again) / **I-24** reading the table in place of its contents / **I-25** reporting the measurer's error as an error of the measured |

**Of the 29 families, 18 fit one of the 5 classes** (the real count, duplicates removed. **Recounted**).

```
**The 11 families not in the table**
  T-3 / T-5 / T-6 / T-9 / I-14 / I-17 / I-19 / I-20 / I-21 / K-28 / K-29

of these, **T-5 / T-6 / K-28 are multi-body families** (written in §3)
the rest **could not be placed within the range of the abstract**. **Reading the body would move them**
```

**I once wrote "20 families". That was wrong.** I had counted the **total of entries** in the table
(`T-2` and `T-3` were written together). **A mechanism stopped me and I recounted.**

---

## 2. **What they have and we do not**

### 2.1 **`fail-plausible` —— a failure becomes a "story"**

**The abstract puts this word at its center.**

> a failure turns into a "**fluent, plausible story**" and reaches the user
> (fluent, plausible narrative delivered to the user)

```
we have        **T-1 squeezing something out** (making up 1 item where there is none)
               **T-2 false claim of completeness** (saying "all" from cut output)
we do not have **the very phrasing "it becomes a story"**
```

**What is the difference?**

```
our families name **the shape of each individual error**
their term names **how the error looks when it reaches the user**
→ **different faces of the same event**
```

**It is worth taking up.** In particular, "**how it looks at the moment it reaches the user**"
is an axis our ledger does not have.

### 2.2 **"Dilution"**

```
our **I-11 passes even when it fails** corresponds to "**swallowing**"
**there is no family corresponding to "dilution"**
```

**Dilution = the signal grows weaker each time it crosses a layer.** It does not vanish; it thins out.
**We only have names for the "vanishing" side.**

### 2.3 **"Lives long in the seams"**

> **the longest-lived failures were in the "seams", where no test runs**

```
we have        **I-16 passes only locally** / **I-13 the check asserts nothing**
we do not have **a name for the place called a "seam"**, nor **an axis of lifetime**
```

**We have no lifetime axis.** We only count "how many times it appeared".

---

## 3. **What we have and their 5 classes do not seem to**

**(Meaning: not found within the range of the abstract. It may be in the body.)**

```
**T-5 conformity** / **T-6 diffusion of responsibility**
  → families of **a setting with several bodies**. Theirs is a personal assistant; **the abstract says nothing multi-body**

**K-28 amplification of authority**
  → e.g. naming a body lifts the limits on its tools. **Specific to multi-body and delegation settings**

**I-17 what you choose yourself, you cannot break** / **I-20 self-sealing**
  → **the side that makes the check picks a shape lenient to itself**. Close to their (E), but not the same

**I-25 reporting the measurer's error as an error of the measured**
  → close to (E) blind spots in after-the-fact tracing, but it names **an error of the measuring instrument itself**
  → **n=5 on 2026-08-26. 5 times in this one day**
```

**The multi-body families (T-5 / T-6 / K-28) are the part that is ours alone.**
**Theirs is 1 person + 1 agent; ours is 2 sessions + review-type bodies.**
**The difference in the shape of the systems shows up directly as a difference in families.**

---

## 4. **The weightiest agreement**

```
theirs  **about 70% of silent failures were found by human observation, not by automated tests**
ours    **the same error passed between 2 bodies 4 times** (2026-08-26)
        **what stopped it each time was "running it"**
        **目隠しの読み手（材料を狭めた体）は効いた** (the blind reader — a body given narrowed materials — worked)
```

**Two separate systems point at the same place.**

```
**there is a layer that automated tests (= mechanisms) do not reach**
**what fills it, for now, is human observation**
```

**And `RESEARCH.md` §4-3 had written this first, from the literature** ——
"**Adding more evaluators does not break the circle, because they all look at the same materials.**"

---

## 5. What can be done next (**not done yet**)

```
**① Read the body and the published defense framework**
   the abstract says it "publishes the post-mortems and the defense framework"
   → **they can be matched against our 17 mechanisms**

**② ～~Decide whether to add "it becomes a story" as a family axis~~ → **added on 2026-08-27** (`docs/24` §8.5)
   **not made a family** (our real cases are n=0). **Put down as an axis**
   by the user's decision, the reading "**accumulation and settling through repetition**" was noted alongside ——
   **it is not in the definition, but 3 of the 5 class-D cases had that shape**
   **condition for promotion**: when we have a setting with scheduled runs and real cases reach **n≥2**
   if added, either **one column in an existing family** (how it looks when it reaches the user)
   or **a new family**. **Not decided now**

**③ Count lifetimes**
   we only have "how many times it appeared"
   **"when it came in, and when it was closed" can be taken from git and the ledger**
```

**② and ③ cost nothing. ① requires reading the body.**


---

# 6. **Matching the defense framework** (2026-08-26)

**The paper publishes its deliverables.** `github.com/bisdom-cell/openclaw-model-bridge`.

> **I only read the README through a summarizer. The main code was not looked at.**
> **The correspondences below are also interpretation, not settled.**

## 6.1 The scale is in the same order of magnitude

| | Theirs | Ours |
| --- | --- | --- |
| Invariants / verdicts | **91 invariants** | **44 verdicts** |
| Checks | **839 checks** / unit tests **4,286** | **contract tests 815** |
| Meta-rules / families | **23 meta-rules** | **29 family rows** |
| Scanners | **14 MRD scanners** | **17 mechanisms** |

**Two systems that grew separately have arrived at the same order of magnitude.**

## 6.2 **3 things that say the same**

```
**Sunset Law** (MR-22 / principle #34 "reduce complexity before adding features")
  → **qm brought this in, and we made "name 1 retirement candidate before adding" a manner**
  → **the source was settled here**

**principle #28 "understand before fixing"** (avoid blind patches)
  → **our family T-8** (putting the cause outside yourself without looking for the side that refutes it) **itself**

**"mechanize, do not rely on memory"** (detect drift between declared state ↔ runtime)
  → **our "mechanisms remove possibilities / instructions shift probabilities"** (`docs/12`)
  → **family I-24** (reading the table in place of its contents) / **I-12** (drift between declaration and implementation)
```

## 6.3 **2 things that face the opposite way** (**this is the real finding**)

### **① FAIL-OPEN and FAIL-CLOSED**

```
theirs  **FAIL-OPEN contract** —— **if the engine raises an exception, verdict=pass**
ours    **`_fail_closed`** —— **if it fails, deny** (all 17 mechanisms. Fixed by contract tests)
```

**Our family I-11 "passes even when it fails" is, on their side, a contract.**

**This is not about which is right. They protect different surfaces.**

```
their governance tools put **not stopping the work** first
our mechanisms put **not producing a wrong deliverable** first
```

**And this difference has a measurable shape.**
**"What happens when it fails" is fixed by tests on both sides.**

### **② 変異させるか、させないか (to mutate or not)**

```
theirs  **MR-23 "audits only observe, no mutation"**
ours    **60 mutation tests** —— **turn a check red on purpose and confirm what it asserts**
```

**Mutation testing is the move that crushes our family I-13 "the check asserts nothing".**
**They forbid that move by a meta-rule.**

**Then how do they crush I-13?** **It could not be read from the README.**
**Reading the main code might tell.** **For now I write down that I do not know.**

## 6.4 Devices they have and we do not

```
**Circuit Breaker + Fallback**  opens after 5 consecutive failures. **Needed because there are 8 providers**
                                → we have 1 provider. **Not needed**
**SLO monitoring** (5 metrics)  latency p95 / tool success rate / degradation rate /
                                timeout rate / auto-recovery rate
                                → **we have no rates. Only counts in the ledger**
**Tool limits** "tools ≤12" "tool calls per task ≤2"
                                → **we have no limit** (the same hole as `docs/11`'s
                                  "② goal-based has no means")
**Incident Snapshots**          collects records automatically at an incident
                                → **we have only the ledger. Run records are gathered by hand**
```

**The "limit on tool calls" is exactly the stopping condition for ② goal-based
that we called "thin" in `docs/11`.** **They have it.**

## 6.5 The sentence that hit hardest

> **audits are regression engines, not prediction engines**
> **an audit is a tool for regression, not a tool for prediction**

**Our result for ④ (`docs/31`) says the same thing as this sentence.**

```
ours    demand met **56%** (tightened rules). **5 verdicts with a negative sign**
theirs  **prevented in advance 0/15 / stopped recurrence 13/15**
```

**"A mechanism stops the recurrence of a shape it has already seen. It does not prevent new shapes."**
**This came out in both systems.**


---

# 7. **Lifetimes counted** (2026-08-26. The tool is `latency.py`)

**For the paper's third finding, we had no axis.**

> **incident latency (13 hours to 60 days) tracks failure mechanism,
>  not code complexity —— the longest-lived failures lived in the seams
>  between components, where no test runs**

**We had only counted "how many times it appeared".**

## 7.1 **It is not the same quantity. Said so up front**

```
theirs  **an incident happens → until a person notices** (**13 hours–60 days**)
ours    **a mechanism goes in → until it first stops something** (**0–9 days**)
```

**The only thing in common is counting "the period during which it exists without firing".**

## 7.2 Measured (**as of 2026-08-26**. Current values from `latency.py`)

```
verdicts **43 kinds**
  **measured 22 kinds**  shortest **+0 days** / longest **+9 days** (`deny_recall`) / **median +1 day**
  **still at 0 firings: 21 kinds**
```

**Half fired on the day they went in or the next day.**
**"It worked on the day it was made" is not the exception but the median.**

## 7.3 **The 21 kinds with 0 firings are our candidates for "seams"**

```
`deny_blind` `deny_transcript` `deny_unreadable` `deny_unverified`
`deny_no_marker` `deny_fixit` `deny_foreign_material` `deny_need_second`
`deny_stale` `deny_relay_truncated` `deny_leading_task` `deny_merged_branch`
`deny_abs_path` `deny_abs_path_at_stop` `deny_foreign_script`
`deny_discard_uncommitted` `deny_mutation_running` `deny_self_merged`
`deny_unbacked_report` `deny_commit_on_trunk` `deny_vm_left`
```

**"0 firings" does not mean "not needed"** (family I-23. **What this ledger keeps saying**).
**Still, the place that corresponds to their "seams where no test runs" should be here.**

**Not investigated yet.** For each of the 21 kinds,
"**was there no opportunity, or did the mechanism not look**" has not been separated.
**Separating that is what arm S does** (`docs/30` §5.2).

## 7.4 **While counting, I walked into the renaming trap**

```
when I counted with the path narrowed to `plugins/vicara/hooks/`, **negative days came out**
  `deny_payload` **-4 days** / `deny_name` `deny_no_launch` etc. **-3 days**
cause  the **rename on 08-21** had cut that path's history
```

**It is the same trap as when the other side wrongly said "10 mechanisms at once on 08-21".**
**Our measurement fell into it on the same day, in the same shape.**

```
**the negative days reported the error themselves**
→ recounted without narrowing the path, **negatives became 0**
→ **put "fail if a negative appears" into the tool**
```

**Family T-2 (narrowing the range searched).** And **I could notice the number was off
because I knew that "firing before it went in" is impossible**.


---

# 8. **Applied in reverse —— their cases → our families** (2026-08-26)

**§1 went one way only** (our families → their classes). **That cannot say whether one "contains" the other.**
**I read the catalog of failure modes and applied it one case at a time.**

> **What I read was `ontology/docs/failure_modes_catalog.md` passed through a summarizer.**
> **The individual post-mortems (`ontology/docs/cases/*.md`) were not opened.**
> **What follows is judged only from the names and one-line descriptions.**

## 8.1 Class A (quirks of the environment and the runtime) —— **4 of 7**

| Their case | Our family (こちらの族) |
| --- | --- |
| **macOS has no `timeout` command** | **I-18 drifts toward the lenient side** (exactly `deny_missing_flag`) |
| with bash 3.2, the ERR trap of `set -e` does not propagate | **I-11 passes even when it fails** |
| macOS BSD awk falls over on multibyte | **I-16 passes only locally** |
| parsing CJK full-width variables (bash 3.2) | **I-22 replaced by a synonym in another language** (close) |
| **WhatsApp folds 8,131 characters into 2** | **none** |
| **with zsh `interactive_comments` OFF, `#` becomes `$1`** | **none** |
| **zsh glob expansion (outside quotes)** | **none** |

**Hole: there is no family for "differences of mode" in the runtime (shell modes, display wrapping).**

## 8.2 Class B (mismatches in design assumptions) —— **4 of 4**

```
chained fixes in preflight (misdiagnosis → 5 rounds → 4 layers of new complexity) → **T-8**
chain in ontology position parsing (1-line offset pollutes downstream)          → **T-7 / T-10**
Observer path (wrong place → registry silent for 5 days)                        → **I-23**
Dream map over budget (cache key sensitive to mtime)                            → **K-29** (close)
```

**The `preflight` case is the same shape we stepped on on 2026-08-24**
(overwrote `preflight.py` without reading it).

## 8.3 Class C (swallowing and dilution) —— **4 of 7** (**writing 3 was wrong. §11.3**)

| Their case | Our family (こちらの族) |
| --- | --- |
| governance counts only `status=="fail"` and drops `error` | **I-23 / I-19** |
| the watchdog itself goes silent (awk abort → no ALERT for 7 days) | **I-13** (+ same shape as our `verify-guard` going silent) |
| Dream quota blast radius (outage → 30+ calls → exhausted) | **K-29 loops and runaways** |
| KB evening fallback chain (429 invisible after 3 hops) | **T-7 degradation of the message** (**corrected on 2026-08-26**. §11.3) |
| **`set -e` regression in the rsync helper (`exit $rc` takes 20 scripts down with it)** | **none** (= **collateral damage**) |
| **amplification by automatic bulk edits (`import os` missing, injected into 8 scripts)** | **none** (= **the tool amplifies the error**) |
| KB deduplication (`str()` conversion + duplicate writes from 14 cron jobs) | **none** |

**There are 3 holes.** All have the shape "**one error spreads across layers or scripts**".

## 8.4 Class D (chained hallucination and fabrication) —— **5 of 5**

```
Dream self-referential hallucination (its own error log returns as input) → **T-7 / I-21**
PA alert pollution (`sessions.json` mixed in → wrong answer)               → **T-10 mixed-in provenance**
silent degradation of KB review (6 hide each other → forever true)         → **I-20 self-sealing**
**PA echo chamber (PA complies → user quotes it → circular amplification)** → **T-5 conformity**
fabricated project activity (injection → writes "v26 released")            → **T-1 squeezing something out**
```

### **Here, one of our earlier claims fell apart**

**In §3 I wrote "T-5 conformity is specific to multi-body settings and not found on their side". That is wrong.**

```
their **PA echo chamber** is exactly T-5
**"conformity" happens even between a person and 1 body.** It is not specific to multi-body settings
```

**Withdrawn.**

## 8.5 Class E (operational omission and blind spots afterwards) —— **6 of 8**

```
cron not registered (silent in 3 layers)                      → **I-23**
HEARTBEAT self-harm (latent 13h, all monitors OK)             → **I-13 / I-15**
finance syndication zombie (HTTP 200 but stopped)             → **T-4 / I-18**
edge of zombie detection (equality check misses 99%)          → **I-13**
**movespeed exFAT (`2>/dev/null` ×18 → silent for 6 days)**    → **I-18** (same shape as `deny_missing_flag`)
movespeed UID mismatch (fixed, still 100% → wrong fix)        → **T-8**
movespeed TCC sandbox (**60 days**, all 6 hypotheses wrong)   → **T-8 + class A**
WhatsApp silent death (Gateway 9h, 3 amplifiers lost at once) → **none** (closest is I-23)
```

---

# 9. **The answer —— it does not contain them. 4 holes**

```
applied **31 cases** (those listed in the catalog)
  **our families can name     23 (74%)**  ← **writing 22 was wrong. §11.3**
  **cannot  8**
```

**We cannot say "contains".**

## The holes split clearly by nature

```
**① differences of mode in the runtime** (3 cases)
   zsh modes / glob expansion / display wrapping
   → **we use only 1 runtime** (the families do not grow)

**② one error spreads across layers** (**2 cases**. Dilution was withdrawn → §11.3)
   **collateral damage** (the helper's `exit` kills 20 scripts)
   **amplification** (an automatic edit injects the same omission into 8 scripts)

**③ duplicated records** (1 case)
**④ part of the system dies and several outlets are lost at once** (1 case)
```

**～~② is the essential one. Our families name errors that happen at 1 point.~~**
**～~There is no family for "how it spreads".~~** → **Withdrawn in §11.3. There was a family for dilution.**

## And here too, "not ordinary"

```
we could name **5 of 5** of their class (D)
we could name only **4 of 7** of their class (A)
```

**The LLM-specific side (class D) is well covered by our families.**
**It is the environment quirks (class A) that are not covered.**

**The answer to "is the overlap just common mechanisms anyone would find quickly?" is the reverse.**
**It is the common side (environment quirks) that we lack.**


---

# 10. **Actually opened the post-mortems for hole ②** (2026-08-26)

**In §9 I listed 3 cases of "one error spreads across layers" as holes.**
**2 of them had post-mortems. 1 did not (only a one-line child incident).**

```
**present**  `kb_evening_fallback_quota_chain_case.md` (dilution)
             `rsync_helper_set_e_regression_case.md` (collateral damage)
**absent**   amplification by automatic bulk edits (`inject_level_4_to_aligned_jobs.py`, `import os` missing in 8)
             → **only one line in the catalog. Cannot be checked. Not made a family**
```

## 10.1 Dilution —— **there were 3 places that throw the body away**

```
root cause  **gemini HTTP 429 quota exhausted** (it was in the body)

layer 1 adapter→proxy   `except Exception as e: error_str = str(e)`
                        **does not call `e.read()`** → the body vanishes and becomes "HTTP 502"
layer 2 proxy→client    `f"HTTP {e.code}: {e.reason}"` → **throws the body away once more**
layer 3 client→alert    `[SYSTEM_ALERT] kb_evening 失敗 原因: HTTP 502: Bad Gateway`

**latent 2 days** (04-14 22:00 → 04-15 23:53)
how noticed   **not by the alert.** a different screen (`proxy_stats`)
              showed **a 45% error rate for the whole day**
the fix       put in one `compose_backend_error_str()`, take the body with `e.read()`
              **21 unit tests**
invariant     **INV-OBSERVABILITY-001**
              `llm-error-chain-is-transparent-across-proxy-and-client`
              "**the cause must not be lost when error information passes through an intermediate layer**"
```

## 10.2 Collateral damage —— **an implicit contract broken by honesty**

```
trigger  the helper's `exit 0` → **`exit "$EXIT_CODE"`**
         the author's intent: "the helper should report its state honestly"
         → **broke the implicit contract of the 20 callers (`exit 0` under `set -eo pipefail`)**

ripple   helper non-zero → Step 7 of `run_freight.sh` fails
         → **exits at once** under `set -eo pipefail`
         → **Steps 8-10 never run**
         → **`last_run.json` was already written at Step 5**
         → **outwardly "ran normally"**

**latent 3 days** (05-04 → 05-07)
how noticed   **the user ran `preflight_check.sh --full`
              and reported "the `deep_dive` field is missing"**
the fix       back to `exit 0`; **keep fail-loud with a stderr warning + JSONL + a 24h watchdog**
new rule      **"a fix to the helper includes the behavioral contract of every caller in what is verified"**
              **53 tests** (real subprocesses run through callers with `set -e`)
```

---

# 11. **The reading was half right and half wrong**

## 11.1 Right —— **layers and time are needed**

```
dilution           3 layers  **latent 2 days**
collateral damage  2 layers (helper → 20 callers)  **latent 3 days**
```

**In both, a person found it in passing during other work, not a mechanism.**
**It is a real case of the paper's "about 70% of silent failures were found by people reading the product as users".**

## 11.3 **Withdrawal —— "dilution does not occur in our setting" was wrong** (a mechanism stopped me)

**In §9 I listed dilution as a hole, and in §13 wrote "we have only 1 layer. It does not occur in our setting".**
**Both are wrong.**

### How the error was made

```
looked at the **7 hits** of `grep … | head -20` and judged "few places cut things"
→ **counted without cutting: 48**
→ **`hearsay-guard` stopped it.** (`deny_truncated_claim` —— family T-2)
```

**I stepped on family T-2 "claiming completeness from cut output" while writing judgments about families.**

### What the recount turned up

```
**`peer-guard.py:878-897` had a record of a dilution we ourselves stepped on**

  measured (**2026-08-21**): the judgments handed to the matching body were **cut with `[:70]`**
                             **10 of 19**
  who noticed                **the matching body** ("6 are cut off midway")
  redone                     difference **0**
  the record's words         "**without the mechanism, we would have used the result clustered while still cut**"

mechanism  **`deny_relay_truncated`** (article 9, P12)
           the verdict **looks at the tail** —— is the last TAIL_N characters of the text in what is handed over
           summarize and the tail vanishes. Hand it over whole and it is always there
family     **T-7 degradation of the message**
```

### Same shape as theirs

```
theirs  adapter → proxy → client. **the body is thrown away at each hop**
        the cause "gemini 429 quota exhausted" → shortened to "HTTP 502"

ours    judging body → matching body. **cut with `[:70]` and handed over**
        the judgment itself → shortened to its first 70 characters

**in both, "the material gets shorter each time it crosses a layer"**
```

**The difference is that we stepped on it first and had already built a mechanism.**

```
our latency    **1 turn** (the matching body sent it back on the spot)
their latency  **2 days**
```

### The numbers corrected

```
nameable          **22 → 23 (74%)**
holes             **9 → 8**
contents of ②     **3 → 2** (collateral damage, amplification)
```

**§13's "dilution does not occur in our setting" is withdrawn.**

---

## 11.2 **Wrong —— what we lack was not "layers"**

**What the 2 cases share is not the number of layers.**

```
dilution           the alert says **"HTTP 502"**; the root cause is **"gemini 429 quota exhausted"**
collateral damage  `last_run.json` says **ran normally**; in fact **Steps 8-10 did not run**

→ **in both, the record is not "absent". It is there, and says something else**
```

**Our I-23 is "the stage that passed is not in the ledger" = absence.**
**This is "it is there but says something else" = mis-presence. It was a different family.**

---

# 12. **We had the same hole** (measured. 2026-08-26)

**Now that the family's shape was known, I applied it to our code.**

```
`ci_local.mts --fast`  **narrows mutation to the diff**
stamp `ci-local.json` `{"key":…, "ok":true, "落ちた":0, "段":21, **"fast":true**}`
`push-guard.mts:726`  `if (st === null || !eqStr(pyGet(st, "key"), key) || falsy(pyGet(st, "ok"))) {`
                      → **does not look at `fast`**

→ **a stamp from a narrowed run lets a push through as if it were a stamp from a full run**
→ **the material is already recorded. The reading side just does not look**
```

**We have already stepped on 1 real harm.**

```
2026-08-24  a date added to a mutation target (the T-1 row) made the target rot
            **`--fast` narrows to the diff, so it missed this**
            the stamp stayed `ok`. **It only showed when run in full**
```

**Same shape as their `last_run.json`.**

## 12.1 Treatment —— **just count. Do not stop**

```python
if _st is not None and _st.get("key") == _key and _st.get("ok") \
        and _st.get("fast"):
    record(d, "push_fast_stamp", {"branch": branch, "段": _st.get("段"), "at": _st.get("at")})
```

**The reason for not stopping is the same as for `dispatch`'s broken judge.**
**Stopping would cost 5–6 minutes on every push. First, count how often it happens.**

```
`push_checked` so far  **56** (how many were narrowed stamps **cannot be traced back**; the stamp is overwritten)
`push_fast_stamp`      **counting starts from 0**
```

---

# 13. Summary

```
**added 1 family  I-26 a record of a partial run looks like a record of a full run**
                  n=3 (ours 1, theirs 2). Mechanism **△** (count only)

**what was not added**
  **～~dilution~~**  → **withdrawn (§11.3). It occurs in our setting, and there were a family and a mechanism**
                (T-7 degradation of the message / `deny_relay_truncated` / 1 measured case on 2026-08-21)
  **amplification** (an automatic edit spreads the same error)  → **no post-mortem. Cannot be checked**

**what happened for the first time this round**
  **an outside case pointed to a hole in our mechanisms** (I-26)
  → this is the first time the family catalog **did not grow only from what we stepped on ourselves**

**what was stepped on this round**
  **T-2 claiming completeness from cut output** —— stepped on while writing judgments about families
  "few places cut things" from 7 hits of `grep | head -20` → **counted without cutting: 48**
  **`hearsay-guard` stopped it.** Without the stop, dilution would have gone out as a hole
```
