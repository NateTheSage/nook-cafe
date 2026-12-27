#!/bin/sh
# Install Nook Café from the APT repository the way the download page says,
# in a fresh Debian or Ubuntu (a container, as root), and check what it
# installed. The repository is served at <served URL> for the check; the
# nook-cafe.sources file in it names <site URL>, which is swapped for it.
#
#   packaging/deb/check-repo.sh <served URL> <site URL>
#
# Set NOOK_DEB_NODEPS=1 where the distribution's own mirrors can't be
# reached: then only the repository's signature, index and package are
# checked, and the package is unpacked without its dependencies.
set -eu

served=${1%/}
site=${2%/}
export DEBIAN_FRONTEND=noninteractive
# apt's own downloader, so a bare container needs nothing else.
fetch () {
  /usr/lib/apt/apt-helper -qq download-file "$1" /tmp/fetched >/dev/null
  cat /tmp/fetched
  rm -f /tmp/fetched
}

if [ "${NOOK_DEB_NODEPS:-}" = 1 ]; then
  # Only this repository: the distribution's own lists are set aside.
  rm -f /etc/apt/sources.list /etc/apt/sources.list.d/*
fi

# As on the download page: the key, then the sources file.
install -d -m 0755 /etc/apt/keyrings
fetch "$served/nook-cafe.gpg" > /etc/apt/keyrings/nook-cafe.gpg
fetch "$served/apt/nook-cafe.sources" > /tmp/nook-cafe.sources
grep -qx "URIs: $site/apt" /tmp/nook-cafe.sources ||
  { echo "check-repo: nook-cafe.sources doesn't name $site/apt" >&2; cat /tmp/nook-cafe.sources >&2; exit 1; }
sed "s#^URIs: .*#URIs: $served/apt#" /tmp/nook-cafe.sources > /etc/apt/sources.list.d/nook-cafe.sources

# apt refuses an unsigned or wrongly signed repository, so this succeeding
# means the signature checked out.
apt-get update 2>&1 | tee /tmp/update.log
if grep -Eq '^(W|E):' /tmp/update.log; then
  echo "check-repo: apt warned or failed" >&2
  exit 1
fi
apt-cache policy nook-cafe
candidate=$(apt-cache policy nook-cafe | awk '/Candidate:/ { print $2 }')
[ -n "$candidate" ] && [ "$candidate" != "(none)" ] || { echo "check-repo: no nook-cafe to install" >&2; exit 1; }

if [ "${NOOK_DEB_NODEPS:-}" = 1 ]; then
  apt-get download nook-cafe
  dpkg --force-depends -i nook-cafe_*.deb >/dev/null
else
  apt-get install -y nook-cafe
fi
dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' nook-cafe
[ "$(dpkg-query -W -f '${Version}' nook-cafe)" = "$candidate" ] || { echo "check-repo: installed the wrong version" >&2; exit 1; }
for f in "/opt/Nook Café/nook-cafe" "/opt/Nook Café/resources/app.asar" /usr/share/applications/nook-cafe.desktop; do
  [ -e "$f" ] || { echo "check-repo: $f is missing" >&2; exit 1; }
done

# The other architecture is listed too.
other=arm64
[ "$(dpkg --print-architecture)" = arm64 ] && other=amd64
dpkg --add-architecture "$other"
# Only this repository's lists (the distribution's may not carry $other).
mkdir -p /tmp/only
cp /etc/apt/sources.list.d/nook-cafe.sources /tmp/only/
apt-get update -qq -o Dir::Etc::SourceList=/dev/null -o Dir::Etc::SourceParts=/tmp/only
apt-cache show "nook-cafe:$other" | grep -qx "Version: $candidate" ||
  { echo "check-repo: no nook-cafe $candidate for $other" >&2; exit 1; }

dpkg -r nook-cafe >/dev/null

# And signed by any other key, it's refused.
if [ -n "${NOOK_DEB_WRONG_KEY:-}" ]; then
  cp "$NOOK_DEB_WRONG_KEY" /etc/apt/keyrings/nook-cafe.gpg
  if apt-get update -o Dir::Etc::SourceList=/dev/null -o Dir::Etc::SourceParts=/tmp/only >/tmp/wrong.log 2>&1 && ! grep -q '^[WE]:' /tmp/wrong.log; then
    echo "check-repo: apt accepted the repository with the wrong key" >&2
    exit 1
  fi
  grep -E 'NO_PUBKEY|not signed|signature' /tmp/wrong.log | head -2
  echo "check-repo: the wrong key is refused"
fi
echo "check-repo: nook-cafe $candidate installs from the APT repository"
