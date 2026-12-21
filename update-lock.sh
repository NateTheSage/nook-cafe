#!/bin/sh
# Refresh package-lock.json and regenerate the offline npm sources the Flatpak
# build needs. Pass the path to your checkout of the Flathub packaging repo
# (github.com/flathub/io.github.NateTheSage.nook-cafe, once it is on Flathub) to write the file there.
set -eu
FLATHUB_DIR="${1:-../io.github.NateTheSage.nook-cafe}"
npm install --package-lock-only
flatpak-node-generator npm package-lock.json -o "$FLATHUB_DIR/generated-sources.json"
