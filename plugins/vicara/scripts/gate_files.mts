// Where a gate's file is. Most gates live in hooks/; the gates taken in from maynae (plan B, 2026-12-03) live under
// vendor/maynae/hooks/ and registry.json calls them by a path relative to hooks/. The readers of hooks/ (tests, the send field list,
// the replay tool) ask here, so a gate moved into vendor/ is not dropped by one of them.
// 門の file の在りか。多くは hooks/ に在る。maynae から取り込んだ門（案 B）は vendor/maynae/hooks/ に在り、registry.json が hooks/ から
// の道で呼ぶ。hooks/ を読む側（試験・送る名簿・再生の道具）はここに聞く。vendor/ に移った門を、どれか 1 つが落とさないように
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, normalize } from "node:path";

/** The gate's name from a registry script or a file name (../vendor/maynae/hooks/cut-note.mts → cut-note) / 門の名前 */
export const gateName = (script: string): string => basename(script).replace(/\.(mts|py|ts)$/u, "");

/** Every script registry.json in `hooks` calls, once each, in file order (none if there is no registry) / registry が呼ぶ本、重ねずに */
export function registryScripts(hooks: string): string[] {
  let reg: unknown;
  try { reg = JSON.parse(readFileSync(join(hooks, "registry.json"), "utf8")); } catch { return []; }
  if (!reg || typeof reg !== "object") return [];
  const out = new Set<string>();
  for (const v of Object.values(reg as Record<string, unknown>))
    if (Array.isArray(v)) for (const r of v as { script?: unknown }[]) if (typeof r?.script === "string" && r.script) out.add(r.script);
  return [...out];
}

/** The gates registry.json calls by a path (taken in from maynae): file name → absolute path, existing files only /
 *  registry が道で呼ぶ門（取り込んだもの）: file の名前 → 道。在る file だけ */
export function vendored(hooks: string): Record<string, string> {
  return Object.fromEntries(registryScripts(hooks).filter((s) => s.includes("/")).map((s) => normalize(join(hooks, s)))
    .filter((p) => existsSync(p)).map((p) => [basename(p), p]));
}

/** A gate file's path by its file name: the taken-in one if registry.json calls it so, else hooks/<file> / 名前から道 */
export function gatePath(hooks: string, file: string): string {
  return vendored(hooks)[file] ?? join(hooks, file);
}

/** The gate files: hooks/*.mts (and .py) that pass `keep`, then the taken-in gates, as file names, sorted, once each /
 *  門の file: keep を通る hooks/ の .mts（と .py）、それに取り込んだ門。file の名前で、並べて、重ねずに */
export function gateFiles(hooks: string, keep: (f: string) => boolean = (f) => f.endsWith(".mts")): string[] {
  let own: string[] = [];
  try { own = readdirSync(hooks).filter(keep); } catch { /* no hooks/ / hooks/ が無い */ }
  return [...new Set([...own, ...Object.keys(vendored(hooks))])].sort();
}
