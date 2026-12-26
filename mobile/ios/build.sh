#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

xcodebuild -version
bash mobile/ios/prepare.sh
output="$PWD/qa/ios"
derived="$output/DerivedData"
exports="$output/exports"
mkdir -p "$exports"
work="$(mktemp -d "$output/package.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
build_options=(-project mobile/ios/LongshangFresh.xcodeproj -scheme LongshangFresh
    -configuration Release -derivedDataPath "$derived" ONLY_ACTIVE_ARCH=NO)

xcodebuild "${build_options[@]}" -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    'ARCHS=arm64 x86_64' build
sim="$derived/Build/Products/Release-iphonesimulator/LongshangFresh.app"
xcrun lipo "$sim/LongshangFresh" -verify_arch arm64 x86_64
codesign --verify --strict "$sim"
ditto -c -k --keepParent --norsrc "$sim" "$exports/LongshangFresh-simulator.zip"

xcodebuild "${build_options[@]}" -sdk iphoneos -destination 'generic/platform=iOS' \
    ARCHS=arm64 CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
device="$derived/Build/Products/Release-iphoneos/LongshangFresh.app"
xcrun lipo "$device/LongshangFresh" -verify_arch arm64
[[ ! -e "$device/embedded.mobileprovision" && ! -d "$device/_CodeSignature" ]] || exit 1
for app in "$sim" "$device"; do
    [[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" == "cn.longshang.fresh" ]]
    [[ -x "$app/LongshangFresh" && -s "$app/Assets.car" && -s "$app/PrivacyInfo.xcprivacy" ]]
    [[ ! -d "$app/PlugIns/LongshangFreshTests.xctest" ]]
    diff -qr qa/distribution/web "$app/web"
done
ditto "$device" "$work/Payload/LongshangFresh.app"
ditto -c -k --keepParent --norsrc "$work/Payload" "$exports/LongshangFresh-unsigned.ipa"
(
    cd "$exports"
    shasum -a 256 LongshangFresh-simulator.zip LongshangFresh-unsigned.ipa >SHA256SUMS
    shasum -a 256 -c SHA256SUMS
)
echo 'The simulator archive is ready. The device IPA is unsigned and cannot be directly installed on an iPhone or iPad.'
