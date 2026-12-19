import SwiftUI
import UIKit

enum RecipeScope: Equatable {
    case mine
    case square

    var title: String {
        switch self {
        case .mine: return "菜谱"
        case .square: return "广场"
        }
    }

    var emptyTitle: String {
        switch self {
        case .mine: return "还没有自己的菜谱"
        case .square: return "广场还没有新菜谱"
        }
    }

    var emptyDetail: String {
        switch self {
        case .mine: return "这里会显示你添加的菜谱"
        case .square: return "别人添加的菜谱会出现在这里"
        }
    }
}

struct RecipeListView: View {
    @EnvironmentObject private var auth: AuthStore

    let scope: RecipeScope
    var siteConfig: SiteConfig? = nil
    var onGoSquare: (() -> Void)? = nil

    @State private var all: [Recipe] = []
    @State private var loading = true
    @State private var errorText = ""
    @State private var query = ""
    @State private var loadedOnce = false
    @State private var editorTarget: EditorTarget?
    @State private var showScan = false

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.paper.ignoresSafeArea()
                ScrollView {
                    VStack(spacing: 14) {
                        searchBar
                        if scope == .mine {
                            recommendCard
                        }
                        content
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                }
                .refreshable {
                    await load()
                }
            }
            .navigationTitle(scope.title)
            .navigationBarTitleDisplayMode(.large)
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .navigationDestination(for: Recipe.self) { recipe in
                RecipeDetailView(recipe: recipe) {
                    Task { await load() }
                }
            }
            .toolbar {
                if scope == .mine {
                    ToolbarItemGroup(placement: .navigationBarTrailing) {
                        Button {
                            showScan = true
                        } label: {
                            Image(systemName: "camera.viewfinder")
                        }
                        .accessibilityLabel("AI 识别")
                        Button {
                            editorTarget = EditorTarget(draft: RecipeDraft())
                        } label: {
                            Image(systemName: "plus")
                        }
                        .accessibilityLabel("新建菜谱")
                    }
                }
            }
            .sheet(item: $editorTarget) { target in
                EditorView(draft: target.draft) {
                    Task { await load() }
                }
            }
            .sheet(isPresented: $showScan) {
                ScanView { draft in
                    showScan = false
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                        editorTarget = EditorTarget(draft: draft)
                    }
                }
            }
            .task {
                if !loadedOnce {
                    loadedOnce = true
                    await load()
                }
            }
        }
    }

    private var searchBar: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 15))
                .foregroundStyle(Theme.muted)
            TextField("搜菜名、食材或做法", text: $query)
                .font(.system(size: 15))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button {
                    query = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }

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
                .buttonStyle(.plain)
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
                .buttonStyle(.plain)
            }
        }
    }

    private func recommendCardContent(_ rec: SiteRecommend) -> some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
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
        .background(Theme.paperDeep)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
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
                        .foregroundStyle(.white)
                        .padding(.horizontal, 24)
                        .frame(height: 42)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
            .padding(.top, 50)
        } else if filtered.isEmpty {
            VStack(spacing: 8) {
                Text(query.isEmpty ? scope.emptyTitle : "没有找到相关菜谱")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                Text(query.isEmpty ? scope.emptyDetail : "换个关键词试试")
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.muted)
            }
            .padding(.top, 60)
        } else {
            LazyVStack(spacing: 12) {
                ForEach(filtered) { recipe in
                    NavigationLink(value: recipe) {
                        RecipeCard(recipe: recipe)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var filtered: [Recipe] {
        let myId = auth.user?.id ?? ""
        let base = all.filter { recipe in
            switch scope {
            case .mine: return recipe.authorId == myId
            case .square: return recipe.authorId != myId
            }
        }
        let keyword = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !keyword.isEmpty else { return base }
        return base.filter { recipe in
            recipe.title.lowercased().contains(keyword)
                || recipe.tags.contains { $0.lowercased().contains(keyword) }
                || recipe.ingredients.contains { $0.name.lowercased().contains(keyword) }
                || recipe.steps.contains { $0.lowercased().contains(keyword) }
        }
    }

    private func load() async {
        if all.isEmpty {
            loading = true
        }
        do {
            let res: RecipesResponse = try await APIClient.shared.get("/api/recipes")
            all = res.recipes
            errorText = ""
        } catch let error as APIClient.APIError {
            errorText = error.message
        } catch {
            errorText = "菜谱加载失败，检查一下网络"
        }
        loading = false
    }
}
