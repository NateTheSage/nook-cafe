#!/bin/sh
# Build the site that GitHub Pages serves, with the Flatpak repository,
# from a release's .flatpak bundles (.github/workflows/site.yml). The
# download page comes from site/build.sh.
#
#   packaging/flatpak/publish-repo.sh <site dir> <site url> <key id> <bundle>...
#
# The signing key must be in $GNUPGHOME. The site holds only this release:
# Flatpak pulls whatever objects it is missing, so updating from any older
# version works without the old commits.
set -eu
# Without a UTF-8 locale, flatpak refuses the é in "Nook Café".
export LC_ALL=C.UTF-8

site=$1
url=${2%/}
key=$3
shift 3
[ $# -gt 0 ] || { echo "publish-repo: no bundles given" >&2; exit 1; }
# The release's version, from a bundle's name, for the download page.
version=$(basename "$1" | sed -n 's/^nook-cafe-\(.*\)-linux-[a-z0-9_]*\.flatpak$/\1/p')
[ -n "$version" ] || { echo "publish-repo: can't read the version from $1" >&2; exit 1; }

here=$(cd "$(dirname "$0")" && pwd)
app=io.github.NateTheSage.nook-cafe
gpg_home=${GNUPGHOME:-$HOME/.gnupg}

# The site is built from scratch, so never into the source tree.
mkdir -p "$site"
root=$(cd "$here/../.." && pwd)
case $(cd "$site" && pwd) in
  "$root"|"$root/site"|"$root"/site/*|"$root/packaging"*)
    echo "publish-repo: build the site into another folder, such as _site" >&2
    exit 1 ;;
esac
rm -rf "$site"
mkdir -p "$site"
ostree init --mode=archive-z2 --repo="$site/repo"

# Each bundle is re-exported without NOOK_FLATPAK_BUNDLE: copies installed
# from this repository are updated by Flatpak, so they don't check GitHub
# for new versions (src/main/updates.js). The bundles keep checking.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ostree init --mode=bare-user --repo="$work/repo"
for bundle in "$@"; do
  flatpak build-import-bundle --no-update-summary "$work/repo" "$bundle"
done
for ref in $(ostree refs --repo="$work/repo" | grep "^app/$app/"); do
  arch=$(echo "$ref" | cut -d/ -f3)
  branch=$(echo "$ref" | cut -d/ -f4)
  rm -rf "$work/app"
  ostree checkout --repo="$work/repo" -U "$ref" "$work/app"
  sed -i '/^NOOK_FLATPAK_BUNDLE=/d' "$work/app/metadata"
  flatpak build-export --arch="$arch" --gpg-sign="$key" --gpg-homedir="$gpg_home" \
    --disable-sandbox --no-update-summary "$site/repo" "$work/app" "$branch"
done

flatpak build-update-repo --gpg-sign="$key" --gpg-homedir="$gpg_home" \
  --title="Nook Café" --comment="Nook Café, cozy hourly game music for your desktop" \
  --homepage=https://github.com/NateTheSage/nook-cafe --icon="$url/icon.png" \
  --default-branch=master "$site/repo"

# The public key, for the .flatpakrepo and .flatpakref files.
gpg --homedir "$gpg_home" --export "$key" > "$site/nook-cafe.gpg"
gpgkey=$(base64 -w0 "$site/nook-cafe.gpg")

cat > "$site/nook-cafe.flatpakref" <<EOF
[Flatpak Ref]
Name=$app
Branch=master
Title=Nook Café
Url=$url/repo/
SuggestRemoteName=nook-cafe
Homepage=https://github.com/NateTheSage/nook-cafe
Icon=$url/icon.png
RuntimeRepo=https://dl.flathub.org/repo/flathub.flatpakrepo
IsRuntime=false
GPGKey=$gpgkey
EOF

cat > "$site/nook-cafe.flatpakrepo" <<EOF
[Flatpak Repo]
Title=Nook Café
Url=$url/repo/
Homepage=https://github.com/NateTheSage/nook-cafe
Comment=Nook Café, cozy hourly game music for your desktop
Icon=$url/icon.png
GPGKey=$gpgkey
EOF

# The download page, with the Flatpak install section.
sh "$here/../../site/build.sh" "$site" "$url" "$version" --flatpak

echo "publish-repo: $site is ready for $url"
