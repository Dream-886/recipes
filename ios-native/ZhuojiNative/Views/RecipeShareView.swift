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
                    .buttonStyle(FullHitButtonStyle())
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
                        .buttonStyle(FullHitButtonStyle())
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
                        .buttonStyle(FullHitButtonStyle())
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
    // 与网页端 lib/format.js 的 asText 保持同一套复制文字。
    var lines: [String] = [recipe.title.isEmpty ? "未命名菜谱" : recipe.title]
    let meta = [recipe.servings, recipe.time.isEmpty ? "" : fmtShareTime(recipe.time)].filter { !$0.isEmpty }.joined(separator: " · ")
    if !meta.isEmpty { lines.append(meta) }
    let ingredients = recipe.ingredients.filter { !$0.name.isEmpty }
    if !ingredients.isEmpty {
        lines.append("")
        lines.append("【食材】")
        for item in ingredients {
            lines.append(item.amount.isEmpty ? item.name : "\(item.name) \(item.amount)")
        }
    }
    let steps = recipe.steps.filter { !$0.isEmpty }
    if !steps.isEmpty {
        lines.append("")
        lines.append("【做法】")
        for (i, step) in steps.enumerated() { lines.append("\(i + 1). \(step)") }
    }
    if !recipe.notes.isEmpty {
        lines.append("")
        lines.append("【备注】")
        lines.append(recipe.notes)
    }
    return lines.joined(separator: "\n")
}

// ── 菜谱长图：1:1 对照网页端 lib/share.js 的 renderRecipeImage() ──
// 750 宽、白底、左右 48 留白；右上角暖纸品牌小签（灼记 · 百味配方／一同共享）；
// 标题 + 份量耗时 + 食材（引导线）+ 做法（绿色圆点序号）+ 备注；高度随内容自适应。

private enum ShareCard {
    static let width: CGFloat = 750
    static let padding: CGFloat = 48
    static let contentWidth: CGFloat = width - padding * 2
    static let ink = UIColor(red: 0x11 / 255.0, green: 0x11 / 255.0, blue: 0x11 / 255.0, alpha: 1)
    static let metaGray = UIColor(red: 0x8a / 255.0, green: 0x8a / 255.0, blue: 0x8e / 255.0, alpha: 1)
    static let ingredientInk = UIColor(red: 0x33 / 255.0, green: 0x33 / 255.0, blue: 0x33 / 255.0, alpha: 1)
    static let secondGray = UIColor(red: 0x66 / 255.0, green: 0x66 / 255.0, blue: 0x66 / 255.0, alpha: 1)
    static let stepInk = UIColor(red: 0x22 / 255.0, green: 0x22 / 255.0, blue: 0x22 / 255.0, alpha: 1)
    static let noteGray = UIColor(red: 0x66 / 255.0, green: 0x66 / 255.0, blue: 0x66 / 255.0, alpha: 1)
    static let guideLine = UIColor(red: 0xe5 / 255.0, green: 0xe5 / 255.0, blue: 0xe5 / 255.0, alpha: 1)
    static let stepGreen = UIColor(red: 0x07 / 255.0, green: 0xc1 / 255.0, blue: 0x60 / 255.0, alpha: 1)
    static let brandBg = UIColor(red: 0xf7 / 255.0, green: 0xf5 / 255.0, blue: 0xf1 / 255.0, alpha: 1)
    static let brandBorder = UIColor(red: 0xec / 255.0, green: 0xec / 255.0, blue: 0xec / 255.0, alpha: 1)
    static let titleFont = UIFont.systemFont(ofSize: 46, weight: .bold)
    static let metaFont = UIFont.systemFont(ofSize: 26, weight: .regular)
    static let headingFont = UIFont.systemFont(ofSize: 30, weight: .semibold)
    static let itemFont = UIFont.systemFont(ofSize: 28, weight: .regular)
    static let noteFont = UIFont.systemFont(ofSize: 25, weight: .regular)
    static let titleLine: CGFloat = 46 * 1.4
    static let metaLine: CGFloat = 26 * 1.6
    static let headingLine: CGFloat = 30 * 1.6
    static let itemLine: CGFloat = 28 * 1.75
    static let noteLine: CGFloat = 25 * 1.7
}

private enum ShareBrand {
    static let padTop: CGFloat = 13
    static let padLeft: CGFloat = 14
    static let padRight: CGFloat = 18
    static let gap: CGFloat = 14
    static let logo: CGFloat = 56
    static let logoRadius: CGFloat = 15
    static let nameSize: CGFloat = 34
    static let nameTracking: CGFloat = 5
    static let lineSize: CGFloat = 16
    static let lineTracking: CGFloat = 1.5
    static let lineGap: CGFloat = 5
    static let radius: CGFloat = 20
    static let textH: CGFloat = nameSize * 1.15 + lineGap + lineSize * 1.45 * 2

    static var box: (width: CGFloat, height: CGFloat) {
        let nameFont = UIFont.systemFont(ofSize: nameSize, weight: .heavy)
        let lineFont = UIFont.systemFont(ofSize: lineSize, weight: .regular)
        let nameW = trackedWidth("灼记", font: nameFont, tracking: nameTracking)
        let lineW = max(
            trackedWidth("百味配方", font: lineFont, tracking: lineTracking),
            trackedWidth("一同共享", font: lineFont, tracking: lineTracking)
        )
        let textW = max(nameW, lineW)
        let width = padLeft + logo + gap + textW + padRight
        let height = max(logo, textH) + padTop * 2
        return (width, height)
    }
}

private func shareSerifFont(_ size: CGFloat, weight: UIFont.Weight) -> UIFont {
    if let font = UIFont(name: "STSongti-SC-Bold", size: size) { return font }
    let base = UIFont.systemFont(ofSize: size, weight: weight)
    if let descriptor = base.fontDescriptor.withDesign(.serif) { return UIFont(descriptor: descriptor, size: size) }
    return base
}

private func shareTextWidth(_ text: String, font: UIFont) -> CGFloat {
    (text as NSString).size(withAttributes: [.font: font]).width
}

private func trackedWidth(_ text: String, font: UIFont, tracking: CGFloat) -> CGFloat {
    var total: CGFloat = 0
    var count = 0
    for ch in text {
        total += shareTextWidth(String(ch), font: font)
        count += 1
    }
    if count > 1 { total += tracking * CGFloat(count - 1) }
    return total
}

/// 与网页端 wrapText 完全同规则：英文/数字整词不拆，中文按字断，标点不站行首。
private func shareWrap(_ text: String, maxWidth: CGFloat, font: UIFont) -> [String] {
    if text.isEmpty { return [""] }
    var lines: [String] = []
    var current = ""
    var wordStart = -1
    let wordChars = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,%()-")
    let noLineStart = Set("，。、；：！？）】」』%…")
    func push(_ line: String) {
        if !line.isEmpty { lines.append(line) }
    }
    for ch in text {
        let word = wordChars.contains(ch)
        if word && wordStart < 0 { wordStart = current.count }
        if !word { wordStart = -1 }
        current.append(ch)
        if shareTextWidth(current, font: font) <= maxWidth { continue }
        if word && wordStart > 0 {
            let head = String(current.prefix(wordStart))
            let tail = String(current.dropFirst(wordStart))
            push(head)
            current = tail
            continue
        }
        if let last = current.last, noLineStart.contains(last) {
            push(current)
            current = ""
            continue
        }
        let overflow = String(current.last ?? Character(" "))
        let rest = String(current.dropLast())
        push(rest)
        current = overflow
    }
    push(current)
    return lines.isEmpty ? [""] : lines
}

private enum ShareCardItem {
    case title([String], CGFloat)
    case meta([String], CGFloat)
    case heading(String, CGFloat)
    case ingredient(name: String, amount: String, y: CGFloat)
    case step(index: Int, lines: [String], y: CGFloat)
    case note([String], CGFloat)
}

private func layoutShareCard(_ recipe: Recipe) -> (items: [ShareCardItem], height: CGFloat) {
    var items: [ShareCardItem] = []
    let brand = ShareBrand.box
    var y: CGFloat = 0

    let titleText = recipe.title.isEmpty ? "未命名菜谱" : recipe.title
    let titleLines = shareWrap(titleText, maxWidth: max(120, ShareCard.contentWidth - brand.width - 24), font: ShareCard.titleFont)
    items.append(.title(titleLines, y))
    y += CGFloat(titleLines.count) * ShareCard.titleLine

    let metaText = [recipe.servings, recipe.time.isEmpty ? "" : fmtShareTime(recipe.time)]
        .filter { !$0.isEmpty }
        .joined(separator: " · ")
    if !metaText.isEmpty {
        let lines = shareWrap(metaText, maxWidth: ShareCard.contentWidth, font: ShareCard.metaFont)
        items.append(.meta(lines, y))
        y += CGFloat(lines.count) * ShareCard.metaLine
    }

    let ingredients = recipe.ingredients.filter { !$0.name.isEmpty }
    if !ingredients.isEmpty {
        if y > 0 { y += 26 }
        items.append(.heading("食材", y))
        y += ShareCard.headingLine + 26
        for item in ingredients {
            items.append(.ingredient(name: item.name, amount: item.amount, y: y))
            y += ShareCard.itemLine
        }
    }

    let steps = recipe.steps.filter { !$0.isEmpty }
    if !steps.isEmpty {
        if y > 0 { y += 26 }
        items.append(.heading("做法", y))
        y += ShareCard.headingLine + 26
        for (i, step) in steps.enumerated() {
            let lines = shareWrap(step, maxWidth: ShareCard.contentWidth - 46, font: ShareCard.itemFont)
            items.append(.step(index: i + 1, lines: lines, y: y))
            y += CGFloat(lines.count) * ShareCard.itemLine
        }
    }

    if !recipe.notes.isEmpty {
        if y > 0 { y += 26 }
        items.append(.heading("备注", y))
        y += ShareCard.headingLine + 26
        let lines = shareWrap(recipe.notes, maxWidth: ShareCard.contentWidth, font: ShareCard.noteFont)
        items.append(.note(lines, y))
        y += CGFloat(lines.count) * ShareCard.noteLine
    }

    let height = max(600, ceil(y + ShareCard.padding * 2))
    return (items, height)
}

private func shareDrawText(_ text: String, x: CGFloat, top: CGFloat, font: UIFont, color: UIColor) {
    (text as NSString).draw(
        at: CGPoint(x: x, y: top),
        withAttributes: [.font: font, .foregroundColor: color]
    )
}

private func shareDrawTracked(_ text: String, x: CGFloat, top: CGFloat, font: UIFont, color: UIColor, tracking: CGFloat) {
    var cursor = x
    for ch in text {
        let part = String(ch)
        shareDrawText(part, x: cursor, top: top, font: font, color: color)
        cursor += shareTextWidth(part, font: font) + tracking
    }
}

private func shareDrawBrand(canvasWidth: CGFloat) {
    let box = ShareBrand.box
    let x = canvasWidth - ShareCard.padding - box.width
    let y = ShareCard.padding
    let path = UIBezierPath(roundedRect: CGRect(x: x, y: y, width: box.width, height: box.height), cornerRadius: ShareBrand.radius)
    ShareCard.brandBg.setFill()
    path.fill()
    ShareCard.brandBorder.setStroke()
    path.lineWidth = 1
    path.stroke()

    let logoRect = CGRect(
        x: x + ShareBrand.padLeft,
        y: y + (box.height - ShareBrand.logo) / 2,
        width: ShareBrand.logo,
        height: ShareBrand.logo
    )
    let logoPath = UIBezierPath(roundedRect: logoRect, cornerRadius: ShareBrand.logoRadius)
    ShareCard.ink.setFill()
    logoPath.fill()

    let stampFont = shareSerifFont(34, weight: .bold)
    let stampAttrs: [NSAttributedString.Key: Any] = [.font: stampFont, .foregroundColor: UIColor.white]
    let stamp = "灼" as NSString
    let stampSize = stamp.size(withAttributes: stampAttrs)
    stamp.draw(
        at: CGPoint(x: logoRect.midX - stampSize.width / 2, y: logoRect.midY - stampSize.height / 2 + 1),
        withAttributes: stampAttrs
    )

    let textX = logoRect.maxX + ShareBrand.gap
    var ty = y + (box.height - ShareBrand.textH) / 2
    shareDrawTracked("灼记", x: textX, top: ty, font: UIFont.systemFont(ofSize: ShareBrand.nameSize, weight: .heavy), color: ShareCard.ink, tracking: ShareBrand.nameTracking)
    ty += ShareBrand.nameSize * 1.15 + ShareBrand.lineGap
    let lineFont = UIFont.systemFont(ofSize: ShareBrand.lineSize, weight: .regular)
    shareDrawTracked("百味配方", x: textX, top: ty, font: lineFont, color: ShareCard.metaGray, tracking: ShareBrand.lineTracking)
    ty += ShareBrand.lineSize * 1.45
    shareDrawTracked("一同共享", x: textX, top: ty, font: lineFont, color: ShareCard.metaGray, tracking: ShareBrand.lineTracking)
}

@MainActor
private func buildRecipeCardImage(_ recipe: Recipe) async -> UIImage? {
    let layout = layoutShareCard(recipe)
    let size = CGSize(width: ShareCard.width, height: layout.height)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
        UIColor.white.setFill()
        UIRectFill(CGRect(origin: .zero, size: size))
        shareDrawBrand(canvasWidth: size.width)

        for item in layout.items {
            switch item {
            case .title(let lines, let y):
                for (i, line) in lines.enumerated() {
                    shareDrawText(line, x: ShareCard.padding, top: ShareCard.padding + y + CGFloat(i) * ShareCard.titleLine, font: ShareCard.titleFont, color: ShareCard.ink)
                }
            case .meta(let lines, let y):
                for (i, line) in lines.enumerated() {
                    shareDrawText(line, x: ShareCard.padding, top: ShareCard.padding + y + CGFloat(i) * ShareCard.metaLine, font: ShareCard.metaFont, color: ShareCard.metaGray)
                }
            case .heading(let text, let y):
                shareDrawText(text, x: ShareCard.padding, top: ShareCard.padding + y, font: ShareCard.headingFont, color: ShareCard.ink)
            case .ingredient(let name, let amount, let y):
                let top = ShareCard.padding + y
                shareDrawText(name, x: ShareCard.padding, top: top, font: ShareCard.itemFont, color: ShareCard.ingredientInk)
                let nameW = shareTextWidth(name, font: ShareCard.itemFont)
                let amountW = shareTextWidth(amount, font: ShareCard.itemFont)
                let lineStart = ShareCard.padding + nameW + 16
                let lineEnd = ShareCard.width - ShareCard.padding - amountW - 16
                if lineEnd > lineStart {
                    let linePath = UIBezierPath()
                    let ly = top + 28 * 0.72
                    linePath.move(to: CGPoint(x: lineStart, y: ly))
                    linePath.addLine(to: CGPoint(x: lineEnd, y: ly))
                    ShareCard.guideLine.setStroke()
                    linePath.lineWidth = 1
                    linePath.stroke()
                }
                if !amount.isEmpty {
                    shareDrawText(amount, x: ShareCard.width - ShareCard.padding - amountW, top: top, font: ShareCard.itemFont, color: ShareCard.secondGray)
                }
            case .step(let index, let lines, let y):
                let top = ShareCard.padding + y
                let radius: CGFloat = 15
                let cy = top + 28 * 0.62
                let circle = UIBezierPath(ovalIn: CGRect(x: ShareCard.padding, y: cy - radius, width: radius * 2, height: radius * 2))
                ShareCard.stepGreen.setFill()
                circle.fill()
                let numFont = UIFont.systemFont(ofSize: 16, weight: .semibold)
                let numAttrs: [NSAttributedString.Key: Any] = [.font: numFont, .foregroundColor: UIColor.white]
                let num = String(index) as NSString
                let numSize = num.size(withAttributes: numAttrs)
                num.draw(
                    at: CGPoint(x: ShareCard.padding + radius - numSize.width / 2, y: cy + 1 - numSize.height / 2),
                    withAttributes: numAttrs
                )
                let textLeft = ShareCard.padding + radius * 2 + 16
                for (i, line) in lines.enumerated() {
                    shareDrawText(line, x: textLeft, top: top + CGFloat(i) * ShareCard.itemLine, font: ShareCard.itemFont, color: ShareCard.stepInk)
                }
            case .note(let lines, let y):
                for (i, line) in lines.enumerated() {
                    shareDrawText(line, x: ShareCard.padding, top: ShareCard.padding + y + CGFloat(i) * ShareCard.noteLine, font: ShareCard.noteFont, color: ShareCard.noteGray)
                }
            }
        }
    }
}

private func fmtShareTime(_ raw: String) -> String {
    let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if t.isEmpty { return "" }
    if t.range(of: "^\\d+(\\.\\d+)?$", options: .regularExpression) != nil { return t + " 分钟" }
    return t
}
