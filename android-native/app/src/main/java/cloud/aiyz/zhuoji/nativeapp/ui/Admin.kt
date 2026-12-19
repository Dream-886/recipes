package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

data class AdminUserRow(
    val id: String, val username: String, val nick: String, val points: Int,
    val role: String, val status: Int, val approved: Int, val title: String, val recipeCount: Int,
    val avatar: String = ""
)
fun parseAdminUser(o: JSONObject): AdminUserRow = AdminUserRow(
    o.s("id"), o.s("username"), o.s("nick"), o.i("points"), o.s("role").ifEmpty { "user" },
    o.i("status"), if (o.has("approved")) o.i("approved") else 1, o.s("title"), o.i("recipe_count"),
    o.s("avatar")
)
data class AdminRecipeRow(val id: String, val title: String, val authorName: String, val deleted: Int, val updatedAt: Double)
data class AuditLog(val id: String, val actorName: String, val action: String, val target: String, val detail: String, val createdAt: Double)

enum class AdminSubKind(val title: String) { APPEARANCE("界面风格"), ACCOUNT("账号"), AI("AI 与额度"), CONTENT("内容") }

@Composable
fun AdminScreen(onBack: () -> Unit, onEditUser: (AdminUserRow) -> Unit, onOpenSub: (AdminSubKind) -> Unit, reloadKey: Int = 0) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var tab by remember { mutableStateOf(0) }
    var overview by remember { mutableStateOf<JSONObject?>(null) }
    var users by remember { mutableStateOf<List<AdminUserRow>>(emptyList()) }
    var recipes by remember { mutableStateOf<List<AdminRecipeRow>>(emptyList()) }
    var logs by remember { mutableStateOf<List<AuditLog>>(emptyList()) }
    var reports by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var titles by remember { mutableStateOf<List<TitleItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var logFilter by remember { mutableStateOf("all") }
    var pendingDeleteUser by remember { mutableStateOf<AdminUserRow?>(null) }

    suspend fun loadAll() {
        scope.launch {
            try { overview = Api.get("/api/admin/overview", 15); } catch (_: Exception) {}
        }
        try { users = Api.get("/api/admin/users").arr("users").objs().map(::parseAdminUser) } catch (_: Exception) {}
        try { recipes = Api.get("/api/admin/recipes").arr("recipes").objs().map { AdminRecipeRow(it.s("id"), it.s("title").ifEmpty { "未命名菜谱" }, it.s("author_name"), it.i("deleted"), it.d("updated_at")) } } catch (_: Exception) {}
        try { logs = Api.get("/api/admin/audit").arr("logs").objs().map { AuditLog(it.s("id"), it.s("actor_name"), it.s("action"), it.s("target"), it.s("detail"), it.d("created_at")) } } catch (_: Exception) {}
        try { titles = parseTitles(Api.get("/api/auth/titles")) } catch (_: Exception) {}
        try { reports = Api.adminReports().arr("reports").objs() } catch (_: Exception) {}
        loading = false
    }
    LaunchedEffect(reloadKey) { loadAll() }

    fun runAction(block: suspend () -> Unit) {
        if (busy) return
        busy = true; error = ""
        scope.launch {
            try { block(); loadAll() }
            catch (e: ApiException) { error = e.message ?: "操作失败" }
            catch (e: Exception) { error = "操作失败，稍后再试" }
            busy = false
        }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "管理员管理", onBack = onBack)
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).background(skin.deep, RoundedCornerShape(10.dp)).padding(3.dp)) {
                listOf("概览", "用户", "菜谱", "日志", "举报", "设置").forEachIndexed { idx, label ->
                    val on = tab == idx
                    PressBox(onClick = { tab = idx }, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                        Box(Modifier.fillMaxWidth().height(34.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                            Text(label, color = if (on) skin.ink else skin.muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                        }
                    }
                }
            }
            if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
            if (loading) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp) }
                return@Column
            }
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when (tab) {
                    0 -> AdminOverviewTab(overview, skin)
                    1 -> {
                        users.forEach { u ->
                            Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    AvatarCircle(
                                        ApiUser(id = u.id, username = u.username, nick = u.nick, avatar = u.avatar),
                                        38.dp
                                    )
                                    Spacer(Modifier.width(10.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(u.nick.ifEmpty { u.username }, color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                                        Text("@${u.username} · ${u.points} 积分 · ${u.recipeCount} 道菜" + (if (u.title.isNotBlank()) " · ${u.title}" else ""), color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 3.dp))
                                        val statusText = listOfNotNull(
                                            if (u.role == "admin") "管理员" else null,
                                            if (u.status == 0) "已禁用" else null,
                                            if (u.approved == 0) "待审核" else null
                                        ).joinToString(" · ")
                                        if (statusText.isNotEmpty()) Text(statusText, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                                    }
                                }
                                Row(
                                    Modifier.fillMaxWidth().padding(top = 10.dp).horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    SmallAction("编辑", skin) { onEditUser(u) }
                                    if (u.approved == 0) SmallAction("通过", skin) { runAction { Api.post("/api/admin/users/${u.id}", JSONObject().put("approved", 1)) } }
                                    if (u.status == 0) SmallAction("启用", skin) { runAction { Api.post("/api/admin/users/${u.id}", JSONObject().put("status", 1)) } }
                                    else SmallAction("禁用", skin) { runAction { Api.post("/api/admin/users/${u.id}", JSONObject().put("status", 0)) } }
                                    SmallAction("删除", skin, danger = true) { pendingDeleteUser = u }
                                }
                            }
                        }
                    }
                    2 -> {
                        recipes.forEach { r ->
                            Row(Modifier.fillMaxWidth().softCard(skin).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(r.title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                    Text(listOfNotNull(r.authorName.ifBlank { null }, if (r.deleted != 0) "已隐藏" else null).joinToString(" · ").ifEmpty { "—" }, color = if (r.deleted != 0) skin.danger else skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 3.dp))
                                }
                                SmallAction(if (r.deleted != 0) "恢复" else "隐藏", skin) {
                                    runAction { Api.post("/api/admin/recipes/${r.id}", JSONObject().put("deleted", if (r.deleted != 0) 0 else 1)) }
                                }
                                Spacer(Modifier.width(6.dp))
                                SmallAction("删除", skin, danger = true) { runAction { Api.delete("/api/admin/recipes/${r.id}") } }
                            }
                        }
                    }
                    3 -> {
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("all" to "全部", "admin" to "管理员", "user" to "用户").forEach { (key, label) ->
                                val on = logFilter == key
                                PressBox(onClick = { logFilter = key }, pressedScale = 0.95f) {
                                    Text(label, color = if (on) skin.onAccent else skin.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(if (on) skin.accent else skin.card, CircleShape).border(1.dp, if (on) Color.Transparent else skin.line, CircleShape).padding(horizontal = 13.dp, vertical = 7.dp))
                                }
                            }
                        }
                        val filtered = logs.filter { l ->
                            when (logFilter) {
                                "admin" -> l.action.startsWith("admin") || l.action.contains("settings") || l.action.contains("notice") || l.action.contains("users") || l.action.contains("titles") || l.action.contains("site") || l.action.contains("cover")
                                "user" -> !(l.action.startsWith("admin") || l.action.contains("settings") || l.action.contains("notice") || l.action.contains("users") || l.action.contains("titles") || l.action.contains("site") || l.action.contains("cover"))
                                else -> true
                            }
                        }
                        filtered.forEach { l ->
                            Column(Modifier.fillMaxWidth().softCard(skin).padding(12.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(l.actorName.ifEmpty { "系统" }, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                    Spacer(Modifier.weight(1f))
                                    Text(l.createdAt.dateText(), color = skin.muted, fontSize = 11.sp)
                                }
                                Text("${translateAction(l.action)}${if (l.target.isNotBlank()) " · ${l.target}" else ""}", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 4.dp))
                                if (l.detail.isNotBlank()) Text(l.detail, color = skin.muted, fontSize = 12.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 3.dp))
                            }
                        }
                    }
                    4 -> {
                        if (reports.isEmpty()) {
                            Text("还没有举报记录", color = skin.muted, fontSize = 14.sp, modifier = Modifier.fillMaxWidth().padding(top = 30.dp), textAlign = TextAlign.Center)
                        }
                        reports.forEach { r ->
                            val status = r.i("status")
                            Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(r.s("reason"), color = skin.danger, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.width(8.dp))
                                    Text(when (status) { 1 -> "已处理"; 2 -> "已忽略"; else -> "待处理" }, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    Spacer(Modifier.weight(1f))
                                    val t = r.d("createdAt")
                                    if (t > 0) Text(t.dateText(), color = skin.muted, fontSize = 11.sp)
                                }
                                Text(r.s("recipeTitle").ifEmpty { "（菜谱已删除）" }, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text("作者：${r.s("authorName").ifEmpty { "—" }} · 举报人：${r.s("reporterNick").ifEmpty { r.s("reporterUsername").ifEmpty { "—" } }}", color = skin.muted, fontSize = 12.sp)
                                val detail = r.s("detail"); if (detail.isNotEmpty()) Text(detail, color = skin.muted, fontSize = 12.sp)
                                if (status == 0) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        PressBox(onClick = {
                                            if (busy) return@PressBox
                                            busy = true; error = ""
                                            scope.launch {
                                                try { Api.handleReport(r.s("id"), "dismiss", false); loadAll() }
                                                catch (e: ApiException) { error = e.message ?: "操作失败" } catch (e: Exception) { error = "操作失败，稍后再试" }
                                                busy = false
                                            }
                                        }, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                                            Box(Modifier.fillMaxWidth().height(40.dp).background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Text("忽略", color = skin.muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                                        }
                                        PressBox(onClick = {
                                            if (busy) return@PressBox
                                            busy = true; error = ""
                                            scope.launch {
                                                try { Api.handleReport(r.s("id"), "resolve", true); loadAll() }
                                                catch (e: ApiException) { error = e.message ?: "操作失败" } catch (e: Exception) { error = "操作失败，稍后再试" }
                                                busy = false
                                            }
                                        }, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                                            Box(Modifier.fillMaxWidth().height(40.dp).background(skin.danger, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Text("隐藏菜谱并处理", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    5 -> {
                        SectionTitle("管理员设置")
                        Column(Modifier.fillMaxWidth().softCard(skin)) {
                            val items = listOf(
                                Triple("界面风格", Icons.Filled.Palette, AdminSubKind.APPEARANCE),
                                Triple("账号", Icons.Filled.Person, AdminSubKind.ACCOUNT),
                                Triple("AI 与额度", Icons.Filled.Star, AdminSubKind.AI),
                                Triple("内容", Icons.Filled.Info, AdminSubKind.CONTENT)
                            )
                            items.forEachIndexed { idx, (title, icon, kind) ->
                                PressBox(onClick = { onOpenSub(kind) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                                    Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Icon(icon, null, tint = skin.accent, modifier = Modifier.size(19.dp))
                                        Text(title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f).padding(start = 12.dp))
                                        Icon(Icons.Filled.KeyboardArrowRight, null, tint = skin.muted.copy(alpha = 0.5f), modifier = Modifier.size(18.dp))
                                    }
                                }
                                if (idx < items.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 46.dp))
                            }
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    pendingDeleteUser?.let { u ->
        AlertDialog(
            onDismissRequest = { pendingDeleteUser = null }, containerColor = skin.card,
            title = { Text("删除用户 ${u.username}？", color = skin.ink, fontWeight = FontWeight.Bold) },
            text = { Text("他加的菜谱会一起软删，管理员可以在菜谱页恢复。", color = skin.muted) },
            confirmButton = { TextButton(onClick = { pendingDeleteUser = null; runAction { Api.delete("/api/admin/users/${u.id}") } }) { Text("删除账号", color = skin.danger, fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { pendingDeleteUser = null }) { Text("取消", color = skin.muted) } }
        )
    }
}

@Composable
private fun SmallAction(text: String, skin: Skin, danger: Boolean = false, onClick: () -> Unit) {
    PressBox(onClick = onClick, pressedScale = 0.93f) {
        Text(text, color = if (danger) skin.danger else skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.deep, RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 5.dp))
    }
}

private fun translateAction(a: String): String = when {
    a.contains("login") -> "登录"
    a.contains("register") -> "注册"
    a.contains("recover") -> "恢复码重设密码"
    a.contains("scan") || a.contains("ai") -> "AI 识别"
    a.contains("recipe") && a.contains("delete") -> "删除菜谱"
    a.contains("recipe") && (a.contains("save") || a.contains("create") || a.contains("update")) -> "保存菜谱"
    a.contains("recipe") -> "菜谱操作"
    a.contains("favorite") -> "收藏菜谱"
    a.contains("notice") -> "公告操作"
    a.contains("user") -> "用户管理"
    a.contains("title") -> "称号管理"
    a.contains("settings") -> "修改设置"
    a.contains("site") -> "修改运营配置"
    else -> a
}

@Composable
private fun AdminOverviewTab(ov: JSONObject?, skin: Skin) {
    if (ov == null) { Text("加载中…", color = skin.muted, fontSize = 13.sp); return }
    val today = ov.optJSONObject("today"); val week = ov.optJSONObject("week"); val month = ov.optJSONObject("month"); val pending = ov.optJSONObject("pending"); val storage = ov.optJSONObject("storage")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OverKpi("今日新注册", "${today?.i("newUsers") ?: 0}", skin, Modifier.weight(1f))
        OverKpi("今日识别", "${today?.i("scans") ?: 0}", skin, Modifier.weight(1f))
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OverKpi("今日新菜谱", "${today?.i("newRecipes") ?: 0}", skin, Modifier.weight(1f))
        OverKpi("7 天活跃", "${week?.i("active") ?: 0}", skin, Modifier.weight(1f))
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OverKpi("本月识别", "${month?.i("calls") ?: 0}", skin, Modifier.weight(1f))
        OverKpi("本月 token", wan(month?.d("tokens")?.toLong() ?: 0L), skin, Modifier.weight(1f))
    }
    Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
        Text("待处理", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Text("待审核用户 ${pending?.i("users") ?: 0} · 待恢复菜谱 ${pending?.i("hidden") ?: 0}", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
        Text("照片 ${storage?.i("photos") ?: 0} 张 · ${"%.1f".format((storage?.d("bytes") ?: 0.0) / 1048576.0)} MB", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
    }
    val pro = ov.optJSONObject("aiPro"); val lite = ov.optJSONObject("aiLite")
    Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
        Text("AI 模型额度", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        ModelDashRow("主模型", pro, skin)
        ModelDashRow("复核模型", lite, skin)
        ov.optJSONObject("aiImage")?.optJSONArray("models")?.objs()?.forEach { m ->
            Text("${m.s("label")}：已用 ${m.i("used")} 张 · 免费剩 ${m.i("freeRemaining")} / 共 ${m.i("freeTotal")} 张", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
        }
    }
}

@Composable
private fun OverKpi(label: String, value: String, skin: Skin, modifier: Modifier = Modifier) {
    Column(modifier.softCard(skin).padding(14.dp)) {
        Text(label, color = skin.muted, fontSize = 12.sp)
        Text(value, color = skin.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun ModelDashRow(label: String, m: JSONObject?, skin: Skin) {
    if (m == null) return
    val free = m.optJSONObject("free")
    val usage = m.optJSONObject("usage")?.optJSONObject("month")
    Text("$label：${m.s("model").ifEmpty { "—" }}", color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 8.dp))
    Text("免费剩 ${wan(free?.d("remaining")?.toLong() ?: 0L)} / 共 ${wan(free?.d("total")?.toLong() ?: 0L)} token · 本月 ${usage?.i("calls") ?: 0} 次 / ${wan(usage?.d("total")?.toLong() ?: 0L)} token", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 3.dp))
}

fun wan(n: Long): String = when {
    n >= 10000 -> "%.1f 万".format(n / 10000.0)
    else -> n.toString()
}

@Composable
fun AdminUserEditScreen(user: AdminUserRow, onBack: () -> Unit, onSaved: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf(user.username) }
    var title by remember { mutableStateOf(user.title) }
    var points by remember { mutableStateOf(user.points.toString()) }
    var password by remember { mutableStateOf("") }
    var titles by remember { mutableStateOf<List<TitleItem>>(emptyList()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { try { titles = parseTitles(Api.get("/api/auth/titles")) } catch (_: Exception) {} }
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "编辑用户", onBack = onBack, actions = {
                PressBox(onClick = {
                    if (saving) return@PressBox
                    error = ""
                    if (username.trim().length < 2) { error = "用户名格式不对"; return@PressBox }
                    if (password.isNotEmpty() && password.length < 6) { error = "新密码至少 6 位"; return@PressBox }
                    val pts = points.trim().toIntOrNull(); if (pts == null) { error = "积分要填数字"; return@PressBox }
                    saving = true
                    scope.launch {
                        try {
                            val body = JSONObject()
                            if (username.trim() != user.username) body.put("username", username.trim())
                            if (pts != user.points) body.put("points", pts)
                            if (title != user.title) body.put("title", title)
                            if (password.isNotEmpty()) body.put("password", password)
                            Api.post("/api/admin/users/${user.id}", body)
                            toast("已保存"); onSaved(); onBack()
                        } catch (e: ApiException) { error = e.message ?: "保存失败" }
                        catch (e: Exception) { error = "保存失败，稍后再试" }
                        saving = false
                    }
                }, pressedScale = 0.95f) { Text("保存", color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(8.dp)) }
            })
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                ZField(label = "用户名", value = username, onValueChange = { username = it })
                ZField(label = "积分", value = points, onValueChange = { points = it }, keyboardNumber = true)
                Text("称号", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                Column(Modifier.fillMaxWidth().softCard(skin)) {
                    val opts = listOf(TitleItem("", "", 0)) + titles
                    opts.forEachIndexed { idx, t ->
                        PressBox(onClick = { title = if (t.id.isEmpty()) "" else t.name }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                            Row(Modifier.fillMaxWidth().height(44.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(t.name.ifEmpty { "不显示称号" }, color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
                                if (title == (if (t.id.isEmpty()) "" else t.name)) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(16.dp))
                            }
                        }
                        if (idx < opts.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
                    }
                }
                ZField(label = "重置密码（留空不改，至少 6 位）", value = password, onValueChange = { password = it })
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
fun AdminSubScreen(kind: AdminSubKind, onBack: () -> Unit, onSettingsChanged: () -> Unit) {
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = kind.title, onBack = onBack)
            when (kind) {
                AdminSubKind.APPEARANCE -> AppearanceSub(onSettingsChanged)
                AdminSubKind.ACCOUNT -> AccountSub()
                AdminSubKind.AI -> AiSub()
                AdminSubKind.CONTENT -> ContentSub()
            }
        }
    }
}

@Composable
private fun AppearanceSub(onSettingsChanged: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var nativeSkin by remember { mutableStateOf(AuthStore.nativeSkin) }
    var shareStyle by remember { mutableStateOf(AuthStore.shareStyle) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        try {
            val res = Api.get("/api/admin/settings")
            nativeSkin = res.sn("nativeSkin") ?: nativeSkin
            shareStyle = res.sn("shareStyle") ?: shareStyle
        } catch (_: Exception) {}
    }
    fun save(body: JSONObject) {
        if (busy) return
        busy = true; error = ""
        scope.launch {
            try {
                val res = Api.post("/api/admin/settings", body)
                res.sn("nativeSkin")?.let { nativeSkin = it; AuthStore.applyNativeSkin(it) }
                res.sn("shareStyle")?.let { shareStyle = it; AuthStore.shareStyle = it }
                onSettingsChanged()
                toast("已保存")
            } catch (e: ApiException) { error = e.message ?: "保存失败" }
            catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        SectionTitle("全站界面风格")
        Column(Modifier.fillMaxWidth().softCard(skin)) {
            val opts = listOf("paper" to "暖纸手记", "obsidian" to "墨夜鎏金", "scrapbook" to "水彩手账", "xstyle" to "X 极简黑白")
            opts.forEachIndexed { idx, (id, name) ->
                val sw = skinById(id)
                PressBox(onClick = { save(JSONObject().put("nativeSkin", id)) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                    Row(Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp, 32.dp).background(sw.bg, RoundedCornerShape(8.dp)).border(1.dp, skin.line, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                            Box(Modifier.size(12.dp).background(sw.accent, CircleShape))
                        }
                        Text(name, color = skin.ink, fontSize = 15.sp, fontWeight = if (nativeSkin == id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f).padding(start = 12.dp))
                        if (nativeSkin == id) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(17.dp))
                    }
                }
                if (idx < opts.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
            }
        }
        SectionTitle("全站分享页风格")
        Column(Modifier.fillMaxWidth().softCard(skin)) {
            SHARE_THEMES.forEachIndexed { idx, t ->
                PressBox(onClick = { save(JSONObject().put("shareStyle", t.id)) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                    Row(Modifier.fillMaxWidth().height(54.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Row(Modifier.background(skin.deep, RoundedCornerShape(8.dp)).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            Box(Modifier.size(18.dp, 28.dp).background(Color(android.graphics.Color.parseColor(t.bg)), RoundedCornerShape(4.dp)))
                            Box(Modifier.size(14.dp, 28.dp).background(Color(android.graphics.Color.parseColor(t.accent)), RoundedCornerShape(4.dp)))
                        }
                        Text(t.label, color = skin.ink, fontSize = 15.sp, fontWeight = if (shareStyle == t.id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f).padding(start = 12.dp))
                        if (shareStyle == t.id) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(17.dp))
                    }
                }
                if (idx < SHARE_THEMES.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
            }
        }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun AccountSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var regMode by remember { mutableStateOf("open") }
    var regCode by remember { mutableStateOf("") }
    var titles by remember { mutableStateOf<List<TitleItem>>(emptyList()) }
    var newTitle by remember { mutableStateOf("") }
    var newTitleAdminOnly by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }

    suspend fun load() {
        try {
            val res = Api.get("/api/admin/settings")
            regMode = res.sn("regMode") ?: "open"
            regCode = res.s("regCode")
            titles = res.arr("titles").objs().map { TitleItem(it.s("id"), it.s("name"), it.i("admin_only")) }
        } catch (_: Exception) {}
    }
    LaunchedEffect(Unit) { load() }

    fun saveReg() {
        if (busy) return
        busy = true; error = ""; status = ""
        scope.launch {
            try {
                val res = Api.post("/api/admin/settings", JSONObject().put("regMode", regMode).put("regCode", regCode))
                regMode = res.sn("regMode") ?: regMode; regCode = res.s("regCode"); status = "已保存"; AuthStore.regMode = regMode
            } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        SectionTitle("注册方式")
        Column(Modifier.fillMaxWidth().softCard(skin)) {
            listOf("open" to "开放注册", "review" to "注册需审核", "code" to "需要邀请码").forEachIndexed { idx, (id, name) ->
                PressBox(onClick = { regMode = id }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                    Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(name, color = skin.ink, fontSize = 15.sp, fontWeight = if (regMode == id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                        if (regMode == id) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(17.dp))
                    }
                }
                if (idx < 2) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
            }
        }
        if (regMode == "code") {
            ZField(label = "邀请码", value = regCode, onValueChange = { regCode = it })
        }
        PrimaryButton(if (busy) "保存中…" else "保存注册方式", loading = busy, onClick = { saveReg() })
        SectionTitle("称号管理", "${titles.size} 个")
        Column(Modifier.fillMaxWidth().softCard(skin)) {
            titles.forEachIndexed { idx, item ->
                Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(item.name, color = skin.ink, fontSize = 15.sp)
                    if (item.adminOnly != 0) Text("仅管理员", color = skin.muted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 8.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp, vertical = 3.dp))
                    Spacer(Modifier.weight(1f))
                    PressBox(onClick = {
                        if (busy) return@PressBox
                        busy = true; error = ""
                        scope.launch {
                            try { Api.delete("/api/admin/titles/${item.id}"); load() } catch (e: ApiException) { error = e.message ?: "删除失败" } catch (e: Exception) { error = "删除失败，稍后再试" }
                            busy = false
                        }
                    }, modifier = Modifier.size(34.dp), pressedScale = 0.9f) { Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Delete, "删除称号", tint = skin.danger, modifier = Modifier.size(17.dp)) } }
                }
                if (idx < titles.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
            }
            if (titles.isEmpty()) Text("还没有称号", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(14.dp))
        }
        ZField(placeholder = "新称号", value = newTitle, onValueChange = { newTitle = it })
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("仅管理员可选", color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
            Switch(checked = newTitleAdminOnly, onCheckedChange = { newTitleAdminOnly = it }, colors = SwitchDefaults.colors(checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent))
        }
        PrimaryButton("添加称号", enabled = newTitle.trim().isNotEmpty() && !busy, onClick = {
            if (busy) return@PrimaryButton
            busy = true; error = ""
            scope.launch {
                try {
                    val res = Api.post("/api/admin/titles", JSONObject().put("name", newTitle.trim()).put("adminOnly", newTitleAdminOnly))
                    titles = res.arr("titles").objs().map { TitleItem(it.s("id"), it.s("name"), it.i("admin_only")) }
                    newTitle = ""; newTitleAdminOnly = false
                } catch (e: ApiException) { error = e.message ?: "添加失败" } catch (e: Exception) { error = "添加失败，稍后再试" }
                busy = false
            }
        })
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun AiSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var quota by remember { mutableStateOf<JSONObject?>(null) }
    var covers by remember { mutableStateOf<JSONObject?>(null) }
    var settings by remember { mutableStateOf<JSONObject?>(null) }
    var quotaBusy by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var coverRunning by remember { mutableStateOf(false) }
    var coverNote by remember { mutableStateOf("") }
    var coverError by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }
    var registerLimit by remember { mutableStateOf("0") }
    var loginLimit by remember { mutableStateOf("0") }
    var recoverLimit by remember { mutableStateOf("0") }
    var aiLimit by remember { mutableStateOf("0") }
    var photoLimit by remember { mutableStateOf("0") }
    var imageModel by remember { mutableStateOf("") }
    var aiCoverEnabled by remember { mutableStateOf(true) }
    var savingLimits by remember { mutableStateOf(false) }
    var coverCancelled by remember { mutableStateOf(false) }

    suspend fun loadQuota() {
        quotaBusy = true
        try { quota = Api.get("/api/admin/ai/quota", 20) } catch (_: Exception) {}
        quotaBusy = false
    }
    suspend fun loadCovers() {
        try { covers = Api.get("/api/admin/ai/covers", 20) } catch (_: Exception) {}
    }
    suspend fun loadSettings() {
        try {
            val res = Api.get("/api/admin/settings")
            settings = res
            val limits = res.optJSONObject("limits")
            registerLimit = (limits?.i("register") ?: 0).toString()
            loginLimit = (limits?.i("login") ?: 0).toString()
            recoverLimit = (limits?.i("recover") ?: 0).toString()
            aiLimit = (limits?.i("ai") ?: 0).toString()
            photoLimit = (limits?.i("photo") ?: 0).toString()
            imageModel = res.s("imageModel")
            aiCoverEnabled = if (res.has("aiCoverEnabled")) res.b("aiCoverEnabled") else true
        } catch (_: Exception) {}
    }
    LaunchedEffect(Unit) { loadSettings(); loadQuota(); loadCovers() }

    fun savePatch(body: JSONObject, okMsg: String) {
        if (busy) return
        busy = true; error = ""; status = ""
        scope.launch {
            try {
                val res = Api.post("/api/admin/settings", body)
                res.sn("imageModel")?.let { imageModel = it }
                if (res.has("aiCoverEnabled")) aiCoverEnabled = res.b("aiCoverEnabled")
                loadCovers(); status = okMsg
            } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        SectionTitle("豆包额度")
        val q = quota
        val balance = q?.optJSONObject("balance")
        Column(Modifier.fillMaxWidth().softCard(skin).padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("账户可用余额", color = skin.muted, fontSize = 12.sp)
                    Text("¥${"%.2f".format(balance?.d("available") ?: 0.0)}", color = skin.ink, fontSize = 30.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                }
                PressBox(onClick = { scope.launch { loadQuota() } }, enabled = !quotaBusy, pressedScale = 0.95f) {
                    Text(if (quotaBusy) "刷新中" else "刷新", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.deep, CircleShape).padding(horizontal = 12.dp, vertical = 7.dp))
                }
            }
            if (balance != null) Text("现金 ¥${"%.2f".format(balance.d("cash"))} · 冻结 ¥${"%.2f".format(balance.d("freeze"))} · 欠费 ¥${"%.2f".format(balance.d("arrears"))}", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
            if (q != null && q.has("configured") && !q.b("configured")) Text("还没有配置火山引擎账单密钥", color = skin.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            val qError = q?.s("error") ?: ""
            if (qError.isNotEmpty()) Text(qError, color = skin.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        }
        if (q != null) {
            val usage = q.optJSONObject("usage"); val today = usage?.optJSONObject("today"); val month = usage?.optJSONObject("month")
            val free = q.optJSONObject("free")
            Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                KvRow("本月识别", "${month?.i("calls") ?: 0} 次", skin)
                KvRow("本月 token", "${wan(month?.d("total")?.toLong() ?: 0L)} token", skin)
                Text("输入 ${wan(month?.d("prompt")?.toLong() ?: 0L)} · 输出 ${wan(month?.d("completion")?.toLong() ?: 0L)}", color = skin.muted, fontSize = 12.sp)
                KvRow("今天", "${today?.i("calls") ?: 0} 次" + if ((q.i("dailyLimit")) > 0) " / 上限 ${q.i("dailyLimit")} 次" else "", skin)
                KvRow("免费额度", if (free != null) "剩 ${wan(free.d("remaining").toLong())} / 共 ${wan(free.d("total").toLong())} token" else "—", skin)
                Text("已用 ${wan(free?.d("used")?.toLong() ?: 0L)} token", color = skin.muted, fontSize = 12.sp)
                KvRow("模型", q.s("model").ifEmpty { "—" }, skin)
            }
            val lite = q.optJSONObject("lite")
            if (lite != null) {
                Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text("复核模型", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    KvRow("免费额度", lite.optJSONObject("free")?.let { "剩 ${wan(it.d("remaining").toLong())} / 共 ${wan(it.d("total").toLong())} token" } ?: "—", skin)
                    KvRow("本月", "${lite.optJSONObject("usage")?.optJSONObject("month")?.i("calls") ?: 0} 次 · ${wan(lite.optJSONObject("usage")?.optJSONObject("month")?.d("total")?.toLong() ?: 0L)} token", skin)
                    KvRow("今天", "${lite.optJSONObject("usage")?.optJSONObject("today")?.i("calls") ?: 0} 次", skin)
                    KvRow("模型", lite.s("model").ifEmpty { "—" }, skin)
                }
            }
        }
        SectionTitle("频率限制")
        Text("填 0 表示不限制。注册、登录、恢复码按次/小时，AI 识别按次/天，照片上传按次/小时。", color = skin.muted, fontSize = 12.sp, lineHeight = 18.sp)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ZField(label = "注册", value = registerLimit, onValueChange = { registerLimit = it }, modifier = Modifier.weight(1f), minHeight = 42.dp, keyboardNumber = true)
                ZField(label = "登录", value = loginLimit, onValueChange = { loginLimit = it }, modifier = Modifier.weight(1f), minHeight = 42.dp, keyboardNumber = true)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ZField(label = "恢复码", value = recoverLimit, onValueChange = { recoverLimit = it }, modifier = Modifier.weight(1f), minHeight = 42.dp, keyboardNumber = true)
                ZField(label = "AI 识别", value = aiLimit, onValueChange = { aiLimit = it }, modifier = Modifier.weight(1f), minHeight = 42.dp, keyboardNumber = true)
            }
            ZField(label = "照片上传", value = photoLimit, onValueChange = { photoLimit = it }, minHeight = 42.dp, keyboardNumber = true)
        }
        PrimaryButton(if (savingLimits) "保存中…" else "保存频率限制", loading = savingLimits, onClick = {
            if (savingLimits) return@PrimaryButton
            savingLimits = true; error = ""
            scope.launch {
                try {
                    val limits = JSONObject().put("register", registerLimit.toIntOrNull() ?: 0).put("login", loginLimit.toIntOrNull() ?: 0)
                        .put("recover", recoverLimit.toIntOrNull() ?: 0).put("ai", aiLimit.toIntOrNull() ?: 0).put("photo", photoLimit.toIntOrNull() ?: 0)
                    val res = Api.post("/api/admin/settings", JSONObject().put("limits", limits))
                    val l = res.optJSONObject("limits")
                    if (l != null) {
                        registerLimit = l.i("register").toString(); loginLimit = l.i("login").toString(); recoverLimit = l.i("recover").toString()
                        aiLimit = l.i("ai").toString(); photoLimit = l.i("photo").toString()
                    }
                    status = "频率限制已保存"
                } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
                savingLimits = false
            }
        })
        SectionTitle("AI 配图")
        Text("配图模型 · Seedream", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        val coverModels = covers?.optJSONArray("models")?.objs()?.map { it.s("id") to it.s("label") }?.ifEmpty { null } ?: listOf("4.0" to "Seedream 4.0", "5.0-flash" to "Seedream 5.0-flash", "5.5" to "Seedream 5.5")
        Column(Modifier.fillMaxWidth().softCard(skin)) {
            coverModels.forEachIndexed { idx, (id, label) ->
                PressBox(onClick = { savePatch(JSONObject().put("imageModel", id), "AI 配图模型已切换") }, enabled = !busy && !coverRunning, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                    Row(Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(label, color = skin.ink, fontSize = 14.sp, fontWeight = if (imageModel == id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                        if (imageModel == id) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(16.dp))
                    }
                }
                if (idx < coverModels.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
            }
        }
        Text("4.0 有 200 张免费额度；5.0-flash（0.12 元/张）和 5.5（输出 0.13 元/张起 + 输入 0.05 元/张）没有免费额度，账户余额不足时无法调用。", color = skin.muted, fontSize = 12.sp, lineHeight = 18.sp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("AI 配图", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            SmallAction(if (aiCoverEnabled) "已开启" else "开启", skin) { savePatch(JSONObject().put("aiCoverEnabled", true), "AI 配图已开启") }
            Spacer(Modifier.width(8.dp))
            SmallAction(if (!aiCoverEnabled) "已停用" else "停用", skin) { savePatch(JSONObject().put("aiCoverEnabled", false), "AI 配图已停用") }
        }
        Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
            KvRow("无图菜谱", "${covers?.i("total") ?: 0} 道", skin)
            KvRow("待生成", "${covers?.i("missing") ?: 0} 道", skin)
            covers?.optJSONObject("quota")?.arr("models")?.objs()?.forEach { m ->
                val text = "${m.i("used")} 张" + if (m.has("freeTotal") && m.i("freeTotal") > 0) " · 免费剩 ${m.i("freeRemaining")} / ${m.i("freeTotal")}" else if (m.s("price").isNotBlank()) " · ${m.s("price")}" else ""
                KvRow(m.s("label"), text, skin)
            }
            if (coverRunning) {
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(coverNote, color = skin.muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    SmallAction("停止", skin) { coverCancelled = true }
                }
            }
            if (coverError.isNotEmpty()) Text(coverError, color = skin.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            val missing = covers?.i("missing") ?: 0
            PrimaryButton(if (coverRunning) "生成中…" else "一键补齐", enabled = missing > 0 && aiCoverEnabled && !busy && !coverRunning, onClick = {
                if (coverRunning || missing <= 0) return@PrimaryButton
                val targets = covers?.arr("items")?.objs()?.filter { !it.b("hasCover") } ?: emptyList()
                if (targets.isEmpty()) return@PrimaryButton
                coverRunning = true; coverCancelled = false; coverError = ""; error = ""
                scope.launch {
                    var done = 0
                    for (item in targets) {
                        if (coverCancelled) break
                        coverNote = "正在生成 $done/${targets.size} · ${item.s("title")}"
                        try {
                            Api.post("/api/admin/ai/covers", JSONObject().put("recipeId", item.s("id")).put("force", false), 120)
                            done += 1
                        } catch (e: ApiException) { coverError = "第 ${done + 1} 张失败：${e.message}"; break }
                        catch (e: Exception) { coverError = "第 ${done + 1} 张失败"; break }
                    }
                    coverRunning = false; coverNote = ""; loadCovers()
                }
            }, modifier = Modifier.padding(top = 10.dp))
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun KvRow(label: String, value: String, skin: Skin) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
        Text(value, color = skin.muted, fontSize = 13.sp)
    }
}

@Composable
private fun ContentSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var notice by remember { mutableStateOf<NoticeItem?>(null) }
    var noticeTitle by remember { mutableStateOf("") }
    var noticeBody by remember { mutableStateOf("") }
    var noticeOnce by remember { mutableStateOf(true) }
    var recEnabled by remember { mutableStateOf(false) }
    var recTitle by remember { mutableStateOf("") }
    var recText by remember { mutableStateOf("") }
    var recActionType by remember { mutableStateOf("none") }
    var recActionValue by remember { mutableStateOf("") }
    var recStartAt by remember { mutableStateOf(0.0) }
    var recEndAt by remember { mutableStateOf(0.0) }
    var actEnabled by remember { mutableStateOf(false) }
    var actTitle by remember { mutableStateOf("") }
    var actText by remember { mutableStateOf("") }
    var actButton by remember { mutableStateOf("") }
    var actActionType by remember { mutableStateOf("none") }
    var actActionValue by remember { mutableStateOf("") }
    var actOnce by remember { mutableStateOf(true) }
    var actStartAt by remember { mutableStateOf(0.0) }
    var actEndAt by remember { mutableStateOf(0.0) }
    var busy by remember { mutableStateOf(false) }
    var savingConfig by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }

    suspend fun load() {
        try { notice = parseNotice(Api.get("/api/admin/notice").optJSONObject("notice")) } catch (_: Exception) {}
        try {
            val cfg = parseSiteConfig(Api.get("/api/site/config").optJSONObject("siteConfig"))
            cfg?.recommend?.let { r ->
                recEnabled = r.enabled; recTitle = r.title; recText = r.text; recActionType = r.actionType; recActionValue = r.actionValue; recStartAt = r.startAt; recEndAt = r.endAt
            }
            cfg?.activity?.let { a ->
                actEnabled = a.enabled; actTitle = a.title; actText = a.text; actButton = a.buttonText; actActionType = a.actionType; actActionValue = a.actionValue; actOnce = a.once; actStartAt = a.startAt; actEndAt = a.endAt
            }
        } catch (_: Exception) {}
    }
    LaunchedEffect(Unit) { load() }

    @Composable
    fun ActionPicker(label: String, selected: String, onSelect: (String) -> Unit) {
        Column {
            Text(label, color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(bottom = 6.dp))
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("none" to "不跳转", "recipe" to "打开菜谱", "square" to "去广场", "url" to "打开链接").forEach { (k, v) ->
                    val on = selected == k
                    PressBox(onClick = { onSelect(k) }, pressedScale = 0.95f) {
                        Text(v, color = if (on) skin.onAccent else skin.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(if (on) skin.accent else skin.card, CircleShape).border(1.dp, if (on) Color.Transparent else skin.line, CircleShape).padding(horizontal = 11.dp, vertical = 7.dp))
                    }
                }
            }
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        SectionTitle("公告通知")
        Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp)) {
            val n = notice
            if (n != null && (n.title.isNotBlank() || n.body.isNotBlank())) {
                Text("当前公告", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                if (n.title.isNotBlank()) Text(n.title, color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                Text(n.body, color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 4.dp))
                GhostButton("清除公告", onClick = {
                    if (busy) return@GhostButton
                    busy = true; error = ""
                    scope.launch {
                        try { notice = parseNotice(Api.delete("/api/admin/notice").optJSONObject("notice")); status = "公告已清除" }
                        catch (e: ApiException) { error = e.message ?: "清除失败" } catch (e: Exception) { error = "清除失败，稍后再试" }
                        busy = false
                    }
                }, modifier = Modifier.padding(top = 10.dp))
            } else {
                Text("当前没有公告", color = skin.muted, fontSize = 13.sp)
            }
        }
        ZField(label = "公告标题", value = noticeTitle, onValueChange = { noticeTitle = it })
        ZField(label = "公告内容", value = noticeBody, onValueChange = { noticeBody = it }, singleLine = false, minHeight = 100.dp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("只弹一次（关闭后不再重复弹）", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Switch(checked = noticeOnce, onCheckedChange = { noticeOnce = it }, colors = SwitchDefaults.colors(checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent))
        }
        PrimaryButton(if (busy) "发布中…" else "发布公告", enabled = noticeBody.trim().isNotEmpty() && !busy, loading = busy, onClick = {
            if (busy) return@PrimaryButton
            busy = true; error = ""
            scope.launch {
                try {
                    val res = Api.post("/api/admin/notice", JSONObject().put("title", noticeTitle.trim()).put("body", noticeBody.trim()).put("once", noticeOnce))
                    notice = parseNotice(res.optJSONObject("notice")); noticeTitle = ""; noticeBody = ""; status = "公告已发布"
                } catch (e: ApiException) { error = e.message ?: "发布失败" } catch (e: Exception) { error = "发布失败，稍后再试" }
                busy = false
            }
        })

        SectionTitle("首页运营配置")
        Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Text("推荐位", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Switch(checked = recEnabled, onCheckedChange = { recEnabled = it }, colors = SwitchDefaults.colors(checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent)) }
            ZField(label = "标题", value = recTitle, onValueChange = { recTitle = it })
            ZField(label = "内容", value = recText, onValueChange = { recText = it }, singleLine = false, minHeight = 80.dp)
            ActionPicker("点击动作", recActionType) { recActionType = it }
            if (recActionType != "none") ZField(label = if (recActionType == "url") "链接地址" else if (recActionType == "recipe") "菜谱 ID" else "（可留空）", value = recActionValue, onValueChange = { recActionValue = it })
        }
        Column(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Text("活动弹窗", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f)); Switch(checked = actEnabled, onCheckedChange = { actEnabled = it }, colors = SwitchDefaults.colors(checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent)) }
            ZField(label = "标题", value = actTitle, onValueChange = { actTitle = it })
            ZField(label = "内容", value = actText, onValueChange = { actText = it }, singleLine = false, minHeight = 80.dp)
            ZField(label = "按钮文字", value = actButton, onValueChange = { actButton = it })
            ActionPicker("点击动作", actActionType) { actActionType = it }
            if (actActionType != "none") ZField(label = if (actActionType == "url") "链接地址" else if (actActionType == "recipe") "菜谱 ID" else "（可留空）", value = actActionValue, onValueChange = { actActionValue = it })
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("只显示一次（关闭后不再弹）", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                Switch(checked = actOnce, onCheckedChange = { actOnce = it }, colors = SwitchDefaults.colors(checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent))
            }
        }
        PrimaryButton(if (savingConfig) "保存中…" else "保存运营配置", loading = savingConfig, onClick = {
            if (savingConfig) return@PrimaryButton
            savingConfig = true; error = ""
            scope.launch {
                try {
                    val rec = JSONObject().put("enabled", recEnabled).put("title", recTitle.trim()).put("text", recText.trim()).put("actionType", recActionType).put("actionValue", recActionValue.trim()).put("startAt", recStartAt).put("endAt", recEndAt)
                    val act = JSONObject().put("enabled", actEnabled).put("title", actTitle.trim()).put("text", actText.trim()).put("buttonText", actButton.trim()).put("actionType", actActionType).put("actionValue", actActionValue.trim()).put("startAt", actStartAt).put("endAt", actEndAt).put("once", actOnce)
                    Api.post("/api/admin/site/config", JSONObject().put("siteConfig", JSONObject().put("recommend", rec).put("activity", act)))
                    status = "运营配置已保存"
                } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
                savingConfig = false
            }
        })
        Spacer(Modifier.height(24.dp))
    }
}
