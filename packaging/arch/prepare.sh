#!/bin/sh
# Fill in packaging/arch/PKGBUILD for one version, in a copy.
#
#   packaging/arch/prepare.sh <dir> <version> local <x64 tarball>
#     builds from a tarball this CI run made (copied into <dir>)
#   packaging/arch/prepare.sh <dir> <version> release <SHA256SUMS>
#     builds from the published release, with its checksums
set -eu

dir=$1
version=$2
mode=$3
file=$4
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$dir"
cp "$here/PKGBUILD" "$dir/PKGBUILD"
sed -i "s/^pkgver=.*/pkgver=$version/; s/^pkgrel=.*/pkgrel=1/" "$dir/PKGBUILD"

sum_of() { grep " $1\$" "$file" | cut -d' ' -f1; }
case "$mode" in
  local)
    name=nook-cafe-$version-linux-x64.tar.gz
    cp "$file" "$dir/$name"
    sum=$(sha256sum "$dir/$name" | cut -d' ' -f1)
    sed -i "s#^source_x86_64=.*#source_x86_64=(\"$name\")#; s/^sha256sums_x86_64=.*/sha256sums_x86_64=('$sum')/" "$dir/PKGBUILD"
    ;;
  release)
    x64=$(sum_of "nook-cafe-$version-linux-x64.tar.gz")
    arm64=$(sum_of "nook-cafe-$version-linux-arm64.tar.gz")
    [ -n "$x64" ] && [ -n "$arm64" ] || { echo "prepare: no tarball checksums in $file" >&2; exit 1; }
    sed -i "s/^sha256sums_x86_64=.*/sha256sums_x86_64=('$x64')/; s/^sha256sums_aarch64=.*/sha256sums_aarch64=('$arm64')/" "$dir/PKGBUILD"
    ;;
  *)
    echo "prepare: mode must be local or release" >&2
    exit 1
    ;;
esac
grep -E '^(pkgver|pkgrel|source_x86_64|sha256sums_)' "$dir/PKGBUILD"
