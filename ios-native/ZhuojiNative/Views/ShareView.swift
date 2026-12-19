import SwiftUI
import UIKit
import WebKit

struct ShareStyleTheme: Identifiable {
    let id: String
    let label: String
    let background: Color
    let ink: Color
    let card: Color
    let accent: Color
    let dark: Bool

    static let all: [ShareStyleTheme] = [
        ShareStyleTheme(id: "j", label: "暖纸三卡", background: Color(hex: "F8F2E7"), ink: Color(hex: "2B211B"), card: Color(hex: "FFFDF9"), accent: Color(hex: "B35A36"), dark: false),
        ShareStyleTheme(id: "k", label: "雾紫玻璃", background: Color(hex: "E9ECF8"), ink: Color(hex: "2B2A45"), card: Color(hex: "FFFFFF"), accent: Color(hex: "FF6B1A"), dark: false),
        ShareStyleTheme(id: "l", label: "AI 终端", background: Color(hex: "0C1014"), ink: Color(hex: "E8F0E8"), card: Color(hex: "162024"), accent: Color(hex: "D9F55C"), dark: true),
        ShareStyleTheme(id: "m", label: "灼记日报", background: Color(hex: "F5F1E7"), ink: Color(hex: "15130F"), card: Color(hex: "FFFDF8"), accent: Color(hex: "15130F"), dark: false),
        ShareStyleTheme(id: "n", label: "涂鸦贴纸", background: Color(hex: "FFF6E5"), ink: Color(hex: "1B1712"), card: Color(hex: "FFFFFF"), accent: Color(hex: "FF6B1A"), dark: false),
        ShareStyleTheme(id: "o", label: "三张明信片", background: Color(hex: "EEE6D9"), ink: Color(hex: "2A2219"), card: Color(hex: "FFFDF8"), accent: Color(hex: "2A2219"), dark: false),
        ShareStyleTheme(id: "p", label: "全屏美食", background: Color(hex: "1A120C"), ink: Color(hex: "FFFFFF"), card: Color(hex: "2E231B"), accent: Color(hex: "E8B48C"), dark: true),
        ShareStyleTheme(id: "q", label: "色块三栏", background: Color(hex: "F8F4EC"), ink: Color(hex: "1D1813"), card: Color(hex: "FFFDF9"), accent: Color(hex: "E85A22"), dark: false),
        ShareStyleTheme(id: "r", label: "森系便签", background: Color(hex: "E2E9DC"), ink: Color(hex: "263025"), card: Color(hex: "F7EDCF"), accent: Color(hex: "2F4A35"), dark: false),
        ShareStyleTheme(id: "s", label: "居中留白", background: Color(hex: "F7F3EC"), ink: Color(hex: "1F1A15"), card: Color(hex: "FFFDF9"), accent: Color(hex: "1F1A15"), dark: false),
    ]

    static func theme(id: String) -> ShareStyleTheme {
        all.first(where: { $0.id == id }) ?? all[0]
    }
}

/// 分享给朋友：直接复用网页版 10 套模板 HTML/CSS 渲染，做到 1:1；按钮通过原生桥接走系统分享 / 保存图片 / 复制链接。
struct ShareView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.dismiss) private var dismiss

    @State private var html = ""
    @State private var mine: [Recipe] = []
    @State private var shareItems: [Any] = []
    @State private var showShareSheet = false
    @State private var toastText = ""

    private var theme: ShareStyleTheme {
        ShareStyleTheme.theme(id: auth.shareStyle)
    }

    private var displayName: String {
        auth.user?.displayName ?? "灼记用户"
    }

    var body: some View {
        ZStack {
            Color.white.ignoresSafeArea()
            if html.isEmpty {
                ProgressView().tint(Theme.accent)
            } else {
                ShareTemplateWebView(html: html) { act in
                    handle(act)
                }
                .ignoresSafeArea(edges: .bottom)
            }
            if !toastText.isEmpty {
                VStack {
                    Spacer()
                    Text(toastText)
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 16)
                        .frame(height: 38)
                        .background(Color.black.opacity(0.75))
                        .clipShape(Capsule())
                        .padding(.bottom, 34)
                }
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $showShareSheet) {
            ActivityView(items: shareItems)
        }
        .task {
            await load()
        }
    }

    private func handle(_ act: String) {
        switch act {
        case "back":
            dismiss()
        case "share":
            let text = "百味配方，一同共享｜\(displayName) 邀请你一起记菜谱 https://app.aiyz.cloud/"
            if let image = inviteImage() {
                shareItems = [image, text]
            } else {
                shareItems = [text]
            }
            showShareSheet = true
        case "save":
            saveImage()
        case "copy":
            UIPasteboard.general.string = "https://app.aiyz.cloud/"
            showToast("链接已复制，发给朋友就行")
        default:
            break
        }
    }

    private func load() async {
        if let res: RecipesResponse = try? await APIClient.shared.get("/api/recipes") {
            let myId = auth.user?.id ?? ""
            mine = res.recipes.filter { $0.authorId == myId }
        }
        html = buildHTML()
    }

    private var covers: [String] {
        var list: [String] = []
        for recipe in mine {
            if let cover = recipe.coverId, !cover.isEmpty {
                list.append(cover)
                if list.count >= 3 { break }
            }
        }
        return list
    }

    private func buildHTML() -> String {
        guard let templatesURL = Bundle.main.url(forResource: "shareTemplates", withExtension: "json"),
              let cssURL = Bundle.main.url(forResource: "sharePages", withExtension: "css"),
              let templatesData = try? Data(contentsOf: templatesURL),
              let templates = try? JSONSerialization.jsonObject(with: templatesData) as? [String: String],
              let css = try? String(contentsOf: cssURL, encoding: .utf8) else {
            return ""
        }
        let style = auth.shareStyle
        let template = templates[style] ?? templates["j"] ?? ""
        let classMap = ["j": "dj", "k": "dk", "l": "dl", "m": "dm", "n": "dn", "o": "do", "p": "dp", "q": "dq", "r": "dr", "s": "ds"]
        let pageClass = classMap[style] ?? "dj"

        let name = escapeHTML(displayName)
        let initial = String(displayName.prefix(1))
        let avatarHTML: String
        if let raw = auth.user?.avatar, !raw.isEmpty, let url = APIClient.shared.avatarURL(raw) {
            avatarHTML = "<span class=\"avatar\"><img src=\"\(escapeHTML(url.absoluteString))\" alt=\"\"></span>"
        } else {
            avatarHTML = "<span class=\"avatar\">\(escapeHTML(initial))</span>"
        }
        let coverList = covers
        let c0 = coverList.count > 0 ? escapeHTML(coverList[0]) : placeholderCover(0)
        let c1 = coverList.count > 1 ? escapeHTML(coverList[1]) : placeholderCover(1)
        let c2 = coverList.count > 2 ? escapeHTML(coverList[2]) : placeholderCover(2)
        let mineCount = auth.stats?.mine ?? mine.count
        let points = auth.user?.points ?? 0
        let level = auth.user?.levelName ?? "家常"
        let map: [String: String] = [
            "name": name,
            "NAMEUP": name.uppercased(),
            "mine": String(mineCount),
            "points": String(points),
            "level": escapeHTML(level),
            "avatar": avatarHTML,
            "c0": c0,
            "c1": c1,
            "c2": c2,
        ]
        var bodyHTML = template
        for (key, value) in map {
            bodyHTML = bodyHTML.replacingOccurrences(of: "{{\(key)}}", with: value)
        }

        let script = """
        document.addEventListener('click', function (event) {
          var target = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
          if (!target) return;
          event.preventDefault();
          event.stopPropagation();
          var act = target.getAttribute('data-act');
          if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.zhuoji) {
            window.webkit.messageHandlers.zhuoji.postMessage(act);
          }
        }, true);
        """
        return """
        <!doctype html>
        <html lang="zh-CN">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover">
        <style>
        :root{--serif:"Songti SC","Noto Serif SC",Georgia,serif;--mono:ui-monospace,Menlo,monospace;--app-safe-top:0px;--app-safe-bottom:0px;}
        html,body{margin:0;padding:0;height:100%;background:#fff;overflow:hidden;}
        \(css)
        </style>
        </head>
        <body>
        <div class="share-page \(pageClass)"><div class="screen">\(bodyHTML)</div></div>
        <script>\(script)</script>
        </body>
        </html>
        """
    }

    private func escapeHTML(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    private func placeholderCover(_ index: Int) -> String {
        let palettes = [
            ("#f1e6d3", "#c08a5a", "灼"),
            ("#e9e2d6", "#9d7f63", "记"),
            ("#f4ead9", "#b36a44", "味"),
        ]
        let item = palettes[index % palettes.count]
        let svg = """
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="\(item.0)"/><circle cx="300" cy="300" r="150" fill="none" stroke="\(item.1)" stroke-opacity=".3" stroke-width="2"/><text x="300" y="356" font-family="Songti SC,Noto Serif SC,serif" font-size="150" font-weight="700" text-anchor="middle" fill="\(item.1)" fill-opacity=".62">\(item.2)</text></svg>
        """
        let encoded = svg.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        return "data:image/svg+xml;charset=utf-8,\(encoded)"
    }

    private func inviteImage() -> UIImage? {
        let view = InviteCardView(
            name: displayName,
            mine: auth.stats?.mine ?? mine.count,
            points: auth.user?.points ?? 0,
            level: auth.user?.levelName ?? "家常",
            theme: theme
        )
        let renderer = ImageRenderer(content: view)
        renderer.scale = 3
        return renderer.uiImage
    }

    private func saveImage() {
        guard let image = inviteImage() else {
            showToast("生成失败，可以截屏保存")
            return
        }
        UIImageWriteToSavedPhotosAlbum(image, nil, nil, nil)
        showToast("邀请图已保存到相册")
    }

    private func showToast(_ text: String) {
        withAnimation { toastText = text }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
            withAnimation {
                if toastText == text { toastText = "" }
            }
        }
    }
}

struct ShareTemplateWebView: UIViewRepresentable {
    let html: String
    let onAction: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onAction: onAction)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "zhuoji")
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .white
        webView.scrollView.backgroundColor = .white
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.loadHTMLString(html, baseURL: URL(string: "https://app.aiyz.cloud/"))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.onAction = onAction
    }

    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "zhuoji")
    }

    final class Coordinator: NSObject, WKScriptMessageHandler {
        var onAction: (String) -> Void

        init(onAction: @escaping (String) -> Void) {
            self.onAction = onAction
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "zhuoji", let act = message.body as? String else { return }
            DispatchQueue.main.async { [weak self] in
                self?.onAction(act)
            }
        }
    }
}

private struct InviteCardView: View {
    let name: String
    let mine: Int
    let points: Int
    let level: String
    let theme: ShareStyleTheme

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            HStack(spacing: 14) {
                Image("Logo")
                    .resizable()
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                VStack(alignment: .leading, spacing: 4) {
                    Text("灼记")
                        .font(.system(size: 34, weight: .bold, design: .serif))
                        .foregroundStyle(theme.ink)
                    Text("百味配方\n一同共享")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(theme.ink.opacity(0.64))
                        .lineSpacing(4)
                }
                Spacer()
            }

            Text("把菜谱，交给 AI。")
                .font(.system(size: 28, weight: .bold, design: .serif))
                .foregroundStyle(theme.ink)

            VStack(alignment: .leading, spacing: 14) {
                inviteCapability("AI 识别菜谱", "拍配方卡、菜单或成品，自动整理成菜谱")
                inviteCapability("AI 反推配方", "拍瓶身配料表，反向推理出完整料汁配方")
                inviteCapability("共享配方", "朋友打开就能一起看、一起做")
            }

            Rectangle()
                .fill(theme.ink.opacity(0.14))
                .frame(height: 1)

            VStack(alignment: .leading, spacing: 6) {
                Text("\(name) 邀请你一起记菜谱")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(theme.ink)
                Text("\(mine) 道菜谱 · \(points) 积分 · \(level)")
                    .font(.system(size: 13))
                    .foregroundStyle(theme.ink.opacity(0.62))
                Text("app.aiyz.cloud")
                    .font(.system(size: 12, weight: .medium, design: .monospaced))
                    .foregroundStyle(theme.accent)
                    .padding(.top, 4)
            }
        }
        .padding(28)
        .frame(width: 390, alignment: .leading)
        .background(theme.card)
    }

    private func inviteCapability(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(theme.ink)
            Text(detail)
                .font(.system(size: 12))
                .foregroundStyle(theme.ink.opacity(0.64))
                .lineLimit(2)
        }
    }
}

struct ActivityView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
