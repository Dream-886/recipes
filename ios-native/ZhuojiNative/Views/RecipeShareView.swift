import SwiftUI
import UIKit

/// 分享这道菜：原生生成长图预览 + 分享图片 / 保存到本地 / 复制文字（与网页端分享面板一致）。
struct RecipeShareView: View {
    let recipe: Recipe

    @State private var image: UIImage?
    @State private var busy = true
    @State private var toastText = ""
    @State private var shareItems: [Any] = []
    @State private var showShareSheet = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(spacing: 14) {
                    if let image {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: .infinity)
                            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Theme.line, lineWidth: 1))
                            .shadow(color: Theme.cardShadow, radius: 12, x: 0, y: 6)
                    } else {
                        VStack(spacing: 10) {
                            if busy { ProgressView().tint(Theme.accent) }
                            Text(busy ? "正在生成菜谱长图…" : "图片生成失败，可以用下面的文字方式分享。")
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.muted)
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 320)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    }
                    Button {
                        guard let image else { return }
                        shareItems = [image, recipeShareText(recipe)]
                        showShareSheet = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "square.and.arrow.up")
                            Text("分享图片")
                        }
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .background(image == nil ? Theme.muted.opacity(0.45) : Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(image == nil)
                    HStack(spacing: 10) {
                        Button {
                            guard let image else { return }
                            UIImageWriteToSavedPhotosAlbum(image, nil, nil, nil)
                            showToast("菜谱长图已保存到相册")
                        } label: {
                            Text("保存到本地")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                        .disabled(image == nil)
                        Button {
                            UIPasteboard.general.string = recipeShareText(recipe)
                            showToast("菜谱文字已复制")
                        } label: {
                            Text("复制文字")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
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
                        .padding(.bottom, 34)
                }
            }
        }
        .navigationTitle("分享这道菜")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showShareSheet) {
            ActivityView(items: shareItems)
        }
        .task {
            image = await buildRecipeCardImage(recipe)
            busy = false
        }
    }

    private func showToast(_ text: String) {
        withAnimation { toastText = text }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
            withAnimation { if toastText == text { toastText = "" } }
        }
    }
}

private func recipeShareText(_ recipe: Recipe) -> String {
    var lines: [String] = [recipe.title]
    let meta = [recipe.time.isEmpty ? nil : fmtShareTime(recipe.time), recipe.servings.isEmpty ? nil : recipe.servings, recipe.authorName.isEmpty ? nil : recipe.authorName].compactMap { $0 }.joined(separator: " · ")
    if !meta.isEmpty { lines.append(meta) }
    if !recipe.ingredients.isEmpty {
        lines.append("")
        lines.append("【食材】")
        for item in recipe.ingredients { lines.append("- \(item.name) \(item.amount)".trimmingCharacters(in: .whitespaces)) }
    }
    if !recipe.steps.isEmpty {
        lines.append("")
        lines.append("【做法】")
        for (i, step) in recipe.steps.enumerated() { lines.append("\(i + 1). \(step)") }
    }
    if !recipe.notes.isEmpty {
        lines.append("")
        lines.append("【备注】")
        lines.append(recipe.notes)
    }
    lines.append("")
    lines.append("—— 来自灼记 app.aiyz.cloud")
    return lines.joined(separator: "\n")
}

@MainActor
private func buildRecipeCardImage(_ recipe: Recipe) async -> UIImage? {
    var cover: UIImage?
    if let id = recipe.coverId, let url = APIClient.shared.photoURL(id, thumb: false),
       let (data, _) = try? await URLSession.shared.data(from: url) {
        cover = UIImage(data: data)
    }
    let size = CGSize(width: 1080, height: 1350)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { ctx in
        let c = ctx.cgContext
        UIColor(red: 0.969, green: 0.961, blue: 0.945, alpha: 1).setFill()
        c.fill(CGRect(origin: .zero, size: size))
        var y: CGFloat = 64
        if let cover {
            let rect = CGRect(x: 0, y: 0, width: 1080, height: 430)
            let scale = max(rect.width / cover.size.width, rect.height / cover.size.height)
            let w = cover.size.width * scale, h = cover.size.height * scale
            c.saveGState()
            c.clip(to: rect)
            cover.draw(in: CGRect(x: rect.midX - w / 2, y: rect.midY - h / 2, width: w, height: h))
            c.restoreGState()
            y = 466
        }
        func draw(_ text: String, x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat, font: UIFont, color: UIColor) {
            let p = NSMutableParagraphStyle()
            p.lineSpacing = 6
            p.lineBreakMode = .byWordWrapping
            (text as NSString).draw(in: CGRect(x: x, y: y, width: w, height: h), withAttributes: [.font: font, .foregroundColor: color, .paragraphStyle: p])
        }
        let brandColor = UIColor(red: 0.702, green: 0.353, blue: 0.212, alpha: 1)
        let ink = UIColor(red: 0.17, green: 0.13, blue: 0.11, alpha: 1)
        let muted = UIColor(red: 0.54, green: 0.49, blue: 0.45, alpha: 1)
        draw("灼 记", x: 72, y: y, w: 260, h: 50, font: UIFont.systemFont(ofSize: 34, weight: .bold), color: brandColor)
        draw("百味配方 · 一同共享", x: 250, y: y + 8, w: 500, h: 36, font: UIFont.systemFont(ofSize: 22, weight: .medium), color: muted)
        y += 66
        draw(recipe.title, x: 72, y: y, w: 936, h: 140, font: UIFont.systemFont(ofSize: 54, weight: .bold), color: ink)
        y += 142
        let meta = [recipe.time.isEmpty ? nil : fmtShareTime(recipe.time), recipe.servings.isEmpty ? nil : recipe.servings, recipe.authorName.isEmpty ? nil : recipe.authorName].compactMap { $0 }.joined(separator: " · ")
        if !meta.isEmpty {
            draw(meta, x: 72, y: y, w: 936, h: 40, font: UIFont.systemFont(ofSize: 26, weight: .medium), color: brandColor)
            y += 52
        }
        // 分割线
        UIColor(red: 0.86, green: 0.82, blue: 0.77, alpha: 1).setFill()
        c.fill(CGRect(x: 72, y: y, width: 936, height: 2))
        y += 26
        if !recipe.ingredients.isEmpty {
            draw("食材", x: 72, y: y, w: 300, h: 40, font: UIFont.systemFont(ofSize: 30, weight: .bold), color: ink)
            y += 46
            for item in recipe.ingredients.prefix(6) {
                draw("· \(item.name)", x: 72, y: y, w: 600, h: 36, font: UIFont.systemFont(ofSize: 25), color: ink)
                draw(item.amount, x: 700, y: y, w: 308, h: 36, font: UIFont.systemFont(ofSize: 25), color: muted)
                y += 38
            }
            if recipe.ingredients.count > 6 {
                draw("等共 \(recipe.ingredients.count) 种食材", x: 72, y: y, w: 500, h: 34, font: UIFont.systemFont(ofSize: 22), color: muted)
                y += 38
            }
            y += 16
        }
        if !recipe.steps.isEmpty {
            draw("做法", x: 72, y: y, w: 300, h: 40, font: UIFont.systemFont(ofSize: 30, weight: .bold), color: ink)
            y += 46
            for (i, step) in recipe.steps.prefix(4).enumerated() {
                let remaining = 1260 - y
                if remaining < 60 { break }
                draw("\(i + 1). \(step)", x: 72, y: y, w: 936, h: min(96, remaining), font: UIFont.systemFont(ofSize: 24), color: ink)
                y += 72
            }
        }
        draw("灼记 · app.aiyz.cloud", x: 72, y: 1284, w: 936, h: 38, font: UIFont.systemFont(ofSize: 22, weight: .medium), color: muted)
    }
}

private func fmtShareTime(_ raw: String) -> String {
    let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if t.isEmpty { return "" }
    if t.range(of: "^\\d+(\\.\\d+)?$", options: .regularExpression) != nil { return t + " 分钟" }
    return t
}
