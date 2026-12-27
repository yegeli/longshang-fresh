# 陇上鲜集 Android

| 安装包 | 数据位置 | 适合场景 |
| --- | --- | --- |
| `longshang-fresh-android-release.apk` | 由网站提供，与网页版、联网版 iOS 访问同一后台 | 在手机上使用同一商城账号 |
| `longshang-fresh-android-debug.apk` | 当前应用的本机演示数据 | 离线试用与开发测试 |

两个版本均支持 Android 8.0 及以上，包名和签名独立，可同时安装。若已安装离线版，请从系统应用信息核对版本。联网版为 2.1.0，离线版为 2.0.0。

## 2.1 联网版

[手机安装页](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/install.html#android) · [直接下载 APK](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/downloads/longshang-fresh-2.1.0.apk) · [三端共用后台与发布流程](ONLINE.md)

将正式签名 APK 复制到 Android 手机，使用系统文件管理器打开并按系统提示安装。安装前可对照随包的 `SHA256SUMS` 核对文件。联网版包名为 `cn.longshang.fresh.online`，使用正式密钥签名，可在后续版本沿用同一签名更新。目前以 APK 提供，未上架应用商店。

应用调用设备的默认浏览器访问构建时确定的 HTTPS 商城。使用相同浏览器的普通个人资料时，可沿用原站登录状态。首次访问或会话过期后，请按网站提示登录，在其他设备上使用同一账号查看购物车与订单。不同浏览器、隐私模式或工作资料可能需要重新登录。登录和商家权限都由服务器处理，Android 应用不接收密码或浏览器 Cookie。旧离线版的购物车和订单不会自动上传。

支持的浏览器可通过 [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity/) 展示商城。站点与应用未通过关联验证时，浏览器会保留地址栏，外部登录页同样保留浏览器的安全提示。若设备缺少相应服务，应用会尝试用普通浏览器打开商城。打开失败时可重试、改用浏览器，或复制商城网址。应用只接受桌面启动，忽略调用方带来的目标地址和附加参数，不注册拦截本站链接的深链。

### 从源码签名构建

准备 JDK 17 或 21、Node.js 22.13 或更高版本、Android SDK Platform 36、Build Tools 35.0.0 和 36.0.0、Platform Tools、`unzip` 和 `shasum`。设置 `JAVA_HOME` 与 `ANDROID_HOME`。联网版单独构建，不需要把静态演示网页打进 APK。

在仓库外保管一个仅本人可读写的签名目录，目录权限设为 0700，私有文件设为 0600。目录内的 `release.p12` 为 PKCS12 格式密钥库，密钥别名为 `longshang-online`，密钥与密钥库使用相同口令。`release.pass` 保存单行口令，`origin.txt` 保存商城 HTTPS 源地址。请对密钥和口令做加密备份，后续更新沿用同一密钥并提高 `versionCode`。不要提交或分发该目录。

在仓库根目录执行下列命令，将路径替换为本机实际目录。

```sh
export LONGSHANG_ANDROID_SIGNING_DIR="$HOME/longshang-private/android-online-release"
bash mobile/android/build-online.sh
```

发布到其他正式域名时，可通过 `LONGSHANG_SITE_ORIGIN` 指定新的 HTTPS 源地址以覆盖 `origin.txt`，只允许域名，不含账号、端口、路径、查询参数或片段。只编译未签名包时可运行 `mobile/android/gradlew -p mobile/android :online:assembleRelease -PstoreOrigin=https://shop.example.com`。域名在构建时写入公开资源，请勿输入令牌或凭据。

[构建脚本](../mobile/android/build-online.sh) 检查应用标识、非调试属性、目标站点、关联声明与资源范围，使用 Android SDK [apksigner](https://developer.android.com/tools/apksigner) 签名并校验 APK。输出位于 `qa/online/android/`，其中 `signature.txt` 记录公开证书指纹，`assetlinks.json` 包含对应包名和指纹。

### 站点关联

在商城域名的 `/.well-known/assetlinks.json` 直接提供构建生成的公开关联声明。如已有其他应用声明，请合并保留。该地址需通过 HTTPS 无需登录直接返回 HTTP 200，媒体类型为 `application/json`，不能跳转。更换包名、域名或签名证书后需重新核验。详见 [Android 官方站点关联说明](https://developer.android.com/training/app-links/configure-assetlinks)。

### 联网版复测

使用隔离 Android 模拟器和普通浏览器配置，避免在记录截图时使用真实账号。将下面的端口与序列号替换为专用模拟器的值，在仓库根目录执行。

```sh
export ANDROID_ADB_SERVER_PORT=5293 ANDROID_SERIAL=emulator-5668
online_adb() { adb -P "$ANDROID_ADB_SERVER_PORT" -s "$ANDROID_SERIAL" "$@"; }
online_adb emu avd name
online_adb install -r qa/online/android/longshang-fresh-android-release.apk
online_adb shell am start -W -S -n cn.longshang.fresh.online/.MainActivity \
  -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
  --es url https://ignored.invalid/
```

1. 启动后应只打开构建时配置的商城网址。上面的额外参数不会改变目标。缺少浏览器时应看到启用浏览器的提示。
2. 关闭模拟器网络再启动应用，检查断网提示。恢复网络后点「重新打开商城」，检查商品列表和详情。
3. 按系统返回键回到应用，应可手动选择「继续逛商城」或「在浏览器中打开」，不会循环跳转。
4. 通过同一测试账号，在网页版和 Android 上核对购物车。测试前确认站点已允许该账号访问，完成后移除测试数据。不要把登录凭据、会话或真实订单写进测试日志。

## 2.0 离线预览版

`longshang-fresh-android-debug.apk` 可在 Android 8.0 及以上的设备上安装。应用包名为 `cn.longshang.fresh`，版本为 2.0.0。请保持 Android System WebView 或 Chrome 为较新版本。网页组件缺失或不支持所需功能时，应用会提醒更新。

此版本为开发调试包，使用 Android 调试签名，未上架应用商店。应用内的商品、运费和订单均为模拟数据，不收款、不产生真实配送。应用和其他设备、微信小程序、托管网站各自保留独立记录。

### 安装与试用

将 APK 复制到测试设备后，用系统文件管理器打开并完成安装。已配置 Android 开发工具的电脑也可以对指定测试设备执行下列命令，把 `emulator-5554` 替换为实际序列号。

```sh
adb -s emulator-5554 install -r qa/android/longshang-fresh-android-debug.apk
adb -s emulator-5554 shell am start -n cn.longshang.fresh/.MainActivity
```

进入特产馆，按鲜果、杂粮等分类筛选，点开一款商品选择规格，收藏并加入购物车。关闭并重新打开应用，购物车仍应保留当前商品。按店确认后可以提交模拟订单，再从「我的」查看订单记录。不同签名的同包名 APK 无法直接覆盖安装，卸载会清除本机演示数据。

### 从源码构建

准备 Node.js 22.13 或更新版本、JDK 17 或 21、Android SDK Platform 36、Build Tools 35.0.0 和 36.0.0、Platform Tools。设置 `JAVA_HOME` 和 `ANDROID_HOME` 并把 `adb` 加入 PATH。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash mobile/android/build.sh
```

构建脚本会从网页源码重新打包离线商城，使用 Gradle Wrapper 8.14.3 和 Android Gradle Plugin 8.13.0 编译应用及测试包。图标由构建任务从 [品牌图标](../mobile/branding/icon.png) 生成。脚本校验 APK 签名、资源对齐、应用标识、权限和离线内容，将 APK、验签结果和 SHA-256 清单写入 `qa/android/`。调试密钥由本地 Android 工具创建，请勿提交密钥或构建产物。

已有同一版本的 `qa/distribution/web/` 时，可用 `bash mobile/android/build.sh --reuse-web` 复用网页输出。若直接使用 Android Studio，先在仓库根目录运行 `node scripts/build-distribution.mjs`，然后打开 [mobile/android](../mobile/android)。修改网页后需重新打包。

### 在模拟器中验证

安装 Android Emulator、最新 Command-line Tools 和 Android 15 的默认系统镜像。Apple 芯片选择 `system-images;android-35;default;arm64-v8a`，x86_64 主机选择 `system-images;android-35;default;x86_64`。完成上方构建后运行以下命令，脚本会使用临时目录新建模拟器和独立 adb 服务，结束时清理本次创建的资源。

```sh
bash mobile/android/run-emulator.sh
```

也可以使用已启动的专用测试模拟器，设置其序列号后直接运行测试。

```sh
ANDROID_SERIAL=emulator-5554 bash mobile/android/smoke.sh
```

脚本拒绝在物理设备执行，默认也拒绝覆盖已有的商城演示数据。反复测试时，确认所选模拟器的陇上鲜集数据可以清空，再显式设置 `FRESH_SMOKE_RESET=1`。脚本仅对选定模拟器上的 `cn.longshang.fresh` 清除数据。

测试使用独立的 Android Instrumentation 测试包，在实际 WebView 中定位可见按钮并发送触控事件，覆盖特产馆分类、兰州白兰瓜、图片放大、规格切换、收藏、加购和系统返回。测试会拦截并核对商品分享请求，不会向其他应用发送商品信息。测试分阶段重启应用，核对购物车、模拟下单、清车、收藏和历史订单。截图与日志保存在 `qa/android/smoke/`。测试代码不打入交付 APK。

### 离线与隐私

- Android 工程使用原生 Activity 和系统 WebView，离线网页、商品图与管理页面随 APK 一起安装。应用没有申请联网、相机或存储权限，订单、购物车、收藏和本地媒体保存在本应用的数据空间。请勿录入真实顾客资料。
- 只在应用内加载打包内容，限制外部导航和脚本来源。用户点击受支持的素材许可链接时，可交给外部浏览器打开。
- 分享入口打开系统文本分享面板，需自行选择去向。管理后台选图、选视频使用系统文档选择器，按用户选择单个文件，不扫描相册。
- Android 13 起通过系统返回回调交给商城处理弹窗与路由，较早系统使用兼容返回入口。应用为系统栏、刘海和软键盘预留空间。

### 在隔离环境复测

仓库的 [Android preview 工作流](../.github/workflows/android-preview.yml) 支持手动触发。工作流会在 Linux 上构建、验签、比对打包资源，并用全新的 Android 15 模拟器执行上述操作。`longshang-android` 包含安装包与校验记录，`longshang-android-tests` 包含测试截图和日志。调试签名在不同构建环境中可能变化，应用标识相同但签名不同的包无法直接覆盖安装。
