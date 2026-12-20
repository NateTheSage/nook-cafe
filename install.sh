#!/bin/sh
# Build and install the Flatpak locally from the Flathub packaging repo.
set -eu
FLATHUB_DIR="${1:-../cafe.nook.NookCafe}"
cd "$FLATHUB_DIR"
flatpak-builder build cafe.nook.NookCafe.yml --install --force-clean --user
