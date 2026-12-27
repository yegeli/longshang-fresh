#!/bin/bash
# Shared by the release, simulator and explicit physical-device commands.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
online="mobile/ios/online"
output="$PWD/qa/ios-online"
project="$online/LongshangOnline.xcodeproj"
configured_host="$(awk '$1 == "LONGSHANG_SITE_HOST" { print $3 }' "$online/Store.xcconfig")"
site_host="${LONGSHANG_SITE_HOST-$configured_host}"
app_id="$(awk '$1 == "LONGSHANG_APPLICATION_ID" { print $3 }' "$online/Store.xcconfig")"

validate_site_host() {
    local LC_ALL=C host="$1" label
    [[ ${#host} -le 253 && "$host" == *.* && "$host" != *.localhost &&
       "$host" =~ ^[a-z0-9.-]+$ && "${host##*.}" =~ ^[a-z]{2,63}$ ]] || return 1
    local -a labels
    IFS=. read -r -a labels <<< "$host"
    for label in "${labels[@]}"; do
        [[ -n "$label" && ${#label} -le 63 && "$label" != -* && "$label" != *- ]] || return 1
    done
}

validate_online_id() {
    local LC_ALL=C
    [[ ${#1} -le 255 && "$1" =~ ^[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9][A-Za-z0-9-]*)+$ &&
       "$1" != cn.longshang.fresh ]]
}

verify_online_app() {
    local app="$1"
    [[ "$(/usr/libexec/PlistBuddy -c 'Print :LongshangSiteHost' "$app/Info.plist")" == "$site_host" ]]
    [[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" == "$app_id" ]]
    [[ -x "$app/LongshangOnline" && -s "$app/Assets.car" && -s "$app/PrivacyInfo.xcprivacy" ]]
    [[ ! -e "$app/web" && ! -e "$app/PlugIns/LongshangOnlineTests.xctest" ]]
    [[ -z "$(find "$app" -type f \( -name '*.js' -o -name '*.html' -o -name '.dev.vars*' -o -name '*.pem' \) -print -quit)" ]]
}

validate_site_host "$site_host" || { echo 'LONGSHANG_SITE_HOST 必须为小写域名，不含协议、端口、路径或账户信息。' >&2; exit 2; }
validate_online_id "$app_id" || { echo '请为联网应用配置独立的 Bundle Identifier。' >&2; exit 2; }
