// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Tests for vicara/oss/check_oss.mts on a tiny made-up OSS repo and vicara source in a temp dir (plain node, no dependencies).
// 一時 dir に作った小さな OSS の repo と vicara の元で check_oss.mts を試す（依存なしの node）。
//
//     node --test vicara/oss/tests/test_oss_check.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, denyWordsFile, format, initManifest, loadDenyWords, loadPublic, noListNote, writeCopies, type Manifest, type Problem } from "../check_oss.mts";
import { checkClone, checkCopies, checkVendorClone, localClone, code as pinCode, sha as pinSha, sameNameTests, vendorFiles, vendorTargets, vendorTests, type Pin } from "../maynae_pin.mts";

const TOOL = join(dirname(dirname(fileURLToPath(import.meta.url))), "check_oss.mts");
const HOOKS = '{"hooks": {}}\n';

function sh(cwd: string, ...args: string[]): void {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
}
function put(root: string, p: string, body: string | Buffer): void {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), body);
}
/** A clean made-up pair: OSS repo (3 files, one copied) and the vicara source / 緑の作り物: OSS の repo と vicara の元 */
function setup(t: { after: (f: () => void) => void }): { oss: string; src: string; man: Manifest; add: (p: string, b: string | Buffer) => void } {
  const d = mkdtempSync(join(tmpdir(), "oss-check-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const oss = join(d, "oss"), src = join(d, "src");
  for (const r of [oss, src]) { mkdirSync(r); sh(r, "init", "-q"); }
  put(src, "plugins/x/hooks/hooks.json", HOOKS);
  sh(src, "add", "-A");
  put(oss, "README.md", "# demo\n\nInstall from son-risa/maynae.\n");
  put(oss, "lib/a.mts", "export const a = 1;\n");
  put(oss, "hooks/hooks.json", HOOKS);
  sh(oss, "add", "-A");
  sh(oss, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "start");
  const man: Manifest = { files: { "README.md": "own", "lib/a.mts": "own", "hooks/hooks.json": "copied from plugins/x/hooks/hooks.json" } };
  return { oss, src, man, add: (p, b) => { put(oss, p, b); sh(oss, "add", "-A"); } };
}
const kinds = (ps: Problem[]): string[] => ps.map(format);

//   The real deny list lives outside the repo (2026-12-15). The tests of the mechanism use a made-up list, set through
//   VICARA_DENY_WORDS for the whole file; the tests of the real list read the owner's file and skip when it is missing /
//   本物の一覧は repo の外（2026-12-15）。仕組みの試験は作り物の一覧を VICARA_DENY_WORDS でこの file 全体に渡す。本物の一覧の試験は
//   オーナーの file を読み、無ければ飛ばす
const REAL_LIST = denyWordsFile();
const REAL = loadDenyWords(REAL_LIST);
const NO_REAL = REAL === null ? `no deny-word list at ${REAL_LIST} / 一覧が無い` : false;
const WORDS = ["/private-dir/", "acme", "taro", "PRM-", "son-risa", "AmateXYZ"];
const WORDS_DIR = mkdtempSync(join(tmpdir(), "oss-words-"));
process.on("exit", () => rmSync(WORDS_DIR, { recursive: true, force: true }));
process.env.VICARA_DENY_WORDS = join(WORDS_DIR, "deny-words.txt");
writeFileSync(process.env.VICARA_DENY_WORDS, "# made-up words for the tests / 試験の作り物の語\n\n" + WORDS.join("\n") + "\n");

test("a clean repo passes, and --init rebuilds the same manifest / 緑の repo は通り、--init は同じ名簿を作る", (t) => {
  const { oss, src, man } = setup(t);
  assert.deepEqual(kinds(check(oss, man, src)), []);
  assert.deepEqual(initManifest(oss, src), man);
  const r = spawnSync(process.execPath, [TOOL, oss, "--src", src, "--manifest", (() => { const f = join(oss, "..", "m.json"); writeFileSync(f, JSON.stringify(man)); return f; })()], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^ok: 3 tracked files, 0 problems$/m);
});

test("an unlisted tracked file is red / 名簿に無い file は赤", (t) => {
  const { oss, src, man, add } = setup(t);
  add("lib/extra.mts", "export {};\n");
  assert.deepEqual(kinds(check(oss, man, src)), ["not in manifest: lib/extra.mts"]);
});

test("an untracked file is not looked at (git ls-files, not find) / 追跡していない file は見ない", (t) => {
  const { oss, src, man } = setup(t);
  put(oss, "notes.txt", "acme\n");
  assert.deepEqual(kinds(check(oss, man, src)), []);
});

test("a manifest path not tracked in the OSS is red / 名簿の file が無ければ赤", (t) => {
  const { oss, src, man } = setup(t);
  sh(oss, "rm", "-q", "lib/a.mts");
  assert.deepEqual(kinds(check(oss, man, src)), ["missing: lib/a.mts"]);
});

test("a copied file that drifted is red, and --write copies it back without committing / 写しのずれは赤。--write で戻す（commit しない）", (t) => {
  const { oss, src, man } = setup(t);
  writeFileSync(join(src, "plugins/x/hooks/hooks.json"), '{"hooks": {"Stop": []}}\n');
  assert.deepEqual(kinds(check(oss, man, src)), ["copy drifted: hooks/hooks.json (plugins/x/hooks/hooks.json)"]);
  const head = spawnSync("git", ["-C", oss, "rev-parse", "--verify", "-q", "HEAD"], { encoding: "utf-8" }).stdout;
  assert.deepEqual(writeCopies(oss, man, src), ["hooks/hooks.json"]);
  assert.equal(readFileSync(join(oss, "hooks/hooks.json"), "utf-8"), '{"hooks": {"Stop": []}}\n');
  assert.deepEqual(kinds(check(oss, man, src)), []);
  assert.equal(spawnSync("git", ["-C", oss, "rev-parse", "--verify", "-q", "HEAD"], { encoding: "utf-8" }).stdout, head);
  assert.match(spawnSync("git", ["-C", oss, "status", "--short"], { encoding: "utf-8" }).stdout, /^ M hooks\/hooks\.json$/m);
});

test("a deny word is red with file:line and the word only, case-insensitive / 出さない語は赤。file:行と語だけ。大小を問わない", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/b.mts"] = "own";
  add("lib/b.mts", "ok\nconst p = '/private-dir/someone/x'; // see ACME and Taro\nrule N-115 and N-15 and PRM-63\n");
  const got = kinds(check(oss, man, src));
  assert.deepEqual(got, ["deny word: lib/b.mts:2: /private-dir/", "deny word: lib/b.mts:2: ACME", "deny word: lib/b.mts:2: Taro",
    "deny word: lib/b.mts:3: N-115"]);
  assert.ok(!got.join("\n").includes("someone"), "never prints more than the matched word / 語より先は出さない");
});

test("each deny word fires / 出さない語はどれも当たる", { skip: NO_REAL }, (t) => {
  const { oss, src, man, add } = setup(t);
  //   every word of the owner's list, and the internal number form / オーナーの一覧の語の全部と、内部の番号の型
  const words = [...(REAL ?? []), "N-123"];
  man.files["lib/w.txt"] = "own";
  add("lib/w.txt", words.map((w) => `x ${w} y`).join("\n") + "\n");
  const lines = check(oss, man, src, loadPublic(), REAL).filter((p) => p.kind === "deny word").map((p) => p.line);
  for (let i = 1; i <= words.length; i++) assert.ok(lines.includes(i), `line ${i} (${words[i - 1]}) did not fire`);
});

test("the words of the 12-04 line and the noun promise pass: technical content is public (2026-12-11, the owner's decision) / 12-04 の線の語と名詞の promise は通す: 技術の中身は公開（2026-12-11、オーナーの決め）", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/w4.txt"] = "own";
  add("lib/w4.txt", ["約束", "台帳", "ledger", "変異", "mutation", "expect_red", "引退", "a promise kept", "Promises", "We keep the promise."].map((w) => `x ${w} y`).join("\n") + "\n");
  assert.deepEqual(check(oss, man, src).filter((p) => p.path === "lib/w4.txt"), []);
  //   The owner's list holds none of them either / オーナーの一覧もどれも持たない
  if (REAL) assert.deepEqual(check(oss, man, src, loadPublic(), REAL).filter((p) => p.path === "lib/w4.txt"), []);
  //   People and the company's own names still fire on the same file (negative control) / 同じ file で人と社内の名前は今も当たる（陰性対照）
  man.files["lib/w5.txt"] = "own";
  add("lib/w5.txt", "a ledger kept by taro\nmutation testing at acme\n");
  assert.deepEqual([...new Set(check(oss, man, src).filter((p) => p.kind === "deny word" && p.path === "lib/w5.txt").map((p) => p.line))].sort(), [1, 2]);
});

test("the product name amate passes in any spelling; the internal system name still fires (2026-12-08) / 製品名 amate は綴りを問わず通す。社内の仕組みの名前は当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/a2.txt"] = "own";
  add("lib/a2.txt", "an amateur photographer\nadapters/amate/\nAMATE\nAmate\nthe AmateXYZ queue\namatexyz\n");
  assert.deepEqual(kinds(check(oss, man, src)), ["deny word: lib/a2.txt:5: AmateXYZ", "deny word: lib/a2.txt:6: amatexyz"]);
  //   The owner's list does not stop the product name either; its first word still fires on the same file (negative control) /
  //   オーナーの一覧でも製品名は通り、一覧の最初の語は同じ file で当たる（陰性対照）
  if (REAL && REAL.length > 0) {
    add("lib/a2.txt", `an amateur photographer\nadapters/amate/\nAMATE\nAmate\nx ${REAL[0]} y\n`);
    assert.deepEqual([...new Set(check(oss, man, src, loadPublic(), REAL).filter((p) => p.path === "lib/a2.txt").map((p) => p.line))], [5]);
  }
});

test("a card's number (PRM- and digits) passes; PRM- alone or in lower case still fires (2026-12-08) / カードの番号（PRM- と数字）は通す。PRM- だけや小文字は当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/c.md"] = "own";
  add("lib/c.md", "cards: PRM-108, PRM-7\nPRM-\nprm-12\nPRM-12a\n");
  assert.deepEqual(kinds(check(oss, man, src)), ["deny word: lib/c.md:2: PRM-", "deny word: lib/c.md:3: prm-", "deny word: lib/c.md:4: PRM-"]);
});

test("son-risa/maynae is also allowed in the two install pages of the docs site, and in no other page (2026-12-08) / 文書の入れ方の頁 2 枚でも許し、ほかの頁では当てる", (t) => {
  const { oss, src, man, add } = setup(t);
  for (const p of ["site/en/get-started.md", "site/ja/get-started.md", "site/en/index.md"]) { man.files[p] = "own"; add(p, "/plugin marketplace add son-risa/maynae\nson-risa/other\n"); }
  assert.deepEqual(kinds(check(oss, man, src)), ["deny word: site/en/get-started.md:2: son-risa", "deny word: site/en/index.md:1: son-risa",
    "deny word: site/en/index.md:2: son-risa", "deny word: site/ja/get-started.md:2: son-risa"]);
});

test("a deny word in a tracked path is red even when the contents are clean (2026-11-18) / 中身が緑でも、道に出さない語があれば赤", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["docs/acme-notes.md"] = "own";
  man.files["Taro/x.txt"] = "own";
  add("docs/acme-notes.md", "clean\n");
  add("Taro/x.txt", "clean\n");
  assert.deepEqual(kinds(check(oss, man, src)).sort(), ["deny word in path: Taro/x.txt: Taro", "deny word in path: docs/acme-notes.md: acme"]);
});

test("son-risa/maynae is allowed only in README.md and README_ja.md / son-risa/maynae は README の 2 つでだけ許す", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["README_ja.md"] = "own"; man.files["docs/README.md"] = "own"; man.files["lib/c.mts"] = "own";
  add("README_ja.md", "son-risa/maynae.git から入れる\n");
  add("docs/README.md", "son-risa/maynae\n");
  add("lib/c.mts", "// son-risa/maynae\n");
  assert.deepEqual(kinds(check(oss, man, src)), ["deny word: docs/README.md:1: son-risa", "deny word: lib/c.mts:1: son-risa"]);
  add("README.md", "son-risa/maynae-x and son-risa/acme\n");
  assert.deepEqual(kinds(check(oss, man, src)).filter((s) => s.startsWith("deny word: README.md")),
    ["deny word: README.md:1: son-risa", "deny word: README.md:1: son-risa", "deny word: README.md:1: acme"]);
});

test("a binary file does not break the scan and still gets checked / binary でも壊れず、中も見る", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["img/a.bin"] = "own"; man.files["img/b.bin"] = "own";
  add("img/a.bin", Buffer.from([0, 255, 254, 0x89, 0x50, 0, 1, 2]));
  add("img/b.bin", Buffer.concat([Buffer.from([0, 0xff, 0xd8]), Buffer.from("acme"), Buffer.from([0, 0xc3])]));
  assert.deepEqual(kinds(check(oss, man, src)), ["deny word: img/b.bin:(binary): acme"]);
});

test("a tracked .py file is red / 追跡下の .py は赤", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["tools/x.py"] = "own";
  add("tools/x.py", "print(1)\n");
  assert.deepEqual(kinds(check(oss, man, src)), ["python file: tools/x.py"]);
});

test("the real manifest has only own / copied-from entries whose sources are tracked here / 本物の名簿の形", () => {
  const here = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const m = JSON.parse(readFileSync(join(here, "vicara/oss/manifest.json"), "utf-8")) as Manifest;
  const ls = new Set(spawnSync("git", ["-C", here, "ls-files"], { encoding: "utf-8" }).stdout.split("\n"));
  assert.ok(Object.keys(m.files).length > 0);
  for (const [p, how] of Object.entries(m.files)) {
    if (how === "own") continue;
    const from = /^copied from (.+)$/.exec(how);
    assert.ok(from, `${p}: ${how}`);
    assert.ok(ls.has(from[1]), `${p}: source ${from[1]} is not tracked in vicara`);
  }
});

//   2026-12-06: maynae went private again because a gate that should not be public (file-watch) got in with only deny words to
//   stop it. A gate, agent or skill is public only by name, as decided in vicara/oss/public.json /
//   2026-12-06: 語を探すだけでは、公開すべきでない門（file-watch）が入るのを止められず、maynae を非公開に戻した。門・agent・skill は、
//   public.json で決めた名前だけ公開する
test("a gate, agent or skill not decided public is red by name, once; hooks/lib/ is not a gate / 公開を決めていない門・agent・skill は名前ごとに 1 回赤。hooks/lib/ は門でない", (t) => {
  const { oss, src, man, add } = setup(t);
  const files = ["plugins/m/hooks/ok-guard.mts", "plugins/m/hooks/new-guard.mts", "plugins/m/hooks/lib/shared.mts", "plugins/m/hooks/hooks.json",
    "plugins/m/agents/ok.md", "plugins/m/agents/new.md", "plugins/m/skills/ok/SKILL.md", "plugins/m/skills/new/SKILL.md", "plugins/m/skills/new/ref.md"];
  for (const p of files) { man.files[p] = "own"; add(p, "x\n"); }
  const pub = { gates: { "ok-guard": {} }, agents: { ok: {} }, skills: { ok: {} } };
  assert.deepEqual(kinds(check(oss, man, src, pub)), [
    "not decided public: plugins/m/agents/new.md (agent new)",
    "not decided public: plugins/m/hooks/new-guard.mts (gate new-guard)",
    "not decided public: plugins/m/skills/new/SKILL.md (skill new)",
  ]);
  const all = { gates: { "ok-guard": {}, "new-guard": {} }, agents: { ok: {}, new: {} }, skills: { ok: {}, new: {} } };
  assert.deepEqual(kinds(check(oss, man, src, all)), []);
});

test("the real public list: each row says when, by whom and why; file-watch and drafter are not on it / 本物の公開の一覧の形", () => {
  const here = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const pub = loadPublic(join(here, "vicara/oss/public.json"));
  const rows = [...Object.entries(pub.gates), ...Object.entries(pub.agents), ...Object.entries(pub.skills)];
  const bad = rows.filter(([, v]) => {
    const r = v as Record<string, unknown>;
    return !/^20\d\d-\d\d-\d\d$/.test(String(r.decided)) || !String(r.by ?? "").trim() || !String(r.why ?? "").trim();
  }).map(([k]) => k);
  assert.ok(rows.length > 0 && bad.length === 0 && !("file-watch" in pub.gates) && !("drafter" in pub.agents),
    `行=${rows.length} 欠けた行=${JSON.stringify(bad)}`);
});

test("the deny words catch the user's name in katakana / 利用者の名前のカタカナも出さない語", { skip: NO_REAL }, (t) => {
  const { oss, src, man, add } = setup(t);
  //   The owner's list holds a word in katakana, and it fires in a comment; "the owner" in katakana does not /
  //   オーナーの一覧にカタカナの語があり、註の中で当たる。「オーナー」は当てない
  const kana = (REAL ?? []).find((w) => /^\p{Script=Katakana}+$/u.test(w));
  assert.ok(kana, "no word in katakana in the owner's list / オーナーの一覧にカタカナの語が無い");
  add("lib/a.mts", `// ${kana}の決め\n// オーナーの決め\nexport const a = 1;\n`);
  assert.deepEqual(kinds(check(oss, man, src, loadPublic(), REAL)), [`deny word: lib/a.mts:1: ${kana}`]);
});

// ---- maynae_pin.mts: vicara's copies of the shared gate files are held to one maynae version / 共通の門の写しを maynae の 1 つの版に縛る ----

function pinSetup(t: { after: (f: () => void) => void }): { d: string; pin: Pin; write: (p: string, b: string) => void } {
  const d = mkdtempSync(join(tmpdir(), "maynae-pin-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  sh(d, "init", "-q");
  const write = (p: string, b: string) => put(d, p, b);
  write("m/g.mts", "/** maynae's comment */\nconst dir = \"maynae\";\nexport const e = d.maynae_event; // why\n");
  sh(d, "add", "-A");
  sh(d, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "m");
  write("v/g.mts", "//   vicara's history comment (2026-11-01)\nconst dir = \"ratchet\";\nexport const e = d.ratchet_event;\n");
  const commit = spawnSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf-8" }).stdout.trim();
  const pin: Pin = { commit, allow: [["\"ratchet\"", "\"maynae\""], ["ratchet_event", "maynae_event"]],
    files: [{ maynae: "m/g.mts", vicara: "v/g.mts", code_sha256: pinSha(pinCode(readFileSync(join(d, "m/g.mts"), "utf-8"))) }] };
  return { d, pin, write };
}

test("maynae_pin: a copy that differs only in comments and allowed names is green, against the copy and the clone / コメントと許した名前だけ違う写しは緑", (t) => {
  const { d, pin } = pinSetup(t);
  assert.deepEqual(checkCopies(pin, d), []);
  assert.deepEqual(checkClone(pin, d), []);
});

test("maynae_pin: a code change in the copy alone is red / 写しのコードだけを変えると赤", (t) => {
  const { d, pin, write } = pinSetup(t);
  write("v/g.mts", "const dir = \"ratchet\";\nexport const e = d.ratchet_event ?? 1;\n");
  assert.deepEqual(checkCopies(pin, d), [`v/g.mts: code differs from m/g.mts at ${pin.commit.slice(0, 12)}`]);
  write("v/g.mts", "const dir = \"ratchet2\";\nexport const e = d.ratchet_event;\n");
  assert.equal(checkCopies(pin, d).length, 1, "a name outside the allowed pairs is a difference");
});

test("maynae_pin: a fingerprint that is not the pinned commit's, or a commit the clone lacks, is red / 版と合わない指紋・clone に無い版は赤", (t) => {
  const { d, pin } = pinSetup(t);
  const other = { ...pin, files: [{ ...pin.files[0], code_sha256: "0".repeat(64) }] };
  assert.deepEqual(checkClone(other, d), [`m/g.mts: the fingerprint is not the one at ${pin.commit.slice(0, 12)}`]);
  const gone = { ...pin, commit: "1".repeat(40) };
  assert.equal(checkClone(gone, d).length, 1);
  assert.match(checkClone(gone, d)[0], /not found at 111111111111/u);
  assert.deepEqual(checkCopies({ ...pin, commit: "abc" }, d), ["commit is not a full sha: abc"]);
});

test("maynae_pin: the real pin holds every copy in this tree / 本物の表で、この木の写しは全部緑", () => {
  const here = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const pin = JSON.parse(readFileSync(join(here, "vicara/oss/maynae-pin.json"), "utf-8")) as Pin;
  assert.deepEqual(pin.files.map((f) => f.vicara).sort(),
    ["plugins/vicara/hooks/dispatch.mts", "plugins/vicara/hooks/lib/gate.mts"]
      // push-guard and pr-guard left the pin on 2026-12-02: vicara keeps checks public maynae left out / 公開版が抜いた検査を vicara は残すので縛らない
      // cut-note left on 2026-12-03: it is maynae's file taken in whole (vendor) / cut-note は 2026-12-03 に外れた（maynae の file を丸ごと取り込んだ）
      // the gates and the other parts left on 2026-12-03: maynae's files taken in whole (plan B step 3) / 門とほかの部品は 2026-12-03 に外れた（案 B の段 3）
  );
  assert.deepEqual(checkCopies(pin, here), []);
});

//   2026-12-08: maynae moved its plugin from plugins/maynae/ to dist/claude-code/, and the prefix stopped being written in the code
//   12-08: maynae が plugin を plugins/maynae/ から dist/claude-code/ に移し、頭をコードに書かなくなった
test("maynae_pin: a taken-in file keeps its path from the last folder of its from entry on, whatever the prefix / 取り込む file の道は from の最後の folder から先（頭が何でも）", (t) => {
  const { d } = pinSetup(t);
  put(d, "dist/claude-code/hooks/lib/gate.mts", "x\n");
  put(d, "dist/claude-code/data/gate_messages.json", "{}\n");
  put(d, "dist/claude-code/agents/peer.md", "not taken / 取り込まない\n");
  sh(d, "add", "-A");
  sh(d, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "dist");
  const commit = spawnSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf-8" }).stdout.trim();
  assert.deepEqual(Object.fromEntries(vendorFiles(d, commit, ["dist/claude-code/hooks", "dist/claude-code/data/"])), {
    "dist/claude-code/hooks/lib/gate.mts": "hooks/lib/gate.mts",
    "dist/claude-code/data/gate_messages.json": "data/gate_messages.json",
  });
});

//   2026-12-12: vicara retired its copies of the promises maynae owns and took their targets out; the wiring test counts a taken-in
//   gate's targets from the pin / 12-12: maynae が持つ約束の写しを vicara は引退にして的を外した。配線の試験は取り込んだ門の的を pin で数える
test("maynae_pin: maynae's targets are counted per taken-in file by the end of their path, and only files with one or more are written / maynae の的は道の終わりで取り込んだ file ごとに数え、1 本以上の file だけ書く", () => {
  const list = [{ file: "packages/core/hooks/a-guard.mts" }, { file: "packages/core/hooks/a-guard.mts" },
    { file: "packages/core/hooks/lib/x.mts" }, { file: "packages/core/myhooks/a-guard.mts" }, { file: "hooks/c.mts" }];
  assert.deepEqual(vendorTargets(list, ["hooks/a-guard.mts", "hooks/lib/x.mts", "hooks/none.mts", "hooks/c.mts"]),
    { "hooks/a-guard.mts": 2, "hooks/c.mts": 1, "hooks/lib/x.mts": 1 });
  assert.deepEqual(vendorTargets(list, ["hooks/a-guard.mts"]), { "hooks/a-guard.mts": 2 }, "myhooks/a-guard.mts is not hooks/a-guard.mts / 道の終わりが folder の名前の途中から同じ file は数えない");
});

test("maynae_pin: recorded target counts that are not maynae's at the vendor commit are red against the clone / 記した的の数が取り込んだ版の maynae の数と違えば、clone と比べて赤", (t) => {
  const { d } = pinSetup(t);
  put(d, "dist/claude-code/hooks/a-guard.mts", "x\n");
  put(d, ".vicara/ledger/mutations.json", JSON.stringify([{ file: "packages/core/hooks/a-guard.mts" }]) + "\n");
  //   the gate's own test in maynae quotes the gate's file / maynae の門の専用の試験は門の file 名を引用する
  put(d, "tests/test_gate_a.ts", 'const GATE = "a-guard.mts";\n');
  sh(d, "add", "-A");
  sh(d, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "ledger");
  const commit = spawnSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf-8" }).stdout.trim();
  const v = { commit, from: ["dist/claude-code/hooks"], dir: "x", files: { "hooks/a-guard.mts": pinSha("x\n") },
    tests: { "hooks/a-guard.mts": ["tests/test_gate_a.ts"] } };
  assert.deepEqual(checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 1 } }, d), []);
  const red = checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 2 } }, d);
  assert.equal(red.length, 1);
  assert.match(red[0], /vendor\.targets are not the counts/u);
  assert.equal(checkVendorClone({ ...v, targets: undefined }, d).length, 1, "no counts recorded is red too / 数を記していなくても赤");
  //   2026-12-12: the tests list is checked the same way / 試験の一覧も同じく比べる
  const redT = checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 1 }, tests: {} }, d);
  assert.equal(redT.length, 1);
  assert.match(redT[0], /vendor\.tests are not maynae's own gate tests/u);
});

//   2026-12-12: vicara took out its copies of the gate-only tests; the wiring test reads a taken-in gate's own tests in maynae from the pin
//   12-12: vicara は門だけを試す写しの試験を外した。配線の試験は取り込んだ門の maynae の専用の試験を pin で読む
test("maynae_pin: a taken-in gate's own tests are maynae's test_gate_<gate>.ts that quote the gate's file outside comments; lib/ files and other names are not counted / 取り込んだ門の専用の試験は、コメントの外で門の file 名を引用する maynae の test_gate_<門>.ts。lib/ と別の名前は数えない", () => {
  const files: [string, string][] = [
    ["tests/test_gate_a.ts", 'run("hooks/a-guard.mts")\n'],
    ["tests/test_gate_b-c.ts", '// "b-c-guard.mts" is named only in a comment\n'],
    ["tests/test_gate_b_c.ts", "load('b-c-guard.mts')\n"],
    ["tests/test_gate_stall.ts", "x(`stall-watch.mts`)\n"],
    ["tests/test_gate_other.ts", '"a-guard.mts"\n'],
    ["tests/test_gate_lib.ts", '"lib.mts"\n'],
  ];
  assert.deepEqual(vendorTests(files, ["hooks/a-guard.mts", "hooks/b-c-guard.mts", "hooks/stall-watch.mts", "hooks/lib/lib.mts", "hooks/none.mts"]),
    { "hooks/a-guard.mts": ["tests/test_gate_a.ts"], "hooks/b-c-guard.mts": ["tests/test_gate_b_c.ts"], "hooks/stall-watch.mts": ["tests/test_gate_stall.ts"] });
});

//   2026-12-13: P29, a test kept in both places drifts / 2 か所に在る試験はずれる
test("maynae_pin: a test file name that vicara and maynae both have is red unless the pin allows it with a reason, and an allowed name no longer in both is red too / vicara と maynae の両方に在る試験の file の名前は、記録が理由つきで許さなければ赤。許した名前が両方に無くなっても赤", () => {
  const v = ["plugins/x/tests/test_a.ts", "packages/core/test/test_b.ts", "plugins/x/tests/test_c.ts", "plugins/x/tests/helper.ts"];
  const m = ["tests/test_a.ts", "tests/test_b.ts", "tests/helper.ts", "tests/test_d.ts"];
  assert.deepEqual(sameNameTests(v, m), ["test_a.ts is a test file in both vicara and maynae", "test_b.ts is a test file in both vicara and maynae"]);
  assert.deepEqual(sameNameTests(v, m, { "test_b.ts": "why" }), ["test_a.ts is a test file in both vicara and maynae"]);
  assert.deepEqual(sameNameTests(v, m, { "test_a.ts": "why", "test_b.ts": "why", "test_c.ts": "why" }),
    ["test_c.ts is allowed in vendor.same_name but is no longer in both (take it out)"]);
});

test("maynae_pin: with no clone at the path, the clone check is red, not skipped / clone が無ければ赤で、飛ばさない", (t) => {
  const { d, pin } = pinSetup(t);
  const none = join(d, "no-clone");
  assert.deepEqual(checkClone(pin, none), [`no maynae clone at ${none} (set MAYNAE_OSS)`]);
  assert.equal(localClone({ MAYNAE_OSS: none }), none);
});

test("the words of 2026-12-07 fire (other repos, customer work, a dropped plan, the company's domain, the session name as a word); `-qm` does not / 12-07 の語は当たる。`-qm` の旗は当てない", (t) => {
  const { oss, src, man, add } = setup(t);
  //   The words themselves now live in the owner's list outside the repo ("each deny word fires" checks them); the session name is a form
  //   in the code / 語そのものは repo の外のオーナーの一覧に移した（「出さない語はどれも当たる」が見る）。セッション名はコードの型
  const words = ["the qm session", "QM said"];
  man.files["lib/w7.txt"] = "own";
  add("lib/w7.txt", words.map((w) => `x ${w} y`).join("\n") + "\n" + "git commit -qm start\n");
  const hits = check(oss, man, src).filter((p) => p.kind === "deny word" && p.path === "lib/w7.txt").map((p) => p.line);
  for (let i = 1; i <= words.length; i++) assert.ok(hits.includes(i), `line ${i} (${words[i - 1]}) did not fire`);
  assert.ok(!hits.includes(words.length + 1), "`git commit -qm` fired");
});

test("public names do not fire (2026-12-10, the owner's decision) / 公開の語は当たらない", { skip: NO_REAL }, (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/pub.txt"] = "own";
  add("lib/pub.txt", "vicara\nreq-tools\nrust-idp\nVicara and Rust-IDP\n");
  const hits = check(oss, man, src, loadPublic(), REAL).filter((p) => p.kind === "deny word" && p.path === "lib/pub.txt");
  assert.deepEqual(hits, []);
});

test("son-risa/maynae is allowed in the site build files (2026-12-10) / サイトの build の file でも許す", (t) => {
  const { oss, src, man, add } = setup(t);
  for (const f of ["site/mkdocs.en.yml", "site/mkdocs.ja.yml", "site/prepare.mjs"]) { man.files[f] = "own"; add(f, "repo_url: https://github.com/son-risa/maynae\n"); }
  man.files["site/other.yml"] = "own"; add("site/other.yml", "repo_url: https://github.com/son-risa/maynae\n");
  const hits = check(oss, man, src).filter((p) => p.kind === "deny word").map((p) => p.path);
  assert.deepEqual(hits, ["site/other.yml"]);
});

test("with no deny-word list, the deny words are skipped, the forms still fire, and the CLI says so (2026-12-15) / 一覧が無ければ語は飛ばし、型は当て、CLI は「一覧が無い」と言う", (t) => {
  const { oss, src, man, add } = setup(t);
  const none = join(oss, "..", "no-such-list.txt");
  assert.equal(loadDenyWords(none), null);
  assert.equal(denyWordsFile({ VICARA_DENY_WORDS: none }), none);
  man.files["lib/n.txt"] = "own";
  add("lib/n.txt", "acme\nrule N-115\n");
  assert.deepEqual(kinds(check(oss, man, src, loadPublic(), null)), ["deny word: lib/n.txt:2: N-115"]);
  assert.deepEqual(kinds(check(oss, man, src, loadPublic(), [])), ["deny word: lib/n.txt:2: N-115"], "an empty list matches nothing / 空の一覧はどこにも当てない");
  const f = join(oss, "..", "m.json");
  writeFileSync(f, JSON.stringify(man));
  const r = spawnSync(process.execPath, [TOOL, oss, "--src", src, "--manifest", f], { encoding: "utf-8", env: { ...process.env, VICARA_DENY_WORDS: none } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stderr.includes(noListNote(none)), r.stderr);
  assert.match(r.stdout, /^deny word: lib\/n\.txt:2: N-115$/m);
});
