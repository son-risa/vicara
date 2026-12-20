// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Check masked rows again on the receiving side; keep only rows that fit the list.
// 受け取った行を、受ける側でもう一度確かめる。名簿に合う行だけを残す。
//
//     node send/accept.mts IN OUT [--fields send/fields-maynae-dev.json]
//
// The sender's tool already masks; this is the second wall. If the sender's tool or
// its settings break, rows that do not fit are not kept.
// 送る側の道具が隠しているが、ここは 2 枚目の壁。送る側が壊れても、合わない行は残さない。
//
// A row is kept only if every field is on the list and not kind D, and each value has
// its kind's shape:
// 行を残すのは、全部の欄が名簿に載っていて D でなく、値が種の形に合うときだけ:
//
//     time  YYYY-MM-DDTHH:MM            A  a listed word, "other" or null (lists: each item)
//     B     number, true/false or null  C  16 hex characters or null
//     ver   a gate version or null: 7 to 40 lowercase hex (a commit), or "v" + major.minor.patch (2026-12-15)
//           門の版。commit の頭（小文字の 16 進 7〜40 字）か "v0.65.134" の形だけ
//
// stdout gets counts only (rows read, kept, refused, and why by field and reason; never values).
// 表示は数だけ（読んだ行・残した行・断った行と、欄と理由ごとの数。値は出さない）。
//
// Moved from accept.py (P2's last step, 2026-11-17); the output is byte for byte the Python one: kept rows as
// json.dumps(row, ensure_ascii=False), the counts as json.dumps(..., ensure_ascii=False, sort_keys=True).
// accept.py から移した（P2 の最後、2026-11-17）。出力は Python と 1 字も違わない
import { openSync, writeSync, closeSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loads, dumps, NotJson, PyNum, pyStrip, textLines, parseArgs, PY_END, type PyJ } from "./pycompat.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
//   Python's \d is any Unicode decimal digit (category Nd), and `$` also matches before a final newline
//   Python の \d は Unicode の 10 進の数字（Nd）全部。`$` は末尾の改行 1 つの前でも合う
const TIME = new RegExp(`^\\p{Nd}{4}-\\p{Nd}{2}-\\p{Nd}{2}T\\p{Nd}{2}:\\p{Nd}{2}${PY_END}`, "u");
const HEX16 = new RegExp(`^[0-9a-f]{16}${PY_END}`);
//   A gate version, matched whole: no final newline, ASCII digits only (a new kind, so not Python's `$` and `\d`) /
//   門の版。全体で合わせる（最後の改行も、ASCII でない数字も通さない。新しい種なので Python の真似はしない）
//   Digits only, 7 to 40 long (a phone number, a date), also pass as hex. Today's gate_version rows hold only 12 hex or vX.Y.Z
//   (checked on 300 rows on 2026-12-15) / 数字だけの 7〜40 字（電話番号や日付）も 16 進の形として通る。いまの gate_version の行は 12 字の 16 進か vX.Y.Z だけ（12-15 に 300 行で確かめた）
const VERSION = /^(?:[0-9a-f]{7,40}|v[0-9]+\.[0-9]+\.[0-9]+)$/;
const NAME = new RegExp(`^[A-Za-z0-9_]{1,40}${PY_END}`);

type Spec = { kind: string; values?: string[] };

/** null if the value fits, else a short reason / 合えば null、合わなければ短い理由 */
export function whyNot(value: PyJ, spec: Spec | null | undefined): string | null {
  if (spec === null || spec === undefined) return "unlisted";
  const kind = spec.kind;
  if (kind === "D") return "kind_D";
  if (value === null) return null;
  if (kind === "time") return typeof value === "string" && TIME.test(value) ? null : "not_time";
  //   isinstance(value, (bool, int, float)): every JSON number and true/false (NaN and Infinity are floats too)
  //   JSON の数と true/false は全部（NaN・Infinity も float）
  if (kind === "B") return typeof value === "boolean" || value instanceof PyNum ? null : "not_number";
  if (kind === "C") return typeof value === "string" && HEX16.test(value) ? null : "not_pseudonym";
  if (kind === "ver") return typeof value === "string" && VERSION.test(value) ? null : "not_version";
  if (!Array.isArray(spec.values)) throw new Error(`KeyError: 'values' (kind ${kind})`);
  const ok = new Set([...spec.values, "other"]);
  const items = Array.isArray(value) ? value : [value];
  return items.every((v) => typeof v === "string" && ok.has(v)) ? null : "not_listed_word";
}

export function main(argv: string[]): number {
  const a = parseArgs(argv, "accept.mts", ["src", "dst"], { fields: join(HERE, "fields-maynae-dev.json") });
  const fields = (JSON.parse(Array.from(textLines(String(a.fields))).join("")) as { fields: Record<string, Spec> }).fields;
  const has = (k: string): boolean => Object.hasOwn(fields, k);
  const n = { read: 0, kept: 0, refused: 0, not_json: 0 };
  const why = new Map<string, number>();
  const tmp = String(a.dst) + ".part";
  const lines = textLines(String(a.src));
  const fo = openSync(tmp, "w");
  try {
    for (const line of lines) {
      if (!pyStrip(line)) continue;
      n.read += 1;
      let row: PyJ;
      try {
        row = loads(line);
      } catch (e) {
        if (!(e instanceof NotJson)) throw e;
        n.not_json += 1;
        continue;
      }
      if (!(row instanceof Map)) {
        n.not_json += 1;
        continue;
      }
      const bad: [string, string][] = [];
      for (const [k, v] of row) {
        const r = whyNot(v, has(k) ? fields[k] : undefined);
        if (r) bad.push([k, r]);
      }
      if (bad.length) {
        n.refused += 1;
        for (const [k, r] of bad) {
          const key = `${has(k) || NAME.test(k) ? k : "(not an identifier)"}:${r}`;
          why.set(key, (why.get(key) ?? 0) + 1);
        }
        continue;
      }
      writeSync(fo, dumps(row, { ensureAscii: false }) + "\n");
      n.kept += 1;
    }
  } finally {
    closeSync(fo);
  }
  renameSync(tmp, String(a.dst));
  process.stdout.write(dumps({ ...n, why }, { ensureAscii: false, sortKeys: true }) + "\n");
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
