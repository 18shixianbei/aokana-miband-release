#!/bin/sh
# 苍之彼方的四重奏 手环移植 构建脚本（单包全量版）
# 用法：sh build.sh           开发包
#       sh build.sh release   发布包（需 sign/ 证书）
set -e
cd "$(dirname "$0")"
SRC="$PWD"
WORK=/root/vela-build/aokana-single
mkdir -p "$WORK"
rm -rf "$WORK/src" "$WORK/dist" "$WORK/build" "$WORK/sign" "$WORK/package.json"
cp -a build/src build/package.json "$WORK"/
[ -d sign ] && cp -a sign "$WORK"/
cd "$WORK"
if [ "$1" = "release" ]; then
  shift
  aiot release "$@"
else
  aiot build "$@"
fi
mkdir -p "$SRC/dist"
cp -f "$WORK"/dist/*.rpk "$SRC/dist/" 2>/dev/null || true
printf '\n产物:\n'
ls -lh "$SRC"/dist/*.rpk 2>/dev/null || echo "（无 rpk）"
