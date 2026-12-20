package cloud.aiyz.zhuoji.nativeapp.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun SettingsScreen(onBack: () -> Unit, onOpenChangelog: () -> Unit, onOpenBlacklist: () -> Unit = {}) {
    val skin = LocalSkin.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current
    var refreshing by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var showDelete by remember { mutableStateOf(false) }
    var deleteText by remember { mutableStateOf("") }
    var deleting by remember { mutableStateOf(false) }
    var deleteError by remember { mutableStateOf("") }
    val pkg = remember { ctx.packageManager.getPackageInfo(ctx.packageName, 0) }
    val build = if (Build.VERSION.SDK_INT >= 28) pkg.longVersionCode.toString() else @Suppress("DEPRECATION") pkg.versionCode.toString()

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "设置", backLabel = "我的", onBack = onBack)
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("关于")
                    Column(Modifier.fillMaxWidth().cornerCard(skin, 18.dp)) {
                        InfoRow("版本", pkg.versionName ?: "", skin)
                        HorizontalDivider(color = skin.line, thickness = 1.dp)
                        InfoRow("构建", build, skin)
                        HorizontalDivider(color = skin.line, thickness = 1.dp)
                        PressBox(onClick = onOpenChangelog, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                            Row(
                                Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("更新日志", color = skin.ink, fontSize = 15.sp)
                                Spacer(Modifier.weight(1f))
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("${CHANGELOG.size} 个版本", color = skin.muted, fontSize = 13.sp)
                                    SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
                                }
                            }
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("数据")
                    Column(Modifier.fillMaxWidth().cornerCard(skin, 18.dp)) {
                        PressBox(onClick = {
                            if (refreshing) return@PressBox
                            refreshing = true; status = ""
                            scope.launch {
                                AuthStore.refreshMe(); AuthStore.reloadSkin()
                                refreshing = false; status = "已刷新"
                            }
                        }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                            Row(
                                Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(if (refreshing) "正在刷新…" else "刷新数据", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                                Spacer(Modifier.weight(1f))
                                SfIcon("arrow.clockwise", tint = skin.accent, size = 15.dp, strokeWidth = 1.7f)
                            }
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("协议与安全")
                    Column(Modifier.fillMaxWidth().cornerCard(skin, 18.dp)) {
                        SettingsRow("隐私政策", skin) { uriHandler.openUri("https://app.aiyz.cloud/privacy.html") }
                        HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 14.dp))
                        SettingsRow("用户协议", skin) { uriHandler.openUri("https://app.aiyz.cloud/terms.html") }
                        HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 14.dp))
                        SettingsRow("黑名单", skin) { onOpenBlacklist() }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("注销账号")
                    if (deleteError.isNotEmpty()) Text(deleteError, color = skin.danger, fontSize = 13.sp)
                    PressBox(onClick = { deleteText = ""; deleteError = ""; showDelete = true }, enabled = !deleting, modifier = Modifier.fillMaxWidth().cornerCard(skin, 18.dp), pressedScale = 0.99f) {
                        Row(
                            Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(if (deleting) "正在注销…" else "注销当前账号", color = skin.danger, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.weight(1f))
                            SfIcon("person.crop.circle.badge.xmark", tint = skin.danger, size = 17.dp, strokeWidth = 1.7f)
                        }
                    }
                }

                if (status.isNotEmpty()) {
                    Text(status, color = skin.muted, fontSize = 13.sp, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
                }
                Column(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("灼记原生 ${pkg.versionName} ($build)", color = skin.muted, fontSize = 12.sp)
                    Text("数据接口 api.aiyz.cloud", color = skin.muted.copy(alpha = 0.75f), fontSize = 11.sp)
                }
            }
        }
    }

    if (showDelete) {
        AlertDialog(
            onDismissRequest = { if (!deleting) showDelete = false },
            containerColor = skin.card,
            title = { Text("确定注销账号？", color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Column {
                    Text("注销后账号、菜谱和照片、积分、手机号绑定将被删除且无法恢复。请输入「注销」确认。", color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp)
                    Spacer(Modifier.height(10.dp))
                    ZField(value = deleteText, onValueChange = { deleteText = it }, placeholder = "输入「注销」确认", minHeight = 44.dp)
                    if (deleteError.isNotEmpty()) Text(deleteError, color = skin.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (deleting) return@TextButton
                    if (deleteText.trim() != "注销") { deleteError = "请输入「注销」两个字确认"; return@TextButton }
                    deleting = true; deleteError = ""
                    scope.launch {
                        try { AuthStore.deleteAccount() }
                        catch (e: ApiException) { deleteError = e.message ?: "注销失败" }
                        catch (e: Exception) { deleteError = "注销失败，稍后再试" }
                        deleting = false
                    }
                }, enabled = !deleting) { Text(if (deleting) "注销中…" else "注销账号", color = skin.danger, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = { TextButton(onClick = { showDelete = false }, enabled = !deleting) { Text("取消", color = skin.muted) } }
        )
    }
}

private fun Modifier.cornerCard(skin: Skin, radius: androidx.compose.ui.unit.Dp): Modifier = this
    .background(skin.card, RoundedCornerShape(radius))
    .border(1.dp, skin.line, RoundedCornerShape(radius))

@Composable
private fun SettingsRow(label: String, skin: Skin, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
        Row(
            Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, color = skin.ink, fontSize = 15.sp, modifier = Modifier.weight(1f))
            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String, skin: Skin) {
    Row(
        Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = skin.ink, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Text(value, color = skin.muted, fontSize = 14.sp)
    }
}

@Composable
fun ChangelogScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "更新日志", backLabel = "设置", onBack = onBack)
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                CHANGELOG.forEachIndexed { index, entry ->
                    Column(Modifier.fillMaxWidth().cornerCard(skin, 16.dp).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(entry.version, color = skin.ink, fontSize = 19.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                            if (index == 0) {
                                Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
                                    Text("当前版本", color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            Spacer(Modifier.weight(1f))
                            Text(entry.time, color = skin.muted, fontSize = 11.sp)
                        }
                        entry.items.forEach { item ->
                            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(Modifier.padding(top = 7.dp).size(4.dp).background(skin.muted.copy(alpha = 0.5f), CircleShape))
                                Text(item, color = skin.muted, fontSize = 13.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

data class ShareTheme(val id: String, val label: String, val bg: String, val ink: String, val card: String, val accent: String, val dark: Boolean)
val SHARE_THEMES = listOf(
    ShareTheme("j", "暖纸三卡", "#F8F2E7", "#2B211B", "#FFFDF9", "#B35A36", false),
    ShareTheme("k", "雾紫玻璃", "#E9ECF8", "#2B2A45", "#FFFFFF", "#FF6B1A", false),
    ShareTheme("l", "AI 终端", "#0C1014", "#E8F0E8", "#162024", "#D9F55C", true),
    ShareTheme("m", "灼记日报", "#F5F1E7", "#15130F", "#FFFDF8", "#15130F", false),
    ShareTheme("n", "涂鸦贴纸", "#FFF6E5", "#1B1712", "#FFFFFF", "#FF6B1A", false),
    ShareTheme("o", "三张明信片", "#EEE6D9", "#2A2219", "#FFFDF8", "#2A2219", false),
    ShareTheme("p", "全屏美食", "#1A120C", "#FFFFFF", "#2E231B", "#E8B48C", true),
    ShareTheme("q", "色块三栏", "#F8F4EC", "#1D1813", "#FFFDF9", "#E85A22", false),
    ShareTheme("r", "森系便签", "#E2E9DC", "#263025", "#F7EDCF", "#2F4A35", false),
    ShareTheme("s", "居中留白", "#F7F3EC", "#1F1A15", "#FFFDF9", "#1F1A15", false)
)
fun shareTheme(id: String): ShareTheme = SHARE_THEMES.firstOrNull { it.id == id } ?: SHARE_THEMES.first()

private fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

@Composable
fun ShareScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var html by remember { mutableStateOf("") }
    var mine by remember { mutableStateOf<List<Recipe>>(emptyList()) }
    var toastMsg by remember { mutableStateOf("") }

    fun showToast(t: String) { toastMsg = t; toast(t) }

    suspend fun load() {
        try {
            val res = Api.get("/api/recipes")
            val myId = AuthStore.user?.id ?: ""
            mine = res.arr("recipes").objs().map(::parseRecipe).filter { it.authorId == myId }
        } catch (_: Exception) {}
        html = buildShareHtml(ctx, mine)
    }
    LaunchedEffect(Unit) { load() }

    fun handle(act: String) {
        when (act) {
            "back" -> onBack()
            "share" -> {
                val name = AuthStore.user?.displayName ?: "灼记用户"
                val text = "百味配方，一同共享｜$name 邀请你一起记菜谱 https://app.aiyz.cloud/"
                val intent = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, text) }
                ctx.startActivity(Intent.createChooser(intent, "分享给朋友"))
            }
            "copy" -> {
                val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("灼记", "https://app.aiyz.cloud/"))
                showToast("链接已复制，发给朋友就行")
            }
            "save" -> {
                val ok = saveInviteImage(ctx, mine)
                showToast(if (ok) "邀请图已保存到相册" else "生成失败，可以截屏保存")
            }
        }
    }

    Box(Modifier.fillMaxSize().background(Color.White)) {
        if (html.isEmpty()) {
            CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.align(Alignment.Center))
        } else {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { c ->
                    WebView(c).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = false
                        setBackgroundColor(android.graphics.Color.WHITE)
                        webViewClient = WebViewClient()
                        addJavascriptInterface(object {
                            @JavascriptInterface fun postMessage(act: String) { post { handle(act) } }
                        }, "AndroidBridge")
                        loadDataWithBaseURL("https://app.aiyz.cloud/", html, "text/html", "utf-8", null)
                    }
                }
            )
        }
    }
}

private fun buildShareHtml(ctx: Context, mine: List<Recipe>): String {
    val templatesText = try { ctx.assets.open("shareTemplates.json").bufferedReader().use { it.readText() } } catch (e: Exception) { "{}" }
    val css = try { ctx.assets.open("sharePages.css").bufferedReader().use { it.readText() } } catch (e: Exception) { "" }
    val templates = JSONObject(templatesText)
    val style = AuthStore.shareStyle
    val template = templates.optString(style, templates.optString("j", ""))
    val classMap = mapOf("j" to "dj", "k" to "dk", "l" to "dl", "m" to "dm", "n" to "dn", "o" to "do", "p" to "dp", "q" to "dq", "r" to "dr", "s" to "ds")
    val pageClass = classMap[style] ?: "dj"
    val name = AuthStore.user?.displayName ?: "灼记用户"
    val avatarUrl = Api.avatarUrl(AuthStore.user?.avatar)
    val avatarHtml = if (avatarUrl != null) "<span class=\"avatar\"><img src=\"${esc(avatarUrl)}\" alt=\"\"></span>" else "<span class=\"avatar\">${esc(name.take(1))}</span>"
    fun placeholder(i: Int): String {
        val p = listOf(Triple("#f1e6d3", "#c08a5a", "灼"), Triple("#e9e2d6", "#9d7f63", "记"), Triple("#f4ead9", "#b36a44", "味"))[i % 3]
        val svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"600\" height=\"600\"><rect width=\"600\" height=\"600\" fill=\"${p.first}\"/><circle cx=\"300\" cy=\"300\" r=\"150\" fill=\"none\" stroke=\"${p.second}\" stroke-opacity=\".3\" stroke-width=\"2\"/><text x=\"300\" y=\"356\" font-family=\"Songti SC,Noto Serif SC,serif\" font-size=\"150\" font-weight=\"700\" text-anchor=\"middle\" fill=\"${p.second}\" fill-opacity=\".62\">${p.third}</text></svg>"
        return "data:image/svg+xml;charset=utf-8," + Uri.encode(svg)
    }
    val covers = mine.mapNotNull { r -> r.coverId?.takeIf { it.isNotBlank() }?.let { Api.photoUrl(it, false) } }.take(3)
    val mineCount = AuthStore.stats?.mine ?: mine.size
    val map = mapOf(
        "name" to name, "NAMEUP" to name.uppercase(), "mine" to mineCount.toString(),
        "points" to (AuthStore.user?.points ?: 0).toString(), "level" to (AuthStore.user?.levelName ?: "家常"),
        "avatar" to avatarHtml,
        "c0" to (covers.getOrNull(0) ?: placeholder(0)),
        "c1" to (covers.getOrNull(1) ?: placeholder(1)),
        "c2" to (covers.getOrNull(2) ?: placeholder(2))
    )
    var body = template
    map.forEach { (k, v) -> body = body.replace("{{$k}}", if (k == "avatar" || k.startsWith("c")) v else esc(v)) }
    val script = """
        document.addEventListener('click', function (event) {
          var target = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
          if (!target) return;
          event.preventDefault(); event.stopPropagation();
          var act = target.getAttribute('data-act');
          if (window.AndroidBridge && window.AndroidBridge.postMessage) window.AndroidBridge.postMessage(act);
        }, true);
    """.trimIndent()
    return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no\"><style>:root{--serif:\"Songti SC\",\"Noto Serif SC\",Georgia,serif;--mono:ui-monospace,Menlo,monospace;--app-safe-top:0px;--app-safe-bottom:0px;}html,body{margin:0;padding:0;height:100%;background:#fff;overflow:hidden;}$css</style></head><body><div class=\"share-page $pageClass\"><div class=\"screen\">$body</div></div><script>$script</script></body></html>"
}

private fun saveInviteImage(ctx: Context, mine: List<Recipe>): Boolean {
    return try {
        val theme = shareTheme(AuthStore.shareStyle)
        val w = 390; val h = 520
        val bmp = Bitmap.createBitmap(w * 2, h * 2, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp); c.scale(2f, 2f)
        val bg = Paint().apply { color = android.graphics.Color.parseColor(theme.bg) }
        c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), bg)
        val card = Paint().apply { color = android.graphics.Color.parseColor(theme.card) }
        c.drawRoundRect(20f, 20f, w - 20f, h - 20f, 24f, 24f, card)
        val ink = Paint().apply { color = android.graphics.Color.parseColor(theme.ink); textSize = 34f; typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD) }
        c.drawText("灼记", 44f, 92f, ink)
        val sub = Paint().apply { color = android.graphics.Color.parseColor(theme.ink); alpha = 165; textSize = 14f }
        c.drawText("百味配方  一同共享", 44f, 120f, sub)
        val big = Paint().apply { color = android.graphics.Color.parseColor(theme.ink); textSize = 28f; typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD) }
        c.drawText("把菜谱，交给 AI。", 44f, 190f, big)
        val body = Paint().apply { color = android.graphics.Color.parseColor(theme.ink); alpha = 190; textSize = 14f }
        listOf("AI 识别菜谱", "AI 反推配方", "共享配方").forEachIndexed { i, t -> c.drawText("· $t", 44f, 236f + i * 28f, body) }
        val name = AuthStore.user?.displayName ?: "灼记用户"
        val nameP = Paint().apply { color = android.graphics.Color.parseColor(theme.ink); textSize = 19f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        c.drawText("$name 邀请你一起记菜谱", 44f, 390f, nameP)
        c.drawText("${AuthStore.stats?.mine ?: mine.size} 道菜谱 · ${AuthStore.user?.points ?: 0} 积分 · ${AuthStore.user?.levelName ?: "家常"}", 44f, 420f, sub)
        val accent = Paint().apply { color = android.graphics.Color.parseColor(theme.accent); textSize = 16f }
        c.drawText("app.aiyz.cloud", 44f, 470f, accent)
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "zhuoji-invite-${System.currentTimeMillis()}.png")
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/灼记")
            }
            val uri = ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
            ctx.contentResolver.openOutputStream(uri)?.use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            true
        } else {
            false
        }
    } catch (e: Exception) { false }
}
