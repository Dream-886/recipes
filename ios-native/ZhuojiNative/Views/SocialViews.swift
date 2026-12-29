import SwiftUI

// MARK: - 头像小部件

struct SocialAvatar: View {
    let user: SocialUser
    var size: CGFloat = 42

    var body: some View {
        ZStack {
            Theme.paperDeep
            if let raw = user.avatar, !raw.isEmpty, let url = APIClient.shared.avatarURL(raw) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        letter
                    }
                }
            } else {
                letter
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(Theme.line, lineWidth: 1))
    }

    private var letter: some View {
        Text(user.initial)
            .font(.system(size: size * 0.4, weight: .bold, design: .serif))
            .foregroundStyle(Theme.accent)
            .frame(width: size, height: size)
    }
}

// MARK: - 粉丝 / 关注列表

enum UserListKind {
    case followers
    case following

    var title: String { self == .followers ? "粉丝" : "关注" }
}

struct UserListView: View {
    @EnvironmentObject private var auth: AuthStore
    let userId: String
    let kind: UserListKind

    @State private var users: [SocialUser] = []
    @State private var loading = true
    @State private var errorText = ""
    @State private var busy: Set<String> = []

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                            .padding(.horizontal, 4)
                    }
                    if loading && users.isEmpty {
                        ProgressView().tint(Theme.accent)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 60)
                    } else if users.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "person.2")
                                .font(.system(size: 30, weight: .light))
                                .foregroundStyle(Theme.muted.opacity(0.6))
                            Text(kind == .followers ? "还没有粉丝" : "还没有关注任何人")
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.muted)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 80)
                    } else {
                        Text("\(kind.title) · \(users.count) 人")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                            .padding(.horizontal, 4)
                        VStack(spacing: 0) {
                            ForEach(Array(users.enumerated()), id: \.element.id) { index, user in
                                if index > 0 {
                                    Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 64)
                                }
                                userRow(user)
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
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .refreshable { await load() }
        }
        .navigationTitle(kind.title)
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func userRow(_ user: SocialUser) -> some View {
        HStack(spacing: 10) {
            NavigationLink {
                UserProfileView(userId: user.id)
            } label: {
                HStack(spacing: 10) {
                    SocialAvatar(user: user, size: 42)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(user.displayName)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                        Text("@\(user.username) · \(user.levelName ?? "新手")")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(FullHitButtonStyle())

            if user.id != auth.user?.id {
                Button {
                    Task { await toggleFollow(user) }
                } label: {
                    Text(user.isFollowing == true ? "已关注" : "关注")
                        .font(.system(size: 12, weight: user.isFollowing == true ? .medium : .semibold))
                        .foregroundStyle(user.isFollowing == true ? Theme.ink : Theme.onAccent)
                        .padding(.horizontal, 13)
                        .frame(height: 30)
                        .background(user.isFollowing == true ? Theme.card : Theme.accent)
                        .clipShape(Capsule())
                        .overlay(
                            Capsule().stroke(user.isFollowing == true ? Theme.line : Color.clear, lineWidth: 1)
                        )
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(busy.contains(user.id))
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
    }

    private func load() async {
        do {
            let list = kind == .followers
                ? try await APIClient.shared.loadFollowers(userId: userId)
                : try await APIClient.shared.loadFollowing(userId: userId)
            users = list
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "拿不到列表，检查一下网络"
        }
        loading = false
    }

    private func toggleFollow(_ user: SocialUser) async {
        guard !busy.contains(user.id) else { return }
        busy.insert(user.id)
        defer { busy.remove(user.id) }
        if let res = try? await APIClient.shared.toggleFollow(userId: user.id) {
            if let index = users.firstIndex(where: { $0.id == user.id }) {
                users[index].isFollowing = res.following ?? !(user.isFollowing ?? false)
            }
        }
    }
}

// MARK: - 他人主页

struct UserProfileView: View {
    @EnvironmentObject private var auth: AuthStore
    let userId: String

    @State private var user: SocialUser?
    @State private var recipes: [Recipe] = []
    @State private var loading = true
    @State private var errorText = ""
    @State private var following = false
    @State private var followersCount = 0
    @State private var busy = false
    @State private var alertText = ""
    @State private var showReport = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                    }
                    if let user {
                        hero(user)
                        statsCard(user)
                        if !recipes.isEmpty {
                            Text("TA 的菜谱")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .padding(.horizontal, 2)
                            VStack(spacing: 12) {
                                ForEach(recipes) { recipe in
                                    NavigationLink {
                                        RecipeDetailView(recipe: recipe) {
                                            Task { await load() }
                                        }
                                        .toolbar(.visible, for: .navigationBar)
                                    } label: {
                                        RecipeCard(recipe: recipe)
                                    }
                                    .buttonStyle(PressableButtonStyle())
                                }
                            }
                        }
                    } else if loading {
                        ProgressView().tint(Theme.accent)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 70)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .refreshable { await load() }
        }
        .navigationTitle("个人主页")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let user, user.isMe != true, user.id != auth.user?.id {
                    Menu {
                        Button {
                            showReport = true
                        } label: {
                            Label("举报该用户", systemImage: "exclamationmark.triangle")
                        }
                        Button(role: .destructive) {
                            Task { await block(user) }
                        } label: {
                            Label("拉黑作者", systemImage: "hand.raised")
                        }
                        if let url = URL(string: "https://app.aiyz.cloud") {
                            ShareLink(item: url) {
                                Label("分享主页", systemImage: "square.and.arrow.up")
                            }
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 36, height: 36)
                    }
                }
            }
        }
        .sheet(isPresented: $showReport) {
            if let user {
                ReportUserSheet(user: user) {
                    alertText = "举报已提交，管理员会尽快核实处理"
                }
            }
        }
        .task { await load() }
        .alert(alertText, isPresented: Binding(
            get: { !alertText.isEmpty },
            set: { if !$0 { alertText = "" } }
        )) {
            Button("好", role: .cancel) {}
        }
    }

    private func hero(_ user: SocialUser) -> some View {
        HStack(alignment: .top, spacing: 14) {
            SocialAvatar(user: user, size: 60)
            VStack(alignment: .leading, spacing: 4) {
                Text(user.displayName)
                    .font(.system(size: 21, weight: .bold))
                    .foregroundStyle(Theme.ink)
                Text("@\(user.username) · \(user.levelName ?? "新手")")
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.muted)
                if let title = user.title, !title.isEmpty {
                    Text(title)
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .padding(.horizontal, 8)
                        .frame(height: 22)
                        .background(Theme.paperDeep)
                        .clipShape(Capsule())
                        .padding(.top, 2)
                }
            }
            Spacer(minLength: 0)
            if user.isMe != true && user.id != auth.user?.id {
                Button {
                    Task { await toggleFollow() }
                } label: {
                    Text(following ? "已关注" : "关注")
                        .font(.system(size: 12.5, weight: following ? .medium : .semibold))
                        .foregroundStyle(following ? Theme.ink : Theme.onAccent)
                        .padding(.horizontal, 14)
                        .frame(height: 32)
                        .background(following ? Theme.card : Theme.accent)
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(following ? Theme.line : Color.clear, lineWidth: 1))
                }
                .buttonStyle(FullHitButtonStyle())
                .disabled(busy)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 9, x: 0, y: 4)
    }

    private func statsCard(_ user: SocialUser) -> some View {
        HStack(spacing: 0) {
            statCell("\(user.recipes ?? recipes.count)", "菜谱", accent: false)
            divider
            statCell("\(user.likes ?? 0)", "获赞", accent: false)
            divider
            NavigationLink {
                UserListView(userId: userId, kind: .followers)
            } label: {
                statCell("\(followersCount)", "粉丝", accent: false)
            }
            .buttonStyle(FullHitButtonStyle())
            divider
            NavigationLink {
                UserListView(userId: userId, kind: .following)
            } label: {
                statCell("\(user.following ?? 0)", "关注", accent: false)
            }
            .buttonStyle(FullHitButtonStyle())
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

    private func statCell(_ value: String, _ label: String, accent: Bool) -> some View {
        VStack(spacing: 4) {
            Text(value)
                .font(.system(size: 19, weight: .bold, design: .serif))
                .foregroundStyle(accent ? Theme.accent : Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(label)
                .font(.system(size: 12))
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }

    private func menuCard(_ user: SocialUser) -> some View {
        VStack(spacing: 0) {
            Button {
                alertText = "可以在「意见反馈」里提交对该用户的举报信息"
            } label: {
                menuRow(icon: "exclamationmark.triangle", title: "举报该用户")
            }
            .buttonStyle(FullHitButtonStyle())
            Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
            Button {
                Task { await block(user) }
            } label: {
                menuRow(icon: "hand.raised", title: "拉黑作者")
            }
            .buttonStyle(FullHitButtonStyle())
            if let url = URL(string: "https://app.aiyz.cloud") {
                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 52)
                ShareLink(item: url) {
                    menuRow(icon: "square.and.arrow.up", title: "分享主页")
                }
                .buttonStyle(FullHitButtonStyle())
            }
        }
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

    private func menuRow(icon: String, title: String) -> some View {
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

    private func load() async {
        do {
            let res = try await APIClient.shared.socialProfile(userId: userId)
            user = res.user
            recipes = res.recipes ?? []
            following = res.user.isFollowing ?? false
            followersCount = res.user.followers ?? 0
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "拿不到主页信息，检查一下网络"
        }
        loading = false
    }

    private func toggleFollow() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        if let res = try? await APIClient.shared.toggleFollow(userId: userId) {
            following = res.following ?? !following
            followersCount = res.followers ?? followersCount
        }
    }

    private func block(_ user: SocialUser) async {
        do {
            try await APIClient.shared.blockUser(user.id)
            alertText = "已拉黑 \(user.displayName)，TA 的菜谱不会再出现在你的广场里"
        } catch {
            alertText = "拉黑失败，稍后再试"
        }
    }
}

// MARK: - 更新门（普通热更新底部弹层 / 强制更新全屏）

struct UpdateGateView: View {
    let info: AppUpdateInfo
    let forced: Bool
    let onDismiss: () -> Void
    @Environment(\.openURL) private var openURL

    private var downloadURL: URL? {
        let raw = info.iosUrl ?? info.androidUrl ?? ""
        return URL(string: raw)
    }

    var body: some View {
        if forced {
            forcedView
        } else {
            normalView
        }
    }

    private var notes: [String] {
        let list = (info.notes ?? []).filter { !$0.isEmpty }
        return list.isEmpty ? ["修复已知问题，优化使用体验"] : list
    }

    private func updateAction() {
        if let url = downloadURL { openURL(url) }
        if !forced { onDismiss() }
    }

    private var normalView: some View {
        ZStack(alignment: .bottom) {
            Color.black.opacity(0.42)
                .ignoresSafeArea()
                .onTapGesture { onDismiss() }
            VStack(alignment: .leading, spacing: 14) {
                Capsule()
                    .fill(Theme.line)
                    .frame(width: 38, height: 4)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 2)
                HStack(spacing: 12) {
                    Image("Logo")
                        .resizable()
                        .frame(width: 46, height: 46)
                        .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                    VStack(alignment: .leading, spacing: 4) {
                        Text("发现新版本")
                            .font(.system(size: 22, weight: .bold, design: .serif))
                            .foregroundStyle(Theme.ink)
                        HStack(spacing: 7) {
                            Text("更新")
                                .font(.system(size: 10.5, weight: .bold))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 8)
                                .frame(height: 21)
                                .background(Theme.accentSoft)
                                .clipShape(Capsule())
                            Text("v\(info.latest)")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                        }
                    }
                    Spacer(minLength: 0)
                }
                noteCard
                HStack(spacing: 10) {
                    Button(action: onDismiss) {
                        Text("稍后再说")
                            .font(.system(size: 14.5, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    }
                    .buttonStyle(FullHitButtonStyle())
                    Button(action: updateAction) {
                        Text("立即更新")
                            .font(.system(size: 14.5, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(FullHitButtonStyle())
                }
                Text("点击更新后会在浏览器打开下载页，安装新版后重启即可")
                    .font(.system(size: 11))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .center)
            }
            .padding(18)
            .padding(.bottom, 14)
            .background(Theme.paper)
            .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
            .padding(.horizontal, 6)
            .padding(.bottom, 4)
        }
        .ignoresSafeArea(edges: .bottom)
    }

    private var noteCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("本次更新")
                .font(.system(size: 10.5, weight: .bold))
                .tracking(1)
                .foregroundStyle(Theme.muted)
            ForEach(notes, id: \.self) { note in
                HStack(alignment: .top, spacing: 8) {
                    Circle()
                        .fill(Theme.accent)
                        .frame(width: 4, height: 4)
                        .padding(.top, 6)
                    Text(note)
                        .font(.system(size: 13))
                        .lineSpacing(2)
                        .foregroundStyle(Theme.ink.opacity(0.86))
                }
            }
        }
        .padding(13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    private var forcedView: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(spacing: 0) {
                    Spacer(minLength: 18)
                    Image("Logo")
                        .resizable()
                        .frame(width: 60, height: 60)
                        .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
                        .shadow(color: Theme.cardShadow, radius: 10, x: 0, y: 6)
                    Text("灼记")
                        .font(.system(size: 22, weight: .bold, design: .serif))
                        .tracking(2)
                        .foregroundStyle(Theme.ink)
                        .padding(.top, 11)
                    Text("需要更新后才能继续")
                        .font(.system(size: 25, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.ink)
                        .padding(.top, 18)
                    Text("当前版本 v\(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") 已停止支持，请先更新到 v\(info.latest)。你的账号、菜谱和照片都会保留。")
                        .font(.system(size: 13))
                        .lineSpacing(3)
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .padding(.top, 8)
                        .padding(.horizontal, 8)
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("v\(info.latest)")
                                .font(.system(size: 20, weight: .bold, design: .serif))
                                .foregroundStyle(Theme.ink)
                            Spacer()
                            Text("强制更新")
                                .font(.system(size: 10.5, weight: .bold))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 8)
                                .frame(height: 21)
                                .background(Theme.accentSoft)
                                .clipShape(Capsule())
                        }
                        .padding(.bottom, 3)
                        ForEach(notes, id: \.self) { note in
                            HStack(alignment: .top, spacing: 8) {
                                Circle().fill(Theme.accent).frame(width: 4, height: 4).padding(.top, 6)
                                Text(note)
                                    .font(.system(size: 13))
                                    .lineSpacing(2)
                                    .foregroundStyle(Theme.ink.opacity(0.86))
                            }
                        }
                    }
                    .padding(15)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    .shadow(color: Theme.cardShadow, radius: 9, x: 0, y: 4)
                    .padding(.top, 18)
                    Button(action: updateAction) {
                        Text("立即更新")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 48)
                            .background(Theme.accent)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(FullHitButtonStyle())
                    .padding(.top, 18)
                    Text("强制更新不可跳过，更新完成后会自动重启应用")
                        .font(.system(size: 11.5))
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .padding(.top, 14)
                    Spacer(minLength: 20)
                }
                .padding(.horizontal, 18)
            }
        }
        .ignoresSafeArea()
    }
}

struct ReportUserSheet: View {
    let user: SocialUser
    let onDone: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var reason = ""
    @State private var detail = ""
    @State private var busy = false
    @State private var errorText = ""
    private let quickReasons = ["骚扰辱骂", "垃圾广告", "冒充他人", "违法违规", "其他"]

    var body: some View {
        NavigationStack {
            ZStack {
                SkinBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("举报 \(user.displayName)（@\(user.username)）")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                        HStack(spacing: 8) {
                            ForEach(quickReasons, id: \.self) { r in
                                Button {
                                    reason = r
                                } label: {
                                    Text(r)
                                        .font(.system(size: 12, weight: reason == r ? .semibold : .regular))
                                        .foregroundStyle(reason == r ? Theme.onAccent : Theme.ink)
                                        .padding(.horizontal, 10)
                                        .frame(height: 30)
                                        .background(reason == r ? Theme.accent : Theme.card)
                                        .clipShape(Capsule())
                                        .overlay(Capsule().stroke(reason == r ? Color.clear : Theme.line, lineWidth: 1))
                                }
                                .buttonStyle(FullHitButtonStyle())
                            }
                        }
                        TextField("举报原因（必填）", text: $reason)
                            .font(.system(size: 15))
                            .padding(.horizontal, 12)
                            .frame(height: 46)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        TextEditor(text: $detail)
                            .font(.system(size: 14))
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 120)
                            .padding(10)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                        if !errorText.isEmpty {
                            Text(errorText)
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.danger)
                        }
                        Button {
                            submit()
                        } label: {
                            Text(busy ? "提交中…" : "提交举报")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Theme.onAccent)
                                .frame(maxWidth: .infinity)
                                .frame(height: 46)
                                .background(reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? Theme.muted.opacity(0.45) : Theme.accent)
                                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                        }
                        .buttonStyle(FullHitButtonStyle())
                        .disabled(busy || reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    .padding(16)
                }
            }
            .navigationTitle("举报该用户")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
            }
        }
        .presentationDetents([.large])
    }

    private func submit() {
        if busy { return }
        let r = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !r.isEmpty else { return }
        busy = true
        errorText = ""
        Task { @MainActor in
            do {
                try await APIClient.shared.reportUser(userId: user.id, reason: r, detail: detail.trimmingCharacters(in: .whitespacesAndNewlines))
                dismiss()
                onDone()
            } catch let error as APIClient.APIError {
                errorText = error.message
            } catch {
                errorText = "提交失败，稍后再试"
            }
            busy = false
        }
    }
}
