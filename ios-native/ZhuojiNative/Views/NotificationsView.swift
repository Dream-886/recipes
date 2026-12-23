import SwiftUI

private struct ReadAllBody: Encodable {
    let all: Bool
}

struct NotificationsView: View {
    @EnvironmentObject private var auth: AuthStore
    @State private var list: [NotificationItem] = []
    @State private var unread = 0
    @State private var loading = true
    @State private var errorText = ""
    @State private var expandedId = ""
    @State private var markingAll = false

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(spacing: 12) {
                    if !errorText.isEmpty {
                        Text(errorText)
                            .font(.system(size: 13))
                            .foregroundStyle(Theme.danger)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if loading && list.isEmpty {
                        ProgressView().tint(Theme.accent).padding(.top, 60)
                    } else if list.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "bell")
                                .font(.system(size: 32, weight: .light))
                                .foregroundStyle(Theme.muted.opacity(0.6))
                            Text("还没有通知")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(Theme.muted)
                        }
                        .padding(.top, 80)
                    } else {
                        ForEach(list) { item in
                            notificationCard(item)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .refreshable {
                await load()
            }
        }
        .navigationTitle("通知")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if unread > 0 {
                    Button(markingAll ? "…" : "全部已读") {
                        markAll()
                    }
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(Theme.accent)
                    .disabled(markingAll)
                }
            }
        }
        .task {
            await load()
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                if Task.isCancelled { break }
                await load()
            }
        }
    }

    private func notificationCard(_ item: NotificationItem) -> some View {
        let expanded = expandedId == item.id
        return Button {
            toggle(item)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Image(systemName: item.iconName)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(item.isSeen ? Theme.muted : Theme.accent)
                        .frame(width: 18)
                    Text(item.title ?? item.kindLabel)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.ink)
                        .lineLimit(1)
                    if !item.isSeen {
                        Circle()
                            .fill(Theme.accent)
                            .frame(width: 7, height: 7)
                    }
                    Spacer(minLength: 4)
                    Text(timeAgo(item.createdAt))
                        .font(.system(size: 11))
                        .foregroundStyle(Theme.muted)
                }
                if expanded {
                    Text(item.body ?? "")
                        .font(.system(size: 14))
                        .lineSpacing(4)
                        .foregroundStyle(Theme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else if let body = item.body, !body.isEmpty {
                    Text(body)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.muted)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(14)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(item.isSeen ? Theme.line : Theme.accent.opacity(0.4), lineWidth: 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(FullHitButtonStyle())
    }

    private func load() async {
        do {
            let res: NotificationsResponse = try await APIClient.shared.get("/api/notifications")
            list = res.list
            unread = res.unread ?? 0
            auth.unread = max(0, unread)
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "拿不到通知，检查一下网络"
        }
        loading = false
    }

    private func toggle(_ item: NotificationItem) {
        expandedId = expandedId == item.id ? "" : item.id
        guard !item.isSeen else { return }
        Task { @MainActor in
            if let res: UnreadResponse = try? await APIClient.shared.post("/api/notifications/read", body: ["id": item.id]) {
                unread = res.unread ?? max(0, unread - 1)
                auth.unread = max(0, unread)
                if let index = list.firstIndex(where: { $0.id == item.id }) {
                    list[index].seen = 1
                }
            }
        }
    }

    private func markAll() {
        if markingAll { return }
        markingAll = true
        Task { @MainActor in
            let _: OkResponse? = try? await APIClient.shared.post("/api/notifications/read", body: ReadAllBody(all: true))
            markingAll = false
            await load()
        }
    }

    private func timeAgo(_ at: Double?) -> String {
        guard let at else { return "" }
        let date: Date
        if at > 10_000_000_000 {
            date = Date(timeIntervalSince1970: at / 1000)
        } else {
            date = Date(timeIntervalSince1970: at)
        }
        let diff = Date().timeIntervalSince(date)
        if diff < 60 { return "刚刚" }
        if diff < 3600 { return "\(Int(diff / 60)) 分钟前" }
        if diff < 86400 { return "\(Int(diff / 3600)) 小时前" }
        if diff < 86400 * 30 { return "\(Int(diff / 86400)) 天前" }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "yyyy/M/d"
        return formatter.string(from: date)
    }
}
