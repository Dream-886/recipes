import SwiftUI

struct ProfileView: View {
    @EnvironmentObject private var auth: AuthStore

    @State private var points: [PointsEntry] = []
    @State private var showPoints = false
    @State private var showLogout = false
    @State private var unread = 0

    var body: some View {
        Group {
            ZStack {
                SkinBackground()
                ScrollView {
                    VStack(spacing: 16) {
                        if let user = auth.user {
                            hero(user)
                            statsRow
                            if user.approved == false {
                                Text("账号正在等待管理员审核")
                                    .font(.system(size: 13, weight: .medium))
                                    .foregroundStyle(Theme.danger)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.horizontal, 4)
                            }
                            accountRows
                            actionRows
                        }
                        footer
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 28)
                }
                .refreshable {
                    await auth.refreshMe()
                    points = await auth.loadPoints()
                    await loadUnread()
                }
            }
            .navigationTitle("我的")
            .navigationBarTitleDisplayMode(.large)
            .toolbar(.visible, for: .navigationBar)
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .task {
                points = await auth.loadPoints()
                await loadUnread()
            }
            .sheet(isPresented: $showPoints) {
                PointsSheetView(points: points)
            }
            .confirmationDialog("确定退出登录？", isPresented: $showLogout, titleVisibility: .visible) {
                Button("退出登录", role: .destructive) {
                    Task { await auth.logout() }
                }
                Button("取消", role: .cancel) {}
            }
        }
    }

    private func hero(_ user: ApiUser) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 14) {
                avatarView(user)
                VStack(alignment: .leading, spacing: 4) {
                    Text(user.displayName)
                        .font(.system(size: 21, weight: .bold))
                        .foregroundStyle(Theme.ink)
                    Text("@\(user.username) · \(user.levelName ?? "新手")")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                    HStack(spacing: 6) {
                        if let title = user.title, !title.isEmpty {
                            Text(title)
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 8)
                                .frame(height: 22)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                        }
                        if user.admin == true && user.title != "管理员" {
                            Text("管理员")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(Theme.muted)
                                .padding(.horizontal, 8)
                                .frame(height: 22)
                                .background(Theme.paperDeep)
                                .clipShape(Capsule())
                        }
                    }
                }
                Spacer()
            }
            if let nextName = user.nextName, let nextAt = user.nextAt {
                VStack(alignment: .leading, spacing: 6) {
                    Text("距离「\(nextName)」还差 \(max(0, nextAt - (user.points ?? 0)) ) 积分")
                        .font(.system(size: 12))
                        .foregroundStyle(Theme.muted)
                    ProgressView(value: progressValue(user))
                        .tint(Theme.accent)
                }
            }
        }
        .warmCard(radius: 22, padding: 18)
    }

    private func progressValue(_ user: ApiUser) -> Double {
        guard let floor = user.levelFloor, let next = user.nextAt, next > floor else { return 0 }
        let current = Double((user.points ?? 0) - floor)
        return min(1, max(0, current / Double(next - floor)))
    }

    @ViewBuilder
    private func avatarView(_ user: ApiUser) -> some View {
        ZStack {
            Theme.paperDeep
            if let raw = user.avatar, !raw.isEmpty, let url = APIClient.shared.avatarURL(raw) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        avatarLetter(user)
                    }
                }
            } else {
                avatarLetter(user)
            }
        }
        .frame(width: 60, height: 60)
        .clipShape(Circle())
        .overlay(Circle().stroke(Theme.line, lineWidth: 1))
    }

    private func avatarLetter(_ user: ApiUser) -> some View {
        Text(user.initial)
            .font(.system(size: 24, weight: .bold, design: .serif))
            .foregroundStyle(Theme.accent)
            .frame(width: 60, height: 60)
    }

    private var statsRow: some View {
        HStack(spacing: 0) {
            statCell(value: "\(auth.stats?.mine ?? 0)", label: "我加的")
            divider
            statCell(value: "\(auth.stats?.total ?? 0)", label: "库里的菜")
            divider
            statCell(value: "\(auth.user?.points ?? 0)", label: "积分", accent: true)
        }
        .frame(height: 76)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private var divider: some View {
        Rectangle().fill(Theme.line).frame(width: 1, height: 34)
    }

    private func statCell(value: String, label: String, accent: Bool = false) -> some View {
        VStack(spacing: 4) {
            Text(value)
                .font(.system(size: 22, weight: .bold, design: .serif))
                .foregroundStyle(accent ? Theme.accent : Theme.ink)
            Text(label)
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity)
    }

    private var accountRows: some View {
        VStack(spacing: 0) {
            NavigationLink {
                ProfileEditView()
            } label: {
                rowLabel(icon: "person.crop.circle", title: "个人资料", color: Theme.ink, iconColor: Theme.accent)
            }
            .buttonStyle(.plain)
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
            NavigationLink {
                NotificationsView()
            } label: {
                rowLabel(icon: "bell", title: "通知", color: Theme.ink, iconColor: Theme.accent, badge: unread)
            }
            .buttonStyle(.plain)
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
            NavigationLink {
                SettingsView()
            } label: {
                rowLabel(icon: "gearshape", title: "设置", color: Theme.ink, iconColor: Theme.accent)
            }
            .buttonStyle(.plain)
            if auth.user?.admin == true {
                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
                NavigationLink {
                    AdminView()
                } label: {
                    rowLabel(icon: "gearshape.2", title: "管理员管理", color: Theme.ink, iconColor: Theme.accent)
                }
                .buttonStyle(.plain)
            }
        }
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private var actionRows: some View {
        VStack(spacing: 0) {
            Button {
                showPoints = true
            } label: {
                rowLabel(icon: "star.circle", title: "积分明细", color: Theme.ink, iconColor: Theme.accent)
            }
            .buttonStyle(.plain)
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
            NavigationLink {
                ShareView()
            } label: {
                rowLabel(icon: "square.and.arrow.up", title: "分享给朋友", color: Theme.ink, iconColor: Theme.accent)
            }
            .buttonStyle(.plain)
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
            Button {
                showLogout = true
            } label: {
                rowLabel(icon: "rectangle.portrait.and.arrow.right", title: "退出登录", color: Theme.danger, iconColor: Theme.danger)
            }
            .buttonStyle(.plain)
        }
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private func loadUnread() async {
        if let res: UnreadResponse = try? await APIClient.shared.get("/api/notifications/count") {
            unread = res.unread ?? 0
        }
    }

    private func rowLabel(icon: String, title: String, color: Color, iconColor: Color, badge: Int = 0) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 16))
                .foregroundStyle(iconColor)
                .frame(width: 28)
            Text(title)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(color)
            Spacer()
            if badge > 0 {
                Text("\(badge)")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Theme.onAccent)
                    .padding(.horizontal, 7)
                    .frame(minWidth: 20, minHeight: 20)
                    .background(Theme.accent)
                    .clipShape(Capsule())
            }
            Image(systemName: "chevron.right")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Theme.muted.opacity(0.5))
        }
        .padding(.horizontal, 14)
        .frame(height: 52)
        .contentShape(Rectangle())
    }

    private var footer: some View {
        VStack(spacing: 6) {
            Text("灼记原生 · 预览版 \(AppInfo.versionText)")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Theme.muted)
            Text("界面 SwiftUI · 数据接口 api.aiyz.cloud")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted.opacity(0.75))
        }
        .padding(.top, 8)
    }
}

struct PointsSheetView: View {
    let points: [PointsEntry]
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ZStack {
                SkinBackground()
                if points.isEmpty {
                    Text("还没有积分记录")
                        .font(.system(size: 14))
                        .foregroundStyle(Theme.muted)
                } else {
                    ScrollView {
                        VStack(spacing: 0) {
                            ForEach(points) { entry in
                                HStack {
                                    Text(entry.reasonText)
                                        .font(.system(size: 14))
                                        .foregroundStyle(Theme.ink)
                                    Spacer()
                                    Text(entry.delta >= 0 ? "+\(entry.delta)" : "\(entry.delta)")
                                        .font(.system(size: 15, weight: .semibold))
                                        .foregroundStyle(entry.delta >= 0 ? Theme.accent : Theme.danger)
                                }
                                .padding(.horizontal, 16)
                                .frame(height: 48)
                                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 16)
                            }
                        }
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .stroke(Theme.line, lineWidth: 1)
                        )
                        .padding(16)
                    }
                }
            }
            .navigationTitle("积分明细")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                        .foregroundStyle(Theme.accent)
                }
            }
        }
    }
}
