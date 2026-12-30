import SwiftUI
import PhotosUI
import UIKit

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
                divider
                hubLink(icon: "photo.on.rectangle.angled", title: "广场轮播") {
                    CarouselSettingsView()
                }
                divider
                hubLink(icon: "arrow.down.circle", title: "版本更新") {
                    UpdateSettingsView()
                }
                divider
                hubLink(icon: "doc.text", title: "意见反馈") {
                    FeedbackSettingsView()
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
        .buttonStyle(FullHitButtonStyle())
    }
}

private let skinOptions: [(id: String, name: String)] = [
    ("paper", "暖纸手记"),
    ("obsidian", "墨夜鎏金"),
    ("scrapbook", "水彩手账"),
    ("xstyle", "X 极简黑白"),
]

// MARK: - 界面风格

struct AppearanceSettingsView: View {
    @EnvironmentObject private var auth: AuthStore

    @State private var nativeSkin = "paper"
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
                                    save(AdminSettingsPatch(nativeSkin: item.id))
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
                                            .font(.system(size: 15, weight: nativeSkin == item.id ? .semibold : .regular))
                                            .foregroundStyle(Theme.ink)
                                        Spacer()
                                        if nativeSkin == item.id {
                                            Image(systemName: "checkmark")
                                                .font(.system(size: 13, weight: .bold))
                                                .foregroundStyle(Theme.accent)
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .frame(height: 48)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(FullHitButtonStyle())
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
                                .buttonStyle(FullHitButtonStyle())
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
        .task {
            await load()
        }
    }

    private func load() async {
        if let res: AdminSettings = try? await APIClient.shared.get("/api/admin/settings") {
            nativeSkin = res.nativeSkin ?? nativeSkin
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
                if let value = res.nativeSkin {
                    nativeSkin = value
                    auth.nativeSkin = value
                    SkinState.current = value
                }
                if let value = res.shareStyle {
                    shareStyle = value
                    auth.shareStyle = value
                }
                ToastCenter.shared.show("已保存")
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
                                .buttonStyle(FullHitButtonStyle())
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
                                Button {
                                    saveRegistration()
                                } label: {
                                    Text("保存")
                                        .font(.system(size: 14, weight: .semibold))
                                        .foregroundStyle(Theme.onAccent)
                                        .padding(.horizontal, 18)
                                        .frame(height: 46)
                                        .background(Theme.accent)
                                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        .contentShape(Rectangle())
                                }
                                .disabled(busy)
                            }
                        } else {
                            Button {
                                saveRegistration()
                            } label: {
                                Text("保存注册方式")
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(Theme.onAccent)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 46)
                                    .background(Theme.accent)
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .contentShape(Rectangle())
                            }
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
                                    .buttonStyle(FullHitButtonStyle())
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
                        Button {
                            addTitle()
                        } label: {
                            Text("添加称号")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .disabled(busy || newTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("账号")
        .navigationBarTitleDisplayMode(.inline)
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
                ToastCenter.shared.show("已保存")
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
    @State private var quotaBusy = false
    @State private var coverRunning = false
    @State private var coverCancelled = false
    @State private var coverNote = ""
    @State private var coverError = ""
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
                    doubaoSection
                    liteSection
                    limitsSection
                    coverSection
                }
                .padding(16)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle("AI 与额度")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await loadAll()
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                if Task.isCancelled { break }
                await loadQuota(silent: true)
            }
        }
    }

    private func money(_ value: Double?) -> String {
        guard let value else { return "—" }
        return String(format: "%.2f", value)
    }

    private func wan(_ value: Int) -> String {
        if value >= 10000 { return String(format: "%.1f 万", Double(value) / 10000) }
        return "\(value)"
    }

    private func aiSection<Content: View>(_ title: String, icon: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 13))
                Text(title).font(.system(size: 13, weight: .semibold))
            }
            .foregroundStyle(Theme.muted)
            .padding(.leading, 2)
            VStack(spacing: 0) {
                content()
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
        }
    }

    private var rowDivider: some View {
        Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 14)
    }

    private func infoRow(_ label: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(label).font(.system(size: 14)).foregroundStyle(Theme.ink)
            Spacer(minLength: 8)
            Text(value).font(.system(size: 13)).foregroundStyle(Theme.muted).multilineTextAlignment(.trailing)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
    }

    private func noteRow(_ text: String, warn: Bool = false) -> some View {
        Text(text)
            .font(.system(size: 11))
            .lineSpacing(3)
            .foregroundStyle(warn ? Theme.danger : Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
    }

    private func freeRow(label: String, free: FreeQuota?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(label).font(.system(size: 14)).foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                if let free {
                    Text((free.remaining ?? 0) > 0
                        ? "剩 \(wan(free.remaining ?? 0)) / 共 \(wan(free.total ?? 0)) token"
                        : "已用完（共 \(wan(free.total ?? 0)) token）")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                } else {
                    Text("—").font(.system(size: 13)).foregroundStyle(Theme.muted)
                }
            }
            if let free, let total = free.total, total > 0 {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Theme.accent.opacity(0.16))
                        Capsule()
                            .fill(Theme.accent)
                            .frame(width: geo.size.width * min(1, Double(free.remaining ?? 0) / Double(total)))
                    }
                }
                .frame(height: 6)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
    }

    // MARK: - 豆包额度

    private var doubaoSection: some View {
        aiSection("豆包额度", icon: "sparkles") {
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("账户可用余额")
                        .font(.system(size: 11))
                        .foregroundStyle(Theme.muted)
                    Text("¥\(money(quota?.balance?.available))")
                        .font(.system(size: 30, weight: .bold, design: .serif))
                        .foregroundStyle(((quota?.balance?.available ?? 0) < 0 || (quota?.balance?.arrears ?? 0) > 0) ? Theme.danger : Theme.ink)
                }
                Spacer()
                Button {
                    Task { await loadQuota() }
                } label: {
                    Text(quotaBusy ? "刷新中" : "刷新")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 14)
                        .frame(height: 34)
                        .background(Theme.paperDeep)
                        .clipShape(Capsule())
                        .contentShape(Rectangle())
                }
                .disabled(quotaBusy)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 14)

            if let balance = quota?.balance {
                HStack(spacing: 10) {
                    Text("现金 ¥\(money(balance.cash))")
                    Text("冻结 ¥\(money(balance.freeze))")
                    Text("欠费 ¥\(money(balance.arrears))")
                        .foregroundStyle((balance.arrears ?? 0) > 0 ? Theme.danger : Theme.muted)
                }
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 14)
                .padding(.bottom, 10)
            }
            if let quota, quota.configured == false {
                rowDivider
                noteRow("还没配火山引擎的 AK/SK，看不到真实余额。在控制台建一对访问密钥、只给「账单只读」权限，再把 AK 和 SK 写进 Worker 的 VOLC_AK / VOLC_SK 就行。")
            }
            if let balance = quota?.balance, (balance.available ?? 0) < 0 || (balance.arrears ?? 0) > 0 {
                rowDivider
                noteRow("账户已欠费：可用余额 ¥\(money(balance.available))，欠费 ¥\(money(balance.arrears))。方舟已无法继续调用，请尽快到火山引擎费用中心充值。", warn: true)
            } else if let balance = quota?.balance, balance.available == 0 {
                rowDivider
                noteRow("可用余额是 0，后续调用会失败，请及时到火山引擎费用中心充值。", warn: true)
            }
            if let error = quota?.error, !error.isEmpty {
                rowDivider
                noteRow("查余额失败：\(error)", warn: true)
            }
            rowDivider
            infoRow("本月识别", "\(quota?.usage?.month?.calls ?? 0) 次")
            rowDivider
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text("累计已用").font(.system(size: 14)).foregroundStyle(Theme.ink)
                    Spacer()
                    Text("\(wan(quota?.usage?.all?.total ?? quota?.usage?.month?.total ?? 0)) token")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                }
                Text("输入 \(wan(quota?.usage?.all?.prompt ?? quota?.usage?.month?.prompt ?? 0)) · 输出 \(wan(quota?.usage?.all?.completion ?? quota?.usage?.month?.completion ?? 0))")
                    .font(.system(size: 11))
                    .foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            rowDivider
            infoRow("估算花费", "¥\(money(quota?.cost?.total ?? 0))")
            rowDivider
            infoRow(
                "今天",
                "\(quota?.usage?.today?.calls ?? 0) 次\(((quota?.dailyLimit ?? 0) > 0) ? " / 上限 \(quota?.dailyLimit ?? 0) 次" : "")"
            )
            rowDivider
            freeRow(label: "免费额度", free: quota?.free)
            rowDivider
            infoRow("模型", quota?.model ?? "—")
            rowDivider
            noteRow("余额与欠费实时取自火山引擎账单接口；token 用量按本地记账汇总，估算花费按官方单价计算（输入 ¥6 / 输出 ¥30 每百万 token），实际以火山账单为准。免费额度接口查不到实时余量，这里按初始额度和本地记账推算，用完后的部分显示为按量花费。")
        }
    }

    private var liteSection: some View {
        aiSection("复核模型额度", icon: "sparkles") {
            freeRow(label: "免费额度", free: quota?.lite?.free)
            rowDivider
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text("累计已用").font(.system(size: 14)).foregroundStyle(Theme.ink)
                    Spacer()
                    Text("\(wan(quota?.lite?.usage?.all?.total ?? quota?.lite?.usage?.month?.total ?? 0)) token")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                }
                Text("输入 \(wan(quota?.lite?.usage?.all?.prompt ?? quota?.lite?.usage?.month?.prompt ?? 0)) · 输出 \(wan(quota?.lite?.usage?.all?.completion ?? quota?.lite?.usage?.month?.completion ?? 0))")
                    .font(.system(size: 11))
                    .foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            rowDivider
            infoRow("估算花费", "¥\(money(quota?.lite?.cost?.total ?? 0))")
            rowDivider
            infoRow(
                "本月复核",
                "\(quota?.lite?.usage?.month?.calls ?? 0) 次 · \(wan(quota?.lite?.usage?.month?.total ?? 0)) token"
            )
            rowDivider
            infoRow("今天", "\(quota?.lite?.usage?.today?.calls ?? 0) 次")
            rowDivider
            infoRow("模型", quota?.lite?.model ?? "—")
            rowDivider
            noteRow("复核模型用 Lite，只在「配料表反推料汁」里读标签结构化数据做配方复核，不读图。它也有 50 万 token 免费额度，超出后输入 0.8 / 输出 2.7 元每百万 token 计费；这里实时显示它单独消耗的 token 与估算花费。")
        }
    }

    // MARK: - 频率限制

    private var limitsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("频率限制")
            Text("填 0 表示不限制。注册、登录、恢复码按次/小时，AI 识别按次/天，照片上传按次/小时。")
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
            VStack(spacing: 0) {
                limitRow("注册", text: $registerLimit)
                rowDivider
                limitRow("登录", text: $loginLimit)
                rowDivider
                limitRow("恢复码", text: $recoverLimit)
                rowDivider
                limitRow("AI 识别", text: $aiLimit)
                rowDivider
                limitRow("照片上传", text: $photoLimit)
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
            Button {
                saveLimits()
            } label: {
                Text(savingLimits ? "保存中…" : "保存频率限制")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.onAccent)
                    .frame(maxWidth: .infinity)
                    .frame(height: 46)
                    .background(Theme.accent)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .contentShape(Rectangle())
            }
            .disabled(savingLimits)
        }
    }

    @State private var savingLimits = false

    private func limitRow(_ label: String, text: Binding<String>) -> some View {
        HStack(spacing: 10) {
            Text(label)
                .font(.system(size: 14))
                .foregroundStyle(Theme.ink)
                .frame(width: 74, alignment: .leading)
            TextField("0", text: text)
                .font(.system(size: 14))
                .keyboardType(.numberPad)
                .multilineTextAlignment(.trailing)
                .foregroundStyle(Theme.muted)
        }
        .padding(.horizontal, 14)
        .frame(height: 46)
    }

    // MARK: - AI 配图

    private var coverModels: [CoverModelInfo] {
        if let models = covers?.models, !models.isEmpty { return models }
        return [
            CoverModelInfo(id: "4.0", label: "Seedream 4.0"),
            CoverModelInfo(id: "5.0-flash", label: "Seedream 5.0-flash"),
            CoverModelInfo(id: "5.5", label: "Seedream 5.5"),
        ]
    }

    private var coverSection: some View {
        aiSection("AI 配图", icon: "photo") {
            VStack(alignment: .leading, spacing: 8) {
                Text("配图模型 · Seedream")
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.ink)
                HStack(spacing: 2) {
                    ForEach(coverModels) { model in
                        let on = imageModel == model.id
                        Button {
                            saveImageModel(model.id)
                        } label: {
                            Text(model.id)
                                .font(.system(size: 12, weight: on ? .semibold : .medium))
                                .foregroundStyle(on ? Theme.ink : Theme.muted)
                                .frame(maxWidth: .infinity)
                                .frame(height: 34)
                                .background(on ? Theme.card : Color.clear)
                                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                        }
                        .buttonStyle(FullHitButtonStyle())
                        .disabled(busy || coverRunning || on)
                    }
                }
                .padding(2)
                .background(Theme.paperDeep)
                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                Text("4.0 有 200 张免费额度；5.0-flash（0.12 元/张）和 5.5（输出 0.13 元/张起 + 输入 0.05 元/张）没有免费额度，账户余额不足时无法调用。")
                    .font(.system(size: 11))
                    .lineSpacing(3)
                    .foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)

            rowDivider
            VStack(alignment: .leading, spacing: 8) {
                Text("AI 配图").font(.system(size: 14)).foregroundStyle(Theme.ink)
                HStack(spacing: 2) {
                    coverEnableButton(true, title: "开启")
                    coverEnableButton(false, title: "停用")
                }
                .padding(2)
                .background(Theme.paperDeep)
                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)

            rowDivider
            infoRow("无图菜谱", "\(covers?.total ?? 0) 道")
            rowDivider
            infoRow("待生成", "\(covers?.missing ?? 0) 道")
            if let models = covers?.quota?.models, !models.isEmpty {
                ForEach(models) { model in
                    rowDivider
                    infoRow(model.label, coverQuotaText(model))
                }
            }
            rowDivider
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 10) {
                    if coverRunning {
                        Button {
                            coverCancelled = true
                        } label: {
                            Text("停止")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .padding(.horizontal, 14)
                                .frame(height: 36)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                                .contentShape(Rectangle())
                        }
                        Text(coverNote)
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    } else {
                        Button {
                            fillMissingCovers()
                        } label: {
                            Text("一键补齐")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .padding(.horizontal, 16)
                                .frame(height: 36)
                                .background(((covers?.missing ?? 0) > 0 && aiCoverEnabled && !busy) ? Theme.accent : Theme.muted.opacity(0.45))
                                .clipShape(Capsule())
                                .contentShape(Rectangle())
                        }
                        .disabled(!((covers?.missing ?? 0) > 0 && aiCoverEnabled && !busy))
                    }
                    Spacer()
                }
                if !coverError.isEmpty {
                    Text(coverError).font(.system(size: 12)).foregroundStyle(Theme.danger)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)

            if let items = covers?.items, !items.isEmpty {
                rowDivider
                VStack(spacing: 0) {
                    ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                        HStack(spacing: 8) {
                            Text(item.title)
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            Spacer(minLength: 6)
                            Text(item.hasCover == true ? "已有 AI 图" : "无图")
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(item.hasCover == true ? Theme.accent : Theme.muted)
                                .padding(.horizontal, 7)
                                .frame(height: 20)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                            Button {
                                regenerateCover(item)
                            } label: {
                                Text(item.hasCover == true ? "重新生成" : "生成")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(Theme.accent)
                                    .padding(.horizontal, 10)
                                    .frame(height: 30)
                                    .background(Theme.paperDeep)
                                    .clipShape(Capsule())
                                    .contentShape(Rectangle())
                            }
                            .disabled(coverRunning || !aiCoverEnabled || busy)
                        }
                        .padding(.horizontal, 14)
                        .frame(height: 46)
                        if index < items.count - 1 {
                            rowDivider
                        }
                    }
                }
            }
        }
    }

    private func coverEnableButton(_ value: Bool, title: String) -> some View {
        let on = aiCoverEnabled == value
        return Button {
            saveAiCoverEnabled(value)
        } label: {
            Text(title)
                .font(.system(size: 12, weight: on ? .semibold : .medium))
                .foregroundStyle(on ? Theme.ink : Theme.muted)
                .frame(maxWidth: .infinity)
                .frame(height: 34)
                .background(on ? Theme.card : Color.clear)
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
        }
        .buttonStyle(FullHitButtonStyle())
        .disabled(busy || coverRunning || on)
    }

    private func coverQuotaText(_ model: ImageQuotaModel) -> String {
        var text: String
        if let total = model.freeTotal, total > 0 {
            text = (model.freeRemaining ?? 0) > 0
                ? "剩 \(model.freeRemaining ?? 0) / 共 \(total) 张"
                : "已用完（共 \(total) 张）"
        } else {
            text = "无免费额度 · 按量计费"
        }
        if let used = model.used, used > 0 { text += " · 已用 \(used) 张" }
        if let cost = model.cost { text += " · 估算花费 ¥" + String(format: "%.2f", cost) }
        return text
    }

    // MARK: - 数据加载与操作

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

    private func loadQuota(silent: Bool = false) async {
        if !silent { quotaBusy = true }
        if let res: AdminQuota = try? await APIClient.shared.get("/api/admin/ai/quota", timeout: 20) {
            quota = res
        }
        if !silent { quotaBusy = false }
    }

    private func loadCovers() async {
        if let res: AdminCoversResponse = try? await APIClient.shared.get("/api/admin/ai/covers", timeout: 20) {
            covers = res
            if let model = res.model, !model.isEmpty { imageModel = model }
            if let enabled = res.aiCoverEnabled { aiCoverEnabled = enabled }
        }
    }

    private func saveLimits() {
        if savingLimits { return }
        savingLimits = true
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
            savingLimits = false
        }
    }

    private func saveImageModel(_ id: String) {
        if busy || coverRunning { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post(
                    "/api/admin/settings",
                    body: AdminSettingsPatch(imageModel: id)
                )
                if let value = res.imageModel { imageModel = value }
                await loadCovers()
                flash("AI 配图模型已切换")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }

    private func saveAiCoverEnabled(_ enabled: Bool) {
        if busy || coverRunning { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post(
                    "/api/admin/settings",
                    body: AdminSettingsPatch(aiCoverEnabled: enabled)
                )
                if let value = res.aiCoverEnabled { aiCoverEnabled = value }
                await loadCovers()
                flash(enabled ? "AI 配图已开启" : "AI 配图已停用")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            busy = false
        }
    }

    private func fillMissingCovers() {
        guard let items = covers?.items else { return }
        let targets = items.filter { $0.hasCover != true }
        guard !targets.isEmpty, !coverRunning else { return }
        coverRunning = true
        coverCancelled = false
        coverError = ""
        Task { @MainActor in
            var done = 0
            for item in targets {
                if coverCancelled { break }
                coverNote = "正在生成 \(done)/\(targets.count) · \(item.title)"
                do {
                    let _: AdminGenerateCoverResponse = try await APIClient.shared.post(
                        "/api/admin/ai/covers",
                        body: AdminCoverGenerateBody(recipeId: item.id, force: false),
                        timeout: 120
                    )
                    done += 1
                } catch let error as APIClient.APIError {
                    coverError = "第 \(done + 1) 张失败：\(error.message)"
                    break
                } catch {
                    coverError = "第 \(done + 1) 张失败"
                    break
                }
            }
            coverRunning = false
            coverCancelled = false
            coverNote = ""
            await loadCovers()
        }
    }

    private func regenerateCover(_ item: CoverItem) {
        if coverRunning { return }
        coverRunning = true
        coverCancelled = false
        coverError = ""
        coverNote = "正在生成 · \(item.title)"
        Task { @MainActor in
            do {
                let _: AdminGenerateCoverResponse = try await APIClient.shared.post(
                    "/api/admin/ai/covers",
                    body: AdminCoverGenerateBody(recipeId: item.id, force: item.hasCover == true),
                    timeout: 120
                )
            } catch let error as APIClient.APIError {
                coverError = error.message
            } catch {
                coverError = "生成失败，稍后再试"
            }
            coverRunning = false
            coverNote = ""
            await loadCovers()
        }
    }

    private func flash(_ text: String) {
        ToastCenter.shared.show(text)
    }
}

// MARK: - 内容

private struct EditableCarouselSlide: Identifiable {
    var id: String
    var enabled: Bool
    var tag: String
    var title: String
    var subtitle: String
    var content: String
    var image: String

    init(id: String, enabled: Bool = true, tag: String = "", title: String = "", subtitle: String = "", content: String = "", image: String = "") {
        self.id = id; self.enabled = enabled; self.tag = tag; self.title = title; self.subtitle = subtitle; self.content = content; self.image = image
    }

    init(_ s: CarouselSlide) {
        self.init(id: s.id, enabled: s.isOn, tag: s.tag ?? "", title: s.title ?? "", subtitle: s.subtitle ?? "", content: s.content ?? "", image: s.image ?? "")
    }

    var payload: CarouselSlidePayload {
        CarouselSlidePayload(id: id, enabled: enabled, tag: tag.trimmingCharacters(in: .whitespacesAndNewlines), title: title.trimmingCharacters(in: .whitespacesAndNewlines), subtitle: subtitle.trimmingCharacters(in: .whitespacesAndNewlines), content: content.trimmingCharacters(in: .whitespacesAndNewlines), image: image.trimmingCharacters(in: .whitespacesAndNewlines))
    }
}

private struct SlideImagePicker: View {
    @Binding var image: String

    @State private var pickerItem: PhotosPickerItem?
    @State private var showCamera = false
    @State private var uploading = false
    @State private var errorText = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            CarouselCoverImage(image: image)
                .frame(maxWidth: .infinity)
                .frame(height: 120)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
            HStack(spacing: 8) {
                PhotosPicker(selection: $pickerItem, matching: .images) {
                    Label("相册选择", systemImage: "photo.on.rectangle")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Theme.accent)
                        .padding(.horizontal, 10)
                        .frame(height: 34)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Theme.line, lineWidth: 1))
                }
                Button {
                    showCamera = true
                } label: {
                    Label("拍照", systemImage: "camera")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Theme.accent)
                        .padding(.horizontal, 10)
                        .frame(height: 34)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Theme.line, lineWidth: 1))
                }
                .buttonStyle(FullHitButtonStyle())
                if !image.isEmpty {
                    Button {
                        image = ""
                    } label: {
                        Text("移除")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.danger)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(FullHitButtonStyle())
                }
                Spacer()
                if uploading {
                    ProgressView().tint(Theme.accent)
                }
            }
            if !errorText.isEmpty {
                Text(errorText).font(.system(size: 12)).foregroundStyle(Theme.danger)
            }
        }
        .onChange(of: pickerItem) { item in
            guard let item else { return }
            Task { @MainActor in
                let images = await loadPickerImages([item], limit: 1)
                if let picked = images.first { await upload(picked) }
                pickerItem = nil
            }
        }
        .sheet(isPresented: $showCamera) {
            CameraPicker(isPresented: $showCamera) { picked in
                Task { @MainActor in await upload(picked) }
            }
            .ignoresSafeArea()
        }
    }

    @MainActor
    private func upload(_ picked: UIImage) async {
        if uploading { return }
        uploading = true
        errorText = ""
        do {
            let url = try await APIClient.shared.uploadPhotoPair(image: picked, fullMax: 1400, thumbMax: 420, quality: 0.78)
            image = url
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "图片上传失败，再试一次"
        }
        uploading = false
    }
}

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
                        Button {
                            sendNotice()
                        } label: {
                            Text("发布公告")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .disabled(busy || bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        Button {
                            clearNotice()
                        } label: {
                            Text("清除公告")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.danger)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                                .contentShape(Rectangle())
                        }
                        .disabled(busy)
                    }
                    Button {
                        pushNotice()
                    } label: {
                        Text("推送给所有用户")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(Theme.onAccent)
                            .frame(maxWidth: .infinity)
                            .frame(height: 40)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .contentShape(Rectangle())
                    }
                    .disabled(busy)

                    siteConfigSection
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("内容")
        .navigationBarTitleDisplayMode(.inline)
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

            Button {
                saveSiteConfig()
            } label: {
                Text(savingConfig ? "保存中…" : "保存运营配置")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.onAccent)
                    .frame(maxWidth: .infinity)
                    .frame(height: 46)
                    .background(Theme.accent)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .contentShape(Rectangle())
            }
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
                ),
                carousel: nil
            )
        )
        Task { @MainActor in
            do {
                let res: SiteConfigSaveResponse = try await APIClient.shared.post("/api/admin/site/config", body: body)
                if res.siteConfig != nil {
                    ToastCenter.shared.show("运营配置已保存")
                }
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            savingConfig = false
        }
    }

    private func pushNotice() {
        if busy { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                let res: NoticeResponse = try await APIClient.shared.post("/api/admin/notice/push", body: ["title": title.trimmingCharacters(in: .whitespacesAndNewlines), "body": bodyText.trimmingCharacters(in: .whitespacesAndNewlines)])
                notice = res.notice
                ToastCenter.shared.show("公告已推送到所有用户的通知中心")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "推送失败，稍后再试"
            }
            busy = false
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
                ToastCenter.shared.show("公告已发布")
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
                ToastCenter.shared.show("公告已清除")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "清除失败，稍后再试"
            }
            busy = false
        }
    }
}

// MARK: - 广场轮播管理（独立页面）

struct CarouselSettingsView: View {
    @State private var slides: [EditableCarouselSlide] = []
    @State private var loading = true
    @State private var saving = false
    @State private var errorText = ""
    @State private var statusText = ""
    @State private var pushingId = ""

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if !errorText.isEmpty {
                        Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                    }
                    if !statusText.isEmpty {
                        Text(statusText).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }
                    SectionTitle("广场活动轮播")
                    if loading && slides.isEmpty {
                        ProgressView().tint(Theme.accent).frame(maxWidth: .infinity).padding(.top, 50)
                    } else {
                        if slides.isEmpty {
                            Text("暂无轮播图，点下方按钮添加")
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.muted)
                        }
                        ForEach(slides) { slide in
                            let b = slideBinding(slide.id)
                            VStack(alignment: .leading, spacing: 10) {
                                HStack(spacing: 8) {
                                    Text("轮播图")
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(Theme.ink)
                                    Spacer()
                                    Text(slide.enabled ? "启用" : "停用")
                                        .font(.system(size: 12))
                                        .foregroundStyle(Theme.muted)
                                    Toggle("", isOn: b.enabled)
                                        .labelsHidden()
                                        .tint(Theme.accent)
                                    Button {
                                        slides.removeAll { $0.id == slide.id }
                                    } label: {
                                        Text("删除")
                                            .font(.system(size: 12, weight: .medium))
                                            .foregroundStyle(Theme.danger)
                                            .padding(.horizontal, 8)
                                            .frame(height: 28)
                                            .contentShape(Rectangle())
                                    }
                                    .buttonStyle(FullHitButtonStyle())
                                }
                                Button {
                                    pushSlide(slide)
                                } label: {
                                    Text(pushingId == slide.id ? "推送中…" : "推送给所有用户")
                                        .font(.system(size: 12, weight: .semibold))
                                        .foregroundStyle(Theme.accent)
                                        .frame(maxWidth: .infinity)
                                        .frame(height: 34)
                                        .background(Theme.card)
                                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Theme.line, lineWidth: 1))
                                        .contentShape(Rectangle())
                                }
                                .buttonStyle(FullHitButtonStyle())
                                .disabled(pushingId != "")
                                SlideImagePicker(image: b.image)
                                configField { TextField("顶部小标签（如 本周活动）", text: b.tag) }
                                configField { TextField("主标题（如 暖冬下饭季）", text: b.title) }
                                configField { TextField("副标题（如 精选 12 道热菜）", text: b.subtitle) }
                                TextEditor(text: b.content)
                                    .font(.system(size: 14))
                                    .scrollContentBackground(.hidden)
                                    .frame(minHeight: 120)
                                    .padding(10)
                                    .background(Theme.card)
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                                    .contentShape(Rectangle())
                            }
                            .warmCard(radius: 18, padding: 14)
                        }
                        Button {
                            if slides.count < 5 {
                                slides.append(EditableCarouselSlide(id: "slide-\(Int(Date().timeIntervalSince1970))"))
                            }
                        } label: {
                            Text("添加轮播图（\(slides.count)/5）")
                                .font(.system(size: 13, weight: .medium))
                                .foregroundStyle(Theme.accent)
                                .frame(maxWidth: .infinity)
                                .frame(height: 42)
                                .background(Theme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        }
                        .buttonStyle(FullHitButtonStyle())
                        .disabled(slides.count >= 5)
                        Text("点击轮播图会打开活动介绍页，不会跳到菜谱或外部链接。")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                        Button {
                            save()
                        } label: {
                            Text(saving ? "保存中…" : "保存轮播配置")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .contentShape(Rectangle())
                        }
                        .disabled(saving)
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("广场轮播")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @ViewBuilder
    private func configField<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .font(.system(size: 14))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    private func load() async {
        do {
            slides = try await APIClient.shared.loadAdminCarousel().map { EditableCarouselSlide($0) }
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "轮播配置加载失败"
        }
        loading = false
    }

    private func slideBinding(_ id: String) -> Binding<EditableCarouselSlide> {
        Binding(
            get: { slides.first(where: { $0.id == id }) ?? EditableCarouselSlide(id: id) },
            set: { newValue in
                if let idx = slides.firstIndex(where: { $0.id == id }) {
                    slides[idx] = newValue
                }
            }
        )
    }

    private func pushSlide(_ slide: EditableCarouselSlide) {
        if !pushingId.isEmpty { return }
        pushingId = slide.id
        errorText = ""
        statusText = ""
        Task { @MainActor in
            do {
                let _: OkResponse = try await APIClient.shared.post("/api/admin/carousel/push", body: ["id": slide.id])
                ToastCenter.shared.show("已推送到所有用户的通知中心")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "推送失败，稍后再试"
            }
            pushingId = ""
        }
    }

    private func save() {
        if saving { return }
        saving = true
        errorText = ""
        statusText = ""
        Task { @MainActor in
            do {
                let saved = try await APIClient.shared.saveAdminCarousel(slides.map { $0.payload })
                slides = saved.map { EditableCarouselSlide($0) }
                ToastCenter.shared.show("轮播配置已保存")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            saving = false
        }
    }
}

// MARK: - 版本更新管理（独立页面）

struct UpdateSettingsView: View {
    @State private var latest = "2.0.5"
    @State private var minVersion = "2.0.0"
    @State private var force = false
    @State private var notes = ""
    @State private var androidUrl = ""
    @State private var iosUrl = ""
    @State private var saving = false
    @State private var errorText = ""
    @State private var statusText = ""

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if !errorText.isEmpty {
                        Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                    }
                    if !statusText.isEmpty {
                        Text(statusText).font(.system(size: 13)).foregroundStyle(Theme.muted)
                    }
                    SectionTitle("版本更新配置")
                    VStack(alignment: .leading, spacing: 10) {
                        field { TextField("最新版本号（如 2.0.6）", text: $latest) }
                        field { TextField("最低支持版本（低于必须更新）", text: $minVersion) }
                        Toggle("强制更新（不可跳过，仅 Android 生效）", isOn: $force)
                            .font(.system(size: 14, weight: .semibold))
                            .tint(Theme.accent)
                        Text("更新内容（每行一条）")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                        TextEditor(text: $notes)
                            .font(.system(size: 14))
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 110)
                            .padding(10)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        field {
                            TextField("安卓下载地址", text: $androidUrl)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }
                        field {
                            TextField("iOS 下载地址", text: $iosUrl)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }
                    }
                    .warmCard(radius: 18, padding: 14)
                    Text("iOS 只会显示普通更新提示，强制更新只对 Android 生效。")
                        .font(.system(size: 12))
                        .foregroundStyle(Theme.muted)
                    Button {
                        save()
                    } label: {
                        Text(saving ? "保存中…" : "保存更新配置")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Theme.onAccent)
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .contentShape(Rectangle())
                    }
                    .disabled(saving)
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle("版本更新")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @ViewBuilder
    private func field<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .font(.system(size: 14))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    private func load() async {
        if let res: AdminSettings = try? await APIClient.shared.get("/api/admin/settings"), let u = res.appUpdate {
            latest = u.latest
            minVersion = u.min ?? "2.0.0"
            force = u.force ?? false
            notes = (u.notes ?? []).joined(separator: "\n")
            androidUrl = u.androidUrl ?? ""
            iosUrl = u.iosUrl ?? ""
        }
    }

    private func save() {
        if saving { return }
        saving = true
        errorText = ""
        statusText = ""
        let list = notes.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        let payload = AppUpdatePayload(
            latest: latest.trimmingCharacters(in: .whitespacesAndNewlines),
            min: minVersion.trimmingCharacters(in: .whitespacesAndNewlines),
            force: force,
            notes: list,
            androidUrl: androidUrl.trimmingCharacters(in: .whitespacesAndNewlines),
            iosUrl: iosUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        )
        Task { @MainActor in
            do {
                let res: AdminSettings = try await APIClient.shared.post("/api/admin/settings", body: AdminSettingsPatch(appUpdate: payload))
                if let u = res.appUpdate {
                    latest = u.latest
                    minVersion = u.min ?? "2.0.0"
                    force = u.force ?? false
                    notes = (u.notes ?? []).joined(separator: "\n")
                    androidUrl = u.androidUrl ?? ""
                    iosUrl = u.iosUrl ?? ""
                }
                ToastCenter.shared.show("版本更新配置已保存")
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "保存失败，稍后再试"
            }
            saving = false
        }
    }
}
