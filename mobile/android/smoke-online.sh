#!/usr/bin/env bash
# Called only by run-emulator.sh --online. An existing phone or personal browser
# profile is not a valid target for this test.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]]
test -d "$ANDROID_AVD_HOME/FreshOnline35.avd"
device() { adb -P "$ANDROID_ADB_SERVER_PORT" -s "$ANDROID_SERIAL" "$@"; }
[[ "$(device emu avd name | head -1 | tr -d '\r')" == FreshOnline35 ]]
[[ $(device shell getprop ro.kernel.qemu | tr -d '\r') == 1 ]]
out=qa/online/published
report="$out/report"
app=cn.longshang.fresh.online
bash mobile/android/verify-download.sh
device shell getprop ro.build.version.release >"$report/android-version.txt"
device shell cmd package resolve-activity --brief -a android.intent.action.VIEW -d https://browser.invalid/ >"$report/browser.txt"
cat "$report/browser.txt"
device install "$out/release.apk" | tee "$report/install.txt"
device install -r "$out/release.apk" | tee "$report/reinstall.txt"
grep -q Success "$report/install.txt"
grep -q Success "$report/reinstall.txt"
installed=$(device shell pm path "$app" | tr -d '\r' | sed -n 's/^package://p')
[[ "$installed" == /data/app/*/base.apk ]]
actual=$(device shell sha256sum "$installed" | awk '{print $1}')
expected=$(node -p "require('./$report/public.json').sha256")
[[ "$actual" == "$expected" ]]
echo "$actual" >"$report/device-sha256.txt"
device shell am start -W -n "$app/.MainActivity" >"$report/launch.txt"
grep -q 'Status: ok' "$report/launch.txt"
# Only a visible catalog on an untouched, anonymous system browser counts.
for ((i = 0; i < 18; i++)); do
  sleep 4
  if device shell uiautomator dump /sdcard/fresh-visible.xml >/dev/null 2>&1; then
    device exec-out cat /sdcard/fresh-visible.xml >"$out/visible.xml"
    if grep -Eq '精选好物|时令鲜果|特产馆|景泰红富士苹果|云端商城' "$out/visible.xml"; then
      device exec-out screencap -p >"$report/android-home.png"
      echo 'Signed APK installed, updated, started and displayed the live public store.'
      exit 0
    fi
    if grep -Eiq 'Sorry, you have been blocked|Access denied|ERR_NAME_NOT_RESOLVED' "$out/visible.xml"; then
      echo 'Browser could not reach the public storefront.' >&2
      break
    fi
  fi
done
device exec-out screencap -p >"$report/android-unconfirmed.png"
echo 'Public catalog was not confirmed in the fresh browser. Review its first-run or network status.' >&2
exit 1
