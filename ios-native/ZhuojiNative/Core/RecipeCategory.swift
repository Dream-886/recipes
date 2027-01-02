import Foundation

/// 菜谱一级分类：全站统一 10 个标签；广场把「酱料」和「半成品」合并展示为一个「酱料半成品」瓷贴。
enum RecipeCategory {
    static let all: [String] = ["热菜", "凉菜", "面点", "小吃", "甜点", "西餐", "上什", "饮品", "酱料", "半成品"]

    struct Tile: Identifiable, Hashable {
        let id: String
        let title: String
        let char: String
        let tags: [String]
    }

    static let tiles: [Tile] = [
        Tile(id: "热菜", title: "热菜", char: "热", tags: ["热菜"]),
        Tile(id: "凉菜", title: "凉菜", char: "凉", tags: ["凉菜"]),
        Tile(id: "面点", title: "面点", char: "面", tags: ["面点"]),
        Tile(id: "小吃", title: "小吃", char: "小", tags: ["小吃"]),
        Tile(id: "甜点", title: "甜点", char: "甜", tags: ["甜点"]),
        Tile(id: "西餐", title: "西餐", char: "西", tags: ["西餐"]),
        Tile(id: "上什", title: "上什", char: "上", tags: ["上什"]),
        Tile(id: "饮品", title: "饮品", char: "饮", tags: ["饮品"]),
        Tile(id: "酱料半成品", title: "酱料半成品", char: "料", tags: ["酱料", "半成品"]),
    ]

    static func isValid(_ tag: String) -> Bool {
        all.contains(tag)
    }

    /// 把任意标签数组收敛成一枚合法分类标签：已有合法分类优先，否则按菜名自动识别。
    static func normalize(tags: [String], title: String, ingredients: [Ingredient] = [], steps: [String] = []) -> [String] {
        for raw in tags {
            let value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if value == "酱料半成品" { return ["酱料"] }
            if value == "汤羹" { return ["上什"] }
            if isValid(value) { return [value] }
        }
        return [detect(title: title, ingredients: ingredients, steps: steps)]
    }

    static func detect(title: String, ingredients: [Ingredient] = [], steps: [String] = []) -> String {
        let text = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let rules: [(String, String)] = [
            ("半成品", "速冻|半成品|空气炸锅鸡翅中|空气炸锅羊排|懒人蛋挞|炸薯条"),
            ("酱料", "料汁|酱汁|沙拉汁|蘸料|调味汁|糖浆|草莓酱|糖醋汁|炒糖色|油泼辣子|蒜香酱油|烧烤料|拌饭酱|黑胡椒酱|火锅底料|^葱油$"),
            ("饮品", "茶|咖啡|冰沙|柠檬水|酸梅汤|凉茶|莫吉托|金菲士|金汤力|特调|汁水|拉西|醪糟|可乐桶|杨枝甘露|酒酿|长岛冰茶|B52|奶茶"),
            ("甜点", "蛋糕|饼干|蛋挞|提拉米苏|冰淇淋|奶冻|雪媚娘|龟苓膏|司康|面包|雪花酥|铜锣烧|甜糕|反沙芋头|炸鲜奶|糖油粑粑|汤圆|芋泥|巧克力|布丁|泡芙|奶昔"),
            ("西餐", "意大利面|意面|披萨|牛排|三明治|汉堡|吐司|沙拉|罗宋汤|奶油蘑菇汤|北非蛋|意式|法式|美式|英式|俄式|芝士焗|焗饭|猪排|帕尼尼|华夫"),
            ("小吃", "凉皮|凉粉|冰粉|酸辣蕨根粉|醪糟小汤圆|蛋煎糍粑|糖油粑粑|驴打滚|炸薯条|卤鸭头|卤鹌鹑|卤味|五福罗汉肚|熟食卤味|泡菜|铜锣烧|反沙芋头|拔丝土豆|椒盐玉米|炸洋葱花|炸鲜奶|小酥肉|鸭脖"),
            ("凉菜", "凉拌|口水鸡|白切鸡|豉油鸡|醉蟹|皮蛋豆腐|老醋花生|话梅.*番茄|泡菜|藤椒鸭舌|酸辣柠檬鸭掌|麻辣鸭四宝|冷吃牛肉|麻辣牛肉|酱板鸭|五福罗汉肚|卤鸭头|卤鹌鹑|卤味|呛血蛤|秋葵|柠檬凤爪|柠檬风爪|虎皮青椒|乾隆白菜|芥末|冰爽话梅|油醋|捞汁|海蜇"),
            ("上什", "汤|羹|粥"),
            ("面点", "面|饭|粉|米|饼|饺|馄饨|云吞|包子|花卷|馒头|烧卖|烧麦|面包|吐司|燕麦|玉米|年糕|糍粑|汤圆|糯米|河粉|粉丝|粉条|薯条|油条"),
        ]
        for (tag, pattern) in rules {
            if text.range(of: pattern, options: .regularExpression) != nil { return tag }
        }
        return "热菜"
    }

    static func tile(for recipe: Recipe) -> Tile? {
        for tag in recipe.tags {
            if let tile = tiles.first(where: { $0.tags.contains(tag) }) { return tile }
        }
        return nil
    }
}
