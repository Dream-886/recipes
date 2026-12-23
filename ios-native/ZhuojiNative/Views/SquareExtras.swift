import SwiftUI
import Combine

func slideImageURL(_ raw: String?) -> (url: URL?, photoId: String?) {
    let value = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    if value.isEmpty { return (nil, nil) }
    if value.hasPrefix("http://") || value.hasPrefix("https://") { return (URL(string: value), nil) }
    return (nil, value)
}

struct CarouselCoverImage: View {
    let image: String?

    var body: some View {
        let parsed = slideImageURL(image)
        if let url = parsed.url {
            AsyncImage(url: url) { phase in
                switch phase {
                case .success(let img): img.resizable().scaledToFill()
                default: fallback
                }
            }
        } else if let pid = parsed.photoId {
            RecipePhoto(id: pid, thumb: false, title: "")
        } else {
            fallback
        }
    }

    private var fallback: some View {
        LinearGradient(
            colors: [Theme.accent.opacity(0.75), Theme.ink.opacity(0.9)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}

struct SquareCarouselView: View {
    let slides: [CarouselSlide]
    let onOpenSlide: (CarouselSlide) -> Void

    @State private var index = 0
    private let timer = Timer.publish(every: 4.5, on: .main, in: .common).autoconnect()

    private var items: [CarouselSlide] { slides.filter { $0.isOn } }

    var body: some View {
        VStack(spacing: 8) {
            TabView(selection: $index) {
                ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
                    Button {
                        onOpenSlide(item)
                    } label: {
                        banner(item)
                    }
                    .buttonStyle(FullHitButtonStyle())
                    .tag(i)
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
            .onChange(of: items.count) { count in
                if index >= count { index = 0 }
            }

            HStack(spacing: 5) {
                ForEach(Array(items.enumerated()), id: \.element.id) { i, _ in
                    let on = i == index
                    Capsule()
                        .fill(on ? Theme.accent : Theme.muted.opacity(0.28))
                        .frame(width: on ? 16 : 5, height: 5)
                        .contentShape(Rectangle())
                        .onTapGesture { withAnimation(.easeInOut(duration: 0.25)) { index = i } }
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

    private func banner(_ item: CarouselSlide) -> some View {
        ZStack(alignment: .bottomLeading) {
            CarouselCoverImage(image: item.image)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            LinearGradient(
                colors: [Color.black.opacity(0.02), Color.black.opacity(0.72)],
                startPoint: .top,
                endPoint: .bottom
            )
            VStack(alignment: .leading, spacing: 5) {
                if let tag = item.tag, !tag.isEmpty {
                    Text(tag)
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(Color(hex: "2B211B"))
                        .padding(.horizontal, 8)
                        .frame(height: 20)
                        .background(Color(hex: "FFFDF9").opacity(0.94))
                        .clipShape(Capsule())
                }
                if let title = item.title, !title.isEmpty {
                    Text(title)
                        .font(.system(size: 20, weight: .heavy, design: .serif))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                }
                if let sub = item.subtitle, !sub.isEmpty {
                    Text(sub)
                        .font(.system(size: 12))
                        .foregroundStyle(.white.opacity(0.86))
                        .lineLimit(1)
                }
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
                .buttonStyle(FullHitButtonStyle())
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
            .buttonStyle(FullHitButtonStyle())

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
                    .buttonStyle(FullHitButtonStyle())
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
                                                .buttonStyle(FullHitButtonStyle())
                                            }
                                        }
                                        Spacer(minLength: 0)
                                        Text("\(recipe.likes) 赞")
                                            .font(.system(size: 11.5))
                                            .foregroundStyle(Theme.muted)
                                    }
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(FullHitButtonStyle())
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

struct ActivityDetailView: View {
    let slide: CarouselSlide
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            SkinBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    CarouselCoverImage(image: slide.image)
                        .frame(maxWidth: .infinity)
                        .frame(height: 210)
                        .clipped()
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Theme.cardStroke, lineWidth: 1))
                    VStack(alignment: .leading, spacing: 8) {
                        if let tag = slide.tag, !tag.isEmpty {
                            Text(tag)
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(Theme.accent)
                                .padding(.horizontal, 9)
                                .frame(height: 22)
                                .background(Theme.accentSoft)
                                .clipShape(Capsule())
                        }
                        Text((slide.title ?? "").isEmpty ? "活动介绍" : (slide.title ?? ""))
                            .font(.system(size: 26, weight: .heavy, design: .serif))
                            .foregroundStyle(Theme.ink)
                        if let sub = slide.subtitle, !sub.isEmpty {
                            Text(sub)
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.muted)
                        }
                    }
                    Text((slide.content ?? "").isEmpty ? "暂无活动介绍" : (slide.content ?? ""))
                        .font(.system(size: 15))
                        .lineSpacing(7)
                        .foregroundStyle(Theme.ink.opacity(0.9))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(16)
                        .background(Theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line, lineWidth: 1))
                }
                .padding(16)
                .padding(.bottom, 24)
            }
        }
        .overlay(alignment: .topLeading) {
            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 38, height: 38)
                    .background(Theme.card)
                    .clipShape(Circle())
                    .overlay(Circle().stroke(Theme.line, lineWidth: 1))
                    .shadow(color: Theme.cardShadow, radius: 6, x: 0, y: 2)
            }
            .buttonStyle(FullHitButtonStyle())
            .padding(.leading, 16)
            .padding(.top, 12)
        }
        .navigationTitle("活动介绍")
        .navigationBarTitleDisplayMode(.inline)
    }
}
