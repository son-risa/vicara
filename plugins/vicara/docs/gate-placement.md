# Where a gate lives

Decided on 2026-12-02 by maynae at amate's request, approved by owner-san ("線引きの案で進めてください").
The request and the decision are in amate's letter `~/handoff/2026-12-02-amate-to-maynae-門の置き場の線引き.md` (on amate).
Each repo's CLAUDE.md copies only the four rules below, one line each, and points here.

## The axis: what the gate watches

| it watches | where it lives | why |
|---|---|---|
| the product: code, tests, documents, deployment | that repo's CI | it must hold whoever made the change, a person or an AI |
| the AI's behaviour: tool calls, git operations, replies | a plugin: OSS maynae, or vicara | it must hold across repos |

Between the two plugins, the line of 2026-12-01 holds: **the verification gates that keep checks from rotting through mutation
testing stay in vicara** (promise-guard, anchor-guard, ledger-watch, run-guard); every other gate goes to OSS maynae.
**Mutation testing itself (the runner, the idle check, the run records) is vicara's alone and never goes to OSS maynae**
(owner-san, confirmed 2026-12-05). **The target ledgers are the exception since 2026-12-10 / 12-14**: each repo keeps its own
(see "Roles and tests" below). **The line of 2026-12-08 (do not write about mutation testing or vicara in public maynae) is
retired (owner, 2026-12-14)**: vicara and its mutation testing go public on 2026-12-16 and are what we advertise; maynae's
targets stay in its public tree.
The table of all 33 gates is in amate's letter `~/handoff/2026-12-01-maynae-gate-coverage.md`, at its end.

Who decides to add or remove a gate, and the ticket it needs, is in [the stages of an improvement](../../../docs/improvement-stages.md).

## The four rules

1. **Axis.** Decide by what the gate watches (the table above).
2. **Data in the repo, mechanism in maynae.** A rule that holds only for one repo or one machine (do not ssh to the
   production host, do not touch certain ports, do not use pkill) keeps its list in that repo's settings file, and a
   maynae gate reads the list. A repo may hold its own hook in `.claude` only as a stopgap, and only when both hold:
   the harm cannot be undone, and the seed was sent to maynae (rule 3). The hook is removed when maynae can read the list.
   A hand-made hook in each repo grows without tests or mutation, and rots.
3. **Seeds go to maynae as facts.** A repo that finds a gate worth making for the AI's behaviour sends a letter with:
   the cases (conversation and time), how many times, the rule in one line, and how it is kept meanwhile (CLAUDE.md,
   memory, by hand). Whether to build it is decided by
   [the stages of an improvement](../../../docs/improvement-stages.md), and the decision is written at the end of the same letter.
4. **One table for one rule.** When the same rule is checked both in CI and by a hook, the rule's table (list, patterns)
   lives in one place, on the side of what it watches, and the other side only reads it. Example: the rules for Japanese
   notation watch the product, so the product's repo holds the table and the reply gate reads it.

**A row in the roster of boxes.** Every gate (script × event), manner, body and policy that vicara runs, maynae's
included, has a row in `plugins/vicara/data/boxes.json`: where it lives, when it acts, how, and where its target is. A PR
that adds or removes one, or changes the events a gate runs on, changes the row too; `node plugins/vicara/scripts/boxes.mts
check` says what is missing, and `test_boxes.ts` turns red. The rules CI holds are not boxes: every named step of the
workflows has a row in `plugins/vicara/data/ci_rules.json` (what turns it red, and where its target is), and the same
command checks that list.

## Public or not: vicara first (2026-12-06)

maynae went private again on 2026-12-06: a gate that should not be public (file-watch, which watches promise ledgers) had
been put straight into maynae, and the public check only looked for words. owner-san decided the flow is reversed:

5. **A new gate, agent or skill is made in vicara first.** It goes to maynae only when owner-san decides, by name, that it may
   be public; the decision is a row in `vicara/oss/public.json` (when, by whom, why), and `vicara/oss/check_oss.mts` goes red
   on any gate, agent or skill in the maynae tree whose name is not there.
6. **Fixes to what is already public are made in maynae** (a bug, the wording) and vicara takes them in as before. **A fix
   does not add a new purpose**: a new purpose is a new gate, and follows rule 5.

Manners for writing CI checks that do not rot (count checks, negative controls) are verification, so they are held as a
vicara skill, and other repos read that skill when they write their checks.

## Roles and tests (2026-12-14)

Decided by the owner on 2026-12-14.

**Roles.** maynae is the run side: it sits beside a running AI agent, runs the gates, manners and bodies, keeps the audit
log, and sends it (filtered) to vicara. vicara is the improve side: it finds what to fix, makes candidates, retires what
no longer helps, updates maynae, and judges whether a promise holds. **maynae never fixes or judges its own gates, manners
or bodies.** "vicara" here means a harness with the vicara plugin installed (Claude Code, AMATE, ...), not a machine or a
session; the same holds for rust-idp and amate. vicara takes maynae in as a versioned copy (`vendor/maynae`), not a
git submodule.

**Groups.** maynae holds 25 gates in 6 groups, 4 manners and 5 bodies in 2 groups:

| group | members | turn is enough / fix as a span (ターンで足りる門／スパンに直す門) |
|---|---|---|
| guard gates (守りの門) | secret, discard, transcript, npm-age, heavy | turn: all |
| merge gates (合流の門) | pr, push, branch | span: push (CI start → tree changed → push, S7); turn: pr, branch |
| check gates (確かめの門) | hearsay, intent, rc | turn: hearsay (takes in verify as form 6: last edit → a later turn's "it passed"; template S1 exists, no confirmed case yet; moves to span when one appears), intent, rc |
| telling gates (伝え方の門) | lang, progress, bell, list | span: progress (did the next report give the result of the last promise, S2), bell (the same text sent again to the same peer, S4); turn: lang, list |
| body gates (体の門) | body, payload, peer | span: peer (what is left at the end of a round, S5a; carrying across rounds and stages, S5b); turn: body, payload |
| notes (知らせ, never stop) | compact-note, cut-note, plain-note, progress-note, token-advice, stall-watch, review-recorder, usage-note | span: progress-note ("N minutes left" → past due, S2), stall-watch (Stop with work left → the person's "go on", S3); turn: compact-note (template S8 exists, no confirmed case yet; moves to span when one appears), cut-note, plain-note, token-advice, review-recorder, usage-note |
| manners (作法) | plain-writing, report-manners, research-manners, requirements-manners | span: report-manners (S2); turn: plain-writing, research-manners, requirements-manners |
| review bodies (査読の体) | gatekeeper, peer, clusterer | turn: all |
| checking bodies (確かめの体) | replicator, blind-reader | turn: all |

vicara alone holds the gates on its registry (promise, anchor, ledger-watch, run-guard, defer, promo, publish, idle-note, usage-plan, shell-env,
policy, analogy), the resting gates kept off the registry with their code and tests (track, fixit, verify, recall,
abspath; see the table below), the verification documents and tools (`docs/`, `scripts/`) and the drafter body, and grows the candidates before they go
to maynae.

**Turn or span (2026-12-16).** Agreed by the owner on 2026-12-16. "Turn is enough" means the gate can judge from one
turn (or from what it already keeps in its own state file); "fix as a span" means the failure only shows across turns,
sessions or a compaction, so the gate needs the span notebook (maynae) and a clock watch. The basis is the letters
`~/handoff/2026-12-16-span-extract/table-span.md` (each scene with its value) and `~/handoff/2026-12-16-span-promises-v2.md`
(templates S1–S10). A span part of a maynae gate is built in maynae as a new gate named with `span-`, and the old gate's
wiring is not changed. The gates that only vicara holds, and the resting gates:

| gate | turn / span | basis |
|---|---|---|
| promise, anchor, ledger-watch, defer, promo, publish, analogy | turn | every scene in the letter is judged within a turn |
| run-guard | span | already spans by its state file (run start → end, S6); only a span-replay promise test is added |
| usage-plan | turn | judged from one file at each message (`usage/latest.json`); its own marks keep it to once per conversation |
| shell-env | turn | writes one line at the start of a conversation and judges nothing |
| idle-note | turn | no confirmed span case yet; template S8 exists (the night check's letter → SessionStart → was it read): moves to span when a case appears |
| policy | span | stops on a question → the person's next word (S3) |
| track (resting) | turn | the declared task → edits → the report; template S10 exists, no confirmed case yet; moves to span when one appears |
| fixit (resting) | turn | the first of a family → its second, across days and sessions; template S9 exists, no confirmed case yet; moves to span when one appears |
| abspath (resting) | turn | brought back; no span scene in the letter |
| verify (resting) | — | taken into hearsay as form 6 (owner, 2026-12-16) |
| recall (resting) | — | removed (owner, 2026-12-16); spans across a compaction are handled by S8 |

**Words for tests.**

| word | meaning |
|---|---|
| 稼働試験 (operation test) | a test that checks the thing works as its requirement says: a gate, manner or body, or a product feature |
| 約束試験 (promise test) | an operation test bound to a promise (PRM-) |
| 効いている約束 (effective promise) | a promise whose targets were all broken and each turned its named promise test red: a state of a promise, not a kind of test |

"契約試験" is not used (outside, "contract testing" means tests between services; `run_contract.mts` keeps the old name).
A **target** (的) is one line: where and how to break the code, which promise test must go red, which promise it guards.
It breaks the code, never the test. **Mutation testing** is the method: with every test green first, apply each target and
see whether its named promise test goes red; other tests going red too is not a failure. A promise has about 5 targets on
average (maynae: 143 promises, 711 targets), and each target restarts the test process, which is why it takes much longer
than the promise tests alone.

**Steps.** requirements → promises → bind operation tests (promise tests) → write targets → break and see red (effective).

**Where things live.** Promises, promise tests and targets live in each repo's `.vicara/ledger/` (the rule of 2026-12-10).
vicara holds only the runner that breaks, runs and judges, and its run records. The promise card keeps only what a person
reads; the link promise → promise tests moves to a new `bindings.json`. The link promise → target stays in `mutations.json`
(not duplicated); an operation test with no promise is one in `tests.json` that no binding names; the runner checks that
each target's `expect_red` is among its promise's bindings. Targets for manners and bodies run the AI through
`claude -p` on the subscription login, never an API key.

**Repairs still open (2026-12-14).** In this order: 1. the `bindings.json` runner; 2. fill maynae's bindings (its cards'
`check` field matches a test name in only 5 of 152); 3. move maynae's self-judging tests (`tests/test_requirements_data.ts`,
`tests/test_reachability.ts`) to vicara; 4. vicara runs maynae's 711 targets, group by group (never run automatically so
far); 5. point the judging tools (gate_rate, scorecard, gate_replay) at the collected audit logs; 6. targets for manners
and bodies (run first, before 2026-12-16 13:59 JST: the owner wants the weekly subscription used up to about 95% before
it resets); 7. publish vicara (2026-12-16).

## 日本語の決まり（要点）

1. 門の置き場は「何を見張るか」で決める。成果物はその repo の CI、AI の振る舞いは maynae か vicara（変異試験で腐らせない検証の門 4 本だけ vicara）。**変異試験そのもの（器・的の台帳・点検）は vicara だけのもので、公開版 maynae には入れない**（2026-12-05 オーナーさんの確認）。
2. repo・機械だけの決めは、一覧を repo に、止める仕組みを maynae に。repo の自前の hook は、戻せない害があって種を送ったものだけ、つなぎとして。
3. 門の種は、実例・回数・守りたい文・いまの守り方を便で maynae へ。作るかは[改善の流れの段の表](../../../docs/improvement-stages_ja.md)に従って決め、同じ便の末尾に書く。
4. 同じ決めを CI と hook の両方で見るときは、規則の表を 1 か所（見張る物の側）にし、もう一方は読むだけ。
5. **新しい門・agent・skill は、まず vicara で作る。** maynae へ出すのは、オーナーさんが名前ごとに公開してよいと決めたものだけ。決めは `vicara/oss/public.json` に行で書き（いつ・誰が・なぜ）、一覧に無い名前が maynae の木にあれば check_oss.mts が赤にする（2026-12-06、maynae を非公開に戻した日の決め）。
6. **すでに公開したものの直し（不具合・文面）は maynae で直し、vicara が取り込む。直しを名目にして新しい目的を足さない**（新しい目的は新しい門として 5 に従う）。
7. **役割（2026-12-14）**: maynae は走らせる側（門・作法・体を走らせ、監査ログを機微情報をフィルターして vicara へ送る）。vicara は良くする側（直す・候補を作る・引退させる・maynae を更新する・約束が効いているかを判じる）。**maynae が自分の門・作法・体を直したり判じたりしない。** ここの vicara は「vicara プラグインの入ったハーネス」のことで、PC やセッションではない。rust-idp・amate も同じ。maynae は submodule にせず、版を決めた写し（vendor/maynae）で取り込む。
8. **試験の言葉（2026-12-14）**: 要件どおり動くかを試すのが**稼働試験**。約束と結んだ稼働試験が**約束試験**。的で本体を壊すと名指しした約束試験が全部赤になった約束が**効いている約束**（試験の種類でなく約束の状態）。「契約試験」は使わない。
9. **置き場（2026-12-14）**: 約束・約束試験・的は各 repo の `.vicara/ledger/`。vicara には壊して走らせて判じる器と走行の記録だけ。約束カードは人が読む欄だけにし、約束→約束試験の結びは `bindings.json` へ（約束→的は mutations.json のまま、二重にしない）。作法と体の的は API キーでなくサブスクのログインの `claude -p` で回す。maynae の的は公開の木に置いたまま。**12-08 の線（公開の maynae に変異試験と vicara を書かない）は引退**（2026-12-14 オーナー: vicara と変異試験の仕組みは公開し、それを武器に宣伝する。vicara の公開は 12-16）。
10. **直す作業の順（2026-12-14 時点で未着手）**: bindings.json の器 → maynae の結びを埋める → maynae が自分を判じる試験を vicara へ → maynae の的 711 本を組ごとに回す → 判定の道具を集めた監査ログへ → 作法と体の的（12-16 13:59 の週のリセットまでにサブスクを約 95% まで使うので、先に回す）→ vicara の公開（12-16）。
11. **ターンで足りる門／スパンに直す門（2026-12-16、オーナー合意）**: 1 ターンで（または門が自分の状態の file に既に持つ物で）判じられる門は「ターンで足りる」。ターン・会話・圧縮をまたがないと形が見えない門は「スパンに直す」（maynae の帳面と時計の見張りを使う）。スパンに直す門は push・progress・bell・peer・progress-note・stall-watch、vicara だけの run-guard・policy。作法では report-manners をスパンに直す。abspath は戻してターンで足りる。hearsay（verify を形 6 として取り込む）・compact-note・idle-note・休みの track・fixit は、確かめた実例が 0 なのでターン（雛形 S1・S8・S10・S9 あり・実例が出たらスパンへ）。recall は削除。根拠は便 `~/handoff/2026-12-16-span-extract/table-span.md` と `~/handoff/2026-12-16-span-promises-v2.md`。maynae の門のスパンの部分は、名前に span を付けた新しい門として maynae で作り、元の門の配線は変えない。
12. **箱の名簿（2026-12-26）**: vicara が走らせる門（台本 × 時点）・作法・体・方針は、maynae の物も含めて `plugins/vicara/data/boxes.json` に 1 行ずつ在る（在る所・効く時点・効き方・的の在る所）。足す・外す・時点を変える PR は行も直す。もれは `node plugins/vicara/scripts/boxes.mts check` が言い、忘れると `test_boxes.ts` が赤になる。**CI の決まりは箱ではない**ので、workflow の名前の付いた段を `plugins/vicara/data/ci_rules.json` に 1 行ずつ置き（何が在ると赤か・的の在る所）、もれは同じ命令が言う。
