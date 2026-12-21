#!/bin/sh
# Build and install the Flatpak locally from the Flathub packaging repo.
set -eu
FLATHUB_DIR="${1:-../io.github.NateTheSage.nook-cafe}"
cd "$FLATHUB_DIR"
flatpak-builder build io.github.NateTheSage.nook-cafe.yml --install --force-clean --user
