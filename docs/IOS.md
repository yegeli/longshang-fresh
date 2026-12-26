# 陇上鲜集 iOS 预览

此版本面向 iOS / iPadOS 16 及以上，应用标识为 `cn.longshang.fresh`。Swift 工程使用系统 WebKit 显示随应用打包的离线商城。商品、价格、运费和订单均为模拟数据，应用不发起付款，不需要登录，也不与微信云开发或其他设备同步。

## 怎么打开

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

## 从源码运行

需要完整 Xcode、已安装的 iOS Simulator 运行时，以及 Node.js 22.13 或更新版本。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash mobile/ios/prepare.sh
open mobile/ios/LongshangFresh.xcodeproj
```

工程不依赖 CocoaPods 或 XcodeGen。每次修改网页或图标后重新运行准备命令。选中 `LongshangFresh` 方案和目标模拟器，按 ⌘R 运行。

真机调试需在 Xcode 的 Signing & Capabilities 里选择自己的开发团队并配置可用的 Bundle Identifier，然后选择已配对的设备运行。分发需要适用的证书和描述文件，使用 Product → Archive 生成签名归档。请将签名资料保留在受控环境。此流程不提交 App Store 或 TestFlight。

## 生成预览包与测试

```sh
bash mobile/ios/build.sh
bash mobile/ios/verify.sh
```

构建脚本会重新生成网页，检查两套应用的架构、资源和标识，并在 `qa/ios/exports/` 写入上表的 ZIP、IPA 和校验清单。验证脚本从已安装的运行时中优先选用当前 Xcode SDK 对应的 iPhone，创建临时模拟器，安装导出的模拟器包并截取启动页。结束时只删除本次创建的模拟器。

随后，独立的 XCTest 宿主在模拟器的 WKWebView 内执行 DOM 点击，检查本机二进制素材读写、特产馆商品图片加载、杂粮分类、会宁黄小米、保留筛选条件的返回、规格切换、收藏、购物车、结算、下单、刷新后的记录和系统分享面板。测试代码不进入交付包，也不会发送分享内容。结果、截图和 Xcode 测试归档保存在 `qa/ios/report/`。模拟器验证无法替代真机对相机、相册、手势、键盘、不同屏幕和系统分享目标的验收。

也可以手动运行 [iOS preview 工作流](../.github/workflows/ios-preview.yml)。默认使用 `macos-26`。复测较早的 Xcode 与 iOS 模拟器时，Apple 芯片选 `macos-15`，Intel 芯片选 `macos-15-intel`。两种环境均构建双架构模拟器包，再在各自的主机架构上启动并测试。产物 `longshang-ios` 包含两个应用包和校验清单，`longshang-ios-tests` 包含模拟器截图与测试结果。请核对工作流最终状态和报告，失败时也可能保留已生成的文件供排查。

## 离线与隐私

- 买家和管理页面都由应用内的 `longshang://store` 协议提供，浏览资料、模拟订单和本机素材使用 WebKit 持久存储。删除应用可能清除这些数据，请勿录入真实顾客资料。
- 内容策略限制脚本和媒体来源。应用内只允许打开已打包的买家和管理页面，素材许可记录使用系统文本视图展示。手动点击外部 HTTPS 链接后需再次确认才会交给浏览器。
- 左边缘向右滑动或执行 VoiceOver 退出手势可以返回。商品分享通过系统分享面板完成，需自行选择去向。后台文件输入框沿用 iOS 的系统选择器，拍照或录制视频时才会请求相应权限。
