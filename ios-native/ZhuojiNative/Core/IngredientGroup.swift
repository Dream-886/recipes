import Foundation

struct GroupedIngredient: Identifiable {
    let id: Int
    let index: Int
    let ingredient: Ingredient
}

struct IngredientGroupSection: Identifiable {
    let id: String
    let title: String
    let items: [GroupedIngredient]
}

/// 食材分组：原料 / 辅料 / 调料。规则与后端 recipe_ingredient_group 保持一致。
enum IngredientGroup {
    static let all: [String] = ["原料", "辅料", "调料"]

    private static let seasonExact: Set<String> = [
        "盐","精盐","细盐","海盐","糖","白糖","砂糖","绵白糖","冰糖","红糖","糖粉",
        "味精","鸡精","鸡粉","鸡汁","味精鸡精","淀粉","生粉","芡粉","水淀粉","嫩肉粉","小苏打","泡打粉","碱面",
        "料酒","黄酒","花雕酒","米酒","啤酒","白酒",
        "生抽","老抽","酱油","味极鲜","蒸鱼豉油","美极鲜","辣鲜露","蚝油","鲍汁",
        "醋","陈醋","白醋","米醋","香醋",
        "豆瓣酱","郫县豆瓣","豆瓣","豆豉","甜面酱","黄豆酱","面酱","腐乳","南乳汁","老干妈","火锅底料","底料","香水鱼料",
        "剁椒","泡椒","泡姜","野山椒","酸辣椒","剁辣椒","辣椒酱","番茄酱","沙拉酱","蛋黄酱","芥末","蜂蜜","麦芽糖","糖浆","炼乳",
        "芝麻","白芝麻","黑芝麻","花生酱","芝麻酱","花椒","麻椒","花椒面","花椒粉","花椒油","藤椒油","香油","芝麻油","红油","辣椒油",
        "辣椒面","辣椒粉","刀口辣椒面","刀口辣椒","干辣椒","辣椒节","辣椒段","胡椒粉","胡椒","五香粉","十三香","孜然","咖喱","大料",
        "八角","桂皮","香叶","草果","丁香","小茴香","甘草","陈皮","白扣","白蔻","砂仁","香砂","草蔻","肉蔻",
        "色拉油","菜籽油","花生油","食用油","玉米油","大豆油","橄榄油","猪油","牛油","鸡油","葱油","蒜油",
        "水","清水","开水","热水","温水","凉白开","高汤","鸡汤","骨汤","原汤","矿泉水",
    ]

    private static let seasonKeywords: [String] = [
        "花椒","胡椒","辣椒面","辣椒粉","干辣椒","刀口辣椒","豆瓣","豆豉","孜然","咖喱","五香粉","十三香",
        "八角","桂皮","香叶","草果","丁香","小茴香","陈皮","甘草","砂仁","白蔻","白扣","淀粉","生粉","芡粉",
        "嫩肉粉","小苏打","泡打粉","腐乳","南乳","芥末","蜂蜜","炼乳","火锅底料","底料","老干妈","蒸鱼豉油",
        "蚝油","生抽","老抽","味极鲜","美极鲜","鸡精","味精","芝麻",
    ]

    private static let auxExact: Set<String> = [
        "葱","小葱","大葱","香葱","洋葱","葱花","葱段","葱白","葱结","姜","生姜","老姜","姜片","姜丝","姜末","姜沫","姜蓉","姜泥",
        "蒜","大蒜","蒜瓣","蒜片","蒜末","蒜沫","蒜蓉","蒜泥","蒜籽","香菜","芫荽","芹菜","香芹","西芹","青蒜","蒜苗","蒜苔","蒜薹",
        "豆芽","绿豆芽","黄豆芽","酸菜","泡菜","榨菜","雪菜","梅干菜","咸菜",
        "青椒","红椒","尖椒","线椒","杭椒","螺丝椒","二荆条","美人椒","小米辣","小米椒","彩椒","甜椒","灯笼椒",
        "胡萝卜","白萝卜","青萝卜","萝卜","木耳","黑木耳","香菇","金针菇","杏鲍菇","平菇","蘑菇","口蘑","海鲜菇","茶树菇",
        "笋","冬笋","春笋","莴笋","芦笋","青笋",
        "花生","花生米","腰果","核桃","坚果","柠檬","薄荷","九层塔","罗勒","香茅",
        "肉末","肉沫","肉馅","肉糜","猪肉末","猪肉沫","牛肉末","牛肉沫","虾米","虾皮","火腿","培根",
    ]

    private static let auxKeywords: [String] = [
        "葱","姜","蒜","香菜","芫荽","芹菜","洋葱","青蒜","蒜苗","蒜苔","蒜薹","豆芽","酸菜","泡菜","雪菜","榨菜",
        "梅干菜","花生","腰果","木耳","香菇","蘑菇","金针菇","杏鲍菇","胡萝卜","青椒","红椒","尖椒","线椒","杭椒",
        "螺丝椒","彩椒","甜椒","小米辣","小米椒","柠檬","薄荷","香茅",
    ]

    static func isValid(_ value: String) -> Bool {
        all.contains(value)
    }

    static func classify(_ rawName: String) -> String {
        let n = rawName.components(separatedBy: .whitespacesAndNewlines).joined()
        if n.isEmpty { return "调料" }
        if seasonExact.contains(n) { return "调料" }
        if let last = n.last, "油酱醋盐糖精酒".contains(last) { return "调料" }
        for kw in seasonKeywords where n.contains(kw) { return "调料" }
        if auxExact.contains(n) { return "辅料" }
        for kw in auxKeywords where n.contains(kw) { return "辅料" }
        if n.range(of: "肉(末|沫|馅|糜)", options: .regularExpression) != nil { return "辅料" }
        if n.range(of: "(青|红|尖|线|杭|螺丝|彩|甜)椒", options: .regularExpression) != nil { return "辅料" }
        return "原料"
    }

    static func effectiveGroup(_ item: Ingredient) -> String {
        let name = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
        if isValid(item.group) { return item.group }
        if name.isEmpty { return "原料" }
        return classify(name)
    }

    /// 补全缺失分组并保证至少有一项「原料」；已有合法分组的保留。
    static func normalize(_ items: [Ingredient]) -> [Ingredient] {
        var out = items
        var hasMain = false
        var firstNonSeasoning: Int?
        for i in out.indices {
            let name = out[i].name.trimmingCharacters(in: .whitespacesAndNewlines)
            if !isValid(out[i].group) {
                out[i].group = name.isEmpty ? "原料" : classify(name)
            }
            if !name.isEmpty && out[i].group == "原料" { hasMain = true }
            if !name.isEmpty && out[i].group != "调料" && firstNonSeasoning == nil { firstNonSeasoning = i }
        }
        if !hasMain {
            var promote = firstNonSeasoning
            if promote == nil {
                promote = out.firstIndex { !$0.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            }
            if let p = promote { out[p].group = "原料" }
        }
        return out
    }

    /// 详情页按 原料 / 辅料 / 调料 顺序分组，同时保留食材在原始数组里的下标（用于份量换算与替代品）。
    static func grouped(_ items: [Ingredient]) -> [IngredientGroupSection] {
        let normalized = normalize(items)
        var sections: [IngredientGroupSection] = []
        for group in all {
            var entries: [GroupedIngredient] = []
            for (idx, item) in normalized.enumerated() where item.group == group {
                entries.append(GroupedIngredient(id: idx, index: idx, ingredient: item))
            }
            if !entries.isEmpty {
                sections.append(IngredientGroupSection(id: group, title: group, items: entries))
            }
        }
        return sections
    }
}
