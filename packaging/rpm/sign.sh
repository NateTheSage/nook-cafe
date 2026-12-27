#!/bin/sh
# Sign the release's .rpm files with Nook Café's key (the one the site's
# repositories use), so dnf checks each package's own signature as well as
# the repository's (gpgcheck=1). Then check every signature against the
# public key in packaging/flatpak/nook-cafe.asc. Needs rpmsign and gpg with
# the signing key in its keyring.
#
#   packaging/rpm/sign.sh <key fingerprint> <.rpm>...
#
# The Build's release job runs it, before the checksums and attestation.
# NOOK_RPM_PUBLIC_KEY names another public key to check against (tests).
set -eu

key=$1
shift
[ $# -gt 0 ] || { echo "sign: no .rpm files given" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)

for rpm in "$@"; do
  rpmsign --addsign --define "_gpg_name $key" --define '_gpg_digest_algo sha512' \
    --define "__gpg $(command -v gpg)" "$rpm" >/dev/null 2>&1 ||
    { echo "sign: rpmsign failed for $rpm" >&2; exit 1; }
done

# Check with nothing but the public key trusted.
db=$(mktemp -d)
trap 'rm -rf "$db"' EXIT
rpm --dbpath "$db" --import "${NOOK_RPM_PUBLIC_KEY:-$here/../flatpak/nook-cafe.asc}"
for rpm in "$@"; do
  result=$(rpm --dbpath "$db" --checksig "$rpm")
  echo "$result"
  case $result in
    *": digests signatures OK") ;;
    *) echo "sign: $rpm isn't signed by the key" >&2; exit 1 ;;
  esac
done
