# 三端本机体验版

本文介绍 2.0 离线体验版。公开商城、Android 签名包和 iPhone 主屏幕版请看 [2.1 联网版](ONLINE.md)。

三端采用同一套商城界面和选购规则。Web 可直接打开已打包的网页。Android 和 iOS 工程把相同网页与图片封装进系统提供的浏览器组件中，同时接入原生分享、系统返回和文件选择。

## 体验入口

| 平台 | 生成文件 | 使用方式 |
| --- | --- | --- |
| Web | `qa/distribution/installable/index.html` | 将完整目录解压到本地，打开首页。后台入口是同目录的 `admin.html`。 |
| Android | `qa/android/longshang-fresh-android-debug.apk` | 在 Android 8 及以上且 WebView 已更新的测试设备安装调试签名包。详见 [Android](ANDROID.md)。 |
| iOS / iPadOS | `qa/ios/exports/LongshangFresh-simulator.zip` | 在装有 Xcode 的 Mac 解压并将 App 拖入 iOS 16 及以上的模拟器。详见 [iOS](IOS.md)。 |
| iPhone / iPad 真机工程 | `mobile/ios/LongshangFresh.xcodeproj` | 准备资源后在 Xcode 配置开发团队和签名。`LongshangFresh-unsigned.ipa` 为设备架构归档，未经签名不能直接安装。 |

应用为本机演示，商品、价格、运费、配送地址和发货均为模拟资料。请使用虚拟信息。应用不主动传输本机订单，也不发起支付、真实发货或退款。清除浏览器站点数据、卸载应用可能丢失本机演示记录。不同浏览器、来源、设备和应用的记录分开保存。本机后台首次打开时，如果订单为空，会创建三笔带标记的后台示例订单。

## 直接打开和添加到主屏幕

- 直接打开解压后的 `index.html` 即可使用，保留同目录的脚本、样式和图片即可。文件方式不注册离线服务。
- 如需从手机访问，把 `qa/distribution/installable/` 的完整内容放在独立的 HTTPS 静态站点目录。请保留相对路径，并确保服务端按 JavaScript 类型返回 `offline-worker.js`，按 `application/manifest+json` 返回 `manifest.webmanifest`。避免与原有的登录站点或其他离线应用共用目录。
- 在支持的浏览器中打开首页并完成首次加载。iPhone 可从 Safari 分享菜单选择“添加到主屏幕”，Android 可使用 Chrome 的安装选项。已缓存时无需网络即可重新打开商城。主屏幕网页与已签名的 iOS 应用分开安装。浏览器清理缓存后需要再次联网加载。
- [离线服务](../mobile/web/offline-worker.js) 仅预存本次构建的公开页面、图片、脚本、样式和清单。它不缓存 API、用户上传内容或其他站点。每版资源按内容生成版本号，更新就绪并关闭旧页面后才切换。已存在其他离线服务时，本应用不会覆盖它。

## 可选的日常食材

| 品类 | 选品举例 | 款数 |
| --- | --- | ---: |
| 时令鲜果 | 景泰苹果、兰州白兰瓜、天水花牛苹果、吐鲁番无核白葡萄 | 6 |
| 干果坚果 | 景泰枸杞、景泰红枣、陇南核桃、吐鲁番葡萄干 | 4 |
| 田间鲜蔬 | 景泰土豆、玉米、洋葱、兰州鲜百合 | 4 |
| 五谷杂粮 | 会宁黄小米、定边荞麦米、红芸豆、海东青稞米 | 4 |
| 厨房调味 | 甘谷辣椒面、陇南花椒、橄榄油 | 3 |
| 风味小食 | 敦煌杏干、兰州甜醅子、百合酥 | 3 |

每款提供两种规格、单价、净含量和储存提示。特产馆底部有 6 个专题和 24 篇选购与搭配指南。9 个产区按商品产地归集，同一示例店铺可以供应不同地方的商品。[商品目录](../public/regional-catalog.js) 和 [图片记录](../public/assets/illustrations.json) 均可追溯。图像为生成示意，不代表实地采收或真实货源。

## 建议体验顺序

1. 首页切换推荐，打开特产馆。用“洋芋”搜索土豆，重置后选“杂粮”，试试产区、价格、排序和只看有货。
2. 打开会宁黄小米，放大图片，切换双袋装，收藏并选择两份加入购物车。返回特产馆时原来的组合筛选会保留。
3. 购物车可合并同店商品。两份双袋装的商品小计为 37.80 元。选择甘肃、陕西示例地址时含运费金额分别为 43.80 元和 47.80 元。其他地区会提示暂不配送。
4. 生成模拟订单，刷新后核对订单明细。到同一来源的管理后台找到订单，填写模拟物流名称和以 `DEMO-` 开头的单号。
5. 买家确认收货后仍可申请售后，支持撤回、查看处理历史。也可以从另一款商品直接下单，在发货前取消。

## 从仓库构建

需要 Node.js 22.13 或更新版本。`npm start` 以本机 HTTP 服务运行源码，默认仅监听 `127.0.0.1:5173`。建议需要买卖两端联动时使用同一 HTTP 来源，部分浏览器会把直接打开的不同文件分隔存储。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:web
npm run check
npm ci --prefix tools/browser --ignore-scripts --no-audit --no-fund
npm run test:browser
```

`npm run build:web` 会先生成 `qa/distribution/web/` 的三端核心资源，再为 `qa/distribution/installable/` 增加主屏幕安装清单与离线服务。只构建移动端资源时可用 `npm run build:distribution`。

[构建脚本](../scripts/build-distribution.mjs) 只复制商城页面、样式、允许的公开素材和许可证。将两个脚本入口各自打包并固定为本机模式。打包版不会探测云端 API。`npm run build` 仍保留给原有云端项目，不能拿其输出替换移动应用资源。

[浏览器检查](../tools/browser/verify.mjs) 优先使用已安装的 Chrome，亦可通过 `CHROME_PATH` 指定浏览器，或在 `tools/browser` 下执行 `npx playwright install chromium`。测试创建隔离的临时用户目录，只连接测试启动的本机服务。测试也直接打开打包后的网页，逐个触控 48 个规格，每款的两种包装分别选择甘肃和陕西，核对价格、运费、订单快照、清车和商家端记录。截图及结果在 `qa/browser/`，逐款金额记录为 `orders.json`，单位是分。

Android 和 iOS 各有独立的编译脚本、手动构建工作流和模拟器测试。生成的安装包、测试报告、签名材料均不纳入源码提交。本机 24 款商品与线上在售目录分开维护。升级本机目录时优先保留原有编辑、下架、草稿和上传的素材，同编号商品不会被覆盖。
