package cloud.aiyz.zhuoji.nativeapp.data

/// 菜谱一级分类：全站统一 10 个标签；广场把「酱料」和「半成品」合并展示为一个「酱料半成品」瓷贴。
object RecipeCategory {
    val all = listOf("热菜", "凉菜", "面点", "小吃", "甜点", "西餐", "上什", "饮品", "酱料", "半成品")

    data class Tile(val id: String, val title: String, val char: String, val tags: List<String>)

    val tiles = listOf(
        Tile("热菜", "热菜", "热", listOf("热菜")),
        Tile("凉菜", "凉菜", "凉", listOf("凉菜")),
        Tile("面点", "面点", "面", listOf("面点")),
        Tile("小吃", "小吃", "小", listOf("小吃")),
        Tile("甜点", "甜点", "甜", listOf("甜点")),
        Tile("西餐", "西餐", "西", listOf("西餐")),
        Tile("上什", "上什", "上", listOf("上什")),
        Tile("饮品", "饮品", "饮", listOf("饮品")),
        Tile("酱料半成品", "酱料半成品", "料", listOf("酱料", "半成品"))
    )

    fun normalize(tags: List<String>, title: String, ingredients: List<Ingredient> = emptyList(), steps: List<String> = emptyList()): List<String> {
        for (raw in tags) {
            val v = raw.trim()
            if (v == "酱料半成品") return listOf("酱料")
            if (v == "汤羹") return listOf("上什")
            if (all.contains(v)) return listOf(v)
        }
        return listOf(detect(title, ingredients, steps))
    }

    fun detect(title: String, ingredients: List<Ingredient> = emptyList(), steps: List<String> = emptyList()): String {
        val text = title.trim()
        val rules = listOf(
            "半成品" to Regex("速冻|半成品|空气炸锅鸡翅中|空气炸锅羊排|懒人蛋挞|炸薯条"),
            "酱料" to Regex("料汁|酱汁|沙拉汁|蘸料|调味汁|糖浆|草莓酱|糖醋汁|炒糖色|油泼辣子|蒜香酱油|烧烤料|拌饭酱|黑胡椒酱|火锅底料|^葱油$"),
            "饮品" to Regex("茶|咖啡|冰沙|柠檬水|酸梅汤|凉茶|莫吉托|金菲士|金汤力|特调|汁水|拉西|醪糟|可乐桶|杨枝甘露|酒酿|长岛冰茶|B52|奶茶"),
            "甜点" to Regex("蛋糕|饼干|蛋挞|提拉米苏|冰淇淋|奶冻|雪媚娘|龟苓膏|司康|面包|雪花酥|铜锣烧|甜糕|反沙芋头|炸鲜奶|糖油粑粑|汤圆|芋泥|巧克力|布丁|泡芙|奶昔"),
            "西餐" to Regex("意大利面|意面|披萨|牛排|三明治|汉堡|吐司|沙拉|罗宋汤|奶油蘑菇汤|北非蛋|意式|法式|美式|英式|俄式|芝士焗|焗饭|猪排|帕尼尼|华夫"),
            "小吃" to Regex("凉皮|凉粉|冰粉|酸辣蕨根粉|醪糟小汤圆|蛋煎糍粑|糖油粑粑|驴打滚|炸薯条|卤鸭头|卤鹌鹑|卤味|五福罗汉肚|熟食卤味|泡菜|铜锣烧|反沙芋头|拔丝土豆|椒盐玉米|炸洋葱花|炸鲜奶|小酥肉|鸭脖"),
            "凉菜" to Regex("凉拌|口水鸡|白切鸡|豉油鸡|醉蟹|皮蛋豆腐|老醋花生|话梅.*番茄|泡菜|藤椒鸭舌|酸辣柠檬鸭掌|麻辣鸭四宝|冷吃牛肉|麻辣牛肉|酱板鸭|五福罗汉肚|卤鸭头|卤鹌鹑|卤味|呛血蛤|秋葵|柠檬凤爪|柠檬风爪|虎皮青椒|乾隆白菜|芥末|冰爽话梅|油醋|捞汁|海蜇"),
            "上什" to Regex("汤|羹|粥"),
            "面点" to Regex("面|饭|粉|米|饼|饺|馄饨|云吞|包子|花卷|馒头|烧卖|烧麦|面包|吐司|燕麦|玉米|年糕|糍粑|汤圆|糯米|河粉|粉丝|粉条|薯条|油条")
        )
        if (text.isEmpty()) return "热菜"
        for ((tag, regex) in rules) {
            if (regex.containsMatchIn(text)) return tag
        }
        return "热菜"
    }
}
