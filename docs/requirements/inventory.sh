#!/usr/bin/env bash
# The ways in to vicara, listed by command: the source of the rows in docs/requirements/data/rows.json. Run anywhere in the tree.
# vicara の入口を命令で並べる。docs/requirements/data/rows.json の行の元。ここに出た物は、行か outside の理由のどちらかに 1 回載る。
# Tools under tests/ only run the tests, and maynae's gates (vendor/) are in maynae's tables: neither is listed.
# tests/ の道具は試験を走らせるだけ、maynae の門（vendor/）は maynae の表に在るので、どちらも載せない。
#   docs/requirements/inventory.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
echo "# 目録"
echo "## 1. 入口: 命令（直に走らせる .ts・.mts・.mjs）"
git ls-files 'packages/core/bin/*.ts' 'plugins/vicara/scripts/*.mts' 'plugins/vicara/evals/*.mts' 'vicara/send/*.mts' 'vicara/oss/*.mts' '*.mjs' ':!:*/vendor/*' ':!:*/tests/*' ':!:*/test/*' | sort | sed 's/^/- /'
echo "## 1. 入口: 台本（sh）"
git ls-files '*.sh' '*.zsh' ':!:*/vendor/*' ':!:docs/requirements/*' ':!:*/tests/*' ':!:*/test/*' | sort | sed 's/^/- /'
echo "## 1. 入口: 内部のきっかけ（workflow の job と起こり方）"
for f in $(git ls-files '.github/workflows/*.yml'); do
  on=$(awk '/^on:/{on=1;next} on&&/^[a-z]/{on=0} on&&/^  [a-z_]+:/{gsub(/[ :]/,"",$1); printf "%s ", $1}' "$f")
  jobs=$(awk '/^jobs:/{on=1;next} on&&/^  [a-z0-9_-]+:$/{gsub(/[ :]/,"",$1); printf "%s ", $1}' "$f")
  echo "- $f 起こり: $on/ job: $jobs"
done
echo "## 1. 入口: 会話の行事（門）"
git ls-files 'plugins/vicara/hooks/*.mts' | sort | sed 's/^/- /'
echo "## 1. 入口: 作法と体"
git ls-files 'plugins/vicara/skills/*/SKILL.md' 'plugins/vicara/agents/*.md' | sort | sed 's/^/- /'
