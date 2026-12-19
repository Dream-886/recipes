import Foundation

struct ScaledIngredient {
    let name: String
    let amount: String
    let note: String
    let changed: Bool
}

struct ScaledRecipe {
    let baseServings: Double
    let targetServings: Double
    let ratio: Double
    let ingredients: [ScaledIngredient]
    let vague: [String]
}

enum Scaling {
    private static let cnDigits: [Character: Int] = [
        "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
        "五": 5, "六": 6, "七": 7, "八": 8, "九": 9,
    ]

    private static let countUnits: Set<String> = [
        "个", "只", "根", "片", "瓣", "颗", "粒", "杯", "碗", "把", "条", "张", "块",
        "袋", "包", "盒", "瓶", "朵", "支", "枚", "滴", "撮", "段", "串",
    ]

    private static let weightUnits: Set<String> = [
        "克", "千克", "公斤", "斤", "两", "毫升", "升", "ml", "mL", "ML", "L", "kg", "KG", "g", "G",
    ]

    private static let spoonUnits: Set<String> = ["勺", "大勺", "小勺", "茶匙", "汤匙", "匙"]
    private static let sizeUnits: Set<String> = ["厘米", "cm", "寸", "毫米", "mm", "米", "米粒"]

    static func cnToNumber(_ text: String) -> Double? {
        if let first = text.first, first.isNumber {
            return Double(text)
        }
        if text.isEmpty { return nil }
        if text == "半" { return 0.5 }
        if text == "十" { return 10 }
        if text.contains("十") {
            let parts = text.split(separator: "十", omittingEmptySubsequences: false).map(String.init)
            let head = parts.first.flatMap { $0.isEmpty ? nil : cnDigits[Character($0)] }
            let tail = parts.count > 1 && !parts[1].isEmpty ? cnDigits[Character(parts[1])] : nil
            if head == nil && tail == nil { return nil }
            return Double((head ?? 1) * 10 + (tail ?? 0))
        }
        var total = 0
        for ch in text {
            guard let digit = cnDigits[ch] else { return nil }
            total = total * 10 + digit
        }
        return Double(total)
    }

    static func parseServings(_ text: String) -> (servings: Double, raw: String)? {
        let source = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !source.isEmpty else { return nil }
        if source.rangeOfCharacter(from: CharacterSet(charactersIn: "-~～至到")) != nil { return nil }
        guard let regex = try? NSRegularExpression(pattern: "(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+)\\s*(?:人份|人食|人量|人)") else { return nil }
        let ns = source as NSString
        guard let match = regex.firstMatch(in: source, range: NSRange(location: 0, length: ns.length)) else { return nil }
        let number = ns.substring(with: match.range(at: 1))
        guard let value = cnToNumber(number), value > 0 else { return nil }
        return (value, source)
    }

    private struct ParsedAmount {
        let value: Double
        let unit: String
        let spacing: String
        let size: Bool
    }

    private static let vagueRegex = try! NSRegularExpression(pattern: "适量|少许|少量|若干|按需|随意|足量|数个|数粒|一大把|一小把|按口味")
    private static let fractionRegex = try! NSRegularExpression(pattern: "^(\\d+)\\s*/\\s*(\\d+)(\\s*)(.*)$")
    private static let amountRegex = try! NSRegularExpression(pattern: "^(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+)(\\s*)(.*)$")

    private static func isVague(_ text: String) -> Bool {
        let ns = text as NSString
        return vagueRegex.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) != nil
    }

    private static func parseAmount(_ text: String) -> ParsedAmount? {
        let source = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !source.isEmpty else { return nil }
        if source.hasPrefix("半") {
            let unit = String(source.dropFirst()).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !unit.isEmpty, !isVague(source) else { return nil }
            return ParsedAmount(value: 0.5, unit: unit, spacing: " \(unit)", size: sizeUnits.contains(unit))
        }
        if isVague(source) { return nil }
        let ns = source as NSString
        let full = NSRange(location: 0, length: ns.length)
        if let match = fractionRegex.firstMatch(in: source, range: full) {
            guard let top = Double(ns.substring(with: match.range(at: 1))),
                  let bottom = Double(ns.substring(with: match.range(at: 2))), bottom != 0 else { return nil }
            let unit = ns.substring(with: match.range(at: 4)).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !unit.isEmpty else { return nil }
            let gap = ns.substring(with: match.range(at: 3))
            return ParsedAmount(value: top / bottom, unit: unit, spacing: gap + unit, size: sizeUnits.contains(unit))
        }
        guard let match = amountRegex.firstMatch(in: source, range: full) else { return nil }
        let numberText = ns.substring(with: match.range(at: 1))
        let gap = ns.substring(with: match.range(at: 2))
        var unit = ns.substring(with: match.range(at: 3)).trimmingCharacters(in: .whitespacesAndNewlines)
        guard var value = cnToNumber(numberText) else { return nil }
        let spacing = gap + unit
        if numberText == "两" && countUnits.contains(unit) {
            value = 2
        } else if numberText == "两" && unit.isEmpty {
            return nil
        }
        guard !unit.isEmpty else { return nil }
        if sizeUnits.contains(unit) {
            return ParsedAmount(value: value, unit: unit, spacing: spacing, size: true)
        }
        if unit.isEmpty { unit = "" }
        return ParsedAmount(value: value, unit: unit, spacing: spacing, size: false)
    }

    private static func roundFor(_ value: Double, unit: String) -> (value: Double, rounded: Bool) {
        if countUnits.contains(unit) {
            let rounded = max(1, value.rounded())
            return (rounded, rounded != value)
        }
        if spoonUnits.contains(unit) {
            let rounded = max(0.5, (value * 2).rounded() / 2)
            return (rounded, abs(rounded - value) > 1e-9)
        }
        if weightUnits.contains(unit) {
            let step: Double = value < 20 ? 1 : (value < 100 ? 5 : 10)
            let rounded = max(step, (value / step).rounded() * step)
            return (rounded, abs(rounded - value) > 1e-9)
        }
        return (value, false)
    }

    private static func formatNumber(_ value: Double) -> String {
        if abs(value - value.rounded()) < 1e-9 {
            return String(Int(value.rounded()))
        }
        return String(format: "%g", value)
    }

    static func scaleAmount(_ amount: String, ratio: Double) -> (text: String, changed: Bool, note: String) {
        let original = amount.trimmingCharacters(in: .whitespacesAndNewlines)
        if original.isEmpty { return (original, false, "") }
        if abs(ratio - 1) < 1e-9 { return (original, false, "") }
        if isVague(original) { return (original, false, "按口味加") }
        guard let parsed = parseAmount(original) else { return (original, false, "按口味加") }
        if parsed.size { return (original, false, "按口味加") }
        let raw = parsed.value * ratio
        let rounded = roundFor(raw, unit: parsed.unit)
        let prefix = rounded.rounded ? "约 " : ""
        let text = (prefix + formatNumber(rounded.value) + (parsed.spacing.isEmpty ? parsed.unit : parsed.spacing)).trimmingCharacters(in: .whitespaces)
        return (text, text != original, "")
    }

    static func scaleRecipe(ingredients: [Ingredient], servings: String, targetServings: Double) -> ScaledRecipe? {
        guard let base = parseServings(servings), targetServings > 0 else { return nil }
        let ratio = targetServings / base.servings
        let scaled = ingredients.map { item -> ScaledIngredient in
            let result = scaleAmount(item.amount, ratio: ratio)
            return ScaledIngredient(name: item.name, amount: result.text, note: result.note, changed: result.changed)
        }
        let vague = scaled.filter { $0.note == "按口味加" }.map { $0.name }
        return ScaledRecipe(baseServings: base.servings, targetServings: targetServings, ratio: ratio, ingredients: scaled, vague: vague)
    }
}
