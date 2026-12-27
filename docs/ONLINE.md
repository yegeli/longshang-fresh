# 陇上鲜集 2.1 联网版

[打开商城](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/) · [手机安装](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/install.html) · [商家后台](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/admin.html)

## 选择入口

| 使用环境 | 操作 |
| --- | --- |
| 电脑或手机浏览器 | 打开商城即可浏览 6 个品类和 9 个产区的商品。 |
| Android 8.0 及以上 | 在[安装页](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/install.html#android)下载已签名的 APK，核对应用名称和 SHA-256，按手机提示安装。需要可用的系统浏览器。 |
| iPhone 或 iPad | 在 Safari 打开[商城首页](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/)，轻点“共享”，选择“添加到主屏幕”。如果显示“作为网页 App 打开”，请开启后点“添加”。详见 [Apple 说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)。 |
| iOS 原生工程 | [工程及签名说明](IOS.md)提供独立的 Swift 工程。使用开发者签名后可装到已授权设备，当前交付的主屏幕版不需要 Apple 开发者账号。 |

Android 应用包名为 `cn.longshang.fresh.online`。联网版与原离线体验版可以同时保留。网站与应用都需要联网。浏览器有时会要求重新登录，切换设备后请在“我的”核对账号。如果网络返回访问限制，请先在该设备的正式浏览器中直接打开商城，确认网络可访问站点。不要把任何凭据交给第三方。

## 如何检查同步

1. 电脑和手机登录同一个 ChatGPT 账号。在一端将会宁黄小米加入购物车，在另一端切回商城或点“刷新”。核对规格与数量。
2. 在其中一端提交模拟订单。另一端打开[我的订单](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/#/orders)，核对同一单号和库存变化。
3. 已授权的商家可以到[管理后台](https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site/admin.html)查看自己负责的商品、库存和订单。按权限模拟发货，买家再切回手机确认收货或申请售后。
4. 如需验证取消，可以另下一单并在发货前取消。同一批次的未发货订单取消后库存只回补一次。批次变更需要人工核对，避免错误补入新批次。

全程模拟商品、价格、库存、订单、物流与售后，不接入真实付款、寄件或退款。请使用示例地区和资料。提交订单会占用共享的模拟库存。如提交后网络断开，先核对订单列表并使用“确认上次下单结果”，避免重复操作。

## 后台与权限

- 三个入口访问相同 HTTPS 域名下的 `/api/v1`，由同一个 Worker 处理。商品、库存、用户购物资料、订单、售后和权限在同一套 D1 中，商家上传的媒体在 R2 中。
- 浏览目录无需登录。买家仅能查看自己的订单与购物资料。管理员和授权商家由后端按角色、归属和权限校验。登录通过站点的官方入口完成，客户端不保存管理员密钥。
- 回到前台、恢复网络和手动刷新都会重新读取云端。前台空闲时约每 120 秒检查一次，正在编辑时保留输入。价格、状态或库存变化后，下单前须重新核对报价。
- 联网版的 Service Worker 仅在导航断网时显示提示，不缓存登录状态、库存、订单、媒体或 API 响应。断网不会回退到本机示例库存。
- 本次在原站点保留 6 款已有商品及库存，用一次性事务补入 18 款。每款两个规格各增加 20 和 12 份，新增共 576 份。上线核验时合计 767 份，后续以管理后台为准。临时配置已撤销，复用旧凭据返回 404。日常部署不会重置库存。
- [2.0 离线体验版](THREE-PLATFORM.md)的记录仍留在设备上，不自动导入。微信小程序的 CloudBase 部署继续独立运行。

## 构建及验证

```sh
npm ci
npm run check
npm run build
npm ci --prefix tools/browser
(cd tools/browser && npx playwright install chromium webkit)
node tools/browser/verify-cloud.mjs
```

[跨端测试](../tools/browser/verify-cloud.mjs)只连接隔离的本机 Worker、D1 与 R2。管理端、买家、其他账号和匿名请求使用独立测试身份。覆盖原商品保留、重复执行、跨端同账号、最后一份并发抢购、重复提交、取消、批次变化、断网恢复、安装页及缺包提示。结果和截图写到 `qa/online/qa-sync/`，不会向线上提交订单。

发布 Android 下载时，先按 [Android 构建说明](ANDROID.md)生成签名 APK。核对 `public/.well-known/assetlinks.json` 中的包名和公开证书指纹。配置 Android SDK 与 JDK 后执行以下命令。

```sh
npm run prepare:android-download
npm run build
```

准备命令校验 SHA-256、签名、版本、包名、域名、调试标记和资源对齐，成功后把签名 APK 与 `android.json` 放入 `public/downloads/`。这两项只随部署产物分发，Git 中不保存安装包或签名材料。发布前确认 `dist/client/downloads/` 和 `dist/client/.well-known/` 完整。更新时保留签名并提高版本号。更换域名时，需同时更新移动端配置、站点关联、链接和安装二维码。

`npm start` 和 `npm run build:web` 用于本机演示。联网版需使用带服务端、数据库与身份入口的托管构建。请保留现有站点及库的绑定。不要把部署清单、真实数据、密钥或开发者签名材料放入公开仓库。

## 复测已发布的安装包

在安装好 `tools/browser` 依赖和正式版 Chrome 后运行以下检查。

```sh
node tools/browser/verify-hosted.mjs
bash mobile/android/verify-download.sh
```

第一步使用全新、未登录的临时浏览器，检查公开商品、五个受限接口、网页安装条件、域名关联和实际下载。第二步使用 Android SDK 36.0.0 的构建工具核验下载包签名、摘要、应用包名、版本和目标域名。只需要公钥指纹，不需要签名私钥。

[发布版验收工作流](../.github/workflows/online-release.yml)可手动运行。它在全新的 Android 15 AOSP 模拟器上安装经过验证的下载包，再覆盖安装一次，读回设备上的文件摘要并冷启动。只有在系统浏览器界面同时找到商品名称和模拟价格时，才通过浏览器检查。如果系统浏览器出现首次设置、登录提示或网络访问限制，测试会保存屏幕证据并报告未验证，不自动登录或接受协议。
