import UIKit

struct PickedPhoto: Identifiable {
    let id = UUID()
    let image: UIImage
}

struct RecipeDraft {
    var existingId = ""
    var title = ""
    var servings = ""
    var time = ""
    var tags: [String] = []
    var notes = ""
    var ingredients: [Ingredient] = [Ingredient(name: "", amount: "")]
    var steps: [String] = [""]
    var imageIds: [String] = []
    var newPhotos: [PickedPhoto] = []
    var existingAiCover = ""
    var fromId = ""
    var fromName = ""
    var createdAt: Double?
    var authorId = ""
    var authorName = ""

    static func from(recipe: Recipe) -> RecipeDraft {
        var items = recipe.ingredients.map { Ingredient(name: $0.name, amount: $0.amount, group: $0.group) }
        if items.isEmpty { items = [Ingredient(name: "", amount: "")] }
        var lines = recipe.steps
        if lines.isEmpty { lines = [""] }
        return RecipeDraft(
            existingId: recipe.id,
            title: recipe.title,
            servings: recipe.servings,
            time: recipe.time,
            tags: recipe.tags,
            notes: recipe.notes,
            ingredients: items,
            steps: lines,
            imageIds: recipe.imageIds,
            newPhotos: [],
            existingAiCover: recipe.aiCover,
            fromId: recipe.fromId,
            fromName: recipe.fromName,
            createdAt: recipe.createdAt,
            authorId: recipe.authorId,
            authorName: recipe.authorName
        )
    }

    static func fromAI(_ payload: AiRecipePayload, notes overrideNotes: String? = nil) -> RecipeDraft {
        let ingredients = (payload.ingredients ?? []).map {
            Ingredient(name: ($0.name).trimmingCharacters(in: .whitespacesAndNewlines), amount: ($0.amount).trimmingCharacters(in: .whitespacesAndNewlines))
        }.filter { !$0.name.isEmpty }
        let steps = (payload.steps ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        let noteText = overrideNotes ?? (payload.desc ?? "")
        return RecipeDraft(
            existingId: "",
            title: payload.name ?? "",
            servings: payload.serving ?? "",
            time: payload.time ?? "",
            tags: payload.tags ?? [],
            notes: noteText,
            ingredients: ingredients.isEmpty ? [Ingredient(name: "", amount: "")] : ingredients,
            steps: steps.isEmpty ? [""] : steps,
            imageIds: [],
            newPhotos: [],
            existingAiCover: "",
            fromId: "",
            fromName: "",
            createdAt: nil,
            authorId: "",
            authorName: ""
        )
    }

    /// 多张照片分别识别后合并成一份草稿。
    static func mergeAI(_ pages: [AiRecipePayload]) -> AiRecipePayload {
        let first = pages.first
        var tags: [String] = []
        var ingredients: [Ingredient] = []
        var seenIngredients = Set<String>()
        var steps: [String] = []
        var descriptions: [String] = []
        var serving = ""
        var time = ""

        for page in pages {
            for tag in page.tags ?? [] where !tags.contains(tag) { tags.append(tag) }
            for item in page.ingredients ?? [] {
                let key = item.name + "|" + item.amount
                if !item.name.isEmpty, !seenIngredients.contains(key) {
                    seenIngredients.insert(key)
                    ingredients.append(item)
                }
            }
            for step in page.steps ?? [] {
                let text = step.trimmingCharacters(in: .whitespacesAndNewlines)
                if !text.isEmpty { steps.append(text) }
            }
            if let desc = page.desc, !desc.isEmpty { descriptions.append(desc) }
            if serving.isEmpty, let value = page.serving, !value.isEmpty { serving = value }
            if time.isEmpty, let value = page.time, !value.isEmpty { time = value }
        }
        if pages.count > 1 {
            descriptions.append("合并了 \(pages.count) 张照片")
        }
        return AiRecipePayload(
            name: first?.name ?? "",
            desc: descriptions.joined(separator: "\n"),
            serving: serving,
            time: time,
            tags: tags,
            ingredients: ingredients,
            steps: steps
        )
    }
}
