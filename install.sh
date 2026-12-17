#!/bin/sh
# Build and install the Flatpak locally from the Flathub packaging repo.
set -eu
FLATHUB_DIR="${1:-../camp.nook.nookdesktop}"
cd "$FLATHUB_DIR"
flatpak-builder build camp.nook.nookdesktop.yml --install --force-clean --user
