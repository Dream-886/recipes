import SwiftUI
import AudioToolbox

struct RecipeDetailView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.dismiss) private var dismiss

    let recipe: Recipe
    let onChange: () -> Void

    @State private var editorTarget: EditorTarget?
    @State private var showDeleteConfirm = false
    @State private var deleting = false
    @State private var alertText = ""
    @State private var scalingOpen = false
    @State private var chosenServings: Double?
    @State private var subOpenIndex: Int?
    @StateObject private var timerModel = StepTimerModel()
    @State private var showTimerSheet = false
    @State private var copying = false
    @State private var copied = false
    @State private var showReportDialog = false
    @State private var showBlockConfirm = false
    @State private var reporting = false
    @State private var blocking = false
    @State private var showShareScreen = false
    @State private var liked = false
    @State private var likeCount = 0
    @State private var likeBusy = false
    @State private var author: SocialUser?
    @State private var authorFollowing = false
    @State private var authorBusy = false
    @State private var showAuthorProfile = false

    init(recipe: Recipe, onChange: @escaping () -> Void = {}) {
        self.recipe = recipe
        self.onChange = onChange
    }

    private var canEdit: Bool {
        guard let myId = auth.user?.id else { return false }
        return recipe.authorId == myId || recipe.authorId.isEmpty
    }

    private var parsedServings: (servings: Double, raw: String)? {
        Scaling.parseServings(recipe.servings)
    }

    private var scaled: ScaledRecipe? {
        guard let target = chosenServings else { return nil }
        return Scaling.scaleRecipe(ingredients: recipe.ingredients, servings: recipe.servings, targetServings: target)
    }

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    hero
                    titleBlock
                    if !recipe.ingredients.isEmpty {
                        ingredientsBlock
                    }
                    if !recipe.steps.isEmpty {
                        stepsBlock
                    }
                    if !recipe.notes.isEmpty {
                        notesBlock
                    }
                    if !recipe.fromName.isEmpty {
                        Text("参考自 \(recipe.fromName)")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
            }
        }
        .navigationTitle("菜谱详情")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Menu {
                    Button {
                        showShareScreen = true
                    } label: {
                        Label("分享", systemImage: "square.and.arrow.up")
                    }
                    if canEdit {
                        Button {
                            editorTarget = EditorTarget(draft: RecipeDraft.from(recipe: recipe))
                        } label: {
                            Label("编辑菜谱", systemImage: "square.and.pencil")
                        }
                        Button(role: .destructive) {
                            showDeleteConfirm = true
                        } label: {
                            Label("删除菜谱", systemImage: "trash")
                        }
                    } else {
                        Button {
                            copyRecipe()
                        } label: {
                            Label(copied ? "已添加到我的菜谱" : (copying ? "正在添加…" : "添加到我的菜谱"), systemImage: copied ? "checkmark" : "plus")
                        }
                        .disabled(copying || copied)
                        Button {
                            showReportDialog = true
                        } label: {
                            Label("举报", systemImage: "exclamationmark.triangle")
                        }
                        if !recipe.authorId.isEmpty {
                            Button {
                                showBlockConfirm = true
                            } label: {
                                Label("拉黑作者", systemImage: "hand.raised")
                            }
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .navigationDestination(isPresented: $showShareScreen) {
            RecipeShareView(recipe: recipe)
                .toolbar(.visible, for: .navigationBar)
        }
        .navigationDestination(isPresented: $showAuthorProfile) {
            UserProfileView(userId: recipe.authorId)
                .toolbar(.visible, for: .navigationBar)
        }
        .confirmationDialog("举报原因", isPresented: $showReportDialog, titleVisibility: .visible) {
            ForEach(["垃圾广告", "色情低俗", "违法违规", "侵权抄袭", "其他"], id: \.self) { reason in
                Button(reason) { submitReport(reason) }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("举报后管理员会核实处理，恶意举报可能会被限制使用。")
        }
        .confirmationDialog("拉黑作者？", isPresented: $showBlockConfirm, titleVisibility: .visible) {
            Button("拉黑并隐藏他的菜谱", role: .destructive) { blockAuthor() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("拉黑后，广场和列表里将不再显示这位作者（\(recipe.authorName)）的菜谱；可以随时在「设置 → 黑名单」里解除。")
        }
        .navigationDestination(isPresented: Binding(
            get: { editorTarget != nil },
            set: { if !$0 { editorTarget = nil } }
        )) {
            if let target = editorTarget {
                EditorView(draft: target.draft) {
                    onChange()
                }
                .toolbar(.visible, for: .navigationBar)
            }
        }
        .navigationDestination(isPresented: $showTimerSheet) {
            StepTimerSheet(timer: timerModel)
                .toolbar(.visible, for: .navigationBar)
        }
        .confirmationDialog("确定删除这道菜谱？", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button("删除", role: .destructive) {
                deleteRecipe()
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("删除后菜谱广场和列表里都不再显示。")
        }
        .alert("提示", isPresented: Binding(
            get: { !alertText.isEmpty },
            set: { if !$0 { alertText = "" } }
        )) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text(alertText)
        }
        .onAppear {
            liked = recipe.liked
            likeCount = recipe.likes
        }
        .task(id: recipe.authorId) {
            await loadAuthor()
        }
    }

    private var hero: some View {
        Group {
            if let cover = recipe.coverId {
                RecipePhoto(id: cover, thumb: false, title: recipe.title)
            } else {
                ZStack {
                    Theme.paperDeep
                    Text(String(recipe.title.prefix(1)))
                        .font(.system(size: 72, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .frame(height: 210)
        .frame(maxWidth: .infinity)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .padding(.top, 8)
    }

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(recipe.title)
                .font(.system(size: 27, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 8) {
                if !recipe.servings.isEmpty {
                    if let base = parsedServings {
                        Button {
                            scalingOpen.toggle()
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "person.2")
                                    .font(.system(size: 11))
                                Text(servingLabel(base))
                                    .font(.system(size: 12, weight: (chosenServings != nil) ? .semibold : .regular))
                                    .lineLimit(1)
                                Image(systemName: scalingOpen ? "chevron.up" : "chevron.down")
                                    .font(.system(size: 9, weight: .semibold))
                            }
                            .foregroundStyle(chosenServings == nil ? Theme.muted : Theme.accent)
                            .padding(.horizontal, 10)
                            .frame(height: 28)
                            .background(Theme.card)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(chosenServings == nil ? Theme.line : Theme.accent.opacity(0.4), lineWidth: 1))
                        }
                        .buttonStyle(FullHitButtonStyle())
                    } else {
                        metaChip(icon: "person.2", text: recipe.servings)
                    }
                }
                if !recipe.time.isEmpty {
                    metaChip(icon: "clock", text: recipe.time)
                }
                metaChip(icon: "list.number", text: "\(recipe.steps.count) 步")
            }

            if let base = parsedServings, scalingOpen {
                let options = Array(Set([2.0, 4.0, 6.0, base.servings])).filter { $0 >= 1 }.sorted()
                HStack(spacing: 8) {
                    ForEach(options, id: \.self) { value in
                        let active = (chosenServings ?? base.servings) == value
                        Button {
                            chosenServings = value == base.servings ? nil : value
                        } label: {
                            Text("\(formatServings(value)) 人份")
                                .font(.system(size: 12, weight: active ? .semibold : .regular))
                                .foregroundStyle(active ? .white : Theme.ink)
                                .padding(.horizontal, 11)
                                .frame(height: 30)
                                .background(active ? Theme.accent : Theme.card)
                                .clipShape(Capsule())
                                .overlay(Capsule().stroke(active ? Color.clear : Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(FullHitButtonStyle())
                    }
                }
            }

            if !recipe.tags.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(recipe.tags, id: \.self) { tag in
                            Text(tag)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 10)
                                .frame(height: 26)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                        }
                    }
                }
            }

            HStack(spacing: 8) {
                Button {
                    if !recipe.authorId.isEmpty { showAuthorProfile = true }
                } label: {
                    HStack(spacing: 9) {
                        if let author {
                            SocialAvatar(user: author, size: 38)
                        } else {
                            ZStack {
                                Circle().fill(Theme.paperDeep)
                                Text(String((recipe.authorName.isEmpty ? "作" : recipe.authorName).prefix(1)))
                                    .font(.system(size: 15, weight: .bold, design: .serif))
                                    .foregroundStyle(Theme.accent)
                            }
                            .frame(width: 38, height: 38)
                            .overlay(Circle().stroke(Theme.line, lineWidth: 1))
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(author?.displayName ?? (recipe.authorName.isEmpty ? "作者" : recipe.authorName))
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            Text(author.map { "@\($0.username) · \($0.levelName ?? "新手")" } ?? (recipe.authorId.isEmpty ? "原创菜谱" : "查看主页"))
                                .font(.system(size: 11.5))
                                .foregroundStyle(Theme.muted)
                                .lineLimit(1)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(recipe.authorId.isEmpty)

                Spacer(minLength: 0)

                if !recipe.authorId.isEmpty && recipe.authorId != (auth.user?.id ?? "") {
                    Button {
                        Task { await toggleAuthorFollow() }
                    } label: {
                        Text(authorFollowing ? "已关注" : "关注")
                            .font(.system(size: 12, weight: authorFollowing ? .medium : .semibold))
                            .foregroundStyle(authorFollowing ? Theme.ink : Theme.onAccent)
                            .padding(.horizontal, 12)
                            .frame(height: 28)
                            .background(authorFollowing ? Theme.card : Theme.accent)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(authorFollowing ? Theme.line : Color.clear, lineWidth: 1))
                    }
                    .buttonStyle(FullHitButtonStyle())
                    .disabled(authorBusy)
                }

                Button {
                    Task { await toggleLike() }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: liked ? "heart.fill" : "heart")
                            .font(.system(size: 12, weight: .medium))
                        Text("\(likeCount)")
                            .font(.system(size: 12, weight: .medium))
                    }
                    .foregroundStyle(liked ? Theme.accent : Theme.muted)
                    .padding(.horizontal, 10)
                    .frame(height: 28)
                    .background(Theme.card)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(liked ? Theme.accent.opacity(0.4) : Theme.line, lineWidth: 1))
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(likeBusy)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private func loadAuthor() async {
        guard !recipe.authorId.isEmpty else { return }
        if let res = try? await APIClient.shared.socialProfile(userId: recipe.authorId) {
            author = res.user
            authorFollowing = res.user.isFollowing ?? false
        }
    }

    private func toggleAuthorFollow() async {
        guard !authorBusy else { return }
        authorBusy = true
        defer { authorBusy = false }
        if let res = try? await APIClient.shared.toggleFollow(userId: recipe.authorId) {
            authorFollowing = res.following ?? !authorFollowing
        }
    }

    private func toggleLike() async {
        guard !likeBusy else { return }
        likeBusy = true
        defer { likeBusy = false }
        if let res = try? await APIClient.shared.toggleRecipeLike(recipeId: recipe.id) {
            liked = res.liked ?? !liked
            likeCount = res.likes ?? likeCount
            onChange()
        }
    }

    private func servingLabel(_ base: (servings: Double, raw: String)) -> String {
        if let chosen = chosenServings, abs(chosen - base.servings) > 0.001 {
            return "\(formatServings(chosen)) 人份（原方 \(base.raw)）"
        }
        return recipe.servings
    }

    private func formatServings(_ value: Double) -> String {
        if abs(value - value.rounded()) < 0.001 { return String(Int(value.rounded())) }
        return String(format: "%g", value)
    }

    private func metaChip(icon: String, text: String) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 11))
            Text(text)
                .font(.system(size: 12))
                .lineLimit(1)
        }
        .foregroundStyle(Theme.muted)
        .padding(.horizontal, 10)
        .frame(height: 28)
        .background(Theme.card)
        .clipShape(Capsule())
        .overlay(Capsule().stroke(Theme.line, lineWidth: 1))
    }

    private var ingredientsBlock: some View {
        let sections = IngredientGroup.grouped(recipe.ingredients)
        return VStack(alignment: .leading, spacing: 10) {
            SectionTitle("食材", detail: "\(recipe.ingredients.count) 种")
            VStack(spacing: 0) {
                ForEach(Array(sections.enumerated()), id: \.element.id) { sectionIndex, section in
                    HStack(alignment: .firstTextBaseline) {
                        Text(section.title)
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(Theme.accent)
                        Spacer()
                        Text("\(section.items.count) 种")
                            .font(.system(size: 11))
                            .foregroundStyle(Theme.muted)
                    }
                    .padding(.horizontal, 14)
                    .padding(.top, 11)
                    .padding(.bottom, 5)

                    ForEach(Array(section.items.enumerated()), id: \.element.id) { pos, entry in
                        let index = entry.index
                        let item = entry.ingredient
                        let shown = scaled?.ingredients[safe: index]
                        let amount = shown?.amount ?? item.amount
                        let byTaste = shown?.note == "按口味加"
                        VStack(spacing: 0) {
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text(item.name)
                                    .font(.system(size: 15))
                                    .foregroundStyle(Theme.ink)
                                Rectangle()
                                    .fill(Theme.line)
                                    .frame(height: 1)
                                    .frame(maxWidth: .infinity)
                                Text(amount.isEmpty ? "—" : amount)
                                    .font(.system(size: 14))
                                    .foregroundStyle(byTaste || amount.isEmpty ? Theme.muted : Theme.ink)
                                    .lineLimit(1)
                                if byTaste {
                                    Text("按口味加")
                                        .font(.system(size: 11))
                                        .foregroundStyle(Theme.muted)
                                }
                                Button {
                                    subOpenIndex = subOpenIndex == index ? nil : index
                                } label: {
                                    Text("换")
                                        .font(.system(size: 11, weight: .semibold))
                                        .foregroundStyle(Theme.accent)
                                        .padding(.horizontal, 8)
                                        .frame(height: 22)
                                        .background(Theme.paperDeep)
                                        .clipShape(Capsule())
                                }
                                .buttonStyle(FullHitButtonStyle())
                            }
                            .padding(.horizontal, 14)
                            .padding(.vertical, 11)

                            if subOpenIndex == index {
                                substituteList(for: item.name)
                                    .padding(.horizontal, 14)
                                    .padding(.bottom, 12)
                            }
                        }
                        if pos < section.items.count - 1 {
                            Rectangle()
                                .fill(Theme.line)
                                .frame(height: 1)
                                .padding(.leading, 14)
                        }
                    }

                    if sectionIndex < sections.count - 1 {
                        Rectangle()
                            .fill(Theme.line)
                            .frame(height: 1)
                    }
                }
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
            if let vague = scaled?.vague, !vague.isEmpty {
                Text("\(vague.joined(separator: "、")) 按口味加")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    @ViewBuilder
    private func substituteList(for name: String) -> some View {
        let list = Substitutes.find(name)
        VStack(alignment: .leading, spacing: 8) {
            if list.isEmpty {
                Text("没查到替代")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
            } else {
                ForEach(list) { item in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text("可用 \(item.to) 代替")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                            Text(item.ratio)
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 6)
                                .frame(height: 20)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                            Text(kindLabel(item.kind))
                                .font(.system(size: 11))
                                .foregroundStyle(Theme.muted)
                        }
                        if !item.note.isEmpty {
                            Text(item.note)
                                .font(.system(size: 12))
                                .lineSpacing(2)
                                .foregroundStyle(Theme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(Theme.paperDeep.opacity(0.6))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func kindLabel(_ kind: String) -> String {
        switch kind {
        case "adjust": return "需要调整"
        case "omit": return "可以不放"
        default: return "可直接替代"
        }
    }

    private var stepsBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("做法", detail: "\(recipe.steps.count) 步")
            VStack(spacing: 10) {
                ForEach(Array(recipe.steps.enumerated()), id: \.offset) { index, step in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(alignment: .top, spacing: 12) {
                            Text("\(index + 1)")
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(Theme.onAccent)
                                .frame(width: 24, height: 24)
                                .background(Theme.accent)
                                .clipShape(Circle())
                            Text(step)
                                .font(.system(size: 15))
                                .lineSpacing(4)
                                .foregroundStyle(Theme.ink)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        if let duration = StepDuration.first(step) {
                            Button {
                                timerModel.start(seconds: duration.seconds, label: duration.raw)
                                showTimerSheet = true
                            } label: {
                                HStack(spacing: 5) {
                                    Image(systemName: "timer")
                                        .font(.system(size: 12, weight: .semibold))
                                    Text(duration.raw)
                                        .font(.system(size: 12, weight: .semibold))
                                }
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 10)
                                .frame(height: 28)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                            }
                            .buttonStyle(FullHitButtonStyle())
                            .padding(.leading, 36)
                        }
                    }
                    .padding(14)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
                }
            }
        }
    }

    private var notesBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("备注")
            Text(recipe.notes)
                .font(.system(size: 14))
                .lineSpacing(5)
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }

    private func submitReport(_ reason: String) {
        if reporting { return }
        reporting = true
        Task { @MainActor in
            do {
                try await APIClient.shared.reportRecipe(id: recipe.id, reason: reason, detail: "")
                alertText = "已提交举报，管理员会尽快核实处理。"
            } catch let error as APIClient.APIError {
                alertText = error.message
            } catch {
                alertText = "举报失败，稍后再试"
            }
            reporting = false
        }
    }

    private func blockAuthor() {
        if blocking || recipe.authorId.isEmpty { return }
        blocking = true
        Task { @MainActor in
            do {
                try await APIClient.shared.blockUser(recipe.authorId)
                alertText = "已拉黑该作者，他的菜谱将不再显示。"
                onChange()
                dismiss()
            } catch let error as APIClient.APIError {
                alertText = error.message
            } catch {
                alertText = "操作失败，稍后再试"
            }
            blocking = false
        }
    }

    private func copyRecipe() {
        if copying || copied { return }
        copying = true
        Task { @MainActor in
            do {
                _ = try await APIClient.shared.copyRecipe(recipe)
                copying = false
                copied = true
                onChange()
            } catch let error as APIClient.APIError {
                copying = false
                alertText = error.message
            } catch {
                copying = false
                alertText = "添加失败，稍后再试"
            }
        }
    }

    private func deleteRecipe() {
        if deleting { return }
        deleting = true
        Task { @MainActor in
            do {
                try await APIClient.shared.deleteRecipe(id: recipe.id)
                deleting = false
                onChange()
                dismiss()
            } catch let error as APIClient.APIError {
                deleting = false
                alertText = error.message
            } catch {
                deleting = false
                alertText = "删除失败，稍后再试"
            }
        }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

final class StepTimerModel: ObservableObject {
    @Published var label = ""
    @Published var remaining: Double = 0
    @Published var running = false
    @Published var total: Double = 0

    private var deadline: Date?
    private var ticker: Timer?

    var isDone: Bool {
        !running && remaining <= 0 && total > 0
    }

    func start(seconds: Double, label: String) {
        total = max(1, seconds)
        remaining = total
        self.label = label
        deadline = Date().addingTimeInterval(total)
        running = true
        schedule()
    }

    private func schedule() {
        ticker?.invalidate()
        let timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            DispatchQueue.main.async { self?.tick() }
        }
        RunLoop.main.add(timer, forMode: .common)
        ticker = timer
    }

    private func tick() {
        guard running, let endDate = deadline else { return }
        remaining = max(0, endDate.timeIntervalSinceNow)
        if remaining <= 0 {
            running = false
            ticker?.invalidate()
            ticker = nil
            deadline = nil
            AudioServicesPlaySystemSound(1007)
        }
    }

    func pause() {
        guard running else { return }
        tick()
        running = false
        deadline = nil
        ticker?.invalidate()
        ticker = nil
    }

    func resume() {
        guard !running, remaining > 0 else { return }
        deadline = Date().addingTimeInterval(max(1, remaining))
        running = true
        schedule()
    }

    func reset() {
        guard total > 0 else { return }
        remaining = total
        deadline = Date().addingTimeInterval(total)
        running = true
        schedule()
    }

    func stop() {
        running = false
        deadline = nil
        ticker?.invalidate()
        ticker = nil
        remaining = 0
        total = 0
    }

    deinit {
        ticker?.invalidate()
    }
}

struct StepTimerSheet: View {
    @ObservedObject var timer: StepTimerModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            SkinBackground()
            VStack(spacing: 16) {
                Text(timer.isDone ? "时间到" : StepDuration.formatClock(timer.remaining))
                    .font(.system(size: 46, weight: .bold, design: .rounded))
                    .foregroundStyle(timer.isDone ? Theme.accent : Theme.ink)
                Text(timer.label.isEmpty ? "计时" : timer.label)
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.muted)
                HStack(spacing: 10) {
                    if timer.running {
                        timerButton("暂停", icon: "pause") { timer.pause() }
                    } else {
                        timerButton("继续", icon: "play") { timer.resume() }
                            .disabled(timer.isDone)
                    }
                    timerButton("重开", icon: "arrow.counterclockwise") { timer.reset() }
                    if timer.isDone {
                        timerButton("好的", icon: "checkmark", primary: true) {
                            timer.stop()
                            dismiss()
                        }
                    } else {
                        timerButton("关闭", icon: "xmark") {
                            dismiss()
                        }
                    }
                }
                .padding(.top, 6)
            }
            .padding(24)
        }
        .navigationTitle("计时")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func timerButton(_ title: String, icon: String, primary: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.system(size: 12, weight: .semibold))
                Text(title)
                    .font(.system(size: 13, weight: .semibold))
            }
            .foregroundStyle(primary ? .white : Theme.ink)
            .padding(.horizontal, 13)
            .frame(height: 40)
            .background(primary ? Theme.accent : Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(primary ? Color.clear : Theme.line, lineWidth: 1)
            )
        }
        .buttonStyle(FullHitButtonStyle())
    }
}
