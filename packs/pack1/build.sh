#!/bin/sh
set -e
cd "$(dirname "$0")"
SRC="$PWD"
WORK=/root/vela-build/aokana-pack1
mkdir -p "$WORK"
rm -rf "$WORK/src" "$WORK/dist" "$WORK/build" "$WORK/sign" "$WORK/package.json"
cp -a "$SRC/src" "$SRC/package.json" "$WORK"/
[ -d "$SRC/sign" ] && cp -a "$SRC/sign" "$WORK"/
cd "$WORK"
if [ "$1" = "release" ]; then
  shift
  aiot release "$@"
else
  aiot build "$@"
fi
mkdir -p "$SRC/dist"
cp -a "$WORK"/dist/*.rpk "$SRC/dist/" 2>/dev/null || true
ls -lh "$SRC"/dist/*.rpk
