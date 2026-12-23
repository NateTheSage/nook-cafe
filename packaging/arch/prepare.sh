#!/bin/sh
# Fill in packaging/arch/PKGBUILD for one version, in a copy.
#
#   packaging/arch/prepare.sh <dir> <version> local <x64 tarball>
#     builds from a tarball this CI run made (copied into <dir>)
#   packaging/arch/prepare.sh <dir> <version> release <SHA256SUMS>
#     builds from the published release, with its checksums
#
# With --repo after those, the package is named nook-cafe, for Nook Café's
# own pacman repository, rather than nook-cafe-bin, the AUR's name for it.
set -eu

dir=$1
version=$2
mode=$3
file=$4
repo=${5:-}
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$dir"
cp "$here/PKGBUILD" "$dir/PKGBUILD"
cp "$here/../../LICENSE" "$dir/LICENSE"
license=$(sha256sum "$dir/LICENSE" | cut -d' ' -f1)
sed -i "s/^pkgver=.*/pkgver=$version/; s/^pkgrel=.*/pkgrel=1/; s/^sha256sums=.*/sha256sums=('$license')/" "$dir/PKGBUILD"
case "$repo" in
  '') ;;
  --repo)
    # It is nook-cafe itself, so it doesn't provide or conflict with it.
    sed -i "s/^pkgname=.*/pkgname=nook-cafe/; /^provides=/d; /^conflicts=/d" "$dir/PKGBUILD"
    ;;
  *)
    echo "prepare: the fifth argument can only be --repo" >&2
    exit 1
    ;;
esac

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
grep -E '^(pkgname|pkgver|pkgrel|source_x86_64|sha256sums)' "$dir/PKGBUILD"
