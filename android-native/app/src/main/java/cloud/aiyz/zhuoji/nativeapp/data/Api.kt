package cloud.aiyz.zhuoji.nativeapp.data

import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

// ── JSON 取值助手（兼容后端数字/布尔/字符串混用） ──────────────
fun JSONObject.s(k: String): String {
    val v = opt(k)
    return if (v == null || v == JSONObject.NULL) "" else v.toString()
}
fun JSONObject.sn(k: String): String? {
    val v = opt(k)
    return if (v == null || v == JSONObject.NULL) null else v.toString()
}
fun JSONObject.i(k: String): Int {
    val v = opt(k)
    return when (v) {
        is Number -> v.toInt()
        is Boolean -> if (v) 1 else 0
        is String -> v.toIntOrNull() ?: 0
        else -> 0
    }
}
fun JSONObject.d(k: String): Double {
    val v = opt(k)
    return when (v) {
        is Number -> v.toDouble()
        is String -> v.toDoubleOrNull() ?: 0.0
        else -> 0.0
    }
}
fun JSONObject.b(k: String): Boolean {
    val v = opt(k)
    return when (v) {
        is Boolean -> v
        is Number -> v.toInt() != 0
        is String -> v == "1" || v == "true"
        else -> false
    }
}
fun JSONObject.obj(k: String): JSONObject? {
    val v = optJSONObject(k)
    return v
}
fun JSONObject.arr(k: String): JSONArray {
    return optJSONArray(k) ?: JSONArray()
}
fun JSONArray.objs(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

// ── 数据模型 ─────────────────────────────────────────────
data class ApiUser(
    val id: String = "",
    val username: String = "",
    val nick: String = "",
    val avatar: String = "",
    val points: Int = 0,
    val admin: Boolean = false,
    val approved: Boolean = true,
    val title: String = "",
    val phone: String = "",
    val levelName: String = "新手",
    val levelFloor: Int = 0,
    val nextAt: Int? = null,
    val nextName: String? = null
) {
    val displayName: String get() = nick.ifEmpty { username.ifEmpty { "我" } }
    val initial: String get() = displayName.take(1)
}

data class UserStats(val mine: Int = 0, val total: Int = 0)

data class Ingredient(val name: String = "", val amount: String = "", val group: String = "")

data class Recipe(
    val id: String = "",
    val title: String = "未命名菜谱",
    val ingredients: List<Ingredient> = emptyList(),
    val steps: List<String> = emptyList(),
    val tags: List<String> = emptyList(),
    val notes: String = "",
    val servings: String = "",
    val time: String = "",
    val imageIds: List<String> = emptyList(),
    val aiCover: String = "",
    val createdAt: Double? = null,
    val authorId: String = "",
    val authorName: String = "",
    val fromId: String = "",
    val fromName: String = "",
    val likes: Int = 0,
    val liked: Boolean = false
) {
    val coverId: String? get() = imageIds.firstOrNull { it.isNotBlank() } ?: aiCover.ifBlank { null }
}

data class PointsEntry(val delta: Int, val reason: String, val createdAt: Double) {
    val reasonText: String get() = when (reason) {
        "register" -> "注册"
        "daily" -> "每日打开"
        "recipe", "recipe.add" -> "添加菜谱"
        "rich" -> "完整菜谱奖励"
        "admin" -> "管理员调整"
        else -> reason
    }
}

data class NoticeItem(val id: String, val kind: String = "", val title: String = "", val body: String = "", val createdAt: Double = 0.0, val seen: Int = 0)

data class SiteRecommend(
    val enabled: Boolean = false, val title: String = "", val text: String = "",
    val actionType: String = "none", val actionValue: String = "", val startAt: Double = 0.0, val endAt: Double = 0.0
)

data class SiteActivity(
    val enabled: Boolean = false, val id: String = "", val title: String = "", val text: String = "",
    val buttonText: String = "", val actionType: String = "none", val actionValue: String = "",
    val startAt: Double = 0.0, val endAt: Double = 0.0, val once: Boolean = false
)

data class CarouselSlide(
    val id: String = "",
    val enabled: Boolean = true,
    val tag: String = "",
    val title: String = "",
    val subtitle: String = "",
    val content: String = "",
    val image: String = ""
)

data class SiteConfig(
    val recommend: SiteRecommend? = null,
    val activity: SiteActivity? = null,
    val carousel: List<CarouselSlide>? = null
)

data class TitleItem(val id: String, val name: String, val adminOnly: Int = 0)

data class RecipeDraft(
    var existingId: String = "",
    var title: String = "",
    var servings: String = "",
    var time: String = "",
    var tags: MutableList<String> = mutableListOf(),
    var ingredients: MutableList<Ingredient> = mutableListOf(),
    var steps: MutableList<String> = mutableListOf(),
    var notes: String = "",
    var imageIds: MutableList<String> = mutableListOf(),
    var aiCover: String = "",
    var createdAt: Double? = null,
    var authorId: String = "",
    var authorName: String = "",
    var fromId: String = "",
    var fromName: String = "",
    var newImages: MutableList<Bitmap> = mutableListOf()
)

// ── 解析 ─────────────────────────────────────────────────
fun parseUser(o: JSONObject?): ApiUser {
    if (o == null) return ApiUser()
    return ApiUser(
        id = o.s("id"), username = o.s("username"), nick = o.s("nick"), avatar = o.s("avatar"),
        points = o.i("points"), admin = o.b("admin"), approved = if (o.has("approved")) o.b("approved") else true,
        title = o.s("title"), phone = o.s("phone"), levelName = o.s("levelName").ifEmpty { "新手" },
        levelFloor = o.i("levelFloor"),
        nextAt = if (o.has("nextAt") && !o.isNull("nextAt")) o.i("nextAt") else null,
        nextName = o.sn("nextName")
    )
}

fun parseStats(o: JSONObject?): UserStats? {
    if (o == null) return null
    return UserStats(mine = o.i("mine"), total = o.i("total"))
}

fun parseIngredient(o: JSONObject): Ingredient { val g = o.s("group"); return Ingredient(o.s("name"), o.s("amount"), if (IngredientGroup.isValid(g)) g else "") }

fun parseRecipe(o: JSONObject): Recipe = Recipe(
    id = o.s("id"),
    title = o.s("title").ifEmpty { "未命名菜谱" },
    ingredients = o.arr("ingredients").objs().map(::parseIngredient),
    steps = o.arr("steps").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() },
    tags = o.arr("tags").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() },
    notes = o.s("notes"), servings = o.s("servings"), time = o.s("time"),
    imageIds = o.arr("imageIds").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() },
    aiCover = o.s("aiCover"), createdAt = if (o.has("createdAt") && !o.isNull("createdAt")) o.d("createdAt") else null,
    authorId = o.s("authorId"), authorName = o.s("authorName"), fromId = o.s("fromId"), fromName = o.s("fromName"),
    likes = o.i("likes"), liked = o.b("liked")
)

fun parsePoints(o: JSONObject): PointsEntry = PointsEntry(o.i("delta"), o.s("reason"), o.d("created_at"))

fun parseNotice(o: JSONObject?): NoticeItem? {
    if (o == null) return null
    return NoticeItem(o.s("id"), o.s("kind"), o.s("title"), o.s("body"), o.d("created_at"), o.i("seen"))
}

fun parseTitles(res: JSONObject): List<TitleItem> = res.arr("titles").objs().map { TitleItem(it.s("id"), it.s("name"), it.i("admin_only")) }

fun parseSiteConfig(o: JSONObject?): SiteConfig? {
    if (o == null) return null
    val r = o.optJSONObject("recommend")?.let {
        SiteRecommend(it.b("enabled"), it.s("title"), it.s("text"), it.s("actionType").ifEmpty { "none" }, it.s("actionValue"), it.d("startAt"), it.d("endAt"))
    }
    val a = o.optJSONObject("activity")?.let {
        SiteActivity(it.b("enabled"), it.s("id"), it.s("title"), it.s("text"), it.s("buttonText"), it.s("actionType").ifEmpty { "none" }, it.s("actionValue"), it.d("startAt"), it.d("endAt"), it.b("once"))
    }
    val carousel = o.optJSONArray("carousel")?.let { arr ->
        arr.objs().map { item ->
            CarouselSlide(
                id = item.s("id"), enabled = item.b("enabled"), tag = item.s("tag"),
                title = item.s("title"), subtitle = item.s("subtitle"), content = item.s("content"),
                image = item.s("image")
            )
        }
    }
    return SiteConfig(r, a, carousel)
}

data class AiRecipe(
    val name: String = "", val desc: String = "", val serving: String = "", val time: String = "",
    val tags: List<String> = emptyList(), val ingredients: List<Ingredient> = emptyList(), val steps: List<String> = emptyList()
)

fun parseAiRecipe(o: JSONObject?): AiRecipe? {
    if (o == null) return null
    return AiRecipe(
        name = o.s("name"), desc = o.s("desc"), serving = o.s("serving").ifEmpty { o.s("servings") },
        time = o.s("time"),
        tags = o.arr("tags").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() },
        ingredients = o.arr("ingredients").objs().map(::parseIngredient).filter { it.name.isNotBlank() },
        steps = o.arr("steps").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() }
    )
}

fun Recipe.toDraft(): RecipeDraft = RecipeDraft(
    existingId = id, title = title, servings = servings, time = time,
    tags = tags.toMutableList(), ingredients = ingredients.toMutableList(), steps = steps.toMutableList(),
    notes = notes, imageIds = imageIds.toMutableList(), aiCover = aiCover, createdAt = createdAt,
    authorId = authorId, authorName = authorName, fromId = fromId, fromName = fromName
)

fun draftFromAi(ai: AiRecipe, notes: String = "", existingId: String = ""): RecipeDraft = RecipeDraft(
    existingId = existingId,
    title = ai.name.ifEmpty { "未命名菜谱" },
    servings = ai.serving, time = ai.time,
    tags = ai.tags.toMutableList(),
    ingredients = ai.ingredients.toMutableList(),
    steps = ai.steps.toMutableList(),
    notes = listOf(ai.desc, notes).filter { it.isNotBlank() }.distinct().joinToString("\n")
)

fun List<AiRecipe>.mergeAi(): AiRecipe {
    if (isEmpty()) return AiRecipe()
    val name = firstOrNull { it.name.isNotBlank() }?.name ?: ""
    val desc = mapNotNull { it.desc.takeIf { d -> d.isNotBlank() } }.distinct().joinToString("\n")
    val serving = firstOrNull { it.serving.isNotBlank() }?.serving ?: ""
    val time = firstOrNull { it.time.isNotBlank() }?.time ?: ""
    val tags = flatMap { it.tags }.distinct()
    val seen = mutableSetOf<String>()
    val ings = mutableListOf<Ingredient>()
    for (item in flatMap { it.ingredients }) {
        val key = item.name.trim().lowercase()
        if (key.isNotEmpty() && seen.add(key)) ings.add(item)
    }
    val steps = flatMap { it.steps }.distinct()
    return AiRecipe(name, desc, serving, time, tags, ings, steps)
}

// ── 社交 / 更新 ──────────────────────────────────────────
data class SocialUser(
    val id: String = "",
    val username: String = "",
    val nick: String = "",
    val avatar: String = "",
    val title: String = "",
    val level: Int = 0,
    val levelName: String = "新手",
    val points: Int = 0,
    val tone: String = "",
    val recipes: Int = 0,
    val likes: Int = 0,
    val followers: Int = 0,
    val following: Int = 0,
    val isFollowing: Boolean = false,
    val isMe: Boolean = false
) {
    val displayName: String get() = nick.ifEmpty { username.ifEmpty { "用户" } }
    val initial: String get() = displayName.take(1)
}

fun parseSocialUser(o: JSONObject?): SocialUser {
    if (o == null) return SocialUser()
    return SocialUser(
        id = o.s("id"), username = o.s("username"), nick = o.s("nick"), avatar = o.s("avatar"),
        title = o.s("title"), level = o.i("level"), levelName = o.s("levelName").ifEmpty { "新手" },
        points = o.i("points"), tone = o.s("tone"), recipes = o.i("recipes"), likes = o.i("likes"),
        followers = o.i("followers"), following = o.i("following"),
        isFollowing = o.b("isFollowing"), isMe = o.b("isMe")
    )
}

data class SocialProfile(val user: SocialUser, val recipes: List<Recipe>)

fun parseSocialProfile(o: JSONObject): SocialProfile = SocialProfile(
    user = parseSocialUser(o.optJSONObject("user")),
    recipes = o.arr("recipes").objs().map(::parseRecipe)
)

data class AppUpdateInfo(
    val latest: String = "",
    val min: String = "",
    val force: Boolean = false,
    val notes: List<String> = emptyList(),
    val androidUrl: String = "",
    val iosUrl: String = ""
)

fun parseAppUpdate(o: JSONObject): AppUpdateInfo = AppUpdateInfo(
    latest = o.s("latest"),
    min = o.s("min"),
    force = o.b("force"),
    notes = o.arr("notes").let { a -> (0 until a.length()).map { a.optString(it, "") } }.filter { it.isNotBlank() },
    androidUrl = o.s("androidUrl"),
    iosUrl = o.s("iosUrl")
)

// ── 网络层 ───────────────────────────────────────────────
class ApiException(val status: Int, message: String, val code: String? = null) : Exception(message)

object Api {
    const val BASE = "https://api.aiyz.cloud"
    // 同一个 Worker 同时挂在 api.aiyz.cloud 和 app.aiyz.cloud 上；
    // 某条线路被运营商拦或超时时自动切到另一条，成功率更高。
    private val HOSTS = listOf("https://app.aiyz.cloud", "https://api.aiyz.cloud")
    @Volatile private var preferredHost: String? = null
    private var hostLoaded = false
    var hostProvider: () -> String? = { null }
    var hostSaver: (String) -> Unit = {}
    private fun activeBase(): String = preferredHost ?: HOSTS[0]
    var tokenProvider: () -> String? = { null }

    private val watchdog = java.util.concurrent.Executors.newScheduledThreadPool(2) { r ->
        Thread(r, "api-watchdog").apply { isDaemon = true }
    }

    private suspend fun perform(method: String, path: String, body: ByteArray?, contentType: String?, timeoutSec: Int): JSONObject {
        // AI 识别/配图这类请求不要自动重试，避免重复扣额度；其余接口失败时换线路再试一次。
        if (!hostLoaded) {
            hostLoaded = true
            val saved = hostProvider()
            if (saved != null && HOSTS.contains(saved)) preferredHost = saved
        }
        val canFallback = !path.startsWith("/api/ai/") && !path.contains("/ai-cover") && !path.contains("/regenerate")
        val hosts = if (canFallback) {
            val first = preferredHost
            if (first == null) HOSTS else listOf(first) + HOSTS.filter { it != first }
        } else listOf(activeBase())
        var lastError: ApiException? = null
        for ((index, host) in hosts.withIndex()) {
            val perTimeout = if (hosts.size > 1) minOf(timeoutSec, 8) else timeoutSec
            try {
                val result = performOn(host, method, path, body, contentType, perTimeout)
                if (preferredHost != host) {
                    preferredHost = host
                    try { hostSaver(host) } catch (_: Exception) {}
                }
                return result
            } catch (e: ApiException) {
                lastError = e
                val retryable = e.code == "timeout" || e.code == "network" || e.status == 0 || e.status >= 500
                if (canFallback && index < hosts.size - 1 && retryable) continue
                throw e
            }
        }
        throw lastError ?: ApiException(0, "连不上服务器，检查一下网络", "network")
    }

    private suspend fun performOn(host: String, method: String, path: String, body: ByteArray?, contentType: String?, timeoutSec: Int): JSONObject {
        return kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            val conn = (URL(host + path).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 6000
                readTimeout = timeoutSec * 1000
                setRequestProperty("Accept", "application/json")
                tokenProvider()?.takeIf { it.isNotEmpty() }?.let { setRequestProperty("Authorization", "Bearer $it") }
            }
            val timedOut = java.util.concurrent.atomic.AtomicBoolean(false)
            var task: java.util.concurrent.ScheduledFuture<*>? = null
            try {
                // 看门狗：Android 的 HttpURLConnection 在部分网络下会卡在 DNS / TLS / 读响应，
                // 单靠 connectTimeout/readTimeout 不一定能回来；到点强制断开连接，界面进失败重试态。
                task = watchdog.schedule({
                    timedOut.set(true)
                    try { conn.disconnect() } catch (_: Exception) {}
                }, timeoutSec.toLong().coerceAtLeast(3L), java.util.concurrent.TimeUnit.SECONDS)
                if (body != null) {
                    conn.doOutput = true
                    conn.setRequestProperty("Content-Type", contentType ?: "application/json")
                    conn.outputStream.use { it.write(body) }
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                if (code in 200..299) {
                    if (text.isBlank()) JSONObject() else try { JSONObject(text) } catch (e: Exception) { JSONObject() }
                } else {
                    val err = try { JSONObject(text) } catch (e: Exception) { null }
                    throw ApiException(code, err?.s("error").orEmpty().ifEmpty { "请求失败（$code）" }, err?.sn("code"))
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: ApiException) {
                throw e
            } catch (e: java.net.SocketTimeoutException) {
                throw ApiException(504, "网络有点慢，请稍后再试", "timeout")
            } catch (e: Exception) {
                if (timedOut.get()) throw ApiException(504, "网络有点慢，请稍后再试", "timeout")
                throw ApiException(0, "连不上服务器，检查一下网络", "network")
            } finally {
                task?.cancel(false)
                try { conn.disconnect() } catch (_: Exception) {}
            }
        }
    }

    suspend fun get(path: String, timeoutSec: Int = 20): JSONObject = perform("GET", path, null, null, timeoutSec)
    suspend fun post(path: String, body: JSONObject = JSONObject(), timeoutSec: Int = 25): JSONObject =
        perform("POST", path, body.toString().toByteArray(), "application/json", timeoutSec)
    suspend fun postEmpty(path: String, timeoutSec: Int = 20): JSONObject = perform("POST", path, "{}".toByteArray(), "application/json", timeoutSec)
    suspend fun put(path: String, body: JSONObject, timeoutSec: Int = 60): JSONObject =
        perform("PUT", path, body.toString().toByteArray(), "application/json", timeoutSec)
    suspend fun delete(path: String, timeoutSec: Int = 20): JSONObject = perform("DELETE", path, null, null, timeoutSec)

    suspend fun uploadBytes(path: String, bytes: ByteArray, contentType: String = "image/jpeg", timeoutSec: Int = 30) {
        perform("POST", path, bytes, contentType, timeoutSec)
    }

    fun photoUrl(id: String?, thumb: Boolean = false): String? {
        if (id.isNullOrBlank()) return null
        if (id.startsWith("http://") || id.startsWith("https://")) {
            if (id.contains("/api/photos/ai")) return id
            if (!thumb) return id
            return id + (if (id.contains("?")) "&k=thumb" else "?k=thumb")
        }
        return activeBase() + "/api/photos/" + id + if (thumb) "?k=thumb" else ""
    }

    fun avatarUrl(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        if (raw.startsWith("http://") || raw.startsWith("https://")) return raw
        if (raw.startsWith("/")) return activeBase() + raw
        return activeBase() + "/api/photos/" + raw
    }

    suspend fun uploadPhoto(bitmap: Bitmap, maxSide: Int = 1600, quality: Int = 78): String {
        val full = compressBitmap(bitmap, maxSide, quality) ?: throw ApiException(0, "照片压缩失败，换一张试试", "image")
        val key = UUID.randomUUID().toString().replace("-", "").take(16)
        uploadBytes("/api/photos?key=$key", full)
        val thumb = compressBitmap(bitmap, 480, 70)
        if (thumb != null) { try { uploadBytes("/api/photos?key=$key&k=thumb", thumb) } catch (_: Exception) {} }
        return activeBase() + "/api/photos/$key"
    }

    suspend fun aiScan(base64: String): AiRecipe? = parseAiRecipe(post("/api/ai/scan", JSONObject().put("image", base64).put("mime", "image/jpeg"), 90).optJSONObject("recipe"))

    suspend fun aiImport(text: String): Pair<AiRecipe?, String> {
        val res = post("/api/ai/import", JSONObject().put("text", text), 120)
        val author = res.optJSONObject("source")?.s("author") ?: ""
        return parseAiRecipe(res.optJSONObject("recipe")) to author
    }

    suspend fun aiFormula(images: List<String>, version: String): JSONObject =
        post("/api/ai/formula", JSONObject().put("images", JSONArray(images.map { JSONObject().put("image", it).put("mime", "image/jpeg") })).put("version", version), 130)

    suspend fun saveRecipe(draft: RecipeDraft, createdAt: Double? = null): Recipe? {
        val ings = JSONArray(IngredientGroup.normalize(draft.ingredients).filter { it.name.isNotBlank() }.map { JSONObject().put("name", it.name.trim()).put("amount", it.amount.trim()).put("group", it.group) })
        val steps = JSONArray(draft.steps.filter { it.isNotBlank() })
        val tags = JSONArray(draft.tags.filter { it.isNotBlank() })
        val ids = JSONArray(draft.imageIds)
        val body = JSONObject()
            .put("id", draft.existingId)
            .put("title", draft.title.trim().ifEmpty { "未命名菜谱" })
            .put("ingredients", ings).put("steps", steps).put("tags", tags)
            .put("notes", draft.notes).put("servings", draft.servings.trim()).put("time", draft.time.trim())
            .put("imageIds", ids)
            .put("createdAt", createdAt ?: JSONObject.NULL)
            .put("authorId", draft.authorId).put("authorName", draft.authorName)
            .put("fromId", draft.fromId).put("fromName", draft.fromName)
        val encoded = URLEncoder.encode(draft.existingId, "UTF-8").replace("+", "%20")
        val res = put("/api/recipes/$encoded", body, 60)
        return res.optJSONObject("recipe")?.let(::parseRecipe)
    }

    suspend fun copyRecipe(recipe: Recipe): Recipe? {
        val id = UUID.randomUUID().toString()
        val body = JSONObject()
            .put("id", id).put("title", recipe.title)
            .put("ingredients", JSONArray(recipe.ingredients.map { JSONObject().put("name", it.name).put("amount", it.amount).put("group", it.group) }))
            .put("steps", JSONArray(recipe.steps)).put("tags", JSONArray(recipe.tags))
            .put("notes", recipe.notes).put("servings", recipe.servings).put("time", recipe.time)
            .put("imageIds", JSONArray(recipe.imageIds)).put("aiCover", recipe.aiCover)
            .put("copyOf", recipe.id).put("fromName", recipe.authorName)
        val res = put("/api/recipes/" + URLEncoder.encode(id, "UTF-8"), body, 60)
        return res.optJSONObject("recipe")?.let(::parseRecipe)
    }

    suspend fun deleteRecipe(id: String) {
        delete("/api/recipes/" + URLEncoder.encode(id, "UTF-8"))
    }

    suspend fun requestAiCover(recipeId: String, timeoutSec: Int = 110): Recipe? {
        val res = postEmpty("/api/recipes/" + URLEncoder.encode(recipeId, "UTF-8") + "/ai-cover", timeoutSec)
        return res.optJSONObject("recipe")?.let(::parseRecipe)
    }

    suspend fun updateProfile(nick: String, avatar: String, title: String): ApiUser? =
        parseUser(post("/api/auth/profile", JSONObject().put("nick", nick).put("avatar", avatar).put("title", title)).optJSONObject("user"))
}

data class FeedbackItem(
    val id: String, val userId: String, val content: String, val status: Int,
    val createdAt: Double, val handledAt: Double, val userNick: String, val username: String,
    val reply: String = "", val repliedAt: Double = 0.0
) {
    val display: String get() = userNick.ifEmpty { if (username.isNotEmpty()) "@$username" else "用户" }
}

data class BlockedUser(val userId: String, val nick: String, val username: String) {
    val display: String get() = nick.ifEmpty { if (username.isNotEmpty()) "@$username" else userId }
}

// 手机号验证码登录 / 绑定 / 注销 / UGC
suspend fun Api.phoneSendCode(phone: String, purpose: String) {
    post("/api/auth/phone/send-code", JSONObject().put("phone", phone).put("purpose", purpose))
}
suspend fun Api.phoneLogin(phone: String, code: String, invite: String = ""): JSONObject {
    val body = JSONObject().put("phone", phone).put("code", code)
    if (invite.isNotBlank()) body.put("inviteCode", invite.trim())
    return post("/api/auth/phone/login", body)
}
suspend fun Api.phoneBind(phone: String, code: String) {
    post("/api/auth/phone/bind", JSONObject().put("phone", phone).put("code", code))
}
suspend fun Api.deleteAccount() {
    post("/api/auth/delete", JSONObject().put("confirm", "注销"))
}
suspend fun Api.reportRecipe(recipeId: String, reason: String, detail: String = "") {
    post("/api/recipes/$recipeId/report", JSONObject().put("reason", reason).put("detail", detail))
}
suspend fun Api.loadBlocks(): List<BlockedUser> =
    get("/api/blocks").arr("blocks").objs().map { BlockedUser(it.s("userId"), it.s("nick"), it.s("username")) }
suspend fun Api.blockUser(userId: String) {
    post("/api/blocks", JSONObject().put("userId", userId))
}
suspend fun Api.unblockUser(userId: String) {
    delete("/api/blocks/$userId")
}
suspend fun Api.submitFeedback(content: String) {
    post("/api/feedback", JSONObject().put("content", content))
}
suspend fun Api.loadAdminFeedback(): List<FeedbackItem> =
    get("/api/admin/feedback").arr("list").objs().map {
        FeedbackItem(it.s("id"), it.s("userId"), it.s("content"), it.i("status"), it.d("createdAt"), it.d("handledAt"), it.s("userNick"), it.s("username"), it.s("reply"), it.d("repliedAt"))
    }
suspend fun Api.handleFeedback(id: String, status: Int) {
    post("/api/admin/feedback/$id", JSONObject().put("status", status))
}
suspend fun Api.replyFeedback(id: String, reply: String) {
    post("/api/admin/feedback/$id", JSONObject().put("reply", reply))
}
suspend fun Api.deleteFeedback(id: String) {
    delete("/api/admin/feedback/$id")
}
suspend fun Api.adminReports(): JSONObject = get("/api/admin/reports")
suspend fun Api.handleReport(id: String, action: String, hideRecipe: Boolean, reply: String = "") {
    post("/api/admin/reports/$id", JSONObject().put("action", action).put("hideRecipe", hideRecipe).put("reply", reply))
}
suspend fun Api.reportUser(id: String, reason: String, detail: String) {
    post("/api/users/$id/report", JSONObject().put("reason", reason).put("detail", detail))
}

fun compressBitmap(bitmap: Bitmap, maxSide: Int, quality: Int): ByteArray? {
    return try {
        val w = bitmap.width; val h = bitmap.height
        val scale = minOf(1f, maxSide.toFloat() / maxOf(w, h))
        val scaled = if (scale < 1f) Bitmap.createScaledBitmap(bitmap, (w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1), true) else bitmap
        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
        out.toByteArray()
    } catch (e: Exception) { null }
}
