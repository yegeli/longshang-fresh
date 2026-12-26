#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
output="$PWD/qa/android"
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
tools="$sdk/build-tools/36.0.0"
if [[ ! -x $tools/apksigner || ! -x $tools/aapt || ! -x $tools/zipalign ]]; then
  echo 'Set ANDROID_HOME to an SDK with Android Build Tools 36.0.0.' >&2
  exit 1
fi

if [[ ${1:-} == --reuse-web ]]; then
  shift
else
  node scripts/build-distribution.mjs
fi
mkdir -p "$output"
mobile/android/gradlew -p mobile/android --no-daemon :app:assembleDebug :app:assembleDebugAndroidTest "$@"

apk=mobile/android/app/build/outputs/apk/debug/app-debug.apk
work=$(mktemp -d "$output/package.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
"$tools/apksigner" verify --verbose --print-certs "$apk" | tee "$output/signature.txt"
"$tools/zipalign" -c 4 "$apk"
"$tools/aapt" dump badging "$apk" > "$output/badging.txt"
grep -q "^package: name='cn.longshang.fresh'" "$output/badging.txt"
grep -q "^launchable-activity: name='cn.longshang.fresh.MainActivity'" "$output/badging.txt"
if grep -q '^uses-permission' "$output/badging.txt"; then
  echo 'Unexpected Android permissions in the offline demo.' >&2
  exit 1
fi
unzip -q "$apk" 'assets/*' -d "$work"
diff -qr qa/distribution/web "$work/assets"
cp "$apk" "$output/longshang-fresh-android-debug.apk"
(
  cd "$output"
  shasum -a 256 longshang-fresh-android-debug.apk > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
)
echo 'Signed debug APK ready at qa/android/longshang-fresh-android-debug.apk'
