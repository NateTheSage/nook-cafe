#!/bin/sh
# Build nook-cafe-<version>-unix-app.tar.gz: the platform-neutral app.asar plus a
# launcher, desktop entry and icon, laid out under a PREFIX-style tree
# (bin/, share/). Runs on any system that can run electron-builder; the result
# is used by the FreeBSD port and anyone running the app on their own Electron.
set -eu
cd "$(dirname "$0")/../.."

version=$(node -p "require('./package.json').version")
out=dist/unix
stage="$out/nook-cafe-$version"

# Any platform's unpacked build has the same app.asar (no native modules).
npx electron-builder --linux dir --x64 -c.directories.output="$out/build"
asar="$out/build/linux-unpacked/resources/app.asar"
if [ -e "$asar.unpacked" ]; then
	echo "app.asar.unpacked exists: native modules need per-platform builds" >&2
	exit 1
fi

rm -rf "$stage"
mkdir -p "$stage/bin" "$stage/share/nook-cafe" "$stage/share/applications" \
	"$stage/share/icons/hicolor/512x512/apps"
cp "$asar" "$stage/share/nook-cafe/app.asar"
cp packaging/unix/nook-cafe "$stage/bin/nook-cafe"
chmod 755 "$stage/bin/nook-cafe"
cp packaging/unix/nook-cafe.desktop "$stage/share/applications/"
cp icons/nook.png "$stage/share/icons/hicolor/512x512/apps/nook-cafe.png"
cp packaging/unix/README.md "$stage/README.md"
cp LICENSE "$stage/LICENSE"

tar -C "$out" -czf "dist/nook-cafe-$version-unix-app.tar.gz" "nook-cafe-$version"
rm -rf "$out"
echo "dist/nook-cafe-$version-unix-app.tar.gz"
