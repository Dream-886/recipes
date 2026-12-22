package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    onBack: () -> Unit,
    onEditProfile: () -> Unit,
    onNotifications: () -> Unit,
    onSettings: () -> Unit,
    onAdmin: () -> Unit,
    onPoints: () -> Unit,
    onShare: () -> Unit,
    onFeedback: () -> Unit,
    onOpenFollowers: () -> Unit = {},
    onOpenFollowing: () -> Unit = {}
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    val user = AuthStore.user
    var unread by remember { mutableStateOf(0) }
    var showLogout by remember { mutableStateOf(false) }
    var refreshing by remember { mutableStateOf(false) }
    var social by remember { mutableStateOf<SocialUser?>(null) }

    suspend fun loadUnread() {
        try {
            unread = Api.get("/api/notifications/count").i("unread")
            AuthStore.unread = maxOf(0, unread)
        } catch (_: Exception) {}
    }

    suspend fun loadSocial() {
        val id = AuthStore.user?.id ?: return
        try { social = parseSocialProfile(Api.get("/api/users/${id}")).user } catch (_: Exception) {}
    }
    LaunchedEffect(Unit) { loadUnread(); loadSocial() }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            // 大标题 + 返回
            Box(Modifier.fillMaxWidth()) {
                Box(Modifier.align(Alignment.TopStart)) {
                    ScreenHeader(title = "", backLabel = "返回", onBack = onBack)
                }
            }
            PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = {
                    if (!refreshing) scope.launch {
                        refreshing = true
                        try { AuthStore.refreshMe(); AuthStore.loadPoints(); loadUnread(); loadSocial() } finally { refreshing = false }
                    }
                },
                modifier = Modifier.fillMaxSize()
            ) {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text("我的", color = skin.ink, fontSize = 34.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 2.dp))
                if (user != null) {
                    // 资料卡
                    Column(Modifier.fillMaxWidth().softCard(skin, 22.dp, shadow = true).padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            PressBox(onClick = onEditProfile, modifier = Modifier.size(60.dp), pressedScale = 0.94f) { AvatarCircle(user, 60.dp) }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(user.displayName, color = skin.ink, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                                Text("@${user.username} · ${user.levelName}", color = skin.muted, fontSize = 13.sp)
                                Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (user.title.isNotBlank()) {
                                        Box(Modifier.height(22.dp).background(skin.deep, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                            Text(user.title, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                    if (user.admin && user.title != "管理员") {
                                        Box(Modifier.height(22.dp).background(skin.deep, CircleShape).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                                            Text("管理员", color = skin.muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                            PressBox(onClick = onEditProfile, pressedScale = 0.96f) {
                                Box(
                                    Modifier.height(32.dp).background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape).padding(horizontal = 12.dp),
                                    contentAlignment = Alignment.Center
                                ) { Text("编辑资料", color = skin.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                            }
                        }
                        if (user.nextName != null && user.nextAt != null) {
                            val floor = user.levelFloor
                            val next = user.nextAt
                            val progress = if (next > floor) ((user.points - floor).toFloat() / (next - floor)).coerceIn(0f, 1f) else 0f
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("距离「${user.nextName}」还差 ${maxOf(0, next - user.points)} 积分", color = skin.muted, fontSize = 12.sp)
                                LinearProgressIndicator(
                                    progress = { progress }, color = skin.accent, trackColor = skin.line,
                                    modifier = Modifier.fillMaxWidth().height(4.dp).clip(CircleShape)
                                )
                            }
                        }
                    }

                    // 四格社交统计：菜谱 / 获赞 / 粉丝 / 关注
                    Row(Modifier.fillMaxWidth().height(76.dp).softCard(skin, 18.dp), verticalAlignment = Alignment.CenterVertically) {
                        StatCell("${social?.recipes ?: AuthStore.stats?.mine ?: 0}", "菜谱", skin, Modifier.weight(1f))
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        StatCell("${social?.likes ?: 0}", "获赞", skin, Modifier.weight(1f))
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        PressBox(onClick = onOpenFollowers, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                            StatCell("${social?.followers ?: 0}", "粉丝", skin, Modifier.fillMaxWidth())
                        }
                        Box(Modifier.width(1.dp).height(34.dp).background(skin.line))
                        PressBox(onClick = onOpenFollowing, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                            StatCell("${social?.following ?: 0}", "关注", skin, Modifier.fillMaxWidth())
                        }
                    }

                    // 积分卡片
                    PressBox(onClick = onPoints, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                        Row(
                            Modifier.fillMaxWidth().height(60.dp).softCard(skin, 18.dp, shadow = true).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(11.dp)
                        ) {
                            Box(Modifier.size(34.dp).background(skin.accentSoft, CircleShape), contentAlignment = Alignment.Center) {
                                SfIcon("sparkles", tint = skin.accent, size = 17.dp, strokeWidth = 1.9f)
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("积分", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text("每日打开、记菜谱、分享都能攒积分", color = skin.muted, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Text("${user.points}", color = skin.accent, fontSize = 23.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
                            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
                        }
                    }

                    if (!user.approved) {
                        Text("账号正在等待管理员审核", color = skin.danger, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp))
                    }

                    // 账号相关
                    Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                        ProfileRow("设置", "gearshape", skin, onClick = onSettings)
                        if (user.admin) {
                            RowLine(skin)
                            ProfileRow("管理员管理", "gearshape.2", skin, onClick = onAdmin)
                        }
                    }
                    // 其他
                    Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                        ProfileRow("检查更新", "arrow.clockwise", skin, rightText = "v${AuthStore.appVersion}" ) {
                            scope.launch {
                                AuthStore.checkUpdate(manual = true)
                                val msg = AuthStore.updateAlert
                                if (!msg.isNullOrBlank()) {
                                    toast(msg)
                                    AuthStore.updateAlert = null
                                }
                            }
                        }
                        RowLine(skin)
                        ProfileRow("意见反馈", "message", skin, onClick = onFeedback)
                        RowLine(skin)
                        ProfileRow("分享给朋友", "square.and.arrow.up", skin, onClick = onShare)
                        RowLine(skin)
                        ProfileRow("退出登录", "rectangle.portrait.and.arrow.right", skin, tint = skin.danger, onClick = { showLogout = true })
                    }
                }
            }
            }
        }
    }

    if (showLogout) {
        ProfileActionSheet(
            title = "确定退出登录？",
            skin = skin,
            options = listOf(Triple("退出登录", skin.danger, {
                showLogout = false
                scope.launch { AuthStore.logout() }
            })),
            onDismiss = { showLogout = false }
        )
    }
}

@Composable
private fun StatCell(value: String, label: String, skin: Skin, modifier: Modifier = Modifier, accent: Boolean = false) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(value, color = if (accent) skin.accent else skin.ink, fontSize = 19.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif, maxLines = 1)
        Text(label, color = skin.muted, fontSize = 12.sp)
    }
}

@Composable
private fun RowLine(skin: Skin) = HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 52.dp))

@Composable
private fun ProfileRow(
    title: String,
    icon: String,
    skin: Skin,
    tint: Color? = null,
    badge: Int? = null,
    rightText: String? = null,
    onClick: () -> Unit
) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
        Row(
            Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(Modifier.width(28.dp), contentAlignment = Alignment.CenterStart) {
                SfIcon(icon, tint = tint ?: skin.accent, size = 18.dp, strokeWidth = 1.7f)
            }
            Text(title, color = tint ?: skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
            if (!rightText.isNullOrEmpty()) {
                Text(rightText, color = skin.muted, fontSize = 12.sp)
            }
            if (badge != null && badge > 0) {
                Box(
                    Modifier.heightIn(min = 20.dp).widthIn(min = 20.dp).background(skin.accent, CircleShape).padding(horizontal = 7.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text("$badge", color = skin.onAccent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
        }
    }
}

@Composable
private fun ProfileActionSheet(
    title: String,
    skin: Skin,
    options: List<Triple<String, Color, () -> Unit>>,
    onDismiss: () -> Unit
) {
    ZhuSheet(onDismiss = onDismiss) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center, modifier = Modifier.padding(bottom = 6.dp))
            options.forEach { (label, color, action) ->
                PressBox(onClick = action, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                    Box(
                        Modifier.fillMaxWidth().height(52.dp).background(skin.card, RoundedCornerShape(16.dp)).border(1.dp, skin.line, RoundedCornerShape(16.dp)),
                        contentAlignment = Alignment.Center
                    ) { Text(label, color = color, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
            PressBox(onClick = onDismiss, modifier = Modifier.fillMaxWidth(), pressedScale = 0.98f) {
                Box(
                    Modifier.fillMaxWidth().height(52.dp).background(skin.card, RoundedCornerShape(16.dp)).border(1.dp, skin.line, RoundedCornerShape(16.dp)),
                    contentAlignment = Alignment.Center
                ) { Text("取消", color = skin.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
    }
}

@Composable
fun EditProfileScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val user = AuthStore.user
    var nick by remember { mutableStateOf(user?.nick ?: "") }
    var avatar by remember { mutableStateOf(user?.avatar ?: "") }
    var selectedTitle by remember { mutableStateOf(user?.title ?: "") }
    var titles by remember { mutableStateOf<List<TitleItem>>(emptyList()) }
    var pendingBitmap by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var smsCode by remember { mutableStateOf("") }
    var codeSent by remember { mutableStateOf(false) }
    var codeSending by remember { mutableStateOf(false) }
    var binding by remember { mutableStateOf(false) }

    val gallery = rememberGalleryPicker(multi = false) { bmps -> bmps.firstOrNull()?.let { pendingBitmap = it } }

    LaunchedEffect(Unit) {
        try {
            val res = Api.get("/api/auth/titles")
            titles = parseTitles(res).filter { it.adminOnly == 0 || user?.admin == true }
        } catch (_: Exception) {}
    }

    fun save() {
        if (saving) return
        error = ""
        saving = true
        scope.launch {
            try {
                var finalAvatar = avatar
                val bmp = pendingBitmap
                if (bmp != null) finalAvatar = Api.uploadPhoto(bmp, 640, 82)
                Api.updateProfile(nick.trim(), finalAvatar, selectedTitle)
                AuthStore.refreshMe()
                saving = false
                onBack()
            } catch (e: ApiException) { error = e.message ?: "保存失败"; saving = false }
            catch (e: Exception) { error = "保存失败，稍后再试"; saving = false }
        }
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "个人资料", backLabel = "我的", onBack = onBack, actions = {
                PressBox(onClick = { save() }, enabled = !saving, pressedScale = 0.94f) {
                    Text(if (saving) "保存中" else "保存", color = skin.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp))
                }
            })
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp)
            ) {
                // 头像
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("头像")
                    PressBox(onClick = { gallery() }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                        Row(
                            Modifier.fillMaxWidth().lineCard(skin, 18.dp).padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            Box(Modifier.size(64.dp), contentAlignment = Alignment.Center) {
                                val bmp = pendingBitmap
                                if (bmp != null) {
                                    Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                                } else {
                                    AvatarCircle(user?.copy(avatar = avatar), 64.dp)
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("更换头像", color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text("从相册选一张", color = skin.muted, fontSize = 12.sp)
                            }
                            SfIcon("chevron.right", tint = skin.muted.copy(alpha = 0.5f), size = 12.dp, strokeWidth = 2.2f)
                        }
                    }
                }

                // 名称
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("名称")
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("昵称", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        ZField(value = nick, onValueChange = { nick = it }, placeholder = "别人看到的名字")
                        Text("用户名：@${user?.username ?: ""}（只读）", color = skin.muted, fontSize = 12.sp)
                    }
                }

                // 称号
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("称号")
                    Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                        val options = listOf("" to "不显示称号") + titles.map { it.name to it.name }
                        options.forEachIndexed { idx, (name, label) ->
                            PressBox(onClick = { selectedTitle = if (selectedTitle == name) "" else name }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                                Row(
                                    Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 16.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(label.ifEmpty { "未命名" }, color = skin.ink, fontSize = 15.sp, modifier = Modifier.weight(1f))
                                    if (selectedTitle == name) {
                                        SfIcon("checkmark", tint = skin.accent, size = 14.dp, strokeWidth = 2.4f)
                                    }
                                }
                            }
                            if (idx < options.size - 1) HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 16.dp))
                        }
                    }
                }

                // 手机号
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionTitle("手机号")
                    val bound = AuthStore.user?.phone ?: ""
                    if (bound.isNotEmpty()) {
                        Row(
                            Modifier.fillMaxWidth().height(50.dp).lineCard(skin, 16.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val masked = if (bound.length == 11) bound.take(3) + "****" + bound.takeLast(4) else bound
                            Text(masked, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                            Text("已绑定", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            ZField(value = phone, onValueChange = { phone = it }, placeholder = "11 位手机号", keyboardNumber = true)
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                ZField(value = smsCode, onValueChange = { smsCode = it }, placeholder = "6 位验证码", modifier = Modifier.weight(1f), keyboardNumber = true)
                                PressBox(onClick = {
                                    if (codeSending) return@PressBox
                                    val p = phone.trim()
                                    if (p.length != 11) { error = "请填 11 位手机号"; return@PressBox }
                                    error = ""; codeSending = true
                                    scope.launch {
                                        try { AuthStore.phoneSendCode(p, "bind"); codeSent = true }
                                        catch (e: ApiException) { error = e.message ?: "验证码发送失败" }
                                        catch (e: Exception) { error = "验证码发送失败，稍后再试" }
                                        codeSending = false
                                    }
                                }, pressedScale = 0.95f) {
                                    Box(Modifier.height(48.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                        Text(if (codeSending) "发送中…" else if (codeSent) "重新获取" else "获取验证码", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                            PressBox(onClick = {
                                if (binding) return@PressBox
                                val p = phone.trim(); val c = smsCode.trim()
                                if (p.length != 11 || c.length != 6) { error = "手机号 11 位、验证码 6 位都要填"; return@PressBox }
                                error = ""; binding = true
                                scope.launch {
                                    try { AuthStore.phoneBind(p, c); phone = ""; smsCode = ""; codeSent = false }
                                    catch (e: ApiException) { error = e.message ?: "绑定失败" }
                                    catch (e: Exception) { error = "绑定失败，稍后再试" }
                                    binding = false
                                }
                            }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                                Box(Modifier.fillMaxWidth().height(46.dp).background(skin.accent, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                                    Text(if (binding) "绑定中…" else "绑定手机号", color = skin.onAccent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }

                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

@Composable
fun PointsScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    var points by remember { mutableStateOf<List<PointsEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { points = AuthStore.loadPoints(); loading = false }
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "积分明细", backLabel = "我的", onBack = onBack)
            Box(Modifier.fillMaxSize()) {
                when {
                    loading -> CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.align(Alignment.Center))
                    points.isEmpty() -> Text("还没有积分记录", color = skin.muted, fontSize = 14.sp, modifier = Modifier.align(Alignment.Center))
                    else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                        Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                            points.forEachIndexed { idx, entry ->
                                Row(
                                    Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 16.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(entry.reasonText, color = skin.ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
                                    Text(if (entry.delta >= 0) "+${entry.delta}" else "${entry.delta}", color = if (entry.delta >= 0) skin.accent else skin.danger, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                }
                                HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

data class AppNotification(
    val id: String, val kind: String, val title: String, val body: String,
    val createdAt: Double, val seen: Boolean
) {
    val kindLabel: String get() = when (kind) { "notice", "notice_repeat" -> "公告"; "account" -> "账号"; else -> "系统" }
    val iconName: String get() = when (kind) { "notice", "notice_repeat" -> "megaphone"; "account" -> "person"; else -> "gearshape" }
}

private fun notifTimeAgo(at: Double): String {
    if (at <= 0.0) return ""
    val millis = if (at > 10_000_000_000.0) at.toLong() else (at * 1000).toLong()
    val diff = (System.currentTimeMillis() - millis) / 1000.0
    if (diff < 60) return "刚刚"
    if (diff < 3600) return "${(diff / 60).toInt()} 分钟前"
    if (diff < 86400) return "${(diff / 3600).toInt()} 小时前"
    if (diff < 86400 * 30) return "${(diff / 86400).toInt()} 天前"
    val sdf = java.text.SimpleDateFormat("yyyy/M/d", Locale.CHINA)
    return sdf.format(java.util.Date(millis))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<AppNotification>>(emptyList()) }
    var unread by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var expandedId by remember { mutableStateOf("") }
    var markingAll by remember { mutableStateOf(false) }
    var refreshing by remember { mutableStateOf(false) }

    suspend fun load() {
        try {
            val res = Api.get("/api/notifications")
            list = res.arr("list").objs().map {
                AppNotification(it.s("id"), it.s("kind"), it.s("title"), it.s("body"), it.d("created_at"), it.i("seen") != 0)
            }
            unread = res.i("unread")
            AuthStore.unread = maxOf(0, unread)
            error = ""
        } catch (e: ApiException) { error = e.message ?: "通知加载失败" }
        catch (e: Exception) { error = "拿不到通知，检查一下网络" }
        loading = false
    }
    LaunchedEffect(Unit) { load() }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "通知", backLabel = "我的", onBack = onBack, actions = {
                if (unread > 0) {
                    PressBox(onClick = {
                        if (markingAll) return@PressBox
                        markingAll = true
                        scope.launch {
                            try { Api.post("/api/notifications/read", JSONObject().put("all", true)) } catch (_: Exception) {}
                            markingAll = false
                            load()
                        }
                    }, pressedScale = 0.94f) {
                        Text(if (markingAll) "…" else "全部已读", color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp))
                    }
                }
            })
            PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = {
                    if (!refreshing) scope.launch { refreshing = true; try { load() } finally { refreshing = false } }
                },
                modifier = Modifier.fillMaxSize()
            ) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp, modifier = Modifier.fillMaxWidth())
                when {
                    loading && list.isEmpty() -> Box(Modifier.fillMaxWidth().padding(top = 60.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                    }
                    list.isEmpty() -> Column(Modifier.fillMaxWidth().padding(top = 80.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SfIcon("bell", tint = skin.muted.copy(alpha = 0.6f), size = 34.dp, strokeWidth = 1.4f)
                        Text("还没有通知", color = skin.muted, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                    }
                    else -> list.forEach { n ->
                        val expanded = expandedId == n.id
                        PressBox(onClick = {
                            expandedId = if (expanded) "" else n.id
                            if (!n.seen) {
                                scope.launch {
                                    try {
                                        val res = Api.post("/api/notifications/read", JSONObject().put("id", n.id))
                                        val u = res.i("unread")
                                        unread = if (res.has("unread")) u else maxOf(0, unread - 1)
                                        AuthStore.unread = maxOf(0, unread)
                                        list = list.map { if (it.id == n.id) it.copy(seen = true) else it }
                                    } catch (_: Exception) {}
                                }
                            }
                        }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                            Column(
                                Modifier.fillMaxWidth().background(skin.card, RoundedCornerShape(16.dp))
                                    .border(1.dp, if (n.seen) skin.line else skin.accent.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Box(Modifier.width(18.dp), contentAlignment = Alignment.CenterStart) {
                                        SfIcon(n.iconName, tint = if (n.seen) skin.muted else skin.accent, size = 15.dp, strokeWidth = 1.7f)
                                    }
                                    Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(n.title.ifBlank { n.kindLabel }, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                        if (!n.seen) Box(Modifier.size(7.dp).background(skin.accent, CircleShape))
                                    }
                                    Text(notifTimeAgo(n.createdAt), color = skin.muted, fontSize = 11.sp)
                                }
                                if (expanded) {
                                    if (n.body.isNotBlank()) Text(n.body, color = skin.muted, fontSize = 14.sp, lineHeight = 22.sp, modifier = Modifier.fillMaxWidth())
                                } else if (n.body.isNotBlank()) {
                                    Text(n.body, color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.fillMaxWidth())
                                }
                            }
                        }
                    }
                }
            }
            }
        }
    }
}

@Composable
fun FeedbackScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var content by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "意见反馈", backLabel = "我的", onBack = onBack)
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                BasicTextField(
                    value = content,
                    onValueChange = { content = it; if (it.length > 2000) content = it.take(2000); sent = false },
                    textStyle = androidx.compose.ui.text.TextStyle(color = skin.ink, fontSize = 15.sp, lineHeight = 22.sp),
                    cursorBrush = androidx.compose.ui.graphics.SolidColor(skin.accent),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 150.dp)
                        .background(skin.card, RoundedCornerShape(14.dp))
                        .border(1.dp, skin.line, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    decorationBox = { inner ->
                        Box(Modifier.fillMaxSize()) {
                            if (content.isEmpty()) {
                                Text("写下你的意见或建议…", color = skin.muted.copy(alpha = 0.75f), fontSize = 15.sp, lineHeight = 22.sp)
                            }
                            inner()
                        }
                    }
                )
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                if (sent) Text("已提交反馈，谢谢你的建议！", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                PressBox(onClick = {
                    if (sending) return@PressBox
                    val text = content.trim()
                    if (text.isEmpty()) { error = "先写点内容再提交"; return@PressBox }
                    error = ""; sending = true
                    scope.launch {
                        try {
                            Api.submitFeedback(text)
                            content = ""; sent = true
                            toast("已提交反馈")
                        } catch (e: ApiException) { error = e.message ?: "提交失败，稍后再试" }
                        catch (e: Exception) { error = "提交失败，稍后再试" }
                        sending = false
                    }
                }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.985f) {
                    Box(
                        Modifier.fillMaxWidth().height(48.dp).background(if (sending) skin.muted.copy(alpha = 0.45f) else skin.accent, RoundedCornerShape(14.dp)),
                        contentAlignment = Alignment.Center
                    ) { Text(if (sending) "提交中…" else "提交反馈", color = skin.onAccent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
        }
    }
}

@Composable
fun BlockedUsersScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var blocks by remember { mutableStateOf<List<BlockedUser>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        try { blocks = Api.loadBlocks() } catch (e: Exception) { error = "加载失败，稍后再试" }
        loading = false
    }
    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "黑名单", backLabel = "设置", onBack = onBack)
            Box(Modifier.fillMaxSize()) {
                when {
                    loading -> CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.align(Alignment.Center))
                    blocks.isEmpty() -> Text(error.ifEmpty { "还没有拉黑任何人" }, color = skin.muted, fontSize = 14.sp, modifier = Modifier.align(Alignment.Center))
                    else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                        Column(Modifier.fillMaxWidth().lineCard(skin, 18.dp)) {
                            blocks.forEachIndexed { idx, item ->
                                Row(
                                    Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text(item.display, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                    PressBox(onClick = {
                                        scope.launch {
                                            try { Api.unblockUser(item.userId); blocks = blocks.filter { it.userId != item.userId } }
                                            catch (e: ApiException) { toast(e.message ?: "操作失败") }
                                            catch (e: Exception) { toast("操作失败，稍后再试") }
                                        }
                                    }, pressedScale = 0.94f) {
                                        Text("解除拉黑", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(vertical = 6.dp))
                                    }
                                }
                                if (idx < blocks.size - 1) HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 14.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
