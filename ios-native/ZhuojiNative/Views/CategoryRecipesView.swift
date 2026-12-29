import SwiftUI

struct CategoryRoute: Identifiable, Hashable {
    let id = UUID()
    let title: String
    let tags: [String]
}

/// 广场「菜品分类」两排瓷贴：第一排 5 个、第二排 4 个（酱料 + 半成品合并为「酱料半成品」）。
struct SquareCategoryGrid: View {
    let recipes: [Recipe]
    let onSelect: (RecipeCategory.Tile) -> Void
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 5)

    private func count(for tile: RecipeCategory.Tile) -> Int {
        recipes.filter { recipe in tile.tags.contains(where: { recipe.tags.contains($0) }) }.count
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("菜品分类")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.ink)
                .padding(.horizontal, 2)
            LazyVGrid(columns: columns, spacing: 6) {
                ForEach(RecipeCategory.tiles) { tile in
                    Button {
                        onSelect(tile)
                    } label: {
                        VStack(spacing: 3) {
                            Text(tile.char)
                                .font(.system(size: 12, weight: .bold, design: .serif))
                                .foregroundStyle(Theme.accent)
                                .frame(width: 24, height: 24)
                                .background(Theme.accentSoft)
                                .clipShape(Circle())
                            Text(tile.title)
                                .font(.system(size: tile.id == "酱料半成品" ? 9.5 : 11, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                            Text("\(count(for: tile)) 道")
                                .font(.system(size: 9.5))
                                .foregroundStyle(Theme.muted)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                        .padding(.horizontal, 2)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(Theme.cardStroke, lineWidth: 1)
                        )
                        .shadow(color: Theme.cardShadow, radius: 4, x: 0, y: 2)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(PressableButtonStyle(scale: 0.97))
                }
            }
        }
        .padding(.vertical, 2)
    }
}

/// 点进某个分类后的列表页：直接展示该分类菜谱，没有任何二级小分类。
struct CategoryRecipesView: View {
    let route: CategoryRoute
    let recipes: [Recipe]
    @State private var subTag: String = ""

    private var rows: [Recipe] {
        recipes.filter { recipe in
            if !subTag.isEmpty { return recipe.tags.contains(subTag) }
            return route.tags.contains(where: { recipe.tags.contains($0) })
        }
    }

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(route.title)
                            .font(.system(size: 28, weight: .heavy, design: .serif))
                            .tracking(-0.6)
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Text("\(rows.count) 道")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    .padding(.horizontal, 2)
                    .padding(.top, 4)

                    if route.tags.count > 1 {
                        HStack(spacing: 8) {
                            subChip("全部", value: "", total: recipes.filter { r in route.tags.contains(where: { r.tags.contains($0) }) }.count)
                            ForEach(route.tags, id: \.self) { tag in
                                subChip(tag, value: tag, total: recipes.filter { $0.tags.contains(tag) }.count)
                            }
                        }
                    }

                    if rows.isEmpty {
                        VStack(spacing: 8) {
                            Text("这个分类下暂时没有菜谱")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(Theme.ink)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 60)
                    } else {
                        LazyVStack(spacing: 12) {
                            ForEach(rows) { recipe in
                                NavigationLink(value: recipe) {
                                    RecipeCard(recipe: recipe)
                                }
                                .buttonStyle(PressableButtonStyle(scale: 0.985))
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
        }
        .navigationTitle(route.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
    }

    private func subChip(_ title: String, value: String, total: Int) -> some View {
        let on = subTag == value
        return Button {
            subTag = value
        } label: {
            Text("\(title) \(total)")
                .font(.system(size: 13, weight: on ? .semibold : .regular))
                .foregroundStyle(on ? .white : Theme.ink)
                .padding(.horizontal, 13)
                .frame(height: 32)
                .background(on ? Theme.accent : Theme.card)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(on ? Color.clear : Theme.line, lineWidth: 1))
        }
        .buttonStyle(PressableButtonStyle(scale: 0.96))
    }
}
