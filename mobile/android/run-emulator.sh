#!/usr/bin/env bash
# Isolated AVD and adb server. Existing emulator data and USB devices are not used.
set -euo pipefail
cd "$(dirname "$0")/../.."
export ANDROID_HOME=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME}}
export ANDROID_SERIAL=${ANDROID_SERIAL:-emulator-5554}
export ANDROID_ADB_SERVER_PORT=${ANDROID_ADB_SERVER_PORT:-5293}
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export ADB_LOCAL_TRANSPORT_MAX_PORT=5553 ADB_MDNS_AUTO_CONNECT=0

case ${1:-} in
  '') image=default; avd=FreshOffline35; check=mobile/android/smoke.sh ;;
  --online) image=google_apis_playstore; avd=FreshOnline35; check=mobile/android/smoke-online.sh ;;
  *) echo 'Expected no arguments or --online.' >&2; exit 2 ;;
esac
case $(uname -m) in
  arm64|aarch64) abi=arm64-v8a ;;
  x86_64) abi=x86_64 ;;
  *) echo 'Unsupported emulator architecture.' >&2; exit 1 ;;
esac
if [[ ! -s "$ANDROID_HOME/system-images/android-35/$image/$abi/system.img" ]]; then
  echo "Install system-images;android-35;$image;$abi with sdkmanager first." >&2
  exit 1
fi
# Check the console, device and adb server ports before starting anything.
node --input-type=module <<'JS'
import net from 'node:net';
const port = Number(/^emulator-([0-9]+)$/.exec(process.env.ANDROID_SERIAL)?.[1]);
const adb = Number(process.env.ANDROID_ADB_SERVER_PORT);
if (!(port >= 5554 && port <= 5682 && port % 2 === 0 && adb >= 1024 && adb <= 65535)) throw Error('Invalid emulator or adb port');
for (const value of [port, port + 1, adb]) {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.on('error', reject).listen(value, '127.0.0.1', resolve));
  listener.close();
}
JS
mkdir -p qa/android
work=$(mktemp -d "$PWD/qa/android/emulator.XXXXXXXX")
export HOME="$work/home" ANDROID_USER_HOME="$work/user" ANDROID_EMULATOR_HOME="$work/emulator" ANDROID_AVD_HOME="$work/avd"
mkdir -p "$HOME/.android" "$ANDROID_USER_HOME" "$ANDROID_EMULATOR_HOME" "$ANDROID_AVD_HOME"
server_started=0
pid=''
fresh_adb() { adb -P "$ANDROID_ADB_SERVER_PORT" -s "$ANDROID_SERIAL" "$@"; }
cleanup() {
  if [[ -n $pid ]] && kill -0 "$pid" 2>/dev/null; then
    fresh_adb emu kill >/dev/null 2>&1 || kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  fi
  if [[ $server_started == 1 ]]; then adb -P "$ANDROID_ADB_SERVER_PORT" kill-server || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
echo no | avdmanager create avd -n "$avd" -k "system-images;android-35;$image;$abi" -d pixel_5
adb -P "$ANDROID_ADB_SERVER_PORT" --one-device "$ANDROID_SERIAL" start-server
server_started=1
emulator -avd "$avd" -port "${ANDROID_SERIAL#emulator-}" -cores 2 -memory 2560 -no-window \
  -no-audio -no-snapshot -no-boot-anim -gpu swiftshader -camera-back none -camera-front none \
  -no-metrics >qa/android/emulator.log 2>&1 &
pid=$!
for ((i = 0; i < 150; i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  if [[ $(fresh_adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]]; then
    fresh_adb shell dumpsys webviewupdate >qa/android/webview.txt
    fresh_adb shell input keyevent 82
    bash "$check"
    exit 0
  fi
  sleep 2
done
tail -60 qa/android/emulator.log >&2
exit 1
