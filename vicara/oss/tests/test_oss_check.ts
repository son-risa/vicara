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
import { check, format, initManifest, loadPublic, writeCopies, type Manifest, type Problem } from "../check_oss.mts";
import { loosenings, parseConfig, targetOf, wordsPath } from "../publish-config.mts";
import { checkClone, checkCopies, checkPlugin, checkVendorClone, localClone, code as pinCode, sha as pinSha, bareGates, failedNames, registryGates, sameNameTests, vendorFiles, vendorReached, vendorTargets, vendorTests, type Pin } from "../maynae_pin.mts";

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
//   The list is the test's own made-up words (2026-12-16: the real list lives outside the repo, so no word of it is written here) /
//   一覧は試験の作り物の語（2026-12-16: 本物の一覧は repo の外。ここにはその語を書かない）
const Z = "zub" + "ostra", K = "kel" + "parin", ORG = "son" + "-risa";
const W = [Z, K, "/hom" + "ez/", "PR" + "M-", ORG, "ハナ" + "コ"];
const PUBNAME = `${ORG}/maynae`;
//   A word of the list is named by its number, never itself (review 1b63ae07 F4) / 一覧の語は番号で言い、語そのものは出さない（査読 1b63ae07 F4）
const wn = (w: string): string => `一覧の ${W.indexOf(w) + 1} 番目の語 / word #${W.indexOf(w) + 1} of the list`;
const HZ = "/hom" + "ez/", PR = "PR" + "M-", HK = "ハナ" + "コ";
const chk = (oss: string, man: Manifest, src: string, pub: ReturnType<typeof loadPublic> = loadPublic()): Problem[] => check(oss, man, src, pub, W, PUBNAME);

test("a clean repo passes, and --init rebuilds the same manifest / 緑の repo は通り、--init は同じ名簿を作る", (t) => {
  const { oss, src, man } = setup(t);
  assert.deepEqual(kinds(chk(oss, man, src)), []);
  assert.deepEqual(initManifest(oss, src), man);
  const list = join(oss, "..", "words.txt");
  writeFileSync(list, `# 作り物\n${Z}\n`);
  const r = spawnSync(process.execPath, [TOOL, oss, "--src", src, "--words", list, "--manifest", (() => { const f = join(oss, "..", "m.json"); writeFileSync(f, JSON.stringify(man)); return f; })()], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^ok: 3 tracked files, 0 problems$/m);
});

test("the CLI reads the word list from outside the repo: none or an empty one is rc 2, --target reads the row's paths under HOME (2026-12-16) / CLI は repo の外の一覧を読む。無い・空なら rc 2。--target は行の道を HOME の下で読む", (t) => {
  const { oss, src, man, add } = setup(t);
  const home = join(oss, "..", "home");
  mkdirSync(join(home, ".config", "vicara"), { recursive: true });
  const mf = join(oss, "..", "m.json");
  writeFileSync(mf, JSON.stringify(man));
  const go = (...a: string[]) => spawnSync(process.execPath, [TOOL, oss, "--src", src, ...a], { encoding: "utf-8", env: { ...process.env, HOME: home } });
  const none = go("--manifest", mf, "--words", join(home, "no-such.txt"));
  writeFileSync(join(home, "empty.txt"), "# only\n\n");
  const empty = go("--manifest", mf, "--words", join(home, "empty.txt"));
  //   --target: the src's committed .vicara/publish.json; its words path is under the HOME given / src の commit 済みの設定の行。語の道は渡した HOME の下
  put(src, ".vicara/publish.json", JSON.stringify({ version: 1, targets: [{ repo: PUBNAME, kind: "manifest", manifest: "m.json", public: "p.json",
    words: "~/lists/row-words.txt" }] }));
  put(src, "m.json", JSON.stringify(man));
  put(src, "p.json", JSON.stringify({ gates: {}, agents: {}, skills: {} }));
  sh(src, "add", "-A");
  sh(src, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "settings");
  const tNone = go("--target", PUBNAME);
  //   The row's path, not the default list's: dropping the row's path would read the default under HOME and stay rc 2 /
  //   既定の一覧と違う道にする。行の道を読まなければ HOME の下の既定を読み、rc 2 のまま
  mkdirSync(join(home, "lists"), { recursive: true });
  writeFileSync(join(home, "lists", "row-words.txt"), `${K}\n`);
  add("lib/a.mts", `// ${K}\n`);
  const tRed = go("--target", PUBNAME);
  assert.deepEqual([none.status, empty.status, tNone.status, tRed.status, tRed.stdout.trim().split("\n")], [2, 2, 2, 1, ["deny word: lib/a.mts:1: 一覧の 1 番目の語 / word #1 of the list", "red: 3 tracked files, 1 problems"]],
    `${none.stderr} ／ ${empty.stderr} ／ ${tNone.stderr} ／ ${tRed.stdout}${tRed.stderr}`);
});

test("an unlisted tracked file is red / 名簿に無い file は赤", (t) => {
  const { oss, src, man, add } = setup(t);
  add("lib/extra.mts", "export {};\n");
  assert.deepEqual(kinds(chk(oss, man, src)), ["not in manifest: lib/extra.mts"]);
});

test("an untracked file is not looked at (git ls-files, not find) / 追跡していない file は見ない", (t) => {
  const { oss, src, man } = setup(t);
  put(oss, "notes.txt", "外部の収集の仕事\n");
  assert.deepEqual(kinds(chk(oss, man, src)), []);
});

test("a manifest path not tracked in the OSS is red / 名簿の file が無ければ赤", (t) => {
  const { oss, src, man } = setup(t);
  sh(oss, "rm", "-q", "lib/a.mts");
  assert.deepEqual(kinds(chk(oss, man, src)), ["missing: lib/a.mts"]);
});

test("a copied file that drifted is red, and --write copies it back without committing / 写しのずれは赤。--write で戻す（commit しない）", (t) => {
  const { oss, src, man } = setup(t);
  writeFileSync(join(src, "plugins/x/hooks/hooks.json"), '{"hooks": {"Stop": []}}\n');
  assert.deepEqual(kinds(chk(oss, man, src)), ["copy drifted: hooks/hooks.json (plugins/x/hooks/hooks.json)"]);
  const head = spawnSync("git", ["-C", oss, "rev-parse", "--verify", "-q", "HEAD"], { encoding: "utf-8" }).stdout;
  assert.deepEqual(writeCopies(oss, man, src), ["hooks/hooks.json"]);
  assert.equal(readFileSync(join(oss, "hooks/hooks.json"), "utf-8"), '{"hooks": {"Stop": []}}\n');
  assert.deepEqual(kinds(chk(oss, man, src)), []);
  assert.equal(spawnSync("git", ["-C", oss, "rev-parse", "--verify", "-q", "HEAD"], { encoding: "utf-8" }).stdout, head);
  assert.match(spawnSync("git", ["-C", oss, "status", "--short"], { encoding: "utf-8" }).stdout, /^ M hooks\/hooks\.json$/m);
});

test("a deny word is red with file:line and the word only, case-insensitive / 出さない語は赤。file:行と語だけ。大小を問わない", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/b.mts"] = "own";
  add("lib/b.mts", `ok\nconst p = '/homez/someone/x'; // see ${Z.toUpperCase()} and Kelparin\nrule N-115 and N-15 and PRM-63\n`);
  const got = kinds(chk(oss, man, src));
  assert.deepEqual(got, [`deny word: lib/b.mts:2: ${wn(HZ)}`, `deny word: lib/b.mts:2: ${wn(Z)}`, `deny word: lib/b.mts:2: ${wn(K)}`,
    "deny word: lib/b.mts:3: N-115"]);
  assert.ok(!got.join("\n").includes("someone"), "never prints more than the matched word / 語より先は出さない");
});

test("each word of the list given fires, and the number shape / 渡した一覧の語と番号の形はどれも当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  const words = [...W, "N-123"];
  man.files["lib/w.txt"] = "own";
  add("lib/w.txt", words.map((w) => `x ${w} y`).join("\n") + "\n");
  const lines = chk(oss, man, src).filter((p) => p.kind === "deny word").map((p) => p.line);
  for (let i = 1; i <= words.length; i++) assert.ok(lines.includes(i), `line ${i} (${words[i - 1]}) did not fire`);
});

test("the words of the 12-04 line and the noun promise pass: technical content is public (2026-12-11, the owner's decision) / 12-04 の線の語と名詞の promise は通す: 技術の中身は公開（2026-12-11、オーナーの決め）", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/w4.txt"] = "own";
  add("lib/w4.txt", ["約束", "台帳", "ledger", "変異", "mutation", "expect_red", "引退", "a promise kept", "Promises", "We keep the promise."].map((w) => `x ${w} y`).join("\n") + "\n");
  assert.deepEqual(chk(oss, man, src).filter((p) => p.path === "lib/w4.txt"), []);
  //   People and the company's own names still fire on the same file (negative control) / 同じ file で人と社内の名前は今も当たる（陰性対照）
  man.files["lib/w5.txt"] = "own";
  add("lib/w5.txt", `a ledger kept by ${Z}\nmutation testing at ${ORG}\n`);
  assert.deepEqual([...new Set(chk(oss, man, src).filter((p) => p.kind === "deny word" && p.path === "lib/w5.txt").map((p) => p.line))].sort(), [1, 2]);
});

test("the product name amate passes in any spelling; the internal system name still fires (2026-12-08) / 製品名 amate は綴りを問わず通す。社内の仕組みの名前は当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/a2.txt"] = "own";
  add("lib/a2.txt", `an amateur photographer\nadapters/amate/\nAMATE\nAmate\nthe Amate${K} queue\namate${K.toUpperCase()}\n`);
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: lib/a2.txt:5: ${wn(K)}`, `deny word: lib/a2.txt:6: ${wn(K)}`]);
});

test("a word of the list written in full-width letters fires, named by its number (review 1b63ae07 F4) / 全角で書いた一覧の語も当たり、番号で言う", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/fw.txt"] = "own";
  const full = [...K.toUpperCase()].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join("");
  add("lib/fw.txt", `x\nsee ${full} here\n`);
  const got = kinds(chk(oss, man, src));
  assert.deepEqual(got, [`deny word: lib/fw.txt:2: ${wn(K)}`]);
  assert.ok(!got.join("\n").toLowerCase().includes(K), "the word itself is never printed / 語そのものは出さない");
});

test("a card's number (PRM- and digits) passes; PRM- alone or in lower case still fires (2026-12-08) / カードの番号（PRM- と数字）は通す。PRM- だけや小文字は当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/c.md"] = "own";
  add("lib/c.md", "cards: PRM-108, PRM-7\nPRM-\nprm-12\nPRM-12a\n");
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: lib/c.md:2: ${wn(PR)}`, `deny word: lib/c.md:3: ${wn(PR)}`, `deny word: lib/c.md:4: ${wn(PR)}`]);
});

test("son-risa/maynae is also allowed in the two install pages of the docs site, and in no other page (2026-12-08) / 文書の入れ方の頁 2 枚でも許し、ほかの頁では当てる", (t) => {
  const { oss, src, man, add } = setup(t);
  for (const p of ["site/en/get-started.md", "site/ja/get-started.md", "site/en/index.md"]) { man.files[p] = "own"; add(p, "/plugin marketplace add son-risa/maynae\nson-risa/other\n"); }
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: site/en/get-started.md:2: ${wn(ORG)}`, `deny word: site/en/index.md:1: ${wn(ORG)}`,
    `deny word: site/en/index.md:2: ${wn(ORG)}`, `deny word: site/ja/get-started.md:2: ${wn(ORG)}`]);
});

test("a deny word in a tracked path is red even when the contents are clean (2026-11-18) / 中身が緑でも、道に出さない語があれば赤", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files[`docs/${K}-notes.md`] = "own";
  man.files["Zubostra/x.txt"] = "own";
  add(`docs/${K}-notes.md`, "clean\n");
  add("Zubostra/x.txt", "clean\n");
  assert.deepEqual(kinds(chk(oss, man, src)).sort(), [`deny word in path: Zubostra/x.txt: ${wn(Z)}`, `deny word in path: docs/${K}-notes.md: ${wn(K)}`]);
});

test("son-risa/maynae is allowed only in README.md and README_ja.md / son-risa/maynae は README の 2 つでだけ許す", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["README_ja.md"] = "own"; man.files["docs/README.md"] = "own"; man.files["lib/c.mts"] = "own";
  add("README_ja.md", "son-risa/maynae.git から入れる\n");
  add("docs/README.md", "son-risa/maynae\n");
  add("lib/c.mts", "// son-risa/maynae\n");
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: docs/README.md:1: ${wn(ORG)}`, `deny word: lib/c.mts:1: ${wn(ORG)}`]);
  add("README.md", `son-risa/maynae-evals and son-risa/${K}\n`);
  assert.deepEqual(kinds(chk(oss, man, src)).filter((s) => s.startsWith("deny word: README.md")),
    [`deny word: README.md:1: ${wn(ORG)}`, `deny word: README.md:1: ${wn(ORG)}`, `deny word: README.md:1: ${wn(K)}`]);
});

test("a binary file does not break the scan and still gets checked / binary でも壊れず、中も見る", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["img/a.bin"] = "own"; man.files["img/b.bin"] = "own";
  add("img/a.bin", Buffer.from([0, 255, 254, 0x89, 0x50, 0, 1, 2]));
  add("img/b.bin", Buffer.concat([Buffer.from([0, 0xff, 0xd8]), Buffer.from(K), Buffer.from([0, 0xc3])]));
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: img/b.bin:(binary): ${wn(K)}`]);
});

test("a tracked .py file is red / 追跡下の .py は赤", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["tools/x.py"] = "own";
  add("tools/x.py", "print(1)\n");
  assert.deepEqual(kinds(chk(oss, man, src)), ["python file: tools/x.py"]);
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
  assert.deepEqual(kinds(chk(oss, man, src, pub)), [
    "not decided public: plugins/m/agents/new.md (agent new)",
    "not decided public: plugins/m/hooks/new-guard.mts (gate new-guard)",
    "not decided public: plugins/m/skills/new/SKILL.md (skill new)",
  ]);
  const all = { gates: { "ok-guard": {}, "new-guard": {} }, agents: { ok: {}, new: {} }, skills: { ok: {}, new: {} } };
  assert.deepEqual(kinds(chk(oss, man, src, all)), []);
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

test("a word of the list in katakana fires / 一覧のカタカナの語も当たる", (t) => {
  const { oss, src, man, add } = setup(t);
  add("lib/a.mts", "// ハナコさんの決め\nexport const a = 1;\n");
  assert.deepEqual(kinds(chk(oss, man, src)), [`deny word: lib/a.mts:1: ${wn(HK)}`]);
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

test("maynae_pin: the maynae plugin offered next to vicara is the version taken in / 並べて使う maynae のプラグインは、取り込んだ版と同じ", (t) => {
  const d = mkdtempSync(join(tmpdir(), "pin-plugin-")), sha = "a".repeat(40);
  t.after(() => rmSync(d, { recursive: true, force: true }));
  for (const f of ["plugins/vicara/data", ".claude-plugin"]) mkdirSync(join(d, f), { recursive: true });
  const put = (commit: string, version: string, market: string): string[] => {
    writeFileSync(join(d, "plugins/vicara/data/maynae-plugin.json"), JSON.stringify({ commit, version }));
    writeFileSync(join(d, ".claude-plugin/marketplace.json"), JSON.stringify({ plugins: [{ name: "vicara" }, { name: "maynae", source: { sha: market } }] }));
    return checkPlugin({ commit: sha } as never, d);
  };
  assert.deepEqual(put(sha, "1.2.3", sha), []);
  assert.match(put("b".repeat(40), "1.2.3", sha).join(), /^plugins\/vicara\/data\/maynae-plugin\.json: [^,]*$/u);
  assert.equal(put(sha, "", sha).length, 1);
  assert.match(put(sha, "1.2.3", "b".repeat(40)).join(), /^\.claude-plugin\/marketplace\.json: [^,]*$/u);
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
  //   a root of its own: the real repository records another version of maynae / 比べる側の木は空にする。本物の木は maynae の別の版を記している
  const bare = join(d, "none");
  put(d, "dist/claude-code/hooks/a-guard.mts", "x\n");
  //   2026-12-15: maynae's registry of 20 gates, each with a target bound to a live promise (the check moved from maynae) /
  //   maynae の名簿の門 20 本。どれも生きた約束に結んだ的を持つ（maynae から移した検査）
  const gates = ["a-guard.mts", ...Array.from({ length: 19 }, (_, i) => `g${i}-guard.mts`)];
  put(d, "adapters/claude-code/hooks/registry.json", JSON.stringify({ _why: ["x"], PreToolUse: gates.map((script) => ({ script })) }) + "\n");
  put(d, ".vicara/ledger/promises.json", JSON.stringify({ "PRM-1": { state: "active" } }) + "\n");
  put(d, ".vicara/ledger/mutations.json", JSON.stringify([{ file: "packages/core/hooks/a-guard.mts", promise: "PRM-1" },
    ...gates.slice(1).map((g) => ({ file: `packages/other/${g}`, promise: "PRM-1" })), ...gates.slice(1).map((g) => ({ file: `packages/core/hooks/${g}`, promise: "PRM-1" }))]) + "\n");
  //   the test writes one ledger line as the gate's test (the writer is its own file name) / 試験は門の試験として台帳に 1 行書く
  //   (into the copy the check makes, which it removes after) / （確かめが作る写しの中に書く。写しは後で消える）
  put(d, "tests/test_gate_a.ts", 'import { appendFileSync } from "node:fs";\n'
    + 'const GATE = "a-guard.mts";\nappendFileSync("ledger.jsonl", JSON.stringify({ hook: "a-guard", decision: "deny", rule: "r1" }) + "\\n");\n');
  sh(d, "add", "-A");
  sh(d, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "ledger");
  const commit = spawnSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf-8" }).stdout.trim();
  const v = { commit, from: ["dist/claude-code/hooks"], dir: "x", files: { "hooks/a-guard.mts": pinSha("x\n") },
    tests: { "hooks/a-guard.mts": ["tests/test_gate_a.ts"] }, reached: { "hooks/a-guard.mts": ["deny/r1"] } };
  assert.deepEqual(checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 1 } }, d, bare), []);
  const red = checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 2 } }, d, bare);
  assert.equal(red.length, 1);
  assert.match(red[0], /vendor\.targets are not the counts/u);
  assert.equal(checkVendorClone({ ...v, targets: undefined }, d, bare).length, 1, "no counts recorded is red too / 数を記していなくても赤");
  //   2026-12-12: the tests list is checked the same way / 試験の一覧も同じく比べる
  const redT = checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 1 }, tests: {} }, d, bare);
  assert.equal(redT.length, 1);
  assert.match(redT[0], /vendor\.tests are not maynae's own gate tests/u);
  //   2026-12-12: and the branches maynae's own tests reach / maynae の試験が通す枝も同じく比べる
  const redR = checkVendorClone({ ...v, targets: { "hooks/a-guard.mts": 1 }, reached: {} }, d, bare);
  assert.equal(redR.length, 1);
  assert.match(redR[0], /vendor\.reached are not the branches maynae's own tests reach/u);
  //   2026-12-15: a registry gate with no target bound to a live promise in maynae's ledger is red / 生きた約束に結んだ的の無い名簿の門は赤
  put(d, "adapters/claude-code/hooks/registry.json", JSON.stringify({ PreToolUse: [...gates, "new-guard.mts"].map((script) => ({ script })) }) + "\n");
  sh(d, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qam", "a gate wired but not in the ledger");
  const c2 = spawnSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf-8" }).stdout.trim();
  const redG = checkVendorClone({ ...v, commit: c2, targets: { "hooks/a-guard.mts": 1 } }, d, bare);
  assert.deepEqual(redG.map((x) => x.replace(/ at [0-9a-f]{12}.*$/u, "")), ["vendor: maynae's gate new-guard.mts has no target bound to a live promise"]);
});

//   2026-12-15: a red seen only inside the local CI said only "did not pass" / 手元 CI の中でだけ出た赤は「通らなかった」としか言わなかった
test("maynae_pin: the red line names maynae's failed tests from node --test's output, without the summary line and the time; with none named it gives the rc / 赤の行は落ちた試験の名前を添える（まとめの行と時間は除く）。名前が無ければ rc", () => {
  const out = ["✔ a (1ms)", "✖ b fails (12.5ms)", "✖ failing tests:", "", "✖ b fails (12.5ms)", "✖ c (3ms)"].join("\n");
  assert.deepEqual(failedNames(out, 1), ["b fails", "c"]);
  assert.deepEqual(failedNames("", null, "SIGTERM"), ["rc null SIGTERM, no failed test named"]);
});

//   2026-12-15: moved from maynae's tests/test_requirements_data.ts (maynae does not judge its own gates) / maynae から移した
test("maynae_pin: maynae's registry gates each need a target on packages/core/hooks/<gate> bound to a promise whose state is active; _why is not a gate / maynae の名簿の門はどれも、packages/core/hooks/<門> に当たり生きた約束に結んだ的を要る。_why は門でない", () => {
  assert.deepEqual(registryGates({ _why: [{ script: "why.mts" }], PreToolUse: [{ script: "b.mts" }, { script: "a.mts" }], Stop: [{ script: "a.mts" }, {}] }), ["a.mts", "b.mts"]);
  const promises = { "PRM-1": { state: "active" }, "PRM-2": { state: "retired" } };
  const targets = [
    { file: "packages/core/hooks/a.mts", promise: "PRM-1" },
    { file: "packages/core/hooks/b.mts", promise: "PRM-2" },
    { file: "packages/other/c.mts", promise: "PRM-1" },
    { file: "packages/core/hooks/d.mts", promise: "PRM-9" },
    { file: "packages/core/hooks/e.mts" },
  ];
  assert.deepEqual(bareGates(["a.mts", "b.mts", "c.mts", "d.mts", "e.mts"], targets, promises), ["b.mts", "c.mts", "d.mts", "e.mts"]);
});

//   2026-12-12: vicara's reachability test counts these branches as reached for the taken-in gates / 取り込んだ門の到達はこの枝で数える
test("maynae_pin: the branches maynae's tests reach are read per taken-in gate from the collector's lines whose writer is the gate, its broken copy or its test_gate_ file; other writers and gates not taken in are not counted / maynae の試験が通す枝は、書き手が門・壊した写し・test_gate_ の行だけから、取り込んだ門ごとに読む", () => {
  const ln = (who: string, hook: string, decision: string, rule: string): string =>
    JSON.stringify({ argv0: who, line: JSON.stringify({ hook, decision, rule }) });
  const tee = [
    ln("a-guard.mts", "a-guard", "deny", "r2"),
    ln("broken_a-guard.mts", "a-guard", "pass", "r1"),
    ln("test_gate_a.ts", "a-guard", "deny", "r2"),
    ln("test_other.ts", "a-guard", "skip", "by_other_writer"),
    ln("b-guard.mts", "b-guard", "deny", "not_taken_in"),
    "not json",
  ].join("\n");
  assert.deepEqual(vendorReached(tee, ["hooks/a-guard.mts", "hooks/c-guard.mts", "data/x.json"]), { "hooks/a-guard.mts": ["deny/r2", "pass/r1"] });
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

test("the words of 2026-12-07 fire (other repos, customer work, patent, the company's domain, the session name as a word); `-qm` does not / 12-07 の語は当たる。`-qm` の旗は当てない", (t) => {
  const { oss, src, man, add } = setup(t);
  //   Since 2026-12-16 the words of that day live in the list outside the repo; made-up words stand for them, the session name is a
  //   shape kept in the code / 2026-12-16 からその日の語は repo の外の一覧に在る。作り物の語で代える。セッション名はコードに残る形
  const words = [Z, K, "the qm session", "QM said"];
  man.files["lib/w7.txt"] = "own";
  add("lib/w7.txt", words.map((w) => `x ${w} y`).join("\n") + "\n" + "git commit -qm start\n");
  const hits = chk(oss, man, src).filter((p) => p.kind === "deny word" && p.path === "lib/w7.txt").map((p) => p.line);
  for (let i = 1; i <= words.length; i++) assert.ok(hits.includes(i), `line ${i} (${words[i - 1]}) did not fire`);
  assert.ok(!hits.includes(words.length + 1), "`git commit -qm` fired");
});

test("public names do not fire (2026-12-10, the owner's decision) / 公開の語は当たらない", (t) => {
  const { oss, src, man, add } = setup(t);
  man.files["lib/pub.txt"] = "own";
  add("lib/pub.txt", "vicara\nreq-tools\nrust-idp\nVicara and Rust-IDP\n");
  const hits = chk(oss, man, src).filter((p) => p.kind === "deny word" && p.path === "lib/pub.txt");
  assert.deepEqual(hits, []);
});

test("son-risa/maynae is allowed in the site build files (2026-12-10) / サイトの build の file でも許す", (t) => {
  const { oss, src, man, add } = setup(t);
  for (const f of ["site/mkdocs.en.yml", "site/mkdocs.ja.yml", "site/prepare.mjs"]) { man.files[f] = "own"; add(f, "repo_url: https://github.com/son-risa/maynae\n"); }
  man.files["site/other.yml"] = "own"; add("site/other.yml", "repo_url: https://github.com/son-risa/maynae\n");
  const hits = chk(oss, man, src).filter((p) => p.kind === "deny word").map((p) => p.path);
  assert.deepEqual(hits, ["site/other.yml"]);
});

// ---- publish-config / publish-shape (2026-12-16): the settings file, its rows and what loosens it ----
// ---- 公開の設定（2026-12-16）: 設定 file・行・緩める変更 ----
test("the real .vicara/publish.json: both floor names have a row, word lists are outside the repo, manifest and public are files here / 本物の設定の形", () => {
  const here = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const r = parseConfig(readFileSync(join(here, ".vicara", "publish.json"), "utf-8"));
  assert.ok("config" in r, JSON.stringify(r));
  const rows = "config" in r ? r.config.targets : [];
  const m = rows.find((t) => t.repo === PUBNAME), v = rows.find((t) => t.repo === `${ORG}/vicara`);
  assert.deepEqual({ m: m?.kind, v: v?.kind, outside: rows.every((t) => t.words.startsWith("~/")),
    files: [m?.manifest, m?.public].map((f) => !!f && (() => { try { readFileSync(join(here, f)); return true; } catch { return false; } })()) },
  { m: "manifest", v: "words", outside: true, files: [true, true] });
});

test("parseConfig stops what it does not know: kind, a word path in a repo or under /Users/, a row twice, export without a list command / 知らない物は誤り", () => {
  const row = { repo: "A/B", kind: "words", words: "~/w.txt" };
  const err = (o: unknown) => "error" in parseConfig(JSON.stringify(o));
  assert.deepEqual([
    err({ version: 1, targets: [row] }), err({ version: 2, targets: [row] }), err({ version: 1, targets: [{ ...row, kind: "loose" }] }),
    err({ version: 1, targets: [{ ...row, words: "data/w.txt" }] }), err({ version: 1, targets: [{ ...row, words: "/Users/x/w.txt" }] }),
    err({ version: 1, targets: [row, { ...row, repo: "a/b" }] }), err({ version: 1, targets: [{ ...row, kind: "manifest" }] }),
    err({ version: 1, targets: [{ ...row, exclude: ["../x"] }] }), err({ version: 1, targets: [{ ...row, export: { command: "x", clone: "~/c", branch: "main" } }] }),
    err({ version: 1, targets: [{ ...row, words: "$VICARA_DENY_WORDS", export: { command: ["node", "x.mts"], clone: "~/c", branch: "main" } }] }),
  ], [false, true, true, true, true, true, true, true, true, false]);
  const ok = parseConfig(JSON.stringify({ version: 1, targets: [row] }));
  assert.deepEqual("config" in ok ? ok.config.targets[0] : null, { repo: "a/b", kind: "words", words: "~/w.txt", exclude: [] });
  assert.deepEqual([wordsPath("~/w.txt", { HOME: "/h" }), wordsPath("$X", { X: "/l.txt" }), wordsPath("$X", {})], ["/h/w.txt", "/l.txt", null]);
});

test("targetOf: a floor name or a name of the gate's config takes the gate's row (the last root), the sending tree may only add exclude paths; other names take the first row; a word list inside a root, a broken config or another word list is bad_config (review 1b63ae07 F1, F5) / 行の探し方", (t) => {
  const d = mkdtempSync(join(tmpdir(), "pubcfg-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const f = (n: string, o: unknown) => { const p = join(d, n); writeFileSync(p, typeof o === "string" ? o : JSON.stringify(o)); return { root: d, file: p }; };
  const a = f("a.json", { version: 1, targets: [{ repo: "x/one", kind: "words", words: "~/a.txt" }, { repo: "s/only", kind: "words", words: "~/s.txt" },
    { repo: "x/two", kind: "words", words: "~/b.txt", exclude: ["more/"] }] });
  const b = f("b.json", { version: 1, targets: [{ repo: "x/one", kind: "words", words: "~/b.txt" }, { repo: "x/two", kind: "words", words: "~/b.txt", exclude: ["gate/"] },
    { repo: "x/in", kind: "words", words: "$PUBCFG_IN" }] });
  const man = f("m.json", { version: 1, targets: [{ repo: "x/two", kind: "manifest", manifest: "m", public: "p", words: "~/b.txt" }] });
  const broken = f("c.json", "{");
  const w = (r: ReturnType<typeof targetOf>) => (r && typeof r === "object" ? `${r.words} ${r.exclude.join(",")}` : r);
  process.env.PUBCFG_IN = join(d, "words.txt");
  t.after(() => { delete process.env.PUBCFG_IN; });
  assert.deepEqual([w(targetOf("https://github.com/X/One.git", [a, b], [])), w(targetOf("x/two", [a, b], [])), w(targetOf("s/only", [a, b], [])),
    w(targetOf("x/two", [man, b], [])), w(targetOf("x/one", [b], [])), w(targetOf("f/loor", [a, b], ["f/loor"])), w(targetOf("f/loor", [f("fl.json", { version: 1, targets: [{ repo: "f/loor", kind: "words", words: "~/b.txt" }] }), b], ["f/loor"])),
    w(targetOf("x/in", [b], [])), w(targetOf("o/ther", [a, b], ["f/loor"])), w(targetOf("f/loor", [broken, a], ["f/loor"])), w(targetOf("x/one", [a, broken], [])), w(targetOf("o/ther", [broken], ["f/loor"]))],
  ["bad_config", "~/b.txt gate/,more/", "~/s.txt ", "bad_config", "~/b.txt ", "no_config", "no_config", "bad_config", null, "bad_config", "bad_config", null]);
});

test("loosenings: adding a words row without export or an exclude path tightens; removing, a kind changed either way, other paths, export changes, a new manifest row or row with export loosen (review 1b63ae07 F3) / 締める変更と緩める変更", () => {
  const row = (o: Record<string, unknown> = {}) => ({ repo: "o/p", kind: "manifest", manifest: "m.json", public: "p.json", words: "~/w.txt", exclude: ["a/"], ...o });
  const c = (...rows: unknown[]) => JSON.stringify({ version: 1, targets: rows });
  const v1 = c(row());
  const n = (after: string | null, before: string | null = v1) => loosenings(before, after).length;
  assert.deepEqual({
    same: n(v1), addEx: n(c(row({ exclude: ["a/", "b/"] }))), addRow: n(c(row(), { repo: "o/q", kind: "words", words: "~/x" })),
    toManifest: n(c(row()), c({ repo: "o/p", kind: "words", words: "~/w.txt", exclude: ["a/"] })), fromNone: n(v1, null), fromBroken: n(v1, "{"),
    dropEx: n(c(row({ exclude: [] }))), dropRow: n(c()), toWords: n(c({ repo: "o/p", kind: "words", words: "~/w.txt", exclude: ["a/"] })),
    words: n(c(row({ words: "~/v.txt" }))), man: n(c(row({ manifest: "n.json" }))), exp: n(c(row({ export: { command: ["x"], clone: "~/c", branch: "main" } }))),
    removed: n(null), broken: n("{"), noneRemoved: n(null, null),
    addManRow: n(c(row(), row({ repo: "o/q" }))), addExpRow: n(c(row(), { repo: "o/q", kind: "words", words: "~/x", export: { command: ["x"], clone: "~/c", branch: "main" } })),
    newWithExp: n(c({ repo: "o/q", kind: "words", words: "~/x", export: { command: ["x"], clone: "~/c", branch: "main" } }), null),
    newWords: n(c({ repo: "o/q", kind: "words", words: "~/x" }), null),
  }, { same: 0, addEx: 0, addRow: 0, toManifest: 1, fromNone: 1, fromBroken: 1,
    dropEx: 1, dropRow: 1, toWords: 1, words: 1, man: 1, exp: 1, removed: 1, broken: 1, noneRemoved: 0, addManRow: 1, addExpRow: 1, newWithExp: 1, newWords: 0 });
});
