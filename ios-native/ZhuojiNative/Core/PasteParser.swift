import Foundation

/// 把粘贴进来的配方文字整理成 RecipeDraft（本地规则，不联网）。
enum PasteParser {
    private static let ingredientHeaders = ["食材", "原料", "原材料", "材料", "用料", "配料", "调料", "调味料", "调味品", "辅料", "主料", "所需材料", "所需食材", "配料表", "主要食材"]
    private static let stepHeaders = ["步骤", "做法", "制作", "制作方法", "制作步骤", "制作工艺", "烹饪步骤", "操作方法", "工序", "流程"]
    private static let noteHeaders = ["小贴士", "小提示", "提示", "注意", "注意事项", "备注", "诀窍", "秘诀"]

    private static func headerKind(_ line: String) -> (kind: String, rest: String)? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        // 形如「食材：五花肉 500克」
        let separators = [":", "：", "，", ",", "、"]
        for sep in separators {
            if let range = trimmed.range(of: sep) {
                let head = String(trimmed[..<range.lowerBound]).trimmingCharacters(in: CharacterSet(charactersIn: "【】[] []"))
                let tail = String(trimmed[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
                if ingredientHeaders.contains(head) { return ("ingredient", tail) }
                if stepHeaders.contains(head) { return ("step", tail) }
                if noteHeaders.contains(head) { return ("note", tail) }
            }
        }
        let bare = trimmed.trimmingCharacters(in: CharacterSet(charactersIn: "【】[] []"))
        if ingredientHeaders.contains(bare) { return ("ingredient", "") }
        if stepHeaders.contains(bare) { return ("step", "") }
        if noteHeaders.contains(bare) { return ("note", "") }
        return nil
    }

    private static let amountPattern = try! NSRegularExpression(
        pattern: "^(.+?)[\\s,，]+((?:\\d+(?:\\.\\d+)?(?:\\s*[/／]\\s*\\d+)?(?:\\s*[-~～至]\\s*\\d+(?:\\.\\d+)?)?\\s*(?:克|千克|公斤|斤|两|毫升|升|ml|mL|ML|g|kg|KG|个|只|根|片|瓣|颗|粒|勺|大勺|小勺|茶匙|汤匙|匙|杯|碗|把|条|张|块|袋|包|盒|瓶|滴|撮|段|朵|支|枚|寸|厘米|人份)?)|适量|少许|少量|若干|按需|随意|半[个勺碗杯]|足量|数个|数粒|\\d+\\s*[a-zA-Z]{1,3})$"
    )

    private static func parseIngredient(_ raw: String) -> Ingredient? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        text = text.replacingOccurrences(of: "^[·•●○◆◇▪▫■□▲△▼▽※#*>\\-\\s]+", with: "", options: .regularExpression)
        guard !text.isEmpty else { return nil }
        let ns = text as NSString
        let range = NSRange(location: 0, length: ns.length)
        if let match = amountPattern.firstMatch(in: text, range: range) {
            let name = ns.substring(with: match.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let amount = ns.substring(with: match.range(at: 2)).trimmingCharacters(in: .whitespacesAndNewlines)
            if !name.isEmpty { return Ingredient(name: name, amount: amount) }
        }
        return Ingredient(name: text, amount: "")
    }

    private static func cleanStep(_ raw: String) -> String {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        text = text.replacingOccurrences(of: "^[\\s①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳·•●○◆◇▪▫■□▲△▼▽※#*>\\-]+", with: "", options: .regularExpression)
        text = text.replacingOccurrences(of: "^\\d+\\s*[.、．)）:：]\\s*", with: "", options: .regularExpression)
        text = text.replacingOccurrences(of: "^(第[一二三四五六七八九十\\d]+步)[:：\\s]*", with: "", options: .regularExpression)
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func parse(_ raw: String) -> RecipeDraft {
        let text = raw.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
        let lines = text.components(separatedBy: "\n")
        var title = ""
        var servings = ""
        var time = ""
        var tags: [String] = []
        var ingredients: [Ingredient] = []
        var steps: [String] = []
        var notes: [String] = []
        var section = ""

        for (index, rawLine) in lines.enumerated() {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }
            if let header = headerKind(line) {
                section = header.kind
                if !header.rest.isEmpty {
                    if header.kind == "ingredient", let item = parseIngredient(header.rest) { ingredients.append(item) }
                    else if header.kind == "step" { let s = cleanStep(header.rest); if !s.isEmpty { steps.append(s) } }
                    else if header.kind == "note" { notes.append(header.rest) }
                }
                continue
            }
            if section.isEmpty && title.isEmpty && index < 4 {
                // 第一行通常是菜名，带括号的份量拆出来
                if !line.contains(" ") || line.count < 30 {
                    title = line.replacingOccurrences(of: "[（(]\\s*[^）)]*人份?[^）)]*[）)]", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
                    if let match = line.range(of: "\\d+\\s*人份?", options: .regularExpression) {
                        servings = String(line[match])
                    }
                    continue
                }
            }
            switch section {
            case "ingredient":
                if let item = parseIngredient(line), !item.name.isEmpty { ingredients.append(item) }
            case "step":
                let step = cleanStep(line)
                if !step.isEmpty { steps.append(step) }
            case "note":
                notes.append(line)
            default:
                // 没写小标题时：带序号的行当步骤，其余当食材或备注
                if line.range(of: "^\\s*\\d+\\s*[.、．)）]", options: .regularExpression) != nil {
                    let step = cleanStep(line)
                    if !step.isEmpty { steps.append(step) }
                } else if line.contains("：") || line.contains(":") {
                    if let item = parseIngredient(line) { ingredients.append(item) }
                } else if let item = parseIngredient(line), !item.amount.isEmpty {
                    ingredients.append(item)
                } else {
                    notes.append(line)
                }
            }
        }

        let cleanedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let noteText = notes.joined(separator: "\n")
        return RecipeDraft(
            existingId: "",
            title: cleanedTitle.isEmpty ? "未命名菜谱" : cleanedTitle,
            servings: servings,
            time: time,
            tags: tags,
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
}
