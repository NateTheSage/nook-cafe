#!/bin/sh
# Smoke-test a packaged build (e.g. dist/linux-unpacked/nook-cafe).
#
# Packaged builds have Electron's fuses set, which stops Playwright from
# attaching, so this only checks from the outside that:
#   1. the app starts and writes its settings (its pages loaded from app.asar),
#   2. ELECTRON_RUN_AS_NODE is ignored (the RunAsNode fuse is off),
#   3. every fuse matches package.json (test/check-fuses.js).
# Needs a display (run under xvfb-run on a headless machine).
set -eu

bin=${1:?usage: test/packaged-smoke.sh <path to packaged executable>}
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT

# Chromium's sandbox can't run as root (e.g. in containers).
extra=
if [ "$(id -u)" = 0 ] || [ -n "${NOOK_TEST_NO_SANDBOX:-}" ]; then extra=--no-sandbox; fi

fail() { echo "packaged smoke: FAIL: $*" >&2; exit 1; }

# 1. Starts and saves its settings.
settings="$home/.config/nook-cafe/userSettings/latestVersion.json"
# CI runners set XDG_CONFIG_HOME, which would move the settings elsewhere.
HOME="$home" XDG_CONFIG_HOME="$home/.config" "$bin" $extra >"$home/app.log" 2>&1 &
pid=$!
i=0
while [ ! -f "$settings" ] && [ $i -lt 40 ]; do
	kill -0 $pid 2>/dev/null || { cat "$home/app.log" >&2; fail "the app exited during startup"; }
	sleep 1
	i=$((i + 1))
done
[ -f "$settings" ] || { cat "$home/app.log" >&2; fail "no settings written after 40 s"; }
kill $pid 2>/dev/null || true
wait $pid 2>/dev/null || true
echo "packaged smoke: starts and saves settings"

# 2. Can't be used as a plain Node.js runtime.
out=$(ELECTRON_RUN_AS_NODE=1 HOME="$home" XDG_CONFIG_HOME="$home/.config" timeout 15 "$bin" $extra -e 'console.log("RAN-AS-NODE")' 2>&1 || true)
case $out in
	*RAN-AS-NODE*) fail "ELECTRON_RUN_AS_NODE is honoured (the RunAsNode fuse is on)" ;;
esac
echo "packaged smoke: ELECTRON_RUN_AS_NODE is ignored"

# 3. Its fuses are what package.json asks for.
node "$(dirname "$0")/check-fuses.js" "$bin" || fail "fuses differ from package.json"
