# 05: Skills with executable code

A skill that is only documents works as soon as it is distributed. **A skill with code
does not work just by being distributed.** It needs a runtime environment. And the runtime environment
is built on a lifecycle separate from the skill's. This is where its own kind of failure lives.

If `04_distribution_hygiene.md` covers "what must not be put in",
this chapter covers "once it is in, how to make it run".

---

## ① If the implementation is not included, it gets reimplemented at the destination

What actually happened. A skill had 15 chapters of docs, with its traps and fixes written in detail.
But what was in `scripts/` was a 45-line skeleton, and the core was 1 comment line.

```javascript
// ...タブをクリック → 並べ替え → スクロールして収集
```

The agent at the destination built its own from there, and **stepped again on bugs the original
had already solved in the past** (elements with the same ID appeared nested, and were counted twice).

### The cause was not "there was no implementation"

The implementation existed. In another repository. SKILL.md said this.

```
The full version of this skill: see under xxx/ in the original project
```

**The "original project" does not exist at the destination.** So building its own was the only option.

```
❌ "The full version is somewhere else"   Pointing to a place the destination cannot reach means nothing
✅ Put the implementation in the skill    Or show concretely a place that can be reached
```

### Decision

```
Put the implementation in the skill   Reliably reachable at the destination. But handling dependencies becomes the problem (②)
Write only the location               Holds only when the runtime environment is fixed and it is always there
```

**Whichever you choose, write "where it is" from the destination's point of view.**

---

## ② The environment supplies dependencies. The skill declares its requirements

`node_modules` and `site-packages` contain binaries, so **they cannot be put in a skill**
(even 1 of them and the whole skill is not imported → `04_distribution_hygiene.md`).

So the runtime environment supplies the dependencies, and the skill only declares its requirements.

```json
runtime.json
{
  "node": ">=22",
  "node_path": "/opt/<app>/node_modules",
  "modules": { "<pkg>": ">=1.50" },
  "chromium": "/usr/bin/chromium",
  "revision_file": "/opt/<app>/SKILL_REVISION"
}
```

### Write only the lower bound of a version

```
❌ "1.56.x"    The skill stops working every time the environment is updated
✅ ">=1.50"    Set an upper bound only when a version that actually breaks is found
```

### Leave no implicit dependency on environment variables

An environment variable you forgot to declare **is set in your own environment, so you cannot notice it.**

An example we actually stepped on. The collector assumed `HEADLESS=1`,
but did not declare it. The image we had baked ourselves
had `ENV HEADLESS=1` in it, so it kept working.
The moment someone else prepared an image with only the dependencies,

```
Looks like you launched a headed browser without having a XServer running.
```

it died on the spot. **Preflight had passed.** You only find out when it starts.

Handle it in 2 layers.

```
① Correct it in code      In an environment with no screen, headed is never the right choice.
                          If IN_CONTAINER=1, force headless
② Add declaration and     Write it in runtime.json, and have preflight
   verification           warn about "no DISPLAY + no headless setting"
```

**Give ① priority.** Not depending on an environment variable being set is stronger.
The declaration is insurance for configurations that ① cannot catch.

### Make the dependency resolution path explicit

A skill may be unpacked outside the runtime environment. A `require` from there
does not reach the environment's modules, because the runtime only walks up from its own directory.

```
Measured: NODE_PATH not set → MODULE_NOT_FOUND
          NODE_PATH given   → resolves
```

**Missing just this one line makes it "does not work".** Make it a target of declaration and verification.

---

## ③ The match cannot be guaranteed. When it breaks, stop

The skill and the runtime environment are updated separately. Even when bundled,
**there is no guarantee that "the skill at the time the environment was built" and "the skill you are trying to run now"
are the same.**

Even when they drift apart, it mostly still runs. **You can only notice it in the form of a bug
you thought you had fixed coming back.** This is the most expensive.

### Bake in a content hash, and compare it at run time

```
Build time   Write the skill's content hash into the environment
Run time     Recompute it on the skill side and compare. If they differ, stop
```

```
✓ skill revision 9b2a878d1f35e6d6 (matches the environment)
✗ skill revision mismatch — skill 3667397e… / environment 9b2a878d…
  → Rebuild the environment. Do not run with the implementation out of step
```

### Hash only "what affects execution"

```
Include   code under scripts/, runtime.json
Exclude   docs/, README
```

**If fixing only docs forces a rebuild of the environment, nobody will follow it.**
A rule that is not kept is the same as no rule.

### Do not call "no comparison needed" "could not compare"

Verifying the match has **3 states**.

```
Match                 Compared. No problem
Mismatch              Compared. Out of step → stop
No comparison needed  A configuration where the implementation is supplied only from the skill. There is nothing to compare against
```

If the 3rd is expressed as "could not verify", then in an environment with only the dependencies
**the warning appears all the time, and soon nobody reads it.**
This breaks, in another form, the principle of distinguishing "not performed" from
"performed and no problem" (`09_measurement_integrity.md` principle 3).

Make it declarable as a configuration.

```json
"revision_file": null      // 実装はスキルから供給。照合対象なし
```

```
✓ Implementation is on the skill side only. No comparison with the image needed (revision_file: null)
```

**"Forgot to bake it" and "a configuration that does not bake at all" are different things.**
The former should stop, and the latter must pass.

### Recompute only in the "skill layout"

The implementation copied into the environment has a different file structure from the skill,
for example because the layout was flattened. Counting again there gives a different value, and **it always mismatches**.

```
Compare         the value baked into the environment  vs  the value of the skill you are about to use
Do not compare  a value recounted from the copy inside the environment
```

When the skill cannot be seen (running only inside the environment), record "not verified".
Do not let it through silently (`04` ②, the same as principle 2 of measurement integrity).

---

## ④ The runtime does not fill in what the image lacks

Do not expect "if a feature the skill needs is missing, the runtime will provide it".
Reading the implementation of one runtime, it was like this.

```
Image is old        Warns, but starts as is
Image is missing    Refuses to start
Feature is missing  Does nothing
```

What is more, the fingerprint used to judge new versus old looks **only at the build source**,
and **does not include build arguments**. For a feature that comes in through an argument, like a browser engine,
the runtime cannot tell "an image that has it" from "an image that does not".
The documentation itself admitted this.

**As a result, an image missing a feature is reported as "latest" and starts.**
Run the skill there, and the only reason you get for the failure is "does not work".

```
What the runtime looks at       the image's source fingerprint (not build arguments)
What the skill should look at   whether the feature can actually be used
```

This is not duplication but complement. **The skill verifies by itself the layer the runtime does not verify.**

### If there is no image meeting the conditions, make it buildable from the skill

After verification fails, have ready the next step the user takes.

```
templates/build.sh    Bakes an image with the skill itself as the source
                      The base can be swapped with BASE_IMAGE
```

Put a build script in the skill, and instead of ending at "does not work"
you can show as far as "build it this way and it works". ⑧'s "generate derived artifacts" can also
be shown in a runnable form.

---

## ⑤ Declare the form of the deliverable. If you do not, the runtime decides

If what a skill produces is not written down, **the form of the deliverable
is decided by the runtime's convenience.**

What actually happened. When the same request was run through 2 routes,
one attached the result as CSV, and the other wrote it in the body and stopped.
It was not a difference in features. One prompt had the constraint "keep replies short",
and under that constraint handing over a file was simply the more rational choice.

```
Whether to produce a deliverable was decided by the reply length limit
→ What should be decided by the nature of the request is decided by display convenience
```

**The deliverable is a property of the skill, not the convenience of the route.**

Give SKILL.md a "deliverable" section, and write this.

```
The deliverable of this skill is <format>. Hand it over as a file,
not written out in the body. A summary is fine, but it does not replace the deliverable.
```

### Bundle "whether it can be trusted" with the deliverable

Hand over only the data itself, and **the receiving side cannot judge its quality.**

```
The data itself   what was obtained
Meta information  how it was obtained — conditions, whether it was cut off, whether verification succeeded
```

Throwing away the meta and reporting only the count is the same as hiding
"what could not be measured" (`09_measurement_integrity.md` principle 2).

---

## ⑥ Put preflight as step 1 of the required steps

Having verification means nothing if it is not run.

Put it as step 1 of the required steps in SKILL.md.

```
1. Run `node scripts/preflight.js` — verify that the environment meets the requirements.
   If it fails, **fix the environment before rewriting the implementation**. The implementation is in scripts/xxx/.
```

### On failure, print "what to do next"

An agent rushes to build its own when the only reason it gets for the failure
is "does not work". **If repair looks like the shortest path, building its own is not chosen.**

```
✗ cannot resolve <pkg>
  → Set NODE_PATH=/opt/<app>/node_modules. If that still fails, it is not installed in the environment

  The implementation is in scripts/xxx/. Do not build your own.
  The entry is scripts/yyy.js. The required environment is in runtime.json.
```

---

## ⑦ Write on the assumption that there are 2 layouts

The layout inside the skill and the layout after it is unpacked into the environment differ.
**The same file sits at a different relative position.**

```
Skill:        <skill>/scripts/preflight.js   → runtime.json is 1 level up
Environment:  /opt/<app>/preflight.js        → runtime.json is at the same level
```

Write a fixed relative path, and it works in only one of them. This time we stepped on it in 3 files.

```javascript
const CANDS = [
  path.join(__dirname, '..', 'runtime.json'),
  path.join(__dirname, 'runtime.json'),
];
const found = CANDS.find(p => fs.existsSync(p));
if (!found) { /* 明示的に落とす */ }
```

**List the candidates and use the first one found.** If none is found, do not silently
fall back to a default; fail with the list of candidates.

### Do not add layouts. If you add one, fix the candidates too

Right after writing this chapter, we made the same mistake once more. When bundling the implementation
we renamed a directory, and **forgot to update the entry's search candidates**.

```
Actual, inside the skill   scripts/collector/run.js
Where the entry looks      scripts/playwright_scraper/run.js   ← not found
                           ../<別リポジトリ>/playwright_scraper/run.js
```

The using side had no choice but to "rearrange and copy under a name that would be found",
and the `rm -rf` before that set off the approval gate. **The aim of bundling
(that it runs as is) had not been achieved.**

```
❌ Each layout has a different name    Once there are 3, one of them is sure to be missed
✅ Unify the names                     Keep the old layout only as a compatibility candidate
```

### Verify in preflight that the entry can find the implementation

This is not the kind of thing people should be careful about. **It should fail the moment something is renamed.**

```javascript
// エントリの候補を静的に読み取り、どれか1つが実在するか確かめる
const cands = [...src.matchAll(/path\.join\(__dirname,\s*([^)]+)\)/g)] …
const hit = cands.find(p => fs.existsSync(p));
if (!hit) ng('エントリが実装を見つけられない', `探した先: ${cands.join(' / ')}`);
```

```
✗ the entry cannot find the implementation
  → CANDS and the actual layout are out of step.
    Looked in: collector/run.js / playwright_scraper/run.js / …
```

**Listing where it looked** is the key point. When that is printed, the using side
can choose to fix the candidates rather than make a workaround copy.

---

## ⑧ Generate derived artifacts. Do not copy them by hand and leave them

Copy the environment's build materials from the skill by hand and leave them there, and
**the old version stays even after the original is fixed.** That is what actually happened, and
an environment had been built containing code from before it was generalized.

```
❌ Keep the materials in a directory, and use them at build time
✅ Rebuild the materials from the skill at every build
```

Put checks into the generating script, and accidents stop at build time.

```
▼ Rebuild the materials (source: <skill>)
▼ Are the needed files all there      a forgotten config loader, etc.
▼ Has any case-specific word slipped in   if even 1, abort
▼ Bake in the content hash
▼ build
▼ Run preflight inside the baked environment
```

This time, these checks stopped the build 3 times. 1 of them was
"the fix was applied only to the derived artifact, not to the original" —
exactly the accident of this section.

---

## Checklist

```
[ ] Is the implementation inside the skill? If not, did you write a place reachable from the destination?
[ ] Did you declare the requirements in runtime.json? Are versions lower bounds only?
[ ] Did you make the dependency resolution path (NODE_PATH etc.) a target of declaration and verification?
[ ] Did you declare the form of the deliverable? (If you do not, the runtime decides)
[ ] Did you bundle meta information (how it was obtained) with the deliverable?
[ ] Is preflight step 1 of MUST DO FIRST?
[ ] Does preflight's failure output have "what to do next" and "where the implementation is"?
[ ] Does the content hash cover only what affects execution (not docs)?
[ ] Are files with 2 layouts resolved by listing candidates?
[ ] When you renamed a bundled item, did you also fix the entry's search candidates?
[ ] Does preflight verify that the entry can resolve the implementation?
[ ] Does the environment build rebuild its materials from the skill?
[ ] When no environment meets the conditions, did you bundle steps the user can follow to build one?
```

---

## Do not write differences between runtimes into the skill

`runtime.json` holds what the skill **requires**.
What the runtime **supplies** is in `platform/*.json`.

```
Skill side     runtime.json      needs node >=22 / chromium / NODE_PATH
Runtime side   platform/qm.json  chromium is /usr/bin/chromium, no screen
Matching       preflight         if something is missing, stop before running
```

Do not write "on qm, do this" in a skill. **Every time a runtime is added,
you would have to fix every skill.** The skill states only its requirements, and
stays unaware of the runtime's circumstances (docs/00).

To add a new runtime, add 1 `platform/<name>.json`.
Touch neither the skills nor the checker.

