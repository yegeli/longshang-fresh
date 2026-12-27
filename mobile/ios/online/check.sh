#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/settings.sh"

for file in "$online"/*.sh; do bash -n "$file"; done
plutil -lint "$online/App/Info.plist" "$online/App/PrivacyInfo.xcprivacy" "$project/project.pbxproj"
xmllint --noout "$project/xcshareddata/xcschemes/LongshangOnline.xcscheme"
xcrun swiftc -parse "$online"/App/*.swift "$online"/Tests/*.swift
xcrun swiftc -typecheck "$online/App/OnlineSite.swift"

# Only exercise the CLI's validation mode. No simulator, physical device or account is accessed.
check_args=(--validate-only --team TEAM123456 --device 00008000-1234567890ABCDEF)
bash "$online/install.sh" "${check_args[@]}"
LONGSHANG_SITE_HOST=mall.example.org bash "$online/install.sh" "${check_args[@]}" --bundle-id cn.test.market
reject_input() {
    local status=0
    bash "$online/install.sh" --validate-only "$@" >/dev/null 2>&1 || status=$?
    [[ "$status" == 2 ]] || { echo 'Invalid signing arguments accepted.' >&2; exit 1; }
}
reject_input --team TEAM123456
reject_input --team BAD --device 00008000-1234567890ABCDEF
reject_input --team TEAM123456 --device booted
reject_input "${check_args[@]}" --bundle-id cn.longshang.fresh
reject_input "${check_args[@]}" --bundle-id 'bad.id/foo'
for host in '' localhost 127.0.0.1 'https://shop.example.org/' 'user@shop.example.org' \
    'shop.example.org:443' 'shop.example.org/orders' '.example.org' 'shop..org' 'shop-.org' \
    'shop.example.org?login=1' 'shop.example.org#hash' 'shop.localhost'; do
    LONGSHANG_SITE_HOST="$host" reject_input "${check_args[@]}"
done
echo 'Online project, routing model syntax and installer argument checks passed.'
