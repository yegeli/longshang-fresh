import SwiftUI

struct LandingView: View {
    enum Action {
        case destination(OnlineSite.Destination)
        case browser, copyAddress, installation
    }

    let site: OnlineSite?
    let visit: StoreVisit
    let perform: (Action) -> Void
    private let green = Color(red: 0.10, green: 0.31, blue: 0.22)

    private var primaryLabel: String {
        switch visit.phase {
        case .unavailable, .browserFailed: return "重试 · " + visit.destination.title
        case .closed where visit.destination == .signIn: return "重新登录"
        case .closed: return "重新打开" + visit.destination.title
        default: return "进入商城"
        }
    }

    private var instruction: String {
        switch visit.phase {
        case .unavailable: return "暂时无法打开网页。请检查网络后重试，或在浏览器中打开。"
        case .browserFailed: return "系统未能打开链接。可以复制下方地址，再粘贴到 Safari 中打开。"
        case .closed where visit.destination == .signIn:
            return "如果刚才取消了登录，可以重新登录。完成登录后，请在网页的“我的”中确认账号。"
        default: return "使用和网页版相同的账号登录，即可查看自己的购物车和订单。"
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                HStack(spacing: 14) {
                    Image("StoreMark")
                        .resizable().scaledToFit().frame(width: 58, height: 58)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("陇上鲜集").font(.title.bold()).foregroundColor(green)
                        Text("西北特产商城").font(.subheadline).foregroundColor(.secondary)
                    }
                }
                .padding(.top, 16)
                if let site {
                    VStack(alignment: .leading, spacing: 15) {
                        Text(instruction).font(.body).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
                        Button { perform(.destination(visit.destination)) } label: {
                            HStack {
                                Text(primaryLabel).fontWeight(.semibold)
                                Spacer()
                                Image(systemName: "arrow.right")
                            }
                            .padding(.horizontal, 18).padding(.vertical, 16)
                            .foregroundColor(.white).background(green, in: RoundedRectangle(cornerRadius: 15))
                        }
                        .accessibilityIdentifier("open-store")
                        Button { perform(.browser) } label: {
                            Label("在系统浏览器中打开", systemImage: "safari")
                                .frame(maxWidth: .infinity, minHeight: 44).foregroundColor(green)
                        }
                        .accessibilityIdentifier("open-browser")
                    }
                    .padding(18)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))

                    VStack(spacing: 0) {
                        if visit.destination != .home {
                            row("回到商城", "bag", "store-home", .destination(.home))
                            Divider()
                        }
                        row("登录账号", "person.crop.circle", "sign-in", .destination(.signIn))
                        Divider()
                        row("我的订单", "shippingbox", "orders", .destination(.orders))
                        Divider()
                        row("商家后台", "building.2", "merchant", .destination(.merchant))
                        Divider()
                        row("如何将网页版添加到主屏幕", "square.and.arrow.up", "install-help", .installation)
                    }
                    .padding(.horizontal, 17)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))

                    VStack(alignment: .leading, spacing: 7) {
                        Text("商家功能需授权。登录和权限由网站验证。")
                            .font(.footnote).foregroundColor(.secondary)
                        Button { perform(.copyAddress) } label: {
                            HStack(spacing: 8) {
                                Image(systemName: "lock.fill")
                                Text(site.host).lineLimit(nil).fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                                Image(systemName: "doc.on.doc")
                            }
                            .font(.caption).foregroundColor(green).frame(minHeight: 44)
                        }
                        .accessibilityLabel("复制商城地址")
                        .accessibilityValue(Text(site.host))
                    }
                    .padding(.horizontal, 4)
                } else {
                    Text("商城地址配置无效，请使用正确配置的联网版。")
                        .font(.headline).foregroundColor(.secondary)
                }
            }
            .buttonStyle(.plain)
            .frame(maxWidth: 520, alignment: .leading)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .background(Color(red: 0.975, green: 0.973, blue: 0.954).ignoresSafeArea())
    }

    private func row(_ title: String, _ symbol: String, _ identifier: String, _ action: Action) -> some View {
        Button { perform(action) } label: {
            HStack(spacing: 12) {
                Image(systemName: symbol).frame(width: 24).foregroundColor(green)
                Text(title).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote).foregroundColor(.secondary)
            }
            .frame(minHeight: 54).contentShape(Rectangle())
        }
        .accessibilityIdentifier(identifier)
    }
}
