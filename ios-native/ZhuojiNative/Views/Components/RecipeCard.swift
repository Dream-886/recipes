import SwiftUI

struct RecipeCard: View {
    let recipe: Recipe
    var onTapAuthor: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            RecipePhoto(id: recipe.coverId, thumb: true, title: recipe.title)
                .frame(width: 88, height: 88)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            VStack(alignment: .leading, spacing: 5) {
                Text(recipe.title)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: 6) {
                    if !recipe.time.isEmpty {
                        Label(recipe.time, systemImage: "clock")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }
                    if !recipe.servings.isEmpty {
                        Text(recipe.servings)
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.accent)
                            .lineLimit(1)
                    }
                }

                Spacer(minLength: 0)

                HStack(spacing: 8) {
                    Text("\(recipe.steps.count) 步")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Theme.muted)
                    if !recipe.ingredients.isEmpty {
                        Text("\(recipe.ingredients.count) 种食材")
                            .font(.system(size: 12))
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                    if !recipe.authorName.isEmpty {
                        if let onTapAuthor {
                            Button(action: onTapAuthor) {
                                HStack(spacing: 2) {
                                    Text(recipe.authorName)
                                        .font(.system(size: 12))
                                        .foregroundStyle(Theme.muted)
                                        .lineLimit(1)
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 9, weight: .semibold))
                                        .foregroundStyle(Theme.muted.opacity(0.5))
                                }
                            }
                            .buttonStyle(FullHitButtonStyle())
                        } else {
                            Text(recipe.authorName)
                                .font(.system(size: 12))
                                .foregroundStyle(Theme.muted)
                                .lineLimit(1)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, minHeight: 88, alignment: .topLeading)
        }
        .padding(10)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Theme.cardStroke, lineWidth: 1)
        )
        .shadow(color: Theme.cardShadow, radius: 9, x: 0, y: 4)
    }
}

struct RecipePhoto: View {
    let id: String?
    let thumb: Bool
    let title: String

    var body: some View {
        GeometryReader { geo in
            ZStack {
                Theme.paperDeep
                if let id, let url = APIClient.shared.photoURL(id, thumb: thumb) {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .scaledToFill()
                        default:
                            placeholder(size: geo.size)
                        }
                    }
                } else {
                    placeholder(size: geo.size)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
        }
    }

    @ViewBuilder
    private func placeholder(size: CGSize) -> some View {
        Text(String(title.prefix(1)))
            .font(.system(size: max(18, min(size.width, size.height) * 0.38), weight: .bold, design: .serif))
            .foregroundStyle(Theme.muted)
            .frame(width: size.width, height: size.height)
    }
}
