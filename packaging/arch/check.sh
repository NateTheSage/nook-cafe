#!/bin/sh
# Build the package in <dir> (from prepare.sh), write its .SRCINFO, run
# namcap, install it and check what it installed. Runs as root in an Arch
# Linux container (CI); makepkg runs as a "builder" user, as it must.
#
#   packaging/arch/check.sh <dir>
set -eu

dir=$(cd "$1" && pwd)
pacman -Syu --noconfirm --needed namcap
id builder >/dev/null 2>&1 || useradd -m builder
echo 'builder ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/builder
chown -R builder "$dir"
cd "$dir"

sudo -u builder makepkg --printsrcinfo > .SRCINFO
sudo -u builder makepkg --syncdeps --noconfirm --cleanbuild
name=$(sed -n 's/^pkgname=//p' PKGBUILD)
pkg=$(ls "$name"-[0-9]*.pkg.tar.zst)

# namcap's advice is worth reading, but a prebuilt Electron app always
# draws some (libraries in /opt, a setuid sandbox helper), so it doesn't
# fail the check.
{ namcap PKGBUILD; namcap "$pkg"; } | tee namcap.log

pacman -U --noconfirm "$pkg"
for f in /usr/bin/nook-cafe /opt/nook-cafe/nook-cafe /opt/nook-cafe/resources/app.asar \
  "/usr/share/licenses/$name/LICENSE" /usr/share/applications/nook-cafe.desktop \
  /usr/share/icons/hicolor/512x512/apps/nook-cafe.png; do
  [ -e "$f" ] || { echo "check: $f is missing" >&2; exit 1; }
done
grep -qx 'NOOK_UPDATED_BY=pacman exec /opt/nook-cafe/nook-cafe "$@"' /usr/bin/nook-cafe ||
  { echo "check: /usr/bin/nook-cafe isn't the launcher" >&2; exit 1; }
[ -u /opt/nook-cafe/chrome-sandbox ] || { echo "check: chrome-sandbox isn't setuid" >&2; exit 1; }
echo "check: $pkg built, installed and complete"
