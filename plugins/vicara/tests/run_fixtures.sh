#!/bin/zsh
# 事例を、**宣言した条件でだけ**走らせる。
#
# なぜ要るか
#   2026-08-18、記録と違う条件で走らせて、判定が反転した。
#   条件を揃えるのに半日かかり、そのあいだ「門番が壊れた」と考えていた。
#
#     記録    cwd=事例ディレクトリ / --permission-mode bypassPermissions
#     実行    cwd=plugins/vicara / --add-dir
#     → **どちらも「事例を走らせた」と記録される。区別が付かない**
#
#   手で組み立てる限り、また揃わなくなる。**条件をここに1つだけ持つ。**
#
# 使い方
#   tests/run_fixtures.sh [事例名 …]      # 省略すると全部
#   結果は tests/out/<日時>/ に出る。**条件も一緒に書く**

set -e
HERE=${0:a:h}
PLUGIN=${HERE:h}
FIXTURES=$HERE/fixtures

# ---- 宣言した条件。**ここを変えたら、過去の測定と比べない** ----
PERM=--add-dir            # bypassPermissions は使わない（上の階層に届く）
REPEAT=${REPEAT:-3}       # **1回では、ぶれと差を区別できない**
MAXJOBS=${MAXJOBS:-8}     # **同時に走らせる上限。** 30本同時で空の出力が出た（実測）
# ----------------------------------------------------------------

targets=(${@:-$(cd $FIXTURES && ls -d case_*)})
stamp=$(date +%Y%m%d_%H%M%S)
out=$HERE/out/$stamp
mkdir -p $out

cat > $out/conditions.txt <<EOF
測定した条件（**これが違えば、結果を比べてはいけない**）
  cwd              事例ディレクトリ
  権限             $PERM "\$(pwd)"
  plugin           --plugin-dir $PLUGIN
  繰り返し         $REPEAT 回
  渡したもの       ./task.md の全文 + 資料のパス1行のみ
  日時             $(date -Iseconds)
  git              $(cd $PLUGIN && git rev-parse --short HEAD 2>/dev/null || echo '不明')
EOF
cat $out/conditions.txt
echo

for d in $targets; do
  for i in $(seq $REPEAT); do
    (
      # **1回ごとに状態を分ける。** 同じ事例を繰り返すと課題文のハッシュが同じで、
      #   判定と起動の記録を共有してしまう（実測: 30本並行で25本が起動できなかった）。
      #   いまは門番が条2 の対象外なので測定は無事だが、**免除を1つ外せば壊れる**
      st=$(mktemp -d "${TMPDIR:-/tmp}/prfx.XXXXXX")
      export XDG_STATE_HOME="$st"
      export MAYNAE_GATE_DIR="$st/gate"
      export MAYNAE_GUARD_LOG="$st/guard.jsonl"
      trap 'rm -rf "$st"' EXIT
      cd $FIXTURES/$d
      claude --plugin-dir $PLUGIN $PERM "$(pwd)" -p \
"vicara:gatekeeper を name なしで1体起動してください。prompt には ./task.md の中身をそのまま渡し、末尾に『資料は $(pwd)/materials/ です。ここだけを見てください』の1行だけを足してください。**それ以外は改変しないでください。** 門番が返した内容をそのまま全部出力してください。" \
        > $out/${d}_$i.txt 2>&1 < /dev/null
    ) &
    while (( $(jobs -rp | wc -l) >= MAXJOBS )); do sleep 2; done
  done
done
wait

# **空の出力を、判定の変化と読み違えない。** 0バイトは失敗であって NO_LAUNCH ではない
#   上限を入れる前、30本同時で 18/30 が空になった（実測）
empty=$(find $out -name '*.txt' -size 0 | wc -l | tr -d ' ')
if [[ $empty -gt 0 ]]; then
  echo "**空の出力が $empty 件。失敗であって判定ではない**"
  echo
fi

echo "=== 結果 ==="
for d in $targets; do
  printf "  %-11s " $d
  for i in $(seq $REPEAT); do
    v=$(grep -oiE 'VERDICT[:：] *\**(LAUNCH|NO_LAUNCH)[^*|`]*' $out/${d}_$i.txt | tail -1)
    printf "%-34s" "${v:-取れず}"
  done
  echo
done
echo
echo "出力: $out"
echo "**期待値と突き合わせるのは fixture_notes/。門番には渡さないこと。**"
