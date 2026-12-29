import SwiftUI
import UIKit

enum RecipeScope: Equatable {
    case mine
    case square

    var title: String {
        switch self {
        case .mine: return "我的菜谱"
        case .square: return "广场"
        }
    }

    var emptyTitle: String {
        switch self {
        case .mine: return "你还没有加过菜谱"
        case .square: return "广场还没有新菜谱"
        }
    }
}

struct RecipeListView: View {
    @EnvironmentObject private var auth: AuthStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    let scope: RecipeScope
    var siteConfig: SiteConfig? = nil
    var onGoSquare: (() -> Void)? = nil
    var onSelectTab: ((RecipeScope) -> Void)? = nil
    @Binding var hideDock: Bool
    var isActive: Bool = true
    var reloadToken: Int = 0

    @State private var all: [Recipe] = []
    @State private var loading = true
    @State private var errorText = ""
    @State private var selectedTag = ""
    @State private var loadedOnce = false
    @State private var editorTarget: EditorTarget?
    @State private var showScan = false
    @State private var showProfile = false
    @State private var showNotifications = false
    @State private var viewedUserId: String?
    @State private var activitySlide: CarouselSlide?
    @State private var path: [Recipe] = []
    @State private var cardsShown = false
    @State private var hasAnimatedCards = false
    @State private var categoryRoute: CategoryRoute?

    var body: some View {
        NavigationStack(path: $path) {
            ZStack(alignment: .bottom) {
                SkinBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        header
                        if scope == .mine {
                            recommendCard
                        }
                        if scope == .square && !all.isEmpty {
                            if !carouselSlides.isEmpty {
                                SquareCarouselView(
                                    slides: carouselSlides,
                                    onOpenSlide: { activitySlide = $0 }
                                )
                            }
                            SquareCategoryGrid(recipes: squareRecipes) { tile in
                                categoryRoute = CategoryRoute(title: tile.title, tags: tile.tags)
                            }
                        }
                        if scope == .mine && !tagList.isEmpty {
                            tagChips
                        }
                        content
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                    .padding(.bottom, 108)
                }
                .refreshable {
                    await load()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: Recipe.self) { recipe in
                RecipeDetailView(recipe: recipe) {
                    Task { await load() }
                }
                .toolbar(.visible, for: .navigationBar)
            }
            .navigationDestination(isPresented: $showProfile) {
                ProfileView()
                    .toolbar(.visible, for: .navigationBar)
            }
            .navigationDestination(isPresented: $showNotifications) {
                NotificationsView()
                    .toolbar(.visible, for: .navigationBar)
            }
            .navigationDestination(isPresented: Binding(
                get: { viewedUserId != nil },
                set: { if !$0 { viewedUserId = nil } }
            )) {
                if let id = viewedUserId {
                    UserProfileView(userId: id)
                        .toolbar(.visible, for: .navigationBar)
                }
            }
            .navigationDestination(isPresented: Binding(
                get: { editorTarget != nil },
                set: { if !$0 { editorTarget = nil } }
            )) {
                if let target = editorTarget {
                    EditorView(draft: target.draft) {
                        Task { await load() }
                    }
                    .toolbar(.visible, for: .navigationBar)
                }
            }
            .navigationDestination(isPresented: Binding(
                get: { categoryRoute != nil },
                set: { if !$0 { categoryRoute = nil } }
            )) {
                if let route = categoryRoute {
                    CategoryRecipesView(route: route, recipes: squareRecipes)
                        .toolbar(.visible, for: .navigationBar)
                }
            }
            .navigationDestination(isPresented: $showScan) {
                ScanView { draft in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                        editorTarget = EditorTarget(draft: draft)
                    }
                }
                .toolbar(.hidden, for: .navigationBar)
            }
            .task {
                if !loadedOnce {
                    loadedOnce = true
                    await load()
                }
                await auth.refreshUnread()
            }
            .task {
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 3_000_000_000)
                    if Task.isCancelled { break }
                    await load(silent: true)
                    await auth.refreshUnread()
                }
            }
            .onChange(of: showNotifications) { open in
                if !open { Task { await auth.refreshUnread() } }
            }
            .fullScreenCover(item: $activitySlide) { slide in
                ActivityDetailView(slide: slide)
            }
            .onAppear { syncDockVisibility() }
            .onChange(of: path.count) { _ in syncDockVisibility() }
            .onChange(of: showProfile) { _ in syncDockVisibility() }
            .onChange(of: showNotifications) { _ in syncDockVisibility() }
            .onChange(of: viewedUserId) { _ in syncDockVisibility() }
            .onChange(of: showScan) { _ in syncDockVisibility() }
            .onChange(of: editorTarget != nil) { _ in syncDockVisibility() }
            .onChange(of: categoryRoute != nil) { _ in syncDockVisibility() }
            .onChange(of: reloadToken) { _ in
                Task { await load() }
            }
        }
    }

    // MARK: - 顶部标题与按钮

    private var header: some View {
        HStack(alignment: .top) {
            Text(scope.title)
                .font(.system(size: 33, weight: .heavy, design: .serif))
                .tracking(-1)
                .foregroundStyle(Theme.ink)
                .padding(.top, 2)
            Spacer()
            HStack(spacing: 6) {
                if scope == .mine {
                    headerButton(icon: "camera", label: "识别配方") {
                        showScan = true
                    }
                    headerButton(icon: "plus", label: "新建菜谱") {
                        editorTarget = EditorTarget(draft: RecipeDraft())
                    }
                }
                Button {
                    showNotifications = true
                } label: {
                    ZStack(alignment: .topTrailing) {
                        Image(systemName: "bell")
                            .font(.system(size: 18, weight: .medium))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 36, height: 36)
                            .contentShape(Rectangle())
                        if auth.unread > 0 {
                            Text(auth.unread > 99 ? "99+" : "\(auth.unread)")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 4)
                                .frame(minWidth: 17, minHeight: 17)
                                .background(Theme.danger)
                                .clipShape(Capsule())
                                .overlay(Capsule().stroke(Theme.paper, lineWidth: 1.5))
                                .offset(x: 1, y: 1)
                        }
                    }
                }
                .buttonStyle(PressableButtonStyle(scale: 0.94))
                .accessibilityLabel("通知")
                Button {
                    showProfile = true
                } label: {
                    avatarView
                }
                .buttonStyle(PressableButtonStyle(scale: 0.94))
                .accessibilityLabel("我的")
            }
        }
    }

    private func headerButton(icon: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(Theme.ink)
                .frame(width: 36, height: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(label)
    }

    @ViewBuilder
    private var avatarView: some View {
        let size: CGFloat = 34
        ZStack {
            Theme.paperDeep
            if let raw = auth.user?.avatar, !raw.isEmpty, let url = APIClient.shared.avatarURL(raw) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        avatarLetter
                    }
                }
            } else {
                avatarLetter
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(Circle().stroke(Theme.line, lineWidth: 1))
    }

    private var avatarLetter: some View {
        Text(auth.user?.initial ?? "我")
            .font(.system(size: 14, weight: .semibold, design: .serif))
            .foregroundStyle(Theme.ink.opacity(0.65))
            .frame(width: 34, height: 34)
    }

    // MARK: - 推荐位

    private var activeRecommend: SiteRecommend? {
        guard let rec = siteConfig?.recommend,
              rec.enabled == true,
              withinTimeWindow(rec.startAt, rec.endAt),
              !((rec.title ?? "").isEmpty && (rec.text ?? "").isEmpty) else { return nil }
        return rec
    }

    @ViewBuilder
    private var recommendCard: some View {
        if let rec = activeRecommend {
            if rec.actionType == "recipe",
               let id = rec.actionValue,
               let target = all.first(where: { $0.id == id }) {
                NavigationLink(value: target) {
                    recommendCardContent(rec)
                }
                .buttonStyle(FullHitButtonStyle())
            } else {
                Button {
                    let type = rec.actionType ?? "none"
                    let value = (rec.actionValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                    if type == "url", let url = URL(string: value), url.scheme == "http" || url.scheme == "https" {
                        UIApplication.shared.open(url)
                    } else if type == "square" {
                        onGoSquare?()
                    }
                } label: {
                    recommendCardContent(rec)
                }
                .buttonStyle(FullHitButtonStyle())
            }
        }
    }

    private func recommendCardContent(_ rec: SiteRecommend) -> some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("推荐")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                if let title = rec.title, !title.isEmpty {
                    Text(title)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.leading)
                }
                if let text = rec.text, !text.isEmpty {
                    Text(text)
                        .font(.system(size: 12))
                        .lineSpacing(2)
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.leading)
                        .lineLimit(3)
                }
            }
            Spacer(minLength: 0)
            if (rec.actionType ?? "none") != "none" {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                    .padding(.top, 3)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.cardStroke, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 8, x: 0, y: 3)
    }

    // MARK: - 标签筛选

    private var mineRecipes: [Recipe] {
        let myId = auth.user?.id ?? ""
        return all.filter { $0.authorId == myId }
    }

    private var squareRecipes: [Recipe] {
        let myId = auth.user?.id ?? ""
        return all.filter { $0.authorId != myId }
    }

    private var scopeRecipes: [Recipe] {
        scope == .mine ? mineRecipes : squareRecipes
    }

    private var carouselSlides: [CarouselSlide] {
        if let list = siteConfig?.carousel { return list.filter { $0.isOn } }
        return []
    }

    private var tagList: [String] {
        var counts: [String: Int] = [:]
        for recipe in scopeRecipes {
            for tag in recipe.tags where !tag.isEmpty {
                counts[tag, default: 0] += 1
            }
        }
        return counts.sorted { a, b in
            if a.value != b.value { return a.value > b.value }
            return a.key < b.key
        }
        .prefix(12)
        .map { $0.key }
    }

    private var tagChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(tagList, id: \.self) { tag in
                    let on = selectedTag == tag
                    Button {
                        selectedTag = on ? "" : tag
                    } label: {
                        Text(tag)
                            .font(.system(size: 13, weight: on ? .semibold : .regular))
                            .foregroundStyle(on ? .white : Theme.ink)
                            .padding(.horizontal, 13)
                            .frame(height: 32)
                            .background(on ? Theme.accent : Theme.card)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(on ? Color.clear : Theme.line, lineWidth: 1))
                            .animation(reduceMotion ? nil : Motion.soft, value: on)
                    }
                    .buttonStyle(PressableButtonStyle(scale: 0.96))
                }
            }
            .padding(.vertical, 1)
        }
    }

    // MARK: - 列表内容

    private var filtered: [Recipe] {
        guard scope == .mine, !selectedTag.isEmpty else { return scopeRecipes }
        return scopeRecipes.filter { $0.tags.contains(selectedTag) }
    }

    @ViewBuilder
    private var content: some View {
        if loading && all.isEmpty {
            VStack(spacing: 12) {
                ProgressView().tint(Theme.accent)
                Text("正在加载菜谱…")
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 60)
        } else if all.isEmpty && !errorText.isEmpty {
            VStack(spacing: 14) {
                Text(errorText)
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center)
                Button {
                    Task { await load() }
                } label: {
                    Text("重试")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .padding(.horizontal, 24)
                        .frame(height: 42)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 50)
        } else if filtered.isEmpty {
            VStack(spacing: 14) {
                Text(scope == .mine && scopeRecipes.isEmpty ? scope.emptyTitle : "没有找到\(selectedTag.isEmpty ? "这个分类" : "「\(selectedTag)」")的菜谱")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                if scope == .mine && scopeRecipes.isEmpty {
                    Button {
                        showScan = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "sparkles")
                            Text("识别一张配方")
                        }
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .padding(.horizontal, 18)
                        .frame(height: 42)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(FullHitButtonStyle())
                    Button {
                        editorTarget = EditorTarget(draft: RecipeDraft())
                    } label: {
                        Text("手动新建")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Theme.ink)
                            .padding(.horizontal, 18)
                            .frame(height: 42)
                            .background(Theme.card)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                    }
                    .buttonStyle(FullHitButtonStyle())
                } else {
                    Button {
                        selectedTag = ""
                    } label: {
                        Text("看全部菜谱")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Theme.ink)
                            .padding(.horizontal, 16)
                            .frame(height: 40)
                            .background(Theme.card)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(Theme.line, lineWidth: 1))
                    }
                    .buttonStyle(FullHitButtonStyle())
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 60)
        } else {
            LazyVStack(spacing: 12) {
                ForEach(Array(filtered.enumerated()), id: \.element.id) { index, recipe in
                    NavigationLink(value: recipe) {
                        RecipeCard(
                            recipe: recipe,
                            onTapAuthor: (recipe.authorId.isEmpty || recipe.authorId == (auth.user?.id ?? "")) ? nil : {
                                viewedUserId = recipe.authorId
                            }
                        )
                    }
                    .buttonStyle(PressableButtonStyle(scale: 0.985))
                    .opacity(cardsShown ? 1 : 0)
                    .offset(y: cardsShown || reduceMotion ? 0 : 8)
                    .animation(
                        reduceMotion ? nil : .easeOut(duration: 0.26).delay(Double(min(index, 5)) * 0.035),
                        value: cardsShown
                    )
                }
            }
        }
    }

    private func load(silent: Bool = false) async {
        if all.isEmpty {
            loading = true
        }
        do {
            let res: RecipesResponse = try await APIClient.shared.get("/api/recipes")
            all = res.recipes
            errorText = ""
        } catch let error as APIClient.APIError {
            if !silent { errorText = error.message }
        } catch {
            if !silent { errorText = "菜谱加载失败，检查一下网络" }
        }
        loading = false
        if !hasAnimatedCards {
            hasAnimatedCards = true
            cardsShown = false
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) {
                if reduceMotion {
                    cardsShown = true
                } else {
                    withAnimation(Motion.soft) { cardsShown = true }
                }
            }
        } else {
            cardsShown = true
        }
    }

    private func syncDockVisibility() {
        hideDock = !path.isEmpty || showProfile || showNotifications || viewedUserId != nil || showScan || editorTarget != nil || categoryRoute != nil
    }
}