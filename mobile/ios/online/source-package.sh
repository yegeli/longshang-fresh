#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/settings.sh"
bash "$online/prepare.sh"
mkdir -p "$output/exports"
work="$(mktemp -d "$output/source.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
package="$work/LongshangOnline"
# Include only named public sources; never copy devices, signing state or Xcode's per-user settings.
for file in LICENSE mobile/branding/icon.png mobile/ios/select-simulator.mjs \
    "$online/App/AppDelegate.swift" "$online/App/OnlineSite.swift" "$online/App/LandingView.swift" \
    "$online/App/OnlineStoreController.swift" "$online/App/Info.plist" "$online/App/PrivacyInfo.xcprivacy" \
    "$online/Tests/OnlineTests.swift" "$project/project.pbxproj" \
    "$project/xcshareddata/xcschemes/LongshangOnline.xcscheme" \
    "$online/build.sh" "$online/check.sh" "$online/prepare.sh" "$online/settings.sh" \
    "$online/install.sh" "$online/verify.sh" "$online/source-package.sh" \
    qa/ios-online/Assets.xcassets/Contents.json \
    qa/ios-online/Assets.xcassets/AppIcon.appiconset/{Contents.json,icon.png} \
    qa/ios-online/Assets.xcassets/StoreMark.imageset/{Contents.json,mark.png}; do
    mkdir -p "$package/$(dirname "$file")"
    cp "$file" "$package/$file"
done
mkdir -p "$package/docs"
awk '/^## 2.0 离线预览/{exit} {print}' docs/IOS.md | sed "s/$configured_host/$site_host/g" > "$package/docs/IOS.md"
sed "s/^LONGSHANG_SITE_HOST = .*/LONGSHANG_SITE_HOST = $site_host/" "$online/Store.xcconfig" > "$package/$online/Store.xcconfig"
cat > "$package/README.txt" <<NOTE
陇上鲜集 · 联网 iOS 工程
商城入口 https://$site_host/

使用已安装完整 Xcode 的 Mac。只需网页入口时，在 iPhone 的 Safari 打开上述商城，分享菜单中选择“添加到主屏幕”。
安装原生应用时，先连接、配对并解锁目标设备，然后选择一种方式。

1. 双击 mobile/ios/online/LongshangOnline.xcodeproj，选择个人开发团队与可用应用标识，选中目标 iPhone 后按 ⌘R。
2. 已有本机开发签名和描述文件时，在此目录运行以下命令，将示例字段替换为自己的信息。
   bash mobile/ios/online/install.sh --team 本人团队ID --device 设备UDID --bundle-id 本人的联网应用标识

签名资料只保留在开发者自己的 Mac 上，请不要将 Apple 账户、证书或私钥发给他人。详情见 docs/IOS.md。
NOTE
ditto -c -k --keepParent --norsrc "$package" "$output/exports/LongshangOnline-Xcode.zip"
echo "Xcode package ready at $output/exports/LongshangOnline-Xcode.zip"
