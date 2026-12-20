# 確かめ方 —— **生成物。手で書かない**

正本は `plugins/vicara/data/checks.json`。
直すときは JSON を直し、`node plugins/vicara/scripts/topology_data.mts` を走らせる。
**桁も並びも、器がそろえる。**

**未決の確かめ方の登録簿。** 契約試験が走らせるのは、ここに在るものだけ

**未決の「確かめ方」の登録簿。**（2026-09-01。独立レビュー【重-3】）

もとは契約試験が `os.walk` でリポジトリ全体を歩き、**任意の `.md`** から
``確認: `…` → `…` `` を拾って、中身を**そのまま `bash -c` に渡していた**
（除外は `/.git` と `node_modules` のみ）。つまり木に落ちた markdown は、
`test_contract.py` を走らせた瞬間に**開発者の権限で実行される**。
体が書いた報告書でも、`collection/` に取り込んだ README でも同じである。

→ **実行してよいコマンドを、ここに登録する。**文書側は書式を保つが、
  **実行されるのは登録簿に在るものだけ**になる。
  文書に期待値を書かせる狙い（`docs/00`「未決には確かめ方を書く」）は保つ。

`doc` はその主張が載る文書。`cmd` は走らせる命令。`expect` は期待する出力。
**登録簿に無い `確認:` は、契約試験が「未登録」として出す**（黙って飛ばさない）。

**`corpus` —— この条が、外の資料を測っているという印。**（2026-09-21、R1-4）
  値は `ratchet.json` の `corpus` の鍵。**宣言が無い木では走らせない。**
  **`doc` の置き場で分かるものは、欄を足さない**（18 件が同じ置き場を指す。族 `I-42`）。
  **欄が要るのは『doc は木の中だが、命令が読む対象が外』の場合だけ**（いま `V23` の 1 件）。

### V1 — 

- **doc** … plugins/vicara/tests/results.md
- **cmd** … python3 -c "import json,io;print(len(json.load(io.open('plugins/vicara/hooks/registry.json'))['SubagentStop']))"
- **expect** … 3

### V2 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/10_families_across_domains.md
- **cmd** … grep -l 'sys.excepthook' plugins/vicara/hooks/*.py | grep -v _base | wc -l | tr -d ' '
- **expect** … 0

### V3 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/patterns.json')) if not k.startswith('_')]))"
- **expect** … 36

### V4 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … grep -l 'sys.excepthook' plugins/vicara/hooks/*.py | grep -v _base | wc -l | tr -d ' '
- **expect** … 0

### V5 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/families.json')) if not k.startswith('_')]))"
- **expect** … 31

### V6 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;print(len(json.load(io.open('plugins/vicara/hooks/registry.json'))))"
- **expect** … 9

### V7 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/25_summary.md
- **cmd** … ls plugins/vicara/evals/arms/handoff.py
- **expect** … plugins/vicara/evals/arms/handoff.py

### V8 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/26_prereg_handoff_decay.md
- **cmd** … python3 plugins/vicara/scripts/check_prereg_conformance.py | grep -c '残件 0件'
- **expect** … 13

### V9 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/27_prereg_demand_met.md
- **cmd** … python3 plugins/vicara/scripts/check_prereg_conformance.py | grep -c '残件 0件'
- **expect** … 13

### V10 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/claims.json'));print(len([k for k,v in d.items() if not k.startswith('_') and 'counts' in v]))"
- **expect** … 0

### V11 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/10_families_across_domains.md
- **cmd** … python3 -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/patterns.json')) if not k.startswith('_')]))"
- **expect** … 36

### V12 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/patterns.json'));import collections;print(sorted(collections.Counter(str(v.get('verified','')).strip() for k,v in d.items() if not k.startswith('_')).items()))"
- **expect** … [('−', 1), ('実', 3), ('未', 1), ('測', 31)]

### V13 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/patterns.json'));import collections;print(sorted(collections.Counter(str(v.get('evidence','')).strip() for k,v in d.items() if not k.startswith('_')).items()))"
- **expect** … [('**×**', 1), ('△', 3), ('○', 32)]

### V14 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/families.json'));E=('','−','-','—');print(len([k for k,v in d.items() if not k.startswith('_') and all(str(v.get(c,'')).strip() not in E for c in ('fix','bind','show'))]))"
- **expect** … 30

### V15 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/12_ratchet_elements.md
- **cmd** … find plugins/vicara/hooks -maxdepth 1 -name '*.py' | wc -l | tr -d ' '
- **expect** … 0

### V16 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/12_ratchet_elements.md
- **cmd** … grep -l '^import _base' plugins/vicara/hooks/*.py | wc -l | tr -d ' '
- **expect** … 0

### V17 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … python3 -c "import json,io;d=json.load(io.open('plugins/vicara/data/candidates.json'));print(len([k for k in d if not k.startswith('_')]))"
- **expect** … 93

### V18 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … printf '族「まだ台帳にも候補にも無い架空の名前」\n' | node plugins/vicara/scripts/check_consolidation.mts --scan
- **expect** … 1

### V19 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … printf '族 I-13 の隣に在る。\n' | node plugins/vicara/scripts/check_consolidation.mts --scan
- **expect** … 0

### V20 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');console.log(Object.entries(T.kinds()).map(([k,s])=>s.label+Object.keys(T.load(k)).length).join('/'))"
- **expect** … 族31/強制点7/機構7/手筋36/構成7/候補93/文書7/確かめ方34

### V21 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … printf '族「検査が何も主」\n' | node plugins/vicara/scripts/check_consolidation.mts --scan
- **expect** … 1

### V22 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');const P=T.load('pattern');const f=(v)=>typeof v.point==='string'?[v.point]:v.point;console.log(T.ids('point').map((e)=>e+':'+Object.values(P).filter((v)=>f(v).includes(e)).length).join(' '))"
- **expect** … E1:7 E2:4 E3:8 E4:3 E5:7 E6:6 E7:1

### V23 — 

- **doc** … plugins/vicara/README_ja.md
- **cmd** … node plugins/vicara/scripts/fix_anchors.mts --check
- **expect** … 動いている参照: **0件** / 見た 6件

### V24 — 

- **doc** … plugins/vicara/docs/00_authoring.md
- **cmd** … node plugins/vicara/scripts/check_wiring.mts | grep -c '^配線が外れた器: 0本\|^配線が外れた器: 測れない'
- **expect** … 1

### V25 — 

- **doc** … plugins/vicara/data/candidates.json
- **cmd** … node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');let t=0;for(const [k,s] of Object.entries(T.kinds())){if((s.columns||[]).includes('name'))for(const i of T.ids(k)){const r=T.load(k)[i];t+=[...('name' in r?T.pyStr(r.name):'')].length}}console.log(t<=4000?'OK':'OVER '+t)"
- **expect** … OK

### V26 — 

- **doc** … TODO.md
- **cmd** … python3 -B -c "import io,re;s=io.open('TODO.md',encoding='utf-8').read();m=re.search(r'^本線 .*?(?=^いまの枝)', s, re.M|re.S);n=len(set(re.findall(r'#(\\d+)', m.group(0))));print('OK' if n<=8 else 'OVER %d'%n)"
- **expect** … OK

### V27 — 

- **doc** … TODO.md
- **cmd** … python3 -B -c "import os,shutil,subprocess;P=['~/.claude/projects','~/archive/claude-logs/20260821','~/handoff/session-backup-20260903'];here=[x for x in P if os.path.isdir(os.path.expanduser(x))];gone=[x for x in P if x not in here];print('OK') if not here else (print('MOVED '+','.join(gone)) if len(here)<len(P) else None) or (None if not here or len(here)<len(P) else (lambda bad: print('OK' if not bad else 'CHANGED '+','.join(bad)))((['TimeMachine'] if (shutil.which('tmutil') and 'No destinations' not in (lambda r:(r.stdout+r.stderr))(subprocess.run([shutil.which('tmutil'),'destinationinfo'],capture_output=True,text=True))) else [])+[x for x in here if os.path.realpath(os.path.expanduser(x)).startswith(os.path.realpath(os.path.expanduser('~/Library/Mobile Documents'))+os.sep)]))"
- **expect** … OK

### V28 — 

- **doc** … plugins/vicara/scripts/handoff_loader.mts
- **cmd** … node -e "const fs=require('fs'),os=require('os'),path=require('path'),cr=require('crypto');const o='plugins/vicara/scripts/handoff_loader.mts';const d=path.join(os.homedir(),'handoff','handoff.mts');const g=p=>{const t=fs.readFileSync(p,'utf8');const m=/^(?:export )?const LOADER_VERSION = (\d+)/m.exec(t);return [m?Number(m[1]):null,cr.createHash('sha256').update(t).digest('hex')]};let s;if(!fs.existsSync(o))s='NO-ORIG 原本が無い。この木は印より前';else if(!fs.existsSync(d))s='SKIP 配布先が無い';else{const a=g(o),b=g(d);s=a[1]===b[1]?'OK 一致':(a[0]===null||(b[0]!==null&&b[0]>a[0]))?'AHEAD 配布先が新しい。この木が遅れている。cp しない。着地待ち':(b[0]===null||a[0]>b[0])?'STALE 配布先が古い。cp で直す':'BUMP 印が同じで中身が違う。LOADER_VERSION を +1 して配り直す'}process.stderr.write(s+'\n');console.log(['STALE','BUMP'].includes(s.split(' ')[0])?s:'OK')"
- **expect** … OK

### V29 — 

- **doc** … plugins/vicara/scripts/ci_local.mts
- **cmd** … node plugins/vicara/scripts/ci_local.mts --key < /dev/null | grep -cE "^[0-9a-f]{64}$"
- **expect** … 1

### V30 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/41_hook_coverage.md
- **cmd** … node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');const P=T.load('pattern');const f=(v)=>typeof v.point==='string'?[v.point]:v.point;console.log(T.ids('point').map((e)=>e+':'+Object.values(P).filter((v)=>f(v).includes(e)).length).join(' '))"
- **expect** … E1:7 E2:4 E3:8 E4:3 E5:7 E6:6 E7:1

### V31 — 

- **doc** … plugins/vicara/evals/unread_fields.py
- **cmd** … python3 -B -c "import sys;sys.path.insert(0,'plugins/vicara/evals');import unread_fields as U;print('%d/%d' % (len(U.material_rows()), sum(len(m['readers']) for m in U.MATERIALS.values())))"
- **expect** … 3/3

### V32 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -B -c "import json,io;print(len([k for k in json.load(io.open('plugins/vicara/data/families.json')) if not k.startswith('_')]))"
- **expect** … 31

### V33 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -B -c "import json,io,re,collections;d=json.load(io.open('plugins/vicara/data/families.json'));c=collections.Counter(re.sub(r'^\**','',str(v.get('bind','')))[:1] for k,v in d.items() if not k.startswith('_'));print(' '.join(f'{k}{c[k]}' for k in sorted(c)))"
- **expect** … △8 ○23

### V34 — 

- **doc** … plugins/vicara/skills/skill-ops/docs/11_topology.md
- **cmd** … python3 -c "import json,io;print(sum(1 for v in json.load(io.open('plugins/vicara/hooks/registry.json')).values() if v))"
- **expect** … 7
