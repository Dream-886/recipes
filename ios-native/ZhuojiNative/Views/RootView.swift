import SwiftUI
import UIKit

struct RootView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        SkinState.current = auth.nativeSkin
        return ZStack {
            SkinBackground()
            Group {
                if !auth.ready {
                    SplashView(skinId: auth.nativeSkin)
                        .transition(.opacity)
                } else if auth.user == nil {
                    LoginView()
                        .transition(reduceMotion ? .opacity : .opacity.combined(with: .scale(scale: 1.015)))
                } else {
                    MainTabView()
                        .transition(
                            reduceMotion
                                ? .opacity
                                : .asymmetric(
                                    insertion: .opacity.combined(with: .offset(y: 8)),
                                    removal: .opacity
                                )
                        )
                }
            }
            ToastOverlayView()
                .zIndex(200)
            if auth.showUpdate, let info = auth.updateInfo {
                UpdateGateView(
                    info: info,
                    forced: auth.updateForced,
                    onDismiss: {
                        if !auth.updateForced { auth.showUpdate = false }
                    }
                )
                .zIndex(100)
            }
        }
        .animation(reduceMotion ? .easeInOut(duration: 0.2) : .easeOut(duration: 0.28), value: auth.ready)
        .animation(reduceMotion ? .easeInOut(duration: 0.2) : .easeOut(duration: 0.28), value: auth.user?.id ?? "")
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.3), value: auth.nativeSkin)
        .task {
            await auth.bootstrap()
            await auth.checkUpdate()
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                if Task.isCancelled { break }
                if auth.user != nil { await auth.refreshUnread() }
            }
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
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    @State private var tab = 0
    @State private var mineHideDock = false
    @State private var squareHideDock = false
    @State private var showSearch = false
    @State private var reloadToken = 0
    @State private var notice: NoticeItem?
    @State private var siteConfig: SiteConfig?
    @State private var activeActivity: ActiveActivityItem?

    private var activeScope: RecipeScope {
        tab == 0 ? .mine : .square
    }

    private var dockVisible: Bool {
        !showSearch && !(tab == 0 ? mineHideDock : squareHideDock)
    }

    private var pageAnimation: Animation {
        reduceMotion ? .easeInOut(duration: 0.2) : Motion.page
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            RecipeListView(
                scope: .mine,
                siteConfig: siteConfig,
                onGoSquare: { selectTab(1) },
                onSelectTab: { target in selectTab(target == .square ? 1 : 0) },
                hideDock: $mineHideDock,
                isActive: tab == 0,
                reloadToken: reloadToken
            )
            .opacity(tab == 0 ? 1 : 0)
            .offset(x: tab == 0 || reduceMotion ? 0 : -10)
            .allowsHitTesting(tab == 0 && !showSearch)
            .accessibilityHidden(tab != 0)
            .zIndex(tab == 0 ? 1 : 0)

            RecipeListView(
                scope: .square,
                siteConfig: siteConfig,
                onGoSquare: { selectTab(1) },
                onSelectTab: { target in selectTab(target == .square ? 1 : 0) },
                hideDock: $squareHideDock,
                isActive: tab == 1,
                reloadToken: reloadToken
            )
            .opacity(tab == 1 ? 1 : 0)
            .offset(x: tab == 1 || reduceMotion ? 0 : 10)
            .allowsHitTesting(tab == 1 && !showSearch)
            .accessibilityHidden(tab != 1)
            .zIndex(tab == 1 ? 1 : 0)

            if dockVisible {
                WxDock(
                    active: activeScope,
                    onSelect: { target in selectTab(target == .square ? 1 : 0) },
                    onSearch: {
                        withAnimation(pageAnimation) { showSearch = true }
                    }
                )
                .transition(.opacity)
                .zIndex(5)
            }

            if showSearch {
                SearchView(
                    initialScope: activeScope == .square ? .square : .mine,
                    onChanged: { reloadToken += 1 },
                    onClose: {
                        withAnimation(pageAnimation) { showSearch = false }
                    }
                )
                .transition(Motion.searchIn)
                .zIndex(10)
            }
        }
        .animation(pageAnimation, value: tab)
        .animation(.easeInOut(duration: 0.18), value: dockVisible)
        .tint(Theme.accent)
        .task {
            await auth.reloadSkin()
            await loadStartupContent()
        }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 4_000_000_000)
                if Task.isCancelled { break }
                await refreshSiteConfig()
            }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active { Task { await refreshSiteConfig() } }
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

    private func selectTab(_ target: Int) {
        guard target != tab else { return }
        withAnimation(pageAnimation) {
            tab = target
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

    private func refreshSiteConfig() async {
        guard TokenStore.shared.hasToken else { return }
        if let res: SiteConfigResponse = try? await APIClient.shared.get("/api/site/config") {
            siteConfig = res.siteConfig
        }
    }

    private func handleActivityAction(_ act: SiteActivity) {
        let type = act.actionType ?? "none"
        let value = (act.actionValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if type == "url", let url = URL(string: value), url.scheme == "http" || url.scheme == "https" {
            UIApplication.shared.open(url)
        } else if type == "square" {
            selectTab(1)
        } else if type == "recipe" {
            selectTab(0)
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
                .contentShape(Rectangle())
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
                .contentShape(Rectangle())
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
    }
}
