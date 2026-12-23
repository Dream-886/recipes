import SwiftUI
import PhotosUI
import UIKit

struct ScanView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    let onFinish: (RecipeDraft) -> Void

    private enum Phase: Equatable {
        case entry
        case running
        case error
    }

    private enum RunMode {
        case photo
        case link
        case formula
    }

    private enum Panel {
        case none
        case link
        case formula
        case paste
    }

    private enum FormulaVersion: String, CaseIterable, Identifiable {
        case home
        case factory

        var id: String { rawValue }
        var title: String { self == .home ? "家庭厨房版" : "工厂版" }
    }

    private enum CameraPurpose {
        case startPhoto
        case formula
    }

    @State private var phase: Phase = .entry
    @State private var runMode: RunMode = .photo
    @State private var failMode: RunMode = .photo
    @State private var panel: Panel = .none

    @State private var photos: [UIImage] = []
    @State private var runDone = 0
    @State private var runTotal = 0
    @State private var runStarted = Date()

    @State private var formulaPhotos: [UIImage] = []
    @State private var formulaVersion: FormulaVersion = .home
    @State private var formulaError = ""
    @State private var linkText = ""
    @State private var linkError = ""
    @State private var pasteText = ""
    @State private var pasteError = ""
    @State private var errorText = ""

    @State private var showCamera = false
    @State private var cameraPurpose: CameraPurpose = .startPhoto

    @State private var entryPickerItems: [PhotosPickerItem] = []
    @State private var formulaPickerItems: [PhotosPickerItem] = []
    @State private var retryPickerItems: [PhotosPickerItem] = []

    @State private var workTask: Task<Void, Never>?

    var body: some View {
        ZStack {
            SkinBackground()
            VStack(spacing: 0) {
                headerBar
                ZStack(alignment: .top) {
                    switch phase {
                    case .entry:
                        entryContent
                            .transition(phaseTransition)
                    case .running:
                        runningContent
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                            .transition(phaseTransition)
                    case .error:
                        errorContent
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                            .transition(phaseTransition)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .animation(reduceMotion ? .easeInOut(duration: 0.18) : Motion.page, value: phase)
            }
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPicker(isPresented: $showCamera) { image in
                if cameraPurpose == .formula {
                    if formulaPhotos.count < 3 { formulaPhotos.append(image) }
                } else {
                    startPhotoScan([image])
                }
            }
            .ignoresSafeArea()
        }
        .onChange(of: entryPickerItems) { items in
            guard !items.isEmpty else { return }
            entryPickerItems = []
            Task { @MainActor in
                let images = await loadPickerImages(items, limit: 6)
                if !images.isEmpty { startPhotoScan(images) }
            }
        }
        .onChange(of: retryPickerItems) { items in
            guard !items.isEmpty else { return }
            retryPickerItems = []
            Task { @MainActor in
                let images = await loadPickerImages(items, limit: 6)
                if !images.isEmpty { startPhotoScan(images) }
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

    private var phaseTransition: AnyTransition {
        if reduceMotion { return .opacity }
        return .asymmetric(
            insertion: .opacity.combined(with: .offset(y: 8)),
            removal: .opacity
        )
    }

    // MARK: - 顶栏

    private var headerBar: some View {
        HStack {
            Button {
                if phase == .entry {
                    dismiss()
                } else if phase == .running {
                    cancelRun()
                } else {
                    resetToEntry(panel: .none)
                }
            } label: {
                Image(systemName: phase == .entry ? "chevron.left" : "xmark")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 38, height: 38)
                    .background(Theme.card.opacity(0.9))
                    .clipShape(Circle())
                    .overlay(Circle().stroke(Theme.line, lineWidth: 1))
            }
            Spacer()
            Text("识别配方")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.ink)
            Spacer()
            Color.clear.frame(width: 38, height: 38)
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 6)
    }

    // MARK: - 入口页

    private var entryContent: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                introCard
                HStack(spacing: 10) {
                    Button {
                        cameraPurpose = .startPhoto
                        showCamera = true
                    } label: {
                        entryShot(icon: "camera", title: "拍照识别")
                    }
                    .buttonStyle(FullHitButtonStyle())
                    PhotosPicker(
                        selection: $entryPickerItems,
                        maxSelectionCount: 6,
                        matching: .images
                    ) {
                        entryShot(icon: "photo", title: "从相册选")
                    }
                }

                switch panel {
                case .formula:
                    formulaPanel
                case .link:
                    linkPanel
                case .paste:
                    pastePanel
                case .none:
                    defaultEntryActions
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 28)
        }
    }

    private var introCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 5) {
                Image(systemName: "sparkles")
                    .font(.system(size: 12, weight: .semibold))
                Text("AI 识别")
                    .font(.system(size: 12, weight: .semibold))
            }
            .foregroundStyle(Theme.accent)
            .padding(.horizontal, 10)
            .frame(height: 28)
            .background(Theme.accentSoft)
            .clipShape(Capsule())

            Text("拍张照片或贴个链接，\n我来整理成菜谱")
                .font(.system(size: 25, weight: .bold, design: .serif))
                .lineSpacing(4)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(Theme.cardStroke, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 10, x: 0, y: 4)
    }

    private func entryShot(icon: String, title: String) -> some View {
        VStack(spacing: 8) {
            Image(systemName: icon)
                .font(.system(size: 23, weight: .medium))
                .foregroundStyle(Theme.accent)
            Text(title)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Theme.ink)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 88)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .stroke(Theme.cardStroke, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 8, x: 0, y: 3)
    }

    private var defaultEntryActions: some View {
        VStack(alignment: .leading, spacing: 12) {
            entryRowCard(icon: "square.and.arrow.up", title: "抖音图文链接") {
                panel = .link
                linkError = ""
            }
            entryRowCard(icon: "doc.text", title: "拍配料表反推料汁") {
                formulaPhotos = []
                formulaError = ""
                panel = .formula
            }
            orDivider
            VStack(spacing: 0) {
                Button {
                    pasteError = ""
                    panel = .paste
                } label: {
                    entryRowLabel(icon: "square.and.pencil", title: "粘贴文字整理")
                        .padding(.horizontal, 14)
                        .frame(height: 54)
                        .contentShape(Rectangle())
                }
                .buttonStyle(FullHitButtonStyle())
                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 46)
                Button {
                    onFinish(RecipeDraft())
                    dismiss()
                } label: {
                    entryRowLabel(icon: "plus", title: "直接手动录入")
                        .padding(.horizontal, 14)
                        .frame(height: 54)
                        .contentShape(Rectangle())
                }
                .buttonStyle(FullHitButtonStyle())
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private func entryRowCard(icon: String, title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            entryRowLabel(icon: icon, title: title)
                .padding(.horizontal, 14)
                .frame(height: 54)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .stroke(Theme.cardStroke, lineWidth: 1)
                )
                .shadow(color: Theme.cardShadow, radius: 6, x: 0, y: 2)
        }
        .buttonStyle(FullHitButtonStyle())
    }

    private func entryRowLabel(icon: String, title: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(Theme.accent)
                .frame(width: 22)
            Text(title)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Theme.ink)
            Spacer()
            Image(systemName: "chevron.right")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Theme.muted.opacity(0.6))
        }
    }

    private var orDivider: some View {
        HStack(spacing: 10) {
            Rectangle().fill(Theme.line).frame(height: 1)
            Text("或")
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
            Rectangle().fill(Theme.line).frame(height: 1)
        }
        .padding(.vertical, 2)
    }

    private var formulaPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            if !formulaPhotos.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(Array(formulaPhotos.enumerated()), id: \.offset) { index, image in
                            ZStack(alignment: .topTrailing) {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 76, height: 76)
                                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                Button {
                                    if index < formulaPhotos.count { formulaPhotos.remove(at: index) }
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(.white)
                                        .frame(width: 20, height: 20)
                                        .background(Color.black.opacity(0.6))
                                        .clipShape(Circle())
                                }
                                .offset(x: 4, y: -4)
                            }
                        }
                    }
                    .padding(.vertical, 3)
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text("选择版本")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Theme.muted)
                    Picker("版本", selection: $formulaVersion) {
                        ForEach(FormulaVersion.allCases) { item in
                            Text(item.title).tag(item)
                        }
                    }
                    .pickerStyle(.segmented)
                }
            }
            if !formulaError.isEmpty {
                Text(formulaError)
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.danger)
            }
            HStack(spacing: 10) {
                Button {
                    cameraPurpose = .formula
                    showCamera = true
                } label: {
                    ghostButtonLabel("拍照一张")
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(formulaPhotos.count >= 3)
                PhotosPicker(
                    selection: $formulaPickerItems,
                    maxSelectionCount: max(1, 3 - formulaPhotos.count),
                    matching: .images
                ) {
                    ghostButtonLabel("从相册选")
                }
                .disabled(formulaPhotos.count >= 3)
            }
            HStack(spacing: 10) {
                Button {
                    resetToEntry(panel: .none)
                } label: {
                    ghostButtonLabel("取消")
                }
                .buttonStyle(FullHitButtonStyle())
                Button {
                    startFormula()
                } label: {
                    primaryButtonLabel("开始反推", disabled: formulaPhotos.isEmpty)
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(formulaPhotos.isEmpty)
            }
        }
        .padding(14)
        .background(Theme.card.opacity(0.8))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private var linkPanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextEditor(text: $linkText)
                .font(.system(size: 14))
                .scrollContentBackground(.hidden)
                .frame(minHeight: 120)
                .padding(8)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
                .overlay(alignment: .topLeading) {
                    if linkText.isEmpty {
                        Text("把抖音分享链接或整段分享文案粘在这里，例如：\n\n7.43 复制打开抖音，看看【xxx】… https://v.douyin.com/xxxx/")
                            .font(.system(size: 14))
                            .foregroundStyle(Theme.muted.opacity(0.7))
                            .padding(.horizontal, 13)
                            .padding(.vertical, 16)
                            .allowsHitTesting(false)
                    }
                }
            if !linkError.isEmpty {
                Text(linkError)
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.danger)
            }
            HStack(spacing: 10) {
                Button {
                    panel = .none
                    linkError = ""
                } label: {
                    ghostButtonLabel("取消")
                }
                .buttonStyle(FullHitButtonStyle())
                Button {
                    startLink()
                } label: {
                    primaryButtonLabel("解析成菜谱", disabled: linkText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(linkText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(14)
        .background(Theme.card.opacity(0.8))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private var pastePanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextEditor(text: $pasteText)
                .font(.system(size: 14))
                .scrollContentBackground(.hidden)
                .frame(minHeight: 150)
                .padding(8)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
                .overlay(alignment: .topLeading) {
                    if pasteText.isEmpty {
                        Text("把配方文字粘在这里，例如：\n\n红烧肉（3人份）\n\n食材\n五花肉 500克\n冰糖 25克\n\n做法\n1. 五花肉切块，冷水下锅焯水。\n2. 小火炒糖色，倒入肉块翻炒上色。")
                            .font(.system(size: 14))
                            .foregroundStyle(Theme.muted.opacity(0.7))
                            .padding(.horizontal, 13)
                            .padding(.vertical, 16)
                            .allowsHitTesting(false)
                    }
                }
            if !pasteError.isEmpty {
                Text(pasteError)
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.danger)
            }
            HStack(spacing: 10) {
                Button {
                    panel = .none
                    pasteError = ""
                } label: {
                    ghostButtonLabel("取消")
                }
                .buttonStyle(FullHitButtonStyle())
                Button {
                    usePastedText()
                } label: {
                    primaryButtonLabel("整理成菜谱", disabled: pasteText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(pasteText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(14)
        .background(Theme.card.opacity(0.8))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    // MARK: - 识别中

    private var runningContent: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(runningTitle)
                .font(.system(size: 28, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
                .padding(.top, 4)
            liveCanvas
            Spacer(minLength: 0)
            liveBottom
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 22)
    }

    private var runningTitle: String {
        switch runMode {
        case .formula: return "正在反推料汁配方"
        case .link: return "正在整理抖音图文"
        case .photo: return "正在识别菜谱"
        }
    }

    private var runningPreviewImage: UIImage? {
        switch runMode {
        case .formula:
            return formulaPhotos.first
        case .photo:
            let index = min(max(0, runDone), max(0, photos.count - 1))
            return photos.indices.contains(index) ? photos[index] : photos.first
        case .link:
            return nil
        }
    }

    @ViewBuilder
    private var liveCanvas: some View {
        if runMode == .link {
            VStack(spacing: 10) {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 28, weight: .medium))
                    .foregroundStyle(Theme.accent)
                Text("抖音图文")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Theme.ink)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 210)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        } else {
            VStack(spacing: 12) {
                if let image = runningPreviewImage {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(maxWidth: .infinity)
                        .frame(height: 240)
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 24, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                }
                if runMode == .formula && formulaPhotos.count > 1 {
                    thumbnailProgressRow(images: formulaPhotos, done: -1, active: -1, caption: "已选 \(formulaPhotos.count) 张")
                } else if runMode == .photo && photos.count > 1 {
                    thumbnailProgressRow(
                        images: photos,
                        done: runDone,
                        active: runDone,
                        caption: runDone > 0 ? "第 \(runDone) 张已读完" : "正在读第 1 张"
                    )
                }
            }
        }
    }

    private func thumbnailProgressRow(images: [UIImage], done: Int, active: Int, caption: String) -> some View {
        HStack(spacing: 6) {
            ForEach(Array(images.enumerated()), id: \.offset) { index, image in
                ZStack(alignment: .bottomTrailing) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 44, height: 44)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .opacity(done >= 0 && index > done ? 0.45 : 1)
                        .overlay(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(index == active ? Theme.accent : Color.clear, lineWidth: 2)
                        )
                    if done >= 0 && index < done {
                        Image(systemName: "checkmark")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(Theme.onAccent)
                            .frame(width: 16, height: 16)
                            .background(Theme.accent)
                            .clipShape(Circle())
                            .offset(x: 3, y: 3)
                    }
                }
            }
            Text(caption)
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
                .padding(.leading, 4)
            Spacer(minLength: 0)
        }
    }

    private var liveBottom: some View {
        VStack(alignment: .leading, spacing: 12) {
            TimelineView(.periodic(from: runStarted, by: 1)) { context in
                let seconds = max(0, Int(context.date.timeIntervalSince(runStarted)))
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(liveMetaLeft)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Text(liveMetaRight(seconds))
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    progressTrack
                }
            }
            Button {
                cancelRun()
            } label: {
                Text("取消")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .frame(maxWidth: .infinity)
                    .frame(height: 44)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
            }
            .buttonStyle(FullHitButtonStyle())
        }
        .padding(16)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 10, x: 0, y: 4)
    }

    private var liveMetaLeft: String {
        switch runMode {
        case .formula: return "AI 正在读标签并核算配比"
        case .link: return "AI 正在读图整理"
        case .photo:
            return runTotal > 1 ? "第 \(min(runDone + 1, runTotal)) 张正在认" : "正在读照片里的字"
        }
    }

    private func liveMetaRight(_ seconds: Int) -> String {
        if runMode == .photo && runTotal > 1 {
            return "已读完 \(runDone) / \(runTotal) 张"
        }
        return "已用 \(seconds) 秒"
    }

    @ViewBuilder
    private var progressTrack: some View {
        if runMode == .photo && runTotal > 1 {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Theme.accent.opacity(0.16))
                    Capsule()
                        .fill(Theme.accent)
                        .frame(width: geo.size.width * min(1, Double(runDone) / Double(max(1, runTotal))))
                        .animation(reduceMotion ? nil : .easeInOut(duration: 0.35), value: runDone)
                }
            }
            .frame(height: 4)
        } else {
            FlowingProgressBar()
                .frame(height: 4)
        }
    }

    // MARK: - 失败页

    private var errorContent: some View {
        VStack(spacing: 0) {
            Spacer()
            VStack(spacing: 14) {
                Text("!")
                    .font(.system(size: 26, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.accent)
                    .frame(width: 64, height: 64)
                    .background(Theme.card.opacity(0.84))
                    .clipShape(Circle())
                    .overlay(Circle().stroke(Theme.accent, lineWidth: 1.5))
                Text(failTitle)
                    .font(.system(size: 26, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.ink)
                Text(errorText.isEmpty ? failDefaultText : errorText)
                    .font(.system(size: 14))
                    .lineSpacing(4)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)
            }
            Spacer()
            VStack(spacing: 10) {
                switch failMode {
                case .formula:
                    Button {
                        resetToEntry(panel: .formula)
                    } label: {
                        primaryButtonLabel("重新拍配料表", disabled: false)
                    }
                    .buttonStyle(FullHitButtonStyle())
                    Button {
                        cameraPurpose = .startPhoto
                        showCamera = true
                    } label: {
                        ghostButtonLabel("改用拍照识别")
                    }
                    .buttonStyle(FullHitButtonStyle())
                case .link:
                    Button {
                        resetToEntry(panel: .link)
                    } label: {
                        primaryButtonLabel("重新贴链接", disabled: false)
                    }
                    .buttonStyle(FullHitButtonStyle())
                    Button {
                        cameraPurpose = .startPhoto
                        showCamera = true
                    } label: {
                        ghostButtonLabel("改用拍照识别")
                    }
                    .buttonStyle(FullHitButtonStyle())
                case .photo:
                    Button {
                        cameraPurpose = .startPhoto
                        showCamera = true
                    } label: {
                        primaryButtonLabel("重新拍一张", disabled: false)
                    }
                    .buttonStyle(FullHitButtonStyle())
                    PhotosPicker(
                        selection: $retryPickerItems,
                        maxSelectionCount: 6,
                        matching: .images
                    ) {
                        ghostButtonLabel("从相册换一张")
                    }
                }
                Button("取消") {
                    resetToEntry(panel: .none)
                }
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(Theme.muted)
                .padding(.top, 6)
                .contentShape(Rectangle())
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 28)
        }
    }

    private var failTitle: String {
        switch failMode {
        case .formula: return "这份标签没认清楚"
        case .link: return "这个链接没认出来"
        case .photo: return "这张没认清楚"
        }
    }

    private var failDefaultText: String {
        switch failMode {
        case .formula: return "换一张清楚点的配料表照片，或者把配料表和营养成分表分开拍。"
        case .link: return "换个链接，或者把图文截图发我识别。"
        case .photo: return "换一张清楚一点的再试一次。"
        }
    }

    // MARK: - 通用按钮样式

    private func primaryButtonLabel(_ title: String, disabled: Bool) -> some View {
        Text(title)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(Theme.onAccent)
            .frame(maxWidth: .infinity)
            .frame(height: 48)
            .background(disabled ? Theme.muted.opacity(0.45) : Theme.accent)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func ghostButtonLabel(_ title: String) -> some View {
        Text(title)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity)
            .frame(height: 44)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }

    // MARK: - 流程

    private func resetToEntry(panel target: Panel) {
        workTask?.cancel()
        workTask = nil
        phase = .entry
        panel = target
        errorText = ""
        photos = []
        runDone = 0
        runTotal = 0
        if target != .formula {
            formulaPhotos = []
            formulaError = ""
        }
        if target != .link {
            linkText = ""
            linkError = ""
        }
        pasteText = ""
        pasteError = ""
    }

    private func cancelRun() {
        workTask?.cancel()
        workTask = nil
        resetToEntry(panel: .none)
    }

    private func finishSuccess(_ draft: RecipeDraft) {
        workTask = nil
        onFinish(draft)
        dismiss()
    }

    private func failMessage(_ error: Error) -> String {
        if let api = error as? APIClient.APIError {
            let code = api.code ?? ""
            if code == "expired" || api.status == 402 {
                return "AI 识别到期啦，续上之后就能继续用"
            }
            if code == "timeout" || api.status == 504 {
                return "AI 想太久了，再试一次"
            }
            if api.status == 401 {
                return "登录过期了，重新登录再试"
            }
            if api.status == 0 || code == "network" || code == "offline" {
                return "连不上 AI 识别服务，检查一下网络再试"
            }
            if api.status == 429 {
                return api.message
            }
            if api.status == 400 || api.status == 422 {
                return api.message
            }
            if code == "upstream" {
                return "AI 识别服务忙不过来，过一会儿再试"
            }
            return api.message
        }
        return "识别失败"
    }

    private func handleFailure(_ error: Error, mode: RunMode) {
        if Task.isCancelled { return }
        if let urlError = error as? URLError, urlError.code == .cancelled { return }
        workTask = nil
        failMode = mode
        errorText = failMessage(error)
        phase = .error
    }

    private func usePastedText() {
        let draft = PasteParser.parse(pasteText)
        let hasContent = !draft.title.isEmpty && draft.title != "未命名菜谱"
            || draft.ingredients.contains { !$0.name.isEmpty }
            || draft.steps.contains { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        guard hasContent else {
            pasteError = "这段文字里没认出菜谱内容，再检查一下？"
            return
        }
        pasteError = ""
        finishSuccess(draft)
    }

    private func startPhotoScan(_ images: [UIImage]) {
        guard !images.isEmpty else { return }
        workTask?.cancel()
        errorText = ""
        panel = .none
        phase = .running
        runMode = .photo
        failMode = .photo
        runStarted = Date()
        photos = images
        runTotal = images.count
        runDone = 0
        let runImages = images

        workTask = Task { @MainActor in
            do {
                var pages: [AiRecipePayload] = []
                for (index, image) in runImages.enumerated() {
                    if Task.isCancelled { return }
                    guard let data = ImageTools.jpeg(image, maxSide: 1600, quality: 0.78) else {
                        throw APIClient.APIError(status: 0, message: "照片压缩失败，换一张试试", code: "image", pending: false)
                    }
                    let res = try await APIClient.shared.aiScan(base64: data.base64EncodedString())
                    if Task.isCancelled { return }
                    guard let recipe = res.recipe else {
                        throw APIClient.APIError(status: 0, message: "这张图里没认出菜谱内容，换一张清楚一点的试试", code: "empty", pending: false)
                    }
                    let hasContent = !(recipe.name ?? "").isEmpty || !(recipe.ingredients ?? []).isEmpty || !(recipe.steps ?? []).isEmpty
                    guard hasContent else {
                        throw APIClient.APIError(status: 0, message: "这张图里没认出菜谱内容，换一张清楚一点的试试", code: "empty", pending: false)
                    }
                    pages.append(recipe)
                    runDone = index + 1
                }
                let merged = RecipeDraft.mergeAI(pages)
                var draft = RecipeDraft.fromAI(merged)
                draft.newPhotos = runImages.map { PickedPhoto(image: $0) }
                finishSuccess(draft)
            } catch {
                handleFailure(error, mode: .photo)
            }
        }
    }

    private func startLink() {
        let raw = linkText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return }
        workTask?.cancel()
        errorText = ""
        linkError = ""
        panel = .none
        phase = .running
        runMode = .link
        failMode = .link
        runStarted = Date()
        runDone = 0
        runTotal = 0

        workTask = Task { @MainActor in
            do {
                let res = try await APIClient.shared.aiImport(text: raw)
                if Task.isCancelled { return }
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
                finishSuccess(draft)
            } catch {
                handleFailure(error, mode: .link)
            }
        }
    }

    private func startFormula() {
        guard !formulaPhotos.isEmpty else { return }
        let images = formulaPhotos
        let version = formulaVersion
        workTask?.cancel()
        errorText = ""
        formulaError = ""
        phase = .running
        runMode = .formula
        failMode = .formula
        runStarted = Date()
        runDone = 0
        runTotal = images.count

        workTask = Task { @MainActor in
            do {
                var base64Images: [String] = []
                for image in images {
                    if Task.isCancelled { return }
                    guard let data = ImageTools.jpeg(image, maxSide: 1600, quality: 0.78) else {
                        throw APIClient.APIError(status: 0, message: "照片压缩失败，换一张试试", code: "image", pending: false)
                    }
                    base64Images.append(data.base64EncodedString())
                }
                let res = try await APIClient.shared.aiFormula(images: base64Images, version: version.rawValue)
                if Task.isCancelled { return }
                guard let recipe = res.recipe else {
                    throw APIClient.APIError(status: 0, message: "这份标签没反推出可用配方，换一张清楚点的照片试试", code: "empty", pending: false)
                }
                let notes = formulaNotes(res, version: version)
                var draft = RecipeDraft.fromAI(recipe, notes: notes)
                draft.newPhotos = images.map { PickedPhoto(image: $0) }
                finishSuccess(draft)
            } catch {
                handleFailure(error, mode: .formula)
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

struct FlowingProgressBar: View {
    @State private var phase: CGFloat = -0.4

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.accent.opacity(0.16))
                Capsule()
                    .fill(Theme.accent)
                    .frame(width: geo.size.width * 0.36)
                    .offset(x: phase * geo.size.width)
            }
        }
        .clipped()
        .onAppear {
            withAnimation(.linear(duration: 1.3).repeatForever(autoreverses: false)) {
                phase = 1.05
            }
        }
    }
}
