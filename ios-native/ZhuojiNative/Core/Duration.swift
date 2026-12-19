import Foundation

enum StepDuration {
    static func cnToNumber(_ text: String) -> Double? {
        if let first = text.first, first.isNumber { return Double(text) }
        if text == "半" { return 0.5 }
        if text.isEmpty { return nil }
        if text == "十" { return 10 }
        let digits: [Character: Int] = ["零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9]
        if text.contains("十") {
            let parts = text.split(separator: "十", omittingEmptySubsequences: false).map(String.init)
            let head = parts.first.flatMap { $0.isEmpty ? nil : digits[Character($0)] }
            let tail = parts.count > 1 && !parts[1].isEmpty ? digits[Character(parts[1])] : nil
            if head == nil && tail == nil { return nil }
            return Double((head ?? 1) * 10 + (tail ?? 0))
        }
        var total = 0
        for ch in text {
            guard let digit = digits[ch] else { return nil }
            total = total * 10 + digit
        }
        return Double(total)
    }

    private static let unitSeconds: [(String, Double)] = [
        ("小时", 3600), ("分钟", 60), ("分", 60), ("秒", 1), ("天", 86400),
    ]

    struct Found {
        let seconds: Double
        let raw: String
        let index: Int
    }

    static func first(_ text: String) -> (seconds: Double, raw: String)? {
        let source = text
        guard !source.isEmpty else { return nil }
        guard let regex = try? NSRegularExpression(pattern: "(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十半]+)\\s*(小时|分钟|分|秒|天)(钟)?") else { return nil }
        let ns = source as NSString
        let matches = regex.matches(in: source, range: NSRange(location: 0, length: ns.length))
        var found: [Found] = []
        for match in matches {
            let numberText = ns.substring(with: match.range(at: 1))
            let unit = ns.substring(with: match.range(at: 2))
            guard let number = cnToNumber(numberText), number > 0 else { continue }
            let seconds = number * (unitSeconds.first { $0.0 == unit }?.1 ?? 1)
            found.append(Found(seconds: seconds, raw: ns.substring(with: match.range).trimmingCharacters(in: .whitespaces), index: match.range.location))
        }
        guard !found.isEmpty else { return nil }
        // 「1 小时 30 分钟」合并成一段
        var merged: [Found] = []
        var i = 0
        let betweenRegex = try? NSRegularExpression(pattern: "^[\\s和又、]*(?:再)?$")
        while i < found.count {
            let item = found[i]
            if i + 1 < found.count {
                let next = found[i + 1]
                let start = item.index + (item.raw as NSString).length
                let end = next.index
                if end >= start {
                    let between = ns.substring(with: NSRange(location: start, length: end - start))
                    let onlySeparator = betweenRegex?.firstMatch(in: between, range: NSRange(location: 0, length: (between as NSString).length)) != nil
                    if onlySeparator && item.seconds >= 3600 && next.seconds < 3600 {
                        merged.append(Found(seconds: item.seconds + next.seconds, raw: item.raw + next.raw, index: item.index))
                        i += 2
                        continue
                    }
                }
            }
            merged.append(item)
            i += 1
        }
        let first = merged[0]
        return (first.seconds, first.raw)
    }

    static func formatClock(_ remaining: Double) -> String {
        let total = max(0, Int(ceil(remaining)))
        let minutes = total / 60
        let seconds = total % 60
        return String(format: "%02d:%02d", minutes, seconds)
    }
}
