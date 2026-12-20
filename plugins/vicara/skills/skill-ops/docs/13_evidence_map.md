# 13: A map of numbers and their sources — **an intermediate for the paper**

**Unsettled; in progress.** A machine matching of when and where the numbers supporting a claim
first appeared. **It is not a convention.**

---

## Why it is needed

This research has 2 kinds of evidence of different nature.

```
**First half (why that design was taken)**   the source is **the session records**
**Second half (whether it holds up)**        the source is **the verification in the repository**
```

The second half is in the repository in a reproducible form (contract tests, mutation testing, full matching).
**The problem is the first half: the more central the claim, the more its evidence sits on the session-record side.**

What is more, session records **disappear after 30 days by default** (`docs/11_topology.md` 6.4).
Measured: of 34 days of use, records remained for 17 days.

```
**The full logs do not need to go into the paper. What is needed is an intermediate.**

  Full logs       → kept in an archive (not put in the paper)
  Intermediate    → **here. Kept under version control; the paper cites this**
```

## How it is made

```
node plugins/vicara/scripts/evidence_map.mts --archive <アーカイブの置き場>
```

Each number is given "a string to search for" and "words such that, unless **all** of them appear within 200 characters, it counts as a different matter",
and the whole archive (2,217 files) is scanned once. About 4 seconds.

**Always print the excerpts.** Without them, mix-ups cannot be noticed (below).

---

## The table (as of 2026-08-21)

**この章の本文は `docs/13a_evidence_map_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## **「自己遵守 0/9」 ("self-compliance 0/9") does not hold** (traced on 2026-08-21)

**この章の本文は `docs/13a_evidence_map_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## Defects stepped on while making it — **family 「代理指標を本物として使う」 ("using a proxy measure as the real thing")**

The first version **mixed up 3 of 14.**

```
「強制点の一致 94%」 (enforcement points agree)   → actually **an image retrieval rate in a collection job, 940/1000 (94%)**
「機構の一致 67%」 (mechanisms agree)             → actually **the paper's "closes 47–67% of the gap with people"**
「ABS_PATH 13回」 (13 times)                      → actually the story of **the gatekeeper's verdicts splitting 13 times on paths**
```

**All 3 were plausible.** The only thing that let us notice something was off was **the timing**
(the work on enforcement points was on 08-20, yet the hit was from 08-08).

There were 2 causes, crushed in turn.

```
① It accepted "anywhere in the utterance"
   → changed so that **if it is not near the number (200 characters), it is a different matter**
② It passed "if even 1 context word hits"
   → broad words like 「パス」 ("path") and 「一致」 ("agree") pick things up
   → changed to **require all the words** (any → all)
```

Even so, misses can remain. **That is why the excerpts are always printed.**
At first the excerpt showed only 150 characters from the left edge, and **the number that mattered was not in view**.
Only after centering on the position of the number did 4 errors become visible.

```
**Lesson**  The matcher itself becomes a specimen of the family.
            **Unless the output is in a form a person can read, the matcher's errors cannot be detected.**
```

---

---

## Separating the sessions in the ledger (qm's request, 2026-08-21)

**この章の本文は `docs/13a_evidence_map_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## One day, 2026-08-21 —— **a record of 3 sessions finding each other's defects**

**この章の本文は `docs/13a_evidence_map_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## One day, 2026-08-23 —— **once measured, the judgment had 4 stages**

**この章の本文は `docs/13a_evidence_map_log.md` に移した。** (The body of this chapter was moved there on 2026-09-03, when the log and the ledger were separated.)

## Limits

```
・**Only the oldest 1 hit is printed.** A case where the same number was redefined in another context cannot be followed
・**"A derivation exists" looks only at whether a fraction is written nearby.**
   Whether that fraction is right is not checked
・The archive is a copy as of 2026-08-21. **The 16 days that disappeared before then are not included**
・It includes qm's records, but **records of 94 other projects are mixed in too** (a source of false hits)
```
