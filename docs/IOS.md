# 陇上鲜集 iOS

## 2.1 联网版

[打开线上商城](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/) · [我的订单](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/#/orders) · [商家后台](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/admin.html)

这是一套独立的 iPhone 和 iPad 应用工程，最低系统版本为 iOS 16。默认应用标识为 `cn.longshang.fresh.online`，可与下方离线版并存。启动后直接在系统 Safari 浏览界面打开商城，使用网站的登录和授权。买家请使用与 Web 和 Android 相同的账号，商品、库存、订单和商家权限由同一站点提供。客户端不内置商品或订单，不会导入旧版记录，也不增加支付能力。

关闭网页后可以重新登录、查看订单、进入商家后台、复制首页链接或改用系统浏览器。网络失败时可以重试原入口。登录取消时也可以重新打开登录页。应用不会读取网页里的密码、Cookie 或授权结果。换到系统浏览器或主屏幕网页版时，可能需要重新登录；请在商城的“我的”核对当前账号。

### iPhone 上使用

**[安装主屏幕 Web App](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/install.html#ios)**。在 Safari 打开上方商城首页，在“共享”里选择“添加到主屏幕”。如有“作为网页 App 打开”选项，请开启后点“添加”。无需安装 IPA。详见 [Apple 安装说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios) 和[跨端同步指南](https://github.com/yegeli/longshang-fresh/blob/main/docs/ONLINE.md)。

**安装原生应用**。解压 `LongshangOnline-Xcode.zip`，使用装有完整 Xcode 的 Mac。压缩包已带图标。直接从 Git 仓库运行时，先在仓库根目录执行 `bash mobile/ios/online/prepare.sh`。无需安装 npm 依赖。

1. 连接、解锁并信任自己的设备。在 Xcode 中完成配对，按设备提示启用开发者模式。
2. 打开 [LongshangOnline.xcodeproj](../mobile/ios/online/LongshangOnline.xcodeproj)。选中 `LongshangOnline` 目标，在 Signing & Capabilities 中选择本人的开发团队与可用的独立 Bundle Identifier。
3. 选择目标设备，按 ⌘R 进行开发签名、安装和运行。请自行核对 Xcode 提示的签名配置和开发账号变更。

**已有本机开发签名资料时，可用一条命令完成签名、安装和启动**。在解压目录或仓库根目录执行下面的命令，替换团队 ID、设备 UDID 和应用标识。UDID 可在 Xcode 的 Devices and Simulators 中查看。命令行安装需要 Xcode 支持对目标设备运行 `devicectl`。

```sh
bash mobile/ios/online/install.sh --team 本人团队ID --device 目标设备UDID --bundle-id 本人可用的联网应用标识
```

[安装脚本](../mobile/ios/online/install.sh) 只针对明确指定的设备，使用本机已有签名资料。它会核对签名团队、应用标识和商城域名，校验失败时停止安装。加 `--validate-only` 仅检查输入格式，不连接设备或使用签名资料。脚本不注册新设备、不申请证书、不提交商店。若缺少有效开发描述文件，请先在自己的 Xcode 中完成配置。无需向他人提供 Apple ID、证书、私钥或验证码。

### 联网工程和构建产物

默认域名在 [Store.xcconfig](../mobile/ios/online/Store.xcconfig)。如有自有站点，可在构建或安装时传入 `LONGSHANG_SITE_HOST`，只填写小写域名，不含协议、路径、端口或凭据。入口固定为 HTTPS。商城、登录、订单与商家入口均从这个域名构造。

```sh
bash mobile/ios/online/check.sh
bash mobile/ios/online/build.sh
bash mobile/ios/online/verify.sh
```

构建结果位于 `qa/ios-online/exports/`。单独运行 `bash mobile/ios/online/source-package.sh` 也能生成 Xcode 工程包。

| 文件 | 使用方式 |
| --- | --- |
| `LongshangOnline-Xcode.zip` | 已准备好图标的线上工程，用自己的团队签名。 |
| `LongshangOnline-simulator.zip` | 解压后将 `LongshangOnline.app` 拖入 Mac 上已启动的 iOS 模拟器。 |
| `LongshangOnline-unsigned.ipa` | arm64 设备版本，未签名，不能直接安装到 iPhone 或 iPad。 |
| `SHA256SUMS` | 在下载目录执行 `shasum -a 256 -c SHA256SUMS` 校验。 |

[联网版构建工作流](https://github.com/yegeli/longshang-fresh/actions/workflows/ios-online.yml) 仅供手动运行，可选 `macos-26`、`macos-15` 或 `macos-15-intel`。应用包名为 `longshang-ios-online`，测试结果为 `longshang-ios-online-tests`。模拟器验证另需 Node.js 22.13 或更新版本，用于选择本机已安装的运行时。

验证脚本使用新建的临时模拟器安装导出的应用，截图并运行 XCTest。测试覆盖域名校验、页面路由、取消登录和重试的状态变化、系统 Safari 首次加载与关闭后再次打开。结果保存在 `qa/ios-online/report/`。Safari 首次加载成功也可能显示站点访问授权页。测试不会提交账号、写入订单或修改库存，不能据此认定买家登录、商家授权或真机安装已经通过。

### 单独验证主屏幕 Web App

[Safari 安装测试](https://github.com/yegeli/longshang-fresh/actions/workflows/ios-webapp.yml)只在手动发起后运行。使用完整代码仓库时，也可以在装有 Xcode、iOS 18.5 模拟器和 Node.js 的 Mac 上执行 `bash mobile/ios/webapp-test/verify.sh`。该测试独立于原生应用工程。

测试新建一个 iPhone 16 模拟器，在 Safari 中打开公开商城，从共享菜单添加到主屏幕。随后点击“陇上鲜集”图标，核对独立窗口里的商品与 Safari 中载入的名称。脚本不会登录或下单。查阅 `longshang-ios-webapp` 测试附件中的 `summary.txt` 和各步骤截图，确认实际完成了哪些操作。

## 2.0 离线预览

此版本面向 iOS / iPadOS 16 及以上，应用标识为 `cn.longshang.fresh`。Swift 工程使用系统 WebKit 显示随应用打包的离线商城。商品、价格、运费和订单均为模拟数据，应用不发起付款，不需要登录，也不与微信云开发或其他设备同步。

### 怎么打开

| 文件 | 用法 |
| --- | --- |
| `LongshangFresh-simulator.zip` | 在安装了完整 Xcode 和 iOS 模拟器的 Mac 上解压，把 `LongshangFresh.app` 拖进已启动的 Simulator。 |
| `LongshangFresh-unsigned.ipa` | 已为 iPhone 和 iPad 编译的未签名归档。不能直接安装到真机。 |
| [LongshangFresh.xcodeproj](../mobile/ios/LongshangFresh.xcodeproj) | 使用下方准备命令生成离线资源和图标，再由 Xcode 运行、签名或归档。 |

在已启动一台模拟器的 Mac 上，也可以从下载目录运行以下命令。

```sh
ditto -x -k LongshangFresh-simulator.zip preview
xcrun simctl install booted preview/LongshangFresh.app
xcrun simctl launch booted cn.longshang.fresh
```

### 从源码运行

需要完整 Xcode、已安装的 iOS Simulator 运行时，以及 Node.js 22.13 或更新版本。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash mobile/ios/prepare.sh
open mobile/ios/LongshangFresh.xcodeproj
```

工程不依赖 CocoaPods 或 XcodeGen。每次修改网页或图标后重新运行准备命令。选中 `LongshangFresh` 方案和目标模拟器，按 ⌘R 运行。

真机调试需在 Xcode 的 Signing & Capabilities 里选择自己的开发团队并配置可用的 Bundle Identifier，然后选择已配对的设备运行。分发需要适用的证书和描述文件，使用 Product → Archive 生成签名归档。请将签名资料保留在受控环境。此流程不提交 App Store 或 TestFlight。

### 生成预览包与测试

```sh
bash mobile/ios/build.sh
bash mobile/ios/verify.sh
```

构建脚本会重新生成网页，检查两套应用的架构、资源和标识，并在 `qa/ios/exports/` 写入上表的 ZIP、IPA 和校验清单。验证脚本从已安装的运行时中优先选用当前 Xcode SDK 对应的 iPhone，创建临时模拟器，安装导出的模拟器包并截取启动页。结束时只删除本次创建的模拟器。

随后，独立的 XCTest 宿主在模拟器的 WKWebView 内执行 DOM 点击，检查本机二进制素材读写、特产馆商品图片加载、杂粮分类、会宁黄小米、保留筛选条件的返回、规格切换、收藏、购物车、结算、下单、刷新后的记录和系统分享面板。测试代码不进入交付包，也不会发送分享内容。结果、截图和 Xcode 测试归档保存在 `qa/ios/report/`。模拟器验证无法替代真机对相机、相册、手势、键盘、不同屏幕和系统分享目标的验收。

也可以手动运行 [iOS preview 工作流](../.github/workflows/ios-preview.yml)。默认使用 `macos-26`。复测较早的 Xcode 与 iOS 模拟器时，Apple 芯片选 `macos-15`，Intel 芯片选 `macos-15-intel`。两种环境均构建双架构模拟器包，再在各自的主机架构上启动并测试。产物 `longshang-ios` 包含两个应用包和校验清单，`longshang-ios-tests` 包含模拟器截图与测试结果。请核对工作流最终状态和报告，失败时也可能保留已生成的文件供排查。

### 离线与隐私

- 买家和管理页面都由应用内的 `longshang://store` 协议提供，浏览资料、模拟订单和本机素材使用 WebKit 持久存储。删除应用可能清除这些数据，请勿录入真实顾客资料。
- 内容策略限制脚本和媒体来源。应用内只允许打开已打包的买家和管理页面，素材许可记录使用系统文本视图展示。手动点击外部 HTTPS 链接后需再次确认才会交给浏览器。
- 左边缘向右滑动或执行 VoiceOver 退出手势可以返回。商品分享通过系统分享面板完成，需自行选择去向。后台文件输入框沿用 iOS 的系统选择器，拍照或录制视频时才会请求相应权限。
