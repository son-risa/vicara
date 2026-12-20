#!/bin/sh
# maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
# Install vicara's pre-push hook into a clone that sends to a public repo (2026-12-16).
# 公開の repo へ送る clone に、vicara の pre-push フックを入れる（2026-12-16）。
#
#   sh install-pre-push.sh <clone>
#
#   Writes <the clone's git common dir>/hooks/pre-push, which runs pre-push.mts next to this file with the node found now.
#   core.hooksPath is not used: if it is set, git would not run .git/hooks, so this stops. A pre-push hook that is not ours is never
#   overwritten. Running it again over our own hook rewrites it (the path or node may have moved).
#   <clone の git の共通 dir>/hooks/pre-push を書く。中身は、この file の隣の pre-push.mts を今見つかる node で走らせるだけ。
#   core.hooksPath は使わない: 設定が在ると git は .git/hooks を走らせないので、止める。自分のでない pre-push フックは上書きしない。
#   自分のフックの上にもう一度走らせると書き直す（道や node が動いたときのため）。
set -eu
top=${1:?"usage: sh install-pre-push.sh <clone>"}
here=$(cd "$(dirname "$0")" && pwd)
mark="vicara publish-guard pre-push"
common=$(git -C "$top" rev-parse --path-format=absolute --git-common-dir)
if [ -n "$(git -C "$top" config --get core.hooksPath || true)" ]; then
  echo "core.hooksPath is set for $top: git would not run .git/hooks/pre-push. Unset it first / core.hooksPath が設定されている。先に外す" >&2
  exit 1
fi
hook="$common/hooks/pre-push"
if [ -e "$hook" ] && ! grep -q "$mark" "$hook"; then
  echo "another pre-push hook is already there, not overwritten: $hook / 別の pre-push フックが在る。上書きしない" >&2
  exit 1
fi
node=$(command -v node)
# The word list the hook must read, fixed now (review 88e553fd L2: a send command could point VICARA_DENY_WORDS at another file).
# The hook stops when the environment it runs in names another list / フックが読むべき語の一覧を今決めて書く（査読 88e553fd L2: 送る命令で
# VICARA_DENY_WORDS を別の file に向けられた）。フックは、走る環境が別の一覧を名指していれば止める
list=${VICARA_DENY_WORDS:-$HOME/.config/vicara/deny-words.txt}
qlist=$(printf '%s' "$list" | sed 's/[\\"$`]/\\&/g')
# The publish settings file the hook reads in place of vicara's own, fixed now too (review of the combined branch R1: the hook read
# VICARA_PUBLISH_CONFIG from the send command's environment, so a command could swap the gate's rows). Empty: vicara's own
# .vicara/publish.json. The hook line always sets it, so the send command's environment cannot /
# フックが vicara の設定の代わりに読む設定の file も今決めて書く（まとめた枝の査読 R1: フックが送る命令の環境の VICARA_PUBLISH_CONFIG を読み、
# 命令が門の側の行を差し替えられた）。空なら vicara の .vicara/publish.json。フックの行がいつも置くので、送る命令の環境では変わらない
conf=${VICARA_PUBLISH_CONFIG:-}
qconf=$(printf '%s' "$conf" | sed 's/[\\"$`]/\\&/g')
# The manifest the hook reads for a manifest row, fixed now too (second review S2: the hook read VICARA_OSS_MANIFEST from the send's
# environment). Empty: the row's own manifest. The three values go to the hook as arguments, not as VICARA_ variables: the hook reads
# no VICARA_ variable at all / manifest の行でフックが読む名簿も今決めて書く（2 巡目の査読 S2: フックが送る環境の VICARA_OSS_MANIFEST を読んだ）。
# 空なら行の名簿。3 つの値は VICARA_ の変数でなく引数でフックへ渡す: フックは VICARA_ の変数を一切読まない
man=${VICARA_OSS_MANIFEST:-}
qman=$(printf '%s' "$man" | sed 's/[\\"$`]/\\&/g')
# The hook starts node with an emptied environment (third review T2: NODE_OPTIONS in the send's environment ran a file before the check,
# and a PATH could put a false git first). Only values fixed now go in: node and git by absolute path, HOME, a short PATH, LANG=C and the
# maynae list. GIT_DIR and GIT_WORK_TREE are the repo git is sending from, so they are passed on as absolute paths /
# フックは環境を空にしてから node を起こす（3 巡目の査読 T2: 送る環境の NODE_OPTIONS が判定の前に file を走らせ、PATH で偽の git を先に置けた）。
# 渡すのは今決めた値だけ: 絶対の道の node と git、HOME、短い PATH、LANG=C、maynae の一覧。GIT_DIR・GIT_WORK_TREE は git が送っている repo なので、
# 絶対の道にして渡す
q() { printf '%s' "$1" | sed 's/[\\"$`]/\\&/g'; }
gitbin=$(command -v git)
qnode=$(q "$node"); qgit=$(q "$gitbin"); qhere=$(q "$here")
qhome=$(q "${HOME:-}")
qpath=$(q "$(dirname "$node"):$(dirname "$gitbin"):/usr/bin:/bin")
qmlist=$(q "${MAYNAE_DENY_WORDS:-}")
mkdir -p "$common/hooks"
{
  echo '#!/bin/sh'
  echo "# $mark (installed by $here/install-pre-push.sh; do not edit / 手で直さない)"
  echo 'gd=LANG=C; if [ -n "${GIT_DIR:-}" ]; then gd="GIT_DIR=$(cd "$GIT_DIR" && pwd)"; fi'
  echo 'wt=LANG=C; if [ -n "${GIT_WORK_TREE:-}" ]; then wt="GIT_WORK_TREE=$(cd "$GIT_WORK_TREE" && pwd)"; fi'
  echo "exec /usr/bin/env -i HOME=\"$qhome\" PATH=\"$qpath\" LANG=C MAYNAE_DENY_WORDS=\"$qmlist\" \"\$gd\" \"\$wt\" \"$qnode\" \"$qhere/pre-push.mts\" \"--fixed-git=$qgit\" \"--fixed-list=$qlist\" \"--fixed-config=$qconf\" \"--fixed-manifest=$qman\" \"\$@\""
} > "$hook"
chmod +x "$hook"
echo "installed / 入れた: $hook"
