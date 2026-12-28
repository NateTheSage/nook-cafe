#!/bin/sh
# Build Nook Café's APT repository for one release, for the site: the
# release's .deb files (amd64 and arm64) and their index, signed. People
# add it once, and `apt upgrade` brings each new version. Needs
# apt-ftparchive (apt-utils), dpkg-deb and gpg with the signing key in its
# keyring.
#
#   packaging/deb/publish-repo.sh <out> <site URL> <key fingerprint> <.deb>...
#
# <out> gets the repository, to be served at <site URL>/apt:
#   dists/stable/{InRelease,Release,Release.gpg}
#   dists/stable/main/binary-{amd64,arm64}/Packages{,.gz}
#   pool/main/nook-cafe_<version>_<arch>.deb
#   nook-cafe.sources   the file people put in /etc/apt/sources.list.d
# Only the .debs given are in it: the site keeps the latest release alone.
set -eu

out=$1
site=${2%/}
key=$3
shift 3
[ $# -gt 0 ] || { echo "publish-repo: no .deb files given" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$out"
out=$(cd "$out" && pwd)
case "$out" in
  "$(cd "$here/../.." && pwd)"*) echo "publish-repo: <out> must be outside the source tree" >&2; exit 1 ;;
esac
rm -rf "$out/dists" "$out/pool"
mkdir -p "$out/pool/main"

# Debian's own names, from what each package says it is.
for deb in "$@"; do
  name=$(dpkg-deb -f "$deb" Package)
  version=$(dpkg-deb -f "$deb" Version)
  arch=$(dpkg-deb -f "$deb" Architecture)
  [ "$name" = nook-cafe ] || { echo "publish-repo: $deb is $name, not nook-cafe" >&2; exit 1; }
  case $arch in amd64|arm64) ;; *) echo "publish-repo: $deb is for $arch" >&2; exit 1 ;; esac
  cp "$deb" "$out/pool/main/${name}_${version}_${arch}.deb"
done

cd "$out"
for arch in amd64 arm64; do
  dir=dists/stable/main/binary-$arch
  mkdir -p "$dir"
  apt-ftparchive --arch "$arch" packages pool > "$dir/Packages"
  [ -s "$dir/Packages" ] || { echo "publish-repo: no package for $arch" >&2; exit 1; }
  gzip -9n < "$dir/Packages" > "$dir/Packages.gz"
done
apt-ftparchive \
  -o APT::FTPArchive::Release::Origin="Nook Café" \
  -o APT::FTPArchive::Release::Label="Nook Café" \
  -o APT::FTPArchive::Release::Suite=stable \
  -o APT::FTPArchive::Release::Codename=stable \
  -o APT::FTPArchive::Release::Architectures="amd64 arm64" \
  -o APT::FTPArchive::Release::Components=main \
  -o APT::FTPArchive::Release::Description="Nook Café's own packages" \
  release dists/stable > "$out/Release.tmp"
mv "$out/Release.tmp" dists/stable/Release
gpg --batch --yes --local-user "$key" --digest-algo SHA512 --clearsign -o dists/stable/InRelease dists/stable/Release
gpg --batch --yes --local-user "$key" --digest-algo SHA512 -abs -o dists/stable/Release.gpg dists/stable/Release

# What people install it with (deb822, which apt reads since 1.1). The key
# is the site's nook-cafe.gpg, the same one as the Flatpak and pacman
# repositories, kept where only this repository trusts it.
cat > nook-cafe.sources <<SOURCES
Types: deb
URIs: $site/apt
Suites: stable
Components: main
Architectures: amd64 arm64
Signed-By: /etc/apt/keyrings/nook-cafe.gpg
SOURCES

find "$out" -type f | sort
echo "publish-repo: APT repository in $out"
