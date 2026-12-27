#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
[[ "$#" == 0 ]] || { echo "No external device, account, or URL arguments are supported." >&2; exit 2; }

probe=mobile/ios/webapp-test
site='https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/'
target='com.apple.CoreSimulator.SimDeviceType.iPhone-16'
mkdir -p qa/ios-webapp
work="$(mktemp -d "$PWD/qa/ios-webapp/work.XXXXXXXX")"
report="$(mktemp -d "$PWD/qa/ios-webapp/report.XXXXXXXX")"
summary="$report/summary.txt"
result="$work/Probe.xcresult"
simulator=''
phase='checking the project'
echo "Screenshot and summary directory: $report"
echo "Fresh iPhone 16 Simulator. Public Safari homepage: $site" > "$summary"
echo "No authentication, agreements, personal devices or orders are part of this test." >> "$summary"

finish() {
    local status=$?
    set +e
    if [[ "$status" -ne 0 ]]; then
        echo "FAILED while $phase. See the last captured screen and any XCTest failure below." >> "$summary"
        if [[ -n "$simulator" && ! -s "$work/99-stopped.image" ]]; then
            xcrun simctl io "$simulator" screenshot "$work/failure.png" >/dev/null 2>&1
            [[ ! -s "$work/failure.png" ]] || mv "$work/failure.png" "$work/99-stopped.image"
        fi
    fi
    if [[ -s "$work/xcode.log" ]]; then
        sed -nE 's/^.*WEBAPP_STEP (.*)$/\1/p; /: error: /p' "$work/xcode.log" | tail -20 | cut -c1-650 >> "$summary"
    fi
    if [[ -n "$simulator" ]]; then
        xcrun simctl shutdown "$simulator"
        xcrun simctl delete "$simulator"
    fi
    for screenshot in "$work"/*.image; do
        [[ -s "$screenshot" ]] || continue
        filename="$(basename "$screenshot" .image)"
        sips --resampleHeightWidthMax 1350 -s format jpeg -s formatOptions 82 "$screenshot" \
            --out "$report/$filename.jpg" >/dev/null || status=1
    done
    if [[ "$status" -eq 0 ]]; then
        echo "PASS. Safari, Add to Home Screen, icon launch and a matching visible product were verified." >> "$summary"
    fi
    cat "$summary"
    rm -rf "$work"
    exit "$status"
}
trap finish EXIT

plutil -lint "$probe/WebAppProbe.xcodeproj/project.pbxproj"
xmllint --noout "$probe/WebAppProbe.xcodeproj/xcshareddata/xcschemes/WebAppProbe.xcscheme"
xcodebuild -version >> "$summary"
xcrun --sdk macosx swiftc "$probe/ReadProduct.swift" -o "$work/read-product"
phase='selecting an installed iOS runtime'
xcrun simctl list -j > "$work/available.json"
sdk="$(xcrun --sdk iphonesimulator --show-sdk-version)"
selection="$(IOS_TEST_DEVICE="$target" IOS_TEST_RUNTIME='' node mobile/ios/select-simulator.mjs "$work/available.json" "$sdk")"
read -r runtime device <<< "$selection"
[[ "$runtime" == com.apple.CoreSimulator.SimRuntime.iOS-* && "$device" == "$target" ]]
echo "$device / $runtime" >> "$summary"
phase='creating a new simulator'
simulator="$(xcrun simctl create "LongshangPWA-$$" "$device" "$runtime")"
xcrun simctl boot "$simulator"
xcrun simctl bootstatus "$simulator" -b

options=(-project "$probe/WebAppProbe.xcodeproj" -scheme WebAppProbe -configuration Debug
    -sdk iphonesimulator -destination "platform=iOS Simulator,id=$simulator"
    -derivedDataPath "$work/DerivedData" -parallel-testing-enabled NO)
phase='building the standalone UI test'
xcodebuild build-for-testing "${options[@]}" 2>&1 | tee "$work/xcode.log"
phase='opening the public homepage in Safari'
xcrun simctl openurl "$simulator" "$site"
sleep 8
xcrun simctl io "$simulator" screenshot "$work/before.png"
mv "$work/before.png" "$work/00-opening.image"

phase='testing Safari, the share sheet and the installed icon'
test_status=0
xcodebuild test-without-building "${options[@]}" -resultBundlePath "$result" \
    -test-timeouts-enabled YES -default-test-execution-time-allowance 240 2>&1 | tee -a "$work/xcode.log" || test_status=$?
if [[ -d "$result" ]]; then
    xcrun xcresulttool get test-results summary --path "$result" > "$report/test-summary.json" || true
    if xcrun xcresulttool export attachments --path "$result" --output-path "$work/attachments"; then
        node "$probe/attachments.mjs" "$work/attachments" "$work"
    fi
fi
[[ "$test_status" == 0 ]] || exit "$test_status"
phase='checking for complete evidence of installation and launch'
for file in live-products.txt 01-safari.image 03-add-action.image 04-confirm.image 05-icon.image 06-launched.image 07-settled.image; do
    [[ -s "$work/$file" ]] || { echo "Missing attachment: $file" >> "$summary"; exit 1; }
done
phase='matching a post-launch screenshot to product names from Safari'
"$work/read-product" "$work/live-products.txt" "$work/07-settled.image" "$work/06-launched.image" 2>&1 | tee -a "$summary"
