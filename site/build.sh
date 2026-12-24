#!/bin/sh
# Build Nook Café's download page, which GitHub Pages serves at
# natethesage.github.io/nook-cafe (.github/workflows/site.yml).
#
#   site/build.sh <out dir> <site url> <version> [--flatpak]
#
# The page links straight to that release's downloads. With --flatpak, the
# site also holds the Flatpak repository (packaging/flatpak/publish-repo.sh
# builds it and then runs this), and the page shows how to install from
# it; without, the Linux choices start with the AppImage and the .flatpak
# file. index.html marks the two versions' parts with
# <!-- flatpak-repo --> and <!-- no-flatpak-repo --> comments.
# `npm run site` builds a preview in dist/site.
set -eu

out=${1:?usage: build.sh <out dir> <site url> <version> [--flatpak]}
url=${2:?usage: build.sh <out dir> <site url> <version> [--flatpak]}
url=${url%/}
version=${3:?usage: build.sh <out dir> <site url> <version> [--flatpak]}
version=${version#v}
flatpak=${4:-}
case $flatpak in
  ''|--flatpak) ;;
  *) echo "site: unknown option $flatpak" >&2; exit 1 ;;
esac
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' ||
  { echo "site: $version isn't a release version" >&2; exit 1; }

here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
if [ "$(cd "$out" && pwd)" = "$here" ]; then
  echo "site: build into another folder, not site/ itself" >&2
  exit 1
fi

for f in style.css more.js pattern.svg nunito-latin-wght-normal.woff2 \
  nunito-latin-ext-wght-normal.woff2 Nunito-OFL.txt; do
  cp "$here/$f" "$out/$f"
done
cp "$here/../icons/nook.png" "$out/icon.png"
# The Flatpak's metainfo shows these in software centers.
mkdir -p "$out/screenshots"
cp "$here/../docs/screenshots/promo.png" "$here/../docs/screenshots/promo-night.png" \
  "$here/../docs/screenshots/promo-classic.png" "$out/screenshots/"

# Keep one version's parts, drop the other's and the marker comments.
if [ "$flatpak" = --flatpak ]; then drop=no-flatpak-repo; else drop=flatpak-repo; fi
sed -e "/<!-- $drop -->/,/<!-- \/$drop -->/d" \
  -e '/<!-- \/\{0,1\}\(no-\)\{0,1\}flatpak-repo -->/d' \
  -e "s#@URL@#$url#g" -e "s#@VERSION@#$version#g" \
  "$here/index.html" > "$out/index.html"

if grep -n '@[A-Z]*@\|flatpak-repo -->' "$out/index.html" >&2; then
  echo "site: index.html has parts left unfilled" >&2
  exit 1
fi
echo "site: $out is ready for $url (version $version${flatpak:+, with the Flatpak repository})"
