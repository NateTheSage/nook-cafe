#!/bin/sh
# Regenerate the README's and the software centers' screenshots from the real
# app, after changes to how it looks: docs/screenshots/promo.png (The
# Perch), promo-night.png (Night Owl) and promo-classic.png. `npm run screenshots`. Needs a display;
# provides one (Xvfb) and a D-Bus session when there are none.
set -eu
cd "$(dirname "$0")/../.."

if [ -z "${NOOK_SCREENSHOTS_INNER:-}" ]; then
  run="env NOOK_SCREENSHOTS_INNER=1 sh $0"
  [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] || run="dbus-run-session -- $run"
  if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
    command -v xvfb-run >/dev/null || { echo "No display: install Xvfb (xvfb-run)" >&2; exit 1; }
    run="xvfb-run -a -s '-screen 0 2560x2560x24' $run"
  fi
  eval "exec $run"
fi

work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
node scripts/screenshots/capture.js "$work" cafe night classic
electron=$(node -p 'require("electron")')
"$electron" --no-sandbox scripts/screenshots/compose.js "$work" cafe docs/screenshots/promo.png
"$electron" --no-sandbox scripts/screenshots/compose.js "$work" night docs/screenshots/promo-night.png
"$electron" --no-sandbox scripts/screenshots/compose.js "$work" classic docs/screenshots/promo-classic.png
