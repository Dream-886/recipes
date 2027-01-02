package cloud.aiyz.zhuoji.nativeapp.data

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

object AuthStore {
    // 对应 iOS 里登录/注册后不随页面销毁的 Task { await auth.adopt(...) }。
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    var ready by mutableStateOf(false)
    var user by mutableStateOf<ApiUser?>(null)
    var stats by mutableStateOf<UserStats?>(null)
    var regMode by mutableStateOf("open")
    var nativeSkin by mutableStateOf("paper")
    var shareStyle by mutableStateOf("j")
    var unread by mutableStateOf(0)
    var updateInfo by mutableStateOf<AppUpdateInfo?>(null)
    var showUpdate by mutableStateOf(false)
    var updateForced by mutableStateOf(false)
    var updateAlert by mutableStateOf<String?>(null)
    var appVersion by mutableStateOf("0")
    private lateinit var prefs: SharedPreferences
    private var started = false

    fun init(ctx: Context) {
        if (::prefs.isInitialized) return
        prefs = ctx.applicationContext.getSharedPreferences("zhuoji_native", Context.MODE_PRIVATE)
        Api.tokenProvider = { prefs.getString("token", null) }
        Api.hostProvider = { prefs.getString("apiHost", null) }
        Api.hostSaver = { host -> prefs.edit().putString("apiHost", host).apply() }
        nativeSkin = prefs.getString("nativeSkin", "paper") ?: "paper"
        shareStyle = prefs.getString("shareStyle", "j") ?: "j"
        appVersion = try {
            @Suppress("DEPRECATION")
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0"
        } catch (_: Exception) { "0" }
    }

    fun token(): String? = if (::prefs.isInitialized) prefs.getString("token", null) else null
    private fun setToken(t: String?) {
        if (!::prefs.isInitialized) return
        prefs.edit().apply { if (t == null) remove("token") else putString("token", t) }.apply()
    }

    suspend fun bootstrap() {
        if (started) return
        started = true
        // 三个互不依赖的请求并行发，启动少等两轮网络往返；皮肤有本地缓存兜底，读不到也不卡启动。
        kotlinx.coroutines.coroutineScope {
            val modeJob = launch {
                try {
                    val mode = Api.get("/api/auth/mode")
                    regMode = mode.s("mode").ifEmpty { "open" }
                } catch (_: Exception) {}
            }
            val skinJob = launch { reloadSkin() }
            val meJob = if (!token().isNullOrEmpty()) launch { refreshMe() } else null
            modeJob.join()
            meJob?.join()
            skinJob.join()
        }
        ready = true
    }

    suspend fun refreshMe() {
        try {
            val res = Api.get("/api/auth/me")
            user = parseUser(res.optJSONObject("user"))
            stats = parseStats(res.optJSONObject("stats"))
        } catch (e: ApiException) {
            if (e.status == 401) { setToken(null); user = null; stats = null }
        } catch (_: Exception) {}
    }

    suspend fun refreshUnread() {
        if (token().isNullOrEmpty()) { unread = 0; return }
        try {
            val res = Api.get("/api/notifications/count")
            unread = maxOf(0, res.i("unread"))
        } catch (_: Exception) {}
    }

    fun compareVersion(a: String, b: String): Int {
        val pa = a.split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val x = pa.getOrElse(i) { 0 }
            val y = pb.getOrElse(i) { 0 }
            if (x != y) return if (x > y) 1 else -1
        }
        return 0
    }

    suspend fun checkUpdate(manual: Boolean = false) {
        val info = try {
            parseAppUpdate(Api.get("/api/app/update", 8))
        } catch (_: Exception) {
            if (manual) updateAlert = "检查更新失败，稍后再试"
            return
        }
        val current = appVersion
        val newer = compareVersion(info.latest, current) > 0
        val belowMin = info.min.isNotBlank() && compareVersion(current, info.min) < 0
        val forced = info.force || belowMin
        if (newer || forced) {
            updateInfo = info
            updateForced = forced
            showUpdate = true
        } else if (manual) {
            updateAlert = "已是最新版本（v$current）"
        }
    }

    suspend fun login(username: String, password: String) {
        val body = JSONObject().put("username", username.trim()).put("password", password)
        val res = Api.post("/api/auth/login", body)
        adoptFrom(res)
    }

    suspend fun register(username: String, password: String, nick: String, code: String): JSONObject {
        val body = JSONObject().put("username", username.trim()).put("password", password)
        if (nick.trim().isNotEmpty()) body.put("nick", nick.trim())
        if (code.trim().isNotEmpty()) body.put("code", code.trim())
        return Api.post("/api/auth/register", body)
    }

    suspend fun recover(username: String, code: String, password: String): JSONObject {
        val body = JSONObject().put("username", username.trim()).put("code", code.trim()).put("password", password)
        return Api.post("/api/auth/recover", body)
    }

    /// 和 iOS AuthStore.adopt 完全一致：先存 token / user，再刷新 /me（含 stats）和皮肤。
    /// 调用方统一用 appScope 启动，页面销毁不会把后续请求取消掉。
    suspend fun adoptFrom(res: JSONObject) {
        setToken(res.s("token"))
        user = parseUser(res.optJSONObject("user"))
        refreshMe()
        reloadSkin()
    }

    fun adoptAsync(res: JSONObject) {
        appScope.launch { adoptFrom(res) }
    }

    suspend fun logout() {
        try { Api.postEmpty("/api/auth/logout") } catch (_: Exception) {}
        setToken(null); user = null; stats = null; unread = 0
    }

    suspend fun phoneSendCode(phone: String, purpose: String) { Api.phoneSendCode(phone, purpose) }

    suspend fun phoneLogin(phone: String, code: String, invite: String = "") {
        val res = Api.phoneLogin(phone, code, invite)
        adoptFrom(res)
    }

    suspend fun phoneBind(phone: String, code: String) {
        Api.phoneBind(phone, code)
        refreshMe()
    }

    suspend fun deleteAccount() {
        Api.deleteAccount()
        setToken(null); user = null; stats = null
    }

    suspend fun loadPoints(): List<PointsEntry> {
        return try { Api.get("/api/auth/points").arr("list").objs().map(::parsePoints) } catch (_: Exception) { emptyList() }
    }

    fun applyNativeSkin(id: String) {
        nativeSkin = id
        if (::prefs.isInitialized) prefs.edit().putString("nativeSkin", id).apply()
    }

    suspend fun reloadSkin() {
        for (attempt in 0 until 3) {
            try {
                val sk = Api.get("/api/skin")
                val n = sk.sn("nativeSkin")
                if (!n.isNullOrEmpty()) applyNativeSkin(n)
                sk.sn("shareStyle")?.takeIf { it.isNotEmpty() }?.let {
                    shareStyle = it
                    if (::prefs.isInitialized) prefs.edit().putString("shareStyle", it).apply()
                }
                return
            } catch (_: Exception) {
                if (attempt < 2) kotlinx.coroutines.delay(400)
            }
        }
    }
}

// 本地把粘贴文字整理成菜谱草稿
object PasteParser {
    private val ingHeaders = setOf("食材", "原料", "原材料", "材料", "用料", "配料", "调料", "调味料", "调味品", "辅料", "主料", "所需材料", "所需食材", "配料表", "主要食材")
    private val stepHeaders = setOf("步骤", "做法", "制作", "制作方法", "制作步骤", "制作工艺", "烹饪步骤", "操作方法", "工序", "流程")
    private val noteHeaders = setOf("小贴士", "小提示", "提示", "注意", "注意事项", "备注", "诀窍", "秘诀")
    private val amountRegex = Regex("^(.+?)[\\s,，]+((?:\\d+(?:\\.\\d+)?(?:\\s*[/／]\\s*\\d+)?(?:\\s*[-~～至]\\s*\\d+(?:\\.\\d+)?)?\\s*(?:克|千克|公斤|斤|两|毫升|升|ml|mL|ML|g|kg|KG|个|只|根|片|瓣|颗|粒|勺|大勺|小勺|茶匙|汤匙|匙|杯|碗|把|条|张|块|袋|包|盒|瓶|滴|撮|段|朵|支|枚|寸|厘米|人份)?)|适量|少许|少量|若干|按需|随意|半[个勺碗杯]|足量|数个|数粒|\\d+\\s*[a-zA-Z]{1,3})$")
    private fun headerKind(line: String): Pair<String, String>? {
        val t = line.trim()
        if (t.isEmpty()) return null
        for (sep in listOf(":", "：", "，", ",", "、")) {
            val idx = t.indexOf(sep)
            if (idx > 0) {
                val head = t.substring(0, idx).trim('【', '】', '[', ']', ' ')
                val tail = t.substring(idx + 1).trim()
                when (head) {
                    in ingHeaders -> return "ingredient" to tail
                    in stepHeaders -> return "step" to tail
                    in noteHeaders -> return "note" to tail
                }
            }
        }
        val bare = t.trim('【', '】', '[', ']', ' ')
        return when (bare) {
            in ingHeaders -> "ingredient" to ""
            in stepHeaders -> "step" to ""
            in noteHeaders -> "note" to ""
            else -> null
        }
    }
    private fun parseIng(raw: String): Ingredient? {
        val t = raw.trim().replace(Regex("^[·•●○◆◇▪▫■□▲△▼▽※#*>\\-\\s]+"), "")
        if (t.isEmpty()) return null
        val m = amountRegex.find(t)
        return if (m != null) Ingredient(m.groupValues[1].trim(), m.groupValues[2].trim()) else Ingredient(t, "")
    }
    private fun cleanStep(raw: String): String =
        raw.trim().replace(Regex("^[\\s①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳·•●○◆◇▪▫■□▲△▼▽※#*>\\-]+"), "")
            .replace(Regex("^\\d+\\s*[.、．)）:：]\\s*"), "")
            .replace(Regex("^(第[一二三四五六七八九十\\d]+步)[:：\\s]*"), "").trim()
    fun parse(raw: String): RecipeDraft {
        val lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        var title = ""; var servings = ""; var tagList = mutableListOf<String>()
        val ings = mutableListOf<Ingredient>(); val steps = mutableListOf<String>(); val notes = mutableListOf<String>()
        var section = ""
        for ((index, rawLine) in lines.withIndex()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            val header = headerKind(line)
            if (header != null) {
                section = header.first
                val rest = header.second
                if (rest.isNotEmpty()) {
                    when (section) {
                        "ingredient" -> parseIng(rest)?.let { ings.add(it) }
                        "step" -> cleanStep(rest).takeIf { it.isNotEmpty() }?.let { steps.add(it) }
                        "note" -> notes.add(rest)
                    }
                }
                continue
            }
            if (section.isEmpty() && title.isEmpty() && index < 4 && (!line.contains(" ") || line.length < 30)) {
                title = line.replace(Regex("[（(]\\s*[^）)]*人份?[^）)]*[）)]"), "").trim()
                Regex("\\d+\\s*人份?").find(line)?.let { servings = it.value }
                continue
            }
            when (section) {
                "ingredient" -> parseIng(line)?.takeIf { it.name.isNotEmpty() }?.let { ings.add(it) }
                "step" -> cleanStep(line).takeIf { it.isNotEmpty() }?.let { steps.add(it) }
                "note" -> notes.add(line)
                else -> {
                    if (Regex("^\\s*\\d+\\s*[.、．)）]").containsMatchIn(line)) cleanStep(line).takeIf { it.isNotEmpty() }?.let { steps.add(it) }
                    else if (line.contains("：") || line.contains(":")) parseIng(line)?.let { ings.add(it) }
                    else { val ing = parseIng(line); if (ing != null && ing.amount.isNotEmpty()) ings.add(ing) else notes.add(line) }
                }
            }
        }
        if (ings.isEmpty() && steps.isEmpty() && notes.isEmpty() && title.isEmpty()) {
            title = raw.trim().take(40)
        }
        return RecipeDraft(
            title = title.ifEmpty { "未命名菜谱" }, servings = servings, time = "",
            ingredients = ings, steps = steps, notes = notes.joinToString("\n")
        )
    }
}

data class ChangelogEntry(val version: String, val time: String, val items: List<String>)
val CHANGELOG = listOf(
    ChangelogEntry("2.0.18", "2027-01-03", listOf(
        "管理员设置「概览」不再显示豆包额度与复核模型额度卡片。",
        "「AI 与额度」把主模型（Pro）和复核模型（Lite）集中到「豆包额度」一栏，分别显示模型名、已用额度和花费；账户余额与欠费实时取自火山引擎。"
    )),
    ChangelogEntry("2.0.17", "2027-01-03", listOf(
        "广场菜品分类的「汤羹」改为「上什」，原有汤羹菜谱已同步归到上什分类。",
        "广场现在也会显示自己发布的菜谱，不再只显示别人添加的菜。",
        "官方菜谱库新增一批炳胜标准菜谱，覆盖热菜、凉菜、面点、甜点、上什、酱料、半成品等分类。"
    )),
    ChangelogEntry("2.0.16", "2027-01-01", listOf(
        "修复纯酱汁、调料类菜谱保存后总有一项被自动改成「原料」的问题。",
        "现在可以保存没有「原料」的配方，系统只给未分组食材自动归类，不再改动你选好的分组。"
    )),
    ChangelogEntry("2.0.15", "2026-12-31", listOf(
        "管理员后台「AI 与额度」实时显示火山引擎余额与欠费提示，欠费时醒目提醒充值。",
        "豆包 Pro / Lite 及 Seedream 配图模型均显示已用 token（或张数）与估算花费；免费额度用完的模型按量显示花费。",
        "管理员 AI 额度页每 15 秒自动刷新一次，也可手动点刷新。"
    )),
    ChangelogEntry("2.0.14", "2026-12-31", listOf(
        "编辑菜谱时食材改为「原料 / 辅料 / 调料」三张可折叠分组卡片。",
        "点组标题可收起或展开；点组标题右侧 + 直接往该组添加食材；点行尾 ··· 可把食材移到其他组。",
        "食材按当前所在分组保存，去掉了每行左侧的胶囊切换按钮。"
    )),
    ChangelogEntry("2.0.13", "2026-12-30", listOf(
        "详情页食材按「原料 / 辅料 / 调料」分组展示，每组显示数量。",
        "新建、编辑菜谱时每样食材可点击分组标签在 原料 / 辅料 / 调料 之间切换，未手动选择时自动归类。",
        "现有菜谱的食材已全部按规则自动归好组。"
    )),
    ChangelogEntry("2.0.12", "2026-12-30", listOf(
        "修复「酱料半成品」分类里切换全部/酱料/半成品时列表不刷新的问题。",
        "广场点进分类后隐藏顶部大标题和底栏，界面与 iOS 端保持一致。"
    )),
    ChangelogEntry("2.0.11", "2026-12-30", listOf(
        "广场改版：移除本周热榜，原位置放两排菜品分类（热菜、凉菜、面点、小吃、甜点、西餐、汤羹、饮品、酱料半成品），点进分类直接看该分类菜谱。",
        "全库菜谱标签统一改为分类标签；新建/编辑菜谱只能从统一分类里选择，AI 识别、反推和解析的菜谱会自动判断并选好分类标签。",
        "「酱料半成品」分类内可切换查看全部、酱料或半成品。"
    )),
    ChangelogEntry("2.0.10", "2026-12-23", listOf(
        "修复广场轮播图启用/停用开关不生效：主 App 自动刷新后台轮播配置，无需重启。",
        "修复删除轮播图时可能出现的异常。"
    )),
    ChangelogEntry("2.0.9", "2026-12-23", listOf(
        "彻底修复管理员后台与主 App 按钮只有文字可点的问题：点击整块按钮都能生效。"
    )),
    ChangelogEntry("2.0.8", "2026-12-23", listOf(
        "修复管理员后台按钮只有点到文字才生效的问题，按钮整块区域都可以点击。",
        "管理员后台的操作成功提示统一改成吐司提示。"
    )),
    ChangelogEntry("2.0.7", "2026-12-23", listOf(
        "管理员在后台可把公告或广场活动推送给所有用户，全员都会在通知中心收到消息。",
        "举报回复只发给举报人，意见反馈回复只发给反馈提交人。",
        "点赞、关注、活动推送、公告推送都会进入通知中心；未读徽标与通知列表自动刷新，无需手动下拉。"
    )),
    ChangelogEntry("2.0.6", "2026-12-23", listOf(
        "他人主页的操作收进右上角三个点菜单：举报该用户、拉黑作者、分享主页；举报可填写原因直接提交管理员后台。",
        "广场轮播点击后改为打开活动介绍页，不再跳转到菜谱或外部链接；管理员后台轮播图支持拍照或从相册选择上传封面。",
        "管理员后台把「广场轮播」和「版本更新」拆成独立子页；举报和意见反馈可点开处理并直接回复用户。",
        "强制更新只对 Android 生效。"
    )),
    ChangelogEntry("2.0.5", "2026-12-23", listOf(
        "管理员后台新增广场轮播图管理与版本更新/强制更新配置。",
        "广场轮播改为后台配置内容，点击不再自动跳到别人的菜谱，可配置图片与跳转链接。",
        "个人主页积分移入积分进度条，点击进度条查看积分明细。",
        "点赞和关注会立即通知对方；广场热榜、点赞数、关注状态自动刷新，无需手动下拉。"
    )),
    ChangelogEntry("2.0.4", "2026-12-23", listOf(
        "菜谱详情页新增作者卡片：显示作者头像、昵称、用户名与等级，右侧可直接关注/取消关注。",
        "点击作者卡片可进入对方主页，查看 TA 的菜谱与粉丝/关注列表。"
    )),
    ChangelogEntry("2.0.3", "2026-12-23", listOf(
        "我的菜谱和广场顶部新增通知铃铛与未读徽标（红点数字，>99 显示 99+，0 隐藏），两页共用未读数，点铃铛进入通知页。",
        "广场新增活动轮播与本周热榜；热榜按菜谱获赞排序，显示完整榜单，可点作者进入他人主页。",
        "个人主页改版：显示菜谱、获赞、粉丝、关注四格统计；点击粉丝/关注可查看人员列表，并可进入对方主页关注或取消关注。",
        "个人主页新增积分卡片与「编辑资料」入口；菜单移除「个人资料」「通知」，通知统一走顶部铃铛；新增「检查更新」。",
        "新增他人主页、粉丝/关注列表与拉黑；菜谱详情可点赞。",
        "新增普通更新提示与强制更新：启动及手动检查更新时读取服务端版本配置，普通更新可稍后，强制更新不可跳过。"
    )),
    ChangelogEntry("2.0.2", "2026-12-22", listOf(
        "启动页改为「开屏海报」：默认暖纸手记显示竖排「一餐一味 / 尽在灼记」和胶囊「手记本味 · 好好吃饭」，配陶土色手绘下划线与横向细线。",
        "后台原生风格切换为「墨夜鎏金」时，启动页自动变为黑金版：竖排「灶火不熄 / 手记常新」和胶囊「今日下厨 · 记一笔」，配金色手绘线与暖光。",
        "启动入场按节拍依次出现：竖排文字、胶囊标签、手绘下划线与底部「灼记」；系统开启减弱动态效果时直接显示最终画面。"
    )),
    ChangelogEntry("2.0.1", "2026-12-21", listOf(
        "版本号同步升级为 2.0.1，与 iOS 端版本号保持一致；本次重新构建发布。"
    )),
    ChangelogEntry("2.0.0", "2026-12-21", listOf(
        "灼记安卓正式版：应用名称统一为「灼记」，不再带「原生」「预览版」字样。",
        "去掉登录页、「我的」页和设置页底部的小字（版本号/接口说明），版本号仍可在「设置 → 关于」和「更新日志」里查看。",
        "账号、搜索、下拉刷新和各页面逻辑与 iOS 端保持同一套流程。",
        "从广场添加别人的菜谱到「我的菜谱」时，会一起保留原菜谱的照片和 AI 配图，不用再手动补图。",
        "「我的」主页新增「意见反馈」入口，提交的内容会出现在管理员设置 → 意见反馈里。",
        "安卓改用固定正式签名打包，后续版本可以直接覆盖安装（第一次从旧测试签名换过来需要先卸载一次）。"
    )),
    ChangelogEntry("1.0.14", "2026-12-21", listOf(
        "账号逻辑按 iOS 对齐：登录、注册、手机号登录、恢复码重设密码全部放进应用级作用域（对应 iOS 的 Task），页面关闭不会取消后续的 /api/auth/me 统计和皮肤刷新；注册始终弹出恢复码提示（服务端未返回时也有兜底文案），恢复码重设密码确认后会自动登录；手机号输入自动去掉空格。",
        "搜索逻辑按 iOS 对齐：从全屏搜索进入菜谱详情，返回后仍留在搜索页并保留搜索范围和结果；在详情里编辑、删除、复制、拉黑后会同时刷新搜索结果和菜谱列表；打开搜索自动聚焦输入框。",
        "下拉刷新按 iOS 对齐：我的菜谱、广场、我的、通知、管理员后台都支持下拉刷新（刷新时保留当前列表不转圈），我的页下拉会同步刷新用户信息和统计。"
    )),
    ChangelogEntry("1.0.13", "2026-12-21", listOf(
        "修复「我的」主页「我加的」和「库里的菜」一直显示 0：登录时先取回 /api/auth/me 的用户统计和皮肤，再切进主页，避免登录页销毁导致统计请求被取消；每次进入「我的」页也会后台刷新一次统计数字。"
    )),
    ChangelogEntry("1.0.12", "2026-12-20", listOf(
        "修复返回手势/返回键的转场 bug：之前返回时旧页面向左滑出并整页淡出，会透出底层页面形成重影，且返回方向与 iOS 相反；现在改为 iOS 式不透明横向滑动，进入下一页从右滑入、旧页向左让出 1/3 视差，返回时当前页向右滑出、上一页从左侧回到原位。",
        "页面切换统一 iOS 的减速缓动曲线（0.32,0.72,0,1），去掉整页淡入淡出造成的发灰重影，滑动更顺滑自然；主页面同步做轻微左移视差。"
    )),
    ChangelogEntry("1.0.11", "2026-12-20", listOf(
        "修复进设置、个人资料、菜谱详情等子页面再返回就重新加载菜谱的问题：主页面改为常驻底层，返回时列表、当前分类和滚动位置原样保留，不再转圈重载；编辑、删除、新增菜谱后仍会在后台静默刷新列表。",
        "启动提速：把启动时的注册方式、界面皮肤、登录状态三个请求改为并行发出，去掉主界面重复的皮肤请求；广场页首次点开时才渲染，减少首次加载的图片和列表开销；记住上次可用的接口线路，减少线路切换等待。"
    )),
    ChangelogEntry("1.0.10", "2026-12-20", listOf(
        "修复部分网络下一直提示超时的问题：同一个后端同时挂在 app.aiyz.cloud 和 api.aiyz.cloud 上，安卓端现在默认走 app.aiyz.cloud（和网页、安装包下载同一个域名），某条线路超时或连不上会自动切换另一条线路重试，并把成功的线路记住；AI 识别和配图不自动重试，避免重复扣额度。",
        "普通接口单次超时缩短到 10 秒，两条线路都失败时更快给出失败提示和重试按钮。"
    )),
    ChangelogEntry("1.0.9", "2026-12-20", listOf(
        "修复网络不稳定时首页一直显示「正在加载菜谱…」转圈的问题：所有接口请求增加硬超时看门狗（到点强制断开连接），超时或连不上会马上进入失败状态并显示「重试」按钮，不再无限等待。",
        "头像和菜谱封面加载失败时保留昵称首字/菜名首字占位，不再显示空白圆圈。"
    )),
    ChangelogEntry("1.0.8", "2026-12-20", listOf(
        "修复首页底部胶囊底栏和搜索圆钮被菜谱列表盖住的问题：调整绘制层级，底栏始终浮在列表之上，并提高玻璃底不透明度，列表文字不再穿透底栏。",
        "按 iOS 造型重画了分享、编辑、删除、铃铛、齿轮、个人、多人和退出登录等图标，修正扫描页抖音图文链接与粘贴文字整理的图标。"
    )),
    ChangelogEntry("1.0.7", "2026-12-20", listOf(
        "安卓原生端全部页面 UI 与图标按 iOS 原生端 1:1 对齐：重画了整套线性图标（相机、加号、搜索、分享、编辑、删除、铃铛、齿轮等），替换掉原来的 Material 实心图标。",
        "首页：推荐位、标签胶囊、菜谱卡片（时长/份量/步骤食材/作者排版与阴影）、空状态按钮、双页淡化位移切换与顺序入场动画全部对齐 iOS；底栏胶囊和搜索圆钮尺寸、玻璃材质、图标与按压动效按 iOS 重做。",
        "搜索页、详情页、我的、个人资料、积分明细、通知、黑名单、设置、更新日志、登录/找回密码、新建编辑菜谱、AI 识别各状态、管理员后台与设置子页全部按 iOS 的版式、字号、间距、圆角、卡片描边和底部弹层重排。",
        "对齐 iOS 的导航栏（chevron 返回 + 上一页标题）、确认弹层和公告/活动底部卡片式弹窗。",
        "详情页补齐 iOS 的份量换算、食材「换」替代建议、步骤时间一键计时器；个人资料改为右上角保存、头像从相册更换；管理员概览改为四格 KPI + 面板信息行与最近 7 天柱状图。",
        "我的主页点「积分」数字进入积分明细、管理员用户列表显示头像等上一轮改动继续保留。"
    )),
    ChangelogEntry("1.0.6", "2026-12-20", listOf(
        "分享菜谱长图按网页版 1:1 重做：白底排版，右上角暖纸品牌小签（灼 · 灼记／百味配方·一同共享），标题与份量耗时，食材带引导线、做法带绿色圆点序号、备注完整显示，高度随内容自适应；复制文字也与网页端保持一致。",
        "管理员后台「用户」列表显示用户头像，未设置头像时显示昵称首字；操作按钮移到头像下方一行，窄屏也能完整显示。",
        "「我的」主页删除「积分明细」菜单行，直接点三格统计里的「积分」即可进入积分明细页。"
    )),
    ChangelogEntry("1.0.5", "2026-12-20", listOf(
        "搜索页跟随当前界面皮肤：墨夜鎏金、水彩手账、X 极简黑白下搜索框、范围切换、热门标签和结果列表都使用对应配色，不再固定白底。",
        "修复重装后界面风格回到初始暖纸的问题：原生皮肤缓存到本机并在启动、登录和进入主界面时从云端重新同步，网络不稳会自动重试。",
        "菜谱详情右上角新增更多菜单：包含分享（长图预览、分享图片、保存到本地、复制文字）、编辑、删除；广场菜谱的「添加到我的菜谱」移到右上角菜单，举报和拉黑作者也一起收进菜单，底部不再显示大按钮。"
    )),
    ChangelogEntry("1.0.4", "2026-12-19", listOf(
        "登录页新增「手机号」登录/注册：手机号 + 6 位验证码，未绑定手机号的自动创建账号；个人资料页可绑定手机号。",
        "UGC 内容治理：菜谱详情新增「举报」和「拉黑作者」，设置新增「黑名单」可解除拉黑；管理员后台新增「举报」页签，可忽略举报或隐藏菜谱并通知作者。",
        "设置新增「隐私政策」「用户协议」入口，登录页底部同步展示协议链接；新增「注销账号」，输入「注销」确认后删除账号、菜谱、照片和绑定手机号。",
        "清理登录页、我的、设置页的「预览版」字样。"
    )),
    ChangelogEntry("1.0.3", "2026-12-19", listOf(
        "更新日志只保留安卓原生版本自己的记录，清理掉之前混入的 iOS 原生版本内容。"
    )),
    ChangelogEntry("1.0.2", "2026-12-19", listOf(
        "修复深色/手账皮肤背景出现巨大硬边圆盘的问题：装饰光晕改为柔和径向渐变。",
        "修复 Android 15 上内容顶到状态栏、大标题被时间信号遮挡的问题：统一留出状态栏、底部导航条和键盘安全区。",
        "修复 AI 识别完成后进入编辑器、返回上一页时页面滑动方向错误的问题。"
    )),
    ChangelogEntry("1.0.1", "2026-12-19", listOf(
        "原生安卓首个版本（Kotlin + Jetpack Compose），与 iOS 原生版功能对齐：登录注册找回、菜谱/广场/搜索、详情、编辑器、AI 识别五种入口、积分明细、通知、设置、分享页和管理员后台。",
        "四套原生皮肤：暖纸手记、墨夜鎏金、水彩手账、X 极简黑白，由管理员统一切换，与网页端互不影响。",
        "页面统一为导航左滑推入；方案 A 原生克制动效：底栏胶囊滑动、菜谱/广场方向过渡、搜索缩放展开、AI 识别三态淡入、列表错峰入场、按钮按压。"
    ))
)
