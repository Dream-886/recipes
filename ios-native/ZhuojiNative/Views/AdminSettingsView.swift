import SwiftUI

struct AdminSettingsHubView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("管理员设置")
            VStack(spacing: 0) {
                hubLink(icon: "paintpalette", title: "界面风格") {
                    AppearanceSettingsView()
                }
                divider
                hubLink(icon: "person.crop.circle", title: "账号") {
                    AccountSettingsView()
                }
                divider
                hubLink(icon: "sparkles", title: "AI 与额度") {
                    AISettingsView()
                }
                divider
                hubLink(icon: "info.circle", title: "内容") {
                    ContentSettingsView()
                }
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private var divider: some View {
        Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
    }

    private func hubLink<Destination: View>(icon: String, title: String, @ViewBuilder destination: @escaping () -> Destination) -> some View {
        NavigationLink(destination: destination()) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 16))
                    .foregroundStyle(Theme.accent)
                    .frame(width: 28)
                Text(title)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(Theme.ink)
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Theme.muted.opacity(0.5))
            }
            .padding(.horizontal, 14)
            .frame(height: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private let skinOptions: [(id: String, name: String)] = [
    ("paper", "暖纸手记"),
    ("pocket", "磨砂收纳"),
    ("glass", "暖橙玻璃"),
]

// MARK: - 界面风格

struct AppearanceSettingsView: View {
    @EnvironmentObject private var auth: AuthStore

    @State private var skin = "paper"
    @State private var shareStyle = "j"
    @State private var loading = true
    @State private var busy = false
    @State private var errorText = ""

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("全站界面风格")
                        VStack(spacing: 0) {
                            ForEach(Array(skinOptions.enumerated()), id: \.offset) { index, item in
                                Button {
                                    save(AdminSettingsPatch(skin: item.id))
                                } label: {
                                    HStack(spacing: 12) {
                                        let swatch = Theme.palette(for: item.id)
                                        ZStack {
                                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                .fill(swatch.background)
                                                .frame(width: 38, height: 32)
                                            Circle()
                                                .fill(swatch.accent)
                                                .frame(width: 12, height: 12)
                                        }
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                .stroke(Theme.line, lineWidth: 1)
                                        )
                                        Text(item.name)
                                            .font(.system(size: 15, weight: skin == item.id ? .semibold : .regular))
                                            .foregroundStyle(Theme.ink)
                                        Spacer()
                                        if skin == item.id {
                                            Image(systemName: "checkmark")
                                                .font(.system(size: 13, weight: .bold))
                                                .foregroundStyle(Theme.accent)
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .frame(height: 48)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                if index < skinOptions.count - 1 {
                                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                                }
                            }
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("全站分享页风格")
                        VStack(spacing: 0) {
                            ForEach(Array(ShareStyleTheme.all.enumerated()), id: \.element.id) { index, item in
                                Button {
                                    save(AdminSettingsPatch(shareStyle: item.id))
                                } label: {
                                    HStack(spacing: 12) {
                                        HStack(spacing: 2) {
                                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                                .fill(item.background)
                                                .frame(width: 18, height: 28)
                                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                                .fill(item.accent)
                                                .frame(width: 14, height: 28)
                                        }
                                        .padding(3)
                                        .background(Theme.paperDeep)
                                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                        Text(item.label)
                                            .font(.system(size: 15, weight: shareStyle == item.id ? .semibold : .regular))
                                            .foregroundStyle(Theme.ink)
                                        Spacer()
                                        if shareStyle == item.id {
                                            Image(systemName: "checkmark")
                                                .font(.system(size: 13, weight: .bold))
                                                .foregroundStyle(Theme.accent)
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .frame(height: 56)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                if index < ShareStyleTheme.all.count - 1 {
                                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                                }
                            }
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }
                    if busy {
                        HStack {
                            Spacer()
                            ProgressView().tint(Theme.accent)
                            Spacer()
                        }
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("界面风格")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await load()
        }
    }

    private func load() async {
        if let res: AdminSettings = try? await APIClient.shared.get("/api/admin/settings") {
            skin = res.skin ?? skin
            shareStyle = res.shareStyle ?? shareStyle
        }
        loading = false
    }

    private func save(_ patch: AdminSettingsPatch) {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post("/api/admin/settings", body: patch)
                if let value = res.skin {
                    skin = value
                    auth.skin = value
                    SkinState.current = value
                }
                if let value = res.shareStyle {
                    shareStyle = value
                    auth.shareStyle = value
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }
}

// MARK: - 账号

struct AccountSettingsView: View {
    @State private var regMode = "open"
    @State private var regCode = ""
    @State private var titles: [TitleItem] = []
    @State private var newTitle = ""
    @State private var newTitleAdminOnly = false
    @State private var busy = false
    @State private var errorText = ""
    @State private var statusText = ""

    private let regModes: [(id: String, name: String)] = [
        ("open", "直接注册"),
        ("code", "邀请码注册"),
        ("review", "管理员审核"),
    ]

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if !errorText.isEmpty {
                        Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                    }
                    if !statusText.isEmpty {
                        Text(statusText).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("注册方式")
                        VStack(spacing: 0) {
                            ForEach(Array(regModes.enumerated()), id: \.offset) { index, item in
                                Button {
                                    regMode = item.id
                                } label: {
                                    HStack {
                                        Text(item.name)
                                            .font(.system(size: 15, weight: regMode == item.id ? .semibold : .regular))
                                            .foregroundStyle(Theme.ink)
                                        Spacer()
                                        if regMode == item.id {
                                            Image(systemName: "checkmark")
                                                .font(.system(size: 13, weight: .bold))
                                                .foregroundStyle(Theme.accent)
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .frame(height: 48)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                if index < regModes.count - 1 {
                                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                                }
                            }
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )

                        if regMode == "code" {
                            HStack(spacing: 10) {
                                adminField {
                                    TextField("邀请码", text: $regCode)
                                        .textInputAutocapitalization(.characters)
                                        .autocorrectionDisabled()
                                }
                                Button("保存") {
                                    saveRegistration()
                                }
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 18)
                                .frame(height: 46)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .disabled(busy)
                            }
                        } else {
                            Button("保存注册方式") {
                                saveRegistration()
                            }
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .disabled(busy)
                        }
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle("称号管理", detail: "\(titles.count) 个")
                        VStack(spacing: 0) {
                            ForEach(Array(titles.enumerated()), id: \.element.id) { index, item in
                                HStack(spacing: 10) {
                                    Text(item.name)
                                        .font(.system(size: 15))
                                        .foregroundStyle(Theme.ink)
                                    if (item.adminOnly ?? 0) != 0 {
                                        Text("仅管理员")
                                            .font(.system(size: 10, weight: .semibold))
                                            .foregroundStyle(Theme.muted)
                                            .padding(.horizontal, 7)
                                            .frame(height: 20)
                                            .background(Theme.paperDeep)
                                            .clipShape(Capsule())
                                    }
                                    Spacer()
                                    Button {
                                        deleteTitle(item)
                                    } label: {
                                        Image(systemName: "trash")
                                            .font(.system(size: 14))
                                            .foregroundStyle(Theme.danger)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(busy)
                                }
                                .padding(.horizontal, 14)
                                .frame(height: 48)
                                if index < titles.count - 1 {
                                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
                                }
                            }
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )

                        adminField {
                            TextField("新称号", text: $newTitle)
                        }
                        Toggle("仅管理员可选", isOn: $newTitleAdminOnly)
                            .font(.system(size: 14))
                            .tint(Theme.accent)
                        Button("添加称号") {
                            addTitle()
                        }
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .disabled(busy || newTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("账号")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await load()
        }
    }

    @ViewBuilder
    private func adminField<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .font(.system(size: 15))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }

    private func load() async {
        if let res: AdminSettings = try? await APIClient.shared.get("/api/admin/settings") {
            regMode = res.regMode ?? regMode
            regCode = res.regCode ?? ""
            titles = res.titles ?? []
        }
    }

    private func saveRegistration() {
        if busy { return }
        busy = true
        errorText = ""
        statusText = ""
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post(
                    "/api/admin/settings",
                    body: AdminSettingsPatch(regMode: regMode, regCode: regCode)
                )
                regMode = res.regMode ?? regMode
                regCode = res.regCode ?? regCode
                statusText = "已保存"
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                    if statusText == "已保存" { statusText = "" }
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }

    private func addTitle() {
        let name = newTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: TitlesResponse = try await APIClient.shared.post(
                    "/api/admin/titles",
                    body: TitleAddBody(name: name, adminOnly: newTitleAdminOnly)
                )
                titles = res.titles
                newTitle = ""
                newTitleAdminOnly = false
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "添加失败，稍后再试"
            }
            busy = false
        }
    }

    private func deleteTitle(_ item: TitleItem) {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let path = "/api/admin/titles/" + item.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
                let res: TitlesResponse = try await APIClient.shared.delete(path)
                titles = res.titles
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "删除失败，稍后再试"
            }
            busy = false
        }
    }
}

// MARK: - AI 与额度

struct AISettingsView: View {
    @State private var quota: AdminQuota?
    @State private var covers: AdminCoversResponse?
    @State private var imageModel = "4.0"
    @State private var aiCoverEnabled = true
    @State private var registerLimit = ""
    @State private var loginLimit = ""
    @State private var recoverLimit = ""
    @State private var aiLimit = ""
    @State private var photoLimit = ""
    @State private var busy = false
    @State private var jobRunning = false
    @State private var jobNote = ""
    @State private var errorText = ""
    @State private var statusText = ""
    @State private var loading = true

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if !errorText.isEmpty {
                        Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                    }
                    if !statusText.isEmpty {
                        Text(statusText).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }

                    quotaSection
                    limitsSection
                    coverSection
                }
                .padding(16)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle("AI 与额度")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await loadAll()
        }
    }

    private func money(_ value: Double?) -> String {
        guard let value else { return "—" }
        return String(format: "¥%.2f", value)
    }

    private var quotaSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("豆包额度")
            VStack(alignment: .leading, spacing: 12) {
                Text(money(quota?.balance?.available))
                    .font(.system(size: 32, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.ink)
                HStack(spacing: 14) {
                    Text("现金 \(money(quota?.balance?.cash))")
                    Text("冻结 \(money(quota?.balance?.freeze))")
                    Text("欠费 \(money(quota?.balance?.arrears))")
                }
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
                if let error = quota?.error, !error.isEmpty {
                    Text(error).font(.system(size: 12)).foregroundStyle(Theme.danger)
                }
                Rectangle().fill(Theme.line).frame(height: 1)
                VStack(alignment: .leading, spacing: 4) {
                    Text("本月识别 \(quota?.usage?.month?.calls ?? 0) 次 · token \(quota?.usage?.month?.total ?? 0)")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.ink)
                    if let free = quota?.free {
                        Text("主模型免费额度：剩 \(free.remaining ?? 0) / 共 \(free.total ?? 0) token")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    if let lite = quota?.lite?.free {
                        Text("复核模型免费额度：剩 \(lite.remaining ?? 0) / 共 \(lite.total ?? 0) token")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                }
                Button("刷新额度") {
                    Task { await loadQuota() }
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .disabled(loading)
            }
            .warmCard(radius: 18, padding: 16)
        }
    }

    private var limitsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("频率限制")
            Text("填 0 表示不限制。注册、登录、恢复码按次/小时，AI 识别按次/天，照片上传按次/小时。")
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
            VStack(spacing: 10) {
                limitRow("注册", text: $registerLimit)
                limitRow("登录", text: $loginLimit)
                limitRow("恢复码", text: $recoverLimit)
                limitRow("AI 识别", text: $aiLimit)
                limitRow("照片上传", text: $photoLimit)
            }
            Button("保存频率限制") {
                saveLimits()
            }
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: 46)
            .background(Theme.accent)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .disabled(busy)
        }
    }

    private func limitRow(_ label: String, text: Binding<String>) -> some View {
        HStack(spacing: 10) {
            Text(label)
                .font(.system(size: 14))
                .foregroundStyle(Theme.ink)
                .frame(width: 72, alignment: .leading)
            TextField("0", text: text)
                .font(.system(size: 15))
                .keyboardType(.numberPad)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
        }
    }

    private var coverModels: [CoverModelInfo] {
        if let models = covers?.models, !models.isEmpty { return models }
        return [
            CoverModelInfo(id: "4.0", label: "Seedream 4.0"),
            CoverModelInfo(id: "5.0-flash", label: "Seedream 5.0-flash"),
            CoverModelInfo(id: "5.5", label: "Seedream 5.5"),
        ]
    }

    private var coverSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("AI 配图")
            Text("无图菜谱保存后自动生成封面；4.0 有 200 张免费额度，5.0-flash 与 5.5 按量计费。")
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: 10) {
                Picker("配图模型", selection: $imageModel) {
                    ForEach(coverModels) { model in
                        Text(model.label).tag(model.id)
                    }
                }
                .pickerStyle(.segmented)

                Toggle("启用 AI 配图", isOn: $aiCoverEnabled)
                    .font(.system(size: 14))
                    .tint(Theme.accent)

                if let models = covers?.quota?.models {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(models) { model in
                            Text(coverQuotaText(model))
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                        }
                    }
                }

                Button("保存 AI 配图设置") {
                    saveCoverSettings()
                }
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 46)
                .background(Theme.accent)
                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .disabled(busy || jobRunning)
            }
            .warmCard(radius: 18, padding: 14)

            VStack(alignment: .leading, spacing: 10) {
                SectionTitle("无图菜谱", detail: "共 \(covers?.total ?? 0) 道 · 缺封面 \(covers?.missing ?? 0) 道")
                if let items = covers?.items, !items.isEmpty {
                    Button(jobRunning ? jobNote : "一键补齐缺封面") {
                        generateAllMissing()
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 44)
                    .background((jobRunning || (covers?.missing ?? 0) == 0) ? Theme.muted.opacity(0.45) : Theme.accent)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .disabled(jobRunning || (covers?.missing ?? 0) == 0)

                    ForEach(Array(items.prefix(30))) { item in
                        HStack(spacing: 10) {
                            Text(item.title)
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            if item.hasCover == true {
                                Text("有封面")
                                    .font(.system(size: 10, weight: .semibold))
                                    .foregroundStyle(Theme.muted)
                                    .padding(.horizontal, 6)
                                    .frame(height: 20)
                                    .background(Theme.paperDeep)
                                    .clipShape(Capsule())
                            }
                            Spacer()
                            Button(item.hasCover == true ? "重新生成" : "生成") {
                                generateOne(item, force: item.hasCover == true)
                            }
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(Theme.accent)
                            .disabled(jobRunning)
                        }
                        .padding(.horizontal, 12)
                        .frame(height: 44)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                    }
                } else {
                    Text("没有无图菜谱")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
    }

    private func coverQuotaText(_ model: ImageQuotaModel) -> String {
        let used = model.used ?? 0
        let total = model.freeTotal ?? 0
        if total > 0 {
            return "\(model.label)：已用 \(used) 张 · 免费剩 \(model.freeRemaining ?? 0) / \(total)"
        }
        return "\(model.label)：已用 \(used) 张 · 按量计费"
    }

    private func loadAll() async {
        loading = true
        await loadSettings()
        await loadQuota()
        await loadCovers()
        loading = false
    }

    private func loadSettings() async {
        if let res: AdminSettings = try? await APIClient.shared.get("/api/admin/settings") {
            imageModel = res.imageModel ?? imageModel
            aiCoverEnabled = res.aiCoverEnabled ?? aiCoverEnabled
            if let limits = res.limits {
                registerLimit = "\(limits.register ?? 0)"
                loginLimit = "\(limits.login ?? 0)"
                recoverLimit = "\(limits.recover ?? 0)"
                aiLimit = "\(limits.ai ?? 0)"
                photoLimit = "\(limits.photo ?? 0)"
            }
        }
    }

    private func loadQuota() async {
        if let res: AdminQuota = try? await APIClient.shared.get("/api/admin/ai/quota", timeout: 20) {
            quota = res
        }
    }

    private func loadCovers() async {
        if let res: AdminCoversResponse = try? await APIClient.shared.get("/api/admin/ai/covers", timeout: 20) {
            covers = res
            if let model = res.model, !model.isEmpty { imageModel = model }
            if let enabled = res.aiCoverEnabled { aiCoverEnabled = enabled }
        }
    }

    private func saveLimits() {
        if busy { return }
        busy = true
        errorText = ""
        let limits: [String: Int] = [
            "register": Int(registerLimit) ?? 0,
            "login": Int(loginLimit) ?? 0,
            "recover": Int(recoverLimit) ?? 0,
            "ai": Int(aiLimit) ?? 0,
            "photo": Int(photoLimit) ?? 0,
        ]
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post(
                    "/api/admin/settings",
                    body: AdminSettingsPatch(limits: limits)
                )
                if let value = res.limits {
                    registerLimit = "\(value.register ?? 0)"
                    loginLimit = "\(value.login ?? 0)"
                    recoverLimit = "\(value.recover ?? 0)"
                    aiLimit = "\(value.ai ?? 0)"
                    photoLimit = "\(value.photo ?? 0)"
                }
                flash("频率限制已保存")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }

    private func saveCoverSettings() {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let _: AdminSettings = try await APIClient.shared.post(
                    "/api/admin/settings",
                    body: AdminSettingsPatch(imageModel: imageModel, aiCoverEnabled: aiCoverEnabled)
                )
                await loadCovers()
                flash("AI 配图设置已保存")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }

    private func generateAllMissing() {
        guard let items = covers?.items else { return }
        let targets = items.filter { $0.hasCover != true }
        guard !targets.isEmpty else { return }
        jobRunning = true
        errorText = ""
        Task { @MainActor in
            var done = 0
            for item in targets {
                jobNote = "正在生成 \(done + 1)/\(targets.count)…"
                do {
                    let _: AdminGenerateCoverResponse = try await APIClient.shared.post(
                        "/api/admin/ai/covers",
                        body: AdminCoverGenerateBody(recipeId: item.id, force: false),
                        timeout: 120
                    )
                    done += 1
                } catch let error as APIClient.APIError {
                    errorText = "生成到第 \(done + 1) 张失败：\(error.message)"
                    break
                } catch {
                    errorText = "生成到第 \(done + 1) 张失败"
                    break
                }
            }
            jobRunning = false
            jobNote = ""
            await loadCovers()
        }
    }

    private func generateOne(_ item: CoverItem, force: Bool) {
        if jobRunning { return }
        jobRunning = true
        jobNote = "生成中…"
        errorText = ""
        Task { @MainActor in
            do {
                let _: AdminGenerateCoverResponse = try await APIClient.shared.post(
                    "/api/admin/ai/covers",
                    body: AdminCoverGenerateBody(recipeId: item.id, force: force),
                    timeout: 120
                )
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "生成失败，稍后再试"
            }
            jobRunning = false
            jobNote = ""
            await loadCovers()
        }
    }

    private func flash(_ text: String) {
        statusText = text
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            if statusText == text { statusText = "" }
        }
    }
}

// MARK: - 内容

struct ContentSettingsView: View {
    @State private var notice: NoticeItem?
    @State private var title = ""
    @State private var bodyText = ""
    @State private var repeatNotice = false
    @State private var busy = false
    @State private var errorText = ""
    @State private var statusText = ""

    @State private var recEnabled = false
    @State private var recTitle = ""
    @State private var recText = ""
    @State private var recActionType = "none"
    @State private var recActionValue = ""
    @State private var recHasStart = false
    @State private var recStart = Date()
    @State private var recHasEnd = false
    @State private var recEnd = Date()

    @State private var actEnabled = false
    @State private var actTitle = ""
    @State private var actText = ""
    @State private var actButtonText = ""
    @State private var actActionType = "none"
    @State private var actActionValue = ""
    @State private var actOnce = true
    @State private var actHasStart = false
    @State private var actStart = Date()
    @State private var actHasEnd = false
    @State private var actEnd = Date()
    @State private var savingConfig = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SectionTitle("公告通知")
                    if let notice {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(notice.title ?? "公告")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                            Text(notice.body ?? "")
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                                .lineLimit(3)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(Theme.paperDeep)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    if !errorText.isEmpty {
                        Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                    }
                    if !statusText.isEmpty {
                        Text(statusText).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }
                    TextField("公告标题", text: $title)
                        .font(.system(size: 15))
                        .padding(.horizontal, 12)
                        .frame(minHeight: 46)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    TextEditor(text: $bodyText)
                        .font(.system(size: 14))
                        .scrollContentBackground(.hidden)
                        .frame(minHeight: 130)
                        .padding(10)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    Toggle("每次打开都显示", isOn: $repeatNotice)
                        .font(.system(size: 14))
                        .tint(Theme.accent)
                    HStack(spacing: 10) {
                        Button("发布公告") {
                            sendNotice()
                        }
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .disabled(busy || bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        Button("清除公告") {
                            clearNotice()
                        }
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Theme.danger)
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        .disabled(busy)
                    }

                    siteConfigSection
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("内容")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            if let res: NoticeResponse = try? await APIClient.shared.get("/api/admin/notice") {
                notice = res.notice
            }
            await loadSiteConfig()
        }
    }

    private var siteConfigSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionTitle("首页运营配置")

            VStack(alignment: .leading, spacing: 10) {
                Toggle("推荐位", isOn: $recEnabled)
                    .font(.system(size: 14, weight: .semibold))
                    .tint(Theme.accent)
                configField { TextField("推荐位标题（最多 40 字）", text: $recTitle) }
                configField { TextField("推荐位正文（最多 200 字）", text: $recText) }
                Picker("点击动作", selection: $recActionType) {
                    Text("不跳转").tag("none")
                    Text("打开菜谱").tag("recipe")
                    Text("去广场").tag("square")
                    Text("打开链接").tag("url")
                }
                if recActionType != "none" {
                    configField {
                        TextField(recActionType == "url" ? "https://…" : "菜谱 id / 留空", text: $recActionValue)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                dateWindow(startOn: $recHasStart, start: $recStart, endOn: $recHasEnd, end: $recEnd)
            }
            .warmCard(radius: 18, padding: 14)

            VStack(alignment: .leading, spacing: 10) {
                Toggle("活动弹窗", isOn: $actEnabled)
                    .font(.system(size: 14, weight: .semibold))
                    .tint(Theme.accent)
                configField { TextField("活动标题（最多 40 字）", text: $actTitle) }
                configField { TextField("活动正文（最多 200 字）", text: $actText) }
                configField { TextField("按钮文字（默认「知道了」）", text: $actButtonText) }
                Picker("按钮动作", selection: $actActionType) {
                    Text("不跳转").tag("none")
                    Text("打开菜谱").tag("recipe")
                    Text("去广场").tag("square")
                    Text("打开链接").tag("url")
                }
                if actActionType != "none" {
                    configField {
                        TextField(actActionType == "url" ? "https://…" : "菜谱 id / 留空", text: $actActionValue)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                Toggle("只显示一次", isOn: $actOnce)
                    .font(.system(size: 13))
                    .tint(Theme.accent)
                dateWindow(startOn: $actHasStart, start: $actStart, endOn: $actHasEnd, end: $actEnd)
            }
            .warmCard(radius: 18, padding: 14)

            Button(savingConfig ? "保存中…" : "保存运营配置") {
                saveSiteConfig()
            }
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: 46)
            .background(Theme.accent)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .disabled(savingConfig)
        }
    }

    @ViewBuilder
    private func configField<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .font(.system(size: 14))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }

    private func dateWindow(startOn: Binding<Bool>, start: Binding<Date>, endOn: Binding<Bool>, end: Binding<Date>) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("设置生效开始时间", isOn: startOn)
                .font(.system(size: 13))
                .tint(Theme.accent)
            if startOn.wrappedValue {
                DatePicker("开始", selection: start, displayedComponents: [.date, .hourAndMinute])
                    .font(.system(size: 13))
            }
            Toggle("设置生效结束时间", isOn: endOn)
                .font(.system(size: 13))
                .tint(Theme.accent)
            if endOn.wrappedValue {
                DatePicker("结束", selection: end, displayedComponents: [.date, .hourAndMinute])
                    .font(.system(size: 13))
            }
        }
    }

    private func loadSiteConfig() async {
        if let res: SiteConfigResponse = try? await APIClient.shared.get("/api/site/config") {
            let cfg = res.siteConfig
            if let rec = cfg?.recommend {
                recEnabled = rec.enabled ?? false
                recTitle = rec.title ?? ""
                recText = rec.text ?? ""
                let type = rec.actionType ?? "none"
                recActionType = ["none", "recipe", "square", "url"].contains(type) ? type : "none"
                recActionValue = rec.actionValue ?? ""
                let start = rec.startAt ?? 0
                let end = rec.endAt ?? 0
                recHasStart = start > 0
                if start > 0 { recStart = Date(timeIntervalSince1970: start / 1000) }
                recHasEnd = end > 0
                if end > 0 { recEnd = Date(timeIntervalSince1970: end / 1000) }
            }
            if let act = cfg?.activity {
                actEnabled = act.enabled ?? false
                actTitle = act.title ?? ""
                actText = act.text ?? ""
                actButtonText = act.buttonText ?? ""
                let type = act.actionType ?? "none"
                actActionType = ["none", "recipe", "square", "url"].contains(type) ? type : "none"
                actActionValue = act.actionValue ?? ""
                actOnce = act.once ?? true
                let start = act.startAt ?? 0
                let end = act.endAt ?? 0
                actHasStart = start > 0
                if start > 0 { actStart = Date(timeIntervalSince1970: start / 1000) }
                actHasEnd = end > 0
                if end > 0 { actEnd = Date(timeIntervalSince1970: end / 1000) }
            }
        }
    }

    private func saveSiteConfig() {
        if savingConfig { return }
        savingConfig = true
        errorText = ""
        let recStartMs = recHasStart ? recStart.timeIntervalSince1970 * 1000 : 0
        let recEndMs = recHasEnd ? recEnd.timeIntervalSince1970 * 1000 : 0
        let actStartMs = actHasStart ? actStart.timeIntervalSince1970 * 1000 : 0
        let actEndMs = actHasEnd ? actEnd.timeIntervalSince1970 * 1000 : 0
        let body = SiteConfigSaveBody(
            siteConfig: SiteConfigPayload(
                recommend: SiteRecommendPayload(
                    enabled: recEnabled,
                    title: recTitle.trimmingCharacters(in: .whitespacesAndNewlines),
                    text: recText.trimmingCharacters(in: .whitespacesAndNewlines),
                    actionType: recActionType,
                    actionValue: recActionValue.trimmingCharacters(in: .whitespacesAndNewlines),
                    startAt: recStartMs,
                    endAt: recEndMs
                ),
                activity: SiteActivityPayload(
                    enabled: actEnabled,
                    title: actTitle.trimmingCharacters(in: .whitespacesAndNewlines),
                    text: actText.trimmingCharacters(in: .whitespacesAndNewlines),
                    buttonText: actButtonText.trimmingCharacters(in: .whitespacesAndNewlines),
                    actionType: actActionType,
                    actionValue: actActionValue.trimmingCharacters(in: .whitespacesAndNewlines),
                    startAt: actStartMs,
                    endAt: actEndMs,
                    once: actOnce
                )
            )
        )
        Task { @MainActor in
            do {
                let res: SiteConfigSaveResponse = try await APIClient.shared.post("/api/admin/site/config", body: body)
                if res.siteConfig != nil {
                    statusText = "运营配置已保存"
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                        if statusText == "运营配置已保存" { statusText = "" }
                    }
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            savingConfig = false
        }
    }

    private func sendNotice() {
        if busy { return }
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let b = bodyText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !b.isEmpty else { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: NoticeResponse = try await APIClient.shared.post(
                    "/api/admin/notice",
                    body: AdminNoticeBody(title: t, body: b, once: !repeatNotice)
                )
                notice = res.notice
                title = ""
                bodyText = ""
                statusText = "公告已发布"
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                    if statusText == "公告已发布" { statusText = "" }
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "发布失败，稍后再试"
            }
            busy = false
        }
    }

    private func clearNotice() {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: NoticeResponse = try await APIClient.shared.delete("/api/admin/notice")
                notice = res.notice
                statusText = "公告已清除"
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "清除失败，稍后再试"
            }
            busy = false
        }
    }
}
