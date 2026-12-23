#!/bin/sh
# Build Nook Café's own pacman repository for one release: the nook-cafe
# package for x86_64 and aarch64, each signed, with a signed database.
# Then install it from the finished repository the way people do, with
# signatures required, and check what it installed. Runs as root in an
# Arch Linux container (CI), with the signing key in gpg's keyring.
#
#   packaging/arch/publish-repo.sh <out> <version> <SHA256SUMS> <key fingerprint>
#
# <out> gets x86_64/ and aarch64/, each with nook-cafe.db, nook-cafe.files,
# the package and their .sig files. Set NOOK_ARCH_NODEPS=1 to skip the
# package's dependencies in the install check (for a container without
# Arch's mirrors).
set -eu

out=$1
version=$2
sums=$3
key=$4
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$out"
out=$(cd "$out" && pwd)
case "$out" in
  "$(cd "$here/../.." && pwd)"*) echo "publish-repo: <out> must be outside the source tree" >&2; exit 1 ;;
esac
rm -rf "$out"/x86_64 "$out"/aarch64

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
sh "$here/prepare.sh" "$work/pkg" "$version" release "$sums" --repo
id builder >/dev/null 2>&1 || useradd -m builder
chown -R builder "$work"

# Each package is the release's tarball repacked, so both can be made on
# one machine: for aarch64, makepkg only needs to be told that's the target.
# Dependencies are checked when the package is installed, not here.
grep -v '^CARCH=' /etc/makepkg.conf > "$work/aarch64.conf"
echo 'CARCH="aarch64"' >> "$work/aarch64.conf"
chown builder "$work/aarch64.conf"
for arch in x86_64 aarch64; do
  config=
  [ "$arch" = aarch64 ] && config="--config $work/aarch64.conf"
  # shellcheck disable=SC2086
  (cd "$work/pkg" && sudo -u builder makepkg --nodeps --cleanbuild --noconfirm $config)
  pkg=nook-cafe-$version-1-$arch.pkg.tar.zst
  [ -f "$work/pkg/$pkg" ] || { echo "publish-repo: makepkg didn't make $pkg" >&2; exit 1; }

  mkdir -p "$out/$arch"
  mv "$work/pkg/$pkg" "$out/$arch/"
  gpg --batch --yes --local-user "$key" --detach-sign "$out/$arch/$pkg"
  repo-add --sign --key "$key" "$out/$arch/nook-cafe.db.tar.gz" "$out/$arch/$pkg"
  # repo-add links nook-cafe.db to the archive; Pages serves files, so copy.
  for link in nook-cafe.db nook-cafe.db.sig nook-cafe.files nook-cafe.files.sig; do
    cp --remove-destination "$(readlink -f "$out/$arch/$link")" "$out/$arch/$link"
  done
done

# Install it from the repository, as the README tells people to: trust the
# key, add the repository, install. pacman checks every signature.
gpg --batch --export "$key" > "$work/nook-cafe.gpg"
pacman-key --init >/dev/null
pacman-key --add "$work/nook-cafe.gpg"
pacman-key --lsign-key "$key"
deps=
if [ "${NOOK_ARCH_NODEPS:-}" = 1 ]; then
  # Only this repository, since Arch's own aren't reachable.
  deps=-dd
  printf '[options]\nArchitecture = auto\n' > "$work/pacman.conf"
else
  cp /etc/pacman.conf "$work/pacman.conf"
fi
cat >> "$work/pacman.conf" <<EOF

[nook-cafe]
SigLevel = Required DatabaseRequired
Server = file://$out/\$arch
EOF
# shellcheck disable=SC2086
pacman --config "$work/pacman.conf" -Sy --noconfirm $deps nook-cafe
pacman -Qi nook-cafe | grep -E '^(Version|Architecture|Validated By)'
pacman -Qi nook-cafe | grep -q '^Validated By .*Signature' ||
  { echo "publish-repo: the installed package wasn't signature-checked" >&2; exit 1; }
for f in /usr/bin/nook-cafe /opt/nook-cafe/nook-cafe /opt/nook-cafe/resources/app.asar \
  /usr/share/licenses/nook-cafe/LICENSE /usr/share/applications/nook-cafe.desktop; do
  [ -e "$f" ] || { echo "publish-repo: $f is missing" >&2; exit 1; }
done
grep -qx 'NOOK_UPDATED_BY=pacman exec /opt/nook-cafe/nook-cafe "$@"' /usr/bin/nook-cafe ||
  { echo "publish-repo: /usr/bin/nook-cafe isn't the launcher" >&2; exit 1; }
pacman -Rns --noconfirm nook-cafe >/dev/null
ls -l "$out"/*/
echo "publish-repo: nook-cafe $version for x86_64 and aarch64 in $out"
