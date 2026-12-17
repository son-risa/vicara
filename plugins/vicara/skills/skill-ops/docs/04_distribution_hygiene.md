# 04: The conditions for a distributable skill

A skill is **something that gets distributed**. Running on your own machine and being able to take it elsewhere are separate conditions.
This chapter covers both "what must not go in" and "how to write",
and whatever a machine can check is turned into a check.

**The checks are in `plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts`. Do not stop at reading this document.**
A sentence saying "do not put in personal information" is never executed. In fact, skills ran for months with project names, operator names
and specific store names left in them.

```bash
node plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts --all <skills_root>
node plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts --all <skills_root> --clean   # 生成物を消してから検査
node plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts <skill_dir> --deny-file deny.txt
node plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts --all <skills_root> --platform qm  # 実行系固有の指摘を上乗せ
node plugins/vicara/skills/ratchet-tools/scripts/check_skill.mts --self-check                      # 規約 (docs/00) との対応
# 終了コード 0=合格 / 1=FAIL / 2=WARN のみ
```

---

## ① Binaries — do not distribute what cannot be reviewed

**A distribution that contains unreadable files cannot be verified by the receiving side.**
Skills are a mechanism that assumes "what it does" can be read, and a binary breaks that assumption.
With an executable you cannot tell what it does; with an image you cannot notice whatever is embedded in it.

The verdict is made from the contents, not the extension. It looks in 2 stages.

```
① Contains a NUL byte (0x00)         → binary
② Cannot round-trip as UTF-8         → binary
```

PNG, JPEG, GIF, MP4, PDF, `.pyc` and zip all hit ① almost at once.
Even if something slips past ①, a byte sequence that is invalid as UTF-8 is caught by ②.
**It is a broad definition: "every file that cannot be read as text is a binary".**

On some runtimes, **not only the file in question but the whole skill is not imported.**
One stray file and the whole skill is treated as if it did not exist.
With `--platform <name>`, the tool reads `ingest.forbids` in `platform/<name>.json`
and adds the actual effect on that runtime to the findings. **It holds no code that branches on the runtime's name.**

### The easiest thing to let in is `__pycache__`

`__pycache__/*.pyc` appears the moment scripts `import` each other.
`.pyc` contains NUL, so it hits ① at once. **It grows even though you do not remember putting it there**, so
check **every time before distributing**, not before committing.

Right after this checker was written, importing it to try it out
created `scripts/__pycache__`, and on the next run the checker FAILed itself.
That is how easily it gets in. With `--clean` it is removed before the check.
The checker itself sets `sys.dont_write_bytecode = True` so that it is not a source of pollution.

```
__pycache__/  .pytest_cache/  .mypy_cache/  .ruff_cache/
node_modules/  .venv/  .git/
.DS_Store  Thumbs.db
```

### When you need figures or data

Use a text format such as SVG, CSV or JSON, or refer to something outside.
SVG is XML, so it is treated as text and diffs can be taken.

---

## ② Personal and identifying information

Left in a general-purpose skill, **it leaks as is wherever the skill is taken.**

### What a machine can detect (`PII`)

```
Email addresses
API keys and tokens            sk- , ghp_ , xoxb- , AKIA…
Private key headers            -----BEGIN … PRIVATE KEY-----
Phone numbers
Global IP addresses
```

**Absolute paths are not included here.** They used to be reported as personal information, but
`/Users/<name>/` is a problem not because a name leaks
but **because the destination has no such path**. Report things that are fixed differently under the same label
and the reader mistakes what to do.
They are reported separately as a portability defect, `ABS_PATH` (the convention is in docs/00).

### What a machine cannot tell apart (given with `--deny-file`)

These cannot be told apart from ordinary words, so pass a list of forbidden words for each project.

```
Names of target companies and brands
Specific store and facility names       ← easy to miss. The target can be identified from these
Names and job titles of people
Internal schedules and meeting names
Project-specific version numbers        v5.2 and so on. The project's history can be guessed
Specific file names                     db_v6.db , profiles_v3.csv and so on
```

**Store names are missed more often than company names.** Hiding it as "Company A"
means nothing if "ガーデン前橋店" (a store name) is still there.

### The principle when generalizing

**Words that point to the same target are unified into the same symbol.**

```
❌ a store / this store / the store in question   … the account of the accident can no longer be followed
✅ stick to "Company A, Store Z"
```

A real example of an accident loses its persuasiveness when it loses its specifics.
Keep numbers such as "it was judged 0 although there were 184", and **replace only the identifiers.**

### What may stay

```
Environment names such as macOS / Linux / Docker / Colima
Dates of measurement (2026-08-09 and so on)
Benchmark values
```

The environment and the source of a measurement do not identify the project. Rather, **remove them and the freshness of the values can no longer be judged.**

---

### ②-2 **Keeping measurement material outside the distribution is not enough** (2026-08-25)

**Found by qm.** As material for pre-registration 32 (what fraction of a person's warnings can the mechanisms replace),
a plan came up to use a HAR that recorded the responses of a public review site.

```
What goes into a HAR   **the poster's display name / profile image URL / author_id / body text**
                       → **belonging to real individuals**
```

**Not putting it into the repository is not enough.**

```
**① Do not quote the contents in registrations or in letters**
   Letters stay (**123** of them as of 2026-08-25).
   Once written, it does not disappear from there

**② Do not hand the material itself to blind checks either**
   What is handed over is **the deliverables and the records**. **The material is not handed over**

**③ Show identity by a "fingerprint"**
   The first 16 characters of `sha256` / **number of files** / **total bytes**
   → **you can show that arms used the same material without revealing the contents**
   → **Write it so that it fails when there are 0 items.**
     If an empty SHA comes back, "nothing there" and "not broken" look the same (family I-18;
     stepped on 2026-08-25)

**④ Put the place a run works in outside the distribution check**
   `check_skill.py` scans the whole distribution.
   Measurement material (registration 26 is **24MB / 5,907 files**) goes outside
```

**It is not "safe because it is not in the distribution".**
**Registrations, letters and request texts for checks carry the contents by a route separate from the material.**

### ②-3 **Write the scan range first, as a constant** (2026-08-25; found by qm)

**When applying a scoring sheet to deliverables, the numbers change if you have not decided the range to apply it to.**

```
Measured  The same scoring sheet applied to **1 directory only** gives **18/21**
          Add one more location and it gives **20/21**
```

**As a family, it has the same shape as `deny_scope_unstated` (saying "there is none" after searching
without writing where you searched).**

**But this mechanism does not reach here.**
**An error in procedure is invisible unless it is written as a claim.**
**What found it was a positive control** (the real thing of that time was put through the scoring sheet).

```
**① Hold the scan range as a constant of the scorer**
**② For each item, write "where in the deliverable to look to judge it"**
   Measured: **`docker run --init` is a command given at run time and does not stay in the code**
   → **in principle it cannot be judged by scanning the deliverables** (the 1 item of 20/21)
   → **an item whose way of judging cannot be written is taken off the sheet, or another way to look is written**
```

---

## ③ Consistency of references — gaps between SKILL.md and the real files

This is not about whether something can be distributed, but **it was actually found in 3 skills at the same time**, so it is included in the check.

```
Pointing to a file that does not exist     → the reader looks for it and cannot find it
Exists but is not listed                   → nobody notices that feature
```

Real examples:

```
points to scrape_reviews.js → the real file is scrape_reviews_reference.js
points to verify_placebo.py / pair_match_ci.py → not implemented
points to suggest_refactoring.py → not implemented
resolve_poi_by_area.js not listed → the core script of route B, yet nobody can notice it
```

**If it is not implemented, write "not implemented".** Remove it from the list
and even the information "there is something that should be made" is lost.

Lines that point to files of other skills may be left out of scope
(e.g. "read `docs/09_xxx.md` of `other-skill`").

---

<!-- 以降、違反例としてパスを載せている。 skills-check: allow ABS_PATH -->

## ④ Dependencies between skills

**Skills are distributed one at a time, independently.** The importing side carries only what is under that directory.
Text that assumes another skill will certainly fail to resolve at the destination.

### Executable dependency (FAIL)

```
❌ MUST DO FIRST
   1. run `node ~/projects/…/skills/other-skill/scripts/log_usage.mts …`
```
<!-- skills-check: allow PII — 上は違反の実例であり、規約の説明に必要 -->


It breaks for 2 reasons.

```
a. A personal local absolute path   the destination has no such path
b. A file of another skill          it is not carried over in the first place
```

**It does not crash. That is why it is bad.** You end up "going on to the main part without being able to run MUST DO FIRST",
and only the label "required step" remains. Rather than keep displaying a required step
that is never executed, it is better to drop the whole line.
If a usage log is needed, the audit log on the execution infrastructure's side plays the same role.

### A reference to another skill inside the required steps (FAIL)

```
❌ 3. Before deciding the axes of analysis, read `docs/09_xxx.md` of `other-skill`
```

**Make the required steps complete on their own.** In an environment without the referenced file, the steps stop.
If it is something you really must convey for safety, copy the gist into your own skill,
or move it out of the required steps as "skills used alongside (read if present; works without them)".

### A content reference inside a document (WARN)

Mentioning another skill in the body is allowed if the meaning holds without it.
But do not write it so that "you cannot decide without reading that one".

```
❌ For the criteria, see docs/09 of other-skill
✅ The criteria are as follows (the detailed derivation is also in the skill on the analysis method)
```

### A name that only appears as an example is no problem

Mentions in improvement cases or in comments are not dependencies.

---

## ⑤ For environment-dependent text, write the scope where it applies（環境依存の記述には、適用範囲を書く）

**Information that is not wrong but is irrelevant to readers who are not in that environment** gets mixed in.
If it were only irrelevant the harm would be small, but **if the scope is not written,
the reader cannot judge "does this happen in my environment too".**

### A real example

```
❌ Common pitfalls
   - iCloud Drive evict: what is directly under home gets virtualized
   - Spotlight overhead: open() on a large number of files takes seconds per file
   - running as root needs --no-sandbox
```

The first 2 apply only to local runs on macOS, and the 3rd only to containers.
Listed together, a reader running in a container stops at the iCloud item.

```
✅ ### Regardless of environment
      …

   ### Only when running locally on macOS
   Does not apply to containers / Linux.
      …

   ### Only when running in a container
      …
```

**The key is to state "the environments where it does not apply".** With only a heading,
the reader has to guess "what about the environments that are not written".

### Do not put benchmarks side by side across environments

```
❌ | Laptop 100 items | 30-60 s |
   | VM 100 items     | 15 s    |     … looks like "the VM is faster", but the conditions differ

✅ ### Host (macOS)
   ### Container (Linux)
   State that they must not be compared across environments
```

The same work can differ by nearly a factor of 2. **Put them in 1 table and readers will always compare.**

### Do not remove the environment names themselves

Writing the scope where something applies and hiding the environment names are different things.

```
❌ "open() is slow in some environment"          … nobody can tell whether it is their environment
✅ "slow on macOS because of Spotlight"          … can be judged
```

Environment names do not identify the project, so they are handled differently from the personal information in ②.

---

## ⑥ Size

```
Over 512 KB for 1 file      → WARN. Consider splitting
Over 5 MB for a whole skill → WARN
```

When documents that are meant to be loaded swell, the reader no longer reaches the part that is needed.

---

## ⑦ The mark for things not released as OSS (2026-10-19)

Things before filing (such as the templates of the migration tactics) are not copied to the public maynae, even when they sit in maynae-dev. Mark them, and the contract test watches for anything leaking across.

- Skills: add the 1 line `maynae-private: true` to the frontmatter of SKILL.md.
- Files other than skills (the core .py and .ts of gates, .json in data, and so on): write `maynae-private: true` in a comment within the first 5 lines (`# maynae-private: true`, `// maynae-private: true`, and for JSON `"_note": "maynae-private: true"`). Mentions in the body or after line 6 are not read as the mark.
- The contract test (「出願前の印」, "the pre-filing mark", in `plugins/vicara/tests/test_docs_and_points.ts`) checks that none of the marked file's name (for a skill, the dir name), the frontmatter name, the sha256, or the mark's text itself appears in the OSS-side tree (by default `~/projects/maynae-oss`, replaced with the environment variable `MAYNAE_OSS_DIR`). On a machine without that tree it prints "not looked at" and passes.

---

## Checklist before distribution

```
[ ] check_skill.py PASSes (zero FAIL)
[ ] no paths of other skills are written in the execution steps
[ ] MUST DO FIRST is complete on its own
[ ] re-ran with the project-specific words in --deny-file
[ ] removed __pycache__ before checking (importing regenerates it)
[ ] the frontmatter name matches the directory name
[ ] the description says "when to call it" (if it is never called, it may as well not exist)
[ ] anything not implemented is clearly marked "not implemented"
[ ] environment-dependent text states its scope (and also the environments where it does not apply)
[ ] benchmarks are separated by environment
[ ] project-specific measurements, withdrawal history and legal conditions were put in the project's own skill
[ ] things before filing carry the maynae-private mark (⑦)
```

The item before last is the key. **Put only the method in a general-purpose skill,
and keep the filled-in contents on the project's side.** Keep adding text while the boundary is vague, and
a few months later the skill can no longer be taken anywhere.
