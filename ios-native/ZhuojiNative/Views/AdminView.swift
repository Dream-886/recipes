import SwiftUI

struct AdminView: View {
    @EnvironmentObject private var auth: AuthStore

    private enum Tab: String, CaseIterable, Identifiable {
        case overview
        case users
        case recipes
        case ops
        case reports
        case settings

        var id: String { rawValue }

        var title: String {
            switch self {
            case .overview: return "概览"
            case .users: return "用户"
            case .recipes: return "菜谱"
            case .ops: return "日志"
            case .reports: return "举报"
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
    @State private var reports: [ContentReport] = []
    @State private var logFilter = "all"
    @State private var expandedReportId = ""
    @State private var reportReplyText = ""

    var body: some View {
        ZStack {
            SkinBackground()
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
                        case .reports:
                            reportsTab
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
        .navigationDestination(isPresented: Binding(
            get: { editingUser != nil },
            set: { if !$0 { editingUser = nil } }
        )) {
            if let user = editingUser {
                AdminUserEditSheet(user: user, titles: titles) { body in
                    editingUser = nil
                    patchUser(user.id, body)
                }
                .toolbar(.visible, for: .navigationBar)
            }
        }
    }

    // MARK: - 概览

    private var overviewTab: some View {
        VStack(alignment: .leading, spacing: 18) {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                kpiCard("今日新注册", value: "\(overview?.today?.newUsers ?? 0)", unit: "")
                kpiCard("今日识别", value: "\(overview?.today?.scans ?? 0)", unit: "次")
                kpiCard("今日新增菜谱", value: "\(overview?.today?.newRecipes ?? 0)", unit: "")
                kpiCard("7 天活跃", value: "\(overview?.week?.active ?? 0)", unit: "人")
            }

            panelSection("本月识别") {
                infoRow("次数", "\(overview?.month?.calls ?? 0) 次")
                rowDivider
                infoRow("token 用量", "\(wan(overview?.month?.tokens ?? 0)) token")
                rowDivider
                weekBarsPanel
            }

            panelSection("待处理") {
                infoRow("待审核账号", "\(overview?.pending?.users ?? 0) 个")
                rowDivider
                infoRow("已隐藏菜谱", "\(overview?.pending?.hidden ?? 0) 道")
                rowDivider
                infoRow(
                    "照片占用",
                    "\(overview?.storage?.photos ?? overview?.photos ?? 0) 张 · \(Int(((overview?.storage?.bytes ?? 0) / 1048576).rounded())) MB"
                )
            }

            panelSection("豆包额度") {
                freeQuotaRow(
                    label: "免费额度",
                    free: overview?.aiPro?.free
                )
                rowDivider
                infoRow(
                    "已用额度",
                    overview?.aiPro?.free != nil ? "\(wan(overview?.aiPro?.free?.used ?? 0)) token" : "—"
                )
                rowDivider
                infoRow(
                    "本月识别",
                    "\(overview?.aiPro?.usage?.month?.calls ?? 0) 次 · \(wan(overview?.aiPro?.usage?.month?.total ?? 0)) token"
                )
                rowDivider
                infoRow("今天识别", "\(overview?.aiPro?.usage?.today?.calls ?? 0) 次")
                rowDivider
                infoRow("模型", overview?.aiPro?.model ?? "—")
            }

            panelSection("复核模型额度") {
                freeQuotaRow(label: "Lite 免费额度", free: overview?.aiLite?.free)
                rowDivider
                infoRow(
                    "已用额度",
                    overview?.aiLite?.free != nil ? "\(wan(overview?.aiLite?.free?.used ?? 0)) token" : "—"
                )
                rowDivider
                infoRow(
                    "本月复核",
                    "\(overview?.aiLite?.usage?.month?.calls ?? 0) 次 · \(wan(overview?.aiLite?.usage?.month?.total ?? 0)) token"
                )
                rowDivider
                infoRow("今天复核", "\(overview?.aiLite?.usage?.today?.calls ?? 0) 次")
                rowDivider
                infoRow("模型", overview?.aiLite?.model ?? "—")
            }

            panelSection("AI 配图额度") {
                if let models = overview?.aiImage?.models, !models.isEmpty {
                    ForEach(Array(models.enumerated()), id: \.element.id) { index, model in
                        infoRow(model.label, imageQuotaText(model))
                        if index < models.count - 1 {
                            rowDivider
                        }
                    }
                    rowDivider
                }
                infoRow("当前模型", currentImageModelLabel)
            }
        }
    }

    private var currentImageModelLabel: String {
        guard let image = overview?.aiImage else { return "—" }
        let id = image.imageModel ?? ""
        if let hit = image.models?.first(where: { $0.id == id }) {
            return hit.label
        }
        return id.isEmpty ? "—" : id
    }

    private func imageQuotaText(_ model: ImageQuotaModel) -> String {
        var text: String
        if let total = model.freeTotal, total > 0 {
            text = "剩 \(model.freeRemaining ?? 0) / 共 \(total) 张"
        } else {
            text = "无免费额度 · 按量计费"
        }
        if let used = model.used, used > 0 {
            text += " · 已用 \(used)"
        }
        return text
    }

    private func kpiCard(_ title: String, value: String, unit: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Theme.muted)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(value)
                    .font(.system(size: 26, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.ink)
                if !unit.isEmpty {
                    Text(unit)
                        .font(.system(size: 12))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.cardStroke, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 6, x: 0, y: 2)
    }

    private func panelSection<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: title.contains("额度") ? "sparkles" : (title == "本月识别" ? "sparkles" : "info.circle"))
                    .font(.system(size: 13))
                Text(title)
                    .font(.system(size: 13, weight: .semibold))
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
            Text(label)
                .font(.system(size: 14))
                .foregroundStyle(Theme.ink)
            Spacer(minLength: 8)
            Text(value)
                .font(.system(size: 13))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.trailing)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 13)
    }

    @ViewBuilder
    private func freeQuotaRow(label: String, free: FreeQuota?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(label)
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                if let free {
                    Text("剩 \(wan(free.remaining ?? 0)) / 共 \(wan(free.total ?? 0)) token")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                } else {
                    Text("—")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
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
        .padding(.vertical, 13)
    }

    private var weekDays: [AdminDashDay] {
        overview?.week?.days ?? []
    }

    private var weekBarsPanel: some View {
        let days = weekDays
        let maxCalls = max(1, days.map { $0.calls ?? 0 }.max() ?? 1)
        let total = days.reduce(0) { $0 + ($1.calls ?? 0) }
        let weekday = ["日", "一", "二", "三", "四", "五", "六"]
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("最近 7 天")
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.ink)
                Spacer()
                Text("共 \(total) 次")
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.muted)
            }
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(Array(days.enumerated()), id: \.offset) { index, day in
                    VStack(spacing: 6) {
                        Spacer(minLength: 0)
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .fill(index == days.count - 1 ? Theme.accent : Theme.accent.opacity(0.22))
                            .frame(height: max(5, CGFloat(day.calls ?? 0) / CGFloat(maxCalls) * 56))
                        Text(dayLabel(day, index: index, total: days.count, weekday: weekday))
                            .font(.system(size: 10))
                            .foregroundStyle(Theme.muted)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .frame(height: 84, alignment: .bottom)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 13)
    }

    private func dayLabel(_ day: AdminDashDay, index: Int, total: Int, weekday: [String]) -> String {
        if index == total - 1 { return "今" }
        let start = day.start ?? 0
        let date = Date(timeIntervalSince1970: start / 1000 + 8 * 3600)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC") ?? .current
        let component = cal.component(.weekday, from: date)
        return "周\(weekday[max(0, min(6, component - 1))])"
    }

    private func wan(_ value: Int) -> String {
        if value >= 10000 {
            return String(format: "%.1f 万", Double(value) / 10000)
        }
        return "\(value)"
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
            HStack(alignment: .center, spacing: 10) {
                adminAvatar(user)
                VStack(alignment: .leading, spacing: 4) {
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
                }
            }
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

    @ViewBuilder
    private func adminAvatar(_ user: AdminUserRow) -> some View {
        let initial = String((user.nick.isEmpty ? user.username : user.nick).prefix(1)).uppercased()
        ZStack {
            Theme.paperDeep
            if !user.avatar.isEmpty, let url = APIClient.shared.avatarURL(user.avatar) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        Text(initial)
                            .font(.system(size: 15, weight: .bold, design: .serif))
                            .foregroundStyle(Theme.accent)
                            .frame(width: 38, height: 38)
                    }
                }
            } else {
                Text(initial)
                    .font(.system(size: 15, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.accent)
                    .frame(width: 38, height: 38)
            }
        }
        .frame(width: 38, height: 38)
        .clipShape(Circle())
        .overlay(Circle().stroke(Theme.line, lineWidth: 1))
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
        .contentShape(Rectangle())
        .buttonStyle(FullHitButtonStyle())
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
            SectionTitle("操作日志", detail: "最近 \(filteredLogs.count) 条")
            HStack(spacing: 2) {
                logFilterButton("all", "全部")
                logFilterButton("admin", "管理员")
                logFilterButton("user", "用户")
            }
            .padding(2)
            .background(Theme.paperDeep)
            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            ForEach(filteredLogs) { log in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(log.actorName.isEmpty ? "系统" : log.actorName)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        Text(actionLabel(log.action))
                            .font(.system(size: 11, weight: .medium))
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

    private var adminActionSet: Set<String> {
        ["user.update", "user.delete", "recipe.hide", "recipe.restore", "notice.send", "notice.clear", "settings.update", "title.add", "title.delete", "feedback.handle", "feedback.delete"]
    }

    private var filteredLogs: [AuditLog] {
        switch logFilter {
        case "admin":
            return logs.filter { adminActionSet.contains($0.action) }
        case "user":
            return logs.filter { !adminActionSet.contains($0.action) }
        default:
            return logs
        }
    }

    private func logFilterButton(_ key: String, _ title: String) -> some View {
        let on = logFilter == key
        return Button {
            logFilter = key
        } label: {
            Text(title)
                .font(.system(size: 13, weight: on ? .semibold : .regular))
                .foregroundStyle(on ? Theme.ink : Theme.muted)
                .frame(maxWidth: .infinity)
                .frame(height: 32)
                .background(on ? Theme.card : Color.clear)
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
        }
        .buttonStyle(FullHitButtonStyle())
    }

    private func actionLabel(_ action: String) -> String {
        let map: [String: String] = [
            "user.update": "修改用户",
            "user.delete": "删除用户",
            "recipe.hide": "隐藏菜谱",
            "recipe.restore": "恢复菜谱",
            "notice.send": "发布公告",
            "notice.clear": "撤回公告",
            "settings.update": "修改站点设置",
            "title.add": "新增称号",
            "title.delete": "删除称号",
            "feedback.submit": "提交意见反馈",
            "feedback.handle": "处理意见反馈",
            "feedback.delete": "删除意见反馈",
            "auth.register": "注册账号",
            "auth.login": "登录",
            "auth.recover": "恢复码重设密码",
            "ai.scan": "拍照识别",
            "ai.import": "抖音图文导入",
            "ai.formula": "配料表反推",
            "recipe.add": "新加菜谱",
            "recipe.edit": "编辑菜谱",
            "recipe.copy": "收藏菜谱",
            "recipe.delete": "删除菜谱",
            "ai.cover": "AI 生成配图",
        ]
        return map[action] ?? action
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
        if let res: ReportsResponse = try? await api.get("/api/admin/reports") {
            reports = res.reports
        }
        loading = false
    }

    private var reportsTab: some View {
        VStack(alignment: .leading, spacing: 12) {
            if reports.isEmpty {
                Text("还没有举报记录")
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 40)
            } else {
                ForEach(reports) { item in
                    let expanded = expandedReportId == item.id
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(item.reason)
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(Theme.danger)
                            Text((item.status ?? 0) == 0 ? "待处理" : ((item.status ?? 0) == 1 ? "已处理" : "已忽略"))
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(Theme.accent)
                            Spacer()
                            if let t = item.createdAt {
                                Text(Date(timeIntervalSince1970: t / 1000).formatted(date: .numeric, time: .shortened))
                                    .font(.system(size: 11))
                                    .foregroundStyle(Theme.muted)
                            }
                            Image(systemName: expanded ? "chevron.up" : "chevron.down")
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(Theme.muted.opacity(0.6))
                        }
                        Text(item.targetTitle)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        if item.isUserReport {
                            Text("举报人：\(item.reporterNick ?? item.reporterUsername ?? "—")")
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                        } else {
                            Text("作者：\(item.authorName ?? "—") · 举报人：\(item.reporterNick ?? item.reporterUsername ?? "—")")
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                        }
                        if let detail = item.detail, !detail.isEmpty {
                            Text(detail)
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                        }
                        if let reply = item.reply, !reply.isEmpty {
                            Text("已回复举报人：\(reply)")
                                .font(.system(size: 12.5))
                                .foregroundStyle(Theme.accent)
                                .padding(9)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Theme.paperDeep)
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        if expanded {
                            TextField("回复举报人…", text: $reportReplyText, axis: .vertical)
                                .font(.system(size: 14))
                                .lineLimit(2...5)
                                .padding(10)
                                .background(Theme.paperDeep)
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Theme.line, lineWidth: 1))
                            HStack(spacing: 8) {
                                actionButton("忽略", style: .normal) {
                                    let reply = reportReplyText.trimmingCharacters(in: .whitespacesAndNewlines)
                                    runAction { try await APIClient.shared.handleAdminReport(id: item.id, action: "dismiss", hideRecipe: false, reply: reply) }
                                }
                                actionButton("确认处理", style: .accent) {
                                    let reply = reportReplyText.trimmingCharacters(in: .whitespacesAndNewlines)
                                    runAction { try await APIClient.shared.handleAdminReport(id: item.id, action: "resolve", hideRecipe: false, reply: reply) }
                                }
                                if !item.isUserReport {
                                    actionButton("隐藏菜谱并处理", style: .danger) {
                                        let reply = reportReplyText.trimmingCharacters(in: .whitespacesAndNewlines)
                                        runAction { try await APIClient.shared.handleAdminReport(id: item.id, action: "resolve", hideRecipe: true, reply: reply) }
                                    }
                                }
                            }
                            .disabled(actionBusy)
                        }
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    .contentShape(Rectangle())
                    .onTapGesture {
                        withAnimation(.easeOut(duration: 0.2)) {
                            if expanded {
                                expandedReportId = ""
                            } else {
                                expandedReportId = item.id
                                reportReplyText = item.reply ?? ""
                            }
                        }
                    }
                }
            }
        }
    }

    private enum ReportActionStyle { case normal, accent, danger }

    @ViewBuilder
    private func actionButton(_ title: String, style: ReportActionStyle, action: @escaping () -> Void) -> some View {
        let bg: Color = style == .danger ? Theme.danger : (style == .accent ? Theme.accent : Theme.card)
        let fg: Color = style == .normal ? Theme.ink : Theme.onAccent
        Button {
            action()
        } label: {
            Text(title)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(fg)
                .frame(maxWidth: .infinity)
                .frame(height: 38)
                .background(bg)
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 11, style: .continuous)
                        .stroke(style == .normal ? Theme.line : Color.clear, lineWidth: 1)
                )
                .contentShape(Rectangle())
        }
        .buttonStyle(FullHitButtonStyle())
    }

    private func runAction(_ block: @escaping () async throws -> Void) {
        if actionBusy { return }
        actionBusy = true
        errorText = ""
        Task { @MainActor in
            do {
                try await block()
                await loadAll()
                ToastCenter.shared.show("操作成功")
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
        ZStack {
            SkinBackground()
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
                    .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        save()
                    } label: {
                        Text("保存")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.accent)
                            .contentShape(Rectangle())
                    }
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
    }
}
