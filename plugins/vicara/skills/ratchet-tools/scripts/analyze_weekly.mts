// Weekly analysis: usage.jsonl -> summary.json (P4, 2026-11-14: rewritten from analyze_weekly.py as is).
// 週次分析: usage.jsonl → summary.json（P4、2026-11-14: analyze_weekly.py をそのまま書き直した）
// 毎週月曜9時に scheduled_task から呼ばれる想定。
//
// 発見者: 記録の外 —— 同上。2026-08-09T11:30 に既存ファイルとして一覧に出る
//
// The parts that make node behave as Python did (JSON with int and float kept apart, repr, fromisoformat, round, argparse)
// live in import_usage.mts, which this file imports as the Python one imported import_usage.py.
// node を Python と同じに振る舞わせる部品（int と float を分けた JSON・repr・fromisoformat・round・argparse）は
// import_usage.mts に在る。Python 版が import_usage.py を import していたのと同じく、ここから import する。
import { existsSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  KeyMap, PyErr, PyFloat, SysExit, US_DAY, argparse, checkValidFrom, cmpCp, expandUser, finish, fixed, floatRepr, floorDiv,
  fromIsoformat, get, hkey, isDict, isoUtc, items, iter, lines, loadPlatform, normalize, noteTruncation, nowUs, num, osErr, pathJoin,
  print, pyDumps, pyEq, pyInt, pyJoin, pyLoads, pyPath, pyRepr, pyRound, pySorted, pyStr, pyStrip, pyLt, readText, truthy, tupleKey,
  typeName, uniq, EMAIL_RE, mkdirs,
} from "./import_usage.mts";
import type { PyDict, PyVal } from "./import_usage.mts";

function dataDir(): string {
  const raw = pyStrip(process.env.SKILL_OPS_DATA ?? "");
  if (!raw) {
    // 実行系が供給していれば SKILL_USAGE_LOG が設定される。両方無いときに
    //   保存先だけを案内すると、供給されているのに気づかず手作業に走る
    throw new SysExit("使用記録の在りかが分かりません。\n"
      + "  実行系が供給しているなら SKILL_USAGE_LOG が設定されているはず。"
      + " platform/<名前>.json の usage_log.supplied_path を確認する\n"
      + "  自己申告ログを見るなら SKILL_OPS_DATA に保存先を設定する\n"
      + "  ファイルを直接渡すなら --from <path> --platform <名前>");
  }
  const d = expandUser(pyPath(raw));
  mkdirs(d);
  return d;
}


function loadEntries(path: string): PyVal[] {
  if (!existsSync(path)) return [];
  return lines(readText(path, true)).filter((l) => pyStrip(l)).map((l) => pyLoads(l));
}

//   load_supplied's function attributes, which main reads with getattr(…, default) / load_supplied の関数属性。main が既定値つきの getattr で読む
type LoadState = {
  no_supply?: string; truncated?: number; truncation_declared?: boolean; at_limit_names?: string[]; generated?: string[];
  meta_version?: PyVal; generated_valid_from?: Map<string, number>; vf_declared?: boolean; stale_generated?: string[];
  masked_total?: number; dropped_total?: number; at_limit?: boolean;
};
const LS: LoadState = {};

/**
 * 実行系が供給したファイルを、その場で読む。
 * **取り込み step を挟まない。** 利用者に手作業をさせないため、
 * サンドボックスに置かれたファイルを直接読めるようにしてある。
 *
 * 無い / 空のときに黙って通さない。
 *   無い  … 供給されていない。ターンが終わって消えた可能性もある
 *   空    … 供給はされたが中身が無い
 * どちらも「分析して0件だった」とは違う。混ぜると
 * 「使われたスキルは0件」と読まれる
 */
function loadSupplied(path: string, platform: string, supplied = true): PyDict[] {
  const prof = loadPlatform(platform);
  if (!existsSync(path)) {
    // **供給経路では配管の故障。** skill-ops が動いている以上、供給は
    //   最低1件ある（実行系の訂正 2026-08-15）。無いのは、書き込みが
    //   例外を投げたか監査が読めないか。rc=0 で「未実施」を返すと、
    //   **故障と「本当に何も無かった」が cron から見分けられない。**
    //   Result 形で足りるのは読む人がいる前提で、cron では成り立たない
    if (supplied) {
      throw new SysExit(`使用記録が見つからない: ${path}\n`
        + "  **配管の故障を疑うこと。** skill-ops が動いている以上、供給は最低1件ある。\n"
        + "  書き込みが例外を投げたか、監査ログが読めていない。\n"
        + "  **分析は実施していない。**");
    }
    print(`  記録が無い: ${path}（手で指定した経路。入力の問題）`);
    LS.no_supply = "記録が無い";
    return [];
  }
  let raw = lines(readText(path, true)).filter((l) => pyStrip(l)).map((l) => pyLoads(l));
  if (!raw.length) {
    if (supplied) {
      throw new SysExit(`使用記録が空: ${path}\n`
        + "  **配管の故障を疑うこと。**（上と同じ理由）\n"
        + "  **分析は実施していない。**");
    }
    print(`  記録が空: ${path}（手で指定した経路。入力の問題）`);
    LS.no_supply = "記録が空";
    return [];
  }
  // 形の確認。実行系によっては、パッチ未適用時に**エラーを返さず**
  //   別の形 (通常の監査 JSON) を返すことがある。取り込み側で気づけない
  // **打ち切りの申告は行として来る。** 静的なプロファイルには書けない
  //   (ターンごとに変わる)。skill を持たないので、先に仕分ける
  const meta = raw.filter((r) => pyEq(get(r, "record_type"), "meta"));
  raw = raw.filter((r) => !pyEq(get(r, "record_type"), "meta"));
  // **truncated は旗であって件数ではない** (実行系の変更 2026-08-14)。
  //   以前は件数のつもりの整数だったが、上限到達を limit+1 で探る実装
  //   なので件数を表せていなかった。0/1 として読む
  LS.truncated = meta.some((m) => truthy(get(m, "truncated"))) ? 1 : 0;
  LS.truncation_declared = meta.length > 0;
  // **at_limit は切られた入力の名前の配列。** supplies / samples / uses。
  //   空のときはキーごと出ない。真偽値ではないので `== True` で比べない
  const names: string[] = [];
  for (const m of meta) {
    const v = get(m, "at_limit");
    if (Array.isArray(v)) names.push(...v.map(pyStr));
    else if (truthy(v)) names.push("(不明)");   // 旧形式の真偽値
  }
  LS.at_limit_names = [...new Set(names)].sort(cmpCp);
  // **欄の分類。** stamped は ts で切れる、generated は版に支配される
  const gen: string[] = [];
  for (const m of meta) {
    const g = get(m, "generated");
    gen.push(...(truthy(g) ? iter(g) : []).map(pyStr));
  }
  LS.generated = [...new Set(gen)].sort(cmpCp);
  LS.meta_version = meta.map((m) => get(m, "meta_version")).find(truthy) ?? null;
  // **生成される欄は、版で下限を持つ。時刻ではない（実行系の提案 2026-08-15）。**
  //   時刻で持つには「この写しがいつ生成されたか」が要るが、meta 行に生成時刻は
  //   無い。外から持ってくると、今日直した混同（行の ts と写しの時刻）を
  //   再導入する。**支配するのが版なら、判定も版で行う。**
  const gvf = new Map<string, number>();
  for (const m of meta) {
    const g = get(m, "generated_valid_from");
    for (const [k, v] of truthy(g) ? items(g) : []) {
      try {
        const x = pyInt(v), old = gvf.get(k) ?? 0;
        gvf.set(k, x >= old ? x : old);
      } catch (e) {
        if (!(e instanceof PyErr && (e.pyType === "TypeError" || e.pyType === "ValueError"))) throw e;
      }
    }
  }
  LS.generated_valid_from = gvf;
  // **件数は下限値のことがある。** 実行系は上限+1件を取って超過の有無を
  //   見ており、正確な数を数える口が無い (申告 2026-08-14)。
  //   塞ぐ規則は truncated > 0 で働くが、大きさを信用してはいけない

  if (!raw.length) {
    if (supplied) throw new SysExit(`使用記録が meta 行だけ: ${path}\n  **配管の故障を疑うこと。**\n  **分析は実施していない。**`);
    print(`  記録が meta 行だけ: ${path}（手で指定した経路）`);
    LS.no_supply = "記録が meta 行だけ";
    return [];
  }
  if (!contains0(raw[0], "skill")) {
    throw new SysExit(`usage_log 形式ではない: ${path}\n`
      + `  先頭行の欄: ${pyRepr(pySorted(iter(raw[0])))}\n`
      + "  出力側の状態を確認すること。実行系によってはエラーを返さず別の形を返す\n"
      + "  **分析は実施していない。**");
  }
  const ul0 = get(prof, "usage_log");
  const ulProf = truthy(ul0) ? ul0 : new Map();
  const vf0 = get(ulProf, "field_valid_from");
  const vf = truthy(vf0) ? vf0 : new Map();
  LS.vf_declared = truthy(vf);
  const nowIso = isoUtc(nowUs());
  for (const [field, bound] of items(vf)) {
    if (pyGt(bound, nowIso)) {
      // 境界が未来なら全行が対象外になる。安全側だが、まず誤記を疑う
      print(`  [注意] ${field} の有効開始 ${pyStr(bound)} が未来。全行から外れる (いま ${[...nowIso].slice(0, 16).join("")}Z)`);
    }
  }
  // **設定の誤りとして落とす。** 生成される欄に ts の刃を入れさせない
  checkValidFrom(vf, LS.generated);
  // **版が下限に満たない欄を落とす。** 写しが自分で答えを持つので外の情報は要らない
  const mv = LS.meta_version;
  const stale = [...gvf].filter(([, need]) => mv === null || pyLt(mv, need)).map(([k]) => k).sort(cmpCp);
  LS.stale_generated = stale;
  if (stale.length) {
    // **黙って落とさない。** どの欄がなぜ信用できないかを言う
    print(`  [注意] 生成方法が変わる前の写し。${stale.join(", ")} を外した `
      + `(この写しは meta_version ${pyStr(mv)}、必要な版は ${stale.map((k) => `${k}≥${gvf.get(k)}`).join(", ")})`);
  }
  const out: PyDict[] = [];
  const dropped = new Set<string>();
  const masked = new Map<string, number>(), unjudged = new Map<string, number>();
  for (const r of raw) {
    const [n, d, m, u] = normalize(r, get(prof, "platform", platform), vf);
    for (const k of stale) n.delete(k);
    out.push(n);
    for (const x of d) dropped.add(x);
    for (const f of m) masked.set(f, (masked.get(f) ?? 0) + 1);
    for (const f of u) unjudged.set(f, (unjudged.get(f) ?? 0) + 1);
  }
  LS.masked_total = [...masked.values()].reduce((s, x) => s + x, 0);
  LS.dropped_total = dropped.size;
  for (const [f, c] of [...unjudged].sort((a, b) => cmpCp(a[0], b[0]))) {
    // **判定できなかったことを言う。** 落としていないので値は残っている
    print(`  [注意] ${f} の有効開始を ${c} 行で判定できなかった `
      + "(ts が無いか、時刻として読めない)。**値は残している** — "
      + "落とすと「伏せた」と「供給されなかった」が区別できなくなる");
  }
  for (const [f, c] of [...masked].sort((a, b) => cmpCp(a[0], b[0]))) {
    print(`  [注意] ${f} を ${c} 行から外した (有効開始 ${pyStr(get(vf, f))} より前。値は入っているが実態を表さない)`);
  }
  if (dropped.size) {
    // 黙って捨てない。判定が未実施になる原因がここにあることが多い
    print(`  [注意] 知らない欄を落とした: ${[...dropped].sort(cmpCp).join(", ")}`);
  }
  // 網羅性について言えることを言う。主経路にこの確認が無かった
  const tr = get(ulProf, "truncation");
  const lim = get(truthy(tr) ? tr : new Map(), "source_limit");
  LS.at_limit = truthy(lim) && pyGe(raw.length, lim);
  noteTruncation(ulProf, raw.length);
  return out;
}
//   'skill' not in raw[0] / 包含の判定（import_usage.mts の contains と同じ）
function contains0(container: PyVal, x: string): boolean {
  if (isDict(container)) return container.has(x);
  if (Array.isArray(container)) return container.some((y) => pyEq(y, x));
  if (typeof container === "string") return container.includes(x);
  throw new PyErr("TypeError", `argument of type '${typeName(container)}' is not a container or iterable`);
}
function pyGe(a: PyVal, b: PyVal): boolean {
  const n = (v: PyVal): v is boolean | number | PyFloat => typeof v === "boolean" || typeof v === "number" || v instanceof PyFloat;
  if (n(a) && n(b)) return num(a) >= num(b);
  if (typeof a === "string" && typeof b === "string") return cmpCp(a, b) >= 0;
  throw new PyErr("TypeError", `'>=' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
}
function pyGt(a: PyVal, b: PyVal): boolean {
  const n = (v: PyVal): v is boolean | number | PyFloat => typeof v === "boolean" || typeof v === "number" || v instanceof PyFloat;
  if (n(a) && n(b)) return num(a) > num(b);
  if (typeof a === "string" && typeof b === "string") return cmpCp(a, b) > 0;
  throw new PyErr("TypeError", `'>' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
}
/** a + b of numbers: a float stays a float / 数の和。float が混ざれば float */
function pyAdd(a: PyVal, b: PyVal, op = "+"): number | PyFloat {
  const n = (v: PyVal): v is boolean | number | PyFloat => typeof v === "boolean" || typeof v === "number" || v instanceof PyFloat;
  if (!n(a) || !n(b)) throw new PyErr("TypeError", `unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
  const s = num(a) + num(b);
  return a instanceof PyFloat || b instanceof PyFloat ? new PyFloat(s) : s;
}
/** e[k]: KeyError when absent / 無ければ KeyError */
function at(e: PyVal, k: string): PyVal {
  if (!isDict(e)) throw new PyErr("TypeError", `'${typeName(e)}' object is not subscriptable`);
  if (!e.has(k)) throw new PyErr("KeyError", pyRepr(k));
  return e.get(k)!;
}

function parseTs(s: PyVal): bigint {
  // タイムゾーンが無い行が1つでもあると、比較で TypeError になり
  //   週次分析が丸ごと落ちる。log_usage.py は付けるが、手で足された行や
  //   別実行系のアダプタ経由の行は付いていないことがある。
  //   1行の書式で全体を落とさない
  if (typeof s !== "string") throw new PyErr("AttributeError", `'${typeName(s)}' object has no attribute 'replace'`);
  return fromIsoformat(s.replaceAll("Z", "+00:00"));
}


// 判定ごとに必要な項目を宣言する。
//   実行系によって取れる項目が違う (platform/*.json の usage_log)。
//   足りないまま「該当なし」と出すと、成功率の空欄が「失敗なし」と読まれる。
//   docs/00「実施しなかったと実施して問題なしを区別する」の適用。
//
//   **粒度の違う値に同じ名前を使わない。**
//   outcome には2種類ある。
//     outcome       スキル自身が記録した、そのスキルの成否 (log_usage.py)
//     turn_outcome  ターンの成否。そのターンに供給されたスキル全部に同じ値がつく
//   14スキルが供給されたターンが失敗すると turn_outcome は14行すべて失敗になる。
//   これでスキル別の失敗率を出すと、よく供給されるスキルほど失敗率が高く見える。
//   取り込み器 (import_usage.py) は、ターン単位の値を outcome に入れない。
//   **供給の記録だけでは答えられない判定がある。**
//   全スキルが毎ターン供給される実行系では、
//     co-occurrence  どの組み合わせも100%。閾値80%を必ず超える
//     dead skill     どのスキルも件数が同じ。永久にゼロ件
//   どちらも「使われたか」を問うている。供給は「使えたか」しか言わない。
//   使用の記録 (record_type=use) がある場合だけ実施する。
// dead skill が要求する観測期間。docs/02 の「4週連続使用0」に対応する
const DEAD_WINDOW_DAYS = 28;

const JUDGEMENTS: [string, string[]][] = [
  ["dead skill", ["skill", "ts", "@use", "@window", "@instrument", "@uses_intact"]],
  ["スキル別失敗率", ["outcome", "@use"]],
  ["co-occurrence", ["session", "@use"]],
  // **打ち切りで壊れるのは加算する指標。** 不在から結論する判定
  //   (dead skill) は窓が短く見えて「未実施」に倒れるので安全側だが、
  //   合計や比率は古いターンが落ちた分だけ静かに小さく出る。
  //   実行系は「打ち切りは安全側」と言ってきたが、半分だけ正しい
  ["ターン失敗率", ["turn_outcome", "@complete"]],
  ["コスト", ["tokens", "@complete"]],
  ["ロード時間", ["elapsed_sec", "@use"]],
];

type Status = {
  ok: Set<string>; skipped: Map<string, string[]>; span_days: number | PyFloat; snapshot: boolean; detectors: PyVal[]; harnesses: PyVal[];
  scopes: PyVal[]; principals: number; principals_used: number; truncated: number | null; at_limit: boolean; at_limit_names: string[];
};
/**
 * 入力にある項目から、どの判定が実施できるかを決める。
 * 返す: (実施できる判定名の集合, {実施できない判定名: 欠けている項目})
 */
function judgementStatus(entries: PyVal[]): Status {
  const present = new Set<string>();
  let hasUse = false;
  for (const e of entries) {
    for (const [k, v] of items(e)) if (!(v === null || v === "")) present.add(k);
    // 使用の証拠があるか。3通りある。
    //   自己申告の行そのもの / record_type が無い古い行 / used が付いた供給の行
    const rt = get(e, "record_type", "use");
    if ((e as PyDict).has("used") || pyEq(rt, "use") || pyEq(rt, "supply+use")) hasUse = true;
  }
  if (hasUse) present.add("@use");
  // **観測期間が閾値に満たなければ、その判定はできない。**
  //   dead skill は「4週連続0」。数時間分の記録で 0 だったからといって
  //   使われていないとは言えない。閾値だけ見て期間を見ないのは、
  //   測っていないものを測ったことにするのと同じ
  const obs = entries.filter((e) => truthy(get(e, "ts")) && ((e as PyDict).has("used") || !pyEq(get(e, "record_type", "use"), "supply")))
    .map((e) => parseTs(at(e, "ts")));
  let spanDays: number | PyFloat = 0;
  if (obs.length > 1) {
    let mx = obs[0], mn = obs[0];
    for (const t of obs) { if (t > mx) mx = t; if (t < mn) mn = t; }
    spanDays = new PyFloat(Number(mx - mn) / 1e6 / 86400);
  }
  // スナップショット (1行が「これまで N 回・最終 X」を表す形) は、
  //   その1行が全履歴を含む。イベント列のような観測期間の条件は要らない
  const snapshot = entries.some((e) => pyEq(get(e, "record_type"), "snapshot"));
  if (snapshot || num(spanDays) >= DEAD_WINDOW_DAYS) present.add("@window");
  if (snapshot) present.add("@use");      // 使用回数そのものなので、使用の記録である

  // **計器が混ざった記録で「使われなかった」は言えない。**
  //   検出方式が変わると同じ欄の意味が変わる。実行系側の旧版は
  //   参照の 13/15 を取りこぼしていた (実測) ので、その期間の used=false は
  //   「使われていない」の証拠にならない。
  //   版を持たない行は「不明」として扱い、既知の1版で揃っているときだけ
  //   使用の不在を根拠にできる
  const det = uniq(entries.filter((e) => (e as PyDict).has("used")).map((e) => { const d = get(e, "detector"); return truthy(d) ? d : "(不明)"; }));
  const detectors = pySorted(det);
  // どのエージェント実行体が動いたか。**加算する指標は混在しても壊れない**
  //   (コストは足し算なので合算に意味がある)。
  //   壊れるのは「不在から結論する」判定だけ。だから可視化に留め、
  //   コストや失敗率を混在で止めることはしない
  const harnesses = pySorted(uniq(entries.filter((e) => truthy(get(e, "harness"))).map((e) => at(e, "harness"))));
  // 供給の範囲。**複数が混ざると母集団の意味が変わる。**
  //   1人に供給されたスキルと50人に供給されたスキルを同じ分母で
  //   比べると、専任のスキルが死んでいるように見える
  const scopes = pySorted(uniq(entries.filter((e) => truthy(get(e, "scope"))).map((e) => at(e, "scope"))));
  // **分母は「供給された人」。** 供給の記録に現れた principal を数える。
  //   設置先 (installation scope) ではない — 設置されていても、その週に
  //   一度も作業しなかった人を分母に入れると、使用率が不当に低く出る。
  //   値は持たない。**数だけで足りる** (principal は個人情報)
  const suppliedPpl = uniq(entries.filter((e) => truthy(get(e, "principal_id"))).map((e) => at(e, "principal_id")));
  // **used の不在は「使われた」ではない。** 主集計 (is_use) と同じ規則に
  //   揃える。`used is not False` だと、欄が無い行 (None) が分子に入る。
  //   いまの実行系は必ず出すので数値は同じだが、読む側が本当に 1/1 なのか
  //   欄の欠落で 1/1 に見えるだけなのかを区別できない（レビュー指摘）
  const usedPpl = uniq(entries.filter((e) => truthy(get(e, "principal_id")) && get(e, "used") === true).map((e) => at(e, "principal_id")));
  const detHas = (x: PyVal): boolean => det.some((d) => hkey(d) === hkey(x));
  if (!det.length || (det.length === 1 && !detHas("(不明)"))) present.add("@instrument");
  // 網羅。**申告があればそれに従い、無ければ行数で下限だけ言う**
  const trunc = LS.truncated ?? 0;
  const atLimit = LS.at_limit ?? false;
  const declared = LS.truncation_declared ?? false;
  const atLimitNames = LS.at_limit_names ?? [];
  // **uses が切られたら used:false を信用しない。** 使用記録を失った
  //   供給行が used:false を主張し、生きているスキルが dead に見える。
  //   supplies だけなら分母が減るだけで、used の真偽は壊れていない
  if (!atLimitNames.includes("uses")) present.add("@uses_intact");
  if (trunc === 0 && !atLimit) present.add("@complete");
  const ok = new Set<string>(), skipped = new Map<string, string[]>();
  for (const [name, need] of JUDGEMENTS) {
    const names = LS.at_limit_names ?? [];
    const label: Record<string, string> = {
      "@complete": declared ? `打ち切られていない記録 (切られた入力: ${names.join(", ") || "不明"})` : "打ち切られていない記録 (上限に届いている)",
      "@use": "使用の記録 (供給の記録だけでは答えられない)",
      "@window": `${DEAD_WINDOW_DAYS}日分の観測期間 (いま ${fixed(num(spanDays), 1)}日)`,
      "@uses_intact": `使用記録が切られていないこと (切られた入力: ${atLimitNames.join(", ")})`,
      //   Python joined a set here, whose order is not fixed; this joins it sorted / Python は set を join していて順が定まらない。ここは並べた順
      "@instrument": `単一の既知な計器 (いま ${pyJoin(", ", detectors) || "なし"})`,
    };
    const miss = need.filter((f) => !present.has(f)).map((f) => label[f] ?? f);
    if (miss.length) skipped.set(name, miss);
    else ok.add(name);
  }
  return {
    ok, skipped, span_days: spanDays, snapshot, detectors, harnesses, scopes, principals: suppliedPpl.length, principals_used: usedPpl.length,
    truncated: declared ? trunc : null, at_limit: atLimit, at_limit_names: atLimitNames,
  };
}


//   **正本は ratchet 側。**（2026-09-15。②2b。利用者の判断 A-1）
//     `platform/` `schema/` は**機械が読むデータ**なので、構想どおり ratchet が持つ。
//     **skill-ops は人が読む文書のリポジトリ**で、器はそこを参照する側に回る。
//
//   **隣を見る。**（2026-09-15。②2b-1 の直し）
//     `parent×4` と書いて **`plugins/vicara/plugins/vicara/schema/` を指していた**
//     （この器が `plugins/vicara/skills/ratchet-tools/scripts/` へ移ったため）。
//     `schema/` は器と同じ包みに在るので、**隣を見れば移動で腐らない**。
//     `check_platforms.py` の `PLATFORM_DIR`（`HERE/../platform`）と同じ形。
//   **これは赤くならなかった** —— `validate()` は schema を読まず手で検めるので、
//     壊れるのは**失敗時の表示だけ**だった。**呼ばれていない道は、腐っても黙る**（N-45）。
const SCHEMA = join(dirname(dirname(realpathSync(fileURLToPath(import.meta.url)))), "schema", "summary.schema.json");

let validatePassed = false;
/**
 * 契約 (schema/summary.schema.json) に合っているかを確かめる。
 *
 * **書き出す前に落とす。** 形が崩れたまま出すと、消費側が
 * 未測定と0件を取り違える。実際に一度起きた。
 * 依存を増やさないため、要点だけを手で確かめる
 */
function validate(out: PyDict): void {
  const ng: string[] = [];
  for (const k of ["generated_at", "input", "skills", "judgements"]) if (!out.has(k)) ng.push(`${k} が無い`);
  for (const k of ["entries", "observation_days"]) if (!(get(out, "input", new Map()) as PyDict).has(k)) ng.push(`input.${k} が無い`);
  const js = get(out, "judgements");
  for (const [name, r] of truthy(js) ? items(js) : []) {
    // 旧形式 (値を直接置く) をここで捕まえる。dict でなければ即不合格。
    //   例外にすると「契約違反」ではなく「壊れた」に見え、原因が伝わらない
    if (!isDict(r)) {
      ng.push(`judgements[${name}] が Result 形でない (${typeName(r)})。値を直接置いていないか`);
      continue;
    }
    const st = get(r, "status");
    if (pyEq(st, "measured")) {
      if (!r.has("value")) ng.push(`judgements[${name}] measured なのに value が無い`);
      else if (r.get("value") === null) {
        // **measured かつ null は第三の状態**。「測った」と言いながら
        //   中身が無く、not_measured より悪い。実装漏れがここに出る
        ng.push(`judgements[${name}] measured なのに value が null。値が出せないなら not_measured にすること`);
      }
    } else if (pyEq(st, "not_measured")) {
      if (!truthy(get(r, "reason"))) ng.push(`judgements[${name}] not_measured なのに reason が無い`);
    } else {
      ng.push(`judgements[${name}] status が不正: ${pyRepr(st)}`);
    }
  }
  // **出力に個人情報を残さない。** 分母は数で足りる。
  //   principal は仮名化して取り込むが、経路が増えたときに漏れうる
  const leaked = pyDumps(out).match(EMAIL_RE) ?? [];
  if (leaked.length) ng.push(`出力にメールアドレスが混ざっている (${leaked.length} 件)。分母は人数で足りる。値は持たないこと`);
  validatePassed = !ng.length;
  if (ng.length) {
    process.stderr.write("出力が契約に合わない:\n" + ng.map((x) => `  - ${x}\n`).join("") + `  契約: ${SCHEMA}\n`);
    throw new SysExit(1);
  }
}

//   json.dumps turns a non-str key into text this way / json.dumps は str でない鍵をこう文字にする
const jsonKey = (k: PyVal): string => (typeof k === "string" ? k : k === null ? "null" : typeof k === "boolean" ? String(k) : k instanceof PyFloat ? floatRepr(k.v) : pyRepr(k));
const padCp = (s: string, w: number): string => s + " ".repeat(Math.max(0, w - [...s].length));

const USAGE = "usage: analyze_weekly.mts [-h] [--from SRC] [--platform PLATFORM] [--out OUT]\n";
const HELP = `${USAGE}
options:
  -h, --help           show this help message and exit
  --from SRC           実行系が供給した使用記録。指定すると保存先を使わず、その場で読む
  --platform PLATFORM  --from と併用。形式の解釈に使う
  --out OUT            summary.json の出力先
`;

type Stat = {
  count_7d: number; count_30d: number; count_90d: number; supplied_30d: number; observed_30d: number; success: number; failure: number;
  total_elapsed: number | PyFloat; elapsed_count: number; last_used: PyVal; triggers: KeyMap<number>;
};

export function main(argv: string[] = process.argv.slice(2)): number {
  return finish(() => {
    const a = argparse("analyze_weekly.mts", argv, [
      { dest: "src", flags: ["--from"] }, { dest: "platform", flags: ["--platform"] }, { dest: "out", flags: ["--out"] },
    ], USAGE, HELP);
    if (typeof a === "number") return a;
    let src = a.src as string | null, platform = a.platform as string | null;
    const outArg = a.out as string | null;
    const env = (k: string): string | null => process.env[k] ?? null;

    // 実行系が供給していれば、引数なしでもそれを使う。
    //   利用者に手作業をさせないための既定 (runtime.json の env で宣言)
    // 2026-08-14 に SKILL_HARNESS → SKILL_PLATFORM に改名した。
    //   実行系 (qm) 側の設定変更を待つ間、旧名も受け付ける。
    //   **黙って受けない。** 気づかないまま旧名が残り続けるのを避ける
    const old = env("SKILL_HARNESS");
    if (old && !env("SKILL_PLATFORM")) {
      // **値が実在する platform かを確かめてから使う。**
      //   空いた名前を実行系が別の意味 (claude / codex 等) で再利用すると、
      //   ここが黙って「供給元の名前」と解釈して静かに壊れる。
      //   実行系側から指摘を受けた危険 (2026-08-14)
      //   The path is joined as Python's os.path.join does, without folding ".." / ".." を畳まずに os.path.join と同じくつなぐ
      let known = false;
      try {
        known = statSync(`${dirname(fileURLToPath(import.meta.url))}/../../../plugins/vicara/platform/${old}.json`).isFile();
      } catch { /* 無い */ }
      if (known) {
        process.env.SKILL_PLATFORM = old;
        print("  [注意] SKILL_HARNESS は SKILL_PLATFORM に改名しました。当面は受け付けますが、供給側の変更をお願いします");
      } else {
        print(`  [注意] SKILL_HARNESS=${old} は platform の名前ではないため 無視します。別の意味で使われている可能性があります`);
      }
    }

    let fromEnv = false;
    if (!src && env("SKILL_USAGE_LOG")) {
      src = env("SKILL_USAGE_LOG"); fromEnv = true;
      platform = platform || env("SKILL_PLATFORM");
    }
    if (src && !platform) platform = env("SKILL_PLATFORM");

    let entries: PyVal[], out: string;
    if (src) {
      if (!platform) throw new SysExit("--from には --platform が要る。形式が分からないと粒度を取り違える");
      const p = pyPath(src);
      entries = loadSupplied(p, platform, fromEnv);
      out = outArg ? pyPath(outArg) : withName(p, "summary.json");
    } else {
      const d = dataDir();
      entries = loadEntries(pathJoin(d, "usage.jsonl"));
      out = outArg ? pyPath(outArg) : pathJoin(d, "summary.json");
    }
    const now = nowUs();

    const stats = new KeyMap<Stat>();
    const st = (k: PyVal): Stat => stats.setDefault(k, () => ({
      count_7d: 0, count_30d: 0, count_90d: 0, supplied_30d: 0, observed_30d: 0, success: 0, failure: 0,
      total_elapsed: 0, elapsed_count: 0, last_used: null, triggers: new KeyMap<number>(),
    }));

    // **used の不在は「使われた」ではなく「観測されていない」。**
    //   供給の行に used が付くようになる前の記録や、実行系が使用を
    //   観測していない場合、その行からは使用の有無が言えない。
    //   ここを「使われた」に倒すと、使われていないスキルが使用扱いになり
    //   dead skill が永久にゼロ件になる (2026-08-14 に実際に起きた)。
    const observed = (e: PyVal): boolean =>
      // 自己申告ログは、使ったときにしか書かれない = それ自体が観測
      typeof get(e, "used") === "boolean" || !pyEq(get(e, "record_type", "use"), "supply");
    const isUse = (e: PyVal): boolean => { const u = get(e, "used"); return typeof u === "boolean" ? u : true; };

    const cooc = new KeyMap<KeyMap<null>>();          // session → 使われたスキルの集合
    const noTs = entries.filter((e) => !truthy(get(e, "ts")));
    if (noTs.length) {
      // ts が無い行は時系列の集計に入れられない。**黙って落とさない**
      print(`  [注意] ts が無い行を ${noTs.length} 件除外した (時系列の集計に入れられない)`);
    }
    const D = (n: number): bigint => BigInt(n) * US_DAY;
    for (const e of entries.filter((x) => truthy(get(x, "ts")))) {
      const skill = at(e, "skill");
      const ts = parseTs(at(e, "ts"));
      const age = now - ts;
      const used = isUse(e);
      if (age <= D(30)) st(skill).supplied_30d += 1;
      if (!observed(e)) continue;                 // 使用の有無が分からない行。判定に使わない
      if (age <= D(30)) st(skill).observed_30d += 1;
      if (!used) continue;                        // 供給されたが使われていない。以降は数えない
      if (truthy(get(e, "session"))) cooc.setDefault(at(e, "session"), () => new KeyMap<null>()).set(skill, null);
      if (age <= D(7)) st(skill).count_7d += 1;
      if (age <= D(30)) st(skill).count_30d += 1;
      if (age <= D(90)) st(skill).count_90d += 1;
      if (pyEq(get(e, "outcome"), "completed")) st(skill).success += 1;
      else if (pyEq(get(e, "outcome"), "failed")) st(skill).failure += 1;
      if (truthy(get(e, "elapsed_sec"))) {
        st(skill).total_elapsed = pyAdd(st(skill).total_elapsed, at(e, "elapsed_sec"), "+=");
        st(skill).elapsed_count += 1;
      }
      if (!truthy(st(skill).last_used) || ts > parseTs(st(skill).last_used)) st(skill).last_used = at(e, "ts");
      const tg = get(e, "trigger", "?");
      st(skill).triggers.set(tg, (st(skill).triggers.get(tg) ?? 0) + 1);
    }

    // 最終形整形
    const summary = new KeyMap<PyDict>();
    for (const [skill, s] of stats.entries()) {
      const avg: number | PyFloat = s.elapsed_count ? new PyFloat(num(s.total_elapsed) / s.elapsed_count) : 0;
      const total = s.success + s.failure;
      summary.set(skill, new Map<string, PyVal>([
        ["count_7d", s.count_7d],
        ["count_30d", s.count_30d],
        ["count_90d", s.count_90d],
        ["supplied_30d", s.supplied_30d],
        ["observed_30d", s.observed_30d],
        ["success_rate", total ? pyRound(s.success / total, 3) : null],
        ["avg_elapsed_sec", avg instanceof PyFloat ? pyRound(avg.v, 1) : avg],
        ["last_used", s.last_used],
        ["top_triggers", pySorted(s.triggers.entries(), (x) => -x[1]).slice(0, 3).map(([k, v]) => [k, v])],
      ]));
    }

    // 判定
    const J = judgementStatus(entries);
    const { ok, skipped, snapshot, detectors, harnesses, scopes } = J;
    // 打ち切りが起きていないと言い切れるか (import_usage.note_truncation と同じ根拠)
    let coverageOk = true;
    if (platform) {
      try {
        const ul = get(loadPlatform(platform), "usage_log");
        const tr = get(truthy(ul) ? ul : new Map(), "truncation");
        const lim = get(truthy(tr) ? tr : new Map(), "source_limit");
        coverageOk = !(truthy(lim) && pyGe(entries.length, lim));
      } catch {
        coverageOk = true;
      }
    }

    // **判定の結果は Result 形で持つ。** 値そのものを直接置かない。
    //   置くと、未測定 (null) と 測って0件 ([]) が消費側で同じ扱いになる。
    //   実際に update_claude_md.py が `if data['weak_skills']:` と書いていて、
    //   どちらも偽になっていた (2026-08-14)。schema/summary.schema.json が契約
    const measured = (v: PyVal): PyDict => new Map<string, PyVal>([["status", "measured"], ["value", v]]);
    const notMeasured = (name: string): PyDict => new Map<string, PyVal>([
      ["status", "not_measured"], ["reason", `入力に ${skipped.get(name)!.join(", ")} が無い`], ["missing", skipped.get(name)!],
    ]);
    const judge = (name: string, fn: () => PyVal | undefined): PyDict => {
      if (!ok.has(name)) return notMeasured(name);
      const v = fn();
      if (v === null || v === undefined) {
        // 入力の項目は揃っていたが、実際には値が作れなかった。
        //   measured で null を返すと「測った」と主張したことになる
        return new Map<string, PyVal>([["status", "not_measured"], ["reason", "入力に必要な項目はあるが、値を作れる行が無かった"], ["missing", []]]);
      }
      return measured(v);
    };

    const dead = (): PyVal => {
      if (snapshot) {
        // 最終使用が閾値より前なら dead。回数ではなく経過で見る
        const o: PyVal[] = [];
        for (const e of entries) {
          if (!pyEq(get(e, "record_type"), "snapshot")) continue;
          // **一度も使われていない (0回) は dead。** 供給されている
          //   のに記録が無いスキルを、供給側が0回として出してくる。
          //   ts が無いことを「判定できない」にすると、最も dead な
          //   ものが永久に出てこない (実測 2026-08-14)
          //   欄の名前は正規化後のもの (count)。実行系側の名前
          //   (usage_count) で書くと、黙って一致しない
          if (pyEq(get(e, "count"), 0) && !truthy(get(e, "ts"))) o.push(at(e, "skill"));
          else if (truthy(get(e, "ts")) && floorDiv(now - parseTs(at(e, "ts")), US_DAY) >= BigInt(DEAD_WINDOW_DAYS)) o.push(at(e, "skill"));
        }
        return pySorted(uniq(o));
      }
      return summary.entries().filter(([, v]) => v.get("count_30d") === 0 && (v.get("observed_30d") as number) > 0).map(([s]) => s);
    };

    const weak = (): PyVal => summary.entries().filter(([, v]) => {
      const r = v.get("success_rate")!;
      return truthy(r) && num(r as PyFloat) < 0.7;
    }).map(([s]) => s);

    const co = (): PyVal => {
      const pair = new KeyMap<number>(), seen = new KeyMap<number>();
      const pairKeys = new Map<string, [PyVal, PyVal]>();
      for (const [, skills] of cooc.entries()) {
        for (const x of skills.keys()) seen.set(x, (seen.get(x) ?? 0) + 1);
        const sk = pySorted(skills.keys());
        for (const x of sk) {
          for (const y of sk) {
            if (pyLt(x, y)) {
              const k = tupleKey(x, y);
              if (!pairKeys.has(k)) pairKeys.set(k, [x, y]);
              pair.set(k, (pair.get(k) ?? 0) + 1);
            }
          }
        }
      }
      const rows = pair.entries().map(([k, n]) => {
        const [x, y] = pairKeys.get(k as string)!;
        return [x, y, n] as [PyVal, PyVal, number];
      }).filter(([x, y]) => Math.min(seen.get(x)!, seen.get(y)!) > 0)
        .map(([x, y, n]) => new Map<string, PyVal>([["skills", [x, y]], ["together", n], ["rate", pyRound(n / Math.min(seen.get(x)!, seen.get(y)!), 3)]]));
      return pySorted(rows, (d) => -(d.get("rate") as PyFloat).v).slice(0, 10);
    };

    // 未測定の判定に依存する値は、出力からも消す。
    //   標準出力で「未実施」と言いながらファイルに数字があると、
    //   読む側はファイルのほうを信じる
    if (!ok.has("スキル別失敗率")) {
      for (const [, v] of summary.entries()) v.set("success_rate", null);
    }

    // ターン単位の集計。**turn は実行系によってセッション内連番で、衝突する。**
    //   実測 (2026-08-14): 336行のうち280行が turn:0 だった。
    //   (session, turn) では一意にならないので ts を含める
    const turns = (): PyVal[] => {
      const seen = new Map<string, PyVal>();
      for (const e of entries) {
        const k = tupleKey(get(e, "session"), get(e, "turn"), get(e, "ts"));
        if (!seen.has(k)) seen.set(k, e);
      }
      return [...seen.values()];
    };

    const turnFail = (): PyVal => {
      const ts_ = turns().filter((e) => truthy(get(e, "turn_outcome")));
      if (!ts_.length) return null;
      const ng = ts_.filter((e) => !pyEq(at(e, "turn_outcome"), "ok")).length;
      return new Map<string, PyVal>([["turns", ts_.length], ["failed", ng], ["rate", pyRound(ng / ts_.length, 3)]]);
    };

    const cost = (): PyVal => {
      const tot = new Map<string, number | PyFloat>();
      let n = 0;
      for (const e of turns()) {
        const t = get(e, "tokens");
        if (isDict(t)) {
          n += 1;
          for (const [k, v] of t) {
            if (typeof v === "number" || typeof v === "boolean" || v instanceof PyFloat) tot.set(k, pyAdd(tot.get(k) ?? 0, v, "+="));
          }
        }
      }
      if (!n) return null;
      let sum: number | PyFloat = 0;
      for (const v of tot.values()) sum = pyAdd(sum, v);
      const o = new Map<string, PyVal>([["turns", n], ["total", sum]]);
      for (const [k, v] of tot) o.set(k, v);
      return o;
    };

    const loadTime = (): PyVal => {
      const v = entries.map((e) => get(e, "elapsed_sec")).filter((x) => typeof x === "number" || typeof x === "boolean" || x instanceof PyFloat);
      if (!v.length) return null;
      const s = pySorted(v);
      return new Map<string, PyVal>([["n", s.length], ["median", s[Math.floor(s.length / 2)]], ["max", s[s.length - 1]]]);
    };

    const IMPL: Record<string, () => PyVal> = {
      "dead skill": dead, "スキル別失敗率": weak, "co-occurrence": co, "ターン失敗率": turnFail, "コスト": cost, "ロード時間": loadTime,
    };
    const missingImpl = JUDGEMENTS.map(([n]) => n).filter((n) => !(n in IMPL));
    if (missingImpl.length) {
      // 実装が無い判定を measured で出すと「測った」と主張したことになる。
      //   黙って null を返すより、ここで落ちるほうがよい
      throw new SysExit(`判定に実装が無い: ${missingImpl.join(", ")}`);
    }
    const judgements: PyDict = new Map(JUDGEMENTS.map(([name]) => [name, judge(name, IMPL[name])]));

    const spanOut: PyVal = J.span_days instanceof PyFloat ? pyRound(J.span_days.v, 2) : J.span_days;
    const output: PyDict = new Map<string, PyVal>([
      ["generated_at", isoUtc(now)],
      ["input", new Map<string, PyVal>([
        ["entries", entries.length],
        ["platform", platform],
        ["observation_days", spanOut],
        ["coverage_verifiable", coverageOk],
        ["detectors", detectors],
        ["harnesses", harnesses],
        ["meta_version", LS.meta_version === undefined ? null : LS.meta_version],
        ["stale_generated", LS.stale_generated ?? []],
        ["scopes", scopes],
        // **人数だけ。** 誰かは持たない
        ["principals_supplied", J.principals],
        ["principals_used", J.principals_used],
        ["truncated", J.truncated],
        ["at_limit", J.at_limit_names],
      ])],
      ["skills", new Map(summary.entries().map(([k, v]) => [jsonKey(k), v]))],
      ["judgements", judgements],
    ]);
    validate(output);
    try { writeFileSync(out, pyDumps(output, 2), "utf-8"); } catch (e) { throw osErr(e, out); }
    for (const name of [...ok].sort(cmpCp)) print(`  ${padCp(name, 16)} 実施`);
    for (const [name, miss] of [...skipped].sort((x, y) => cmpCp(x[0], y[0]))) print(`  ${padCp(name, 16)} 未実施 (入力に ${miss.join(", ")} が無い)`);
    const shown = (r: PyDict): string => {
      if (pyEq(r.get("status")!, "not_measured")) return "未実施";
      const v = r.get("value")!;
      return String(truthy(v) ? (isDict(v) ? v.size : (v as PyVal[] | string).length) : 0);
    };
    // **通ったことも記録する。** 出ないと「動いたのか通ったのか」を後から
    //   区別できない。台帳の検査 (TARGET_SILENT) が自分を指摘した。
    //   3本に分けず1行にまとめる — 毎回出る行が増えると読み飛ばされる (docs/02)
    const checks = [
      `欄の取りこぼし ${!(LS.dropped_total ?? 0) ? "✓" : "✗"}`,
      `出力の契約 ${validatePassed ? "✓" : "✗"}`,
    ];
    if (LS.vf_declared ?? false) checks.push(`有効開始 ✓ (対象外 ${LS.masked_total ?? 0} 行)`);
    if (scopes.length > 1) {
      print(`  [注意] 実行スコープが ${scopes.length} 種類混ざっている (${pyJoin(", ", scopes)})。**スコープは設置先ではなく`
        + "ターンが走った文脈** — 分母は principal で数えている");
    }
    print("検査        " + checks.join(" / "));
    print(`✓ ${out} 出力 (${summary.size}スキル、dead=${shown(judgements.get("dead skill") as PyDict)}、weak=${shown(judgements.get("スキル別失敗率") as PyDict)})`);
    return 0;
  });
}

/** Path(p).with_name(name): an empty name is a ValueError as in Python / 名前が空なら Python と同じく ValueError */
function withName(p: string, name: string): string {
  const i = p.lastIndexOf("/");
  const last = p.slice(i + 1);
  if (p === "." || last === "" ) throw new PyErr("ValueError", `PosixPath(${pyRepr(p)}) has an empty name`);
  return i < 0 ? name : p.slice(0, i + 1) + name;
}

const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
