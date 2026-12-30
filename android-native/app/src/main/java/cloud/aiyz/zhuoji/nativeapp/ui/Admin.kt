package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.roundToInt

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

enum class AdminSubKind(val title: String) { APPEARANCE("界面风格"), ACCOUNT("账号"), AI("AI 与额度"), CONTENT("内容"), CAROUSEL("广场轮播"), UPDATE("版本更新"), FEEDBACK("意见反馈") }

private data class CarouselDraft(
    val id: String = "",
    val enabled: Boolean = true,
    val tag: String = "",
    val title: String = "",
    val subtitle: String = "",
    val content: String = "",
    val image: String = ""
)

private val ADMIN_TABS = listOf("概览", "用户", "菜谱", "日志", "举报", "设置")

@OptIn(ExperimentalMaterial3Api::class)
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
    var expandedReportId by remember { mutableStateOf("") }
    var reportReply by remember { mutableStateOf("") }
    var logFilter by remember { mutableStateOf("all") }
    var pendingDeleteUser by remember { mutableStateOf<AdminUserRow?>(null) }
    var refreshing by remember { mutableStateOf(false) }

    suspend fun loadAll() {
        try { overview = Api.get("/api/admin/overview", 15) } catch (_: Exception) {}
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

    fun patchUser(id: String, body: JSONObject) {
        runAction { Api.post("/api/admin/users/$id", body) }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "管理员管理", backLabel = "我的", onBack = onBack)
            // 六段分类切换
            AdminSegmented(ADMIN_TABS, tab, skin, Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 8.dp)) { tab = it }
            if (error.isNotEmpty()) {
                Text(error, color = skin.danger, fontSize = 13.sp, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 8.dp))
            }
            Box(Modifier.fillMaxSize()) {
                PullToRefreshBox(
                    isRefreshing = refreshing,
                    onRefresh = {
                        if (!refreshing) scope.launch { refreshing = true; try { loadAll() } finally { refreshing = false } }
                    },
                    modifier = Modifier.fillMaxSize()
                ) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(top = 12.dp).padding(bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    when (tab) {
                        0 -> AdminOverviewTab(overview, skin)
                        1 -> {
                            SectionTitle("用户", "${users.size} 人")
                            users.forEach { u -> AdminUserCard(u, AuthStore.user?.id ?: "", busy, skin, onEditUser = onEditUser, onPatch = { body -> patchUser(u.id, body) }, onDelete = { pendingDeleteUser = u }) }
                        }
                        2 -> {
                            SectionTitle("菜谱", "${recipes.size} 道")
                            recipes.forEach { r ->
                                Row(
                                    Modifier.fillMaxWidth().lineCard(skin, 16.dp).padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(r.title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                            if (r.deleted != 0) AdminBadge("已隐藏", skin)
                                        }
                                        Text("作者 ${r.authorName.ifEmpty { "未知" }}", color = skin.muted, fontSize = 12.sp)
                                    }
                                    AdminActionButton(if (r.deleted != 0) "恢复" else "隐藏", skin, enabled = !busy) {
                                        runAction { Api.post("/api/admin/recipes/${r.id}", JSONObject().put("deleted", if (r.deleted != 0) 0 else 1)) }
                                    }
                                }
                            }
                        }
                        3 -> {
                            val filtered = logs.filter { l ->
                                when (logFilter) {
                                    "admin" -> ADMIN_ACTION_SET.contains(l.action)
                                    "user" -> !ADMIN_ACTION_SET.contains(l.action)
                                    else -> true
                                }
                            }
                            SectionTitle("操作日志", "最近 ${filtered.size} 条")
                            AdminSegmented(listOf("全部", "管理员", "用户"), listOf("all", "admin", "user").indexOf(logFilter).coerceAtLeast(0), skin, Modifier.fillMaxWidth().height(36.dp)) { logFilter = listOf("all", "admin", "user")[it] }
                            filtered.forEach { l ->
                                Column(
                                    Modifier.fillMaxWidth().lineCard(skin, 14.dp).padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(l.actorName.ifEmpty { "系统" }, color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                        Spacer(Modifier.width(8.dp))
                                        Text(actionLabel(l.action), color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                        Spacer(Modifier.weight(1f))
                                        Text(logTimeText(l.createdAt), color = skin.muted, fontSize = 11.sp)
                                    }
                                    val detail = listOf(l.target, l.detail).filter { it.isNotEmpty() }.joinToString(" · ")
                                    if (detail.isNotEmpty()) Text(detail, color = skin.muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        4 -> {
                            if (reports.isEmpty()) {
                                Text("还没有举报记录", color = skin.muted, fontSize = 14.sp, modifier = Modifier.fillMaxWidth().padding(top = 40.dp), textAlign = TextAlign.Center)
                            }
                            reports.forEach { r ->
                                val status = r.i("status")
                                val rid = r.s("id")
                                val isUserReport = r.s("targetType") == "user"
                                val expanded = expandedReportId == rid
                                val reply = r.s("reply")
                                Column(
                                    Modifier.fillMaxWidth().lineCard(skin, 18.dp).padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(r.s("reason"), color = skin.danger, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                        Spacer(Modifier.width(8.dp))
                                        Text(when (status) { 1 -> "已处理"; 2 -> "已忽略"; else -> "待处理" }, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        Spacer(Modifier.weight(1f))
                                        val t = r.d("createdAt")
                                        if (t > 0) Text(t.dateText(), color = skin.muted, fontSize = 11.sp)
                                    }
                                    Text(
                                        if (isUserReport) "举报用户：" + r.s("targetName").ifEmpty { "用户" } else r.s("recipeTitle").ifEmpty { "（菜谱已删除）" },
                                        color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold
                                    )
                                    if (isUserReport) {
                                        Text("举报人：${r.s("reporterNick").ifEmpty { r.s("reporterUsername").ifEmpty { "—" } }}", color = skin.muted, fontSize = 12.sp)
                                    } else {
                                        Text("作者：${r.s("authorName").ifEmpty { "—" }} · 举报人：${r.s("reporterNick").ifEmpty { r.s("reporterUsername").ifEmpty { "—" } }}", color = skin.muted, fontSize = 12.sp)
                                    }
                                    val detail = r.s("detail")
                                    if (detail.isNotEmpty()) Text(detail, color = skin.muted, fontSize = 12.sp)
                                    if (reply.isNotEmpty()) {
                                        Text("已回复举报人：$reply", color = skin.accent, fontSize = 12.5.sp, modifier = Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(10.dp)).padding(9.dp))
                                    }
                                    PressBox(onClick = {
                                        if (expanded) {
                                            expandedReportId = ""
                                        } else {
                                            expandedReportId = rid
                                            reportReply = reply
                                        }
                                    }, pressedScale = 0.97f) {
                                        Text(if (expanded) "收起处理" else "点击处理 / 回复举报人", color = skin.accent, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(vertical = 4.dp))
                                    }
                                    if (expanded) {
                                        AdminField(value = reportReply, onValueChange = { reportReply = it }, placeholder = "回复举报人（可不填）", singleLine = false, minHeight = 76.dp, fontSize = 14, padding = 10.dp)
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            PressBox(onClick = {
                                                if (busy) return@PressBox
                                                busy = true; error = ""
                                                scope.launch {
                                                    try { Api.handleReport(rid, "dismiss", false, reportReply.trim()); expandedReportId = ""; loadAll(); toast("已忽略举报") }
                                                    catch (e: ApiException) { error = e.message ?: "操作失败" } catch (_: Exception) { error = "操作失败，稍后再试" }
                                                    busy = false
                                                }
                                            }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                                                Box(Modifier.fillMaxWidth().height(40.dp).background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                                                    Text("忽略", color = skin.muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                            }
                                            PressBox(onClick = {
                                                if (busy) return@PressBox
                                                busy = true; error = ""
                                                scope.launch {
                                                    try { Api.handleReport(rid, "resolve", false, reportReply.trim()); expandedReportId = ""; loadAll(); toast("已处理举报") }
                                                    catch (e: ApiException) { error = e.message ?: "操作失败" } catch (_: Exception) { error = "操作失败，稍后再试" }
                                                    busy = false
                                                }
                                            }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                                                Box(Modifier.fillMaxWidth().height(40.dp).background(skin.accent, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                                                    Text("确认处理", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                            }
                                            if (!isUserReport) {
                                                PressBox(onClick = {
                                                    if (busy) return@PressBox
                                                    busy = true; error = ""
                                                    scope.launch {
                                                        try { Api.handleReport(rid, "resolve", true, reportReply.trim()); expandedReportId = ""; loadAll(); toast("已处理并隐藏菜谱") }
                                                        catch (e: ApiException) { error = e.message ?: "操作失败" } catch (_: Exception) { error = "操作失败，稍后再试" }
                                                        busy = false
                                                    }
                                                }, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                                                    Box(Modifier.fillMaxWidth().height(40.dp).background(skin.danger, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                                                        Text("隐藏菜谱并处理", color = skin.onAccent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        5 -> {
                            SectionTitle("管理员设置")
                            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                                val items = listOf(
                                    Triple("界面风格", "paintpalette", AdminSubKind.APPEARANCE),
                                    Triple("账号", "person.crop.circle", AdminSubKind.ACCOUNT),
                                    Triple("AI 与额度", "sparkles", AdminSubKind.AI),
                                    Triple("内容", "info.circle", AdminSubKind.CONTENT),
                                    Triple("广场轮播", "photo.on.rectangle", AdminSubKind.CAROUSEL),
                                    Triple("版本更新", "arrow.clockwise", AdminSubKind.UPDATE),
                                    Triple("意见反馈", "message", AdminSubKind.FEEDBACK)
                                )
                                items.forEachIndexed { idx, (title, icon, kind) ->
                                    PressBox(onClick = { onOpenSub(kind) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                                        Row(
                                            Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 14.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                                        ) {
                                            Box(Modifier.width(28.dp), contentAlignment = Alignment.CenterStart) {
                                                SfIcon(icon, tint = skin.accent, size = 18.dp, strokeWidth = 1.7f)
                                            }
                                            Text(title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
                                        }
                                    }
                                    if (idx < items.size - 1) HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 52.dp))
                                }
                            }
                        }
                    }
                }
                }
                if (loading && overview == null && tab == 0) {
                    CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.align(Alignment.Center))
                }
            }
        }
    }

    pendingDeleteUser?.let { u ->
        AdminChoiceSheet(
            title = "删除账号 ${u.username}？",
            message = "他加的菜谱会一起软删，管理员可以在菜谱页恢复。",
            skin = skin,
            options = listOf(Triple("删除账号", skin.danger, {
                pendingDeleteUser = null
                runAction { Api.delete("/api/admin/users/${u.id}") }
            })),
            onDismiss = { pendingDeleteUser = null }
        )
    }
}

@Composable
private fun AdminUserCard(
    user: AdminUserRow, myId: String, busy: Boolean, skin: Skin,
    onEditUser: (AdminUserRow) -> Unit,
    onPatch: (JSONObject) -> Unit,
    onDelete: () -> Unit
) {
    val isMe = user.id == myId
    Column(
        Modifier.fillMaxWidth().lineCard(skin, 18.dp).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            // 头像
            Box(Modifier.size(38.dp).clip(CircleShape).background(skin.deep).border(1.dp, skin.line, CircleShape), contentAlignment = Alignment.Center) {
                Text(
                    (user.nick.ifEmpty { user.username }).take(1).uppercase(),
                    color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif
                )
                val url = Api.avatarUrl(user.avatar)
                if (url != null) {
                    coil.compose.AsyncImage(model = url, contentDescription = null, contentScale = androidx.compose.ui.layout.ContentScale.Crop, modifier = Modifier.fillMaxSize())
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(user.nick.ifEmpty { user.username }, color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Text("@${user.username}", color = skin.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Spacer(Modifier.weight(1f))
                    if (user.role == "admin") AdminBadge("管理员", skin)
                    if (user.approved == 0) AdminBadge("待审核", skin)
                    if (user.status == 0) AdminBadge("已停用", skin)
                }
                Text("积分 ${user.points} · 菜谱 ${user.recipeCount}${if (user.title.isEmpty()) "" else " · 称号 ${user.title}"}", color = skin.muted, fontSize = 12.sp)
            }
        }
        if (busy) CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (user.approved == 0) {
                AdminActionButton("通过审核", skin, enabled = !busy) { onPatch(JSONObject().put("approved", 1)) }
            }
            if (!isMe) {
                AdminActionButton("编辑", skin, enabled = !busy) { onEditUser(user) }
                AdminActionButton(if (user.status == 0) "恢复账号" else "停用账号", skin, enabled = !busy) { onPatch(JSONObject().put("status", if (user.status == 0) 1 else 0)) }
                AdminActionButton(if (user.role == "admin") "撤销管理员" else "设为管理员", skin, enabled = !busy) { onPatch(JSONObject().put("role", if (user.role == "admin") "user" else "admin")) }
                AdminActionButton("删除", skin, danger = true, enabled = !busy) { onDelete() }
            }
        }
    }
}

@Composable
private fun AdminBadge(text: String, skin: Skin) {
    Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
        Text(text, color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun AdminActionButton(text: String, skin: Skin, danger: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, pressedScale = 0.94f) {
        Box(Modifier.height(32.dp).background(skin.deep, CircleShape).padding(horizontal = 11.dp), contentAlignment = Alignment.Center) {
            Text(text, color = (if (danger) skin.danger else skin.accent).copy(alpha = if (enabled) 1f else 0.45f), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun AdminSegmented(options: List<String>, selected: Int, skin: Skin, modifier: Modifier = Modifier, onSelect: (Int) -> Unit) {
    Row(
        modifier.height(if (options.size > 3) 36.dp else 36.dp).background(skin.deep, RoundedCornerShape(9.dp)).padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        options.forEachIndexed { idx, label ->
            val on = selected == idx
            PressBox(onClick = { onSelect(idx) }, modifier = Modifier.weight(1f).fillMaxHeight(), pressedScale = 0.985f) {
                Box(
                    Modifier.fillMaxSize()
                        .then(if (on) Modifier.background(skin.card, RoundedCornerShape(7.dp)) else Modifier),
                    contentAlignment = Alignment.Center
                ) {
                    Text(label, color = if (on) skin.ink else skin.muted, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else (if (options.size > 3) FontWeight.Normal else FontWeight.Medium), maxLines = 1)
                }
            }
        }
    }
}

@Composable
private fun AdminInfoRow(label: String, value: String, skin: Skin) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.Top
    ) {
        Text(label, color = skin.ink, fontSize = 14.sp)
        Spacer(Modifier.width(10.dp))
        Text(value, color = skin.muted, fontSize = 13.sp, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun AdminRowDivider(skin: Skin, start: Int = 14) {
    HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = start.dp))
}

@Composable
private fun AdminPanel(title: String, icon: String, skin: Skin, content: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.padding(start = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SfIcon(icon, tint = skin.muted, size = 14.dp, strokeWidth = 1.7f)
            Text(title, color = skin.muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
        Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp), content = content)
    }
}

private fun wan(value: Long): String = if (value >= 10000) "%.1f 万".format(value / 10000.0) else value.toString()
private fun wan(value: Int): String = wan(value.toLong())

@Composable
private fun AdminKpiCard(title: String, value: String, unit: String, skin: Skin, modifier: Modifier = Modifier) {
    Column(modifier.softCard(skin, 18.dp, shadow = true).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(value, color = skin.ink, fontSize = 26.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
            if (unit.isNotEmpty()) Text(unit, color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(bottom = 3.dp))
        }
    }
}

@Composable
private fun AdminFreeQuotaRow(label: String, free: JSONObject?, skin: Skin) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = skin.ink, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            if (free != null) {
                val remaining = free.d("remaining").toLong()
                val total = free.d("total").toLong()
                Text(if (remaining > 0) "剩 ${wan(remaining)} / 共 ${wan(total)} token" else "已用完（共 ${wan(total)} token）", color = skin.muted, fontSize = 13.sp)
            } else {
                Text("—", color = skin.muted, fontSize = 13.sp)
            }
        }
        val total = free?.d("total") ?: 0.0
        if (free != null && total > 0) {
            val frac = (free.d("remaining") / total).coerceIn(0.0, 1.0).toFloat()
            Box(Modifier.fillMaxWidth().height(6.dp).background(skin.accent.copy(alpha = 0.16f), CircleShape)) {
                Box(Modifier.fillMaxWidth(frac).height(6.dp).background(skin.accent, CircleShape))
            }
        }
    }
}

@Composable
private fun AdminTokenUsageAndCost(usage: JSONObject?, cost: JSONObject?, skin: Skin) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("累计已用", color = skin.ink, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Text("${wan(usage?.d("total")?.toLong() ?: 0L)} token", color = skin.muted, fontSize = 13.sp)
        }
        Text("输入 ${wan(usage?.d("prompt")?.toLong() ?: 0L)} · 输出 ${wan(usage?.d("completion")?.toLong() ?: 0L)}", color = skin.muted, fontSize = 11.sp)
        Text("估算花费 ¥${"%.2f".format(cost?.d("total") ?: 0.0)}", color = skin.ink, fontSize = 13.sp)
    }
}

@Composable
private fun AdminOverviewTab(ov: JSONObject?, skin: Skin) {
    if (ov == null) {
        Text("加载中…", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 20.dp))
        return
    }
    val today = ov.optJSONObject("today")
    val week = ov.optJSONObject("week")
    val month = ov.optJSONObject("month")
    val pending = ov.optJSONObject("pending")
    val storage = ov.optJSONObject("storage")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AdminKpiCard("今日新注册", "${today?.i("newUsers") ?: 0}", "", skin, Modifier.weight(1f))
        AdminKpiCard("今日识别", "${today?.i("scans") ?: 0}", "次", skin, Modifier.weight(1f))
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AdminKpiCard("今日新增菜谱", "${today?.i("newRecipes") ?: 0}", "", skin, Modifier.weight(1f))
        AdminKpiCard("7 天活跃", "${week?.i("active") ?: 0}", "人", skin, Modifier.weight(1f))
    }

    AdminPanel("本月识别", "sparkles", skin) {
        AdminInfoRow("次数", "${month?.i("calls") ?: 0} 次", skin)
        AdminRowDivider(skin)
        AdminInfoRow("token 用量", "${wan(month?.d("tokens")?.toLong() ?: 0L)} token", skin)
        AdminRowDivider(skin)
        WeekBarsPanel(week?.optJSONArray("days"), skin)
    }

    AdminPanel("待处理", "info.circle", skin) {
        AdminInfoRow("待审核账号", "${pending?.i("users") ?: 0} 个", skin)
        AdminRowDivider(skin)
        AdminInfoRow("已隐藏菜谱", "${pending?.i("hidden") ?: 0} 道", skin)
        AdminRowDivider(skin)
        val photos = storage?.i("photos") ?: ov.i("photos")
        val bytes = storage?.d("bytes") ?: 0.0
        AdminInfoRow("照片占用", "$photos 张 · ${(bytes / 1048576.0).roundToInt()} MB", skin)
    }

    val pro = ov.optJSONObject("aiPro")
    AdminPanel("豆包额度", "sparkles", skin) {
        AdminFreeQuotaRow("免费额度", pro?.optJSONObject("free"), skin)
        AdminRowDivider(skin)
        AdminTokenUsageAndCost(pro?.optJSONObject("usage")?.optJSONObject("all") ?: pro?.optJSONObject("usage")?.optJSONObject("month"), pro?.optJSONObject("cost"), skin)
        AdminRowDivider(skin)
        AdminInfoRow("本月识别", "${pro?.optJSONObject("usage")?.optJSONObject("month")?.i("calls") ?: 0} 次 · ${wan(pro?.optJSONObject("usage")?.optJSONObject("month")?.d("total")?.toLong() ?: 0L)} token", skin)
        AdminRowDivider(skin)
        AdminInfoRow("今天识别", "${pro?.optJSONObject("usage")?.optJSONObject("today")?.i("calls") ?: 0} 次", skin)
        AdminRowDivider(skin)
        AdminInfoRow("模型", pro?.s("model")?.ifEmpty { "—" } ?: "—", skin)
    }

    val lite = ov.optJSONObject("aiLite")
    AdminPanel("复核模型额度", "sparkles", skin) {
        AdminFreeQuotaRow("Lite 免费额度", lite?.optJSONObject("free"), skin)
        AdminRowDivider(skin)
        AdminTokenUsageAndCost(lite?.optJSONObject("usage")?.optJSONObject("all") ?: lite?.optJSONObject("usage")?.optJSONObject("month"), lite?.optJSONObject("cost"), skin)
        AdminRowDivider(skin)
        AdminInfoRow("本月复核", "${lite?.optJSONObject("usage")?.optJSONObject("month")?.i("calls") ?: 0} 次 · ${wan(lite?.optJSONObject("usage")?.optJSONObject("month")?.d("total")?.toLong() ?: 0L)} token", skin)
        AdminRowDivider(skin)
        AdminInfoRow("今天复核", "${lite?.optJSONObject("usage")?.optJSONObject("today")?.i("calls") ?: 0} 次", skin)
        AdminRowDivider(skin)
        AdminInfoRow("模型", lite?.s("model")?.ifEmpty { "—" } ?: "—", skin)
    }

    val aiImage = ov.optJSONObject("aiImage")
    AdminPanel("AI 配图额度", "sparkles", skin) {
        val models = aiImage?.optJSONArray("models")?.objs() ?: emptyList()
        models.forEachIndexed { idx, model ->
            val freeTotal = model.i("freeTotal")
            var text = if (freeTotal > 0) {
                if (model.i("freeRemaining") > 0) "剩 ${model.i("freeRemaining")} / 共 $freeTotal 张" else "已用完（共 $freeTotal 张）"
            } else "无免费额度 · 按量计费"
            val used = model.i("used")
            text += if (used > 0) " · 已用 $used 张" else " · 未使用"
            if (model.has("cost")) text += " · 估算花费 ¥${"%.2f".format(model.d("cost"))}"
            AdminInfoRow(model.s("label"), text, skin)
            if (idx < models.size - 1) AdminRowDivider(skin)
        }
        if (models.isNotEmpty()) AdminRowDivider(skin)
        val imageId = aiImage?.s("imageModel") ?: ""
        val current = models.firstOrNull { it.s("id") == imageId }?.s("label") ?: imageId.ifEmpty { "—" }
        AdminInfoRow("当前模型", current, skin)
    }
}

@Composable
private fun WeekBarsPanel(daysArr: org.json.JSONArray?, skin: Skin) {
    val days = daysArr?.objs() ?: emptyList()
    val maxCalls = max(1, days.maxOfOrNull { it.i("calls") } ?: 1)
    val total = days.sumOf { it.i("calls") }
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("最近 7 天", color = skin.ink, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Text("共 $total 次", color = skin.muted, fontSize = 13.sp)
        }
        Row(Modifier.fillMaxWidth().height(84.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            days.forEachIndexed { idx, day ->
                val calls = day.i("calls")
                val h = max(5, (calls.toFloat() / maxCalls * 56).toInt())
                Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.Bottom)) {
                    Box(Modifier.fillMaxWidth().height(h.dp).background(if (idx == days.size - 1) skin.accent else skin.accent.copy(alpha = 0.22f), RoundedCornerShape(6.dp)))
                    Text(weekDayLabel(day, idx, days.size), color = skin.muted, fontSize = 10.sp)
                }
            }
        }
    }
}

private fun weekDayLabel(day: JSONObject, index: Int, total: Int): String {
    if (index == total - 1) return "今"
    val start = day.d("start")
    val sdf = SimpleDateFormat("u", Locale.US).apply { timeZone = TimeZone.getTimeZone("Asia/Shanghai") }
    val weekdays = listOf("一", "二", "三", "四", "五", "六", "日")
    val n = try { sdf.format(Date(start.toLong())).toIntOrNull() ?: 1 } catch (_: Exception) { 1 }
    return "周" + weekdays[(n - 1).coerceIn(0, 6)]
}

private val ADMIN_ACTION_SET = setOf(
    "user.update", "user.delete", "recipe.hide", "recipe.restore", "notice.send", "notice.clear",
    "settings.update", "title.add", "title.delete",
    "feedback.handle", "feedback.delete"
)

private fun actionLabel(action: String): String = mapOf(
    "user.update" to "修改用户",
    "user.delete" to "删除用户",
    "recipe.hide" to "隐藏菜谱",
    "recipe.restore" to "恢复菜谱",
    "notice.send" to "发布公告",
    "notice.clear" to "撤回公告",
    "settings.update" to "修改站点设置",
    "title.add" to "新增称号",
    "title.delete" to "删除称号",
    "feedback.submit" to "提交意见反馈",
    "feedback.handle" to "处理意见反馈",
    "feedback.delete" to "删除意见反馈",
    "auth.register" to "注册账号",
    "auth.login" to "登录",
    "auth.recover" to "恢复码重设密码",
    "ai.scan" to "拍照识别",
    "ai.import" to "抖音图文导入",
    "ai.formula" to "配料表反推",
    "recipe.add" to "新加菜谱",
    "recipe.edit" to "编辑菜谱",
    "recipe.copy" to "收藏菜谱",
    "recipe.delete" to "删除菜谱",
    "ai.cover" to "AI 生成配图"
)[action] ?: action

private fun logTimeText(at: Double): String {
    if (at <= 0.0) return ""
    val millis = if (at > 10_000_000_000.0) at.toLong() else (at * 1000).toLong()
    return SimpleDateFormat("M/d HH:mm", Locale.CHINA).format(Date(millis))
}

@Composable
private fun AdminChoiceSheet(
    title: String, message: String, skin: Skin,
    options: List<Triple<String, Color, () -> Unit>>,
    onDismiss: () -> Unit
) {
    ZhuSheet(onDismiss = onDismiss) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, color = skin.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            Text(message, color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
            Column(Modifier.fillMaxWidth().lineCard(skin, 16.dp)) {
                options.forEachIndexed { idx, (label, color, action) ->
                    PressBox(onClick = action, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                        Box(Modifier.fillMaxWidth().height(52.dp), contentAlignment = Alignment.Center) {
                            Text(label, color = color, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    if (idx < options.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(horizontal = 14.dp))
                }
            }
            PressBox(onClick = onDismiss, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                Box(Modifier.fillMaxWidth().height(52.dp).lineCard(skin, 16.dp), contentAlignment = Alignment.Center) {
                    Text("取消", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
private fun AdminField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String = "",
    modifier: Modifier = Modifier,
    minHeight: Dp = 46.dp,
    fontSize: Int = 15,
    singleLine: Boolean = true,
    keyboardNumber: Boolean = false,
    padding: Dp = 12.dp
) {
    val skin = LocalSkin.current
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = singleLine,
        textStyle = TextStyle(color = skin.ink, fontSize = fontSize.sp, lineHeight = (fontSize + 6).sp),
        cursorBrush = SolidColor(skin.accent),
        keyboardOptions = KeyboardOptions(keyboardType = if (keyboardNumber) KeyboardType.Number else KeyboardType.Text),
        modifier = modifier,
        decorationBox = { inner ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = minHeight)
                    .background(skin.card, RoundedCornerShape(12.dp))
                    .border(1.dp, skin.line, RoundedCornerShape(12.dp))
                    .padding(horizontal = padding, vertical = if (singleLine) 0.dp else 10.dp),
                contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart
            ) {
                if (value.isEmpty() && placeholder.isNotEmpty()) Text(placeholder, color = skin.muted.copy(alpha = 0.75f), fontSize = fontSize.sp)
                inner()
            }
        }
    )
}

@Composable
private fun AdminSwitch(checked: Boolean, onChange: (Boolean) -> Unit, skin: Skin) {
    Switch(
        checked = checked, onCheckedChange = onChange,
        colors = SwitchDefaults.colors(
            checkedThumbColor = skin.onAccent, checkedTrackColor = skin.accent,
            uncheckedThumbColor = skin.muted, uncheckedTrackColor = skin.deep
        )
    )
}

@Composable
private fun AdminSelect(
    label: String, options: List<Pair<String, String>>, selected: String, skin: Skin, onSelect: (String) -> Unit
) {
    var open by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.first == selected }?.second ?: options.firstOrNull()?.second ?: ""
    Box {
        Row(
            Modifier.fillMaxWidth().height(46.dp).background(skin.card, RoundedCornerShape(12.dp))
                .border(1.dp, skin.line, RoundedCornerShape(12.dp))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { open = true }
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, color = skin.ink, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Text(selectedLabel, color = skin.muted, fontSize = 14.sp)
            Spacer(Modifier.width(4.dp))
            SfIcon(if (open) "chevron.up" else "chevron.down", tint = skin.muted, size = 12.dp, strokeWidth = 2.2f)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }, containerColor = skin.card) {
            options.forEach { (value, text) ->
                DropdownMenuItem(
                    text = { Text(text, color = if (value == selected) skin.accent else skin.ink, fontSize = 15.sp) },
                    onClick = { open = false; onSelect(value) }
                )
            }
        }
    }
}

// ── 管理员编辑用户 ──────────────────────────────────────────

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

    fun save() {
        if (saving) return
        error = ""
        val newUsername = username.trim()
        if (newUsername.length < 2) { error = "用户名格式不对"; return }
        if (password.isNotEmpty() && password.length < 6) { error = "新密码至少 6 位"; return }
        val newPoints = points.trim().toIntOrNull() ?: run { error = "积分要填数字"; return }
        saving = true
        scope.launch {
            try {
                val body = JSONObject()
                if (newUsername != user.username) body.put("username", newUsername)
                if (newPoints != user.points) body.put("points", newPoints)
                if (title != user.title) body.put("title", title)
                if (password.isNotEmpty()) body.put("password", password)
                Api.post("/api/admin/users/${user.id}", body)
                onSaved(); onBack()
            } catch (e: ApiException) { error = e.message ?: "保存失败" }
            catch (e: Exception) { error = "保存失败，稍后再试" }
            saving = false
        }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "编辑用户", backLabel = "管理员管理", onBack = onBack, actions = {
                PressBox(onClick = { save() }, enabled = !saving, pressedScale = 0.94f) {
                    Text("保存", color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp))
                }
            })
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("用户名", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    AdminField(value = username, onValueChange = { username = it }, placeholder = "用户名", fontSize = 15, minHeight = 46.dp)
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("积分", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    AdminField(value = points, onValueChange = { points = it }, placeholder = "积分", keyboardNumber = true, fontSize = 15, minHeight = 46.dp)
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("称号", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    AdminSelect(
                        label = "称号",
                        options = listOf("" to "不显示称号") + titles.map { it.name to it.name },
                        selected = title, skin = skin
                    ) { title = it }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("重置密码（留空不改，至少 6 位）", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    AdminField(value = password, onValueChange = { password = it }, placeholder = "新密码", fontSize = 15, minHeight = 46.dp)
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
fun AdminSubScreen(kind: AdminSubKind, onBack: () -> Unit, onSettingsChanged: () -> Unit) {
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = kind.title, backLabel = "管理员管理", onBack = onBack)
            when (kind) {
                AdminSubKind.APPEARANCE -> AppearanceSub(onSettingsChanged)
                AdminSubKind.ACCOUNT -> AccountSub()
                AdminSubKind.AI -> AiSub()
                AdminSubKind.CONTENT -> ContentSub()
                AdminSubKind.CAROUSEL -> CarouselSub()
                AdminSubKind.UPDATE -> UpdateSub()
                AdminSubKind.FEEDBACK -> FeedbackSub()
            }
        }
    }
}

@Composable
private fun AppearanceSub(onSettingsChanged: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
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
            } catch (e: ApiException) { error = e.message ?: "保存失败" }
            catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionTitle("全站界面风格")
            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                val opts = listOf("paper" to "暖纸手记", "obsidian" to "墨夜鎏金", "scrapbook" to "水彩手账", "xstyle" to "X 极简黑白")
                opts.forEachIndexed { idx, (id, name) ->
                    val sw = skinById(id)
                    PressBox(onClick = { save(JSONObject().put("nativeSkin", id)) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                        Row(
                            Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Box(
                                Modifier.size(38.dp, 32.dp).background(sw.bg, RoundedCornerShape(8.dp)).border(1.dp, skin.line, RoundedCornerShape(8.dp)),
                                contentAlignment = Alignment.Center
                            ) { Box(Modifier.size(12.dp).background(sw.accent, CircleShape)) }
                            Text(name, color = skin.ink, fontSize = 15.sp, fontWeight = if (nativeSkin == id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                            if (nativeSkin == id) SfIcon("checkmark", tint = skin.accent, size = 14.dp, strokeWidth = 2.4f)
                        }
                    }
                    if (idx < opts.size - 1) AdminRowDivider(skin)
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionTitle("全站分享页风格")
            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                SHARE_THEMES.forEachIndexed { idx, t ->
                    PressBox(onClick = { save(JSONObject().put("shareStyle", t.id)) }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                        Row(
                            Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Row(
                                Modifier.background(skin.deep, RoundedCornerShape(8.dp)).padding(3.dp),
                                horizontalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Box(Modifier.size(18.dp, 28.dp).background(Color(android.graphics.Color.parseColor(t.bg)), RoundedCornerShape(4.dp)))
                                Box(Modifier.size(14.dp, 28.dp).background(Color(android.graphics.Color.parseColor(t.accent)), RoundedCornerShape(4.dp)))
                            }
                            Text(t.label, color = skin.ink, fontSize = 15.sp, fontWeight = if (shareStyle == t.id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                            if (shareStyle == t.id) SfIcon("checkmark", tint = skin.accent, size = 14.dp, strokeWidth = 2.4f)
                        }
                    }
                    if (idx < SHARE_THEMES.size - 1) AdminRowDivider(skin)
                }
            }
        }
        if (busy) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(24.dp)) }
        Spacer(Modifier.height(16.dp))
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
                regMode = res.sn("regMode") ?: regMode; regCode = res.s("regCode"); toast("已保存"); AuthStore.regMode = regMode
                delay(1500)
            } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionTitle("注册方式")
            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                val modes = listOf("open" to "直接注册", "code" to "邀请码注册", "review" to "管理员审核")
                modes.forEachIndexed { idx, (id, name) ->
                    PressBox(onClick = { regMode = id }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                        Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(name, color = skin.ink, fontSize = 15.sp, fontWeight = if (regMode == id) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                            if (regMode == id) SfIcon("checkmark", tint = skin.accent, size = 14.dp, strokeWidth = 2.4f)
                        }
                    }
                    if (idx < modes.size - 1) AdminRowDivider(skin)
                }
            }
            if (regMode == "code") {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    AdminField(value = regCode, onValueChange = { regCode = it }, placeholder = "邀请码", modifier = Modifier.weight(1f))
                    PressBox(onClick = { saveReg() }, enabled = !busy, pressedScale = 0.985f) {
                        Box(Modifier.height(46.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 18.dp), contentAlignment = Alignment.Center) {
                            Text("保存", color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            } else {
                AdminFullButton(if (busy) "保存中…" else "保存注册方式", skin, enabled = !busy) { saveReg() }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionTitle("称号管理", "${titles.size} 个")
            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                titles.forEachIndexed { idx, item ->
                    Row(
                        Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(item.name, color = skin.ink, fontSize = 15.sp)
                        if (item.adminOnly != 0) {
                            Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
                                Text("仅管理员", color = skin.muted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        PressBox(onClick = {
                            if (busy) return@PressBox
                            busy = true; error = ""
                            scope.launch {
                                try { Api.delete("/api/admin/titles/${item.id}"); load() }
                                catch (e: ApiException) { error = e.message ?: "删除失败" } catch (e: Exception) { error = "删除失败，稍后再试" }
                                busy = false
                            }
                        }, enabled = !busy, modifier = Modifier.size(32.dp), pressedScale = 0.9f) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                SfIcon("trash", tint = skin.danger.copy(alpha = if (busy) 0.4f else 1f), size = 16.dp, strokeWidth = 1.7f)
                            }
                        }
                    }
                    if (idx < titles.size - 1) AdminRowDivider(skin)
                }
                if (titles.isEmpty()) Text("还没有称号", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(14.dp))
            }
            AdminField(value = newTitle, onValueChange = { newTitle = it }, placeholder = "新称号")
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("仅管理员可选", color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
                AdminSwitch(newTitleAdminOnly, { newTitleAdminOnly = it }, skin)
            }
            AdminFullButton("添加称号", skin, enabled = newTitle.trim().isNotEmpty() && !busy) {
                if (busy) return@AdminFullButton
                val name = newTitle.trim()
                if (name.isEmpty()) return@AdminFullButton
                busy = true; error = ""
                scope.launch {
                    try {
                        val res = Api.post("/api/admin/titles", JSONObject().put("name", name).put("adminOnly", newTitleAdminOnly))
                        titles = res.arr("titles").objs().map { TitleItem(it.s("id"), it.s("name"), it.i("admin_only")) }
                        newTitle = ""; newTitleAdminOnly = false
                    } catch (e: ApiException) { error = e.message ?: "添加失败" } catch (e: Exception) { error = "添加失败，稍后再试" }
                    busy = false
                }
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun AdminFullButton(text: String, skin: Skin, enabled: Boolean = true, onClick: () -> Unit) {
    PressBox(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
        Box(
            Modifier.fillMaxWidth().height(46.dp).background(if (enabled) skin.accent else skin.muted.copy(alpha = 0.45f), RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center
        ) { Text(text, color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
    }
}

@Composable
private fun AiSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var quota by remember { mutableStateOf<JSONObject?>(null) }
    var covers by remember { mutableStateOf<JSONObject?>(null) }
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

    suspend fun loadQuota(silent: Boolean = false) {
        if (!silent) quotaBusy = true
        try { quota = Api.get("/api/admin/ai/quota", 20) } catch (_: Exception) {}
        if (!silent) quotaBusy = false
    }
    suspend fun loadCovers() {
        try { covers = Api.get("/api/admin/ai/covers", 20) } catch (_: Exception) {}
    }
    suspend fun loadSettings() {
        try {
            val res = Api.get("/api/admin/settings")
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
    LaunchedEffect(Unit) {
        while (true) {
            delay(15000)
            loadQuota(silent = true)
        }
    }

    fun savePatch(body: JSONObject, okMsg: String) {
        if (busy) return
        busy = true; error = ""; status = ""
        scope.launch {
            try {
                val res = Api.post("/api/admin/settings", body)
                res.sn("imageModel")?.let { imageModel = it }
                if (res.has("aiCoverEnabled")) aiCoverEnabled = res.b("aiCoverEnabled")
                loadCovers(); toast(okMsg)
            } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
            busy = false
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        val q = quota

        // 豆包额度
        AdminPanel("豆包额度", "sparkles", skin) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("账户可用余额", color = skin.muted, fontSize = 11.sp)
                    val avail = q?.optJSONObject("balance")?.d("available") ?: 0.0
                    val balArrears = q?.optJSONObject("balance")?.d("arrears") ?: 0.0
                    Text("¥${"%.2f".format(avail)}", color = if (avail < 0 || balArrears > 0) skin.danger else skin.ink, fontSize = 30.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                }
                PressBox(onClick = { scope.launch { loadQuota() } }, enabled = !quotaBusy, pressedScale = 0.95f) {
                    Box(Modifier.height(34.dp).background(skin.deep, CircleShape).padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                        Text(if (quotaBusy) "刷新中" else "刷新", color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            val balance = q?.optJSONObject("balance")
            if (balance != null) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp).padding(bottom = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    val muted = skin.muted
                    val arrears = balance.d("arrears")
                    Text("现金 ¥${"%.2f".format(balance.d("cash"))}", color = muted, fontSize = 11.sp)
                    Text("冻结 ¥${"%.2f".format(balance.d("freeze"))}", color = muted, fontSize = 11.sp)
                    Text("欠费 ¥${"%.2f".format(arrears)}", color = if (arrears > 0) skin.danger else muted, fontSize = 11.sp)
                }
            }
            if (q != null && q.has("configured") && !q.b("configured")) {
                AdminRowDivider(skin)
                AdminNoteRow("还没配火山引擎的 AK/SK，看不到真实余额。在控制台建一对访问密钥、只给「账单只读」权限，再把 AK 和 SK 写进 Worker 的 VOLC_AK / VOLC_SK 就行。", skin)
            }
            if (balance != null && (balance.d("available") < 0 || balance.d("arrears") > 0)) {
                AdminRowDivider(skin)
                AdminNoteRow("账户已欠费：可用余额 ¥${"%.2f".format(balance.d("available"))}，欠费 ¥${"%.2f".format(balance.d("arrears"))}。方舟已无法继续调用，请尽快到火山引擎费用中心充值。", skin, warn = true)
            } else if (balance != null && balance.d("available") == 0.0) {
                AdminRowDivider(skin)
                AdminNoteRow("可用余额是 0，后续调用会失败，请及时到火山引擎费用中心充值。", skin, warn = true)
            }
            val qError = q?.s("error") ?: ""
            if (qError.isNotEmpty()) {
                AdminRowDivider(skin)
                AdminNoteRow("查余额失败：$qError", skin, warn = true)
            }
            AdminRowDivider(skin)
            AdminInfoRow("本月识别", "${q?.optJSONObject("usage")?.optJSONObject("month")?.i("calls") ?: 0} 次", skin)
            AdminRowDivider(skin)
            val todayCalls = q?.optJSONObject("usage")?.optJSONObject("today")?.i("calls") ?: 0
            val dailyLimit = q?.i("dailyLimit") ?: 0
            AdminInfoRow("今天", "$todayCalls 次" + if (dailyLimit > 0) " / 上限 $dailyLimit 次" else "", skin)
            AdminRowDivider(skin)
            AdminFreeQuotaRow("免费额度", q?.optJSONObject("free"), skin)
            AdminRowDivider(skin)
            AdminTokenUsageAndCost(q?.optJSONObject("usage")?.optJSONObject("all") ?: q?.optJSONObject("usage")?.optJSONObject("month"), q?.optJSONObject("cost"), skin)
            AdminRowDivider(skin)
            AdminInfoRow("模型", q?.s("model")?.ifEmpty { "—" } ?: "—", skin)
            AdminRowDivider(skin)
            AdminNoteRow("余额与欠费实时取自火山引擎账单接口；token 用量按本地记账汇总，估算花费按官方单价计算（输入 ¥6 / 输出 ¥30 每百万 token），实际以火山账单为准。免费额度接口查不到实时余量，这里按初始额度和本地记账推算。", skin)
        }

        // 复核模型额度
        val lite = q?.optJSONObject("lite")
        AdminPanel("复核模型额度", "sparkles", skin) {
            AdminFreeQuotaRow("免费额度", lite?.optJSONObject("free"), skin)
            AdminRowDivider(skin)
            AdminTokenUsageAndCost(lite?.optJSONObject("usage")?.optJSONObject("all") ?: lite?.optJSONObject("usage")?.optJSONObject("month"), lite?.optJSONObject("cost"), skin)
            AdminRowDivider(skin)
            AdminInfoRow("本月复核", "${lite?.optJSONObject("usage")?.optJSONObject("month")?.i("calls") ?: 0} 次 · ${wan(lite?.optJSONObject("usage")?.optJSONObject("month")?.d("total")?.toLong() ?: 0L)} token", skin)
            AdminRowDivider(skin)
            AdminInfoRow("今天", "${lite?.optJSONObject("usage")?.optJSONObject("today")?.i("calls") ?: 0} 次", skin)
            AdminRowDivider(skin)
            AdminInfoRow("模型", lite?.s("model")?.ifEmpty { "—" } ?: "—", skin)
            AdminRowDivider(skin)
            AdminNoteRow("复核模型用 Lite，只在「配料表反推料汁」里读标签结构化数据做配方复核，不读图。它也有 50 万 token 免费额度，超出后输入 0.8 / 输出 2.7 元每百万 token 计费；这里实时显示它单独消耗的 token 与估算花费。", skin)
        }

        // 频率限制
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionTitle("频率限制")
            Text("填 0 表示不限制。注册、登录、恢复码按次/小时，AI 识别按次/天，照片上传按次/小时。", color = skin.muted, fontSize = 12.sp, lineHeight = 18.sp)
            Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                val rows = listOf(
                    Triple("注册", registerLimit) { v: String -> registerLimit = v },
                    Triple("登录", loginLimit) { v: String -> loginLimit = v },
                    Triple("恢复码", recoverLimit) { v: String -> recoverLimit = v },
                    Triple("AI 识别", aiLimit) { v: String -> aiLimit = v },
                    Triple("照片上传", photoLimit) { v: String -> photoLimit = v }
                )
                rows.forEachIndexed { idx, (label, value, setter) ->
                    AdminLimitRow(label, value, setter, skin)
                    if (idx < rows.size - 1) AdminRowDivider(skin)
                }
            }
            AdminFullButton(if (savingLimits) "保存中…" else "保存频率限制", skin, enabled = !savingLimits) {
                if (savingLimits) return@AdminFullButton
                savingLimits = true; error = ""
                scope.launch {
                    try {
                        val limits = JSONObject()
                            .put("register", registerLimit.toIntOrNull() ?: 0)
                            .put("login", loginLimit.toIntOrNull() ?: 0)
                            .put("recover", recoverLimit.toIntOrNull() ?: 0)
                            .put("ai", aiLimit.toIntOrNull() ?: 0)
                            .put("photo", photoLimit.toIntOrNull() ?: 0)
                        val res = Api.post("/api/admin/settings", JSONObject().put("limits", limits))
                        val l = res.optJSONObject("limits")
                        if (l != null) {
                            registerLimit = l.i("register").toString(); loginLimit = l.i("login").toString(); recoverLimit = l.i("recover").toString()
                            aiLimit = l.i("ai").toString(); photoLimit = l.i("photo").toString()
                        }
                        toast("频率限制已保存")
                    } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
                    savingLimits = false
                }
            }
        }

        // AI 配图
        AdminPanel("AI 配图", "photo", skin) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("配图模型 · Seedream", color = skin.ink, fontSize = 14.sp)
                val coverModels = covers?.optJSONArray("models")?.objs()?.map { it.s("id") to it.s("label") }?.ifEmpty { null }
                    ?: listOf("4.0" to "Seedream 4.0", "5.0-flash" to "Seedream 5.0-flash", "5.5" to "Seedream 5.5")
                Row(Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(9.dp)).padding(2.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    coverModels.forEach { (id, label) ->
                        val on = imageModel == id
                        PressBox(onClick = { savePatch(JSONObject().put("imageModel", id), "AI 配图模型已切换") }, enabled = !busy && !coverRunning && !on, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                            Box(Modifier.fillMaxWidth().height(34.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(7.dp)), contentAlignment = Alignment.Center) {
                                Text(id.ifEmpty { label.removePrefix("Seedream ") }, color = if (on) skin.ink else skin.muted, fontSize = 12.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium)
                            }
                        }
                    }
                }
                Text("4.0 有 200 张免费额度；5.0-flash（0.12 元/张）和 5.5（输出 0.13 元/张起 + 输入 0.05 元/张）没有免费额度，账户余额不足时无法调用。", color = skin.muted, fontSize = 11.sp, lineHeight = 16.sp)
            }
            AdminRowDivider(skin)
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("AI 配图", color = skin.ink, fontSize = 14.sp)
                Row(Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(9.dp)).padding(2.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    listOf(true to "开启", false to "停用").forEach { (value, label) ->
                        val on = aiCoverEnabled == value
                        PressBox(onClick = { savePatch(JSONObject().put("aiCoverEnabled", value), if (value) "AI 配图已开启" else "AI 配图已停用") }, enabled = !busy && !coverRunning && !on, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                            Box(Modifier.fillMaxWidth().height(34.dp).background(if (on) skin.card else Color.Transparent, RoundedCornerShape(7.dp)), contentAlignment = Alignment.Center) {
                                Text(label, color = if (on) skin.ink else skin.muted, fontSize = 12.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium)
                            }
                        }
                    }
                }
            }
            AdminRowDivider(skin)
            AdminInfoRow("无图菜谱", "${covers?.i("total") ?: 0} 道", skin)
            AdminRowDivider(skin)
            AdminInfoRow("待生成", "${covers?.i("missing") ?: 0} 道", skin)
            covers?.optJSONObject("quota")?.optJSONArray("models")?.objs()?.forEach { m ->
                AdminRowDivider(skin)
                val freeTotal = m.i("freeTotal")
                var text = if (freeTotal > 0) {
                    if (m.i("freeRemaining") > 0) "剩 ${m.i("freeRemaining")} / 共 $freeTotal 张" else "已用完（共 $freeTotal 张）"
                } else "无免费额度 · 按量计费"
                val used = m.i("used")
                text += if (used > 0) " · 已用 $used 张" else " · 未使用"
                if (m.has("cost")) text += " · 估算花费 ¥${"%.2f".format(m.d("cost"))}"
                AdminInfoRow(m.s("label"), text, skin)
            }
            AdminRowDivider(skin)
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (coverRunning) {
                        PressBox(onClick = { coverCancelled = true }, pressedScale = 0.95f) {
                            Box(Modifier.height(36.dp).background(skin.deep, CircleShape).padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                                Text("停止", color = skin.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Text(coverNote, color = skin.muted, fontSize = 12.sp)
                    } else {
                        val missing = covers?.i("missing") ?: 0
                        val enabled = missing > 0 && aiCoverEnabled && !busy
                        PressBox(onClick = {
                            if (coverRunning || missing <= 0) return@PressBox
                            val targets = covers?.arr("items")?.objs()?.filter { !it.b("hasCover") } ?: emptyList()
                            if (targets.isEmpty()) return@PressBox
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
                        }, enabled = enabled, pressedScale = 0.95f) {
                            Box(Modifier.height(36.dp).background(if (enabled) skin.accent else skin.muted.copy(alpha = 0.45f), CircleShape).padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                                Text("一键补齐", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    Spacer(Modifier.weight(1f))
                }
                if (coverError.isNotEmpty()) Text(coverError, color = skin.danger, fontSize = 12.sp)
            }
            val items = covers?.arr("items")?.objs() ?: emptyList()
            if (items.isNotEmpty()) {
                AdminRowDivider(skin)
                items.forEachIndexed { idx, item ->
                    val hasCover = item.b("hasCover")
                    Row(
                        Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(item.s("title"), color = skin.ink, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
                            Text(if (hasCover) "已有 AI 图" else "无图", color = if (hasCover) skin.accent else skin.muted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        }
                        PressBox(onClick = {
                            if (coverRunning || !aiCoverEnabled || busy) return@PressBox
                            coverRunning = true; coverCancelled = false; coverError = ""; error = ""
                            coverNote = "正在生成 · ${item.s("title")}"
                            scope.launch {
                                try { Api.post("/api/admin/ai/covers", JSONObject().put("recipeId", item.s("id")).put("force", true), 120) }
                                catch (e: ApiException) { coverError = e.message ?: "生成失败" } catch (e: Exception) { coverError = "生成失败，稍后再试" }
                                coverRunning = false; coverNote = ""; loadCovers()
                            }
                        }, enabled = !coverRunning && aiCoverEnabled && !busy, pressedScale = 0.94f) {
                            Box(Modifier.height(30.dp).background(skin.deep, CircleShape).padding(horizontal = 10.dp), contentAlignment = Alignment.Center) {
                                Text(if (hasCover) "重新生成" else "生成", color = skin.accent.copy(alpha = if (coverRunning || !aiCoverEnabled || busy) 0.45f else 1f), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    if (idx < items.size - 1) AdminRowDivider(skin)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun AdminLimitRow(label: String, value: String, onChange: (String) -> Unit, skin: Skin) {
    Row(
        Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text(label, color = skin.ink, fontSize = 14.sp, modifier = Modifier.width(74.dp))
        BasicTextField(
            value = value, onValueChange = onChange, singleLine = true,
            textStyle = TextStyle(color = skin.muted, fontSize = 14.sp, textAlign = TextAlign.End),
            cursorBrush = SolidColor(skin.accent),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.weight(1f)
        )
    }
}

@Composable
private fun AdminNoteRow(text: String, skin: Skin, warn: Boolean = false) {
    Text(
        text, color = if (warn) skin.danger else skin.muted, fontSize = 11.sp, lineHeight = 16.sp,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp)
    )
}

private fun formatDateTime(millis: Double): String {
    if (millis <= 0.0) return ""
    val sdf = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA)
    return sdf.format(Date(millis.toLong()))
}

private fun parseDateTime(text: String): Double? {
    val t = text.trim()
    if (t.isEmpty()) return null
    return try {
        val sdf = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA)
        sdf.isLenient = false
        sdf.parse(t)?.time?.toDouble()
    } catch (_: Exception) { null }
}

@Composable
private fun DateWindow(
    startOn: Boolean, onChangeStartOn: (Boolean) -> Unit, startText: String, onChangeStart: (String) -> Unit,
    endOn: Boolean, onChangeEndOn: (Boolean) -> Unit, endText: String, onChangeEnd: (String) -> Unit,
    skin: Skin
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("设置生效开始时间", color = skin.muted, fontSize = 13.sp, modifier = Modifier.weight(1f))
            AdminSwitch(startOn, { v ->
                onChangeStartOn(v)
                if (v && startText.isBlank()) onChangeStart(formatDateTime(System.currentTimeMillis().toDouble()))
            }, skin)
        }
        if (startOn) AdminField(value = startText, onValueChange = onChangeStart, placeholder = "2026-12-20 00:00", fontSize = 14, minHeight = 44.dp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("设置生效结束时间", color = skin.muted, fontSize = 13.sp, modifier = Modifier.weight(1f))
            AdminSwitch(endOn, { v ->
                onChangeEndOn(v)
                if (v && endText.isBlank()) onChangeEnd(formatDateTime(System.currentTimeMillis().toDouble()))
            }, skin)
        }
        if (endOn) AdminField(value = endText, onValueChange = onChangeEnd, placeholder = "2026-12-31 23:59", fontSize = 14, minHeight = 44.dp)
    }
}

@Composable
private fun ContentSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var notice by remember { mutableStateOf<NoticeItem?>(null) }
    var titleText by remember { mutableStateOf("") }
    var bodyText by remember { mutableStateOf("") }
    var repeatNotice by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }

    var recEnabled by remember { mutableStateOf(false) }
    var recTitle by remember { mutableStateOf("") }
    var recText by remember { mutableStateOf("") }
    var recActionType by remember { mutableStateOf("none") }
    var recActionValue by remember { mutableStateOf("") }
    var recHasStart by remember { mutableStateOf(false) }
    var recStartText by remember { mutableStateOf("") }
    var recHasEnd by remember { mutableStateOf(false) }
    var recEndText by remember { mutableStateOf("") }
    var recStartAt by remember { mutableStateOf(0.0) }
    var recEndAt by remember { mutableStateOf(0.0) }

    var actEnabled by remember { mutableStateOf(false) }
    var actTitle by remember { mutableStateOf("") }
    var actText by remember { mutableStateOf("") }
    var actButton by remember { mutableStateOf("") }
    var actActionType by remember { mutableStateOf("none") }
    var actActionValue by remember { mutableStateOf("") }
    var actOnce by remember { mutableStateOf(true) }
    var actHasStart by remember { mutableStateOf(false) }
    var actStartText by remember { mutableStateOf("") }
    var actHasEnd by remember { mutableStateOf(false) }
    var actEndText by remember { mutableStateOf("") }
    var actStartAt by remember { mutableStateOf(0.0) }
    var actEndAt by remember { mutableStateOf(0.0) }
    var savingConfig by remember { mutableStateOf(false) }

    suspend fun load() {
        try { notice = parseNotice(Api.get("/api/admin/notice").optJSONObject("notice")) } catch (_: Exception) {}
        try {
            val cfg = parseSiteConfig(Api.get("/api/site/config").optJSONObject("siteConfig"))
            cfg?.recommend?.let { r ->
                recEnabled = r.enabled; recTitle = r.title; recText = r.text; recActionType = r.actionType.ifEmpty { "none" }; recActionValue = r.actionValue
                recStartAt = r.startAt; recEndAt = r.endAt
                recHasStart = r.startAt > 0; recHasEnd = r.endAt > 0
                recStartText = formatDateTime(r.startAt); recEndText = formatDateTime(r.endAt)
            }
            cfg?.activity?.let { a ->
                actEnabled = a.enabled; actTitle = a.title; actText = a.text; actButton = a.buttonText; actActionType = a.actionType.ifEmpty { "none" }; actActionValue = a.actionValue
                actOnce = a.once; actStartAt = a.startAt; actEndAt = a.endAt
                actHasStart = a.startAt > 0; actHasEnd = a.endAt > 0
                actStartText = formatDateTime(a.startAt); actEndText = formatDateTime(a.endAt)
            }
        } catch (_: Exception) {}
    }
    LaunchedEffect(Unit) { load() }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        SectionTitle("公告通知")
        notice?.let { n ->
            Column(
                Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(12.dp)).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(n.title.ifEmpty { "公告" }, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                if (n.body.isNotEmpty()) Text(n.body, color = skin.muted, fontSize = 12.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        AdminField(value = titleText, onValueChange = { titleText = it }, placeholder = "公告标题")
        AdminField(value = bodyText, onValueChange = { bodyText = it }, placeholder = "", singleLine = false, minHeight = 130.dp, fontSize = 14, padding = 10.dp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("每次打开都显示", color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
            AdminSwitch(repeatNotice, { repeatNotice = it }, skin)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PressBox(onClick = {
                if (busy) return@PressBox
                val bodyTrim = bodyText.trim()
                if (bodyTrim.isEmpty()) return@PressBox
                busy = true; error = ""; status = ""
                scope.launch {
                    try {
                        val res = Api.post("/api/admin/notice", JSONObject().put("title", titleText.trim()).put("body", bodyTrim).put("once", !repeatNotice))
                        notice = parseNotice(res.optJSONObject("notice"))
                        titleText = ""; bodyText = ""
                    } catch (e: ApiException) { error = e.message ?: "发布失败" } catch (e: Exception) { error = "发布失败，稍后再试" }
                    busy = false
                }
            }, enabled = bodyText.trim().isNotEmpty() && !busy, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                Box(Modifier.fillMaxWidth().height(46.dp).background(if (bodyText.trim().isNotEmpty() && !busy) skin.accent else skin.muted.copy(alpha = 0.45f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                    Text("发布公告", color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            PressBox(onClick = {
                if (busy) return@PressBox
                busy = true; error = ""; status = ""
                scope.launch {
                    try { notice = parseNotice(Api.delete("/api/admin/notice").optJSONObject("notice")); toast("公告已清除") }
                    catch (e: ApiException) { error = e.message ?: "清除失败" } catch (e: Exception) { error = "清除失败，稍后再试" }
                    busy = false
                }
            }, enabled = !busy, modifier = Modifier.weight(1f), pressedScale = 0.985f) {
                Box(Modifier.fillMaxWidth().height(46.dp).background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                    Text("清除公告", color = skin.danger, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        PressBox(onClick = {
            if (busy) return@PressBox
            busy = true; error = ""; status = ""
            scope.launch {
                try {
                    val res = Api.post("/api/admin/notice/push", JSONObject().put("title", titleText.trim()).put("body", bodyText.trim()))
                    notice = parseNotice(res.optJSONObject("notice"))
                    toast("公告已推送到所有用户的通知中心")
                } catch (e: ApiException) { error = e.message ?: "推送失败" } catch (e: Exception) { error = "推送失败，稍后再试" }
                busy = false
            }
        }, enabled = !busy, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
            Box(Modifier.fillMaxWidth().height(40.dp).background(skin.accent, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                Text("推送给所有用户", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        SectionTitle("首页运营配置")

        // 推荐位
        Column(
            Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("推荐位", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                AdminSwitch(recEnabled, { recEnabled = it }, skin)
            }
            AdminField(value = recTitle, onValueChange = { recTitle = it }, placeholder = "推荐位标题（最多 40 字）", fontSize = 14, minHeight = 44.dp)
            AdminField(value = recText, onValueChange = { recText = it }, placeholder = "推荐位正文（最多 200 字）", fontSize = 14, minHeight = 44.dp)
            AdminSelect(
                label = "点击动作",
                options = listOf("none" to "不跳转", "recipe" to "打开菜谱", "square" to "去广场", "url" to "打开链接"),
                selected = recActionType, skin = skin
            ) { recActionType = it }
            if (recActionType != "none") {
                AdminField(value = recActionValue, onValueChange = { recActionValue = it }, placeholder = if (recActionType == "url") "https://…" else "菜谱 id / 留空", fontSize = 14, minHeight = 44.dp)
            }
            DateWindow(
                recHasStart, { recHasStart = it }, recStartText, { recStartText = it },
                recHasEnd, { recHasEnd = it }, recEndText, { recEndText = it }, skin
            )
        }

        // 活动弹窗
        Column(
            Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("活动弹窗", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                AdminSwitch(actEnabled, { actEnabled = it }, skin)
            }
            AdminField(value = actTitle, onValueChange = { actTitle = it }, placeholder = "活动标题（最多 40 字）", fontSize = 14, minHeight = 44.dp)
            AdminField(value = actText, onValueChange = { actText = it }, placeholder = "活动正文（最多 200 字）", fontSize = 14, minHeight = 44.dp)
            AdminField(value = actButton, onValueChange = { actButton = it }, placeholder = "按钮文字（默认「知道了」）", fontSize = 14, minHeight = 44.dp)
            AdminSelect(
                label = "按钮动作",
                options = listOf("none" to "不跳转", "recipe" to "打开菜谱", "square" to "去广场", "url" to "打开链接"),
                selected = actActionType, skin = skin
            ) { actActionType = it }
            if (actActionType != "none") {
                AdminField(value = actActionValue, onValueChange = { actActionValue = it }, placeholder = if (actActionType == "url") "https://…" else "菜谱 id / 留空", fontSize = 14, minHeight = 44.dp)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("只显示一次", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                AdminSwitch(actOnce, { actOnce = it }, skin)
            }
            DateWindow(
                actHasStart, { actHasStart = it }, actStartText, { actStartText = it },
                actHasEnd, { actHasEnd = it }, actEndText, { actEndText = it }, skin
            )
        }

        AdminFullButton(if (savingConfig) "保存中…" else "保存运营配置", skin, enabled = !savingConfig) {
            if (savingConfig) return@AdminFullButton
            val recStart = if (recHasStart) parseDateTime(recStartText) else 0.0
            val recEnd = if (recHasEnd) parseDateTime(recEndText) else 0.0
            val actStart = if (actHasStart) parseDateTime(actStartText) else 0.0
            val actEnd = if (actHasEnd) parseDateTime(actEndText) else 0.0
            if (recHasStart && recStart == null) { error = "推荐位开始时间格式应为 2026-12-20 00:00"; return@AdminFullButton }
            if (recHasEnd && recEnd == null) { error = "推荐位结束时间格式应为 2026-12-20 00:00"; return@AdminFullButton }
            if (actHasStart && actStart == null) { error = "活动开始时间格式应为 2026-12-20 00:00"; return@AdminFullButton }
            if (actHasEnd && actEnd == null) { error = "活动结束时间格式应为 2026-12-20 00:00"; return@AdminFullButton }
            savingConfig = true; error = ""; status = ""
            scope.launch {
                try {
                    val rec = JSONObject().put("enabled", recEnabled).put("title", recTitle.trim()).put("text", recText.trim())
                        .put("actionType", recActionType).put("actionValue", recActionValue.trim())
                        .put("startAt", recStart ?: 0.0).put("endAt", recEnd ?: 0.0)
                    val act = JSONObject().put("enabled", actEnabled).put("title", actTitle.trim()).put("text", actText.trim())
                        .put("buttonText", actButton.trim()).put("actionType", actActionType).put("actionValue", actActionValue.trim())
                        .put("once", actOnce).put("startAt", actStart ?: 0.0).put("endAt", actEnd ?: 0.0)
                    Api.post("/api/admin/site/config", JSONObject().put("siteConfig", JSONObject().put("recommend", rec).put("activity", act)))
                    toast("运营配置已保存")
                } catch (e: ApiException) { error = e.message ?: "保存失败" } catch (e: Exception) { error = "保存失败，稍后再试" }
                savingConfig = false
            }
        }
    }
}

@Composable
private fun CarouselSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var slides by remember { mutableStateOf<List<CarouselDraft>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var uploadingIndex by remember { mutableStateOf<Int?>(null) }
    var uploadTarget by remember { mutableStateOf<Int?>(null) }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }

    fun updateSlide(idx: Int, transform: (CarouselDraft) -> CarouselDraft) {
        slides = slides.mapIndexed { i, item -> if (i == idx) transform(item) else item }
    }

    val gallery = rememberGalleryPicker(multi = false, maxCount = 1) { bmps ->
        val bmp = bmps.firstOrNull()
        val idx = uploadTarget
        if (bmp != null && idx != null) {
            scope.launch {
                uploadingIndex = idx
                error = ""
                try {
                    val url = Api.uploadPhoto(bmp, 1400, 80)
                    updateSlide(idx) { it.copy(image = url) }
                } catch (e: ApiException) { error = e.message ?: "图片上传失败" }
                catch (_: Exception) { error = "图片上传失败，稍后再试" }
                uploadingIndex = null
            }
        }
    }
    val camera = rememberCameraPicker { bmp ->
        val idx = uploadTarget
        if (idx != null) {
            scope.launch {
                uploadingIndex = idx
                error = ""
                try {
                    val url = Api.uploadPhoto(bmp, 1400, 80)
                    updateSlide(idx) { it.copy(image = url) }
                } catch (e: ApiException) { error = e.message ?: "图片上传失败" }
                catch (_: Exception) { error = "图片上传失败，稍后再试" }
                uploadingIndex = null
            }
        }
    }

    suspend fun load() {
        try {
            slides = Api.get("/api/admin/carousel").arr("carousel").objs().map {
                CarouselDraft(it.s("id"), it.b("enabled"), it.s("tag"), it.s("title"), it.s("subtitle"), it.s("content"), it.s("image"))
            }
            error = ""
        } catch (e: ApiException) { error = e.message ?: "轮播配置加载失败" }
        catch (_: Exception) { error = "轮播配置加载失败" }
        loading = false
    }
    LaunchedEffect(Unit) { load() }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        SectionTitle("广场活动轮播")
        if (loading && slides.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(top = 50.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
            }
        } else {
            slides.forEachIndexed { idx, slide ->
                Column(
                    Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("轮播图", color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Text(if (slide.enabled) "启用" else "停用", color = skin.muted, fontSize = 12.sp)
                        AdminSwitch(slide.enabled, { v -> updateSlide(idx) { it.copy(enabled = v) } }, skin)
                        PressBox(onClick = { slides = slides.filterIndexed { i, _ -> i != idx } }, pressedScale = 0.95f) {
                            Text("删除", color = skin.danger, fontSize = 12.sp, modifier = Modifier.padding(4.dp))
                        }
                    }
                    val coverId: String? = slide.image.trim().ifEmpty { null }
                    Box(
                        Modifier.fillMaxWidth().height(130.dp).clip(RoundedCornerShape(14.dp)).border(1.dp, skin.line, RoundedCornerShape(14.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        CoverView(coverId = coverId, title = slide.title.ifBlank { "轮播图" }, size = 130.dp, radius = 14.dp, skin = skin)
                        if (uploadingIndex == idx) CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PressBox(onClick = { uploadTarget = idx; gallery() }, enabled = uploadingIndex == null, modifier = Modifier.weight(1f), pressedScale = 0.98f) {
                            Box(Modifier.fillMaxWidth().height(38.dp).background(skin.card, RoundedCornerShape(10.dp)).border(1.dp, skin.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                                Text("相册选择", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        PressBox(onClick = { uploadTarget = idx; camera() }, enabled = uploadingIndex == null, modifier = Modifier.weight(1f), pressedScale = 0.98f) {
                            Box(Modifier.fillMaxWidth().height(38.dp).background(skin.card, RoundedCornerShape(10.dp)).border(1.dp, skin.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                                Text("拍照", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        if (slide.image.isNotBlank()) {
                            PressBox(onClick = { updateSlide(idx) { it.copy(image = "") } }, enabled = uploadingIndex == null, modifier = Modifier.weight(1f), pressedScale = 0.98f) {
                                Box(Modifier.fillMaxWidth().height(38.dp).background(skin.card, RoundedCornerShape(10.dp)).border(1.dp, skin.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                                    Text("移除图片", color = skin.danger, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    }
                    PressBox(onClick = {
                        if (slides.size <= idx) return@PressBox
                        error = ""; status = ""
                        scope.launch {
                            try {
                                Api.post("/api/admin/carousel/push", JSONObject().put("id", slides[idx].id))
                                toast("已推送到所有用户的通知中心")
                            } catch (e: ApiException) { error = e.message ?: "推送失败" } catch (_: Exception) { error = "推送失败，稍后再试" }
                        }
                    }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                        Box(Modifier.fillMaxWidth().height(38.dp).background(skin.card, RoundedCornerShape(10.dp)).border(1.dp, skin.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                            Text("推送给所有用户", color = skin.accent, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    AdminField(value = slide.tag, onValueChange = { v -> updateSlide(idx) { it.copy(tag = v) } }, placeholder = "顶部小标签（如 本周活动）", fontSize = 14, minHeight = 44.dp)
                    AdminField(value = slide.title, onValueChange = { v -> updateSlide(idx) { it.copy(title = v) } }, placeholder = "主标题（如 暖冬下饭季）", fontSize = 14, minHeight = 44.dp)
                    AdminField(value = slide.subtitle, onValueChange = { v -> updateSlide(idx) { it.copy(subtitle = v) } }, placeholder = "副标题（如 精选 12 道热菜）", fontSize = 14, minHeight = 44.dp)
                    Text("活动介绍正文", color = skin.muted, fontSize = 12.sp)
                    AdminField(value = slide.content, onValueChange = { v -> updateSlide(idx) { it.copy(content = v) } }, placeholder = "点击轮播后显示的活动介绍", singleLine = false, minHeight = 110.dp, fontSize = 14, padding = 10.dp)
                }
            }
            PressBox(onClick = {
                if (slides.size < 5) slides = slides + CarouselDraft(id = "slide-" + System.currentTimeMillis())
            }, enabled = slides.size < 5, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                Box(Modifier.fillMaxWidth().height(42.dp).background(skin.card, RoundedCornerShape(12.dp)).border(1.dp, skin.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                    Text("添加轮播图（${slides.size}/5）", color = if (slides.size < 5) skin.accent else skin.muted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
            Text("点击轮播图会打开活动介绍页，不会跳转到菜谱或外部链接。", color = skin.muted, fontSize = 12.sp)
            AdminFullButton(if (saving) "保存中…" else "保存轮播配置", skin, enabled = !saving) {
                if (saving) return@AdminFullButton
                saving = true; error = ""; status = ""
                val arr = JSONArray()
                slides.forEach { sl ->
                    arr.put(JSONObject()
                        .put("id", sl.id.ifBlank { "slide-" + System.currentTimeMillis() })
                        .put("enabled", sl.enabled)
                        .put("tag", sl.tag.trim())
                        .put("title", sl.title.trim())
                        .put("subtitle", sl.subtitle.trim())
                        .put("content", sl.content.trim())
                        .put("image", sl.image.trim()))
                }
                scope.launch {
                    try {
                        val res = Api.post("/api/admin/carousel", JSONObject().put("carousel", arr))
                        slides = res.arr("carousel").objs().map {
                            CarouselDraft(it.s("id"), it.b("enabled"), it.s("tag"), it.s("title"), it.s("subtitle"), it.s("content"), it.s("image"))
                        }
                        toast("轮播配置已保存")
                    } catch (e: ApiException) { error = e.message ?: "保存失败" }
                    catch (_: Exception) { error = "保存失败，稍后再试" }
                    saving = false
                }
            }
        }
    }
}

@Composable
private fun UpdateSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var latest by remember { mutableStateOf("2.0.6") }
    var minVersion by remember { mutableStateOf("2.0.0") }
    var force by remember { mutableStateOf(false) }
    var notes by remember { mutableStateOf("") }
    var androidUrl by remember { mutableStateOf("") }
    var iosUrl by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        try {
            val u = Api.get("/api/admin/settings").optJSONObject("appUpdate")
            if (u != null) {
                latest = u.s("latest").ifEmpty { latest }
                minVersion = u.s("min").ifEmpty { minVersion }
                force = u.b("force")
                notes = u.arr("notes").let { a -> (0 until a.length()).map { a.optString(it, "") } }.joinToString("\n")
                androidUrl = u.s("androidUrl")
                iosUrl = u.s("iosUrl")
            }
        } catch (_: Exception) {}
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        if (status.isNotEmpty()) Text(status, color = skin.muted, fontSize = 13.sp)
        SectionTitle("版本更新配置")
        Column(
            Modifier.fillMaxWidth().softCard(skin, 18.dp, shadow = true).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("最新版本号", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                Box(Modifier.width(150.dp)) { AdminField(value = latest, onValueChange = { latest = it }, placeholder = "2.0.6", fontSize = 14, minHeight = 40.dp) }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("最低支持版本", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                Box(Modifier.width(150.dp)) { AdminField(value = minVersion, onValueChange = { minVersion = it }, placeholder = "2.0.0", fontSize = 14, minHeight = 40.dp) }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("强制更新（仅 Android 生效）", color = skin.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                AdminSwitch(force, { force = it }, skin)
            }
            Text("更新内容（每行一条）", color = skin.muted, fontSize = 12.sp)
            AdminField(value = notes, onValueChange = { notes = it }, placeholder = "每行一条更新说明", singleLine = false, minHeight = 110.dp, fontSize = 14, padding = 10.dp)
            AdminField(value = androidUrl, onValueChange = { androidUrl = it }, placeholder = "安卓下载地址", fontSize = 14, minHeight = 44.dp)
            AdminField(value = iosUrl, onValueChange = { iosUrl = it }, placeholder = "iOS 下载地址", fontSize = 14, minHeight = 44.dp)
        }
        Text("iOS 只会显示普通更新提示，强制更新只对 Android 生效。", color = skin.muted, fontSize = 12.sp)
        AdminFullButton(if (saving) "保存中…" else "保存更新配置", skin, enabled = !saving) {
            if (saving) return@AdminFullButton
            saving = true; error = ""; status = ""
            val arr = JSONArray()
            notes.split("\n").map { it.trim() }.filter { it.isNotEmpty() }.forEach { arr.put(it) }
            scope.launch {
                try {
                    val res = Api.post("/api/admin/settings", JSONObject().put("appUpdate", JSONObject()
                        .put("latest", latest.trim()).put("min", minVersion.trim()).put("force", force)
                        .put("notes", arr).put("androidUrl", androidUrl.trim()).put("iosUrl", iosUrl.trim())))
                    res.optJSONObject("appUpdate")?.let { u ->
                        latest = u.s("latest").ifEmpty { latest }
                        minVersion = u.s("min").ifEmpty { minVersion }
                        force = u.b("force")
                        notes = u.arr("notes").let { a -> (0 until a.length()).map { a.optString(it, "") } }.joinToString("\n")
                        androidUrl = u.s("androidUrl")
                        iosUrl = u.s("iosUrl")
                    }
                    toast("版本更新配置已保存")
                } catch (e: ApiException) { error = e.message ?: "保存失败" }
                catch (_: Exception) { error = "保存失败，稍后再试" }
                saving = false
            }
        }
    }
}

@Composable
private fun FeedbackSub() {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<FeedbackItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var expandedId by remember { mutableStateOf("") }
    var replyText by remember { mutableStateOf("") }
    suspend fun load() {
        try { list = Api.loadAdminFeedback(); error = "" }
        catch (e: ApiException) { error = e.message ?: "反馈加载失败" }
        catch (e: Exception) { error = "反馈加载失败，拉一下刷新或稍后再试" }
        loading = false
    }
    LaunchedEffect(Unit) { load() }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
        SectionTitle("意见反馈", "${list.size} 条")
        if (loading && list.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(top = 40.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
            }
        } else if (list.isEmpty()) {
            Text("还没有收到反馈", color = skin.muted, fontSize = 14.sp, modifier = Modifier.fillMaxWidth().padding(top = 40.dp), textAlign = TextAlign.Center)
        } else {
            list.forEach { f ->
                val expanded = expandedId == f.id
                Column(
                    Modifier.fillMaxWidth().lineCard(skin, 16.dp).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(f.display, color = skin.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        if (f.status == 1) {
                            Box(Modifier.height(20.dp).background(skin.deep, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
                                Text("已处理", color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            }
                        } else {
                            Box(Modifier.height(20.dp).background(skin.accentSoft, CircleShape).padding(horizontal = 7.dp), contentAlignment = Alignment.Center) {
                                Text("未处理", color = skin.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        Text(f.createdAt.dateText(), color = skin.muted, fontSize = 11.sp)
                    }
                    Text(f.content, color = skin.ink, fontSize = 14.sp, lineHeight = 22.sp)
                    if (f.reply.isNotBlank()) {
                        Text("已回复：${f.reply}", color = skin.accent, fontSize = 12.5.sp, modifier = Modifier.fillMaxWidth().background(skin.deep, RoundedCornerShape(10.dp)).padding(9.dp))
                    }
                    PressBox(onClick = {
                        if (expanded) {
                            expandedId = ""
                        } else {
                            expandedId = f.id
                            replyText = f.reply
                        }
                    }, pressedScale = 0.97f) {
                        Text(if (expanded) "收起操作" else "点击回复 / 处理", color = skin.accent, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(vertical = 4.dp))
                    }
                    if (expanded) {
                        AdminField(value = replyText, onValueChange = { replyText = it }, placeholder = "回复给反馈人…", singleLine = false, minHeight = 76.dp, fontSize = 14, padding = 10.dp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AdminActionButton("发送回复", skin, enabled = !busy && replyText.trim().isNotEmpty()) {
                                if (busy) return@AdminActionButton
                                val text = replyText.trim()
                                if (text.isEmpty()) return@AdminActionButton
                                busy = true; error = ""
                                scope.launch {
                                    try { Api.replyFeedback(f.id, text); expandedId = ""; load(); toast("已回复反馈人") }
                                    catch (e: ApiException) { error = e.message ?: "回复失败" } catch (e: Exception) { error = "回复失败，稍后再试" }
                                    busy = false
                                }
                            }
                            AdminActionButton(if (f.status == 1) "恢复未处理" else "标为已处理", skin, enabled = !busy) {
                                if (busy) return@AdminActionButton
                                busy = true; error = ""
                                scope.launch {
                                    try { Api.handleFeedback(f.id, if (f.status == 1) 0 else 1); load(); toast(if (f.status == 1) "已恢复未处理" else "已标记为已处理") }
                                    catch (e: ApiException) { error = e.message ?: "操作失败" } catch (e: Exception) { error = "操作失败，稍后再试" }
                                    busy = false
                                }
                            }
                            AdminActionButton("删除", skin, danger = true, enabled = !busy) {
                                if (busy) return@AdminActionButton
                                busy = true; error = ""
                                scope.launch {
                                    try { Api.deleteFeedback(f.id); load(); toast("已删除反馈") }
                                    catch (e: ApiException) { error = e.message ?: "删除失败" } catch (e: Exception) { error = "删除失败，稍后再试" }
                                    busy = false
                                }
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}
