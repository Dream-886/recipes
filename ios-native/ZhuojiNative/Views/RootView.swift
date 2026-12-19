import SwiftUI

struct RootView: View {
    @EnvironmentObject private var auth: AuthStore

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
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

struct MainTabView: View {
    @State private var tab = 0
    @State private var notice: NoticeItem?

    var body: some View {
        TabView(selection: $tab) {
            RecipeListView(scope: .mine)
                .tabItem { Label("菜谱", systemImage: "book.closed.fill") }
                .tag(0)
            RecipeListView(scope: .square)
                .tabItem { Label("广场", systemImage: "square.grid.2x2.fill") }
                .tag(1)
            ProfileView()
                .tabItem { Label("我的", systemImage: "person.fill") }
                .tag(2)
        }
        .tint(Theme.accent)
        .task {
            await loadNotice()
        }
        .sheet(item: $notice) { item in
            NoticeSheetView(notice: item) {
                Task { @MainActor in
                    let _: OkResponse? = try? await APIClient.shared.post("/api/notice/seen", body: ["id": item.id])
                    notice = nil
                }
            }
        }
    }

    private func loadNotice() async {
        if let res: NoticeResponse = try? await APIClient.shared.get("/api/notice") {
            notice = res.notice
        }
    }
}

struct NoticeSheetView: View {
    let notice: NoticeItem
    let onConfirm: () -> Void

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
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
                        .foregroundStyle(.white)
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
