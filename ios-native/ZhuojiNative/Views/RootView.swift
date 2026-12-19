import SwiftUI
import UIKit

struct RootView: View {
    @EnvironmentObject private var auth: AuthStore

    var body: some View {
        SkinState.current = auth.nativeSkin
        return ZStack {
            SkinBackground()
            if !auth.ready {
                SplashView()
            } else if auth.user == nil {
                LoginView()
            } else {
                MainTabView()
            }
        }
        .task {
            await auth.bootstrap()
        }
    }
}

struct SplashView: View {
    var body: some View {
        VStack(spacing: 18) {
            Image("Logo")
                .resizable()
                .frame(width: 84, height: 84)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            Text("灼记")
                .font(.system(size: 34, weight: .bold, design: .serif))
                .foregroundStyle(Theme.ink)
            ProgressView()
                .tint(Theme.accent)
        }
    }
}

struct ActiveActivityItem: Identifiable {
    let id: String
    let activity: SiteActivity
}

func withinTimeWindow(_ startAt: Double?, _ endAt: Double?) -> Bool {
    let now = Date().timeIntervalSince1970 * 1000
    let start = startAt ?? 0
    let end = endAt ?? 0
    if start > 0 && now < start { return false }
    if end > 0 && now > end { return false }
    return true
}

struct MainTabView: View {
    @State private var tab = 0
    @State private var notice: NoticeItem?
    @State private var siteConfig: SiteConfig?
    @State private var activeActivity: ActiveActivityItem?

    var body: some View {
        ZStack {
            if tab == 0 {
                RecipeListView(
                    scope: .mine,
                    siteConfig: siteConfig,
                    onGoSquare: { tab = 1 },
                    onSelectTab: { target in tab = target == .square ? 1 : 0 }
                )
            } else {
                RecipeListView(
                    scope: .square,
                    siteConfig: siteConfig,
                    onGoSquare: { tab = 1 },
                    onSelectTab: { target in tab = target == .square ? 1 : 0 }
                )
            }
        }
        .tint(Theme.accent)
        .task {
            await loadStartupContent()
        }
        .sheet(item: $notice) { item in
            NoticeSheetView(notice: item) {
                Task { @MainActor in
                    let _: OkResponse? = try? await APIClient.shared.post("/api/notice/seen", body: ["id": item.id])
                    notice = nil
                }
            }
        }
        .sheet(item: $activeActivity) { item in
            ActivitySheetView(activity: item.activity) {
                UserDefaults.standard.set(item.id, forKey: "zhuoji.activitySeen")
                activeActivity = nil
                handleActivityAction(item.activity)
            }
        }
    }

    private func loadStartupContent() async {
        if let res: NoticeResponse = try? await APIClient.shared.get("/api/notice") {
            notice = res.notice
        }
        if let res: SiteConfigResponse = try? await APIClient.shared.get("/api/site/config") {
            siteConfig = res.siteConfig
            if let act = res.siteConfig?.activity,
               act.enabled == true,
               let id = act.id, !id.isEmpty,
               withinTimeWindow(act.startAt, act.endAt),
               !((act.title ?? "").isEmpty && (act.text ?? "").isEmpty) {
                let seen = UserDefaults.standard.string(forKey: "zhuoji.activitySeen") ?? ""
                if act.once == false || seen != id {
                    activeActivity = ActiveActivityItem(id: id, activity: act)
                }
            }
        }
    }

    private func handleActivityAction(_ act: SiteActivity) {
        let type = act.actionType ?? "none"
        let value = (act.actionValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if type == "url", let url = URL(string: value), url.scheme == "http" || url.scheme == "https" {
            UIApplication.shared.open(url)
        } else if type == "square" {
            tab = 1
        } else if type == "recipe" {
            tab = 0
        }
    }
}

struct ActivitySheetView: View {
    let activity: SiteActivity
    let onConfirm: () -> Void

    var body: some View {
        ZStack {
            SkinBackground()
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .frame(width: 40, height: 40)
                        .background(Theme.paperDeep)
                        .clipShape(Circle())
                    Text("活动")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .tracking(2)
                }
                if let title = activity.title, !title.isEmpty {
                    Text(title)
                        .font(.system(size: 23, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.ink)
                }
                if let text = activity.text, !text.isEmpty {
                    ScrollView {
                        Text(text)
                            .font(.system(size: 15))
                            .lineSpacing(5)
                            .foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                Button(action: onConfirm) {
                    Text((activity.buttonText ?? "").isEmpty ? "知道了" : (activity.buttonText ?? "知道了"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                }
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
    }
}

struct NoticeSheetView: View {
    let notice: NoticeItem
    let onConfirm: () -> Void

    var body: some View {
        ZStack {
            SkinBackground()
            VStack(alignment: .leading, spacing: 16) {
                Text("公告")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                    .tracking(2)
                Text(notice.title ?? "灼记公告")
                    .font(.system(size: 24, weight: .bold, design: .serif))
                    .foregroundStyle(Theme.ink)
                ScrollView {
                    Text(notice.body ?? "")
                        .font(.system(size: 15))
                        .lineSpacing(5)
                        .foregroundStyle(Theme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                Button(action: onConfirm) {
                    Text("知道了")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                }
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
    }
}
