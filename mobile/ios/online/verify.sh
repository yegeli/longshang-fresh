#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/settings.sh"

archive="$output/exports/LongshangOnline-simulator.zip"
test -s "$archive" || { echo '请先运行 bash mobile/ios/online/build.sh' >&2; exit 1; }
report="$output/report"
work="$(mktemp -d "$output/verification.XXXXXXXX")"
result="$work/LongshangOnline.xcresult"
simulator=""
cleanup() {
    local status=$?
    set +e
    if [[ -d "$result" ]]; then
        xcrun xcresulttool get test-results summary --path "$result" > "$report/test-summary.json"
        xcrun xcresulttool export attachments --path "$result" --output-path "$work/attachments"
        if [[ -d "$work/attachments" ]]; then
            ditto "$work/attachments" "$report/attachments"
        fi
        ditto -c -k --keepParent --norsrc "$result" "$report/LongshangOnline.xcresult.zip"
    fi
    if [[ -n "$simulator" ]]; then
        xcrun simctl shutdown "$simulator"
        xcrun simctl delete "$simulator"
    fi
    rm -rf "$work"
    exit "$status"
}
trap cleanup EXIT
mkdir -p "$report"
xcrun simctl list -j > "$work/available.json"
version="$(xcrun --sdk iphonesimulator --show-sdk-version)"
selection="$(node mobile/ios/select-simulator.mjs "$work/available.json" "$version")"
read -r runtime device <<< "$selection"
simulator="$(xcrun simctl create "LongshangOnline-$$" "$device" "$runtime")"
xcrun simctl boot "$simulator"
xcrun simctl bootstatus "$simulator" -b
(
    xcodebuild -version
    echo "$device / $runtime"
    echo "Target https://$site_host/"
    echo "The device IPA is unsigned. No credentials are submitted during simulation."
) | tee "$report/environment.txt"

ditto -x -k "$archive" "$work/export"
verify_online_app "$work/export/LongshangOnline.app"
xcrun simctl install "$simulator" "$work/export/LongshangOnline.app"
xcrun simctl launch "$simulator" "$app_id" -AppleLanguages '(zh-Hans)' -AppleLocale zh_CN
installed="$(xcrun simctl get_app_container "$simulator" "$app_id" app)"
verify_online_app "$installed"
sleep 10
xcrun simctl io "$simulator" screenshot "$report/01-online-launch.png"
test -s "$report/01-online-launch.png"
xcrun simctl terminate "$simulator" "$app_id"
xcrun simctl uninstall "$simulator" "$app_id"

xcodebuild test -project "$project" -scheme LongshangOnline \
    -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$simulator" \
    -derivedDataPath "$output/DerivedData" -resultBundlePath "$result" "LONGSHANG_SITE_HOST=$site_host" \
    -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 150
