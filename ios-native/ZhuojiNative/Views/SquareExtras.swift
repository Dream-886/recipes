import SwiftUI
import Combine

private struct SquareBannerItem: Identifiable {
    let id: Int
    let pill: String
    let title: String
    let sub: String
    var recipe: Recipe?
}

struct SquareCarouselView: View {
    let recipes: [Recipe]
    let onOpen: (Recipe) -> Void

    @State private var index = 0
    private let timer = Timer.publish(every: 4.5, on: .main, in: .common).autoconnect()

    private var items: [SquareBannerItem] {
        let sorted = recipes.sorted { ($0.updatedAt ?? 0) > ($1.updatedAt ?? 0) }
        let defs: [(String, String, String)] = [
            ("本周活动", "暖冬下饭季", "精选 12 道热菜，收藏照着做"),
            ("专题合集", "一人食的仪式感", "简单一锅，也要好好吃饭"),
            ("创作者活动", "万能料汁征集", "分享你的私房调味配方"),
        ]
        return defs.enumerated().map { i, d in
            SquareBannerItem(id: i, pill: d.0, title: d.1, sub: d.2, recipe: sorted.isEmpty ? nil : sorted[i % sorted.count])
        }
    }

    var body: some View {
        VStack(spacing: 8) {
            TabView(selection: $index) {
                ForEach(items) { item in
                    Button {
                        if let recipe = item.recipe { onOpen(recipe) }
                    } label: {
                        banner(item)
                    }
                    .buttonStyle(.plain)
                    .tag(item.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .frame(height: 150)
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(Theme.cardStroke, lineWidth: 1)
            )
            .shadow(color: Theme.cardShadow, radius: 8, x: 0, y: 4)

            HStack(spacing: 5) {
                ForEach(items) { item in
                    let on = item.id == index
                    Capsule()
                        .fill(on ? Theme.accent : Theme.muted.opacity(0.28))
                        .frame(width: on ? 16 : 5, height: 5)
                        .contentShape(Rectangle())
                        .onTapGesture { withAnimation(.easeInOut(duration: 0.25)) { index = item.id } }
                }
            }
        }
        .onReceive(timer) { _ in
            guard items.count > 1 else { return }
            withAnimation(.easeInOut(duration: 0.35)) {
                index = (index + 1) % items.count
            }
        }
    }

    private func banner(_ item: SquareBannerItem) -> some View {
        ZStack(alignment: .bottomLeading) {
            if let recipe = item.recipe {
                RecipePhoto(id: recipe.coverId, thumb: false, title: recipe.title)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                LinearGradient(
                    colors: [Theme.accent.opacity(0.75), Theme.ink.opacity(0.9)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            }
            LinearGradient(
                colors: [Color.black.opacity(0.02), Color.black.opacity(0.72)],
                startPoint: .top,
                endPoint: .bottom
            )
            VStack(alignment: .leading, spacing: 5) {
                Text(item.pill)
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(Color(hex: "2B211B"))
                    .padding(.horizontal, 8)
                    .frame(height: 20)
                    .background(Color(hex: "FFFDF9").opacity(0.94))
                    .clipShape(Capsule())
                Text(item.title)
                    .font(.system(size: 20, weight: .heavy, design: .serif))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                Text(item.sub)
                    .font(.system(size: 12))
                    .foregroundStyle(.white.opacity(0.86))
                    .lineLimit(1)
            }
            .padding(.horizontal, 13)
            .padding(.bottom, 12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipped()
    }
}

struct SquareRankingView: View {
    let recipes: [Recipe]
    let onOpenRecipe: (Recipe) -> Void
    let onOpenAuthor: (String) -> Void

    @State private var showAll = false

    private var sorted: [Recipe] {
        recipes.sorted {
            if ($0.likes) != ($1.likes) { return $0.likes > $1.likes }
            return ($0.updatedAt ?? 0) > ($1.updatedAt ?? 0)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("本周热榜")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                Spacer()
                Button {
                    showAll = true
                } label: {
                    HStack(spacing: 2) {
                        Text("完整榜单")
                        Image(systemName: "chevron.right")
                            .font(.system(size: 10, weight: .semibold))
                    }
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.muted)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 2)

            VStack(spacing: 0) {
                let top = Array(sorted.prefix(3))
                ForEach(Array(top.enumerated()), id: \.element.id) { i, recipe in
                    if i > 0 {
                        Rectangle().fill(Theme.line).frame(height: 1)
                    }
                    rankingRow(recipe, rank: i + 1)
                }
            }
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Theme.cardStroke, lineWidth: 1)
            )
            .shadow(color: Theme.cardShadow, radius: 8, x: 0, y: 4)
        }
        .sheet(isPresented: $showAll) {
            RankingSheetView(
                recipes: sorted,
                onOpenRecipe: { recipe in
                    showAll = false
                    DispatchQueue.main.async { onOpenRecipe(recipe) }
                },
                onOpenAuthor: { id in
                    showAll = false
                    DispatchQueue.main.async { onOpenAuthor(id) }
                }
            )
        }
    }

    private func rankingRow(_ recipe: Recipe, rank: Int) -> some View {
        HStack(spacing: 10) {
            Button {
                onOpenRecipe(recipe)
            } label: {
                HStack(spacing: 10) {
                    Text("\(rank)")
                        .font(.system(size: 17, weight: .heavy, design: .serif))
                        .foregroundStyle(rank == 1 ? Theme.accent : Theme.muted)
                        .frame(width: 18)
                    RecipePhoto(id: recipe.coverId, thumb: true, title: recipe.title)
                        .frame(width: 46, height: 46)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(recipe.title)
                            .font(.system(size: 14.5, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                        Text("\(recipe.steps.count) 步 · \(recipe.ingredients.count) 种食材")
                            .font(.system(size: 11.5))
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            VStack(alignment: .trailing, spacing: 4) {
                Text("\(recipe.likes)")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                if !recipe.authorName.isEmpty && !recipe.authorId.isEmpty {
                    Button {
                        onOpenAuthor(recipe.authorId)
                    } label: {
                        HStack(spacing: 1) {
                            Text(recipe.authorName)
                                .lineLimit(1)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 8, weight: .semibold))
                        }
                        .font(.system(size: 11))
                        .foregroundStyle(Theme.muted)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
    }
}

private struct RankingSheetView: View {
    let recipes: [Recipe]
    let onOpenRecipe: (Recipe) -> Void
    let onOpenAuthor: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ZStack {
                SkinBackground()
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(Array(recipes.enumerated()), id: \.element.id) { i, recipe in
                            if i > 0 {
                                Rectangle().fill(Theme.line).frame(height: 1).padding(.leading, 12)
                            }
                            HStack(spacing: 10) {
                                Button {
                                    onOpenRecipe(recipe)
                                    dismiss()
                                } label: {
                                    HStack(spacing: 10) {
                                        Text("\(i + 1)")
                                            .font(.system(size: 17, weight: .heavy, design: .serif))
                                            .foregroundStyle(i == 0 ? Theme.accent : Theme.muted)
                                            .frame(width: 22)
                                        RecipePhoto(id: recipe.coverId, thumb: true, title: recipe.title)
                                            .frame(width: 46, height: 46)
                                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(recipe.title)
                                                .font(.system(size: 14.5, weight: .semibold))
                                                .foregroundStyle(Theme.ink)
                                                .lineLimit(1)
                                            if !recipe.authorName.isEmpty {
                                                Button {
                                                    onOpenAuthor(recipe.authorId)
                                                    dismiss()
                                                } label: {
                                                    Text(recipe.authorName)
                                                        .font(.system(size: 11.5))
                                                        .foregroundStyle(Theme.muted)
                                                }
                                                .buttonStyle(.plain)
                                            }
                                        }
                                        Spacer(minLength: 0)
                                        Text("\(recipe.likes) 赞")
                                            .font(.system(size: 11.5))
                                            .foregroundStyle(Theme.muted)
                                    }
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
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
            .navigationTitle("完整榜单")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
        }
    }
}
