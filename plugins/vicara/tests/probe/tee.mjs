// **台帳への追記を、書き手つきで 1 つの器に写す（node の子過程の分）。**（2026-10-26、TS の門の移し替え）
//
// `NODE_OPTIONS=--import=<この file>` で、契約試験が生む node の子過程すべてが取り込む（もとは Python の子過程向けの sitecustomize.py と
// 2 本だった。門に .py が無くなり、P4 段3-6（2026-11-13）で Python の側を消した）。
// `RULE_TEE` が立っているときだけ働く。**立っていなければ、何もしない。** 実装（hooks/）は触らない（測るために実装を変えない）。
// **書き手を必ず添える**（族 N-104）: 台帳には、試験が record() を直に呼んで書いた行が混ざる。書き手を分けないと、通っていない枝が「通った」に数えられる。
// 書き手（argv0）は node が起こした file の名前（`plain-note.mts` など）。
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";

const tee = process.env.RULE_TEE;
if (tee) {
  const orig = fs.appendFileSync;
  fs.appendFileSync = function (file, data, ...rest) {
    try {
      if (typeof file === "string" && file.endsWith(".jsonl") && file !== tee) {
        const who = process.argv[1] ? basename(process.argv[1]) : "?";
        for (const line of String(data).split("\n")) {
          if (line.trim()) orig(tee, JSON.stringify({ argv0: who, pid: process.pid, sink: file, line }) + "\n");
        }
      }
    } catch { /* 写せなくても本体は止めない */ }
    return orig.call(this, file, data, ...rest);
  };
  //   `import { appendFileSync } from "node:fs"` の名前にも届かせる
  syncBuiltinESMExports();
}
