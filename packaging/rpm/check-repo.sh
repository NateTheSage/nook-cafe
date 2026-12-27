#!/bin/sh
# Install Nook Café from the DNF repository the way the download page says,
# in a fresh Fedora (a container, as root), and check what it installed.
# The index is served at <served URL> for the check (nook-cafe.repo names
# <site URL>, which is swapped for it); the packages come from the release
# page, as they do for everyone.
#
#   packaging/rpm/check-repo.sh <served URL> <site URL>
#
# Set NOOK_RPM_NODEPS=1 where Fedora's own mirrors can't be reached: then
# only this repository is used, and the package is installed without its
# dependencies.
set -eu

served=${1%/}
site=${2%/}

curl -fsSL "$served/rpm/nook-cafe.repo" -o /tmp/nook-cafe.repo
grep -qx "baseurl=$site/rpm" /tmp/nook-cafe.repo && grep -qx "gpgkey=$site/nook-cafe.asc" /tmp/nook-cafe.repo ||
  { echo "check-repo: nook-cafe.repo doesn't name $site" >&2; cat /tmp/nook-cafe.repo >&2; exit 1; }
grep -qx 'repo_gpgcheck=1' /tmp/nook-cafe.repo && grep -qx 'gpgcheck=1' /tmp/nook-cafe.repo ||
  { echo "check-repo: the index or the packages aren't checked" >&2; exit 1; }
sed -e "s#^baseurl=.*#baseurl=$served/rpm#" -e "s#^gpgkey=.*#gpgkey=$served/nook-cafe.asc#" /tmp/nook-cafe.repo > /etc/yum.repos.d/nook-cafe.repo

only=
[ "${NOOK_RPM_NODEPS:-}" = 1 ] && only="--repo=nook-cafe"
# -y also accepts the key, as people do when dnf asks.
# shellcheck disable=SC2086
dnf -y $only makecache
# shellcheck disable=SC2086
version=$(dnf -q $only repoquery --qf '%{version}\n' nook-cafe | sort -V | tail -1)
[ -n "$version" ] || { echo "check-repo: no nook-cafe to install" >&2; exit 1; }
if [ "${NOOK_RPM_NODEPS:-}" = 1 ]; then
  dnf -y --repo=nook-cafe download --arch="$(uname -m)" --destdir /tmp/pkg nook-cafe
  # Without dnf install, rpm needs the key itself (dnf install imports it).
  rpm --import "$served/nook-cafe.asc"
  rpm --checksig /tmp/pkg/nook-cafe-*.rpm | grep -q ': digests signatures OK$' ||
    { echo "check-repo: the package isn't signed by the key" >&2; exit 1; }
  rpm -i --nodeps /tmp/pkg/nook-cafe-*.rpm
else
  dnf -y install nook-cafe
fi
rpm -q nook-cafe
# rpm 6 (Fedora 43) puts the signature on the next line.
rpm -qi nook-cafe | grep -A1 '^Signature' | tee /tmp/signature
grep -q 'Key ID' /tmp/signature ||
  { echo "check-repo: the installed package isn't signed" >&2; exit 1; }
[ "$(rpm -q --qf '%{VERSION}' nook-cafe)" = "$version" ] || { echo "check-repo: installed the wrong version" >&2; exit 1; }
for f in "/opt/Nook Café/nook-cafe" "/opt/Nook Café/resources/app.asar" /usr/share/applications/nook-cafe.desktop; do
  [ -e "$f" ] || { echo "check-repo: $f is missing" >&2; exit 1; }
done

# The other architecture is listed too.
other=aarch64
[ "$(uname -m)" = aarch64 ] && other=x86_64
dnf -q --repo=nook-cafe --forcearch="$other" repoquery --qf '%{version} %{arch}\n' nook-cafe | grep -qx "$version $other" ||
  { echo "check-repo: no nook-cafe $version for $other" >&2; exit 1; }

rpm -e nook-cafe

# A changed index is refused, even with the right key trusted: a copy with
# one line added, served from a folder.
mkdir -p /tmp/tampered/repodata
curl -fsSL "$served/rpm/repodata/repomd.xml" -o /tmp/tampered/repodata/repomd.xml
curl -fsSL "$served/rpm/repodata/repomd.xml.asc" -o /tmp/tampered/repodata/repomd.xml.asc
for href in $(grep -o 'href="repodata/[^"]*"' /tmp/tampered/repodata/repomd.xml | sed 's/^href="//; s/"$//'); do
  curl -fsSL "$served/rpm/$href" -o "/tmp/tampered/$href"
done
sed -i 's#</repomd>#<!-- changed --></repomd>#' /tmp/tampered/repodata/repomd.xml
sed -i "s#^baseurl=.*#baseurl=file:///tmp/tampered#" /etc/yum.repos.d/nook-cafe.repo
dnf clean all >/dev/null
# Fedora skips a repository it can't trust rather than failing every dnf
# command, so what matters is that nothing from it can be installed.
dnf -y --repo=nook-cafe makecache >/tmp/tampered.log 2>&1 || true
grep -q 'signature verification error' /tmp/tampered.log ||
  { echo "check-repo: dnf didn't report the bad signature" >&2; cat /tmp/tampered.log >&2; exit 1; }
if dnf -q --repo=nook-cafe repoquery nook-cafe 2>/dev/null | grep -q nook-cafe; then
  echo "check-repo: dnf offered nook-cafe from a changed index" >&2
  exit 1
fi
echo "check-repo: a changed index is refused"
echo "check-repo: nook-cafe $version installs from the DNF repository"
