import SwiftUI
import PhotosUI
import UIKit

struct ScanView: View {
    @Environment(\.dismiss) private var dismiss

    let onFinish: (RecipeDraft) -> Void

    private enum Mode: String, CaseIterable, Identifiable {
        case photo
        case link
        case formula

        var id: String { rawValue }

        var title: String {
            switch self {
            case .photo: return "拍照识别"
            case .link: return "抖音图文"
            case .formula: return "配料反推"
            }
        }
    }

    private enum FormulaVersion: String, CaseIterable, Identifiable {
        case home
        case factory

        var id: String { rawValue }
        var title: String { self == .home ? "家庭厨房版" : "工厂版" }
    }

    @State private var mode: Mode = .photo

    @State private var photos: [UIImage] = []
    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var formulaPhotos: [UIImage] = []
    @State private var formulaPickerItems: [PhotosPickerItem] = []
    @State private var formulaVersion: FormulaVersion = .home
    @State private var linkText = ""

    @State private var showCamera = false
    @State private var cameraTarget: Mode = .photo

    @State private var running = false
    @State private var runStarted = Date()
    @State private var runLabel = ""
    @State private var progressNote = ""
    @State private var errorText = ""
    @State private var workTask: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.paper.ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        Picker("模式", selection: $mode) {
                            ForEach(Mode.allCases) { item in
                                Text(item.title).tag(item)
                            }
                        }
                        .pickerStyle(.segmented)
                        .disabled(running)
                        .onChange(of: mode) { _ in
                            errorText = ""
                        }

                        switch mode {
                        case .photo:
                            photoModeView
                        case .link:
                            linkModeView
                        case .formula:
                            formulaModeView
                        }

                        if !errorText.isEmpty {
                            Text(errorText)
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.danger)
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 24)
                }

                if running {
                    runningOverlay
                }
            }
            .navigationTitle("AI 识别")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                        .foregroundStyle(Theme.accent)
                        .disabled(running)
                }
            }
            .interactiveDismissDisabled(running)
            .fullScreenCover(isPresented: $showCamera) {
                CameraPicker(isPresented: $showCamera) { image in
                    if cameraTarget == .formula {
                        if formulaPhotos.count < 3 { formulaPhotos.append(image) }
                    } else {
                        if photos.count < 6 { photos.append(image) }
                    }
                }
                .ignoresSafeArea()
            }
            .onChange(of: pickerItems) { items in
                guard !items.isEmpty else { return }
                pickerItems = []
                let capacity = max(0, 6 - photos.count)
                guard capacity > 0 else { return }
                Task { @MainActor in
                    let images = await loadPickerImages(items, limit: capacity)
                    photos.append(contentsOf: images.prefix(capacity))
                }
            }
            .onChange(of: formulaPickerItems) { items in
                guard !items.isEmpty else { return }
                formulaPickerItems = []
                let capacity = max(0, 3 - formulaPhotos.count)
                guard capacity > 0 else { return }
                Task { @MainActor in
                    let images = await loadPickerImages(items, limit: capacity)
                    formulaPhotos.append(contentsOf: images.prefix(capacity))
                }
            }
        }
    }

    // MARK: - 拍照识别

    private var photoModeView: some View {
        VStack(alignment: .leading, spacing: 14) {
            photoStrip(images: $photos, maxCount: 6)
            HStack(spacing: 10) {
                PhotosPicker(
                    selection: $pickerItems,
                    maxSelectionCount: max(1, 6 - photos.count),
                    matching: .images
                ) {
                    pickButtonLabel(icon: "photo.on.rectangle", title: "从相册选")
                }
                .disabled(photos.count >= 6 || running)
                Button {
                    cameraTarget = .photo
                    showCamera = true
                } label: {
                    pickButtonLabel(icon: "camera", title: "拍照")
                }
                .buttonStyle(.plain)
                .disabled(photos.count >= 6 || running)
            }
            primaryButton(title: "开始识别", disabled: photos.isEmpty || running) {
                startPhotoScan()
            }
        }
    }

    // MARK: - 抖音图文

    private var linkModeView: some View {
        VStack(alignment: .leading, spacing: 14) {
            TextEditor(text: $linkText)
                .font(.system(size: 15))
                .scrollContentBackground(.hidden)
                .frame(minHeight: 150)
                .padding(10)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
                .overlay(alignment: .topLeading) {
                    if linkText.isEmpty {
                        Text("粘贴抖音分享链接或整段分享文案")
                            .font(.system(size: 15))
                            .foregroundStyle(Theme.muted.opacity(0.7))
                            .padding(.horizontal, 15)
                            .padding(.vertical, 18)
                            .allowsHitTesting(false)
                    }
                }
            primaryButton(title: "开始整理", disabled: linkText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || running) {
                startLinkImport()
            }
        }
    }

    // MARK: - 配料反推

    private var formulaModeView: some View {
        VStack(alignment: .leading, spacing: 14) {
            photoStrip(images: $formulaPhotos, maxCount: 3)
            HStack(spacing: 10) {
                PhotosPicker(
                    selection: $formulaPickerItems,
                    maxSelectionCount: max(1, 3 - formulaPhotos.count),
                    matching: .images
                ) {
                    pickButtonLabel(icon: "photo.on.rectangle", title: "从相册选")
                }
                .disabled(formulaPhotos.count >= 3 || running)
                Button {
                    cameraTarget = .formula
                    showCamera = true
                } label: {
                    pickButtonLabel(icon: "camera", title: "拍照")
                }
                .buttonStyle(.plain)
                .disabled(formulaPhotos.count >= 3 || running)
            }
            Picker("版本", selection: $formulaVersion) {
                ForEach(FormulaVersion.allCases) { item in
                    Text(item.title).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .disabled(running)
            primaryButton(title: "开始反推", disabled: formulaPhotos.isEmpty || running) {
                startFormula()
            }
        }
    }

    // MARK: - 通用控件

    private func photoStrip(images: Binding<[UIImage]>, maxCount: Int) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(Array(images.wrappedValue.enumerated()), id: \.offset) { index, image in
                    ZStack(alignment: .topTrailing) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 96, height: 96)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        Button {
                            if index < images.wrappedValue.count {
                                images.wrappedValue.remove(at: index)
                            }
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.system(size: 19))
                                .symbolRenderingMode(.palette)
                                .foregroundStyle(.white, Theme.ink.opacity(0.7))
                        }
                        .disabled(running)
                        .offset(x: 4, y: -4)
                    }
                }
                if images.wrappedValue.isEmpty {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
                        .frame(width: 96, height: 96)
                        .overlay {
                            Image(systemName: "photo")
                                .font(.system(size: 22))
                                .foregroundStyle(Theme.muted.opacity(0.6))
                        }
                }
            }
            .padding(.vertical, 2)
        }
    }

    private func pickButtonLabel(icon: String, title: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
            Text(title)
        }
        .font(.system(size: 14, weight: .medium))
        .foregroundStyle(Theme.ink)
        .frame(maxWidth: .infinity)
        .frame(height: 44)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private func primaryButton(title: String, disabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(disabled ? Theme.muted.opacity(0.45) : Theme.accent)
                .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
        .disabled(disabled)
    }

    private var runningOverlay: some View {
        ZStack {
            Color.black.opacity(0.22).ignoresSafeArea()
            VStack(spacing: 14) {
                ProgressView().tint(Theme.accent)
                Text(runLabel)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                if !progressNote.isEmpty {
                    Text(progressNote)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                }
                TimelineView(.periodic(from: runStarted, by: 1)) { context in
                    let elapsed = max(0, Int(context.date.timeIntervalSince(runStarted)))
                    Text("已用 \(elapsed) 秒")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(Theme.accent)
                }
                Button("取消") {
                    cancelRun()
                }
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(Theme.muted)
                .padding(.top, 4)
            }
            .padding(26)
            .frame(maxWidth: 240)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
    }

    // MARK: - 执行

    private func finishRunning() {
        running = false
        workTask = nil
        progressNote = ""
    }

    private func cancelRun() {
        workTask?.cancel()
        workTask = nil
        running = false
        progressNote = ""
        errorText = "已取消"
    }

    private func startPhotoScan() {
        errorText = ""
        guard !photos.isEmpty else { return }
        let images = photos
        runLabel = "AI 识别菜谱中"
        runStarted = Date()
        progressNote = images.count > 1 ? "第 1/\(images.count) 张" : ""
        running = true
        workTask = Task { @MainActor in
            do {
                var pages: [AiRecipePayload] = []
                for (index, image) in images.enumerated() {
                    if Task.isCancelled { finishRunning(); return }
                    progressNote = images.count > 1 ? "第 \(index + 1)/\(images.count) 张" : ""
                    guard let data = ImageTools.jpeg(image, maxSide: 1600, quality: 0.78) else {
                        throw APIClient.APIError(status: 0, message: "照片压缩失败，换一张试试", code: "image", pending: false)
                    }
                    let res = try await APIClient.shared.aiScan(base64: data.base64EncodedString())
                    if Task.isCancelled { finishRunning(); return }
                    guard let recipe = res.recipe else {
                        throw APIClient.APIError(status: 0, message: "没认出内容，换一张清楚一点的试试", code: "empty", pending: false)
                    }
                    let hasContent = !(recipe.name ?? "").isEmpty || !(recipe.ingredients ?? []).isEmpty || !(recipe.steps ?? []).isEmpty
                    guard hasContent else {
                        throw APIClient.APIError(status: 0, message: "这张图里没认出菜谱内容，换一张清楚一点的试试", code: "empty", pending: false)
                    }
                    pages.append(recipe)
                }
                let merged = RecipeDraft.mergeAI(pages)
                var draft = RecipeDraft.fromAI(merged)
                draft.newPhotos = images.map { PickedPhoto(image: $0) }
                finishRunning()
                onFinish(draft)
                dismiss()
            } catch let error as APIClient.APIError {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = error.message
            } catch is CancellationError {
                finishRunning()
            } catch let error as URLError where error.code == .cancelled {
                finishRunning()
            } catch {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = "识别失败，稍后再试"
            }
        }
    }

    private func startLinkImport() {
        errorText = ""
        let raw = linkText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return }
        runLabel = "正在整理抖音图文"
        runStarted = Date()
        progressNote = ""
        running = true
        workTask = Task { @MainActor in
            do {
                let res = try await APIClient.shared.aiImport(text: raw)
                if Task.isCancelled { finishRunning(); return }
                guard let recipe = res.recipe else {
                    throw APIClient.APIError(status: 0, message: "这篇图文里没认出菜谱内容，换一篇试试", code: "empty", pending: false)
                }
                let hasContent = !(recipe.name ?? "").isEmpty || !(recipe.ingredients ?? []).isEmpty || !(recipe.steps ?? []).isEmpty
                guard hasContent else {
                    throw APIClient.APIError(status: 0, message: "这篇图文里没认出菜谱内容，换一篇试试", code: "empty", pending: false)
                }
                let author = res.source?.author ?? ""
                let sourceLine = author.isEmpty ? "来源：抖音图文" : "来源：抖音 @\(author)"
                let notes = [recipe.desc ?? "", sourceLine].filter { !$0.isEmpty }.joined(separator: "\n")
                let draft = RecipeDraft.fromAI(recipe, notes: notes)
                finishRunning()
                onFinish(draft)
                dismiss()
            } catch let error as APIClient.APIError {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = error.message
            } catch is CancellationError {
                finishRunning()
            } catch let error as URLError where error.code == .cancelled {
                finishRunning()
            } catch {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = "整理失败，稍后再试"
            }
        }
    }

    private func startFormula() {
        errorText = ""
        guard !formulaPhotos.isEmpty else { return }
        let images = formulaPhotos
        let version = formulaVersion
        runLabel = "配料表反推中"
        runStarted = Date()
        progressNote = ""
        running = true
        workTask = Task { @MainActor in
            do {
                var base64Images: [String] = []
                for image in images {
                    if Task.isCancelled { finishRunning(); return }
                    guard let data = ImageTools.jpeg(image, maxSide: 1600, quality: 0.78) else {
                        throw APIClient.APIError(status: 0, message: "照片压缩失败，换一张试试", code: "image", pending: false)
                    }
                    base64Images.append(data.base64EncodedString())
                }
                let res = try await APIClient.shared.aiFormula(images: base64Images, version: version.rawValue)
                if Task.isCancelled { finishRunning(); return }
                guard let recipe = res.recipe else {
                    throw APIClient.APIError(status: 0, message: "这份标签没反推出可用配方，换一张清楚点的照片试试", code: "empty", pending: false)
                }
                let blocks = formulaNotes(res, version: version)
                var draft = RecipeDraft.fromAI(recipe, notes: blocks)
                draft.newPhotos = images.map { PickedPhoto(image: $0) }
                finishRunning()
                onFinish(draft)
                dismiss()
            } catch let error as APIClient.APIError {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = error.message
            } catch is CancellationError {
                finishRunning()
            } catch let error as URLError where error.code == .cancelled {
                finishRunning()
            } catch {
                if Task.isCancelled { finishRunning(); return }
                finishRunning()
                errorText = "反推失败，稍后再试"
            }
        }
    }

    private func formulaNotes(_ res: FormulaResponse, version: FormulaVersion) -> String {
        let recipe = res.recipe
        let formula = res.formula
        let versionLabel = res.versionLabel ?? (version == .factory ? "工厂版" : "家庭厨房版")
        let confidenceText: String
        switch formula?.confidence {
        case "high": confidenceText = "高"
        case "low": confidenceText = "低"
        default: confidenceText = "中"
        }
        var blocks: [String] = []
        if let desc = recipe?.desc, !desc.isEmpty { blocks.append(desc) }
        blocks.append(
            version == .factory
                ? "按瓶身配料表 1:1 复刻推理的工厂量产参考配方，非原厂配方；食品添加剂须符合 GB 2760 及当地法规，正式生产前请做合规审核与小试、稳定性、微生物验证。"
                : "按瓶身配料表反推的家庭厨房通用配方，不含食品添加剂，非原厂配方，仅供参考。"
        )
        blocks.append("反推版本：\(versionLabel)")
        blocks.append("反推置信度：\(confidenceText)")
        if version == .factory, let plan = formula?.additivePlan, !plan.isEmpty {
            let lines = plan.map { item -> String in
                let name = item.name ?? ""
                let role = (item.role ?? "").isEmpty ? "" : "（\(item.role ?? "")）"
                let alt = (item.homeAlternative ?? "").isEmpty ? "" : " → 工厂工艺/合规：\(item.homeAlternative ?? "")"
                return "\(name)\(role)\(alt)"
            }
            blocks.append("食品添加剂与工厂工艺：\n" + lines.joined(separator: "\n"))
        }
        if let check = formula?.nutritionCheck {
            var lines: [String] = []
            if let basis = check.labelBasis, !basis.isEmpty { lines.append("标签基准：\(basis)") }
            if let sodium = check.labelSodiumMg {
                let salt = check.saltEquivalentG.map { "（约合盐 \($0)g）" } ?? ""
                lines.append("标签钠：\(sodium)mg\(salt)")
            }
            if let note = check.note, !note.isEmpty { lines.append(note) }
            if !lines.isEmpty { blocks.append("营养核对：\n" + lines.joined(separator: "\n")) }
        }
        if let product = res.label?.product?.name, !product.isEmpty {
            blocks.append("来源：\(product) 瓶身配料表")
        } else {
            blocks.append("来源：瓶身配料表")
        }
        return blocks.joined(separator: "\n\n")
    }
}
