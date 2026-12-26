# 陇上鲜集 Android 预览

`longshang-fresh-android-debug.apk` 可在 Android 8.0 及以上的设备上安装。应用包名为 `cn.longshang.fresh`，版本为 2.0.0。请保持 Android System WebView 或 Chrome 为较新版本。网页组件缺失或不支持所需功能时，应用会提醒更新。

此版本为开发调试包，使用 Android 调试签名，未上架应用商店。应用内的商品、运费和订单均为模拟数据，不收款、不产生真实配送。应用和其他设备、微信小程序、托管网站各自保留独立记录。

## 安装与试用

将 APK 复制到测试设备后，用系统文件管理器打开并完成安装。已配置 Android 开发工具的电脑也可以对指定测试设备执行下列命令，把 `emulator-5554` 替换为实际序列号。

```sh
adb -s emulator-5554 install -r qa/android/longshang-fresh-android-debug.apk
adb -s emulator-5554 shell am start -n cn.longshang.fresh/.MainActivity
```

进入特产馆，按鲜果、杂粮等分类筛选，点开一款商品选择规格，收藏并加入购物车。关闭并重新打开应用，购物车仍应保留当前商品。按店确认后可以提交模拟订单，再从「我的」查看订单记录。不同签名的同包名 APK 无法直接覆盖安装，卸载会清除本机演示数据。

## 从源码构建

准备 Node.js 22.13 或更新版本、JDK 17 或 21、Android SDK Platform 36、Build Tools 35.0.0 和 36.0.0、Platform Tools。设置 `JAVA_HOME` 和 `ANDROID_HOME` 并把 `adb` 加入 PATH。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash mobile/android/build.sh
```

构建脚本会从网页源码重新打包离线商城，使用 Gradle Wrapper 8.14.3 和 Android Gradle Plugin 8.13.0 编译应用及测试包。图标由构建任务从 [品牌图标](../mobile/branding/icon.png) 生成。脚本校验 APK 签名、资源对齐、应用标识、权限和离线内容，将 APK、验签结果和 SHA-256 清单写入 `qa/android/`。调试密钥由本地 Android 工具创建，请勿提交密钥或构建产物。

已有同一版本的 `qa/distribution/web/` 时，可用 `bash mobile/android/build.sh --reuse-web` 复用网页输出。若直接使用 Android Studio，先在仓库根目录运行 `node scripts/build-distribution.mjs`，然后打开 [mobile/android](../mobile/android)。修改网页后需重新打包。

## 在模拟器中验证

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

## 离线与隐私

- Android 工程使用原生 Activity 和系统 WebView，离线网页、商品图与管理页面随 APK 一起安装。应用没有申请联网、相机或存储权限，订单、购物车、收藏和本地媒体保存在本应用的数据空间。请勿录入真实顾客资料。
- 只在应用内加载打包内容，限制外部导航和脚本来源。用户点击受支持的素材许可链接时，可交给外部浏览器打开。
- 分享入口打开系统文本分享面板，需自行选择去向。管理后台选图、选视频使用系统文档选择器，按用户选择单个文件，不扫描相册。
- Android 13 起通过系统返回回调交给商城处理弹窗与路由，较早系统使用兼容返回入口。应用为系统栏、刘海和软键盘预留空间。

## 在隔离环境复测

仓库的 [Android preview 工作流](../.github/workflows/android-preview.yml) 支持手动触发。工作流会在 Linux 上构建、验签、比对打包资源，并用全新的 Android 15 模拟器执行上述操作。`longshang-android` 包含安装包与校验记录，`longshang-android-tests` 包含测试截图和日志。调试签名在不同构建环境中可能变化，应用标识相同但签名不同的包无法直接覆盖安装。
