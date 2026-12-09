#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
  printf '%s\n' 'Usage: sh skirmish/macos/build-app.sh "/path/to/Last Causeway.app"' >&2
  exit 1
fi

dest=$1
if [ -e "$dest" ] || [ -L "$dest" ]; then
  printf 'Destination already exists: %s\n' "$dest" >&2
  exit 1
fi

source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
stage=$(mktemp -d "${TMPDIR:-/tmp}/last-causeway.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT HUP INT TERM
bundle="$stage/Last Causeway.app"
contents="$bundle/Contents"
iconset="$stage/LastCauseway.iconset"
mkdir -p "$contents/MacOS" "$contents/Resources" "$iconset"

node "$source_dir/../build.mjs" "$contents/Resources/Last-Causeway.html"
cp "$source_dir/Info.plist" "$contents/Info.plist"

target="$(uname -m)-apple-macos13.0"
swiftc -target "$target" -parse-as-library -O -module-cache-path "$stage/cache" \
  "$source_dir/LastCauseway.swift" -o "$contents/MacOS/LastCauseway"
swiftc -target "$target" -O -module-cache-path "$stage/cache" \
  "$source_dir/Icon.swift" -o "$stage/render-icon"
"$stage/render-icon" "$stage/master.png"

for side in 16 32 128 256 512; do
  double=$((side * 2))
  sips -z "$side" "$side" "$stage/master.png" \
    --out "$iconset/icon_${side}x${side}.png" >/dev/null
  sips -z "$double" "$double" "$stage/master.png" \
    --out "$iconset/icon_${side}x${side}@2x.png" >/dev/null
done
iconutil --convert icns --output "$contents/Resources/LastCauseway.icns" "$iconset"

codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
mv -n "$bundle" "$dest"
if [ -d "$bundle" ]; then
  printf 'Destination already exists: %s\n' "$dest" >&2
  exit 1
fi
