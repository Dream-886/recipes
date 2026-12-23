import SwiftUI

enum SearchScope: String, CaseIterable, Identifiable {
    case mine
    case square

    var id: String { rawValue }
}

/// 全屏搜索面板：1:1 对齐网页版（白底、顶部搜索框 + 取消、我的菜谱 / 广场切换、热门标签、结果列表）。
struct SearchView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var auth: AuthStore

    let initialScope: SearchScope
    let onChanged: () -> Void
    let onClose: (() -> Void)?

    @State private var all: [Recipe] = []
    @State private var scope: SearchScope
    @State private var query = ""
    @State private var loading = true
    @State private var path: [Recipe] = []
    @FocusState private var focused: Bool

    init(initialScope: SearchScope = .mine, onChanged: @escaping () -> Void = {}, onClose: (() -> Void)? = nil) {
        self.initialScope = initialScope
        self.onChanged = onChanged
        self.onClose = onClose
        _scope = State(initialValue: initialScope)
    }

    private var myId: String { auth.user?.id ?? "" }

    private var minePool: [Recipe] {
        all.filter { $0.authorId == myId }
    }

    private var squarePool: [Recipe] {
        all.filter { $0.authorId != myId }
    }

    private var pool: [Recipe] {
        scope == .mine ? minePool : squarePool
    }

    private var keyword: String {
        query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private var results: [Recipe] {
        guard !keyword.isEmpty else { return [] }
        let tokens = keyword.split(separator: " ").map(String.init).filter { !$0.isEmpty }
        return pool.filter { recipe in
            let haystack = [
                recipe.title,
                recipe.tags.joined(separator: " "),
                recipe.ingredients.map { "\($0.name) \($0.amount)" }.joined(separator: " "),
                recipe.steps.joined(separator: " "),
            ].joined(separator: " ").lowercased()
            return tokens.allSatisfy { haystack.contains($0) }
        }
    }

    private var squareHits: Int {
        guard scope == .mine, !keyword.isEmpty else { return 0 }
        let tokens = keyword.split(separator: " ").map(String.init).filter { !$0.isEmpty }
        return squarePool.filter { recipe in
            let haystack = [
                recipe.title,
                recipe.tags.joined(separator: " "),
                recipe.ingredients.map { "\($0.name) \($0.amount)" }.joined(separator: " "),
                recipe.steps.joined(separator: " "),
            ].joined(separator: " ").lowercased()
            return tokens.allSatisfy { haystack.contains($0) }
        }.count
    }

    private var hotTags: [String] {
        var counts: [String: Int] = [:]
        for recipe in pool {
            for tag in recipe.tags where !tag.isEmpty {
                counts[tag, default: 0] += 1
            }
        }
        return counts.sorted { a, b in
            if a.value != b.value { return a.value > b.value }
            return a.key < b.key
        }
        .prefix(8)
        .map { $0.key }
    }

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                SkinBackground()
                VStack(spacing: 0) {
                    topBar
                    scopeSwitch
                        .padding(.horizontal, 18)
                        .padding(.top, 4)
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            if loading && all.isEmpty {
                                ProgressView().tint(Theme.accent)
                                    .frame(maxWidth: .infinity)
                                    .padding(.top, 50)
                            } else if keyword.isEmpty {
                                if !hotTags.isEmpty {
                                    FlowingTagLayout(tags: hotTags) { tag in
                                        query = tag
                                    }
                                    .padding(.top, 14)
                                }
                            } else if results.isEmpty {
                                VStack(spacing: 12) {
                                    Text("没有搜到「\(query)」")
                                        .font(.system(size: 16, weight: .semibold))
                                        .foregroundStyle(Theme.ink)
                                    if squareHits > 0 {
                                        Button {
                                            scope = .square
                                        } label: {
                                            Text("广场里有 \(squareHits) 道，去那边搜")
                                                .font(.system(size: 14, weight: .medium))
                                                .foregroundStyle(Theme.ink)
                                                .padding(.horizontal, 16)
                                                .frame(height: 40)
                                                .background(Theme.card)
                                                .clipShape(Capsule())
                                        }
                                        .buttonStyle(FullHitButtonStyle())
                                    }
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.top, 54)
                            } else {
                                LazyVStack(spacing: 12) {
                                    ForEach(results) { recipe in
                                        NavigationLink(value: recipe) {
                                            RecipeCard(recipe: recipe)
                                        }
                                        .buttonStyle(FullHitButtonStyle())
                                    }
                                }
                                .padding(.top, 10)
                            }
                        }
                        .padding(.horizontal, 18)
                        .padding(.bottom, 30)
                    }
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: Recipe.self) { recipe in
                RecipeDetailView(recipe: recipe) {
                    Task {
                        await load()
                        onChanged()
                    }
                }
                .toolbar(.visible, for: .navigationBar)
            }
        }
        .task {
            await load()
            try? await Task.sleep(nanoseconds: 80_000_000)
            focused = true
        }
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Theme.muted)
                TextField("搜菜名、食材、做法", text: $query)
                    .font(.system(size: 16))
                    .foregroundStyle(Theme.ink)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focused)
                if !query.isEmpty {
                    Button {
                        query = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 16))
                            .foregroundStyle(Theme.muted.opacity(0.6))
                    }
                    .buttonStyle(FullHitButtonStyle())
                }
            }
            .padding(.horizontal, 14)
            .frame(height: 44)
            .background(Theme.paperDeep)
            .clipShape(Capsule())

            Button("取消") {
                if let onClose { onClose() } else { dismiss() }
            }
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(Theme.ink)
        }
        .padding(.horizontal, 18)
        .padding(.top, 10)
        .padding(.bottom, 12)
    }

    private var scopeSwitch: some View {
        HStack(spacing: 2) {
            scopeButton(.mine, title: "我的菜谱 \(minePool.count)")
            scopeButton(.square, title: "广场 \(squarePool.count)")
        }
        .padding(2)
        .background(Theme.paperDeep)
        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
    }

    private func scopeButton(_ target: SearchScope, title: String) -> some View {
        let on = scope == target
        return Button {
            scope = target
        } label: {
            Text(title)
                .font(.system(size: 13, weight: on ? .semibold : .medium))
                .foregroundStyle(on ? Theme.ink : Theme.muted)
                .frame(maxWidth: .infinity)
                .frame(height: 34)
                .background(on ? Theme.card : Color.clear)
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                .shadow(color: on ? Color.black.opacity(0.10) : Color.clear, radius: 2, x: 0, y: 1)
        }
        .buttonStyle(FullHitButtonStyle())
    }

    private func load() async {
        if let res: RecipesResponse = try? await APIClient.shared.get("/api/recipes") {
            all = res.recipes
        }
        loading = false
    }
}

/// 热门标签自动换行布局（对应网页 search-chips 的 8px 间距换行）。
struct FlowingTagLayout: View {
    let tags: [String]
    let onTap: (String) -> Void

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 74), spacing: 8, alignment: .leading)], alignment: .leading, spacing: 8) {
            ForEach(tags, id: \.self) { tag in
                Button {
                    onTap(tag)
                } label: {
                    Text(tag)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 14)
                        .frame(height: 36)
                        .background(Theme.card)
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(Theme.line, lineWidth: 1))
                }
                .buttonStyle(FullHitButtonStyle())
            }
        }
    }
}
