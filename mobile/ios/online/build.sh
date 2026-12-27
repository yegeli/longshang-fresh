#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/settings.sh"
xcodebuild -version
bash "$online/prepare.sh"

derived="$output/DerivedData"
exports="$output/exports"
mkdir -p "$exports"
work="$(mktemp -d "$output/package.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
options=(-project "$project" -scheme LongshangOnline -configuration Release
    -derivedDataPath "$derived" ONLY_ACTIVE_ARCH=NO "LONGSHANG_SITE_HOST=$site_host")

xcodebuild "${options[@]}" -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    'ARCHS=arm64 x86_64' build
sim="$derived/Build/Products/Release-iphonesimulator/LongshangOnline.app"
verify_online_app "$sim"
xcrun lipo "$sim/LongshangOnline" -verify_arch arm64 x86_64
codesign --verify --strict "$sim"
ditto -c -k --keepParent --norsrc "$sim" "$exports/LongshangOnline-simulator.zip"

xcodebuild "${options[@]}" -sdk iphoneos -destination 'generic/platform=iOS' \
    ARCHS=arm64 CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
device="$derived/Build/Products/Release-iphoneos/LongshangOnline.app"
verify_online_app "$device"
xcrun lipo "$device/LongshangOnline" -verify_arch arm64
[[ ! -e "$device/embedded.mobileprovision" && ! -d "$device/_CodeSignature" ]]
ditto "$device" "$work/Payload/LongshangOnline.app"
ditto -c -k --keepParent --norsrc "$work/Payload" "$exports/LongshangOnline-unsigned.ipa"

bash "$online/source-package.sh"
(
    cd "$exports"
    shasum -a 256 LongshangOnline-simulator.zip LongshangOnline-unsigned.ipa LongshangOnline-Xcode.zip >SHA256SUMS
    shasum -a 256 -c SHA256SUMS
)
echo "Verified both packages point to https://$site_host/ . The device IPA is unsigned."
