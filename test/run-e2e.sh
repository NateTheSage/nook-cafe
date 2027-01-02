#!/bin/sh
# Run the end-to-end tests. They need a display and a D-Bus session bus;
# provide them (Xvfb, dbus-run-session) when this session has none.
set -eu
cd "$(dirname "$0")/.."

run="node --test --test-concurrency=1 --test-timeout=180000 'test/e2e/*.test.js'"
# Windows and macOS have their own display and no D-Bus to set up.
[ "$(uname -s)" = Linux ] || eval "exec $run"
if [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
	run="dbus-run-session -- $run"
fi
if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
	command -v xvfb-run >/dev/null || { echo "No display: install Xvfb (xvfb-run)" >&2; exit 1; }
	run="xvfb-run -a -s '-screen 0 1024x768x24' $run"
fi
eval "exec $run"
