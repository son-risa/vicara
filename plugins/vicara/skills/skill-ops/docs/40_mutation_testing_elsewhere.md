# 40: **Taking mutation testing out to work elsewhere** (2026-09-09)

## Why this is written

**The user's request** (2026-09-09): "I want shortening mutation testing to target not only ratchet, but also to apply it to speeding up its use for **dm's patching**, and to refer to it as part of a general-purpose application to **tests of package customization and added code in Bagisto**."

This document rewrites **the facts measured inside ratchet** (cost, effect, pitfalls) into a form that can be taken elsewhere. **It does not depend on ratchet's implementation.**

---

## 1. What mutation testing measures

```
Ordinary tests    whether the implementation is correct
Mutation testing  **whether a test claims anything**
```

**There are only 3 steps.**

```
① Break the implementation on purpose in one place (a mutation)
② Run the tests
③ See **whether the targeted check turns red**
```

If it does not turn red, that check is **only written there and claims nothing** (family I-13).
In the words of `docs/23`, it is in the state 「増えたものが、増えたまま」 ("what grew stays grown").

**"The tests passed" is not "the tests worked".** This is the core of what is worth taking out.

---

## 2. Work it suits, work it does not

**The cost is set by "number of targets × seconds per test run ÷ parallelism".** That is not the whole story; there is **fit and misfit**.

```
Suits     **things that give a 1-bit verdict** (stop / pass, match / no match, present / absent)
          → for each mutation, the "check that should turn red" is **uniquely determined**
          e.g. gates (guard) / checks that a patch applies / migration consistency checks / convention matching

Does not suit  **looks, rendering, layout** (what is "correct" is not written in the tests)
          → when breaking it does not turn a test red, that is not a test defect: **the tests never claimed it**
          e.g. web-ui rendering, tone of wording, layout
```

**dm's patching** is on the suited side (a 1 bit: applies / does not apply, conflicts / does not).
**Bagisto package customization** is suited **if the tests claim the behavior of the added code**.
Mutating a test that only looks at "the screen appears" should, correctly, not turn red.

---

## 3. The minimum kit for taking it out

**It runs once 4 things are in place.** Any language, any framework.

```
① Target ledger        file, find (the spelling to break), replace (the broken form), why (why break it),
                       **expect_red (the name of the check that should turn red)**
② Apply in a copy      **Do not touch the original.** After the run, check "the original changed by not one byte"
③ Runner               for each target, apply ①, run the tests, and see whether `expect_red` is red
④ Two checks           **whether the mutation landed** (`find` existed) and **whether the targeted check turned red**
```

**Drop the first half of ④ and a mutation that never landed reads as "had no effect".** (Actually hit on 2026-08-21.)

---

## 4. The shortening tactic —— **stop as soon as the wanted check turns red**

**The single most effective move.** Measured in ratchet (2026-09-09).

### What was happening

```
156 targets × the whole contract test (78 s) = **203 min if sequential**
Actual runs are **8-parallel** (`ThreadPoolExecutor`, default `os.cpu_count()`) = **measured 52–111 min**
```

A mutation looks at **only 1 check**: its `expect_red`. Running past **the point where that check turned red** does not change the answer.

### The fix

**The code in this section is a copy. The canonical source is `parse_check_line()` in
`plugins/vicara/tests/test_mutations.py`.** (2026-09-12. **The proposal came from an independent review.**)
**When a copy cannot be removed, at least "write that it is a copy"** —— this document is **a sample handed out elsewhere**, so
it cannot `import` the real thing. **No gate is built** —— the sample has its wording changed for elsewhere
(`CHECK_LINE` vs `_CHECK_LINE`, the explanation differs too), and **a gate comparing the letters would be brittle, the shape of family `N-93`**.
**As long as the reader can go to the canonical source, drift can be traced.**

```python
# **行を読む器は 1 つだけ。**（写すと族 I-42。**実際に写して踏んだ** ——
#   2026-09-12 に「タブの後ろは名前でない」を入れた日、**同じ式が 3 箇所に在り、
#   直ったのは 1 箇所**だった。この見本も切っていなかった）
CHECK_LINE = re.compile(r"\s*([✓✗])\s*\[[^\]]*\]\s*(.*)")

def parse_check_line(line):
    """検査の行から `(印, 名前)`。検査の行でなければ `(None, None)`。

    **タブの後ろは名前ではない** —— `check(..., note=)` が
    「**行には出すが名前に入れない**」ものをタブの後ろに置くため。
    **名前に測った値を埋め込むと、変異でその値が動き、針が指せなくなる。**
    """
    m = CHECK_LINE.match(line)
    return (m.group(1), m.group(2).split("\t")[0].strip()) if m else (None, None)

# 走らせ役: 一行ずつ読み、**目当ての検査が赤くなったら**止める
pr = Popen([python, "-u", test], stdout=PIPE, text=True)   # -u が要る（溜めると届かない）
for line in pr.stdout:
    take(line)
    mark, name = parse_check_line(line)                    # **同じ読み手を使う**
    if mark == "✗" and until in name:                      # until = その的の expect_red
        break
pr.kill(); pr.wait()
```

**Not "stop when it matches" but "stop when it turns red".** (I got this wrong once here.)
The verdict is "among the checks **whose name contains** that word, **the red ones**", so stopping on a plain substring match
**changes the answer when 2 or more checks match the same word and the red one is the 2nd or later**.
Measured: of the 156 targets, **3** were affected, and one `expect_red` matched **7** checks.
Stopping on red makes **the answer always identical to the full run** (equivalent to stopping the moment `red_for` becomes non-empty).

### Effect (measured)

**All records of the mutation stage of local CI, laid out without picking** (155–156 targets, the same 34 stages, 8-parallel).

| Mutation stage | Runs | Time (min) | Slowest over fastest |
|---|---|---|---|
| Without early stop | **9** | 52 / 58 / 58 / 59 / **63** / 80 / 85 / 94 / 111 (**median 63**) | **2.14×** |
| With early stop | **10** | 32.1 / 32.4 / 34.3 / 35.2 / 37.8 / **38.2** / 38.7 / 55.1 / 63.1 / **66.2** (**median 38.0**) | **2.06×** |

**The representative figure is a 40% cut, median to median.** **「帯は出さない」 ("no band is given").**

**(Recounted on 2026-09-11. With early stop doubled from 5 runs → 10.)**
**The median barely moved, 38.2 → 38.0, and the conclusion held.** But **the slowest stayed at 66.2**, and
**3 of the 5 added runs (55.1 / 63.1 / 66.2) were congested ones** ——
the reading that **early stopping does not remove congestion** still stands with twice the runs.
**The run counts in this table rot every time runs are added.** **And with the current procedure they cannot be recounted.**
Counting every `test_mutations` line in `~/.local/state/peer-review/ci-local-*.log`
**reproduces the 9 runs without early stop, but only 7 with early stop** (measured 2026-09-11. `32.1 / 32.4 / 35.2 /
37.8 / 38.2 / 38.7 / 66.2`). The remaining 3 (`34.3 / 55.1 / 63.1`) were **taken from the CI reports in this letter**, and
**no log remains**. The cause: this `.log` is **not the tool's output but a copy named by hand for each run**.
→ **Make the tool keep its own record for each run** (`TODO.md` §4). Until then, this table **can be added to but
not recounted**. **Do not write a number that cannot be reproduced as if it could.**

**Why the table is not cut down to 7 runs** (2026-09-11. An independent review caught it).
The 3 that would drop (`34.3 / 55.1 / 63.1`) are **2 of the 3 runs this section named as "congested"
(`55.1 / 63.1 / 66.2`)**. Cutting to 7
**removes 2/3 of the evidence for the claim "early stopping does not remove congestion"** (the median also goes 38.0 → 37.8).
**And the reason they drop is not "the run did not happen" but "the log was not kept"** ——
**it would mean sorting by which logs survived; that is bias, not tidying.**
→ **What to fix is the procedure, not the data.**

**Why the band was dropped.** Dividing slowest by slowest gives **−27%** (negative: the congested 66.2-min run with early stop is
slower than the fastest 52-min run without), and fastest by fastest gives +71%. **A number whose range crosses zero means nothing as a ratio.**
→ **Give only the 2 distributions and one number, median to median.**

**All 11 mutation stages had rc=0.** But that is not "all green" —— **other stages of the same runs failed in 2 of them**
(`test_exit_codes` in `8c75847` / `test_irr_cases` and `__pycache__` in the 1st run of `1e4e4f1`).
The comparison holds because it is mutation stage against mutation stage, but **right after writing "laid out without picking", do not claim only the green.**

**The before side varies by 2×.** On **the same branch and the same ledger** (`migrate-tools`, 155 targets, `mutations.json` fingerprint
`6ff536c8`): **62.5 min and 111.2 min = 1.78×** (2 hours apart).
**Laying 2 runs from different branches and ledgers side by side does not align the conditions** —— I once wrote that (52 min and 111 min were
from different branches and ledgers). **When swapping numbers in, re-check the conditions too.**

**"Early stopping is robust to congestion" was refuted by the 5th run.**

```
At 2 runs   diff 2.4%    → looked "robust"
3rd run     opened to 19% → downgraded to "not established yet"
5th run     **spread after 2.04× ≈ before 2.14×** → **no difference**
```

The 5th run (66.2 min) was the 09-09 17:02 run, **a run where another heavy job (a headless browser) ran in parallel
on the same machine**. **Early stopping does not protect against congestion.**

**I nearly excluded this one run as "different conditions".** Excluding it biases toward a better ratio, and
**the excluded run would be the only inconvenient observation**. The before side's 9 runs also include a congested one (111 min), so
**excluding only from the after side is not fair** (pointed out by an independent review). **Exclusion is also "picking 1 run".**

**The conditions can be pulled from the log rather than memory.** The **15-min load** after the run was **10.5–11.2** on the 4 clean runs,
and **15.98** on the single congested one. **The load before the run does not predict it** (the 66.2-min run had the lowest of the 5, 1.88).

Runs close in time shrink the before side too —— **1.12× at 56 min apart** (`3a21ff5` ↔ `159dee6` on `ratchet-json`).
**1.36× at 83 min apart** (`1e4e4f1` twice) **cannot be used without a caveat, since in the 1st run 2 other stages failed and `__pycache__` was left,
so the tree cannot be confirmed identical**.

The estimate was 48% —— I timestamped the 1,387 lines of contract-test output and measured, over all 146 targets, where each `expect_red` appears
(**median 35 s / whole 78 s**). The measurement beat it because **targets that are caught step out at the first red**.

**A caution when giving a ratio —— do not divide one run by one run.**
Because the before side varies by 2×, **a ratio can be manufactured by choosing which run**.
In fact this document first wrote **a 60% cut**. It came from choosing 5,626 s (94 min) as "before", and
**that was the 2nd highest of the 9** (an independent review laid out all of them and pointed it out. 2026-09-09).
→ **Take several runs on the before side and write the range and median.** If one number is truly needed,
take **2 runs back to back on the same commit** (`MAYNAE_MUT_FULL=1` reproduces the run without early stop).

### Preconditions (without these it cannot be used)

```
1  The tests print **one line per check** (`✓` / `✗` and the check's name)
2  Each target holds **the name of the check that should turn red** (`expect_red`)
3  The output can stream **without buffering** (`-u` in Python; others need an equivalent setting)
```

### Leave an escape hatch

**Default to early stop, and let an environment variable run everything** (for investigation and negative controls).
In ratchet, `MAYNAE_MUT_FULL=1`. **With early stop, the results of checks after that point are not collected** ——
run everything only when, after a failure, you want to see "which other checks turned red".

---

## 5. Other shortening (in order of effect)

```
① Stop at the wanted red              **-39% median to median** (63 min → 38.2 min). **No band** (above)
② Apply only targets related to diff  Works per PR. **A PR touching the checking machinery falls back to all targets**
                                      (`MAYNAE_MUT_SINCE`. The more a PR fixes the tool, the less narrowing works)
③ Parallelism                         Up to the core count. **On an 8GB machine, 8-parallel was fastest** (4 was slower. Measured)
④ Split the tests themselves          Most effective, most expensive. Needs a design to cut 9,959 lines / 142 sections.
                                      **Put ① in first, re-measure, then decide**
```

**The pitfall of ②** (measured 2026-09-08): the narrowing looked only at "plugin-relative paths", so
**targets aimed outside them could, by construction, never be selected**. The past 4 PRs had shown "0 related mutations", but
the ledger had 4 targets aimed at that file. **"Nothing to apply" and "unable to apply" are different.**

---

## 6. Pitfalls (actually hit in ratchet)

```
**Target rot**             `find` disappears from the implementation and stops landing
                           → the runner checks every time that "**every find exists in the implementation**".
                             **When you move the body, re-point the targets in the same commit**
**Equivalent mutation**    what you meant to break does not change behavior (not turning red is correct)
                           → do not read every "did not turn red" as a defect. **Write and keep the reason, one by one**
**Mutual cancelling**      2 targets aimed at the same line cancel each other when applied as a group
                           → check with a separate check that "even applied together as a group, all land"
**Editing mid-run**        touching the original while a run is going produces false failures
                           → place a running mark and stop editing meanwhile (**measured: ✗2 appeared**)
**Depends on seconds**     checks that judge by time give false reds on a busy machine
```

---

## 7. Taking it to dm's patching (an outlook)

**Measured on the qm side** (2026-09-08, scanned by qm): of the layer's **49 gates**, **0** have "a target that breaks the gate and confirms red".
There is a proposal to make the **197 patches** targets.

```
Suits   checks of whether a patch **applies / conflicts**. Migration consistency checks
Shape   target = "break 1 line of the patch" / expect_red = "the check that looks at applying that patch"
Cost    qm's gates are split per file, a few seconds each —— **an order of magnitude off from ratchet's 78 s**
        → **①'s early stop helps little.** ② narrowing and ③ parallelism are likely enough
```

**Measure first**: seconds per test run × number of targets ÷ parallelism. **If that is a few minutes, no shortening tricks are needed.**

---

## 8. Taking it to Bagisto customization (an outlook)

```
Suits     **tests that claim the behavior** of the added code (calculation, permissions, state transitions)
Does not suit  tests that only look at whether the screen appears
Shape     target = "invert a condition in the added code", "shift a boundary by 1"
          expect_red = the name of the check that claims that behavior
```

**How to start**: do not apply it to everything at once. **Place 5–10 targets in the added part and see whether they turn red.**
If a check that does not turn red is found, that is **this tool's first result** (one test defect found).

---

## 9. What lies outside this document

```
The real target ledger          `plugins/vicara/tests/mutations.json`
The real runner                 `plugins/vicara/tests/test_mutations.py`
Run records                     `plugins/vicara/tests/results.md` (including equivalent-mutation judgments)
Types seen around mutation      「変異試験の周辺で起きた4つの型」 in `docs/11a_topology_log.md`
To mutate or not, contrasted    `docs/33_five_class_crosswalk.md` §「② 変異させるか、させないか」
```
