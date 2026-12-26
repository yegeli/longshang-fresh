#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

node scripts/build-distribution.mjs
for resource in index.html app.js admin.html admin.js assets/millet.webp; do
    test -s "qa/distribution/web/$resource" || { echo "Missing packaged resource: $resource" >&2; exit 1; }
done

icon="mobile/branding/icon.png"
metadata="$(sips -g pixelWidth -g pixelHeight -g hasAlpha "$icon")"
if ! [[ "$metadata" == *"pixelWidth: 1024"* && "$metadata" == *"pixelHeight: 1024"* && "$metadata" == *"hasAlpha: no"* ]]; then
    echo "The iOS app icon must be an opaque 1024x1024 PNG." >&2
    exit 1
fi
assets="qa/ios/Assets.xcassets"
mkdir -p "$assets/AppIcon.appiconset"
cp "$icon" "$assets/AppIcon.appiconset/icon.png"
cat >"$assets/Contents.json" <<'JSON'
{"info":{"author":"xcode","version":1}}
JSON
cat >"$assets/AppIcon.appiconset/Contents.json" <<'JSON'
{
  "images": [
    {"filename":"icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}
  ],
  "info": {"author":"xcode","version":1}
}
JSON
plutil -lint mobile/ios/App/Info.plist mobile/ios/App/PrivacyInfo.xcprivacy mobile/ios/LongshangFresh.xcodeproj/project.pbxproj
