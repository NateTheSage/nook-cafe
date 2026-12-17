#!/bin/sh
# Refresh package-lock.json and regenerate the offline npm sources the Flatpak
# build needs. Pass the path to your checkout of the Flathub packaging repo
# (github.com/flathub/camp.nook.nookdesktop) to write the file there.
set -eu
FLATHUB_DIR="${1:-../camp.nook.nookdesktop}"
npm install --package-lock-only
flatpak-node-generator npm package-lock.json -o "$FLATHUB_DIR/generated-sources.json"
