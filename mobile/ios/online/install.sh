#!/bin/bash
set -euo pipefail
usage() {
    cat <<'HELP'
用法
  bash mobile/ios/online/install.sh --team TEAM_ID --device UDID [--bundle-id 应用标识] [--validate-only]

请指定本人开发团队和已在 Xcode 配对的设备。命令使用本机已有开发资料自动签名、安装并启动联网版。
--validate-only 只检查参数，不查找设备、读取签名资料、编译或安装。
HELP
}
if [[ $# -eq 0 || "$1" == --help || "$1" == -h ]]; then usage; exit 0; fi
source "$(dirname "$0")/settings.sh"
team=""
device=""
check_only=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --team|--device|--bundle-id)
            [[ $# -ge 2 ]] || { usage >&2; exit 2; }
            case "$1" in
                --team) team="$2" ;;
                --device) device="$2" ;;
                --bundle-id) app_id="$2" ;;
            esac
            shift 2
            ;;
        --validate-only) check_only=1; shift ;;
        *) usage >&2; exit 2 ;;
    esac
done
[[ "$team" =~ ^[A-Z0-9]{10}$ ]] || { echo '请提供 10 位开发团队 ID。' >&2; exit 2; }
[[ "$device" =~ ^([0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}|[0-9A-Fa-f]{40})$ ]] || {
    echo '请提供 Xcode 中目标 iPhone 或 iPad 的设备 UDID。' >&2
    exit 2
}
validate_online_id "$app_id" || { echo '请提供有效的联网应用标识，不能覆盖离线版。' >&2; exit 2; }
if [[ "$check_only" -eq 1 ]]; then
    echo "参数格式通过。应用标识 ${app_id}，商城入口 https://$site_host/。未访问设备或签名资料。"
    exit 0
fi

if ! xcodebuild -version || ! xcrun --find devicectl >/dev/null; then
    echo '请在 Mac 上安装完整 Xcode，并在 Xcode 设置中选择对应的命令行工具。' >&2
    exit 1
fi
bash "$online/prepare.sh"
# Explicit device only. Do not register devices, create certificates or contact the provisioning portal.
derived="$output/DeviceDerivedData"
if ! xcodebuild -project "$project" -scheme LongshangOnline -configuration Debug \
    -sdk iphoneos -destination "platform=iOS,id=$device" -derivedDataPath "$derived" \
    "LONGSHANG_SITE_HOST=$site_host" "LONGSHANG_APPLICATION_ID=$app_id" \
    "DEVELOPMENT_TEAM=$team" CODE_SIGN_STYLE=Automatic build; then
    echo '构建未完成。请在 Xcode 检查开发团队、应用标识、开发证书、描述文件与设备配对。' >&2
    exit 1
fi
app="$derived/Build/Products/Debug-iphoneos/LongshangOnline.app"
verify_online_app "$app"
codesign --verify --strict "$app"
signed_team="$(codesign -dvv "$app" 2>&1 | sed -n 's/^TeamIdentifier=//p')"
[[ "$signed_team" == "$team" && -s "$app/embedded.mobileprovision" ]] || {
    echo '签名团队或描述文件不符合条件，未安装应用。' >&2
    exit 1
}
xcrun devicectl device install app --device "$device" "$app"
xcrun devicectl device process launch --device "$device" "$app_id"
echo "已请求在指定设备上启动陇上鲜集。请在商城网页中确认登录和订单。"
