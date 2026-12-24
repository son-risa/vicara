# 30: **Sorting the 44 verdicts by "can the family's occurrence be extracted"** (2026-08-25)

## Why this is written

`docs/27` to `docs/29` measured ④ (was it actually hit). But they do **not reach
⑤ (contribution)**. The reason they fall short comes down to one thing.

```
                         mechanism ran    did not run
family's shape appeared  **413** ✓        **unknown** ← this cell is empty
shape did not appear     false positive   the rest
```

**The denominator in the top right cannot be built**, because "a family appeared" cannot be told apart from the records.

```
Us (08-24)         "write and read back later" pairs **4,193** → **82% false alarms**
The other (08-24)  built rules, **692 hits** → **precision near zero**
```

**But exactly one case succeeded.**

```
Family I-18 「在らない旗を既定値で覆う」 ("covering a flag that is not there with a default")
  **15,675** distinct commands scanned in full → **16** real calls → **5** that cover
```

**The difference is what material the mechanism bases its verdict on.**

---

## 1. The axis —— **where the material for the verdict is**

```
**綴り (spelling)**              decided by the command text and body alone
                                 → sits in the records as is
**走行の中 (inside the run)**    written, run or launched in that turn
                                 → **can be rebuilt** from the tool calls
**別の場所に在る (elsewhere)**   not in the records, but **remains somewhere else**
**取れない (cannot be taken)**   what was running, or what had been declared, at that moment
```

## 2. Results

```
綴り (spelling)               **13 kinds (29%)**
走行の中 (inside the run)     **10 kinds (22%)**
別の場所に在る (elsewhere)    **11 kinds (25%)**
取れない (cannot be taken)    **10 kinds (22%)**

  **Fillable: 34 / 44 (77%)**
```

**Tool**: `plugins/vicara/evals/detectability.py`
**If a verdict name is missing from the table, it fails with rc=2** (the same promise as `tally5.py`.
Gathering into a default would **sort a new mechanism silently**).

## 3. **別の場所に在る (elsewhere) was first put under 取れない (cannot be taken). That was wrong**

Recounted after **the user's remark** ("it may actually exist in git").

```
`git reflog`     **1,073 entries, back to the first version on 08-12** ← **covers the whole era before the mechanisms**
PR history       **208** (with creation and merge times)
CI runs          **520** (all of them via the API; the **400 from `gh run list` was a display limit**)
Past test counts countable at any commit with `git ls-tree` (8 on 08-17)
Letters          **114**
```

**The first sorting said 52%. Measured, it became 77%.**

**A variant of family I-24** —— **I had assumed "the records" meant only `<記録置き場>`.**

## 4. The 10 kinds that truly cannot be taken share a character

```
What is running        VM / CI stamp / mutation / measurement       **4 kinds**
Gatekeeper verdicts    verdict file, freshness, body count, launches **4 kinds**
Declarations           `track.md`                                    **1 kind**
Uncommitted diff                                                     **1 kind**
```

**The records keep only "what was done". "What was there" disappears.**

---

## 5. What to add

### 5.1 Keep "the material for the verdict" in the ledger

```
Now   **the verdict only** (`deny_push_ci_running`)
Add   **the values the verdict looked at** too (`running: 3`)
```

Part of this is already done (`push_ok_after_runs` keeps `running`).
**Bring the records of what was let through (`*_ok`) in line, "with material".**

### 5.2 **The arm that watches silently (arm S)** —— this is the main one

**`dispatch.mts` (`dispatch.py` until 2026-11-07) is the single wiring point.** All 9 kinds of events pass through it.

```
`MAYNAE_OBSERVE=1`
  → run every mechanism, and **leave `would_deny_*` instead of stopping**
  → **a change to 1 file. Not one line of the 17 bodies is touched**
```

```
Arm A  drop the mechanisms             → **nothing can be measured** (the current control)
Arm S  **mechanisms run but do not stop** → **family occurrences are counted as they are**
Arm B  the mechanisms stop
```

**Arm S is "arm A + an instrument".**
**The mechanism itself becomes the extractor, so the need to build spelling rules goes away.**

**The empty top right of the 2×2 is obtained directly under arm S, as "the number of occurrences".**

### 5.3 Re-applying to the past (cost 0)

```
Apply **綴り 13 + 走行の中 10 = 23 kinds** to the records of **08-12 to 08-17 (before the mechanisms)**
→ yields the occurrence counts for that era. **0 body launches**
```

---

## 6. **The other side's (qm's) verdict —— arm S is not a control** (2026-08-25)

**この章の本文は `docs/37a_detectability_log.md` に移した。**（2026-09-03。日誌と台帳を分けた） (The body of this chapter was moved there when the log and the ledger were separated.)

## 6. **Holes we are finding ourselves**

```
**Circularity**   arm S's "the family appeared" only means "**that mechanism would have fired**"
                  → a hole in the mechanism becomes a hole in the measurement as is (same as the note in `text3.py`)
                  → state plainly: **not used for scoring. It only counts occurrences**
**Independence**  even under arm S, the body **can know** the mechanisms are loaded
                  (look at `/hooks`, read the settings). The environment is not the same as arm A
**Latency**       arm S runs the hooks. **Latency alone can change behaviour**
**The 10 kinds that cannot be taken**  even under arm S, what was running at that moment
                                       **can only be recorded at that moment**
```

**§6 is the other side's verdict.** All three were adopted.

**Still unverified**

```
When `PER_GUARD_TIMEOUT` takes effect, the duration of tool calls changes
→ the content does not change, so it should not affect family occurrences, but this is **unverified**
```


---

## 8. **Built arm S** (2026-08-25)

**この章の本文は `docs/37a_detectability_log.md` に移した。**（2026-09-03。日誌と台帳を分けた） (The body of this chapter was moved there when the log and the ledger were separated.)

## 9. **The broken verdict tool had left no trace** (2026-08-25; pointed out by qm)

**この章の本文は `docs/37a_detectability_log.md` に移した。**（2026-09-03。日誌と台帳を分けた） (The body of this chapter was moved there when the log and the ledger were separated.)
