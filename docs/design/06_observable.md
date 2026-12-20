# Cross-cutting —— forms observable from outside

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (decision A1 of 2026-10-02).

The canonical source for item numbers and states is the table in [00_index.md](00_index.md).

## Items

### 〔D-28〕Forms observable from outside

**What**: Among maynae's behavior, decide and fix the outputs that can be seen from outside. There are 4 candidates. ① The ledger files (declarations of promises, targets, and tests). ② What is shown when a gate stops (the text of the reason). ③ The output of the naming report (missing promises, checks that do not react, overlap in who is in charge). ④ The CI stages (the mutation testing stage, and so on).

**Why**: If the inner processing cannot be seen, we cannot check whether others are using the same mechanism (a concern raised at the meeting with the patent attorney on 2026-10-08). If the forms visible from outside are decided, they give a clue for checking how it is used.

**How it works**: For each of the 4 forms, decide the field names and order (ledger), the table of texts (gate display, `plugins/vicara/data/gate_messages.json`), the report fields, and the CI stage names (`ratchet.json`), and bind them with contract tests.

**State**:
- (a) Now: △. All 4 exist in the implementation, but they have not been declared and aligned as "forms observable from outside".
- (b) None.
- (c) Added on 10-08. Align them in stage X (cheap if done together with G2's report form). Which ones go into the patent claims is decided by owner-san on the outline side.

### 〔D-33〕The mark for things not released to OSS, and the check for leaks into the OSS tree

**What**: Inside maynae-dev (the private development repo), things that are not released to public maynae (things before filing) get the mark `maynae-private: true`. For a skill it goes in the frontmatter of SKILL.md; for other files it is a comment within the first 5 lines. A contract test checks that the marked files' names, the frontmatter name, the sha256, and the mark's text itself are not in the OSS tree.

**Why**: Public maynae is copied by hand for each version (decision of 2026-10-19). If things before filing, such as templates of migration tactics, are put in maynae-dev, they could get mixed in when copying.

**How it works**: The mark is read in one place, the contract test function `private_mark`. The OSS tree is `~/projects/maynae-oss` by default, and can be replaced with the environment variable `MAYNAE_OSS_DIR`. On a machine with no tree (GitHub's CI, and so on), the check of the same name comes out green and prints "not seen". How to write it is ⑦ of skill-ops `docs/04_distribution_hygiene.md`. The reading leans toward treating variations in how it is written (case, quotes around the value, CRLF, a leading BOM, no newline after the closing `---`) as the mark. Variations that cannot be read (the range where the mark is read contains `maynae-private` but the value is not true, and so on) are made red by a separate check, "出願前の印の揺れ" (variations in the pre-filing mark).

**Limits**: It does not catch something that was copied with a new name and slightly changed content (because it looks at 4 things: name, frontmatter name, sha256, and the mark's text).

**State**: ○ (2026-10-19). This design document (the 7 files in docs/design) carries the mark, and the check shows that they have not leaked into the OSS tree. That the check works for each kind of leak is shown by a negative control with a fabricated tree.
