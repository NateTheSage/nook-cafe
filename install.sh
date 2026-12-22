#!/bin/sh
# Build and install the Flatpak from this checkout, as CI does for the
# release bundles. Needs flatpak-builder and flatpak-node-generator
# (https://github.com/flatpak/flatpak-builder-tools, the node folder).
set -eu
cd "$(dirname "$0")"
flatpak-node-generator npm package-lock.json -o packaging/flatpak/generated-sources.json
flatpak-builder --user --install-deps-from=flathub --force-clean --install \
  flatpak-build packaging/flatpak/io.github.NateTheSage.nook-cafe.yml
