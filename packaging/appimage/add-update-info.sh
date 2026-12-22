#!/bin/sh
# Give each AppImage AppImage's own update information, so AppImage update
# tools (Gear Lever, AppImageLauncher, AppImageUpdate) can update it from
# GitHub releases, and make the .zsync file they download changes with.
#
#   packaging/appimage/add-update-info.sh <dir with the AppImages>
#
# The information goes in the runtime's .upd_info section, which
# electron-builder leaves empty. It names the latest release's .zsync file
# for the same architecture; zsyncmake writes that file beside the AppImage
# and the release job uploads both. Needs readelf (binutils) and zsyncmake
# (zsync). Run after the build and before checksums.
set -eu

dir=${1:?usage: add-update-info.sh <dir>}
repo='NateTheSage|nook-cafe'
found=0

for appimage in "$dir"/*.AppImage; do
  [ -e "$appimage" ] || continue
  found=1
  name=$(basename "$appimage")
  # nook-cafe-2.0.2-linux-x86_64.AppImage -> x86_64
  arch=$(echo "$name" | sed -n 's/^nook-cafe-.*-linux-\([a-z0-9_]*\)\.AppImage$/\1/p')
  [ -n "$arch" ] || { echo "add-update-info: unexpected name $name" >&2; exit 1; }
  info="gh-releases-zsync|$repo|latest|nook-cafe-*-linux-$arch.AppImage.zsync"

  # The section's offset and size in the file, from the runtime's headers.
  set -- $(readelf -S -W "$appimage" | awk '$2 == ".upd_info" { print $5, $6 }')
  [ $# -eq 2 ] || { echo "add-update-info: no .upd_info section in $name" >&2; exit 1; }
  offset=$(printf '%d' "0x$1")
  size=$(printf '%d' "0x$2")
  [ ${#info} -lt "$size" ] || { echo "add-update-info: information too long for $name" >&2; exit 1; }

  # Clear the section, then write the information (unterminated text is
  # fine: the rest of the section is zeros).
  dd if=/dev/zero of="$appimage" bs=1 seek="$offset" count="$size" conv=notrunc status=none
  printf '%s' "$info" | dd of="$appimage" bs=1 seek="$offset" conv=notrunc status=none

  written=$(dd if="$appimage" bs=1 skip="$offset" count="$size" status=none | tr -d '\000')
  [ "$written" = "$info" ] || { echo "add-update-info: $name reads back as '$written'" >&2; exit 1; }

  # The .zsync file names the AppImage relative to itself, so it works from
  # the release's download folder.
  rm -f "$appimage.zsync"
  (cd "$dir" && zsyncmake -u "$name" -o "$name.zsync" "$name" >/dev/null)
  echo "add-update-info: $name: $info"
done

[ "$found" = 1 ] || { echo "add-update-info: no AppImages in $dir" >&2; exit 1; }
