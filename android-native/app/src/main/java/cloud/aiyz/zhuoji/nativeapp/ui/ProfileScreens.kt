package cloud.aiyz.zhuoji.nativeapp.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cloud.aiyz.zhuoji.nativeapp.data.*
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun ProfileScreen(
    onBack: () -> Unit,
    onEditProfile: () -> Unit,
    onNotifications: () -> Unit,
    onSettings: () -> Unit,
    onAdmin: () -> Unit,
    onPoints: () -> Unit,
    onShare: () -> Unit
) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    val user = AuthStore.user
    var unread by remember { mutableStateOf(0) }
    var showLogout by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        try { unread = Api.get("/api/notifications/count").i("unread") } catch (_: Exception) {}
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "我的", onBack = onBack)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (user != null) {
                    // 资料卡
                    Column(Modifier.fillMaxWidth().softCard(skin, 22.dp).padding(18.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            PressBox(onClick = onEditProfile, modifier = Modifier.size(60.dp), pressedScale = 0.94f) { AvatarCircle(user, 60.dp) }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(user.displayName, color = skin.ink, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                                Text("@${user.username} · ${user.levelName}", color = skin.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                                Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (user.title.isNotBlank()) TagChip(user.title, skin.accent, skin)
                                    if (user.admin && user.title != "管理员") TagChip("管理员", skin.muted, skin)
                                }
                            }
                        }
                        if (user.nextName != null && user.nextAt != null) {
                            val floor = user.levelFloor
                            val next = user.nextAt
                            val progress = if (next > floor) ((user.points - floor).toFloat() / (next - floor)).coerceIn(0f, 1f) else 0f
                            Text("距离「${user.nextName}」还差 ${maxOf(0, next - user.points)} 积分", color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 14.dp))
                            LinearProgressIndicator(progress = { progress }, color = skin.accent, trackColor = skin.line, modifier = Modifier.fillMaxWidth().padding(top = 6.dp).height(5.dp).clip(CircleShape))
                        }
                    }
                    // 三格统计
                    Row(Modifier.fillMaxWidth().softCard(skin).padding(vertical = 14.dp)) {
                        StatCell("${AuthStore.stats?.mine ?: 0}", "我加的", skin, Modifier.weight(1f))
                        StatCell("${AuthStore.stats?.total ?: 0}", "库里的菜", skin, Modifier.weight(1f))
                        PressBox(onClick = onPoints, modifier = Modifier.weight(1f), pressedScale = 0.97f) {
                            StatCell("${user.points}", "积分", skin, Modifier.fillMaxWidth(), accent = true)
                        }
                    }
                    if (!user.approved) {
                        Text("账号正在等待管理员审核", color = skin.danger, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(horizontal = 4.dp))
                    }
                    // 账号相关
                    Column(Modifier.fillMaxWidth().softCard(skin)) {
                        ProfileRow("个人资料", Icons.Filled.Person, skin, onClick = onEditProfile)
                        RowLine(skin)
                        ProfileRow("通知", Icons.Filled.Notifications, skin, badge = if (unread > 0) "$unread" else null, onClick = onNotifications)
                        RowLine(skin)
                        ProfileRow("设置", Icons.Filled.Settings, skin, onClick = onSettings)
                        if (user.admin) {
                            RowLine(skin)
                            ProfileRow("管理员管理", Icons.Filled.AdminPanelSettings, skin, onClick = onAdmin)
                        }
                    }
                    // 其他
                    Column(Modifier.fillMaxWidth().softCard(skin)) {
                        ProfileRow("分享给朋友", Icons.Filled.Share, skin, onClick = onShare)
                        RowLine(skin)
                        ProfileRow("退出登录", Icons.Filled.ExitToApp, skin, tint = skin.danger, onClick = { showLogout = true })
                    }
                }
                Column(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    val pkg = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
                    val code = if (android.os.Build.VERSION.SDK_INT >= 28) pkg.longVersionCode else @Suppress("DEPRECATION") pkg.versionCode.toLong()
                    Text("灼记原生安卓 ${pkg.versionName} ($code)", color = skin.muted, fontSize = 12.sp)
                    Text("界面 Kotlin Compose · 数据接口 api.aiyz.cloud", color = skin.muted.copy(alpha = 0.75f), fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    if (showLogout) {
        AlertDialog(
            onDismissRequest = { showLogout = false }, containerColor = skin.card,
            title = { Text("确定退出登录？", color = skin.ink, fontWeight = FontWeight.Bold) },
            confirmButton = { TextButton(onClick = { showLogout = false; scope.launch { AuthStore.logout() } }) { Text("退出登录", color = skin.danger, fontWeight = FontWeight.SemiBold) } },
            dismissButton = { TextButton(onClick = { showLogout = false }) { Text("取消", color = skin.muted) } }
        )
    }
}

@Composable
private fun TagChip(text: String, color: Color, skin: Skin) {
    Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.deep, CircleShape).padding(horizontal = 8.dp, vertical = 4.dp))
}

@Composable
private fun StatCell(value: String, label: String, skin: Skin, modifier: Modifier = Modifier, accent: Boolean = false) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, color = if (accent) skin.accent else skin.ink, fontSize = 21.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Serif)
        Text(label, color = skin.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 2.dp))
    }
}

@Composable
private fun RowLine(skin: Skin) = HorizontalDivider(color = skin.line, thickness = 1.dp, modifier = Modifier.padding(start = 50.dp))

@Composable
private fun ProfileRow(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, skin: Skin, tint: Color? = null, badge: String? = null, onClick: () -> Unit) {
    PressBox(onClick = onClick, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
        Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(30.dp).background(skin.deep, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint ?: skin.accent, modifier = Modifier.size(17.dp))
            }
            Text(title, color = tint ?: skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f).padding(start = 12.dp))
            if (badge != null) Text(badge, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.background(Color(0xFFE85A12), CircleShape).padding(horizontal = 7.dp, vertical = 2.dp).padding(horizontal = 2.dp))
            Icon(Icons.Filled.KeyboardArrowRight, null, tint = skin.muted.copy(alpha = 0.5f), modifier = Modifier.size(18.dp))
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
    val camera = rememberCameraPicker { bmp -> pendingBitmap = bmp }

    LaunchedEffect(Unit) {
        try {
            val res = Api.get("/api/auth/titles")
            titles = parseTitles(res).filter { it.adminOnly == 0 || user?.admin == true }
        } catch (_: Exception) {}
    }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "个人资料", onBack = onBack)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(92.dp)) {
                        val bmp = pendingBitmap
                        if (bmp != null) {
                            Image(bmp.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                        } else {
                            AvatarCircle(user?.copy(avatar = avatar), 92.dp)
                        }
                        Row(Modifier.align(Alignment.BottomCenter).offset(y = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SmallPick("相册") { gallery() }
                            SmallPick("拍照") { camera() }
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
                ZField(label = "昵称", value = nick, onValueChange = { nick = it }, placeholder = "别人看到的名字")
                Text("@${user?.username ?: ""}（登录用户名不可修改）", color = skin.muted, fontSize = 12.sp)
                Column {
                    Text("手机号", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(bottom = 6.dp))
                    if ((AuthStore.user?.phone ?: "").isNotEmpty()) {
                        val p = AuthStore.user?.phone ?: ""
                        Row(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(p, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                            Text("已绑定", color = skin.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            ZField(value = phone, onValueChange = { phone = it }, placeholder = "11 位手机号")
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                ZField(value = smsCode, onValueChange = { smsCode = it }, placeholder = "6 位验证码", modifier = Modifier.weight(1f))
                                PressBox(onClick = {
                                    if (codeSending) return@PressBox
                                    val p = phone.trim()
                                    if (p.length != 11) { error = "请填 11 位手机号"; return@PressBox }
                                    error = ""; codeSending = true
                                    scope.launch {
                                        try { AuthStore.phoneSendCode(p, "bind"); codeSent = true; toast("验证码已发送") }
                                        catch (e: ApiException) { error = e.message ?: "验证码发送失败" }
                                        catch (e: Exception) { error = "验证码发送失败，稍后再试" }
                                        codeSending = false
                                    }
                                }, pressedScale = 0.95f) {
                                    Text(if (codeSending) "发送中…" else if (codeSent) "重新获取" else "获取验证码", color = skin.onAccent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.height(48.dp).background(skin.accent, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 14.dp))
                                }
                            }
                            PrimaryButton(if (binding) "绑定中…" else "绑定手机号", loading = binding, onClick = {
                                if (binding) return@PrimaryButton
                                val p = phone.trim(); val c = smsCode.trim()
                                if (p.length != 11 || c.length != 6) { error = "手机号 11 位、验证码 6 位都要填"; return@PrimaryButton }
                                error = ""; binding = true
                                scope.launch {
                                    try { AuthStore.phoneBind(p, c); phone = ""; smsCode = ""; codeSent = false; toast("手机号已绑定") }
                                    catch (e: ApiException) { error = e.message ?: "绑定失败" }
                                    catch (e: Exception) { error = "绑定失败，稍后再试" }
                                    binding = false
                                }
                            })
                        }
                    }
                }
                Column {
                    Text("称号", color = skin.muted, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(bottom = 6.dp))
                    Column(Modifier.fillMaxWidth().softCard(skin)) {
                        val options = listOf(TitleItem("", "不显示称号", 0)) + titles
                        options.forEachIndexed { idx, item ->
                            PressBox(onClick = { selectedTitle = if (item.id.isEmpty()) "" else item.name }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                                Row(Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(if (item.id.isEmpty()) "不显示称号" else item.name, color = skin.ink, fontSize = 15.sp, fontWeight = if (selectedTitle == (if (item.id.isEmpty()) "" else item.name)) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                                    if (selectedTitle == (if (item.id.isEmpty()) "" else item.name)) Icon(Icons.Filled.Check, null, tint = skin.accent, modifier = Modifier.size(17.dp))
                                }
                            }
                            if (idx < options.size - 1) RowLine(skin)
                        }
                    }
                }
                if (error.isNotEmpty()) Text(error, color = skin.danger, fontSize = 13.sp)
                PrimaryButton(if (saving) "保存中…" else "保存", loading = saving, onClick = {
                    if (saving) return@PrimaryButton
                    error = ""
                    saving = true
                    scope.launch {
                        try {
                            var finalAvatar = avatar
                            val bmp = pendingBitmap
                            if (bmp != null) finalAvatar = Api.uploadPhoto(bmp, 640, 82)
                            Api.updateProfile(nick.trim(), finalAvatar, selectedTitle)
                            AuthStore.refreshMe()
                            toast("资料已保存")
                            onBack()
                        } catch (e: ApiException) { error = e.message ?: "保存失败" }
                        catch (e: Exception) { error = "保存失败，稍后再试" }
                        saving = false
                    }
                })
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun SmallPick(label: String, onClick: () -> Unit) {
    val skin = LocalSkin.current
    PressBox(onClick = onClick, pressedScale = 0.94f) {
        Text(label, color = skin.ink, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.background(skin.card, CircleShape).border(1.dp, skin.line, CircleShape).padding(horizontal = 10.dp, vertical = 5.dp))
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
            ScreenHeader(title = "积分明细", onBack = onBack)
            Box(Modifier.fillMaxSize()) {
                when {
                    loading -> CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp, modifier = Modifier.align(Alignment.Center))
                    points.isEmpty() -> Text("还没有积分记录", color = skin.muted, fontSize = 14.sp, modifier = Modifier.align(Alignment.Center))
                    else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                        Column(Modifier.fillMaxWidth().softCard(skin)) {
                            points.forEachIndexed { idx, entry ->
                                Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(entry.reasonText, color = skin.ink, fontSize = 14.sp)
                                        if (entry.createdAt > 0) Text(entry.createdAt.dateText(), color = skin.muted, fontSize = 11.sp)
                                    }
                                    Text(if (entry.delta >= 0) "+${entry.delta}" else "${entry.delta}", color = if (entry.delta >= 0) skin.accent else skin.danger, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                }
                                if (idx < points.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

data class AppNotification(val id: String, val kind: String, val title: String, val body: String, val createdAt: Double, val seen: Boolean) {
    val kindLabel: String get() = when (kind) { "notice", "notice_repeat" -> "公告"; "account" -> "账号"; else -> "系统" }
}

@Composable
fun NotificationsScreen(onBack: () -> Unit) {
    val skin = LocalSkin.current
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<AppNotification>>(emptyList()) }
    var unread by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }

    suspend fun load() {
        try {
            val res = Api.get("/api/notifications")
            list = res.arr("list").objs().map {
                AppNotification(it.s("id"), it.s("kind"), it.s("title"), it.s("body"), it.d("created_at"), it.i("seen") != 0)
            }
            unread = res.i("unread")
            error = ""
        } catch (e: ApiException) { error = e.message ?: "通知加载失败" }
        catch (e: Exception) { error = "通知加载失败" }
        loading = false
    }
    LaunchedEffect(Unit) { load() }

    SkinBackground {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(title = "通知", onBack = onBack, actions = {
                if (unread > 0) {
                    PressBox(onClick = {
                        scope.launch {
                            try { Api.post("/api/notifications/read", JSONObject().put("all", true)); list = list.map { it.copy(seen = true) }; unread = 0 } catch (_: Exception) {}
                        }
                    }, pressedScale = 0.94f) { Text("全部已读", color = skin.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(8.dp)) }
                }
            })
            when {
                loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp) }
                error.isNotEmpty() -> Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Text(error, color = skin.ink, fontSize = 15.sp); Spacer(Modifier.height(12.dp)); PrimaryButton("重试", onClick = { scope.launch { load() } }, modifier = Modifier.width(120.dp))
                }
                list.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("还没有通知", color = skin.muted, fontSize = 14.sp) }
                else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    list.forEach { n ->
                        PressBox(onClick = {
                            if (!n.seen) scope.launch {
                                try {
                                    Api.post("/api/notifications/read", JSONObject().put("id", n.id))
                                    list = list.map { if (it.id == n.id) it.copy(seen = true) else it }
                                    unread = maxOf(0, unread - 1)
                                } catch (_: Exception) {}
                            }
                        }, modifier = Modifier.fillMaxWidth(), pressedScale = 0.99f) {
                            Row(Modifier.fillMaxWidth().softCard(skin).padding(14.dp), verticalAlignment = Alignment.Top) {
                                Box(Modifier.size(32.dp).background(skin.deep, CircleShape), contentAlignment = Alignment.Center) {
                                    Icon(when (n.kind) { "account" -> Icons.Filled.Person; "notice", "notice_repeat" -> Icons.Filled.Campaign; else -> Icons.Filled.Settings }, null, tint = skin.accent, modifier = Modifier.size(17.dp))
                                }
                                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(n.kindLabel, color = skin.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        Spacer(Modifier.weight(1f))
                                        if (n.createdAt > 0) Text(n.createdAt.dateText(), color = skin.muted, fontSize = 11.sp)
                                        if (!n.seen) Box(Modifier.padding(start = 6.dp).size(7.dp).background(Color(0xFFE85A12), CircleShape))
                                    }
                                    if (n.title.isNotBlank()) Text(n.title, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
                                    if (n.body.isNotBlank()) Text(n.body, color = skin.muted, fontSize = 13.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(20.dp))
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
            ScreenHeader(title = "黑名单", onBack = onBack)
            when {
                loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = skin.accent, strokeWidth = 2.dp) }
                blocks.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(error.ifEmpty { "还没有拉黑任何人" }, color = skin.muted, fontSize = 14.sp) }
                else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                    Column(Modifier.fillMaxWidth().softCard(skin)) {
                        blocks.forEachIndexed { idx, item ->
                            Row(Modifier.fillMaxWidth().height(50.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(item.display, color = skin.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                PressBox(onClick = {
                                    scope.launch {
                                        try { Api.unblockUser(item.userId); blocks = blocks.filter { it.userId != item.userId } }
                                        catch (e: ApiException) { toast(e.message ?: "操作失败") }
                                        catch (e: Exception) { toast("操作失败，稍后再试") }
                                    }
                                }, pressedScale = 0.94f) { Text("解除拉黑", color = skin.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(6.dp)) }
                            }
                            if (idx < blocks.size - 1) HorizontalDivider(color = skin.line, modifier = Modifier.padding(start = 14.dp))
                        }
                    }
                }
            }
        }
    }
}
