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
# Only a priced product in the system browser counts. Record the foreground component
# without URLs, query strings or activity extras. Preserve evidence if the OS
# returned to the native launcher on the first attempt.
attempted=""
for ((i = 0; i < 24; i++)); do
  sleep 3
  current=$(device shell dumpsys window | grep -m1 'mCurrentFocus=' | cut -c1-185 || true)
  printf '%02d %s\n' "$i" "$current" | tee -a "$report/foreground.txt"
  if [[ $i == 0 || $i == 4 || $i == 12 ]]; then
    device exec-out screencap -p >"$report/stage-$i.png"
  fi
  if device shell uiautomator dump /sdcard/fresh-visible.xml >/dev/null 2>&1; then
    device exec-out cat /sdcard/fresh-visible.xml >"$out/visible.xml"
    read -r action x y <<<"$(python3 mobile/android/online-screen.py $attempted <"$out/visible.xml")"
    case "$action" in
      catalog)
        sleep 2
        device exec-out screencap -p >"$report/android-home.png"
        echo 'Signed APK installed, updated, started and displayed the live public store.'
        exit 0 ;;
      network)
        echo 'Browser could not reach the public storefront.' >&2
        break ;;
      retry|browser)
        if [[ $i -ge 1 && "$current" == *"$app/.MainActivity"* && $x =~ ^[0-9]+$ && $y =~ ^[0-9]+$ ]]; then
          now=$(device shell dumpsys window | grep -m1 'mCurrentFocus=' || true)
          if [[ "$now" == *"$app/.MainActivity"* ]]; then
            echo "Using $action from the native launcher."
            device shell input tap "$x" "$y"
            attempted="$attempted $action"
          fi
        fi ;;
    esac
  fi
done
device exec-out screencap -p >"$report/android-unconfirmed.png"
device shell logcat -b events -d | grep -E '(wm_on_resume_called|am_crash|am_anr|am_kill|wm_on_paused_called)' | grep -E '(com.android.chrome|cn.longshang.fresh.online|webview.shell|org.chromium.chrome)' | cut -c1-160 >"$report/browser-events.txt" || true
echo 'Public catalog was not confirmed in the fresh browser. Review its first-run or network status.' >&2
exit 1
