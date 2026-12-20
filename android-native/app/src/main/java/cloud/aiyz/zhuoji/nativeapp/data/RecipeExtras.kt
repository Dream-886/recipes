package cloud.aiyz.zhuoji.nativeapp.data

import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

// ── 份量换算（由 iOS Core/Scaling.swift 对齐移植）────────────────

data class ScaledIngredient(val name: String, val amount: String, val note: String, val changed: Boolean)
data class ScaledRecipe(
    val baseServings: Double,
    val targetServings: Double,
    val ratio: Double,
    val ingredients: List<ScaledIngredient>,
    val vague: List<String>
)

object Scaling {
    private val cnDigits = mapOf(
        '零' to 0, '〇' to 0, '一' to 1, '二' to 2, '两' to 2, '三' to 3, '四' to 4,
        '五' to 5, '六' to 6, '七' to 7, '八' to 8, '九' to 9
    )
    private val countUnits = setOf("个", "只", "根", "片", "瓣", "颗", "粒", "杯", "碗", "把", "条", "张", "块", "袋", "包", "盒", "瓶", "朵", "支", "枚", "滴", "撮", "段", "串")
    private val weightUnits = setOf("克", "千克", "公斤", "斤", "两", "毫升", "升", "ml", "mL", "ML", "L", "kg", "KG", "g", "G")
    private val spoonUnits = setOf("勺", "大勺", "小勺", "茶匙", "汤匙", "匙")
    private val sizeUnits = setOf("厘米", "cm", "寸", "毫米", "mm", "米", "米粒")
    private val vagueRegex = Regex("适量|少许|少量|若干|按需|随意|足量|数个|数粒|一大把|一小把|按口味")
    private val fractionRegex = Regex("^(\\d+)\\s*/\\s*(\\d+)(\\s*)(.*)$")
    private val amountRegex = Regex("^(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+)(\\s*)(.*)$")

    private fun roundHalfUp(v: Double): Double = floor(v + 0.5)

    fun cnToNumber(text: String): Double? {
        if (text.isEmpty()) return null
        if (text[0].isDigit()) return text.toDoubleOrNull()
        if (text == "半") return 0.5
        if (text == "十") return 10.0
        if (text.contains("十")) {
            val parts = text.split("十")
            val head = if (parts.firstOrNull().isNullOrEmpty()) null else cnDigits[parts[0][0]]
            val tail = if (parts.size > 1 && parts[1].isNotEmpty()) cnDigits[parts[1][0]] else null
            if (head == null && tail == null) return null
            return ((head ?: 1) * 10 + (tail ?: 0)).toDouble()
        }
        var total = 0
        for (ch in text) {
            val d = cnDigits[ch] ?: return null
            total = total * 10 + d
        }
        return total.toDouble()
    }

    fun parseServings(text: String): Pair<Double, String>? {
        val source = text.trim()
        if (source.isEmpty()) return null
        if (source.any { it in "-~～至到" }) return null
        val match = Regex("(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+)\\s*(?:人份|人食|人量|人)").find(source) ?: return null
        val number = match.groupValues[1]
        val value = cnToNumber(number) ?: return null
        if (value <= 0) return null
        return value to source
    }

    private data class ParsedAmount(val value: Double, val unit: String, val spacing: String, val size: Boolean)

    private fun parseAmount(text: String): ParsedAmount? {
        val source = text.trim()
        if (source.isEmpty()) return null
        if (source.startsWith("半")) {
            val unit = source.drop(1).trim()
            if (unit.isEmpty() || vagueRegex.containsMatchIn(source)) return null
            return ParsedAmount(0.5, unit, " $unit", sizeUnits.contains(unit))
        }
        if (vagueRegex.containsMatchIn(source)) return null
        val fm = fractionRegex.find(source)
        if (fm != null) {
            val top = fm.groupValues[1].toDoubleOrNull()
            val bottom = fm.groupValues[2].toDoubleOrNull()
            if (top == null || bottom == null || bottom == 0.0) return null
            val unit = fm.groupValues[4].trim()
            if (unit.isEmpty()) return null
            val gap = fm.groupValues[3]
            return ParsedAmount(top / bottom, unit, gap + unit, sizeUnits.contains(unit))
        }
        val m = amountRegex.find(source) ?: return null
        val numberText = m.groupValues[1]
        val gap = m.groupValues[2]
        var unit = m.groupValues[3].trim()
        var value = cnToNumber(numberText) ?: return null
        val spacing = gap + unit
        if (numberText == "两" && countUnits.contains(unit)) value = 2.0
        else if (numberText == "两" && unit.isEmpty()) return null
        if (unit.isEmpty()) return null
        return ParsedAmount(value, unit, spacing, sizeUnits.contains(unit))
    }

    private data class Rounded(val value: Double, val rounded: Boolean)

    private fun roundFor(value: Double, unit: String): Rounded {
        if (countUnits.contains(unit)) {
            val r = max(1.0, roundHalfUp(value))
            return Rounded(r, r != value)
        }
        if (spoonUnits.contains(unit)) {
            val r = max(0.5, roundHalfUp(value * 2) / 2)
            return Rounded(r, abs(r - value) > 1e-9)
        }
        if (weightUnits.contains(unit)) {
            val step = if (value < 20) 1.0 else if (value < 100) 5.0 else 10.0
            val r = max(step, roundHalfUp(value / step) * step)
            return Rounded(r, abs(r - value) > 1e-9)
        }
        return Rounded(value, false)
    }

    private fun formatNumber(value: Double): String {
        if (abs(value - roundHalfUp(value)) < 1e-9) return roundHalfUp(value).toInt().toString()
        val s = String.format(Locale.US, "%.4f", value).trimEnd('0').trimEnd('.')
        return s
    }

    fun scaleAmount(amount: String, ratio: Double): Triple<String, Boolean, String> {
        val original = amount.trim()
        if (original.isEmpty()) return Triple(original, false, "")
        if (abs(ratio - 1) < 1e-9) return Triple(original, false, "")
        if (vagueRegex.containsMatchIn(original)) return Triple(original, false, "按口味加")
        val parsed = parseAmount(original) ?: return Triple(original, false, "按口味加")
        if (parsed.size) return Triple(original, false, "按口味加")
        val raw = parsed.value * ratio
        val rounded = roundFor(raw, parsed.unit)
        val prefix = if (rounded.rounded) "约 " else ""
        val text = (prefix + formatNumber(rounded.value) + if (parsed.spacing.isEmpty()) parsed.unit else parsed.spacing).trim()
        return Triple(text, text != original, "")
    }

    fun scaleRecipe(ingredients: List<Ingredient>, servings: String, targetServings: Double): ScaledRecipe? {
        val base = parseServings(servings) ?: return null
        if (targetServings <= 0) return null
        val ratio = targetServings / base.first
        val scaled = ingredients.map { item ->
            val r = scaleAmount(item.amount, ratio)
            ScaledIngredient(item.name, r.first, r.third, r.second)
        }
        val vague = scaled.filter { it.note == "按口味加" }.map { it.name }
        return ScaledRecipe(base.first, targetServings, ratio, scaled, vague)
    }
}

// ── 步骤里的时间（由 iOS Core/Duration.swift 对齐移植）────────────

object StepDuration {
    data class Found(val seconds: Double, val raw: String, val index: Int)

    private val digits = mapOf(
        '零' to 0, '〇' to 0, '一' to 1, '二' to 2, '两' to 2, '三' to 3, '四' to 4,
        '五' to 5, '六' to 6, '七' to 7, '八' to 8, '九' to 9
    )
    private val unitSeconds = listOf("小时" to 3600.0, "分钟" to 60.0, "分" to 60.0, "秒" to 1.0, "天" to 86400.0)
    private val regex = Regex("(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十半]+)\\s*(小时|分钟|分|秒|天)(钟)?")
    private val betweenRegex = Regex("^[\\s和又、]*(?:再)?$")

    fun cnToNumber(text: String): Double? {
        if (text.isEmpty()) return null
        if (text[0].isDigit()) return text.toDoubleOrNull()
        if (text == "半") return 0.5
        if (text == "十") return 10.0
        if (text.contains("十")) {
            val parts = text.split("十")
            val head = if (parts.firstOrNull().isNullOrEmpty()) null else digits[parts[0][0]]
            val tail = if (parts.size > 1 && parts[1].isNotEmpty()) digits[parts[1][0]] else null
            if (head == null && tail == null) return null
            return ((head ?: 1) * 10 + (tail ?: 0)).toDouble()
        }
        var total = 0
        for (ch in text) {
            val d = digits[ch] ?: return null
            total = total * 10 + d
        }
        return total.toDouble()
    }

    fun first(text: String): Pair<Double, String>? {
        if (text.isEmpty()) return null
        val found = mutableListOf<Found>()
        for (m in regex.findAll(text)) {
            val number = cnToNumber(m.groupValues[1]) ?: continue
            if (number <= 0) continue
            val unit = m.groupValues[2]
            val sec = number * (unitSeconds.firstOrNull { it.first == unit }?.second ?: 1.0)
            found.add(Found(sec, m.value.trim(), m.range.first))
        }
        if (found.isEmpty()) return null
        val merged = mutableListOf<Found>()
        var i = 0
        while (i < found.size) {
            val item = found[i]
            if (i + 1 < found.size) {
                val next = found[i + 1]
                val start = item.index + item.raw.length
                val end = next.index
                if (end >= start) {
                    val between = text.substring(start, end)
                    if (betweenRegex.matches(between) && item.seconds >= 3600 && next.seconds < 3600) {
                        merged.add(Found(item.seconds + next.seconds, item.raw + next.raw, item.index))
                        i += 2
                        continue
                    }
                }
            }
            merged.add(item)
            i += 1
        }
        val f = merged.first()
        return f.seconds to f.raw
    }

    fun formatClock(remaining: Double): String {
        val total = max(0, ceil(remaining).toInt())
        val minutes = total / 60
        val seconds = total % 60
        return String.format(Locale.US, "%02d:%02d", minutes, seconds)
    }
}

// ── 食材替代（由 iOS Core/SubstituteData.swift 对齐移植）──────────

data class SubstituteRule(val id: String, val from: List<String>, val to: String, val ratio: String, val kind: String, val note: String)
data class SubstituteSuggestion(val id: String, val from: String, val to: String, val ratio: String, val kind: String, val note: String)

object Substitutes {
    val rules: List<SubstituteRule> = listOf(
    SubstituteRule("liaojiu-huangjiu", listOf("料酒", "烹饪酒", "绍酒"), "黄酒", "1:1", "direct", "黄酒自带一点甜味，代替料酒不用另外加糖。"),
    SubstituteRule("liaojiu-mijiu", listOf("料酒", "烹饪酒", "绍酒"), "米酒", "1:1", "direct", "米酒甜度更高，用量比料酒少一点更合适。"),
    SubstituteRule("liaojiu-baijiu", listOf("料酒", "烹饪酒", "绍酒"), "高度白酒", "减半", "adjust", "用高度白酒时用量减半，再补半勺糖，甜味能压住酒味。"),
    SubstituteRule("huangjiu-mijiu", listOf("黄酒", "绍兴酒"), "米酒", "1:1", "direct", "米酒比黄酒甜，炒菜时味道更柔和。"),
    SubstituteRule("shengchou-jiangyou", listOf("生抽", "淡口酱油", "调味酱油"), "普通酱油", "1:1", "adjust", "酱油比生抽咸、也没有甜味，补半勺糖就能接近生抽。"),
    SubstituteRule("shengchou-laochou", listOf("生抽", "淡口酱油", "调味酱油"), "老抽", "减半", "adjust", "老抽上色重，用量减半，再加一点糖和温水调开。"),
    SubstituteRule("laochou-shengchou", listOf("老抽", "红酱油", "浓酱油"), "生抽", "1:1", "adjust", "用生抽代替老抽，再加半勺糖和一点老抽调色。"),
    SubstituteRule("laochou-jiangyou", listOf("老抽", "红酱油", "浓酱油"), "普通酱油", "1:1", "adjust", "普通酱油颜色浅，着色不够时最后再滴一滴老抽。"),
    SubstituteRule("jiangyou-shengchou", listOf("酱油", "普通酱油", "黄豆酱油"), "生抽", "1:1", "direct", "生抽就是咸鲜口味的酱油，直接换即可。"),
    SubstituteRule("zhengyangyu-shengchou", listOf("蒸鱼豉油", "蒸鱼酱油"), "生抽", "1:1", "adjust", "蒸鱼豉油偏甜，用生抽加半勺糖，再兑两勺温水。"),
    SubstituteRule("haoyou-jiangyou", listOf("蚝油", "耗油"), "酱油", "1:1", "adjust", "蚝油≈酱油+糖+淀粉，兑一点水淀粉勾薄芡就接近了。"),
    SubstituteRule("yulu-jiangyou", listOf("鱼露", "鱼酱油"), "生抽", "1:1", "adjust", "鱼露比生抽腥，用生抽加半勺糖，量减一点。"),
    SubstituteRule("ganlajiao-fen", listOf("干辣椒", "辣椒干", "朝天椒"), "辣椒粉", "减半", "direct", "辣椒粉出味更快，用量减半，别一上来就放多。"),
    SubstituteRule("lajiao-you", listOf("辣椒油", "红油"), "辣酱", "1:1", "direct", "用辣酱代替辣椒油，咸度和香度都更足。"),
    SubstituteRule("doubanjiang-tianmianjiang", listOf("豆瓣酱", "郫县豆瓣", "辣豆瓣"), "甜面酱", "1:1", "adjust", "甜面酱偏甜，豆瓣酱的辣味补不回来，少放点糖。"),
    SubstituteRule("tianmianjiang-doubanjiang", listOf("甜面酱", "甜辣酱"), "豆瓣酱", "1:1", "adjust", "豆瓣酱咸辣，甜味要另外补，加半勺糖。"),
    SubstituteRule("huangdoujiang-tianmianjiang", listOf("黄豆酱", "大豆酱"), "甜面酱", "1:1", "direct", "两种都是发酵酱，甜面酱更甜一些。"),
    SubstituteRule("fanqiejiang-fanqie", listOf("番茄酱", "番茄沙司"), "番茄", "适量", "adjust", "两个番茄去皮炒成泥代替，酸甜味更自然。"),
    SubstituteRule("ji精-yan", listOf("鸡精", "鸡粉", "味精"), "盐", "减半", "direct", "只求咸味就用盐，用量减半——鸡精的盐分不低。"),
    SubstituteRule("cu-xiangcu", listOf("米醋", "陈醋", "香醋", "白醋", "食醋"), "柠檬汁", "1:1", "adjust", "柠檬汁酸得更尖，加一点点就够，多了会发苦。"),
    SubstituteRule("cu-jiangyou", listOf("米醋", "陈醋", "香醋", "白醋", "食醋"), "生抽", "1:1", "adjust", "实在没醋就用生抽，咸鲜味能顶一部分酸。"),
    SubstituteRule("baitang-bingtang", listOf("白糖", "白砂糖", "细砂糖"), "冰糖", "1:1", "direct", "冰糖甜度略低，炖煮时更不容易返苦。"),
    SubstituteRule("bingtang-baitang", listOf("冰糖", "黄冰糖", "白冰糖"), "白糖", "1:1", "direct", "冰糖可以完全用白糖替。"),
    SubstituteRule("baitang-hongtang", listOf("白糖", "白砂糖", "细砂糖"), "红糖", "1:1", "adjust", "红糖有焦香，甜味更沉，用量按口味减一点。"),
    SubstituteRule("hongtang-baitang", listOf("红糖", "黑糖"), "白糖", "1:1", "direct", "红糖可以换成白糖，只是少了焦香。"),
    SubstituteRule("baitang-fengmi", listOf("白糖", "白砂糖", "细砂糖"), "蜂蜜", "减半", "adjust", "蜂蜜甜度更高，用量减半；高温下锅前才放。"),
    SubstituteRule("jiang-jiangfen", listOf("生姜", "姜", "姜片", "姜块"), "姜粉", "减半", "direct", "姜粉出味快但没姜的清香，用量减半。"),
    SubstituteRule("suan-suanfen", listOf("大蒜", "蒜", "蒜瓣", "蒜头"), "蒜粉", "减半", "direct", "蒜粉香但不出辣味，用量减半。"),
    SubstituteRule("huajiao-fen", listOf("花椒", "花椒粒"), "花椒粉", "1:1", "direct", "花椒粉出味更快，抓一小撮就行。"),
    SubstituteRule("bajiao-huajiao", listOf("八角", "大料", "茴香"), "花椒", "减半", "adjust", "花椒香气不一样，用量减半，别放多抢味。"),
    SubstituteRule("guipi-xiangye", listOf("桂皮", "肉桂"), "香叶", "减半", "direct", "一片香叶的香气约等于半小段桂皮，用量减半。"),
    SubstituteRule("xiangye-omit", listOf("香叶", "月桂叶"), "不放", "—", "omit", "香叶只是增香，去掉影响不大，炖肉时可以不放。"),
    SubstituteRule("wuxiangfen-shisansan", listOf("五香粉", "五香粉料"), "十三香", "1:1", "direct", "十三香味道更杂一点，用量一样。"),
    SubstituteRule("baihuafen-heihuafen", listOf("白胡椒粉", "白胡椒"), "黑胡椒粉", "减半", "adjust", "黑胡椒更冲，用量减半。"),
    SubstituteRule("kailifen-fen", listOf("咖喱块", "咖喱砖"), "咖喱粉", "1:1", "adjust", "咖喱粉要自己炒香再加水，比咖喱块味道更足。"),
    SubstituteRule("shengfen-yuanfen", listOf("生粉", "淀粉", "土豆淀粉", "红薯淀粉"), "玉米淀粉", "1:1", "direct", "各种淀粉勾芡效果接近，比例不用改。"),
    SubstituteRule("yuanfen-shengfen", listOf("玉米淀粉"), "生粉", "1:1", "direct", "生粉就是玉米淀粉，一样的东西。"),
    SubstituteRule("dianfen-shui", listOf("淀粉水", "水淀粉", "粉芡"), "现调淀粉水", "1勺粉+3勺水", "direct", "一勺淀粉兑三勺水，现调就行，别一次倒太多。"),
    SubstituteRule("dianniuru-niunai", listOf("淡奶油", "稀奶油"), "牛奶", "1:1", "adjust", "牛奶没有奶油那么浓稠，加一小块黄油增加顺滑度。"),
    SubstituteRule("shalajiang-danjiang", listOf("沙拉酱", "沙拉油"), "蛋黄酱", "1:1", "direct", "沙拉酱和蛋黄酱味道接近，直接换即可。"),
    SubstituteRule("danjiang-meinaizhi", listOf("蛋黄酱"), "美乃滋", "1:1", "direct", "美乃滋就是蛋黄酱，甜度和口感几乎一样。"),
    SubstituteRule("doufu-neijudoufu", listOf("豆腐", "南豆腐", "嫩豆腐"), "内酯豆腐", "1:1", "direct", "内酯豆腐更嫩，适合做羹汤。")
    )

    private val vaguePattern = Regex("(适量|少许|若干|随意|按口味)")
    private val bracketPattern = Regex("[（(][^）)]*[）)]")
    private val spacePattern = Regex("\\s+")

    fun normalize(name: String): String {
        var text = name.trim()
        if (text.isEmpty()) return ""
        text = bracketPattern.replace(text, "")
        text = vaguePattern.replace(text, "")
        text = spacePattern.replace(text, "")
        return text.trim()
    }

    private fun aliasHit(name: String, alias: String): Boolean {
        if (name.isEmpty() || alias.isEmpty()) return false
        if (name == alias) return true
        return name.contains(alias) && name.length - alias.length <= 4
    }

    private fun bestAliasLength(name: String, rule: SubstituteRule): Int {
        var best = 0
        for (alias in rule.from) if (aliasHit(name, alias)) best = max(best, alias.length)
        return best
    }

    fun find(name: String): List<SubstituteSuggestion> {
        val key = normalize(name)
        if (key.isEmpty()) return emptyList()
        val hits = mutableListOf<Pair<SubstituteRule, Int>>()
        var longest = 0
        for (rule in rules) {
            val length = bestAliasLength(key, rule)
            if (length == 0) continue
            hits.add(rule to length)
            longest = max(longest, length)
        }
        val out = mutableListOf<SubstituteSuggestion>()
        val seen = mutableSetOf<String>()
        for ((rule, length) in hits) {
            if (length != longest) continue
            val dedupe = rule.to + "|" + rule.kind
            if (seen.contains(dedupe)) continue
            seen.add(dedupe)
            out.add(SubstituteSuggestion(rule.id, rule.from.firstOrNull() ?: "", rule.to, rule.ratio, rule.kind, rule.note))
        }
        return out
    }
}
