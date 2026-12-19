import Foundation

struct SubstituteRule {
    let id: String
    let from: [String]
    let to: String
    let ratio: String
    let kind: String
    let note: String
}

struct SubstituteSuggestion: Identifiable {
    let id: String
    let from: String
    let to: String
    let ratio: String
    let kind: String
    let note: String
}

enum Substitutes {
    static let rules: [SubstituteRule] = [
        SubstituteRule(
            id: "liaojiu-huangjiu",
            from: ["料酒", "烹饪酒", "绍酒"],
            to: "黄酒",
            ratio: "1:1",
            kind: "direct",
            note: "黄酒自带一点甜味，代替料酒不用另外加糖。"
        ),
        SubstituteRule(
            id: "liaojiu-mijiu",
            from: ["料酒", "烹饪酒", "绍酒"],
            to: "米酒",
            ratio: "1:1",
            kind: "direct",
            note: "米酒甜度更高，用量比料酒少一点更合适。"
        ),
        SubstituteRule(
            id: "liaojiu-baijiu",
            from: ["料酒", "烹饪酒", "绍酒"],
            to: "高度白酒",
            ratio: "减半",
            kind: "adjust",
            note: "用高度白酒时用量减半，再补半勺糖，甜味能压住酒味。"
        ),
        SubstituteRule(
            id: "huangjiu-mijiu",
            from: ["黄酒", "绍兴酒"],
            to: "米酒",
            ratio: "1:1",
            kind: "direct",
            note: "米酒比黄酒甜，炒菜时味道更柔和。"
        ),
        SubstituteRule(
            id: "shengchou-jiangyou",
            from: ["生抽", "淡口酱油", "调味酱油"],
            to: "普通酱油",
            ratio: "1:1",
            kind: "adjust",
            note: "酱油比生抽咸、也没有甜味，补半勺糖就能接近生抽。"
        ),
        SubstituteRule(
            id: "shengchou-laochou",
            from: ["生抽", "淡口酱油", "调味酱油"],
            to: "老抽",
            ratio: "减半",
            kind: "adjust",
            note: "老抽上色重，用量减半，再加一点糖和温水调开。"
        ),
        SubstituteRule(
            id: "laochou-shengchou",
            from: ["老抽", "红酱油", "浓酱油"],
            to: "生抽",
            ratio: "1:1",
            kind: "adjust",
            note: "用生抽代替老抽，再加半勺糖和一点老抽调色。"
        ),
        SubstituteRule(
            id: "laochou-jiangyou",
            from: ["老抽", "红酱油", "浓酱油"],
            to: "普通酱油",
            ratio: "1:1",
            kind: "adjust",
            note: "普通酱油颜色浅，着色不够时最后再滴一滴老抽。"
        ),
        SubstituteRule(
            id: "jiangyou-shengchou",
            from: ["酱油", "普通酱油", "黄豆酱油"],
            to: "生抽",
            ratio: "1:1",
            kind: "direct",
            note: "生抽就是咸鲜口味的酱油，直接换即可。"
        ),
        SubstituteRule(
            id: "zhengyangyu-shengchou",
            from: ["蒸鱼豉油", "蒸鱼酱油"],
            to: "生抽",
            ratio: "1:1",
            kind: "adjust",
            note: "蒸鱼豉油偏甜，用生抽加半勺糖，再兑两勺温水。"
        ),
        SubstituteRule(
            id: "haoyou-jiangyou",
            from: ["蚝油", "耗油"],
            to: "酱油",
            ratio: "1:1",
            kind: "adjust",
            note: "蚝油≈酱油+糖+淀粉，兑一点水淀粉勾薄芡就接近了。"
        ),
        SubstituteRule(
            id: "yulu-jiangyou",
            from: ["鱼露", "鱼酱油"],
            to: "生抽",
            ratio: "1:1",
            kind: "adjust",
            note: "鱼露比生抽腥，用生抽加半勺糖，量减一点。"
        ),
        SubstituteRule(
            id: "ganlajiao-fen",
            from: ["干辣椒", "辣椒干", "朝天椒"],
            to: "辣椒粉",
            ratio: "减半",
            kind: "direct",
            note: "辣椒粉出味更快，用量减半，别一上来就放多。"
        ),
        SubstituteRule(
            id: "lajiao-you",
            from: ["辣椒油", "红油"],
            to: "辣酱",
            ratio: "1:1",
            kind: "direct",
            note: "用辣酱代替辣椒油，咸度和香度都更足。"
        ),
        SubstituteRule(
            id: "doubanjiang-tianmianjiang",
            from: ["豆瓣酱", "郫县豆瓣", "辣豆瓣"],
            to: "甜面酱",
            ratio: "1:1",
            kind: "adjust",
            note: "甜面酱偏甜，豆瓣酱的辣味补不回来，少放点糖。"
        ),
        SubstituteRule(
            id: "tianmianjiang-doubanjiang",
            from: ["甜面酱", "甜辣酱"],
            to: "豆瓣酱",
            ratio: "1:1",
            kind: "adjust",
            note: "豆瓣酱咸辣，甜味要另外补，加半勺糖。"
        ),
        SubstituteRule(
            id: "huangdoujiang-tianmianjiang",
            from: ["黄豆酱", "大豆酱"],
            to: "甜面酱",
            ratio: "1:1",
            kind: "direct",
            note: "两种都是发酵酱，甜面酱更甜一些。"
        ),
        SubstituteRule(
            id: "fanqiejiang-fanqie",
            from: ["番茄酱", "番茄沙司"],
            to: "番茄",
            ratio: "适量",
            kind: "adjust",
            note: "两个番茄去皮炒成泥代替，酸甜味更自然。"
        ),
        SubstituteRule(
            id: "ji精-yan",
            from: ["鸡精", "鸡粉", "味精"],
            to: "盐",
            ratio: "减半",
            kind: "direct",
            note: "只求咸味就用盐，用量减半——鸡精的盐分不低。"
        ),
        SubstituteRule(
            id: "cu-xiangcu",
            from: ["米醋", "陈醋", "香醋", "白醋", "食醋"],
            to: "柠檬汁",
            ratio: "1:1",
            kind: "adjust",
            note: "柠檬汁酸得更尖，加一点点就够，多了会发苦。"
        ),
        SubstituteRule(
            id: "cu-jiangyou",
            from: ["米醋", "陈醋", "香醋", "白醋", "食醋"],
            to: "生抽",
            ratio: "1:1",
            kind: "adjust",
            note: "实在没醋就用生抽，咸鲜味能顶一部分酸。"
        ),
        SubstituteRule(
            id: "baitang-bingtang",
            from: ["白糖", "白砂糖", "细砂糖"],
            to: "冰糖",
            ratio: "1:1",
            kind: "direct",
            note: "冰糖甜度略低，炖煮时更不容易返苦。"
        ),
        SubstituteRule(
            id: "bingtang-baitang",
            from: ["冰糖", "黄冰糖", "白冰糖"],
            to: "白糖",
            ratio: "1:1",
            kind: "direct",
            note: "冰糖可以完全用白糖替。"
        ),
        SubstituteRule(
            id: "baitang-hongtang",
            from: ["白糖", "白砂糖", "细砂糖"],
            to: "红糖",
            ratio: "1:1",
            kind: "adjust",
            note: "红糖有焦香，甜味更沉，用量按口味减一点。"
        ),
        SubstituteRule(
            id: "hongtang-baitang",
            from: ["红糖", "黑糖"],
            to: "白糖",
            ratio: "1:1",
            kind: "direct",
            note: "红糖可以换成白糖，只是少了焦香。"
        ),
        SubstituteRule(
            id: "baitang-fengmi",
            from: ["白糖", "白砂糖", "细砂糖"],
            to: "蜂蜜",
            ratio: "减半",
            kind: "adjust",
            note: "蜂蜜甜度更高，用量减半；高温下锅前才放。"
        ),
        SubstituteRule(
            id: "jiang-jiangfen",
            from: ["生姜", "姜", "姜片", "姜块"],
            to: "姜粉",
            ratio: "减半",
            kind: "direct",
            note: "姜粉出味快但没姜的清香，用量减半。"
        ),
        SubstituteRule(
            id: "suan-suanfen",
            from: ["大蒜", "蒜", "蒜瓣", "蒜头"],
            to: "蒜粉",
            ratio: "减半",
            kind: "direct",
            note: "蒜粉香但不出辣味，用量减半。"
        ),
        SubstituteRule(
            id: "huajiao-fen",
            from: ["花椒", "花椒粒"],
            to: "花椒粉",
            ratio: "1:1",
            kind: "direct",
            note: "花椒粉出味更快，抓一小撮就行。"
        ),
        SubstituteRule(
            id: "bajiao-huajiao",
            from: ["八角", "大料", "茴香"],
            to: "花椒",
            ratio: "减半",
            kind: "adjust",
            note: "花椒香气不一样，用量减半，别放多抢味。"
        ),
        SubstituteRule(
            id: "guipi-xiangye",
            from: ["桂皮", "肉桂"],
            to: "香叶",
            ratio: "减半",
            kind: "direct",
            note: "一片香叶的香气约等于半小段桂皮，用量减半。"
        ),
        SubstituteRule(
            id: "xiangye-omit",
            from: ["香叶", "月桂叶"],
            to: "不放",
            ratio: "—",
            kind: "omit",
            note: "香叶只是增香，去掉影响不大，炖肉时可以不放。"
        ),
        SubstituteRule(
            id: "wuxiangfen-shisansan",
            from: ["五香粉", "五香粉料"],
            to: "十三香",
            ratio: "1:1",
            kind: "direct",
            note: "十三香味道更杂一点，用量一样。"
        ),
        SubstituteRule(
            id: "baihuafen-heihuafen",
            from: ["白胡椒粉", "白胡椒"],
            to: "黑胡椒粉",
            ratio: "减半",
            kind: "adjust",
            note: "黑胡椒更冲，用量减半。"
        ),
        SubstituteRule(
            id: "kailifen-fen",
            from: ["咖喱块", "咖喱砖"],
            to: "咖喱粉",
            ratio: "1:1",
            kind: "adjust",
            note: "咖喱粉要自己炒香再加水，比咖喱块味道更足。"
        ),
        SubstituteRule(
            id: "shengfen-yuanfen",
            from: ["生粉", "淀粉", "土豆淀粉", "红薯淀粉"],
            to: "玉米淀粉",
            ratio: "1:1",
            kind: "direct",
            note: "各种淀粉勾芡效果接近，比例不用改。"
        ),
        SubstituteRule(
            id: "yuanfen-shengfen",
            from: ["玉米淀粉"],
            to: "生粉",
            ratio: "1:1",
            kind: "direct",
            note: "生粉就是玉米淀粉，一样的东西。"
        ),
        SubstituteRule(
            id: "dianfen-shui",
            from: ["淀粉水", "水淀粉", "粉芡"],
            to: "现调淀粉水",
            ratio: "1勺粉+3勺水",
            kind: "direct",
            note: "一勺淀粉兑三勺水，现调就行，别一次倒太多。"
        ),
        SubstituteRule(
            id: "dianniuru-niunai",
            from: ["淡奶油", "稀奶油"],
            to: "牛奶",
            ratio: "1:1",
            kind: "adjust",
            note: "牛奶没有奶油那么浓稠，加一小块黄油增加顺滑度。"
        ),
        SubstituteRule(
            id: "shalajiang-danjiang",
            from: ["沙拉酱", "沙拉油"],
            to: "蛋黄酱",
            ratio: "1:1",
            kind: "direct",
            note: "沙拉酱和蛋黄酱味道接近，直接换即可。"
        ),
        SubstituteRule(
            id: "danjiang-meinaizhi",
            from: ["蛋黄酱"],
            to: "美乃滋",
            ratio: "1:1",
            kind: "direct",
            note: "美乃滋就是蛋黄酱，甜度和口感几乎一样。"
        ),
        SubstituteRule(
            id: "doufu-neijudoufu",
            from: ["豆腐", "南豆腐", "嫩豆腐"],
            to: "内酯豆腐",
            ratio: "1:1",
            kind: "direct",
            note: "内酯豆腐更嫩，适合做羹汤。"
        ),
    ]

    private static let vaguePattern = try! NSRegularExpression(pattern: "(适量|少许|若干|随意|按口味)")
    private static let bracketPattern = try! NSRegularExpression(pattern: "[（(][^）)]*[）)]")
    private static let spacePattern = try! NSRegularExpression(pattern: "\\s+")

    static func normalize(_ name: String) -> String {
        var text = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return "" }
        let range = NSRange(text.startIndex..., in: text)
        text = bracketPattern.stringByReplacingMatches(in: text, range: range, withTemplate: "")
        let range2 = NSRange(text.startIndex..., in: text)
        text = vaguePattern.stringByReplacingMatches(in: text, range: range2, withTemplate: "")
        let range3 = NSRange(text.startIndex..., in: text)
        text = spacePattern.stringByReplacingMatches(in: text, range: range3, withTemplate: "")
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func aliasHit(_ name: String, _ alias: String) -> Bool {
        if name.isEmpty || alias.isEmpty { return false }
        if name == alias { return true }
        return name.contains(alias) && name.count - alias.count <= 4
    }

    private static func bestAliasLength(_ name: String, _ rule: SubstituteRule) -> Int {
        var best = 0
        for alias in rule.from where aliasHit(name, alias) {
            best = max(best, alias.count)
        }
        return best
    }

    static func find(_ name: String) -> [SubstituteSuggestion] {
        let key = normalize(name)
        guard !key.isEmpty else { return [] }
        var hits: [(SubstituteRule, Int)] = []
        var longest = 0
        for rule in rules {
            let length = bestAliasLength(key, rule)
            if length == 0 { continue }
            hits.append((rule, length))
            longest = max(longest, length)
        }
        var out: [SubstituteSuggestion] = []
        var seen = Set<String>()
        for (rule, length) in hits where length == longest {
            let dedupe = rule.to + "|" + rule.kind
            if seen.contains(dedupe) { continue }
            seen.insert(dedupe)
            out.append(SubstituteSuggestion(
                id: rule.id,
                from: rule.from.first ?? "",
                to: rule.to,
                ratio: rule.ratio,
                kind: rule.kind,
                note: rule.note
            ))
        }
        return out
    }
}
