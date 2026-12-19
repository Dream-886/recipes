import SwiftUI

struct AdminView: View {
    @EnvironmentObject private var auth: AuthStore

    private enum Tab: String, CaseIterable, Identifiable {
        case overview
        case users
        case recipes
        case ops
        case settings

        var id: String { rawValue }

        var title: String {
            switch self {
            case .overview: return "概览"
            case .users: return "用户"
            case .recipes: return "菜谱"
            case .ops: return "日志"
            case .settings: return "设置"
            }
        }
    }

    @State private var tab: Tab = .overview
    @State private var overview: AdminOverview?
    @State private var users: [AdminUserRow] = []
    @State private var recipes: [AdminRecipeRow] = []
    @State private var logs: [AuditLog] = []
    @State private var notice: NoticeItem?
    @State private var noticeTitle = ""
    @State private var noticeBody = ""
    @State private var noticeRepeat = false
    @State private var loading = true
    @State private var actionBusy = false
    @State private var errorText = ""
    @State private var pendingDeleteUser: AdminUserRow?
    @State private var editingUser: AdminUserRow?
    @State private var titles: [TitleItem] = []

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            VStack(spacing: 12) {
                Picker("分类", selection: $tab) {
                    ForEach(Tab.allCases) { item in
                        Text(item.title).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.top, 8)

                if !errorText.isEmpty {
                    Text(errorText)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.danger)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                }

                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        switch tab {
                        case .overview:
                            overviewTab
                        case .users:
                            usersTab
                        case .recipes:
                            recipesTab
                        case .ops:
                            opsTab
                        case .settings:
                            AdminSettingsHubView()
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 28)
                }
                .refreshable {
                    await loadAll()
                }
            }
            if loading && overview == nil {
                ProgressView().tint(Theme.accent)
            }
        }
        .navigationTitle("管理员管理")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await loadAll()
        }
        .confirmationDialog(
            "删除账号 \(pendingDeleteUser?.username ?? "")？",
            isPresented: Binding(
                get: { pendingDeleteUser != nil },
                set: { if !$0 { pendingDeleteUser = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("删除账号", role: .destructive) {
                if let target = pendingDeleteUser {
                    pendingDeleteUser = nil
                    deleteUser(target)
                }
            }
            Button("取消", role: .cancel) {
                pendingDeleteUser = nil
            }
        } message: {
            Text("他加的菜谱会一起软删，管理员可以在菜谱页恢复。")
        }
        .sheet(item: $editingUser) { user in
            AdminUserEditSheet(user: user, titles: titles) { body in
                editingUser = nil
                patchUser(user.id, body)
            }
        }
    }

    // MARK: - 概览

    private var overviewTab: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("站点概览")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                statCard(value: "\(overview?.users ?? 0)", label: "用户", icon: "person.2")
                statCard(value: "\(overview?.recipes ?? 0)", label: "菜谱", icon: "book.closed")
                statCard(value: "\(overview?.photos ?? 0)", label: "照片", icon: "photo")
                statCard(value: "\(overview?.pending?.users ?? 0) / \(overview?.pending?.hidden ?? 0)", label: "待审核 / 已隐藏", icon: "clock")
            }
        }
    }

    private func statCard(value: String, label: String, icon: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: icon)
                .font(.system(size: 16))
                .foregroundStyle(Theme.accent)
            Text(value)
                .font(.system(size: 26, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
            Text(label)
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    // MARK: - 用户

    private var usersTab: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("用户", detail: "\(users.count) 人")
            ForEach(users) { user in
                userCard(user)
            }
        }
    }

    private func userCard(_ user: AdminUserRow) -> some View {
        let isMe = user.id == auth.user?.id
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(user.nick.isEmpty ? user.username : user.nick)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                Text("@\(user.username)")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
                Spacer()
                if user.role == "admin" {
                    badge("管理员", active: true)
                }
                if user.approved == 0 {
                    badge("待审核", active: true)
                }
                if user.status == 0 {
                    badge("已停用", active: true)
                }
            }
            Text("积分 \(user.points) · 菜谱 \(user.recipeCount)\(user.title.isEmpty ? "" : " · 称号 \(user.title)")")
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
            if actionBusy {
                ProgressView().tint(Theme.accent)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    if user.approved == 0 {
                        actionButton("通过审核") {
                            patchUser(user.id, AdminUserPatchBody(status: nil, role: nil, approved: 1))
                        }
                    }
                    if !isMe {
                        actionButton("编辑") {
                            editingUser = user
                        }
                        actionButton(user.status == 0 ? "恢复账号" : "停用账号") {
                            patchUser(user.id, AdminUserPatchBody(status: user.status == 0 ? 1 : 0, role: nil, approved: nil))
                        }
                        actionButton(user.role == "admin" ? "撤销管理员" : "设为管理员") {
                            patchUser(user.id, AdminUserPatchBody(status: nil, role: user.role == "admin" ? "user" : "admin", approved: nil))
                        }
                        actionButton("删除", danger: true) {
                            pendingDeleteUser = user
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private func badge(_ text: String, active: Bool) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .semibold))
            .foregroundStyle(active ? Theme.accent : Theme.muted)
            .padding(.horizontal, 7)
            .frame(height: 20)
            .background(Theme.paperDeep)
            .clipShape(Capsule())
    }

    private func actionButton(_ title: String, danger: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(danger ? Theme.danger : Theme.accent)
                .padding(.horizontal, 11)
                .frame(height: 32)
                .background(Theme.paperDeep)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(actionBusy)
    }

    // MARK: - 菜谱

    private var recipesTab: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("菜谱", detail: "\(recipes.count) 道")
            ForEach(recipes) { recipe in
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(recipe.title)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            if recipe.deleted != 0 {
                                badge("已隐藏", active: true)
                            }
                        }
                        Text("作者 \(recipe.authorName.isEmpty ? "未知" : recipe.authorName)")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    actionButton(recipe.deleted != 0 ? "恢复" : "隐藏") {
                        flagRecipe(recipe)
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

    // MARK: - 公告与日志

    private var opsTab: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("操作日志", detail: "最近 \(logs.count) 条")
            ForEach(logs) { log in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(log.actorName.isEmpty ? "系统" : log.actorName)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Text(log.action)
                            .font(.system(size: 11))
                            .foregroundStyle(Theme.accent)
                        Spacer()
                        Text(timeText(log.createdAt))
                            .font(.system(size: 11))
                            .foregroundStyle(Theme.muted)
                    }
                    if !log.target.isEmpty || !log.detail.isEmpty {
                        Text([log.target, log.detail].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                            .lineLimit(2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(Theme.line, lineWidth: 1)
                )
            }
        }
    }

    @ViewBuilder
    private func adminInput<Content: View>(@ViewBuilder content: () -> Content) -> some View {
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

    private func timeText(_ at: Double?) -> String {
        guard let at else { return "" }
        let date = Date(timeIntervalSince1970: at > 10_000_000_000 ? at / 1000 : at)
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "M/d HH:mm"
        return formatter.string(from: date)
    }

    // MARK: - 数据与操作

    private func loadAll() async {
        let api = APIClient.shared
        if let res: AdminOverview = try? await api.get("/api/admin/overview", timeout: 15) {
            overview = res
        }
        if let res: AdminUsersResponse = try? await api.get("/api/admin/users") {
            users = res.users
            if let stats = res.stats { overview = stats }
        }
        if let res: AdminRecipesResponse = try? await api.get("/api/admin/recipes") {
            recipes = res.recipes
        }
        if let res: AuditResponse = try? await api.get("/api/admin/audit") {
            logs = res.logs
        }
        if let res: NoticeResponse = try? await api.get("/api/admin/notice") {
            notice = res.notice
        }
        if let res: TitlesResponse = try? await api.get("/api/auth/titles") {
            titles = res.titles
        }
        loading = false
    }

    private func runAction(_ block: @escaping () async throws -> Void) {
        if actionBusy { return }
        actionBusy = true
        errorText = ""
        Task { @MainActor in
            do {
                try await block()
                await loadAll()
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "操作失败，稍后再试"
            }
            actionBusy = false
        }
    }

    private func patchUser(_ id: String, _ body: AdminUserPatchBody) {
        runAction {
            let path = "/api/admin/users/" + id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
            let _: OkResponse = try await APIClient.shared.post(path, body: body)
        }
    }

    private func deleteUser(_ user: AdminUserRow) {
        runAction {
            let path = "/api/admin/users/" + user.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
            let _: OkResponse = try await APIClient.shared.delete(path)
        }
    }

    private func flagRecipe(_ recipe: AdminRecipeRow) {
        runAction {
            let path = "/api/admin/recipes/" + recipe.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)!
            let _: OkResponse = try await APIClient.shared.post(path, body: AdminRecipeFlagBody(deleted: recipe.deleted != 0 ? 0 : 1))
        }
    }

    private func sendNotice() {
        let title = noticeTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = noticeBody.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty else { return }
        runAction {
            let res: NoticeResponse = try await APIClient.shared.post(
                "/api/admin/notice",
                body: AdminNoticeBody(title: title, body: body, once: !noticeRepeat)
            )
            notice = res.notice
            noticeTitle = ""
            noticeBody = ""
        }
    }

    private func clearNotice() {
        runAction {
            let res: NoticeResponse = try await APIClient.shared.delete("/api/admin/notice")
            notice = res.notice
        }
    }
}


struct AdminUserEditSheet: View {
    let user: AdminUserRow
    let titles: [TitleItem]
    let onSave: (AdminUserPatchBody) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var username = ""
    @State private var title = ""
    @State private var points = ""
    @State private var password = ""
    @State private var errorText = ""
    @State private var initialized = false

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.paper.ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if !errorText.isEmpty {
                            Text(errorText).font(.system(size: 13)).foregroundStyle(Theme.danger)
                        }
                        field("用户名") {
                            TextField("用户名", text: $username)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }
                        field("积分") {
                            TextField("积分", text: $points)
                                .keyboardType(.numberPad)
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            Text("称号")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(Theme.muted)
                            Picker("称号", selection: $title) {
                                Text("不显示称号").tag("")
                                ForEach(titles) { item in
                                    Text(item.name).tag(item.name)
                                }
                            }
                            .pickerStyle(.menu)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 12)
                            .frame(height: 48)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        }
                        field("重置密码（留空不改，至少 6 位）") {
                            SecureField("新密码", text: $password)
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("编辑用户")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.accent)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") { save() }
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                }
            }
            .task {
                if !initialized {
                    initialized = true
                    username = user.username
                    title = user.title
                    points = "\(user.points)"
                }
            }
        }
    }

    @ViewBuilder
    private func field<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Theme.muted)
            content()
                .font(.system(size: 15))
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
        }
    }

    private func save() {
        errorText = ""
        let newUsername = username.trimmingCharacters(in: .whitespacesAndNewlines)
        if newUsername.isEmpty || newUsername.count < 2 {
            errorText = "用户名格式不对"
            return
        }
        if !password.isEmpty && password.count < 6 {
            errorText = "新密码至少 6 位"
            return
        }
        guard let newPoints = Int(points.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            errorText = "积分要填数字"
            return
        }
        var body = AdminUserPatchBody()
        if newUsername != user.username { body.username = newUsername }
        if newPoints != user.points { body.points = newPoints }
        if title != user.title { body.title = title }
        if !password.isEmpty { body.password = password }
        onSave(body)
        dismiss()
    }
}
