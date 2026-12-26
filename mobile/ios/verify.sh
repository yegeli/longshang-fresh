#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

output="$PWD/qa/ios"
archive="$output/exports/LongshangFresh-simulator.zip"
test -s "$archive" || { echo "Run bash mobile/ios/build.sh first." >&2; exit 1; }
report="$output/report"
work="$(mktemp -d "$output/verification.XXXXXXXX")"
result="$work/LongshangFresh.xcresult"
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
        ditto -c -k --keepParent --norsrc "$result" "$report/LongshangFresh.xcresult.zip"
    fi
    # This ID always belongs to the disposable simulator created below.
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
simulator="$(xcrun simctl create "LongshangFresh-$$" "$device" "$runtime")"
xcrun simctl boot "$simulator"
xcrun simctl bootstatus "$simulator" -b
(
    xcodebuild -version
    echo "$device / $runtime"
    echo "Simulator preview only. The device IPA is unsigned."
) | tee "$report/environment.txt"

# Install the exported ZIP, independent of Xcode's debug test host.
ditto -x -k "$archive" "$work/export"
app=cn.longshang.fresh
xcrun simctl install "$simulator" "$work/export/LongshangFresh.app"
xcrun simctl launch "$simulator" "$app" -AppleLanguages '(zh-Hans)' -AppleLocale zh_CN
installed="$(xcrun simctl get_app_container "$simulator" "$app" app)"
cmp "$installed/web/app.js" qa/distribution/web/app.js
sleep 6
xcrun simctl io "$simulator" screenshot "$report/00-release-home.png"
test -s "$report/00-release-home.png"
xcrun simctl terminate "$simulator" "$app"
xcrun simctl uninstall "$simulator" "$app"

xcodebuild test -project mobile/ios/LongshangFresh.xcodeproj -scheme LongshangFresh \
    -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$simulator" \
    -derivedDataPath "$output/DerivedData" -resultBundlePath "$result" \
    -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 120
