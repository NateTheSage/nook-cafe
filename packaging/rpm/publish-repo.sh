#!/bin/sh
# Build Nook Café's DNF repository for one release, for the site. Only its
# index goes on the site: the packages themselves stay on the release page,
# and the index points there, so the site doesn't carry another 180 MB.
# People add it once, and `dnf upgrade` brings each new version. Needs
# createrepo_c, rpm and gpg with the signing key in its keyring.
#
#   packaging/rpm/publish-repo.sh <out> <site URL> <release download URL> <key fingerprint> <.rpm>...
#
# <release download URL> is where the release's files are, e.g.
# https://github.com/NateTheSage/nook-cafe/releases/download/v2.3.0/
# <out> gets, to be served at <site URL>/rpm:
#   repodata/repomd.xml and repomd.xml.asc (signed), and the files it lists
#   nook-cafe.repo   the file people put in /etc/yum.repos.d
#
# The index is signed (repo_gpgcheck), and so is each package, in the
# release (packaging/rpm/sign.sh): dnf checks both. Packages that aren't
# signed by the key are refused here. NOOK_RPM_PUBLIC_KEY names another
# public key to check them against (tests).
set -eu

out=$1
site=${2%/}
release=${3%/}/
key=$4
shift 4
[ $# -gt 0 ] || { echo "publish-repo: no .rpm files given" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$out"
out=$(cd "$out" && pwd)
case "$out" in
  "$(cd "$here/../.." && pwd)"*) echo "publish-repo: <out> must be outside the source tree" >&2; exit 1 ;;
esac
rm -rf "$out/repodata"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
rpm --dbpath "$work/rpmdb" --import "${NOOK_RPM_PUBLIC_KEY:-$here/../flatpak/nook-cafe.asc}"
for rpm in "$@"; do
  case $(rpm --dbpath "$work/rpmdb" --checksig "$rpm") in
    *": digests signatures OK") ;;
    *) echo "publish-repo: $rpm isn't signed by the key (packaging/rpm/sign.sh signs the release's)" >&2; exit 1 ;;
  esac
  name=$(rpm -qp --qf '%{NAME}' "$rpm" 2>/dev/null)
  arch=$(rpm -qp --qf '%{ARCH}' "$rpm" 2>/dev/null)
  [ "$name" = nook-cafe ] || { echo "publish-repo: $rpm is $name, not nook-cafe" >&2; exit 1; }
  case $arch in x86_64|aarch64) ;; *) echo "publish-repo: $rpm is for $arch" >&2; exit 1 ;; esac
  # Under the release's own file name, which is what the index points at.
  cp "$rpm" "$work/$(basename "$rpm")"
done

createrepo_c --baseurl "$release" --no-database --general-compress-type=gz "$work" >/dev/null
gpg --batch --yes --local-user "$key" --digest-algo SHA512 --armor --detach-sign -o "$work/repodata/repomd.xml.asc" "$work/repodata/repomd.xml"
mv "$work/repodata" "$out/repodata"

# Every package's location is on the release page.
if zcat "$out"/repodata/*-primary.xml.gz | grep -o '<location [^>]*>' | grep -v "xml:base=\"$release\"" | grep -q .; then
  echo "publish-repo: a package isn't pointed at $release" >&2
  exit 1
fi

# What people install it with. The key is the site's nook-cafe.asc, the
# same one as the other repositories.
cat > "$out/nook-cafe.repo" <<REPO
[nook-cafe]
name=Nook Café
baseurl=$site/rpm
enabled=1
repo_gpgcheck=1
gpgcheck=1
gpgkey=$site/nook-cafe.asc
REPO

find "$out" -type f | sort
echo "publish-repo: DNF repository in $out, with the packages at $release"
