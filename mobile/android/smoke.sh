#!/usr/bin/env bash
# Run only on a dedicated, explicitly selected Android emulator.
set -euo pipefail
cd "$(dirname "$0")"
serial=${ANDROID_SERIAL:?Set ANDROID_SERIAL to your test emulator, e.g. emulator-5554}
port=${ANDROID_ADB_SERVER_PORT:-5037}
package=cn.longshang.fresh
out=../../qa/android/smoke
apk=app/build/outputs/apk/debug/app-debug.apk
tests=app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk

fresh_adb() { adb -P "$port" -s "$serial" "$@"; }
if [[ ! $serial =~ ^emulator-[0-9]+$ ]] ||
   [[ $(fresh_adb shell getprop ro.kernel.qemu | tr -d '\r') != 1 ]]; then
  echo "Refusing to run on anything except an Android emulator." >&2
  exit 1
fi
if [[ ! -s $apk || ! -s $tests ]]; then
  echo "Run ./gradlew :app:assembleDebug :app:assembleDebugAndroidTest first." >&2
  exit 1
fi
if fresh_adb shell pm path "$package" | grep -q '^package:'; then
  if [[ ${FRESH_SMOKE_RESET:-0} != 1 ]]; then
    echo "Existing installation found. Use a fresh emulator or set FRESH_SMOKE_RESET=1 to clear its Longshang Fresh demo data." >&2
    exit 1
  fi
  fresh_adb shell pm clear "$package" | grep -q 'Success'
fi
mkdir -p "$out"
fresh_adb install -r "$apk"
fresh_adb install -r -t "$tests"

for stage in browse checkout history; do
  fresh_adb shell am force-stop "$package"
  fresh_adb shell am instrument -w -e stage "$stage" "$package.test/$package.OfflineSmoke" |
    tr -d '\r' | tee "$out/$stage.log"
  if ! grep -q "^INSTRUMENTATION_RESULT: result=PASS $stage$" "$out/$stage.log" ||
     ! grep -q '^INSTRUMENTATION_CODE: -1$' "$out/$stage.log"; then
    fresh_adb exec-out run-as "$package" cat files/smoke-failure.png > "$out/failure.png" || true
    exit 1
  fi
done

for screen in home catalog product cart checkout order history; do
  fresh_adb exec-out run-as "$package" cat "files/smoke-$screen.png" > "$out/$screen.png"
  test -s "$out/$screen.png"
done
echo "Offline Android smoke passed. Screenshots are in qa/android/smoke/."
