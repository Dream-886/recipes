import SwiftUI
import UIKit
import Photos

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

struct ShareView: View {
    @EnvironmentObject private var auth: AuthStore

    @State private var mine: [Recipe] = []
    @State private var loading = true
    @State private var shareItems: [Any] = []
    @State private var showShareSheet = false
    @State private var toastText = ""
    @State private var saving = false

    private var theme: ShareStyleTheme {
        ShareStyleTheme.theme(id: auth.shareStyle)
    }

    private var displayName: String {
        auth.user?.displayName ?? "灼记用户"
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

    var body: some View {
        ZStack {
            theme.background.ignoresSafeArea()
            ScrollView {
                VStack(spacing: 18) {
                    previewCard
                    actions
                }
                .padding(16)
                .padding(.bottom, 24)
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
                        .padding(.bottom, 30)
                }
                .transition(.opacity)
            }
        }
        .navigationTitle("分享给朋友")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(theme.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await load()
        }
        .sheet(isPresented: $showShareSheet) {
            ActivityView(items: shareItems)
        }
    }

    private var previewCard: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 12) {
                Image("Logo")
                    .resizable()
                    .frame(width: 52, height: 52)
                    .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text("灼记")
                        .font(.system(size: 26, weight: .bold, design: .serif))
                        .foregroundStyle(theme.ink)
                    Text("百味配方\n一同共享")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(theme.ink.opacity(0.62))
                        .lineSpacing(3)
                }
                Spacer()
                Text("INVITE\nNO.\(auth.stats?.mine ?? mine.count)")
                    .font(.system(size: 9, weight: .medium, design: .monospaced))
                    .foregroundStyle(theme.ink.opacity(0.5))
                    .multilineTextAlignment(.trailing)
            }

            Text("把菜谱，交给 AI。")
                .font(.system(size: 25, weight: .bold, design: .serif))
                .foregroundStyle(theme.ink)
                .fixedSize(horizontal: false, vertical: true)

            if !covers.isEmpty {
                HStack(spacing: 8) {
                    ForEach(Array(covers.prefix(3).enumerated()), id: \.offset) { _, cover in
                        RecipePhoto(id: cover, thumb: true, title: displayName)
                            .frame(maxWidth: .infinity)
                            .frame(height: 112)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
            }

            VStack(spacing: 8) {
                capabilityRow(icon: "camera.viewfinder", title: "AI 识别菜谱", detail: "拍配方卡、菜单或成品，自动整理成菜谱")
                capabilityRow(icon: "flask", title: "AI 反推配方", detail: "拍瓶身配料表，反向推理出完整料汁配方")
                capabilityRow(icon: "square.and.arrow.up", title: "共享配方", detail: "朋友打开就能一起看、一起做")
            }

            HStack(spacing: 8) {
                Circle()
                    .fill(theme.accent.opacity(0.18))
                    .frame(width: 26, height: 26)
                    .overlay {
                        Text(String(displayName.prefix(1)))
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(theme.accent)
                    }
                Text("\(displayName) 邀请你 · \(auth.stats?.mine ?? mine.count) 道菜谱")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(theme.ink.opacity(0.72))
                Spacer()
            }
        }
        .padding(20)
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .stroke(theme.ink.opacity(0.08), lineWidth: 1)
        )
    }

    private func capabilityRow(icon: String, title: String, detail: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(theme.accent)
                .frame(width: 30, height: 30)
                .background(theme.accent.opacity(theme.dark ? 0.18 : 0.1))
                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(theme.ink)
                Text(detail)
                    .font(.system(size: 11))
                    .foregroundStyle(theme.ink.opacity(0.62))
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
        }
    }

    private var actions: some View {
        VStack(spacing: 10) {
            Button {
                send()
            } label: {
                Text("发送给朋友")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(theme.dark ? Color(hex: "1A120C") : .white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 50)
                    .background(theme.accent)
                    .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
            }
            HStack(spacing: 10) {
                Button {
                    saveImage()
                } label: {
                    Text(saving ? "生成中…" : "保存邀请图")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(theme.ink)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .stroke(theme.ink.opacity(0.16), lineWidth: 1)
                        )
                }
                .disabled(saving)
                Button {
                    UIPasteboard.general.string = "https://app.aiyz.cloud/"
                    showToast("链接已复制，发给朋友就行")
                } label: {
                    Text("复制链接")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(theme.ink)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .stroke(theme.ink.opacity(0.16), lineWidth: 1)
                        )
                }
            }
        }
    }

    private func load() async {
        if let res: RecipesResponse = try? await APIClient.shared.get("/api/recipes") {
            let myId = auth.user?.id ?? ""
            mine = res.recipes.filter { $0.authorId == myId }
        }
        loading = false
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

    private func send() {
        let text = "百味配方，一同共享｜\(displayName) 邀请你一起记菜谱 https://app.aiyz.cloud/"
        if let image = inviteImage() {
            shareItems = [image, text]
        } else {
            shareItems = [text]
        }
        showShareSheet = true
    }

    private func saveImage() {
        if saving { return }
        saving = true
        guard let image = inviteImage() else {
            saving = false
            showToast("生成失败，可以截屏保存")
            return
        }
        UIImageWriteToSavedPhotosAlbum(image, nil, nil, nil)
        saving = false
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
