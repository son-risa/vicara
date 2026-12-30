// Messages shown to people, in English or Japanese, and the language switch (English is the default) (2026-10-05).
// The rule is the same as the gates' (plugins/vicara/hooks/lib/gate.mts の lang): MAYNAE_LANG → LC_ALL・LC_MESSAGES・LANG → English.
// The table is TypeScript (not JSON) so that a mistyped key is caught by the type checker. `{{name}}` is filled with a value.
// **Values that machines read stay English** (result words, reason codes); only what people read goes through this table.
// 人に見せる文を英語か日本語で引く表と、言語の切り替え（既定は英語）（2026-10-05）。
// 規則は門（plugins/vicara/hooks/lib/gate.mts の lang）と同じ: MAYNAE_LANG → LC_ALL・LC_MESSAGES・LANG → 英語。
// 表は JSON でなく TypeScript に置く（鍵の打ち間違いを型の検査器が捕まえる）。`{{名前}}` に値が入る。
// **機械が読む値は英語のまま**（結果の語・理由の鍵）。人が読む文だけがこの表を通る

export type Lang = "en" | "ja";

/** The language for messages / 文の言語 */
export function lang(env: NodeJS.ProcessEnv = process.env): Lang {
  const v = (env.MAYNAE_LANG ?? "").trim().toLowerCase();
  if (v) return v.startsWith("ja") ? "ja" : "en";
  for (const k of ["LC_ALL", "LC_MESSAGES", "LANG"]) {
    const w = (env[k] ?? "").trim().toLowerCase();
    if (w) return w.startsWith("ja") ? "ja" : "en";
  }
  return "en";
}

export const MESSAGES = {
  //   The ledger reader and the runner ／ 台帳の読み手と走らせ役
  "run.ledger_unreadable": { en: "Cannot read the ledger ({{ledger}}): {{error}}", ja: "台帳を読めない（{{ledger}}）: {{error}}" },
  "run.record_written": { en: "Run record: {{path}}", ja: "走行の記録: {{path}}" },
  //   End of a run (switch PR, 2026-10-06): CI reads the last line and the exit code (1 when any target is not red)
  //   走行の終わり（切り替えの PR、2026-10-06）: CI は最後の行と終了値を読む（赤でない的が 1 本でもあれば 1）
  //   Entry point: report-promises.ts (the promise report, 2026-10-06) ／ 入口: report-promises.ts（約束の報告、2026-10-06）
  "plain.internal_id": { en: "internal name without a definition: {{match}} (define it on first use, or use a plain word)", ja: "定義の無い内部の名前: {{match}}（初めて出る所で 1 行の定義を添えるか、ふつうの語にする）" },
  "plain.writer_history": { en: "the writer's history in a reader's document: {{match}} (write the current form only)", ja: "読み手の文書に書き手の経緯: {{match}}（今の形だけを書く）" },
  "plain.unanswerable": { en: "a question without choices: {{match}} (give choices, a recommendation and what each leads to)", ja: "選択肢の無い問い: {{match}}（選択肢・おすすめ・選ぶと何が起きるかを書く）" },
  "plain.nominalized_verb": { en: "a verb turned into a noun: {{match}} (write who does what)", ja: "動詞を名詞にした言い回し: {{match}}（誰が・何を・どうする の形にする）" },
  "plain.machine_notices": { en: "a machine that \"notices\": {{match}} (a fixed procedure reacts; it does not notice)", ja: "機械に「気づく」: {{match}}（決まった手順で動くものは「反応する」）" },
  "plain.kiku_verdict": { en: "a verdict word read the other way: {{match}} (use 妥当／不十分／判断できない)", ja: "判定に「効く／効かない」: {{match}}（「役に立つ」と逆に読まれる。妥当／不十分／判断できない を使う）" },
  //   Entry point: ratchet-grid.ts (G4-1) ／ 入口: ratchet-grid.ts（G4-1）
  "grid.no_grids": { en: "No grid declaration (grids.json) in {{data}}", ja: "{{data}} に升の宣言（grids.json）が無い" },
  "grid.unknown": { en: "No grid named {{name}} (declared: {{known}})", ja: "{{name}} という升は宣言されていない（宣言: {{known}}）" },
  "grid.unknown_kind": { en: "Grid {{grid}} names the kind {{kind}}, which kinds.json does not have", ja: "升 {{grid}} が、kinds.json に無い種類 {{kind}} を指している" },
  "grid.head": { en: "Grid {{name}}: {{label}} (● checked ○ placed but not checked ・ empty － does not apply)",
    ja: "升 {{name}}: {{label}}（● 確かめた中身がある ○ 中身はあるが確かめていない ・ 空いている － 当てはまらない）" },
  "grid.count": { en: "{{all}} cells: checked {{checked}} / not checked {{unchecked}} / empty {{empty}} / does not apply {{na}} (places only: a person decides what to add)",
    ja: "{{all}} 升: 確かめた {{checked}} ／ 確かめていない {{unchecked}} ／ 空き {{empty}} ／ 当てはまらない {{na}}（場所を示すだけ。何を足すかは人が決める）" },
  "grid.checked_of": { en: "checked {{checked}} of {{items}}", ja: "確かめた {{checked}}／中身 {{items}}" },
  "grid.waiting": { en: "candidates waiting: {{ids}}", ja: "待っている候補: {{ids}}" },
  "grid.unplaced": { en: "Open candidates not placed on any cell: {{n}} (a person places them; the grid does not guess)",
    ja: "どの升にも置いていない、開いている候補: {{n}} 件（置くのは人。器は推し量らない）" },
  "grid.problem": { en: "  data contradicts itself: {{problem}}", ja: "  データの食い違い: {{problem}}" },
  "plain.total": { en: "{{n}} candidates in {{files}} file(s) (candidates, not verdicts: read and decide)", ja: "{{files}} 本の文書で、候補 {{n}} 件（判定ではなく候補。読んで決める）" },
  "report.head": { en: "Promise report: declared checks {{checks}} (the checks the ledger declares; on ratchet's own ledger only names some mutation aims at, not every check the tests run) / mutations {{mutations}} (with a run record {{recorded}}, without {{unrecorded}}) / records read {{records}}",
    ja: "約束の報告: 宣言の検査 {{checks}}（台帳が宣言した検査。ratchet 自身の台帳では的が狙った名前だけで、試験が走らせる検査の全部ではない） ／ 壊し方 {{mutations}}（走行の記録あり {{recorded}}・無し {{unrecorded}}） ／ 読んだ記録 {{records}}" },
  "report.dead": { en: "Dead checks (every mutation aiming at it stays green): {{n}}", ja: "死んだ検査（狙う壊し方がどれも赤くならない）: {{n}}" },
  "report.retired": { en: "Declared check ids no mutation aims at (retired ids included: on ratchet's own ledger these are renamed or removed checks): {{n}}",
    ja: "狙う的の無い宣言の検査（退いた番号を含む。ratchet 自身の台帳では、名前を変えた・外した検査の番号）: {{n}}" },
  "report.overlap": { en: "Overlaps (the aim and other declared checks turn red): {{n}} (certain within the declared checks {{certain}}, lower bound {{lower}}: stopped early, short script, or a record from before early stops were marked)",
    ja: "重なり（狙いとほかの宣言の検査が赤くなる）: {{n}}（宣言の検査の中で確か {{certain}}・下限 {{lower}}: 早止め・短い台本・早止めを書く前の記録）" },
  "report.silent": { en: "Unaimed probes no check reacts to (missing promises): {{n}}. Unaimed probes in the ledger: {{unaimed}}{{note}}",
    ja: "どの検査も反応しない抜き打ち（足りない約束）: {{n}}。台帳の、約束を狙わない抜き打ち: {{unaimed}}{{note}}" },
  "report.equivalent": { en: "Mutations declared equivalent (not counted as dead, silent or a promise's targets): {{n}}; turned red (wrong declaration): {{red}}{{list}}", ja: "意味の同じ変異と宣言した壊し方（死んだ検査・反応しない壊し方・約束の的には数えない）: {{n}}。うち赤になった（宣言の誤り）: {{red}}{{list}}" },
  "report.silent_aimed": { en: "Mutations aimed at a promise that no check reacts to (dead candidates, kept apart from missing promises): {{n}}",
    ja: "約束を狙ったのに、どの検査も反応しない壊し方（死んだ検査の候補。足りない約束とは分ける）: {{n}}" },
  "report.silent_note": { en: " (with no unaimed probes, missing promises are not measured here)", ja: "（抜き打ちが無いので、足りない約束はここでは測っていない）" },
  "report.by_promise": { en: "Per promise (G2-1): active {{active}} — reacts {{effective}} / does not react {{dead}} / not yet tried {{unmeasured}} / no mutation yet {{no_target}}; not active {{other}}",
    ja: "約束ごと（G2-1）: 現役 {{active}} —— 反応する {{effective}} ／ 反応しない {{dead}} ／ まだ試していない {{unmeasured}} ／ 壊し方をまだ作っていない {{no_target}}。現役でない {{other}}" },
  "report.promise_dead": { en: "  does not react {{id}} ({{targets}} mutations, none red) {{text}}", ja: "  反応しない {{id}}（的 {{targets}} 本、どれも赤くならない）{{text}}" },
  "report.promise_pairs": { en: "Overlaps between promises (aiming at one turns a check of another red): {{n}} pairs; checks turned red that trace to no promise: {{orphan}}; mutations aimed at no promise: {{untraced}}",
    ja: "約束 × 約束の重なり（片方を狙うと、もう片方の検査も赤くなる）: {{n}} 組。どの約束にも引けない巻き添えの検査: {{orphan}}。約束を指さない的: {{untraced}}" },
  "report.promise_intended": { en: "Declared intended overlaps (defence in depth; left out of the pairs above): {{n}} pairs", ja: "宣言した意図した重なり（多層防御。上の組から外した）: {{n}} 組" },
  "report.causes": { en: "  candidate causes: {{causes}}", ja: "  原因の候補: {{causes}}" },
  "report.granularity": { en: "Granularity candidates (a person decides, by re-running): merge {{merge}} / split {{split}}", ja: "粒度の直しの候補（決めるのは人。当て直して確かめる）: まとめる {{merge}} ／ 分ける {{split}}" },
  "report.promise_pair_intended": { en: "  declared {{from}} → {{to}}: {{n}} mutations (certain {{certain}})", ja: "  宣言 {{from}} → {{to}}: 的 {{n}} 本（確か {{certain}}）" },
  "report.more": { en: " … and {{n}} more (--top to list more)", ja: " …ほか {{n}}（--top で増やせる）" },
  "report.single_breakers": { en: "Active promises broken in only one way (rule 2 of making mutations: make several per promise): {{n}} {{ids}}", ja: "壊し方が 1 通りだけの現役の約束（作り方の決まり ②: 1 つの約束から何通りも）: {{n}} {{ids}}" },
  "report.conflicts": { en: "Declared conflicts between active promises (both cannot hold; which wins is decided by priority, G9): {{n}} {{pairs}}", ja: "両立しない現役の約束の組（宣言。どちらを採るかは優先順位で決める、G9）: {{n}} {{pairs}}" },
  "report.promise_pair": { en: "  {{from}} → {{to}}: {{n}} mutations (certain {{certain}})", ja: "  {{from}} → {{to}}: 的 {{n}} 本（確か {{certain}}）" },
  "report.pair": { en: "  {{n}} × {{aim}} → {{coll}}", ja: "  {{n}} 回 {{aim}} → {{coll}}" },
  "decl.mismatch": { en: "The declarations do not agree:", ja: "宣言の食い違い:" },
  //   Entry points: compare-runs.ts・ratchet-target.ts ／ 入口: compare-runs.ts・ratchet-target.ts
  "compare.need_count": { en: "Write the number of targets to pick (a positive integer) after --select", ja: "--select の後ろに、選ぶ本数（正の整数）を書くこと" },
  "target.same": { en: "Same (rebuilding does not change it)", ja: "同じ（作り直しても変わらない）" },
  "target.differ": { en: "Different: rebuild with node packages/core/bin/ratchet-target.ts", ja: "違う: node packages/core/bin/ratchet-target.ts で作り直すこと" },
  //   The parts of the mutation tool have their own table in req-tools; these stay for the table's own test ／ 変異試験の道具の文は req-tools の表に在る。ここに残すのは、表そのものの試験が引く分
  "requires.unknown_name": { en: "no way to check the requires name {{name}}", ja: "requires の名前 {{name}} の確かめ方を持っていない" },
  "promise.id": { en: "promise id does not fit PRM-<number>: {{id}}", ja: "約束の id が PRM-<数> の形に合わない: {{id}}" },
  "promise.not_object": { en: "promise {{id}} is not an object", ja: "約束 {{id}} がカード（object）でない" },
  "promise.field": { en: "promise {{id}} has no {{field}}", ja: "約束 {{id}} に {{field}} が無い" },
  "promise.enum": { en: "promise {{id}}: {{field}} is {{value}} (allowed: {{allowed}})", ja: "約束 {{id}} の {{field}} が {{value}}（使える値: {{allowed}}）" },
  "promise.origin": { en: "promise {{id}}: origin needs repo, commit (7–40 hex) and date (YYYY-MM-DD)", ja: "約束 {{id}} の origin に repo・commit（16 進 7〜40 字）・date（YYYY-MM-DD）が要る" },
  "promise.retirement": { en: "promise {{id}} is retired without a retirement record (date, reason, approval, successors)", ja: "約束 {{id}} が引退しているのに、引退の記録（date・reason・approval・successors）が無い" },
  "promise.successors": { en: "promise {{id}}: retirement.successors must be a list", ja: "約束 {{id}} の retirement.successors が並びでない" },
  "promise.no_successor": { en: "promise {{id}} retired with no successor and no retirement.no_successor reason", ja: "約束 {{id}} が後継なしで引退しているのに、retirement.no_successor の理由が無い" },
  "promise.successor_unknown": { en: "promise {{id}}: successor {{successor}} is not in the ledger", ja: "約束 {{id}} の後継 {{successor}} が台帳に無い" },
  "promise.successor_self": { en: "promise {{id}} names itself as its successor", ja: "約束 {{id}} が自分を後継にしている" },
  "promise.stray": { en: "promise {{id}} has {{field}} but its state is {{state}}", ja: "約束 {{id}} は状態が {{state}} なのに {{field}} を持つ" },
  "promise.held": { en: "promise {{id}} is held without a hold record (date, reason, until)", ja: "約束 {{id}} が保留なのに、保留の記録（date・reason・until）が無い" },
  "promise.spec": { en: "promise {{id}}: spec must be a non-empty list of distinct design item numbers (D-<number>)", ja: "約束 {{id}} の spec が、設計書の項目の番号（D-<数>）の重ならない並びでない" },
  "promise.overlaps": { en: "promise {{id}}: overlaps must be a non-empty list of {with: another promise in the ledger, reason}", ja: "約束 {{id}} の overlaps が、{with: 台帳のほかの約束, reason: 理由} の並びでない" },
  "promise.conflicts": { en: "promise {{id}}: conflicts must be a non-empty list of {with: another promise in the ledger, reason}", ja: "約束 {{id}} の conflicts が、{with: 台帳のほかの約束, reason: 理由} の並びでない" },
  "promise.rejected_reason": { en: "promise {{id}} is rejected without a reason", ja: "約束 {{id}} が不採用なのに理由（reason）が無い" },
  "promise.approval_kind": { en: "promise {{id}}: the approval must be of the promise's kind ({{kind}})", ja: "約束 {{id}} の承認が、約束の種類（{{kind}}）の承認でない" },
  "promise.approval_by": { en: "promise {{id}}: the approval needs who approved (by)", ja: "約束 {{id}} の承認に、誰が承認したか（by）が無い" },
  "promise.approval_dual": { en: "promise {{id}}: a dual approval needs two different people", ja: "約束 {{id}} の二者の承認に、別の 2 人が要る" },
  "promise.approval_reason": { en: "promise {{id}}: an expert approval needs the expert's reason", ja: "約束 {{id}} の専門家の承認に、専門家の理由（reason）が要る" },
  "promise.schema_lowered": { en: "the ledger's promises.json no longer declares \"_schema\": 2 (the card rules would switch off)", ja: "台帳の promises.json が \"_schema\": 2 を宣言しなくなった（カードの決まりが外れる）" },
  "promise.dropped": { en: "promise {{id}} was removed from the ledger (retire or reject it instead; ids are never reused)", ja: "約束 {{id}} が台帳から消えた（引退か不採用にする。id は使い回さない）" },
  "promise.text_changed": { en: "promise {{id}}: the text of a promise past candidate changed (retire it and add a new one)", ja: "約束 {{id}}: 候補でない約束の文が変わった（引退と追加の組で変える）" },
  "promise.bad_move": { en: "promise {{id}}: state cannot move from {{from}} to {{to}}", ja: "約束 {{id}}: 状態を {{from}} から {{to}} へは移せない" },
  "promise.kind_lowered": { en: "promise {{id}}: kind lowered from {{from}} to {{to}} without kind_lowered.reason", ja: "約束 {{id}}: 種類を {{from}} から {{to}} へ軽くしたのに kind_lowered.reason が無い" },
  //   The review loop's records (review-rounds.ts) ／ 査読の輪の記録（review-rounds.ts）
  "rounds.findings_not_list": { en: "findings must be a list", ja: "findings は配列であること" },
  "rounds.id_bad": { en: "finding id is missing or repeated: {{id}}", ja: "指摘の id が無いか重なる: {{id}}" },
  "rounds.kind_bad": { en: "{{id}}: kind must be repair, insurance or unpinned", ja: "{{id}}: kind は repair・insurance・unpinned のどれか" },
  "rounds.evidence_empty": { en: "{{id}}: evidence is empty", ja: "{{id}}: evidence が空" },
  "rounds.file_missing": { en: "{{id}}: {{file}} is not in the tree of {{sha}}", ja: "{{id}}: {{file}} が {{sha}} の木に無い" },
  "rounds.find_empty": { en: "{{id}}: find is empty", ja: "{{id}}: find が空" },
  "rounds.find_not_one": { en: "{{id}}: the text must sit on exactly 1 line of {{file}}, found {{n}}: {{text}}", ja: "{{id}}: 字面は {{file}} のちょうど 1 行に在ること。{{n}} 行に在った: {{text}}" },
  "rounds.follows_missing": { en: "follows: no record {{key}}", ja: "follows: 記録 {{key}} が無い" },
  "rounds.follows_no_finding": { en: "follows: record {{key}} has no finding {{finding}}", ja: "follows: 記録 {{key}} に指摘 {{finding}} が無い" },
  "rounds.follows_cause_bad": { en: "follows: record {{key}}: write either finding or cause \"ci\" (a round started by CI going red), not {{cause}}", ja: "follows: 記録 {{key}}: finding か cause \"ci\"（CI の赤から始まった巡）のどちらか一方を書くこと。{{cause}} ではない" },
  "rounds.scope_missing": { en: "round 1 needs scope (the files, and who can make the input by what path)", ja: "1 巡目は scope が要る（file と、誰がどの道で入力を作れるか）" },
  "rounds.base_missing": { en: "base is missing: write the merge base when the record is written (git merge-base origin/main {{sha}})", ja: "base が無い: 記録を書く時の merge base を書くこと（git merge-base origin/main {{sha}}）" },
  "rounds.need_key": { en: "Pass --key <record key> or --check <record file>", ja: "--key <記録の鍵> か --check <記録の file> を渡すこと" },
  "rounds.no_record": { en: "No record {{key}} in {{dir}}", ja: "{{dir}} に記録 {{key}} が無い" },
  "rounds.problems": { en: "The record has {{n}} problem(s):", ja: "記録に誤りが {{n}} つ:" },
  "rounds.ok": { en: "The record's fields are well-formed", ja: "記録の欄の形は正しい" },
  "rounds.advice_closed": { en: "No findings: the loop is closed", ja: "指摘なし: 輪は閉じた" },
  "rounds.advice_continue": { en: "Go on: there is a repair, or an unpinned line this PR added", ja: "続けてよい: repair があるか、この PR が足した行が縛られていない" },
  "rounds.advice_stop_stocktake": { en: "Stop: every finding is an unpinned line the previous round's fix added. Send them to the stocktake (TODO), not to a fixing branch", ja: "止める: 指摘は全部、前の巡の直しが足した行が縛られていないもの。直しの枝でなく棚卸し（TODO）へ" },
  "rounds.advice_stop_separate_pr": { en: "Stop: every finding is insurance. Do it in a separate PR if at all", ja: "止める: 指摘は全部保険。やるなら別の PR で" },
  "rounds.advice_shrink": { en: "Shrink: every finding is about what the previous round added. Make the previous fix smaller rather than adding to it", ja: "縮める: 指摘は全部、前の巡が足した所について。直しを足すより、前の直しを小さくする" },
  "rounds.advice_stop": { en: "Stop: no row of the table says to go on", ja: "止める: 表のどの行も続けてよいと言わない" },
  "rounds.repeats": { en: "Files that kept drawing findings (counted from the records; before fixing, ask whether the approach in them is wrong):",
    ja: "指摘が続いた file（記録から数えた。直す前に、そこの作りが誤っていないかを考える）:" },
  "rounds.repeat_row": { en: "  {{file}}: {{run}} rounds in a row up to this one ({{rounds}} rounds, {{findings}} findings in all)",
    ja: "  {{file}}: この巡まで {{run}} 巡続けて（全部で {{rounds}} 巡・{{findings}} 件）" },
  "rounds.line": { en: "round {{round}} / findings {{n}} / advice: {{advice}}", ja: "巡 {{round}} ／ 指摘 {{n}} ／ 助言: {{advice}}" },
  //   Entry point: review-record.ts ／ 入口: review-record.ts
  "record.usage": { en: "usage: review-record.ts --by NAME --inputs TEXT (--findings FILE | --none) [--follows KEY[:FINDING|:ci]]... [--session ID] [--note TEXT] [--repo DIR] [--base REF] [--replace]",
    ja: "使い方: review-record.ts --by 名前 --inputs 読んだもの (--findings file | --none) [--follows 鍵[:指摘|:ci]]... [--session ID] [--note 文] [--repo 道] [--base 枝] [--replace]" },
  "record.findings_or_none": { en: "Pass exactly one of --findings FILE (the findings as a JSON list) or --none (you read it and found nothing)",
    ja: "--findings file（指摘の JSON の配列）か --none（読んで指摘が無かった）のどちらか 1 つを渡すこと" },
  "record.findings_unreadable": { en: "Could not read the findings {{file}}: {{err}}", ja: "指摘 {{file}} を読めない: {{err}}" },
  "record.findings_empty": { en: "{{file}} is not a list with at least 1 finding (for none, pass --none)", ja: "{{file}} は指摘 1 件以上の配列でない（無いなら --none）" },
  "record.dirty": { en: "The working tree has uncommitted changes to tracked files: commit first, so the key is the one that gets pushed ({{repo}})",
    ja: "追跡下の file に commit していない変更がある。押す鍵と同じになるよう先に commit すること（{{repo}}）" },
  "record.no_git": { en: "Not a git repository with a commit: {{repo}}", ja: "commit のある git の置き場でない: {{repo}}" },
  "record.no_base": { en: "No merge base with {{base}} (fetch it, or pass --base)", ja: "{{base}} との merge base が無い（fetch するか --base を渡す）" },
  "record.exists": { en: "A record already sits under this key: {{path}} (pass --replace to overwrite it)", ja: "この鍵の記録が既にある: {{path}}（上書きするなら --replace）" },
  "record.written": { en: "Wrote {{path}} (sha {{sha}}, {{n}} changed file(s), {{f}} finding(s))", ja: "{{path}} を書いた（sha {{sha}}・変えた file {{n}}・指摘 {{f}}）" },
  //   Entry point: gate-presearch.ts ／ 入口: gate-presearch.ts
  "presearch.head": { en: "A machine searched the records before you started. These lines are candidates for stage 2, not the answer. Read them first; you may still search on your own, and write the scope you searched",
    ja: "門番が起きる前に、機械が記録を探した。並べた行は段 2 の候補で、答えではない。先に読むこと。自分でも探してよい。探した範囲は判定に書くこと" },
  "presearch.keys": { en: "Keys taken from the task: {{keys}}", ja: "課題文から拾った鍵: {{keys}}" },
  "presearch.scope": { en: "Searched: {{scope}}", ja: "探した範囲: {{scope}}" },
  "presearch.sep": { en: "; ", ja: "／" },
  "presearch.scope_handoff": { en: "{{n}} text files under {{dir}} changed in the last {{days}} days (under 1 MB)", ja: "{{dir}} の {{days}} 日以内に変わった文書 {{n}} 本（1 MB 未満）" },
  "presearch.scope_review": { en: "{{n}} review records under {{dir}} changed in the last {{days}} days", ja: "{{dir}} の {{days}} 日以内に変わった査読の記録 {{n}} 本" },
  "presearch.scope_git": { en: "commit subjects of the last {{days}} days in {{dir}} ({{n}} commits)", ja: "{{dir}} の {{days}} 日以内の commit の題 {{n}} 本" },
  "presearch.hits": { en: "Hits: {{total}} lines (shown {{shown}}, newest files first)", ja: "当たり: {{total}} 行（うち {{shown}} 行を表示。新しい file から）" },
  "presearch.none": { en: "Hits: 0 lines. Not found in the searched scope (this is not proof that the answer is nowhere)", ja: "当たり: 0 行。探した範囲には無かった（どこにも無いことの証明ではない）" },
  "presearch.no_keys": { en: "No key (sha, #PR, file name) in the task; nothing searched", ja: "課題文に鍵（sha・#PR・file の名前）が無い。探していない" },
  //   Others ／ その他
  "shadow.no_landed_hit": { en: "no landed/hit fields (a record from before stage 4)", ja: "landed・hit の欄が無い（段4 より前の記録）" },
  "content_key.unavailable": { en: "Could not get the key (git is unavailable, or 0 tracked files): {{root}}", ja: "鍵を取れなかった（git が使えない、または追跡下の file が 0）: {{root}}" },
  //   The drift check of another system's ledger: system-drift.ts ／ 別のシステムの結びの台帳のずれの照合: system-drift.ts
  "system_drift.usage": { en: "usage: system-drift.ts (--system NAME --repo DIR | --ledger DIR [--repo DIR] [--system NAME]) [--json]", ja: "使い方: system-drift.ts (--system 名前 --repo 道 | --ledger 道 [--repo 道] [--system 名前]) [--json]" },
  "system_drift.no_ledger_dir": { en: "The ledger folder given with --ledger is missing: {{dir}}", ja: "--ledger で渡した台帳の folder が無い: {{dir}}" },
  "system_drift.no_system": { en: "No system folder or system.json: {{dir}}", ja: "システムの folder か system.json が無い: {{dir}}" },
  "system_drift.no_repo": { en: "The repository to check is not a git working tree: {{repo}}", ja: "照らす相手の repo が git の作業木でない: {{repo}}" },
  "system_drift.no_ledger": { en: "The ledger folder is missing ({{dir}}), and system.json does not say \"ledger\": \"pending\"", ja: "台帳の folder が無い（{{dir}}）。system.json に \"ledger\": \"pending\" とも書いていない" },
  "system_drift.summary": { en: "{{system}}: {{items}} checks, {{problems}} problems{{pending}}", ja: "{{system}}: 照合 {{items}} 項目、ずれ {{problems}} 件{{pending}}" },
  "system_drift.pending": { en: " (ledger not moved in yet)", ja: "（台帳はまだ移していない）" },
  "system_drift.bad_ledger": { en: "Could not read the ledger file {{file}}: {{why}}", ja: "台帳の file が読めない（{{file}}）: {{why}}" },
  "system_drift.target": { en: "target {{i}} ({{promise}})", ja: "的 {{i}}（{{promise}}）" },
  "system_drift.a_no_file": { en: "no such file: {{file}}", ja: "file が無い: {{file}}" },
  "system_drift.a_count": { en: "find occurs {{n}} times in {{file}} (not once): {{first}}", ja: "find が {{file}} に {{n}} 回（1 回でない）: {{first}}" },
  "system_drift.c_no_promise": { en: "points to a promise that does not exist: {{p}}", ja: "在らない約束を指す: {{p}}" },
  "system_drift.c_retired": { en: "points to a retired promise: {{p}}", ja: "引退した約束を指す: {{p}}" },
  "system_drift.c_no_test": { en: "waits for a test that does not exist: {{t}}", ja: "在らない試験を待つ: {{t}}" },
  "system_drift.c_no_check": { en: "the check's test is not in tests.json: {{c}}", ja: "check の試験が tests.json に無い: {{c}}" },
  "system_drift.c_no_successor": { en: "points to a successor that does not exist: {{s}}", ja: "在らない後継を指す: {{s}}" },
  //   The usage status line: usage-line.ts ／ 使用率の status line: usage-line.ts
  "usage.label": { en: "7d {{seven}}", ja: "7日 {{seven}}" },
  "usage.label_five": { en: " · 5h {{five}}", ja: " · 5時間 {{five}}" },
  "usage.unknown": { en: "usage ―", ja: "使用率 ―" },
  "usage.hourly_over": { en: " · last hour ${{usd}} (over ${{limit}})", ja: " · この1時間 ${{usd}}（目安 ${{limit}} 超え）" },
  //   The week's usage read back: usage_report.mts ／ 週の使用量を読む道具: usage_report.mts
  "usage.report_line": { en: "Week {{seven}}% ({{left}}% left, resets in {{days}}d {{hours}}h) · up to {{per_day}}% a day · today {{today}} | today's shares: {{shares}}",
    ja: "週 {{seven}}%（残り {{left}}%、リセットまで {{days}} 日 {{hours}} 時間）・1 日 {{per_day}}% まで・今日 {{today}}｜今日の割合: {{shares}}" },
  "usage.report_head": { en: "| Conversation | Today | Today, USD | Week | Week, USD |", ja: "| 会話 | 今日の割合 | 今日の額 | 今週の割合 | 今週の額 |" },
  "usage.report_other": { en: "other", ja: "ほか" },
  "usage.report_none": { en: "No usage of this window yet (usage/latest.json).", ja: "この枠の使用率がまだ無い（usage/latest.json）。" },
  //   Plain-writing tools: plain-cards.ts, plain-replay.ts ／ わかりやすさの道具: plain-cards.ts・plain-replay.ts
  "plain.cards_summary": { en: "{{cards}} cards, {{errors}} errors", ja: "{{cards}} 枚、誤り {{errors}} 件" },
  "plain.replay_summary": { en: "Records {{files}} (within {{days}} days) / replies {{replies}} (with a draft frame {{withDraft}}, with a hit {{withAny}}) / user messages {{prompts}} (read as asking for a text {{asks}})",
    ja: "記録 {{files}} 本（{{days}} 日以内）／ 返事 {{replies}} 件（文面の枠あり {{withDraft}}・当たりあり {{withAny}}）／ 利用者の発言 {{prompts}} 件（文面の相談と読んだ {{asks}}）" },
  "plain.replay_row": { en: "  {{key}} hits {{hits}} / replies {{replies}}  e.g. {{samples}}", ja: "  {{key}} 当たり {{hits}} ／ 返事 {{replies}}  例: {{samples}}" },
  "plain.replay_ask": { en: "  Read as asking for a text: {{text}}", ja: "  相談と読んだ発言: {{text}}" },
  "deps.need_plugin": { en: "Pass the distribution root (plugins/vicara)", ja: "配布物の根（plugins/vicara）を渡してください" },
} as const satisfies Record<string, { en: string; ja: string }>;

export type MsgKey = keyof typeof MESSAGES;

/** The message for `key` in the chosen language, with values filled in / 選んだ言語の文に値を入れて返す */
export function msg(key: MsgKey, vals: Record<string, string | number> = {}, l: Lang = lang()): string {
  let s: string = MESSAGES[key][l];
  for (const [k, v] of Object.entries(vals)) s = s.split("{{" + k + "}}").join(String(v));
  return s;
}

/** Reason codes written to run records (English; machines read these) / 走行の記録に書く理由の鍵（英語。機械が読む） */
export type ReasonCode = "requires_missing" | "setup_failed" | "baseline_incomplete" | "baseline_not_pass" | "harness_error";

/** An error that carries a message key, so tests can check the key instead of the wording
 *  文の鍵を持つエラー（試験が言い回しでなく鍵で確かめられる） */
export class KeyedError extends Error {
  readonly key: MsgKey;
  constructor(key: MsgKey, vals: Record<string, string | number> = {}) {
    super(msg(key, vals));
    this.key = key;
  }
}
