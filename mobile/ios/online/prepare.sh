#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/settings.sh"

icon="mobile/branding/icon.png"
metadata="$(sips -g pixelWidth -g pixelHeight -g hasAlpha "$icon")"
[[ "$metadata" == *"pixelWidth: 1024"* && "$metadata" == *"pixelHeight: 1024"* && "$metadata" == *"hasAlpha: no"* ]] || {
    echo '应用图标需为不透明的 1024 × 1024 PNG。' >&2
    exit 1
}
assets="$output/Assets.xcassets"
mkdir -p "$assets/AppIcon.appiconset" "$assets/StoreMark.imageset"
cp "$icon" "$assets/AppIcon.appiconset/icon.png"
cp "$icon" "$assets/StoreMark.imageset/mark.png"
cat > "$assets/Contents.json" <<'JSON'
{"info":{"author":"xcode","version":1}}
JSON
cat > "$assets/AppIcon.appiconset/Contents.json" <<'JSON'
{
  "images":[{"filename":"icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],
  "info":{"author":"xcode","version":1}
}
JSON
cat > "$assets/StoreMark.imageset/Contents.json" <<'JSON'
{
  "images":[{"filename":"mark.png","idiom":"universal","scale":"1x"}],
  "info":{"author":"xcode","version":1}
}
JSON
plutil -lint "$online/App/Info.plist" "$online/App/PrivacyInfo.xcprivacy" "$project/project.pbxproj"
echo "应用入口 https://$site_host/"
